# Component Family Specification — Choice

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** проектная спецификация для согласования; не разрешение на изменение application code.  
**Основание:** `src/App.jsx`, `src/theme/theme-tokens.css`, `VISUAL_CANON.md`, `INTERFACE_RULES.md`, `SHARED_COMPONENT_VISUAL_REVIEW.md`, `SHARED_COMPONENT_VISUAL_BOARD.md`.

> **Layout lock:** Choice family стандартизирует только настоящий mutually-exclusive выбор. Существующие варианты, labels, values, порядок, размеры, индикатор, keyboard behavior и state ownership сохраняются.

## 1. Состав и границы

В shared family входит `Segmented` — компактная группа равноправных взаимоисключающих значений с одним выбранным option.

Это не универсальная замена:
- tabs, если они управляют навигацией между разными областями;
- независимых actions;
- switches, checkbox или radio groups;
- date/time wheel;
- chips, color dots, tag selectors и custom filters;
- двухсоставного event reminder minutes/hours control.

## 2. Существующий контракт Segmented

- Caller supplies `options`, controlled `value` and `onChange`.
- Active index is derived from the selected option.
- Container exposes `role=group`.
- Each option is a native button with `aria-pressed`.
- Indicator is decorative (`aria-hidden`) and moves according to selected index.
- Caller may provide styles for the group, option and indicator.
- Component does not own business meaning or persist selected value.

## 3. Visual recipe

### 3.1 Track and indicator

- Track uses existing segmented surface treatment and rounded geometry.
- Active indicator uses primary recipe with paired contrast foreground.
- Inactive options remain quiet, readable and visibly actionable.
- Indicator movement communicates selection; it must not obscure focus.
- Keep existing track size, option padding, radius and overall placement per consumer.

### 3.2 Typography and icons

- Option labels use the existing control typography.
- Icons support recognition but do not replace meaningful labels.
- Long Russian labels must remain readable and must not clip or force horizontal overflow.
- Do not add badges, counts or decorative icon backgrounds unless already part of the screen contract.

### 3.3 Motion

- Existing indicator movement uses shared motion/easing tokens.
- Reduced-motion preference must suppress or reduce transition.
- Selection remains understandable when animation is disabled or not rendered.
- Do not add spring, bounce or overshoot motion as a decorative effect.

## 4. State matrix

| State | Expected behavior |
|---|---|
| Idle option | Quiet foreground, no active indicator behind it |
| Selected option | Primary indicator and contrast foreground; `aria-pressed=true` |
| Unselected option | Inactive recipe; `aria-pressed=false` |
| Keyboard focus | Separate visible focus indicator, not confused with selected state |
| Pressed | Existing press feedback without track resize |
| Disabled / unavailable | Preserve caller-provided semantics and actual disabled behavior; do not infer availability from styling |
| Value transition | Active indicator follows controlled value; no duplicate local state |

Current Segmented buttons do not expose a dedicated disabled prop at the shared component level. This spec does not add one. Any consumer-specific disabled behavior remains as implemented until a separately reviewed API decision.

## 5. Cross-screen use and exceptions

| Existing pattern | Rule |
|---|---|
| Map / Territories modes | Preserve the three existing modes and their navigation/selection contract |
| Territory rating source selector | Preserve curator/community semantics and values |
| Profile settings choices | Use Segmented only where one value among peers is selected |
| Visual catalog filters | Preserve custom tag/color selector semantics; do not convert automatically |
| Events reminder unit | Keep the dedicated flush two-option control; align visual treatment only if separately specified |

Two controls can look similar but have different semantics. Visual similarity alone does not justify replacing a specialized control.

## 6. Anti-patterns

- Using Segmented for unrelated actions.
- Replacing tabs or navigation without reviewing route/state semantics.
- Replacing wheel, chips or custom filters to force a shared appearance.
- Making focus and selected state indistinguishable.
- Relying on indicator color without `aria-pressed`.
- Changing option order or labels for visual balance.
- Changing indicator width/height or track geometry without a screen-specific decision.
- Adding motion that ignores reduced-motion preference.

## 7. Acceptance criteria

- [ ] Options represent mutually exclusive values.
- [ ] Existing option values, labels and order remain unchanged.
- [ ] Controlled value and onChange contract remain unchanged.
- [ ] `role=group` and `aria-pressed` semantics are preserved.
- [ ] Selected, unselected, focus and pressed states are distinct.
- [ ] Indicator movement respects reduced motion.
- [ ] Existing screen-specific dimensions and placement are preserved.
- [ ] Long Russian labels and narrow viewports are checked.
- [ ] All supported themes and contrast are checked.
- [ ] No specialized control is migrated solely for visual similarity.

## 8. Implementation boundary

This document changes no application code, CSS, theme token, route, state model, API, Worker, D1, role, permission or business behavior. Any migration must list exact consumers and prove that the control is semantically a mutually exclusive choice.

**Следующее семейство:** Identity and Disclosure — AvatarHead and ProfileDisclosure.
