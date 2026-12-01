# Territory administration service extraction

**Date:** 2026-12-02

## Scope

Moved resident promotion/demotion vote initiation, main-inspector founder reassignment and founder/mayor username administration from `bot/src/worker.js` into `bot/src/features/territories/administration-service.js`.

The Worker retains route dispatch and composes the service with the existing manager-change transition/voting services and notification, authorization, schema, recruitment, marker and achievement dependencies.

## Preserved behavior

- Account-deletion lock checks, manager/resident authorization, promotion/demotion eligibility, minimum-manager safeguards, voter counts, majority thresholds, pending-request expiry and duplicate-request prevention.
- Primary founder reassignment conditions, previous-owner resident restoration, duplicate-role cleanup and post-write owner verification.
- Manager add/remove/replace flows, primary-owner succession/clearing behavior, SQL guards, D1 batch boundaries and post-write race checks.
- Recruitment contact cleanup, marker initialization, Telegram notices, manager notifications, achievement evaluation, API routes, response payloads and status codes.
- No database schema or frontend contract changes.

## Regression coverage

Updated manager-assignment account-guard tests to inspect the new service module. Existing manager-transition tests continue to exercise `manager-change-service.js`.
