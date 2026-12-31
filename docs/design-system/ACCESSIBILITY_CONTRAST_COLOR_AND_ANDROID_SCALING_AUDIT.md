# Accessibility Audit: Contrast, Color Semantics and Android Scaling

**Дата:** 30 декабря 2026 года  
**Статус:** token/source analysis with reproducible color calculations; rendered component and physical-device verification pending.  
**Scope:** active theme token pairs, text hierarchy, status semantics, non-text boundaries, zoom/viewport, typography scaling, reduced motion and Android/Telegram WebView behavior.

## 1. Reviewed source snapshot

| Source | Blob SHA | Scope |
|---|---|---|
| `src/theme/theme-tokens.css` | `8cb5e372d9aa9e3282ab5f31077ca55a973c7369` | Vox color roles, recipes, typography and viewport tokens |
| `src/theme/app-shell.css` | `9cdd0c868404b45270ebcf4c428e72dd6dc20377` | typography, field focus, responsive and reduced-motion rules |
| `shared/theme-catalog.js` | `e32e6477f8e59aef8b3e727852e902e4c0f3e44b` | registered/active theme set |
| `docs/design-system/THEME_TOKEN_REFERENCE.md` | `335bbcddb035b56394a8c3af09606e7a0f1aa63d` | semantic token reference and default values |
| `docs/design-system/THEME_ARCHITECTURE.md` | `0c1c4ea65e9d596d989b1eed5de902c854d397f2` | theme packs, responsive typography and dynamic viewport |
| `docs/design-system/THEME_AUTHORING_GUIDE.md` | `b09ba46bc2310a696f951465f689b4981d42cc1b` | theme review requirements |
| `index.html` | `045d4776f85b202dcde2bde05c0ebc8cdf723a71` | viewport meta |
| `src/main.jsx` | `f419e3f90c89492ae9c4f220e11f62a7c95f7896` | theme CSS import |

Only one theme is currently registered and active: `vox`. Draft/future themes are not part of the current selectable production theme set. This audit therefore measures the current Vox baseline only.

## 2. Contrast calculation method

Opaque foreground/background pairs were calculated using the WCAG relative-luminance sRGB formula. Ratios below are exact to two decimals after calculation, but are **token-pair screening values**, not a rendered-page audit.

WCAG reference thresholds:
- normal text: 4.5:1;
- large text: 3:1;
- meaningful non-text component/state boundaries: 3:1 against adjacent colors.

Translucent backgrounds, shadows, gradients, images, overlays, anti-aliasing and per-component inline overrides are not represented in the simple pair calculations. Those require computed-color sampling in the rendered WebView.

### 2.1 Opaque text tokens against the three surface tokens

| Foreground | Surface `#12151D` | Raised `#171B24` | Elevated `#1D2230` | Initial interpretation |
|---|---:|---:|---:|---|
| Primary `#F7F8FC` | 17.20:1 | 16.24:1 | 14.95:1 | Passes text thresholds |
| Secondary `#B5BBCB` | 9.50:1 | 8.97:1 | 8.26:1 | Passes text thresholds |
| Muted `#7F879A` | 5.07:1 | 4.79:1 | 4.41:1 | Below normal-text threshold on elevated surface |
| Subtle `#636B7E` | 3.42:1 | 3.23:1 | 2.97:1 | Fails normal text; just below large-text threshold on elevated surface |

### 2.2 Action and status pairs

| Pair | Ratio | Initial interpretation |
|---|---:|---|
| White `#FFFFFF` on primary action `#8B5CF6` | 4.23:1 | Below 4.5:1 for normal-size button text |
| Primary accent `#8B5CF6` on surface `#12151D` | 4.31:1 | Below 4.5:1 for normal text/links |
| Primary accent `#8B5CF6` on raised surface `#171B24` | 4.07:1 | Below 4.5:1 |
| Primary accent `#8B5CF6` on elevated surface `#1D2230` | 3.75:1 | Below 4.5:1; passes large-text threshold only |
| Dark success foreground `#06120D` on mint `#41FFA7` | 14.62:1 | Passes text thresholds |
| Danger `#FF5D73` on surface `#12151D` | 6.14:1 | Passes text thresholds |
| Gem cyan `#38BDF8` on surface `#12151D` | 8.52:1 | Passes text thresholds |

### 2.3 Source-backed semantic concerns
- Warning token, warning foreground, soft surface, border and glow currently alias the success/mint roles. Warning and success therefore have identical color treatment in the active theme. This is a semantic distinction risk even if text labels/icons exist.
- The primary button recipe pairs white foreground with purple background; the opaque pair calculates to 4.23:1, below the normal-text 4.5:1 threshold.
- Primary accent text/links and primary badge foreground use the same purple role; its contrast is below 4.5:1 on all three base surface tokens.
- Subtle text is used as placeholder/subtle information and calculates below 3:1 on elevated surfaces. Verify every usage is genuinely decorative/disabled/non-essential; placeholders and required instructions remain meaningful text.
- Muted text is close to the threshold on elevated surfaces (4.41:1); rounding or actual compositing can affect marginal results.
- Borders use translucent gray at 12% and 22% opacity. Their effective contrast depends on the exact background and must be sampled after compositing; token opacity alone cannot certify non-text contrast.

These are audit findings, not authorization to change color tokens or component recipes.

## 3. Typography and scaling source findings

- Vox baseline defines body text at 15px, compact body at 14px, labels and technical text at 12px, controls at 13px, fields at 14px, and navigation labels at 10.5px.
- Narrow viewport breakpoint is 380px; it reduces headings and paragraph body text but does not establish a global text scaling mode.
- Most typography values are expressed in CSS px. No explicit `-webkit-text-size-adjust`, `text-size-adjust`, or application-level Android font-scale bridge was found in the reviewed files.
- The app uses `width=device-width, initial-scale=1.0, viewport-fit=cover`; it does not set `user-scalable=no` or `maximum-scale=1`. Pinch zoom is therefore not explicitly disabled by the viewport declaration.
- The app root uses `100vh` with `100dvh` enhancement. Modal safe height is upgraded to `100dvh` when supported.
- Existing responsive typography and modal viewport contracts are documented in THEME_ARCHITECTURE; these do not prove that Android system font size/display size changes propagate to every CSS-pixel text node.
- The source review did not establish full 200% text resizing, 320 CSS-pixel reflow, no-horizontal-scroll behavior, or absence of clipped/truncated content at enlarged font settings.

## 4. Reduced motion and high-contrast settings

### Positive source patterns
- Global `prefers-reduced-motion: reduce` rule shortens animation/transition duration, disables smooth scrolling and removes selected transforms.
- Segmented/main-tab indicators also disable transitions under reduced motion.
- `color-scheme: dark` is declared for the app root and document.
- Pinch zoom is not disabled in the viewport meta.

### Gaps to verify
- No explicit `prefers-contrast` handling was found in the reviewed CSS.
- No explicit `forced-colors` or `forced-color-adjust` handling was found.
- No app-level response to Android high-contrast text/system color settings was established.
- The presence of reduced-motion CSS does not prove that all JS-driven motion or embedded media animation is paused. Verify the award Lottie/sticker paths and map motion separately.
- High-contrast/forced-color modes may be unavailable or mapped differently in Telegram WebView; record actual platform support rather than assuming.

## 5. E4 deterministic browser and rendered-color matrix

Use isolated fixtures and capture computed styles for every core screen and modal:
1. sample primary/secondary/muted/subtle text on canvas, surface, raised, elevated, navigation and overlay backgrounds;
2. sample primary, success, warning, danger and info text/badge/button recipes;
3. sample primary/neutral/success/danger buttons, links, disabled controls, placeholders, field errors and focus indicators;
4. sample all border/focus/selection states against their actual adjacent rendered surfaces;
5. calculate contrast after alpha compositing and gradients, not from source alpha values alone;
6. verify warning and success are distinguishable without relying on color alone;
7. inspect images, screenshots and map overlays for text over imagery;
8. test viewport widths 320, 360, 380, 390 and 448 CSS px, plus a wide viewport;
9. test browser zoom/pinch at 200% and 400% where supported, and verify reflow/no loss of function;
10. capture overflow, clipping, ellipsis, overlapping labels, modal scroll and fixed navigation at each scale;
11. emulate reduced motion and verify animation/transition behavior;
12. emulate forced-colors/high contrast if supported and record unsupported combinations explicitly.

Record actual computed foreground/background colors, alpha-composited result, ratio, text size/weight, semantic role, screen/component, viewport, zoom, browser and evidence screenshot.

## 6. E5 Telegram Android WebView physical-device matrix

On a physical Android device, record Android version, system font size, display size, display zoom, Telegram version, Android System WebView version and accessibility settings.

Run:
- default font and display size;
- Android font size increased to maximum;
- Android display size increased to maximum;
- both font and display size increased;
- system bold text/high contrast if available;
- magnification and pinch zoom;
- TalkBack enabled;
- reduced motion/animation scale reduced;
- dark/system color and any available high-contrast settings.

For each configuration verify:
- all labels, values, controls and error messages remain visible;
- no text is clipped, overlapped or hidden behind navigation/safe areas;
- modal forms remain scrollable and close/save actions reachable;
- bottom navigation labels remain distinguishable;
- touch targets remain usable;
- no essential state depends on color alone;
- map markers and text remain distinguishable;
- keyboard focus and TalkBack focus remain visible;
- zoom can be invoked and content can be navigated without loss of functionality.

Capture before/after screenshots, actual settings, viewport metrics, overflow observations and a short task-completion transcript.

## 7. Priority register candidates

| ID | Priority | Source evidence | Runtime status |
|---|---|---|---|
| A11Y-COL-08 | P1 | White on purple primary button pair is 4.23:1 | Rendered component sampling pending |
| A11Y-COL-09 | P1 | Purple action/links on base surfaces 3.75–4.31:1 | Rendered component sampling pending |
| A11Y-COL-10 | P1 | Subtle text 2.97–3.42:1 on base surfaces | Usage classification and rendered sampling pending |
| A11Y-COL-11 | P2 | Warning color aliases success/mint | Runtime non-color cue audit pending |
| A11Y-COL-12 | P1 | Muted text 4.41:1 on elevated surface | Exact component sampling pending |
| A11Y-SCALE-01 | P1 | No explicit text-size-adjust/system font-scale handling found | Android device test pending |
| A11Y-SCALE-02 | P1 | CSS px typography and narrow 380px compact breakpoint | 200%/400% zoom and reflow pending |
| A11Y-SCALE-03 | P2 | No explicit prefers-contrast/forced-colors rules found | Platform support/device test pending |
| A11Y-MOTION-01 | P2 | CSS reduced-motion rules exist; JS/embedded animation coverage not established | Device test pending |

## 8. Scope boundaries

This audit authorizes no change to palette, theme tokens, warning/success semantics, typography sizes, breakpoints, viewport meta, layout, element geometry, modal behavior, navigation, system settings or application logic.

Any remediation requires a separate proposal listing exact token/component, affected use sites, contrast after compositing, theme coverage, geometry impact, Android/WebView impact and regression plan, followed by explicit approval.

## 9. Current status

Vox token pairs and source-level scaling contracts have been reviewed. The calculations identify candidate contrast failures, but do not constitute a complete rendered UI WCAG audit. E4 composited-color/reflow checks and E5 Android font/display-scale/TalkBack checks remain **NOT EXECUTED**. Visual implementation gate remains **BLOCKED**.
