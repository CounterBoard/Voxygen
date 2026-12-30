# Документация Voxygen

Это центральный каталог документации проекта. Документы разделены по назначению: обзор и архитектура, разработка, функциональное поведение, дизайн-система, эксплуатация и специализированные подсистемы.

Если сведения расходятся, применяйте следующий порядок проверки:

1. **Работающий код и конфигурация в актуальном `main`** — источник фактической реализации.
2. **Специализированная спецификация** — подробный контракт конкретной подсистемы, если она существует.
3. **`Functional_System.txt`** — функциональное описание продукта, API, данных и бизнес-инвариантов; исторические дополнения в нём следует читать с учётом даты.
4. **Этот каталог и обзорные документы** — навигация и объяснение архитектуры/процесса.

Документация не заменяет проверки кода, CI и ручной production-проверки. Если реализация изменилась, а документ ещё нет, расхождение нужно устранить в том же PR.

## С чего начать

| Документ | Для чего нужен |
|---|---|
| [README.md](../README.md) | Краткий обзор проекта, быстрый запуск и основные ограничения |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Архитектура системы, репозитории, Workers, модули и границы ответственности |
| [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md) | Практические инструкции по frontend, backend services, Worker composition, HTTP routes, D1 migrations и tests |
| [OPERATIONS_GUIDE.md](OPERATIONS_GUIDE.md) | Runtime-конфигурация, секреты, deployment, D1, публикация карты, диагностика и восстановление |
| [INTEGRATIONS.md](INTEGRATIONS.md) | Полная карта внешних систем, направлений обмена, секретов, fallback и retry boundaries |
| [SECURITY_MODEL.md](SECURITY_MODEL.md) | Границы доверия, Telegram auth/webhook, RBAC, account deletion locks, D1 и загрузка файлов |
| [Functional_System.txt](../Functional_System.txt) | Подробное функциональное и техническое описание: продукт, API, D1, Telegram, карта, настройки и история важных изменений |

## Функциональные спецификации

Спецификации описывают текущие границы модулей, контракты и инварианты. Список намеренно полный: новые документы добавляются сюда при создании.

### Приложение, frontend и профиль

| Документ | Область |
|---|---|
| [APP_SHELL.md](features/APP_SHELL.md) | Корневое состояние, навигация, композиция экранов и границы текущей модульности frontend |
| [APP_SHELL_ASSETS.md](features/APP_SHELL_ASSETS.md) | Оболочка приложения, общие стили и статические ресурсы |
| [FRONTEND_STATIC_ASSETS.md](features/FRONTEND_STATIC_ASSETS.md) | Владение frontend-ресурсами и правила их подключения |
| [PROFILE_LOADING.md](features/PROFILE_LOADING.md) | Загрузка и обновление Telegram-профиля |
| [USER_PROFILE.md](features/USER_PROFILE.md) | Профиль пользователя и синхронизация Telegram identity |
| [USER_REGISTRATION.md](features/USER_REGISTRATION.md) | Регистрация, заявки и модерация Minecraft-ника |
| [USER_SETTINGS.md](features/USER_SETTINGS.md) | Персональные настройки, эффективные значения и обновление состояния |
| [SHARED_FORMATTING.md](features/SHARED_FORMATTING.md) | Общие форматтеры, identity helpers и межслойные утилиты |
| [TRANSIENT_NOTIFICATIONS.md](features/TRANSIENT_NOTIFICATIONS.md) | Временные уведомления интерфейса и правила повторного показа |

### Территории и городское управление

| Документ | Область |
|---|---|
| [TERRITORY_DATA.md](features/TERRITORY_DATA.md) | Загрузка, нормализация и обновление сводных данных территорий |
| [TERRITORY_DETAILS.md](features/TERRITORY_DETAILS.md) | Экран подробной информации о территории |
| [TERRITORY_APPROVAL.md](features/TERRITORY_APPROVAL.md) | Процесс инспекторского утверждения территории |
| [TERRITORY_ADMINISTRATION.md](features/TERRITORY_ADMINISTRATION.md) | Административные операции, смена основателя и управляющих |
| [TERRITORY_MANAGEMENT.md](features/TERRITORY_MANAGEMENT.md) | Управление жителями, приглашениями, ролями и городскими настройками |
| [TERRITORY_MANAGER_READS.md](features/TERRITORY_MANAGER_READS.md) | Запросы списка управляющих и территорий пользователя |
| [TERRITORY_OWNERSHIP.md](features/TERRITORY_OWNERSHIP.md) | Восстановление и проверка владения территориями |
| [TERRITORY_RECRUITMENT.md](features/TERRITORY_RECRUITMENT.md) | Объявления о наборе и контакт управляющего |
| [TERRITORY_FEEDBACK.md](features/TERRITORY_FEEDBACK.md) | Оценки, отзывы, модерация и ответы |
| [TERRITORY_METRICS.md](features/TERRITORY_METRICS.md) | Расчёт рейтинговых показателей |
| [TERRITORY_SCREENSHOTS.md](features/TERRITORY_SCREENSHOTS.md) | Загрузка, модерация, выдача и удаление скриншотов |

### Визуалы, экономика и события

| Документ | Область |
|---|---|
| [CUSTOMIZATION.md](features/CUSTOMIZATION.md) | Каталог визуалов, инвентарь, покупки, оформление и достижения |
| [EVENTS_CALENDAR.md](features/EVENTS_CALENDAR.md) | События, календарь, валидация и часовые пояса |
| [EVENTS_VISUAL_DISCOUNTS_TERRITORY_BANNER.md](features/EVENTS_VISUAL_DISCOUNTS_TERRITORY_BANNER.md) | Ограничения событий, скидки на визуалы, баннеры и связанные правила |
| [TREASURY.md](features/TREASURY.md) | Личные и территориальные балансы, переводы и банковские команды |
| [TELEGRAM_NOTIFICATIONS.md](features/TELEGRAM_NOTIFICATIONS.md) | Доставка Telegram-уведомлений и предпочтения получателей |
| [TELEGRAM_WEBHOOK.md](features/TELEGRAM_WEBHOOK.md) | Защищённый вход Telegram updates, callback/message dispatch и порядок обработки |
| [TERRITORY_AWARDS_STICKER_DELIVERY.md](features/TERRITORY_AWARDS_STICKER_DELIVERY.md) | Telegram custom emoji / sticker delivery для наград территорий |

### Администрирование и системные настройки

| Документ | Область |
|---|---|
| [ADMIN_ACCOUNT_LIFECYCLE.md](features/ADMIN_ACCOUNT_LIFECYCLE.md) | Безопасное удаление аккаунта и очистка связанных данных |
| [ADMIN_DIAGNOSTICS.md](features/ADMIN_DIAGNOSTICS.md) | Read-only диагностика D1 для главного инспектора и health endpoint |
| [ADMIN_GLOBAL_SETTINGS.md](features/ADMIN_GLOBAL_SETTINGS.md) | Backend-сервис глобальных настроек и срок действия override |
| [GLOBAL_SETTINGS.md](features/GLOBAL_SETTINGS.md) | Frontend-панель глобальных настроек |
| [ADMIN_INSPECTOR_MANAGEMENT.md](features/ADMIN_INSPECTOR_MANAGEMENT.md) | Управление списком инспекторов |
| [ADMIN_SITE_CONTENT.md](features/ADMIN_SITE_CONTENT.md) | Управление FAQ и содержимым главного экрана |
| [ADMIN_USER_MANAGEMENT.md](features/ADMIN_USER_MANAGEMENT.md) | Администрирование пользовательских аккаунтов |
| [USER_MANAGEMENT.md](features/USER_MANAGEMENT.md) | Backend-жизненный цикл пользователей и аккаунтов |
| [IDENTITY_TRANSFER.md](features/IDENTITY_TRANSFER.md) | Перенос и согласование Telegram identity |

### База данных, Worker и карта

| Документ | Область |
|---|---|
| [DATABASE_INITIALIZATION.md](features/DATABASE_INITIALIZATION.md) | Порядок инициализации D1, schema migrations, caches и retry semantics |
| [WORKER_RUNTIME.md](features/WORKER_RUNTIME.md) | HTTP routing, Worker runtime и scheduled tasks |
| [WORLD_MAP.md](features/WORLD_MAP.md) | Отображение карты, координатная система, загрузчик и backend read boundary |
| [WORLD_MAP_PUBLICATION.md](features/WORLD_MAP_PUBLICATION.md) | Загрузка исходника, pipeline генерации и публикация новой версии |

## Дизайн-система и интерфейс

| Документ | Для чего нужен |
|---|---|
| [DESIGN.md](design-system/DESIGN.md) | Визуальные принципы и контракт дизайн-системы |
| [VISUAL_CANON.md](design-system/VISUAL_CANON.md) | Единый визуальный канон: композиция экранов, поверхности, типографика, навигация, состояния и приоритеты улучшений |
| [OPEN_UI_REFERENCE.md](design-system/OPEN_UI_REFERENCE.md) | Библиотека референсов Open UI и правила адаптации паттернов к Voxygen Mini App |
| [UNSLOP_REFERENCE.md](design-system/UNSLOP_REFERENCE.md) | Методика Unslop: девять проходов визуального ревью и правила адаптации без потери идентичности Voxygen |
| [MATERIAL_3_SKILL_REFERENCE.md](design-system/MATERIAL_3_SKILL_REFERENCE.md) | Анализ Material 3 Skill: токены, компоненты, адаптивность и accessibility с границами применимости для React Mini App |
| [VISUAL_AUDIT.md](design-system/VISUAL_AUDIT.md) | Результаты анализа 21 скриншота и исходного кода: подтверждённые наблюдения, риски, непроверенные состояния и приоритеты |
| [VISUAL_UPGRADE_BLUEPRINT.md](design-system/VISUAL_UPGRADE_BLUEPRINT.md) | Поэтапный план большого визуального обновления: этапы, экранные направления, критерии готовности и границы scope |
| [THEME_ARCHITECTURE.md](design-system/THEME_ARCHITECTURE.md) | Каталог тем, runtime-разрешение и структура token packs |
| [THEME_AUTHORING_GUIDE.md](design-system/THEME_AUTHORING_GUIDE.md) | Практический процесс создания и публикации темы |
| [THEME_TOKEN_REFERENCE.md](design-system/THEME_TOKEN_REFERENCE.md) | Индекс CSS theme tokens; фактический источник значений — CSS |
| [INTERFACE_RULES.md](design-system/INTERFACE_RULES.md) | Отступы, цвета, компоненты, состояния и обратная связь |
| [QA_CHECKLIST.md](design-system/QA_CHECKLIST.md) | Автоматические и ручные проверки UI и тем |

## Связанные репозитории и документация карты

Картографическая подсистема распределена между тремя репозиториями:

- [Voxygen](https://github.com/CounterBoard/Voxygen) — интерфейс, основной API, авторизация, D1 и инициирование загрузки карты.
- [Voxygen-map-assets](https://github.com/CounterBoard/Voxygen-map-assets) — [README pipeline](https://github.com/CounterBoard/Voxygen-map-assets/blob/main/README.md), [контракт manifest/loader](https://github.com/CounterBoard/Voxygen-map-assets/blob/main/MAP_LOADER_CONTRACT_RU.md), генерация Deep Zoom и публикация статических ресурсов.
- [Voxygen-map-storage](https://github.com/CounterBoard/Voxygen-map-storage) — [правила хранения исходных изображений](https://github.com/CounterBoard/Voxygen-map-storage/blob/main/README.md) в GitHub Release Assets.

## История изменений

[docs/changes/](changes/) содержит хронологические заметки о выделении модулей, исправлениях и важных изменениях. Это журнал разработки, а не источник актуального контракта: для текущего поведения используйте профильные feature specs и код.

## Основные исходники

- Frontend: `src/`
- Backend Worker: `bot/src/`
- Базовая D1 schema: `bot/schema.sql`
- Инициализация и миграции D1: `bot/src/db/`
- Общие frontend/backend модули: `shared/`
- Автоматические тесты: `tests/`
- CI основного репозитория: `.github/workflows/validate.yml`
- Конфигурация frontend Worker: `wrangler.jsonc`
- Конфигурация backend Worker: `bot/wrangler.toml`

## Как поддерживать документацию

- Не копируйте подробную спецификацию целиком в несколько документов: назначьте один профильный источник и ссылайтесь на него.
- При добавлении feature spec добавляйте ссылку в соответствующую группу выше.
- Отделяйте подтверждённое поведение от предположений и ручных QA-проверок.
- Не записывайте секретные значения, токены, Telegram Init Data, персональные данные и приватные production-данные.
- Обновляйте ссылки и этот индекс при добавлении, переименовании или удалении документа.
- Не считайте успешный build или Wrangler dry-run подтверждением production-доступности.
- При изменении структуры каталогов, ответственности модулей или workflow обновляйте [архитектуру](ARCHITECTURE.md) и [руководство разработчика](DEVELOPMENT_GUIDE.md).
