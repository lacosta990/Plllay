'use strict';

// ============================================================
// РАННИЙ МАРКЕР — до bootstrap() и до любых await/timer.
// Нужен, чтобы content.js/приложение могли отличить
// «скрипта нет вообще» от «скрипт есть, но API не виден».
// ============================================================
window.__sollorLoaded = '11.41';
window.__sollorDiag = {
  version: '9.68',
  loadedAt: Date.now(),
  readyState: document.readyState,
  attempts: 0,
  playerType: null,
  playerFound: false,
  attached: false,
  lastError: null,
  calls: [],
  isTop: (function(){ try { return window === window.top; } catch (e) { return false; } })()
};


// ============================================================
// ЛОГ НА ЭКРАНЕ (плашка в левом нижнем углу).
// Выключить / выпилить: поставить SOLLOR_LOG_ONSCREEN = false.
// Пишут оба слоя: sollor.js и content.js (через Sollor.log).
// ============================================================
var SOLLOR_LOG_ONSCREEN = false;   // визуальные логи выключены
var ENABLE_JS_SCRUBBER = false;    // резерв: DOM-скраббер (нативный основной)
var SOLLOR_LOG_MAX = 80;

window.__sollorLog = [];
(function () {
  // Диагностика видео: ошибки источников и остановки воспроизведения
  try {
    document.addEventListener('error', function (e) {
      const t = e.target;
      if (t && t.tagName === 'VIDEO') {
        const err = t.error;
        sLog('MEDIA_ERROR code=' + (err ? err.code : '?') +
             ' msg=' + (err ? err.message : '?') +
             ' net=' + t.networkState + ' ready=' + t.readyState +
             ' src=' + (t.currentSrc || '').slice(0, 120));
      }
    }, true);
  } catch (e) {}

  'use strict';
  var panel = null, listEl = null;

  function ensurePanel() {
    if (!SOLLOR_LOG_ONSCREEN) return null;      // панель не создаётся вообще
    if (panel && panel.isConnected) return panel;
    if (!document.body && !document.documentElement) return null;

    panel = document.createElement('div');
    panel.id = 'sollor-log-panel';
    panel.style.cssText = [
      'position:fixed', 'left:8px', 'bottom:8px', 'z-index:2147483647',
      'width:min(78vw,340px)', 'max-height:40vh', 'overflow:auto',
      'background:rgba(0,0,0,0.82)', 'color:#e6e6e6',
      'font:10px/1.35 ui-monospace,Menlo,monospace',
      'border:1px solid rgba(0,229,255,0.45)', 'border-radius:8px',
      'padding:6px 8px', 'box-shadow:0 2px 12px rgba(0,0,0,0.6)',
      'white-space:pre-wrap', 'pointer-events:auto'
    ].join(';');

    var head = document.createElement('div');
    head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;color:#00e5ff';
    var title = document.createElement('span');
    title.textContent = 'Sollor log';
    var close = document.createElement('button');
    close.textContent = '×';
    close.style.cssText = 'background:none;border:0;color:#00e5ff;font-size:14px;line-height:1;padding:0 2px';
    close.onclick = function (e) {
      e.stopPropagation();
      panel.style.display = 'none';
    };
    head.appendChild(title);
    head.appendChild(close);

    listEl = document.createElement('div');
    listEl.id = 'sollor-log-list';

    panel.appendChild(head);
    panel.appendChild(listEl);
    (document.body || document.documentElement).appendChild(panel);
    return panel;
  }

  function line(layer, msg) {
    var time = new Date();
    var stamp = String(time.getMinutes()).padStart(2, '0') + ':' +
                String(time.getSeconds()).padStart(2, '0');
    return '[' + stamp + '][' + (layer || 'js') + '] ' + msg;
  }

  window.Sollor = window.Sollor || {};
  window.Sollor.log = function (layer, msg) {
    var text = line(layer, msg);
    window.__sollorLog.push(text);
    if (window.__sollorLog.length > SOLLOR_LOG_MAX) window.__sollorLog.shift();
    try { console.log('[Sollor]', text); } catch (e) {}
    if (!SOLLOR_LOG_ONSCREEN) return;
    var p = ensurePanel();
    if (!p || !listEl) return;
    p.style.display = 'block';
    var row = document.createElement('div');
    row.textContent = text;
    listEl.appendChild(row);
    while (listEl.childNodes.length > SOLLOR_LOG_MAX) {
      listEl.removeChild(listEl.firstChild);
    }
    p.scrollTop = p.scrollHeight;
  };
})();

window.Sollor.log('js', 'sollor.js ' + window.__sollorLoaded + ' загружен, readyState=' + document.readyState);

(function() {
  // ===== КОНСТАНТЫ =====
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

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const formatTime = (t) => {
    if (!t || Number.isNaN(t) || t < 0) return '0:00';
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  // ===== ВИЗУАЛЬНЫЙ ЛОГ =====
  let toastEl = null;
  // ---- Диагностика ----
  function diag(update) {
    try {
      if (window.__sollorDiag && update) {
        Object.keys(update).forEach(k => { window.__sollorDiag[k] = update[k]; });
      }
      window.__sollorDiag && (window.__sollorDiag.calls = window.__sollorDiag.calls.slice(-20));
      console.log('[Sollor]', update);
    } catch (e) {}
  }

  var SOLLOR_TOASTS = false;   // визуальные подсказки выключены
  function showToast(text) {
    if (!SOLLOR_TOASTS) return;
    if (!document.body && !document.documentElement) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.id = 'sollor-toast';
      // position: fixed, чтобы не уезжал вместе с прокруткой, и был поверх всего
      toastEl.style.cssText = [
        'position:fixed', 'left:8px', 'bottom:8px', 'z-index:2147483647',
        'background:rgba(0,0,0,0.9)', 'color:#00e5ff', 'font:11px/1.35 monospace',
        'padding:8px 10px', 'border-radius:6px', 'max-width:78vw', 'max-height:45vh',
        'overflow:auto', 'white-space:pre-wrap', 'box-shadow:0 2px 12px rgba(0,0,0,0.6)',
        'border:1px solid rgba(0,229,255,0.4)', 
        'pointer-events:none', 
        'display:block'
      ].join(';');
      (document.body || document.documentElement).appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.style.display = 'block';
  }

  // ===== CSS =====

  // Кнопка play самого плеера VK дублирует нашу — скрываем всегда.

  // Скрываем дублирующую кнопку play и в теневых деревьях плеера
  function installShadowHide(res) {
    // Не скрываем play-кнопку сайта (она может быть частью управления плеером).
  }

  function ensureAlwaysHiddenCss() {
    try {
      if (document.getElementById('sollor-always-hidden')) return;
      const st = document.createElement('style');
      st.id = 'sollor-always-hidden';
      // Ничего не скрываем вне фулскрина: родной интерфейс плеера должен
      // открываться по тапу. Прячем только свои дубли внутри setPlayerUiHidden.
      st.textContent = '';
      (document.head || document.documentElement).appendChild(st);
    } catch (e) {}
  }

  function injectCSS() {
    if (document.getElementById('sollor-scrubber-css')) return;
    const style = document.createElement('style');
    style.id = 'sollor-scrubber-css';
    style.textContent = `
      .sollor-scrub {
        position: absolute; right: 20px; bottom: 44px;
        height: 70vh; max-height: calc(100% - 44px);
        display: flex; flex-direction: column;
        justify-content: center; align-items: flex-end;
        z-index: 2147483646 !important;
        touch-action: none; user-select: none; -webkit-user-select: none;
        cursor: ns-resize; pointer-events: none;
        transition: right 0.3s, left 0.3s;
      }
      .sollor-scrub__center {
        position: relative; width: 44px; height: 100%;
        overflow: hidden; pointer-events: auto;
        touch-action: none; z-index: 2147483647 !important;
        background: transparent;
      }
      .sollor-scrub__tape {
        position: absolute; left: 0; top: 50%; width: 100%; height: 100%;
        pointer-events: none; will-change: transform;
      }
      .sollor-scrub__tick {
        position: absolute; right: 0; width: 24px; height: 2px;
        background: rgba(255, 255, 255, 0.75); border-radius: 2px;
        display: none; opacity: 0.75;
      }
      .sollor-scrub__tick--dim { opacity: 0.5; width: 20px; }
      .sollor-scrub__marker {
        position: absolute; right: 0; top: 50%;
        transform: translate(0, -50%);
        width: 18px; height: 3px; background: #FFFFFF;
        border-radius: 2px; pointer-events: none; will-change: transform;
        transition: background 0.2s;
      }
      .sollor-scrub__tooltip {
        position: absolute; right: 100%; top: 50%;
        transform: translateY(-50%); margin-right: 12px;
        padding: 6px 8px; border-radius: 6px;
        background: rgba(0,0,0,0.85); color: #00e5ff;
        font-size: 12px; white-space: nowrap; pointer-events: none; display: none;
      }
      .sollor-scrub.sollor-scrub--left { right: auto; left: 20px; align-items: flex-start; }
      .sollor-scrub--left .sollor-scrub__marker { right: auto; left: 0; transform: translate(0, -50%); }
      .sollor-scrub--left .sollor-scrub__tick { right: auto; left: 0; }
      .sollor-scrub--left .sollor-scrub__tooltip {
        right: auto; left: 100%; margin-right: 0; margin-left: 12px;
      }
      .sollor-host-container { overflow: visible !important; }

      .sollor-overlay { pointer-events: none; }
      .sollor-overlay > * { pointer-events: none; }

      /* ===== Лента таймкодов ===== */
      .sollor-timecodes {
        position: absolute;
        display: flex; flex-direction: column;
        gap: 10px; padding: 6px 2px;
        overflow-y: auto; overflow-x: hidden;
        pointer-events: auto;
        z-index: 2147483646 !important;
        scrollbar-width: none;
        transition: opacity 0.18s ease;
        touch-action: pan-y;
      }
      .sollor-timecodes::-webkit-scrollbar { display: none; }
      .sollor-timecodes--horizontal {
        flex-direction: row; overflow-x: auto; overflow-y: hidden;
        touch-action: pan-x;
      }
      .sollor-tc-item {
        flex: 0 0 auto;
        width: 46px; height: 46px; border-radius: 50%;
        pointer-events: auto;
        background: rgba(0,0,0,0.45);
        border: 1px solid rgba(255,255,255,0.35);
        background-size: cover; background-position: center;
        display: flex; align-items: center; justify-content: center;
        overflow: hidden;
      }
      .sollor-tc-item.sollor-tc--active {
        border-color: #ffd400; box-shadow: 0 0 0 2px rgba(255,212,0,0.45);
      }
      .sollor-tc-dot {
        width: 8px; height: 8px; border-radius: 50%;
        background: rgba(255,255,255,0.85);
      }
      /* нет превью — маленькая точка вместо круга с рамкой */
      .sollor-tc-item.sollor-tc--empty {
        background: transparent; border: none;
        width: 16px; height: 16px;
      }
      .sollor-tc-item.sollor-tc--empty .sollor-tc-dot {
        width: 8px; height: 8px;
      }


      /* === ХАКИ ДЛЯ FULLSCREEN И LANDSCAPE В GECKOVIEW === */
      
      /* Принудительно развораем контейнер на весь экран, если он в фуллскрине */
      .sollor-host-container:fullscreen,
      .sollor-host-container:-webkit-full-screen,
      .sollor-host-container:-moz-full-screen {
        width: 100vw !important;
        height: 100vh !important;
        max-width: none !important;
        max-height: none !important;
        overflow: visible !important;
      }

      /* Если мы в фуллскрине, поднимаем скраббер поверх */
      :fullscreen .sollor-scrub,
      :-webkit-full-screen .sollor-scrub,
      :-moz-full-screen .sollor-scrub {
        z-index: 2147483647 !important;
        height: 90vh !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  // ============================================================
  // ПУБЛИЧНОЕ API ПЛЕЕРА — используется кнопками приложения.
  // Внутри работает тот же адаптер (JW / video.js / Plyr / HTML5),
  // который крутит скраббер, поэтому кнопки ведут себя так же,
  // как тап по встроенному плееру сайта.
  // ============================================================
  let activeAdapter = null;   // adapter из initScrubber
  let activeContainer = null; // DOM-контейнер плеера
  let activeVideoEl = null;   // исходный <video>, если он есть

  function setActive(adapter, container, rawVideo) {
    activeAdapter = adapter || null;
    activeContainer = container || null;
    activeVideoEl = rawVideo || null;
  }

  function clearActive() {
    activeAdapter = null;
    activeContainer = null;
    activeVideoEl = null;
  }

  function ensureAdapter() {
    if (activeAdapter) return activeAdapter;
    const picked = pickPlayerTarget();
    if (!picked) return null;
    activeAdapter = picked.adapter;
    activeContainer = picked.target;
    return activeAdapter;
  }

  // Кнопка fullscreen для плеера, у которого нет своего метода.
  // Сделано так же, как в игре и в обычных плеерах: фулскрин на контейнер,
  // а если контейнер не умеет — на <video>.
  function requestFullscreen(target) {
    if (!target) return;
    try {
      if (target.requestFullscreen) target.requestFullscreen();
      else if (target.webkitRequestFullscreen) target.webkitRequestFullscreen();
      else if (target.mozRequestFullScreen) target.mozRequestFullScreen();
      else {
        const v = findVideoIn(target);
        if (v && v.requestFullscreen) v.requestFullscreen();
      }
    } catch (e) { showToast('[Sollor] fullscreen: ' + e); }
  }

  function exitFullscreen() {
    const doc = document;
    try {
      if (doc.exitFullscreen) doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
      else if (doc.mozCancelFullScreen) doc.mozCancelFullScreen();
    } catch (e) {}
  }

  function isFullscreen() {
    return !!(document.fullscreenElement || document.webkitFullscreenElement ||
              document.mozFullScreenElement);
  }

  function findVideoIn(el) {
    if (!el) return null;
    if (el.tagName === 'VIDEO') return el;
    return el.querySelector('video');
  }

  function isPaused() {
    const a = ensureAdapter();
    if (activeVideoEl) {
      try { return !!activeVideoEl.paused; } catch (e) {}
    }
    const v = findVideoIn(activeContainer) || document.querySelector('video') || (a && a.video);
    if (v) { try { return !!v.paused; } catch (e) {} }
    return null;
  }

  function isMuted() {
    const a = ensureAdapter();
    if (activeVideoEl) { try { return !!activeVideoEl.muted; } catch (e) {} }
    const v = findVideoIn(activeContainer) || document.querySelector('video') || (a && a.video);
    if (v) { try { return !!v.muted; } catch (e) {} }
    return null;
  }

  // ============================================================
  // ПУБЛИЧНЫЙ API: window.Sollor
  // ============================================================
  window.Sollor = Object.assign(window.Sollor || {}, {
    version: '9.68',
    attach(adapter, container) {
      try { injectCSS(); sLog('bootstrap: injectCSS ok'); }
    catch (e) { try { sLog('bootstrap: injectCSS FAIL ' + e); } catch (e2) {} }
      const target = findVisibleContainerFor(container);
      const d = initScrubber(adapter, target);
      if (d) currentDestroy = d;
      return d;
    },
    toggleSide: () => window.__sollorToggleScrubberSide ? window.__sollorToggleScrubberSide() : 'none',
    getSide: () => window.__sollorGetScrubberSide ? window.__sollorGetScrubberSide() : 'none',
    destroy() { if (currentDestroy) { try { currentDestroy(); } catch (e) {} currentDestroy = null; } },

    // ---- Кнопки приложения ----
    ping() {
      const d = window.__sollorDiag || {};
      return {
        ok: true,
        version: window.__sollorLoaded,
        api: '9.68',
        attempts: d.attempts,
        playerFound: !!d.playerFound,
        playerType: d.playerType,
        attached: !!d.attached,
        isTop: d.isTop,
        lastError: d.lastError || null
      };
    },
    seekTo(t) {
      const a = ensureAdapter();
      if (!a) return { ok: false, error: 'no player' };
      try { a.seek(Math.max(0, Number(t) || 0)); return { ok: true }; }
      catch (e) { return { ok: false, error: String(e) }; }
    },
    setCover(on) {
      try {
        const v = anchorVideo ? anchorVideo() : null;
        const target = v || document.querySelector('video');
        if (!target) return { ok: false, error: 'no video' };
        target.style.setProperty('object-fit', on ? 'cover' : 'contain', 'important');
        return { ok: true, cover: !!on };
      } catch (e) { return { ok: false, error: String(e) }; }
    },
    playPause() {
      diag({ calls: (window.__sollorDiag.calls || []).concat([{ t: Date.now(), m: 'playPause' }]) });
      const a = ensureAdapter();
      if (!a) return { ok: false, error: 'no player' };
      try {
        const paused = isPaused();
        if (paused === null) { a.play(); }
        else if (paused) { a.play(); } else { a.pause(); }
        return { ok: true, paused: isPaused() };
      } catch (e) { return { ok: false, error: String(e) }; }
    },
    seekBackward(seconds) {
      diag({ calls: (window.__sollorDiag.calls || []).concat([{ t: Date.now(), m: 'seekBackward' }]) });
      const a = ensureAdapter();
      if (!a) return { ok: false, error: 'no player' };
      const step = (typeof seconds === 'number') ? seconds : 10;
      try {
        const pos = a.getPosition() || 0;
        a.seek(Math.max(0, pos - step));
        return { ok: true, position: a.getPosition() };
      } catch (e) { return { ok: false, error: String(e) }; }
    },
    seekForward(seconds) {
      diag({ calls: (window.__sollorDiag.calls || []).concat([{ t: Date.now(), m: 'seekForward' }]) });
      const a = ensureAdapter();
      if (!a) return { ok: false, error: 'no player' };
      const step = (typeof seconds === 'number') ? seconds : 10;
      try {
        const pos = a.getPosition() || 0;
        const dur = a.getDuration() || Infinity;
        a.seek(Math.min(dur, pos + step));
        return { ok: true, position: a.getPosition() };
      } catch (e) { return { ok: false, error: String(e) }; }
    },
    toggleMute() {
      diag({ calls: (window.__sollorDiag.calls || []).concat([{ t: Date.now(), m: 'toggleMute' }]) });
      const a = ensureAdapter();
      const v = activeVideoEl || findVideoIn(activeContainer) || document.querySelector('video');
      if (v) {
        try { v.muted = !v.muted; return { ok: true, muted: v.muted }; }
        catch (e) { return { ok: false, error: String(e) }; }
      }
      if (a && typeof a.setMuted === 'function') {
        try { a.setMuted(!a.getMuted()); return { ok: true }; } catch (e) {}
      }
      return { ok: false, error: 'no audio support' };
    },
    toggleFullscreen() {
      diag({ calls: (window.__sollorDiag.calls || []).concat([{ t: Date.now(), m: 'toggleFullscreen' }]) });
      try {
        if (isFullscreen()) { exitFullscreen(); }
        else { requestFullscreen(activeContainer || findVideoIn(document.body)); }
        return { ok: true, fullscreen: isFullscreen() };
      } catch (e) { return { ok: false, error: String(e) }; }
    },
    getState() {
      diag({ calls: (window.__sollorDiag.calls || []).concat([{ t: Date.now(), m: 'getState' }]) });
      const a = ensureAdapter();
      if (!a) return null;
      return {
        paused: isPaused(),
        muted: isMuted(),
        position: (() => { try { return a.getPosition(); } catch (e) { return null; } })(),
        duration: (() => { try { return a.getDuration(); } catch (e) { return null; } })(),
        fullscreen: isFullscreen()
      };
    }
  });


  // ============================================================
  // КНОПКИ CONTROL BAR — уровни 1/2/3 из спецификации.
  //   L1 — прямой <video> (с обходом shadow DOM)
  //   L2 — синтетические клавиши плеере (Space, ←, →, M, F)
  //   L3 — адаптер конкретного плеера (JW / video.js / Plyr)
  // Пишет в плашку логов: что нажато и каким уровнем сработало.
  // ============================================================
  const VIDEO_LEVELS = { L1: 'L1 видео', L2: 'L2 клавиши', L3: 'L3 плеер' };
  const VIDEO_KEYS = {
    'play-pause': [{ key: ' ', code: 'Space' }],
    'rewind':     [{ key: 'ArrowLeft', code: 'ArrowLeft' }],
    'forward':    [{ key: 'ArrowRight', code: 'ArrowRight' }],
    'mute':       [{ key: 'm', code: 'KeyM' }],
    'fullscreen': [{ key: 'f', code: 'KeyF' }]
  };
  let cachedVideo = null;

  function sLog(msg) {
    try { window.Sollor.log('video', msg); } catch (e) {}
  }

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



  // ===== Диагностика слоёв плеера (для отладки VK) =====
  let lastDiagAt = 0;
  function diagLayers(force) {
    const now = Date.now();
    if (!force && now - lastDiagAt < 1500) return;
    lastDiagAt = now;
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      const vids = deepQuery('video');
      if (!vids.length) { sLog('diag: нет видео'); return; }
      const v = vids[0];
      const vr = v.getBoundingClientRect();
      const roots = collectShadowRoots();
      const parts = [];
      const scan = function (root, tag) {
        let list = [];
        try {
          list = root.querySelectorAll('[class],[data-testid],button,[role="button"]');
        } catch (e) { return; }
        for (let i = 0; i < list.length && parts.length < 30; i++) {
          const el = list[i];
          if (el === v) continue;
          if (v.contains(el)) continue;
          if (el.contains(v)) continue;          // предки видео не интересны
          const r = el.getBoundingClientRect();
          if (r.width < 20 || r.height < 20) continue;
          const overlaps = !(r.left > vr.right || r.right < vr.left || r.top > vr.bottom || r.bottom < vr.top);
          if (!overlaps) continue;
          let pos = '', z = '', vis = '';
          try {
            const cs = getComputedStyle(el);
            pos = cs.position; z = cs.zIndex; vis = cs.visibility + '/' + cs.opacity;
          } catch (e) {}
          parts.push(tag + ' ' + el.tagName + '.' + String(el.className || '').slice(0, 28) +
            ' t=' + (el.getAttribute('data-testid') || '') +
            ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + pos + ' z=' + z + ' ' + vis);
        }
      };
      scan(document, 'doc');
      for (let i = 0; i < roots.length; i++) scan(roots[i], 'sr' + i);
      sLog('diag: fs=' + (fsEl ? (fsEl.tagName + '.' + String(fsEl.className || '').slice(0, 24)) : 'none') +
        ' roots=' + roots.length + ' video=' + Math.round(vr.width) + 'x' + Math.round(vr.height) +
        ' layers:' + parts.join(' | '));
    } catch (e) { sLog('diag error: ' + e); }
  }


  let lastDiag3 = 0;


  // Полный дамп кнопок/иконок play во всех слоях (включая скрытые)

  // ОТЛАДКА: обводим DOM-элементы play, чтобы отличить их от кадра видео
  function installPlayOutlines() {
    try {
      if (document.getElementById('sollor-play-outline')) return;
      const st = document.createElement('style');
      st.id = 'sollor-play-outline';
      st.textContent =
        'button.btn-m--play{outline:4px solid #00FF00 !important}' +
        '[data-testid="play-icon"]{outline:2px solid #FF0000 !important}' +
        '.icon-background-mobile{outline:2px solid #00FFFF !important}' +
        '.playButton,.playButtonBackground{outline:2px solid #FF00FF !important}';
      (document.head || document.documentElement).appendChild(st);
      const roots = collectShadowRoots();
      for (let i = 0; i < roots.length; i++) {
        if (!roots[i].querySelector('#sollor-play-outline')) {
          roots[i].appendChild(st.cloneNode(true));
        }
      }
    } catch (e) {}
  }

  function dumpPlayButtons() {
    try {
      const out = [];
      const re = /(play|circle|icon|overlay|button)/i;
      function scan(node, tag) {
        let all = [];
        try { all = node.querySelectorAll('*'); } catch (e) { return; }
        for (let i = 0; i < all.length && out.length < 60; i++) {
          const el = all[i];
          const cls = String(el.className || '');
          const tid = el.getAttribute('data-testid') || '';
          if (!re.test(cls) && !re.test(tid)) continue;
          const r = el.getBoundingClientRect();
          let cs = null;
          try { cs = getComputedStyle(el); } catch (e) {}
          out.push(tag + ' ' + el.tagName + '.' + cls.slice(0, 30) + ' t=' + tid +
                   ' ' + Math.round(r.width) + 'x' + Math.round(r.height) +
                   ' @' + Math.round(r.left) + ',' + Math.round(r.top) +
                   ' d=' + (cs ? cs.display : '?') + ' o=' + (cs ? cs.opacity : '?'));
        }
      }
      const roots = collectShadowRoots();
      sLog('playdump roots=' + roots.length);
      for (let i = 0; i < roots.length; i++) scan(roots[i], 'sr' + i);
      scan(document, 'doc');
      sLog('playdump: ' + out.join(' | '));
    } catch (e) { sLog('playdump error: ' + e); }
  }

  function diagLayers3() {
    const now = Date.now();
    if (now - lastDiag3 < 1200) return;
    lastDiag3 = now;
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      const out = [];
      const re = /(play|control|overlay|panel|subtitle|cue|btn)/i;

      function scan(node, tag) {
        let all = [];
        try { all = node.querySelectorAll('*'); } catch (e) { return; }
        for (let i = 0; i < all.length && out.length < 40; i++) {
          const el = all[i];
          const cls = String(el.className || '');
          const tid = el.getAttribute('data-testid') || '';
          if (!re.test(cls) && !re.test(tid)) continue;
          const r = el.getBoundingClientRect();
          if (r.width < 6 || r.height < 6) continue;
          if (r.bottom < 0 || r.top > innerHeight) continue;
          let pos = '', z = '';
          try { const cs = getComputedStyle(el); pos = cs.position; z = cs.zIndex; } catch (e) {}
          out.push(tag + ' ' + el.tagName + '.' + cls.slice(0, 30) + ' t=' + tid +
            ' ' + Math.round(r.width) + 'x' + Math.round(r.height) +
            ' @' + Math.round(r.left) + ',' + Math.round(r.top) +
            ' ' + pos + ' z=' + z);
        }
      }

      // сначала теневые деревья — там живут контролы плеера
      const roots = collectShadowRoots();
      for (let i = 0; i < roots.length; i++) scan(roots[i], 'sr' + i);
      scan(fsEl || document.body, 'doc');

      sLog('diag3: fs=' + (fsEl ? fsEl.tagName : 'none') + ' roots=' + roots.length + ' | ' + out.join(' | '));
    } catch (e) { sLog('diag3 error: ' + e); }
  }

  // ===== Скрытие родного интерфейса плеера в фулскрине =====
  let hiddenUiStyle = null;
  const shadowUiStyles = [];
  let hideUiTimer = null;

  const VK_UI_SELECTOR =
    '[data-testid="unstarted-thumb"],.unstarted-thumb,' +
    '[data-testid="player_controls"],[class*="PlayerOverlayContainer"],' +
    '[data-testid="player-overlay-container"],.wrapper-bottom,.overlay-container,' +
    '.playButton,.playButtonBackground,[data-testid="play-btn"],[data-testid="btn-next"],' +
    '[data-testid="autoplay-next-toggle"],.top-gradient-mobile,' +
    '[data-testid="subtitles-container"],.subtitles-caption,.subtitles-container,' +
    '.overlay-mobile,.wrapper-top-right,.btn-m--prev,[data-testid="btn-prev"],' +
    '[data-testid="prev-btn"],[class*="prevButton"],[class*="ButtonBackground"],' +
    '[class*="adOverlay"],[class*="AdOverlay"],[class*="video_ads"],[class*="VideoAds"],' +
    '[data-testid*="ad-"],.video-ads,.ad-overlay';

  const VK_UI_CSS = VK_UI_SELECTOR + '{display:none !important;visibility:hidden !important;pointer-events:none !important}';


  // Фулскрин: настоящий или «поддельный» (CSS, видео на весь экран).
  // Возвращает { on, video }.
  function computeFullscreen() {
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (fsEl) {
        let best = null, bestArea = 0;
        const vids = fsEl.querySelectorAll ? fsEl.querySelectorAll('video') : [];
        for (let i = 0; i < vids.length; i++) {
          const r = vids[i].getBoundingClientRect();
          const a = r.width * r.height;
          if (a > bestArea) { bestArea = a; best = vids[i]; }
        }
        if (!best && fsEl.tagName === 'VIDEO') best = fsEl;
        return { on: true, video: best, fake: false };
      }
      // без Fullscreen API фулскрина нет (см. TODO в манифесте)
      return { on: false, video: null, fake: false };
    } catch (e) { return { on: false, video: null, fake: false }; }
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


  // Наблюдаем за появлением элементов во время рекламы
  let adWatchInstalled = false;

  // Логируем, кто инициирует рекламу/переходы
  function installClickSpy() {
    try {
      if (window.__sollorClickSpy) return;
      window.__sollorClickSpy = true;
      document.addEventListener('click', function (e) {
        try {
          let el = e.target, chain = [];
          for (let i = 0; el && i < 6; i++, el = (el.parentElement || (el.parentNode && el.parentNode.host))) {
            if (!el.tagName) break;
            chain.push(el.tagName + '.' + String(el.className || '').slice(0, 28) +
                       ' t=' + (el.getAttribute && el.getAttribute('data-testid') || ''));
          }
          sLog('click chain: ' + chain.join(' < '));
        } catch (err) {}
      }, true);
    } catch (e) {}
  }

  function installAdWatcher() {
    if (adWatchInstalled) return;
    adWatchInstalled = true;
    const re = /(play|ad|promo|thumb|overlay|button)/i;
    function describe(el) {
      try {
        const cls = String(el.className || '').slice(0, 40);
        const tid = el.getAttribute('data-testid') || '';
        if (!re.test(cls) && !re.test(tid)) return null;
        const r = el.getBoundingClientRect();
        let d = '?';
        try { d = getComputedStyle(el).display; } catch (e) {}
        return el.tagName + '.' + cls + ' t=' + tid +
               ' ' + Math.round(r.width) + 'x' + Math.round(r.height) +
               ' @' + Math.round(r.left) + ',' + Math.round(r.top) + ' d=' + d;
      } catch (e) { return null; }
    }
    function onMutations(muts) {
      for (let i = 0; i < muts.length; i++) {
        const added = muts[i].addedNodes || [];
        for (let j = 0; j < added.length; j++) {
          const n = added[j];
          if (!n || n.nodeType !== 1) continue;
          const self = describe(n);
          if (self) sLog('adwatch: + ' + self);
          let kids = [];
          try { kids = n.querySelectorAll('*'); } catch (e) {}
          for (let k = 0; k < kids.length && k < 8; k++) {
            const d = describe(kids[k]);
            if (d) sLog('adwatch: + ' + d);
          }
          if (n.tagName === 'IFRAME') {
            sLog('adwatch: iframe added src=' + (n.src || ''));
          }
          if (n.tagName === 'VIDEO') {
            sLog('adwatch: video added src=' + (n.currentSrc || n.src || ''));
          }
        }
      }
    }
    try {
      new MutationObserver(onMutations).observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}
    window.__adWatchRoots = new Set();
    function observeRoots() {
      try {
        const roots = collectShadowRoots();
        for (let i = 0; i < roots.length; i++) {
          const r = roots[i];
          if (window.__adWatchRoots.has(r)) continue;
          window.__adWatchRoots.add(r);
          try { new MutationObserver(onMutations).observe(r, { childList: true, subtree: true }); } catch (e) {}
          try { sLog('adwatch: observe root #' + i); } catch (e) {}
        }
      } catch (e) {}
    }
    observeRoots();
    setInterval(observeRoots, 1500);
  }


  // Единая проба: кто рисует поверх видео
  function probeOverlay() {
    try {
      const vids = Array.from(document.querySelectorAll('video'));
      const v0 = vids.map(function (v) { return { v: v, r: v.getBoundingClientRect() }; })
        .sort(function (a, b) { return b.r.width * b.r.height - a.r.width * a.r.height; })[0];
      const r = v0 ? v0.r : { left: 0, top: 0, width: innerWidth, height: innerHeight };
      const pts = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + r.width * 0.65, r.top + r.height * 0.6],
        [r.left + r.width * 0.35, r.top + r.height * 0.4]
      ];
      let stack = '';
      for (let i = 0; i < pts.length; i++) {
        let els = [];
        try { els = document.elementsFromPoint(pts[i][0], pts[i][1]); } catch (e) {}
        const names = els.slice(0, 5).map(function (el) {
          return el.tagName + '.' + String(el.className || '').slice(0, 22) +
                 ' t=' + (el.getAttribute('data-testid') || '');
        });
        stack += ' @' + Math.round(pts[i][0]) + ',' + Math.round(pts[i][1]) + ': ' + names.join(' > ') + ' ||';
      }
      let vinfo = vids.map(function (v) {
        const b = v.getBoundingClientRect();
        let cs = null;
        try { cs = getComputedStyle(v); } catch (e) {}
        return '[' + Math.round(b.width) + 'x' + Math.round(b.height) +
               ' @' + Math.round(b.left) + ',' + Math.round(b.top) +
               ' paused=' + v.paused + ' poster=' + (v.poster ? 'yes' : 'no') +
               ' vis=' + (cs ? cs.visibility + '/' + cs.opacity : '?') + ']';
      }).join(' ');
      sLog('probe: videos=' + vids.length + ' ' + vinfo);
      sLog('probe stack:' + stack);
      // дерево плеера: что реально лежит поверх видео
      try {
        const roots = collectShadowRoots();
        let tree = [];
        for (let i = 0; i < roots.length; i++) {
          const wrap = roots[i].querySelector('.player-wrapper, .video-container, .overlay-mobile')
                    || roots[i].querySelector('video');
          if (!wrap) continue;
          const all = wrap.querySelectorAll('*');
          for (let k = 0; k < all.length && tree.length < 25; k++) {
            const el = all[k];
            const b = el.getBoundingClientRect();
            let d = '?';
            try { d = getComputedStyle(el).display + '/' + getComputedStyle(el).opacity; } catch (e) {}
            tree.push(el.tagName + '.' + String(el.className || '').slice(0, 26) +
                      ' t=' + (el.getAttribute('data-testid') || '') +
                      ' ' + Math.round(b.width) + 'x' + Math.round(b.height) +
                      ' @' + Math.round(b.left) + ',' + Math.round(b.top) + ' ' + d);
          }
          break;
        }
        sLog('probe tree: ' + tree.join(' | '));
      } catch (e) {}
    } catch (e) { sLog('probe error: ' + e); }
  }


  // Постоянно скрываем дублирующий слой play (подложку) — и в документе, и в теневых корнях
  function ensurePlayDupHidden() {
    try {
      const css = '.playButton,.playButtonBackground,[class*="playButtonBackground"]{display:none !important}';
      if (!document.getElementById('sollor-dup-hide')) {
        const st = document.createElement('style');
        st.id = 'sollor-dup-hide';
        st.textContent = css;
        (document.head || document.documentElement).appendChild(st);
      }
      const roots = collectShadowRoots();
      for (let i = 0; i < roots.length; i++) {
        if (roots[i].querySelector('#sollor-dup-hide')) continue;
        const st = document.createElement('style');
        st.id = 'sollor-dup-hide';
        st.textContent = css;
        roots[i].appendChild(st);
      }
    } catch (e) {}
  }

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
            hideGenericOverlays();
            diagLayers(false);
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
    diagLayers(true);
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

  function findVideo() {
    // Тот же элемент, чьё состояние мы отправляем нативу — чтобы команды
    // и данные относились к одному и тому же видео.
    const shared = window.__sollorStateVideo;
    if (shared && shared.isConnected && shared.tagName === 'VIDEO' && (shared.videoWidth > 0 || shared.paused === false)) {
      return shared;
    }
    // Общий элемент «пустой» (videoWidth 0) — ищем элемент с готовым кадром
    try {
      const ready = Array.prototype.slice.call(document.querySelectorAll('video'))
        .filter(function (el) {
          return el.isConnected && el.videoWidth > 0 && el.getBoundingClientRect().width > 0;
        })
        .sort(function (a, b) {
          const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
          return rb.width * rb.height - ra.width * ra.height;
        });
      if (ready.length) { cachedVideo = ready[0]; return ready[0]; }
    } catch (e) {}

    if (cachedVideo && cachedVideo.isConnected && cachedVideo.tagName === 'VIDEO') return cachedVideo;
    let list = [];
    try { list = deepQuery('video'); } catch (e) {}
    if (!list.length) return null;

    // 1) видимые: рекламные <video> часто скрыты или нулевого размера
    const onlyVideos = list.filter(function (v) { return v && v.tagName === 'VIDEO'; });
    const visible = onlyVideos.filter(v => videoArea(v) > 0);
    const pool = visible.length ? visible : onlyVideos;
    if (!pool.length) return null;

    // 2) приоритет: играющее → с валидной duration → с максимальной площадью
    const chosen =
      pool.find(v => !v.paused && v.readyState >= 2) ||
      pool.find(v => isFinite(v.duration) && v.duration > 0) ||
      pool.slice().sort((a, b) => videoArea(b) - videoArea(a))[0];
    cachedVideo = chosen || null;
    return cachedVideo;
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
                            sendKey(VIDEO_KEYS['play-pause'][0], video);
                          });
                        } catch (e3) {
                          sendKey(VIDEO_KEYS['play-pause'][0], video);
                        }
                      }, 300);
                    } else {
                      sendKey(VIDEO_KEYS['play-pause'][0], video);
                    }
                  });
                }
              } catch (e) {
                sendKey(VIDEO_KEYS['play-pause'][0], video);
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
          video.currentTime = Math.max(0, Math.min(video.duration || 1e9, video.currentTime + d));
          return { ok: true, via: 'video', time: video.currentTime };
        }
        case 'seek_to': {
          video.currentTime = Math.max(0, Number(value) || 0);
          return { ok: true, via: 'video', time: video.currentTime };
        }
        case 'mute': {
          video.muted = !video.muted;
          return { ok: true, via: 'video', muted: video.muted };
        }
        case 'cover': {
          const on = video.style.objectFit !== 'cover';
          video.style.setProperty('object-fit', on ? 'cover' : 'contain', 'important');
          return { ok: true, via: 'video', cover: on };
        }
        case 'tap_center': {
          try {
            const v = document.querySelector('video');
            const r = v ? v.getBoundingClientRect() : null;
            const x = r ? r.left + r.width / 2 : innerWidth / 2;
            const y = r ? r.top + r.height / 2 : innerHeight / 2;
            const el = document.elementFromPoint(x, y) || document.body;
            ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(function (t) {
              try {
                const ev = t.indexOf('pointer') === 0
                  ? new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y })
                  : new MouseEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y });
                el.dispatchEvent(ev);
              } catch (e) {}
            });
            return { ok: true, on: el.tagName };
          } catch (e) { return { ok: false }; }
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
        case 'swipe_move': {
          try {
            if (window.__sollorGestures && window.__sollorGestures.swipe_move) {
              return window.__sollorGestures.swipe_move(value);
            }
          } catch (e) {}
          return { ok: false };
        }
        case 'swipe_end': {
          try {
            if (window.__sollorGestures && window.__sollorGestures.swipe_end) {
              return window.__sollorGestures.swipe_end(value);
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
        case 'fake_fullscreen': {
          try {
            const on = value === true || value === 1;
            let v = __sollorOwnerVideo;
            if (!v) {
              const all = deepQuery('video');
              let best = 0;
              for (let i = 0; i < all.length; i++) {
                const r = all[i].getBoundingClientRect();
                const a = r.width * r.height;
                if (a > best) { best = a; v = all[i]; }
              }
            }
            if (v) {
              let box = v.parentElement;
              for (let k = 0; k < 3 && box && box.parentElement; k++) {
                const r = box.getBoundingClientRect();
                if (r.width >= window.innerWidth * 0.6) break;
                box = box.parentElement;
              }
              box = box || v;
              if (on) {
                v.__sollorFakeFs = box.getAttribute('style') || '';
                box.style.position = 'fixed';
                box.style.left = '0';
                box.style.top = '0';
                box.style.width = '100%';
                box.style.height = '100%';
                box.style.zIndex = '2147483000';
                box.style.background = '#000';
              } else if (v.__sollorFakeFs !== undefined) {
                box.setAttribute('style', v.__sollorFakeFs);
                v.__sollorFakeFs = undefined;
              }
            }
            sLog('fake_fullscreen=' + on);
          } catch (e) {}
          return { ok: true };
        }

        case 'probe': {
          probeOverlay();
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
          window.__sollorFinalSeek = { target: target, tries: 0 };
          var applyFinalSeek = function () {
            try { video.currentTime = target; } catch (e) {}
            sLog('final seek ' + target.toFixed(2) + ' seeking=' + video.seeking +
                 ' ready=' + video.readyState + ' paused=' + video.paused);
            if (!video.__sollorFinalBound) {
              video.__sollorFinalBound = true;
              video.addEventListener('seeked', function () {
                var fs = window.__sollorFinalSeek;
                if (!fs) return;
                if (Math.abs(video.currentTime - fs.target) > 0.3 && fs.tries < 3) {
                  fs.tries++;
                  setTimeout(applyFinalSeek, 120);
                } else {
                  window.__sollorFinalSeek = null;
                }
              });
            }
            setTimeout(function () {
              var fs = window.__sollorFinalSeek;
              if (fs && Math.abs(video.currentTime - fs.target) > 0.3 && !video.seeking && fs.tries < 3) {
                fs.tries++;
                sLog('final seek retry ' + fs.tries);
                applyFinalSeek();
              }
            }, 450);
          };
          applyFinalSeek();
          return { ok: true, via: 'video', time: video.currentTime };
        }
        case 'seek_to': {
          const t = Number(value) || 0;
          const d = isFinite(video.duration) ? video.duration : t;
          video.currentTime = Math.min(Math.max(0, t), Math.max(0, d - 0.2));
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
    inertia: false, seenMotion: false, lastTargetAt: 0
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

  function scrubBind(video) {
    if (video.__sollorCntlrBound) return;
    video.__sollorCntlrBound = true;
    video.addEventListener('ratechange', function () {
      if (!scrubCtl.active || scrubCtl.mode !== 'rate') return;
      if (video.__sollorRateSet) { video.__sollorRateSet = false; return; }
      const want = scrubCtl.rateReq || 1;
      if (Math.abs(video.playbackRate - want) > 0.05) {
        try { video.__sollorRateSet = true; video.playbackRate = want; } catch (e) {}
      }
    });
    video.addEventListener('seeking', function () {
      if (scrubCtl.inFlight && !scrubCtl.seekingAt) {
        scrubCtl.seekingAt = performance.now();
        scrubCtl.seekStarted = true;
      }
    });
    video.addEventListener('seeked', function () {
      if (scrubCtl.inFlight) scrubCtl.seekedAt = performance.now();
      scrubConfirm('seeked');
    });
    if (typeof video.requestVideoFrameCallback === 'function') {
      const onVfc = function () {
        if (scrubCtl.active && scrubCtl.mode === 'rate') {
          scrubCtl.rateFrames++;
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

  function scrubTick() {
    if (!scrubCtl.active) { scrubCtl.tick = 0; return; }
    const idle = performance.now() - (scrubCtl.lastTargetAt || 0);
    if (scrubCtl.lastTargetAt && idle > 1500) {
      sLog('scrub auto-finish (no targets 1.5s) mode=' + scrubCtl.mode);
      scrubFinish();
      return;
    }
    const video = scrubVideo();
    if (!video) { scrubCtl.tick = setTimeout(scrubTick, 25); return; }
    const dur = isFinite(video.duration) ? video.duration : 0;
    if (!dur) { scrubCtl.tick = setTimeout(scrubTick, 25); return; }
    const now = performance.now();
    if (scrubCtl.mode === 'rate') {
      if (!scrubCtl.rateSetup) {
        scrubCtl.rateSetup = true;
        scrubCtl.origMuted = !!video.muted;
        scrubCtl.origPaused = !!video.paused;
        try { video.muted = true; } catch (e) {}
      }
      const curT = isFinite(video.currentTime) ? video.currentTime : 0;
      const lag = scrubCtl.target - curT;
      // Рабочий вариант: скорость = скорость цели (без добора).
      // Медленный драг → rate < 1 (slow-mo); инерция — по затуханию v.
      // Как в рабочем тесте: минимум 1× — VK сбрасывает/ломается на rate<1.
      // (0.1 на старте жеста ломал ускорение — в рабочем варианте его не было.)
      let want = Math.max(1, Math.min(40, Math.abs(scrubCtl.v)));
      if (lag < -0.5) want = 1; // перескочили — не разгоняем
      // «Почти-стоп» только после того, как движение реально началось.
      const moving = Math.abs(scrubCtl.v) >= 0.05;
      if (scrubCtl.holdState == null) scrubCtl.holdState = false;
      if (scrubCtl.seenMotion && !moving && Math.abs(lag) < 1.0) {
        scrubCtl.holdState = true;
      } else if (moving || Math.abs(lag) > 1.2) {
        scrubCtl.holdState = false;
      }
      if (scrubCtl.holdState) {
        // Палец стоит — держим кадр паузой (без autoplay-разрешения;
        // на странице, где видео уже запускали кликом, play() проходит).
        want = 1;
        if (!video.paused) { try { video.pause(); } catch (e) {} }
      } else if (video.paused && !scrubCtl.ending) {
        try { video.play(); } catch (e) {}
      }
      if (Math.abs(want - video.playbackRate) >= 0.05) {
        try { video.__sollorRateSet = true; video.playbackRate = want; } catch (e) {}
        if (Math.abs(scrubCtl.rateReq - want) >= 0.05) {
          scrubCtl.rateReq = want;
          scrubCtl.rateActual = video.playbackRate;
          sLog('scrub rate req=' + want.toFixed(1) + ' actual=' + video.playbackRate.toFixed(1) +
               ' v=' + Math.round(scrubCtl.v) + ' lag=' + Math.round(lag));
        }
      }
      if (scrubCtl.ending && now - scrubCtl.endingAt > 300) { scrubFinish(); return; }
      scrubCtl.tick = setTimeout(scrubTick, 40);
      return;
    }
    // Никакого таймаута: ждём подтверждения кадра сколько нужно.
    if (scrubCtl.inFlight) { scrubCtl.tick = setTimeout(scrubTick, 25); return; }
    if (scrubCtl.ending) {
      const settleIdle = now - scrubCtl.endingAt;
      if ((settleIdle > 1600 && !scrubCtl.inFlight) ||
          (settleIdle > 3500)) { scrubFinish(); return; }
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
        if (typeof video.fastSeek === 'function') video.fastSeek(t);
        else video.currentTime = t;
      } catch (e) { scrubCtl.inFlight = false; }
    }
    scrubCtl.tick = setTimeout(scrubTick, 25);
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

  function scrubBegin() {
    const video = scrubVideo();
    measureMinRate(video);
    scrubCtl.active = true;
    scrubCtl.ending = false;
    scrubCtl.mode = '';
    scrubCtl.rateSetup = false;
    scrubCtl.rateReq = 0;
    scrubCtl.rateActual = 0;
    scrubCtl.holdState = null;
    scrubCtl.rateFrames = 0;
    scrubCtl.sends = 0;
    scrubCtl.frames = 0;
    scrubCtl.inFlight = false;
    scrubCtl.latency = 160;
    scrubCtl.prevAt = 0;
    scrubCtl.v = 0;
    scrubCtl.startedAt = performance.now();
    scrubCtl.pPrev = video ? video.currentTime : 0;
    scrubCtl.target = scrubCtl.pPrev;
    scrubCtl.prevTarget = scrubCtl.pPrev;
    scrubCtl.startTarget = scrubCtl.pPrev;
    scrubCtl.lastSendAt = 0;
    scrubCtl.fastSeek = video ? (typeof video.fastSeek === 'function') : false;
    if (video) scrubBind(video);
    if (scrubCtl.tick) clearTimeout(scrubCtl.tick);
    scrubCtl.tick = setTimeout(scrubTick, 25);
    sLog('scrub begin fastSeek=' + scrubCtl.fastSeek + ' start=' + scrubCtl.pPrev.toFixed(1));
    return { ok: true, fastSeek: scrubCtl.fastSeek };
  }

  function scrubTarget(frac, inertia) {
    const video = scrubVideo();
    if (!video) return { ok: false };
    const dur = isFinite(video.duration) ? video.duration : 0;
    if (!dur) return { ok: false };
    const now = performance.now();
    const t = Math.max(0, Math.min(dur, Number(frac) * dur));
    if (scrubCtl.prevAt) {
      const dt = (now - scrubCtl.prevAt) / 1000;
      if (dt > 0 && dt < 1) {
        const inst = Math.abs(t - scrubCtl.prevTarget) / dt;
        scrubCtl.v = scrubCtl.v * 0.7 + inst * 0.3;
      }
    }
    // Направление режима определяем по ДВИЖЕНИЮ ЦЕЛИ, а не по сравнению
    // target с currentTime: позиция скраббера могла отставать/опережать
    // видео, и вперёд-драг ошибочно попадал в seek-режим.
    const prevT = (scrubCtl.prevTarget != null && isFinite(scrubCtl.prevTarget)) ? scrubCtl.prevTarget : t;
    if (t > prevT + 0.01) {
      if (scrubCtl.mode !== 'rate') { scrubCtl.mode = 'rate'; scrubCtl.inFlight = false; }
    } else if (t < prevT - 0.01) {
      if (scrubCtl.mode !== 'seek') scrubCtl.mode = 'seek';
    }
    if (scrubCtl.prevTarget && Math.abs(t - scrubCtl.prevTarget) > 0.2) scrubCtl.seenMotion = true;
    scrubCtl.target = t;
    scrubCtl.lastTargetAt = now;
    scrubCtl.prevTarget = t;
    scrubCtl.prevAt = now;
    scrubCtl.inertia = !!inertia;
    if (!scrubCtl.active) scrubBegin();
    // rate применяем сразу по приходу цели, а не ждём 40мс-тик
    if (scrubCtl.mode === 'rate') {
      try {
        if (scrubCtl.tick) { clearTimeout(scrubCtl.tick); scrubCtl.tick = 0; }
        scrubTick();
      } catch (e) {}
    }
    return { ok: true };
  }

  function scrubEnd() {
    if (scrubCtl.mode === 'rate') {
      // Вперёд: скорость больше не нужна — сразу останавливаемся и
      // восстанавливаем состояние; финальный seek применит натив.
      scrubCtl.ending = true;
      scrubCtl.endingAt = performance.now();
      scrubRestore();
      scrubFinish();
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
    if (!video) return;
    try { video.playbackRate = 1; } catch (e) {}
    try { video.muted = scrubCtl.origMuted; } catch (e) {}
    if (scrubCtl.origPaused) { try { video.pause(); } catch (e) {} }
  }

  function scrubFinish() {
    scrubRestore();
    if (scrubCtl.tick) { clearTimeout(scrubCtl.tick); scrubCtl.tick = 0; }
    const deltaSec = scrubCtl.target - scrubCtl.startTarget;
    sLog('scrub end: frames=' + scrubCtl.frames + ' sends=' + scrubCtl.sends +
         ' latency=' + Math.round(scrubCtl.latency) + ' v=' + Math.round(scrubCtl.v) +
         ' delta=' + deltaSec.toFixed(1) + 's mode=' + (scrubCtl.mode || 'seek') +
         ' rate=' + scrubCtl.rateActual.toFixed(1) + ' rateFrames=' + scrubCtl.rateFrames +
         ' settle=' + Math.round(performance.now() - scrubCtl.endingAt) + 'ms');
    scrubCtl.active = false;
    scrubCtl.ending = false;
    scrubCtl.inFlight = false;
  }

  // Публичный вход: вызывается из content.js (расширения)
  window.__sollorExecuteVideoCommand = function (action, value) {
    if (action === 'fullscreen_state') {
      const fs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement);
      if (fs) {
        document.dispatchEvent(new CustomEvent('sollor-fullscreen', { detail: { fullscreen: true, wide: fsWide(), resync: true } }));
      }
      sLog('fullscreen_state probe -> ' + fs);
      return { ok: true, fullscreen: fs };
    }
    if (action === 'scrub_begin') return scrubBegin();
    if (action === 'scrub_end') return scrubEnd();
    if (action === 'scrub_target' || action === 'scrub_target_i') {
      return scrubTarget(value, action === 'scrub_target_i');
    }
    sLog('нажато: ' + action + (value != null ? ' (' + value + ')' : ''));
    const video = findVideo();
    sLog('видео: ' + (video ? ('найдено, ' + (video.videoWidth || '?') + 'x' + (video.videoHeight || '?') +
      ', ' + (video.paused ? 'пауза' : 'играет')) : 'не найдено') + (video && video.getRootNode() !== document ? ', в shadow DOM' : ''));

    let res = tryLevel1(action, value, video);
    if (!res.ok) {
      const keys = VIDEO_KEYS[action];
      if (keys) {
        const sent = sendKey(keys[0], video);
        res = { ok: sent > 0, via: 'key', note: 'отправлено клавишёров: ' + sent };
      }
    }
    if (!res.ok) res = tryLevel3(action, value);

    const level = res.ok
      ? (res.via === 'key' ? VIDEO_LEVELS.L2 : (res.via === 'video' || res.via === 'player_button' ? VIDEO_LEVELS.L1 : (VIDEO_LEVELS.L3)))
      : 'не сработало';
    sLog('результат: ' + (res.ok ? 'OK' : 'FAIL') + ' | ' + level +
      (res.reason ? ' | ' + res.reason : '') + (res.via ? ' | via=' + res.via : ''));
    return res;
  };


  // ---- Диагностика раскладки: почему скраббер не виден ----
  function rectOf(el) {
    try {
      const r = el.getBoundingClientRect();
      return Math.round(r.width) + 'x' + Math.round(r.height) + '@' + Math.round(r.left) + ',' + Math.round(r.top);
    } catch (e) { return '?'; }
  }

  function describe(el) {
    if (!el) return 'null';
    const id = el.id ? '#' + el.id : '';
    const cls = el.className && typeof el.className === 'string'
      ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
    return el.tagName.toLowerCase() + id + cls + ' ' + rectOf(el);
  }

  function logLayout(container) {
    try {
      const videos = document.querySelectorAll('video');
      window.Sollor.log('layout', 'видео на странице: ' + videos.length);
      for (let i = 0; i < Math.min(videos.length, 5); i++) {
        const v = videos[i];
        window.Sollor.log('layout', '  #' + i + ' ' + rectOf(v) +
          ' dur=' + (isFinite(v.duration) ? Math.round(v.duration) : '?') +
          ' paused=' + v.paused);
      }
      window.Sollor.log('layout', 'iframe: ' + document.querySelectorAll('iframe').length);
      const ifr = document.querySelector('iframe');
      if (ifr && ifr.src) window.Sollor.log('layout', '  iframe src=' + ifr.src.slice(0, 90));
      window.Sollor.log('layout', 'контейнер: ' + describe(container));
      const scr = container && container.querySelector('.sollor-scrub');
      window.Sollor.log('layout', 'скраббер: ' + describe(scr));
      if (scr) {
        const cs = getComputedStyle(scr);
        window.Sollor.log('layout', '  display=' + cs.display + ' vis=' + cs.visibility +
          ' z=' + cs.zIndex + ' opacity=' + cs.opacity);
        const parent = scr.parentElement;
        if (parent) {
          const pcs = getComputedStyle(parent);
          window.Sollor.log('layout', '  родитель overflow=' + pcs.overflow +
            ' pos=' + pcs.position + ' ' + rectOf(parent));
        }
      }
    } catch (e) {
      window.Sollor.log('layout', 'ошибка диагностики: ' + e);
    }
  }

  // ============================================================
  // ЯДРО СКРАББЕРА
  // ============================================================
  function initScrubber(adapter, container) {
    if (!adapter || !container) return null;
    if (container.querySelector('.sollor-scrub')) return null;

    if (container.tagName === 'VIDEO' || container.tagName === 'IFRAME') {
      container = container.parentElement;
    }
    if (!container) return null;

    if (getComputedStyle(container).position === 'static') {
      container.style.position = 'relative';
    }
    
    container.classList.add('sollor-host-container');

    // Запоминаем адаптер для кнопок приложения.
    setActive(adapter, container, container.querySelector('video'));

    try {
      container.insertAdjacentHTML('beforeend', `
        <div class="sollor-scrub" aria-label="Vertical seek">
          <div class="sollor-scrub__center">
            <div class="sollor-scrub__tape"></div>
            <div class="sollor-scrub__marker"></div>
          </div>
          <div class="sollor-scrub__tooltip">0:00</div>
        </div>
      `);
    } catch(e) {
      return null;
    }

    const root = container.querySelector('.sollor-scrub');
    const center = root.querySelector('.sollor-scrub__center');
    const tape = root.querySelector('.sollor-scrub__tape');
    const marker = root.querySelector('.sollor-scrub__marker');
    const tip = root.querySelector('.sollor-scrub__tooltip');

    // --- Оверлей: отдельный слой-сосед, НЕ внутри дерева плеера ---
    const overlay = document.createElement('div');
    overlay.className = 'sollor-overlay';
    overlay.style.position = 'absolute';
    overlay.style.pointerEvents = 'none';
    overlay.style.zIndex = '2147483646';
    overlay.style.transition = 'opacity 0.18s ease';

    function anchorVideo() {
      if (container && container.tagName === 'VIDEO') return container;
      return (container && container.querySelector && container.querySelector('video')) || null;
    }

    // Контейнер плеера: ближайший предок видео, сопоставимый с ним по размеру
    function pickHost(video) {
      if (!video) return container;
      const vr = video.getBoundingClientRect();
      let el = video.parentElement;
      let depth = 0;
      while (el && el !== document.body && depth < 6) {
        const r = el.getBoundingClientRect();
        const widthOk = r.width >= vr.width * 0.95 && r.width <= vr.width * 2.5 + 80;
        const heightOk = r.height <= Math.max(vr.height * 1.35, vr.height + 60);
        if (widthOk && heightOk) return el;
        el = el.parentElement; depth++;
      }
      return video.parentElement || container;
    }

    // Видимость контролов плеера: по классам его контейнера
    function controlsVisible() {
      try {
        const box = pickHost(anchorVideo());
        if (!box) return true;
        let cls = String(box.className || '');
        if (box.parentElement) cls += ' ' + String(box.parentElement.className || '');
        if (/user-inactive|hide-controls|controls-hidden|controlsHidden|noCursor/i.test(cls)) return false;
        return true;
      } catch (e) { return true; }
    }

    let lastVisible = null;
    function applyOverlayVisibility() {
      const vis = controlsVisible();
      if (vis === lastVisible) return;
      lastVisible = vis;
      overlay.style.opacity = vis ? '1' : '0';
      overlay.style.visibility = vis ? 'visible' : 'hidden';
    }

    let observedBox = null;
    function watchPlayerBox() {
      const box = pickHost(anchorVideo());
      if (!box || box === observedBox) return;
      observedBox = box;
      try {
        const mo = new MutationObserver(function () { applyOverlayVisibility(); });
        mo.observe(box, { attributes: true, attributeFilter: ['class', 'style'] });
        if (box.parentElement) {
          mo.observe(box.parentElement, { attributes: true, attributeFilter: ['class', 'style'] });
        }
      } catch (e) {}
    }

    function ensureOverlay(video) {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
      let target;
      if (fsEl) {
        target = (fsEl.tagName === 'VIDEO') ? (fsEl.parentElement || fsEl) : fsEl;
      } else {
        const box = pickHost(video);
        target = (box && box.parentElement) ? box.parentElement : (box || document.body);
      }
      if (!target) return null;
      if (overlay.parentNode !== target) {
        try { target.appendChild(overlay); } catch (e) {}
      }
      try {
        if (getComputedStyle(target).position === 'static') target.style.position = 'relative';
      } catch (e) {}
      if (root.parentNode !== overlay) { try { overlay.appendChild(root); } catch (e) {} }
      if (overlay.parentNode && tcStrip.parentNode !== overlay) {
        try { overlay.appendChild(tcStrip); } catch (e) {}
      }
      root.style.position = 'absolute';
      root.style.pointerEvents = 'none';
      tcStrip.style.position = 'absolute';
      tcStrip.style.pointerEvents = 'none';
      return target;
    }

    function updateScrubberPosition() {
      try {
        if (state.destroyed) return;
        const video = anchorVideo();
        if (!video) return;

        const target = ensureOverlay(video);
        if (!target) return;
        watchPlayerBox();
        applyOverlayVisibility();

        const vr = video.getBoundingClientRect();
        if (vr.width < 80 || vr.height < 60) { overlay.style.display = 'none'; return; }
        overlay.style.display = '';

        const tr = target.getBoundingClientRect();
        overlay.style.left = Math.round(vr.left - tr.left) + 'px';
        overlay.style.top = Math.round(vr.top - tr.top) + 'px';
        overlay.style.width = Math.round(vr.width) + 'px';
        overlay.style.height = Math.round(vr.height) + 'px';

        const h = Math.max(120, Math.round(vr.height * 0.7));
        root.style.width = '32px';
        root.style.height = h + 'px';
        root.style.top = Math.round((vr.height - h) / 2) + 'px';
        if (state.side === 'left') {
          root.style.left = '8px'; root.style.right = 'auto';
        } else {
          root.style.right = '8px'; root.style.left = 'auto';
        }

        // Лента таймкодов: только в фулскрине, с противоположной стороны
        const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
        if (!ENABLE_TIMECODES || !isFs) { tcStrip.style.display = 'none'; return; }
        tcStrip.style.display = '';
        const horizontal = window.innerWidth <= window.innerHeight;
        tcStrip.classList.toggle('sollor-timecodes--horizontal', horizontal);

        if (horizontal) {
          const w = Math.round(Math.min(vr.width * 0.8, window.innerWidth * 0.7));
          tcStrip.style.width = w + 'px';
          tcStrip.style.height = '58px';
          tcStrip.style.top = Math.round(vr.height - 70) + 'px';
          tcStrip.style.left = Math.round((vr.width - w) / 2) + 'px';
          tcStrip.style.right = 'auto';
        } else {
          tcStrip.style.width = '58px';
          tcStrip.style.height = h + 'px';
          tcStrip.style.top = Math.round((vr.height - h) / 2) + 'px';
          if (state.side === 'left') {
            tcStrip.style.left = '50px'; tcStrip.style.right = 'auto';
          } else {
            tcStrip.style.right = '50px'; tcStrip.style.left = 'auto';
          }
        }
        tcMarkActive((state.offset || 0) / PX_PER_SECOND);
      } catch (e) {}
    }

    // ============================================================
    // ЛЕНТА ТАЙМКОДОВ (ОТКЛЮЧЕНА: ENABLE_TIMECODES = false)
    // ============================================================
    const ENABLE_TIMECODES = false;
    //   • только в фулскрине
    //   • вертикально в ландскейпе, горизонтально в портрете
    //   • всегда с противоположной стороны от скраббера
    //   • шаг адаптивный, подписи не показываем
    //   • превью грузятся лениво, по одному, с кэшем
    // ============================================================
    const tcStrip = document.createElement('div');
    tcStrip.className = 'sollor-timecodes';
    if (!ENABLE_TIMECODES) tcStrip.style.display = 'none';

    let tcItems = [];
    let tcStep = 0;
    let tcCache = Object.create(null);
    let tcQueue = [];
    let tcBusy = false;
    let tcVisibleItems = new Set();

    function vpWidth() { return window.innerWidth || 360; }

    function tcStepFor(dur) {
      const target = 28;                       // сколько кружков хотим видеть
      const raw = Math.max(5, Math.round(dur / target));
      const nice = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300];
      for (let i = 0; i < nice.length; i++) if (raw <= nice[i]) return nice[i];
      return Math.round(raw / 60) * 60;
    }

    function tcSeekTo(t) {
      try {
        adapter.seek(t);
        state.expectedSeekTime = t;
        state.offset = t * PX_PER_SECOND;
        state.lastSyncOffset = state.offset;
        state.lastSyncAt = performance.now();
        setTapeOffset(state.offset);
        renderVisibleTicks(true);
      } catch (e) {}
    }

    function tcMarkActive(pos) {
      if (!tcItems.length || !tcStep) return;
      const idx = Math.max(0, Math.min(tcItems.length - 1, Math.floor(pos / tcStep)));
      for (let i = 0; i < tcItems.length; i++) {
        tcItems[i].classList.toggle('sollor-tc--active', i === idx);
      }
    }

    function rebuildTimecodes() {
      if (!ENABLE_TIMECODES) return;
      const dur = state.duration;
      if (!dur || !isFinite(dur) || dur < 5) { tcStrip.innerHTML = ''; tcItems = []; tcStep = 0; return; }
      const step = tcStepFor(dur);
      if (step === tcStep && tcItems.length) return;

      tcStep = step;
      tcStrip.innerHTML = '';
      tcItems = [];
      tcVisibleItems = new Set();
      tcQueue = [];

      for (let t = 0; t < dur - 1; t += step) {
        const time = Math.round(t);
        const item = document.createElement('div');
        item.className = 'sollor-tc-item';
        item.dataset.time = String(time);
        const dot = document.createElement('span');
        dot.className = 'sollor-tc-dot';
        item.appendChild(dot);

        item.addEventListener('click', function () {
          tcSeekTo(time);
        });
        tcStrip.appendChild(item);
        tcItems.push(item);
      }

      if (window.IntersectionObserver) {
        const io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) {
              tcVisibleItems.add(en.target);
              tcRequestThumb(en.target);
            } else {
              tcVisibleItems.delete(en.target);
            }
          });
        }, { root: tcStrip, threshold: 0.1 });
        tcItems.forEach(function (it) { io.observe(it); });
      } else {
        tcItems.slice(0, 12).forEach(tcRequestThumb);
      }
    }

    function tcRequestThumb(item) {
      const t = Number(item.dataset.time);
      if (tcCache[t]) { item.style.backgroundImage = 'url(' + tcCache[t] + ')'; return; }
      if (item.dataset.queued === '1') return;
      item.dataset.queued = '1';
      tcQueue.push(item);
      tcPump();
    }

    function tcPump() {
      if (tcBusy) return;
      const item = tcQueue.shift();
      if (!item) return;
      tcBusy = true;
      const t = Number(item.dataset.time);
      tcGrabFrame(t, function (url) {
        if (url) {
          tcCache[t] = url;
          item.style.backgroundImage = 'url(' + url + ')';
          item.classList.remove('sollor-tc--empty');
          const dot = item.querySelector('.sollor-tc-dot');
          if (dot) dot.style.display = 'none';
        } else {
          item.classList.add('sollor-tc--empty');
        }
        tcBusy = false;
        setTimeout(tcPump, 60);
      });
    }

    // Кадр из видео. Пробуем отдельный <video> с тем же src.
    function tcGrabFrame(time, done) {
      let finished = false;
      const finish = function (url) {
        if (finished) return;
        finished = true;
        try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
        done(url || null);
      };
      let src = '';
      try {
        const vid = anchorVideo();
        src = (vid && (vid.currentSrc || vid.src)) || '';
      } catch (e) {}
      if (!src || src.indexOf('blob:') === 0) { done(null); return; }

      const v = document.createElement('video');
      v.muted = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';
      v.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;left:-9999px';
      v.src = src;

      const timer = setTimeout(function () { finish(null); }, 4000);

      v.addEventListener('loadeddata', function () {
        try { v.currentTime = Math.min(time, Math.max(0, (v.duration || time) - 0.1)); } catch (e) { finish(null); }
      });
      v.addEventListener('seeked', function () {
        const grab = function () {
        try {
          const c = document.createElement('canvas');
          c.width = 96; c.height = 54;
          const ctx = c.getContext('2d');
          ctx.drawImage(v, 0, 0, c.width, c.height);
          clearTimeout(timer);
          finish(c.toDataURL('image/jpeg', 0.7));
        } catch (e) {
          clearTimeout(timer);
          finish(null);            // canvas «испорчен» CORS — превью не будет
        }
        };
        // Ждём именно отрисованный кадр, иначе canvas даёт чёрный прямоугольник
        if (v.requestVideoFrameCallback) {
          v.requestVideoFrameCallback(function () { grab(); });
        } else {
          if (v.readyState >= 2) setTimeout(grab, 60);
          else v.addEventListener('loadeddata', function () { setTimeout(grab, 60); }, { once: true });
        }
      });
      v.addEventListener('error', function () { clearTimeout(timer); finish(null); });
    }

    const state = {
      dragging: false, activePointerId: null, activeTouchId: null,
      startY: 0, startOffset: 0, offset: 0,
      shouldPlayAfterDrag: false, duration: 0, maxTime: 0, previewTime: 0,
      idleTimeout: null, inertiaAnimId: null, isInertiaRunning: false,
      historyTimes: [], historyOffsets: [], tickPool: [],
      lastRenderOffset: -Infinity, destroyed: false, side: 'right',
      isPlaying: false, playbackRate: 1, playbackRafId: null,
      lastSyncAt: 0, lastSyncOffset: 0, isBuffering: false, bufferSafetyId: null,
      expectedSeekTime: null 
    };

    state.side = localStorage.getItem('sollor-scrubber-side') || 'right';
    root.classList.toggle('sollor-scrub--left', state.side === 'left');

    const getTotalPixels = () => state.maxTime * PX_PER_SECOND;
    const setTapeOffset = (v) => { tape.style.transform = `translate3d(0, ${-v}px, 0)`; };
    const timeFromOffset = (px) => (state.duration && isFinite(state.duration)) ? clamp(px / PX_PER_SECOND, 0, state.maxTime) : 0;

    const applySeek = (t) => {
      try {
        const target = clamp(t, 0, state.maxTime);
        adapter.seek(target);
        state.expectedSeekTime = target;
        state.offset = target * PX_PER_SECOND;
        state.lastSyncOffset = state.offset;
        state.lastSyncAt = performance.now();
        setTapeOffset(state.offset);
        renderVisibleTicks(true);
      } catch (e) {}
    };

    const renderVisibleTicks = (force) => {
      if (state.destroyed) return;
      const isReady = state.duration > 0 && isFinite(state.duration);

      if (!isReady) {
        marker.style.background = '#FFFFFF';
        if (state.tickPool.length === 0) {
          const tick = document.createElement('span');
          tick.className = 'sollor-scrub__tick';
          tick.style.top = '50%';
          tick.style.display = 'block';
          tick.style.opacity = '0.3';
          tape.appendChild(tick);
          state.tickPool.push(tick);
        }
        return;
      }

      marker.style.background = '#FFFFFF';

      const H = center.clientHeight;
      if (H === 0) return;
      const offset = state.offset;
      if (!force && Math.abs(offset - state.lastRenderOffset) < PX_PER_SECOND) return;
      state.lastRenderOffset = offset;

      const half = H / 2;
      const startSec = Math.max(0, Math.floor((offset - half - TICK_BUFFER_PX) / PX_PER_SECOND));
      const endSec = Math.min(Math.floor(state.duration), Math.ceil((offset + half + TICK_BUFFER_PX) / PX_PER_SECOND));
      const count = Math.max(0, endSec - startSec + 1);

      while (state.tickPool.length < count) {
        const tick = document.createElement('span');
        tick.className = 'sollor-scrub__tick';
        tape.appendChild(tick);
        state.tickPool.push(tick);
      }
      for (let i = 0; i < count; i++) {
        const sec = startSec + i;
        const tick = state.tickPool[i];
        tick.style.top = `${sec * PX_PER_SECOND}px`;
        tick.style.display = 'block';
        tick.style.opacity = '0.75';
        tick.classList.toggle('sollor-scrub__tick--dim', sec % 5 !== 0);
      }
      for (let i = count; i < state.tickPool.length; i++) state.tickPool[i].style.display = 'none';
    };

    let durationSeq = 0;
    const updateDuration = async () => {
      const seq = ++durationSeq;
      let d = 0;
      try { d = await Promise.resolve(adapter.getDuration()); } catch (e) {}
      if (seq !== durationSeq || state.destroyed) return;
      d = d || 0;
      if (d === state.duration) return;
      state.duration = d;
      state.maxTime = Math.max(0, d - END_GAP);
      state.lastRenderOffset = -Infinity;
      renderVisibleTicks(true);
      rebuildTimecodes();
    };

    let syncSeq = 0;
    const performSync = async () => {
      if (state.destroyed || state.dragging || state.isInertiaRunning) return;

      const seq = ++syncSeq;
      const syncAt = performance.now();
      let pos = 0;
      try { pos = await Promise.resolve(adapter.getPosition()); } catch (e) {}
      if (seq !== syncSeq || state.destroyed) return;

      if (state.expectedSeekTime !== null && !state.isPlaying) {
        if (Math.abs(pos - state.expectedSeekTime) > 0.5) {
          pos = state.expectedSeekTime;
        } else {
          state.expectedSeekTime = null;
        }
      } else {
        state.expectedSeekTime = null;
      }

      state.offset = clamp(pos, 0, state.maxTime) * PX_PER_SECOND;
      state.lastSyncOffset = state.offset;
      state.lastSyncAt = syncAt;
      setTapeOffset(state.offset);
      renderVisibleTicks(false);
      tcMarkActive(state.offset / PX_PER_SECOND);
    };

    const updatePlaybackRate = async () => {
      try { state.playbackRate = (await Promise.resolve(adapter.getPlaybackRate())) || 1; }
      catch (e) { state.playbackRate = 1; }
    };

    const startPlaybackSync = () => {
      if (state.playbackRafId !== null) return;
      performSync();
      const tick = () => {
        if (state.destroyed) { state.playbackRafId = null; return; }
        if (state.dragging || state.isInertiaRunning) { state.playbackRafId = requestAnimationFrame(tick); return; }
        if (!state.isPlaying) { state.playbackRafId = null; return; }
        const now = performance.now();
        const sinceSync = now - state.lastSyncAt;
        
        if (sinceSync > SYNC_STALE_MS) {
           performSync();
        } else if (!state.isBuffering) {
          const local = state.lastSyncOffset + (sinceSync / 1000) * state.playbackRate * PX_PER_SECOND;
          state.offset = clamp(local, 0, getTotalPixels());
          setTapeOffset(state.offset);
          renderVisibleTicks(false);
        }
        state.playbackRafId = requestAnimationFrame(tick);
      };
      state.playbackRafId = requestAnimationFrame(tick);
    };

    const stopPlaybackSync = () => {
      if (state.playbackRafId !== null) { cancelAnimationFrame(state.playbackRafId); state.playbackRafId = null; }
    };

    const resumePlayback = () => {
      if (!state.shouldPlayAfterDrag) return;
      if (state.offset < state.maxTime * PX_PER_SECOND - 1) { try { adapter.play(); } catch (e) {} }
    };

    const recordHistory = (offset) => {
      state.historyTimes.push(performance.now());
      state.historyOffsets.push(offset);
      if (state.historyTimes.length > HISTORY_SAMPLES) { state.historyTimes.shift(); state.historyOffsets.shift(); }
    };

    const calculateVelocity = () => {
      const n = state.historyTimes.length;
      if (n < 3) return 0;
      const t0 = state.historyTimes[0];
      let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
      for (let i = 0; i < n; i++) {
        const x = state.historyTimes[i] - t0;
        const y = state.historyOffsets[i];
        sumX += x; sumY += y; sumXY += x * y; sumX2 += x * x;
      }
      const denom = n * sumX2 - sumX * sumX;
      if (denom === 0) return 0;
      return clamp(((n * sumXY - sumX * sumY) / denom) * 1000, -INERTIA_MAX_SPEED, INERTIA_MAX_SPEED);
    };

    const startInertia = (velocity) => {
      if (Math.abs(velocity) < INERTIA_MIN_VELOCITY) return;
      if (state.inertiaAnimId) cancelAnimationFrame(state.inertiaAnimId);
      state.isInertiaRunning = true;
      let curOffset = state.offset, curVel = velocity, lastTime = performance.now();
      const animate = () => {
        if (state.destroyed) return;
        const now = performance.now();
        const delta = Math.min((now - lastTime) / 1000, MAX_INERTIA_DELTA);
        lastTime = now;
        curVel *= Math.pow(INERTIA_FRICTION, delta * 60);
        if (Math.abs(curVel) < INERTIA_STOP_VELOCITY) {
          state.isInertiaRunning = false; state.inertiaAnimId = null;
          state.offset = curOffset; applySeek(timeFromOffset(curOffset));
          setTapeOffset(state.offset); renderVisibleTicks(true); resumePlayback();
          setTimeout(() => { if (!state.dragging && !state.isInertiaRunning) tip.style.display = 'none'; }, TOOLTIP_HIDE_DELAY);
          return;
        }
        curOffset = clamp(curOffset + curVel * delta, 0, getTotalPixels());
        state.offset = curOffset; const currentTime = timeFromOffset(curOffset);
        state.previewTime = currentTime; setTapeOffset(curOffset); renderVisibleTicks(false);
        tip.style.display = 'block'; tip.textContent = formatTime(currentTime);
        state.inertiaAnimId = requestAnimationFrame(animate);
      };
      state.inertiaAnimId = requestAnimationFrame(animate);
    };

    const handleStart = (clientY) => {
      if (state.destroyed || state.dragging) return;
      const wasInertia = state.isInertiaRunning;
      if (state.isInertiaRunning) {
        if (state.inertiaAnimId) cancelAnimationFrame(state.inertiaAnimId);
        state.inertiaAnimId = null; state.isInertiaRunning = false;
      }
      if (!wasInertia) {
        state.shouldPlayAfterDrag = state.isPlaying;
        if (state.isPlaying) { try { adapter.pause(); } catch (e) {} }
      }
      state.dragging = true;
      try { tcStrip.style.opacity = '0'; tcStrip.style.pointerEvents = 'none'; } catch (e) {}
      state.historyTimes = []; state.historyOffsets = [];
      state.startY = clientY; state.startOffset = state.offset;
      state.previewTime = timeFromOffset(state.offset);
      if (state.idleTimeout) { clearTimeout(state.idleTimeout); state.idleTimeout = null; }
      renderVisibleTicks(true);
    };

    const handleMove = (clientY) => {
      if (state.destroyed || !state.dragging) return;
      const deltaY = state.startY - clientY;
      state.offset = clamp(state.startOffset + deltaY, 0, getTotalPixels());
      const current = timeFromOffset(state.offset);
      state.previewTime = current; recordHistory(state.offset);
      setTapeOffset(state.offset); renderVisibleTicks(false);
      tip.style.display = 'block'; tip.textContent = state.duration ? formatTime(current) : 'Загрузка...';
      if (state.idleTimeout) clearTimeout(state.idleTimeout);
      state.idleTimeout = setTimeout(() => {
        state.idleTimeout = null;
        if (state.dragging && !state.isInertiaRunning) applySeek(state.previewTime);
      }, SEEK_IDLE_MS);
    };

    const handleEnd = () => {
      if (state.destroyed || !state.dragging) return;
      state.dragging = false;
      setTimeout(function () {
        try { tcStrip.style.opacity = ''; tcStrip.style.pointerEvents = ''; } catch (e) {}
      }, 200);
      if (state.idleTimeout) { clearTimeout(state.idleTimeout); state.idleTimeout = null; }
      const velocity = calculateVelocity();
      if (Math.abs(velocity) >= INERTIA_MIN_VELOCITY) startInertia(velocity);
      else {
        applySeek(state.previewTime); renderVisibleTicks(true); resumePlayback();
        setTimeout(() => { if (!state.dragging && !state.isInertiaRunning) tip.style.display = 'none'; }, TOOLTIP_HIDE_DELAY);
      }
    };

    const onPointerDown = (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.stopPropagation(); 
      state.activePointerId = e.pointerId; state.activeTouchId = null;
      handleStart(e.clientY);
      try { if (center.setPointerCapture) center.setPointerCapture(e.pointerId); } catch (err) {}
      if (e.cancelable) e.preventDefault();
    };
    const onPointerMove = (e) => {
      if (!state.dragging || e.pointerId !== state.activePointerId) return;
      e.stopPropagation(); handleMove(e.clientY);
      if (e.cancelable) e.preventDefault();
    };
    const onPointerUp = (e) => {
      if (!state.dragging || e.pointerId !== state.activePointerId) return;
      e.stopPropagation(); handleEnd();
      try { if (center.hasPointerCapture && center.hasPointerCapture(e.pointerId)) center.releasePointerCapture(e.pointerId); } catch (err) {}
      state.activePointerId = null;
      if (e.cancelable) e.preventDefault();
    };

    center.addEventListener('pointerdown', onPointerDown, { passive: false });
    document.addEventListener('pointermove', onPointerMove, { passive: false });
    document.addEventListener('pointerup', onPointerUp, { passive: false });
    document.addEventListener('pointercancel', onPointerUp, { passive: false });

    const onTouchStart = (e) => {
      if (e.touches.length !== 1) return;
      e.stopPropagation(); 
      state.activeTouchId = e.touches[0].identifier; state.activePointerId = null;
      handleStart(e.touches[0].clientY);
      if (e.cancelable) e.preventDefault();
    };
    const onTouchMove = (e) => {
      if (!state.dragging || state.activeTouchId === null) return;
      e.stopPropagation();
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === state.activeTouchId) {
          handleMove(e.touches[i].clientY);
          if (e.cancelable) e.preventDefault();
          break;
        }
      }
    };
    const onTouchEnd = (e) => {
      if (!state.dragging || state.activeTouchId === null) return;
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === state.activeTouchId) {
          handleEnd(); state.activeTouchId = null;
          if (e.cancelable) e.preventDefault();
          break;
        }
      }
    };

    center.addEventListener('touchstart', onTouchStart, { passive: false });
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('touchend', onTouchEnd, { passive: false });
    document.addEventListener('touchcancel', onTouchEnd, { passive: false });

    const onReady = () => { updatePlaybackRate(); updateDuration(); performSync(); };
    const onDuration = () => { updateDuration(); performSync(); };
    const onPlaylistItem = () => {
      state.lastRenderOffset = -Infinity; state.offset = 0;
      state.isPlaying = false; state.isBuffering = false;
      if (state.bufferSafetyId) { clearTimeout(state.bufferSafetyId); state.bufferSafetyId = null; }
      setTapeOffset(0); updateDuration(); performSync();
    };
    const onTime = () => {
      if (!state.duration || !isFinite(state.duration)) updateDuration();
      if (performance.now() - state.lastSyncAt >= SYNC_INTERVAL_MS) performSync();
    };
    const onSeeked = () => {
      state.isBuffering = false;
      if (state.bufferSafetyId) { clearTimeout(state.bufferSafetyId); state.bufferSafetyId = null; }
      performSync();
    };
    const onPlay = () => { 
      state.isPlaying = true; state.isBuffering = false; 
      state.expectedSeekTime = null; 
      updateDuration(); startPlaybackSync(); 
    };
    const onPause = () => {
      state.isPlaying = false; stopPlaybackSync(); performSync();
      if (!state.dragging && !state.isInertiaRunning) state.shouldPlayAfterDrag = false;
    };
    const onBuffer = () => {
      state.isBuffering = true;
      if (state.bufferSafetyId) clearTimeout(state.bufferSafetyId);
      state.bufferSafetyId = setTimeout(() => {
        state.bufferSafetyId = null;
        if (state.isBuffering) { state.isBuffering = false; performSync(); }
      }, BUFFER_SAFETY_MS);
    };
    const onBufferChange = () => {
      state.isBuffering = false;
      if (state.bufferSafetyId) { clearTimeout(state.bufferSafetyId); state.bufferSafetyId = null; }
      updateDuration(); performSync();
    };
    const onRateChange = () => { updatePlaybackRate().then(performSync); };

    adapter.on('ready', onReady); adapter.on('duration', onDuration);
    adapter.on('playlistitem', onPlaylistItem); adapter.on('time', onTime);
    adapter.on('seeked', onSeeked); adapter.on('play', onPlay);
    adapter.on('pause', onPause); adapter.on('buffer', onBuffer);
    adapter.on('bufferchange', onBufferChange); adapter.on('ratechange', onRateChange);

    let checkInterval = setInterval(() => {
      if (state.destroyed) { clearInterval(checkInterval); checkInterval = null; return; }
      if (!state.duration || !isFinite(state.duration)) updateDuration();
      else { clearInterval(checkInterval); checkInterval = null; }
    }, 500);

    updateScrubberPosition();
    let rafPending = false;
    const schedulePos = function () {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(function () { rafPending = false; updateScrubberPosition(); });
    };
    ['scroll', 'resize', 'orientationchange'].forEach(function (ev) {
      window.addEventListener(ev, schedulePos, { passive: true });
    });
    document.addEventListener('scroll', schedulePos, { passive: true, capture: true });
    document.addEventListener('fullscreenchange', function () {
      // Выход из фулскрина: не доверяем старому хосту
      if (!document.fullscreenElement && !document.webkitFullscreenElement) host = null;
      schedulePos();
    });
    document.addEventListener('webkitfullscreenchange', function () {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) host = null;
      schedulePos();
    });
    const posTimer = setInterval(updateScrubberPosition, 1000);

    window.__sollorToggleScrubberSide = function() {
      state.side = (state.side === 'right') ? 'left' : 'right';
      localStorage.setItem('sollor-scrubber-side', state.side);
      root.classList.toggle('sollor-scrub--left', state.side === 'left');
      updateScrubberPosition();
      return state.side;
    };
    window.__sollorGetScrubberSide = () => state.side;

    const destroy = () => {
      if (state.destroyed) return;
      state.destroyed = true;
      if (state.idleTimeout) clearTimeout(state.idleTimeout);
      if (state.bufferSafetyId) clearTimeout(state.bufferSafetyId);
      if (state.inertiaAnimId) cancelAnimationFrame(state.inertiaAnimId);
      if (state.playbackRafId !== null) cancelAnimationFrame(state.playbackRafId);
      if (checkInterval) { clearInterval(checkInterval); checkInterval = null; }
      if (typeof posTimer !== 'undefined' && posTimer) clearInterval(posTimer);
      
      center.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('pointercancel', onPointerUp);
      center.removeEventListener('touchstart', onTouchStart);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('touchend', onTouchEnd);
      document.removeEventListener('touchcancel', onTouchEnd);

      try { adapter.off('ready', onReady); } catch (e) {}
      try { adapter.off('duration', onDuration); } catch (e) {}
      try { adapter.off('playlistitem', onPlaylistItem); } catch (e) {}
      try { adapter.off('time', onTime); } catch (e) {}
      try { adapter.off('seeked', onSeeked); } catch (e) {}
      try { adapter.off('play', onPlay); } catch (e) {}
      try { adapter.off('pause', onPause); } catch (e) {}
      try { adapter.off('buffer', onBuffer); } catch (e) {}
      try { adapter.off('bufferchange', onBufferChange); } catch (e) {}
      try { adapter.off('ratechange', onRateChange); } catch (e) {}

      try { delete window.__sollorToggleScrubberSide; } catch (e) {}
      try { delete window.__sollorGetScrubberSide; } catch (e) {}

      container.classList.remove('sollor-host-container');
      if (root.parentNode) root.parentNode.removeChild(root);
    };

    updatePlaybackRate(); updateDuration(); performSync();
    return destroy;
  }

  // ============================================================
  // АДАПТЕРЫ
  // ============================================================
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
      seek(t) { media.currentTime = t; }, play() { plyr.play(); }, pause() { plyr.pause(); },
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
      seek(t) { try { video.currentTime = t; } catch (e) {} },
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

    if (!ENABLE_JS_SCRUBBER) {
      // Нативный скраббер: DOM не строим, только регистрируем адаптер
      setActive(picked.adapter, picked.target, picked.target && picked.target.querySelector
        ? picked.target.querySelector('video') : null);
      diag({ playerType: picked.type, playerFound: true, attached: true });
      try { window.Sollor.log('player', 'плеер определён (без DOM): ' + picked.type); } catch (e) {}
      window.__sollorAttachedOnce = true;
      currentDestroy = function () {};
      return true;
    }

    const destroy = initScrubber(picked.adapter, picked.target);
    if (destroy) {
      currentDestroy = destroy;
      diag({ playerType: picked.type, playerFound: true, attached: true });
      try {
        window.Sollor.log('player', 'плеер определён: ' + picked.type);
        logLayout(picked.target);
      } catch (e) {}
      window.__sollorAttachedOnce = true;
      showToast('[Sollor] attached: ' + picked.type);
      return true;
    }
    return false;
  }

  // Выход из фулскрина любым способом: возвращаем родной интерфейс
  function fsWide() {
    try {
      const v = findVideo();
      if (v && v.videoWidth && v.videoHeight) return v.videoWidth > v.videoHeight;
    } catch (e) {}
    return true;
  }

  function onFsChange() {
    try {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      if (!fsEl) {
        setPlayerUiHidden(false);
        try {
          const roots = collectShadowRoots();
          for (let i = 0; i < roots.length; i++) {
            const el = roots[i].querySelector('#sollor-shadow-hide');
            if (el) el.remove();
          }
          const docEl = document.getElementById('sollor-always-hidden');
          if (docEl) docEl.remove();
        } catch (e) {}
        restoreGenericOverlays();
        const restoredCount = hardHidden.length;
        restoreHardHidden();
        try {
          const vids = deepQuery('video');
          const v = vids.length ? vids[0] : null;
          if (v) {
            const r = v.getBoundingClientRect();
            sLog('fs exit: video ' + Math.round(r.width) + 'x' + Math.round(r.height) +
                 ' readyState=' + v.readyState + ' paused=' + v.paused +
                 ' display=' + getComputedStyle(v).display +
                 ' parentDisplay=' + (v.parentElement ? getComputedStyle(v.parentElement).display : '?') +
                 ' restored=' + restoredCount);
          }
        } catch (e) {}
        sLog('FS_EVENT false');
        document.dispatchEvent(new CustomEvent('sollor-fullscreen', { detail: { fullscreen: false } }));
      } else {
        sLog('FS_EVENT true ' + (fsEl && fsEl.tagName));
        // Вход в фулскрин: раньше событие не отправлялось вовсе
        document.dispatchEvent(new CustomEvent('sollor-fullscreen', { detail: { fullscreen: true, wide: fsWide() } }));
      }
    } catch (e) {}
  }
  document.addEventListener('fullscreenchange', onFsChange, true);
  document.addEventListener('webkitfullscreenchange', onFsChange, true);
  document.addEventListener('mozfullscreenchange', onFsChange, true);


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
        scrubFinish();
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
    diag({ attempts: autoInitAttempts });
    if (tryAttach()) return;
    // backoff: 500мс → 1с → 2с → 4с, дальше 5с
    const delay = slowRetry
      ? 5000
      : Math.min(AUTO_INIT_INTERVAL_MS * Math.pow(2, Math.min(autoInitAttempts - 1, 4)), 5000);
    autoInitTimer = setTimeout(autoInit, delay);
  }

  // ===== Состояние для нативного скраббера =====
  let lastEmitLog = 0;
  let lastAttachLog = 0;
  function logAttach() {
    try {
      const now = Date.now();
      if (now - lastAttachLog < 2000) return;
      lastAttachLog = now;
      const vids = deepQuery('video');
      const v = vids.length ? vids[0] : null;
      sLog('attach tick: found=' + vids.length +
           ' stateFlag=' + (window.__sollorStateVideo ? 'set' : 'none') +
           (v ? ' dur=' + Number(v.duration || 0).toFixed(1) +
                ' paused=' + v.paused +
                ' rs=' + v.readyState : ''));
    } catch (e) {}
  }

  function emitState() {
    logAttach();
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
    if (!v) { try { v = findVideo(); } catch (e) {} }
    if (!v || v.tagName !== 'VIDEO' || !v.isConnected) return;
    try {
      window.__sollorStateVideo = v;
      const r = v.getBoundingClientRect();
      const detail = {
        videoId: (v.currentSrc || v.src || '') + '|' + (v.videoWidth || 0) + 'x' + (v.videoHeight || 0),
        duration: isFinite(v.duration) ? v.duration : 0,
        position: v.currentTime || 0,
        paused: !!v.paused,
        muted: !!v.muted,
        rate: v.playbackRate || 1,
        buffering: v.readyState < 3,
        seeking: !!v.seeking,
        readyState: v.readyState,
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
        })(),
        bufferedAhead: (function () {
          try {
            for (let i = 0; i < v.buffered.length; i++) {
              if (v.buffered.start(i) <= v.currentTime && v.currentTime <= v.buffered.end(i)) {
                return v.buffered.end(i) - v.currentTime;
              }
            }
          } catch (e) {}
          return 0;
        })(),
        avatar: (function () {
          try {
            const el = document.querySelector('[id^="community_avatar_"] img') ||
                       document.querySelector('img[elementtiming="HET_community_avatar"]');
            return el && el.src ? el.src : '';
          } catch (e) { return ''; }
        })(),
        rect: { x: r.left, y: r.top, w: r.width, h: r.height },
        vpWidth: window.innerWidth,
        vpHeight: window.innerHeight
      };
      document.dispatchEvent(new CustomEvent('sollor-state', { detail: detail }));
      /* diagnostics disabled */
      if (detail.paused) { try { diagLayers(false); diagLayers3(); } catch (e) {} }
    } catch (e) {}
  }

  function startStatePump() {
    setInterval(emitState, 400);
    ['play', 'pause', 'seeked', 'durationchange', 'volumechange', 'loadedmetadata']
      .forEach(function (ev) { document.addEventListener(ev, emitState, true); });
    emitState();
  }

  function bootstrap() {
    try { ensureAlwaysHiddenCss(); } catch (e) {}
    try { sLog('bootstrap: start, readyState=' + document.readyState); } catch (e) {}
    try {
      ensureAlwaysHiddenCss();
      const _roots = collectShadowRoots();
      for (let i = 0; i < _roots.length; i++) installShadowHide(_roots[i]);
      setInterval(function () {
        try {
          const rr = collectShadowRoots();
          for (let i = 0; i < rr.length; i++) installShadowHide(rr[i]);
        } catch (e) {}
      }, 2000);
      sLog('bootstrap: alwaysCss ok, shadowRoots=' + _roots.length);
    }
    catch (e) { try { sLog('bootstrap: alwaysCss fail ' + e); } catch (e2) {} }
    try { injectCSS(); sLog('bootstrap: css ok'); } catch (e) { try { sLog('bootstrap: css fail ' + e); } catch (e2) {} }
    if (DISABLED) { try { sLog('bootstrap: disabled'); } catch (e) {} return; }
    
    // Показываем тост сразу, чтобы он висел, даже если плеер не найден
    showToast('[Sollor] searching...');

    // Плеер мог появиться уже сейчас — не ждём таймера.
    // Повтор через 500мс остаётся для SPA/ленивых сайтов.
    try {
      autoInit();
    } catch (e) {
      diag({ lastError: String(e) });
    }

    setTimeout(function () {
      try { autoInit(); } catch (e) { diag({ lastError: String(e) }); }
    }, 500);

    try { startStatePump(); sLog('bootstrap: state pump started'); } catch (e) { try { sLog('bootstrap: pump fail ' + e); } catch (e2) {} }

    setInterval(() => {
      if (!ENABLE_JS_SCRUBBER) return;   // нативный скраббер: сторож не нужен
      if (!currentDestroy) return;
      const scrubber = document.querySelector('.sollor-scrub');
      let visible = false;
      try {
        if (scrubber) {
          const r = scrubber.getBoundingClientRect();
          visible = r.width > 4 && r.height > 4 && scrubber.offsetParent !== null;
        }
      } catch (e) {}
      if (!visible) {
        // элемент может существовать, но не отрисовываться (например внутри <video>)
        try { window.Sollor.log('layout', 'скраббер не отрисовывается — пересоздаю'); } catch (e) {}
        try { currentDestroy && currentDestroy(); } catch (e) {}
        currentDestroy = null;
        autoInitAttempts = 0;
        autoInit();
      }
    }, 1500);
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