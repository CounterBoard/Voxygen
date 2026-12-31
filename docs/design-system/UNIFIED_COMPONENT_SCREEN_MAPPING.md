# Unified Component System — Core Screen Mapping

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** сводная проектная спецификация; не разрешение на application-code migration.  
**Источники:** Core Screen 01–05 visual specifications, Cross-screen Visual Consistency Audit, Shared Component Visual Review/Board and component-family specifications.

> **Layout lock:** эта карта определяет, где уместны общие компоненты и где нужно сохранить специализированные паттерны. Она не меняет порядок, состав, расположение, размеры, сетки, навигацию, роли или пользовательские сценарии.

## 1. Цель

Точная карта существующих source definitions и consumers вынесена в [UNIFIED_COMPONENT_CALLSITE_INVENTORY.md](./UNIFIED_COMPONENT_CALLSITE_INVENTORY.md). Она содержит source SHAs, line-level call sites и различает общие primitives от локальных controls.

Свести семь спецификаций общих component families с пятью Core Screens и убрать неоднозначность между:
- настоящим shared primitive;
- локальной реализацией того же визуального семейства;
- специализированным контролом с отдельной семантикой;
- контентной/медийной областью, которая не должна становиться UI-card.

Это не список для массовой замены. Каждый consumer должен быть проверен на одинаковый semantic and interaction contract до миграции.

## 2. Canonical family inventory

| Family | Shared primitive | Canonical contract | Detailed spec |
|---|---|---|---|
| Actions | Button, IconButton | semantic action variants, stable geometry, accessible names | [Actions](./COMPONENT_FAMILY_ACTIONS_SPEC.md) |
| Inputs | Field, TextAreaField, SelectField, Slider, ToggleField | native control semantics, label/error/focus rhythm | [Inputs](./COMPONENT_FAMILY_INPUTS_SPEC.md) |
| Containers | SurfaceCard, SectionTitle | semantic surfaces and compact section hierarchy | [Containers](./COMPONENT_FAMILY_CONTAINERS_SPEC.md) |
| Status | ScoreBadge, FixedToast | rating identity and operation feedback | [Status](./COMPONENT_FAMILY_STATUS_SPEC.md) |
| Choice | Segmented | mutually exclusive selection | [Choice](./COMPONENT_FAMILY_CHOICE_SPEC.md) |
| Identity / Disclosure | AvatarHead, ProfileDisclosure | identity fallback and two-level disclosure contract | [Identity & Disclosure](./COMPONENT_FAMILY_IDENTITY_DISCLOSURE_SPEC.md) |
| Rich Content | MinecraftText | preserve authored formatting and color | [Rich Content](./COMPONENT_FAMILY_RICH_CONTENT_SPEC.md) |

## 3. Core Screen matrix

| Family | 01 Map & Territories | 02 Territory Page | 03 Profile | 04 Visual | 05 Events |
|---|---|---|---|---|---|
| Actions | IconButton for add-territory modal close; other map actions remain local | Button for screenshot approve/reject; review/gallery actions remain local | Button for treasury deposit/defaults; IconButton for modal controls | IconButton for catalog modal close; catalog actions remain local | event actions remain local; no shared Button consumer found |
| Inputs | Field for add-territory and manager lookup | Field for review/reply; Slider for rating | Field, TextAreaField, Slider, ToggleField | Field for create/edit form | Field, TextAreaField |
| Containers | no shared SurfaceCard/SectionTitle consumer found | SectionTitle for reviews; no SurfaceCard consumer found | SurfaceCard in CityManagementProfile, including transparent embedded variant | catalog surfaces remain local | event cards and disclosure remain local |
| Status | ScoreBadge in territory list; FixedToast where operation feedback is emitted | ScoreBadge in territory detail; FixedToast | FixedToast | FixedToast; currency is not ScoreBadge | FixedToast; event status remains local |
| Choice | Segmented for curator/community rating sort | no shared Segmented consumer found | no shared Segmented consumer found | tag/color filters remain specialized | reminder unit switch and place chips remain specialized |
| Identity / Disclosure | no shared AvatarHead/ProfileDisclosure consumer confirmed for map canvas | AvatarHead for residents/review authors; residents trigger is not accordion | AvatarHead and ProfileDisclosure, including embedded territory groups | no forced identity/disclosure primitive | author content uses MinecraftText; create disclosure remains event-specific |
| Rich Content | MinecraftText where authored names/descriptions appear | MinecraftText for territory text/reviews | MinecraftText for profile/inventory content | MinecraftText for item names/descriptions | MinecraftText for event descriptions |

The table is a family map, not a claim that every listed consumer already uses the shared primitive. A screen-local implementation is migrated only when source inspection confirms matching semantics, state ownership and behavior. Exact file/line evidence is maintained in [UNIFIED_COMPONENT_CALLSITE_INVENTORY.md](./UNIFIED_COMPONENT_CALLSITE_INVENTORY.md).

## 4. Screen-specific patterns that remain local

| Pattern | Why it remains specialized | Visual alignment allowed |
|---|---|---|
| Map canvas, zoom, markers and gestures | spatial interaction and pointer/touch contract | semantic colors, focus/selection clarity where current geometry allows |
| Territory banner and reward overlay | user/territory imagery and custom composition | title contrast, overlay readability, restrained effects |
| Screenshot gallery and lightbox | media navigation, swipe/zoom and moderation actions | image border, focus, modal surface language |
| Residents trigger and residents modal | opens a modal, not a disclosure group | action typography and modal surface recipe |
| Event date/time wheel | four-column wheel/listbox behavior | typography, selected/focus distinction, tokenized colors |
| Event create disclosure | separate state and form lifecycle from ProfileDisclosure | align border, surface, chevron and focus treatment only |
| Event cards and inline editor | domain-specific expanded/edit state | shared surface and action recipes where contracts match |
| Visual catalog cards/artwork | two-column product-like grid with artwork as focal content | semantic action recipes, typography and quiet surfaces |
| Tag/color chips | custom multi-filter and color-selection semantics | selected/focus color language, not Segmented replacement |
| Treasury fixed-width action | existing screen-specific fixed geometry | semantic variant and typography only |
| Compact admin icon controls | local dimensions and dense management rows | accessible names, semantic danger/neutral/primary recipes |

## 5. Cross-screen decisions to keep consistent

### 5.1 Ratings and currency

- Curator / inspector rating remains mint.
- Community / player rating remains violet.
- Gem currency remains protected cyan.
- ScoreBadge is not a currency indicator.
- Numeric formatting and existing rating positions remain unchanged.

### 5.2 Action semantics

- Primary = main ordinary action.
- Neutral = secondary / navigation / alternative.
- Success = positive or confirmatory operation.
- Danger = destructive operation.
- Ghost = low-emphasis action.
- Create/save should not inherit warning merely because a warning token was used in a caller; warning and success currently alias mint in Vox.
- Any proposed change to an existing action variant must preserve action consequence and be listed as a design decision before code migration.

### 5.3 Surface hierarchy

- Base = independent content group.
- Raised = nested control/subgroup.
- Elevated = actual higher layer/overlay.
- Do not card-wrap every div or nested row.
- Transparent embedded groups remain valid and must not be forced into SurfaceCard.

### 5.4 Choice and disclosure

- Segmented is for mutually exclusive values only.
- Navigation, wheel, chips, switches and actions are not interchangeable with Segmented.
- ProfileDisclosure and Events create disclosure remain separate components because their state and form lifecycle differ.
- Visual alignment does not imply implementation replacement.

### 5.5 Authored content

- MinecraftText keeps user-authored colors, formatting and whitespace.
- User artwork, map imagery and catalog visuals remain content-first.
- Theme chrome must not recolor authored content.

## 6. Open design decisions — do not silently implement

Точные подтверждённые source-контексты и уточнённый статус этих вопросов приведены в [Call-site Inventory §5](./UNIFIED_COMPONENT_CALLSITE_INVENTORY.md#5-open-design-decisions--exact-status). Donation и Visual create/save сейчас не являются consumers общего Button primitive; их нельзя описывать как ошибочные варианты Button.

| Decision | Current direction | Status |
|---|---|---|
| Territory Page donation action recipe | Source already uses the primary action token for the donate CTA | Direction confirmed; preserve current treatment and geometry |
| Visual create/save action recipe | Source uses warning token (rendered mint in Vox); Core Screen 04 recommends primary violet | Semantic direction = primary; local switch blocked until the primary foreground contrast (currently 4.23:1 white/violet) is resolved centrally |
| Compact admin hit areas | Preserve visible geometry; assess accessible hit target without moving neighboring elements | Runtime/device evidence required |
| Shared modal primitive | Align modal surface/scrim/scroll/focus rules; do not create/replace a shared implementation without a separate contract | Not part of current primitive family |
| Local card migration | Only where meaning and surface hierarchy match | Consumer-by-consumer review |

## 7. Recommended design-to-implementation order

1. Finalize family specifications and resolve open semantic decisions.
2. Reconcile all five Core Screen visual specs against this mapping.
3. Produce a final shared-vs-local consumer inventory, including exact source call sites.
4. Capture approved E3/E4 baseline and complete E5 Telegram WebView/TalkBack QA after isolated QA gates are implemented.
5. Implement one bounded component family per PR, starting with the highest reuse and lowest semantic risk.
6. Re-check each affected screen and role state; no mass migration.

## 8. Acceptance criteria

- [ ] Every shared primitive has one canonical semantic contract.
- [ ] Every Core Screen consumer is classified as shared, local-aligned or specialized.
- [ ] No specialized control is replaced solely for visual similarity.
- [ ] Open variant decisions are explicitly resolved before implementation.
- [ ] Screen-specific geometry and exceptions are recorded.
- [ ] All seven family specs agree with Visual Canon and theme tokens.
- [ ] No new UI structure, element, section, menu or navigation is introduced.
- [ ] No application behavior, state, role, permission, API or data contract is changed.

## 9. Implementation boundary

This mapping is documentation only. It does not modify app code, CSS, theme tokens, API, Worker, D1, permissions, roles, financial logic or production data. Code migration remains gated by the isolated QA runtime, baseline capture and manual Telegram WebView/accessibility evidence described in QA-7.
