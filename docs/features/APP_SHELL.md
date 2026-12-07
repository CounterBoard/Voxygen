# Frontend application shell and screen composition

**Status:** current implementation  
**Updated:** 2026-12-07  
**Entry points:** `src/main.jsx`, `src/App.jsx`

## Purpose and bootstrap

`src/main.jsx` is the browser entry point. It imports the global theme tokens and app-shell CSS, initializes the Telegram WebApp surface when available (`ready()` and `expand()`), mounts the React root and renders the default `App` export from `src/App.jsx` inside `React.StrictMode`.

`src/App.jsx` is the application composition root. It reads the Telegram WebApp user for presentation, composes the shared data hooks, owns top-level navigation and selected-screen state, mounts feature modules, and coordinates cross-feature refreshes and global overlays.

The frontend does not establish trusted authorization from `initDataUnsafe` or a client-side role. Protected requests send Telegram Init Data to the backend; the backend verifies the signature and checks the authoritative role/status.

## Root-owned state and coordination

The root currently owns cross-screen state that must survive switching between the major application areas:

- Active screen (`cities`, `profile`, `customization`, `events`) and city sub-tab (`map`, `rating`, `recruit`).
- Selected territory, return-to-events navigation and expanded event selection.
- Shared map viewport handoff state and territory-add flow.
- Global/home toasts, FAQ modal state and loaded FAQ text.
- Home feature-button configuration and viewer/editor modal.
- Main-inspector global settings overlay.

The root composes these data lifecycles:

| Hook/service | Responsibility |
|---|---|
| `useTelegramProfile` | Profile, role/status state, nickname claims, refresh and Telegram-identity-change callback |
| `useTerritories` | Shared territory summary data, normalization, overlapping-request coalescing and identity reset |
| `useUserSettings` | Effective theme, timezone and map zoom, including readiness, retry and expiry refresh |
| `useWorldMap` | Manifest/preview loading, legacy fallback, retry and upload-success reconciliation |

The current refresh policy is intentionally tied to screen visibility:
- Profile refresh runs on mount, when the WebView becomes visible and on a 60-second interval.
- Territory summaries load when the user is on the city screen without a selected territory; visibility changes and a 60-second interval refresh the list.
- The world map is loaded when the city screen's map tab becomes active.
- FAQ and the home feature-button configuration are fetched through their existing on-demand/initial-load flows.

Do not create a second independent profile, territory or map cache inside a screen. Reuse the root hooks or the owning feature's existing request lifecycle.

## Screen composition

The root mounts the feature modules and passes data/callbacks through explicit props:

| Screen/area | Current owner |
|---|---|
| Territory summary map/list | Root composition plus `HomeScreen` and `src/features/world-map/` |
| Selected territory detail | `src/features/territory-details/TerritoryDetail.jsx` |
| Territory feedback and screenshots | Child modules under `src/features/territory-details/` |
| Territory manager/member/recruitment controls | `src/features/territory-management/CityManagementProfile.jsx` |
| Customization catalog and purchase UI | `src/features/customization/` |
| Events/calendar | `src/features/events/` |
| Profile and some legacy profile/admin panels | `ProfileScreen` in `src/App.jsx`, with extracted hooks and admin/settings modules |
| Main-inspector global settings | `src/features/settings/GlobalSettingsPanel.jsx` |
| D1 diagnostics and managed-user/inspector panels | `src/features/admin-tools/` |
| Territory awards and sticker rendering | `src/features/territory-awards/` |

The root also coordinates transitions from events to a selected territory and back to the expanded event, and refreshes the territory summary after relevant profile/management changes.

## Current modularization boundary

The frontend is **partially feature-modularized, not yet a pure shell/component architecture**. `src/App.jsx` remains a large mixed file: besides the root composition it still defines shared UI primitives and legacy screens/components such as `HomeScreen`, `ProfileScreen`, `MainInspectorPanel`, `ResidentsModal`, `RecruitmentScreen`, `TreasuryCard` and `BottomNav`.

This is a known structural limitation, not a reason to put new feature logic into the root:

- New feature-specific UI, request state and behavior belong under the matching `src/features/<feature>/` directory.
- Keep navigation, app-wide state and cross-feature orchestration in `App.jsx`.
- Do not import `App.jsx` from feature modules; that reverses the dependency direction and risks circular imports.
- Existing UI primitives are currently passed into extracted features through explicit `ui` adapter objects. Preserve that boundary when using a root-owned primitive; do not reach into the root module from a feature.
- Extract a legacy screen or primitive incrementally when a focused change makes its ownership clear. Preserve its public props, request contract, mount modes, state/refresh behavior and tests. Avoid a large opportunistic rewrite during an unrelated feature change.
- Promote a helper to `src/shared/` only when multiple real consumers need the same stable behavior.

The architectural direction is to keep reducing the responsibilities left in `App.jsx` without moving app-wide state into individual feature screens.

## Styling and shared presentation

- `src/theme/theme-tokens.css` provides theme token definitions.
- `src/theme/app-shell.css` owns global layout, typography, navigation, common component states, overlays, animation and responsive shell rules.
- Theme catalog and shared visual recipes live in root `shared/` modules.
- Feature-specific presentation belongs beside the feature. Global theme tokens and reusable shell rules belong in `src/theme/`.

Do not hardcode a new feature's colors when an existing semantic theme token expresses the same role. Read [the design-system documentation](../design-system/DESIGN.md) and [interface rules](../design-system/INTERFACE_RULES.md) before introducing new shared styling.

## Add-territory modal and settings reset behavior

- The add-territory modal listens to `visualViewport` resize/scroll and Telegram WebApp `viewportChanged` events. It sizes itself against the current visible viewport, scrolls the focused field into view when the keyboard opens, and preserves equal horizontal and bottom content padding.
- The settings **По умолчанию** action remains visually enabled during autosave. Its handler ignores duplicate reset attempts while a save is in progress instead of applying the disabled-button opacity state.

**Regression coverage:** `tests/territory-ui-regressions.test.js`.

## Regression coverage

Relevant existing tests include:

- `tests/app-shell-assets.test.js` — shell asset ownership and references.
- `tests/profile-loading-ui.test.js` — profile loading/request lifecycle.
- `tests/territories-loading-ui.test.js` — territory summary loading and refresh behavior.
- `tests/world-map-ui.test.js` and `tests/world-map-loader.test.js` — map UI and loader behavior.
- Feature-specific UI contract tests under `tests/` — use the matching spec for customization, events, territory details/management, settings and awards.

When changing root navigation or a cross-feature state transition, test the route/screen transition and the callbacks passed to the affected feature. When extracting a legacy component, add or update the focused UI contract tests before removing the old implementation.
