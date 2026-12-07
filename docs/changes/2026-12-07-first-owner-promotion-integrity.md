# First territory owner promotion integrity

**Date:** 2026-12-07  
**Area:** Territory administration / ownership / map marker initialization

## Defect

The main-inspector resident-management action could insert a resident into `territory_managers` and remove their resident membership without updating the primary ownership columns on `territories`. A territory could therefore display a manager while still having no actual owner; map/profile reads that depend on the primary owner could continue to show no founder.

## Change

When the approved non-government territory has no primary owner and no manager rows, promoting a verified resident now performs a guarded D1 batch that:

1. Assigns `owner_telegram_id`, `owner_telegram_username` and `owner_input` from the target account.
2. Inserts the first `territory_managers` row.
3. Removes the target's duplicate `city_memberships` row.

The service verifies the resulting owner, manager and membership state before calling first-city-marker initialization. If manager rows already exist but the primary owner is missing, it returns a conflict rather than selecting an owner implicitly.

## Regression coverage

`tests/territory-first-owner-promotion.test.js` covers the first-owner state transition and confirms that the marker initializer runs only after a successful transition. It also covers the inconsistent state where manager rows exist but the primary owner is missing.

## Deployment / data recovery note

This change prevents the defect on subsequent main-inspector promotions. It does not silently rewrite existing territory records. Existing territories with manager rows but a missing primary owner require an explicit, reviewed ownership repair; the runtime action deliberately refuses to guess the owner.
