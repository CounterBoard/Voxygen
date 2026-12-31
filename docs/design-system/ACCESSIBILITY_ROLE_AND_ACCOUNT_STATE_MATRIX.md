# Accessibility Role and Account-State Matrix

**Дата:** 30 декабря 2026 года  
**Статус:** source-level role/state audit; E4/E5 execution pending.  
**Purpose:** ensure that role-dependent and account-dependent UI remains understandable and operable without changing authorization or feature availability.

## 1. Reviewed source snapshot

| Source | Blob SHA | Evidence |
|---|---|---|
| `src/App.jsx` | `f92deec09c14ed274e9ee5a40a0e9fe1151bc32d` | profile role gates, main-inspector panels, manager/read-only profile, treasury visibility |
| `src/features/profile/useTelegramProfile.js` | `37f3b617f9d06e543ca84b2136443e5403fa1771` | role initialization and verified/pending/rejected/empty profile states |
| `src/features/territory-management/CityManagementProfile.jsx` | `ce2443809a7b65c9d2cfda93d5d54ca7818ccd74` | main-inspector mode, read-only mode, owner/member actions and leave flow |
| `src/features/admin-tools/ManagedUsersPanel.jsx` | `365611b370b76140b1ba99dddbfd2a22bd3755d2` | admin user list, add/edit/delete and confirmations |
| `src/features/admin-tools/ManagedInspectorsPanel.jsx` | `e22023b547fc416bba7d75dd41e962634dc882ca` | inspector list, add/remove and loading |
| `src/features/territory-management/MainInspectorGovernmentAppearancePanel.jsx` | `1a24868a55a6546f4e0254c8782b3e4972b3361e` | main-inspector government appearance |
| `src/features/territory-details/TerritoryDetail.jsx` | `a73dea49a2dc10478deea45ba3aa0e4bcf29f9ec` | role-dependent rating and territory actions |
| `bot/src/features/territories/membership-service.js` | `aebf3960211b14e19a811f0494fda586631b9377` | server-side manager/member authorization and state-changing workflows |

The source snapshot is pinned to the reviewed main-branch blobs. Re-fetch before implementation because main may advance.

## 2. Role and account-state model visible in source

The profile hook initializes role to `user`, then sets it from a successful `/api/me` response (`data.role || 'user'`). It distinguishes verified nickname, pending nickname, rejected nickname, missing nickname, profile load error and identity change. Inspector and main-inspector roles are treated as verified even when there is no separate profile payload.

The profile screen derives:
- `isInspector` for `inspector` and `main_inspector`;
- `isMainInspector` for `main_inspector`;
- manager territory access from the set of territory IDs returned in the manager list;
- read-only territory presentation when the current user is not a manager of that territory.

Do not collapse these into one generic “admin” state. Role, nickname verification, membership and manager relationship are separate dimensions.

## 3. UI exposure matrix

| Fixture | Source-level presentation | E4/E5 requirement |
|---|---|---|
| Ordinary user, nickname missing | Nickname claim field and submit action; profile inventory; territory-specific treasury appears only for non-inspector roles. | Verify claim field name, validation/error announcement, pending transition and absence of privileged actions. |
| Ordinary user, nickname pending | Pending status is shown; nickname claim flow is not shown when profile is already pending. | Verify pending status is announced and user can identify next step without being offered duplicate claim. |
| Ordinary user, nickname rejected | Rejected nickname is not shown as current profile nickname; hook returns to nickname-needed state. | Verify current accessible name does not expose rejected value as active identity and resubmission path is clear. |
| Verified ordinary user | Profile identity, inventory, manager/read-only territory panels based on actual relationship, and treasury for associated territories. | Verify each territory is announced with its relationship; read-only content is not falsely exposed as editable. |
| Territory manager/founder | For their territory, `readOnly=false`; management controls include roster, recruitment, appearance and inspector-rating request, subject to component state. | Verify manager can distinguish own territory and each action/target; confirm disabled/pending/error states and no accidental member-only control. |
| Territory member, not manager | `readOnly=true`; name/additional info/recruitment become read-only; manager editing controls are omitted; Leave territory remains available. | Verify read-only values remain discoverable in accessibility tree despite `tabIndex=-1`/pointer suppression on certain fields; leave action remains reachable and clearly scoped. |
| Inspector | Inspector badge; no ordinary nickname claim flow; profile inventory remains; treasury is not rendered by the non-inspector condition; rating permission differs from ordinary user. | Verify role announcement and changed task set; ensure hidden treasury/admin controls are absent, not merely visually obscured. |
| Main inspector | Global settings, main-inspector award manager, government appearance, admin user/inspector/diagnostics panels and special territory-management mode. | Verify each privileged region's heading, boundaries, accessible order and action labels; do not make privileged actions reachable to other roles. |
| Main-inspector territory management | Special `mainInspectorMode` path uses admin territory-management endpoint and shows roster controls; it is not the same as the normal manager read-only presentation. | Verify the correct role fixture, distinct action set, and accessible labels for promote/demote/remove. |
| Profile loading/error | Initial role defaults to user until successful response; last-known profile can remain while an error is exposed. | Test slow first load, failed first load, refresh failure after prior success and identity switch; avoid announcing a transient default role as confirmed. |
| No associated territory | No territory management/treasury panels for absent relationships; main-inspector panels can remain globally available. | Verify useful empty context and that no dead-end disclosure or unexplained blank region is exposed. |

## 4. Source-backed accessibility risks to verify

### A11Y-ROLE-01 — transient default role during profile load (P1 verification)
The hook initializes role to `user` before `/api/me` succeeds. The profile screen may therefore briefly render user-level conditions while the profile is loading. Whether this is perceptible or exposes misleading controls depends on the surrounding loading/render lifecycle and must be tested with delayed synthetic responses.

**E4/E5:** delayed first response, successful main-inspector/inspector response, failed first response, identity change while screen remains mounted. Capture tree before/after and confirm no privileged controls are exposed based on an unconfirmed role.

### A11Y-ROLE-02 — read-only fields removed from keyboard sequence (P1 verification)
In normal non-manager territory presentation, some read-only inputs are assigned `tabIndex=-1` and `pointerEvents:none`; the recruitment textarea is similarly read-only. This may be intentional to avoid editing, but the displayed content must remain available to screen readers and be understandable as read-only.

**E4/E5:** compare accessibility tree and swipe navigation for manager vs member; verify value text is discoverable, not announced as editable, and no content is lost.

### A11Y-ROLE-03 — context-poor repeated roster actions (P1 verification)
Main-inspector roster rows contain repeated “Удалить из города” accessible names; the action's target is only inferable from adjacent row content. Some promote/demote buttons have visible text but their target context is likewise adjacent.

**E4/E5:** confirm TalkBack's reading order reliably associates each action with the correct person's nickname/ID. Do not rely solely on visual proximity.

### A11Y-ROLE-04 — inspector management icon action (P1 verification)
The inspector delete button in `ManagedInspectorsPanel` contains only an icon and no explicit `aria-label` or title in the reviewed source.

**E4/E5:** confirm computed accessible name; test confirm/cancel, list refresh, focus after removal and errors. A generic unnamed button is not acceptable if confirmed in the accessibility tree.

### A11Y-ROLE-05 — user management icon actions (P1 verification)
Managed user edit/delete buttons use title attributes and icon-only content without explicit `aria-label`. Verify browser/WebView accessible-name computation and target association; do not assume title is consistently announced.

**E4/E5:** record computed name, row context, confirm prompt announcement and focus after list refresh.

### A11Y-ROLE-06 — role-specific errors and outcomes (P1/P2)
Some role-sensitive actions surface errors through plain containers or shared toast; the main-inspector and city-management flows need a per-action announcement trace.

**E4/E5:** test unauthorized, stale membership, manager change, remove/promote/demote, invite, recruitment and admin user/inspector operations using synthetic role fixtures. Verify the server's 403/404/409 response is announced once and the user retains a useful focus target.

### A11Y-ROLE-07 — hidden vs disabled controls (P2 verification)
Different role states intentionally omit controls, while other states render disabled controls. Confirm the accessibility tree does not expose visually hidden or unavailable privileged actions, and that disabled reasons are understandable where controls remain present.

## 5. E4 role-fixture matrix

Use isolated synthetic accounts and territory relationships only:

| Fixture ID | Role | Nickname state | Territory relationship | Expected task set |
|---|---|---|---|---|
| R-01 | user | none | no territory | nickname claim, public navigation |
| R-02 | user | pending | no territory | pending status, no duplicate claim |
| R-03 | user | rejected | no territory | corrected nickname claim |
| R-04 | user | verified | member only | read-only territory, leave |
| R-05 | user | verified | manager/founder | management, roster, recruitment, rating request |
| R-06 | inspector | verified | no territory | inspector profile and rating capabilities; no ordinary treasury |
| R-07 | main_inspector | verified | global admin | global settings, award/government panels, user/inspector admin |
| R-08 | main_inspector | verified | territory admin mode | privileged roster and appearance workflows |
| R-09 | user | prior verified | membership removed during refresh | stale relationship disappears; no stale privileged actions |
| R-10 | any | load pending/error | any | no unconfirmed role-based task exposure |

For each fixture capture accessible tree, tab/swipe order, accessible names/states, focus before/after action, visible and hidden control set, API response class, and role relationship. Never use real Telegram IDs or production data.

## 6. E5 TalkBack execution

For each fixture:
1. open Profile and wait through initial load;
2. traverse all role-dependent sections with TalkBack swipe navigation;
3. activate headings/disclosures and confirm expanded state;
4. verify every privileged action is absent or reachable only for the authorized fixture;
5. verify member read-only values and leave action;
6. perform one safe synthetic mutation (or deny-path test) and capture announcement/focus;
7. background/foreground Telegram to trigger profile/relationship refresh;
8. verify stale controls disappear and focus remains meaningful;
9. repeat after identity-generation change using synthetic identity only.

Record device/Android, Telegram/WebView and TalkBack versions, fixture ID, source commit, spoken transcript, tree export/screenshot, reproduction steps and result.

## 7. Authorization boundary

Client-side conditional rendering is not an authorization control. The Worker/service remains authoritative and must reject unauthorized requests. The reviewed membership service explicitly checks manager/member relationships and returns 403/404 for several invalid operations; these outcomes must remain unchanged.

Accessibility work must not:
- expose privileged controls to improve discoverability;
- change role assignment, manager/member relationships, verification, permissions or endpoint authorization;
- change what a user can do or the visibility of role-gated features;
- weaken server-side checks or rely on hidden controls as security.

## 8. Positive patterns to preserve

- Main-inspector global settings and profile settings are native buttons with explicit accessible names and 44 × 44 CSS px source geometry.
- Main-inspector award inventory controls expose `aria-label` and `aria-pressed`.
- Resident-add control has an explicit accessible name and 44 × 44 CSS px source geometry.
- Read-only/manager separation is explicit in the component contract.
- Role is set from successful profile API data; errors do not intentionally fall through to nickname claim state.
- Server membership service validates manager/member relationships independently of frontend visibility.

## 9. Non-negotiable constraints

Preserve existing role model, feature availability, access permissions, account lifecycle, business behavior, screen structure, DOM order, placement and visible geometry. No change to application code, CSS, Worker, API, database, role fixtures in production, workflows or live data is included. Any remediation requires a separately scoped proposal and explicit approval.

## 10. Current status

Source role/state audit recorded. E4 role fixtures and E5 Telegram Android WebView/TalkBack runs **not executed**. No runtime accessibility defect is declared confirmed by this document. Visual implementation gate remains **BLOCKED**.
