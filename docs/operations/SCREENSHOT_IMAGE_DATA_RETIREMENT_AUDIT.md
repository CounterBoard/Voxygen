# Screenshot `image_data` retirement audit

**Scope:** read-only code and test audit on `audit/storage-lifecycle-phase-1`.  
**Decision:** keep `screenshots.image_data` for now. Do not drop the column or remove the compatibility read until retained production rows have been measured and backed up through an approved read-only procedure.

## Findings

### 1. New uploads no longer populate the column

The two current upload paths in `bot/src/features/territories/screenshots-service.js` explicitly insert `image_data = NULL`:

- Direct founder/mayor and government-territory publication stores the image in the configured private Telegram storage channel, then writes Telegram `file_id` / `file_unique_id` and a tracked `storage` message reference.
- Pending user uploads send Telegram photo messages to the manager chats, then write Telegram file identifiers and tracked `moderation` message references. The service deliberately does not download and Base64-encode the upload into D1.

The integration-style service tests assert that both direct and pending new uploads write NULL and that their Telegram source-message coordinates are tracked:
- `tests/territory-screenshots-service.test.js`: direct publication assertions around the stored insert values and storage reference.
- Same file: pending-upload assertions for NULL payload and moderation references, including multiple manager copies.

### 2. A legacy read path is still active

`serveScreenshot()` in `bot/src/features/territories/screenshots-service.js` selects `file_id`, `status`, and `image_data`.

For an approved screenshot:
1. If `image_data` is non-empty, the handler attempts Base64 decoding and returns the JPEG bytes.
2. If the payload is empty or decoding fails, it calls Telegram `getFile` with `file_id`, then streams the Telegram-hosted image through `telegramFile`.
3. If Telegram cannot resolve the file or download it, the handler returns 404.

Therefore, the column is no longer a write dependency for current uploads, but it remains a read-time compatibility/cache path for older rows. Removing the read branch would change behavior for any retained row whose usable Telegram file reference is absent or invalid.

### 3. Schema still provisions the column

`bot/src/db/migrations/world-schema.js` checks `PRAGMA table_info(screenshots)` and adds `image_data TEXT` if missing. The current schema therefore continues to preserve compatibility with databases that have the column and can add it to older schemas.

Other tables also use an `image_data` field for unrelated product/customization data; any future schema edit must target only `screenshots.image_data`, not perform a global rename or removal.

### 4. Existing test coverage

`tests/territory-screenshots-service.test.js` contains coverage for:
- serving an approved screenshot from a legacy Base64 `image_data` value;
- serving an approved screenshot via Telegram when `image_data` is NULL;
- falling back to Telegram when a non-empty legacy payload contains invalid Base64;
- returning 404 when Telegram rejects the stored `file_id` lookup;
- keeping both successful response paths non-cacheable;
- new direct and pending uploads writing NULL.

This confirms both branches are intentional and exercised. The tests do not establish whether production still contains legacy Base64 rows, nor whether every retained row has a valid Telegram file reference.

## What is not established

- No production D1 query was run as part of this audit.
- No current count of non-NULL `screenshots.image_data` rows is known from this work.
- No per-row proof exists here that all approved screenshots have a working Telegram `file_id`.
- No evidence establishes that all pre-v47 Telegram media can be located through `screenshot_media_messages`; older screenshots may not have tracked source-message coordinates.
- A successful test with synthetic rows does not establish production data safety.

## Safe retirement sequence

1. **Keep the column and fallback unchanged** until a separately approved read-only production assessment is performed.
2. Capture aggregate counts only, without selecting or exposing Telegram IDs or Base64 payloads:
   - total screenshot rows;
   - non-NULL / non-empty `image_data` rows;
   - approved rows with non-empty `image_data`;
   - approved rows with empty `image_data` and empty `file_id`;
   - approved rows with a `file_id` but no tracked media-message reference.
3. Back up the relevant table/database through the approved operational process before any destructive change. Do not export Base64 content into chat or logs.
4. For rows with non-empty legacy payloads, verify that an approved recovery plan exists. Do not assume Telegram fallback is equivalent: old media may be inaccessible, and old source coordinates may not be tracked.
5. Establish a retention/rollback window and a way to restore the previous Worker behavior before removing the fallback.
6. Only after the data assessment is reviewed, make a separate code change that removes the legacy Base64 read branch. Keep Telegram `file_id` delivery and media-message tracking intact.
7. Run focused tests for legacy rows, NULL payloads, invalid Base64, Telegram lookup failure, and upload paths; then run the full CI suite.
8. Consider dropping the physical column only in a separately reviewed schema migration after confirming no older deployed Worker or rollback artifact depends on it. Do not combine code-path retirement and column removal into one unverified step.

## Acceptance criteria before retirement

- A reviewed, backed-up production assessment shows whether any non-empty legacy payloads remain.
- Every retained approved screenshot has a verified supported delivery source, or an explicit preservation decision for rows that do not.
- No dependency on `screenshots.image_data` remains in active application reads/writes or rollback requirements.
- Tests cover all delivery outcomes and current upload paths.
- Schema removal, if still desired, is a separate approved migration with a rollback plan.

## Safety boundary

This document records code/test findings only. It does not authorize production D1 queries, data export, schema changes, Worker deployment, Telegram media deletion, or PR merge.
