(function () {
    "use strict";
    var SITE = 'https://multiplicationmaster.com/';
    function shareText() {
        var s = window.mmShare;
        if (s && s.daily) {
            var d = s.daily;
            return 'Multiplication Master daily ' + d.day + ': ' + d.score + ' points' +
                (d.stars ? ', ' + d.stars + ' star' + (d.stars > 1 ? 's' : '') : '') +
                (d.streak > 1 ? ', ' + d.streak + ' day streak' : '') + '. Same starting board for everyone today. Can you beat me?';
        }
        return s ? 'I scored ' + s.score + ' points' + (s.stars ? ' and ' + s.stars + ' star' + (s.stars > 1 ? 's' : '') : '') +
            ' on level ' + s.level + ' of Multiplication Master. Can you beat me?' :
            'Multiplication Master: a free times tables game. Build equations and beat the clock!';
    }
    function flash(btn, msg) {
        var old = btn.getAttribute('data-label') || btn.textContent;
        btn.setAttribute('data-label', old);
        btn.textContent = msg;
        setTimeout(function () { btn.textContent = old; }, 1800);
    }
    function copy(text, btn) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () { flash(btn, 'Copied'); }, function () { window.prompt('Copy this link', text); });
        } else {
            window.prompt('Copy this link', text);
        }
    }
    document.addEventListener('click', function (e) {
        var btn = e.target.closest && e.target.closest('[data-share],[data-copy-link]');
        if (!btn) return;
        e.preventDefault();
        if (btn.hasAttribute('data-copy-link')) return copy(SITE, btn);
        var text = shareText();
        if (navigator.share) {
            navigator.share({title: 'Multiplication Master', text: text, url: SITE}).catch(function () {});
        } else {
            copy(text + ' ' + SITE, btn);
        }
    });
})();
(function () {
    function cleanEl(root) {
        if (!root || root.nodeType !== 1) return;
        var chips = root.matches && root.matches('.google-anno-sc,.google-anno-skip')
            ? [root] : root.querySelectorAll('.google-anno-sc,.google-anno-skip');
        for (var i = 0; i < chips.length; i++) {
            if (chips[i].parentNode) chips[i].parentNode.removeChild(chips[i]);
        }
        var w = root.matches && root.matches('.google-anno,.google-anno-t,.google-anno-wrapper')
            ? [root] : root.querySelectorAll('.google-anno,.google-anno-t,.google-anno-wrapper');
        for (var j = 0; j < w.length; j++) {
            var el = w[j], p = el.parentNode;
            if (!p) continue;
            while (el.firstChild) p.insertBefore(el.firstChild, el);
            p.removeChild(el);
        }
    }
    var pending = false;
    new MutationObserver(function (records) {
        for (var r = 0; r < records.length; r++) {
            var added = records[r].addedNodes;
            for (var n = 0; n < added.length; n++) {
                var node = added[n];
                if (node.nodeType !== 1) continue;
                var cls = node.className;
                if (typeof cls === 'string' && cls.indexOf('google-anno') !== -1) {
                    cleanEl(node);
                } else if (!pending && node.firstElementChild && node.closest && !node.closest('.mm-background')) {
                    pending = true;
                    setTimeout(function () { pending = false; cleanEl(document.body); }, 60);
                }
            }
        }
    }).observe(document.documentElement, {childList: true, subtree: true});
    cleanEl(document.body || document.documentElement);
})();
