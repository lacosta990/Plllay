// background.js — маршрутизатор между Android и content script
'use strict';

let nativePort = null;
let activeTabId = null;
let fullscreenTabId = null;

function closeNativePort() {
    if (!nativePort) return;
    try { nativePort.disconnect(); } catch (e) {}
    nativePort = null;
}

function createNativePort() {
    if (nativePort) return nativePort;   // не плодим порты на каждый PING
    closeNativePort();
    try {
        nativePort = browser.runtime.connectNative('browser');
        console.log('[sollor-bg] connectNative OK');

        nativePort.onMessage.addListener((message) => {
            if (!message) return;

            if (message.type === 'TOGGLE_SCRUBBER_SIDE') {
                browser.tabs.sendMessage(activeTabId, { type: 'TOGGLE_SIDE' })
                    .then(r => { try { nativePort.postMessage(r || { ok: true }); } catch (e) {} })
                    .catch(e => { try { nativePort.postMessage({ error: String(e) }); } catch (e2) {} });
                return;
            }

            if (message.type === 'RELOAD_SCRIPTS') {
                browser.tabs.sendMessage(activeTabId, { type: 'RELOAD_SCRIPTS_IN_PAGE' })
                    .then(r => { try { nativePort.postMessage(r || { ok: true }); } catch (e) {} })
                    .catch(e => { try { nativePort.postMessage({ error: String(e) }); } catch (e2) {} });
                return;
            }

            if (message.type === 'TOGGLE_VIDEO') {
                const targetTab = (message.tabId != null && message.tabId >= 0) ? message.tabId : (fullscreenTabId != null ? fullscreenTabId : activeTabId);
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

        nativePort.onDisconnect.addListener(() => { nativePort = null; });
    } catch (e) {
        nativePort = null;
    }
    return nativePort;
}

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return false;

    if (message.type === 'PING') {
        createNativePort();
        sendResponse({ ok: true });
        return true;
    }

    if (message.type === 'REGISTER_TAB') {
        if (sender && sender.tab && sender.tab.id != null) {
            activeTabId = sender.tab.id;
            console.log('[sollor-bg] REGISTER_TAB tab=' + sender.tab.id +
                        ' frame=' + (sender.frameId != null ? sender.frameId : '?'));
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

    if (message.type === 'VIDEO_INFO') {
        if (!sender || !sender.tab || sender.tab.id == null) return false;
        try {
            var fsState = !!(message.data && message.data.inFullscreen);
            if (fsState) {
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

createNativePort();
browser.runtime.onInstalled.addListener(() => createNativePort());
if (browser.runtime.onStartup) browser.runtime.onStartup.addListener(() => createNativePort());
