# Baseline Capture Runbook

Дата: 30 декабря 2026
Статус: процедура подготовки; runtime capture не выполнен.

## 1. Назначение и границы

Runbook описывает безопасную и повторяемую подготовку визуального baseline. Это документация и QA-процедура, не разрешение на реализацию.

Не менять структуру экранов, порядок и расположение элементов, геометрию контролов, режимы, маршруты, роли, права, API, пользовательские данные или бизнес-логику. Не создавать тестовые записи в production.

Evidence уровни: E1 — предоставленные скриншоты; E2 — исходный код и контракты; E3 — новый runtime screenshot; E4 — DOM/viewport measurements; E5 — ручная проверка взаимодействий и доступности. Нельзя считать E1/E2 доказательством E3/E4/E5.

## 2. Проверенная конфигурация

Проверены package.json, README.md, docs/DEVELOPMENT_GUIDE.md и .github/workflows/validate.yml ветки docs/voxygen-visual-upgrade-blueprint.

| Пункт | Подтверждено |
|---|---|
| Node.js | 22 |
| Dev server | Vite, npm run dev |
| Build | npm run build |
| Tests | Node built-in test runner; npm test = node --test && npm run theme:check |
| Theme check | npm run theme:check |
| Browser automation | Playwright, Puppeteer и Cypress отсутствуют в package.json |
| Vite config | React plugin; proxy/API override не объявлен |
| API/map URLs | src/config/api.js содержит фиксированные production URL |
| CI workflow | .github/workflows/validate.yml |

## 3. Критическое ограничение безопасности

npm run dev запускает только frontend. Локально открытое приложение продолжает обращаться к production Worker, D1 и map-assets. В репозитории не обнаружен готовый изолированный frontend + local Worker + local D1 стек или однокомандный local API override.

Не выполнять через такую сборку действия, способные записывать данные: создание/редактирование территорий и событий, отзывы, оценки, настройки, казна, заявки и административные операции. Не выполнять destructive/financial QA на реальных данных. Пока изолированное окружение не подтверждено, runtime capture ограничить безопасными read-only состояниями тестового аккаунта; при сомнении остановиться. Локальный Vite URL не означает локальный backend.

## 4. Подготовка checkout и проверки

1. Зафиксировать полный commit SHA кодовой базы приложения, branch и время. Не использовать плавающую branch-ссылку как единственную идентификацию.
2. Установить Node.js 22.
3. В корне репозитория выполнить:

```bash
npm install --no-audit --no-fund
npm test
npm run build
node --check bot/src/worker.js
```

4. Для backend bundle dry-run:

```bash
npx --yes wrangler@4.162.0 deploy --dry-run --config bot/wrangler.toml
```

Не запускать deployment, миграции, seed или реальные API mutations. Dry-run не является проверкой Telegram WebView. Сохранить exit code, вывод и SHA checkout.

## 5. CI и stacked PR

Workflow validate.yml запускается на push в main и pull_request, направленный в main. Он устанавливает Node 22, зависимости, выполняет npm test, npm run build, node --check bot/src/worker.js и Wrangler dry-run.

PR #285 направлен в docs/voxygen-visual-canon, а не в main. Поэтому текущий фильтр pull_request.branches: [main] не запускает этот workflow для PR #285. Отсутствие workflow run не означает провал тестов. Не менять base PR ради CI без отдельного решения по зависимости PR #284 → PR #285.

Отдельная проверка 30.12.2026: PR #284 синхронизирован с main и его Validate Voxygen workflow #52757594121 прошёл все шаги; PR #285 cleanly stacked на PR #284 и остаётся Draft. Это не заменяет E3/E4/E5.

## 6. Обязательные метаданные capture

Для каждого изображения фиксировать: repository, полный commit SHA, branch, build command/result, runtime URL и тип среды, подтверждённое направление API/map запросов, устройство, OS, Telegram/WebView version (или unknown), CSS viewport, DPR, ориентацию, theme ID, роль/fixture без персональных данных, data state, timestamp, имя файла и действия для воспроизведения.

Не записывать Telegram init data, bot token, cookies, auth headers, реальные Telegram IDs или другие секреты. Не угадывать неизвестные версии — ставить unknown.

## 7. Viewport matrix

| ID | CSS viewport | Назначение |
|---|---:|---|
| VP-320 | 320 × 700 | узкий экран |
| VP-360 | 360 × 800 | компактный телефон |
| VP-390 | 390 × 844 | широкий телефон |
| VP-LS | 844 × 390 | landscape / малая высота |

Фиксировать CSS viewport, не только физическое разрешение. Desktop browser emulation — дополнительный capture; он не заменяет Telegram Android WebView.

## 8. Состояния

Для Core Screens 01–05 следовать state matrix из VISUAL_REGRESSION_BASELINE.md. Захватывать populated, предусмотренные empty, loading/error/retry и существующие modal/expanded/edit состояния. Роли проверять только на подготовленных тестовых аккаунтах/фикстурах.

Не создавать production-данные ради кадра. Не подменять состояние ручным DOM editing и не выдавать его за доказательство runtime поведения.

## 9. Съёмка и хранение

1. Сначала снять экран без модального слоя, затем отдельные состояния при том же viewport/theme.
2. Сохранять оригинал без crop/resize.
3. Использовать детерминированное имя, например CS02_VP360_owner_populated_YYYYMMDD_HHMM.png.
4. Добавить запись в manifest с evidence_level E3.
5. Производные overlay/diff хранить отдельно от оригинала.
6. Не смешивать разные viewport, DPR, темы и data fixtures в одном pixel-diff наборе.

## 10. Геометрия E4

Измерять на том же commit/build и viewport, что и E3. Для ключевых областей записывать bounding box x/y/width/height в CSS px, computed font family/size/weight/line-height, padding/margin/gap, radius/border, visibility/overflow, safe-area (если доступно), selector/component и способ измерения.

Не выводить DOM координаты из PNG без учёта DPR, масштаба и crop. Если DevTools/DOM inspection недоступны, E4 остаётся pending; визуальная оценка не считается DOM measurement.

## 11. Ручная проверка E5

На изолированном тестовом окружении проверить touch targets, keyboard focus/focus-visible, TalkBack names/order, modal focus/close/restore/scroll, длинные тексты, overflow, клавиатуру, landscape, reduced motion и карту (pan/pinch/zoom/reset). Исключить любые действия с побочным эффектом, если окружение не изолировано.

## 12. Manifest template

```yaml
capture_id: CS02-VP360-OWNER-POPULATED
evidence_level: E3
repository: CounterBoard/Voxygen
commit_sha: <full-sha>
branch: <branch>
build_command: npm run build
build_result: pass
runtime: <Telegram WebView | browser | other>
device: <model>
os_version: <version>
telegram_version: <version-or-unknown>
viewport_css_px: 360x800
device_pixel_ratio: <value>
orientation: portrait
theme_id: vox
role_fixture: <non-sensitive label>
data_state: populated
captured_at: <ISO-8601 with offset>
image_path: <relative path>
notes: <limitations>
```

## 13. Stop conditions

Остановиться, если frontend направлен в production и следующий шаг может записать данные; API destination не подтверждён; требуется реальный аккаунт с неизвестными правами; capture требует изменения production config/source; состояние нельзя воспроизвести без реальных mutations; checkout/build не совпадает с зафиксированным commit.

## 14. Текущий статус

- E1: 21 предоставленный скриншот проиндексирован.
- E2: исходники, UI-контракты и CI-команды изучены.
- E3: свежие runtime captures не выполнены.
- E4: DOM/viewport measurements не выполнены.
- E5: Telegram WebView / TalkBack QA не выполнены.

Также: browser automation dependency не найдена; архитектура изолированного frontend + Worker + D1 stack задокументирована, но runtime не реализован; local Vite использует production API/map URLs; PR #285 не совпадает с CI pull_request branch filter.

До закрытия этих ограничений нельзя объявлять visual regression baseline завершённым. Этот runbook описывает процедуру, но не утверждает, что runtime capture уже состоялся.

## 13. Bootstrap and route side-effect prerequisite

Before any E3 capture, follow [FIXTURE_BOOTSTRAP_AND_SIDE_EFFECT_BOUNDARIES.md](./FIXTURE_BOOTSTRAP_AND_SIDE_EFFECT_BOUNDARIES.md). The events feed and treasury read route can mutate local D1, while screenshot and award media can reach Telegram APIs. A route is not safe merely because its HTTP method is GET. The capture runtime must use disposable local D1, frozen time, local media fixtures and a default-deny network policy.

## 14. Auth and scheduler prerequisite

The Worker uses signed Telegram init data and the production composition binds direct Telegram API helpers. The Wrangler configuration also contains a one-minute cron. Before browser capture, follow [AUTH_TELEGRAM_SCHEDULER_ISOLATION_CONTRACT.md](./AUTH_TELEGRAM_SCHEDULER_ISOLATION_CONTRACT.md): synthetic init data must use a local-only fake token, no client role override is allowed, Telegram egress must be blocked/stubbed, and scheduled execution must be disabled.

## 15. Local runtime implementation plan

The readiness gates are translated into an implementation sequence in [LOCAL_VISUAL_QA_RUNTIME_IMPLEMENTATION_PLAN.md](./LOCAL_VISUAL_QA_RUNTIME_IMPLEMENTATION_PLAN.md). It recommends evaluating Playwright first, while keeping browser capture separate from Telegram Android WebView/TalkBack manual QA. No runner has been installed and no runtime capture has been performed.

## 9. Browser runner boundary

The future automated capture runner must follow [QA-6 — Browser Automation & Visual Regression Runner Contract](./QA_06_BROWSER_AUTOMATION_AND_VISUAL_REGRESSION_CONTRACT.md). Do not use the current Vite dev server for stateful browser QA until QA-1—QA-5 isolation prerequisites are implemented and verified. QA-6 does not install Playwright or execute runtime captures.
