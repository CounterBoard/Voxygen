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
