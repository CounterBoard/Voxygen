# Skin provider archive fallback clarification

**Date:** 2026-12-05

Corrected the Java skin lookup description to match `lookupJavaSkinTexture` and its regression tests.

- PlayerDB and Ashcon are skipped when all official Mojang name endpoints conclusively return 404.
- MCProfiles is still queried last in that case and may return an explicitly labelled archive fallback, accepted only when its username matches and its texture is valid.
- The docs no longer imply that an official not-found response suppresses the MCProfiles archive path.
