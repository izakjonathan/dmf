# Stagebook interaction patterns

Calendar and Bookings are the visual baseline. Use the same interaction pattern for the same job; don't force a schedule, a form and a signed document into the same layout.

| Job | Pattern |
| --- | --- |
| Browse and open a dated record | `DayCardContent` inside a native disclosure (Calendar, Bookings and Payments). Keep date, name and a short summary visible; expand inline without changing the summary's appearance. |
| Filter a list | `filter-pills`: independent, equal-width pills; lime selected; same content gutters; 44 px minimum height. |
| Switch between modes | `screen-switch`: a connected pill group (Queue/History, booking date range, Studio preview). Navigation uses the dock, not another switch. |
| Reveal secondary content | `quiet-disclosure`: one native summary and chevron for notes, history, instructions or tools. Required information and the main action stay visible. |
| Act on a record | Lime primary action; outlined alternative; quiet utility; red destructive action. Dialogs use a consistent close icon, keyboard focus and the existing blurred backdrop. |
| Inspect or enter sensitive data | Keep it out of list cards and load on explicit request. In Payments, an act is folded until it is pressed, and opening a musician in it loads the full numbers, and that is logged. Hiding them or leaving the page clears them. |
| Read an agreement | Keep all material terms accessible; group schedule and fees separately from organizer and artist details. Preserve signed copies and print presentation. |

Review the active, empty, long-name and expanded states before release at 320, 390 and desktop widths. Compare like controls across pages, then check contextual differences: public links do not get the admin dock, compact task cards are not reports, and forms keep explicit labels and validation. Compare against the previous build with identical sample data. [Linear’s refresh](https://linear.app/now/behind-the-latest-design-refresh) is a reference for reducing redundant visual weight; [GOV.UK Details](https://design-system.service.gov.uk/components/details/) is a reference for progressive disclosure.
