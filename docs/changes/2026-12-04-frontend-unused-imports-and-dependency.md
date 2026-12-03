# Frontend dependency and import cleanup

Date: 2026-12-04

- Removed stale imports from `src/App.jsx` left behind after event/settings/map UI extraction.
- Removed the unused React default import from `VisualColorPicker.jsx`; the Vite React plugin uses the automatic JSX runtime.
- Removed `lottie-web` from runtime dependencies after checking the tracked frontend source: no module imports or references it.
- No routes, API contracts, backend handlers, database behavior, map publication flow, or user-facing functionality were changed.

Validation is performed by the repository CI: the full Node test suite, theme checks, Vite production build, Worker syntax check, and Wrangler dry-run bundle.
