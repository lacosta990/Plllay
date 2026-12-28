(function () {
  'use strict';

  const U = window.UI;

  // Tutorial-only mock: a normal portrait screen with the Play panel over a
  // video frame in the selected aspect ratio. Used to show the ratio switch
  // without binding the panel to a particular service.
  function panelRatioScreen(ratio, cssRatio, tc) {
    return U.device({
      system: true,
      app: '<div class="ui-main">' +
        '<div style="position:relative;flex:1 1 auto;min-height:0;background:#000;overflow:hidden">' +
          '<div style="width:100%;aspect-ratio:' + cssRatio + ';background:url(assets/aspect-ratio.jpg) center/cover no-repeat;border-radius:12px;overflow:hidden"></div>' +
          '<div class="ui-playpanel-overlay">' +
            U.playPanel({
              playing: true, muted: false, ratio: ratio, quality: 'HD',
              timecodes: true, next: true, tc: tc || 'Вступление', nextLabel: 'Next',
              progress: .39, buffered: .55, markers: [.13, .27, .41, .57, .72, .86],
              elapsed: '12:34', remaining: '−33:03'
            }) +
          '</div>' +
        '</div>' +
        U.urlBar({ url: 'watch/…' }) +
        U.navBar({}) +
      '</div>'
    });
  }

  const fixtures = [
    /* ---- Atoms ---- */
    {
      id: 'atom-icon-button-48', group: 'Atoms', title: 'Icon button · 48dp',
      width: 48, height: 48, background: '#17171A',
      render: () => U.btn({ icon: 'play', size: 48 })
    },
    {
      id: 'atom-icon-button-pressed', group: 'Atoms', title: 'Icon button · pressed',
      width: 48, height: 48, background: '#17171A',
      render: () => U.btn({ icon: 'play', size: 48, pressed: true })
    },
    {
      id: 'atom-icon-button-disabled', group: 'Atoms', title: 'Icon button · disabled',
      width: 48, height: 48, background: '#17171A',
      render: () => U.btn({ icon: 'back', size: 48, disabled: true })
    },
    {
      id: 'atom-mode-inertia', group: 'Atoms', title: 'Scrubber mode · inertia',
      width: 32, height: 32, background: '#17171A',
      render: () => U.modeButton({ mode: 'inertia' })
    },
    {
      id: 'atom-mode-jump', group: 'Atoms', title: 'Scrubber mode · jump',
      width: 32, height: 32, background: '#17171A',
      render: () => U.modeButton({ mode: 'jump' })
    },
    {
      id: 'atom-play-44', group: 'Atoms', title: 'Play button · 44dp',
      width: 44, height: 44, background: '#17171A',
      render: () => U.btn({ icon: 'play', size: 44 })
    },
    {
      id: 'atom-icon-button-active', group: 'Atoms', title: 'Icon button · active',
      width: 48, height: 48, background: '#17171A',
      render: () => U.btn({ icon: 'play', size: 48, active: true })
    },
    {
      id: 'atom-icon-button-loading', group: 'Atoms', title: 'Icon button · loading',
      width: 48, height: 48, background: '#17171A',
      render: () => U.btn({ icon: 'play', size: 48, loading: true })
    },
    {
      id: 'atom-pause-44', group: 'Atoms', title: 'Pause button · 44dp',
      width: 44, height: 44, background: '#17171A',
      render: () => U.btn({ icon: 'pause', size: 44 })
    },
    {
      id: 'atom-heart-32', group: 'Atoms', title: 'Favorite · outline',
      width: 32, height: 32, background: '#17171A',
      render: () => '<span class="ui-heartbtn" style="position:static">' + U.icon('fav') + '</span>'
    },
    {
      id: 'atom-heart-32-on', group: 'Atoms', title: 'Favorite · active',
      width: 32, height: 32, background: '#17171A',
      render: () => '<span class="ui-heartbtn" style="position:static">' + U.icon('fav_filled') + '</span>'
    },
    {
      id: 'atom-pin-48', group: 'Atoms', title: 'Pinned site · 48dp',
      width: 48, height: 48, background: '#17171A',
      render: () => U.btn({ size: 48, title: 'Пин', html: U.favicon('VK', null, 'ui-favicon--avatar') })
    },
    {
      id: 'atom-progress-playpanel', group: 'Atoms', title: 'Play panel progress',
      width: 328, height: 32, background: '#17171A',
      render: () => U.progress({ progress: .39, buffered: .55, kind: 'playpanel' })
    },
    {
      id: 'atom-progress-markers', group: 'Atoms', title: 'Progress with timecodes',
      width: 328, height: 32, background: '#17171A',
      render: () => U.progress({ progress: .39, buffered: .55, markers: [.13, .27, .41, .57, .72, .86], kind: 'playpanel' })
    },
    {
      id: 'atom-scrubber', group: 'Atoms', title: 'Scrubber tape · 160 × 260',
      width: 160, height: 260, background: '#17171A',
      render: () => U.scrubber({ progress: .42, interacting: true, label: '1:23', height: 260 })
    },
    {
      id: 'atom-rate-hold', group: 'Atoms', title: 'Rate hold badge',
      width: 56, height: 36, background: '#17171A',
      render: () => U.rateBadge()
    },
    {
      id: 'atom-tab-active-dot', group: 'Atoms', title: 'Active tab dot',
      width: 8, height: 8, background: '#17171A',
      render: () => '<span class="ui-active-dot"></span>'
    },
    {
      id: 'atom-tab-card-inactive', group: 'Atoms', title: 'Tab card · inactive',
      width: 360, height: 49, background: '#202020',
      render: () => '<div class="ui-tabcard"><span class="ui-active-dot" style="visibility:hidden"></span><span class="ui-tabmain"><span class="ui-tabtitle">Статья</span><span class="ui-tabaddr">example.org/article</span></span><button class="ui-btn ui-tabclose">' + U.icon('close') + '</button></div>'
    },
    {
      id: 'atom-scrubber-idle', group: 'Atoms', title: 'Scrubber tape · idle',
      width: 160, height: 260, background: '#17171A',
      render: () => U.scrubber({ progress: .42, interacting: false, height: 260 })
    },
    {
      id: 'atom-tab-card', group: 'Atoms', title: 'Tab card · active',
      width: 360, height: 49, background: '#202020',
      render: () => '<div class="ui-tabcard"><span class="ui-active-dot"></span><span class="ui-tabmain"><span class="ui-tabtitle">Видео</span><span class="ui-tabaddr">m.vkvideo.ru/video-…</span></span><button class="ui-btn ui-tabclose">' + U.icon('close') + '</button></div>'
    },

    /* ---- Bars / panels ---- */
    {
      id: 'bar-url', group: 'Bars', title: 'URL bar · 384 × 64',
      width: 384, height: 64, background: '#17171A',
      render: () => U.urlBar({ url: 'm.vkvideo.ru/video-…', favorite: false })
    },
    {
      id: 'bar-url-favorite', group: 'Bars', title: 'URL bar · favorite',
      width: 384, height: 64, background: '#17171A',
      render: () => U.urlBar({ url: 'm.vkvideo.ru/video-…', favorite: true, focus: true })
    },
    {
      id: 'bar-nav', group: 'Bars', title: 'Navigation bar · pinned',
      width: 384, height: 64, background: '#17171A',
      render: () => U.navBar({ pin: true, pinLabel: 'VK' })
    },
    {
      id: 'bar-nav-disabled-back', group: 'Bars', title: 'Navigation bar · back disabled',
      width: 384, height: 64, background: '#17171A',
      render: () => U.navBar({ pin: true, pinLabel: 'VK', back: false })
    },
    {
      id: 'bar-nav-no-pin', group: 'Bars', title: 'Navigation bar · no pin',
      width: 384, height: 64, background: '#17171A',
      render: () => U.navBar({ pin: false })
    },

    /* ---- Pin ---- */
    {
      id: 'pin-hero', group: 'Pin', title: 'Pin · URL bar + nav bar',
      width: 384, height: 128, background: '#17171A',
      render: () => U.urlBar({ url: 'cntrl.digital', favorite: true, focus: true }) +
        U.navBar({ pin: true, pinLabel: 'C', side: 'swap' })
    },
    {
      id: 'pin-step-1', group: 'Pin', title: 'Pin · like the page',
      width: 384, height: 64, background: '#17171A',
      render: () => U.urlBar({ url: 'cntrl.digital', favorite: false, focus: true })
    },
    {
      id: 'pin-step-2', group: 'Pin', title: 'Pin · in favorites',
      width: 384, height: 64, background: '#17171A',
      render: () => U.urlBar({ url: 'cntrl.digital', favorite: true, focus: true })
    },
    {
      id: 'pin-step-3', group: 'Pin', title: 'Pin · long-press the heart',
      width: 384, height: 64, background: '#17171A',
      render: () => U.urlBar({ url: 'cntrl.digital', favorite: true, focus: true, pressed: true })
    },
    {
      id: 'pin-steps', group: 'Pin', title: 'Pin · three URL bar states',
      width: 384, height: 224, background: '#000',
      render: () => '<div style="display:flex;flex-direction:column;gap:8px;padding:8px 0;background:#000">' +
        U.urlBar({ url: 'cntrl.digital', favorite: false, focus: true }) +
        U.urlBar({ url: 'cntrl.digital', favorite: true, focus: true }) +
        U.urlBar({ url: 'cntrl.digital', favorite: true, focus: true, pressed: true }) +
        '</div>'
    },
    {
      id: 'pin-result', group: 'Pin', title: 'Pin · in the nav bar',
      width: 384, height: 64, background: '#17171A',
      render: () => U.navBar({ pin: true, pinLabel: 'C', side: 'swap' })
    },
    {
      id: 'bar-control', group: 'Bars', title: 'Fullscreen control bar · paused',
      width: 384, height: 64, background: '#17171A',
      render: () => U.controlBar({ playing: false, muted: false, cover: false, zoom: true })
    },
    {
      id: 'bar-control-playing', group: 'Bars', title: 'Fullscreen control bar · playing / muted / cover',
      width: 384, height: 64, background: '#17171A',
      render: () => U.controlBar({ playing: true, muted: true, cover: true, fullscreen: true, zoom: true })
    },
    {
      id: 'bar-control-vertical', group: 'Bars', title: 'Fullscreen control column · 64dp',
      width: 64, height: 384, background: '#17171A',
      render: () => U.controlBar({ playing: true, muted: false, cover: false, fullscreen: true, zoom: true, vertical: true })
    },
    {
      id: 'bar-fs-side', group: 'Bars', title: 'Clearview side bar · 64dp',
      width: 64, height: 320, background: '#17171A',
      render: () => U.fsBar({ playing: true, cover: true })
    },
    {
      id: 'play-panel-paused', group: 'Play panel', title: 'Play panel · paused, timecodes',
      width: 360, height: 114, background: '#101013',
      render: () => U.playPanel({ playing: false, muted: false, timecodes: true, next: true, markers: [.13, .27, .41, .57, .72, .86] })
    },
    {
      id: 'play-panel-playing', group: 'Play panel', title: 'Play panel · playing, timecodes',
      width: 360, height: 114, background: '#101013',
      render: () => U.playPanel({ playing: true, muted: false, timecodes: true, next: true, progress: .39, buffered: .55, markers: [.13, .27, .41, .57, .72, .86] })
    },
    {
      id: 'play-panel-playing-held', group: 'Play panel', title: 'Play panel · playing, timecodes, pressed',
      width: 360, height: 114, background: '#101013',
      render: () => U.playPanel({ playing: true, muted: false, timecodes: true, next: true, progress: .63, buffered: .74, markers: [.13, .27, .41, .57, .72, .86], pressed: { forward: true } })
    },
    {
      id: 'play-panel-muted-no-timecodes', group: 'Play panel', title: 'Play panel · muted, no timecodes',
      width: 360, height: 114, background: '#101013',
      render: () => U.playPanel({ playing: true, muted: true, timecodes: false, next: false, placeholder: 'Timecodes', progress: .62, buffered: .74 })
    },
    {
      id: 'play-panel-long-chapter', group: 'Play panel', title: 'Play panel · long chapter name',
      width: 360, height: 114, background: '#101013',
      render: () => U.playPanel({ playing: true, muted: false, timecodes: true, next: true, tc: 'Очень длинное название главы, которое должно уйти в прозрачность', progress: .22, buffered: .36, markers: [.17, .31, .52, .78] })
    },
    {
      id: 'play-panel-rate-hold', group: 'Play panel', title: 'Play panel · x2 hold',
      width: 360, height: 114, background: '#101013',
      render: () => U.playPanel({ playing: true, muted: false, timecodes: true, next: true, rateHold: true, progress: .39, buffered: .55, markers: [.13, .27, .41, .57, .72, .86] })
    },
    {
      id: 'play-panel-pressed', group: 'Play panel', title: 'Play panel · pressed forward',
      width: 360, height: 114, background: '#101013',
      render: () => U.playPanel({ playing: false, muted: false, timecodes: true, next: true, pressed: { forward: true }, markers: [.17, .34, .51] })
    },
    {
      id: 'bar-local-controls', group: 'Local', title: 'Local player controls · 64dp',
      width: 384, height: 64, background: '#17171A',
      render: () => '<div class="ui-local-controlbar">' + U.btn({ icon: 'pause', size: 48 }) + U.btn({ icon: 'forward', size: 48 }) + U.btn({ icon: 'replay', size: 48 }) + U.btn({ icon: 'zoom', size: 48 }) + U.btn({ icon: 'cover_on', size: 48 }) + U.btn({ icon: 'vol', size: 48 }) + '</div>'
    },
    {
      id: 'bar-local-nav', group: 'Local', title: 'Local player navigation · 64dp',
      width: 384, height: 64, background: '#17171A',
      render: () => '<div class="ui-local-navbar"><div class="ui-navgroup">' + U.btn({ icon: 'right_side', size: 48 }) + U.btn({ icon: 'back', size: 48 }) + U.btn({ icon: 'add', size: 48 }) + U.btn({ icon: 'tab', size: 48 }) + U.btn({ icon: 'folder', size: 48 }) + '</div><span class="ui-navspacer"></span>' + U.btn({ icon: 'dot', size: 48 }) + '</div>'
    },

    /* ---- Clearview / fullscreen pieces ---- */
    {
      id: 'fullscreen-landscape', group: 'Fullscreen', title: 'Fullscreen · landscape',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({ playing: true, progress: .39, buffered: .55, scrub: .42, mode: 'inertia' })
    },
    {
      id: 'clearview-normal', group: 'Fullscreen', title: 'Clearview · normal overlays',
      width: 832, height: 384, background: '#0b0b0e',
      render: () => U.clearviewScreen({ playing: true, cover: true, progress: .39, buffered: .55, markers: [.12, .26, .44, .67, .81], faded: false })
    },
    {
      id: 'clearview-faded', group: 'Fullscreen', title: 'Clearview · faded',
      width: 832, height: 384, background: '#0b0b0e',
      render: () => U.clearviewScreen({ playing: true, cover: true, progress: .39, buffered: .55, markers: [.12, .26, .44, .67, .81], faded: true })
    },
    {
      id: 'clearview-left', group: 'Fullscreen', title: 'Clearview · bars left',
      width: 832, height: 384, background: '#0b0b0e',
      render: () => U.clearviewScreen({ playing: true, cover: true, side: 'left', progress: .62, buffered: .74, markers: [.2, .43, .71], faded: false })
    },

    {
      id: 'screen-landscape', group: 'Screens', title: 'Landscape · browser, nav only',
      width: 832, height: 384, background: '#000',
      render: () => U.landscapeScreen({ videoImage: 'assets/yoga-landscape.jpg' })
    },

    /* ---- Tutorial: description-only states ---- */
    {
      id: 'tutorial-hero', group: 'Tutorial', title: 'Tutorial · landscape hero with scrubber',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        playing: true, progress: .39, buffered: .55, scrub: .42, mode: 'inertia',
        videoImage: 'assets/yoga-landscape.jpg'
      })
    },
    {
      id: 'tutorial-portrait', group: 'Tutorial', title: 'Tutorial · portrait fullscreen (vertical)',
      width: 384, height: 832, background: '#000',
      render: () => U.fullscreenPortrait({
        playing: true, progress: .39, buffered: .55, scrub: .42, mode: 'inertia',
        interacting: true, videoImage: 'assets/yoga-portrait.jpg'
      })
    },
    {
      id: 'tutorial-clearview', group: 'Tutorial', title: 'Tutorial · clearview, landscape',
      width: 832, height: 384, background: '#0b0b0e',
      render: () => U.clearviewScreen({
        playing: true, cover: true, progress: .39, buffered: .55,
        markers: [.12, .26, .44, .67, .81], faded: false,
        videoImage: 'assets/yoga-landscape.jpg'
      })
    },
    {
      id: 'tutorial-clearview-faded', group: 'Tutorial', title: 'Tutorial · clearview, faded controls',
      width: 832, height: 384, background: '#0b0b0e',
      render: () => U.clearviewScreen({
        playing: true, cover: true, progress: .39, buffered: .55,
        markers: [.12, .26, .44, .67, .81], faded: true,
        videoImage: 'assets/yoga-landscape.jpg'
      })
    },
    {
      id: 'tutorial-clearview-portrait', group: 'Tutorial', title: 'Tutorial · clearview, portrait',
      width: 384, height: 832, background: '#0b0b0e',
      render: () => U.clearviewScreen({
        portrait: true, playing: true, cover: true, progress: .39, buffered: .55,
        markers: [.12, .26, .44, .67, .81], faded: true,
        videoImage: 'assets/yoga-portrait.jpg'
      })
    },
    {
      id: 'tutorial-tabs', group: 'Tutorial', title: 'Tutorial · tabs with a local tab',
      width: 384, height: 832, background: '#000',
      render: () => U.device({
        system: true,
        app: U.tabsScreen({
          tabs: [
            { title: 'Видео', address: 'm.vkvideo.ru/video-…', active: true },
            { title: 'Локальный фильм', address: 'content://media/…', active: false }
          ]
        })
      })
    },
    {
      id: 'tutorial-local', group: 'Tutorial', title: 'Tutorial · local player',
      width: 384, height: 832, background: '#000',
      render: () => U.localScreen({
        playing: true, muted: false, cover: false, progress: .28, buffered: .45,
        scrub: .3, videoImage: 'assets/yoga-portrait.jpg'
      })
    },
    {
      id: 'tutorial-pan-scan-on', group: 'Tutorial', title: 'Tutorial · Pan & Scan on',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        playing: true, cover: true, progress: .39, buffered: .55, scrub: .42,
        mode: 'inertia', videoImage: 'assets/pan-scan-on.jpg'
      })
    },
    {
      id: 'tutorial-pan-scan-off', group: 'Tutorial', title: 'Tutorial · Pan & Scan off',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        playing: true, cover: false, progress: .39, buffered: .55, scrub: .42,
        mode: 'inertia', videoImage: 'assets/pan-scan-off.jpg'
      })
    },

    {
      id: 'tutorial-hand-left', group: 'Tutorial', title: 'Tutorial · left-hand fullscreen',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        side: 'left', playing: true, progress: .39, buffered: .55, scrub: .42,
        mode: 'inertia', videoImage: 'assets/yoga-landscape.jpg'
      })
    },
    {
      id: 'tutorial-pan-scan-clearview', group: 'Tutorial', title: 'Tutorial · Pan & Scan in Clearview',
      width: 832, height: 384, background: '#0b0b0e',
      render: () => U.clearviewScreen({
        playing: true, cover: true, progress: .39, buffered: .55,
        markers: [.12, .26, .44, .67, .81], videoImage: 'assets/pan-scan-on.jpg'
      })
    },
    {
      id: 'tutorial-zoom-before', group: 'Tutorial', title: 'Tutorial · zoom before',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        playing: true, cover: false, progress: .39, buffered: .55, scrub: .42,
        mode: 'inertia', videoImage: 'assets/joker.jpg'
      })
    },
    {
      id: 'tutorial-zoom-after', group: 'Tutorial', title: 'Tutorial · zoom 1.5x, panned left',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        playing: true, cover: false, progress: .39, buffered: .55, scrub: .42,
        mode: 'inertia', videoImage: 'assets/joker.jpg',
        videoZoom: 1.5, videoPanX: 0, videoPanY: 50, zoomActive: true
      })
    },
    {
      id: 'tutorial-zoom-area', group: 'Tutorial', title: 'Tutorial · zoom area schematic',
      width: 832, height: 384, background: '#0b0b0e',
      render: () => `<div style="position:relative;width:832px;height:384px;overflow:hidden;background:#0b0b0e;color:#fff;font-family:Roboto,Arial,sans-serif">
  <img src="assets/joker.jpg" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.28">
  <div style="position:absolute;left:16.666%;top:16.666%;width:66.666%;height:66.666%;overflow:hidden;border:2px solid #E2104C;background:#000">
    <img src="assets/joker.jpg" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">
  </div>
</div>`
    },
    {
      id: 'tutorial-zoom-bounds', group: 'Tutorial', title: 'Tutorial · zoom bounds schematic',
      width: 832, height: 384, background: '#0b0b0e',
      render: () => `<div style="position:relative;width:832px;height:384px;overflow:hidden;background:#0b0b0e">
  <img src="assets/joker.jpg" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.26">
  <div style="position:absolute;left:16.666%;top:16.666%;width:66.666%;height:66.666%;overflow:hidden;border:2px solid #E2104C;background:#000">
    <img src="assets/joker.jpg" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.85">
  </div>
  <div style="position:absolute;left:2%;top:2%;width:96%;height:96%;border:2px dashed rgba(255,255,255,.55);box-sizing:border-box;border-radius:6px"></div>
</div>`
    },

    {
      id: 'tutorial-scrubber-progress', group: 'Tutorial', title: 'Tutorial · scrubber with vertical progress',
      width: 200, height: 384, background: '#000',
      render: () => '<div style="position:relative;width:200px;height:384px;overflow:hidden;background:#000">' +
        '<div style="position:absolute;inset:0;background:url(assets/yoga-landscape.jpg) center/cover no-repeat;opacity:.85"></div>' +
        '<div style="position:absolute;right:0;top:0;bottom:0;width:160px">' +
          U.scrubber({ progress: .42, height: 384, interacting: true }) +
        '</div>' +
        '<div style="position:absolute;right:0;top:0;bottom:0">' +
          U.verticalProgress({ progress: .39, buffered: .55 }) +
        '</div>' +
        '</div>'
    },
    {
      id: 'tutorial-button-replay', group: 'Tutorial', title: 'Tutorial · round replay button',
      width: 64, height: 64, background: '#0f0f11',
      render: () => '<div style="width:64px;height:64px;display:flex;align-items:center;justify-content:center;background:#0f0f11">' +
        U.btn({ icon: 'replay', size: 48, semi: true, title: 'Назад' }) +
        '</div>'
    },
    {
      id: 'tutorial-button-forward', group: 'Tutorial', title: 'Tutorial · round forward button',
      width: 64, height: 64, background: '#0f0f11',
      render: () => '<div style="width:64px;height:64px;display:flex;align-items:center;justify-content:center;background:#0f0f11">' +
        U.btn({ icon: 'forward', size: 48, semi: true, title: 'Вперёд' }) +
        '</div>'
    },
    {
      id: 'tutorial-tabs-web', group: 'Tutorial', title: 'Tutorial · tabs with web tabs',
      width: 384, height: 832, background: '#000',
      render: () => U.device({
        system: true,
        app: U.tabsScreen({
          tabs: [
            { title: 'Видео', address: 'm.vkvideo.ru/video-…', active: true },
            { title: 'Статья', address: 'example.org/article', active: false },
            { title: 'Подкаст', address: 'example.org/podcast', active: false }
          ]
        })
      })
    },
    {
      id: 'tutorial-extensions', group: 'Tutorial', title: 'Tutorial · extensions, installed',
      width: 384, height: 832, background: '#000',
      render: () => U.device({ system: true, app: U.extensionsScreen({ installed: true, enabled: true }) })
    },
    {
      id: 'tutorial-extensions-install', group: 'Tutorial', title: 'Tutorial · extensions, available',
      width: 384, height: 832, background: '#000',
      render: () => U.device({ system: true, app: U.extensionsScreen({ installed: false, enabled: false }) })
    },
    {
      id: 'tutorial-control-normal', group: 'Tutorial', title: 'Tutorial · control bar, normal',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        playing: true, progress: .39, buffered: .55, scrub: .42,
        mode: 'inertia', videoImage: 'assets/yoga-landscape.jpg'
      })
    },
    {
      id: 'tutorial-control-x2', group: 'Tutorial', title: 'Tutorial · control bar, x2',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        playing: true, rateHold: true, progress: .39, buffered: .55, scrub: .42,
        mode: 'inertia', videoImage: 'assets/yoga-landscape.jpg'
      })
    },
    {
      id: 'tutorial-fullscreen-jump', group: 'Tutorial', title: 'Tutorial · fullscreen, jump mode',
      width: 832, height: 384, background: '#000',
      render: () => U.fullscreenLandscape({
        playing: true, progress: .39, buffered: .55, scrub: .42,
        mode: 'jump', videoImage: 'assets/yoga-landscape.jpg'
      })
    },
    {
      id: 'tutorial-playpanel-en', group: 'Tutorial', title: 'Tutorial · Play panel, English',
      width: 360, height: 114, background: '#17171A',
      render: () => U.playPanel({
        playing: true, muted: false, ratio: '16:9', quality: 'HD',
        timecodes: true, next: true, tc: 'Intro', nextLabel: 'Next',
        progress: .39, buffered: .55, markers: [.13, .27, .41, .57, .72, .86],
        elapsed: '0:00', remaining: '−33:03'
      })
    },
    {
      id: 'tutorial-tabs-en', group: 'Tutorial', title: 'Tutorial · tabs with a local tab, English',
      width: 384, height: 832, background: '#000',
      render: () => U.device({
        system: true,
        app: U.tabsScreen({
          tabs: [
            { title: 'Video', address: 'm.vkvideo.ru/video-…', active: true },
            { title: 'Local file', address: 'content://media/…', active: false }
          ]
        })
      })
    },
    {
      id: 'tutorial-tabs-web-en', group: 'Tutorial', title: 'Tutorial · web tabs, English',
      width: 384, height: 832, background: '#000',
      render: () => U.device({
        system: true,
        app: U.tabsScreen({
          tabs: [
            { title: 'Video', address: 'm.vkvideo.ru/video-…', active: true },
            { title: 'Article', address: 'example.org/article', active: false },
            { title: 'Podcast', address: 'example.org/podcast', active: false }
          ]
        })
      })
    },
    {
      id: 'tutorial-playpanel-ratio-169-en', group: 'Tutorial', title: 'Tutorial · Play panel ratio 16:9, English',
      width: 384, height: 832, background: '#000',
      render: () => panelRatioScreen('16:9', '16 / 9', 'Intro')
    },
    {
      id: 'tutorial-playpanel-ratio-43-en', group: 'Tutorial', title: 'Tutorial · Play panel ratio 4:3, English',
      width: 384, height: 832, background: '#000',
      render: () => panelRatioScreen('4:3', '4 / 3', 'Intro')
    },
    {
      id: 'tutorial-playpanel-ratio-54-en', group: 'Tutorial', title: 'Tutorial · Play panel ratio 5:4, English',
      width: 384, height: 832, background: '#000',
      render: () => panelRatioScreen('5:4', '5 / 4', 'Intro')
    },
    {
      id: 'tutorial-playpanel-ratio-169', group: 'Tutorial', title: 'Tutorial · Play panel ratio 16:9',
      width: 384, height: 832, background: '#000',
      render: () => panelRatioScreen('16:9', '16 / 9')
    },
    {
      id: 'tutorial-playpanel-ratio-43', group: 'Tutorial', title: 'Tutorial · Play panel ratio 4:3',
      width: 384, height: 832, background: '#000',
      render: () => panelRatioScreen('4:3', '4 / 3')
    },
    {
      id: 'tutorial-playpanel-ratio-54', group: 'Tutorial', title: 'Tutorial · Play panel ratio 5:4',
      width: 384, height: 832, background: '#000',
      render: () => panelRatioScreen('5:4', '5 / 4')
    },

    /* ---- Screens ---- */
    /* ---- Screens ---- */
    {
      id: 'screen-main', group: 'Screens', title: 'Main · portrait, no play panel',
      width: 384, height: 832, background: '#000',
      render: () => U.mainScreen({})
    },
    {
      id: 'screen-vk-paused', group: 'Screens', title: 'VK video · paused, with play panel',
      width: 384, height: 832, background: '#000',
      render: () => U.mainScreen({
        playPanel: { playing: false, muted: false, timecodes: true, next: true, markers: [.13, .27, .41, .57, .72, .86] },
        nav: { pin: true, pinLabel: 'VK' }
      })
    },
    {
      id: 'screen-vk-playing', group: 'Screens', title: 'VK video · playing, timecodes',
      width: 384, height: 832, background: '#000',
      render: () => U.mainScreen({
        playPanel: { playing: true, muted: false, timecodes: true, next: true, progress: .39, buffered: .55, markers: [.13, .27, .41, .57, .72, .86] },
        nav: { pin: true, pinLabel: 'VK' }
      })
    },
    {
      id: 'screen-vk-no-timecodes', group: 'Screens', title: 'VK video · no timecodes',
      width: 384, height: 832, background: '#000',
      render: () => U.mainScreen({
        playPanel: { playing: true, muted: true, timecodes: false, next: false, placeholder: 'Timecodes', progress: .62, buffered: .74 },
        nav: { pin: true, pinLabel: 'VK' }
      })
    },
    {
      id: 'screen-fullscreen-portrait', group: 'Screens', title: 'Fullscreen · portrait',
      width: 384, height: 832, background: '#000',
      render: () => U.fullscreenPortrait({ playing: true, progress: .39, buffered: .55, scrub: .42, mode: 'inertia' })
    },
    {
      id: 'screen-local-paused', group: 'Screens', title: 'Local player · paused',
      width: 384, height: 832, background: '#000',
      render: () => U.localScreen({ playing: false, muted: true, cover: true, progress: .28, buffered: .45, scrub: .3 })
    },
    {
      id: 'screen-tabs', group: 'Screens', title: 'Tabs · filled',
      width: 384, height: 832, background: '#000',
      render: () => U.device({ system: true, app: U.tabsScreen({}) })
    },
    {
      id: 'screen-tabs-empty', group: 'Screens', title: 'Tabs · empty, no favorites',
      width: 384, height: 832, background: '#000',
      render: () => U.device({ system: true, app: U.tabsScreen({ favorites: [], tabs: [], showFav: false }) })
    },
    {
      id: 'screen-local', group: 'Screens', title: 'Local player · portrait',
      width: 384, height: 832, background: '#000',
      render: () => U.localScreen({ playing: true, muted: false, cover: false, progress: .28, buffered: .45, scrub: .3 })
    }
  ];

  window.UI_KIT_FIXTURES = fixtures;
})();
