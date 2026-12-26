import { readFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { createEventsService } from "../bot/src/features/events/service.js";

test("UTC calendar-month arithmetic clamps month-end dates", () => {
  const service = createEventsService({});
  assert.equal(
    new Date(service.addUtcCalendarMonths(Date.parse("2026-01-31T12:00:00Z"), 1)).toISOString(),
    "2026-02-28T12:00:00.000Z",
  );
  assert.equal(
    new Date(service.addUtcCalendarMonths(Date.parse("2024-01-31T12:00:00Z"), 1)).toISOString(),
    "2024-02-29T12:00:00.000Z",
  );
});

test("event date limit uses calendar months and price discount stays bounded", () => {
  const service = createEventsService({});
  const now = Date.parse("2026-01-31T12:00:00Z");
  assert.equal(service.eventDateExceedsTwoMonths(Date.parse("2026-03-31T12:00:00Z"), now), false);
  assert.equal(service.eventDateExceedsTwoMonths(Date.parse("2026-04-01T00:00:00Z"), now), true);
  assert.equal(service.calculateDiscountedPrice(100, 25), 75);
  assert.equal(service.calculateDiscountedPrice(100, 100), 0);
  assert.equal(service.calculateDiscountedPrice(-1, 20), Number.NaN);
});

test("event body validation preserves normalization and timezone rules", () => {
  const normalizedZones = [];
  const service = createEventsService({
    normalizeUserTimezone(value) {
      normalizedZones.push(value);
      return "UTC+3";
    },
  });
  const future = Date.now() + 24 * 60 * 60 * 1000;
  const parsed = service.validateEventBody({
    title: "  Voxygen event  ",
    territoryId: "  city-1 ",
    place: "  place ",
    eventAt: future,
    coords: " X 10 / Z 20 ",
    description: "  description ",
    imageData: "",
    pageUrl: "",
    eventTimezone: "UTC+3",
  });
  assert.deepEqual(parsed.value, {
    title: "Voxygen event",
    territoryId: "city-1",
    place: "place",
    eventAt: future,
    coords: "X 10 / Z 20",
    description: "description",
    imageData: null,
    pageUrl: null,
    eventTimezone: "UTC+3",
  });
  assert.deepEqual(normalizedZones, ["UTC+3"]);
  assert.match(service.validateEventBody({ title: "ok", eventAt: Date.now() - 1 }).error, /будущем/);
});

test("expired-event cleanup remains atomic and returns the deleted event count", async () => {
  const calls = [];
  let initialized = 0;
  const DB = {
    prepare(sql) {
      return {
        sql: String(sql),
        bind(...values) { return { sql: String(sql), values }; },
      };
    },
    async batch(statements) {
      calls.push(statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return [{ meta: { changes: 4 } }, { meta: { changes: 3 } }, { meta: { changes: 2 } }];
    },
  };
  const service = createEventsService({
    ensureEventsTables: async () => { initialized += 1; },
  });

  const deleted = await service.purgeExpiredEvents({ DB }, Date.parse("2026-05-01T12:00:00Z"));
  assert.equal(initialized, 1);
  assert.equal(deleted, 3);
  assert.equal(calls.length, 1);
  assert.match(calls[0][0].sql, /DELETE FROM event_reminders/);
  assert.match(calls[0][0].sql, /active=0 AND updated_at<=\?/);
  assert.match(calls[0][1].sql, /DELETE FROM events/);
  assert.match(calls[0][1].sql, /active=0 AND updated_at<=\?/);
  assert.ok(calls[0][2].sql.includes("NOT EXISTS(SELECT 1 FROM events e WHERE e.id=event_create_requests.event_id)"));
  assert.deepEqual(calls[0].map(item => item.values), [
    [Date.parse("2026-04-30T12:00:00Z"), Date.parse("2026-04-30T12:00:00Z")],
    [Date.parse("2026-04-30T12:00:00Z"), Date.parse("2026-04-30T12:00:00Z")],
    [Date.parse("2026-04-01T12:00:00Z")],
  ]);
});


test("new-event announcements exclude accounts with an active deletion lock", async () => {
  const source = await readFile(new URL("../bot/src/features/events/service.js", import.meta.url), "utf8");
  const start = source.indexOf("async function notifyUsersOfNewEvent");
  const end = source.indexOf("async function createEvent", start);
  const notifier = source.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(notifier.includes("NOT EXISTS(SELECT 1 FROM account_deletion_locks WHERE telegram_id=user_preferences.telegram_id)"));
});


test("surviving events expose the stored territory-name snapshot after territory deletion", async () => {
  const source = await readFile(new URL("../bot/src/features/events/service.js", import.meta.url), "utf8");
  assert.equal((source.match(/COALESCE\(t\.name,NULLIF\(e\.place,'Не указано'\)\) AS territory_name/g) || []).length, 2);
});


test("explicit event deletion physically removes the event and every reminder", async () => {
  const calls = [];
  let batchCalls = 0;
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      return {
        sql: statement,
        bind(...values) {
          return {
            sql: statement,
            values,
            async first() {
              if (statement.includes("SELECT id,created_by,active FROM events")) {
                return { id: "event-1", created_by: 12345, active: 1 };
              }
              return null;
            },
          };
        },
      };
    },
    async batch(statements) {
      batchCalls += 1;
      calls.push(statements.map(item => ({ sql: item.sql, values: item.values })));
      return [{ meta: { changes: 2 } }, { meta: { changes: 1 } }];
    },
  };
  const service = createEventsService({
    requireUser: async () => ({ user: { id: 12345, username: "owner" } }),
    ensureWorldTables: async () => {},
    ensureEventsTables: async () => {},
    getRoleByTelegramId: async () => "user",
    json(data, status = 200) {
      return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
    },
  });
  const response = await service.deleteEvent(
    new Request("https://voxygen.test/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: "event-1" }),
    }),
    { DB },
  );
  const result = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(result, { ok: true, id: "event-1", status: "deleted" });
  assert.equal(batchCalls, 1);
  assert.match(calls[0][0].sql, /^DELETE FROM event_reminders/);
  assert.match(calls[0][0].sql, /EXISTS\(SELECT 1 FROM events WHERE id=\? AND active=1/);
  assert.match(calls[0][1].sql, /^DELETE FROM events WHERE id=\? AND active=1/);
  assert.ok(calls[0].every(item => !/\bUPDATE\b/i.test(item.sql)));
  assert.deepEqual(calls[0].map(item => item.values), [
    ["event-1", "event-1", 0, 12345, 12345],
    ["event-1", 0, 12345, 12345],
  ]);
});
