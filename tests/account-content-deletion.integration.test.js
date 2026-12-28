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
        return { results: prepared.all(...values).map(row => ({ ...row })) };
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
    CREATE TABLE territory_managers (territory_id TEXT, telegram_id INTEGER, granted_by INTEGER, granted_at INTEGER);
    CREATE TABLE territories (id TEXT, name TEXT, owner_telegram_id INTEGER, status TEXT, requested_by_id INTEGER);
    CREATE TABLE territory_awards (awarded_by_telegram_id INTEGER);
    CREATE TABLE customization_categories (created_by INTEGER);
    CREATE TABLE customization_items (created_by INTEGER);
    CREATE TABLE telegram_award_packs (added_by_telegram_id INTEGER);
    CREATE TABLE customization_discounts (updated_by_telegram_id INTEGER);
    CREATE TABLE user_items (item_id TEXT, telegram_id INTEGER);
    CREATE TABLE user_currency (telegram_id INTEGER);
    CREATE TABLE financial_operations (telegram_id INTEGER);
    CREATE TABLE bank_transactions (actor_telegram_id INTEGER, target_telegram_id INTEGER, target_query TEXT);
    CREATE TABLE gem_spend_log (telegram_id INTEGER);
    CREATE TABLE visual_discount_operations (actor_telegram_id INTEGER);
    CREATE TABLE users (telegram_id INTEGER, telegram_username TEXT, mc_nickname TEXT, status TEXT);
    CREATE TABLE user_directory (telegram_id INTEGER, telegram_username TEXT, mc_nickname TEXT);
    CREATE TABLE pre_registered_users (telegram_username TEXT, mc_nickname TEXT);
    CREATE TABLE city_memberships (territory_id TEXT, telegram_id INTEGER);
    CREATE TABLE city_customization (territory_id TEXT, marker_item_id TEXT);
    CREATE TABLE city_invites (target_telegram_id INTEGER, invited_by INTEGER, target_nickname TEXT);
    CREATE TABLE user_preferences (telegram_id INTEGER);
    CREATE TABLE territory_notification_preferences (telegram_id INTEGER);
    CREATE TABLE event_reminders (telegram_id INTEGER);
    CREATE TABLE event_create_requests (telegram_id INTEGER);
    CREATE TABLE events (id TEXT PRIMARY KEY, created_by INTEGER, title TEXT, description TEXT, event_date TEXT, event_time TEXT, place TEXT, territory_id TEXT, image_file_id TEXT, image_data TEXT, extra_json TEXT, updated_at INTEGER);
    CREATE TABLE comments (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL, author_mc_nickname TEXT, telegram_username TEXT);
    CREATE TABLE comment_replies (id TEXT PRIMARY KEY, comment_id TEXT NOT NULL, telegram_id INTEGER NOT NULL, author_mc_nickname TEXT);
    CREATE TABLE screenshots (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL, telegram_username TEXT, author_mc_nickname TEXT, moderated_by INTEGER, created_at INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE screenshot_media_messages (screenshot_id TEXT NOT NULL, chat_id TEXT NOT NULL, message_id INTEGER NOT NULL, kind TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(screenshot_id,chat_id,message_id));
    CREATE TABLE ratings (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL);
    CREATE TABLE inspector_ratings (id TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL);
  `);
}

test("account content deletion integration preserves other authors and detaches moderation attribution", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    seedSchema(db);
    db.exec(`
      INSERT INTO comments(id,telegram_id,author_mc_nickname,telegram_username) VALUES ('owned-comment',101,'DeletedNick','deleted_user'),('other-comment',202,'OtherNick','other_user');
      INSERT INTO comment_replies(id,comment_id,telegram_id,author_mc_nickname) VALUES
        ('reply-by-account','other-comment',101,'DeletedNick'),
        ('reply-under-owned-comment','owned-comment',202,'OtherNick'),
        ('other-authors-reply','other-comment',202,'OtherNick');
      INSERT INTO screenshots(id,telegram_id,telegram_username,author_mc_nickname,moderated_by) VALUES
        ('owned-shot',101,'deleted_user','DeletedNick',202),
        ('other-shot',202,'other_user','OtherNick',101);
      INSERT INTO screenshot_media_messages(screenshot_id,chat_id,message_id,kind,created_at) VALUES ('owned-shot','-100123',77,'storage',1234);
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

    assert.deepEqual(db.prepare("SELECT id,telegram_id,author_mc_nickname FROM comments ORDER BY id").all().map(row => ({...row})), [
      { id: "other-comment", telegram_id: 202, author_mc_nickname: "OtherNick" },
      { id: "owned-comment", telegram_id: 0, author_mc_nickname: "DeletedNick" },
    ]);
    assert.deepEqual(db.prepare("SELECT id,telegram_id,author_mc_nickname FROM comment_replies ORDER BY id").all().map(row => ({...row})), [
      { id: "other-authors-reply", telegram_id: 202, author_mc_nickname: "OtherNick" },
      { id: "reply-by-account", telegram_id: 0, author_mc_nickname: "DeletedNick" },
      { id: "reply-under-owned-comment", telegram_id: 202, author_mc_nickname: "OtherNick" },
    ]);
    assert.deepEqual(db.prepare("SELECT id,telegram_id,author_mc_nickname,moderated_by FROM screenshots ORDER BY id").all().map(row => ({ ...row })), [
      { id: "other-shot", telegram_id: 202, author_mc_nickname: "OtherNick", moderated_by: 0 },
      { id: "owned-shot", telegram_id: 0, author_mc_nickname: "DeletedNick", moderated_by: 202 },
    ]);
    assert.deepEqual(db.prepare("SELECT id FROM ratings").all().map(row => row.id), ["other-rating"]);
    assert.deepEqual(db.prepare("SELECT id FROM inspector_ratings").all().map(row => row.id), ["other-inspector-rating"]);
    assert.deepEqual(db.prepare("SELECT actor_telegram_id,target_telegram_id,target_query FROM bank_transactions").all().map(row => ({ ...row })), [
      { actor_telegram_id: 202, target_telegram_id: null, target_query: "" },
    ]);
    assert.deepEqual(db.prepare("SELECT screenshot_id,chat_id,message_id,kind FROM screenshot_media_messages").all().map(row => ({ ...row })), [
      { screenshot_id: "owned-shot", chat_id: "-100123", message_id: 77, kind: "storage" },
    ]);
    assert.deepEqual(db.prepare("SELECT screenshot_id,chat_id,message_id,kind FROM screenshot_media_messages").all().map(row => ({ ...row })), [
      { screenshot_id: "owned-shot", chat_id: "-100123", message_id: 77, kind: "storage" },
    ]);
    assert.deepEqual(deletedMedia, []);
  } finally {
    db.close();
  }
});


test("full account cleanup retains every event field and detaches only its creator", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    seedSchema(db);
    db.exec(`
      INSERT INTO users(telegram_id,telegram_username,mc_nickname,status) VALUES (101,'deleted_user','DeletedNick','verified');
      INSERT INTO user_directory(telegram_id,telegram_username,mc_nickname) VALUES (101,'deleted_user','DeletedNick');
      INSERT INTO events(id,created_by,title,description,event_date,event_time,place,territory_id,image_file_id,image_data,extra_json,updated_at)
      VALUES
        ('kept-event',101,'Tournament','Full description','2027-01-03','18:45','Old Town','territory-1','telegram-file','legacy-image-payload','{"rounds":3}',123456),
        ('other-event',202,'Other event','Other description','2027-01-04','19:00','Other place','territory-2',NULL,NULL,'{"rounds":1}',123457);
      INSERT INTO comments(id,telegram_id,author_mc_nickname,telegram_username) VALUES ('owned-comment',101,'DeletedNick','deleted_user'),('other-comment',202,'OtherNick','other_user');
      INSERT INTO comment_replies(id,comment_id,telegram_id,author_mc_nickname) VALUES
        ('reply-by-account','other-comment',101,'DeletedNick'),
        ('reply-under-owned-comment','owned-comment',202,'OtherNick'),
        ('other-authors-reply','other-comment',202,'OtherNick');
      INSERT INTO screenshots(id,telegram_id,telegram_username,author_mc_nickname,moderated_by) VALUES ('owned-shot',101,'deleted_user','DeletedNick',202),('other-shot',202,'other_user','OtherNick',101);
      INSERT INTO screenshot_media_messages(screenshot_id,chat_id,message_id,kind,created_at) VALUES ('owned-shot','-100123',77,'storage',1234);
      INSERT INTO ratings(id,telegram_id) VALUES ('owned-rating',101),('other-rating',202);
      INSERT INTO inspector_ratings(id,telegram_id) VALUES ('owned-inspector-rating',101),('other-inspector-rating',202);
      INSERT INTO event_create_requests(telegram_id) VALUES (101),(202);
      INSERT INTO event_reminders(telegram_id) VALUES (101),(202);
      INSERT INTO bank_transactions(actor_telegram_id,target_telegram_id,target_query) VALUES (202,101,'deleted recipient'),(101,202,'deleted sender');
    `);

    const deletedMedia = [];
    const service = createAccountCleanupService({
      ensureWorldTables: async () => {},
      ensureUserPreferenceTables: async () => {},
      ensureEventsTables: async () => {},
      ensureManagerChangeTables: async () => {},
      ensureApprovalSessionsTable: async () => {},
      hideRecruitmentIfContactLost: async () => {},
      deleteScreenshotMediaMessages: async (_env, screenshotId) => { deletedMedia.push(screenshotId); },
    });
    await service.removeManagedUserRelations({ DB: createSqliteD1(db) }, 101);

    const events = db.prepare("SELECT * FROM events ORDER BY id").all().map(row => ({ ...row }));
    assert.deepEqual(events, [
      {
        id: "kept-event", created_by: 0, title: "Tournament", description: "Full description",
        event_date: "2027-01-03", event_time: "18:45", place: "Old Town", territory_id: "territory-1",
        image_file_id: "telegram-file", image_data: "legacy-image-payload", extra_json: '{"rounds":3}', updated_at: 123456,
      },
      {
        id: "other-event", created_by: 202, title: "Other event", description: "Other description",
        event_date: "2027-01-04", event_time: "19:00", place: "Other place", territory_id: "territory-2",
        image_file_id: null, image_data: null, extra_json: '{"rounds":1}', updated_at: 123457,
      },
    ]);
    assert.deepEqual(db.prepare("SELECT telegram_id FROM event_create_requests ORDER BY telegram_id").all().map(row => row.telegram_id), [202]);
    assert.deepEqual(db.prepare("SELECT telegram_id FROM event_reminders ORDER BY telegram_id").all().map(row => row.telegram_id), [202]);
    assert.deepEqual(db.prepare("SELECT id,telegram_id,author_mc_nickname FROM comments ORDER BY id").all().map(row => ({...row})), [
      { id: "other-comment", telegram_id: 202, author_mc_nickname: "OtherNick" },
      { id: "owned-comment", telegram_id: 0, author_mc_nickname: "DeletedNick" },
    ]);
    assert.deepEqual(db.prepare("SELECT id,telegram_id,author_mc_nickname FROM comment_replies ORDER BY id").all().map(row => ({...row})), [
      { id: "other-authors-reply", telegram_id: 202, author_mc_nickname: "OtherNick" },
      { id: "reply-by-account", telegram_id: 0, author_mc_nickname: "DeletedNick" },
      { id: "reply-under-owned-comment", telegram_id: 202, author_mc_nickname: "OtherNick" },
    ]);
    assert.deepEqual(db.prepare("SELECT id,telegram_id,author_mc_nickname,moderated_by FROM screenshots ORDER BY id").all().map(row => ({ ...row })), [
      { id: "other-shot", telegram_id: 202, author_mc_nickname: "OtherNick", moderated_by: 0 },
      { id: "owned-shot", telegram_id: 0, author_mc_nickname: "DeletedNick", moderated_by: 202 },
    ]);
    assert.deepEqual(deletedMedia, []);
  } finally {
    db.close();
  }
});
