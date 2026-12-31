# Visual inventory, equipment and lifecycle audit

**Review type:** source-level lifecycle audit; documentation only  
**Source baseline:** repository main  
**Scope:** personal ownership, territory treasury ownership, city inventory aggregation, marker selection/equipment, removal and territory membership changes, catalog soft deletion, and achievement-issued visual history.

## Executive summary

The repository has a clear ownership split:
- \`user_items\` represents a Telegram user's personal visual ownership and is independent of territory membership.
- \`city_items\` represents territory-owned inventory, acquired through treasury purchases or achievement grants.
- \`city_customization.marker_item_id\` stores the territory's currently equipped marker separately from inventory ownership.

Several lifecycle protections are already present:
- marker selection validates active catalog status, the marker tag, ordinary/government compatibility, and ownership or current territory affiliation;
- resident removal and voluntary departure invoke equipment reconciliation;
- deleting a catalog visual clears matching equipped markers, removes territory-owned inventory rows, and soft-deactivates the catalog item in one D1 batch;
- territory deletion removes city inventory and city appearance state, while personal ownership is not transferred or removed by territory membership changes.

The audit found two concrete UI/data-contract gaps and one behavior requiring explicit product confirmation:
1. City inventory queries do not filter inactive catalog items. A personally owned visual that has been soft-deleted from the catalog can remain visible as an available marker in a territory, although the equip endpoint rejects it.
2. The marker inventory exposes selecting an item but no explicit “clear marker” action. Clicking the already equipped marker is a no-op; the API accepts a null marker, but the catalog loader automatically selects the first eligible marker when the stored marker is empty.
3. Marker selection updates the UI optimistically and queues writes. A failed earlier selection can still leave an error message after a later queued selection succeeds; the final server state is reloaded, but feedback may describe an earlier failed step rather than the final state.

These are source-confirmed behaviors / candidates, not runtime-confirmed defects.

## 1. Ownership model and provenance

The schema separates personal and territory inventory:
- \`user_items\` primary key: (\`telegram_id\`, \`item_id\`); stores \`acquired_at\` and \`source\`.
- \`city_items\` primary key: (\`territory_id\`, \`item_id\`); stores \`acquired_at\` and \`source\`; territory deletion cascades its rows.
- \`city_customization.marker_item_id\` stores the equipped marker independently from either inventory table.

A personal purchase writes \`user_items\` with source \`purchase\`. A treasury purchase writes \`city_items\` with source \`treasury_purchase\`. Achievement issuance also uses territory inventory and is separately tracked by \`achievement_awards\`.

Consequences:
- leaving or being removed from a territory does not delete personal \`user_items\`;
- the departed user's personal item remains in their own collection and can still be used in other eligible territories;
- the departed user is no longer part of that territory's eligible personal-inventory pool;
- territory-owned \`city_items\` remain with the territory when its roster or owner changes;
- deleting the territory removes its \`city_items\` and \`city_customization\` rows, but does not delete members' personal \`user_items\`.

This separation is intentional and should be preserved. Do not convert a territory exit into personal item deletion, refund, or transfer of ownership.

## 2. Marker selection and authorization

The city appearance endpoint accepts \`markerItemId\`; a non-null value is validated before persistence:
- the visual must exist and be active;
- it must have the exact \`метка\` tag (category or comma-separated tags; case-insensitive);
- an ordinary territory cannot equip a government-only visual;
- the item must be in the territory's \`city_items\`, or personally owned by the current manager, a current member, or the territory owner;
- only an authorized territory manager can change ordinary territory appearance; government appearance is restricted to the main inspector and does not expose marker selection.

The persisted update rechecks that the territory is approved, the acting user remains verified, has a nickname, is not under an account-deletion lock, and still has the required owner/manager authority. A lost permission race returns 403 instead of silently saving.

The marker is not a personal equip slot. It is territory state, and its eligibility can depend on current roster membership.

## 3. Current marker, automatic selection and clearing

The visual equipment service validates an existing marker against:
- active catalog status;
- marker tag;
- ordinary versus government marker type;
- current city-owned or current roster personal ownership.

If invalid, it clears the marker and, for ordinary territories, chooses the earliest eligible active marker from city inventory and current members'/managers' personal inventory. Ordering is deterministic by acquisition time, catalog sort order, then item ID. Government territories do not borrow ordinary resident inventory.

The catalog endpoint calls first-marker initialization only when \`marker_item_id\` is null. The territory profile UI's \`InventoryGrid\` renders each available marker as a button and calls \`onEquip(item.item_id)\`. The handler returns immediately when the requested item ID is already equipped. No UI control sends null to clear the marker.

### A11Y-INV-01 — P2: no explicit clear-marker interaction

The API supports clearing by sending \`markerItemId: null\`, but the current inventory grid offers only item IDs. Pressing the currently equipped marker again is a no-op. Even if the API is called directly to clear it, a subsequent full catalog load can auto-select the first eligible marker.

This may be intentional if every ordinary territory must always have a marker when one is available. The product contract should explicitly decide whether “no marker” is a supported state or whether the marker is mandatory. Do not add a clear button or change auto-selection until that policy is approved.

**Required test:** verify no-marker behavior when inventory is empty, when one or more eligible markers exist, after explicit null update, and after a subsequent catalog load. Confirm the intended public-territory behavior.

## 4. Personal inventory and territory inventory views

The personal inventory path builds \`myItems\` by joining personal ownership rows against the active visible catalog item map. Inactive/deleted catalog items are therefore omitted from the personal inventory UI.

The territory inventory path is different:
- catalog service queries \`city_items\` and current managers'/members' \`user_items\`;
- those queries join \`customization_items\` but do not constrain \`i.active=1\`;
- city appearance service's \`availableMarkers\` queries have the same missing active predicate;
- the territory profile filters the returned inventory by the \`метка\` tag and renders the result as selectable inventory buttons.

### A11Y-INV-02 — P2: inactive catalog visuals remain in territory inventory

The admin delete path soft-deactivates the catalog row (\`active=0\`) and deliberately does not delete personal \`user_items\` ownership. It deletes territory-owned \`city_items\` and clears any matching equipped marker. However, if a current territory member or manager personally owns that same item, the city inventory query still returns it because it does not filter inactive catalog rows.

The tile can consequently remain visible in the territory marker picker. Selecting it is rejected by the server's active-item validation (the user receives an error), so the inventory display and server eligibility disagree.

This is not a reason to delete the user's personal ownership row. Keep ownership history and personal collection semantics intact; exclude inactive catalog items from the territory's *available equipment* projection, or otherwise represent them as unavailable without offering an equip action. Any implementation proposal must preserve layout and existing ownership data.

**Required test:** create a user-owned marker, include its owner as a territory member/manager, soft-delete the catalog item, and reload both catalog and city appearance data. Personal ownership record remains; personal active inventory omits it; territory available-marker picker does not offer it; stored marker is cleared or reconciled.

## 5. Membership changes and marker recovery

The resident service invokes \`reconcileTerritoryVisualEquipment\` after:
- a manager removes a resident;
- a resident voluntarily leaves;
- main-inspector roster actions remove or demote a manager/resident.

The reconciliation checks whether the current marker remains usable by the territory. If the personal owner is no longer a member/manager/owner and the item is not city-owned, it clears that marker. It then attempts a fallback using the earliest active city-owned achievement marker. The next full catalog initialization can select the earliest eligible marker from the wider city + current roster inventory.

This preserves the personal item while preventing the departed person's personal inventory from remaining a valid source for that territory's marker.

### A11Y-INV-03 — P2: optimistic marker feedback can outlive a failed queued mutation

The UI updates \`equippedMarkerItemId\` and displays “Метка города обновлена” before the network request completes. Mutations are serialized through a promise queue. When the queue drains, the UI reloads authoritative inventory and then displays the last collected error if any earlier queued mutation failed.

If the first queued selection fails but a later selection succeeds, the authoritative reload can show the later marker correctly while the old failure is still surfaced as the current error. The initial success notice is also shown before server confirmation.

**Required test:** queue two rapid marker selections; force the first request to fail and the second to succeed. Verify the final selected marker matches server state and the UI does not leave contradictory success/error feedback. Repeat with the last request failing and with offline interruption.

## 6. Catalog edit, soft deletion and territory deletion

Editing an item updates its metadata, tags, government marker flag and price, then reconciles territories currently using that item as a marker. A tag change away from \`метка\`, deactivation/type mismatch, or loss of eligibility should clear or replace the marker. When an item is changed to government-only, the service also reconciles ordinary territories; government visuals are synchronized to government territories.

Deleting an item:
1. records affected territories currently using it;
2. clears the marker reference;
3. deletes matching \`city_items\` rows;
4. sets \`customization_items.active=0\`;
5. reconciles affected territories;
6. preserves \`achievement_awards\` history so deleting a visual does not re-trigger an old achievement notification.

The catalog delete is a soft delete, not a physical delete. It does not delete \`user_items\` or issue a refund. This distinction is important: the personal item history remains, but the inactive item must no longer be offered as active territory equipment (A11Y-INV-02).

Territory deletion separately removes \`city_items\`, \`city_customization\`, and the territory row in its cleanup batch. The \`city_items\` foreign key also declares territory cascade deletion. Personal inventory remains tied to the user's Telegram identity.

## 7. Existing tests and evidence limits

Reviewed:
- \`tests/visual-equipment-service.test.js\`: tag matching, existing eligible marker preservation, clearing an invalid marker, deterministic first-marker selection, government marker isolation, and fallback to achievement markers.
- \`tests/customization-admin-service.test.js\`: visual editing reconciliation, visibility validation, and catalog deletion clearing marker references, deleting city inventory, soft-deactivating the catalog item, reconciling affected territories, and preserving achievement award history.
- \`tests/customization-ui.test.js\`: source-text contracts for extracted customization screen, account scopes and visual palette; it does not mount the territory inventory UI or simulate equipment interactions.

The reviewed service tests use harnesses/mocked D1; they do not prove Cloudflare D1 concurrency or Telegram Android WebView behavior. No browser component test, disposable Cloudflare D1 lifecycle test, or Telegram Android WebView / TalkBack equipment test was executed during this audit.

## 8. Required acceptance matrix

### E3 / E4
- Personal purchase remains in \`user_items\` after territory exit, removal, manager demotion and ownership replacement; it is not refunded or transferred.
- Treasury / achievement inventory remains in \`city_items\` through roster and owner changes, and is removed only with the territory or explicit catalog deletion policy.
- Ordinary territory can equip only active ordinary marker-tagged visuals owned by the city or a current manager/member/owner.
- Government territory uses only active government marker visuals and never borrows ordinary personal inventory.
- Resident departure/removal clears a marker whose only eligibility was that resident's personal ownership; next eligible marker is selected according to the documented fallback order.
- Manager/member role transitions preserve access where the user remains an eligible member/manager/owner.
- Soft deletion clears active marker references and city-owned inventory, preserves personal ownership rows and achievement history, and does not expose inactive personal items in territory equipment selection.
- Editing marker tag/type reconciles affected territories without leaving an invalid equipped marker.
- Explicit null marker behavior is tested against the approved product policy; automatic first-marker initialization is deterministic.
- Rapid marker selections, request failures and offline recovery converge to authoritative server state without contradictory notices.

### E5 — Telegram Android WebView
Repeat critical equip, roster-removal, soft-delete and recovery journeys in Telegram Android WebView with TalkBack, slow/offline network, app background/foreground and relaunch. Capture the selected marker, roster eligibility, response, and final D1 rows independently.

## 9. Source snapshot

| Source | SHA |
|---|---|
| src/App.jsx | f92deec09c14ed274e9ee5a40a0e9fe1151bc32d |
| src/features/territory-management/CityManagementProfile.jsx | ce2443809a7b65c9d2cfda93d5d54ca7818ccd74 |
| src/features/customization/CustomizationScreen.jsx | 4b3b37c6f603090e5f86dc4ed9cebe08da2755bf |
| bot/src/features/customization/catalog-service.js | b712a61d7ef4216556cc889cb29de314f0ca1e37 |
| bot/src/features/customization/city-appearance-service.js | a6fe0b09531e5c2c4121bfb1e022e33868287652 |
| bot/src/features/customization/visual-equipment-service.js | 9d6f9ea321c72c58ff1a39712f4acb05ca768af6 |
| bot/src/features/customization/admin-service.js | e3de947754e06d051233da895937ed0c6c7fa7df |
| bot/src/features/territories/membership-service.js | aebf3960211b14e19a811f0494fda586631b9377 |
| bot/src/features/territories/administration-service.js | 18a25f3e93cd4238980241347120fa44f68166eb |
| bot/src/db/migrations/world-schema.js | 2d657e0dacead52b05b17a61c1bb6e9f7895e465 |
| tests/visual-equipment-service.test.js | 5811ed9618d6e1c16cfd0e27336e983f925a7014 |
| tests/customization-admin-service.test.js | 6a6027f28e3d65d0f4cf883211caabe19cbbb63f |
| tests/customization-ui.test.js | a59a60aa6c9808693161173cdf55b763b09e84eb |

## 10. Scope and implementation gate

This audit records source behavior and acceptance requirements only. It does not authorize deleting personal ownership rows, adding refunds/transfers, changing territory eligibility, changing auto-marker selection, adding a clear-marker control, changing catalog soft-delete semantics, altering achievement history, or changing the existing interface layout.

Preserve current ownership provenance, role permissions, territory membership semantics, city marker state model, and screen geometry until a separate implementation proposal is reviewed and approved. No application code, CSS, API, Worker, database schema, production inventory, live territory, or user account was changed. E3/E4 and E5 evidence remain pending.