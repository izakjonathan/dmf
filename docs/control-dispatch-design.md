# Stagebook Control / Dispatch — design candidate

## Exploration
Three directions rendered in the same interactive local Next.js demo: coral
Dispatch (persistent navigation spine, independent operational rails), lime Bill
(top navigation, oversized programme), and indigo Signal (full-width
action-first strip). Dispatch chosen because it separated programme and
administration without hiding either. Bill repeated the competition between
big title and action; Signal consumed space on quiet days. Revised Dispatch
after first render to remove equal-height card behaviour and align the show
and task section baselines.

## Rules
- Saturated coral working field; ink navigation spine; action surface is
  reversible in dark mode. Warm ink labels, no arbitrary multicolour panels.
- Bricolage Grotesque for acts and page titles; existing Schibsted Grotesk
  operational text; monospace for timestamps and register labels.
- Action queue is first on narrow screens. Desktop queue remains available
  while reading dense line-ups. Financial figures live with administration.
- Search, filters and full booking record remain intact; four production
  stages use consistent register columns and individual state marks.
- Month grid and selected-date register are paired. Touch devices retain the
  chronological agenda. Calendar selection is read-only and local.
- Existing dialogs, booking steps, payments, workflows and data storage
  are unchanged. No image, package, database or API added.

## Reference gate (subjective, not an award score)
Obys: improved shared coordinates and proportions; sparse states still have
large unused areas. 6/10.
Duall: coherent saturated identity and typography; interaction vocabulary is
not differentiated enough beyond selection and queue transitions. 5/10.
Maciej Żuk: aligned date, artist and stage register; inherited deep screens
and form composition do not yet match the precision of the core pages. 6/10.
Bearplus: workflow-derived time axis, stage matrix and selected day register;
not yet a fully distinctive system across the show dossier and reports. 6/10.
Candidate is noticeably stronger but does not pass the agreed reference-level
design gate. Do not equate passing technical tests with aesthetic completion.

## Verification
Render desktop, tablet and phone with local in-memory demo and read-only
synthetic dense fixtures. Exercise page navigation, search, dialog close,
queue switch, calendar selection and payment selection. Do not write live
records or send messages. Browser tests are not a production data audit.
