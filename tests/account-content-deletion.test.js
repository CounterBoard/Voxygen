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
  ["DELETE FROM screenshot_media_messages WHERE screenshot_id=?", ["shot-1"]],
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
  assert.equal(DB.calls.length, required.length);
  for (let i=0;i<required.length;i++) {
    assert.ok(DB.calls[i].sql.startsWith(required[i][0]));
    assert.deepEqual(DB.calls[i].values, required[i][1]);
  }
  assert.match(DB.calls[0].sql, /telegram_id=\?\s+OR comment_id IN \(SELECT id FROM comments WHERE telegram_id=\?\)/);
  assert.match(DB.calls[1].sql, /DELETE FROM comments WHERE telegram_id=\?/);
  assert.match(DB.calls[2].sql, /DELETE FROM screenshots WHERE telegram_id=\?/);
  assert.match(DB.calls[3].sql, /DELETE FROM screenshot_media_messages WHERE screenshot_id=\?/);
  assert.match(DB.calls[4].sql, /UPDATE screenshots SET moderated_by=0 WHERE moderated_by=\?/);
});
