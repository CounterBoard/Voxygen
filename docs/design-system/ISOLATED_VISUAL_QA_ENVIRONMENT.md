# Isolated Visual QA Environment — Readiness & Design

Дата: 30 декабря 2026
Статус: архитектурное предложение и readiness gate; **ничего не реализовано**.

## 1. Зачем нужен отдельный контур

Visual Regression Baseline требует E3 runtime screenshots, E4 DOM measurements и E5 interaction/accessibility QA. Сейчас локальный Vite frontend использует фиксированные production endpoints, поэтому локальный запуск не является безопасной тестовой средой.

Цель будущего QA-контура — воспроизводить реальные frontend states и role-based UI без обращений к production D1, production Worker, Telegram Bot API или production map-assets. Он должен быть изолирован по умолчанию и не иметь production credentials.

Этот документ не разрешает менять source, config, API, database, Worker, roles, permissions, production data или UI. Все технические изменения ниже — предложения для отдельного согласования.

**QA-1 frontend contract:** [QA_01_FRONTEND_ENDPOINT_CONFIGURATION_CONTRACT.md](./QA_01_FRONTEND_ENDPOINT_CONFIGURATION_CONTRACT.md) уточняет безопасный выбор production/local endpoint profiles, allowlist, fail-closed проверки и build/test matrix. Документ является предложением; runtime isolation не реализована.

**QA-2 Worker/D1 contract:** [QA_02_LOCAL_WORKER_AND_D1_BOOTSTRAP_CONTRACT.md](./QA_02_LOCAL_WORKER_AND_D1_BOOTSTRAP_CONTRACT.md) defines a separate local Worker target, no scheduled export/cron, disposable D1 bootstrap from base schema plus current initializers, schema verification and reset/seed safety. It is a proposal only; no local runtime or database was created.

**QA-3 Telegram/media/notification contract:** [QA_03_TELEGRAM_MEDIA_NOTIFICATION_ADAPTER_CONTRACT.md](./QA_03_TELEGRAM_MEDIA_NOTIFICATION_ADAPTER_CONTRACT.md) specifies local fake transport, notification outbox, media fixtures, webhook exclusion and default-deny Worker egress. This is a proposal only; production Telegram calls remain in the current Worker.

## 2. Подтверждённое исходное состояние

| Область | Факт из репозитория | Последствие |
|---|---|---|
| Frontend endpoints | `src/config/api.js` задаёт фиксированные `API_BASE` и `MAP_ASSETS_BASE` production URL | local Vite всё равно вызывает production |
| Vite | `vite.config.js` содержит только React plugin | proxy/env routing не настроен |
| Frontend scripts | `dev`, `build`, `preview` | отдельного local QA script нет |
| Backend | Cloudflare Worker + D1 binding `DB` | локальный frontend не подключён к local Worker |
| Wrangler config | `bot/wrangler.toml` содержит production D1 binding id и production worker name | конфиг нельзя без проверки использовать как local QA profile |
| Schema | `bot/schema.sql` — неполный bootstrap snapshot; актуальная схема собирается runtime initializers/migrations | нельзя создавать фикстуру только из schema.sql |
| DB initialization | `createDatabaseInitialization` запускает world/recruitment migrations и feature initializers, с promise cache/retry semantics | bootstrap должен использовать актуальные init modules |
| Tests | Node built-in test runner и тестовые D1 harnesses | unit harnesses не дают полноценный browser/API runtime |
| Browser automation | Playwright/Puppeteer/Cypress не объявлены в package.json | нет подтверждённого browser capture runner |

Источник: `README.md`, `docs/DEVELOPMENT_GUIDE.md`, `docs/OPERATIONS_GUIDE.md`, `docs/features/DATABASE_INITIALIZATION.md`, `src/config/api.js`, `vite.config.js`, `bot/wrangler.toml`, `bot/src/db/initialization.js`, `tests/database-initialization.test.js`, `package.json`.

## 3. Целевая схема изоляции

Целевая схема для нескольких небольших implementation PR после прохождения Gate 0:

```text
Isolated browser runner
        | exact-origin allowlist
        v
Local Vite QA frontend -------> Local QA Worker entrypoint
        |                               |
        |                               +--> QA composition root
        |                                      |-- local-only Telegram transport + outbox
        |                                      |-- local media fixture adapter
        |                                      |-- local notification sink
        |                                      |-- existing HMAC auth + synthetic signed initData
        |                               |
        |                               +--> disposable local D1
        |
        +--> local map/media fixture server

Worker process: default-deny outbound network; no public egress.
Browser process: exact-origin allowlist; no production or third-party requests.
```

Обязательное свойство: ни один request из QA browser не должен достигать production Worker, production D1, production map-assets или Telegram Bot API. Это проверяется на уровне конфигурации и network audit, а не только по названию `localhost`.

## 4. Конфигурационные требования

### 4.1 Frontend

Использовать только согласованный в QA-1 контракт имён `VITE_VOX_QA_PROFILE`, `VITE_VOX_API_BASE` и `VITE_VOX_MAP_ASSETS_BASE`; это пока проектируемые переменные, не существующая конфигурация.

Требования:
- production defaults остаются byte-for-byte эквивалентными текущим адресам, пока не утверждена отдельная конфигурационная миграция;
- local profile должен требовать явные local endpoint values и не подхватывать production fallback незаметно;
- при `local` profile сборка должна fail closed, если endpoint не localhost/разрешённый test hostname;
- production build не должен содержать localhost endpoint;
- `VITE_*` значения публичны в browser bundle: никаких токенов, секретов, Telegram init data или приватных credentials;
- отдельный test проверяет production defaults и запрет смешанного local/production endpoint режима.

### 4.2 Worker и D1

Создать отдельный local Worker config/profile, не переиспользуя production deployment command.

Требования:
- D1 binding использует локальную эмуляцию и отдельный локальный persistence path; никогда не включать remote D1 для visual QA;
- конфигурация явно отделена от `bot/wrangler.toml` production deployment target;
- на пустой disposable local D1 сначала применяется `bot/schema.sql` как base schema, затем запускаются актуальные initialization coordinator и migrations/initializers;
- `bot/schema.sql` не считается полной схемой и не используется вместо актуальных migrations/initializers;
- QA Wrangler config не содержит cron, а QA entrypoint не экспортирует `scheduled`; никакой scheduled handler не запускается в visual QA;
- production secrets отсутствуют; QA composition использует отдельные локальные адаптеры и outbox, не импортирует production Telegram transport; GitHub/API и иные внешние интеграции отключены;
- тестовые данные имеют фиксированные synthetic identifiers и могут быть сброшены без влияния на production;
- bootstrap и reset команды требуют явного local profile и fail closed при remote binding.

Не копировать production database, реальные Telegram IDs, реальные init data, токены, пользовательские тексты, финансовые записи или приватные скриншоты в local fixtures.

### 4.3 Map assets

Для baseline использовать локальные фиксированные map fixtures или статический test asset server. Не делать production map-assets обязательной зависимостью E3 captures. Если Deep Zoom нужен для проверки карты, набор manifest/preview/tiles должен быть зафиксирован и иметь собственную fixture version/hash.

## 5. Authentication и роли в QA

Не использовать реальные Telegram accounts для массового role matrix. Синтетическая идентичность должна проходить существующую HMAC-проверку Telegram WebApp init data: fixture runner формирует signed initData с локальным fake `BOT_TOKEN`, а локальный Worker проверяет подпись штатным `verifyInitData`.

Обязательные свойства:
- отдельный test-auth endpoint/adapter, unsigned test headers и client-provided role flags не вводятся;
- fake `BOT_TOKEN` существует только в local Worker process и никогда не попадает в Vite/browser bundle или production secrets;
- application role выводится сервером из подписанного synthetic user, local-only `INSPECTOR_CHAT_ID` и disposable D1; owner/manager/resident отношения выводятся из обычных territory/membership rows;
- backend authorization и существующие permission checks остаются активными;
- synthetic IDs зарезервированы и не совпадают с реальными Telegram IDs;
- auth_date создаётся в допустимом временном окне; signed initData не попадает в логи, скриншоты или artifacts.

Никаких role overrides в production config, client JSON, headers или UI-only shortcuts. Детальный контракт — `AUTH_TELEGRAM_SCHEDULER_ISOLATION_CONTRACT.md` и `QA_04_LOCAL_AUTH_AND_ROLE_FIXTURES_CONTRACT.md`.

## 6. Данные и сценарии

Фикстуры должны быть минимальными, синтетическими, версионируемыми и воспроизводимыми. Набор не должен пытаться копировать весь production мир.

Предлагаемые fixture groups:
- `territories`: обычная и государственная территория; базовые owner/resident relations;
- `ratings`: раздельные curator/community values, чтобы исключить путаницу рейтингов с gem currency;
- `screenshots`: локальные placeholder assets, approved/pending states, без личных изображений;
- `profile`: user inventory, treasury display-only values, manager/resident read-only state;
- `visuals`: empty/populated, owned/not-owned, filter combinations;
- `events`: upcoming/past, collapsed/expanded, reminder, creator/admin edit states;
- `ui-states`: loading/error/empty states, только если они реально существуют в runtime.

Для каждой фикстуры указать fixture version, deterministic seed, reset procedure и ожидаемую роль. Не добавлять фикстуры в production D1.

## 7. Browser capture и геометрия

После появления изолированного runtime можно выбрать Playwright или другой browser automation runner отдельным решением. Наличие dependency пока не подтверждено; этот документ не добавляет её.

Требуемые возможности runner:
- запуск frontend и local Worker в контролируемой последовательности;
- фиксированный viewport, DPR, locale, timezone, color scheme и reduced-motion;
- deterministic auth/role fixture;
- network allowlist/blocklist, где production hostnames заблокированы;
- screenshot capture и сохранение console/network errors;
- DOM bounding-box и computed-style export для E4;
- стабильные selectors/test IDs без изменения визуальной геометрии;
- отдельный ручной pass на реальном Telegram Android WebView, потому что desktop browser не заменяет Telegram WebView.

Автоматизированные browser captures не доказывают TalkBack и touch inertia; эти пункты остаются E5 manual QA.

## 8. Безопасный порядок внедрения

| Stage | Работа | Gate |
|---|---|---|
| A | Утвердить local QA architecture и владельцев конфигурации | отдельное согласование |
| B | Добавить explicit frontend local endpoint profile + fail-closed validation | production defaults tests pass |
| C | Подготовить отдельный local Worker config и disposable D1 bootstrap/verifier; Worker composition не должен быть thin wrapper над production Worker | доказано, что remote D1 недоступна; bootstrap и reset ограничены известным QA state path |
| D | Подготовить QA composition seam с явной dependency injection и локальными Telegram/media/notification adapters; auth использовать через synthetic signed initData и штатную HMAC-проверку | production composition неизменна; QA composition не импортирует production Telegram transport; роли вычисляются сервером |
| E | Добавить local map fixtures и network blocking | ни одного production request |
| F | Выбрать browser runner и автоматизировать E3/E4 | повторяемые captures на одном SHA |
| G | Ручной Telegram WebView/TalkBack pass | E5 report приложен |

Каждый stage — отдельный PR с узкой областью изменений, тестами и rollback. Не объединять всё в один крупный infrastructure PR.

## 9. Network isolation acceptance

До первого runtime screenshot обязательно доказать:
- запросы к `voxygen.counterboard.workers.dev` отсутствуют;
- запросы к `voxygen-map-assets.counterboard.workers.dev` отсутствуют;
- Telegram Bot API запросы отсутствуют;
- D1 использует local emulator/persistence, а не remote database;
- отсутствуют production credentials/secrets;
- browser runner использует exact-origin allowlist только для Vite QA, local Worker API и local map/media server; все redirects проверяются по конечному origin;
- при попытке обратиться к production hostname или любому неразрешённому origin запрос блокируется и тест завершается ошибкой;
- Worker process имеет отдельный default-deny egress boundary; browser interception не считается доказательством server-side изоляции;
- Telegram, GitHub, production map storage и arbitrary public media недоступны из Worker;
- local DB reset затрагивает только заранее известный disposable QA state path, не принимает произвольный путь и не затрагивает удалённый ресурс.

Если хотя бы один пункт не доказан, runtime capture с интерактивными действиями не начинать.

## 10. Что можно сделать без нового QA runtime

Безопасно продолжать source-level документационный аудит, unit tests на существующих mock harnesses, проверку ссылок/документов и статическую проверку CI-конфигурации. Это не заменяет E3/E4/E5.

Нельзя запускать `npm run dev` и проверять write-capable workflows на реальных аккаунтах. Нельзя запускать `wrangler dev --remote`, production deploy, D1 remote migrations, production seed/reset или любые destructive/financial flows.

## 11. Текущий readiness verdict

- Frontend endpoint isolation: **not ready**.
- Worker/D1 local isolation: **not proven**.
- Deterministic role fixtures: **not confirmed** (synthetic signed initData contract documented; fixture signer/runtime not implemented).
- Local map fixtures: **not confirmed**.
- Browser capture runner: **not installed/confirmed**.
- E3/E4/E5: **pending**.

Вывод: безопасный runtime baseline пока нельзя начинать. Следующий implementation proposal должен быть отдельным, минимальным и сначала обеспечить fail-closed network isolation. До такого решения документационный этап продолжается без изменения кода приложения.


## 12. Fixture and route dependency references

The next documentation layer is now available:
- [QA_FIXTURE_AND_ROLE_MATRIX.md](./QA_FIXTURE_AND_ROLE_MATRIX.md) — synthetic identity/territory fixture catalogue and Core Screens 01–05 state matrix.
- [ROUTE_TO_FIXTURE_DEPENDENCY_MAP.md](./ROUTE_TO_FIXTURE_DEPENDENCY_MAP.md) — observed frontend routes, Worker handlers, initializer dependencies and side-effect risks.

These documents refine the proposal only. They do not establish that a local runtime exists, that the listed fixture catalogue has been implemented, or that E3/E4/E5 QA has run.

## 13. Bootstrap and side-effect audit

See [FIXTURE_BOOTSTRAP_AND_SIDE_EFFECT_BOUNDARIES.md](./FIXTURE_BOOTSTRAP_AND_SIDE_EFFECT_BOUNDARIES.md) for the verified bootstrap order and table inventory, migration data mutations, and route side-effect classification. In particular, events feed GET can purge old events, treasury GET can create zero-balance rows, and screenshot/sticker media routes call Telegram APIs unless replaced by local adapters.

This refinement does not change the readiness verdict: local Worker/D1 and all external adapters remain unimplemented and unverified.

## 14. Auth, Telegram and scheduler boundary

See [AUTH_TELEGRAM_SCHEDULER_ISOLATION_CONTRACT.md](./AUTH_TELEGRAM_SCHEDULER_ISOLATION_CONTRACT.md) for the verified Telegram init-data auth path, synthetic signed-init-data proposal, server-derived role rules, direct Telegram API calls and cron/scheduled handler requirements. No test-auth header or production-selectable adapter should be introduced.

## 15. Runtime implementation plan

See [LOCAL_VISUAL_QA_RUNTIME_IMPLEMENTATION_PLAN.md](./LOCAL_VISUAL_QA_RUNTIME_IMPLEMENTATION_PLAN.md) for the proposed two-process topology, local Worker/D1 boundary, frontend endpoint profile, Telegram/media adapter contract, Playwright evaluation, capture orchestration and small implementation PR sequence. This is a plan only; no dependencies, code or configuration were changed.


## 16. Local auth and role fixture contract

See [QA_04_LOCAL_AUTH_AND_ROLE_FIXTURES_CONTRACT.md](./QA_04_LOCAL_AUTH_AND_ROLE_FIXTURES_CONTRACT.md) for the source-verified Telegram HMAC contract, synthetic fixture actors, server-derived roles/territory relationships, negative tests and production isolation gates. It is documentation only; deterministic auth fixtures remain unimplemented.


## 17. Local map/media and network isolation

The detailed source-verified QA-5 contract is [QA_05_LOCAL_MAP_MEDIA_AND_NETWORK_ISOLATION_CONTRACT.md](./QA_05_LOCAL_MAP_MEDIA_AND_NETWORK_ISOLATION_CONTRACT.md). It records the production map and GitHub asset path, Telegram-backed screenshot/sticker delivery, event cover data flow, local fixture requirements and separate browser/Worker egress boundaries. No runtime or production changes were made.
