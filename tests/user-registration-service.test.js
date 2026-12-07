import test from "node:test";
import assert from "node:assert/strict";
import { createUserRegistrationService } from "../bot/src/features/users/registration-service.js";

function createHarness({ changes = 1, locked = false, currentUser = null, duplicateNickname = false, nicknameConflict = false } = {}) {
  const calls = { sql: [], telegram: [], roleLookups: [], skinSync: [], pendingInvites: [] };
  const DB = {
    prepare(sql) {
      const statement = {
        sql: String(sql),
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.sql.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("SELECT mc_nickname, status FROM users")) return currentUser;
          if (this.sql.includes("lower(trim(mc_nickname))")) return duplicateNickname ? { telegram_id: 2002 } : null;
          return locked && this.sql.includes("account_deletion_locks") ? { locked: 1 } : null;
        },
        async run() {
          calls.sql.push({ method: "run", sql: this.sql, values: this.values });
          if (nicknameConflict && (this.sql.includes("INSERT INTO users") || this.sql.includes("UPDATE users SET status = ?"))) throw new Error("mc_nickname already claimed");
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
    syncGeyserSkinForUser: async (...args) => { calls.skinSync.push(args); },
    notifyPendingInvitesForUser: async (...args) => { calls.pendingInvites.push(args); },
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
    data: "nickname_ok:2002",
    from: { id: 1001, username: "player" },
    message: { chat: { id: "9001" }, message_id: 17 },
  }, true);

  assert.deepEqual(result.body, { ok: true });
  assert.deepEqual(h.calls.roleLookups[0], [h.env, "1001", "player"]);
});


test("nickname moderation rejects an inspector whose account deletion is in progress", async () => {
  const h = createHarness({ locked: true });
  const result = await h.service.handleNicknameCallback(h.env, {
    id: "callback-locked",
    data: "nickname_ok:2002",
    from: { id: 1001, username: "player" },
    message: { chat: { id: "9001" }, message_id: 18 },
  }, true);

  assert.deepEqual(result.body, { ok: true, ignored: true, reason: "account_deletion_in_progress" });
  assert.equal(h.calls.roleLookups.length, 0);
  assert.equal(h.calls.sql.some(call => call.method === "run"), false);
  assert.equal(h.calls.telegram[0].payload.text, "Аккаунт находится в процессе удаления");
});

test("nickname moderation repeats the inspector deletion-lock guard inside the status update", async () => {
  const h = createHarness({ changes: 1, currentUser: { mc_nickname: "PlayerMC", status: "verified" } });
  await h.service.handleNicknameCallback(h.env, {
    id: "callback-guard",
    data: "nickname_ok:2002",
    from: { id: 1001, username: "player" },
    message: { chat: { id: "9001" }, message_id: 19 },
  }, true);

  const update = h.calls.sql.find(call => call.method === "run");
  assert.match(update.sql, /NOT EXISTS\s*\(SELECT 1 FROM account_deletion_locks WHERE telegram_id = \?\)/);
  assert.deepEqual(update.values, ["verified", 2002, 1001]);
});


test("registration rejects a nickname already used with different casing", async () => {
  const h = createHarness({ duplicateNickname: true });
  const result = await claim(h.service, h.env);

  assert.equal(result.status, 409);
  assert.match(result.body.error, /уже привязан/);
  assert.equal(h.calls.sql.some(call => call.method === "run"), false);
  assert.equal(h.calls.telegram.length, 0);
});

test("registration maps a concurrent case-insensitive nickname trigger conflict to HTTP 409", async () => {
  const h = createHarness({ nicknameConflict: true });
  const result = await claim(h.service, h.env);

  assert.equal(result.status, 409);
  assert.match(result.body.error, /уже привязан/);
  assert.equal(h.calls.telegram.length, 0);
});

test("nickname moderation reports a case-insensitive conflict instead of failing the webhook", async () => {
  const h = createHarness({ nicknameConflict: true, currentUser: { mc_nickname: "PlayerMC", status: "pending" } });
  const result = await h.service.handleNicknameCallback(h.env, {
    id: "callback-duplicate",
    data: "nickname_ok:2002",
    from: { id: 1001, username: "player" },
    message: { chat: { id: "9001" }, message_id: 20 },
  }, true);

  assert.deepEqual(result.body, { ok: true, ignored: true, reason: "nickname_already_claimed" });
  assert.match(h.calls.telegram[0].payload.text, /уже привязан/);
});

test("nickname rejection follows the reject callback action and notifies the applicant", async () => {
  const h = createHarness({ changes: 1, currentUser: { mc_nickname: "PlayerMC", status: "rejected" } });
  const result = await h.service.handleNicknameCallback(h.env, {
    id: "callback-reject",
    data: "nickname_no:2002",
    from: { id: 1001, username: "player" },
    message: { chat: { id: "9001" }, message_id: 21 },
  }, true);

  assert.deepEqual(result.body, { ok: true });
  const update = h.calls.sql.find(call => call.method === "run" && call.sql.includes("UPDATE users SET status = ?"));
  assert.deepEqual(update.values, ["rejected", 2002, 1001]);
  const applicantNotice = h.calls.telegram.find(call => call.method === "sendMessage" && String(call.payload.chat_id) === "2002");
  assert.ok(applicantNotice);
  assert.match(applicantNotice.payload.text, /Заявка на регистрацию отклонена/);
  assert.doesNotMatch(applicantNotice.payload.text, /подтверждён/);
});


test("a stale rejection callback cannot silently run approval side effects for an already verified account", async () => {
  const h = createHarness({
    changes: 0,
    currentUser: { mc_nickname: "PlayerMC", status: "verified" },
  });
  const result = await h.service.handleNicknameCallback(h.env, {
    id: "callback-stale-reject",
    data: "nickname_no:2002",
    from: { id: 1001, username: "player" },
    message: { chat: { id: "9001" }, message_id: 22 },
  });

  assert.deepEqual(result.body, { ok: true });
  assert.equal(h.calls.telegram[0].payload.text, "Пользователь уже подтверждён; откройте управление пользователями");
  assert.equal(h.calls.telegram.some(call => call.method === "sendMessage" && String(call.payload.chat_id) === "2002"), false);
  assert.equal(h.calls.skinSync.length, 0);
  assert.equal(h.calls.pendingInvites.length, 0);
});
