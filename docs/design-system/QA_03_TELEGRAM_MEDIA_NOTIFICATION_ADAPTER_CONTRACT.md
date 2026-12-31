# QA-3 — Telegram, Media & Notification Adapter Isolation Contract

Дата: 30 декабря 2026  
Статус: architecture contract / documentation only. **No Worker/service source, adapter, dependency, configuration, secret or runtime was changed.**

## 1. Purpose

Define how the future local visual-QA runtime replaces Telegram Bot API, Telegram-hosted media and user notifications with deterministic local adapters.

The core requirement is stronger than using a fake BOT_TOKEN: the QA runtime must have no code path that can issue a real Telegram request, and the process must have no permitted external network egress.

This contract does not authorize implementation and does not declare any Telegram/media integration isolated today.

## 2. Verified source baseline

Sources re-fetched from docs/voxygen-visual-upgrade-blueprint:

| File | Verified blob SHA | Finding |
|---|---|---|
| bot/src/telegram/api.js | ef402252b7f85f5b448b0455336441d7692aac46 | telegram, telegramMultipart and telegramFile call global fetch directly against https://api.telegram.org |
| bot/src/worker.js | 388f9b1ac80e492c5dd66982435daacce7eca3b1 | production composition imports real Telegram helpers and injects them into multiple services |
| bot/src/telegram/notifications.js | 55dbac314cfc6b8bdc506bb4822b6e35832b4c9d | notification service sends messages/photos through injected Telegram functions |
| bot/src/telegram/webhook.js | 564be6c7d2f0bb9518bf72ceaebb5a8a7b8dfd19 | webhook performs Telegram callback answers and message sends |
| bot/src/features/events/service.js | 3e9af0387b07f58f54cad6fbf5d4aa77901ef091 | event workflows call injected Telegram function |
| bot/src/features/awards/sticker-delivery.js | ffba4eb8e40325f6f11ab8b52696c38fc897dda4 | sticker serving calls Telegram getFile and file download |
| bot/src/features/territories/screenshots-service.js | 315797f05d82e6ead239596a95a17440ffe342ff | screenshot upload/moderation/deletion uses Telegram transport and tracked media references |
| bot/src/features/territories/screenshot-media-service.js | bb8e5f449ef072d73fa50051c4fa3e39685a7e08 | persists Telegram screenshot message references; cleanup calls deleteMessage and editMessageReplyMarkup |
| bot/src/scheduler.js | bc24e949a39d77bb3395ac2160dca7d86a3699be | scheduled path invokes reminders, purge, manager-change expiry and invite notifications |

The production composition root imports telegram, telegramMultipart and telegramFile from the real transport module and injects them into service factories. A QA entrypoint that simply forwards to the production Worker fetch export cannot replace those already-bound dependencies.

Re-fetch sources before implementation. These SHAs identify this audit snapshot only.

## 3. Threat model and non-negotiable rules

Protect against a fake token reaching Telegram; direct fetch bypassing adapters; indirect calls through notification helpers; media reads following Telegram file IDs; real messages/photos/callbacks/reminders during tests; client-controlled activation of fake adapters; and fallback to public services when a local adapter is missing.

Required rules:
- QA composition must not import the production Telegram transport module.
- Every Telegram-dependent service receives dependencies through an explicit composition boundary.
- No QA route may fall back to production Telegram when a local adapter is absent or fails.
- Production Worker must not honor QA adapter selectors from request data.
- Worker-side network egress is default-deny; adapter correctness alone is insufficient.
- No production BOT_TOKEN, webhook secret, banker ID or inspector ID in local QA.
- Adapter errors are explicit and deterministic, never silently reported as successful delivery.
- Fixtures use synthetic identities, not real Telegram IDs or init data.

## 4. Proposed adapter boundaries

### 4.1 Telegram transport

Define one explicit transport dependency with semantic operations corresponding to the existing JSON Bot API request, multipart request and file download helpers.

Production composition binds the current real implementation. QA composition binds a local fake implementation and must not import, wrap or call the production implementation.

The local adapter must:
- return deterministic response objects matching the subset used by services;
- record message/photo/callback attempts in an append-only outbox;
- support controlled success and failure fixtures;
- return deterministic file metadata and fixture bytes;
- validate method and payload shape;
- expose inspection only through an in-process test harness or isolated control channel;
- never call fetch, DNS, sockets or Telegram endpoints.

Unknown Bot API methods fail closed. Missing adapter dependencies fail startup.

### 4.2 Notification sink

Prefer preserving current recipient selection and preference logic while replacing only the transport/sink. Do not fork business rules for QA.

Local records should include semantic notification type, synthetic recipient, territory/event reference, text/caption, parse mode, local attachment fixture ID, deterministic timestamp and delivery status (accepted/rejected/failed). They must not include tokens or real credentials.

The sink must preserve current preference checks, deletion-lock checks, manager/resident recipient selection, formatting and ordering. The outbox is a test observation surface, not a public API.

### 4.3 Media fixture adapter

Separate Telegram-hosted media access from local fixture serving. Local operations resolve opaque fixture IDs and return bytes, content type and metadata expected by existing services.

Local QA rules:
- fixture IDs are synthetic opaque references such as qa-media:fixture-id;
- no Telegram file ID/path is sent to a public service;
- no public URL is followed;
- image, webp, jpeg, webm and TGS fixtures are versioned and size-bounded;
- missing media returns deterministic fixture-not-found;
- malformed/unsupported media returns deterministic validation errors;
- fixture paths are constrained to a dedicated local media root and reject traversal.

Do not change compression, sticker validation, response content types, cache semantics or UI rendering as part of adapter extraction unless a separately reviewed compatibility defect requires it.

### 4.4 Screenshot media message lifecycle

The current screenshot workflow has an additional Telegram side-effect path beyond file upload/download. `screenshot-media-service.js` persists the Telegram chat/message coordinates associated with storage and moderation messages in `screenshot_media_messages`. The screenshot service uses that registry to delete stored media messages and clear moderation keyboards through Telegram `deleteMessage` and `editMessageReplyMarkup`; failed deletions remain tracked for diagnostics/manual recovery.

The local adapter must capture these methods as deterministic outbox operations, preserve success/failure response shapes, and make failed cleanup observable. No screenshot-media cleanup path may fall through to the real Telegram transport. Local D1 fixtures must use synthetic message coordinates only.

## 5. Webhook boundary

The production Telegram webhook expects Telegram updates authenticated by a webhook secret. Local visual QA must not accept public Telegram webhook traffic.

QA Worker must not register a public Telegram webhook endpoint, must not use production TELEGRAM_WEBHOOK_SECRET, and must make the webhook route unavailable from the browser/public API.

If a webhook scenario must be tested, use a fixture-driven internal harness not reachable from the public router. Actor identity must be resolved from signed local fixture/auth context and local D1 relationships; do not inject arbitrary role values or bypass permission checks.

## 6. Composition architecture

Current production Worker imports real Telegram helpers and constructs services at module scope. A thin QA wrapper around its fetch export cannot replace the bound dependencies.

Proposed target: extract a shared Worker composition function that accepts an explicit dependency set (Telegram transport, media transport, notification sink and existing service dependencies) and returns the HTTP handler.

Production entrypoint supplies current production adapters and retains current fetch + scheduled behavior. QA entrypoint supplies local-only adapters and exports fetch only.

The shared composition module must not import the production Telegram transport as a fallback. Entrypoints bind adapters explicitly. Missing dependencies fail startup. Preserve route registration, module initialization, caching, CORS, authentication, service contracts and production behavior.

## 7. Call-site inventory required before implementation

### 7.1 Source-level sweep (30 December 2026)

A focused source sweep was performed against the current `main` code snapshot (the PR #285 branch is documentation-only relative to its stacked base). This is an evidence register, not yet a claim that every repository path has been exhaustively cleared. Re-fetch every source and SHA before implementation.

| Boundary | Verified source / evidence | QA implication |
|---|---|---|
| Telegram JSON Bot API | `bot/src/telegram/api.js` — `telegram()` uses global `fetch` against `https://api.telegram.org/bot…` | Must be replaced by an explicitly injected local transport. |
| Telegram multipart Bot API | Same module — `telegramMultipart()` sends FormData with global `fetch` | Separate multipart fake; no network fallback. |
| Telegram file download | Same module — `telegramFile()` fetches `https://api.telegram.org/file/bot…` | Local media fixture adapter must return fixture bytes; never follow Telegram file paths. |
| Telegram notification delivery | `bot/src/telegram/notifications.js` — injected `telegram` / `telegramMultipart` used for `sendMessage` and `sendPhoto` | Preserve recipient/preference/deletion-lock logic; replace only transport. |
| Telegram webhook | `bot/src/telegram/webhook.js` — callback answers and message sends through injected `telegram` | Exclude public webhook from QA router; any test scenario must use a private fixture harness. |
| Screenshot upload/moderation | `bot/src/features/territories/screenshots-service.js` — multipart photo uploads, moderation keyboards, callbacks, cleanup and lazy media reads | Cover `sendPhoto`, `editMessageReplyMarkup`, `deleteMessage`, `getFile`, and file download in local outbox/fixture tests. |
| Screenshot media registry | `bot/src/features/territories/screenshot-media-service.js` — tracked Telegram chat/message references and cleanup operations | Synthetic chat/message IDs only; cleanup outcomes must remain observable. |
| Sticker delivery | `bot/src/features/awards/sticker-delivery.js` — Telegram getFile/file transport is injected from Worker composition | Local sticker bytes must come from fixture registry, not Telegram. |
| Worker composition | `bot/src/worker.js` — imports real `telegram`, `telegramMultipart`, `telegramFile` from `./telegram/api.js` and wires them into services | A wrapper around production `fetch` cannot replace already-bound dependencies. Composition seam is required. |
| Scheduled notifications | `bot/src/scheduler.js` — reminders, expiry/purge and invite notifications | QA entrypoint must not export `scheduled`; no cron in QA config. |
| Minecraft profile providers | `bot/src/features/users/skin-service.js` — direct fetches to PlayerDB, Ashcon, MCProfiles, Minecraft Services, Mojang, Session Server and GeyserMC | Additional external API boundary outside Telegram. Stub with deterministic local profile fixtures or exclude those flows; never allow public egress. |
| Minecraft avatar URL | Same module — constructs `https://mc-heads.net/avatar/…` | Treat as external image origin; use a local avatar fixture in QA. |
| GitHub map release/pipeline | `bot/src/features/world-map/publish-service.js` — GitHub API release lookup, asset upload/delete and workflow dispatch | Admin map-publish flows must be excluded from visual QA or replaced by a local-only fixture adapter. Never use a real GitHub token. |
| Frontend API origin | `src/config/api.js` — `API_BASE` and `MAP_ASSETS_BASE` are production Worker origins | QA-1 must route both explicitly to local origins and fail closed. |
| Frontend map loading | `src/features/world-map/useWorldMap.js` — fetches map manifest from `MAP_ASSETS_BASE`, probes `/api/map` on `API_BASE` | Local map manifest/tiles and local Worker required. |
| Frontend screenshot loading | `src/features/territory-details/TerritoryScreenshotsPanel.jsx` — fetches screenshot bytes and screenshot metadata through `API_BASE` | Must use local Worker + local media fixture adapter. |
| Frontend sticker loading | `src/features/territory-awards/TelegramSticker.jsx` — fetches the resolved sticker source URL | Verify final resolved origin and ensure it is a local fixture URL in QA. |
| Frontend font loading | `src/App.jsx` — Google Fonts preconnect and stylesheet link | Either allow this exact third-party origin explicitly or, preferably for deterministic captures, bundle/pin fonts locally in a separately reviewed QA change. |

### 7.2 Source snapshot identifiers

| Source | Blob SHA |
|---|---|
| `bot/src/telegram/api.js` | `ef402252b7f85f5b448b0455336441d7692aac46` |
| `bot/src/telegram/notifications.js` | `55dbac314cfc6b8bdc506bb4822b6e35832b4c9d` |
| `bot/src/telegram/webhook.js` | `564be6c7d2f0bb9518bf72ceaebb5a8a7b8dfd19` |
| `bot/src/worker.js` | `388f9b1ac80e492c5dd66982435daacce7eca3b1` |
| `bot/src/scheduler.js` | `bc24e949a39d77bb3395ac2160dca7d86a3699be` |
| `bot/src/features/territories/screenshots-service.js` | `315797f05d82e6ead239596a95a17440ffe342ff` |
| `bot/src/features/territories/screenshot-media-service.js` | `bb8e5f449ef072d73fa50051c4fa3e39685a7e08` |
| `bot/src/features/awards/sticker-delivery.js` | `ffba4eb8e40325f6f11ab8b52696c38fc897dda4` |
| `bot/src/features/users/skin-service.js` | `9f913068bc305777a0ff2e0ad8de6199351ec60e` |
| `bot/src/features/world-map/publish-service.js` | `879171be4e63c7ea8877a63073ed46de479823d7` |
| `src/config/api.js` | `3d4cc549a1b0035ba1ec828fd5584a4a54958175` |
| `src/features/world-map/useWorldMap.js` | `b9f604787d65c9a5eb09b1d57dedaf8be6b081da` |
| `src/features/territory-details/TerritoryScreenshotsPanel.jsx` | `065fa4886750f018fd4591555f9c5800303e1acc` |
| `src/features/territory-awards/TelegramSticker.jsx` | `e4143e7388896ed5fbbc5b18cca9457db254accd` |
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` |

| Telegram WebApp bootstrap | `index.html` — remote `https://telegram.org/js/telegram-web-app.js` script | Browser runtime dependency, separate from Bot API; provide a deterministic local test shim only where appropriate, and retain real Telegram WebView validation for E5. |
| Frontend API consumers | `src/App.jsx`, `src/features/**` — direct `fetch` calls to `API_BASE` for profile, territory, comments/ratings, recruitment, management, settings, events, treasury, customization, awards and diagnostics | All API consumers converge on the QA-1 origin resolver; verify every call is same-origin/local in QA and reject any hard-coded production origin. |
| Frontend map upload | `src/features/world-map/MapUploadPanel.jsx` — reads `MAP_ASSETS_BASE/world-map/manifest.json` | Must resolve to local map fixture server; admin publish action remains excluded from QA. |
| Frontend image/media | `src/features/territory-awards/TelegramSticker.jsx` — fetches sticker source; territory screenshots load via `API_BASE` | Validate response redirects, final URL and bytes; only fixture-backed local media may be loaded in QA. |

### 7.3 Complete router dispatch inventory and conservative QA policy

**Inventory source:** `bot/src/http/router.js`, blob `cd1823d38a8edc22e99f365c78283330a5654797`, re-fetched from `main` on 30 December 2026. This table enumerates all 85 route-dispatch condition branches found in that snapshot (85 route-policy rows, plus table header/separator). The source and matrix row counts were checked against one another. It is not a claim that every handler's internals have been fully audited. Any unclassified handler remains denied by default in QA.

Policy terms:
- **LOCAL READ (after review):** may be enabled only after handler-level D1/auth review, local fixture coverage, and a route test.
- **LOCAL WRITE (synthetic only):** only disposable D1 + synthetic actor + fake side-effect adapters; never invoked automatically during screenshot capture.
- **ADAPTER / EXCLUDE:** requires an explicit local adapter or must be absent from QA router.
- **DENY BY DEFAULT:** do not expose until reviewed and explicitly added to a narrow allowlist.

| Method + route | Handler | Initial behavior class | QA policy |
|---|---|---|---|
| `OPTIONS *` | `withCors` | CORS preflight | LOCAL READ; local origin allowlist only |
| `GET /` | inline root response | Static Worker status/endpoint metadata | LOCAL READ; no production URL or secret in response |
| `GET /api/health` | `health` | D1 diagnostics + conditional Telegram `getMe` | ADAPTER / EXCLUDE |
| `GET /api/admin/awards` | `getAdminAwards` | Main-inspector read; world-table ensure | LOCAL READ after bootstrap + role fixture |
| `POST /api/admin/awards` | `grantTerritoryAward` | D1 write + manager notification | LOCAL WRITE; fake notification sink |
| `DELETE /api/admin/awards/:id` | `deleteTerritoryAwardById` | D1 delete | LOCAL WRITE; synthetic award only |
| `POST /api/admin/award-packs` | `addTelegramAwardPack` | D1 + Telegram emoji-set/sticker lookup | ADAPTER / EXCLUDE until Telegram methods are faked |
| `DELETE /api/admin/award-packs/:id` | `deleteTelegramAwardPack` | D1 delete | LOCAL WRITE; synthetic pack only |
| `GET /api/admin/diagnostics/d1` | `getD1Diagnostics` | Privileged D1 diagnostics | LOCAL READ only against disposable D1 |
| `GET /api/telegram-sticker` | `serveTelegramAwardSticker` | Telegram getFile + file download | ADAPTER / EXCLUDE |
| `GET /api/territories` | `getTerritories` | Territory/world data read | LOCAL READ after bootstrap + synthetic fixtures |
| `POST /api/territories` | `createTerritory` | Territory creation D1 write | LOCAL WRITE; synthetic actor/data only |
| `GET /api/events` | `getEvents` | Purges expired events/reminders, then reads | LOCAL WRITE semantics; disposable D1 + frozen clock |
| `POST /api/events` | `createEvent` | Event D1 write; may notify | LOCAL WRITE; fake notification sink |
| `PATCH /api/events` | `updateEvent` | Event D1 write; may notify | LOCAL WRITE; fake notification sink |
| `DELETE /api/events` | `deleteEvent` | Event/reminder D1 delete | LOCAL WRITE; synthetic event only |
| `POST /api/events/reminder` | `saveEventReminder(false)` | Reminder D1 write | LOCAL WRITE; synthetic actor/event only |
| `DELETE /api/events/reminder` | `saveEventReminder(true)` | Reminder D1 delete | LOCAL WRITE; synthetic actor/event only |
| `POST /api/city/additional-info` | `saveCityAdditionalInfo` | Territory metadata D1 write | LOCAL WRITE; synthetic territory only |
| `POST /api/me` | `getMe` | Auth/profile initialization; may touch user/account rows | LOCAL WRITE semantics; synthetic signed initData only |
| `POST /api/profile/claim` | `claimNickname` | Profile claim D1 write | LOCAL WRITE; synthetic actor only |
| `GET /api/admin/users` | `listManagedUsers` | Privileged account list + owner repair + directory sync + legacy removed-account purge; delayed owner binding may award achievement and notify via Telegram | ADAPTER / EXCLUDE from baseline; synthetic repair harness + fake outbox only |
| `POST /api/admin/users` | `addManagedUser` | Account-management D1 write | LOCAL WRITE; synthetic identities only |
| `POST /api/admin/users/update/:id` | `updateManagedUser` | Account-management D1 write | LOCAL WRITE; synthetic identities only |
| `POST /api/admin/users/delete/:id` | `deleteManagedUser` | Account-management/deletion workflow | DENY BY DEFAULT; account lifecycle is out of visual-QA scope |
| `POST /api/inspectors/list` | `listInspectors` | Privileged inspector read despite POST | LOCAL READ after role fixture; synthetic rows only |
| `POST /api/inspectors` | `addInspector` | Inspector D1 write | LOCAL WRITE; synthetic identities only |
| `DELETE /api/inspectors/:id` | `removeInspector` | Inspector D1 delete | LOCAL WRITE; synthetic identities only |
| `POST /api/ratings` | `saveRating` | Rating D1 write | LOCAL WRITE; synthetic territory/user only |
| `POST /api/comments` | `addComment` | Comment D1 write + possible notifications | LOCAL WRITE; fake notification sink |
| `GET /api/comments` | `getComments` | Comment/reply read | LOCAL READ after handler review |
| `POST /api/comments/update` | `updateComment` | Comment D1 write | LOCAL WRITE; synthetic authored comment only |
| `POST /api/comments/delete` | `deleteComment` | Comment D1 delete | LOCAL WRITE; synthetic authored comment only |
| `POST /api/comments/reply` | `replyToComment` | Reply D1 write + possible notifications | LOCAL WRITE; fake notification sink |
| `PATCH /api/comments/reply` | `updateReply` | Reply D1 write | LOCAL WRITE; synthetic reply only |
| `DELETE /api/comments/reply` | `deleteReply` | Reply D1 delete | LOCAL WRITE; synthetic reply only |
| `POST /api/screenshots` | `uploadScreenshot` | Telegram upload/moderation + D1 refs + notifications | ADAPTER / EXCLUDE until full fake transport/outbox exists |
| `GET /api/screenshots` | `getScreenshots` | Screenshot metadata read | LOCAL READ after handler review; synthetic records only |
| `GET /api/screenshots/:id` | `serveScreenshot` | Cached bytes or Telegram cache-miss download | ADAPTER / EXCLUDE; fixture bytes only |
| `DELETE /api/screenshots/:id` | `deleteScreenshot` | D1 + Telegram media cleanup | ADAPTER / EXCLUDE until fake delete/edit operations exist |
| `POST /api/screenshots/:id` | `moderateScreenshot` | D1 moderation + Telegram keyboard edits + notifications | ADAPTER / EXCLUDE until fake transport/outbox exists |
| `POST /api/admin/territories/rename` | `renameTerritory` | Territory D1 write | LOCAL WRITE; synthetic territory only |
| `POST /api/admin/territories/delete` | `deleteTerritory` | Territory cascade/delete workflow | DENY BY DEFAULT; destructive domain operation |
| `POST /api/admin/territories/coords` | `updateTerritoryCoords` | Map coordinate D1 write | LOCAL WRITE; synthetic territory only |
| `POST /api/admin/territories/owner` | `updateTerritoryOwner` | Ownership D1 write | LOCAL WRITE; synthetic identities only |
| `POST /api/admin/territories/manager` | `updateTerritoryManager` | Manager D1 write + possible notification | LOCAL WRITE; synthetic identities + fake sink |
| `GET /api/user-settings` | `getUserSettings` | User settings read; initialization may occur | LOCAL READ after bootstrap + signed synthetic actor |
| `POST /api/user-settings` | `saveUserSettings` | User settings D1 write | LOCAL WRITE; synthetic actor only |
| `GET /api/admin/global-settings` | `getAdminGlobalSettings` | Privileged settings read + table ensure | LOCAL READ after bootstrap + main-inspector fixture |
| `POST /api/admin/global-settings` | `saveAdminGlobalSetting` | Privileged settings D1 write | LOCAL WRITE; synthetic main inspector |
| `GET/HEAD /api/map` | `getMapSettings` | Legacy map read may fetch GitHub asset URL from D1 | ADAPTER / EXCLUDE; local manifest/tiles only |
| `POST /api/map` | `saveMapSettings` | D1 cleanup + GitHub release/asset/workflow calls | DENY BY DEFAULT |
| `GET /api/faq` | `getFaq` | FAQ read + map-settings table ensure | LOCAL READ after bootstrap |
| `POST /api/faq` | `saveFaq` | FAQ D1 write | LOCAL WRITE; synthetic settings only |
| `GET /api/home-feature-button` | `getHomeFeatureButton` | Auth/role derivation + table ensures + read | LOCAL READ after bootstrap + signed actor |
| `POST /api/home-feature-button` | `saveHomeFeatureButton` | Privileged feature-setting D1 write | LOCAL WRITE; synthetic main inspector |
| `POST /api/request-inspector-rating` | `requestInspectorRating` | Rating request D1 write + possible notification | LOCAL WRITE; fake notification sink |
| `GET /api/treasury` | `getTreasury` | Read plus zero-balance row initialization | LOCAL WRITE semantics; disposable D1 only |
| `POST /api/treasury/deposit` | `treasuryDeposit` | Treasury ledger/balance write | LOCAL WRITE; synthetic actor and ledger |
| `POST /api/treasury/donate` | `treasuryDonate` | Treasury transfer write | LOCAL WRITE; synthetic actor and ledger |
| `POST /api/treasury/withdraw` | `treasuryWithdraw` | Treasury withdrawal write + possible notification | DENY BY DEFAULT for visual QA; financial mutation |
| `GET /api/customization` | `getCustomization` | Ensures world schema; initializes personal currency and optional city treasury; full response deletes orphan categories and compacts sort order; territory context may initialize/repair the city marker. `lite=1` skips category/marker maintenance but can still initialize balances. | LOCAL WRITE semantics; pre-seed balances, category order and marker; no baseline call to the production maintenance path |
| `GET /api/customization/items/:id/image` | `serveCustomizationItemImage` | Worker-owned image response | LOCAL READ; local fixture registry only |
| `POST /api/achievements/recheck` | `recheckAchievements` | Achievement state recalculation/write | LOCAL WRITE; synthetic actor only |
| `POST /api/customization/items` | `createCustomizationItem` | Catalogue D1 write | LOCAL WRITE; synthetic catalogue only |
| `POST /api/customization/items/visibility` | `setCustomizationItemVisibility` | Catalogue D1 write | LOCAL WRITE; synthetic item only |
| `PATCH /api/customization/items/:id` | `updateCustomizationItem` | Catalogue D1 write | LOCAL WRITE; synthetic item only |
| `DELETE /api/customization/items/:id` | `deleteCustomizationItem` | Catalogue D1 delete | LOCAL WRITE; synthetic item only |
| `POST /api/customization/items/reorder` | `reorderCustomizationItems` | Catalogue ordering D1 write | LOCAL WRITE; synthetic catalogue only |
| `POST /api/customization/tags/reorder` | `reorderCustomizationTags` | Catalogue ordering D1 write | LOCAL WRITE; synthetic catalogue only |
| `POST /api/customization/purchase` | `purchaseCustomizationItem` | Purchase/balance/inventory D1 writes | DENY BY DEFAULT until isolated purchase fixture and ledger assertions exist |
| `POST /api/customization/city/award` | `toggleTerritoryAwardPlacement` | City award placement D1 write | LOCAL WRITE; synthetic territory/inventory only |
| `POST /api/customization/city` | `updateCityCustomization` | Validates visual ownership and upserts city marker/banner settings | LOCAL WRITE; synthetic territory and inventory ownership fixtures |
| `GET /api/customization/city` | `getCityCustomizationData` | City appearance read | LOCAL READ after role fixture |
| `POST /api/city/invite` | `inviteResident` | Membership/invite D1 write + notification | LOCAL WRITE; fake notification sink |
| `POST /api/city/invite/cancel` | `cancelResidentInvite` | Invite D1 write/delete + possible notification | LOCAL WRITE; fake notification sink |
| `POST /api/city/remove-resident` | `removeResident` | Membership delete; Telegram notices; recruitment cleanup; visual-equipment reconciliation; achievement evaluation | ADAPTER / EXCLUDE until Telegram outbox and all nested maintenance/achievement effects are captured |
| `POST /api/city/leave` | `leaveTerritory` | Membership D1 write | LOCAL WRITE; synthetic membership only |
| `POST /api/city/promote-resident` | `promoteResident` | Membership/manager D1 write + possible notification | LOCAL WRITE; fake notification sink |
| `POST /api/city/demote-manager` | `demoteManager` | Manager D1 write + possible notification | LOCAL WRITE; fake notification sink |
| `GET /api/admin/territories/management` | `getMainInspectorCityManagement` | Privileged territory-management read | LOCAL READ after main-inspector fixture |
| `POST /api/admin/territories/roster` | `manageMainInspectorCityRoster` | Privileged roster D1 write | LOCAL WRITE; synthetic roster only |
| `GET /api/city/management` | `getCityManagement` | Territory management read | LOCAL READ after founder/manager/resident fixtures |
| `POST /api/recruitment` | `saveRecruitment` | Recruitment D1 write | LOCAL WRITE; synthetic territory only |
| `POST /api/recruitment/contact` | `setRecruitmentContact` | Recruitment contact D1 write + possible notification | LOCAL WRITE; fake notification sink |
| `POST /api/webhook` | `webhook` | Telegram update processing; arbitrary domain writes and outbound calls | DENY BY DEFAULT; not registered in QA router |
| `GET unknown route` | inline 404 | No intended domain operation | LOCAL READ; verify no initializer or external call before 404 |

**Interpretation constraints**
1. This is a conservative route policy, not a production authorization redesign. Existing authentication, permission checks, response contracts and business behavior remain unchanged.
2. LOCAL READ is a candidate class only. Before enabling a route, inspect its complete handler and every called initializer/service for D1 writes, Telegram/GitHub/Minecraft calls, cache mutation and hidden cleanup.
3. LOCAL WRITE is permitted only in disposable D1 with synthetic signed init data, deterministic clock, explicit fake side-effect adapters and assertions. Never auto-run these routes during baseline screenshot capture.
4. Financial, purchase, account deletion, destructive territory deletion, map publishing, public webhook, and any route with unadapted external side effects stay denied unless a separate scoped test contract explicitly authorizes them.
5. The QA router must be an explicit allowlist. It must not be the production router with a few deny conditions layered on top. Unknown routes, methods and handler dependencies fail closed.
6. This inventory covers the route branches in the cited router blob. Re-fetch and diff the router before implementation; update this matrix if any branch changes.

### 7.4 Route-to-side-effect trace (current main source snapshot)

The router is a dispatch table, not a safety boundary. Several read-shaped routes invoke external services or mutate D1; visual QA must use explicit route policy, not HTTP method assumptions.

| Route / entrypoint | Source path | Observed call chain / effect | QA classification |
|---|---|---|---|
| `GET /api/health` | `bot/src/http/router.js` → `bot/src/features/diagnostics/health-service.js` | D1 read checks plus Telegram `getMe` when `BOT_TOKEN` is configured | Replace Telegram health probe with local adapter or expose a QA-specific health check that does not probe public Telegram. |
| `GET /api/events` | Router → `bot/src/features/events/service.js` → `purgeExpiredEvents` | Deletes expired events and reminders from D1 before returning events | Treat as write-capable; seed disposable D1 only and assert expected cleanup. |
| `GET /api/telegram-sticker` | Router → `bot/src/features/awards/sticker-delivery.js` | Reads award/sticker records, calls Telegram `getFile`, then `telegramFile` | Replace both calls with fixture registry; test redirects, content type, size and format validation. |
| `GET /api/screenshots/:id` | Router → `bot/src/features/territories/screenshots-service.js` | Returns cached `image_data` if present; otherwise Telegram `getFile` + file download | Fixture media adapter required for cache-miss path; test both cached and uncached cases. |
| `POST /api/screenshots` | Router → screenshots service → Telegram API + screenshot media service + notifications | Uploads media to Telegram storage, sends moderation copies, edits keyboards, persists external message refs; failure compensation may delete remote messages | Use deterministic fake Telegram transport/outbox; verify sendPhoto, editMessageReplyMarkup, deleteMessage and media-reference persistence/compensation. |
| `POST /api/screenshots/:id` and webhook callback | Router → moderation/callback handlers → screenshot media + notifications | Moderation changes D1, answers callback, removes keyboards, evaluates achievements and notifies subscribers | Exclude real webhook; exercise through private fixture harness and local outbox. |
| `POST /api/map` | Router → `bot/src/features/world-map/publish-service.js` | D1 legacy cleanup then GitHub release lookup, asset upload/delete and workflow dispatch | Hard-deny in visual QA; do not inject production GitHub credentials. |
| `POST /api/webhook` | Router → `bot/src/telegram/webhook.js` and message/callback handlers | Processes Telegram updates and may send messages, upload media, moderate screenshots, or mutate state | Do not expose public webhook in QA router. Use deterministic internal fixture invocation only. |
| `scheduled(controller, env, ctx)` | `bot/src/worker.js` → `bot/src/scheduler.js` | Storage cleanup, reminder delivery, event purge, manager-change expiry and invite notifications | QA Worker entrypoint must omit scheduled export and QA Wrangler config must contain no triggers. |
| Skin/profile lookup from territory/profile services | `bot/src/features/users/skin-service.js` called by Worker service composition | Direct outbound lookups to third-party Minecraft providers | Inject fixture-only lookup or deterministic no-network stub; no fallback to production providers. |

**Critical composition finding:** `bot/src/worker.js` currently constructs module-level services with production imports from `./telegram/api.js`, binds the real Telegram functions into screenshot/media, health, events, notifications and route handlers, constructs the scheduler, and exports both `fetch` and `scheduled`. Merely wrapping the exported Worker or blocking browser requests does not replace these already-bound functions. A future QA composition must be a separate explicit composition root with injected transports and a deliberately reduced route surface; it must not import or re-export the production Worker default object.

**Critical read/write finding:** HTTP GET is not synonymous with read-only. At minimum, `GET /api/events` purges records, `GET /api/health` probes Telegram, `GET /api/telegram-sticker` downloads Telegram media, and `GET /api/screenshots/:id` can download Telegram media on cache miss. The QA route matrix must label these behaviors and test them against disposable D1/local fixtures.

### 7.4.1 Handler-level audit: Core Screens 01–05 (current main source snapshot)

This pass follows the route handler into the service implementation and its injected initialization/dependency functions. It is intentionally limited to the inspected handlers below; it does not mark the entire router handler-audited.

| Route / consumer | Handler source (blob) | Observed persistence / side effects | QA disposition |
|---|---|---|---|
| `GET /api/territories` (map and territory list/detail payload) | `features/territories/read-service.js` `c96c75c2f2373f6925d2865eec6d3c965d0bf771` | Calls `ensureRecruitmentTable` and `ensureWorldTables` before SELECTs. The service explicitly avoids marker-repair writes on GET. World/recruitment initialization can run schema migrations and data cleanup on a fresh/version-mismatched disposable DB. | Candidate LOCAL READ only after both initializers have completed during explicit bootstrap; assert zero DML during request after bootstrap. |
| `GET /api/comments?territoryId=...` | `features/territories/feedback-service.js` `8665413a7f96f1e38d073b86c042401f847b0fda` | Calls `ensureWorldTables`, then SELECT only. | Candidate LOCAL READ after explicit schema bootstrap; route test asserts no DML after bootstrap. |
| `GET /api/screenshots?territoryId=...` | `features/territories/screenshots-service.js` `315797f05d82e6ead239596a95a17440ffe342ff` | Calls `ensureWorldTables`, then reads approved metadata. | Candidate LOCAL READ after explicit bootstrap; synthetic screenshot metadata only. |
| `GET /api/screenshots/:id` | Same screenshots service | Reads cached `image_data`; if absent, calls Telegram `getFile` then Telegram file download. | ADAPTER / EXCLUDE; QA must supply fixture bytes and prove cache-miss cannot invoke real Telegram. |
| `POST /api/screenshots` and moderation/delete routes | Same screenshots service | Telegram photo upload, moderation message delivery, media-message reference persistence, keyboard edits/deletes, notification and achievement paths. | ADAPTER / EXCLUDE until fake Telegram transport covers every method and a local outbox captures/validates all attempted side effects. |
| `GET /api/events` | `features/events/service.js` `3e9af0387b07f58f54cad6fbf5d4aa77901ef091` + reminders service | Ensures events/world schema, resolves current Telegram identity, then calls `purgeExpiredEvents` before SELECT. Purge removes expired event/reminder rows. | LOCAL WRITE semantics; disposable D1 + injected/frozen clock. Never run as an implicit baseline screenshot prerequisite. |
| `GET /api/user-settings` | `features/settings/service.js` `59793b348552b8dc2507540a975759733a894e45` | Ensures world, user preference and global settings tables; inserts default `user_preferences` row; can UPDATE an unavailable personal theme back to `vox`. | LOCAL WRITE semantics; bootstrap schema first, synthetic actor only, assert/seed expected preference row. |
| `POST /api/me` | `features/users/profile-service.js` `c10e093b746a2b09ba8f23c37462a18d0af60cfa` | Ensures world schema; changed Telegram username triggers updates across users, directory, inspectors, comments, screenshots and territory ownership/request fields. Verified profiles can trigger orphaned-owner repair and background skin refresh via Minecraft provider APIs. | ADAPTER / EXCLUDE from baseline capture. Use pre-seeded synthetic profile fixture and a no-network profile resolver; explicitly suppress repair and background provider work in QA composition, without changing production behavior. |
| `GET /api/customization` | `features/customization/catalog-service.js` `b712a61d7ef4216556cc889cb29de314f0ca1e37` | Ensures world schema; INSERT OR IGNORE user currency; may create city treasury row; runs category cleanup; may call `ensureFirstCityMarker` which can initialize city appearance state. | LOCAL WRITE semantics; pre-seed currency, city treasury, catalogue/category and marker state; test mutations separately against disposable D1. |
| `GET /api/treasury` | Treasury service (see Worker composition) | Earlier route trace identifies zero-balance initialization in read path. | LOCAL WRITE semantics; pre-seed all balances and assert no unexpected ledger changes during baseline. |
| `GET /api/admin/global-settings` and settings consumers | Worker → global-settings initializer | Creates settings tables on first use; table creation is schema mutation, not user-domain mutation. | LOCAL READ only after explicit bootstrap; do not let baseline requests perform first-time initialization. |

| `GET /api/treasury?territoryId=...` | `features/treasury/service.js` `5d175a0a1a0707f5d11ffdeefc607a3f755032c7` | Ensures world schema, then INSERT OR IGNORE initializes `city_treasury` and `user_currency` rows before returning balances. | LOCAL WRITE semantics; pre-seed both rows and assert no balance/ledger changes during baseline. |
| `GET /api/map` and `HEAD /api/map` | `features/world-map/read-service.js` `069a1d33c7d570b4fb5e1e0a75b7fb438d5afefd` | Calls `cleanupLegacyMapStorage`, which deletes legacy keys from `app_settings`; then fetches the published GitHub asset URL with redirects followed. | ADAPTER / EXCLUDE until local manifest/image fixture replaces upstream fetch and cleanup is completed during explicit disposable-DB bootstrap. Verify redirect/final URL if a local upstream adapter is ever used. |
| `GET /api/admin/territories/management`, `GET /api/city/management` | `features/territories/membership-service.js` `aebf3960211b14e19a811f0494fda586631b9377` and manager-read service `9a18befe934861320ef84e6d3c2149854687089f` | Management reads call world initialization and query synthetic membership/manager rows; inspected read helper itself performs SELECTs only. | Candidate LOCAL READ after explicit bootstrap and role/relationship fixture coverage. Do not infer role from UI state. |

**Initialization chain:** `createDatabaseInitialization` in `bot/src/db/initialization.js` (blob `5673717aa637c540c93a2c1d128f6cb849528755`) caches initializer promises per `env` object using WeakMaps. `ensureWorldTables` invokes the world migration, which includes DDL and data-reconciliation statements; `ensureRecruitmentTable` applies its own versioned schema migration; `ensureUserPreferenceTables` creates/extends tables, indexes and deletion-lock triggers; `ensureGlobalSettingsTable` creates its two settings tables. A fresh wrapper object around the same D1 binding does not imply a fresh database. QA bootstrap must run initializers explicitly once, verify schema versions, then seed fixtures; request-time initialization must be observable and unexpected writes must fail the test.

**Important distinction:** schema DDL, migration/reconciliation DML, account/profile repair, cache/media retrieval and external notifications are separate side-effect classes. QA tests should report them separately instead of collapsing all activity into a generic “write”.

### 7.4.2 Handler-level audit: administration, membership, finance and rewards

This pass follows the relevant router branches into the service implementations in the same `main` snapshot. It extends the Core Screen audit but remains a bounded review, not a declaration that every production handler has been fully traced.

| Route | Handler source (blob) | Observed persistence / outbound effects | QA disposition |
|---|---|---|---|
| `GET /api/admin/users` | `features/users/management-service.js` `7b30ff40678455fc279958a5532301893756659b` | Repairs orphaned territory ownership for verified users; synchronizes `user_directory` (INSERT/UPDATE); purges legacy removed users using deletion locks and deletes; then returns directory rows. | ADAPTER / EXCLUDE from baseline capture. Seed directory and ownership fixtures directly; do not call production repair/sync/purge path as page-load setup. If tested, use an explicit synthetic maintenance scenario and assert exact affected IDs. |
| `POST /api/admin/users` and `POST /api/admin/users/update/:id` | Same management service | Telegram `getChat` username lookup, Minecraft/Geyser skin-provider synchronization, profile/directory/pre-registration writes, possible owner repair and skin persistence. | ADAPTER / EXCLUDE until Telegram and skin-provider adapters are local, deterministic and deny external egress; test writes separately with synthetic identities. |
| `POST /api/admin/users/delete/:id` | Same management service + account cleanup composition | Account deletion lifecycle and multi-table cleanup; exact lifecycle/media retention effects belong to the separate account-lifecycle contract. | ADAPTER / EXCLUDE. Do not exercise from visual QA; do not substitute a simplified test-only deletion policy. |
| `POST /api/inspectors/list` | `features/admin-tools/inspectors-service.js` `2b00a385a39ff58ea45df4fba33c843773788711` | Authenticated SELECT from `inspectors`; no service-level DML. | Candidate LOCAL READ after explicit schema bootstrap and signed main-inspector fixture. |
| `POST /api/inspectors`, `DELETE /api/inspectors/:id` | Same inspectors service | Add path initializes world schema and inserts/upserts inspector; remove path deletes inspector row. | Synthetic LOCAL WRITE only, with main-inspector actor, deletion-lock negative tests and disposable D1. |
| `GET /api/admin/territories/management` | `features/territories/membership-service.js` `aebf3960211b14e19a811f0494fda586631b9377` | Ensures world schema, then reads approved territory, memberships and manager rows. | Candidate LOCAL READ after explicit bootstrap and role/relationship fixture coverage. |
| `POST /api/admin/territories/roster` | Same membership service | Adds residents or changes manager/member relationships; evaluates achievements after resident addition. | Synthetic LOCAL WRITE only; capture membership changes and any achievement side effects. |
| `POST /api/city/invite` | Same membership service | Writes/replaces pending invite rows and may send Telegram invite message to verified target. | ADAPTER / EXCLUDE until fake Telegram transport and outbox capture are complete; synthetic invite rows only for baseline. |
| `POST /api/city/promote-resident`, `POST /api/city/demote-manager` | `features/territories/administration-service.js` `18a25f3e93cd4238980241347120fa44f68166eb` + manager-change services | May immediately change membership/manager/owner relationships or create a voting request; sends Telegram notifications. Vote callback is processed by Telegram webhook and may finalize changes, notify participants, and remove terminal vote/request rows. | ADAPTER / EXCLUDE from baseline. Explicit synthetic workflow tests only after local Telegram adapter, deterministic clock, callback fixture and vote-state assertions are available. |
| `POST /api/admin/territories/owner`, `POST /api/admin/territories/manager`, rename/coords routes | Same administration service + settings/ownership services | Changes ownership, manager and territory state; can send Telegram messages, initialize city marker and evaluate achievements. | Synthetic LOCAL WRITE only after full dependency capture; no baseline invocation. |
| `POST /api/admin/territories/delete` | Same administration service | Deletes a territory and dependent membership, invites, comments/replies, ratings, screenshots, awards, financial and customization rows; preserves events by detaching territory reference; then attempts Telegram screenshot-media cleanup. | DENY BY DEFAULT in visual QA. No destructive territory deletion in baseline or routine fixtures. Any future isolated test needs disposable DB, explicit expected cascade manifest and fake media transport. |
| `GET /api/admin/awards` | `features/awards/award-management.js` `13a35c5fa754e6b8f1dd167a94601430acd16c29` | Runs world initializer, then reads award packs, stickers and awards. | Candidate LOCAL READ after explicit bootstrap; assert no request-time DML. |
| `POST /api/admin/award-packs` | Same awards service | Calls Telegram `getStickerSet`, then inserts pack and sticker rows; failure cleanup deletes partial rows. | ADAPTER / EXCLUDE until Telegram sticker-set fixture adapter is injected and D1 rollback/cleanup is tested. |
| `DELETE /api/admin/award-packs/:id` | Same awards service | Deletes pack sticker rows and pack row. | Synthetic LOCAL WRITE only; no external calls. |
| `POST /api/admin/awards` | Same awards service | Inserts territory award and sends notification to territory managers. | ADAPTER / EXCLUDE until notification outbox/fake Telegram is complete; synthetic award mutation can be tested separately. |
| `DELETE /api/admin/awards/:id` | Same awards service | Deletes award and recomputes equipped award slot indexes. | Synthetic LOCAL WRITE only, with slot-order invariants. |
| `POST /api/treasury/deposit`, `/donate`, `/withdraw` | `features/treasury/service.js` `5d175a0a1a0707f5d11ffdeefc607a3f755032c7` | Idempotent financial operation journal, balance debits/credits and Telegram manager notifications; each path may initialize missing currency/treasury rows before transfer. | DENY BY DEFAULT for baseline; synthetic financial tests only on disposable D1 with seeded balances, account-generation/idempotency coverage and fake notification outbox. |
| `POST /api/customization/purchase` | `features/customization/purchase-service.js` `76d4131ce4acb923a694a9cf5d3bb233d6c859cd` | Initializes missing balances, debits personal/city balance, grants inventory, writes gem-spend log, sends banker/manager notifications, initializes city marker and evaluates achievements. | DENY BY DEFAULT for baseline; explicit synthetic purchase scenario only with local outbox and complete balance/inventory/achievement assertions. |
| `POST /api/achievements/recheck` | `features/customization/achievements.js` `75d32a243829564fb6cc13332e8fcfc4761d6e8d` | Iterates every approved territory; can grant city inventory items and achievement rows, initialize markers and notify owners. | DENY BY DEFAULT for baseline; explicit bounded synthetic territory test only. |
| `POST /api/territory/approval` callback flow (Telegram webhook) | `features/territories/approval-service.js` `c48e1c0008bd2e456146b03a7b9f8dd3e9cf15d6` | Approval/rejection changes territory state, removes approval sessions, may initialize government visuals, evaluate achievements and send Telegram messages / edit callback markup. | ADAPTER / EXCLUDE; webhook callback fixture and fake Telegram methods required. |

**Service dependency notes:**
- `createUserManagementService` has direct injected Telegram and skin-provider dependencies; its administrative list path is itself a maintenance operation, not a pure list.
- `createTerritoryAdministrationService` composes world/events/manager-change initializers, manager notifications, Telegram, marker initialization, achievement evaluation and screenshot-media cleanup. A route-only fetch mock is insufficient.
- `createManagerChangeService` applies owner/manager/member transitions, Telegram notices, manager notifications and achievement evaluation. `createManagerChangeVotingService` additionally claims/finalizes requests, processes votes and expires workflows.
- `createTreasuryService` combines financial journal and balance changes with notifications; do not treat notification as an incidental side effect after an otherwise harmless test.
- `createAchievementService` is mutating and potentially externally notifying; any invocation must be explicit in the scenario.
- The router exposes `POST /api/inspectors/list` (not GET) and `POST /api/me`; tests and docs must preserve these actual methods.

**QA policy:** every route classified LOCAL WRITE must be a named synthetic test, never a page-load or baseline prerequisite. ADAPTER / EXCLUDE routes remain absent from the QA allowlist until every injected dependency is local and the relevant side-effect assertions exist. DENY BY DEFAULT routes must be rejected before reaching production handlers. These constraints apply only to the future QA composition; they do not alter production behavior.

### 7.4.3 Handler-level audit: diagnostics, global content, map publishing and catalogue administration

| Route | Handler source (blob) | Observed persistence / outbound effects | QA disposition |
|---|---|---|---|
| `GET /api/health` | `features/diagnostics/health-service.js` `2d6001b405d78bbc7d8f0f5202f6072784f4d600` | Performs D1 SELECT health checks and calls Telegram `getMe` whenever BOT_TOKEN is configured. | ADAPTER / EXCLUDE from no-egress baseline unless Telegram health check is replaced with a local fake; database-only health can be separately tested. Never pass a real BOT_TOKEN to QA. |
| `GET /api/admin/diagnostics/d1` | `features/diagnostics/d1-diagnostics.js` `0b7856d4e65da4b704a59e2431a2e1cd68dd12d0` | Deliberately avoids schema initializers; inventories `sqlite_master`, counts rows and performs read-only PRAGMA/SELECT checks. Does not return raw large image values or setting values. | Candidate LOCAL READ after synthetic main-inspector auth. Assert no DDL/DML and ensure diagnostics do not leak real identifiers or sensitive values. |
| `GET /api/admin/global-settings` | `features/admin-tools/global-settings.js` `f0f381bf8c6fb28df32eea4aacd5d3de06ceec18` | Ensures global settings tables, then SELECTs overrides and theme access. | LOCAL READ only after explicit bootstrap; assert initializer does not run during baseline request. |
| `POST /api/admin/global-settings` | Same global-settings module | Upserts/deletes global setting overrides or theme access records, then re-reads current settings. | Synthetic LOCAL WRITE only with main-inspector actor and deterministic clock; no baseline invocation. |
| `GET /api/health` | Worker health handler | Performs local environment/DB probes and, when a Telegram token is configured, calls Telegram `getMe`; therefore it has conditional external egress even when DB checks are SELECT-only. | ADAPTER / EXCLUDE from no-egress baseline unless Telegram health probe is injected/stubbed; health check may run only against disposable local DB. |
| `GET /api/admin/awards` (`view=issued` or full) | `features/awards/award-management.js` `13a35c5fa754e6b8f1dd167a94601430acd16c29` | Requires main inspector, runs `ensureWorldTables`, then reads issued awards; full view additionally reads Telegram award-pack/sticker metadata. No handler-level DML after initializer. | Candidate LOCAL READ only after explicit schema bootstrap and signed main-inspector fixture; no request-time initializer. |
| `GET /api/admin/global-settings` | `features/admin-tools/global-settings.js` `f0f381bf8c6fb28df32eea4aacd5d3de06ceec18` | Requires main inspector, runs `ensureGlobalSettingsTable`, then reads global overrides and theme-access rows. | Candidate LOCAL READ only after explicit global-settings bootstrap and signed main-inspector fixture. |
| `GET /api/faq` | `features/admin-tools/site-content.js` `c4a130934e696f50b6b7140c8cdf1ed68b37e3a7` | Calls map-settings initializer, then reads `app_settings`; initializer may create/alter schema. | LOCAL READ after explicit bootstrap only. |
| `GET /api/home-feature-button` | Same site-content module | Authenticates user, runs world and map-settings initializers, reads home feature configuration and resolves role. | LOCAL READ after explicit bootstrap and signed actor fixture; no request-time initialization. |
| `GET /api/admin/territories/management` | `features/territories/membership-service.js` `aebf3960211b14e19a811f0494fda586631b9377` | Requires main inspector, runs `ensureWorldTables`, then reads territory, membership and manager rows. | Candidate LOCAL READ only after explicit schema bootstrap and signed main-inspector fixture. |
| `GET /api/city/management` | Same membership service | Authenticates user, runs `ensureWorldTables`, verifies territory manager/member relationship, then reads memberships, pending invites, managers and recruitment contact. | Candidate LOCAL READ only after explicit schema bootstrap and synthetic relationship fixture. |
| `POST /api/faq` and `POST /api/home-feature-button` | Same site-content module | Ensure map settings table, then write `app_settings` values. | Synthetic LOCAL WRITE only. |
| `GET /api/home-feature-button` | Same site-content module | Authenticates user, runs world and map-settings initializers, reads home feature configuration and resolves role. | LOCAL READ after explicit bootstrap and signed actor fixture; no request-time initialization. |
| `GET /api/customization` | `features/customization/catalog-service.js` `b712a61d7ef4216556cc889cb29de314f0ca1e37` | Ensures world schema; `INSERT OR IGNORE`s the viewer's `user_currency` row and, for a selected treasury, `city_treasury`; full response path deletes orphaned customization categories and rewrites category sort order; when a territory profile has no marker it calls `ensureFirstCityMarker`. The `lite=1` branch skips category cleanup/marker initialization but still ensures personal currency and may initialize city treasury. | ADAPTER / EXCLUDE from baseline unless the QA composition supplies a strictly read-only seeded adapter. Pre-seed balances, treasury, category order and marker state; test initialization/cleanup as explicit synthetic writes. |
| `GET /api/customization/city` | `features/customization/city-appearance-service.js` `a6fe0b09531e5c2c4121bfb1e022e33868287652` | Ensures world schema, authenticates the user and verifies main-inspector or territory-manager relationship; subsequent reads city appearance, available markers, awards and recruitment contact without handler-level DML. | Candidate LOCAL READ after explicit schema bootstrap and signed role/relationship fixture; assert no request-time initializer. |
| `GET /api/telegram-sticker` | `features/awards/sticker-delivery.js` `ffba4eb8e40325f6f11ab8b52696c38fc897dda4` | Ensures world schema, reads stored Telegram file ID, calls Telegram `getFile`, then downloads the file via Telegram file transport; validates file format/size and returns sticker bytes or decoded TGS JSON. | ADAPTER / EXCLUDE from no-egress baseline until both Telegram API and file transports are local fixtures; no real BOT_TOKEN or Telegram network. |
| `GET /api/customization/items/:id/image` | `features/customization/image-service.js` `bd105475b5613d786dea34b1c7b35975a5778283` | Reads stored image data from D1 and returns validated bytes; no schema initializer or outbound request in the handler. | Candidate LOCAL READ after explicit schema bootstrap with synthetic image fixture and content-type/size assertions. |
| `POST /api/map` | `features/world-map/publish-service.js` `879171be4e63c7ea8877a63073ed46de479823d7` | Performs legacy D1 cleanup, uploads map to GitHub Release, dispatches GitHub Actions workflow in `CounterBoard/Voxygen-map-assets`, and updates map settings/cache. | DENY BY DEFAULT. No GitHub token in QA. Local map fixtures only; publishing is not a visual-QA scenario. |
| `POST /api/customization/items`, item PATCH/DELETE, visibility and reorder routes | `features/customization/admin-service.js` `e3de947754e06d051233da895937ed0c6c7fa7df` | Writes catalogue items/categories, image data and ordering; cleans categories; synchronizes government markers; reconciles equipped visuals; may evaluate achievements across every approved territory and emit owner notifications. | ADAPTER / EXCLUDE until achievement and notification dependencies are local and bounded. Synthetic catalogue writes only; no broad territory scan in baseline. |
| `POST /api/customization/city/award` | `features/awards/placement-service.js` `3f7e67e86eb31541aa708f1267f2220af8e4430b` | Changes award slot placement and compacts slots; no direct Telegram call. | Synthetic LOCAL WRITE only with role/relationship fixture and slot invariants. |
| `POST /api/customization/city` | Worker-composed city appearance service | Updates city visual equipment; may reconcile marker/equipment state. | Synthetic LOCAL WRITE only after full handler and nested-service trace; not baseline. |

**Additional distinctions:**
- `/api/admin/diagnostics/d1` is intentionally read-only and does not initialize schema. Do not accidentally wrap it in a helper that adds migrations.
- `/api/health` is not offline-safe merely because its database probes are SELECTs; the health handler calls Telegram `getMe` when a token exists.
- `GET /api/admin/awards`, `/api/admin/global-settings`, `/api/faq`, `/api/home-feature-button`, `/api/admin/territories/management` and `/api/city/management` all invoke one or more schema initializers before their SELECTs. Their handler query logic is read-only after initialization, but they are not request-time read-only until their exact schema prerequisites have been completed during bootstrap. Keep `/api/health` out of no-egress baseline unless its Telegram transport is explicitly stubbed.
- `/api/map` GET and POST have different boundaries: GET has the legacy cleanup + upstream asset read documented in §7.4.1; POST is a GitHub publishing pipeline with credentials, upload and workflow dispatch.
- Catalogue administration can trigger cross-territory achievement evaluation. A single item edit is therefore not necessarily a narrowly scoped D1 write.

### 7.4.4 Handler-level audit: events, feedback, recruitment and Telegram workflows

This pass follows the exact router methods into event, feedback, approval, recruitment, reminder and webhook services from the current `main` snapshot.

| Route / entrypoint | Handler source (blob) | Observed persistence / outbound effects | QA disposition |
|---|---|---|---|
| `GET /api/events` (including `?manage=1`) | `features/events/service.js` `3e9af0387b07f58f54cad6fbf5d4aa77901ef091` | Ensures events schema, resolves current user, calls `purgeExpiredEvents` and physically deletes expired/inactive events plus reminders older than the retention cutoff before SELECT. `manage=1` additionally requires main inspector. | LOCAL WRITE semantics despite GET. Pre-bootstrap schema and seed only non-expired fixtures; baseline must not invoke production purge. Management query needs synthetic main-inspector actor. |
| `POST /api/events` | Same events service | Validates current Telegram account generation and territory relationship; reserves idempotency key; inserts event and request state; on newly created event broadcasts Telegram messages to opted-in subscribers. | ADAPTER / EXCLUDE until Telegram notification outbox exists. Synthetic event creation only with deterministic clock, initData/auth fixture, account-generation fixture, idempotency/replay and territory-role matrix. |
| `PATCH /api/events` | Same events service | Creator or main inspector can update event; date changes atomically recalculate all reminder schedules and reset delivery state. | Synthetic LOCAL WRITE only; assert creator/main-inspector boundary, cross-territory membership rules, reminder atomicity and replay behavior. |
| `DELETE /api/events` | Same events service | Physically deletes event reminders and event row; only creator or main inspector. | Synthetic LOCAL WRITE only; disposable D1 and explicit event/reminder deletion assertions. |
| `POST /api/events/reminder`, `DELETE /api/events/reminder` | `features/events/reminders-service.js` `9646f250c54a7fee683daff532b2edeb4dffe5d3` | Creates/updates or deletes a user's reminder row; validates event and time window; no immediate Telegram send in request handler. | Synthetic LOCAL WRITE only; deterministic clock, user fixture, account deletion lock and idempotent upsert/remove assertions. |
| `GET /api/comments?territoryId=...` | `features/territories/feedback-service.js` `8665413a7f96f1e38d073b86c042401f847b0fda` | Ensures world schema then reads comments/replies and author display snapshots. | LOCAL READ after explicit bootstrap; preserve nickname snapshots and relationship/privacy semantics. |
| `POST /api/ratings` | Same feedback service | Verified user rating or inspector rating upsert, 20-hour quota, score recalculation; notifies territory managers if score changes and evaluates achievements. | ADAPTER / EXCLUDE until manager notification and achievement dependencies are local. Synthetic write only with role, quota, score and outbox assertions. |
| `POST /api/comments` | Same feedback service | Verified-user comment insert with author nickname snapshot and one-comment quota per Telegram ID/territory; notifies managers and evaluates achievements. | ADAPTER / EXCLUDE until notification/outbox and achievement evaluation are captured. Preserve author snapshot and quota invariants. |
| `POST /api/comments/update`, `POST /api/comments/delete` | Same feedback service | Author-scoped comment update; delete removes replies and comment subject to account deletion lock. Editing is restricted when replies exist. | Synthetic LOCAL WRITE only; author/non-author, reply-present, deletion-lock and cascade assertions. |
| `POST /api/comments/reply` | Same feedback service | Founder/manager reply insert and direct Telegram message to comment author. | ADAPTER / EXCLUDE until Telegram outbox; synthetic actor/recipient and duplicate reply tests. |
| `PATCH /api/comments/reply`, `DELETE /api/comments/reply` | Same feedback service | Founder/manager reply update/delete with relationship checks. | Synthetic LOCAL WRITE only; role, target-comment relationship and account-lock assertions. |
| `POST /api/request-inspector-rating` | Same feedback service | Founder/manager-only request; resolves configured inspector chat and inspector accounts, then sends Telegram messages to all recipients. | ADAPTER / EXCLUDE; fake Telegram outbox must assert recipient set and payload semantics. |
| `POST /api/recruitment`, `POST /api/recruitment/contact` | `features/territories/recruitment-service.js` `2dd43f777d81ab87352cf30fbe15c237d8726657` | Ensures recruitment schema and writes recruitment description, enabled state and verified founder/manager contact; contact selection is relationship-scoped. | Synthetic LOCAL WRITE only; seed verified users and territory management relationships. No real username lookup or Telegram delivery in this service path. |
| Telegram approval message/callback workflow | `features/territories/approval-service.js` `c48e1c0008bd2e456146b03a7b9f8dd3e9cf15d6` | Creates approval sessions, validates multi-message input, changes territory approval/rejection state, initializes city marker and evaluates achievements on approval; sends Telegram messages, callback answers and markup edits. | ADAPTER / EXCLUDE. Fixture-only webhook/callback harness, deterministic session state, fake Telegram and achievement sink required. |
| Telegram webhook `POST /api/webhook` | `telegram/webhook.js` `564be6c7d2f0bb9518bf72ceaebb5a8a7b8dfd19` | Requires secret; callback and message paths may initialize world schema, create/update user rows, synchronize Telegram username across records, dispatch nickname/screenshot/resident/manager-vote/territory callbacks, notify pending invites, process bank/withdrawal commands and approval/visual-inventory workflows. Uses Telegram callback answers, sends and markup edits. | DENY BY DEFAULT on public QA router. If callback logic needs testing, call an internal fixture harness with synthetic updates, fake Telegram and no production secret/token; do not expose public webhook. |
| Scheduler entrypoint | `bot/src/scheduler.js` `bc24e949a39d77bb3395ac2160dca7d86a3699be` | Runs event reminder delivery, event purge, manager-change expiry, storage lifecycle cleanup and pending invite notification delivery; reminder and invite paths send Telegram messages. | DENY BY DEFAULT in QA composition. Do not export scheduled handler, bind cron, or run cleanup/retry loops in baseline. Unit-test each task with deterministic clock and fake transports separately. |

**Cross-cutting observations:**
- Event calendar GET is a maintenance operation because it purges old data before returning rows. This is separate from the explicit scheduler purge and must be prevented in baseline by using a QA-specific read composition or by proving no eligible rows and asserting zero DML; do not change production semantics for tests.
- Event creation broadcasts to all opted-in subscribers after a successful insert. A fake transport must preserve notification preference and account-deletion-lock filtering while recording attempted deliveries.
- Ratings and comments are not isolated writes: score changes, manager notices and achievement evaluation are downstream effects. Replies additionally notify the original author.
- The one-comment quota is per Telegram ID and territory across roles; tests must not weaken this rule or change UI to satisfy a fixture.
- Nickname snapshots are authored public context. QA fixtures must preserve `author_mc_nickname` and not replace historical authorship with current profile lookups.
- The approval workflow spans multiple Telegram updates and D1 session state; a single HTTP request mock cannot cover it.
- Scheduler tests must invoke individual injected task functions, never the production `scheduled` export or a Worker configured with the production cron.

**QA policy:** event/comment/rating/recruitment mutations are named synthetic scenarios only. Telegram-backed workflows remain ADAPTER / EXCLUDE until outbox and callback fixtures are complete. Public webhook and scheduler are DENY BY DEFAULT. No baseline route may trigger expiry, purge, retry, broadcast or cleanup work.
### 7.4.5 Deferred request work and execution-context lifecycle

The Worker passes the Cloudflare execution context (`ctx`) into the router. The current source snapshot contains three confirmed request paths that register work with `ctx.waitUntil`:

| Request path | Deferred task | D1 / network effects | QA disposition |
|---|---|---|---|
| `POST /api/me` → `features/users/profile-service.js` `c10e093b746a2b09ba8f23c37462a18d0af60cfa` | For verified profiles, starts orphan-owner repair and, when the refresh interval is due, a skin refresh. Both promises are registered with `ctx.waitUntil`. If no usable execution context is supplied, the handler awaits these tasks inline instead. | Owner repair may change approved territory ownership, manager/member relations and visual equipment; delayed unclaimed-owner binding can evaluate achievements. Skin refresh calls GeyserMC and Java/Mojang profile providers, then updates `users.xuid`, `skin_texture_id` and `skin_checked_at`. | ADAPTER / EXCLUDE from baseline. QA profile route must inject deterministic local skin resolution and suppress or capture owner repair. Test deferred tasks explicitly with synthetic D1 and fake providers; never rely on browser request interception. |
| `POST /api/screenshots` → `features/territories/screenshots-service.js` `315797f05d82e6ead239596a95a17440ffe342ff` | For direct non-government manager publication, after Telegram storage upload and D1/media-reference persistence, achievement evaluation is awaited; subscriber notification is then registered with `ctx.waitUntil`. Without a usable context, notification is awaited inline. | Deferred notifier initializes user-preference tables if needed, reads territory notification preferences and membership relations, then sends Telegram messages to eligible subscribers. | ADAPTER / EXCLUDE from baseline. Use a local screenshot/media adapter and fake notification outbox; assert recipients and that deferred work is fully drained before fixture teardown. |
| `POST /api/customization/purchase` → `features/customization/purchase-service.js` `76d4131ce4acb923a694a9cf5d3bb233d6c859cd` | After the D1 purchase batch has debited the personal balance or city treasury, granted inventory and written the spend journal, starts a notification promise and registers it with `ctx.waitUntil`. Without a usable context, it awaits the notification inline. The request then awaits city-marker initialization and achievement evaluation for the attributed territory. | The deferred task reads buyer profile data, sends a purchase notification to `BANKER_TELEGRAM_ID`, and, for treasury purchases, sends a manager-only territory notice through Telegram. | ADAPTER / EXCLUDE from baseline. Purchases must be disabled in passive visual capture. Explicit synthetic purchase tests require disposable D1, deterministic actor/balance/item fixtures, fake banker/manager notification adapters, a deferred-task drain barrier, and assertions for debit, inventory, spend journal and outbox independently. |

**Execution-context rules:**
- A task passed to `ctx.waitUntil` is not part of the HTTP response body, but it remains part of the request's Worker execution lifecycle. Returning a response does not make its D1 writes or network calls irrelevant to QA.
- The promise is created before it is passed to `waitUntil`; a QA composition must intercept the underlying dependency before task creation, not merely observe calls to `waitUntil` after the task has started.
- The harness must expose a deterministic task registry/drain barrier. Before asserting D1 snapshots, outbox contents or teardown, await every task registered during the scenario and fail if any task remains pending or rejects unexpectedly.
- Test both execution-context modes: a context with a `waitUntil` collector and a deliberately absent context. The absent-context branch can turn nominally deferred work into inline request work.
- Do not use a real Cloudflare execution context or production adapters in local baseline capture. The QA Worker must have its own explicit composition root and must not import/re-export the production Worker default object.
- The scheduled event is a separate lifecycle entrypoint, not a request `waitUntil` task. The current scheduler awaits its tasks sequentially (reminders, event purge, manager-change expiry, storage cleanup and pending-invite delivery); its `ctx` parameter is not used for deferred registration in the inspected source. QA must omit the scheduled export and cron, then test each task independently with a deterministic clock and fake transports.

### 7.4.6 Awaited side-effect chains versus detached work

An `await operation().catch(logError)` chain is failure-tolerant, but it is not detached: the handler still waits for the operation to settle before it returns. These calls remain observable side effects and must be captured in synthetic scenarios even though they are not `waitUntil` tasks.

| Service path | Awaited downstream effects observed in source | QA implication |
|---|---|---|
| `features/territories/membership-service.js` `aebf3960211b14e19a811f0494fda586631b9377` | Resident/manager add, promote, demote, remove, leave and invite acceptance can evaluate achievements; roster changes can hide recruitment contact and reconcile visual equipment; resident removal/leave can notify territory managers through Telegram. The service awaits these calls and logs caught failures. | Role/relationship mutations are synthetic-only. Capture Telegram notices and assert recruitment/equipment/achievement row changes; a logged error is not proof that no earlier mutation occurred. |
| `features/territories/manager-change-service.js` `845cf6dd4e92e5b313ccfef94dfe58ad562b70a1` | Manager-role changes await achievement evaluation after the ownership/manager update. | Test as a synthetic multi-step state transition; assert final ownership, manager roster and achievement state. |
| `features/territories/creation-service.js` `963b2ea79e5a342ca899695d11b65e09bfc8b49e` | Main-inspector city creation awaits achievement evaluation; failure paths attempt awaited deletion of pending territory rows. | Keep creation out of baseline. Synthetic tests must assert both successful side effects and cleanup after partial failure. |
| `features/territories/feedback-service.js` `8665413a7f96f1e38d073b86c042401f847b0fda` | Rating and comment writes await achievement evaluation after persistence; manager notices are part of the feedback write path. | Synthetic-only; assert rating/comment/quota/nickname snapshots and all notification/achievement effects. |
| `features/treasury/service.js` `5d175a0a1a0707f5d11ffdeefc607a3f755032c7` | Deposits, donations and withdrawals await territory-manager notifications after financial mutations. | Exclude financial routes from baseline; synthetic tests require disposable balances/ledger and fake Telegram outbox. |
| `features/users/identity-transfer-service.js` `82d7effd0a8999639f351e2e07210277df609231` | Telegram-ID rekey awaits visual-equipment reconciliation for affected territories. | Identity transfer is never a baseline scenario; synthetic tests must verify equipment references after rekey without touching real identities. |
| `features/customization/admin-service.js` `e3de947754e06d051233da895937ed0c6c7fa7df` and `features/customization/telegram-inventory.js` `4b18b14f49b0d880b01e9b57f36fea927a43fcd2` | Item changes/removals await category cleanup, government visual synchronization and/or territory equipment reconciliation; inspector visual grants/removals await marker and achievement maintenance. | Administrative catalogue/inventory writes are synthetic-only and must assert category ordering, equipment references, marker state and achievements. |
| `features/world-map/publish-service.js` `879171be4e63c7ea8877a63073ed46de479823d7` | GitHub upload and asset-pipe promises are awaited together with `Promise.all`; old-asset cleanup is awaited with `Promise.allSettled`. | This is not detached request work, but it is real GitHub egress and publishing mutation. Disable publishing in QA; do not mistake `allSettled` for fire-and-forget. |

**Audit boundary:** the async-pattern sweep inspected the router, Worker, scheduler and selected nested service sources. It found the three request-context handoffs listed in §7.4.5; the additional `.catch`, `Promise.all` and `Promise.allSettled` sites listed above are awaited chains, not detached tasks. This is still a bounded source review, not a proof that every asynchronous call in all 71 `bot/src` JavaScript files is harmless. Complete the remaining repository-wide search and dynamic call-path review before Gate 3.

The three `waitUntil` call sites above are confirmed in the inspected source paths; this subsection is not a claim that the repository-wide async/deferred-work inventory is complete. Continue searching for queues, callbacks, unawaited promises and indirect task creation before Gate 3.

### 7.4.7 Repository-wide async-pattern sweep of Worker source

**Snapshot:** all 71 tracked JavaScript/TypeScript source files under `bot/src` on `main` were enumerated from the recursive Git tree and fetched by their exact blob SHAs on 30 December 2026. A source-pattern pass covered `waitUntil`, timer APIs (`setTimeout`, `setInterval`), `queueMicrotask`, `requestAnimationFrame`, Promise chaining (`.then`, `.catch`, `.finally`), Promise combinators (`all`, `allSettled`, `race`, `any`), `new Promise`, and obvious `void` async-call forms. Relevant matches were then checked against the service call paths described above.

**Results for this exact 71-file snapshot:**
- Three direct request-context handoffs were found, all in the already documented routes: `POST /api/me`, `POST /api/screenshots` and `POST /api/customization/purchase`. No additional `ctx.waitUntil` call was found in the other `bot/src` files.
- No `setTimeout`, `setInterval`, `queueMicrotask` or `requestAnimationFrame` use was found in `bot/src`.
- No direct `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon` use was found in `bot/src`.
- Promise-chain and combinator matches include initializer-promise caches, awaited `.catch()` maintenance/notification paths, awaited `Promise.all` reads/writes, and the GitHub publishing `Promise.all` / `Promise.allSettled` operations. The inspected matches are not additional detached-task registrations.
- The production Worker exposes both `fetch` and `scheduled`. `bot/wrangler.toml` declares cron `* * * * *`; `scheduler.js` awaits its five task groups sequentially: event reminders, expired-event purge, manager-change expiry, storage lifecycle cleanup and pending-invite notification delivery. This is a separate scheduled lifecycle, not request-scoped deferred work.

**Interpretation and limits:** this is a repository-wide *pattern sweep within the 71 `bot/src` source files*, not a proof of semantic completeness. Static patterns can miss aliased APIs, dynamically constructed calls, callback-driven work, library internals, generated code and source outside `bot/src`. The awaited Promise matches were reviewed for the relevant service paths, but this does not certify every possible indirect call path. The Worker composition and scheduler entrypoints were inspected directly. Re-run the sweep against the exact implementation commit before QA runtime work and retain runtime egress/task-drain tests as mandatory evidence.

**QA consequence:** the known deferred-task registry currently needs three request producers, while the scheduled lifecycle must be excluded from the QA Worker export and cron configuration. Do not equate this bounded scan with permission to enable any production handler; the route allowlist, awaited side-effect capture, Worker egress denial and deterministic task drain remain required.

### 7.5 Remaining trace work

The sweep confirms that Telegram is not the only outbound boundary. Before implementation, finish a repository-wide search across all production source, styles, HTML, configuration and build assets for:
- `fetch`, XMLHttpRequest, WebSocket, EventSource, sendBeacon, dynamically assigned media/font URLs and service-worker requests;
- URL literals, remote image/font hosts, GitHub release/upload APIs, Minecraft profile/skin providers and map asset origins;
- indirect call paths from Worker composition, scheduler, webhook and all service factories;
- redirect destinations and any adapter fallback behavior.

Classify every match as (a) browser-to-local-Worker API, (b) browser static/media/font request, (c) Worker outbound request, or (d) inert/documentation/test-only reference. For each active request, record owner, method, data sensitivity, side effects, local replacement/exclusion, and negative test. Do not treat a string search alone as proof that a path is reachable or harmless.

Until this trace and the egress proof are complete, the inventory remains **partial** and no QA runtime route may be enabled.

## 8. Outbox and deterministic delivery

Outbox is append-only for one test run, uses monotonic sequence IDs and a deterministic clock, records accepted/rejected/failed status, synthetic recipient references and fixture attachment IDs, and supports assertions that no unexpected messages were emitted.

Default visual capture records deliveries in the fake sink only. It must never claim a Telegram message was sent. Test failure injection is controlled by the runner, not by browser request data.

Do not add unauthenticated production endpoints such as /__test or /debug/outbox. Inspection belongs in the isolated runner/control process.

## 9. External egress enforcement

Adapter isolation is not the final security control. Before enabling QA routes, deny Worker egress to api.telegram.org, Telegram file hosts, GitHub/GitHub Releases and all other public origins by default. Allow only local frontend, Worker, D1 runtime and local media origins required by the topology.

Browser network interception cannot constrain server-side fetches. Worker-side egress must be independently restricted. If the selected runtime cannot prove this, do not run the routes; use a stronger process/container/network boundary or exclude those flows.

Capture runner records request origins and fails on unexpected hosts. No public media fallback.

## 10. Production safety

Local adapters are selected by dedicated QA Worker composition at build/startup, never by request data.

Forbidden selectors: test headers, query flags, JSON adapter/role fields, localStorage toggles or client-supplied Telegram IDs/roles.

Production Worker must not have a reachable client-controlled path to switch real adapters for local fakes. QA controls are not routed through the public API and are not included in production runtime.

## 11. Required tests

### Unit
- local adapters never call global fetch;
- unknown Bot API method rejects;
- JSON/multipart calls produce correct outbox records;
- deterministic response shape matches service expectations;
- fixture lookup cannot escape media root;
- missing fixture and invalid media fail deterministically;
- byte limits/content types are enforced;
- failure injection never falls back to production.

### Composition
- production binds current real adapters;
- QA binds local adapters only;
- QA composition does not import production Telegram transport;
- missing QA dependency fails startup;
- QA Worker exports fetch only;
- production scheduled behavior remains unchanged;
- request headers/query/body cannot switch adapters;
- webhook route is unavailable in QA;
- all service factories receive correct dependencies.

### Integration and negative
- event creation/reminders write outbox records only;
- territory review/reply/rating notifications use local sink only;
- screenshot/award media reads use local fixture bytes only;
- sticker preview does not call Telegram getFile;
- callback-answer scenario uses local harness only;
- unexpected external fetch fails the test;
- no real token or webhook secret exists in QA env;
- public egress is denied;
- no production secrets/endpoints appear in fixtures.

## 12. Implementation sequence (after separate approval)

### QA-3A — Dependency inventory and composition seam
Complete repository-wide network call inventory, trace direct fetch/media paths, extract explicit composition and test production adapter binding before adding QA entrypoint.

### QA-3B — Local Telegram transport and outbox
Implement JSON, multipart and file fake operations, deterministic responses/failures and outbox assertions. No global fetch in the local adapter.

### QA-3C — Notification sink
Retain recipient, permission, preference and deletion-lock logic; record semantic deliveries locally; add route-level tests.

### QA-3D — Local media fixtures
Add manifest and local media root, required formats, path/size constraints and proof that Telegram/GitHub retrieval is absent.

### QA-3E — Webhook and egress isolation
Exclude public webhook route, add fixture-only harness where needed, enforce worker-side default-deny egress and fail unexpected requests.

Keep stages in small PRs. Do not combine the entire adapter extraction into a broad production refactor.

## 13. Acceptance matrix

| ID | Check | Expected |
|---|---|---|
| T-01 | QA composition | local adapters only |
| T-02 | production composition | current adapters unchanged |
| T-03 | missing QA adapter | startup failure |
| T-04 | local JSON/multipart call | outbox record only |
| T-05 | local file lookup | local fixture bytes only |
| T-06 | unknown Bot API method | fail closed |
| N-01 | notification workflow | local outbox only |
| N-02 | preferences/permissions | existing business logic preserved |
| N-03 | notification failure | deterministic; no fallback |
| M-01 | image/sticker fixture | local-only bytes |
| M-02 | missing/invalid fixture | deterministic error |
| M-03 | path traversal | reject |
| H-01 | QA webhook | unavailable publicly |
| H-02 | fixture harness | local-only, not in public router |
| E-01 | Telegram public hosts | blocked |
| E-02 | GitHub/external media | blocked unless separately approved |
| E-03 | unexpected external fetch | hard test failure |
| P-01 | production client test flag | cannot select fake |
| P-02 | production adapters | no behavior change |

### 7.6 Runtime network origin and dynamic URL sink inventory

This is a targeted source-level pass over the current runtime frontend, Worker composition and relevant service modules. It is not a claim that every repository file, build artifact, transitive dependency or production browser session has been exhaustively instrumented.

#### Browser-initiated requests and URL sinks

| Origin / sink | Source and behavior | QA boundary |
|---|---|---|
| `https://telegram.org/js/telegram-web-app.js` | `index.html` loads the Telegram WebApp bootstrap script before the app. | Replace with a local deterministic Telegram WebApp shim in QA HTML. Do not fetch Telegram from the browser. |
| `https://fonts.googleapis.com` and font files from `https://fonts.gstatic.com` | `FontsAndTheme` in `src/App.jsx` preconnects and loads Manrope/Inter stylesheet. | Vendor exact font assets locally or use an explicit local fallback. No external font request in baseline. |
| `API_BASE=https://voxygen.counterboard.workers.dev` | Frontend API requests, including screenshots, event covers, map fallback, user/profile, catalogue and `/api/telegram-sticker`. | QA must point to a local Worker origin only; production API origin must be impossible to select. |
| `MAP_ASSETS_BASE=https://voxygen-map-assets.counterboard.workers.dev` | Manifest fetch, map preview and Deep Zoom tiles. | Serve deterministic manifest, preview and tiles locally. Browser allowlist must be exact-origin, not suffix/wildcard. |
| Manifest `source.previewUrl` / `manifest.previewUrl` | `useWorldMap.js` and `MapUploadPanel.jsx` accept an absolute HTTP(S) URL directly; otherwise resolve relative to `MAP_ASSETS_BASE`. | Treat manifest as untrusted input. Validate protocol, exact origin and path before image preload. Current code has no explicit origin allowlist. |
| Manifest `source.tileUrlTemplate` | `VoxMap.jsx` interpolates level/x/y and accepts absolute HTTP(S) tile URLs; otherwise resolves relative to asset base. | Validate template origin and path; no external absolute tile URL in QA. |
| Territory `marker_url` | `VoxMap.jsx` passes API-provided marker URL directly to `img.src`. | Fixture validator must require local fixture/data URL or an approved local asset origin; reject arbitrary external URLs. |
| Profile `skin_url` | `POST /api/me` returns a URL generated as `https://mc-heads.net/avatar/{textureId}/128.png`; `App.jsx` loads it as an image. | Use local avatar fixtures or a local image adapter. Do not permit mc-heads.net in baseline. |
| Event `page_url` | Event rule accepts any HTTP(S) URL; `Events.jsx` opens it only after explicit user action via Telegram `openLink` or `window.open`. | External navigation is not a baseline asset dependency. Stub/disable navigation in automated capture; test URL validation separately. |
| Telegram username link | `App.jsx` constructs a `t.me` link and opens it after a user click. | Treat as explicit navigation, not a required baseline network origin. |

Images from `image_data` and browser-local file previews use data URLs / FileReader / object URLs; they do not require a remote host. Screenshot and sticker display are API-origin requests, but the Worker may perform Telegram requests behind those routes.

#### Worker-side outbound requests

| Provider / host family | Source and trigger | QA boundary |
|---|---|---|
| `api.telegram.org` Bot API and file endpoint | `bot/src/telegram/api.js`: JSON API, multipart upload, `getFile` and file download. Screenshot, sticker, notification, webhook, membership, approvals, treasury and scheduler services call these transports. | Fake transport/outbox; deny real host at Worker fetch boundary. Never supply BOT_TOKEN. |
| `api.geysermc.org` | Bedrock/Xbox XUID and skin lookup in `skin-service.js`. | Deterministic local skin adapter; no egress. |
| `api.minecraftservices.com`, `api.mojang.com`, `sessionserver.mojang.com` | Java profile/name and session texture lookup. | Deterministic local skin adapter; no egress. |
| `playerdb.co`, `api.ashcon.app`, `mcprofiles.me` | Independent fallback providers for Java skin lookup. | Deterministic local skin adapter; no egress. |
| `api.github.com`, GitHub release upload host and release asset redirect destinations | Map publishing performs release lookup, upload, workflow dispatch and old asset deletion. Legacy map reader fetches the D1-stored URL with `redirect: "follow"`. | Map publishing is DENY BY DEFAULT. Map read must use a local asset fixture. Validate stored URL against exact approved GitHub asset host/path and validate every redirect; do not allow arbitrary D1 URL fetch. |
| Telegram file bytes behind `/api/telegram-sticker` and screenshot media reads | Worker resolves Telegram file IDs with `getFile` then downloads the returned file path. | Local sticker/screenshot fixture bytes; fail closed on missing fixture. |

#### Composition and isolation finding

- `bot/src/telegram/api.js` uses global `fetch` directly for all Telegram transports.
- `bot/src/features/users/skin-service.js` uses global `fetch` directly for multiple providers.
- `bot/src/features/world-map/publish-service.js` uses global `fetch` directly for GitHub API, upload, workflow dispatch and cleanup.
- `createWorldMapReadService` accepts `fetchImpl = fetch`, but production Worker construction uses the default unless an explicit override is supplied. This is not a complete Worker-wide egress boundary.
- The production Worker `fetch` handler routes requests but does not wrap/replace global fetch. Browser interception cannot contain Worker-side calls.

Therefore QA needs two independent controls: (1) exact-origin browser request/navigation interception plus local Telegram shim and local assets, and (2) Worker-level default-deny egress at the actual outbound fetch composition boundary. Missing adapters must fail closed; never fall back to production services.

### 7.7 Existing automated tests: coverage and isolation gaps

A targeted review of the current test suite confirms useful unit-level transport and provider behavior tests, but these tests do not establish a safe local QA network boundary.

| Test | What it currently proves | What it does not prove |
|---|---|---|
| `tests/telegram-api.test.js` | Telegram JSON, multipart and file helpers preserve request shape, require a token, use abort timeouts and reject unsafe file paths. | It stubs global `fetch` and asserts real Telegram host URLs; it does not prove Worker-wide egress denial or local outbox isolation. |
| `tests/user-skin-service.test.js` | Provider fallback order, response validation, cached skin behavior and persistence. | It replaces global `fetch` in individual tests; it does not prove that unapproved hosts are blocked at the Worker boundary. |
| `tests/world-map-read-service.test.js` | Map cache, response headers, GET/HEAD behavior and URL refresh. | It explicitly asserts `redirect: "follow"` and accepts `https://assets.test/...` values from D1. This is a production behavior contract, not a QA-safe origin policy. |
| `tests/frontend-static-assets.test.js` | Existing CSS and font-loading source contract. | It explicitly requires Google Fonts URLs; no test currently asserts a local font fixture or browser egress denylist. |
| `tests/app-shell-assets.test.js` | CSS entry order, bundled gem icon and static shell assets. | No CSP or external-origin boundary assertion. |
| `tests/world-map-ui.test.js`, `tests/world-map-loader.test.js` | Existing map UI/loader contracts. | They do not prove exact-origin validation for manifest preview/tile URLs or marker image URLs. |
| `tests/screenshot-media-service.test.js` | Screenshot media service behavior. | Does not by itself prove Worker-wide Telegram denial or local-only browser delivery. |

The tests use isolated fetch stubs to verify feature behavior. They must not be interpreted as runtime egress controls. Several tests intentionally preserve current production behavior that QA must safely replace behind explicit local adapters; do not rewrite these production behavior tests merely to make the future QA harness pass.

The root `package.json` has no browser automation, request interception, CSP validation or network mocking dependency. The current CI workflow runs Node tests and frontend build; it does not provide browser-level network containment evidence. QA-6 remains a future contract, not an installed runner.

Implementation consequence: add separate QA-boundary tests that fail on every unapproved browser and Worker destination, test redirect rejection, validate dynamic URL sinks, and assert no production origin is present in the local QA bundle/runtime. Preserve current production unit tests and API semantics.

### 7.8 Frontend media sinks: remote, API-backed and local data

A complete media policy must distinguish remote URL sinks from data already held by the app. A targeted pass across all 29 tracked frontend JS/JSX/CSS files found the following classes:

| Media class | Current source | Network meaning | QA treatment |
|---|---|---|---|
| Map preview and Deep Zoom tiles | Manifest fields consumed by `useWorldMap.js` and `VoxMap.jsx` | Can be arbitrary absolute HTTP(S) URLs under current source logic. | Validate exact local origin and allowed path; reject unknown origins before preload/tile requests. |
| Territory marker image | API-provided `marker_url`, assigned to `img.src` | Dynamic remote image sink. | Fixture registry only; reject arbitrary external URL. |
| Profile avatar | API-provided `skin_url`, assigned to `img.src` | Current production URL points to mc-heads.net. | Local avatar fixture; no mc-heads egress. |
| Award sticker / animation | `/api/telegram-sticker` and preview query on `API_BASE`; rendered as `img` or `video`. | Browser contacts API Worker; Worker may call Telegram getFile and file download. | Local sticker bytes and local adapter response; no Telegram fallback. |
| Territory screenshots | `API_BASE` screenshot endpoints. | Browser contacts API Worker; Worker may fetch Telegram media on cache miss. | Local screenshot fixtures; cache miss must fail closed. |
| Customization catalogue images | `image_data` returned by API or locally selected file preview. | Current UI uses image data strings; local selection uses `FileReader` data URL. | Seed data URLs in fixtures; do not convert into external URL requests. |
| Local selected image | `src/shared/image-utils.js` uses `FileReader` and sets a temporary `Image.src` to the resulting data URL. | Browser-local data; no remote host. | Keep data URL path local; validate size/type separately in fixture tests. |
| Bundled gem icon | Imported PNG asset. | Build-served local static asset. | Keep bundled/local. |
| Event `page_url` and Telegram username links | Explicit user-initiated `openLink` / `window.open`. | Navigation only, not an automatic image/font/API request. | Inert during baseline; validate separately as navigation behavior. |

The frontend source scan found a direct XMLHttpRequest and URL.createObjectURL use in src/features/world-map/MapUploadPanel.jsx; the request is a POST to API_BASE + /api/map and carries the selected map file with upload-progress callbacks, a 10-minute timeout and explicit error/abort handling. The same component polls the map-assets manifest every five seconds for up to 25 minutes after upload and persists the pending map version in localStorage so the check can resume on a later app open. The component uses generation invalidation on cleanup, but this does not cancel an already in-flight fetch. No direct WebSocket, EventSource, sendBeacon or navigator.serviceWorker use was found in the checked frontend source. This is source-level evidence, not runtime proof or a transitive-dependency audit.

QA consequence: browser containment must intercept XMLHttpRequest as well as fetch. The map upload flow must use a synthetic upload adapter and local manifest/preview fixtures; baseline capture must not start a real map publication or allow polling against MAP_ASSETS_BASE production. Preserve upload progress, timeout, abort and resume behavior in dedicated QA tests.

### 7.9 Handler audit: administrative user-list GET is stateful

**Route:** `GET /api/admin/users` in `bot/src/http/router.js` dispatches to `listManagedUsers(request, env)`. The route requires main-inspector authorization, but it is not read-only.

The handler performs these operations before returning the list:

1. Selects verified users and calls `repairOrphanedTerritoryOwnersForUser` for each one.
2. For an orphaned approved territory, repair is allowed only when the nickname resolves to exactly one verified user matching the current actor. The guarded batch can replace the stale owner ID, remove duplicate manager/member rows for the resulting owner, and then call `reconcileTerritoryVisualEquipment`. That reconciliation checks whether the current city marker remains usable and updates `city_customization.marker_item_id` only when a replacement/removal is needed.
3. A separate delayed-claim branch handles approved territories with `owner_telegram_id IS NULL`. When the owner input uniquely resolves to the current verified user, it binds that owner, removes conflicting manager/member rows and calls `evaluateAchievementsForTerritory`. This is the branch that can add `city_items` / `achievement_awards`, initialize a marker and send an achievement notification to the territory owner through the injected Telegram notification service. Ordinary orphan-owner repair does not itself call achievement evaluation.
4. `syncUserDirectory` ensures world/directory tables, inserts missing auto-linked directory rows, and updates existing directory metadata/visibility/timestamps. For manually linked entries it deliberately does not overwrite the stored Minecraft nickname from the user row.
5. `purgeLegacyRemovedUsers` scans only `users.status='removed'`, creates a temporary `account_deletion_locks` row and calls `removeManagedUserRelations` before deleting the legacy user, directory row and lock. The cleanup path detaches event creators and authored comment/reply/screenshot rows by setting their Telegram author IDs to the non-account sentinel `0`; it leaves those content rows and nickname snapshot columns in place. It does not call screenshot-media cleanup or delete the tracked Telegram screenshot-media message references. It then removes pre-registration, membership, manager, invite, preference, reminder, request, inventory, currency, financial-operation, bank, gem-spend, discount-operation and inspector records; transfers an owned territory to an eligible manager or leaves it explicitly unowned; detaches shared-record attribution; deletes `ratings` and `inspector_ratings`; and reconciles affected city markers. It deletes the legacy `users` and `user_directory` rows rather than retaining a separate identity record. These are legacy-account cleanup effects, not effects of ordinary list rendering.

The Telegram notification is conditional: it is reachable when delayed unclaimed-owner binding newly awards an achievement. The legacy purge and ordinary directory synchronization do not themselves send Telegram messages. Therefore opening the managed-user list can cause ownership/relationship repair, marker reconciliation, conditional achievement writes/notification, directory synchronization and legacy account cleanup. The route is an **ADMIN READ WITH REPAIR / WRITE / CONDITIONAL TELEGRAM SIDE EFFECTS**, not a safe baseline read.

QA disposition:
- Do not use the production handler for baseline capture.
- Seed already-consistent synthetic user, directory and ownership fixtures before capture.
- For explicit repair tests, use a dedicated synthetic-only route/service harness with fake notification outbox, fake clock and D1 write assertions.
- Keep `purgeLegacyRemovedUsers` out of baseline execution; test it as a separate destructive cleanup scenario with synthetic rows.
- Browser request interception alone is insufficient because the Telegram notification originates from Worker code.
- The current `tests/user-management-service.test.js` covers managed-user add/delete guards but does not test `listManagedUsers` or assert that the GET route has side effects. `tests/orphaned-owner-repair.test.js` tests SQL builder predicates, not the complete list-handler side-effect chain.

This finding does not propose changing production GET semantics. It records the current contract so the local QA harness can avoid invoking it during baseline capture.

## 7.4.7 Repository-wide bot/src asynchronous-pattern scan

A source-pattern scan was run against the complete, non-truncated main Git tree for all **71 tracked JavaScript/TypeScript files under bot/src**. The scan covered waitUntil, timer APIs, queueMicrotask, promise chains (then/catch/finally), Promise.all/allSettled/race/any, Promise constructors, AbortSignal.timeout, scheduled handlers, event listeners and loop constructs.

Confirmed results:
- The only request handlers receiving the router execution context are POST /api/me, POST /api/screenshots and POST /api/customization/purchase; these are the three previously documented request-scoped ctx.waitUntil paths.
- The production Worker exposes a separate scheduled entrypoint. Its scheduler sequentially awaits reminder delivery, event cleanup, manager-change expiry, storage lifecycle cleanup and pending-invite work. QA must not export or invoke this scheduled entrypoint and must not attach a cron.
- No additional setTimeout, setInterval, queueMicrotask or new Promise occurrences were found in the 71-file scan.
- Promise chains found in initialization caches and service handlers are retained/returned or explicitly awaited in the inspected paths; catch is frequently used for failure-tolerant awaited follow-up work. It must not be interpreted as detached execution or proof that earlier side effects did not occur.
- Bounded loops include stream-reader consumption in sticker delivery and repeat-until-stable achievement evaluation; they are request-scoped algorithmic loops, not independently scheduled jobs.
- world-map/read-service.js caches and awaits legacy map-storage cleanup; that cleanup performs D1 deletion before map reads. It is an additional stateful GET path, not background work.

Scope and limitations:
- This is a source-pattern scan of the 71 tracked bot/src files at the inspected main tree, not a proof of every possible indirect asynchronous call, runtime callback, platform lifecycle, dependency behavior or dynamically imported code.
- It does not replace route-to-handler call-graph review, Worker egress instrumentation, fake transport tests or runtime task-drain verification.
- No new detached request task was identified by this scan; the three waitUntil routes remain the complete confirmed set for router-forwarded request context in the inspected router snapshot.

## 7.4.8 Timeout, retry and bounded-loop classification

The extended 71-file scan and targeted source reads distinguish cancellation deadlines, persisted retry scheduling and bounded parsing loops from detached background work.

- **Fetch deadlines:** `bot/src/telegram/api.js` applies `AbortSignal.timeout` to JSON Bot API calls, multipart uploads and Telegram file downloads. `bot/src/features/users/skin-service.js` creates an optional timeout signal for the Geyser lookup path. `bot/src/features/world-map/publish-service.js` applies timeout signals to GitHub release lookup, asset upload and asset deletion. These signals bound individual fetch operations; they do not prove that the entire handler/workflow is bounded or that a timed-out operation had no earlier remote effect.
- **No new cancellation controller or promise constructor:** no `new AbortController()` or `new Promise()` occurrence was found in the 71 tracked `bot/src` files. The timeout calls use the platform `AbortSignal.timeout` API.
- **Persisted reminder retry:** `deliverEventReminders` recovers stale `sending` claims after a five-minute lease, increments attempts and persists exponential `next_attempt_at` delays capped at 30 minutes; after eight attempts it marks the reminder failed. This is database-backed scheduled retry, not an in-process timer. It must be tested through the scheduler task with a deterministic clock and fake Telegram transport.
- **Bounded loops:** TGS decompression consumes the response stream incrementally and cancels once decompressed bytes exceed 1 MiB; achievement evaluation repeats while newly granted visuals may unlock further achievements, bounded by `items.length + 1` passes; JPEG dimension parsing advances through the finite byte buffer. These loops are request-scoped algorithms, not detached jobs.
- **No event-listener or queue mechanism:** the scan found no `addEventListener`, `removeEventListener`, `queueMicrotask` or application queue API in the tracked `bot/src` files. Retry-related text in other files includes idempotent request/operation semantics and comments, not a general in-process retry worker.

QA requirements:
- Keep fetch signals intact in fake adapters and assert timeout/abort behavior without permitting real network access.
- Do not use wall-clock sleeps to test reminder retry. Advance the injected/synthetic timestamp and assert persisted `next_attempt_at`, attempts, terminal failure and fake-outbox behavior.
- Treat a timeout as an operation boundary, not a rollback guarantee. Assert D1 state and captured external-effect intents independently.
- Keep the scheduled entrypoint out of the QA Worker; invoke reminder delivery only through an explicitly isolated synthetic scheduler test.

### 7.4.9 Existing test coverage for asynchronous boundaries

The current tests provide useful but uneven evidence:
- tests/territory-screenshots-service.test.js collects the screenshot notification promise through a fake waitUntil callback and explicitly awaits the captured task.
- tests/customization-purchase-service.test.js does the same for purchase notification delivery and verifies the purchase response can return before the deferred task is drained.
- tests/user-profile-service.test.js checks the two profile waitUntil source expressions using source-text assertions; it does not execute the profile handler with a task collector and does not prove the no-context inline-await branch.
- tests/api-router.test.js exercises route dispatch but does not assert that the original execution context is forwarded to exactly the three intended handlers.
- tests/scheduler.test.js verifies sequential task order and first-error propagation for the scheduled handler.
- tests/world-map-upload-ui.test.js checks source tokens for the XHR upload and persisted publication workflow; it does not execute an XMLHttpRequest mock, fake clock, upload progress, timeout/abort, polling deadline or resume flow.
- tests/user-settings-loading-ui.test.js asserts 15-second polling, 60-second profile refresh and timer cleanup through source-text checks; it does not provide browser-level deterministic-clock evidence.

Required future tests (separate QA-only scope):
1. Router integration tests must prove context forwarding for /api/me, /api/screenshots and /api/customization/purchase, and prove no accidental context propagation to unrelated handlers.
2. Execute both waitUntil-collector and no-context inline-await branches for all three routes; drain captured tasks before D1/outbox assertions and teardown.
3. Exercise map XHR and publication polling with a fake XMLHttpRequest, fake clock, local manifest and local preview; verify progress, timeout, abort, retry/resume and cleanup.
4. Use browser-level tests for timer cleanup and polling behavior; source-text assertions remain supplementary.

These are coverage gaps, not permission to change production behavior or rewrite existing tests to fit a proposed QA runtime.

### 7.10 Worker outbound transport and composition wiring audit

A focused source trace of the production Worker composition and the four outbound service families found these concrete wiring properties:

| Boundary | Production implementation | Composition/test implication |
|---|---|---|
| Telegram Bot API JSON, multipart and file download | `bot/src/telegram/api.js` calls global `fetch` directly in `telegram`, `telegramMultipart` and `telegramFile`. | Production Worker imports and binds these functions at module scope. Service factories receive function dependencies, so a separate QA composition can bind local semantic fakes, but it must not import/re-export the production Worker. |
| Minecraft skin/profile providers | `bot/src/features/users/skin-service.js` calls global `fetch` directly across GeyserMC, PlayerDB, Ashcon, MCProfiles, Minecraft Services, Mojang and Session Server lookup paths. | Production Worker passes `syncGeyserSkinForUser` into profile-related service factories. QA composition should supply a local deterministic skin adapter and avoid importing the production skin service. |
| GitHub map publication | `bot/src/features/world-map/publish-service.js` calls global `fetch` directly for release lookup, asset upload, workflow dispatch and old-asset deletion. Its factory currently accepts no fetch/transport dependency. | `POST /api/map` must be excluded from QA router and replaced by a synthetic local upload/publication adapter. If future QA needs to exercise the production publisher's orchestration, add a separately reviewed explicit transport seam; do not rely on browser interception or a thin Worker wrapper. |
| Published map read proxy | `createWorldMapReadService` accepts `fetchImpl = fetch` and follows redirects from the URL stored in D1. Production Worker constructs it without passing `fetchImpl`, so production uses global `fetch`. | The factory has an injection seam for isolated unit tests, but production composition does not bind an explicit transport. QA baseline should use a local fixture reader, not this production route. If the factory is reused in a dedicated QA scenario, inject a local-only fetch and independently account for its legacy-key cleanup D1 write. |

The focused source trace confirms that replacing only the three Telegram functions is not enough to contain every Worker egress path. Production global-fetch callers and their composition must be handled individually. A wrapper around the exported production Worker's `fetch` handler cannot replace module-scope imports or free-function global fetch calls.

Existing test evidence:
- `tests/telegram-api.test.js`, `tests/user-skin-service.test.js` and `tests/world-map-publish-service.test.js` temporarily replace `globalThis.fetch` to assert request contracts and restore it after each test.
- `tests/world-map-read-service.test.js` passes a custom `fetchImpl` into the service factory and explicitly asserts `redirect: "follow"`; this proves the unit seam and current production behavior, not a QA allowlist or redirect boundary.
- These tests are not Worker-wide egress enforcement. A fake global fetch in a unit test does not prove that the local runtime/container blocks every network path.

Required QA composition rules:
1. Bind Telegram semantic fakes directly into service factories; never import the production Worker entrypoint.
2. Supply a deterministic local skin adapter to the relevant service factories; do not load provider lookup code in the QA composition.
3. Deny or replace `POST /api/map`; do not import the production publisher into the baseline QA router.
4. Serve map manifest, preview and tiles through local fixture handlers. Do not fetch a D1-stored public URL or follow redirects in the baseline runtime.
5. Keep an independent process/container egress deny boundary even when adapters are injected; fail on every attempted public request.

## 14. Current status

- external-call inventory: **targeted runtime source sweep completed** across frontend source, HTML/CSS, all 71 tracked bot/src JavaScript/TypeScript files for asynchronous patterns, and the principal Worker/service modules; fixed origins, provider families, dynamic URL sinks and the async lifecycle findings are recorded in §7.6 and §7.4.7. A repository-wide audit of all 453 tracked files, generated bundles, transitive dependencies and live browser/Worker traces remains outstanding;
- shared Worker composition seam: **not implemented**;
- local Telegram transport: **not implemented**;
- local outbox: **not implemented**;
- notification sink: **not implemented**;
- local media fixture adapter: **not implemented**;
- webhook exclusion: **not implemented**;
- worker-side default-deny egress: **not proven**;
- QA-3 tests: **not implemented**;
- E3/E4/E5: **pending**.

**Conclusion:** QA-3 is documented only. The production Worker still uses the real Telegram transport. No local adapter or safe QA backend should be assumed available. No source, configuration, dependency, secret or production data was changed in this audit.

## QA-5 dependency

The local media fixture registry and network-isolation boundary are specified in [QA_05_LOCAL_MAP_MEDIA_AND_NETWORK_ISOLATION_CONTRACT.md](./QA_05_LOCAL_MAP_MEDIA_AND_NETWORK_ISOLATION_CONTRACT.md). QA-3's local Telegram adapter must be paired with QA-5's local screenshot/sticker bytes; it must never proxy to Telegram. No adapter is implemented yet.

### 7.11 Frontend request-to-router and media-sink cross-check

A source-level cross-check was performed against the complete current src/ JavaScript/JSX file set returned by the repository's recursive Git tree on 30 December 2026: 27 tracked files. The review searched direct fetch, XMLHttpRequest, navigation and URL-bearing DOM sinks, then compared the observed API method/path combinations with the 85-branch router inventory in §7.3.

**API consumer coverage observed:**

- Core app/profile/settings: /api/territories (summary/detail), /api/me, /api/profile/claim, /api/user-settings, /api/faq, /api/home-feature-button.
- Territory feedback/media: /api/ratings, /api/comments (GET/POST), /api/comments/update, /api/comments/delete, /api/comments/reply (POST/PATCH/DELETE), /api/screenshots (GET/POST) and /api/screenshots/:id (GET).
- Events: /api/events (GET/POST/PATCH/DELETE) and /api/events/reminder (POST/DELETE).
- Inspector/admin: /api/inspectors/list (POST), /api/inspectors (POST), /api/inspectors/:id (DELETE), /api/admin/users (GET/POST), /api/admin/users/update/:id, /api/admin/users/delete/:id, /api/admin/awards (GET/POST), /api/admin/awards/:id (DELETE), /api/admin/award-packs (POST/DELETE), /api/admin/global-settings (GET/POST), /api/admin/diagnostics/d1 (GET), /api/admin/territories/management (GET), and admin territory rename/delete/coords/owner/manager/roster operations.
- City/customization/treasury: /api/city/management, /api/city/leave, /api/recruitment, /api/recruitment/contact, /api/customization (including profile and lite query modes), /api/customization/city, /api/customization/city/award, /api/customization/items, /api/customization/items/:id (PATCH/DELETE), /api/customization/items/:id/image (GET), /api/customization/items/visibility, /api/customization/items/reorder, /api/customization/tags/reorder, /api/customization/purchase, /api/achievements/recheck, /api/treasury, /api/treasury/deposit and /api/treasury/donate. City roster actions use the existing roster/invite/resident routes through a shared POST helper; their resolved paths are covered by §7.3.
- Map and awards media: /api/map (HEAD/GET legacy fallback), /api/telegram-sticker (GET), the map-assets manifest origin, and the map upload XHR to /api/map.

The inspected direct method/path combinations map to dispatch branches in §7.3; no additional frontend API route was found outside that inventory in this source pass. This is a source cross-check, not proof that every user journey was exercised, that every branch is safe to enable, or that browser/Worker egress is contained. Generic URL helpers (including the city-management POST helper and the profile-inventory URL) were resolved to their concrete call sites before comparison.

**Dynamic media and navigation sinks confirmed:**

- World-map preview and Deep Zoom tiles: useWorldMap.js accepts absolute HTTP(S) preview URLs; VoxMap.jsx accepts absolute HTTP(S) tile-template results and otherwise resolves relative paths against the supplied asset base.
- Territory markers: VoxMap.jsx assigns API-provided marker_url to an image source.
- Screenshot lightbox: App.jsx assigns API-provided shot.url to an image source; QA must resolve it to the local screenshot fixture route and never allow a remote media URL.
- Profile avatars/skins: App.jsx assigns the resolved avatar source to an image; profile data includes skin_url, and the provider avatar origin is separately inventoried in §7.6.
- Telegram stickers: TelegramSticker.jsx derives a same-origin API URL for /api/telegram-sticker; image, video and TGS JSON paths are used, with TGS JSON fetched explicitly before lazy-loading the Lottie renderer.
- Event cover images are read/converted to local data URLs by the image utility; event page_url and Telegram username links are explicit user-initiated navigation, not baseline capture dependencies.
- Map upload previews use temporary blob: URLs and revoke them; these are local browser object URLs, not external network origins.

QA-5 §3.7 and §6 remain the controlling dynamic URL and containment contract. Exact scheme, origin and permitted-path checks must be applied at the QA boundary to remote media; local data: and blob: previews and bundled assets must remain supported where explicitly expected. The production URL semantics must not be changed to satisfy QA.

**Remaining limitation:** the 27-file pass is limited to tracked frontend JS/JSX and direct source-visible sinks. It does not audit every HTML/CSS/asset file, generated bundle, dependency internals, runtime-created URLs, browser extension/platform traffic, or actual redirect chains. Those require the broader repository/dependency review and instrumented browser/runtime evidence.
