import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const mainInspectorBanner = readFileSync(new URL("../src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx", import.meta.url), "utf8");
const cityProfile = readFileSync(new URL("../src/features/territory-management/CityManagementProfile.jsx", import.meta.url), "utf8");
const colorPicker = readFileSync(new URL("../src/features/customization/VisualColorPicker.jsx", import.meta.url), "utf8");
const feedback = readFileSync(new URL("../src/features/territory-details/TerritoryFeedbackPanel.jsx", import.meta.url), "utf8");
const events = readFileSync(new URL("../src/features/events/Events.jsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");

test("changing a territory banner colour preserves the selected pattern in both inspector and owner panels", () => {
  assert.doesNotMatch(mainInspectorBanner, /getRandomBannerGradientId/);
  assert.doesNotMatch(cityProfile, /getRandomBannerGradientId/);
  assert.match(mainInspectorBanner, /bannerGradient: appearance\.bannerGradient \|\| 'aurora'/);
  assert.match(cityProfile, /bannerGradient:previous\.bannerGradient/);
  assert.doesNotMatch(mainInspectorBanner, /Оформление территории/);
});

test("selected banner colour keeps a persistent mint outline independent of button state", () => {
  assert.match(colorPicker, /outline:selected\?'2px solid #6EE7B7':'none'/);
  assert.match(colorPicker, /outlineOffset:2/);
  assert.match(colorPicker, /border:selected\?'2px solid #6EE7B7'/);
});

test("banner saves refresh persisted territory data before notifying the parent", () => {
  assert.match(mainInspectorBanner, /try \{ await onChanged\?\.\(\); \} catch \{\}\s*await load\(\);/);
  assert.match(cityProfile, /await load\(\);\s*setNotice\('Баннер территории обновлён'\)/);
});

test("review card uses one consistent eight-pixel gap for header buttons, review text and edit field", () => {
  assert.match(feedback, /className="atlas-review-card" style=\{\{[\s\S]*?display:'flex',flexDirection:'column',gap:8/);
  assert.match(feedback, /alignItems: 'center', gap: 6, marginBottom: 0/);
  assert.match(feedback, /lineHeight: 1\.4, marginBottom: 0/);
  assert.match(feedback, /minWidth:0,marginBottom:0/);
});

test("event cover removal uses equal eight-pixel spacing above and below the remove button", () => {
  assert.match(events, /marginTop: 8\}\}\><img src=\{form\.imageData\} alt="Предпросмотр обложки"/);
  assert.match(events, /width:'100%',marginTop:8,border:'1px solid var\(--theme-color-status-danger-border\)'[\s\S]*?>Убрать обложку/);
  assert.match(events, /minHeight:47,marginTop: 8/);
  assert.match(events, /style=\{\{marginTop:8,marginBottom:0\}\}><img src=\{form\.imageData\} alt="Обложка"/);
  assert.match(events, /marginTop: 8\}\}><button onClick=\{save\}/);
});

test("add-territory modal tracks Telegram viewport changes and scrolls focused fields above the keyboard", () => {
  assert.match(app, /webApp\?\.onEvent\?\.\('viewportChanged', updateViewport\)/);
  assert.match(app, /webApp\?\.offEvent\?\.\('viewportChanged', updateViewport\)/);
  assert.match(app, /visualViewport\?\.addEventListener\('resize', updateViewport\)/);
  assert.match(app, /active\.scrollIntoView\?\.\(\{ block: 'nearest', behavior: 'smooth' \}\)/);
  assert.match(app, /scrollPaddingBottom:'var\(--theme-modal-content-padding\)'/);
  assert.match(app, /paddingBottom: 'var\(--theme-modal-content-padding\)'/);
});

test("default settings action remains visually enabled while duplicate reset attempts are ignored during saving", () => {
  assert.match(app, /function restoreDefaults\(\)\{\s*const current=settingsRef\.current;\s*if\(!current\|\|saving\)return;/);
  assert.match(app, /<Button onClick=\{restoreDefaults\} fullWidth style=\{\{marginTop:15\}\}>По умолчанию<\/Button>/);
  assert.doesNotMatch(app, /<Button onClick=\{restoreDefaults\} disabled=\{saving\}/);
});
