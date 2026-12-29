import test from "node:test";
import assert from "node:assert/strict";
import { createUserManagementService } from "../bot/src/features/users/management-service.js";

const nodeMajor = Number(process.versions.node.split(".")[0]);
const sqliteModule = nodeMajor >= 22 ? await import("node:sqlite") : null;

function createSqliteD1(db, { failBatchStatement } = {}) {
  let failurePending = typeof failBatchStatement === "function";
  function statement(sql, values = []) {
    const prepared = db.prepare(sql);
    return {
      async run() {
        const result = prepared.run(...values);
        return { success: true, meta: { changes: Number(result.changes || 0) } };
      },
      all() {
        return { results: prepared.all(...values).map(row => ({ ...row })) };
      },
      first() {
        const row = prepared.get(...values);
        return row ? { ...row } : null;
      },
      bind(...nextValues) {
        return statement(sql, nextValues);
      },
      sql,
    };
  }
  return {
    prepare: sql => statement(sql),
    async batch(statements) {
      db.exec("BEGIN");
      try {
        const results = [];
        for (const item of statements) {
          if (failurePending && failBatchStatement(item.sql)) {
            failurePending = false;
            throw new Error("Injected finalization batch failure");
          }
          results.push(await item.run());
        }
        db.exec("COMMIT");
        return results;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

function seed(db, status = "verified") {
  db.exec(`
    CREATE TABLE users (telegram_id INTEGER PRIMARY KEY, status TEXT NOT NULL);
    CREATE TABLE user_directory (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL, telegram_username TEXT, mc_nickname TEXT);
    CREATE TABLE account_deletion_locks (telegram_id INTEGER PRIMARY KEY, locked_at INTEGER NOT NULL, reason TEXT);
    INSERT INTO users(telegram_id,status) VALUES (12345,'${status}');
    INSERT INTO user_directory(id,telegram_id,telegram_username,mc_nickname) VALUES ('directory-12345',12345,'test_user','TestNick');
  `);
}

function createService() {
  return createUserManagementService({
    requireMainInspector: async () => ({}),
    ensureWorldTables: async () => {},
    ensureUserDirectoryTable: async () => {},
    json: (body, status = 200) => ({ body, status }),
    normalizeUsername: value => String(value || ""),
    removeManagedUserRelations: async () => {},
  });
}

function assertAccountAndLockRemain(db) {
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users WHERE telegram_id=12345").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM user_directory WHERE telegram_id=12345").get().count, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM account_deletion_locks WHERE telegram_id=12345").get().count, 1);
}

test("managed account finalization rolls back profile, directory and lock deletion together", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    seed(db);
    const env = {
      DB: createSqliteD1(db, { failBatchStatement: sql => sql.startsWith("DELETE FROM user_directory") }),
      INSPECTOR_CHAT_ID: "99999",
    };
    const service = createService();
    const request = { headers: { get: () => null } };

    const failed = await service.deleteManagedUser(request, env, "directory-12345");
    assert.equal(failed.status, 500);
    assert.equal(failed.body.code, "ACCOUNT_DELETION_INCOMPLETE");
    assertAccountAndLockRemain(db);

    const retried = await service.deleteManagedUser(request, { ...env, DB: createSqliteD1(db) }, "directory-12345");
    assert.equal(retried.status, 200);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users WHERE telegram_id=12345").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM user_directory WHERE telegram_id=12345").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM account_deletion_locks WHERE telegram_id=12345").get().count, 0);
  } finally {
    db.close();
  }
});

test("legacy removed-user purge keeps identity rows and deletion lock when finalization batch fails", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    seed(db, "removed");
    const service = createService();
    const failingEnv = { DB: createSqliteD1(db, { failBatchStatement: sql => sql.startsWith("DELETE FROM user_directory") }) };
    await service.purgeLegacyRemovedUsers(failingEnv);
    assertAccountAndLockRemain(db);

    await service.purgeLegacyRemovedUsers({ DB: createSqliteD1(db) });
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users WHERE telegram_id=12345").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM user_directory WHERE telegram_id=12345").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM account_deletion_locks WHERE telegram_id=12345").get().count, 0);
  } finally {
    db.close();
  }
});
