# Banker balance and inventory lookup commands

**Date:** 2026-12-13

## What changed

- Added read-only banker commands: `<target> баланс` and `<target> инвентарь`.
- Targets accept an approved territory name, Minecraft nickname, or Telegram username. Territory names take precedence over matching player names; ambiguous user matches are rejected.
- Balance queries read personal `user_currency` or territory `city_treasury` balances without creating rows or writing financial ledger entries. A missing balance row is treated as zero.
- Inventory queries list every owned visual from `user_items` or `city_items`, including visuals whose catalog entry is currently inactive. Every visual is sent on its own Telegram monospace line; long lists are split into multiple messages.
- Queries retain the configured-banker private-chat gate and account-deletion lock check. Existing transfer and discount command behavior is unchanged.

## Validation

- Added parser and handler tests for user/territory balances, personal/territory inventories, username resolution, missing targets and read-only ledger behavior.
- Run the repository CI workflow after committing.
