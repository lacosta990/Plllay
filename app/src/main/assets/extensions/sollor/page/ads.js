// ads.js — реклама и pre-roll. Работает как early content script на всех сайтах.
(function () {
    'use strict';
    if (window.__sollorAds) return;
    window.__sollorAds = '1.6';

    const CSS =
        // рекламные слои/оверлеи плеера
        '.ytp-ad-module,.ytp-ad-player-overlay,.ytp-ad-image-overlay,.ytp-ad-text-overlay,' +
        '.ytp-ad-overlay-container,.ytp-ad-player-overlay-layout,.video-ads,' +
        '.vjs-ad-playing .vjs-ad-overlay,.jw-plugin-ads,.jw-ad,' +
        '[class*="adOverlay" i],[class*="ad-overlay" i],[class*="preroll" i],[class*="pre-roll" i]' +
        '{display:none !important;visibility:hidden !important}' +
        // дублирующий слой play/заставка
        '.playButton,.playButtonBackground,[class*="playButtonBackground"]' +
        '{display:none !important;visibility:hidden !important}' +
        '.unstarted-thumb,[data-testid="unstarted-thumb"]' +
        '{display:none !important;visibility:hidden !important}' +
        '.video-wrapper::before,.video-wrapper::after,' +
        '.video-container::before,.video-container::after' +
        '{content:none !important;background:none !important;display:none !important}';

    const AD_STATE = [
        '.ad-showing', '.ytp-ad-player-overlay', '.ytp-ad-module',
        '.vjs-ad-playing', '.jw-ad',
        '[class*="preroll" i]', '[class*="pre-roll" i]',
        '[class*="adOverlay" i]', '[class*="ad-overlay" i]'
    ].join(',');

    function log(m) {
        try { console.log('[PlllayAds] ' + m); } catch (e) {}
    }

    function addStyle(root) {
        try {
            if (!root || (root.getElementById && root.getElementById('sollor-ads-style'))) return;
            const st = document.createElement('style');
            st.id = 'sollor-ads-style';
            st.textContent = CSS;
            (root.head || root.documentElement || root).appendChild(st);
        } catch (e) {}
    }

    function isAdShowing() {
        try { return !!document.querySelector(AD_STATE); } catch (e) { return false; }
    }

    function isVisible(el) {
        try {
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return false;
            const cs = getComputedStyle(el);
            return cs.visibility !== 'hidden' && cs.display !== 'none';
        } catch (e) { return false; }
    }

    function isSkipText(s) {
        s = String(s || '').trim().toLowerCase();
        return s === 'skip' || s === 'skip ad' || s === 'skip ads' ||
               s === 'пропустить' || s === 'пропустить рекламу';
    }

    function trySkipAd() {
        if (!isAdShowing()) return;
        const nodes = document.querySelectorAll('button,[role="button"],a');
        for (let i = 0; i < nodes.length; i++) {
            const el = nodes[i];
            if (!isVisible(el)) continue;
            if (isSkipText(el.textContent)) {
                try {
                    el.click();
                    log('skip clicked');
                } catch (e) {}
                return;
            }
        }
        // Если кнопки нет, но это YouTube pre-roll — можно перемотать рекламный ролик.
        try {
            const ytPlayer = document.querySelector('.html5-video-player.ad-showing');
            if (ytPlayer) {
                const v = ytPlayer.querySelector('video');
                if (v && v.duration > 0 && v.currentTime < v.duration) {
                    try { v.muted = true; } catch (e) {}
                    if (v.readyState >= 1) {
                        try { v.currentTime = v.duration; } catch (e) {}
                    }
                }
            }
        } catch (e) {}
    }

    function scanShadowStyles() {
        try {
            if (!document.querySelector('video')) return;
            const hosts = document.querySelectorAll('*');
            for (let i = 0; i < hosts.length; i++) {
                if (hosts[i].shadowRoot) addStyle(hosts[i].shadowRoot);
            }
        } catch (e) {}
    }

    function onReady() {
        addStyle(document);
        scanShadowStyles();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', onReady, { once: true });
    } else {
        onReady();
    }

    // Реклама может появиться позже; кнопка Skip тоже.
    setInterval(function () {
        addStyle(document);
        trySkipAd();
    }, 1000);
    setInterval(scanShadowStyles, 5000);

    document.addEventListener('play', function () { trySkipAd(); }, true);
    document.addEventListener('fullscreenchange', function () { trySkipAd(); }, true);
    log('ads.js 1.6 loaded');
})();
