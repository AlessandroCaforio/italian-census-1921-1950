/* Cross-walk · the census years as four vectors (additive view on #/crosswalk…)
 * Reads window.APP_DATA only; talks to the Atlas through window.ATLAS_BRIDGE.
 *
 * Routes
 *   #/crosswalk                              provincial vectors, Italy
 *   #/crosswalk/macro/<Region>               provincial vectors, one region
 *   #/crosswalk/macro/prov/<SIGLA>           same, with one province's ribbons highlighted
 *   #/crosswalk/micro                        municipal vectors, top changed lineages of Italy
 *   #/crosswalk/micro/region/<Region>
 *   #/crosswalk/micro/prov/<SIGLA>
 *   #/crosswalk/micro/flow/<step>/<from>_<to>
 *   filters follow "?": shifts=0|1, unchanged=1, sign=…, q=…, page=n  (so Back restores the exact view) */
(function () {
'use strict';

var D = window.APP_DATA;
if (!D || !D.nodes) return;
var META = D.meta || {}, NODES = D.nodes, EDGES = D.edges || [], CLUSTERS = D.clusters || [];

var YEARS = [1921, 1927, 1929, 1950];
var STEPS = ['1921_1927', '1927_1929', '1929_1950'];
var COLS = [
  { yr: '1921', label: 'Popolazione', figure: 'pop. over 6' },
  { yr: '1927', label: 'Industria', figure: 'industry + commerce workers' },
  { yr: '1929/31', label: 'Catasto Agrario', figure: 'agricultural workers' },
  { yr: '01/01/1950', label: 'Harmonized Target', figure: '1921 pop. on 1950 bounds' }
];
var PAGE_NODES = 450;
/* the national entry sheet opens on these textbook cases, then continues by structural richness */
var SHOWCASE = ['VERBANIA', 'GENOVA', 'MILANO', 'NAPOLI', 'VENEZIA', "AGLIE'", 'ACQUI', 'LATINA', 'BRIGA ALTA'];
var W = 1124;
var TYPE_LABEL = { '1_to_1': 'Retained 1 → 1', fusion: 'Fusion (many → 1)', scission: 'Split (1 → many)', complex: 'Complex (many ↔ many)', border_treaty: 'Border treaty' };
var TYPE_CLASS = { '1_to_1': 'cw-t-same', fusion: 'cw-t-fusion', scission: 'cw-t-split', complex: 'cw-t-complex', border_treaty: 'cw-t-treaty' };
var SIGN_CHIPS = [['', 'All'], ['merged', '⊕ Merged'], ['split', '⊘ Split'], ['shift', '⇄ Province shift'], ['treaty', '⚑ Treaty']];

/* ═════════════ helpers ═════════════ */
var NF0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
var NF2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
var collator = new Intl.Collator('it', { sensitivity: 'base', numeric: true });
function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
function num(v) {
  if (v === null || v === undefined || v === '' || v === 'NA' || typeof v === 'boolean') return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}
function fmt(v) { var n = num(v); return n === null ? '—' : NF0.format(n); }
function norm(s) {
  return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’‘`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function slug(s) { return norm(s).replace(/ /g, '_') || 'italy'; }
function plural(n, one, many) { return NF0.format(n) + ' ' + (n === 1 ? one : (many || one + 's')); }
function push(m, k, v) { var a = m.get(k); if (a) a.push(v); else m.set(k, [v]); }
function vals(n) { return n.vals || {}; }
function provOf(n) { return n.prov === null || n.prov === undefined ? '' : String(n.prov); }
var SIGLA_ALIAS = { PS: 'PU', FO: 'FC' };
function provKey(s) { return SIGLA_ALIAS[s] || s; }
function nameOf(id) { var n = NODES[id]; return String(n.name || vals(n).name50 || n.code || id); }
function shortSig(s) { return s === 'Venezia Giulia' ? 'V.G.' : s; }
function dmy(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
function pct(w) { return (w * 100).toFixed(1) + '%'; }
function f1(x) { return Math.round(x * 10) / 10; }
function yearTitle(y) { return COLS[YEARS.indexOf(y)].yr; }

/* ═════════════ indexes (built once, on first use) ═════════════ */
var IX = null;
function mostCommon(m) { var best = '', top = 0; m.forEach(function (c, k) { if (c > top) { top = c; best = k; } }); return best; }
function index() {
  if (IX) return IX;
  var outE = new Map(), inE = new Map();
  EDGES.forEach(function (e, i) { if (NODES[e[0]] && NODES[e[1]]) { push(outE, e[0], i); push(inE, e[1], i); } });

  var yearProv = [new Map(), new Map(), new Map(), new Map()]; /* sigla → comuni at that date */
  var yearReg = {}, provRegCount = new Map(), provNameCount = new Map();
  Object.keys(NODES).forEach(function (id) {
    var n = NODES[id], yi = YEARS.indexOf(n.yr), s = provOf(n);
    if (yi < 0) return;
    yearProv[yi].set(s, (yearProv[yi].get(s) || 0) + 1);
    var r = yearReg[n.reg] || (yearReg[n.reg] = [0, 0, 0, 0]); r[yi]++;
    var a = provRegCount.get(s); if (!a) provRegCount.set(s, a = new Map()); a.set(n.reg, (a.get(n.reg) || 0) + 1);
    if (n.prov_name) { var b = provNameCount.get(s); if (!b) provNameCount.set(s, b = new Map()); b.set(n.prov_name, (b.get(n.prov_name) || 0) + 1); }
  });
  var provs = new Map();
  provRegCount.forEach(function (m, s) {
    provs.set(s, { sigla: s, name: (provNameCount.has(s) && mostCommon(provNameCount.get(s))) || s, region: mostCommon(m), in50: false });
  });
  (META.provinces_1950 || []).forEach(function (p) {
    var x = provs.get(String(p.sigla));
    if (x) { x.name = p.name || x.name; x.region = p.region || x.region; x.in50 = true; }
  });
  var regions = (META.regions && META.regions.length ? META.regions.slice() : Object.keys(yearReg).sort(collator.compare));

  var clusters = CLUSTERS.map(function (c) {
    var ids = (c.nodes || []).filter(function (id) { return !!NODES[id]; });
    var flags = new Set(c.flags || []), eidx = [];
    ids.forEach(function (id) { (outE.get(id) || []).forEach(function (i) { eidx.push(i); }); });
    var signs = {
      merged: flags.has('fusion'),
      split: flags.has('scission') || flags.has('maxi_1929'),
      shift: flags.has('prov_shift') || eidx.some(function (i) { return Number(EDGES[i][5]) === 1; }),
      treaty: flags.has('border_treaty')
    };
    var nSigns = (signs.merged ? 1 : 0) + (signs.split ? 1 : 0) + (signs.shift ? 1 : 0) + (signs.treaty ? 1 : 0);
    var provSet = new Set(), regSet = new Set();
    ids.forEach(function (id) { provSet.add(provOf(NODES[id])); regSet.add(NODES[id].reg); });
    var label = String(c.label || (ids.length ? nameOf(ids[0]) : c.cid)), parts = label.split(' + '), show = SHOWCASE.length;
    SHOWCASE.forEach(function (name, k) { if (k < show && parts.indexOf(name) >= 0) show = k; });
    /* labels of large groups are truncated ("… (+5)"), so also match the 1950 names */
    ids.forEach(function (id) { if (NODES[id].yr === 1950) { var k = SHOWCASE.indexOf(String(vals(NODES[id]).name50 || '')); if (k >= 0 && k < show) show = k; } });
    return {
      cid: c.cid, label: label, show: show, ids: ids, eidx: eidx, signs: signs, changed: nSigns > 0,
      score: ids.length + 4 * nSigns + (signs.treaty ? 8 : 0), provs: provSet, regs: regSet, hay: null
    };
  });
  var clusterOfNode = new Map();
  clusters.forEach(function (c) { c.ids.forEach(function (id) { clusterOfNode.set(id, c); }); });
  IX = { outE: outE, inE: inE, yearProv: yearProv, yearReg: yearReg, provs: provs, regions: regions, clusters: clusters, clusterOfNode: clusterOfNode };
  return IX;
}
function provInfo(s) { return index().provs.get(s) || { sigla: s, name: s, region: '' }; }
function walk(start, dir) {
  var ix = index(), seen = new Set([start]), stack = [start];
  while (stack.length) {
    var list = (dir > 0 ? ix.outE : ix.inE).get(stack.pop()) || [];
    for (var i = 0; i < list.length; i++) {
      var next = EDGES[list[i]][dir > 0 ? 1 : 0];
      if (!seen.has(next)) { seen.add(next); stack.push(next); }
    }
  }
  return seen;
}

/* ═════════════ routes ═════════════ */
function decode(s) { try { return decodeURIComponent(s); } catch (e) { return s; } }
function parseRoute(hash) {
  var raw = String(hash || '').replace(/^#\/crosswalk\/?/, ''), cut = raw.indexOf('?');
  var query = cut >= 0 ? raw.slice(cut + 1) : '';
  var parts = (cut >= 0 ? raw.slice(0, cut) : raw).split('/').filter(Boolean).map(decode);
  var r = { mode: 'macro', reg: '', prov: '', flow: null, shifts: null, unchanged: false, sign: '', q: '', page: 1 };
  query.split('&').filter(Boolean).forEach(function (kv) {
    var at = kv.indexOf('='), k = kv.slice(0, at), v = decode(kv.slice(at + 1));
    if (k === 'shifts') r.shifts = v === '1';
    else if (k === 'unchanged') r.unchanged = v === '1';
    else if (k === 'sign' && SIGN_CHIPS.some(function (c) { return c[0] === v; })) r.sign = v;
    else if (k === 'q') r.q = v;
    else if (k === 'page') r.page = Math.max(1, parseInt(v, 10) || 1);
  });
  if (parts[0] === 'micro' || parts[0] === 'macro') r.mode = parts.shift();
  if (parts[0] === 'prov' && parts[1]) r.prov = parts[1];
  else if (parts[0] === 'region' && parts[1]) r.reg = parts[1];
  else if (parts[0] === 'flow' && parts[1] && parts[2]) {
    var m = /^([^_]+)_(.+)$/.exec(parts[2]);
    if (m && STEPS.indexOf(parts[1]) >= 0) { r.mode = 'micro'; r.flow = { step: parts[1], from: m[1], to: m[2] }; }
  } else if (parts[0]) r.reg = parts[0];
  var ix = index();
  if (r.reg && ix.regions.indexOf(r.reg) < 0) r.reg = '';
  if (r.prov) {
    if (ix.provs.has(r.prov)) r.reg = provInfo(r.prov).region;
    else r.prov = '';
  }
  return r;
}
function hrefOf(r) {
  var path = '#/crosswalk', q = [];
  if (r.mode === 'micro') {
    path += '/micro';
    if (r.flow) path += '/flow/' + r.flow.step + '/' + encodeURIComponent(r.flow.from) + '_' + encodeURIComponent(r.flow.to);
    else if (r.prov) path += '/prov/' + encodeURIComponent(r.prov);
    else if (r.reg) path += '/region/' + encodeURIComponent(r.reg);
    if (r.unchanged && !r.flow) q.push('unchanged=1');
    if (r.sign) q.push('sign=' + r.sign);
    if (r.q) q.push('q=' + encodeURIComponent(r.q));
    if (r.page > 1) q.push('page=' + r.page);
  } else {
    if (r.prov) path += '/macro/prov/' + encodeURIComponent(r.prov);
    else if (r.reg) path += '/macro/' + encodeURIComponent(r.reg);
    if (r.shifts !== null && r.shifts !== undefined && r.shifts !== defaultShifts(r)) q.push('shifts=' + (r.shifts ? 1 : 0));
  }
  return path + (q.length ? '?' + q.join('&') : '');
}
function route(over) {
  var r = { mode: 'macro', reg: '', prov: '', flow: null, shifts: null, unchanged: false, sign: '', q: '', page: 1 };
  Object.keys(over || {}).forEach(function (k) { r[k] = over[k]; });
  return r;
}
function defaultShifts(r) { return !r.reg && !r.prov; }
function shiftsOn(r) { return r.shifts === null || r.shifts === undefined ? defaultShifts(r) : r.shifts; }
function viewKey(r) { return [r.mode, r.reg, r.prov, r.flow ? r.flow.step + r.flow.from + r.flow.to : '', r.page].join('|'); }

/* ═════════════ shared SVG pieces ═════════════ */
function text(x, y, str, cls, anchor, extra) {
  return '<text x="' + f1(x) + '" y="' + f1(y) + '" class="' + cls + '"' + (anchor ? ' text-anchor="' + anchor + '"' : '') + (extra || '') + '>' + esc(str) + '</text>';
}
var HEAD_H = 54;
function headerSVG(centres, counts, withFigure) {
  var s = '';
  COLS.forEach(function (c, i) {
    var x = centres[i];
    s += text(x, 18, c.yr + ' · ' + c.label, 'cw-hd', 'middle') +
      text(x, 34, (counts ? NF0.format(counts[i]) + ' comuni' : '') + (withFigure ? (counts ? ' · ' : '') + 'figure: ' + c.figure : ''), 'cw-hs', 'middle') +
      '<line class="cw-hrule" x1="' + f1(x - 100) + '" y1="44" x2="' + f1(x + 100) + '" y2="44"/>';
    if (i < 3) s += text((x + centres[i + 1]) / 2, 19, '──▶', 'cw-hs', 'middle');
  });
  return s;
}

/* ═════════════ Mode A · provincial vectors ═════════════ */
var ML = 132, MR = 132, BW = 16, BAR_MIN = 16, BAR_PAD = 7;
function macroX(i) { return ML + i * ((W - ML - MR - BW) / 3); }
function macroCentres() { return [0, 1, 2, 3].map(function (i) { return macroX(i) + BW / 2; }); }

function macroModel(r) {
  var links = new Map(), shifts = shiftsOn(r);
  EDGES.forEach(function (e, idx) {
    var a = NODES[e[0]], b = NODES[e[1]], si = STEPS.indexOf(e[2]);
    if (!a || !b || si < 0) return;
    var from = provOf(a), to = provOf(b);
    if (r.reg && a.reg !== r.reg && b.reg !== r.reg && !(r.prov && (from === r.prov || to === r.prov))) return;
    if (shifts && provKey(from) === provKey(to)) return;
    var k = si + '|' + from + '|' + to, l = links.get(k);
    if (!l) links.set(k, l = { si: si, from: from, to: to, n: 0, edges: [] });
    l.n++; l.edges.push(idx);
  });
  return Array.from(links.values());
}
function macroLayout(list, r) {
  var cols = [new Map(), new Map(), new Map(), new Map()], ix = index();
  function bar(i, sig) {
    var b = cols[i].get(sig);
    if (!b) cols[i].set(sig, b = { col: i, sig: sig, inV: 0, outV: 0, inL: [], outL: [] });
    return b;
  }
  list.forEach(function (l, i) {
    l.i = i; l.a = bar(l.si, l.from); l.b = bar(l.si + 1, l.to);
    l.a.outV += l.n; l.a.outL.push(l); l.b.inV += l.n; l.b.inL.push(l);
  });
  /* a suppressed or ceded province (†) keeps its bar even with no ribbon: PL and ZA have no 1950 successor province */
  if (list.length) [0, 1, 2].forEach(function (i) {
    ix.yearProv[i].forEach(function (n, sig) { if (!ix.yearProv[i + 1].has(sig) && (!r.reg || provInfo(sig).region === r.reg)) bar(i, sig); });
  });
  var arr = cols.map(function (m) { return Array.from(m.values()).sort(function (a, b) { return collator.compare(a.sig, b.sig); }); });
  arr.forEach(function (c) {
    c.forEach(function (b) {
      b.v = Math.max(b.inV, b.outV, 1);
      b.isNew = b.col > 0 && !ix.yearProv[b.col - 1].has(b.sig);
      b.gone = b.col < 3 && !ix.yearProv[b.col + 1].has(b.sig);
      b.count = ix.yearProv[b.col].get(b.sig) || 0;
    });
  });
  var maxN = Math.max.apply(null, arr.map(function (c) { return c.length; }).concat([1]));
  var maxV = Math.max.apply(null, arr.map(function (c) { return c.reduce(function (s, b) { return s + b.v; }, 0); }).concat([1]));
  var target = Math.max(440, Math.min(1500, maxN * 28));
  var unit = Math.max(0.03, Math.min(12, (target - maxN * BAR_PAD) / maxV));
  arr.forEach(function (c) { c.forEach(function (b) { b.h = Math.max(BAR_MIN, b.v * unit); }); });
  function colH(c) { return c.reduce(function (s, b) { return s + b.h + BAR_PAD; }, -BAR_PAD); }
  var H = Math.max.apply(null, arr.map(colH).concat([120]));
  function place(c) { var y = 8 + (H - colH(c)) / 2; c.forEach(function (b) { b.y = y; y += b.h + BAR_PAD; }); }
  arr.forEach(place);
  /* 8-pass forward / backward barycentric relaxation */
  for (var pass = 0; pass < 8; pass++) {
    var fwd = pass % 2 === 0;
    for (var s = 1; s < 4; s++) {
      var i = fwd ? s : 3 - s;
      arr[i].forEach(function (b) {
        var ls = fwd ? b.inL : b.outL, t = 0, w = 0;
        ls.forEach(function (l) { var o = fwd ? l.a : l.b; t += (o.y + o.h / 2) * l.n; w += l.n; });
        b.key = w ? t / w : b.y + b.h / 2;
      });
      arr[i].sort(function (a, b) { return a.key - b.key || collator.compare(a.sig, b.sig); });
      place(arr[i]);
    }
  }
  arr.forEach(function (c) {
    c.forEach(function (b) {
      var scale = b.h / b.v;
      [['outL', 'b', 'y0', 'w0', b.outV], ['inL', 'a', 'y1', 'w1', b.inV]].forEach(function (spec) {
        var y = b.y + (b.h - spec[4] * scale) / 2;
        b[spec[0]].slice().sort(function (p, q) { return p[spec[1]].y - q[spec[1]].y; }).forEach(function (l) {
          l[spec[3]] = l.n * scale; l[spec[2]] = y; y += l.n * scale;
        });
      });
    });
  });
  return { cols: arr, links: list, h: Math.ceil(H + 20) };
}
function macroSVG(m, r, forExport) {
  var s = '';
  m.links.slice().sort(function (a, b) { return (a.from !== a.to) - (b.from !== b.to) || b.n - a.n; }).forEach(function (l) {
    var x0 = macroX(l.si) + BW, x1 = macroX(l.si + 1), mx = (x0 + x1) / 2;
    var a0 = l.y0, a1 = a0 + Math.max(1.2, l.w0), b0 = l.y1, b1 = b0 + Math.max(1.2, l.w1);
    var shift = provKey(l.from) !== provKey(l.to);
    var pinned = r.prov && (l.from === r.prov || l.to === r.prov);
    var attrs = forExport ? '' : ' data-cw-link="' + l.i + '" tabindex="0" role="link" aria-label="' + esc(l.from + ' to ' + l.to + ', ' + plural(l.n, 'municipal link') + ', ' + YEARS[l.si] + ' to ' + YEARS[l.si + 1]) + '"';
    s += '<path class="cw-ribbon ' + (shift ? 'cw-rb-shift' : 'cw-rb-same') + (r.prov ? (pinned ? ' cw-pin' : ' cw-unpin') : '') + '"' + attrs +
      ' d="M' + f1(x0) + ',' + f1(a0) + 'C' + f1(mx) + ',' + f1(a0) + ' ' + f1(mx) + ',' + f1(b0) + ' ' + f1(x1) + ',' + f1(b0) +
      'L' + f1(x1) + ',' + f1(b1) + 'C' + f1(mx) + ',' + f1(b1) + ' ' + f1(mx) + ',' + f1(a1) + ' ' + f1(x0) + ',' + f1(a1) + 'Z">' +
      (forExport ? '<title>' + esc(l.from + ' → ' + l.to + ' · ' + plural(l.n, 'municipal link')) + '</title>' : '') + '</path>';
  });
  m.cols.forEach(function (c, i) {
    c.forEach(function (b) {
      var x = macroX(i), left = i < 2, tx = left ? x - 6 : x + BW + 6, ty = b.y + b.h / 2 + 3.5;
      var attrs = forExport ? '' : ' data-cw-bar="' + i + '|' + esc(b.sig) + '" tabindex="0" role="link" aria-label="' + esc(provInfo(b.sig).name + ', ' + YEARS[i] + ', ' + plural(b.count, 'municipality', 'municipalities') + '. Open its municipal vectors') + '"';
      var label = '<tspan class="cw-sig">' + esc(shortSig(b.sig)) + '</tspan><tspan class="cw-bar-n"> · ' + NF0.format(b.count) + '</tspan>';
      if (b.isNew) label = '<tspan class="cw-star">★ </tspan>' + label;
      if (b.gone) label += '<tspan class="cw-dagger"> †</tspan>';
      s += '<g class="cw-bar' + (b.isNew ? ' cw-new' : '') + (b.gone ? ' cw-gone' : '') + (r.prov === b.sig ? ' cw-selected' : '') + '"' + attrs + '>' +
        '<rect x="' + f1(x) + '" y="' + f1(b.y) + '" width="' + BW + '" height="' + f1(b.h) + '" rx="2"/>' +
        '<text class="cw-bar-label" x="' + f1(tx) + '" y="' + f1(ty) + '" text-anchor="' + (left ? 'end' : 'start') + '">' + label + '</text></g>';
    });
  });
  return s;
}

/* ═════════════ Mode B · municipal vectors ═════════════ */
var MW = 224, MH = 30, MVG = 6, MGAP = (W - 4 - 4 * MW) / 3, BLOCK_GAP = 14;
function microX(i) { return 2 + i * (MW + MGAP); }
function microCentres() { return [0, 1, 2, 3].map(function (i) { return microX(i) + MW / 2; }); }

function clusterHay(c) {
  if (c.hay === null) c.hay = c.ids.map(function (id) { var n = NODES[id]; return norm(nameOf(id) + ' ' + (vals(n).name50 || '')); }).join(' | ');
  return c.hay;
}
/* → { items: [{c, ids, eidx}], flowEdges, hiddenUnchanged } */
function microSelection(r) {
  var ix = index(), q = norm(r.q), hiddenUnchanged = 0, flowEdges = new Set(), keep = null, pool;
  if (r.flow) {
    keep = new Set();
    var clusterSet = new Set();
    EDGES.forEach(function (e, i) {
      if (e[2] !== r.flow.step || !NODES[e[0]] || !NODES[e[1]] || provOf(NODES[e[0]]) !== r.flow.from || provOf(NODES[e[1]]) !== r.flow.to) return;
      flowEdges.add(i);
      walk(e[0], -1).forEach(function (x) { keep.add(x); });
      walk(e[1], 1).forEach(function (x) { keep.add(x); });
      clusterSet.add(ix.clusterOfNode.get(e[0]));
    });
    pool = Array.from(clusterSet).filter(Boolean);
  } else {
    pool = ix.clusters.filter(function (c) { return r.prov ? c.provs.has(r.prov) : r.reg ? c.regs.has(r.reg) : true; });
  }
  var scoped = pool.length;
  if (q) pool = pool.filter(function (c) { return clusterHay(c).indexOf(q) >= 0; });
  if (r.sign) pool = pool.filter(function (c) { return c.signs[r.sign]; });
  if (!r.flow && !r.unchanged) {
    pool = pool.filter(function (c) { if (c.changed) return true; hiddenUnchanged++; return false; });
  }
  var byLabel = function (a, b) { return collator.compare(a.label, b.label) || a.cid - b.cid; };
  pool = pool.slice().sort(!r.flow && !r.prov && !r.reg ? function (a, b) { return a.show - b.show || b.score - a.score || byLabel(a, b); } : byLabel);
  var items = pool.map(function (c) {
    if (!keep) return { c: c, ids: c.ids, eidx: c.eidx };
    return { c: c, ids: c.ids.filter(function (id) { return keep.has(id); }), eidx: c.eidx.filter(function (i) { return keep.has(EDGES[i][0]) && keep.has(EDGES[i][1]); }) };
  });
  return { items: items, flowEdges: flowEdges, hiddenUnchanged: hiddenUnchanged, scoped: scoped };
}
/* A province's changed lineages and a ribbon's movers are always one sheet. Italy, regions and
 * "include unchanged" views are cut into pages of about PAGE_NODES, never splitting a lineage. */
function paginate(items, r) {
  if (r.flow || (r.prov && !r.unchanged)) return [items];
  var pages = [[]], n = 0;
  items.forEach(function (it) {
    if (n && n + it.ids.length > PAGE_NODES) { pages.push([]); n = 0; }
    pages[pages.length - 1].push(it); n += it.ids.length;
  });
  return pages;
}
/* least-squares positions that keep order and never overlap */
function spread(want) {
  var blocks = [], pitch = MH + MVG;
  want.forEach(function (w, i) {
    var b = { sum: w - i * pitch, n: 1 };
    while (blocks.length && blocks[blocks.length - 1].sum / blocks[blocks.length - 1].n > b.sum / b.n) {
      var p = blocks.pop(); b = { sum: p.sum + b.sum, n: p.n + b.n };
    }
    blocks.push(b);
  });
  var out = [], k = 0;
  blocks.forEach(function (b) { for (var j = 0; j < b.n; j++, k++) out.push(b.sum / b.n + k * pitch); });
  return out;
}
function layoutBlock(it) {
  var cols = [[], [], [], []], pitch = MH + MVG, nb = new Map();
  it.ids.forEach(function (id) { var i = YEARS.indexOf(NODES[id].yr); if (i >= 0) cols[i].push(id); });
  cols.forEach(function (c) { c.sort(function (a, b) { return collator.compare(nameOf(a), nameOf(b)) || collator.compare(a, b); }); });
  it.eidx.forEach(function (i) { var e = EDGES[i]; push(nb, e[0], e[1]); push(nb, e[1], e[0]); });
  var rank = new Map();
  function rerank(c) { c.forEach(function (id, j) { rank.set(id, (j + .5) / c.length); }); }
  cols.forEach(rerank);
  if (cols.some(function (c) { return c.length > 1; })) {
    [1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0].forEach(function (ci) {
      var key = new Map();
      cols[ci].forEach(function (id) {
        var around = (nb.get(id) || []).filter(function (x) { return rank.has(x); });
        key.set(id, around.length ? around.reduce(function (s, x) { return s + rank.get(x); }, 0) / around.length : rank.get(id));
      });
      cols[ci].sort(function (a, b) { return key.get(a) - key.get(b) || collator.compare(nameOf(a), nameOf(b)); });
      rerank(cols[ci]);
    });
  }
  var rows = Math.max.apply(null, cols.map(function (c) { return c.length; }).concat([1]));
  var pos = new Map();
  cols.forEach(function (c) { var off = (rows - c.length) * pitch / 2; c.forEach(function (id, j) { pos.set(id, off + j * pitch); }); });
  [1, 2, 3, 2, 1, 0, 1, 2, 3].forEach(function (ci) {
    var want = cols[ci].map(function (id) {
      var around = (nb.get(id) || []).filter(function (x) { return pos.has(x); });
      return around.length ? around.reduce(function (s, x) { return s + pos.get(x); }, 0) / around.length : pos.get(id);
    });
    spread(want).forEach(function (y, j) { pos.set(cols[ci][j], y); });
  });
  var min = Infinity, max = -Infinity;
  pos.forEach(function (y) { min = Math.min(min, y); max = Math.max(max, y + MH); });
  if (!pos.size) { min = 0; max = MH; }
  var out = new Map();
  pos.forEach(function (y, id) { out.set(id, { x: microX(YEARS.indexOf(NODES[id].yr)), y: y - min }); });
  return { pos: out, h: max - min };
}
function layoutMicro(items) {
  var pos = new Map(), eidx = [], dividers = [], y = 8;
  items.forEach(function (it, k) {
    var b = layoutBlock(it);
    if (k) { dividers.push(y + BLOCK_GAP / 2); y += BLOCK_GAP; }
    b.pos.forEach(function (p, id) { pos.set(id, { x: p.x, y: p.y + y }); });
    it.eidx.forEach(function (i) { eidx.push(i); });
    y += b.h;
  });
  return { pos: pos, eidx: eidx, dividers: dividers, h: Math.ceil(y + 14) };
}
function figureOf(n) {
  var v = vals(n);
  if (n.yr === 1921) return fmt(v.pop_tot);
  if (n.yr === 1927) {
    if (num(v.tot_w) !== null) return fmt(v.tot_w);
    var a = num(v.ind_w), b = num(v.comm_w);
    return a === null || b === null ? '—' : fmt(a + b);
  }
  if (n.yr === 1929) return fmt(v.agr_w);
  var p = n.panel || v;
  return fmt(num(p.pop21) !== null ? p.pop21 : p.pop21_w);
}
/* does this record sit in a province none of its 1950 successors belongs to? */
function provDiffers(id) {
  var n = NODES[id];
  if (n.yr === 1950) return false;
  var ends = Array.from(walk(id, 1)).filter(function (x) { return NODES[x].yr === 1950; });
  return ends.length > 0 && !ends.some(function (x) { return provKey(provOf(NODES[x])) === provKey(provOf(n)); });
}
var NARROW = /[ iIl.,'’\-()]/, WIDE = /[mwMW]/;
function fitName(s, max) {
  var w = 0, i, cut = 0;
  for (i = 0; i < s.length; i++) {
    var c = s.charAt(i);
    w += NARROW.test(c) ? 4 : WIDE.test(c) ? 10.8 : c !== c.toLowerCase() ? 8.9 : 6.7;
    if (w <= max - 14) cut = i + 1;
    if (w > max) return s.slice(0, cut).replace(/\s+$/, '') + '…';
  }
  return s;
}
function hasScan(n) { var p = vals(n).crop_pdf; return n.yr !== 1950 && !!p && p !== 'NA'; }
function microSVG(L, flowEdges, q, forExport) {
  var s = '', needle = norm(q);
  L.dividers.forEach(function (y) { s += '<line class="cw-divider" x1="2" x2="' + (W - 2) + '" y1="' + f1(y) + '" y2="' + f1(y) + '"/>'; });
  var srcPorts = new Map(), dstPorts = new Map(), y0 = {}, y1 = {};
  var edges = L.eidx.filter(function (i) { return L.pos.has(EDGES[i][0]) && L.pos.has(EDGES[i][1]); });
  edges.forEach(function (i) { push(srcPorts, EDGES[i][0], i); push(dstPorts, EDGES[i][1], i); });
  function ports(map, other, store) {
    map.forEach(function (list, id) {
      list.sort(function (a, b) { return L.pos.get(EDGES[a][other]).y - L.pos.get(EDGES[b][other]).y; });
      var step = Math.min(7, 20 / Math.max(1, list.length - 1));
      list.forEach(function (i, j) { store[i] = L.pos.get(id).y + MH / 2 + (j - (list.length - 1) / 2) * step; });
    });
  }
  ports(srcPorts, 1, y0); ports(dstPorts, 0, y1);
  var pills = [], hits = '';
  edges.forEach(function (i) {
    var e = EDGES[i], a = L.pos.get(e[0]), b = L.pos.get(e[1]);
    var x0 = a.x + MW, x1 = b.x, ya = y0[i], yb = y1[i], mx = (x0 + x1) / 2;
    var d = 'M' + f1(x0) + ' ' + f1(ya) + 'C' + f1(mx) + ' ' + f1(ya) + ' ' + f1(mx) + ' ' + f1(yb) + ' ' + f1(x1) + ' ' + f1(yb);
    var cls = (TYPE_CLASS[e[3]] || 'cw-t-same') + (Number(e[5]) === 1 ? ' cw-t-shift' : '') + (flowEdges.has(i) ? ' cw-flowed' : '');
    s += '<path class="cw-link ' + cls + '"' + (forExport ? '' : ' data-cw-e="' + i + '"') + ' d="' + d + '"/>';
    if (!forExport) hits += '<path class="cw-hit" data-cw-e="' + i + '" d="' + d + '"/>';
    var w = num(e[4]);
    if ((e[3] === 'scission' || e[3] === 'complex') && w !== null && w < .9999) {
      var t = .7, u = 1 - t;
      pills.push({
        i: i, cls: cls, label: pct(w),
        x: u * u * u * x0 + 3 * u * u * t * mx + 3 * u * t * t * mx + t * t * t * x1,
        y: u * u * u * ya + 3 * u * u * t * ya + 3 * u * t * t * yb + t * t * t * yb
      });
    }
  });
  s += hits;
  var lanes = {};
  pills.sort(function (a, b) { return a.y - b.y; }).forEach(function (p) {
    var lane = Math.round(p.x / 40);
    if (lanes[lane] !== undefined && p.y - lanes[lane] < 13) p.y = lanes[lane] + 13;
    lanes[lane] = p.y;
    var pw = p.label.length * 5.4 + 8;
    s += '<g class="cw-pill ' + p.cls + '"' + (forExport ? '' : ' data-cw-e="' + p.i + '"') + '><rect x="' + f1(p.x - pw / 2) + '" y="' + f1(p.y - 6.5) + '" width="' + f1(pw) + '" height="13" rx="6.5"/>' +
      text(p.x, p.y + 3.2, p.label, 'cw-pill-t', 'middle') + '</g>';
  });
  L.pos.forEach(function (p, id) {
    var n = NODES[id], sig = shortSig(provOf(n)), bw = Math.max(19, sig.length * 6.6 + 6);
    var bx = p.x + MW - 54 - bw, differs = provDiffers(id);
    var found = needle && norm(nameOf(id) + ' ' + (vals(n).name50 || '')).indexOf(needle) >= 0;
    var attrs = forExport ? '' : ' data-cw-n="' + esc(id) + '"';
    s += '<g class="cw-node' + (n.yr === 1950 ? ' cw-node-50' : '') + (found ? ' cw-found' : '') + '"' + attrs + '>' +
      (forExport ? '' : '<g class="cw-open" data-cw-open="' + esc(id) + '" tabindex="0" role="link" aria-label="' + esc('Open ' + nameOf(id) + ', ' + yearTitle(n.yr) + ', province ' + provOf(n)) + '">') +
      '<rect class="cw-card" x="' + f1(p.x) + '" y="' + f1(p.y) + '" width="' + MW + '" height="' + MH + '" rx="5"/>' +
      text(p.x + 9, p.y + 19.5, fitName(nameOf(id), bx - p.x - 14), 'cw-name') +
      '<rect class="cw-badge' + (differs ? ' cw-badge-diff' : '') + '" x="' + f1(bx) + '" y="' + f1(p.y + 8) + '" width="' + f1(bw) + '" height="14" rx="3"/>' +
      text(bx + bw / 2, p.y + 18.2, sig, 'cw-badge-t' + (differs ? ' cw-badge-diff' : ''), 'middle') +
      text(p.x + MW - 8, p.y + 19, figureOf(n), 'cw-fig', 'end') +
      (forExport ? '' : '</g>');
    if (!forExport && hasScan(n)) {
      s += '<g class="cw-scan" data-cw-scan="' + esc(id) + '" tabindex="0" role="button" aria-label="' + esc('Preview cropped scan: ' + nameOf(id) + ', ' + n.yr) + '">' +
        '<rect x="' + f1(p.x + MW - 44) + '" y="' + f1(p.y + 6) + '" width="39" height="18" rx="4"/>' + text(p.x + MW - 24.5, p.y + 18.5, 'Scan', 'cw-scan-t', 'middle') + '</g>';
    }
    s += '</g>';
  });
  return s;
}

/* ═════════════ model of the current view ═════════════ */
var M = null;
function compute(r) {
  var ix = index(), m = { r: r };
  if (r.mode === 'macro') {
    m.layout = macroLayout(macroModel(r), r);
    m.counts = r.reg ? (ix.yearReg[r.reg] || [0, 0, 0, 0]) : YEARS.map(function (y) { return num((META.counts || {})[y]) || 0; });
  } else {
    m.sel = microSelection(r);
    m.pages = paginate(m.sel.items, r);
    r.page = Math.min(Math.max(1, r.page), m.pages.length);
    m.layout = layoutMicro(m.pages[r.page - 1]);
    m.nodeCount = m.sel.items.reduce(function (s, it) { return s + it.ids.length; }, 0);
  }
  return m;
}
function provTitle(s) { return provInfo(s).name + (s === 'Venezia Giulia' ? '' : ' (' + s + ')'); }
function scopeName(r) {
  if (r.flow) return r.flow.from + ' → ' + r.flow.to + ' · ' + yearTitle(+r.flow.step.slice(0, 4)) + ' → ' + yearTitle(+r.flow.step.slice(5));
  if (r.prov) return 'Province of ' + provTitle(r.prov);
  return r.reg || 'Italy';
}
function subtitle(m) {
  var r = m.r;
  if (r.mode === 'macro') {
    var line = (r.reg || 'Italy') + ' · ' + m.counts.map(function (c) { return NF0.format(c); }).join(' → ') + ' municipalities across four census vectors';
    return r.prov ? line + ' · ' + provTitle(r.prov) + ' highlighted' : line;
  }
  var n = m.sel.items.length, kind = !r.flow && !r.unchanged ? 'changed municipal ' : 'municipal ';
  var s = scopeName(r) + ' · ' + NF0.format(n) + ' ' + kind + (n === 1 ? 'lineage' : 'lineages');
  if (r.flow) s += ' · ' + plural(m.sel.flowEdges.size, 'municipal link') + ' on this ribbon';
  return s + (m.pages.length > 1 ? ' · page ' + r.page + ' of ' + m.pages.length : n ? ' in one shot' : '');
}
/* every municipal link behind what is on screen (all pages of the current filters) */
function visibleEdges(m) {
  var out = [];
  if (m.r.mode === 'macro') m.layout.links.forEach(function (l) { l.edges.forEach(function (i) { out.push(i); }); });
  else m.sel.items.forEach(function (it) { it.eidx.forEach(function (i) { out.push(i); }); });
  return out.sort(function (a, b) { return a - b; });
}
var CSV_HEADER = ['year_from', 'code_from', 'name_from', 'prov_from', 'year_to', 'code_to', 'name_to', 'prov_to', 'relation_type', 'share_weight', 'event_date'];
function csvRows(m) {
  return visibleEdges(m).map(function (i) {
    var e = EDGES[i], a = NODES[e[0]], b = NODES[e[1]];
    return [a.yr, a.code, nameOf(e[0]), provOf(a), b.yr, b.code, nameOf(e[1]), provOf(b), e[3], e[4], e[6] === 'NA' ? '' : e[6]];
  });
}
function fileStem(m) {
  var r = m.r;
  return 'crosswalk_' + r.mode + '_' + (r.flow ? r.flow.step + '_' + slug(r.flow.from) + '_' + slug(r.flow.to) : r.prov ? r.prov : slug(r.reg || 'italy'));
}
function linksExport() { return { filename: fileStem(M) + '_links.csv', header: CSV_HEADER, rows: csvRows(M) }; }

/* ═════════════ standalone SVG export (light palette, self-contained styles) ═════════════ */
var SANS = '-apple-system, "Segoe UI", Helvetica, Arial, sans-serif';
var SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif';
var EXPORT_CSS = [
  'text{font-family:' + SANS + ';fill:#1c1b18}',
  '.cw-x-title{font-family:' + SERIF + ';font-size:26px;font-weight:600}',
  '.cw-x-sub{font-size:12.5px;fill:#4a473f}.cw-x-note{font-size:10.5px;fill:#6f6b61}',
  '.cw-hd{font-family:' + SERIF + ';font-size:14px;font-weight:600}.cw-hs{font-size:10.5px;fill:#6f6b61}',
  '.cw-hrule{stroke:#cfc9bc}',
  '.cw-ribbon.cw-rb-same{fill:#6b7280;fill-opacity:.22}.cw-ribbon.cw-rb-shift{fill:#6b3fa0;fill-opacity:.48}.cw-ribbon.cw-unpin{fill-opacity:.07}',
  '.cw-bar rect{fill:#4a473f}.cw-bar.cw-new rect{fill:#2f6b3a}.cw-bar.cw-gone rect{fill:#a61b34}.cw-bar.cw-selected rect{fill:#6b3fa0}',
  '.cw-bar-label{font-size:10.5px;paint-order:stroke;stroke:#ffffff;stroke-width:3px;stroke-linejoin:round}',
  '.cw-sig{font-weight:600}.cw-bar-n{fill:#6f6b61}.cw-star{fill:#2f6b3a}.cw-dagger{fill:#a61b34;font-weight:700}',
  '.cw-divider{stroke:#e5e1d8}',
  '.cw-link{fill:none;stroke-width:1.5}',
  '.cw-link.cw-t-same{stroke:#6b7280;stroke-opacity:.6}.cw-link.cw-t-fusion{stroke:#1e4d8c}.cw-link.cw-t-split{stroke:#b05a08}',
  '.cw-link.cw-t-complex{stroke:#0f6b6b}.cw-link.cw-t-treaty{stroke:#a61b34}',
  '.cw-link.cw-t-shift{stroke:#6b3fa0;stroke-opacity:1;stroke-dasharray:6 3}.cw-link.cw-flowed{stroke-width:2.6}',
  '.cw-pill rect{fill:#ffffff;stroke:#b05a08;stroke-opacity:.7}.cw-pill.cw-t-complex rect{stroke:#0f6b6b}.cw-pill.cw-t-shift rect{stroke:#6b3fa0}',
  '.cw-pill-t{font-size:9px}',
  '.cw-card{fill:#ffffff;stroke:#cfc9bc;stroke-width:1}.cw-node-50 .cw-card{fill:#f5f3ee}.cw-found .cw-card{stroke:#1c1b18;stroke-width:2}',
  '.cw-name{font-family:' + SERIF + ';font-size:12.5px;font-weight:600}.cw-fig{font-size:11px;fill:#4a473f}',
  '.cw-badge{fill:none;stroke:#cfc9bc}.cw-badge.cw-badge-diff{stroke:#6b3fa0}.cw-badge-t{font-size:9.5px;fill:#6f6b61}.cw-badge-t.cw-badge-diff{fill:#6b3fa0;font-weight:700}'
].join('\n');
function legendItems(mode) {
  if (mode === 'macro') return [
    { band: '#6b7280', o: .3, t: 'Same province' }, { band: '#6b3fa0', o: .55, t: 'Moves to another province' },
    { mark: '★', c: '#2f6b3a', cls: 'cw-star', t: 'Sigla first appears' }, { mark: '†', c: '#a61b34', cls: 'cw-dagger', t: 'Sigla absent at the next date' }
  ];
  return [
    { line: 'cw-t-same', t: '1 → 1' }, { line: 'cw-t-fusion', t: '⊕ Fusion' }, { line: 'cw-t-split', t: '⊘ Split (% = share)' },
    { line: 'cw-t-complex', t: 'Complex' }, { line: 'cw-t-treaty', t: '⚑ Border treaty' }, { line: 'cw-t-shift', t: '⇄ Province change (dashed)' }
  ];
}
function exportSVG(m) {
  var macro = m.r.mode === 'macro', PAD = 28, top = 84, bodyTop = top + HEAD_H, h = bodyTop + m.layout.h + 76;
  var legend = '', x = 0, ly = bodyTop + m.layout.h + 24;
  legendItems(m.r.mode).forEach(function (it) {
    if (it.band) legend += '<rect x="' + x + '" y="' + (ly - 9) + '" width="22" height="10" fill="' + it.band + '" fill-opacity="' + it.o + '"/>';
    else if (it.line) legend += '<path class="cw-link ' + it.line + '" d="M' + x + ' ' + (ly - 4) + 'h22"/>';
    else legend += '<text x="' + (x + 8) + '" y="' + ly + '" style="fill:' + it.c + ';font-size:13px">' + it.mark + '</text>';
    legend += '<text class="cw-x-sub" x="' + (x + 28) + '" y="' + ly + '">' + esc(it.t) + '</text>';
    x += 28 + it.t.length * 6.4 + 26;
  });
  var note = macro ? (shiftsOn(m.r) ? 'Only municipal links that change province. ' : 'All municipal links. ') + 'Bar labels: sigla · comuni in the whole province at that date. Ribbon width ∝ municipal links.'
    : 'Node figures: ' + COLS.map(function (c) { return c.yr + ' ' + c.figure; }).join('; ') + '. Plum badge: province differs from 1950.';
  var filters = [];
  if (!macro && m.r.sign) filters.push('sign filter: ' + m.r.sign);
  if (!macro && m.r.q) filters.push('search: “' + m.r.q + '”');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="' + (W + 2 * PAD) + '" height="' + h + '" viewBox="0 0 ' + (W + 2 * PAD) + ' ' + h + '">' +
    '<style>' + EXPORT_CSS + '</style><rect width="100%" height="100%" fill="#ffffff"/><g transform="translate(' + PAD + ' 0)">' +
    text(0, 40, 'Cross-walk · Italian municipalities 1921–1950', 'cw-x-title') +
    text(0, 63, subtitle(m) + (filters.length ? ' · ' + filters.join(' · ') : ''), 'cw-x-sub') +
    '<g transform="translate(0 ' + top + ')">' + headerSVG(macro ? macroCentres() : microCentres(), macro ? m.counts : null, !macro) + '</g>' +
    '<g transform="translate(0 ' + bodyTop + ')">' + (macro ? macroSVG(m.layout, m.r, true) : microSVG(m.layout, m.sel.flowEdges, m.r.q, true)) + '</g>' +
    legend + text(0, ly + 22, note, 'cw-x-note') + text(0, ly + 36, 'Boundary events follow ISTAT SITUAS; census values are OCR extractions.', 'cw-x-note') + '</g></svg>';
}
function saveSVG() {
  var url = URL.createObjectURL(new Blob([exportSVG(M)], { type: 'image/svg+xml;charset=utf-8' })), a = document.createElement('a');
  a.href = url; a.download = fileStem(M) + (M.r.mode === 'micro' && M.pages.length > 1 ? '_page' + M.r.page : '') + '_vectors.svg';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}

/* ═════════════ page ═════════════ */
var zoom = 1, ZOOMS = [0.6, 0.75, 0.9, 1, 1.25, 1.5, 2];
function option(v, label, cur) { return '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(label) + '</option>'; }
function controlsHTML(r) {
  var ix = index(), micro = r.mode === 'micro';
  var provReg = r.reg;
  var list = Array.from(ix.provs.values()).filter(function (p) { return !provReg || p.region === provReg || p.sigla === r.prov; })
    .sort(function (a, b) { return collator.compare(a.name, b.name); });
  function opts(flag) { return list.filter(function (p) { return p.in50 === flag; }).map(function (p) { return option(p.sigla, p.sigla === p.name ? p.name : p.name + ' (' + p.sigla + ')', r.prov); }).join(''); }
  var old = opts(false);
  var macroHref = hrefOf(route({ reg: r.reg, prov: r.prov }));
  var microHref = hrefOf(route({ mode: 'micro', reg: r.reg, prov: r.prov }));
  var h = '<div class="cw-bar-row" role="toolbar" aria-label="Cross-walk controls">' +
    '<nav class="cw-seg" aria-label="View mode"><a href="' + esc(macroHref) + '"' + (!micro ? ' aria-current="true"' : '') + '>Provincial Vectors <small>(Macro)</small></a>' +
    '<a href="' + esc(microHref) + '"' + (micro ? ' aria-current="true"' : '') + '>Municipal Vectors <small>(Micro)</small></a></nav>' +
    '<label class="cw-field"><span class="sr-only">Region</span><select id="cwReg">' + option('', 'All Italy', r.reg) + ix.regions.map(function (x) { return option(x, x, r.reg); }).join('') + '</select></label>' +
    '<label class="cw-field"><span class="sr-only">Province</span><select id="cwProv">' + option('', 'All provinces', r.prov) + opts(true) + (old ? '<optgroup label="Pre-1950 only">' + old + '</optgroup>' : '') + '</select></label>' +
    '<div class="cw-tools"><span class="cw-zoom" role="group" aria-label="Zoom"><button type="button" id="cwZoomOut" data-cw-zoom="-1" aria-label="Zoom out">−</button>' +
    '<button type="button" id="cwZoomReset" data-cw-zoom="0" title="Fit width">' + Math.round(zoom * 100) + '%</button><button type="button" id="cwZoomIn" data-cw-zoom="1" aria-label="Zoom in">+</button></span>' +
    '<button type="button" class="btn btn-sm" data-cw-do="svg" title="Standalone vector figure of this view">⤓ Vector SVG</button>' +
    '<button type="button" class="btn btn-sm" data-cw-do="csv" title="Every municipal link in this view, all pages">⤓ Links CSV</button></div>' +
    '<div class="cw-filters">';
  if (!micro) {
    h += '<label class="cw-check"><input type="checkbox" id="cwShifts"' + (shiftsOn(r) ? ' checked' : '') + '> Inter-province shifts only</label>';
  } else {
    if (r.flow) {
      h += '<a class="cw-flowpill" href="' + esc(hrefOf(route({ mode: 'micro', prov: ix.provs.has(r.flow.to) ? r.flow.to : '' }))) + '">Flow ' + esc(r.flow.from + ' → ' + r.flow.to) + ' · Clear flow filter ×</a>';
    } else {
      h += '<span class="cw-toggle" role="group" aria-label="Lineages shown"><button type="button" id="cwChanged" data-cw-unchanged="0" aria-pressed="' + !r.unchanged + '">Changed lineages only</button>' +
        '<button type="button" id="cwAll" data-cw-unchanged="1" aria-pressed="' + r.unchanged + '">Include unchanged 1:1</button></span>';
    }
    h += '<span class="cw-chips" role="group" aria-label="Filter by boundary sign">' + SIGN_CHIPS.map(function (c) {
      return '<button type="button" class="chip" id="cwSign_' + (c[0] || 'all') + '" data-cw-sign="' + c[0] + '" aria-pressed="' + (r.sign === c[0]) + '">' + c[1] + '</button>';
    }).join('') + '</span><input type="search" id="cwFind" placeholder="Find municipality in vector…" aria-label="Find municipality in vector" autocomplete="off" spellcheck="false" value="' + esc(r.q) + '">';
  }
  return h + '</div></div>';
}
function legendHTML(mode) {
  return '<ul class="cw-legend">' + legendItems(mode).map(function (it) {
    var swatch = it.band ? '<i class="cw-sw-band ' + (it.band === '#6b3fa0' ? 'cw-sw-shift' : '') + '"></i>'
      : it.line ? '<svg viewBox="0 0 24 8" aria-hidden="true"><path class="cw-link ' + it.line + '" d="M1 4h22"/></svg>'
        : '<b class="' + it.cls + '">' + it.mark + '</b>';
    return '<li>' + swatch + esc(it.t) + '</li>';
  }).join('') + '<li class="cw-legend-note">' + (mode === 'macro' ? 'Click a province or a violet ribbon to open its municipalities.' : 'Plum badge: province differs from 1950. Hover traces a path; click opens the municipality sheet.') + '</li></ul>';
}
function pagerHTML(m) {
  if (m.r.mode !== 'micro' || m.pages.length < 2) return '';
  return '<div class="pager cw-pager"><button type="button" class="btn btn-sm" data-cw-page="-1"' + (m.r.page <= 1 ? ' disabled' : '') + ' aria-label="Previous page">‹</button>' +
    '<span>Page ' + m.r.page + ' / ' + m.pages.length + '</span><button type="button" class="btn btn-sm" data-cw-page="1"' + (m.r.page >= m.pages.length ? ' disabled' : '') + ' aria-label="Next page">›</button></div>';
}
function noteHTML(m) {
  var r = m.r;
  if (r.mode === 'micro' && !r.flow && !r.prov && !r.reg) {
    return '<p class="cw-note"><strong>Top changed lineages across Italy</strong>: showcase cases first, then the richest restructurings. Select any Region or Province above to see that territory’s complete vector sheet.</p>';
  }
  return '';
}
function emptyHTML(m) {
  var r = m.r;
  if (r.mode === 'macro') {
    return '<div class="empty">No municipality changes province in this selection.' + (shiftsOn(r) ? ' <button type="button" class="linklike" data-cw-do="allflows">Show all provincial vectors</button>' : '') + '</div>';
  }
  return '<div class="empty">No lineage matches these filters.' + (m.sel.hiddenUnchanged ? ' <button type="button" class="linklike" data-cw-unchanged="1">Include ' + plural(m.sel.hiddenUnchanged, 'unchanged lineage') + '</button>' : '') + '</div>';
}
function canvasHTML(m) {
  var macro = m.r.mode === 'macro';
  var empty = macro ? !m.layout.links.length : !m.sel.items.length;
  if (empty) return emptyHTML(m);
  return pagerHTML(m) + '<div class="cw-canvas' + (zoom > 1 ? ' cw-zoomed' : '') + '"><div class="cw-inner" style="width:' + (zoom * 100) + '%">' +
    '<div class="cw-sticky"><svg class="cw-svg" viewBox="0 0 ' + W + ' ' + HEAD_H + '" aria-hidden="true">' + headerSVG(macro ? macroCentres() : microCentres(), macro ? m.counts : null, !macro) + '</svg></div>' +
    '<svg class="cw-svg cw-body ' + (macro ? 'cw-macro' : 'cw-micro') + '" viewBox="0 0 ' + W + ' ' + m.layout.h + '" role="group" aria-label="' + esc(subtitle(m)) + '">' +
    (macro ? macroSVG(m.layout, m.r, false) : microSVG(m.layout, m.sel.flowEdges, m.r.q, false)) + '</svg></div></div>' + pagerHTML(m);
}

/* ═════════════ hover: trace paths, tooltip ═════════════ */
var hot = null; /* element index of the current canvas, built on first hover */
function domIndex() {
  if (hot) return hot;
  var svg = document.querySelector('#crosswalkRoot .cw-body');
  hot = { svg: svg, nodes: new Map(), edges: new Map(), links: new Map(), bars: new Map(), lit: [] };
  if (!svg) return hot;
  svg.querySelectorAll('g.cw-node').forEach(function (g) { hot.nodes.set(g.getAttribute('data-cw-n'), g); });
  svg.querySelectorAll('.cw-link,.cw-pill').forEach(function (g) { push(hot.edges, Number(g.getAttribute('data-cw-e')), g); });
  svg.querySelectorAll('.cw-ribbon').forEach(function (g) { hot.links.set(Number(g.getAttribute('data-cw-link')), g); });
  svg.querySelectorAll('.cw-bar').forEach(function (g) { hot.bars.set(g.getAttribute('data-cw-bar'), g); });
  return hot;
}
function clearFocus() {
  if (!hot || !hot.svg) return;
  hot.lit.forEach(function (el) { el.classList.remove('cw-on'); });
  hot.lit = [];
  hot.svg.classList.remove('cw-focus');
}
function light(els) {
  var h = domIndex();
  clearFocus();
  if (!h.svg) return;
  els.forEach(function (el) { if (el) { el.classList.add('cw-on'); h.lit.push(el); } });
  h.svg.classList.add('cw-focus');
}
/* the exact path: everything upstream of the start and everything downstream of the end */
function tracePath(upFrom, downFrom, viaEdge) {
  var up = walk(upFrom, -1), down = walk(downFrom, 1), h = domIndex(), els = [];
  var ids = new Set(up); down.forEach(function (x) { ids.add(x); });
  ids.forEach(function (id) {
    els.push(h.nodes.get(id));
    (index().outE.get(id) || []).forEach(function (i) {
      var e = EDGES[i];
      if (i === viaEdge || (up.has(e[0]) && up.has(e[1])) || (down.has(e[0]) && down.has(e[1]))) (h.edges.get(i) || []).forEach(function (x) { els.push(x); });
    });
  });
  light(els);
}
function focusRibbons(list) {
  var h = domIndex(), els = [];
  list.forEach(function (l) { els.push(h.links.get(l.i), h.bars.get(l.a.col + '|' + l.a.sig), h.bars.get(l.b.col + '|' + l.b.sig)); });
  light(els);
}
function tipRows(rows) { return rows.map(function (x) { return '<div class="cw-tip-row"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></div>'; }).join(''); }
function linkLine(i, otherEnd, arrow) {
  var e = EDGES[i], o = NODES[e[otherEnd]], w = num(e[4]);
  return '<li>' + arrow + ' ' + esc(nameOf(e[otherEnd])) + ' <em>' + esc(shortSig(provOf(o)) + ' ' + yearTitle(o.yr)) + '</em>' +
    (w !== null && w < .9999 ? ' · ' + pct(w) : '') + (dmy(e[6]) ? ' · ' + dmy(e[6]) : '') + '</li>';
}
function nodeTip(id) {
  var n = NODES[id], v = vals(n), rows, ix = index();
  if (n.yr === 1921) rows = [['Population over 6', fmt(v.pop_tot)], ['Female', fmt(v.pop_f)], ['Illiterate', fmt(v.analf)]];
  else if (n.yr === 1927) rows = [['Industry workers', fmt(v.ind_w)], ['Commerce workers', fmt(v.comm_w)], ['Industry + commerce', figureOf(n)]];
  else if (n.yr === 1929) rows = [['Agricultural workers', fmt(v.agr_w)], ['Agricultural firms', fmt(v.agr_firms)], ['Population 1931', fmt(v.pop31)]];
  else {
    var p = n.panel || v;
    rows = [['pop21', 'Pop. over 6 (1921)'], ['ind27', 'Ind. + comm. (1927)'], ['agr29', 'Agri. workers (1929)']].map(function (k) {
      var strict = num(p[k[0]]), wt = num(p[k[0] + '_w']);
      return [k[1], strict !== null ? NF2.format(strict) : wt !== null ? NF2.format(wt) + ' w' : '—'];
    });
  }
  var ins = ix.inE.get(id) || [], outs = ix.outE.get(id) || [];
  var links = ins.slice(0, 5).map(function (i) { return linkLine(i, 0, '←'); }).concat(outs.slice(0, 5).map(function (i) { return linkLine(i, 1, '→'); }));
  var more = Math.max(0, ins.length - 5) + Math.max(0, outs.length - 5);
  return '<strong>' + esc(nameOf(id)) + '</strong><small>' + esc(yearTitle(n.yr) + ' · Province of ' + (n.prov_name || provInfo(provOf(n)).name) + ' (' + provOf(n) + ')') + '</small>' +
    tipRows(rows) + (links.length ? '<ul>' + links.join('') + (more ? '<li>+ ' + more + ' more links</li>' : '') + '</ul>' : '') + '<small>Click to open its municipality sheet</small>';
}
function edgeTip(i) {
  var e = EDGES[i], a = NODES[e[0]], b = NODES[e[1]], w = num(e[4]);
  var rows = [['Relation', TYPE_LABEL[e[3]] || e[3]]];
  if (w !== null && w < .9999) rows.push([e[3] === 'fusion' ? 'Weight' : 'Split share', pct(w)]);
  if (Number(e[5]) === 1) rows.push(['Province', provOf(a) + ' → ' + provOf(b)]);
  rows.push(['SITUAS event date', dmy(e[6]) || 'none recorded']);
  return '<strong>' + esc(nameOf(e[0]) + ' → ' + nameOf(e[1])) + '</strong><small>' + esc(yearTitle(a.yr) + ' [' + provOf(a) + '] → ' + yearTitle(b.yr) + ' [' + provOf(b) + ']') + '</small>' + tipRows(rows);
}
function barTip(b) {
  return '<strong>' + esc(provTitle(b.sig)) + '</strong><small>' + esc(yearTitle(YEARS[b.col]) + ' · ' + plural(b.count, 'comune', 'comuni')) + '</small>' +
    tipRows([['Links in (shown)', b.col ? NF0.format(b.inV) : '—'], ['Links out (shown)', b.col < 3 ? NF0.format(b.outV) : '—']]) +
    (b.isNew ? '<small>★ Sigla first appears at this date</small>' : '') + (b.gone ? '<small>† Sigla absent at the next date</small>' : '') + '<small>Click to view its municipal vectors</small>';
}
function ribbonTip(l) {
  return '<strong>' + esc(l.from + ' → ' + l.to) + '</strong><small>' + esc(yearTitle(YEARS[l.si]) + ' → ' + yearTitle(YEARS[l.si + 1])) + '</small>' +
    tipRows([['Municipal links', NF0.format(l.n)]]) + '<small>' + (l.from !== l.to ? 'Click to see exactly which municipalities moved' : 'Click to view the municipal vectors of ' + esc(l.to)) + '</small>';
}
function showTip(html, x, y) {
  var tip = $('cwTip');
  if (!tip) return;
  tip.innerHTML = html; tip.hidden = false;
  var w = tip.offsetWidth, h = tip.offsetHeight, left = x + 14, top = y + 14;
  if (left + w > window.innerWidth - 8) left = x - w - 14;
  if (top + h > window.innerHeight - 8) top = y - h - 14;
  tip.style.left = Math.max(8, left) + 'px'; tip.style.top = Math.max(8, top) + 'px';
}
function hideTip() { var t = $('cwTip'); if (t) t.hidden = true; }
var hoverKey = '';
function barOf(el) {
  var key = el.getAttribute('data-cw-bar'), at = key.indexOf('|'), sig = key.slice(at + 1);
  return M.layout.cols[Number(key.slice(0, at))].filter(function (b) { return b.sig === sig; })[0];
}
function hover(target, x, y) {
  if (!M || !target.closest) return;
  var scan = target.closest('[data-cw-scan]'), node = target.closest('g.cw-node[data-cw-n]'), edge = target.closest('.cw-hit,.cw-pill[data-cw-e]');
  var bar = target.closest('[data-cw-bar]'), rib = target.closest('[data-cw-link]');
  var el = node || edge || bar || rib;
  if (!el) { if (hoverKey) { hoverKey = ''; clearFocus(); hideTip(); } return; }
  var key = node ? 'n' + node.getAttribute('data-cw-n') : edge ? 'e' + edge.getAttribute('data-cw-e') : bar ? 'b' + bar.getAttribute('data-cw-bar') : 'r' + rib.getAttribute('data-cw-link');
  var fresh = key !== hoverKey;
  hoverKey = key;
  if (node) {
    var id = node.getAttribute('data-cw-n');
    if (fresh) tracePath(id, id, -1);
    if (scan) hideTip(); else showTip(nodeTip(id), x, y);
  } else if (edge) {
    var i = Number(edge.getAttribute('data-cw-e'));
    if (fresh) tracePath(EDGES[i][0], EDGES[i][1], i);
    showTip(edgeTip(i), x, y);
  } else if (bar) {
    var b = barOf(bar);
    if (fresh) focusRibbons(b.inL.concat(b.outL));
    showTip(barTip(b), x, y);
  } else {
    var l = M.layout.links[Number(rib.getAttribute('data-cw-link'))];
    if (fresh) focusRibbons([l]);
    showTip(ribbonTip(l), x, y);
  }
}
function unhover() { hoverKey = ''; clearFocus(); hideTip(); }

/* ═════════════ actions ═════════════ */
var scrollMemo = {};
function go(r) { unhover(); location.hash = hrefOf(r); }
function change(over) {
  var r = {};
  Object.keys(M.r).forEach(function (k) { r[k] = M.r[k]; });
  Object.keys(over).forEach(function (k) { r[k] = over[k]; });
  go(r);
}
function openSheet(id) {
  var n = NODES[id];
  scrollMemo[location.hash] = window.scrollY;
  unhover();
  location.hash = (n.yr === 1950 ? '#' : '#/y/' + n.yr) + '/comune/' + encodeURIComponent(n.code);
}
function openScan(id) {
  if (!window.ATLAS_BRIDGE) return;
  unhover();
  /* a 1950 successor as context lists the other same-year scans of this lineage in the side panel */
  var ctx = Array.from(walk(id, 1)).filter(function (x) { return NODES[x].yr === 1950; }).sort()[0];
  window.ATLAS_BRIDGE.openScan(id, ctx || id);
}
function activate(target) {
  var el;
  if ((el = target.closest('[data-cw-scan]'))) { openScan(el.getAttribute('data-cw-scan')); return true; }
  if ((el = target.closest('[data-cw-open]'))) { openSheet(el.getAttribute('data-cw-open')); return true; }
  if ((el = target.closest('[data-cw-bar]'))) { go(route({ mode: 'micro', prov: barOf(el).sig })); return true; }
  if ((el = target.closest('[data-cw-link]'))) {
    var l = M.layout.links[Number(el.getAttribute('data-cw-link'))];
    go(l.from !== l.to ? route({ mode: 'micro', flow: { step: STEPS[l.si], from: l.from, to: l.to } }) : route({ mode: 'micro', prov: l.to }));
    return true;
  }
  return false;
}
function onClick(ev) {
  var t = ev.target, el;
  if (!M || !t.closest) return;
  if (activate(t)) { ev.preventDefault(); return; }
  if ((el = t.closest('[data-cw-do]'))) {
    var what = el.getAttribute('data-cw-do');
    if (what === 'svg') saveSVG();
    else if (what === 'csv' && window.ATLAS_BRIDGE) { var x = linksExport(); window.ATLAS_BRIDGE.downloadCSV(x.filename, x.header, x.rows); }
    else if (what === 'allflows') change({ shifts: false });
  } else if ((el = t.closest('[data-cw-zoom]'))) {
    var dir = Number(el.getAttribute('data-cw-zoom'));
    zoom = dir ? ZOOMS[Math.max(0, Math.min(ZOOMS.length - 1, ZOOMS.indexOf(zoom) + dir))] : 1;
    var canvas = document.querySelector('#crosswalkRoot .cw-canvas'), inner = document.querySelector('#crosswalkRoot .cw-inner');
    if (canvas && inner) { inner.style.width = zoom * 100 + '%'; canvas.classList.toggle('cw-zoomed', zoom > 1); }
    $('cwZoomReset').textContent = Math.round(zoom * 100) + '%';
  } else if ((el = t.closest('[data-cw-unchanged]'))) change({ unchanged: el.getAttribute('data-cw-unchanged') === '1', page: 1 });
  else if ((el = t.closest('[data-cw-sign]'))) change({ sign: el.getAttribute('data-cw-sign'), page: 1 });
  else if ((el = t.closest('[data-cw-page]'))) change({ page: M.r.page + Number(el.getAttribute('data-cw-page')) });
}
function onChange(ev) {
  var t = ev.target;
  if (!M) return;
  if (t.id === 'cwReg') go(route({ mode: M.r.mode, reg: t.value, unchanged: M.r.unchanged, sign: M.r.sign }));
  else if (t.id === 'cwProv') go(route({ mode: M.r.mode, prov: t.value, reg: t.value ? provInfo(t.value).region : M.r.reg, unchanged: M.r.unchanged, sign: M.r.sign }));
  else if (t.id === 'cwShifts') change({ shifts: t.checked });
}
/* typing redraws only the canvas, so the input keeps focus; replaceState keeps Back exact */
var findTimer = 0;
function applyFind(value) {
  if (!M || M.r.mode !== 'micro') return;
  var r = M.r;
  r.q = value; r.page = 1;
  unhover();
  M = compute(r); hot = null;
  $('cwSubtitle').textContent = subtitle(M);
  $('cwCanvasHost').innerHTML = canvasHTML(M);
  if (window.history && window.history.replaceState) window.history.replaceState(null, '', hrefOf(r));
}
function onInput(ev) {
  if (ev.target.id !== 'cwFind') return;
  var value = ev.target.value;
  clearTimeout(findTimer);
  findTimer = setTimeout(function () { if ($('cwFind') && !$('crosswalkRoot').hidden) applyFind(value); }, 160);
}
function onKey(ev) {
  if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.closest && ev.target.closest('svg [data-cw-scan], svg [data-cw-open], svg [data-cw-bar], svg [data-cw-link]')) {
    ev.preventDefault();
    activate(ev.target);
  }
}
var bound = false;
function bind(root) {
  if (bound) return;
  bound = true;
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);
  root.addEventListener('input', onInput);
  root.addEventListener('keydown', onKey);
  root.addEventListener('mousemove', function (ev) { hover(ev.target, ev.clientX, ev.clientY); });
  root.addEventListener('mouseleave', unhover);
  root.addEventListener('focusin', function (ev) {
    if (!ev.target.closest || !ev.target.closest('.cw-body')) return;
    var b = ev.target.getBoundingClientRect();
    hover(ev.target, b.left + b.width / 2, b.bottom);
  });
  root.addEventListener('focusout', function (ev) { if (ev.target.closest && ev.target.closest('.cw-body')) unhover(); });
  window.addEventListener('scroll', hideTip, { passive: true });
  window.addEventListener('hashchange', function () { if (String(location.hash).indexOf('#/crosswalk') !== 0) { cameFromAtlas = true; unhover(); } });
  var skip = $('skipLink');
  if (skip) skip.addEventListener('click', function () { if (!root.hidden) root.focus(); });
}

var lastKey = '', cameFromAtlas = false;
/* Called by the Atlas router. Returns the object the global "⤓ Download" dialog expects. */
window.renderCrosswalkRoute = function (hash) {
  var root = $('crosswalkRoot');
  var r = parseRoute(hash);
  M = compute(r); hot = null; hoverKey = '';
  bind(root);
  var focusId = document.activeElement && document.activeElement.id && /^cw/.test(document.activeElement.id) ? document.activeElement.id : '';
  root.innerHTML = '<div class="cw-head"><a class="cw-back" href="#/">← Atlas</a><h1>Cross-walk</h1><p class="subtitle" id="cwSubtitle">' + esc(subtitle(M)) + '</p></div>' +
    controlsHTML(r) + legendHTML(r.mode) + noteHTML(M) + '<div id="cwCanvasHost">' + canvasHTML(M) + '</div><div class="cw-tip" id="cwTip" role="tooltip" hidden></div>';

  var key = viewKey(r), memo = scrollMemo[hash];
  if (memo !== undefined && cameFromAtlas) {
    delete scrollMemo[hash];
    /* again after a beat: the browser's own history restore runs late and clamps to the sheet's height */
    var restore = function () { if (!root.hidden) window.scrollTo(0, memo); };
    restore();
    setTimeout(restore, 80);
  } else if (lastKey && (cameFromAtlas || key !== lastKey)) window.scrollTo(0, 0);
  var again = focusId && $(focusId);
  if (again) again.focus({ preventScroll: true });
  else if (lastKey && (cameFromAtlas || key !== lastKey)) root.focus({ preventScroll: true });
  lastKey = key; cameFromAtlas = false;

  var scope = r.prov ? { type: 'province', y: 1950, sig: r.prov } : r.reg ? { type: 'region', y: 1950, reg: r.reg } : { type: 'italy', y: 1950 };
  return {
    scope: scope,
    get label() { return 'Cross-walk links · ' + scopeName(M.r) + ' · 1921–1950'; },
    title: 'Cross-walk · ' + scopeName(r),
    exporter: linksExport
  };
};

/* exposed for headless checks; unused by the page itself */
window.CROSSWALK_DEBUG = {
  parseRoute: parseRoute, hrefOf: hrefOf, compute: compute, subtitle: subtitle, exportSVG: exportSVG, csvRows: csvRows,
  nodeTip: nodeTip, edgeTip: edgeTip, barTip: barTip, ribbonTip: ribbonTip, applyFind: applyFind, model: function () { return M; }
};

/* the Atlas rendered once before this file loaded: draw a directly opened #/crosswalk link now */
if (typeof location !== 'undefined' && String(location.hash).indexOf('#/crosswalk') === 0 && window.ATLAS_BRIDGE) window.ATLAS_BRIDGE.rerender();
})();
