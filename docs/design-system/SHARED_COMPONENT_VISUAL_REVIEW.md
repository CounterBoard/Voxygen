# Shared Component Visual Review — source contracts and screen exceptions

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** source audit; input to cross-screen visual QA and implementation planning.  
**Sources:** src/App.jsx, src/theme/theme-tokens.css, INTERFACE_RULES.md, VISUAL_CANON.md, THEME_ARCHITECTURE.md.

> **Layout lock:** this review does not authorize replacing legacy local controls, resizing controls, changing component APIs, moving content or altering behavior. It records current shared primitives, their verified contracts and screen-specific exceptions. Migration must be incremental and separately approved.

---

## 1. Migration reality

Voxygen has shared primitives in App.jsx, but migration is partial. Shared primitives coexist with:
- local inline-styled controls;
- feature-specific components with their own state and interaction behavior;
- theme-aware CSS classes and token recipes;
- screen-specific geometry that intentionally differs from generic defaults.

A local inline value is not automatically a defect. Before replacing it with a shared component, compare dimensions, semantics, keyboard/touch behavior, accessible names, loading/disabled states and every theme.

## 2. Shared primitive inventory

### 2.1 Button

**Verified source contract**
- Variants: primary, neutral, success, danger, ghost.
- Sizes: sm, md, lg.
- Semantic colors come from recipe tokens.
- Stable geometry and disabled opacity.
- Button supports fullWidth, type, disabled, onClick and caller style.
- Primary contrast comes from the primary contrast token.
- Press/loading transition uses shared motion/easing tokens.

**Visual review**
- The semantic variant must describe the operation, not the screen.
- Primary = create/save/continue; success = confirmed positive operation or an intentionally positive action; danger = destructive operation; neutral = secondary navigation/action; ghost = low-emphasis action.
- Do not use danger as decorative red or success/mint for generic create/save unless explicitly justified.
- Keep label and width stable during loading; avoid layout shift.
- Avoid screen-local hardcoded foreground/background pairs where a shared recipe already exists.

**Exceptions:** event reminder switch halves, treasury 120 px action, and existing compact controls have specific geometry; do not convert them mechanically.

### 2.2 IconButton

**Verified source contract**
- Variants: neutral, primary, success, danger, ghost.
- Explicit label and title; aria-label is applied.
- Default size comes from theme icon-button size.
- Glyph uses shared icon glyph size/stroke tokens.
- Disabled state preserves size and uses disabled semantics.

**Visual review**
- Icon-only actions must always have a meaningful label.
- Danger is reserved for destructive actions.
- Use screen-specific sizes where already documented; generic icon-button token does not override explicit 44 px close controls or documented compact exceptions.
- Focus ring and visible hit area need real device QA.

**Risk:** legacy helper iconBtn has no accessible label contract by itself. Use IconButton where safe, or ensure local buttons provide aria-label/title without changing layout.

### 2.3 SurfaceCard

**Verified source contract**
- Tones: base, raised, elevated.
- Default inner padding maps to standard surface padding token.
- Default radius maps to shared surface/card radius token.
- Surface border, foreground and shadow are theme recipes.
- Caller style can override values.

**Visual review**
- Base = independent content group.
- Raised = nested control/subgroup.
- Elevated = genuinely higher layer.
- Do not add a SurfaceCard around every existing div.
- Do not wrap an already surfaced child in another surface unless it represents a separate task or state.
- Preserve transparent embedded variants in profile inventory/treasury and other nested modules.

### 2.4 Field

**Verified source contract**
- Optional label, hint, error, id, containerStyle and style.
- Generated id via useId.
- Label uses htmlFor.
- Error sets aria-invalid and role=alert.
- Hint/error linked by aria-describedby.
- Standard control height and field recipe tokens.
- Wrapper default bottom margin is 12 px; local compact forms can override containerStyle.

**Visual review**
- Label remains visible and persistent; placeholder is not a label.
- Focus uses shared focus recipe; invalid focused field remains danger.
- Hint and error have a single owner and should not be duplicated.
- Field wrapper spacing must not be combined with a second parent gap that doubles the rhythm.
- Long values must not force horizontal overflow.

### 2.5 TextAreaField

Same labeling, id, hint/error and theme-field contract as Field, with textarea line-height and resize behavior.

**Visual review**
- Preserve local resize:none where the current form intentionally fixes the area.
- Preserve rows/maxLength and Minecraft text handling at the feature layer.
- Do not normalize every textarea height or outer margin.
- Use containerStyle only when the current form deliberately owns the following action gap.

### 2.6 SelectField

**Verified source contract**
- Label/id association and shared field surface/height/radius/padding.
- Caller controls options and native select behavior.

**Visual review**
- Keep native keyboard and platform selection behavior.
- Do not replace custom chip selectors, color dots or event wheel with SelectField merely to standardize appearance.

### 2.7 Segmented

**Verified source contract**
- Options array, controlled value, onChange.
- Active indicator position derived from selected option index.
- Buttons expose aria-pressed.
- Role group; caller supplies surrounding label/context.
- Indicator and option styling can be customized.

**Visual review**
- Use for true mutually exclusive choices, not unrelated actions.
- Selected state must remain distinct from focus.
- Preserve moving-indicator behavior and reduced-motion behavior where currently used.
- Event reminder minutes/hours switch is a separate flush two-option contract; do not replace it without explicit approval.

### 2.8 Slider

**Verified source contract**
- Native input type=range.
- Variants: gold, inspector, player.
- Accessible label passed through.
- Width fills available container; CSS owns thumb/track visuals.

**Visual review**
- Value must be visible where the screen currently shows it.
- Player/inspector semantics remain distinct.
- Focus, keyboard operation and touch thumb geometry require QA.
- Do not alter ranges, step values, cooldown or server behavior.

### 2.9 ToggleField

**Verified source contract**
- Label and optional description.
- Native button role=switch and aria-checked.
- Disabled state reduces opacity.
- Theme tokens own track/thumb geometry and colors.

**Visual review**
- Label and description remain separate from switch.
- State must be announced and not color-only.
- Disabled copy remains readable.
- Do not replace checkbox/radio semantics with switch where the existing control represents a different choice.

### 2.10 ScoreBadge

**Verified source contract**
- Type curator vs community determines semantic color and icon.
- Curator = success/mint/Star.
- Community = primary/violet/Astroid.
- Sizes: sm, recruitment, lg, default.
- Dimensions, padding, icon, gap and shadow come from score-badge tokens.
- Title text identifies inspector vs player rating.

**Visual review**
- Preserve curator/community distinction on Map & Territories and Territory Page.
- Never interpret purple community rating as currency.
- Do not add labels inside badge or change numeric formatting as a cosmetic decision.
- Check accessible name semantics; title exists, but visible number/icon should be announced meaningfully by screen readers.

### 2.11 FixedToast

**Verified source contract**
- Root portal inside .atlas-root (fallback body).
- Error duration 4300 ms; other states 2600 ms.
- Error uses role=alert / assertive live region.
- Warning/success/info-like states use role=status / polite.
- Type may be explicit; otherwise message wording determines error/warning/success.
- Revision allows repeated identical messages to restart toast lifetime.

**Visual review**
- Prefer explicit type when operation state is known.
- Do not change wording casually: inferred message patterns affect both color and ARIA priority.
- Do not show success when request merely starts.
- Avoid identical toast + inline message duplication unless each serves a different purpose.
- Keep toast portal independent of local overflow clipping and above modal overlays.

### 2.12 AvatarHead

**Verified source contract**
- Image alt is nickname.
- Fallback appears for absent nickname, absent URL or image error.
- Size and border radius are configurable.
- Image error resets when source changes.

**Visual review**
- Avatar is identity content; avoid decorative status rings unless an existing screen explicitly owns them.
- Keep alt meaningful; fallback should not announce duplicate decorative content.
- Preserve screen-specific avatar sizes.

### 2.13 ProfileDisclosure

**Verified source contract**
- Primary and secondary variants.
- Primary: 58 px min-height, 18 px / 800 title, 15 px horizontal inset, card radius and surface.
- Secondary: 44 px min-height, 13 px / 700 title, 12 px horizontal inset, raised surface/control radius.
- aria-expanded and aria-controls; native hidden when collapsed.
- Content remains mounted after first expansion so partial form state is preserved.

**Visual review**
- Primary = major profile group; secondary = subsection inside territory management.
- Keep existing order and nesting.
- Do not add a third level or new decorative icon.
- Events create disclosure is a separate component behavior; align style only, not implementation/state semantics.

### 2.14 MinecraftText

**Verified source contract**
- Supports Minecraft color codes, hex colors, bold, italic, underline, strike and obfuscation.
- Preserves whitespace and wraps anywhere.
- User-supplied colors override inherited text color where formatted.

**Visual review**
- Treat formatted content as user-owned content, not theme chrome.
- Don't strip or recolor valid formatting in the visual pass.
- Test contrast for arbitrary Minecraft colors on all themes; this is a content accessibility issue, not permission to rewrite user text.
- Preserve formatting behavior in territory names, descriptions, reviews, event descriptions and inventory names.

## 3. Shared token and recipe rules

- Semantic role first, component recipe second, theme token third, screen composition fourth, local exception last.
- Primary, success, warning, danger and neutral must not be substituted based on aesthetics.
- Warning and success tokens are semantically separate but currently share mint rendering in Vox. Text/icon distinguishes the state.
- Gem cyan remains protected currency content.
- Surface base/raised/elevated must preserve meaningful depth.
- Shared focus uses explicit focus tokens; selected state is not a substitute for focus.
- Shared motion/easing tokens and reduced-motion behavior are mandatory.
- Spacing values are limited to the approved scale for new/changed declarations; existing local geometry is preserved until an approved migration.

## 4. Screen mapping

| Screen | Shared primitives already used / relevant | Contracts to preserve |
|---|---|---|
| Map & Territories | Segmented, ScoreBadge, Button, IconButton, SurfaceCard, FixedToast | map gesture/zoom, marker hit areas, filter and list composition |
| Territory Page | ScoreBadge, SectionTitle, SurfaceCard, Field/TextAreaField, Button/IconButton, FixedToast, Lightbox | banner 150 px, screenshot gallery, rating/review permissions, residents/donation/award modals |
| Profile | AvatarHead, Field/TextAreaField, Button/IconButton, SurfaceCard, Slider, ToggleField, ProfileDisclosure, FixedToast, InventoryGrid | normal/accordion modes, role visibility, treasury geometry, admin tool order |
| Visual | Button/Field, SurfaceCard-like local cards, ScoreBadge not used for currency | two-column catalog, 140 px artwork region, gem cyan, admin overlays |
| Events | Field/TextAreaField, FixedToast, EventDateTimeFields, local buttons and surfaces | wheel geometry, disclosure, card expansion, reminder row, inline editor |

This table identifies relationships, not a requirement to replace every local component with a shared primitive.

## 5. Priority findings

| Finding | Priority | Action |
|---|---|---|
| Shared and local styles coexist | P1 | audit before each migration; no bulk replacement |
| Legacy icon helper lacks accessible-name guarantee | P1 | add accessible name at call site or migrate only if geometry unchanged |
| FixedToast message inference can affect ARIA priority | P1 | explicit type where state is known; preserve current wording semantics |
| ScoreBadge title may not be sufficient accessible name | P1 | verify actual screen reader output before any change |
| Focus vs selected states may visually overlap | P1 | separate focus ring from selection in all shared/feature controls |
| SurfaceCard overuse can flatten hierarchy | P2 | only surface independent semantic groups |
| Minecraft user colors can fail contrast | P1 | document QA; preserve user content rather than silently recolor |
| Generic defaults can override screen-specific dimensions | P1 | explicit geometry contract wins |

## 6. Shared component QA matrix

- [ ] Primary/neutral/success/danger/ghost in every supported theme.
- [ ] Standard and compact button sizes; loading/disabled stable geometry.
- [ ] IconButton accessible name, focus and disabled state.
- [ ] Surface base/raised/elevated depth and border contrast.
- [ ] Field label/hint/error/focus/disabled and generated IDs.
- [ ] TextAreaField wrapping, resize and wrapper spacing.
- [ ] Native Select keyboard operation.
- [ ] Segmented selected/focus/reduced-motion states.
- [ ] Slider keyboard, touch and value visibility.
- [ ] Toggle switch role/checked/disabled announcement.
- [ ] ScoreBadge curator/community meaning and screen reader announcement.
- [ ] FixedToast explicit type, live region, repeated identical message and overlay placement.
- [ ] Avatar fallback and alt.
- [ ] ProfileDisclosure expansion, focus, collapsed content state preservation.
- [ ] MinecraftText arbitrary formatting and contrast.
- [ ] 320 / 360 / 390 CSS px; landscape and short viewport.
- [ ] TalkBack in Telegram Android WebView.

## 7. Implementation gate

This review is not an approval to replace components or refactor App.jsx. After approval, choose one primitive family at a time, compare before/after geometry, preserve event handlers and role predicates, and validate every screen that consumes it. No code, CSS, token, API, database or role changes were made by this audit.
