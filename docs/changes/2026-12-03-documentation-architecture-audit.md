# Documentation architecture audit and developer guide

**Date:** 2026-12-03

## Summary

- Added `docs/DEVELOPMENT_GUIDE.md` with step-by-step workflows for frontend features, backend services, Worker composition, API router registration, D1 migrations, tests, Telegram/webhook/scheduler integration and PR completion.
- Updated `docs/ARCHITECTURE.md` as the documentation entry point with direct links to the guide, feature references, database guidance, tests, change history and design-system docs.
- Audited feature documentation against the current frontend modules, Worker composition root, `http/router.js`, backend feature services and DB initializer/migration modules.
- Corrected stale route ownership references, service paths, D1 initializer ownership and event architecture table formatting.
- Documented the legacy standalone `GET /api/recruitment` router branch as currently unwired (`getRecruitment` is not injected by Worker); territory recruitment data is available through the territory read payload.

## Scope

Documentation-only. No application runtime, API behavior, database schema or authorization logic changed.
