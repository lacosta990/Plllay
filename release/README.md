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
  adapters/jw.js
  adapters/videojs.js
  adapters/plyr.js
  version.json
```

The release APK no longer contains `orientation.js`, `plllay.js`, `gestures.js`,
`pin-meta.js`, or `adapters/*.js`; it fetches them from this folder and caches them.

The following extension files remain inside the APK because they must run before the
page loads:

- `background.js`, `content.js`, `loader.js`, `manifest.json`
- `page/ads.js`
- `page/vk-early.css`, `page/vk-optimizer.js`, `page/vk-video-page.js`

Release signing uses the root `sollor.keystore`. Set `KEYSTORE_PASSWORD`, `KEY_ALIAS`,
and `KEY_PASSWORD`, then run `./gradlew :app:assembleRelease`.
