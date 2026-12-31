import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const panel = readFileSync(new URL('../src/features/territory-management/CityManagementProfile.jsx', import.meta.url), 'utf8');
const administration = readFileSync(new URL('../bot/src/features/territories/administration-service.js', import.meta.url), 'utf8');

test('territory management module retains the editable and resident read-only root mounts', () => {
  assert.match(app, /import \{ CityManagementProfile \} from '\.\/features\/territory-management\/CityManagementProfile\.jsx'/);
  assert.match(app, /managerCities\.map\(city=><CityManagementProfile[\s\S]*?onChanged=\{onTerritoriesChanged\} ui=\{\{apiErrorMessage,safeCaughtError,SurfaceCard,MinecraftText,TelegramMinecraftText,TextAreaField,Field,AvatarHead,InventoryGrid,TerritoryAwardIcon,FixedToast,iconBtn\}\}\/?>\)/);
  assert.match(app, /residentCities\.map\(city=><CityManagementProfile[\s\S]*?readOnly onChanged=\{onTerritoriesChanged\} ui=\{\{apiErrorMessage,safeCaughtError,SurfaceCard,MinecraftText,TelegramMinecraftText,TextAreaField,Field,AvatarHead,InventoryGrid,TerritoryAwardIcon,FixedToast,iconBtn\}\}\/?>\)/);
  assert.doesNotMatch(app, /function CityManagementProfile\(|function RecruitmentManagement\(/);
  assert.match(panel, /export function CityManagementProfile\(/);
  assert.match(panel, /function RecruitmentManagement\(/);
  assert.match(app, /<button type="button" onClick=\{onAdd\} aria-label="Добавить жителя" title="Добавить жителя"/);
  assert.match(app, /<UserPlus size=\{15\} aria-hidden="true"\/>/);
  assert.match(panel, /<button type="button" onClick=\{rename\} aria-label="Переименовать территорию" title="Переименовать территорию"/);
  assert.match(panel, /<Pencil size=\{15\} aria-hidden="true"\/>/);
});

test('management and inventory initial loads retain authenticated GET contracts', () => {
  assert.match(panel, /\/api\/city\/management\?territoryId=\$\{encodeURIComponent\(territory\.id\)\}/);
  assert.match(panel, /\/api\/customization\?scope=profile&territoryId=\$\{encodeURIComponent\(territory\.id\)\}/);
  assert.match(panel, /'X-Telegram-Init-Data':initData/);
  assert.match(panel, /cache:'no-store'/);
  assert.match(panel, /Promise\.all\(\[fetch/);
});

test('banner preview retains optimistic update and rollback with the same payload pair', () => {
  const start = panel.indexOf('async function changeBannerColor(value)');
  const end = panel.indexOf('async function rename()', start);
  const handler = panel.slice(start, end);
  const optimistic = handler.indexOf('updateInventory(current=>current?{...current,...next}:current)');
  const request = handler.indexOf('/api/customization/city');
  const rollback = handler.indexOf('updateInventory(current=>current?{...current,...previous}:current)');
  assert.ok(optimistic >= 0 && request > optimistic);
  assert.ok(rollback > request);
  assert.match(handler, /bannerColor:next\.bannerColor,bannerGradient:next\.bannerGradient/);
});

test('marker equipment, award slots and conflict feedback keep their API contracts', () => {
  assert.match(panel, /markerItemId:nextId/);
  assert.match(panel, /\/api\/customization\/city\/award/);
  assert.match(panel, /awardId:currentAward\.id/);
  assert.match(panel, /lastError\.status===409/);
  assert.match(panel, /Максимум 4 награды на странице территории/);
  assert.match(panel, /updateInventory\(value=>value\?\{\.\.\.value,equippedMarkerItemId:nextId\}:value\)/);
});

test('generic management mutations and recruitment updates retain their endpoint payloads', () => {
  for (const route of [
    '/api/admin/territories/rename',
    '/api/city/additional-info',
    '/api/city/invite',
    '/api/city/remove-resident',
    '/api/city/promote-resident',
    '/api/city/demote-manager',
    '/api/city/invite/cancel',
    '/api/request-inspector-rating',
    '/api/recruitment/contact',
    '/api/recruitment',
  ]) assert.ok(panel.includes(route), `Missing management route ${route}`);
  assert.match(panel, /JSON\.stringify\(\{initData,\.\.\.body\}\)/);
  assert.match(panel, /recruitmentUsername:territory\.recruitment_username\|\|territory\.recruitment_contact_username\|\|''/);
});

test('inspector profiles still render read-only territory cards for resident cities', () => {
  assert.ok(app.includes('{residentCities.map(city=><CityManagementProfile'));
  assert.ok(!app.includes('{!isInspector&&residentCities.map'));
  assert.ok(app.includes('residentCities.map(city=><CityManagementProfile') && app.includes('readOnly onChanged={onTerritoriesChanged}'));
});

test('resident leave stays confirmed, authenticated and available in read-only mode', () => {
  assert.match(panel, /if\(!readOnly\|\|leaveBusy\|\|!window\.confirm/);
  assert.match(panel, /\/api\/city\/leave/);
  assert.match(panel, /territoryId:String\(territory\.id\)/);
  assert.match(panel, /await onChanged\?\.\(\)/);
});

test('recruitment editor preserves read-only text and publish/hide controls', () => {
  const start = panel.indexOf('function RecruitmentManagement(');
  const end = panel.indexOf('export function CityManagementProfile(', start);
  const recruitment = panel.slice(start, end);
  assert.match(recruitment, /readOnly\?/);
  assert.match(recruitment, /Дополнительный текст объявления/);
  assert.match(recruitment, /save\(true\)/);
  assert.match(recruitment, /save\(false\)/);
  assert.match(recruitment, /Объявление опубликовано/);
  assert.match(recruitment, /Объявление скрыто/);
});


test('marker equipment applies immediately and serializes background saves without dropping clicks', () => {
  const start = panel.indexOf('function equip(itemId)');
  const end = panel.indexOf('function toggleAwardPlacement(award)', start);
  const handler = panel.slice(start, end);
  const optimistic = handler.indexOf('updateInventory(value=>value?{...value,equippedMarkerItemId:nextId}:value)');
  const request = handler.indexOf('await fetch(');
  assert.ok(optimistic >= 0 && request > optimistic, 'marker selection changes before the API request');
  assert.match(handler, /markerMutationQueueRef\.current=markerMutationQueueRef\.current\.then\(save,save\)/);
  assert.match(handler, /markerPendingCountRef\.current\+=1/);
  assert.match(handler, /if\(markerPendingCountRef\.current===0\)/);
  assert.doesNotMatch(panel, /awardBusyId|setAwardBusyId/);
});

test('award slots and notifications update optimistically; rapid taps are serialized instead of ignored', () => {
  const start = panel.indexOf('function toggleAwardPlacement(award)');
  const end = panel.indexOf('if(!territory)return null;', start);
  const handler = panel.slice(start, end);
  const optimistic = handler.indexOf('updateInventory(value=>{');
  const notification = handler.indexOf("setNotice(nextNotice)");
  const request = handler.indexOf('await fetch(');
  assert.ok(optimistic >= 0 && notification > optimistic && request > notification);
  assert.match(handler, /awardMutationQueueRef\.current=awardMutationQueueRef\.current\.then\(save,save\)/);
  assert.match(handler, /awardPendingCountRef\.current\+=1/);
  assert.match(handler, /if\(equipped\.length>=4\)/);
  assert.match(handler, /slot_index:Number\(item\.slot_index\)-1/);
  assert.match(handler, /setAwardLimitToast\(value=>value\+1\)/);
  assert.doesNotMatch(handler, /if\(readOnly\|\|!award\?\.id\|\|awardBusyId\)/);
  assert.match(panel, /<FixedToast revision=\{awardLimitToast\}/);
  assert.match(panel, /<FixedToast revision=\{noticeRevision\}/);
});


test('other-manager demotion keeps the two-manager immediate path and larger-group vote', () => {
  assert.match(panel, /function demoteManager\(id\)\{if\(window\.confirm\([\s\S]*?data=>data\.immediate\?'Основатель\/мэр понижен до жителя':'Голосование за понижение запущено'/);
  const postHelper = panel.slice(panel.indexOf('async function post('), panel.indexOf('async function changeBannerColor'));
  assert.match(postHelper, /typeof success==='function'\?success\(d\):success/);
});

test('promotion feedback distinguishes an immediate promotion from a pending vote', () => {
  assert.match(panel, /function promoteResident\(id\)[\s\S]*?data=>data\.immediate\?'Пользователь повышен до основателя\/мэра':'Голосование за повышение запущено'/);
  assert.doesNotMatch(panel, /Запрос на повышение отправлен/);
});

test('ordinary managers cannot see a demotion button when they are the sole manager, while main inspector can', () => {
  assert.match(panel, /\{\(mainInspectorMode\|\|managers\.length>1\)&&<button type="button" onClick=\{\(\)=>demoteManager\(manager\.telegram_id\)\}/);
});

test('self-demotion is reported as an immediate change, independently of other-manager voting', () => {
  assert.match(panel, /function demoteManager\(id\)[\s\S]*?data=>data\.immediate\?'Основатель\/мэр понижен до жителя':'Голосование за понижение запущено'/);
});

test('self-demotion bypasses manager voting but still requires another manager to remain', () => {
  const start = administration.indexOf('async function demoteManager(request, env)');
  const end = administration.indexOf('async function updateTerritoryOwner(request, env)', start);
  const handler = administration.slice(start, end);
  assert.match(handler, /if\(managers\.length<=1\)return/);
  assert.match(handler, /const isSelfDemotion=Number\(auth\.user\.id\)===targetId/);
  assert.match(handler, /if\(isSelfDemotion\|\|voterCount===0\)\{/);
  assert.ok(handler.indexOf('if(isSelfDemotion||voterCount===0)') < handler.indexOf('INSERT INTO manager_change_requests'));
});

test('main inspector city editor reuses the territory roster UI with direct, no-confirmation actions', () => {
  assert.match(app, /Редактировать/);
  assert.match(app, /CityManagementProfile territory=\{managerModalCity\} initData=\{initData\} mainInspectorMode/);
  assert.match(panel, /mainInspectorMode=false/);
  assert.match(panel, /\/api\/admin\/territories\/management\?territoryId=/);
  assert.match(panel, /\/api\/admin\/territories\/roster/);
  assert.match(panel, /placeholder="Minecraft-ник, @username или Telegram ID"/);
  assert.match(panel, /postRoster\('add_resident'/);
  assert.match(panel, /postRoster\('promote'/);
  assert.match(panel, /postRoster\('demote'/);
  assert.match(panel, /postRoster\('remove'/);
  assert.match(panel, /Повысить/);
  assert.match(panel, /Понизить/);
});


test('add-territory modal tracks the keyboard-visible viewport and preserves 15px gutters', () => {
  const start = app.indexOf('function AddTerritoryModal(');
  const end = app.indexOf('// Interactive Vox map', start);
  const modal = app.slice(start, end);
  assert.match(modal, /window\.visualViewport/);
  assert.match(modal, /addEventListener\('resize', updateVisibleViewport\)/);
  assert.match(modal, /addEventListener\('scroll', updateVisibleViewport\)/);
  assert.match(modal, /removeEventListener\('resize', updateVisibleViewport\)/);
  assert.match(modal, /top: visibleViewport\.offsetTop, left: 0, right: 0, height: visibleViewport\.height/);
  assert.match(modal, /padding: 15, boxSizing: 'border-box'/);
  assert.match(modal, /maxHeight: Math\.max\(0, visibleViewport\.height - 30\), overflowY: 'auto'/);
});


test('territory management text inputs expose accessible names without changing their visible layout', () => {
  assert.match(panel, /aria-label="Текст объявления о наборе"/);
  assert.match(panel, /aria-label="Идентификатор жителя"/);
  assert.match(panel, /aria-label="Название территории"/);
  assert.match(panel, /aria-label="Дополнительная информация о территории"/);
  assert.match(panel, /aria-label="Ник Minecraft жителя"/);
});


test('successful recruitment publication and hide feedback explicitly use the success toast type', () => {
  const start = panel.indexOf('function RecruitmentManagement(');
  const end = panel.indexOf('export function CityManagementProfile(', start);
  const recruitment = panel.slice(start, end);
  assert.match(recruitment, /<FixedToast revision=\{noticeRevision\} message=\{notice\} type="success"\/>/);
});
