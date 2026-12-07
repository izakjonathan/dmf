# Stagebook: booking and programme layout

The mobile review showed three separate problems: the booking title, creation controls, and search occupied three competing rows; acts nested multiple panels with equally prominent labels; and the dock was still styled like a rectangular toolbar.

## References and decisions

- [Studio Namma, Awwwards Site of the Day](https://www.awwwards.com/sites/studio-namma): the composition uses a clear focal title against a flat, restrained palette, with utilities pulled away from the title. In Bookings, the page name and primary action now share a single line, with search and maintenance in a quieter tool row. The three queues have equal heading levels. No splash, scroll effects, or typography copied from the reference.
- [Grids by Obys, CSS Design Awards Website of the Day and UI Design award](https://www.cssdesignawards.com/sites/grids/50169/): composition and alignment do the work that repeated containers otherwise do. The act has one visual masthead and an asymmetrical timing grid: the performance window on the left, call times on the right. Lineup and production notes follow on the same grid. No animated grid or WebGL.
- [Rock & Roll Hall of Fame, Grow case study](https://thisisgrow.com/work/rock-n-roll-hall-of-fame): the modular artist stories were relevant to a programme surface, but the media and discovery behaviour were not. Keep artist, schedule, people and crew notes as distinct regions; don't require artist photography or add another drill-down.
- [Daylight, Awwwards Site of the Day](https://www.awwwards.com/sites/daylight) was reviewed for its product-led focus but not carried into the design: Stagebook needs predictable lists and quick scanning, not a photograph-led hero or parallax.
- [WebKit’s safe-area guidance](https://webkit.org/blog/7929/designing-websites-for-iphone-x/) and [Apple’s tab-bar guidance](https://developer.apple.com/design/human-interface-guidelines/tab-bars) inform the capsule dock. The position and space reserved for content follow the device insets. Keep all existing destinations labelled and put no booking actions in the dock.

No palette, permissions, booking workflow, or sheet behaviour is changed by the redesign.
