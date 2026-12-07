# Banner and layout regression fixes

**Date:** 2026-12-07  
**Area:** Territory banner editing, review cards, event forms, add-territory modal and profile settings

## Banner behavior

- Main-inspector and territory-manager colour selection now preserves the existing banner pattern instead of choosing a random gradient on each click.
- The selected palette colour keeps an explicit mint outline.
- Successful saves reload the persisted appearance; the main-inspector editor waits for the parent territory refresh before its final read.
- The redundant section heading was removed from the main-inspector government-territory appearance card.

## Layout behavior

- Review cards use one 8 px vertical gap between their author/action row, review text/edit field and following content.
- Event cover removal uses equal 8 px spacing above and below the destructive action in create/edit forms.
- The add-territory modal listens to both the browser visual viewport and Telegram WebApp viewport changes, and scrolls the focused field into view when the keyboard changes the visible height. Bottom content padding is explicitly kept equal to the horizontal padding.
- The profile settings default-reset button no longer becomes dim during autosave; the handler ignores repeated reset attempts while saving.

## Regression coverage

`tests/territory-ui-regressions.test.js` covers the banner pattern/selection contracts, review spacing, event cover spacing, keyboard viewport handling and default-reset button state.
