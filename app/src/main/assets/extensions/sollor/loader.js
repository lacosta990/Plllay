// loader.js — тонкий загрузчик plllay-слоёв.
(function () {
    'use strict';

    const SOLLOR_VER = '12.48';
    const BASE = 'https://storage.yandexcloud.net/sollor/injection-v3';
    const CSS_URL = BASE + '/sollor.css?v=' + SOLLOR_VER;
    const STORAGE_PREFIX = 'sollor_';
    const REFRESH = new URLSearchParams(location.search).get('sollor') === 'refresh';

    try { browser.runtime.sendMessage({ type: 'PING' }); } catch (e) {}
    // Верхний фрейм раз в 3 с проверяет native-порт: после сна телефона
    // фоновый порт мог остаться мёртвым, а на паузе нет событий видео.
    if (window === window.top) {
        setInterval(function () {
            try { browser.runtime.sendMessage({ type: 'PING' }); } catch (e) {}
        }, 3000);
    }

    function key(url) { return STORAGE_PREFIX + url; }

    async function readCached(url) {
        try {
            const r = await browser.storage.local.get(key(url));
            return r[key(url)] || null;
        } catch (e) { return null; }
    }
    async function writeCached(url, text) {
        try {
            const o = {};
            o[key(url)] = text;
            await browser.storage.local.set(o);
        } catch (e) {}
    }
    async function fromCloud(url) {
        const r = await browser.runtime.sendMessage({ type: 'FETCH_TEXT', url: url });
        if (!r || !r.ok) throw new Error((r && r.error) || 'FETCH_FAILED');
        return r.text;
    }
    async function fromLocal(rel) {
        const r = await fetch(browser.runtime.getURL('page/' + rel) + '?v=' + SOLLOR_VER, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.text();
    }

    function insert(text, isCss, markerName, markerValue) {
        try {
            if (isCss) {
                const st = document.createElement('style');
                st.textContent = text;
                (document.head || document.documentElement).appendChild(st);
            } else {
                const s = document.createElement('script');
                if (markerName) s.setAttribute(markerName, markerValue || '1');
                s.textContent = text;
                (document.head || document.documentElement).appendChild(s);
            }
        } catch (e) { console.warn('[Plllay] insert:', e); }
    }

    async function injectLocal(rel, markerName, markerValue) {
        try {
            const text = await fromLocal(rel);
            insert(text, false, markerName, markerValue);
        } catch (e) {
            console.warn('[Plllay] не загрузилось:', rel, e);
        }
    }

    async function loadCss() {
        if (!REFRESH) {
            const cached = await readCached(CSS_URL);
            if (cached) { insert(cached, true); return; }
        }
        try {
            const text = await fromCloud(CSS_URL);
            await writeCached(CSS_URL, text);
            insert(text, true);
        } catch (e) {
            const cached = await readCached(CSS_URL);
            if (cached) insert(cached, true);
        }
    }

    // Адаптеры нужны только сайтам с соответствующим плеером; в обычных
    // HTML5/MSE-страницах они не загружаются.
    function injectAdapterIfPresent(kind, selector) {
        try {
            if (!document.querySelector(selector)) return;
            if (document.querySelector('script[data-plllay-adapter="' + kind + '"]')) return;
            injectLocal('adapters/' + kind + '.js', 'data-plllay-adapter', kind);
        } catch (e) {}
    }
    function maybeInjectAdapters() {
        injectAdapterIfPresent('jw', '.jwplayer[id]');
        injectAdapterIfPresent('videojs', '.video-js');
        injectAdapterIfPresent('plyr', '.plyr');
    }

    (async function () {
        // CSS не блокирует запуск ядра.
        try { loadCss(); } catch (e) {}

        // Порядок: детекция ориентации → ядро → жесты/таймкоды.
        await injectLocal('orientation.js');
        await injectLocal('plllay.js');
        await injectLocal('gestures.js');
        if (window === window.top) await injectLocal('pin-meta.js');

        maybeInjectAdapters();
        // SPA/ленивые плееры могут появиться позже.
        setTimeout(maybeInjectAdapters, 1500);
        setTimeout(maybeInjectAdapters, 4000);
    })();
})();
