# Diagnostics health service extraction

- Moved the existing `GET /api/health` handler from `worker.js` into `bot/src/features/diagnostics/health-service.js`.
- Preserved the response fields, HTTP 200/503 behavior, three read-only D1 checks, Telegram `getMe` check, and failure logging.
- Kept route dispatch in Worker and injected the existing `telegram` and `json` helpers.
- Added focused tests for success, missing Telegram configuration, independent dependency failures, and the no-schema/no-write boundary.
- Updated the architecture map and diagnostics feature documentation.
