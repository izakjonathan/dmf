# Stylesheets

Three global files, imported in this order by `app/layout.tsx`. The order is the cascade, so do not reorder.

| File | Contents |
|---|---|
| `foundation.css` | Tokens (type scale `--text-*`, radii `--radius-*`, z-index `--z-*`), focus and reduced-motion rules, base layout, the original mobile Stagebook styles. |
| `screens.css` | Screen-specific styles shared by both sites: running order, calendar, bookings, reports, theme studio, show workspace. |
| `control.css` | The `/control` desk. Everything is scoped under `.shell.workspace-shell.control-desk` (written once as a nested block) so it wins over the older rules without `!important`. |

Other CSS: `components/*.css` (imported by the component), `app/b/[token]/registration.css` (public band form), `app/control/control.module.css` (sign-in and artist directory), and `/theme.css` (generated palette variables).

Rules of thumb
- Use `var(--text-*)` and `var(--radius-*)`; do not add new one-off sizes or radii.
- Colours come from the theme variables (`--accent`, `--paper`, `--muted`, `--cd-*`); avoid new hex values.
- New `/control` styles go in `control.css` inside the scoped block. Before deleting a class, grep the components: a class that no component references is dead.
- Check changes with before/after screenshots at 1440, 768 and 390 px.
- Text fields are forced to at least 16px on touch screens and windows up to 820px (end of `foundation.css`), so iOS never zooms when a field is tapped. Don't work around it with `maximum-scale` in the viewport; that blocks pinch-zoom.
