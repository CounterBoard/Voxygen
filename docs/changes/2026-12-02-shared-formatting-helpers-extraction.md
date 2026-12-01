# Shared backend formatting helper extraction

**Date:** 2026-12-02

## Scope

Moved pure identity, coordinate, timezone and visual-command text normalization helpers out of `bot/src/worker.js` into their domain modules:

- `shared/identity.js`
- `features/territories/formatting.js`
- `features/events/time-formatting.js`
- `telegram/formatting.js`

Worker now imports these functions and continues to compose them into existing feature services.

## Preserved behavior

No normalization rules, fallback values, coordinate precision, timezone bounds, locale formatting, command text cleanup or API contracts changed.

## Regression coverage

Added focused unit tests for Telegram/Minecraft identity normalization, territory coordinate formatting, event timezone offsets and visual command normalization.
