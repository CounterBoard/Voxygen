import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryAdministrationService } from "../bot/src/features/territories/administration-service.js";

const nodeMajor = Number(process.versions.node.split(".")[0]);
const sqliteModule = nodeMajor >= 22 ? await import("node:sqlite") : null;

function createSqliteD1(db) {
  function prepare(sql, values = []) {
    const statement = db.prepare(sql);
    return {
      bind(...nextValues) { return prepare(sql, nextValues); },
      all() { return { results: statement.all(...values).map(row => ({ ...row })) }; },
      first() { const row = statement.get(...values); return row ? { ...row } : null; },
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

function seedSchema(db) {
  db.exec(`
    CREATE TABLE territories (id TEXT PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE events (
      id TEXT PRIMARY KEY, territory_id TEXT, place TEXT, updated_at INTEGER,
      created_by INTEGER, title TEXT, description TEXT, event_date TEXT,
      event_time TEXT, image_file_id TEXT, extra_json TEXT
    );
    CREATE TABLE event_reminders (id TEXT PRIMARY KEY, event_id TEXT);
    CREATE TABLE manager_change_votes (request_id TEXT, voter_telegram_id INTEGER);
    CREATE TABLE manager_change_requests (id TEXT PRIMARY KEY, territory_id TEXT);
    CREATE TABLE territory_approval_sessions (territory_id TEXT);
    CREATE TABLE territory_notification_preferences (territory_id TEXT);
    CREATE TABLE city_memberships (territory_id TEXT);
    CREATE TABLE territory_managers (territory_id TEXT);
    CREATE TABLE city_invites (territory_id TEXT);
    CREATE TABLE comments (id TEXT PRIMARY KEY, territory_id TEXT);
    CREATE TABLE comment_replies (id TEXT PRIMARY KEY, comment_id TEXT);
    CREATE TABLE ratings (territory_id TEXT);
    CREATE TABLE inspector_ratings (territory_id TEXT);
    CREATE TABLE screenshots (id TEXT PRIMARY KEY, territory_id TEXT, created_at INTEGER);
    CREATE TABLE achievement_awards (territory_id TEXT);
    CREATE TABLE territory_awards (territory_id TEXT);
    CREATE TABLE gem_spend_log (territory_id TEXT);
    CREATE TABLE financial_operations (target_id TEXT);
    CREATE TABLE city_treasury (territory_id TEXT);
    CREATE TABLE city_items (territory_id TEXT);
    CREATE TABLE city_customization (territory_id TEXT);
  `);
}

test("territory deletion integration preserves event values and removes only territory-owned rows", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    seedSchema(db);
    db.exec(`
      INSERT INTO territories(id,name) VALUES ('city-1','Former City'),('city-2','Other City');
      INSERT INTO events(id,territory_id,place,updated_at,created_by,title,description,event_date,event_time,image_file_id,extra_json)
      VALUES
        ('event-1','city-1','Custom place',10,101,'Tournament','Full description','2027-02-01','18:00','event-file','{"rounds":4}'),
        ('event-2','city-2','Other place',20,202,'Other event','Other description','2027-02-02','19:00',NULL,'{"rounds":1}');
      INSERT INTO event_reminders(id,event_id) VALUES ('reminder-1','event-1'),('reminder-2','event-2');
      INSERT INTO manager_change_requests(id,territory_id) VALUES ('request-1','city-1'),('request-2','city-2');
      INSERT INTO manager_change_votes(request_id,voter_telegram_id) VALUES ('request-1',101),('request-2',202);
      INSERT INTO territory_approval_sessions(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO territory_notification_preferences(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO city_memberships(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO territory_managers(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO city_invites(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO comments(id,territory_id) VALUES ('comment-1','city-1'),('comment-2','city-2');
      INSERT INTO comment_replies(id,comment_id) VALUES ('reply-1','comment-1'),('reply-2','comment-2');
      INSERT INTO ratings(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO inspector_ratings(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO screenshots(id,territory_id,created_at) VALUES ('city-shot','city-1',1),('other-shot','city-2',2);
      INSERT INTO achievement_awards(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO territory_awards(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO gem_spend_log(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO financial_operations(target_id) VALUES ('city-1'),('city-2');
      INSERT INTO city_treasury(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO city_items(territory_id) VALUES ('city-1'),('city-2');
      INSERT INTO city_customization(territory_id) VALUES ('city-1'),('city-2');
    `);

    const deletedMediaIds = [];
    const service = createTerritoryAdministrationService({
      requireMainInspector: async () => ({ user: { id: 999 } }),
      ensureWorldTables: async () => {},
      ensureEventsTables: async () => {},
      ensureApprovalSessionsTable: async () => {},
      json: (body, status = 200) => ({ body, status }),
      deleteScreenshotMediaForIds: async (_env, ids) => { deletedMediaIds.push(...ids); },
    });
    const response = await service.deleteTerritory({ json: async () => ({ territoryId: "city-1" }) }, { DB: createSqliteD1(db) });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { ok: true });

    const events = db.prepare("SELECT * FROM events ORDER BY id").all().map(row => ({ ...row }));
    assert.equal(events.length, 2);
    const retainedEvent = events.find(row => row.id === "event-1");
    assert.deepEqual(
      { ...retainedEvent, place: "Former City", territory_id: null, updated_at: 0 },
      {
        id: "event-1", territory_id: null, place: "Former City", updated_at: 0,
        created_by: 101, title: "Tournament", description: "Full description",
        event_date: "2027-02-01", event_time: "18:00", image_file_id: "event-file", extra_json: '{"rounds":4}',
      },
    );
    assert.ok(Number(retainedEvent.updated_at) > 0);
    assert.equal(events.find(row => row.id === "event-2").place, "Other place");
    assert.deepEqual(db.prepare("SELECT event_id FROM event_reminders ORDER BY id").all().map(row => row.event_id), ["event-1", "event-2"]);

    for (const table of [
      "territory_approval_sessions", "territory_notification_preferences", "city_memberships",
      "territory_managers", "city_invites", "ratings", "inspector_ratings", "achievement_awards",
      "territory_awards", "gem_spend_log", "city_treasury", "city_items", "city_customization",
    ]) {
      assert.deepEqual(db.prepare(`SELECT territory_id FROM ${table}`).all().map(row => row.territory_id), ["city-2"], table);
    }
    assert.deepEqual(db.prepare("SELECT id FROM manager_change_requests").all().map(row => row.id), ["request-2"]);
    assert.deepEqual(db.prepare("SELECT request_id FROM manager_change_votes").all().map(row => row.request_id), ["request-2"]);
    assert.deepEqual(db.prepare("SELECT id FROM comments").all().map(row => row.id), ["comment-2"]);
    assert.deepEqual(db.prepare("SELECT id FROM comment_replies").all().map(row => row.id), ["reply-2"]);
    assert.deepEqual(db.prepare("SELECT id FROM screenshots").all().map(row => row.id), ["other-shot"]);
    assert.deepEqual(db.prepare("SELECT target_id FROM financial_operations").all().map(row => row.target_id), ["city-2"]);
    assert.deepEqual(db.prepare("SELECT id FROM territories").all().map(row => row.id), ["city-2"]);
    assert.deepEqual(deletedMediaIds, ["city-shot"]);
  } finally {
    db.close();
  }
});

test("composed territory deletion retains failed Telegram media references for read-only diagnostics", { skip: !sqliteModule }, async () => {
  const { createScreenshotMediaService } = await import("../bot/src/features/territories/screenshot-media-service.js");
  const { getD1Diagnostics } = await import("../bot/src/features/diagnostics/d1-diagnostics.js");
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    seedSchema(db);
    db.exec(`
      ALTER TABLE screenshots ADD COLUMN status TEXT;
      ALTER TABLE screenshots ADD COLUMN file_id TEXT;
      ALTER TABLE screenshots ADD COLUMN image_data TEXT;
      CREATE TABLE screenshot_media_messages (
        screenshot_id TEXT NOT NULL, chat_id TEXT NOT NULL, message_id INTEGER NOT NULL,
        kind TEXT NOT NULL, created_at INTEGER NOT NULL,
        PRIMARY KEY (screenshot_id, chat_id, message_id)
      );
      INSERT INTO territories(id,name) VALUES ('city-media','Media City');
      INSERT INTO screenshots(id,territory_id,created_at,status,file_id,image_data)
        VALUES ('shot-retained-ref','city-media',10,'approved','telegram-file',NULL);
      INSERT INTO screenshot_media_messages(screenshot_id,chat_id,message_id,kind,created_at)
        VALUES ('shot-retained-ref','-100123',701,'storage',10);
    `);

    const DB = createSqliteD1(db);
    const mediaService = createScreenshotMediaService({
      telegram: async (_env, method, args) => {
        assert.equal(method, "deleteMessage");
        assert.deepEqual(args, { chat_id: "-100123", message_id: 701 });
        return {
          response: { ok: false, status: 400 },
          data: { ok: false, error_code: 400, description: "message can't be deleted after 48 hours" },
        };
      },
    });
    const territoryService = createTerritoryAdministrationService({
      requireMainInspector: async () => ({ user: { id: 999 } }),
      ensureWorldTables: async () => {},
      ensureEventsTables: async () => {},
      ensureApprovalSessionsTable: async () => {},
      json: (body, status = 200) => ({ body, status }),
      deleteScreenshotMediaForIds: mediaService.deleteScreenshotMediaForIds,
    });

    const response = await territoryService.deleteTerritory(
      { json: async () => ({ territoryId: "city-media" }) },
      { DB },
    );
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { ok: true });
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM territories WHERE id='city-media'").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM screenshots WHERE id='shot-retained-ref'").get().count, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM screenshot_media_messages WHERE screenshot_id='shot-retained-ref'").get().count, 1);

    const diagnostics = await getD1Diagnostics(
      new Request("https://voxygen.test/api/admin/diagnostics/d1"),
      { DB },
      {
        requireMainInspector: async () => ({ user: { id: 999 } }),
        json: (body, status = 200) => new Response(JSON.stringify(body), {
          status,
          headers: { "Content-Type": "application/json; charset=utf-8" },
        }),
      },
    );
    const report = await diagnostics.json();
    assert.equal(diagnostics.status, 200);
    assert.equal(report.readOnly, true);
    assert.equal(report.screenshotMediaLifecycle.available, true);
    assert.equal(report.screenshotMediaLifecycle.totalRows, 1);
    assert.equal(report.screenshotMediaLifecycle.orphanScreenshotRows, 1);
    assert.equal(report.screenshotMediaLifecycle.byKind.storage.orphanScreenshotRows, 1);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM screenshot_media_messages").get().count, 1,
      "read-only diagnostics must not remove the failed Telegram reference");
  } finally {
    db.close();
  }
});
\n