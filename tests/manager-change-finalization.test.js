import test from "node:test";
import assert from "node:assert/strict";
import { claimManagerChangeFinalization, recordManagerChangeVote } from "../bot/src/worker.js";
import { createManagerChangeVotingService } from "../bot/src/features/territories/manager-change-voting-service.js";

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
  assert.match(pending.lastSql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(pending.lastSql, /t\.owner_telegram_id=\?/);
  assert.match(pending.lastSql, /FROM territory_managers tm/);
  assert.deepEqual(pending.lastValues, ["req-3", 77, 1, 500, "req-3", 77, 77, 77, 77, 77]);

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


function createFinalizationHarness({ request, yes, total }) {
  const state = { request: { ...request }, yes, total, applyCalls: 0, telegramCalls: [], workflowDeleted: false };
  const DB = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            sql: String(sql),
            async first() {
              if (sql.includes("FROM manager_change_requests") && sql.includes("status='finalizing'") && sql.includes("finalizing_at=?")) {
                return state.request.status === "finalizing" && state.request.finalizing_at === values[1]
                  ? { ...state.request }
                  : null;
              }
              if (sql.includes("SELECT * FROM manager_change_requests WHERE id=?")) return { ...state.request };
              if (sql.includes("SUM(CASE WHEN approve=1")) return { yes: state.yes, total: state.total };
              if (sql.includes("SELECT mc_nickname FROM users")) return { mc_nickname: "Candidate" };
              if (sql.includes("SELECT name FROM territories")) return { name: "Test City" };
              throw new Error("Unexpected first SQL: " + sql);
            },
            async run() {
              if (sql.includes("SET status='finalizing'")) {
                if (state.request.status !== "pending") return { meta: { changes: 0 } };
                state.request.status = "finalizing";
                state.request.finalizing_at = values[0];
                return { meta: { changes: 1 } };
              }
              if (sql.includes("SET status='pending'")) {
                state.request.status = "pending";
                state.request.finalizing_at = null;
                return { meta: { changes: 1 } };
              }
              if (sql.includes("SET status=?,decided_at=?")) {
                state.request.status = values[0];
                state.request.finalizing_at = null;
                return { meta: { changes: 1 } };
              }
              throw new Error("Unexpected run SQL: " + sql);
            },
          };
        },
      };
    },
    async batch(statements) {
      state.workflowDeleted = statements.some(item => item.sql?.includes("DELETE FROM manager_change_votes"))
        && statements.some(item => item.sql?.includes("DELETE FROM manager_change_requests"));
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
  };
  const service = createManagerChangeVotingService({
    ensureManagerChangeTables: async () => {},
    applyManagerChange: async () => { state.applyCalls++; return true; },
    telegram: async (...args) => { state.telegramCalls.push(args); },
    escapeHtml: value => String(value),
    formatTelegramNickname: value => String(value),
    isTerritoryManager: async () => true,
    json: () => new Response(null),
  });
  return { ...service, state, env: { DB } };
}

test("even-sized manager council requires the stored strict-majority threshold on demotion", async () => {
  const request = {
    id: "req-even-demote",
    status: "pending",
    action: "demote",
    territory_id: "city-1",
    target_telegram_id: 42,
    initiator_telegram_id: 7,
    required_votes: 2,
    voter_count: 2,
    expires_at: Date.now() + 60_000,
  };
  const h = createFinalizationHarness({ request, yes: 1, total: 1 });
  const result = await h.finalizeManagerChangeRequest(h.env, request.id);
  assert.equal(result, null);
  assert.equal(h.state.request.status, "pending");
  assert.equal(h.state.applyCalls, 0);
});

test("stored manager majority threshold approves when all required additional votes are present", async () => {
  const request = {
    id: "req-even-demote-approved",
    status: "pending",
    action: "demote",
    territory_id: "city-1",
    target_telegram_id: 42,
    initiator_telegram_id: 7,
    required_votes: 2,
    voter_count: 2,
    expires_at: Date.now() + 60_000,
  };
  const h = createFinalizationHarness({ request, yes: 2, total: 2 });
  const result = await h.finalizeManagerChangeRequest(h.env, request.id);
  assert.equal(result.status, "approved");
  assert.equal(h.state.request.status, "approved");
  assert.equal(h.state.applyCalls, 1);
  assert.equal(h.state.workflowDeleted, true);
});
