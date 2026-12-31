import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryRecruitmentService } from "../bot/src/features/territories/recruitment-service.js";
import { normalizeUsername } from "../bot/src/shared/identity.js";

function createHarness({
  auth = { user: { id: 7, username: "manager" } },
  manager = true,
  managers = [
    { telegram_id: 7, telegram_username: "manager" },
    { telegram_id: 8, telegram_username: "other" },
  ],
  all = () => ({ results: managers }),
  first = () => null,
  run = () => ({ meta: { changes: 1 } }),
} = {}) {
  const calls = { prepared: [], first: [], all: [], runs: [], managerChecks: [], ensure: 0 };
  function statement(sql, values = []) {
    const query = { sql: String(sql), values };
    calls.prepared.push(query);
    return {
      async first() { calls.first.push(query); return first(query); },
      async all() { calls.all.push(query); return all(query); },
      async run() { calls.runs.push(query); return run(query); },
    };
  }
  const DB = {
    prepare(sql) {
      return {
        ...statement(sql),
        bind(...values) { return statement(sql, values); },
      };
    },
  };
  const env = { DB };
  const service = createTerritoryRecruitmentService({
    requireUser: async () => auth,
    ensureRecruitmentTable: async () => { calls.ensure += 1; },
    isTerritoryManager: async (...args) => { calls.managerChecks.push(args); return manager; },
    normalizeUsername,
    json: (body, status = 200) => ({ body, status }),
  });
  const request = body => new Request("https://voxygen.test/api/recruitment", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { ...service, calls, env, request };
}

test("recruitment save rejects unauthenticated requests before table initialization", async () => {
  const authError = { status: 401, body: "unauthorized" };
  const h = createHarness({ auth: { error: authError } });
  const result = await h.saveRecruitment(h.request({ territoryId: "city-1", description: "Hello" }), h.env);
  assert.equal(result, authError);
  assert.equal(h.calls.ensure, 0);
  assert.equal(h.calls.prepared.length, 0);
});

test("recruitment save validates JSON and required fields after the existing table initialization", async () => {
  const h = createHarness();
  const invalidJson = await h.saveRecruitment(h.request("{"), h.env);
  assert.equal(invalidJson.status, 400);
  assert.deepEqual(invalidJson.body, { ok: false, error: "Invalid JSON" });
  assert.equal(h.calls.ensure, 1);

  const missing = await h.saveRecruitment(h.request({ territoryId: "city-1", description: " " }), h.env);
  assert.equal(missing.status, 400);
  assert.deepEqual(missing.body, { ok: false, error: "territoryId and description are required" });
});

test("recruitment save preserves manager authorization and selected-contact fallback semantics", async () => {
  const h = createHarness({
    first: query => query.sql.includes("FROM territories") ? { id: "city-1", name: "Test City" } : null,
  });
  const result = await h.saveRecruitment(h.request({
    territoryId: "city-1", description: "  Looking for players  ", enabled: true, recruitmentUsername: "@other",
  }), h.env);

  assert.deepEqual(result.body, { ok: true, recruitmentUsername: "@other" });
  assert.deepEqual(h.calls.managerChecks, [[h.env, "city-1", 7]]);
  const contactLookup = h.calls.all.find(query => query.sql.includes("JOIN users contact"));
  assert.ok(contactLookup);
  assert.match(contactLookup.sql, /contact.status='verified'/);
  assert.match(contactLookup.sql, /trim\(COALESCE\(contact.mc_nickname/);
  assert.match(contactLookup.sql, /account_deletion_locks/);
  const upsert = h.calls.runs.find(query => query.sql.includes("INSERT INTO recruitment"));
  assert.ok(upsert);
  assert.match(upsert.sql, /SELECT \?\,\?\,\?\,\?\,\? WHERE EXISTS/);
  assert.doesNotMatch(upsert.sql, /u\.status='verified'/);
  assert.match(upsert.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(upsert.sql, /t.status='approved'/);
  assert.match(upsert.sql, /territory_managers tm WHERE tm.territory_id=t.id/);
  assert.deepEqual(upsert.values.slice(0, 3), ["city-1", "Looking for players", 1]);
  assert.equal(upsert.values[4], "@other");
  assert.deepEqual(upsert.values.slice(-5), [7, 7, "@other", "@other", "city-1"]);
  assert.match(upsert.sql, /JOIN users contact ON lower\(replace\(trim\(contact.telegram_username/);
  assert.match(upsert.sql, /contact.status='verified'/);
  assert.match(upsert.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks WHERE telegram_id=contact.telegram_id/);
  assert.match(upsert.sql, /contact_manager.territory_id=contact_territory.id/);

  const fallback = createHarness({
    managers: [{ telegram_id: 9, telegram_username: "first-manager" }],
    first: query => query.sql.includes("FROM territories") ? { id: "city-1" } : null,
  });
  const fallbackResult = await fallback.saveRecruitment(fallback.request({
    territoryId: "city-1", description: "Recruiting", enabled: false, recruitmentUsername: "@not-a-manager",
  }), fallback.env);
  assert.equal(fallbackResult.body.recruitmentUsername, "@first-manager");
  const fallbackUpsert = fallback.calls.runs.find(query => query.sql.includes("INSERT INTO recruitment"));
  assert.equal(fallbackUpsert.values[2], 0);
  assert.equal(fallbackUpsert.values[4], "@first-manager");
});


test("recruitment save matches a requested contact and atomic guard when the production normalizer adds @", async () => {
  const h = createHarness({
    managers: [
      { telegram_id: 7, telegram_username: "first-manager" },
      { telegram_id: 8, telegram_username: "@preferred-manager" },
    ],
    first: query => query.sql.includes("FROM territories") ? { id: "city-1", name: "Test City" } : null,
  });
  const result = await h.saveRecruitment(h.request({
    territoryId: "city-1",
    description: "Recruiting",
    enabled: true,
    recruitmentUsername: "@preferred-manager",
  }), h.env);

  assert.deepEqual(result.body, { ok: true, recruitmentUsername: "@preferred-manager" });
  const upsert = h.calls.runs.find(query => query.sql.includes("INSERT INTO recruitment"));
  assert.equal(upsert.values[4], "@preferred-manager");
  assert.equal(upsert.values[10], "@preferred-manager");
  assert.match(upsert.sql, /replace\(trim\(\?\),'@',''\)/);
});

test("recruitment save skips ineligible preferred contacts and falls back to the first eligible manager", async () => {
  const h = createHarness({
    managers: [{ telegram_id: 18, telegram_username: "eligible-manager" }],
    first: query => query.sql.includes("FROM territories") ? { id: "city-1", name: "Test City" } : null,
  });
  const result = await h.saveRecruitment(h.request({
    territoryId: "city-1",
    description: "Recruiting",
    enabled: true,
    recruitmentUsername: "@unverified-manager",
  }), h.env);

  assert.deepEqual(result.body, { ok: true, recruitmentUsername: "@eligible-manager" });
  const lookup = h.calls.all.find(query => query.sql.includes("JOIN users contact"));
  assert.ok(lookup);
  assert.match(lookup.sql, /contact.status='verified'/);
  assert.match(lookup.sql, /trim\(COALESCE\(contact.mc_nickname,''\)\)<>''/);
  assert.match(lookup.sql, /NOT EXISTS\([\s\S]*account_deletion_locks/);
  const upsert = h.calls.runs.find(query => query.sql.includes("INSERT INTO recruitment"));
  assert.equal(upsert.values[4], "@eligible-manager");
});

test("recruitment save remains possible without an eligible contact, matching the existing optional-contact behavior", async () => {
  const h = createHarness({
    all: () => ({ results: [] }),
    first: query => query.sql.includes("FROM territories") ? { id: "city-1", name: "Test City" } : null,
  });
  const result = await h.saveRecruitment(h.request({
    territoryId: "city-1", description: "Recruiting", enabled: true,
  }), h.env);

  assert.equal(result.body.ok, true);
  assert.equal(result.body.recruitmentUsername, "");
  const upsert = h.calls.runs.find(query => query.sql.includes("INSERT INTO recruitment"));
  assert.equal(upsert.values[4], null);
});

test("recruitment save preserves not-found and non-manager responses", async () => {
  const missing = createHarness({ first: () => null });
  const missingResult = await missing.saveRecruitment(missing.request({ territoryId: "city-1", description: "Text" }), missing.env);
  assert.equal(missingResult.status, 404);

  const denied = createHarness({
    manager: false,
    first: query => query.sql.includes("FROM territories") ? { id: "city-1" } : null,
  });
  const deniedResult = await denied.saveRecruitment(denied.request({ territoryId: "city-1", description: "Text" }), denied.env);
  assert.equal(deniedResult.status, 403);
  assert.equal(denied.calls.runs.length, 0);
});

test("recruitment contact can be changed only to a manager with a Telegram username and an existing advert", async () => {
  const h = createHarness({
    first: query => {
      if (query.sql.includes("SELECT telegram_username FROM users")) return { telegram_username: "@other" };
      if (query.sql.includes("SELECT description,enabled FROM recruitment")) return { description: "Hello", enabled: 1 };
      return null;
    },
  });
  const result = await h.setRecruitmentContact(h.request({ territoryId: "city-1", telegramId: 8 }), h.env);
  assert.deepEqual(result.body, { ok: true, recruitmentUsername: "@other" });
  assert.deepEqual(h.calls.managerChecks, [[h.env, "city-1", 7], [h.env, "city-1", 8]]);
  const update = h.calls.runs.find(query => query.sql.includes("UPDATE recruitment") && query.sql.includes("SET contact_username="));
  assert.ok(update);
  assert.doesNotMatch(update.sql, /actor\.status='verified'/);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks WHERE telegram_id=\?\)/);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks WHERE telegram_id=contact.telegram_id/);
  assert.match(update.sql, /contact.status='verified'/);
  assert.match(update.sql, /territory_managers tm WHERE tm.territory_id=t.id/);
  assert.deepEqual(update.values.slice(0, 1), [8]);
  assert.equal(update.values[2], "city-1");
  assert.deepEqual(update.values.slice(-2), [7, 8]);
});

test("recruitment contact keeps validation and missing-contact errors", async () => {
  const notManager = createHarness({ manager: false });
  const denied = await notManager.setRecruitmentContact(notManager.request({ territoryId: "city-1", telegramId: 8 }), notManager.env);
  assert.equal(denied.status, 403);

  const noUsername = createHarness({
    first: query => query.sql.includes("SELECT telegram_username FROM users") ? { telegram_username: null } : null,
  });
  const usernameResult = await noUsername.setRecruitmentContact(noUsername.request({ territoryId: "city-1", telegramId: 8 }), noUsername.env);
  assert.equal(usernameResult.status, 400);
  assert.match(usernameResult.body.error, /нет username/);

  const noAdvert = createHarness({
    first: query => query.sql.includes("SELECT telegram_username FROM users") ? { telegram_username: "other" } : null,
  });
  const advertResult = await noAdvert.setRecruitmentContact(noAdvert.request({ territoryId: "city-1", telegramId: 8 }), noAdvert.env);
  assert.equal(advertResult.status, 400);
  assert.match(advertResult.body.error, /Сначала сохраните/);
});

test("lost recruitment contact hides only an enabled advert assigned to that user", async () => {
  const h = createHarness({
    first: query => query.sql.includes("SELECT contact_username,enabled")
      ? { contact_username: "@manager", enabled: 1 }
      : query.sql.includes("SELECT telegram_username FROM users")
        ? { telegram_username: "manager" }
        : null,
  });
  const changed = await h.hideRecruitmentIfContactLost(h.env, "city-1", 7);
  assert.equal(changed, true);
  const cleanup = h.calls.runs.find(query => query.sql.includes("UPDATE recruitment SET enabled=0,contact_username=NULL"));
  assert.ok(cleanup);
  assert.match(cleanup.sql, /AND enabled=1/);
  assert.match(cleanup.sql, /lower\(replace\(trim\(COALESCE\(contact_username/);
  assert.match(cleanup.sql, /replace\(trim\(\?\),'@',''\)/);
  assert.deepEqual(cleanup.values.slice(1), ["city-1", "@manager"]);

  const unrelated = createHarness({
    first: query => query.sql.includes("SELECT contact_username,enabled")
      ? { contact_username: "other", enabled: 1 }
      : query.sql.includes("SELECT telegram_username FROM users") ? { telegram_username: "manager" } : null,
  });
  assert.equal(await unrelated.hideRecruitmentIfContactLost(unrelated.env, "city-1", 7), false);
  assert.equal(unrelated.calls.runs.length, 0);
});


test("recruitment writes reject when manager membership changes before persistence", async () => {
  const first = query => query.sql.includes("FROM territories") ? { id: "city-1", name: "Test City" }
    : query.sql.includes("SELECT telegram_username FROM users") ? { telegram_username: "other" }
    : query.sql.includes("SELECT description,enabled FROM recruitment") ? { description: "Hello", enabled: 1 }
    : null;
  const save = createHarness({ first, run: () => ({ meta: { changes: 0 } }) });
  const saveResult = await save.saveRecruitment(save.request({
    territoryId: "city-1", description: "Recruiting", enabled: true,
  }), save.env);
  assert.equal(saveResult.status, 403);
  assert.match(saveResult.body.error, /Права управления изменились/);

  const contact = createHarness({ first, run: () => ({ meta: { changes: 0 } }) });
  const contactResult = await contact.setRecruitmentContact(contact.request({
    territoryId: "city-1", telegramId: 8,
  }), contact.env);
  assert.equal(contactResult.status, 409);
  assert.match(contactResult.body.error, /Состав управляющих изменился/);
});


test("recruitment save leaves no stale selected contact when that manager is removed before the write", async () => {
  const h = createHarness({
    first: query => query.sql.includes("FROM territories") ? { id: "city-1", name: "Test City" } : null,
    run: query => {
      if (query.sql.includes("INSERT INTO recruitment")) {
        assert.match(query.sql, /contact_manager\.telegram_id=contact\.telegram_id/);
        return { meta: { changes: 0 } };
      }
      return { meta: { changes: 1 } };
    },
  });
  const result = await h.saveRecruitment(h.request({
    territoryId: "city-1", description: "Recruiting", enabled: true, recruitmentUsername: "@other",
  }), h.env);
  assert.equal(result.status, 403);
  assert.match(result.body.error, /Права управления изменились/);
  const upsert = h.calls.runs.find(query => query.sql.includes("INSERT INTO recruitment"));
  assert.equal(upsert.values[9], "@other");
  assert.equal(upsert.values[10], "@other");
  assert.equal(upsert.values[11], "city-1");
});


test("lost-contact cleanup does not disable a replacement contact saved concurrently", async () => {
  const h = createHarness({
    first: query => query.sql.includes("SELECT contact_username,enabled")
      ? { contact_username: "@manager", enabled: 1 }
      : query.sql.includes("SELECT telegram_username FROM users")
        ? { telegram_username: "manager" }
        : null,
    run: () => ({ meta: { changes: 0 } }),
  });
  const changed = await h.hideRecruitmentIfContactLost(h.env, "city-1", 7);
  assert.equal(changed, false);
  const cleanup = h.calls.runs.find(query => query.sql.includes("UPDATE recruitment SET enabled=0,contact_username=NULL"));
  assert.ok(cleanup);
  assert.match(cleanup.sql, /AND enabled=1/);
  assert.match(cleanup.sql, /lower\(replace\(trim\(COALESCE\(contact_username/);
  assert.deepEqual(cleanup.values.slice(1), ["city-1", "@manager"]);
});
