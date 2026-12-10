# Territory screenshot notifications and visual refinements

**Date:** 2026-12-10  
**Branch:** main

## Changes

- Territory screenshot publication notices now send a Telegram photo with the uploaded screenshot as media and the territory/author details as its caption. The shared notification helper rechecks the recipient's explicit territory-notification preference before delivery.
- Inspector nicknames use a clear mint color in both gallery thumbnails and the full-screen screenshot lightbox. Minecraft formatting codes are stripped for inspector labels so they cannot override the required color.
- In the event creation form, the gaps from the cover image to **Убрать обложку** and from that button to **Опубликовать ивент** are both 8 px, matching the spacing used by the cover control in event editing.

## Regression coverage

- Backend screenshot tests verify that publication notifications carry the uploaded Telegram photo file ID.
- Telegram notification tests verify the photo-message path and preference recheck.
- Frontend tests cover mint inspector labels in thumbnails/lightbox and the event-form spacing contract.

## Verification

- GitHub Actions on the final `main` commit is the automated test/build/Worker dry-run gate.
- No production data was modified by these repository changes.
