# Stagebook Swiss type and layout

The design brief specifies the UI values. [Santalarch](https://santalarch.com/#philosophy) informed the relationship between oversized lettering, understated indices and visible rules; its site assets and webfonts are not bundled.

- Helvetica Neue, Helvetica, Arial, sans-serif. Section titles use 400, –0.03em and 1.05 line height, with a 48–64px desktop and 36–42px mobile scale. Body uses 16px/15px, 1.32 line height and –0.015em tracking. Short explanatory copy is capped at 53 characters. UI and date indices use 12–13px medium sans. Editable text stays at least 16px on phones to prevent iOS focus zoom.
- The sign-in switches from separate logo artwork to a wide inversed typographic band and a two-column form. In the workspace, a thin identity rail leads into a page title, separate action bands, a ledger and the fixed dock. Booking and performance rows keep their existing interactions. The staff and guest routes share the same type and tokens without adding venue navigation.
- Default light is #F4F4F4 / #111111; dark reverses it. The device preference is used by default. The explicit switch is saved in that browser only. UI Studio still publishes explicit token overrides globally, in both modes. Its preview can show either mode without publishing or changing the browser preference. The previous published palette is kept in its original storage key for rollback; the Swiss defaults and future overrides use a fresh versioned key.
- No Google Apps Script, sheet schemas, payment logic, sign-off logic or official document assets are changed.
