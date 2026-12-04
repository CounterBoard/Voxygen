# Telegram webhook and scheduled runtime contract

**Date:** 2026-12-05

Audited the current Worker composition, HTTP router, Telegram webhook handler, outbound Telegram API wrapper, scheduler and Wrangler configuration.

- Added a dedicated Telegram webhook specification covering secret-token validation, account-deletion lock handling, callback/message dispatch order and verification boundaries.
- Documented the configured one-minute cron cadence and the four scheduled tasks.
- Linked the new specification from the documentation index and developer guide.
- Clarified that Telegram webhook secret registration and production Bot API behavior remain external runtime checks; repository CI cannot prove them.
