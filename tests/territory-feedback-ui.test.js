import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const detail = readFileSync(new URL('../src/features/territory-details/TerritoryDetail.jsx', import.meta.url), 'utf8');
const panel = readFileSync(new URL('../src/features/territory-details/TerritoryFeedbackPanel.jsx', import.meta.url), 'utf8');

test('territory detail delegates rating and reviews to the dedicated feedback module', () => {
  assert.match(app, /import \{ TerritoryDetail \} from '\.\/features\/territory-details\/TerritoryDetail\.jsx'/);
  assert.match(detail, /import \{ TerritoryFeedbackPanel \} from '\.\/TerritoryFeedbackPanel\.jsx'/);
  assert.match(detail, /<TerritoryFeedbackPanel[\s\S]*?territory=\{t\}[\s\S]*?setTerritory=\{setT\}[\s\S]*?onFlash=\{flash\}/);
  assert.doesNotMatch(app, /function ReplyBox\(|function formatRatingCooldown\(|const CRITERIA =/);
  assert.match(panel, /export function TerritoryFeedbackPanel\(/);
});

test('feedback panel imports the shared API base after being extracted from App', () => {
  assert.ok(panel.includes("import { API_BASE } from '../../config/api.js'"));
  assert.ok(panel.includes("fetch(`${API_BASE}/api/ratings"));
});

test('ratings keep their criteria, retry-at handling, authenticated payload and cooldown', () => {
  assert.match(panel, /const CRITERIA = \[/);
  assert.match(panel, /\/api\/ratings/);
  assert.match(panel, /JSON\.stringify\(\{ initData, territoryId: t\.id, \.\.\.myRating \}\)/);
  assert.match(panel, /if \(d\?\.retryAt\)/);
  assert.match(panel, /setRatingNextAt\(Number\(d\.retryAt\)\)/);
  assert.match(panel, /Date\.now\(\) \+ 20 \* 60 \* 60 \* 1000/);
  assert.match(panel, /setInterval\(\(\) => setRatingNow\(Date\.now\(\)\), 1000\)/);
});

test('review creation retains its POST and refresh GET before updating territory state', () => {
  assert.match(panel, /\/api\/comments/);
  assert.match(panel, /method: 'POST'/);
  assert.match(panel, /territoryId: t\.id, text/);
  assert.match(panel, /\/api\/comments\?territoryId=\$\{encodeURIComponent\(t\.id\)\}/);
  assert.match(panel, /setTerritory\(v => \(\{ \.\.\.v, reviews: cd\.comments \|\| \[\] \}\)\)/);
});

test('review deletion is immediate while reply deletion still requires confirmation', () => {
  assert.match(panel, /\/api\/comments\/update/);
  assert.match(panel, /\/api\/comments\/delete/);
  assert.match(panel, /\/api\/comments\/reply/);
  assert.match(panel, /method: 'PATCH'/);
  assert.match(panel, /method: 'DELETE'/);
  assert.doesNotMatch(panel, /window\.confirm\('Удалить комментарий\?'\)/);
  assert.match(panel, /window\.confirm\('Удалить ответ\?'\)/);
});

test('role-specific review actions and reply input styling remain in the extracted panel', () => {
  assert.match(panel, /isMyComment \|\| isMainInspector/);
  assert.match(panel, /isOwner && !r\.reply/);
  assert.match(panel, /atlas-review-compose-field/);
  assert.match(panel, /marginBottom: 0/);
  assert.match(panel, /onFlash\?\.\(message\)/);
});

test('review and reply editing controls use full-width flexible fields and square confirmation actions', () => {
  assert.match(panel, /containerStyle=\{\{flex:'1 1 0%',width:'100%',maxWidth:'100%',minWidth:0,boxSizing:'border-box',marginBottom:0\}\}/);
  assert.match(panel, /width:44,height:44,minWidth:44,minHeight:44,maxWidth:44,maxHeight:44,aspectRatio:'1 \/ 1',flex:'0 0 44px'/);
  assert.equal((panel.match(/flexWrap:'nowrap'/g) || []).length, 2);
  assert.equal((panel.match(/containerStyle=\{\{flex:'1 1 0%'/g) || []).length, 2);
  assert.match(panel, /Подтвердить изменение отзыва/);
  assert.match(panel, /Подтвердить изменение ответа/);
  assert.match(panel, /import \{ Check, MessageCircle, Pencil, Save, Send, Trash2 \} from 'lucide-react'/);
  assert.equal((panel.match(/<Save size=\{18\} \/>/g) || []).length, 2);
  assert.ok(!panel.includes('>✓</button>'));
  assert.match(panel, /<Check size=\{14\} \/>/);
});

test('newly published reviews use the nickname returned by POST and refresh without browser cache', () => {
  assert.match(panel, /const createdComment = d\.comment/);
  assert.match(panel, /mc_nickname: String\(d\.comment\.mc_nickname \|\| d\.comment\.author_mc_nickname/);
  assert.match(panel, /cache: 'no-store'/);
  assert.match(panel, /if \(c\.ok && cd\?\.ok && Array\.isArray\(cd\.comments\)\)/);
});

test('reviews render the shared skin head at the same square size as edit and delete actions', () => {
  assert.match(panel, /AvatarHead, iconBtn/);
  assert.ok(panel.includes('<AvatarHead nickname={r.mc_nickname || r.author_mc_nickname} skinUrl={r.skin_url} size={28} borderRadius={8}/>'));
  assert.equal((panel.match(/width:28,height:28,minWidth:28,minHeight:28/g) || []).length, 2);
  assert.match(detail, /TelegramMinecraftText,AvatarHead,iconBtn/);
});

test('review skin avatar uses the same 8px corner radius as review action buttons', () => {
  assert.ok(app.includes("function AvatarHead({ nickname, skinUrl, size = 46, borderRadius = 'var(--theme-avatar-radius)' })"));
  assert.ok(app.includes('width: size, height: size, borderRadius,'));
  assert.ok(app.includes('style={{ borderRadius, border:'));
  assert.ok(panel.includes('size={28} borderRadius={8}'));
});

test('review authors are displayed by Minecraft nickname, never Telegram username', () => {
  assert.match(panel, /r\.mc_nickname \|\| r\.author_mc_nickname \|\| 'Пользователь'/);
  assert.doesNotMatch(panel, /r\.author \|\| r\.telegram_username/);
});

test('retained manager replies display their own author nickname snapshot', () => {
  assert.match(panel, /r\.reply_author_mc_nickname \|\| t\.owner/);
});

test("review text and edit field leave only the card bottom inset", () => {
  assert.match(panel, /padding: 'var\(--theme-space-3\)'/);
  assert.match(panel, /marginBottom: editingCommentId===r\.id \? 'var\(--theme-space-3\)' : 4/);
  assert.match(panel, /marginBottom:0,width:'100%',boxSizing:'border-box',alignItems:'stretch'/);
  assert.match(panel, /fontSize: 13, lineHeight: 1\.4, marginBottom: 0/);
});

test('editing a review reloads its current role and the reply publish action is solid purple with a white icon', () => {
  assert.match(panel, /const refreshed = await fetch/);
  assert.match(panel, /reviews: refreshedData\.comments \|\| \[\]/);
  assert.match(panel, /borderRadius: 10, background: 'var\(--theme-color-action-primary\)', color: 'var\(--theme-color-action-primary-contrast\)'/);
  assert.match(panel, /<Send size=\{13\} \/>/);
});

test('clicking the active review edit button cancels editing and restores the original review text', () => {
  assert.ok(panel.includes("if(editingCommentId===r.id){setEditingCommentId(null);setEditingCommentText(r.text||'')}else{setEditingCommentId(r.id);setEditingCommentText(r.text||'')}"));
});


test('review composer, reply and inline edit fields expose meaningful accessible names', () => {
  assert.match(panel, /aria-label="Ответ на отзыв"/);
  assert.match(panel, /aria-label="Отзыв о территории"/);
  assert.match(panel, /aria-label="Редактируемый отзыв"/);
  assert.match(panel, /aria-label="Редактируемый ответ"/);
});
