// orientation.js — только детекция ориентации для fallback, без UI/плеера.
(function () {
    'use strict';
    if (window.__sollorOrientProbeInstalled) return;
    window.__sollorOrientProbeInstalled = true;

    var probe = window.__sollorOrientProbe = {
        lockCalls: 0, accepted: 0, rejected: 0, calls: [], lastTarget: '', lastResult: '', lastRejected: '',
        fullscreen: false, videoW: 0, videoH: 0, result: '', timer: 0, seq: 0
    };

    function oLog(msg) {
        try { console.log('[SollorOrient] ' + msg); } catch (e) {}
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

    function readVideo() {
        try {
            var fe = document.fullscreenElement || document.webkitFullscreenElement;
            var v = fe ? findVideoIn(fe) : null;
            if (!v) v = findVideoIn(document);
            if (v) {
                probe.videoW = Number(v.videoWidth) || 0;
                probe.videoH = Number(v.videoHeight) || 0;
            }
            return v;
        } catch (e) { return null; }
    }

    function recordCall(source, target) {
        probe.lockCalls++;
        probe.lastTarget = String(target);
        probe.calls.push({ source: source, target: String(target), t: Date.now() });
        if (probe.calls.length > 20) probe.calls.shift();
        if (document.fullscreenElement || document.webkitFullscreenElement) probe.result = 'site';
        oLog('lock call source=' + source + ' target=' + target +
            ' fullscreen=' + !!(document.fullscreenElement || document.webkitFullscreenElement));
    }

    function wrapPromise(p, target) {
        try {
            if (p && typeof p.then === 'function') {
                p.then(function () {
                    probe.accepted++;
                    probe.lastResult = 'ok';
                    oLog('lock result ok target=' + target);
                }, function (e) {
                    probe.rejected++;
                    probe.lastResult = 'rejected';
                    probe.lastRejected = String((e && (e.name || e.message)) || e);
                    oLog('lock result rejected target=' + target + ' err=' + probe.lastRejected);
                });
            }
        } catch (e) {}
        return p;
    }

    try {
        var so = screen.orientation;
        if (so) {
            var proto = Object.getPrototypeOf(so);
            var d = proto && Object.getOwnPropertyDescriptor(proto, 'lock');
            if (d && typeof d.value === 'function') {
                var origLock = d.value;
                var wrappedLock = function (target) {
                    recordCall('screen.orientation.lock', target);
                    var p;
                    try { p = origLock.apply(this, arguments); }
                    catch (e) {
                        probe.lastResult = 'thrown';
                        probe.lastRejected = String(e);
                        oLog('lock result thrown target=' + target + ' err=' + e);
                        throw e;
                    }
                    return wrapPromise(p, target);
                };
                try {
                    Object.defineProperty(proto, 'lock', {
                        configurable: true, enumerable: d.enumerable, writable: true, value: wrappedLock
                    });
                } catch (e1) {
                    try { so.lock = wrappedLock; } catch (e2) {}
                }
            }
        }
        var legacy = ['mozLockOrientation', 'mozUnlockOrientation', 'lockOrientation'];
        legacy.forEach(function (name) {
            try {
                var fn = screen[name];
                if (typeof fn !== 'function') return;
                screen[name] = function (target) {
                    if (name.indexOf('Unlock') < 0) recordCall('screen.' + name, target);
                    var p = fn.apply(screen, arguments);
                    if (typeof p !== 'undefined') return wrapPromise(p, target);
                    return p;
                };
            } catch (e) {}
        });
    } catch (e) { oLog('install error ' + e); }

    function onFullscreen() {
        var fe = document.fullscreenElement || document.webkitFullscreenElement;
        probe.fullscreen = !!fe;
        var seq = ++probe.seq;
        if (probe.timer) { clearTimeout(probe.timer); probe.timer = 0; }
        if (!fe) {
            probe.result = 'exit';
            oLog('fullscreen false');
            return;
        }
        var before = probe.lockCalls;
        probe.result = 'waiting';
        var v = readVideo();
        oLog('fullscreen true video=' + (v ? 'yes' : 'no') +
            ' size=' + probe.videoW + 'x' + probe.videoH + ' lockCallsBefore=' + before);
        probe.timer = setTimeout(function () {
            if (seq !== probe.seq) return;
            readVideo();
            if (probe.result !== 'site') {
                probe.result = (probe.lockCalls > before) ? 'site' : 'none';
            }
            oLog('probe result id=' + seq + ' result=' + probe.result +
                ' newLockCalls=' + (probe.lockCalls - before) +
                ' video=' + probe.videoW + 'x' + probe.videoH +
                ' target=' + (probe.lastTarget || '-'));
        }, 300);
    }

    document.addEventListener('fullscreenchange', onFullscreen, true);
    document.addEventListener('webkitfullscreenchange', onFullscreen, true);
    document.addEventListener('loadedmetadata', function () {
        readVideo();
        oLog('metadata size=' + probe.videoW + 'x' + probe.videoH);
    }, true);
    window.addEventListener('resize', function () {
        if (!document.fullscreenElement && !document.webkitFullscreenElement) return;
        readVideo();
        oLog('resize size=' + probe.videoW + 'x' + probe.videoH +
            ' vp=' + window.innerWidth + 'x' + window.innerHeight);
    }, true);
    try {
        if (screen.orientation && screen.orientation.addEventListener) {
            screen.orientation.addEventListener('change', function () {
                oLog('orientation change type=' + screen.orientation.type +
                    ' angle=' + screen.orientation.angle);
            });
        }
    } catch (e) {}
    window.addEventListener('orientationchange', function () {
        oLog('orientationchange vp=' + window.innerWidth + 'x' + window.innerHeight);
    });
})();
