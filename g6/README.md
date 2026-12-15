# Grade 6 Math offline app

Open the app over HTTPS (or localhost), stay online until the offline-ready
message appears, then install it using the browser's install or Add to Home
Screen option. All three pages, fonts, and icons are downloaded together, so
both topics can be opened and used offline without visiting them first.

On iPhone, the Home Screen app may have storage separate from Safari. Open the
installed app online and wait for the offline-ready message before relying on
it offline. Installation alone does not guarantee offline readiness; browsers
may also clear stored data. The standalone HTML download buttons remain
available as an alternative.

When adding a page or required asset, add its relative path to `ASSETS` in
`sw.js` (and add pages to `PAGES`) and increment the cache version whenever
pre-cached content changes. A failed update keeps the existing offline version.
An installed update activates after all tabs using the old version close.
The bundled DM Sans font and Lucide icons are distributed under their respective
licenses in `pwa-assets/`.
