# 2026-12-06 — Security and concurrency hardening

This change records the security and data-integrity fixes merged in PRs #240–#248.

## Account deletion and permissions

- Main-inspector deletion protection now handles both numeric Telegram ID and username configuration.
- Territory approval and orphaned-owner repair exclude accounts with active deletion locks at the final SQL write.
- Banker visual-discount operations have D1 insert/update triggers guarding the acting account's deletion lock.

## Notifications

- Territory notifications, direct manager notices and new-event announcements skip accounts under deletion.
- Pending resident invite notification claims recheck the recipient lock in the SQL UPDATE before sending.

## Awards

- Issued-award deletion recomputes all remaining equipped slots from their actual post-delete order.
- User unequip compares the current slot with the observed slot and recomputes the remaining order in the same D1 batch.

## Screenshots

- Screenshot image responses use `Cache-Control: no-store`, so a browser cannot keep showing a previously approved image after moderation/deletion.
- Telegram callback moderation and HTTP moderation/deletion repeat the acting user's deletion-lock check in the final SQL write.

## Verification

Each code PR added focused regression coverage and updated its feature specification. Full GitHub Actions CI and post-merge workflows passed for PRs #240–#248. CI covers unit tests, frontend build, Worker syntax and Wrangler dry-run; production runtime behavior and all possible Cloudflare D1 interleavings still require operational smoke testing.
