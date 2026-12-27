# Krikbuzz Live UI

Design source for the match centre screens. It is static markup: there is no server, login or live data here.

- `app.css`: colour tokens, type and every component's styles. Start here when you build the real app.
- `lib.mjs`: ball chips, icons, umpire signals, the tab bar and `stitchPath()`, which draws the seam.
- `screens1.mjs` to `screens3.mjs`: one template per screen.
- `sim.mjs`: a seeded T20 ball simulator plus the scorecard maths. All scores in the designs come from it.
- `boards.mjs`: cover, decisions, foundations and build notes.

Build the clickable version with `npm install`, then `npm run build`. It writes `site/index.html`.

The font is Anek Latin (SIL Open Font License).
