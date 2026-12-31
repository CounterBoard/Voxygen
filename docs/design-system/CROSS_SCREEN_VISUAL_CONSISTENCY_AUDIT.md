# Cross-screen Visual Consistency Audit — Core Screens 01–05

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** synthesis audit; basis for system-wide visual QA and later component-level implementation planning.  
**Screens:** Map & Territories, Territory Page, Profile, Visual, Events.  
**Primary standards:** VISUAL_CANON.md, INTERFACE_RULES.md, THEME_ARCHITECTURE.md, THEME_TOKEN_REFERENCE.md.

> **Global layout lock:** this audit does not authorize moving, resizing, hiding, merging or reordering screen content. Existing screen geometry and user workflows remain authoritative. The purpose is to align meaning, surfaces, typography, controls, state feedback and quality criteria across screens without flattening their individual character.

---

## 1. Product-level visual identity

Voxygen should read as one dark, compact, game-community product:
- neutral graphite canvas and layered surfaces;
- violet as primary interaction color;
- mint as success/positive/inspector semantic accent;
- red as danger/destructive/error;
- protected cyan as gem currency only;
- territory banners, Minecraft-formatted names and uploaded artwork remain user-owned content, not recolored to match the brand;
- effects are selective and state-driven, not decorative wallpaper.

The five core screens have different content personalities:
- **Map & Territories:** geographic/world exploration, map markers, lists and ratings.
- **Territory Page:** identity of one territory, its ratings, gallery, residents and reviews.
- **Profile:** personal identity, inventory, treasury, territory responsibilities and admin tools.
- **Visual:** curated visual inventory/storefront and its filters.
- **Events:** chronological agenda, creation, event cards and reminders.

Consistency means shared visual grammar, not identical card layouts.

## 2. Shared semantic color contract

| Meaning | Shared treatment | Core screen examples |
|---|---|---|
| Primary action / selected interaction | Voxygen violet | selected filters, publish/save, active navigation, focus |
| Success / positive / equipped / verified | Mint | successful operation, equipped item, inspector/curator-positive signal |
| Warning / pending / attention | Warning semantic token (currently aliases mint in Vox) | pending status, caution, timezone readiness warnings |
| Danger / destructive / error | Red/danger | delete, remove, leave, API error, insufficient currency |
| Currency | Protected gem cyan | personal/treasury balance, visual price |
| Neutral/information | theme neutral roles | metadata, coordinates, labels, supporting content |
| User-owned content color | original content value | territory banner, user-selected color, uploaded image |

**Important warning-token rule:** warning tokens currently alias the corresponding success/mint tokens in the Vox CSS pack. The visual color alone therefore cannot distinguish warning from success. Every warning state must retain explicit text and/or icon. Do not invent a separate warning hue in a screen-local stylesheet. If product later changes warning color, update the complete token family centrally and audit all themes.

**Currency boundary:** #38BDF8 / content-color-gem belongs to gem currency. It is not a general accent and must never be confused with the purple community/player rating or mint curator/inspector rating.

## 3. Shared surface grammar

| Level | Role | Typical use |
|---|---|---|
| Canvas | root background | app page |
| Surface | independent semantic group | main card, account card, event card |
| Surface raised | nested control or sub-group | fields, reminder panel, nested management group |
| Surface elevated / overlay | genuinely higher layer | modal, lightbox, popover layer |

Rules:
- A card should represent one meaningful group, not merely wrap every element.
- Do not put a card inside another card unless it separates an independent task or state.
- Keep existing transparent embedded variants; don't add duplicate surfaces.
- Avoid simultaneous strong border + glow + blur + heavy shadow on every card.
- Use existing base radius and padding tokens for new shared components, but preserve legacy screen-specific geometry during this visual-spec phase.
- User artwork and map imagery remain the focal content; surface styling must not overpower them.

## 4. Typography contract

- **Manrope:** display titles and important numeric/section hierarchy.
- **Inter:** body copy, form labels, metadata and controls.
- **IBM Plex Mono:** coordinates and technical identifiers where the screen already uses monospaced treatment.
- MinecraftText/TelegramMinecraftText must preserve formatting in names, descriptions, reviews and other content where currently supported.
- Text hierarchy should come from size, weight, spacing and contrast, not from making every section title oversized.
- Long user-generated strings must wrap/truncate according to existing component behavior; they must not expand the page horizontally.

## 5. Spacing and geometry rules

The approved global spacing scale in INTERFACE_RULES.md is:
**4, 6, 8, 10, 12, 15, 18, 20, 24 and 32 px.**

Shared baseline:
- independent peer sections: 8 px;
- ordinary surface inner padding: 10 px;
- standard page inset: 15 px;
- standard control height: 44 px;
- base card radius: 16 px;
- content/modal max width: 448 px;
- compact typography breakpoint: 380 px;
- safe-area-aware bottom navigation and modal scrolling.

However, current screens contain local values and deliberate exceptions (e.g. 64 px event thumbnails, 140 px Visual artwork preview, 150 px territory banner, 36 px wheel rows, 72 px government banner preview, compact admin icon controls). These are **existing component geometry**, not permission to normalize or resize them. The current component contract and approved screen proposal take precedence over a generic default.

### 5.1 Cross-screen geometry lock

| Screen | Protected geometry / composition |
|---|---|
| Map & Territories | square map viewport and its existing marker/list/filter composition; do not alter map gestures, zoom or coordinate geometry |
| Territory Page | 150 px banner; two ScoreBadge meanings/order; gallery, residents modal, rating form and review/reply order |
| Profile | current identity card and all downstream panels; normal and accordion modes; inspector tools remain at bottom |
| Visual | balance/switcher, create/recheck controls, filters and two-column item grid; 140 px artwork region |
| Events | create disclosure, field order, four-column wheel (36 px row / 108 px viewport), event feed, 64 px thumbnail, two-column reminder input/unit row, inline editor |

## 6. Shared component language

| Component family | Shared rule | Screen-specific exceptions to preserve |
|---|---|---|
| Section headings | icon + title + quiet metadata/count | map mode selector and screen-specific section titles |
| Surface cards | semantic group, surface token, controlled depth | map canvas, territory banner, visual item artwork, event cover |
| Buttons | semantic primary/neutral/success/danger variants | existing compact icon controls and fixed-width treasury action |
| Fields | consistent label, focus, error and disabled language | date wheel, color dots, chips, Minecraft content |
| Disclosure | visible expanded state and stable geometry | ProfileDisclosure vs Events create disclosure |
| Modal | shared scrim, safe area, scroll and focus return | residents/donation/awards/settings modals retain their content and sizes |
| Toast/feedback | root/shared semantic announcement and stable placement | local persistent errors/retry banners remain where they serve recovery |
| Badges/chips | semantic state only, no decorative overuse | ScoreBadge curator/community colors and event place/unit chips |
| Gallery/media | content-first, consistent image handling | territory screenshot gallery vs event cover vs Visual catalog artwork |

Do not force all disclosure components into one implementation if their behavior differs. Align their visual grammar while preserving their state contracts.

## 7. Semantic consistency checks by concept

### 7.1 Ratings vs currency
- Curator/inspector rating = mint/green.
- Community/player rating = violet/purple.
- Gems/currency = cyan.
- These three meanings must never be merged or inferred from number formatting alone.

### 7.2 Positive state vs selected state
- Success/equipped/verified = mint.
- Selected navigation/filter/unit = primary violet.
- Focus ring = explicit focus token, visually separate from selected state.
- A selected mint border used by an existing award selector is a documented component exception; do not reuse it for generic selection without semantic review.

### 7.3 Warning vs success
- Both currently render in mint family in Vox.
- Text and icon must communicate the difference.
- Do not use warning token as a generic substitute for primary action; use the primary action recipe for create/save unless a documented success-specific action is intended.

### 7.4 Destructive vs neutral management
- Delete/remove/leave/unpublish irreversible operations use danger.
- Edit, open, coordinate change and ordinary navigation are neutral or primary-soft.
- Destructive controls should be visually secondary where they are row-level actions, and retain existing confirmation behavior.

### 7.5 User content vs interface chrome
- Territory banners and chosen colors remain content-owned.
- Minecraft formatting remains intact.
- Uploaded images remain focal; avoid generic gradients, overlays or card effects that reduce image fidelity.

## 8. Motion and interaction consistency

- Motion communicates state, not decoration.
- Reusable components consume shared duration/easing tokens.
- Transitions must not cause layout shift.
- Focus-visible uses the shared focus contract; invalid focused fields keep danger semantics.
- prefers-reduced-motion must reduce/disable animation without removing information or functionality.
- Touch and scroll behavior must be tested in Telegram WebView, not inferred from desktop browser rendering.
- Keep map gestures, wheel inertia, horizontal gallery scroll, disclosure behavior and inline edit behavior as separate interaction contracts.

## 9. Cross-screen accessibility baseline

Required for each screen and role state:
- text, icon, border and focus contrast checked against actual backgrounds;
- visible keyboard focus and correct focus order;
- accessible names for icon-only actions;
- selected/expanded/disabled state announced beyond color alone;
- touch targets normally at least 44 × 44 px for primary mobile interactions; existing compact exceptions require deliberate QA and cannot be silently resized in this phase;
- safe-area, internal modal scroll, Android Back and focus return;
- long content and user-generated strings at 320/360/390 CSS px;
- landscape and short viewport;
- reduced motion;
- TalkBack on actual Android Telegram WebView.

Automated source-text tests are not proof of rendering, focus, gesture or touch geometry.

## 10. Cross-screen issue register

| Finding | Affected screens | Priority | Treatment |
|---|---|---|---|
| Warning and success share mint rendering in Vox | all | P1 | keep text/icon distinction; no local hue invention |
| Legacy inline styles coexist with tokenized components | all | P1 | migrate only in approved thematic implementation PRs |
| Compact icon controls may have smaller hit targets than baseline | Territory, Profile, Visual, Events | P1 | inspect hit-area without moving visible control |
| Focus and selected states can share the same border color | filters, wheel, chips, award selectors | P1 | distinguish focus ring from selection |
| Long Minecraft names and territory names may overflow | Territory, Profile, Visual, Events | P1 | real-content narrow viewport QA |
| Nested surfaces can flatten hierarchy when every block is a card | Profile, Territory, Events, Visual admin | P2 | use surface levels only for meaningful groups |
| User image/territory color can be overwhelmed by interface effects | Map, Territory, Visual, Events | P2 | content-first treatment |
| Theme coverage differs between inline-styled and shared components | all | P1 | verify all catalog themes, not only Vox |
| Automated tests do not prove Telegram WebView geometry | all | P1 | manual screenshot/device QA remains gate |

## 11. Cross-screen QA matrix

- [ ] Compare all five screens in default Vox theme.
- [ ] Compare all five screens in each supported theme, especially status colors and image overlays.
- [ ] Check shared Button, Field, SurfaceCard, disclosure, modal and toast treatments.
- [ ] Check 320 / 360 / 390 CSS px and 380 px typography breakpoint.
- [ ] Check landscape and short viewport.
- [ ] Check keyboard open, scroll containers and safe areas.
- [ ] Check long Minecraft names, territory names, descriptions and coordinates.
- [ ] Check focus vs selected vs disabled states.
- [ ] Check warning vs success wording and announcements.
- [ ] Check gem cyan only appears for currency.
- [ ] Check curator/community ratings remain green/purple.
- [ ] Check user-owned banners and images retain original appearance.
- [ ] Check role-based visibility for ordinary user, resident, manager, inspector and main inspector where applicable.
- [ ] Check reduced motion and focus return after modal close.
- [ ] Capture before/after screenshots and overlay geometry; no block may move or resize without explicit approval.

## 12. Shared component review

The detailed source-level review of shared primitives and their screen-specific exceptions is documented in [SHARED_COMPONENT_VISUAL_REVIEW.md](./SHARED_COMPONENT_VISUAL_REVIEW.md). It should be used alongside this cross-screen audit; it does not authorize bulk replacement or geometry normalization.

The family-level contracts and Core Screen 01–05 consumer mapping are consolidated in [UNIFIED_COMPONENT_SCREEN_MAPPING.md](./UNIFIED_COMPONENT_SCREEN_MAPPING.md), with detailed specifications for each primitive family. The mapping separates reusable primitives from specialized controls and records open semantic decisions; it does not authorize code migration.

## 13. Implementation sequence

1. **Audit and approve visual specs** for the five core screens. Existing specs are drafts until reviewed.
2. Build a shared visual component review board (Button, IconButton, Field, SurfaceCard, SectionTitle, ScoreBadge, disclosure, toast, modal) without altering product structure.
3. Identify only true cross-screen semantic inconsistencies; do not normalize screen-specific dimensions.
4. Implement one small thematic PR at a time, beginning with approved shared primitives or one approved screen.
5. For each implementation PR: source diff, unit/build checks, before/after screenshots, role-state coverage and manual Telegram WebView QA.
6. Only after core screens are verified should later settings/cross-screen refinements be planned.

**No code, CSS, token, API, database, role, content or production-data changes are made by this audit.**
