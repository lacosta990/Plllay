(function () {
  'use strict';

  const ICONS = window.UI_KIT_ICONS || {};
  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function icon(name, cls) {
    const def = ICONS[name];
    if (!def) return '';
    return '<svg class="ui-ico' + (cls ? ' ' + cls : '') + '" viewBox="' + def.viewBox +
      '" aria-hidden="true"><use href="#ui-i-' + name + '"></use></svg>';
  }

  function sprite() {
    let out = '<svg class="ui-sprite" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">';
    Object.keys(ICONS).forEach(function (name) {
      const def = ICONS[name];
      out += '<symbol id="ui-i-' + name + '" viewBox="' + def.viewBox + '">' + def.paths + '</symbol>';
    });
    return out + '</svg>';
  }

  function cls() {
    return Array.prototype.slice.call(arguments).filter(Boolean).join(' ');
  }

  function btn(o) {
    o = o || {};
    const size = o.size || 48;
    const extra = [
      'ui-btn', 'ui-btn--' + size,
      o.semi ? 'ui-btn--semi' : '',
      o.black ? 'ui-btn--black' : '',
      o.white ? 'ui-btn--white' : '',
      o.pressed ? 'is-pressed' : '',
      o.active ? 'is-active' : '',
      o.disabled ? 'is-disabled' : '',
      o.loading ? 'ui-btn--loading' : '',
      o.className || ''
    ];
    return '<button type="button" class="' + cls.apply(null, extra) + '"' +
      (o.title ? ' title="' + esc(o.title) + '" aria-label="' + esc(o.title) + '"' : '') +
      (o.disabled ? ' disabled' : '') + '>' + (o.html || icon(o.icon)) + '</button>';
  }

  function favicon(label, size, className) {
    return '<span class="ui-favicon' + (size ? ' ui-favicon--' + size : '') +
      (className ? ' ' + className : '') + '">' + esc(label || '') + '</span>';
  }

  function progress(o) {
    o = o || {};
    const kind = o.kind || 'playpanel';
    const marks = (o.markers || []).map(function (m) {
      return '<span class="ui-progress-marker" style="left:' + (m * 100).toFixed(2) + '%"></span>';
    }).join('');
    return '<div class="ui-progress ui-progress--' + kind + '" style="--p:' +
      Number(o.progress == null ? 0.39 : o.progress).toFixed(4) +
      ';--b:' + Number(o.buffered == null ? 0.55 : o.buffered).toFixed(4) + '">' +
      '<span class="ui-progress-line"></span>' +
      '<span class="ui-progress-buffer"></span>' +
      '<span class="ui-progress-fill"></span>' +
      marks +
      (o.thumb === false ? '' : '<span class="ui-progress-thumb"></span>') +
      '</div>';
  }

  function verticalProgress(o) {
    o = o || {};
    return '<div class="ui-vprogress" style="--p:' +
      Number(o.progress == null ? 0.39 : o.progress).toFixed(4) +
      ';--b:' + Number(o.buffered == null ? 0.55 : o.buffered).toFixed(4) + '">' +
      '<span class="ui-vprogress-buffer"></span>' +
      '<span class="ui-vprogress-fill"></span>' +
      '</div>';
  }

  function videoArt(extra) {
    return '<div class="ui-video' + (extra ? ' ' + extra : '') + '">' +
      '<span class="ui-video-mark"></span>' +
      '</div>';
  }

  function photoClass(o) {
    return (o && o.videoImage ? ' has-photo' : '') +
      (o && o.videoFit === 'contain' ? ' is-contain' : '');
  }

  function photoStyle(o) {
    if (!o || !o.videoImage) return '';
    const parts = ["--ui-photo:url('" + esc(o.videoImage) + "')"];
    if (o.videoZoom) {
      parts.push('background-size:' + (o.videoZoom * 100) + '% auto');
      parts.push('background-position:' + (o.videoPanX == null ? 50 : o.videoPanX) + '% ' +
        (o.videoPanY == null ? 50 : o.videoPanY) + '%');
    }
    return ' style="' + parts.join(';') + '"';
  }

  function urlBar(o) {
    o = o || {};
    const heart = '<span class="ui-heartbtn' + (o.pressed ? ' is-pressed' : '') +
      '" title="Избранное">' + icon(o.favorite ? 'fav_filled' : 'fav') + '</span>';
    return '<div class="ui-urlbar">' +
      '<div class="ui-urlfield' + (o.focus ? ' is-focused' : '') + '">' +
      '<span>' + esc(o.url || 'm.vkvideo.ru/video-…') + '</span>' + heart +
      '</div></div>';
  }

  function navBar(o) {
    o = o || {};
    const sideIcon = o.side === 'left' ? 'left_side' : (o.side === 'swap' ? 'swap' : 'right_side');
    if (o.vertical) {
      let out = '<div class="ui-navbar is-vertical">';
      out += btn({ icon: sideIcon, size: 48, title: 'Сторона' });
      out += btn({ icon: 'back', size: 48, disabled: o.back === false, title: 'Назад' });
      if (o.add !== false) out += btn({ icon: 'add', size: 48, title: 'Новая вкладка' });
      out += btn({ icon: 'tab', size: 48, title: 'Вкладки' });
      out += '<span class="ui-navspacer"></span>';
      out += btn({ icon: 'dot', size: 48, title: 'Скрыть панели' });
      if (o.pin) {
        out += '<button type="button" class="ui-btn ui-pinbtn" title="Пин" aria-label="Пин">' +
          favicon(o.pinLabel || 'VK', null, 'ui-favicon--avatar') + '</button>';
      }
      return out + '</div>';
    }
    let right = '';
    right += btn({ icon: 'back', size: 48, disabled: o.back === false, title: 'Назад' });
    if (o.add !== false) right += btn({ icon: 'add', size: 48, title: 'Новая вкладка' });
    right += btn({ icon: 'tab', size: 48, title: 'Вкладки' });
    if (o.pin) {
      right += '<button type="button" class="ui-btn ui-pinbtn" title="Пин" aria-label="Пин">' +
        favicon(o.pinLabel || 'VK', null, 'ui-favicon--avatar') + '</button>';
    }
    return '<div class="ui-navbar">' +
      '<div class="ui-navgroup">' +
      btn({ icon: sideIcon, size: 48, title: 'Сторона' }) +
      btn({ icon: 'refresh', size: 48, title: 'Обновить' }) +
      btn({ icon: 'dot', size: 48, title: 'Скрыть панели' }) +
      '</div><span class="ui-navspacer"></span>' +
      '<div class="ui-navgroup">' + right + '</div>' +
      '</div>';
  }

  function controlBar(o) {
    o = o || {};
    const playing = !!o.playing;
    const muteIcon = o.muted ? 'voloff' : 'vol';
    const fsIcon = o.fullscreen ? 'fullscreen_exit' : 'fullscreen';
    const coverIcon = o.cover ? 'cover_on' : 'cover_off';
    const forwardIcon = 'forward';
    const replayIcon = 'replay';
    const playBtn = o.rateHold
      ? btn({ html: '<span class="ui-rate-x2">x2</span>', size: 48, title: 'Play / Pause' })
      : btn({ icon: playing ? 'pause' : 'play', size: 48, title: 'Play / Pause' });
    let zoom = '';
    if (o.zoom !== false) zoom = btn({ icon: 'zoom', size: 48, title: 'Zoom', active: o.zoomActive });
    // Landscape/fullscreen: MainFragment reorders the control bar to
    // play, forward, rewind, zoom, fill, fullscreen, mute (no spacer).
    if (o.vertical) {
      return '<div class="ui-controlbar is-vertical">' +
        playBtn +
        btn({ icon: forwardIcon, size: 48, title: 'Вперёд', pressed: o.rateHold }) +
        btn({ icon: replayIcon, size: 48, title: 'Назад' }) +
        zoom +
        btn({ icon: coverIcon, size: 48, title: 'Заполнить экран' }) +
        btn({ icon: fsIcon, size: 48, title: o.fullscreen ? 'Выйти из fullscreen' : 'Fullscreen' }) +
        btn({ icon: muteIcon, size: 48, title: 'Mute' }) +
        '</div>';
    }
    return '<div class="ui-controlbar">' +
      btn({ icon: coverIcon, size: 48, title: 'Заполнить экран' }) +
      btn({ icon: muteIcon, size: 48, title: 'Mute' }) +
      '<span class="ui-control-spacer"></span>' +
      btn({ icon: fsIcon, size: 48, title: o.fullscreen ? 'Выйти из fullscreen' : 'Fullscreen' }) +
      btn({ icon: forwardIcon, size: 48, title: 'Вперёд', pressed: o.rateHold }) +
      btn({ icon: replayIcon, size: 48, title: 'Назад' }) +
      zoom +
      playBtn +
      '</div>';
  }

  function fsBar(o) {
    o = o || {};
    const forwardIcon = 'forward';
    const replayIcon = 'replay';
    return '<div class="' + cls('ui-fsbar', o.side === 'left' ? 'is-left' : '', o.className || '') + '">' +
      (o.rateHold
        ? btn({ html: '<span class="ui-rate-x2">x2</span>', size: 48, title: 'Play / Pause' })
        : btn({ icon: o.playing ? 'pause' : 'play', size: 48, title: 'Play / Pause' })) +
      btn({ icon: forwardIcon, size: 48, title: 'Вперёд', pressed: o.rateHold }) +
      btn({ icon: replayIcon, size: 48, title: 'Назад' }) +
      btn({ icon: 'zoom', size: 48, title: 'Zoom', active: o.zoomActive }) +
      btn({ icon: o.cover === false ? 'cover_off' : 'cover_on', size: 48, title: 'Cover' }) +
      btn({ icon: 'fullscreen_exit', size: 48, title: 'Выйти из fullscreen' }) +
      '</div>';
  }

  function playPanel(o) {
    o = o || {};
    const playing = !!o.playing;
    const muted = !!o.muted;
    const rate = !!o.rateHold;
    const tcEnabled = o.timecodes !== false;
    const nextEnabled = o.next !== false;
    const tc = tcEnabled ? (o.tc || 'Вступление') : (o.placeholder || 'Timecodes');
    const nextLabel = o.nextLabel || 'Next';
    const markerList = o.markers || [];
    const pressed = o.pressed || {};
    const pbtn = function (key, html, extra) {
      return '<button type="button" class="' + cls('ui-pp-btn', pressed[key] ? 'is-pressed' : '', extra || '') +
        '">' + html + '</button>';
    };
    const text = function (s) { return '<span>' + esc(s) + '</span>'; };
    const playHTML = rate ? '<span class="ui-rate-x2">x2</span>' : icon(playing ? 'pause' : 'play');
    const panelClass = cls('ui-playpanel',
      playing ? 'is-playing' : 'is-paused',
      muted ? 'is-muted' : '',
      tcEnabled ? 'has-timecodes' : 'no-timecodes',
      rate ? 'is-rate-hold' : ''
    );
    return '<div class="' + panelClass + '">' +
      '<div class="ui-pp-row">' +
      '<div class="ui-pp-group is-left">' +
      pbtn('mute', icon(muted ? 'voloff_material' : 'vol_material')) +
      pbtn('ratio', text(o.ratio || '16:9')) +
      pbtn('rewind', text('−15')) +
      '</div>' +
      '<button type="button" class="' + cls('ui-pp-play', pressed.play ? 'is-pressed' : '') +
      '" title="Play / Pause" aria-label="Play / Pause">' + playHTML + '</button>' +
      '<div class="ui-pp-group is-right">' +
      pbtn('forward', text('+15')) +
      pbtn('quality', text(o.quality || 'HD')) +
      pbtn('fullscreen', icon('fullscreen'), 'ui-pp-full') +
      '</div></div>' +
      progress({ progress: o.progress, buffered: o.buffered, markers: markerList, kind: 'playpanel' }) +
      '<div class="ui-pp-times">' +
      '<span class="ui-pp-time-left">' + esc(o.elapsed || '0:00') + '</span>' +
      '<span class="' + cls('ui-pp-tc', tcEnabled ? '' : 'is-disabled') + '">' + esc(tc) + '</span>' +
      '<button type="button" class="' + cls('ui-pp-next', nextEnabled ? '' : 'is-disabled') +
      '">' + esc(nextLabel) + '</button>' +
      '<span class="ui-pp-time-right">' + esc(o.remaining || '−33:03') + '</span>' +
      '</div></div>';
  }

  function scrubber(o) {
    o = o || {};
    const side = o.side === 'left' ? ' left' : '';
    return '<div class="' + cls('ui-scrubber', o.side === 'left' ? 'is-left' : '', o.className || '') +
      '" style="--scrub-p:' + Number(o.progress == null ? 0.42 : o.progress).toFixed(4) + ';height:' +
      (o.height || 260) + 'px">' +
      '<span class="' + cls('ui-scrubber-ticks', o.faded ? 'is-faded' : '') + '"></span>' +
      '<span class="' + cls('ui-scrubber-marker', o.faded ? 'is-faded' : '') + '"></span>' +
      '<span class="' + cls('ui-scrubber-pill', o.interacting ? '' : 'is-hidden') + '">' +
      esc(o.label || '1:23') + '</span>' +
      '</div>';
  }

  function modeButton(o) {
    o = o || {};
    const jump = o.mode === 'jump';
    return btn({
      icon: jump ? 'down' : 'swipe',
      size: 32,
      semi: true,
      title: jump ? 'Режим скачка' : 'Инерция'
    });
  }

  function rateBadge() {
    return '<span class="ui-badge">x2</span>';
  }

  function tabsScreen(o) {
    o = o || {};
    const favorites = o.favorites || [
      { label: 'VK', cls: 'ui-favicon--avatar' },
      { label: 'YT' },
      { label: 'S' },
      { label: 'D' }
    ];
    const tabs = o.tabs || [
      { title: 'Видео', address: 'm.vkvideo.ru/video-…', active: true },
      { title: 'Статья', address: 'example.org/article', active: false }
    ];
    const favHtml = favorites.length && o.showFav !== false
      ? '<div class="ui-favrow">' + favorites.map(function (f) {
        return favicon(f.label, '44', f.cls || '');
      }).join('') + '</div>'
      : '';
    const tabHtml = tabs.map(function (t) {
      return '<div class="ui-tabcard">' +
        '<span class="ui-active-dot" style="visibility:' + (t.active ? 'visible' : 'hidden') + '"></span>' +
        '<span class="ui-tabmain">' +
        '<span class="ui-tabtitle">' + esc(t.title) + '</span>' +
        '<span class="ui-tabaddr">' + esc(t.address) + '</span>' +
        '</span>' +
        '<button type="button" class="ui-btn ui-tabclose" title="Закрыть вкладку">' + icon('close') + '</button>' +
        '</div>';
    }).join('');
    return '<div class="' + cls('ui-tabs-screen', o.className || '') + '">' +
      favHtml +
      '<div class="ui-tablist">' + tabHtml + '</div>' +
      '<div class="ui-tabs-actions">' +
      btn({ icon: 'extension', size: 40, title: 'Расширения' }) +
      btn({ icon: 'folder', size: 40, title: 'Локальные файлы' }) +
      '</div>' +
      btn({ icon: 'add', size: 56, title: 'Новая вкладка', className: 'ui-tabs-fab' }) +
      '</div>';
  }

  function extensionsScreen(o) {
    o = o || {};
    const installed = o.installed !== false;
    const enabled = o.enabled !== false;
    const name = o.name || 'uBlock Origin';
    const version = o.version || '1.60.0';
    const description = o.description || 'Content and ad blocker';
    const switchHtml = installed
      ? '<span class="ui-ext-switch' + (enabled ? ' is-on' : '') + '"><span class="ui-ext-knob"></span></span>'
      : '';
    const actions = installed
      ? btn({ icon: 'refresh', size: 40, title: 'Обновить' }) +
        btn({ icon: 'delete', size: 40, title: 'Удалить' }) +
        switchHtml
      : btn({ icon: 'download', size: 40, title: 'Установить' });
    const card = '<div class="ui-ext-card">' +
      '<div class="ui-ext-top"><span class="ui-ext-name">' + esc(name) + '</span>' +
      '<span class="ui-ext-ver">' + esc(version ? 'v' + version : '') + '</span></div>' +
      '<div class="ui-ext-desc">' + esc(description) + '</div>' +
      '<div class="ui-ext-actions">' + actions + '</div>' +
      '</div>';
    return '<div class="ui-ext-screen">' +
      '<div class="ui-ext-head">' + icon('extension') + btn({ icon: 'close', size: 40, title: 'Закрыть' }) + '</div>' +
      '<div class="ui-ext-tools">' + btn({ icon: 'refresh', size: 40, title: 'Обновить каталог' }) +
      btn({ icon: 'download', size: 40, title: 'Обновить все' }) + '</div>' +
      '<div class="ui-ext-list">' + card + '</div>' +
      '</div>';
  }

  function localScreen(o) {
    o = o || {};
    const playing = !!o.playing;
    const muted = !!o.muted;
    const cover = !!o.cover;
    const forwardIcon = 'forward';
    const replayIcon = 'replay';
    return '<div class="' + cls('ui-local-screen', o.className || '') + '">' +
      '<div class="ui-local-video' + photoClass(o) + '"' + photoStyle(o) + '>' +
      verticalProgress({ progress: o.progress, buffered: o.buffered }) +
      scrubber({ progress: o.scrub, height: 704, className: 'ui-local-scrubber' }) +
      '<div class="ui-local-seek">' +
      progress({ progress: o.progress, buffered: o.buffered, markers: o.markers || [], kind: 'times' }) +
      '<div class="ui-local-times"><span>' + esc(o.elapsed || '0:00') + '</span><span>' +
      esc(o.remaining || '−1:42') + '</span></div>' +
      '</div>' +
      '</div>' +
      '<div class="ui-local-controlbar">' +
      btn({ icon: playing ? 'pause' : 'play', size: 48, title: 'Play / Pause' }) +
      btn({ icon: forwardIcon, size: 48, title: 'Вперёд' }) +
      btn({ icon: replayIcon, size: 48, title: 'Назад' }) +
      btn({ icon: 'zoom', size: 48, title: 'Zoom' }) +
      btn({ icon: cover ? 'cover_on' : 'cover_off', size: 48, title: 'Cover' }) +
      btn({ icon: muted ? 'voloff' : 'vol', size: 48, title: 'Mute' }) +
      '</div>' +
      '<div class="ui-local-navbar">' +
      '<div class="ui-navgroup">' +
      btn({ icon: 'right_side', size: 48, title: 'Сторона' }) +
      btn({ icon: 'back', size: 48, title: 'Назад' }) +
      btn({ icon: 'add', size: 48, title: 'Новая вкладка' }) +
      btn({ icon: 'tab', size: 48, title: 'Вкладки' }) +
      btn({ icon: 'folder', size: 48, title: 'Локальные файлы' }) +
      '</div><span class="ui-navspacer"></span>' +
      btn({ icon: 'dot', size: 48, title: 'Скрыть панели' }) +
      '</div>' +
      '</div>';
  }

  function sysTop(o) {
    o = o || {};
    return '<div class="ui-sys-top"><span>' + esc(o.time || '12:00') + '</span>' +
      '<span class="ui-sys-icons"><span class="ui-sys-wifi"></span>' +
      '<span class="ui-sys-signal"></span><span class="ui-sys-battery"></span></span></div>';
  }

  function device(o) {
    o = o || {};
    return '<div class="' + cls('ui-device', o.system === false ? 'is-nosys' : '', o.className || '') + '">' +
      (o.system === false ? '' : sysTop()) +
      '<div class="ui-app">' + o.app + '</div>' +
      (o.system === false ? '' : '<div class="ui-sys-nav"></div>') +
      '</div>';
  }

  function mainScreen(o) {
    o = o || {};
    const panel = o.playPanel
      ? '<div class="ui-playpanel-overlay">' + playPanel(o.playPanel === true ? {} : o.playPanel) + '</div>'
      : '';
    const system = o.system !== false;
    return device({
      system: system,
      app: '<div class="' + cls('ui-main', system ? '' : 'ui-main--nosys') + '">' +
        '<div class="ui-video' + photoClass(o) + '"' + photoStyle(o) + '>' + '<span class="ui-video-mark"></span>' + panel + '</div>' +
        urlBar(o.url || {}) +
        navBar(o.nav || {}) +
        '</div>'
    });
  }

  function fullscreenPortrait(o) {
    o = o || {};
    return '<div class="ui-fullscreen">' +
      '<div class="ui-main ui-main--nosys" style="height:832px">' +
      '<div class="ui-video' + photoClass(o) + '"' + photoStyle(o) + '>' +
      '<div class="ui-fs-right" style="width:160px">' +
      scrubber({ progress: o.scrub == null ? .42 : o.scrub, height: 704, interacting: o.interacting, faded: o.faded }) +
      '</div>' +
      '<div class="ui-fs-right" style="right:0;width:32px;top:auto;bottom:8px">' +
      modeButton({ mode: o.mode }) + '</div>' +
      '<div class="ui-fs-right" style="right:0;width:4px">' +
      verticalProgress({ progress: o.progress, buffered: o.buffered }) + '</div>' +
      '<div class="ui-fs-bottom">' +
      progress({ progress: o.progress, buffered: o.buffered, markers: o.markers || [] }) +
      '<div class="ui-fs-times"><span>' + esc(o.elapsed || '0:00') + '</span><span>' +
      esc(o.remaining || '−33:03') + '</span></div>' +
      '</div>' +
      '</div>' +
      controlBar({ playing: o.playing, muted: o.muted, cover: o.cover, fullscreen: true, zoom: false, zoomActive: o.zoomActive, rateHold: o.rateHold }) +
      navBar({ pin: o.pin === true, pinLabel: o.pinLabel || 'VK' }) +
      '</div>' +
      '</div>';
  }

  function fullscreenLandscape(o) {
    o = o || {};
    const side = o.side === 'left' ? ' is-left' : '';
    return '<div class="ui-landscape' + side + '">' +
      '<div class="ui-video' + photoClass(o) + '"' + photoStyle(o) + '>' +
      '<div class="ui-fs-right" style="width:160px">' +
      scrubber({ progress: o.scrub == null ? .42 : o.scrub, height: 384, interacting: o.interacting, faded: o.faded, side: o.side }) +
      '</div>' +
      '<div class="ui-fs-right" style="width:32px;top:auto;bottom:8px">' +
      modeButton({ mode: o.mode }) + '</div>' +
      '<div class="ui-fs-right" style="width:4px">' +
      verticalProgress({ progress: o.progress, buffered: o.buffered }) + '</div>' +
      '<div class="ui-fs-bottom">' +
      progress({ progress: o.progress, buffered: o.buffered, markers: o.markers || [] }) +
      '<div class="ui-fs-times"><span>' + esc(o.elapsed || '0:00') + '</span><span>' +
      esc(o.remaining || '−33:03') + '</span></div>' +
      '</div>' +
      '</div>' +
      controlBar({ playing: o.playing, muted: o.muted, cover: o.cover, fullscreen: true, zoom: true, vertical: true, zoomActive: o.zoomActive, rateHold: o.rateHold }) +
      navBar({ vertical: true, side: o.side, pin: o.pin === true, pinLabel: o.pinLabel || 'VK' }) +
      '</div>';
  }

  // Normal browser landscape: the app hides URL and controlBar; only navBar
  // remains, vertical, without reload/local-files. This is NOT fullscreen.
  function landscapeScreen(o) {
    o = o || {};
    const side = o.side === 'left' ? ' is-left' : '';
    return '<div class="ui-landscape' + side + '">' +
      '<div class="ui-video' + photoClass(o) + '"' + photoStyle(o) + '></div>' +
      navBar({ vertical: true, side: o.side, pin: o.pin === true, pinLabel: o.pinLabel || 'VK' }) +
      '</div>';
  }

  function clearviewScreen(o) {
    o = o || {};
    const side = o.side === 'left' ? ' is-left' : '';
    const faded = o.faded ? ' is-faded' : '';
    const portrait = o.portrait ? ' is-portrait' : '';
    // In portrait clearview the side bar is hidden by the app; only the
    // scrubber, progress, mode button and restore dot remain.
    const sideBar = o.portrait ? '' : fsBar({ playing: o.playing, cover: o.cover, side: o.side, className: 'ui-fs-side', zoomActive: o.zoomActive, rateHold: o.rateHold });
    let restore = '';
    if (o.restore !== false) {
      restore = btn({ icon: 'dot', size: 48, black: true, title: 'Вернуть панели' });
    }
    return '<div class="' + cls('ui-clearview', side, faded, portrait) + '">' +
      '<div class="ui-fs-video' + photoClass(o) + '"' + photoStyle(o) + '></div>' +
      sideBar +
      scrubber({ progress: o.scrub == null ? .42 : o.scrub, height: o.portrait ? 832 : 384, side: o.side, className: 'ui-clearview-scrubber', faded: o.faded }) +
      '<div class="ui-vprogress" style="--p:' + Number(o.progress == null ? .39 : o.progress).toFixed(4) +
      ';--b:' + Number(o.buffered == null ? .55 : o.buffered).toFixed(4) + '">' +
      '<span class="ui-vprogress-buffer"></span><span class="ui-vprogress-fill"></span></div>' +
      '<div class="ui-fs-bottom">' +
      progress({ progress: o.progress, buffered: o.buffered, markers: o.markers || [] }) +
      '<div class="ui-fs-times"><span>' + esc(o.elapsed || '0:00') + '</span><span>' +
      esc(o.remaining || '−33:03') + '</span></div>' +
      '</div>' +
      '<div class="ui-mode-row">' + modeButton({ mode: o.mode }) + '</div>' +
      (restore ? '<div class="ui-fs-restore">' + restore + '</div>' : '') +
      '</div>';
  }

  window.UI = {
    icon: icon,
    sprite: sprite,
    btn: btn,
    favicon: favicon,
    progress: progress,
    verticalProgress: verticalProgress,
    videoArt: videoArt,
    urlBar: urlBar,
    navBar: navBar,
    controlBar: controlBar,
    fsBar: fsBar,
    playPanel: playPanel,
    scrubber: scrubber,
    modeButton: modeButton,
    rateBadge: rateBadge,
    tabsScreen: tabsScreen,
    extensionsScreen: extensionsScreen,
    localScreen: localScreen,
    sysTop: sysTop,
    device: device,
    mainScreen: mainScreen,
    fullscreenPortrait: fullscreenPortrait,
    fullscreenLandscape: fullscreenLandscape,
    landscapeScreen: landscapeScreen,
    clearviewScreen: clearviewScreen
  };
})();
