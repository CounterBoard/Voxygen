# Java skin lookup fallback

**Date:** 2026-11-30

## Changes

- Added Ashcon's combined Java profile endpoint as a final fallback after the official Minecraft Services and Mojang username endpoints are unavailable or return unusable responses.
- Extracts only a validated texture identifier from Ashcon's `textures.skin.url`; the existing avatar URL and D1 persistence format remain unchanged.
- Treats an official HTTP 404 as a definitive missing-profile response and does not query Ashcon in that case.
- Added privacy-safe diagnostics for Ashcon success, HTTP failure, transport/JSON failure and responses without a valid skin texture.
- Added regression tests for fallback success, definitive not-found handling, malformed fallback responses and fallback failure.
- Updated the architecture map and profile-loading feature documentation.

## Preserved behavior

- GeyserMC remains the first lookup source for Bedrock/Xbox identities.
- Official Minecraft Services/Mojang Java endpoints remain the first Java lookup sources; Ashcon is used only when those sources are unavailable.
- Existing cache intervals, D1 columns, API payloads, authorization and avatar URL format are unchanged.
- Diagnostics do not log player nicknames, XUIDs or UUIDs.
