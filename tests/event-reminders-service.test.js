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



function createReminderSaveHarness({ changes = 1 } = {}) {
  const calls = { statements: [], reads: [] };
  const eventAt = Date.now() + 2 * 60 * 60 * 1000;
  const DB = {
    prepare(sql) {
      const statement = {
        sql: String(sql), values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.reads.push(this.sql);
          if (this.sql.includes("account_deletion_locks")) return null;
          if (this.sql.includes("SELECT id,title,event_at FROM events")) {
            return { id: "event-1", title: "Test", event_at: eventAt };
          }
          if (this.sql.includes("SELECT id,lead_value,lead_unit,remind_at,status FROM event_reminders")) {
            return { id: "reminder-1", lead_value: 15, lead_unit: "minutes", remind_at: eventAt - 900000, status: "pending" };
          }
          throw new Error("Unexpected first query: " + this.sql);
        },
        async run() {
          calls.statements.push({ sql: this.sql, values: this.values });
          return { meta: { changes } };
        },
      };
      return statement;
    },
  };
  const service = createEventRemindersService({
    requireUser: async () => ({ user: { id: 42 } }),
    ensureEventsTables: async () => {},
    json: (body, status = 200) => ({ body, status }),
  });
  return { DB, service, calls, eventAt };
}

test("saving a reminder rechecks event state, timing and deletion lock in the upsert", async () => {
  const h = createReminderSaveHarness();
  const result = await h.service.saveEventReminder(new Request("https://example.test/api/events/reminder", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ eventId: "event-1", value: 15, unit: "minutes" }),
  }), { DB: h.DB });
  assert.equal(result.body.ok, true);
  const write = h.calls.statements[0];
  assert.match(write.sql, /INSERT INTO event_reminders[\s\S]*SELECT/);
  assert.match(write.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(write.sql, /id=\? AND active=1 AND event_at=\?/);
  assert.match(write.sql, /event_at-\?>\?/);
  assert.deepEqual(write.values.slice(8), [42, "event-1", h.eventAt, write.values[11], 15 * 60 * 1000, write.values[13]]);
});

test("a reminder is not saved when the event changes after the initial read", async () => {
  const h = createReminderSaveHarness({ changes: 0 });
  const result = await h.service.saveEventReminder(new Request("https://example.test/api/events/reminder", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ eventId: "event-1", value: 15, unit: "minutes" }),
  }), { DB: h.DB });
  assert.deepEqual(result, {
    body: { ok: false, error: "Событие изменилось или время напоминания уже прошло. Обновите данные." },
    status: 409,
  });
  assert.equal(h.calls.reads.some(sql => sql.includes("SELECT id,lead_value,lead_unit,remind_at,status FROM event_reminders")), false);
});
