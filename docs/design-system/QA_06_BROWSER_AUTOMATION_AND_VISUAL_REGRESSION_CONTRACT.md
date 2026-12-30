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


## 19. Pointer, touch, wheel and scroll interaction contract

The 30 December 2026 source pass identified several distinct interaction models. They must be tested independently; a generic click-only browser suite is insufficient.

| Surface | Source behavior | Deterministic test requirements |
|---|---|---|
| World map | `VoxMap.jsx` uses Pointer Events, pointer capture, one-pointer pan, two-pointer pinch, wheel zoom, clamped transforms, 110 ms tile refresh, requestAnimationFrame paint and 180 ms view-state debounce. | Exercise mouse/pen/touch pointer types, pointer capture, second-pointer arrival/removal, pointercancel, lost capture, wheel delta and cursor anchor, zoom bounds, reset, resize and cleanup. Assert transform and tile requests after scheduled work settles. Keep map marker clicks distinct from drag gestures. |
| Screenshot lightbox | `App.jsx` records a single-touch start/end; horizontal swipe threshold is 45 CSS px and must dominate vertical movement by 1.25×. Tap toggles 2.2× zoom around the tap origin. It locks body overflow while mounted. | Test left/right swipe, vertical gesture rejection, zoomed swipe suppression, tap zoom origin, image changes resetting zoom, close, and body overflow restoration. Record the pre-open body overflow value and test nested/overlapping overlay lifecycle without assuming it is always empty. |
| Theme chooser | `App.jsx` uses horizontal touch swipe (36 CSS px and 1.2× horizontal dominance) and ArrowLeft/ArrowRight on a focusable group. | Test swipe direction/threshold, vertical gesture rejection, keyboard direction, first/last item bounds and focus retention. Do not treat this gesture as the same threshold as the screenshot lightbox. |
| Event date/time wheel | `DateTimeFields.jsx` uses independently scrollable listboxes, 36 px rows, vertical scroll snap, pointer/touch interaction guards, a 190 ms settle delay and programmatic scroll synchronization through requestAnimationFrame. | Test touch drag, pointer cancellation, native inertia/snap, option click, value-to-scroll synchronization, month/year day clamping, keyboard navigation and screen-reader selected-option announcement. Advance fake timers through the 190 ms settle boundary and await animation frames. |
| Screenshot strip | `TerritoryScreenshotsPanel.jsx` uses a horizontally scrollable strip with hidden scrollbar styling. | Test horizontal touch/trackpad scrolling, focus reachability of each thumbnail and delete/upload action, scroll position when an item is opened/deleted, and narrow viewport overflow. |
| Settings content | The settings modal has its own vertical scroll container with `overscroll-behavior:contain` and touch momentum scrolling. | Test inner scroll boundaries, background scroll containment, keyboard-open viewport changes, and preserving the intended scroll position while editing settings. |

For every gesture test, record input type, start/end coordinates, elapsed time, pointer/touch count, scroll offset, viewport, DPR and resulting state. Use fixed CSS-pixel coordinates and deterministic pointer/touch event sequences; do not rely on physical-device timing for automated regression. Keep a separate manual Telegram Android WebView pass for native momentum, system gestures and TalkBack.

## 20. Focus, keyboard, overlay and scroll-state contract

Source findings and limitations:
- The shared `.press:focus-visible` rule provides a visible outline for controls carrying that class. Inputs/textareas/selects use custom focus border and shadow rules; several field rules explicitly remove the browser outline. Verify the computed visible indicator on every interactive control rather than inferring it from one shared selector.
- The theme chooser has explicit ArrowLeft/ArrowRight handling. The event wheel exposes `role=listbox`, `role=option`, `aria-activedescendant` and `tabIndex=0`, but the inspected component contains no explicit keydown handler. Verify actual keyboard behavior and announcements; do not assume native listbox keyboard semantics from ARIA attributes alone.
- The reviewed App shell contains no global Escape-key handler or general focus-trap implementation. This is a bounded source finding, not proof about every nested component or Telegram's native behavior. Capture current focus entry, tab order, close-button reachability, close behavior and focus destination after each overlay closes. Do not add a focus trap, Escape behavior or focus restoration as part of this audit.
- The screen wrapper is keyed by screen and selected territory; navigation changes the screen and selection. No explicit document scroll-position save/restore was found in the reviewed App shell. Record actual scroll behavior on screen switch, territory open/back, modal open/close and app visibility return. Treat any desired scroll restoration change as a separate behavior proposal requiring approval.
- Lightbox body scroll lock writes `document.body.style.overflow='hidden'` and cleanup writes an empty string. Test the prior inline value and nested overlay order; report any mismatch as a finding rather than changing the production implementation during visual QA.
- The App shell disables Telegram vertical swipes while mounted and re-enables them on cleanup. The browser Telegram shim must record these calls and test mount/unmount/remount without leaking the disabled state.

Required keyboard/focus scenarios:
1. Tab and Shift+Tab through every screen's controls in visual/DOM order; capture focused element and computed outline/box-shadow.
2. Enter/Space activation for buttons and native controls; Arrow keys for segmented/range/listbox controls where applicable; Home/End/PageUp/PageDown for wheel/listbox behavior where expected.
3. Open and close each modal with its existing controls; verify focus is visible and no focus is lost to a removed DOM node. Do not invent a new dismissal shortcut.
4. Open keyboard for text fields and wheel controls; record layout viewport, visualViewport, scroll offsets and fixed navigation placement before/during/after.
5. Switch screens and reopen them; record scroll and component state independently. Distinguish state intentionally held in App shell (for example map view and expanded event ID) from local state that is recreated on remount.
6. Run TalkBack on Telegram Android WebView for listbox, modal, gallery, map markers and navigation; automated DOM assertions do not substitute for this pass.

### 20.1 Reduced-motion source correction

A broader CSS inspection found an existing `@media (prefers-reduced-motion: reduce)` rule in `src/theme/app-shell.css` for `.atlas-award-inventory-card` and `.atlas-award-badge` animations. The earlier statement that the reviewed source had no reduced-motion support was too broad: no JavaScript `matchMedia` listener was found, but this CSS media-query rule is present. It is narrowly scoped and does not establish that all transitions/animations are reduced. Pin the browser reduced-motion emulation and test both values, recording which animations are actually suppressed. Do not broaden or alter the production rule in this documentation-only phase.

These are source-derived QA requirements, not completed runtime tests. No interaction behavior, focus handling, scroll restoration, CSS or application code was changed.

## 21. Semantic accessibility, control states and touch-target source audit (30 December 2026)

This section records a bounded source-level review of the following current files and exact blob SHAs:
- src/App.jsx — 0417b1d465794cc9ec1b126957660513216919b1;
- src/features/events/DateTimeFields.jsx — 824297e7cea12f4bad1a7c752ca0fa6e8254ef8e;
- src/features/world-map/VoxMap.jsx — 08db2f14e23cefd0fcf57054376cf0da919f5eb8;
- src/features/territory-details/TerritoryScreenshotsPanel.jsx — 4a9aea61e4c172ab8c2a0c1ca7df860871193ccc;
- src/features/events/Events.jsx — 7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1;
- src/features/settings/GlobalSettingsPanel.jsx — d2cafe39ffaf465a4d4739887a2696b7d2b644c1;
- src/features/customization/CustomizationScreen.jsx — 03c0b266cf890da2dbfab605e8ea5e94f855c579;
- src/features/customization/VisualColorPicker.jsx — dca3d87c50071a36bc4a88798fd8d3db8cc28555;
- src/features/territory-details/TerritoryDetail.jsx — a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec.

This is source evidence, not an accessibility conformance result. Browser accessibility-tree inspection, Android Telegram WebView and TalkBack execution remain pending.

### 21.1 Positive semantic patterns found

- Main bottom navigation is a labelled nav; the active destination exposes aria-current="page".
- Segmented controls use native buttons and aria-pressed for selected values. The event place chooser also uses aria-pressed.
- Expandable event cards expose aria-expanded; the treasury disclosure exposes both aria-expanded and aria-controls.
- The custom settings toggle uses role="switch", aria-checked and aria-labelledby.
- Shared IconButton renders a native button with an explicit aria-label; its icon is hidden from the accessibility tree. Text buttons are native buttons.
- Shared fields support explicit labels, aria-invalid, aria-describedby and alert messages. Theme selection has a labelled group, arrow-button names and a polite live region.
- World-map city markers are native buttons. Their child image has the city name as alt text and the button has a matching title; verify the computed accessible name in the target WebView.
- Screenshot-open buttons have a contextual accessible name; screenshot deletion buttons are 44 × 44 CSS px and have an accessible name. The lightbox close button is also 44 × 44 CSS px.
- The screenshot gallery upload action is a native button. The underlying file input is visually hidden and activated by that button.
- Visual color choices are native buttons with an accessible name; selection state is currently represented visually but no aria-pressed is present in the reviewed component.
- Several loading, error and success regions use role="status", role="alert" or aria-live.

### 21.2 Specific semantic and keyboard risks requiring runtime verification

1. **Date/time wheel:** DateTimeFields.jsx uses a focusable role="listbox" with aria-label and aria-activedescendant; options use role="option" and aria-selected. The reviewed source shows pointer/touch scrolling and option click handlers, but no keyboard handler or keyboard-driven active-option update. Do not assume listbox keyboard behavior is supplied automatically for this custom div implementation. E5 must test ArrowUp/ArrowDown, Home/End, PageUp/PageDown where appropriate, selected-value announcement, focus retention and TalkBack exploration. Any implementation proposal must preserve the existing wheel geometry and touch interaction unless separately approved.
2. **World-map marker hit areas:** marker button dimensions are tied to MAP_MARKER_WIDTH=12 and MAP_MARKER_HEIGHT=14 CSS px. This is materially smaller than common touch-target guidance. The visual pin can remain unchanged while a separately reviewed hit-area treatment is considered; do not enlarge or reposition the visible marker as an unapproved layout change. Test dense overlapping markers, zoom levels, pointer precision and TalkBack focus.
3. **Map viewport semantics:** the pan/zoom viewport is a generic div with pointer and wheel handlers and no explicit accessible name or keyboard interaction in the reviewed component. City markers remain individually exposed buttons. Verify whether users can discover the map's interaction model and reach all markers without relying on drag gestures. A non-visual instruction/description is a proposal, not an automatic source change.
4. **Modal/dialog semantics:** the inspected SimpleModal, global settings overlay and visual-edit overlay are generic containers. The reviewed markup does not expose role="dialog", aria-modal or a programmatic heading relationship. The earlier focus audit also found no global focus trap or Escape handler in the inspected App shell. Verify announcement, initial focus, focus containment, close behavior and focus return in the actual accessibility tree. Do not silently add modal semantics or change close behavior as part of visual styling.
5. **Event reminder controls:** the numeric reminder input in Events.jsx has a placeholder but no explicit accessible label in the inspected markup. The minutes/hours selector uses buttons but does not expose selected state through aria-pressed or an equivalent semantic state. Verify label and current unit announcement; record a narrowly scoped remediation proposal if absent.
6. **Repeated screenshot deletion labels:** each delete button currently has the same accessible name, “Удалить скриншот”. Verify whether surrounding context is reliably announced; if not, propose a name that includes the screenshot's author or position without changing the visible UI.
7. **Lightbox image and image-only actions:** the full-size screenshot uses generic alt text “Скриншот”; its click handler toggles zoom, but the image itself is not a native button and exposes no explicit zoom state/control name. Test discoverability and state announcement. Do not alter the visual lightbox layout without approval.
8. **Color picker selected state:** ColorDot has a useful accessible name but no aria-pressed despite receiving selected. Verify that the selected color is conveyed by another accessible mechanism; if not, record a state-semantics fix.
9. **Hidden upload inputs and status/error announcements:** verify that file-picker activation works from keyboard and TalkBack, and that asynchronous upload/save errors are announced. A visually hidden input with display:none must not become the only focusable path; the visible trigger button must remain operable.

### 21.3 Hit-area and control-state inventory

- Native icon actions in shared IconButton use configurable square dimensions; profile/settings controls commonly request 44 px. Audit every caller and computed size rather than assuming all icons inherit 44 px.
- Screenshot delete: 44 × 44 CSS px; screenshot gallery add action: 96 × 68 CSS px.
- Lightbox close: 44 × 44 CSS px.
- Theme arrows: 40 × 40 CSS px.
- World-map marker: 12 × 14 CSS px, requiring priority review.
- Color dots: 26 × 26 CSS px, below the common 44 px target; assess grouped spacing and actual touch acquisition. Do not change visible dot size or spacing without a separate approved design decision; an expanded transparent hit region may be evaluated independently.
- Event action buttons are generally at least 40–44 px high in the inspected event UI; verify the complete responsive matrix and actual hit bounds.

These dimensions are source inline-style values. E4 must record computed bounding boxes and effective hit areas, including CSS transforms, transparent overlays, clipping, overlap and pointer-events. Source dimensions alone are not runtime proof.

### 21.4 E5 manual accessibility matrix

For each Core Screen 01–05 and every relevant role/state fixture, record:
- Android device/model, Android version, Telegram version, WebView version, display scale, font scale and TalkBack version/settings;
- TalkBack navigation order, accessible role/name/value/state and announcement timing;
- keyboard-only navigation where a physical keyboard is available, including Tab/Shift+Tab, Enter/Space, arrows, Escape and Android Back as applicable;
- focus visibility, initial focus, focus containment/return and no unexpected focus loss after modal open/close;
- all action hit areas, especially map markers, color dots, screenshot controls and theme arrows;
- loading, success, error, empty and dynamic updates; verify live-region announcements without duplicate/noisy announcements;
- reduced-motion preference and whether motion is suppressed as intended;
- image alt/decorative treatment and whether screenshot/event content is understandable without relying on imagery;
- map discoverability and access to city markers without drag/pinch;
- date/time wheel operation and current option announcements without touch-only dependence.

Attach redacted accessibility-tree snapshots or structured notes, short recordings where permitted, and exact reproduction steps. A desktop Chromium accessibility snapshot is supplementary and cannot close the Android WebView/TalkBack gate.

### 21.5 Non-goals and disposition

This audit does not declare the application WCAG-conformant or non-conformant. It identifies source-backed risks and verification requirements. No app source, JSX, CSS, layout, component semantics, touch target, keyboard behavior, API, Worker, DB, dependency or workflow was changed. Every remediation remains a separately reviewed implementation item; preserve current screen structure, element order, placement and behavior unless the user explicitly approves a change.
## 22. Admin, inventory, finance, rating, review and territory-management accessibility audit (30 December 2026)

Bounded source review of the following files at the current PR #285 source snapshot:
- src/App.jsx — 0417b1d465794cc9ec1b126957660513216919b1;
- src/features/admin-tools/ManagedUsersPanel.jsx — 365611b370b76140b1ba99dddbfd2a22bd3755d2;
- src/features/admin-tools/ManagedInspectorsPanel.jsx — e22023b547fc416bba7d75dd41e962634dc882ca;
- src/features/territory-awards/IssuedAwardsPanel.jsx — 63c5f9004ef30a95ef79733474481dec94050511;
- src/features/territory-awards/MainInspectorAwardManager.jsx — 86666c0bebf2f056f35e8b4f57264baed0b0e137;
- src/features/territory-details/TerritoryFeedbackPanel.jsx — 9ce8d47eb71ef31474fe6921a5f5cf2b544a39db;
- src/features/territory-management/CityManagementProfile.jsx — ce2443809a7b65c9d2cfda93d5d54ca7818ccd74;
- src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx — 1a24868a55a6546f4e0254c8782b3e4972b3361e;
- src/features/customization/CustomizationScreen.jsx — 03c0b266cf890da2dbfab605e8ea5e94f855c579;
- src/features/customization/VisualColorPicker.jsx — dca3d87c50071a36bc4a88798fd8d3db8cc28555.

Source review only. These findings do not establish the final computed accessibility tree, device behavior, or WCAG conformance. E4 geometry and E5 TalkBack execution remain required.

### 22.1 Positive patterns

- Shared Field supports a visible label when supplied, generated control IDs, aria-invalid and aria-describedby. Slider supplies an accessible name from its label.
- Treasury/profile disclosures use native buttons with aria-expanded and aria-controls. ToggleField uses a native button with role=switch, aria-checked and aria-labelledby.
- Treasury and rating sliders are native range inputs; rating criteria pass a criterion-specific accessible label.
- Main Inspector emoji pack expand/collapse buttons expose a contextual accessible name and aria-expanded; sticker choices expose aria-pressed and a name; territory, award-name and date inputs have explicit accessible names.
- Issued-award deletion exposes the award name in aria-label; loading, error and success states in several admin/award components use status or alert roles.
- Territory award-placement controls and government appearance award controls expose aria-pressed and a contextual name.
- The add-resident action in the main-inspector management view has an explicit accessible name and a 44 px square target.

### 22.2 Confirmed source-level risks

1. **Managed users form:** the add/edit Minecraft nickname and Telegram ID controls use Field with placeholders but no label or aria-label. The shared Field does not derive an accessible name from placeholder. Edit and delete icon-only buttons rely on title and have no explicit aria-label in this component. Verify accessible names and whether the row context is announced; propose explicit names if needed.
2. **Managed inspectors:** the username/Telegram ID Field uses only a placeholder. The icon-only remove button has neither aria-label nor title in the inspected markup. Verify screen-reader discoverability and confirm its target identity is announced.
3. **Financial deposit and donation:** the treasury deposit Field and DonationModal numeric input use placeholders without explicit labels. TreasuryCard renders its error as a plain div; DonationModal error is also a plain div, not a live alert/status region. Verify label and error announcement after failed or blocked operations. Do not change the idempotency/retry flow.
4. **Review composer:** the new-review Field has a placeholder but no explicit label/aria-label; the icon-only send button has no explicit accessible name. Comment/reply edit and delete controls use title-only names; several are 28 × 28 CSS px. Verify accessible names, action context and practical hit targets.
5. **Reply composer:** inspect ReplyBox runtime output for its field label, send action name, keyboard submit behavior and focus after sending. Do not infer correctness from the parent component alone.
6. **Territory management:** resident-add Field uses a placeholder only. The 44 px add button is named, but repeated remove-resident buttons all announce “Удалить из города” without the resident/manager identity. In the editable territory-name row, the adjacent pencil button has no explicit accessible name. Additional-information uses TextAreaField without a label. Verify the input names and destructive-action context.
7. **Admin user and inspector controls:** confirm saving/deleting states are announced; several mutation buttons change their visible text while pending, but source markup does not consistently associate a status region with the operation. Do not assume a changed button caption is announced in every TalkBack configuration.
8. **Award manager target sizes:** issued-award delete is 34 × 34 CSS px; emoji-pack delete and expand buttons are 32 × 32 CSS px. The sticker picker uses a nine-column grid with square buttons; compute their actual dimensions at narrow widths. Names and pressed/expanded states are present for sticker and pack selection, but hit acquisition needs E4/E5 verification.
9. **Inventory item semantics:** equipped/selectable inventory items are native buttons with an accessible name. Read-only inventory cards render as non-interactive divs; verify that this is intentional content and that their image/text alternative conveys the item name without implying an action. Do not make read-only cards focusable merely for visual consistency.
10. **Color choices:** the shared ColorDot is a 26 × 26 CSS px native button with an accessible name, but it does not expose selected state through aria-pressed or another explicit state attribute. This affects visual editor and territory banner color selection. Verify selected-state announcement; assess a larger invisible hit region separately from visible geometry.
11. **Rating controls:** each native range slider has a criterion-specific name and adjacent numeric text. Verify current value, min/max and value changes are announced, and that saving/error feedback is announced. Avoid replacing native range controls with custom widgets.
12. **Government appearance:** award selection exposes name and aria-pressed; color dots inherit the ColorDot state gap. Loading, error and success messages use status/alert. Confirm the status region is announced after asynchronous mutations.

### 22.3 Source dimensions requiring E4 measurement

- Comment edit/delete controls: 28 × 28 CSS px.
- Issued-award delete: 34 × 34 CSS px.
- Emoji pack delete/expand: 32 × 32 CSS px.
- Resident/manager remove controls: 34 × 34 CSS px.
- Main-inspector add-resident button: 44 × 44 CSS px.
- Review send and save actions: 44 × 44 CSS px.
- ColorDot: 26 × 26 CSS px.

These are explicit source dimensions, not measured effective hit areas. E4 must record computed bounding boxes, parent clipping, adjacent-control spacing, overlap and touch acquisition at each target viewport. No visible sizes or layout positions are changed by this audit.

### 22.4 Focused E5 scenarios

- Managed users/inspectors: navigate to each input and icon-only action; verify names, row context, disabled/pending states, add/edit/delete confirmation or feedback and focus after list refresh.
- Treasury: announce personal/city balances, label amount input, submit valid/invalid values, test duplicate pending idempotency token state, and verify error/success announcement without exposing token internals.
- Donation: label amount, announce balance, test insufficient balance and network/server error announcements, verify modal close and focus return.
- Reviews: adjust each rating slider with TalkBack and keyboard, announce criterion and value; create/edit/delete review; send/edit/delete reply; verify action names include the relevant review/reply context.
- Territory management: add resident, promote/demote, remove a named resident/manager, edit territory name and additional info, change recruitment contact; verify that destructive actions identify their target and that role-specific controls are discoverable.
- Inventory/awards: navigate purchase/equip controls, pack expansion, sticker selection, award issuance and deletion; verify selected/pressed state, disabled state, contextual names and focus retention after catalog updates.
- Government appearance: select color and awards; verify color selected state and award pressed state; test loading/error/success announcements.

Do not alter the screen structure, order, placement, roles, permissions, financial behavior, mutation semantics or existing visual geometry to address these findings. Any remediation requires a separately reviewed, explicitly approved code scope. This section adds no code changes.

## 23. Consolidated accessibility priority register

The cross-screen source findings from §§21–22 are consolidated in [ACCESSIBILITY_FINDINGS_AND_PRIORITY_REGISTER.md](./ACCESSIBILITY_FINDINGS_AND_PRIORITY_REGISTER.md). The register separates provisional P1/P2 source risks from confirmed runtime defects, defines the P0 evidence threshold, lists the required E4/E5 closure evidence and records positive semantic patterns to preserve.

No P0 issue is confirmed by source review alone. E3/E4 and E5 remain pending. This register authorizes no application changes and preserves screen structure, element order, placement, visible geometry, modes, roles, permissions and behavior.


## 24. Navigation, state transitions and return-path accessibility

The source-level transition audit is recorded in [ACCESSIBILITY_STATE_TRANSITION_AND_RETURN_PATH_AUDIT.md](./ACCESSIBILITY_STATE_TRANSITION_AND_RETURN_PATH_AUDIT.md). It covers root navigation remounts, territory drill-in/back, Events → territory → Events, modal entry/exit, async submission and mutation outcomes, and visibility-driven refresh/list replacement.

E4/E5 must record focus before/after each transition, TalkBack announcement, scroll offset, expanded state, role fixture and retry path. Source facts (including Add Territory closing before POST and the Events return flag) are distinguished from runtime behavior that remains unverified. No new history stack, focus restoration, focus trap, dialog semantics, Escape behavior or scroll restoration is implied.

Runtime transition testing remains pending. Documentation only; no application behavior changed.


## 25. Loading, empty, error and retry state accessibility

The source inventory and E4/E5 matrix are recorded in [ACCESSIBILITY_LOADING_EMPTY_ERROR_STATE_AUDIT.md](./ACCESSIBILITY_LOADING_EMPTY_ERROR_STATE_AUDIT.md). It distinguishes loading from empty results, catalogs announcement roles and retry controls across map/list, Events, territory detail, customization, shared fields/toasts, FAQ and treasury, and defines deterministic delayed/empty/error/retry fixtures.

E4 must capture accessibility-tree and live-region mutations from initial mount through completion/failure. E5 must verify TalkBack announcements, retry/focus lifecycle, stale-data context, toast timing and updates after visibility return. Source-level risks are provisional and are not runtime-confirmed defects.

No loading copy, visual indicator, timeout, retry, polling, data or layout behavior is changed by this contract.


## 26. Role- and account-state accessibility matrix

The source-level role/state matrix and E4/E5 fixture plan are recorded in [ACCESSIBILITY_ROLE_AND_ACCOUNT_STATE_MATRIX.md](./ACCESSIBILITY_ROLE_AND_ACCOUNT_STATE_MATRIX.md). It distinguishes ordinary user, pending/rejected/verified nickname, territory member, territory manager/founder, inspector and main inspector, plus profile-loading and identity-change states.

Critical rules:
- do not collapse role, nickname verification, membership and manager relationship into one state;
- client-side visibility is not authorization; preserve Worker checks;
- verify read-only content remains discoverable without becoming editable;
- verify repeated roster/admin actions have a contextual accessible name;
- ensure transient default role during profile loading does not expose misleading controls;
- verify stale privileged actions disappear after relationship/identity refresh.

E4/E5 role fixtures are synthetic and isolated. No role, permission, endpoint, account or feature visibility change is authorized by this audit.


## 27. Dynamic collections and complex controls

The source-level audit and E4/E5 fixture plan are recorded in [ACCESSIBILITY_DYNAMIC_COLLECTIONS_AND_COMPLEX_CONTROLS_AUDIT.md](./ACCESSIBILITY_DYNAMIC_COLLECTIONS_AND_COMPLEX_CONTROLS_AUDIT.md).

It covers map viewport/markers, date-time wheel, screenshot gallery, sticker packs/grid, sticker media semantics and issued-award collection. Priority source findings include the absence of a keyboard handler in the custom date listbox, screenshot delete icon without an explicit accessible name, map viewport without a keyboard navigation model, and data-dependent sticker labels.

E4 must capture accessibility tree, computed names/roles/states, focus after collection mutation and deterministic empty/small/large collection fixtures. E5 must verify TalkBack traversal, date wheel interaction, map marker activation, gallery/lightbox return focus and sticker selection/expansion.

Source findings are not runtime-confirmed defects. Preserve existing layout, ordering, map/date behavior, permissions and award semantics; no implementation is authorized by this audit.


## 28. Dialog, disclosure and focus lifecycle

The source-level audit and E4/E5 matrix are recorded in [ACCESSIBILITY_DIALOG_DISCLOSURE_AND_FOCUS_LIFECYCLE_AUDIT.md](./ACCESSIBILITY_DIALOG_DISCLOSURE_AND_FOCUS_LIFECYCLE_AUDIT.md).

It covers SimpleModal, AddTerritoryModal, ResidentsModal, GlobalSettingsPanel, Lightbox, ProfileDisclosure and global theme-access expansion. Source review found no explicit dialog semantics or complete focus lifecycle in several modal roots; nested overlay stacking, Lightbox keyboard parity, theme disclosure state and icon-only resident actions require runtime verification.

E4 must capture dialog role/name, initial focus, Tab boundaries, background reachability, Escape, close/backdrop behavior, return focus and nested stack/scroll restoration. E5 must verify TalkBack entry/exit, nested modal order, disclosure state and lightbox return focus.

These are source findings, not runtime-confirmed defects. Preserve existing screen structure, overlay geometry/timing, close workflow, accordion arrangement and all behavior pending separately approved remediation.


## 29. Keyboard navigation, tab order and focus indicators

The bounded source audit and E4/E5 test matrix are recorded in [ACCESSIBILITY_KEYBOARD_NAVIGATION_AND_FOCUS_INDICATOR_AUDIT.md](./ACCESSIBILITY_KEYBOARD_NAVIGATION_AND_FOCUS_INDICATOR_AUDIT.md).

It covers explicit key handlers, native-control semantics, Tab/Shift+Tab order, custom date listbox, theme selector group, map markers, role-dependent read-only content and shared focus CSS. Source-level risks include missing date listbox keyboard movement, map viewport without keyboard pan/zoom, and variable focus-indicator coverage across control classes.

E4 must record full keyboard traversal, computed names/roles/states, key activation parity and focus styles across themes. E5 must verify TalkBack traversal and external keyboard behavior in Telegram Android WebView.

This is a bounded source audit, not a repository-wide keyboard certification. Preserve DOM order, focus order, layout, roles, permissions and existing interaction behavior; no keyboard shortcuts or new navigation surfaces are authorized.


## 30. Contrast, color semantics and Android scaling

See [ACCESSIBILITY_CONTRAST_COLOR_AND_ANDROID_SCALING_AUDIT.md](./ACCESSIBILITY_CONTRAST_COLOR_AND_ANDROID_SCALING_AUDIT.md) for source hashes, reproducible opaque-token contrast calculations, semantic color findings and E4/E5 test matrix.

Current Vox token screening identifies candidate contrast concerns: white text on primary purple button (4.23:1), purple text/links on base surfaces (3.75–4.31:1), subtle text on surfaces (2.97–3.42:1), and muted text on elevated surface (4.41:1). Warning currently aliases success/mint. These values require rendered component sampling and compositing before defect confirmation.

E4 must sample actual computed colors and alpha-composited backgrounds, test all text/status/control recipes, and verify 200%/400% zoom, 320 CSS-pixel reflow, overflow and reduced-motion behavior. E5 must test Android font size/display size, magnification, TalkBack and available high-contrast settings inside Telegram WebView.

The viewport meta does not explicitly disable pinch zoom. CSS uses predominantly px typography and no explicit text-size-adjust/system font-scale bridge was found in the reviewed files; physical-device verification is required. No palette, typography, breakpoint, viewport, geometry or semantic-color change is authorized by this audit.


## 31. Graphics, map markers and non-color state cues

See [ACCESSIBILITY_GRAPHICS_MARKERS_AND_NONCOLOR_STATE_AUDIT.md](./ACCESSIBILITY_GRAPHICS_MARKERS_AND_NONCOLOR_STATE_AUDIT.md) for source evidence and the E4/E5 visual/interaction matrix.

The bounded review records 12 × 14 CSS-pixel map marker bounds, 24 × 24 CSS-pixel screenshot delete action, and an equipped inventory state rendered with mint border/background/glow without an explicit selected-state cue in the reviewed markup. Marker contrast depends on the underlying map asset. Award icon labels and role/status non-color cues also require runtime review.

E4 must measure rendered marker visibility/hit targets across map terrain and zoom/DPR, inspect screenshot control names/targets, and verify equipped state in grayscale/accessibility tree. E5 must verify marker/list parity, screenshot actions and equipped-state announcement with TalkBack.

These are candidate findings, not runtime-confirmed defects. Preserve map, gallery and inventory geometry, icon assets, color tokens and existing behavior pending separately approved minimal remediation.


## 32. Responsive layout, long content and overflow

See [ACCESSIBILITY_RESPONSIVE_LAYOUT_AND_OVERFLOW_AUDIT.md](./ACCESSIBILITY_RESPONSIVE_LAYOUT_AND_OVERFLOW_AUDIT.md) for the bounded component inventory and E4/E5 matrix.

Source-backed verification candidates include the fixed 120px treasury action, ellipsized territory contact, long profile metadata, event titles/places/coordinates, dense member-management rows, fixed two-column customization cards with an absolute admin action cluster, horizontal filter chips, compact author labels and modal safe-height under Android keyboard/landscape.

E4 must test 320–448 CSS px, long Cyrillic/Latin/emoji/unbroken values, 200%/400% zoom, scroll/client dimensions, element bounds and focus clipping. E5 must test physical Telegram Android WebView with maximum font/display size, portrait/landscape, keyboard and TalkBack.

Distinguish intentional scrollers/map clipping from unintended page overflow. Findings are candidates until rendered evidence exists. No layout, grid, element order, geometry, typography or overflow policy change is authorized by this audit.


## 33. Forms, validation, submission and draft retention

See [ACCESSIBILITY_FORMS_VALIDATION_SUBMISSION_AND_DRAFT_RETENTION_AUDIT.md](./ACCESSIBILITY_FORMS_VALIDATION_SUBMISSION_AND_DRAFT_RETENTION_AUDIT.md) for the bounded source inventory, client-side constraints and E4/E5 matrix.

The audit covers shared Field/TextAreaField semantics, territory creation, events and reminders, admin user/inspector forms, visual catalog, territory management, reviews/replies, global theme access and map upload. Source-level candidates include placeholder-only controls where the shared label is optional, requiredness enforced only in handlers/disabled state, form-level errors not associated with individual fields, and inconsistent max-length/normalization policies.

Two draft-retention paths require deterministic failure testing: resident invite/add clears its input after awaiting a helper that catches errors internally; the reply composer clears local text when invoking the parent async callback. Event creation has an explicit account-generation-scoped idempotency/replay contract that must be preserved under lost responses and retry.

E4 must inspect computed field names/roles/required/invalid states and error relationships; exercise empty/boundary/IME/paste/Unicode inputs; simulate HTTP/network/timeout/malformed-response failures; verify draft retention, focus recovery, duplicate prevention and event idempotency. E5 must repeat key form and failure journeys with TalkBack, Android keyboard, Telegram file picker and background/foreground transitions.

These are source-backed candidates, not runtime-confirmed defects. Preserve field order, layout, length/validation rules, accepted formats, payloads, idempotency, permissions and business behavior pending separately approved remediation. Gate remains BLOCKED until E4/E5 evidence is recorded.


## 34. Cancel, exit, navigation and recovery lifecycle

See [ACCESSIBILITY_CANCEL_EXIT_NAVIGATION_AND_RECOVERY_AUDIT.md](./ACCESSIBILITY_CANCEL_EXIT_NAVIGATION_AND_RECOVERY_AUDIT.md) for source evidence and the E4/E5 matrix.

The bounded review covers modal close/backdrop, Add Territory submit-before-response, profile settings debounce/close flush, session-only event creation, event edit cancellation, territory/recruitment draft synchronization, comment/reply clearing, map XHR upload and publication resume.

E4 must delay and fail close-triggered settings saves; exercise add-territory failure after dismissal; verify draft retention on reply failure; switch screens/remount during event and territory editing; and unmount map upload separately during dimension decode, XHR transfer and publication polling. For writes, verify authoritative server state before retry: client abort or component unmount does not establish server rollback.

E5 repeats these journeys in Telegram Android WebView with TalkBack, keyboard open, background/foreground, network loss and WebView relaunch. Capture request timeline, final synthetic server state, localStorage publication marker and user-visible recovery.

Source candidates are not runtime-confirmed defects. Preserve current close/navigation semantics, draft policy, upload protocol, idempotency, APIs and geometry until separately approved remediation. Gate remains BLOCKED pending E4/E5 evidence.


## 35. Concurrent requests and state consistency

See [ACCESSIBILITY_CONCURRENT_REQUESTS_AND_STATE_CONSISTENCY_AUDIT.md](./ACCESSIBILITY_CONCURRENT_REQUESTS_AND_STATE_CONSISTENCY_AUDIT.md) for source evidence and the E4/E5 matrix.

The bounded review covers territory single-flight/generation refresh, profile/settings/event request versions and aborts, world-map generation, customization full/lite reads and optimistic reordering, territory-detail ref cache, feedback read-after-write and serialized inventory mutations.

E4 must resolve overlapping full/lite requests in both orders; switch account scope while reads are pending; reorder items/tags with reversed response order; switch territory while detail A/B requests resolve out of order; change Telegram identity during a slow summary request; interleave feedback writes and follow-up reads; and fail a middle inventory queue operation while changing territory.

Record request versions, account/territory scope, response ordering, visible loading/error state and final authoritative fixture. Client abort/generation invalidation does not establish server rollback. E5 repeats representative races in Telegram Android WebView with TalkBack, background/foreground and network interruption.

Source candidates are not runtime-confirmed defects. Preserve request scheduling, cache semantics, loading/error UI, optimistic behavior, API contracts, queues, layout and business behavior pending explicit approval. Gate remains BLOCKED until E4/E5 evidence is recorded.


## 36. Financial writes, idempotency and balance recovery

See [ACCESSIBILITY_FINANCIAL_WRITES_IDEMPOTENCY_AND_BALANCE_RECOVERY_AUDIT.md](./ACCESSIBILITY_FINANCIAL_WRITES_IDEMPOTENCY_AND_BALANCE_RECOVERY_AUDIT.md) for source evidence, existing tests and the E4/E5 matrix.

The bounded review covers treasury transfer batches, browser operation-token storage, visual purchase debit/inventory/spend-journal atomicity, Telegram banker ledger, Telegram withdrawal update IDs, discount operation batches and the SELECT-only recovery pack.

E4 must prove commit/response-loss retry with the same operation key; key reuse mismatch; memory-only storage fallback across WebView restart; simultaneous same-item purchase and competing balance debits; purchase commit followed by catalog GET failure; banker crash before/after atomic ledger commit; withdrawal replay; discount replay; and agreement between balances, ledgers, inventory and spend journal.

The existing SQLite recovery integration harness is useful but does not reproduce Cloudflare D1 runtime or live concurrency. The recovery SQL is read-only triage; never replay or rewrite a processing row from age alone. E5 must verify storage availability, WebView relaunch, balance recovery and TalkBack outcomes.

Source candidates are not runtime-confirmed defects. Preserve accounting, IDs, retries, storage policy, purchase semantics, notifications, recovery procedures and UI geometry until separately approved remediation. Gate remains BLOCKED pending E4/E5 evidence.

## 37. Gem economy, inventory and ledger consistency

See [ACCESSIBILITY_GEM_ECONOMY_AND_INVENTORY_LEDGER_AUDIT.md](./ACCESSIBILITY_GEM_ECONOMY_AND_INVENTORY_LEDGER_AUDIT.md) for the source movement map, journal boundaries, account-deletion interaction and E4/E5 matrix.

E4 must reconcile personal and territory balances against `financial_operations`, `bank_transactions`, purchase `gem_spend_log`, and the corresponding `user_items` / `city_items` rows. Cover banker credit/debit, deposit, donation, treasury withdrawal, personal/treasury Telegram withdrawal, personal/treasury purchase, achievement reward and main-inspector inventory grant/removal. Verify that zero-balance row initialization does not mint gems; achievement rewards grant visuals, not currency; discounts change price, not balance; and no refund is implied by inventory removal.

Specifically test territory spend attribution (treasury scope, one affiliation, multiple affiliations, no affiliation), account cleanup's deletion of spend rows, and the resulting achievement-progress value. Verify external payout failure separately from the already-committed Telegram withdrawal debit. Banker debit and credit are separate single-target operations, not an atomic paired transfer.

E5 repeats purchase, banker, transfer and withdrawal recovery in Telegram Android WebView with TalkBack, network interruption, background/foreground and relaunch. Keep internal balance state, journal state, notification delivery and external payout settlement as separate evidence.

Source findings and policy questions are not runtime-confirmed defects. Verify whether personal `user_items` rows remaining after catalog-item deactivation are intentionally dormant or should be retired. Preserve current economy, inventory, account-deletion policy, operation IDs, journal semantics, roles, UI geometry and user-visible behavior pending explicit decisions and separately approved implementation. Gate remains BLOCKED until E4/E5 evidence is recorded.

## 38. Balance display, freshness and cross-screen recovery

See [ACCESSIBILITY_BALANCE_DISPLAY_AND_CROSS_SCREEN_REFRESH_AUDIT.md](./ACCESSIBILITY_BALANCE_DISPLAY_AND_CROSS_SCREEN_REFRESH_AUDIT.md).

E3/E4 must cover multiple Profile treasury cards for one account. After a successful deposit in one card, every visible card must converge on the same personal balance while only the selected territory treasury changes. Verify that a failed initial read does not present an unknown balance as confirmed zero, and that the donation modal exposes initial-read failure and a recovery path.

For Visual purchase, force the POST to commit and the follow-up full-catalog GET to fail. The UI must distinguish a committed purchase from a failed refresh and must not present the old balance as current without stale/error context. Exercise account-scope changes with deferred full and lite responses; prove that an older response cannot overwrite the latest accepted balance.

Treat `voxygen:currency-changed` as a current local event, not an app-wide state contract: inspect actual producer/listener lifecycle and screen mounting before relying on it. Do not solve this by changing screen structure or moving controls. Compare visible values against synthetic D1 state and response payloads. E5 repeats these flows in Telegram Android WebView with TalkBack, network loss, background/foreground and relaunch.

Source candidates A11Y-BAL-01…05 are documented in the linked audit. They are not runtime-confirmed defects. Preserve existing layout, account scopes, transaction IDs, server validation and financial semantics. Gate remains BLOCKED pending E3/E4 and E5 evidence.

## 39. Visual purchase price, account scope and uncertain-commit recovery

See [ACCESSIBILITY_VISUAL_PURCHASE_PRICE_SCOPE_AND_RECOVERY_AUDIT.md](./ACCESSIBILITY_VISUAL_PURCHASE_PRICE_SCOPE_AND_RECOVERY_AUDIT.md).

E3/E4 must prove:
- switching personal / treasury scope never renders the previous account's balance as the selected account's confirmed balance, including failed and out-of-order full catalog reads;
- a price or discount changed after catalog load cannot result in a charge different from the amount the UI represented without explicit, truthful user feedback; include discount expiry inside the 15-second display-clock interval;
- a discount change between purchase-service read and D1 batch rejects without debit, inventory or spend-journal partial writes;
- personal purchase debits the personal balance and grants one user inventory row; treasury purchase debits only the selected authorized treasury and grants one city inventory row;
- rapid repeated taps / concurrent POSTs create exactly one debit, one ownership row, and at most one spend-log row / purchase notification;
- after the D1 batch commits but the HTTP response is dropped, retry is safe and the client can reconcile ownership and authoritative balance;
- after commit, a failed catalog GET cannot leave an old balance and unowned button state appearing current;
- already-owned replay, insufficient funds, stale scope, changed price / discount, inactive / hidden / government item, account deletion lock, revoked manager and unapproved territory all produce truthful outcomes.

Record selected account, displayed price, server response, final balance and synthetic D1 rows independently. Server price authority and atomic batch must remain intact; do not make a client-supplied amount authoritative. The current direct Buy interaction has no confirmation step; adding one is a separate product decision, not an automatic QA fix.

E5 repeats critical paths in Telegram Android WebView with TalkBack, slow / offline network, background / foreground and relaunch. Source candidates A11Y-PUR-01…04 are not runtime-confirmed defects. Preserve screen geometry, roles, account scopes and transaction semantics. Gate remains BLOCKED pending E3/E4 and E5 evidence.

## 40. Visual inventory, equipment and lifecycle acceptance

See [ACCESSIBILITY_VISUAL_INVENTORY_EQUIPMENT_AND_LIFECYCLE_AUDIT.md](./ACCESSIBILITY_VISUAL_INVENTORY_EQUIPMENT_AND_LIFECYCLE_AUDIT.md).

E3/E4 must prove:
- personal \`user_items\` ownership survives territory exit, removal, manager demotion and owner replacement without refund or transfer;
- territory \`city_items\` survive roster/owner changes and are removed according to territory/catalog deletion policy;
- ordinary territory marker equipment accepts only active ordinary marker-tagged visuals with city ownership or current manager/member/owner personal ownership;
- government territory equipment never borrows ordinary personal inventory and accepts only active government marker visuals;
- resident removal / leave clears a marker whose only eligibility was that resident, then recovers the next eligible marker using the defined fallback order;
- role transitions retain eligibility when the user remains a member/manager/owner;
- soft-deleted catalog visuals are not offered in territory equipment selection, while personal ownership history remains intact;
- editing marker tag/type reconciles affected territories;
- null-marker behavior and automatic first-marker initialization match an explicitly approved product policy;
- rapid marker selections and failed/offline requests converge to server state without contradictory notices.

The current marker picker exposes item selection but no explicit clear action; pressing the active item is a no-op, and catalog initialization auto-selects an eligible marker when none is stored. Confirm whether an empty marker is a supported state before changing this behavior. Candidate findings A11Y-INV-01…03 are source-confirmed behaviors / candidates, not runtime-confirmed defects.

E5 repeats critical paths in Telegram Android WebView with TalkBack, slow/offline network, background/foreground and relaunch. Preserve personal ownership, territory provenance, role permissions, existing screen geometry and control positions. Gate remains BLOCKED pending E3/E4 and E5 evidence.

## 41. Achievement reward lifecycle and replay

The source-level achievement lifecycle is documented in [ACCESSIBILITY_ACHIEVEMENT_REWARD_RULES_AND_DELIVERY_AUDIT.md](./ACCESSIBILITY_ACHIEVEMENT_REWARD_RULES_AND_DELIVERY_AUDIT.md). It covers conjunctive progress criteria, territory-scoped metrics, event-triggered evaluation, multi-pass visual chaining, the unique award ledger, inventory repair, notification failure, catalog changes and test boundaries.

Important product invariant: achievement-enabled visuals intentionally remain purchasable through the normal catalog as an alternative acquisition path. This is expected behavior, not a defect; do not hide the price/action or prohibit purchase. No A11Y finding is raised for this mechanic.

The existing achievement service tests use an in-memory SQL stub. Real D1 concurrency, migration behavior, catalog lifecycle replay, territory deletion/history retention and notification retry remain isolated-QA candidates, not confirmed defects. No runtime QA was performed.
