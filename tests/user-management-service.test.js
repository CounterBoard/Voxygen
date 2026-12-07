import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { createUserManagementService } from "../bot/src/features/users/management-service.js";

function createHarness({ inspectorId, targetUsername, targetId = 9001 } = {}) {
  const calls = [];
  const service = createUserManagementService({
    requireMainInspector: async () => ({ user: { id: 1, username: "chief" } }),
    ensureWorldTables: async () => {},
    json: (body, status = 200) => ({ body, status }),
    normalizeUsername: value => String(value || "").replace(/^@+/, "").trim(),
    removeManagedUserRelations: async (_env, id) => { calls.push({ cleanup: id }); },
  });
  const DB = {
    prepare(sql) {
      return {
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.push({ sql: String(sql), values: this.values });
          if (String(sql).includes("FROM user_directory")) return { id: "directory-1", telegram_id: targetId, telegram_username: targetUsername };
          return null;
        },
        async run() { calls.push({ run: String(sql), values: this.values }); return { meta: { changes: 1 } }; },
      };
    },
  };
  return { service, calls, env: { DB, INSPECTOR_CHAT_ID: inspectorId } };
}

test("main inspector cannot be deleted when configured by Telegram username", async () => {
  const h = createHarness({ inspectorId: "@Chief", targetUsername: "chief" });
  const result = await h.service.deleteManagedUser(new Request("https://voxygen.test/api/admin/users/delete/directory-1", { method: "POST" }), h.env, "directory-1");
  assert.equal(result.status, 403);
  assert.deepEqual(result.body, { ok: false, error: "Главного инспектора удалить нельзя" });
  assert.equal(h.calls.some(call => call.cleanup), false);
  assert.equal(h.calls.some(call => String(call.run || "").includes("account_deletion_locks")), false);
});

test("main inspector numeric-ID deletion protection remains unchanged", async () => {
  const h = createHarness({ inspectorId: "9001", targetUsername: "chief" });
  const result = await h.service.deleteManagedUser(new Request("https://voxygen.test/api/admin/users/delete/directory-1", { method: "POST" }), h.env, "directory-1");
  assert.equal(result.status, 403);
  assert.equal(h.calls.some(call => call.cleanup), false);
});


function createAddUserHarness({ duplicateNickname = false, nicknameConflict = false } = {}) {
  const calls = { first: [], batches: [] };
  const service = createUserManagementService({
    requireMainInspector: async () => ({ user: { id: 1, username: "chief" } }),
    ensureWorldTables: async () => {},
    ensureUserDirectoryTable: async () => {},
    json: (body, status = 200) => ({ body, status }),
    normalizeUsername: value => String(value || "").replace(/^@+/, "").trim(),
    telegram: async () => ({ response: { ok: false }, data: { ok: false } }),
    syncGeyserSkinForUser: async () => null,
    skinUrlFromTexture: () => null,
    repairOrphanedTerritoryOwnersForUser: async () => {},
    rekeyManagedUserId: async () => {},
    hideRecruitmentIfContactLost: async () => {},
    removeManagedUserRelations: async () => {},
  });
  const DB = {
    prepare(sql) {
      return {
        sql: String(sql),
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.first.push({ sql: this.sql, values: this.values });
          if (this.sql.includes("lower(trim(mc_nickname))")) return duplicateNickname ? { telegram_id: 3002 } : null;
          return null;
        },
        async run() { return { meta: { changes: 1 } }; },
      };
    },
    async batch(statements) {
      calls.batches.push(statements);
      if (nicknameConflict) throw new Error("mc_nickname already claimed");
      return [{ meta: { changes: 1 } }];
    },
  };
  return { service, calls, env: { DB, INSPECTOR_CHAT_ID: "1" } };
}

async function addManagedUser(service, env) {
  return service.addManagedUser(new Request("https://voxygen.test/api/admin/users", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mcNickname: "player", telegramId: 3001 }),
  }), env);
}

test("admin user creation rejects a nickname already used with different casing", async () => {
  const h = createAddUserHarness({ duplicateNickname: true });
  const result = await addManagedUser(h.service, h.env);

  assert.equal(result.status, 409);
  assert.match(result.body.error, /уже привязан/);
  assert.equal(h.calls.batches.length, 0);
});

test("admin user creation maps a concurrent normalized-nickname trigger conflict to HTTP 409", async () => {
  const h = createAddUserHarness({ nicknameConflict: true });
  const result = await addManagedUser(h.service, h.env);

  assert.equal(result.status, 409);
  assert.match(result.body.error, /уже привязан/);
  assert.equal(h.calls.batches.length, 1);
});

test("user registration schema installs case-insensitive nickname guards and an expression index", async () => {
  const schema = await readFile(new URL("../bot/src/db/migrations/world-schema.js", import.meta.url), "utf8");
  assert.ok(schema.includes("idx_users_mc_nickname_normalized"));
  assert.ok(schema.includes("guard_users_nickname_normalized_insert"));
  assert.ok(schema.includes("guard_users_nickname_normalized_update"));
  assert.ok(schema.includes("existing.telegram_id<>OLD.telegram_id"));
  assert.ok(schema.includes("lower(trim(existing.mc_nickname))=lower(trim(NEW.mc_nickname))"));
});

function createNicknameRecoveryHarness({ status = "verified", locked = false, territoryRelation = null, telegramOk = true, inspector = false, mainInspector = "" } = {}) {
  const calls = { queries: [], runs: [], batches: [], telegram: [] };
  const DB = {
    prepare(sql) {
      const query = { sql: String(sql), values: [] };
      return {
        bind(...values) {
          query.values = values;
          return {
            sql: query.sql,
            values: query.values,
            async first() {
              calls.queries.push(query);
              if (query.sql.includes("SELECT telegram_id,telegram_username,mc_nickname,status")) {
                return { telegram_id: 3001, telegram_username: "player", mc_nickname: "WrongNick", status };
              }
              if (query.sql.includes("FROM inspectors")) return inspector ? { telegram_id: 3001 } : null;
              if (query.sql.includes("account_deletion_locks")) return locked ? { locked: 1 } : null;
              if (query.sql.includes("owner_telegram_id=?")) return territoryRelation === "owner" ? { 1: 1 } : null;
              if (query.sql.includes("FROM territory_managers")) return territoryRelation === "manager" ? { 1: 1 } : null;
              if (query.sql.includes("FROM city_memberships")) return territoryRelation === "member" ? { 1: 1 } : null;
              return null;
            },
            async run() {
              calls.runs.push(query);
              if (query.sql.includes("UPDATE users SET status='rejected'")) return { meta: { changes: 1 } };
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
  DB.batch = async statements => {
    calls.batches.push(statements);
    return statements.map(() => ({ meta: { changes: 1 } }));
  };
  const service = createUserManagementService({
    requireMainInspector: async () => ({ user: { id: 1, username: "chief" } }),
    ensureWorldTables: async () => {},
    ensureUserDirectoryTable: async () => {},
    json: (body, status = 200) => ({ body, status }),
    normalizeUsername: value => String(value || "").replace(/^@+/, "").trim(),
    telegram: async (_env, method, payload) => {
      calls.telegram.push({ method, payload });
      return { response: { ok: telegramOk }, data: { ok: telegramOk } };
    },
    syncGeyserSkinForUser: async () => null,
    skinUrlFromTexture: () => null,
    repairOrphanedTerritoryOwnersForUser: async () => {},
    rekeyManagedUserId: async () => {},
    hideRecruitmentIfContactLost: async () => {},
    removeManagedUserRelations: async () => {},
  });
  const request = () => new Request("https://voxygen.test/api/admin/users/reopen-nickname-registration", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ telegramId: 3001 }),
  });
  return { service, calls, env: { DB, INSPECTOR_CHAT_ID: mainInspector }, request };
}

test("main inspector can safely reopen an incorrectly verified nickname registration by Telegram ID", async () => {
  const h = createNicknameRecoveryHarness();
  const result = await h.service.reopenNicknameRegistration(h.request(), h.env);

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true, telegramId: 3001, status: "rejected", notificationSent: true });
  const update = h.calls.batches[0]?.[0];
  assert.ok(update);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM territories WHERE owner_telegram_id/);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM territory_managers/);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM city_memberships/);
  assert.deepEqual(update.values, [3001, 3001, 3001, 3001, 3001]);
  assert.match(h.calls.batches[0]?.[1]?.sql || "", /UPDATE user_directory SET hidden=1/);
  assert.equal(h.calls.telegram[0].method, "sendMessage");
  assert.equal(h.calls.telegram[0].payload.chat_id, 3001);
});

test("nickname registration recovery refuses accounts with territory ownership or membership relations", async () => {
  for (const relation of ["owner", "manager", "member"]) {
    const h = createNicknameRecoveryHarness({ territoryRelation: relation });
    const result = await h.service.reopenNicknameRegistration(h.request(), h.env);
    assert.equal(result.status, 409);
    assert.match(result.body.error, /связан с управлением или членством территории/);
    assert.equal(h.calls.batches.length, 0);
    assert.equal(h.calls.telegram.length, 0);
  }
});

test("nickname registration recovery respects account deletion locks", async () => {
  const h = createNicknameRecoveryHarness({ locked: true });
  const result = await h.service.reopenNicknameRegistration(h.request(), h.env);
  assert.equal(result.status, 409);
  assert.match(result.body.error, /процессе удаления/);
  assert.equal(h.calls.batches.length, 0);
});

test("nickname registration recovery refuses inspector and main-inspector accounts", async () => {
  const inspectorHarness = createNicknameRecoveryHarness({ inspector: true });
  const inspectorResult = await inspectorHarness.service.reopenNicknameRegistration(inspectorHarness.request(), inspectorHarness.env);
  assert.equal(inspectorResult.status, 409);
  assert.match(inspectorResult.body.error, /полномочия инспектора/);
  assert.equal(inspectorHarness.calls.batches.length, 0);

  const mainHarness = createNicknameRecoveryHarness({ mainInspector: "3001" });
  const mainResult = await mainHarness.service.reopenNicknameRegistration(mainHarness.request(), mainHarness.env);
  assert.equal(mainResult.status, 403);
  assert.match(mainResult.body.error, /главного инспектора/);
  assert.equal(mainHarness.calls.batches.length, 0);
});
