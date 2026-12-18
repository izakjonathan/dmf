# Stagebook Control — Score
Design candidate; not a production approval.

## Idea
A venue control workspace should behave like the working programme of a venue, not a series of dashboard cards. The recurring record is the cue: date/time, act, relevant metadata, status and one route to the booking. A condensed numeral identifies time; a display grotesk identifies artists and page structure; a quieter mono and body type carry metadata, statuses and UI text. Acid-yellow stock and ultramarine ink are deliberate; inverse mode uses the same roles with reversed grounds.

## Reference-based visual gate
- Obys FORMAT: compose for each format, not a scaled desktop. Masthead, register and cue sheet change arrangement at mobile sizes. Still falls short of its compositional range; Today and Calendar are stronger than the secondary ledgers. https://www.commarts.com/webpicks/format
- Duall / Judas: identity should be a complete visual language. Stagebook's programme vocabulary and selected cue strip express an identity rather than a dashboard skin, but there is not yet a comparably distinctive interaction/motion language. No gratuitous discovery interaction in a daily venue tool. https://www.commarts.com/webpicks/judas
- Maciej Żuk / Signal-A: control alignment and assign typefaces jobs. Repeated time/name/action alignment and typography roles improve coherence; the nav and different ledger grids are not yet a single universal grid. https://dokle.design/awards/signal-a-words-spaced-to-a-six-column-grid
- Bearplus / Heron: build an interface from the user's working material. The cue sheet, date-index status marks, booking stage register and fee ledger are useful material rather than applied graphics. It is the strongest conceptual parallel, though the deeper dialogs retain the previous design. https://contra.com/p/qRbPWYNc-the-category-default-for-ai

## Render-driven revisions
The first month index was too sparse and required choosing a date to identify an act. Restored a full month programme with direct booking links, date groups, and status marks in the day index; the selected date uses the same cue as Today. Mobile secondary tabs wrap rather than hiding the last tab beyond the viewport. No booking, payment or workflow API changes.

## Release decision
Candidate for review, not production. Functional verification is not proof of award-standard design. Deeper dialogs and universal alignment still require refinement; synthetic data only, no live venue records.

The booking-detail inspection exposed a legacy selector collision causing indigo text on an indigo action area. The review pass explicitly pairs contrasting foreground and background colors, and changes the detail's tile surfaces to ruled working records.
