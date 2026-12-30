# QA-7 — Implementation Roadmap & Execution Gates

**Дата:** 30 декабря 2026  
**Статус:** sequencing and governance contract / documentation only.  
**Зависимости:** QA-1—QA-6, Local Visual QA Runtime Implementation Plan, Visual Regression Baseline, Baseline Capture Runbook, Shared Component Implementation Roadmap.

> QA-7 переводит уже подготовленные контракты в проверяемую последовательность будущих технических работ. Он не разрешает реализацию сам по себе. Каждый этап ниже требует отдельного PR, review и прохождения gate. До этого момента production application и интерфейс не меняются.

## 1. Назначение

QA-1—QA-6 определяют отдельные технические границы: frontend endpoints, Worker/D1, Telegram/media adapters, auth fixtures, map/media/network isolation и browser automation. QA-7 задаёт порядок их внедрения, зависимости, доказательства и stop conditions.

Главный результат — безопасно получить первый воспроизводимый E3/E4 baseline, не обращаясь к production services, а затем провести обязательный E5 manual QA. Только после этого можно рассматривать отдельные визуальные implementation PR.

## 2. Неприкосновенные инварианты

На всех этапах сохраняются:
- текущие production API и map-assets origins, production Worker configuration и D1 binding;
- существующие API contracts, request payloads, authentication, server-derived roles and permissions;
- все пользовательские сценарии, режимы, состояния и доступные действия;
- структура экранов, порядок, расположение и геометрия элементов;
- размеры, hit areas, scroll behavior, modal lifecycle and responsive behavior;
- текущие бизнес-правила, финансовые операции, роли, данные и side effects.

Не допускаются:
- запуск визуальных тестов против production Worker/D1, Telegram Bot API, GitHub map storage или внешних media origins;
- реальные пользовательские данные, Telegram IDs, bot tokens или production secrets в fixtures/logs/artifacts;
- unsigned test auth, client-controlled role overrides или request-based QA switches;
- production fallback при сбое local endpoint;
- blanket screenshot baseline updates;
- массовые component migrations и изменение layout ради удобства тестов.

Любое изменение защищённого инварианта — отдельный finding и отдельное явное согласование до реализации.

## 3. Dependency graph

Порядок не является произвольным:

1. **QA-1 — Frontend endpoint boundary:** нужен до запуска frontend в QA profile.
2. **QA-2 — Local D1/bootstrap foundation:** создаёт отдельную local Worker config и disposable D1 bootstrap/verifier; до QA-3 не запускает browser-facing Worker routes.
3. **QA-3 — Worker composition + Telegram/media/notification adapters:** создаёт QA entrypoint через explicit dependency injection и блокирует реальные side effects; никакой thin wrapper над production Worker не допускается.
4. **QA-4 — Synthetic auth and role fixtures:** требует local runtime composition и adapter boundary; использует настоящую server-side auth verification.
5. **QA-5 — Local map/media and egress isolation:** закрывает оставшиеся внешние assets/fetch paths и проверяет network boundary.
6. **QA-6 — Browser runner:** запускается только после доказанного readiness всех QA-1—QA-5.
7. **E3/E4 baseline run:** первая runtime evidence capture; не заменяется архивом E1 или source audit E2.
8. **E5 manual QA:** Telegram Android WebView, device behavior, TalkBack and touch.
9. **Visual implementation PRs:** только после утверждения baseline и конкретного screen/component scope.

QA-1 и QA-2 могут проектироваться независимо, но integration run blocked until both are complete. QA-3 must be in place before any browser flow that can reach Worker routes with external side effects. QA-4/QA-5 must be complete before broad role/state coverage.

## 4. Implementation stages and PR slices

### Stage 0 — Revalidation and implementation preparation

**Purpose:** ensure implementation starts from current branch/source, not stale audit assumptions.

Work:
- re-fetch all relevant source and current PR #284/#285 state;
- check whether PR #284 changes have already landed or superseded any accessibility work;
- verify current package manager, lockfile, Node and Wrangler versions;
- refresh source hashes for every touched file;
- review exact Wrangler local D1 capabilities and current migration/initializer behavior;
- keep the preliminary touched-file boundary, threat model and rollback plan in §14 of the QA-1 preflight current, then reconcile them against the final QA-2/QA-5 ports and command path during implementation review before coding.

**Gate 0:** source snapshot and PR dependency are current; scope and ownership are explicit; no production resource is in the proposed command path. PR #285 remains stacked on the open PR #284; preserve that dependency and do not rewrite #285 base or history as a shortcut.

### Stage 1 — QA-1 frontend endpoint boundary

**PR slice:** endpoint resolver, explicit local QA mode, configuration validation and unit/build tests only.

Must prove:
- production defaults remain byte-for-byte equivalent in effect;
- local profile requires both exact local endpoints;
- mixed local/production pairs, unknown hosts/ports, malformed URLs and ambiguous config fail closed;
- no local failure falls back to production;
- production bundle cannot include local QA origins/markers;
- no UI, layout, route payload or business behavior changes.

**Gate 1 evidence:** resolver tests, production/local build matrix, generated bundle inspection, negative configuration logs with no secrets.

**Stop:** any production default drift, silent fallback, client-controlled mode selection or build output containing QA-only values.

### Stage 2 — QA-2 local D1 and bootstrap foundation

**PR slice:** isolated Wrangler config, pinned local tooling, disposable DB bootstrap/reset and schema verifier. This stage does not start browser-facing Worker routes; the runnable QA entrypoint depends on the QA-3 composition seam.

Must prove:
- production Wrangler config and production Worker entrypoint are untouched;
- local QA config has no cron and binds only the disposable local D1;
- local DB is created fresh and cannot use remote/production D1;
- bootstrap is base schema → current initialization/migrations → schema verification → fixtures;
- initializer cache behavior is deterministic for each disposable env/database;
- reset refuses ambiguous or non-empty/shared targets;
- no production secrets, IDs or GitHub map variables are loaded.

**Gate 2 evidence:** clean bootstrap log, schema inventory/version assertions, reset/seed tests, negative production-ID/remote-mode checks.

**Stop:** remote binding, production ID, cron, production secrets, shared DB mutation or incomplete schema verification.

### Stage 3 — QA-3 Worker composition and external side-effect adapters

**PR slice:** explicit Worker composition boundary, runnable QA-only fetch entrypoint, local Telegram transport, notification outbox, media adapter and call-site tests.

Must prove:
- production composition continues to use the existing production integrations;
- QA entrypoint is wired only to the shared composition seam and exports fetch only, with no scheduled handler or cron;
- QA composition selects local adapters structurally, never via request/client state;
- no route can bypass the adapter through direct fetch/import;
- Telegram sends, callback answers, uploads and notifications are recorded locally;
- local media fixture lookup never calls Telegram, GitHub or external Minecraft/media providers;
- scheduled handler and public webhook are excluded from QA runtime;
- complete router dispatch inventory is present in QA-3 §7.3 for every method/path branch in the audited router blob; each entry has a conservative QA policy (local read, synthetic-only local write, adapter/exclude, or deny-by-default);
- all role-sensitive routes map to the synthetic actor and relationship matrix in QA-4; all media routes map to QA-5 fixture/egress policy;
- QA router is a narrow explicit allowlist, not the production router with deny conditions layered on top;
- no route is assumed read-only solely because its HTTP method is GET; QA policy and tests reflect actual D1 and outbound effects;
- unexpected external fetch fails at the Worker/network boundary, including Minecraft profile/skin providers and GitHub map-publishing APIs.

- Telegram helper functions use global fetch directly but are passed as semantic dependencies to service factories; QA composition must bind local fakes and must not import the production Worker entrypoint.
- Skin lookup uses global fetch inside the production skin service; the production composition passes the skin-sync function into profile services, so QA must supply a deterministic local skin adapter and avoid importing provider lookup code.
- Map publishing uses global fetch inside a factory with no fetch injection seam; `POST /api/map` is excluded/replaced in QA unless a separate reviewed transport seam is introduced.
- Map read exposes `fetchImpl = fetch`, but production composition omits it and therefore uses global fetch; it follows D1-stored URLs with redirects. Baseline QA must use local map fixtures, not the production proxy.
- Unit tests that stub `globalThis.fetch` or pass a map-reader `fetchImpl` prove service request contracts only; they do not prove Worker/container egress denial.

**Gate 3 evidence:** completed production-source outbound-call inventory (Telegram, Minecraft profile/skin providers, GitHub map publishing, frontend map/screenshot/sticker and font origins), adapter contract tests, outbox assertions, forbidden-egress tests. QA-3 §7 contains the current partial outbound source inventory and a complete dispatch-branch inventory for router blob `cd1823d38a8edc22e99f365c78283330a5654797`; Gate 3 cannot pass until the remaining production source/styles/config/build-asset trace is complete, every active origin is classified, and route-level negative tests prove that no path bypasses the QA adapters.

**Stop:** any unmocked external call, client-controlled adapter switch, production integration imported into QA composition without an enforced boundary, or real notification/upload.

### Stage 4 — QA-4 auth and role fixtures

**PR slice:** deterministic local signer/fixture generator, synthetic actor seed data and authorization integration tests.

Must prove:
- synthetic initData uses the existing Telegram HMAC verifier and local-only fake BOT_TOKEN;
- auth_date and hash checks remain production-equivalent;
- role is derived server-side from synthetic identity and local DB;
- application role and territory relationships remain distinct;
- fixtures cover only real supported role/state combinations;
- negative authorization cases reject unauthorized actions;
- no real Telegram IDs, production tokens or unsigned test bypass exist.

**Gate 4 evidence:** deterministic signer tests, actor matrix, positive/negative route authorization tests, fixture reproducibility.

**Stop:** bypassed HMAC verification, client-set role, role escalation, fixture identity collision with production or policy changes.

### Stage 5 — QA-5 map/media/network isolation

**PR slice:** local map asset fixture server, local media fixture adapters, path/content validation and network egress enforcement.

Must prove:
- manifest, preview, tiles and missing-tile cases resolve locally;
- screenshot, sticker, visual artwork and event cover fixtures are deterministic;
- no fixture stores production URLs or Telegram file IDs;
- path traversal, invalid MIME/signature, redirect and hash mismatch cases fail safely;
- browser exact-origin allowlist and Worker default-deny egress both operate;
- blocked forbidden requests are test failures, not successful isolation passes;
- service worker and cache state cannot retain external assets.

**Gate 5 evidence:** fixture integrity tests, route/network logs, redirect/path negative tests, Worker egress denial proof.

**Stop:** any successful or attempted unapproved external request, production-origin fixture, unsafe redirect or path escape.

### Stage 6 — QA-6 browser runner

**PR slice:** one pinned browser automation framework after evaluation, deterministic launch orchestration, semantic locators, screenshot/geometry capture and report generation.

Must prove:
- runner starts only after readiness gates 1–5;
- pinned browser/Node/OS, locale, timezone, theme, clock, DPR and fixtures are recorded;
- viewport matrix includes 320×700, 360×800, 390×844 and 844×390;
- screen/state coverage maps to existing Core Screen 01–05 contracts;
- missing fixture coverage is reported NOT COVERED, never PASS;
- E3 screenshots and E4 geometry are separate artifacts;
- visual baseline updates require human approval;
- console, page errors, request failures and forbidden origins are recorded;
- cleanup always stops local services and destroys disposable D1.

**Gate 6 evidence:** clean end-to-end runner execution against local fixtures, artifact manifest, screenshot/diff bundle, geometry report, no external egress, successful cleanup.

**Stop:** production endpoint detected, nondeterministic fixture, ambiguous locator, silent retry masking a failure, missing cleanup or any external request.

### Stage 7 — First E3/E4 baseline capture

**PR slice:** baseline artifacts and state/viewport manifest only; no visual changes.

Capture:
- Core Screens 01–05 and the source-backed states available in fixtures;
- all four canonical viewport profiles;
- required role variants only where current UI behavior differs;
- full-screen screenshots and focused modal/component captures;
- geometry measurements for agreed key elements;
- browser, build, commit, fixture and environment metadata.

**Gate 7 evidence:** reviewer can reproduce the run from the documented command and manifest; all artifacts are redacted; E3/E4 status is updated only for successfully captured cases.

No existing archive screenshot may be silently replaced. E1 historical screenshots remain preserved as separate evidence.

### Stage 8 — E5 manual Telegram WebView and accessibility QA

**PR slice:** manual test evidence and issue list; no layout change by default.

Test:
- target Android devices and Telegram/WebView versions;
- portrait/landscape, keyboard, safe areas and Android Back;
- touch hit areas and gestures;
- TalkBack accessible names, roles, state announcements and focus order;
- modal open/close lifecycle and scroll restoration;
- role-specific states with synthetic/local fixture accounts where possible.

**Gate 8 evidence:** device/browser versions, exact test steps, pass/fail, screenshots/video where appropriate, reproducible defects and unresolved risks.

Automation pass does not replace E5. A failed manual check blocks approval of the affected screen/component.

### Stage 9 — Visual implementation readiness

Only after Gates 0–8:
- choose one screen/component scope from the existing approved specifications;
- state the visual problem and intended treatment;
- attach current E3/E4 baseline and affected state matrix;
- list exact files and expected geometry invariants;
- define functional, visual, responsive and accessibility acceptance;
- create a small implementation PR with before/after evidence;
- keep shared-component migration separate from screen-specific changes.

**Gate 9:** explicit approval of the concrete scope and evidence plan. QA-7 itself is not that approval.

## 5. PR slicing and review rules

Recommended order and boundaries:

| Slice | Main deliverable | Must not contain |
|---|---|---|
| QA-1 implementation | frontend profile and endpoint validation | Worker, DB, UI redesign |
| QA-2 implementation | isolated local config + disposable D1 bootstrap/verifier | runnable Worker composition before QA-3, production config edits |
| QA-3 implementation | explicit QA Worker composition/entrypoint + local adapters and egress guard | auth bypass, UI changes |
| QA-4 implementation | synthetic signer and role fixtures | client role override, real identities |
| QA-5 implementation | local map/media assets and network isolation | production media fetch, UI changes |
| QA-6 implementation | browser runner and report | production-targeted browser tests |
| E3/E4 baseline | approved baseline evidence | visual redesign |
| E5 manual QA | device/accessibility evidence | unapproved layout changes |
| Visual PRs | one bounded screen/component scope | unrelated refactors or bulk migration |

Each PR must include:
- purpose, exact scope and non-goals;
- touched files and source references;
- dependency gates passed;
- commands executed and actual results;
- security/side-effect evidence;
- test artifacts and limitations;
- rollback instructions;
- explicit statement of any geometry/behavior changes (default: none).

Do not report a gate as passed based only on documentation, source-text tests or a mocked unit test where real integration behavior is required.

## 6. Cross-stage release gates

The visual QA runtime is ready only when all are true:
- production and local endpoint profiles are mutually exclusive and fail closed;
- local Worker has no scheduler and uses disposable local D1 only;
- Telegram/media/notification egress is locally adapted and externally denied;
- synthetic auth is cryptographically verified and roles are server-derived;
- map/media fixtures are local, validated and deterministic;
- browser runner uses pinned environment and captures E3/E4;
- all test artifacts are redacted and reproducible;
- teardown is reliable;
- E5 manual QA is recorded separately.

Any missing item means runtime is NOT READY. No partial environment should be presented as isolated.

## 7. Rollback and incident response

On any production access, unexpected external egress, real notification, production data mutation or secret exposure:
1. stop runner and all local processes immediately;
2. preserve redacted diagnostic logs without copying secrets;
3. discard the affected disposable DB and fixture state;
4. identify the call path and boundary failure;
5. add a negative regression test before retry;
6. rotate any credential only if there is evidence it was exposed, following repository secret-incident procedures;
7. do not continue to screenshot capture until the gate is re-passed.

For ordinary test regressions, revert the isolated implementation PR or disable the QA-only command. Never modify production defaults to make QA pass.

## 8. Current readiness snapshot

Latest revalidation (30 Dec 2026):
- QA-1 through QA-6 contracts and QA-7 roadmap exist; no runtime implementation is claimed.
- QA-3 enumerates all 85 dispatch-condition branches in the audited `bot/src/http/router.js` snapshot and assigns each a conservative QA policy. Handler-level side effects and the repository-wide source-visible network inventory are documented, including HTML/CSS/static resources and dynamic media sinks; runtime egress proof, generated-output inspection and dependency/platform behavior remain outstanding. Gate 3 is not passed.
- Playwright remains an evaluation candidate, not an installed dependency or final decision.
- E1/E2 evidence exists from the screenshot archive and source audit; E3/E4 runtime evidence is pending.
- E5 Telegram Android WebView/accessibility QA is pending.
- PR #284 is synchronized with `main`, reports `mergeable_state=clean`, and its current Validate Voxygen workflow run passed tests, frontend build, Worker syntax and Worker dry-run.
- PR #285 remains Draft and stacked on PR #284; the normal base-into-head merge is complete and GitHub reports the dependency clean.
- PR #285's current branch has no reported workflow run; its CI is unverified.

Re-fetch source, PR metadata and current branch head before every implementation stage. Do not treat this snapshot as a permanent repository fact.

## 8.1 Core route handler audit exit criteria

The QA-3 §7.4.1 audit has now inspected the principal Core Screen 01–05 handlers and identified additional request-time effects beyond the original router matrix. Before Gate 0/3 can pass:
- complete handler-level review for every route in the QA allowlist, including every injected initializer and nested service;
- explicit bootstrap and schema verification before any UI request;
- zero unexpected DDL/DML assertions for candidate read routes after bootstrap;
- explicit synthetic-write tests for `/api/events`, `/api/user-settings`, and `/api/customization` read-path initialization behavior;
- `/api/me` profile username sync, ownership repair and background skin lookup isolated from baseline capture;
- screenshot cache-miss Telegram fallback replaced by local fixture bytes and negative-tested;
- no baseline screenshot route is allowed to create users/preferences/currency/treasury rows, purge events, repair territory state or emit outbound messages.

The handler audit is partial by design; this milestone does not pass any gate and does not authorize implementation.

## 8.2 Additional core-route isolation evidence

QA-3 §7.4.1 also confirms:
- `GET /api/map` performs legacy D1 cleanup and fetches a GitHub-hosted asset with redirects followed;
- `GET /api/treasury` creates missing treasury and currency rows;
- profile, settings, catalogue and event GETs can perform maintenance or domain initialization.

Gate 0/3 therefore requires explicit local map composition and Worker-side egress denial, plus pre-seeded treasury rows and post-bootstrap DML assertions. No route is baseline-safe merely because its current implementation is named a read service.

## 8.3 Administrative and mutation handler audit exit criteria

QA-3 §7.4.2 now records the inspected administrative, membership, finance and rewards handlers. Gate 3 remains blocked until:
- every enabled route has a reviewed handler, nested-service and injected-dependency trace;
- `GET /api/admin/users` maintenance effects are excluded from baseline and tested only as a named synthetic maintenance scenario;
- Telegram `getChat`, `getStickerSet`, notification, callback-edit and screenshot-cleanup calls are fully captured by local adapters/outbox;
- Minecraft/Geyser skin lookups are deterministic local fixtures and Worker egress is fail-closed;
- membership/manager voting and approval callback flows have synthetic Telegram callback fixtures and deterministic clock coverage;
- treasury, purchase, achievement, award and destructive territory/account operations are absent from baseline allowlist and have explicit opt-in test manifests if ever tested;
- destructive cascades and media cleanup are verified against disposable D1 only.

This audit milestone is documentation/evidence only. It does not pass Gate 3 and does not authorize implementation.

## 8.4 Diagnostics, global administration and publishing exit criteria

QA-3 §7.4.3 adds the following Gate 3 requirements:
- preserve the D1 diagnostics endpoint as a read-only, no-initializer operation and verify no DDL/DML;
- replace or omit the Telegram-backed health probe in the no-egress QA composition;
- explicitly deny map publishing and ensure no GitHub credentials exist in QA bindings;
- seed global-settings/map-settings tables before any settings, FAQ or home-feature read; seed world schema before admin-awards and city-management reads; these handlers are eligible only after bootstrap, never as schema-initialization shortcuts;
- classify `/api/admin/awards`, `/api/admin/global-settings`, `/api/faq`, `/api/home-feature-button`, `/api/admin/territories/management` and `/api/city/management` as post-bootstrap reads, not request-time read-only handlers;
- exclude `/api/health` from no-egress baseline unless its Telegram `getMe` transport is explicitly replaced by a fake adapter;
- keep catalogue administration and cross-territory achievement evaluation out of baseline capture;
- capture and assert every notification attempt generated by catalogue/achievement operations.

## 8.5 Membership and appearance handler exit criteria

Before Gate 3 can pass:
- classify both `GET /api/customization` variants as stateful: seed personal/city balances; the full response also cleans orphan categories and compacts sort order, while a territory context may initialize/repair the first marker; `lite=1` skips category/marker maintenance but can still initialize balances;
- pre-seed category order, marker, inventory and recruitment fixtures before baseline;
- trace and contain membership removal/leave side effects across Telegram, recruitment, visual-equipment reconciliation and achievements;
- cover resident invite callback transitions and Telegram markup edits with a synthetic callback fixture;
- verify city appearance and award placement authorization separately for regular and government territories.

## 8.6 Events, feedback and scheduler audit exit criteria

Gate 3 remains blocked until:
- calendar baseline reads cannot trigger production expiry/purge behavior;
- event creation broadcast, manager rating/comment notices, comment-reply notices and inspector-rating requests are captured in a deterministic local outbox;
- event create/update/delete and reminder upsert/remove have synthetic idempotency, ownership, account-generation, quota and atomicity coverage;
- comment quota and historical nickname snapshot invariants are preserved;
- recruitment contact authorization is tested against same-territory verified founder/manager relationships;
- approval, resident and manager-vote callback workflows have multi-update fixtures and deterministic Telegram adapter assertions;
- public webhook and scheduler are absent from QA composition;
- reminder delivery, invite retries, manager-change expiry and storage cleanup are tested individually, never by running the scheduled Worker entrypoint.
- explicitly enumerate and intercept every request-scoped `ctx.waitUntil` task; current confirmed call sites are `POST /api/me` (owner repair and conditional Minecraft skin refresh), direct manager screenshot publication in `POST /api/screenshots` (subscriber notification), and `POST /api/customization/purchase` (banker and, for treasury purchases, manager notifications after the purchase batch commits);
- provide a deterministic deferred-task registry/drain barrier and wait for all registered work before D1/outbox assertions or fixture teardown; test both a context with `waitUntil` and the absent-context inline-await branch;
- prove deferred profile work cannot reach Minecraft providers or mutate ownership/skin/achievement fixtures during baseline, and deferred screenshot work cannot reach Telegram or emit subscriber notifications outside the fake outbox;
- prove purchase notifications cannot reach the banker or territory managers outside the fake outbox; passive baseline capture must not execute a purchase, and explicit synthetic purchase tests must assert the committed balance debit, inventory grant and spend journal separately from deferred delivery;
- cover awaited-but-failure-tolerant nested effects separately from `waitUntil`: membership/manager transitions, territory creation, feedback, treasury operations, identity rekey, catalogue/inventory maintenance and map publishing must either be omitted from baseline or use synthetic fixtures with their complete D1/outbox effects asserted;
- keep request-scoped deferred tasks distinct from the `scheduled` event: QA omits scheduled export/cron and tests each scheduled task independently.
- record the 30 December 2026 async-pattern sweep of all 71 tracked `bot/src` JS/TS files in QA-3 §7.4.7: no additional direct `waitUntil` sites, timer APIs or browser-style event transport APIs were found; the three known request-context handoffs remain the only direct matches in that source snapshot;
- treat this as a bounded static pattern result, not semantic proof: aliased/dynamic APIs, callbacks, dependencies, generated code and source outside `bot/src` still require composition review and runtime task/egress controls;
- verify the production lifecycle separately: Worker exports `fetch` and `scheduled`, and `bot/wrangler.toml` declares a one-minute cron; QA must export fetch only and use a local config with no cron.

## 8.7 Network origin and dynamic asset exit criteria

Gate 3 remains blocked until:
- the browser baseline uses a local Telegram WebApp shim and locally served font, map, tile, screenshot, sticker, avatar and event-image fixtures;
- exact-origin browser allowlisting blocks Telegram, Google Fonts, production API/map hosts and arbitrary origins;
- manifest preview/tile URLs, territory marker URLs and profile skin URLs are validated before assigning them to browser media sinks;
- event page navigation is inert in baseline capture;
- Worker outbound Telegram, Minecraft skin providers and GitHub requests are routed through explicit local adapters or denied;
- map URL stored in D1 is never fetched in QA; any production-equivalent map proxy must validate initial origin and redirect destinations;
- unexpected browser or Worker egress fails the run with an actionable diagnostic.

## 8.8 Test-suite evidence and network-isolation gate

The current automated suite is not proof of network isolation. Existing tests deliberately mock global `fetch` to validate Telegram and skin-provider contracts; the map read test explicitly preserves redirect-follow behavior and accepts the URL stored in D1; frontend asset tests explicitly retain Google Fonts. These production contracts must remain intact unless a separately reviewed production change is proposed.

The QA implementation must add independent tests proving:
- exact-origin browser allowlisting and rejection of unknown navigation/media destinations;
- Worker default-deny egress for Telegram, Minecraft providers and GitHub;
- redirect rejection and URL validation for all dynamic media sinks;
- local-only font, Telegram bootstrap, map, screenshot, sticker and avatar assets;
- no production API, map or provider origin in the QA runtime/bundle;
- fail-closed behavior when a fixture or adapter is missing.

Until these tests and runtime evidence exist, the network-isolation gate remains blocked. Passing current Node unit tests and Vite build does not satisfy this gate.

## 8.9 Frontend media policy and false-positive prevention

The QA runner must classify media sources rather than blanket-blocking all image/video loads:
- remote manifest/marker/profile URLs require exact-origin and path validation;
- screenshot and sticker image/video paths must resolve through local fixture-backed endpoints;
- customization image data and FileReader previews remain local data URLs;
- bundled assets remain local static resources;
- event and Telegram links remain explicit navigation and are disabled during baseline capture.

The frontend source scan found one direct XMLHttpRequest and URL.createObjectURL path in src/features/world-map/MapUploadPanel.jsx. It uploads to API_BASE + /api/map, reports upload progress, supports a 10-minute timeout/abort, then polls the map-assets manifest every five seconds for up to 25 minutes and persists a pending publication version for later resume. Browser containment must intercept XMLHttpRequest as well as fetch; map upload/publication must be synthetic and use local fixtures. No direct WebSocket, EventSource, sendBeacon or navigator.serviceWorker usage was found in the checked frontend source. This does not certify third-party dependency behavior or browser runtime egress; browser interception remains mandatory.

## 8.10 Administrative GET mutation and notification exit criteria

The baseline route policy must explicitly mark `GET /api/admin/users` as a stateful admin operation. It must not be used for fixture discovery or baseline capture. The QA runtime must prove:
- baseline user-list fixtures are pre-seeded and internally consistent;
- owner repair, membership/manager cleanup, visual reconciliation, achievement awards and legacy account purge do not execute during baseline;
- explicit synthetic repair tests capture D1 mutations and route all possible achievement notifications to the fake outbox;
- no Telegram message can leave the Worker;
- the route's main-inspector authorization is preserved without introducing role overrides.

## 8.11 Repository-wide bot asynchronous lifecycle scan

The complete main tree contains 71 tracked JavaScript/TypeScript files under bot/src; all 71 were scanned for waitUntil, timer APIs, queueMicrotask, promise chains, Promise combinators/constructors, AbortSignal.timeout, scheduled handlers, event listeners and loop constructs.

The scan confirms the three router-context deferred request paths already listed in QA-3: POST /api/me, POST /api/screenshots and POST /api/customization/purchase. The production Worker also has a distinct scheduled lifecycle that must remain excluded from the QA Worker; its tasks are awaited sequentially and must be tested independently with deterministic time and fake transports.

No additional timer API, queueMicrotask or Promise constructor was found in the scanned bot/src files. Initialization-cache promise chains and failure-tolerant service follow-ups are not automatically detached: preserve their awaited/returned lifecycle and capture their side effects even when errors are caught. The map reader's cached legacy-storage cleanup is a D1-mutating operation before map reads and remains excluded from baseline.

This source scan is not a dynamic call-graph proof and does not cover transitive dependencies or runtime platform behavior. Gate acceptance still requires explicit task draining for the three waitUntil paths, request completion for awaited work, scheduled-entrypoint exclusion, and Worker-side egress denial.

## 8.12 Frontend timers, polling and mutation queues

The source-pattern scan across the 27 tracked src JavaScript/JSX files found lifecycle work that must be controlled independently of the Worker scheduler:
- App shell: toast/notice timers, settings-save debounce/serialization, viewport listeners, and periodic territory refresh while the city list is visible.
- Events: event-list refresh every 60 seconds and countdown refresh every 15 seconds, with visibility handling and cleanup.
- Profile and settings: profile refresh every 60 seconds; user-settings refresh every 15 seconds plus request timeout and expiry timers.
- Customization and territory feedback: discount refresh every 15 seconds and rating/countdown refresh every second.
- Global settings: expiry-driven timeout and visibility refresh.
- World-map upload: XHR upload, five-second manifest polling with a 25-minute deadline, persisted resume marker and progress-reset timers.
- Territory management: serialized marker and award mutation queues; preserve ordering and await/capture each synthetic mutation.

QA browser requirements:
- use a deterministic fake clock for intervals, debounce, expiry and map-publication polling;
- intercept fetch and XMLHttpRequest, including the upload endpoint;
- freeze or explicitly advance periodic refreshes during baseline capture so they cannot generate uncontrolled repeated requests;
- assert event listeners, intervals and timeouts are cleaned up on unmount/navigation;
- preserve user-visible countdown/progress behavior while routing all requests to local fixtures;
- test serialized mutation queues for order, failure recovery and no duplicate writes.

This is a source-level inventory, not proof of browser runtime behavior or third-party dependency behavior. It does not change production timer semantics and does not authorize implementation.

## 8.12 Timeout and persisted-retry acceptance

The source scan also confirms per-fetch timeout signals in Telegram transport, the Geyser skin lookup path and GitHub map publishing. A timeout does not imply rollback or absence of an earlier remote effect. Fake adapters must preserve the supplied signal and deny network access.

Event reminder retry is persisted in D1: stale claims are recovered after a five-minute lease, exponential `next_attempt_at` delays are capped at 30 minutes, and eight attempts lead to `failed`. Test this by advancing a deterministic clock and asserting D1/outbox state; do not use wall-clock sleeps or enable cron in QA.

The other discovered loops are bounded request algorithms (TGS stream decompression with a 1 MiB output cap, achievement re-evaluation bounded by item count, and JPEG header parsing bounded by input bytes). They are not independent scheduled work. This classification supplements §8.11 and does not change the Gate 0/QA-1 implementation block.

## 8.13 Existing asynchronous test coverage and required additions

Current evidence:
- Screenshot and purchase service tests capture their deferred notification promises via waitUntil collectors and explicitly await the tasks.
- Profile-service coverage currently uses source-text assertions for ctx.waitUntil; it does not execute both context and no-context branches.
- API-router tests cover dispatch but do not assert execution-context forwarding to exactly the three intended handlers.
- Scheduler tests verify sequential task order and failure propagation.
- Map-upload UI tests are source-token checks; they do not execute XHR, fake timers, upload progress, timeout/abort, polling or resume behavior.
- User-settings loading tests assert polling intervals and cleanup by source inspection, not browser-level clock control.

Future QA acceptance must add route-level context-forwarding tests, both deferred and inline-await branch tests, deterministic task draining before D1/outbox assertions, and browser tests with fake XMLHttpRequest and clock for map upload/publication and timer cleanup. Existing production tests must not be rewritten or weakened to satisfy the QA harness.

## 9. Acceptance criteria for QA-7

- QA-1—QA-6 dependencies and their order are explicit.
- Each future implementation slice has a bounded scope and deliverable.
- Each stage has evidence-based acceptance and stop conditions.
- Production isolation and side-effect boundaries are mandatory gates.
- E3/E4 and E5 are distinct evidence stages.
- Visual implementation is explicitly blocked until readiness gates pass.
- Existing layout/geometry/behavior invariants are preserved.
- No application, Worker, DB, configuration, dependency or workflow code is changed by this document.

**Next step after QA-7:** separate implementation planning review, then QA-1 implementation PR only after explicit approval. Do not start QA-2—QA-6 runtime work in parallel with or ahead of its prerequisites.

## Stage 0 preflight result

The current QA-1 preflight is recorded in [QA_01_IMPLEMENTATION_PREFLIGHT.md](./QA_01_IMPLEMENTATION_PREFLIGHT.md).

**Branch/source reconciliation subgate: PASSED.** PR #284 now contains current `main` (34 ahead / 0 behind) and its validation workflow passed. PR #285 is cleanly stacked on the updated PR #284 branch (no commits behind); both branch updates used normal two-parent merge commits, without rebase, force-push or PR retargeting.

**Full Gate 0: BLOCKED.** The current production Wrangler config still binds production D1 and declares a cron; no isolated local QA Worker/D1 command path is implemented or verified, and disposable-D1 bootstrap safety has not been proven. The QA-1 preflight already documents a preliminary touched-file boundary, threat model and rollback plan; these still require implementation-time reconciliation against the final QA-2/QA-5 ports and command path. Do not start QA-1 runtime implementation or any visual UI implementation until the local-only path and disposable-D1 proof exist, the preflight is reconciled, and the remaining QA gates are satisfied.

## 8.14 Static resources, HTML bootstrap and build-time network boundary

The 30 December 2026 repository-wide static-resource pass is recorded in QA-5 §3.11. It reviewed the current 453-file Git tree, including 16 non-documentation/non-test files outside src/ and bot/src/, plus the frontend HTML, CSS, build configuration, shared modules and root package metadata.

The browser origin inventory explicitly includes Telegram bootstrap (telegram.org), Google Fonts stylesheet/preconnect (fonts.googleapis.com) and font delivery (fonts.gstatic.com), in addition to the API, map-assets and profile-avatar origins already listed in §8.7. The local baseline must use a Telegram WebApp shim and locally served font assets; no request to these production hosts is permitted. Preserve the generated data:image/svg+xml visual, screenshot data URLs, temporary blob: previews and bundled gem icon as local resource classes rather than misclassifying them as remote hosts.

The checked frontend CSS contains no additional external @import or url() resources. No tracked service-worker script, web manifest or local font files were found. This is a source inventory only; generated dist output, remote response headers and browser/platform-injected traffic still require runtime inspection.

Root package metadata has no tracked npm lockfile and CI currently uses npm install. Treat dependency installation as a separate build-time network context; it is not runtime egress evidence. Do not change production dependency or lockfile state within this documentation-only audit. The root Vite config has no proxy/endpoint override. The production bot/wrangler.toml still binds production D1 and a one-minute cron and is prohibited as a QA runtime config.

Gate 3/5 evidence must separately report browser script/style/font/media/navigation interception, local CSP validation, Worker default-deny egress, dependency/build network context and the final built-output origin scan. CI success alone does not satisfy any of those runtime containment proofs.
## 8.15 Generated-output evidence and CI artifact boundary

The current validation workflow source (`.github/workflows/validate.yml`, blob `a59215a39a6e3c8486189de045f242f6178ba256`) runs `npm run build` but has no artifact-upload or `dist/` retention step. The workflow artifact listing for run `52757594121` returned no artifacts. Consequently, a green build proves build-command success only; it does not make the generated output available for URL/resource inspection.

**Gate 3 remains BLOCKED** until a pinned-commit build is produced in an isolated environment, its complete generated output is retained for review, and all emitted/runtime resource destinations are scanned against the local-only allowlist. Include HTML bootstrap, JS/CSS chunks, fonts, images, media, dynamic URL construction, source maps if emitted, redirect chains and runtime-loaded resources. Record dependency installation/build network separately from runtime egress. Do not modify the production validation workflow or add artifact publishing as part of this documentation-only audit.

This finding is complementary to QA-5 §3.12. It does not change the existing production build, dependencies, endpoint configuration or deployment behavior.
## 8.16 Dynamic media and navigation sink verification

QA-5 §3.13 records a source-level trace of the dynamic browser URL sinks. The relevant boundaries are: map manifest/preview/tile URLs; territory `marker_url`; profile/manager `skin_url`; screenshot `shot.url` used by CSS background and lightbox image; event `image_data`; event `page_url` passed to Telegram `openLink` / `window.open`; Worker-backed Telegram sticker image/video responses; and the map-upload XHR plus manifest polling lifecycle.

Acceptance requirements:
- validate every dynamic media URL before it reaches CSS, `<img>`, `<video>` or image preloading; enforce scheme, exact origin, path, port and absence of credentials;
- require local fixture-backed map preview/tile, marker, avatar, screenshot and sticker resources; no arbitrary HTTP(S) or protocol-relative values;
- allow event cover data only through the defined synthetic image-data fixture class; keep local file previews as local `data:` / `blob:` resources;
- keep event page navigation out of passive baseline capture; test user-triggered navigation separately with explicit scheme/host policy;
- intercept CSS, image, video, fetch and XMLHttpRequest requests, including redirects and final response URLs;
- ensure Worker-backed sticker and screenshot routes use local fixtures and cannot fall back to Telegram or another provider;
- ensure map upload/publication is absent from baseline and synthetic-only in opt-in tests, with fake clock and no GitHub credentials;
- report source-level inventory, generated-output scan and runtime interception evidence as separate evidence classes.

**Gate 3 remains BLOCKED** until these checks pass in the isolated runtime. The source audit alone does not demonstrate that browser or Worker egress is contained. This is documentation-only; no production URL validation or navigation behavior is changed here.


## 8.17 Map URL trust-chain acceptance

QA-5 §3.14 separates the map URL trust chain into manifest origin, preview URL, expanded tile URLs, territory marker URLs and Worker-side legacy proxy destinations. Treat these as independent sinks; validating the manifest host alone is not sufficient.

Before Gate 5 can pass, the isolated QA implementation must demonstrate:

- local manifest served from the exact fixture origin and path, with schema/content-type/fixture checks;
- preview and tile URL parsing before assignment to browser image sinks, including absolute URL, protocol-relative, credentials, alternate-port and path-traversal negative cases;
- validation of each expanded tile URL and each API-provided `marker_url` at the final sink;
- no use of the production map reader or production D1-stored URL in the QA Worker;
- if a local proxy is introduced, initial destination and every redirect hop/final URL are constrained to the exact local allowlist;
- a same-origin manifest containing an external URL is rejected;
- browser network logs and Worker egress logs are both captured; browser interception alone is not accepted as Worker isolation proof.

**Stop condition:** any attempt to fetch an unapproved destination, any redirect escape, or any production map URL read from D1 blocks the gate. These are QA-harness requirements; do not change production map URL handling or weaken existing production tests as part of this documentation work.


## 8.18 Profile, screenshot, event and sticker resource acceptance

QA-5 §3.15 classifies dynamic media and navigation by their actual construction and transport. Gate 5 must verify each class independently:

1. Profile skin: valid texture IDs map to the fixed production avatar host in source, but QA uses local fixture avatars and a fake skin-provider adapter. No Worker or browser request may reach public skin providers or mc-heads.net.
2. Screenshot: generated same-origin `/api/screenshots/{id}` URLs resolve to local fixture bytes. Test CSS background and lightbox image sinks. Cache miss must fail locally without invoking Telegram.
3. Event cover: preserve the narrow PNG/JPEG/WebP base64 data-URL contract and size cap. Add negative API fixtures for wrong prefix, malformed payload and over-limit value; keep data URLs outside the remote-origin allowlist.
4. Event `page_url`: test as navigation, not passive resource loading. Capture destination and initiator; do not fetch it during baseline. Do not introduce production URL rewriting or a new production domain policy as part of this QA documentation.
5. Telegram sticker: serve local image, WebM and TGS fixtures through the local API route. Test fallback thumbnail, malformed animation and failure handling. The QA Worker must not have Telegram credentials or call Telegram.
6. Telegram file helper: preserve existing path-validation contract in production tests; QA must inject a local semantic fake and prove that no Bot API/file request is attempted.
7. Dynamic-import output: inspect the emitted `lottie-web` chunks and browser runtime requests as part of generated-output and egress evidence; source inspection alone is insufficient.

**Gate 5 evidence:** per-class fixture matrix, browser request log with resource type and initiator, Worker adapter-call log, navigation log separate from passive requests, and negative-test output proving no unapproved external request attempt.

**Stop condition:** any Telegram/provider call from QA Worker, any browser media request to a production/third-party host, event page navigation unexpectedly triggered during passive baseline, or unapproved redirect blocks the gate. These are isolated QA requirements only; production behavior and existing production contracts remain unchanged.

## 8.19 Frontend import graph and bundled-resource acceptance

QA-5 §3.16 records the focused import/CSS/resource review against commit `575928da39b5b5f35a1d5155f31b1bdcce20f30b`. The source-level inventory confirms two CSS files with no external `url()` / `@import` / `@font-face` references, one bundled raster asset, a Telegram HTML bootstrap, Google Fonts preconnect/stylesheet, statically imported `lucide-react`, and a dynamic `lottie-web` import for TGS rendering.

Before Gate 3 can pass, the pinned isolated build must:
- verify the emitted Telegram bootstrap is replaced by the local shim and no request reaches `telegram.org`;
- verify Manrope/Inter are served from local pinned font assets and no request reaches `fonts.googleapis.com` or `fonts.gstatic.com`;
- enumerate every emitted JS/CSS chunk, including the dynamic `lottie-web` chunk, and record its initiator and load timing;
- inspect all emitted CSS URL references, font declarations, asset paths, module preloads and runtime-generated imports;
- confirm the bundled gem icon and all application assets resolve to the local build origin;
- record dependency resolution/install separately from browser runtime requests because the repository has no tracked npm lockfile;
- capture browser request logs for initial load and TGS sticker rendering, including redirects and final URLs.

A source-level static import or dynamic import is not proof of how Vite emits or loads a module. A successful build is not proof of local-only runtime. **Gate 3 remains BLOCKED** until retained generated output and runtime request evidence are reviewed. This is a documentation-only acceptance update; it does not change application source, CSS, dependencies, lockfiles, HTML, Vite configuration or CI workflow.

## 8.20 Source import graph and URL classification acceptance

QA-5 §3.17 records the second file-by-file pass against commit `d66e37a7604c9538a5dc691fe326452c61b59203`: all 27 frontend JS/JSX modules, five shared modules, two build scripts, Vite config, root manifest and HTML entrypoint were inspected. The only literal dynamic package import found is `lottie-web`; direct frontend package imports are React, React DOM and Lucide React. URL strings were classified separately as active API/font/bootstrap loads, user-initiated Telegram navigation, an inert input placeholder, an SVG namespace and a commented configuration example.

Acceptance requirements:
- review generated output to prove actual static/dynamic chunk boundaries and all emitted resource URLs;
- prove local handling of the Telegram bootstrap and Google Fonts stylesheet/font requests;
- exercise TGS rendering to observe whether and when the `lottie-web` chunk is requested;
- verify user-initiated Telegram link behavior separately from passive resource requests;
- verify that placeholder text, SVG namespace identifiers and comments do not generate network requests;
- record exact dependency resolution separately; the repository currently has no tracked npm lockfile;
- retain request logs and build output as evidence. Source scanning alone cannot prove zero external runtime requests.

**Gate 3 remains BLOCKED** pending the pinned isolated build and runtime evidence. This section changes documentation only; it does not authorize or perform source, dependency, configuration or CI changes.


## 8.21 TGS animation and dynamic Lottie chunk acceptance

QA-5 §3.18 records the full source-level TGS path. The frontend fetches a local sticker API response, validates basic animation shape, and conditionally imports `lottie-web` for non-preview TGS rendering. The Worker validates dimensions/layers, rejects Lottie asset entries with non-empty `p` or `u` fields, applies compressed/decompressed size limits, then returns JSON. Telegram `getFile` and file download remain Worker-side adapter calls.

Before Gate 3/5 can pass:
- build and retain the pinned Vite output, then identify the exact Lottie chunk and all preload/runtime requests;
- use a valid local TGS fixture to prove the chunk is requested only when the TGS animation path is entered;
- use negative TGS fixtures containing external asset `p` / `u` values and assert server rejection before browser rendering;
- capture browser requests during image, WebM, TGS preview and full TGS rendering; assert no external Lottie image/assets are fetched;
- assert the QA Worker calls neither Telegram adapter and has no production Bot token;
- test cancellation/unmount and animation failure cleanup without weakening existing production contracts.

The source check does not establish that every possible animation-data feature is inert or that the emitted dependency chunk is free of unexpected references. Keep generated-output, browser-runtime and Worker-adapter evidence separate. **Gate 3/5 remain BLOCKED** pending isolated build and runtime proof. Documentation only; no application, Worker, dependency or configuration changes.


## 8.22 Isolated build execution status

A local attempt to check out PR #285 head `0f9f91adc0bfeb090cb9e098729ea7363622d0c1` was blocked before checkout: the available execution environment could not resolve `github.com`. Node `v22.16.0`, npm `10.9.2` and Git `2.47.3` are present, but no dependency install or Vite build was run. No repository files or branches were changed by the attempt.

Classify this as **not executed / environment network unavailable**, not as a build failure. Generated output, dependency resolution and browser request evidence remain absent. Gate 3 remains BLOCKED until an approved network-enabled isolated runner builds the pinned commit, retains the complete output and captures runtime resource requests. Do not alter the production workflow or introduce an unpinned dependency lockfile as a workaround in this documentation-only stage.


## 8.23 Browser storage isolation and persistence acceptance

QA-5 §3.20 records the reviewed storage-backed state: financial-operation idempotency tokens in localStorage/sessionStorage with in-memory fallback; the map-publication resume marker in localStorage; and legacy event-draft key cleanup on Events mount. These keys can influence behavior across reloads without any network request.

Acceptance requirements:
- use isolated browser profiles or deterministic storage fixtures for each suite;
- use synthetic Telegram IDs and account-generation values only;
- capture storage snapshots before and after financial operation success, rejected/stale operation, retry and reload scenarios;
- prove that operation token cleanup does not break idempotency and that a valid pending map publication marker resumes only in its dedicated synthetic map-publication test;
- verify legacy event-draft cleanup without seeding or reading any real user data;
- keep passive visual baselines free of pending map-publication state and financial-operation tokens;
- do not indiscriminately clear storage in tests whose purpose is to verify persistence or resume behavior.

This is source-level persistence inventory plus test requirements, not runtime proof. Gate 3/5 remains BLOCKED until deterministic browser runtime and generated-output evidence are available. Documentation only; no application or production storage behavior changed.


## 8.24 Browser environment, viewport and lifecycle acceptance

QA-6 §§17–18 define the deterministic environment requirements derived from the 30 December 2026 source audit. The relevant source snapshot is:
- `src/App.jsx` — `0417b1d465794cc9ec1b126957660513216919b1` (visualViewport-driven modal; visibility-triggered territory refresh; timer/debounce lifecycle).
- `src/main.jsx` — `f419e3f90c89492ae9c4f220e11f62a7c95f7896` (Telegram WebApp ready/expand bootstrap).
- `src/features/world-map/VoxMap.jsx` — `08db2f14e23cefd0fcf57054376cf0da919f5eb8` (DPR-dependent tile level, ResizeObserver, resize listener, animation-frame/timer scheduling).
- `src/features/events/Events.jsx` — `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` (visibility-aware event polling and countdown).
- `src/features/profile/useTelegramProfile.js` — `37f3b617f9d06e543ca84b2136443e5403fa1771` (visibility-aware profile polling and request timeout).
- `src/features/settings/useUserSettings.js` — `09965698f7dc2a0429faf826520b6d158c034ff7` (15-second polling, expiry timer, abort and visibility lifecycle).
- `src/features/settings/GlobalSettingsPanel.jsx` — `d2cafe39ffaf465a4d4739887a2696b7d2b644c1` (expiry and visibility refresh).

Before E3/E4 or Gate 5 can pass:
- pin browser version, CSS viewport, DPR, orientation, locale/timezone, app theme, reduced-motion setting and local font readiness;
- provide a deterministic Telegram WebApp shim for ready/expand and any exercised viewport/swipe APIs;
- capture layout viewport and visualViewport dimensions/offsets independently, including keyboard-open and keyboard-closed modal states;
- hold DPR constant for map comparisons and wait for ResizeObserver, animation frame and tile fixture completion after resize;
- use fake time and explicit visibility transitions; assert request counts and no duplicate refreshes;
- verify timer, animation-frame, observer and event-listener cleanup after unmount/navigation and remount;
- distinguish host color scheme from Voxygen's application-selected theme; do not invent a system-theme binding not present in the reviewed source;
- wait for local fonts and all fixture-backed resources before screenshot/geometry capture.

The audit found no `matchMedia` or host color-scheme/reduced-motion listener in the reviewed source set. This is a bounded source finding, not a claim about all browser/Telegram platform behavior. Runtime tests have not been implemented; generated build output remains unavailable, so Gate 3/5 remains BLOCKED. Documentation only: no React, CSS, Worker, API, dependency, build or CI changes.


## 8.25 Pointer, touch, focus, keyboard and scroll acceptance

QA-6 §§19–20 define interaction-specific acceptance based on the 30 December 2026 source pass. Relevant pinned source snapshots:
- `src/App.jsx` — `0417b1d465794cc9ec1b126957660513216919b1` (lightbox swipe/zoom/body scroll lock; theme chooser touch/keyboard; Add Territory visualViewport; screen navigation; Telegram vertical-swipe lifecycle).
- `src/features/world-map/VoxMap.jsx` — `08db2f14e23cefd0fcf57054376cf0da919f5eb8` (pointer capture, pan/pinch/wheel, transform clamp, RAF and tile scheduling).
- `src/features/events/DateTimeFields.jsx` — `824297e7cea12f4bad1a7c752ca0fa6e8254ef8e` (scroll-snap wheel, pointer/touch interaction, 190 ms settle and listbox semantics).
- `src/features/territory-details/TerritoryScreenshotsPanel.jsx` — `4a9aea61e4c172ab8c2a0c1ca7df860871193ccc` (horizontal screenshot strip).
- `src/theme/app-shell.css` — `9cdd0c868404b45270ebcf4c428e72dd6dc20377` (focus-visible, field focus, hover/pointer media queries, animation and reduced-motion rules).

Before Gate 5 can pass, the browser runner must include deterministic pointer/touch/wheel input, map multi-pointer and cancellation cases, lightbox swipe/zoom, theme swipe and keyboard, wheel-picker scroll/snap/settle, horizontal gallery scroll, modal keyboard/visualViewport, focus visibility and overlay cleanup. It must record scroll positions and focus targets across navigation and remount. Manual Telegram WebView/TalkBack testing remains mandatory for native momentum, system gestures, safe-area/keyboard and screen-reader behavior.

**Source correction:** CSS contains a narrow `prefers-reduced-motion: reduce` rule for award inventory cards and award badges; there is no corresponding JavaScript `matchMedia` listener in the reviewed files. Tests must emulate both reduced-motion values and verify actual computed animation behavior. Earlier QA wording that implied no reduced-motion support should be read as corrected by QA-6 §20.1.

No production behavior changes are authorized by this acceptance list. No focus trap, Escape shortcut, scroll restoration, gesture change, or CSS modification is proposed as an implicit fix. Findings that require such changes must be separately reviewed and approved. Runtime automation and E5 manual QA are still pending.

## 8.26 Semantic accessibility and touch-target acceptance (30 December 2026)

QA-6 §21 records the source-level accessibility inventory and the exact reviewed source snapshots. This gate adds the following acceptance requirements before any visual implementation can be considered ready:

1. Produce an accessibility-tree inventory for Core Screens 01–05, all supported role fixtures, disclosures, selectors, overlays, error/loading states and image-bearing content. Record accessible role, name, value, state, relationships and focusability.
2. Run the E5 matrix in a real Android Telegram WebView with TalkBack. Desktop browser accessibility inspection is supplementary, not a substitute.
3. Resolve or explicitly accept, with evidence, the custom date/time listbox keyboard risk; map marker 12 × 14 CSS px hit area; generic map viewport discoverability; dialog naming/role/focus behavior; event reminder input label and selected unit state; repeated screenshot-delete names; lightbox zoom discoverability/state; and color-picker selected-state announcement.
4. Measure computed effective hit areas and overlaps at every viewport. Prioritize map markers and color dots. Any hit-area adjustment must preserve the visible marker/dot geometry and surrounding layout unless a separate design change is explicitly approved.
5. Verify native control semantics, keyboard activation, disabled state, aria-expanded, aria-pressed, aria-checked, aria-current, aria-activedescendant, aria-selected, aria-describedby, and live-region announcements where each applies. Do not add ARIA mechanically; native semantics take precedence.
6. Record focus entry, Tab order, focus visibility, modal announcement, focus containment/return, Escape/Android Back behavior and cleanup. Any change to modal lifecycle or keyboard behavior requires its own approved implementation scope.
7. Validate decorative versus meaningful images, upload triggers, dynamic event/screenshot updates, errors and success announcements with TalkBack.
8. Keep source audit, browser accessibility snapshots, E4 geometry and E5 manual results distinct. A source-level presence of ARIA attributes is not a PASS.

**Gate status:** BLOCKED. The source review is complete for the listed files, but no runtime accessibility tree, computed hit-area capture or Android Telegram WebView/TalkBack test has been executed. This section authorizes no code changes. Existing screen structure, element placement/order, visible geometry, modes and behavior remain locked; any proposed accessibility remediation must be separately reviewed and explicitly approved.
## 8.27 Admin, inventory, finance, reviews and territory-management accessibility acceptance (30 December 2026)

QA-6 §22 defines the source findings and runtime matrix for management and transactional controls. Before visual implementation, E4/E5 must:

1. Verify accessible names for managed-user/inspector fields and actions, finance amount inputs, review composer, territory resident fields, edit-name action and every icon-only action. Placeholder/title alone must not be assumed to provide sufficient accessible naming.
2. Verify dynamic error/success/loading announcements for deposit, donation, reviews/replies, user/inspector administration, award issuance/deletion and territory mutations. Confirm focus behavior after asynchronous list updates.
3. Verify context-rich names for repeated destructive actions (remove resident/manager, delete review/reply, delete user/inspector/award) so the target is identifiable without relying on visual proximity.
4. Measure effective hit areas for 26–34 px controls and the nine-column sticker picker. Preserve visible geometry; if needed, separately propose transparent hit-area expansion and test adjacent-control collisions.
5. Verify native range semantics and values for ratings; pressed state for ColorDot; pressed/expanded state for award and disclosure controls; keyboard and TalkBack operation of the full inventory/award flows.
6. Verify read-only inventory content is announced as content and not exposed as an action; do not introduce focusable controls where no action exists.
7. Run all scenarios under the relevant role fixtures, including resident, founder/manager where supported, inspector and main inspector. Permission visibility and server authorization must remain unchanged.

**Gate status:** BLOCKED. Findings are source-level only; no Android Telegram WebView/TalkBack execution, browser accessibility-tree capture or computed hit-area measurement has been performed. No implementation is authorized. Existing structure, order, element placement, role visibility, permissions, financial/idempotency behavior and visible geometry remain locked pending explicit approval.

## 8.28 Consolidated accessibility triage and closure

The cross-screen priority register is recorded in [ACCESSIBILITY_FINDINGS_AND_PRIORITY_REGISTER.md](./ACCESSIBILITY_FINDINGS_AND_PRIORITY_REGISTER.md). It groups source-backed risks into a first P1 verification wave and a P2 follow-up wave, explicitly reserves P0 for an essential task proven impossible or seriously blocked in runtime, and defines the evidence needed to close each item.

Before visual implementation readiness:
- attach E4 accessibility-tree and computed hit-area evidence for each P1 item;
- complete E5 Telegram Android WebView/TalkBack scenarios for core tasks and role variants;
- disposition every P1 risk with a bounded remediation PR or evidence-backed acceptance;
- preserve the positive native semantics listed in the register;
- keep all changes to ARIA, focus, keyboard, hit areas and live regions separately reviewed and explicitly approved.

**Gate status:** BLOCKED. This is a source-level prioritization document, not runtime verification or authorization to change production code, CSS, layout, behavior, roles or permissions.


## 8.29 Navigation and state-transition accessibility acceptance

See [ACCESSIBILITY_STATE_TRANSITION_AND_RETURN_PATH_AUDIT.md](./ACCESSIBILITY_STATE_TRANSITION_AND_RETURN_PATH_AUDIT.md) for the source trace and E4/E5 matrix covering:
- bottom navigation and keyed screen remounts;
- territory list/map → detail → Back;
- Events → territory → Events return path;
- detail/profile/global-settings overlays and nested modal exit;
- Add Territory submit outcome after modal closure;
- event/profile/settings async mutations and list replacement;
- Telegram visibility return and polling refresh.

**Acceptance:** attach before/after focus targets, accessibility-tree snapshots, TalkBack announcements, scroll offsets, expanded/selected state and retry behavior for every journey and relevant role fixture. Source code does not prove runtime focus restoration or screen-reader announcement.

**Gate status:** BLOCKED until E4/E5 execution. No new navigation model, focus management, dialog semantics, Escape handling, scroll restoration or business-flow change is authorized by this documentation.


## 8.30 Loading, empty, error and retry-state acceptance

See [ACCESSIBILITY_LOADING_EMPTY_ERROR_STATE_AUDIT.md](./ACCESSIBILITY_LOADING_EMPTY_ERROR_STATE_AUDIT.md) for the source inventory and test matrix.

Before Gate E4/E5 can pass:
- prove initial loading is distinguishable from a successful empty result on every core screen;
- capture role/name/value/state and live-region mutations for delayed success, empty success, network failure, validation/authorization failure and retry;
- verify each error is announced once with appropriate urgency; do not blanket-convert status to alert;
- verify retry focus, stale-data wording, async result replacement and visibility refresh with synthetic fixtures;
- verify financial failure/success announcements without changing idempotency/retry semantics;
- complete the matching Telegram Android WebView/TalkBack matrix.

**Gate status:** BLOCKED. The document records source-backed risks and test requirements only. No UI, copy, timing, polling, retry, business logic or production behavior changes are authorized.


## 8.31 Role- and account-state accessibility acceptance

See [ACCESSIBILITY_ROLE_AND_ACCOUNT_STATE_MATRIX.md](./ACCESSIBILITY_ROLE_AND_ACCOUNT_STATE_MATRIX.md) for role-state definitions, source risks and R-01…R-10 synthetic fixtures.

Before Gate E4/E5 can pass:
- exercise all ten fixtures, including pending/rejected/verified nickname, member vs manager, inspector vs main inspector, profile load error and identity/membership change;
- compare accessibility tree and navigation order for each role without exposing privileged actions;
- verify read-only values remain discoverable and are not represented as editable;
- verify roster/admin actions announce their target context;
- verify transient default role never exposes unconfirmed controls;
- verify stale relationship controls disappear after refresh;
- confirm every denied operation remains rejected by the Worker, independently of client visibility.

**Gate status:** BLOCKED until synthetic E4 and Telegram Android WebView/TalkBack E5 evidence is attached. No role, permission, account or production behavior changes are authorized.


## 8.32 Dynamic collections and complex-control acceptance

See [ACCESSIBILITY_DYNAMIC_COLLECTIONS_AND_COMPLEX_CONTROLS_AUDIT.md](./ACCESSIBILITY_DYNAMIC_COLLECTIONS_AND_COMPLEX_CONTROLS_AUDIT.md) for the source snapshot and fixture matrix.

Before Gate E4/E5 can pass:
- verify keyboard access and active-descendant behavior for each date/time listbox, including month/year day clamping;
- verify map markers have reliable accessible names and Enter/Space activation, and map use has an equivalent accessible territory route;
- verify screenshot delete controls identify their target and gallery/lightbox navigation returns focus predictably;
- verify sticker pack disclosure, sticker `aria-pressed`, large-grid navigation and no-emoji fallback labels;
- verify issued-award loading/empty/error/delete/retry and focus after list mutation;
- complete the same journeys in Telegram Android WebView with TalkBack.

**Gate status:** BLOCKED pending isolated E4 evidence and E5 device transcripts. Do not change map geometry, date wheel behavior, gallery order, sticker grid layout, permissions or award semantics as part of this acceptance audit.


## 8.33 Dialog, disclosure and focus-lifecycle acceptance

See [ACCESSIBILITY_DIALOG_DISCLOSURE_AND_FOCUS_LIFECYCLE_AUDIT.md](./ACCESSIBILITY_DIALOG_DISCLOSURE_AND_FOCUS_LIFECYCLE_AUDIT.md) for the modal inventory and deterministic test matrix.

Before Gate E4/E5 can pass:
- inspect each modal variant's computed dialog role/name and background isolation;
- record initial focus, Tab/Shift+Tab boundaries, Escape behavior and return focus after button/backdrop close;
- exercise nested overlay paths and verify top-layer interaction, close order, z-index, body scroll and focus restoration;
- verify TalkBack enters/leaves each overlay correctly and announces headings/close controls;
- verify ProfileDisclosure expanded state and hidden descendants; test collapse while focus is inside;
- verify global theme-access expansion state and Lightbox keyboard navigation/return focus;
- verify icon-only resident and invite actions have unique contextual names.

**Gate status:** BLOCKED pending E4 browser evidence and E5 Telegram Android WebView/TalkBack transcripts. No modal redesign, layout, timing, navigation or interaction change is authorized by this audit.


## 8.34 Keyboard navigation and focus-indicator acceptance

See [ACCESSIBILITY_KEYBOARD_NAVIGATION_AND_FOCUS_INDICATOR_AUDIT.md](./ACCESSIBILITY_KEYBOARD_NAVIGATION_AND_FOCUS_INDICATOR_AUDIT.md) for the bounded source inventory and test matrix.

Before Gate E4/E5 can pass:
- complete Tab/Shift+Tab traversal on each core screen and modal, recording DOM/focus order;
- verify Enter/Space activation parity for native and custom controls;
- verify date listbox keyboard model, selected option, active descendant and scroll synchronization;
- verify map markers are keyboard reachable and the territory list offers a complete accessible alternative;
- verify theme selector group and nested buttons do not double-handle keys;
- capture computed focus indicators for every focusable control across supported themes and overlay contexts;
- verify read-only content remains discoverable while excluded from tab order;
- complete TalkBack swipe navigation and external-keyboard checks in Telegram Android WebView.

**Gate status:** BLOCKED pending isolated E4 keyboard evidence and E5 device transcripts. No tab-order, layout, role, permission or interaction change is authorized by this audit.


## 8.35 Contrast, color semantics and Android scaling acceptance

See [ACCESSIBILITY_CONTRAST_COLOR_AND_ANDROID_SCALING_AUDIT.md](./ACCESSIBILITY_CONTRAST_COLOR_AND_ANDROID_SCALING_AUDIT.md) for token-pair calculations and the device matrix.

Before Gate E4/E5 can pass:
- sample rendered foreground/background pairs after alpha compositing for all text, link, button, badge, field, border and focus states;
- resolve candidate contrast pairs against WCAG thresholds using actual text size/weight and adjacent surfaces;
- verify warning and success remain distinguishable without color alone;
- test all screens at 320 CSS px, 200% and 400% zoom where supported, with no loss of content or function;
- test Android system font size and display size separately and together at maximum;
- test TalkBack, magnification, reduced motion and available high-contrast/forced-color settings in Telegram Android WebView;
- capture modal reachability, fixed navigation, clipping, horizontal overflow and touch-target usability.

**Gate status:** BLOCKED pending composited E4 evidence and E5 physical-device transcripts. Token calculations are candidate findings, not complete WCAG certification. No palette, typography, layout, breakpoint or viewport changes are authorized by this audit.


## 8.36 Graphics, map markers and non-color state acceptance

See [ACCESSIBILITY_GRAPHICS_MARKERS_AND_NONCOLOR_STATE_AUDIT.md](./ACCESSIBILITY_GRAPHICS_MARKERS_AND_NONCOLOR_STATE_AUDIT.md) for the source inventory and test matrix.

Before Gate E4/E5 can pass:
- measure map marker artwork and button hit bounds over representative map regions, zoom levels and DPR;
- verify all territories remain reachable through the list alternative and TalkBack;
- measure screenshot delete control target and verify its contextual accessible name;
- verify equipped inventory state is unambiguous without color/glow alone;
- verify award icons have appropriate context and do not duplicate or omit award names;
- verify profile roles and event reminder states remain clear in grayscale and high contrast;
- test decorative imagery, accessible names and focus/pressed states on physical Telegram Android WebView.

**Gate status:** BLOCKED pending rendered E4 measurements and E5 device evidence. No geometry, palette, marker, icon, gallery or inventory changes are authorized by this audit.


## 8.37 Responsive layout and overflow acceptance

See [ACCESSIBILITY_RESPONSIVE_LAYOUT_AND_OVERFLOW_AUDIT.md](./ACCESSIBILITY_RESPONSIVE_LAYOUT_AND_OVERFLOW_AUDIT.md) for the source-backed candidate register and test matrix.

Before Gate E4/E5 can pass:
- test 320, 360, 380, 390, 448 CSS-pixel widths and portrait/landscape;
- test long Cyrillic/Latin/emoji/unbroken names, usernames, IDs, coordinates and prices;
- test 200%/400% zoom and Android maximum font/display scale;
- distinguish intentional horizontal scrollers and map clipping from unintended page/container overflow;
- record scrollWidth/clientWidth and bounding boxes for critical controls;
- verify truncated content remains available to keyboard and TalkBack users;
- verify two-column customization cards and absolute admin actions do not collide;
- verify modal actions remain reachable with Android keyboard and safe-area changes.

**Gate status:** BLOCKED pending isolated E4 viewport evidence and E5 Telegram Android WebView transcripts. No layout, geometry, grid, typography or overflow change is authorized.


## 8.38 Forms, validation, submission and draft-retention acceptance

See [ACCESSIBILITY_FORMS_VALIDATION_SUBMISSION_AND_DRAFT_RETENTION_AUDIT.md](./ACCESSIBILITY_FORMS_VALIDATION_SUBMISSION_AND_DRAFT_RETENTION_AUDIT.md) for source evidence and the deterministic test matrix.

Before Gate E4/E5 can pass:
- inspect every audited field's computed accessible name, role, required/invalid state, hint and error relationship;
- test empty, whitespace, boundary, Unicode, paste, IME, numeric overflow and locale-sensitive input;
- verify invalid-submit announcement, focus destination and recoverability of the draft;
- simulate server validation, malformed JSON, network loss, timeout and retry;
- prove resident invite/add and reply drafts are retained or intentionally discarded only after a confirmed outcome;
- prove event idempotency across server-commit/response-loss/retry, draft edit and account-generation change;
- verify file-picker cancel, invalid/oversize file, same-file reselection and upload recovery;
- repeat representative journeys with TalkBack and the Android keyboard in Telegram WebView.

**Gate status:** BLOCKED pending isolated E4 failure/retry/draft evidence and E5 Telegram Android WebView/TalkBack transcripts. No field, validation, persistence, payload, retry, idempotency, layout or business-rule change is authorized by this audit.


## 8.39 Cancel, exit, navigation and recovery acceptance

See [ACCESSIBILITY_CANCEL_EXIT_NAVIGATION_AND_RECOVERY_AUDIT.md](./ACCESSIBILITY_CANCEL_EXIT_NAVIGATION_AND_RECOVERY_AUDIT.md).

Before E4/E5 can pass:
- prove Add Territory recovery when the modal closes before a failed/uncertain POST response;
- prove profile settings close flush sends the latest debounced state once and exposes failure recovery;
- verify event creation's session-only draft policy and idempotent retry across navigation, backgrounding and reload;
- verify explicit event-editor cancellation and destructive-confirmation cancel behavior;
- test territory/recruitment draft behavior during prop refresh and screen unmount;
- prove reply text recovery after send failure;
- unmount map upload during decode, XHR and publication polling; distinguish client cancellation from server commit;
- verify publication marker resume and removal only after validated publication;
- repeat critical paths in Telegram Android WebView with TalkBack and real background/foreground transitions.

**Gate status:** BLOCKED pending isolated E4 lifecycle/failure evidence and E5 Telegram Android WebView/TalkBack transcripts. This audit authorizes no lifecycle, persistence, retry, cancellation, navigation or UI change.


## 8.40 Concurrent request and state-consistency acceptance

See [ACCESSIBILITY_CONCURRENT_REQUESTS_AND_STATE_CONSISTENCY_AUDIT.md](./ACCESSIBILITY_CONCURRENT_REQUESTS_AND_STATE_CONSISTENCY_AUDIT.md).

Before E4/E5 can pass:
- resolve customization full catalog and lite balance requests in both orders and prove loading/error state remains truthful;
- switch account scope during delayed reads and prove no cross-scope data is committed;
- execute concurrent item/tag reorders with reversed response order and verify server/UI reconciliation;
- switch territory while detail requests resolve out of order and verify the per-territory payload cache;
- change Telegram identity during a slow territory summary request and prove old identity data cannot leak or block indefinitely;
- interleave feedback mutations and follow-up reads to exclude stale snapshot overwrite;
- fail a middle marker/award queue operation while changing territory and prove final inventory matches authoritative state;
- test degraded→degraded→complete territory summaries and map load generation replacement;
- repeat critical races in Telegram Android WebView with TalkBack and background/foreground transitions.

**Gate status:** BLOCKED pending isolated E4 interleaving evidence and E5 Telegram Android WebView/TalkBack transcripts. This audit authorizes no concurrency, cache, loading/error, optimistic update, queue, API or business-logic change.


## 8.41 Financial write, idempotency and balance-recovery acceptance

See [ACCESSIBILITY_FINANCIAL_WRITES_IDEMPOTENCY_AND_BALANCE_RECOVERY_AUDIT.md](./ACCESSIBILITY_FINANCIAL_WRITES_IDEMPOTENCY_AND_BALANCE_RECOVERY_AUDIT.md).

Before E4/E5 can pass:
- prove treasury debit/credit and operation status commit atomically; same-key replay never moves balance twice;
- prove same key with changed account/type/target/amount is rejected;
- simulate committed request with lost response and retry using the same browser token;
- test localStorage/sessionStorage denial and memory-only token loss on WebView restart;
- prove simultaneous purchases grant one inventory row and debit once; verify spend journal matches;
- simulate successful purchase followed by failed catalog refresh and verify recovery;
- test banker Telegram update replay and crash boundaries before/after balance+ledger batch;
- test personal/treasury Telegram withdrawal replay and deletion-lock behavior;
- test discount operation replay and preserve the no-blind-replay rule for decrease operations;
- reconcile balances, financial_operations, bank_transactions, visual_discount_operations, inventory and gem_spend_log;
- keep recovery SQL SELECT-only and execute only against the confirmed disposable environment;
- repeat key journeys in Telegram Android WebView with TalkBack.

**Gate status:** BLOCKED pending Cloudflare-compatible disposable-D1 failure/concurrency evidence and E5 Telegram Android WebView/TalkBack transcripts. This audit authorizes no accounting, schema, API, retry, storage, notification or business-logic change.

## 8.42 Gem economy, inventory and ledger-consistency acceptance

See [ACCESSIBILITY_GEM_ECONOMY_AND_INVENTORY_LEDGER_AUDIT.md](./ACCESSIBILITY_GEM_ECONOMY_AND_INVENTORY_LEDGER_AUDIT.md).

Before E4/E5 can pass:
- enumerate all balance mutations and zero-balance initializers reachable from Worker composition; prove that row initialization is not a currency grant;
- reconcile personal and territory balance changes with `financial_operations` and `bank_transactions`;
- prove banker update replay cannot apply a second credit/debit and document that a manual debit+credit pair is not an atomic transfer;
- prove deposit, donation, manager withdrawal and Telegram withdrawal idempotency with their existing operation IDs;
- verify Telegram withdrawal notification failure separately from external payout settlement; do not treat an internal debit as proof of payout completion;
- reconcile visual purchase balance debit, `user_items` / `city_items` grant and `gem_spend_log` in one committed batch;
- verify achievement rewards and main-inspector inventory grants/removals are non-financial inventory operations;
- verify achievement gem progress semantics and personal-purchase territory attribution, including the no-affiliation case;
- simulate account cleanup and explicitly decide whether deleting `gem_spend_log` should reduce historical territory achievement progress;
- verify item removal/deactivation has no implicit refund and test the separately approved refund policy if one is ever introduced;
- verify whether personal `user_items` rows intentionally remain after a customization item is deactivated, and define the expected reactivation/retirement behavior;
- reconcile inventory source labels, achievement award history and all purpose-specific journals without inventing a unified ledger;
- repeat critical paths in Telegram Android WebView with TalkBack and lost-response/relaunch scenarios.

**Gate status:** BLOCKED pending isolated Cloudflare-compatible D1 reconciliation/failure evidence, the achievement-history retention decision and E5 Telegram Android WebView/TalkBack transcripts. This audit authorizes no economy, inventory, schema, account-deletion, API, role, permission or business-logic change.

## 8.43 Balance display and cross-screen freshness acceptance

See [ACCESSIBILITY_BALANCE_DISPLAY_AND_CROSS_SCREEN_REFRESH_AUDIT.md](./ACCESSIBILITY_BALANCE_DISPLAY_AND_CROSS_SCREEN_REFRESH_AUDIT.md).

Before E3/E4 can pass:
- render multiple treasury cards for one user; after a deposit in one, prove every visible card shows the same personal balance and only the selected treasury changes;
- simulate first-load `GET /api/treasury` failure and verify the UI does not show unknown balances as confirmed zero;
- simulate failure of the donation modal's initial lite balance read; verify visible error/retry feedback and preserve server-side validation;
- let a visual purchase POST commit, then fail the follow-up full catalog GET; verify the committed purchase is distinguishable from the refresh failure and stale balance is not represented as current;
- delay full and lite customization responses across account-scope switches and prove stale responses cannot overwrite the active scope;
- verify actual `voxygen:currency-changed` producers, subscribers and conditional screen lifecycle; do not assume it is a global balance store;
- compare displayed personal/treasury values with synthetic D1 and exact response payloads.

E5 repeats the journeys in Telegram Android WebView with TalkBack, network interruption, background/foreground and relaunch. Keep the existing screen order, geometry, controls, financial operation IDs, account-scope semantics and server-side validation unchanged.

**Gate status:** BLOCKED pending deterministic component/browser evidence and E5 Telegram Android WebView/TalkBack transcripts. This section authorizes no UI, API, Worker, database, financial or layout implementation.

## 8.44 Visual purchase price, scope and recovery acceptance

See [ACCESSIBILITY_VISUAL_PURCHASE_PRICE_SCOPE_AND_RECOVERY_AUDIT.md](./ACCESSIBILITY_VISUAL_PURCHASE_PRICE_SCOPE_AND_RECOVERY_AUDIT.md).

Before E3/E4 can pass:
- switch between personal and treasury accounts with delayed / failed reads; never leave the prior balance displayed as the selected account's current balance;
- change item price after catalog load and expire / change a discount after catalog load; compare the amount shown immediately before Buy with the committed server-side debit and the UI's success result;
- expire a discount inside the 15-second client countdown interval; ensure the user is not shown a discounted price while the server silently charges the undiscounted price;
- mutate the discount between the purchase service's read and the D1 batch; verify rejection and no partial balance / inventory / spend-log changes;
- verify personal and treasury purchase paths debit only the selected account and grant exactly one matching inventory row;
- issue concurrent same-item purchases and rapid taps; prove one debit, one ownership row, at most one spend-log row and one purchase notification;
- commit a purchase but drop its response; retry safely and reconcile current balance / ownership;
- fail the post-commit catalog GET; do not present stale balance or stale unowned state as current;
- verify invalid / revoked treasury scope returns an authorization error and never falls back to personal balance.

The direct Buy action currently has no confirmation step. Do not add a confirmation dialog or alter the purchase interaction without a separate product decision. Keep server-side price calculation and atomic debit / inventory / journal batch authoritative. E5 must repeat the critical paths in Telegram Android WebView with TalkBack and offline / relaunch cases.

**Gate status:** BLOCKED pending deterministic browser / component evidence, disposable Cloudflare-compatible D1 purchase evidence and E5 Telegram Android WebView/TalkBack transcripts. This section authorizes no application, layout, API, Worker, database or financial implementation.

## 8.45 Visual inventory, marker equipment and lifecycle acceptance

See [ACCESSIBILITY_VISUAL_INVENTORY_EQUIPMENT_AND_LIFECYCLE_AUDIT.md](./ACCESSIBILITY_VISUAL_INVENTORY_EQUIPMENT_AND_LIFECYCLE_AUDIT.md).

Before E3/E4 can pass:
- verify personal inventory remains bound to the user identity after leaving / being removed from a territory; no accidental deletion, refund or transfer;
- verify treasury and achievement inventory remains bound to the territory through roster and owner changes, and territory deletion cleans its city-owned rows;
- test marker validation for active status, exact marker tag, ordinary/government type, and city/current-roster ownership;
- remove or demote a resident whose personal item is equipped; verify reconciliation clears that ineligible marker and the next eligible marker is selected deterministically;
- soft-delete a catalog visual personally owned by a current member; preserve \`user_items\`, clear marker references and ensure inactive visual is absent from territory available-marker data;
- edit an equipped item's tag / government type and verify reconciliation;
- test the null-marker API path and next catalog GET; do not decide whether marker-empty is allowed without product approval;
- queue rapid marker changes, force intermediate and final failures, and compare the final UI state/notices with persisted server state.

The current inventory picker has no explicit clear action and the existing catalog loader auto-selects the first eligible marker when the stored value is empty. Do not add a clear control or change this behavior without a separate product decision. Keep ownership provenance, role checks and layout lock intact.

**Gate status:** BLOCKED pending deterministic browser/component evidence, disposable Cloudflare-compatible D1 lifecycle evidence and E5 Telegram Android WebView/TalkBack transcripts. This section authorizes no application, layout, API, Worker, database or ownership implementation.

## 8.46 Achievement reward lifecycle gate

See [ACCESSIBILITY_ACHIEVEMENT_REWARD_RULES_AND_DELIVERY_AUDIT.md](./ACCESSIBILITY_ACHIEVEMENT_REWARD_RULES_AND_DELIVERY_AUDIT.md) for the source-level journey map from progress metrics through evaluation, city inventory grant, award ledger, notification and replay.

Preserve the intentional dual acquisition rule: achievement-enabled visuals can be earned **or purchased** through the existing catalog. This is a product rule, not a bug and not a proposed change.

Before any future lifecycle refactor, E3/E4 isolated QA should cover concurrent evaluator replay, criteria edits after award, disable/soft-delete/reactivation, territory deletion/history retention and notification failure/retry. These are coverage candidates only. No change to award criteria, economy, purchase availability, notification policy or database schema is authorized by this audit.
