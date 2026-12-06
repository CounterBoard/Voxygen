# Territory approval workflow

**Status:** current implementation  
**Updated:** 2026-12-02  
**Runtime:** `bot/src/features/territories/approval-service.js`

## Responsibility

This service owns the inspector-side approval workflow for pending territory applications:

- Approve/reject callback handling.
- Per-inspector approval-session creation and message-step processing.
- Parsing the required three-line territory payload.
- Conditional persistence of an approved territory and post-approval initialization.

The Worker retains Telegram webhook composition and injects D1 initialization, Telegram, role lookup, coordinate validation, visual-tag lookup and achievement evaluation.

## Invariants preserved

- Only the main inspector can process territory approval callbacks. Unauthorized callbacks receive the existing alert and no territory mutation. Both the webhook's callback pre-gate and the approval handler pass the Telegram ID and username into role resolution, so a main inspector configured by either form is recognized consistently.
- Rejection remains a conditional `pending -> rejected` update. Repeated/stale callbacks report that the application was already processed.
- Approval initiation checks the pending territory, replaces the inspector's previous active approval session, stores the same session fields and prompts for the same three-line message.
- The message parser requires exactly three non-empty lines: territory name, owner username or `Multi-Punk`, and two coordinates. Coordinate parsing and accepted numeric formats remain delegated to the shared validator.
- Final approval validates coordinates against the existing world bounds, chooses the same accent palette, resolves only a verified Telegram username, and conditionally updates only a still-pending territory. The ownership UPDATE also rechecks the resolved founder's deletion lock inside SQL, so an account entering deletion after username lookup cannot be assigned the territory.
- Government territories retain the `Multi-Punk` owner input, null Telegram owner and government flag. Their marker initialization remains best-effort.
- A successfully approved territory is committed before marker initialization, achievement evaluation or Telegram delivery. Telegram failure cannot roll back the approved territory.
- The approval session is deleted only after finalization succeeds; invalid input keeps the session available for retry.
- Existing callback acknowledgements, keyboard removal, message text, response payloads and side-effect ordering are unchanged.

## Regression coverage

- `tests/account-deletion-lock.test.js` continues to cover deletion-lock barriers that interact with user/territory workflows; `tests/territory-approval-service.test.js` verifies the founder lock is checked in the final ownership UPDATE.
- `tests/webhook-security.test.js` continues to cover authenticated webhook dispatch.
