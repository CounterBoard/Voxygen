# User settings lifecycle

**Status:** current implementation  
**Updated:** 2026-12-06  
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
- normalizes the theme using the theme catalogue;
- normalizes the timezone using the existing fixed-offset helper;
- resolves the effective map zoom from `mapZoomPercent` / `personalMapZoomPercent` with the existing default;
- resets the map viewport only when the zoom preference is first resolved or changes;
- marks map zoom ready, and optionally marks timezone ready / clears its load error for successful initial or profile-save recovery.

The next active global map-zoom expiry is read from `globalOverrides.mapZoomPercent.expiresAt`. The hook schedules a refresh just after that expiry, so the app switches back to the current personal preference without requiring a reload. The backend excludes expired overrides from `globalOverrides` and returns the personal map zoom as the effective value; an expired database row does not remain effective merely because it is still stored.

Profile settings saves call `applyUserSettings` and trigger a retry refresh. `GlobalSettingsPanel` calls the same apply method after a successful change. Event screens receive `timezoneOffset`, readiness/error state and the retry callback.

## Backend service boundary

The backend service owns the authenticated GET/POST handlers and the effective-settings calculation. It receives the existing authentication, table-readiness, role lookup, timezone normalization and JSON response helpers from the Worker. It does not own D1 schema initialization or route dispatch.

The service preserves the legacy response aliases (defaultTheme and theme), retired allNotifications compatibility field, per-territory preference defaults, global theme/map-zoom override precedence and opt-out markers. `ensureUserPreferenceTables` and `ensureGlobalSettingsTable` are exposed by `bot/src/db/initialization.js`; their DDL and per-environment initialization caches live in `bot/src/db/initializers/user-preferences.js` and `global-settings.js`.

## Dependency boundary

The hook imports theme, map zoom and timezone normalization helpers from their canonical modules. It receives only `apiErrorMessage` and the root's `setVoxView` setter through its inputs. It does not import `App.jsx`, the profile screen, the event screen or the global settings panel.

## Regression coverage

`tests/user-settings-loading-ui.test.js` protects the request/auth/cache/timeout contract, cancellation and stale-response handling, visibility/polling/expiry timers, settings normalization, viewport reset, save/retry integration and effect ordering relative to profile refresh. `tests/user-settings-service.test.js` also verifies that an expired global map zoom is ignored and the user's personal zoom is restored.

This extraction does not change the Worker route, settings response shape, timezone format, theme precedence, map zoom calculation or global override persistence behavior.

## Profile settings autosave and defaults (2026-12-06)

The profile settings modal saves each committed setting change automatically through `POST /api/user-settings`; there is no separate Save button. Saves are serialized and coalesced so rapid changes do not leave an older request overwriting the latest selection. Valid timezone offsets are saved as soon as the typed value becomes valid; the value is normalized and committed again on blur.

The **По умолчанию** action restores the following values:

| Setting | Default |
| --- | --- |
| Theme | Vox (`vox`) |
| Time zone | `UTC+3` |
| Map scale | 88% |
| New-event notifications | Off |
| Territory notifications for residents | Off |
| Territory notifications for founders/mayors | On |

The retired global `allNotifications` switch remains a compatibility field and is not used for these per-territory defaults. The default action applies the role-aware territory preference to every territory currently listed for the user.

**Regression coverage:** `tests/user-settings-loading-ui.test.js` protects automatic saving, the default values and the role-aware reset behavior.


## Settings control presentation (2026-12-07)

Automatic saving remains unchanged. The modal does not add a separate autosave/status caption; the **По умолчанию** action retains the existing primary button recipe and changes only its label and action to restore defaults.
