import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const hook = readFileSync(new URL('../src/features/profile/useTelegramProfile.js', import.meta.url), 'utf8');
const territoriesHook = readFileSync(new URL('../src/features/territories/useTerritories.js', import.meta.url), 'utf8');
const cityManagement = readFileSync(new URL('../src/features/territory-management/CityManagementProfile.jsx', import.meta.url), 'utf8');

test('Telegram profile loading and nickname claiming are owned by a dedicated hook', () => {
  assert.match(app, /import \{ useTelegramProfile \} from '\.\/features\/profile\/useTelegramProfile\.js'/);
  assert.match(app, /role, profile, profileLoadState, profileLoadError, refreshProfile, claimNickname,[\s\S]*?\} = useTelegramProfile\(/);
  assert.match(app, /onTelegramIdentityChanged: resetForTelegramIdentity/);
  assert.doesNotMatch(app, /async function claimNickname\(|const refreshProfile = async|profileRequestVersionRef|activeTelegramIdRef/);
  assert.match(hook, /export function useTelegramProfile\(/);
  assert.match(hook, /useEffect\(\(\) => \{/);
  assert.match(hook, /setInterval\(refreshProfile, 60000\)/);
  assert.doesNotMatch(app, /setInterval\(refreshProfile, 60000\)/);
  assert.doesNotMatch(app, /document\.addEventListener\('visibilitychange', onVisible\);[\s\S]{0,100}refreshProfile\(\)/);
});

test('profile refresh preserves authenticated POST, timeout, visibility refresh and request deduplication', () => {
  assert.match(hook, /\/api\/me/);
  assert.match(hook, /method: 'POST'/);
  assert.match(hook, /JSON\.stringify\(\{ initData \}\)/);
  assert.match(hook, /new AbortController\(\)/);
  assert.match(hook, /15000/);
  assert.match(hook, /profileRequestInitDataRef\.current === initData/);
  assert.match(hook, /profileAbortRef\.current\?\.abort\(\)/);
  assert.match(hook, /requestVersion !== profileRequestVersionRef\.current/);
  assert.match(hook, /addEventListener\('visibilitychange', onVisible\)/);
  assert.match(hook, /setInterval\(refreshProfile, 60000\)/);
});

test('profile role and status mapping remain distinct for members, inspectors and empty profiles', () => {
  assert.match(hook, /setRole\(data\.role \|\| 'user'\)/);
  assert.match(hook, /data\.role === 'inspector' \|\| data\.role === 'main_inspector'/);
  assert.match(hook, /setProfileLoadState\('verified'\)/);
  assert.match(hook, /setProfileLoadState\('needs_nickname'\)/);
  assert.match(hook, /nextProfile\.status === 'rejected' \|\| !nextProfile\.nickname/);
  assert.match(hook, /nickname: data\.profile\.status === 'rejected' \? '' : \(data\.profile\.mc_nickname \|\| ''\)/);
  assert.doesNotMatch(app, /Заявка отклонена — укажите другой ник/);
  assert.match(app, /profile\.nickname\|\|'Minecraft никнейм'/);
  assert.match(hook, /setProfileLoadState\('error'\)/);
  assert.match(hook, /profileLoadedOnceRef\.current/);
});

test('profile refresh reacts only to a confirmed Telegram identity change', () => {
  assert.match(hook, /responseUserId && activeTelegramIdRef\.current && responseUserId !== activeTelegramIdRef\.current/);
  assert.match(hook, /identityChangeCallbackRef\.current\?\.\(\)/);
  assert.match(territoriesHook, /setTerritories\(EMPTY_TERRITORIES\)/);
  assert.match(territoriesHook, /setTerritoriesHasLoaded\(false\)/);
  assert.match(territoriesHook, /setTerritoriesError\(null\)/);
});

test('nickname claim keeps its route, payload and user-facing outcomes', () => {
  assert.match(hook, /\/api\/profile\/claim/);
  assert.match(hook, /JSON\.stringify\(\{ nickname: nick, initData \}\)/);
  assert.match(hook, /Введите ник\./);
  assert.match(hook, /Откройте приложение через Telegram\./);
  assert.match(hook, /Не удалось отправить заявку\./);
  assert.match(hook, /setProfile\(prev => \(\{ \.\.\.prev, nickname: nick, status: data\.status \|\| 'pending' \}\)\)/);
});

const profileService = readFileSync(new URL('../bot/src/features/users/profile-service.js', import.meta.url), 'utf8');

test('profile skin resolution is scheduled in the background and does not block /api/me', () => {
  const getMeStart = profileService.indexOf('async function getMe(');
  const getMeEnd = profileService.indexOf('const [founderRows,managerRows,residentRows]', getMeStart);
  const getMe = profileService.slice(getMeStart, getMeEnd);
  assert.ok(getMeStart >= 0 && getMeEnd > getMeStart);
  assert.match(getMe, /const skinRefreshTask=syncGeyserSkinForUser\(/);
  assert.match(getMe, /ctx && typeof ctx\.waitUntil==='function'\) ctx\.waitUntil\(skinRefreshTask\)/);
  assert.doesNotMatch(getMe, /await syncGeyserSkinForUser\(/);
  assert.match(getMe, /ctx && typeof ctx\.waitUntil==='function'\) ctx\.waitUntil\(repairTask\)/);
});

test('unverified profile nickname request uses the full available width for its field and action', () => {
  const start = app.indexOf('function ProfileScreen(');
  const end = app.indexOf('function HomeScreen(', start);
  const profileScreen = app.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.match(profileScreen, /flexDirection:'column',gap:8,width:'100%',minWidth:0/);
  assert.match(profileScreen, /containerStyle=\{\{width:'100%',minWidth:0,boxSizing:'border-box',marginBottom:0,alignSelf:'stretch'\}\}/);
  assert.match(profileScreen, /width:'100%',minWidth:0,minHeight:44,alignSelf:'stretch',boxSizing:'border-box'/);
  assert.match(profileScreen, /Отправить на подтверждение/);
});

test('profile keeps the muted status label and original field hint while updating the large fallback title', () => {
  const start = app.indexOf('function ProfileScreen(');
  const end = app.indexOf('function HomeScreen(', start);
  const profileScreen = app.slice(start, end);
  assert.match(profileScreen, /<div style=\{\{fontSize:11\.5,color:'var\(--theme-color-text-muted\)'\}\}>Ник не указан<\/div>/);
  assert.match(profileScreen, /placeholder="Ваш ник в Minecraft"/);
  assert.doesNotMatch(profileScreen, /placeholder="Никнейм на MP"/);
});



test('profile Settings and Global Settings icon actions use 44x44 touch targets', () => {
  const start = app.indexOf('function ProfileScreen(');
  const end = app.indexOf('function HomeScreen(', start);
  const profileScreen = app.slice(start, end);
  assert.equal((profileScreen.match(/aria-label="(?:Настройки профиля|Глобальные настройки)"/g) || []).length, 2);
  assert.equal((profileScreen.match(/width:44,height:44,minWidth:44,minHeight:44,flexShrink:0/g) || []).length, 2);
});


test('profile accordions are opt-in and the previous flat profile layout remains the default path', () => {
  const start = app.indexOf('function ProfileScreen(');
  const end = app.indexOf('function HomeScreen(', start);
  const profileScreen = app.slice(start, end);
  assert.ok(profileScreen.includes('profileAccordionMode=false'));
  assert.ok(profileScreen.includes('{profileAccordionMode?<>'));
  assert.ok(profileScreen.includes(':<>'));
  assert.ok(profileScreen.includes('<ProfileInventory initData={initData} role={role} tgUser={tgUser}/>'));
  assert.ok(profileScreen.includes('userCitiesForTreasury.map'));
  assert.ok(profileScreen.includes('managerCities.map'));
  assert.ok(profileScreen.includes('residentCities.map'));
  assert.ok(app.includes('function ProfileDisclosure('));
  assert.ok(app.includes('const [expanded,setExpanded]=useState(false)'));
  assert.ok(app.includes('<div id={contentId} hidden={!expanded}'));
  assert.ok(!app.includes('hasOpened&&<div id={contentId}'));
  assert.ok(app.includes('aria-expanded={expanded}'));
  assert.ok(app.includes("divider?'1px solid var(--theme-color-border)':'none'"));
  assert.ok(app.includes('<ChevronDown'));
});

test('accordion profile hierarchy keeps city treasury after management and retains four nested city sections', () => {
  const start = app.indexOf('function ProfileScreen(');
  const end = app.indexOf('function HomeScreen(', start);
  const profileScreen = app.slice(start, end);
  const managementIndex = profileScreen.indexOf('title={<MinecraftText text={city.name}/>}');
  const treasuryIndex = profileScreen.indexOf('title={<>Казна:');
  assert.ok(profileScreen.includes('<ProfileDisclosure title="Покупки" variant="primary" divider={false}>'));
  assert.ok(profileScreen.includes('variant="primary" divider={false}>'));
  assert.ok(!profileScreen.includes('Управление городом:'));
  assert.ok(managementIndex >= 0 && treasuryIndex > managementIndex);
  assert.ok(profileScreen.includes('readOnly={!isManager} embedded'));
  for (const title of ['Основатели/мэры', 'Жители', 'Оформление территории', 'Набор']) {
    assert.ok(cityManagement.includes(`title="${title}">`), `missing city section: ${title}`);
  }
  assert.ok(cityManagement.includes('if(accordion&&Disclosure)return <Disclosure title={title} variant="secondary" divider={divider}>'));
  assert.ok(cityManagement.includes('title="Жители" divider={false}'));
  assert.ok(cityManagement.includes('title="Набор" divider={false}'));
  assert.ok(cityManagement.includes('CityProfileSection accordion={embedded} Disclosure={ProfileDisclosure}'));
  assert.ok(cityManagement.includes('Основателей/мэров пока нет.'));
  assert.ok(cityManagement.includes('RecruitmentManagement'));
});
