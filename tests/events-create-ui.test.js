import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const events = readFileSync(new URL('../src/features/events/Events.jsx', import.meta.url), 'utf8');

test('event cover removal is a full-width danger action in both create and edit forms', () => {
  const buttons = events.match(/Убрать обложку/g) || [];
  assert.equal(buttons.length, 2);
  assert.match(events, /width:'100%',marginTop:6,border:'1px solid var\(--theme-color-status-danger-border\)',borderRadius:10,padding:'8px 12px',minHeight:44,background:'var\(--theme-color-status-danger-soft\)'/);
});

test('successful event creation collapses the create-event section and refreshes the event list', () => {
  assert.match(events, /onPublished=\{async\(\)=>\{setCreateExpanded\(false\);await load\(\);\}\}/);
  assert.match(events, /setCreateExpanded\(value=>!value\)/);
});
