# Feature: PWA packaging target

Add a "PWA" (Progressive Web App) packaging target that produces a ZIP ready to upload to any static host (GitHub Pages, Netlify, etc.). The output includes index.html, manifest.json, a service worker (sw.js), and resized app icons, so the packaged project is installable and works offline.

Branch: feat/android-apk
Delivery strategy: ask-on-risk
Test runner: node --test "test/**/*.test.js"

## Specs

- S1: A new target `pwa` appears in the "Web" environment section of the environment selector, labeled "PWA (installable web app)".
- S2: Packaging with target `pwa` produces a ZIP containing: index.html, script.js, manifest.json, sw.js, icon-192.png, icon-512.png, and the project assets.
- S3: manifest.json contains name, short_name, start_url ".", display "standalone", background_color, theme_color, and icons array with 192 and 512 sizes.
- S4: sw.js caches the app shell (index.html, script.js, manifest.json, icons) for offline use using a cache-first strategy.
- S5: The index.html registers the service worker and links the manifest.
- S6: Icons are resized from the user's app icon (or default) to 192x192 and 512x512 PNG.
- S7: Existing targets (html, zip, electron, switch, etc.) are unaffected.
- S8: Independent PWA settings (name, description, icon, theme color) editable when target is `pwa`; each empty field falls back to the HTML/app value. User request verbatim: "vale, tambien añade configuracion de pwa (como imagen, titulo, cosas que comparta la web con el pwa el pwa use las de la web/html)".

## Tasks

- T1 (S2, S3, S4, S6): Add `addPWA` method in packager.js that generates manifest.json, sw.js, resized icons. Inline. DONE - `af6d061`
- T2 (S5): Inject manifest link + SW registration into generated index.html when target is pwa. Inline. DONE - `af6d061`
- T3 (S1): Add PWA option to EnvironmentSelect.svelte and locale strings. Inline. DONE - `af6d061`
- T4 (S7): Verify existing targets unaffected; run test suite. Inline. DONE - 93 tests pass, builds OK
- T5 (S8): Add independent PWA settings UI with pwaIcon fileStore and fallback logic in getPWAMetadata. Inline. DONE - `34f963d`

## Log

L1: User request (verbatim): "puedes añadir el empaquetado de webs pero con pwa?" — clarified: PWA as a selectable target in the UI, standalone ZIP output.
L2: Created src/packager/pwa.js (metadata, manifest, service worker, icon resize). Added addPWA method to packager.js. Injected manifest link + SW registration into index.html for pwa target. Added PWA option to EnvironmentSelect.svelte with pwa.png icon and en.json locale string. Builds pass (website + node), 93 tests pass.
L3: Added independent PWA settings (name, description, icon, theme color) in PackagerOptions.svelte with pwaIcon fileStore. getPWAMetadata now reads options.pwa with fallback to app/HTML config. Added en.json locale strings. Verified fallback logic works. 93 tests pass.