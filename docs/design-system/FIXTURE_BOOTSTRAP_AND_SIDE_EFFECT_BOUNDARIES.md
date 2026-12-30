# Fixture Bootstrap & Side-Effect Boundaries

Дата аудита: 30 декабря 2026  
Статус: архитектурная спецификация для будущего isolated QA. **Никакой runtime, конфигурация или application code не менялись.**

## 1. Ключевой вывод


Related implementation contract: [QA_02_LOCAL_WORKER_AND_D1_BOOTSTRAP_CONTRACT.md](./QA_02_LOCAL_WORKER_AND_D1_BOOTSTRAP_CONTRACT.md) consolidates the isolated Worker config, local D1 lifecycle, initializer sequence, schema verifier and reset/seed gates. This file remains the detailed source audit for migration and route side effects.


Визуальный QA Voxygen нельзя безопасно строить как «запустить Worker и подставить тестовые ответы». Даже некоторые GET-маршруты изменяют D1, а изображения и уведомления используют Telegram Bot API.

Надёжная схема должна иметь четыре независимых слоя:
1. base D1 schema;
2. актуальные versioned initializers/migrations;
3. синтетические fixtures, загружаемые только после инициализации;
4. локальные адаптеры для Telegram/media/notifications/scheduler, закрытые от production.

Все операции — на disposable local D1. Production D1, secrets, Telegram Bot API и production map storage не должны быть доступны из QA процесса.

## 2. Исправнение важного нюанса bootstrap

Проверенный `bot/schema.sql` (blob `d8e986266d203f950dede56d20ddf7fc189cbcc9`) содержит только базовый bootstrap:
- `territories`;
- `users`;
- `recruitment`;
- `inspectors`.

Это **не полная актуальная схема**. Но текущая `initializeWorldTables` миграция предполагает существование базовых `territories` и `users` таблиц, а часть последующих SQL-операций также использует `inspectors`. Поэтому правильная будущая последовательность — не «schema.sql или initializers», а **base schema.sql → current initializers/migrations → fixtures**.

Ранее сформулированное ограничение «не использовать schema.sql отдельно» сохраняется: schema.sql нельзя считать полным bootstrap и нельзя использовать вместо миграций.

## 3. Предлагаемый bootstrap order

Для свежей disposable local D1:

1. Создать отдельную локальную базу. Не использовать remote D1 binding.
2. Применить `bot/schema.sql` как базовую схему для исходных таблиц.
3. Создать initialization factory через `createDatabaseInitialization({ cleanupCustomizationCategories })`, используя только локальный D1.
4. Выполнить `ensureWorldTables(env)`.
   - Она вызывает world migration;
   - world migration вызывает `ensureManagerChangeTables` и `ensureUserDirectoryTable`;
   - `cleanupCustomizationCategories` запускается внутри world migration.
5. Выполнить `ensureRecruitmentTable(env)`.
6. Выполнить `ensureMapSettingsTable(env)`.
7. Выполнить `ensureUserPreferenceTables(env)` — она повторно гарантирует world initializer и создаёт preferences.
8. Выполнить `ensureGlobalSettingsTable(env)`.
9. Выполнить `ensureEventsTables(env)` — она также гарантирует world initializer.
10. Проверить таблицы, индексы, triggers, schema version и обязательные колонки.
11. Только после успешной проверки загрузить synthetic fixtures.
12. Сохранить deterministic seed/reset manifest.

`ensureApprovalSessionsTable` не требуется для базового read-only visual capture Core Screens 01–05. Её включать только в отдельные сценарии создания/approval территории.

Важно: factory кеширует promises по объекту `env`. В тестах с новым DB instance создавайте новый env wrapper, чтобы не переиспользовать cache, привязанный к другому экземпляру.

## 4. Schema inventory

### 4.1 Base bootstrap tables

| Таблица | Источник | Назначение |
|---|---|---|
| `territories` | `bot/schema.sql` | территории и их базовые поля |
| `users` | `bot/schema.sql` | пользовательские записи и Minecraft nickname |
| `recruitment` | `bot/schema.sql`, затем versioned recruitment migration | параметры набора |
| `inspectors` | `bot/schema.sql`, также поддерживается world migration | список инспекторов |

### 4.2 World migration tables

Извлечены из `CREATE TABLE IF NOT EXISTS` в `bot/src/db/migrations/world-schema.js`:

`voxygen_schema_meta`, `pre_registered_users`, `ratings`, `comments`, `screenshots`, `screenshot_media_messages`, `inspector_ratings`, `city_memberships`, `city_memberships_multi` (migration staging), `territory_managers`, `city_invites`, `customization_categories`, `customization_items`, `user_currency`, `city_treasury`, `financial_operations`, `customization_discounts`, `visual_discount_operations`, `territory_awards`, `telegram_award_packs`, `telegram_award_pack_stickers`, `user_items`, `city_customization`, `comment_replies`, `city_items`, `gem_spend_log`, `achievement_awards`, `inspectors`, `account_deletion_locks`.

Некоторые таблицы могут уже существовать из base schema; initializer использует `IF NOT EXISTS` и последующие migrations. `city_memberships_multi` — временная staging table для миграции старого ключа членства, а не fixture entity.

### 4.3 Other initializer tables

| Initializer | Таблицы |
|---|---|
| manager/account | `manager_change_requests`, `manager_change_votes`, `account_deletion_locks`, `territory_approval_sessions`, `user_directory` |
| user preferences | `user_preferences`, `territory_notification_preferences` |
| global settings | `theme_access_settings`, `global_setting_overrides` |
| map settings | `app_settings` |
| events | `events`, `event_reminders`, `event_create_requests`, `bank_transactions` |

`account_deletion_locks` создаётся manager/account initializer и также фигурирует в world schema; повторное создание идемпотентно.

### 4.4 Important version values

Source snapshot confirms:
- world schema: `2026-12-v47`;
- recruitment schema: `2026-10-v25`.

The current v47 world migration also creates `screenshot_media_messages` and adds reply-author nickname snapshots; screenshot media references are used for Telegram storage/moderation-message cleanup. Treat those message coordinates as external side-effect state: fixtures must be synthetic, and local adapters must capture delete/edit operations rather than contacting Telegram.

Не хардкодить эти значения в тестовом runner как единственный критерий успешности. Читать version rows из local D1 после вызова актуальных initializers и сверять с текущим source.

## 5. Migration side effects — why the database must be disposable

World migration does more than create tables:
- splits inspector/main-inspector ratings out of `ratings` into `inspector_ratings`, then removes those role rows from `ratings`;
- deduplicates inspector ratings and creates a unique index;
- backfills `author_mc_nickname` for existing comments and screenshots from users;
- migrates legacy single-territory membership primary key to composite `(telegram_id, territory_id)`, with a staging table;
- normalizes duplicate pending city invites to cancelled before unique indexes are created;
- adds multiple deletion-lock triggers and indexes;
- calls `cleanupCustomizationCategories(env)`.

The injected category cleanup removes categories that have no active visual item and compacts category sort order. This is a data mutation. Do not run current initializers against any shared or production-like database. Use a disposable empty local DB, then seed fixtures after migrations.

## 6. Route side-effect classification

The following table is based on inspected service implementations, not HTTP method naming alone.

| Route / flow | Read/write classification | Observed side effect | QA rule |
|---|---|---|---|
| `GET /api/territories` | read after initializer | world/recruitment initializers may migrate schema; read aggregates territory, membership, scores, reviews, screenshots and awards | local D1 only; seed all joined tables |
| `GET /api/map` | read after initializer | map settings table initializer; map assets served from a separate fixed map base | local map fixture server; block production map base |
| `GET /api/faq` | read after initializer | app_settings initializer | local D1 only |
| `GET /api/comments` | read after initializer | world initializer | seed nickname snapshots and replies |
| `GET /api/screenshots` | read after initializer | world initializer | seed metadata; image endpoint separately requires media adapter |
| `GET /api/screenshots/{id}` | external media read | calls Telegram `getFile` then Telegram file download | never use production Telegram; local media stub/fixture |
| `GET /api/telegram-sticker` | external media read | sticker delivery path uses Telegram metadata/file APIs | local sticker adapter or synthetic local asset |
| `GET /api/events` | **read + D1 write** | calls `purgeExpiredEvents`, which removes old events and associated reminder state | freeze clock; use disposable DB; seed only test events |
| `GET /api/treasury` | **read + D1 write** | inserts missing zero-balance `city_treasury` and `user_currency` rows | disposable DB; seed explicit balances and inspect after request |
| `GET /api/user-settings` | read after initializer | world, user preference and global settings initializers | local D1; seed preference rows |
| `GET /api/customization` | read after initializer | world initializer | local D1; seed catalogue, categories, ownership and equipped states |
| `POST /api/ratings` | write | creates/updates user rating with cooldown rules | disposable DB, deterministic clock, no production |
| `POST /api/comments*` | write + possible notification | creates/edits/deletes review or reply; create/reply can send Telegram notification | stub Telegram; local DB only |
| `POST /api/screenshots` | write + Telegram media + notifications | uploads media to Telegram, stores file IDs; pending approval sends manager messages; direct approval may notify subscribers | do not execute in screenshot baseline; local media/notification adapter required |
| `POST /api/events`, `PATCH/DELETE /api/events` | write + possible notification | event writes, reminder schedule changes, create may notify subscribers | local clock, local DB, no Telegram/cron |
| `POST /api/events/reminder` | write | creates/deletes reminder rows | disposable DB, frozen clock |
| treasury deposit/donate/withdraw | financial write + notification | changes user/city balances and financial_operations, then may notify managers | excluded from visual baseline; synthetic local transactions only |
| customization purchase/admin write | catalogue/financial write | mutates ownership/catalogue/balance and may notify banker | exclude from baseline; local-only adapter |

### 6.1 Event GET cleanup

The events feed calls `purgeExpiredEvents(env, now)` before selecting rows. Therefore an event feed screenshot can mutate fixture state. The runner must freeze time and seed events consistently. For a read-only screenshot, prefer a dedicated seeded DB snapshot and discard it after capture.

### 6.2 Treasury GET seeding

The treasury read handler inserts missing zero-value rows before selecting balances. This is a side effect even when the user only opens the profile. Seed the rows deliberately or treat each capture DB as disposable.

### 6.3 Telegram-backed media

Screenshot and award sticker images are not ordinary local static resources in the current production flow. Screenshot image GET obtains Telegram file metadata and downloads the file; sticker delivery also has Telegram dependencies. A local Worker with production token would still reach Telegram. This must be replaced with a local-only media adapter or local fixture assets, without changing production behavior.

## 7. Side-effect adapter matrix

| Adapter | Current production dependency | Local QA requirement |
|---|---|---|
| Auth | Telegram init data verification | deterministic synthetic auth only in local build; production must reject fixture auth |
| Telegram Bot API | `api.telegram.org` | default-deny network; fake methods with deterministic responses |
| Telegram multipart | `sendPhoto` and related upload calls | accept synthetic file in local memory; no external upload |
| Telegram file delivery | `getFile` + file download | serve local synthetic image/sticker assets |
| Notifications | managers, residents, inspectors, event subscribers, banker | record to local in-memory/outbox sink; no sends |
| Scheduler/cron | Worker scheduled handler and one-minute cron in Wrangler config | no cron registration/execution; fake clock and direct service tests only |
| Map storage | fixed map asset base / GitHub Releases-backed assets | local manifest, preview, tiles and network blocklist |
| Treasury | D1 balances and financial operations | synthetic balances; mutations isolated and resettable |
| Achievement evaluator | territory metrics and user/territory visual state | deterministic local data; notification adapter stubbed |

A stub is valid only if it is injected/selected in the local test profile and cannot be enabled by request headers or client-provided role flags in production.

## 8. Suggested fixture phases

1. **Base schema** — schema.sql applied to empty local D1; verify four base tables.
2. **Migration bootstrap** — run all applicable initializers; verify schema versions, expected columns, indexes and triggers.
3. **Core read fixture** — territories, users, managers, memberships, inspectors, ratings, comments/replies, screenshot metadata, awards and recruitment.
4. **Profile/visual fixture** — preferences, global settings, user currency, city treasury, catalogue, categories, user items, city customization.
5. **Events fixture** — events, reminders and notification preferences under frozen time.
6. **Media fixture** — local screenshot/award assets mapped to synthetic IDs.
7. **Role matrix** — verify application role × territory relationship × government flag without changing authorization rules.
8. **Capture snapshots** — create immutable per-screen DB snapshots; discard each after capture or restore from clean seed.

## 9. Stop conditions

Stop before any request if:
- local DB binding cannot be positively identified;
- base schema is applied to an existing/non-empty database;
- current initializers or migration version differ from source snapshot and have not been re-audited;
- category cleanup or another initializer could reach non-disposable data;
- a Telegram/media request can leave the local runtime;
- cron/scheduler can run;
- an event GET can purge anything outside disposable fixture data;
- a treasury GET can mutate shared data;
- frontend can fall back to production API/map assets;
- test auth can be activated in production.

## 10. Verified source snapshot

Branch: `docs/voxygen-visual-upgrade-blueprint`  
Code-bearing source baseline: reconciled PR #285 source snapshot `e84c700f96be71b495021f10e9f9ebd9c147c420`.

| Source | Blob SHA |
|---|---|
| `bot/schema.sql` | `d8e986266d203f950dede56d20ddf7fc189cbcc9` |
| `bot/src/db/initialization.js` | `5673717aa637c540c93a2c1d128f6cb849528755` |
| `bot/src/db/migrations/world-schema.js` | `2d657e0dacead52b05b17a61c1bb6e9f7895e465` |
| `bot/src/db/migrations/recruitment-schema.js` | `7b0561bfdbcea51c78f50d13d9662054eaaafac1` |
| `bot/src/db/initializers/account-and-territory.js` | `744f257268441f86868f2ea0452b0437f46d4a4e` |
| `bot/src/db/initializers/user-preferences.js` | `29a2741d6db4a923fd485611cb8d47498366c10a` |
| `bot/src/db/initializers/global-settings.js` | `c0edaeb9b3987b5f3d662204fdfdcbe70f12b0fe` |
| `bot/src/db/initializers/map-settings.js` | `b4360c33d68f3f2a1255f9d80bd249304fe04276` |
| `bot/src/db/initializers/events-schema.js` | `127c506f4039d06f1feb6052e8abd157c10ab9e4` |
| `bot/src/features/customization/category-maintenance.js` | `347879984b142a2fa3d7a7011d210655e63d50b8` |
| `bot/src/telegram/api.js` | `ef402252b7f85f5b448b0455336441d7692aac46` |
| `bot/src/telegram/notifications.js` | `55dbac314cfc6b8bdc506bb4822b6e35832b4c9d` |
| `bot/src/features/events/service.js` | `3e9af0387b07f58f54cad6fbf5d4aa77901ef091` |
| `bot/src/features/territories/screenshots-service.js` | `315797f05d82e6ead239596a95a17440ffe342ff` |
| `bot/src/features/territories/screenshot-media-service.js` | `bb8e5f449ef072d73fa50051c4fa3e39685a7e08` |
| `bot/src/features/treasury/service.js` | `6f06acae443296036c1fef52368c92db6858161f` |

Re-fetch source before implementation. This document does not claim that isolated QA is ready or that runtime tests have run.

## 11. Auth and scheduler contract

For the local identity, Telegram and cron isolation requirements, see [AUTH_TELEGRAM_SCHEDULER_ISOLATION_CONTRACT.md](./AUTH_TELEGRAM_SCHEDULER_ISOLATION_CONTRACT.md). The route/media side-effect matrix above is not sufficient by itself: the current Worker composition binds real Telegram helpers and exports a scheduled handler.
