# Component Family Specification — Rich Content

**Версия:** 1.0  
**Дата:** 31 декабря 2026 года  
**Статус:** проектная спецификация для согласования; не разрешение на изменение application code.  
**Основание:** `src/App.jsx`, `VISUAL_CANON.md`, `INTERFACE_RULES.md`, `SHARED_COMPONENT_VISUAL_REVIEW.md`, `SHARED_COMPONENT_VISUAL_BOARD.md`.

> **Content ownership:** MinecraftText renders user-authored formatting. Theme unification must not rewrite, sanitize away, normalize or recolor valid user content.

## 1. Scope

`MinecraftText` is a rich-content renderer, not a decorative text primitive. It supports:
- Minecraft legacy color codes;
- hex color codes;
- bold, italic, underline and strikethrough;
- obfuscated text;
- reset formatting;
- preserved whitespace and wrapping.

It is used for names, descriptions, reviews, event descriptions and inventory names where Minecraft formatting is part of the authored content contract.

## 2. Visual contract

- The component inherits the surrounding typography unless the content's own formatting specifies otherwise.
- Authored colors override inherited text color where a valid color code is present.
- Authored emphasis remains intact.
- Whitespace is preserved with pre-wrap behavior.
- Long content can wrap anywhere to avoid horizontal overflow.
- Obfuscated segments retain their existing special rendering behavior.
- The component supports caller-provided element type, class and style.

The parent screen owns layout, max width, line spacing and content grouping. MinecraftText owns interpretation and rendering of formatting codes.

## 3. Theme boundary

Theme chrome and user-authored rich content are separate layers.

- Do not remap Minecraft colors to Vox semantic colors.
- Do not force all rich text to primary/secondary theme text colors.
- Do not strip hex colors or formatting codes as a cosmetic cleanup.
- Do not apply a blanket text shadow, glow, gradient or blur to authored content.
- Preserve the existing inherited color where no authored color is active.
- Test contrast for representative authored colors on each surface and theme.

If a specific authored color combination is difficult to read, document the affected context and consider a non-destructive surrounding-surface or accessibility treatment. Do not silently rewrite the user's content.

## 4. Layout and typography

- Preserve the parent font family and size unless a feature contract explicitly overrides them.
- Keep whitespace and line breaks meaningful.
- Long tokens, usernames and formatted strings must not force horizontal scrolling.
- Wrapping must not change the order or meaning of authored text.
- Do not truncate descriptions/reviews without an existing product rule.
- Keep technical/metadata typography separate from user-authored content where the screen already distinguishes them.

## 5. Accessibility and content QA

- Authored formatting is not a substitute for semantic labels or headings.
- Color-only distinctions in authored content may be inaccessible; preserve content and test/document the limitation.
- Ensure text remains selectable and readable.
- Verify contrast for common legacy colors and arbitrary hex colors against actual surfaces.
- Test bold/italic/underline/strike combinations, reset behavior, line breaks, whitespace and obfuscated text.
- Verify very long unbroken strings and mixed Cyrillic/Latin content.
- Do not claim arbitrary user-supplied color combinations meet WCAG without checking them.

## 6. Anti-patterns

- Recoloring all user content to match the active theme.
- Removing formatting because it looks inconsistent with interface chrome.
- Converting user-authored rich text into badges or status labels.
- Replacing authored colors with a fixed set of brand accents.
- Applying decorative effects that reduce legibility.
- Truncating or collapsing text without an existing product rule.
- Using rich text as a workaround for missing semantic UI components.

## 7. Acceptance criteria

- [ ] All currently supported formatting codes remain supported.
- [ ] Color, weight, style, decoration and reset semantics are unchanged.
- [ ] Whitespace and line breaks are preserved.
- [ ] Long strings wrap without horizontal overflow.
- [ ] Inherited theme typography remains intact where no authored formatting overrides it.
- [ ] User-authored colors are not silently changed.
- [ ] Contrast limitations are documented with concrete context.
- [ ] No content, data, API or business behavior changes.
- [ ] Parent layout and neighboring geometry remain unchanged.

## 8. Implementation boundary

This document changes no application code, parser, content, CSS, theme token, API, Worker, D1, role, permission or production data. Any future change to parsing or supported formatting requires a separate content-compatibility decision.

**The shared component family specification set is now complete at the primitive level.** The next design phase is to reconcile all family specs against the five core-screen visual specs and identify only justified screen-local exceptions.
