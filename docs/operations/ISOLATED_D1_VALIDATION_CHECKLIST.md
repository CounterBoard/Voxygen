# Isolated Cloudflare D1 validation checklist

**Status:** prepared; not executed.  
**Related PR:** #283 — storage lifecycle audit.  
**Purpose:** define a safe, repeatable Cloudflare D1 validation pass without using production accounts as test fixtures.

## 1. Non-negotiable safety boundary

- Use a newly provisioned, isolated Cloudflare D1 database with synthetic fixtures only.
- Do not point any staging/local Worker configuration at the production database.
- Do not use the production D1 database as a migration test, even if its current tables appear empty.
- Do not run `wrangler d1 migrations apply`: this repository has no Wrangler `migrations_dir`; the Worker initialization coordinator owns schema setup.
- Do not run a production deploy, production migration, manual SQL mutation, or account deletion as part of this checklist.
- Keep staging database credentials/IDs and any Telegram identifiers out of public PR comments and logs.
- Stop immediately if the selected database binding cannot be positively identified as the isolated staging database.

## 2. Provisioning preflight (operator action; not authorized by this PR)

1. Create a separate D1 database in the intended Cloudflare account. Give it an unmistakable staging name, for example `voxygen-lifecycle-staging`.
2. Create a separate Wrangler configuration for a staging-only Worker. It must:
   - use a distinct Worker name;
   - bind `DB` to the newly created staging database ID;
   - not contain or inherit the production database ID;
   - use staging-only secrets and non-production Telegram/GitHub integrations;
   - avoid production routes, custom domains, queues, and scheduled triggers unless explicitly required and separately isolated.
3. Before any remote execution, inspect the resolved configuration and verify the Worker name and D1 binding against the Cloudflare dashboard.
4. Record the database name, Worker name, schema version before the test, configuration commit, operator and UTC start time in a restricted test record.
5. Populate only synthetic identities and content. Do not copy production user rows, Telegram IDs, secrets, or media references.

Provisioning and any remote Worker execution require separate operator approval. This document does not authorize either.

## 3. Baseline capture

Before the first Worker request, capture read-only results for:

- all tables and indexes from `sqlite_master`;
- `PRAGMA table_info` for the migration-sensitive tables;
- `PRAGMA foreign_key_check`;
- `voxygen_schema_meta` values, if the table exists;
- row counts and synthetic fixture identifiers for `users`, `user_directory`, `inspectors`, `territories`, `city_memberships`, `comments`, `comment_replies`, `screenshots`, `ratings`, `inspector_ratings`, and `account_deletion_locks`.

The baseline must represent the intended v45 starting state. A newly created empty database is useful for bootstrap testing but is not a substitute for the v45-to-v47 upgrade case.

## 4. Required v45-to-v47 synthetic fixture

Prepare a schema-compatible v45 database snapshot or construct a reviewed v45 fixture using the historical schema definitions. Include synthetic rows that cover:

- existing user and directory nickname sources;
- comments and screenshots with existing author nickname snapshots and with missing snapshots requiring backfill;
- replies whose author nickname must be backfilled;
- player ratings and legacy inspector/main-inspector ratings;
- city memberships using the deployed v45 primary-key shape;
- both deletion-lock update triggers in their old form;
- existing territory and manager references needed by those triggers;
- no real Telegram IDs, real media IDs, or production secrets.

Record the fixture's table definitions and row counts. The current SQLite integration test exercises the actual migration function, but its v45-shaped fixture is built from the current schema and then removes the v47 additions; it is not a byte-for-byte historical production dump. Preserve that distinction in test reports.

## 5. Migration execution and retry checks

Run the staging-only Worker against the staging D1 so the normal initialization coordinator invokes the world schema migration. Do not invoke a production Worker.

Verify:

1. The world schema marker advances from `2026-12-v45` to `2026-12-v47` only after successful initialization.
2. `screenshot_media_messages` and its index exist with the expected columns.
3. `comment_replies.author_mc_nickname` exists and expected author snapshots are populated.
4. Existing comments, screenshots, replies, memberships and player ratings are preserved.
5. Legacy inspector ratings are migrated/deduplicated according to the existing migration behavior.
6. Both replacement deletion-lock triggers exist and enforce the intended distinction: detaching an old locked ID is allowed, assigning a locked ID is blocked.
7. No unexpected rows are removed or reassigned.
8. A second initialization is idempotent and leaves schema/data unchanged.

Use before/after row counts and deterministic synthetic-row assertions, not only a successful HTTP response.

## 6. Interruption and recovery checks

In the isolated database only, test controlled failure points with a disposable copy or freshly recreated fixture:

- failure while replacing each deletion-lock trigger: the D1 batch must roll back and retain the old trigger;
- failure during checked legacy cleanup: the schema marker must remain v45;
- retry after each injected interruption: initialization must complete and reach v47 without data loss;
- interrupted city-membership staging states: exercise the documented recovery cases and confirm no membership row is lost or duplicated.

Never inject failures into production. Do not simulate recovery by manually advancing the schema marker.

### 6.1 What the current automated SQLite fixture does and does not prove

The current `tests/world-schema-v45-to-v47.integration.test.js` exercises the real migration function against an in-memory SQLite adapter. It currently verifies:

- rollback and retry for the `territories.requested_by_id` deletion-lock trigger replacement;
- rollback and retry for the `territory_managers.granted_by` deletion-lock trigger replacement;
- a checked legacy-cleanup interruption leaves the schema marker at v45, followed by a successful retry;
- nickname backfills and preservation of existing comments, screenshots, replies and city-membership rows;
- player-rating preservation, inspector-rating migration, and creation/columns of `screenshot_media_messages`.

It does **not** currently inject failures into `city_memberships_multi` staging/recovery states, and it does **not** explicitly run/assert a second initialization as an idempotency test. Those remain staging-validation requirements; do not describe them as covered by the current automated fixture. The fixture is also current-schema-derived rather than an exact historical v45 dump, as noted above.

## 7. Post-migration functional smoke tests

Using only synthetic accounts, verify:

- account directory/profile initialization;
- event creation, reminders and event idempotency;
- territory membership and manager-change initialization;
- territory approval-session initialization;
- comments, replies and screenshot reads;
- screenshot media reference creation/readback using non-production placeholders;
- ratings and inspector-rating reads;
- user preferences, global settings, recruitment and map settings.

Do not test Telegram message deletion against real chats. A staging bot/chat must be separately provisioned if external Telegram behavior is included.

## 8. Acceptance criteria

The staging pass is complete only when all of the following are true:

- The database and Worker are positively identified as isolated staging resources.
- The fixture and baseline are documented and contain synthetic data only.
- The v45-to-v47 migration completes and the version marker is correct.
- All migration-sensitive data and trigger assertions pass.
- Interruption/retry checks pass on disposable staging copies.
- A second initialization is idempotent.
- Functional smoke tests pass.
- Post-test read-only diagnostics show no unexplained differences.
- The test record includes Worker/config commit, database identity, UTC timestamps, commands/actions, results and any deviations.

If any assertion fails, stop. Preserve the staging database for investigation; do not repair it with ad-hoc SQL before capturing evidence.

## 9. Cleanup

After results are reviewed and retained:

- Remove staging-only synthetic secrets and test integrations.
- Delete the staging Worker and D1 database only after confirming they contain no needed evidence.
- Keep the test report and sanitized logs in the approved project location.
- Do not reuse the staging database as a production database.

## 10. Explicitly out of scope

This checklist does not authorize:

- production schema migration or deployment;
- account deletion or Telegram-ID transfer on real accounts;
- deletion of legacy `screenshots.image_data`;
- Telegram media deletion/retry automation;
- removal of `city_memberships_multi` recovery logic;
- manual financial-operation reconciliation;
- changing roles, permissions, moderation behavior, financial messages or recipients.
