// vk-optimizer.js — только VK-видеостраницы (/video-*): загрузка видео и
// нерекламная чистка страницы. Реклама/pre-roll остаётся в ads.js.
(function () {
    'use strict';
    if (window.__plllayVK) return;
    const host = location.hostname;
    if (!/(^|\.)vkvideo\.ru$/.test(host) && !/(^|\.)vk\.com$/.test(host)) return;
    window.__plllayVK = '1.0';

    // Общий VK-мусор: Open in app и внутренние промо — на всех страницах VK.
    const GLOBAL_JUNK_CSS =
        '[class*="OpenInApp" i],[class*="open-in-app" i],[class*="open_in_app" i],' +
        '[class*="appPromo" i],[class*="app-promo" i],' +
        '[class*="promo" i],[data-testid*="promo" i]' +
        '{display:none !important;visibility:hidden !important}';

    // Только на /video-*: рекомендации и комментарии.
    const VIDEO_JUNK_CSS =
        '[class*="recommend" i],[class*="related" i],[class*="similar" i],' +
        '[class*="comments" i],[id*="comments" i],[data-testid*="comment" i]' +
        '{display:none !important;visibility:hidden !important}';

    function log(m) {
        try { console.log('[PlllayVK] ' + m); } catch (e) {}
    }

    function addStyleById(id, css) {
        try {
            if (document.getElementById(id)) return;
            const st = document.createElement('style');
            st.id = id;
            st.textContent = css;
            (document.head || document.documentElement).appendChild(st);
        } catch (e) {}
    }

    function removeStyleById(id) {
        try {
            const el = document.getElementById(id);
            if (el && el.parentNode) el.parentNode.removeChild(el);
        } catch (e) {}
    }

    function addPreconnect() {
        try {
            if (window.__plllayVKPreconnect) return;
            window.__plllayVKPreconnect = true;
            const hosts = [
                'https://vkvideo.ru',
                'https://m.vkvideo.ru',
                'https://vk.com',
                'https://m.vk.com',
                'https://userapi.com',
                'https://vk-cdn.net',
                'https://vkuservideo.net'
            ];
            const parent = document.head || document.documentElement;
            hosts.forEach(function (h) {
                try {
                    const l = document.createElement('link');
                    l.rel = 'preconnect';
                    l.href = h;
                    l.crossOrigin = 'anonymous';
                    parent.appendChild(l);
                } catch (e) {}
            });
        } catch (e) {}
    }

    function findVideoIn(root) {
        if (!root) return null;
        try {
            if (root.tagName === 'VIDEO') return root;
            var v = root.querySelector && root.querySelector('video');
            if (v) return v;
            var all = root.querySelectorAll ? root.querySelectorAll('*') : [];
            for (var i = 0; i < all.length; i++) {
                if (all[i].shadowRoot) {
                    var sv = findVideoIn(all[i].shadowRoot);
                    if (sv) return sv;
                }
            }
        } catch (e) {}
        return null;
    }

    function visible(el) {
        try {
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) return false;
            const cs = getComputedStyle(el);
            return cs.visibility !== 'hidden' && cs.display !== 'none';
        } catch (e) { return false; }
    }

    function primaryVideo() {
        try {
            const fs = document.fullscreenElement || document.webkitFullscreenElement;
            if (fs) {
                const fv = findVideoIn(fs);
                if (fv) return fv;
            }
        } catch (e) {}
        let list = [];
        try { list = Array.prototype.slice.call(document.querySelectorAll('video')); } catch (e) {}
        list = list.filter(visible);
        if (!list.length) return null;
        list.sort(function (a, b) {
            const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
            const pa = (!a.paused && a.readyState > 2) ? 1 : 0;
            const pb = (!b.paused && b.readyState > 2) ? 1 : 0;
            if (pa !== pb) return pb - pa;
            return (rb.width * rb.height) - (ra.width * ra.height);
        });
        return list[0];
    }

    function tuneVideos() {
        try {
            const main = primaryVideo();
            const all = document.querySelectorAll('video');
            for (let i = 0; i < all.length; i++) {
                const v = all[i];
                try {
                    if (!main) v.preload = 'none';
                    else if (v === main) v.preload = 'auto';
                    else v.preload = 'none';
                } catch (e) {}
            }
        } catch (e) {}
    }

    function hideText(text) {
        try {
            if (!document.body) return;
            const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
            let n;
            while ((n = walker.nextNode())) {
                const t = String(n.nodeValue || '').trim().toLowerCase();
                if (!t || t.length > 40) continue;
                if (t !== 'open in app' && t !== 'открыть в приложении' && t !== 'открыть в приложении vk') continue;
                let el = n.parentElement;
                if (!el) continue;
                let target = el.closest('a,button,[role="button"]') || el;
                try { target.style.setProperty('display', 'none', 'important'); } catch (e) {}
            }
        } catch (e) {}
    }

    function isVideoPage() {
        return String(location.pathname || '').startsWith('/video-');
    }

    let scheduled = false;
    function apply() {
        // Open in app и VK-промо убираем на всём VK.
        addStyleById('plllay-vk-app-style', GLOBAL_JUNK_CSS);
        hideText();
        if (!isVideoPage()) {
            removeStyleById('plllay-vk-video-style');
            return;
        }
        // Тяжёлая оптимизация и рекомендации/комментарии — только на видео.
        addStyleById('plllay-vk-video-style', VIDEO_JUNK_CSS);
        addPreconnect();
        tuneVideos();
    }
    function schedule() {
        if (scheduled) return;
        scheduled = true;
        setTimeout(function () {
            scheduled = false;
            apply();
        }, 250);
    }

    const obs = new MutationObserver(schedule);
    try {
        obs.observe(document.documentElement || document, { childList: true, subtree: true });
    } catch (e) {}

    document.addEventListener('fullscreenchange', schedule, true);
    document.addEventListener('webkitfullscreenchange', schedule, true);
    document.addEventListener('loadedmetadata', schedule, true);
    document.addEventListener('play', schedule, true);

    apply();
    setTimeout(apply, 1000);
    setTimeout(apply, 3000);
    log('vk-optimizer 1.0 loaded (video pages active)');
})();
