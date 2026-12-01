# User profile service extraction

**Date:** 2026-12-02

## Scope

Moved Telegram username synchronization across user/directory/inspector/comment/screenshot/territory records and the authenticated `GET /api/me` handler into `bot/src/features/users/profile-service.js`.

Worker retains the HTTP route and webhook wiring and injects the existing auth, role, D1, recruitment, owner-repair and skin dependencies.

## Preserved behavior

- Role/profile parallel reads, username-change detection, recruitment contact cleanup and best-effort snapshot updates.
- Verified-user skin refresh cadence, texture validation and background `ctx.waitUntil` scheduling.
- Background orphan-owner repair and await fallback when `waitUntil` is unavailable.
- Approved city queries, founder/manager/resident precedence, ordering and response payload.
- No database schema, API path, Telegram webhook contract or frontend behavior changes.

## Regression coverage

Added tests for username snapshot coverage, background task scheduling and Worker composition.
