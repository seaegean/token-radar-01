// app.js — the Token Launch Radar page.
//
// Reads window.RADAR (written by main.ts from the sealed snapshot), renders
// the board, and answers the filters: search, category, watchlist-only and
// sort. A row opens its detail view, which rebuilds the farm plan with
// dashboard/steps.js — the same generator the board was written with, so the
// page and the board never disagree.
//
// Views are addressable for screenshots and sharing:
//   ?slug=<slug>           open one protocol's detail view
//   ?category=<category>   filter to one category
//   ?watchlist=1           watchlist only
//   ?sort=tvl|change|age   sort the board

(function () {
  'use strict';

  var DATA = window.RADAR || { meta: {}, rows: [] };
  var META = DATA.meta || {};

  // One data row, as main.ts wrote it.
  function rowOf(a) {
    return {
      slug: a[0], name: a[1], rank: a[2], implied: a[3], tvl: a[4],
      category: a[5], chains: a[6], change: a[7], age: a[8],
      watchlist: a[9] === 1, multiple: a[10], momentum: a[11],
      freshness: a[12], reach: a[13]
    };
  }
  var ROWS = DATA.rows.map(rowOf);

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function fmtUsd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2).replace(/\.00$/, '') + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K';
    return '$' + n;
  }
  function fmtFull(n) { return '$' + Number(n).toLocaleString('en-US'); }
  function fmtChange(c) {
    if (c === null || c === undefined) return '<span>n/a</span>';
    var cls = c >= 0 ? 'up' : 'down';
    return '<span class="' + cls + '">' + (c >= 0 ? '+' : '') + c.toFixed(1) + '%</span>';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'n/a';
    if (days >= 365) return (days / 365).toFixed(1).replace(/\.0$/, '') + 'y';
    return days + 'd';
  }

  var params = new URLSearchParams(window.location.search);
  var state = {
    q: params.get('q') || '',
    category: params.get('category') || '',
    watchlist: params.get('watchlist') === '1',
    sort: params.get('sort') || 'rank',
    slug: params.get('slug') || ''
  };

  function visibleRows() {
    var q = state.q.trim().toLowerCase();
    var out = ROWS.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.category && r.category !== state.category) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.indexOf(q) < 0) return false;
      return true;
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl - a.tvl; },
      change: function (a, b) { return (b.change || -1e9) - (a.change || -1e9); },
      age: function (a, b) { return (b.age || -1) - (a.age || -1); }
    }[state.sort] || function (a, b) { return a.rank - b.rank; };
    return out.sort(by);
  }

  function renderMeta() {
    document.getElementById('meta').innerHTML =
      '<b>' + ROWS.length + '</b> ranked · <b>' + (META.watchlist_count || 0) + '</b> watchlist · ' +
      (META.pre_token || 0) + ' pre-token of ' + (META.total_protocols || 0) + ' protocols · snapshot ' + esc(META.as_of || '');
  }

  function renderCategories() {
    var select = document.getElementById('category');
    var cats = [];
    ROWS.forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
    cats.sort();
    cats.forEach(function (c) {
      var opt = document.createElement('option');
      opt.value = c;
      opt.textContent = c;
      select.appendChild(opt);
    });
    select.value = state.category;
  }

  function renderTable() {
    var rows = visibleRows();
    var body = document.getElementById('rows');
    body.innerHTML = rows.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (r.slug === state.slug ? ' class="active"' : '') + '>' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span><br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + fmtUsd(r.tvl) + '</td>' +
        '<td class="num">' + fmtChange(r.change) + '</td>' +
        '<td class="num">' + fmtAge(r.age) + '</td>' +
        '<td class="num"><strong>' + fmtUsd(r.implied) + '</strong></td>' +
        '<td>' + (r.watchlist ? '<span class="tag">Watchlist</span>' : '') + '</td>' +
        '</tr>';
    }).join('');
    document.getElementById('count').textContent =
      rows.length + ' of ' + ROWS.length + ' ranked protocols shown' +
      (state.watchlist ? ' · watchlist only' : '') +
      (state.category ? ' · ' + state.category : '') +
      (state.q ? ' · matching “' + state.q + '”' : '');
    body.querySelectorAll('tr').forEach(function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
    });
  }

  function renderDetail() {
    var panel = document.getElementById('detail');
    var r = ROWS.find(function (x) { return x.slug === state.slug; });
    if (!r) { panel.hidden = true; panel.innerHTML = ''; return; }
    var steps = window.RadarSteps.buildSteps({
      name: r.name, category: r.category, chains: r.chains, tvl_usd: r.tvl
    });
    panel.innerHTML =
      '<h2>' + esc(r.name) + ' <span class="slug">' + esc(r.slug) + '</span></h2>' +
      '<p>Rank ' + r.rank + ' of ' + ROWS.length +
      (r.watchlist ? ' · <span class="tag">Watchlist</span>' : ' · early find below the watchlist floor') +
      ' · records no token in the snapshot.</p>' +
      '<div class="facts">' +
      '<span>Implied value<b>' + fmtFull(r.implied) + '</b></span>' +
      '<span>TVL<b>' + fmtFull(r.tvl) + '</b></span>' +
      '<span>Category<b>' + esc(r.category || '—') + '</b></span>' +
      '<span>Chains<b>' + esc(r.chains.join(', ')) + '</b></span>' +
      '<span>7-day TVL<b>' + (r.change === null ? 'n/a' : (r.change >= 0 ? '+' : '') + r.change.toFixed(1) + '%') + '</b></span>' +
      '<span>Running<b>' + fmtAge(r.age) + '</b></span>' +
      '</div>' +
      '<p>How the value is built: TVL ' + fmtUsd(r.tvl) + ' × category multiple ' + r.multiple +
      ' × momentum ' + r.momentum + ' × freshness ' + r.freshness + ' × reach ' + r.reach +
      ' = <strong>' + fmtFull(r.implied) + '</strong>.</p>' +
      '<h3>How to farm it</h3>' +
      '<ol>' + steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>';
    panel.hidden = false;
  }

  function openDetail(slug) {
    state.slug = slug;
    syncUrl();
    renderTable();
    renderDetail();
    document.getElementById('detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function syncUrl() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.watchlist) p.set('watchlist', '1');
    if (state.sort !== 'rank') p.set('sort', state.sort);
    if (state.slug) p.set('slug', state.slug);
    var next = window.location.pathname + (p.toString() ? '?' + p.toString() : '');
    window.history.replaceState(null, '', next);
  }

  function bind() {
    var q = document.getElementById('q');
    var cat = document.getElementById('category');
    var wl = document.getElementById('watchlist');
    var sort = document.getElementById('sort');
    q.value = state.q;
    wl.checked = state.watchlist;
    sort.value = state.sort;
    q.addEventListener('input', function () { state.q = q.value; state.slug = ''; syncUrl(); renderTable(); renderDetail(); });
    cat.addEventListener('change', function () { state.category = cat.value; state.slug = ''; syncUrl(); renderTable(); renderDetail(); });
    wl.addEventListener('change', function () { state.watchlist = wl.checked; state.slug = ''; syncUrl(); renderTable(); renderDetail(); });
    sort.addEventListener('change', function () { state.sort = sort.value; syncUrl(); renderTable(); });
  }

  renderMeta();
  renderCategories();
  bind();
  renderTable();
  renderDetail();
})();
