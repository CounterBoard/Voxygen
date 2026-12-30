# Balance display and cross-screen refresh audit

**Review type:** source-level UI/API contract audit; documentation only  
**Source baseline:** repository \`main\`  
**Scope:** personal balance and territory treasury display in Profile, Visual, and territory donation modal; successful mutations, read-after-write refresh, loading/error presentation, and refresh event wiring.

## Executive summary

The reviewed balance UI has one confirmed cross-card freshness gap and several recoverability/presentation gaps:

1. Each \`TreasuryCard\` owns its own \`data\` state and fetches only on mount or when its territory / Telegram init data changes. A successful deposit updates only the card where it was initiated. Other treasury cards for the same user keep the previous \`personal_balance\`, even though that value is shared across territories.
2. On the first failed treasury read, both balances render as \`0\` because \`data\` is null and the JSX uses \`?? 0\`. The error appears below the numbers, but the displayed zeros are not confirmed balances.
3. The territory \`DonationModal\` silently swallows failure of its initial personal-balance read. The balance remains \`…\`, no loading/error/retry state is exposed, and the donate action remains enabled once an amount is entered. Server-side balance validation still protects the transaction.
4. A successful visual purchase returns the authoritative new balance from the Worker, but the client ignores \`d.balance\` and starts a second full-catalog GET without awaiting it. If that GET fails, the previously loaded balance remains in state while the user sees a generic catalog-load error; the successful purchase itself is not clearly distinguished from a failed refresh.
5. The custom \`voxygen:currency-changed\` event is not a shared balance store. \`CustomizationScreen\` listens for it, but \`TreasuryCard\` does not. The event is emitted by Profile / territory flows where the Visual screen is not mounted (the root renders one screen branch at a time), so it cannot synchronize the multiple Profile treasury cards.

The financial mutations remain server-authoritative and guarded by the previously audited transaction logic. These findings concern what the UI displays after a mutation or a failed read; they do not establish a balance corruption or duplicate-charge defect.

## 1. Display surfaces and data ownership

| Surface | Read source | Local state | Current refresh trigger |
|---|---|---|---|
| Profile treasury card | \`GET /api/treasury?territoryId=...\` | Per-\`TreasuryCard\` \`data\` state | Mount / territory ID / initData |
| Visual account header | \`GET /api/customization?account=...\` | \`CustomizationScreen.data\` | Mount / account scope / identity inputs |
| Visual balance-only refresh | \`GET /api/customization?lite=1&account=...\` | Merges into \`CustomizationScreen.data\` | \`voxygen:currency-changed\` event |
| Territory donation modal | \`GET /api/customization?lite=1\` | Modal-local \`balance\` state | Modal mount; local decrement from successful POST response |
| Visual purchase | \`POST /api/customization/purchase\` then full catalog GET | Visual screen data | Successful POST starts \`loadFull()\` |

The root application renders Profile, Visual, Events, or a selected Territory branch conditionally inside a screen-transition container keyed by screen / selected territory. These surfaces are not a single mounted shared balance context. The same personal balance can nevertheless be displayed by multiple \`TreasuryCard\` instances inside one Profile screen.

## 2. Confirmed findings

### A11Y-BAL-01 — P1: personal balance becomes stale across Profile treasury cards

\`ProfileScreen\` renders a \`TreasuryCard\` for each visible territory in both normal and accordion profile modes. Each card independently calls \`GET /api/treasury\` on mount and stores the response in its own state.

On a successful deposit, the initiating card calls \`setData(d)\` using the server response, which contains both the updated territory balance and the user's updated \`personal_balance\`. It then emits \`voxygen:currency-changed\`.

No \`TreasuryCard\` subscribes to that event. The only listener found is inside \`CustomizationScreen\`, which is not mounted while the Profile screen is active. Consequently, other territory cards currently on screen continue to display the old personal balance. The territory balance in each other card is also independently cached until that card is remounted/refetched.

**Impact:** users with multiple visible territories can see conflicting personal-balance values on one Profile screen after a deposit. The initiating card is correct; sibling cards are stale. This is a display consistency issue, not evidence that the underlying D1 balance is wrong.

### A11Y-BAL-02 — P2: initial treasury read failure is displayed as a zero balance

\`TreasuryCard\` initializes \`data\` to null and has no explicit initial loading state. Its balance labels render \`data?.balance ?? 0\` and \`data?.personal_balance ?? 0\`. If the first request fails, the error is displayed separately but both numeric values still appear as zero.

**Impact:** an unknown / unavailable balance is visually indistinguishable from a confirmed zero, even while the error message is present. The UI should not imply a known monetary value before a successful read.

### A11Y-BAL-03 — P2: donation modal has no visible initial-read failure or retry path

The modal's mount effect requests \`/api/customization?lite=1\`, but catches every error without setting an error or loading state. If the read fails or returns a non-success response, \`balance\` remains null and the UI continues showing \`…\`. The submit button is not disabled by that failed read; it is disabled only while submitting or when no amount is entered.

The donation POST is still validated server-side against the real balance, so this finding is about feedback and recoverability, not an authorization or overdraft bypass.

### A11Y-BAL-04 — P2: purchase success can be obscured by a failed follow-up catalog read

The purchase service returns \`{ ok: true, balance, accountScope }\` after the balance debit and inventory grant have committed. The Visual client checks \`r.ok\` / \`d.ok\`, ignores the returned \`d.balance\`, and invokes \`loadFull()\` without awaiting it.

If the POST succeeds but the subsequent full-catalog GET fails:
- the purchase remains committed on the server;
- the old \`data.balance\` remains in component state;
- \`loadFull\` sets a generic visual-load error;
- the purchase handler has already returned from its own success path and does not present a distinct “purchase committed, balance refresh failed” state.

A retry is protected by the server's ownership check for the same account/item, but the UI can leave the user uncertain whether the purchase completed and what the current balance is.

### A11Y-BAL-05 — P2: currency event is not an app-wide synchronization mechanism

The event has one subscriber: \`CustomizationScreen\`. Its emitters in the reviewed UI are the treasury deposit handler and the territory donation modal. Those emitters run in Profile / Territory branches while the Visual branch is unmounted. \`TreasuryCard\` has no subscriber, and the donation modal updates only its own local balance.

Therefore the event currently does not refresh sibling treasury cards and should not be treated as a shared account-state contract. A future synchronization change should define an explicit owner / refresh contract rather than adding ad-hoc event listeners without considering screen lifecycle and account scope.

## 3. Additional concurrency candidate

\`CustomizationScreen\` maintains separate request-generation refs for full catalog reads and lite balance reads. Each protects against older requests within its own class and validates the current account scope, but a full read and lite read for the same scope do not invalidate each other. If both are ever started concurrently, a slower full response can overwrite a newer balance merged by the lite response.

The currently identified UI event producers are in other conditionally rendered screens, so this audit does not claim that this cross-class race is reachable through the normal visible flow today. Keep it as a deterministic deferred-response test if a shared refresh path is introduced.

## 4. Existing test coverage and limits

Reviewed \`tests/customization-ui.test.js\`:
- it reads source files as text and asserts that full/lite endpoints, scope guards, request-generation refs, and the currency event name are present;
- it does not mount React components, simulate multiple treasury cards, force a failed initial treasury GET, or control response ordering between purchase POST and catalog GET.

Reviewed financial service tests separately establish service-level transaction behavior, but they do not test rendered balance freshness or user-visible recovery after read failures. No browser/component test or Telegram Android WebView run was performed for this audit.

## 5. Required QA cases

### Component / browser E3-E4
- Render a Profile with at least two visible territory treasury cards. Record the personal balance in both.
- Complete a deposit in card A. Verify card A and card B both converge to the same personal balance while only card A's treasury balance changes.
- Repeat with a deposit failure and with a successful POST whose response is lost / malformed at the client boundary; verify the UI does not claim an unconfirmed balance.
- Fail the initial \`GET /api/treasury\`; verify unknown balances are not rendered as confirmed zero and a usable retry is available.
- Fail the initial donation-modal lite read; verify the modal communicates that the balance could not be loaded and offers recovery without silently remaining at an ellipsis.
- Complete a visual purchase, then fail the follow-up full-catalog GET. Verify the committed purchase is distinguished from the failed refresh and the balance does not silently appear authoritative when stale.
- Switch between personal and territory treasury scopes while deliberately delaying full and lite responses; prove the latest accepted response belongs to the active scope and no older response overwrites it.
- Verify that currency refresh works after navigating between Profile, Territory and Visual, including Telegram WebView background / foreground and relaunch.
- Keep transaction correctness separate from display correctness: compare visible values to the synthetic D1 rows and response payloads.

### E5 — Telegram Android WebView
- Repeat multi-territory Profile deposit and donation flows with TalkBack.
- Test slow network, offline-after-commit, app background/foreground, and WebView relaunch.
- Capture the visible balance, API response, and synthetic D1 state independently.
- Confirm that no stale value is presented as current without an explicit stale/error indication.

## 6. Source snapshot

| Source | SHA |
|---|---|
| \`src/App.jsx\` | \`f92deec09c14ed274e9ee5a40a0e9fe1151bc32d\` |
| \`src/features/customization/CustomizationScreen.jsx\` | \`4b3b37c6f603090e5f86dc4ed9cebe08da2755bf\` |
| \`bot/src/features/treasury/service.js\` | \`5d175a0a1a0707f5d11ffdeefc607a3f755032c7\` |
| \`bot/src/features/customization/purchase-service.js\` | \`76d4131ce4acb923a694a9cf5d3bb233d6c859cd\` |
| \`bot/src/http/router.js\` | \`cd1823d38a8edc22e99f365c78283330a5654797\` |
| \`tests/customization-ui.test.js\` | \`a59a60aa6c9808693161173cdf55b763b09e84eb\` |

## 7. Scope and implementation gate

This audit records source-confirmed UI behavior and test requirements. It does not prescribe a layout change. Preserve the existing Profile / Visual / Territory structure, positions, ordering, account scopes, financial operation IDs, endpoint contracts, role restrictions, and server-side transaction behavior.

No React component, CSS, API, Worker, database schema, account data, role, permission, or production resource was changed. Do not implement a shared balance store, event-bus rewrite, optimistic balance mutation, or UI restructuring without a separate approved implementation plan. E3/E4 and E5 runtime evidence remain pending.