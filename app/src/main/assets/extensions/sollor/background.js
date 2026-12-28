// background.js — маршрутизатор между Android и content script
'use strict';

let nativePort = null;
let activeTabId = null;
let fullscreenTabId = null;
let reconnectTimer = null;
let reconnectAttempt = 0;
let healthTimer = null;
let lastNativeAt = 0;

function refreshActiveTabId() {
    try {
        browser.tabs.query({ active: true, currentWindow: true }).then(function (tabs) {
            if (tabs && tabs[0] && tabs[0].id != null) activeTabId = tabs[0].id;
        }).catch(function () {});
    } catch (e) {}
}

// Активная вкладка должна следовать за переключением вкладок, а не за
// последним загрузившимся content-скриптом. Иначе команды плееру уходят
// в старую/фоновую вкладку (например, в Google) и плеер «не работает».
browser.tabs.onActivated.addListener(function (info) {
    if (info && info.tabId != null) {
        activeTabId = info.tabId;
        if (fullscreenTabId != null && fullscreenTabId !== info.tabId) fullscreenTabId = null;
    }
});
browser.tabs.onRemoved.addListener(function (tabId) {
    if (tabId === activeTabId) activeTabId = null;
    if (tabId === fullscreenTabId) fullscreenTabId = null;
});
browser.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
    if (tab && tab.active && tabId != null) activeTabId = tabId;
});

const BUNDLE_VER = '12.73';
const BUNDLE_BASE = 'https://storage.yandexcloud.net/sollor/injection-v4';
const BUNDLE_PAGE = [
    'orientation.js', 'plllay.js', 'gestures.js', 'pin-meta.js',
    'adapters/jw.js', 'adapters/videojs.js', 'adapters/plyr.js'
];
const BUNDLE_EARLY = ['ads.js', 'vk-early.css', 'vk-optimizer.js', 'vk-video-page.js'];
const VK_ALL = ['*://*.vkvideo.ru/*', '*://vkvideo.ru/*', '*://*.vk.com/*', '*://vk.com/*'];
const VK_VIDEO = ['*://*.vkvideo.ru/video-*', '*://vkvideo.ru/video-*', '*://*.vk.com/video-*', '*://vk.com/video-*'];
let scriptRegistrations = [];

function bundleUrl(rel) { return BUNDLE_BASE + '/' + rel + '?v=' + BUNDLE_VER; }

async function fetchBundle() {
    const files = BUNDLE_PAGE.concat(BUNDLE_EARLY);
    const pairs = await Promise.all(files.map(async function (rel) {
        const url = bundleUrl(rel);
        const res = await fetch(url);
        if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?') + ' ' + rel);
        return [url, await res.text()];
    }));
    return pairs;
}

async function saveBundle(pairs) {
    const o = {};
    pairs.forEach(function (p) { o['sollor_' + p[0]] = p[1]; });
    await browser.storage.local.set(o);
}

async function readCachedBundle() {
    const files = BUNDLE_PAGE.concat(BUNDLE_EARLY);
    const keys = files.map(function (rel) { return 'sollor_' + bundleUrl(rel); });
    const all = await browser.storage.local.get(keys);
    const out = [];
    for (let i = 0; i < files.length; i++) {
        const rel = files[i];
        const url = bundleUrl(rel);
        const text = all['sollor_' + url];
        if (typeof text === 'string' && text.length) out.push([url, text]);
    }
    return out;
}

async function unregisterBundle() {
    for (let i = 0; i < scriptRegistrations.length; i++) {
        try { await scriptRegistrations[i].unregister(); } catch (e) {}
    }
    scriptRegistrations = [];
}

async function registerBundle(pairs) {
    if (!browser.contentScripts || typeof browser.contentScripts.register !== 'function') {
        console.warn('[sollor-bg] contentScripts.register unavailable');
        return;
    }
    const map = {};
    pairs.forEach(function (p) { map[p[0].split('/').pop().split('?')[0]] = p[1]; });
    await unregisterBundle();
    try {
        if (map['vk-early.css']) {
            scriptRegistrations.push(await browser.contentScripts.register({
                matches: VK_VIDEO,
                css: [{ code: map['vk-early.css'] }],
                runAt: 'document_start',
                allFrames: false
            }));
        }
        if (map['ads.js']) {
            scriptRegistrations.push(await browser.contentScripts.register({
                matches: ['<all_urls>'],
                js: [{ code: map['ads.js'] }],
                runAt: 'document_start',
                allFrames: false
            }));
        }
        const vkJs = [];
        if (map['vk-optimizer.js']) vkJs.push({ code: map['vk-optimizer.js'] });
        if (map['vk-video-page.js']) vkJs.push({ code: map['vk-video-page.js'] });
        if (vkJs.length) {
            scriptRegistrations.push(await browser.contentScripts.register({
                matches: VK_ALL,
                js: vkJs,
                runAt: 'document_start',
                allFrames: false
            }));
        }
    } catch (e) {
        console.warn('[sollor-bg] registerBundle failed: ' + e);
    }
}

async function refreshBundle() {
    let pairs = null;
    try {
        pairs = await fetchBundle();
        await saveBundle(pairs);
    } catch (e) {
        console.warn('[sollor-bg] bundle fetch failed, using cache: ' + e);
        pairs = await readCachedBundle();
    }
    if (pairs && pairs.length) await registerBundle(pairs);
    return pairs;
}

function closeNativePort() {
    if (!nativePort) return;
    try { nativePort.disconnect(); } catch (e) {}
    nativePort = null;
}

function scheduleNativeReconnect() {
    if (reconnectTimer) return;
    const delay = Math.min(5000, 500 * Math.pow(2, Math.min(reconnectAttempt, 4)));
    reconnectAttempt++;
    console.log('[sollor-bg] native port reconnect in ' + delay + 'ms');
    reconnectTimer = setTimeout(function () {
        reconnectTimer = null;
        createNativePort();
    }, delay);
}

function startNativeHealthMonitor() {
    if (healthTimer) return;
    healthTimer = setInterval(function () {
        if (!nativePort) return;
        // Native сам шлёт heartbeat каждые 3с; если долго тишина —
        // порт мёртв, пересоздаём.
        if (Date.now() - lastNativeAt > 8000) {
            console.log('[sollor-bg] native port silent, reconnect');
            closeNativePort();
            scheduleNativeReconnect();
        }
    }, 3000);
}

function createNativePort() {
    if (nativePort) return nativePort;   // не плодим порты на каждый PING
    try {
        const port = browser.runtime.connectNative('browser');
        nativePort = port;
        reconnectAttempt = 0;
        lastNativeAt = Date.now();
        if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
        console.log('[sollor-bg] connectNative OK');

        nativePort.onMessage.addListener((message) => {
            lastNativeAt = Date.now();
            if (!message) return;

            if (message.type === 'HEARTBEAT') {
                try { nativePort.postMessage({ type: 'HEARTBEAT_ACK' }); } catch (e) {}
                return;
            }

            if (message.type === 'TOGGLE_SCRUBBER_SIDE') {
                browser.tabs.sendMessage(activeTabId, { type: 'TOGGLE_SIDE' })
                    .then(r => { try { nativePort.postMessage(r || { ok: true }); } catch (e) {} })
                    .catch(e => { try { nativePort.postMessage({ error: String(e) }); } catch (e2) {} });
                return;
            }

            if (message.type === 'RELOAD_SCRIPTS') {
                refreshBundle().then(function () {
                    return browser.tabs.sendMessage(activeTabId, { type: 'RELOAD_SCRIPTS_IN_PAGE' });
                }).then(r => { try { nativePort.postMessage(r || { ok: true }); } catch (e) {} })
                    .catch(e => { try { nativePort.postMessage({ error: String(e) }); } catch (e2) {} });
                return;
            }

            if (message.type === 'TOGGLE_VIDEO') {
                const targetTab = (message.tabId != null && message.tabId >= 0) ? message.tabId :
                    ((fullscreenTabId != null && fullscreenTabId === activeTabId) ? fullscreenTabId : activeTabId);
                if (targetTab == null) {
                    try { nativePort.postMessage({ type: 'VIDEO_STATE', error: 'no active tab' }); } catch (e) {}
                    return;
                }
                const msg = { type: 'SOLLOR_VIDEO', action: message.action, value: message.value, value2: message.value2 };
                const opts = (message.frameId != null && message.frameId >= 0)
                    ? { frameId: message.frameId } : undefined;
                browser.tabs.sendMessage(targetTab, msg, opts)
                    .then(r => {
                        try {
                            nativePort.postMessage(r && r.ok
                                ? { type: 'VIDEO_STATE', state: r.state || null }
                                : { type: 'VIDEO_STATE', error: (r && r.error) || 'fail' });
                        } catch (e) {}
                    })
                    .catch(e => {
                        try { nativePort.postMessage({ type: 'VIDEO_STATE', error: String(e) }); } catch (e2) {}
                    });
                return;
            }
        });

        nativePort.onDisconnect.addListener(() => {
            if (nativePort === port) {
                nativePort = null;
                scheduleNativeReconnect();
            }
        });
    } catch (e) {
        nativePort = null;
        scheduleNativeReconnect();
    }
    return nativePort;
}

function vkFindDescription(obj) {
    if (!obj || typeof obj !== 'object') return '';
    if (typeof obj.desc === 'string' && obj.desc && /\d{1,2}:\d{2}/.test(obj.desc)) return obj.desc;
    try {
        for (const k in obj) {
            const r = vkFindDescription(obj[k]);
            if (r) return r;
        }
    } catch (e) {}
    return '';
}

function vkDecodeEntities(s) {
    return String(s || '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;|&apos;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&amp;/gi, '&')
        .replace(/&#(\d+);/g, function (_, n) { return String.fromCharCode(parseInt(n, 10)); });
}

function vkParseTimecodes(html) {
    const map = {};
    if (!html) return [];
    const text = vkDecodeEntities(String(html)
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, ''));
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^\s*[^\d\s]{0,4}\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s+(.*)$/);
        if (!m) continue;
        const sec = m[3] !== undefined
            ? (parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseInt(m[3], 10))
            : (parseInt(m[1], 10) * 60 + parseInt(m[2], 10));
        const label = String(m[4] || '').replace(/\s+/g, ' ').trim();
        if (!map[sec] || (!map[sec].text && label)) map[sec] = { time: sec, text: label };
    }
    return Object.keys(map).map(function (k) { return map[k]; })
        .sort(function (a, b) { return a.time - b.time; });
}

async function vkFetchTimecodes(videoId) {
    if (!videoId) return [];
    try {
        const body = 'act=show&al=1&video=' + encodeURIComponent(videoId);
        const res = await fetch('https://vk.com/al_video.php', {
            method: 'POST',
            credentials: 'omit',
            referrer: 'https://vk.com/',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'X-Requested-With': 'XMLHttpRequest'
            },
            body: body
        });
        if (!res || !res.ok) return [];
        const buf = await res.arrayBuffer();
        let text;
        try {
            text = new TextDecoder('windows-1251').decode(buf);
        } catch (e) {
            text = new TextDecoder('utf-8').decode(buf);
        }
        const data = JSON.parse(text);
        const tcs = vkParseTimecodes(vkFindDescription(data));
        return tcs;
    } catch (e) {
        console.log('[sollor-bg] VK timecodes fetch failed: ' + e);
        return [];
    }
}

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return false;

    if (message.type === 'FETCH_TEXT') {
        const url = String(message.url || '');
        if (!url) {
            sendResponse({ ok: false, error: 'empty url' });
            return true;
        }
        fetch(url).then(function (res) {
            if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : '?'));
            return res.text();
        }).then(function (text) {
            sendResponse({ ok: true, text: text });
        }).catch(function (e) {
            sendResponse({ ok: false, error: String(e && e.message || e) });
        });
        return true;
    }

    if (message.type === 'PING') {
        // После сна/фона native-порт мог остаться в объекте, но быть мёртвым.
        if (nativePort && Date.now() - lastNativeAt > 9000) {
            console.log('[sollor-bg] PING: stale native port, reconnect');
            closeNativePort();
        }
        createNativePort();
        sendResponse({ ok: true });
        return true;
    }

    if (message.type === 'REGISTER_TAB') {
        if (sender && sender.tab && sender.tab.id != null) {
            // Фоновая вкладка не должна перехватывать управление у активной.
            if (sender.tab.active === true) activeTabId = sender.tab.id;
            console.log('[sollor-bg] REGISTER_TAB tab=' + sender.tab.id +
                        ' active=' + (sender.tab.active === true));
        }
        sendResponse({ ok: true });
        return true;
    }

    if (message.type === 'VIDEO_TAP') {
        try { if (nativePort) nativePort.postMessage({ type: 'VIDEO_TAP' }); } catch (e) {}
        sendResponse({ ok: true });
        return true;
    }

    if (message.type === 'VIDEO_SCROLL') {
        try {
            if (nativePort) nativePort.postMessage({ type: 'VIDEO_SCROLL', scrolling: !!message.scrolling });
        } catch (e) {}
        sendResponse({ ok: true });
        return true;
    }

    if (message.type === 'AVATAR') {
        try { if (nativePort) nativePort.postMessage({ type: 'AVATAR', url: message.url || '' }); } catch (e) {}
        sendResponse({ ok: true });
        return true;
    }

    if (message.type === 'VK_TIMECODES_FETCH') {
        vkFetchTimecodes(message.videoId).then(function (tcs) {
            sendResponse({ ok: true, timecodes: tcs || [] });
        }).catch(function (e) {
            sendResponse({ ok: false, timecodes: [] });
        });
        return true;
    }

    if (message.type === 'VIDEO_INFO') {
        if (!sender || !sender.tab || sender.tab.id == null) return false;
        try {
            if (sender.tab.active === true) activeTabId = sender.tab.id;
            var fsState = !!(message.data && message.data.inFullscreen);
            if (fsState && sender.tab.active === true) {
                fullscreenTabId = sender.tab.id;
            } else if (fullscreenTabId === sender.tab.id) {
                // Даём show_player_ui при выходе успеть уйти в ту же вкладку.
                setTimeout(function () {
                    if (fullscreenTabId === sender.tab.id) fullscreenTabId = null;
                }, 1500);
            }
        } catch (e) {}
        try {
            if (nativePort) nativePort.postMessage({
                type: 'VIDEO_INFO',
                tabId: sender.tab.id,
                frameId: (sender.frameId != null ? sender.frameId : 0),
                data: message.data || null
            });
        } catch (e) {}
        sendResponse({ ok: true });
        return true;
    }

    return false;
});

refreshActiveTabId();
refreshBundle();
createNativePort();
browser.runtime.onInstalled.addListener(() => { refreshActiveTabId(); createNativePort(); });
if (browser.runtime.onStartup) browser.runtime.onStartup.addListener(() => createNativePort());
