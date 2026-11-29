// ads.js — скрытие рекламных слоёв плеера. Можно обновлять без пересборки APK.
(function () {
    'use strict';
    if (window.__sollorAds) return;
    window.__sollorAds = '1.0';

    const AD_SELECTOR = [
        '[data-testid="ad-container"]',
        '.ads-container',
        '.rb-adman-ad-actions',
        '[class*="adOverlay"]',
        '[class*="AdOverlay"]',
        '[class*="video_ads"]',
        '[class*="VideoAds"]',
        '[data-testid*="ad-"]',
        '.video-ads',
        '.ad-overlay'
    ].join(',');

    const CSS = AD_SELECTOR + '{display:none !important;visibility:hidden !important;pointer-events:none !important}';

    function log(m) { try { console.log('[SollorAds] ' + m); } catch (e) {} }

    function applyTo(root) {
        try {
            if (root.getElementById && root.getElementById('sollor-ads-style')) return;
            const st = document.createElement('style');
            st.id = 'sollor-ads-style';
            st.textContent = CSS;
            root.appendChild(st);
        } catch (e) {}
    }

    function collectRoots() {
        const roots = [document.head || document.documentElement];
        (function walk(node) {
            let kids = [];
            try { kids = node.querySelectorAll('*'); } catch (e) { return; }
            for (let i = 0; i < kids.length; i++) {
                if (kids[i].shadowRoot) {
                    roots.push(kids[i].shadowRoot);
                    walk(kids[i].shadowRoot);
                }
            }
        })(document);
        return roots;
    }

    function applyAll() {
        if (window.__sollorAdsOff) return;
        const roots = collectRoots();
        for (let i = 0; i < roots.length; i++) applyTo(roots[i]);
        // добиваем inline-стилями уже существующие элементы
        try {
            const nodes = document.querySelectorAll(AD_SELECTOR);
            for (let i = 0; i < nodes.length; i++) {
                nodes[i].style.setProperty('display', 'none', 'important');
            }
        } catch (e) {}
    }

    applyAll();
    setInterval(function () {
        applyAll();
        try {
            const css = '.playButton,.playButtonBackground,[class*="playButtonBackground"]{display:none !important}';
            const roots = collectRoots();
            for (let i = 0; i < roots.length; i++) {
                if (roots[i].querySelector && roots[i].querySelector('#sollor-dup-hide')) continue;
                const st = document.createElement('style');
                st.id = 'sollor-dup-hide';
                st.textContent = css;
                roots[i].appendChild(st);
            }
        } catch (e) {}
    }, 1000);
    log('ads.js 1.0 loaded');
})();
