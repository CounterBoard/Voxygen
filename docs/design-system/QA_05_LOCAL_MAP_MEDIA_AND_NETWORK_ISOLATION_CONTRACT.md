# QA-5 — Local Map, Media Fixtures & Network Isolation Contract

**Status:** documentation contract / proposed implementation boundary.  
**Scope:** deterministic local map, tile, screenshot, event-cover, visual-image and award-sticker resources; browser and Worker network isolation.  
**Production changes:** none. No app code, Worker, asset repository, map pipeline, database, secrets or production configuration changed.

## 1. Purpose and dependency gates

QA-5 defines how the visual-QA runtime can render all media-dependent screens without fetching production assets or contacting third-party services.

QA-5 depends on:
- QA-1: explicit, fail-closed frontend endpoint profile;
- QA-2: separate local Worker and disposable local D1;
- QA-3: local Telegram/media/notification adapters and no real Telegram delivery;
- QA-4: synthetic signed Telegram init data and server-derived roles.

Until all four gates are implemented and independently verified, browser runtime capture is blocked. A local fixture URL alone is not proof of isolation.

## 2. Source-verified asset topology

### 2.1 Frontend endpoints

Source: `src/config/api.js` (blob `3d4cc549a1b0035ba1ec828fd5584a4a54958175`).

Current production constants:
- `API_BASE = https://voxygen.counterboard.workers.dev`
- `MAP_ASSETS_BASE = https://voxygen-map-assets.counterboard.workers.dev`

These remain unchanged in production. QA must use the explicit local profile from QA-1; no production fallback is allowed.

### 2.2 World map and Deep Zoom

Sources:
- `src/features/world-map/useWorldMap.js` (blob `b9f604787d65c9a5eb09b1d57dedaf8be6b081da`);
- `src/features/world-map/VoxMap.jsx` (blob `08db2f14e23cefd0fcf57054376cf0da919f5eb8`);
- `bot/src/features/world-map/read-service.js` (blob `069a1d33c7d570b4fb5e1e0a75b7fb438d5afefd`);
- `bot/src/features/world-map/publish-service.js` (blob `879171be4e63c7ea8877a63073ed46de479823d7`).

Current behavior:
1. Frontend requests `/world-map/manifest.json` from `MAP_ASSETS_BASE`.
2. Manifest must contain `mapVersion` and `source.type === 'deepzoom'`; dimensions and coordinate geometry are validated.
3. Preview is preloaded from `source.previewUrl` or `manifest.previewUrl`.
4. Deep Zoom tile URLs are built from `source.tileUrlTemplate`; absolute HTTP(S) templates are accepted by the current renderer, and relative paths are resolved against `source.assetBase` or `MAP_ASSETS_BASE`.
5. Only viewport-intersecting tiles are requested; level/coordinates are computed client-side.
6. If manifest returns 404, the frontend uses legacy `API_BASE/api/map` HEAD/GET. A present but invalid manifest does not fall back.
7. The legacy Worker map read service reads a GitHub Release asset URL from D1 and fetches that upstream URL. The current map publish service also calls GitHub Releases and dispatches a workflow in `CounterBoard/Voxygen-map-assets`.

**Isolation implication:** pointing the browser at a local Worker is insufficient if local D1 contains the production GitHub asset URL. The local runtime must provide its own map manifest, preview and tile files, and the local Worker must never read or proxy production map URLs. The legacy map route must return a local fixture only or be explicitly disabled in the local Worker profile.

### 2.3 Territory screenshots

Sources:
- `src/features/territory-details/TerritoryScreenshotsPanel.jsx` (blob `4a9aea61e4c172ab8c2a0c1ca7df860871193ccc`);
- `bot/src/features/territories/screenshots-service.js` (blob `315797f05d82e6ead239596a95a17440ffe342ff`);
- `bot/src/features/territories/screenshot-media-service.js` (blob `bb8e5f449ef072d73fa50051c4fa3e39685a7e08`).

Current behavior:
- Frontend uses `API_BASE/api/screenshots` for upload and `API_BASE/api/screenshots/:id` for delete/delivery flow.
- Uploads are compressed in the browser; Worker stores Telegram file identifiers and moderation state.
- Approved screenshot delivery can return legacy `image_data` bytes when present; otherwise it resolves Telegram `file_id` using Telegram `getFile` and downloads the file via Telegram file API.
- Upload/moderation paths can send photos and notifications to Telegram.
- The screenshot media service persists storage/moderation chat-message references in `screenshot_media_messages`; cleanup invokes Telegram `deleteMessage` and `editMessageReplyMarkup`, retaining failed-deletion references for diagnostics/manual recovery.

**Isolation implication:** local fixture records must not contain production Telegram file IDs. Seed synthetic screenshot metadata with local fixture identifiers and serve bytes from a local media adapter. QA-3's fake Telegram transport must not be used as a path to public Telegram; local media resolution should be explicit and deterministic. Cover approved, pending, rejected/hidden, missing-file and invalid-file states only where the current UI/API exposes them.

**Additional screenshot-media isolation requirement (current source refresh):** local fixtures must not contain real Telegram chat IDs or message IDs. The local adapter must capture `deleteMessage` and `editMessageReplyMarkup` calls, preserve deterministic success/failure outcomes, and verify that failed deletions remain visible as tracked references. This lifecycle is part of screenshot QA, not an optional cleanup side path.

### 2.4 Event covers

Sources:
- `src/features/events/Events.jsx` (blob `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1`);
- `bot/src/features/events/service.js` (blob `3e9af0387b07f58f54cad6fbf5d4aa77901ef091`).

Current behavior:
- Frontend event cards render `event.image_data` directly as an image source.
- Create/update requests send `imageData` in the JSON payload; Worker persists it in the events table.
- Event reminder and notification workflows use Telegram through the Worker composition.

**Isolation implication:** use synthetic local image data (or an explicitly supported local data URI) in disposable D1 fixtures. Do not copy production event rows or image payloads. Validate payload size and supported image formats in the fixture generator against the existing API contract; do not add a new production media endpoint solely for QA. The local notification adapter must capture outbound notifications without delivering them.

### 2.5 Visual catalogue images and award stickers

Sources:
- `bot/src/features/customization/image-service.js` (blob `bd105475b5613d786dea34b1c7b35975a5778283`);
- `bot/src/features/awards/sticker-delivery.js` (blob `ffba4eb8e40325f6f11ab8b52696c38fc897dda4`);
- `bot/src/telegram/api.js` (blob `ef402252b7f85f5b448b0455336441d7692aac46`).

Current behavior:
- Customization image delivery is a Worker-owned response path.
- Award sticker delivery queries local D1 for Telegram file IDs, calls Telegram `getFile`, then downloads bytes through `telegramFile`.
- Telegram helpers call `https://api.telegram.org` directly and include the bot token in request paths.

**Isolation implication:** local catalogue image fixtures should be served by the local Worker from a fixed fixture registry. Sticker fixtures must map synthetic local fixture keys to local bytes and preserve supported response formats (image, webm, tgs) and validation behavior. Never place token-bearing Telegram URLs, real file IDs or production media URLs into fixtures, logs or screenshots.

## 2.6 Route policy cross-reference

QA-3 §7.3 is the canonical complete dispatch inventory for the audited router snapshot. Media-related policy is:
- `GET /api/telegram-sticker`: excluded until local sticker fixture lookup is wired; no Telegram `getFile` or file download.
- `GET /api/screenshots`: candidate metadata-only local read with synthetic records, subject to handler-level review.
- `GET /api/screenshots/:id`: fixture bytes only; excluded until cache-miss cannot reach Telegram.
- `POST /api/screenshots`, `DELETE /api/screenshots/:id`, `POST /api/screenshots/:id`: excluded until upload/moderation/cleanup are fully captured by local fake transport and outbox.
- `GET/HEAD /api/map`: local manifest/fixture only; disable legacy GitHub URL proxy behavior.
- `POST /api/map`: denied in QA; no GitHub release or workflow operation.
- `GET /api/customization/items/:id/image`: local fixture registry only; reject arbitrary external URL or redirect.
- Frontend map manifest, preview, tile, screenshot, event-cover and sticker requests must be constrained to the local fixture origin; validate redirect targets and final response URLs.

These are restrictions for the future QA composition, not changes to production routing or existing user-facing behavior.

## 3. Local fixture directory and manifest

Proposed deterministic layout (illustrative; paths are not created by this document):

```text
qa/fixtures/media/
  manifest.json
  map/
    manifest.json
    preview.webp
    tiles/
      {level}/{x}_{y}.webp
  territories/
    screenshot-approved-01.jpg
    screenshot-approved-02.jpg
  events/
    cover-upcoming.webp
    cover-past.webp
  visuals/
    item-01.webp
    item-02.webp
  awards/
    sticker-static.webp
    sticker-animation.webm
    sticker-animation.tgs
```

Requirements:
- fixture manifest uses stable logical IDs, relative paths, MIME type, byte size and SHA-256;
- map manifest preserves real coordinate-system geometry and valid Deep Zoom dimensions/levels/tile size, but uses local relative preview/tile paths;
- tile template must be relative to the local map asset root; reject absolute HTTP(S), protocol-relative, data and file URLs in QA fixture validation;
- all paths must be normalized, remain under the fixture root and reject traversal, encoded traversal, query/fragment injection and symlink escape;
- MIME type must match actual file signature; enforce size limits and image decode checks;
- fixture metadata contains no real Telegram IDs, usernames, nicknames, private media or production URLs;
- fixtures are deterministic and version-controlled only if licensing/ownership permits; otherwise generate synthetic assets in the local runtime and record hashes without committing private media.

Do not change the production manifest contract or production tile URL semantics for the sake of QA. Validate QA fixtures in the local harness boundary.

## 3.1 Route-specific media and profile egress controls

QA-3 §7.4.1 adds handler-level findings:
- `GET /api/screenshots` is metadata-only after world initialization; fixture rows only.
- `GET /api/screenshots/:id` uses cached `image_data` when present, but falls through to Telegram `getFile` and file download on cache miss. The QA route must serve fixture bytes and fail closed if a fixture is missing; it must never use the Telegram fallback.
- `POST /api/me` can schedule Minecraft skin-provider requests and ownership repair. The QA profile adapter must be deterministic and offline, with repair/background work suppressed or captured by an explicit local task sink.
- `GET /api/territories` and comments/screenshots metadata routes invoke initializers; pre-bootstrap all schema before route-level tests.
- `GET /api/customization` may request image assets through Worker-owned image routes; arbitrary external media URLs and redirects are not accepted in QA.

Tests must cover cached screenshot bytes, fixture-missing behavior, provider fallback denial, profile background-task suppression, and redirect/final-origin checks. A browser-level network block alone is insufficient because these requests originate inside the Worker.

## 3.2 Map and treasury read-path isolation

The handler-level audit in QA-3 §7.4.1 adds two important constraints:
- `GET/HEAD /api/map` currently invokes legacy D1-key cleanup and fetches the published GitHub asset URL, following redirects. The QA route must instead serve a local fixture manifest/image and must not invoke the production fetch path.
- `GET /api/treasury` initializes missing city-treasury and personal-currency rows. Pre-seed both rows; baseline capture must not create balances.

Browser egress blocking does not contain the Worker's `fetchImpl` call. The QA composition must inject a local map reader or omit the route, and the Worker-side outbound guard must reject all non-local origins, including redirect destinations.

## 3.3 Administrative and financial side-effect containment

QA-3 §7.4.2 identifies outbound and persistent effects beyond media:
- managed-user administration can call Telegram `getChat` and Minecraft/Geyser skin providers, and its GET list performs ownership repair, directory synchronization and legacy-user purge;
- award-pack creation calls Telegram `getStickerSet`;
- resident invites, manager voting, territory approval and award grants send Telegram messages or edit callback markup;
- treasury and customization purchase flows mutate balances/inventory/journals and send banker/manager notifications;
- achievement recheck can grant city visuals and notify owners;
- territory deletion attempts Telegram screenshot-message cleanup after a broad D1 cascade.

Worker-side policy:
- deny every non-local outbound origin by default, not just browser traffic;
- provide deterministic fake Telegram and skin-provider adapters only for explicitly enabled synthetic tests;
- capture attempted notifications in a local outbox and assert recipient, method, payload class and count; no real delivery;
- omit managed-user maintenance, deletion, financial transfer, purchase, territory deletion and achievement-recheck routes from baseline capture allowlist;
- never allow production GitHub, Telegram, Minecraft or any third-party origin from QA Worker, including redirects.

## 3.4 Health and map-publishing egress restrictions

QA-3 §7.4.3 confirms:
- `GET /api/health` calls Telegram `getMe` whenever BOT_TOKEN is configured, despite its database checks being read-only. QA must use no production token and must inject a local fake or omit the route.
- `POST /api/map` uploads a map to GitHub Releases and dispatches a workflow in the separate `CounterBoard/Voxygen-map-assets` repository. It is DENY BY DEFAULT in QA; no GitHub credentials or publish path are present.
- `GET /api/admin/diagnostics/d1` is intentionally read-only and performs no schema initialization; preserve that behavior in any wrapper.
- Catalogue administration can trigger cross-territory achievement evaluation and owner notifications; no real outbound provider is permitted.

The Worker egress policy must block Telegram, GitHub and all non-local origins at the actual Worker fetch boundary. Browser interception alone cannot enforce this.

## 3.5 City membership and visual-equipment side effects

The extended handler trace confirms that resident removal/leave can trigger Telegram notifications, recruitment-contact cleanup, visual-equipment reconciliation and achievement evaluation. Resident invite acceptance may initialize a first city marker and edit Telegram message markup.

`GET /api/customization` is stateful beyond marker repair: it ensures world schema, inserts the viewer's missing personal currency row, may initialize a selected city-treasury row, and on the full response path runs `cleanupCustomizationCategories` (deletes categories with no active visual and rewrites category sort order). With a territory context and no equipped marker it can also call `ensureFirstCityMarker`, which may clear an invalid marker or insert/update `city_customization`. The `lite=1` branch skips category cleanup and marker initialization, but still ensures personal currency and may initialize city treasury. Neither form is a pure read.

For baseline capture, pre-seed personal/city balances, category rows and order, valid city marker, inventory and recruitment rows; do not execute implicit initialization, category cleanup or marker-repair paths. Test each mutation as an explicit synthetic scenario with D1 snapshots. Any membership scenario must also assert marker/equipment changes, outbox events and cleanup.

## 3.6 Event, feedback and webhook egress boundaries

QA-3 §7.4.4 identifies outbound Telegram effects from event creation broadcasts, rating-change notices, new-comment manager notices, comment replies, inspector-rating requests, approval workflows, webhook callback responses and scheduler reminders/invite retries.

Required local boundaries:
- fake `telegram` adapter records recipient, method and semantic payload; preference and deletion-lock filtering remain active;
- no event broadcast, comment/reply notice, rating notice or inspector request may fall back to real Telegram;
- webhook callback fixtures run only through an internal harness and fake `answerCallbackQuery`, `sendMessage` and `editMessageReplyMarkup`;
- public webhook route is absent from the QA allowlist;
- scheduler is not exported or bound in QA; each task is tested individually with deterministic clock;
- all unexpected Worker outbound requests fail closed.

The calendar's `GET /api/events` purges expired events and reminders before SELECT. A local baseline read must not execute that production maintenance path. Seed non-expired fixtures and use a QA-specific read composition; do not change production behavior to make tests pass.

## 3.7 Source-verified network origin and dynamic URL policy

QA-3 §7.6 records the current runtime origin inventory. The browser has more than two fixed production origins: Telegram bootstrap (`telegram.org`), Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`), API Worker (`voxygen.counterboard.workers.dev`), map asset host (`voxygen-map-assets.counterboard.workers.dev`) and profile avatar host (`mc-heads.net`). Event `page_url` and `t.me` links are explicit user-initiated navigation, not baseline dependencies.

The following API/manifest fields are dynamic URL sinks and must not be trusted solely because they came from an API or manifest:
- `source.previewUrl` / `previewUrl` and `source.tileUrlTemplate`;
- territory `marker_url`;
- profile `skin_url`;
- event `page_url` (navigation only).

The current frontend accepts absolute HTTP(S) preview/tile URLs and assigns marker/profile URLs to image sources. QA fixtures must validate exact scheme, origin and permitted path. A wildcard host allowlist or arbitrary HTTP(S) acceptance is not acceptable. Baseline capture must not follow event links.

The checked `index.html` contains the Telegram bootstrap script but no Content-Security-Policy meta element. Deployment response headers were not available in this source-only pass, so do not claim that production currently lacks an HTTP CSP; verify actual served headers before implementation. The local QA host must nevertheless define an explicit restrictive CSP (including `script-src`, `connect-src`, `img-src`, `media-src`, `font-src` and `frame-src`) compatible only with its local fixtures and required local runtime. CSP is defense in depth, not a substitute for browser request interception or Worker egress denial.

Worker-side providers are Telegram Bot API/file hosts, GeyserMC, Minecraft Services/Mojang/session server, PlayerDB, Ashcon, MCProfiles and GitHub API/release assets. The legacy map reader fetches a D1-stored URL with redirects followed; QA must never call this production reader, and any future local adapter must validate both the initial origin and redirect chain. Worker egress requires its own default-deny control; browser interception is insufficient.

## 3.8 Existing test coverage does not establish egress isolation

Current tests verify feature-level request contracts, not safe QA networking:

- `tests/telegram-api.test.js` stubs global fetch and verifies requests target the Telegram API; it does not provide a Worker-wide denylist or local outbox.
- `tests/user-skin-service.test.js` stubs global fetch for provider fallback tests; it does not prove that other code paths cannot reach those providers.
- `tests/world-map-read-service.test.js` explicitly expects `redirect: "follow"` and reads URLs supplied by D1. This preserves current production behavior; QA must bypass this reader and use a local map fixture adapter.
- `tests/frontend-static-assets.test.js` explicitly preserves Google Fonts loading; no local-font or browser-origin denylist test is present.
- Existing map UI/loader and screenshot media tests do not prove dynamic URL validation or Worker-wide egress denial.
- Root package scripts and CI currently provide Node tests and Vite build, not a browser request interception runner, CSP validation or runtime network proof.

These are coverage gaps for the future QA harness, not reasons to weaken or rewrite production tests. Add distinct QA-only boundary tests for browser exact-origin allowlisting, Worker default-deny egress, redirect rejection, dynamic media URL validation and absence of production origins in the QA build.

## 3.9 Frontend media classification and local-data exceptions

The frontend media audit distinguishes:
- remote/dynamic sinks: map preview, tile template, territory `marker_url`, profile `skin_url`;
- API-backed media: screenshots and Telegram stickers/animations, whose Worker path may itself call Telegram;
- local data: customization `image_data` and `FileReader` image previews (data URLs), plus the bundled gem PNG;
- explicit navigation: event `page_url` and Telegram username links, which are user-triggered and must be inert during baseline capture.

Do not treat every `img.src` as an external host. Keep local data URLs and bundled assets working while applying exact-origin checks to remote URL sinks. Sticker `video` and preview image sources must both resolve only to the local fixture/API origin in QA.

The frontend source scan found one direct XMLHttpRequest and URL.createObjectURL path in src/features/world-map/MapUploadPanel.jsx. It uploads the selected map file with POST to API_BASE + /api/map, sends Telegram init data and file metadata headers, reports upload progress, and uses explicit 10-minute timeout, network-error and abort handling. After upload, the component polls the map-assets manifest every five seconds for up to 25 minutes, validates the manifest and preview, and stores the pending map version in localStorage so polling can resume on a later app open. Cleanup invalidates the current generation but does not abort an already in-flight manifest fetch.

The checked frontend source did not reveal direct WebSocket, EventSource, sendBeacon or navigator.serviceWorker usage. This does not cover transitive dependencies or runtime-generated requests.

QA requirements:
- intercept XMLHttpRequest in addition to fetch; a fetch-only route handler does not contain the map upload;
- replace POST /api/map with a synthetic local upload adapter and local manifest/preview fixtures;
- control the 5-second polling delay and 25-minute deadline with a deterministic clock;
- test upload progress, timeout, network failure, abort, manifest validation, resume state and unmount while a fetch is in flight;
- ensure baseline capture never triggers map publication or reads/writes the production map-assets origin.

## 3.10 Administrative user-list path and Telegram side effects

The source audit found that `GET /api/admin/users` can reach owner repair, directory synchronization and legacy removed-account cleanup. Delayed owner binding can award achievements and send a Telegram notification. The route must be excluded from baseline capture and tested only with synthetic D1 rows plus a fake Telegram outbox. Worker egress denial remains necessary even for routes whose HTTP method is GET.

## 4. Local serving model

Preferred model:
1. Browser loads app from local Vite QA server.
2. App calls only the local Worker API origin and local map-assets origin selected by QA-1.
3. Local Worker serves screenshot, visual and sticker fixture bytes through explicit QA adapters/fixture registry.
4. Local map-assets server serves a static local manifest, preview and tiles.
5. Local D1 stores synthetic metadata and fixture keys, never production URLs or Telegram file IDs.
6. Event cover data is synthetic and stored only in disposable local D1 as the existing event payload expects.

The local Worker must not use production GitHub map storage, GitHub Actions dispatch, Telegram Bot API, production map asset URLs or public image hosts. The fixture registry must be read-only during browser capture; uploads, moderation and mutations should be disabled or redirected to disposable local storage with an explicit reset lifecycle.

## 5. Browser network isolation

A browser allowlist is required, not merely a denylist.

Allowed origins should be exact local origins:
- Vite QA origin;
- local Worker API origin;
- local map-assets origin.

Everything else is denied, including:
- `*.workers.dev` production origins;
- `voxygen-map-assets.counterboard.workers.dev`;
- `voxygen.counterboard.workers.dev`;
- `api.telegram.org`;
- `api.github.com`, GitHub Releases and raw/content asset hosts;
- arbitrary image/CDN hosts;
- unapproved localhost ports and LAN addresses.

The browser harness must:
- intercept and abort requests whose origin is not in the exact allowlist;
- record request URL, initiator/resource type, method and blocked reason, with secrets/query values redacted;
- fail the test on any blocked external request (not silently pass after abort);
- assert every image, fetch, XHR, script, stylesheet, font, WebSocket and EventSource request is local/allowlisted;
- capture redirects and verify final origin, not only initial request origin;
- disable service-worker registration or use a clean isolated browser context with service workers blocked;
- start with empty cache/storage and no persisted production service-worker state;
- check browser console, failed requests and CSP violations.

A browser interceptor alone cannot prove Worker egress isolation.

## 6. Worker-side egress isolation

Local Worker must run behind a default-deny outbound network boundary. A test-only fetch wrapper is useful for unit assertions but is not a sufficient security boundary if any code can still call global `fetch`.

Required evidence:
- the local execution environment or outbound proxy allows only explicitly declared local fixture services;
- global fetch, imported transport helpers and direct fetch call sites are covered;
- DNS resolution and redirects cannot escape the allowlist;
- Telegram, GitHub, production Worker, production map-assets and public media hosts are denied;
- attempted denied egress causes a hard test failure and is logged with redacted destination;
- tests cover direct fetch, Telegram helpers, map proxy, redirects, alternate hostname/IP, protocol-relative URL and DNS rebinding/redirect scenarios where supported by the local environment.

If the chosen local Worker platform cannot enforce default-deny egress, do not claim QA-5 passed. Choose an isolated local runtime/container or an egress proxy that can enforce it. Do not add a production-only network guard or modify production request paths to satisfy the QA harness.

### 6.1 Verified production fetch wiring

The production Worker binds four outbound transport families differently:
- Telegram helpers call global `fetch` directly; their semantic functions are passed into service factories.
- Minecraft skin/profile lookup calls global `fetch` directly; the production composition passes the skin-sync function into profile services.
- GitHub map publishing calls global `fetch` directly from its service module, whose factory currently has no injected fetch dependency.
- The map-read service exposes `fetchImpl = fetch`, but production Worker does not pass an explicit implementation; it therefore uses global fetch and follows redirects from a D1-stored URL.

A unit-level fetch stub or a browser interceptor cannot contain these Worker paths. The QA Worker must be a separate composition: bind local Telegram functions, bind a deterministic local skin adapter, exclude/replace map publishing, and serve map reads from local fixtures. Do not import/re-export the production Worker. Do not route baseline map reads through the production D1 URL proxy.

The map-read factory's `fetchImpl` seam may be used only in an isolated service test with an explicit local fake; that service also runs legacy map-storage cleanup DML before reading, so pre-initialize disposable D1 and account for the cleanup write or use a separate fixture reader.

## 7. Fixture state matrix

| Resource | Required deterministic states |
|---|---|
| World map | manifest valid, preview, multiple Deep Zoom levels, tile edges, missing tile, corrupt tile, invalid geometry, manifest 404 legacy path |
| Territory screenshots | approved gallery, empty gallery, pending moderation metadata, missing fixture, corrupt/unsupported media |
| Event covers | upcoming event with cover, past event with cover, event without cover, invalid/missing local fixture |
| Visual catalogue | available image, owned item, hidden item where visible to main inspector, missing/corrupt image |
| Award stickers | static image, webm, valid tgs, unavailable preview, invalid format/size |
| Network | all allowed local origins; every forbidden external category blocked and test-failing |

Do not invent UI states that the current product does not expose. For example, fixture metadata may include a pending screenshot for moderation/API tests, but it should only be captured in a UI state if the current screen actually renders it.

## 8. Required automated tests

1. Fixture manifest schema, unique IDs, MIME/signature agreement, hashes and byte limits.
2. Path traversal, absolute URL, protocol-relative URL, encoded traversal, symlink and redirect rejection.
3. Map manifest contract: coordinate geometry, dimensions, tileSize, min/max level, preview and tile availability.
4. All generated Deep Zoom tile requests resolve only against the local map origin.
5. Local screenshot adapter returns deterministic bytes and never calls Telegram.
6. Local sticker adapter supports each existing supported format and never calls Telegram.
7. Event cover fixture data renders without any remote URL.
8. Browser network audit detects and fails on production Worker, map assets, Telegram, GitHub and arbitrary external media.
9. Worker egress audit proves all direct and indirect outbound calls are denied unless explicitly local/allowlisted.
10. No production URL, real file ID, token or personal media appears in fixtures, logs, traces, snapshots or artifacts.

## 9. Acceptance criteria and stop conditions

QA-5 is not accepted until:
- local map manifest, preview and all needed tiles are served locally;
- no local D1 row contains production map URL or Telegram file ID;
- screenshot and sticker routes are fully served by local fixture adapters;
- event covers and visual catalogue images are synthetic/local;
- browser exact-origin allowlist and redirect checks pass;
- Worker-side default-deny egress is demonstrated, including direct fetch call sites;
- network test fails when a forbidden request is intentionally introduced;
- no real secrets or personal data appear in logs or artifacts;
- production build and runtime paths remain unchanged.

Stop immediately if:
- local Worker attempts production map proxying or GitHub Actions dispatch;
- any Telegram request reaches api.telegram.org;
- fixture resolution silently falls back to production or an arbitrary public host;
- map manifest contains an absolute external tile URL;
- any real Telegram file ID, user data or private media is discovered in fixtures.

Until these criteria pass, QA-5 remains **contract only**, local media adapters are not implemented, and E3/E4/E5 remain pending.

## 10. Verified source snapshot

Branch: `docs/voxygen-visual-upgrade-blueprint`; code-bearing source baseline: `e84c700f96be71b495021f10e9f9ebd9c147c420`.

| Source | Blob SHA |
|---|---|
| `src/config/api.js` | `3d4cc549a1b0035ba1ec828fd5584a4a54958175` |
| `src/features/world-map/useWorldMap.js` | `b9f604787d65c9a5eb09b1d57dedaf8be6b081da` |
| `src/features/world-map/VoxMap.jsx` | `08db2f14e23cefd0fcf57054376cf0da919f5eb8` |
| `bot/src/features/world-map/read-service.js` | `069a1d33c7d570b4fb5e1e0a75b7fb438d5afefd` |
| `bot/src/features/world-map/publish-service.js` | `879171be4e63c7ea8877a63073ed46de479823d7` |
| `bot/src/features/territories/screenshots-service.js` | `315797f05d82e6ead239596a95a17440ffe342ff` |
| `bot/src/features/territories/screenshot-media-service.js` | `bb8e5f449ef072d73fa50051c4fa3e39685a7e08` |
| `src/features/territory-details/TerritoryScreenshotsPanel.jsx` | `4a9aea61e4c172ab8c2a0c1ca7df860871193ccc` |
| `src/features/events/Events.jsx` | `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` |
| `bot/src/features/events/service.js` | `3e9af0387b07f58f54cad6fbf5d4aa77901ef091` |
| `bot/src/features/customization/image-service.js` | `bd105475b5613d786dea34b1c7b35975a5778283` |
| `bot/src/features/awards/sticker-delivery.js` | `ffba4eb8e40325f6f11ab8b52696c38fc897dda4` |
| `bot/src/telegram/api.js` | `ef402252b7f85f5b448b0455336441d7692aac46` |

Re-fetch source before implementation. This contract does not claim that fixture assets, adapters, local servers, network guards or browser tests exist.

## Next QA contract

Browser automation must follow [QA-6 — Browser Automation & Visual Regression Runner Contract](./QA_06_BROWSER_AUTOMATION_AND_VISUAL_REGRESSION_CONTRACT.md). QA-5's Worker/network egress boundary remains mandatory; browser request interception is only an additional defense and must never be treated as its replacement.

## 3.11 Repository static-resource, HTML and build-configuration review

A broader source-tree pass was completed against the current main tree on 30 December 2026. The recursive Git tree contains 453 tracked files. Outside the already reviewed src/ and bot/src/ trees, 16 non-documentation/non-test source, configuration, schema, shared-module and workflow files were reviewed. The repository has no tracked service-worker script, web manifest, local font file, audio/video asset, or additional raster media pack; the only tracked raster asset found by extension is src/assets/gem-icon.png. This is a repository inventory, not a claim about assets generated at build/deploy time or platform-injected requests.

**Confirmed browser bootstrap and font requests:**

- index.html loads the Telegram WebApp bootstrap from https://telegram.org/js/telegram-web-app.js before the Vite module entrypoint.
- src/App.jsx retains a Google Fonts preconnect and stylesheet request to https://fonts.googleapis.com. The stylesheet can in turn request font files from https://fonts.gstatic.com; both hosts must be included in the production-origin inventory.
- The CSS files src/theme/app-shell.css and src/theme/theme-tokens.css contain no @import, url(), or literal HTTP(S) resource references in the reviewed snapshot. They do not add another CSS-level external asset origin.
- shared/customization-visuals.js constructs a data:image/svg+xml URL for an inline generated visual. This is a local data URL, not a remote network origin; QA CSP and URL validators must preserve the intended data-image use without broadly allowing arbitrary remote data or navigation.
- src/assets/gem-icon.png is a bundled local image. Other media paths found in JS/JSX are dynamic API or fixture-backed sinks already classified in §3.9 and QA-3 §7.11.

**Build and dependency observations:**

- Root package.json declares React, React DOM, lucide-react and lottie-web, with Vite and the React plugin as development dependencies. Lottie is loaded as an application dependency; the source review found no explicit remote script/CDN loader for it.
- No root package-lock.json, npm-shrinkwrap.json or other root npm lockfile is tracked in the recursive tree. The current CI workflow uses npm install rather than npm ci. Dependency installation therefore has network access during CI/build setup and is not itself evidence of a runtime browser egress path. A future QA runner should pin its own browser/tooling and record the resolved dependency tree; do not silently introduce or regenerate a production lockfile as part of this documentation-only audit.
- vite.config.js only registers the React plugin; it defines no dev-server proxy, endpoint override, CSP header, service-worker plugin or additional remote asset mapping in this snapshot.
- wrangler.jsonc describes static assets from ./dist. bot/wrangler.toml is the separate production Worker configuration and must not be reused for QA: it binds the production D1 database and declares a one-minute cron. QA must use its own local config and disposable database with no scheduled export/cron, as already required by QA-2/QA-3.
- The checked index.html has no CSP meta element. This source fact does not establish whether deployed HTTP response headers include CSP; inspect actual served headers before implementation. The local QA server must set and test an explicit restrictive CSP for its fixture origins and required local runtime.

**Network-boundary consequences:**

1. The browser fixture environment must replace or locally shim the Telegram bootstrap and Google Fonts; baseline capture must not contact telegram.org, fonts.googleapis.com or fonts.gstatic.com.
2. Keep bundled assets, generated data:image/svg+xml, screenshot/file-reader data URLs and temporary blob: previews functional under the exact local QA policy. Do not equate every data/blob URL with external egress.
3. Intercept script, stylesheet, font, image, media, fetch, XHR, worker and navigation requests at the browser boundary. The source scan did not find a service-worker registration call in the reviewed frontend, but the runner should still use a clean context with service workers blocked and empty cache/storage.
4. Browser CSP and request interception do not constrain Worker global fetch. The independent Worker default-deny egress boundary and explicit local adapters from §6 remain mandatory.
5. The root npm dependency install and GitHub Actions runner are build-time network contexts, separate from the browser/Worker runtime egress proof. Record them separately in evidence and do not conflate CI success with a no-egress baseline.

The pass is bounded to tracked repository files and source-visible references. It does not inspect generated dist output, remote response headers, browser-injected Telegram platform resources, transitive dependency internals at runtime, or actual redirect chains. These remain runtime acceptance items, not assumed-safe omissions.
## 3.12 Generated build output and artifact availability (30 December 2026)

The current `.github/workflows/validate.yml` was fetched from `main` (blob `a59215a39a6e3c8486189de045f242f6178ba256`). Its build job checks out source, installs dependencies with `npm install --no-audit --no-fund`, runs `npm test`, runs `npm run build`, checks Worker syntax and performs a Wrangler dry-run bundle. It does **not** upload `dist/`, publish a build artifact, or retain a generated asset manifest as a workflow artifact.

The workflow-artifact listing for validation run `52757594121` returned an empty artifact list. Therefore, the successful CI build is evidence that the build command completed, but it does not provide a retrievable generated `dist/` tree for this audit. No generated-output scan is claimed in this milestone. The repository source tree and Vite configuration remain the only available evidence here.

Required follow-up before Gate 3 can pass:
- obtain a build from the exact pinned source commit in an isolated environment, without using the production Worker config or production D1;
- preserve the complete generated `dist/` output and build metadata as a reviewable artifact;
- recursively inspect HTML, JS chunks, CSS, source maps (if emitted), asset manifest and every emitted URL/resource reference;
- classify literal, computed and runtime-generated destinations, including redirects and dynamic media fields;
- compare emitted origins against the exact local QA allowlist and fail on production API/map hosts, Telegram, Google Fonts, Minecraft providers, GitHub or any unknown origin;
- separately record dependency-install/build-time network access; do not confuse it with runtime browser or Worker egress;
- repeat the scan after any build-tool, dependency, source or configuration change that can affect emitted resources.

Do not add an artifact-upload step to the production validation workflow as part of this documentation-only audit. If artifact retention is later proposed, it requires its own narrowly scoped review and approval.
## 3.13 Dynamic URL sinks and exact QA resource classes (30 December 2026)

The following source-level trace was performed against the PR #285 source snapshot. It identifies where externally supplied fields become browser resource requests or navigation. This is not a runtime interception result.

| Data/source | Browser sink | Current behavior confirmed in source | QA rule |
|---|---|---|---|
| Map manifest request | `fetch()` in `src/features/world-map/useWorldMap.js` | Requests `/world-map/manifest.json` from `MAP_ASSETS_BASE`; a 404 triggers legacy `API_BASE/api/map` HEAD/GET path. | Permit only the exact local map-fixture origin and manifest path. Legacy map fallback must be local fixture-backed or disabled. |
| `source.previewUrl` / `manifest.previewUrl` | `new Image().src` in `useWorldMap.js` and map-upload completion path | Absolute HTTP(S) values are accepted as-is; relative values resolve against `MAP_ASSETS_BASE`. | Validate parsed URL scheme, exact local origin and allowed map preview path before image creation. Reject protocol-relative, credential-bearing, unexpected port and unknown-origin values. |
| `source.tileUrlTemplate` | `<img src>` tiles in `src/features/world-map/VoxMap.jsx` | Replaces `{level}`, `{x}`, `{y}`; absolute HTTP(S) templates are accepted; relative paths resolve against `source.assetBase` / `MAP_ASSETS_BASE`. | Require a relative template rooted below the local map fixture prefix, or an exact local-origin URL with a strict path template. Validate every expanded URL before assigning it. |
| Territory `marker_url` | `<img src={markerSrc}>` in `VoxMap.jsx` | API-provided marker URL is used directly; fallback is the existing app marker constant. | Synthetic fixture URL only; validate exact local fixture origin/path. Keep bundled/default marker local. |
| Profile/manager `skin_url` | `AvatarHead` in `src/App.jsx` | The value is assigned directly to `<img src>`; source inventory records the production avatar provider `mc-heads.net`. | Replace with deterministic local avatar fixtures in QA composition. Deny all Minecraft/provider hosts from browser and Worker. |
| Screenshot `shot.url` | CSS `background-image` in `ShotThumb` and `<img src>` in the lightbox in `src/App.jsx` | The API-provided URL is assigned to both sinks without a local allowlist in these components. | Use fixture-backed local screenshot URLs only. Validate before both CSS and DOM sinks; intercept CSS/image resource requests and redirects. |
| Event `image_data` | Event-card and editor `<img src>` in `src/features/events/Events.jsx` | Stored image data is rendered directly; editor previews are local file-derived data URLs. | Permit only expected image data URLs from synthetic fixtures or local previews; reject HTTP(S), SVG/script-capable and malformed data payloads in the QA fixture validator. |
| Event `page_url` | Telegram `WebApp.openLink()` or `window.open()` in `Events.jsx` | The click handler forwards the URL without validation. It is an explicit user navigation, not a passive baseline asset. | Do not activate during baseline capture. In separate navigation tests, validate allowed schemes/hosts and assert the exact destination; block unknown schemes and origins. |
| Telegram sticker response | `<img src>` / `<video src>` in `src/features/territory-awards/TelegramSticker.jsx` | Browser requests the Worker endpoint `/api/telegram-sticker`; the production Worker may then call Telegram `getFile` and download bytes. | Browser URL must resolve to local Worker only; local Worker returns fixture bytes without Telegram fallback. Preserve image/webm/tgs decoding behavior with synthetic assets. |
| Map publication | XHR POST to `API_BASE/api/map`, then manifest polling and preview image in `MapUploadPanel.jsx` | Upload uses XHR, Telegram init-data header, progress/timeout/abort; manifest polling resumes via localStorage. | Exclude from passive baseline. Synthetic upload adapter only; intercept XHR and fetch, use fake clock, local manifest/preview, and no GitHub credentials or publisher transport. |

Source references (blob IDs): `useWorldMap.js` `b9f604787d65c9a5eb09b1d57dedaf8be6b081da`; `VoxMap.jsx` `08db2f14e23cefd0fcf57054376cf0da919f5eb8`; `App.jsx` `0417b1d465794cc9ec1b126957660513216919b1`; `Events.jsx` `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1`; `TelegramSticker.jsx` `e4143e7388896ed5fbbc5b18cca9457db254accd`; `MapUploadPanel.jsx` `87a19be9758f7ee2e95be80449f6919d2bc39f77`.

The map preview and tile code explicitly accepts absolute HTTP(S) URLs, and marker, avatar and screenshot values are assigned directly to media sinks. Event page navigation has no validation in its click helper. These are source-observed trust boundaries, not claims that current production data is malicious. Do not change production URL semantics within this audit. The future local harness must validate fixtures and intercept requests at browser and Worker boundaries.

### Exact-origin QA allowlist shape

The eventual allowlist must be built from the actual local runtime ports selected by QA-1/QA-2, not guessed here. It should contain only:
- the exact local frontend origin;
- the exact local Worker origin and explicitly enabled API routes;
- the exact local map/media fixture origin and fixed fixture path prefixes;
- bundled application assets and explicitly permitted local `data:` / `blob:` image-preview classes.

No wildcard subdomains, suffix matching, arbitrary HTTP(S), implicit redirects or browser-to-production fallback. Navigation destinations are a separate policy from passive resource loading. Record each request's original URL, final URL, redirect chain, resource type, method and initiator.


## 3.14 Map URL trust chain: manifest, browser sinks and Worker proxy (30 December 2026)

A focused source review confirms that the current production map path has several distinct trust boundaries. This section documents them for isolated QA; it does not propose changing production URL semantics.

| Boundary | Source-verified behavior | QA acceptance rule |
|---|---|---|
| Manifest origin | `useWorldMap.js` requests `MAP_ASSETS_BASE/world-map/manifest.json`; the manifest is parsed as JSON and its `mapVersion`, `source.type`, dimensions and geometry are checked. | The QA manifest must be served from the exact local map-fixture origin and exact manifest path. Validate response status, content type, schema and fixture identity before consuming URL fields. |
| Preview URL | `source.previewUrl` or `manifest.previewUrl` is accepted unchanged when it begins with absolute HTTP(S); otherwise it is resolved against `MAP_ASSETS_BASE`. | Parse the URL before creating an Image. Require the exact local fixture origin, approved preview path prefix, expected protocol and no username/password. Reject protocol-relative, unexpected-port, alternate-host and path-escape inputs. |
| Tile template | `VoxMap.jsx` substitutes `{level}`, `{x}`, `{y}`; absolute HTTP(S) values are accepted, while relative values resolve against `source.assetBase` / `MAP_ASSETS_BASE`. | Validate the template before expansion and each expanded URL before assigning `img.src`. Require a fixed local tile prefix and bounded numeric coordinates/levels; never accept arbitrary per-tile origins. |
| Territory marker | `city.marker_url` is copied directly to an image sink; the fallback marker is app-owned. | Use fixture-owned marker IDs/paths. Validate the final URL at the sink; retain the bundled fallback without converting it into a remote URL. |
| Legacy Worker map reader | `createWorldMapReadService` defaults `fetchImpl = fetch`; production Worker composition does not inject a local implementation. It fetches the GitHub URL read from D1 with `redirect: "follow"`, including a retry path. | Do not mount this production reader in the QA Worker. If a separately reviewed local proxy is ever required, validate the initial URL before fetch, disable automatic redirects or inspect each redirect hop, and reject any non-allowlisted final URL before returning bytes. |
| Legacy cleanup | The same read service calls `cleanupLegacyMapStorage` before serving the route. | QA must not call this production path against any shared or production D1. Use disposable local D1 and a local fixture route. |

**Trust-chain rule:** validating only the manifest request origin is insufficient. Every URL-bearing manifest field, every expanded tile URL, every API-provided marker URL, and every Worker-side upstream destination is a separate validation point. A same-origin manifest can still contain an absolute third-party URL. A local Worker can still make an outbound request to a D1-stored production URL. A browser-side allowlist cannot constrain Worker egress.

**Negative fixtures:** absolute third-party preview URL; protocol-relative preview; URL with credentials; alternate port; encoded path traversal; absolute third-party tile template; tile placeholder injection; marker URL on an unapproved host; redirect from an approved local endpoint to a non-local origin; D1-stored GitHub URL; redirect chain with an allowlisted first hop and disallowed later hop. Each case must fail closed and produce a captured diagnostic containing initial URL, redirect chain/final URL (where available), resource type and initiator.

**Evidence boundary:** source inspection establishes the current code paths above. It does not establish that production data currently contains malicious URLs, nor does it prove browser/Worker runtime enforcement. The required proof belongs to the isolated QA harness and generated-output/runtime evidence gates.


## 3.15 Profile, screenshot, event and Telegram sticker URL sinks (30 December 2026)

This section distinguishes URL values by their source and construction. The QA harness must preserve production behavior while replacing external effects with local fixtures; it must not flatten all image sources into one generic remote-URL policy.

| Sink / value | Source and construction (current source) | Current trust properties | Isolated QA requirement |
|---|---|---|---|
| Profile and manager avatar `skin_url` | `bot/src/features/users/skin-service.js` validates a 32–64 hex texture ID and constructs `https://mc-heads.net/avatar/{id}/128.png`. `profile-service.js` and territory read service derive this URL from the stored texture ID. | The rendered URL is not accepted as arbitrary provider input. Java texture URLs returned by providers are parsed and restricted to `textures.minecraft.net` with `/texture/` path and a valid texture ID; the final display host is fixed. | Replace profile skin sync with a deterministic local adapter. Fixture responses should contain valid/invalid texture IDs and provider failures; render only local fixture avatars in the QA build. Do not allow Worker requests to public skin providers or browser requests to mc-heads.net. |
| Screenshot thumbnail / lightbox | Territory read service emits `url: /api/screenshots/{id}`; screenshot service builds an absolute URL from `new URL(request.url).origin`. `App.jsx` uses `shot.url` as both CSS background image and lightbox `img.src`. | URL is generated from the request origin and a screenshot ID, not read from an arbitrary external URL field. The media endpoint returns cached JPEG bytes or retrieves Telegram media on cache miss. | Use local screenshot fixture bytes and the local Worker origin. Intercept both CSS background and image requests. A fixture cache miss must never trigger Telegram getFile/file transport. |
| Event cover `image_data` | `Events.jsx` renders the same value in list and detail images. `readEventImage` decodes a selected local file and re-encodes it as JPEG data URL. Server `validateEventBody` accepts only PNG/JPEG/WebP base64 data URLs and caps the string length at 1,500,000 characters. | This is an inline data URL, not a network hostname. Server validation constrains the prefix and length; it does not make arbitrary remote image URLs acceptable. | Keep the supported local `data:image` fixture class. Test invalid MIME/prefix, malformed base64 and over-limit values at the API boundary. Do not route event-cover data URLs through the remote-origin allowlist. |
| Event destination `page_url` | Event rules currently require only an `http://` or `https://` prefix and a maximum length of 1,000 characters. `Events.jsx` passes the stored value directly to Telegram `WebApp.openLink` or `window.open(..., '_blank', 'noopener,noreferrer')`. | This is a user-facing navigation destination, not a passive media resource. Scheme prefix validation is not a host allowlist and does not establish that the destination is safe or appropriate. | Test navigation separately from resource loading. QA must use synthetic safe fixture destinations and assert that passive page loading does not prefetch them. Record the exact destination and navigation initiator. Do not silently rewrite production destinations or introduce a new production host policy in this audit. |
| Telegram sticker image / WebM / TGS | `TelegramSticker.jsx` constructs only local API routes under `API_BASE/api/telegram-sticker`. Image and video elements load that route; TGS fetches JSON and dynamically imports `lottie-web` to render it. | Browser-facing URL is the configured Worker API origin. The Worker resolves stored Telegram file IDs; for non-cached media it calls Telegram `getFile`, then `telegramFile`. | In QA, use a local sticker route and local image/WebM/TGS fixtures. No Bot API token or Telegram transport is available to the QA Worker. Cover image, video, TGS JSON, malformed animation, fallback thumbnail and failed request states. |
| Telegram file transport | `bot/src/telegram/api.js` validates Telegram `file_path` against leading slash, empty/dot segments and URL delimiters, encodes path segments, then fetches the fixed Telegram file endpoint. | Path validation constrains the path and the destination host is fixed in the helper. The fetch follows the platform default redirect behavior; this is Worker egress, not browser egress. | Do not call Telegram from baseline QA. If the helper is separately tested, use an injected fake at the service boundary; do not rely on browser request interception. Capture and reject unapproved redirect destinations in any future local transport wrapper. |
| Customization image data | App renders stored `item.image_data` in an image element; the dedicated Worker route returns bytes from D1. | The browser loads the local API route; image data is not an arbitrary external URL. | Supply local fixture bytes and enforce fixture size/MIME/signature checks in the harness. Do not use shared or production D1. |

### Required distinctions and negative cases

- **Remote resource sinks:** map preview/tile/marker, fixed-host skin avatar, screenshot API route, sticker API route. Validate the final browser URL against the QA fixture allowlist.
- **Inline media:** event `image_data`, customization `image_data`, local preview `data:` and `blob:` values. Keep these in explicit, narrow data/blob classes; do not treat them as arbitrary remote origins.
- **Navigation:** event `page_url` is a navigation action and needs a separate test/report from passive fetch, CSS, image and video resources.
- **Worker egress:** skin-provider lookups, Telegram API/file downloads and legacy map fetches originate inside the Worker. Browser interception does not contain them; use local semantic fakes or omit the route.
- **Third-party animation runtime:** the TGS path dynamically imports `lottie-web`. The QA build must inspect emitted chunks and runtime resource behavior; source-level import inspection alone is not proof of zero external egress.

Negative fixture matrix must include: invalid skin texture IDs and malformed provider texture URLs; screenshot cache miss with Telegram adapter disabled; event cover wrong data prefix, unsupported MIME and over-limit payload; event page URL using non-HTTP scheme and a valid HTTP(S) URL to an unapproved test host (navigation should be recorded as a separate test, not fetched during baseline); sticker image/video/TGS route failure and malformed TGS payload; Telegram file path traversal and delimiter attempts; any attempted Worker request to Telegram or skin providers.

**Source evidence used:** `src/App.jsx` blob `0417b1d465794cc9ec1b126957660513216919b1`; `src/features/events/Events.jsx` `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1`; `src/shared/image-utils.js` `93e127a23f6be4a5c70a45dd2438deb20cc7080e`; `src/features/territory-awards/TelegramSticker.jsx` `e4143e7388896ed5fbbc5b18cca9457db254accd`; `bot/src/features/users/skin-service.js` `9f913068bc305777a0ff2e0ad8de6199351ec60e`; `bot/src/features/users/profile-service.js` `c10e093b746a2b09ba8f23c37462a18d0af60cfa`; `bot/src/features/territories/read-service.js` `c96c75c2f2373f6925d2865eec6d3c965d0bf771`; `bot/src/features/territories/screenshots-service.js` `315797f05d82e6ead239596a95a17440ffe342ff`; `bot/src/features/events/rules.js` `671e584ede17b339eca10e1a2009ae2e9d78e151`; `bot/src/telegram/api.js` `ef402252b7f85f5b4480455336441d7692aac46`.

This remains a source-level audit. It does not claim that current production data contains hostile URLs or that browser/Worker runtime egress has been proven.

## 3.16 Frontend import graph, CSS and bundled-resource follow-up (30 December 2026)

A focused re-check was performed against the current PR #285 head `575928da39b5b5f35a1d5155f31b1bdcce20f30b`. The recursive Git tree was complete (`truncated=false`, 543 entries). The frontend source inventory contains 27 tracked JS/JSX modules, exactly two tracked CSS files, and one raster asset under `src/`. No tracked files exist under `public/` in this snapshot.

| Resource / source | Verified source evidence | Network / QA classification |
|---|---|---|
| HTML bootstrap | `index.html` blob `045d4776f85b202dcde2bde05c0ebc8cdf723a71` loads `https://telegram.org/js/telegram-web-app.js` before `/src/main.jsx`. | External browser script request. The local baseline must use a local Telegram WebApp shim; the production host is denied. |
| Frontend entrypoint | `src/main.jsx` blob `f419e3f90c89492ae9c4f220e11f62a7c95f7896` statically imports the two CSS files and `App.jsx`; it calls Telegram `ready()` / `expand()` only when the global WebApp object exists. | Bundled local module graph after build. The Telegram global is supplied by the HTML bootstrap or local QA shim. |
| Application fonts | `src/App.jsx` blob `0417b1d465794cc9ec1b126957660513216919b1` declares a preconnect to `fonts.googleapis.com` and a Google Fonts stylesheet for Manrope and Inter. | External stylesheet and subsequent font delivery from `fonts.gstatic.com`. Local QA must serve pinned local font files and must not contact either host. |
| Application shell CSS | `src/theme/app-shell.css` blob `9cdd0c868404b45270ebcf4c428e72dd6dc20377`, 512 lines. | No `url()`, `@import`, `@font-face` or literal HTTP(S) resource reference found in the complete file. |
| Theme token CSS | `src/theme/theme-tokens.css` blob `8cb5e372d9aa9e3282ab5f31077ca55a973c7369`, 400 lines. | No `url()`, `@import`, `@font-face` or literal HTTP(S) resource reference found in the complete file. |
| Bundled raster | `src/assets/gem-icon.png` blob `079a30aff512a728d55588dda3d4b7fb8732a829` (99,180 bytes), imported by `App.jsx`. | Local Vite asset; inspect its emitted path/hash in `dist`, but do not classify it as remote egress. |
| Icon package | Root `package.json` blob `8286e037c5f71831506189822a3caedc7f789d8e` declares `lucide-react ^0.383.0`; `App.jsx` statically imports icons from the package. | Build dependency bundled into application output; no explicit runtime CDN loader is present in the inspected source. |
| Animation package | `TelegramSticker.jsx` blob `e4143e7388896ed5fbbc5b18cca9457db254accd` uses `await import('lottie-web')`; root `package.json` declares `lottie-web ^5.13.0`. | Dynamic application chunk. Inspect chunk emission, preload/module requests and runtime network log; do not assume source import proves the final loading behavior. |
| Build configuration | `vite.config.js` blob `0466183af6ac8a9f74ced8fe1d8bcbf6c85dce5e` only registers the React plugin. | No source-defined proxy, remote asset mapping or additional CSS pipeline configuration was found here. |

The repository tree has no tracked root `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml` or `yarn.lock`. Dependency version ranges are therefore not a fully reproducible resolved dependency graph. This remains a build-time supply-chain/reproducibility issue distinct from browser runtime egress; do not generate or commit a production lockfile as part of this documentation-only audit.

**Required generated-output follow-up:** inspect whether Vite emits a separate `lottie-web` chunk, whether it is preloaded or requested only on TGS rendering, the exact emitted font and asset URLs, and all CSS/JS URL references. Confirm that no external font stylesheet, Telegram bootstrap, CDN import or unexpected dependency runtime request survives in the isolated QA build. Retain the exact build output and browser request log as separate evidence. Source inspection does not prove runtime behavior of transitive dependencies or browser/platform injection.

This section is documentation-only. It does not replace production font delivery, alter the HTML bootstrap, modify package versions, add a lockfile, or change application behavior. Gate 3 remains blocked until generated-output and isolated runtime evidence are available.

## 3.17 Frontend source import graph and URL literal classification (30 December 2026)

A second, file-by-file source pass was completed against commit `d66e37a7604c9538a5dc691fe326452c61b59203`. The recursive Git tree was complete (`truncated=false`, 543 entries). The pass covered all 27 tracked `src/**/*.js|jsx|ts|tsx` modules, five shared JavaScript modules, two build scripts, `vite.config.js`, root `package.json`, and `index.html`. This is a source inventory, not a runtime network proof.

### 3.17.1 Resolved module classes

- The frontend entry graph is rooted at `src/main.jsx` and `src/App.jsx`; application-local imports resolve to source modules under `src/` and `shared/`, plus the single bundled raster `src/assets/gem-icon.png`.
- Direct package imports in the frontend are `react`, `react-dom/client`, and `lucide-react`. `lottie-web` is the only literal dynamic import found; it is loaded by `src/features/territory-awards/TelegramSticker.jsx` when rendering TGS sticker content.
- The root package manifest declares `react ^18.3.1`, `react-dom ^18.3.1`, `lucide-react ^0.383.0`, `lottie-web ^5.13.0`; dev dependencies are `@vitejs/plugin-react ^4.3.1` and `vite ^6.0.0`. These ranges are not a resolved lockfile graph.
- The five shared modules contain no third-party imports or literal remote resource loads. Build scripts use Node built-ins and the shared theme catalog. `vite.config.js` imports Vite and the React plugin only.
- No additional literal dynamic import, `require()`, CSS `@import`, CSS `url()`, or `@font-face` was found in the reviewed frontend/shared/build source set beyond the previously classified resources.

### 3.17.2 URL literals are not all network requests

| Source occurrence | Classification | QA treatment |
|---|---|---|
| `src/config/api.js`: production API and map-assets origins | Active API/resource destinations used by frontend request helpers | Replace with explicit local QA endpoints in the isolated runtime; deny production origins. |
| `index.html`: Telegram WebApp bootstrap script | Active external browser script load | Replace with a local deterministic shim in QA. |
| `src/App.jsx`: Google Fonts preconnect and stylesheet | Active external font requests; font stylesheet may lead to `fonts.gstatic.com` font fetches | Use pinned local font files and verify browser logs. |
| `src/App.jsx`: `https://t.me/` assembled for an anchor | User-initiated external navigation, not a passive resource import | Keep navigation separate from resource allowlisting; test click/open behavior and prevent unintended automatic navigation in baseline. |
| `MainInspectorAwardManager.jsx`: `https://t.me/addemoji/НазваниеНабора` | Input placeholder/example text, not an automatic fetch or navigation | No network request solely from rendering the placeholder. Treat any submitted value through the existing API contract; do not infer server behavior from this string. |
| `App.jsx` and `shared/customization-visuals.js`: `http://www.w3.org/2000/svg` in inline SVG/data-URI markup | XML namespace identifier, not a remote resource fetch | Keep as inert markup; do not count as external egress. |
| `App.jsx`: `voxygen-bot.your-subdomain.workers.dev` | Commented configuration example | Inert source comment; not an active destination. |

The only direct dynamic package import in the scanned frontend is `lottie-web`. This does not establish whether Vite emits a separate chunk, preloads it, or loads it only after a TGS sticker is encountered; only the generated build and runtime request log can establish that. Likewise, a source import of `lucide-react` does not imply a browser request to a CDN: it is an npm dependency expected to be part of the application bundle, subject to build-output verification.

### 3.17.3 Coverage limits and evidence boundary

The scan is complete for the enumerated tracked source-file set at the pinned commit, but it does not inspect generated `dist/` output, dependency package contents after installation, transitive runtime behavior, browser extensions, Telegram WebView injected resources, service-worker behavior outside the repository, or network activity produced by runtime data. There is no tracked npm lockfile, so exact transitive dependency versions cannot be asserted from this source snapshot. No claim is made that the source scan proves zero external runtime requests.

**Gate 3 follow-up remains:** produce and retain a pinned isolated build; enumerate all emitted chunks/assets and module preloads; inspect generated CSS/JS URL references; capture request initiator, original URL, redirects and final URL for initial load and TGS rendering; and demonstrate that only the exact local origins and approved local fixture paths are contacted. Keep user-initiated Telegram links in a separate navigation test class.

This update is documentation-only. No application, CSS, dependency, lockfile, build, Worker, API, database or production configuration was changed.


## 3.18 TGS animation asset boundary and lazy renderer chunk (30 December 2026)

A focused follow-up traced the actual TGS response and browser rendering path:

- `src/features/territory-awards/TelegramSticker.jsx` (blob `e4143e7388896ed5fbbc5b18cca9457db254accd`) fetches the local API route, parses JSON, checks for a layers array and a valid out-point, and only then executes `import('lottie-web')`. The renderer is configured as SVG with inline `animationData`; it does not pass a remote animation URL to Lottie.
- The dynamic import is conditional: it is skipped for non-TGS formats, preview-with-thumbnail, missing IDs, cancelled effects and failed/invalid responses. The exact emitted chunk and its preload/request timing still require inspection of the generated Vite output and browser logs.
- `bot/src/features/awards/sticker-delivery.js` (blob `ffba4eb8e40325f6f11ab8b52696c38fc897dda4`) validates TGS dimensions (1–512), requires a layers array, and rejects any asset containing a non-empty `p` or `u` field. This blocks the normal Lottie external-image path/asset-directory fields before the JSON is returned to the browser. The service also caps compressed TGS bytes at 512 KiB and decompressed JSON at 1 MiB.
- The Worker fetches sticker bytes through injected Telegram adapters: `getFile` and the Telegram file transport. These are Worker-side external effects, not browser resource URLs. A QA Worker must replace both adapters and must not possess a Bot token.
- The returned TGS JSON response includes `Content-Security-Policy: default-src 'none'`, but that response header alone is not proof of browser-wide containment for the application page or the dynamic module chunk.

**QA acceptance:** use a local TGS fixture that passes the production validator and a negative fixture with `assets[].p` / `assets[].u`; record the API request, dynamic chunk request, renderer completion/failure, and all browser resource requests. Assert that no Lottie asset/image request is emitted and that no Telegram request is attempted by the QA Worker. Keep this separate from production behavior changes.

**Evidence boundary:** source inspection confirms the conditional import and explicit external asset-field rejection. It does not prove that every possible TGS JSON feature is inert, that the installed Lottie package has no other runtime behavior, or that the emitted chunk has no external references. Generated-output and browser-runtime evidence remain mandatory; Gate 3/5 stays blocked.


## 3.19 Isolated build execution environment (30 December 2026)

An attempt was made to obtain the exact PR head `0f9f91adc0bfeb090cb9e098729ea7363622d0c1` into a temporary local directory for a non-mutating build-output review. The execution environment reports Node `v22.16.0`, npm `10.9.2` and Git `2.47.3`, but DNS resolution for `github.com` failed during the Git clone (`Could not resolve host: github.com`). No repository checkout was obtained, no dependency installation was run, and no Vite build was executed. No project files or remote branches were modified by this attempt.

This is an environment/access limitation, not a source or build failure. The generated-output review remains unperformed. A future run needs an approved environment that can obtain the pinned commit and dependencies, with dependency resolution captured separately because the repository has no tracked lockfile. Do not treat this attempt as Gate 3 evidence or as a failed application build.


## 3.20 Browser persistence and deterministic storage state (30 December 2026)

A focused pass over the reviewed frontend modules identified three distinct browser-storage behaviors that affect QA repeatability:

- `src/App.jsx` (blob `0417b1d465794cc9ec1b126957660513216919b1`) persists financial-operation idempotency tokens under `voxygen:financial-operation:{encoded Telegram user ID, operation kind and target}`. It reads localStorage first, then sessionStorage, then an in-memory Map; it also removes stale-generation tokens and clears tokens after recognized success/failure outcomes. This state can change the behavior of synthetic treasury deposit/donation attempts across reloads.
- `src/features/world-map/MapUploadPanel.jsx` (blob `87a19be9758f7ee2e95be80449f6919d2bc39f77`) persists `voxygen:map-publication-pending` and resumes manifest polling on a later app open. Map publication is already excluded from passive baseline and must use an isolated storage namespace/profile in dedicated synthetic tests.
- `src/features/events/Events.jsx` (blob `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1`) removes legacy `voxygen:event-create-draft:` keys on mount; current event creation form state is intentionally session-only.

These are not network egress paths, but they are persistent inputs to application behavior. A reused browser profile can carry operation keys or a pending publication marker into a later test and make results order-dependent.

**QA requirement:** use a fresh, isolated browser profile per test suite or an explicit deterministic storage fixture. Seed only synthetic Telegram user IDs, synthetic account-generation values and known operation keys. Record localStorage/sessionStorage before and after each flow; assert cleanup on the expected paths and preserve retry/idempotency behavior. Keep map-publication storage tests separate from passive visual baselines. Never copy production browser storage into QA, and do not clear all storage indiscriminately inside a test if the scenario is verifying persistence/resume semantics.

**Evidence boundary:** source inspection establishes the named keys and read/write/cleanup paths. It does not establish that no other third-party runtime or browser extension uses storage, nor does it replace runtime state-transition tests.
