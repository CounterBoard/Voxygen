import test from "node:test";
import assert from "node:assert/strict";
import { json } from "../bot/src/shared/responses.js";
import { createTelegramWebhookHandler } from "../bot/src/telegram/webhook.js";

function createHarness({
  update,
  locked = false,
  role = "main_inspector",
  withdrawalResult = null,
  bankResult = null,
  approvalResult = false,
  visualResult = null,
} = {}) {
  const calls = [];
  const roleArgs = [];
  const env = {
    TELEGRAM_WEBHOOK_SECRET: "valid_secret-123",
    DB: {
      prepare(sql) {
        return {
          bind() {
            if (String(sql).includes("SELECT 1 AS locked")) {
              return {
                first: async () => {
                  calls.push("lock-check");
                  return locked ? { locked: 1 } : null;
                },
              };
            }
            if (String(sql).includes("INSERT INTO users")) {
              return {
                run: async () => { calls.push("user-upsert"); },
              };
            }
            throw new Error(`Unexpected webhook SQL: ${sql}`);
          },
        };
      },
    },
  };

  const handler = createTelegramWebhookHandler({
    json,
    ensureWorldTables: async () => { calls.push("ensure-world"); },
    telegram: async (_env, method) => {
      calls.push(`telegram:${method}`);
      return {};
    },
    syncTelegramUsernameEverywhere: async () => { calls.push("sync-username"); },
    getRoleByTelegramId: async (_env, id, username) => {
      roleArgs.push([id, username || ""]);
      calls.push(`role:${id}`);
      return role;
    },
    handleNicknameCallback: async (_env, _callback, approved) => {
      calls.push(`nickname:${approved}`);
      return json({ ok: true, handler: "nickname" });
    },
    handleScreenshotCallback: async () => {
      calls.push("screenshot-callback");
      return json({ ok: true, handler: "screenshot" });
    },
    handleResidentInviteCallback: async () => {
      calls.push("resident-callback");
      return json({ ok: true, handler: "resident" });
    },
    handleManagerVoteCallback: async () => {
      calls.push("manager-vote-callback");
      return json({ ok: true, handler: "manager-vote" });
    },
    handleTerritoryCallback: async () => {
      calls.push("territory-callback");
      return json({ ok: true, handler: "territory" });
    },
    notifyPendingInvitesForUser: async () => { calls.push("pending-invites"); },
    handleUserGemWithdrawal: async () => {
      calls.push("gem-withdrawal");
      return withdrawalResult;
    },
    handleBankMessage: async () => {
      calls.push("bank-message");
      return bankResult;
    },
    handleTerritoryApprovalStep: async () => {
      calls.push("territory-approval");
      return approvalResult;
    },
    handleVisualInventoryCommand: async () => {
      calls.push("visual-inventory");
      return visualResult;
    },
  });

  const request = new Request("https://voxygen.test/api/webhook", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Telegram-Bot-Api-Secret-Token": "valid_secret-123",
    },
    body: JSON.stringify(update),
  });

  return { handler, env, request, calls, roleArgs };
}

test("message dispatch preserves invite, withdrawal, bank, role and inspector command order", async () => {
  const { handler, env, request, calls } = createHarness({
    update: {
      message: {
        from: { id: 100, username: "resident" },
        chat: { id: 100 },
        text: "/inventory",
      },
    },
    visualResult: json({ ok: true, handler: "visual-inventory" }),
  });

  const response = await handler(request, env);

  assert.equal(response.status, 200);
  assert.deepEqual(calls, [
    "ensure-world",
    "lock-check",
    "user-upsert",
    "sync-username",
    "pending-invites",
    "gem-withdrawal",
    "bank-message",
    "role:100",
    "territory-approval",
    "visual-inventory",
  ]);
  assert.equal((await response.json()).handler, "visual-inventory");
});

test("gem withdrawal and bank handlers run before the main-inspector role gate", async () => {
  const bankResponse = json({ ok: true, handler: "bank" });
  const { handler, env, request, calls } = createHarness({
    role: "user",
    bankResult: bankResponse,
    update: {
      message: {
        from: { id: 200, username: "ordinary" },
        chat: { id: 200 },
        text: "/bank",
      },
    },
  });

  const response = await handler(request, env);

  assert.equal(response, bankResponse);
  assert.deepEqual(calls, [
    "ensure-world",
    "lock-check",
    "user-upsert",
    "sync-username",
    "pending-invites",
    "gem-withdrawal",
    "bank-message",
  ]);
});

test("deletion lock stops message side effects before user sync and command dispatch", async () => {
  const { handler, env, request, calls } = createHarness({
    locked: true,
    update: {
      message: {
        from: { id: 300, username: "locked" },
        chat: { id: 301 },
        text: "/bank",
      },
    },
  });

  const response = await handler(request, env);

  assert.equal(response.status, 200);
  assert.equal((await response.json()).reason, "account_deletion_in_progress");
  assert.deepEqual(calls, [
    "ensure-world",
    "lock-check",
    "telegram:sendMessage",
  ]);
});

test("edited message actors are checked against deletion locks but are not dispatched as commands", async () => {
  const { handler, env, request, calls } = createHarness({
    locked: true,
    update: {
      edited_message: {
        from: { id: 400, username: "locked" },
        chat: { id: 401 },
        text: "/bank",
      },
    },
  });

  const response = await handler(request, env);

  assert.equal(response.status, 200);
  assert.equal((await response.json()).reason, "account_deletion_in_progress");
  assert.deepEqual(calls, [
    "ensure-world",
    "lock-check",
    "telegram:sendMessage",
  ]);
});

test("edited messages without a deletion lock are acknowledged but not dispatched as commands", async () => {
  const { handler, env, request, calls } = createHarness({
    update: {
      edited_message: {
        from: { id: 450, username: "resident" },
        chat: { id: 450 },
        text: "/bank",
      },
    },
  });

  const response = await handler(request, env);

  assert.equal(response.status, 200);
  assert.equal((await response.json()).ignored, true);
  assert.deepEqual(calls, [
    "ensure-world",
    "lock-check",
  ]);
});

test("callback prefixes dispatch to their dedicated handlers", async (t) => {
  const cases = [
    { data: "nickname_ok:123", expected: "nickname:true" },
    { data: "screenshot_123", expected: "screenshot-callback" },
    { data: "resident_accept:123", expected: "resident-callback" },
    { data: "manager_vote:123", expected: "manager-vote-callback" },
    { data: "territory_approve:123", expected: "territory-callback" },
    { data: "unmatched:123", expected: "territory-callback" },
  ];

  for (const item of cases) {
    await t.test(item.data, async () => {
      const { handler, env, request, calls, roleArgs } = createHarness({
        update: {
          callback_query: {
            id: "callback-1",
            data: item.data,
            from: { id: 500, username: "inspector" },
          },
        },
      });

      const response = await handler(request, env);

      assert.equal(response.status, 200);
      assert.deepEqual(roleArgs[0], ["500", "inspector"]);
      assert.deepEqual(calls, [
        "ensure-world",
        "lock-check",
        "user-upsert",
        "sync-username",
        "role:500",
        item.expected,
      ]);
    });
  }
});

test("territory callback prefix is rejected for non-main-inspectors before domain dispatch", async () => {
  const { handler, env, request, calls } = createHarness({
    role: "inspector",
    update: {
      callback_query: {
        id: "callback-2",
        data: "territory_approve:123",
        from: { id: 600, username: "inspector" },
      },
    },
  });

  const response = await handler(request, env);

  assert.equal(response.status, 200);
  assert.deepEqual(calls, [
    "ensure-world",
    "lock-check",
    "user-upsert",
    "sync-username",
    "role:600",
    "telegram:answerCallbackQuery",
  ]);
});
