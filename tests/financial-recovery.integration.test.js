import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTreasuryService } from "../bot/src/features/treasury/service.js";
import { applyBankBalanceChange } from "../bot/src/features/treasury/telegram-bank.js";

const nodeMajor = Number(process.versions.node.split(".")[0]);
const sqliteModule = nodeMajor >= 22 ? await import("node:sqlite") : null;

function createSqliteD1(db) {
  function prepare(sql, values = []) {
    const statement = db.prepare(sql);
    return {
      bind(...nextValues) { return prepare(sql, nextValues); },
      first() { const row = statement.get(...values); return row ? { ...row } : null; },
      all() { return { results: statement.all(...values).map(row => ({ ...row })) }; },
      run() {
        const result = statement.run(...values);
        return { success: true, meta: { changes: Number(result.changes || 0) } };
      },
    };
  }
  return {
    prepare: sql => prepare(sql),
    batch(statements) {
      db.exec("BEGIN");
      try {
        const results = statements.map(statement => statement.run());
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

test("financial transfer commits reservation, both balances and terminal status atomically; replay does not debit twice", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE financial_operations (
        operation_id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL, operation_type TEXT NOT NULL,
        target_id TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE user_currency (telegram_id INTEGER PRIMARY KEY, balance INTEGER NOT NULL);
      CREATE TABLE city_treasury (territory_id TEXT PRIMARY KEY, balance INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE account_deletion_locks (telegram_id INTEGER PRIMARY KEY);
      INSERT INTO user_currency VALUES (101,100);
      INSERT INTO city_treasury VALUES ('city-1',10,1);
    `);
    const DB = createSqliteD1(db);
    const service = createTreasuryService({});
    const args = {
      operationId: "operation-0001",
      telegramId: 101,
      operationType: "treasury_deposit",
      targetId: "city-1",
      amount: 30,
      debitStatement: DB.prepare("UPDATE user_currency SET balance=balance-? WHERE telegram_id=? AND balance>=? AND changes()=1").bind(30,101,30),
      creditStatement: DB.prepare("UPDATE city_treasury SET balance=balance+?,updated_at=? WHERE territory_id=? AND changes()=1").bind(30,2,"city-1"),
    };

    const first = await service.executeIdempotentFinancialTransfer({ DB }, args);
    assert.equal(first.status, "completed");
    assert.equal(db.prepare("SELECT balance FROM user_currency WHERE telegram_id=101").get().balance, 70);
    assert.equal(db.prepare("SELECT balance FROM city_treasury WHERE territory_id='city-1'").get().balance, 40);
    assert.equal(db.prepare("SELECT status FROM financial_operations WHERE operation_id='operation-0001'").get().status, "completed");

    let batchCalls = 0;
    const guardedDB = { ...DB, batch(...batchArgs) { batchCalls += 1; return DB.batch(...batchArgs); } };
    const replay = await service.executeIdempotentFinancialTransfer({ DB: guardedDB }, args);
    assert.equal(replay.status, "completed");
    assert.equal(replay.replayed, true);
    assert.equal(batchCalls, 0);
    assert.equal(db.prepare("SELECT balance FROM user_currency WHERE telegram_id=101").get().balance, 70);
    assert.equal(db.prepare("SELECT balance FROM city_treasury WHERE territory_id='city-1'").get().balance, 40);
  } finally {
    db.close();
  }
});

test("insufficient funds produce a rejected operation without changing either balance", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE financial_operations (
        operation_id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL, operation_type TEXT NOT NULL,
        target_id TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE user_currency (telegram_id INTEGER PRIMARY KEY, balance INTEGER NOT NULL);
      CREATE TABLE city_treasury (territory_id TEXT PRIMARY KEY, balance INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE account_deletion_locks (telegram_id INTEGER PRIMARY KEY);
      INSERT INTO user_currency VALUES (101,20);
      INSERT INTO city_treasury VALUES ('city-1',10,1);
    `);
    const DB = createSqliteD1(db);
    const service = createTreasuryService({});
    const result = await service.executeIdempotentFinancialTransfer({ DB }, {
      operationId: "operation-0002",
      telegramId: 101,
      operationType: "treasury_deposit",
      targetId: "city-1",
      amount: 30,
      debitStatement: DB.prepare("UPDATE user_currency SET balance=balance-? WHERE telegram_id=? AND balance>=? AND changes()=1").bind(30,101,30),
      creditStatement: DB.prepare("UPDATE city_treasury SET balance=balance+?,updated_at=? WHERE territory_id=? AND changes()=1").bind(30,2,"city-1"),
    });
    assert.equal(result.status, "rejected");
    assert.equal(db.prepare("SELECT balance FROM user_currency WHERE telegram_id=101").get().balance, 20);
    assert.equal(db.prepare("SELECT balance FROM city_treasury WHERE territory_id='city-1'").get().balance, 10);
    assert.equal(db.prepare("SELECT status FROM financial_operations WHERE operation_id='operation-0002'").get().status, "rejected");
  } finally {
    db.close();
  }
});

test("a pre-existing processing financial key is reported but never replayed automatically", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE financial_operations (
        operation_id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL, operation_type TEXT NOT NULL,
        target_id TEXT NOT NULL, amount INTEGER NOT NULL, status TEXT NOT NULL,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
      );
      CREATE TABLE user_currency (telegram_id INTEGER PRIMARY KEY, balance INTEGER NOT NULL);
      CREATE TABLE city_treasury (territory_id TEXT PRIMARY KEY, balance INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE account_deletion_locks (telegram_id INTEGER PRIMARY KEY);
      INSERT INTO user_currency VALUES (101,100);
      INSERT INTO city_treasury VALUES ('city-1',10,1);
      INSERT INTO financial_operations VALUES ('operation-0003',101,'treasury_deposit','city-1',30,'processing',100,100);
    `);
    const DB = createSqliteD1(db);
    let batchCalls = 0;
    const guardedDB = { ...DB, batch() { batchCalls += 1; throw new Error("must not replay"); } };
    const service = createTreasuryService({});
    const result = await service.executeIdempotentFinancialTransfer({ DB: guardedDB }, {
      operationId: "operation-0003",
      telegramId: 101,
      operationType: "treasury_deposit",
      targetId: "city-1",
      amount: 30,
      debitStatement: DB.prepare("UPDATE user_currency SET balance=balance-? WHERE telegram_id=? AND balance>=? AND changes()=1").bind(30,101,30),
      creditStatement: DB.prepare("UPDATE city_treasury SET balance=balance+?,updated_at=? WHERE territory_id=? AND changes()=1").bind(30,2,"city-1"),
    });
    assert.equal(result.status, "processing");
    assert.equal(result.replayed, true);
    assert.equal(batchCalls, 0);
    assert.equal(db.prepare("SELECT balance FROM user_currency WHERE telegram_id=101").get().balance, 100);
    assert.equal(db.prepare("SELECT balance FROM city_treasury WHERE territory_id='city-1'").get().balance, 10);
  } finally {
    db.close();
  }
});

test("bank transaction processing is finalized atomically and replay cannot move the balance twice", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE bank_transactions (
        id TEXT PRIMARY KEY, update_id INTEGER NOT NULL UNIQUE, chat_id INTEGER NOT NULL,
        message_id INTEGER NOT NULL, actor_telegram_id INTEGER NOT NULL, target_telegram_id INTEGER,
        target_query TEXT NOT NULL, amount INTEGER NOT NULL, direction TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'processing', balance_after INTEGER,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, note TEXT
      );
      CREATE TABLE user_currency (telegram_id INTEGER PRIMARY KEY, balance INTEGER NOT NULL);
      CREATE TABLE city_treasury (territory_id TEXT PRIMARY KEY, balance INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE account_deletion_locks (telegram_id INTEGER PRIMARY KEY);
      INSERT INTO user_currency VALUES (202,100);
      INSERT INTO bank_transactions(id,update_id,chat_id,message_id,actor_telegram_id,target_query,amount,direction,status,created_at,updated_at)
      VALUES ('bank-row-1',7701,9001,88,9001,'Player',40,'debit','processing',100,100);
    `);
    const DB = createSqliteD1(db);
    const args = {
      updateId: 7701, targetType: "user", targetId: 202, amount: 40,
      direction: "debit", ledgerDirection: "out", now: 200,
      successNote: "completed", rejectedNote: "insufficient funds",
    };
    const first = await applyBankBalanceChange({ DB }, args);
    assert.equal(first.status, "success");
    assert.equal(first.balanceAfter, 60);
    assert.equal(db.prepare("SELECT balance FROM user_currency WHERE telegram_id=202").get().balance, 60);

    const second = await applyBankBalanceChange({ DB }, args);
    assert.equal(second.status, "success");
    assert.equal(second.replayed, true);
    assert.equal(db.prepare("SELECT balance FROM user_currency WHERE telegram_id=202").get().balance, 60);
  } finally {
    db.close();
  }
});


test("the documented Cloudflare recovery query pack contains SELECT statements only", () => {
  const sql = readFileSync(new URL("../docs/operations/READ_ONLY_RECOVERY_QUERIES.sql", import.meta.url), "utf8");
  const statements = sql
    .replace(/^\\s*--.*$/gm, "")
    .split(";")
    .map(statement => statement.trim())
    .filter(Boolean);
  assert.equal(statements.length, 6);
  assert.ok(statements.every(statement => /^SELECT\\b/i.test(statement)), statements.join("\\n---\\n"));
  assert.ok(statements.every(statement => !/\\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|REPLACE)\\b/i.test(statement)));
});
