/* Editorial monograph shell: chapter rail, Chapter I (Overview), Chapter IV (Methodology) and Chapter V (OCR Pipeline).
 * Reads window.MONOGRAPH_DATA (data/monograph_data.js) and window.APP_DATA. Every MONOGRAPH_DATA key is optional.
 * Loaded before app.js, whose router calls window.renderMonographRoute for chapters I, IV and V. */
(function () {
'use strict';

var M = window.MONOGRAPH_DATA || {};
var A = window.APP_DATA || {};
var META = A.meta || {}, NODES = A.nodes || {}, EDGES = A.edges || [];
var YEARS = [1921, 1927, 1929, 1950];

function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function num(v) {
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}
var NF = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
var NF1 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function fmt(v) { var n = num(v); return n === null ? '—' : NF.format(n); }
function pct(v) { var n = num(v); return n === null ? '—' : NF1.format(n) + '%'; }
function f1(n) { return Math.round(n * 10) / 10; }
/* first present key of an object */
function pick(o, keys) {
  if (!o) return undefined;
  for (var i = 0; i < keys.length; i++) if (o[keys[i]] !== undefined && o[keys[i]] !== null) return o[keys[i]];
  return undefined;
}
/* accepts an array, or an object keyed by name */
function rowsOf(x, keyName) {
  if (!x) return [];
  if (Array.isArray(x)) return x;
  return Object.keys(x).map(function (k) {
    var v = x[k], row = {};
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.keys(v).forEach(function (j) { row[j] = v[j]; });
    else row.value = v;
    if (row[keyName] === undefined) row[keyName] = k;
    return row;
  });
}

/* ═════════════ data, with fallbacks from APP_DATA ═════════════ */
function censusCount(y) {
  var c = num(META.counts && META.counts[String(y)]);
  if (c !== null) return c;
  return Object.keys(NODES).filter(function (id) { return NODES[id].yr === y; }).length;
}
/* archive size: the compiled headline first, else the PDF catalogue; null when neither knows */
function pdfStats() {
  var H = M.headline || {}, list = META.pdf_catalog || [], kb = 0, pages = 0;
  list.forEach(function (c) { kb += num(c.size_kb) || 0; pages += num(c.pages) || 0; });
  return { n: num(H.cropped_pdfs) || list.length, mb: num(H.cropped_mb) || (kb ? kb * 1024 / 1e6 : null), pages: num(H.cropped_pages) || pages,
    origMb: num(H.orig_mb), saved: num(H.size_reduction_pct) };
}
var datasets = META.datasets || [];

function situasRows() {
  return rowsOf(M.situas_yearly, 'yr').map(function (r) {
    function v(k) { return num(pick(r, [k, k.toUpperCase()])) || 0; }
    return { yr: num(pick(r, ['yr', 'year'])), es: v('es'), cs: v('cs'), ap: v('ap'), cd: v('cd'), ce: v('ce') };
  }).filter(function (r) { return r.yr >= 1922 && r.yr <= 1949; }).sort(function (a, b) { return a.yr - b.yr; });
}

var SERIES = [
  ['popres_1921_tot', 'Resident population over 6', '1921', false],
  ['popres_1921_f', 'Female population over 6', '1921', false],
  ['analfabeti_1921', 'Illiterates', '1921', false],
  ['ind_workers_1927', 'Industry & commerce workers', '1927', false],
  ['agri_workers_1929', 'Agricultural workers · strict', '1929', false],
  ['agri_workers_1929_weighted', 'Agricultural workers · weighted', '1929', true],
  ['Agri_firms_1929', 'Agricultural firms · strict', '1929', false],
  ['Agri_firms_1929_weighted', 'Agricultural firms · weighted', '1929', true]
];
var TARGET = censusCount(1950) || 7770;
function coverageRows() {
  var src = rowsOf(M.coverage_gains, 'variable');
  return SERIES.map(function (s) {
    var r = src.filter(function (x) { return String(pick(x, ['variable', 'var', 'column', 'key', 'id', 'name'])).toLowerCase() === s[0].toLowerCase(); })[0];
    if (!r) return null;
    var base = num(pick(r, ['n_orig', 'base']));
    var manual = num(pick(r, ['n_manual_r_added', 'manual_r']));
    var ocr = num(pick(r, ['n_ocr_added', 'ocr']));
    var total = num(pick(r, ['n_final', 'total']));
    if (total === null) total = (base || 0) + (manual || 0) + (ocr || 0);
    if (ocr === null) ocr = Math.max(0, total - (base || 0) - (manual || 0));
    var na = num(pick(r, ['remaining_na', 'na']));
    /* a weighted series adds its allocated splits on top of the strict OCR fills */
    var split = null;
    if (s[3]) {
      var strict = src.filter(function (x) { return pick(x, ['var', 'variable']) === s[0].replace('_weighted', ''); })[0];
      var strictOcr = num(pick(strict, ['n_ocr_added', 'ocr']));
      if (strictOcr !== null && ocr >= strictOcr) split = ocr - strictOcr;
    }
    return { key: s[0], label: s[1], census: s[2], weighted: s[3], base: base || 0, manual: manual || 0, ocr: ocr, total: total,
      na: na === null ? TARGET - total : na, split: split,
      breakdown: pick(r, ['na_by_type', 'na_breakdown']) };
  }).filter(Boolean);
}

function regionalRows() {
  var rows = rowsOf(M.regional_structure, 'region').map(function (r) {
    return { region: String(pick(r, ['region', 'reg', 'name']) || ''), n21: num(pick(r, ['n21', 'n1921', '1921'])), n27: num(pick(r, ['n27', 'n1927', '1927'])),
      n29: num(pick(r, ['n29', 'n1929', '1929'])), n50: num(pick(r, ['n50', 'n1950', '1950'])) };
  });
  if (!rows.length) {
    /* fallback: count each roster by its 1950 ISTAT region */
    var by = {};
    Object.keys(NODES).forEach(function (id) {
      var n = NODES[id];
      if (!n.reg) return;
      var r = by[n.reg] || (by[n.reg] = { region: n.reg, n21: 0, n27: 0, n29: 0, n50: 0 });
      r['n' + String(n.yr).slice(2)]++;
    });
    rows = Object.keys(by).map(function (k) { return by[k]; });
  }
  return rows.filter(function (r) { return r.region && r.n21 && r.n29 !== null && r.n50 !== null; })
    .sort(function (a, b) { return a.n29 / a.n21 - b.n29 / b.n21 || a.region.localeCompare(b.region); });
}

function validationRows() {
  return rowsOf(pick(M.validation, ['double_entry', 'rows']), 'var').map(function (r) {
    var n = num(pick(r, ['n_known', 'n'])), exact = num(pick(r, ['n_exact', 'exact'])), within = num(pick(r, ['n_tol', 'within']));
    var ep = num(pick(r, ['pct_exact', 'exact_pct'])), wp = num(pick(r, ['pct_tol', 'within_pct']));
    if (ep === null && n && exact !== null) ep = 100 * exact / n;
    if (wp === null && n && within !== null) wp = 100 * within / n;
    return { variable: String(pick(r, ['var', 'variable']) || ''), n: n, exact: exact, within: within, ep: ep, wp: wp };
  }).filter(function (r) { return r.variable && r.n && r.ep !== null && r.wp !== null; });
}
function validationOf(name) { return validationRows().filter(function (r) { return r.variable.toLowerCase() === name.toLowerCase(); })[0]; }

var CORE12 = ['comune_matchable_50', 'region', 'province', 'popres_1921_tot', 'popres_1921_f', 'analfabeti_1921', 'ind_workers_1927', 'agri_workers_1929', 'Agri_firms_1929', 'Structural_change', 'Origin_name', 'Date_change'];
function codebookRows() {
  var cb = M.codebook, src = cb && !Array.isArray(cb) ? (pick(cb, ['columns', 'variables', 'rows']) || cb) : cb;
  return rowsOf(src, 'column').map(function (r) {
    var name = String(pick(r, ['column', 'column_name', 'name', 'variable', 'col', 'key']) || '');
    var ds = pick(r, ['dataset', 'datasets', 'in_dataset']);
    return { name: name, core: CORE12.indexOf(name) >= 0,
      dataset: Array.isArray(ds) ? ds.join(' · ') : ds || (CORE12.indexOf(name) >= 0 ? 'Core + Extended' : 'Extended only'),
      census: String(pick(r, ['source_census', 'source', 'census']) || '—'),
      type: String(pick(r, ['type', 'dtype', 'data_type']) || '—'),
      def: String(pick(r, ['definition', 'description', 'rule', 'definition_rule', 'def']) || '') };
  }).filter(function (r) { return r.name; });
}

/* ═════════════ chapter map ═════════════ */
var CHAPTERS = [
  { id: 'overview', num: 'I', title: 'Overview', href: '#/overview', subs: [
    ['The Harmonization Problem', '#/overview/problem', 'problem'], ['Interwar Reform Wave (1922–49)', '#/overview/reform-wave', 'reform-wave'],
    ['OCR Coverage Gains', '#/overview/coverage', 'coverage'], ['Regional Compression', '#/overview/regions', 'regions']] },
  { id: 'atlas', num: 'II', title: 'Municipal Atlas', href: '#/atlas', subs: [
    ['1950 Target', '#/atlas', 1950], ['1929/31 Catasto', '#/y/1929', 1929], ['1927 Industry', '#/y/1927', 1927], ['1921 Population', '#/y/1921', 1921]] },
  { id: 'crosswalk', num: 'III', title: 'Cross-walk Vectors', href: '#/crosswalk', subs: [
    ['Provincial Sankey (Macro)', '#/crosswalk', 'macro'], ['Municipal Vectors (Micro)', '#/crosswalk/micro', 'micro']] },
  { id: 'methodology', num: 'IV', title: 'Methodology & Codebook', href: '#/methodology', subs: [
    ['1. Census Streams & OCR', '#/methodology/streams', 'streams'], ['2. SITUAS Lineage Algebra', '#/methodology/algebra', 'algebra'],
    ['3. Double-Entry Validation', '#/methodology/validation', 'validation'], ['4. Variable Codebook', '#/methodology/codebook', 'codebook']] },
  { id: 'pipeline', num: 'V', title: 'OCR Pipeline', href: '#/pipeline', subs: [
    ['1. Pipeline at a Glance', '#/pipeline/flow', 'flow'], ['2. Source Scans', '#/pipeline/scans', 'scans'],
    ['3. Cropping & Cleaning', '#/pipeline/cropping', 'cropping'], ['4. OCR Engines & Checks', '#/pipeline/engines', 'engines'],
    ['5. Corrections after OCR', '#/pipeline/corrections', 'corrections'], ['6. Archive & Reproducibility', '#/pipeline/archive', 'archive']] }
];
/* chapters rendered by this file into #monoRoot */
var READING = { overview: 'Overview', methodology: 'Methodology & Codebook', pipeline: 'OCR Pipeline' };

function routeInfo(hash) {
  var h = String(hash || ''), m;
  if (h === '' || h === '#' || h === '#/') return { chapter: 'overview', anchor: '' };
  if ((m = /^#\/(overview|methodology|pipeline)(?:\/([^/?]*))?/.exec(h))) return { chapter: m[1], anchor: m[2] || '' };
  if (h.indexOf('#/crosswalk') === 0) return { chapter: 'crosswalk', anchor: '', sub: /^#\/crosswalk\/(micro|flow)/.test(h) ? 'micro' : 'macro' };
  m = /^#\/(?:atlas\/)?y\/(\d{4})/.exec(h);
  return { chapter: 'atlas', anchor: '', sub: m && YEARS.indexOf(Number(m[1])) >= 0 ? Number(m[1]) : 1950 };
}

/* ═════════════ shared markup ═════════════ */
function note(html, label) { return '<aside class="mono-note">' + (label ? '<strong>' + esc(label) + '</strong> ' : '') + html + '</aside>'; }
/* a block of reading text with its margin notes */
function row(body, notes) { return '<div class="mono-row"><div class="mono-col">' + body + '</div>' + (notes ? '<div class="mono-margin">' + notes + '</div>' : '') + '</div>'; }
function section(id, rubric, title, inner) {
  return '<section class="mono-section" id="mono-a-' + id + '" aria-labelledby="mono-h-' + id + '"><header class="mono-shead"><p class="mono-rubric">' + esc(rubric) + '</p><h2 id="mono-h-' + id + '">' + esc(title) + '</h2></header>' + inner + '</section>';
}
function figure(num_, title, dek, body, caption, table) {
  return '<figure class="mono-fig"><figcaption><span class="mono-figno">Figure ' + num_ + '</span><h3>' + title + '</h3><p>' + dek + '</p></figcaption>' + body +
    (caption ? '<p class="mono-source">' + caption + '</p>' : '') + (table || '') + '</figure>';
}
function dataTable(head, rows, caption) {
  return '<details class="mono-disclose"><summary>View the data as a table</summary><div class="mono-tablewrap"><table class="mono-table"><caption class="sr-only">' + esc(caption) + '</caption><thead><tr>' +
    head.map(function (h, i) { return '<th scope="col"' + (i ? ' class="r"' : '') + '>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
    rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return i ? '<td class="r">' + esc(c) + '</td>' : '<th scope="row">' + esc(c) + '</th>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div></details>';
}
function missing(what) { return '<p class="mono-missing">' + esc(what) + ' is not available in this build (<code>data/monograph_data.js</code>).</p>'; }
function svgText(x, y, s, cls, anchor) { return '<text x="' + f1(x) + '" y="' + f1(y) + '" class="' + cls + '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + '>' + esc(s) + '</text>'; }
/* tooltip payload: title, then label|value rows */
var tips = [];
function tipAttr(title, rows, foot) { tips.push({ title: title, rows: rows, foot: foot }); return ' data-mono-tip="' + (tips.length - 1) + '"'; }

/* ═════════════ Figure 1 · the interwar administrative wave ═════════════ */
function figureWave() {
  var d = situasRows();
  if (!d.length) return missing('The annual SITUAS event series');
  var W = 980, L = 52, Rm = 14, plotW = W - L - Rm, step = plotW / 28, bw = Math.min(22, step - 8);
  var maxCS = Math.max.apply(null, d.map(function (r) { return r.cs; }).concat([1]));
  var maxES = Math.max.apply(null, d.map(function (r) { return r.es; }).concat([1]));
  var tick = [10, 20, 25, 50, 100, 200, 250, 500, 1000].filter(function (t) { return (maxCS + maxES) / t <= 7; })[0] || 1000;
  var top = Math.ceil(maxCS / tick) * tick, bot = Math.ceil(maxES / tick) * tick;
  var TOP = 46, HMAIN = 330, unit = HMAIN / (top + bot), zero = TOP + top * unit;
  var apTop = TOP + HMAIN + 58, apH = 66, maxAP = Math.max.apply(null, d.map(function (r) { return r.ap; }).concat([1])), apBase = apTop + apH;
  var H = apBase + 28;
  function cx(yr) { return L + (yr - 1922 + .5) * step; }
  function bar(x, h, up, cls) {
    if (h <= 0) return '';
    h = Math.max(1.5, h);
    var r = Math.min(3, h, bw / 2), x0 = x - bw / 2, x1 = x + bw / 2, y = up ? zero - 1 : zero + 1, s = up ? -1 : 1, end = y + s * h;
    return '<path class="' + cls + '" d="M' + f1(x0) + ',' + f1(y) + 'L' + f1(x0) + ',' + f1(end - s * r) + 'Q' + f1(x0) + ',' + f1(end) + ' ' + f1(x0 + r) + ',' + f1(end) +
      'L' + f1(x1 - r) + ',' + f1(end) + 'Q' + f1(x1) + ',' + f1(end) + ' ' + f1(x1) + ',' + f1(end - s * r) + 'L' + f1(x1) + ',' + f1(y) + 'Z"/>';
  }
  var s = '<svg class="mono-svg" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Annual SITUAS constitution records above the zero line and suppression records below it, 1922 to 1949, with provincial reassignments in a separate strip">';
  for (var v = -bot; v <= top; v += tick) {
    var gy = zero - v * unit;
    s += '<line class="' + (v ? 'mono-grid' : 'mono-axis') + '" x1="' + L + '" x2="' + (W - Rm) + '" y1="' + f1(gy) + '" y2="' + f1(gy) + '"/>' + svgText(L - 8, gy + 3.5, (v > 0 ? '+' : v < 0 ? '−' : '') + NF.format(Math.abs(v)), 'mono-tick', 'end');
  }
  s += svgText(L, 16, '↑ CS · constitutions and reconstitutions', 'mono-key mono-key-cs') +
    svgText(W - Rm, 16, '↓ ES · suppressions and mergers', 'mono-key mono-key-es', 'end');
  d.forEach(function (r) {
    s += bar(cx(r.yr), r.cs * unit, true, 'mono-bar-cs') + bar(cx(r.yr), r.es * unit, false, 'mono-bar-es');
  });
  for (var y = 1922; y <= 1949; y++) {
    var strong = y === 1927 || y === 1928 || y === 1929 || (y >= 1946 && y <= 1948);
    s += svgText(cx(y), TOP + HMAIN + 20, "’" + String(y).slice(2), 'mono-tick' + (strong ? ' mono-tick-strong' : ''), 'middle');
  }

  /* callouts are placed from the data, not from fixed values */
  var peakES = d.reduce(function (a, r) { return r.es > a.es ? r : a; }, d[0]);
  var wave = d.filter(function (r) { return r.yr >= 1927 && r.yr <= 1929; }).reduce(function (a, r) { return a + r.es; }, 0);
  var post = d.filter(function (r) { return r.yr >= 1946 && r.yr <= 1948; }).reduce(function (a, r) { return a + r.cs; }, 0);
  function callout(x, y, tx, ty, lines, anchor) {
    var out = '<path class="mono-leader" d="M' + f1(x) + ',' + f1(y) + 'L' + f1(tx + (anchor === 'end' ? 5 : -5)) + ',' + f1(ty - 4) + '"/>';
    lines.forEach(function (t, i) { out += svgText(tx, ty + i * 15, t, i ? 'mono-call' : 'mono-call mono-call-hd', anchor); });
    return out;
  }
  var ay = Math.min(TOP + HMAIN - 38, zero + peakES.es * unit * .72);
  s += callout(cx(peakES.yr) + bw / 2 + 2, ay, cx(1932) - 6, ay + 2, [NF.format(wave) + ' suppression records, 1927–29', 'Peak ' + peakES.yr + ': ' + NF.format(peakES.es) + ' in one year', 'R.D.L. 17 marzo 1927, n. 383'], 'start');
  var r46 = d.filter(function (r) { return r.yr === 1946; })[0] || { cs: 0 };
  var py = Math.max(TOP + 14, zero - Math.max(r46.cs * unit, 40));
  s += callout(cx(1946) - bw / 2 - 2, zero - r46.cs * unit * .8, cx(1942), Math.min(py, zero - 56), [NF.format(post) + ' constitution records, 1946–48', 'Post-war reconstitutions'], 'end');

  /* AP strip: its own scale, so it sits in its own panel */
  s += svgText(L, apTop - 12, 'AP · provincial reassignments (separate scale, peak ' + NF.format(maxAP) + ')', 'mono-key mono-key-ap') +
    '<line class="mono-axis" x1="' + L + '" x2="' + (W - Rm) + '" y1="' + apBase + '" y2="' + apBase + '"/>';
  d.forEach(function (r) {
    if (!r.ap) return;
    var yy = apBase - Math.max(4, r.ap / maxAP * (apH - 6));
    s += '<line class="mono-stem-ap" x1="' + f1(cx(r.yr)) + '" x2="' + f1(cx(r.yr)) + '" y1="' + apBase + '" y2="' + f1(yy) + '"/><circle class="mono-dot-ap" cx="' + f1(cx(r.yr)) + '" cy="' + f1(yy) + '" r="4.5"/>';
  });
  [[1927, '17 new provinces'], [1935, 'Asti'], [1945, 'Aosta · Ivrea']].forEach(function (a) {
    var r = d.filter(function (x) { return x.yr === a[0]; })[0];
    if (!r || !r.ap) return;
    var yy = apBase - Math.max(4, r.ap / maxAP * (apH - 6));
    var left = a[0] === 1945;
    s += svgText(cx(a[0]) + (a[0] === 1927 ? 9 : left ? 4 : -4), a[0] === 1927 ? apTop + 10 : yy - 11, a[0] + ' · ' + a[1] + ' (' + NF.format(r.ap) + ')', 'mono-call', left ? 'end' : '');
  });
  s += svgText(L, H - 8, '1922', 'mono-tick') + svgText(W - Rm, H - 8, '1949', 'mono-tick', 'end');
  d.forEach(function (r) {
    s += '<rect class="mono-hit" x="' + f1(cx(r.yr) - step / 2) + '" y="' + (TOP - 8) + '" width="' + f1(step) + '" height="' + (apBase - TOP + 8) + '" tabindex="0" aria-label="' +
      esc(r.yr + ': ' + r.es + ' suppression records, ' + r.cs + ' constitution records, ' + r.ap + ' provincial reassignments, ' + r.cd + ' name changes, ' + r.ce + ' territory changes') + '"' +
      tipAttr(String(r.yr), [['ES · suppression records', NF.format(r.es)], ['CS · constitution records', NF.format(r.cs)], ['AP · province reassignments', NF.format(r.ap)], ['CD · name changes', NF.format(r.cd)], ['CE · territory changes', NF.format(r.ce)]]) + '/>';
  });
  s += '</svg>';
  return figure(1, 'The Interwar Administrative Wave, 1922–1949',
    'Records per year in the ISTAT SITUAS variation registers. Suppressions and mergers point down; constitutions and reconstitutions point up.',
    '<div class="mono-scroll">' + s + '</div>',
    'Source: ISTAT SITUAS variation registers, events dated 02/12/1921 to 31/12/1949 (1922–1949 plotted). The unit is a register record, often one per source–successor pair, so counts are not numbers of distinct municipalities and do not net to the roster change. AP excludes changes between old and modern abbreviations of one province. Hover or tab across a year for all five event types.',
    dataTable(['Year', 'ES', 'CS', 'AP', 'CD', 'CE'], d.map(function (r) { return [String(r.yr), r.es, r.cs, r.ap, r.cd, r.ce]; }), 'SITUAS events by year'));
}

/* ═════════════ Figure 2 · coverage gains ═════════════ */
function breakdownText(b) {
  if (!b) return '';
  if (typeof b === 'string') return b;
  return Object.keys(b).filter(function (k) { return num(b[k]) !== 0; }).map(function (k) { return k.replace(/_/g, ' ') + ' ' + fmt(b[k]); }).join(' · ');
}
function figureCoverage() {
  var d = coverageRows();
  if (!d.length) return missing('The coverage-gain series');
  var W = 980, L = 238, BW = 530, ROW = 38, TOP = 26, H = TOP + d.length * ROW + 6;
  function x(n) { return L + BW * n / TARGET; }
  var s = '<svg class="mono-svg" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Share of ' + NF.format(TARGET) + ' target municipalities covered, by variable and by source of the value">';
  [0, .25, .5, .75, 1].forEach(function (t) {
    var gx = L + BW * t;
    s += '<line class="mono-grid" x1="' + f1(gx) + '" x2="' + f1(gx) + '" y1="' + TOP + '" y2="' + (H - 6) + '"/>' + svgText(gx, 14, (t * 100) + '%', 'mono-tick', 'middle');
  });
  s += svgText(W, 14, 'Final coverage · added by OCR', 'mono-tick', 'end');
  d.forEach(function (r, i) {
    var y = TOP + i * ROW + 8, h = 18, at = 0;
    s += svgText(L - 12, y + 9, r.label, 'mono-lab', 'end') + svgText(L - 12, y + 22, r.key, 'mono-sublab', 'end');
    s += '<rect class="mono-seg-na" x="' + L + '" y="' + (y + 2) + '" width="' + BW + '" height="' + h + '"/>';
    [[r.base, 'mono-seg-base'], [r.manual, 'mono-seg-r'], [r.ocr, r.weighted ? 'mono-seg-ocrw' : 'mono-seg-ocr']].forEach(function (seg) {
      if (seg[0] <= 0) return;
      var w = BW * seg[0] / TARGET;
      s += '<rect class="' + seg[1] + '" x="' + f1(x(at)) + '" y="' + (y + 2) + '" width="' + f1(Math.max(1, w - 2)) + '" height="' + h + '"/>';
      at += seg[0];
    });
    s += svgText(W, y + 10, NF.format(r.total) + ' / ' + NF.format(TARGET) + ' · ' + pct(100 * r.total / TARGET), 'mono-val', 'end') +
      svgText(W, y + 24, '+' + NF.format(r.ocr) + ' · ' + NF.format(r.na) + ' NA remain', 'mono-sublab', 'end');
    var rows = [['Original base CSV', NF.format(r.base)], ['Manual R script additions', NF.format(r.manual)], ['Vision OCR + SITUAS cross-walk', NF.format(r.ocr)]];
    if (r.split) rows.push(['of which weighted maxi-comune splits', NF.format(r.split)]);
    rows.push(['Remaining structural NA', NF.format(r.na)], ['Final coverage', NF.format(r.total) + ' · ' + pct(100 * r.total / TARGET)]);
    s += '<rect class="mono-hit" x="0" y="' + (y - 6) + '" width="' + W + '" height="' + ROW + '" tabindex="0" aria-label="' + esc(r.label + ': ' + rows.map(function (p) { return p[0] + ' ' + p[1]; }).join(', ')) + '"' +
      tipAttr(r.label, rows, r.breakdown ? 'NA by lineage type: ' + breakdownText(r.breakdown) : '') + '/>';
  });
  s += '</svg>';
  var legend = '<ul class="mono-legend"><li><i class="mono-sw mono-sw-base"></i>Original base CSV</li><li><i class="mono-sw mono-sw-r"></i>Manual R script additions</li>' +
    '<li><i class="mono-sw mono-sw-ocr"></i>Verified Vision OCR + SITUAS cross-walk (strict)</li><li><i class="mono-sw mono-sw-ocrw"></i>Same, population-weighted splits included</li><li><i class="mono-sw mono-sw-na"></i>Remaining NA</li></ul>';
  return figure(2, 'Dataset Coverage Gains Across ' + NF.format(TARGET) + ' Target Municipalities',
    'Each bar is the full 1950 roster. Segments show where each non-missing value came from.',
    legend + '<div class="mono-scroll">' + s + '</div>',
    'Source: final harmonized datasets. A value is counted once, under the first stage that supplied it.',
    dataTable(['Variable', 'Base', 'Manual R', 'OCR + SITUAS', 'Final', 'NA'], d.map(function (r) { return [r.key, fmt(r.base), fmt(r.manual), fmt(r.ocr), fmt(r.total), fmt(r.na)]; }), 'Coverage by variable and source'));
}

/* ═════════════ Figure 3 · regional compression and recovery ═════════════ */
function atlasRegionHref(r) { return '#/region/' + encodeURIComponent(r); }
var xwRegions = null;
function crosswalkRegion(r) {
  if (!xwRegions) { xwRegions = {}; Object.keys(NODES).forEach(function (id) { if (NODES[id].reg) xwRegions[NODES[id].reg] = true; }); }
  return xwRegions[r] ? '#/crosswalk/macro/' + encodeURIComponent(r) : '#/crosswalk';
}
function signedPct(a, b) { var v = 100 * (a / b - 1); return (v > .05 ? '+' : v < -.05 ? '−' : '±') + Math.abs(v).toFixed(0) + '%'; }
function figureRegions() {
  var d = regionalRows();
  if (!d.length) return missing('The regional structure series');
  var idx = [];
  d.forEach(function (r) { idx.push(100 * r.n29 / r.n21, 100 * r.n50 / r.n21); });
  var lo = Math.floor(Math.min.apply(null, idx.concat([100])) / 10) * 10, hi = Math.ceil(Math.max.apply(null, idx.concat([100])) / 10) * 10;
  var W = 980, L = 196, PW = 406, ROW = 28, TOP = 30, H = TOP + d.length * ROW + 6;
  function x(v) { return L + PW * (v - lo) / Math.max(1, hi - lo); }
  var s = '<svg class="mono-svg" viewBox="0 0 ' + W + ' ' + H + '" role="group" aria-label="Number of municipalities per region in 1929/31 and 1950, as a percentage of the 1921 count">';
  for (var t = lo; t <= hi; t += 10) {
    s += '<line class="' + (t === 100 ? 'mono-axis' : 'mono-grid') + '" x1="' + f1(x(t)) + '" x2="' + f1(x(t)) + '" y1="' + (TOP - 4) + '" y2="' + (H - 4) + '"/>' + svgText(x(t), 16, t + '%', 'mono-tick' + (t === 100 ? ' mono-tick-strong' : ''), 'middle');
  }
  s += svgText(790, 16, 'comuni 1921 → ’29 → ’50', 'mono-tick', 'end') + svgText(W, 16, 'open in', 'mono-tick', 'end');
  d.forEach(function (r, i) {
    var y = TOP + i * ROW + 12, a = 100 * r.n29 / r.n21, b = 100 * r.n50 / r.n21;
    s += '<line class="mono-rowrule" x1="0" x2="' + W + '" y1="' + (y + 14) + '" y2="' + (y + 14) + '"/>' + svgText(L - 22, y + 4, r.region, 'mono-lab', 'end');
    /* two parallel segments so a recovery never hides the compression beneath it */
    s += '<line class="mono-db-down" x1="' + f1(x(100)) + '" x2="' + f1(x(a)) + '" y1="' + (y - 3) + '" y2="' + (y - 3) + '"/>' +
      '<line class="mono-db-up" x1="' + f1(x(a)) + '" x2="' + f1(x(b)) + '" y1="' + (y + 3) + '" y2="' + (y + 3) + '"/>' +
      '<circle class="mono-db-21" cx="' + f1(x(100)) + '" cy="' + y + '" r="4.5"/><circle class="mono-db-29" cx="' + f1(x(a)) + '" cy="' + (y - 3) + '" r="5"/>' +
      '<path class="mono-db-50" d="M' + f1(x(b)) + ',' + (y - 3) + 'l6,6l-6,6l-6,-6z"/>';
    s += svgText(790, y + 4, NF.format(r.n21) + ' → ' + NF.format(r.n29) + ' → ' + NF.format(r.n50), 'mono-val', 'end');
    var rows = [['1921', NF.format(r.n21) + ' · 100%'], ['1929/31', NF.format(r.n29) + ' · ' + pct(a) + ' (' + signedPct(r.n29, r.n21) + ')'], ['01/01/1950', NF.format(r.n50) + ' · ' + pct(b) + ' (' + signedPct(r.n50, r.n21) + ')']];
    if (r.n27 !== null && r.n27 !== undefined) rows.splice(1, 0, ['1927', NF.format(r.n27)]);
    s += '<rect class="mono-hit" x="0" y="' + (y - 14) + '" width="800" height="' + ROW + '" tabindex="0" aria-label="' + esc(r.region + ': ' + rows.map(function (p) { return p[0] + ' ' + p[1]; }).join(', ')) + '"' + tipAttr(r.region, rows) + '/>';
    s += '<a class="mono-svglink" href="' + atlasRegionHref(r.region) + '" aria-label="' + esc('Open ' + r.region + ' in the Municipal Atlas') + '">' + svgText(870, y + 4, 'Atlas', 'mono-linktext', 'end') + '</a>' +
      '<a class="mono-svglink" href="' + crosswalkRegion(r.region) + '" aria-label="' + esc('Open ' + r.region + ' in Cross-walk Vectors') + '">' + svgText(W, y + 4, 'Cross-walk', 'mono-linktext', 'end') + '</a>';
  });
  s += '</svg>';
  var legend = '<ul class="mono-legend"><li><i class="mono-sw mono-sw-21"></i>1921 baseline (100%)</li><li><i class="mono-sw mono-sw-29"></i>1929/31 count, line from 1921</li><li><i class="mono-sw mono-sw-50"></i>1950 count, line from 1929/31</li></ul>';
  return figure(3, 'Regional Municipal Compression and Post-War Recovery, 1921 → 1929/31 → 1950',
    'Municipal counts indexed to each region’s 1921 roster, ordered from the deepest 1921–1929 compression.',
    legend + '<div class="mono-scroll">' + s + '</div>',
    'Counts compare rosters at each census date. They are net figures and also reflect changes to national borders.',
    dataTable(['Region', '1921', '1929/31', '1950', '1921→29', '1921→50'], d.map(function (r) { return [r.region, fmt(r.n21), fmt(r.n29), fmt(r.n50), signedPct(r.n29, r.n21), signedPct(r.n50, r.n21)]; }), 'Municipal counts by region'));
}

/* ═════════════ Chapter I ═════════════ */
function latinaCode() {
  var hit = Object.keys(NODES).filter(function (id) { var n = NODES[id]; return n.yr === 1950 && String(n.name).toUpperCase() === 'LATINA'; })[0];
  return hit ? NODES[hit].code : '';
}
function caseStrip() {
  var latina = latinaCode();
  var cases = [
    ['Agliè', 'TO ↔ AO', '001001', '⊕ ⊘ ⇄ ⇢', 'Moved to Aosta in 1927, absorbed into a 1929 maxi-comune, restored 1945–47.'],
    ['Verbania', 'NO', '003156', '⊕', 'A permanent merger bringing together 8 Liberal-era municipalities on Lake Maggiore.'],
    ['Acqui Terme', 'AL', '006001', '⊘', 'Absorbed Terzo and Visone in 1929; both were later reconstituted (80.3% / 12.1% / 7.7% split).'],
    ['Latina / Littoria', 'LT', latina, '✦', 'A new Pontine Marshes municipality and province carved out in 1932–34.'],
    ['Briga Alta', 'CN', '004031', '⚑', 'Briga Marittima partitioned with France under the 1947 Peace Treaty.']
  ];
  return '<ul class="mono-cases">' + cases.filter(function (c) { return c[2]; }).map(function (c) {
    return '<li><a class="mono-case" href="#/comune/' + esc(c[2]) + '"><span class="mono-case-signs" aria-hidden="true">' + c[3] + '</span><strong>' + esc(c[0]) + '</strong><span class="mono-case-prov">' + esc(c[1]) + ' · ' + esc(c[2]) + '</span><span class="mono-case-text">' + esc(c[4]) + '</span><span class="mono-case-go">Open sheet →</span></a></li>';
  }).join('') + '</ul>';
}

function overviewHTML() {
  var c21 = censusCount(1921), c27 = censusCount(1927), c29 = censusCount(1929), c50 = TARGET;
  var P = pdfStats();
  var v21 = validationOf('popres_1921_tot'), v27 = validationOf('ind_workers_1927');
  function metric(value, label, detail) { return '<div class="mono-metric"><dt>' + esc(label) + '</dt><dd class="mono-metric-v">' + value + '</dd><dd class="mono-metric-d">' + detail + '</dd></div>'; }
  var h = '<header class="mono-mast">' + row(
    '<p class="mono-rubric">Italian Historical Census Monograph · 1921 – 1950</p><h1>Pre-War Italy on Harmonized Municipal Boundaries</h1>' +
    '<p class="mono-lead">This dataset places Italy’s <strong>1921 Population Census</strong> (<em>Tavola XX</em>), <strong>1927 Industrial &amp; Commercial Census</strong> (<em>Vol. I</em>) and <strong>1929 Agricultural Cadastre</strong> (<em>Quadro I</em>) on common municipal boundaries across four administrative regimes (1921, 1927, 1929/31 and 01/01/1950), with each series linked to ' + (P.n ? NF.format(P.n) + ' ' : '') + 'OCR-cropped primary archival PDFs and to the live ISTAT SITUAS records.</p>',
    note('Every census figure is an OCR extraction or a prior transcription. Check the cropped scan before citing a value.', 'Citing.')) + '</header>';

  h += '<nav class="mono-entries" aria-label="Open an interactive chapter">' +
    '<a class="mono-entry" href="#/atlas"><span class="mono-entry-t"><b>II</b> Open Municipal Atlas →</span><span class="mono-entry-d">Drill from Italy → Region → Province → Municipality across any of the 4 boundary years, audit derivations, and preview cropped scans.</span></a>' +
    '<a class="mono-entry" href="#/crosswalk"><span class="mono-entry-t"><b>III</b> Open Cross-walk Vectors →</span><span class="mono-entry-d">Trace provincial creations and municipal fusions and splits across all four census rosters in a single vector sheet.</span></a></nav>';

  h += '<dl class="mono-metrics">' +
    metric(NF.format(c50), 'Target 1950 municipalities', NF.format(c21 + c27 + c29 + c50) + ' municipal records across 4 dates') +
    metric('−' + NF.format(c21 - c29), '1921 → 1929 net municipal compression', NF.format(c21) + ' → ' + NF.format(c29) + '; a net ' + NF.format(c50 - c29) + ' restored by 1950') +
    metric((P.n ? NF.format(P.n) : '—') + ' <small>PDFs' + (P.mb ? ' · ' + NF1.format(P.mb) + ' MB' : '') + '</small>', 'Targeted OCR source archive',
      (P.saved && P.origMb ? pct(P.saved) + ' smaller than the ' + NF.format(P.origMb) + ' MB of original scans; ' : '') + (P.pages ? NF.format(P.pages) + ' cropped table and strip pages' : '')) +
    (v21 ? metric(pct(v21.ep) + ' <small>–</small> ' + pct(v21.wp), '1921 population: double-entry agreement', 'Exact → within tolerance on ' + NF.format(v21.n) + ' independently coded rows' + (v27 ? '. 1927 industry: ' + pct(v27.ep) + ' – ' + pct(v27.wp) + ' on ' + NF.format(v27.n) : '') + '. <a href="#/methodology/validation">All variables</a>')
      : metric('—', 'Double-entry agreement', 'See <a href="#/methodology/validation">validation</a>')) + '</dl>';

  h += section('problem', 'The problem', 'The Harmonization Problem',
    row('<p>A comparison of municipalities between 1921 and 1950 cannot simply join on names or codes. The unit of observation itself moves. Italy had <strong>' + NF.format(c21) + '</strong> municipal records on the 1921 roster, <strong>' + NF.format(c27) + '</strong> on the 1927 roster and <strong>' + NF.format(c29) + '</strong> on the 1929/31 roster. The 01/01/1950 target has <strong>' + NF.format(c50) + '</strong>.</p>' +
      '<p>Some places were suppressed and folded into a larger neighbour; many were later restored, not always with their old territory. Others changed province or name, were newly founded, or were divided by an international border. A census value therefore belongs to a <em>boundary</em> as much as to a place.</p>' +
      '<p>The solution here is a lineage graph built from ISTAT SITUAS events. Where sources can be added together, they are. Where one source must be divided, the strict series says <code>NA</code>, and any estimate is labelled as weighted.</p>',
      note('<br><span class="mono-signs">●</span> unchanged 1:1<br><span class="mono-signs">⊕</span> exact aggregation<br><span class="mono-signs">⊘</span> weighted split<br><span class="mono-signs">⇄</span> province change<br><span class="mono-signs">⚑</span> international treaty', 'Reading the signs.') +
      note('The four rosters are snapshots. A net change between two of them can hide offsetting suppressions and creations; Figure 1 counts the events.')));

  h += section('reform-wave', 'Events', 'Interwar Reform Wave (1922–49)',
    row('<p>The administrative history comes in two large movements: consolidation in the late 1920s, then a slower reversal that gathers pace after the war.</p>') + figureWave());

  h += section('coverage', 'Evidence', 'OCR Coverage Gains',
    row('<p>Targeted OCR and cross-walk reconstruction fill cells that the earlier base file and manual additions left empty. The gain is largest for the 1929 agricultural series.</p>',
      note('<em>Strict</em> series keep <code>NA</code> where a 1929 source would have to be divided. <em>Weighted</em> series estimate those splits. The two are published side by side so results can be tested against both.', 'Strict and weighted.') +
      note('<code>agri_workers_1929</code> is not one measure: its definition depends on the source template. <a href="#/methodology/streams">Read this before using it.</a>', 'Caution.')) + figureCoverage());

  h += section('regions', 'Geography', 'Regional Compression',
    row('<p>Consolidation was very uneven. Each row below starts from the same 100% in 1921, so regions of very different size can be compared directly. Open any region in the Atlas or trace it in the cross-walk.</p>') + figureRegions());

  h += section('cases', 'Case studies', 'Canonical Boundary Lineages to Inspect',
    row('<p>Five municipality sheets that show the boundary signs at work, each with its lineage diagram, derivations and source scans.</p>') + caseStrip());

  h += '<footer class="mono-next"><a href="#/methodology">Continue to IV · Methodology &amp; Codebook →</a></footer>';
  return h;
}

/* ═════════════ Chapter IV ═════════════ */
function streamsInfo(key) { return (M.streams_summary || {})[key] || {}; }
function missingList() { return pick(streamsInfo('agr1929'), ['missing_12_fascicoli', 'missing_fascicoli']) || []; }
/* the data key says "12"; the title always counts the list itself */
function missingFascicoli() {
  var list = missingList(), have = num(streamsInfo('agr1929').pdfs);
  if (!list.length) return '';
  return '<details class="mono-disclose"><summary>' + list.length + (have ? ' of ' + (have + list.length) : '') + ' provincial 1929 fascicoli are not in the local scan archive</summary>' +
    '<p>Values for these fascicoli could not be read from a local scan. Where a 1950 figure for the 1929 series exists, it comes from the earlier base file or manual additions. Figures in parentheses count the 1929/31 municipalities in each fascicolo.</p><ul class="mono-fasc">' +
    list.map(function (f) {
      if (typeof f === 'string') return '<li>' + esc(f) + '</li>';
      var n = num(f.n_comuni_1931);
      return '<li>' + esc([f.prov_name || f.name, f.sigla].filter(Boolean).join(' · ')) + (n !== null ? ' <span class="muted">(' + NF.format(n) + ')</span>' : '') + '</li>';
    }).join('') + '</ul></details>';
}
function eq(label, lines) {
  return '<div class="mono-eq" role="math" aria-label="' + esc(label) + '">' + lines.map(function (l) { return '<div>' + l + '</div>'; }).join('') + '</div>';
}
function streamsSection() {
  var P = pdfStats(), a = streamsInfo('pop1921'), b = streamsInfo('ind1927'), c = streamsInfo('agr1929');
  function archive(x, unit) { return x.pages ? NF.format(x.pages) + ' ' + unit + (x.mb ? ' · ' + Number(x.mb).toFixed(2) + ' MB' : '') : '—'; }
  function check(v, text) { return num(v) === null ? '' : '<small>' + pct(v) + ' ' + text + '</small>'; }
  function table() {
    var rows = [
      ['1921 Population', 'Tavola XX, “nei singoli Comuni”', (a.pdfs || '—') + ' regional volumes', archive(a, 'table pages'), '9-divider lattice fit; row algebra M + F = MF and literate + illiterate = population over 6' + check(a.row_math_ok_pct, 'of extracted rows pass the row check') + check(a.circ_sum_ok_pct, 'pass the circondario subtotal check')],
      ['1927 Industry &amp; Commerce', 'Vol. I, “Comuni del Regno”', (b.pdfs || '—') + ' provincial stitched spreads', archive(b, 'pages'), 'Deskew and pixel alignment at <code>y_body_top</code>, so pages A, B and D line up row for row' + check(b.es_math_ok_pct, 'of extracted rows satisfy industry + commerce = total establishments')],
      ['1929 Catasto Agrario', 'Tav. II &amp; III, Quadro I', (c.pdfs || '—') + ' available provincial fascicoli', archive(c, 'page strips'), 'Top-of-page strips of <em>Quadro I</em>; two templates' + check(c.box4_math_ok_pct, 'of extracted rows pass the farm-count (box 4) check')]
    ];
    return '<div class="mono-tablewrap"><table class="mono-table mono-streams"><thead><tr><th scope="col">Stream</th><th scope="col">Table</th><th scope="col">Volumes</th><th scope="col">Cropped archive</th><th scope="col">Extraction and checks</th></tr></thead><tbody>' +
      rows.map(function (r) { return '<tr>' + r.map(function (v, i) { return i ? '<td>' + v + '</td>' : '<th scope="row">' + v + '</th>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function tmplCount(f, r) { return num(c[f]) === null ? '' : ' <small>' + NF.format(c[f]) + ' fascicoli · ' + NF.format(c[r]) + ' extracted rows</small>'; }
  return section('streams', 'Section 1', 'Primary Archival Sources & Targeted Sub-Page OCR',
    row('<p>Three census streams were read with optical character recognition applied to the relevant table or strip only. The ' + (P.n ? NF.format(P.n) + ' ' : '') + 'cropped PDFs keep the evidence for each value close to the number. How the pages were selected, cropped, read and corrected is set out in <a href="#/pipeline">Chapter V</a>.</p>',
      note((P.pages ? NF.format(P.pages) + ' cropped pages in all. ' : '') + 'Pass rates describe the raw files before the cross-walk. They include rows fixed after OCR, whose check flag the fix sets (<a href="#/pipeline/corrections">Chapter V, Section 5</a>).', 'Archive.')) + table() +
    row('<h3>1921 Population</h3><p>Column boundaries are fitted as a lattice of nine vertical dividers. Each row is then checked against the table’s own algebra: males plus females equals the total, and literates plus illiterates equals the population over six.</p>',
      note('An identity check catches many misread digits, but not compensating errors or a row matched to the wrong municipality.', 'Limit.')) +
    row('<h3>1927 Industry &amp; Commerce</h3><p>Each municipality’s row runs across several pages. The pages are deskewed and aligned at the top of the table body, giving one strip of <code>[Comune (p. A) | Totale Industria (p. B) | Totale Commercio &amp; Complesso (p. D)]</code>.</p>') +
    row('<h3>1929 Catasto Agrario: two templates</h3><p>The strips come from the top of each <em>Quadro I</em> page (about y = 0.02–0.20). The fascicoli use two layouts. The pipeline detects the layout for each fascicolo, and the extended CSV records it in <code>agri_template_1929</code>.</p>' +
      '<dl class="mono-templates"><div><dt>Template A · <code>1930_workers</code>' + tmplCount('tmpl_1930_fascicoli', 'tmpl_1930_rows') + '</dt><dd>OCR values of <code>agri_workers_1929</code> count persons with agriculture as their <strong>main occupation</strong>. Farm counts come from the <em>In complesso N.</em> line, which can be checked against the sum of the 13 farm size-class rows (<em>Fino a 0,25</em> … <em>oltre 1.000</em>).</dd></div>' +
      '<div><dt>Template B · <code>1931_componenti</code>' + tmplCount('tmpl_1931_fascicoli', 'tmpl_1931_rows') + '</dt><dd>OCR values of <code>agri_workers_1929</code> are <strong>members (<em>componenti</em>) of agricultural households</strong> from the 1931 population census. Farm counts are read from two side-by-side sub-tables, size class and tenure system, whose totals should agree.</dd></div></dl>',
      note('The two templates do not measure the same quantity under <code>agri_workers_1929</code>. Do not compare levels across templates without adjustment. At minimum, condition on <code>agri_template_1929</code> or estimate on each separately. The template is <code>NA</code> where no OCR source was linked, so the definition behind those earlier base or manual values is not recorded in that column.', '⚠ Comparability.')) +
    row(missingFascicoli() || '<p class="mono-missing">The list of unavailable 1929 fascicoli is not included in this build.</p>'));
}
function algebraSection() {
  return section('algebra', 'Section 2', 'ISTAT SITUAS Graph Simulation & Bi-Directional Harmonization',
    row('<p>SITUAS events are replayed as a directed graph linking municipal records across the four dates. To place a source census <span class="mono-m"><i>S</i> ∈ {1921, 1927, 1929}</span> on a target anchor <span class="mono-m"><i>A</i> ∈ {1921, 1927, 1929, 1950}</span>, let <span class="mono-m">𝒫(<i>a</i>)</span> be the source records linked to target <span class="mono-m"><i>a</i></span>, and <span class="mono-m">𝒞(<i>s</i>)</span> the targets linked to source <span class="mono-m"><i>s</i></span>. The anchor may be later or earlier than the source.</p>',
      note('Event families used: <b>ES</b> suppressions, <b>CS</b> constitutions, <b>AP</b> province reassignments, <b>CD</b> name changes and <b>CE</b> territory changes.', 'SITUAS.')) +
    row('<h3>Rule 1 · Invariant 1:1 lineage <span class="mono-signs">●</span></h3>' + eq('Y a equals X s', ['<i>Y</i><sub>a</sub> = <i>X</i><sub>s</sub>']) +
      '<h3>Rule 2 · Exact aggregation <span class="mono-signs">⊕</span> many → 1</h3>' + eq('Y a equals the sum of X s over the parents of a', ['<i>Y</i><sub>a</sub> = <span class="mono-sum">∑<sub><i>s</i> ∈ 𝒫(<i>a</i>)</sub></span> <i>X</i><sub>s</sub>']) +
      '<p>This covers forward mergers, such as the 1921 → 1929 maxi-comuni or Verbania from 1921 to 1950, and recombination when projecting backward. It requires every contributing source to lie wholly inside the target and to be non-missing.</p>',
      note('Aggregation adds no allocation assumption. It still inherits any error in the source figures.')) +
    row('<h3>Rule 3 · Population-weighted allocation <span class="mono-signs">⊘</span> 1 → many</h3>' +
      eq('Strict Y a is NA. Weighted Y a is the sum over parents of X s times the 1921 population of a divided by the total 1921 population of all children of s', [
        '<i>Y</i><sub>a</sub><sup>(strict)</sup> = NA',
        '<i>Y</i><sub>a</sub><sup>(weighted)</sup> = <span class="mono-sum">∑<sub><i>s</i> ∈ 𝒫(<i>a</i>)</sub></span> <i>X</i><sub>s</sub> · <span class="mono-frac"><span><i>P</i><sub>1921</sub>(<i>a</i>)</span><span>∑<sub><i>a′</i> ∈ 𝒞(<i>s</i>)</sub> <i>P</i><sub>1921</sub>(<i>a′</i>)</span></span>']) +
      '<p>A source that must be divided has no observed value for any one child, so the strict column is <code>NA</code>. The weighted column, marked <code>[w]</code>, assumes the quantity was distributed in proportion to 1921 population. Both are published in <code>EXTENDED-FINAL.csv</code> so that an estimate can be re-run with and without the assumption. Large differences between the two indicate sensitivity to the allocation rule or to the sample that survives the strict filter.</p>',
      note('In the 1950 CSV, separate <code>_weighted</code> columns exist for the two 1929 series. The CSV allocation applies when a target draws on a single divided 1929 source; more tangled many-to-many cases stay <code>NA</code>.', 'Scope.') +
      note('The formula shows the 1950 CSV rule. On other anchors the Atlas uses weights suited to the direction: forward splits onto 1927 use 1927 industry and commerce workers, forward splits onto 1929/31 use 1931 population, and backward allocation uses 1921 population share. If weights are unavailable it falls back to equal shares. Each municipality sheet shows its derivation.', 'Other anchors.') +
      note('Weights based on population are a strong assumption for farm counts and farm labour, especially where a rural hamlet is split from a town.', 'Econometric note.')) +
    row('<h3>International treaty splits <span class="mono-signs">⚑</span></h3><p>When a new border divides a municipality, as with <a href="#/comune/004031">Briga Alta</a> and Briga Marittima (<em>Tenda</em> was also affected by the 1947 Peace Treaty), the part that left Italy has no 1950 Italian counterpart. No defensible share exists, so pre-war municipal totals are withheld and <code>international_split_flag = 1</code>.</p>' +
      '<p class="mono-actions"><button type="button" class="btn" data-mono-open="btnIstat">✓ ISTAT Sources</button> <span class="muted">Opens the links to the live government feeds at <code>situas-servizi.istat.it</code>.</span></p>'));
}
function validationSection() {
  var d = validationRows(), cov = coverageRows();
  function meter(v, cls) { return '<span class="mono-acc"><span class="mono-acc-track"><span class="mono-acc-fill ' + cls + '" style="width:' + f1(Math.max(0, Math.min(100, v))) + '%"></span></span><b>' + pct(v) + '</b></span>'; }
  var table = d.length ? '<div class="mono-tablewrap"><table class="mono-table mono-valid"><caption class="sr-only">Agreement between OCR cross-walk values and independently entered benchmark values</caption><thead><tr><th scope="col">Variable</th><th scope="col" class="r">Benchmark rows</th><th scope="col">Exact match</th><th scope="col">Within tolerance</th></tr></thead><tbody>' +
    d.map(function (r) {
      return '<tr><th scope="row"><code>' + esc(r.variable) + '</code></th><td class="r">' + NF.format(r.n) + '</td><td>' + meter(r.ep, 'is-exact') + (r.exact !== null ? '<small>' + NF.format(r.exact) + ' rows</small>' : '') + '</td><td>' + meter(r.wp, 'is-within') + (r.within !== null ? '<small>' + NF.format(r.within) + ' rows</small>' : '') + '</td></tr>';
    }).join('') + '</tbody></table></div>' : missing('The double-entry benchmark table');
  var nas = ['popres_1921_tot', 'ind_workers_1927', 'agri_workers_1929', 'agri_workers_1929_weighted'].map(function (k) { return cov.filter(function (r) { return r.key === k; })[0]; }).filter(Boolean);
  var naHTML = nas.length ? '<h3>Remaining structural NAs</h3><ul class="mono-nas">' + nas.map(function (r) {
    var b = breakdownText(r.breakdown);
    return '<li><b>' + NF.format(r.na) + '</b><span><code>' + esc(r.key) + '</code>' + (b ? '<small>' + esc(b) + '</small>' : '') + '</span></li>';
  }).join('') + '</ul>' : '';
  return section('validation', 'Section 3', 'Double-Entry Validation & Remaining NAs',
    row('<p>Where a value had already been entered independently (base file or manual R additions), the OCR and cross-walk value was computed separately and the two compared. Agreement is high for the 1921 variables, somewhat lower for 1927, and materially lower for the 1929 agricultural series.</p>',
      note('The benchmark is a second independent entry, not ground truth. A disagreement can arise from either side, or from a different boundary convention.', 'Reading this.') +
      note('For 1927, a value is within tolerance if it differs by at most the larger of 3 units or 1.5% of the earlier value; for the 1929 series, 4 units or 2%.', 'Tolerance.')) +
    table +
    row(naHTML + '<p>These counts are cells left empty out of ' + NF.format(TARGET) + ' target municipalities. They are not random: they cluster in splits and many-to-many lineages, so dropping them can select on administrative history.</p>',
      note('Lineage types: <code>1_to_many</code> split, <code>many_to_many</code> tangled reorganization, <code>many_to_1</code> merger, <code>1_to_1</code> where the source value itself is unavailable.')));
}
var cbState = { scope: 'all', q: '' };
function codebookBodyHTML() {
  var q = cbState.q.trim().toLowerCase();
  var list = codebookRows().filter(function (r) {
    return (cbState.scope === 'all' || (cbState.scope === 'core') === r.core) && (!q || (r.name + ' ' + r.dataset + ' ' + r.census + ' ' + r.type + ' ' + r.def).toLowerCase().indexOf(q) >= 0);
  });
  return list.length ? list.map(function (r) {
    return '<tr><th scope="row"><code>' + esc(r.name) + '</code></th><td>' + esc(r.dataset) + '</td><td>' + esc(r.census) + '</td><td>' + esc(r.type) + '</td><td>' + esc(r.def) + '</td></tr>';
  }).join('') : '<tr><td colspan="5" class="empty">No variable matches.</td></tr>';
}
function codebookCountText() {
  var n = (String(codebookBodyHTML()).match(/<th scope="row">/g) || []).length;
  return n + ' of ' + codebookRows().length + ' columns';
}
function codebookSection() {
  var all = codebookRows(), core = all.filter(function (r) { return r.core; }).length;
  var downloads = datasets.length ? '<div class="mono-downloads">' + datasets.map(function (d) {
    return '<a class="btn" href="' + esc(encodeURI(d.path || 'datasets/' + d.filename)) + '" download="' + esc(d.filename) + '" data-dataset="' + esc(d.id) + '" title="' + esc(d.title || d.filename) + '">⤓ ' + esc(d.filename) + ' <small>' + (num(d.cols) !== null ? d.cols + ' cols' : '') + '</small></a>';
  }).join('') + '</div>' : '';
  var chips = [['all', 'All columns', all.length], ['core', 'Core CSV', core], ['ext', 'Extended-only', all.length - core]].map(function (c) {
    return '<button type="button" class="chip" data-mono-scope="' + c[0] + '" aria-pressed="' + (cbState.scope === c[0]) + '">' + c[1] + ' <em>' + c[2] + '</em></button>';
  }).join('');
  return section('codebook', 'Section 4', 'Variable Codebook',
    row('<p>The reference dictionary for the published CSV columns. In the CSV files a missing value is written <code>NA</code>; in the province abbreviation field, <code>NA</code> can also mean Napoli.</p>',
      note('In R, read the files with care: the default <code>na.strings = "NA"</code> will turn the Napoli sigla into a missing value.', 'Import.')) +
    downloads + (all.length ? '<div class="mono-cbbar"><div class="chips" role="group" aria-label="Dataset">' + chips + '</div><input type="search" id="monoCbSearch" placeholder="Search variables and definitions" aria-label="Search the codebook" value="' + esc(cbState.q) + '"><span class="mono-cbcount" id="monoCbCount" aria-live="polite">' + codebookCountText() + '</span></div>' +
      '<div class="mono-tablewrap"><table class="mono-table mono-codebook"><thead><tr><th scope="col">Column name</th><th scope="col">Dataset</th><th scope="col">Source census</th><th scope="col">Type</th><th scope="col">Definition &amp; harmonization rule</th></tr></thead><tbody id="monoCbBody">' + codebookBodyHTML() + '</tbody></table></div>' : missing('The variable codebook')));
}
function methodologyHTML() {
  return '<header class="mono-mast">' + row('<p class="mono-rubric">Chapter IV · Academic Appendix</p><h1>Methodology, Codebook &amp; QA Validation</h1><p class="mono-lead">How the three census streams were read, how their values are carried across boundary changes, how far they agree with independent entry, and what every published column means.</p>') + '</header>' +
    streamsSection() + algebraSection() + validationSection() + codebookSection() +
    '<footer class="mono-next"><a href="#/overview">← Back to I · Overview</a><a href="#/pipeline">Continue to V · OCR Pipeline →</a></footer>';
}

/* ═════════════ Chapter V ═════════════ */
var PIPE = M.pipeline || {};
var CENSUS_KEYS = [['pop1921', '1921 Population'], ['ind1927', '1927 Industry &amp; Commerce'], ['agr1929', '1929 Catasto Agrario']];
function frac(v) { return num(v) === null ? '—' : Number(v).toFixed(2); }
function pipeStream(k) { return (PIPE.streams || {})[k] || {}; }
function pipeTotal(field) {
  var t = 0, seen = false;
  CENSUS_KEYS.forEach(function (c) { var v = num(pipeStream(c[0])[field]); if (v !== null) { t += v; seen = true; } });
  return seen ? t : null;
}
/* one scan plate: the image opens at full size in a new tab */
function plate(key, letter, caption, alt) {
  var f = (PIPE.figures || {})[key];
  if (!f) return '';
  return '<figure class="mono-plate"><a href="' + esc(encodeURI(f.path)) + '" target="_blank" rel="noopener" title="Open at full size">' +
    '<img src="' + esc(encodeURI(f.path)) + '" width="' + num(f.w) + '" height="' + num(f.h) + '" alt="' + esc(alt) + '" loading="lazy" decoding="async"></a>' +
    '<figcaption><b>' + letter + '</b> ' + caption + '</figcaption></figure>';
}
function plates(pages, details) {
  var p = pages.join(''), d = details.join('');
  return p || d ? '<div class="mono-plates' + (pages.length > 1 ? ' is-pair' : '') + '"><div class="mono-plates-pages">' + p + '</div><div class="mono-plates-details">' + d + '</div></div>' : missing('This example figure');
}
var FLOW = [
  ['Source scan', 'Volumes from the ISTAT Historical Digital Library: PDFs of 1-bit page images, most with a text layer from an earlier OCR.'],
  ['Page selection', 'Only pages holding the target table: fixed page ranges (1921), the volume’s own index (1927), automatic detection of <em>Quadro I</em> pages (1929).'],
  ['Rendering', 'Each selected page rendered to greyscale, at 300 dpi (350 dpi for 1927).'],
  ['Geometry &amp; crop', 'Deskew, a column lattice fitted to the printed rules, and a crop to the table body or to a strip.'],
  ['Cleaning', 'Printed table rules whitened so that they are not read as the digits 1 or 7.'],
  ['OCR', 'Apple Vision on every crop. The PDF’s own text layer is kept as a second, independent reading.'],
  ['Parsing', 'Text boxes assigned to rows and columns; common confusions (l → 1, U → 0) and Italian thousand separators normalised.'],
  ['Checks', 'Each row tested against the table’s own arithmetic, and subtotals against printed totals.'],
  ['Roster matching', 'Each row matched to one municipality of the official ISTAT roster for its census date.'],
  ['Corrections', 'Rows that fail a check are read again: by rule, from contact sheets, or with AI coding agents (Section 5).'],
  ['Raw CSV', 'One file per census in <code>data_raw/</code>, which the cross-walk of Chapter IV then harmonizes.']
];
function flowSection() {
  var pages = pipeTotal('pages'), images = pipeTotal('ocr_images'), C = PIPE.corrections || {};
  function metric(value, label, detail) { return '<div class="mono-metric"><dt>' + esc(label) + '</dt><dd class="mono-metric-v">' + value + '</dd><dd class="mono-metric-d">' + detail + '</dd></div>'; }
  return section('flow', 'Section 1', 'The Pipeline at a Glance',
    row('<p>All three censuses pass through the same eleven stages. The stages differ in their parameters, which Sections 2 to 4 give for each census, but not in their order.</p>',
      note('Stages 1 to 9 run locally; no page was sent to an online OCR service. The AI agents in stage 10 are online services and did see crops of the pages.', 'Where.')) +
    '<ol class="mono-flow">' + FLOW.map(function (s, i) { return '<li><b><span>' + (i + 1) + '</span>' + s[0] + '</b><p>' + s[1] + '</p></li>'; }).join('') + '</ol>' +
    '<dl class="mono-metrics">' +
    metric(pages === null ? '—' : NF.format(pages), 'Pages rendered', CENSUS_KEYS.map(function (c) { return fmt(pipeStream(c[0]).pages) + ' · ' + c[0].slice(-4); }).join('<br>')) +
    metric(images === null ? '—' : NF.format(images), 'Images read by Vision', 'Crops, bands and strips in the first pass, before any re-read') +
    metric('Apple <small>Vision</small>', 'OCR engine', 'On-device text recognition in macOS, called from a short Swift tool') +
    metric(fmt(C.ai_rows_total), 'Rows changed with AI agents', 'Across the three raw files. See <a href="#/pipeline/corrections">Section 5</a>') + '</dl>');
}
function scansSection() {
  function dpi(s) { return s && num(s.dpi_min) !== null ? (s.dpi_min === s.dpi_max ? NF.format(s.dpi_min) : NF.format(s.dpi_min) + '–' + NF.format(s.dpi_max) + ' <small>median ' + NF.format(s.dpi_median) + '</small>') + ' dpi' : '—'; }
  var body = CENSUS_KEYS.map(function (c) {
    var s = pipeStream(c[0]), sc = s.scan || {};
    return '<tr><th scope="row">' + c[1] + '</th><td class="r">' + fmt(sc.files) + '</td><td>' + dpi(sc) + '</td><td>' + esc((sc.text_layer || []).join('; ') || '—') +
      (num(sc.text_on_sample) !== null ? '<small>text found on ' + sc.text_on_sample + ' of ' + sc.files + ' sampled pages</small>' : '') + '</td><td class="r">' + fmt(s.pages) + '</td><td class="r">' + fmt(s.ocr_images) + '</td></tr>';
  }).join('');
  return section('scans', 'Section 2', 'Source Scans as Received',
    row('<p>The volumes were downloaded as PDFs from the ISTAT Historical Digital Library. Each page is a bilevel (1-bit, black and white) image. Most files also carry a hidden text layer produced by an earlier OCR run. That layer was not trusted as the answer, but it is used as a second reading (Section 4).</p>',
      note('Resolution and text layer were measured on the middle page of every file used. 1929 fascicoli were scanned at different resolutions, so small print is coarser in some provinces than in others.', 'Measured.') +
      note('Volume I of the 1927 census also exists as a straightened copy of its last part. It is a 216 dpi JPEG, so the 600 dpi original was used instead.', '1927.')) +
    '<div class="mono-tablewrap"><table class="mono-table mono-pipe"><thead><tr><th scope="col">Census</th><th scope="col" class="r">Files</th><th scope="col">Scan resolution</th><th scope="col">Existing text layer</th><th scope="col" class="r">Pages rendered</th><th scope="col" class="r">Images read by Vision</th></tr></thead><tbody>' +
    body + '</tbody></table></div>' +
    row('<p>Bilevel scans have already lost the grey levels of the paper, so a faint or broken digit cannot be recovered by changing a threshold. Where a digit is unreadable, the row fails its check and goes to the corrections of Section 5.</p>'));
}
function croppingSection() {
  var a = pipeStream('pop1921'), b = pipeStream('ind1927'), c = pipeStream('agr1929');
  var strip = (c.strip || [0.02, 0.19]).map(frac);
  return section('cropping', 'Section 3', 'Page Selection, Cropping & Cleaning',
    row('<p>OCR was never run on whole pages. Each page was first reduced to the part of the table that holds the target figures, and the printed rules were removed, because Vision tends to read a vertical rule next to a number as an extra 1 and to drop bold numbers boxed by rules.</p>') +
    row('<h3>1921 Population · Tavola XX</h3><p>The pages of <em>Tavola XX</em> (“nei singoli Comuni”) were taken from fixed page ranges in each regional volume and rendered at ' + fmt(a.dpi) + ' dpi. Horizontal and vertical rules were found by run-length search on a binarised copy. The nine column dividers were then fitted as a lattice: one x position for each 200-pixel band of height, so the fit follows a page that is not quite flat, with interpolation where a divider is broken. The rules were whitened, and the table was cut into one full crop, overlapping bands 480 pixels tall every 340 pixels, and a staggered set of numeric-only bands.</p>',
      note('Overlapping bands mean every row is read at least twice, once near the middle of a band, where recognition is most reliable.', 'Why bands.')) +
    '<figure class="mono-fig"><figcaption><span class="mono-figno">Figure V.1</span><h3>From page to OCR input, 1921</h3><p>Piemonte volume, p. 391 of the PDF (printed p. 349).</p></figcaption>' +
    plates([plate('pop1921_page', 'a', 'Fitted dividers (red), table crop and one band (blue).', 'Tavola XX page with nine fitted column dividers drawn in red and the table crop and one overlapping band outlined in blue')],
      [plate('pop1921_band_raw', 'b', 'The band as rendered.', 'A band of the 1921 table as rendered, with printed column rules'),
       plate('pop1921_band_ocr', 'c', 'The same band as passed to Vision, rules whitened.', 'The same band with the column rules removed')]) + '</figure>' +
    row('<h3>1927 Industry &amp; Commerce · Volume I</h3><p>The volume’s index gives the first page of each of the 92 provinces. A municipality’s row runs across four facing pages: names (page A), industry by class (page B), names again (page C) and commerce with the grand total (page D). Each page was rendered at ' + fmt(b.dpi) + ' dpi and deskewed by its measured angle. The columns were located by fitting the printed rule pattern of the volume, measured once: ' + fmt(b.comb_b) + ' rules on B pages and ' + fmt(b.comb_d) + ' on D pages, with scan-edge shadows in the margins rejected. Only the columns needed were cut out: order number and name, the industry totals, and the commerce and grand totals.</p>',
      note('Fitting the whole rule pattern, rather than each rule, keeps the columns right when one rule is faint or a scan edge looks like a rule.', 'Why a fixed pattern.')) +
    '<figure class="mono-fig"><figcaption><span class="mono-figno">Figure V.2</span><h3>From four pages to one strip, 1927</h3><p>Province of Alessandria, Vol. I pp. 6–9, after deskewing.</p></figcaption>' +
    plates([plate('ind1927_page_a', 'a', 'Page A: names (red), header band (blue).', 'Deskewed page A of the 1927 volume with the order-number and name columns outlined'),
      plate('ind1927_page_b', 'b', 'Page B: industry totals.', 'Deskewed page B with the total industry columns outlined')],
      [plate('ind1927_strip', 'c', 'The aligned strip published in the archive (top of the first page).', 'The published 1927 strip: order number, name, industry totals, commerce totals and grand totals side by side')]) + '</figure>' +
    row('<h3>1929 Catasto Agrario · <em>Quadro I</em></h3><p><em>Tav. II</em> and <em>Tav. III</em> pages were found automatically: a 96 dpi preview of a central band of each page is tested for the table’s layout, and the page’s text layer is checked for its heading. Only the top of each page, from ' + strip[0] + ' to ' + strip[1] + ' of its height, holds <em>Quadro I</em> (“Dati generali”). That strip was rendered at ' + fmt(c.dpi) + ' dpi and read whole. Strips whose totals failed a check got a second pass with the rules whitened, since Vision tended to drop the bold totals of Box 3 and Box 4 when a rule ran beside them.</p>',
      note('The strip also shows the template of the fascicolo, so the layout (Template A or B, see Chapter IV) is detected from the same OCR output.', 'Templates.')) +
    '<figure class="mono-fig"><figcaption><span class="mono-figno">Figure V.3</span><h3>From page to strip, 1929</h3><p>Fascicolo of Ancona, p. 56: Staffolo (Template A).</p></figcaption>' +
    plates([plate('agr1929_page', 'a', 'The strip window on the full page (red).', 'A Tav. III page of the 1929 Catasto with the top strip outlined in red')],
      [plate('agr1929_strip', 'b', 'The strip as read in the first pass.', 'The Quadro I strip at the top of the page, with boxes 1 to 5'),
       plate('agr1929_strip_clean', 'c', 'Second pass for suspect strips: rules whitened by the pipeline’s own function.', 'The same strip with ruling lines removed')]) +
    '<p class="mono-source">Staffolo’s raw row reads 2,301 persons mainly in agriculture (Box 3) and 559 farms (Box 4), as printed in the strip.</p></figure>');
}
function enginesSection() {
  var rows = CENSUS_KEYS.map(function (c) {
    var s = pipeStream(c[0]);
    var unit = { pop1921: 'Full table, overlapping bands, numeric bands', ind1927: 'Column tiles per page band; B and D re-cut once with the fixed rule pattern' + (num(s.second_pass) !== null ? ' <small>' + fmt(s.second_pass) + ' re-cut tiles</small>' : ''), agr1929: 'One strip per page; whitened copies of suspect strips' }[c[0]];
    var second = { pop1921: 'Headers and municipality names cross-checked', ind1927: 'Fused with Vision row by row', agr1929: 'Page detection; votes in the corrections' }[c[0]];
    return '<tr><th scope="row">' + c[1] + '</th><td class="r">' + fmt(s.dpi) + '</td><td class="r">' + (num(s.min_height) === null ? '—' : s.min_height) + '</td><td>' + unit + '</td><td>' + second + '</td></tr>';
  }).join('');
  return section('engines', 'Section 4', 'OCR Engines, Parsing & Checks',
    row('<p>The main engine is Apple’s <strong>Vision</strong> text recognizer (<code>VNRecognizeTextRequest</code>), part of macOS, called on batches of images by a small Swift tool (<code>pipeline/vision_ocr.swift</code>). It ran with the <em>accurate</em> recognition level, the languages Italian and English, and <strong>language correction off</strong>, so that the engine would not “correct” numbers or place names towards dictionary words. For every text box it returns the string, a confidence and the box position, which the parser uses to place it in a row and column.</p>',
      note('Vision’s models change with macOS releases. The same images may give slightly different text on another version; Section 6 records the one used.', 'Version.')) +
    '<div class="mono-tablewrap"><table class="mono-table mono-pipe"><thead><tr><th scope="col">Census</th><th scope="col" class="r">Render dpi</th><th scope="col" class="r">Min. text height</th><th scope="col">Unit sent to Vision</th><th scope="col">Use of the PDF text layer</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
    row('<p>The <strong>second reading</strong> is the text layer already in the PDFs. For 1927 the two are fused: when both engines agree on the industry and commerce figures, or when industry plus commerce matches the printed total up to a one-digit slip, that reading wins; a missing total is never filled in by adding the parts.</p>',
      note('Minimum text height is a share of the image height. Boxes smaller than that are ignored, which drops specks and dot leaders.', 'Min. text height.')) +
    row('<h3>Parsing</h3><p>Text is turned into integers by fixed rules: dot leaders removed, Italian thousand separators joined (<em>3. 440</em> → 3440), letters that stand for digits mapped (<em>l</em>, <em>I</em> and <em>|</em> → 1, <em>U</em> → 0), and a dash read as zero. Boxes are assigned to rows by their vertical position against the row grid of their own page.</p>') +
    row('<h3>Checks</h3><p>Every row is tested against the arithmetic printed in the table. <strong>1921:</strong> males plus females equal the total, for the population over six and for literates, and municipal rows add up to the <em>circondario</em> subtotal. <strong>1927:</strong> industry plus commerce equals the total, for establishments and for workers. <strong>1929:</strong> the categories of Box 3 add up to their total; in Template A the 13 farm size classes add up to <em>In complesso N.</em>; municipal figures add up to the province’s <em>Tav. II</em>.</p>',
      note('A row that passes is very likely read right, but a check cannot see a row attached to the wrong municipality, or two errors that cancel.', 'Limit.')) +
    row('<h3>Roster matching</h3><p>Each row is matched to one municipality of the ISTAT roster for its census date by name similarity (RapidFuzz) within its province, helped by the printed order: order numbers in 1927, and alphabetical position where the OCR name is truncated or blank. Short names are allowed to match the roster name they begin, as in <em>Aiello</em> → <em>Aiello del Friuli</em>.</p>'));
}
function correctionsSection() {
  var C = PIPE.corrections || {}, list = C.rows || [];
  var extracted = num((M.streams_summary || {}).agr1929 && M.streams_summary.agr1929.extracted_n);
  var passed = num((M.streams_summary || {}).agr1929 && M.streams_summary.agr1929.box4_math_ok_n);
  var visual = list.filter(function (r) { return r.census === '1929' && /visually/.test(r.what); })[0];
  var table = list.length ? '<div class="mono-tablewrap"><table class="mono-table mono-pipe mono-fixes"><thead><tr><th scope="col">Census</th><th scope="col">By</th><th scope="col" class="r">Rows</th><th scope="col">What was changed</th><th scope="col">Kept only if</th></tr></thead><tbody>' +
    list.map(function (r) {
      return '<tr><th scope="row">' + esc(r.census) + '</th><td><span class="mono-by ' + (r.kind === 'ai' ? 'is-ai' : 'is-manual') + '">' + esc(r.kind === 'ai' ? r.agent : 'Override') + '</span>' + (r.kind === 'manual' ? '<small>' + esc(r.agent === 'Not recorded' ? 'reader not recorded' : r.agent) + '</small>' : '') +
        '</td><td class="r">' + fmt(r.n) + '</td><td>' + r.what + '</td><td>' + esc(r.rule) + '</td></tr>';
    }).join('') + '</tbody></table></div>' : missing('The correction log');
  return section('corrections', 'Section 5', 'Corrections after OCR',
    row('<p>Rows that failed a check were read again. Some re-reads are plain rules that the pipeline applies to every row. Others were entered as overrides from contact sheets, or made with two <strong>AI coding agents</strong>, OpenAI <em>Codex CLI</em> and Anthropic <em>Claude Code</em>, working from the source images and the PDF text layer. Every change made by an agent is logged in <code>data_raw/verified_codex_claude_patches.json</code> and listed below by method. A row can appear under more than one method.</p>',
      note('The model versions behind the agent sessions were not recorded.', 'Not recorded.')) + table +
    row('<h3>What this means for the 1929 series</h3><p>' + fmt(C.agr_rows_changed) + (extracted ? ' of ' + NF.format(extracted) + ' extracted 1929 rows (' + pct(100 * C.agr_rows_changed / extracted) + ')' : ' rows of the 1929 extraction') + ' were changed after OCR' +
      (visual ? ', and in ' + fmt(visual.n) + ' of them a Box 3 figure was read from an image by an AI agent rather than by OCR' : '') + '. These are the rows where the first extraction was weakest, so they matter most for the agricultural series.</p>',
      note('When a correction is kept, the merge step sets the row’s check flag to <code>True</code>. ' + fmt(C.agr_box4_flag_set) + (passed ? ' of the ' + NF.format(passed) : '') + ' rows that pass the Box 4 check quoted in Chapter IV, and ' + fmt(C.agr_box3_flag_set) + ' rows with <code>box3_math_ok = True</code>, got the flag this way.', 'Check flags.')) +
    row('<h3>Independence from the validation benchmark</h3><p>The double-entry comparison in <a href="#/methodology/validation">Chapter IV</a> is only meaningful if no correction looked at the benchmark values. The correction scripts kept in the project choose rows from the internal checks alone: <code>codex_agr1929_healer.py</code> never reads the benchmark files, and the 1927 pilot reads the benchmark file only for a list of municipality names, to score spellings. The acceptance rules in the table use only figures read from the census pages, plus roster names for matching.</p>',
      note('The agent sessions that produced the Claude recoveries and the Codex contact-sheet readings kept their working files in a temporary folder that no longer exists. How they chose their rows can now be checked only through the acceptance rules.', 'Limit.')));
}
function archiveSection() {
  var A = PIPE.archive || {}, b = A.ind1927 || {}, c = A.agr1929 || {}, S = PIPE.software || {}, P = pdfStats();
  var pk = S.packages || {};
  var repro = [
    ['OCR engine', esc(S.vision || '—')],
    ['Machine', esc(S.machine || '—')],
    ['Python', esc(S.python || '—') + (Object.keys(pk).length ? ' · ' + Object.keys(pk).map(function (k) { return esc(k) + ' ' + esc(pk[k]); }).join(' · ') : '')],
    ['OCR outputs written', esc((S.ocr_days || []).filter(function (d, i, a) { return a.indexOf(d) === i; }).join(' – ') || '—')],
    ['1921 scripts', '<code>stage1_pop1921_italy.py</code> → <code>parse_heal_pop1921_italy.py</code> → <code>fix_pop1921_residuals.py</code>; Piemonte pilot <code>extract_pop1921.py</code>'],
    ['1927 scripts', '<code>run_ind1927_italy.py</code> → <code>fix_ind1927_bd.py</code> → <code>fuse_ind1927_dual_ocr.py</code>; Piemonte pilot <code>extract_ind1927.py</code>'],
    ['1929 scripts', '<code>run_agr1929_italy.py</code> → <code>heal_agr1929_dropped_bold.py</code> → <code>codex_agr1929_healer.py</code>; Piemonte pilot <code>extract_agr1929.py</code>'],
    ['All censuses', '<code>polish_all_streams_final.py</code> → <code>apply_codex_claude_patches.py</code> → <code>build_final_nationwide_datasets.py</code> → <code>build_share_app_assets.py</code> → <code>build_monograph_data.py</code>']
  ];
  return section('archive', 'Section 6', 'Published Archive & Reproducibility',
    row('<p>The ' + (P.n ? NF.format(P.n) + ' ' : '') + 'PDFs behind “Preview Cropped Scan” are built from the same crops, but they are made for reading, and they differ by census.</p>') +
    '<dl class="mono-templates">' +
    '<div><dt>1921 · Tavola XX pages</dt><dd>The pages are copied out of the source files. Their images are byte-for-byte the original scans, and the original text layer is kept.</dd></div>' +
    '<div><dt>1927 · aligned column strips</dt><dd>For each spread, the crops of pages A, B and D are set side by side under a ' + fmt(b.header_px) + '-pixel header band. Pages B and D are stretched row by row so that their rows line up with page A, the strip is narrowed to ' + (num(b.squeeze) !== null ? Math.round(b.squeeze * 100) + '%' : '—') + ' of its width, binarised at grey level ' + fmt(b.threshold) + ' and stored with CCITT Group 4 compression. This is a reading aid, not a facsimile: check a doubtful value against the original pages named in the strip’s caption.</dd></div>' +
    '<div><dt>1929 · <em>Quadro I</em> strips</dt><dd>The top of each page, from ' + frac((c.strip || [])[0]) + ' to ' + frac((c.strip || [])[1]) + ' of its height, is rendered at ' + fmt(c.render_dpi) + ' dpi, scaled to ' + fmt(c.width_px) + ' pixels wide, binarised at grey level ' + fmt(c.threshold) + ' and stored with CCITT Group 4 compression. The window is slightly taller than the one used for OCR.</dd></div></dl>' +
    row('', note('Group 4 compression is lossless for the black-and-white image it stores. The resampling and binarisation before it are not, so the 1927 and 1929 strips are not the original pixels.', 'Lossless?')) +
    row('<h3>Reproducing the run</h3><p>The table lists what a second run needs. The scripts sit in the project’s <code>pipeline/</code> folder and are not part of this app. They are listed by census and in pipeline order, with the Piemonte and Valle d’Aosta pilot scripts last.</p>') +
    '<div class="mono-tablewrap"><table class="mono-table mono-pipe mono-repro"><tbody>' + repro.map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + r[1] + '</td></tr>'; }).join('') + '</tbody></table></div>');
}
function pipelineHTML() {
  return '<header class="mono-mast">' + row('<p class="mono-rubric">Chapter V · Technical Appendix</p><h1>OCR Pipeline: Scans, Crops &amp; Corrections</h1><p class="mono-lead">How the census pages were chosen, cropped, cleaned and read, what was corrected after OCR and by whom, and what a second run would need.</p>',
    note('Chapter IV explains what the published numbers mean. This chapter explains how they were read off the page.', 'Scope.')) + '</header>' +
    flowSection() + scansSection() + croppingSection() + enginesSection() + correctionsSection() + archiveSection() +
    '<footer class="mono-next"><a href="#/methodology">← Back to IV · Methodology &amp; Codebook</a><a href="#/atlas">Open II · Municipal Atlas →</a></footer>';
}

/* ═════════════ chapter rendering ═════════════ */
var rendered = '', hasRendered = false, lastChapter = '';
function reducedMotion() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
function scrollToAnchor(anchor, smooth) {
  var el = anchor && $('mono-a-' + anchor);
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start', behavior: smooth && !reducedMotion() ? 'smooth' : 'auto' });
}
/* Called by the Atlas router; returns the object the global "⤓ Download" dialog expects. */
window.renderMonographRoute = function (hash) {
  var r = routeInfo(hash), root = $('monoRoot');
  var chapter = READING[r.chapter] ? r.chapter : 'overview';
  var fresh = rendered !== chapter;
  hideTip();
  if (fresh) {
    tips = [];
    root.innerHTML = chapter === 'overview' ? overviewHTML() : chapter === 'pipeline' ? pipelineHTML() : methodologyHTML();
    rendered = chapter;
  }
  var samePage = lastChapter === chapter, first = !hasRendered;
  hasRendered = true;
  if (r.anchor) {
    if (first) setTimeout(function () { scrollToAnchor(r.anchor, false); }, 60);
    else { scrollToAnchor(r.anchor, samePage); setActiveSub(r.anchor); }
  } else if (!first) window.scrollTo(0, 0);
  if (!first && !samePage && root.focus) root.focus({ preventScroll: true });
  lastChapter = chapter;
  var title = READING[chapter];
  return { scope: { type: 'italy', y: 1950 }, label: 'Harmonized 01/01/1950', title: title, exporter: null };
};

/* ═════════════ rail ═════════════ */
var drawerOpen = false, pref = '', current = { chapter: '' };
try { pref = window.sessionStorage.getItem('mono-rail') || ''; } catch (e) { /* storage may be unavailable on file:// */ }
function isDocked() {
  var reading = !!READING[current.chapter];
  return window.innerWidth >= (reading ? 1040 : 1440);
}
function isOpen() { return isDocked() ? pref !== 'closed' : drawerOpen; }
function applyRail() {
  var rail = $('monoRail'), btn = $('btnRail');
  if (!rail || !btn) return;
  var docked = isDocked(), open = isOpen(), cls = document.body.classList;
  cls.toggle('mono-docked', docked);
  cls.toggle('mono-drawer', !docked);
  cls.toggle('mono-rail-open', open);
  rail.inert = !open;
  rail.setAttribute('aria-hidden', String(!open));
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? '⇤' : '☰';
  btn.setAttribute('title', open ? 'Hide chapter rail' : 'Show chapter rail');
  btn.setAttribute('aria-label', open ? 'Hide chapter rail' : 'Show chapter rail');
  var backdrop = $('monoBackdrop');
  if (backdrop) backdrop.hidden = docked || !open;
}
function toggleRail() {
  if (isDocked()) {
    pref = isOpen() ? 'closed' : 'open';
    try { window.sessionStorage.setItem('mono-rail', pref); } catch (e) { /* ignore */ }
  } else drawerOpen = !drawerOpen;
  applyRail();
  if (!isDocked() && drawerOpen) { var a = $('monoRail').querySelector('a[aria-current]'); if (a) a.focus({ preventScroll: true }); }
}
function closeDrawer(refocus) {
  if (!drawerOpen) return;
  drawerOpen = false;
  applyRail();
  if (refocus && $('btnRail')) $('btnRail').focus({ preventScroll: true });
}
function railHTML(r) {
  var counts = { 1950: censusCount(1950), 1929: censusCount(1929), 1927: censusCount(1927), 1921: censusCount(1921) };
  var cols = codebookRows().length;
  return '<div class="mono-rail-in"><p class="mono-rail-title">Contents<button type="button" class="mono-rail-close" data-mono-close aria-label="Close chapter rail">✕</button></p><ol class="mono-toc">' + CHAPTERS.map(function (c) {
    var on = c.id === r.chapter;
    return '<li class="' + (on ? 'is-active' : '') + '"><a class="mono-ch" href="' + c.href + '"' + (on ? ' aria-current="true"' : '') + '><span class="mono-ch-n">' + c.num + '</span><span>' + esc(c.title) + '</span></a>' +
      (on ? '<ul class="mono-subs">' + c.subs.map(function (s) {
        var extra = c.id === 'atlas' ? ' <em>' + NF.format(counts[s[2]]) + '</em>' : s[2] === 'codebook' && cols ? ' <em>' + cols + ' cols</em>' : '';
        var cur = (c.id === 'atlas' || c.id === 'crosswalk') ? s[2] === r.sub : s[2] === r.anchor;
        return '<li><a href="' + s[1] + '" data-mono-sub="' + s[2] + '"' + (cur ? ' aria-current="location"' : '') + '>' + esc(s[0]) + extra + '</a></li>';
      }).join('') + '</ul>' : '') + '</li>';
  }).join('') + '</ol><div class="mono-rail-foot"><button type="button" data-mono-open="btnDownload">⤓ Datasets &amp; ' + (pdfStats().n || '') + ' Cropped PDFs</button><button type="button" data-mono-open="btnIstat">✓ Live ISTAT Verification</button></div></div>';
}
function setActiveSub(anchor) {
  var rail = $('monoRail');
  if (!rail || !rail.querySelectorAll) return;
  rail.querySelectorAll('[data-mono-sub]').forEach(function (a) {
    if (a.getAttribute('data-mono-sub') === anchor) a.setAttribute('aria-current', 'location'); else a.removeAttribute('aria-current');
  });
}
var spyFrame = 0;
function spy() {
  spyFrame = 0;
  if (!READING[current.chapter]) return;
  var ch = CHAPTERS.filter(function (c) { return c.id === current.chapter; })[0], active = '';
  ch.subs.forEach(function (s) { var el = $('mono-a-' + s[2]); if (el && el.getBoundingClientRect().top < window.innerHeight * .3) active = s[2]; });
  setActiveSub(active);
}
/* the cross-walk header's "← Atlas" link predates chapter routing, where "#/" is the Overview */
function fixAtlasBackLink() {
  var root = $('crosswalkRoot'), a = root && root.querySelector && root.querySelector('.cw-back');
  if (a && a.getAttribute('href') !== '#/atlas') a.setAttribute('href', '#/atlas');
}
function syncShell() {
  current = routeInfo(location.hash);
  drawerOpen = false;
  var rail = $('monoRail');
  if (rail) rail.innerHTML = railHTML(current);
  document.body.setAttribute('data-chapter', current.chapter);
  if (!READING[current.chapter]) lastChapter = '';
  hideTip();
  applyRail();
}

/* ═════════════ figure tooltip ═════════════ */
function hideTip() { var t = $('monoTip'); if (t) t.hidden = true; }
function showTip(el, x, y) {
  var t = tips[Number(el.getAttribute('data-mono-tip'))], tip = $('monoTip');
  if (!t || !tip) return;
  tip.innerHTML = '<strong>' + esc(t.title) + '</strong>' + t.rows.map(function (r) { return '<div><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '</b></div>'; }).join('') + (t.foot ? '<small>' + esc(t.foot) + '</small>' : '');
  tip.hidden = false;
  var w = tip.offsetWidth, h = tip.offsetHeight, left = x + 14, top = y + 14;
  if (left + w > window.innerWidth - 8) left = x - w - 14;
  if (top + h > window.innerHeight - 8) top = y - h - 14;
  tip.style.left = Math.max(8, left) + 'px'; tip.style.top = Math.max(8, top) + 'px';
}

/* ═════════════ init ═════════════ */
function init() {
  var root = $('monoRoot'), btn = $('btnRail'), backdrop = $('monoBackdrop'), rail = $('monoRail');
  if (!root || !btn || !rail) return;
  btn.addEventListener('click', toggleRail);
  if (backdrop) backdrop.addEventListener('click', function () { closeDrawer(true); });
  document.addEventListener('click', function (ev) {
    if (!ev.target.closest) return;
    if (ev.target.closest('[data-mono-close]')) { closeDrawer(true); return; }
    var open = ev.target.closest('[data-mono-open]');
    if (open) {
      closeDrawer(false);
      var target = $(open.getAttribute('data-mono-open'));
      if (target) target.click();
      return;
    }
    var a = ev.target.closest('#monoRail a, #monoRoot a');
    if (!a) return;
    /* a link to the current hash fires no hashchange, so act on it here */
    var href = a.getAttribute('href');
    if (href && href === location.hash) {
      var r = routeInfo(href);
      closeDrawer(false);
      if (r.anchor) scrollToAnchor(r.anchor, true); else window.scrollTo(0, 0);
    }
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape') return;
    hideTip();
    if (drawerOpen && !document.body.classList.contains('modal-open')) closeDrawer(true);
  });
  root.addEventListener('click', function (ev) {
    var chip = ev.target.closest && ev.target.closest('[data-mono-scope]');
    if (!chip) return;
    cbState.scope = chip.getAttribute('data-mono-scope');
    root.querySelectorAll('[data-mono-scope]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === chip)); });
    $('monoCbBody').innerHTML = codebookBodyHTML();
    $('monoCbCount').textContent = codebookCountText();
  });
  root.addEventListener('input', function (ev) {
    if (ev.target.id !== 'monoCbSearch') return;
    cbState.q = ev.target.value;
    $('monoCbBody').innerHTML = codebookBodyHTML();
    $('monoCbCount').textContent = codebookCountText();
  });
  root.addEventListener('mousemove', function (ev) {
    var el = ev.target.closest && ev.target.closest('[data-mono-tip]');
    if (el) showTip(el, ev.clientX, ev.clientY); else hideTip();
  });
  root.addEventListener('mouseleave', hideTip);
  root.addEventListener('focusin', function (ev) {
    var el = ev.target.closest && ev.target.closest('[data-mono-tip]');
    if (!el) return;
    var b = el.getBoundingClientRect();
    showTip(el, b.left + b.width / 2, b.top + Math.min(b.height / 2, 120));
  });
  root.addEventListener('focusout', hideTip);
  var skip = $('skipLink');
  if (skip) skip.addEventListener('click', function () { if (!root.hidden) root.focus(); });
  var cw = $('crosswalkRoot');
  if (cw && window.MutationObserver) new window.MutationObserver(fixAtlasBackLink).observe(cw, { childList: true });
  window.addEventListener('resize', function () { if (isDocked()) drawerOpen = false; applyRail(); hideTip(); });
  window.addEventListener('scroll', function () {
    hideTip();
    if (!spyFrame && window.requestAnimationFrame) spyFrame = window.requestAnimationFrame(spy);
  }, { passive: true });
  window.addEventListener('hashchange', syncShell);
  syncShell();
}

/* exposed for headless checks; unused by the page itself */
window.MONOGRAPH_DEBUG = {
  routeInfo: routeInfo, overviewHTML: overviewHTML, methodologyHTML: methodologyHTML, pipelineHTML: pipelineHTML, situasRows: situasRows, coverageRows: coverageRows,
  regionalRows: regionalRows, validationRows: validationRows, codebookRows: codebookRows, railHTML: railHTML, latinaCode: latinaCode, missingFascicoli: missingFascicoli
};

if (typeof document !== 'undefined' && document.getElementById) init();
})();
