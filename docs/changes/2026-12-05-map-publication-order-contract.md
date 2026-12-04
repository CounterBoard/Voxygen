# Map publication order documentation sync

**Date:** 2026-12-05

Synchronized the remaining security and functional documentation with the verified map publication service and its regression tests.

- Corrected the stale D1-before-dispatch wording in the security model and functional reference.
- Documented HTTP 204 as the dispatch acceptance boundary, the following D1 batch, post-D1 source-asset cleanup and cache invalidation.
- Recorded the partial-failure case where GitHub has accepted dispatch but D1 persistence fails and the workflow may continue independently.
- Refreshed the map-assets publication history: current main commit, latest validation run and last known GitHub Actions publication run are distinguished.
