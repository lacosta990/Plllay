// pin-meta.js — только поиск аватарки для Пина.
(function () {
    'use strict';
    if (window !== window.top) return;
    let last = '';
    function log(msg) {
        try {
            if (window.Sollor && typeof window.Sollor.log === 'function') {
                window.Sollor.log('avatar', msg);
            } else {
                console.log('[PlllayPin] ' + msg);
            }
        } catch (e) {}
    }
    function pickAvatar() {
        try {
            const el = document.querySelector('[id^="community_avatar_"] img') ||
                       document.querySelector('img[elementtiming="HET_community_avatar"]');
            if (el && el.src) return el.src;
            const meta = document.querySelector('meta[property="og:image"], meta[name="og:image"], meta[property="twitter:image"], meta[name="twitter:image"]');
            if (meta && meta.content) return meta.content;
            // SPA-версии ВК (m.vk.ru): аватарка — квадратная картинка vkuserphoto
            // в верхней части страницы; берём самую крупную подходящую.
            let best = null, bestArea = 0;
            const imgs = document.querySelectorAll('img[src*="vkuserphoto"], img[src*="userphoto"], img[src*="sun9"], img[src*="sun"]');
            for (let i = 0; i < imgs.length; i++) {
                const im = imgs[i];
                const r = im.getBoundingClientRect();
                if (r.width < 40 || r.height < 40) continue;
                if (r.top > window.innerHeight * 0.75) continue;
                const ar = r.width / r.height;
                if (ar < 0.75 || ar > 1.33) continue;
                const area = r.width * r.height;
                if (area > bestArea) { bestArea = area; best = im; }
            }
            if (best && best.src) return best.src;
        } catch (e) {}
        return '';
    }
    function tick() {
        const u = pickAvatar();
        if (u && u !== last) {
            last = u;
            log('found ' + u.slice(0, 120));
            document.dispatchEvent(new CustomEvent('sollor-avatar', { detail: { url: u } }));
        }
    }
    tick();
    setInterval(tick, 1500);
})();
