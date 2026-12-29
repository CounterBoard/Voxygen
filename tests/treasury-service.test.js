import test from "node:test";
import assert from "node:assert/strict";
import { createTreasuryService } from "../bot/src/features/treasury/service.js";

function makeDb({ existing = null, saved = null, locked = false, batchError = null, accountCreatedAt = 1700000000000 } = {}) {
  const calls = [];
  let operationReads = 0;
  let operationAfterBatch = saved;
  const db = {
    prepare(sql) {
      const statement = {
        sql: String(sql),
        values: [],
        bind(...values) {
          this.values = values;
          return this;
        },
        async first() {
          calls.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("SELECT operation_id,telegram_id,operation_type,target_id,amount,status FROM financial_operations")) {
            operationReads += 1;
            return operationReads === 1 ? existing : operationAfterBatch;
          }
          if (this.sql.includes("SELECT created_at FROM users WHERE telegram_id=? AND status='verified'")) {
            return accountCreatedAt == null ? null : { created_at: accountCreatedAt };
          }
          if (this.sql.includes("SELECT 1 AS locked FROM account_deletion_locks")) {
            return locked ? { locked: 1 } : null;
          }
          return null;
        },
        async run() {
          calls.push({ method: "run", sql: this.sql, values: this.values });
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
    async batch(statements) {
      calls.push({ method: "batch", statements });
      if (batchError) throw batchError;
      const values = statements[0]?.values || [];
      operationAfterBatch = {
        operation_id: values[0], telegram_id: values[1], operation_type: values[2],
        target_id: values[3], amount: values[4], status: "completed",
      };
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }, { meta: { changes: 1 } }];
    },
  };
  return { DB: db, calls };
}

function transferArgs(db, overrides = {}) {
  return {
    operationId: "operation-1234",
    telegramId: 1001,
    operationType: "treasury_deposit",
    targetId: "territory-1",
    amount: 50,
    debitStatement: db.prepare("DEBIT").bind(50),
    creditStatement: db.prepare("CREDIT").bind(50),
    ...overrides,
  };
}

test("new financial transfers batch idempotency record, debit, credit and final status", async () => {
  const saved = {
    operation_id: "operation-1234",
    telegram_id: 1001,
    operation_type: "treasury_deposit",
    target_id: "territory-1",
    amount: 50,
    status: "completed",
  };
  const db = makeDb({ saved });
  const service = createTreasuryService();
  const args = transferArgs(db.DB);

  const result = await service.executeIdempotentFinancialTransfer({ DB: db.DB }, args);

  assert.deepEqual(result, {
    status: "completed",
    operationId: "operation-1234",
    replayed: false,
  });
  const batch = db.calls.find(call => call.method === "batch");
  assert.equal(batch.statements.length, 4);
  assert.match(batch.statements[0].sql, /INSERT OR IGNORE INTO financial_operations/);
  assert.equal(batch.statements[1].sql, "DEBIT");
  assert.equal(batch.statements[2].sql, "CREDIT");
  assert.match(batch.statements[3].sql, /UPDATE financial_operations SET status=CASE/);
});

test("a legacy key may replay an existing result but cannot create a new financial operation", async () => {
  const existing = {
    operation_id: "operation-1234", telegram_id: 1001,
    operation_type: "treasury_deposit", target_id: "territory-1",
    amount: 50, status: "completed",
  };
  const existingDb = makeDb({ existing });
  const service = createTreasuryService();
  const replay = await service.executeIdempotentFinancialTransfer(
    { DB: existingDb.DB },
    transferArgs(existingDb.DB, { requireAccountGeneration: true, legacyOperationKey: true }),
  );
  assert.equal(replay.status, "completed");
  assert.equal(replay.replayed, true);
  assert.equal(existingDb.calls.some(call => call.method === "batch"), false);

  const missingDb = makeDb();
  const stale = await service.executeIdempotentFinancialTransfer(
    { DB: missingDb.DB },
    transferArgs(missingDb.DB, { requireAccountGeneration: true, legacyOperationKey: true }),
  );
  assert.equal(stale.status, 409);
  assert.equal(stale.code, "STALE_IDEMPOTENCY_KEY");
  assert.equal(missingDb.calls.some(call => call.method === "batch"), false);
});

test("new browser financial operations require the current account creation timestamp", async () => {
  const db = makeDb({ accountCreatedAt: 1700000000000 });
  const service = createTreasuryService();
  const mismatch = await service.executeIdempotentFinancialTransfer(
    { DB: db.DB },
    transferArgs(db.DB, {
      requireAccountGeneration: true,
      accountCreatedAt: 1699999999999,
    }),
  );
  assert.equal(mismatch.status, 409);
  assert.equal(mismatch.code, "ACCOUNT_GENERATION_MISMATCH");
  assert.equal(db.calls.some(call => call.method === "batch"), false);

  const valid = await service.executeIdempotentFinancialTransfer(
    { DB: db.DB },
    transferArgs(db.DB, {
      operationId: "operation-5678",
      requireAccountGeneration: true,
      accountCreatedAt: 1700000000000,
    }),
  );
  assert.equal(valid.status, "completed");
  assert.equal(valid.replayed, false);
  assert.equal(db.calls.filter(call => call.method === "batch").length, 1);
});

test("a matching operation ID replays without a second D1 batch", async () => {
  const existing = {
    operation_id: "operation-1234",
    telegram_id: 1001,
    operation_type: "treasury_deposit",
    target_id: "territory-1",
    amount: 50,
    status: "completed",
  };
  const db = makeDb({ existing });
  const service = createTreasuryService();

  const result = await service.executeIdempotentFinancialTransfer(
    { DB: db.DB },
    transferArgs(db.DB),
  );

  assert.deepEqual(result, {
    status: "completed",
    operationId: "operation-1234",
    replayed: true,
  });
  assert.equal(db.calls.some(call => call.method === "batch"), false);
});

test("reusing an operation ID for different transfer data is rejected", async () => {
  const db = makeDb({
    existing: {
      operation_id: "operation-1234",
      telegram_id: 1001,
      operation_type: "treasury_deposit",
      target_id: "territory-1",
      amount: 50,
      status: "completed",
    },
  });
  const service = createTreasuryService();

  const result = await service.executeIdempotentFinancialTransfer(
    { DB: db.DB },
    transferArgs(db.DB, { amount: 70 }),
  );

  assert.equal(result.status, 409);
  assert.match(result.error, /уже использован/);
  assert.equal(db.calls.some(call => call.method === "batch"), false);
});

test("a failed D1 batch fails closed when the account deletion lock is active", async () => {
  const db = makeDb({ locked: true, batchError: new Error("D1 constraint failure") });
  const service = createTreasuryService();

  const result = await service.executeIdempotentFinancialTransfer(
    { DB: db.DB },
    transferArgs(db.DB),
  );

  assert.equal(result.status, 409);
  assert.match(result.error, /процессе удаления/);
  assert.ok(db.calls.some(call => call.sql?.includes("SELECT 1 AS locked FROM account_deletion_locks")));
});

test("financial operation identifiers retain strict length and character bounds", () => {
  const service = createTreasuryService();
  assert.equal(service.normalizeFinancialOperationId("operation-1234"), "operation-1234");
  assert.equal(service.normalizeFinancialOperationId("short"), null);
  assert.equal(service.normalizeFinancialOperationId("operation with spaces"), null);
  assert.equal(service.normalizeFinancialOperationId("x".repeat(121)), null);
});



function createTreasuryRouteHarness() {
  const calls = { batches: [], notifications: [], sql: [] };
  let operationReads = 0;
  let operation = null;
  const DB = {
    prepare(sql) {
      const statement = {
        sql: String(sql),
        values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.sql.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("SELECT id,name FROM territories WHERE id=? AND status='approved'")) {
            return { id: "territory-1", name: "North", is_government: 0 };
          }
          if (this.sql.includes("SELECT 1 AS active_manager FROM territories")) return { active_manager: 1 };
          if (this.sql.includes("SELECT id,name,owner_telegram_id,is_government FROM territories")) {
            return { id: "territory-1", name: "North", owner_telegram_id: 1001, is_government: 0 };
          }
          if (this.sql.includes("SELECT operation_id,telegram_id,operation_type,target_id,amount,status FROM financial_operations")) {
            operationReads += 1;
            return operationReads === 1 ? null : operation;
          }
          if (this.sql.includes("SELECT created_at FROM users WHERE telegram_id=? AND status='verified'")) return { created_at: 1700000000000 };
          if (this.sql.includes("SELECT balance FROM city_treasury")) return { balance: 75 };
          if (this.sql.includes("SELECT balance FROM user_currency")) return { balance: 75 };
          if (this.sql.includes("SELECT mc_nickname FROM users")) return { mc_nickname: "Player" };
          if (this.sql.includes("SELECT 1 FROM city_memberships")) return { 1: 1 };
          return null;
        },
        async run() { return { meta: { changes: 1 } }; },
      };
      return statement;
    },
    async batch(statements) {
      calls.batches.push(statements);
      const values = statements[0].values;
      operation = {
        operation_id: values[0], telegram_id: values[1], operation_type: values[2],
        target_id: values[3], amount: values[4], status: "completed",
      };
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const service = createTreasuryService({
    requireUser: async () => ({ user: { id: 1001 } }),
    ensureWorldTables: async () => {},
    isTerritoryManager: async () => true,
    json: (body, status = 200) => ({ body, status }),
    notifyTerritoryManagers: async (...args) => calls.notifications.push(args),
    escapeHtml: value => String(value),
  });
  return { DB, service, calls };
}

async function runTreasuryRoute(service, DB, route) {
  const request = new Request("https://voxygen.test/api/treasury/" + route, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ territoryId: "territory-1", amount: 25, operationId: "operation-1234", accountCreatedAt: 1700000000000, legacyOperationKey: false }),
  });
  const method = route === "deposit" ? "treasuryDeposit" : route === "donate" ? "treasuryDonate" : "treasuryWithdraw";
  return service[method](request, { DB });
}

test("treasury deposit rechecks current membership or manager role and deletion lock in the debit statement", async () => {
  const h = createTreasuryRouteHarness();
  await runTreasuryRoute(h.service, h.DB, "deposit");
  const debit = h.calls.batches[0][1];
  assert.match(debit.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(debit.sql, /EXISTS\(SELECT 1 FROM territories WHERE id=\? AND status='approved'\)/);
  assert.match(debit.sql, /EXISTS\(SELECT 1 FROM territories WHERE id=\? AND owner_telegram_id=\?\)/);
  assert.match(debit.sql, /EXISTS\(SELECT 1 FROM territories WHERE id=\? AND owner_telegram_id=\?\)/);
  assert.match(debit.sql, /EXISTS\(SELECT 1 FROM territory_managers WHERE territory_id=\? AND telegram_id=\?\)/);
  assert.deepEqual(debit.values.slice(-4), ["territory-1", 1001, "territory-1", 1001]);
  assert.match(debit.sql, /EXISTS\(SELECT 1 FROM city_memberships WHERE territory_id=\? AND telegram_id=\?\)/);
  assert.equal(debit.values[4], 1001);
  assert.deepEqual(debit.values.slice(7), ["territory-1", 1001, "territory-1", 1001, "territory-1", 1001]);
});

test("treasury donation rechecks an active non-government territory and excludes deletion-locked managers atomically", async () => {
  const h = createTreasuryRouteHarness();
  await runTreasuryRoute(h.service, h.DB, "donate");
  const debit = h.calls.batches[0][1];
  assert.match(debit.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(debit.sql, /status='approved' AND COALESCE\(is_government,0\)<>1/);
  assert.match(debit.sql, /t.owner_telegram_id IS NOT NULL AND NOT EXISTS\(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=t.owner_telegram_id\)/);
  assert.match(debit.sql, /territory_managers tm WHERE tm.territory_id=t.id\s+AND NOT EXISTS\(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=tm.telegram_id\)/);
  assert.equal(debit.values[4], 1001);
  assert.equal(debit.values.at(-1), "territory-1");
  const managerLookup = h.calls.sql.find(call => call.sql.includes("SELECT 1 AS active_manager FROM territories"));
  assert.match(managerLookup.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=t.owner_telegram_id\)/);
  assert.match(managerLookup.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks l WHERE l.telegram_id=tm.telegram_id\)/);
});

test("treasury withdrawal rechecks manager role and active territory at the balance update", async () => {
  const h = createTreasuryRouteHarness();
  await runTreasuryRoute(h.service, h.DB, "withdraw");
  const debit = h.calls.batches[0][1];
  assert.match(debit.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(debit.sql, /EXISTS\(SELECT 1 FROM territories WHERE id=\? AND status='approved'\)/);
  assert.match(debit.sql, /EXISTS\(SELECT 1 FROM territory_managers WHERE territory_id=\? AND telegram_id=\?\)/);
});
