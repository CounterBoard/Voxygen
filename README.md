# Voxygen

Voxygen — Telegram Mini App для управления игровыми территориями и сообществом. Проект включает React frontend, Cloudflare Workers backend, Cloudflare D1, Telegram Bot API и отдельный pipeline публикации интерактивной карты мира.

Этот файл — стартовая точка для разработчиков и сопровождающих проект. Полная документация находится в [docs/README.md](docs/README.md).

## Быстрые ссылки

- [Карта документации](docs/README.md) — где искать сведения о проекте.
- [Архитектура](docs/ARCHITECTURE.md) — компоненты, репозитории, Workers, модули и границы ответственности.
- [Разработка и проверки](docs/DEVELOPMENT_GUIDE.md) — локальный запуск, тесты, CI и правила внесения изменений.
- [Эксплуатация и восстановление](docs/OPERATIONS_GUIDE.md) — конфигурация Workers, секреты, deployment, D1, карта и диагностика.
- [Модель безопасности](docs/SECURITY_MODEL.md) — Telegram auth/webhook, серверные роли, блокировки удаления аккаунтов и защита данных.
- [Функциональная документация](Functional_System.txt) — подробное описание поведения приложения, API, D1, Telegram, карты и бизнес-правил.
- [Дизайн-система](docs/design-system/DESIGN.md) — визуальные принципы и контракт тем.
- [Архитектура тем](docs/design-system/THEME_ARCHITECTURE.md) — каталог, токены и разрешение темы.
- [QA дизайн-системы](docs/design-system/QA_CHECKLIST.md) — автоматические и ручные проверки интерфейса.

## Репозитории проекта

| Репозиторий | Назначение |
|---|---|
| [Voxygen](https://github.com/CounterBoard/Voxygen) | Frontend, основной backend Worker, D1 schema/migrations, общие модули и тесты |
| [Voxygen-map-assets](https://github.com/CounterBoard/Voxygen-map-assets) | Генерация Deep Zoom, manifest, preview, тайлы и публикация статических ресурсов карты |
| [Voxygen-map-storage](https://github.com/CounterBoard/Voxygen-map-storage) | Оригиналы карт в GitHub Release Assets |

## Быстрый старт

Требуется Node.js 22.

~~~bash
npm install
npm run dev
~~~

**Важно:** `npm run dev` запускает локальный Vite frontend, но `src/config/api.js` пока содержит фиксированные production-адреса backend и map-assets. Поэтому локально открытый интерфейс всё равно обращается к production Worker/D1 и production-карте. Не выполняйте через него тестовые записи, административные операции или проверку destructive-сценариев, если намеренно не работаете с production-данными. Изолированного local API override сейчас нет.

Основные проверки:

~~~bash
npm test
npm run build
node --check bot/src/worker.js
npx --yes wrangler@4.162.0 deploy --dry-run --config bot/wrangler.toml
~~~

Подробности, ограничения и процесс работы описаны в [руководстве разработчика](docs/DEVELOPMENT_GUIDE.md).

## Важные правила

- Backend-проверки авторизации и прав остаются обязательными: скрытие UI-кнопки не является защитой.
- При изменении backend сохраняйте API-контракты, D1-инварианты, транзакционность, идемпотентность и существующие побочные эффекты.
- Секреты и Telegram Init Data нельзя помещать в исходный код, документацию, PR или логи.
- Изменения вносите через отдельную ветку и Pull Request; перед слиянием должны пройти применимые CI-проверки.
- Каждый commit в `main` автоматически запускает deployment через Cloudflare Git integration. GitHub Actions validation и Cloudflare deployment — независимые процессы: успешный CI не подтверждает завершение deployment. Не сливайте изменения до прохождения применимых проверок и выполнения обязательных review.
- CI dry-run не заменяет ручную проверку реального Telegram WebView, D1 и production Worker.

Документация должна соответствовать текущему состоянию main. Если изменение влияет на поведение, архитектуру, API, данные, безопасность или эксплуатацию, обновляйте соответствующий документ в том же PR.
