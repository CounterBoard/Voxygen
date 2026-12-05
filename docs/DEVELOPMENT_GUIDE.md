# Voxygen developer guide

**Purpose:** practical, code-oriented guide for making changes without breaking the repository's architectural boundaries.

Start here for every task:
1. Read [the architecture map](./ARCHITECTURE.md) to find the owner of the behavior.
2. Read the relevant [feature document](./features/) for API contracts, invariants and regression tests.
3. Inspect the implementation and its callers. Documentation is a map, not a substitute for source.
4. Make the smallest cohesive change in the layer that owns the behavior.
5. Add/update tests and documentation in the same change.

## Local development and runtime boundary

`npm run dev` starts the Vite frontend only. The current `src/config/api.js` exports fixed public production URLs for both `API_BASE` and `MAP_ASSETS_BASE`; `vite.config.js` does not define a development proxy, and the API module has no Vite environment override. Therefore:

- A locally served frontend still sends API requests to the production backend Worker and its D1 database.
- Map manifest, preview and tile requests still target the production map-assets Worker.
- `npm run build` also embeds those same fixed URLs unless the source configuration is deliberately changed.
- Do not use the local Vite UI for test writes, admin workflows, account deletion, treasury operations or destructive checks unless you explicitly intend to modify production data.
- The repository does not currently provide a one-command isolated frontend + local Worker + local D1 stack. Starting a Worker locally does not redirect the frontend automatically.

If a safe local integration environment is added later, make the API/map base URLs explicit Vite environment settings, provide a documented local D1 bootstrap path and test that production defaults remain unchanged. Do not add secrets to `VITE_*` variables: Vite exposes them to browser code.

## 1. Repository layers at a glance

| Layer | Location | Owns | Must not own |
| --- | --- | --- | --- |
| Frontend application shell | `src/App.jsx` | Navigation, app-wide state, screen composition, shared UI primitives and cross-feature orchestration | Feature-specific business logic that belongs in a feature module |
| Frontend feature | `src/features/<feature>/` | Screen/component state, feature requests, local interactions and feature-specific presentation | Imports from `App.jsx`, duplicated global primitives or backend rules |
| Shared frontend code | `src/shared/`, `shared/` | Small, stable helpers with multiple real consumers; canonical cross-app definitions | One-feature-only behavior |
| Worker composition root | `bot/src/worker.js` | Construct services, inject dependencies, connect webhook/router/scheduler, request lifecycle and safe diagnostics | Ordered URL/method matching or large feature business workflows |
| HTTP router | `bot/src/http/router.js` | Ordered method/path matching and delegation to injected handlers | Creating services, DB schema setup or domain rules |
| Backend feature service | `bot/src/features/<domain>/` | Domain validation, authorization orchestration, D1 reads/writes, side effects and response handlers | Importing Worker or matching URL paths |
| Auth / Telegram / shared | `bot/src/auth/`, `bot/src/telegram/`, `bot/src/shared/` | Reusable authentication, permissions, Bot API, webhook dispatch, notifications and pure helpers | Feature-specific route ownership |
| DB initialization | `bot/src/db/initialization.js`, `initializers/`, `migrations/` | Schema setup, versioning, dependency order and environment-scoped initialization caches | Feature request handling |
| Scheduled runtime | `bot/src/scheduler.js` | Ordered cron orchestration and continue-then-rethrow behavior | HTTP routes or feature service construction |

## 2. Add a frontend feature

Before changing root-level UI, read [the application shell contract](./features/APP_SHELL.md). The current `src/App.jsx` still contains legacy screens and shared primitives alongside the composition root; it is not a pure shell yet. Add new feature behavior under `src/features/<feature>/`, and extract legacy code only incrementally when its ownership and tests are clear.

1. Find the closest existing feature under `src/features/`. Read its feature document and inspect how `App.jsx` mounts it.
2. Create the screen/component and feature-local hooks beside it. Keep navigation and global state in `App.jsx`; keep local drafts, loading, errors, dialogs and request lifecycle in the feature.
3. Pass app-shell dependencies through explicit props/adapters (usually a `ui` object or callbacks). Do not import `App.jsx` from a feature: that reverses the dependency direction and can create circular imports.
4. Import shared utilities from their canonical module. Extract a helper to `src/shared/` only when it has multiple genuine consumers.
5. Preserve existing API URLs, methods, auth headers, body fields, response parsing, cache policy and optimistic-update/rollback behavior.
6. Add a focused UI contract test under `tests/`. Assert the public request contract and the important state/role behavior, not incidental source formatting.
7. Update the relevant `docs/features/*.md` and this architecture map if ownership or a dependency edge changed.

Example boundary (illustrative; adapt to the feature's actual contract):

```jsx
// src/features/example/ExamplePanel.jsx
export function ExamplePanel({ initData, ui, onSaved }) {
  // Feature-local state and requests live here.
  // Shared controls/error formatting arrive through props.
  return <section>{/* feature UI */}</section>;
}

// src/App.jsx: compose and mount the feature; keep navigation here.
<ExamplePanel initData={initData} ui={featureUi} onSaved={refreshParentData} />
```

## 3. Add a backend feature service

1. Choose the domain directory under `bot/src/features/`. Put one cohesive capability in one module; keep pure rules separate when they have independent value (as with events).
2. Export a named factory such as `createExampleService(dependencies)`. Accept runtime dependencies explicitly instead of importing them from `worker.js`.
3. Return named handlers from the factory. Keep the existing handler signature convention: request handlers receive `(request, env)`; add arguments only when the current router contract requires them.
4. Keep URL parsing/method matching out of the service. A handler should receive a request and perform the feature's work, not decide which route called it.
5. Preserve authorization order, D1 SQL predicates and ordering, batch boundaries, idempotency, deletion-lock checks, notification order, best-effort vs fatal errors, and response bodies/statuses.
6. Add a focused service test using a small D1/Telegram harness. Test both successful and rejected paths, and assert security-sensitive SQL guards and side-effect ordering where relevant.
7. Export only what consumers/tests need. Avoid adding another generic abstraction for a single call site.

Example factory pattern:

```js
// bot/src/features/example/service.js
export function createExampleService({ requireUser, ensureWorldTables, json } = {}) {
  async function getExample(request, env) {
    const auth = await requireUser(request, env);
    if (auth.error) return auth.error;
    await ensureWorldTables(env);
    const rows = await env.DB.prepare(
      "SELECT id, value FROM example_records ORDER BY created_at DESC"
    ).all();
    return json({ ok: true, rows: rows.results || [] });
  }

  return { getExample };
}
```

This is a pattern illustration, not a request to create this example feature or table verbatim.

## 4. Connect the service in Worker

`bot/src/worker.js` is the composition root. The normal sequence is:

1. Import the service factory.
2. Construct shared infrastructure first (DB initializer, permissions, Telegram client/notifications).
3. Construct the feature service and inject only the dependencies it actually uses.
4. Pass the returned handler into `createApiRouter({...})` (or the webhook/scheduler composition when appropriate).
5. Keep request IDs, outer error handling, response diagnostics and runtime exports in Worker.

Example wiring:

```js
import { createExampleService } from "./features/example/service.js";

const { getExample } = createExampleService({
  requireUser,
  ensureWorldTables,
  json,
});

const apiRouter = createApiRouter({
  // existing handlers...
  getExample,
});
```

Do not create a service inside a request handler. Construct it once at module scope, as the existing services are composed today. Do not copy domain logic into Worker merely to avoid adding a dependency.

## 5. Register an HTTP API route

The ordered route table belongs in `bot/src/http/router.js`.

1. Add the handler name to the router's destructured `handlers` dependencies.
2. Add a method/path condition at the correct position, preserving existing route precedence (especially exact routes vs dynamic prefixes).
3. Delegate to the injected handler; pass only the dependencies that are intentionally part of that route's current contract.
4. Pass the handler from Worker when creating `apiRouter`.
5. Add/update `tests/api-router.test.js` for method/path dispatch and `tests/route-auth-matrix.test.js` for authorization boundaries. Add a feature-service test for the actual business behavior.
6. Update the feature document with exact method, path, auth header/body and response behavior.

Example:

```js
// bot/src/http/router.js
const { getExample } = handlers;

if (url.pathname === "/api/example" && request.method === "GET") {
  return getExample(request, env);
}
```

Never register a route by adding another large `if` chain to `worker.js`: Worker delegates dispatch to the router.

## 6. Add or change a database migration

Schema work is high-risk. Read [Database initialization](./features/DATABASE_INITIALIZATION.md), the current migration and `tests/database-initialization.test.js` first.

1. Decide whether the change belongs in the versioned world/recruitment migration or a dedicated initializer module. Follow the existing ownership map; do not put schema DDL in a feature request handler.
2. Preserve dependency order. For example, events and user preferences await world schema initialization before their own DDL.
3. For versioned migrations, update the version only when a real schema migration is required. Keep the migration repeatable and safe for partially upgraded databases; inspect existing column/table state before additive changes.
4. Keep table names, columns, defaults, indexes, trigger names/predicates, data backfills and cleanup ordering explicit. Never silently rewrite or reorder existing SQL.
5. Preserve per-environment WeakMap promise caching and clear the cached promise after rejection so a later request can retry. Keep uncached setup repeatable if that is the current contract.
6. Add tests for a fresh database, already-current version, partially upgraded schema, concurrent initialization and retry after a simulated failure as applicable.
7. Do not edit `bot/schema.sql` as a substitute for runtime migration logic unless the canonical schema snapshot itself must change.

Typical verification:

```sh
node --test tests/database-initialization.test.js
npm test
npm run build
```

## 7. Add tests at the right layer

| Change | Minimum focused coverage |
| --- | --- |
| Frontend component/hook | UI contract test: URL, method, headers, payload, response handling, role/state behavior and stale-request protection where relevant |
| Backend service | Service test: authorization ordering, validation, D1 statements/bindings, response shape and side effects |
| HTTP route | Router test: exact path + method, delegation and not-found/preflight behavior |
| Protected endpoint | Route-auth matrix: unauthenticated/unauthorized request is rejected before protected work |
| Migration/initializer | Fresh/current/partial schema, ordering, concurrent promise reuse and retry after failure |
| Telegram webhook/callback | Webhook security and dispatch-order tests plus focused handler tests |
| Scheduled task | Scheduler order and continue-after-failure behavior |

Tests use Node's built-in test runner and assertions. Run one focused file while iterating, then the full repository checks:

```sh
node --test tests/<focused-test>.test.js
npm test
npm run build
node --check bot/src/worker.js
```

The CI workflow also bundles the Worker with Wrangler in dry-run mode. Use CI as the authoritative integrated build check; automated tests do not replace manual smoke tests for real Telegram, D1 concurrency or deployed Cloudflare behavior.

## 8. Telegram and scheduled work

- Outbound Telegram calls must use `bot/src/telegram/api.js`; do not create ad-hoc token handling or construct token-bearing URLs in feature services:
  - `telegram(env, method, payload)` for JSON Bot API methods;
  - `telegramMultipart(env, method, formData)` for uploads such as `sendPhoto`. Pass the `FormData` directly and do not set `Content-Type` manually, so the runtime supplies the multipart boundary;
  - `telegramFile(env, filePath)` for a `file_path` returned by Telegram's `getFile`. It validates and encodes the path and returns the raw `Response` for binary handling.
- Keep retry, delivery and persistence behavior in the calling workflow. The shared transport helpers do not implement a universal retry queue.
- Shared preference-aware territory broadcasts and manager/banker notices use `bot/src/telegram/notifications.js`.
- Incoming webhook validation and dispatch order live in `bot/src/telegram/webhook.js`. Read [the Telegram webhook contract](./features/TELEGRAM_WEBHOOK.md) before changing callback prefixes, command ordering, deletion-lock behavior or the secret-token guard. Add a feature handler through Worker injection rather than dispatching arbitrary Telegram updates from a service.
- Scheduled tasks are configured in `bot/wrangler.toml` and orchestrated by `bot/src/scheduler.js`. The current cron runs once per minute. Add a task as an injected handler and explicitly decide its failure semantics; current coordinator attempts all tasks and rethrows the first failure after the sequence.

## 9. Update documentation with every behavior/ownership change

For a behavior change:
1. Update the feature document's source paths, public contract and invariants.
2. Update `docs/ARCHITECTURE.md` if module ownership, a route owner or dependency boundary changed.
3. Add a dated entry under `docs/changes/` when the repository's change-log convention applies.
4. Link new guidance from this guide or the architecture map. Prefer relative links within `docs/`.
5. Check every referenced file path exists and every route owner is named correctly.

Feature documents explain *what the feature does and what must not regress*. The developer guide explains *how to make changes*. The architecture map explains *where code belongs*. Avoid copying the same long implementation narrative into all three.

## 10. Pull request completion checklist

- [ ] Change is in the layer that owns the behavior.
- [ ] No feature imports `App.jsx` or backend services import `worker.js`.
- [ ] Worker only composes dependencies and owns outer runtime lifecycle.
- [ ] API dispatch is registered in `bot/src/http/router.js`.
- [ ] Schema changes live in DB initializer/migration modules with ordering/cache/retry semantics preserved.
- [ ] Tests cover the changed layer and security/side-effect invariants.
- [ ] `npm test`, `npm run build`, Worker syntax and Wrangler dry-run pass in CI.
- [ ] Feature docs, architecture links and changelog are current.
- [ ] Manual smoke tests are recorded for real external/runtime behavior.
