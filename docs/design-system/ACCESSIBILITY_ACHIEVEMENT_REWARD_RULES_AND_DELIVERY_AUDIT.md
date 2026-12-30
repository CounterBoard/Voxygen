# Achievement reward rules, evaluation triggers and delivery audit

**Review type:** source-level lifecycle audit; documentation only  
**Source baseline:** current `main` snapshot inspected 30 December 2026  
**Scope:** achievement criteria, progress sources, evaluation triggers, city inventory delivery, award ledger, replay/recovery, notification, catalog edits and deletion.

## Executive summary

Achievement-enabled visuals intentionally have two acquisition paths: a territory can earn the visual by meeting its configured achievement requirements, and it can also purchase the same visual through the normal catalog flow. This is an intentional Voxygen economy rule, not a defect. The achievement flag does not mean “purchase disabled”; this audit does not recommend changing that mechanic.

The source implements a repeatable, territory-scoped award evaluator with a persistent unique award ledger. The principal guarantees are:
- only approved territories with a positive founder/owner Telegram ID are evaluated;
- all configured, non-empty thresholds must be met together; a zero threshold is valid;
- a reward is inserted into `city_items` with source `achievement`;
- `achievement_awards(territory_id,item_id)` has a composite primary key and award insertion uses `INSERT OR IGNORE`;
- re-evaluation can restore a missing city-inventory row without creating another award record or sending another award notification;
- visual-count achievements can chain in the same evaluation through repeated passes;
- notification failure is best-effort and does not roll back an earned visual.

## 1. Criteria and progress semantics

The evaluator reads active catalog items with `achievement_enabled=1`. Supported thresholds are:
- residents: distinct people in the territory's resident, manager and owner sets;
- gems: cumulative `gem_spend_log.amount` attributed to the territory, not current balance;
- inspector score and player score: current calculated territory scores (`curator` and `community`);
- screenshots: approved screenshots in the territory;
- comments: comments in the territory;
- visuals: distinct active catalog items in that territory's `city_items`.

Empty/null criteria are ignored; at least one criterion must be configured by the admin service. All configured criteria are conjunctive (AND), and each actual value must be greater than or equal to its threshold. Numeric parsing rejects negative values, non-integers for count thresholds, and score values outside 0–10. Zero is accepted.

Personal inventory is not counted toward the territory visual-count threshold. A personal purchase can still contribute to a territory's gem-spend progress when the purchase service attributes that spend to a territory; the spend journal is written only for a positive purchase amount with an attributed territory.

## 2. Evaluation and trigger map

The evaluator is wired into the Worker and invoked from multiple lifecycle paths observed in source:
- creation of an already-approved territory and approval of a territory, when an owner is present;
- resident/manager demotion or removal, after roster/equipment reconciliation;
- visual purchase, after the purchase and its inventory/balance batch have committed, when a territory can be attributed;
- creation or update of an achievement-enabled catalog visual, followed by a scan of approved territories;
- the main-inspector visual inventory grant flow;
- the main-inspector recheck endpoint, which iterates approved territories and aggregates checked/skipped/awarded/errors.

This is event-triggered evaluation plus an explicit administrative full recheck, not a continuously running background evaluator. The audit did not establish that every underlying metric mutation has its own immediate evaluation hook. The manual recheck is the explicit catch-up path.

## 3. Award delivery, replay and notification

For each qualifying item, the evaluator first performs `INSERT OR IGNORE` into `city_items` with source `achievement`. If a row is newly inserted, it requests first-marker initialization and repeats the evaluation loop so a newly earned visual can satisfy another visual-count threshold in the same run.

It then inserts `achievement_awards` using `INSERT OR IGNORE`. Only a newly inserted award row increments the returned `awarded` count and attempts the founder notification. The composite primary key prevents a repeated evaluation from recording the same territory/item award again. The separate inventory insert is deliberately self-healing: if the award record exists but the city inventory row is missing, a later evaluation restores inventory while suppressing a duplicate award notification.

The notification is attempted after the durable award/inventory writes and is wrapped in a catch. A delivery failure is logged and does not undo the award. Because the award ledger is inserted before notification, a failed notification is not automatically retried by the next evaluation. No durable notification-outbox/retry state is present in the inspected achievement service.

## 4. Catalog lifecycle and history

Admin creation and update validate achievement thresholds and automatically add/remove the “За достижение” category tag in step with the achievement-enabled flag. Enabling or updating an enabled achievement scans approved territories immediately. Disabling an achievement does not run that scan in the inspected update path.

The catalog's soft-delete flow (audited in the adjacent inventory lifecycle audit) deactivates the item and removes its city-inventory rows; the achievement ledger is retained. The achievement evaluator only considers active enabled catalog items, so a deactivated item is not newly granted. The retained award key prevents a later re-evaluation from treating the same territory/item pair as a first-time award if that item becomes eligible again. This preserves history but also means that changing an item's requirements does not reset a prior award.

The inspected schema creates `achievement_awards` with `PRIMARY KEY (territory_id,item_id)` and no declared foreign key or cascade in that table definition. This audit did not find an explicit achievement-ledger deletion in the reviewed paths. Territory deletion / long-term ledger retention should therefore be treated as a lifecycle policy question, not assumed to cascade.

## 5. Intentional dual acquisition path

An achievement-enabled visual remains in the normal catalog and may be purchased through the existing personal or territory-treasury purchase flow. The UI displays its normal price and purchase action; the purchase service performs the usual balance, authorization, catalog-state and idempotency checks. The purchase flow is not intended to be blocked by the achievement flag.

This is a deliberate alternative acquisition route and is not an accessibility, economy, or integrity finding. A purchase can also contribute to the territory's cumulative gem-spend criterion when its spend is attributed to that territory. Do not remove the price, hide the purchase action, add a confirmation step, or prohibit purchase without a separate product decision.

## 6. Confirmed strengths and verification gaps

**Source-confirmed strengths**
- conjunctive, threshold-based evaluation with validation;
- territory-scoped metric aggregation;
- unique award history key and idempotent insert semantics;
- multi-pass chaining for visual-count achievements;
- inventory self-repair when award history already exists;
- notification failure does not roll back committed rewards;
- authorized main-inspector full recheck with aggregate outcome reporting.

**Coverage gaps / candidates for isolated QA**
- existing `tests/achievement-service.test.js` covers payload validation, skipping territories without a founder, reward grants, chained visual thresholds, inventory repair with an existing award, recheck authorization/aggregation, and notification failure;
- the test harness is an in-memory SQL stub. It does not execute real D1/SQLite constraints, migrations, concurrent requests, or actual Worker composition;
- no reviewed test covers simultaneous evaluations racing for the same territory/item, catalog threshold changes after a previous award, disabling/deleting/reactivating an achievement item, territory deletion and award-ledger retention, or notification retry after a failed send;
- source inspection is not proof of actual Telegram delivery, D1 transaction/concurrency behavior, or Android WebView presentation.

## 7. Findings and disposition

No production behavior change is proposed. The dual purchase/achievement acquisition rule is explicitly classified as **intended behavior**.

The source-level lifecycle review does not justify changing reward thresholds, progress semantics, award history, notification policy, catalog availability, or territory inventory. The untested cases above are QA coverage candidates only; they are not confirmed defects and do not authorize implementation.

## 8. Source snapshot

- `bot/src/features/customization/achievements.js`: `75d32a243829564fb6cc13332e8fcfc4761d6e8d`
- `bot/src/features/customization/admin-service.js`: `e3de947754e06d051233da895937ed0c6c7fa7df`
- `bot/src/features/customization/purchase-service.js`: `76d4131ce4acb923a694a9cf5d3bb233d6c859cd`
- `bot/src/features/territories/membership-service.js`: `aebf3960211b14e19a811f0494fda586631b9377`
- `bot/src/features/territories/creation-service.js`: `963b2ea79e5a342ca899695d11b65e09bfc8b49e`
- `bot/src/features/territories/approval-service.js`: `c48e1c0008bd2e456146b03a7b9f8dd3e9cf15d6`
- `bot/src/features/customization/telegram-inventory.js`: `4b18b14f49b0d880b01e9b57f36fea927a43fcd2`
- `bot/src/db/migrations/world-schema.js`: `2d657e0dacead52b05b17a61c1bb6e9f7895e465`
- `tests/achievement-service.test.js`: `694ad3da790e1dc131b8cad7efa3276ebedce22d`

All conclusions above are source-level. No application code, CSS, API, Worker, database, production data, or live Telegram behavior was changed or exercised.
