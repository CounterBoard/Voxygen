# Nickname rejection side-effect guard

**Date:** 2026-12-07  
**Area:** User registration / inspector moderation

## Defect

The callback handler determined the account's current verified status independently of the inspector's callback action. Consequently, a stale rejection callback targeting an account that was already verified could still run approval-only skin synchronization and pending-invitation delivery.

## Change

Approval-only follow-up now requires both conditions: the callback action is `nickname_ok` and the persisted account status is `verified`. A `nickname_no` callback cannot trigger approval side effects just because the account is already verified. It also does not silently downgrade an already verified account; correcting an incorrectly verified account requires an explicit recovery operation.

## Regression coverage

`tests/user-registration-service.test.js` covers a stale rejection callback for an already verified account and asserts that it does not send an applicant approval message, synchronize the Geyser skin or deliver pending invitations.
