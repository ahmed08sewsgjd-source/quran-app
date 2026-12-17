(function () {
  'use strict';

  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  var MIN_FONT = 22;
  var MAX_FONT = 44;
  var DEFAULT_FONT = 28;
  var TOTAL = 114;
  var TOTAL_AYAHS = 6236;
  var TOTAL_PAGES = 604;
  var AUDIO_BASE = 'https://everyayah.com/data/';

  var RECITERS = [
    { id: 'Alafasy_128kbps', name: 'مشاري العفاسي' },
    { id: 'Abdul_Basit_Murattal_192kbps', name: 'عبد الباسط عبد الصمد' },
    { id: 'Husary_128kbps', name: 'محمود خليل الحصري' },
    { id: 'Minshawy_Murattal_128kbps', name: 'محمد صديق المنشاوي' },
    { id: 'Abdurrahmaan_As-Sudais_192kbps', name: 'عبد الرحمن السديس' }
  ];

  var state = { data: null, query: '', surah: 0, page: 0, revealed: {}, memo: false };
  var PAGES = null;
  var PAGE_STARTS = [];
  var pageZoom = parseFloat(store('quran.pagezoom') || '1') || 1;
  var player = {
    ayah: 0, playing: false, reciter: RECITERS[0].id, rate: 1,
    repeat: 1, mode: 'single', rangeFrom: 0, rangeTo: 0, repeatLeft: 1, rangeLeft: 1
  };
  var wird = { date: '', count: 0, goal: 50 };
  var progress = { read: {}, heard: {} };
  var observer = null;

  var app = document.getElementById('app');
  var tools = document.getElementById('tools');
  var playerEl = document.getElementById('player');
  var optsEl = document.getElementById('player-opts');

  var audio = new Audio();
  audio.preload = 'auto';
  var prefetchEl = new Audio();
  prefetchEl.preload = 'auto';

  function arNum(n) { return String(n).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; }); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function pad3(n) { return ('00' + n).slice(-3); }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
      return value;
    } catch (e) { return null; }
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function normalize(s) {
    return String(s)
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function latinDigits(s) {
    return String(s).replace(/[٠-٩]/g, function (d) { return String(AR_DIGITS.indexOf(d)); });
  }

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }


  var TAFSIR = null;

  function loadTafsir() {
    if (TAFSIR) return Promise.resolve(TAFSIR);
    return fetch('data/tafsir.json', { cache: 'force-cache' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (d) { TAFSIR = d; return d; });
  }

  function setTab(name) {
    var nav = document.getElementById('tabs');
    if (!nav) return;
    nav.hidden = (name === 'none');
    var links = nav.querySelectorAll('a');
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute('data-tab') === name) links[i].setAttribute('aria-current', 'page');
      else links[i].removeAttribute('aria-current');
    }
  }

  /* ---------------- theme ---------------- */

  function applyTheme(t) {
    if (t === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
    else if (t === 'light') document.documentElement.setAttribute('data-theme', 'light');
    else document.documentElement.removeAttribute('data-theme');
    store('quran.theme', t);
    var b = document.getElementById('theme');
    if (b) {
      var dark = t === 'dark' || (t === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      b.textContent = dark ? '☀' : '☾';
      b.setAttribute('aria-pressed', dark ? 'true' : 'false');
    }
  }

  /* ---------------- bookmarks ---------------- */

  function loadMarks() {
    try { var raw = JSON.parse(store('quran.marks') || '[]'); return Array.isArray(raw) ? raw : []; }
    catch (e) { return []; }
  }

  function saveMarks(m) { store('quran.marks', JSON.stringify(m)); }

  function isMarked(s, a) {
    return loadMarks().some(function (x) { return x.s === s && x.a === a; });
  }

  function toggleMark(s, a) {
    var m = loadMarks();
    var idx = -1;
    for (var i = 0; i < m.length; i++) if (m[i].s === s && m[i].a === a) { idx = i; break; }
    if (idx >= 0) { m.splice(idx, 1); saveMarks(m); return false; }
    m.unshift({ s: s, a: a });
    saveMarks(m.slice(0, 100));
    return true;
  }

  /* ---------------- dedication ---------------- */

  var DEDICATION_TEXT = 'صدقة جارية على روح جدي وجدتي وعمي، رحم الله أموات المسلمين جميعًا.';

  function dedicationText() { return DEDICATION_TEXT; }

  /* ---------------- juz index ---------------- */

  function juzStarts() {
    var out = [], seen = {};
    for (var i = 0; i < state.data.surahs.length; i++) {
      var s = state.data.surahs[i];
      for (var j = 0; j < s.verses.length; j++) {
        var jz = s.juz[j];
        if (!seen[jz]) { seen[jz] = true; out.push({ juz: jz, s: s.n, a: j + 1 }); }
      }
    }
    return out;
  }

  /* ---------------- daily wird ---------------- */

  function loadWird() {
    var raw = store('quran.wird');
    var today = todayKey();
    var saved = null;
    try { saved = raw ? JSON.parse(raw) : null; } catch (e) { saved = null; }
    wird = {
      date: today,
      count: (saved && saved.date === today ? (saved.count | 0) : 0),
      goal: (saved && saved.goal) || 50
    };
    return wird;
  }

  function saveWird() { store('quran.wird', JSON.stringify(wird)); }

  function addWird(n) {
    loadWird();
    wird.count += n;
    saveWird();
  }

  /* ---------------- khatma progress ---------------- */

  function loadProgress() {
    try {
      var r = store('quran.read');
      var h = store('quran.heard');
      progress.read = r ? JSON.parse(r) : {};
      progress.heard = h ? JSON.parse(h) : {};
    } catch (e) { progress.read = {}; progress.heard = {}; }
  }

  function saveProgress() {
    store('quran.read', JSON.stringify(progress.read));
    store('quran.heard', JSON.stringify(progress.heard));
  }

  function bits(kind, s, len) {
    var b = progress[kind][s];
    if (typeof b !== 'string' || b.length !== len) {
      b = (typeof b === 'string' ? b : '');
      while (b.length < len) b += '0';
      b = b.slice(0, len);
      progress[kind][s] = b;
    }
    return b;
  }

  function mark(kind, s, a) {
    if (!state.data) return false;
    var len = state.data.surahs[s - 1].verses.length;
    var b = bits(kind, s, len);
    if (b.charAt(a - 1) === '1') return false;
    progress[kind][s] = b.slice(0, a - 1) + '1' + b.slice(a);
    saveProgress();
    addWird(1);
    return true;
  }

  function stats() {
    var read = 0, heard = 0, done = 0;
    for (var i = 0; i < state.data.surahs.length; i++) {
      var s = state.data.surahs[i];
      var len = s.verses.length;
      var rb = bits('read', s.n, len);
      var hb = bits('heard', s.n, len);
      for (var j = 0; j < len; j++) {
        var r = rb.charAt(j) === '1';
        var h = hb.charAt(j) === '1';
        if (r) read++;
        if (h) heard++;
        if (r || h) done++;
      }
    }
    return { read: read, heard: heard, done: done, pct: Math.round((done / TOTAL_AYAHS) * 100) };
  }

  function currentJuz() {
    var s = parseInt(store('quran.last'), 10);
    var a = parseInt(store('quran.ayah'), 10);
    if (!(s >= 1 && s <= TOTAL) || !state.data) return 1;
    var surah = state.data.surahs[s - 1];
    if (!(a >= 1 && a <= surah.verses.length)) a = 1;
    return surah.juz[a - 1] || 1;
  }

  /* ---------------- audio ---------------- */

  function audioUrl(s, a) {
    return AUDIO_BASE + player.reciter + '/' + pad3(s) + pad3(a) + '.mp3';
  }

  function rangeEnd(s) {
    return player.mode === 'range' ? Math.min(player.rangeTo, s.verses.length) : s.verses.length;
  }

  function rangeStart() {
    return player.mode === 'range' ? Math.max(1, player.rangeFrom) : 1;
  }

  function playAyah(n) {
    var s = state.data.surahs[state.surah - 1];
    if (!s || n < 1 || n > s.verses.length) return;
    player.ayah = n;
    player.repeatLeft = player.repeat === 0 ? Infinity : player.repeat;
    audio.src = audioUrl(s.n, n);
    audio.playbackRate = player.rate;
    var p = audio.play();
    if (p && p.then) {
      p.then(function () { player.playing = true; updateBar(); })
       .catch(function () { player.playing = false; updateBar(); toast('المتصفح منع التشغيل، دوس تشغيل تاني'); });
    }
    highlight(n, true);
    savePos(s.n, n);
    updateBar();
    prefetchNext(s, n);
  }

  function prefetchNext(s, n) {
    var end = rangeEnd(s);
    var next = n < end ? n + 1 : (player.mode === 'range' ? rangeStart() : 0);
    if (!next) return;
    prefetchEl.src = audioUrl(s.n, next);
  }

  function pauseAudio() {
    audio.pause();
    player.playing = false;
    updateBar();
  }

  function stopAudio() {
    audio.pause();
    try { audio.removeAttribute('src'); } catch (e) {}
    player.playing = false;
    player.ayah = 0;
  }

  function togglePlay() {
    if (player.playing) { pauseAudio(); return; }
    var s = state.data.surahs[state.surah - 1];
    if (!s) return;
    if (audio.src && player.ayah) {
      audio.playbackRate = player.rate;
      var p = audio.play();
      if (p && p.then) { p.then(function () { player.playing = true; updateBar(); }).catch(function () {}); }
      player.playing = true;
      updateBar();
      return;
    }
    playAyah(player.ayah || rangeStart());
  }

  function onEnded() {
    var s = state.data.surahs[state.surah - 1];
    if (!s) return;
    mark('heard', s.n, player.ayah);
    player.repeatLeft -= 1;
    if (player.repeatLeft > 0) {
      audio.currentTime = 0;
      var p = audio.play();
      if (p && p.then) p.catch(function () {});
      return;
    }
    var end = rangeEnd(s);
    if (player.ayah < end) { playAyah(player.ayah + 1); return; }
    if (player.mode === 'range') {
      player.rangeLeft -= 1;
      if (player.rangeLeft > 0) { playAyah(rangeStart()); return; }
      player.playing = false;
      updateBar();
      toast('خلصت التكرار');
      return;
    }
    player.playing = false;
    updateBar();
    toast('خلصت سورة ' + s.name);
  }

  function onAudioError() {
    player.playing = false;
    updateBar();
    toast('مش قادر أجيب التلاوة، جرّب قارئ تاني');
  }

  audio.addEventListener('ended', onEnded);
  audio.addEventListener('error', onAudioError);
  audio.addEventListener('pause', function () { player.playing = false; updateBar(); });
  audio.addEventListener('play', function () { player.playing = true; updateBar(); });

  function updateBar() {
    if (!state.surah || !state.data) {
      playerEl.hidden = true;
      document.body.classList.remove('has-player');
      return;
    }
    playerEl.hidden = false;
    document.body.classList.add('has-player');
    var s = state.data.surahs[state.surah - 1];
    document.getElementById('p-ayah').textContent = player.ayah
      ? 'الآية ' + arNum(player.ayah) + ' من ' + arNum(s.verses.length)
      : 'سورة ' + s.name;
    document.getElementById('p-surah').textContent = player.ayah ? 'سورة ' + s.name : 'اضغط تشغيل';
    var btn = document.getElementById('p-play');
    btn.textContent = player.playing ? '❚❚' : '▶';
    btn.setAttribute('aria-label', player.playing ? 'إيقاف مؤقت' : 'تشغيل');
  }

  function highlight(n, scroll) {
    var nodes = app.querySelectorAll('.verse');
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.remove('active');
    var el = document.getElementById('v' + n);
    if (!el) return;
    el.classList.add('active');
    if (scroll) {
      try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { el.scrollIntoView(); }
    }
  }

  function savePos(s, a) {
    store('quran.last', String(s));
    store('quran.ayah', String(a));
  }

  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  /* ---------------- views ---------------- */

  function matches(s, q, qNum) {
    if (!q && !qNum) return true;
    if (qNum && String(s.n) === qNum) return true;
    if (!q) return false;
    var name = normalize(s.name);
    var bare = name.replace(/^ال/, '');
    var needle = q.replace(/^ال/, '');
    return name.indexOf(q) !== -1 || bare.indexOf(needle) !== -1;
  }

  function listHtml(shown) {
    if (!shown.length) {
      return '<p class="empty">مفيش سورة بالاسم ده. جرّب اسم تاني أو رقم من ١ لـ ' + arNum(TOTAL) + '.</p>';
    }
    var html = '<ul class="list">';
    shown.forEach(function (s) {
      html += '<li><a class="row" href="#/' + s.n + '">';
      html += '<span class="num">' + arNum(s.n) + '</span>';
      html += '<span class="row-main"><span class="row-name">' + esc(s.name) + '</span><br><span class="row-meta">' + esc(surahMeta(s)) + '</span></span>';
      html += '<span class="chev" aria-hidden="true">‹</span>';
      html += '</a></li>';
    });
    return html + '</ul>';
  }

  function renderList() {
    var wrap = document.getElementById('list-wrap');
    if (!wrap) return;
    var q = normalize(state.query);
    var qNum = latinDigits(state.query).replace(/[^0-9]/g, '');
    var shown = state.data.surahs.filter(function (s) { return matches(s, q, qNum); });
    wrap.innerHTML = listHtml(shown);
  }

  function surahMeta(s) {
    return s.place + ' · ' + arNum(s.verses.length) + (s.verses.length <= 10 ? ' آيات' : ' آية');
  }

  function fmtPct(v) {
    if (v <= 0) return arNum(0);
    var txt = v < 10 ? (Math.round(v * 10) / 10).toFixed(1).replace('.', '٫') : String(Math.round(v));
    return arNum(txt);
  }

  function khatmaHtml() {
    var st = stats();
    var juz = currentJuz();
    return '<section class="khatma">' +
      '<div class="k-head"><span class="k-title">الختمة</span><span class="k-pct">' + fmtPct(st.pct) + '٪</span></div>' +
      '<div class="k-bar"><span style="width:' + st.pct + '%"></span></div>' +
      '<div class="k-foot">' + arNum(st.done) + ' آية من ' + arNum(TOTAL_AYAHS) + ' · قريت ' + arNum(st.read) + ' · سمعت ' + arNum(st.heard) + '</div>' +
      '<div class="k-foot">أنت في الجزء ' + arNum(juz) + ' من ٣٠</div>' +
      '</section>';
  }

  function wirdHtml() {
    loadWird();
    var pct = Math.min(100, Math.round((wird.count / wird.goal) * 100));
    var goals = [10, 20, 50, 100, 200];
    var opts = goals.map(function (g) {
      return '<option value="' + g + '"' + (g === wird.goal ? ' selected' : '') + '>' + arNum(g) + '</option>';
    }).join('');
    return '<section class="wird">' +
      '<div class="k-head"><span class="k-title">ورد اليوم</span><span class="k-count">' + arNum(wird.count) + ' من ' + arNum(wird.goal) + ' آية</span></div>' +
      '<div class="w-bar"><span style="width:' + pct + '%"></span></div>' +
      '<div class="k-foot">' + (wird.count >= wird.goal ? 'خلصت وردك النهاردة، ربنا يتقبل.' : 'فاضل ' + arNum(wird.goal - wird.count) + ' آية.') +
      ' <label class="goal">الهدف <select id="goal">' + opts + '</select></label></div>' +
      '</section>';
  }

  /* ---------------- مسابقة ختمة ---------------- */

  var REMIND = 'عليك دين لازم تؤديه لربك';
  var mus = { name: '', perDay: 20, start: '', days: {} };

  function loadMus() {
    try {
      var d = JSON.parse(store('quran.musabaqa') || 'null');
      if (d && typeof d === 'object' && d.days && typeof d.days === 'object') mus = d;
    } catch (e) {}
    if (!mus.perDay) mus.perDay = 20;
    if (mus.start && mus.name) mirrorMus();
  }

  function saveMus() {
    store('quran.musabaqa', JSON.stringify(mus));
    mirrorMus();
  }

  function mirrorMus() {
    if (!('caches' in window)) return;
    try {
      caches.open('quran-state').then(function (c) {
        return c.put('/state/musabaqa', new Response(JSON.stringify(mus), { headers: { 'Content-Type': 'application/json' } }));
      }).catch(function () {});
    } catch (e) {}
  }

  function musDays() { return Math.max(1, Math.ceil(TOTAL_AYAHS / Math.max(1, mus.perDay))); }
  function musDone() { return Object.keys(mus.days).filter(function (k) { return mus.days[k]; }).length; }
  function musToday() { return !!mus.days[todayKey()]; }
  function musDayNo() {
    if (!mus.start) return 0;
    var a = new Date(mus.start + 'T00:00:00'), b = new Date(todayKey() + 'T00:00:00');
    return Math.floor((b - a) / 86400000) + 1;
  }
  function musBehind() {
    var n = musDayNo() - 1 - musDone();
    return n > 0 ? n : 0;
  }
  function musFinished() { return musDone() >= musDays(); }

  function notify(title, body) {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return false;
      new Notification(title, { body: body, icon: 'icons/icon-192.png', tag: 'khatma' });
      return true;
    } catch (e) { return false; }
  }

  function remindNow(silent) {
    if (!mus.start || !mus.name || musFinished() || musToday()) return false;
    if (!silent) notify(REMIND, 'مسابقة ختمة · يومك ' + musDayNo() + ' · ' + mus.perDay + ' آية');
    return true;
  }

  function musCard() {
    var h = '<section class="card musabaqa">';
    if (!mus.start || !mus.name) {
      h += '<div class="k-head"><span class="k-title">مسابقة ختمة</span><span class="k-count">' + arNum(TOTAL_AYAHS) + ' آية</span></div>';
      h += '<p class="muted">اكتب اسمك، وحدد كم آية تقدر تقرا كل يوم، والتطبيق يذكّرك كل يوم لحد ما تختم.</p>';
      h += '<label class="field">اسمك<input id="mus-name" type="text" maxlength="40" placeholder="اكتب اسمك" value="' + esc(mus.name || '') + '"></label>';
      h += '<label class="field">آيات في اليوم<select id="mus-perday">';
      [10, 20, 50, 100, 150, 200, 300].forEach(function (v) {
        h += '<option value="' + v + '"' + (v === mus.perDay ? ' selected' : '') + '>' + arNum(v) + '</option>';
      });
      h += '</select></label>';
      h += '<p class="muted mus-hint" id="mus-hint">يعني تختم في ' + arNum(Math.ceil(TOTAL_AYAHS / mus.perDay)) + ' يوم.</p>';
      h += '<button type="button" class="btn primary" id="mus-start">ابدأ المسابقة</button>';
      h += '</section>';
      return h;
    }
    var days = musDays(), done = musDone(), dayNo = musDayNo();
    var pct = Math.round(done / days * 100);
    h += '<div class="k-head"><span class="k-title">مسابقة ختمة · ' + esc(mus.name) + '</span><span class="k-count">يومك ' + arNum(Math.min(dayNo, days)) + ' من ' + arNum(days) + '</span></div>';
    h += '<div class="k-bar"><span style="width:' + pct + '%"></span></div>';
    h += '<div class="k-foot">' + arNum(mus.perDay) + ' آية كل يوم · خلصت ' + arNum(done) + ' يوم، فاضل ' + arNum(Math.max(0, days - done));
    if (musBehind() > 0 && !musFinished()) h += ' · عليك ' + arNum(musBehind()) + ' يوم';
    h += '</div>';
    if (musFinished()) {
      h += '<p class="mus-done-note">تمت الختمة، ربنا يتقبل.</p>';
    } else {
      h += '<button type="button" class="btn primary" id="mus-done"' + (musToday() ? ' disabled' : '') + '>' +
        (musToday() ? 'خلصت النهاردة ✓' : 'خلصت') + '</button>';
    }
    h += '<button type="button" class="btn small ghost-btn" id="mus-reset">ابدأ من جديد</button>';
    h += '</section>';
    return h;
  }

  var remindTimer = null;
  function scheduleReminder() {
    clearTimeout(remindTimer);
    if (!mus.start || !mus.name || musFinished() || musToday()) return;
    var now = new Date();
    var target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0, 0, 0);
    if (target <= now) target = new Date(now.getTime() + 60 * 60 * 1000);
    remindTimer = setTimeout(function () {
      if (remindNow(false)) toast(REMIND);
      scheduleReminder();
    }, target - now);
  }

  function wireMus() {
    var start = document.getElementById('mus-start');
    if (start) {
      start.addEventListener('click', function () {
        var nameEl = document.getElementById('mus-name');
        var perEl = document.getElementById('mus-perday');
        var name = (nameEl.value || '').trim();
        if (!name) { toast('اكتب اسمك الأول'); nameEl.focus(); return; }
        mus.name = name;
        mus.perDay = parseInt(perEl.value, 10) || 20;
        mus.start = todayKey();
        mus.days = {};
        saveMus();
        if ('Notification' in window && Notification.permission === 'default') {
          Notification.requestPermission().catch(function () {});
        }
        if (navigator.serviceWorker && navigator.serviceWorker.ready) {
          navigator.serviceWorker.ready.then(function (reg) {
            if ('periodicSync' in reg) {
              try { reg.periodicSync.register('khatma-reminder', { minInterval: 12 * 60 * 60 * 1000 }).catch(function () {}); } catch (e) {}
            }
          });
        }
        toast('بدأت المسابقة · ' + arNum(mus.perDay) + ' آية كل يوم');
        renderHome();
      });
    }
    var doneBtn = document.getElementById('mus-done');
    if (doneBtn) {
      doneBtn.addEventListener('click', function () {
        mus.days[todayKey()] = 1;
        saveMus();
        toast(musFinished() ? 'تمت الختمة، ربنا يتقبل' : 'اتحسب النهاردة ✓');
        renderHome();
      });
    }
    var perSel = document.getElementById('mus-perday');
    if (perSel) {
      perSel.addEventListener('change', function () {
        var hint = document.getElementById('mus-hint');
        if (hint) hint.textContent = 'يعني تختم في ' + arNum(Math.ceil(TOTAL_AYAHS / (parseInt(perSel.value, 10) || 20))) + ' يوم.';
      });
    }
    var reset = document.getElementById('mus-reset');
    if (reset) {
      reset.addEventListener('click', function () {
        mus = { name: '', perDay: mus.perDay || 20, start: '', days: {} };
        saveMus();
        renderHome();
      });
    }
  }

  /* ---------------- Web Push (تذكير يومي حقيقي) ---------------- */

  var PUSH = null;
  var pushReady = false;

  function loadPushConfig() {
    return fetch('push/config.json', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (c) {
        if (c && c.endpoint && c.publicKey) PUSH = c;
        pushReady = true;
        return PUSH;
      });
  }

  function pushSupported() {
    return !!(PUSH && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window);
  }

  function urlB64(str) {
    var pad = new Array(4 - (str.length % 4 || 4) + 1).join('=');
    var b = atob((str + pad).replace(/-/g, '+').replace(/_/g, '/'));
    var out = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
    return out;
  }

  function currentSub() {
    if (!pushSupported()) return Promise.resolve(null);
    return navigator.serviceWorker.ready
      .then(function (reg) { return reg.pushManager.getSubscription(); })
      .catch(function () { return null; });
  }

  function syncPushState() {
    if (!pushSupported() || !mus.start) return;
    currentSub().then(function (sub) {
      if (!sub) return;
      fetch(PUSH.endpoint + '/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: sub.endpoint, doneDate: musToday() ? todayKey() : '' })
      }).catch(function () {});
    });
  }

  function paintPushRow() {
    var row = document.getElementById('push-row');
    if (!row) return;
    if (!pushReady) { row.innerHTML = ''; return; }
    if (!pushSupported()) {
      row.innerHTML = '<p class="hint">التذكير اليومي جوه التطبيق بس (بيظهر لما تفتحه).</p>';
      return;
    }
    currentSub().then(function (sub) {
      if (sub) {
        row.innerHTML = '<div class="push-on"><span>تذكير يومي ٨ م مفعّل ✓</span><button type="button" class="btn small ghost-btn" id="push-off">إيقاف</button></div>';
        var off = document.getElementById('push-off');
        if (off) off.addEventListener('click', function () {
          fetch(PUSH.endpoint + '/unsubscribe', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint: sub.endpoint })
          }).catch(function () {});
          sub.unsubscribe().catch(function () {});
          toast('اتوقف التذكير اليومي');
          paintPushRow();
        });
        return;
      }
      row.innerHTML = '<button type="button" class="btn small" id="push-on">فعّل تذكير ٨ م حتى لو التطبيق مقفول</button>';
      var on = document.getElementById('push-on');
      if (on) on.addEventListener('click', function () {
        Notification.requestPermission().then(function (perm) {
          if (perm !== 'granted') { toast('لازم توافق على الإشعارات'); return null; }
          return navigator.serviceWorker.ready.then(function (reg) {
            return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(PUSH.publicKey) });
          });
        }).then(function (sub) {
          if (!sub) return;
          return fetch(PUSH.endpoint + '/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subscription: sub.toJSON(), name: mus.name, perDay: mus.perDay })
          }).then(function (r) {
            if (!r.ok) throw new Error('http ' + r.status);
            toast('التذكير اليومي اتفعّل');
            paintPushRow();
            syncPushState();
          });
        }).catch(function () { toast('مش قادر أفعّل التذكير دلوقتي'); });
      });
    });
  }

  /* ---------------- مواقيت الصلاة والأذان ---------------- */

  var ADHAN_URL = 'https://www.islamcan.com/audio/adhan/azan1.mp3';
  var PRAYERS = [
    { key: 'fajr', name: 'الفجر' },
    { key: 'sunrise', name: 'الشروق', skip: true },
    { key: 'dhuhr', name: 'الظهر' },
    { key: 'asr', name: 'العصر' },
    { key: 'maghrib', name: 'المغرب' },
    { key: 'isha', name: 'العشاء' }
  ];
  var prayerCfg = { lat: null, lng: null, place: '', adhan: false, last: '' };

  function loadPrayerCfg() {
    try {
      var d = JSON.parse(store('quran.prayer') || 'null');
      if (d && typeof d === 'object') prayerCfg = d;
    } catch (e) {}
    if (typeof prayerCfg.adhan !== 'boolean') prayerCfg.adhan = false;
  }
  function savePrayerCfg() { store('quran.prayer', JSON.stringify(prayerCfg)); }

  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  function dsin(d) { return Math.sin(d * D2R); }
  function dcos(d) { return Math.cos(d * D2R); }
  function dtan(d) { return Math.tan(d * D2R); }
  function darcsin(x) { return R2D * Math.asin(x); }
  function darccos(x) { return R2D * Math.acos(x); }
  function darctan2(y, x) { return R2D * Math.atan2(y, x); }
  function darccot(x) { return R2D * Math.atan(1 / x); }
  function fixAngle(a) { a = a - 360 * Math.floor(a / 360); return a < 0 ? a + 360 : a; }
  function fixHour(a) { a = fixAngle(a); return a < 0 ? a + 24 : a; }

  function julianDay(y, m, d) {
    if (m <= 2) { y -= 1; m += 12; }
    var A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
    return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
  }

  function sunPosition(jd) {
    var D = jd - 2451545.0;
    var g = fixAngle(357.529 + 0.98560028 * D);
    var q = fixAngle(280.459 + 0.98564736 * D);
    var L = fixAngle(q + 1.915 * dsin(g) + 0.020 * dsin(2 * g));
    var e = 23.439 - 0.00000036 * D;
    var RA = fixHour(darctan2(dcos(e) * dsin(L), dcos(L)) / 15);
    var decl = darcsin(dsin(e) * dsin(L));
    var eqt = q / 15 - RA;
    if (eqt > 12) eqt -= 24;
    return { declination: decl, equation: eqt };
  }

  /* Egyptian General Authority of Survey: Fajr 19.5°, Isha 17.5°, Asr standard. */
  function computeTimes(lat, lng, tz, date) {
    var jd = julianDay(date.getFullYear(), date.getMonth() + 1, date.getDate()) - lng / (15 * 24);
    function midDay(t) { return fixHour(12 - sunPosition(jd + t).equation); }
    function angleTime(angle, t, before) {
      var decl = sunPosition(jd + t).declination;
      var noon = midDay(t);
      var x = (-dsin(angle) - dsin(decl) * dsin(lat)) / (dcos(decl) * dcos(lat));
      if (x > 1 || x < -1) return NaN;
      var v = darccos(x) / 15;
      return noon + (before ? -v : v);
    }
    function asrTime(t) {
      var decl = sunPosition(jd + t).declination;
      return angleTime(-darccot(1 + dtan(Math.abs(lat - decl))), t, false);
    }
    var raw = {
      fajr: angleTime(19.5, 5 / 24, true),
      sunrise: angleTime(0.833, 6 / 24, true),
      dhuhr: midDay(12 / 24),
      asr: asrTime(13 / 24),
      maghrib: angleTime(0.833, 18 / 24, false),
      isha: angleTime(17.5, 18 / 24, false)
    };
    var out = {};
    for (var k in raw) {
      var h = raw[k] + tz - lng / 15;
      if (!isFinite(h)) { out[k] = null; continue; }
      h = fixHour(h);
      var total = Math.round(h * 60);
      out[k] = { h: Math.floor(total / 60) % 24, m: total % 60 };
    }
    return out;
  }

  function prayerTimesToday() {
    if (prayerCfg.lat == null || prayerCfg.lng == null) return null;
    var now = new Date();
    return computeTimes(prayerCfg.lat, prayerCfg.lng, -now.getTimezoneOffset() / 60, now);
  }

  function fmtTime(t) {
    if (!t) return '—';
    var h12 = t.h % 12; if (h12 === 0) h12 = 12;
    return arNum(h12) + ':' + pad2(t.m).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; }) + ' ' + (t.h < 12 ? 'ص' : 'م');
  }

  function timeToDate(t) {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), t.h, t.m, 0, 0);
  }

  function nextPrayerInfo() {
    var times = prayerTimesToday();
    if (!times) return null;
    var now = new Date();
    for (var i = 0; i < PRAYERS.length; i++) {
      var p = PRAYERS[i];
      if (p.skip) continue;
      var at = times[p.key];
      if (!at) continue;
      var d = timeToDate(at);
      if (d > now) return { name: p.name, key: p.key, at: d, time: at };
    }
    var f = times.fajr;
    var tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, f.h, f.m, 0, 0);
    return { name: 'الفجر', key: 'fajr', at: tomorrow, time: f, tomorrow: true };
  }

  function countdownText(ms) {
    var mins = Math.max(0, Math.round(ms / 60000));
    var h = Math.floor(mins / 60), m = mins % 60;
    if (h > 0) return 'بعد ' + arNum(h) + ' ساعة و' + arNum(m) + ' دقيقة';
    return 'بعد ' + arNum(m) + ' دقيقة';
  }

  var adhanAudio = null;
  function adhanEl() {
    if (!adhanAudio) {
      adhanAudio = new Audio(ADHAN_URL);
      adhanAudio.preload = 'none';
      window.__adhan = adhanAudio;
    }
    return adhanAudio;
  }

  function playAdhan(name) {
    var a = adhanEl();
    try {
      a.currentTime = 0;
      var p = a.play();
      if (p && p.then) p.catch(function () { toast('حان وقت ' + name + ' · دوس لتشغيل الأذان'); });
      else toast('بيشتغل الأذان: ' + name);
    } catch (e) { toast('حان وقت ' + name); }
    document.body.setAttribute('data-adhan', name);
    setTimeout(function () { document.body.removeAttribute('data-adhan'); }, 6000);
  }

  function checkAdhan() {
    var times = prayerTimesToday();
    if (!times) return;
    var now = new Date(), day = todayKey();
    PRAYERS.forEach(function (p) {
      if (p.skip) return;
      var at = times[p.key];
      if (!at) return;
      var d = timeToDate(at);
      var diff = now - d;
      var stamp = day + ':' + p.key;
      if (diff >= 0 && diff < 120000 && prayerCfg.last !== stamp) {
        prayerCfg.last = stamp;
        savePrayerCfg();
        if (prayerCfg.adhan) playAdhan(p.name);
        else toast('حان الآن وقت صلاة ' + p.name);
      }
    });
  }

  function startAdhanTimer() {
    if (window.__adhanTimer) clearInterval(window.__adhanTimer);
    window.__adhanTimer = setInterval(checkAdhan, 30000);
    checkAdhan();
  }

  function useMyLocation() {
    if (!navigator.geolocation) { toast('المتصفح مش بيدعم تحديد الموقع'); return; }
    toast('بحدد موقعك…');
    navigator.geolocation.getCurrentPosition(function (pos) {
      prayerCfg.lat = pos.coords.latitude;
      prayerCfg.lng = pos.coords.longitude;
      prayerCfg.place = 'موقعك الحالي';
      savePrayerCfg();
      toast('اتحدد موقعك');
      renderPrayer();
    }, function () {
      toast('مش قادر أحدد موقعك · استخدمت القاهرة');
      setDefaultPlace();
      renderPrayer();
    }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 });
  }

  function setDefaultPlace() {
    prayerCfg.lat = 30.0444;
    prayerCfg.lng = 31.2357;
    prayerCfg.place = 'القاهرة (افتراضي)';
    savePrayerCfg();
  }

  function pushTimesToNative() {
    if (!window.AndroidBridge || !window.AndroidBridge.setPrayerTimes) return;
    var t = prayerTimesToday();
    if (!t) return;
    var now = new Date();
    var list = [];
    PRAYERS.forEach(function (p) {
      if (p.skip) return;
      var x = t[p.key];
      if (!x) return;
      list.push({ name: p.name, ms: new Date(now.getFullYear(), now.getMonth(), now.getDate(), x.h, x.m, 0, 0).getTime() });
    });
    if (t.fajr) list.push({ name: 'الفجر', ms: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, t.fajr.h, t.fajr.m, 0, 0).getTime() });
    try { window.AndroidBridge.setPrayerTimes(JSON.stringify({ times: list }), !!prayerCfg.adhan); } catch (e) {}
  }

  function prayerCard() {
    if (prayerCfg.lat == null) setDefaultPlace();
    var times = prayerTimesToday();
    var next = nextPrayerInfo();
    var h = '<a class="card prayer-card" href="#/prayer">';
    h += '<div class="k-head"><span class="k-title">مواقيت الصلاة · ' + esc(prayerCfg.place || 'القاهرة') + '</span>';
    h += '<span class="k-count">' + (next ? esc(next.name) + ' ' + fmtTime(next.time) : '') + '</span></div>';
    if (next) h += '<div class="prayer-next">' + countdownText(next.at - new Date()) + '</div>';
    h += '<div class="prayer-row">';
    PRAYERS.forEach(function (p) {
      if (p.skip) return;
      h += '<span class="pt' + (next && next.key === p.key ? ' on' : '') + '"><b>' + esc(p.name) + '</b><i>' + fmtTime(times ? times[p.key] : null) + '</i></span>';
    });
    h += '</div>';
    if (prayerCfg.adhan) h += '<div class="prayer-note">الأذان شغال · ' + 'بيسمع والتطبيق مفتوح</div>';
    h += '</a>';
    return h;
  }

  function renderPrayer() {
    if (prayerCfg.lat == null) setDefaultPlace();
    var times = prayerTimesToday();
    var next = nextPrayerInfo();
    var html = '';
    html += '<nav class="crumbs"><a href="#/">← الفهرس</a></nav>';
    html += '<header class="surah-head"><div class="kicker">مواقيت الصلاة</div><h1>' + esc(prayerCfg.place || 'القاهرة') + '</h1>';
    html += '<div class="meta">الهيئة المصرية العامة للمساحة · العصر: الجمهور</div></header>';

    html += '<div class="card prayer-big">';
    if (next) {
      html += '<div class="pb-label">الصلاة القادمة</div>';
      html += '<div class="pb-name">' + esc(next.name) + (next.tomorrow ? ' (بكرة)' : '') + '</div>';
      html += '<div class="pb-time">' + fmtTime(next.time) + '</div>';
      html += '<div class="pb-count" id="pb-count">' + countdownText(next.at - new Date()) + '</div>';
    }
    html += '<ul class="prayer-list">';
    PRAYERS.forEach(function (p) {
      html += '<li class="' + (p.skip ? 'skip' : '') + (next && next.key === p.key ? ' on' : '') + '"><span>' + esc(p.name) + '</span><span>' + fmtTime(times ? times[p.key] : null) + '</span></li>';
    });
    html += '</ul>';
    html += '</div>';

    html += '<div class="card">';
    html += '<div class="k-head"><span class="k-title">الأذان</span><span class="k-count">' + (prayerCfg.adhan ? 'مفعّل' : 'مقفول') + '</span></div>';
    html += '<p class="muted">الأذان بيسمع والتطبيق مفتوح. لو التطبيق مقفول مفيش صوت - المتصفح مش بيسمح بتشغيل صوت من غير ما يكون التطبيق مفتوح.</p>';
    html += '<button type="button" class="btn ' + (prayerCfg.adhan ? 'on' : 'primary') + '" id="adhan-toggle">' + (prayerCfg.adhan ? 'إيقاف الأذان' : 'تشغيل الأذان') + '</button>';
    html += '<button type="button" class="btn small" id="adhan-test">اسمع الأذان دلوقتي (تجربة)</button>';
    html += '<button type="button" class="btn small ghost-btn" id="prayer-locate">حدّد موقعي</button>';
    html += '</div>';

    app.innerHTML = html;
    document.getElementById('font-tools').hidden = true;
    playerEl.hidden = true;
    document.body.classList.remove('has-player');
    setTab('mushaf');
    document.title = 'مواقيت الصلاة — Quran recited';

    document.getElementById('adhan-toggle').addEventListener('click', function () {
      prayerCfg.adhan = !prayerCfg.adhan;
      savePrayerCfg();
      pushTimesToNative();
      if (prayerCfg.adhan) toast('الأذان اتفعّل');
      renderPrayer();
    });
    document.getElementById('adhan-test').addEventListener('click', function () {
      playAdhan('الظهر');
    });
    document.getElementById('prayer-locate').addEventListener('click', useMyLocation);
    startAdhanTimer();
    pushTimesToNative();
    if (window.__prayerTick) clearInterval(window.__prayerTick);
    window.__prayerTick = setInterval(function () {
      var el = document.getElementById('pb-count');
      var nx = nextPrayerInfo();
      if (el && nx) el.textContent = countdownText(nx.at - new Date());
    }, 30000);
  }

  function renderHome() {
    var surahs = state.data.surahs;
    var last = parseInt(store('quran.last'), 10);
    var lastAyah = parseInt(store('quran.ayah'), 10);

    var html = '';
    html += '<section class="cube">' +
      '<div class="cube-glow" aria-hidden="true"></div>' +
      '<div class="cube-body">' +
        '<span class="cube-orn" aria-hidden="true">۞</span>' +
        '<p class="cube-text">' + esc(dedicationText()) + '</p>' +
        '<span class="cube-tag">صدقة جارية</span>' +
      '</div></section>';
    html += '<section class="hero">';
    html += '<h1 class="hero-ar">قرآن يُتلى</h1>';
    html += '<p class="hero-en">Quran recited</p>';
    html += '<p class="hero-meta">القرآن الكريم · ' + esc(state.data.meta.text) + ' · ' + arNum(TOTAL) + ' سورة</p>';
    html += '</section>';

    html += '<a class="page-card" href="#/page/' + lastPage() + '">' +
      '<span class="pc-label">المصحف صفحة صفحة</span>' +
      '<span class="pc-sub">' + arNum(TOTAL_PAGES) + ' صفحة على ترتيب مصحف المدينة</span>' +
      '<span class="go">افتح ←</span></a>';

    html += prayerCard();

    if (!mus.start || !mus.name) loadMus();
    html += musCard();
    if (remindNow(true)) {
      html += '<p class="reminder">' + esc(REMIND) + '</p>';
    }


    html += '<div class="search">';
    html += '<input id="q" type="search" inputmode="search" autocomplete="off" placeholder="ابحث باسم السورة أو رقمها" value="' + esc(state.query) + '" aria-label="ابحث باسم السورة أو رقمها">';
    html += '<span class="icon" aria-hidden="true">⌕</span>';
    html += '</div>';

    html += '<div class="juz-strip" aria-label="فهرس الأجزاء">';
    juzStarts().forEach(function (j) {
      html += '<a class="juz-chip" href="#/' + j.s + '/' + j.a + '" title="الجزء ' + arNum(j.juz) + '">' + arNum(j.juz) + '</a>';
    });
    html += '</div>';

    if (last >= 1 && last <= TOTAL) {
      var ls = surahs[last - 1];
      var where = (lastAyah >= 1 && lastAyah <= ls.verses.length) ? ' · الآية ' + arNum(lastAyah) : '';
      html += '<a class="continue" href="#/' + ls.n + (where ? '/' + lastAyah : '') + '">';
      html += '<span><span class="label">كمّل من حيث وقفت</span><br><span class="name">سورة ' + esc(ls.name) + esc(where) + '</span></span>';
      html += '<span class="go">افتح ←</span>';
      html += '</a>';
    }

    var marks = loadMarks();
    if (marks.length) {
      html += '<section class="marks"><div class="k-head"><span class="k-title">العلامات</span><span class="k-count">' + arNum(marks.length) + '</span></div><ul class="list">';
      marks.slice(0, 8).forEach(function (m) {
        var sm = surahs[m.s - 1];
        if (!sm) return;
        var snip = sm.verses[m.a - 1] || '';
        html += '<li><a class="row" href="#/' + m.s + '/' + m.a + '"><span class="num">' + arNum(m.s) + '</span><span class="row-main"><span class="row-name">' + esc(sm.name) + ' · الآية ' + arNum(m.a) + '</span><br><span class="row-meta">' + esc(snip.slice(0, 46)) + '</span></span><span class="chev">›</span></a></li>';
      });
      html += '</ul></section>';
    }

    html += '<div id="list-wrap"></div>';
    html += '<p class="foot">النص: ' + esc(state.data.meta.text) + ' — ' + esc(state.data.meta.source) + '</p>';
    html += '<p class="foot"><a class="about-link" href="#/about">عن التطبيق</a></p>';

    app.innerHTML = html;
    document.getElementById('font-tools').hidden = true;
    playerEl.hidden = true;
    document.body.classList.remove('has-player');
    setTab('mushaf');
    document.title = 'Quran recited';

    var input = document.getElementById('q');
    input.addEventListener('input', function () {
      state.query = input.value;
      renderList();
    });
    renderList();

    wireMus();
    scheduleReminder();
  }

  function verseClass(n) {
    var base = 'verse';
    if (progress.read[state.surah] && progress.read[state.surah].charAt(n - 1) === '1') base += ' read';
    if (!state.memo) return base;
    return base + ' memo' + (state.revealed[n] ? '' : ' memo-hidden');
  }

  /* ---------------- mushaf pages ---------------- */

  function ordinal(s, a) {
    var n = 0;
    for (var i = 0; i < s - 1; i++) n += state.data.surahs[i].verses.length;
    return n + a - 1;
  }

  function verseAt(g) {
    var s = 1;
    while (s <= TOTAL && g >= state.data.surahs[s - 1].verses.length) {
      g -= state.data.surahs[s - 1].verses.length;
      s++;
    }
    return [Math.min(s, TOTAL), g + 1];
  }

  function pageOfVerse(s, a) {
    if (!PAGES || !PAGE_STARTS.length) return 1;
    var g = ordinal(s, a), lo = 0, hi = PAGE_STARTS.length - 1;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (PAGE_STARTS[mid] <= g) lo = mid; else hi = mid - 1;
    }
    return lo + 1;
  }

  function lastPage() {
    var p = parseInt(store('quran.page'), 10);
    if (p >= 1 && p <= TOTAL_PAGES) return p;
    var s = parseInt(store('quran.last'), 10), a = parseInt(store('quran.ayah'), 10);
    if (s >= 1 && s <= TOTAL) return pageOfVerse(s, a >= 1 ? a : 1);
    return 1;
  }

  function fitPage() {
    var frame = document.querySelector('.page-frame');
    if (!frame) return;
    var base = fontPx();
    var avail = window.innerHeight - frame.getBoundingClientRect().top - 132;
    if (avail < 200) return;
    var fs = base, guard = 0;
    document.documentElement.style.setProperty('--page-size', fs + 'px');
    while (frame.getBoundingClientRect().height > avail && fs > 13 && guard++ < 70) {
      fs -= 0.5;
      document.documentElement.style.setProperty('--page-size', fs + 'px');
    }
    if (pageZoom !== 1) document.documentElement.style.setProperty('--page-size', (Math.round(fs * pageZoom * 2) / 2) + 'px');
  }

  function renderPage(p) {
    if (!PAGES || !PAGE_STARTS.length) { fail('مش قادر أحمّل صفحات المصحف. جرّب تحديث الصفحة.'); return; }
    var total = PAGES.pages.length;
    p = parseInt(p, 10);
    if (!(p >= 1)) p = 1;
    if (p > total) p = total;
    state.page = p;
    if (observer) { observer.disconnect(); observer = null; }
    var pg = PAGES.pages[p - 1];
    var g0 = PAGE_STARTS[p - 1];
    var g1 = (p < total ? PAGE_STARTS[p] : TOTAL_AYAHS) - 1;

    var html = '';
    html += '<nav class="crumbs"><a href="#/">← الفهرس</a></nav>';
    html += '<div class="seg"><a href="#/' + pg.s + '/' + pg.a + '">آية آية</a><a class="on" aria-current="page">صفحة</a></div>';
    html += '<div class="mushaf"><div class="page-frame">';
    html += '<i class="orn tl" aria-hidden="true"></i><i class="orn tr" aria-hidden="true"></i><i class="orn bl" aria-hidden="true"></i><i class="orn br" aria-hidden="true"></i>';
    html += '<div class="page-meta"><span>الجزء ' + arNum(pg.juz) + '</span><span>الحزب ' + arNum(pg.hizb) + '</span></div>';
    var cur = 0, open = false;
    for (var g = g0; g <= g1; g++) {
      var va = verseAt(g), sn = va[0], an = va[1];
      var surah = state.data.surahs[sn - 1];
      if (sn !== cur) {
        if (open) { html += '</p>'; open = false; }
        cur = sn;
        html += '<div class="page-surah"><span class="ps-orn">۞</span><span class="ps-name">سورة ' + esc(surah.name) + '</span><span class="ps-orn">۞</span></div>';
        if (sn !== 1 && sn !== 9) html += '<p class="page-basmala">' + esc(state.data.meta.basmala) + '</p>';
      }
      if (!open) { html += '<p class="page-text">'; open = true; }
      html += '<span class="pv" data-s="' + sn + '" data-a="' + an + '">' + esc(surah.verses[an - 1]) + ' &#x06DD;' + arNum(an) + ' </span>';
    }
    if (open) html += '</p>';
    html += '<div class="page-foot"><span class="pf-num">' + arNum(p) + '</span><span class="pf-of">' + arNum(total) + '</span></div>';
    html += '</div></div>';

    html += '<nav class="page-nav">';
    html += p > 1 ? '<a class="pn" href="#/page/' + (p - 1) + '">‹ السابقة</a>' : '<span class="pn off">‹ السابقة</span>';
    html += '<button type="button" class="pn-jump" id="page-jump">صفحة ' + arNum(p) + ' من ' + arNum(total) + '</button>';
    html += p < total ? '<a class="pn" href="#/page/' + (p + 1) + '">التالية ›</a>' : '<span class="pn off">التالية ›</span>';
    html += '</nav>';

    html += '<p class="foot">' + esc(state.data.meta.text) + ' — ' + esc(state.data.meta.source) + '</p>';

    app.innerHTML = html;
    document.getElementById('font-tools').hidden = false;
    setTab('mushaf');
    document.title = 'صفحة ' + p + ' — القرآن الكريم';
    store('quran.page', String(p));
    document.getElementById('page-jump').addEventListener('click', openPagePicker);
    updateBar();
    window.scrollTo(0, 0);
    fitPage();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (state.page === p) fitPage(); });
    }
  }

  function openPagePicker() {
    if (!PAGES) return;
    var inner = document.getElementById('sheet-inner');
    var sheet = document.getElementById('sheet');
    var h = '<div class="sheet-head">اختار صفحة · ' + arNum(PAGES.pages.length) + ' صفحة</div><div class="page-grid">';
    for (var i = 1; i <= PAGES.pages.length; i++) {
      h += '<a class="pg' + (i === state.page ? ' on' : '') + '" href="#/page/' + i + '">' + arNum(i) + '</a>';
    }
    h += '</div><button type="button" class="sheet-btn ghost" data-act="close">إلغاء</button>';
    inner.innerHTML = h;
    sheet.hidden = false;
    inner.onclick = function (e) {
      var t = e.target;
      if (t && t.classList && (t.classList.contains('pg') || t.getAttribute('data-act') === 'close')) closeSheet();
    };
    sheet.onclick = function (e) { if (e.target === sheet) closeSheet(); };
  }

  function renderSurah(n, jumpAyah) {
    var s = state.data.surahs[n - 1];
    state.surah = n;
    if (state.revealed.surah !== n) state.revealed = { surah: n };
    player.ayah = 0;
    player.playing = false;
    stopAudio();
    if (player.mode === 'range') { player.rangeFrom = 1; player.rangeTo = s.verses.length; }

    var revealedCount = 0;
    for (var k = 1; k <= s.verses.length; k++) if (state.revealed[k]) revealedCount++;

    var html = '';
    html += '<nav class="crumbs"><a href="#/">← الفهرس</a></nav>';
    html += '<div class="seg"><a class="on" aria-current="page">آية آية</a><a href="#/page/' + pageOfVerse(n, jumpAyah || 1) + '">صفحة</a></div>';
    html += '<header class="surah-head">';
    html += '<div class="kicker">سورة ' + arNum(s.n) + ' من ' + arNum(TOTAL) + '</div>';
    html += '<h1>' + esc(s.name) + '</h1>';
    html += '<div class="meta">' + esc(surahMeta(s)) + ' · الجزء ' + arNum(s.juz[0]) + '</div>';
    html += '</header>';

    html += '<div class="surah-tools">';
    html += '<button type="button" class="btn primary" id="listen">▶ اسمع السورة</button>';
    html += '<button type="button" class="btn' + (state.memo ? ' on' : '') + '" id="memo" aria-pressed="' + (state.memo ? 'true' : 'false') + '">' + (state.memo ? 'وضع الحفظ شغال' : 'وضع الحفظ') + '</button>';
    html += '</div>';

    if (state.memo) {
      html += '<div class="memo-bar">';
      html += '<span class="memo-count">أظهرت ' + arNum(revealedCount) + ' من ' + arNum(s.verses.length) + '</span>';
      html += '<button type="button" class="btn small" id="reveal-next">أظهر الآية اللي بعدها</button>';
      html += '</div>';
    }

    if (s.n !== 1 && s.n !== 9) {
      html += '<p class="basmala">' + esc(state.data.meta.basmala) + '</p>';
    }

    html += '<div class="verses">';
    s.verses.forEach(function (text, i) {
      var num = i + 1;
      html += '<p class="' + verseClass(num) + '" id="v' + num + '" data-ayah="' + num + '">' + esc(text) + ' <span class="ayah-num" aria-label="الآية ' + arNum(num) + '">' + arNum(num) + '</span></p>';
    });
    html += '</div>';

    html += '<nav class="nav">';
    html += s.n > 1
      ? '<a href="#/' + (s.n - 1) + '">السابقة: ' + esc(state.data.surahs[s.n - 2].name) + '</a>'
      : '<a class="disabled">السابقة</a>';
    html += '<a class="primary" href="#/">الفهرس</a>';
    html += s.n < TOTAL
      ? '<a href="#/' + (s.n + 1) + '">التالية: ' + esc(state.data.surahs[s.n].name) + '</a>'
      : '<a class="disabled">التالية</a>';
    html += '</nav>';

    html += '<p class="foot">' + esc(state.data.meta.text) + ' — ' + esc(state.data.meta.source) + '</p>';

    document.documentElement.style.removeProperty('--page-size');
    app.innerHTML = html;
    document.getElementById('font-tools').hidden = false;
    setTab('mushaf');
    document.title = 'سورة ' + s.name + ' — القرآن الكريم';

    document.getElementById('listen').addEventListener('click', function () {
      playAyah(jumpAyah || 1);
    });
    document.getElementById('memo').addEventListener('click', function () {
      state.memo = !state.memo;
      renderSurah(n, jumpAyah);
    });
    var revealBtn = document.getElementById('reveal-next');
    if (revealBtn) revealBtn.addEventListener('click', revealNext);

    var verses = app.querySelectorAll('.verse');
    for (var i = 0; i < verses.length; i++) verses[i].addEventListener('click', onVerseClick);
    bindVerseGestures(s);

    updateBar();
    startObserver(s);

    if (jumpAyah) {
      highlight(jumpAyah, false);
      var target = document.getElementById('v' + jumpAyah);
      if (target) setTimeout(function () { try { target.scrollIntoView({ block: 'center' }); } catch (e) {} }, 60);
      mark('read', s.n, jumpAyah);
    } else {
      window.scrollTo(0, 0);
    }
  }

  function startObserver(s) {
    if (!('IntersectionObserver' in window)) return;
    if (observer) observer.disconnect();
    observer = new IntersectionObserver(function (entries) {
      var changed = false;
      for (var i = 0; i < entries.length; i++) {
        var e = entries[i];
        if (!e.isIntersecting) continue;
        var n = parseInt(e.target.getAttribute('data-ayah'), 10);
        if (mark('read', s.n, n)) {
          e.target.classList.add('read');
          changed = true;
        }
      }
      if (changed) { /* keeps state fresh for the next home render */ }
    }, { rootMargin: '-25% 0px -25% 0px', threshold: 0 });
    var verses = app.querySelectorAll('.verse');
    for (var i = 0; i < verses.length; i++) observer.observe(verses[i]);
  }

  var pressTimer = null;
  var longPressed = false;

  function bindVerseGestures(s) {
    var verses = app.querySelectorAll('.verse');
    for (var i = 0; i < verses.length; i++) {
      (function (el) {
        el.addEventListener('pointerdown', function () {
          longPressed = false;
          clearTimeout(pressTimer);
          pressTimer = setTimeout(function () {
            longPressed = true;
            openSheet(s.n, parseInt(el.getAttribute('data-ayah'), 10));
          }, 550);
        });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (ev) {
          el.addEventListener(ev, function () { clearTimeout(pressTimer); });
        });
      })(verses[i]);
    }
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('اتنسخت'); }).catch(function () { toast('مش قادر أنسخ'); });
    } else {
      toast('النسخ مش متاح في المتصفح ده');
    }
  }

  function shareText(text) {
    if (navigator.share) {
      navigator.share({ text: text }).catch(function () {});
    } else {
      copyText(text);
    }
  }

  function closeSheet() {
    var sheet = document.getElementById('sheet');
    if (sheet) sheet.hidden = true;
  }

  function openSheet(s, a) {
    var surah = state.data.surahs[s - 1];
    if (!surah) return;
    var text = surah.verses[a - 1] || '';
    var marked = isMarked(s, a);
    var sheet = document.getElementById('sheet');
    var inner = document.getElementById('sheet-inner');
    inner.innerHTML =
      '<div class="sheet-head">' + esc(surah.name) + ' · الآية ' + arNum(a) + '</div>' +
      '<button type="button" class="sheet-btn" data-act="mark">' + (marked ? 'إزالة العلامة' : 'حفظ علامة') + '</button>' +
      '<button type="button" class="sheet-btn" data-act="play">▶ اسمع الآية</button>' +
      '<button type="button" class="sheet-btn" data-act="tafsir">تفسير الآية</button>' +
      '<button type="button" class="sheet-btn" data-act="copy">نسخ الآية</button>' +
      '<button type="button" class="sheet-btn" data-act="share">مشاركة</button>' +
      '<button type="button" class="sheet-btn ghost" data-act="close">إلغاء</button>';
    sheet.hidden = false;
    var btns = inner.querySelectorAll('.sheet-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        var act = this.getAttribute('data-act');
        if (act === 'play') {
          state.surah = s;
          player.mode = 'single';
          playAyah(a);
        } else if (act === 'mark') {
          var on = toggleMark(s, a);
          toast(on ? 'اتحفظت العلامة' : 'اتشالت العلامة');
        } else if (act === 'tafsir') {
          location.hash = '#/tafsir/' + s + '/' + a;
        } else if (act === 'copy') {
          copyText(text + ' — سورة ' + surah.name + '، الآية ' + a);
        } else if (act === 'share') {
          shareText(text + ' — سورة ' + surah.name + '، الآية ' + a);
        }
        closeSheet();
      });
    }
    sheet.onclick = function (e) { if (e.target === sheet) closeSheet(); };
  }

  function onVerseClick(e) {
    if (longPressed) { longPressed = false; return; }
    var el = e.currentTarget;
    var n = parseInt(el.getAttribute('data-ayah'), 10);
    if (state.memo && el.classList.contains('memo-hidden')) {
      el.classList.remove('memo-hidden');
      state.revealed[n] = true;
      mark('read', state.surah, n);
      updateMemoCount();
      return;
    }
    playAyah(n);
  }

  function revealNext() {
    var s = state.data.surahs[state.surah - 1];
    for (var i = 1; i <= s.verses.length; i++) {
      if (!state.revealed[i]) {
        state.revealed[i] = true;
        var el = document.getElementById('v' + i);
        if (el) el.classList.remove('memo-hidden');
        mark('read', s.n, i);
        updateMemoCount();
        return;
      }
    }
    toast('كل الآيات ظاهرة');
  }

  function updateMemoCount() {
    var el = document.querySelector('.memo-count');
    if (!el || !state.surah) return;
    var s = state.data.surahs[state.surah - 1];
    var c = 0;
    for (var i = 1; i <= s.verses.length; i++) if (state.revealed[i]) c++;
    el.textContent = 'أظهرت ' + arNum(c) + ' من ' + arNum(s.verses.length);
  }

  function renderListen() {
    var last = parseInt(store('quran.last'), 10);
    var lastAyah = parseInt(store('quran.ayah'), 10);
    var html = '';
    html += '<section class="hero"><h1>السماع</h1><p>ترتيل آية بآية، والآية اللي بتتقرا بتتظلل وتفضل في نص الشاشة.</p></section>';

    if (last >= 1 && last <= TOTAL) {
      var ls = state.data.surahs[last - 1];
      html += '<a class="continue" href="#/' + ls.n + (lastAyah ? '/' + lastAyah : '') + '">';
      html += '<span><span class="label">كمّل السماع من حيث وقفت</span><br><span class="name">سورة ' + esc(ls.name) + (lastAyah ? ' · الآية ' + arNum(lastAyah) : '') + '</span></span>';
      html += '<span class="go">افتح ←</span></a>';
    }

    html += '<section class="card"><div class="k-head"><span class="k-title">القارئ</span></div><div class="reciters">';
    RECITERS.forEach(function (r) {
      html += '<button type="button" class="reciter' + (r.id === player.reciter ? ' on' : '') + '" data-reciter="' + r.id + '">' + esc(r.name) + '</button>';
    });
    html += '</div></section>';

    html += '<section class="card"><div class="k-head"><span class="k-title">السرعة والتكرار</span></div><div class="listen-opts">';
    html += '<label class="opt"><span>السرعة</span><select id="l-rate">' +
      ['0.75', '1', '1.25', '1.5'].map(function (v) {
        return '<option value="' + v + '"' + (parseFloat(v) === player.rate ? ' selected' : '') + '>' + arNum(v.replace('.', '٫')) + '×</option>';
      }).join('') + '</select></label>';
    html += '<label class="opt"><span>التكرار</span><select id="l-repeat">' +
      [['1', 'مرة واحدة'], ['2', 'مرتين'], ['3', '٣ مرات'], ['5', '٥ مرات'], ['10', '١٠ مرات'], ['0', 'بلا نهاية']].map(function (p) {
        return '<option value="' + p[0] + '"' + (parseInt(p[0], 10) === player.repeat ? ' selected' : '') + '>' + p[1] + '</option>';
      }).join('') + '</select></label>';
    html += '</div><p class="hint">التكرار والنطاق بيتظبطوا من ⚙ جوه المشغّل وانت بتسمع.</p></section>';

    html += '<p class="section-note">اختار سورة من الفهرس تحت، وهتلاقي زر «اسمع السورة» جوه السورة.</p>';
    html += listHtml(state.data.surahs);

    app.innerHTML = html;
    document.getElementById('font-tools').hidden = true;
    playerEl.hidden = true;
    document.body.classList.remove('has-player');
    setTab('listen');
    document.title = 'السماع — Quran recited';
    window.scrollTo(0, 0);

    var btns = app.querySelectorAll('.reciter');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        player.reciter = this.getAttribute('data-reciter');
        store('quran.reciter', player.reciter);
        var all = app.querySelectorAll('.reciter');
        for (var k = 0; k < all.length; k++) all[k].classList.remove('on');
        this.classList.add('on');
        var sel = document.getElementById('opt-reciter');
        if (sel) sel.value = player.reciter;
      });
    }
    var rateSel = document.getElementById('l-rate');
    rateSel.addEventListener('change', function () {
      player.rate = parseFloat(rateSel.value);
      store('quran.rate', String(player.rate));
      var sel = document.getElementById('opt-rate');
      if (sel) sel.value = String(player.rate);
      audio.playbackRate = player.rate;
    });
    var repSel = document.getElementById('l-repeat');
    repSel.addEventListener('change', function () {
      player.repeat = parseInt(repSel.value, 10);
      store('quran.repeat', String(player.repeat));
      var sel = document.getElementById('opt-repeat');
      if (sel) sel.value = String(player.repeat);
    });
  }

  function renderTafsir() {
    var html = '';
    html += '<section class="hero"><h1>التفسير</h1><p>المختصر في التفسير تحت كل آية، ويشتغل أوفلاين بعد أول فتح.</p></section>';
    html += '<div class="search"><input id="tq" type="search" inputmode="search" autocomplete="off" placeholder="ابحث باسم السورة أو رقمها" aria-label="ابحث باسم السورة أو رقمها"><span class="icon" aria-hidden="true">⌕</span></div>';
    html += '<div id="tafsir-list"></div>';
    app.innerHTML = html;
    document.getElementById('font-tools').hidden = true;
    playerEl.hidden = true;
    document.body.classList.remove('has-player');
    setTab('tafsir');
    document.title = 'التفسير — Quran recited';
    window.scrollTo(0, 0);

    function paint(q) {
      var wrap = document.getElementById('tafsir-list');
      var nq = normalize(q || '');
      var qn = latinDigits(q || '').replace(/[^0-9]/g, '');
      var shown = state.data.surahs.filter(function (s) { return matches(s, nq, qn); });
      var out = '<ul class="list">';
      shown.forEach(function (s) {
        out += '<li><a class="row" href="#/tafsir/' + s.n + '"><span class="num">' + arNum(s.n) + '</span><span class="row-main"><span class="row-name">' + esc(s.name) + '</span><br><span class="row-meta">' + esc(surahMeta(s)) + '</span></span><span class="chev">‹</span></a></li>';
      });
      out += '</ul>';
      wrap.innerHTML = shown.length ? out : '<p class="empty">مفيش سورة بالاسم ده.</p>';
    }
    paint('');
    var input = document.getElementById('tq');
    input.addEventListener('input', function () { paint(input.value); });
  }

  function renderTafsirSurah(n, jumpAyah) {
    var s = state.data.surahs[n - 1];
    var html = '';
    html += '<nav class="crumbs"><a href="#/tafsir">← التفسير</a></nav>';
    html += '<header class="surah-head"><div class="kicker">التفسير الميسر</div><h1>' + esc(s.name) + '</h1><div class="meta">' + esc(surahMeta(s)) + '</div></header>';
    html += '<div id="tafsir-body"><p class="loading">بجهّز التفسير…</p></div>';
    app.innerHTML = html;
    document.getElementById('font-tools').hidden = true;
    playerEl.hidden = true;
    document.body.classList.remove('has-player');
    setTab('tafsir');
    document.title = 'تفسير سورة ' + s.name + ' — Quran recited';

    loadTafsir().then(function (d) {
      var list = (d.tafsir && d.tafsir[String(s.n)]) || [];
      var body = document.getElementById('tafsir-body');
      if (!body) return;
      var out = '';
      s.verses.forEach(function (v, i) {
        var t = list[i] || 'التفسير مش متاح للآية دي.';
        out += '<article class="tafsir-item" id="t' + (i + 1) + '">';
        out += '<p class="tafsir-ayah">' + esc(v) + ' <span class="ayah-num">' + arNum(i + 1) + '</span></p>';
        out += '<p class="tafsir-text">' + esc(t) + '</p>';
        out += '</article>';
      });
      out += '<p class="foot">المصدر: المختصر في التفسير — عبر alquran.cloud (ar.muyassar).</p>';
      body.innerHTML = out;
      if (jumpAyah) {
        var el = document.getElementById('t' + jumpAyah);
        if (el) setTimeout(function () { try { el.scrollIntoView({ block: 'center' }); } catch (e) {} }, 80);
      } else {
        window.scrollTo(0, 0);
      }
    }).catch(function () {
      var body = document.getElementById('tafsir-body');
      if (body) body.innerHTML = '<p class="empty">مش قادر أحمّل التفسير. اتأكد من الاتصال وجرّب تاني.</p>';
    });
  }

  function renderAbout() {
    var html = '';
    html += '<nav class="crumbs"><a href="#/">← الفهرس</a></nav>';
    html += '<section class="about">';
    html += '<h1>عن التطبيق</h1>';
    html += '<p class="about-ar-name">قرآن يُتلى</p>';
    html += '<p class="about-name">Quran recited</p>';
    html += '<p class="about-dedication">' + esc(DEDICATION_TEXT) + '</p>';
    html += '<p>تطبيق لقراءة القرآن الكريم وسماعه وحفظه: مصحف عثماني، ترتيل آية بآية، تفسير ميسر، وضع حفظ، ختمة وورد يومي. يعمل أوفلاين بعد أول فتح، وبلا إعلانات.</p>';
    html += '<p class="credit">تم إنشاء هذا التطبيق من خلال الطالب / عز الدين سمير</p>';
    html += '<h2>المصادر</h2>';
    html += '<ul class="about-list">';
    html += '<li>نص القرآن: المصحف العثماني برواية حفص عن عاصم من <a href="https://tanzil.net" rel="noopener">مشروع تنزيل</a>، كما هو دون تعديل.</li>';
    html += '<li>قُورن النص كاملًا (٦٢٣٦ آية) بنص quran.com بعد تجريد التشكيل: صفر اختلافات. وترقيم الأجزاء من alquran.cloud.</li>';
    html += '<li>التلاوات: ملفات آية بآية من <a href="https://everyayah.com" rel="noopener">EveryAyah</a>.</li>';
    html += '</ul>';
    html += '<h2>النسخة</h2>';
    html += '<p class="about-version">١٫٠</p>';
    html += '</section>';
    app.innerHTML = html;
    document.getElementById('font-tools').hidden = true;
    playerEl.hidden = true;
    document.body.classList.remove('has-player');
    stopAudio();
    state.surah = 0;
    if (observer) { observer.disconnect(); observer = null; }
    setTab('none');
    document.title = 'عن التطبيق — Quran recited';
    window.scrollTo(0, 0);
  }

  function route() {
    if (!state.data) return;
    var raw = location.hash.replace(/^#\/?/, '');
    if (raw === 'prayer') { renderPrayer(); return; }
    if (raw.indexOf('page/') === 0) { renderPage(parseInt(latinDigits(raw).split('/')[1], 10)); return; }
    if (raw === 'about') { renderAbout(); return; }
    if (raw === 'listen') { renderListen(); return; }
    if (raw === 'tafsir' || raw.indexOf('tafsir/') === 0) {
      var tp = latinDigits(raw).split('/');
      var tn = parseInt(tp[1], 10);
      var ta = parseInt(tp[2], 10);
      if (tn >= 1 && tn <= TOTAL) renderTafsirSurah(tn, ta >= 1 ? ta : 0);
      else renderTafsir();
      return;
    }
    var parts = latinDigits(raw).split('/');
    var n = parseInt(parts[0], 10);
    var a = parseInt(parts[1], 10);
    if (n >= 1 && n <= TOTAL) {
      renderSurah(n, a >= 1 ? a : 0);
    } else {
      state.surah = 0;
      stopAudio();
      if (observer) { observer.disconnect(); observer = null; }
      renderHome();
    }
  }

  function fail(message) {
    app.innerHTML = '<p class="empty">' + esc(message) + '</p>';
  }

  /* ---------------- wiring ---------------- */

  function initOptions() {
    var reciterSel = document.getElementById('opt-reciter');
    reciterSel.innerHTML = RECITERS.map(function (r) {
      return '<option value="' + r.id + '">' + esc(r.name) + '</option>';
    }).join('');
    var savedReciter = store('quran.reciter');
    if (savedReciter) player.reciter = savedReciter;
    reciterSel.value = player.reciter;
    reciterSel.addEventListener('change', function () {
      player.reciter = reciterSel.value;
      store('quran.reciter', player.reciter);
      if (player.ayah) playAyah(player.ayah);
    });

    var rateSel = document.getElementById('opt-rate');
    var savedRate = parseFloat(store('quran.rate'));
    if (isFinite(savedRate)) player.rate = savedRate;
    rateSel.value = String(player.rate);
    rateSel.addEventListener('change', function () {
      player.rate = parseFloat(rateSel.value);
      store('quran.rate', String(player.rate));
      audio.playbackRate = player.rate;
    });

    var repeatSel = document.getElementById('opt-repeat');
    var savedRepeat = store('quran.repeat');
    if (savedRepeat !== null) player.repeat = parseInt(savedRepeat, 10);
    repeatSel.value = String(player.repeat);
    repeatSel.addEventListener('change', function () {
      player.repeat = parseInt(repeatSel.value, 10);
      store('quran.repeat', String(player.repeat));
      if (player.ayah) player.repeatLeft = player.repeat === 0 ? Infinity : player.repeat;
      player.rangeLeft = player.repeat === 0 ? Infinity : player.repeat;
    });

    var rangeSel = document.getElementById('opt-range');
    rangeSel.addEventListener('change', function () {
      player.mode = rangeSel.value;
      document.getElementById('range-inputs').hidden = player.mode !== 'range';
      var s = state.data && state.surah ? state.data.surahs[state.surah - 1] : null;
      if (player.mode === 'range' && s) {
        var from = document.getElementById('range-from');
        var to = document.getElementById('range-to');
        from.max = s.verses.length;
        to.max = s.verses.length;
        from.value = player.ayah || 1;
        to.value = s.verses.length;
        player.rangeFrom = parseInt(from.value, 10);
        player.rangeTo = parseInt(to.value, 10);
        player.rangeLeft = player.repeat === 0 ? Infinity : player.repeat;
      }
    });

    ['range-from', 'range-to'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function (e) {
        var s = state.data.surahs[state.surah - 1];
        var v = parseInt(e.target.value, 10);
        if (!isFinite(v)) v = 1;
        v = Math.max(1, Math.min(s.verses.length, v));
        e.target.value = v;
        if (id === 'range-from') player.rangeFrom = v; else player.rangeTo = v;
        if (player.rangeFrom > player.rangeTo) {
          if (id === 'range-from') { player.rangeTo = player.rangeFrom; document.getElementById('range-to').value = player.rangeFrom; }
          else { player.rangeFrom = player.rangeTo; document.getElementById('range-from').value = player.rangeTo; }
        }
        player.rangeLeft = player.repeat === 0 ? Infinity : player.repeat;
      });
    });
  }

  function zoomPage(step) {
    pageZoom = Math.max(0.8, Math.min(1.8, Math.round((pageZoom + step) * 100) / 100));
    store('quran.pagezoom', String(pageZoom));
    fitPage();
    toast('تكبير الصفحة ' + Math.round(pageZoom * 100) + '٪');
  }
  document.getElementById('font-up').addEventListener('click', function () {
    if (state.page) { zoomPage(0.1); return; }
    setFont(fontPx() + 2);
  });
  document.getElementById('font-down').addEventListener('click', function () {
    if (state.page) { zoomPage(-0.1); return; }
    setFont(fontPx() - 2);
  });
  document.getElementById('p-play').addEventListener('click', togglePlay);
  document.getElementById('p-prev').addEventListener('click', function () { playAyah(Math.max(1, player.ayah - 1)); });
  document.getElementById('p-next').addEventListener('click', function () {
    var s = state.data.surahs[state.surah - 1];
    playAyah(Math.min(s.verses.length, (player.ayah || 0) + 1));
  });
  document.getElementById('p-opts').addEventListener('click', function () {
    optsEl.hidden = !optsEl.hidden;
    this.setAttribute('aria-expanded', optsEl.hidden ? 'false' : 'true');
  });

  function fontPx() {
    var saved = parseInt(store('quran.font'), 10);
    return isFinite(saved) ? saved : DEFAULT_FONT;
  }

  function setFont(px) {
    px = Math.max(MIN_FONT, Math.min(MAX_FONT, px));
    document.documentElement.style.setProperty('--verse-size', px + 'px');
    store('quran.font', String(px));
  }

  document.getElementById('theme').addEventListener('click', function () {
    var cur = store('quran.theme') || 'auto';
    var dark = cur === 'dark' || (cur === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    applyTheme(dark ? 'light' : 'dark');
  });

  window.addEventListener('hashchange', route);
  applyTheme(store('quran.theme') || 'auto');
  setFont(fontPx());
  loadProgress();
  loadWird();
  loadMus();
  loadPrayerCfg();
  startAdhanTimer();
  pushTimesToNative();
  initOptions();

  app.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== app && !(t.classList && t.classList.contains('pv'))) t = t.parentNode;
    if (!t || t === app) return;
    openSheet(parseInt(t.getAttribute('data-s'), 10), parseInt(t.getAttribute('data-a'), 10));
  });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (state.page) fitPage(); }, 250);
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  Promise.all([
    fetch('data/quran.json', { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }),
    fetch('data/pages.json', { cache: 'force-cache' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
  ])
    .then(function (res) {
      var data = res[0];
      if (!data || !data.surahs || data.surahs.length !== TOTAL) throw new Error('بيانات غير مكتملة');
      state.data = data;
      PAGES = res[1];
      PAGE_STARTS = [];
      if (PAGES && PAGES.pages && PAGES.pages.length === TOTAL_PAGES) {
        var acc = 0;
        PAGES.pages.forEach(function (pg) { PAGE_STARTS.push(acc); acc += pg.n; });
        if (acc !== TOTAL_AYAHS) { PAGES = null; PAGE_STARTS = []; }
      } else {
        PAGES = null;
      }
      loadPushConfig().then(function () { paintPushRow(); });
      loadProgress();
      route();
      setTimeout(function () { loadTafsir().catch(function () {}); }, 4000);
    })
    .catch(function () {
      fail('مش قادر أحمّل نص القرآن. اتأكد من الاتصال بالإنترنت وجرّب تحديث الصفحة.');
    });
})();
