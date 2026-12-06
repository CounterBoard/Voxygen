# User profile and Telegram identity synchronization

**Status:** current implementation  
**Updated:** 2026-12-03  
**Runtime:** `bot/src/features/users/profile-service.js`

## Responsibility

This service owns the authenticated `POST /api/me` profile response and synchronization of a Telegram user's username across Voxygen records.

The API router owns HTTP method/path matching. Worker composes and injects the profile handler and separately composes Telegram webhook dispatch. The service receives authentication, role lookup, database initialization, nickname normalization, recruitment cleanup, owner recovery and skin-provider dependencies.

## Invariants preserved

- The profile endpoint requires the same authenticated Telegram user and initializes world tables before reading role/profile data.
- Role and profile row reads remain parallel.
- Username snapshots are synchronized only when the normalized Telegram username has actually changed. Recruitment announcements tied to a lost username are disabled before snapshot updates.
- The username update keeps its original write ordering: primary user row first, then best-effort parallel updates to directory, inspector, comment, screenshot and territory owner/request snapshots.
- Verified profiles with a Minecraft nickname trigger orphaned-owner repair and skin-refresh scheduling.
- Skin refresh cadence remains six hours when a valid texture exists and 30 minutes when it does not, using `skin_checked_at` as the due-time reference.
- When `ctx.waitUntil` exists, both skin refresh and owner repair are scheduled in the background so external provider latency/repair work do not block the profile response. The existing await fallback remains for contexts without `waitUntil`.
- City aggregation preserves the existing founder/manager/resident precedence, approved-only filters, creation ordering and response payload.
- Skin URL derivation and the complete `/api/me` response shape remain unchanged.

## Regression coverage

- `tests/user-profile-service.test.js` covers the username snapshot table set, best-effort update semantics, background task scheduling and Worker composition.
