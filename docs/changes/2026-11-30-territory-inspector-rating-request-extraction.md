# Territory inspector rating request extraction

**Date:** 2026-11-30  
**Scope:** Backend Worker decomposition — territory feedback and inspector request delivery

## Changes

- Moved `requestInspectorRating` into `bot/src/features/territories/feedback-service.js`.
- Kept `POST /api/request-inspector-rating` dispatch in the Worker.
- Injected the existing authorization, Telegram, username/HTML and coordinate formatting dependencies.
- Added focused tests for manager authorization, recipient de-duplication, delivery results and missing inspector configuration.
- Updated the architecture map and territory management ownership documentation.

## Preserved behavior

- Existing route, request/response payloads, approved-territory check and manager-only permission remain unchanged.
- The configured inspector chat and inspector accounts remain recipients; duplicate chat IDs are sent only once.
- Recruitment contact username fallback, coordinate formatting, Telegram message content and partial delivery semantics remain unchanged.
- No database writes, rating calculations, financial behavior or schema changes.
