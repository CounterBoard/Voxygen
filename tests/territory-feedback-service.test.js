import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryFeedbackService } from "../bot/src/features/territories/feedback-service.js";

function harness(overrides = {}) {
  const calls = { sql: [], batches: [], notifications: [], achievements: [], ensured: 0 };
  const DB = {
    async batch(statements) {
      calls.batches.push(statements.map(statement => ({ sql: statement.sql, values: statement.values })));
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
    prepare(sql) {
      const statement = {
        sql: String(sql), values: [],
        bind(...values) { this.values = values; return this; },
        async first() {
          calls.sql.push({ method: "first", sql: this.sql, values: this.values });
          if (this.sql.includes("SELECT mc_nickname FROM users")) return { mc_nickname: overrides.authorNickname ?? "Steve" };
          if (this.sql.includes("FROM territories") && this.sql.includes("status='approved'")) {
            return overrides.territory === undefined
              ? { id: "city-1", name: "North", owner_telegram_id: 9001, owner_telegram_username: "founder" }
              : overrides.territory;
          }
          if (this.sql.includes("FROM city_memberships")) return overrides.membership || null;
          if (this.sql.includes("FROM ratings") || this.sql.includes("FROM inspector_ratings")) return overrides.previousRating || null;
          if (this.sql.includes("FROM comments c LEFT JOIN comment_replies")) return overrides.comment || null;
          if (this.sql.includes("FROM comments WHERE id")) return overrides.commentRow ?? { telegram_id: 44, territory_id: "city-1" };
          if (this.sql.includes("FROM comments c JOIN territories")) return overrides.replyComment || null;
          if (this.sql.includes("FROM comment_replies cr JOIN comments")) return overrides.replyRow || null;
          return null;
        },
        async all() {
          calls.sql.push({ method: "all", sql: this.sql, values: this.values });
          if (this.sql.includes("FROM comments c JOIN territories")) return { results: overrides.comments || [] };
          return { results: [] };
        },
        async run() {
          calls.sql.push({ method: "run", sql: this.sql, values: this.values });
          if (this.sql.includes("INSERT INTO ratings")) return { meta: { changes: overrides.ratingChanges ?? 1 } };
          if (this.sql.includes("INSERT INTO comments")) return { meta: { changes: overrides.commentChanges ?? 1 } };
          if (this.sql.includes("UPDATE comments SET text")) return { meta: { changes: overrides.updateChanges ?? 1 } };
          if (this.sql.includes("INSERT OR IGNORE INTO comment_replies")) return { meta: { changes: overrides.replyInsertChanges ?? 1 } };
          if (this.sql.includes("UPDATE comment_replies SET")) return { meta: { changes: overrides.replyUpdateChanges ?? 1 } };
          if (this.sql.includes("DELETE FROM comment_replies")) return { meta: { changes: overrides.replyDeleteChanges ?? 1 } };
          return { meta: { changes: 1 } };
        },
      };
      return statement;
    },
  };
  let scoreCall = 0;
  const service = createTerritoryFeedbackService({
    requireUser: async () => ({ user: { id: 44, username: "reviewer" } }),
    requireVerifiedUser: async () => ({ user: { id: 44, username: "reviewer" } }),
    ensureWorldTables: async () => { calls.ensured += 1; },
    getRoleByTelegramId: async () => overrides.role || "user",
    isTerritoryManager: async () => typeof overrides.isManager === "function" ? overrides.isManager() : overrides.isManager ?? false,
    calculateTerritoryScores: async () => {
      scoreCall += 1;
      return scoreCall === 1
        ? { curator: 7, community: 6, votes: 1 }
        : { curator: 7, community: 6.5, votes: 2 };
    },
    notifyTerritoryManagers: async (...args) => { calls.notifications.push(args); },
    evaluateAchievementsForTerritory: async (...args) => { calls.achievements.push(args); },
    normalizeUsername: value => value ? `@${String(value).replace(/^@+/, "")}` : "",
    formatTelegramNickname: value => String(value),
    skinUrlFromTexture: texture => texture ? `https://mc-heads.net/avatar/${texture}/128.png` : null,
    escapeHtml: value => String(value ?? "").replace(/[&<>"]/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;" }[c])),
    telegram: async (...args) => { calls.telegram = args; },
    json: (body, status = 200) => ({ body, status }),
  });
  return { ...service, DB, calls, env: { DB } };
}

function request(body, id = 44) {
  return { json: async () => body };
}

test("review listing includes skin URLs resolved by the shared profile skin helper", async () => {
  const texture = "a".repeat(32);
  const h = harness({ comments: [{ id: "comment-1", mc_nickname: "Steve", skin_texture_id: texture, reply_text: null }] });
  const result = await h.getComments(request({}), h.env, new URL("https://example.test/api/comments?territoryId=city-1"));
  assert.equal(result.body.comments[0].skin_url, `https://mc-heads.net/avatar/${texture}/128.png`);
  assert.ok(h.calls.sql.some(query => query.sql.includes("u.skin_texture_id")));
});

test("rating save preserves verified-user gate, manager restriction, 20-hour cooldown and side effects", async () => {
  const h = harness();
  const result = await h.saveRating(request({
    territoryId: "city-1", integrity: 4, comfort: 4, atmosphere: 5, detail: 3,
  }), h.env);

  assert.equal(result.status, 200);
  assert.equal(result.body.ok, true);
  assert.equal(result.body.community, 6.5);
  assert.equal(result.body.votes, 2);
  assert.equal(h.calls.notifications.length, 1);
  assert.equal(h.calls.achievements.length, 1);
  assert.ok(h.calls.sql.some(x => x.sql.includes("created_at<=?")));
});

test("rating save rejects a manager rating their own territory", async () => {
  const h = harness({ isManager: true });
  const result = await h.saveRating(request({
    territoryId: "city-1", integrity: 4, comfort: 4, atmosphere: 5, detail: 3,
  }), h.env);
  assert.equal(result.status, 403);
  assert.match(result.body.error, /не может оценивать свой город/);
});

test("review quota is enforced atomically by the insert statement", async () => {
  const h = harness({ commentChanges: 0 });
  const result = await h.addComment(request({ territoryId: "city-1", text: "A useful review" }), h.env);
  assert.equal(result.status, 429);
  assert.ok(h.calls.sql.some(x => x.sql.includes("SELECT COUNT(*) FROM comments") && x.sql.includes("< 1")));
  assert.equal(result.body.error, "Максимальное кол-во отзывов на этой странице территории для Вас – 1");
  assert.equal(h.calls.notifications.length, 0);
});

test("new review response includes the author's Minecraft nickname snapshot", async () => {
  const h = harness({ authorNickname: "Steve" });
  const result = await h.addComment(request({ territoryId: "city-1", text: "A useful review" }), h.env);
  assert.equal(result.status, 200);
  assert.equal(result.body.comment.mc_nickname, "Steve");
  assert.equal(result.body.comment.author_mc_nickname, "Steve");
  const insert = h.calls.sql.find(query => query.method === "run" && query.sql.includes("INSERT INTO comments"));
  assert.ok(insert);
  assert.equal(insert.values[4], "Steve");
});

test("review author cannot edit a review after a manager reply exists", async () => {
  const h = harness({ comment: { telegram_id: 44, replied_comment_id: "comment-1" } });
  const result = await h.updateComment(request({ commentId: "comment-1", text: "Changed" }), h.env);
  assert.equal(result.status, 409);
  assert.match(result.body.error, /уже ответил/);
  assert.equal(h.calls.sql.some(x => x.sql.includes("UPDATE comments SET text")), false);
});

test("review listing keeps the reply field normalized for the frontend", async () => {
  const h = harness({ comments: [{ id: "comment-1", reply_text: "Thanks" }, { id: "comment-2", reply_text: null }] });
  const result = await h.getComments(request({}), h.env, new URL("https://example.test/api/comments?territoryId=city-1"));
  assert.deepEqual(result.body.comments.map(x => x.reply), ["Thanks", null]);
  assert.match(h.calls.sql.find(query => query.method === "all").sql, /reply_author_mc_nickname/);
  assert.match(h.calls.sql.find(query => query.method === "all").sql, /LEFT JOIN user_directory rd/);
  assert.equal(h.calls.ensured, 1);
});


test("manager reply insertion rechecks verified manager rights in the write statement", async () => {
  const h = harness({
    isManager: true,
    replyComment: { id: "comment-1", telegram_id: 88, comment_text: "Review", territory_id: "city-1", territory_name: "North" },
  });
  const result = await h.replyToComment(request({ commentId: "comment-1", text: "Thanks" }), h.env);
  assert.deepEqual(result.body, { ok: true, reply: "Thanks" });
  const insert = h.calls.sql.find(query => query.method === "run" && query.sql.includes("INSERT OR IGNORE INTO comment_replies"));
  assert.ok(insert);
  assert.match(insert.sql, /u.status='verified'/);
  assert.match(insert.sql, /t.status='approved'/);
  assert.match(insert.sql, /territory_managers tm WHERE tm.territory_id=t.id/);
  assert.match(insert.sql, /author_mc_nickname/);
  assert.deepEqual(insert.values.slice(0, 5), ["comment-1", 44, "Steve", "Thanks", insert.values[4]]);
  assert.deepEqual(insert.values.slice(-2), [44, "comment-1"]);
});

test("manager reply insertion is rejected if the manager role is revoked before persistence", async () => {
  const roles = [true, false];
  const h = harness({
    isManager: () => roles.shift() ?? false,
    replyInsertChanges: 0,
    replyUpdateChanges: 0,
    replyComment: { id: "comment-1", telegram_id: 88, comment_text: "Review", territory_id: "city-1", territory_name: "North" },
  });
  const result = await h.replyToComment(request({ commentId: "comment-1", text: "Thanks" }), h.env);
  assert.equal(result.status, 403);
  assert.match(result.body.error, /Недостаточно прав/);
});

test("manager reply edit and deletion recheck the current role in their write statements", async () => {
  const edit = harness({ isManager: true, replyRow: { owner_telegram_id: 9001, territory_id: "city-1" } });
  const edited = await edit.updateReply(request({ commentId: "comment-1", text: "Updated" }), edit.env);
  assert.deepEqual(edited.body, { ok: true, reply: "Updated" });
  const update = edit.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE comment_replies SET"));
  assert.ok(update);
  assert.match(update.sql, /u.status='verified'/);
  assert.match(update.sql, /territory_managers tm WHERE tm.territory_id=t.id/);
  assert.match(update.sql, /account_deletion_locks dl WHERE dl.telegram_id=u.telegram_id/);
  assert.deepEqual(update.values.slice(-1), [44]);

  const deletion = harness({ isManager: true, replyRow: { owner_telegram_id: 9001, territory_id: "city-1" } });
  const deleted = await deletion.deleteReply(request({ commentId: "comment-1" }), deletion.env);
  assert.deepEqual(deleted.body, { ok: true });
  const remove = deletion.calls.sql.find(query => query.method === "run" && query.sql.includes("DELETE FROM comment_replies"));
  assert.ok(remove);
  assert.match(remove.sql, /u.status='verified'/);
  assert.match(remove.sql, /territory_managers tm WHERE tm.territory_id=t.id/);
  assert.match(remove.sql, /account_deletion_locks dl WHERE dl.telegram_id=u.telegram_id/);
  assert.deepEqual(remove.values, ["comment-1", 44]);
});

test("manager reply edit fails closed after a role change", async () => {
  const roles = [true, false];
  const h = harness({
    isManager: () => roles.shift() ?? false,
    replyUpdateChanges: 0,
    replyRow: { owner_telegram_id: 9001, territory_id: "city-1" },
  });
  const result = await h.updateReply(request({ commentId: "comment-1", text: "Updated" }), h.env);
  assert.equal(result.status, 403);
  assert.match(result.body.error, /Недостаточно прав/);
});


test("review edit rechecks the author's deletion lock in the UPDATE statement", async () => {
  const h = harness({ comment: { telegram_id: 44, replied_comment_id: null } });
  const result = await h.updateComment(request({ commentId: "comment-1", text: "Updated" }), h.env);
  assert.deepEqual(result.body, { ok: true, text: "Updated", role: "user" });
  const update = h.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE comments SET text"));
  assert.ok(update);
  assert.match(update.sql, /role=\?/);
  assert.match(update.sql, /account_deletion_locks WHERE telegram_id=\?/);
  assert.deepEqual(update.values, ["Updated", "user", "comment-1", 44, 44]);
});

test("review and reply deletion recheck the actor's deletion lock in their write statements", async () => {
  const h = harness({ role: "main_inspector" });
  const result = await h.deleteComment(request({ commentId: "comment-1" }), h.env);
  assert.deepEqual(result.body, { ok: true });
  assert.equal(h.calls.batches.length, 1);
  assert.match(h.calls.batches[0][0].sql, /account_deletion_locks WHERE telegram_id=\?/);
  assert.match(h.calls.batches[0][1].sql, /account_deletion_locks WHERE telegram_id=\?/);
  assert.deepEqual(h.calls.batches[0].map(query => query.values), [["comment-1", 44], ["comment-1", 44]]);
});

test("manager reply insertion rechecks the manager's deletion lock at write time", async () => {
  const h = harness({
    isManager: true,
    replyComment: { id: "comment-1", telegram_id: 88, comment_text: "Review", territory_id: "city-1", territory_name: "North" },
  });
  const result = await h.replyToComment(request({ commentId: "comment-1", text: "Thanks" }), h.env);
  assert.deepEqual(result.body, { ok: true, reply: "Thanks" });
  const insert = h.calls.sql.find(query => query.method === "run" && query.sql.includes("INSERT OR IGNORE INTO comment_replies"));
  assert.ok(insert);
  assert.match(insert.sql, /account_deletion_locks dl WHERE dl.telegram_id=u.telegram_id/);
});

test("manager reply update and deletion recheck the manager's deletion lock at write time", async () => {
  const edit = harness({ isManager: true, replyRow: { owner_telegram_id: 9001, territory_id: "city-1" } });
  const updated = await edit.updateReply(request({ commentId: "comment-1", text: "Updated" }), edit.env);
  assert.deepEqual(updated.body, { ok: true, reply: "Updated" });
  const update = edit.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE comment_replies SET"));
  assert.match(update.sql, /account_deletion_locks dl WHERE dl.telegram_id=u.telegram_id/);

  const deletion = harness({ isManager: true, replyRow: { owner_telegram_id: 9001, territory_id: "city-1" } });
  const deleted = await deletion.deleteReply(request({ commentId: "comment-1" }), deletion.env);
  assert.deepEqual(deleted.body, { ok: true });
  const remove = deletion.calls.sql.find(query => query.method === "run" && query.sql.includes("DELETE FROM comment_replies"));
  assert.match(remove.sql, /account_deletion_locks dl WHERE dl.telegram_id=u.telegram_id/);
});

test("review edit refreshes the author's current inspector role", async () => {
  const promoted = harness({ role: "inspector", comment: { telegram_id: 44, replied_comment_id: null } });
  const promotedResult = await promoted.updateComment(request({ commentId: "comment-1", text: "Updated" }), promoted.env);
  assert.deepEqual(promotedResult.body, { ok: true, text: "Updated", role: "inspector" });
  const promotedUpdate = promoted.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE comments SET text"));
  assert.deepEqual(promotedUpdate.values, ["Updated", "inspector", "comment-1", 44, 44]);

  const demoted = harness({ role: "user", comment: { telegram_id: 44, replied_comment_id: null } });
  const demotedResult = await demoted.updateComment(request({ commentId: "comment-1", text: "Updated again" }), demoted.env);
  assert.deepEqual(demotedResult.body, { ok: true, text: "Updated again", role: "user" });
  const demotedUpdate = demoted.calls.sql.find(query => query.method === "run" && query.sql.includes("UPDATE comments SET text"));
  assert.deepEqual(demotedUpdate.values, ["Updated again", "user", "comment-1", 44, 44]);
});

