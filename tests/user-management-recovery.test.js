import test from "node:test";
import assert from "node:assert/strict";
import { createUserManagementService } from "../bot/src/features/users/management-service.js";

function recoveryHarness({ user = { telegram_id: 3001, telegram_username: "player", mc_nickname: "OldNick", status: "rejected", xuid: null, skin_texture_id: null }, directory = null, locked = false } = {}) {
  const calls = { first: [], batches: [], telegram: [] };
  const DB = {
    prepare(sql) {
      const statement = { sql: String(sql), values: [] };
      return {
        bind(...values) { statement.values = values; return this; },
        async first() {
          calls.first.push(statement);
          if (statement.sql.includes("account_deletion_locks")) return locked ? { locked: 1 } : null;
          if (statement.sql.includes("lower(trim(mc_nickname))")) return null;
          if (statement.sql.includes("FROM users WHERE telegram_id=?")) return user;
          if (statement.sql.includes("FROM user_directory WHERE telegram_id=?")) return directory;
          return null;
        },
        async run() { return { meta: { changes: 1 } }; },
      };
    },
    async batch(statements) {
      calls.batches.push(statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const service = createUserManagementService({
    requireMainInspector: async () => ({ user: { id: 1, username: "chief" } }),
    ensureWorldTables: async () => {},
    ensureUserDirectoryTable: async () => {},
    json: (body, status = 200) => ({ body, status }),
    normalizeUsername: value => String(value || "").replace(/^@+/, "").trim(),
    telegram: async (...args) => { calls.telegram.push(args); return { response: { ok: false }, data: { ok: false } }; },
    syncGeyserSkinForUser: async () => null,
    skinUrlFromTexture: () => null,
    repairOrphanedTerritoryOwnersForUser: async () => {},
    rekeyManagedUserId: async () => {},
    hideRecruitmentIfContactLost: async () => {},
    removeManagedUserRelations: async () => {},
  });
  return { service, calls, env: { DB, INSPECTOR_CHAT_ID: "1" } };
}

async function add(service, env) {
  return service.addManagedUser(new Request("https://voxygen.test/api/admin/users", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mcNickname: "CorrectNick", telegramId: 3001 }),
  }), env);
}

test("admin add repairs an existing rejected users row even when its directory row is missing", async () => {
  const h = recoveryHarness();
  const result = await add(h.service, h.env);

  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.user.telegram_id, 3001);
  assert.equal(result.body.user.mc_nickname, "CorrectNick");
  assert.equal(h.calls.batches.length, 1);
  const writes = h.calls.batches[0];
  assert.match(writes[0].sql, /^UPDATE users SET/);
  assert.match(writes[0].sql, /status='verified'/);
  assert.match(writes[0].sql, /account_deletion_locks/);
  assert.match(writes[1].sql, /^INSERT INTO user_directory/);
  assert.match(writes[1].sql, /SELECT/);
  assert.match(writes[1].sql, /status='verified'/);
  assert.match(writes[2].sql, /^DELETE FROM pre_registered_users/);
});

test("admin add updates an existing user and directory row without inserting a duplicate Telegram ID", async () => {
  const h = recoveryHarness({ user: { telegram_id: 3001, telegram_username: "player", mc_nickname: "OldNick", status: "verified", xuid: "x", skin_texture_id: "skin" }, directory: { id: "directory-1" } });
  const result = await add(h.service, h.env);

  assert.equal(result.status, 200);
  const writes = h.calls.batches[0];
  assert.match(writes[0].sql, /^UPDATE users SET/);
  assert.match(writes[1].sql, /^UPDATE user_directory SET/);
  assert.doesNotMatch(writes[0].sql, /^INSERT INTO users/);
});

test("admin add does not resurrect a removed account", async () => {
  const h = recoveryHarness({ user: { telegram_id: 3001, status: "removed", mc_nickname: "OldNick" } });
  const result = await add(h.service, h.env);

  assert.equal(result.status, 409);
  assert.match(result.body.error, /Удалённую учётную запись/);
  assert.equal(h.calls.batches.length, 0);
});
