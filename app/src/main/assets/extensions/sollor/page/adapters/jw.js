// Ленивый адаптер JW Player.
(function () {
    'use strict';
    window.__plllayAdapters = window.__plllayAdapters || {};
    if (window.__plllayAdapters.jw) return;
    window.__plllayAdapters.jw = function (player) {
        const m = { ready:'ready', duration:'duration', time:'time', seeked:'seeked', play:'play', pause:'pause', buffer:'buffer', bufferchange:'bufferChange', ratechange:'ratechange', playlistitem:'playlistItem' };
        return {
            getDuration() { return player.getDuration() || 0; },
            getPosition() { return player.getPosition() || 0; },
            getPlaybackRate() { try { return player.getPlaybackRate() || 1; } catch (e) { return 1; } },
            seek(t) { player.seek(t); }, play() { player.play(); }, pause() { player.pause(); },
            on(e, f) { player.on(m[e] || e, f); }, off(e, f) { player.off(m[e] || e, f); }
        };
    };
})();
