# Telegram webhook dispatch regression coverage

**Date:** 2026-12-05

Added handler-level tests for the Telegram webhook's behaviorally significant dispatch sequence.

- Verify invite notification → gem withdrawal → bank handling → main-inspector role gate → approval conversation → visual inventory order.
- Verify withdrawal and bank handlers run before the main-inspector-only branch.
- Verify deletion-lock short-circuiting before user synchronization/commands for message and edited-message actors.
- Verify callback prefix dispatch and the main-inspector-only territory callback gate.
- Updated the Telegram webhook specification with the exact regression coverage.
