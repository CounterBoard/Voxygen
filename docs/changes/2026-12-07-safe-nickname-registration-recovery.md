# Safe nickname registration recovery

**Date:** 2026-12-07  
**Area:** Main-inspector user administration / nickname moderation

## Defect

A nickname callback can target an account whose status is already `verified`. A rejection callback must not silently downgrade that account, but leaving the account verified also prevents the user from submitting a corrected nickname through the normal claim endpoint. The affected account may not appear in the managed-user directory list.

## Change

The main inspector now has an explicit recovery action that accepts a Telegram ID and does not depend on a `user_directory` row. After confirmation, the backend changes a verified account to `rejected`, hides any corresponding directory entry, and sends instructions to submit the nickname again.

The operation is guarded in SQL against account-deletion locks and territory owner, manager and resident relations, and inspector/main-inspector identity. Accounts with any of those relations are rejected with a conflict; this recovery flow does not attempt to detach or migrate territory rights. The user row and current nickname are preserved until the user submits a new nickname.

Telegram notification delivery is best-effort and reported to the inspector. A delivery failure does not roll back the registration reset.

## Regression coverage

- `tests/user-management-service.test.js` covers the explicit recovery, territory relation guards and account-deletion lock.
- `tests/managed-users-ui.test.js` covers the inspector UI and API route wiring.
- `tests/user-registration-service.test.js` covers the stale rejection callback side-effect guard.
