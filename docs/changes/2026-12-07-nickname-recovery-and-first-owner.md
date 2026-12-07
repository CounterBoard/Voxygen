# Nickname recovery and first territory owner

**Date:** 2026-12-07  
**Area:** Main-inspector user administration, nickname moderation and territory manager promotion

## Account recovery

- The main-inspector add-user action now repairs an existing `users` row even when its `user_directory` row is missing. It updates the existing account instead of attempting a duplicate Telegram ID insert, then creates or unhides the directory entry in the same D1 batch.
- The write path rechecks account-deletion locks inside the batch. A `removed` account is not silently resurrected through this action.
- The panel labels the operation as “Добавить / восстановить пользователя” so it is clear that the action can restore an account that is missing from the directory.

## Nickname moderation

- A stale reject callback for an account that is already verified now returns an explicit inspector alert directing them to user management.
- A reject callback cannot run approval-only skin synchronization or pending-invitation delivery for an already verified account.
- Skin and invite follow-up now runs only after a new successful approval transition.

## First territory owner

- When a resident is promoted and the territory has no primary owner, the promotion also assigns `owner_telegram_id`, `owner_telegram_username` and `owner_input`.
- Membership is removed only after the owner assignment is present. The code verifies the persisted manager/member/owner state before reporting success.
- First-owner assignment is covered in both the regular manager-change path (including voting) and the main-inspector direct resident-management path.
- After the first owner is assigned, Worker initializes the first available city marker. Existing primary owners are not overwritten.
- A legacy manager-only territory can repair its missing owner fields when the existing manager is explicitly promoted again.

## Regression coverage

- `tests/user-management-recovery.test.js`
- `tests/user-registration-service.test.js`
- `tests/managed-users-ui.test.js`
- `tests/territory-manager-change-service.test.js`
- `tests/territory-first-owner-assignment.test.js`
