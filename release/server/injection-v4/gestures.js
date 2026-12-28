// gestures.js — жесты и перемотка по таймкодам. Своя логика для каждого сайта.
(function () {
    'use strict';
    if (window.__sollorGestures) return;
    window.__sollorLoadedGestures = '1.3';

    const DEADZONE = 0.012;

    function deepVideo() {
        const found = [];
        (function walk(root) {
            let list = [];
            try { list = root.querySelectorAll('video'); } catch (e) { return; }
            for (let i = 0; i < list.length; i++) found.push(list[i]);
            let kids = [];
            try { kids = root.querySelectorAll('*'); } catch (e) { return; }
            for (let i = 0; i < kids.length; i++) {
                if (kids[i].shadowRoot) walk(kids[i].shadowRoot);
            }
        })(document);
        const alive = found.filter(function (v) {
            const r = v.getBoundingClientRect();
            return v.isConnected && r.width > 0 && r.height > 0 && v.duration > 0;
        });
        alive.sort(function (a, b) {
            const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
            return rb.width * rb.height - ra.width * ra.height;
        });
        return alive[0] || null;
    }

    function toSeconds(text) {
        const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec((text || '').trim());
        if (!m) return null;
        const a = parseInt(m[1], 10), b = parseInt(m[2], 10), c = m[3] ? parseInt(m[3], 10) : null;
        return c === null ? a * 60 + b : a * 3600 + b * 60 + c;
    }

    // Собираем таймкоды из описания и из элементов-глав
    function collectTimecodes() {
        const out = [];
        const push = function (sec) {
            if (sec != null && isFinite(sec) && sec >= 0) out.push(Math.round(sec));
        };
        try {
            // 1) главы в разметке
            const nodes = document.querySelectorAll(
                '[data-time],[data-testid*="chapter"],[class*="chapter"],[class*="Chapter"],[class*="timecode"]'
            );
            for (let i = 0; i < nodes.length; i++) {
                const el = nodes[i];
                const attr = el.getAttribute('data-time') || el.getAttribute('data-seconds');
                if (attr && /^\d+(\.\d+)?$/.test(attr)) { push(parseFloat(attr)); continue; }
                push(toSeconds(el.getAttribute('data-timecode')));
                push(toSeconds((el.textContent || '').trim().slice(0, 8)));
            }
            // 2) таймкоды в тексте описания
            // ссылки вида ?t=123
            const links = document.querySelectorAll('a[href*="t="]');
            for (let i = 0; i < links.length; i++) {
                const href = links[i].getAttribute('href') || '';
                const m2 = /[?&]t=(\d+)/.exec(href);
                if (m2) push(parseInt(m2[1], 10));
                push(toSeconds((links[i].textContent || '').trim().slice(0, 8)));
            }
            // любые короткие элементы, похожие на таймкод
            const spans = document.querySelectorAll('span, div, button, li');
            for (let i = 0; i < spans.length && i < 4000; i++) {
                const t = (spans[i].textContent || '').trim();
                if (t.length <= 8 && /^\d{1,2}:\d{2}(:\d{2})?$/.test(t)) push(toSeconds(t));
            }
            const desc = document.querySelector(
                '[data-testid="video_page_description"], [class*="description"], #mv_description'
            );
            if (desc) {
                const text = desc.textContent || '';
                const re = /(?:^|\s)(\d{1,2}:\d{2}(?::\d{2})?)(?=\s|$)/g;
                let m;
                while ((m = re.exec(text)) !== null) push(toSeconds(m[1]));
            }
        } catch (e) {}
        const uniq = {};
        out.forEach(function (s) { uniq[s] = 1; });
        return Object.keys(uniq).map(Number).sort(function (a, b) { return a - b; });
    }

    function apply(v, seconds) {
        const t = Math.max(0, Math.min(seconds, (v.duration || 0) - 0.5));
        try {
            if (typeof v.fastSeek === 'function') v.fastSeek(t);
            else v.currentTime = t;
        } catch (e) {
            try { v.currentTime = t; } catch (e2) {}
        }
        return t;
    }

    const state = { active: false, startFrac: 0, accum: 0, target: 0, direction: 0 };

    window.__sollorGestures = {
        swipe_move: function (frac) {
            const delta = Number(frac) || 0;
            if (!state.active) {
                if (Math.abs(delta) < DEADZONE) return { ok: true, ignored: true };
                state.active = true;
                state.accum = 0;
            }
            state.accum = Math.max(-1, Math.min(1, state.accum + delta));
            state.direction = state.accum < 0 ? 1 : -1;   // влево = вперёд
            return { ok: true, direction: state.direction };
        },

        swipe_end: function () {
            const v = deepVideo();
            const dir = state.direction;
            state.active = false;
            state.accum = 0;
            if (!v) return { ok: false };
            const codes = collectTimecodes();
            const now = v.currentTime || 0;
            let target = null;
            if (codes.length) {
                if (dir > 0) {
                    for (let i = 0; i < codes.length; i++) { if (codes[i] > now + 0.5) { target = codes[i]; break; } }
                } else {
                    for (let i = codes.length - 1; i >= 0; i--) { if (codes[i] < now - 0.5) { target = codes[i]; break; } }
                }
            }
            if (target == null) target = now + dir * 10;   // нет меток — шаг 10 секунд
            apply(v, target);
            return { ok: true, time: v.currentTime, codes: codes.length, target: target };
        },

        timecode: function (dirRaw) {
            const v = deepVideo();
            if (!v) return { ok: false, reason: 'no video' };
            const dir = Number(dirRaw) > 0 ? 1 : -1;
            const codes = collectTimecodes();
            const now = v.currentTime || 0;
            let target = null;
            if (codes.length) {
                if (dir > 0) {
                    for (let i = 0; i < codes.length; i++) { if (codes[i] > now + 0.5) { target = codes[i]; break; } }
                } else {
                    for (let i = codes.length - 1; i >= 0; i--) { if (codes[i] < now - 0.5) { target = codes[i]; break; } }
                }
            }
            if (target == null) target = now + dir * 10;
            const t = apply(v, target);
            try {
                sLog('timecode dir=' + dir + ' codes=' + codes.length +
                     ' from=' + now.toFixed(1) + ' to=' + Number(t).toFixed(1));
            } catch (e) {}
            return { ok: true, time: t, codes: codes.length, target: target };
        },

        codes: function () {
            return { ok: true, codes: collectTimecodes() };
        }
    };
})();
