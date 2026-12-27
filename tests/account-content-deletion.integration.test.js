import test from "node:test";
import assert from "node:assert/strict";
import { createAccountCleanupService } from "../bot/src/features/admin-tools/account-cleanup-service.js";

const nodeMajor = Number(process.versions.node.split(".")[0]);
const sqliteModule = nodeMajor >= 22 ? await import("node:sqlite") : null;

function createSqliteD1(db) {
  function statement(sql, values = []) {
    const prepared = db.prepare(sql);
    return {
      run() {
        const result = prepared.run(...values);
        return { success: true, meta: { changes: Number(result.changes || 0) } };
      },
      all() {
        return { results: prepared.all(...values) };
      },
      first() {
        return prepared.get(...values) || null;
      },
      bind(...nextValues) {
        return statement(sql, nextValues);
      },
    };
  }
  return { prepare: sql => statement(sql) };
}

function seedSchema(db) {
  db.exec(`
    CREATE TABLE manager_change_votes (request_id TEXT, voter_telegram_id INTEGER);
    CREATE TABLE manager_change_requests (id TEXT, target_telegram_id INTEGER, initiator_telegram_id INTEGER);
    CREATE TABLE territory_approval_sessions (inspector_chat_id TEXT);
    CREATE TABLE inspectors (telegram_id INTEGER, added_by INTEGER);
    CREATE TABLE territory_managers (telegram_id INTEGER, granted_by INTEGER);
    CREATE TABLE territories (requested_by_id INTEGER);
    CREATE TABLE territory_awards (awarded_by_telegram_id INTEGER);
    CREATE TABLE customization_categories (created_by INTEGER);
    CREATE TABLE customization_items (created_by INTEGER);
    CREATE TABLE telegram_award_packs (added_by_telegram_id INTEGER);
    CREATE TABLE customization_discounts (updated_by_telegram_id INTEGER);
    CREATE TABLE user_items (telegram_id INTEGER);
    CREATE TABLE user_currency (telegram_id INTEGER);
    CREATE TABLE financial_operations (telegram_id INTEGER);
    CREATE TABLE bank_transactions (actor_telegram_id INTEGER, target_telegram_id INTEGER, target_query TEXT);
    CREATE TABLE gem_spend_log (telegram_id INTEGER);
    CREATE TABLE visual_discount_operations (actor_telegram_id INTEGER);
    CREATE TABLE comments (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL);
    CREATE TABLE comment_replies (id TEXT PRIMARY KEY, comment_id TEXT NOT NULL, telegram_id INTEGER NOT NULL);
    CREATE TABLE screenshots (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL, moderated_by INTEGER);
    CREATE TABLE ratings (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL);
    CREATE TABLE inspector_ratings (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL);
  `);
}

test("account content deletion integration preserves other authors and detaches moderation attribution", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    seedSchema(db);
    db.exec(`
      INSERT INTO comments(id,telegram_id) VALUES ('owned-comment',101),('other-comment',202);
      INSERT INTO comment_replies(id,comment_id,telegram_id) VALUES
        ('reply-by-account','other-comment',101),
        ('reply-under-owned-comment','owned-comment',202),
        ('other-authors-reply','other-comment',202);
      INSERT INTO screenshots(id,telegram_id,moderated_by) VALUES
        ('owned-shot',101,202),
        ('other-shot',202,101);
      INSERT INTO ratings(id,telegram_id) VALUES ('owned-rating',101),('other-rating',202);
      INSERT INTO inspector_ratings(id,telegram_id) VALUES ('owned-inspector-rating',101),('other-inspector-rating',202);
      INSERT INTO bank_transactions(actor_telegram_id,target_telegram_id,target_query) VALUES
        (202,101,'deleted recipient'),
        (101,202,'deleted sender');
    `);

    const deletedMedia = [];
    const service = createAccountCleanupService({
      ensureManagerChangeTables: async () => {},
      deleteScreenshotMediaMessages: async (_env, screenshotId) => { deletedMedia.push(screenshotId); },
    });
    await service.completeRequiredAccountCleanup({ DB: createSqliteD1(db) }, 101);

    assert.deepEqual(db.prepare("SELECT id FROM comments ORDER BY id").all().map(row => row.id), ["other-comment"]);
    assert.deepEqual(db.prepare("SELECT id FROM comment_replies ORDER BY id").all().map(row => row.id), ["other-authors-reply"]);
    assert.deepEqual(db.prepare("SELECT id,telegram_id,moderated_by FROM screenshots").all(), [
      { id: "other-shot", telegram_id: 202, moderated_by: 0 },
    ]);
    assert.deepEqual(db.prepare("SELECT id FROM ratings").all().map(row => row.id), ["other-rating"]);
    assert.deepEqual(db.prepare("SELECT id FROM inspector_ratings").all().map(row => row.id), ["other-inspector-rating"]);
    assert.deepEqual(db.prepare("SELECT actor_telegram_id,target_telegram_id,target_query FROM bank_transactions").all(), [
      { actor_telegram_id: 202, target_telegram_id: null, target_query: "" },
    ]);
    assert.deepEqual(deletedMedia, ["owned-shot"]);
  } finally {
    db.close();
  }
});
