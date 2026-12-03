# Remove unused individual ratings listing endpoint

**Date:** 2026-12-03

## Change

- Removed the unused `GET /api/ratings?territoryId=...` route and its service handler.
- Kept `POST /api/ratings` unchanged for rating submission.
- The current frontend continues to receive aggregate scores and the current viewer's own rating through `GET /api/territories`.
- Added router regression coverage proving that the removed GET returns the standard 404 response while rating submission still dispatches.
- Updated the territory feedback contract and regression harness to match the supported API.

## Compatibility

No current Voxygen frontend caller uses the individual ratings listing. The endpoint returned individual Telegram IDs and rating rows without authentication; removing it also avoids exposing that raw list through an unused public route. Rating persistence, aggregation, cooldowns, permissions and territory payloads are unchanged.
