import test from "node:test";
import assert from "node:assert/strict";
import { json, withCors } from "../bot/src/shared/responses.js";
import { createApiRouter } from "../bot/src/http/router.js";

const router = createApiRouter({
  json,
  withCors,
  health: async () => json({ ok: true, route: "health" }),
  getTerritories: async () => json({ ok: true, route: "territories" }),
});

test("API router preserves OPTIONS and health dispatch", async () => {
  const options = await router(new Request("https://voxygen.test/api/health", { method: "OPTIONS" }), {}, {}, "req-1");
  assert.equal(options.status, 204);
  const health = await router(new Request("https://voxygen.test/api/health"), {}, {}, "req-2");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, route: "health" });
});

test("API router preserves method-specific route dispatch and not-found response", async () => {
  const territories = await router(new Request("https://voxygen.test/api/territories"), {}, {}, "req-3");
  assert.deepEqual(await territories.json(), { ok: true, route: "territories" });
  const missing = await router(new Request("https://voxygen.test/api/no-such-route"), {}, {}, "req-4");
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).error, "Route not found");
});

test("API router keeps the root service descriptor", async () => {
  const response = await router(new Request("https://voxygen.test/"), {}, {}, "req-5");
  const body = await response.json();
  assert.equal(body.worker, "voxygen");
  assert.equal(body.endpoints.webhook, "/api/webhook");
});
