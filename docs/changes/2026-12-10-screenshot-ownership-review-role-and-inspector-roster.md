# Screenshot ownership, review roles and inspector city roster

**Date:** 2026-12-10  
**Branch:** main

## Changes

- Approved screenshot authors can delete their own screenshots on ordinary and government territories. Main inspectors and current ordinary-territory managers retain their existing deletion permissions; unrelated users cannot delete the screenshot.
- Editing a review refreshes the author's current role in the stored review row. Both inspector promotion and demotion update the role badge immediately in the territory feedback list.
- The manager reply publish action now uses the primary purple fill, white contrast icon and a 10 px radius matching the adjacent reply input.
- The main inspector's **Города → Редактировать** action opens the shared city roster UI. It lists managers and residents and allows direct promotion, demotion, removal and resident addition by Minecraft nickname, Telegram username or Telegram ID.
- Main-inspector roster mutations are protected by the main-inspector authorization guard and do not send invitation/approval messages or create manager-change votes. The existing owner/manager invitation and voting workflows are unchanged.

## Verification

- Added regression coverage for screenshot author ownership, role refresh in both directions, reply-button styling and the main-inspector roster endpoints/UI.
- Updated territory screenshot, feedback, management, administration and design-system documentation.
- GitHub Actions on the resulting main commit is the automated verification gate. Production behavior still requires a separate application-level check.
