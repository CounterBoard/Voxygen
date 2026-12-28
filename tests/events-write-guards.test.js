import test from "node:test";
import assert from "node:assert/strict";
import { createEventsService } from "../bot/src/features/events/service.js";

const json = (body, status = 200) => ({ body, status });

test("event creation scopes new idempotency reservations and atomic event insertion to the current account generation", async () => {
  const accountCreatedAt = 1700000000000;
  const accountGeneration = `user:${accountCreatedAt}`;
  const authDate = Math.floor(Date.now()/1000);
  const body = { initData: `auth_date=${authDate}`,
    title: "Test event", territoryId: "city-1", eventAt: Date.now() + 60 * 60 * 1000,
    coords: "X 10 / Z 20", description: "Description", eventTimezone: "UTC",
    requestKey: `event:${accountGeneration}:event-request-123`,
    accountGeneration,
  };
  const payload = [body.title, body.territoryId, "North", body.eventAt, body.coords, body.description, null, null, body.eventTimezone];
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
  const payloadHash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const calls = { batch: null, runs: [], reservationReads: 0 };
  let created = false;
  let reservationCreated = false;
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      return {
        sql: statement, values: [],
        bind(...values) { this.values = values; return this; },
        async run() {
          calls.runs.push({ sql: statement, values: this.values });
          if (statement.includes("INSERT OR IGNORE INTO event_create_requests")) reservationCreated = true;
          return { meta: { changes: 1 } };
        },
        async first() {
          if (statement.includes("SELECT 1 AS locked FROM account_deletion_locks")) return null;
          if (statement.includes("AS user_created_at") && statement.includes("AS inspector_created_at")) return { user_created_at: accountCreatedAt, inspector_created_at: null };
          if (statement.includes("SELECT id,name,coords,is_government FROM territories")) return { id: "city-1", name: "North", coords: "X 10 / Z 20", is_government: 0 };
          if (statement.includes("FROM city_memberships")) return null;
          if (statement.includes("SELECT event_id,payload_hash,status,created_at,expires_at FROM event_create_requests")) {
            calls.reservationReads += 1;
            return reservationCreated
              ? { event_id: "event-1", payload_hash: payloadHash, status: "processing", created_at: accountCreatedAt + 1, expires_at: Date.now() + 24 * 60 * 60 * 1000 }
              : null;
          }
          if (statement.includes("SELECT id FROM events WHERE id=? LIMIT 1")) return created ? { id: "event-1" } : null;
          throw new Error("Unexpected first query: " + statement);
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
  assert.equal(calls.reservationReads, 2);
  const reservationInsert = calls.runs.find(item => item.sql.includes("INSERT OR IGNORE INTO event_create_requests"));
  assert.ok(reservationInsert);
  assert.equal(reservationInsert.values[4], authDate * 1000 + 24 * 60 * 60 * 1000 + 60 * 1000);
  assert.match(reservationInsert.sql, /INSERT OR IGNORE INTO event_create_requests[\s\S]*SELECT/);
  assert.match(reservationInsert.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(reservationInsert.sql, /users WHERE telegram_id=\? AND created_at=\?/);
  assert.match(reservationInsert.sql, /inspectors WHERE telegram_id=\? AND created_at=\?/);
  assert.deepEqual(reservationInsert.values.slice(-5), [1001, accountCreatedAt, 1001, null, 0]);

  const insert = calls.batch[0];
  assert.match(insert.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(insert.sql, /users WHERE telegram_id=\? AND created_at=\?/);
  assert.match(insert.sql, /inspectors WHERE telegram_id=\? AND created_at=\?/);
  assert.match(insert.sql, /t.id=\? AND t.status='approved'/);
  assert.match(insert.sql, /COALESCE\(t.is_government,0\)<>1/);
  assert.match(insert.sql, /territory_managers tm WHERE tm.territory_id=t.id AND tm.telegram_id=\?/);
  assert.match(insert.sql, /city_memberships cm WHERE cm.territory_id=t.id AND cm.telegram_id=\?/);
  assert.deepEqual(insert.values.slice(13, 19), [1001, 1001, accountCreatedAt, 1001, null, 0]);
  assert.deepEqual(insert.values.slice(19), ["city-1", "city-1", 0, 1001, 1001, 1001]);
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
  const body = { initData: `auth_date=${Math.floor(Date.now()/1000)}`,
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
          if (statement.includes("AS user_created_at") && statement.includes("AS inspector_created_at")) return { user_created_at: 1700000000000, inspector_created_at: null };
          if (statement.includes("SELECT event_id,payload_hash,status,created_at,expires_at FROM event_create_requests")) {
            return { event_id: "purged-event", payload_hash: payloadHash, status: "completed", created_at: 1700000000001, expires_at: Date.now() + 24 * 60 * 60 * 1000 };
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

test("event creation rejects a legacy reservation from a previous incarnation of the same Telegram account", async () => {
  const accountGeneration = 1800000000000;
  const body = { initData: `auth_date=${Math.floor(Date.now()/1000)}`,
    title: "Stale event request", eventAt: Date.now() + 60 * 60 * 1000,
    coords: "X 10 / Z 20", description: "Description", eventTimezone: "UTC",
    requestKey: "legacy-event-request-789",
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
        async run() { throw new Error("Stale key must not write a reservation"); },
        async first() {
          if (statement.includes("SELECT 1 AS locked FROM account_deletion_locks")) return null;
          if (statement.includes("AS user_created_at") && statement.includes("AS inspector_created_at")) return { user_created_at: accountGeneration, inspector_created_at: null };
          if (statement.includes("SELECT event_id,payload_hash,status,created_at,expires_at FROM event_create_requests")) {
            return { event_id: "old-event", payload_hash: payloadHash, status: "processing", created_at: accountGeneration - 1000, expires_at: Date.now() + 24 * 60 * 60 * 1000 };
          }
          throw new Error("Unexpected query: " + statement);
        },
      };
    },
  };
  const service = createEventsService({
    ensureEventsTables: async () => {}, ensureWorldTables: async () => {},
    requireUser: async () => ({ user: { id: 1001, username: "player" } }),
    getRoleByTelegramId: async () => "user", json,
  });
  const result = await service.createEvent(new Request("https://voxygen.test/api/events", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), { DB });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, "STALE_EVENT_REQUEST_KEY");
  assert.ok(!statements.some(sql => /INSERT OR IGNORE INTO events/i.test(sql)));
});

test("event creation requires a generation-scoped key for a new reservation", async () => {
  const accountGeneration = 1900000000000;
  const body = { initData: `auth_date=${Math.floor(Date.now()/1000)}`,
    title: "New event", eventAt: Date.now() + 60 * 60 * 1000,
    coords: "X 10 / Z 20", description: "Description", eventTimezone: "UTC",
    requestKey: "legacy-event-request-new",
  };
  let writes = 0;
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      return {
        bind() { return this; },
        async run() { writes += 1; throw new Error("A legacy key must not reserve a new event"); },
        async first() {
          if (statement.includes("SELECT 1 AS locked FROM account_deletion_locks")) return null;
          if (statement.includes("AS user_created_at") && statement.includes("AS inspector_created_at")) return { user_created_at: accountGeneration, inspector_created_at: null };
          if (statement.includes("SELECT event_id,payload_hash,status,created_at,expires_at FROM event_create_requests")) return null;
          throw new Error("Unexpected query: " + statement);
        },
      };
    },
  };
  const service = createEventsService({
    ensureEventsTables: async () => {}, ensureWorldTables: async () => {},
    requireUser: async () => ({ user: { id: 1001, username: "player" } }),
    getRoleByTelegramId: async () => "user", json,
  });
  const result = await service.createEvent(new Request("https://voxygen.test/api/events", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), { DB });
  assert.equal(result.status, 409);
  assert.equal(result.body.code, "ACCOUNT_GENERATION_MISMATCH");
  assert.equal(writes, 0);
});

test("main inspector can create events when no users or inspectors row exists", async () => {
  const accountGeneration = "main:1001";
  const requestKey = `event:${accountGeneration}:main-inspector-event-key`;
  const body = { initData: `auth_date=${Math.floor(Date.now()/1000)}`,
    title: "Main inspector event", eventAt: Date.now() + 60 * 60 * 1000,
    coords: "X 10 / Z 20", description: "Description", eventTimezone: "UTC",
    requestKey, accountGeneration,
  };
  const payload = [body.title, null, "Не указано", body.eventAt, body.coords, body.description, null, null, body.eventTimezone];
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
  const payloadHash = [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
  let reservationCreated = false, eventCreated = false, batch = null;
  const runs = [];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      return {
        sql: statement, values: [],
        bind(...values) { this.values = values; return this; },
        async run() { runs.push({ sql: statement, values: this.values }); if (statement.includes("INSERT OR IGNORE INTO event_create_requests")) reservationCreated = true; return { meta: { changes: 1 } }; },
        async first() {
          if (statement.includes("SELECT 1 AS locked FROM account_deletion_locks")) return null;
          if (statement.includes("AS user_created_at") && statement.includes("AS inspector_created_at")) return { user_created_at: null, inspector_created_at: null };
          if (statement.includes("SELECT event_id,payload_hash,status,created_at,expires_at FROM event_create_requests")) return reservationCreated
            ? { event_id: "main-event-1", payload_hash: payloadHash, status: "processing", created_at: Date.now(), expires_at: Date.now() + 24 * 60 * 60 * 1000 }
            : null;
          if (statement.includes("SELECT id FROM events WHERE id=? LIMIT 1")) return eventCreated ? { id: "main-event-1" } : null;
          throw new Error("Unexpected query: " + statement);
        },
        async all() { return { results: [] }; },
      };
    },
    async batch(statements) { batch = statements; eventCreated = true; return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }]; },
  };
  const service = createEventsService({
    ensureEventsTables: async () => {}, ensureWorldTables: async () => {},
    ensureUserPreferenceTables: async () => {},
    requireUser: async () => ({ user: { id: 1001, username: "main-inspector" } }),
    getCurrentUser: async () => ({ id: 1001 }),
    getRoleByTelegramId: async () => "main_inspector", isTerritoryManager: async () => false,
    json, telegram: async () => {}, normalizeUserTimezone: value => value,
    escapeHtml: String, stripMinecraftFormatting: String,
    formatEventTimeForUser: String, formatTerritoryCoords: String,
  });
  const result = await service.createEvent(new Request("https://voxygen.test/api/events", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), { DB });
  assert.equal(result.body.status, "created");
  assert.ok(eventCreated);
  const reservationInsert = runs.find(row => row.sql.includes("INSERT OR IGNORE INTO event_create_requests"));
  assert.ok(reservationInsert);
  assert.match(reservationInsert.sql, /OR \?=1/);
  assert.equal(reservationInsert.values.at(-1), 1);
  assert.match(batch[0].sql, /OR \?=1/);
  assert.equal(batch[0].values[18], 1);
});


test("event creation rejects an expired idempotency reservation instead of reusing it", async () => {
  const accountGeneration = 1700000000000;
  const body = {
    initData: `auth_date=${Math.floor(Date.now()/1000)}`,
    title: "Expired request", eventAt: Date.now() + 60 * 60 * 1000,
    coords: "X 10 / Z 20", description: "Description", eventTimezone: "UTC",
    requestKey: `event:user:${accountGeneration}:expired-key`,
    accountGeneration: `user:${accountGeneration}`,
  };
  const writes = [];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      return {
        bind(...values) {
          return {
            async run() { writes.push(statement); return { meta: { changes: 1 } }; },
            async first() {
              if (statement.includes("SELECT 1 AS locked FROM account_deletion_locks")) return null;
              if (statement.includes("AS user_created_at") && statement.includes("AS inspector_created_at")) return { user_created_at: accountGeneration, inspector_created_at: null };
              if (statement.includes("SELECT event_id,payload_hash,status,created_at,expires_at FROM event_create_requests")) {
                return { event_id: "expired-event", payload_hash: "unused", status: "completed", created_at: Date.now() - 2 * 24 * 60 * 60 * 1000, expires_at: Date.now() - 1 };
              }
              throw new Error("Unexpected query: " + statement);
            },
          };
        },
      };
    },
  };
  const service = createEventsService({
    ensureEventsTables: async () => {}, ensureWorldTables: async () => {},
    requireUser: async () => ({ user: { id: 1001, username: "player" } }),
    getRoleByTelegramId: async () => "user", json,
  });
  const result = await service.createEvent(new Request("https://voxygen.test/api/events", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  }), { DB });

  assert.equal(result.status, 409);
  assert.equal(result.body.code, "STALE_EVENT_REQUEST_KEY", `Unexpected expired-key response: ${JSON.stringify(result.body)}`);
  assert.match(result.body.error, /Срок защиты/);
  assert.deepEqual(writes, []);
});
