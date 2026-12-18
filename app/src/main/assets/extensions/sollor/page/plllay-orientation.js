// plllay-orientation.js — исполняем запрос сайта screen.orientation.lock/unlock.
// GeckoView не реализует screen.orientation.lock (Promise отклоняется
// NotSupportedError), поэтому запрос сайта пробрасываем в натив.
(function () {
    'use strict';
    if (window.__plllayOrientation) return;
    window.__plllayOrientation = '1';

    function post(action, orientation) {
        try {
            document.dispatchEvent(new CustomEvent('plllay-orientation', {
                detail: { action: action, orientation: orientation || '' }
            }));
        } catch (e) {}
    }

    function install() {
        try {
            var so = screen.orientation;
            if (!so || !so.lock || so.__plllayWrapped) return;
            so.__plllayWrapped = true;
            var origLock = so.lock.bind(so);
            var origUnlock = so.unlock ? so.unlock.bind(so) : null;
            so.lock = function (name) {
                post('lock', name);
                try {
                    var p = origLock(name);
                    if (p && p.catch) p.catch(function () {});
                } catch (e) {}
                // Сайт считает, что lock сработал (реальную ориентацию ставит натив)
                try { return Promise.resolve(); } catch (e) { return undefined; }
            };
            so.unlock = function () {
                post('unlock', '');
                try { if (origUnlock) origUnlock(); } catch (e) {}
                try { return Promise.resolve(); } catch (e) { return undefined; }
            };
            try { console.log('[plllay] orientation bridge installed'); } catch (e) {}
        } catch (e) {}
    }

    install();
    // Если страница переопределила объект позже — повторим
    setInterval(install, 2000);
})();
