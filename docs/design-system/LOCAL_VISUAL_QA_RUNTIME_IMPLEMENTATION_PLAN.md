# Local Visual QA Runtime — Implementation Plan

Дата: 30 декабря 2026  
Статус: implementation plan / architecture decision proposal. **No code, dependencies, configuration or data were changed.**

## 1. Decision summary

The repository is not currently ready for browser-based visual regression. The recommended direction is a local-only, two-process runtime with a disposable D1 database, synthetic signed Telegram init data, deterministic media fixtures, and default-deny network isolation.

This document turns the existing readiness and security audits into an implementation sequence. It does not authorize implementation.

**QA-2 Local Worker & D1 Bootstrap Contract:** [QA_02_LOCAL_WORKER_AND_D1_BOOTSTRAP_CONTRACT.md](./QA_02_LOCAL_WORKER_AND_D1_BOOTSTRAP_CONTRACT.md) specifies the isolated Wrangler target, disposable D1 lifecycle, current initializer sequence, schema verifier, reset/seed boundaries and fail-closed acceptance tests. The local bootstrap/verifier can be prepared independently; the runnable fetch-only QA entrypoint is explicitly blocked on the QA-3 composition seam. Documentation only; no runtime was implemented.

**QA-3 Telegram, Media & Notification Adapter Isolation Contract:** [QA_03_TELEGRAM_MEDIA_NOTIFICATION_ADAPTER_CONTRACT.md](./QA_03_TELEGRAM_MEDIA_NOTIFICATION_ADAPTER_CONTRACT.md) defines explicit local-only transport/media/notification dependencies, the outbox, webhook exclusion, shared composition boundary and worker-side default-deny egress. Documentation only; the production Worker still uses real Telegram transport.

**QA-1 Frontend Endpoint Configuration Contract:** [QA_01_FRONTEND_ENDPOINT_CONFIGURATION_CONTRACT.md](./QA_01_FRONTEND_ENDPOINT_CONFIGURATION_CONTRACT.md) defines explicit production/local profiles, exact endpoint validation, fail-closed behavior, build safeguards and the required test matrix. It is a proposed contract; no runtime configuration was implemented.

### Recommended topology

```text
Playwright browser
  |-- frontend requests --> Vite QA server
  |                         |-- API proxy --> local Worker
  |                         |                |-- local D1 only
  |                         |                |-- local Telegram adapter
  |                         |                |-- local map/media fixtures
  |                         |
  |                         +-- static local map/media assets
  |
  +-- capture: screenshots, console, network log, DOM geometry
```

All processes must run with a local-only profile. Production hostnames are blocked at the browser and runtime/network boundary. A browser route block alone is not sufficient because Worker-side fetches can originate outside the browser context.

## 2. Existing facts and implications

| Verified repository fact | Implication |
|---|---|
| `package.json` has React, Vite and Node built-in test runner; no browser automation package | browser runner must be selected and added in a separate implementation PR |
| `vite.config.js` only installs React plugin | no current proxy or local endpoint routing |
| `src/config/api.js` hardcodes production Worker and map asset origins | local browser currently targets production unless the frontend endpoint boundary is changed |
| `bot/wrangler.toml` contains production D1 ID and one-minute cron | must never be reused as the QA config |
| `tests/database-initialization.test.js` uses a hand-written D1 stub | verifies initialization call sequences, not SQLite/D1 SQL semantics |
| service tests often use hand-written D1 stubs | useful for unit logic, not proof of full schema/query integration |
| Worker composition imports real Telegram helpers | local adapter boundary is required; a fake token alone does not prevent external fetch |
| `bot/schema.sql` is a partial base schema | bootstrap must apply it first, then current initializers/migrations |

## 3. Runtime components

### 3.1 Frontend QA server

Use a distinct QA command/profile. The local profile must require explicit values for:
- API origin, e.g. `http://127.0.0.1:8787`;
- map asset origin, e.g. a second local static server;
- test mode marker used only by the build/dev process, not by a client-controlled request header.

Use the canonical QA-1 proposal names `VITE_VOX_QA_PROFILE`, `VITE_VOX_API_BASE` and `VITE_VOX_MAP_ASSETS_BASE`. These remain proposed variables, not current configuration. If Vite environment variables are used, they are public browser values and must contain no secrets.

Fail-closed checks:
- local profile rejects any API/map origin not in the local allowlist;
- production build rejects localhost origins;
- production defaults remain unchanged;
- mixed local API + production map (or vice versa) is rejected;
- the app never silently falls back to production when a local endpoint is unavailable.

### 3.2 Worker QA runtime

Use a separate Worker entrypoint/configuration, not `bot/wrangler.toml`. The entrypoint must be built on the QA-3 shared composition seam; a thin wrapper around the production Worker fetch export is prohibited because real Telegram dependencies are already bound at module initialization.

Requirements:
- bind only a local D1 emulator/persistence directory;
- omit all cron triggers;
- load no production secrets or remote D1 identifiers;
- initialize only the disposable local database;
- expose the same route behavior and server-side authorization contract as production;
- use explicit local Telegram/media adapters;
- provide a startup guard that refuses to start when the selected profile is ambiguous or production-bound.

The local adapter must be selected by the local Worker composition, not by request headers, query parameters, fixture values or frontend state. Production Worker must not have a client-selectable test mode.

### 3.3 Local D1 and bootstrap

For every clean capture environment:
1. create/reset a disposable local D1 database;
2. apply `bot/schema.sql` as base schema;
3. run current database initializers and migrations;
4. verify required tables, columns, indexes, triggers and schema versions;
5. seed synthetic fixture groups;
6. run integrity assertions;
7. take a clean snapshot or use a deterministic reset procedure.

Do not run schema bootstrap against an existing non-empty database. Do not seed before migrations. Do not use a copy of production data.

### 3.4 Worker composition and route side-effect boundary

The current production Worker is not safely reusable as a QA runtime by wrapping its exported `fetch`: it binds real Telegram functions into module-level services, constructs the production router and scheduler, and exports both `fetch` and `scheduled`. The QA entrypoint must be a separate explicit composition root with injected local adapters and a deliberately reduced route surface; do not import/re-export the production Worker default object.

The route audit also confirms that GET does not imply read-only behavior:
- `GET /api/health` calls Telegram `getMe` when a token is configured;
- `GET /api/events` purges expired event/reminder rows;
- `GET /api/telegram-sticker` performs Telegram file lookup and download;
- `GET /api/screenshots/:id` can call Telegram on a media-cache miss.

Other high-risk paths include screenshot upload/moderation (Telegram media, message refs, keyboard edits/deletes and notifications), `POST /api/map` (D1 cleanup plus GitHub release/asset/workflow calls), the public webhook, and the scheduled handler. See QA-3 §7.4 for the route evidence register. These routes must be locally adapted, explicitly excluded, or invoked only through a private deterministic fixture harness. Route policies and tests must be based on actual call chains, not HTTP verbs.

### 3.5 Telegram and other external integrations

The QA-3 source sweep has identified outbound boundaries beyond Telegram: Minecraft profile/skin providers (PlayerDB, Ashcon, MCProfiles, Minecraft Services, Mojang, Session Server, GeyserMC and mc-heads), GitHub Releases/map-pipeline API operations, Google Fonts, and frontend map/screenshot/sticker asset requests. See the evidence register and source SHAs in `QA_03_TELEGRAM_MEDIA_NOTIFICATION_ADAPTER_CONTRACT.md` §7. This register is explicitly partial; do not treat it as a complete allowlist. Finish the repository-wide trace across production source, styles, HTML, configuration and build assets before Gate 3 can pass.

Local adapter contract:
- message sends are recorded to a local test outbox;
- callback query answers and markup updates return deterministic fake success/failure;
- upload endpoints accept fixture bytes but do not transmit them;
- `getFile` returns a deterministic local asset reference;
- file downloads resolve only to local fixture files;
- notification delivery records recipients and message type without sending;
- any unexpected external fetch fails immediately.

Use synthetic signed init data and a local-only fake BOT_TOKEN with the existing verifier. No unsigned test identity or client role override.

### 3.5.1 Production transport wiring and QA exclusions

The focused composition trace found four distinct Worker outbound families:
- Telegram JSON/multipart/file helpers call global fetch directly; the production Worker imports them and passes them into service factories. QA can bind local semantic fakes only through a separate composition root.
- Skin/profile provider lookup calls global fetch directly in the production skin service; profile-related factories receive the skin-sync function as a dependency. QA must inject a deterministic local skin adapter and must not import the production provider module.
- GitHub map publication calls global fetch directly and its current service factory has no injected transport. The QA router must exclude or replace POST /api/map; a wrapper around production Worker fetch is not an adequate boundary.
- The map-read factory accepts fetchImpl but production composition omits it, leaving the global fetch default active. It follows redirects from the D1-stored URL and performs legacy-key cleanup DML. Baseline capture must use a separate local map fixture reader.

Existing unit tests that replace globalThis.fetch or inject map-reader fetchImpl are contract tests, not network security proof. The QA runtime still requires process/container-level default-deny egress, redirect containment and explicit local adapters.

### 3.6 Map and media fixtures

Map fixtures should include a small deterministic Deep Zoom set:
- manifest;
- preview;
- at least one valid tile at each required zoom level;
- a known missing-tile/error fixture.

Media fixtures should include:
- screenshot thumbnails and full-size images;
- award/sticker image;
- visual catalogue artwork;
- event cover.

Assets must be synthetic or approved project assets. Do not copy private user screenshots or Telegram-hosted personal media into the repository fixture set.

## 4. Browser runner

### Recommendation: evaluate Playwright first

Playwright is the first candidate because one runner can capture screenshots, inspect DOM geometry, record console/network failures, set viewport/DPR/timezone/reduced motion and exercise interactions. It is not currently installed; this is a recommendation, not a claim of existing capability.

Before adoption, confirm:
- supported Node 22 version;
- Chromium installation strategy in CI and local Windows environment;
- reproducible font rendering;
- no browser auto-update drift in baseline runs;
- artifact size and retention;
- compatibility with Telegram WebView-specific limitations.

Desktop Chromium screenshots are E3 evidence for a controlled browser environment. They do not replace manual E5 checks on Telegram Android WebView or TalkBack.

## 4.1 Handler-level side-effect and initializer integration

The current core handler findings are maintained in QA-3 §7.4.1. The QA runtime plan must treat these as separate boundaries:
- schema initialization/migrations (explicit bootstrap only);
- domain-row initialization (preferences, user currency, city treasury, marker defaults);
- maintenance/reconciliation (event purge, category cleanup, orphan-owner repair, username propagation);
- background provider work (Minecraft skin APIs);
- media/notification transport (Telegram screenshot and sticker paths).
- request-scoped deferred work registered through `ctx.waitUntil` (profile owner repair/skin refresh, direct screenshot subscriber notifications, and purchase banker/manager notifications);

Do not implement the QA runtime by wrapping the production handlers and hoping browser egress blocking catches every effect. The separate composition root must either inject a local implementation for a dependency or omit the route. Baseline capture must use pre-seeded, stable fixtures and fail on unexpected D1 mutations, scheduled tasks or outbox events.

For every request-scoped `waitUntil` task, the harness needs a deterministic execution-context double that records the exact promise at registration and exposes an explicit drain barrier. Drain all registered promises before comparing D1 snapshots, checking the outbox or tearing down fixtures. Intercept dependencies before the task is created (registration happens after promise creation); do not assume observing `waitUntil` alone prevents side effects. Exercise the no-context fallback too, because those tasks are awaited inline. The current confirmed call sites and their effects are catalogued in QA-3 §7.4.5. A synthetic purchase scenario must separately assert the already-committed debit, inventory grant and spend journal before draining the banker/manager notification task; passive baseline capture must never invoke `POST /api/customization/purchase`.

The `waitUntil` drain barrier does not replace ordinary request completion. Nested operations written as `await task().catch(logError)`, `await Promise.all(...)` or `await Promise.allSettled(...)` remain part of the handler's awaited call graph. The route promise must settle before baseline assertions; fake adapters must still capture these effects, and caught errors must not be interpreted as proof that no D1 mutation or outbound attempt occurred. See QA-3 §7.4.6 for the current service examples.

## 4.2 Map and treasury read-path boundaries

The current map read service deletes legacy map keys from D1 and fetches the published GitHub asset URL, following redirects. The treasury read route initializes missing balance rows. Both findings are documented in QA-3 §7.4.1.

The future QA runtime must provide a local map fixture reader (or omit the route), perform legacy cleanup only during an explicit disposable-D1 bootstrap step, and pre-seed treasury/currency rows before baseline capture. The Worker-side outbound guard must cover upstream redirects; browser-only network interception is insufficient.

## 4.3 Administrative and mutation-route isolation

QA-3 §7.4.2 records handler-level findings for admin users, inspectors, territory roster and ownership, manager voting, treasury, customization purchases, awards and achievement rechecks.

The QA composition must be an explicit allowlist:
- enable only local reads and deliberately selected synthetic mutations;
- exclude `/api/admin/users` list from baseline because it repairs ownership, synchronizes the directory and purges legacy users;
- inject fake Telegram and skin-provider adapters for any opted-in admin/notification scenario;
- keep financial, purchase, achievement-recheck, account deletion and territory deletion paths disabled during baseline capture;
- capture all outbound attempts into a local outbox and fail on any unrecognized transport call;
- require a scenario manifest naming actor, target fixture IDs, expected row changes, outbox events and cleanup.

Do not expose a production service route merely because its UI is included in a screenshot. Route inclusion follows proven isolation, not screen visibility.

## 4.4 Diagnostics and publishing route policy

The handler trace in QA-3 §7.4.3 distinguishes safe diagnostics from outbound health and publishing operations:
- D1 diagnostics can be a read-only main-inspector fixture route and must not invoke initializers;
- health is offline-safe only with a fake Telegram `getMe` adapter or route omission;
- map publishing is disabled entirely in QA, with no GitHub secrets or outbound access;
- global settings, FAQ and home-feature reads run initializers, so bootstrap them explicitly;
- catalogue mutations may scan every approved territory and issue achievement notifications, so keep them out of baseline capture.

## 4.5 City membership and visual-equipment isolation

Do not let baseline capture invoke production maintenance through `GET /api/customization`: the full response path can initialize personal/city balances, delete orphan customization categories, compact category ordering and initialize/repair a city marker; `lite=1` still initializes missing balances. Seed all of these states directly in disposable D1, and exercise each maintenance behavior only in named synthetic tests.

Membership changes must be opt-in synthetic scenarios. Their dependency boundary includes Telegram notifications/callback edits, recruitment cleanup, visual-equipment reconciliation and achievement evaluation. The local composition must fake or omit each dependency and record every attempted notification.

## 4.6 Event, feedback and webhook isolation

The baseline route set must not call the production `GET /api/events` handler because it purges expired events/reminders before reading. Use pre-seeded non-expired event fixtures and a QA read composition with no purge capability.

Event creation, rating/comment writes, replies, inspector-rating requests and approval callbacks require the local Telegram outbox and explicit synthetic actor fixtures. Preserve role checks, one-comment quota, rating quota, account-generation/idempotency and nickname snapshots.

Do not expose `POST /api/webhook` publicly in QA and do not export/bind `scheduled`. Test callback and scheduler task functions through internal fixture harnesses with fake transports and deterministic clock only.

The 30 December 2026 static async-pattern sweep covered all 71 tracked JS/TS files under `bot/src`. It found no additional direct `ctx.waitUntil` call sites beyond the three request paths listed in QA-3 §7.4.5, and no timer API use in that source tree. This is bounded source evidence, not proof against aliases, dynamic scheduling, dependency internals or code outside `bot/src`. The QA composition must still register/drain the three known deferred producers, await each request promise, capture awaited failure-tolerant effects, and independently omit the production `scheduled` export and cron.

## 4.7 Network-origin containment and dynamic asset validation

Build the QA network boundary from the QA-3 §7.6 source inventory. The browser composition must use a local Telegram WebApp shim, local fonts, local map manifest/preview/tiles, local avatars and local screenshot/sticker/event-image bytes. Intercept exact origins and deny unknown origins; do not use broad wildcard allowlists.

Validate every dynamic media sink before it reaches `img.src`, `video.src` or a preload: manifest preview URL, tile URL template, territory marker URL and profile skin URL. Keep event `page_url` as explicit user navigation and disable that action during baseline capture.

The Worker must have an independent default-deny outbound boundary covering Telegram, skin providers and GitHub. Do not rely on browser interception. The production map reader follows redirects from a D1-stored URL; QA must use a local fixture reader and never contact that production path. Every redirect in any future provider adapter must be checked against its exact-origin policy.

## 4.8 Test coverage boundary and separate QA security tests

The current test suite has useful feature-level fetch stubs, but no repository-wide browser/Worker egress proof. Preserve production behavior tests: Telegram tests assert Telegram endpoint contracts, skin tests assert provider fallback, the map reader test expects redirects to be followed, and frontend asset tests preserve Google Fonts. Do not mutate those tests to simulate the future local QA runtime.

Add a separate QA security test layer during implementation: browser exact-origin interception, Worker default-deny egress, redirect rejection, dynamic URL sink validation, production-origin absence from QA output, and fail-closed fixture behavior. The root package/CI currently has no browser runner or network interception dependency; dependency selection belongs to the separately approved QA implementation slice.

## 4.9 Stateful administrative GET isolation

Exclude `GET /api/admin/users` from baseline capture: the production handler performs owner repair, directory sync, legacy removed-user deletion and may award achievements/send Telegram notification. Seed its synthetic baseline response state directly in disposable D1. Exercise repair and cleanup separately with explicit mutation snapshots and fake Telegram outbox. Do not change production GET semantics as part of this QA work.

## 5. Capture orchestration

A future runner should expose one explicit command that:
1. validates the selected QA profile;
2. verifies local D1 identity and local persistence path;
3. resets and bootstraps the disposable D1;
4. seeds one fixture pack;
5. starts local Worker;
6. starts Vite QA server;
7. starts local map/media server;
8. installs browser network deny rules for production domains;
9. verifies all required origins are local;
10. launches browser with fixed viewport and environment;
11. navigates to the requested screen/state;
12. captures screenshot, DOM geometry, console, failed requests and request-origin log;
13. shuts down processes;
14. preserves only sanitized artifacts and a manifest.

If any process cannot be positively identified as local, the command must stop before opening the browser.

## 6. Fixture packs and screen coverage

Do not load one giant world fixture for every capture. Use small independent packs:

| Pack | Screens | Minimum synthetic data |
|---|---|---|
| `territory-map` | Core 01 | approved territories, coordinates, owner/resident relation, marker types, map manifest |
| `territory-detail` | Core 02 | normal + government territory, both ratings, awards, approved screenshots, residents, review and reply |
| `profile-user` | Core 03 | identity, inventory, preferences, treasury display state, resident/manager relation |
| `profile-inspector` | Core 03 | inspector and main-inspector states, admin data needed by actual panels |
| `visual-catalogue` | Core 04 | empty/populated catalogues, owned/unowned items, tags/colors, deterministic artwork |
| `events-feed` | Core 05 | upcoming/past events, cover, reminder states, creator/admin access |
| `error-empty` | Core 01–05 | only source-confirmed empty/error/loading states |

Each pack must declare:
- fixture version;
- synthetic user IDs;
- territory IDs;
- role derivation rows;
- required schema version;
- frozen clock/timezone;
- seed/reset function;
- expected request list;
- expected external-call list (must be empty except local stub calls).

## 7. Geometry and screenshot evidence

For every capture save:
- commit SHA and fixture version;
- runner/browser version;
- viewport width/height, DPR and orientation;
- locale, timezone, color scheme and reduced-motion;
- screen ID, state ID and synthetic role;
- screenshot;
- DOM bounding boxes for stable screen regions and controls;
- computed styles for typography, color, radius, border, spacing and visibility;
- console errors and failed requests;
- request-origin audit.

Compare only captures with matching environment metadata. Do not use screenshot pixel diffs as the sole acceptance criterion. Geometry invariants and interaction outcomes are separate checks.

## 8. Suggested implementation PR sequence

| PR | Scope | Acceptance gate |
|---|---|---|
| QA-1 | Frontend endpoint config boundary + tests | production defaults unchanged; local/production mixing rejected |
| QA-2 | Separate local Worker config + disposable local D1 bootstrap/verifier | no remote D1, no cron, deterministic reset; no browser-facing Worker routes yet |
| QA-3 | QA composition seam + Telegram/media/notification adapter boundary + fetch-only QA entrypoint | no external egress; production entrypoint cannot select fake adapters |
| QA-4 | Synthetic signed auth and fixture packs ([contract](./QA_04_LOCAL_AUTH_AND_ROLE_FIXTURES_CONTRACT.md)) | existing verifier used; role derived server-side; all fixtures synthetic |
| QA-5 | Local map/media assets and network deny checks | no production map or Telegram request |
| QA-6 | Playwright runner and E3/E4 artifacts | repeatable captures for one pinned commit |
| QA-7 | Telegram Android WebView/TalkBack manual report | E5 evidence attached |

Each PR must be small, independently reviewable and reversible. Do not combine endpoint routing, Worker composition, database bootstrap, fixtures and browser runner into one large change.

## 9. Stop conditions

Stop before any runtime capture if:
- local config is not explicitly selected;
- local D1 cannot be distinguished from remote D1;
- production BOT_TOKEN or any production secret is present;
- test auth bypasses signature verification;
- a client-controlled field can select a role or fake adapter;
- Worker egress to Telegram or another external host is not blocked;
- cron/scheduled handler can execute;
- map or media requests can fall back to production;
- fixture seed/reset can touch shared data;
- browser artifacts could contain real user data or signed init data.

## 10. Current readiness

| Component | Status |
|---|---|
| Frontend endpoint isolation | not implemented |
| Local Worker config/entrypoint | not implemented |
| Disposable local D1 bootstrap | not implemented |
| Telegram/media adapters | not implemented |
| Synthetic signed auth fixtures | not implemented |
| Map/media fixture server | not implemented |
| Browser runner | not installed |
| E3/E4/E5 | pending |

**Conclusion:** continue with documentation and design review only. Runtime implementation requires a separate explicit decision. Existing screen geometry, order, modes, controls and behavior remain protected.

### 10.1 Source-level asynchronous lifecycle inventory

A scan of all 71 tracked JavaScript/TypeScript files under bot/src on the current main tree found no request-context waitUntil sites beyond the three documented routes (POST /api/me, POST /api/screenshots, POST /api/customization/purchase), and no additional timer API, queueMicrotask or Promise-constructor patterns. The production Worker has a separate scheduled entrypoint; it must not be exported by the QA Worker or run through a cron.

The scan also identified awaited, failure-tolerant follow-ups and cached initialization/cleanup promises. These remain part of the request lifecycle: await request completion, capture D1 and outbound effects, and do not infer safety from catch logging. In particular, map-read legacy-storage cleanup mutates D1 before returning map data and must be bypassed by baseline fixtures.

This is a bounded source-pattern result, not runtime proof or a complete transitive call graph. It does not authorize implementation and does not replace fake adapters, deterministic deferred-task draining, scheduled-entrypoint exclusion or Worker-side default-deny egress.

### 10.2 Frontend timer and upload transport boundary

The production frontend contains periodic and delayed work that the browser QA runtime must control with a deterministic clock: territory-list refresh, event-list refresh (60 seconds), event countdown refresh (15 seconds), profile refresh (60 seconds), user-settings refresh (15 seconds), customization discount refresh (15 seconds), territory rating countdown (1 second), toast/notice timers, settings-save debounce, and global-setting expiry timers. Visibility listeners and component cleanup must be exercised so intervals do not survive navigation or leak into later captures.

WorldMapUploadPanel uses XMLHttpRequest rather than fetch for POST /api/map. It reports upload progress, applies a 10-minute timeout, handles network errors and abort, then polls the map-assets manifest every five seconds for up to 25 minutes. It stores a pending map version in localStorage to resume publication checks after a later app open. Browser request containment must therefore intercept both fetch and XMLHttpRequest. QA must replace map upload/publication with a synthetic local adapter and deterministic local manifest/preview fixtures; never trigger a production map publication during baseline capture.

The QA browser clock must support controlled advancement of timers and polling. Baseline scenarios should freeze or explicitly advance periodic refreshes, while dedicated tests verify countdowns, upload progress, timeout/abort, publication resume, visibility handling, cleanup on unmount and serialized marker/award mutation queues. Preserve production behavior; this is a test/runtime boundary, not permission to change application timers.



Additional timeout/retry classification: Telegram Bot API JSON/multipart/file fetches, Geyser skin lookup and GitHub release/asset operations use per-fetch `AbortSignal.timeout` signals. Preserve those signals in fake adapters; timeout is not a rollback guarantee. Event reminder retry is persisted in D1 (five-minute stale-claim lease, exponential delay capped at 30 minutes, terminal failure after eight attempts). Exercise it with deterministic time and a fake outbox, never wall-clock sleeps or cron. TGS decompression, achievement re-evaluation and JPEG parsing loops are bounded request work, not detached jobs.

## QA-4 — Local auth and role fixtures

See [QA_04_LOCAL_AUTH_AND_ROLE_FIXTURES_CONTRACT.md](./QA_04_LOCAL_AUTH_AND_ROLE_FIXTURES_CONTRACT.md) for the source-verified Telegram WebApp HMAC flow, synthetic signed-init-data requirements, server-derived application roles and territory relationships, negative authorization matrix, and acceptance gates. This is a contract only: no signer, fixtures, auth bypass, code, secrets or runtime were added.


## QA-5 — Local map, media and network isolation

See [QA_05_LOCAL_MAP_MEDIA_AND_NETWORK_ISOLATION_CONTRACT.md](./QA_05_LOCAL_MAP_MEDIA_AND_NETWORK_ISOLATION_CONTRACT.md) for the source-verified map/Deep Zoom, screenshot, event-cover, visual-image and sticker asset paths; local fixture registry; browser exact-origin allowlist; Worker default-deny egress requirements; and acceptance matrix. QA-5 is contract only. No fixture assets, adapters, servers or network guards have been implemented.

## QA-6 — Browser automation and visual regression

The browser runner contract is documented in [QA_06_BROWSER_AUTOMATION_AND_VISUAL_REGRESSION_CONTRACT.md](./QA_06_BROWSER_AUTOMATION_AND_VISUAL_REGRESSION_CONTRACT.md). It depends on QA-1—QA-5 and defines deterministic browser profiles, the viewport/state matrix, semantic locators, E3 screenshot artifacts, E4 geometry measurements, diff approval, egress/console gates, cleanup and deferred CI integration. This is not a runtime implementation or dependency approval.

## QA-7 — Implementation sequence and gates

See [QA_07_IMPLEMENTATION_ROADMAP_AND_EXECUTION_GATES.md](./QA_07_IMPLEMENTATION_ROADMAP_AND_EXECUTION_GATES.md) for the ordered implementation slices QA-1 through QA-6, dependency graph, evidence gates, stop conditions, rollback and the explicit block on visual implementation until E3/E4 and E5 are complete. QA-7 is documentation-only; it does not authorize implementation.

## QA-1 implementation preflight

See [QA_01_IMPLEMENTATION_PREFLIGHT.md](./QA_01_IMPLEMENTATION_PREFLIGHT.md) for the refreshed source inventory and Stage 0 readiness result. PR #284 is now reconciled with current main, CI passed, and the endpoint inventory was repeated against the reconciled source. QA-1 implementation remains blocked until the local-only Worker/D1 command path and disposable-D1 proof exist, the preliminary threat model and rollback plan are reconciled against the final QA-2/QA-5 topology, and the implementation PR is explicitly approved.

### 4.7.1 HTML, CSS, static resources and dependency review

QA-5 §3.11 records the 30 December 2026 pass over the tracked repository tree. The local browser must not load the production Telegram bootstrap (telegram.org) or Google Fonts stylesheet/font hosts (fonts.googleapis.com and fonts.gstatic.com); use local Telegram WebApp and font fixtures. The reviewed frontend CSS contains no additional external CSS imports or URL resources. Preserve expected bundled assets and local data:/blob: preview flows.

No tracked service-worker script or web manifest was found in the repository snapshot, but the browser runner must still block service workers and start with a clean cache/storage context. Verify the generated dist output and actual local CSP at runtime. Production HTTP CSP headers remain unknown until the deployed response is inspected.

Root package.json has no tracked npm lockfile and CI currently uses npm install. Treat package installation as build-time network activity, separate from browser/Worker runtime egress. Do not modify the production dependency manifest or introduce a lockfile within this documentation-only audit. The bot/wrangler.toml production D1 binding and cron remain prohibited in QA; create a separate local config.

