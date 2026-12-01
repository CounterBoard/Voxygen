# World map publication

**Status:** current implementation  
**Updated:** 2026-12-02  
**Runtime:** `bot/src/features/world-map/publish-service.js`

## Responsibility

This service owns the main-inspector map upload and publication pipeline:

1. Validate the incoming image and declared stream size.
2. Upload the request stream directly to the configured GitHub Release asset without buffering the full image in Worker memory.
3. Dispatch the map-processing GitHub Actions workflow.
4. Persist the published source asset URL/content type in D1.
5. Retain recent source assets for queued processing jobs and remove expired old image assets.
6. Invalidate the read-service cache and return the existing upload response.

The Worker retains `POST /api/map` routing. The service receives authorization, JSON response, legacy-storage cleanup and cache invalidation dependencies from Worker/read service.

## Invariants preserved

- Only the main inspector may upload maps. Authorization rejection is diagnosed and returned before any storage work.
- Legacy map-storage cleanup runs before upload validation, as before.
- Supported media types remain PNG, JPEG and WebP. The source image limit remains exactly 90,000,000 bytes.
- Declared size is read from `X-Map-Size` or Content-Length, checked for safe positive integer, compared against Content-Length when present and enforced with `FixedLengthStream` during streaming.
- The full upload body is piped directly to GitHub while the upload request is in flight; stream failure and GitHub request failure retain distinct diagnostics and response messages.
- GitHub Release lookup, asset upload, Actions dispatch, D1 metadata persistence and old-asset cleanup retain their existing order and HTTP error mapping.
- The pipeline remains `CounterBoard/Voxygen-map-assets`, workflow `publish-map.yml`, ref `main`, and the same input names.
- D1 stores only the GitHub asset URL and content type; legacy object-storage/data-URL keys are deleted in the same metadata batch.
- Recent source assets are retained for 48 hours so queued Actions jobs can download immutable inputs. Cleanup failures are logged and do not undo publication.
- The read cache is invalidated only after the new source metadata is persisted and cleanup has been attempted.
- Diagnostic event names, request ID, stage tracking, response payloads and status codes are unchanged.

## Regression coverage

- `tests/world-map-publish-service.test.js` covers media-type, 90 MB size and missing-pipeline configuration validation before any external upload.
- Existing world-map read tests continue to cover published asset delivery, cache behavior and legacy cleanup.
