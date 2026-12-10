import test from "node:test";
import assert from "node:assert/strict";
import { createTerritoryReadService } from "../bot/src/features/territories/read-service.js";

function createHarness({ failComments = false, screenshots = [] } = {}) {
  const calls = [];
  const row = { id: "city-1", name: "Test City", status: "approved", coords: "invalid", is_government: 0 };
  const DB = {
    prepare(sql) {
      const query = { sql: String(sql), values: [] };
      calls.push(query);
      const statement = {
        bind(...values) { query.values = values; return statement; },
        async all() {
          if (failComments && query.sql.includes("FROM comments")) throw new Error("optional read failed");
          if (query.sql.includes("FROM screenshots s")) return { results: screenshots };
          return { results: query.sql.includes("SELECT t.*") ? [row] : [] };
        },
      };
      return statement;
    },
  };
  const service = createTerritoryReadService({
    ensureRecruitmentTable: async () => {},
    ensureWorldTables: async () => {},
    getCurrentUser: async () => null,
    getRoleByTelegramId: async () => "user",
    json: (body, status = 200) => new Response(JSON.stringify(body), {
      status, headers: { "Content-Type": "application/json" },
    }),
    parseRequestCoords: () => null,
    skinUrlFromTexture: () => null,
    visualHasTag: () => false,
    worldCoordinateToPercent: () => null,
  });
  return { ...service, DB, calls };
}

test("territory read service preserves summary response and read-only behavior", async () => {
  const h = createHarness();
  const response = await h.getTerritories(new Request("https://voxygen.test/api/territories?view=summary"), { DB: h.DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.territories.length, 1);
  assert.equal(body.territories[0].id, "city-1");
  assert.deepEqual(body.territories[0].managers, []);
  assert.deepEqual(body.territories[0].residents, []);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.match(response.headers.get("Server-Timing"), /schema;dur=/);
  assert.equal(h.calls.some(query => /\b(INSERT|UPDATE|DELETE)\b/i.test(query.sql)), false);
});

test("territory read service marks optional component failures as degraded", async () => {
  const h = createHarness({ failComments: true });
  const response = await h.getTerritories(new Request("https://voxygen.test/api/territories"), { DB: h.DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.degraded, true);
  assert.ok(body.degradedAreas.includes("comments"));
  assert.equal(body.territories.length, 1);
});

test("territory detail screenshots expose inspector identity for mint author labels", async () => {
  const h = createHarness({ screenshots: [{
    id: "shot-1", territory_id: "city-1", telegram_id: 42, telegram_username: "@inspector",
    mc_nickname: "§aInspector", is_inspector: 1, status: "approved", created_at: 10,
  }] });
  const response = await h.getTerritories(new Request("https://voxygen.test/api/territories?detail=city-1"), { DB: h.DB });
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.territories[0].screenshots[0].is_inspector, true);
  const screenshotQuery = h.calls.find(query => query.sql.includes("FROM screenshots s"));
  assert.ok(screenshotQuery.sql.includes("EXISTS(SELECT 1 FROM inspectors"));
});
