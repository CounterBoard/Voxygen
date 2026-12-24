import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const appShell = app.slice(app.indexOf('export default function CityRatingApp()'));
const hook = readFileSync(new URL('../src/features/settings/useUserSettings.js', import.meta.url), 'utf8');
const doc = readFileSync(new URL('../docs/features/USER_SETTINGS.md', import.meta.url), 'utf8');

test('the root app delegates user settings state and retrieval to the settings hook', () => {
  assert.ok(app.includes("import { useUserSettings } from './features/settings/useUserSettings.js';"));
  assert.ok(app.includes('} = useUserSettings({'));
  assert.doesNotMatch(appShell, /\/api\/user-settings/);
  assert.doesNotMatch(appShell, /settingsRequestVersion|settingsController|timezoneRetryToken|mapZoomPreferenceRef/);
  assert.doesNotMatch(app, /const \[timezoneOffset,setTimezoneOffset\]/);
  assert.doesNotMatch(app, /const \[activeTheme,setActiveTheme\]/);
});

test('the user settings request keeps Telegram authentication, no-store cache and timeout protection', () => {
  assert.ok(hook.includes('${API_BASE}/api/user-settings'));
  assert.ok(hook.includes("'X-Telegram-Init-Data': initData"));
  assert.ok(hook.includes("cache: 'no-store'"));
  assert.ok(hook.includes('signal: controller.signal'));
  assert.ok(hook.includes('new AbortController()'));
  assert.ok(hook.includes('window.setTimeout(() => controller.abort(), 15000)'));
});

test('request cancellation and version checks prevent stale settings responses from updating state', () => {
  assert.ok(hook.includes('let settingsRequestVersion = 0'));
  assert.ok(hook.includes('settingsRequestVersion += 1'));
  assert.ok(hook.includes('settingsController?.abort()'));
  assert.ok(hook.includes('requestVersion !== settingsRequestVersion'));
  assert.ok(hook.includes('cancelled || requestVersion !== settingsRequestVersion'));
  assert.ok(hook.includes('if (settingsController === controller) settingsController = null'));
});

test('settings refresh keeps visibility, 15-second polling and global zoom expiry handling', () => {
  assert.ok(hook.includes("if (cancelled || document.visibilityState === 'hidden') return"));
  assert.ok(hook.includes("document.addEventListener('visibilitychange', onVisible)"));
  assert.ok(hook.includes("if (document.visibilityState === 'visible') loadSettings()"));
  assert.ok(hook.includes('else cancelSettingsRequest()'));
  assert.ok(hook.includes('window.setInterval(loadSettings, 15000)'));
  assert.ok(hook.includes('value.globalOverrides?.theme?.expiresAt'));
  assert.ok(hook.includes('value.globalOverrides?.mapZoomPercent?.expiresAt'));
  assert.ok(hook.includes('window.setTimeout(loadSettings, Math.min(2147480000'));
  assert.ok(hook.includes('window.clearInterval(intervalTimer)'));
  assert.ok(hook.includes('window.clearTimeout(expiryTimer)'));
});

test('settings apply the current theme, normalized timezone and map zoom with a guarded viewport reset', () => {
  assert.ok(hook.includes('normalizeThemeId(value.theme ?? value.defaultTheme ?? DEFAULT_THEME_ID)'));
  assert.ok(hook.includes('normalizeTimezoneOffset(value.timezone)'));
  assert.ok(hook.includes('normalizeMapZoomPercent(value.mapZoomPercent ?? value.personalMapZoomPercent ?? 88)'));
  assert.ok(hook.includes('mapZoomPreferenceRef.current === null || mapZoomPreferenceRef.current !== nextZoom'));
  assert.ok(hook.includes('setVoxView({ x: 0, y: 0, scale: mapZoomPercentToScale(nextZoom) })'));
  assert.ok(hook.includes('setMapZoomReady(true)'));
});

test('external settings saves share the apply path and timezone retry behavior', () => {
  assert.ok(app.includes('onSettingsSaved={settings=>{applyUserSettings(settings,{markTimezoneReady:true,clearTimezoneError:true});retryUserSettings();}}'));
  assert.ok(app.includes('onSettingsChanged={applyUserSettings}'));
  assert.ok(app.includes('onRetryTimezone={retryUserSettings}'));
  assert.ok(hook.includes('const retryUserSettings = useCallback(() => {'));
  assert.ok(hook.includes('setRetryToken(value => value + 1)'));
});

test('missing Telegram init data and request failures retain their previous readiness and recovery behavior', () => {
  assert.ok(hook.includes("if (!initData) {"));
  assert.ok(hook.includes('setTimezoneReady(true)'));
  assert.ok(hook.includes('setMapZoomReady(true)'));
  assert.ok(hook.includes('Сервер не ответил за 15 секунд. Повторите загрузку настроек.'));
  assert.ok(hook.includes('Создание и редактирование ивентов временно недоступно.'));
  assert.ok(hook.includes("setVoxView(current => current || { x: 0, y: 0, scale: 1 })"));
  assert.ok(hook.includes("setTimezoneLoadError('')"));
});

test('the hook effect remains after profile refresh and its documented boundary matches the implementation', () => {
  assert.ok(app.indexOf('} = useTelegramProfile({') < app.indexOf('} = useUserSettings({'));
  const profileHook = readFileSync(new URL('../src/features/profile/useTelegramProfile.js', import.meta.url), 'utf8');
  assert.ok(profileHook.includes('useEffect(() => {'));
  assert.ok(profileHook.includes('refreshProfile();'));
  assert.ok(profileHook.includes('setInterval(refreshProfile, 60000)'));
  assert.match(doc, /15 seconds/);
  assert.match(doc, /polls every 15 seconds/);
  assert.match(doc, /AbortController/);
  assert.match(doc, /globalOverrides/);
  assert.match(doc, /clears that setting's personal opt-out marker/i);
  assert.match(doc, /GlobalSettingsPanel/);
});

test('settings failures retain HTTP status, API code and request ID for diagnosis', () => {
  assert.ok(hook.includes('response.headers?.get?.(\'X-Request-ID\')'));
  assert.ok(hook.includes('diagnostic.code = String(data?.code'));
  assert.ok(hook.includes('message: String(error?.message || error || \'Unknown error\').slice(0, 240)'));
  assert.ok(hook.includes('...diagnostic'));
  assert.ok(hook.indexOf('const data = await response.json().catch(() => null)') < hook.indexOf('if (!response.ok || !data?.ok || !data?.settings)'));
});

test('profile settings autosave and Defaults preserve effective global values with personal fallbacks', () => {
  const start = app.indexOf('function ProfileSettingsModal(');
  const end = app.indexOf('function ProfileScreen(', start);
  const modal = app.slice(start, end);
  assert.ok(modal.includes('function queueSave(nextSettings,immediate=false)'));
  assert.ok(modal.includes('window.setTimeout(()=>{saveTimerRef.current=null;flushSave();},immediate?0:350)'));
  assert.ok(modal.includes('function flushSave()'));
  assert.ok(modal.includes('function closeSettings(){flushSave();animateClose();}'));
  assert.ok(modal.includes("function restoreDefaults()"));
  assert.ok(modal.includes("const defaultTheme=themeOverrideActive?normalizeThemeId(themeOverride.value):'vox'"));
  assert.ok(modal.includes("const defaultMapZoom=zoomOverrideActive?normalizeMapZoomPercent(zoomOverride.value):88"));
  assert.ok(modal.includes("themeOverride&&(themeOverride.expiresAt==null||Number(themeOverride.expiresAt)>now)"));
  assert.ok(modal.includes("zoomOverride&&(zoomOverride.expiresAt==null||Number(zoomOverride.expiresAt)>now)"));
  assert.ok(modal.includes("personalThemeUseGlobal:pending.personalThemeUseGlobal"));
  assert.ok(modal.includes("personalMapZoomUseGlobal:pending.personalMapZoomUseGlobal"));
  assert.ok(modal.includes("personalThemeFallback:pending.personalThemeFallback"));
  assert.ok(modal.includes("personalMapZoomFallback:pending.personalMapZoomFallback"));
  assert.ok(modal.includes("personalThemeUseGlobalRef.current=themeOverrideActive"));
  assert.ok(modal.includes("personalZoomUseGlobalRef.current=zoomOverrideActive"));
  assert.ok(modal.includes("globalOverrides.theme={...globalOverrides.theme,applies:themeOverrideActive}"));
  assert.ok(modal.includes("globalOverrides.mapZoomPercent={...globalOverrides.mapZoomPercent,applies:zoomOverrideActive}"));
  assert.ok(modal.includes("setTimeout(()=>{\n      const current=settingsRef.current;"));
  assert.ok(modal.includes("timezone:'UTC+3',personalMapZoomPercent:88,eventNotifications:false"));
  assert.ok(modal.includes("defaultTheme:'vox',personalTheme:'vox'"));
  assert.ok(modal.includes("enabled:item.role==='manager'"));
  assert.ok(modal.includes("hasTemporaryGlobalTheme=Boolean(activeGlobalTheme&&settings.globalOverrides.theme.expiresAt!=null)"));
  assert.ok(modal.includes("hasTemporaryGlobalMapZoom=Boolean(activeGlobalMapZoom&&settings.globalOverrides.mapZoomPercent.expiresAt!=null)"));
  assert.ok(modal.includes("atlas-theme-arrow--global"));
  assert.ok(modal.includes("variant={hasTemporaryGlobalMapZoom?'inspector':'player'}"));
  assert.ok(modal.includes('const displayedMapZoom=activeGlobalMapZoom?normalizeMapZoomPercent(settings.globalOverrides.mapZoomPercent.value):normalizeMapZoomPercent(settings?.personalMapZoomPercent??88)'));
  assert.ok(modal.includes('value={displayedMapZoom}'));
  assert.ok(modal.includes("personalThemeFallback:personalThemeUseGlobalRef.current?'vox':undefined"));
  assert.ok(modal.includes('personalMapZoomFallback:personalZoomUseGlobalRef.current?88:undefined'));
  assert.doesNotMatch(modal, /Изменения сохраняются автоматически|Сохранение изменений…/);
  assert.ok(modal.includes("display:'flex',flexDirection:'column',overflow:'hidden'"));
  assert.ok(modal.includes("padding: 'var(--theme-modal-content-padding) var(--theme-modal-content-padding) var(--theme-modal-content-padding)'"));
  assert.ok(modal.includes("flex:'0 0 auto',display:'flex',alignItems:'center'"));
  assert.ok(modal.includes("flex:'1 1 auto',minHeight:0,overflowY:'auto',overscrollBehavior:'contain'"));
  assert.ok(modal.includes("flex:'0 0 auto',position:'relative',display:'flex',alignItems:'center'"));
  assert.ok(!modal.includes("aria-hidden=\"true\" style={{position:'sticky'"));
  assert.ok(modal.includes("paddingTop:0,paddingBottom:0,paddingLeft:'calc(var(--theme-space-8) - 1px)',paddingRight:'var(--theme-modal-content-padding)',marginBottom:0"));
  assert.ok(modal.includes("position:'absolute',left:0,right:0,bottom:-3,height:3,zIndex:3,pointerEvents:'none',background:'linear-gradient(to bottom,var(--theme-color-surface) 0%,transparent 100%)'"));
  assert.ok(modal.indexOf('label="Сохранить настройки и закрыть"') < modal.indexOf("position:'absolute',left:0,right:0,bottom:-3,height:3"));
  assert.ok(!modal.includes("position:'sticky',top:0,height:3"));
  assert.ok(!modal.includes("background:'linear-gradient(to bottom,var(--theme-color-surface) 0%,var(--theme-color-surface) 89.8%,transparent 100%)'"));
  assert.ok(!modal.includes("minHeight:60"));
  assert.ok(!modal.includes("borderBottom:'1px solid var(--theme-color-border)'"));
  assert.ok(!modal.includes("boxShadow:'var(--theme-shadow-navigation)'"));
  assert.ok(modal.includes("color:'var(--theme-color-text-primary)',marginBottom: 8}}>Основные</div>"));
  assert.ok(modal.includes("paddingLeft:'var(--theme-space-3)',marginBottom: 6}}>Тема интерфейса</div>"));
  assert.ok(modal.includes("paddingLeft:'var(--theme-space-3)',marginBottom: 6}}>Часовой пояс</div>"));
  assert.ok(modal.includes("paddingLeft:'var(--theme-space-3)',marginBottom: 6}}>Масштаб карты</div>"));
  assert.ok(modal.includes("paddingLeft:'var(--theme-space-3)',marginBottom: 4}}>Уведомления территорий</div>"));
  assert.doesNotMatch(modal, /marginTop: 14/);
  assert.ok(modal.includes("padding: 'var(--theme-modal-content-padding) var(--theme-modal-content-padding) var(--theme-modal-content-padding)'"));
  assert.ok(modal.includes("alignItems:'center'"));
  assert.ok(modal.includes("marginBottom:0"));
  assert.ok(modal.includes("fontSize:19,fontWeight:750,lineHeight:1,color:'var(--theme-color-text-primary)'}}>Настройки</div>"));
  assert.match(modal, /<IconButton icon=\{Save\} size=\{44\} label="Сохранить настройки и закрыть"/);
  assert.match(modal, /<IconButton icon=\{Save\} size=\{44\} label="Сохранить настройки и закрыть" title="Сохранить настройки" variant="primary" onClick=\{closeSettings\}/);
  assert.match(modal, /<Button onClick=\{restoreDefaults\} fullWidth style=\{\{marginTop: 8,border:'1px solid var\(--theme-color-action-primary-border\)',background:'var\(--theme-color-action-primary-soft\)',color:'var\(--theme-color-action-primary\)'\}\}>По умолчанию<\/Button>/);
  assert.doesNotMatch(modal, /<Button onClick={save}/);
});


test('profile accordion mode is loaded, toggled below map zoom and included in autosave and Defaults', () => {
  assert.ok(hook.includes('const [profileAccordionMode, setProfileAccordionMode] = useState(false)'));
  assert.ok(hook.includes('setProfileAccordionMode(value.profileAccordionMode === true || Number(value.profileAccordionMode) === 1)'));
  assert.ok(hook.includes('profileAccordionMode,'));
  const start = app.indexOf('function ProfileSettingsModal(');
  const end = app.indexOf('function ProfileScreen(', start);
  const modal = app.slice(start, end);
  const zoomLabel = modal.indexOf('Масштаб карты');
  const accordionToggle = modal.indexOf('label="Режим аккордеонов"');
  const notifications = modal.indexOf('>Уведомления</div>', accordionToggle);
  assert.ok(zoomLabel >= 0 && accordionToggle > zoomLabel && notifications > accordionToggle);
  assert.ok(modal.includes('description="Делает вкладки профиля разворачиваемыми"'));
  assert.ok(modal.includes('textAlign:\'center\',marginBottom: 0}}>{displayedMapZoom}%'));
  assert.ok(!modal.includes("borderBottom:'1px solid var(--theme-color-border)',marginBottom:15"));
  assert.ok(!modal.includes("borderTop:'1px solid var(--theme-color-border)',borderBottom:'1px solid var(--theme-color-border)'"));
  assert.ok(modal.includes("items.length>=2&&index<items.length-1?'1px solid var(--theme-color-border)':'none'"));
  assert.ok(modal.includes("background:'var(--theme-color-surface)'"));
  assert.ok(modal.includes('checked={Boolean(settings.profileAccordionMode)}'));
  assert.ok(modal.includes('onChange={enabled=>patch({profileAccordionMode:enabled})}'));
  assert.ok(modal.includes('profileAccordionMode:Boolean(value.profileAccordionMode)'));
  assert.ok(modal.includes('profileAccordionMode:false'));
  assert.ok(doc.includes('profileAccordionMode'));
});

test('legacy POST payloads preserve the saved accordion preference and new database rows default it off', () => {
  const service = readFileSync(new URL('../bot/src/features/settings/service.js', import.meta.url), 'utf8');
  const initializer = readFileSync(new URL('../bot/src/db/initializers/user-preferences.js', import.meta.url), 'utf8');
  assert.ok(service.includes('profile_accordion_mode'));
  assert.ok(service.includes('body?.profileAccordionMode === undefined'));
  assert.ok(service.includes('profileAccordionMode: Number(settings?.profile_accordion_mode ?? 0) === 1'));
  assert.ok(initializer.includes('profile_accordion_mode INTEGER NOT NULL DEFAULT 0'));
  assert.ok(initializer.includes("['profile_accordion_mode', 'INTEGER NOT NULL DEFAULT 0']"));
});
