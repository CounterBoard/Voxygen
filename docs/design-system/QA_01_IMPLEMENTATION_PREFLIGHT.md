# QA-1 Implementation Preflight — Source Inventory and Readiness

**Дата проверки:** 30 декабря 2026  
**Проверяемая ветка исходного Visual Canon:** `docs/voxygen-visual-canon`  
**Reconciled head PR #284:** `1dcbdcced352003388ba60586bf01d7ee077267e`  
**Code-bearing source baseline PR #285:** `e84c700f96be71b495021f10e9f9ebd9c147c420`  
**Статус:** branch/source reconciliation complete; full Stage 0 and QA-1 runtime implementation remain **BLOCKED** pending local-only Worker/D1 isolation evidence and explicit implementation approval.

> This document records the source snapshot and the conditions required before the QA-1 implementation PR. It does not change application code or approve a rebase, merge, PR retargeting, or production configuration change.

> Historical evidence sections are retained below. The current branch/source outcome is in §§1, 7, 10 and 13; the original failed run and three-way merge evidence remain in §§8, 9 and 11.

## 1. Executive result

The endpoint boundary remains small: production API and map-assets origins are centralized in `src/config/api.js`; Vite has no proxy or endpoint override. The current source inventory has been revalidated after the branch reconciliation.

- PR #284 is open, non-draft, clean against `main`; it is 34 commits ahead / 0 behind.
- PR #284 workflow run [#52757594121](https://github.com/CounterBoard/Voxygen/actions/runs/52757594121) passed unit tests, frontend build, Worker syntax and Worker dry-run bundle.
- PR #285 remains open Draft and cleanly stacked on PR #284 with 0 commits behind its base.
- PR #285's workflow is not triggered by the current workflow filter because its base is a feature branch rather than `main`; no independent workflow result is claimed.
- Endpoint consumer inventory has been revalidated: 20 `API_BASE` modules and 3 `MAP_ASSETS_BASE` modules.
- The production Wrangler config still binds production D1 and declares a one-minute cron. It must not be used for local QA.

**Branch/source reconciliation is complete. Full Gate 0 is still blocked** until a dedicated local-only Worker/D1 command path and disposable-D1 bootstrap proof exist. A preliminary touched-file boundary, threat model and rollback plan are documented in §14; they must be reconciled with the final QA-2/QA-5 ports and command path during implementation review. QA-1 runtime implementation and visual UI implementation are not authorized by this preflight.

## 1.1. Historical pre-reconciliation snapshot — 30 Dec 2026

This section preserves the earlier evidence that triggered the branch synchronization work. It is not the current repository state.

At that time:
- `main` was `c30e7fcc17a1179e1c5b9c8bc6319f06ded3105f`;
- PR #284 head was `86c9a08432a89aed1398287ece5d12c30367796a`, 33 commits ahead / 464 behind;
- four source files differed between main and PR #284 and required three-way review;
- the old PR #284 workflow run #52543823078 failed two stale UI source-contract assertions;
- PR #285 was stacked on the unreconciled PR #284 branch.

The source review, actual two-parent merge commits, post-merge CI result and refreshed branch metadata are recorded in §§10–13 below.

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

## 7. Stage 0 outcome — refreshed after branch reconciliation

| Check | Result |
|---|---|
| Endpoint constants centralized | Verified at reconciled head |
| Production API and map origins | Exact existing production origins retained |
| Vite proxy/endpoint override | None |
| Browser automation dependency | None in package.json |
| Node / package manager | CI pins Node 22; npm install; no committed lockfile or Node version file |
| Wrangler | CI dry-run pins Wrangler 4.162.0; production bot config is not suitable for local QA |
| API endpoint consumers | 20 source modules revalidated |
| Map asset consumers | 3 source modules revalidated |
| PR #284 base reconciliation | Complete; 34 ahead / 0 behind main; GitHub reports clean |
| PR #284 CI | Passed tests, frontend build, Worker syntax and Worker dry-run |
| PR #285 stacked dependency | Complete; clean against PR #284, Draft retained |
| Stage 0 branch/source reconciliation | **PASSED** |
| Full Stage 0 readiness | **BLOCKED** pending local-only command path, disposable-D1 proof, and implementation-time review of the documented threat/rollback plan against the final topology |
| QA-1 implementation authorized | **No** |

The branch synchronization blocker is cleared. Do not treat this as approval to implement QA-1 or alter application code. The local runtime must still be proven to use only an explicitly configured local endpoint pair and disposable local D1, with no production fallback, cron or external side effects.

## 8. PR #284 CI failure diagnosis — 2026-12-30

The latest observed GitHub Actions run for PR #284 head `86c9a08432a89aed1398287ece5d12c30367796a` is run [#52543823078](https://github.com/CounterBoard/Voxygen/actions/runs/52543823078), workflow **Validate Voxygen**, conclusion **failure**.

### 8.1 Exact failing tests

The `build` job stopped in `Run unit tests`; build, Worker syntax and Worker dry-run steps were skipped. Test summary: **933 total, 931 passed, 2 failed**.

1. `tests/theme-ui-contract.test.js:446`, subtest `modal shells use safe overlay spacing, theme geometry and dynamic viewport caps`: assertion message says the profile settings shell leaves a 15 px top inset to its sticky header.
2. `tests/user-settings-loading-ui.test.js:135`, subtest `profile settings autosave and Defaults preserve effective global values with personal fallbacks`: asserts that the extracted `ProfileSettingsModal` source contains the exact string `flex:'0 0 auto',display:'flex',alignItems:'center'`.

### 8.2 Why these failures are not evidence of a PR-introduced UI regression

- The two failing test files are **not changed by PR #284**. The complete changed-file list contains 13 paths; neither test file is among them.
- Both test files at current `main` (`c30e7fcc17a1179e1c5b9c8bc6319f06ded3105f`) have updated assertions: the first no longer requires the obsolete 15 px top-inset statement; the second no longer requires the obsolete exact inline-style substring.
- Current `main` has a successful **Validate Voxygen** run [#52600640007](https://github.com/CounterBoard/Voxygen/actions/runs/52600640007).
- The extracted `ProfileSettingsModal` section in `src/App.jsx` is byte-for-byte identical between PR #284 head and the recorded current `main` source (verified during this preflight). The failing assertions therefore reflect stale test expectations in the old PR snapshot, not a demonstrated change to that modal's layout.
- This does **not** establish that every PR #284 change is safe or that the PR is ready to merge. The four overlapping files still require the previously documented three-way review, and the branch remains substantially behind `main`.

### 8.3 Required handling

- Do not change modal CSS, spacing, DOM order or component geometry to satisfy these stale assertions.
- Do not delete, weaken or rewrite tests merely to turn CI green.
- Reconcile PR #284 with current `main` through an ordinary merge, preserving the narrow accessibility changes and all newer main behavior.
- Re-run the complete test suite and build on the reconciled head. The current-main green run is a baseline reference, not a substitute for validating the merged branch.
- If any failures remain after reconciliation, inspect the actual source/test contract and fix the underlying issue rather than changing the interface to satisfy a brittle string assertion.


## 9. Three-way source overlap review — 2026-12-30

A line-level comparison was performed for each of the four source files whose blobs differ between the PR #284 head, its merge base and current `main`. The comparison used the common merge base `7c82671d7ad3be99586068294179c7a7d4a101fc`, current `main` `c30e7fcc17a1179e1c5b9c8bc6319f06ded3105f`, and PR head `86c9a08432a89aed1398287ece5d12c30367796a`.

**Result: no overlapping changed line ranges were detected in any of the four files.** This is evidence that the two branches' edits are separable at the text-hunk level; it is not a substitute for creating and validating the actual Git merge result.

| File | Current-main changes relative to merge base | PR #284 changes relative to merge base | Review |
|---|---|---|---|
| `src/App.jsx` | Account-generation-scoped financial-operation idempotency, TreasuryCard/DonationModal propagation and event account-generation prop | Screenshot accessible name; shared switch label association; bottom navigation landmark and current-page state | Disjoint hunks |
| `src/features/customization/CustomizationScreen.jsx` | No changes detected | Accessible names for name, tags and price fields in edit/create forms | PR-only hunks |
| `src/features/territory-details/TerritoryFeedbackPanel.jsx` | Reply author nickname snapshot display (`reply_author_mc_nickname`) | Reply field/send accessible names and 44px send target with 32px visible icon; row alignment | Disjoint hunks |
| `src/features/territory-details/TerritoryScreenshotsPanel.jsx` | No changes detected | Delete screenshot accessible name and 44px hit target with 24px visible icon | PR-only hunks |

### 9.1 Merge preservation requirements

- In `App.jsx`, retain all current-main financial idempotency/account-generation changes exactly; add the PR accessibility changes at their independent locations.
- In `TerritoryFeedbackPanel.jsx`, retain the current-main reply-author nickname snapshot rendering; separately apply the PR reply-form accessibility and hit-target changes.
- In `CustomizationScreen.jsx` and `TerritoryScreenshotsPanel.jsx`, retain the current-main file content and apply only the PR accessibility hunks.
- Retain the PR's `tests/visual-accessibility-ui.test.js` and the documentation changes. The test files that failed in the old PR run are not among PR #284's changed paths; current `main` has the updated expectations.
- After the actual merge, inspect the complete resulting diff against both parents, verify that all PR accessibility contracts remain, and verify that no current-main financial, author-snapshot, or other behavior was lost.

### 9.2 Operational conclusion

The four-file review no longer indicates a semantic overlap that requires choosing one branch's version wholesale. The safe next operation is still a normal merge of current `main` into `docs/voxygen-visual-canon` (for example, GitHub's **Update branch** action on PR #284, if offered). Do not use the PR merge action, which merges the feature branch into `main`. Do not force-push or rewrite history. The available GitHub connector actions do not expose the base-into-head update operation, and the local runtime cannot reach GitHub to run ordinary Git; therefore no merge has been performed from this session.


## 10. Latest branch and dependency snapshot — 2026-12-30, refreshed

| Item | Observed value |
|---|---|
| `main` | `c30e7fcc17a1179e1c5b9c8bc6319f06ded3105f` |
| PR #284 / `docs/voxygen-visual-canon` head | `1dcbdcced352003388ba60586bf01d7ee077267e` |
| PR #284 base | `main` |
| PR #284 state | Open, non-draft; `mergeable=true`, `mergeable_state=clean` |
| PR #284 vs `main` | 34 ahead / 0 behind |
| PR #285 / `docs/voxygen-visual-upgrade-blueprint` head at this preflight verification | `d6c2159eb3c656260a2402fbb30e90cbef330825` |
| PR #285 code-bearing source baseline | `e84c700f96be71b495021f10e9f9ebd9c147c420` |
| PR #285 base | `docs/voxygen-visual-canon` |
| PR #285 state | Open, Draft; `mergeable=true`, `mergeable_state=clean` |
| PR #285 vs base | 129 ahead / 0 behind |

PR #284 workflow run [#52757594121](https://github.com/CounterBoard/Voxygen/actions/runs/52757594121) passed all four validation stages. The current workflow only targets pushes to `main` and pull requests targeting `main`; PR #285 targets the feature branch `docs/voxygen-visual-canon`, so no workflow run is expected under this filter. Its CI is not independently reported as passed.

## 11. CI log-level confirmation — PR #284 run #52543823078

The workflow job log was fetched for job `162568209894` (job `build`). It confirms the failure is confined to the `Run unit tests` step:

- Node test summary: 933 tests, 931 passed, 2 failed; exit code 1.
- The failing modal contract is test `736`, declared at `tests/theme-ui-contract.test.js:422`; the failing assertion is at line 446. Its failure is the old 15px top-inset expectation.
- The failing profile-settings contract is test `841`, declared at `tests/user-settings-loading-ui.test.js:99`; its failure is the exact inline-style source-string assertion at line 135: `flex:'0 0 auto',display:'flex',alignItems:'center'`.
- The build, Worker syntax and Worker dry-run steps were skipped because the unit-test step failed; this run therefore supplies no build or Worker validation result for the PR head.

This log-level evidence agrees with §8: the two assertions are stale relative to the newer `main` snapshot, and neither failing test file is changed by PR #284. It does not justify changing application geometry, CSS, DOM structure or test expectations in the PR branch. The appropriate next validation remains a real base-into-head branch update followed by a fresh full workflow run.


## 12. PR #284 reconciliation and PR #285 dependency review — 2026-12-30

### 12.1 PR #284 merge result

- Merge commit: `1dcbdcced352003388ba60586bf01d7ee077267e`.
- First parent: current `main` `c30e7fcc17a1179e1c5b9c8bc6319f06ded3105f`.
- Second parent: former PR #284 head `86c9a08432a89aed1398287ece5d12c30367796a`.
- The branch ref was advanced with a non-force, expected-head-checked update; no rebase or history rewrite occurred.
- The resulting compare against `main` is 34 commits ahead / 0 behind and contains the 13 intended Visual Canon paths.
- Workflow run [#52757594121](https://github.com/CounterBoard/Voxygen/actions/runs/52757594121) passed all four validation stages: unit tests, frontend build, Worker syntax and Worker dry-run bundle.

### 12.2 PR #285 overlap resolution

The common merge base for PR #285 and its stacked base was `697f8293866becc1bb36023af0cb3a6292bb6fc4`. The path-level comparison identified one overlap: `docs/design-system/VISUAL_UPGRADE_BLUEPRINT.md`. The merge-base did not contain that file, so this was an add/add divergence, not an ordinary line-overlap conflict.

The comprehensive PR #285 blueprint is retained and augmented with the explicit structural lock from the Visual Canon:
- existing screen structure, section order, element placement, hierarchy and navigation order remain fixed;
- no moving, reordering, merging, removing or adding interface elements as part of the visual upgrade;
- visual changes stay within existing interface regions and must not shift neighboring elements or alter overall composition;
- accessibility hit-area refinements are allowed only when surrounding placement and structure remain intact;
- any structural or placement change requires a separate evidence-based proposal and explicit owner approval.

All other PR #285 changed paths are disjoint from the changes introduced by PR #284 since the common merge base. The dependency update has been completed as a normal two-parent merge:
- Merge commit: `d081e2d10d773bc5cb3df2db3e5a8852ac800581`.
- First parent: updated PR #284 head `1dcbdcced352003388ba60586bf01d7ee077267e`.
- Second parent: former PR #285 head `47aa414760f2528d7758b5c50385c8c9f3a1e5ad`.
- PR #285 branch ref advanced without force, using the expected old head.
- The resulting compare is 127 commits ahead / 0 behind, and GitHub reports `mergeable_state=clean`.

PR #285 remains Draft and retains its base of `docs/voxygen-visual-canon`. No PR was merged into another PR or into `main`; no rebase, force-push or retargeting occurred. The current PR #285 head has no workflow run for either push or pull_request, so its CI status is unverified.

## 13. Revalidated endpoint and runtime baseline — 2026-12-30

The following source files were re-fetched from the reconciled PR #285 branch at code-bearing head `e84c700f96be71b495021f10e9f9ebd9c147c420`:

| Source | Blob SHA | Verified result |
|---|---|---|
| `src/config/api.js` | `3d4cc549a1b0035ba1ec828fd5584a4a54958175` | Exact production API and map-assets origins remain unchanged |
| `vite.config.js` | `0466183af6ac8a9f74ced8fe1d8bcbf6c85dce5e` | React plugin only; no proxy, endpoint override, custom env loader or define override |
| `package.json` | `8286e037c5f71831506189822a3caedc7f789d8e` | npm scripts; no browser automation framework |
| `bot/wrangler.toml` | `541f0c8a621bd02a35155381724a98fb0c35c101` | Production D1 binding and one-minute cron; never use as the local QA config |
| `wrangler.jsonc` | `21737c2103d42c2be293196883ab7f515957422f` | Frontend static asset config |
| `.github/workflows/validate.yml` | `a59215a39a6e3c8486189de045f242f6178ba256` | CI pins Node 22 and uses `npx wrangler@4.162.0` for Worker dry-run |

The repository tree contains no `.nvmrc`, `.node-version`, `.tool-versions`, root or bot lockfile, or bot-specific `package.json`. CI uses `npm install --no-audit --no-fund`; do not assume a lockfile-backed reproducible install until the project explicitly adopts one.

### 13.1 Endpoint consumer inventory

Revalidated `API_BASE` imports in 20 modules:

- `src/App.jsx`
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

Revalidated `MAP_ASSETS_BASE` in 3 modules: `src/features/world-map/MapUploadPanel.jsx`, `src/features/world-map/useWorldMap.js`, and `src/features/world-map/VoxMap.jsx`.

No endpoint call sites, request methods, headers, payloads, response handling or application code were changed during this audit. The current production origins remain the exact defaults. QA-1 must not alter consumers; the local profile must fail closed and never fall back to production.

### 13.2 Remaining Stage 0 blockers

- The only checked-in `bot/wrangler.toml` targets production D1 and declares a one-minute cron. A dedicated local QA config is still a proposal, not an implemented or tested runtime.
- The current world schema is v47; QA-2's source inventory was refreshed separately to the current migration and initializer hashes. Local D1 bootstrap remains unimplemented.
- A preliminary touched-file list, threat model and rollback plan are documented in §14; they must be reconciled with the final QA-2/QA-5 ports and command path before implementation.
- No QA runtime, endpoint override, dependency, Worker config, D1 resource, workflow or application code was changed by this revalidation.

**Result:** branch/source reconciliation is complete; full Stage 0 implementation readiness and QA-1 authorization remain blocked.

## 14. QA-1 touched-file, threat and rollback preflight

This is a documentation-only implementation boundary. It does not authorize the QA-1 code PR.

### 14.1 Expected touched-file set

| File | Expected change | Guard |
|---|---|---|
| `src/config/api.js` | Connect existing exports to a pure, validated profile resolver while retaining exact production defaults | No consumer call sites, route paths or request contracts change |
| `src/config/resolve-api-config.js` (new, if needed) | Pure resolver for exact production/local origin pairs | No browser globals, storage, network or secret access |
| `tests/api-config.test.js` (new) | Positive/negative resolver matrix | Tests must cover actual resolver behavior and build-artifact checks |
| `package.json` | Only if a dedicated QA script is required | No new package manager; no browser dependency in QA-1 |
| `vite.config.js` | Only if explicit mode enforcement cannot be done safely in the resolver/build configuration | Any change requires a documented necessity and production-build proof |

Do not edit the 20 API consumers or 3 map-asset consumers inventoried in §13.1. Do not edit Worker, Wrangler, D1, auth, role, Telegram, media, map or UI files in QA-1.

### 14.2 Threat model

| Threat | Required control | Stop condition |
|---|---|---|
| Local UI accidentally calls production Worker/map assets | Exact approved local endpoint pair; browser egress deny; request-origin manifest | Any production origin observed |
| Mixed local API and production map (or reverse) | Validate both origins together as one profile | Any mixed pair accepted |
| Production bundle contains QA marker/local endpoint | Independent production-build guard and inspection of generated output | QA marker or local origin found |
| Local service outage falls back to production | Fail closed; preserve original request error | Any retry to production |
| User activates QA through URL, header, storage or UI | Build-time explicit profile only; no client-controlled selectors | Any runtime/user-controlled selector |
| Secret placed in public Vite variable | Allow only non-secret origins; keep BOT_TOKEN/D1 credentials server-side | Any secret in VITE_* input or bundle |
| Frontend isolation masks Worker-side egress/production D1 | Separate QA-2/QA-3/QA-5 gates and server-side network deny | Any local command uses production D1, cron or Telegram |

### 14.3 Rollback plan

1. Stop the local QA frontend/Worker processes immediately if any production origin, unexpected external egress or non-disposable D1 target is observed.
2. Revert the complete QA-1 implementation PR; do not patch around a failed guard by adding production fallback.
3. Confirm `src/config/api.js` again exports the exact production defaults recorded in §13 and that no QA marker remains in the generated production bundle.
4. Discard only the disposable local QA D1 state created for the failed run. Never reset, migrate or clean production/shared D1 as rollback.
5. Re-run the existing test suite and production build; record results without changing UI geometry, endpoint consumers or tests merely to obtain a pass.
6. Resume only after the boundary failure has a root cause, a negative regression test and a reviewed retry plan.

### 14.4 Readiness decision

The touched-file boundary, threat classes and rollback steps are now documented. They still require implementation-time review against the final QA-2/QA-5 local ports and command path. Full Gate 0 remains blocked until that local-only path and disposable-D1 proof exist. QA-1 implementation still requires separate explicit approval.