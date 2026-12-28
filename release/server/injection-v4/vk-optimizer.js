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
        try {
            const player = document.querySelector('[data-testid="video_page_player_container"]');
            if (player) {
                const pv = findVideoIn(player);
                if (pv) return pv;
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
                    else {
                        v.preload = 'none';
                        if (!v.paused) v.pause();
                    }
                } catch (e) {}
            }
        } catch (e) {}
    }

    function hidePremiumPaywall() {
        try {
            const closers = ['[aria-label="Закрыть"]', '[aria-label="Close"]', '[data-testid*="close" i]', '[data-testid*="Close" i]'];
            function closeAndHide(dialog) {
                let attempted = false;
                for (let c = 0; c < closers.length && !attempted; c++) {
                    const close = dialog.querySelector(closers[c]);
                    if (close) { attempted = true; try { close.click(); } catch (e) {} }
                }
                if (!attempted) {
                    const buttons = dialog.querySelectorAll('button, [role="button"]');
                    for (let b = 0; b < buttons.length; b++) {
                        const txt = String(buttons[b].innerText || '').trim();
                        if (/^(закрыть|close|×|✕)$/i.test(txt)) { try { buttons[b].click(); } catch (e) {} break; }
                    }
                }
                dialog.style.setProperty('display', 'none', 'important');
                let p = dialog.parentElement;
                for (let i = 0; i < 3 && p && p !== document.body; i++, p = p.parentElement) {
                    const pt = String(p.innerText || '');
                    if (pt.length > 1200) break;
                    const cs = getComputedStyle(p);
                    if (cs.position === 'fixed' || cs.position === 'absolute' ||
                        /modal|overlay|portal|popup/i.test(String(p.className || ''))) {
                        p.style.setProperty('display', 'none', 'important');
                    }
                }
            }
            const candidates = document.querySelectorAll(
                '[role="dialog"], dialog[open], [aria-modal="true"], [class*="vkuiModal"], [class*="Modal"]'
            );
            for (let i = 0; i < candidates.length; i++) {
                const text = String(candidates[i].innerText || '').replace(/\u00a0/g, ' ');
                if (/Be Premium,\s*watch videos ad-free|Try 14\s*days free/i.test(text)) {
                    closeAndHide(candidates[i]);
                }
            }
        } catch (e) {}
    }

    function hidePremiumPromo() {
        try {
            // VK ships the same promo with two different generated class
            // spellings. Hide only the small row, never the page/video card.
            const rows = document.querySelectorAll(
                '[class*="vkui-padding-inline"], [class*="paddingInline"]'
            );
            for (let i = 0; i < rows.length; i++) {
                const el = rows[i];
                const text = String(el.innerText || '').replace(/\u00a0/g, ' ');
                if (text.length <= 160 && /No ads with\s+VK\s+Video\s+Premium/i.test(text)) {
                    el.style.setProperty('display', 'none', 'important');
                    el.style.setProperty('visibility', 'hidden', 'important');
                }
            }
            // Bottom "Open in app" promo bar.
            const bars = document.querySelectorAll('[class*="marginBlockEnd"], [class*="AppPromo"], [class*="OpenInApp"]');
            for (let i = 0; i < bars.length; i++) {
                const el = bars[i];
                const text = String(el.innerText || '').replace(/\u00a0/g, ' ');
                if (text.length <= 120 && /Open\s*in\s*app\s*Close/i.test(text)) {
                    el.style.setProperty('display', 'none', 'important');
                    el.style.setProperty('visibility', 'hidden', 'important');
                }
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

    function hideFastPromos(root) {
        try {
            if (!root || root.nodeType !== 1) return;
            const promoRe = /No ads with\s+VK\s+Video\s+Premium|14\s*days free/i;
            const openRe = /Open\s*in\s*app\s*Close/i;
            function hide(el) {
                if (!el || el.nodeType !== 1) return;
                try {
                    el.style.setProperty('display', 'none', 'important');
                    el.style.setProperty('visibility', 'hidden', 'important');
                } catch (e) {}
            }
            function check(el) {
                if (!el || el.nodeType !== 1) return;
                let t = '';
                try { t = String(el.innerText || el.textContent || '').replace(/\u00a0/g, ' '); } catch (e) { return; }
                if (!t || t.length > 220) return;
                if (promoRe.test(t)) { hide(el); return; }
                if (openRe.test(t)) {
                    const target = el.closest('a,button,[role="button"]') || el;
                    hide(target);
                }
            }
            check(root);
            const list = root.querySelectorAll('[class*="paddingInline"], [class*="marginBlockEnd"], [class*="AppPromo"], [class*="OpenInApp"]');
            for (let i = 0; i < list.length; i++) check(list[i]);
        } catch (e) {}
    }

    function isVideoPage() {
        return String(location.pathname || '').startsWith('/video-');
    }

    let scheduled = false;
    function apply() {
        // Open in app и VK-промо убираем на всём VK.
        addStyleById('plllay-vk-app-style', GLOBAL_JUNK_CSS);
        hidePremiumPaywall();
        hidePremiumPromo();
        hideText();
        if (!isVideoPage()) return;
        // Тяжёлая оптимизация — только на видео.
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

    const obs = new MutationObserver(function (mutations) {
        // Сначала быстро скрываем только что добавленные промо-строки:
        // MutationObserver успевает до следующего кадра, в отличие от
        // отложенного apply() на 250 мс.
        try {
            for (let i = 0; i < mutations.length; i++) {
                const m = mutations[i];
                if (m.addedNodes) {
                    for (let j = 0; j < m.addedNodes.length; j++) {
                        const n = m.addedNodes[j];
                        if (n.nodeType === 1) hideFastPromos(n);
                        else if (n.nodeType === 3 && n.parentElement) hideFastPromos(n.parentElement);
                    }
                }
                if (m.type === 'characterData' && m.target && m.target.parentElement) {
                    hideFastPromos(m.target.parentElement);
                }
            }
        } catch (e) {}
        schedule();
    });
    try {
        obs.observe(document.documentElement || document, { childList: true, subtree: true, characterData: true });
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
