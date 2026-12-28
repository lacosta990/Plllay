// content.js — «руки» расширения на странице
'use strict';

console.log('[sollor-content] загружен');
try { browser.runtime.sendMessage({ type: 'REGISTER_TAB' }); } catch (e) {}

const VIDEO_ACTIONS = {
    'play-pause': 'toggle_play',
    'rewind': 'seek_back',
    'forward': 'seek_fwd',
    'rate_hold_start': 'rate_hold_start',
    'rate_hold_end': 'rate_hold_end',
    'mute': 'mute',
    'fullscreen': 'fullscreen',
    'vk_fs_prepare': 'vk_fs_prepare',
    'cover_on': 'cover_on',
    'hide_player_ui': 'hide_player_ui',
    'show_player_ui': 'show_player_ui',
    'cover_off': 'cover_off',
    'pause': 'pause',
    'seek_frac': 'seek_frac',
    'timecode': 'timecode',
    'zoom': 'zoom',
    'zoom_pan_x': 'zoom_pan_x',
    'zoom_pan_y': 'zoom_pan_y',
    'scrub_begin': 'scrub_begin',
    'scrub_target': 'scrub_target',
    'scrub_target_i': 'scrub_target_i',
    'scrub_heartbeat': 'scrub_heartbeat',
    'scrub_end': 'scrub_end'
};

function pageWindow() {
    try { return window.wrappedJSObject || window; } catch (e) { return window; }
}

function log(msg) {
    try {
        const pw = pageWindow();
        if (pw.Sollor && typeof pw.Sollor.log === 'function') pw.Sollor.log('ext', msg);
        console.log('[sollor-content]', msg);
    } catch (e) {}
}

function executeVideoValue(action, value, value2) {
    const pw = pageWindow();
    if (!pw || typeof pw.__sollorExecuteVideoCommand !== 'function') {
        return { ok: false, code: 'ENGINE_MISSING', error: 'нет движка' };
    }
    try {
        const res = pw.__sollorExecuteVideoCommand(action, value, value2);
        return { ok: !!(res && res.ok), error: res && res.reason };
    } catch (e) {
        return { ok: false, code: 'CALL_THROWN', error: String(e) };
    }
}

function executeVideo(action) {
    const pw = pageWindow();
    if (!pw.__sollorLoaded) return { ok: false, code: 'SCRIPT_MISSING', error: 'plllay.js не загружен' };
    if (typeof pw.__sollorExecuteVideoCommand !== 'function') {
        return { ok: false, code: 'ENGINE_MISSING', error: 'нет движка (версия ' + pw.__sollorLoaded + ')' };
    }
    try {
        const res = pw.__sollorExecuteVideoCommand(action);
        // Объекты из мира страницы нельзя клонировать через границу расширения —
        // прогоняем через JSON (иначе DataCloneError).
        let state = null;
        try {
            const raw = pw.Sollor && pw.Sollor.getState ? pw.Sollor.getState() : null;
            state = raw ? JSON.parse(JSON.stringify(raw)) : null;
        } catch (e) { state = null; }
        return { ok: !!(res && res.ok), state: state,
                 error: (res && res.reason) ? String(res.reason) : null };
    } catch (e) {
        return { ok: false, code: 'CALL_THROWN', error: String(e) };
    }
}


document.addEventListener('sollor-avatar', (e) => {
    try {
        const u = e && e.detail ? e.detail.url : '';
        if (u) browser.runtime.sendMessage({ type: 'AVATAR', url: u }).catch(() => {});
    } catch (err) {}
});

// Страница шлёт состояние — пробрасываем в натив
let stateSeq = 0;
document.addEventListener('sollor-state', (e) => {
    try {
        const data = e && e.detail ? JSON.parse(JSON.stringify(e.detail)) : null;
        if (!data) return;
        const pw0 = pageWindow();
        // Шлём, если скрипт уже нашёл конкретный видеоэлемент.
        // Не теряем состояние, если движок не успел привязаться:
        // в топ-фрейме достаточно реальной длительности видео.
        const dur0 = Number(data.duration || 0);
        if (!pw0.__sollorStateVideo && !(window === window.top && dur0 > 1)) {
            if (!window.__sollorDroppedLogged) {
                window.__sollorDroppedLogged = true;
                log('state dropped: no video (dur=' + dur0 + ')');
            }
            return;
        }

        const r = data.rect || {};
        data.seq = ++stateSeq;
        // Нулевая длительность от невидимых превью — не шлём вообще
        if (!(data.duration > 1)) return;
        browser.runtime.sendMessage({ type: 'VIDEO_INFO', data: data }).catch(() => {});
    } catch (err) {}
});

// Фулскрин полностью на нативе (GeckoView.onFullScreen).

// Тап по видео в фулскрине — отдаём в натив
document.addEventListener('sollor-tap', () => {
    browser.runtime.sendMessage({ type: 'VIDEO_TAP' }).catch(() => {});
});

// Состояние скролла — отдельным типом сообщения, чтобы не смешивать с данными видео
let scrollTimer = null;
let scrollSent = false;
window.addEventListener('scroll', () => {
    if (!scrollSent) {
        scrollSent = true;
        browser.runtime.sendMessage({ type: 'VIDEO_SCROLL', scrolling: true }).catch(() => {});
    }
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
        scrollSent = false;
        browser.runtime.sendMessage({ type: 'VIDEO_SCROLL', scrolling: false }).catch(() => {});
    }, 400);
}, { passive: true });

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return false;

    if (message.type === 'TOGGLE_SIDE') {
        const pw = pageWindow();
        try {
            if (pw.Sollor && typeof pw.Sollor.toggleSide === 'function') {
                sendResponse({ side: String(pw.Sollor.toggleSide()) });
            } else {
                sendResponse({ error: 'нет Sollor.toggleSide' });
            }
        } catch (e) {
            sendResponse({ error: String(e) });
        }
        return true;
    }

    if (message.type === 'SOLLOR_VIDEO') {
        if (message.action === 'ping') {
            sendResponse({ ok: true });
            return true;
        }
        if (message.action === 'vk_quality' || message.action === 'vk_ratio' || message.action === 'vk_timecodes') {
            document.dispatchEvent(new CustomEvent('plllay-vk-ui-command', {
                detail: { action: message.action, value: message.value }
            }));
            sendResponse({ ok: true });
            return true;
        }
        const action = VIDEO_ACTIONS[message.action];
        if (!action) {
            log('НЕИЗВЕСТНОЕ действие: ' + message.action);
            sendResponse({ ok: false, error: 'unknown action ' + message.action });
            return true;
        }
        // скраб-цели летят часто — не засоряем лог и не тормозим
        const quiet = String(message.action).indexOf('scrub_') === 0;
        if (!quiet) log('нажато: ' + message.action + (message.value != null ? ' ' + message.value : ''));
        const res = (message.value != null)
            ? executeVideoValue(action, message.value, message.value2)
            : executeVideo(action);
        if (!quiet) log((res.ok ? 'OK' : 'FAIL') + ' | ' + message.action + (res.error ? ' | ' + res.error : ''));
        sendResponse(res);
        return true;
    }

    if (message.type === 'RELOAD_SCRIPTS_IN_PAGE') {
        (async () => {
            try {
                const all = await browser.storage.local.get(null);
                const keys = Object.keys(all || {}).filter(function (k) {
                    return k.indexOf('sollor_') === 0;
                });
                if (keys.length) await browser.storage.local.remove(keys);
                sendResponse({ ok: true, count: keys.length });
                setTimeout(() => location.reload(), 200);
            } catch (e) {
                sendResponse({ error: String(e) });
            }
        })();
        return true;
    }

    return false;
});
