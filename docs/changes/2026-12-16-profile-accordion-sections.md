# Profile accordion sections

**Date:** 2026-12-16

- Added lazy primary disclosures for Purchases, each city-management window and the matching city treasury window.
- Placed each city's treasury immediately beneath its management section.
- Added secondary disclosures for Founders/mayors, Residents, Territory appearance and Recruitment.
- Matched primary and secondary row sizes/typography to Create Event, Kazna, Residents and Inspector rating references; used a single left chevron without extra header icons.
- Kept disclosure contents mounted after first expansion so collapsing a section does not reset local form state; API routes and management/payment behavior remain unchanged.
- Added regression coverage and updated profile/interface documentation.