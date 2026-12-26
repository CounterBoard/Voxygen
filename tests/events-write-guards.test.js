import test from "node:test";
import assert from "node:assert/strict";
import { createEventsService } from "../bot/src/features/events/service.js";

const json = (body, status = 200) => ({ body, status });

test("event creation rechecks territory access and deletion lock in the insert statement", async () => {
  const body = {
    title: "Test event", territoryId: "city-1", eventAt: Date.now() + 60 * 60 * 1000,
    coords: "X 10 / Z 20", description: "Description", eventTimezone: "UTC",
    requestKey: "event-request-123",
  };
  const payload = [body.title, body.territoryId, "North", body.eventAt, body.coords, body.description, null, null, body.eventTimezone];
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
  const payloadHash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const calls = { batch: null };
  let created = false;
  const DB = {
    prepare(sql) {
      return {
        sql: String(sql), values: [],
        bind(...values) { this.values = values; return this; },
        async run() { return { meta: { changes: 1 } }; },
        async first() {
          if (this.sql.includes("SELECT 1 AS locked FROM account_deletion_locks")) return null;
          if (this.sql.includes("SELECT id,name,coords,is_government FROM territories")) return { id: "city-1", name: "North", coords: "X 10 / Z 20", is_government: 0 };
          if (this.sql.includes("FROM city_memberships")) return null;
          if (this.sql.includes("SELECT event_id,payload_hash,status FROM event_create_requests")) return { event_id: "event-1", payload_hash: payloadHash, status: "processing" };
          if (this.sql.includes("SELECT id FROM events WHERE id=? LIMIT 1")) return created ? { id: "event-1" } : null;
          throw new Error("Unexpected first query: " + this.sql);
        },
        async all() { return { results: [] }; },
      };
    },
    async batch(statements) { calls.batch = statements; created = true; return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }]; },
  };
  const service = createEventsService({
    ensureEventsTables: async () => {}, ensureWorldTables: async () => {},
    ensureUserPreferenceTables: async () => {},
    requireUser: async () => ({ user: { id: 1001, username: "player" } }),
    getCurrentUser: async () => ({ id: 1001 }),
    getRoleByTelegramId: async () => "user", isTerritoryManager: async () => true,
    json, telegram: async () => {}, normalizeUserTimezone: value => value,
    escapeHtml: String, stripMinecraftFormatting: String,
    formatEventTimeForUser: String, formatTerritoryCoords: String,
  });
  const result = await service.createEvent(new Request("https://voxygen.test/api/events", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), { DB });
  assert.equal(result.body.status, "created");
  const insert = calls.batch[0];
  assert.match(insert.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(insert.sql, /t.id=\? AND t.status='approved'/);
  assert.match(insert.sql, /COALESCE\(t.is_government,0\)<>1/);
  assert.match(insert.sql, /territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=\?/);
  assert.match(insert.sql, /city_memberships cm WHERE cm.territory_id=t.id AND cm.telegram_id=\?/);
  assert.deepEqual(insert.values.slice(13), [1001, "city-1", "city-1", 0, 1001, 1001, 1001]);
  assert.match(calls.batch[1].sql, /EXISTS\(SELECT 1 FROM events WHERE id=\? AND created_by=\?\)/);
});

test("event updates recheck creator, account lock and newly selected territory; reminders depend on the update", async () => {
  const now = Date.now(), calls = { batch: null };
  const current = {
    id: "event-1", active: 1, created_by: 1001, territory_id: "city-1",
    event_at: now + 60 * 60 * 1000, title: "Old", place: "Old place",
    coords: "X 1 / Z 1", description: "Old description", image_data: null,
    page_url: null, event_timezone: "UTC",
  };
  const DB = {
    prepare(sql) {
      return {
        sql: String(sql), values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (this.sql.includes("SELECT * FROM events WHERE id=?")) return current;
          if (this.sql.includes("SELECT id,name,is_government FROM territories")) return { id: "city-2", name: "South", is_government: 0 };
          if (this.sql.includes("FROM city_memberships")) return null;
          throw new Error("Unexpected first query: " + this.sql);
        },
      };
    },
    async batch(statements) { calls.batch = statements; return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }]; },
  };
  const service = createEventsService({
    ensureEventsTables: async () => {}, ensureWorldTables: async () => {},
    requireUser: async () => ({ user: { id: 1001, username: "player" } }),
    getRoleByTelegramId: async () => "user", isTerritoryManager: async () => true, json,
  });
  const result = await service.updateEvent(new Request("https://voxygen.test/api/events", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: "event-1", territoryId: "city-2", eventAt: now + 2 * 60 * 60 * 1000 }),
  }), { DB });
  assert.equal(result.body.status, "updated");
  const update = calls.batch[0];
  assert.match(update.sql, /created_by=\?/);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(update.sql, /id=\? AND status='approved'/);
  assert.match(update.sql, /COALESCE\(t.is_government,0\)<>1/);
  assert.match(update.sql, /territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=\?/);
  assert.match(update.sql, /city_memberships cm WHERE cm.territory_id=t.id AND cm.telegram_id=\?/);
  assert.match(calls.batch[1].sql, /changes\(\)=1/);
});

test("event deletion rechecks creator and account lock; physically removes event and all reminders", async () => {
  const calls = { batch: null };
  const DB = {
    prepare(sql) {
      return {
        sql: String(sql), values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          if (this.sql.includes("SELECT id,created_by,active FROM events")) return { id: "event-1", created_by: 1001, active: 1 };
          throw new Error("Unexpected first query: " + this.sql);
        },
      };
    },
    async batch(statements) { calls.batch = statements; return [{ meta: { changes: 2 } }, { meta: { changes: 1 } }]; },
  };
  const service = createEventsService({
    ensureEventsTables: async () => {}, ensureWorldTables: async () => {},
    requireUser: async () => ({ user: { id: 1001, username: "player" } }),
    getRoleByTelegramId: async () => "user", json,
  });
  const result = await service.deleteEvent(new Request("https://voxygen.test/api/events", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "event-1" }),
  }), { DB });
  assert.equal(result.body.status, "deleted");
  assert.equal(calls.batch.length, 2);
  const removeReminders = calls.batch[0];
  const removeEvent = calls.batch[1];
  assert.match(removeReminders.sql, /^DELETE FROM event_reminders/);
  assert.match(removeReminders.sql, /EXISTS\(SELECT 1 FROM events WHERE id=\? AND active=1/);
  assert.match(removeReminders.sql, /created_by=\?/);
  assert.match(removeReminders.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(removeEvent.sql, /^DELETE FROM events WHERE id=\? AND active=1/);
  assert.match(removeEvent.sql, /created_by=\?/);
  assert.match(removeEvent.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.ok(calls.batch.every(statement => !/\bUPDATE\b/i.test(statement.sql)),
    "explicit event deletion must physically delete rows, not leave inactive tombstones");
  assert.deepEqual(removeReminders.values, ["event-1", "event-1", 0, 1001, 1001]);
  assert.deepEqual(removeEvent.values, ["event-1", 0, 1001, 1001]);
});


test("completed event request cannot recreate an event after the event row was purged", async () => {
  const body = {
    title: "Previously published event",
    eventAt: Date.now() + 60 * 60 * 1000,
    coords: "X 10 / Z 20",
    description: "Description",
    eventTimezone: "UTC",
    requestKey: "event-request-456",
  };
  const payload = [body.title, null, "Не указано", body.eventAt, body.coords, body.description, null, null, body.eventTimezone];
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
  const payloadHash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const statements = [];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        bind() { return this; },
        async run() { return { meta: { changes: 1 } }; },
        async first() {
          if (statement.includes("SELECT 1 AS locked FROM account_deletion_locks")) return null;
          if (statement.includes("SELECT event_id,payload_hash,status FROM event_create_requests")) {
            return { event_id: "purged-event", payload_hash: payloadHash, status: "completed" };
          }
          if (statement.includes("SELECT id FROM events WHERE id=? LIMIT 1")) return null;
          throw new Error("Unexpected query: " + statement);
        },
      };
    },
  };
  const service = createEventsService({
    ensureEventsTables: async () => {},
    ensureWorldTables: async () => {},
    requireUser: async () => ({ user: { id: 1001, username: "player" } }),
    getRoleByTelegramId: async () => "user",
    json,
  });
  const result = await service.createEvent(new Request("https://voxygen.test/api/events", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }), { DB });

  assert.equal(result.status, 409);
  assert.match(result.body.error, /уже был опубликован/);
  assert.ok(!statements.some(sql => /INSERT OR IGNORE INTO events/i.test(sql)));
});
