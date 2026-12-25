import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getD1Diagnostics, sqlIdentifier } from "../bot/src/features/diagnostics/d1-diagnostics.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

test("SQL identifiers are quoted and embedded quotes are escaped", () => {
  assert.equal(sqlIdentifier("territories"), '"territories"');
  assert.equal(sqlIdentifier('odd"name'), '"odd""name"');
});

test("main-inspector authorization runs before D1 access", async () => {
  let dbCalls = 0;
  const authError = json({ ok: false, code: "AUTHENTICATION_REQUIRED" }, 401);
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB: { prepare() { dbCalls += 1; throw new Error("D1 must not be reached"); } } },
    {
      requireMainInspector: async () => ({ error: authError }),
      json,
    },
  );

  assert.equal(response, authError);
  assert.equal(response.status, 401);
  assert.equal(dbCalls, 0);
});

test("missing D1 binding returns the existing unavailable response", async () => {
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    {},
    {
      requireMainInspector: async () => ({ user: { id: 1 } }),
      json,
    },
  );

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { ok: false, error: "Диагностика D1 недоступна" });
});

test("D1 diagnostics returns a read-only inventory and issues only SELECT/PRAGMA statements", async () => {
  const statements = [];
  const databaseTables = ["territories", "users"];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        async first() {
          return { row_count: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) {
            return { results: databaseTables.map(name => ({ name })) };
          }
          return { results: [] };
        },
      };
    },
  };

  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    {
      requireMainInspector: async () => ({ user: { id: 1 } }),
      json,
    },
  );
  const report = await response.json();

  assert.equal(response.status, 200);
  assert.equal(report.ok, true);
  assert.equal(report.readOnly, true);
  assert.deepEqual(report.tables, [
    { table: "territories", rows: 0 },
    { table: "users", rows: 0 },
  ]);
  assert.ok(statements.length >= 4);
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\b/i.test(sql.trimStart())), statements.join("\n"));
  assert.ok(!statements.some(sql => /\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|REPLACE)\b/i.test(sql)));
});

test("the diagnostics service stays read-only and never invokes schema bootstrap", () => {
  const source = readFileSync(
    new URL("../bot/src/features/diagnostics/d1-diagnostics.js", import.meta.url),
    "utf8",
  );
  assert.match(source, /deliberately avoids ensureWorldTables/);
  assert.doesNotMatch(source, /await ensureWorldTables\(|CREATE TABLE|INSERT INTO|UPDATE .* SET|DELETE FROM/);
});


test("D1 diagnostics reports safe app-setting metadata, event image volume and screenshot storage modes", async () => {
  const statements = [];
  const databaseTables = ["app_settings", "screenshots", "events"];
  const DB = {
    prepare(sql) {
      const statement = String(sql);
      statements.push(statement);
      return {
        async first() {
          if (statement.includes("SUM(LENGTH")) return { total_chars: 120000, max_chars: 104780 };
          return { row_count: 0 };
        },
        async all() {
          if (statement.includes("sqlite_master")) return { results: databaseTables.map(name => ({ name })) };
          if (statement.includes('PRAGMA table_info("app_settings")')) return { results: [{ name: "key" }, { name: "value" }] };
          if (statement.includes('PRAGMA table_info("screenshots")')) return { results: [{ name: "file_id" }, { name: "image_data" }] };
          if (statement.includes('PRAGMA table_info("events")')) return { results: [{ name: "image_data" }] };
          if (statement.includes("SELECT key, LENGTH(value)")) return { results: [
            { key: "world_map_legacy", value_characters: 104780, value_kind: "data_url" },
            { key: "GITHUB_TOKEN", value_characters: 40, value_kind: "text" },
          ] };
          if (statement.includes("storage_mode")) return { results: [
            { storage_mode: "legacy_image_data", rows: 1, image_characters: 155500 },
            { storage_mode: "telegram_file_id", rows: 4, image_characters: 0 },
          ] };
          return { results: [] };
        },
      };
    },
  };
  const response = await getD1Diagnostics(
    new Request("https://voxygen.test/api/admin/diagnostics/d1"),
    { DB },
    { requireMainInspector: async () => ({ user: { id: 1 } }), json },
  );
  const report = await response.json();

  assert.equal(report.readOnly, true);
  assert.deepEqual(report.appSettings, [
    { key: "world_map_legacy", valueCharacters: 104780, valueKind: "data_url" },
  ]);
  assert.deepEqual(report.screenshotStorage, [
    { storageMode: "legacy_image_data", rows: 1, imageCharacters: 155500 },
    { storageMode: "telegram_file_id", rows: 4, imageCharacters: 0 },
  ]);
  assert.ok(report.largeDataFields.some(item => item.table === "events" && item.column === "image_data"));
  assert.equal(report.databaseSize.available, false);
  assert.ok(report.summary.findings.some(item => item.code === "LARGE_TEXT_VALUE"));
  assert.ok(statements.every(sql => /^(SELECT|PRAGMA)\\b/i.test(sql.trimStart())), statements.join("\\n"));
  assert.ok(!statements.some(sql => /\\b(INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|REPLACE)\\b/i.test(sql)));
});
