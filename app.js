(function () {
  'use strict';

  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  var MIN_FONT = 22;
  var MAX_FONT = 44;
  var DEFAULT_FONT = 28;
  var TOTAL = 114;

  var state = { data: null, query: '' };
  var app = document.getElementById('app');
  var tools = document.getElementById('tools');

  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return AR_DIGITS[+d]; });
  }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
      return value;
    } catch (e) {
      return null;
    }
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
    return String(s).replace(/[٠-٩]/g, function (d) {
      return String(AR_DIGITS.indexOf(d));
    });
  }

  function setFont(px) {
    px = Math.max(MIN_FONT, Math.min(MAX_FONT, px));
    document.documentElement.style.setProperty('--verse-size', px + 'px');
    store('quran.font', String(px));
  }

  function currentFont() {
    var saved = parseInt(store('quran.font'), 10);
    return isFinite(saved) ? saved : DEFAULT_FONT;
  }

  function ayahWord(count) {
    return count <= 10 ? 'آيات' : 'آية';
  }

  function surahMeta(s) {
    return s.place + ' · ' + arNum(s.verses.length) + ' ' + ayahWord(s.verses.length);
  }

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

  function renderHome() {
    var surahs = state.data.surahs;
    var last = parseInt(store('quran.last'), 10);

    var html = '';
    html += '<section class="hero">';
    html += '<h1>القرآن الكريم</h1>';
    html += '<p>' + arNum(TOTAL) + ' سورة · ' + esc(state.data.meta.text) + '</p>';
    html += '</section>';

    html += '<div class="search">';
    html += '<input id="q" type="search" inputmode="search" autocomplete="off" placeholder="ابحث باسم السورة أو رقمها" value="' + esc(state.query) + '" aria-label="ابحث باسم السورة أو رقمها">';
    html += '<span class="icon" aria-hidden="true">⌕</span>';
    html += '</div>';

    if (last >= 1 && last <= TOTAL) {
      var ls = surahs[last - 1];
      html += '<a class="continue" href="#/' + ls.n + '">';
      html += '<span><span class="label">كمّل من حيث وقفت</span><br><span class="name">سورة ' + esc(ls.name) + '</span></span>';
      html += '<span class="go">افتح ←</span>';
      html += '</a>';
    }

    html += '<div id="list-wrap"></div>';
    html += '<p class="foot">النص: ' + esc(state.data.meta.text) + ' — ' + esc(state.data.meta.source) + '</p>';

    app.innerHTML = html;
    tools.hidden = true;
    document.title = 'القرآن الكريم';

    var input = document.getElementById('q');
    input.addEventListener('input', function () {
      state.query = input.value;
      renderList();
    });
    renderList();
  }

  function renderSurah(n) {
    var s = state.data.surahs[n - 1];
    store('quran.last', String(n));

    var html = '';
    html += '<nav class="crumbs"><a href="#/">← الفهرس</a></nav>';
    html += '<header class="surah-head">';
    html += '<div class="kicker">سورة ' + arNum(s.n) + ' من ' + arNum(TOTAL) + '</div>';
    html += '<h1>' + esc(s.name) + '</h1>';
    html += '<div class="meta">' + esc(surahMeta(s)) + '</div>';
    html += '</header>';

    if (s.n !== 1 && s.n !== 9) {
      html += '<p class="basmala">' + esc(state.data.meta.basmala) + '</p>';
    }

    html += '<div class="verses">';
    s.verses.forEach(function (text, i) {
      html += '<p class="verse">' + esc(text) + ' <span class="ayah-num" aria-label="الآية ' + arNum(i + 1) + '">' + arNum(i + 1) + '</span></p>';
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

    app.innerHTML = html;
    tools.hidden = false;
    document.title = 'سورة ' + s.name + ' — القرآن الكريم';
    window.scrollTo(0, 0);
  }

  function route() {
    if (!state.data) return;
    var raw = location.hash.replace(/^#\/?/, '');
    var n = parseInt(latinDigits(raw), 10);
    if (n >= 1 && n <= TOTAL) {
      renderSurah(n);
    } else {
      renderHome();
    }
  }

  function fail(message) {
    app.innerHTML = '<p class="empty">' + esc(message) + '</p>';
  }

  document.getElementById('font-up').addEventListener('click', function () {
    setFont(currentFont() + 2);
  });
  document.getElementById('font-down').addEventListener('click', function () {
    setFont(currentFont() - 2);
  });

  window.addEventListener('hashchange', route);

  setFont(currentFont());

  fetch('data/quran.json', { cache: 'force-cache' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      if (!data || !data.surahs || data.surahs.length !== TOTAL) {
        throw new Error('بيانات غير مكتملة');
      }
      state.data = data;
      route();
    })
    .catch(function () {
      fail('مش قادر أحمّل نص القرآن. اتأكد من الاتصال بالإنترنت وجرّب تحديث الصفحة.');
    });
})();
