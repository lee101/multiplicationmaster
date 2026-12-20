/* Times Tables Trainer: adaptive spaced-repetition times tables practice.
 * Dependency free. Progress lives in localStorage so it works without accounts.
 * Mount: <div id="tt-app" data-table="7"></div>  (data-table 0 = hub)
 */
(function () {
  'use strict';
  var KEY = 'mm_tt_v1';
  var ROUND_LEN = 10;
  var MAX_B = 5;
  var FAST_MS = 4000;
  var JOIN_PCT = 40;
  var SPRINT_MS = 60000;
  var DAILY_GOAL = 3;
  var DAILY_BONUS = 10;
  var FREEZE_COST = 30;
  var FREEZE_MAX = 2;
  var GOLD_PCT = 90;
  // Order to introduce multipliers within a table: easy anchors first.
  var INTRO = [1, 2, 10, 5, 3, 4, 11, 6, 9, 8, 7, 12];
  var NAMES = ['', 'Uno', 'Twiggle', 'Trixie', 'Quaddle', 'Fivo', 'Hexie', 'Lucky', 'Octo', 'Nina', 'Tenzo', 'Elvo', 'Dozy'];
  var S = (window.STATIC_URL || '') + '/static/img/numberlings/';

  var app = document.getElementById('tt-app');
  if (!app) return;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- storage ----------
  function blank() { return { v: 1, facts: {}, coins: 0, days: {}, streak: { last: '', count: 0, best: 0 }, mode: 'auto', mute: false, rounds: 0 }; }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.v === 1) { var b = blank(); for (var k in b) if (!(k in s)) s[k] = b[k]; return s; }
    } catch (e) {}
    return blank();
  }
  var st = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }

  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dayDiff(a, b) { return Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5); }

  // ---------- facts & mastery ----------
  function key(a, b) { return Math.min(a, b) + 'x' + Math.max(a, b); }
  function fact(a, b) { return st.facts[key(a, b)] || { b: 0, n: 0, c: 0, w: 0, t: 0, ms: 0 }; }
  function tableFacts(t) { var out = []; for (var k = 1; k <= 12; k++) out.push([t, k]); return out; }
  function mastery(t) {
    var sum = 0; tableFacts(t).forEach(function (f) { sum += fact(f[0], f[1]).b; });
    return Math.round(100 * sum / (12 * MAX_B));
  }
  function joined(t) { return mastery(t) >= JOIN_PCT || !!(st.joined && st.joined[t]); }
  function record(a, b, ok, ms) {
    var k = key(a, b), f = st.facts[k] || { b: 0, n: 0, c: 0, w: 0, t: 0, ms: 0 };
    var fast = ms < FAST_MS;
    if (ok) {
      if (f.n === 0 && fast) f.b = 2;
      else if (fast || f.b < 2) f.b = Math.min(MAX_B, f.b + 1);
      f.c++;
    } else {
      f.b = Math.max(0, Math.min(f.b - 2, 1));
      f.w++;
    }
    f.ms = f.n ? Math.round(f.ms * 0.7 + ms * 0.3) : ms;
    f.n++; f.t = Date.now();
    st.facts[k] = f;
    var d = today(), day = st.days[d] || { q: 0, c: 0, ms: 0 };
    day.q++; if (ok) day.c++; day.ms += Math.min(ms, 30000);
    st.days[d] = day;
    if (st.streak.last !== d) {
      var gap = st.streak.last ? dayDiff(st.streak.last, d) : 0;
      var fr = st.freezes || 0;
      if (gap === 1) st.streak.count++;
      else if (gap > 1 && fr >= gap - 1) { st.freezes = fr - (gap - 1); st.streak.count++; st.streak.saved = d; }
      else st.streak.count = 1;
      st.streak.last = d;
      st.streak.best = Math.max(st.streak.best || 0, st.streak.count);
    }
  }

  // ---------- question selection ----------
  function pickRound(tables) {
    var cands = [];
    tables.forEach(function (t) { tableFacts(t).forEach(function (f) { cands.push(f); }); });
    var newAllowed = 4, chosen = [], used = {};
    // Unseen facts are introduced in a friendly order, a few per round.
    var unseen = cands.filter(function (f) { return fact(f[0], f[1]).n === 0; });
    unseen.sort(function (x, y) { return INTRO.indexOf(x[1]) - INTRO.indexOf(y[1]) || x[0] - y[0]; });
    var seen = cands.filter(function (f) { return fact(f[0], f[1]).n > 0; });
    if (!seen.length) newAllowed = 6;
    unseen.slice(0, newAllowed).forEach(function (f) { chosen.push(f); used[f[0] + 'x' + f[1]] = 1; });
    var now = Date.now();
    function weight(f) {
      var x = fact(f[0], f[1]);
      var w = Math.pow(MAX_B + 1 - x.b, 2);
      var ageH = (now - x.t) / 36e5;
      if (x.b >= 4 && ageH < 12) w *= 0.3; // recently mastered: rest it
      if (x.w > x.c) w *= 1.5;
      return w;
    }
    var pool = seen.slice();
    while (chosen.length < ROUND_LEN && pool.length) {
      var tot = 0; pool.forEach(function (f) { tot += weight(f); });
      var r = Math.random() * tot, i = 0;
      for (; i < pool.length - 1; i++) { r -= weight(pool[i]); if (r <= 0) break; }
      chosen.push(pool[i]); used[pool[i][0] + 'x' + pool[i][1]] = 1; pool.splice(i, 1);
    }
    // Still short (few tables / few seen): top up with more unseen then repeats.
    unseen.forEach(function (f) { if (chosen.length < ROUND_LEN && !used[f[0] + 'x' + f[1]]) chosen.push(f); });
    while (chosen.length < ROUND_LEN) chosen.push(cands[Math.floor(Math.random() * cands.length)]);
    shuffle(chosen);
    return chosen.map(function (f) {
      var q = Math.random() < 0.5 ? [f[0], f[1]] : [f[1], f[0]];
      // Well-known facts are sometimes asked backwards as division (56 ÷ 7) to link the two.
      if (q[0] > 1 && fact(f[0], f[1]).b >= 3 && Math.random() < 0.3) q.push('d');
      return q;
    });
  }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function divChoices(a, b) {
    var set = {}, out = [b]; set[b] = 1;
    shuffle([b + 1, b - 1, b + 2, b - 2, a, b + 10]).forEach(function (o) { if (out.length < 4 && o > 0 && !set[o]) { set[o] = 1; out.push(o); } });
    var n = 3; while (out.length < 4) { if (!set[b + n]) { set[b + n] = 1; out.push(b + n); } n++; }
    return shuffle(out);
  }
  function choices(a, b) {
    var ans = a * b, set = {}, out = [ans]; set[ans] = 1;
    var opts = shuffle([a * (b + 1), a * (b - 1), (a + 1) * b, (a - 1) * b, a + b, ans + 10, ans - 10, ans + 1, ans - 1, ans + 2]);
    for (var i = 0; i < opts.length && out.length < 4; i++) { var o = opts[i]; if (o > 0 && !set[o]) { set[o] = 1; out.push(o); } }
    var n = 2; while (out.length < 4) { if (!set[ans + n]) { set[ans + n] = 1; out.push(ans + n); } n++; }
    return shuffle(out);
  }

  // ---------- sound (WebAudio, no downloads) ----------
  var actx;
  function tone(freqs, dur, type) {
    if (st.mute) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var t0 = actx.currentTime;
      freqs.forEach(function (f, i) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = type || 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + i * dur);
        g.gain.exponentialRampToValueAtTime(0.18, t0 + i * dur + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + (i + 1) * dur + 0.05);
        o.connect(g); g.connect(actx.destination);
        o.start(t0 + i * dur); o.stop(t0 + (i + 1) * dur + 0.08);
      });
    } catch (e) {}
  }
  var sfx = {
    ok: function () { tone([660, 880], 0.08, 'triangle'); },
    fast: function () { tone([660, 880, 1175], 0.07, 'triangle'); },
    bad: function () { tone([220, 180], 0.12, 'sine'); },
    win: function () { tone([523, 659, 784, 1047], 0.11, 'triangle'); }
  };

  // ---------- helpers ----------
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function track(ev, props) { try { window.th && window.th('track', ev, props || {}); } catch (e) {} }
  function img(t, cls, locked, lazy) {
    return '<img class="' + (cls || '') + (locked ? ' tt-locked' : '') + '" src="' + S + 'n' + t + '.webp" alt="' +
      (locked ? 'Locked Numberling' : NAMES[t] + ' the ' + t + ' Numberling') + '" width="256" height="256"' + (lazy ? ' loading="lazy"' : '') + '>';
  }
  function ring(pct) {
    var r = 16, c = 2 * Math.PI * r;
    return '<svg class="tt-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="' + r + '" class="tt-ring__bg"/>' +
      '<circle cx="20" cy="20" r="' + r + '" class="tt-ring__fg" stroke-dasharray="' + (c * pct / 100).toFixed(1) + ' ' + c.toFixed(1) + '"/></svg>';
  }
  function live(msg) { var el = document.getElementById('tt-live'); if (el) el.textContent = msg; }
  function totals() {
    var q = 0, c = 0, ms = 0, days = 0;
    for (var d in st.days) { q += st.days[d].q; c += st.days[d].c; ms += st.days[d].ms; days++; }
    return { q: q, c: c, ms: ms, days: days };
  }
  function streakNow() {
    if (!st.streak.last) return 0;
    var gap = dayDiff(st.streak.last, today());
    return gap <= 1 || (st.freezes || 0) >= gap - 1 ? st.streak.count : 0;
  }
  function shopHtml() {
    var fr = st.freezes || 0, can = st.coins >= FREEZE_COST && fr < FREEZE_MAX;
    return '<div class="tt-shop"><span class="tt-shop__item">🧊 <b>Streak freeze</b> <small>keeps your 🔥 streak safe if you miss a day · you have ' + fr + '/' + FREEZE_MAX + '</small></span>' +
      '<button class="tt-btn tt-btn--buy" data-act="buy-freeze"' + (can ? '' : ' disabled') + '>' + FREEZE_COST + ' 🪙</button></div>';
  }
  function buyFreeze() {
    if (st.coins < FREEZE_COST || (st.freezes || 0) >= FREEZE_MAX) return;
    st.coins -= FREEZE_COST; st.freezes = (st.freezes || 0) + 1; save();
    track('tt_buy_freeze', { freezes: st.freezes });
    sfx.win(); live('Streak freeze bought.');
    hub();
  }

  // ---------- views ----------
  var preset = parseInt(app.getAttribute('data-table'), 10) || 0;

  function hub() {
    setPlaying(false);
    var tot = totals(), sk = streakNow();
    var h = '<div class="tt-hub">';
    h += '<div class="tt-stats" role="list">' +
      '<span role="listitem" class="tt-chip" title="Coins">🪙 <b>' + st.coins + '</b></span>' +
      '<span role="listitem" class="tt-chip" title="Days in a row">🔥 <b>' + sk + '</b> day' + (sk === 1 ? '' : 's') + ((st.freezes || 0) ? ' 🧊' + st.freezes : '') + '</span>' +
      '<span role="listitem" class="tt-chip" title="Numberlings found">⭐ <b>' + countJoined() + '</b>/12</span>' +
      '<span role="listitem" class="tt-chip' + (roundsToday() >= DAILY_GOAL ? ' tt-chip--done' : '') + '" title="Daily goal: ' + DAILY_GOAL + ' rounds">🎯 <b>' + Math.min(roundsToday(), DAILY_GOAL) + '</b>/' + DAILY_GOAL + ' today</span>' +
      '</div>';
    h += '<p class="tt-story">The <b>Numberlings</b> are hiding! Practise a times table to make friends with its Numberling. ' +
      'Get answers right <i>and</i> fast to fill its ring.</p>';
    h += '<div class="tt-actions tt-actions--row"><button class="tt-btn tt-btn--go tt-btn--xl" data-act="mixed">▶ Smart practice<small>picks the facts you need</small></button>' +
      '<button class="tt-btn tt-btn--sprint tt-btn--xl" data-act="sprint">⚡ 60s Sprint<small>' + (bestFor('mix') ? 'best: ' + bestFor('mix') : 'how many can you get?') + '</small></button></div>';
    h += '<h2 class="tt-h2">Choose a times table</h2><div class="tt-grid">';
    for (var t = 1; t <= 12; t++) {
      var m = mastery(t), j = joined(t);
      h += '<button class="tt-card' + (j ? ' tt-card--joined' : '') + (m >= GOLD_PCT ? ' tt-card--gold' : '') + '" data-table="' + t + '" aria-label="' +
        t + ' times table, ' + m + ' percent mastered">' +
        '<span class="tt-card__art">' + img(t, 'tt-card__img', !j, t > 6) + '</span>' +
        '<span class="tt-card__label">' + t + '×</span>' + ring(m) + '</button>';
    }
    h += '</div>';
    h += '<div class="tt-actions tt-actions--row"><button class="tt-btn" data-act="report">📊 Progress report</button>' +
      '<button class="tt-btn" data-act="settings">⚙️ Settings</button></div>';
    h += '<h2 class="tt-h2">Shop</h2>' + shopHtml();
    if (tot.q) h += '<p class="tt-muted">' + tot.q + ' questions answered · ' + Math.round(100 * tot.c / tot.q) + '% correct</p>';
    h += '</div>';
    app.innerHTML = h;
    app.querySelector('[data-act=mixed]').onclick = function () { play(smartTables()); };
    app.querySelector('[data-act=sprint]').onclick = function () { sprint(sprintTables(), 'mix'); };
    app.querySelector('[data-act=report]').onclick = report;
    app.querySelector('[data-act=settings]').onclick = settings;
    app.querySelector('[data-act=buy-freeze]').onclick = buyFreeze;
    [].forEach.call(app.querySelectorAll('.tt-card'), function (b) {
      b.onclick = function () { play([+b.getAttribute('data-table')]); };
    });
  }
  function roundsToday() { var d = st.days[today()]; return (d && d.r) || 0; }
  function bestFor(k) { return (st.best && st.best[k]) || 0; }
  function sprintTables() {
    // Sprint across tables the child has started; fall back to the easy anchors.
    var out = []; for (var t = 1; t <= 12; t++) if (mastery(t) > 0) out.push(t);
    return out.length ? out : [2, 5, 10];
  }
  function countJoined() { var n = 0; for (var t = 1; t <= 12; t++) if (joined(t)) n++; return n; }
  function smartTables() {
    // Tables being learned (started, not mastered) plus the next unstarted one in a sensible order.
    var order = [2, 10, 5, 3, 4, 11, 6, 9, 8, 7, 12, 1], out = [];
    order.forEach(function (t) { var m = mastery(t); if (m > 0 && m < GOLD_PCT) out.push(t); });
    var next = order.filter(function (t) { return mastery(t) === 0; })[0];
    if (next && out.length < 3) out.push(next);
    if (!out.length) out = order.slice();
    return out;
  }

  function startScreen(t) {
    setPlaying(false);
    var m = mastery(t), j = joined(t);
    var h = '<div class="tt-start">' + img(t, 'tt-hero', !j) +
      '<h2 class="tt-h2">' + t + ' times table</h2>' +
      '<p class="tt-story">' + (j ? NAMES[t] + ' is your friend! Keep practising to make ' + NAMES[t] + ' gold.' :
        'A shy Numberling lives in the ' + t + ' times table. Fill the ring to ' + JOIN_PCT + '% to make friends.') + '</p>' +
      '<div class="tt-bar" role="progressbar" aria-valuenow="' + m + '" aria-valuemin="0" aria-valuemax="100" aria-label="Mastery"><span style="width:' + m + '%"></span></div>' +
      '<p class="tt-muted">' + m + '% mastered</p>' +
      '<div class="tt-actions"><button class="tt-btn tt-btn--go tt-btn--xl" data-act="go">▶ Start ' + t + '× practice</button></div>' +
      '<div class="tt-actions tt-actions--row"><button class="tt-btn tt-btn--sprint" data-act="sprint">⚡ 60s Sprint' + (bestFor(t) ? ' (best ' + bestFor(t) + ')' : '') + '</button>' +
      '<button class="tt-btn" data-act="hub">All tables</button><button class="tt-btn" data-act="report">📊 Progress</button></div>' +
      '</div>';
    app.innerHTML = h;
    app.querySelector('[data-act=go]').onclick = function () { play([t]); };
    app.querySelector('[data-act=sprint]').onclick = function () { sprint([t], t); };
    app.querySelector('[data-act=hub]').onclick = hub;
    app.querySelector('[data-act=report]').onclick = report;
  }

  // ---------- play ----------
  var round;
  function play(tables) {
    round = { tables: tables, qs: pickRound(tables), i: 0, ok: 0, coins: 0, inRow: 0, bestRow: 0, before: {}, retried: {} };
    tables.forEach(function (t) { round.before[t] = { m: mastery(t), j: joined(t) }; });
    track('tt_round_start', { tables: tables.join(','), rounds: st.rounds });
    ask();
  }
  var sprintTimer = null;
  function stopSprint() { if (sprintTimer) { clearInterval(sprintTimer); sprintTimer = null; } }
  function sprint(tables, bestKey) {
    var qs = [];
    while (qs.length < 80) qs = qs.concat(pickRound(tables));
    round = { tables: tables, qs: qs, i: 0, ok: 0, coins: 0, inRow: 0, bestRow: 0, before: {}, retried: {}, sprint: true, bestKey: bestKey, end: Date.now() + SPRINT_MS };
    tables.forEach(function (t) { round.before[t] = { m: mastery(t), j: joined(t) }; });
    track('tt_sprint_start', { tables: tables.join(',') });
    stopSprint();
    sprintTimer = setInterval(function () {
      var left = round.end - Date.now();
      var bar = app.querySelector('.tt-bar--time span'), sec = app.querySelector('.tt-time');
      if (bar) bar.style.width = Math.max(0, 100 * left / SPRINT_MS) + '%';
      if (sec) sec.textContent = Math.max(0, Math.ceil(left / 1000)) + 's';
      if (left <= 0) { stopSprint(); finish(); }
    }, 200);
    ask();
  }
  function modeFor(a, b) {
    if (round && round.sprint) return 'keypad' === st.mode || fact(a, b).b >= 3 ? 'keypad' : 'choices';
    if (st.mode === 'choices' || st.mode === 'keypad') return st.mode;
    return fact(a, b).b >= 2 ? 'keypad' : 'choices';
  }
  function header() {
    var pct = Math.round(100 * round.i / round.qs.length);
    var left = round.sprint ? Math.max(0, round.end - Date.now()) : 0;
    return '<div class="tt-top"><button class="tt-icon" data-act="quit" aria-label="Stop and go back">✕</button>' +
      (round.sprint ? '<span class="tt-time" aria-hidden="true">' + Math.ceil(left / 1000) + 's</span><div class="tt-bar tt-bar--thin tt-bar--time" aria-hidden="true"><span style="width:' + (100 * left / SPRINT_MS) + '%"></span></div>' +
        '<span class="tt-chip">✅ <b>' + round.ok + '</b></span>' :
      '<div class="tt-bar tt-bar--thin" aria-hidden="true"><span style="width:' + pct + '%"></span></div>') +
      (round.sprint ? '' : '<span class="tt-chip">🪙 <b>' + (st.coins) + '</b></span>') +
      '<button class="tt-icon" data-act="mute" aria-label="' + (st.mute ? 'Sound on' : 'Sound off') + '">' + (st.mute ? '🔇' : '🔊') + '</button></div>';
  }
  function setPlaying(on) { document.body.classList.toggle('tt-playing', !!on); }
  function ask() {
    setPlaying(true);
    if (round.sprint && Date.now() >= round.end) return;
    if (round.i >= round.qs.length) return finish();
    var q = round.qs[round.i], a = q[0], b = q[1], mode = modeFor(a, b), div = q[2] === 'd', target = div ? b : a * b;
    var h = header() + '<div class="tt-q">' +
      '<div class="tt-row">' + (round.inRow >= 3 ? '<span class="tt-fire">🔥 ' + round.inRow + ' in a row!</span>' : '&nbsp;') +
      img(buddyFor(a, b), 'tt-buddy', !joined(buddyFor(a, b))) + '</div>' +
      '<div class="tt-eq" aria-hidden="true">' + (div ? '<span>' + a * b + '</span><span class="tt-op">÷</span><span>' + a + '</span>' :
        '<span>' + a + '</span><span class="tt-op">×</span><span>' + b + '</span>') + '<span class="tt-op">=</span>' +
      '<span class="tt-ans" id="tt-ans">?</span></div>' +
      '<div class="tt-input">';
    if (mode === 'choices') {
      h += '<div class="tt-choices">' + (div ? divChoices(a, b) : choices(a, b)).map(function (c) { return '<button class="tt-choice" data-v="' + c + '">' + c + '</button>'; }).join('') + '</div>';
    } else {
      h += '<div class="tt-pad">';
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 'del', 0, 'ok'].forEach(function (k) {
        var lab = k === 'del' ? '⌫' : k === 'ok' ? '✓' : k;
        h += '<button class="tt-key' + (k === 'ok' ? ' tt-key--ok' : k === 'del' ? ' tt-key--del' : '') + '" data-k="' + k + '" aria-label="' +
          (k === 'del' ? 'Delete' : k === 'ok' ? 'Check answer' : k) + '">' + lab + '</button>';
      });
      h += '</div>';
    }
    h += '</div></div>';
    app.innerHTML = h;
    live(div ? 'What is ' + a * b + ' divided by ' + a + '?' : 'What is ' + a + ' times ' + b + '?');
    bindTop();
    var t0 = Date.now(), done = false, typed = '';
    var ansEl = document.getElementById('tt-ans');
    function submit(v) {
      if (done) return; done = true;
      var ms = Date.now() - t0, ok = v === target;
      answer(a, b, v, ok, ms, div);
    }
    if (mode === 'choices') {
      [].forEach.call(app.querySelectorAll('.tt-choice'), function (btn) {
        btn.onclick = function () {
          var v = +btn.getAttribute('data-v');
          btn.classList.add(v === target ? 'is-ok' : 'is-bad');
          submit(v);
        };
      });
    } else {
      var maxLen = String(target).length + 1;
      var press = function (k) {
        if (done) return;
        if (k === 'del') typed = typed.slice(0, -1);
        else if (k === 'ok') { if (typed) submit(+typed); return; }
        else if (typed.length < maxLen) typed += k;
        ansEl.textContent = typed || '?';
        ansEl.classList.toggle('is-typing', !!typed);
        // Auto-submit once enough digits are typed and they match the answer length.
        if (typed.length === String(target).length && +typed === target) setTimeout(function () { submit(+typed); }, 120);
      };
      [].forEach.call(app.querySelectorAll('.tt-key'), function (btn) {
        btn.onclick = function () { press(btn.getAttribute('data-k')); };
      });
      keyHandler = function (e) {
        if (e.key >= '0' && e.key <= '9') press(e.key);
        else if (e.key === 'Backspace') press('del');
        else if (e.key === 'Enter') press('ok');
        else return;
        e.preventDefault();
      };
    }
    if (mode === 'choices') {
      keyHandler = function (e) {
        var n = +e.key; var btns = app.querySelectorAll('.tt-choice');
        if (n >= 1 && n <= btns.length) { btns[n - 1].click(); e.preventDefault(); }
      };
    }
  }
  var keyHandler = null;
  function buddyFor(a, b) { return round.tables.indexOf(a) >= 0 ? a : round.tables.indexOf(b) >= 0 ? b : Math.max(a, b); }
  function buddyMood(cls) { var el = app.querySelector('.tt-buddy'); if (el) el.classList.add(cls); }
  document.addEventListener('keydown', function (e) { if (keyHandler && !e.metaKey && !e.ctrlKey) keyHandler(e); });

  function bindTop() {
    var q = app.querySelector('[data-act=quit]');
    if (q) q.onclick = function () { stopSprint(); keyHandler = null; preset ? startScreen(preset) : hub(); };
    var m = app.querySelector('[data-act=mute]');
    if (m) m.onclick = function () { st.mute = !st.mute; save(); m.textContent = st.mute ? '🔇' : '🔊'; };
  }

  function answer(a, b, v, ok, ms, div) {
    var target = div ? b : a * b, said = div ? a * b + ' divided by ' + a + ' is ' + b : a + ' times ' + b + ' is ' + a * b;
    keyHandler = null;
    record(a, b, ok, ms);
    var ansEl = document.getElementById('tt-ans');
    var eq = app.querySelector('.tt-eq');
    if (ok) {
      var fast = ms < FAST_MS, gain = fast ? 2 : 1;
      round.ok++; round.inRow++; round.bestRow = Math.max(round.bestRow, round.inRow);
      round.coins += gain; st.coins += gain;
      save();
      ansEl.textContent = target; ansEl.classList.add('is-ok');
      eq.classList.add('tt-pop');
      floatText((fast ? '⚡ +' : '+') + gain + ' 🪙');
      (fast ? sfx.fast : sfx.ok)();
      buddyMood('tt-buddy--happy');
      live('Correct! ' + said + '.');
      round.i++;
      setTimeout(ask, round.sprint ? 250 : reduceMotion ? 350 : 750);
    } else {
      round.inRow = 0;
      save();
      sfx.bad();
      buddyMood('tt-buddy--sad');
      ansEl.textContent = target; ansEl.classList.add('is-bad');
      eq.classList.add('tt-shake');
      // Re-ask this fact later in the round (once).
      var k = key(a, b);
      if (!round.retried[k]) {
        round.retried[k] = 1;
        var pos = Math.min(round.qs.length, round.i + 3);
        round.qs.splice(pos, 0, [b, a]);
      }
      round.i++;
      if (round.sprint) { live('The answer is ' + target + '.'); setTimeout(ask, 900); return; }
      teach(a, b, v, div);
    }
  }

  function teach(a, b, v, div) {
    // Visual explanation: an array of a rows by b dots, plus skip counting.
    var rows = '', skip = [];
    for (var r = 0; r < a; r++) {
      rows += '<div class="tt-dots__row">';
      for (var c = 0; c < b; c++) rows += '<i></i>';
      rows += '<span class="tt-dots__n">' + (b * (r + 1)) + '</span></div>';
      skip.push(b * (r + 1));
    }
    var box = document.createElement('div');
    box.className = 'tt-teach';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'How to work it out');
    box.innerHTML = '<p class="tt-teach__title">' + (v === undefined ? '' : 'Not quite! ') + (div ? a * b + ' ÷ ' + a + ' = <b>' + b + '</b>' : a + ' × ' + b + ' = <b>' + a * b + '</b>') + '</p>' +
      (div ? '<p class="tt-teach__skip">Because ' + a + ' × ' + b + ' = ' + a * b + ': share ' + a * b + ' dots into ' + a + ' rows and each row gets ' + b + '.</p>' : '') +
      '<div class="tt-dots" aria-hidden="true">' + rows + '</div>' +
      '<p class="tt-teach__skip">' + a + ' rows of ' + b + ': count by ' + b + 's → ' + skip.join(', ') + '</p>' +
      tipFor(a, b) +
      '<button class="tt-btn tt-btn--go" data-act="next">Got it →</button>';
    app.querySelector('.tt-input').innerHTML = '';
    app.querySelector('.tt-input').appendChild(box);
    live('Not quite. ' + (div ? a * b + ' divided by ' + a + ' is ' + b : a + ' times ' + b + ' is ' + a * b) + '.');
    var nb = box.querySelector('[data-act=next]');
    nb.focus();
    nb.onclick = ask;
    keyHandler = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ask(); } };
  }
  function tipFor(a, b) {
    var x = Math.max(a, b), y = Math.min(a, b), t = '';
    if (y === 9 || x === 9) { var o = x === 9 ? y : x; t = '9 trick: ' + o + ' × 10 = ' + o * 10 + ', take away ' + o + ' → ' + o * 9 + '.'; }
    else if (y === 5 || x === 5) { var o5 = x === 5 ? y : x; t = '5 trick: half of ' + o5 + ' × 10 (' + o5 * 10 + ') is ' + o5 * 5 + '.'; }
    else if (y === 2 || x === 2) t = '× 2 is a double: ' + (x === 2 ? y : x) + ' + ' + (x === 2 ? y : x) + '.';
    else if (y === 4 || x === 4) { var o4 = x === 4 ? y : x; t = '4 trick: double, then double again: ' + o4 + ' → ' + o4 * 2 + ' → ' + o4 * 4 + '.'; }
    else if (y === 11 || x === 11) { var o11 = x === 11 ? y : x; t = '11 trick: ' + o11 + ' × 10 + ' + o11 + ' = ' + o11 * 11 + '.'; }
    else if (y === 6 || x === 6) { var o6 = x === 6 ? y : x; t = '6 trick: ' + o6 + ' × 5 = ' + o6 * 5 + ', plus one more ' + o6 + ' = ' + o6 * 6 + '.'; }
    else if (x === 8 || y === 8) { var o8 = x === 8 ? y : x; t = '8 trick: double three times: ' + o8 + ' → ' + o8 * 2 + ' → ' + o8 * 4 + ' → ' + o8 * 8 + '.'; }
    else if (x === 12 || y === 12) { var o12 = x === 12 ? y : x; t = '12 trick: ' + o12 + ' × 10 + ' + o12 + ' × 2 = ' + o12 * 10 + ' + ' + o12 * 2 + ' = ' + o12 * 12 + '.'; }
    else if (x === 7 && y === 7) t = '7 × 7 = 49: "seven sevens are forty-nine".';
    else if (x === 3 || y === 3) { var o3 = x === 3 ? y : x; t = '3 trick: double ' + o3 + ' then add one more ' + o3 + ': ' + o3 * 2 + ' + ' + o3 + ' = ' + o3 * 3 + '.'; }
    return t ? '<p class="tt-teach__tip">💡 ' + t + '</p>' : '';
  }
  function floatText(txt) {
    if (reduceMotion) return;
    var el = document.createElement('div');
    el.className = 'tt-float'; el.textContent = txt;
    app.appendChild(el);
    setTimeout(function () { el.remove(); }, 900);
  }

  function finish() {
    setPlaying(false);
    keyHandler = null;
    stopSprint();
    st.rounds++;
    var dd = today(); st.days[dd] = st.days[dd] || { q: 0, c: 0, ms: 0 };
    st.days[dd].r = (st.days[dd].r || 0) + 1;
    var goalHit = st.days[dd].r === DAILY_GOAL;
    if (goalHit) { st.coins += DAILY_BONUS; round.coins += DAILY_BONUS; }
    if (round.sprint) return finishSprint(goalHit);
    var n = round.qs.length, acc = round.ok / n;
    var stars = acc >= 1 ? 3 : acc >= 0.8 ? 2 : acc >= 0.6 ? 1 : 0;
    var bonus = stars * 2; round.coins += bonus; st.coins += bonus;
    var newly = [];
    st.joined = st.joined || {};
    round.tables.forEach(function (t) {
      if (!round.before[t].j && mastery(t) >= JOIN_PCT) { newly.push(t); st.joined[t] = 1; }
    });
    save();
    track('tt_round_complete', { tables: round.tables.join(','), correct: round.ok, total: n, stars: stars, joined: newly.join(',') });
    (stars ? sfx.win : sfx.ok)();
    var h = header() + '<div class="tt-result">';
    h += '<div class="tt-stars" aria-label="' + stars + ' of 3 stars">' + [1, 2, 3].map(function (i) { return '<span class="' + (i <= stars ? 'on' : '') + '">★</span>'; }).join('') + '</div>';
    h += '<h2 class="tt-h2">' + ['Keep going!', 'Good work!', 'Great job!', 'Perfect!'][stars] + '</h2>';
    h += '<p class="tt-big">' + round.ok + ' / ' + n + ' correct · +' + round.coins + ' 🪙' + (round.bestRow >= 3 ? ' · 🔥 ' + round.bestRow + ' in a row' : '') + '</p>';
    if (goalHit) h += goalHtml();
    newly.forEach(function (t) {
      h += '<div class="tt-unlock">' + img(t, 'tt-hero tt-hero--pop') + '<p><b>' + NAMES[t] + '</b> the ' + t + ' Numberling is your new friend!</p></div>';
    });
    h += '<div class="tt-progress">';
    round.tables.forEach(function (t) {
      var b = round.before[t].m, m = mastery(t), d = m - b;
      h += '<div class="tt-progress__row">' + img(t, 'tt-mini', !joined(t)) + '<span class="tt-progress__lab">' + t + '×</span>' +
        '<div class="tt-bar" role="progressbar" aria-valuenow="' + m + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + t + ' times table mastery">' +
        '<span style="width:' + m + '%"></span></div><span class="tt-progress__pct">' + m + '%' + (d > 0 ? ' <em>+' + d + '</em>' : '') + '</span></div>';
    });
    h += '</div>';
    h += '<div class="tt-actions"><button class="tt-btn tt-btn--go tt-btn--xl" data-act="again">▶ Play again</button></div>';
    h += '<div class="tt-actions tt-actions--row"><button class="tt-btn" data-act="hub">All tables</button><button class="tt-btn" data-act="report">📊 Progress</button></div>';
    h += '</div>';
    app.innerHTML = h;
    bindTop();
    live(round.ok + ' out of ' + n + ' correct. ' + stars + ' stars.');
    var tabs = round.tables;
    app.querySelector('[data-act=again]').onclick = function () { play(preset || tabs.length === 1 ? tabs : smartTables()); };
    app.querySelector('[data-act=hub]').onclick = hub;
    app.querySelector('[data-act=report]').onclick = report;
    app.querySelector('[data-act=again]').focus();
  }

  function goalHtml() {
    return '<div class="tt-goal" role="status">🎯 Daily goal done! +' + DAILY_BONUS + ' 🪙 bonus</div>';
  }
  function finishSprint(goalHit) {
    var score = round.ok, k = round.bestKey;
    st.best = st.best || {};
    var prev = st.best[k] || 0, rec = score > prev;
    if (rec) st.best[k] = score;
    var newly = [];
    st.joined = st.joined || {};
    round.tables.forEach(function (t) { if (!round.before[t].j && mastery(t) >= JOIN_PCT) { newly.push(t); st.joined[t] = 1; } });
    save();
    track('tt_sprint_complete', { tables: round.tables.join(','), score: score, record: rec });
    (rec && score ? sfx.win : sfx.ok)();
    var h = header() + '<div class="tt-result">' +
      '<p class="tt-score" aria-label="' + score + ' correct in 60 seconds"><b>' + score + '</b><span>correct in 60s</span></p>' +
      '<h2 class="tt-h2">' + (rec && score ? '🏆 New record!' : 'Best: ' + prev) + '</h2>' +
      '<p class="tt-big">+' + round.coins + ' 🪙' + (round.bestRow >= 3 ? ' · 🔥 ' + round.bestRow + ' in a row' : '') + '</p>';
    if (goalHit) h += goalHtml();
    newly.forEach(function (t) {
      h += '<div class="tt-unlock">' + img(t, 'tt-hero tt-hero--pop') + '<p><b>' + NAMES[t] + '</b> the ' + t + ' Numberling is your new friend!</p></div>';
    });
    h += '<div class="tt-actions"><button class="tt-btn tt-btn--sprint tt-btn--xl" data-act="again">⚡ Sprint again</button></div>' +
      '<div class="tt-actions tt-actions--row"><button class="tt-btn" data-act="hub">All tables</button><button class="tt-btn" data-act="report">📊 Progress</button></div></div>';
    app.innerHTML = h;
    bindTop();
    live(score + ' correct in 60 seconds.' + (rec ? ' New record!' : ''));
    var tabs = round.tables;
    app.querySelector('[data-act=again]').onclick = function () { sprint(tabs, k); };
    app.querySelector('[data-act=hub]').onclick = hub;
    app.querySelector('[data-act=report]').onclick = report;
    app.querySelector('[data-act=again]').focus();
  }

  // ---------- parent / teacher report ----------
  function report() {
    setPlaying(false);
    keyHandler = null;
    var tot = totals();
    var h = '<div class="tt-report"><div class="tt-top"><button class="tt-icon" data-act="back" aria-label="Back">←</button><h2 class="tt-h2">Progress report</h2><button class="tt-icon" data-act="print" aria-label="Print report">🖨</button></div>';
    h += '<div class="tt-kpis">' +
      kpi(tot.q, 'questions') + kpi(tot.q ? Math.round(100 * tot.c / tot.q) + '%' : '–', 'correct') +
      kpi(Math.round(tot.ms / 60000) + ' min', 'practice') + kpi(tot.days, 'days practised') + kpi(st.streak.best || 0, 'best streak') + '</div>';
    // 12x12 heat map
    h += '<h3>Times table grid</h3><p class="tt-muted">Each square is one fact. Darker green = known well and answered fast.</p>';
    h += '<div class="tt-heat" role="table" aria-label="Times table mastery grid"><div role="row" class="tt-heat__row"><span class="tt-heat__h" role="columnheader">×</span>';
    for (var c = 1; c <= 12; c++) h += '<span class="tt-heat__h" role="columnheader">' + c + '</span>';
    h += '</div>';
    for (var r = 1; r <= 12; r++) {
      h += '<div role="row" class="tt-heat__row"><span class="tt-heat__h" role="rowheader">' + r + '</span>';
      for (c = 1; c <= 12; c++) {
        var f = fact(r, c);
        h += '<span role="cell" class="tt-heat__c b' + (f.n ? f.b : 'x') + '" title="' + r + ' × ' + c + ' = ' + r * c + (f.n ? ' · ' + f.c + '/' + f.n + ' right' : ' · not tried yet') + '">' + r * c + '</span>';
      }
      h += '</div>';
    }
    h += '</div><p class="tt-legend"><span class="tt-heat__c bx"></span>not tried <span class="tt-heat__c b0"></span>learning <span class="tt-heat__c b3"></span>getting there <span class="tt-heat__c b5"></span>mastered</p>';
    // Trickiest facts
    var tricky = Object.keys(st.facts).map(function (k) { var f = st.facts[k]; return { k: k, f: f, s: f.w * 2 - f.c + (MAX_B - f.b) }; })
      .filter(function (x) { return x.f.w > 0 && x.f.b < 4; }).sort(function (x, y) { return y.s - x.s; }).slice(0, 8);
    h += '<h3>Trickiest facts</h3>';
    if (tricky.length) {
      h += '<ul class="tt-tricky">' + tricky.map(function (x) {
        var p = x.k.split('x'); return '<li><b>' + p[0] + ' × ' + p[1] + ' = ' + p[0] * p[1] + '</b> <span class="tt-muted">' + x.f.c + ' right, ' + x.f.w + ' wrong</span></li>';
      }).join('') + '</ul><button class="tt-btn tt-btn--go" data-act="drill">▶ Practise these now</button>';
    } else h += '<p class="tt-muted">No tricky facts yet. Play a few rounds to see them here.</p>';
    // Tables
    h += '<h3>Tables</h3><div class="tt-progress">';
    for (var t = 1; t <= 12; t++) {
      var m = mastery(t);
      h += '<div class="tt-progress__row"><span class="tt-progress__lab">' + t + '×</span><div class="tt-bar" role="progressbar" aria-valuenow="' + m + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + t + ' times table mastery"><span style="width:' + m + '%"></span></div><span class="tt-progress__pct">' + m + '%</span></div>';
    }
    h += '</div><h3>Share or move progress</h3><p class="tt-muted">Progress is saved on this device only. No account or personal data is collected. ' +
      'Open this link on another device to copy the progress there, or send it to a teacher.</p>' +
      '<div class="tt-share"><input class="tt-share__url" readonly aria-label="Progress link" value="' + esc(progressLink()) + '">' +
      '<button class="tt-btn" data-act="copy">Copy link</button></div>' +
      '<button class="tt-btn tt-btn--ghost" data-act="reset">Reset progress</button></div>';
    app.innerHTML = h;
    app.querySelector('[data-act=back]').onclick = function () { preset ? startScreen(preset) : hub(); };
    app.querySelector('[data-act=print]').onclick = function () { window.print(); };
    app.querySelector('[data-act=copy]').onclick = function () {
      var inp = app.querySelector('.tt-share__url'), btn = this;
      inp.select();
      var done = function () { btn.textContent = 'Copied!'; track('tt_progress_link_copy', {}); };
      if (navigator.clipboard) navigator.clipboard.writeText(inp.value).then(done, function () { document.execCommand('copy'); done(); });
      else { document.execCommand('copy'); done(); }
    };
    var dr = app.querySelector('[data-act=drill]');
    if (dr) dr.onclick = function () { drill(tricky); };
    app.querySelector('[data-act=reset]').onclick = function () {
      if (confirm('Reset all times tables progress on this device?')) { var mute = st.mute; st = blank(); st.mute = mute; save(); hub(); }
    };
    track('tt_report_view', { q: tot.q });
  }
  // Progress link: one char per fact (78 unique facts), '-' = not tried, '0'-'5' = level.
  function encodeProgress() {
    var f = '';
    for (var a = 1; a <= 12; a++) for (var b = a; b <= 12; b++) { var x = st.facts[a + 'x' + b]; f += x && x.n ? x.b : '-'; }
    var j = 0; for (var t = 1; t <= 12; t++) if (joined(t)) j |= 1 << t;
    return '1~' + f + '~' + st.coins.toString(36) + '~' + j.toString(36) + '~' + (st.streak.best || 0).toString(36);
  }
  function progressLink() { return location.origin + '/times-tables#p=' + encodeProgress(); }
  function importProgress(code) {
    var p = code.split('~');
    if (p[0] !== '1' || !/^[-0-5]{78}$/.test(p[1] || '')) return false;
    var i = 0;
    for (var a = 1; a <= 12; a++) for (var b = a; b <= 12; b++) {
      var ch = p[1][i++]; if (ch === '-') continue;
      var k = a + 'x' + b, cur = st.facts[k], lvl = +ch;
      if (!cur || cur.b < lvl) st.facts[k] = { b: lvl, n: Math.max(1, cur ? cur.n : 0), c: cur ? cur.c : lvl, w: cur ? cur.w : 0, t: Date.now() - 864e5, ms: cur ? cur.ms : 3000 };
    }
    st.coins = Math.max(st.coins, parseInt(p[2], 36) || 0);
    var j = parseInt(p[3], 36) || 0; st.joined = st.joined || {};
    for (var t = 1; t <= 12; t++) if (j & (1 << t)) st.joined[t] = 1;
    st.streak.best = Math.max(st.streak.best || 0, parseInt(p[4], 36) || 0);
    save();
    return true;
  }
  function kpi(v, l) { return '<div class="tt-kpi"><b>' + v + '</b><span>' + l + '</span></div>'; }
  function drill(list) {
    var qs = [];
    while (qs.length < ROUND_LEN) list.forEach(function (x) { if (qs.length < ROUND_LEN) { var p = x.k.split('x').map(Number); qs.push(Math.random() < 0.5 ? p : [p[1], p[0]]); } });
    var tabs = {}; list.forEach(function (x) { tabs[x.k.split('x')[1]] = 1; });
    round = { tables: Object.keys(tabs).map(Number), qs: shuffle(qs), i: 0, ok: 0, coins: 0, inRow: 0, bestRow: 0, before: {}, retried: {} };
    round.tables.forEach(function (t) { round.before[t] = { m: mastery(t), j: joined(t) }; });
    ask();
  }

  function settings() {
    setPlaying(false);
    var modes = [['auto', 'Automatic (recommended)', 'Multiple choice for new facts, typing once they are familiar'], ['choices', 'Always multiple choice', 'Best for younger children'], ['keypad', 'Always type the answer', 'Best for strong recall']];
    var h = '<div class="tt-report"><div class="tt-top"><button class="tt-icon" data-act="back" aria-label="Back">←</button><h2 class="tt-h2">Settings</h2><span></span></div>' +
      '<fieldset class="tt-set"><legend>How to answer</legend>' + modes.map(function (m) {
        return '<label class="tt-opt"><input type="radio" name="mode" value="' + m[0] + '"' + (st.mode === m[0] ? ' checked' : '') + '><span><b>' + m[1] + '</b><small>' + m[2] + '</small></span></label>';
      }).join('') + '</fieldset>' +
      '<label class="tt-opt"><input type="checkbox" name="mute"' + (st.mute ? ' checked' : '') + '><span><b>Mute sounds</b></span></label></div>';
    app.innerHTML = h;
    app.querySelector('[data-act=back]').onclick = function () { preset ? startScreen(preset) : hub(); };
    [].forEach.call(app.querySelectorAll('input[name=mode]'), function (i) { i.onchange = function () { st.mode = i.value; save(); }; });
    app.querySelector('input[name=mute]').onchange = function (e) { st.mute = e.target.checked; save(); };
  }

  // Expose a tiny API for tests and the home page.
  window.ttTrainer = { state: function () { return st; }, link: progressLink, mastery: mastery, play: play, sprint: sprint, _endSprint: function () { if (round) round.end = Date.now(); }, hub: hub, report: report, _pickRound: pickRound, _choices: choices };

  var hm = /[#&]p=([^&]+)/.exec(location.hash);
  if (hm) {
    var code = decodeURIComponent(hm[1]);
    history.replaceState(null, '', location.pathname);
    if (confirm('Load the times tables progress from this link? It will be merged with the progress on this device.')) {
      track('tt_progress_import', { ok: importProgress(code) });
    }
  }
  if (preset) startScreen(preset); else hub();
})();
