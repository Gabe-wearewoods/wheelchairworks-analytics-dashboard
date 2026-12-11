/* Wheelchair Works | Website and shop analytics dashboard
   Renders the JSON served by the Apps Script data layer. */
(function () {
  'use strict';

  var CFG = window.WW_DASHBOARD || {};
  var TZ = CFG.timeZone || 'America/Vancouver';
  var params = new URLSearchParams(location.search);
  var API = params.get('api');
  var KEY = params.get('k');
  var LOCAL = params.get('data') || CFG.previewData; // sample data file, used for previews and QA only
  var app = document.getElementById('app');
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  var state = { data: null, range: null, metric: 'users', allButtons: false, allPages: false, allProducts: false };
  try { state.range = localStorage.getItem('wwDash:range'); } catch (e) { /* storage unavailable */ }

  /* ---------------- formatting ---------------- */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function fmtInt(v) { return isNum(v) ? Math.round(v).toLocaleString('en-CA') : '0'; }
  function fmtCompact(v) {
    if (!isNum(v)) return '0';
    if (Math.abs(v) >= 10000) return (v / 1000).toFixed(v >= 100000 ? 0 : 1).replace(/\.0$/, '') + 'k';
    return fmtInt(v);
  }
  function fmtPct(v, digits) {
    if (!isNum(v)) return '0%';
    var p = v * 100;
    var d = digits != null ? digits : (p !== 0 && Math.abs(p) < 10 ? 1 : 0);
    return p.toFixed(d) + '%';
  }
  function currency() { return (state.data && state.data.shop && state.data.shop.currency) || 'CAD'; }
  function fmtMoney(v, cents) {
    var n = isNum(v) ? v : 0;
    return new Intl.NumberFormat('en-CA', { style: 'currency', currency: currency(), currencyDisplay: 'narrowSymbol',
      minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }).format(n);
  }
  function fmtDur(sec) {
    if (!isNum(sec)) return '0:00';
    var m = Math.floor(sec / 60), s = Math.round(sec % 60);
    if (s === 60) { m += 1; s = 0; }
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function ymdParts(ymd) { var p = String(ymd).slice(0, 10).split('-'); return { y: p[0], m: Number(p[1]), d: Number(p[2]) }; }
  function fmtShort(ymd) { var p = ymdParts(ymd); return MONTHS[p.m - 1] + ' ' + p.d; }
  function fmtLong(ymd) { var p = ymdParts(ymd); return MONTHS[p.m - 1] + ' ' + p.d + ', ' + p.y; }
  function fmtDateTime(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    var date = new Intl.DateTimeFormat('en-US', { timeZone: TZ, month: 'short', day: 'numeric' }).format(d);
    var time = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(d);
    return date + ', ' + time + ' ' + (CFG.timeZoneLabel || '');
  }
  function plural(n, one, many) { return n === 1 ? one : (many || one + 's'); }
  function sum(list, key) { return (list || []).reduce(function (a, r) { return a + (r[key] || 0); }, 0); }
  function todayYmd() { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); }
  function addDays(ymd, n) { var d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function ratio(a, b) { return b ? a / b : 0; }

  /* ---------------- small components ---------------- */
  var ICON_UP = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 10V2.5M2.6 5.8L6 2.4l3.4 3.4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  var ICON_BUILD = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M1 13h12M3 13V6h8v7M5 6V3h4v3" fill="none" stroke="#05173a" stroke-width="1.4"/></svg>';

  function info(text) {
    return '<span class="info-wrap"><button class="info" type="button" aria-label="About this metric">i</button>' +
      '<span class="info-tip" role="tooltip">' + esc(text) + '</span></span>';
  }
  /* Change against the previous period, shown only when it is an improvement. opts.points: percentage points for rates. */
  function delta(cur, prev, opts) {
    opts = opts || {};
    if (!isNum(cur) || !isNum(prev)) return '';
    var diff, label;
    if (opts.points) {
      diff = (cur - prev) * 100;
      if (diff < 0.05) return '';
      label = '+' + diff.toFixed(1) + ' pts';
    } else {
      if (prev === 0) return cur > 0 ? '<span class="delta delta-up">New this period</span>' : '';
      diff = (cur - prev) / prev;
      if (diff < 0.005) return '';
      label = '+' + (diff < 0.1 ? (diff * 100).toFixed(1) : Math.round(diff * 100)) + '%';
    }
    return '<span class="delta delta-up" title="Compared with the previous period">' + ICON_UP + esc(label) + '</span>';
  }
  function pendingNote(title, text) {
    return '<div class="pending-note"><div class="pending-card" role="note"><span class="p-icon">' + ICON_BUILD + '</span>' +
      '<strong>' + esc(title) + '</strong>' + (text ? '<p>' + esc(text) + '</p>' : '') + '</div></div>';
  }
  function pendingWrap(inner, title, text) {
    return '<div class="is-pending"><div class="pending-content" aria-hidden="true">' + inner + '</div>' + pendingNote(title, text) + '</div>';
  }
  function skeletonCards(n) {
    var one = '<div class="card"><span class="skel" style="width:40%"></span><div style="height:18px"></div><span class="skel skel-lg"></span>' +
      '<div style="height:24px"></div><span class="skel" style="width:90%"></span><div style="height:12px"></div><span class="skel" style="width:70%"></span></div>';
    var out = '';
    for (var i = 0; i < n; i++) out += one;
    return '<div class="grid grid-' + (n > 1 ? '2' : '2w') + '">' + out + '</div>';
  }
  function sectionHead(num, title, desc, source, sourceNote) {
    return '<header class="section-head"><span class="section-num">' + num + '</span>' +
      '<div><h2 class="section-title">' + esc(title) + '</h2><p class="section-desc">' + esc(desc) + '</p></div>' +
      '<p class="section-source">Source<strong>' + esc(source) + '</strong>' + esc(sourceNote || '') + '</p></header>';
  }
  function card(title, sub, body, opts) {
    opts = opts || {};
    return '<div class="card' + (opts.dark ? ' card-dark' : '') + '">' +
      '<div class="card-head"><div><div class="card-title">' + esc(title) + (opts.tip ? info(opts.tip) : '') + '</div>' +
      (sub ? '<p class="card-sub">' + esc(sub) + '</p>' : '') + '</div>' + (opts.right || '') + '</div>' +
      '<div class="card-body">' + body + '</div></div>';
  }
  function stat(label, value, note) {
    return '<div class="stat"><div class="stat-label">' + esc(label) + '</div><div class="stat-value">' + value + '</div>' +
      (note ? '<div class="stat-note">' + note + '</div>' : '') + '</div>';
  }
  function barList(items, opts) {
    opts = opts || {};
    if (!items || !items.length) return '<p class="empty">' + esc(opts.empty || 'No data for this period.') + '</p>';
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([0.0001]));
    return '<ul class="bars">' + items.map(function (i) {
      var w = Math.max(0, Math.min(100, i.value / max * 100));
      return '<li class="bar-row" title="' + esc(i.label + ': ' + i.primary) + '"><span class="bar-label">' + esc(i.label) + (i.small ? '<small>' + esc(i.small) + '</small>' : '') + '</span>' +
        '<span class="bar-value">' + esc(i.primary) + (i.secondary ? '<span>' + esc(i.secondary) + '</span>' : '') + '</span>' +
        '<span class="bar-track"><span class="bar-fill" style="width:' + w.toFixed(2) + '%"></span></span></li>';
    }).join('') + '</ul>';
  }
  function shareItems(rows, labelKey, valueKey, unit) {
    var total = sum(rows, valueKey) || 1;
    return (rows || []).map(function (r) {
      return { label: r[labelKey], value: r[valueKey], primary: fmtPct(r[valueKey] / total), secondary: fmtInt(r[valueKey]) + ' ' + plural(r[valueKey], unit) };
    });
  }
  function inlineBar(value, max, text) {
    var w = max ? Math.max(2, Math.round(value / max * 64)) : 2;
    return '<span class="inline-bar">' + esc(text) + '<i style="width:' + w + 'px" aria-hidden="true"></i></span>';
  }
  function table(head, rows, empty, cols) {
    return '<div class="table-wrap"><table><thead><tr>' + head.map(function (h) {
      return '<th' + (h.num ? ' class="num"' : '') + '>' + esc(h.label) + '</th>';
    }).join('') + '</tr></thead><tbody>' + (rows || '<tr><td colspan="' + (cols || head.length) + '" class="empty">' + esc(empty) + '</td></tr>') + '</tbody></table></div>';
  }
  function kpi(o) {
    return '<article class="card kpi' + (o.accent ? ' is-accent' : '') + '">' +
      '<div class="kpi-head"><span class="kpi-label">' + esc(o.label) + '</span>' + (o.tip ? info(o.tip) : '') + '</div>' +
      '<div class="kpi-value">' + o.value + '</div>' +
      '<div class="kpi-foot">' + (o.delta || '') + (o.note ? '<span>' + esc(o.note) + '</span>' : '') + '</div></article>';
  }

  /* ---------------- series helpers ---------------- */
  function fillSeries(list, key, startYmd, days) {
    var map = {};
    (list || []).forEach(function (r) { map[r.date] = r[key] || 0; });
    var out = [];
    for (var i = 0; i < days; i++) { var k = addDays(startYmd, i); out.push({ date: k, v: map[k] || 0 }); }
    return out;
  }
  function weekly(series, avg) {
    var out = [];
    for (var i = 0; i < series.length; i += 7) {
      var chunk = series.slice(i, i + 7);
      var total = chunk.reduce(function (a, c) { return a + c.v; }, 0);
      out.push({ date: chunk[0].date, end: chunk[chunk.length - 1].date, v: avg ? total / chunk.length : total });
    }
    return out;
  }
  function niceStep(v) {
    if (v <= 0) return 1;
    var mag = Math.pow(10, Math.floor(Math.log10(v))), n = v / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
  }

  /* ---------------- line chart: current vs previous period ---------------- */
  function drawLine(el) {
    var cfg = JSON.parse(el.getAttribute('data-chart') || '{}');
    var cur = cfg.cur || [], prev = cfg.prev || [];
    if (!cur.length) { el.innerHTML = '<p class="empty">No visits recorded in this period.</p>'; return; }
    var W = Math.max(280, el.clientWidth), H = 260, top = 16, bottom = 28, left = 40;
    var plotW = W - left, plotH = H - top - bottom, n = cur.length;
    var max = Math.max.apply(null, cur.concat(prev).map(function (d) { return d.v; }).concat([1]));
    var step = niceStep(max / 3);
    max = Math.ceil(max / step) * step;
    var x = function (i) { return left + (n === 1 ? plotW / 2 : i / (n - 1) * plotW); };
    var y = function (v) { return top + plotH - v / max * plotH; };
    var path = function (s) { return s.map(function (d, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(d.v).toFixed(1); }).join(''); };
    var p = ['<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" role="img" aria-label="' + esc(cfg.label) + ' for the period">'];
    for (var g = 0; g <= max; g += step) {
      p.push('<line class="grid-line" x1="' + left + '" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '"/>');
      p.push('<text x="' + (left - 8) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + fmtCompact(g) + '</text>');
    }
    p.push('<path class="area-cur" d="' + path(cur) + 'L' + x(n - 1) + ' ' + y(0) + 'L' + x(0) + ' ' + y(0) + 'Z"/>');
    if (prev.length) p.push('<path class="line-prev" d="' + path(prev.slice(0, n)) + '"/>');
    p.push('<path class="line-cur" d="' + path(cur) + '"/>');
    var labels = [0, Math.floor((n - 1) / 2), n - 1].filter(function (v, i, a) { return a.indexOf(v) === i; });
    labels.forEach(function (i) {
      var anchor = i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle';
      p.push('<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="' + anchor + '">' + fmtShort(cur[i].date) + '</text>');
    });
    p.push('<line class="cross" x1="0" x2="0" y1="' + top + '" y2="' + (top + plotH) + '"/><circle class="dot" r="4.5" cx="0" cy="0"/>');
    p.push('<rect class="hit" x="' + left + '" y="0" width="' + plotW + '" height="' + H + '"/></svg><div class="tip-float" aria-hidden="true"></div>');
    el.innerHTML = p.join('');
    var svg = el.querySelector('svg'), tip = el.querySelector('.tip-float'), cross = el.querySelector('.cross'), dot = el.querySelector('.dot');
    function show(i) {
      var px = x(i), py = y(cur[i].v), scale = svg.clientWidth / W;
      cross.setAttribute('x1', px); cross.setAttribute('x2', px);
      dot.setAttribute('cx', px); dot.setAttribute('cy', py);
      var when = cfg.weekly ? 'Week of ' + fmtShort(cur[i].date) : fmtLong(cur[i].date);
      var html = '<div class="t-date">' + esc(when) + '</div><div class="t-row"><span class="t-key"></span><b>' + fmtInt(cur[i].v) + '</b> ' + esc(cfg.unit) + '</div>';
      if (prev[i]) html += '<div class="t-row"><span class="t-key is-prev"></span>' + fmtInt(prev[i].v) + ' previous period</div>';
      tip.innerHTML = html;
      tip.style.left = Math.min(Math.max(px * scale, 90), el.clientWidth - 90) + 'px';
      tip.style.top = (py * scale) + 'px';
      tip.classList.add('is-on'); el.classList.add('is-hover');
    }
    function hide() { tip.classList.remove('is-on'); el.classList.remove('is-hover'); }
    svg.addEventListener('pointermove', function (ev) {
      var r = svg.getBoundingClientRect();
      var vx = (ev.clientX - r.left) / r.width * W;
      show(Math.max(0, Math.min(n - 1, Math.round((vx - left) / plotW * (n - 1)))));
    });
    svg.addEventListener('pointerleave', hide);
  }

  /* ---------------- column chart ---------------- */
  function drawCols(el) {
    var cfg = JSON.parse(el.getAttribute('data-chart') || '{}');
    var data = cfg.series || [];
    var fmt = cfg.money ? function (v) { return fmtMoney(v); } : fmtInt;
    if (!data.length || !data.some(function (d) { return d.v > 0; })) { el.innerHTML = '<p class="empty">' + esc(cfg.empty || 'Nothing recorded in this period.') + '</p>'; return; }
    var W = Math.max(240, el.clientWidth), H = 180, top = 20, bottom = 26;
    var plotH = H - top - bottom, n = data.length, gap = n > 60 ? 1 : 2;
    var bw = Math.max(1, (W - gap * (n - 1)) / n);
    var max = Math.max.apply(null, data.map(function (d) { return d.v; }).concat([1]));
    var unitFor = function (v) { return cfg.money ? '' : ' ' + (v === 1 ? cfg.one || cfg.unit : cfg.unit); };
    var p = ['<svg viewBox="0 0 ' + W + ' ' + H + '" height="' + H + '" role="img" aria-label="' + esc(cfg.unit) + ' per ' + (cfg.weekly ? 'week' : 'day') + ', peak ' + fmt(max) + '">'];
    p.push('<line class="grid-line" x1="0" x2="' + W + '" y1="' + top + '" y2="' + top + '"/>');
    p.push('<text x="' + W + '" y="' + (top - 7) + '" text-anchor="end">Peak ' + fmt(max) + esc(unitFor(max)) + '</text>');
    p.push('<line class="axis" x1="0" x2="' + W + '" y1="' + (top + plotH) + '" y2="' + (top + plotH) + '"/>');
    data.forEach(function (d, i) {
      var h = d.v ? Math.max(2, d.v / max * plotH) : 0, xx = i * (bw + gap);
      p.push('<rect class="col" x="' + xx.toFixed(2) + '" y="' + (top + plotH - h).toFixed(2) + '" width="' + bw.toFixed(2) + '" height="' + h.toFixed(2) + '" rx="' + Math.min(3, bw / 2) + '"/>');
      p.push('<rect class="hit" data-i="' + i + '" x="' + (xx - gap / 2).toFixed(2) + '" y="0" width="' + (bw + gap).toFixed(2) + '" height="' + H + '"/>');
    });
    [0, n - 1].forEach(function (i, k) {
      p.push('<text x="' + (k ? W : 0) + '" y="' + (H - 6) + '" text-anchor="' + (k ? 'end' : 'start') + '">' + fmtShort(data[i].date) + '</text>');
    });
    p.push('</svg><div class="tip-float" aria-hidden="true"></div>');
    el.innerHTML = p.join('');
    var tip = el.querySelector('.tip-float'), cols = el.querySelectorAll('.col'), svg = el.querySelector('svg');
    el.querySelectorAll('.hit').forEach(function (hit) {
      hit.addEventListener('pointerenter', function () {
        var i = Number(hit.getAttribute('data-i')), c = cols[i], scale = svg.clientWidth / W;
        cols.forEach(function (x) { x.classList.remove('is-active'); });
        c.classList.add('is-active');
        var when = cfg.weekly ? 'Week of ' + fmtShort(data[i].date) : fmtLong(data[i].date);
        tip.innerHTML = '<div class="t-date">' + esc(when) + '</div><b>' + fmt(data[i].v) + '</b>' + esc(unitFor(data[i].v));
        var cx = (Number(c.getAttribute('x')) + bw / 2) * scale;
        tip.style.left = Math.min(Math.max(cx, 80), el.clientWidth - 80) + 'px';
        tip.style.top = (Math.min(Number(c.getAttribute('y')), top + plotH - 2) * scale) + 'px';
        tip.classList.add('is-on');
      });
      hit.addEventListener('pointerleave', function () { tip.classList.remove('is-on'); cols.forEach(function (x) { x.classList.remove('is-active'); }); });
    });
  }
  function colsChart(series, unit, weeklyMode, empty, money) {
    var one = { leads: 'lead', orders: 'order', visitors: 'visitor' }[unit];
    return '<div class="chart js-cols" data-chart="' + esc(JSON.stringify({ series: series, unit: unit, one: one, weekly: weeklyMode, empty: empty, money: !!money })) + '"></div>';
  }

  /* ---------------- funnel ---------------- */
  function funnel(steps, unit) {
    var first = steps.length ? steps[0].value : 0;
    if (!first) return '<p class="empty">Nothing recorded in this period.</p>';
    var max = Math.max.apply(null, steps.map(function (s) { return s.value; }).concat([1]));
    return '<ol class="funnel">' + steps.map(function (s, i) {
      var w = Math.max(1.5, s.value / max * 100);
      var conv = i ? '<span class="f-rate">' + fmtPct(ratio(s.value, first)) + ' of starts</span>' : '<span class="f-rate">Starting point</span>';
      return '<li class="f-row"><div class="f-text"><span class="f-label">' + esc(s.label) + '</span><span class="f-value"><b>' + fmtInt(s.value) + '</b> ' + esc(plural(s.value, unit)) + conv + '</span></div>' +
        '<span class="f-track"><span class="f-fill" style="width:' + w.toFixed(2) + '%"></span></span></li>';
    }).join('') + '</ol>';
  }

  /* ---------------- sections ---------------- */
  function R() { return state.data.ga.ranges[state.range]; }
  function S() { var s = state.data.shop; return s && s.status === 'ok' && s.ranges ? s.ranges[state.range] : null; }
  function rangeInfo() {
    return (state.data.ranges || []).filter(function (r) { return r.key === state.range; })[0] || { key: state.range, label: state.range, days: 28 };
  }
  /* Tracking counts as ready once it has recorded something, or 3 days after it went live. */
  function trackingReady(tr) {
    if (!tr || tr.status !== 'ok') return false;
    if ((tr.totals.clicks || 0) > 0 || (tr.totals.leads || 0) > 0) return true;
    var start = state.data.trackingStart;
    return !start || start <= addDays(todayYmd(), -3);
  }
  function act(tr, name) { return (tr.actions && tr.actions[name]) || { count: 0, users: 0, prev: 0 }; }

  function renderMeta(d) {
    document.getElementById('meta').innerHTML =
      '<div><dt>Website</dt><dd>' + esc(d.site || 'wheelchairworks.ca') + '</dd></div>' +
      '<div><dt>Online shop</dt><dd>shop.wheelchairworks.ca</dd></div>' +
      '<div><dt>Last refreshed</dt><dd>' + esc(fmtDateTime(d.generatedAt)) + '</dd></div>' +
      '<div><dt>Status</dt><dd><span id="sync" class="sync sync-updating">Updating</span></dd></div>';
  }

  function renderLive(l) {
    var live = document.getElementById('live');
    if (l && l.status === 'ok' && isNum(l.activeUsers)) {
      var n = l.activeUsers, s = l.shopUsers;
      live.innerHTML = '<span class="live-dot" aria-hidden="true"></span><span><b>' + fmtInt(n) + '</b> on the site' +
        (isNum(s) ? ' · <b>' + fmtInt(s) + '</b> in the shop' : '') + ' now</span>';
      live.title = 'Active in the last 30 minutes, from Google Analytics realtime';
      live.hidden = false;
    }
  }

  function renderRangeSeg() {
    var seg = document.getElementById('rangeSeg');
    seg.innerHTML = (state.data.ranges || []).map(function (r) {
      return '<button type="button" data-range="' + esc(r.key) + '" aria-pressed="' + (r.key === state.range) + '">' + esc(r.label.replace(/^Last /, '')) + '</button>';
    }).join('');
    document.getElementById('compareNote').textContent = 'Compared with the ' + rangeInfo().days + ' days before';
    document.getElementById('filters').hidden = false;
  }

  function renderOverview() {
    var r = R(), c = r.totals.cur, p = r.totals.prev, ri = rangeInfo();
    var tr = r.tracking || {}, tok = trackingReady(tr), sh = S();
    var tiles = [
      kpi({ label: 'Visitors', value: fmtInt(c.users), delta: delta(c.users, p.users), tip: 'People who visited wheelchairworks.ca at least once in the period (Google Analytics active users).' }),
      kpi({ label: 'New visitors', value: fmtInt(c.newUsers), delta: delta(c.newUsers, p.newUsers), tip: 'People visiting the site for the first time.' }),
      kpi({ label: 'Sessions', value: fmtInt(c.sessions), delta: delta(c.sessions, p.sessions), tip: 'Visits to the site. One person can have several sessions.' }),
      kpi({ label: 'Page views', value: fmtInt(c.views), delta: delta(c.views, p.views), note: c.viewsPerSession + ' per session', tip: 'Pages viewed, including repeated views of the same page.' }),
      kpi({ label: 'Engagement rate', value: fmtPct(c.engagementRate), delta: delta(c.engagementRate, p.engagementRate, { points: true }), tip: 'Share of sessions that lasted over 10 seconds, viewed two or more pages, or included a lead.' }),
      kpi({ label: 'Time per visitor', value: fmtDur(c.engagementPerUser), delta: delta(c.engagementPerUser, p.engagementPerUser), note: 'minutes', tip: 'Average time each visitor actively spent on the site, with the page in focus.' }),
      kpi({ label: 'Leads', accent: true, value: tok ? fmtInt(tr.totals.leads) : '<small>Collecting</small>', delta: tok ? delta(tr.totals.leads, tr.totals.prevLeads) : '',
        note: tok ? 'Calls, emails, forms and funding tools' : 'Tracking just installed', tip: 'Phone link clicks, email link clicks, RAHA application forms sent and funding tools completed.' }),
      (sh && sh.ecommerce)
        ? kpi({ label: 'Online sales', value: fmtMoney(sh.totals.cur.revenue), delta: delta(sh.totals.cur.revenue, sh.totals.prev.revenue),
            note: fmtInt(sh.totals.cur.purchases) + ' ' + plural(sh.totals.cur.purchases, 'order') + ' in the shop', tip: 'Revenue from orders placed in the Shopify store, from its own Google Analytics property.' })
        : kpi({ label: 'Engaged shop visits', value: sh ? fmtInt(sh.totals.cur.engagedSessions) : '<small>Connecting</small>', delta: sh ? delta(sh.totals.cur.engagedSessions, sh.totals.prev.engagedSessions) : '',
            note: sh ? fmtInt(sh.totals.cur.users) + ' shop visitors' : '', tip: 'Sessions in the Shopify store that lasted over 10 seconds or viewed two or more pages, from the store’s own Google Analytics property.' })
    ];
    var startCur = addDays(todayYmd(), -(ri.days - 1)), startPrev = addDays(startCur, -ri.days);
    var weeklyMode = ri.days > 120, key = state.metric;
    var cur = fillSeries(r.trend.cur, key, startCur, ri.days), prev = fillSeries(r.trend.prev, key, startPrev, ri.days);
    if (weeklyMode) { cur = weekly(cur, true); prev = weekly(prev, true); }
    var showPrev = sum(cur, 'v') > sum(prev, 'v');
    if (!showPrev) prev = [];
    var unitMap = { users: 'visitors', sessions: 'sessions', views: 'page views' };
    var toggle = '<div class="toggle" role="group" aria-label="Metric">' + [['users', 'Visitors'], ['sessions', 'Sessions'], ['views', 'Page views']].map(function (m) {
      return '<button type="button" data-metric="' + m[0] + '" aria-pressed="' + (m[0] === key) + '">' + m[1] + '</button>';
    }).join('') + '</div>';
    var chart = '<div class="chart js-line" data-chart="' + esc(JSON.stringify({ cur: cur, prev: prev, unit: unitMap[key], label: unitMap[key], weekly: weeklyMode })) + '"></div>' +
      '<div class="key"><span><i class="is-line" style="background:var(--c1)"></i>' + esc(ri.label) + '</span>' + (showPrev ? '<span><i class="is-dash"></i>Previous ' + ri.days + ' days</span>' : '') + '</div>';
    return '<section class="section wrap" id="overview">' +
      sectionHead('01', 'Overview', 'The headline numbers for the selected period, compared with the period before.', 'Google Analytics', ri.label) +
      '<div class="grid grid-kpi-4">' + tiles.join('') + '</div>' +
      '<div class="mt">' + card('Visits over time', weeklyMode ? 'Daily average, by week' : 'Per day', chart, { right: toggle }) + '</div></section>';
  }

  var LEAD_LABELS = { phone_click: 'Phone call', email_click: 'Email', lead_form_submit: 'RAHA application', tool_complete: 'Funding tool completed' };

  function renderLeads() {
    var r = R(), tr = r.tracking || {}, ri = rangeInfo();
    var head = sectionHead('02', 'Leads and contact', 'Every way a visitor reaches out: calls, emails, the RAHA application form and the two funding tools.', 'Google Analytics', 'Site-wide tracking');
    if (!trackingReady(tr)) return '<section class="section wrap" id="leads">' + head + pendingWrap(skeletonCards(2), 'Collecting the first results', '') + '</section>';

    var phone = act(tr, 'phone_click'), email = act(tr, 'email_click'), form = act(tr, 'lead_form_submit'), start = act(tr, 'lead_form_start');
    var tool = act(tr, 'tool_complete'), dl = act(tr, 'tool_download'), dirs = act(tr, 'directions_click'), shop = act(tr, 'shop_click');
    var tile = function (tag, desc, a, unit, rows, tip) {
      return '<article class="card form-tile"><span class="tag">' + esc(tag) + '</span>' +
        '<div class="kpi-head"><span class="kpi-label">' + esc(desc) + '</span>' + info(tip) + '</div>' +
        '<div class="kpi-value">' + fmtInt(a.count) + '<small>' + plural(a.count, unit) + '</small></div>' +
        '<div class="kpi-foot">' + delta(a.count, a.prev) + '</div><dl>' + rows + '</dl></article>';
    };
    var tiles = [
      tile('Phone', 'Taps on the phone number', phone, 'call', '<div><dt>Callers</dt><dd>' + fmtInt(phone.users) + '</dd></div><div><dt>Previous period</dt><dd>' + fmtInt(phone.prev) + '</dd></div>',
        'Clicks or taps on any phone link on the site. On a phone this opens the dialler.'),
      tile('Email', 'Clicks on the email address', email, 'email', '<div><dt>Visitors</dt><dd>' + fmtInt(email.users) + '</dd></div><div><dt>Previous period</dt><dd>' + fmtInt(email.prev) + '</dd></div>',
        'Clicks on info@wheelchairworks.ca links. This opens the visitor’s email app.'),
      tile('RAHA form', 'RAHA applications sent', form, 'application', '<div><dt>Started</dt><dd>' + fmtInt(start.count) + '</dd></div><div><dt>Completion</dt><dd>' + (start.count ? fmtPct(Math.min(1, ratio(form.count, start.count))) : 'No starts') + '</dd></div>',
        'The RAHA application form on the RAHA page. Started: visitors who clicked into the form.'),
      tile('Funding tools', 'Funding tools completed', tool, 'completion', '<div><dt>Started</dt><dd>' + fmtInt(act(tr, 'tool_start').count) + '</dd></div><div><dt>PDFs downloaded</dt><dd>' + fmtInt(dl.count) + '</dd></div>',
        'Visitors who reached the results of the funding matcher or the RAHA rebate estimator.')
    ];
    var sessions = r.totals.cur.sessions || 0;
    var strip = '<div class="card card-dark mt"><div class="stats">' +
      stat('Total leads', '<span class="hero-num">' + fmtInt(tr.totals.leads) + '</span>', delta(tr.totals.leads, tr.totals.prevLeads)) +
      stat('Lead rate', fmtPct(ratio(tr.totals.leads, sessions)), 'Leads per session') +
      stat('Directions opened', fmtInt(dirs.count), 'Google Maps links to the showroom') +
      stat('Sent to the shop', fmtInt(shop.count), 'Clicks into shop.wheelchairworks.ca') +
      '</div></div>';

    var startCur = addDays(todayYmd(), -(ri.days - 1)), weeklyMode = ri.days > 120;
    var series = fillSeries(tr.leadsTrend || [], 'count', startCur, ri.days);
    if (weeklyMode) series = weekly(series, false);
    var byPage = {};
    (tr.leadsByPage || []).forEach(function (x) { var k = x.path; byPage[k] = byPage[k] || { path: k, total: 0, kinds: {} }; byPage[k].total += x.count; byPage[k].kinds[x.event] = (byPage[k].kinds[x.event] || 0) + x.count; });
    var pages = Object.keys(byPage).map(function (k) { return byPage[k]; }).sort(function (a, b) { return b.total - a.total; });
    var maxLp = Math.max.apply(null, pages.map(function (x) { return x.total; }).concat([1]));
    var lpRows = pages.slice(0, 12).map(function (x) {
      var kinds = Object.keys(x.kinds).sort(function (a, b) { return x.kinds[b] - x.kinds[a]; }).map(function (k) { return (LEAD_LABELS[k] || k) + ' ' + x.kinds[k]; }).join(', ');
      return '<tr><td><div class="cell-main">' + esc(x.path) + '</div><div class="cell-sub">' + esc(kinds) + '</div></td><td class="num">' + inlineBar(x.total, maxLp, fmtInt(x.total)) + '</td></tr>';
    }).join('');
    var callRows = (tr.callsFrom || []).slice(0, 10).map(function (x) {
      return '<tr><td><div class="cell-main">' + esc(x.section) + '</div><div class="cell-sub">' + esc(x.path) + '</div></td><td class="num">' + fmtInt(x.count) + '</td></tr>';
    }).join('');

    return '<section class="section wrap" id="leads">' + head +
      '<div class="grid grid-kpi-4 grid-forms">' + tiles.join('') + '</div>' + strip +
      '<div class="grid grid-2w mt">' +
        card('Leads over time', weeklyMode ? 'Per week, all lead types' : 'Per day, all lead types', colsChart(series, 'leads', weeklyMode, 'No leads in this period.')) +
        card('Leads by traffic source', 'Where the visitors who became leads came from', barList((tr.leadsByChannel || []).map(function (x) { return { label: x.label, value: x.count, primary: fmtInt(x.count) + ' ' + plural(x.count, 'lead') }; }), { empty: 'No leads in this period.' })) +
      '</div>' +
      '<div class="grid grid-2 mt">' +
        card('Leads by page', 'The page the visitor was on, with the type of lead', table([{ label: 'Page' }, { label: 'Leads', num: true }], lpRows, 'No leads in this period.')) +
        card('Where calls start', 'The section of the page where the phone number was tapped', table([{ label: 'Section and page' }, { label: 'Calls', num: true }], callRows, 'No calls in this period.')) +
      '</div></section>';
  }

  function renderTools() {
    var r = R(), tr = r.tracking || {};
    var head = sectionHead('03', 'Funding tools', 'How far visitors get in the funding matcher and the RAHA rebate estimator, step by step.', 'Google Analytics', 'Visitors per step');
    if (!trackingReady(tr)) return '<section class="section wrap" id="tools">' + head + pendingWrap(skeletonCards(2), 'Collecting the first results', '') + '</section>';
    var DEFS = [
      { name: 'Funding matcher', page: '/federal-programs', desc: 'Which government programs a visitor likely qualifies for' },
      { name: 'RAHA rebate estimator', page: '/bc-raha-forms', desc: 'Estimates the RAHA rebate and pre-fills the application PDF' }
    ];
    var byName = {};
    (tr.tools || []).forEach(function (t) { byName[t.name] = t; });
    var cards = DEFS.map(function (D) {
      var t = byName[D.name] || { started: 0, steps: {}, completed: 0, downloads: 0 };
      var steps = [{ label: 'Started (step 1)', value: t.started }];
      Object.keys(t.steps || {}).filter(function (k) { return !/^Step 1:/.test(k); }).sort().forEach(function (k) { steps.push({ label: k, value: t.steps[k] }); });
      steps.push({ label: 'Saw their results', value: t.completed });
      if (D.name === 'RAHA rebate estimator') steps.push({ label: 'Downloaded the pre-filled PDF', value: t.downloads });
      var right = '<span class="pill">' + esc(D.page) + '</span>';
      return card(D.name, D.desc, funnel(steps, 'visitor'), { right: right, tip: 'Counts unique visitors who reached each step. Going back and forward does not add extra visitors.' });
    });
    return '<section class="section wrap" id="tools">' + head + '<div class="grid grid-2">' + cards.join('') + '</div></section>';
  }

  var TYPE_LABELS = { cta: 'Call to action', navigation: 'Navigation', footer: 'Footer link', phone: 'Phone call', email: 'Email', shop: 'Goes to the shop',
    directions: 'Directions', review: 'Google review', social: 'Social media', outbound: 'External link', faq: 'FAQ question', tool: 'Funding tool',
    form_submit: 'Form submit', slider: 'Slider', text_link: 'Text link' };
  function typeLabel(t) { return TYPE_LABELS[t] || t || 'Other'; }
  function destLabel(c) {
    var u = c.url || '';
    if (c.type === 'shop') return 'Shop: ' + u;
    if (u === 'faq' || u === 'slider' || u === 'tool' || u === 'form') return '';
    return u;
  }

  function renderButtons() {
    var r = R(), tr = r.tracking || {};
    var head = sectionHead('04', 'Button clicks', 'Every button and link click on the site, with the section it sits in and where it leads.', 'Google Analytics', 'Site-wide click tracking');
    if (!trackingReady(tr)) return '<section class="section wrap" id="buttons">' + head + pendingWrap(skeletonCards(2), 'Collecting the first results', '') + '</section>';
    var byCount = function (a, b) { return b.count - a.count; };
    var clicks = (tr.clicks || []).slice().sort(byCount);
    var buttons = clicks.filter(function (c) { return c.type !== 'text_link' && c.type !== 'faq' && c.type !== 'slider'; });
    var bySection = {}, byType = {};
    clicks.forEach(function (c) { bySection[c.section] = (bySection[c.section] || 0) + c.count; byType[c.type] = (byType[c.type] || 0) + c.count; });
    var toItems = function (obj, labeler) {
      var total = Object.keys(obj).reduce(function (a, k) { return a + obj[k]; }, 0) || 1;
      return Object.keys(obj).map(function (k) { return { label: labeler ? labeler(k) : k, value: obj[k], primary: fmtPct(obj[k] / total), secondary: fmtInt(obj[k]) }; })
        .sort(function (a, b) { return b.value - a.value; }).slice(0, 8);
    };
    var sessions = r.totals.cur.sessions || 0;
    var list = state.allButtons ? buttons : buttons.slice(0, 15);
    var max = Math.max.apply(null, buttons.map(function (c) { return c.count; }).concat([1]));
    var rows = list.map(function (c) {
      return '<tr><td><div class="cell-main">' + esc(c.text) + '</div><div class="cell-sub">' + esc(destLabel(c)) + '</div></td>' +
        '<td>' + esc(c.section) + '</td><td><span class="pill t-' + esc(c.type) + '">' + esc(typeLabel(c.type)) + '</span></td>' +
        '<td class="num">' + inlineBar(c.count, max, fmtInt(c.count)) + '</td><td class="num">' + fmtInt(c.users) + '</td></tr>';
    }).join('');
    var more = buttons.length > 15 ? '<button type="button" class="more" data-toggle="buttons">' + (state.allButtons ? 'Show top 15' : 'Show all ' + buttons.length + ' buttons') + '</button>' : '';
    var pageItems = (tr.clicksByPage || []).slice().sort(byCount).slice(0, 8).map(function (x) {
      return { label: x.path, value: x.count, primary: fmtInt(x.count), secondary: fmtInt(x.users) + ' ' + plural(x.users, 'visitor') };
    });
    var faqs = clicks.filter(function (c) { return c.type === 'faq'; }).slice(0, 8).map(function (c) { return { label: c.text, value: c.count, primary: fmtInt(c.count) + ' ' + plural(c.count, 'open') }; });
    var shopCats = (tr.shopClicks || []).slice(0, 10).map(function (x) { return { label: x.label, value: x.count, primary: fmtInt(x.count) + ' ' + plural(x.count, 'click') }; });
    var textLinks = clicks.filter(function (c) { return c.type === 'text_link'; });

    return '<section class="section wrap" id="buttons">' + head +
      '<div class="card card-dark"><div class="stats">' +
        stat('Total clicks', '<span class="hero-num">' + fmtInt(tr.totals.clicks) + '</span>', delta(tr.totals.clicks, tr.totals.prevClicks)) +
        stat('Visitors who clicked', fmtInt(tr.totals.clickUsers), r.totals.cur.users ? fmtPct(ratio(tr.totals.clickUsers, r.totals.cur.users)) + ' of all visitors' : '') +
        stat('Clicks per session', sessions ? (tr.totals.clicks / sessions).toFixed(2) : '0', 'Across ' + fmtInt(sessions) + ' sessions') +
        stat('Clicks to the shop', fmtInt(act(tr, 'shop_click').count), 'Product category and shop links') +
      '</div></div>' +
      '<div class="mt">' + card('Every button', 'Ranked by clicks. FAQ questions and text links inside paragraphs are listed separately.',
        table([{ label: 'Button' }, { label: 'Section' }, { label: 'Type' }, { label: 'Clicks', num: true }, { label: 'Visitors', num: true }], rows, 'No button clicks in this period.') + more,
        { tip: 'Button text as shown on the site, the section it sits in (named after the section heading) and what it does.' }) + '</div>' +
      '<div class="grid grid-2 mt">' +
        card('Shop categories clicked', 'Which product categories visitors open in the shop', barList(shopCats, { empty: 'No clicks to the shop in this period.' })) +
        card('FAQ questions opened', 'The questions visitors want answered', barList(faqs, { empty: 'No FAQ questions opened in this period.' })) +
      '</div>' +
      '<div class="grid grid-3 mt">' +
        card('Clicks by section', 'Where on the page people click', barList(toItems(bySection))) +
        card('Clicks by type', 'What the clicked element does', barList(toItems(byType, typeLabel))) +
        card('Clicks by page', 'Pages where clicks happen', barList(pageItems, { empty: 'No clicks in this period.' })) +
      '</div>' +
      (textLinks.length ? '<p class="note">Text links: ' + textLinks.slice(0, 8).map(function (c) { return esc(c.text) + ' (' + fmtInt(c.count) + ')'; }).join(', ') + '.</p>' : '') +
      '</section>';
  }

  /* Store page titles arrive in capitals ("LET'S FLY ROLLATOR"). Shown in title case, short words lower. */
  var SMALL = ['and', 'or', 'of', 'by', 'for', 'the', 'a', 'an', 'in', 'on', 'to', 'with'];
  function niceName(t) {
    var s = String(t || '').replace(/\s+pricing starting at:?\s*$/i, '').trim();
    if (s !== s.toUpperCase()) return s;
    return s.toLowerCase().split(' ').map(function (w, i) {
      if (i && SMALL.indexOf(w) !== -1) return w;
      if (/\d/.test(w)) return w.toUpperCase();
      return w.replace(/(^|[-/(])([a-z])/g, function (m, p1, c) { return p1 + c.toUpperCase(); });
    }).join(' ');
  }

  function renderShop() {
    var ri = rangeInfo();
    var head = sectionHead('05', 'Online shop', 'Visits, browsing and sales in the Shopify store at shop.wheelchairworks.ca.', 'Google Analytics', 'Shop property');
    var s = S();
    if (!s) return '<section class="section wrap" id="shop">' + head + pendingWrap(skeletonCards(2), 'Connecting to the shop data', 'Shop results appear here once its Google Analytics property is connected.') + '</section>';
    var c = s.totals.cur, p = s.totals.prev;
    var ic = (s.interest && s.interest.cur) || {}, ip = (s.interest && s.interest.prev) || {};
    var iv = function (o, k, f) { return ((o[k] || {})[f]) || 0; };
    var tr = R().tracking || {}, tok = trackingReady(tr), sent = act(tr, 'shop_click');
    var startCur = addDays(todayYmd(), -(ri.days - 1)), weeklyMode = ri.days > 120;
    var out = '';

    /* Sales: shown only when the store sends ecommerce events to Google Analytics. */
    if (s.ecommerce) {
      var conv = ratio(c.purchases, c.sessions), pconv = ratio(p.purchases, p.sessions);
      var sales = [
        kpi({ label: 'Revenue', accent: true, value: fmtMoney(c.revenue), delta: delta(c.revenue, p.revenue), note: currency(), tip: 'Purchase revenue recorded by the store’s Google Analytics tag.' }),
        kpi({ label: 'Orders', value: fmtInt(c.purchases), delta: delta(c.purchases, p.purchases), tip: 'Completed purchases.' }),
        kpi({ label: 'Average order', value: fmtMoney(c.aov, true), delta: delta(c.aov, p.aov), tip: 'Revenue divided by orders.' }),
        kpi({ label: 'Conversion rate', value: fmtPct(conv, 2), delta: delta(conv, pconv, { points: true }), tip: 'Orders divided by shop sessions.' })
      ];
      var rev = fillSeries(s.trend.cur, 'revenue', startCur, ri.days), ord = fillSeries(s.trend.cur, 'purchases', startCur, ri.days);
      if (weeklyMode) { rev = weekly(rev, false); ord = weekly(ord, false); }
      var f = s.funnel.cur || {};
      var fv = function (k) { return (f[k] || {}).users || 0; };
      var steps = [{ label: 'Viewed a product', value: fv('view_item') }, { label: 'Added to cart', value: fv('add_to_cart') },
        { label: 'Started checkout', value: fv('begin_checkout') }, { label: 'Purchased', value: fv('purchase') }];
      var products = s.products || [];
      var maxV = Math.max.apply(null, products.map(function (x) { return x.views; }).concat([1]));
      var prodRows = products.slice(0, 12).map(function (x) {
        return '<tr><td class="cell-main">' + esc(niceName(x.name)) + '</td><td class="num">' + inlineBar(x.views, maxV, fmtInt(x.views)) + '</td><td class="num">' + fmtInt(x.carts) + '</td>' +
          '<td class="num">' + fmtInt(x.purchased) + '</td><td class="num">' + fmtMoney(x.revenue) + '</td></tr>';
      }).join('');
      out += '<div class="grid grid-kpi-4">' + sales.join('') + '</div>' +
        '<div class="grid grid-2 mt">' +
          card('Revenue', weeklyMode ? 'Per week' : 'Per day', colsChart(rev, 'revenue', weeklyMode, 'No sales in this period.', true)) +
          card('Orders', weeklyMode ? 'Per week' : 'Per day', colsChart(ord, 'orders', weeklyMode, 'No orders in this period.')) +
        '</div>' +
        '<div class="grid grid-2w mt">' +
          card('From product to purchase', 'Shop visitors at each step of buying', funnel(steps, 'visitor')) +
          card('Products sold', 'Ranked by product views', table([{ label: 'Product' }, { label: 'Views', num: true }, { label: 'Carts', num: true }, { label: 'Sold', num: true }, { label: 'Revenue', num: true }], prodRows, 'No product data in this period.')) +
        '</div><div class="mt"></div>';
    }

    /* Visits and browsing: always available from page views. */
    var engRate = ratio(c.engagedSessions, c.sessions), pEngRate = ratio(p.engagedSessions, p.sessions);
    var tiles = [
      kpi({ label: 'Shop visitors', value: fmtInt(c.users), delta: delta(c.users, p.users), note: fmtInt(c.sessions) + ' sessions', tip: 'People who visited the shop in the period (Google Analytics active users).' }),
      kpi({ label: 'Engaged visits', accent: !s.ecommerce, value: fmtInt(c.engagedSessions), delta: delta(c.engagedSessions, p.engagedSessions), note: fmtPct(engRate) + ' of sessions',
        tip: 'Shop sessions that lasted over 10 seconds or viewed two or more pages. A better measure of real shoppers than raw visits, which include automated traffic.' }),
      kpi({ label: 'Product page views', value: fmtInt(iv(ic, 'products', 'views')), delta: delta(iv(ic, 'products', 'views'), iv(ip, 'products', 'views')), tip: 'Views of individual product pages.' }),
      kpi({ label: 'Sent from the website', value: tok ? fmtInt(sent.count) : '<small>Collecting</small>', delta: tok ? delta(sent.count, sent.prev) : '',
        note: tok ? fmtInt(sent.users) + ' ' + plural(sent.users, 'visitor') : 'Tracking just installed', tip: 'Clicks on wheelchairworks.ca that open the shop, from the website’s own click tracking.' })
    ];
    var visits = fillSeries(s.trend.cur, 'users', startCur, ri.days);
    if (weeklyMode) visits = weekly(visits, true);
    var shopUsers = c.users || 1;
    var path = [
      { label: 'Browsed a category', key: 'collections' }, { label: 'Viewed a product', key: 'products' },
      { label: 'Used the search', key: 'search' }, { label: 'Opened the cart', key: 'cart' }
    ].map(function (x) { var u = iv(ic, x.key, 'users'); return { label: x.label, value: u, primary: fmtInt(u) + ' ' + plural(u, 'visitor'), secondary: fmtPct(Math.min(1, u / shopUsers)) }; });
    var pp = (s.productPages || []).slice();
    var plist = state.allProducts ? pp : pp.slice(0, 12);
    var maxP = Math.max.apply(null, pp.map(function (x) { return x.views; }).concat([1]));
    var ppRows = plist.map(function (x) {
      return '<tr><td><div class="cell-main">' + esc(niceName(x.name)) + '</div><div class="cell-sub">' + esc(x.path) + '</div></td><td class="num">' + inlineBar(x.views, maxP, fmtInt(x.views)) + '</td></tr>';
    }).join('');
    var moreP = pp.length > 12 ? '<button type="button" class="more" data-toggle="products">' + (state.allProducts ? 'Show top 12' : 'Show all ' + pp.length + ' products') + '</button>' : '';
    var cats = (s.collectionPages || []).slice(0, 10).map(function (x) { return { label: niceName(x.name), value: x.views, primary: fmtInt(x.views) + ' ' + plural(x.views, 'view') }; });
    var chRows = (s.channels || []).map(function (x) {
      return '<tr><td class="cell-main">' + esc(x.label) + '</td><td class="num">' + fmtInt(x.sessions) + '</td><td class="num">' + fmtInt(x.engagedSessions) + '</td><td class="num">' + fmtPct(ratio(x.engagedSessions, x.sessions)) + '</td>' +
        (s.ecommerce ? '<td class="num">' + fmtMoney(x.revenue) + '</td>' : '') + '</tr>';
    }).join('');
    var chHead = [{ label: 'Channel' }, { label: 'Sessions', num: true }, { label: 'Engaged', num: true }, { label: 'Rate', num: true }];
    if (s.ecommerce) chHead.push({ label: 'Revenue', num: true });

    out += '<div class="grid grid-kpi-4">' + tiles.join('') + '</div>' +
      '<div class="grid grid-2w mt">' +
        card('Shop visitors over time', weeklyMode ? 'Daily average, by week' : 'Per day', colsChart(visits, 'visitors', weeklyMode, 'No shop visits in this period.')) +
        card('Where shop visitors go', 'Visitors who reached each part of the store, with their share of all shop visitors', barList(path, { empty: 'No shop visits in this period.' })) +
      '</div>' +
      '<div class="grid grid-2 mt">' +
        card('Most viewed products', 'Product pages ranked by views', table([{ label: 'Product' }, { label: 'Views', num: true }], ppRows, 'No product page views in this period.') + moreP) +
        card('Categories', 'Category pages ranked by views', barList(cats, { empty: 'No category views in this period.' })) +
      '</div>' +
      '<div class="mt">' + card('Shop traffic sources', 'Sessions and engaged sessions by channel', table(chHead, chRows, 'No sessions in this period.'),
        { tip: 'Engaged: sessions that lasted over 10 seconds or viewed two or more pages.' }) + '</div>';
    if (!s.ecommerce) {
      out += '<p class="note">Sales, orders and the purchase path appear here automatically once the store sends purchase events to Google Analytics.</p>';
    }
    return '<section class="section wrap" id="shop">' + head + out + '</section>';
  }

  function renderSources() {
    var r = R(), ri = rangeInfo();
    var ch = r.channels || [];
    var total = sum(ch, 'sessions') || 1;
    var maxCh = Math.max.apply(null, ch.map(function (x) { return x.sessions; }).concat([1]));
    var chRows = ch.map(function (x) {
      return '<tr><td class="cell-main">' + esc(x.label) + '</td><td class="num">' + inlineBar(x.sessions, maxCh, fmtInt(x.sessions)) + '</td>' +
        '<td class="num">' + fmtPct(x.sessions / total) + '</td><td class="num">' + delta(x.sessions, x.prevSessions) + '</td>' +
        '<td class="num">' + fmtInt(x.users) + '</td><td class="num">' + fmtPct(x.engagementRate) + '</td><td class="num">' + fmtInt(x.keyEvents) + '</td></tr>';
    }).join('');
    var srcRows = (r.sources || []).map(function (x) {
      return '<tr><td class="cell-main">' + esc(x.label) + '</td><td class="num">' + fmtInt(x.sessions) + '</td><td class="num">' + fmtPct(x.engagementRate) + '</td><td class="num">' + fmtInt(x.keyEvents) + '</td></tr>';
    }).join('');
    var landRows = (r.landing || []).map(function (x) {
      return '<tr><td class="cell-main">' + esc(x.path) + '</td><td class="num">' + fmtInt(x.sessions) + '</td><td class="num">' + fmtPct(x.engagementRate) + '</td><td class="num">' + fmtInt(x.keyEvents) + '</td></tr>';
    }).join('');
    return '<section class="section wrap" id="sources">' +
      sectionHead('06', 'Traffic sources', 'How people find the website, which channels bring engaged visitors and which ones bring leads.', 'Google Analytics', ri.label) +
      card('Channels', 'Sessions by default channel group',
        table([{ label: 'Channel' }, { label: 'Sessions', num: true }, { label: 'Share', num: true }, { label: 'Change', num: true }, { label: 'Visitors', num: true }, { label: 'Engagement', num: true }, { label: 'Leads', num: true }], chRows, 'No sessions in this period.'),
        { tip: 'Leads here are Google Analytics key events: calls, emails, forms, funding tools completed and PDFs downloaded.' }) +
      '<div class="grid grid-2 mt">' +
        card('Top sources', 'Source and medium, top 15 by sessions', table([{ label: 'Source / medium' }, { label: 'Sessions', num: true }, { label: 'Engagement', num: true }, { label: 'Leads', num: true }], srcRows, 'No sessions in this period.')) +
        card('Landing pages', 'The first page of each visit', table([{ label: 'Page' }, { label: 'Sessions', num: true }, { label: 'Engaged', num: true }, { label: 'Leads', num: true }], landRows, 'No sessions in this period.')) +
      '</div></section>';
  }

  function renderPages() {
    var r = R(), ri = rangeInfo();
    var pages = (r.pages || []).slice().sort(function (a, b) { return b.views - a.views; });
    var list = state.allPages ? pages : pages.slice(0, 12);
    var maxV = Math.max.apply(null, pages.map(function (x) { return x.views; }).concat([1]));
    var rows = list.map(function (x) {
      return '<tr><td class="cell-main">' + esc(x.path) + '</td><td class="num">' + inlineBar(x.views, maxV, fmtInt(x.views)) + '</td><td class="num">' + fmtInt(x.users) + '</td><td class="num">' + fmtDur(x.engagementPerUser) + '</td></tr>';
    }).join('');
    var more = pages.length > 12 ? '<button type="button" class="more" data-toggle="pages">' + (state.allPages ? 'Show top 12' : 'Show all ' + pages.length + ' pages') + '</button>' : '';
    return '<section class="section wrap" id="pages">' +
      sectionHead('07', 'Pages', 'Which pages people read and how long they stay.', 'Google Analytics', ri.label) +
      card('Most viewed pages', 'Views, visitors and time per visitor', table([{ label: 'Page' }, { label: 'Views', num: true }, { label: 'Visitors', num: true }, { label: 'Time', num: true }], rows, 'No page views in this period.') + more,
        { tip: 'Time: average engaged time per visitor on that page, in minutes and seconds.' }) + '</section>';
  }

  function heatColor(t) {
    var a = [236, 242, 252], b = [26, 72, 156];
    return 'rgb(' + a.map(function (v, i) { return Math.round(v + (b[i] - v) * t); }).join(',') + ')';
  }

  function renderAudience() {
    var r = R(), ri = rangeInfo();
    var dev = r.devices || [];
    var order = ['desktop', 'mobile', 'tablet'], colors = ['var(--c1)', 'var(--c2)', 'var(--c3)'];
    var devTotal = sum(dev, 'users') || 1;
    var devSorted = order.map(function (k) { return dev.filter(function (x) { return x.label === k; })[0] || { label: k, users: 0 }; });
    dev.forEach(function (x) { if (order.indexOf(x.label) === -1) devSorted.push(x); });
    var split = '<div class="split" role="img" aria-label="' + esc(devSorted.map(function (x) { return x.label + ' ' + fmtPct(x.users / devTotal); }).join(', ')) + '">' +
      devSorted.filter(function (x) { return x.users > 0; }).map(function (x) {
        var i = order.indexOf(x.label);
        return '<span style="width:' + (x.users / devTotal * 100).toFixed(2) + '%;background:' + (colors[i] || 'var(--c-prev)') + '" title="' + esc(x.label + ': ' + fmtInt(x.users) + ' visitors') + '"></span>';
      }).join('') + '</div><div class="key">' + devSorted.map(function (x) {
        var i = order.indexOf(x.label);
        return '<span><i style="background:' + (colors[i] || 'var(--c-prev)') + '"></i>' + esc(x.label.charAt(0).toUpperCase() + x.label.slice(1)) + ' <b>' + fmtPct(x.users / devTotal) + '</b></span>';
      }).join('') + '</div>';
    var utItems = shareItems((r.userType || []).map(function (x) { return { label: x.label === 'new' ? 'New visitors' : 'Returning visitors', users: x.users }; }), 'label', 'users', 'visitor');
    var heat = r.heatmap || [];
    var hmax = Math.max.apply(null, heat.reduce(function (a, row) { return a.concat(row); }, []).concat([1]));
    var grid = '<div class="heat" role="img" aria-label="Visitors by day of week and hour"><span></span>';
    for (var h = 0; h < 24; h++) grid += '<span class="h-hour">' + (h % 3 === 0 ? h : '') + '</span>';
    [1, 2, 3, 4, 5, 6, 0].forEach(function (dw) {
      grid += '<span class="h-label">' + DAYS[dw] + '</span>';
      for (var hh = 0; hh < 24; hh++) {
        var v = (heat[dw] || [])[hh] || 0;
        grid += '<span class="cell" style="background:' + heatColor(Math.sqrt(v / hmax)) + '" title="' + DAYS[dw] + ' ' + hh + ':00, ' + fmtInt(v) + ' ' + plural(v, 'visitor') + '"></span>';
      }
    });
    grid += '</div><div class="heat-scale">Fewer<span></span>More visitors. Hours in Pacific time.</div>';
    var cities = (r.cities || []).map(function (x) { return { label: x.label, value: x.users, primary: fmtInt(x.users) }; });
    var regions = (r.regions || []).map(function (x) { return { label: x.label, small: x.country !== 'Canada' ? x.country : '', value: x.users, primary: fmtInt(x.users) }; });
    return '<section class="section wrap" id="audience">' +
      sectionHead('08', 'Audience', 'Who visits the website, on which devices, from where and when.', 'Google Analytics', ri.label) +
      '<div class="grid grid-2">' + card('Devices', 'Share of visitors', split) + card('New and returning', 'Share of visitors', barList(utItems)) + '</div>' +
      '<div class="grid grid-2 mt">' + card('Cities', 'Top 12 by visitors', barList(cities)) + card('Provinces and regions', 'Top 10 by visitors', barList(regions)) + '</div>' +
      '<div class="mt">' + card('When people visit', 'Visitors by day of the week and hour of the day', grid) + '</div></section>';
  }

  function renderEvents() {
    var rows = (R().events || []).map(function (e) {
      return '<tr><td class="cell-main">' + esc(e.name) + '</td><td class="num">' + fmtInt(e.count) + '</td><td class="num">' + fmtInt(e.users) + '</td></tr>';
    }).join('');
    return '<div class="wrap"><details class="method"><summary>Every website event recorded in this period</summary><div style="padding:0 28px 24px">' +
      table([{ label: 'Event' }, { label: 'Count', num: true }, { label: 'Visitors', num: true }], rows, 'No events.') + '</div></details></div>';
  }

  function renderMethod() {
    var items = [
      ['Two sources', 'The website (wheelchairworks.ca) and the Shopify store (shop.wheelchairworks.ca) each have their own Google Analytics property. Shop figures come only from the store’s property.'],
      ['Comparisons', 'Changes compare the selected period with the same number of days right before it. Rates show the change in percentage points.'],
      ['Leads', 'Taps on a phone link, clicks on the email address, RAHA application forms sent successfully and funding tools completed.'],
      ['Phone calls', 'A tap or click on the phone number. On a phone this opens the dialler; the call itself happens outside the website.'],
      ['Funding tools', 'Each visitor is counted once per step. Results means the visitor reached the last screen. PDF means the pre-filled RAHA application was downloaded.'],
      ['Button clicks', 'Every click on a button or link, recorded with its text, the section heading it sits under and what it does.'],
      ['Shop visits', 'Engaged visits are shop sessions that lasted over 10 seconds or viewed two or more pages. Raw visit counts include automated traffic, so engaged visits are the better guide to real shoppers.'],
      ['Shop sales', 'Revenue and orders come from purchase events sent by the store to Google Analytics, in ' + currency() + '. They appear once the store sends them.'],
      ['How values are produced', 'Pulled from the Google Analytics API every hour and calculated by a fixed script. No AI is used to produce any number.']
    ];
    return '<div class="wrap"><details class="method"><summary>How each metric is calculated</summary><div class="method-body">' +
      items.map(function (i) { return '<p><b>' + esc(i[0]) + '</b>' + esc(i[1]) + '</p>'; }).join('') + '</div></details></div>';
  }

  /* ---------------- behaviour ---------------- */
  function drawCharts() {
    document.querySelectorAll('.js-line').forEach(drawLine);
    document.querySelectorAll('.js-cols').forEach(drawCols);
  }

  var lastHeight = 0;
  function postHeight() {
    if (window.top === window) return;
    var foot = document.querySelector('.foot');
    var h = Math.ceil(foot ? foot.getBoundingClientRect().bottom + (window.pageYOffset || 0) : document.body.getBoundingClientRect().height);
    if (Math.abs(h - lastHeight) < 2) return;
    lastHeight = h;
    try { window.top.postMessage({ type: 'ww-dash-height', height: h }, '*'); } catch (e) { /* no parent */ }
  }

  function render() {
    var d = state.data;
    renderMeta(d);
    if (d.live) renderLive(d.live);
    var ranges = (d.ga && d.ga.ranges) || {};
    if (!state.range || !ranges[state.range]) state.range = ranges[CFG.defaultRange] ? CFG.defaultRange : Object.keys(ranges)[0];
    if (d.ga.status !== 'ok' || !state.range) {
      app.innerHTML = '<div class="wrap">' + sectionHead('01', 'Overview', 'Website results will appear as soon as the Google Analytics connection is active.', 'Google Analytics', '') +
        pendingWrap(skeletonCards(2), 'Connecting to Google Analytics', 'The data source is being set up. This page fills in automatically.') + '</div>';
      postHeight();
      return;
    }
    renderRangeSeg();
    var errors = (d.errors || []).length ? '<div class="wrap"><p class="alert">Some data could not be refreshed in the last run. The latest available values are shown.</p></div>' : '';
    app.innerHTML = errors + renderOverview() + renderLeads() + renderTools() + renderButtons() + renderShop() + renderSources() + renderPages() + renderAudience() + renderEvents() + renderMethod();
    drawCharts();
    postHeight();
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-range]');
    if (b) {
      state.range = b.getAttribute('data-range');
      try { localStorage.setItem('wwDash:range', state.range); } catch (err) { /* storage unavailable */ }
      app.classList.add('is-refreshing');
      requestAnimationFrame(function () { render(); setSync(hasView ? lastSync : 'live'); app.classList.remove('is-refreshing'); });
      return;
    }
    var m = e.target.closest('[data-metric]');
    if (m) { state.metric = m.getAttribute('data-metric'); rerenderKeepScroll(); return; }
    var t = e.target.closest('[data-toggle]');
    if (t) {
      var k = t.getAttribute('data-toggle');
      if (k === 'buttons') state.allButtons = !state.allButtons;
      else if (k === 'products') state.allProducts = !state.allProducts;
      else state.allPages = !state.allPages;
      rerenderKeepScroll();
    }
  });
  function rerenderKeepScroll() { var y = window.pageYOffset; render(); setSync(lastSync); window.scrollTo(0, y); }

  function showState(title, text) {
    app.innerHTML = '<div class="wrap state"><div class="state-card"><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p></div></div>';
    postHeight();
  }

  /* ---------------- data loading ----------------
     1. Show the last good data saved in this browser instantly.
     2. Fetch fresh data with a timeout and automatic retries.
     3. Never replace a working view with an error. */
  var STORE_KEY = 'wwDash:v1:' + (API || LOCAL || '').slice(-24);
  var hasView = false, retryTimer = null, attempt = 0, lastSync = 'updating';

  function dataUrl(extra) {
    if (LOCAL) return LOCAL;
    if (!API || !KEY) return null;
    return API + (API.indexOf('?') === -1 ? '?' : '&') + 'k=' + encodeURIComponent(KEY) + (extra || '');
  }
  function readSaved() { try { var t = localStorage.getItem(STORE_KEY); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
  function save(d) { try { var copy = JSON.parse(JSON.stringify(d)); delete copy.live; localStorage.setItem(STORE_KEY, JSON.stringify(copy)); } catch (e) { /* storage full or unavailable */ } }
  function setSync(s) {
    lastSync = s;
    var el = document.getElementById('sync');
    if (!el) return;
    el.className = 'sync sync-' + s;
    el.textContent = s === 'live' ? 'Up to date' : s === 'updating' ? 'Updating' : 'Showing saved data, reconnecting';
  }
  function getJson(url, ms) {
    var ctrl = 'AbortController' in window ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, ms);
    return fetch(url, { cache: 'no-store', redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) { clearTimeout(timer); return j; }, function (e) { clearTimeout(timer); throw e; });
  }
  function loadLive() {
    var url = dataUrl('&part=live');
    if (!url || LOCAL) return;
    getJson(url, 15000).then(function (j) { if (j && j.live) { renderLive(j.live); postHeight(); } }).catch(function () { /* optional */ });
  }
  function scheduleRetry() {
    clearTimeout(retryTimer);
    var waits = [2000, 5000, 10000, 20000, 40000, 60000];
    retryTimer = setTimeout(load, waits[Math.min(attempt, waits.length - 1)]);
    attempt++;
  }
  function load() {
    var url = dataUrl('');
    if (!url) { showState('Private dashboard', 'This dashboard opens from the Wheelchair Works website. Please use the link and password shared with you.'); return; }
    if (hasView) setSync('updating');
    getJson(url, 60000)
      .then(function (d) {
        if (d.error === 'unauthorized') return showState('Access denied', 'The access key is not valid. Please contact Woods.');
        if (d.error) throw new Error(d.error);
        attempt = 0;
        state.data = d;
        save(d);
        render();
        hasView = true;
        setSync('live');
        loadLive();
      })
      .catch(function () {
        if (hasView) setSync('stale');
        else showState('Connecting to the data source', 'This can take a few seconds. The dashboard will appear automatically.');
        scheduleRetry();
      });
  }

  document.getElementById('printBtn').addEventListener('click', function () { window.print(); });
  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { drawCharts(); postHeight(); }, 150); });
  if ('ResizeObserver' in window) new ResizeObserver(postHeight).observe(document.body);

  var saved = readSaved();
  if (saved && !LOCAL) { state.data = saved; render(); hasView = true; setSync('updating'); }
  load();
  setInterval(load, 10 * 60 * 1000);
})();
