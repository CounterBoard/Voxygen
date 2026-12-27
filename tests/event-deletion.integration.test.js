import test from "node:test";
import assert from "node:assert/strict";
import { createEventsService } from "../bot/src/features/events/service.js";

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

test("explicit event deletion removes the event and reminders but keeps its retry key", { skip: !sqliteModule }, async () => {
  const db = new sqliteModule.DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE events (id TEXT PRIMARY KEY, created_by INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE event_reminders (id TEXT PRIMARY KEY, event_id TEXT NOT NULL);
      CREATE TABLE account_deletion_locks (telegram_id INTEGER PRIMARY KEY);
      CREATE TABLE event_create_requests (request_key TEXT PRIMARY KEY, telegram_id INTEGER NOT NULL);
      INSERT INTO events(id,created_by,active) VALUES ('event-owned',101,1),('event-other',202,1);
      INSERT INTO event_reminders(id,event_id) VALUES ('reminder-owned','event-owned'),('reminder-other','event-other');
      INSERT INTO event_create_requests(request_key,telegram_id) VALUES ('event:101:retry-key',101);
    `);

    const service = createEventsService({
      requireUser: async () => ({ user: { id: 101, username: "owner" } }),
      ensureWorldTables: async () => {},
      ensureEventsTables: async () => {},
      getRoleByTelegramId: async () => "user",
      json: (body, status = 200) => ({ body, status }),
    });
    const response = await service.deleteEvent(
      { json: async () => ({ id: "event-owned" }) },
      { DB: createSqliteD1(db) },
    );

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { ok: true, id: "event-owned", status: "deleted" });
    assert.deepEqual(db.prepare("SELECT id FROM events ORDER BY id").all().map(row => row.id), ["event-other"]);
    assert.deepEqual(db.prepare("SELECT id,event_id FROM event_reminders").all().map(row => ({ ...row })), [
      { id: "reminder-other", event_id: "event-other" },
    ]);
    assert.deepEqual(db.prepare("SELECT request_key,telegram_id FROM event_create_requests").all().map(row => ({ ...row })), [
      { request_key: "event:101:retry-key", telegram_id: 101 },
    ]);
  } finally {
    db.close();
  }
});
