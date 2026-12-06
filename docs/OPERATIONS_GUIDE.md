# Эксплуатация и восстановление Voxygen

**Назначение:** безопасный справочник для сопровождающего проекта: конфигурация runtime, секреты, проверки, публикация карты, диагностика и восстановление после сбоев.

Этот документ описывает подтверждённые репозиториями механизмы. Он не подтверждает текущее состояние Cloudflare account, подключённых Git-интеграций, установленных webhook secrets или доступность production. Эти сведения проверяются в соответствующих панелях и smoke-тестах. Подробная карта всех внешних runtime-интеграций и их границ находится в [INTEGRATIONS.md](./INTEGRATIONS.md).

## 1. Runtime-компоненты

| Компонент | Конфигурация | Роль |
|---|---|---|
| Frontend Worker `voxygenebot` | `Voxygen/wrangler.jsonc` | Публикует собранный Vite `dist/` как статические Assets |
| Backend Worker `voxygen` | `Voxygen/bot/wrangler.toml` | Telegram auth, API, D1, Bot API, webhook и cron |
| Map-assets Worker `voxygen-map-assets` | `Voxygen-map-assets/wrangler.jsonc` | Публикует manifest, preview и Deep Zoom tiles из `public/` |
| Source storage | Release `world-map` в `Voxygen-map-storage` | Хранит оригиналы карт как GitHub Release Assets |
| D1 `voxygen` | Binding `DB` backend Worker | Постоянные данные пользователей, территорий и функций приложения |

Основной поток:
- Telegram открывает Mini App из frontend Worker.
- Frontend отправляет запросы в backend Worker; backend проверяет Telegram Init Data и права на сервере.
- Backend обращается к D1, Telegram Bot API и GitHub API в зависимости от операции.
- Карта загружается из map-assets Worker; оригинал хранится отдельно в GitHub Release.

Подробная карта модулей находится в [ARCHITECTURE.md](./ARCHITECTURE.md), продуктовые контракты — в [Functional_System.txt](../Functional_System.txt).

### Публичные адреса frontend-клиента

Фронтенд использует два публичных адреса, заданных константами в `src/config/api.js`:

| Константа | Текущий адрес | Назначение |
|---|---|---|
| `API_BASE` | `https://voxygen.counterboard.workers.dev` | Backend Worker: Telegram auth, API, D1 и Bot API orchestration |
| `MAP_ASSETS_BASE` | `https://voxygen-map-assets.counterboard.workers.dev` | Public manifest, preview и Deep Zoom tiles |

Это не секреты и не Cloudflare Worker variables: значения встроены в frontend bundle. При смене домена/Worker hostname нужно обновить `src/config/api.js`, выполнить frontend build и опубликовать frontend Worker. Одного изменения `wrangler.jsonc` backend или map-assets Worker недостаточно.

## 2. Конфигурация и секреты

### Backend Worker

Конфигурация `bot/wrangler.toml` определяет:
- Worker name: `voxygen`;
- entrypoint: `./src/worker.js`;
- D1 binding: `DB` → `voxygen`;
- обычные vars: `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_RELEASE_TAG`;
- cron: `* * * * *` (раз в минуту);
- observability logs и invocation logs включены, traces выключены.

Секреты задаются в Cloudflare Worker Secrets, а не коммитятся в репозиторий:

| Secret / setting | Назначение |
|---|---|
| `BOT_TOKEN` | Telegram Bot API и проверка подписи Telegram Web App Init Data |
| `TELEGRAM_WEBHOOK_SECRET` | Проверка заголовка `X-Telegram-Bot-Api-Secret-Token` на webhook |
| `INSPECTOR_CHAT_ID` | Идентификатор главного инспектора |
| `BANKER_TELEGRAM_ID` | Идентификатор банковского пользователя |
| `GITHUB_TOKEN` | Загрузка и очистка исходных Release Assets в `Voxygen-map-storage` |
| `MAP_PIPELINE_GITHUB_TOKEN` | Dispatch workflow публикации в `Voxygen-map-assets` |

Значения секретов не должны попадать в документацию, исходный код, PR, скриншоты или логи. Не путайте `GITHUB_TOKEN` и `MAP_PIPELINE_GITHUB_TOKEN`: они обслуживают разные GitHub-операции и разные репозитории.

Telegram webhook должен быть зарегистрирован с тем же `TELEGRAM_WEBHOOK_SECRET`, который установлен в Worker. Если секрет отсутствует или некорректен, webhook работает fail-closed и возвращает 503; не отключайте эту проверку ради восстановления.

#### Регистрация и проверка Telegram webhook

Выполняйте эти действия только при первоначальной настройке или осознанной ротации секрета:

1. Установите Worker secret в конфигурации backend Worker. Wrangler запросит значение интерактивно:
   ```bash
   npx --yes wrangler@4.162.0 secret put TELEGRAM_WEBHOOK_SECRET --config bot/wrangler.toml
   ```
2. Вызовите Telegram Bot API `setWebhook` для URL `https://voxygen.counterboard.workers.dev/api/webhook`, передав параметр `secret_token` с тем же значением. Используйте доверенный секретный инструмент/терминал: токен бота передаётся в пути Bot API, а `secret_token` — в параметрах запроса. Не публикуйте и не логируйте полный URL/запрос или значения параметров.
3. Проверьте конфигурацию через Telegram Bot API `getWebhookInfo`: поле `url` должно совпадать с backend URL выше. При наличии `last_error_message` разберите ошибку доставки.
4. При ротации согласуйте новый Worker secret и новый Telegram `secret_token`. Пока значения не совпадают, входящие запросы будут отклоняться с HTTP 403.

Не вызывайте `deleteWebhook` как способ обхода ошибки авторизации. Сначала проверьте наличие Worker secret, совпадение `secret_token`, URL и доступность backend Worker.

### Map-assets Worker и GitHub Actions

Конфигурация `Voxygen-map-assets/wrangler.jsonc` публикует `public/` через Static Assets binding `ASSETS`; `run_worker_first=false`.

Secrets репозитория `Voxygen-map-assets`:
- `CLOUDFLARE_API_TOKEN` — публикация Worker;
- `CLOUDFLARE_ACCOUNT_ID` — целевой Cloudflare account;
- `MAP_SOURCE_GITHUB_TOKEN` — необязательный токен чтения Release Assets, нужен, если `Voxygen-map-storage` приватный.

Для `GITHUB_TOKEN` основного Worker требуется доступ к Release Assets source-репозитория, включая загрузку и удаление старых assets. Для `MAP_PIPELINE_GITHUB_TOKEN` требуется разрешение запускать Actions workflow в map-assets repository. Используйте минимально необходимые права; не расширяйте токены до полного доступа без причины.

## 3. CI и production deployment

### Проверки основного репозитория

Workflow `.github/workflows/validate.yml` запускается на PR в `main` и push в `main`. Он выполняет:
1. Node.js 22 и установку зависимостей;
2. `npm test`;
3. `npm run build`;
4. `node --check bot/src/worker.js`;
5. Wrangler backend dry-run для `bot/wrangler.toml`.

Этот workflow **не выполняет production deployment**. Он не проверяет Telegram WebView, реальные D1 permissions/concurrency, Telegram Bot API или Cloudflare edge.

В основном репозитории нет отдельного GitHub Actions deploy workflow. По подтверждённой сопровождающим конфигурации, новые commits в `main` автоматически запускают публикацию через Cloudflare Git integration. Поэтому merge/push в `main` следует считать потенциально production-impacting, даже если GitHub Actions `Validate Voxygen` выполняет только тесты и dry-run. GitHub CI и Cloudflare deployment — независимые процессы: успешный CI не подтверждает завершение deployment. Точные привязки репозитория к Workers, build-команды и результат последней публикации проверяются в Cloudflare Dashboard; их нельзя вывести только из `validate.yml` или Wrangler-конфигурации.

### Ручная публикация Workers

Команды ниже предназначены только для осознанного production deployment после проверок и подтверждения целевого аккаунта. Перед запуском убедитесь, что Wrangler авторизован в правильном Cloudflare account.

Frontend (из корня Voxygen):
```bash
npm install
npm run build
npx --yes wrangler@4.162.0 deploy --config wrangler.jsonc
```

Backend:
```bash
npx --yes wrangler@4.162.0 deploy --config bot/wrangler.toml
```

Map-assets Worker (из корня Voxygen-map-assets):
```bash
npx --yes wrangler@4.162.0 deploy
```

Dry-run:
```bash
npx --yes wrangler@4.162.0 deploy --dry-run --config bot/wrangler.toml
```

Dry-run не обновляет production Worker и не доказывает доступность production endpoints. Не запускайте deploy-команды как часть обычной проверки документации.

### Pipeline проверки карты

В `Voxygen-map-assets`:
- `validate-map-pipeline.yml` запускает Python unit tests на PR и push в `main`;
- `publish-map.yml` запускается через `workflow_dispatch` и после генерации действительно публикует map-assets Worker.

Успешный CI pipeline и успешный deploy — разные статусы. После публикации проверяйте manifest, preview и соответствие `mapVersion`; одно сообщение о принятом dispatch ещё не означает готовность карты для клиента.

## 4. D1 и миграции

Базовая схема — `bot/schema.sql`; runtime DDL находится в `bot/src/db/initialization.js`, `initializers/` и `migrations/`. Схема инициализируется лениво при обращении к соответствующим функциям. Текущая версия world schema в исходниках: `2026-12-v45`.

Правила эксплуатации:
- не считать `bot/schema.sql` полным перечнем production-таблиц;
- не выполнять ручные DDL-изменения в D1 без соответствующей миграции в репозитории;
- не менять `voxygen_schema_meta` вручную для обхода миграции;
- перед изменением схемы проверить порядок зависимых initializer-ов, повторный запуск и retry после ошибки;
- сохранять совместимость кода с уже существующими базами и частично применёнными additive migrations;
- не откатывать миграцию простым возвратом старого Worker: schema changes могут быть необратимы или уже использоваться данными.

Подробности — [DATABASE_INITIALIZATION.md](./features/DATABASE_INITIALIZATION.md) и раздел 25 [Functional_System.txt](../Functional_System.txt).

## 5. Публикация новой карты

Поток состоит из отдельных этапов:

1. Главный инспектор загружает квадратное изображение PNG/JPEG/WebP через основной backend.
2. Backend проверяет роль, MIME/размер и потоково загружает исходник в Release `world-map` репозитория `Voxygen-map-storage`.
3. Backend формирует `mapVersion` и запускает `workflow_dispatch` в `Voxygen-map-assets` с URL исходного Release Asset. Только после ответа GitHub `204` backend сохраняет URL и MIME в D1 одной batch-операцией.
4. Pipeline скачивает Release Asset, проверяет URL/redirect/размер и строит Deep Zoom.
5. Pipeline публикует manifest, preview и versioned WebP tiles в map-assets Worker.
6. Frontend опрашивает manifest и считает публикацию готовой только после совпадения ожидаемого `mapVersion` и успешной загрузки/декодирования preview.

Ограничения pipeline:
- максимум исходного файла — 90 000 000 байт;
- форматы — PNG, JPEG и WebP;
- растр должен быть квадратным;
- каждая сторона — не более 8944 px, общий pixel budget — не более 80 000 000;
- preview ограничивается 1200 px;
- размер тайла — 512 px;
- тайлы и preview публикуются по версионным URL и кэшируются как immutable;
- manifest имеет `Cache-Control: no-store`.

Порядок важен для восстановления. Если upload прошёл, но dispatch не получил `204`, D1 pointer не обновляется, а новый source asset может остаться в Release. Если GitHub принял dispatch (`204`), но следующая D1 batch-запись завершилась ошибкой, pipeline уже может продолжить работу независимо от ответа основного Worker; в таком случае проверяйте GitHub Actions по `mapVersion` и не считайте dispatch отменённым. Старые assets удаляются только после успешной записи метаданных; очистка выбирает image assets старше 48 часов. Не удаляйте вручную недавний исходник, пока workflow может ещё скачивать его. Удаление исходника не удаляет уже опубликованные версии tiles.

Подробный контракт — README и [MAP_LOADER_CONTRACT_RU.md](https://github.com/CounterBoard/Voxygen-map-assets/blob/main/MAP_LOADER_CONTRACT_RU.md), а также [WORLD_MAP_PUBLICATION.md](./features/WORLD_MAP_PUBLICATION.md).

## 6. Проверки после deployment

Production smoke-test выполняется отдельно от CI и только с разрешённым доступом.

### Frontend и backend
- Открыть Mini App в Telegram WebView и проверить начальную загрузку.
- Убедиться, что Telegram auth работает; не сохранять и не отправлять Init Data в тикеты/логи.
- Проверить `GET /api/health` и ожидаемый ответ.
- Проверить ключевые пользовательские сценарии, затронутые релизом, с тестовыми/разрешёнными аккаунтами.
- Для D1-диагностики использовать `GET /api/admin/diagnostics/d1` от имени главного инспектора; endpoint read-only и не заменяет резервное копирование.

### Карта
- Получить `GET /world-map/manifest.json`.
- Проверить `mapVersion`, `source.type`, геометрию, preview URL и tile template.
- Загрузить preview и несколько тайлов разных уровней.
- Проверить HTTP headers: `Content-Type`, `Cache-Control`, `Access-Control-Allow-Origin`, `X-Content-Type-Options`.
- В Telegram Android WebView проверить pan, pinch, resize/orientation и восстановление после ошибки загрузки.

Не записывайте «production проверено», если выполнены только unit tests, build или Wrangler dry-run.

## 7. Диагностика и восстановление

| Симптом | Что проверить | Безопасное действие |
|---|---|---|
| Webhook возвращает 503 | Наличие `TELEGRAM_WEBHOOK_SECRET` в Worker и совпадение с Telegram webhook registration | Восстановить корректный secret с обеих сторон; не отключать проверку |
| API отвечает 401 | Свежесть Init Data, `BOT_TOKEN`, заголовок `X-Telegram-Init-Data`, системное время | Проверить клиентскую передачу и Worker secret; не логировать Init Data |
| API отвечает 403 | Серверную роль и права конкретного пользователя | Проверить роль/связь в D1 через read-only диагностику; не обходить guard на frontend |
| API отвечает 409 для аккаунта | `account_deletion_locks` и состояние незавершённого удаления | Повторять штатный административный cleanup; не удалять lock вручную |
| Новая карта долго в статусе queued | GitHub Actions run, наличие исходного Release Asset, `mapVersion`, manifest и preview | Сначала дождаться workflow; не удалять source asset и не считать dispatch завершённой публикацией |
| Manifest обновился, preview недоступен | Версионный каталог, deployment workflow и HTTP response preview | Проверить публикацию соответствующей версии; не редактировать manifest вручную |
| Отдельные tiles не загружаются | Tile URL, уровень/координаты, HTTP status и cache headers | Проверить артефакты генерации и повторить pipeline для исходной версии после проверки причины |
| D1 initializer падает | Worker logs, request ID, схема и текущая версия migration | Исправить initializer/migration в коде; не менять schema version вручную |

Для каждого инцидента фиксируйте время, request ID, workflow run ID, затронутую версию и безопасный текст ошибки. Не прикладывайте токены, Telegram Init Data, приватные Release URLs с секретными параметрами или персональные данные.

## 8. Границы и ответственность

- Авторизация и бизнес-права проверяются backend; frontend не является security boundary.
- D1 — источник постоянных структурированных данных; исходная карта и опубликованные tiles хранятся отдельно.
- Telegram и GitHub — внешние зависимости; успешный локальный тест не гарантирует доступность их API.
- Административная диагностика D1 read-only; исправление данных должно быть отдельной контролируемой операцией с проверяемой причиной.
- Этот документ не описывает значения секретов и не подтверждает текущую конфигурацию production account.

При изменении Workers, секретов, cron, D1 initializer-ов, GitHub Actions или map pipeline обновляйте этот документ вместе с профильной спецификацией и [центральным индексом](./README.md).
