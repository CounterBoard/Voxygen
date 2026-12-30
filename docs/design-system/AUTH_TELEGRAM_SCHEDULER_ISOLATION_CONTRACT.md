# Auth, Telegram and Scheduler Isolation Contract

Дата аудита: 30 декабря 2026  
Статус: source-level security boundary proposal. **No code or runtime configuration changes.**

## 1. Purpose

This document defines the security requirements for synthetic authenticated browser captures and Worker-side side-effect isolation.

It is based on the current authentication, permission, Worker composition, Telegram API and scheduler implementations. It does not introduce a new authentication mode or grant permission to modify production auth.

## 2. Current authentication behavior

### 2.1 Telegram init data is the only observed request identity source

Source: `bot/src/auth/telegram.js`.

`getCurrentUser(request, env)` extracts init data from:
1. JSON request body `initData`;
2. `X-Telegram-Init-Data` request header;
3. URL query `initData`.

It then calls `verifyInitData(initData, env.BOT_TOKEN)`. The verifier:
- requires both init data and BOT_TOKEN;
- verifies the Telegram WebApp HMAC signature;
- checks `auth_date` is positive, not more than 60 seconds in the future and not older than 24 hours;
- parses and returns the signed `user` JSON.

There is no observed generic `X-Test-User`, `X-Role` or role-override header in this path. Do not add one as a convenience for screenshot capture.

### 2.2 Recommended local test identity approach

Preferred future approach: create synthetic Telegram WebApp init data in the test harness and sign it with a **local-only fake BOT_TOKEN**, then let the existing `verifyInitData` implementation validate it.

- Synthetic numeric IDs only; no real Telegram IDs or usernames.
- Fake BOT_TOKEN must never be copied into production secrets.
- Local profile must fail closed if the token is absent or if the Worker config resolves to production credentials.
- Do not use a production BOT_TOKEN to sign fixture identities.
- Do not bypass HMAC verification or accept unsigned fixture identity headers.
- Do not send signed init data to logs, screenshots, artifacts or error output.
- Generate auth_date inside the accepted time window. Because `getCurrentUser` currently calls `verifyInitData` without passing an explicit clock, a future frozen-clock harness must account for the auth date check (or test the verifier with its explicit `now` argument separately).

This reuses the real auth contract without adding a production-visible test-auth path. It is still a proposal: no fixture signer or local auth runtime exists yet.

## 3. Role derivation and role fixture requirements

Source: `bot/src/auth/permissions.js`.

Application role is derived server-side:
- `main_inspector`: `env.INSPECTOR_CHAT_ID` matches the signed user ID, or configured username;
- `inspector`: a matching row exists in `inspectors`;
- `user`: otherwise.

Territory owner/manager relationship is derived separately by `isTerritoryManager` from approved `territories.owner_telegram_id` or `territory_managers`. Resident relationship is derived from `city_memberships`.

Fixture runner must not accept role from client JSON or headers. To construct roles:
- regular user: synthetic user, no inspector row, non-matching main inspector setting;
- inspector: synthetic user plus `inspectors` row;
- main inspector: a dedicated local-only `INSPECTOR_CHAT_ID` value matching the synthetic ID;
- owner/manager/resident: territory relationship rows, independent from application role.

Do not place a global `manager` application role in fixtures. Do not use the same synthetic identity for main inspector and ordinary-user screenshots unless a test explicitly compares both states.

## 4. Current Worker composition boundary

The current Worker composition root (`bot/src/worker.js`) imports real implementations:
- `telegram`, `telegramMultipart`, `telegramFile` from `bot/src/telegram/api.js`;
- `verifyInitData` / `getCurrentUser` from auth;
- scheduler handler from `bot/src/scheduler.js`.

Service factories receive Telegram functions as dependencies, but the production Worker composition binds those functions to the real Telegram API module at module initialization. No verified local adapter switch or local-only dependency override was found in the inspected configuration.

Implication: do not assume setting a local D1 binding makes Worker side effects local. A future local QA composition needs an explicit adapter boundary or an enforced local network-deny layer. Any implementation must ensure the production entrypoint cannot select local fake adapters from a request parameter, header, fixture ID or user-controlled value.

## 5. Telegram API egress

Source: `bot/src/telegram/api.js`.

The module directly calls `fetch` to:
- `https://api.telegram.org/bot{token}/{method}`;
- `https://api.telegram.org/file/bot{token}/{path}`.

The helpers include:
- JSON Bot API request;
- multipart Bot API request;
- Telegram file download.

A local test token does not itself prevent egress. If the code calls Telegram with an invalid fake token, it still attempts an external request. The QA runtime therefore needs a default-deny egress policy and deterministic local adapters for:
- message sends;
- photo/sticker uploads;
- `getFile`;
- file download;
- callback query answers / message markup updates where those flows are tested.

The adapter should record attempted method and synthetic target in a local test log, not send a request. No token, signed init data, or production target may appear in logs.

## 6. Scheduler and cron boundary

Source:
- `bot/src/scheduler.js`;
- `bot/src/worker.js`;
- `bot/wrangler.toml`.

Current `scheduled` handler performs:
1. event reminder delivery;
2. expired event purge;
3. manager-change request expiry;
4. pending invite notification delivery.

Current `bot/wrangler.toml` contains:
- a D1 binding named `DB` with a production database ID;
- a one-minute cron trigger `* * * * *`.

Never run the production Wrangler config as a local visual QA config. The isolated config must:
- have no production D1 ID or remote binding;
- omit cron triggers;
- not invoke `scheduled`;
- use local-only credentials;
- deny Telegram and other external egress;
- use disposable D1.

Service-level reminder tests can call a function with a controlled timestamp, but browser visual captures should use seeded reminder rows and should not dispatch reminders.

## 7. Fail-closed acceptance tests

Before a local Worker can serve a visual capture:
- local config is explicitly selected; there is no silent default to production config;
- local D1 binding is verified against a disposable local DB;
- no production secrets are loaded;
- signed synthetic init data verifies using a local fake BOT_TOKEN;
- invalid or unsigned test identity is rejected;
- production-like Worker rejects any proposed fixture-only mechanism;
- role is derived from signed user + local DB + local env, never from client-provided role fields;
- no outbound Telegram request succeeds or leaves the local runtime;
- no cron/scheduled handler is registered or invoked;
- a network audit confirms zero requests to production Worker, D1, map storage or Telegram API.

Any failed condition blocks E3/E4/E5 capture.

## 8. Source snapshot

Branch: `docs/voxygen-visual-upgrade-blueprint`  
PR #285 source snapshot before this documentation commit: `f28a99fbff175bf24c7393c0447fd1ccedfe4781`.

| Source | Blob SHA |
|---|---|
| `bot/src/auth/telegram.js` | `8909367789985caa55f4f332c5e18451b294abed` |
| `bot/src/auth/permissions.js` | `e2f9470af7d3b9e61cd3e1dec4f7ff61edb0606f` |
| `bot/src/telegram/api.js` | `ef402252b7f85f5b448b0455336441d7692aac46` |
| `bot/src/scheduler.js` | `e69d6cdc8697ae556e1b6b3b703fecd30668ed61` |
| `bot/src/worker.js` | `4a83ef150d795d7dfa0ede3f2b274177f62e42e4` |
| `bot/wrangler.toml` | `541f0c8a621bd02a35155381724a98fb0c35c101` |

Re-fetch source before implementation. This document does not claim that a local auth adapter, Telegram stub, isolated Worker or scheduler-safe runtime exists.


## QA-4 follow-up — fixture contract

The detailed implementation boundary is documented in [QA_04_LOCAL_AUTH_AND_ROLE_FIXTURES_CONTRACT.md](./QA_04_LOCAL_AUTH_AND_ROLE_FIXTURES_CONTRACT.md). It distinguishes application roles from territory relationships and defines synthetic signed init data, negative tests and fail-closed acceptance. No runtime mechanism has been implemented.
