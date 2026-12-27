import test from "node:test";
import assert from "node:assert/strict";
import { removeAccountUserContent } from "../bot/src/worker.js";

class ContentD1 {
  constructor(failSql = null) { this.failSql = failSql; this.calls = []; }
  prepare(sql) {
    return {
      bind: (...values) => ({
        all: async () => ({ results: sql.includes("SELECT id FROM screenshots") ? [{ id: "shot-1" }] : [] }),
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
  ["DELETE FROM comment_replies", [12345, 12345]],
  ["DELETE FROM comments", [12345]],
  ["DELETE FROM screenshots WHERE telegram_id=?", [12345]],
  ["UPDATE screenshots SET moderated_by=0", [12345]],
];

for (const [prefix] of required) {
  test(`account content cleanup stops when ${prefix} fails`, async () => {
    const DB = new ContentD1(prefix);
    await assert.rejects(removeAccountUserContent({ DB }, 12345, async (env,id)=>env.DB.prepare('DELETE FROM screenshot_media_messages WHERE screenshot_id=?').bind(id).run()), new RegExp(`simulated D1 failure: ${prefix}`));
    assert.equal(DB.calls.at(-1).sql.startsWith(prefix), true);
  });
}

test("account content cleanup deletes replies, comments and screenshots, but only detaches moderation references on other screenshots", async () => {
  const DB = new ContentD1();
  await removeAccountUserContent({ DB }, 12345, async (env,id)=>{
      await env.DB.prepare('DELETE FROM screenshot_media_messages WHERE screenshot_id=?').bind(id).run();
    });
  assert.equal(DB.calls.length, required.length+1);
  assert.ok(DB.calls[0].sql.startsWith(required[0][0]));
  assert.ok(DB.calls[1].sql.startsWith(required[1][0]));
  assert.ok(DB.calls[2].sql.startsWith(required[2][0]));
  assert.equal(DB.calls[3].sql,"DELETE FROM screenshot_media_messages WHERE screenshot_id=?");
  assert.deepEqual(DB.calls[3].values,["shot-1"]);
  assert.ok(DB.calls[4].sql.startsWith(required[3][0]));
  assert.deepEqual(DB.calls[4].values,required[3][1]);
  assert.match(DB.calls[0].sql, /telegram_id=\?\s+OR comment_id IN \(SELECT id FROM comments WHERE telegram_id=\?\)/);
  assert.match(DB.calls[1].sql, /DELETE FROM comments WHERE telegram_id=\?/);
  assert.match(DB.calls[2].sql, /DELETE FROM screenshots WHERE telegram_id=\?/);
  assert.match(DB.calls[4].sql, /UPDATE screenshots SET moderated_by=0 WHERE moderated_by=\?/);
});

test("account content cleanup continues when Telegram media cleanup cannot update its pointer rows", async () => {
  const DB = new ContentD1();
  await assert.doesNotReject(removeAccountUserContent({DB},12345,async()=> {
    throw new Error("simulated media cleanup failure");
  }));
  assert.ok(DB.calls.some(call=>call.sql.includes("DELETE FROM comments")));
  assert.ok(DB.calls.some(call=>call.sql.includes("DELETE FROM screenshots WHERE telegram_id=?")));
  assert.ok(DB.calls.some(call=>call.sql.includes("UPDATE screenshots SET moderated_by=0")));
});
