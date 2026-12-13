# 2026-12-14 — Remove event creation drafts

- Removed persistent event creation drafts from the browser's `localStorage`.
- Event creation form values and selected cover images now live only in component memory and are discarded when the app/page is restarted.
- Removed the draft-restoration notification.
- Added cleanup for legacy `voxygen:event-create-draft:*` entries left by earlier versions.
- Kept request idempotency keys in component state so retries within the current session continue to reuse the same key.
- Updated `docs/features/EVENTS_CALENDAR.md` and the event UI contract test.
