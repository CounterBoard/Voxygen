import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const panel = readFileSync(new URL("../src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx", import.meta.url), "utf8");
const service = readFileSync(new URL("../bot/src/features/customization/city-appearance-service.js", import.meta.url), "utf8");

test("main inspector government appearance uses the dedicated role-aware city read for banner and award inventory", () => {
  assert.match(panel, /\/api\/customization\/city\?territoryId=\$\{encodeURIComponent\(territory\.id\)\}/);
  assert.doesNotMatch(panel, /\/api\/customization\?scope=profile/);
  assert.match(panel, /voxygen:awards-changed/);
  assert.match(panel, /appearance\?\.territoryAwards/);
  assert.match(service, /const isMainInspector=role==='main_inspector'/);
  assert.match(service, /if\(isGovernment\?!isMainInspector/);
  assert.match(service, /territoryAwards/);
  assert.match(service, /bannerColor:city\?\.banner_color/);
});
