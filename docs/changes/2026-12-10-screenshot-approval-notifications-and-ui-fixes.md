# Screenshot notifications, moderation and event/profile refinements

**Date:** 2026-12-10  
**Branch:** main

## Changes

- Standardized territory screenshot subscriber captions to `📷 Новый скрин территории <город>` followed by the author. The screenshot author is excluded from the recipient query and the shared notification path.
- Subscriber photo notifications now run both when a founder/mayor publishes directly and when a pending screenshot is approved through the HTTP moderation route or Telegram callback.
- Inspector and main-inspector uploads to ordinary territories now remain pending unless the author is also a current territory founder/mayor. Government territories remain exempt. A main inspector cannot approve their own pending screenshot.
- Removed the redundant synchronous Telegram file download after upload and parallelized manager photo delivery, reducing time before the upload API returns.
- Added inspector identity to the territory-detail screenshot read payload, including the configured main inspector, so mint nickname styling is applied to the data actually rendered on territory pages.
- Restored own-city management panels in profiles for inspector-role users who are also founders/mayors.
- Matched both event-edit forms' cover-removal spacing to the creation form and clear inline edit state when an expanded event card is collapsed.

## Regression coverage

- Backend tests cover exact notification captions, author exclusion, notifications after both approval paths, inspector approval requirements, main-inspector self-approval protection and the upload fast path.
- Territory read tests verify inspector identity is present in the detail payload.
- UI tests cover profile city settings for inspectors, both edit-form spacing contracts and event-card collapse behavior.

## Verification

- Automated verification is delegated to the GitHub Actions run for the final commit.
- No production Telegram or D1 smoke test is performed as part of this repository change.
