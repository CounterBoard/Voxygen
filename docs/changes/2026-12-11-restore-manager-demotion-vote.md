# Restore mandatory voting for manager demotion

**Date:** 2026-12-11

## Change

- Removed the immediate-demotion exception for ordinary territory management when the city has only two founders/mayors.
- The initiating manager and the target are not eligible to vote. With exactly two managers, no independent voter exists; the API now returns HTTP 400 with an insufficient-voters message and leaves both manager roles unchanged.
- Cities with additional eligible managers retain the existing 24-hour voting flow and its existing threshold.
- Main-inspector direct roster operations are unchanged.

## Regression coverage

- Updated `tests/manager-demotion-immediate.test.js` to assert that a two-manager demotion is rejected without applying the role transition, while larger groups still create a vote.
- Updated the territory-management feature documentation and the ordinary management UI success notice.
