# Stagebook interface direction · December 2026

Stagebook is a daily work tool, not a landing page. Use typography and alignment to make the act, current status and next action easy to find. Do not put an illustration, gradient or promotional hero above the work.

## References and decisions

- [Bulletproof, Awwwards Site of the Day, 16 November 2026](https://www.awwwards.com/sites/bulletproof) and its [Work page](https://www.wearebulletproof.com/work): strong editorial hierarchy and repeatable entries. Apply the hierarchy and alignment, not its scroll effects or display scale.
- [Fourmula AI on Awwwards](https://www.awwwards.com/sites/fourmula-ai): deliberately small palette. Use one cobalt accent on top of near-black, white and an off-white sidebar; keep status colors separate from branding.
- [Linear's 2026 UI refresh](https://linear.app/now/behind-the-latest-design-refresh): supporting navigation should recede, and controls should appear in consistent locations.
- [Vercel Geist typography](https://vercel.com/geist/typography), [buttons](https://vercel.com/geist/button) and [color roles](https://vercel.com/geist/colors): use a small type scale, clear primary/secondary action tiers and neutral borders. Stagebook uses the bundled Geist Sans font, not a runtime font request.

## Applying it

- On Bookings, show only actionable rows by default, with blockers first. Each row has one link to the next step. Keep waiting bookings collapsed and search out of the way until requested. Search still covers all active bookings. Leave detailed instructions on the booking or action screen rather than repeating them in the queue.
- Prefer one solid near-black primary action per toolbar. Use outlines for secondary actions and text links for navigation. Keep phone controls at least 44 px high.
- Avoid nested panels, filled status badges and heavy outlines on layout surfaces. Pair a small status dot with its text; never communicate state through color alone.
- Keep venue navigation intact, and keep it off private artist and staff links. This is a presentation layer: do not make contract, payment or Sheets behavior depend on styling.
