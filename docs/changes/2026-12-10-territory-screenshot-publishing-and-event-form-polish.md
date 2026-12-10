# Territory screenshot publishing and event form polish

**Date:** 2026-12-10  
**Branch:** main

## Changes

- Current verified territory founders/mayors can publish screenshots on their own territory page without Telegram moderation. The screenshot is stored as approved, and all accounts with an enabled notification preference for that territory receive a best-effort Telegram publication notice, except the publishing founder/mayor.
- Screenshot gallery data identifies inspector authors; their displayed nicknames use mint text.
- The **Убрать обложку** action in event creation and editing is now a full-width danger-style button matching **Удалить напоминание**.
- A successful event creation collapses the **Создать ивент** section after the event list refresh is requested.

## Verification

- Added backend coverage for direct founder/mayor publication, subscriber filtering and inspector metadata.
- Added frontend contract coverage for screenshot access, cover-removal controls and create-section collapse.
- GitHub Actions on the resulting `main` commit is the automated verification gate; production behavior still requires a separate application-level check.