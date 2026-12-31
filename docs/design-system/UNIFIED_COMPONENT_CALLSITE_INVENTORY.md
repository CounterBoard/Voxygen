# Unified Component System — Source Call-site Inventory

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** source-grounded inventory for design planning; no implementation authorization.  
**Source baseline:** `main`, inspected 31 December 2026.

> **Layout lock:** this inventory records existing component definitions and consumers. It is not a migration checklist. No component is to be replaced or moved solely because it appears in this table.

## 1. Purpose and evidence

The seven component-family specifications now need an exact consumer map before any implementation slice is proposed. This document records:
- where the shared primitives are defined;
- which current source files consume them;
- which similar-looking controls remain local;
- where a primitive is not currently used.

Line numbers refer to the inspected `main` source snapshot and must be refreshed before a future implementation PR.

## 2. Source baseline

| Source | SHA | Role |
|---|---|---|
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | Defines shared primitives and consumes them in app-level screens/modals |
| `src/theme/theme-tokens.css` | `8cb5e372d9aa9e3282ab5f31077ca55a973c7369` | Theme recipes and component tokens; only Vox is currently registered as active in `shared/theme-catalog.js` |
| `src/features/customization/CustomizationScreen.jsx` | `4b3b37c6f603090e5f86dc4ed9cebe08da2755bf` | Visual catalog and admin form |
| `src/features/events/Events.jsx` | `7e2cb08b0e0bc20b55046e6c673b4d2ac8eeb6b1` | Event list/create/edit |
| `src/features/territory-details/TerritoryDetail.jsx` | `a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec` | Territory detail and resident modal |
| `src/features/territory-details/TerritoryFeedbackPanel.jsx` | `44af7e01cd6c2c34614c5dcb49a6e363f67ff032` | Rating and reviews |
| `src/features/territory-management/CityManagementProfile.jsx` | `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74` | Territory profile and member management |
| `src/features/events/DateTimeFields.jsx` | `824297e7cea12f4bad1a7c752ca0fa6e8254ef8e` | Specialized date/time wheel control |

## 3. Shared primitive definitions

All seven families' primitive definitions are currently colocated in `src/App.jsx`; the current source does not establish a separate exported shared-components package.

| Primitive | Definition line | Notes |
|---|---:|---|
| ScoreBadge | 274 | curator/community semantic rating identity |
| Segmented | 295 | controlled mutually-exclusive selector |
| IconButton | 445 | icon-only action with required accessible label |
| Button | 476 | semantic text-action variants and sizes |
| SurfaceCard | 511 | theme-aware content surface |
| SectionTitle | 566 | icon + title + count |
| Field | 576 | native input with label/hint/error wrapper |
| TextAreaField | 602 | native textarea with label/hint/error wrapper |
| SelectField | 632 | native select wrapper |
| FixedToast | 656 | portal-based transient feedback |
| AvatarHead | 679 | avatar with fallback |
| ProfileDisclosure | 921 | primary/secondary profile disclosure |
| ToggleField | 940 | labeled switch |
| Slider | 542 | native range wrapper |
| MinecraftText | 110 | Minecraft-format rich text renderer |

The table is the definition map, not an endorsement of extracting these components into new files during the first implementation slice. Extraction itself can alter imports, CSS scope and state assumptions and needs separate validation.

## 4. Existing consumer call sites

### 4.1 Actions

| Primitive | File and line(s) | Context |
|---|---|---|
| Button | `src/App.jsx:433–434` | Screenshot moderation: approve / reject |
| Button | `src/App.jsx:916` | Treasury deposit form |
| Button | `src/App.jsx:1157` | Restore settings defaults |
| IconButton | `src/App.jsx:753` | Close add-territory modal |
| IconButton | `src/App.jsx:1127` | Save/close settings |
| IconButton | `src/App.jsx:1380` | Close profile/settings modal |

Numerous native `button` elements remain feature-local. Do not infer that every native button should become Button/IconButton: icon-only accessible names, fixed-width action rows, inline review actions, event-place selectors and map controls have distinct geometry or behavior.

### 4.2 Inputs

| Primitive | File and line(s) | Context |
|---|---|---|
| Field | `src/App.jsx:756–758` | Add territory fields |
| Field | `src/App.jsx:851,858` | Main-inspector manager assignment |
| Field | `src/App.jsx:916` | Treasury deposit amount |
| Field | `src/features/customization/CustomizationScreen.jsx:72–74` | Visual name, tags and price |
| Field | `src/features/events/Events.jsx:218,283` | Event title and edit title |
| Field | `src/features/territory-details/TerritoryFeedbackPanel.jsx:187,205,209` | Review and reply composition/editing |
| Field | `src/features/territory-management/CityManagementProfile.jsx:212` | Resident lookup/add |
| TextAreaField | `src/App.jsx:812,1478` | FAQ and event/admin text |
| TextAreaField | `src/features/events/Events.jsx:229` | Event description |
| TextAreaField | `src/features/territory-management/CityManagementProfile.jsx:23,233` | Recruitment and territory additional information |
| Slider | `src/App.jsx:1149` | Map zoom |
| Slider | `src/features/territory-details/TerritoryFeedbackPanel.jsx:185` | Multi-criterion rating |
| ToggleField | `src/App.jsx:1151,1153,1155,1479` | Profile mode, event notifications, territory notifications and FAQ visibility |
| SelectField | no consumer found in inspected source set | Defined primitive with no current JSX consumer; do not create a migration task just to use it |

Important native-control exceptions:
- Time/date wheel in `DateTimeFields.jsx` is a specialized listbox/wheel, not SelectField.
- Theme picker in `App.jsx` uses previous/next actions, touch swipes and keyboard handling; it is not Segmented.
- Visual catalog tag and color filters remain specialized chips/dots.
- Event place selection remains a domain-specific chip group.

### 4.3 Containers

| Primitive | File and line(s) | Context |
|---|---|---|
| SurfaceCard | `src/features/territory-management/CityManagementProfile.jsx:208,227` | Two existing territory-management panel compositions, including transparent embedded variant |
| SectionTitle | `src/features/territory-details/TerritoryFeedbackPanel.jsx:186` | Reviews section heading and count |

No SurfaceCard or SectionTitle consumer was found in the inspected `App.jsx` call-site scan. Their consumers are feature-local. Do not wrap additional groups to increase adoption.

### 4.4 Status

| Primitive | File and line(s) | Context |
|---|---|---|
| ScoreBadge | `src/App.jsx:1261` | Territory list rating selected by sort source |
| ScoreBadge | `src/App.jsx:1308–1309,1318–1319` | Territory list/detail curator and community scores |
| ScoreBadge | `src/features/territory-details/TerritoryDetail.jsx:99` | Territory header ratings |
| FixedToast | `src/App.jsx:817,918,1760–1761` | FAQ, treasury and global/home operation feedback |
| FixedToast | `src/features/events/Events.jsx:154,237–239,291,314` | Reminder, event operation and validation feedback |
| FixedToast | `src/features/territory-management/CityManagementProfile.jsx:30,225,322–323` | Territory management feedback |
| FixedToast | `src/features/territory-details/TerritoryDetail.jsx:145` | Territory detail feedback |

Rating color contract remains: curator/inspector = mint; community/player = violet; gem currency = protected cyan. Do not consolidate these roles into a generic badge color.

### 4.5 Choice

| Primitive | File and line(s) | Context |
|---|---|---|
| Segmented | `src/App.jsx:1252` | Territory sort/rating-source switch (curator vs community) |

The two options are mutually exclusive and the existing role=group/aria-pressed contract fits the shared primitive. Theme navigation, event place chips, catalog filters and wheel controls are not Segmented consumers.

### 4.6 Identity and disclosure

| Primitive | File and line(s) | Context |
|---|---|---|
| AvatarHead | `src/App.jsx:854` | Manager identity row |
| AvatarHead | `src/features/territory-details/TerritoryDetail.jsx:142` | Residents modal rows |
| AvatarHead | `src/features/territory-details/TerritoryFeedbackPanel.jsx:194` | Review author |
| AvatarHead | `src/features/territory-management/CityManagementProfile.jsx:216,221,288` | Managers and residents |
| ProfileDisclosure | `src/App.jsx:1189,1195,1198` | Profile purchases, territory and treasury groups |
| ProfileDisclosure | `src/features/territory-management/CityManagementProfile.jsx:236` and nearby residents section | Reused through `CityProfileSection`'s injected Disclosure component |

ProfileDisclosure is passed into CityProfileSection as a component dependency. The embedded and non-embedded CityManagementProfile paths intentionally differ; preserve existing disclosure level, state ownership and normal/accordion settings mode.

### 4.7 Rich content

| Primitive | File and line(s) | Context |
|---|---|---|
| MinecraftText | `src/App.jsx:431,805,816,849,855,893,911,1155,1182,1195,1198,1260,1275,1304,1314,1431` | Screenshot author, FAQ/modal titles, manager names, territory and treasury names, notification names, territory list/detail, donation copy and parser-generated text |
| MinecraftText | `src/features/customization/CustomizationScreen.jsx:204,280` | Account label and visual item name |
| MinecraftText | `src/features/events/Events.jsx:113,118` | Event title and description |
| MinecraftText | `src/features/territory-details/TerritoryDetail.jsx:91` | Territory name |
| MinecraftText | `src/features/territory-details/TerritoryFeedbackPanel.jsx:195,208` | Review author and reply author |
| MinecraftText | `src/features/territory-management/CityManagementProfile.jsx:209,216,221,228,236,288` | Territory, manager and resident names |
| MinecraftText | `src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx:104` | Territory name via optional injected renderer |

MinecraftText must preserve authored formatting, color and whitespace. The optional injected renderer in MainInspectorGovernmentAppearancePanel is a compatibility seam, not a reason to duplicate or rewrite the renderer.

## 5. Open design decisions — exact status

| Item | Source evidence | Design status |
|---|---|---|
| Donation action color/variant | `src/App.jsx:1280` uses the primary violet action token for the donate CTA. | Semantics already align with the primary action role; no color correction is indicated. Keep the financial action local and preserve its current geometry/operation behavior. |
| Visual create/save action | `CustomizationScreen.jsx:241` and `:89` use `status-warning` for create/save; in Vox this token aliases success/mint. Source blob: `4b3b37c6f603090e5f86dc4ed9cebe08da2755bf`. | Semantic direction is resolved: create/save is a primary action, not warning/success. The current implementation still uses the warning token, which aliases mint in Vox. The proposed central contrast split is recorded in [THEME_COLOR_CONTRAST_AND_ACTION_RECIPE_DECISION.md](./THEME_COLOR_CONTRAST_AND_ACTION_RECIPE_DECISION.md): solid primary background candidate `#8555E8` with white at 4.71:1, and separate accent foreground candidate `#A78BFA`. Do not switch these buttons locally until the central token proposal is approved and rendered Vox recipe validated. Then apply the solid-primary recipe while preserving dimensions, placement, labels, pending state and API behavior. |
| Compact admin hit areas | Dense admin actions in territory/profile/review components use local dimensions. | Needs device/Telegram WebView evidence. Keep visible geometry and neighbor positions fixed. |
| Shared modal primitive | Modal implementations remain local and have different lifecycle/scroll/focus behavior. | Surface/scrim language may align; no shared-modal extraction in this component-family slice. |
| SelectField adoption | Primitive has no current consumer in inspected source. | No adoption task. Keep available for future genuinely native select use. |

These are design review items, not confirmed defects and not permission to change source code.

## 6. Proposed bounded implementation order

1. **Actions recipe alignment (no extraction):** review the three Button and three IconButton call-site groups in App.jsx, then list local high-reuse action exceptions separately. Preserve all exact sizes, widths, labels, actions and positions.
2. **Inputs recipe alignment (no API change):** start with existing Field/TextAreaField/Slider/ToggleField consumers. Do not replace native/custom controls and do not introduce SelectField consumers.
3. **Status and Choice:** preserve ScoreBadge/FixedToast semantics and Segmented's current two-option use; test rating and toast state transitions.
4. **Containers:** retain the two SurfaceCard compositions and one SectionTitle consumer; align only token recipes, not wrapper structure.
5. **Identity/Disclosure and Rich Content:** keep avatar/disclosure lifecycle and authored formatting intact.

The sequence is a planning proposal. A separate PR must be approved for each implementation slice after QA-1 through QA-7 gates, baseline capture and Telegram WebView/TalkBack review are complete.

## 7. Pre-implementation checks

- [ ] Refresh every source SHA and line number against the target base commit.
- [ ] Confirm every call site and caller-provided override.
- [ ] Record before screenshots and bounding boxes for affected screens.
- [ ] Preserve screen-local geometry and fixed-width controls.
- [ ] Verify all supported themes and narrow viewports.
- [ ] Verify keyboard, focus-visible, screen reader and reduced motion.
- [ ] Run unit tests/build and relevant browser tests without weakening or rewriting tests to accommodate a visual change.
- [ ] Perform manual Telegram Android WebView/TalkBack QA.
- [ ] Confirm no Worker, API, database, role, permission, economic or production-data changes.

## 8. Implementation boundary

This inventory changes documentation only. No application source, CSS, theme token, API, Worker, D1, role, permission, state, business rule or production data is changed.
