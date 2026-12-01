# Shared backend formatting and identity helpers

**Status:** current implementation  
**Updated:** 2026-12-02

## Modules

- `bot/src/shared/identity.js`: canonical Telegram username and Minecraft nickname normalization.
- `bot/src/features/territories/formatting.js`: coordinate display helpers.
- `bot/src/features/events/time-formatting.js`: UTC-offset normalization and event date formatting.
- `bot/src/telegram/formatting.js`: Telegram HTML/Minecraft formatting plus visual command text normalization.

## Preserved behavior

- Telegram usernames are trimmed, leading `@` characters are collapsed to one and empty values remain empty.
- Minecraft nicknames are trimmed and leading `@` characters are removed.
- Territory coordinates use the shared request-coordinate parser; unparsable values are retained as trimmed display text and empty values use the existing Russian fallback.
- Coordinate pairs round fractional values to six decimal places while preserving integer formatting.
- Timezone offsets retain the existing supported range and 15-minute increments; invalid offsets fall back to `UTC+3`.
- Event times are shifted by the normalized offset and formatted in Russian locale using UTC after the explicit shift.
- Visual command text continues to strip Minecraft color codes, normalize Unicode, remove Telegram rich-text wrappers/markdown markers, collapse whitespace and lowercase using the Russian locale.

## Regression coverage

- `tests/shared-formatting-helpers.test.js` covers the normalization edge cases, coordinate parsing/fallbacks, timezone boundaries and command-text cleanup.
