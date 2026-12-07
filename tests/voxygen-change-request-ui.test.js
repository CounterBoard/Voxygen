import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const governmentAppearance = readFileSync(new URL('../src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx', import.meta.url), 'utf8');

test('nickname confirmation input and action occupy the full available profile width', () => {
  assert.match(app, /flexDirection:'column',gap:8,width:'100%',minWidth:0/);
  assert.match(app, /containerStyle=\{\{width:'100%',marginBottom:0\}\}/);
  assert.match(app, /width:'100%',minHeight:44,boxSizing:'border-box'/);
  assert.match(app, /Отправить на подтверждение/);
});

test('add-territory modal keeps equal viewport insets and scrolls above the mobile keyboard', () => {
  const start = app.indexOf('function AddTerritoryModal(');
  const end = app.indexOf('// Interactive Vox map', start);
  const modal = app.slice(start, end);
  assert.match(modal, /padding: 12, boxSizing: 'border-box'/);
  assert.match(modal, /window\.visualViewport/);
  assert.match(modal, /visualViewport\?\.addEventListener\('resize'/);
  assert.match(modal, /height: viewport\.height/);
  assert.match(modal, /Math\.max\(120, viewport\.height - 24\)/);
  assert.match(modal, /overflowY: 'auto'/);
  assert.match(modal, /margin: 'auto'/);
});

test('main inspector profile exposes only banner and awards for government territories', () => {
  assert.match(app, /MainInspectorGovernmentAppearancePanel/);
  assert.doesNotMatch(governmentAppearance, /Оформление государственных территорий/);
  assert.doesNotMatch(governmentAppearance, /Оформление территории/);
  assert.match(governmentAppearance, /Баннер/);
  assert.match(governmentAppearance, /Награды/);
  assert.doesNotMatch(governmentAppearance, />Метка</);
  assert.match(governmentAppearance, /is_government/);
});
