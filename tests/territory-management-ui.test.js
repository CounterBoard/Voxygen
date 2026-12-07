import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const panel = readFileSync(new URL('../src/features/territory-management/CityManagementProfile.jsx', import.meta.url), 'utf8');
const governmentAppearance = readFileSync(new URL('../src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx', import.meta.url), 'utf8');
const feedback = readFileSync(new URL('../src/features/territory-details/TerritoryFeedbackPanel.jsx', import.meta.url), 'utf8');
const events = readFileSync(new URL('../src/features/events/Events.jsx', import.meta.url), 'utf8');
const membershipService = readFileSync(new URL('../bot/src/features/territories/membership-service.js', import.meta.url), 'utf8');
const administrationService = readFileSync(new URL('../bot/src/features/territories/administration-service.js', import.meta.url), 'utf8');
const router = readFileSync(new URL('../bot/src/http/router.js', import.meta.url), 'utf8');

test('territory management module retains the editable and resident read-only root mounts', () => {
  assert.match(app, /import \{ CityManagementProfile \} from '\.\/features\/territory-management\/CityManagementProfile\.jsx'/);
  assert.match(app, /managerCities\.map\(city=><CityManagementProfile[\s\S]*?onChanged=\{onTerritoriesChanged\} ui=\{\{apiErrorMessage,safeCaughtError,SurfaceCard,MinecraftText,TelegramMinecraftText,TextAreaField,Field,AvatarHead,InventoryGrid,TerritoryAwardIcon,FixedToast,iconBtn\}\}\/?>\)/);
  assert.match(app, /residentCities\.map\(city=><CityManagementProfile[\s\S]*?readOnly onChanged=\{onTerritoriesChanged\} ui=\{\{apiErrorMessage,safeCaughtError,SurfaceCard,MinecraftText,TelegramMinecraftText,TextAreaField,Field,AvatarHead,InventoryGrid,TerritoryAwardIcon,FixedToast,iconBtn\}\}\/?>\)/);
  assert.doesNotMatch(app, /function CityManagementProfile\(|function RecruitmentManagement\(/);
  assert.match(panel, /export function CityManagementProfile\(/);
  assert.match(panel, /function RecruitmentManagement\(/);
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


test('two-manager demotion reports immediate role change while larger groups report a vote', () => {
  assert.match(panel, /function demoteManager\(id\)\{if\(window\.confirm\([\s\S]*?data=>data\.immediate\?'Основатель\/мэр понижен до жителя':'Голосование за понижение запущено'/);
  const postHelper = panel.slice(panel.indexOf('async function post('), panel.indexOf('async function changeBannerColor'));
  assert.match(postHelper, /typeof success==='function'\?success\(d\):success/);
});

test('main inspector can directly manage residents and managers from the territory editor', () => {
  assert.match(app, /function MainInspectorManagersModal\(/);
  assert.match(app, /\/api\/city\/management\?territoryId=/);
  assert.match(app, /\/api\/admin\/territories\/resident/);
  assert.match(app, /perform\('add'\)/);
  assert.match(app, /perform\('promote',member\.telegram_id\)/);
  assert.match(app, /perform\('demote',manager\.telegram_id\)/);
  assert.match(app, /perform\('remove'/);
  assert.match(app, /Редактировать<\/button>/);
  assert.match(membershipService, /const isMainInspector=role==='main_inspector'/);
  assert.match(administrationService, /async function manageTerritoryResident\(/);
  assert.match(administrationService, /lower\(trim\(COALESCE\(mc_nickname/);
  assert.match(administrationService, /lower\(replace\(COALESCE\(telegram_username/);
  assert.match(router, /\/api\/admin\/territories\/resident/);
});

test('government territory appearance refreshes issued awards and preserves pattern on repeated color selection', () => {
  assert.doesNotMatch(governmentAppearance, /Оформление государственных территорий/);
  assert.match(governmentAppearance, /voxygen:awards-changed/);
  assert.match(governmentAppearance, /\\/api\\/customization\\/city\\?territoryId=\\$\\{encodeURIComponent\\(territory\\.id\\)\\}/);
  assert.doesNotMatch(governmentAppearance, /\\/api\\/customization\\?scope=profile/);
  assert.doesNotMatch(governmentAppearance, /getRandomBannerGradientId|previousGradient|nextGradient ===/);
  assert.match(governmentAppearance, /bannerGradient: appearance\.bannerGradient \|\| 'aurora'/);
  assert.match(governmentAppearance, /await onChanged\?\.\(\)/);
  assert.match(governmentAppearance, /await load\(\);\s*setNotice\('Баннер обновлён'\)/);
  assert.match(governmentAppearance, /selected=\{String\(bannerColor\) === value\}/);
});

test('review text and edit field keep the same lower spacing as the action row upper spacing', () => {
  assert.match(feedback, /display:'flex',flexDirection:'column',gap:8/);
  assert.match(feedback, /gap: 6, marginBottom: 0 }}>[\s\S]*?<MinecraftText text=\{r\.mc_nickname/);
  assert.match(feedback, /editingCommentText[\s\S]*?marginBottom:0/);
});

test('event cover removal is a full-width button with balanced vertical spacing', () => {
  assert.match(events, /marginTop:8,marginBottom:0/);
  assert.match(events, /minHeight:44,marginTop:8,border:'1px solid var\(--theme-color-status-danger-border\)/);
  assert.match(events, /minHeight:47,marginTop: 8/);
});

test('add-territory modal follows the visible viewport when the mobile keyboard opens', () => {
  assert.match(app, /window\.visualViewport/);
  assert.match(app, /visualViewport\?\.addEventListener\('resize'/);
  assert.match(app, /webApp\?\.onEvent\?\.\('viewportChanged'/);
  assert.match(app, /active\.scrollIntoView\?\.\(\{ block: 'nearest'/);
  assert.match(app, /height: viewport\.height/);
  assert.match(app, /Math\.max\(120, viewport\.height - 24\)/);
});

test('settings default action keeps its appearance while autosave is in progress', () => {
  assert.match(app, /<Button onClick=\{restoreDefaults\} fullWidth style=\{\{marginTop:15\}\}>По умолчанию<\/Button>/);
  assert.match(app, /if\(!current\|\|saving\)return/);
  assert.doesNotMatch(app, /disabled=\{saving\} fullWidth style=\{\{marginTop:15\}\}>По умолчанию/);
  assert.doesNotMatch(app, /Изменения сохраняются автоматически/);
  assert.doesNotMatch(app, /Сохранение изменений…/);
});
