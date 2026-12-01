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
