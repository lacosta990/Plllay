# Plllay 2.0.0 — server bundle

Upload the contents of `server/injection-v4/` to:

```
https://storage.yandexcloud.net/sollor/injection-v4/
```

Keep this structure:

```
injection-v4/
  orientation.js
  plllay.js
  gestures.js
  pin-meta.js
  ads.js
  vk-early.css
  vk-optimizer.js
  vk-video-page.js
  adapters/jw.js
  adapters/videojs.js
  adapters/plyr.js
  version.json
```

The release APK contains only the extension shell (`background.js`, `content.js`,
`loader.js`, `manifest.json`) and no page scripts.

At startup, the extension downloads this whole bundle from the server, stores it in
`storage.local`, and registers the early scripts/CSS (`ads.js`, `vk-early.css`,
`vk-optimizer.js`, `vk-video-page.js`) as document-start content scripts. If the server
is unavailable, it falls back to the last cached copy. The page engine
(`orientation.js`, `plllay.js`, `gestures.js`, `pin-meta.js`, adapters) is loaded by
`loader.js` from the same cache/server URLs.

Long-press on the reload-scripts button fetches the bundle again, re-registers the early
scripts and reloads the page.

Release signing uses the root `sollor.keystore`. Set `KEYSTORE_PASSWORD`, `KEY_ALIAS`,
and `KEY_PASSWORD`, then run `./gradlew :app:assembleRelease`.
