# Component Family Specification — Identity and Disclosure

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** проектная спецификация для согласования; не разрешение на изменение application code.  
**Основание:** `src/App.jsx`, `src/theme/theme-tokens.css`, `VISUAL_CANON.md`, `INTERFACE_RULES.md`, `SHARED_COMPONENT_VISUAL_REVIEW.md`, `SHARED_COMPONENT_VISUAL_BOARD.md`.

> **Layout lock:** identity and disclosure components keep existing sizes, order, nesting, state, role visibility and content. This family does not authorize new disclosure levels or profile restructuring.

## 1. Scope

| Primitive | Role |
|---|---|
| `AvatarHead` | Identity image with deterministic fallback |
| `ProfileDisclosure` | Expand/collapse container for existing profile groups and nested sections |

These components are visually related to identity and information hierarchy but have different semantics. Do not combine them into one generic card or disclosure component.

## 2. AvatarHead

### 2.1 Current contract

- Inputs: `nickname`, `skinUrl`, optional `size` and `borderRadius`.
- Default size: 46 px.
- Source changes reset image error state.
- Missing nickname, missing source or image error produces fallback.
- Loaded image uses nickname as alt text.
- Fallback uses semantic theme background/foreground tokens and user icon.

### 2.2 Visual recipe

- Identity image remains content-first and keeps its existing per-screen size.
- Border and radius are quiet and token-based.
- Fallback has a readable silhouette and stable geometry.
- Do not add decorative rings, status dots or rank frames unless the screen already assigns a semantic role.
- Preserve crop/source behavior and the image's existing content.

### 2.3 Accessibility and resilience

- Alt text identifies the person by the existing nickname snapshot; do not replace it with generic text when the nickname is available.
- Decorative fallback icon should not create a duplicate announcement.
- Failed image must not collapse or resize the surrounding row.
- Source changes must recover from a previous image error as the current component contract allows.
- Test long nicknames, missing image URLs, failed loads and all supported themes.

## 3. ProfileDisclosure

### 3.1 Existing variants

| Variant | Min-height | Title | Horizontal inset | Surface |
|---|---:|---|---:|---|
| `primary` | 58 px | 18 px / 800 | 15 px | base surface, card radius |
| `secondary` | 44 px | 13 px / 700 | 12 px | raised surface, control radius |

Primary disclosures represent major profile groups. Secondary disclosures represent existing subsections nested within territory management.

### 3.2 Anatomy and state

- Full-width disclosure button.
- One leading chevron; no additional decorative icon.
- Chevron rotates with shared motion/easing tokens.
- `aria-expanded` reflects current state.
- `aria-controls` points to the unique content ID.
- Collapsed content is hidden; expansion state is owned by the component.
- Existing content/state retention behavior must be preserved; do not introduce mount/unmount changes during visual migration.

### 3.3 Visual recipe

- Primary uses the existing larger title, base surface and card radius.
- Secondary uses compact title, raised surface and control radius.
- Border remains quiet and consistent with surface hierarchy.
- Chevron is a state indicator, not an additional action.
- Divider and content inset retain their current variant-specific values.
- Focus-visible is distinct from expanded state.
- Motion respects reduced-motion preference.

### 3.4 Hierarchy rules

- Keep the existing primary and secondary levels only.
- Preserve current order and nesting.
- Do not add a third disclosure level.
- Do not move content between disclosure groups.
- Do not merge independent sections into a new accordion.
- Events create disclosure is a separate component/state contract; align visual treatment only where documented, not implementation semantics.

The Profile's normal and accordion modes are existing product modes. This specification does not remove either mode, change its default, alter persistence or change which content is visible to each role.

## 4. Cross-screen mapping

| Screen | Identity / disclosure role | Preserve |
|---|---|---|
| Map & Territories | existing user identity and profile entry points | marker/list layout and navigation |
| Territory Page | resident identity/avatar | resident ordering, role labels and profile links |
| Profile | AvatarHead; primary and secondary disclosures | flat/accordion modes, group order, manager/resident visibility, admin tool order |
| Visual | no forced identity wrapper | catalog card and admin control composition |
| Events | event author identity where present; create disclosure is local | event card structure and create form state |

## 5. Anti-patterns

- Decorative avatar rings that imply an unsupported status.
- Generic alt text when a nickname is available.
- Changing avatar size to match another screen without preserving geometry.
- Adding a third disclosure level.
- Adding a second icon to ProfileDisclosure.
- Replacing Events disclosure with ProfileDisclosure just because both expand.
- Unmounting disclosure content and losing partially completed form state.
- Reordering profile sections or changing the normal/accordion mode.
- Using expanded styling as the only keyboard focus indicator.

## 6. Acceptance criteria

- [ ] Avatar dimensions, source and crop remain unchanged.
- [ ] Fallback is stable after missing/failed image and source replacement.
- [ ] Nickname remains the meaningful alt text.
- [ ] Primary/secondary disclosure variants retain their geometry and hierarchy.
- [ ] Expanded/collapsed state and aria-expanded/aria-controls remain correct.
- [ ] Content retention and local form state are preserved.
- [ ] Chevron, focus and selected/expanded states are distinguishable.
- [ ] Reduced motion is respected.
- [ ] Profile normal and accordion modes preserve all content and role visibility.
- [ ] Existing order, nesting and screen layout remain unchanged.
- [ ] Telegram WebView/TalkBack and keyboard behavior are verified before code migration.

## 7. Implementation boundary

This document changes no application code, CSS, theme token, state persistence, role, permission, API, Worker, D1 or production data. It does not authorize profile restructuring or disclosure API changes.

**Следующее семейство:** Rich Content — MinecraftText.
