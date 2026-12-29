# Telegram screenshot media recovery audit

**Scope:** read-only audit of Telegram media references and recovery paths on `audit/storage-lifecycle-phase-1`.
**Decision:** retain the current media-reference and cleanup behavior. Do not remove references, rotate the bot identity, or delete Telegram media as part of this audit.

## Executive findings

Voxygen stores two different kinds of Telegram identifiers for screenshots, and they serve different purposes:

- `screenshots.file_id` is the bot-scoped identifier used by the image-delivery endpoint. The active delivery path calls Telegram `getFile` with this value and then streams the returned file path.
- `screenshot_media_messages` stores source-message coordinates (`chat_id`, `message_id`, and `kind`). These coordinates are used to remove moderation keyboards and to attempt deletion of known Telegram messages. They are not used by the image-delivery endpoint to retrieve photo bytes.

Consequently, a tracked message reference is useful for locating and cleaning up a known Telegram message, but it is not a substitute for a usable `file_id`. The current code does not implement a restore/download operation that reconstructs `screenshots.file_id` from `chat_id` + `message_id`.

## Reference creation

### Direct founder/mayor and government-territory uploads

1. The Worker sends the JPEG to the configured private storage channel.
2. Telegram returns a photo `file_id` and a source `message_id`.
3. Voxygen stores the `file_id` in `screenshots` and records the source coordinates as kind `storage`.
4. The screenshot row and all media references are submitted in one D1 batch.

If the screenshot insert fails, the service makes a second attempt to persist only the source coordinates, so a failed compensation attempt can remain visible to diagnostics.

### Pending uploads

1. The JPEG is sent to each current manager chat as a moderation photo.
2. Voxygen stores the first successful message's bot-scoped `file_id` in `screenshots`.
3. Every manager-chat message coordinate is recorded as kind `moderation`.
4. The screenshot row and all references are submitted in one D1 batch.

The manager copies are retained after approval/rejection; final moderation removes their inline controls, not their photo messages or references.

## What each reference can and cannot do

| Stored value | Used for | Not sufficient for |
| --- | --- | --- |
| `screenshots.file_id` | `getFile` and image streaming | Recovering a deleted D1 screenshot row or locating every manager-chat copy |
| `screenshots.file_unique_id` | Stable identity/deduplication metadata where needed | Downloading the file or replacing `file_id` in `getFile` |
| `screenshot_media_messages.chat_id + message_id` | Editing moderation markup; attempting message deletion; diagnostics | Reconstructing the photo bytes or generating a replacement `file_id` in the current implementation |
| `screenshots.image_data` | Legacy inline image delivery when non-empty | Telegram message cleanup or recovery of missing source-message coordinates |

## Deletion and failure behavior

- Explicit screenshot deletion first removes the approved screenshot row, then attempts deletion of every tracked Telegram source message.
- Territory deletion and account-owned media cleanup use the same per-screenshot media cleanup service where called by their respective workflows.
- A Telegram-confirmed deletion, or Telegram's specific `message to delete not found` response, allows the corresponding D1 pointer to be removed.
- A failed Telegram deletion retains its pointer. This includes Telegram's age-limit rejection and other API/network failures.
- A D1 pointer-cleanup failure is counted as a failure and leaves the pointer available for later review.
- The service contains internal deletion routines that are called by the existing screenshot/territory cleanup workflows. Retained coordinates make another attempt technically possible, but there is no dedicated operator/admin retry endpoint, protected UI action, or scheduled retry job. Diagnostics are read-only and do not initiate Telegram calls. Therefore, the current product has no supported manual retry procedure; any such action requires a separately designed and approved workflow. Even a future retry cannot guarantee deletion when Telegram's API no longer permits it.
- Rejected screenshots remain stored and inaccessible through the public image route. Their media and references are intentionally retained as moderation history.
- Account deletion and Telegram-ID rekey preserve screenshot rows, Telegram media, and tracked references; they detach author identity instead of cleaning up media.

## Recovery limits and legacy gaps

1. **Pre-v47 uploads:** source-message coordinates were not recorded by the current tracking table. Existing `file_id` may still serve the image, but the original storage-channel or manager-chat message cannot be reliably targeted for cleanup through Voxygen's current reference table.
2. **Lost/invalid `file_id`:** the delivery endpoint returns 404 if Telegram cannot resolve the identifier or the file download fails. The current code has no lookup by source-message coordinates to restore it.
3. **Bot identity/token replacement:** Telegram `file_id` values are scoped to the bot. Replacing the bot identity can make stored file IDs unusable. The tracked message coordinates do not provide an implemented rehydration path. Do not rotate bot identity without a separate media continuity plan.
4. **Telegram deletion age/permissions:** message references may remain indefinitely when Telegram rejects deletion, including messages outside the Bot API deletion window or where required channel permissions are missing.
5. **Orphan references:** a failed screenshot insert may leave media-reference rows without a screenshot parent. Diagnostics report these rows; they must not be blindly removed while the Telegram message may still exist.

## Evidence reviewed

- `bot/src/features/territories/screenshots-service.js`: both upload paths, `serveScreenshot`, moderation, deletion and callback flows.
- `bot/src/features/territories/screenshot-media-service.js`: reference normalization, atomic persistence, keyboard cleanup, deletion attempts and pointer cleanup.
- `tests/territory-screenshots-service.test.js`: direct/pending upload behavior, image delivery and moderation behavior.
- `tests/screenshot-media-service.test.js`: atomic persistence, fallback reference persistence, failed-delete pointer retention, already-absent message handling, and cleanup continuation after individual failures.
- `docs/features/TERRITORY_SCREENSHOTS.md`: current screenshot workflow and operational constraints.
- `bot/src/features/diagnostics/d1-diagnostics.js`: aggregate orphan-reference diagnostics without returning Telegram chat/message identifiers.

These tests use synthetic fixtures. They do not prove that production Telegram messages still exist, that stored production `file_id` values remain usable, or that all historical screenshots have tracked source coordinates.

## Recommended next steps

1. Keep all current screenshot references and `file_id` values unchanged.
2. If operationally needed, perform a separately approved read-only aggregate assessment of screenshot rows and media-reference coverage. Do not expose Telegram IDs or Base64 payloads in chat or logs.
3. Do not treat the diagnostic finding as an instruction to retry: no supported operator retry action currently exists. If manual cleanup/retry is later approved, add a separately authorized workflow that uses retained references only for the Telegram delete/edit operations they support; preserve references on unconfirmed outcomes.
4. Before any bot-token or bot-identity replacement, prepare a separate continuity plan and test it with synthetic/non-production data.
5. Keep the existing no-scheduled-retry limitation explicit until a safe, rate-limited retry policy, observability and age/permission handling are designed and tested.

## Safety boundary

This audit makes no production D1 queries or changes, sends no Telegram API requests, deletes no media, changes no Worker configuration, and does not authorize PR merge or deployment.
