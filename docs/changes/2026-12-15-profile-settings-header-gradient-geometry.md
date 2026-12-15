# Correct profile settings header gradient geometry

- Added the missing 15 px top inset to the header's normal-flow layout. The sticky `top: 15px` remains in place for the scrolled state; it does not create the initial inset.
- Kept the Save row at 44 px and the bottom fade tail at 3 px, making the gradient container 62 px tall (15 + 44 + 3).
- Changed the gradient stop to 95.16%, so the background remains opaque through the 15 px top inset plus the 44 px Save row, then fades only across the final 3 px below Save.
- Extended the regression test to assert both the actual top inset and the gradient stop.
- Updated the settings feature and interface rules to distinguish normal-flow padding from sticky positioning.
