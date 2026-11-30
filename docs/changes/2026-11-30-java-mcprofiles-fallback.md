# Java skin lookup: MCProfiles final fallback

**Date:** 2026-11-30

## Summary

Add MCProfiles as a final Java-skin lookup source after the existing official Mojang, PlayerDB and Ashcon paths fail. The lookup is performed by the existing background skin refresh, so it does not delay `POST /api/me` profile loading.

## Behavior

- Query `GET https://mcprofiles.me/api/player/{username}` only after earlier providers fail.
- Accept only `profile` and `archiveFallback` responses whose returned username matches the requested Java nickname (case-insensitive).
- Extract a texture ID only from a validated `textures.minecraft.net/texture/{hash}` URL or a valid texture hash.
- Reject historical-name matches, mismatched usernames and malformed/missing textures.
- Emit privacy-safe diagnostics, including whether the result was authoritative; do not log player names, UUIDs or XUIDs.
- Treat a 404 as definitive only when every official name endpoint returned 404. A mixed set of 404 and transient errors continues to the fallback providers.
- Preserve cached texture, D1 fields, avatar URL format, refresh intervals and background execution behavior.

MCProfiles documents 10 lookups per 10 seconds and 5,000 player lookups per day per network. It may return an explicitly labelled archive copy when Mojang is unavailable; such a result is useful as a recovery path but is not treated as authoritative.

## Verification

Unit tests cover current-profile success, archived fallback, historical/mismatched profile rejection, provider exhaustion diagnostics and the unchanged official/PlayerDB/Ashcon paths. The deployed Worker must still be checked with a real profile refresh to confirm MCProfiles is reachable from Cloudflare's outbound network.
