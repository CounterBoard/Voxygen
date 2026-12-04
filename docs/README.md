# Документация Voxygen

Это центральный каталог документации проекта. Документы разделены по назначению: обзор и архитектура, разработка, функциональное поведение, дизайн-система и специализированные подсистемы.

Если сведения расходятся, применяйте следующий порядок проверки:

1. **Работающий код и конфигурация в актуальном main** — источник фактической реализации.
2. **Специализированная спецификация** — подробный контракт конкретной подсистемы, если она существует.
3. **Functional_System.txt** — функциональное описание продукта, API, данных и бизнес-инвариантов.
4. **Этот каталог и обзорные документы** — навигация и объяснение архитектуры/процесса.

Документация не заменяет проверки кода, CI и ручной production-проверки. Если реализация изменилась, а документ ещё нет, расхождение нужно устранить в том же PR.

## С чего начать

| Документ | Для чего нужен |
|---|---|
| [README.md](../README.md) | Краткий обзор и быстрый старт |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Архитектура всей системы, репозитории, Workers, модули и границы ответственности |
| [DEVELOPMENT_GUIDE.md](DEVELOPMENT_GUIDE.md) | Пошаговые инструкции и кодовые паттерны для frontend, backend services, Worker composition, HTTP routes, D1 migrations и tests |
| [Functional_System.txt](../Functional_System.txt) | Полная функциональная и техническая документация текущего поведения |

## Дизайн-система и frontend

| Документ | Для чего нужен |
|---|---|
| [DESIGN.md](design-system/DESIGN.md) | Визуальные принципы и контракт дизайн-системы |
| [THEME_ARCHITECTURE.md](design-system/THEME_ARCHITECTURE.md) | Каталог тем, runtime-разрешение и структура token packs |
| [THEME_AUTHORING_GUIDE.md](design-system/THEME_AUTHORING_GUIDE.md) | Практический процесс создания и публикации темы |
| [THEME_TOKEN_REFERENCE.md](design-system/THEME_TOKEN_REFERENCE.md) | Индекс CSS theme tokens; фактический источник значений — CSS |
| [INTERFACE_RULES.md](design-system/INTERFACE_RULES.md) | Отступы, цвета, компоненты, состояния и обратная связь |
| [QA_CHECKLIST.md](design-system/QA_CHECKLIST.md) | Автоматические и ручные проверки UI и тем |

## Специализированные функциональные документы

| Документ | Для чего нужен |
|---|---|
| [EVENTS_VISUAL_DISCOUNTS_TERRITORY_BANNER.md](features/EVENTS_VISUAL_DISCOUNTS_TERRITORY_BANNER.md) | Ограничения событий, скидки визуалов, баннеры и связанные правила |
| [TERRITORY_AWARDS_STICKER_DELIVERY.md](features/TERRITORY_AWARDS_STICKER_DELIVERY.md) | Telegram custom emoji / sticker delivery для наград территорий |

Дополнительные спецификации находятся в [docs/features/](features/). В частности, [DATABASE_INITIALIZATION.md](features/DATABASE_INITIALIZATION.md) описывает порядок D1 initialization, schema migrations, caches и retry semantics. Новые подробные спецификации отдельных подсистем размещайте в docs/features/ и добавляйте сюда.

## Документация связанных репозиториев

Хронология отдельных архитектурных/функциональных изменений ведётся в [docs/changes/](changes/). Эти записи дополняют, но не заменяют текущие feature specs.

Некоторые части Voxygen живут в отдельных репозиториях и имеют собственные README:

- [Voxygen-map-assets](https://github.com/CounterBoard/Voxygen-map-assets) — pipeline генерации и публикации карты, формат manifest, cache/CORS, ограничения изображений, секреты и проверки.
- [Voxygen-map-storage](https://github.com/CounterBoard/Voxygen-map-storage) — правила хранения исходных изображений карты в GitHub Release Assets.

## Основные исходники

- Frontend: src/
- Backend Worker: bot/src/
- Базовая D1 schema: bot/schema.sql
- Инициализация и миграции D1: bot/src/db/
- Общие frontend/backend модули: shared/
- Автоматические тесты: tests/
- CI: .github/workflows/validate.yml
- Конфигурация frontend Worker: wrangler.jsonc
- Конфигурация backend Worker: bot/wrangler.toml

## Как поддерживать документацию

- Не копируйте подробную спецификацию целиком в несколько документов: назначьте один профильный источник и ссылайтесь на него.
- Отделяйте подтверждённое поведение от предположений и ручных QA-проверок.
- Не записывайте секретные значения, токены, Telegram Init Data, персональные данные и приватные production-данные.
- Обновляйте ссылки и этот индекс при добавлении, переименовании или удалении документа.
- Не считайте успешный build или Wrangler dry-run подтверждением production-доступности.
- При изменении структуры каталогов, ответственности модулей или workflow обновляйте [архитектуру](ARCHITECTURE.md) и [руководство разработчика](DEVELOPMENT_GUIDE.md).
