# QA Fixture & Role Matrix — Core Screens 01–05

Дата аудита: 30 декабря 2026  
Ветка источника: `docs/voxygen-visual-upgrade-blueprint`  
Статус: **документационный аудит и предложение набора синтетических fixtures**. Тестовый runtime, фикстуры, auth stub и browser runner не создавались.

## 1. Назначение

Документ переводит уже выполненные source/screenshot audits Core Screens 01–05 в минимальный набор воспроизводимых данных и ролевых состояний для будущего изолированного визуального QA.

Матрица нужна, чтобы:
- получать одинаковые UI states при каждом запуске;
- проверять существующие условия отображения, а не создавать новые роли/сценарии;
- связывать каждый state с реальными источниками и существующими тестами;
- не использовать реальные Telegram ID, usernames, production D1 или реальные пользовательские материалы;
- отделить unit/source tests от runtime screenshots, DOM geometry и ручной Telegram WebView проверки.

Матрица **не является разрешением на реализацию** локального QA-контура или на изменение приложения.

## 2. Проверенная архитектурная основа

### 2.1 Backend и инициализация

Проверен `bot/src/db/initialization.js` (blob `5673717aa637c540c93a2c1d128f6cb849528755`).

Фабрика `createDatabaseInitialization` экспортирует отдельные initializer-функции:
- `ensureWorldTables`;
- `ensureRecruitmentTable`;
- `ensureMapSettingsTable`;
- `ensureUserPreferenceTables`;
- `ensureGlobalSettingsTable`;
- `ensureEventsTables`;
- `ensureManagerChangeTables`;
- `ensureApprovalSessionsTable`;
- `ensureUserDirectoryTable`.

World, recruitment, map settings, preferences и events используют кеширование promise на объект `env`; при ошибке кеш сбрасывается, чтобы повторный вызов мог повторить инициализацию. Events initializer зависит от world initializer. User preferences также зависят от world initializer. Это важно для будущего fixture bootstrap: тестовый D1 должен проходить через актуальные initializer/migration modules, а не через один неполный snapshot.

Проверен `tests/database-initialization.test.js`: тестовый D1 harness имитирует `prepare/bind/first/all/run/batch`, PRAGMA column metadata, schema-version reads, concurrent initialization и retry после ошибки. Это unit harness для SQL/init contracts, **не готовый persistent local D1 runtime** и не browser fixture server.

### 2.2 Worker, endpoints и auth

Проверены:
- `bot/src/worker.js` (blob `388f9b1ac80e492c5dd66982435daacce7eca3b1`);
- `bot/src/auth/permissions.js`;
- `bot/src/auth/telegram.js`;
- `bot/src/http/router.js`;
- `bot/src/features/settings/service.js` (blob `59793b348552b8dc2507540a975759733a894e45`);
- `src/config/api.js` (blob `3d4cc549a1b0035ba1ec828fd5584a4a54958175`);
- `bot/wrangler.toml` (blob `541f0c8a621bd02a35155381724a98fb0c35c101`).

Frontend currently points to fixed production API and map-assets URLs. Wrangler config contains production D1 binding and a cron trigger. A local QA profile therefore must be separate and fail closed; this document does not modify those files.

Auth fixture proposal:
- provide deterministic signed-init-data/auth stub only inside the isolated test runtime;
- production Worker must not accept test headers, role overrides or fixture identities;
- use synthetic stable IDs, never real Telegram IDs;
- keep identity role and territory relationship as separate fixture dimensions.

### 2.3 Two independent authorization dimensions

Do not model “manager” as a global role. The source distinguishes:

**Application role**
- ordinary authenticated user;
- `inspector`;
- `main_inspector`.

**Territory relationship**
- owner/founder;
- manager/mayor;
- resident/member;
- unrelated user.

A person may have an application role and a territory relationship at the same time. Government territory is a territory type/flag, not a user role. UI fixtures must not collapse these dimensions into one `role` field.

The repository’s RBAC tests include approved territory ownership and manager membership checks, plus denial for pending territories and cross-territory access. Do not invent a global “manager” permission.

## 3. Fixture model — shared entities

The following is a proposed synthetic fixture catalogue, not a statement that these fixture files already exist.

### 3.1 Synthetic users

| Fixture key | Application role | Nickname | Intended use |
|---|---|---|---|
| `user_regular` | user | present | normal authenticated UI; may rate/review where permitted |
| `user_no_nickname` | user | absent | nickname-gated actions and profile prompt |
| `user_inspector` | inspector | present | inspector rating, inspector badge and role-specific controls |
| `user_main_inspector` | main_inspector | present | admin panels, global settings, inspector-level overrides |
| `user_owner` | user | present | owner relationship on a normal territory |
| `user_manager` | user | present | additional manager relationship on a normal territory |
| `user_resident` | user | present | resident/read-only profile management |
| `user_unrelated` | user | present | negative authorization and hidden actions |

IDs must be generated from a clearly synthetic namespace in the isolated database. Do not use production account IDs or real Telegram usernames, avatars, skins, screenshot URLs, comments or event data.

### 3.2 Synthetic territories

| Fixture key | State | Type | Relationships |
|---|---|---|---|
| `territory_normal_owned` | approved | normal | owner + optional additional manager + residents |
| `territory_normal_member` | approved | normal | current user is resident, not manager |
| `territory_government` | approved | government | no normal donation/residents actions |
| `territory_pending` | pending | normal | used for authorization/read filtering, not public UI |
| `territory_empty` | approved | normal | no screenshots/reviews/awards/recruitment unless state requires it |

Use stable fixture IDs and synthetic Minecraft nicknames. Do not put Telegram handles in public authorship fields.

### 3.3 Shared data rules

- Ratings must keep separate curator/inspector and community/player values.
- Gem currency is a separate balance and must never be represented as a rating.
- Public author labels use the stored Minecraft nickname snapshot, not Telegram username.
- Screenshots in fixtures must be local synthetic assets, not Telegram-hosted production media.
- Map manifest/preview/deep-zoom assets must be local fixture assets with valid matching coordinate geometry.
- Event timestamps must be fixed relative to a frozen test clock; avoid wall-clock-dependent screenshots.
- All fixture cleanup/reset must target local D1 only.

## 4. Core Screen fixture matrix

### 4.1 Core Screen 01 — Territories / Map / Rating

| UI state | Minimum fixture data | Relevant roles/relations | Existing source/test evidence | QA still required |
|---|---|---|---|---|
| Recruitment populated | 2 approved territories with recruitment enabled, valid description/contact, deterministic order | regular user; owner/manager relationship for contact data | `territory-read-service.test.js`, recruitment service tests, screenshot audit #1 | E3 capture, sort/filter behavior, narrow viewport |
| Recruitment empty | no qualifying recruitment rows | regular user | screenshot audit #2; source filter in territory read path | empty-state capture |
| Map ready | valid local manifest, preview, deep-zoom fixture, 2+ approved owner/government territories with valid coordinates | regular user; owner/manager marker attributes if used | `world-map-ui.test.js`, `world-map-loader.test.js`, `world-map-coordinates.test.js` | real pan/pinch/wheel, marker hit areas, E3/E4 |
| Map loading/error/retry | delayed/failing local map fixture and retry-success variant | regular user | `world-map-loader.test.js` source assertions | runtime transitions and visual feedback |
| Rating populated | separate curator and community values, votes, deterministic rows | regular user; inspector identity for curator score semantics | territory read/metrics tests and screenshot audit #3–4 | rating row rendering, scroll, sorting |
| Rating empty | no rating rows | regular user | source branch to be checked in screen contract | capture only if confirmed as implemented |

Do not fabricate loading progress UI: the source audit found loading state ownership but did not confirm a visible progress indicator. Capture the actual rendered state before documenting a visual expectation.

### 4.2 Core Screen 02 — Territory page

| UI state | Minimum fixture data | Relevant roles/relations | Existing source/test evidence | QA still required |
|---|---|---|---|---|
| Normal territory populated | banner, coords, two score values, optional additional info, approved screenshots, residents, awards, reviews | unrelated user; owner/manager; resident | `territory-detail-ui.test.js`, `territory-feedback-ui.test.js`, `territory-screenshots-ui.test.js`, `territory-awards-ui.test.js` | runtime render and geometry |
| Government territory | government flag, ratings, screenshots, reviews; no donation/resident UI | regular user, inspector | detail/screenshots tests and screenshot audit #14 | confirm hidden actions in WebView |
| Own rating available | valid nickname, no owner relationship; rating criteria values | regular user or inspector | feedback UI and inspector rating request tests | slider gestures, cooldown states |
| Owner rating restriction | owner/manager relationship | ordinary owner/manager; inspector exception | detail/feedback source assertions | verify each app role × relationship pair |
| Review composer | nickname-present non-owner, existing review list | regular user | feedback UI tests | keyboard, long text, focus |
| Review edit/delete | authored review without reply; separate main-inspector delete case | author / main inspector | feedback UI tests | inline edit and confirmation behavior |
| Owner reply | review without reply; then published reply; reply edit state | owner/manager | feedback UI tests; screenshot audit #15–16 | runtime state transitions |
| Screenshot upload/delete | approved images and local image upload; author/owner/main inspector cases | nickname-present user, author, owner/manager, main inspector | screenshots UI tests | local media flow, lightbox, hit targets |

The test suite primarily verifies source contracts and payload/permission wiring. It does not replace a real image upload, lightbox, modal, touch, or TalkBack check.

### 4.3 Core Screen 03 — Profile

| UI state | Minimum fixture data | Relevant roles/relations | Existing source/test evidence | QA still required |
|---|---|---|---|---|
| Standard profile | identity, avatar/skin fixture, balance, inventory | regular user | profile loading/nickname tests; screenshot audit #13 | runtime profile capture |
| Manager profile | one approved normal territory with owner/manager relationship and management data | owner/manager | `territory-management-ui.test.js` | each nested disclosure and edit state |
| Resident profile | one approved territory with membership but no management relationship | resident | `territory-management-ui.test.js` readOnly assertions | ensure all mutation controls absent/disabled as implemented |
| Inspector profile | inspector role plus resident/manager territories | inspector | profile and territory management source tests | full role composition |
| Main inspector profile | synthetic admin data for inspector list, global controls, government appearance, award/admin panels | main_inspector | main-inspector feature/service tests and profile admin audit | admin runtime screenshots; no screenshot evidence currently for all states |
| Settings modal | theme catalogue, timezone, map zoom, accordion preference, event notification, territory notification rows | regular user; main inspector for global override controls | `user-settings-loading-ui.test.js`, `user-settings-service.test.js`, global settings UI/service tests | autosave, close/flush, Android Back, TalkBack |
| Accordion mode | same profile fixture, `profile_accordion_mode` 0 and 1 | all relevant profile roles | settings service/UI tests | visual parity; preserve both modes |

Do not make a “manager” user role in the fixture. The manager view is derived from territory relationship; the inspector role is separate.

### 4.4 Core Screen 04 — Visual

| UI state | Minimum fixture data | Relevant roles/relations | Existing source/test evidence | QA still required |
|---|---|---|---|---|
| Regular inventory | owned and unowned visual items, tags, colors, balances | regular user | customization catalog/visual equipment tests; screenshot audit #7 | E3 card grid and filters |
| Main-inspector controls | same catalogue with create/edit/hide/reorder/delete fixture states | main_inspector | customization admin service tests, visual accessibility tests | admin state captures |
| Territory treasury | territory with synthetic balance and authorized manager | owner/manager | treasury service tests and visual inventory audit | verify switching and no cross-account bleed |
| Empty/loading/error | deterministic catalog response variants | regular user | hook/service tests where present | capture only states confirmed in component |

Currency remains cyan and separate from territory ratings. Purchase/treasury data must be synthetic and must not invoke real transfer paths.

### 4.5 Core Screen 05 — Events

| UI state | Minimum fixture data | Relevant roles/relations | Existing source/test evidence | QA still required |
|---|---|---|---|---|
| Upcoming feed | 2 future events with stable event timezone, cover fixture and territory link | regular user | `events-service.test.js`, events UI/source tests | E3 list and expanded card |
| Past feed | 1 past event | regular user | event service date tests | date grouping/sorting capture |
| Create form | future event, valid territory/place/coords, description, optional local cover | authorized user; main inspector | events service and write-guard tests | date/time wheel gestures, form validation |
| Edit form | event owned by creator | creator; main inspector exception | events service and write-guard tests | inline edit render |
| Unauthorized edit/delete | event created by another synthetic user | unrelated authenticated user | event write-guard tests | confirm UI does not expose forbidden controls |
| Reminder states | pending reminder, sent/expired/cancelled variants | event participant/user settings | `event-reminders-service.test.js`, events service tests | reminder panel, timezone and retry UX |
| Event notifications | user preference on/off | regular user | user settings service tests | end-to-end preference effect |

Event timestamps and reminder calculations must use a frozen clock. Do not create real Telegram reminder jobs or trigger the production cron.

## 5. Existing test coverage — what it proves and what it does not

### 5.1 Confirmed test families

The following files exist in the current branch and were inspected:
- `tests/database-initialization.test.js` — schema initialization, version checks, cache concurrency and retry behavior using an in-memory mock D1 interface.
- `tests/territory-detail-ui.test.js` — source-level component ownership, detail request and payload fields, role rules.
- `tests/territory-feedback-ui.test.js` — source-level rating/review/reply wiring and role conditions.
- `tests/territory-screenshots-ui.test.js` — source-level upload compression, payload, delete permissions and lightbox wiring.
- `tests/territory-awards-ui.test.js` — award UI contracts.
- `tests/world-map-ui.test.js`, `tests/world-map-loader.test.js`, `tests/world-map-coordinates.test.js` — map source contracts, loader behavior and coordinate utilities.
- `tests/territory-management-ui.test.js` — editable manager mount, resident read-only mount and management mutation contracts.
- `tests/profile-loading-ui.test.js`, `tests/profile-nickname-ui.test.js` — profile loading/nickname contracts.
- `tests/user-settings-loading-ui.test.js`, `tests/user-settings-service.test.js` — settings hook/service contracts, defaults, overrides, notification and accordion preferences.
- `tests/events-service.test.js`, `tests/events-write-guards.test.js`, `tests/event-reminders-service.test.js`, `tests/events-toast-ui.test.js` — event validation/service/authorization/reminder/toast contracts.
- `tests/territory-rbac.test.js` — owner/manager access scoped to approved territories and manager-change voter eligibility.

### 5.2 Coverage boundaries

Existing UI tests frequently read source files and assert that specific tokens, expressions, routes or component wiring exist. They are valuable regression guards for source contracts, but they do **not** prove:
- actual DOM output and computed styles;
- pixel geometry or no-shift layout;
- visual states across themes and viewports;
- map touch/pinch/wheel behavior in Android WebView;
- actual focus order, TalkBack names, focus trap/restore and Android Back;
- end-to-end Worker/D1 behavior with local synthetic data;
- all combinations of application role × territory relationship × government flag.

Service tests use purpose-built fake D1 implementations. They prove tested service behavior under those mocks, not that a complete local D1 schema/Worker stack is already available.

No test execution is claimed by this document.

## 6. Proposed fixture implementation slices

Do not build all fixtures in one step. After separate approval of the isolated QA architecture:

1. **Foundation** — deterministic clock, synthetic identity catalogue, local-only auth stub, local D1 bootstrap through real initializers.
2. **Core data** — territories, membership, manager rows, role rows, scores, recruitment and map fixture manifest.
3. **Territory page** — screenshots, awards, comments/replies and permission permutations.
4. **Profile/Visual** — user preferences, inventory, treasury read-only fixture values, admin catalogue fixtures.
5. **Events** — events, reminders and notification preferences under frozen time.
6. **Browser capture** — stable viewport/DPR, network allow/blocklist, screenshots, DOM bounding boxes and console/network logs.

Each slice must have deterministic reset, no network path to production and no real Telegram API side effects. Keep synthetic fixtures immutable during capture unless the scenario explicitly tests a mutation; reset before every test.

## 7. Required fixture manifest contract

A future fixture manifest should declare, at minimum:

```yaml
fixture_version: 1
environment: local-only
clock:
  now: "2026-12-30T12:00:00Z"
identities:
  - key: user_regular
    app_role: user
    nickname: "FixtureBuilder"
    telegram_username: null
territories:
  - key: territory_normal_owned
    status: approved
    is_government: false
    owner: user_owner
    managers: [user_manager]
    residents: [user_resident]
screens:
  - core_screen: "01"
    state: map-ready
    fixture: map_default
  - core_screen: "02"
    state: normal-territory-with-reply
    fixture: territory_normal_owned
```

This is an illustrative schema only. The exact manifest format and fixture runner remain undecided.

## 8. Implementation gates and stop conditions

Before E3/E4/E5:
- local Worker and local D1 must be proven isolated;
- frontend endpoints must be explicitly local and fail closed;
- no production secrets, IDs, map assets or Telegram API credentials may be present;
- test auth must be impossible to activate in production;
- network audit must show zero production requests;
- fixtures must reset local D1 only;
- browser runner and target Telegram Android WebView process must be documented;
- capture metadata must match `VISUAL_REGRESSION_BASELINE.md`.

Stop immediately if:
- any request reaches production Worker, D1, map-assets or Telegram Bot API;
- a fixture requires a real user/account or real production media;
- test auth can leak into production;
- local reset can reach remote data;
- a proposed fixture requires changing existing UI behavior or role rules.

## 9. Next step

The next safe documentation task is a route-to-fixture dependency map: list the exact frontend API calls used by each Core Screen, their Worker handlers, initializer dependencies and minimum D1 tables. That map will allow the isolated QA proposal to be evaluated against real code before any local runtime is implemented.

## 10. Source snapshot

All source/test evidence in this document was inspected on `docs/voxygen-visual-upgrade-blueprint` at the reconciled code-bearing source head `e84c700f96be71b495021f10e9f9ebd9c147c420` (before the documentation commit that adds this file). Re-fetch the source before implementation because this branch may advance.
