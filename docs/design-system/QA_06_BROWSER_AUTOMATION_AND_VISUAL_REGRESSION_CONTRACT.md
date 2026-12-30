# QA-6 — Browser Automation & Visual Regression Runner Contract

**Дата:** 30 декабря 2026  
**Статус:** проектный контракт; browser runner, зависимости, CI job и runtime captures не внедрены.  
**Зависимости:** QA-1 (frontend endpoint configuration), QA-2 (local Worker/D1 bootstrap), QA-3 (Telegram/media/notification adapters), QA-4 (local auth/role fixtures), QA-5 (local map/media/network isolation), Visual Regression Baseline и Baseline Capture Runbook.

> QA-6 определяет безопасный способ автоматизированной браузерной проверки. Он не разрешает менять production UI, геометрию, структуру экранов, порядок элементов, роли, права, маршруты, API, данные или поведение. Playwright и другие browser packages на этом этапе не добавляются.

## 1. Цель и границы

Создать воспроизводимый runner, который после реализации QA-1—QA-5 сможет:
- поднимать только изолированный frontend + local Worker + disposable local D1;
- загружать синтетические actor/role fixtures и локальные media/map fixtures;
- проверять согласованные viewport и состояния Core Screens 01–05;
- собирать E3 screenshots и E4 DOM/geometry measurements;
- выявлять визуальные, структурные, консольные и сетевые регрессии;
- сохранять артефакты и metadata для ручной проверки;
- блокировать тест, если приложение пытается выйти за локальную network boundary.

QA-6 — контракт и выбор архитектуры. Он не означает, что браузерные тесты, screenshot baseline или Telegram WebView QA уже существуют.

## 2. Проверенная исходная точка

На ветке Blueprint проверены:
- Node.js 22 в существующем CI;
- root scripts: `npm test`, `npm run build`, `npm run dev`;
- `npm test` использует Node built-in test runner и theme check;
- `vite.config.js` содержит React plugin, без proxy или endpoint override;
- `package.json` не содержит Playwright, Puppeteer, Cypress или browser automation runner;
- production API и map asset origins заданы в frontend configuration;
- текущий validate workflow запускается на push в main и pull_request, направленный в main; PR #285 направлен в docs/voxygen-visual-canon, поэтому этот workflow не гарантирует запуск на PR #285.

Следствие: нельзя запускать текущий `npm run dev` как будто это автономная локальная среда. Пока QA-1—QA-5 не реализованы и не проверены, browser runner не должен открывать приложение для сценариев, способных обращаться к production Worker/D1, Telegram или внешним map/media origins.

## 3. Решение по browser automation framework

**Кандидат для отдельной технической оценки — Playwright.** Причины: управление Chromium, детерминированные viewport/context, скриншоты, locator/accessibility-oriented APIs, network routing, console/page errors и trace artifacts.

Это не утверждение, что Playwright уже установлен или одобрен к внедрению. До добавления зависимости нужно проверить:
1. совместимость с Node 22 и текущим package manager/lockfile;
2. поддержку Telegram WebView limitations отдельно от desktop Chromium;
3. размер и способ установки browser binaries в CI;
4. изоляцию network и запрет внешнего egress;
5. лицензионные/CI ограничения и artifact retention;
6. поддержку screenshot diff и geometry snapshots без привязки к одному pixel score.

Puppeteer/Cypress не добавлять параллельно «на всякий случай». Выбрать один runner после короткого spike в отдельном техническом решении. Root dependencies и workflow в рамках QA-6 не менять.

## 4. Runner architecture and prerequisites

Runner должен быть оркестратором уже изолированной среды, а не заменой QA-1—QA-5.

Порядок запуска:
1. Проверить commit SHA, Node version, dependency lock integrity и runner configuration.
2. Создать новый disposable local D1 instance/database.
3. Выполнить согласованный schema + initialization/migration bootstrap из QA-2.
4. Проверить schema invariants до seed.
5. Загрузить deterministic fixtures и synthetic signed Telegram initData по QA-4.
6. Поднять local Worker с default-deny egress boundary по QA-3/QA-5.
7. Поднять frontend с explicit local endpoint profile по QA-1.
8. Проверить health/readiness endpoints и origin allowlist.
9. Создать новый browser context; service workers отключить или блокировать, cache/storage очищать между независимыми сценариями.
10. Запустить screen/state matrix, собрать E3/E4 и network/console evidence.
11. Закрыть browser, остановить процессы, удалить disposable D1 и временные файлы.
12. Сохранить только обезличенные артефакты и run manifest.

Если любой prerequisite отсутствует, runner должен завершаться fail-closed до открытия приложения. Не допускается «best effort» fallback на production origins.

## 5. Deterministic browser profile

Для каждого run фиксировать:
- browser engine, точную версию и executable revision;
- OS/runner image;
- Node version и lockfile hash;
- viewport CSS width/height;
- deviceScaleFactor;
- locale, timezone и color scheme;
- reduced-motion preference;
- deterministic clock/frozen time, если тестируемый экран зависит от даты;
- fonts и font-loading readiness;
- fixture bundle/version и synthetic actor role;
- theme identifier;
- commit SHA, branch, build ID и run ID.

Default browser profile:
- Chromium candidate, pinned exact browser build;
- locale `ru-RU`;
- timezone `Europe/Amsterdam` only as an explicit test fixture setting, not as inferred user location;
- color scheme/theme set explicitly per test;
- animations and transitions disabled for screenshot capture through runner-level reduced-motion/test style, without changing production CSS;
- wait for document fonts and image/media readiness;
- deterministic time and data; no real user profile or production records.

If a test needs another locale/timezone/theme, declare it in its own case and include it in the manifest. Do not silently inherit host machine settings.

## 6. Viewport matrix

Minimum viewport profiles, matching the Visual Regression Baseline:
- V320: 320 × 700 CSS px;
- V360: 360 × 800 CSS px;
- V390: 390 × 844 CSS px;
- V844L: 844 × 390 CSS px (landscape).

Set a fixed deviceScaleFactor per profile and record it; use one canonical value for the first Chromium baseline (recommended 1) so screenshot pixel dimensions remain predictable. If a later device-emulation profile uses DPR 2 or 3, it is a separate baseline, not a replacement for the canonical CSS viewport set.

Do not infer physical Android rendering from desktop Chromium screenshots. Real Telegram Android WebView and TalkBack remain E5 manual checks.

## 7. Screen/state coverage

Use the authoritative state matrices in the screen contracts and Visual Regression Baseline:
- Core Screen 01: Map/Territories, recruitment, ratings, FAQ and add-territory modal, map interactions where fixture-supported.
- Core Screen 02: ordinary/government territory, ratings, donation visibility, gallery, residents, review/reply states and modals.
- Core Screen 03: profile identity, inventory, treasury, territory management, role variants, disclosures and settings.
- Core Screen 04: Visual catalogue, filters, item states and inspector-only management states.
- Core Screen 05: event create/edit/list/card/reminder and cover states.

The runner must not invent or force unsupported UI states. Each case references a source-backed state/fixture ID. Missing fixture/state coverage is reported as NOT COVERED, never as PASS. Role-specific cases use only synthetic actors from QA-4.

## 8. Locator and testability policy

Priority:
1. accessible role + accessible name;
2. label, placeholder or other stable semantic locator;
3. existing stable component/test hook with documented meaning;
4. narrowly scoped structural locator tied to a known parent.

Avoid brittle selectors based on generated class names, nth-child, incidental DOM depth, text fragments that can change with copy, or CSS style strings.

Adding `data-testid` to production components is not an automatic QA requirement. If a semantic locator is unavailable, document the gap and propose a minimal testability hook for separate review. Such a hook must not alter layout, DOM order, focus behavior, accessibility tree, component state or business behavior. No production attributes are added by this documentation PR.

Every test locator must assert expected count and relevant role/state. A test must fail clearly when it matches zero or multiple unintended elements.

## 9. E3 screenshot artifacts

For each case, capture:
- full page/screen screenshot;
- focused component/modal screenshot when useful;
- raw lossless PNG;
- side-by-side before/after;
- 50% opacity overlay;
- difference image;
- metadata manifest.

Manifest fields: repository, branch, full commit SHA, build ID, runner version, browser/version, OS image, viewport, DPR, locale, timezone, theme, synthetic actor/role, fixture ID, test case ID, deterministic timestamp, screenshot file names and capture result.

Never include Telegram IDs, bot tokens, cookies, initData, real balances, personal data, private user content or production URLs with secrets in artifacts/logs. Redact request headers and query strings before persistence.

## 10. E4 geometry and DOM measurements

For named key elements, collect:
- locator semantic name and expected count;
- bounding box x/y/width/height in CSS px;
- DOM order and parent context;
- computed typography and line count;
- padding, margin, gap, border, radius and shadow;
- visibility, enabled/disabled, expanded/selected state;
- scroll container bounds and scroll position;
- fixed/sticky positioning and safe-area-related offsets where measurable.

Compare geometry independently of pixel screenshots. The initial contract for visual-only work is zero intentional change to element position, size, order, hierarchy, scroll behavior and hit area unless separately approved. Any non-zero movement beyond measurement noise is a review failure, not a harmless visual diff.

Tolerance must be defined per measurement and justified by browser/device noise. Do not set one broad global tolerance. A threshold must not hide a changed layout, clipped text, altered line wrapping or reduced touch target.

## 11. Visual diff and approval

A global similarity score is never sufficient for acceptance. Font rasterization, antialiasing and platform rendering can create pixel noise.

The runner should:
- compare identical viewport/fixture/theme/browser profiles;
- produce raw and normalized diffs separately;
- classify expected color/typography changes separately from geometry;
- highlight changed regions;
- preserve baseline and candidate images;
- attach manifest and measurement report.

Baseline update policy:
- no automatic snapshot replacement on test failure;
- no blanket “accept all” update;
- every changed snapshot reviewed by a human;
- reviewer records intended change, screen/state, affected elements and approval reference;
- unrelated screens and viewports must remain unchanged;
- retain previous approved baseline and provenance.

A passing screenshot diff does not waive functional, permission, interaction or accessibility checks.

## 12. Network, console and security gates

The browser must run under QA-5 exact-origin allowlist and default-deny policy:
- allow only declared local frontend, Worker and local fixture/media origins;
- block/fail all unknown origins, redirects and external resources;
- block production workers.dev, api.telegram.org, api.github.com, GitHub Release URLs and arbitrary CDN/image hosts;
- record request URL origin, method, status, redirect chain and blocked reason, with sensitive query/header data redacted;
- intercept and audit both Fetch API requests and XMLHttpRequest; a fetch-only route handler is insufficient because WorldMapUploadPanel uploads the map through XHR to /api/map;
- use a deterministic browser clock for periodic refreshes, countdowns, debounce/expiry timers and the map-publication polling loop; freeze or explicitly advance these timers during baseline capture;
- replace map upload/publication with a synthetic local adapter and local manifest/preview fixtures; test upload progress, timeout, abort, five-second polling, resume marker and unmount cleanup without contacting production;
- fail on any attempted forbidden request, even if the request was blocked successfully;
- capture uncaught page errors, console errors, failed requests and unexpected responses;
- reject service worker registration or ensure it is disabled/cleared for the context;
- no real Telegram calls, notifications, upload delivery or production credentials.

Browser interception is supplementary. It does not replace Worker/network-level egress enforcement from QA-5.

### 12.1 Existing test-suite boundary

The current map-upload UI test checks source tokens for XMLHttpRequest headers, progress and publication-resume markers; it does not execute a fake XHR transport or a deterministic clock. User-settings loading tests similarly assert polling intervals and timer cleanup through source inspection. These tests are useful contract checks but do not establish browser runtime behavior.

The browser runner must add independent behavioral coverage for XHR upload progress, timeout, abort, manifest polling, resume after reload, timer advancement, visibility changes, component unmount and listener/interval cleanup. Keep these QA tests separate from production behavior tests; do not rewrite production tests to force a desired UI or runtime implementation.

## 13. Failure and flake policy

Hard failures:
- missing isolation prerequisite or production endpoint detected;
- forbidden egress attempt;
- unhandled page error or unexpected console error (allowlist only with reason);
- missing required screen/state fixture;
- locator ambiguity;
- geometry invariant violation;
- screenshot mismatch outside approved tolerance;
- test data leakage across independent cases;
- runner cleanup failure.

Flake handling:
- one controlled retry may collect diagnostic evidence, but must not convert a failed first attempt into a clean pass;
- report first-attempt and retry outcomes separately;
- do not increase timeouts or pixel thresholds to mask nondeterminism;
- quarantine only with an issue, owner, reason and expiry/review date;
- repeated failure must be reproducible locally before a baseline is changed.

## 14. CI integration

CI integration is a later implementation step, after QA-1—QA-5 runtime is complete and verified. Keep visual QA as a separate job from existing unit/build checks.

Proposed CI stages:
1. install pinned dependencies/browser;
2. validate local-only environment configuration;
3. bootstrap disposable local Worker/D1 and fixtures;
4. run browser matrix;
5. upload redacted artifacts and report;
6. always tear down local processes and database.

Do not change `.github/workflows/validate.yml` or its branch filters in QA-6. Resolve stacked PR/base behavior deliberately; do not retarget PR #285 or alter PR #284 dependency merely to trigger CI. CI secrets must not contain production BOT_TOKEN, Telegram credentials or production database identifiers.

Artifact retention and access policy must be agreed before enabling CI uploads. Never upload real personal data.

## 15. E5 manual QA remains mandatory

Browser automation does not replace:
- Telegram Android WebView verification;
- real Android viewport and keyboard behavior;
- TalkBack announcements/focus order;
- touch gestures and hit areas;
- Android Back and modal lifecycle;
- device-specific safe areas and WebView differences.

Record device, Android, Telegram and WebView versions, viewport, role fixture, steps, result and evidence. Manual checks remain pending until performed on target devices.

## 16. Acceptance criteria

QA-6 contract is complete when:
- framework candidate and evaluation criteria are documented;
- launch is explicitly gated by QA-1—QA-5;
- viewport and deterministic environment are pinned;
- screen/state coverage points to existing contracts;
- locator policy avoids brittle selectors;
- E3 screenshot and E4 geometry artifacts are defined;
- visual baseline approval is human-controlled;
- network, console, privacy and cleanup gates are explicit;
- CI integration is deferred until isolation exists;
- E5 manual Telegram WebView/accessibility remains separate;
- no production runtime, UI, CSS, API, Worker, DB, dependency or workflow changes are included.

## 17. Explicit non-goals

This document does not:
- install Playwright or any browser package;
- add test IDs to application components;
- create browser tests or baseline screenshots;
- change viewport behavior, layout or styling;
- modify Vite, API origins, Worker, D1 or Telegram adapters;
- change CI workflows, branch filters or PR base;
- approve visual implementation.

**Next dependency:** after QA-6, implement the isolated runtime only through separately reviewed implementation work based on QA-1—QA-6. First successful E3/E4 run must be recorded as a new evidence result; it must not be retroactively claimed from E1/E2.


## 17. Deterministic browser environment and viewport contract

The 30 December 2026 source pass confirms that viewport and rendering inputs are not interchangeable and must be captured separately:
- CSS viewport width/height and orientation are explicit test inputs; record physical screenshot dimensions separately.
- `window.devicePixelRatio` directly affects Deep Zoom tile-level selection in `src/features/world-map/VoxMap.jsx` (clamped to 1–3). Pin DPR for map screenshots and geometry comparisons; a DPR change can legitimately change requested tile levels without changing map state.
- `ResizeObserver` drives map tile refresh after its viewport element changes size. The browser harness must await observer delivery and the resulting animation frame/tile refresh before capture; do not capture between resize and settled layout.
- `window.visualViewport` height and `offsetTop` drive the Add Territory modal bounds. Test the stable viewport and keyboard-open/keyboard-closed states separately, recording visual viewport values as well as layout viewport values.
- `src/main.jsx` calls Telegram WebApp `ready()` and `expand()`; App shell setup also interacts with Telegram WebApp controls. A deterministic browser fixture must provide an explicit Telegram WebApp shim and record which methods/events are exercised. Do not silently substitute a generic browser for Telegram behavior.
- Source search in the reviewed frontend modules found no `matchMedia`, `prefers-color-scheme` listener, or `prefers-reduced-motion` listener. Voxygen theme selection is application/settings state; do not infer it from the host OS theme. Reduced-motion behavior must be assessed from actual CSS/component behavior, not assumed from an unobserved media-query hook.

Required pinned manifest fields: browser engine/version, CSS viewport, DPR, orientation, locale, timezone, color scheme as an explicit browser setting, font readiness, Telegram shim version/configuration, visualViewport dimensions/offsets, keyboard state, and fixture/role/theme. Use a fresh isolated browser context per independent baseline suite. Record any field the runner cannot control as a coverage limitation.

## 18. App lifecycle, viewport and timer determinism

The source audit identifies these lifecycle inputs and capture hazards:
- App shell and Events/Profile/Settings refresh on `visibilitychange`; some intervals are 15 seconds and others 60 seconds. A hidden-to-visible transition can trigger an immediate request in addition to the periodic schedule.
- Events countdown updates every 15 seconds; profile refresh every 60 seconds; user settings refresh every 15 seconds and may schedule an expiry-triggered refresh; Global Settings also schedules expiry and visibility refresh.
- App shell territory refresh runs every 60 seconds only while the cities screen is active and no territory is selected.
- Map rendering uses `requestAnimationFrame`, delayed tile refresh and resize events; cleanup cancels scheduled frame/timers. The map also depends on element resize observation and DPR.
- Add Territory modal subscribes to `visualViewport` resize/scroll and window resize, then removes those listeners on unmount.

Acceptance requirements:
1. Use a fake clock for intervals, timeouts, expiry, debounce and countdown; freeze it during passive screenshot capture unless the target state explicitly requires time advancement.
2. Model `document.visibilityState` transitions deliberately. Assert the exact expected request count on initial mount, hidden state, visible transition and subsequent interval tick; do not allow real wall-clock intervals to race the capture.
3. Dispatch controlled window resize and visualViewport resize/scroll events. Await React updates, ResizeObserver delivery, animation frames and local fixture responses before taking screenshots.
4. Capture Add Territory modal with keyboard closed/open using deterministic visualViewport height/offsetTop; verify modal geometry returns to baseline after keyboard close.
5. Keep Telegram WebApp `ready`, `expand`, swipe/viewport methods and event callbacks inside the local shim; assert no real Telegram bootstrap or production origin is needed in the isolated browser.
6. Assert cleanup of intervals, timeouts, animation frames, ResizeObserver and DOM listeners on screen change/unmount. Include a remount test to detect duplicate polling/listeners.
7. Keep theme and reduced-motion inputs explicit and stable; wait for required local fonts to finish loading before E3/E4 capture.

This section records source-derived requirements, not completed browser tests or runtime evidence. It does not change application viewport behavior, timer semantics, Telegram integration or CSS. E3/E4 and Gate 5 remain pending.
