# World map publish service extraction

**Date:** 2026-12-02

## Scope

Moved the main-inspector GitHub Release upload and GitHub Actions publication pipeline from `bot/src/worker.js` into `bot/src/features/world-map/publish-service.js`. Worker retains the HTTP route and composes the service with authorization, legacy cleanup, JSON and read-cache invalidation dependencies.

The module restores the publication constants at their proper owner: supported image types (PNG/JPEG/WebP), the 90,000,000-byte source limit and the `CounterBoard/Voxygen-map-assets` pipeline repository.

## Preserved behavior

- Main-inspector authorization, legacy cleanup timing, validation rules and response codes.
- Streamed upload using `FixedLengthStream`, GitHub Release lookup/upload and Actions dispatch.
- D1 URL/content-type persistence, legacy key deletion, 48-hour source asset retention and best-effort old asset cleanup.
- Cache invalidation, diagnostics, request ID/stage reporting and all response payloads.
- No database schema, API path or frontend contract changes.

## Regression coverage

Added focused validation tests for unsupported media types, the 90 MB limit and missing GitHub pipeline configuration.
