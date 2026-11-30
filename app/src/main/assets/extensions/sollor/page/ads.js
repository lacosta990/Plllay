// ads.js — скрытие рекламных слоёв плеера. Можно обновлять без пересборки APK.
(function () {
    'use strict';
    if (window.__sollorAds) return;
    window.__sollorAds = '1.4';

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

    const CSS =
        AD_SELECTOR + '{display:none !important;visibility:hidden !important;pointer-events:none !important}' +
        // дублирующий слой play
        '.playButton,.playButtonBackground,[class*="playButtonBackground"]' +
        '{display:none !important;visibility:hidden !important}' +
        // заставка до старта
        '.unstarted-thumb,[data-testid="unstarted-thumb"]' +
        '{display:none !important;visibility:hidden !important}' +
        // псевдоэлементы контейнеров плеера (часто рисуют иконку через ::before)
        '.video-wrapper::before,.video-wrapper::after,' +
        '.video-container::before,.video-container::after' +
        '{content:none !important;background:none !important;display:none !important}';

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
        try {
            // ищем только хосты теневых деревьев, без полного обхода
            const hosts = document.querySelectorAll('*');
            for (let i = 0; i < hosts.length; i++) {
                if (hosts[i].shadowRoot) roots.push(hosts[i].shadowRoot);
            }
        } catch (e) {}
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
    }, 3000);
    log('ads.js 1.4 loaded');
})();
