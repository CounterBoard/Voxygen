# Territory screenshot recipients and resident profile visibility

**Date:** 2026-12-11  
**Branch:** main

## Changes

- Screenshot notifications are now limited to users who both enabled notifications for the territory and currently belong to it as its primary founder, another founder/mayor, or a resident. A preference row alone is insufficient, so an unrelated account such as the main inspector no longer receives the territory notice.
- The screenshot author is excluded only when they are a current founder/mayor. An ordinary resident who uploaded the screenshot remains eligible to receive the notification after approval when subscribed.
- The same recipient query is used for direct founder/mayor publication and for approval through both HTTP moderation and Telegram callbacks.
- Resident territory cards remain visible in the profile when the resident also has the inspector or main-inspector role. They continue to mount in read-only mode.

## Regression coverage

- Screenshot service tests cover manager-author exclusion, subscribed resident-author inclusion, and SQL membership constraints for residents and managers.
- Profile UI tests cover read-only resident city cards for inspector accounts.

## Governance scope

- This change does not modify manager promotion/demotion, vote eligibility, vote thresholds, or main-inspector roster administration. The two-manager immediate-demotion rule is documented in `TERRITORY_MANAGEMENT.md` and was introduced separately; its intended electorate for a two-manager vote needs confirmation before changing that workflow.

## Verification

- Automated verification is delegated to the GitHub Actions run for the final commit.
- No production Telegram or D1 smoke test is performed as part of this repository change.
