# Route-to-Fixture Dependency Map — Core Screens 01–05

Дата: 30 декабря 2026  
Статус: source-level dependency map; **не реализация локального QA runtime**.

## 1. Цель и границы

Документ связывает UI запросы Core Screens 01–05 с Worker router handlers, initializer dependencies и минимальными наборами данных для будущего isolated QA.

Использованы только маршруты, найденные в текущем frontend source и `bot/src/http/router.js`. Маршруты ниже не являются рекомендацией запускать их против production. Любой write route должен работать только на отдельном local Worker/D1 и только с синтетическими fixture IDs.

## 2. Backend dependency graph

Подтверждённая инициализация из `bot/src/db/initialization.js`:

| Initializer | Основные зависимости | Применение в Core Screens |
|---|---|---|
| `ensureWorldTables` | world schema migrations, manager/account tables, user directory; versioned | territories, territory detail, feedback, screenshots, profile, visual, treasury, management |
| `ensureRecruitmentTable` | recruitment migration/version | territories recruitment and recruitment management |
| `ensureMapSettingsTable` | app/map settings initializer | map settings/manifest metadata, FAQ |
| `ensureUserPreferenceTables` | calls world first; preferences and per-territory notification tables | profile settings, event reminders/notifications, screenshot notification preferences |
| `ensureGlobalSettingsTable` | global theme/setting tables | user settings effective overrides, main-inspector global settings |
| `ensureEventsTables` | calls world first; events/reminders/create-request and bank transaction tables | Events |
| `ensureManagerChangeTables` | manager change/deletion-lock schema | profile management mutations and related account workflows |
| `ensureApprovalSessionsTable` | approval session storage/cleanup | territory creation workflow, not required for read-only baseline |

Do not bootstrap a QA database from `bot/schema.sql` alone. The isolated runtime proposal must use current initializers/migrations and must never bind to the production D1 ID.

## 3. Core Screen 01 — Territories / Map / Rating

| UI data/request | Frontend/API route | Worker handler | Initializers confirmed in service | Fixture dependencies |
|---|---|---|---|---|
| Territory list and rating/recruitment data | `GET /api/territories` (including detail query when selected) | `getTerritories` | `ensureRecruitmentTable` + `ensureWorldTables` in parallel | approved territories, government flag, owner/manager/member relations, coordinates, curator/community ratings, recruitment enabled/description/contact, screenshots/skin refs as returned |
| Map settings / legacy map endpoint | `GET` or `HEAD /api/map` | `getMapSettings` | `ensureMapSettingsTable` | map settings metadata; local map asset service must separately serve manifest, preview and Deep Zoom tiles |
| FAQ modal | `GET /api/faq` | `getFaq` | route passes `ensureMapSettingsTable` | FAQ content fixture |
| Recruitment management | `POST /api/recruitment`, `POST /api/recruitment/contact` | `saveRecruitment`, `setRecruitmentContact` | recruitment initializer in the relevant service | owner/manager territory, synthetic contact identity, enabled/disabled states |

**Notes**
- Recruitment UI depends on the territory payload; do not make a separate invented read endpoint.
- Map tile/manifest requests are not the same as `GET /api/map`. The current map asset base is a separate fixed endpoint and must be replaced only in a future isolated profile.
- Ratings shown in the overview are distinct curator/community fields. Do not seed them as currency.
- E3 map states require local assets with valid coordinate geometry; merely mocking `/api/map` does not provide a usable Deep Zoom map.

## 4. Core Screen 02 — Territory page

| UI data/request | Frontend/API route | Worker handler | Initializers confirmed in service | Fixture dependencies |
|---|---|---|---|---|
| Territory detail payload | `GET /api/territories?detail=…` | `getTerritories` | `ensureRecruitmentTable` + `ensureWorldTables` | territory row, owner, managers, residents, ratings, awards, additional info, screenshot/review summaries |
| Comments/reviews list | `GET /api/comments?territoryId=…` | `getComments` | `ensureWorldTables` | review text, author nickname snapshot, skin fixture, inspector/resident flags, optional reply and reply author |
| Screenshot gallery | `GET /api/screenshots?territoryId=…` | `getScreenshots` | `ensureWorldTables` | approved screenshot metadata and local image URLs |
| Rating mutation | `POST /api/ratings` | `saveRating` | `ensureWorldTables` | synthetic authenticated user, role, territory relationship, four rating criteria, cooldown state |
| Review create/edit/delete | `POST /api/comments`, `POST /api/comments/update`, `POST /api/comments/delete` | `addComment`, `updateComment`, `deleteComment` | `ensureWorldTables` | user nickname, review ownership, main-inspector permission case |
| Owner reply | `POST /api/comments/reply`, `PATCH /api/comments/reply`, `DELETE /api/comments/reply` | `replyToComment`, `updateReply`, `deleteReply` | `ensureWorldTables` | owner/manager relation, review without reply / existing reply |
| Screenshot upload | `POST /api/screenshots` | `uploadScreenshot` | `ensureWorldTables` + `ensureUserPreferenceTables` | local image file, verified synthetic user, territory approval/owner/moderation state |
| Screenshot delete | `DELETE /api/screenshots/{id}` | `deleteScreenshot` | `ensureWorldTables` | screenshot author, territory owner/manager, main inspector and government flag permutations |
| Awards | included in territory/detail data; admin writes use `/api/admin/awards` | territory read handler / admin award handlers | world tables | award slot, synthetic sticker asset, date and title |

**Isolation warning:** screenshot upload and moderation can invoke Telegram/media services in the Worker. In a visual QA runtime, either provide a local-only media adapter or restrict the capture suite to seeded read-only screenshot fixtures. Never allow Telegram Bot API calls.

## 5. Core Screen 03 — Profile

| UI data/request | Frontend/API route | Worker handler | Initializers confirmed in service | Fixture dependencies |
|---|---|---|---|---|
| Telegram profile bootstrap | `POST /api/me` | `getMe` | inspect exact handler before implementing; worker wires world/user profile services | synthetic init data, user record, nickname and avatar/skin fixture |
| Personal settings read/write | `GET /api/user-settings`, `POST /api/user-settings` | `getUserSettings`, `saveUserSettings` | world + user preferences + global settings (GET); world + preferences and global override read (POST) | theme catalogue, timezone, map zoom, accordion mode, event notifications, territories user can manage/belong to, per-territory preferences |
| Treasury | `GET /api/treasury` | `getTreasury` | `ensureWorldTables` | synthetic user balance and authorized territory treasury read |
| Territory management | `GET /api/city/management?territoryId=…` | `getCityManagement` | world schema; verify handler-specific dependent initializers before implementing | territory, owners/managers, residents, invites, recruitment contact |
| Manager inventory / city customization | `GET /api/customization?scope=profile&territoryId=…` | `getCustomization` | `ensureWorldTables` | marker/award inventory and equipped state |
| Main-inspector city management | `GET /api/admin/territories/management?territoryId=…` | `getMainInspectorCityManagement` | world schema; verify handler-specific dependencies | synthetic admin roster, owner/manager/resident rows |
| Main-inspector roster changes | `POST /api/admin/territories/roster` | `manageMainInspectorCityRoster` | world/manager-change dependencies; confirm from handler before local implementation | synthetic user roster and action fixture; only local |
| Inspector and user admin panels | `POST /api/inspectors/list`, `POST /api/inspectors`, `DELETE /api/inspectors/{id}`; `GET/POST /api/admin/users` and update/delete routes | inspector/user management handlers | world schema and relevant manager/account initializers | synthetic inspector roster and synthetic managed users |
| Global settings | `GET/POST /api/admin/global-settings` | `getAdminGlobalSettings`, `saveAdminGlobalSetting` | `ensureGlobalSettingsTable` | global theme/zoom override, expiry, allowlist/visibility fixture |
| Award administration | `GET /api/admin/awards`, `POST /api/admin/awards`, `DELETE /api/admin/awards/{id}`; award pack routes | award management handlers | world schema; Telegram sticker services must be stubbed | local sticker assets, award pack metadata, synthetic territory |
| Map/FAQ admin | `GET/HEAD/POST /api/map`, `GET/POST /api/faq` | map settings and FAQ handlers | `ensureMapSettingsTable` | local map fixture and FAQ text; POST only in disposable local D1 |
| D1 diagnostics | `GET /api/admin/diagnostics/d1` | `getD1Diagnostics` | diagnostic handler | local-only synthetic D1 metrics |

Profile has the widest dependency surface. Main-inspector panels should be seeded as separate deterministic state groups, not loaded into every ordinary profile fixture. Do not activate admin write routes just to render a screenshot.

## 6. Core Screen 04 — Visual

| UI data/request | Frontend/API route | Worker handler | Initializers confirmed in service | Fixture dependencies |
|---|---|---|---|---|
| Visual catalogue/account | `GET /api/customization?account=…` | `getCustomization` | `ensureWorldTables` | synthetic items, tags, prices, ownership, visibility, balance, role and selected account scope |
| Lightweight catalogue | `GET /api/customization?lite=1&account=…` | `getCustomization` | `ensureWorldTables` | small deterministic item metadata set |
| Recheck achievements | `POST /api/achievements/recheck` | `recheckAchievements` | world schema | synthetic territory metrics and achievement requirements; do not use live Telegram notification paths |
| Admin item create/update/visibility/delete/reorder | `POST /api/customization/items`, `PATCH/DELETE /api/customization/items/{id}`, `POST /api/customization/items/visibility`, `POST /api/customization/items/reorder`, `POST /api/customization/tags/reorder` | customization admin handlers | `ensureWorldTables` | main-inspector identity, catalogue items, tag ordering, visibility states |
| Purchase | `POST /api/customization/purchase` | `purchaseCustomizationItem` | `ensureWorldTables` | synthetic balance and item price; local transaction only |
| Territory visual appearance | `GET/POST /api/customization/city`, `POST /api/customization/city/award` | city appearance / award placement handlers | `ensureWorldTables` | authorized territory manager, banner colors, marker item and award slots |
| Treasury display | `GET /api/treasury` | `getTreasury` | `ensureWorldTables` | synthetic personal and territory balances |

**Important:** visual catalogue reads can be captured with seeded data. Purchase, admin edits, reordering and achievement rechecks are write-capable; only run against disposable local D1. Telegram notifications and any payment/transfer side effects must be stubbed or disabled.

## 7. Core Screen 05 — Events

| UI data/request | Frontend/API route | Worker handler | Initializers confirmed in service | Fixture dependencies |
|---|---|---|---|---|
| Events feed | `GET /api/events` | `getEvents` | events + user preferences + world | frozen clock, upcoming/past events, territory refs, cover assets, timezone |
| Manage events list | `GET /api/events?manage=1` | `getEvents` | events + user preferences + world | synthetic creator and main-inspector visibility |
| Create/update/delete | `POST/PATCH/DELETE /api/events` | `createEvent`, `updateEvent`, `deleteEvent` | events + world | creator ID, territory membership/management, date/time, event timezone, description, local cover |
| Reminder create/delete | `POST/DELETE /api/events/reminder` | `saveEventReminder` | events + user preferences + world | event ID, reminder lead value/unit, user preference, fixed clock |
| User settings | `GET/POST /api/user-settings` | settings handlers | world + preferences + global settings | eventNotifications and territory relationship fixtures |

The events service also includes delivery/cron behavior. The local visual QA Worker must not register or execute production cron jobs, send Telegram messages or claim reminders were delivered. Seed reminder rows for read-only UI captures; use controlled fake time for service tests.

## 7.1 Complete router policy reference

The screen-specific route map above is intentionally focused on frontend data dependencies. For the full set of dispatch branches and the conservative QA disposition of every route/method pair, use QA-3 §7.3. That inventory is based on `bot/src/http/router.js` blob `cd1823d38a8edc22e99f365c78283330a5654797`.

Before implementation, reconcile this focused screen map with the complete router inventory:
- each route used by Core Screens 01–05 must have a fixture and initializer dependency;
- every role-sensitive route must map to a QA-4 synthetic actor and negative authorization case;
- every media route must map to QA-5 local fixture and egress rules;
- every write route must be a deliberate synthetic test, never a baseline screenshot side effect;
- every unreferenced production route remains absent from the QA allowlist by default.

## 8. Shared route-to-initializer summary

| Route family | Minimum initializer set | External side-effect risk |
|---|---|---|
| territories/recruitment | world + recruitment | low for reads; writes may notify managers |
| map/FAQ | map settings | map asset fetch/storage must be local |
| comments/ratings | world | notifications/achievement checks may run on writes |
| screenshots | world; preferences on upload | Telegram media upload/download and notifications |
| profile/settings | world + preferences + global settings | low for reads; global writes must be local |
| management | world + manager/account-related tables; customization reads | invitations/notifications and membership changes |
| visual catalogue | world | purchases/treasury/notifications on writes |
| events | events + preferences + world | Telegram notifications/reminders/cron |

Initializer sets above are derived from service entry points where inspected. Before implementation, inspect every target handler end-to-end, including helper calls and transactional side effects; do not assume the table list is complete from a route name.

## 9. QA runtime restrictions

- Use local Worker and local D1 only, with the current migration/initializer code.
- Block all outbound requests by default; allow only local frontend, Worker, map fixture server and static synthetic assets.
- Replace Telegram API, Telegram file delivery, notification sender, scheduler and cron with local deterministic stubs.
- Use seeded reads for baseline screenshots. Run mutations only in isolated test cases with a reset after each test.
- Record request URL, method, response status and fixture key in the capture manifest, but never log signed init data or secrets.
- Keep production endpoints byte-for-byte unchanged unless a separate approved configuration PR explicitly changes them.
- No local QA run is valid until a network audit proves zero production requests.

## 10. Source snapshot

Inspected against the reconciled code-bearing source head `e84c700f96be71b495021f10e9f9ebd9c147c420`:
- `bot/src/http/router.js` — `cd1823d38a8edc22e99f365c78283330a5654797`;
- `bot/src/features/territories/read-service.js` — `c96c75c2f2373f6925d2865eec6d3c965d0bf771`;
- `bot/src/features/territories/feedback-service.js` — `bbcd8bc49ca7d15c0837983d41e3814d87f46ebe`;
- `bot/src/features/territories/screenshots-service.js` — `315797f05d82e6ead239596a95a17440ffe342ff`;
- `bot/src/features/territories/screenshot-media-service.js` — `bb8e5f449ef072d73fa50051c4fa3e39685a7e08`;
- `bot/src/features/world-map/read-service.js` — `069a1d33c7d570b4fb5e1e0a75b7fb438d5afefd`;
- `bot/src/features/events/service.js` — `3e9af0387b07f58f54cad6fbf5d4aa77901ef091`;
- `bot/src/features/customization/catalog-service.js` — `b712a61d7ef4216556cc889cb29de314f0ca1e37`;
- `bot/src/features/treasury/service.js` — `6f06acae443296036c1fef52368c92db6858161f`;
- `src/features/events/Events.jsx` — `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1`;
- `src/features/territory-management/CityManagementProfile.jsx` — `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74`;
- `src/features/customization/CustomizationScreen.jsx` — `03c0b266cf890da2dbfab605e8ea5e94f855c579`.

Re-fetch source before any implementation because branch contents may change.
