# World map read service extraction

**Date:** 2026-12-01

## Scope

Moved the existing `GET /api/map` and `HEAD /api/map` implementation into `bot/src/features/world-map/read-service.js`. Worker continues to dispatch the routes and retains the complete map upload flow.

## Preserved behavior

- 30-second per-isolate cache for the GitHub asset URL and content type.
- One-time cleanup of obsolete object-storage and data-URL settings.
- Missing-map GET and HEAD response behavior.
- GitHub asset fetch, one-time D1 URL refresh after an upstream failure, and existing 502/500 responses.
- Content type inference, ETag and Content-Length forwarding, map version header, cache policy, CORS and Server-Timing.
- Cache invalidation after a successful upload.

No upload, GitHub Release, Actions dispatch, map schema, or frontend behavior was changed.
