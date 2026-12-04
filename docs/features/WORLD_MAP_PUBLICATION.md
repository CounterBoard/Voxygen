# World map publication

**Status:** current implementation  
**Updated:** 2026-12-05  
**Runtime:** `bot/src/features/world-map/publish-service.js`

## Responsibility

This service owns the main-inspector map upload and publication pipeline:

1. Validate the incoming image and declared stream size.
2. Upload the request stream directly to the configured GitHub Release asset without buffering the full image in Worker memory.
3. Dispatch the map-processing GitHub Actions workflow and require HTTP 204 before continuing.
4. Persist the source asset URL/content type and remove legacy keys in one D1 batch.
5. Only after the D1 batch succeeds, attempt cleanup of image assets older than 48 hours while retaining recent queued inputs.
6. Invalidate the read-service cache and return the existing upload response.

The API router owns `POST /api/map` method/path dispatch. Worker composes the publish handler; the service receives authorization, JSON response, legacy-storage cleanup and cache invalidation dependencies from Worker/read service.

## Invariants preserved

- Only the main inspector may upload maps. Authorization rejection is diagnosed and returned before any storage work.
- Legacy map-storage cleanup runs before upload validation, as before.
- Supported media types remain PNG, JPEG and WebP. The source image limit remains exactly 90,000,000 bytes.
- Declared size is read from `X-Map-Size` or Content-Length, checked for safe positive integer, compared against Content-Length when present and enforced with `FixedLengthStream` during streaming.
- The full upload body is piped directly to GitHub while the upload request is in flight; stream failure and GitHub request failure retain distinct diagnostics and response messages.
- The exact order is Release lookup → streamed asset upload → Actions dispatch (accepted only on HTTP 204) → D1 batch for the new pointer/MIME and legacy-key cleanup → old source-asset cleanup → cache invalidation.
- If dispatch does not return HTTP 204, the handler returns 502 and does not update the D1 pointer. The uploaded source asset may remain in the Release.
- If GitHub accepts dispatch (204) but the following D1 batch fails, the handler returns 500 while the Actions workflow may continue independently. Do not assume it was canceled; inspect the run by `mapVersion` and preserve its source asset while it may still be downloading it. The old-asset cleanup stage is not reached.
- The pipeline remains `CounterBoard/Voxygen-map-assets`, workflow `publish-map.yml`, ref `main`, and the same input names.
- D1 stores only the GitHub asset URL and content type; legacy object-storage/data-URL keys are deleted in the same metadata batch.
- Recent source assets are retained for 48 hours so queued Actions jobs can download immutable inputs. Cleanup failures are logged and do not undo an accepted dispatch or successful D1 pointer update.
- The read cache is invalidated only after the new source metadata is persisted and cleanup has been attempted.
- Diagnostic event names, request ID, stage tracking, response payloads and status codes are unchanged.


## Deployment lifecycle and verified status

The [publication workflow](https://github.com/CounterBoard/Voxygen-map-assets/blob/main/.github/workflows/publish-map.yml) is triggered by `workflow_dispatch`. The main Voxygen Worker dispatches it after an authorized map upload. The [validation workflow](https://github.com/CounterBoard/Voxygen-map-assets/blob/main/.github/workflows/validate-map-pipeline.yml) runs on pushes and pull requests to validate source code, tests and map generation; it does **not** deploy the production map-assets Worker.

As of 2026-12-05, based on GitHub Actions history:
- The latest successful GitHub Actions publication run is #3 (run id `43049895080`) from 2026-11-11, using map-assets commit `535d080478bebff27584c6ed897b963720699105`.
- Current map-assets `main` is `7f2175cab8b6013f385ea5455dbcf9de992f28f0`. PRs #5–#8 since the last recorded publication changed documentation only; they do not update the deployed Worker code.
- The latest validation run is #45 (run id `47434384618`) on 2026-12-04 and succeeded, but it did not deploy production.
- No later `workflow_dispatch` publication run appears in the repository's Actions history. A manual deployment outside GitHub Actions was not verified.

Therefore, CI success must not be treated as proof that production serves the latest map-assets code. PR #5 and PR #6 did not trigger a production deployment. Confirm live availability separately with HTTP checks for the current manifest, its preview and representative tiles.

## Regression coverage

- `tests/world-map-publish-service.test.js` covers media-type, 90 MB size and missing-pipeline configuration validation before any external upload.
- Existing world-map read tests continue to cover published asset delivery, cache behavior and legacy cleanup.
