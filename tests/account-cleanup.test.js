import test from "node:test";
import assert from "node:assert/strict";
import { completeRequiredAccountCleanup } from "../bot/src/worker.js";

class CleanupD1 {
  constructor(failSql = null) {
    this.failSql = failSql;
    this.executed = [];
  }

  async batch(statements) { return Promise.all(statements.map(statement => statement.run())); }

  prepare(sql) {
    const execute = async (values = []) => {
      if (sql.startsWith("CREATE TABLE") || sql.startsWith("CREATE TRIGGER") || sql.startsWith("CREATE INDEX")) return { success: true, meta: { changes: 0 } };
      this.executed.push({ sql, values });
      if (this.failSql && sql.includes(this.failSql)) {
        throw new Error(`simulated D1 failure: ${this.failSql}`);
      }
      return { success: true, meta: { changes: 1 } };
    };
    return {
      all: async () => ({ results: [{ name: "finalizing_at" }] }),
      run: async () => execute(),
      bind: (...values) => ({
        all: async () => ({ results: sql.includes("SELECT id FROM screenshots") ? [{ id: "shot-1" }] : [] }),
        run: async () => execute(values),
      }),
    };
  }}

const requiredStatements = [
  ["manager_change_votes (request)", "DELETE FROM manager_change_votes WHERE request_id IN"],
  ["manager_change_votes (voter)", "DELETE FROM manager_change_votes WHERE voter_telegram_id"],
  ["manager_change_requests", "DELETE FROM manager_change_requests"],
  ["territory_approval_sessions", "DELETE FROM territory_approval_sessions WHERE inspector_chat_id=?"],
  ["inspectors (grantor)", "UPDATE inspectors SET added_by=NULL"],
  ["inspectors", "DELETE FROM inspectors"],
  ["territory_managers (grantor)", "UPDATE territory_managers SET granted_by=0"],
  ["territories (requester)", "UPDATE territories SET requested_by_id=0"],
  ["territory_awards (grantor)", "UPDATE territory_awards SET awarded_by_telegram_id=0"],
  ["customization_categories (creator)", "UPDATE customization_categories SET created_by=0"],
  ["customization_items (creator)", "UPDATE customization_items SET created_by=0"],
  ["telegram_award_packs (creator)", "UPDATE telegram_award_packs SET added_by_telegram_id=0"],
  ["customization_discounts (updater)", "UPDATE customization_discounts SET updated_by_telegram_id=NULL"],
  ["theme_access_settings (updater)", "UPDATE theme_access_settings SET updated_by=0"],
  ["global_setting_overrides (updater)", "UPDATE global_setting_overrides SET updated_by=0"],
  ["user_items", "DELETE FROM user_items"],
  ["user_currency", "DELETE FROM user_currency"],
  ["financial_operations", "DELETE FROM financial_operations"],
  ["bank_transactions (actor)", "DELETE FROM bank_transactions WHERE actor_telegram_id=?"],
  ["bank_transactions (recipient)", "UPDATE bank_transactions SET target_telegram_id=NULL,target_query=''"],
  ["gem_spend_log", "DELETE FROM gem_spend_log"],
  ["visual_discount_operations", "DELETE FROM visual_discount_operations"],
  ["comment_replies", "DELETE FROM comment_replies WHERE telegram_id=?"],
  ["comments", "DELETE FROM comments WHERE telegram_id=?"],
  ["screenshots", "DELETE FROM screenshots WHERE telegram_id=?"],
  ["screenshot media references", "DELETE FROM screenshot_media_messages WHERE screenshot_id=?"],
  ["screenshots (moderator attribution)", "UPDATE screenshots SET moderated_by=0"],
  ["ratings", "DELETE FROM ratings"],
  ["inspector_ratings", "DELETE FROM inspector_ratings"],
];

for (const [table, statement] of requiredStatements) {
  test(`required account cleanup propagates a failure in ${table}`, async () => {
    const db = new CleanupD1(statement);
    await assert.rejects(
      completeRequiredAccountCleanup({ DB: db }, 12345),
      (error) => error.message.includes(`simulated D1 failure: ${statement}`),
    );
    assert.equal(db.executed.length, requiredStatements.findIndex(([name]) => name === table) + 1);
  });
}

test("required account cleanup processes manager relations and personal tables in order", async () => {
  const db = new CleanupD1();
  await completeRequiredAccountCleanup({ DB: db }, 12345);
  assert.deepEqual(
    db.executed.map((entry) => entry.sql.startsWith("UPDATE")
      ? entry.sql.match(/UPDATE [a-z_]+ SET [a-z_]+=[^ ]+/)?.[0]
      : entry.sql.match(/DELETE FROM [a-z_]+/)?.[0]),
    requiredStatements.map(([, statement]) => statement.startsWith("UPDATE")
      ? statement.match(/UPDATE [a-z_]+ SET [a-z_]+=[^ ]+/)?.[0]
      : statement.match(/DELETE FROM [a-z_]+/)?.[0]),
  );
  assert.ok(db.executed.every((entry) => entry.values.some((value) => String(value) === "12345")));
});
