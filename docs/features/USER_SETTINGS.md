# User settings lifecycle

**Status:** current implementation  
**Updated:** 2026-12-18  
**UI/state hook:** `src/features/settings/useUserSettings.js`  
**API service:** `bot/src/features/settings/service.js` — `GET/POST /api/user-settings`  
**Route dispatch:** `bot/src/http/router.js`; **composition:** `bot/src/worker.js`  
**Related UI:** `GlobalSettingsPanel.jsx`, `Events.jsx`

## Purpose and ownership

`useUserSettings` owns the user's effective theme, map zoom and timezone state, plus the authenticated settings refresh lifecycle. It provides one `applyUserSettings` function used by initial server loading, profile settings saves and the main-inspector global settings panel. It also owns the retry trigger and the readiness/error state consumed by the map and event screens.

`App.jsx` remains responsible for application composition and map viewport state. It passes the stable `setVoxView` state setter to the hook so the hook can reset the viewport when the effective zoom preference changes or provide a safe fallback when settings cannot be loaded.

The root invokes `useTelegramProfile` before `useUserSettings`. The profile hook registers its mount, visibility and 60-second refresh effect during that call, so profile refresh remains registered before user-settings refresh. `App.jsx` does not install a second profile polling or visibility listener; the previous duplicate root scheduler was removed. The hook does not own page navigation or screen visibility.

## Request contract

The hook sends `GET /api/user-settings` with the current `X-Telegram-Init-Data` value, `cache: no-store` and an `AbortController` signal. A request has a 15-second timeout.

A request version prevents an older response from updating state after a newer request starts. Hiding the document increments the version and aborts the current request; returning to the visible state triggers a fresh request. The hook polls every 15 seconds while mounted. All request timers, interval timers, expiry timers and event listeners are cleaned up on effect teardown.

If no Telegram init data is available, timezone and map readiness are marked complete without attempting a request. On failure, the hook exposes the existing user-facing error text and gives the map a default viewport only when no viewport is already present.

## Failure state and event-screen behavior

If the initial authenticated settings request fails, the hook leaves `timezoneReady` false and exposes `timezoneLoadError`. `EventsScreen` shows the error banner and Retry action; creating events and editing existing events are disabled until settings load successfully. The event list and reminder actions remain available. In the main-inspector management panel, editing is disabled but deletion remains available.

This is a user-settings failure, not an `/api/events` failure. The browser console emits a bounded `Voxygen settings load failed` diagnostic with the HTTP `status`, response `code` and `X-Request-ID` when available. Use the request ID to correlate the failed `GET /api/user-settings` with Worker logs; never copy Telegram Init Data or secret values into a report. The Retry action starts a fresh request, and the mounted hook also polls every 15 seconds and reloads when the WebView becomes visible.

After a successful initial load, a later background refresh failure does not discard the last known settings or clear readiness; the current timezone remains usable until a successful refresh updates it. A successful response clears the error. If no Telegram Init Data is available, the hook marks readiness complete without a network request and uses the normalized default timezone.

## Effective settings and refresh

The shared `applyUserSettings` method:
- applies the opt-in `profileAccordionMode` preference, defaulting to `false` when the field is absent;
- normalizes the theme using the theme catalogue;
- normalizes the timezone using the existing fixed-offset helper;
- resolves the effective map zoom from `mapZoomPercent` / `personalMapZoomPercent` with the existing default;
- resets the map viewport only when the zoom preference is first resolved or changes;
- marks map zoom ready, and optionally marks timezone ready / clears its load error for successful initial or profile-save recovery.

The next active global theme and map-zoom expiries are read from `globalOverrides.theme.expiresAt` and `globalOverrides.mapZoomPercent.expiresAt`. The hook schedules a refresh just after either expiry, so the app switches back to the current personal preference without requiring a reload. The backend excludes expired overrides from `globalOverrides` and returns the personal map zoom as the effective value; an expired database row does not remain effective merely because it is still stored.

Each non-null `globalOverrides.theme` / `globalOverrides.mapZoomPercent` entry includes `applies`, true only when that global value is effective for this user (the user has not opted out through a personal change; theme access rules are also satisfied). The profile settings modal combines this flag with a non-null `expiresAt` to show temporary inspector overrides in mint: theme navigation arrows and the active map-zoom slider track/thumb. While a global map-zoom override applies, the profile slider and percentage label display the effective global value; the user's personal fallback remains stored separately. Permanent global overrides remain effective but do not use the temporary mint treatment. When the user changes a setting personally, its local override indicator clears immediately; the backend marker preserves that opt-out after refresh. The profile settings modal also schedules its own expiry transition, so mint indicators disappear while the modal remains open; the Defaults action checks expiry against the current clock as well, avoiding a stale override in the small interval before the timer callback.

Profile settings saves call `applyUserSettings` and trigger a retry refresh. `GlobalSettingsPanel` calls the same apply method after a successful change. Event screens receive `timezoneOffset`, readiness/error state and the retry callback.

## Backend service boundary

The backend service owns the authenticated GET/POST handlers and the effective-settings calculation. It receives the existing authentication, table-readiness, role lookup, timezone normalization and JSON response helpers from the Worker. It does not own D1 schema initialization or route dispatch.

The service preserves the legacy response aliases (defaultTheme and theme), retired allNotifications compatibility field, per-territory preference defaults, global theme/map-zoom override precedence and opt-out markers. `ensureUserPreferenceTables` and `ensureGlobalSettingsTable` are exposed by `bot/src/db/initialization.js`; their DDL and per-environment initialization caches live in `bot/src/db/initializers/user-preferences.js` and `global-settings.js`.

## Dependency boundary

The hook imports theme, map zoom and timezone normalization helpers from their canonical modules. It receives only `apiErrorMessage` and the root's `setVoxView` setter through its inputs. It does not import `App.jsx`, the profile screen, the event screen or the global settings panel.

## Profile settings autosave and defaults

The profile settings modal saves each change automatically; there is no separate Save button. The modal header remains sticky at the top edge of the scrollable settings card; its filled purple Save icon flushes pending autosaves before closing. The `По умолчанию` action uses the outlined purple treatment shared with the event cover file-picker control. Theme, timezone, map zoom, the opt-in `profileAccordionMode` preference, event notifications and per-territory notification preferences all use the existing authenticated `POST /api/user-settings` contract. The profile settings modal places «Режим аккордеонов» directly below the map-zoom percentage; its hint is «Делает вкладки профиля разворачиваемыми». The preference is saved per Telegram account.

Rapid edits are coalesced with a 350 ms debounce. Requests are serialized so an older snapshot cannot finish after and overwrite a newer one. A successful response is applied to the app only when no newer edit is waiting to be saved. Closing the modal flushes any pending debounced change immediately. The modal does not display a separate autosave status; API errors continue to use the existing error handling.

The `По умолчанию` action resets and persists the complete personal settings set. For theme and map zoom, it adopts any existing, unexpired global override even when that override is currently opted out for this user. Theme is adopted only when it is present in the user's available theme list. If no eligible active global override exists, the standard personal defaults are used:
- Personal theme fallback: `vox` (Vox); an active global theme remains effective until its override ends.
- Timezone: `UTC+3`.
- Personal map-zoom fallback: `88` percent; an active global map-zoom value is displayed and applied until its override ends.
- New-event notifications: disabled.
- Profile accordion mode: disabled (`false`).
- Territory notifications: enabled for each territory where the user is a founder/mayor (`manager`), disabled for each ordinary resident (`resident`).

When an active global theme or map-zoom override is adopted, the reset explicitly rejoins that global setting: the client sends the corresponding `personalThemeUseGlobal` / `personalMapZoomUseGlobal` flag, and the backend clears that setting's personal opt-out marker. The global value becomes effective immediately, but the backend stores the standard personal fallback (`vox` and `88` percent) separately. When a temporary override expires, that personal fallback is restored automatically; the temporary global value is never left behind as the user's personal setting. The two settings rejoin independently. If an override is absent or expired, Defaults uses the standard value and does not claim that a global override is active. Manual theme or zoom edits continue to opt out of the corresponding global setting until the user resets to an active global override or the inspector publishes a new global value.

The backend continues to validate territory IDs against the authenticated user's current membership/manager roster. It also preserves `profile_accordion_mode` when an older client omits the field from a settings update, and the additive user-preferences schema migration gives existing accounts the default value `0`.

## Regression coverage

`tests/user-settings-loading-ui.test.js` protects the request/auth/cache/timeout contract, cancellation and stale-response handling, visibility/polling/expiry timers, settings normalization, viewport reset, save/retry integration and effect ordering relative to profile refresh. `tests/user-settings-service.test.js` also verifies that an expired global map zoom is ignored and the user's personal zoom is restored.

This extraction does not change the Worker route, settings response shape, timezone format, theme precedence, map zoom calculation or global override persistence behavior.

The profile settings modal uses `padding: 0 var(--theme-modal-content-padding) var(--theme-modal-content-padding)` on its scrollable shell: horizontal and bottom content insets remain 15 px, while the header keeps `paddingTop: 0` so its initial position is unchanged. The sticky `top: var(--theme-modal-content-padding)` applies only after the header sticks while scrolling; it does not add a normal-flow inset. The «Настройки» title is vertically centered against the 44 px Save action through `alignItems: center`; this changes only the row's cross-axis alignment, not the sticky top offset or horizontal insets. The title is inset exactly 32 px from the modal's visible outer left border. The CSS compensates for the 1 px border by using `calc(var(--theme-space-8) - 1px)`, preserving the approved 32 px spacing value as the effective visible inset. The Save action retains a 15 px right inset, and the header background extends to the inner card edges. The Save icon action is 44 × 44 px. Its 44 px content row (the Save button's height) stays fully opaque. A 5 px bottom extension makes the gradient strip 49 px tall; it remains opaque through the Save row (89.8%) and fades only across the final 5 px immediately below Save. The «Основные» section is separated from the header by 12 px: the shared `--theme-layout-section-gap` (8 px) plus a local 4 px adjustment. The profile Settings and main-inspector Global Settings icon actions are also 44 × 44 px.

## Profile accordion preference

`profileAccordionMode` is a personal UI preference, not a role or permission. `GET /api/user-settings` returns it as a boolean; `POST /api/user-settings` stores it as `user_preferences.profile_accordion_mode` (`0` or `1`). New rows and migrated existing rows default to `0`, so current users keep the existing flat profile until they opt in. When enabled, the profile uses the saved primary and secondary disclosure hierarchy. When disabled, the original profile layout is rendered. The «По умолчанию» action resets this option to off. Older clients that do not send the field preserve its current stored value.
