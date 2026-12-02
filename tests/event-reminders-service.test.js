import test from "node:test";
import assert from "node:assert/strict";
import { createEventRemindersService } from "../bot/src/features/events/reminders-service.js";

test("event reminder handlers are exposed as one lifecycle service", () => {
  const service = createEventRemindersService({});
  assert.equal(typeof service.purgeExpiredEvents, "function");
  assert.equal(typeof service.saveEventReminder, "function");
  assert.equal(typeof service.deliverEventReminders, "function");
});

test("reminder removal remains authenticated and deletes only the current user's row", async () => {
  const statements = [];
  let initialized = 0;
  const denied = { status: 401 };
  const unauthorized = createEventRemindersService({ requireUser: async () => ({ error: denied }) });
  assert.equal(await unauthorized.saveEventReminder(new Request("https://example.test/api/events/reminder", { method: "DELETE", body: JSON.stringify({ eventId: "event-1" }) }), {}), denied);

  const DB = {
    prepare(sql) {
      return { bind(...values) { return { async run() { statements.push({ sql: String(sql), values }); return { meta: { changes: 1 } }; } }; } };
    },
  };
  const service = createEventRemindersService({
    requireUser: async () => ({ user: { id: 42 } }),
    ensureEventsTables: async () => { initialized += 1; },
    json: value => value,
  });
  const response = await service.saveEventReminder(new Request("https://example.test/api/events/reminder", { method: "DELETE", body: JSON.stringify({ eventId: "event-1" }) }), { DB }, true);
  assert.deepEqual(response, { ok: true, removed: true });
  assert.equal(initialized, 1);
  assert.match(statements[0].sql, /DELETE FROM event_reminders WHERE event_id=\? AND telegram_id=\?/);
  assert.deepEqual(statements[0].values, ["event-1", 42]);
});
