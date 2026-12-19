// loader.js — загрузка и инъекция page-скриптов (sollor.js, gestures.js) и CSS
(function () {
    'use strict';

    const SOLLOR_VER = '12.03';
    const BASE = 'https://storage.yandexcloud.net/sollor/injection-v3';
    const CSS_URL = BASE + '/sollor.css?v=' + SOLLOR_VER;
    // Скрипты грузим с сервера разом, затем берём из кэша (storage.local).
    // Кнопка обновления скриптов перекачивает всё заново.
    const CLOUD = {
        js: BASE + '/sollor.js?v=' + SOLLOR_VER,
        gestures: BASE + '/gestures.js?v=' + SOLLOR_VER,
        ads: BASE + '/ads.js?v=' + SOLLOR_VER
    };
    const LOCAL = {
        js: browser.runtime.getURL('page/sollor.js') + '?v=' + SOLLOR_VER,
        gestures: browser.runtime.getURL('page/gestures.js') + '?v=' + SOLLOR_VER,
        ads: browser.runtime.getURL('page/ads.js') + '?v=' + SOLLOR_VER
    };
    const JS_URLS = [LOCAL.js, LOCAL.gestures];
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

    async function read(url) {
        try { const r = await browser.storage.local.get(key(url)); return r[key(url)] || null; }
        catch (e) { return null; }
    }
    async function write(url, text) {
        try { const o = {}; o[key(url)] = text; await browser.storage.local.set(o); } catch (e) {}
    }
    async function fromLocal(url) {
        const res = await fetch(url, { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return await res.text();
    }

    async function fromCloud(url) {
        // сеть — через фон (у content script нет прав на кросс-доменный fetch)
        const r = await browser.runtime.sendMessage({ type: 'FETCH_TEXT', url: url });
        if (!r || !r.ok) throw new Error((r && r.error) || 'FETCH_FAILED');
        return r.text;
    }

    function insert(text, isCss) {
        try {
            if (isCss) {
                const s = document.createElement('style');
                s.textContent = text;
                (document.head || document.documentElement).appendChild(s);
            } else {
                const s = document.createElement('script');
                s.textContent = text;
                (document.head || document.documentElement).appendChild(s);
            }
        } catch (e) { console.warn('[Sollor] insert:', e); }
    }

    function localFor(url) {
        if (url.indexOf('sollor.js') >= 0) return LOCAL.js;
        if (url.indexOf('gestures.js') >= 0) return LOCAL.gestures;
        return null;
    }

    async function loadAndInject(url, isCss) {
        // 1. кэш (если не просили обновление)
        if (!REFRESH) {
            const cached = await read(url);
            if (cached) { insert(cached, isCss); return; }
        }
        // 2. сервер — основной источник
        try {
            const text = await fromCloud(url);
            await write(url, text);
            insert(text, isCss);
            return;
        } catch (e) {
            // 3. резерв: без ?v=
            try {
                const plain = url.split('?')[0];
                const text = await fromCloud(plain);
                await write(url, text);
                insert(text, isCss);
                return;
            } catch (e2) {}
            // 4. резерв: вшитая в APK копия
            const local = localFor(url);
            if (local) {
                try {
                    const text = await fromLocal(local);
                    insert(text, isCss);
                    return;
                } catch (e3) {}
            }
            // 5. последний шанс — кэш
            const cached = await read(url);
            if (cached) insert(cached, isCss);
            else console.warn('[Sollor] не загрузилось:', url, e);
        }
    }

    // ================= ЗАПУСК =================
    loadAndInject(CSS_URL, true);
    JS_URLS.forEach(function (u) { loadAndInject(u, false); });

})();
