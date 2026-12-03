# Shared formatting and identity helpers

**Status:** current implementation  
**Updated:** 2026-12-04

## Modules

- `bot/src/shared/identity.js`: canonical Telegram username and Minecraft nickname normalization.
- `bot/src/features/territories/formatting.js`: coordinate display helpers.
- `shared/timezone.js`: canonical UTC-offset normalization used by both frontend and backend.
- `bot/src/features/events/time-formatting.js`: backend event date formatting; imports the shared UTC-offset normalizer.
- `shared/minecraft-formatting.js`: canonical Minecraft formatting-code removal used by both frontend and backend.
- `bot/src/telegram/formatting.js`: Telegram HTML escaping and visual command text normalization; re-exports the shared Minecraft formatter.

## Preserved behavior

- Telegram usernames are trimmed, leading `@` characters are collapsed to one and empty values remain empty.
- Minecraft nicknames are trimmed and leading `@` characters are removed.
- Territory coordinates use the shared request-coordinate parser; unparsable values are retained as trimmed display text and empty values use the existing Russian fallback.
- Coordinate pairs round fractional values to six decimal places while preserving integer formatting.
- Timezone offsets are normalized by one shared helper, retaining the existing supported range and 15-minute increments; invalid offsets fall back to `UTC+3`.
- Event times are shifted by the normalized offset and formatted in Russian locale using UTC after the explicit shift.
- Frontend text and Telegram output use the same Minecraft formatting-code removal helper. Visual command text additionally normalizes Unicode, removes Telegram rich-text wrappers/markdown markers, collapses whitespace and lowercases using the Russian locale.

## Regression coverage

- `tests/shared-formatting-helpers.test.js` covers the normalization edge cases, coordinate parsing/fallbacks, timezone boundaries and command-text cleanup.
