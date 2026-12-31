# Accessibility Audit: Graphics, Map Markers and Non-Color State Cues

**Дата:** 30 декабря 2026 года  
**Статус:** bounded source-level visual audit; rendered asset sampling, hit-target measurement and Android device verification pending.  
**Scope:** map markers, screenshot controls, award imagery, inventory equipped state, status icons, event thumbnails and visual state communication.

## 1. Reviewed source snapshot

| Source | Blob SHA | Scope |
|---|---|---|
| `src/features/world-map/VoxMap.jsx` | `08db2f14e23cefd0fcf57054376cf0da919f5eb8` | marker image, button geometry, map and tile alternatives |
| `src/features/territory-details/TerritoryScreenshotsPanel.jsx` | `065fa4886750f018fd4595965f5c9800303e1acc` | screenshot thumbnail and delete/upload controls |
| `src/features/territory-awards/TelegramSticker.jsx` | `e4143e7388896ed5fbbc5b18cca9457db254accd` | sticker, animation and fallback semantics |
| `src/features/territory-awards/IssuedAwardsPanel.jsx` | `63c5f9004ef30a95ef79733474481dec94050511` | issued award icon and adjacent labels |
| `src/features/events/Events.jsx` | `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` | event image, status and reminder cues |
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | inventory/equipped state and profile role indicators |
| `src/theme/theme-tokens.css` | `8cb5e372d9aa9e3282ab5f31077ca55a973c7369` | semantic icon/button/badge/status recipes |

## 2. Map markers and map imagery

- Map image has alternative text “Карта мира”; Deep Zoom tile images are correctly hidden from the accessibility tree as decorative duplicates.
- Each territory marker is a native button. Its title and nested image alt use the stripped territory name.
- Marker width/height are supplied by map utility constants and the current source audit inventory records a 12 × 14 CSS-pixel visual marker/hit box. The button has transparent background and no explicit visible border/backplate; the rendered marker asset itself determines contrast against the map.
- Marker position/scale follows the map transform; inverse scaling keeps marker dimensions stable during zoom.
- Marker is only rendered when the territory has an owner and valid map coordinates. This is existing product behavior, not an accessibility filtering change.
- The generic map alternative text does not expose a textual territory list by itself; the separate list mode must be tested as the accessible route to all available territories.

**Verification:** measure actual button bounds (not only the artwork pixels), compare marker edge/background colors against every map region beneath it, test light/dark terrain, overlap, zoom and keyboard/TalkBack traversal. Do not infer contrast from the marker PNG/SVG alone.

## 3. Screenshot gallery controls

- Screenshot thumbnail is activated through `ShotThumb`; approved image strip scrolls horizontally.
- Delete control is an icon-only button with a 24 × 24 CSS-pixel box, dark translucent background and no explicit `aria-label` or title in the reviewed JSX.
- Add control is 96 × 68 CSS px and combines a plus icon with visible “Добавить” text.
- Thumbnail and lightbox accessibility/focus return are covered in the dynamic-collections and dialog/focus audits.

**Verification:** inspect thumbnail name, computed delete-button name, touch target and contrast over the underlying screenshot. Measure the actual clickable element separately from the 12px trash glyph. Check whether overlay shadow/position is sufficient on both bright and dark screenshots. Do not change gallery geometry in this audit.

## 4. Award and sticker imagery

- Telegram sticker renderer exposes a `role="img"` wrapper with a label derived from emoji or generic “Награда” / “Анимированная награда”; inner preview image and animation/video are hidden from the accessibility tree.
- Failure fallbacks use the award emoji.
- Issued award row displays the award name and territory/date beside a 34px icon. The delete button has a contextual accessible name.
- The icon's own accessible label does not include the award name, but the adjacent visible award name may provide the necessary context in the row. Verify the computed reading order before treating this as a defect.
- Animated TGS/WebM visual content is decorative to the accessibility tree; ensure the adjacent award name conveys the information and no essential meaning exists only in animation.

## 5. Inventory equipped state and role/status cues

### 5.1 Equipped visual
- Equipped item is distinguished by a mint 2px border, mint-tinted background and inset/outer glow.
- In selection mode, the item button accessible name is “Выбрать визуал: {item.name}”; the name does not include whether that item is currently equipped.
- In non-selection mode, the item is a non-interactive div with `aria-label`, and the equipped state remains a visual border/background treatment.
- No explicit visible text, checkmark or programmatic selected/pressed state was found in the reviewed InventoryGrid markup.

This is a candidate non-color state-cue gap: current equipped state may be communicated only through color/border/glow. E4 must inspect actual DOM/accessibility tree and user task context before any remediation proposal.

### 5.2 Role/status indicators
- Profile shows textual status such as “Ник подтверждён”, “Ожидает подтверждения инспектора”, “Инспектор” and “Главный инспектор”; role text is accompanied by ShieldCheck icon in relevant cases.
- Event reminder status includes text (“Напоминание уже отправлено” / “уже отправлено”), not only a green color.
- Issued award deletion feedback and error states use text/status roles.
- Warning and success semantic tokens alias the same mint color in the active theme, but reviewed profile/event examples also include distinct text labels. Runtime audit must verify all usages, not just token aliases.

These are positive source patterns; do not remove their text labels or make status depend on icon/color alone.

## 6. Event and content imagery

- Collapsed event card thumbnail uses empty alt because the event title and date/place text are adjacent in the same button.
- Expanded event image has descriptive alt “Ивент: {title}”.
- No source evidence suggests event status is conveyed solely by thumbnail imagery; date/time and reminder text are present.
- Avatar/skin and screenshot imagery require context-specific alt review in their consuming components; decorative duplicates should remain hidden when adjacent text already conveys the same identity.

## 7. Candidate findings

| ID | Priority | Source evidence | Runtime status |
|---|---|---|---|
| A11Y-GFX-01 | P1 | Territory marker box 12 × 14 CSS px; transparent button, no explicit backplate | Actual asset contrast and hit target not measured |
| A11Y-GFX-02 | P1 | Screenshot delete button 24 × 24 CSS px, icon-only, no explicit accessible name | Computed name and physical touch target not tested |
| A11Y-GFX-03 | P1 | Equipped state appears as mint border/background/glow; no explicit selected state or text cue found in InventoryGrid | Task context and accessibility tree not tested |
| A11Y-GFX-04 | P2 | Award icon role label may be generic emoji/“Награда”; adjacent award name is visible | Reading order and SR announcement not tested |
| A11Y-GFX-05 | P2 | Marker contrast depends on arbitrary map imagery and marker asset; no guaranteed outline/backplate | Rendered asset sampling pending |
| A11Y-GFX-06 | P2 | Warning and success tokens share mint color | All state usages and non-color cues not exhaustively audited |

These are candidates for E4/E5 verification, not confirmed runtime defects. A11Y-GFX-02 overlaps prior screenshot-control naming/target findings; keep one canonical finding in the central register rather than duplicating remediation work.

## 8. E4 rendered visual and interaction matrix

Use isolated synthetic fixtures:
1. sample map markers over representative bright, dark, detailed and low-detail terrain;
2. measure actual marker button bounds and artwork visible bounds at each map zoom/DPR;
3. verify marker visibility at overlap, map edges and high-density clusters;
4. verify territory list mode provides equivalent access to every territory;
5. sample screenshot delete control over light, dark and high-detail images; compute actual accessible name and measure click/touch target;
6. inspect award icon fallback, image, TGS and WebM states with adjacent award names;
7. inspect equipped/unequipped inventory items with color vision simulation and grayscale; verify state is still unambiguous;
8. inspect profile role and event reminder states in grayscale and with icons hidden;
9. sample focus ring and pressed/disabled/selected states over every theme surface;
10. verify decorative images are hidden from the accessibility tree only when adjacent text conveys equivalent information.

Record exact asset ID/URL, source SHA, rendered pixels, foreground/background samples, button bounds, DPR, zoom, accessible name/role/state and screenshot.

## 9. E5 Telegram Android WebView / TalkBack

- TalkBack announces each map marker with territory identity; test dense markers and list alternative.
- Screen reader can reach every available territory without relying on tiny map hit targets.
- Screenshot thumbnail and delete action are distinguishable; delete action has contextual announcement.
- Award name and award image are not redundantly or ambiguously announced.
- Equipped item state is communicated without relying solely on mint color or glow.
- Profile role and event reminder state remain clear in grayscale/high contrast.
- Touch exploration on markers and 24px screenshot action is reliable at default and enlarged display size.
- Verify animations do not contain essential information unavailable to TalkBack.

Record Android, Telegram, WebView and TalkBack versions, device, spoken transcript, hit-target measurements and exact fixture.

## 10. Scope boundaries

No marker size, map layout, screenshot strip geometry, delete-control placement, icon size, inventory grid, color token, award animation, navigation or behavior change is authorized by this audit. No backplates, outlines, labels, checkmarks, new controls or alternative map UI should be introduced without a separate minimal proposal and explicit approval.

## 11. Current status

Bounded source-level graphics audit recorded. Actual map/screenshot/sticker assets have not been exhaustively sampled, no browser hit-target measurement has been run, and E5 TalkBack testing has not been executed. Findings remain candidates; E4/E5 and visual implementation gates remain **BLOCKED**.
