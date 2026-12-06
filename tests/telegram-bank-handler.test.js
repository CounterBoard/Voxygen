import test from "node:test";
import assert from "node:assert/strict";
import { createTelegramBankHandler, applyBankBalanceChange, parseBankInfoCommand } from "../bot/src/features/treasury/telegram-bank.js";

function createHarness({
  insertChanges = 1,
  existingStatus = "success",
  resultStatus = "success",
  balanceAfter = 60,
  territories = [],
  userIds = [2002],
  discountCommand = null,
  actorLocked = false,
  userBalance = 0,
  treasuryBalance = 0,
  userInventory = [],
  territoryInventory = [],
} = {}) {
  const calls = { sql: [], batches: [], telegram: [], managerNotices: [], userDirectoryInit: 0, discounts: [] };
  const DB = {
    prepare(sql) {
      const statement = {
        sql: String(sql),
        values: [],
        bind(...values) { this.values = values; return this; },
        async run() {
          calls.sql.push({ method: "run", sql: this.sql, values: this.values });
          if (this.sql.includes("INSERT OR IGNORE INTO bank_transactions")) return { meta: { changes: insertChanges } };
          return { meta: { changes: 1 } };
        },
        async all() {
          calls.sql.push({ method: "all", sql: this.sql, values: this.values });
          if (this.sql.includes("SELECT id,name FROM territories WHERE status='approved'")) return { results: territories };
          if (this.sql.includes("SELECT telegram_id FROM users")) return { results: userIds.map(telegram_id => ({ telegram_id })) };
          if (this.sql.includes("SELECT i.name FROM city_items")) return { results: territoryInventory };
          if (this.sql.includes("SELECT i.name FROM user_items")) return { results: userInventory };
          return { results: [] };
        },
        async first() {
          calls.sql.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("SELECT 1 AS locked FROM account_deletion_locks")) return actorLocked ? { locked: 1 } : null;
          if (this.sql.includes("SELECT status FROM bank_transactions WHERE update_id")) return { status: existingStatus };
          if (this.sql.includes("SELECT status,balance_after FROM bank_transactions")) return { status: resultStatus, balance_after: balanceAfter };
          if (this.sql.includes("SELECT mc_nickname,telegram_username FROM users")) return { mc_nickname: "TargetMC", telegram_username: "targetuser" };
          if (this.sql.includes("SELECT balance FROM user_currency")) return { balance: userBalance };
          if (this.sql.includes("SELECT balance FROM city_treasury")) return { balance: treasuryBalance };
          if (this.sql.includes("SELECT mc_nickname FROM users")) return { mc_nickname: "TargetMC" };
          return null;
        },
      };
      return statement;
    },
    async batch(statements) {
      calls.batches.push(statements);
      return [
        { meta: { changes: 1 } },
        { meta: { changes: resultStatus === "success" ? 1 : 0 } },
        { meta: { changes: resultStatus === "rejected" ? 1 : 0 } },
      ];
    },
  };
  const handler = createTelegramBankHandler({
    ensureWorldTables: async () => {},
    ensureEventsTables: async () => {},
    ensureUserDirectoryTable: async () => { calls.userDirectoryInit += 1; },
    normalizeVisualCommandText: value => String(value || "").trim().toLocaleLowerCase("ru-RU"),
    stripMinecraftFormatting: value => String(value ?? "").replace(/§[0-9a-fk-or]/gi, ""),
    escapeHtml: value => String(value ?? "").replace(/[&<>"]/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;" }[c])),
    formatTelegramNickname: value => "<code>" + String(value || "") + "</code>",
    telegram: async (_env, method, payload) => { calls.telegram.push({ method, payload }); },
    json: (body, status = 200) => ({ body, status }),
    notifyTerritoryManagers: async (...args) => { calls.managerNotices.push(args); },
    parseVisualDiscountCommand: () => discountCommand,
    handleVisualDiscountMessage: async (_env, _update, _message, command) => {
      calls.discounts.push(command);
      return { body: { ok: true, handled: "discount-forwarded" } };
    },
  });
  const bankerId = 9001;
  const env = { DB, BANKER_TELEGRAM_ID: String(bankerId) };
  const update = { update_id: 77 };
  return {
    calls, DB, env, handler, update,
    message: (text, overrides = {}) => ({
      text,
      message_id: 88,
      from: { id: bankerId, first_name: "Banker" },
      chat: { id: bankerId, type: "private" },
      ...overrides,
    }),
  };
}

test("only the configured banker in a private chat can trigger bank processing", async () => {
  const h = createHarness();
  const ignored = await h.handler(h.env, h.update, h.message("Steve +20", {
    chat: { id: -100, type: "supergroup" },
  }));
  assert.equal(ignored, null);
  assert.equal(h.calls.sql.length, 0);
});

test("personal bank transfer resolves one player, updates the ledger and notifies the recipient", async () => {
  const h = createHarness();
  const result = await h.handler(h.env, h.update, h.message("Steve -40"));

  assert.deepEqual(result.body, { ok: true, handled: "bank_success" });
  assert.equal(h.calls.userDirectoryInit, 1);
  const insert = h.calls.sql.find(call => call.sql.includes("INSERT OR IGNORE INTO bank_transactions"));
  assert.ok(insert);
  assert.equal(insert.values[1], 77);
  assert.equal(insert.values[5], "Steve");
  assert.equal(insert.values[6], 40);
  assert.equal(insert.values[7], "debit");
  const balanceInit = h.calls.sql.find(call => call.sql.includes("INSERT OR IGNORE INTO user_currency"));
  assert.ok(balanceInit.sql.includes("NOT EXISTS(SELECT 1 FROM account_deletion_locks"));
  assert.equal(h.calls.batches.length, 1);
  assert.ok(h.calls.batches[0][0].sql.includes("NOT EXISTS(SELECT 1 FROM account_deletion_locks"));
  assert.equal(h.calls.telegram.length, 2);
  assert.equal(h.calls.telegram[0].payload.chat_id, 9001);
  assert.match(h.calls.telegram[0].payload.text, /списано 40 сц/);
  assert.equal(h.calls.telegram[1].payload.chat_id, 2002);
  assert.match(h.calls.telegram[1].payload.text, /списано 40 сц/);
});

test("Minecraft formatting is ignored in target-first bank commands such as Test -25", async () => {
  const h = createHarness({ userIds: [2002] });
  const result = await h.handler(h.env, h.update, h.message("§4§lTest -25"));
  assert.deepEqual(result.body, { ok: true, handled: "bank_success" });
  const insert = h.calls.sql.find(call => call.sql.includes("INSERT OR IGNORE INTO bank_transactions"));
  assert.equal(insert.values[5], "Test");
  assert.equal(insert.values[6], 25);
  assert.equal(insert.values[7], "debit");
});

test("player nicknames ending in -1 resolve as bank targets after territory lookup misses", async () => {
  for (const command of ["CounterBoard-1", "CounterBoard -1"]) {
    const h = createHarness({ userIds: [2002] });
    const result = await h.handler(h.env, h.update, h.message(command));
    assert.deepEqual(result.body, { ok: true, handled: "bank_success" }, command);
    const insert = h.calls.sql.find(call => call.sql.includes("INSERT OR IGNORE INTO bank_transactions"));
    assert.equal(insert.values[5], "CounterBoard", command);
    assert.equal(insert.values[6], 1, command);
    assert.equal(insert.values[7], "debit", command);
    assert.equal(h.calls.telegram[1].payload.chat_id, 2002, command);
  }
});

test("a completed bank update is not applied or notified twice", async () => {
  const h = createHarness({ insertChanges: 0, existingStatus: "success" });
  const result = await h.handler(h.env, h.update, h.message("Steve +20"));

  assert.deepEqual(result.body, { ok: true, handled: "bank_duplicate" });
  assert.equal(h.calls.batches.length, 0);
  assert.equal(h.calls.telegram.length, 0);
});

test("territory treasury debit notifies only opted-in managers and excludes the banker", async () => {
  const h = createHarness({
    territories: [{ id: "city-1", name: "North City" }],
    userIds: [],
    balanceAfter: 35,
  });
  const result = await h.handler(h.env, h.update, h.message("North City -15"));

  assert.deepEqual(result.body, { ok: true, handled: "bank_treasury_debit" });
  assert.equal(h.calls.managerNotices.length, 1);
  assert.equal(h.calls.managerNotices[0][1], "city-1");
  assert.equal(h.calls.managerNotices[0][3], 9001);
  assert.match(h.calls.batches[0][0].sql, /EXISTS\(SELECT 1 FROM territories WHERE id=\? AND status=\x27approved\x27\)/);
  assert.match(h.calls.batches[0][0].sql, /account_deletion_locks l WHERE l.telegram_id=b.actor_telegram_id/);
  assert.deepEqual(h.calls.managerNotices[0][4], { managersOnly: true });
  assert.match(h.calls.managerNotices[0][2], /15/);
  assert.equal(h.calls.telegram.length, 1);
  assert.match(h.calls.telegram[0].payload.text, /снято с казны/);
});

test("the bank handler still delegates discount commands without moving their implementation", async () => {
  const h = createHarness({ discountCommand: { percent: 15, mode: "set" } });
  const result = await h.handler(h.env, h.update, h.message("All 15% 2h"));

  assert.deepEqual(result.body, { ok: true, handled: "discount-forwarded" });
  assert.deepEqual(h.calls.discounts, [{ percent: 15, mode: "set" }]);
  assert.equal(h.calls.batches.length, 0);
});

test("insufficient treasury funds finish with a rejected ledger entry and no expense notification", async () => {
  const h = createHarness({
    territories: [{ id: "city-1", name: "North City" }],
    userIds: [],
    resultStatus: "rejected",
    balanceAfter: 5,
  });
  const result = await h.handler(h.env, h.update, h.message("North City -15"));

  assert.deepEqual(result.body, { ok: true, handled: "bank_treasury_insufficient_funds" });
  assert.equal(h.calls.managerNotices.length, 0);
  assert.equal(h.calls.telegram.length, 1);
});



test("a banker account under deletion lock cannot reserve or execute a bank command", async () => {
  const h = createHarness({ actorLocked: true });
  const result = await h.handler(h.env, h.update, h.message("Steve +20"));
  assert.deepEqual(result.body, { ok: true, handled: "bank_actor_deletion_locked" });
  assert.equal(h.calls.batches.length, 0);
  assert.equal(h.calls.sql.some(query => query.sql.includes("INSERT OR IGNORE INTO bank_transactions")), false);
  assert.match(h.calls.telegram[0].payload.text, /банкира находится в процессе удаления/i);
});

test("bank balance updates recheck active territories and banker locks for both treasury directions", async () => {
  const calls = { batches: [] };
  const DB = {
    prepare(sql) {
      return {
        sql: String(sql), values: [],
        bind(...values) { this.values = values; return this; },
        async first() { return { status: "success", balance_after: 50 }; },
      };
    },
    async batch(statements) {
      calls.batches.push(statements);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 0 } }];
    },
  };
  for (const direction of ["debit", "credit"]) {
    await applyBankBalanceChange({ DB }, {
      updateId: 88, targetType: "treasury", targetId: "city-1", amount: 10,
      direction, ledgerDirection: direction === "debit" ? "treasury_debit" : "treasury_credit",
      now: 123, successNote: "success", rejectedNote: "rejected",
    });
  }
  for (const batch of calls.batches) {
    assert.match(batch[0].sql, /EXISTS\(SELECT 1 FROM territories WHERE id=\? AND status='approved'\)/);
    assert.match(batch[0].sql, /account_deletion_locks l WHERE l.telegram_id=b.actor_telegram_id/);
  }
});

test("bank information commands parse a multi-word target and normalize @username", () => {
  assert.deepEqual(parseBankInfoCommand("North City баланс"), { target: "North City", action: "balance" });
  assert.deepEqual(parseBankInfoCommand("@targetuser инвентарь"), { target: "targetuser", action: "inventory" });
  assert.equal(parseBankInfoCommand("Target +20"), null);
});

test("banker can read a player's personal gem balance without creating a transaction", async () => {
  const h = createHarness({ userIds: [2002], userBalance: 137 });
  const result = await h.handler(h.env, h.update, h.message("@targetuser баланс"));
  assert.deepEqual(result.body, { ok: true, handled: "bank_user_balance" });
  assert.equal(h.calls.userDirectoryInit, 1);
  assert.equal(h.calls.sql.some(call => call.sql.includes("INSERT OR IGNORE INTO bank_transactions")), false);
  assert.match(h.calls.telegram[0].payload.text, /Личный счёт пользователя/);
  assert.match(h.calls.telegram[0].payload.text, /137/);
});

test("banker can read a territory inventory as one monospaced visual name per line", async () => {
  const h = createHarness({
    territories: [{ id: "city-1", name: "North City" }],
    userIds: [],
    territoryInventory: [{ name: "Aurora Banner" }, { name: "Mint Badge" }],
  });
  const result = await h.handler(h.env, h.update, h.message("North City инвентарь"));
  assert.deepEqual(result.body, { ok: true, handled: "bank_territory_inventory" });
  assert.equal(h.calls.sql.some(call => call.sql.includes("INSERT OR IGNORE INTO bank_transactions")), false);
  assert.match(h.calls.telegram[0].payload.text, /<code>Aurora Banner<\/code>\n<code>Mint Badge<\/code>/);
});
