import test from "node:test";
import assert from "node:assert/strict";
import { createUserRegistrationService } from "../bot/src/features/users/registration-service.js";

function createHarness({ changes = 1, locked = false, currentUser = null } = {}) {
  const calls = { sql: [], telegram: [], roleLookups: [] };
  const DB = {
    prepare(sql) {
      const statement = {
        sql: String(sql),
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.sql.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("SELECT mc_nickname, status FROM users")) return currentUser;
          return locked ? { locked: 1 } : null;
        },
        async run() {
          calls.sql.push({ method: "run", sql: this.sql, values: this.values });
          return { meta: { changes } };
        },
      };
      return statement;
    },
  };
  const service = createUserRegistrationService({
    requireUser: async () => ({ user: { id: 1001, username: "player" } }),
    ensureWorldTables: async () => {},
    json: (body, status = 200) => ({ body, status }),
    normalizeUsername: value => String(value || "").replace(/^@+/, "").trim(),
    escapeHtml: value => String(value || ""),
    telegram: async (_env, method, payload) => {
      calls.telegram.push({ method, payload });
      return { response: { ok: true }, data: { ok: true } };
    },
    getRoleByTelegramId: async (...args) => { calls.roleLookups.push(args); return args[2] === "player" ? "main_inspector" : "user"; },
    syncGeyserSkinForUser: async () => {},
    notifyPendingInvitesForUser: async () => {},
  });
  return { DB, service, calls, env: { INSPECTOR_CHAT_ID: "9001", DB } };
}

async function claim(service, env) {
  return service.claimNickname(new Request("https://voxygen.test/api/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nickname: "PlayerMC" }),
  }), env);
}

test("a verified account cannot be downgraded by submitting registration again", async () => {
  const h = createHarness({ changes: 0 });
  const result = await claim(h.service, h.env);
  assert.equal(result.status, 409);
  assert.deepEqual(result.body, { ok: false, error: "Аккаунт уже подтверждён" });
  const upsert = h.calls.sql.find(call => call.method === "run");
  assert.ok(upsert.sql.includes("ON CONFLICT(telegram_id) DO UPDATE"));
  assert.match(upsert.sql, /WHERE users.status <> 'verified'/);
  assert.equal(h.calls.telegram.length, 0);
});

test("pending users can resubmit registration and notify the inspector", async () => {
  const h = createHarness({ changes: 1 });
  const result = await claim(h.service, h.env);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { ok: true, status: "pending" });
  assert.equal(h.calls.telegram.length, 1);
  assert.equal(h.calls.telegram[0].payload.chat_id, "9001");
});

test("registration remains blocked while account deletion is in progress", async () => {
  const h = createHarness({ locked: true });
  const result = await claim(h.service, h.env);
  assert.equal(result.status, 409);
  assert.match(result.body.error, /процессе удаления/);
  assert.equal(h.calls.telegram.length, 0);
});


test("nickname approval callback passes the Telegram username to inspector role resolution", async () => {
  const h = createHarness({ changes: 1, currentUser: { mc_nickname: "PlayerMC", status: "verified" } });
  const result = await h.service.handleNicknameCallback(h.env, {
    id: "callback-1",
    data: "approve:2002",
    from: { id: 1001, username: "player" },
    message: { chat: { id: "9001" }, message_id: 17 },
  }, true);

  assert.deepEqual(result.body, { ok: true });
  assert.deepEqual(h.calls.roleLookups[0], [h.env, "1001", "player"]);
});
