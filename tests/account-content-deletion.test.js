import test from "node:test";
import assert from "node:assert/strict";
import { removeAccountUserContent } from "../bot/src/worker.js";

class ContentD1 {
  constructor(failSql = null) { this.failSql = failSql; this.calls = []; }
  prepare(sql) {
    return {
      bind: (...values) => ({
        run: async () => {
          this.calls.push({ sql, values });
          if (this.failSql && sql.startsWith(this.failSql)) throw new Error(`simulated D1 failure: ${this.failSql}`);
          return { meta: { changes: 1 } };
        },
      }),
    };
  }
}

const required = [
  ["UPDATE comment_replies SET telegram_id=0", [12345]],
  ["UPDATE comments SET telegram_id=0", [12345]],
  ["UPDATE screenshots SET telegram_id=0", [12345]],
  ["UPDATE screenshots SET moderated_by=0", [12345]],
];

for (const [prefix] of required) {
  test(`account content detachment stops when ${prefix} fails`, async () => {
    const DB = new ContentD1(prefix);
    await assert.rejects(removeAccountUserContent({ DB }, 12345), new RegExp(`simulated D1 failure: ${prefix}`));
    assert.equal(DB.calls.at(-1).sql.startsWith(prefix), true);
  });
}

test("account content cleanup detaches author and moderator IDs without deleting history or media", async () => {
  const DB = new ContentD1();
  await removeAccountUserContent({ DB }, 12345);
  assert.deepEqual(DB.calls.map(call => call.sql), required.map(([prefix]) => prefix + " WHERE " + (
    prefix.includes("moderated_by") ? "moderated_by=?" : "telegram_id=?"
  )));
  assert.deepEqual(DB.calls.map(call => call.values), required.map(([, values]) => values));
  assert.ok(DB.calls.every(call => !/DELETE FROM (comment_replies|comments|screenshots|screenshot_media_messages)/.test(call.sql)));
});
