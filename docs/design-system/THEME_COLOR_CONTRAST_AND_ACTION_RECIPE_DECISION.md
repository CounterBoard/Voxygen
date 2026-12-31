# Theme Color Contrast and Primary Action Recipe — Decision Record

**Дата:** 31 декабря 2026 года  
**Статус:** design recommendation for review; not an approval to change application code or theme tokens.  
**Scope:** active Vox theme, primary action surface, primary accent foreground and their shared component recipes.

## 1. Decision context

The active source of truth is `src/theme/theme-tokens.css` (blob `8cb5e372d9aa9e3282ab5f31077ca55a973c7369`). Only the `vox` theme is currently registered and active; this decision therefore evaluates Vox only and does not assume future themes.

The current primary role uses `#8B5CF6` for several distinct purposes:
- solid primary action backgrounds;
- text/icon accents on dark surfaces;
- selected and focus indicators;
- primary badge and icon recipes.

The same color cannot satisfy both current text use cases: white text on a solid purple button is 4.23:1 (below 4.5:1), while purple text on the three dark surfaces is 3.75–4.31:1 (also below 4.5:1). A single global darkening would improve white-on-button contrast but make the accent text contrast worse.

The source-level contrast values are recorded in [ACCESSIBILITY_CONTRAST_COLOR_AND_ANDROID_SCALING_AUDIT.md](./ACCESSIBILITY_CONTRAST_COLOR_AND_ANDROID_SCALING_AUDIT.md). They are opaque token-pair calculations, not rendered/composited WebView certification.

## 2. Recommendation

**Separate the primary solid-action background from the primary foreground/accent token.** Keep both in the same Voxygen violet family; do not change the overall brand hue or introduce a new semantic color.

| Proposed role | Candidate | Intended use | Contrast result |
|---|---|---|---|
| Solid primary action background | `#8555E8` | Filled primary Button and active Segmented indicator | White foreground: **4.71:1** |
| Primary accent foreground | `#A78BFA` | Primary text/icon on dark surfaces, primary badge foreground, avatar fallback foreground and visible focus outline | Against surface `#12151D`: **6.71:1**; raised `#171B24`: **6.33:1**; elevated `#1D2230`: **5.83:1** |
| Primary action foreground | `#FFFFFF` | Text/icon on the solid primary background | **4.71:1** on `#8555E8` |

The solid action background also provides at least **3.37:1** against the three dark surfaces, exceeding the 3:1 non-text boundary screening threshold. The foreground accent passes 4.5:1 on all three base surfaces.

These are candidate values for design review, not production values. The modest shift from the current violet should be checked against real screenshots and rendered states before any implementation.

## 3. Token mapping proposal

If approved later, use a dedicated foreground token rather than overloading the solid action token:

| Existing token / recipe | Proposed semantic mapping |
|---|---|
| `--theme-color-action-primary` | Solid action background `#8555E8` |
| `--theme-color-action-primary-contrast` | Keep `#FFFFFF` |
| New `--theme-color-action-primary-foreground` | Accent/text/icon `#A78BFA` |
| `--theme-recipe-button-primary-bg` | Solid action background |
| `--theme-recipe-button-primary-fg` | White action foreground |
| `--theme-recipe-segmented-active-bg` | Solid action background |
| `--theme-recipe-segmented-active-fg` | White action foreground |
| `--theme-recipe-badge-primary-fg` | Primary accent foreground |
| `--theme-recipe-icon-primary-fg` | Primary accent foreground |
| `--theme-avatar-fallback-foreground` | Primary accent foreground |
| Primary focus outline | Primary accent foreground, subject to rendered adjacent-color sampling |
| Soft surfaces, borders, glow and decorative tints | Keep as separate existing recipes; verify their composited appearance rather than assuming opaque-pair ratios |

Do not blindly replace every reference to `--theme-color-action-primary`. Each call site must be classified by whether the violet is a filled surface, foreground glyph/text, state boundary or translucent decoration. The exact call-site inventory must be updated before implementation.

## 4. Alternatives considered

### A. Keep one token and change only the button text

Rejected as incomplete. A darker foreground could improve white-on-button contrast, but purple text, badge labels and icon accents on dark surfaces would still fail normal-text contrast.

### B. Darken the existing shared primary token only

Rejected as incomplete. It improves white text on the solid button but further reduces contrast when the same token is used as text or icon foreground on dark surfaces.

### C. Split solid background and accent foreground

**Recommended.** It solves the two opposing contrast requirements without replacing the violet identity, changing component semantics or altering geometry. It also makes token intent explicit for future theme authors.

### D. Use a dark foreground on the existing violet button

Not selected as the default. It could increase button contrast, but would create a materially different button appearance and still would not resolve the low-contrast violet text/icon recipes on dark surfaces.

## 5. Visual and semantic invariants

- Gem cyan `#38BDF8` remains protected for currency; do not use it as a primary action accent.
- Mint `#41FFA7` remains the success role; do not turn it into the universal primary action.
- Curator rating remains mint and community rating remains violet; neither is currency.
- Warning/success token aliasing is a separate semantic decision and is not changed by this record.
- Danger remains `#FF5D73`.
- Do not change text hierarchy, component dimensions, hit areas, placement, ordering, screen structure, navigation or interaction behavior.
- Do not add a new theme or assume themes beyond the currently active Vox theme.

## 6. Required validation before any token implementation

1. Recompute all opaque pairs from the final candidate tokens using the same WCAG relative-luminance method.
2. Sample actual computed foreground/background colors after alpha compositing for primary buttons, segmented controls, badges, icon buttons, links, focus rings, borders, soft fills and overlays.
3. Check primary text/icon foreground on canvas, surface, raised, elevated, navigation and relevant modal surfaces.
4. Check filled primary action white foreground in default, hover, pressed, disabled and pending states.
5. Check focus indicators against each actual adjacent surface and ensure focus remains distinct from selected state.
6. Compare before/after screenshots at existing screen sizes and confirm exact geometry, placement and line wrapping are unchanged.
7. Validate 320 / 360 / 390 CSS px, landscape, long Russian labels and supported themes.
8. Complete E4 browser/composited-color evidence and E5 physical Telegram Android WebView/TalkBack verification; do not claim those tests from token math.
9. Re-run the exact shared-component call-site inventory against the implementation base before changing CSS.

## 7. Visual create/save action recipe

The current `src/features/customization/CustomizationScreen.jsx` source snapshot (`4b3b37c6f603090e5f86dc4ed9cebe08da2755bf`) uses `--theme-color-status-warning` for both the Visual create action and the Visual edit/save action (source lines 241 and 89). In the active Vox theme, warning aliases success/mint. This is a token alias, not a distinct warning hue.

The semantic decision is clear: **creating a visual and saving its edits are ordinary primary actions**, not warning or success outcomes. The recommended future recipe is therefore the solid primary action recipe: candidate `#8555E8` background with white foreground, using the existing button dimensions, position, label, disabled/pending state and handlers.

Do not change the global warning token to solve these two call sites. Do not locally switch either button until the central primary token split is approved and the rendered recipe is validated. The theme catalog currently registers only Vox, so the immediate theme review is Vox; future themes must be checked when they are actually registered.

The separate “Перепроверить достижения всех городов” operation remains a neutral administrative batch action; it is not part of this create/save primary recipe. This decision changes no purchase, achievement, save or create behavior.

## 8. Decision and implementation boundary

**Recommended design direction:** split the primary role into a darker solid-action background (`#8555E8`) and a lighter accent foreground (`#A78BFA`), retaining white on solid actions.

**Not yet approved:** changing `src/theme/theme-tokens.css`, component recipes, JSX, screenshots or any runtime behavior. This record is a proposal for review only. Application-code implementation remains blocked by the QA gates and requires explicit approval.

No layout, geometry, screen structure, ordering, navigation, behavior, permissions, API, Worker, database, economy or production data is changed by this document.
