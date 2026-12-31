# Component Family Specification — Containers

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** проектная спецификация для согласования; не разрешение на изменение application code.  
**Основание:** `src/App.jsx`, `src/theme/theme-tokens.css`, `VISUAL_CANON.md`, `INTERFACE_RULES.md`, `SHARED_COMPONENT_VISUAL_REVIEW.md`, `SHARED_COMPONENT_VISUAL_BOARD.md`.

> **Layout lock:** SurfaceCard и SectionTitle унифицируют оформление смысловых групп, но не дают разрешения оборачивать существующие блоки в новые карточки, менять вложенность, padding, размеры, порядок или расположение секций.

## 1. Состав семейства

| Primitive | Роль | Не является |
|---|---|---|
| `SurfaceCard` | Поверхность независимой смысловой группы или вложенной панели | обязательной обёрткой для каждого div / списка / строки |
| `SectionTitle` | Компактный заголовок смыслового раздела с иконкой и count | hero heading, badge, отдельной интерактивной кнопкой |

Оба компонента отвечают за визуальную группировку и сканируемость. Они не владеют бизнес-состоянием, правами или действиями содержимого.

## 2. SurfaceCard — существующий контракт

### 2.1 Тоны

| Tone | Текущая роль | Применение |
|---|---|---|
| `base` | Основная поверхность | самостоятельная группа содержимого |
| `raised` | Подчинённая поверхность | вложенный control / subgroup |
| `elevated` | Более высокий слой | действительно отдельный elevated layer, не обычная карточка |

### 2.2 Текущая геометрия

- Default padding — `--theme-recipe-surface-padding` (10 px).
- Default radius — `--theme-recipe-surface-radius` (16 px).
- Border, foreground and shadow — surface recipe tokens.
- Caller может передать padding, radius и style; screen-specific values сохраняются.

Эти значения не должны автоматически накладываться на уже существующие прозрачные или embedded regions. В Profile inventory/treasury и других nested modules прозрачные варианты могут быть частью текущей композиции.

### 2.3 Правила композиции

1. Surface появляется вокруг законченной смысловой группы, а не вокруг каждого визуального ряда.
2. Base, raised и elevated должны показывать реальную иерархию; нельзя назначать tone случайно.
3. Не вкладывать SurfaceCard в SurfaceCard, если вложенная область не представляет отдельную задачу или самостоятельное состояние.
4. Не дублировать border/shadow/glow на дочерних элементах без визуальной причины.
5. Сохранять текущую прозрачность, padding, radius и clipping там, где их задаёт экран.
6. Поверхность не должна перехватывать клики или менять semantics интерактивного содержимого.

## 3. SectionTitle — существующий контракт

**Текущая anatomy:** icon + title + count.

| Property | Existing value / token |
|---|---|
| Layout | inline row, vertically centered |
| Icon/title/count gap | `--theme-section-title-gap` (8 px) |
| Bottom gap | `--theme-section-title-bottom-gap` (8 px) |
| Title | `--theme-section-title-size`, `--theme-section-title-weight` |
| Count | `--theme-section-count-size` |
| Title color | primary text |
| Icon/count | muted text role |

**Visual recipe**
- Title is the primary reading anchor.
- Icon and count are supporting information.
- Count remains metadata and must not visually compete with the title.
- Keep the heading compact; do not turn every section into a large card header.
- Do not add pills, decorative backplates or extra icons by default.

The component currently renders a visual heading row. This specification does not silently add heading levels, IDs, live count announcements or interactive behavior. If a consumer needs semantic heading markup or a live update announcement, handle it as a separate accessibility/API decision.

## 4. Cross-screen mapping

| Screen | Container use | Preserve |
|---|---|---|
| Map & Territories | existing cards, panels and section headings | map/list composition, marker layers, filter hierarchy |
| Territory Page | banner-adjacent and content groups, rating/review areas | section order, gallery/resident/review composition, modal layout |
| Profile | identity, inventory, treasury, territory and admin groups | existing hierarchy, disclosure modes, transparent embedded panels |
| Visual | catalog and item surfaces | two-column grid, artwork area, account balance and filter positions |
| Events | event cards, create form and grouped details | feed order, wheel, disclosure, card expansion and inline editor |

This mapping identifies visual families; it does not prescribe additional wrappers.

## 5. Shared surface language

- Canvas remains distinct from base surface.
- Raised surface is visibly subordinate to base, not simply a second bright card.
- Elevated surface is reserved for actual elevation such as a modal or overlay layer.
- Borders remain quiet and are used to define boundaries, not decorate every nested element.
- Shadows express layer separation; do not stack shadow, glow, blur and bright border on one component.
- Foreground text uses semantic surface foreground roles.
- Theme overrides may tune recipe values but must preserve legible contrast and the relative surface hierarchy.

## 6. Spacing ownership

- SurfaceCard owns its internal padding only when using the shared default.
- Screen composition owns gaps between peer surfaces.
- SectionTitle owns its current title/count and bottom rhythm.
- Child components own their internal label/control/message spacing.
- Avoid combining card padding with child top margins that create doubled whitespace.
- Do not convert an existing transparent panel to a SurfaceCard simply to remove local CSS.

## 7. Anti-patterns

- Wrapping every div, row, list item or form field in SurfaceCard.
- Using elevated tone for every card.
- Nested cards with identical fill, border and shadow.
- Adding a new card where the existing screen uses a divider or transparent group.
- Enlarging SectionTitle into a hero heading.
- Turning counts into status badges without semantic justification.
- Using card surfaces to imply clickability where no action exists.
- Changing content order or section nesting during container migration.

## 8. Acceptance criteria for future implementation

- [ ] Every proposed SurfaceCard wrapper corresponds to an existing semantic group.
- [ ] No new wrapper, section, nesting level or divider is introduced without separate approval.
- [ ] Tone matches actual hierarchy: base / raised / elevated.
- [ ] Existing padding, radius, transparent variants and clipping are preserved.
- [ ] SectionTitle title/count hierarchy and compact rhythm remain stable.
- [ ] Screen order, element positions and neighboring geometry are unchanged.
- [ ] All themes, narrow viewports and long section titles are checked.
- [ ] Before/after screenshots and geometry overlay show no unintended movement.
- [ ] No click, focus, scroll or accessibility semantics are changed by the wrapper.

## 9. Implementation boundary

This document changes no application code, CSS, theme token, API, Worker, D1, role, permission, data or business behavior. It does not authorize mass card wrapping or screen restructuring. Future implementation must be scoped to exact consumers and validated against the layout lock.

**Следующее семейство:** Status — ScoreBadge and FixedToast.
