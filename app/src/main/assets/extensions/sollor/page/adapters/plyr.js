// Ленивый адаптер Plyr.
(function () {
    'use strict';
    window.__plllayAdapters = window.__plllayAdapters || {};
    if (window.__plllayAdapters.plyr) return;
    window.__plllayAdapters.plyr = function (plyr) {
        const media = plyr.media;
        const m = { ready:'ready', duration:'durationchange', time:'timeupdate', seeked:'seeked', play:'play', pause:'pause', buffer:'waiting', bufferchange:'canplay', ratechange:'ratechange', playlistitem:'loadstart' };
        return {
            getDuration() { return media.duration || 0; },
            getPosition() { return media.currentTime || 0; },
            getPlaybackRate() { return media.playbackRate || 1; },
            seek(t) { media.currentTime = t; }, play() { plyr.play(); }, pause() { plyr.pause(); },
            on(e, f) { plyr.on(m[e] || e, f); }, off(e, f) { plyr.off(m[e] || e, f); }
        };
    };
})();
