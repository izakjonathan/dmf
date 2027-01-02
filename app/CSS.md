# Stylesheets

Five global files, imported in this order by `app/layout.tsx`. The order is the cascade, so do not reorder.

| File | Contents |
|---|---|
| `foundation.css` | Tokens (type scale `--text-*`, radii `--radius-*`, z-index `--z-*`), focus and reduced-motion rules, base layout and shared form parts. |
| `screens.css` | Screen-specific styles: running order, calendar, bookings, reports, show workspace. |
| `control.css` | The whole workspace, on a phone and on a computer. Everything is scoped under `.shell.workspace-shell.control-desk` (written once as a nested block) so it wins over the older rules without `!important`. |
| `taste.css` | The Taste look on top of `control.css` (see the end of this file), and for the whole workspace the rules for large text and high contrast. Loaded after `guest.css`. |
| `guest.css` | The pages bands and musicians open from an email, scoped under `.guest-desk`, including what they print. Reuses the parts in the last block of `control.css`. |

Other CSS: `components/*.css` (imported by the component).

Stagebook has one address, `/`, for every screen. Lay out every page for a phone and for a computer: staff confirm the night on a phone, and the office work is done on a computer. `useWide` decides which first page someone gets.

On a phone, More has a Size choice: Small (three quarters of the written size, a 390 px phone lays out as 520 px), Medium (seven eighths, 446 px) and Large (as written). See `lib/phone-scale.ts`, run in `app/layout.tsx`. Until someone chooses, a browser is Large and the home screen Small, and each remembers its own. Check a phone page at all three.

The base palette is blue on cool grey, in light and dark (`html[data-scheme]` in `control.css`). The earlier green and black look is retired: do not bring it back.

The reference design is **Today** (`CalmToday`, last block of `control.css`). Build every other page from its parts, and compare it with Today side by side before showing it:
- Page: tinted canvas, 48px page title on the left, one supporting fact on the right. 12 columns, 16px gaps, usually split 7 and 5.
- Content sits in solid `.desk-card` panels (24px corners, no outline). Lists are rows inside a card, never loose cards or ruled lines.
- A row: 52px date tile or time, bold name with one muted line under it, then a status or a `.desk-soft` button. A status is a mark and words without a box (`RowStatus`, `PlainStatus`), so only buttons look like buttons. A problem keeps its orange `.desk-pill`. The selected row is filled with `--st-you-tint`, never outlined.
- One solid blue button for the main action in a view, on Payments too. Everything else is `.desk-soft`, in the same blue tint on every page.
- On Today the chosen act in “Tonight” opens with its facts, and “Needs you” shows one tile per other booking (its picture with a `StageGlass` date label), three until “Show all”. It leaves out what the picture and Tonight already ask for, and is then called “Also needs you”. With nothing to list it is one line across the page, and the money sits in one line below it. Neither card may leave a stretched row or an empty half.
- Totals on Today and Payments, and every card on the Dashboard, are coloured (`light-card` with `data-face` blue, warm, or dusk for a full-width card, in `taste.css`): deep with white text in dark, pale with dark text in light. The class only sets colours, never the layout, and gives the theme's colour names other values, so what is inside needs no colours of its own. Text needs 4.5:1. Lists and bookings stay on plain cards. Everywhere else orange means a problem, or the stage picture. Green means done.
- Every page has one still picture behind it (`public/backgrounds`, light or dark, wide or tall) that fades into `--calm-bg` at the top and sides, so keep those files lossless. Browsers keep them for a year (`vercel.json`), so a new picture needs a new file name. Cards on it are flat glass, all with the same `--card-glass`: no outline or shadow, true black in dark, white with a faint sheen in light. The Dashboard and the four Payments pages (`on-picture` on the shell) have their own colours on the glass; every other page (`on-glass`) keeps the normal colours. Tabs and the buttons beside a title are the same glass. Windows stay solid, and near-black in dark. Check text where the picture is darkest in light and brightest in dark.
- Glass only on what floats: the top bar, the phone tab bar, and what sits on a band’s picture. Panels and labels on a picture use `StageGlass` (liquid glass from `components/glass`, which bends the picture at its edges), and the round buttons there use the `glass` class. Never edit `components/glass`: set its `--glass-*` variables in `app/control.css`. Panels and labels start from the approved clear tint. `lib/glass-ink.ts` measures the picture behind the words and, only where 4.5:1 needs it, raises the tint or switches to light text; don’t set a fixed stronger tint. Never put bending glass inside glass, or live content behind it. The top bar uses the `--bar-*` glass and the dock the clearer `--dock-tint`. `components/useDock.ts` moves the dock’s capsule. Pictures belong to bands: use `BandPicture` only where one band or booking is shown. It is a gradient made from the booking’s id (`lib/band-gradient.ts`). Everywhere else `.today-stage` is a plain card.
- Glass in More (`components/GlassSwitch.tsx`, `lib/glass-choice.ts`): Standard, Smoke, Fade, Natural or Liquid, kept per device in `stagebook-glass` and set as `<html data-glass>` before the page paints. Standard has no mark, and pages for bands and musicians always use it. The styles are at the end of `app/taste.css`: they change cards, tabs and the labels on a picture, never the top bar, the dock or a window. Each has a sharp cut, no outline and no shadow; write the blur out, without `var()`. Liquid draws those labels with WebGL (`components/StageLiquid.tsx`, fetched only when chosen). `components/liquid-glass` is Liquid Glass UI (MIT): never edit it.
- One booking (`BookingDashboard`): the band’s picture with name and time, then one card with the four steps as a thin bar (`StepBar`) and what happens next (`.dash-next`, orange only for a problem), one row per musician that opens in place (`PersonRow`), and the rest as a list (`.dash-more`). The contract window is made of the same parts, all in `ShowCard.tsx`; what is rarely needed is in the “…” menu. Say each thing once.
- Page tabs and filters are a white pill with the chosen one in ink, like the top bar.

- Motion: what is opened many times a day (search) has none. What closes starts at once (ease-out). What opens in place comes from its own row or button. A confirmation (`Toast.tsx`) uses transitions, so it can turn around, and stands above the phone's dock. Buttons shrink a little when pressed; wide rows change colour. The curves are `--calm-ease`, `--calm-glide` and `--calm-sheet` in `foundation.css`: don't type new ones. Every window is a `CalmDialog`, `narrow` when it does one task. The main button of a form is `--main-button` high, and buttons beside other things 44px. On a phone only the small grip (`.calm-sheet-grip`) pulls a sheet down, never its content.
- Dashboard (`.insights-*`): charts in one colour, the chosen bar in full blue and the others pale, with the number written on it. Compare one thing at a time through `.insights-pick`, never two scales in one chart. Bars grow once and then move to their new value. On a phone it is three short pages (Overview, What sells, Dates) and the period is a menu.
- Sign-in (`.gate-picture`, `.gate-card`) is the only page with a picture that is not a band's.
- The musician’s details (`GuestSteps`, `.guest-step*`) are asked one short step at a time, and the last step repeats the answers. What is wrong with an answer is said under the field (`FieldMessage`), never in the browser’s own bubble. Every field stays in the one form.
- Guides (`.guide-*`): the page is dimmed except for one thing, with a card beside it.

Rules of thumb
- Use `var(--text-*)` and `var(--radius-*)`; do not add new one-off sizes or radii.
- Colours come from the theme variables (`--accent`, `--paper`, `--muted`, `--cd-*`); avoid new hex values.
- New workspace styles go in `control.css` inside the scoped block. Before deleting a class, grep the components: a class that no component references is dead.
- Check changes with before/after screenshots at 1440, 768 and 390 px.
- Text fields are forced to at least 16px on touch screens and windows up to 820px (end of `foundation.css`), so iOS never zooms when a field is tapped. The owner also chose `maximumScale: 1` in `app/layout.tsx`; iPhones still allow pinching.
- The signing page (`.sign-page` in `BookingReview.tsx`) and New booking (`.calm-flow`) follow the same rules: the picture on one side, the form in a solid card on the other.
- Every page and the Artist directory are now on this design. `.side-stage` is the picture with a total beside a list, `.people-list` a list of people, `.desk-form` with `.desk-fields` a plain form in a card.
- Tonight (`.calm-tonight`, `.night-*`) is the first screen on a phone: rows at least 56px, one act open at a time, and the confirm button at full width above the tab bar.
- New booking shows a month under the date (`NightPicker`, `.night-picker`) with the same marks as “Next eight weeks”. The picture editor (`.picture-focus`, `.picture-previews`) sets the point that stays in view; `photoPosition()` turns it into a place for pages, glass and emails alike. The sign-up code (`.sign-up-code`) is always black on white, because a camera needs it.
- On Today and Payments, the blue card is always “Ready to pay”. Totals of what is already paid are warm.
- A status has one name on every page: “Needs your signature” is the state, “Review and sign” is the button. An empty page uses `.empty-card`: a heading and one line on what will appear there.

## The mix of the Taste look and the original

Background, cards, bars and glass come from `control.css`. `app/taste.css` loads last, is scoped under `.taste` on the workspace, and only styles the parts the Taste look added: titles that say the job (`lib/headline.ts`), the row of 14 nights, the Bookings columns, the tick bar and act rows on Payments and the Dashboard charts. From the original it keeps the amount card on Payments (`.pay-total`) and Dashboard (`.insights-money`), month headings, date tiles and status pills in Bookings, and on Today the date and the “Next shows” cards. A total on a coloured card is not repeated in the page title. `ActStage` shows an act as its picture with the name on glass. Solid blue buttons are for tonight; in lists they are tinted. Guest and directory pages are the original ones. The full Taste look is kept on the local branch `taste-full-look`.
