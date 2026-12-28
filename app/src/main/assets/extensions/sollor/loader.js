// loader.js — загрузчик page-скриптов с сервера.
// В release-сборку page-движок не входит: он тянется из injection-v4
// и кешируется в storage.local. Content scripts расширения остаются
// локальными, потому что должны исполняться на document-start.
(function () {
    'use strict';

    const SOLLOR_VER = '12.73';
    const BASE = 'https://storage.yandexcloud.net/sollor/injection-v4';
    const STORAGE_PREFIX = 'sollor_';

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

    function insert(text, markerName, markerValue) {
        try {
            const s = document.createElement('script');
            if (markerName) s.setAttribute(markerName, markerValue || '1');
            s.textContent = text;
            (document.head || document.documentElement).appendChild(s);
        } catch (e) { console.warn('[Plllay] insert:', e); }
    }

    async function injectRemote(rel, markerName, markerValue) {
        const url = BASE + '/' + rel + '?v=' + SOLLOR_VER;
        try {
            let text = await readCached(url);
            if (!text) {
                text = await fromCloud(url);
                await writeCached(url, text);
            }
            insert(text, markerName, markerValue);
        } catch (e) {
            console.warn('[Plllay] не загрузилось с сервера:', rel, e);
        }
    }

    // Адаптеры нужны только сайтам с соответствующим плеером; в обычных
    // HTML5/MSE-страницах они не загружаются.
    function injectAdapterIfPresent(kind, selector) {
        try {
            if (!document.querySelector(selector)) return;
            if (document.querySelector('script[data-plllay-adapter="' + kind + '"]')) return;
            injectRemote('adapters/' + kind + '.js', 'data-plllay-adapter', kind);
        } catch (e) {}
    }
    function maybeInjectAdapters() {
        injectAdapterIfPresent('jw', '.jwplayer[id]');
        injectAdapterIfPresent('videojs', '.video-js');
        injectAdapterIfPresent('plyr', '.plyr');
    }

    (async function () {
        // Порядок: детекция ориентации → ядро → жесты/таймкоды.
        await injectRemote('orientation.js');
        await injectRemote('plllay.js');
        await injectRemote('gestures.js');
        if (window === window.top) await injectRemote('pin-meta.js');

        maybeInjectAdapters();
        // SPA/ленивые плееры могут появиться позже.
        setTimeout(maybeInjectAdapters, 1500);
        setTimeout(maybeInjectAdapters, 4000);
    })();
})();
