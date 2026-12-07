# Territory ownership recovery

**Status:** current implementation  
**Updated:** 2026-12-06  
**Runtime:** `bot/src/features/territories/ownership-service.js`

## Responsibility

This service owns automatic repair when an approved territory still points to a stale Telegram ID, or has no Telegram owner but retains the original `owner_input`. The repair routine is invoked during profile synchronization; it is not exposed as a separate HTTP endpoint.

The service receives visual-equipment reconciliation and achievement evaluation through injected dependencies.

## Background repair invariants

- Invalid Telegram IDs and empty nicknames are ignored. Only users whose current account status is `verified` can trigger repair.
- A stale owner is considered only for approved territories with a non-null owner ID whose current owner row is not a verified user and whose stored `owner_input` matches the verified user's Minecraft nickname.
- The nickname must identify exactly one eligible verified user. Accounts with an active `account_deletion_locks` row are excluded both as repair candidates and from the uniqueness count. The conditional UPDATE repeats the stale-owner, verified-user, deletion-lock, nickname and uniqueness checks at write time; a pre-read alone never grants ownership.
- The owner update and subsequent stale manager/member cleanup are submitted in one D1 batch. Cleanup statements are conditional on the territory actually having the new owner after the update.
- Equipment reconciliation occurs only after a successful ownership change and remains best-effort; errors are logged without undoing the committed repair.
- Unclaimed territories are considered only when `owner_telegram_id IS NULL` and `owner_input` matches the verified user's nickname or Telegram username. The matching identity must again be unique among unlocked verified users and is revalidated by the conditional UPDATE.
- On successful delayed binding, duplicate membership and manager rows for the new owner are removed in the same batch, then achievement evaluation is attempted best-effort.
- The background repair routine continues processing multiple matching territories sequentially, preserving its existing ordering and per-territory batch boundaries.

## Regression coverage

- `tests/orphaned-owner-repair.test.js` verifies stale-owner conditional revalidation, uniqueness checks, deletion-lock guards and exact SQL bindings for both stale and unclaimed repairs.
- `tests/account-owner-handoff.test.js` and `tests/rekey-owner-handoff.test.js` continue to cover the separate account-deletion and Telegram-ID-transfer ownership handoff paths.

## Founder/mayor replacement

When the main inspector explicitly assigns a new founder/mayor through `updateTerritoryOwner`, the handoff batch inserts the previous founder into `city_memberships` after the owner update succeeds, removes the previous founder's manager row, and removes any duplicate membership/manager rows for the new founder. The previous founder therefore remains a resident rather than losing all relationship to the territory. The same resident restoration is preserved when a current owner is demoted through the manager-change workflow and ownership is transferred to a verified manager.

**Regression coverage:** `tests/manager-assignment-account-guard.test.js` and `tests/territory-manager-change-service.test.js`. This behavior already existed in the current implementation; the December 6 work adds explicit regression assertions and documents the contract rather than changing the ownership algorithm.


## Main-inspector territory member editor (2026-12-07)

The **Редактировать** action in the main inspector's **Cities** list opens the territory member editor. It loads current founders/mayors and residents, and allows direct promotion, demotion, removal and resident addition without manager voting/confirmation requests. The add field resolves a verified user by Minecraft nickname, Telegram username or Telegram ID. Main-inspector access to the membership read endpoint is read-only; mutations use the main-inspector-only `POST /api/admin/territories/resident` route. Demoting/removing the current owner transfers ownership to another manager when available; otherwise the territory is left without an owner.
