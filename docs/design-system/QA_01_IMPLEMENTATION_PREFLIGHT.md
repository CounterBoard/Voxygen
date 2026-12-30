# QA-1 Implementation Preflight — Source Inventory and Readiness

**Дата проверки:** 30 декабря 2026  
**Проверяемая ветка исходного Visual Canon:** `docs/voxygen-visual-canon`  
**Проверяемый head PR #284:** `86c9a08432a89aed1398287ece5d12c30367796a`  
**Статус:** preflight evidence only. QA-1 implementation is **BLOCKED** pending branch/source reconciliation and explicit implementation approval.

> This document records the source snapshot and the conditions required before the QA-1 implementation PR. It does not change application code or approve a rebase, merge, PR retargeting, or production configuration change.

## 1. Executive result

The endpoint boundary itself is small: production API and map-assets origins are currently centralized in `src/config/api.js`, and Vite has no proxy/endpoint override. Existing consumers import these constants and append API paths.

However, the implementation base is not currently safe to treat as up to date:
- PR #284 is open, not merged, and not Draft.
- PR #284 head is `86c9a08432a89aed1398287ece5d12c30367796a`.
- PR #284 targets `main`; GitHub currently reports it as mergeable, but compare `main...86c9a08432a89aed1398287ece5d12c30367796a` reports **diverged**, 33 commits ahead and 464 behind.
- The branch's `src/App.jsx` differs from current `main` (the main version includes account-generation-aware financial-operation token handling absent from the PR #284 branch snapshot).
- PR #284 has a completed `build` check with conclusion `failure`; its PR description records two unit-test failures as pre-existing on main, but the latest head check itself is still failed. Do not mark CI green.
- PR #285 remains stacked on PR #284 and is Draft. Do not retarget it or rewrite branch history as part of this preflight.

**Gate 0 is therefore BLOCKED.** Before QA-1 implementation, the owner must decide how PR #284's branch will be reconciled with current main and review any overlapping source changes. This preflight does not choose or perform that operation.

## 2. Verified endpoint baseline at PR #284 head

### `src/config/api.js`

Blob SHA: `3d4cc549a1b0035ba1ec828fd5584a4a54958175`

Current contents:

```js
// Public frontend endpoints. Secrets must never be placed in this file.
export const API_BASE = 'https://voxygen.counterboard.workers.dev';
export const MAP_ASSETS_BASE = 'https://voxygen-map-assets.counterboard.workers.dev';
```

These exact production origins are protected invariants. No secret is present in this module.

### `vite.config.js`

Blob SHA: `0466183af6ac8a9f74ced8fe1d8bcbf6c85dce5e`

Current config only imports `defineConfig` and `@vitejs/plugin-react`, and registers `react()`. It contains no proxy, custom env loader, alias, define override or endpoint selection.

### `package.json`

Blob SHA: `8286e037c5f71831506189822a3caedc7f789d8e`

Current scripts include `dev`, `build`, `preview`, `test`, and theme scripts. `npm test` runs `node --test && npm run theme:check`. Dependencies include React, React DOM, lucide-react and lottie-web; devDependencies include Vite and the React plugin. No browser automation framework is declared.

The checked root tree at this head contains no root `package-lock.json`, `pnpm-lock.yaml` or `yarn.lock`. Confirm the actual package-manager/lockfile policy again after branch reconciliation; do not introduce a new package manager as part of QA-1.

## 3. Endpoint consumer inventory

The source snapshot shows the following consumers importing the centralized endpoint constants. Their request paths, methods, headers, payloads and response handling are not part of QA-1 and must remain unchanged.

### API_BASE consumers

- `src/App.jsx` — FAQ, territory administration, management, treasury, customization, settings, events and related requests.
- `src/features/admin-tools/D1DiagnosticsPanel.jsx`
- `src/features/admin-tools/ManagedInspectorsPanel.jsx`
- `src/features/admin-tools/ManagedUsersPanel.jsx`
- `src/features/customization/CustomizationScreen.jsx`
- `src/features/events/Events.jsx`
- `src/features/profile/useTelegramProfile.js`
- `src/features/settings/GlobalSettingsPanel.jsx`
- `src/features/settings/useUserSettings.js`
- `src/features/territories/useTerritories.js`
- `src/features/territory-awards/IssuedAwardsPanel.jsx`
- `src/features/territory-awards/MainInspectorAwardManager.jsx`
- `src/features/territory-awards/TelegramSticker.jsx`
- `src/features/territory-details/TerritoryDetail.jsx`
- `src/features/territory-details/TerritoryFeedbackPanel.jsx`
- `src/features/territory-details/TerritoryScreenshotsPanel.jsx`
- `src/features/territory-management/CityManagementProfile.jsx`
- `src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx`
- `src/features/world-map/MapUploadPanel.jsx`
- `src/features/world-map/useWorldMap.js`

### MAP_ASSETS_BASE consumers

- `src/features/world-map/useWorldMap.js` — manifest request, relative preview resolution, asset base and map source.
- `src/features/world-map/VoxMap.jsx` — default map asset base.
- `src/features/world-map/MapUploadPanel.jsx` — manifest read and published map asset URL resolution.

### Compatibility constraints

- Existing consumers append route paths to `API_BASE`; keep the exported constant an origin-only base with no trailing path or query.
- `useWorldMap.js` passes `MAP_ASSETS_BASE` to `new URL(previewPath, MAP_ASSETS_BASE)`; preserve valid URL-base semantics.
- Some response media URLs are absolute already; relative response URLs are prefixed with `API_BASE`. QA-1 must not change this behavior.
- Do not rewrite individual fetch call sites or replace endpoint imports across feature modules.
- No endpoint consumer should receive a request header, query parameter, localStorage flag or user-controlled value to select a QA profile.

This inventory is a targeted source audit at the stated commit, not a guarantee about a later reconciled head. Re-run a repository-wide search after Stage 0.

## 4. Recommended minimal QA-1 implementation slice

Only after Gate 0 is cleared, propose a small implementation PR containing:

1. `src/config/api.js` — resolve the two exported origins from an explicit, validated Vite profile while preserving exact production defaults.
2. One pure resolver module if needed (for example `src/config/resolve-api-config.js`) — accept a plain config object and return either the exact approved endpoint pair or a descriptive configuration error. Keep it independent of browser globals so Node tests can exercise it.
3. One focused Node test file (for example `tests/api-config.test.js`) — cover the QA-1 positive/negative matrix.
4. `package.json` only if a dedicated `dev:visual-qa` script is required. Do not add browser dependencies or unrelated scripts.

Do not change `vite.config.js` unless the implementation proves it is necessary for explicit mode loading or build rejection. Do not change any endpoint consumer modules listed above.

### Profile semantics to settle before coding

- Normal production build: always exact production origins; reject QA marker and all endpoint overrides.
- Local QA: explicit `visual-qa` Vite development mode only; requires both exact local endpoints; no production fallback.
- Production build in `visual-qa` mode: reject. The local profile must not be emitted as a deployable production bundle.
- Use `VITE_VOX_QA_PROFILE=local`, `VITE_VOX_API_BASE` and `VITE_VOX_MAP_ASSETS_BASE` only as proposed public build inputs; never place secrets there.
- Final local origins and ports remain provisional until QA-2 and QA-5 topology is implemented and reconciled. The current QA-1 contract's suggested `127.0.0.1:8787` and `127.0.0.1:4174` are not yet runtime-verified.
- Avoid committing a machine-specific `.env.visual-qa.local`; if an example is needed, it must contain only placeholders or documented non-secret loopback values and must not silently activate QA.

## 5. Required tests and evidence

Before QA-1 can pass:
- P-01: default production config resolves exact existing production origins.
- P-02/P-03/P-04: production build rejects QA marker and local endpoints.
- P-05: production build rejects arbitrary public endpoint overrides.
- L-01: exact approved local pair is accepted only in local QA development mode.
- L-02/L-03: either missing local endpoint rejects.
- L-04/L-05/L-06: production origin or mixed pair rejects in local mode.
- L-07/L-08: unapproved loopback port and LAN/private host reject.
- L-09/L-10: malformed URL, credentials, path, query and fragment reject.
- L-11: unknown profile rejects.
- L-12: local API/map failure never retries against production.
- B-01: inspect actual production build output; no local endpoint or QA marker.
- B-02: local QA dev runtime points only at the exact local endpoint pair.
- Existing API paths, request methods, headers, auth and payloads remain unchanged.
- Existing unit tests and production build are run and results recorded, including known baseline failures without relabeling them as new or passing.

Use a pure resolver test for the matrix and a real generated-bundle inspection for production leakage. A mocked resolver test alone is insufficient.

## 6. Stop conditions

Do not start or continue QA-1 implementation if:
- PR #284 source has not been reconciled with current main;
- any current source consumer of endpoint constants is unaccounted for;
- final QA-2/QA-5 local origins are not agreed;
- production build can accept local overrides or include QA-only values;
- local mode can fall back to production;
- implementation requires changing request call sites, auth, role handling, API contracts or UI;
- a proposed test requires production Worker/D1, Telegram or external media;
- the change alters screen layout, DOM order, styles or behavior.

## 7. Stage 0 outcome

| Check | Result |
|---|---|
| Endpoint constants centralized | Verified at PR #284 head |
| Vite proxy/endpoint override | None in current config |
| Browser automation dependency | None in package.json |
| Endpoint consumers identified | Targeted inventory recorded |
| Production origins | Recorded and protected |
| PR #284 current with main | **No — 464 commits behind, diverged** |
| PR #284 head check | **Failure** |
| Stage 0 Gate 0 | **BLOCKED** |
| QA-1 implementation authorized | **No** |

**Next action:** reconcile PR #284's source branch with current main through an explicitly approved repository operation, then repeat the endpoint inventory and preflight against the resulting head. Preserve PR #285's stacked relationship unless the owner explicitly decides otherwise.
