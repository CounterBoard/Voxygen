import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const screenshots = readFileSync(new URL('../src/features/territory-details/TerritoryScreenshotsPanel.jsx', import.meta.url), 'utf8');
const feedback = readFileSync(new URL('../src/features/territory-details/TerritoryFeedbackPanel.jsx', import.meta.url), 'utf8');
const customization = readFileSync(new URL('../src/features/customization/CustomizationScreen.jsx', import.meta.url), 'utf8');

test('shared switch exposes its visible label as the accessible name without changing its state contract', () => {
  const start = app.indexOf('function ToggleField(');
  const end = app.indexOf('function ProfileSettingsModal(', start);
  const toggle = app.slice(start, end);
  assert.match(toggle, /const labelId = useId\(\)/);
  assert.match(toggle, /<div id=\{labelId\} style=\{\{/);
  assert.match(toggle, /role="switch" aria-checked=\{Boolean\(checked\)\} aria-labelledby=\{labelId\}/);
  assert.match(toggle, /onClick=\{\(\)=>onChange\(!checked\)\}/);
});

test('screenshot open and delete actions have accessible names; delete hit area is at least 44px', () => {
  assert.match(app, /aria-label=\{\`Открыть скриншот: \$\{label\}\`\}/);
  assert.match(screenshots, /aria-label="Удалить скриншот"/);
  assert.match(screenshots, /width: 44, height: 44, minWidth: 44, minHeight: 44/);
  assert.match(screenshots, /<span aria-hidden="true" style=\{\{ width: 24, height: 24/);
});

test('reply field and send action are named and the send target meets the 44px minimum', () => {
  const start = feedback.indexOf('function ReplyBox(');
  const end = feedback.indexOf('\n}', start);
  const reply = feedback.slice(start, end);
  assert.match(reply, /aria-label="Ответить как основатель или мэр"/);
  assert.match(reply, /aria-label="Отправить ответ"/);
  assert.match(reply, /width: 44, height: 44, minWidth: 44, minHeight: 44/);
  assert.match(reply, /<span aria-hidden="true" style=\{\{ width: 32, height: 32/);
  assert.match(reply, /onSend\(val\.trim\(\)\)/);
});

test('visual creation and editing fields retain their existing controls and expose persistent accessible names', () => {
  for (const label of ['Название визуала', 'Теги визуала через запятую', 'Цена визуала']) {
    assert.ok(customization.includes('aria-label="' + label + '"'), 'missing accessible field name: ' + label);
  }
  assert.equal((customization.match(/aria-label="Название визуала"/g) || []).length, 2);
  assert.equal((customization.match(/aria-label="Теги визуала через запятую"/g) || []).length, 2);
  assert.equal((customization.match(/aria-label="Цена визуала"/g) || []).length, 2);
});

test('bottom navigation exposes a landmark and announces the current screen', () => {
  const start = app.indexOf('function BottomNav(');
  const end = app.indexOf('// Root', start);
  const nav = app.slice(start, end);
  assert.match(nav, /<nav aria-label="Основная навигация"/);
  assert.match(nav, /aria-current=\{active\?'page':undefined\}/);
  assert.match(nav, /onClick=\{\(\)=>onNavigate\(it\.key\)\}/);
});
