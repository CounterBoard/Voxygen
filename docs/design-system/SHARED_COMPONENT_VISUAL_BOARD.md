# Shared Component Visual Board — Voxygen

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** component visual board / proposal for review; not an implementation approval.  
**Source of truth:** `src/App.jsx`, `src/theme/theme-tokens.css`, `INTERFACE_RULES.md`, `THEME_TOKEN_REFERENCE.md`, `SHARED_COMPONENT_VISUAL_REVIEW.md`.

**Family-level specifications:** [Actions — Button and IconButton](./COMPONENT_FAMILY_ACTIONS_SPEC.md) and [Inputs — Field, TextAreaField, SelectField, Slider and ToggleField](./COMPONENT_FAMILY_INPUTS_SPEC.md) define the first detailed family contracts. Further families will be documented against this board before any code migration. [Containers — SurfaceCard and SectionTitle](./COMPONENT_FAMILY_CONTAINERS_SPEC.md) now defines the third family contract. [Status — ScoreBadge and FixedToast](./COMPONENT_FAMILY_STATUS_SPEC.md) defines the fourth family contract. [Choice — Segmented](./COMPONENT_FAMILY_CHOICE_SPEC.md) defines the fifth family contract. [Identity and Disclosure — AvatarHead and ProfileDisclosure](./COMPONENT_FAMILY_IDENTITY_DISCLOSURE_SPEC.md) defines the sixth family contract. [Rich Content — MinecraftText](./COMPONENT_FAMILY_RICH_CONTENT_SPEC.md) defines the seventh family contract.
**Source mapping:** [UNIFIED_COMPONENT_SCREEN_MAPPING.md](./UNIFIED_COMPONENT_SCREEN_MAPPING.md) and [UNIFIED_COMPONENT_CALLSITE_INVENTORY.md](./UNIFIED_COMPONENT_CALLSITE_INVENTORY.md) distinguish current shared-component consumers from screen-local controls.

> **Жёсткое ограничение:** доска задаёт визуальную систему общих компонентов, но не разрешает менять геометрию, размещение, порядок, поведение, API или доступность текущих экранов. Все размеры ниже — существующие контракты, а не новые пожелания. Любое изменение размера требует отдельного решения.

---

## 1. Board overview

The board is organized by semantic purpose rather than by screen:

1. Actions — Button and IconButton.
2. Containers — SurfaceCard and SectionTitle.
3. Inputs — Field, TextAreaField, SelectField, Slider, ToggleField.
4. Choice — Segmented.
5. Status — ScoreBadge and FixedToast.
6. Identity — AvatarHead.
7. Disclosure — ProfileDisclosure.
8. Rich content — MinecraftText.

A shared component should be visually recognizable across screens, while its geometry and interaction remain compatible with the feature using it.

## 2. Global visual rules

### 2.1 Color roles

| Role | Vox color / token family | Meaning |
|---|---|---|
| Primary | `#8B5CF6`, action-primary | main action, selected state, active navigation |
| Success | `#41FFA7`, status-success | positive outcome, success confirmation, curator/inspector score |
| Warning | warning token family, currently aliases success/mint | caution or pending; always pair with explicit text/icon |
| Danger | `#FF5D73`, status-danger | error, delete, remove, destructive action |
| Gem | `#38BDF8`, protected `--content-color-gem` | currency only |
| Neutral | theme text/surface/border tokens | hierarchy, supporting text, neutral controls |

Do not use the semantic color as a decorative accent. Color must describe meaning. Do not treat the current mint warning alias as a reason to show warning as success; message and icon remain mandatory.

### 2.2 Typography

- Display / major section heading: Manrope.
- Body / control / form: Inter.
- Technical coordinates: IBM Plex Mono only where current UI already uses it.
- Primary text: `#F7F8FC`; secondary: `#B5BBCB`; muted: `#7F879A`; subtle: `#636B7E` (contrast check required).
- MinecraftText keeps user-authored formatting and colors.

### 2.3 Geometry baseline

| Contract | Existing value |
|---|---:|
| Standard control | 44 px |
| Compact control | 36 px |
| Button sm / md / lg | 36 / 44 / 52 px minimum |
| Shared IconButton token | 40 × 40 px |
| Standard SurfaceCard padding | 10 px |
| Standard card radius | 16 px |
| Control radius | 12 px |
| Content max width | 448 px |
| Standard page inset | 15 px |
| Independent section gap | 8 px |
| Shared spacing scale | 4, 6, 8, 10, 12, 15, 18, 20, 24, 32 px |

Screen-specific geometry supersedes generic defaults when already documented. Example: territory close button 44×44, resident action 34×34, event thumbnail 64×64, territory banner 150 px, wheel row 36 px. Do not normalize these values.

### 2.4 Surface depth

- Canvas: `#0A0B10`.
- Surface: `#12151D`.
- Surface raised: `#171B24`.
- Surface elevated: `#1D2230`.
- Overlay is reserved for actual overlays.
- Border and shadow are quiet; avoid applying a glow, blur, heavy shadow and bright border to every component simultaneously.

## 3. Action family

### 3.1 Button — text action

<badge color="success">Existing shared primitive</badge>

| Property | Existing contract |
|---|---|
| Variants | primary, neutral, success, danger, ghost |
| Sizes | sm 36 px, md 44 px, lg 52 px min-height |
| Horizontal padding | 12 / 15 / 20 px token values |
| Radius | 12 px control radius |
| Typography | Inter; 12 / 13 / 15 px by size |
| Icon-label gap | 8 px |
| Disabled | native disabled, opacity 0.52 |
| Loading | caller-owned label/state; preserve width and geometry |

**Visual recipe**
- Primary: violet surface, paired contrast foreground, primary border.
- Neutral: raised neutral surface, readable primary/secondary text.
- Success: mint recipe only for positive/completion semantics.
- Danger: red soft/contrast recipe for destructive semantics.
- Ghost: transparent/quiet treatment for low-emphasis action.

**Use:** publish, save, confirm, continue, ordinary secondary actions.

**Avoid:** using success for every button because mint is part of the brand; using danger for ordinary donation/navigation; adding a second border/glow at call sites.

### 3.2 IconButton — icon-only action

| Property | Existing contract |
|---|---|
| Default size | 40 × 40 px via theme token |
| Radius | 12 px |
| Variants | neutral, primary, success, danger, ghost |
| Glyph | 18 px, stroke 2 |
| Accessible name | required label → aria-label; title defaults to label |
| Disabled | native disabled, opacity 0.5 |

**Visual recipe**
- Same semantic variant mapping as Button.
- Glyph is centered and decorative to assistive technology; the button label supplies meaning.
- Keep the hit area stable even if the glyph is visually small.
- Screen-specific overrides remain authoritative; never downsize an existing 44 px close or submit action to the generic 40 px token.

**Use:** close, back, edit, delete, open, retry where the action is truly icon-only.

**Avoid:** unlabeled raw icon buttons and legacy `iconBtn` helper without explicit aria-label/title at the call site.

## 4. Container family

### 4.1 SurfaceCard

| Property | Existing contract |
|---|---|
| Tones | base, raised, elevated |
| Default padding | 10 px |
| Default radius | 16 px |
| Border | theme surface border |
| Shadow | theme surface shadow |
| Foreground | theme surface foreground |

**Visual recipe**
- Base: one independent content group.
- Raised: nested field/control group or clearly subordinate panel.
- Elevated: overlay-level surface, not a routine card.
- Use one surface per meaningful group; don't card-wrap every div.
- Preserve transparent and embedded variants where the current screen uses them.

### 4.2 SectionTitle

| Property | Existing contract |
|---|---|
| Layout | icon + title + count |
| Gap | 8 px |
| Bottom gap | 8 px |
| Title | 13 px / 600 |
| Count | 12 px technical metadata |
| Color | muted icon/count; primary title |

**Visual recipe:** compact editorial section marker, not a large hero heading. Keep icon and count quiet. Do not add pills or decorative backgrounds around every title.

## 5. Input family

### 5.1 Field

| Property | Existing contract |
|---|---|
| Height | min-height 44 px |
| Label | 12 px / 600, muted |
| Label gap | 4 px |
| Control text | 13 px |
| Padding | token-driven field padding |
| Radius | token-driven field radius |
| Outer margin | default 12 px |
| Error | danger border/text, aria-invalid, role=alert |
| Hint | muted, linked via aria-describedby |

**Visual recipe:** label always visible; input surface raised/field recipe; focus ring clearly visible and separate from selected state; error message appears directly under the field. Only one owner for vertical spacing (wrapper margin, parent gap or explicit spacer).

### 5.2 TextAreaField

Same label/error/hint and surface recipe as Field, with textarea line-height 1.5 and current vertical resize behavior.

**Preserve:** local resize:none where explicitly configured; existing rows, maxLength, rich-text formatting and wrapper spacing exceptions. Do not force every textarea to one height.

### 5.3 SelectField

Same label and 44 px field surface. Native select behavior is retained for keyboard and platform accessibility.

**Do not replace:** chips, color dots, date wheel, or custom mutually exclusive controls merely for visual consistency.

### 5.4 Slider

| Property | Existing contract |
|---|---|
| Input | native range |
| Variants | gold, inspector, player |
| Track | 4 px |
| Thumb | 18 px |
| Width | 100% of container |
| Accessible name | label or aria-label |

**Visual recipe:** thin neutral track; semantic active track; clear thumb and focus. Keep visible numeric value where the screen currently shows it. Player and inspector remain semantically distinct. Do not change ranges, step, cooldown or persistence.

### 5.5 ToggleField

| Property | Existing contract |
|---|---|
| Track | 48 × 28 px |
| Thumb | 20 × 20 px |
| Inset | 3 px |
| Row padding | 11 px vertical |
| Label | 13.5 px / 650 |
| Description | 11.5 px, 4 px below label |
| Semantics | button role=switch, aria-checked, aria-labelledby |

**Visual recipe:** label/description on left, switch on right; checked track uses semantic toggle recipe. Disabled state stays legible. Switch is a separate 48×28 target; don't assume the entire row is clickable. Do not replace checkbox/radio where choice semantics differ.

## 6. Choice family

### 6.1 Segmented

**Existing contract:** moving selected indicator, options array, controlled value, onChange, role=group and aria-pressed per option.

**Visual recipe**
- Selected option: primary-violet surface/indicator.
- Unselected: neutral raised background and readable text.
- Focus ring remains separate from selected indicator.
- Keep indicator animation and reduce motion through shared motion tokens.

**Use:** mutually exclusive choices (e.g. filter mode, accordion presentation where applicable).

**Do not use:** unrelated action groups, wheel picker, or event reminder two-column unit control without explicit approval.

## 7. Status and identity family

### 7.1 ScoreBadge

| Type | Meaning | Visual role |
|---|---|---|
| curator | inspector / curator rating | mint success family + Star |
| community | player / community rating | violet primary family + Astroid |

Existing size presets: sm, default, recruitment, lg. Large is 48 px high with 20 px value/icon and 11×17 px padding.

**Critical:** community purple rating is not gem currency. Gem cyan is reserved for currency. Preserve title meaning and existing numeric format.

### 7.2 FixedToast

**Existing contract**
- Error: 4300 ms, role=alert, aria-live=assertive.
- Other states: 2600 ms, role=status, aria-live=polite.
- If type is omitted, current implementation infers type from message wording.
- Portal targets .atlas-root or body.
- Repeated identical messages can restart through revision.

**Visual recipe**
- Compact pill, theme surface/semantic border and quiet shadow.
- Explicit type preferred when caller knows the state.
- Error uses danger; success uses success; warning must remain explicit in text/icon because warning tokens currently alias mint.
- Avoid duplicate toast and inline alert unless both have distinct roles.
- Do not claim success at request start.

### 7.3 AvatarHead

Existing default 46 px. Image alt is nickname; fallback for missing nickname/source or load error.

**Visual recipe:** content-first identity object, neutral frame and existing radius. No decorative rings unless the screen already assigns a semantic role. Preserve per-screen size.

## 8. Disclosure family

### 8.1 ProfileDisclosure

| Variant | Min-height | Title | Horizontal padding | Role |
|---|---:|---:|---:|---|
| primary | 58 px | 18 px / 800 | 15 px | major profile group |
| secondary | 44 px | 13 px / 700 | 12 px | nested subsection |

**Existing behavior:** aria-expanded/aria-controls, hidden content when collapsed, content remains mounted after first expansion to preserve partial form state.

**Visual recipe**
- Primary: base surface, card radius, clear chevron and divider.
- Secondary: raised surface, control radius, smaller type.
- Chevron rotates with shared motion token.
- No new third level, no moving or reordering groups.

Events create disclosure remains its own component and state contract; align the appearance, not its implementation.

## 9. Rich-content family

### 9.1 MinecraftText

Preserves Minecraft color codes, hex colors, bold, italic, underline, strike and obfuscation; whitespace and wrapping are retained.

**Visual recipe:** don't restyle user-formatted text as interface chrome. Preserve authored colors and formatting. Test contrast for arbitrary user colors and document failures; do not silently recolor or strip content.

## 10. Cross-screen component map

| Screen | Shared primitives / visual families | Geometry and behavior that must remain |
|---|---|---|
| Map & Territories | Button, IconButton, Segmented, ScoreBadge, SurfaceCard, FixedToast | square map, markers, gestures, zoom, filter and list composition |
| Territory Page | ScoreBadge, SectionTitle, SurfaceCard, Field/TextAreaField, Button/IconButton, FixedToast | banner, gallery, residents/donation/award modal, ratings/reviews/replies |
| Profile | AvatarHead, Field/TextAreaField, Button/IconButton, SurfaceCard, Slider, ToggleField, ProfileDisclosure | panel order, normal and accordion modes, treasury, role visibility |
| Visual | Button/Field and catalog surfaces | balance, filters, two-column item grid, artwork preview, gem cyan |
| Events | Field/TextAreaField, FixedToast, event-specific wheel/disclosure/cards | four-column wheel, card order, reminder row, inline editor, role/time rules |

## 11. Anti-patterns to reject

- Replacing all screen-local controls in one mass migration.
- Making every surface a card with bright border and glow.
- Using mint for all primary actions or cyan for arbitrary emphasis.
- Making selected and keyboard focus visually identical.
- Reducing a 44 px screen-specific target to the generic 40 px icon button.
- Changing button width/height when loading text appears.
- Replacing wheel/chips with native select or generic segmented controls.
- Making every disclosure use one component regardless of state semantics.
- Recoloring Minecraft content or user-uploaded images to match the brand.
- Changing field wrapper margins without checking parent gap (double spacing).
- Treating source-text tests as proof of focus, touch, or TalkBack behavior.

## 12. Review matrix and acceptance criteria

For each shared primitive, capture current state and proposed visual state side by side. The board is accepted only when:
- [ ] semantic meaning and color variant match;
- [ ] current dimensions and placement are unchanged;
- [ ] typography and text hierarchy are consistent;
- [ ] focus, selected, disabled, error and busy states are distinct;
- [ ] accessible names and state announcements are verified;
- [ ] all supported themes are checked;
- [ ] 320 / 360 / 390 CSS px and landscape are checked;
- [ ] long Russian labels and Minecraft-formatted strings are tested;
- [ ] reduced motion is respected;
- [ ] Telegram Android WebView + TalkBack are tested;
- [ ] before/after geometry overlay shows no unintended movement or resizing.

## 13. Implementation sequence

1. Review and approve this board as a visual reference.
2. Choose one component family per implementation PR.
3. Map all consumers and local exceptions before touching code.
4. Preserve component props, event handlers, permissions and data flow.
5. Run relevant unit tests and build checks.
6. Capture before/after screenshots for every affected screen and role state.
7. Perform manual Telegram WebView, keyboard, touch and TalkBack QA.
8. Merge only after visual geometry and functional behavior are confirmed.

**This document changes no application code, CSS, theme token, API, database, permission, business rule or production data.**
