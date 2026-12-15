# Restore profile settings header top spacing

- Restore `paddingTop: 0` so the «Настройки» title keeps its previously approved normal-flow top position.
- Keep the 15 px sticky offset, 32 px visible left inset, 15 px Save right inset, 44 × 44 px Save action and 8 px section gap unchanged.
- Keep the background strip independent of content positioning: 44 px opaque Save row plus a 3 px fade tail (47 px total, 93.6% opaque stop).
- Update the UI regression assertion and profile/design-system documentation to match the restored geometry.
