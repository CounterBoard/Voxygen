# Java skin lookup diagnostics

**Date:** 2026-11-30

## Changes

- Added structured diagnostics for exhausted Java name lookups, session-server HTTP failures, missing texture properties, missing/invalid skin URLs and malformed session payloads.
- Diagnostic events report endpoint hosts, HTTP statuses and response-shape outcomes without logging player nicknames or UUIDs.
- Exported the Java lookup helper for focused regression tests.
- Added tests for fallback between public name endpoints, UUID-to-session texture extraction, missing profiles/textures and malformed session data.
- Updated the architecture map and profile-loading feature documentation.

## Preserved behavior

- GeyserMC-first lookup, Java/Mojang fallback order, six-hour resolved-skin cache interval, caller refresh behavior, D1 persistence and avatar URL format are unchanged.
- No API payloads, database schema, authorization rules or frontend behavior changed.
