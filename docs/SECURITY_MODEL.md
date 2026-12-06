# Модель безопасности Voxygen

**Назначение:** зафиксировать границы доверия, серверные проверки доступа, защиту Telegram ingress, барьеры удаления аккаунтов, целостность D1 и обработку загружаемых файлов.

Это описание текущих механизмов, а не сертификат безопасности или результат полноценного penetration test. Источник истины — код и конфигурация актуального `main`; production account settings, реальные Cloudflare secrets, Telegram webhook registration и production D1 в рамках этого source review не проверялись.

## 1. Границы доверия

| Зона | Считается доверенной? | Правило |
|---|---|---|
| React Mini App / Telegram WebView | Нет | Клиентские роли, скрытые кнопки и присланные поля не подтверждают право на операцию |
| Backend Worker | Да, в пределах настроенной среды | Повторно проверяет Telegram identity, роль, статус и ограничения операции |
| Cloudflare D1 | Постоянный источник структурированных данных | SQL guards, constraints, batches и migration lifecycle должны сохранять бизнес-инварианты |
| Telegram Bot API / webhook | Внешняя система | Outbound token и inbound webhook secret хранятся только в Worker secrets |
| GitHub Releases / Actions | Внешняя система хранения и pipeline | URL, формат, размер, redirect и dispatch проверяются перед использованием |
| Map-assets Worker | Публичная выдача статических ресурсов | Manifest/tiles публичны; не размещать в них приватные пользовательские данные |

Любые данные из браузера, Telegram callback payload, HTTP body, URL и внешних API должны считаться входными данными и валидироваться на backend.

## 2. Telegram Web App authentication

Реализация: `bot/src/auth/telegram.js`.

1. Клиент передаёт Telegram Web App Init Data; предпочтительный транспорт — заголовок `X-Telegram-Init-Data`. Для совместимости backend также принимает `initData` из JSON body и query string.
2. Worker получает `BOT_TOKEN` из Cloudflare secret.
3. Backend извлекает `hash`, сортирует оставшиеся параметры и формирует Telegram data-check-string.
4. Подпись проверяется через HMAC-SHA-256 по алгоритму Telegram Web Apps.
5. Проверяется `auth_date`: данные не старше 24 часов и не более чем на 60 секунд из будущего.
6. Только после успешной проверки разбирается JSON-поле `user`.

Отсутствующая подпись, отсутствующий/некорректный `auth_date`, устаревшая подпись, неверная подпись или некорректный user приводят к отказу в аутентификации.

**Запрещено** записывать в логи, PR, issue или диагностические отчёты полное Init Data, его hash, bot token или другие credential values. Для диагностики используйте request ID и безопасный код ошибки.

## 3. Серверная авторизация и роли

Реализация: `bot/src/auth/permissions.js`.

| Проверка | Что подтверждает |
|---|---|
| `getRoleByTelegramId` | Разрешает роль `main_inspector` по настроенному ID/username, `inspector` по таблице D1 или `user` по умолчанию |
| `requireUser` | Валидную Telegram identity и отсутствие активной блокировки удаления аккаунта |
| `requireVerifiedUser` | Дополнительно статус `verified` и непустой Minecraft nickname |
| `requireMainInspector` | Telegram ID или username, заданный через `INSPECTOR_CHAT_ID` |
| `isTerritoryManager` | Владелец или управляющий именно этой территории, причём территория должна быть approved |

Критические проверки выполняются на сервере. UI может скрывать недоступные действия для удобства, но это не security boundary.

Minecraft nickname uniqueness is case-insensitive at the database boundary. `users.mc_nickname` is checked using `lower(trim(...))`; `guard_users_nickname_normalized_insert` and `_update` reject concurrent or case-variant duplicates, while `idx_users_mc_nickname_normalized` supports the lookup. Service-level checks provide a friendly HTTP 409, but the D1 triggers are the final concurrency guard. The v45 migration does not silently rename or delete pre-existing duplicate accounts; any legacy conflicts require explicit reconciliation.

Роль главного инспектора не выводится из клиентского payload. `INSPECTOR_CHAT_ID` может задаваться Telegram ID либо username; фактическое значение хранится в Cloudflare Worker secret. Удаление главного инспектора запрещено для обоих вариантов настройки: административная операция сравнивает числовой ID и нормализованный username из каталога пользователей.

## 4. Публичные маршруты и отдельная защита webhook

Следующие method/path комбинации не входят в Telegram Init Data route-auth matrix и доступны как публичные read/asset endpoints:

| Method / path | Ограничение выдачи |
|---|---|
| `GET /` | Публичный root descriptor |
| `GET /api/health` | Health response; D1 и Telegram component status |
| `GET /api/territories` | Только утверждённые территории и связанный публичный payload |
| `GET /api/comments` | Комментарии только для утверждённой территории |
| `GET /api/screenshots` | Только approved screenshots утверждённых территорий |
| `GET /api/screenshots/{id}` | Выдача только при approved screenshot и approved parent territory; ответ `no-store`, чтобы отклонение/удаление не оставляло изображение в browser cache |
| `GET /api/map`, `HEAD /api/map` | Legacy image fallback; основной map loader использует публичный map-assets manifest/tiles |
| `GET /api/faq` | Публичный текст FAQ |
| `GET /api/customization/items/{id}/image` | Публичный image asset визуала |
| `GET /api/telegram-sticker` | Публичная выдача сохранённого Telegram sticker/award asset |

Публичность этих read/asset routes намеренная. Она не означает публичность административных write endpoints и не должна расширяться на сырые пользовательские списки. В частности, отдельный `GET /api/ratings` удалён; `POST /api/ratings` остаётся защищённым write endpoint.

`POST /api/webhook` также не использует Telegram Web App Init Data: это отдельный server-to-server ingress, который проверяет `X-Telegram-Bot-Api-Secret-Token` до разбора update. Его защита описана ниже.

`tests/route-auth-matrix.test.js` содержит 72 защищённые method/path комбинации и проверяет, что запрос без Init Data отклоняется с 401 до protected work. Матрица не включает перечисленные публичные routes и webhook secret guard; она также не доказывает положительные права каждой авторизованной роли.

## 5. Telegram webhook ingress

Реализация: `bot/src/telegram/webhook.js`.

- Webhook принимает только запрос с корректным `X-Telegram-Bot-Api-Secret-Token`.
- `TELEGRAM_WEBHOOK_SECRET` должен быть настроен и соответствовать допустимому формату. При отсутствии/некорректной конфигурации Worker возвращает 503 (fail-closed).
- При отсутствии или неверном заголовке возвращается 403 до разбора update.
- Для actor с активным `account_deletion_locks` webhook прекращает обработку до синхронизации пользователя, банковских команд и callback handlers.
- Callback-и с административными префиксами дополнительно проверяют роль; бизнес-операции повторно проверяют права внутри соответствующих сервисов. Команды скидок банкира защищены отдельными D1 triggers на `visual_discount_operations.actor_telegram_id`, поскольку их dispatch выполняется до общей проверки банковского обработчика.

Webhook secret должен совпадать с `secret_token`, установленным при регистрации Telegram webhook. Не отключайте ingress guard для «временного» восстановления.

## 6. Защита жизненного цикла аккаунта

Основной механизм — `account_deletion_locks` в D1.

- Lock устанавливается до очистки связанных записей.
- `requireUser` возвращает 409 с кодом `ACCOUNT_DELETION_IN_PROGRESS` для заблокированного аккаунта.
- Telegram webhook игнорирует действия заблокированного actor до побочных операций.
- D1 triggers блокируют повторное создание или изменение выбранных связей для locked identity: users, user_directory, inspectors, memberships, manager roles, territory ownership, currency, inventory, financial operations, invitations, manager workflows, ratings, comments, screenshots, event state, banker visual-discount operations и других защищённых записей.
- Восстановление владельца и одобрение территории исключают аккаунты с активным lock из выбора/назначения основателя; проверка кандидата повторяется непосредственно в SQL.
- Уведомления не должны продолжать доставляться удаляемым аккаунтам: территориальные рассылки, прямые сообщения управляющим, объявления об ивентах и приглашения используют фильтр/claim с повторной проверкой `account_deletion_locks` в D1.
- Cleanup выполняется поэтапно. Если обязательный этап падает, lock сохраняется; повторная административная попытка продолжает идемпотентную очистку.
- Lock снимается только после успешного завершения удаления пользователя и каталожной записи.
- HTTP-модерация и удаление скриншотов, как и Telegram callback модерация, повторно проверяют lock действующего пользователя внутри `UPDATE`/`DELETE`; предварительного `requireUser` недостаточно для защиты от гонки.
- Для публичных screenshot image URLs установлен `Cache-Control: no-store`: браузер должен заново проверить статус в D1 при следующем запросе после модерации/удаления.

Не удаляйте lock вручную и не обходите его через SQL/админский UI. Для восстановления используйте штатный повторный cleanup после устранения причины ошибки.

Профильная спецификация: [ADMIN_ACCOUNT_LIFECYCLE.md](./features/ADMIN_ACCOUNT_LIFECYCLE.md). Подробный перечень триггеров и тестовых инвариантов — `tests/account-deletion-lock.test.js`.

## 7. D1, атомарность и финансовые операции

- D1 SQL должен использовать bound parameters; не конкатенируйте пользовательские значения в SQL.
- Изменения владельцев, управляющих, членства и identity выполняются через условные SQL-предикаты и/или D1 batch там, где это требуется инвариантом.
- `isTerritoryManager` — предварительная scoped-проверка владельца/управляющего, но сама по себе не является финальным барьером записи. Для привилегированных manager-only writes SQL повторно проверяет `users.status='verified'`, непустой Minecraft nickname, `territories.status='approved'` и актуальную связь owner/manager в том же `INSERT`/`UPDATE`/`DELETE`, который меняет данные. Владелец хранится отдельно в `territories.owner_telegram_id` и не обязан иметь строку в `territory_managers`, поэтому SQL guard должен явно проверять обе ветви.
- Предварительная проверка нужна для раннего отказа и понятного UX; окончательное решение принимает условная D1-запись. Если guard не затронул строки, handler возвращает `403`/`409`, а не сообщает об успехе. В многозапросных операциях (например, уплотнение award slots) guard повторяется в каждом statement внутри D1 batch.
- Новые manager-only операции должны соблюдать это правило: нельзя полагаться только на `isTerritoryManager` перед отдельной записью, поскольку роль может измениться между проверкой и commit.
- Для финансовых и повторяемых операций используются ledger/idempotency records, включая `financial_operations`, `bank_transactions`, `visual_discount_operations`, `gem_spend_log` и `event_create_requests`.
- Уведомления и другие внешние side effects должны сохранять установленный порядок относительно commit. Best-effort уведомление не должно отменять уже зафиксированную операцию, если таков контракт сервиса.
- Диагностика D1 `GET /api/admin/diagnostics/d1` ограничена главным инспектором и выполняет read-only inventory/checks; это не endpoint для исправления данных.

Не изменяйте таблицы или schema version вручную для обхода миграции. См. [DATABASE_INITIALIZATION.md](./features/DATABASE_INITIALIZATION.md) и [TREASURY.md](./features/TREASURY.md).

## 8. Загрузка файлов и внешние ресурсы

### Исходная карта

Основной backend:
- допускает загрузку только от главного инспектора;
- проверяет PNG/JPEG/WebP MIME и размер до 90 000 000 байт;
- использует потоковую передачу в GitHub Release, а не буферизацию полного файла в памяти Worker;
- загружает source asset, запускает `workflow_dispatch` и принимает его только при HTTP 204; после этого одной D1 batch-операцией сохраняет source URL/MIME и очищает legacy keys; старые assets удаляются только после успешной записи.

Map-assets downloader:
- принимает только plain HTTPS Release Asset URL из `CounterBoard/Voxygen-map-storage`;
- проверяет путь и расширение;
- ограничивает размер скачивания 90 000 000 байт;
- разрешает redirect только на allowlist GitHub asset hosts, запрещает дополнительный redirect;
- не пересылает GitHub API token на signed asset host.

Генератор:
- проверяет фактический формат через Pillow;
- требует квадратный растр;
- ограничивает каждую сторону 8944 px и pixel budget 80 000 000;
- создаёт versioned WebP preview/tiles и manifest.

### Telegram stickers

Сервис доставки наград проверяет Telegram file path и формат. Для TGS применяются ограничения сжатого размера, распакованного JSON, векторных размеров и внешних asset URL. Не добавляйте произвольную загрузку удалённых файлов или доверие к расширению, присланному клиентом.

Map-assets ресурсы публичны и используют CORS для чтения Mini App. Не помещайте туда приватные пользовательские файлы, идентификаторы аккаунтов или закрытые данные.

Подробности: [WORLD_MAP_PUBLICATION.md](./features/WORLD_MAP_PUBLICATION.md), [TERRITORY_AWARDS_STICKER_DELIVERY.md](./features/TERRITORY_AWARDS_STICKER_DELIVERY.md) и [контракт map loader](https://github.com/CounterBoard/Voxygen-map-assets/blob/main/MAP_LOADER_CONTRACT_RU.md).

## 9. Логи и диагностика

- Backend назначает request ID и возвращает его в `X-Request-ID`; диагностические события должны связывать этап операции с request ID.
- В логах нельзя сохранять BOT_TOKEN, webhook secret, GitHub tokens, полное Telegram Init Data или приватные payloads.
- Не копируйте в issue/PR сырые D1 dumps, личные данные и signed Release URLs с query-параметрами.
- Для triage используйте безопасный error code, HTTP status, request ID, workflow run ID, этап pipeline и mapVersion.
- Read-only diagnostics не заменяют резервное копирование и контролируемую миграцию/исправление данных.

## 10. Автоматизированная проверка и её пределы

Ключевые проверки:
- `tests/telegram-auth.test.js` — проверка Telegram Init Data;
- `tests/webhook-security.test.js` — fail-closed webhook secret и отказ неверных запросов;
- `tests/telegram-webhook-dispatch.test.js` — порядок message/callback dispatch, deletion-lock short-circuit и role gate административных callback;
- `tests/route-auth-matrix.test.js` — отклонение неаутентифицированных запросов на защищённых маршрутах;
- `tests/territory-rbac.test.js` — область действия прав владельца/управляющего;
- `tests/account-deletion-lock.test.js` и `tests/account-deletion-api-guard.test.js` — lock и защита от повторного создания связей;
- `tests/treasury-service.test.js`, `tests/telegram-bank-handler.test.js` и `tests/telegram-award-sticker-service.test.js` — финансовые/Telegram сервисы;
- Python tests в `Voxygen-map-assets/tests/` — source URL, redirect, размер и image pipeline.

Важно:
- Route-auth matrix проверяет прежде всего отказ неаутентифицированному запросу; она не является полной положительной матрицей всех сочетаний ролей.
- Положительные права и бизнес-инварианты проверяются специализированными service tests.
- Успешный CI не подтверждает настройки production secrets, регистрацию webhook, Cloudflare edge behavior, D1 concurrency в production или работу реального Telegram Android WebView.
- Этот документ не утверждает, что выполнен внешний security audit или penetration test.

При изменении auth, permissions, webhook, D1 triggers, file upload или external integrations обновляйте эту модель и соответствующие feature specs в том же PR.
