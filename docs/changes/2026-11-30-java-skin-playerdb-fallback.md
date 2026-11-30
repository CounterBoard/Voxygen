# Java skin lookup: PlayerDB fallback

**Date:** 2026-11-30

## Changes

- Added PlayerDB as the primary independent fallback after official Minecraft Services/Mojang username endpoints are unavailable and none confirms a definitive HTTP 404.
- Reads the validated skin texture directly from PlayerDB's `data.player.skin_texture`; can also extract it from the profile's Base64 `textures` property.
- Keeps Ashcon as a secondary fallback when PlayerDB is unavailable or returns no valid skin texture.
- Sends an identifying User-Agent as requested by PlayerDB's public API guidance.
- Adds privacy-safe diagnostics for PlayerDB success, HTTP failure, malformed/missing skin data and exhausted provider fallback.
- Adds regression coverage for PlayerDB success, Ashcon secondary fallback, definitive official not-found handling and provider failures.
- Updates the architecture map and profile-loading documentation.

## Preserved behavior

- GeyserMC remains the first source for Bedrock/Xbox identities.
- Official Java profile endpoints remain first in the Java lookup sequence.
- A definitive official HTTP 404 still suppresses third-party fallback requests.
- Existing six-hour resolved-skin cache, 30-minute unresolved-profile retry cadence, D1 columns, API payloads and avatar URL format remain unchanged.
- No player nickname, XUID or UUID is written to diagnostic logs.
