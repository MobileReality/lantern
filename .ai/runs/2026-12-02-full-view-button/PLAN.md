# Plan

Add the Full view button beside the Editor/Lantern switch (item s3.3).

1. New `lanternfullview.ts`: one button after `#mode-btn`, body class `lt-pr-full`, resize event.
2. `lanternview.ts` reports the review in `syncReview` and on dispose.
3. `workspace.css`: placement in the app bar grid (column 3, row 1, centred) and the hiding rules.
4. jsdom test `test/lantern-full-view.test.ts`.

The prototype's bug (button above the app bar) came from its rules living in `lantern-guide.css`; they now live in `workspace.css` next to the app bar grid.
