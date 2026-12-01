import test from "node:test";
import assert from "node:assert/strict";
import { createWorldMapReadService } from "../bot/src/features/world-map/read-service.js";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function withCors(response) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  return response;
}
function harness({ rows = [], fetchImpl = async () => new Response("image", { status: 200 }) } = {}) {
  const queries = [];
  let cleanupCalls = 0;
  const env = { DB: { prepare(sql) {
    queries.push(sql);
    return {
      async run() { return { success: true }; },
      async all() { return { results: rows }; },
    };
  } } };
  const service = createWorldMapReadService({
    ensureMapSettingsTable: async () => { cleanupCalls += 1; },
    json, withCors, fetchImpl,
  });
  return { ...service, env, queries, get cleanupCalls() { return cleanupCalls; } };
}

test("missing map preserves GET JSON and HEAD empty 404 responses", async () => {
  const h = harness();
  const get = await h.getMapSettings(new Request("https://voxygen.test/api/map"), h.env);
  assert.equal(get.status, 404);
  assert.deepEqual(await get.json(), {
    ok: false,
    code: "MAP_NOT_UPLOADED",
    error: "Карта ещё не загружена. Главный инспектор может загрузить её в профиле.",
  });
  const head = await h.getMapSettings(new Request("https://voxygen.test/api/map", { method: "HEAD" }), h.env);
  assert.equal(head.status, 404);
  assert.equal(await head.text(), "");
  assert.equal(head.headers.get("Access-Control-Allow-Origin"), "*");
});

test("successful map read preserves version, immutable cache, content headers and HEAD semantics", async () => {
  const calls = [];
  const h = harness({
    rows: [
      { key: "world_map_github_url", value: "https://assets.test/voxygen-world-map-123.png" },
      { key: "world_map_github_content_type", value: "image/png; charset=binary" },
    ],
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      return new Response(options.method === "HEAD" ? null : "image-bytes", {
        status: 200, headers: { "Content-Length": "11", ETag: '"map-etag"' },
      });
    },
  });
  const response = await h.getMapSettings(new Request("https://voxygen.test/api/map?v=voxygen-world-map-123.png"), h.env);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "image-bytes");
  assert.equal(response.headers.get("Content-Type"), "image/png");
  assert.equal(response.headers.get("X-Map-Version"), "voxygen-world-map-123.png");
  assert.equal(response.headers.get("Cache-Control"), "public, max-age=31536000, immutable");
  assert.equal(response.headers.get("ETag"), '"map-etag"');
  assert.equal(response.headers.get("Content-Length"), "11");
  assert.match(response.headers.get("Server-Timing"), /^map-settings;dur=/);
  assert.equal(calls[0].options.redirect, "follow");

  const head = await h.getMapSettings(new Request("https://voxygen.test/api/map", { method: "HEAD" }), h.env);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");
  assert.equal(calls[1].options.method, "HEAD");
});

test("failed cached URL refreshes D1 once and retries the newly published URL", async () => {
  let reads = 0;
  const env = { DB: { prepare() {
    return {
      async run() { return {}; },
      async all() {
        reads += 1;
        return { results: reads === 1
          ? [{ key: "world_map_github_url", value: "https://assets.test/old.png" }]
          : [{ key: "world_map_github_url", value: "https://assets.test/new.webp" }, { key: "world_map_github_content_type", value: "image/webp" }] };
      },
    };
  } } };
  const requested = [];
  const service = createWorldMapReadService({
    ensureMapSettingsTable: async () => {},
    json, withCors,
    fetchImpl: async url => {
      requested.push(url);
      return url.endsWith("old.png")
        ? new Response("missing", { status: 404 })
        : new Response("new-image", { status: 200 });
    },
  });
  const response = await service.getMapSettings(new Request("https://voxygen.test/api/map"), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), "image/webp");
  assert.deepEqual(requested, ["https://assets.test/old.png", "https://assets.test/new.webp"]);
  assert.equal(reads, 2);
});

test("legacy cleanup runs once per environment and can be retried after failure", async () => {
  const h = harness();
  await Promise.all([h.cleanupLegacyMapStorage(h.env), h.cleanupLegacyMapStorage(h.env)]);
  assert.equal(h.cleanupCalls, 1);
  assert.equal(h.queries.filter(sql => sql.startsWith("DELETE FROM app_settings")).length, 1);

  let attempts = 0;
  const env = { DB: { prepare() { return { async run() { return {}; } }; } } };
  const service = createWorldMapReadService({
    ensureMapSettingsTable: async () => { attempts += 1; if (attempts === 1) throw new Error("temporary"); },
    json, withCors,
  });
  await assert.rejects(service.cleanupLegacyMapStorage(env), /temporary/);
  await service.cleanupLegacyMapStorage(env);
  assert.equal(attempts, 2);
});

test("upload cache invalidation causes the next read to reload settings", async () => {
  let url = "https://assets.test/first.png";
  let settingsReads = 0;
  const env = { DB: { prepare(sql) {
    return {
      async run() { return {}; },
      async all() {
        if (sql.includes("SELECT key, value")) {
          settingsReads += 1;
          return { results: [{ key: "world_map_github_url", value: url }] };
        }
        return { results: [] };
      },
    };
  } } };
  const requested = [];
  const service = createWorldMapReadService({
    ensureMapSettingsTable: async () => {},
    json, withCors,
    fetchImpl: async assetUrl => { requested.push(assetUrl); return new Response("ok"); },
  });
  await service.getMapSettings(new Request("https://voxygen.test/api/map"), env);
  url = "https://assets.test/second.png";
  service.invalidateMapSettingsCache(env);
  await service.getMapSettings(new Request("https://voxygen.test/api/map"), env);
  assert.equal(settingsReads, 2);
  assert.deepEqual(requested, ["https://assets.test/first.png", "https://assets.test/second.png"]);
});
