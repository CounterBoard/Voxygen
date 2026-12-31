# Core Screen 04 — Visual: component recipes and visual specification

**Версия:** 0.1.  
**Дата:** 30 декабря 2026 года.  
**Статус:** visual direction draft; requires review before implementation.  
**Source audit:** [CORE_SCREEN_04_VISUAL_INVENTORY.md](./CORE_SCREEN_04_VISUAL_INVENTORY.md).

> **Absolute layout lock:** keep the existing screen order, card positions, control sizes, filter placement, two-column item grid, preview height, gaps, modal entry points and role-based visibility. This document changes visual treatment only. No element may be moved, resized, hidden, merged or reordered.

## 1. Visual concept — curated collection

The Visual screen should read as a curated collection and storefront:
- item artwork is the focal point;
- account balance is clear but not louder than the collection;
- filters are compact tools, not a second navigation system;
- item price and purchase state are unambiguous;
- main-inspector management controls remain visible only to the authorized role and do not overwhelm the artwork.

Avoid generic e-commerce patterns that add badges, tabs, filter drawers or new card layers. The existing screen already has a clear composition.

## 2. Existing theme token contract

Use the current theme tokens in `src/theme/theme-tokens.css`:
- Primary violet: `--theme-color-action-primary` (#8B5CF6).
- Primary contrast: `--theme-color-action-primary-contrast` (#FFFFFF).
- Primary-soft/border/focus for selected chips and icon controls.
- Success/mint for verified/equipped/success states.
- Danger for deletion and error.
- Gem currency: `--content-color-gem` (#38BDF8).

Important token observation: `--theme-color-status-warning` currently aliases `--theme-color-status-success` in the checked theme file. Therefore the create/save buttons using the warning token render with the current success/mint value. The token name and rendered semantics do not match. Do not silently reinterpret or change this token globally; decide only the local button recipe after reviewing all themes and existing consumers.

## 3. Component recipes

### 3.1 Account balance / account switcher

- Keep full-width card and existing alignment.
- Account label is primary; helper copy is secondary.
- Balance remains 22 px display bold with gem icon.
- Gem cyan remains currency-only.
- When switchable, preserve the current click target and label. Add no new chevron or menu unless already present in the component.
- Keep loading ellipsis width stable.
- Long territory label must not collide with balance.

### 3.2 Create visual form (main inspector only)

- Preserve the existing single form and exact field order.
- Use one coherent field recipe for name, tags and price.
- Keep achievement settings as the current conditional nested raised surface; use typography and spacing to distinguish its explanatory copy from field labels.
- Government marker remains a clearly labeled checkbox with its conditional explanation.
- Color selector stays compact and centered; selected mint outline and focus outline must be independently visible.
- Image picker remains native and image preview remains centered, contain, max 160 × 170 px.
- Keep one full-width create action at the current position.
- **Color proposal:** primary violet is the semantically appropriate action for creating a visual. Current `status-warning` token renders mint because of its alias. Follow the central [primary color contrast decision](./THEME_COLOR_CONTRAST_AND_ACTION_RECIPE_DECISION.md); do not change this call site until the split primary recipe is approved and rendered Vox contrast is validated. Vox is the only currently registered theme. Do not modify the global warning token.

### 3.3 Achievement thresholds

- Preserve seven existing optional numeric thresholds and their current order.
- Keep the explanatory note above fields; do not hide it in tooltip.
- Separate label from helper/example placeholder.
- Values and decimal precision remain visible and editable.
- Do not use gem-cyan for every numeric field; currency threshold is still an input, not a balance display.
- Enabled/disabled group state must be explicit, not inferred from background alone.

### 3.4 Achievement recheck action

- Keep as separate surface after create form.
- Treat as an administrative batch operation, not a primary storefront CTA.
- Use neutral/secondary action recipe, with clear busy label and full textual result.
- Error stays danger; successful report stays success.
- Do not collapse report counts into a generic toast.

### 3.5 Tag chips and reorder controls

- Keep horizontal scroll row and current chip sizes/padding.
- Selected tag: primary fill/contrast text; unselected: raised surface/muted text.
- Preserve the order controls for main inspector only.
- Keep reorder arrows visually subordinate to chip labels.
- Long tags remain one line with horizontal scrolling; do not wrap into a second row.
- Focus ring must remain visible within the scroll viewport.

### 3.6 Color filter dots

- Keep the centered row and current small dot geometry.
- The crossed “none” dot continues to mean “all colors” in filter context.
- Selected state and keyboard focus are separate states.
- Do not reuse selected mint border to indicate error.
- Accessible name remains the color label; ensure TalkBack announces selected state.

### 3.7 Visual item card

- Keep two-column grid, 10 px gap, card padding 10 px, 14 px radius and 140 px artwork region.
- Artwork remains centered, contain, pixelated; do not add background illustration or crop.
- Name remains below image; preserve Minecraft formatting.
- Price remains 18 px display and gem cyan.
- Discount: crossed original price, current discounted price and remaining-time label. Use typographic hierarchy; avoid an oversized sale badge.
- Buy/owned action remains full-width at its current position.
- Owned state is quiet/disabled, not destructive or success-bright.
- No new item metadata or rating chips without source-backed data.

### 3.8 Main inspector item controls

- Keep controls overlaid in their current top-right position.
- Preserve current sizes: reorder 25 × 25 px, edit/visibility/delete 36 × 36 px.
- Reorder = neutral; edit = primary-soft; visibility = neutral state toggle; delete = danger-soft.
- Hidden state must be clear through icon/accessible title and state, not just muted color.
- Avoid extra shadows/glows that obscure artwork.
- Verify focus visibility and touch target feasibility without changing visible control geometry; if a larger hit-area requires layout changes, raise as separate decision.

### 3.9 VisualEditModal

- Keep current modal shell, scroll, title, close button and exact field order.
- Preserve conditional achievement fields, color dots, file input and image preview.
- Keep error visible near form actions.
- Save should use a consistent primary action recipe; follow the central primary color contrast decision and validate the rendered Vox recipe before implementation.
- Do not use warning/success as a generic action state merely because the token is already present in source.
- Save busy label remains; no size shift.

### 3.10 Sticker and award media

- Keep current media rendering and fallback behavior.
- TGS/WebM animation remains limited to award/sticker contexts where currently used.
- Static image preview stays contain.
- Do not introduce animation to ordinary visual item cards.

## 4. State board

| Element | States | Visual distinction |
|---|---|---|
| Account | personal / treasury / loading | account label + stable balance |
| Create | idle / validation / saving / success / error | primary action, explicit status |
| Achievement group | off / on / partial thresholds | visible group state and labels |
| Government marker | off / on | checkbox + explanatory text |
| Recheck | idle / busy / report / error | neutral batch action, textual report |
| Tag | selected / unselected / focus | fill + focus outline |
| Color | all / selected / focus | dot border + accessible name |
| Item | available / owned / discount | clear CTA, price and discount |
| Admin controls | reorder / edit / visible-hidden / delete | distinct semantic recipes |
| Edit modal | open / validation / saving / error / closing | stable geometry, visible error |
| Media | loaded / failed / fallback | no layout shift |

## 5. Responsive and accessibility checklist

- [ ] 320 / 360 / 390 CSS px; landscape and short viewport.
- [ ] Two-column item grid remains exactly two columns.
- [ ] Item artwork does not collide with inspector overlay controls.
- [ ] Long item names and discounts do not overflow.
- [ ] Tag scroll remains touch-friendly and focus-visible.
- [ ] Color dots have selected/focus states and accessible names.
- [ ] Admin reorder/edit/visibility/delete actions have accessible names.
- [ ] File picker and modal scroll work in Telegram Android WebView.
- [ ] Modal close, Android Back, safe area and focus return.
- [ ] Currency contrast and price legibility.
- [ ] User and main-inspector role views compared.
- [ ] Hidden government marker item remains unavailable to ordinary users.
- [ ] Active/expired discount state tested.
- [ ] Reduced motion respects shared preference/tokens.

## 6. Open decisions

1. **Create/save action color:** primary violet is recommended. Current source uses warning token that aliases success/mint; use the central contrast decision and validate the active Vox theme before implementation.
2. **Admin overlay hit targets:** confirm whether outer hit areas can be improved without moving/resizing visible controls.
3. **Hidden item state:** confirm whether icon + accessible label is sufficiently discoverable without adding a new badge or text row.
4. **Discount emphasis:** keep current strikethrough/current price/countdown; any extra badge is out of scope unless actual screenshots prove a usability issue.

## 7. Acceptance criteria

- Layout screenshot overlay shows unchanged geometry.
- Two-column grid, artwork height, account card and filter rows remain in place.
- Role-based admin tools are not visible to ordinary users.
- Currency cyan remains currency-only.
- Primary/success/warning/danger semantics are distinct and token alias is not changed globally.
- No new filters, tabs, drawers, badges or cards are introduced.
- All existing actions, validations, confirmations, purchase scope, sorting and refresh behavior remain.
- Accessibility review passes before implementation.
- Code implementation waits for explicit visual-spec approval.

## 8. Implementation gate

This is a visual direction, not implementation authorization. No code, CSS, token, API, database, role, financial or production-data changes were made.
