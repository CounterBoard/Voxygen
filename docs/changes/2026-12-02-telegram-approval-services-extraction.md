# Telegram registration and territory approval extraction

**Date:** 2026-12-02

## Scope

Moved nickname claim and inspector nickname moderation into `features/users/registration-service.js`. Moved pending territory approval callbacks, inspector approval sessions, three-line payload parsing and final approval persistence into `features/territories/approval-service.js`.

The Worker retains HTTP routing and Telegram webhook composition. The new services receive their existing auth, D1, Telegram, coordinate, visual, achievement and invitation dependencies through injection.

## Preserved behavior

- Nickname claim authentication, input validation, pending-user upsert, deletion-lock checks, inspector notification and HTTP error mapping.
- Inspector role checks, callback acknowledgement, already-processed handling, applicant notices, skin sync and pending-invitation delivery.
- Territory approval role checks, pending-state conditional writes, per-inspector session replacement, message format/parser rules, world-coordinate validation and government territory behavior.
- Post-commit marker initialization, achievement evaluation and Telegram notification order/failure semantics.
- Existing webhook dispatch and API routes; no schema or frontend contract changes.

## Regression coverage

Updated account-deletion-lock tests to inspect the extracted registration service. Existing webhook-security tests continue to exercise Worker webhook dispatch.
