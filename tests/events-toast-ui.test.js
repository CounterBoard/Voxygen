import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const events = readFileSync(new URL('../src/features/events/Events.jsx', import.meta.url), 'utf8');

test('event-screen notifications restart their lifetime for repeated identical messages', () => {
  const screenStart = events.indexOf('export function EventsScreen(');
  const createStart = events.indexOf('function ProfileEventCreateForm(', screenStart);
  const screen = events.slice(screenStart, createStart);
  assert.match(screen, /noticeRevision,setNoticeRevision\]=useState\(0\)/);
  assert.match(screen, /const showNotice=\(message\)=>\{setNotice\(message\);setNoticeRevision\(value=>value\+1\)\}/);
  assert.match(screen, /<FixedToast revision=\{noticeRevision\} message=\{notice\}/);
  assert.doesNotMatch(screen, /<FixedToast key=\{/);
});

test('repeating reminder and event feedback goes through the revision-aware notice helper', () => {
  assert.match(events, /showNotice\('Напоминание сохранено'\)/);
  assert.match(events, /showNotice\('Это время напоминания уже прошло'\)/);
  assert.match(events, /showNotice\('Напоминание удалено'\)/);
  assert.match(events, /showNotice\('Ивент обновлён'\)/);
  assert.match(events, /showNotice\('Ивент удалён'\)/);
});

test('event create, inline edit and management date-limit toasts all use event revisions', () => {
  assert.equal((events.match(/dateLimitToastRevision,setDateLimitToastRevision/g) || []).length, 3);
  assert.equal((events.match(/<FixedToast revision=\{dateLimitToastRevision\}/g) || []).length, 3);
  assert.equal((events.match(/setDateLimitToast\(value=>value\+1\);setDateLimitToastRevision\(value=>value\+1\)/g) || []).length, 6);
  assert.doesNotMatch(events, /<FixedToast key=\{/);
});

test('event creation keys are scoped to the current account incarnation and sent to the server', () => {
  const screenStart = events.indexOf('export function EventsScreen(');
  const createStart = events.indexOf('function ProfileEventCreateForm(', screenStart);
  const screen = events.slice(screenStart, createStart);
  const formEnd = events.indexOf('function EventInlineEditor(', createStart);
  const form = events.slice(createStart, formEnd);
  assert.match(screen, /accountGeneration = null/);
  assert.match(screen, /accountGeneration=\{accountGeneration\}/);
  assert.match(form, /requestAccountGeneration/);
  assert.match(form, /event:\$\{generation\}:/);
  assert.match(form, /String\(form\.requestAccountGeneration\)!==accountGenerationValue/);
  assert.match(form, /accountGeneration:accountGenerationValue/);
});

test('event creation success can repeat with the same text and still restarts its toast', () => {
  const start = events.indexOf('function ProfileEventCreateForm(');
  const end = events.indexOf('function EventInlineEditor(', start);
  const form = events.slice(start, end);
  assert.match(form, /noticeRevision,setNoticeRevision\]=useState\(0\)/);
  assert.match(form, /setNotice\(data\?\.replayed\?'Ивент уже был создан ранее\. Повтор не создал копию\.':'Ивент создан'\);setNoticeRevision\(value=>value\+1\)/);
  assert.match(form, /<FixedToast revision=\{noticeRevision\} message=\{notice\}/);
});


test('successful event publication collapses the create-event section', () => {
  assert.match(events, /onPublished=\{async\(\)=>\{setCreateExpanded\(false\);await load\(\);\}\}/);
});

test('remove-cover actions use the full-width danger-button treatment in create and edit forms', () => {
  assert.equal((events.match(/event-remove-cover-button/g) || []).length, 3);
  assert.match(events, /event-remove-cover-button[^>]*>Убрать обложку/);
});

 
test("create-event cover removal spacing matches the 8px cover-control rhythm", () => {
  const start = events.indexOf("function ProfileEventCreateForm(");
  const end = events.indexOf("function EventInlineEditor(", start);
  const form = events.slice(start, end);
  assert.match(form, /event-remove-cover-button" style=\{\{width:'100%',marginTop:8/);
  assert.match(form, /event-publish-button" style=\{\{width:'100%',[^}]*marginTop: 8/);
});

test("both event edit interfaces use the same 8px cover-removal spacing as event creation", () => {
  const inlineStart = events.indexOf("function EventInlineEditor(");
  const managementStart = events.indexOf("function EventManagementPanel(", inlineStart);
  const placeStyleStart = events.indexOf("function eventManagePlaceStyle(", managementStart);
  const inlineEditor = events.slice(inlineStart, managementStart);
  const managementEditor = events.slice(managementStart, placeStyleStart);
  for (const source of [inlineEditor, managementEditor]) {
    assert.ok(source.includes("className=\"press event-remove-cover-button\" style={{width:'100%',marginTop:8"));
    assert.ok(source.includes("<div style={{display:'flex',gap: 8,marginTop: 8}}><button onClick={save}"));
  }
});

test("collapsing an expanded event clears its edit mode before it can be reopened", () => {
  assert.ok(events.includes("onClick={()=>{setEditingEventId(null);setExpandedEventId(open?null:event.id);}}"));
});

test('event form labels are explicitly associated with their native controls', () => {
  for (const id of [
    'event-create-title', 'event-create-coords', 'event-create-description',
    'event-inline-title', 'event-inline-coords', 'event-inline-description',
    'event-management-title', 'event-management-coords', 'event-management-description',
  ]) {
    assert.match(events, new RegExp(`htmlFor=["']${id}["']`));
    assert.match(events, new RegExp(`id=["']${id}["']`));
  }
  assert.match(events, /aria-label="Количество для напоминания"/);
});


test('event operation toasts use explicit success or warning types when the outcome is known', () => {
  assert.match(events, /type=\{notice==='Это время напоминания уже прошло'\?'warning':'success'\}/);
  assert.match(events, /<FixedToast revision=\{noticeRevision\} message=\{notice\} type="success"\/>/);
});
