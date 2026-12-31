# Component Family Specification — Inputs

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** проектная спецификация для согласования; не разрешение на изменение application code.  
**Основание:** `src/App.jsx`, `src/theme/theme-tokens.css`, `VISUAL_CANON.md`, `INTERFACE_RULES.md`, `SHARED_COMPONENT_VISUAL_REVIEW.md`, `SHARED_COMPONENT_VISUAL_BOARD.md`.

> **Layout lock:** унифицируются визуальная система и правила состояний. Существующие размеры, расположение, порядок, семантика native controls, keyboard behavior, значения, валидация и сценарии сохраняются. Локальные исключения не заменяются механически.

## 1. Состав семейства

| Primitive | Назначение | Базовая семантика |
|---|---|---|
| `Field` | Однострочный ввод | native `input` |
| `TextAreaField` | Многострочный ввод | native `textarea` |
| `SelectField` | Выбор одного значения из options | native `select` |
| `Slider` | Выбор числового значения в диапазоне | native `input[type=range]` |
| `ToggleField` | Независимое включение/выключение | button с `role=switch` и `aria-checked` |

Не объединять эти controls в один универсальный компонент с переключаемой внутренней разметкой. Их клавиатурное поведение, значение, accessibility semantics и контракты различаются.

## 2. Общий field recipe

### 2.1 Текущие базовые параметры

- Control min-height: `--theme-control-height` (44 px).
- Surface: `--theme-recipe-field-bg`.
- Text: `--theme-recipe-field-fg`.
- Border / focus border: соответствующие field recipe tokens.
- Radius: `--theme-recipe-field-radius`.
- Padding: `--theme-recipe-field-padding`.
- Control typography: `--theme-type-control-size` и `--theme-type-control-line-height`.
- Label typography: `--theme-type-label-size`; label color — muted text role.
- Label-to-control gap: `--theme-field-label-gap`.
- Hint/error gap: `--theme-field-message-gap`.
- Default wrapper bottom margin: `--theme-space-3` (12 px); локальный `containerStyle` может сохранять текущий ритм формы.

Все перечисленные значения — текущий shared contract, не новые размеры для каждого локального поля.

### 2.2 Общие правила

1. Видимая label предпочтительнее placeholder-only identification.
2. Label должна быть связана с control через `htmlFor` / `id`.
3. Hint и error должны иметь одного владельца и не дублироваться родительским контейнером.
4. Error заменяет hint в текущем контракте и связывается через `aria-describedby`; поле получает `aria-invalid`.
5. Ошибка должна быть понятна текстом, а не только красной рамкой.
6. Focus-visible должен быть видимым и отличаться от selected/checked state.
7. Длинные русские значения не должны вызывать горизонтальный overflow.
8. Не складывать wrapper margin и parent gap так, чтобы вертикальный ритм удваивался.
9. Существующие caller styles и screen-specific dimensions сохраняются до отдельного решения.

## 3. Field — однострочный ввод

**Текущий контракт:** native input, автоматически генерируемый id при отсутствии переданного, optional label/hint/error, `containerStyle` и `style`. Props input передаются нативному элементу.

**Visual recipe**
- Полная доступная ширина родительской области.
- Минимальная высота 44 px.
- Raised field surface, readable foreground, control radius.
- Label над control, компактная muted typography.
- Hint под control; error вместо hint с danger text.

**State matrix**

| State | Ожидаемое представление |
|---|---|
| Default | обычный field surface и border |
| Focus-visible | явный focus recipe, без изменения геометрии |
| Error | danger border + текст ошибки + `aria-invalid=true` |
| Disabled / read-only | сохранять native semantics и фактическую доступность; не подменять одно другим |
| Filled | значение читаемо, не маскируется placeholder |
| Long value | корректное clipping/wrapping согласно типу поля, без сдвига соседних элементов |

Не вводить новый floating label, placeholder-label или автоматический clear icon как часть визуальной унификации.

## 4. TextAreaField — многострочный ввод

**Текущий контракт:** native textarea с теми же label/id/hint/error associations, field surface и caller overrides. По умолчанию разрешён native vertical resize; отдельные формы могут явно задавать `resize:none` или собственную высоту.

**Visual recipe**
- Общая с Field поверхность, border, radius и label/message rhythm.
- Отдельный textarea line-height token.
- Сохранить rows, maxLength, resize policy и screen-specific height.
- Не нормализовать все textarea к одной высоте и не менять поведение редактирования.

**Критерии:** длинный текст остаётся читаемым, cursor/focus не теряется, error не перекрывает поле, resize не ломает существующую композицию.

## 5. SelectField — нативный выбор

**Текущий контракт:** native `select`, связанный label/id, shared field surface, geometry и typography. Options и value semantics принадлежат вызывающему экрану.

**Правила**
- Сохранять системное открытие, keyboard navigation и выбор платформенного native select.
- Не заменять SelectField custom chips, color dots, date/time wheel или специализированные selectors.
- Не добавлять собственную popup-menu реализацию в рамках визуальной унификации.
- Сохранять текущие option values, disabled options и controlled/uncontrolled behavior.

## 6. Slider — диапазон

**Текущий контракт:** native `input[type=range]`; варианты `gold`, `inspector`, `player`; accessible label передаётся через `aria-label`; ширина заполняет доступную область.

**Visual recipe**
- Track, fill и thumb используют существующие theme recipes и semantic variant.
- Видимое числовое значение остаётся там, где оно уже предусмотрено экраном.
- Focus и keyboard operation должны оставаться нативными и видимыми.
- Player / inspector / gold semantics не смешиваются ради цвета.

**Не менять:** min/max, step, value mapping, cooldown, request timing, persisted value или серверные правила. Не менять текущую ширину и геометрию hit target.

## 7. ToggleField — switch

**Текущий контракт:** controlled `checked` + `onChange`; native button с `role=switch`, `aria-checked`, `disabled`; label и optional description находятся рядом с переключателем.

**Visual recipe**
- Label — primary text; description — muted text.
- Track/thumb use independent toggle recipe tokens.
- Checked state различим формой и положением thumb, не только цветом.
- Disabled state остаётся читаемым и не реагирует на действие.
- Transition использует общие motion/easing tokens и уважает reduced-motion policy.

**Семантическая граница:** switch означает независимое включение/выключение. Не заменять им checkbox, radio, segmented choice или действие. Не менять существующий label, description, order или state owner.

## 8. Cross-screen consistency and exceptions

| Screen | Shared field family | Сохраняемые специализированные controls |
|---|---|---|
| Map & Territories | filters and numeric settings where already using shared controls | map zoom behavior, map gestures and map-specific overlays |
| Territory Page | review / description fields | rating sliders, review composition and modal-local layout |
| Profile | identity/settings forms, theme and preference controls | disclosure structure, role-specific settings and treasury flows |
| Visual | create/edit form controls | color picker, tag selector, artwork/sticker controls, catalog filters |
| Events | event title/description and standard settings fields | date/time wheel, location/map picker, reminder unit switch and event-specific disclosure |

A control is migrated only if its semantic contract and interaction match the shared primitive. Similar appearance alone is insufficient.

## 9. Spacing ownership

- Shared primitive owns label gap and message gap.
- Parent layout owns spacing between independent fields/groups.
- Wrapper default bottom margin remains part of current Field/TextAreaField/SelectField contract.
- Local compact forms may override `containerStyle` only when the current parent deliberately owns the following action gap.
- Never add a second margin to compensate for an unverified parent gap.
- Existing local geometry is preserved during migration; token cleanup is not permission to move content.

## 10. Accessibility and interaction acceptance

- [ ] Native input/textarea/select/range semantics are preserved.
- [ ] Label, hint and error relationships are exposed to assistive technology.
- [ ] Error state is programmatically exposed and announced.
- [ ] Keyboard focus is visible and follows existing order.
- [ ] Select keeps native keyboard and platform picker behavior.
- [ ] Slider supports native keyboard value adjustment and exposes a meaningful name/value.
- [ ] Switch exposes checked/disabled state and its visible label.
- [ ] Selected, focused, error and disabled states are visually distinct.
- [ ] All supported themes and contrast combinations are checked.
- [ ] 320 / 360 / 390 CSS px, landscape, long Russian strings and keyboard-open states are checked.
- [ ] Existing geometry and neighboring element positions remain unchanged.
- [ ] Before/after screenshots and geometry overlay show no unintended movement.

## 11. Implementation boundary

This document does not modify app code, CSS, theme tokens, API, Worker, D1, permissions, roles, data or business behavior. It does not authorize replacing custom controls with generic fields. Future implementation must be limited to a named consumer set, retain every native and feature-specific contract, and satisfy the QA gates in [QA-7](./QA_07_IMPLEMENTATION_ROADMAP_AND_EXECUTION_GATES.md).

**Следующее семейство:** Containers — SurfaceCard and SectionTitle.
