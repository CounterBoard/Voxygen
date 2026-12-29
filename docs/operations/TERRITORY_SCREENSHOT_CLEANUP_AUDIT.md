# Territory deletion and screenshot media cleanup audit

**Scope:** read-only code and test audit of territory deletion ordering, Telegram screenshot cleanup, partial failures and diagnostics.
**Branch:** `audit/storage-lifecycle-phase-1`.

## Executive conclusion

The current order is deliberate and internally consistent:

1. Read the territory and snapshot the IDs of all screenshots that belong to it.
2. Execute one D1 batch that removes territory-owned records, deletes the screenshot rows and finally deletes the territory row.
3. Only after the D1 batch succeeds, attempt Telegram deletion for the previously captured screenshot IDs.
4. For each Telegram message, remove its D1 pointer only after Telegram confirms deletion or reports the specific `message to delete not found` condition.
5. Keep references for failures so diagnostics can report them.

This avoids deleting external Telegram messages when the database deletion batch fails. It also means Telegram cleanup is intentionally best-effort: a failure does not roll back the already committed territory deletion.

## Verified operation order

In `bot/src/features/territories/administration-service.js`, `deleteTerritory`:

- Requires the existing main-inspector authorization path.
- Ensures world, approval-session and event tables.
- Reads the territory name and screenshot IDs before deletion.
- Uses one `env.DB.batch` for manager-change votes/requests, approval sessions, notification preferences, event territory detachment, memberships, managers, invites, comments/replies, ratings, screenshots, awards, financial operations, treasury/items/customization and the territory row.
- Preserves event payload and reminders while setting `events.territory_id=NULL` and replacing `place` with the former territory name.
- Checks the final territory DELETE result before calling Telegram cleanup.
- Calls `deleteScreenshotMediaForIds` after the D1 batch and catches a rejected cleanup promise. The HTTP response remains successful after the database deletion.

The screenshot IDs are captured before their rows are deleted, so the subsequent cleanup does not depend on querying the now-deleted screenshot rows.

## Failure matrix

| Failure point | Expected state and consequence |
| --- | --- |
| Territory lookup fails / no territory | Returns 404; no D1 deletion batch and no Telegram cleanup |
| D1 deletion batch fails | D1 batch is expected to roll back atomically; Telegram cleanup is not called |
| D1 batch succeeds, Telegram API rejects or is unavailable | Territory and screenshot rows remain deleted; failed Telegram references remain in `screenshot_media_messages` |
| Telegram confirms deletion | Corresponding D1 media pointer is removed |
| Telegram reports `message to delete not found` | Treated as already deleted; corresponding pointer is removed |
| Telegram deletion succeeds but D1 pointer deletion fails | Pointer remains; cleanup reports a failure for later diagnosis |
| Cleanup function rejects unexpectedly | Error is logged and territory deletion still returns success; references are expected to remain unless an earlier individual cleanup already removed them |

## Diagnostics behavior

`bot/src/features/diagnostics/d1-diagnostics.js` checks `screenshot_media_messages` only when the table and required columns exist. It aggregates total references and references whose `screenshot_id` no longer exists, split by `kind`. It does not expose chat IDs or message IDs.

When orphan references exist, diagnostics report `SCREENSHOT_MEDIA_REFERENCES_NEED_REVIEW` and recommend checking Telegram permissions/deletion eligibility. The guidance explicitly says not to delete pointers until external deletion is confirmed or a separate retention decision is made.

This is appropriate for the post-territory-deletion state: orphan references are an expected recovery signal when Telegram deletion was not confirmed, not automatically corrupt rows.

## Test coverage and remaining gap

Existing tests cover these layers:

- `tests/territory-deletion.integration.test.js`: exercises the actual territory deletion service against an in-memory SQLite D1 adapter; verifies event/reminder preservation, deletion of territory-owned rows and that the pre-deletion screenshot IDs are passed to media cleanup.
- `tests/screenshot-media-service.test.js`: verifies all known messages are attempted; failed Telegram deletions retain pointers; confirmed deletion and the explicit already-absent response clear pointers; pointer cleanup failures are counted; one failed screenshot does not stop later IDs.
- `tests/d1-diagnostics-service.test.js`: covers aggregate screenshot-media lifecycle diagnostics and read-only behavior.

**Coverage status: closed on the current PR head.** The added test `composed territory deletion retains failed Telegram media references for read-only diagnostics` now composes the actual territory deletion service, the real screenshot media service, an isolated SQLite D1 adapter, a simulated Telegram `deleteMessage` failure, and the real read-only D1 diagnostics service. It verifies that the territory and screenshot rows are deleted, the failed Telegram source reference remains, and diagnostics reports one orphan storage reference without deleting it. This closes the previously identified end-to-end coverage gap for the simulated 48-hour deletion rejection path.

The test does not exercise a live Telegram chat or Cloudflare D1; those remain outside the approved test boundary.

## Risk assessment

- **No evidence of a destructive ordering bug was found.** External Telegram deletion occurs only after the D1 batch succeeds.
- **A process interruption after D1 commit but before Telegram cleanup can leave Telegram media behind.** The stored coordinates remain available because the references are not part of the territory deletion batch.
- **A cleanup error is not surfaced as a failed territory deletion.** This is consistent with the current best-effort policy, but it means operators must rely on diagnostics and manual review; no scheduled retry exists.
- **Old pre-v47 messages may not have tracked coordinates.** They cannot be cleaned through this reference-based path.
- **No automatic cleanup of orphan references should be added.** They may be the only remaining coordinates for Telegram media that still exists.

## Recommendation

Keep the runtime ordering and current pointer-retention policy unchanged. The next useful code-level improvement, if separately approved, is a focused SQLite integration test that composes territory deletion, the real screenshot media service, a simulated Telegram deletion failure and the diagnostics orphan-reference query. This would close the end-to-end coverage gap without changing production behavior.

## Safety boundary

This audit did not query or mutate production D1, call Telegram, delete external media, alter Worker configuration, change permissions, deploy, merge, or modify runtime code.
