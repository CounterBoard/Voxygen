# Component Family Specification — Status

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** проектная спецификация для согласования; не разрешение на изменение application code.  
**Основание:** `src/App.jsx`, `src/theme/theme-tokens.css`, `VISUAL_CANON.md`, `INTERFACE_RULES.md`, `SHARED_COMPONENT_VISUAL_REVIEW.md`, `SHARED_COMPONENT_VISUAL_BOARD.md`.

> **Layout lock:** статусные компоненты унифицируют представление результата и рейтинговой идентичности. Они не меняют расчёты, значения, тексты, роли, порядок содержимого, тайминги операций или бизнес-правила.

## 1. Состав семейства

| Primitive | Назначение | Не заменяет |
|---|---|---|
| `ScoreBadge` | Компактно показывает рейтинг и его источник | валюту, общий status badge или действие |
| `FixedToast` | Краткая обратная связь о результате операции | inline validation, persistent warning, confirmation dialog или журнал событий |

Статус — это информация о состоянии/результате, а не кнопка. Цвет и форма должны помогать распознать смысл, но не подменять текстовое значение.

## 2. ScoreBadge — рейтинг и его источник

### 2.1 Существующий контракт

- Type: `curator` или `community`.
- Curator: success/mint semantic recipe, Star identity.
- Community: primary/violet semantic recipe, Astroid identity.
- Sizes: `sm`, `recruitment`, `lg`, default.
- Dimensions, padding, icon, gap and shadow come from score-badge tokens.
- Existing title identifies inspector vs player rating.

### 2.2 Семантика

| Type | Meaning | Visual identity |
|---|---|---|
| `curator` | Инспекторская / curator оценка | mint / success family |
| `community` | Игроковая / community оценка | violet / primary family |

**Фиолетовый community badge — рейтинг игроков, не самоцветы.** Самоцветы имеют отдельный защищённый cyan color role. Нельзя использовать один визуальный код для rating и currency.

### 2.3 Visual recipe

- Number remains the main content and keeps its current formatting.
- Icon and title communicate rating source.
- Badge radius, dimensions, padding and typography are token-driven.
- Do not add a text label inside the badge if it changes its established geometry.
- Do not use score badge to represent pending/error/success states unrelated to ratings.

### 2.4 Accessibility

- Accessible name should convey rating source and numeric value, not just color/icon.
- Meaningful title remains available.
- Icon is not the only signal differentiating curator and community.
- Verify contrast in all themes and at compact/recruitment sizes.

No score calculation, rounding, permissions, source attribution or rating display position is changed by this specification.

## 3. FixedToast — transient feedback

### 3.1 Existing contract

- Portal root is mounted inside `.atlas-root` with body fallback.
- Error duration: 4300 ms.
- Other states: 2600 ms.
- Error uses `role=alert` / assertive live region.
- Warning/success/info-like states use `role=status` / polite live region.
- Explicit type is supported; if absent, existing message matching resolves a type.
- Revision allows repeated identical messages to restart toast lifetime.

### 3.2 Type semantics

| Type | Meaning | Treatment |
|---|---|---|
| `success` | Operation completed | success semantic recipe |
| `error` | Operation failed / cannot proceed | danger recipe and assertive announcement |
| `warning` | Caution, pending, partial or follow-up needed | warning semantic role + explicit text/icon |
| `info` | Neutral information, where supported by caller | quiet informational treatment |

Warning tokens currently alias mint/success in the Vox theme. This does not make warning a success state. Keep explicit warning wording and icon; do not infer success from mint color alone.

### 3.3 Placement and visual treatment

- Toast stays above ordinary page content and outside local overflow clipping.
- Overlay layering must keep it visible above modal content where the existing portal contract requires.
- Semantic plate is compact and readable; avoid blur/backdrop filtering that reduces page sharpness.
- Text must remain the primary carrier of meaning.
- Repeated identical messages restart the existing lifetime; do not change timer behavior as a visual-only tweak.

### 3.4 Toast vs inline feedback

Use inline error for a field-specific correction that must remain visible beside the field. Use toast for transient operation feedback. Avoid duplicate toast + inline text unless each communicates a distinct part of the state.

Do not show success when a request merely starts. A toast reports a confirmed outcome, not an optimistic intention. Do not remove persistent error details just because a toast was shown.

## 4. Cross-screen mapping

| Screen | ScoreBadge | FixedToast |
|---|---|---|
| Map & Territories | curator/community ratings | operation feedback |
| Territory Page | both rating sources | review, rating, donation and resident-action feedback |
| Profile | only where rating identity is present | settings and management feedback |
| Visual | not a currency indicator | purchase and catalogue operation feedback |
| Events | no substitution for event status | create/edit/participation feedback |

Exact call sites and role visibility remain owned by each screen contract.

## 5. Anti-patterns

- Treating community violet rating as gem currency.
- Changing numeric formatting or adding labels that resize existing badges.
- Using ScoreBadge for generic success, error or pending state.
- Showing warning as success because current theme warning hue aliases mint.
- Using toast as the only way to expose persistent form validation.
- Duplicating the same message in toast and inline feedback without distinct purpose.
- Announcing a request start as successful completion.
- Changing toast durations, live-region priority or portal placement in a visual-only PR.

## 6. Acceptance criteria

- [ ] Rating source and value are understandable without relying on color alone.
- [ ] Curator/community identity and numeric formatting are preserved.
- [ ] Currency remains visually distinct from ratings.
- [ ] Toast type reflects the actual operation outcome.
- [ ] Error vs non-error announcement priority is preserved.
- [ ] Warning wording/icon remains explicit even when warning hue aliases mint.
- [ ] Toast placement, duration, repeat-message behavior and layering are unchanged.
- [ ] Inline and transient feedback are not redundantly duplicated.
- [ ] All themes, narrow viewports, contrast and reduced-motion behavior are checked.
- [ ] No layout, business logic, API, data, permission or state ownership changes.

## 7. Implementation boundary

This document changes no application code, CSS, theme token, API, Worker, D1, role, permission, rating calculation, currency semantics or production data. Any implementation must preserve the exact status semantics and be scoped to a specific set of consumers.

**Следующее семейство:** Choice — Segmented.
