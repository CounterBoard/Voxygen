# Telegram formatting and inspector request newline fix

**Date:** 2026-11-30

## Fixes

- Inspector rating request notifications now contain actual line breaks instead of literal backslash-n text.
- Shared Telegram formatting removes Minecraft legacy color/style codes and hex color codes before HTML escaping.
- Minecraft nicknames and territory names therefore display as plain text in Telegram messages, while HTML entities remain safely escaped.
- Banker command targets continue to ignore Minecraft formatting; §4§lTest -25 is parsed as Test -25 and remains a 25-gem debit.

## Regression coverage

- Telegram formatting tests cover legacy and hex color/style codes plus HTML escaping.
- Inspector rating request tests assert real newline characters and a clean territory name.
- Banker command tests cover formatted Test -25 target-first debit syntax.

## Scope

No API contract, authorization, database schema, balance calculation, or financial transaction semantics changed.
