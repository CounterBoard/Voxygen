# QA-2 — Local Worker & Disposable D1 Bootstrap Contract

Дата: 30 декабря 2026  
Статус: architecture contract / documentation only. **No Worker source, Wrangler config, database, migrations, secrets, dependencies or runtime were changed.**

## 1. Purpose

Define the isolated backend and database foundation required by the future visual-QA runtime.

QA-2 has four goals:
1. run the Worker only against a disposable local D1 database;
2. bootstrap that database from the current base schema and current initialization code;
3. prevent production deployment configuration, remote D1 and scheduled execution from entering the QA process;
4. expose a local-only bootstrap lifecycle that can be reset and verified deterministically.

QA-2 does **not** make Telegram, media, GitHub or notification integrations safe. Those are QA-3 and QA-5 boundaries. Until they are implemented and independently verified, local Worker routes with external side effects must not be used for browser captures.

This is a proposal, not implementation authorization.

## 2. Verified source baseline

The following source files were re-fetched from branch `docs/voxygen-visual-upgrade-blueprint`:

| Source | Current verified blob SHA | Relevant fact |
|---|---|---|
| `bot/wrangler.toml` | `541f0c8a621bd02a35155381724a98fb0c35c101` | production Worker name, production D1 binding and one-minute cron |
| `bot/src/worker.js` | `388f9b1ac80e492c5dd66982435daacce7eca3b1` | production composition root exports both `fetch` and `scheduled` |
| `bot/src/db/initialization.js` | `5673717aa637c540c93a2c1d128f6cb849528755` | current initialization factory and per-env promise caches |
| `bot/schema.sql` | `d8e986266d203f950dede56d20ddf7fc189cbcc9` | partial base schema only |
| `bot/src/db/migrations/world-schema.js` | `2d657e0dacead52b05b17a61c1bb6e9f7895e465` | versioned world migration with historical data mutations |
| `bot/src/db/migrations/recruitment-schema.js` | `7b0561bfdbcea51c78f50d13d9662054eaaafac1` | versioned recruitment migration |
| `bot/src/db/initializers/account-and-territory.js` | `744f257268441f86868f2ea0452b0437f46d4a4e` | account/manager tables and deletion-lock triggers |
| `bot/src/db/initializers/events-schema.js` | `127c506f4039d06f1feb6052e8abd157c10ab9e4` | events/reminders/request tables and triggers |
| `bot/src/db/initializers/map-settings.js` | `b4360c33d68f3f2a1255f9d80bd249304fe04276` | app_settings initializer |
| `bot/src/db/initializers/user-preferences.js` | `29a2741d6db4a923fd485611cb8d47498366c10a` | user and territory notification preference tables |
| `bot/src/db/initializers/global-settings.js` | `c0edaeb9b3987b5f3d662204fdfdcbe70f12b0fe` | global theme/setting tables |
| `package.json` | `8286e037c5f71831506189822a3caedc7f789d8e` | Wrangler is not a declared project dependency |

Re-fetch all source before implementation. These hashes are an audit snapshot, not permanent implementation pins.

### 2.1 Revalidation after current-main reconciliation

The refreshed source snapshot is the reconciled PR #285 code-bearing head `e84c700f96be71b495021f10e9f9ebd9c147c420`. World schema is now v47 (not v45); the current events initializer and Worker entrypoint hashes above replace the older snapshot. World v47 adds screenshot media-message tracking, reply-author nickname snapshots and migration/trigger changes. Bootstrap must therefore apply the current migration code from this exact source rather than copying an old schema version or table list.

The production Wrangler config still contains the production D1 binding and a one-minute cron. It is not a local-QA config and must never be used for local reset/bootstrap commands. A future QA config must explicitly bind disposable local D1 and omit scheduled triggers.

## 3. Production configuration must remain untouched

Current `bot/wrangler.toml` includes:
- Worker name `voxygen`;
- entrypoint `./src/worker.js`;
- D1 binding `DB` with production database ID `1d7fb0f9-60ef-4afd-b10b-46cd572d2a25`;
- GitHub repository/release variables for map storage;
- cron `* * * * *`.

This file is a production deployment target. It must not be copied and then casually edited for visual QA, and no QA command may invoke it implicitly.

### Required future separation

Proposed local-only files:
- `bot/wrangler.visual-qa.toml` — dedicated local runtime config;
- `bot/src/qa/worker.js` — local-only Worker entrypoint;
- a local bootstrap/reset script or equivalent deterministic orchestration.

These are proposed names, not existing files.

The QA config must:
- use a distinct Worker name, e.g. `voxygen-visual-qa`;
- point only to the local QA entrypoint;
- bind only a local D1 database;
- use a unique local database identifier, never the production D1 ID;
- explicitly avoid remote D1 mode;
- contain no production secrets;
- contain no production GitHub map-storage variables unless a later isolated stub requires a non-secret local value;
- contain **no `[triggers].crons` section**;
- contain no deployment-only configuration that is unnecessary for local capture.

Do not add `remote = true`, `--remote`, or any remote database command to QA scripts. Do not run `wrangler deploy` from the QA configuration.

The exact Wrangler schema and local D1 command syntax must be checked against the pinned Wrangler version at implementation time. The repository currently does not pin Wrangler as a project dependency; CI uses an explicitly versioned `npx wrangler` command. QA runtime should use a pinned, reproducible CLI version rather than an unbounded latest version.

## 4. Worker entrypoint and scheduler boundary

### 4.1 Current production export

The production Worker default export in `bot/src/worker.js` contains:
- `fetch(request, env, ctx)` — API router;
- `scheduled(controller, env, ctx)` — calls the scheduled handler.

The scheduled handler currently performs event reminder delivery, expired event purge, manager-change request expiry and pending invite notification delivery.

### 4.2 QA entrypoint contract

The future QA entrypoint must export only the HTTP fetch handler. It must not export or register a `scheduled` handler.

A thin wrapper around the production HTTP handler is **not an acceptable isolated QA composition**. The production module binds real Telegram helpers at module initialization; wrapping its `fetch` export does not replace those dependencies. The QA entrypoint must be built on the explicit shared composition seam specified in `QA_03_TELEGRAM_MEDIA_NOTIFICATION_ADAPTER_CONTRACT.md`, with local dependencies supplied directly and no import/fallback to production Telegram transport. Until that seam exists, QA-2 config/bootstrap work does not make Worker routes safe for browser capture.

### 4.3 Scheduler acceptance

- no cron declaration in QA Wrangler config;
- no `scheduled` export from the QA entrypoint;
- no manual scheduled-handler dispatch in the browser capture runner;
- no scheduled job or background process started by QA scripts;
- event feed captures use frozen time and disposable seeded data;
- reminder delivery is not triggered during screenshot capture.

A test must inspect the QA entrypoint/config and verify that the scheduled handler is absent, rather than relying only on a developer remembering not to run cron.

## 4.4 Handler-level initialization and request mutation findings

QA-3 §7.4.1 records the current handler audit for Core Screens 01–05. Bootstrap must account for these exact behaviors:

- `GET /api/territories` invokes both world and recruitment initializers. The handler itself is a SELECT-oriented read after initialization; the initializers can run DDL and migration/reconciliation DML.
- `GET /api/comments` and `GET /api/screenshots` invoke world initialization before metadata reads.
- `GET /api/user-settings` invokes world/preferences/global-settings initialization, inserts a default preference row, and may normalize a now-unavailable theme by updating the preference.
- `GET /api/me` invokes world initialization and may update Telegram username snapshots, repair orphaned ownership, and schedule an external Minecraft skin refresh.
- `GET /api/customization` invokes world initialization, inserts missing user currency/city treasury rows, runs category cleanup, and may initialize a missing city marker.
- `GET /api/events` purges expired events/reminders before returning data.
- `GET /api/screenshots/:id` can fetch Telegram media when the cached image is absent.

Therefore, the QA bootstrap sequence is mandatory: create disposable D1 → run current initializers/migrations explicitly → verify exact schema version and required tables/columns/indexes/triggers → seed fixtures → snapshot row counts → start QA Worker with request-time initialization counters/guards enabled. A baseline screenshot route must not be the first operation to initialize schema or repair fixture state.

The initializer cache is keyed by the `env` object in WeakMaps. Tests that need a fresh initialization lifecycle must use a genuinely fresh disposable DB and a deliberate env object; do not assume wrapping the same DB binding creates isolation. After bootstrap, unexpected DDL/DML on designated read-only route tests must fail.

## 4.5 Legacy map cleanup during bootstrap

The current `GET/HEAD /api/map` handler calls `cleanupLegacyMapStorage`, which deletes obsolete keys from `app_settings`, then retrieves the published asset through an upstream fetch that follows redirects. This is not a read-only route.

For disposable D1, execute any required legacy cleanup only as an explicit named bootstrap/migration step, record before/after key counts, then seed local map fixture metadata. The QA Worker must use a separate local map-read adapter or omit the route entirely. Do not call the production map reader from QA, and do not rely on browser request interception to block its Worker-side fetch.

## 5. Disposable local D1 lifecycle

The QA database must be disposable and independent from all shared/production data.

Required lifecycle:

1. Create a fresh local D1 state directory or a uniquely named disposable local database.
2. Confirm that the runtime is using local D1 mode and that no remote binding is configured.
3. Apply the base schema from `bot/schema.sql`.
4. Run the current initialization coordinator through a dedicated local bootstrap harness bound only to the disposable local D1. Do not start a browser-facing QA Worker yet: its runnable entrypoint depends on the QA-3 composition seam.
5. Verify schema structure, indexes, triggers and version rows against the current source definitions.
6. Seed synthetic fixture packs only after successful initialization and schema verification.
7. After QA-3 provides the explicit local composition, start the QA Worker with the QA-only entrypoint/config and verify its D1 binding again before any browser route is used.
8. Run only the bootstrap/integration checks authorized by the completed gates; browser visual capture remains blocked until QA-1 through QA-6 have passed.
9. Stop the local Worker.
10. Destroy/reset the disposable local database state; do not reuse an unknown or partially initialized database.

A failed bootstrap must stop the run. Do not continue with a partially migrated database and do not silently repair it by applying ad hoc SQL.

### 5.1 Base schema is not the full schema

Current `bot/schema.sql` creates only:
- `territories`;
- `users`;
- `recruitment`;
- `inspectors`.

It is a required base for the current migration sequence, but it is not the current complete schema. Do not seed fixtures directly after applying this file and do not use it as a replacement for migrations.

### 5.2 Initialization order

Use the current `createDatabaseInitialization({ cleanupCustomizationCategories })` factory from `bot/src/db/initialization.js`.

For a fresh local database, the documented order is:

1. `ensureWorldTables(env)`;
2. `ensureRecruitmentTable(env)`;
3. `ensureMapSettingsTable(env)`;
4. `ensureUserPreferenceTables(env)`;
5. `ensureGlobalSettingsTable(env)`;
6. `ensureEventsTables(env)`;
7. verify schema and seed fixtures.

The world initializer internally calls `ensureManagerChangeTables` and `ensureUserDirectoryTable`. The user-preference initializer calls `ensureWorldTables` again; the factory caches initialization promises per env object. Events initialization also ensures world tables.

`ensureApprovalSessionsTable(env)` is not part of the minimal Core Screens 01–05 read-oriented bootstrap sequence. Include it only in a dedicated territory-approval scenario, after reviewing its cleanup/uniqueness behavior.

The cleanup callback must be the current `cleanupCustomizationCategories` implementation, not a no-op substituted to make fixtures easier. Its data mutation is one reason the DB must be disposable.

### 5.3 Initialization cache isolation

The initialization factory uses WeakMap caches keyed by the exact `env` object. When tests create a new D1 database instance, they must also create a fresh env wrapper object. Reusing the same env object across different DB instances can reuse cached initialization promises and invalidate the test.

## 6. Schema verification contract

Do not rely only on a successful Worker startup or HTTP 200 response.

After initialization, a local verifier must inspect D1 metadata and confirm:

### Required table groups

- base: `territories`, `users`, `recruitment`, `inspectors`;
- world: `ratings`, `inspector_ratings`, `comments`, `screenshots`, `city_memberships`, `territory_managers`, `city_invites`, customization/catalogue and currency/treasury tables, awards, user items and comment replies;
- account/territory: `manager_change_requests`, `manager_change_votes`, `account_deletion_locks`, `user_directory`;
- preferences: `user_preferences`, `territory_notification_preferences`;
- global/map settings: `theme_access_settings`, `global_setting_overrides`, `app_settings`;
- events: `events`, `event_reminders`, `event_create_requests`, and the event-related tables created by the current initializer.

The exact required inventory must be generated from the current source during implementation, not copied blindly from this summary. Some feature tables are created by the world migration; some are lazily initialized by feature routes. If a route requires a table not in the minimal initialization sequence, either include its actual initializer in the fixture bootstrap or explicitly exclude that route from the capture pack.

### Metadata checks

- required columns are present, including migration-added columns;
- expected indexes exist;
- deletion-lock and other required triggers exist;
- no unexpected fixture or production data exists before seeding;
- world and recruitment schema version rows exist and match the versions produced by the current source;
- foreign-key checks report no violations after fixture seeding.

The current source snapshot defines `WORLD_SCHEMA_VERSION = 2026-12-v47` and `RECRUITMENT_SCHEMA_VERSION = 2026-10-v25`. These are observations for this commit, not timeless constants. Read version rows from local D1 and compare them with the current source/version definitions on every implementation run.

## 7. Why migrations must only run on a disposable database

The current world migration has data-changing behavior, not only table creation. The audited implementation includes:
- moving inspector/main-inspector rating rows from `ratings` into `inspector_ratings`;
- deduplicating inspector ratings;
- backfilling author nickname snapshots for comments and screenshots;
- migrating legacy city membership keys to composite membership identity;
- normalizing duplicate pending city invites before unique indexes;
- creating deletion-lock triggers and indexes;
- invoking customization category cleanup, which can remove unused categories and compact sort order.

These operations are expected production migrations, but they must never be exercised against a shared database as part of visual-QA bootstrap. Use an empty disposable local D1 only.

## 8. Local reset and seed boundaries

### Reset

The reset command must:
- require an explicit local QA profile;
- identify a dedicated QA persistence directory/database;
- reject any config containing the production D1 ID;
- reject remote mode;
- stop the local Worker before reset;
- remove only the known QA state path;
- refuse to delete an arbitrary or user-supplied path;
- recreate the DB from a clean state and rerun bootstrap;
- print the selected config path and local DB identity in a sanitized summary.

Do not make a reset command that accepts an unrestricted filesystem path. Do not use a production DB name as a target.

### Seed

Fixtures must:
- be synthetic and deterministic;
- use reserved fake numeric Telegram IDs, not real account identifiers;
- include no real Telegram usernames, init data, BOT_TOKEN, personal screenshots or financial records;
- declare fixture version and expected schema version;
- use fixed timestamps or a controlled clock;
- be loaded only after migrations and schema checks;
- be idempotent or run only after a clean reset;
- be isolated by fixture pack so one screen does not depend on unrelated test data.

The seed runner must never import a production dump or connect to a production binding.

## 9. External side effects remain blocked pending QA-3 / QA-5

The current production Worker imports real Telegram helpers from `bot/src/telegram/api.js` and binds them into service factories. It also has routes that can perform Telegram-backed media reads, uploads, notifications and other external operations.

Therefore QA-2 acceptance does not permit all routes to be used.

Before QA-3:
- do not run screenshot upload, moderation, delete, comment/reply notification, event notification, invite, manager-change, award/sticker or other Telegram-dependent flows;
- do not provide a production BOT_TOKEN;
- do not assume a fake token blocks network calls;
- do not allow arbitrary external egress from the local Worker process.

Before QA-5:
- do not rely on production map-assets or GitHub Releases-backed media;
- use no production map storage requests in visual captures.

A default-deny egress boundary must exist outside or around the Worker runtime until deterministic local adapters are complete. If the environment cannot prove this, the corresponding route is excluded and the capture is blocked.

## 10. Proposed local command lifecycle

The following commands are conceptual, not verified executable commands or existing npm scripts:

- create a fresh, explicitly identified disposable local D1 state using the dedicated local config; do not start a browser-facing Worker yet;
- apply `bot/schema.sql` to local D1 only;
- invoke the local bootstrap harness and current initialization coordinator;
- verify schema, indexes, triggers and version rows against the current source;
- seed the requested synthetic fixture pack only after verification;
- after QA-3 provides the QA composition seam, start the fetch-only QA Worker and re-verify its local D1 binding;
- run browser capture only after QA-1 through QA-6 acceptance gates pass;
- stop Worker and reset only the known disposable QA state.

A future implementation may use the pinned Wrangler CLI for local D1 execution and `wrangler dev`. Exact command flags, config path behavior and persistence directory must be validated against the pinned Wrangler version before they are committed to scripts.

Explicitly forbidden in QA scripts:
- `wrangler deploy`;
- `wrangler d1 execute ... --remote`;
- `wrangler dev --remote`;
- production `bot/wrangler.toml`;
- commands that use the production D1 database ID;
- unbounded `npx wrangler@latest`.

## 11. QA-2 acceptance matrix

| ID | Check | Expected result |
|---|---|---|
| W-01 | QA config is selected explicitly | no implicit production config |
| W-02 | QA config D1 binding | local-only DB identity, no production ID |
| W-03 | remote D1 mode | absent/false; startup guard rejects remote |
| W-04 | production config | unchanged and never referenced by QA command |
| W-05 | cron config | no cron section |
| W-06 | QA Worker exports | fetch only; no scheduled handler |
| W-07 | production Worker exports | unchanged |
| D-01 | fresh local DB | base schema applies successfully |
| D-02 | current initializer sequence | all required initializers complete |
| D-03 | schema inventory | required tables/columns/indexes/triggers verified |
| D-04 | version rows | match current source definitions |
| D-05 | initialization cache | new DB uses new env wrapper/factory context |
| D-06 | fixture order | seed runs only after successful schema verification |
| D-07 | reset | deletes only dedicated QA state |
| D-08 | failed migration | run aborts; no partial-state capture |
| S-01 | scheduled handler | not exported or invoked |
| S-02 | external integrations | excluded until QA-3/QA-5 and egress isolation pass |
| S-03 | production data | no production reads or writes |

### Negative tests

The implementation must prove that:
- production D1 ID injected into QA config is rejected;
- a remote D1 binding is rejected;
- production Wrangler config path is rejected by QA scripts;
- QA reset refuses an unknown path or non-QA DB identity;
- QA entrypoint does not expose `scheduled`;
- an initializer failure prevents fixture seeding and capture;
- a missing required table/column/index/trigger prevents capture;
- a fixture pack with non-synthetic identity fields is rejected;
- a request to an external integration is blocked or recorded as a hard failure.

## 12. Implementation sequence (only after separate approval)

Recommended small PR sequence:

### QA-2A — Dedicated local Worker/D1 configuration
- add the isolated Wrangler config with a disposable local D1 binding and no cron;
- add a local-only bootstrap/verifier harness that targets only the disposable D1;
- define the future QA entrypoint location, but do not wire it to the production Worker fetch export;
- complete the executable browser-facing QA entrypoint only after the QA-3 shared composition seam is available;
- no production config changes;
- tests verify local binding, absence of cron and absence of scheduled export once the QA-3 entrypoint exists.

### QA-2B — Disposable D1 bootstrap and verifier
- add deterministic local bootstrap/reset orchestration;
- apply base schema then current initialization factory;
- add schema metadata verification;
- add negative tests for remote/production targets and partial migration failure.

### QA-2C — Fixture seed boundary
- add synthetic fixture pack contract and version manifest;
- seed only after successful bootstrap/verification;
- add deterministic reset and integrity checks.

These PRs must remain independent from UI implementation. They must not alter production Worker behavior, database schema, API contracts, roles, permissions, financial/business logic or user data.

## 8.1 Administrative user-list read path and D1 side effects

The current `GET /api/admin/users` route is not a read-only fixture query. It runs verified-user owner repair, user-directory synchronization and legacy `status='removed'` cleanup before returning rows. Orphan-owner repair can reassign an approved territory only when the nickname has one unambiguous verified match, remove stale/current manager and membership rows, and reconcile the city's marker if the equipped marker is no longer usable. A distinct delayed-claim branch can bind an unowned approved territory and evaluate achievements; only that achievement path can conditionally create achievement inventory/award rows, initialize a marker and send a Telegram notification. Directory synchronization inserts missing auto-linked rows and updates directory metadata, while preserving manually linked nicknames. Legacy purge invokes the full account-relation cleanup path (including authored-history detachment, removal of account-owned relations/financial records and ratings, ownership handoff or explicit unowned state, and affected-marker reconciliation) before deleting the legacy user and directory row. The purge and directory sync do not themselves send Telegram messages.

The bootstrap must seed a fully consistent synthetic actor/ownership/directory state before any baseline request. Do not call the production admin-users handler as a fixture listing or bootstrap shortcut. Exercise orphan repair, delayed owner binding/achievement awards and legacy cleanup only in separate synthetic mutation tests with explicit D1 snapshots and a fake Telegram outbox.

## 13. Completion criteria and current status

QA-2 is complete only after code and execution evidence prove:
- the local D1 bootstrap/verifier runs with a dedicated local config and no production D1 ID or remote binding;
- after QA-3 composition is available, the QA Worker runs with a dedicated local config;
- the QA entrypoint does not register scheduled execution and is composed from explicit local adapters through the QA-3 seam, without importing or wrapping the production Telegram transport;
- a clean local DB can be bootstrapped from base schema plus current initializers;
- schema verification passes;
- synthetic fixture seeding and reset are deterministic;
- negative tests demonstrate fail-closed behavior;
- external integration routes remain blocked until QA-3/QA-5.

Current status:
- dedicated local Worker config: **not implemented**;
- QA-only Worker entrypoint: **not implemented** (blocked on QA-3 composition seam);
- local D1 bootstrap/reset: **not implemented**;
- schema verifier: **not implemented**;
- fixture seed runner: **not implemented**;
- scheduler exclusion: **not implemented**;
- external egress isolation: **not proven**;
- E3/E4/E5: **pending**.

**Conclusion:** QA-2 is documented but not implemented. No local Worker or D1 should be treated as available until the implementation and negative tests exist. No source, Wrangler config, dependency, database or production data was changed by this audit.
