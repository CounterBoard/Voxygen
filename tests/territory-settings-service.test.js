import test from "node:test";
import assert from "node:assert/strict";
import { createTerritorySettingsService } from "../bot/src/features/territories/settings-service.js";

function harness({ manager = true, inspector = true, territory = { id: "city-1", is_government: 0, status: "approved" }, writeChanges = 1 } = {}) {
  const calls = [];
  const DB = {
    prepare(sql) {
      const query = { sql: String(sql), values: [] };
      calls.push(query);
      const statement = {
        bind(...values) { query.values = values; return statement; },
        async first() {
          if (query.sql.includes("SELECT owner_telegram_id")) return { owner_telegram_id: 7 };
          if (query.sql.includes("SELECT id,is_government,status")) return territory;
          return null;
        },
        async run() { query.ran = true; return { meta: { changes: writeChanges } }; },
      };
      return statement;
    },
  };
  const service = createTerritorySettingsService({
    requireUser: async () => ({ user: { id: 7 } }),
    requireMainInspector: async () => inspector ? { user: { id: 7 } } : { error: new Response("Forbidden", { status: 403 }) },
    ensureWorldTables: async () => {},
    isTerritoryManager: async () => manager,
    isValidWorldCoordinate: (x, z) => Number.isFinite(x) && Number.isFinite(z) && Math.abs(x) <= 3008 && Math.abs(z) <= 3008,
    json: (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }),
  });
  return { ...service, DB, calls };
}

test("rename territory preserves manager authorization and update contract", async () => {
  const h = harness();
  const response = await h.renameTerritory(new Request("https://voxygen.test/api/admin/territories/rename", { method: "POST", body: JSON.stringify({ territoryId: "city-1", name: "New name" }) }), { DB: h.DB });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, name: "New name" });
  const update = h.calls.find(q => q.sql.includes("UPDATE territories SET name=?") && q.ran);
  assert.ok(update);
  assert.match(update.sql, /status='approved'/);
  assert.match(update.sql, /u.status='verified'/);
  assert.match(update.sql, /NOT EXISTS\(SELECT 1 FROM account_deletion_locks/);
  assert.match(update.sql, /territory_managers tm WHERE tm.territory_id=territories.id/);
  assert.deepEqual(update.values, ["New name", "city-1", 7]);
});

test("rename territory rejects a non-manager without writing", async () => {
  const h = harness({ manager: false });
  const response = await h.renameTerritory(new Request("https://voxygen.test/api/admin/territories/rename", { method: "POST", body: JSON.stringify({ territoryId: "city-1", name: "New name" }) }), { DB: h.DB });
  assert.equal(response.status, 403);
  assert.equal(h.calls.some(q => q.ran), false);
});

test("coordinate update remains restricted to main inspectors and validates coordinates", async () => {
  const h = harness();
  const response = await h.updateTerritoryCoords(new Request("https://voxygen.test/api/admin/territories/coords", { method: "POST", body: JSON.stringify({ territoryId: "city-1", x: 10, z: -20 }) }), { DB: h.DB });
  assert.equal(response.status, 200);
  assert.ok(h.calls.some(q => q.sql.includes("UPDATE territories SET coords") && q.ran));
  const denied = harness({ inspector: false });
  const deniedResponse = await denied.updateTerritoryCoords(new Request("https://voxygen.test/api/admin/territories/coords", { method: "POST", body: JSON.stringify({ territoryId: "city-1", x: 10, z: -20 }) }), { DB: denied.DB });
  assert.equal(deniedResponse.status, 403);
  assert.equal(denied.calls.some(q => q.ran), false);
});

test("additional territory information rejects government territories and preserves manager write", async () => {
  const h = harness();
  const response = await h.saveCityAdditionalInfo(new Request("https://voxygen.test/api/city/additional-info", { method: "POST", body: JSON.stringify({ territoryId: "city-1", additionalInfo: "Details" }) }), { DB: h.DB });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, additional_info: "Details" });
  const update = h.calls.find(q => q.sql.includes("UPDATE territories SET additional_info") && q.ran);
  assert.ok(update);
  assert.match(update.sql, /status='approved' AND COALESCE\(is_government,0\)<>1/);
  assert.match(update.sql, /u.status='verified'/);
  assert.deepEqual(update.values, ["Details", "city-1", 7]);
  const government = harness({ territory: { id: "city-1", is_government: 1, status: "approved" } });
  const rejected = await government.saveCityAdditionalInfo(new Request("https://voxygen.test/api/city/additional-info", { method: "POST", body: JSON.stringify({ territoryId: "city-1", additionalInfo: "Details" }) }), { DB: government.DB });
  assert.equal(rejected.status, 403);
  assert.equal(government.calls.some(q => q.sql.includes("UPDATE") && q.ran), false);
});


test("territory metadata writes fail closed if manager rights are revoked before the update", async () => {
  const rename = harness({ writeChanges: 0 });
  const renamed = await rename.renameTerritory(new Request("https://voxygen.test/api/admin/territories/rename", {
    method: "POST", body: JSON.stringify({ territoryId: "city-1", name: "New name" }),
  }), { DB: rename.DB });
  assert.equal(renamed.status, 403);
  assert.match(await renamed.text(), /Права управления изменились/);

  const info = harness({ writeChanges: 0 });
  const saved = await info.saveCityAdditionalInfo(new Request("https://voxygen.test/api/city/additional-info", {
    method: "POST", body: JSON.stringify({ territoryId: "city-1", additionalInfo: "Details" }),
  }), { DB: info.DB });
  assert.equal(saved.status, 403);
  assert.match(await saved.text(), /Права управления изменились/);
});
