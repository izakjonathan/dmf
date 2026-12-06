# Stagebook UI Studio

Open **More → UI Studio** in the venue workspace. Edit with a color picker
or a six-digit hex value. The Venue and Guest links previews show how the
same changes will look on different surfaces. Nothing is sent or saved
until **Publish site colors**. Closing discards a draft. Reset a single
color with **Default**, or reset everything with **Restore defaults**, then
publish to make the reset site-wide.

The palette includes text, backgrounds, fields, actions, status colors,
the performance header, sign-in artwork and the browser bar. The print
stylesheet, official PDFs, and static browser/home screen icon stay intact.
Essential controls need enough contrast to stay findable; additional contrast
issues are warnings. The editor itself stays readable during any preview.

Publishing uses the existing venue admin session. The versioned palette is
stored separately from Sheets in a private Vercel Blob. A concurrent publish
never silently overwrites another edit. Stagebook's public stylesheet only
contains validated color tokens. Pages and guest links use the same published
stylesheet; active tabs can pick up updates on return or within about a minute.
The app doesn't put the theme in local storage and doesn't add to its booking
data or payment calls. Preview deployments cannot publish production colors.
