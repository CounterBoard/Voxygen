# Telegram webhook operations runbook

**Date:** 2026-12-05

Expanded the backend operations guide with safe initial registration and secret-rotation steps for Telegram webhook.

- Documented the \`wrangler secret put TELEGRAM_WEBHOOK_SECRET\` command.
- Documented the backend webhook URL and the matching Telegram Bot API \`setWebhook\` \`secret_token\` requirement.
- Added \`getWebhookInfo\` verification and clarified 403 behavior during a secret mismatch.
- Warned against exposing bot tokens/secrets or using \`deleteWebhook\` as an authentication workaround.
