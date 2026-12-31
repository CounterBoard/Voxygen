# Shared Component Implementation Roadmap — Voxygen

**Версия:** 0.1  
**Дата:** 30 декабря 2026 года  
**Статус:** implementation planning / proposal; не разрешение на изменение приложения.  
**Связанные документы:** [Shared Component Visual Board](./SHARED_COMPONENT_VISUAL_BOARD.md), [Shared Component Visual Review](./SHARED_COMPONENT_VISUAL_REVIEW.md), [Cross-screen Visual Consistency Audit](./CROSS_SCREEN_VISUAL_CONSISTENCY_AUDIT.md), [Visual Upgrade Blueprint](./VISUAL_UPGRADE_BLUEPRINT.md).

> **Layout lock:** существующие структура экранов, порядок, позиции, размеры, сетки, режимы, контент, пользовательские сценарии и ролевые ограничения сохраняются. Этот roadmap не разрешает менять геометрию или поведение. Любое исключение сначала оформляется как отдельное решение и согласуется до реализации.

## 1. Цель и границы

Roadmap превращает Visual Board в проверяемую последовательность небольших implementation PR. Цель — повысить визуальную согласованность, семантическую ясность и доступность без массовой миграции и без изменения продуктового поведения.

В scope:
- визуальные рецепты уже существующих компонентов;
- локальные исправления семантики и доступных имён, если они не меняют сценарий;
- устранение визуальных противоречий между одинаковыми по смыслу компонентами;
- проверка тем, размеров, фокуса, disabled, busy, error и success состояний;
- screenshot regression и ручная проверка Telegram WebView.

Вне scope без отдельного решения:
- изменение layout, размеров, порядка и расположения;
- изменение навигации, структуры экранов, disclosure hierarchy или числа режимов;
- изменение props/API, обработчиков, запросов, состояния, permissions, ролей и бизнес-правил;
- массовая замена локальных компонентов общими;
- переписывание App.jsx или внедрение новой UI-библиотеки;
- изменение картографических жестов, wheel picker, фильтров, финансовых операций или данных.

## 2. Предварительные условия

### Gate 0 — PR dependency and baseline

1. PR #284 / Visual Canon is synchronized with current `main`, reports clean and its latest workflow run passed all four validation stages. It remains open and non-draft; the merge-to-main decision is still a separate review action.
2. PR #285 is stacked on `docs/voxygen-visual-canon`. Its head SHA, ahead/behind counts, changed-file list and mergeability are mutable GitHub metadata and are intentionally not duplicated here; re-fetch the PR and compare immediately before any branch operation. The documentation-only scope is checked as a separate live gate.
3. Both branch updates used normal two-parent merge commits. No rebase, force-push or base retargeting occurred.
4. The stacked PR #285 remains Draft. The repository workflow targets pushes and pull requests to `main`; it does not produce a workflow run for PR #285 while its base is the feature branch.
5. E3/E4 runtime screenshots/geometry and E5 manual Telegram WebView/TalkBack QA remain pending. The isolated local Worker/D1 runtime is not implemented.

**Gate:** branch dependency and documentation-only diff checks are current. Component implementation remains blocked until PR #284 review/merge decision, isolated QA runtime, approved E3/E4 baseline and E5 manual QA are complete. Do not start bulk component changes from this roadmap alone.

### Что уже выполнено в PR #284

PR #284 содержит ограниченный accessibility-срез: accessible names для ряда элементов и полей, увеличенные hit areas отдельных действий, navigation landmark/current-page semantics и соответствующие тесты. Эти изменения не нужно повторять в следующих PR. Перед каждой задачей сверять актуальный main и переносить только реально отсутствующие исправления.

## 3. Приоритеты

Приоритет отражает риск и последовательность, а не разрешение менять компонент.

| Priority | Семейство / задача | Причина | Ограничение |
|---|---|---|---|
| P0 | Baseline, dependency sync, visual regression harness | Без эталона нельзя доказать отсутствие сдвигов | Только фиксация и QA |
| P1 | Semantic/accessibility verification | Ошибки имени, фокуса и объявлений состояния затрагивают все экраны | Исправлять точечно; учитывать PR #284 |
| P1 | Button / IconButton | Высокая частота использования и заметность действий | Размеры, варианты и действия сохраняются |
| P1 | Field / TextAreaField / SelectField | Формы на нескольких экранах, важны состояния ошибок и фокуса | Не менять типы, порядок, высоту и spacing |
| P2 | SurfaceCard / SectionTitle | Общая визуальная иерархия | Не оборачивать всё в карточки |
| P2 | FixedToast / ScoreBadge | Семантические статусы и рейтинг видны на нескольких экранах | Не менять смысл, формат и тайминги |
| P2 | Segmented / ToggleField / Slider | Контролы выбора и настройки | Не менять диапазоны, значения, жесты и state model |
| P3 | AvatarHead / ProfileDisclosure | Зависимость от identity и сохранения раскрытого состояния | Сохранить оба режима профиля и mounted-state |
| P3 | MinecraftText | Пользовательское форматирование и контраст | Не перекрашивать и не очищать авторский текст |
| P3 | Screen-specific components | Особая геометрия и сценарии экранов | Только после общих компонентов; локальная спецификация обязательна |

## 4. Implementation stages

### Stage A — Evidence and regression baseline

**Deliverable:** набор эталонных снимков и таблица геометрии для каждого затрагиваемого компонента.

- Снять до-изменений состояния на 320, 360 и 390 CSS px, а также landscape.
- Зафиксировать роль/состояние: обычный пользователь, владелец/менеджер, инспектор/main inspector — только там, где компонент реально различается.
- Записать bounding boxes, computed dimensions, typography, colors, focus/disabled/busy/error.
- Для модалок проверить safe areas, keyboard resize и Android Back.
- Сохранить исходные screenshot и source commit в артефактах PR.

**Acceptance:** есть воспроизводимое сравнение до/после; геометрические изменения можно обнаружить. Не считать один desktop screenshot достаточным.

### Stage B — Semantic and accessibility verification

**Deliverable:** точечный список подтверждённых дефектов и исправлений.

Проверить:
- accessible name и role каждого интерактивного элемента;
- клавиатурный focus и видимый focus ring;
- отличие focus от selected;
- disabled и busy announcements;
- aria-expanded / aria-controls у disclosure;
- ошибки форм и aria-describedby;
- live announcements у toast;
- контраст текста, иконок и границ в поддерживаемых темах;
- TalkBack и Telegram Android WebView.

**Acceptance:** каждое исправление имеет воспроизводимый сценарий и тест; нет изменения бизнес-логики или геометрии. Source-text assertion не заменяет DOM, keyboard и TalkBack QA.

### Stage C — Action family: Button and IconButton

**Scope:** только визуальное согласование существующих variants и states.

- Сверить все call sites и локальные overrides до правок.
- Уточнить семантическое применение primary / neutral / success / danger / ghost.
- Сохранить размеры sm/md/lg и экранные исключения.
- Сохранить label, loading, disabled, event handler и ширину при смене состояния.
- Удалять legacy styling только если доказано отсутствие визуальной и функциональной разницы.

**Acceptance:** все существующие actions работают как прежде; размеры и позиции совпадают с baseline; каждый icon-only action имеет доступное имя; нет новых success/danger misuses.

### Stage D — Input family

**Scope:** Field, TextAreaField, SelectField.

- Сопоставить label, hint, error, disabled, focus и autofill states.
- Проверить согласованность border, surface, typography и error messaging.
- Проверить wrapper margin против parent gap, чтобы не создать двойные отступы.
- Сохранить textarea rows, maxLength, resize exceptions, select native behavior и текущие control types.
- Не заменять date wheel, chips или custom choices обычным select.

**Acceptance:** значения, ввод, validation, focus, keyboard, resize и submission не изменились; нет переполнения и геометрических сдвигов.

### Stage E — Container family

**Scope:** SurfaceCard and SectionTitle.

- Сверить base / raised / elevated по реальному уровню вложенности.
- Применять поверхность только к самостоятельным смысловым группам.
- Сохранить прозрачные, embedded и screen-specific варианты.
- Сохранить размеры заголовков, иконок, счётчиков и межсекционные интервалы.

**Acceptance:** визуальная иерархия стала яснее без роста количества рамок/карточек, изменения плотности или перемещения контента.

### Stage F — Status family

**Scope:** FixedToast and ScoreBadge.

- Для FixedToast проверить явную передачу типа там, где caller уже знает результат.
- Сохранить длительности, portal, live-region semantics и поведение повторных сообщений.
- Для ScoreBadge сохранить curator/mint и community/violet различие.
- Не смешивать community rating с gem currency; cyan остаётся валютным цветом.
- Проверить screen-reader announcement и контраст.

**Acceptance:** типы статусов объявляются корректно; рейтинги, числовой формат и тайминги не меняются.

### Stage G — Choice and settings controls

**Scope:** Segmented, ToggleField, Slider.

- Сохранить controlled state, option values, callbacks и persistence.
- Проверить focus, selected, checked, disabled и numeric value.
- Сохранить slider range/step/cooldown and variants.
- Сохранить toggle target и текущую row click behavior.
- Сохранить существующий segmented indicator и reduce-motion behavior.

**Acceptance:** state transitions и persistence совпадают с baseline; визуальные состояния различимы; geometry unchanged.

### Stage H — Identity and disclosure

**Scope:** AvatarHead and ProfileDisclosure.

- Сохранить fallback identity, image source, alt and per-screen avatar size.
- Сохранить primary/secondary disclosure variants, их размеры и вложенность.
- Сохранить aria-expanded / aria-controls и content mounted after first expansion.
- Сохранить обе пользовательские настройки режима accordion.
- Не менять порядок секций, число disclosure или режимы.

**Acceptance:** нет потери введённых данных при сворачивании; оба режима профиля идентичны по функциям и структуре; TalkBack корректно объявляет состояние.

### Stage I — Rich content and screen-specific components

**Scope:** MinecraftText and specialized screen components.

- Сохранить authored Minecraft and hex colors, formatting, whitespace and wrapping.
- Проверить контраст произвольных пользовательских цветов; документировать исключения вместо автоматической перекраски.
- Переходить к специализированным компонентам только после согласования экранной спецификации и call-site audit.
- Карта, рейтинги, галерея, жители, treasury, Visual catalog, Events wheel/cards остаются собственными паттернами.

**Acceptance:** authored content не теряется; экранные паттерны не унифицируются насильно; все сценарии и role visibility сохранены.

## 5. PR slicing

Не объединять несколько семейств в один большой PR. Рекомендуемая последовательность:

1. **PR A — visual regression baseline and QA notes** (test/docs only).
2. **PR B — semantic/accessibility corrections** (только подтверждённые дефекты, без повторения PR #284).
3. **PR C — Button and IconButton visual alignment**.
4. **PR D — Field family visual alignment**.
5. **PR E — SurfaceCard and SectionTitle**.
6. **PR F — FixedToast and ScoreBadge**.
7. **PR G — Segmented, ToggleField and Slider**.
8. **PR H — AvatarHead and ProfileDisclosure**.
9. **PR I — screen-specific visual refinements**, один экран/семейство за раз.

Каждый PR должен быть небольшим, иметь собственный baseline, affected-call-site inventory, screenshots, тесты и rollback-friendly diff. Номер и границы PR могут быть скорректированы после фактического source inventory.

## 6. Mandatory validation checklist

Для каждого implementation PR:

- [ ] Scope ограничен одним семейством или одной локальной задачей.
- [ ] До изменения перечислены все consumers и screen-specific exceptions.
- [ ] Props, public API, event handlers и state model не изменены без отдельного решения.
- [ ] Нет изменений API, DB, Worker, permissions, roles или business rules.
- [ ] Существующие размеры, координаты, порядок и расположение совпадают с baseline.
- [ ] Unit tests и соответствующие component tests проходят.
- [ ] Frontend build проходит.
- [ ] Проверены 320 / 360 / 390 CSS px и landscape.
- [ ] Проверены длинные русские строки, ошибки, disabled и busy states.
- [ ] Проверены keyboard focus и TalkBack.
- [ ] Проверены темы и контраст.
- [ ] Сравнены before/after screenshots и geometry overlay.
- [ ] В PR описаны известные ограничения и неисполненные ручные проверки.

## 7. Rollback and stop conditions

Остановить PR и вернуть изменение на review, если:
- переместился или изменился размер существующего элемента;
- изменился порядок или состав секций;
- исчез/появился режим, действие или доступность по роли;
- поменялись тексты, значения, тайминги, запросы, persistence или permissions;
- возникли переполнение, обрезка, потеря фокуса или ухудшение TalkBack;
- diff затрагивает несвязанные экраны или массово переписывает стили;
- визуальный выигрыш требует менять пользовательский сценарий.

Если дефект требует изменения геометрии или поведения, оформить отдельный decision record с причиной, affected screens, альтернативами и ожидаемым эффектом. Не включать такое изменение в компонентный PR молча.

## 8. Current readiness

- Visual Board: drafted; ready for review as reference.
- Component Visual Review: source audit documented and source hashes refreshed where current-main changes affected dependencies.
- Core Screens 01–05: screen audits/specifications documented in PR #285.
- PR #284: open, non-draft, synchronized with `main`, clean; current Validate Voxygen workflow passed.
- PR #285: open Draft, cleanly stacked on PR #284 with 0 commits behind; 36 documentation-only paths. No independent workflow run exists for the current PR #285 head. The repository-wide Actions artifact endpoint currently reports zero artifacts, so no retained `dist/` output is available. Gate 3 remains blocked pending a pinned-commit isolated build, generated-output scan and runtime egress evidence.
- Application implementation under this roadmap: **not started**.
- E3/E4 runtime baseline and E5 manual Telegram WebView/TalkBack QA: **pending**.

**Next design gate:** family-level primitive specifications, Core Screen 01–05 mapping and the exact source call-site inventory are documented. The primary-color contrast decision is now recorded in [THEME_COLOR_CONTRAST_AND_ACTION_RECIPE_DECISION.md](./THEME_COLOR_CONTRAST_AND_ACTION_RECIPE_DECISION.md): recommend separate solid-action and accent-foreground violet tokens, with candidate values and contrast calculations. This is a design proposal only; it does not authorize token or component changes. Next, validate the proposal against rendered component states and the Visual create/save recipe; close the remaining hit-target/hidden-state decisions before defining the first bounded implementation slice and its baseline evidence. Documentation work can continue without waiting for runtime QA; application-code migration remains blocked by QA gates and explicit approval.

**Code implementation gate:** before any shared-component migration in application code, complete the PR #284 review/merge decision, isolated QA-1—QA-6 implementation, E3/E4 baseline capture and E5 manual Telegram WebView/accessibility QA. No code migration is authorized by this roadmap itself.

## QA runtime dependency gate

The QA-7 runtime and evidence gates in [QA-7 — Implementation Roadmap & Execution Gates](./QA_07_IMPLEMENTATION_ROADMAP_AND_EXECUTION_GATES.md) block application-code changes and runtime visual validation, not design-system specification, component recipes, documentation, or design decisions. Continue defining the unified visual language and documenting component families now. Do not begin shared-component code migration until isolated QA-1—QA-6 implementation, E3/E4 baseline capture and E5 manual Telegram WebView/accessibility QA are complete and reviewed. This distinction does not change the existing layout/geometry lock or authorize code changes.
