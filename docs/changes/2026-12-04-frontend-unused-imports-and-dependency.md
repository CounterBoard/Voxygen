# Frontend import cleanup

Date: 2026-12-04

- Removed stale imports from `src/App.jsx` left behind after event/settings/map UI extraction.
- Removed the unused React default import from `VisualColorPicker.jsx`; the Vite React plugin uses the automatic JSX runtime.
- Kept `lottie-web` as a runtime dependency: `TelegramSticker.jsx` loads it dynamically for TGS award animations. A static-import-only audit missed this dynamic import; the production build caught it, and this dependency is retained.
- No routes, API contracts, backend handlers, database behavior, map publication flow, or user-facing functionality were changed.
