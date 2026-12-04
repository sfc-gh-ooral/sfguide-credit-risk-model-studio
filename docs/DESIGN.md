# Design notes

Credit Risk Model Studio walks a model-risk team through drift, retraining, validation and action on a consumer-loan book. It should read like an editorial risk report: paper and ink, serif headlines, numbers first, colour only where it carries meaning.

## Identity

- **Theme:** "paper and ink". Warm paper background (`--bg #f6f3ec`) with a faint grid, white cards, near-black green ink (`--ink #13201c`). Dark theme is deep green-black (`--bg #0a1311`), from the OS setting or the header toggle. All colours are CSS variables in `app/globals.css`, shared by Tailwind, charts and badges.
- **Two accents:** emerald (`--emerald`) is the champion, healthy and primary actions; indigo (`--indigo`) is the challenger and AI. Primary buttons and the logo blend the two.
- **Status colours:** amber (`--amber`) means "watch" and sample data. Coral (`--coral`) means drift, rising risk and alerts. A PD increase is always coral.
- **Text tokens must pass WCAG AA (4.5:1) on `--card`, `--bg` and `--bg-2`.** The light-theme `--muted`, `--amber`, `--coral` and `--emerald` were darkened in place (hue kept) to reach this. If you change a token, re-check it on the chip backgrounds (`--*-bg`) too.
- **Sample labels:** the amber "Sample data" / "Sample AI response" chips and the hosted-example banner mark anything synthetic or scripted. Never remove them in Sample mode.

## Type

- Headlines and KPI values use the display serif (`font-display`: Iowan Old Style / Palatino / Georgia). Body and UI use the system sans. Numbers use `num` (tabular figures).
- Page title `text-3xl`, `40px` from `md`. Body `text-sm` / `15px` intros. Eyebrows, chips and table headers are 11px; **nothing below 11px** (SVG text inside scaled-up charts, like the PD gauge, is measured at its rendered size).

## Layout

- Max width 1440px, `px-4` on phones, `px-8` from `md`. Main nav collapses into a menu below `lg`.
- KPI rows are 2x2 on phones and four across from `md`/`lg`.
- **Early-warning queue:** a table from `md`. On phones each account is a stacked row (account, borrower, PD then → now, change, balance, reason codes, status) and the whole row is a link, so no measure hides behind horizontal scroll.
- **Training runs (workbench):** a table from `md`; on phones a stacked list with AUC, KS and Gini on one line.
- **PSI heatmap (monitoring):** all months from `md`; on phones only the latest five months, with a note, so the current alert values are on screen.
- The story-beat strip may scroll sideways inside its card; the page itself never scrolls horizontally.
- Charts: one meaning per colour (champion emerald, challenger indigo, current/drift coral). Direct labels or a short legend; keep axis labels inside the card at 390px.

## Interaction and accessibility

- Anything clickable is a real `<button>` or `<Link>`. A clickable table row must also contain a real link to the same place (as the queue rows do) so keyboard and screen-reader users reach it. Use `role="button"` plus Enter/Space handling only when no real control fits.
- Segmented controls use `aria-pressed`; the Sample/Live switch is a `radiogroup`.
- Dialogs (the Live-mode setup) take focus on open, close on Escape and on backdrop click, and return focus to the control that opened them.
- Affordances ("Review", "See monitoring") are visible without hover.
- Focus ring: 2px emerald `:focus-visible` outline, everywhere. Motion respects `prefers-reduced-motion`.
- No horizontal page scroll at 390px.

## Checks before a PR

1. Run the hosted example: `NEXT_PUBLIC_HOSTED_EXAMPLE=true npm run dev`, open `/sfguide-credit-risk-model-studio/try/`.
2. `impeccable detect <url> --viewport 1440x900` and `--viewport 390x844` on the overview and queue. Contrast and undersized-text findings must be zero; the remaining findings (cream palette, grid background, pulsing alert dot) are part of the identity.
3. Walk portfolio → monitoring → workbench → model card → queue → account at 390 and 1440, once with the keyboard only, in light and dark.
4. `npx tsc --noEmit`, then `npm run build:example && npm run capture`, and look at the images.
