'use strict';

// ============================================================
// РАННИЙ МАРКЕР — до bootstrap() и до любых await/timer.
// Нужен, чтобы content.js/приложение могли отличить
// «скрипта нет вообще» от «скрипт есть, но API не виден».
// ============================================================
window.__sollorLoaded = '12.44';


// ============================================================
// Лог (только console/массив; экранная панель — в нативе)
// ============================================================
var SOLLOR_LOG_MAX = 200;

window.__sollorLog = [];
window.Sollor = window.Sollor || {};
function sLog(msg) { window.Sollor.log('video', msg); }
window.Sollor.log = function (layer, msg) {
  var time = new Date();
  var stamp = String(time.getMinutes()).padStart(2, '0') + ':' +
              String(time.getSeconds()).padStart(2, '0');
  var text = '[' + stamp + '][' + (layer || 'js') + '] ' + msg;
  window.__sollorLog.push(text);
  if (window.__sollorLog.length > SOLLOR_LOG_MAX) window.__sollorLog.shift();
  try { console.log('[Sollor]', text); } catch (e) {}
};

window.Sollor.log('js', 'sollor.js ' + window.__sollorLoaded + ' загружен, readyState=' + document.readyState);

(function() {
  // ===== КОНСТАНТЫ =====
  var RATE_UPDATE_MS = 100;      // drag: не чаще 100мс (было 200)
  var INERTIA_RATE_UPDATE_MS = 50; // inertia: 50мс или дельта 0.75 (было 100)
  var MSE_INERTIA_RATE_UPDATE_MS = 100; // VK/MSE: исходное затухание 100мс
  const END_GAP = 0.15;
  const PX_PER_SECOND = 12;
  const TOOLTIP_HIDE_DELAY = 300;
  const SEEK_IDLE_MS = 100;

  const INERTIA_FRICTION = 0.92;
  const INERTIA_MIN_VELOCITY = 50;
  const INERTIA_STOP_VELOCITY = 10;
  const INERTIA_MAX_SPEED = 5000;
  const HISTORY_SAMPLES = 15;
  const MAX_INERTIA_DELTA = 0.05;

  const TICK_BUFFER_PX = 30;
  const SYNC_INTERVAL_MS = 1000;
  const SYNC_STALE_MS = 1500;
  const BUFFER_SAFETY_MS = 5000;
  const PLAYERJS_TIMEOUT_MS = 3000;

  const AUTO_INIT_INTERVAL_MS = 500;
  const MAX_AUTO_INIT_ATTEMPTS = 60;

  const QS = new URLSearchParams(location.search);
  const DISABLED = QS.get('sollor') === 'off';

  // ===== ORIENTATION PROBE =====
  // Перехватывает попытки сайта запросить ориентацию (включая отклонённые),
  // чтобы отличить «сайт ничего не просит» от «сайт попросил, но не вышло».
  function installOrientationProbe() {
    try {
      if (window.__sollorOrientProbeInstalled) return;
      window.__sollorOrientProbeInstalled = true;
      var probe = window.__sollorOrientProbe = {
        lockCalls: 0, accepted: 0, rejected: 0, calls: [], lastTarget: '', lastResult: '', lastRejected: '',
        fullscreen: false, videoW: 0, videoH: 0, result: '', timer: 0, seq: 0
      };
      function oLog(msg) { try { sLog('ORIENT ' + msg); } catch (e) {} }
      function readVideo() {
        try {
          var fe = document.fullscreenElement || document.webkitFullscreenElement;
          var v = fe ? findVideoIn(fe) : null;
          if (!v) v = findVideo();
          if (v) {
            probe.videoW = Number(v.videoWidth) || 0;
            probe.videoH = Number(v.videoHeight) || 0;
          }
          return v;
        } catch (e) { return null; }
      }
      function recordCall(source, target) {
        probe.lockCalls++;
        probe.lastTarget = String(target);
        probe.calls.push({ source: source, target: String(target), t: Date.now() });
        if (probe.calls.length > 20) probe.calls.shift();
        if (document.fullscreenElement || document.webkitFullscreenElement) probe.result = 'site';
        oLog('lock call source=' + source + ' target=' + target +
             ' fullscreen=' + !!(document.fullscreenElement || document.webkitFullscreenElement));
      }
      function wrapPromise(p, target) {
        try {
          if (p && typeof p.then === 'function') {
            p.then(function () {
              probe.accepted++;
              probe.lastResult = 'ok';
              oLog('lock result ok target=' + target);
            }, function (e) {
              probe.rejected++;
              probe.lastResult = 'rejected';
              probe.lastRejected = String((e && (e.name || e.message)) || e);
              oLog('lock result rejected target=' + target + ' err=' + probe.lastRejected);
            });
          }
        } catch (e) {}
        return p;
      }
      try {
        var so = screen.orientation;
        if (so) {
          var proto = Object.getPrototypeOf(so);
          var d = proto && Object.getOwnPropertyDescriptor(proto, 'lock');
          if (d && typeof d.value === 'function') {
            var origLock = d.value;
            var wrappedLock = function (target) {
              recordCall('screen.orientation.lock', target);
              var p;
              try { p = origLock.apply(this, arguments); }
              catch (e) {
                probe.lastResult = 'thrown';
                probe.lastRejected = String(e);
                oLog('lock result thrown target=' + target + ' err=' + e);
                throw e;
              }
              return wrapPromise(p, target);
            };
            try {
              Object.defineProperty(proto, 'lock', {
                configurable: true, enumerable: d.enumerable, writable: true, value: wrappedLock
              });
            } catch (e1) {
              try { so.lock = wrappedLock; } catch (e2) {}
            }
          }
        }
        var legacy = ['mozLockOrientation', 'mozUnlockOrientation', 'lockOrientation'];
        legacy.forEach(function (name) {
          try {
            var fn = screen[name];
            if (typeof fn !== 'function') return;
            screen[name] = function (target) {
              if (name.indexOf('Unlock') < 0) recordCall('screen.' + name, target);
              var p = fn.apply(screen, arguments);
              if (typeof p !== 'undefined') return wrapPromise(p, target);
              return p;
            };
          } catch (e) {}
        });
      } catch (e) { oLog('install error ' + e); }

      function onFullscreen() {
        var fe = document.fullscreenElement || document.webkitFullscreenElement;
        probe.fullscreen = !!fe;
        var seq = ++probe.seq;
        if (probe.timer) { clearTimeout(probe.timer); probe.timer = 0; }
        if (!fe) {
          probe.result = 'exit';
          oLog('fullscreen false');
          try { setPlayerUiHidden(false); restoreGenericOverlays(); restoreHardHidden(); } catch (e) {}
          return;
        }
        var before = probe.lockCalls;
        probe.result = 'waiting';
        var v = readVideo();
        oLog('fullscreen true video=' + (v ? 'yes' : 'no') +
             ' size=' + probe.videoW + 'x' + probe.videoH + ' lockCallsBefore=' + before);
        probe.timer = setTimeout(function () {
          if (seq !== probe.seq) return;
          readVideo();
          if (probe.result !== 'site') {
            probe.result = (probe.lockCalls > before) ? 'site' : 'none';
          }
          oLog('probe result id=' + seq + ' result=' + probe.result +
               ' newLockCalls=' + (probe.lockCalls - before) +
               ' video=' + probe.videoW + 'x' + probe.videoH +
               ' target=' + (probe.lastTarget || '-'));
          try { emitState(); } catch (e) {}
        }, 300);
      }
      document.addEventListener('fullscreenchange', onFullscreen, true);
      document.addEventListener('webkitfullscreenchange', onFullscreen, true);
      document.addEventListener('loadedmetadata', function () {
        readVideo();
        oLog('metadata size=' + probe.videoW + 'x' + probe.videoH);
      }, true);
      window.addEventListener('resize', function () {
        if (!document.fullscreenElement && !document.webkitFullscreenElement) return;
        readVideo();
        oLog('resize size=' + probe.videoW + 'x' + probe.videoH +
             ' vp=' + window.innerWidth + 'x' + window.innerHeight);
      }, true);
      try {
        if (screen.orientation && screen.orientation.addEventListener) {
          screen.orientation.addEventListener('change', function () {
            oLog('orientation change type=' + screen.orientation.type +
                 ' angle=' + screen.orientation.angle);
          });
        }
      } catch (e) {}
      window.addEventListener('orientationchange', function () {
        oLog('orientationchange vp=' + window.innerWidth + 'x' + window.innerHeight);
      });
    } catch (e) { try { sLog('ORIENT probe install failed ' + e); } catch (e2) {} }
  }
  installOrientationProbe();

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const formatTime = (t) => {
    if (!t || Number.isNaN(t) || t < 0) return '0:00';
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  // ===== ВИЗУАЛЬНЫЙ ЛОГ =====
  let toastEl = null;
  // ===== CSS =====

  // Кнопка play самого плеера VK дублирует нашу — скрываем всегда.

  function deepQuery(sel, root) {
    const out = [];
    (function walk(node) {
      if (!node) return;
      try { node.querySelectorAll && node.querySelectorAll(sel).forEach(n => out.push(n)); } catch (e) {}
      let kids = [];
      try { kids = node.querySelectorAll('*'); } catch (e) { kids = []; }
      kids.forEach(k => { if (k.shadowRoot) walk(k.shadowRoot); });
    })(root || document);
    return out;
  }

  function videoArea(v) {
    try { const r = v.getBoundingClientRect(); return (r.width || 0) * (r.height || 0); } catch (e) { return 0; }
  }

  function collectShadowRoots() {
    const roots = [];
    (function walk(node) {
      let kids = [];
      try { kids = node.querySelectorAll('*'); } catch (e) { return; }
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (k.shadowRoot) { roots.push(k.shadowRoot); walk(k.shadowRoot); }
      }
    })(document);
    return roots;
  }

  const VK_UI_SELECTOR =
    '[data-testid="unstarted-thumb"],.unstarted-thumb,' +
    '[data-testid="player_controls"],[class*="PlayerOverlayContainer"],' +
    '[data-testid="player-overlay-container"],.wrapper-bottom,.overlay-container,' +
    '.playButton,.playButtonBackground,[data-testid="play-btn"],[data-testid="btn-next"],' +
    '[data-testid="autoplay-next-toggle"],.top-gradient-mobile,' +
    '[data-testid="subtitles-container"],.subtitles-caption,.subtitles-container,' +
    '.overlay-mobile,.wrapper-top-right,.btn-m--prev,[data-testid="btn-prev"],' +
    '[data-testid="prev-btn"],[class*="prevButton"],[class*="ButtonBackground"]';
  const VK_UI_CSS = VK_UI_SELECTOR + '{display:none !important;visibility:hidden !important;pointer-events:none !important}';
  let hiddenUiStyle = null;
  const shadowUiStyles = [];
  let hideUiTimer = null;

  function setPlayerUiHidden(hide) {
    try {
      if (hide) {
        if (!hiddenUiStyle) {
          hiddenUiStyle = document.createElement('style');
          hiddenUiStyle.id = 'sollor-hide-player-ui';
          hiddenUiStyle.textContent =
            'video::-webkit-media-controls{display:none !important}' +
            'video::-webkit-media-controls-enclosure{display:none !important}' +
            '.jw-controls,.jw-controls-backdrop,.vjs-control-bar,.vjs-big-play-button,' +
            '.plyr__controls,.plyr__control{display:none !important}' +
            VK_UI_CSS;
          (document.head || document.documentElement).appendChild(hiddenUiStyle);
        }
        // ВКонтакте держит контролы в shadow DOM — стиль нужен внутри каждого root
        const roots = collectShadowRoots();
        for (let i = 0; i < roots.length; i++) {
          try {
            if (roots[i].querySelector('#sollor-hide-player-ui-shadow')) continue;
            const st = document.createElement('style');
            st.id = 'sollor-hide-player-ui-shadow';
            st.textContent = VK_UI_CSS;
            roots[i].appendChild(st);
            shadowUiStyles.push(st);
          } catch (e) {}
        }
        const list = deepQuery('video');
        for (let i = 0; i < list.length; i++) { try { list[i].controls = false; } catch (e) {} }

        // Плеер VK пересоздаёт shadow DOM при смене качества/рекламы,
        // поэтому правила нужно накатывать заново
        if (!hideUiTimer) {
          hideUiTimer = setInterval(function () {
            if (!hiddenUiStyle) { clearInterval(hideUiTimer); hideUiTimer = null; return; }
            if (!document.fullscreenElement && !document.webkitFullscreenElement) {
              setPlayerUiHidden(false);
              restoreGenericOverlays();
              restoreHardHidden();
              sLog('hide ui auto-restored (not fullscreen)');
              return;
            }
            hideGenericOverlays();
            const roots = collectShadowRoots();
            for (let i = 0; i < roots.length; i++) {
              try {
                if (roots[i].querySelector('#sollor-hide-player-ui-shadow')) continue;
                const st = document.createElement('style');
                st.id = 'sollor-hide-player-ui-shadow';
                st.textContent = VK_UI_CSS;
                roots[i].appendChild(st);
                shadowUiStyles.push(st);
              } catch (e) {}
            }
          }, 700);
        }
      } else {
        if (hideUiTimer) { clearInterval(hideUiTimer); hideUiTimer = null; }
        if (hiddenUiStyle) { hiddenUiStyle.remove(); hiddenUiStyle = null; }
        while (shadowUiStyles.length) {
          const st = shadowUiStyles.pop();
          try { st.remove(); } catch (e) {}
        }
      }
    } catch (e) {}
  }


  // Прячем любые слои, накрывающие видео: контролы, подложки, оверлеи.
  const genericHidden = [];
  function hideGenericOverlays() {
    try {
      let root = document.fullscreenElement || document.webkitFullscreenElement;
      if (!root) return 0;
      const vids = deepQuery('video');
      if (!vids.length) return 0;
      const v = vids[0];
      const vr = v.getBoundingClientRect();
      const videoArea = Math.max(1, vr.width * vr.height);

      // поднимаемся от видео к корню фулскрина и смотрим соседей
      let node = v;
      let count = 0;
      while (node && node !== root && node.parentElement) {
        const parent = node.parentElement;
        const kids = parent.children;
        for (let i = 0; i < kids.length; i++) {
          const el = kids[i];
          if (el === node) continue;
          if (el.tagName === 'VIDEO') continue;
          if (el.getAttribute('data-sollor-hidden') === '1') continue;
          const r = el.getBoundingClientRect();
          const area = r.width * r.height;
          if (area < videoArea * 0.25) continue;    // мелкие элементы не трогаем
          let pos = '';
          try { pos = getComputedStyle(el).position; } catch (e) {}
          if (pos !== 'absolute' && pos !== 'fixed') continue;
          try {
            el.style.setProperty('display', 'none', 'important');
            el.setAttribute('data-sollor-hidden', '1');
            genericHidden.push(el);
            count++;
          } catch (e) {}
        }
        node = parent;
      }
      if (count) sLog('скрыто оверлеев плеера: ' + count);
      return count;
    } catch (e) { return 0; }
  }

  function restoreGenericOverlays() {
    while (genericHidden.length) {
      const el = genericHidden.pop();
      try {
        el.style.removeProperty('display');
        el.removeAttribute('data-sollor-hidden');
      } catch (e) {}
    }
  }


  // Жёсткое скрытие: убираем всё вокруг видео, оставляя только путь до него.
  const hardHidden = [];
  function hardHideAroundVideo() {
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      const vids = deepQuery('video');
      if (!vids.length) return 0;
      const v = vids[0];
      let node = v;
      let count = 0;
      let guard = 0;
      while (node && guard++ < 50) {
        const parent = node.parentNode;
        if (!parent) break;
        const kids = parent.children;
        if (kids) {
          for (let i = 0; i < kids.length; i++) {
            const el = kids[i];
            if (el === node) continue;
            if (el.tagName === 'VIDEO') continue;
            if (el.getAttribute('data-sollor-hard') === '1') continue;
            try {
              el.style.setProperty('display', 'none', 'important');
              el.setAttribute('data-sollor-hard', '1');
              hardHidden.push(el);
              count++;
            } catch (e) {}
          }
        }
        if (parent === fsEl) break;
        node = parent.host ? parent.host : parent;
        if (!node || node === document || node === document.documentElement) break;
      }
      if (count) sLog('hard hide: ' + count + ' элементов вокруг видео');
      return count;
    } catch (e) { return 0; }
  }

  function restoreHardHidden() {
    while (hardHidden.length) {
      const el = hardHidden.pop();
      try {
        el.style.removeProperty('display');
        el.removeAttribute('data-sollor-hard');
      } catch (e) {}
    }
  }

  function applyHideAll() {
    setPlayerUiHidden(true);
    // «Жёсткую» чистку применяем только к VK: на других сайтах она может
    // сломать разметку плеера (черный контейнер после выхода из фулскрина).
    try {
      const host = location.hostname || '';
      if (/vk(video)?\.(com|ru)$/.test(host) || /\.vk\.com$/.test(host) || /\.vkvideo\.ru$/.test(host)) {
        hardHideAroundVideo();
      }
    } catch (e) {}
    const hidden = hideGenericOverlays();
    try {
      const roots = collectShadowRoots();
      let candidates = 0;
      for (let i = 0; i < roots.length; i++) {
        try {
          const list = roots[i].querySelectorAll('[class*="control"],[class*="Control"],[class*="overlay"],[class*="Overlay"],[class*="panel"]');
          candidates += list.length;
        } catch (e) {}
      }
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      let dump = '';
      try {
        const vids = deepQuery('video');
        const vr = vids.length ? vids[0].getBoundingClientRect() : null;
        const all = document.querySelectorAll('body *');
        let shown = 0;
        for (let i = 0; i < all.length && shown < 8; i++) {
          const el = all[i];
          const r = el.getBoundingClientRect();
          if (r.width < 40 || r.height < 40) continue;
          if (vr && (r.left > vr.right || r.right < vr.left || r.top > vr.bottom || r.bottom < vr.top)) continue;
          let pos = '';
          try { pos = getComputedStyle(el).position; } catch (e) {}
          let vis = '';
          try { vis = getComputedStyle(el).visibility + '/' + getComputedStyle(el).opacity; } catch (e) {}
          dump += ' [' + el.tagName + '.' + String(el.className || '').slice(0, 30) +
                  ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + pos + ' ' + vis + ']';
          shown++;
        }
      } catch (e) {}
      // Ищем все кнопки поверх видео, включая shadow DOM
      let buttons = '';
      try {
        const vids2 = deepQuery('video');
        const vr2 = vids2.length ? vids2[0].getBoundingClientRect() : null;
        const scan = function (root) {
          let list = [];
          try { list = root.querySelectorAll('button,[role="button"],[class*="play"],[class*="Play"],[data-testid]'); } catch (e) {}
          for (let i = 0; i < list.length && buttons.length < 600; i++) {
            const el = list[i];
            const r = el.getBoundingClientRect();
            if (r.width < 10 || r.height < 10) continue;
            if (vr2 && (r.left > vr2.right || r.right < vr2.left || r.top > vr2.bottom || r.bottom < vr2.top)) continue;
            buttons += ' [' + el.tagName + '.' + String(el.className || '').slice(0, 24) +
                       ' t=' + (el.getAttribute('data-testid') || '') +
                       ' a=' + (el.getAttribute('aria-label') || '').slice(0, 18) +
                       ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ']';
          }
        };
        scan(document);
        for (let i = 0; i < roots.length; i++) scan(roots[i]);
      } catch (e) {}
      sLog('hide ui: roots=' + roots.length + ', candidates=' + candidates +
           ', hidden=' + hidden + ', fs=' + (fsEl ? fsEl.tagName : 'none') + '; over video:' + dump + '; buttons:' + buttons);
    } catch (e) {}
  }

  function findVideoIn(el) {
    if (!el) return null;
    if (el.tagName === 'VIDEO') return el;
    let v = null;
    try { v = el.querySelector('video'); } catch (e) {}
    if (v) return v;
    try {
      const all = el.querySelectorAll('*');
      for (let i = 0; i < all.length; i++) {
        if (all[i].shadowRoot) {
          v = findVideoIn(all[i].shadowRoot);
          if (v) return v;
        }
      }
    } catch (e) {}
    return null;
  }

  function findVideo() {
    // 1) видео, для которого мы уже шлём состояние
    const shared = window.__sollorStateVideo;
    if (shared && shared.isConnected && shared.tagName === 'VIDEO') return shared;
    // 2) видео фулскрина (сам VIDEO или внутри контейнера, с shadow DOM)
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      if (fsEl.tagName === 'VIDEO') return fsEl;
      const v = findVideoIn(fsEl);
      if (v) return v;
    }
    // 3) fallback: без выбора по площади/кэша
    let list = [];
    try { list = deepQuery('video'); } catch (e) {}
    const pool = list.filter(v => v && v.isConnected && videoArea(v) > 0);
    if (!pool.length) return null;
    return pool.find(v => !v.paused) ||
           pool.find(v => isFinite(v.duration) && v.duration > 0) ||
           pool[0];
  }

  function sendKey(k, video) {
    let sent = 0;
    [document, window].forEach(target => {
      if (!target || !target.dispatchEvent) return;
      try {
        const down = new KeyboardEvent('keydown', {
          key: k.key, code: k.code, bubbles: true, cancelable: true, composed: true
        });
        const up = new KeyboardEvent('keyup', {
          key: k.key, code: k.code, bubbles: true, cancelable: true, composed: true
        });
        target.dispatchEvent(down);
        target.dispatchEvent(up);
        sent++;
      } catch (e) {}
    });
    if (video && video.dispatchEvent) {
      try {
        if (video.focus) video.focus();
        video.dispatchEvent(new KeyboardEvent('keydown', { key: k.key, code: k.code, bubbles: true, cancelable: true, composed: true }));
        video.dispatchEvent(new KeyboardEvent('keyup', { key: k.key, code: k.code, bubbles: true, cancelable: true, composed: true }));
        sent++;
      } catch (e) {}
    }
    return sent;
  }

  function tryLevel1(action, value, video) {
    if (!video) return { ok: false, reason: 'нет <video>' };
    const step = (typeof value === 'number') ? value : 10;
    try {
      switch (action) {
        case 'toggle_play':
        case 'play':
        case 'pause': {
          const wantPause = (action === 'pause') || (action === 'toggle_play' && !video.paused);
          if (wantPause) {
            video.pause();
          } else {
            const tryPlay = function () {
              try {
                const p = video.play();
                if (p && p.catch) {
                  p.catch(err => {
                    sLog('L1 play() отклонён: ' + err);
                    // AbortError: элемент ещё догружается — пробуем ещё раз
                    if (String(err && err.name) === 'AbortError') {
                      setTimeout(function () {
                        try {
                          const r = video.play();
                          if (r && r.catch) r.catch(function (e2) {
                            sLog('повтор play() не удался: ' + e2 + ' → L2');
                            sendKey({ key: ' ', code: 'Space' }, video);
                          });
                        } catch (e3) {
                          sendKey({ key: ' ', code: 'Space' }, video);
                        }
                      }, 300);
                    } else {
                      sendKey({ key: ' ', code: 'Space' }, video);
                    }
                  });
                }
              } catch (e) {
                sendKey({ key: ' ', code: 'Space' }, video);
              }
            };
            // Ждём, пока элемент готов играть (не дольше 2 с)
            if (video.readyState >= 2) {
              tryPlay();
            } else {
              let done = false;
              const go = function () {
                if (done) return;
                done = true;
                video.removeEventListener('canplay', go);
                tryPlay();
              };
              video.addEventListener('canplay', go, { once: true });
              setTimeout(go, 2000);
            }
          }
          return { ok: true, via: 'video', paused: !!video.paused };
        }
        case 'seek_fwd':
        case 'seek_back': {
          const d = step * (action === 'seek_fwd' ? 1 : -1);
          scrubSetCurrentTime(video, Math.max(0, Math.min(video.duration || 1e9, video.currentTime + d)), 'video-seek');
          return { ok: true, via: 'video', time: video.currentTime };
        }
        case 'rate_hold_start': {
          if (scrubCtl.active) return { ok: false, reason: 'scrub active' };
          const r = (typeof value === 'number' && value > 0) ? value : 8;
          scrubCtl.rateHoldActive = true;
          try {
            video.__sollorRateSet = true;
            video.playbackRate = r;
            if (video.paused) video.play();
            sLog('RATE_HOLD start rate=' + video.playbackRate.toFixed(2) +
                 ' paused=' + video.paused + ' ready=' + video.readyState);
            startRateHoldMonitor(video);
          } catch (e) { return { ok: false, reason: String(e) }; }
          return { ok: true, via: 'video', rate: video.playbackRate };
        }
        case 'rate_hold_end': {
          scrubCtl.rateHoldActive = false;
          try {
            video.__sollorRateSet = true;
            video.playbackRate = 1;
            sLog('RATE_HOLD end rate=' + video.playbackRate.toFixed(2) +
                 ' paused=' + video.paused + ' ready=' + video.readyState);
            stopRateHoldMonitor(video);
          } catch (e) { return { ok: false, reason: String(e) }; }
          return { ok: true, via: 'video', rate: video.playbackRate };
        }
        case 'mute': {
          video.muted = !video.muted;
          return { ok: true, via: 'video', muted: video.muted };
        }
        case 'timecode': {
          try {
            if (window.__sollorGestures && window.__sollorGestures.timecode) {
              return window.__sollorGestures.timecode(value);
            }
          } catch (e) {}
          return { ok: false };
        }
        case 'gesture_codes': {
          try {
            if (window.__sollorGestures && window.__sollorGestures.codes) {
              return window.__sollorGestures.codes();
            }
          } catch (e) {}
          return { ok: false };
        }
        case 'zoom_pan_x':
        case 'zoom_pan_y': {
          try {
            const st = window.__sollorZoomState;
            if (!st || !st.v) return { ok: false };
            const val = (typeof value === 'number') ? value : 0;
            if (action === 'zoom_pan_x') st.tx = val; else st.ty = val;
            if (st.pendingStart) {
              st.pendingStart = false;
            } else {
              // короткий сглаживающий переход: без рывков, но и без отставания
              st.v.style.transition = 'transform 70ms linear';
            }
            st.v.style.transform =
              'translate(' + st.tx + '%, ' + st.ty + '%) scale(' + st.scale + ')';
          } catch (e) {}
          return { ok: true };
        }
        case 'zoom': {
          try {
            const zs = (typeof value === 'number') ? value : 1.5;
            let all = [];
            try { all = deepQuery('video') || []; } catch (e) {}
            const plain = document.querySelectorAll('video');
            for (let i = 0; i < plain.length; i++) if (all.indexOf(plain[i]) < 0) all.push(plain[i]);

            if (zs > 1) {
              let v = null, bestA = 0;
              for (let i = 0; i < all.length; i++) {
                const r = all[i].getBoundingClientRect();
                const a = r.width * r.height;
                if (a > bestA) { bestA = a; v = all[i]; }
              }
              if (v) {
                if (!v.__sollorZoomed) {
                  v.__sollorPrevTransform = v.style.transform || '';
                  v.__sollorPrevOrigin = v.style.transformOrigin || '';
                  v.__sollorZoomed = true;
                }
                v.style.transformOrigin = 'center center';
                v.style.transition = 'transform 350ms cubic-bezier(0.22, 1, 0.36, 1)';
                window.__sollorZoomState = { v: v, tx: 0, ty: 0, scale: zs, pendingStart: true };
                v.style.transform = 'translate(0%, 0%) scale(' + zs + ')';
              }
              sLog('zoom -> ' + zs + ' videos=' + all.length);
            } else {
              // снимаем со ВСЕХ, кого увеличивали (плеер мог пересоздать элемент)
              for (let i = 0; i < all.length; i++) {
                const v = all[i];
                if (v.__sollorZoomed) {
                  v.style.transition = 'transform 350ms cubic-bezier(0.22, 1, 0.36, 1)';
                  v.style.transform = v.__sollorPrevTransform || '';
                  v.style.transformOrigin = v.__sollorPrevOrigin || '';
                  v.__sollorZoomed = false;
                }
              }
              window.__sollorZoomState = null;
              sLog('zoom -> 0 reset');
            }
          } catch (e) {}
          return { ok: true };
        }
        case 'hide_player_ui': {
          applyHideAll();
          return { ok: true, via: 'video' };
        }
        case 'show_player_ui': {
          setPlayerUiHidden(false);
          restoreGenericOverlays();
          restoreHardHidden();
          return { ok: true, via: 'video' };
        }
        case 'cover_on': {
          video.style.setProperty('object-fit', 'cover', 'important');
          return { ok: true, via: 'video', cover: true };
        }
        case 'cover_off': {
          video.style.setProperty('object-fit', 'contain', 'important');
          return { ok: true, via: 'video', cover: false };
        }
        case 'seek_frac': {
          // Перемотка по доле длительности: не зависит от того, какую
          // длительность видит приложение и какую — сам плеер.
          const frac = Math.min(1, Math.max(0, Number(value) || 0));
          const dur = isFinite(video.duration) ? video.duration : 0;
          if (!dur) return { ok: false, via: 'video', reason: 'duration unknown' };
          const target = Math.min(dur - 0.2, frac * dur);
          // Rate-режим: видео уже уехало вперёд изменением скорости.
          // Финальный seek нужен только при прыжке в небуферизованную зону.
          if (scrubCtl.mode === 'rate') {
            let inBuf = false;
            try {
              for (let i = 0; i < video.buffered.length; i++) {
                if (target >= video.buffered.start(i) - 0.5 && target <= video.buffered.end(i) + 0.5) {
                  inBuf = true; break;
                }
              }
            } catch (e) {}
            // Без seek пропускаем только если видео уже практически в цели.
            // На практике rate не успевает — оставлять 18-секундный разрыв нельзя.
            if (inBuf && Math.abs(target - video.currentTime) <= 0.5) {
              sLog('final seek skipped (rate, buffered, at target) target=' + target.toFixed(1) +
                   ' cur=' + video.currentTime.toFixed(1));
              scrubCtl.mode = '';
              return { ok: true, via: 'rate' };
            }
            sLog('final seek (rate, lag=' + Math.abs(target - video.currentTime).toFixed(1) +
                 ' buffered=' + inBuf + ') target=' + target.toFixed(1) +
                 ' cur=' + video.currentTime.toFixed(1));
          }
          // Если предыдущий промежуточный seek ещё идёт — дожидаемся его
          // и повторяем финальный, иначе на паузе кадр может не отрисоваться.
          try {
            scrubCtl.target = target;
            scrubCtl.pPrev = target;
            scrubCtl.endingAt = performance.now();
          } catch (e) {}
          if (window.__sollorFinalSeek && window.__sollorFinalSeek.timers) {
            window.__sollorFinalSeek.timers.forEach(function (t) { clearTimeout(t); });
          }
          var finalSeekId = scrubCtl.gestureId;
          window.__sollorFinalSeek = { target: target, tries: 0, gestureId: finalSeekId, timers: [] };
          var applyFinalSeek = function () {
            var fsNow = window.__sollorFinalSeek;
            if (!fsNow || fsNow.gestureId !== finalSeekId) return;
            try { scrubSetCurrentTime(video, target, 'final'); } catch (e) {}
            sLog('final seek ' + target.toFixed(2) + ' seeking=' + video.seeking +
                 ' ready=' + video.readyState + ' paused=' + video.paused +
                 ' net=' + video.networkState + ' bufAhead=' + scrubBufferedAhead(video).toFixed(1) +
                 ' wait=' + scrubCtl.waitingCount + ' stall=' + scrubCtl.stallCount +
                 ' ratechanges=' + scrubCtl.ratechanges + '/' + scrubCtl.ratechangesOurs +
                 ' rVFCs=' + scrubCtl.rateFrames + ' id=' + scrubCtl.gestureId);
            if (!video.__sollorFinalBound) {
              video.__sollorFinalBound = true;
              video.addEventListener('seeked', function () {
                var fs = window.__sollorFinalSeek;
                if (!fs || fs.gestureId !== finalSeekId) return;
                if (Math.abs(video.currentTime - fs.target) > 0.3 && fs.tries < 3) {
                  fs.tries++;
                  var t = setTimeout(applyFinalSeek, 120);
                  fs.timers.push(t);
                } else {
                  window.__sollorFinalSeek = null;
                  scrubCtl.lastSeekSource = '';
                  scrubCtl.lastSetCurrentTimeAt = 0;
                }
              });
            }
            var retryTimer = setTimeout(function () {
              var fs = window.__sollorFinalSeek;
              if (fs && fs.gestureId === finalSeekId &&
                  Math.abs(video.currentTime - fs.target) > 0.3 && !video.seeking && fs.tries < 3) {
                fs.tries++;
                sLog('final seek retry ' + fs.tries);
                applyFinalSeek();
              }
            }, 450);
            window.__sollorFinalSeek.timers.push(retryTimer);
          };
          applyFinalSeek();
          return { ok: true, via: 'video', time: video.currentTime };
        }
        case 'volume_up':
        case 'volume_down': {
          const dv = (action === 'volume_up' ? 0.1 : -0.1);
          video.volume = Math.max(0, Math.min(1, (video.volume || 0) + dv));
          return { ok: true, via: 'video', volume: video.volume };
        }
        case 'fullscreen': {
          if (document.fullscreenElement) {
            if (document.exitFullscreen) document.exitFullscreen();
            return { ok: true, via: 'native', fullscreen: false };
          }
          const btn =
            document.querySelector('[data-plyr="fullscreen"]') ||
            document.querySelector('.jw-icon-fullscreen') ||
            document.querySelector('.vjs-fullscreen-control') ||
            document.querySelector('.ytp-fullscreen-button') ||
            document.querySelector('[class*="fullscreen"]');
          if (btn && btn.click) {
            btn.click();
            return { ok: true, via: 'player_button' };
          }
          (video.requestFullscreen || video.webkitRequestFullscreen).call(video);
          return { ok: true, via: 'video', fullscreen: true };
        }
        default:
          return { ok: false, reason: 'неизвестный action: ' + action };
      }
    } catch (e) {
      return { ok: false, reason: String(e) };
    }
  }

  function tryLevel3(action, value) {
    try {
      const picked = pickPlayerTarget();
      if (!picked || !picked.adapter) return { ok: false, reason: 'адаптер не найден' };
      const a = picked.adapter;
      switch (action) {
        case 'toggle_play':
        case 'play':
        case 'pause': {
          const paused = !!a.getPosition && (a.getPosition() >= 0);
          if (action === 'pause') a.pause(); else if (action === 'play') a.play();
          else { a.pause(); }
          return { ok: true, via: picked.type || 'player' };
        }
        case 'seek_fwd':
        case 'seek_back': {
          const step = (typeof value === 'number') ? value : 10;
          const target = (a.getPosition() || 0) + (action === 'seek_fwd' ? step : -step);
          a.seek(Math.max(0, target));
          return { ok: true, via: picked.type || 'player' };
        }
        case 'mute': {
          if (picked.adapter.video) { picked.adapter.video.muted = !picked.adapter.video.muted; }
          return { ok: true, via: picked.type || 'player' };
        }
        default:
          return { ok: false, reason: 'L3 не умеет ' + action };
      }
    } catch (e) {
      return { ok: false, reason: String(e) };
    }
  }


  // ---- Контроллер промежуточных seek'ов при скраббинге ----
  // Шаги по ключевым кадрам, ОДИН seek в полёте. Следующий шаг — только
  // после отрисовки кадра (rVFC/seeked) или таймаута. Не ждём target-прыжка.
  const scrubCtl = {
    active: false, target: 0, pPrev: 0, prevTarget: 0, prevAt: 0, v: 0,
    tick: 0, sends: 0, frames: 0, latency: 160, inFlight: false, sentAt: 0,
    startedAt: 0, startTarget: 0, fastSeek: null, frameSeq: 0, lastSendAt: 0,
    seekingAt: 0, seekedAt: 0, vfcAt: 0, bufIn: false, bufInfo: '', readyAtSend: 0,
    seekStarted: false, mode: '', rateSetup: false, origMuted: false, origPaused: false,
    rateReq: 0, rateActual: 0, rateFrames: 0, minRate: 1, minMeasured: false,
    inertia: false, seenMotion: false, lastTargetAt: 0,
    phase: '', lastReceivedAt: 0, lastAppliedAt: 0, lastAliveAt: 0,
    finishReason: '', speedSource: '',
    gestureId: 0, targetsRecv: 0, targetsApplied: 0, rateApplied: 0,
    ratechanges: 0, ratechangesOurs: 0, lastEvent: '', waitingCount: 0, stallCount: 0,
    lastVfcAt: 0, lastTickAt: 0, lastSpeedAt: 0, lastSpeedMedia: 0, lastObservedRate: 1,
    lastSeekSource: '', lastSetCurrentTimeAt: 0, lastReadyValue: 0, lastReadyChangeAt: 0,
    lastPauseSource: '', lastRateAppliedLogged: 0, lastRatechangesLogged: 0,
    lastOursRateChange: '', motionSeen: false, lastRateSetAt: 0, rateSetTimes: [],
    lastNonZeroVelAt: 0, holdReason: '', rateFixed: false, fixedRate: 0, firstMotionAt: 0,
    fixedAtVelocity: 0, fixedAtTarget: 0, ourSetFlag: false, curAfterSet: 0,
    seekingCount: 0, lastSeekingAt: 0, rateSetsAtLastSeeking: 0, ctBlocked: 0,
    idleRateGuardToken: 0, playedAfterRate: false, resumeFallbackUsed: false,
    rateHoldActive: false, rateHoldVfc: 0, rateHoldLastVfcAt: 0,
    rateHoldStartedAt: 0, rateHoldLogTimer: 0,
    resumeFallbackUntil: 0, lastCurValue: 0, lastCurAt: 0
  };

  function scrubBufInfo(video, target) {
    try {
      let start = 0, end = 0, inside = false;
      for (let i = 0; i < video.buffered.length; i++) {
        const s = video.buffered.start(i), e = video.buffered.end(i);
        if (target >= s - 2 && target <= e + 2) { start = s; end = e; inside = true; break; }
      }
      if (!inside && video.buffered.length) {
        start = video.buffered.start(0); end = video.buffered.end(video.buffered.length - 1);
      }
      return { inside: inside, text: start.toFixed(0) + '..' + end.toFixed(0) };
    } catch (e) { return { inside: false, text: '?' }; }
  }

  function scrubBufferedAhead(video) {
    try {
      const cur = video.currentTime || 0;
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= cur && cur <= video.buffered.end(i)) {
          return video.buffered.end(i) - cur;
        }
      }
    } catch (e) {}
    return -1;
  }

  function scrubRanges(video, name) {
    try {
      const r = video[name];
      const out = [];
      for (let i = 0; i < r.length; i++) out.push(r.start(i).toFixed(1) + '..' + r.end(i).toFixed(1));
      return out.join(',') || '-';
    } catch (e) { return '?'; }
  }

  function scrubVideo() {
    try {
      const fv = findVideo();
      if (fv && fv.isConnected) return fv;
    } catch (e) {}
    try {
      const ov = window.__sollorOwnerVideo;
      if (ov && ov.isConnected) return ov;
    } catch (e) {}
    return null;
  }

  function scrubSetCurrentTime(video, value, source) {
    scrubCtl.lastSeekSource = source || 'unknown';
    scrubCtl.lastSetCurrentTimeAt = performance.now();
    scrubCtl.ourSetFlag = true;
    try { video.currentTime = value; } finally { scrubCtl.ourSetFlag = false; }
  }

  function scrubConfirm(source) {
    if (!scrubCtl.active) return;
    if (!scrubCtl.inFlight) return;
    // rVFC приходит на ЛЮБОЙ показанный кадр (в т.ч. старый, до старта seek).
    // Засчитываем его только если наш seek реально начался.
    if (source === 'vfc' && !scrubCtl.seekStarted) return;
    scrubCtl.inFlight = false;
    scrubCtl.frames++;
    const now = performance.now();
    const lat = Math.max(10, now - scrubCtl.sentAt);
    scrubCtl.latency = Math.max(20, scrubCtl.latency * 0.75 + lat * 0.25);
    if (scrubCtl.frames <= 10) {
      const v = scrubVideo();
      sLog('scrub frame #' + scrubCtl.frames + ' via=' + source +
           ' send→seek=' + (scrubCtl.seekingAt ? Math.round(scrubCtl.seekingAt - scrubCtl.sentAt) : -1) +
           ' →seeked=' + (scrubCtl.seekedAt ? Math.round(scrubCtl.seekedAt - scrubCtl.sentAt) : -1) +
           ' →now=' + Math.round(lat) +
           ' buf=' + (scrubCtl.bufIn ? 'IN' : 'OUT') + '(' + scrubCtl.bufInfo + ')' +
           ' ready0=' + scrubCtl.readyAtSend +
           ' readyNow=' + (v ? v.readyState : '?') +
           ' at=' + (v ? v.currentTime.toFixed(1) : '?'));
    }
  }

  // Диагностика: кто меняет currentTime — сайт или внутренний механизм Gecko/MSE.
  // Наш собственный scrubSetCurrentTime помечается ourSetFlag и не логируется.
  // VK/сайт может сам писать currentTime во время rate-инерции. Если цель
  // уже в буфере, эти записи только провоцируют seeking/waiting — глушим их.
  function shouldBlockExternalSeek(video) {
    return !!(scrubCtl.active && scrubCtl.mode === 'rate' &&
      scrubCtl.phase === 'inertia' && isTargetBuffered(video, scrubCtl.target));
  }

  function logBlockedExternalSeek(kind, value, video) {
    scrubCtl.ctBlocked++;
    if (scrubCtl.ctBlocked <= 5 || scrubCtl.ctBlocked % 10 === 0) {
      sLog(kind + ' blocked external to=' + Number(value).toFixed(2) +
           ' target=' + Number(scrubCtl.target).toFixed(2) +
           ' buffered=' + (isTargetBuffered(video, scrubCtl.target) ? 1 : 0) +
           ' count=' + scrubCtl.ctBlocked);
    }
  }

  function installCurrentTimeProbe(video) {
    if (!video || video.__sollorCtProbe) return;
    try {
      let desc = null;
      for (let p = Object.getPrototypeOf(video); p && !desc; p = Object.getPrototypeOf(p)) {
        desc = Object.getOwnPropertyDescriptor(p, 'currentTime');
      }
      if (!desc || typeof desc.get !== 'function' || typeof desc.set !== 'function') return;
      Object.defineProperty(video, 'currentTime', {
        configurable: true,
        enumerable: false,
        get: function () { return desc.get.call(this); },
        set: function (value) {
          if (!scrubCtl.ourSetFlag && shouldBlockExternalSeek(this)) {
            logBlockedExternalSeek('CT', value, this);
            return;
          }
          if (!scrubCtl.ourSetFlag && (scrubCtl.active || performance.now() - (scrubCtl.lastAliveAt || 0) < 2000)) {
            const st = String((new Error().stack) || '').split('\n').slice(2, 5).join(' | ');
            sLog('CT external set to=' + Number(value).toFixed(2) +
                 ' active=' + scrubCtl.active + ' mode=' + (scrubCtl.mode || '?') +
                 ' phase=' + (scrubCtl.phase || '?') + ' inFlight=' + scrubCtl.inFlight +
                 ' stack=' + st.slice(0, 240));
          }
          desc.set.call(this, value);
        }
      });
      video.__sollorCtProbe = true;
    } catch (e) {}
    try {
      if (typeof video.fastSeek === 'function' && !video.__sollorFastSeekProbe) {
        const origFast = video.fastSeek;
        video.fastSeek = function (value) {
          if (!scrubCtl.inFlight && shouldBlockExternalSeek(this)) {
            logBlockedExternalSeek('FASTSEEK', value, this);
            return;
          }
          if (!scrubCtl.inFlight && (scrubCtl.active || performance.now() - (scrubCtl.lastAliveAt || 0) < 2000)) {
            const st = String((new Error().stack) || '').split('\n').slice(2, 5).join(' | ');
            sLog('FASTSEEK external to=' + Number(value).toFixed(2) +
                 ' active=' + scrubCtl.active + ' mode=' + (scrubCtl.mode || '?') +
                 ' phase=' + (scrubCtl.phase || '?') + ' stack=' + st.slice(0, 240));
          }
          return origFast.call(this, value);
        };
        video.__sollorFastSeekProbe = true;
      }
    } catch (e) {}
  }

  function scrubBind(video) {
    if (video.__sollorCntlrBound) return;
    video.__sollorCntlrBound = true;
    installCurrentTimeProbe(video);
    video.addEventListener('ratechange', function () {
      if (!scrubCtl.active) {
        // Exсперимент удержания forward-кнопки: rate 10 управляется вручную.
        if (scrubCtl.rateHoldActive) return;
        // Вне жеста скорость должна быть 1. Если сайт/отложенное событие
        // вернуло старый rate — возвращаем 1.
        if (Math.abs(video.playbackRate - 1) > 0.01) {
          if (!video.__sollorRateSet) {
            sLog('ratechange idle force1 from=' + video.playbackRate.toFixed(2));
            try { video.__sollorRateSet = true; video.playbackRate = 1; } catch (e) {}
          }
        } else {
          video.__sollorRateSet = false;
        }
        return;
      }
      const ours = !!video.__sollorRateSet;
      if (ours) { video.__sollorRateSet = false; scrubCtl.ratechangesOurs++;
        scrubCtl.lastOursRateChange = scrubCtl.lastObservedRate.toFixed(2) + '->' + video.playbackRate.toFixed(2);
      }
      else {
        scrubCtl.ratechanges++;
        sLog('ratechange external id=' + scrubCtl.gestureId +
          ' from=' + scrubCtl.lastObservedRate.toFixed(2) + ' to=' + video.playbackRate.toFixed(2) +
          ' dtTarget=' + (scrubCtl.lastReceivedAt ? Math.round(performance.now() - scrubCtl.lastReceivedAt) : -1) +
          ' dtRateSet=' + (scrubCtl.lastRateSetAt ? Math.round(performance.now() - scrubCtl.lastRateSetAt) : -1));
      }
      scrubCtl.lastObservedRate = video.playbackRate;
      if (scrubCtl.mode !== 'rate') return;
      if (ours) return;
      const want = scrubCtl.rateReq || 1;
      if (Math.abs(video.playbackRate - want) > 0.05) {
        try { video.__sollorRateSet = true; video.playbackRate = want; scrubCtl.rateApplied++; } catch (e) {}
      }
    });
    ['waiting','stalled','pause','play','emptied','ended','error'].forEach(function (ev) {
      video.addEventListener(ev, function () {
        if (!scrubCtl.active) return;
        scrubCtl.lastEvent = ev + '@' + Math.round(performance.now() - scrubCtl.startedAt);
        if (ev === 'waiting') scrubCtl.waitingCount++;
        if (ev === 'stalled') scrubCtl.stallCount++;
        sLog('video event ' + scrubCtl.lastEvent + ' id=' + scrubCtl.gestureId +
             ' paused=' + video.paused + ' rate=' + video.playbackRate.toFixed(2) +
             ' ready=' + video.readyState + ' net=' + video.networkState +
             (ev === 'pause' ? ' pausesrc=' + (scrubCtl.lastPauseSource || 'external') +
               ' holdReason=' + (scrubCtl.holdReason || '-') +
               ' motion=' + scrubCtl.motionSeen +
               ' zeroAge=' + (scrubCtl.lastNonZeroVelAt ? Math.round(performance.now() - scrubCtl.lastNonZeroVelAt) : -1) : ''));
        if (ev === 'pause') scrubCtl.lastPauseSource = '';
      });
    });
    video.addEventListener('seeking', function () {
      if (scrubCtl.inFlight && !scrubCtl.seekingAt) {
        scrubCtl.seekingAt = performance.now();
        scrubCtl.seekStarted = true;
      } else if (scrubCtl.active && !scrubCtl.inFlight) {
        scrubCtl.lastEvent = 'seeking@' + Math.round(performance.now() - scrubCtl.startedAt);
        const nowS = performance.now();
        const setsSince = scrubCtl.rateApplied - scrubCtl.rateSetsAtLastSeeking;
        scrubCtl.seekingCount++;
        scrubCtl.lastSeekingAt = nowS;
        scrubCtl.rateSetsAtLastSeeking = scrubCtl.rateApplied;
        sLog('video event ' + scrubCtl.lastEvent + ' id=' + scrubCtl.gestureId +
             ' mode=' + (scrubCtl.mode || '?') + ' inFlight=' + scrubCtl.inFlight +
             ' finalSeek=' + (window.__sollorFinalSeek ? 1 : 0) +
             ' src=' + (scrubCtl.lastSeekSource || '-') +
             ' dtSet=' + (scrubCtl.lastSetCurrentTimeAt ? Math.round(nowS - scrubCtl.lastSetCurrentTimeAt) : -1) +
             ' dtRate=' + (scrubCtl.lastRateSetAt ? Math.round(nowS - scrubCtl.lastRateSetAt) : -1) +
             ' dtTarget=' + (scrubCtl.lastReceivedAt ? Math.round(nowS - scrubCtl.lastReceivedAt) : -1) +
             ' rateSets500=' + (scrubCtl.rateSetTimes || []).filter(function (t) { return nowS - t <= 500; }).length +
             ' setsSinceSeeking=' + setsSince + ' seekCount=' + scrubCtl.seekingCount +
             ' curAfterSet=' + scrubCtl.curAfterSet.toFixed(2) +
             ' videoSeeking=' + video.seeking +
             ' cur=' + video.currentTime.toFixed(2) + ' target=' + scrubCtl.target.toFixed(2));
      }
    });
    video.addEventListener('seeked', function () {
      if (scrubCtl.inFlight) scrubCtl.seekedAt = performance.now();
      scrubConfirm('seeked');
    });
    ['loadedmetadata','canplay','waiting','stalled','seeking','seeked','playing','durationchange'].forEach(function (ev) {
      video.addEventListener(ev, function () {
        if (video.readyState !== scrubCtl.lastReadyValue) {
          scrubCtl.lastReadyValue = video.readyState;
          scrubCtl.lastReadyChangeAt = performance.now();
        }
      });
    });
    scrubCtl.lastReadyValue = video.readyState;
    scrubCtl.lastReadyChangeAt = performance.now();
    if (typeof video.requestVideoFrameCallback === 'function') {
      const onVfc = function () {
        if (scrubCtl.active && scrubCtl.mode === 'rate') {
          scrubCtl.rateFrames++;
          scrubCtl.lastVfcAt = performance.now();
          if (scrubCtl.rateFrames <= 5) sLog('scrub rate frame #' + scrubCtl.rateFrames +
              ' at=' + video.currentTime.toFixed(1) + ' rate=' + video.playbackRate.toFixed(1));
        } else {
          if (scrubCtl.inFlight && !scrubCtl.vfcAt) scrubCtl.vfcAt = performance.now();
          scrubConfirm('vfc');
        }
        try { video.requestVideoFrameCallback(onVfc); } catch (e) {}
      };
      try { video.requestVideoFrameCallback(onVfc); } catch (e) {}
    }
  }

  // VK (blob/MSE) плохо переносит частые ratechange.
  function isMseVideo(video) {
    try { return /^blob:/i.test(video.currentSrc || video.src || ''); } catch (e) { return false; }
  }

  function scrubTickSafe() {
    try { scrubTick(); } catch (e) {
      logOnce('scrubTick error id=' + scrubCtl.gestureId + ' name=' + (e && e.name) +
              ' msg=' + (e && e.message) + ' stack=' + String((e && e.stack) || '').replace(/\n/g, ' | ').slice(0, 400));
      if (scrubCtl.active) scrubCtl.tick = setTimeout(scrubTickSafe, 100);
    }
  }

  function scrubTick() {
    if (typeof RATE_UPDATE_MS === 'undefined') logOnce('scrubTick: RATE_UPDATE_MS undefined');
    if (!scrubCtl.active) { scrubCtl.tick = 0; return; }
    const tickNow = performance.now();
    const idle = tickNow - (scrubCtl.lastReceivedAt || 0);
    const aliveIdle = tickNow - (scrubCtl.lastAliveAt || 0);
    // drag: пока палец на экране, targets могут не идти (удержание) —
    // полагаемся на scrub_end/heartbeat, а не на 1.5с тишины.
    // inertia: targets обязаны идти постоянно.
    if (scrubCtl.phase === 'inertia' && scrubCtl.lastReceivedAt && idle > 1500) {
      sLog('scrub auto-finish (inertia no targets 1.5s) mode=' + scrubCtl.mode);
      scrubFinish('watchdog-inertia');
      return;
    }
    if (scrubCtl.phase === 'drag' && scrubCtl.lastAliveAt && aliveIdle > 10000) {
      sLog('scrub auto-finish (drag heartbeat lost 10s) mode=' + scrubCtl.mode);
      scrubFinish('watchdog-drag');
      return;
    }
    const video = scrubVideo();
    if (!video) { scrubCtl.tick = setTimeout(scrubTickSafe, 25); return; }
    const dur = isFinite(video.duration) ? video.duration : 0;
    if (!dur) { scrubCtl.tick = setTimeout(scrubTickSafe, 25); return; }
    const now = performance.now();
    const curNow = isFinite(video.currentTime) ? video.currentTime : 0;
    const lagNow = scrubCtl.target - curNow;
    if (now - (scrubCtl.lastTickAt || 0) >= 500) {
      const dtWall = Math.max(1, now - (scrubCtl.lastSpeedAt || now)) / 1000;
      const curM = isFinite(video.currentTime) ? video.currentTime : 0;
      const dMedia = curM - (scrubCtl.lastSpeedMedia || curM);
      scrubCtl.lastTickAt = now;
      scrubCtl.lastSpeedAt = now;
      scrubCtl.lastSpeedMedia = curM;
      sLog('rateTick id=' + scrubCtl.gestureId + ' mode=' + (scrubCtl.mode || '?') +
           ' cur=' + curM.toFixed(1) + ' target=' + scrubCtl.target.toFixed(1) +
           ' lag=' + lagNow.toFixed(1) + ' rate=' + video.playbackRate.toFixed(2) +
           ' paused=' + video.paused + ' ready=' + video.readyState +
           ' net=' + video.networkState + ' bufAhead=' + scrubBufferedAhead(video).toFixed(1) +
           ' buffered=[' + scrubRanges(video, 'buffered') + ']' +
           ' seekable=[' + scrubRanges(video, 'seekable') + ']' +
           ' readyVal=' + scrubCtl.lastReadyValue +
           ' readyAge=' + (scrubCtl.lastReadyChangeAt ? Math.round(now - scrubCtl.lastReadyChangeAt) : -1) +
           ' targets=' + scrubCtl.targetsRecv + '/' + scrubCtl.targetsApplied +
           ' rateApplied=' + scrubCtl.rateApplied + ' rVFCs=' + scrubCtl.rateFrames +
           ' rVFCgapMs=' + (scrubCtl.lastVfcAt ? Math.round(now - scrubCtl.lastVfcAt) : -1) +
           ' ratechanges=' + scrubCtl.ratechanges + '/' + scrubCtl.ratechangesOurs +
           ' dRateApplied=' + (scrubCtl.rateApplied - scrubCtl.lastRateAppliedLogged) +
           ' dRatechanges=' + (scrubCtl.ratechangesOurs - scrubCtl.lastRatechangesLogged) +
           ' lastRate=' + (scrubCtl.lastOursRateChange || '-') +
           ' wait=' + scrubCtl.waitingCount + ' stall=' + scrubCtl.stallCount +
           ' last=' + (scrubCtl.lastEvent || '-'));
      scrubCtl.lastRateAppliedLogged = scrubCtl.rateApplied;
      scrubCtl.lastRatechangesLogged = scrubCtl.ratechangesOurs;
      sLog('rateFrame id=' + scrubCtl.gestureId + ' n=' + scrubCtl.rateFrames +
           ' mediaTime=' + curM.toFixed(2) + ' dMedia=' + dMedia.toFixed(3) +
           ' dtWall=' + dtWall.toFixed(2) + ' realSpeed=' + (dMedia / dtWall).toFixed(2));
    }
    const movingNow = Math.abs(scrubCtl.v) >= 0.05;
    const slowDrag = scrubCtl.mode === 'rate' && !scrubCtl.inertia &&
                     scrubCtl.v > 0.05 && scrubCtl.v < 1.0;
    if (scrubCtl.holdState == null) scrubCtl.holdState = false;
    const zeroVelAge = now - (scrubCtl.lastNonZeroVelAt || now);
    if (!scrubCtl.motionSeen) {
      // скорости ещё нет (только начали) — не паузим
      scrubCtl.holdState = false;
      scrubCtl.holdReason = '';
    } else if (slowDrag && zeroVelAge > 120) {
      // Цель медленнее 1× — играем 1× короткими отрезками, чтобы не уехать.
      // Только после реальной остановки (>120мс), не на старте жеста.
      if (lagNow <= 0.25) { scrubCtl.holdState = true; scrubCtl.holdReason = 'slowDrag'; }
      else if (lagNow > 0.6) { scrubCtl.holdState = false; if (scrubCtl.holdReason === 'slowDrag') scrubCtl.holdReason = ''; }
    } else if (scrubCtl.seenMotion && !movingNow && zeroVelAge > 120 && Math.abs(lagNow) < 1.0) {
      scrubCtl.holdState = true;
      scrubCtl.holdReason = 'velocityZeroAge';
    } else if (movingNow || Math.abs(lagNow) > 1.2) {
      scrubCtl.holdState = false;
      if (scrubCtl.holdReason === 'velocityZeroAge') scrubCtl.holdReason = '';
    }
    // Палец/цель стоят — держим кадр паузой; поехали — play().
    if (!scrubCtl.ending) {
      if (scrubCtl.holdState) {
        if (!video.paused) { scrubCtl.lastPauseSource = 'our-hold'; try { video.pause(); } catch (e) {} }
      } else if (video.paused) {
        try { video.play(); } catch (e) {}
      }
    }
    if (scrubCtl.mode === 'rate') {
      try { if (!video.muted) video.muted = true; } catch (e) {}
      const curT = isFinite(video.currentTime) ? video.currentTime : 0;
      const lag = scrubCtl.target - curT;
      // Рабочий вариант: скорость = скорость цели (без добора).
      // Медленный драг → rate < 1 (slow-mo); инерция — по затуханию v.
      // Как в рабочем тесте: минимум 1× — VK сбрасывает/ломается на rate<1.
      // (0.1 на старте жеста ломал ускорение — в рабочем варианте его не было.)
      // Медленный драг: разрешаем rate<1 только после реального начала
      // движения (200мс), чтобы не ломать старт/разгон. Инерция — минимум 1.
      const canSlow = scrubCtl.phase === 'drag' && scrubCtl.motionSeen &&
        scrubCtl.firstMotionAt && (now - scrubCtl.firstMotionAt >= 200);
      const rateFloor = canSlow ? 0.25 : 1;
      const mseNow = isMseVideo(video);
      const rateCap = 8;
      let want = Math.max(rateFloor, Math.min(rateCap, Math.abs(scrubCtl.v)));
      if (lag < -0.5) want = 1; // перескочили — не разгоняем
      if (scrubCtl.holdState) want = 1;
      const mseInertia = scrubCtl.phase === 'inertia' && mseNow;
      if (mseInertia && !scrubCtl.mseCadenceLogged) {
        scrubCtl.mseCadenceLogged = true;
        sLog('mse inertia: maxF=8 maxB=8 stop=0.30 friction=0.985445 rateStep=' + MSE_INERTIA_RATE_UPDATE_MS + 'ms');
      }
      const curRate = video.playbackRate;
      const sinceRate = scrubCtl.lastRateSetAt ? (now - scrubCtl.lastRateSetAt) : 999999;
      let doSet = false;
      let setWant = want;
      // Драг: редко (200мс). Инерция: каждый target — плавное затухание
      // (внешние currentTime от VK при этом блокируются).
      const isInertia = scrubCtl.phase === 'inertia';
      const rateDelta = Math.abs(want - curRate);
      const curProbe = isFinite(video.currentTime) ? video.currentTime : 0;
      if (Math.abs(curProbe - scrubCtl.lastCurValue) > 0.05) {
        scrubCtl.lastCurValue = curProbe;
        scrubCtl.lastCurAt = now;
      }
      // Если жест начат с паузы, после установки rate нужен повторный play().
      if (scrubCtl.origPaused && scrubCtl.lastRateSetAt && !scrubCtl.playedAfterRate) {
        scrubCtl.playedAfterRate = true;
        try {
          const pp = video.play();
          sLog('scrub play after rate id=' + scrubCtl.gestureId + ' rate=' + video.playbackRate.toFixed(2));
          if (pp && typeof pp.then === 'function') {
            pp.catch(function (e) { sLog('scrub play after rate rejected: ' + (e && (e.name || e.message))); });
          }
        } catch (e) { sLog('scrub play after rate error: ' + e); }
      }
      // Если кадры не пошли — один раз возвращаем rate=1 и запускаем play,
      // затем снова разрешаем rate.
      if (scrubCtl.origPaused && !scrubCtl.resumeFallbackUsed && scrubCtl.lastRateSetAt &&
          now - scrubCtl.lastCurAt > 300 && !video.paused) {
        scrubCtl.resumeFallbackUsed = true;
        scrubCtl.resumeFallbackUntil = now + 250;
        scrubCtl.playedAfterRate = false;
        try {
          video.__sollorRateSet = true;
          video.playbackRate = 1;
          scrubCtl.rateReq = 1;
          scrubCtl.lastRateSetAt = now;
          const pp = video.play();
          sLog('scrub picture fallback: rate=1 and play id=' + scrubCtl.gestureId +
               ' cur=' + curProbe.toFixed(2));
          if (pp && typeof pp.then === 'function') {
            pp.catch(function (e) { sLog('scrub picture fallback play rejected: ' + (e && (e.name || e.message))); });
          }
        } catch (e) { sLog('scrub picture fallback error: ' + e); }
      }
      const resumeHold = now < (scrubCtl.resumeFallbackUntil || 0);
      const inertiaInterval = mseInertia ? MSE_INERTIA_RATE_UPDATE_MS : INERTIA_RATE_UPDATE_MS;
      const inertiaDeltaTrigger = !mseInertia && rateDelta >= 0.75;
      const holdForSeek = isInertia && !mseInertia && !!video.seeking;
      doSet = scrubCtl.motionSeen && Math.abs(scrubCtl.v) >= 0.05 &&
        rateDelta >= 0.05 && !holdForSeek && !resumeHold && (
          isInertia
            ? (!scrubCtl.lastRateSetAt || sinceRate >= inertiaInterval || inertiaDeltaTrigger)
            : (!scrubCtl.lastRateSetAt || sinceRate >= RATE_UPDATE_MS)
        );
      if (holdForSeek && !scrubCtl.rateHoldSeekingLogged) {
        scrubCtl.rateHoldSeekingLogged = true;
        sLog('rate hold while video.seeking mse=' + (mseInertia ? 1 : 0) +
             ' interval=' + inertiaInterval + 'ms');
      }
      setWant = want;
      if (doSet) {
        try {
          video.__sollorRateSet = true;
          video.playbackRate = setWant;
          scrubCtl.rateApplied++;
          scrubCtl.lastRateSetAt = now;
          scrubCtl.rateSetTimes.push(now);
          while (scrubCtl.rateSetTimes.length && now - scrubCtl.rateSetTimes[0] > 1500) scrubCtl.rateSetTimes.shift();
          const read = video.playbackRate;
          scrubCtl.rateReq = read;
          scrubCtl.rateActual = read;
          scrubCtl.curAfterSet = isFinite(video.currentTime) ? video.currentTime : 0;
          sLog('rate set id=' + scrubCtl.gestureId + ' phase=' + (scrubCtl.phase || '?') +
               ' want=' + setWant.toFixed(2) + ' set=' + setWant.toFixed(2) +
               ' read=' + read.toFixed(2) + ' v=' + scrubCtl.v.toFixed(2) +
               ' src=' + (scrubCtl.speedSource || '?') +
               ' cap=' + rateCap + (mseInertia ? ' mse=1' : '') +
               ' lag=' + Math.round(lag) + ' since=' + Math.round(sinceRate) + 'ms');
        } catch (e) {}
      }
      if (scrubCtl.ending && now - scrubCtl.endingAt > 300) { scrubFinish(); return; }
      scrubCtl.tick = setTimeout(scrubTickSafe, 40);
      return;
    }
    // Никакого таймаута: ждём подтверждения кадра сколько нужно.
    if (scrubCtl.inFlight) { scrubCtl.tick = setTimeout(scrubTickSafe, 25); return; }
    if (scrubCtl.ending) {
      const settleIdle = now - scrubCtl.endingAt;
      if ((settleIdle > 1600 && !scrubCtl.inFlight) ||
          (settleIdle > 3500)) { scrubFinish('settle'); return; }
    }
    const delta = scrubCtl.target - scrubCtl.pPrev;
    if (Math.abs(delta) >= 0.5 && now - scrubCtl.lastSendAt >= 100) {
      let step = Math.abs(delta) / 8;
      step = Math.max(2, Math.min(5, step));
      if (step > Math.abs(delta)) step = Math.abs(delta);
      scrubCtl.pPrev = Math.max(0, Math.min(dur - 0.2, scrubCtl.pPrev + Math.sign(delta) * step));
      scrubCtl.lastSendAt = now;
      scrubCtl.sends++;
      scrubCtl.sentAt = now;
      scrubCtl.inFlight = true;
      scrubCtl.seekingAt = 0;
      scrubCtl.seekedAt = 0;
      scrubCtl.vfcAt = 0;
      scrubCtl.seekStarted = false;
      scrubCtl.readyAtSend = video.readyState;
      var bi = scrubBufInfo(video, scrubCtl.pPrev);
      scrubCtl.bufIn = bi.inside;
      scrubCtl.bufInfo = bi.text;
      scrubCtl.frameSeq++;
      if (scrubCtl.sends <= 10) {
        sLog('scrub step #' + scrubCtl.sends + ' to=' + scrubCtl.pPrev.toFixed(1) +
             ' target=' + scrubCtl.target.toFixed(1) + ' v=' + Math.round(scrubCtl.v) +
             ' lat=' + Math.round(scrubCtl.latency));
      }
      try {
        const t = Math.max(0, Math.min(dur - 0.2, scrubCtl.pPrev));
        scrubCtl.lastSeekSource = 'scrub-seek';
        scrubCtl.lastSetCurrentTimeAt = performance.now();
        if (typeof video.fastSeek === 'function') video.fastSeek(t);
        else scrubSetCurrentTime(video, t, 'scrub-seek');
      } catch (e) { scrubCtl.inFlight = false; }
    }
    scrubCtl.tick = setTimeout(scrubTickSafe, 25);
  }

  function measureMinRate(video) {
    if (!video || scrubCtl.minMeasured) return;
    scrubCtl.minMeasured = true;
    try {
      const old = video.playbackRate;
      video.playbackRate = 0.05;
      const actual = video.playbackRate;
      video.playbackRate = old || 1;
      scrubCtl.minRate = actual > 0 ? actual : 0.25;
      sLog('scrub rate min=' + actual + ' (minRate=' + scrubCtl.minRate + ')');
    } catch (e) { scrubCtl.minRate = 0.25; }
  }

  function cancelFinalSeek() {
    var fs = window.__sollorFinalSeek;
    if (!fs) return;
    if (fs.timers) fs.timers.forEach(function (t) { clearTimeout(t); });
    window.__sollorFinalSeek = null;
  }

  function scrubBegin(gestureId) {
    const video = scrubVideo();
    cancelFinalSeek();
    measureMinRate(video);
    scrubCtl.idleRateGuardToken++;
    scrubCtl.rateHoldActive = false;
    if (scrubCtl.rateHoldLogTimer) { clearTimeout(scrubCtl.rateHoldLogTimer); scrubCtl.rateHoldLogTimer = 0; }
    scrubCtl.active = true;
    scrubCtl.ending = false;
    scrubCtl.mode = '';
    scrubCtl.phase = 'drag';
    scrubCtl.lastReceivedAt = performance.now();
    scrubCtl.lastAliveAt = performance.now();
    scrubCtl.lastAppliedAt = 0;
    scrubCtl.finishReason = '';
    scrubCtl.speedSource = '';
    if (typeof gestureId === 'number' && isFinite(gestureId)) scrubCtl.gestureId = Math.round(gestureId);
    scrubCtl.targetsRecv = 0; scrubCtl.targetsApplied = 0; scrubCtl.rateApplied = 0;
    scrubCtl.ratechanges = 0; scrubCtl.ratechangesOurs = 0; scrubCtl.lastEvent = '';
    scrubCtl.waitingCount = 0; scrubCtl.stallCount = 0; scrubCtl.lastVfcAt = 0;
    scrubCtl.lastTickAt = performance.now();
    scrubCtl.lastSpeedAt = performance.now();
    scrubCtl.lastSpeedMedia = video ? (video.currentTime || 0) : 0;
    scrubCtl.playedAfterRate = false;
    scrubCtl.resumeFallbackUsed = false;
    scrubCtl.resumeFallbackUntil = 0;
    scrubCtl.lastCurValue = video ? (video.currentTime || 0) : 0;
    scrubCtl.lastCurAt = performance.now();
    scrubCtl.lastObservedRate = video ? (video.playbackRate || 1) : 1;
    scrubCtl.lastSeekSource = '';
    scrubCtl.lastSetCurrentTimeAt = 0;
    scrubCtl.lastPauseSource = '';
    scrubCtl.ctBlocked = 0;
    scrubCtl.motionSeen = false;
    scrubCtl.firstMotionAt = 0;
    scrubCtl.lastNonZeroVelAt = performance.now();
    scrubCtl.holdReason = '';
    scrubCtl.rateFixed = false;
    scrubCtl.mseStepLogged = false;
    scrubCtl.mseCadenceLogged = false;
    scrubCtl.rateHoldSeekingLogged = false;
    scrubCtl.fixedRate = 0;
    scrubCtl.fixedAtVelocity = 0;
    scrubCtl.fixedAtTarget = 0;
    scrubCtl.lastRateSetAt = 0;
    scrubCtl.rateSetTimes = [];
    scrubCtl.ourSetFlag = false;
    scrubCtl.curAfterSet = 0;
    scrubCtl.seekingCount = 0;
    scrubCtl.lastSeekingAt = 0;
    scrubCtl.rateSetsAtLastSeeking = 0;
    scrubCtl.lastRateAppliedLogged = 0;
    scrubCtl.lastRatechangesLogged = 0;
    scrubCtl.lastOursRateChange = '';
    scrubCtl.seenMotion = false;
    scrubCtl.holdState = false;
    scrubCtl.ending = false;
    scrubCtl.rateSetup = false;
    scrubCtl.rateReq = 0;
    scrubCtl.rateActual = 0;
    scrubCtl.holdState = null;
    if (video) {
      scrubCtl.rateSetup = true;
      scrubCtl.origMuted = !!video.muted;
      scrubCtl.origPaused = !!video.paused;
    }
    scrubCtl.rateFrames = 0;
    scrubCtl.sends = 0;
    scrubCtl.frames = 0;
    scrubCtl.inFlight = false;
    scrubCtl.latency = 160;
    scrubCtl.prevAt = 0;
    scrubCtl.v = 0;
    scrubCtl.startedAt = performance.now();
    scrubCtl.lastTargetAt = performance.now();
    scrubCtl.endingAt = performance.now();
    scrubCtl.pPrev = video ? video.currentTime : 0;
    scrubCtl.target = scrubCtl.pPrev;
    scrubCtl.prevTarget = scrubCtl.pPrev;
    scrubCtl.startTarget = scrubCtl.pPrev;
    scrubCtl.lastSendAt = 0;
    scrubCtl.fastSeek = video ? (typeof video.fastSeek === 'function') : false;
    if (video) scrubBind(video);
    if (scrubCtl.tick) clearTimeout(scrubCtl.tick);
    scrubCtl.tick = setTimeout(scrubTickSafe, 25);
    sLog('scrub begin fastSeek=' + scrubCtl.fastSeek + ' start=' + scrubCtl.pPrev.toFixed(1));
    return { ok: true, fastSeek: scrubCtl.fastSeek };
  }

  function scrubTarget(frac, inertia, velocity) {
    const recvNow = performance.now();
    scrubCtl.lastReceivedAt = recvNow;
    scrubCtl.targetsRecv++;
    const wasFirst = !scrubCtl.prevAt;
    const video = scrubVideo();
    if (!video) { sLog('scrub early: no video phase=' + (scrubCtl.phase || '?')); return { ok: false }; }
    const dur = isFinite(video.duration) ? video.duration : 0;
    if (!dur) { sLog('scrub early: no duration phase=' + (scrubCtl.phase || '?')); return { ok: false }; }
    const now = recvNow;
    const t = Math.max(0, Math.min(dur, Number(frac) * dur));
    const prevT = (scrubCtl.prevTarget != null && isFinite(scrubCtl.prevTarget))
      ? scrubCtl.prevTarget : scrubCtl.pPrev;

    let dir = 0;
    if (velocity != null && isFinite(velocity)) {
      // Скорость и направление — от натива (жест/инерция), не угадываем.
      scrubCtl.v = Math.min(40, Math.abs(Number(velocity)));
      scrubCtl.speedSource = 'native';
      if (Math.abs(Number(velocity)) > 0.005) dir = Math.sign(Number(velocity));
    } else if (scrubCtl.prevAt) {
      scrubCtl.speedSource = 'ema';
      const dt = (now - scrubCtl.prevAt) / 1000;
      if (dt > 0 && dt < 1) {
        const inst = Math.abs(t - prevT) / dt;
        scrubCtl.v = scrubCtl.v * 0.7 + inst * 0.3;
        if (t > prevT + 0.005) dir = 1;
        else if (t < prevT - 0.005) dir = -1;
      }
    } else if (t > prevT + 0.005) dir = 1;
    else if (t < prevT - 0.005) dir = -1;
    if (!dir && Math.abs(t - prevT) > 0.005) dir = Math.sign(t - prevT);

    // Стартовый fallback: первый target часто приходит с нативным v=0,
    // хотя цель уже сместилась. Считаем скорость по смещению цели,
    // чтобы rate применился сразу, а не через ~100мс.
    if (!scrubCtl.motionSeen && scrubCtl.v < 0.05) {
      try {
        const refT = scrubCtl.prevAt || scrubCtl.startedAt || now;
        const dtF = (now - refT) / 1000;
        if (dtF > 0.001 && dtF < 1) {
          const moved = Math.abs(t - prevT);
          if (moved > 0.001) {
            const inst = Math.min(40, moved / dtF);
            if (inst > scrubCtl.v) {
              scrubCtl.v = inst;
              scrubCtl.speedSource = 'fallback-start';
            }
            if (!dir) dir = Math.sign(t - prevT);
          }
        }
      } catch (e) {}
    }

    // Режим — по направлению цели/жеста, а не по target vs currentTime.
    if (dir > 0) {
      if (scrubCtl.mode !== 'rate') { scrubCtl.mode = 'rate'; scrubCtl.inFlight = false; }
    } else if (dir < 0) {
      if (scrubCtl.mode !== 'seek') {
        if (scrubCtl.mode === 'rate' || scrubCtl.rateSetup) {
          scrubRestore();
          sLog('rate -> seek: playbackRate restored to 1');
        }
        scrubCtl.mode = 'seek';
      }
    }
    if (!scrubCtl.mode) scrubCtl.mode = (dir < 0) ? 'seek' : 'rate';

    if (Math.abs(scrubCtl.v) >= 0.05) {
      if (!scrubCtl.motionSeen) scrubCtl.firstMotionAt = now;
      scrubCtl.motionSeen = true;
      scrubCtl.lastNonZeroVelAt = now;
    }
    if (Math.abs(t - prevT) > 0.2 || Math.abs(scrubCtl.v) > 0.2) scrubCtl.seenMotion = true;
    scrubCtl.target = t;
    scrubCtl.lastTargetAt = now;
    scrubCtl.prevTarget = t;
    scrubCtl.prevAt = now;
    scrubCtl.inertia = !!inertia;
    if (inertia) {
      if (scrubCtl.phase !== 'inertia') scrubCtl.lastRateSetAt = 0; // первый inertia-rate — сразу
      scrubCtl.phase = 'inertia';
    } else if (scrubCtl.phase !== 'inertia') scrubCtl.phase = 'drag';
    scrubCtl.lastAppliedAt = recvNow;
    scrubCtl.targetsApplied++;
    if (wasFirst) sLog('scrub target first phase=' + scrubCtl.phase + ' vel=' + String(scrubCtl.v).slice(0, 5) +
      ' motion=' + scrubCtl.motionSeen);
    if (!scrubCtl.active) scrubBegin();
    if (scrubCtl.mode === 'rate') {
      try {
        if (scrubCtl.tick) { clearTimeout(scrubCtl.tick); scrubCtl.tick = 0; }
        scrubTickSafe();
      } catch (e) { logOnce('scrubTick sync error id=' + scrubCtl.gestureId + ' ' + e); }
    }
    return { ok: true };
  }

  function isTargetBuffered(video, target) {
    try {
      for (let i = 0; i < video.buffered.length; i++) {
        if (target >= video.buffered.start(i) - 0.5 && target <= video.buffered.end(i) + 0.5) return true;
      }
    } catch (e) {}
    return false;
  }

  function scrubEnd(finalFrac) {
    if (scrubCtl.mode === 'rate') {
      scrubCtl.ending = true;
      scrubCtl.endingAt = performance.now();
      const videoNow = scrubVideo();
      const durNow = videoNow && isFinite(videoNow.duration) ? videoNow.duration : 0;
      let finalTarget = scrubCtl.target;
      if (finalFrac != null && isFinite(Number(finalFrac)) && durNow > 0) {
        finalTarget = Math.min(durNow - 0.2, Math.max(0, Number(finalFrac) * durNow));
      }
      // Раньше здесь было only isTargetBuffered: если цель уже в буфере,
      // финальный seek пропускался. Но rate-превью на VK MSE может стоять
      // на месте (currentTime не едет), и видео остаётся на старой позиции.
      // Поэтому сверяем фактические часы, а не только буфер.
      const curNow = videoNow && isFinite(videoNow.currentTime) ? videoNow.currentTime : 0;
      const needFinalSeek = !!videoNow && Math.abs(finalTarget - curNow) > 0.75;
      sLog('rate preview end target=' + finalTarget.toFixed(1) +
           ' cur=' + (videoNow ? videoNow.currentTime.toFixed(1) : '?') +
           ' needFinalSeek=' + needFinalSeek);
      scrubRestore();
      scrubFinish();
      if (needFinalSeek) {
        const seekFrac = (finalFrac != null && isFinite(Number(finalFrac)))
          ? Number(finalFrac)
          : (durNow > 0 ? finalTarget / durNow : 0);
        try { window.__sollorExecuteVideoCommand('seek_frac', seekFrac); } catch (e) {}
      }
      return { ok: true };
    }
    // Назад: ждём последние кадры (settle).
    scrubCtl.ending = true;
    scrubCtl.endingAt = performance.now();
    return { ok: true };
  }

  function scrubRestore() {
    if (!scrubCtl.rateSetup) return;
    const video = scrubVideo();
    scrubCtl.rateSetup = false;
    scrubCtl.rateReq = 1;
    if (!video) return;
    sLog('scrub restore requested: active=' + scrubCtl.active +
         ' mode=' + (scrubCtl.mode || '?') + ' before=' + video.playbackRate.toFixed(2));
    try {
      video.__sollorRateSet = true;
      video.playbackRate = 1;
    } catch (e) {}
    sLog('scrub restore applied: actual=' + video.playbackRate.toFixed(2));
    try { video.muted = scrubCtl.origMuted; } catch (e) {}
    if (scrubCtl.origPaused) { scrubCtl.lastPauseSource = 'our-restore'; try { video.pause(); } catch (e) {} }
  }

  function scheduleIdleRateGuard() {
    scrubCtl.idleRateGuardToken++;
    const token = scrubCtl.idleRateGuardToken;
    const delays = [100, 300, 600, 1000];
    delays.forEach(function (ms) {
      setTimeout(function () {
        if (token !== scrubCtl.idleRateGuardToken || scrubCtl.active || scrubCtl.rateHoldActive) return;
        const video = scrubVideo();
        if (!video) return;
        if (Math.abs(video.playbackRate - 1) > 0.01) {
          sLog('idle rate guard at=' + ms + 'ms actual=' + video.playbackRate.toFixed(2) +
               ' -> force 1');
          try { video.__sollorRateSet = true; video.playbackRate = 1; } catch (e) {}
        }
      }, ms);
    });
  }

  function scrubFinish(reason) {
    scrubCtl.finishReason = reason || 'end';
    const finishMode = scrubCtl.mode || 'seek';
    scrubCtl.mode = '';
    scrubRestore();
    if (scrubCtl.tick) { clearTimeout(scrubCtl.tick); scrubCtl.tick = 0; }
    const deltaSec = scrubCtl.target - scrubCtl.startTarget;
    sLog('scrub end id=' + scrubCtl.gestureId + ': frames=' + scrubCtl.frames + ' sends=' + scrubCtl.sends +
         ' latency=' + Math.round(scrubCtl.latency) + ' v=' + Math.round(scrubCtl.v) +
         ' delta=' + deltaSec.toFixed(1) + 's mode=' + finishMode +
         ' rate=' + scrubCtl.rateActual.toFixed(1) + ' rateFrames=' + scrubCtl.rateFrames +
         ' phase=' + (scrubCtl.phase || '?') + ' src=' + (scrubCtl.speedSource || '?') +
         ' reason=' + scrubCtl.finishReason +
         ' targets=' + scrubCtl.targetsRecv + '/' + scrubCtl.targetsApplied +
         ' rateApplied=' + scrubCtl.rateApplied + ' rVFCs=' + scrubCtl.rateFrames +
         ' settle=' + Math.round(performance.now() - scrubCtl.endingAt) + 'ms');
    scrubCtl.active = false;
    scrubCtl.ending = false;
    scrubCtl.inFlight = false;
    scrubCtl.mode = '';
    scheduleIdleRateGuard();
    try { emitState(); } catch (e) {}
  }

  function rateHoldStats(video, phase) {
    try {
      const nowR = performance.now();
      let quality = '';
      try {
        if (typeof video.getVideoPlaybackQuality === 'function') {
          const q = video.getVideoPlaybackQuality();
          quality = ' totalFrames=' + (q.totalVideoFrames != null ? q.totalVideoFrames : '?') +
                    ' dropped=' + (q.droppedVideoFrames != null ? q.droppedVideoFrames : '?');
        }
      } catch (e) {}
      sLog('RATE_HOLD ' + phase +
           ' rate=' + (video.playbackRate || 0).toFixed(2) +
           ' cur=' + (video.currentTime || 0).toFixed(2) +
           ' ready=' + video.readyState + ' net=' + video.networkState +
           ' paused=' + video.paused +
           ' buf=[' + scrubRanges(video, 'buffered') + ']' +
           ' ahead=' + scrubBufferedAhead(video).toFixed(1) +
           ' seekable=[' + scrubRanges(video, 'seekable') + ']' +
           ' vfc=' + scrubCtl.rateHoldVfc +
           ' vfcAge=' + (scrubCtl.rateHoldLastVfcAt ? Math.round(nowR - scrubCtl.rateHoldLastVfcAt) : -1) + 'ms' +
           quality);
    } catch (e) {
      try { sLog('RATE_HOLD stats error: ' + e); } catch (e2) {}
    }
  }

  function startRateHoldMonitor(video) {
    scrubCtl.rateHoldVfc = 0;
    scrubCtl.rateHoldLastVfcAt = 0;
    scrubCtl.rateHoldStartedAt = performance.now();
    if (typeof video.requestVideoFrameCallback === 'function') {
      const tick = function () {
        if (!scrubCtl.rateHoldActive) return;
        scrubCtl.rateHoldVfc++;
        scrubCtl.rateHoldLastVfcAt = performance.now();
        try { video.requestVideoFrameCallback(tick); } catch (e) {}
      };
      try { video.requestVideoFrameCallback(tick); } catch (e) {}
    }
    rateHoldStats(video, 'start');
    if (scrubCtl.rateHoldLogTimer) clearTimeout(scrubCtl.rateHoldLogTimer);
    const logTick = function () {
      if (!scrubCtl.rateHoldActive) return;
      rateHoldStats(video, 'tick');
      scrubCtl.rateHoldLogTimer = setTimeout(logTick, 500);
    };
    scrubCtl.rateHoldLogTimer = setTimeout(logTick, 500);
  }

  function stopRateHoldMonitor(video) {
    if (scrubCtl.rateHoldLogTimer) { clearTimeout(scrubCtl.rateHoldLogTimer); scrubCtl.rateHoldLogTimer = 0; }
    if (video) rateHoldStats(video, 'end');
  }

  // Публичный вход: вызывается из content.js (расширения)
  window.__sollorExecuteVideoCommand = function (action, value, value2) {
    // Управляем только видео в фулскрине. Команды приходят broadcast'ом во
    // все фреймы, поэтому остальные просто игнорируют их.
    const ALWAYS = { fullscreen: 1, hide_player_ui: 1, show_player_ui: 1, cover_on: 1, cover_off: 1, pause: 1, scrub_heartbeat: 1 };
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    const fsV = fsEl ? findVideoIn(fsEl) : null;
    if (!ALWAYS[action] && !(fsEl && fsV)) {
      if (String(action).indexOf('scrub_') === 0) {
        sLog('scrub guard reject ' + action + ' fs=' + (fsEl ? 1 : 0) + ' v=' + (fsV ? 1 : 0));
      }
      return { ok: false, reason: 'не в фулскрине' };
    }
    if (action === 'scrub_heartbeat') {
      scrubCtl.lastAliveAt = performance.now();
      return { ok: true };
    }
    if (action === 'fullscreen' && !fsEl && window !== window.top) return { ok: false, reason: 'не top-frame' };
    if (action === 'scrub_begin') return scrubBegin(value);
    if (action === 'scrub_end') return scrubEnd(value);
    if (action === 'scrub_target' || action === 'scrub_target_i') {
      return scrubTarget(value, action === 'scrub_target_i', value2);
    }
    sLog('нажато: ' + action + (value != null ? ' (' + value + ')' : ''));
    const video = findVideo();
    sLog('видео: ' + (video ? ('найдено, ' + (video.videoWidth || '?') + 'x' + (video.videoHeight || '?') +
      ', ' + (video.paused ? 'пауза' : 'играет')) : 'не найдено') + (video && video.getRootNode() !== document ? ', в shadow DOM' : ''));

    let res = tryLevel1(action, value, video);
    if (!res.ok) res = tryLevel3(action, value);
    sLog('результат: ' + (res.ok ? 'OK' : 'FAIL') +
      (res.reason ? ' | ' + res.reason : '') + (res.via ? ' | via=' + res.via : ''));
    return res;
  };


  // ---- Диагностика раскладки: почему скраббер не виден ----
  function createJWAdapter(player) {
    const m = { ready:'ready', duration:'duration', time:'time', seeked:'seeked', play:'play', pause:'pause', buffer:'buffer', bufferchange:'bufferChange', ratechange:'ratechange', playlistitem:'playlistItem' };
    return {
      getDuration() { return player.getDuration() || 0; },
      getPosition() { return player.getPosition() || 0; },
      getPlaybackRate() { try { return player.getPlaybackRate() || 1; } catch (e) { return 1; } },
      seek(t) { player.seek(t); }, play() { player.play(); }, pause() { player.pause(); },
      on(e, f) { player.on(m[e] || e, f); }, off(e, f) { player.off(m[e] || e, f); }
    };
  }

  function createVideoJsAdapter(player) {
    const m = { ready:'ready', duration:'durationchange', time:'timeupdate', seeked:'seeked', play:'play', pause:'pause', buffer:'waiting', bufferchange:'canplay', ratechange:'ratechange', playlistitem:'loadstart' };
    return {
      getDuration() { return player.duration() || 0; },
      getPosition() { return player.currentTime() || 0; },
      getPlaybackRate() { return player.playbackRate() || 1; },
      seek(t) { player.currentTime(t); }, play() { player.play(); }, pause() { player.pause(); },
      on(e, f) { player.on(m[e] || e, f); }, off(e, f) { player.off(m[e] || e, f); }
    };
  }

  function createPlyrAdapter(plyr) {
    const media = plyr.media;
    const m = { ready:'ready', duration:'durationchange', time:'timeupdate', seeked:'seeked', play:'play', pause:'pause', buffer:'waiting', bufferchange:'canplay', ratechange:'ratechange', playlistitem:'loadstart' };
    return {
      getDuration() { return media.duration || 0; },
      getPosition() { return media.currentTime || 0; },
      getPlaybackRate() { return media.playbackRate || 1; },
      seek(t) { scrubSetCurrentTime(media, t, 'adapter'); }, play() { plyr.play(); }, pause() { plyr.pause(); },
      on(e, f) { plyr.on(m[e] || e, f); }, off(e, f) { plyr.off(m[e] || e, f); }
    };
  }

  function createHtml5Adapter(video) {
    const m = { ready:'loadedmetadata', duration:'durationchange', time:'timeupdate', seeked:'seeked', play:'play', pause:'pause', buffer:'waiting', bufferchange:'canplay', ratechange:'ratechange', playlistitem:'loadstart' };
    return {
      getDuration() {
        let d = video.duration;
        if (d === Infinity || Number.isNaN(d)) {
          try {
            if (video.seekable && video.seekable.length > 0) d = video.seekable.end(video.seekable.length - 1);
            if ((d === Infinity || Number.isNaN(d)) && video.buffered && video.buffered.length > 0) d = video.buffered.end(video.buffered.length - 1);
          } catch(e) {}
        }
        return (isFinite(d) && d > 0) ? d : 0;
      },
      getPosition() { return video.currentTime || 0; },
      getPlaybackRate() { return video.playbackRate || 1; },
      seek(t) { try { scrubSetCurrentTime(video, t, 'adapter'); } catch (e) {} },
      play() { try { const p = video.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {} },
      pause() { try { video.pause(); } catch (e) {} },
      on(e, f) { video.addEventListener(m[e] || e, f); },
      off(e, f) { video.removeEventListener(m[e] || e, f); }
    };
  }

  // ============================================================
  // ПОИСК АДАПТЕРА И КОНТЕЙНЕРА
  // ============================================================
  function findAdapter(container) {
    if (!container) return null;
    if (container.tagName === 'VIDEO') return { type: 'html5', adapter: createHtml5Adapter(container) };

    try {
      if (typeof window.jwplayer === 'function') {
        const jwEl = container.classList && container.classList.contains('jwplayer') ? container : container.querySelector('.jwplayer[id]');
        if (jwEl && jwEl.id) {
          const p = window.jwplayer(jwEl.id);
          if (p && typeof p.getState === 'function') return { type: 'jwplayer', adapter: createJWAdapter(p) };
        }
      }
    } catch (e) {}

    try {
      if (typeof window.videojs === 'function') {
        const el = container.classList && container.classList.contains('video-js') ? container : container.querySelector('.video-js');
        if (el && typeof el.player === 'function') {
          const p = el.player();
          if (p && typeof p.duration === 'function') return { type: 'videojs', adapter: createVideoJsAdapter(p) };
        }
      }
    } catch (e) {}

    try {
      const plyrEl = container.classList && container.classList.contains('plyr') ? container : container.querySelector('.plyr');
      if (plyrEl) {
        const p = typeof plyrEl.plyr === 'function' ? plyrEl.plyr() : plyrEl.plyr;
        if (p && p.media) return { type: 'plyr', adapter: createPlyrAdapter(p) };
      }
    } catch (e) {}

    const video = container.tagName === 'VIDEO' ? container : container.querySelector('video');
    if (video) return { type: 'html5', adapter: createHtml5Adapter(video) };

    return null;
  }

  function findVisibleContainerFor(videoOrIframe) {
    let el = videoOrIframe;
    if (el.tagName === 'VIDEO' || el.tagName === 'IFRAME') el = el.parentElement;
    if (!el) return document.body;

    const vr = el.getBoundingClientRect();
    const videoArea = Math.max(1, vr.width * vr.height);

    // Известные обёртки плееров — берём сразу
    let check = el, depth = 0;
    while (check && check !== document.body && depth < 15) {
      if (check.classList.contains('plyr') || check.classList.contains('video-js') ||
          check.classList.contains('jwplayer') || check.classList.contains('jw-wrapper') ||
          check.id === 'kt_player' || (check.className && String(check.className).indexOf('kt_player') >= 0)) {
        return check;
      }
      check = check.parentElement; depth++;
    }

    // Иначе — ближайший предок, размер которого сопоставим с видео.
    // Это отсекает случаи, когда плеером оказывался контейнер всей страницы
    // высотой в несколько экранов (скраббер уезжал за пределы экрана).
    let best = el;
    let cur = el.parentElement, d = 0;
    while (cur && cur !== document.body && d < 8) {
      const r = cur.getBoundingClientRect();
      const area = r.width * r.height;
      if (area <= videoArea * 4 && r.width >= vr.width * 0.9) best = cur;
      else break;
      cur = cur.parentElement; d++;
    }
    return best;
  }

  let lastPickLog = '';

  function insidePlayerBox(v) {
    try {
      return !!(v.closest && v.closest(
        '#player_div, .player-box, .plyr, .jwplayer, .video-js, [id*="player"], [class*="player"]'
      ));
    } catch (e) { return false; }
  }

  function pickBestVideo() {
    const all = [];
    document.querySelectorAll('video').forEach(function (v) {
      if (!v.closest('.sollor-scrub')) all.push(v);
    });
    if (!all.length) return null;

    const info = all.map(function (v) {
      const r = v.getBoundingClientRect();
      const area = (r.width || 0) * (r.height || 0);
      const hasDuration = isFinite(v.duration) && v.duration > 0;
      return {
        v: v, area: area, w: r.width, h: r.height,
        dur: hasDuration, paused: v.paused,
        big: (r.width >= 160 && r.height >= 90),
        box: insidePlayerBox(v)
      };
    });

    // Видео внутри контейнера плеера — главный кандидат даже при preload=none,
    // когда duration ещё неизвестен и видео на паузе.
    const usable = info.filter(function (i) {
      return i.big && (i.dur || !i.paused || i.box);
    });

    // Резерв: если строгие условия никого не пропустили, берём самое
    // крупное видимое видео. Состояние всё равно нужно, даже если
    // длительность ещё не пришла (преload=none, SPA, shadow DOM).
    if (!usable.length) {
      const fallback = info
        .filter(function (i) { return i.big; })
        .sort(function (a, b) { return b.area - a.area; });
      if (fallback.length) {
        sLog('резервный выбор видео: ' + Math.round(fallback[0].w) + 'x' + Math.round(fallback[0].h));
        return fallback[0].v;
      }

      const brief = info.map(function (i) {
        return Math.round(i.w) + 'x' + Math.round(i.h) +
          (i.dur ? ' dur' : ' nodur') + (i.paused ? ' paused' : ' play') + (i.box ? ' box' : '');
      }).join(' | ');
      const msg = 'нет подходящего видео: ' + info.length + ' [' + brief + ']';
      if (msg !== lastPickLog) { lastPickLog = msg; try { window.Sollor.log('player', msg); } catch (e) {} }
      return null;
    }

    let best = usable.filter(function (i) { return !i.paused; })[0];
    if (!best) best = usable.filter(function (i) { return i.dur; })[0];
    if (!best) best = usable.sort(function (a, b) { return b.area - a.area; })[0];
    lastPickLog = '';
    return best.v;
  }

  function pickPlayerTarget() {
    const knownSelectors = ['.jwplayer[id]', '.video-js', '.plyr'];
    for (const sel of knownSelectors) {
      const nodes = document.querySelectorAll(sel);
      for (const node of nodes) {
        if (node.closest('.sollor-scrub')) continue;
        const found = findAdapter(node);
        if (found) return { target: findVisibleContainerFor(node), adapter: found.adapter, type: found.type };
      }
    }
    const video = pickBestVideo();
    if (video) {
      const found = findAdapter(video);
      if (found) return { target: findVisibleContainerFor(video), adapter: found.adapter, type: found.type };
    }
    return null;
  }

  // ============================================================
  // АВТОИНИЦИАЛИЗАЦИЯ
  // ============================================================
  let currentDestroy = null, autoInitTimer = null, autoInitAttempts = 0;

  function tryAttach() {
    if (window.__sollorAttachedOnce && currentDestroy) return true;
    if (currentDestroy) {
      const scrubber = document.querySelector('.sollor-scrub');
      if (!scrubber || scrubber.clientHeight === 0) {
        try { currentDestroy(); } catch(e){}
        currentDestroy = null;
      } else {
        return true;
      }
    }

    const picked = pickPlayerTarget();
    if (!picked) return false;

    // Нативный скраббер: DOM не строим, только запоминаем адаптер.
    try { window.Sollor.log('player', 'плеер определён: ' + picked.type); } catch (e) {}
    window.__sollorAttachedOnce = true;
    currentDestroy = function () {};
    return true;
  }



  // Тап по странице в фулскрине — сообщаем приложению
  document.addEventListener('click', function () {
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (!fsEl) return;
      // VK показывает свои контролы на тап — сразу прячем их заново
      if (hiddenUiStyle) applyHideAll();
      document.dispatchEvent(new CustomEvent('sollor-tap'));
    } catch (e) {}
  }, true);

  // Ушли со страницы/вкладки — обязательно вернуть обычную скорость.
  document.addEventListener('visibilitychange', function () {
    try {
      if (document.hidden && scrubCtl && scrubCtl.active) {
        sLog('scrub auto-finish (hidden)');
        scrubFinish('visibility');
      }
    } catch (e) {}
  });


  // Плеер начал играть — значит он есть, пытаемся привязаться сразу
  document.addEventListener('play', function () {
    if (!window.__sollorAttachedOnce) {
      autoInitAttempts = 0;
      if (autoInitTimer) { clearTimeout(autoInitTimer); autoInitTimer = null; }
      if (tryAttach()) return;
      autoInit();
    }
  }, true);

  function autoInit() {
    if (autoInitTimer) { clearTimeout(autoInitTimer); autoInitTimer = null; }
    // Не сдаёмся: на SPA плеер может появиться позже.
    // Продолжаем редкие попытки бесконечно.
    const slowRetry = autoInitAttempts >= MAX_AUTO_INIT_ATTEMPTS;
    autoInitAttempts++;
    if (tryAttach()) return;
    // backoff: 500мс → 1с → 2с → 4с, дальше 5с
    const delay = slowRetry
      ? 5000
      : Math.min(AUTO_INIT_INTERVAL_MS * Math.pow(2, Math.min(autoInitAttempts - 1, 4)), 5000);
    autoInitTimer = setTimeout(autoInit, delay);
  }

  // ===== Состояние для нативного скраббера =====
  let lastEmitLog = 0;

  function emitState() {
    try {
      const nowL = Date.now();
      if (nowL - lastEmitLog > 3000) {
        lastEmitLog = nowL;
        const vv = findVideo();
        sLog('emit tick: video=' + (vv ? 'yes' : 'no') +
             (vv ? ' dur=' + Number(vv.duration || 0).toFixed(1) +
                   ' paused=' + vv.paused : '') +
             ' stateFlag=' + (window.__sollorStateVideo ? 'set' : 'none'));
      }
    } catch (e) {}
    // Фоновая вкладка не должна поставлять состояние: иначе скраббер
    // показывает чужое видео на страницах без плеера.
    try { if (document.visibilityState === 'hidden') return; } catch (e) {}

    // Главное: состояние берём с ТОГО видео, которое реально играет.
    // Плееры часто держат в DOM несколько <video>, и «первое» может быть
    // на паузе (превью, рекламный слой) — тогда шкала замирает.
    let v = null;
    try {
      // Важно: берём видео и из shadow DOM — иначе у плееров вроде vkvideo
      // находился пустой элемент снаружи, без длительности.
      let all;
      try {
        all = deepQuery('video');
      } catch (e) {
        all = Array.prototype.slice.call(document.querySelectorAll('video'));
      }
      all = all.filter(function (el) {
        if (!el || !el.isConnected) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      const playing = all.filter(function (el) {
        return !el.paused && !el.ended && el.readyState > 2;
      });
      const withDur = all.filter(function (el) {
        return isFinite(el.duration) && el.duration > 0;
      });
      // Приоритет: есть длительность (то есть это настоящее видео),
      // среди них — играющие, иначе самое крупное.
      let pool;
      if (withDur.length) {
        const playingWithDur = withDur.filter(function (el) { return !el.paused; });
        pool = playingWithDur.length ? playingWithDur : withDur;
      } else {
        pool = playing.length ? playing : all;
      }
      pool.sort(function (a, b) {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return rb.width * rb.height - ra.width * ra.height;
      });
      v = pool[0] || null;
    } catch (e) {}
    let fsV = null;
    try {
      const fe = document.fullscreenElement || document.webkitFullscreenElement;
      if (fe) fsV = findVideoIn(fe);
    } catch (e) {}
    if (fsV) v = fsV;
    if (!v) { try { v = findVideo(); } catch (e) {} }
    if (!v || v.tagName !== 'VIDEO' || !v.isConnected) return;
    if (!fsV) return;
    try {
      window.__sollorStateVideo = v;
      const detail = {
        videoId: (v.currentSrc || v.src || ''),
        duration: isFinite(v.duration) ? v.duration : 0,
        position: v.currentTime || 0,
        paused: !!v.paused,
        muted: !!v.muted,
        rate: v.playbackRate || 1,
        buffering: v.readyState < 3,
        seeking: !!v.seeking,
        inFullscreen: !!fsV,
        mode: scrubCtl.mode || '',
        mse: isMseVideo(v),
        videoWidth: Number(v.videoWidth) || 0,
        videoHeight: Number(v.videoHeight) || 0,
        orientation: (function () {
          var p = window.__sollorOrientProbe;
          if (!p) return null;
          return {
            lockCalls: p.lockCalls, accepted: p.accepted, rejected: p.rejected,
            lastTarget: p.lastTarget, lastResult: p.lastResult, lastRejected: p.lastRejected,
            result: p.result, videoWidth: p.videoW, videoHeight: p.videoH
          };
        })(),
        bufferedFrac: (function () {
          try {
            const dur = isFinite(v.duration) ? v.duration : 0;
            if (!dur) return 0;
            for (let i = 0; i < v.buffered.length; i++) {
              if (v.buffered.start(i) <= v.currentTime && v.currentTime <= v.buffered.end(i)) {
                return Math.min(1, v.buffered.end(i) / dur);
              }
            }
            return 0;
          } catch (e) { return 0; }
        })()
      };
      document.dispatchEvent(new CustomEvent('sollor-state', { detail: detail }));
      /* diagnostics disabled */
    } catch (e) {}
  }

  function startStatePump() {
    setInterval(emitState, 400);
    ['play', 'pause', 'seeked', 'durationchange', 'volumechange', 'loadedmetadata', 'fullscreenchange']
      .forEach(function (ev) { document.addEventListener(ev, emitState, true); });
    emitState();
  }

  function bootstrap() {
    try { sLog('bootstrap: start, readyState=' + document.readyState); } catch (e) {}
    if (DISABLED) { try { sLog('bootstrap: disabled'); } catch (e) {} return; }
    
    // Показываем тост сразу, чтобы он висел, даже если плеер не найден


    // Плеер мог появиться уже сейчас — не ждём таймера.
    // Повтор через 500мс остаётся для SPA/ленивых сайтов.
    try {
      autoInit();
    } catch (e) {
    }

    setTimeout(function () {
    }, 500);

    try { startStatePump(); sLog('bootstrap: state pump started'); } catch (e) { try { sLog('bootstrap: pump fail ' + e); } catch (e2) {} }

  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootstrap);
  else bootstrap();


  // Аватарка сообщества/og:image — шлём независимо от наличия видео на странице
  (function () {
    if (window !== window.top) return;
    let last = '';
    function pickAvatar() {
      try {
        const el = document.querySelector('[id^="community_avatar_"] img') ||
                   document.querySelector('img[elementtiming="HET_community_avatar"]');
        if (el && el.src) return el.src;
        const meta = document.querySelector('meta[property="og:image"], meta[name="og:image"], meta[property="twitter:image"], meta[name="twitter:image"]');
        if (meta && meta.content) return meta.content;
        // SPA-версии ВК (m.vk.ru): аватарка — квадратная картинка vkuserphoto
        // в верхней части страницы; берём самую крупную подходящую.
        let best = null, bestArea = 0;
        const imgs = document.querySelectorAll('img[src*="vkuserphoto"], img[src*="userphoto"], img[src*="sun9"], img[src*="sun"]');
        for (let i = 0; i < imgs.length; i++) {
          const im = imgs[i];
          const r = im.getBoundingClientRect();
          if (r.width < 40 || r.height < 40) continue;
          if (r.top > window.innerHeight * 0.75) continue;
          const ar = r.width / r.height;
          if (ar < 0.75 || ar > 1.33) continue;
          const area = r.width * r.height;
          if (area > bestArea) { bestArea = area; best = im; }
        }
        if (best && best.src) return best.src;
      } catch (e) {}
      return '';
    }
    function tick() {
      const u = pickAvatar();
      if (u && u !== last) {
        last = u;
        try { window.Sollor.log('avatar', 'found ' + u.slice(0, 120)); } catch (e) {}
        document.dispatchEvent(new CustomEvent('sollor-avatar', { detail: { url: u } }));
      } else if (!u && !window.__sollorAvatarLogged) {
        window.__sollorAvatarLogged = true;
        try { window.Sollor.log('avatar', 'not found yet'); } catch (e) {}
      }
    }
    tick();
    setInterval(tick, 1500);
  })();
})();
