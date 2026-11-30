# MCProfiles archive fallback after Mojang 404

## Change

- Continue to query MCProfiles as the final Java skin source even when all official Mojang name endpoints return HTTP 404.
- Keep PlayerDB and Ashcon skipped in that definitive-not-found case; MCProfiles remains the only archive-capable fallback on this path.
- Accept only the existing validated `profile` or `archiveFallback` response with a case-insensitive matching username and a valid Minecraft texture URL/hash.
- Continue rejecting `historicalMatches`, mismatched usernames and malformed texture identifiers.

## Verification

- Add coverage proving the all-404 path skips PlayerDB/Ashcon but requests MCProfiles.
- Add a regression test proving a matching MCProfiles `archiveFallback` skin is returned after three official 404 responses.
- Full test suite and Worker/frontend checks run in CI.
