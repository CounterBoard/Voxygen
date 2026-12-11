import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [worker, administrationService] = await Promise.all([
  readFile(new URL("../bot/src/worker.js", import.meta.url), "utf8"),
  readFile(new URL("../bot/src/features/territories/administration-service.js", import.meta.url), "utf8"),
]);
const source = `${worker}\n${administrationService}`;
const panel = await readFile(new URL("../src/features/territory-management/CityManagementProfile.jsx", import.meta.url), "utf8");

test("a two-manager demotion is blocked when no independent manager can vote", () => {
  const start = source.indexOf("async function demoteManager(");
  const end = source.indexOf("\nasync function updateTerritoryOwner", start);
  assert.ok(start >= 0 && end > start, "demoteManager handler exists");
  const handler = source.slice(start, end);
  assert.match(handler, /const voterCount=Math\.max\(0,managers\.length-excludedVoters\)/);
  assert.match(handler, /if\(voterCount===0\)return json\(\{ok:false,error:'Недостаточно участников для голосования \(кандидат и инициатор не голосуют\)'\},400\)/);
  assert.doesNotMatch(handler, /applyManagerChange\(env,\{territoryId,targetId,action:'demote'/);
  assert.ok(handler.indexOf("if(voterCount===0)") < handler.indexOf("await ensureManagerChangeTables(env)"), "an impossible vote is rejected before creating a request");
});

test("larger manager groups retain the existing vote flow", () => {
  const start = source.indexOf("async function demoteManager(");
  const end = source.indexOf("\nasync function updateTerritoryOwner", start);
  const handler = source.slice(start, end);
  assert.match(handler, /INSERT INTO manager_change_requests/);
  assert.match(handler, /\.bind\(id,territoryId,targetId,Number\(auth\.user\.id\),'demote',required,voterCount,'pending'/);
  assert.match(handler, /manager_vote:yes:/);
  assert.match(handler, /return json\(\{ok:true,pending:true\}\)/);
});

test("ordinary manager demotion UI only reports that voting has started", () => {
  assert.match(panel, /window\.confirm\('Понизить этого основателя\/мэра до жителя\?'\)/);
  assert.match(panel, /else await post\('\/api\/city\/demote-manager',[\s\S]*?'Голосование за понижение запущено'\)/);
  assert.doesNotMatch(panel, /data=>data\.immediate/);
});
