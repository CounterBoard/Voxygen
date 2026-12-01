import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHealthService } from "../bot/src/features/diagnostics/health-service.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function database({ failAt = null } = {}) {
  const statements = [];
  return {
    statements,
    DB: {
      prepare(sql) {
        statements.push(sql);
        return {
          async first() {
            if (failAt === sql) throw new Error("D1 unavailable");
            return { ok: 1, count: 0 };
          },
        };
      },
    },
  };
}

test("health reports success when all read-only D1 checks and Telegram getMe succeed", async () => {
  const db = database();
  const telegramCalls = [];
  const { health } = createHealthService({
    json,
    telegram: async (...args) => {
      telegramCalls.push(args);
      return { response: { ok: true }, data: { ok: true } };
    },
  });

  const response = await health({ ...db, BOT_TOKEN: "configured" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    ok: true,
    worker: { status: "ok" },
    telegram: { status: "ok", tokenConfigured: true },
    database: { status: "ok", readOnlyChecks: 3 },
  });
  assert.deepEqual(db.statements, [
    "SELECT 1 AS ok",
    "SELECT COUNT(*) AS count FROM territories",
    "SELECT COUNT(*) AS count FROM users",
  ]);
  assert.equal(telegramCalls.length, 1);
  assert.equal(telegramCalls[0][1], "getMe");
});

test("health reports Telegram as not configured without making a Bot API request", async () => {
  const db = database();
  let telegramCalls = 0;
  const { health } = createHealthService({
    json,
    telegram: async () => { telegramCalls += 1; throw new Error("must not be called"); },
  });

  const response = await health(db);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.equal(body.database.status, "ok");
  assert.deepEqual(body.telegram, { status: "not_configured", tokenConfigured: false });
  assert.equal(telegramCalls, 0);
});

test("health reports database and Telegram failures independently", async () => {
  const db = database({ failAt: "SELECT COUNT(*) AS count FROM territories" });
  const { health } = createHealthService({
    json,
    telegram: async () => ({ response: { ok: false }, data: { ok: false } }),
  });

  const response = await health({ ...db, BOT_TOKEN: "configured" });
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.ok, false);
  assert.deepEqual(body.database, { status: "error" });
  assert.deepEqual(body.telegram, { status: "error", tokenConfigured: true });
  assert.equal(db.statements.length, 2);
});

test("health checks remain read-only and do not initialize or mutate the database", () => {
  const source = readFileSync(
    new URL("../bot/src/features/diagnostics/health-service.js", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /ensureWorldTables|INSERT INTO|UPDATE .* SET|DELETE FROM|CREATE TABLE|ALTER TABLE|DROP TABLE/);
});
