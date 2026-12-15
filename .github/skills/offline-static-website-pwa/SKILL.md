---
name: offline-static-website-pwa
description: Add or review installable, offline PWA support for a static website, including first-use offline access, service-worker updates, and caching.
---

# Static website PWA

1. Inspect the site, deployment base path, local page dependencies, external
   resources, and existing PWA support. Preserve existing site behavior.
2. Configure a manifest with a valid start URL, scope, standalone display,
   theme colors, and appropriately sized icons. Preserve the identity of an
   existing installation. Follow the relative URL and iPhone guidance below.
3. Place and register the service worker so its allowed scope covers the start
   URL and every intended page; a worker in an assets subdirectory cannot
   normally control its parent. Ensure relevant entry pages register it.
4. Precache the complete offline app during worker installation: all local
   pages, including unvisited ones, and their required scripts, styles,
   images, fonts, manifest, and icons. Use an atomic operation such as
   `cache.addAll` inside `event.waitUntil`, reject failed downloads, and
   report failures instead of silently activating a partial cache.
5. Version app-owned caches when precached content changes. Keep the existing
   worker and cache usable if an update fails; activate an update only after
   the full download succeeds, and remove only obsolete caches owned by the
   app. Consider open clients before forcing activation.
6. Serve the required pages and assets from the current cache offline.
   Handle applicable directory/index aliases and query strings without
   conflating URLs whose query parameters change their content. Do not cache
   sensitive or personalized responses indiscriminately, and do not promise
   that external websites work offline.
7. Distinguish the browser's install action from offline readiness: indicate
   when preparation has completed or failed, and explain that the initial
   download requires internet. Browser storage may later be cleared or evicted.
8. Document the first-launch requirements, offline exclusions, and how to
   update the precache list and cache version.
9. In a fresh browser profile, open only an entry page online, wait for the
   worker to activate and verify every required asset is cached. Go offline
   and open previously unvisited pages, including the start URL, aliases,
   and applicable query URLs; exercise representative functionality, not
   just page loads. Test failed downloads and updates, including preservation
   of the previous working version. Test at both the origin root and a nested
   deployment path, and on iPhone where possible.

## Relative URLs and deployment paths

- Use relative paths for local manifest and icon links, navigation, service
  worker registration, precache entries, and offline lookups. Avoid
  hard-coded origin-root paths such as `/tools/`, hostnames, or a specific
  deployment prefix. Account for nested pages and any HTML `<base>` element:
  document links and registration URLs resolve against the document base URL.
- Manifest `start_url`, `scope`, and icon `src` resolve against the manifest
  URL, not the page linking it. For an app with `index.html` and `sw.js` in
  its root and a manifest in `assets/`, use `../index.html` for `start_url`,
  `../` for `scope`, and paths relative to `assets/` for the icons.
- Manifest `id` is different: a nonempty relative `id` resolves against the
  start URL's **origin**, not the manifest directory. Do not assume `./`
  identifies the deployed subpath. Preserve an existing resolved `id` to avoid
  creating a separate installed app; for a new app, omitting `id` makes it
  default to the resolved `start_url`. If a separate stable ID is needed,
  configure it for the deployment base and verify its resolved value.
- Resolve service-worker precache and lookup URLs against the worker's
  registration scope, for example `new URL('index.html',
  self.registration.scope)`, rather than the origin root or a controlled
  page's location. Verify the resolved paths, scope, and cache keys at each
  deployment path, including any aliases and query handling.

## iPhone Home Screen metadata

On each page users can add to the Home Screen, include a responsive viewport,
an Apple touch icon, and compatibility metadata alongside the manifest:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="manifest" href="assets/manifest.json">
<link rel="apple-touch-icon" href="assets/apple-touch-icon.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="App name">
```

Adjust the relative paths for each page. Provide a real 180x180 PNG touch
icon and cache it for offline use. The manifest's `display: standalone` is
the modern setting; `apple-mobile-web-app-capable` provides compatibility
with older iOS versions. The status bar and title tags are optional
customizations, not installability guarantees. If using `black-translucent`
or `viewport-fit=cover`, account for safe-area insets. Keep zoom enabled and
avoid duplicate or conflicting tags. Check the icon, title, display mode, and
offline readiness in an actual Home Screen launch when possible.

## iPhone limitation

Home Screen web apps may have storage separate from Safari. Adding the icon
does not guarantee the installed app is cached: users may need to open it once
online and wait for offline preparation to finish. Do not promise that
installing the icon alone makes the first launch work offline; verify on the
target device.
