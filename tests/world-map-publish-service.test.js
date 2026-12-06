import test from "node:test";
import assert from "node:assert/strict";
import { json } from "../bot/src/shared/responses.js";
import { createWorldMapPublishService } from "../bot/src/features/world-map/publish-service.js";

function createService() {
  return createWorldMapPublishService({
    requireMainInspector: async () => ({}),
    cleanupLegacyMapStorage: async () => {},
    json,
    invalidateMapSettingsCache: () => {},
  });
}

test("world map upload rejects unsupported media types before contacting GitHub", async () => {
  const { saveMapSettings } = createService();
  const request = new Request("https://example.test/api/map", {
    method: "POST",
    headers: { "Content-Type": "text/plain", "X-Map-Size": "3" },
    body: "map",
  });
  const response = await saveMapSettings(request, {});
  assert.equal(response.status, 415);
});

test("world map upload enforces the 90 MB source limit before streaming", async () => {
  const { saveMapSettings } = createService();
  const request = new Request("https://example.test/api/map", {
    method: "POST",
    headers: { "Content-Type": "image/png", "X-Map-Size": "90000001" },
    body: "x",
  });
  const response = await saveMapSettings(request, {});
  assert.equal(response.status, 413);
});

test("world map upload reports missing GitHub pipeline configuration before streaming", async () => {
  const { saveMapSettings } = createService();
  const request = new Request("https://example.test/api/map", {
    method: "POST",
    headers: { "Content-Type": "image/png", "X-Map-Size": "1" },
    body: "x",
  });
  const response = await saveMapSettings(request, {});
  assert.equal(response.status, 503);
});


async function runMapPublishScenario({ dispatchStatus = 204, failD1Batch = false } = {}) {
  const events = [];
  const requests = [];
  const originalFetch = globalThis.fetch;
  const originalFixedLengthStream = globalThis.FixedLengthStream;
  globalThis.FixedLengthStream = class TestFixedLengthStream {
    constructor() {
      const stream = new TransformStream();
      this.readable = stream.readable;
      this.writable = stream.writable;
    }
  };

  globalThis.fetch = async (url, options = {}) => {
    const target = String(url);
    requests.push({ url: target, signal: options.signal });
    if (target.includes("/releases/tags/")) {
      events.push("release_lookup");
      return new Response(JSON.stringify({
        id: 42,
        upload_url: "https://uploads.github.com/repos/CounterBoard/Voxygen-map-storage/releases/42/assets{?name,label}",
        assets: [{ id: 11, name: 'previous-map.png', content_type: 'image/png', created_at: '2020-01-01T00:00:00Z' }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    if (target.startsWith("https://uploads.github.com/")) {
      events.push("asset_upload");
      await new Response(options.body).arrayBuffer();
      return new Response(JSON.stringify({
        id: 99,
        browser_download_url: "https://github.com/CounterBoard/Voxygen-map-storage/releases/download/world-map/source.png",
        content_type: "image/png",
      }), { status: 201, headers: { "Content-Type": "application/json" } });
    }
    if (target.includes("/releases/assets/")) {
      events.push("asset_cleanup");
      return new Response(null, { status: 204 });
    }
    if (target.includes("/actions/workflows/publish-map.yml/dispatches")) {
      events.push("pipeline_dispatch");
      return dispatchStatus === 204
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify({ message: "Forbidden" }), { status: dispatchStatus, headers: { "Content-Type": "application/json" } });
    }
    throw new Error(`Unexpected mocked fetch: ${target}`);
  };

  const { saveMapSettings } = createWorldMapPublishService({
    requireMainInspector: async () => ({}),
    cleanupLegacyMapStorage: async () => {},
    json,
    invalidateMapSettingsCache: () => events.push("cache_invalidation"),
  });
  const env = {
    GITHUB_TOKEN: "test-github-token",
    MAP_PIPELINE_GITHUB_TOKEN: "test-pipeline-token",
    GITHUB_OWNER: "CounterBoard",
    GITHUB_REPO: "Voxygen-map-storage",
    GITHUB_RELEASE_TAG: "world-map",
    DB: {
      prepare: (sql) => ({ bind: (...values) => ({ sql, values }) }),
      batch: async () => {
        events.push("d1_batch");
        if (failD1Batch) throw new Error("simulated D1 batch failure");
      },
    },
  };
  const request = new Request("https://voxygen.test/api/map", {
    method: "POST",
    headers: { "Content-Type": "image/png", "X-Map-Size": "3" },
    body: "map",
  });

  try {
    const response = await saveMapSettings(request, env, "test-request-id");
    return { response, events, requests };
  } finally {
    globalThis.fetch = originalFetch;
    if (originalFixedLengthStream === undefined) delete globalThis.FixedLengthStream;
    else globalThis.FixedLengthStream = originalFixedLengthStream;
  }
}

test("world map publication dispatches the pipeline before persisting its D1 pointer", async () => {
  const { response, events, requests } = await runMapPublishScenario();
  assert.equal(response.status, 200);
  assert.deepEqual(events, [
    "release_lookup",
    "asset_upload",
    "pipeline_dispatch",
    "d1_batch",
    "asset_cleanup",
    "cache_invalidation",
  ]);
  const body = await response.json();
  assert.equal(body.processing, "queued");
  assert.equal(requests.length, 4);
  assert.ok(requests.every(request => request.signal instanceof AbortSignal));
});

test("world map dispatch failure does not update the D1 pointer", async () => {
  const { response, events } = await runMapPublishScenario({ dispatchStatus: 403 });
  assert.equal(response.status, 502);
  assert.deepEqual(events, ["release_lookup", "asset_upload", "pipeline_dispatch"]);
});

test("accepted map dispatch can outlive a subsequent D1 persistence failure", async () => {
  const { response, events } = await runMapPublishScenario({ failD1Batch: true });
  assert.equal(response.status, 500);
  assert.deepEqual(events, [
    "release_lookup",
    "asset_upload",
    "pipeline_dispatch",
    "d1_batch",
  ]);
});
