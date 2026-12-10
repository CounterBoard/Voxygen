import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const panel = readFileSync(new URL('../src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx', import.meta.url), 'utf8');

test('main inspector profile mounts the government territory editor only for the main inspector', () => {
  assert.match(app, /import \{ MainInspectorGovernmentAppearancePanel \} from '\.\/features\/territory-management\/MainInspectorGovernmentAppearancePanel\.jsx'/);
  assert.match(app, /isMainInspector&&<MainInspectorGovernmentAppearancePanel/);
  assert.match(panel, /\(territories \|\| \[\]\)\.filter\(territory => Number\(territory\?\.is_government \|\| 0\) === 1/);
});

test('government territory editor exposes only banner and awards under the requested heading', () => {
  assert.match(panel, /Оформление территории/);
  assert.match(panel, /Баннер/);
  assert.match(panel, /Награды/);
  assert.doesNotMatch(panel, /Метка/);
});

test('government banner color changes preserve the selected gradient template', () => {
  assert.ok(panel.includes("bannerGradient: appearance.bannerGradient || 'aurora'"));
  assert.ok(panel.includes("bannerGradient: next.bannerGradient"));
  assert.doesNotMatch(panel, /getRandomBannerGradientId/);
  assert.ok(panel.includes("selected={String(bannerColor) === value}"));
});

test('government award placement uses the protected territory award endpoint', () => {
  assert.match(panel, /\/api\/customization\/city\/award/);
  assert.match(panel, /territoryAwards/);
  assert.match(panel, /voxygen:awards-changed/);
});
