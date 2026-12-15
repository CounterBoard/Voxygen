# Profile settings header gradient extent

- Extended the sticky settings header 3 px below its 44 px content row.
- Kept the header background fully opaque through the bottom edge of the Save action; the gradient now fades only across the final 3 px.
- Preserved the 32 px visible title inset, 15 px sticky top offset, 44 × 44 px Save action, and 8 px gap before «Основные».
- Documented the 3 px extension as a scoped visual exception rather than a new global spacing token.
- Added a UI regression assertion for the header's bottom extension.
