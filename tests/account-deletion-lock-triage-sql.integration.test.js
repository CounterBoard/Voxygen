import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const nodeMajor = Number(process.versions.node.split(".")[0]);
const sqliteModule = nodeMajor >= 22 ? await import("node:sqlite") : null;

const queryPath = new URL("../docs/operations/ACCOUNT_DELETION_LOCK_TRIAGE.sql", import.meta.url);
const querySource = readFileSync(queryPath, "utf8");
const queries = querySource
  .split(";")
  .map(statement => statement
    .split("\n")
    .filter(line => !line.trimStart().startsWith("--"))
    .join("\n")
    .trim())
  .filter(Boolean);

test("account deletion lock triage SQL is read-only and distinguishes identity states without releasing locks", { skip: !sqliteModule }, () => {
  assert.equal(queries.length, 2, "triage SQL must keep its two SELECT statements");
  for (const query of queries) assert.match(query, /^SELECT\b/i, query);

  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE users (
        telegram_id INTEGER PRIMARY KEY,
        status TEXT NOT NULL
      );
      CREATE TABLE user_directory (
        id TEXT PRIMARY KEY,
        telegram_id INTEGER NOT NULL,
        hidden INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE inspectors (
        telegram_id INTEGER PRIMARY KEY,
        telegram_username TEXT,
        added_by INTEGER,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE account_deletion_locks (
        telegram_id INTEGER PRIMARY KEY,
        locked_at INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT 'managed_delete'
      );
    `);

    const now = Date.now();
    const old = now - (25 * 60 * 60 * 1000);
    db.prepare("INSERT INTO users(telegram_id,status) VALUES (?,?)").run(1001, "removed");
    db.prepare("INSERT INTO inspectors(telegram_id,telegram_username,added_by,created_at) VALUES (?,?,?,?)")
      .run(1002, "test_inspector", 1, now);
    db.prepare("INSERT INTO user_directory(id,telegram_id,hidden) VALUES (?,?,?)")
      .run("directory-1003", 1003, 0);

    const insertLock = db.prepare("INSERT INTO account_deletion_locks(telegram_id,locked_at,reason) VALUES (?,?,?)");
    for (const [telegramId, lockedAt, reason] of [
      [1001, old, "managed_delete"], // account row remains
      [1002, old, "managed_delete"], // inspector-only identity
      [1003, old, "legacy_purge"],   // directory row remains
      [1004, old, "managed_delete"], // no known identity row
      [1005, old, "managed_delete"], // configured main inspector: must be checked outside SQL
      [1006, now - 60 * 60 * 1000, "managed_delete"], // younger than the 24-hour triage threshold
    ]) insertLock.run(telegramId, lockedAt, reason);

    const changesBefore = db.prepare("SELECT total_changes() AS count").get().count;
    const lockRows = db.prepare(queries[0]).all();
    const aggregate = db.prepare(queries[1]).get();
    const changesAfter = db.prepare("SELECT total_changes() AS count").get().count;

    assert.equal(lockRows.length, 6);
    const byId = new Map(lockRows.map(row => [row.telegram_id, row]));
    assert.equal(byId.get(1001).has_user_row, 1);
    assert.equal(byId.get(1001).user_status, "removed");
    assert.equal(byId.get(1002).has_inspector_row, 1);
    assert.equal(byId.get(1003).has_directory_row, 1);
    assert.equal(byId.get(1004).has_user_row, 0);
    assert.equal(byId.get(1004).has_directory_row, 0);
    assert.equal(byId.get(1004).has_inspector_row, 0);
    assert.equal(byId.get(1005).has_user_row, 0);
    assert.equal(byId.get(1005).has_inspector_row, 0);
    assert.ok(byId.get(1006).age_hours < 24);

    // The configured INSPECTOR_CHAT_ID is a Worker secret and cannot be inferred by this SQL.
    // The main-inspector fixture therefore remains a manual identity cross-check candidate.
    assert.equal(aggregate.total_locks, 6);
    assert.equal(aggregate.older_than_24h, 5);
    assert.equal(aggregate.without_user_or_inspector, 4);
    assert.equal(changesAfter, changesBefore, "triage queries must not mutate rows");

    assert.equal(
      db.prepare("SELECT COUNT(*) AS count FROM account_deletion_locks").get().count,
      6,
      "all locks must remain present after read-only triage"
    );
  } finally {
    db.close();
  }
});
