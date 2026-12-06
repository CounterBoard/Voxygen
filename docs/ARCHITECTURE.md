# Voxygen architecture map

**Updated:** 2026-12-06

This document is the entry point for understanding the repository. Use the [Developer Guide](./DEVELOPMENT_GUIDE.md) for step-by-step instructions and code patterns; use the relevant [feature document](./features/) for behavior, API contracts and invariants. This page is the architecture map: it explains where responsibilities live.

## Start here

| If you need to… | Read |
| --- | --- |
| Understand where a change belongs | [This architecture map](./ARCHITECTURE.md) |
| Add a frontend feature or hook | [Developer Guide — frontend feature](./DEVELOPMENT_GUIDE.md#2-add-a-frontend-feature) |
| Add a backend service and inject it | [Developer Guide — backend service and Worker composition](./DEVELOPMENT_GUIDE.md#3-add-a-backend-feature-service) |
| Register or change an API route | [Developer Guide — HTTP router](./DEVELOPMENT_GUIDE.md#5-register-an-http-api-route) |
| Add/change D1 schema | [Database initialization](./features/DATABASE_INITIALIZATION.md) and [Developer Guide — migrations](./DEVELOPMENT_GUIDE.md#6-add-or-change-a-database-migration) |
| Choose tests and run checks | [Developer Guide — tests](./DEVELOPMENT_GUIDE.md#7-add-tests-at-the-right-layer) |
| Understand a feature's behavior | The matching document in [docs/features](./features/) |
| Review chronological implementation notes | [docs/changes](./changes/) |
| Trace external service boundaries and credentials | [External integration map](./INTEGRATIONS.md) |
| Work on visual tokens/components | [docs/design-system](./design-system/) |

## System context

The main user journey and the map publication path cross three repositories and separate runtime boundaries:

```mermaid
flowchart LR
    TG[Telegram Mini App] --> FE[Frontend Worker voxygenebot]
    FE -->|API_BASE| BE[Backend Worker voxygen]
    FE -->|MAP_ASSETS_BASE| MAP[Map-assets Worker static manifest / preview / tiles]
    TGA[Telegram Bot API] -->|Webhook secret header| BE
    BE -->|Bot API requests| TGA
    BE <--> D1[(Cloudflare D1)]
    CRON[Cloudflare Cron Trigger] --> BE
    BE -->|Upload original| STORE[(Voxygen-map-storage GitHub Release)]
    BE -->|workflow_dispatch| PIPE[Map-assets Actions pipeline]
    STORE -->|Download original| PIPE
    PIPE -->|Publish versioned assets| MAP
```

- Frontend Worker serves the built `dist/`; the browser does not receive D1 credentials or GitHub tokens.
- Backend Worker is the trust boundary for Telegram authentication, roles, business operations and D1 writes.
- Original map files and published map assets are separate: the source Release is temporary handoff storage, while the map-assets Worker serves generated public artifacts.
- Telegram webhook requests enter the backend through the separate webhook-secret guard; scheduled work is invoked by the backend Worker's cron trigger.

## Frontend

The frontend is partially modularized. The root composition and remaining legacy screens are described in [APP_SHELL.md](./features/APP_SHELL.md); new feature-specific behavior belongs in the corresponding `src/features/` module.

| Area | Location | Responsibility |
| --- | --- | --- |
| Application shell and screen composition | `src/App.jsx`; [APP_SHELL.md](./features/APP_SHELL.md) | App-wide state, navigation and cross-feature composition; the file still contains legacy screens and shared primitives, so it is not yet a pure shell |
| Telegram profile lifecycle | `src/features/profile/useTelegramProfile.js` | Profile refresh, session-aware request cancellation/deduplication, role/status state and nickname claims |
| World map upload and publication UI | `src/features/world-map/MapUploadPanel.jsx` | Square-image validation, binary upload progress, manifest polling and recoverable publication status |
| World map viewport | `src/features/world-map/VoxMap.jsx` | Pan, pinch and wheel gestures, transform synchronization, visible Deep Zoom tile selection, and territory marker rendering |
| World map asset loader | `src/features/world-map/useWorldMap.js` | Manifest/preview loading, legacy image fallback, retry and stale-request protection |
| Event/calendar feature | `src/features/events/` | Event screens and forms, date/time conversion and calendar controls |
| Territory award rendering and admin manager | `src/features/territory-awards/` | Telegram sticker rendering, award icons, source-pack gallery, award grants and issued-award administration |
| Admin tools | `src/features/admin-tools/` | Read-only D1 health report and JSON export, confirmed-user administration (list/create/edit/delete) |
| User settings lifecycle | `src/features/settings/useUserSettings.js` | Loads effective theme, timezone and map zoom; manages request cancellation, polling, expiry refresh and readiness/error state |
| Global settings overlay | `src/features/settings/GlobalSettingsPanel.jsx` | Main-inspector control of global theme/zoom overrides, expiry-aware status refresh and per-theme visibility rules |
| Customization feature | `src/features/customization/` | Visual catalog, account-scope selection, visual creation/editing, purchases, ordering and visibility controls |
| Territory summary data lifecycle | `src/features/territories/useTerritories.js` | Loads and normalizes the shared territory summary list, preserves fields for degraded API areas, and coalesces overlapping requests; `App.jsx` owns active-screen refresh scheduling |
| Territory detail screen | `src/features/territory-details/TerritoryDetail.jsx` | Loads and composes the selected territory, owns its local overlays and lightbox, and delegates screenshots and feedback to child feature modules |
| Territory feedback | `src/features/territory-details/TerritoryFeedbackPanel.jsx` | Territory rating, review creation/moderation and founder/manager replies |
| Territory screenshots | `src/features/territory-details/TerritoryScreenshotsPanel.jsx` | Screenshot gallery, image compression, upload approval request and owner/inspector deletion |
| Territory management | `src/features/territory-management/CityManagementProfile.jsx` | Owner/manager controls for residents, managers, recruitment, banner, marker and award placement |
| Shared frontend utilities | `src/shared/` | Small utilities used by more than one feature |
| API and asset configuration | `src/config/api.js` | Frontend API and map asset base URLs |
| Theme catalogue and visual rules | `shared/theme-catalog.js`, `shared/customization-visuals.js`, `src/theme/` | Theme definitions, visual recipes and CSS tokens |
| Global application shell styles | `src/theme/app-shell.css` | Global layout, typography, shared component states, overlays, animation rules and responsive styling |
| Static frontend assets | `src/assets/` | Bundled image assets referenced by frontend components |

## Backend and data

| Area | Location | Responsibility |
| --- | --- | --- |
| Shared backend utilities | `bot/src/shared/identity.js`, `bot/src/features/territories/formatting.js`, `shared/timezone.js`, `shared/minecraft-formatting.js`, `bot/src/features/events/time-formatting.js`, `bot/src/telegram/formatting.js` | Pure identity normalization, territory coordinate display, shared UTC-offset normalization, Minecraft formatting-code removal and Telegram command-text normalization; cross-layer pure helpers live in the root `shared/` directory and are imported by frontend/backend feature modules |
| Cloudflare Worker runtime/composition root | `bot/src/worker.js` | Composes auth, DB, Telegram and feature services; assigns request IDs, applies response timing/error diagnostics and delegates API path/method matching to the HTTP router and cron work to the scheduled-task coordinator |
| HTTP API router | `bot/src/http/router.js` | Owns the ordered method/path dispatch table, endpoint-specific dependency arguments, CORS preflight, root descriptor and not-found response; feature handlers remain in their domain modules |
| Scheduled task coordinator | `bot/src/scheduler.js` | Runs event reminders, expired-event cleanup, manager-change expiry and pending-invitation retries in the existing order; continues remaining tasks after an error and rethrows the first failure |
| Telegram Web App authentication | `bot/src/auth/telegram.js` | Verifies initData HMAC and freshness, then extracts the signed Telegram user from request body, header or query string |
| Telegram Bot API client | `bot/src/telegram/api.js` | Shared outbound Telegram Bot API POST client; obtains the configured bot token and returns the raw Response plus parsed JSON payload |
| Telegram webhook dispatcher | `bot/src/telegram/webhook.js` | Validates the Telegram webhook secret, enforces account-deletion locks, syncs incoming Telegram identities and dispatches callback queries and messages to injected business handlers |
| Event backend service | `bot/src/features/events/service.js` | Event reads and create/edit/delete workflows, territory eligibility, idempotent creation reservations and new-event announcements; composes the event rules and reminder lifecycle modules while preserving the handler contract returned to Worker |
| Event validation and date rules | `bot/src/features/events/rules.js` | Pure event payload normalization/validation, UTC calendar-month boundaries and discounted-price calculation; timezone normalization is injected and no database or network access is performed |
| Event reminder lifecycle | `bot/src/features/events/reminders-service.js` | Reminder create/remove, atomic expiry cleanup, stale-claim recovery, claim-token delivery, retry/backoff and Telegram status transitions; composed by the event service and called by the existing API/scheduler handlers |
| Treasury backend service | `bot/src/features/treasury/service.js` | Personal and territory treasury reads, deposits, donations and API withdrawals; shared financial-operation idempotency, D1 batch logic and treasury transaction notifications stay inside the service |
| Telegram gem withdrawal handler | `bot/src/features/treasury/telegram-withdrawal.js` | Parses personal and territory treasury withdrawal commands, normalizes territory names, checks manager access and runs idempotent D1 transfers with banker/user notifications; passes unmatched target-first debit syntax to the banker handler for player lookup |
| Telegram banker handler | `bot/src/features/treasury/telegram-bank.js` | Validates the configured banker, parses transfer commands, resolves player/territory targets, applies balance changes and atomically finalizes the `bank_transactions` ledger; visual-discount commands are delegated to customization |
| Telegram visual discount handler | `bot/src/features/customization/telegram-discounts.js` | Parses banker discount commands, selects active visuals by name/tag or all, and applies idempotent D1 discount operations with expiry and Telegram receipts |
| Telegram visual inventory handler | `bot/src/features/customization/telegram-inventory.js` | Resolves inspector grant/removal commands for personal or territory inventories, applies item changes and triggers territory equipment reconciliation, marker setup and achievement checks |
| Customization achievement service | `bot/src/features/customization/achievements.js` | Validates achievement requirements, evaluates territory progress, grants achievement visuals with self-healing inventory persistence, sends founder notices and supports main-inspector bulk rechecks |
| Customization admin service | `bot/src/features/customization/admin-service.js` | Owns main-inspector visual create/edit, visibility, soft deletion and catalog/tag ordering, including tag upsert and government-marker synchronization |
| Customization catalog service | `bot/src/features/customization/catalog-service.js` | Builds authenticated full/lite catalog and inventory responses, applies role-based visibility and discounts, resolves personal/treasury account scope and assembles territory inventory/awards |
| Customization image service | `bot/src/features/customization/image-service.js` | Serves stored visual image data for already-equipped territory markers, including hidden/inactive catalogue items; validates data URIs, decodes bytes and returns safe CORS/cache/content headers |
| Customization purchase service | `bot/src/features/customization/purchase-service.js` | Executes personal and territory visual purchases with conditional D1 debits, atomic inventory/spend-log writes, banker/manager notifications and achievement side effects |
| Customization city appearance service | `bot/src/features/customization/city-appearance-service.js` | Reads territory appearance data and validates/persists manager-selected marker, banner color and gradient; the API router owns the HTTP routes |
| Customization visual equipment service | `bot/src/features/customization/visual-equipment-service.js` | Matches visual tags, initializes a territory's first valid marker, validates equipped-visual eligibility and reconciles stale equipment after membership/inventory changes; composed by Worker for feature handlers |
| Customization category maintenance | `bot/src/features/customization/category-maintenance.js` | Removes category tags unused by active visuals and compacts remaining category order; shared by Worker DB initialization, customization admin and catalog services |
| Authorization and role checks | `bot/src/auth/permissions.js` | Resolves user/inspector roles and checks authenticated, verified-user, main-inspector and territory-manager permissions using injected runtime dependencies |
| Shared backend request validation | `bot/src/shared/validation.js` | Pure parsing of coordinate input formats; deliberately does not apply territory range, authorization or persistence rules |
| Shared backend HTTP responses | `bot/src/shared/responses.js` | Common CORS response wrapper and safe JSON response normalization, including stable HTTP error codes |
| Telegram award sticker delivery | `bot/src/features/awards/sticker-delivery.js` | Telegram sticker file lookup, preview selection, path/format/size validation, TGS decompression and safe response headers; injected Worker infrastructure keeps this service independent of the router |
| Territory award management | `bot/src/features/awards/award-management.js` | Main-inspector award catalog, Telegram pack import/removal, metadata snapshot grants, manager notifications and issued-award deletion; authorization and D1 bootstrap are injected by the Worker |
| Territory award placement service | `bot/src/features/awards/placement-service.js` | Authenticated territory-manager equip/unequip operations, atomic slot clearing/compaction and the four-award placement limit; `bot/src/http/router.js` owns the HTTP route; Worker composes the handler and injects authorization/D1 dependencies |
| Territory approval service | `bot/src/features/territories/approval-service.js` | Owns inspector callback handling for pending territory approvals, the three-line approval message parser, per-inspector approval sessions, conditional pending-to-approved persistence, government-marker initialization and post-approval achievement/Telegram follow-up; Worker retains webhook composition |
| Telegram notifications service | `bot/src/telegram/notifications.js` | Owns territory preference checks, opt-in resident broadcasts, manager-only/direct membership notices and best-effort banker purchase notifications; injected into feature services so notification delivery and preference semantics are consistent |
| User skin resolution | `bot/src/features/users/skin-service.js` | Resolves and caches Minecraft Bedrock/Xbox skins through GeyserMC, then Java/Mojang profile lookup with PlayerDB and Ashcon as external fallbacks, then MCProfiles as a final source that accepts only matching current or explicitly archived Java profiles; validates texture IDs, builds safe avatar URLs and emits structured lookup diagnostics without logging player identifiers |
| User profile service | `bot/src/features/users/profile-service.js` | Owns `/api/me` profile and city-role aggregation, asynchronous skin refresh and orphan-owner repair scheduling, plus Telegram username snapshot synchronization across directory, inspector, comment, screenshot and territory records; `bot/src/http/router.js` owns `/api/me` method/path dispatch; Worker composes the profile handler and retains webhook/scheduled composition |
| User registration service | `bot/src/features/users/registration-service.js` | Owns authenticated nickname-claim requests and inspector approval/rejection callbacks, including pending-user persistence, deletion-lock rejection, callback acknowledgements, applicant notifications, skin sync and pending-invitation delivery; `bot/src/http/router.js` owns `POST /api/profile/claim` dispatch; Worker composes the handler and retains webhook composition |
| Territory administration service | `bot/src/features/territories/administration-service.js` | Owns main-inspector territory deletion and authenticated resident promotion/demotion vote initiation, founder reassignment and manager username add/remove flows; preserves deletion-lock guards, voting thresholds, conditional ownership/member/manager SQL, recruitment cleanup, Telegram notices and achievement/marker follow-up; vote finalization remains in manager-change services |
| Territory manager read service | `bot/src/features/territories/manager-read-service.js` | Provides the shared manager roster with owner-first deduplication, profile/skin fields and stable grant ordering, plus approved territories where a Telegram user is owner or manager |
| Territory metrics service | `bot/src/features/territories/metrics-service.js` | Calculates curator/community scores from ordered rating history, preserving resident weighting, recent-rating cutoffs and vote counts for achievements and feedback |
| Territory ownership recovery service | `bot/src/features/territories/ownership-service.js` | Repairs approved territories with stale/orphaned or unclaimed owners only when a verified Telegram identity uniquely matches the recorded nickname/username; Worker invokes the repair routine during profile synchronization and injects equipment/achievement side effects |
| Territory manager change service | `bot/src/features/territories/manager-change-service.js` | Applies approved promote/demote decisions, including verified-account guards, atomic membership/manager changes, owner handoff and post-write race verification; HTTP dispatch is owned by the API router and voting/finalization by the manager-change services |
| Territory manager voting service | `bot/src/features/territories/manager-change-voting-service.js` | Records eligible votes, claims/reclaims finalization leases, computes and persists decisions, runs expiry sweeps and handles Telegram vote callbacks; `bot/src/http/router.js` owns vote-initiation method/path dispatch; Worker retains webhook and scheduled coordination |
| Territory resident membership service | `bot/src/features/territories/membership-service.js` | Creates invitations, claims and retries Telegram delivery, binds pending nickname invitations, reads member/manager/invite data, cancels invitations, removes residents, processes resident leave and invite callbacks; `bot/src/http/router.js` owns HTTP method/path dispatch; Worker retains webhook and scheduled dispatch |
| Territory recruitment service | `bot/src/features/territories/recruitment-service.js` | Saves recruitment adverts, changes the selected manager contact and disables adverts when their contact manager loses the role; the API router owns POST dispatch and Worker injects D1 initialization, manager lookup and normalization |
| Territory read service | `bot/src/features/territories/read-service.js` | Reads approved territories and assembles summary/detail payloads, related residents/reviews/screenshots/awards, ratings and viewer-specific rating state; the API router owns GET dispatch while Worker injects D1 initialization, identity/role lookup and visual helpers |
| Territory settings service | `bot/src/features/territories/settings-service.js` | Owns authenticated territory rename, additional-information and coordinate update handlers; the API router owns HTTP dispatch and Worker injects authorization, schema, manager and coordinate-validation dependencies |
| Territory creation service | `bot/src/features/territories/creation-service.js` | Owns authenticated territory creation, verified-profile checks, pending-request persistence, inspector notification and direct main-inspector approval; the API router owns the `POST /api/territories` route and Worker injects authentication, role, validation, Telegram and achievement dependencies |
| Territory feedback service | `bot/src/features/territories/feedback-service.js` | Owns public approved-territory comment reads plus authenticated rating/review writes, inspector-rating requests, score-change notifications, review quota and manager replies; route dispatch is owned by the API router, score aggregation by the territory metrics service and coordinate display by territory formatting helpers |
| Territory screenshots service | `bot/src/features/territories/screenshots-service.js` | Owns screenshot upload, moderation, deletion, image delivery and Telegram moderation callbacks; public listing/image delivery requires both an approved screenshot and approved parent territory; the API router and Telegram webhook dispatcher retain HTTP and callback dispatch |
| D1 diagnostics service | `bot/src/features/diagnostics/d1-diagnostics.js` | Main-inspector-only, read-only database inventory, orphan/FK checks and data-volume report; receives auth and JSON helpers from the Worker and never initializes schema |
| World map publish service | `bot/src/features/world-map/publish-service.js` | Owns main-inspector upload validation, streamed GitHub Release asset upload, GitHub Actions processing dispatch, D1 publication metadata update, old source-asset retention cleanup and map-cache invalidation; `bot/src/http/router.js` owns `POST /api/map` dispatch; Worker composes the publish service and injects read-cache/schema helpers |
| World map read service | `bot/src/features/world-map/read-service.js` | Serves the legacy GitHub Release map asset for GET/HEAD fallback, owns the 30-second per-isolate URL cache and one-time legacy-storage cleanup; the primary map loader uses the separate map-assets Worker manifest/preview/tiles, while upload orchestration lives in the publish service |
| System health service | `bot/src/features/diagnostics/health-service.js` | Public `GET /api/health` status check for Worker, read-only D1 connectivity and Telegram Bot API; receives Telegram and JSON helpers from Worker and never initializes or mutates schema |
| Admin site content service | `bot/src/features/admin-tools/site-content.js` | FAQ and home feature button defaults, normalization, role-aware reads and authenticated writes using existing `app_settings` table helpers |
| Personal user settings service | `bot/src/features/settings/service.js` | Authenticated user theme, timezone, map-zoom and notification preferences, effective global overrides, theme availability and per-territory notification preferences; the API router owns HTTP dispatch and Worker injects database/auth helpers |
| Admin global settings service | `bot/src/features/admin-tools/global-settings.js` | Main-inspector-only theme/map-zoom override reads, writes, clearing and theme-access rules; Worker retains DDL/cache; personal effective-settings reads live in the settings service |
| Inspector management service | `bot/src/features/admin-tools/inspectors-service.js` | Main-inspector-only inspector listing, addition by Telegram ID/username, deletion-lock checks and inspector removal; the API router owns the three HTTP route declarations |
| Admin account cleanup service | `bot/src/features/admin-tools/account-cleanup-service.js` | Removes active account relations while preserving historical authorship, transfers territory ownership to the earliest eligible verified manager, cancels pending invitations/workflows, reconciles territory equipment and blocks account deletion from completing when required cleanup fails; the Worker retains deletion-lock acquisition/release and account-row deletion |
| User management service | `bot/src/features/users/management-service.js` | Owns managed-user directory synchronization, listing, registration, pre-registration claims, profile/nickname/Telegram-ID edits, legacy removed-account purge and inspector account deletion; composes existing identity-transfer, territory-owner-recovery and account-cleanup services while `bot/src/http/router.js` owns method/path dispatch and Worker composes the handlers |
| User identity transfer service | `bot/src/features/users/identity-transfer-service.js` | Atomically rekeys a managed account between Telegram IDs, discards stale destination active state, preserves historical review/reply records, transfers active identity and personal state, conditionally repairs stale destination ownership and reconciles affected territory visuals after commit; the Worker retains admin authorization, HTTP response handling, nickname/skin follow-up and account-directory orchestration |
| Database initialization coordinator | `bot/src/db/initialization.js` | Composition point for environment-scoped caches, retry-after-failure behavior and dependency ordering; exposes the unchanged initializer API to Worker and world migration |
| Account and territory initializers | `bot/src/db/initializers/account-and-territory.js` | Manager-change requests/votes and deletion-lock table/triggers, approval-session cleanup/index and user-directory table compatibility setup |
| User preference initializer | `bot/src/db/initializers/user-preferences.js` | User and territory-notification preference tables, additive legacy-column reconciliation and account-deletion-lock triggers; owns its original per-environment promise cache |
| Global settings initializer | `bot/src/db/initializers/global-settings.js` | Theme-access and global-setting override tables with the original per-environment promise cache |
| Event schema initializer | `bot/src/db/initializers/events-schema.js` | Events, reminders, idempotent create requests, bank transaction table, additive columns/indexes and account-deletion-lock triggers; world schema is initialized first |
| App settings initializer | `bot/src/db/initializers/map-settings.js` | Map publication `app_settings` table setup; coordinator retains the original cache and retry semantics |
| Recruitment schema migration | `bot/src/db/migrations/recruitment-schema.js` | Versioned recruitment table migration `2026-10-v25`; coordinator retains its original environment-scoped cache |
| Versioned world schema migration | `bot/src/db/migrations/world-schema.js` | World database schema migration `2026-12-v43`; owns table/column/index/trigger DDL and calls manager-change and user-directory helpers provided by DB initialization plus the injected `category-maintenance.js` cleanup helper |
| Base D1 schema | `bot/schema.sql` | Small bootstrap schema only; runtime tables, indexes, triggers and upgrades are owned by `bot/src/db/initializers/` and `migrations/` |
| Worker configuration | `bot/wrangler.toml` | Cloudflare deployment configuration |
| Shared world geometry | `shared/world-map-coordinates.js` | Canonical world coordinate bounds and coordinate conversion |

## Tests and documentation

- `tests/` contains Node test-runner API/service tests, security/route-auth tests and frontend contract tests. See the [Developer Guide](./DEVELOPMENT_GUIDE.md#7-add-tests-at-the-right-layer) for which layer to test.
- `docs/DEVELOPMENT_GUIDE.md` is the practical, step-by-step guide for adding features, services, routes, migrations and tests.
- `docs/features/` documents feature boundaries, public contracts, data flow and behavior that must remain stable.
- `docs/changes/` records implementation changes in chronological order; update it alongside feature documentation for behavior changes.
- `docs/design-system/` contains design tokens, component rules and QA guidance.

## Safe change workflow

1. Start with the [Developer Guide](./DEVELOPMENT_GUIDE.md) and the relevant feature document.
2. Inspect the implementation, callers and tests; verify paths against the current source.
3. Put the change in the layer that owns it: feature UI/service, HTTP router, Worker composition, DB initializer/migration, webhook or scheduler.
4. Preserve public API contracts, authorization order, persistence, transaction/idempotency behavior, side-effect order and UI behavior unless the task explicitly requires a product change.
5. Add focused tests alongside the implementation; run the full suite and build and verify Worker bundling in CI.
6. Update feature documentation, this map and the dated changelog when behavior or ownership changes.

Feature modules should own cohesive UI/behavior. Shared primitives should be extracted only when there are multiple real consumers; avoid moving app-wide state or backend behavior into a visual component.
