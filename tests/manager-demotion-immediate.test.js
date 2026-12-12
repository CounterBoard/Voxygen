import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [worker, administrationService] = await Promise.all([
  readFile(new URL("../bot/src/worker.js", import.meta.url), "utf8"),
  readFile(new URL("../bot/src/features/territories/administration-service.js", import.meta.url), "utf8"),
]);
const source = `${worker}\n${administrationService}`;
const panel = await readFile(new URL("../src/features/territory-management/CityManagementProfile.jsx", import.meta.url), "utf8");

test("demoting another manager remains immediate in a two-manager city", () => {
  const start = source.indexOf("async function demoteManager(");
  const end = source.indexOf("\nasync function updateTerritoryOwner", start);
  assert.ok(start >= 0 && end > start, "demoteManager handler exists");
  const handler = source.slice(start, end);
  assert.match(handler, /const isSelfDemotion=Number\(auth\.user\.id\)===targetId/);
  assert.match(handler, /const voterCount=Math\.max\(0,managers\.length-excludedVoters\)/);
  assert.match(handler, /if\(isSelfDemotion\|\|voterCount===0\)\{[\s\S]*?applyManagerChange\(env,\{territoryId,targetId,action:'demote',initiatorId:Number\(auth\.user\.id\)\}\)/);
  assert.match(handler, /return json\(\{ok:true,immediate:true\}\)/);
  assert.ok(handler.indexOf("if(isSelfDemotion||voterCount===0)") < handler.indexOf("await ensureManagerChangeTables(env)"), "immediate paths do not create a pending vote");
});

test("self-demotion is immediate for any council size but unavailable to the sole manager", () => {
  const start = source.indexOf("async function demoteManager(");
  const end = source.indexOf("\nasync function updateTerritoryOwner", start);
  const handler = source.slice(start, end);
  assert.match(handler, /if\(managers\.length<=1\)return/);
  assert.match(handler, /const isSelfDemotion=Number\(auth\.user\.id\)===targetId/);
  assert.match(handler, /if\(isSelfDemotion\|\|voterCount===0\)\{/);
  assert.ok(handler.indexOf("if(isSelfDemotion||voterCount===0)") < handler.indexOf("INSERT INTO manager_change_requests"));
});

test("larger manager groups retain the existing voting flow", () => {
  const start = source.indexOf("async function demoteManager(");
  const end = source.indexOf("\nasync function updateTerritoryOwner", start);
  const handler = source.slice(start, end);
  assert.match(handler, /INSERT INTO manager_change_requests/);
  assert.match(handler, /\.bind\(id,territoryId,targetId,Number\(auth\.user\.id\),'demote',required,voterCount,'pending'/);
  assert.match(handler, /manager_vote:yes:/);
  assert.match(handler, /return json\(\{ok:true,pending:true\}\)/);
});

test("the confirmed demotion UI distinguishes immediate completion from a pending vote", () => {
  assert.match(panel, /window\.confirm\('Понизить этого основателя\/мэра до жителя\?'\)/);
  assert.match(panel, /data=>data\.immediate\?'Основатель\/мэр понижен до жителя':'Голосование за понижение запущено'/);
});
