import test from "node:test";
import assert from "node:assert/strict";
import { createScheduledHandler } from "../bot/src/scheduler.js";

test("scheduled handler runs reminders, expiry cleanup, manager expiry and invite retries in order", async () => {
  const calls = [];
  const handler = createScheduledHandler({
    deliverEventReminders: async (env, at) => { calls.push(["reminders", at]); return { processed: 2 }; },
    purgeExpiredEvents: async (env, at) => { calls.push(["purge", at]); return 1; },
    expireManagerChangeRequests: async (env, at) => { calls.push(["manager", at]); return 3; },
    cleanupExpiredStorageRows: async (env, at) => { calls.push(["cleanup", at]); return { total: 0, deleted: {} }; },
    deliverPendingInviteNotifications: async () => { calls.push(["invites"]); return { delivered: 4, scanned: 5 }; },
  });
  await handler({ scheduledTime: 1234, cron: "*/5 * * * *" }, {}, {});
  assert.deepEqual(calls, [["reminders", 1234], ["purge", 1234], ["manager", 1234], ["cleanup", 1234], ["invites"]]);
});

test("scheduled handler continues after a failed task and rethrows the first failure", async () => {
  const calls = [];
  const failure = new Error("reminders failed");
  const handler = createScheduledHandler({
    deliverEventReminders: async () => { calls.push("reminders"); throw failure; },
    purgeExpiredEvents: async () => { calls.push("purge"); return 0; },
    expireManagerChangeRequests: async () => { calls.push("manager"); return 0; },
    cleanupExpiredStorageRows: async () => { calls.push("cleanup"); return { total: 0, deleted: {} }; },
    deliverPendingInviteNotifications: async () => { calls.push("invites"); return { delivered: 0, scanned: 0 }; },
  });
  await assert.rejects(() => handler({ scheduledTime: 1 }, {}, {}), failure);
  assert.deepEqual(calls, ["reminders", "purge", "manager", "cleanup", "invites"]);
});
