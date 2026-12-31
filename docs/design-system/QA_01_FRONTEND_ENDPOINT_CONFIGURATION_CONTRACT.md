# QA-1 — Frontend Endpoint Configuration Contract

Дата: 30 декабря 2026  
Статус: proposed contract / documentation only. **No source, Vite configuration, environment files, dependencies or runtime behavior were changed.**

## 1. Purpose and scope

Define a safe boundary between the existing production frontend endpoints and a future isolated visual-QA runtime.

This contract covers only frontend endpoint selection and validation. It does not implement the local Worker, D1, Telegram adapters, fixture server, browser runner or capture orchestration. Those remain separate QA-2 through QA-6 work items.

Protected product invariants:
- production API and map-assets defaults remain exactly the current values;
- the app's API paths, request methods, payloads, authentication and response handling do not change;
- no client-controlled field, query parameter, local storage value or request header can activate QA mode or choose a role;
- no local failure may trigger fallback to a production endpoint;
- no production build may contain or accept local QA endpoints;
- screen geometry, component order, controls, modes and business behavior are out of scope.

## 2. Verified baseline

At the audited branch revision:

`src/config/api.js`:
```js
export const API_BASE = 'https://voxygen.counterboard.workers.dev';
export const MAP_ASSETS_BASE = 'https://voxygen-map-assets.counterboard.workers.dev';
```

`vite.config.js` only configures `@vitejs/plugin-react`; it has no proxy or endpoint override.

`package.json` exposes `dev`, `build`, `preview`, `test` and theme scripts. No QA-specific script or browser automation dependency is declared.

The current frontend endpoint module therefore defaults to production regardless of whether Vite is used for local development. A local UI session is not an isolated backend session.

## 3. Proposed environment interface

The following names are a proposal for a future implementation PR, not existing configuration:

| Variable | Required in local QA | Meaning |
|---|---:|---|
| `VITE_VOX_QA_PROFILE` | yes | Must equal the explicit value `local` to select the isolated local profile |
| `VITE_VOX_API_BASE` | yes | Origin of the local Worker API |
| `VITE_VOX_MAP_ASSETS_BASE` | yes | Origin of the local map/media fixture server |

Suggested local values for the planned topology:
- API: `http://127.0.0.1:8787`
- map/media: a separately bound local static server, proposed `http://127.0.0.1:4174`

Ports are provisional and must be reconciled with the actual QA-2/QA-5 server configuration before implementation. Do not copy these values into production configuration.

All `VITE_*` values are public browser-build inputs. They must never contain BOT_TOKEN, D1 credentials, Telegram init data, signing keys or any other secret.

No runtime switch should be exposed in the UI. No request header, query string, URL fragment, localStorage or user preference may override the selected profile.

## 4. Profile selection and precedence

The future resolver must have exactly two effective profiles:

### Production profile

- Selected for normal production builds.
- Uses the two existing hardcoded production origins exactly.
- Rejects any supplied local QA profile marker or local endpoint override.
- Rejects loopback, private-network and non-HTTPS endpoint overrides.
- Does not depend on a developer's local `.env` file.
- Does not include local QA credentials, fixtures or adapter flags.

### Local visual-QA profile

- Selected only by an explicit dedicated Vite mode/command and the exact profile marker.
- Requires both API and map-assets origins.
- Requires both endpoints to pass the local-origin allowlist.
- Does not inherit either production endpoint when one local value is missing.
- Does not permit one local endpoint paired with one production endpoint.
- Must fail startup/build immediately if configuration is incomplete, malformed or ambiguous.

The resolver must not use a permissive precedence chain such as “environment value, otherwise production default” while in local QA mode. A missing local value is a hard error.

A suggested command name is `dev:visual-qa` using Vite's dedicated `visual-qa` mode. This is a naming proposal only; no script is currently present.

## 5. Origin parsing and allowlist

Validate URLs with the platform URL parser, not string-prefix checks.

For both endpoint values:
- require an absolute URL;
- reject username/password credentials;
- reject query strings and fragments;
- require an origin-only base (no non-root path);
- normalize and return the validated origin consistently;
- reject whitespace, empty values and malformed URLs;
- do not silently repair malformed input.

For the local profile:
- allow only explicit loopback origins configured for the local QA topology;
- prefer exact host + port allowlist entries, not broad suffix or substring matching;
- permit only the selected local protocol (HTTP on loopback is acceptable for local development);
- reject LAN IPs, public hosts, production hostnames and arbitrary ports;
- validate API and map-assets independently and then validate the pair as a local-only configuration.

For production:
- preserve the two current HTTPS origins as constants;
- do not accept runtime or build-time replacement from arbitrary environment values;
- reject local loopback values at build time.

Do not treat every RFC1918/private address as safe local QA. A private address may identify a real device, router or shared service.

## 6. Failure behavior

Configuration errors must be loud and fail closed.

Required behavior:
- malformed or missing local endpoint → startup/build error;
- local API unavailable → visible request failure; never retry against production;
- local map-assets unavailable → map asset error state; never retry against production;
- API local + map production, or API production + map local → configuration error before app use;
- production build with local endpoint → build error;
- local profile marker in a production build → build error;
- unknown profile value → build error;
- no automatic fallback based on HTTP status, DNS failure, timeout or CORS error.

The application must not quietly render a partial environment while using a different endpoint for one resource family.

## 7. Build and deployment safeguards

Future implementation should add tests for the resolver and build-mode matrix before enabling the QA command.

At minimum:
- production build with no env file resolves to the current two production origins;
- production build rejects any QA marker;
- production build rejects local endpoint overrides;
- local QA command rejects absent API or map origin;
- local QA command rejects either production hostname;
- local QA command rejects mixed local/production pairs;
- local QA command rejects non-allowlisted loopback ports;
- local QA command rejects malformed URL, credentials, path, query and fragment;
- local QA command accepts only the exact configured local pair;
- production output is inspected to confirm local endpoints and QA-only markers are absent.

Build output inspection must test the actual generated bundle, not only mock the resolver function.

Do not rely solely on `import.meta.env.DEV`: the QA profile must be explicit, and the production build must have an independent guard. Vite mode is a build-time selector, not a security boundary by itself.

## 8. Required test matrix

| Case | Profile | Input | Expected result |
|---|---|---|---|
| P-01 | production | no overrides | current production origins |
| P-02 | production | local marker | reject |
| P-03 | production | loopback API | reject |
| P-04 | production | loopback map-assets | reject |
| P-05 | production | arbitrary public override | reject |
| L-01 | local | exact approved local pair | accept |
| L-02 | local | API missing | reject |
| L-03 | local | map-assets missing | reject |
| L-04 | local | production API | reject |
| L-05 | local | production map-assets | reject |
| L-06 | local | mixed endpoint pair | reject |
| L-07 | local | unapproved loopback port | reject |
| L-08 | local | LAN/private address | reject |
| L-09 | local | malformed URL or credentials | reject |
| L-10 | local | path/query/fragment present | reject |
| L-11 | local | unknown profile value | reject |
| L-12 | local | local server unavailable after startup | request fails; no production retry |
| B-01 | built output | production build | no local endpoint or QA marker |
| B-02 | built output | local QA build | only approved local origins |

Tests must also confirm that the endpoint resolver does not mutate or normalize application API paths, payloads or authentication headers.

## 9. Network isolation is a separate mandatory layer

Frontend endpoint validation is necessary but insufficient.

A browser can load a local frontend while a Worker or adapter still performs external requests. Browser route blocking does not constrain server-side fetches.

Before E3/E4 capture:
- browser network policy must deny production Worker and map-assets hostnames;
- local Worker egress must deny Telegram and all unapproved external hosts;
- local map/media server must serve only local fixtures;
- the capture runner must record every request origin and fail on unexpected hosts;
- the runtime must independently prove that D1 is local and disposable.

This document does not claim that any of those controls currently exist.

## 10. Integration points and implementation gate

Before QA-1 code is authorized:
1. Re-scan all imports and usages of `API_BASE` and `MAP_ASSETS_BASE` on the target implementation branch.
2. Confirm whether any endpoint consumer appends paths, expects a trailing slash or uses the values outside browser code.
3. Confirm the final local Worker and map/media ports with QA-2 and QA-5.
4. Implement a small pure resolver with explicit production/local profiles.
5. Add resolver tests and production-build artifact checks.
6. Keep the existing API and map request call sites unchanged unless a separately reviewed compatibility issue is found.
7. Run existing tests and production build; verify the generated production bundle.
8. Do not use the local profile for data-changing flows until QA-2/QA-3 isolation gates are independently passed.

No code implementation should begin from this document alone. The user must separately approve the QA-1 implementation PR after reviewing the proposed contract.

## 11. Acceptance criteria

QA-1 can be considered complete only when:
- production endpoint defaults are byte-for-byte unchanged;
- the local profile is explicit and requires both local origins;
- local/production mixing is rejected;
- malformed and non-allowlisted origins fail closed;
- no fallback to production is possible from local QA;
- production builds reject local configuration and contain no QA endpoint marker;
- existing API paths, payloads, authentication and application behavior remain unchanged;
- automated tests cover the matrix above;
- the implementation is reviewed independently from Worker/D1/Telegram isolation.

Until these conditions are demonstrated in code and test output, frontend endpoint isolation remains **not implemented** and E3/E4/E5 remain pending.

## 12. Non-goals

This contract does not:
- change production endpoints or deploy configuration;
- create a local Worker or D1 database;
- modify Telegram authentication or roles;
- add test-only request headers or client role overrides;
- change API routes, payloads, storage or business rules;
- install Playwright or any other dependency;
- capture screenshots or claim runtime QA completion;
- change Voxygen screen layout, visual design or CSS.

## Implementation preflight

Before implementation, consult [QA_01_IMPLEMENTATION_PREFLIGHT.md](./QA_01_IMPLEMENTATION_PREFLIGHT.md). PR #284 is now reconciled with `main`, its CI passed, and the endpoint consumer inventory was revalidated on the reconciled source. The remaining Stage 0 blocker is the unimplemented local-only Worker/D1 command path, disposable-D1 proof, and final touched-file threat/rollback review. QA-1 implementation still requires separate explicit approval.
