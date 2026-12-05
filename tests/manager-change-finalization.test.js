import test from "node:test";
import assert from "node:assert/strict";
import { claimManagerChangeFinalization, recordManagerChangeVote } from "../bot/src/worker.js";

class ManagerClaimD1 {
  constructor(status = "pending", finalizingAt = null) {
    this.row = { status, finalizing_at: finalizingAt };
    this.lastSql = "";
    this.lastValues = [];
  }

  prepare(sql) {
    this.lastSql = sql;
    return {
      bind: (...values) => {
        this.lastValues = values;
        return {
          run: async () => {
            if (sql.includes("SET status='finalizing'")) {
              if (this.row.status !== "pending") return { meta: { changes: 0 } };
              this.row.status = "finalizing";
              this.row.finalizing_at = values[0];
              return { meta: { changes: 1 } };
            }
            if (sql.includes("SET finalizing_at=?")) {
              const [claimedAt, , staleBefore] = values;
              if (this.row.status !== "finalizing" || Number(this.row.finalizing_at || 0) > staleBefore) {
                return { meta: { changes: 0 } };
              }
              this.row.finalizing_at = claimedAt;
              return { meta: { changes: 1 } };
            }
            if (sql.includes("INSERT INTO manager_change_votes")) {
              const allowed = this.row.status === "pending";
              return { meta: { changes: allowed ? 1 : 0 } };
            }
            throw new Error(`Unexpected SQL: ${sql}`);
          },
        };
      },
    };
  }
}

test("only one worker can claim a pending manager-change request", async () => {
  const db = new ManagerClaimD1("pending");
  assert.equal(await claimManagerChangeFinalization({ DB: db }, "req-1", "pending", 1000), true);
  assert.equal(await claimManagerChangeFinalization({ DB: db }, "req-1", "pending", 1001), false);
  assert.equal(db.row.status, "finalizing");
  assert.equal(db.row.finalizing_at, 1000);
});

test("a stale finalization claim can be recovered once after a worker crash", async () => {
  const db = new ManagerClaimD1("finalizing", 1000);
  assert.equal(await claimManagerChangeFinalization({ DB: db }, "req-2", "finalizing", 62001), true);
  assert.equal(db.row.finalizing_at, 62001);
  assert.equal(await claimManagerChangeFinalization({ DB: db }, "req-2", "finalizing", 62002), false);
});

test("manager votes are accepted only while the request remains pending", async () => {
  const pending = new ManagerClaimD1("pending");
  const accepted = await recordManagerChangeVote({ DB: pending }, "req-3", 77, true, 500);
  assert.equal(accepted.meta.changes, 1);
  assert.match(pending.lastSql, /JOIN territories t ON t\.id=m\.territory_id AND t\.status='approved'/);
  assert.match(pending.lastSql, /m\.status='pending'/);
  assert.match(pending.lastSql, /m\.initiator_telegram_id<>\?/);
  assert.match(pending.lastSql, /m\.target_telegram_id<>\?/);
  assert.match(pending.lastSql, /t\.owner_telegram_id=\?/);
  assert.match(pending.lastSql, /FROM territory_managers tm/);
  assert.deepEqual(pending.lastValues, ["req-3", 77, 1, 500, "req-3", 77, 77, 77, 77]);

  const finalizing = new ManagerClaimD1("finalizing", 500);
  const rejected = await recordManagerChangeVote({ DB: finalizing }, "req-3", 77, false, 600);
  assert.equal(rejected.meta.changes, 0);
});


test("a fresh finalization lease cannot be stolen before its timeout", async () => {
  const db = new ManagerClaimD1("finalizing", 1000);
  assert.equal(await claimManagerChangeFinalization({ DB: db }, "req-4", "finalizing", 2000), false);
  assert.equal(db.row.finalizing_at, 1000);
});


test("manager vote insertion rejects invalid Telegram IDs before touching D1", async () => {
  const db = new ManagerClaimD1("pending");
  const result = await recordManagerChangeVote({ DB: db }, "req-5", 0, true, 700);
  assert.deepEqual(result, { meta: { changes: 0 } });
  assert.equal(db.lastSql, "");
});
