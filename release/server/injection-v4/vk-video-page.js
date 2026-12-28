// vk-video-page.js — только VK-видеостраницы (/video-*): раскладка,
// скрытие VK-хрома, удаление рекомендаций и страничные кнопки.
// Жесты/пагинатор/переходы по таймкодам сюда не входят.
(function () {
    'use strict';
    if (window.__plllayVkPage) return;
    window.__plllayVkPage = '1.0';

    function pageWindow() {
        try { return window.wrappedJSObject || window; } catch (e) { return window; }
    }

    const PLAYER = '[data-testid="video_page_player_container"]';
    const PLAYER_WRAP = '#video-player-wrapper-mvk-showcase';
    const ASPECT_HOST = '.vkuiAspectRatio__host.vkuiAspectRatio__modeStretch:has(#video-player-wrapper-mvk-showcase)';
    const HIDE = [
        '[data-testid="video_page_recommendations_anchor"]',
        '[data-testid="video_page_related_video_list_container"]',
        '[data-testid="video_page_description"]',
        '[class*="recommend" i]',
        '[class*="related" i]',
        '[class*="similar" i]',
        '[class*="suggest" i]',
        '[data-testid*="suggest" i]',
        '[class*="comments" i]',
        '[id*="comments" i]',
        '[data-testid*="comment" i]',
        '[class*="AppPromoButton"]',
        '[class*="PlayerOverlayContainer"]',
        '[data-testid="player-overlay-container"]',
        '[class*="PlaylistSnackbar__snackbarWrapper"]',
        '.vkuiPanelHeader__groupHost',
        '[data-testid="playlist_modal_snackbar"]',
        '.vkuiSeparator__in',
        '.playButton',
        '.playButtonBackground',
        '[class*="playButtonBackground" i]',
        '[data-testid="unstarted-thumb"]',
        '[class*="unstarted" i]'
    ];
    const SKELETON_HIDE = [
        '#video_mobile_spa_layout_skeleton',
        '[data-vkit-skeleton]',
        '[data-testid="loading-skeleton"]',
        '[class*="Skeleton" i]',
        '[class*="Placeholder" i]',
        '[data-skeleton-slot]',
        '[data-skeleton-painted]',
        '[data-skeleton-screen]',
        '[class*="RecommendationSkeleton" i]',
        '[class*="CarouselSkeleton" i]',
        '[class*="PromoSkeleton" i]',
        '[class*="BannerSkeleton" i]',
        '[class*="AdSkeleton" i]',
        '[data-skeleton-slot*="recommend" i]',
        '[data-skeleton-slot*="related" i]',
        '[data-skeleton-slot*="promo" i]',
        '[data-skeleton-slot*="banner" i]'
    ];
    const SKELETON_CSS =
        '#flush_skeleton_container,#flush_skeleton_container::before,#flush_skeleton_container::after,#flush_skeleton_container *,' +
        '#flush_skeleton_container *::before,#flush_skeleton_container *::after,' +
        '[data-vkit-skeleton],[data-vkit-skeleton]::before,[data-vkit-skeleton]::after,' +
        '[data-skeleton-slot],[data-skeleton-slot] *,' +
        '[data-skeleton-slot]::before,[data-skeleton-slot]::after,' +
        '[data-skeleton-slot] *::before,[data-skeleton-slot] *::after,' +
        '[data-skeleton-background],[data-skeleton-background]::before,[data-skeleton-background]::after,' +
        '[data-skeleton-painted],[data-skeleton-painted] *,' +
        '[data-skeleton-painted] *::before,[data-skeleton-painted] *::after,' +
        '[data-skeleton-screen],[data-skeleton-screen] *,' +
        '[data-skeleton-screen] *::before,[data-skeleton-screen] *::after,' +
        '[class*="Skeleton" i],[class*="Skeleton" i] *,' +
        '[class*="Skeleton" i]::before,[class*="Skeleton" i]::after,' +
        '[class*="Skeleton" i] *::before,[class*="Skeleton" i] *::after,' +
        '[class*="Placeholder" i],[class*="Placeholder" i] *,' +
        '[class*="Placeholder" i]::before,[class*="Placeholder" i]::after,' +
        '[class*="Placeholder" i] *::before,[class*="Placeholder" i] *::after,' +
        '[class*="Shimmer" i],[class*="Shimmer" i] *,' +
        '[class*="Shimmer" i] *::before,[class*="Shimmer" i] *::after' +
        '{animation:none !important;transition:none !important}';
    const REVEAL_BARS = [
        '.vkuiPanelHeader__host',
        '[data-testid="header_back"]',
        '.vkui-padding.vkuiRootComponent__host',
        '[data-testid="video_page_owner"]',
    ];
    const ACTION_TESTIDS = '[data-testid="video_page_like_button"],[data-testid="video_page_share_button"],[data-testid="video_add_to_bookmarks_action"]';
    function markVkActionBar() {
        try {
            const anchors = document.querySelectorAll(ACTION_TESTIDS);
            for (let i = 0; i < anchors.length; i++) {
                let p = anchors[i].parentElement;
                for (let depth = 0; p && depth < 7; depth++, p = p.parentElement) {
                    if (p.querySelectorAll(ACTION_TESTIDS).length >= 2) {
                        p.setAttribute('data-plllay-vk-actions', '1');
                        break;
                    }
                }
            }
        } catch (e) {}
    }
    const SHADOW_HIDE = [
        '.wrapper-bottom',
        '.overlay-container',
        '[data-testid="player_controls"]',
        '[class*="PlayerOverlayContainer"]',
        '[data-testid="player-overlay-container"]',
        '[data-testid="ad-container"]',
        '.ads-container',
        '.rb-adman-ad-actions',
        '[data-testid="play-btn"]',
        '[data-testid="btn-prev"]',
        '[data-testid="btn-next"]',
        '[data-testid="autoplay-next-toggle"]',
        '[data-testid="qoe-btn"]',
        '.playButton',
        '.playButtonBackground',
        '[class*="playButtonBackground" i]',
        '[data-testid="unstarted-thumb"]',
        '[class*="unstarted" i]'
    ];
    const STYLE_ID = 'plllay-vk-page-style';
    const SHADOW_STYLE_ID = 'plllay-vk-shadow-style';
    const CONTROLS_ID = 'plllay-vk-controls';
    const RATIO_ATTR = 'data-plllay-vk-ratio';
    const RATIO_KEY = 'plllay.vk.ratio';
    const RATIOS = [
        { id: '16:9', label: '16:9', css: '1.7777777777777777', ratio: '16 / 9' },
        { id: '4:3', label: '4:3', css: '1.3333333333333333', ratio: '4 / 3' },
        { id: '5:4', label: '5:4', css: '1.25', ratio: '5 / 4' }
    ];
    function currentRatio() {
        const id = document.documentElement.getAttribute(RATIO_ATTR);
        return RATIOS.find(function (r) { return r.id === id; }) || RATIOS[0];
    }
    function applyRatio(id) {
        const r = RATIOS.find(function (x) { return x.id === id; }) || RATIOS[0];
        if (r.id === '16:9') document.documentElement.removeAttribute(RATIO_ATTR);
        else document.documentElement.setAttribute(RATIO_ATTR, r.id);
        try { localStorage.setItem(RATIO_KEY, r.id); } catch (e) {}
        applyShadowRatio();
    }
    function cycleRatio() {
        const cur = currentRatio();
        const idx = RATIOS.findIndex(function (r) { return r.id === cur.id; });
        applyRatio(RATIOS[(idx + 1) % RATIOS.length].id);
        if (controls) {
            const b = controls.querySelector('[data-pvc="ratio"]');
            if (b) b.textContent = currentRatio().label;
        }
    }
    function applyShadowRatio() {
        const isDefault = currentRatio().id === '16:9';
        const c = getPlayer();
        if (!c) return;
        const all = [c, ...c.querySelectorAll('*')];
        for (let i = 0; i < all.length; i++) {
            const sr = all[i].shadowRoot;
            if (!sr) continue;
            const old = sr.getElementById('plllay-vk-ratio-shadow');
            if (isDefault) { if (old) old.remove(); continue; }
            if (old) continue;
            try {
                const st = document.createElement('style');
                st.id = 'plllay-vk-ratio-shadow';
                st.textContent = '.player-media{object-fit:cover !important;width:100% !important;height:100% !important;}';
                sr.appendChild(st);
            } catch (e) {}
        }
    }
    try {
        const saved = localStorage.getItem(RATIO_KEY);
        if (saved && RATIOS.some(function (r) { return r.id === saved; })) applyRatio(saved);
    } catch (e) {}

    function log(m) {
        try { console.log('[PlllayVKPage] ' + m); } catch (e) {}
    }

    function isVkHost() {
        const h = location.hostname;
        return /(^|\.)vkvideo\.ru$/.test(h) || /(^|\.)vk\.com$/.test(h);
    }

    function isVideoPage() {
        return isVkHost() && String(location.pathname || '').startsWith('/video-');
    }

    function getPlayer() {
        try { return document.querySelector(PLAYER); } catch (e) { return null; }
    }

    function findVideoIn(root) {
        if (!root) return null;
        try {
            if (root.tagName === 'VIDEO') return root;
            const v = root.querySelector && root.querySelector('video');
            if (v) return v;
            const all = root.querySelectorAll ? root.querySelectorAll('*') : [];
            for (let i = 0; i < all.length; i++) {
                if (all[i].shadowRoot) {
                    const sv = findVideoIn(all[i].shadowRoot);
                    if (sv) return sv;
                }
            }
        } catch (e) {}
        return null;
    }

    function getVideo() {
        const pw = pageWindow();
        const main = findVideoIn(getPlayer());
        const v = main || (pw && typeof pw.__plllayGetVideo === 'function' ? pw.__plllayGetVideo() : null);
        try { if (pw) pw.__plllayPageVideo = v; } catch (e) {}
        return v || findVideoIn(document);
    }

    function command(action, value) {
        try {
            const pw = pageWindow();
            if (pw && typeof pw.__plllayPageCommand === 'function') {
                return pw.__plllayPageCommand(action, value);
            }
        } catch (e) {}
        const v = getVideo();
        if (!v) return null;
        try {
            if (action === 'toggle_play') { if (v.paused) v.play().catch(() => {}); else v.pause(); }
            else if (action === 'seek_back') v.currentTime = Math.max(0, v.currentTime - (value || 15));
            else if (action === 'seek_fwd') v.currentTime = Math.min(v.duration || 1e9, v.currentTime + (value || 15));
            else if (action === 'mute') v.muted = !v.muted;
            else if (action === 'seek_frac') v.currentTime = Math.max(0, Math.min(1, Number(value) || 0)) * (v.duration || 0);
            else if (action === 'fullscreen') {
                if (document.fullscreenElement) document.exitFullscreen();
                else if (v.requestFullscreen) v.requestFullscreen().catch(() => {});
            }
        } catch (e) {}
        return null;
    }

    function addStyle(id, css) {
        try {
            if (document.getElementById(id)) return;
            const st = document.createElement('style');
            st.id = id;
            st.textContent = css;
            (document.head || document.documentElement).appendChild(st);
        } catch (e) {}
    }

    function styleCss() {
        return `
      html, body, #spa_root, #spa_global_root, .vkui__root,
      .vkuiAppRootStyleContainer__host, .vkuiModalPage__host,
      .vkuiModalCard__host, .vkuiModalCardBase__container,
      .vkuiModalRoot__host { background-color: #000 !important; }
      ${HIDE.join(',\n')} { display: none !important; }
      ${SKELETON_HIDE.join(',\n')} { display: none !important; }
      ${SKELETON_CSS}
      html:not(.plllay-vk-chrome-open) ${REVEAL_BARS.join(',\n      html:not(.plllay-vk-chrome-open) ')} { display: none !important; }
      html:not(.plllay-vk-chrome-open) [data-plllay-vk-actions] { display: none !important; }
      html[${RATIO_ATTR}="4:3"] ${ASPECT_HOST} {
        aspect-ratio: 4 / 3 !important; height: auto !important; max-height: none !important;
        --vkui_internal--aspect_ratio: 1.3333333333333333 !important;
      }
      html[${RATIO_ATTR}="5:4"] ${ASPECT_HOST} {
        aspect-ratio: 5 / 4 !important; height: auto !important; max-height: none !important;
        --vkui_internal--aspect_ratio: 1.25 !important;
      }
      html[${RATIO_ATTR}="4:3"] ${PLAYER_WRAP},
      html[${RATIO_ATTR}="4:3"] ${PLAYER_WRAP} > vk-video-player,
      html[${RATIO_ATTR}="5:4"] ${PLAYER_WRAP},
      html[${RATIO_ATTR}="5:4"] ${PLAYER_WRAP} > vk-video-player { height: 100% !important; }
      ${PLAYER} { background: #000 !important; }
      ${PLAYER_WRAP}, ${ASPECT_HOST} {
        background: #000 !important;
        border-radius: 12px !important;
        overflow: hidden !important;
      }
      ${PLAYER_WRAP} > vk-video-player,
      ${PLAYER_WRAP} .shadow-root-container,
      ${PLAYER_WRAP} .root-container {
        border-radius: 12px !important;
        overflow: hidden !important;
      }
      .vkuiAspectRatio__host.vkuiAspectRatio__modeStretch:has(${PLAYER_WRAP}) {
        margin-left: 0 !important; margin-right: 0 !important;
        width: 100% !important;
      }
      #${CONTROLS_ID} {
        position: fixed; left: 0; right: 0; bottom: 0; z-index: 2147483646;
        background: #17171A; color: #fff; user-select: none;
        touch-action: manipulation; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        padding-bottom: env(safe-area-inset-bottom, 0px);
      }
      #${CONTROLS_ID} .pvc-row { display:flex; align-items:center; justify-content:flex-start; gap:4px; height:48px; padding:0 8px; overflow-x:auto; }
      #${CONTROLS_ID} .pvc-btn { flex:0 0 auto; background:transparent; border:none; color:#fff; min-width:44px; width:44px; height:44px; padding:0; display:flex; align-items:center; justify-content:center; border-radius:50%; font:600 13px -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; }
      #${CONTROLS_ID} .pvc-btn svg { width:24px; height:24px; fill:currentColor; display:block; }
      #${CONTROLS_ID} .pvc-btn:active { background:rgba(255,255,255,.08); }
      #${CONTROLS_ID} .pvc-time { flex:0 0 auto; font-size:12px; color:#d8d8dc; font-variant-numeric:tabular-nums; min-width:82px; text-align:center; }
      #${CONTROLS_ID} .pvc-timebar { display:flex; justify-content:flex-end; align-items:center; height:16px; padding:0 12px; }
      #${CONTROLS_ID} .pvc-timeline { height:22px; margin:0 12px 4px; position:relative; }
      #${CONTROLS_ID} .pvc-track { position:absolute; left:0; right:0; top:50%; height:3px; margin-top:-1.5px; background:rgba(255,255,255,.25); border-radius:2px; overflow:hidden; }
      #${CONTROLS_ID} .pvc-fill { position:absolute; left:0; top:0; bottom:0; width:0; background:#fff; border-radius:2px; }
      #${CONTROLS_ID} .pvc-handle { position:absolute; top:50%; width:14px; height:14px; margin-left:-7px; margin-top:-7px; background:#fff; border-radius:50%; left:0; }
    `;
    }

    function shadowCss() {
        return SHADOW_HIDE.join(',\n') + ' { display:none !important; visibility:hidden !important; pointer-events:none !important; }';
    }

    function vkShadowRoots() {
        const out = [];
        const seen = new Set();
        const addHost = function (h) {
            if (!h || seen.has(h)) return;
            seen.add(h);
            const sr = h.shadowRoot;
            if (sr) out.push(sr);
        };
        const c = getPlayer();
        if (c) {
            const list = [c, ...c.querySelectorAll('*')];
            for (let i = 0; i < list.length; i++) addHost(list[i]);
        }
        try {
            document.querySelectorAll('.shadow-root-container').forEach(addHost);
        } catch (e) {}
        return out;
    }

    function scanShadowStyles() {
        const roots = vkShadowRoots();
        for (let i = 0; i < roots.length; i++) {
            const sr = roots[i];
            if (sr.getElementById(SHADOW_STYLE_ID)) continue;
            try {
                const st = document.createElement('style');
                st.id = SHADOW_STYLE_ID;
                st.textContent = shadowCss();
                sr.appendChild(st);
            } catch (e) {}
        }
    }

    function hideInline(root, selectors) {
        if (!root || !root.querySelectorAll) return;
        for (let i = 0; i < selectors.length; i++) {
            try {
                root.querySelectorAll(selectors[i]).forEach(function (el) {
                    try {
                        el.style.setProperty('display', 'none', 'important');
                        el.style.setProperty('visibility', 'hidden', 'important');
                        el.style.setProperty('pointer-events', 'none', 'important');
                    } catch (e) {}
                });
            } catch (e) {}
        }
    }

    function hideVkNativeChrome() {
        hideInline(document, HIDE);
        const roots = vkShadowRoots();
        for (let i = 0; i < roots.length; i++) hideInline(roots[i], SHADOW_HIDE);
    }

    function removeRecommendations() {
        try {
            document.querySelectorAll('[data-testid="video_page_related_video_list_container"],[data-testid="video_page_recommendations_anchor"]').forEach((el) => {
                let target = el.closest('[class*="recommend" i],[data-testid*="recommend" i],[class*="Recommend"]') || el;
                try { target.remove(); } catch (e) {}
            });
        } catch (e) {}
    }

    function wakeVkControls() {
        const c = getPlayer();
        if (!c) return;
        const r = c.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const x = r.left + r.width / 2, y = r.top + r.height / 2;
        const opts = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window, pointerId: 1, pointerType: 'touch', isPrimary: true };
        try {
            c.dispatchEvent(new PointerEvent('pointerover', { ...opts, buttons: 0 }));
            c.dispatchEvent(new PointerEvent('pointerenter', { ...opts, buttons: 0 }));
            c.dispatchEvent(new PointerEvent('pointermove', { ...opts, buttons: 0 }));
            c.dispatchEvent(new MouseEvent('mouseover', { ...opts, buttons: 0 }));
            c.dispatchEvent(new MouseEvent('mouseenter', { ...opts, buttons: 0 }));
            c.dispatchEvent(new MouseEvent('mousemove', { ...opts, buttons: 0 }));
        } catch (e) {}
    }

    function findNativeBtn(testid) {
        const c = getPlayer();
        if (!c) return null;
        const all = [c, ...c.querySelectorAll('*')];
        for (let i = 0; i < all.length; i++) {
            const sr = all[i].shadowRoot;
            if (!sr) continue;
            const b = sr.querySelector('[data-testid="' + testid + '"]');
            if (b) return b;
        }
        return null;
    }

    function openNativeMenu(testid, attempt) {
        const b = findNativeBtn(testid);
        if (b) { try { b.click(); } catch (e) {} return; }
        if ((attempt || 0) < 5) {
            wakeVkControls();
            setTimeout(function () { openNativeMenu(testid, (attempt || 0) + 1); }, 180);
        } else {
            log(testid + ' не найден');
        }
    }

    function svgPlay(paused) {
        return paused
            ? '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>'
            : '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
    }
    function svgMute(m) {
        return m
            ? '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zm15.5 3l2-2-1.4-1.4-2 2-2-2L14.7 10l2 2-2 2 1.4 1.4 2-2 2 2 1.4-1.4-2-2z"/></svg>'
            : '<svg viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zm-2.5-8v2a6 6 0 0 1 0 12v2a8 8 0 0 0 0-16z"/></svg>';
    }
    function svgFullscreen() {
        return '<svg viewBox="0 0 24 24"><path d="M5 5h6v2H7v4H5V5zm8 0h6v6h-2V7h-4V5zM5 13h2v4h4v2H5v-6zm12 0h2v6h-6v-2h4v-4z"/></svg>';
    }
    function fmt(sec) {
        if (!isFinite(sec) || sec < 0) sec = 0;
        sec = Math.floor(sec);
        const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
        return (h ? String(h).padStart(2, '0') + ':' : '') + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    }

    let controls = null;
    let boundVideo = null;
    let boundListeners = [];
    let uiTimer = null;
    let reapplyTimer = null;

    function bindVideo() {
        const v = getVideo();
        if (!v || v === boundVideo) return;
        boundListeners.forEach(([ev, fn]) => { try { boundVideo && boundVideo.removeEventListener(ev, fn); } catch (e) {} });
        boundListeners = [];
        boundVideo = v;
        if (!v) return;
        const update = function () { updateControls(); };
        const onPlay = function () { update(); };
        const onPause = function () { update(); };
        boundListeners = [['play', onPlay], ['pause', onPause], ['timeupdate', update], ['durationchange', update], ['loadedmetadata', update], ['volumechange', update]];
        boundListeners.forEach(([ev, fn]) => { try { v.addEventListener(ev, fn); } catch (e) {} });
        update();
    }

    function updateControls() {
        if (!controls) return;
        const v = getVideo();
        if (!v) return;
        const pauseBtn = controls.querySelector('[data-pvc="play"]');
        const muteBtn = controls.querySelector('[data-pvc="mute"]');
        const timeEl = controls.querySelector('[data-pvc="time"]');
        const fill = controls.querySelector('[data-pvc="fill"]');
        const handle = controls.querySelector('[data-pvc="handle"]');
        if (pauseBtn) pauseBtn.innerHTML = svgPlay(!!v.paused);
        if (muteBtn) muteBtn.innerHTML = svgMute(!!v.muted);
        if (timeEl) timeEl.textContent = fmt(v.currentTime || 0) + ' / ' + fmt(v.duration || 0);
        if (fill) fill.style.width = (v.duration > 0 ? Math.max(0, Math.min(1, v.currentTime / v.duration)) * 100 : 0) + '%';
        if (handle) handle.style.left = (v.duration > 0 ? Math.max(0, Math.min(1, v.currentTime / v.duration)) * 100 : 0) + '%';
    }

    function makeBtn(kind, html, title) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'pvc-btn';
        b.dataset.pvc = kind;
        b.title = title || '';
        if (html) b.innerHTML = html;
        return b;
    }

    function createControls() {
        if (document.getElementById(CONTROLS_ID)) return;
        const root = document.createElement('div');
        root.id = CONTROLS_ID;
        const row = document.createElement('div');
        row.className = 'pvc-row';

        const btnMute = makeBtn('mute', svgMute(false), 'Mute');
        const btnRatio = makeBtn('ratio', currentRatio().label, 'Пропорции');
        btnRatio.style.fontSize = '12px';
        btnRatio.style.fontWeight = '700';
        const btnBack = makeBtn('back', '-15', '-15 сек');
        const btnPlay = makeBtn('play', svgPlay(false), 'Play');
        const btnFwd = makeBtn('fwd', '+15', '+15 сек');
        const timeEl = document.createElement('div');
        timeEl.className = 'pvc-time';
        timeEl.dataset.pvc = 'time';
        timeEl.textContent = '0:00 / 0:00';
        const btnQuality = makeBtn('quality', 'HD', 'Качество');
        const btnFs = makeBtn('fs', svgFullscreen(), 'Fullscreen');

        row.appendChild(btnMute); row.appendChild(btnRatio); row.appendChild(btnBack); row.appendChild(btnPlay);
        row.appendChild(btnFwd); row.appendChild(btnQuality); row.appendChild(btnFs);

        const timebar = document.createElement('div');
        timebar.className = 'pvc-timebar';
        timebar.appendChild(timeEl);

        const timeline = document.createElement('div');
        timeline.className = 'pvc-timeline';
        const track = document.createElement('div');
        track.className = 'pvc-track';
        const fill = document.createElement('div');
        fill.className = 'pvc-fill';
        fill.dataset.pvc = 'fill';
        track.appendChild(fill);
        const handle = document.createElement('div');
        handle.className = 'pvc-handle';
        handle.dataset.pvc = 'handle';
        timeline.appendChild(track); timeline.appendChild(handle);

        root.appendChild(row); root.appendChild(timebar); root.appendChild(timeline);
        document.body.appendChild(root);
        controls = root;

        btnMute.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); command('mute'); setTimeout(updateControls, 50); });
        btnRatio.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); cycleRatio(); });
        btnBack.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); command('seek_back', 15); setTimeout(updateControls, 80); });
        btnPlay.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); command('toggle_play'); setTimeout(updateControls, 80); });
        btnFwd.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); command('seek_fwd', 15); setTimeout(updateControls, 80); });
        btnQuality.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); openNativeMenu('settings-btn', 0); });
        btnFs.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); command('fullscreen'); });

        let dragging = false;
        function seekAt(clientX) {
            const v = getVideo(); if (!v || !isFinite(v.duration) || v.duration <= 0) return;
            const r = timeline.getBoundingClientRect();
            const frac = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
            command('seek_frac', frac);
            if (fill) fill.style.width = (frac * 100) + '%';
            if (handle) handle.style.left = (frac * 100) + '%';
        }
        function tlStart(e) { dragging = true; const x = e.touches ? e.touches[0].clientX : e.clientX; seekAt(x); e.preventDefault(); e.stopPropagation(); }
        function tlMove(e) { if (!dragging) return; const x = e.touches ? e.touches[0].clientX : e.clientX; seekAt(x); e.preventDefault(); e.stopPropagation(); }
        function tlEnd(e) { if (!dragging) return; dragging = false; if (e && e.preventDefault) e.preventDefault(); if (e && e.stopPropagation) e.stopPropagation(); }
        timeline.addEventListener('touchstart', tlStart, { passive: false });
        timeline.addEventListener('touchmove', tlMove, { passive: false });
        timeline.addEventListener('touchend', tlEnd);
        timeline.addEventListener('touchcancel', tlEnd);
        timeline.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button !== 0) return; tlStart(e); });
        timeline.addEventListener('pointermove', function (e) { if (dragging) tlMove(e); });
        timeline.addEventListener('pointerup', tlEnd);
        timeline.addEventListener('pointercancel', tlEnd);

        bindVideo();    }

    function pageFullscreenElement() {
        try {
            const pw = pageWindow();
            return (pw && pw.document && (pw.document.fullscreenElement || pw.document.webkitFullscreenElement)) ||
                   document.fullscreenElement || document.webkitFullscreenElement;
        } catch (e) { return document.fullscreenElement || document.webkitFullscreenElement; }
    }

    function updateControlsVisibility() {
        if (!controls) return;
        const hidden = !!pageFullscreenElement();
        controls.style.display = hidden ? 'none' : 'flex';
        controls.style.flexDirection = 'column';
    }

    let observer = null;
    let pending = false;
    function apply() {
        if (!isVideoPage()) return;
        addStyle(STYLE_ID, styleCss());
        applyShadowRatio();
        hideVkNativeChrome();
        removeRecommendations();
        scanShadowStyles();
        markVkActionBar();
        getVideo();
    }
    function schedule() {
        if (pending) return;
        pending = true;
        setTimeout(function () { pending = false; apply(); }, 200);
    }

    let vkTcRequested = '';
    function requestVkTimecodes() {
        try {
            const m = String(location.pathname || '').match(/video(-?\d+_\d+)/);
            if (!m) return;
            const id = m[1];
            if (!id || id === vkTcRequested) return;
            vkTcRequested = id;
            const pw = pageWindow();
            browser.runtime.sendMessage({ type: 'VK_TIMECODES_FETCH', videoId: id }).then(function (r) {
                if (r && r.timecodes && r.timecodes.length) {
                    try { pw.__plllayVkTimecodes = r.timecodes; } catch (e) {}
                    try { document.documentElement.setAttribute('data-plllay-vk-timecodes', JSON.stringify(r.timecodes)); } catch (e) {}
                    try { document.dispatchEvent(new CustomEvent('sollor-vk-timecodes', { detail: r.timecodes })); } catch (e) {}
                } else {
                    try { pw.__plllayVkTimecodes = []; } catch (e) {}
                    try { document.documentElement.setAttribute('data-plllay-vk-timecodes', '[]'); } catch (e) {}
                    try { document.dispatchEvent(new CustomEvent('sollor-vk-timecodes', { detail: [] })); } catch (e) {}
                }
            }).catch(function () {});
        } catch (e) {}
    }

    let active = false;
    function activate() {
        if (active || !isVideoPage()) return;
        active = true;
        log('activate ' + location.pathname);
        addStyle(STYLE_ID, styleCss());
        hideVkNativeChrome();
        removeRecommendations();
        scanShadowStyles();
        markVkActionBar();
        getVideo();
        requestVkTimecodes();
        if (!observer) {
            observer = new MutationObserver(schedule);
            try { observer.observe(document.body || document.documentElement, { childList: true, subtree: true }); } catch (e) {}
        }
        if (!reapplyTimer) {
            reapplyTimer = setInterval(function () { if (active) schedule(); }, 1500);
        }        apply();    }

    function deactivate() {
        if (!active) return;
        active = false;
        try { observer && observer.disconnect(); } catch (e) {}
        observer = null;
        if (uiTimer) { clearInterval(uiTimer); uiTimer = null; }
        if (reapplyTimer) { clearInterval(reapplyTimer); reapplyTimer = null; }
        const st = document.getElementById(STYLE_ID); if (st) st.remove();
        const c = document.getElementById(CONTROLS_ID); if (c) c.remove();
        controls = null;
        try { const pw = pageWindow(); if (pw) pw.__plllayVkTimecodes = []; } catch (e) {}
        boundListeners.forEach(([ev, fn]) => { try { boundVideo && boundVideo.removeEventListener(ev, fn); } catch (e) {} });
        boundListeners = [];
        boundVideo = null;
    }

    function onUrl() {
        if (isVideoPage()) activate(); else deactivate();
    }

    function openVkDescription() {
        try {
            const visible = function (el) {
                try {
                    const r = el.getBoundingClientRect();
                    return r.width > 0 && r.height > 0;
                } catch (e) { return false; }
            };
            const clickable = document.querySelectorAll('button, [role="button"], [tabindex]');
            for (let i = 0; i < clickable.length; i++) {
                const el = clickable[i];
                const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
                if (/^(More|Ещё|Show more|Показать полностью)$/i.test(text) && visible(el)) {
                    el.click();
                    return true;
                }
            }
            const nodes = document.querySelectorAll('*');
            for (let i = 0; i < nodes.length; i++) {
                const el = nodes[i];
                if (el.children && el.children.length) continue;
                const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!/^(More|Ещё|Show more|Показать полностью)$/i.test(text) || !visible(el)) continue;
                const target = el.closest('button, [role="button"], [tabindex]') ||
                    el.parentElement || el;
                target.click();
                return true;
            }
        } catch (e) {}
        return false;
    }

    document.addEventListener('plllay-vk-ui-command', function (e) {
        const d = e.detail || {};
        if (d.action === 'vk_quality') {
            openNativeMenu('settings-btn', 0);
        } else if (d.action === 'vk_timecodes') {
            openVkDescription();
        } else if (d.action === 'vk_ratio') {
            const idx = Number(d.value);
            const r = RATIOS[idx] || RATIOS[0];
            applyRatio(r.id);
        }
    });

    let chromeOpen = false;
    let chromeTimer = null;
    let swipeStartX = null, swipeStartY = null;
    function inSwipeZone(target, y) {
        try {
            if (target && target.closest && target.closest('#plllay-vk-controls')) return false;
            const wrap = document.querySelector(PLAYER_WRAP);
            if (wrap) {
                const r = wrap.getBoundingClientRect();
                if (y >= r.top - 8 && y <= r.bottom + 8) return true;
            }
        } catch (e) {}
        return y < 220;
    }
    function showVkChrome() {
        if (!active) return;
        chromeOpen = true;
        document.documentElement.classList.add('plllay-vk-chrome-open');
        if (chromeTimer) clearTimeout(chromeTimer);
        chromeTimer = setTimeout(hideVkChrome, 4000);
    }
    function hideVkChrome() {
        chromeOpen = false;
        document.documentElement.classList.remove('plllay-vk-chrome-open');
        if (chromeTimer) { clearTimeout(chromeTimer); chromeTimer = null; }
    }
    document.addEventListener('touchstart', function (e) {
        if (!active || !e.touches || e.touches.length !== 1) return;
        if (e.target && e.target.closest && e.target.closest('#plllay-vk-controls')) return;
        swipeStartX = e.touches[0].clientX;
        swipeStartY = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
        if (!active || swipeStartY === null || !e.touches || e.touches.length !== 1) return;
        const dx = e.touches[0].clientX - swipeStartX;
        const dy = e.touches[0].clientY - swipeStartY;
        if (Math.abs(dy) < 60 || Math.abs(dy) < Math.abs(dx)) return;
        if (dy > 0 && !chromeOpen && inSwipeZone(e.target, swipeStartY)) showVkChrome();
        else if (dy < 0 && chromeOpen) hideVkChrome();
    }, { passive: true });
    document.addEventListener('touchend', function () { swipeStartX = null; swipeStartY = null; }, { passive: true });
    document.addEventListener('touchcancel', function () { swipeStartX = null; swipeStartY = null; }, { passive: true });

    let currentUrl = location.href;
    let currentIsVideo = isVideoPage();
    let currentVideoPath = currentIsVideo ? location.pathname : '';
    function routeChanged() {
        if (location.href === currentUrl) return;
        const nextIsVideo = isVideoPage();
        const nextVideoPath = nextIsVideo ? location.pathname : '';
        const wasVideo = currentIsVideo;
        const oldVideoPath = currentVideoPath;
        currentUrl = location.href;
        currentIsVideo = nextIsVideo;
        currentVideoPath = nextVideoPath;
        // VK — SPA. Вход на видео и выход обратно (например, к каналу) без
        // полной перезагрузки оставляет видео-слой/страницу в чёрном состоянии:
        // звук и позиция идут, но кадр и разметка не привязываются к новому route.
        // Перезагружаем только при переходе на видео/с видео или смене видео.
        if (wasVideo !== nextIsVideo || (nextIsVideo && nextVideoPath !== oldVideoPath)) {
            setTimeout(function () { location.reload(); }, 80);
            return;
        }
        onUrl();
    }
    setInterval(routeChanged, 800);
    window.addEventListener('popstate', function () { setTimeout(routeChanged, 0); });
    onUrl();
})();
