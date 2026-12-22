// Ленивый адаптер Video.js.
(function () {
    'use strict';
    window.__plllayAdapters = window.__plllayAdapters || {};
    if (window.__plllayAdapters.videojs) return;
    window.__plllayAdapters.videojs = function (player) {
        const m = { ready:'ready', duration:'durationchange', time:'timeupdate', seeked:'seeked', play:'play', pause:'pause', buffer:'waiting', bufferchange:'canplay', ratechange:'ratechange', playlistitem:'loadstart' };
        return {
            getDuration() { return player.duration() || 0; },
            getPosition() { return player.currentTime() || 0; },
            getPlaybackRate() { return player.playbackRate() || 1; },
            seek(t) { player.currentTime(t); }, play() { player.play(); }, pause() { player.pause(); },
            on(e, f) { player.on(m[e] || e, f); }, off(e, f) { player.off(m[e] || e, f); }
        };
    };
})();
