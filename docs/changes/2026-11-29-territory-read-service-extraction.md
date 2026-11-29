# Territory read service extraction

**Date:** 2026-11-29

## Changes

- Extracted the approved-territory GET read and response assembly from `bot/src/worker.js` into `bot/src/features/territories/read-service.js`.
- Kept Worker route dispatch and injected schema initialization, current-user/role lookup, JSON response creation, coordinate parsing, visual marker validation, skin URL resolution and map-coordinate projection.
- Preserved summary/detail query modes, SQL aggregation and ordering, parallel related-data reads, optional-read degradation, viewer rating selection, cache headers and `Server-Timing` phases.
- Added service regression coverage for summary payload behavior, GET read-only behavior, timing/cache headers and optional-read degradation.

## Invariants

No API paths, request/response fields, authorization rules, D1 schema, writes, notifications or scheduled behavior are intentionally changed. The GET path remains read-only.
