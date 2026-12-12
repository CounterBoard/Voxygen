# Territory administration

**Status:** current implementation  
**Updated:** 2026-12-04  
**Runtime:** `bot/src/features/territories/administration-service.js`

## Responsibility

This service owns the HTTP business handlers for five territory-management operations:

- Resident promotion to founder/mayor, including immediate application when no other voter exists or initiation of a 24-hour manager vote.
- Founder/mayor demotion, including the minimum-manager safeguard and vote initiation.
- Main-inspector reassignment of a territory's primary founder.
- Main-inspector addition/removal/replacement of founder and mayor roles by Telegram username, including primary-owner handoff.

The API router retains HTTP method/path dispatch; Worker composes the service handlers and injects dependencies. The service receives authorization, D1 initialization, manager-change application, manager lookup, notifications, Telegram, recruitment cleanup, marker initialization and achievement evaluation through injected dependencies.

## Invariants preserved

### Territory deletion

- Only the main inspector can delete a territory.
- Deletion remains one D1 batch, ordered to remove manager votes/requests and approval sessions before memberships, manager roles, pending invitations, city items/customization and finally the territory row.
- A missing territory returns the existing 404 response; a successful deletion returns the existing `{ ok: true }` payload.

### Resident promotion and manager demotion

- Both initiator and target are checked against `account_deletion_locks` before role changes.
- The initiator must be a current territory manager. Promotion rejects self-promotion and requires the target to be a resident; demotion requires the target to be a current manager.
- Ordinary self-demotion is applied immediately through `applyManagerChange` whenever at least two founders/mayors exist, regardless of council size. It bypasses vote creation and vote notifications. The regular manager UI hides the demotion button when the current council has only one manager, and the API independently rejects a request that would leave the territory without another founder/mayor.
- Demoting another manager remains immediate when there are exactly two founders/mayors; with larger councils, a pending request is persisted with the existing 24-hour expiry and vote threshold. The voter count and required majority retain the existing manager-list semantics.
- If the owner self-demotes, the manager-change service atomically transfers ownership to the earliest remaining manager (`granted_at ASC, telegram_id ASC`) and restores the former owner as a resident. Main-inspector roster operations remain a separate direct workflow and retain their ability to leave a territory without a founder/mayor.
- Existing duplicate pending/finalizing request checks, request IDs, notifications, callback payloads, response bodies and deletion-lock error mapping are unchanged.
- The manager-change service continues to own the actual promote/demote transition and its conditional SQL.

### Primary founder reassignment

- Only the main inspector can reassign an approved, non-government territory.
- The target must be a verified user with a non-empty Minecraft nickname.
- The ownership UPDATE checks the previously observed owner and revalidates the target account inside SQL.
- Former owners are restored as residents and lose the manager row only if the new owner was successfully assigned; the new owner is removed from duplicate resident/manager rows.
- A post-batch read verifies the final owner before notifications or follow-up side effects.
- Recruitment contact cleanup, first-marker initialization, Telegram notifications and achievement evaluation retain their existing best-effort/error-handling behavior.

### Founder/mayor username administration

- Only the main inspector can edit roles on an approved, non-government territory.
- The selected current manager must exist. Repeating the same username is a no-op.
- Removing the primary owner either transfers ownership to the next manager in the existing manager ordering or clears ownership when no replacement exists. The former owner is restored as a resident.
- The main-inspector direct roster endpoint uses the same unowned-territory fallback when the last founder/mayor is demoted or removed: `owner_telegram_id` and `owner_telegram_username` are cleared, and `owner_input` is set to an empty string to satisfy its NOT NULL constraint. The territory remains unowned until the main inspector explicitly appoints a new founder/mayor.
- Removing a non-owner restores resident membership before removing the manager row and verifies the final state.
- Adding a manager requires a verified account and a non-empty Minecraft nickname in the conditional INSERT. A current manager cannot be added twice.
- Replacing the primary owner transfers the territory and demotes the previous owner to resident; replacing a non-owner moves the current manager to resident and assigns the verified target.
- Each multi-row transition keeps its existing D1 batch boundaries and post-write race verification.
- Recruitment contact loss, Telegram notices, manager refresh, and achievement evaluation keep their original sequencing and failure behavior.

## Regression coverage

- `tests/manager-assignment-account-guard.test.js` checks that the assignment INSERT and primary-owner handoff SQL retain their in-statement account/role guards. It now reads the extracted administration service.
- `tests/manager-transition-account-guard.test.js` continues to exercise the separate manager-change transition service.


### Полное удаление территории

Удаление территории выполняется одним D1 batch. Помимо членства, управляющих, голосований, приглашений и настроек, операция удаляет связанные отзывы и ответы, оценки игроков и инспекторов, скриншоты и записи о выданных достижениях. Финансовый журнал расходов самоцветов сохраняется как история операций; таблицы с настроенными внешними ключами очищаются каскадно.

- Main-inspector direct city-roster editing is implemented by membership-service.js: add/remove residents and promote/demote managers without invitation or voting workflows.
