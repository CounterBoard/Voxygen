# Background profile skin refresh

## Change

- Move due Minecraft skin resolution in `POST /api/me` to Cloudflare `ctx.waitUntil`.
- Return the authenticated profile and nickname without waiting for GeyserMC, Mojang, PlayerDB or Ashcon response times.
- Keep the existing provider order, refresh intervals, D1 persistence, cached-skin behavior and diagnostics unchanged.
- The next existing profile refresh reads any skin texture persisted by the background task.

## Verification

- Added a regression test asserting that `getMe` schedules skin resolution through `waitUntil` instead of awaiting the upstream lookup.
- Full test suite, frontend build and Worker/Wrangler checks run in CI.
