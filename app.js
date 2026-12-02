/* Italian Municipalities 1921–1950 · harmonized census covariates
 * Static front end: Italy → Region → Province → Municipality, on 1921, 1927, 1929 or 1950 boundaries.
 * Reads window.APP_DATA (data/app_data.js) and window.CSV_BUNDLE (data/datasets_embed.js). */
(function () {
'use strict';

var D = window.APP_DATA;
var hasDOM = typeof document !== 'undefined' && !!document.getElementById;

if (!D || !D.nodes || !D.meta) {
  if (hasDOM) {
    var m0 = document.getElementById('main');
    if (m0) m0.innerHTML = '<div class="empty"><h2>Data file not loaded</h2><p><code>data/app_data.js</code> must sit next to this page and define <code>window.APP_DATA</code>.</p></div>';
  }
  return;
}

var META = D.meta || {}, NODES = D.nodes || {}, EDGES = D.edges || [], CLUSTERS = D.clusters || [];
var YEARS = [1921, 1927, 1929, 1950];
var YEAR_LABEL = { 1921: 'Popolazione', 1927: 'Industria', 1929: 'Catasto Agrario', 1950: 'ISTAT roster' };
var PAGE_SIZE = 100;

/* ═════════════ helpers ═════════════ */
function $(id) { return document.getElementById(id); }
function esc(s) {
  return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}
/* Numeric fields only. Province siglas must never pass through here: "NA" is Napoli. */
function num(v) {
  if (v === null || v === undefined || v === '' || v === 'NA' || typeof v === 'boolean') return null;
  var n = Number(v);
  return isFinite(n) ? n : null;
}
/* free-text fields (dates, templates, references) where the pipeline may write "NA" */
function textVal(v) { return v === null || v === undefined || v === '' || v === 'NA' ? '' : String(v); }
var NF0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
var NF2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
var DASH = '<span class="dash">—</span>';
function fmt(v) { var n = num(v); return n === null ? '—' : NF0.format(n); }
function fmt2(v) { var n = num(v); return n === null ? '—' : NF2.format(n); }
function cell(v) { var n = num(v); return n === null ? DASH : NF0.format(n); }
function ratio(a, b) { var x = num(a), y = num(b); return x === null || !y ? null : x / y; }
function pctText(r, d) { return r === null ? '' : (r * 100).toFixed(d === undefined ? 1 : d) + '%'; }
function norm(s) {
  return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/['’‘`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}
function plural(n, one, many) { return NF0.format(n) + ' ' + (n === 1 ? one : (many || one + 's')); }
function uniq(a) { return Array.from(new Set(a)); }
var collator = new Intl.Collator('it', { sensitivity: 'base', numeric: true });

function vals(n) { return (n && n.vals) || {}; }
function provOf(n) { return !n || n.prov === null || n.prov === undefined ? '' : String(n.prov); }
function nameOf(n) { return n ? String(n.name || vals(n).name50 || n.code || n.id) : ''; }
/* the same province under an old and a modern abbreviation is not a province change */
var SIGLA_ALIAS = { PS: 'PU', FO: 'FC' };
function provKey(s) { return SIGLA_ALIAS[s] || s; }

/* ═════════════ indexes ═════════════ */
var inE = new Map(), outE = new Map();
function push(m, k, v) { var a = m.get(k); if (a) a.push(v); else m.set(k, [v]); }
EDGES.forEach(function (e, i) {
  if (!e || !NODES[e[0]] || !NODES[e[1]]) return;
  push(outE, e[0], i); push(inE, e[1], i);
});
/* direct 1921 <-> 1929 links: [id21, id29, type, forward weight, backward weight] */
var E2129 = D.edges_21_29 || [], fwd2129 = new Map(), bwd2129 = new Map();
E2129.forEach(function (e) {
  if (!e || !NODES[e[0]] || !NODES[e[1]]) return;
  push(fwd2129, e[0], e); push(bwd2129, e[1], e);
});

var CLUSTER_BY_ID = new Map();
CLUSTERS.forEach(function (c, i) { CLUSTER_BY_ID.set(String(c.cid !== undefined && c.cid !== null ? c.cid : i), c); });
function clusterOf(n) { return n ? CLUSTER_BY_ID.get(String(n.cid)) || null : null; }

Object.keys(NODES).forEach(function (id) { if (!NODES[id].id) NODES[id].id = id; });

/* region of a record in its own year: historical Compartimento before 1950 */
function regOf(n) { return (n && (n.hreg || n.reg)) || ''; }
function byYearMeta(y) { return (META.by_year && META.by_year[String(y)]) || {}; }
function shortY(y) { return String(y).slice(2); }
function yearTitle(y) { return y === 1929 ? '1929/31' : y === 1950 ? '01/01/1950' : String(y); }
function dmy(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ''));
  return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || '');
}
var DEFAULT_DATE = { 1921: '01/12/1921', 1927: '15/10/1927', 1929: '21/04/1931', 1950: '01/01/1950' };
function boundaryDate(y) { return dmy(byYearMeta(y).date) || DEFAULT_DATE[y]; }

/* ─── one "universe" of municipalities, regions and provinces per anchor year ─── */
var universes = {};
function mostCommon(values) {
  var m = new Map(), best = '', top = 0;
  values.forEach(function (v) { if (!v) return; var c = (m.get(v) || 0) + 1; m.set(v, c); if (c > top) { top = c; best = v; } });
  return best;
}
function universe(y) {
  var u = universes[y];
  if (u) return u;
  var list = [];
  Object.keys(NODES).forEach(function (id) { if (NODES[id].yr === y) list.push(NODES[id]); });
  list.sort(function (a, b) { return collator.compare(nameOf(a), nameOf(b)) || collator.compare(String(a.code), String(b.code)); });
  u = universes[y] = { year: y, list: list, byReg: new Map(), byProv: new Map(), byCode: new Map() };
  list.forEach(function (n) { push(u.byReg, regOf(n), n); push(u.byProv, provOf(n), n); u.byCode.set(String(n.code), n); });

  var meta = byYearMeta(y), known = new Map();
  var metaProvs = y === 1950 && META.provinces_1950 ? META.provinces_1950 : (Array.isArray(meta.provinces) ? meta.provinces : []);
  metaProvs.forEach(function (p) { if (p && p.sigla !== undefined) known.set(String(p.sigla), p); });
  if (y === 1950 && known.size) {
    u.provs = metaProvs.map(function (p) { return { sigla: String(p.sigla), name: p.name, region: p.region }; });
  } else {
    u.provs = Array.from(u.byProv.keys()).filter(Boolean).map(function (s) {
      var rows = u.byProv.get(s), p = known.get(s) || {};
      return { sigla: s, name: p.name || mostCommon(rows.map(function (n) { return n.prov_name; })) || s, region: mostCommon(rows.map(regOf)) };
    });
  }
  u.provs.sort(function (a, b) { return collator.compare(a.name, b.name); });
  u.provBySig = new Map();
  u.provs.forEach(function (p) { u.provBySig.set(p.sigla, p); });
  u.regions = y === 1950 && META.regions && META.regions.length ? META.regions.slice() : Array.from(u.byReg.keys()).filter(Boolean).sort(collator.compare);
  function summaries(src, keys) {
    var m = new Map();
    (src || []).forEach(function (s) { for (var i = 0; i < keys.length; i++) if (s[keys[i]] !== undefined) { m.set(String(s[keys[i]]), s); return; } });
    return m;
  }
  u.regSum = summaries(meta.region_summaries || (y === 1950 ? META.region_summaries : null), ['reg', 'region', 'name']);
  u.provSum = summaries(meta.province_summaries || (y === 1950 ? META.province_summaries : null), ['sigla']);
  return u;
}

/* a row can carry a modern sigla (FC, PU) where the province list uses the historical one */
function provRows(y, sig) {
  var u = universe(y), rows = u.byProv.get(sig);
  if (rows) return rows;
  var key = provKey(sig), found = [];
  u.byProv.forEach(function (list, s) { if (provKey(s) === key) found = found.concat(list); });
  return found;
}
function provInfo(y, sig) {
  var u = universe(y), p = u.provBySig.get(sig);
  if (p) return p;
  var key = provKey(sig);
  for (var i = 0; i < u.provs.length; i++) if (provKey(u.provs[i].sigla) === key) return u.provs[i];
  return null;
}
function provName(n) { if (n.prov_name) return n.prov_name; var p = provInfo(n.yr, provOf(n)); return (p && p.name) || provOf(n); }

/* ═════════════ routes (1950 is the default and carries no year prefix) ═════════════ */
function base(y) { return y && y !== 1950 ? '#/y/' + y : '#'; }
/* the 1950 Italy page lives at #/atlas: "#/" is the monograph Overview */
function hrefItaly(y, tab) { return (!y || y === 1950 ? '#/atlas' : base(y)) + (tab && tab !== 'regions' ? '/' + tab : ''); }
function hrefRegion(y, r, tab) { return base(y) + '/region/' + encodeURIComponent(r) + (tab === 'municipalities' ? '/municipalities' : ''); }
function hrefProv(y, s) { return base(y) + '/province/' + encodeURIComponent(s); }
function hrefComune(y, code) { return base(y) + '/comune/' + encodeURIComponent(code); }
function hrefNode(n) { return hrefComune(n.yr, n.code); }

/* ═════════════ lineage logic ═════════════ */
var walkCache = [new Map(), new Map()];
function walk(start, dir) {
  var cache = walkCache[dir > 0 ? 1 : 0], hit = cache.get(start);
  if (hit) return hit;
  var seen = new Set([start]), stack = [start];
  while (stack.length) {
    var id = stack.pop(), list = (dir > 0 ? outE.get(id) : inE.get(id)) || [];
    for (var i = 0; i < list.length; i++) {
      var next = EDGES[list[i]][dir > 0 ? 1 : 0];
      if (!seen.has(next)) { seen.add(next); stack.push(next); }
    }
  }
  cache.set(start, seen);
  return seen;
}
function ancestors(tid) { return Array.from(walk(tid, -1)).filter(function (x) { return x !== tid; }); }
function descendants(tid) { return Array.from(walk(tid, 1)).filter(function (x) { return x !== tid; }); }
function connected(tid) { return ancestors(tid).concat(descendants(tid)); }
/* records of another year that are linked to this one: earlier years upstream, later years downstream */
function linkedIn(id, year) {
  var n = NODES[id];
  if (year === n.yr) return [id];
  return Array.from(walk(id, year > n.yr ? 1 : -1)).filter(function (x) { return NODES[x].yr === year; });
}
function sameComune(a, t, key) {
  if (key === 'cat') return !!a.cat && a.cat !== 'ND' && a.cat === t.cat;
  if (key === 'name') { var x = norm(a.name); return !!x && (x === norm(t.name) || x === norm(vals(t).name50)); }
  return !!a.code && a.code === t.code;
}
/* Which municipality of year Y does a record belong to? Follow its links toward Y until
 * identity (Belfiore code, then name, then ISTAT code) singles out one record of Y. */
var targetCache = new Map();
function assignTargets(srcId, Y) {
  Y = Y || 1950;
  var ck = Y + '|' + srcId, cached = targetCache.get(ck);
  if (cached) return cached;
  var dir = Y >= NODES[srcId].yr ? 1 : -1;
  var targets = linkedIn(srcId, Y);
  var result = targets;
  if (targets.length > 1) {
    var frontier = [srcId], keys = ['cat', 'name', 'code'];
    search: while (frontier.length) {
      for (var k = 0; k < keys.length; k++) {
        var hit = targets.filter(function (t) { return frontier.some(function (f) { return sameComune(NODES[f], NODES[t], keys[k]); }); });
        if (hit.length === 1) { result = hit; break search; }
      }
      var next = [];
      frontier.forEach(function (f) {
        ((dir > 0 ? outE.get(f) : inE.get(f)) || []).forEach(function (i) {
          var d = EDGES[i][dir > 0 ? 1 : 0];
          if (NODES[d].yr !== Y && next.indexOf(d) < 0) next.push(d);
        });
      });
      frontier = next;
    }
  }
  targetCache.set(ck, result);
  return result;
}
function byName(a, b) { return collator.compare(nameOf(NODES[a]), nameOf(NODES[b])); }
function neighbours(id, dir) {
  return uniq(((dir > 0 ? outE.get(id) : inE.get(id)) || []).map(function (i) { return EDGES[i][dir > 0 ? 1 : 0]; }));
}
function direct29(tid) { return neighbours(tid, -1).filter(function (s) { return NODES[s].yr === 1929; }); }
function isSplitSource(id) { return (outE.get(id) || []).length > 1; }

/* The selected municipality's own path through its lineage group, whatever its year. */
var pathCache = new Map();
function ownPath(tid) {
  var cached = pathCache.get(tid);
  if (cached) return cached;
  var t = NODES[tid], Y = t.yr, anc = walk(tid, -1), des = walk(tid, 1);
  var own = {}, all = {}, origins = [], set = new Set([tid]);
  YEARS.forEach(function (y) { own[y] = []; all[y] = []; });
  own[Y] = [tid]; all[Y] = [tid];
  connected(tid).forEach(function (id) {
    var y = NODES[id].yr;
    if (!all[y] || y === Y) return;
    all[y].push(id);
    var tg = assignTargets(id, Y);
    if (tg.length === 1 && tg[0] === tid) { own[y].push(id); origins.push(id); }
  });
  var d29 = Y === 1950 ? direct29(tid) : [];
  var direct = neighbours(tid, -1).concat(neighbours(tid, 1));
  direct.forEach(function (id) { set.add(id); });
  origins.forEach(function (o) {
    var before = NODES[o].yr < Y, side = before ? anc : des;
    walk(o, before ? 1 : -1).forEach(function (x) { if (side.has(x)) set.add(x); });
  });
  var primary = {};
  YEARS.forEach(function (y) {
    if (y === Y) { primary[y] = tid; return; }
    own[y].sort(byName); all[y].sort(byName);
    var onPath = all[y].filter(function (id) { return set.has(id); });
    var adj = direct.filter(function (id) { return NODES[id].yr === y; });
    var pool = adj.length && (y === 1929 || !own[y].length) ? adj : (own[y].length ? own[y] : (onPath.length ? onPath : all[y]));
    primary[y] = pool.filter(function (id) { return sameComune(NODES[id], t, 'cat'); })[0] ||
      pool.filter(function (id) { return sameComune(NODES[id], t, 'name'); })[0] || pool[0] || null;
  });
  var result = { own: own, all: all, set: set, d29: d29, primary: primary };
  pathCache.set(tid, result);
  return result;
}
/* the same place on another year's boundaries */
function counterpart(id, year) {
  var t = NODES[id];
  if (t.yr === year) return id;
  var pool = linkedIn(id, year);
  var keys = ['cat', 'name', 'code'];
  for (var k = 0; k < keys.length; k++) {
    var hit = pool.filter(function (x) { return sameComune(NODES[x], t, keys[k]); });
    if (hit.length) return hit.sort(byName)[0];
  }
  var pri = ownPath(id).primary[year];
  if (pri) return pri;
  var same = universe(year).list.filter(function (n) { return sameComune(n, t, 'cat'); })[0];
  return same ? same.id : null;
}

/* ─── moving a region or province across years ─── */
var REGION_GROUPS = [
  ["Trentino-Alto Adige/Südtirol", 'Venezia Tridentina', 'Trentino-Alto Adige'],
  ['Friuli-Venezia Giulia', 'Venezia Giulia', 'Venezia Giulia e Zara'],
  ['Emilia-Romagna', 'Emilia'],
  ['Calabria', 'Calabrie'],
  ['Puglia', 'Puglie'],
  ['Basilicata', 'Lucania'],
  ['Abruzzi e Molise', 'Abruzzi'],
  ['Lazio', 'Lazio (Roma)']
];
function dominant(list, year, keyFn) {
  return mostCommon(list.map(function (n) { var c = counterpart(n.id, year); return c ? keyFn(NODES[c]) : ''; }));
}
function mapRegion(reg, from, to) {
  var u = universe(to);
  if (u.byReg.has(reg)) return reg;
  var want = norm(reg);
  for (var i = 0; i < REGION_GROUPS.length; i++) {
    if (!REGION_GROUPS[i].some(function (x) { return norm(x) === want; })) continue;
    var names = REGION_GROUPS[i].map(norm);
    var hit = u.regions.filter(function (r) { return names.indexOf(norm(r)) >= 0; })[0];
    if (hit) return hit;
  }
  var tries = from ? [from] : YEARS;
  for (var j = 0; j < tries.length; j++) {
    var list = universe(tries[j]).byReg.get(reg);
    if (list) return dominant(list, to, regOf) || null;
  }
  return null;
}
function mapProvince(sig, from, to) {
  var p = provInfo(to, sig);
  if (p) return { sig: p.sigla };
  var info = provInfo(from, sig), reg = info ? mapRegion(info.region, from, to) : null;
  return reg ? { reg: reg } : null;
}
/* where a click on year `to` leads from the current view */
function transition(view, to) {
  var from = view.y;
  if (view.type === 'italy') return { href: hrefItaly(to, view.tab) };
  if (view.type === 'region') {
    var r = mapRegion(view.reg, from, to);
    if (!r) return { href: hrefItaly(to), note: view.reg + ' has no counterpart on ' + yearTitle(to) + ' boundaries.' };
    return { href: hrefRegion(to, r, view.tab), note: r !== view.reg ? view.reg + ' → ' + r + ' on ' + yearTitle(to) + ' boundaries' : '' };
  }
  if (view.type === 'province') {
    var m = mapProvince(view.sig, from, to), label = (provInfo(from, view.sig) || {}).name || view.sig;
    if (!m) return { href: hrefItaly(to, 'provinces'), note: 'The province of ' + label + ' has no counterpart on ' + yearTitle(to) + ' boundaries.' };
    if (m.reg) return { href: hrefRegion(to, m.reg), note: 'No province of ' + label + ' on ' + yearTitle(to) + ' boundaries: showing ' + m.reg };
    return { href: hrefProv(to, m.sig) };
  }
  if (view.type === 'comune') {
    var cp = counterpart(view.id, to);
    if (!cp) return { href: hrefItaly(to, 'municipalities'), note: nameOf(NODES[view.id]) + ' has no linked record on ' + yearTitle(to) + ' boundaries.' };
    var a = NODES[view.id], b = NODES[cp];
    return { href: hrefNode(b), note: norm(a.name) !== norm(b.name) ? nameOf(a) + ' → ' + nameOf(b) + ' on ' + yearTitle(to) + ' boundaries' : '' };
  }
  return { href: hrefItaly(to) };
}

/* ═════════════ official ISTAT links ═════════════ */
var ISTAT = META.istat_links || {};
var PFUN = ISTAT.pfun_by_kind || { ES: 98, CS: 100, CE: 103, CD: 104, AP: 105 };
var PORTAL = ISTAT.portal || 'https://situas.istat.it/';
var API_BASE = 'https://situas-servizi.istat.it/publish/reportspooljson';
var EBIBLIO = ISTAT.ebiblio || 'https://ebiblio.istat.it/';
function safeUrl(u) { return /^https?:\/\//i.test(String(u || '')) ? String(u) : ''; }
function ext(url, label, cls, aria) {
  var u = safeUrl(url);
  return u ? '<a class="' + (cls || 'ext') + '" href="' + esc(u) + '" target="_blank" rel="noopener"' + (aria ? ' aria-label="' + esc(aria) + '"' : '') + '>' + label + ' <span aria-hidden="true">↗</span></a>' : '';
}
function eventUrl(date, kind) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date || '')), f = PFUN[kind];
  if (!m || !f) return '';
  var d = m[3] + '/' + m[2] + '/' + m[1];
  return API_BASE + '?pfun=' + f + '&pdatada=' + d + '&pdataa=' + d;
}
function rosterLink(y) {
  return ext(byYearMeta(y).situas_url, 'Official ISTAT roster (' + esc(boundaryDate(y)) + ')');
}
function istatModalHTML() {
  function row(title, sub, url, label) {
    return '<div class="dl-row"><div class="t">' + esc(title) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div><div class="a">' + ext(url, label || 'Verify live on istat.it', 'ext', (label || 'Verify live on istat.it') + ': ' + title) + '</div></div>';
  }
  var regs = ISTAT.registries || [];
  return '<section class="dl-group"><h3>ISTAT SITUAS</h3>' +
    row('Official interactive portal', 'Sistema Informativo Territoriale delle Unità Amministrative e Statistiche', PORTAL, 'situas.istat.it') + '</section>' +
    '<section class="dl-group"><h3>Live government feeds</h3><p>Each link queries <code>situas-servizi.istat.it</code> directly and returns the official records as JSON.</p>' +
    (regs.length ? regs.map(function (r) { return row((r.code ? r.code + ' · ' : '') + (r.title || ''), r.subtitle, r.url); }).join('') : '<p>The registry list is not included in this data build.</p>') + '</section>' +
    '<section class="dl-group"><h3>Historical references</h3>' +
    row('ISTAT Historical Digital Library', 'The census and cadastre volumes', EBIBLIO, 'ebiblio.istat.it') +
    row('ANPR historical municipal registry', 'italia/anpr', ISTAT.anpr || 'https://github.com/italia/anpr', 'Open registry') + '</section>';
}

/* ═════════════ boundary signs ═════════════ */
var SIGN_ORDER = ['unchanged', 'merged', 'split', 'prov_shift', 'renamed', 'territory', 'treaty'];
var SIGNS = {
  unchanged: { label: 'Unchanged', tip: 'Constant 1:1 boundaries, 1921–1950', color: '--s-unchanged',
    path: '<circle cx="8" cy="8" r="3.6" fill="currentColor" stroke="none"/>' },
  merged: { label: 'Merged', tip: 'Historical comuni aggregated (many → 1)', color: '--s-merged',
    path: '<circle cx="8" cy="8" r="6"/><path d="M8 4.6v6.8M4.6 8h6.8"/>' },
  split: { label: 'Split / 1929 maxi-comune', tip: 'On 1950 boundaries: merged in 1928–29 and reconstituted by 1950. On earlier boundaries: linked to a record at another date that must be divided among several municipalities', color: '--s-split',
    path: '<circle cx="8" cy="8" r="6"/><path d="M3.8 12.2l8.4-8.4"/>' },
  prov_shift: { label: 'Province shift', tip: 'Reassigned to another province', color: '--s-prov',
    path: '<path d="M2 5.5h11M10 2.8l3 2.7-3 2.7M14 10.5H3M6 7.8l-3 2.7 3 2.7"/>' },
  renamed: { label: 'Renamed', tip: 'Official ISTAT change of denomination', color: '--s-renamed',
    path: '<path d="M3 13l.7-3L10.6 3.1a1.6 1.6 0 012.3 2.3L6 12.3 3 13zM9.4 4.4l2.2 2.2"/>' },
  territory: { label: 'Territory transfer', tip: 'Partial transfer of territory (frazioni) between comuni', color: '--s-territory',
    path: '<path d="M2 8h2.2M6.2 8h2.2M10.4 8h3M10.8 4.6L14 8l-3.2 3.4"/>' },
  treaty: { label: '1947 Peace Treaty', tip: 'Boundary affected by the 1947 international Peace Treaty', color: '--s-territory',
    path: '<path d="M4 14V2.5M4 3.2h8.6l-2.2 3 2.2 3H4"/>' }
};
var SIGN_PAINT = 'fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"';
function signIcon(k, noTip) {
  var s = SIGNS[k];
  if (!s) return '';
  return '<span class="sign sg-' + k + '"' + (noTip ? ' aria-hidden="true"' : ' data-tip="' + esc(s.label + ' — ' + s.tip) + '" tabindex="0" role="img" aria-label="' + esc(s.label) + '"') +
    '><svg viewBox="0 0 16 16" ' + SIGN_PAINT + '>' + s.path + '</svg></span>';
}
function signsOf(n) {
  var s = (n.panel && n.panel.signs) || vals(n).signs;
  if (!Array.isArray(s)) return [];
  return SIGN_ORDER.filter(function (k) { return s.indexOf(k) >= 0; });
}
function signsCell(n) {
  var s = signsOf(n);
  return s.length ? '<span class="signs">' + s.map(function (k) { return signIcon(k); }).join('') + '</span>' : DASH;
}
function signList() {
  return '<ul>' + SIGN_ORDER.map(function (k) { return '<li>' + signIcon(k, true) + '<span><strong>' + esc(SIGNS[k].label) + '</strong> · ' + esc(SIGNS[k].tip) + '</span></li>'; }).join('') + '</ul>';
}
function legendHTML() { return '<details class="legend"><summary>Key to boundary signs</summary>' + signList() + '</details>'; }

/* ═════════════ harmonized panel ═════════════ */
function indTotal(v) {
  var t = num(v.tot_w);
  if (t !== null) return t;
  var a = num(v.ind_w), b = num(v.comm_w);
  return a === null || b === null ? null : a + b;
}
/* every record's variables on its own year's boundaries */
function panelOf(n) {
  if (n.panel) return n.panel;
  var v = vals(n);
  if (n.yr === 1950) return v;
  if (n.yr === 1921) return { pop21: v.pop_tot, pop21_f: v.pop_f, analf21: v.analf, signs: v.signs };
  if (n.yr === 1927) return { ind27: indTotal(v), signs: v.signs };
  return { agr29: v.agr_w, firms29: v.agr_firms, signs: v.signs };
}
var VAR_YEAR = { pop21: 1921, pop21_f: 1921, analf21: 1921, ind27: 1927, agr29: 1929, firms29: 1929 };
var VARS = Object.keys(VAR_YEAR);
function isAgri(k) { return k === 'agr29' || k === 'firms29'; }
/* strict value first, weighted otherwise */
function shown(p, k) {
  var s = num(p[k]);
  if (s !== null) return { v: s, w: false };
  var w = num(p[k + '_w']);
  return w === null ? null : { v: w, w: true };
}
/* territory totals: agriculture uses the series that includes weighted allocations */
function forTotal(p, k) {
  var a = num(p[isAgri(k) ? k + '_w' : k]);
  return a !== null ? a : num(p[isAgri(k) ? k : k + '_w']);
}

/* ═════════════ aggregation ═════════════ */
var PARTIAL_LIMIT = 0.02;
function aggregate(list) {
  var a = { n: list.length, sum: {}, count: {}, weighted: {}, signs: {}, changed: 0, litNum: 0, litDen: 0 };
  VARS.forEach(function (k) { a.sum[k] = null; a.count[k] = 0; a.weighted[k] = 0; });
  SIGN_ORDER.forEach(function (k) { a.signs[k] = 0; });
  list.forEach(function (n) {
    var p = panelOf(n);
    VARS.forEach(function (k) {
      var x = forTotal(p, k);
      if (x !== null) { a.sum[k] = (a.sum[k] || 0) + x; a.count[k]++; if (num(p[k]) === null) a.weighted[k]++; }
    });
    var pop = forTotal(p, 'pop21'), q = forTotal(p, 'analf21');
    if (pop !== null && q !== null) { a.litDen += pop; a.litNum += q; }
    var s = signsOf(n);
    s.forEach(function (k) { a.signs[k]++; });
    if (s.some(function (k) { return k !== 'unchanged'; })) a.changed++;
  });
  a.illit = a.litDen ? a.litNum / a.litDen : null;
  return a;
}
function aggValue(agg, key) {
  var v = agg.sum[key];
  if (v === null) return DASH;
  var missing = agg.n - agg.count[key];
  return NF0.format(v) + (missing > agg.n * PARTIAL_LIMIT ? '<span class="partial" data-tip="' + esc('Partial total: ' + agg.count[key] + ' of ' + agg.n + ' municipalities have a value') + '" tabindex="0">*</span>' : '');
}
/* record counts for a territory: published summaries first, otherwise traced from the lineage */
function censusCounts(Y, summary, list) {
  if (summary && YEARS.every(function (y) { return num(summary['n' + shortY(y)]) !== null; })) {
    return YEARS.map(function (y) { return num(summary['n' + shortY(y)]); });
  }
  var sets = YEARS.map(function () { return new Set(); });
  list.forEach(function (n) { connected(n.id).forEach(function (id) { var i = YEARS.indexOf(NODES[id].yr); if (i >= 0 && NODES[id].yr !== Y) sets[i].add(id); }); });
  return YEARS.map(function (y, i) { return y === Y ? list.length : sets[i].size; });
}

/* ═════════════ four-date switcher ═════════════ */
/* connectors point toward the active year; 1950 never feeds an earlier year */
function flowKind(i, Y) {
  if (i + 1 <= YEARS.indexOf(Y)) return 'fwd';
  return YEARS[i + 1] === 1950 ? 'none' : 'bwd';
}
function progressHTML(counts, view, unit) {
  var Y = view.y;
  var h = '<div class="progress" role="tablist" aria-label="Active boundary year">';
  YEARS.forEach(function (y, i) {
    if (i) {
      var d = counts[i] - counts[i - 1], kind = flowKind(i - 1, Y);
      var tip = kind === 'fwd' ? YEARS[i - 1] + ' data flows forward toward ' + Y : kind === 'bwd' ? y + ' data flows backward toward ' + Y : 'No census data flows from 1950 into ' + Y;
      h += '<div class="flow flow-' + kind + '" role="presentation" data-tip="' + esc(tip) + '"><span class="line" aria-hidden="true"></span><span class="delta">' + (d > 0 ? '+' : d < 0 ? '−' : '±') + NF0.format(Math.abs(d)) + '</span></div>';
    }
    var t = transition(view, y), on = y === Y;
    h += '<a class="pstep' + (on ? ' active' : '') + '" role="tab" aria-selected="' + on + '" data-year="' + y + '" href="' + esc(on ? (view.href || t.href) : t.href) + '"' + (t.note && !on ? ' data-note="' + esc(t.note) + '"' : '') + '>' +
      '<span class="yr">' + yearTitle(y) + '</span><span class="lbl">' + YEAR_LABEL[y] + '</span><span class="cnt">' + NF0.format(counts[i] || 0) + '</span>' +
      '<span class="state">' + (on ? 'Active boundaries' : '') + '</span></a>';
  });
  var link = rosterLink(Y);
  return '<section class="switcher" aria-label="Boundary year switcher">' + h + '</div>' +
    '<p class="switcher-foot"><span>' + esc(unit || 'Select a date to redraw the atlas on its boundaries.') + '</span>' + link + '</p></section>';
}

/* ═════════════ sortable, filterable, paginated table ═════════════ */
var tableState = {};
function sortRows(rows, col, dir) {
  var keyed = rows.map(function (r, i) { return { r: r, i: i, k: col.sort(r) }; });
  keyed.sort(function (a, b) {
    var x = a.k, y = b.k, xn = x === null || x === undefined || x === '', yn = y === null || y === undefined || y === '';
    if (xn || yn) return xn && yn ? a.i - b.i : (xn ? 1 : -1); /* blanks always last */
    var c = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y));
    return c * dir || a.i - b.i;
  });
  return keyed.map(function (o) { return o.r; });
}
function filteredRows(cfg, st) {
  var q = norm(st.q), rows = cfg.rows;
  if (q) {
    var words = q.split(' ');
    rows = rows.filter(function (r) { var hay = cfg.haystack(r); return words.every(function (w) { return hay.indexOf(w) >= 0; }); });
  }
  if (cfg.signsOfRow && st.signs.length) {
    rows = rows.filter(function (r) { var s = cfg.signsOfRow(r); return st.signs.some(function (k) { return s.indexOf(k) >= 0; }); });
  }
  if (st.sort !== null) {
    var col = cfg.columns.filter(function (c) { return c.id === st.sort; })[0];
    if (col) rows = sortRows(rows, col, st.dir);
  }
  return rows;
}
function mountTable(host, cfg) {
  var st = tableState[cfg.key] || (tableState[cfg.key] = { q: '', signs: [], sort: null, dir: 1, page: 0 });
  var chips = '';
  if (cfg.signsOfRow) {
    var counts = {};
    cfg.rows.forEach(function (r) { cfg.signsOfRow(r).forEach(function (k) { counts[k] = (counts[k] || 0) + 1; }); });
    chips = '<div class="chips" role="group" aria-label="Filter by boundary sign">' + SIGN_ORDER.filter(function (k) { return counts[k]; }).map(function (k) {
      return '<button type="button" class="chip" data-sign="' + k + '" aria-pressed="' + (st.signs.indexOf(k) >= 0) + '">' + signIcon(k, true) +
        esc(k === 'split' ? 'Split' : k === 'treaty' ? 'Treaty' : SIGNS[k].label) + ' <em>' + NF0.format(counts[k]) + '</em></button>';
    }).join('') + '</div>';
  }
  var filterable = cfg.rows.length > 8;
  host.innerHTML = (filterable ? '<div class="toolbar"><input type="search" class="tfilter" placeholder="' + esc(cfg.placeholder || 'Filter rows') + '" aria-label="Filter table" value="' + esc(st.q) + '">' + chips + '<span class="result-count" aria-live="polite"></span></div>' : '') +
    '<div class="table-card"><div class="table-scroll"><table class="data"><caption class="sr-only">' + esc(cfg.caption) + '</caption><thead></thead><tbody></tbody><tfoot></tfoot></table></div></div>' +
    '<div class="pager"></div>';
  var thead = host.querySelector('thead'), tbody = host.querySelector('tbody'), tfoot = host.querySelector('tfoot'),
    pager = host.querySelector('.pager'), counter = host.querySelector('.result-count');
  var current = [];

  function renderHead() {
    thead.innerHTML = '<tr>' + cfg.columns.map(function (c) {
      var sorted = st.sort === c.id;
      var label = c.label + (sorted ? (st.dir > 0 ? ' ↑' : ' ↓') : '') + (c.sub ? '<span class="sub">' + c.sub + '</span>' : '');
      return '<th scope="col" class="' + (c.numeric ? 'r' : '') + '"' + (sorted ? ' aria-sort="' + (st.dir > 0 ? 'ascending' : 'descending') + '"' : '') + '>' +
        (c.sort ? '<button type="button" data-sort="' + c.id + '" title="Sort">' + label + '</button>' : label) + '</th>';
    }).join('') + '</tr>';
  }
  function renderBody() {
    current = filteredRows(cfg, st);
    var pages = Math.max(1, Math.ceil(current.length / PAGE_SIZE));
    st.page = Math.min(st.page, pages - 1);
    var slice = current.slice(st.page * PAGE_SIZE, (st.page + 1) * PAGE_SIZE);
    tbody.innerHTML = slice.length ? slice.map(function (r) {
      var href = cfg.rowHref ? cfg.rowHref(r) : '';
      return '<tr' + (href ? ' class="click" data-href="' + esc(href) + '"' : '') + '>' + cfg.columns.map(function (c) {
        return '<td class="' + (c.numeric ? 'r' : '') + '">' + c.html(r) + '</td>';
      }).join('') + '</tr>';
    }).join('') : '<tr><td colspan="' + cfg.columns.length + '" class="empty">No rows match this filter.</td></tr>';
    tfoot.innerHTML = cfg.footer && current.length > 1 ? cfg.footer(current) : '';
    if (counter) counter.textContent = current.length === cfg.rows.length ? plural(cfg.rows.length, 'row') : NF0.format(current.length) + ' of ' + plural(cfg.rows.length, 'row');
    pager.innerHTML = pages > 1 ? '<span>' + NF0.format(st.page * PAGE_SIZE + 1) + '–' + NF0.format(Math.min(current.length, (st.page + 1) * PAGE_SIZE)) + ' of ' + NF0.format(current.length) + '</span>' +
      '<button type="button" class="btn btn-sm" data-page="first"' + (st.page === 0 ? ' disabled' : '') + ' aria-label="First page">«</button>' +
      '<button type="button" class="btn btn-sm" data-page="prev"' + (st.page === 0 ? ' disabled' : '') + '>‹ Previous</button>' +
      '<span>Page ' + (st.page + 1) + ' / ' + pages + '</span>' +
      '<button type="button" class="btn btn-sm" data-page="next"' + (st.page >= pages - 1 ? ' disabled' : '') + '>Next ›</button>' +
      '<button type="button" class="btn btn-sm" data-page="last"' + (st.page >= pages - 1 ? ' disabled' : '') + ' aria-label="Last page">»</button>' : '';
  }
  renderHead(); renderBody();

  var input = host.querySelector('.tfilter'), timer = 0;
  if (input) input.addEventListener('input', function () {
    clearTimeout(timer);
    timer = setTimeout(function () { st.q = input.value; st.page = 0; renderBody(); }, 110);
  });
  /* assigned, not added: a host is re-used when a view re-mounts its table */
  host.onclick = function (ev) {
    var b = ev.target.closest('[data-sort]');
    if (b) {
      var id = b.getAttribute('data-sort'), col = cfg.columns.filter(function (c) { return c.id === id; })[0];
      var first = col.numeric ? -1 : 1;
      if (st.sort !== id) { st.sort = id; st.dir = first; }
      else if (st.dir === first) st.dir = -first;
      else { st.sort = null; st.dir = 1; }
      st.page = 0; renderHead(); renderBody();
      var again = thead.querySelector('[data-sort="' + id + '"]');
      if (again) again.focus({ preventScroll: true });
      return;
    }
    var chip = ev.target.closest('[data-sign]');
    if (chip && chip.classList.contains('chip')) {
      var k = chip.getAttribute('data-sign'), at = st.signs.indexOf(k);
      if (at >= 0) st.signs.splice(at, 1); else st.signs.push(k);
      chip.setAttribute('aria-pressed', String(at < 0));
      st.page = 0; renderBody(); return;
    }
    var pg = ev.target.closest('[data-page]');
    if (pg) {
      var act = pg.getAttribute('data-page');
      st.page = act === 'first' ? 0 : act === 'last' ? 1e9 : st.page + (act === 'next' ? 1 : -1);
      renderBody();
      if (host.getBoundingClientRect().top < 0) host.scrollIntoView({ block: 'start' });
      return;
    }
    if (ev.target.closest('a,button,[data-tip]')) return;
    var tr = ev.target.closest('tr[data-href]');
    if (tr && !String(window.getSelection())) location.hash = tr.getAttribute('data-href');
  };
  return {
    exportData: function () {
      var rows = filteredRows(cfg, st);
      return { filename: cfg.exportName, header: cfg.csvHeader, rows: rows.map(cfg.csvRow) };
    }
  };
}
/* ─── municipality table ─── */
var hayCache = new Map();
function hayOf(n) {
  var h = hayCache.get(n.id);
  if (h === undefined) {
    h = norm([nameOf(n), vals(n).name50, n.code, n.cat, provName(n), provOf(n)].join(' '));
    hayCache.set(n.id, h);
  }
  return h;
}
function weightedTip(S, Y) {
  if (Y !== 1950 && S < Y) return 'split forward from ' + S + ' to ' + Y + ' boundaries in proportion to ' + (Y === 1927 ? '1927 industry + commerce workers' : '1931 population');
  if (Y !== 1950 && S > Y) return 'allocated backward from ' + S + ' to ' + Y + ' boundaries by 1921 population share';
  return 'a share allocation on 1950 boundaries';
}
function wtag(v, k, Y) {
  return '<span class="wtag" tabindex="0" data-tip="' + esc('Weighted (' + NF2.format(v) + '): ' + weightedTip(VAR_YEAR[k], Y) + (Y === 1950 && isAgri(k) ? ' (1929 maxi-comune, 1921 population)' : '') + '.') + '">w</span>';
}
function panelCell(n, k) {
  var x = shown(panelOf(n), k);
  return x ? NF0.format(x.v) + (x.w ? wtag(x.v, k, n.yr) : '') : DASH;
}
/* "1921 ●" when native, "1921 → 27" when carried to another year's boundaries */
function dirLabel(S, Y) {
  return S === Y ? '<span class="dir native">' + S + ' ●</span>' : '<span class="dir">' + S + ' → ' + shortY(Y) + '</span>';
}
function sourceNode(tid, yr) {
  var p = ownPath(tid), pri = p.primary[yr];
  if (pri && vals(NODES[pri]).crop_pdf) return pri;
  var pool = p.own[yr].concat(p.all[yr]);
  for (var i = 0; i < pool.length; i++) if (vals(NODES[pool[i]]).crop_pdf) return pool[i];
  return null;
}
function sourceLinks(n) {
  return '<span class="srcs">' + [1921, 1927, 1929].map(function (y) {
    var id = sourceNode(n.id, y), short = shortY(y);
    if (!id) return '<button type="button" class="src" disabled aria-label="No ' + y + ' scan">' + short + '</button>';
    var v = vals(NODES[id]);
    return '<button type="button" class="src" data-src="' + esc(id) + '" data-ctx="' + esc(n.id) + '" title="' + esc(y + ' · ' + nameOf(NODES[id]) + (v.crop_page ? ' · cropped scan p. ' + v.crop_page : '')) + '">' + short + '</button>';
  }).join('') + '</span>';
}
var CSV50_HEADER = ['istat_1950', 'cod_catasto', 'municipality', 'comune_matchable_50', 'region', 'province', 'sigla',
  'popres_1921_tot', 'popres_1921_f', 'analfabeti_1921', 'ind_workers_1927', 'agri_workers_1929', 'agri_workers_1929_weighted',
  'Agri_firms_1929', 'Agri_firms_1929_weighted', 'agri_famiglie_1931', 'agri_template_1929', 'Structural_change', 'Origin_name', 'Date_change', 'data_provenance', 'boundary_signs'];
function csv50Row(n) {
  var v = vals(n);
  return [n.code, n.cat, nameOf(n), v.name50, n.reg, provName(n), provOf(n), v.pop21, v.pop21_f, v.analf21, v.ind27, v.agr29, v.agr29_w,
    v.firms29, v.firms29_w, v.fam31, v.tmpl29, v.struct_chg, v.origin, v.date_chg, v.prov_tag, signsOf(n).join('|')];
}
var PANEL_CSV = [['pop21', 'popres_1921_tot'], ['pop21_f', 'popres_1921_f'], ['analf21', 'analfabeti_1921'], ['ind27', 'ind_workers_1927'], ['agr29', 'agri_workers_1929'], ['firms29', 'Agri_firms_1929']];
var CSVY_HEADER = ['boundary_year', 'istat_code', 'cod_catasto', 'municipality', 'region_in_boundary_year', 'province', 'sigla'].concat(
  PANEL_CSV.reduce(function (a, c) { return a.concat([c[1], c[1] + '_weighted']); }, []), ['boundary_signs']);
function csvYRow(n) {
  var p = panelOf(n);
  return [n.yr, n.code, n.cat, nameOf(n), regOf(n), provName(n), provOf(n)].concat(
    PANEL_CSV.reduce(function (a, c) { return a.concat([p[c[0]], p[c[0] + '_w']]); }, []), [signsOf(n).join('|')]);
}
function csvHeaderFor(Y) { return Y === 1950 ? CSV50_HEADER : CSVY_HEADER; }
function csvRowFor(Y) { return Y === 1950 ? csv50Row : csvYRow; }

function municipalityTable(host, key, Y, rows, showProv, exportName, caption) {
  function nv(k) { return function (n) { var x = shown(panelOf(n), k); return x ? x.v : null; }; }
  function col(id, label, k, extra) {
    return { id: id, label: label, sub: dirLabel(VAR_YEAR[k], Y), numeric: true, sort: nv(k),
      html: function (n) { return panelCell(n, k) + (extra ? extra(n) : ''); } };
  }
  var columns = [
    { id: 'name', label: 'Municipality', sort: nameOf,
      html: function (n) { return '<a class="name" href="' + hrefNode(n) + '">' + esc(nameOf(n)) + '</a><span class="code">' + esc(n.code) + (showProv ? ' · ' + esc(provOf(n)) : '') + '</span>'; } },
    { id: 'signs', label: 'Boundary signs', sort: function (n) { return signsOf(n).filter(function (k) { return k !== 'unchanged'; }).length; }, html: signsCell },
    col('pop', 'Pop. &gt;6', 'pop21'),
    col('popf', 'Female', 'pop21_f'),
    col('analf', 'Illiterates', 'analf21', function (n) {
      var p = panelOf(n), a = shown(p, 'analf21'), b = shown(p, 'pop21'), r = a && b ? ratio(a.v, b.v) : null;
      return r === null ? '' : '<span class="pct">' + pctText(r) + '</span>';
    }),
    col('ind', 'Ind. &amp; Comm.', 'ind27'),
    col('agr', 'Agri. Workers', 'agr29'),
    col('firms', 'Agri. Firms', 'firms29'),
    { id: 'src', label: 'Sources', sub: '<span class="dir">scans</span>', html: sourceLinks }
  ];
  return mountTable(host, {
    key: key, rows: rows, columns: columns, caption: caption, exportName: exportName,
    placeholder: showProv ? 'Filter by name, code or province' : 'Filter by name or code',
    haystack: hayOf, signsOfRow: signsOf, rowHref: hrefNode,
    csvHeader: csvHeaderFor(Y), csvRow: csvRowFor(Y),
    footer: function (list) {
      var a = aggregate(list);
      return '<tr><td>Total<span class="code">' + plural(list.length, 'municipality', 'municipalities') + '</span></td><td></td>' +
        VARS.map(function (k) { return '<td class="r">' + aggValue(a, k) + (k === 'analf21' && a.illit !== null ? '<span class="pct">' + pctText(a.illit) + '</span>' : '') + '</td>'; }).join('') + '<td></td></tr>';
    }
  });
}

/* ─── region / province summary table ─── */
function summaryRow(Y, kind, id, name, sub, list, summary, href) {
  return { year: Y, kind: kind, id: id, name: name, sub: sub, list: list, summary: summary, agg: aggregate(list), href: href };
}
function rowCounts(r) { return r.counts || (r.counts = censusCounts(r.year, r.summary, r.list)); }
var rowCache = {};
function regionRows(Y) {
  var key = Y + ':reg', u = universe(Y);
  return rowCache[key] || (rowCache[key] = u.regions.map(function (r) {
    var provs = u.provs.filter(function (p) { return p.region === r; });
    return summaryRow(Y, 'region', r, r, plural(provs.length, 'province'), u.byReg.get(r) || [], u.regSum.get(r), hrefRegion(Y, r));
  }));
}
/* provinces of the whole country, or the part of each province lying in one region */
function provinceRows(Y, region) {
  var key = Y + ':prov:' + (region === null ? '*' : region), u = universe(Y);
  if (rowCache[key]) return rowCache[key];
  var pool = u.provs;
  if (region !== null) {
    var present = new Set((u.byReg.get(region) || []).map(function (n) { return provKey(provOf(n)); }));
    pool = pool.filter(function (p) { return p.region === region || present.has(provKey(p.sigla)); });
  }
  return (rowCache[key] = pool.map(function (p) {
    var s = p.sigla, list = provRows(Y, s), whole = list.length;
    if (region !== null) list = list.filter(function (n) { return regOf(n) === region; });
    return summaryRow(Y, 'province', s, p.name, s + (region === null ? ' · ' + p.region : ''), list, list.length === whole ? u.provSum.get(s) : null, hrefProv(Y, s));
  }).filter(function (r) { return r.list.length; }));
}
function changeCell(a) {
  return NF0.format(a.changed) + ' <span class="of">/ ' + NF0.format(a.n) + '</span><span class="pct">' + (a.n ? pctText(a.changed / a.n, 0) : '') + '</span>';
}
function summaryTable(host, key, Y, rows, label, exportName) {
  function col(id, text, k) {
    return { id: id, label: text, sub: dirLabel(VAR_YEAR[k], Y), numeric: true, sort: function (r) { return r.agg.sum[k]; },
      html: function (r) { return aggValue(r.agg, k) + (k === 'analf21' && r.agg.illit !== null ? '<span class="pct">' + pctText(r.agg.illit) + '</span>' : ''); } };
  }
  var columns = [
    { id: 'name', label: label, sort: function (r) { return r.name; },
      html: function (r) { return '<a class="name" href="' + r.href + '">' + esc(r.name) + '</a><span class="code">' + esc(r.sub) + '</span>'; } },
    { id: 'n', label: 'Comuni', sub: '<span class="dir">' + yearTitle(Y) + '</span>', numeric: true, sort: function (r) { return r.agg.n; }, html: function (r) { return NF0.format(r.agg.n); } },
    { id: 'changes', label: 'Boundary changes', numeric: true, sort: function (r) { return r.agg.n ? r.agg.changed / r.agg.n : null; }, html: function (r) { return changeCell(r.agg); } },
    col('pop', 'Pop. &gt;6', 'pop21'),
    col('popf', 'Female', 'pop21_f'),
    col('analf', 'Illiterates', 'analf21'),
    col('ind', 'Ind. &amp; Comm.', 'ind27'),
    col('agr', 'Agri. Workers', 'agr29'),
    col('firms', 'Agri. Firms', 'firms29')
  ];
  columns[5].sort = function (r) { return r.agg.illit; };
  return mountTable(host, {
    key: key, rows: rows, columns: columns, caption: label + ' summary on ' + yearTitle(Y) + ' boundaries', exportName: exportName,
    placeholder: 'Filter by name', haystack: function (r) { return norm(r.name + ' ' + r.sub); },
    rowHref: function (r) { return r.href; },
    csvHeader: ['boundary_year', label.toLowerCase(), label === 'Province' ? 'sigla' : 'provinces', 'comuni_1921', 'comuni_1927', 'comuni_1929', 'comuni_1950', 'comuni_with_boundary_changes'].concat(
      VARS.reduce(function (acc, k) { return acc.concat([k + '_sum', k + '_n_nonmissing', k + '_n_weighted']); }, []),
      SIGN_ORDER.map(function (k) { return 'sign_' + k; })),
    csvRow: function (r) {
      return [Y, r.name, r.kind === 'province' ? r.id : universe(Y).provs.filter(function (p) { return p.region === r.id; }).length].concat(rowCounts(r), [r.agg.changed],
        VARS.reduce(function (acc, k) { var s = r.agg.sum[k]; return acc.concat([s === null ? null : Math.round(s * 100) / 100, r.agg.count[k], r.agg.weighted[k]]); }, []),
        SIGN_ORDER.map(function (k) { return r.agg.signs[k]; }));
    },
    footer: function (list) {
      var all = [];
      list.forEach(function (r) { all = all.concat(r.list); });
      var a = aggregate(all);
      return '<tr><td>Total<span class="code">' + plural(list.length, label.toLowerCase()) + '</span></td><td class="r">' + NF0.format(a.n) + '</td><td class="r">' + changeCell(a) + '</td>' +
        VARS.map(function (k) { return '<td class="r">' + aggValue(a, k) + (k === 'analf21' && a.illit !== null ? '<span class="pct">' + pctText(a.illit) + '</span>' : '') + '</td>'; }).join('') + '</tr>';
    }
  });
}
function notesHTML(Y, muni) {
  var text = muni
    ? 'All figures are on ' + yearTitle(Y) + ' boundaries. “●” marks a census taken on these boundaries; “1927 → ' + shortY(Y) + '” marks figures carried across from another date. <span class="wtag">w</span> is a share allocation; hover it for the basis, and open a municipality for the exact formula. “—” means no value is available.'
    : 'All figures are on ' + yearTitle(Y) + ' boundaries. “Boundary changes” counts municipalities with any boundary sign other than “unchanged”. Totals include weighted allocations and skip missing values; * marks totals with more than 2% missing. The CSV export gives the coverage of every total.';
  return '<details class="legend"><summary>Notes' + (muni ? ' and key to boundary signs' : '') + '</summary><p>' + text + '</p>' + (muni ? signList() : '') + '</details>';
}

/* ═════════════ views ═════════════ */
var currentView = { exporter: null, scope: { type: 'italy', y: 1950 }, label: 'Italy' };
var viewNote = '';

function crumbs(items) {
  return '<nav class="crumbs" aria-label="Breadcrumb">' + items.map(function (it, i) {
    return (i ? '<span class="sep">/</span>' : '') + (it[1] ? '<a href="' + it[1] + '">' + esc(it[0]) + '</a>' : '<span aria-current="page">' + esc(it[0]) + '</span>');
  }).join('') + '</nav>';
}
function pageHead(title, subtitle, extra) {
  return '<div class="page-head"><h1>' + esc(title) + '</h1><p class="subtitle">' + esc(subtitle) + '</p>' +
    (viewNote ? '<p class="view-note" role="status">' + esc(viewNote) + '</p>' : '') + (extra || '') + '</div>';
}
function segmented(items) {
  return '<nav class="seg" aria-label="Table level">' + items.map(function (it) {
    return '<a href="' + it[1] + '" data-tab' + (it[2] ? ' aria-current="true"' : '') + '>' + esc(it[0]) + ' <em>' + NF0.format(it[3]) + '</em></a>';
  }).join('') + '</nav>';
}
function tableSection(title, seg) {
  return '<section class="section">' + (seg || '<h2 class="table-title">' + esc(title) + '</h2>') + '<div id="tableHost"></div><div id="tableAfter"></div></section>';
}
function boundaryText(y) { return boundaryDate(y) + ' boundaries'; }

function viewItaly(Y, tab) {
  var u = universe(Y), view = { type: 'italy', y: Y, tab: tab, href: hrefItaly(Y, tab) };
  var seg = segmented([
    ['Regions', hrefItaly(Y), tab === 'regions', u.regions.length],
    ['Provinces', hrefItaly(Y, 'provinces'), tab === 'provinces', u.provs.length],
    ['Municipalities', hrefItaly(Y, 'municipalities'), tab === 'municipalities', u.list.length]
  ]);
  var counts = YEARS.map(function (y) {
    var c = META.counts ? num(META.counts[String(y)]) : null;
    return c !== null ? c : universe(y).list.length;
  });
  $('main').innerHTML = pageHead('Italy', plural(u.list.length, 'municipality', 'municipalities') + ' · ' + boundaryText(Y)) +
    progressHTML(counts, view) + tableSection('', seg);
  var host = $('tableHost'), ctl;
  if (tab === 'municipalities') ctl = municipalityTable(host, Y + ':it:muni', Y, u.list, true, 'italy_municipalities_' + Y + '.csv', 'All municipalities');
  else if (tab === 'provinces') ctl = summaryTable(host, Y + ':it:prov', Y, provinceRows(Y, null), 'Province', 'italy_provinces_summary_' + Y + '.csv');
  else ctl = summaryTable(host, Y + ':it:reg', Y, regionRows(Y), 'Region', 'italy_regions_summary_' + Y + '.csv');
  $('tableAfter').innerHTML = notesHTML(Y, tab === 'municipalities');
  currentView = { exporter: ctl.exportData, scope: { type: 'italy', y: Y }, label: 'Italy · ' + yearTitle(Y), title: 'Italy · ' + yearTitle(Y) };
}

function slug(s) { return norm(s).replace(/ /g, '_') || 'view'; }

function viewRegion(Y, reg, tab) {
  var u = universe(Y), list = u.byReg.get(reg);
  if (!list) {
    var mapped = mapRegion(reg, null, Y);
    if (mapped && mapped !== reg) { redirect(hrefRegion(Y, mapped, tab), reg + ' → ' + mapped + ' on ' + yearTitle(Y) + ' boundaries'); return; }
    return viewNotFound(Y, 'region “' + reg + '”');
  }
  var provs = provinceRows(Y, reg), view = { type: 'region', y: Y, reg: reg, tab: tab, href: hrefRegion(Y, reg, tab) };
  var seg = segmented([
    ['Provinces', hrefRegion(Y, reg), tab !== 'municipalities', provs.length],
    ['Municipalities', hrefRegion(Y, reg, 'municipalities'), tab === 'municipalities', list.length]
  ]);
  $('main').innerHTML = crumbs([['Italy', hrefItaly(Y)], [reg]]) +
    pageHead(reg, plural(list.length, 'municipality', 'municipalities') + ' · ' + plural(provs.length, 'province') + ' · ' + boundaryText(Y)) +
    progressHTML(censusCounts(Y, u.regSum.get(reg), list), view, 'Other dates count the linked records.') + tableSection('', seg);
  var host = $('tableHost'), ctl;
  if (tab === 'municipalities') ctl = municipalityTable(host, Y + ':reg:' + reg + ':muni', Y, list, true, slug(reg) + '_municipalities_' + Y + '.csv', 'Municipalities of ' + reg);
  else ctl = summaryTable(host, Y + ':reg:' + reg + ':prov', Y, provs, 'Province', slug(reg) + '_provinces_summary_' + Y + '.csv');
  $('tableAfter').innerHTML = notesHTML(Y, tab === 'municipalities');
  currentView = { exporter: ctl.exportData, scope: { type: 'region', y: Y, reg: reg }, label: reg + ' · ' + yearTitle(Y), title: reg + ' · ' + yearTitle(Y) };
}

function viewProvince(Y, sig) {
  var u = universe(Y), p = provInfo(Y, sig), list = provRows(Y, sig);
  if (!list.length) return viewNotFound(Y, 'province “' + sig + '” on ' + yearTitle(Y) + ' boundaries');
  var name = (p && p.name) || list[0].prov_name || sig, reg = (p && p.region) || regOf(list[0]);
  var view = { type: 'province', y: Y, sig: sig, href: hrefProv(Y, sig) };
  $('main').innerHTML = crumbs([['Italy', hrefItaly(Y)], [reg, hrefRegion(Y, reg)], [name]]) +
    pageHead(name + ' (' + sig + ')', plural(list.length, 'municipality', 'municipalities') + ' · ' + boundaryText(Y)) +
    progressHTML(censusCounts(Y, u.provSum.get(sig), list), view, 'Other dates count the linked records.') + tableSection('Municipalities');
  var ctl = municipalityTable($('tableHost'), Y + ':prov:' + sig, Y, list, false, 'province_' + sig + '_municipalities_' + Y + '.csv', 'Municipalities of the province of ' + name);
  $('tableAfter').innerHTML = notesHTML(Y, true);
  currentView = { exporter: ctl.exportData, scope: { type: 'province', y: Y, sig: sig }, label: name + ' (' + sig + ') · ' + yearTitle(Y), title: name + ' · ' + yearTitle(Y) };
}

function viewNotFound(Y, what) {
  $('main').innerHTML = crumbs([['Italy', hrefItaly(Y)], ['Not found']]) + '<div class="empty"><h2>Not found</h2><p>There is no ' + esc(what) + ' in this dataset. <a href="' + hrefItaly(Y) + '">Return to Italy</a>.</p></div>';
  currentView = { exporter: null, scope: { type: 'italy', y: Y }, label: 'Italy', title: 'Not found' };
}

/* ═════════════ municipality sheet ═════════════ */
function yearOf(date) { var m = /^(\d{4})/.exec(textVal(date)); return m ? Number(m[1]) : null; }
function edgeBetween(src, dst) {
  var list = outE.get(src) || [];
  for (var i = 0; i < list.length; i++) if (EDGES[list[i]][1] === dst) return EDGES[list[i]];
  return null;
}
function listNames(ids, max) {
  var names = uniq(ids.map(function (id) { return nameOf(NODES[id]); }));
  if (names.length > max) return names.slice(0, max).join(', ') + ' and ' + (names.length - max) + ' more';
  return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0] || '';
}
function provinceSequence(tid) {
  var p = ownPath(tid), seq = [];
  YEARS.forEach(function (y) { if (p.primary[y]) seq.push(provOf(NODES[p.primary[y]])); });
  return seq.filter(function (s, i) { return s && (!i || provKey(s) !== provKey(seq[i - 1])); });
}
/* for 1921–1929 anchors: what each other date records for this territory */
function describeHistorical(t) {
  var p = ownPath(t.id);
  var parts = YEARS.filter(function (y) { return y !== t.yr; }).map(function (y) {
    var direct = p.own[y].length ? p.own[y] : (p.primary[y] ? [p.primary[y]] : []);
    if (!direct.length) return yearTitle(y) + ': no linked record';
    if (!p.own[y].length) return yearTitle(y) + ': within ' + nameOf(NODES[direct[0]]) + ' (' + provOf(NODES[direct[0]]) + ')';
    return yearTitle(y) + ': ' + (direct.length === 1 ? nameOf(NODES[direct[0]]) + ' (' + provOf(NODES[direct[0]]) + ')' : listNames(direct, 3));
  });
  return parts.join(' · ');
}
/* one plain-English sentence (plus short qualifiers) derived from the lineage graph */
function describe(t) {
  if (t.yr !== 1950) return describeHistorical(t);
  var tid = t.id, p = ownPath(tid), signs = signsOf(t), main = '';
  var maxi = p.d29.filter(isSplitSource)[0];
  var p21 = p.primary[1921] ? NODES[p.primary[1921]] : null;
  var renamedNote = false;
  if (maxi) {
    var m = NODES[maxi];
    var isHost = sameComune(m, t, 'cat') || sameComune(m, t, 'name');
    var mergedIn = ancestors(maxi);
    var count21 = 0, count27 = 0;
    mergedIn.forEach(function (id) { if (NODES[id].yr === 1921) count21++; if (NODES[id].yr === 1927) count27++; });
    var wasMerged = count21 > 1 || count27 > 1;
    var out = edgeBetween(maxi, tid), backYear = out ? yearOf(out[6]) : null;
    var siblings = (outE.get(maxi) || []).length - 1;
    var existed = p.own[1921].concat(p.own[1927]).length > 0;
    var inYear = null;
    p.own[1927].concat(p.own[1921]).forEach(function (id) {
      walk(id, 1).forEach(function (x) { var e = edgeBetween(x, maxi); if (e && p.set.has(x) && yearOf(e[6]) && yearOf(e[6]) >= 1923 && yearOf(e[6]) <= 1931) inYear = yearOf(e[6]); });
    });
    if (isHost) {
      main = (wasMerged ? 'Enlarged into a Fascist-era maxi-comune by the 1929 Catasto (Province of ' + provName(m) + ')'
        : 'Recorded with a larger territory in the 1929 Catasto (Province of ' + provName(m) + ')') +
        '; ' + plural(siblings, 'other 1950 municipality', 'other 1950 municipalities') + ' later took back or received part of it.';
    } else if (existed && wasMerged) {
      main = 'Absorbed into the Fascist-era maxi-comune ' + nameOf(m) + (inYear ? ' in ' + inYear : ' by the 1929 Catasto') + ' (Province of ' + provName(m) + '), reconstituted' +
        (provKey(provOf(m)) !== provKey(provOf(t)) ? ' in the Province of ' + provName(t) : '') + (backYear ? ' in ' + backYear : ' by 1950') + '.';
    } else {
      main = 'Part of ' + nameOf(m) + ' in the 1929 Catasto (Province of ' + provName(m) + '); a separate municipality' +
        (provKey(provOf(m)) !== provKey(provOf(t)) ? ' of the Province of ' + provName(t) : '') + (backYear ? ' from ' + backYear : ' by 1950') + '.';
    }
  } else if (p.own[1921].length > 1) {
    main = 'Aggregates ' + p.own[1921].length + ' municipalities of 1921 (' + listNames(p.own[1921], 4) + ') into one 1950 municipality.';
  } else if (p.own[1927].length > 1) {
    main = 'Aggregates ' + p.own[1927].length + ' municipalities of 1927 (' + listNames(p.own[1927], 4) + ') into one 1950 municipality.';
  } else if (signs.length === 1 && signs[0] === 'unchanged') {
    main = 'Constant 1:1 boundaries from 1921 to 1950 in the Province of ' + provName(t) + '.';
  } else if (!p.all[1921].length) {
    main = 'No 1921 predecessor is linked: the municipality appears as a separate unit after the 1921 census.';
  } else if (signs.indexOf('renamed') >= 0 && p21 && norm(p21.name) !== norm(t.name)) {
    main = 'Recorded as “' + nameOf(p21) + '” in 1921 and officially renamed ' + nameOf(t) + ' by 1950.';
    renamedNote = true;
  } else {
    main = 'Traced from 1921 to its 1950 boundaries in the Province of ' + provName(t) + '.';
  }
  var tail = [];
  var seq = provinceSequence(tid);
  if (seq.length > 1) tail.push('Province path ' + seq.join(' → ') + '.');
  if (signs.indexOf('renamed') >= 0 && !renamedNote) tail.push(p21 && norm(p21.name) !== norm(t.name) ? 'Recorded as “' + nameOf(p21) + '” in 1921.' : 'An official change of name is recorded.');
  if (signs.indexOf('territory') >= 0) tail.push('ISTAT also records a partial territory transfer.');
  if (signs.indexOf('treaty') >= 0) tail.push('Its boundaries were affected by the 1947 Peace Treaty.');
  return [main].concat(tail).join(' ');
}

/* ─── lineage diagram ─── */
var LIGHT_PAL = { surface: '#ffffff', bg: '#faf9f6', surface2: '#f5f3ee', line: '#e5e1d8', lineStrong: '#cfc9bc', ink: '#1c1b18', muted: '#6f6b61',
  '--s-unchanged': '#6b7280', '--s-merged': '#1e4d8c', '--s-split': '#b05a08', '--s-prov': '#6b3fa0', '--s-renamed': '#0f6b6b', '--s-territory': '#a61b34' };
function livePalette() {
  var cs = getComputedStyle(document.documentElement);
  function get(v, fb) { var x = cs.getPropertyValue(v).trim(); return x || fb; }
  var p = { surface: get('--surface', '#fff'), bg: get('--bg', '#faf9f6'), surface2: get('--surface-2', '#f5f3ee'), line: get('--line', '#e5e1d8'), lineStrong: get('--line-strong', '#cfc9bc'), ink: get('--ink', '#1c1b18'), muted: get('--muted', '#6f6b61') };
  ['--s-unchanged', '--s-merged', '--s-split', '--s-prov', '--s-renamed', '--s-territory'].forEach(function (k) { p[k] = get(k, LIGHT_PAL[k]); });
  return p;
}
var LW = 1100, CW = 214, GAP = (LW - 4 * CW) / 3, CH = 52, VG = 14, TOP = 50;
function colX(i) { return i * (CW + GAP); }
function keyFigure(n) {
  var v = vals(n);
  if (n.yr === 1921) return 'Pop. >6  ' + fmt(v.pop_tot);
  if (n.yr === 1927) return 'Ind. + comm.  ' + fmt(indTotal(v));
  if (n.yr === 1929) return 'Agri. workers  ' + fmt(v.agr_w);
  return 'Pop. >6 (1921)  ' + fmt(panelOf(n).pop21);
}
function clip(s, n) { return s.length > n ? s.slice(0, n - 1) + '…' : s; }
/* least-squares positions that keep order and never overlap */
function spread(want) {
  var blocks = [];
  want.forEach(function (w, i) {
    var b = { sum: w - i * (CH + VG), n: 1 };
    while (blocks.length && blocks[blocks.length - 1].sum / blocks[blocks.length - 1].n > b.sum / b.n) {
      var prev = blocks.pop(); b = { sum: prev.sum + b.sum, n: prev.n + b.n };
    }
    blocks.push(b);
  });
  var out = [], k = 0;
  blocks.forEach(function (b) { for (var j = 0; j < b.n; j++, k++) out.push(b.sum / b.n + k * (CH + VG)); });
  return out;
}
function layoutLineage(ids, eidx) {
  var cols = [[], [], [], []];
  ids.forEach(function (id) { var i = YEARS.indexOf(NODES[id].yr); if (i >= 0) cols[i].push(id); });
  cols.forEach(function (c) { c.sort(byName); });
  var nb = new Map();
  eidx.forEach(function (i) { var e = EDGES[i]; push(nb, e[0], e[1]); push(nb, e[1], e[0]); });
  function ranks() { var m = new Map(); cols.forEach(function (c) { c.forEach(function (id, j) { m.set(id, (j + .5) / c.length); }); }); return m; }
  [3, 2, 1, 0, 1, 2, 3, 2, 1, 0].forEach(function (ci) {
    var r = ranks(), key = new Map();
    cols[ci].forEach(function (id) {
      var around = (nb.get(id) || []).filter(function (x) { return r.has(x); });
      key.set(id, around.length ? around.reduce(function (s, x) { return s + r.get(x); }, 0) / around.length : r.get(id));
    });
    cols[ci].sort(function (a, b) { return key.get(a) - key.get(b) || byName(a, b); });
  });
  var rows = Math.max.apply(null, cols.map(function (c) { return c.length; }).concat([1]));
  var H = rows * (CH + VG) - VG, pos = new Map();
  cols.forEach(function (c, i) {
    var off = (H - (c.length * (CH + VG) - VG)) / 2;
    c.forEach(function (id, j) { pos.set(id, { x: colX(i), y: off + j * (CH + VG) }); });
  });
  [1, 2, 3, 2, 1, 0, 1, 2, 3].forEach(function (ci) {
    var want = cols[ci].map(function (id) {
      var around = (nb.get(id) || []).filter(function (x) { return pos.has(x); });
      return around.length ? around.reduce(function (s, x) { return s + pos.get(x).y; }, 0) / around.length : pos.get(id).y;
    });
    spread(want).forEach(function (y, j) { pos.get(cols[ci][j]).y = y; });
  });
  var min = Infinity, max = -Infinity;
  pos.forEach(function (q) { min = Math.min(min, q.y); max = Math.max(max, q.y + CH); });
  if (!pos.size) { min = 0; max = CH; }
  pos.forEach(function (q) { q.y += TOP - min; });
  return { pos: pos, h: max - min + TOP + 12, cols: cols };
}
/* what a split weight really is: a verified 1921-population share, an equal 1/n fallback, or other */
function popShare(srcId, dstId) {
  var sibs = uniq((outE.get(srcId) || []).map(function (i) { return EDGES[i][1]; }));
  var pops = sibs.map(function (s) { return num(vals(NODES[s]).pop21); });
  var mine = num(vals(NODES[dstId]).pop21);
  if (mine === null || pops.some(function (x) { return x === null; })) return null;
  var den = pops.reduce(function (s, x) { return s + x; }, 0);
  return den > 0 ? { num: mine, den: den, share: mine / den } : null;
}
function lineageSVG(t, ids, eidx, pal, forExport) {
  var Y = t.yr, iy = YEARS.indexOf(Y), path = ownPath(t.id), L = layoutLineage(ids, eidx), pos = L.pos;
  var serif = "Iowan Old Style, Palatino Linotype, Palatino, Georgia, serif", sans = "-apple-system, Segoe UI, Helvetica, Arial, sans-serif";
  var s = '';
  function txt(x, y, str, size, fill, extra) {
    return '<text x="' + x + '" y="' + y + '" font-family="' + sans + '" font-size="' + size + '" fill="' + fill + '"' + (extra || '') + '>' + esc(str) + '</text>';
  }
  YEARS.forEach(function (y, i) {
    s += '<text x="' + colX(i) + '" y="16" font-family="' + serif + '" font-size="15" font-weight="600" fill="' + (y === Y ? pal.ink : pal.muted) + '">' + yearTitle(y) + '</text>' +
      txt(colX(i), 32, YEAR_LABEL[y] + (y === Y ? ' · active boundaries' : ''), 11, y === Y ? pal.ink : pal.muted) +
      '<line x1="' + colX(i) + '" y1="40" x2="' + (colX(i) + CW) + '" y2="40" stroke="' + (y === Y ? pal.ink : pal.line) + '" stroke-width="' + (y === Y ? 2.5 : 1) + '"/>';
    if (i < 3) {
      var kind = flowKind(i, Y), gx0 = colX(i) + CW + 10, gx1 = colX(i + 1) - 10;
      s += txt((gx0 + gx1) / 2, 32, kind === 'fwd' ? '──▶' : kind === 'bwd' ? '◀──' : '· · ·', 11, pal.muted, ' text-anchor="middle"');
    }
  });
  var srcPorts = new Map(), dstPorts = new Map(), edges = eidx.filter(function (i) { return pos.has(EDGES[i][0]) && pos.has(EDGES[i][1]); });
  var py0 = {}, py1 = {};
  edges.forEach(function (i) { push(srcPorts, EDGES[i][0], i); push(dstPorts, EDGES[i][1], i); });
  function ports(map, otherEnd, store) {
    map.forEach(function (list, id) {
      list.sort(function (a, b) { return pos.get(EDGES[a][otherEnd]).y - pos.get(EDGES[b][otherEnd]).y; });
      var step = Math.min(9, (CH - 18) / Math.max(1, list.length - 1));
      list.forEach(function (i, j) { store[i] = pos.get(id).y + CH / 2 + (j - (list.length - 1) / 2) * step; });
    });
  }
  ports(srcPorts, 1, py0); ports(dstPorts, 0, py1);
  edges.sort(function (a, b) {
    function on(i) { return path.set.has(EDGES[i][0]) && path.set.has(EDGES[i][1]) ? 1 : 0; }
    return on(a) - on(b);
  });
  var pills = [];
  edges.forEach(function (i) {
    var e = EDGES[i], a = pos.get(e[0]), b = pos.get(e[1]);
    var on = path.set.has(e[0]) && path.set.has(e[1]);
    var split = (srcPorts.get(e[0]) || []).length > 1, merge = (dstPorts.get(e[1]) || []).length > 1;
    var shift = Number(e[5]) === 1, treaty = e[3] === 'border_treaty';
    var colorKey = treaty ? '--s-territory' : split ? '--s-split' : merge ? '--s-merged' : shift ? '--s-prov' : '--s-unchanged';
    var color = pal[colorKey];
    var x0 = a.x + CW, x1 = b.x, y0 = py0[i], y1 = py1[i], mx = (x0 + x1) / 2;
    s += '<path d="M' + x0 + ' ' + y0.toFixed(1) + ' C' + mx + ' ' + y0.toFixed(1) + ' ' + mx + ' ' + y1.toFixed(1) + ' ' + x1 + ' ' + y1.toFixed(1) + '" fill="none" stroke="' + color + '" stroke-width="' + (on ? 2.2 : 1.1) + '" stroke-opacity="' + (on ? 1 : .35) + '"' + (shift ? ' stroke-dasharray="6 3"' : '') + '/>';
    var forward = YEARS.indexOf(NODES[e[1]].yr) <= iy;
    var feeds = forward || NODES[e[1]].yr !== 1950; /* 1950 supplies no census data to earlier anchors */
    if (feeds) {
      var tipX = forward ? x1 : x0, tipY = forward ? y1 : y0, back = forward ? -7 : 7;
      s += '<path d="M' + tipX + ' ' + tipY.toFixed(1) + ' l' + back + ' -3.8 v7.6 z" fill="' + color + '" fill-opacity="' + (on ? 1 : .45) + '"/>';
    }
    var marks = [];
    if (treaty) marks.push('treaty'); else { if (split) marks.push('split'); if (merge) marks.push('merged'); }
    if (shift) marks.push('prov_shift');
    if (marks.length) {
      var label = '', tipText = '';
      if (Y === 1950 && split && e[2] === '1929_1950' && num(e[4]) !== null) {
        var ps = popShare(e[0], e[1]);
        var verified = ps && Math.abs(ps.share - num(e[4])) < .0006;
        label = pctText(num(e[4])) + (verified ? '' : ' wt');
        tipText = verified ? '1921 population share of the 1929 municipality' : 'Link weight (not reproducible as a 1921 population share)';
      } else if (Y !== 1950 && feeds) {
        var w = edgeWeight(e, forward ? 1 : -1);
        if (w < .9999) {
          w = exactShare(e[0], e[1], forward ? 1 : -1, w).w;
          label = pctText(w);
          tipText = 'Share of the ' + NODES[forward ? e[0] : e[1]].yr + ' record carried ' + (forward ? 'forward' : 'backward') + ' along this link';
        }
      }
      /* place the pill toward the diverging end so that sibling labels separate */
      var tt = split && !merge ? .68 : merge && !split ? .34 : .5;
      var u = 1 - tt;
      var cx = u * u * u * x0 + 3 * u * u * tt * mx + 3 * u * tt * tt * mx + tt * tt * tt * x1;
      var cy = u * u * u * y0 + 3 * u * u * tt * y0 + 3 * u * tt * tt * y1 + tt * tt * tt * y1;
      pills.push({ x: cx, y: cy, marks: marks, label: label, color: color, on: on, tip: tipText });
    }
  });
  pills.sort(function (a, b) { return a.x - b.x || b.on - a.on || a.y - b.y; });
  var placed = [], seen = {};
  pills.forEach(function (q) {
    q.w = q.marks.length * 14 + (q.label ? q.label.length * 5.9 + 4 : 0) + 8;
    var dupKey = Math.round(q.x / 6) + ':' + Math.round(q.y / 9) + ':' + q.marks.join() + q.label;
    if (seen[dupKey]) return;
    seen[dupKey] = 1;
    for (var guard = 0; guard < 40; guard++) {
      var clash = placed.filter(function (r) { return Math.abs(r.x - q.x) < (r.w + q.w) / 2 && Math.abs(r.y - q.y) < 17; })[0];
      if (!clash) break;
      q.y = clash.y + 17.5;
    }
    placed.push(q);
    s += '<g opacity="' + (q.on ? 1 : .55) + '">' + (q.tip ? '<title>' + esc(q.tip) + '</title>' : '') +
      '<rect x="' + (q.x - q.w / 2).toFixed(1) + '" y="' + (q.y - 8).toFixed(1) + '" width="' + q.w.toFixed(1) + '" height="16" rx="8" fill="' + pal.surface + '" stroke="' + q.color + '" stroke-opacity=".6"/>';
    var gx = q.x - q.w / 2 + 5;
    q.marks.forEach(function (k) {
      var c = pal[SIGNS[k].color];
      s += '<g transform="translate(' + gx.toFixed(1) + ' ' + (q.y - 6).toFixed(1) + ') scale(.75)" fill="none" stroke="' + c + '" color="' + c + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + SIGNS[k].path + '</g>';
      gx += 14;
    });
    if (q.label) s += txt((gx + 1).toFixed(1), (q.y + 3.7).toFixed(1), q.label, 10.5, pal.ink);
    s += '</g>';
  });
  var maxY = L.h;
  placed.forEach(function (q) { maxY = Math.max(maxY, q.y + 14); });
  pos.forEach(function (r, id) {
    var n = NODES[id], on = path.set.has(id), isT = id === t.id;
    var sigW = Math.max(20, provOf(n).length * 7.4 + 8);
    var hasScan = !forExport && n.yr !== 1950 && !!textVal(vals(n).crop_pdf);
    var attrs = forExport ? '' : ' class="ln-node" data-node="' + esc(id) + '" tabindex="0" role="link" aria-label="' + esc('Open ' + nameOf(n) + ', ' + n.yr) + '"';
    s += '<g opacity="' + (on ? 1 : .55) + '"><g' + attrs + '><title>' + esc(nameOf(n) + ' · ' + n.yr + ' · Province of ' + provName(n) + (forExport || isT ? '' : ' — open its sheet on ' + yearTitle(n.yr) + ' boundaries')) + '</title>' +
      '<rect class="card" x="' + r.x + '" y="' + r.y.toFixed(1) + '" width="' + CW + '" height="' + CH + '" rx="6" fill="' + (isT ? pal.surface2 : pal.surface) + '" stroke="' + (on ? pal.ink : pal.lineStrong) + '" stroke-width="' + (isT ? 2.5 : 1) + '"/>' +
      '<text x="' + (r.x + 11) + '" y="' + (r.y + 21).toFixed(1) + '" font-family="' + serif + '" font-size="14" font-weight="600" fill="' + pal.ink + '">' + esc(clip(nameOf(n), hasScan ? 21 : 25)) + '</text>' +
      '<rect x="' + (r.x + 11) + '" y="' + (r.y + 30).toFixed(1) + '" width="' + sigW + '" height="14" rx="3" fill="none" stroke="' + pal.lineStrong + '"/>' +
      txt(r.x + 11 + sigW / 2, (r.y + 40.5).toFixed(1), provOf(n), 10, pal.muted, ' text-anchor="middle"') +
      txt(r.x + CW - 11, (r.y + 41).toFixed(1), keyFigure(n), 11, pal.muted, ' text-anchor="end"') + '</g>';
    if (hasScan) {
      s += '<g class="ln-scan" data-src="' + esc(id) + '" data-ctx="' + esc(t.id) + '" tabindex="0" role="button" aria-label="' + esc('Preview cropped scan: ' + nameOf(n) + ', ' + n.yr) + '"><title>Preview cropped scan</title>' +
        '<rect x="' + (r.x + CW - 42) + '" y="' + (r.y + 7).toFixed(1) + '" width="34" height="17" rx="4" fill="' + pal.surface + '" stroke="' + pal.lineStrong + '"/>' +
        txt(r.x + CW - 25, (r.y + 19).toFixed(1), 'Scan', 10, pal.muted, ' text-anchor="middle"') + '</g>';
    }
    s += '</g>';
  });
  var H = Math.ceil(maxY + 2);
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 0 ' + (LW + 4) + ' ' + H + '"' + (forExport ? ' width="' + (LW + 4) + '" height="' + H + '"' : '') + ' role="group" aria-label="' + esc('Boundary lineage of ' + nameOf(t) + ' on ' + yearTitle(Y) + ' boundaries, 1921 to 1950') + '">' +
    (forExport ? '<rect x="-2" y="0" width="' + (LW + 4) + '" height="' + H + '" fill="' + pal.surface + '"/>' : '') + s + '</svg>';
}
/* the whole cluster, or only what feeds this municipality when the cluster is very large */
function lineageScope(t, whole) {
  var c = clusterOf(t), ids, eidx;
  if (c && c.nodes && c.nodes.length) {
    ids = c.nodes.filter(function (id) { return !!NODES[id]; });
  } else {
    ids = connected(t.id).concat([t.id]);
  }
  var total = ids.length;
  var large = total > 28;
  if (large && !whole) {
    var keep = new Set(connected(t.id)); keep.add(t.id);
    ids = ids.filter(function (id) { return keep.has(id); });
  }
  var set = new Set(ids);
  if (c && c.edges) eidx = c.edges.filter(function (i) { var e = EDGES[i]; return e && set.has(e[0]) && set.has(e[1]); });
  else { eidx = []; ids.forEach(function (id) { (outE.get(id) || []).forEach(function (i) { if (set.has(EDGES[i][1])) eidx.push(i); }); }); }
  return { ids: ids, eidx: eidx, total: total, large: large };
}

/* ─── ISTAT variations ledger ─── */
var EV_KIND = {
  ES: ['merged', 'Suppressed / merged'], CS: ['split', 'Constituted / reconstituted'], AP: ['prov_shift', 'Province shift'],
  CD: ['renamed', 'Renamed'], CE: ['territory', 'Territory transfer'], TR: ['treaty', '1947 Peace Treaty']
};
function clusterEvents(t) {
  var c = clusterOf(t);
  return ((c && c.evs) || []).filter(function (e) { var y = yearOf(e[0]); return y === null || (y >= 1921 && y <= 1950); })
    .slice().sort(function (a, b) { return String(a[0]).localeCompare(String(b[0])); });
}
function ledgerHTML(t, showAll) {
  var evs = clusterEvents(t);
  if (!evs.length) return '';
  var names = new Set([norm(t.name)]);
  ownPath(t.id).set.forEach(function (id) { var pri = ownPath(t.id).primary; var y = NODES[id].yr; if (pri[y] === id) names.add(norm(NODES[id].name)); });
  var mine = norm(t.name);
  var codes = new Set([String(t.code)]);
  function involves(e) { return norm(e[3]) === mine || norm(e[6]) === mine || codes.has(String(e[2])) || codes.has(String(e[5])); }
  var limit = 24, shown = showAll || evs.length <= limit + 4 ? evs : evs.slice(0, limit);
  function place(name, prov) {
    var has = name !== null && name !== undefined && name !== '';
    return has ? esc(name) + (prov === null || prov === undefined || prov === '' ? '' : '<span class="provb">' + esc(prov) + '</span>') : DASH;
  }
  return '<div class="ledger-head"><h3>ISTAT SITUAS variations, 1921–1950</h3>' + ext(PORTAL, 'situas.istat.it') + '</div><div class="table-card ledger"><div class="table-scroll"><table class="data"><thead><tr><th scope="col">Date</th><th scope="col">Sign</th><th scope="col">From</th><th scope="col" aria-label="to"></th><th scope="col">To</th><th scope="col" class="r">Verify</th></tr></thead><tbody>' +
    shown.map(function (e) {
      var k = EV_KIND[e[1]] || ['territory', e[1]];
      /* AP is ISTAT's statistical-code change: it is only a province shift when the sigla differs */
      if (e[1] === 'AP' && e[4] !== null && e[7] !== null && provKey(e[4]) === provKey(e[7])) k = ['unchanged', 'Statistical code change, same province abbreviation'];
      var url = eventUrl(e[0], e[1]);
      var link = url ? ext(url, 'istat.it', 'ext', 'Verify on istat.it: ' + String(e[0]).slice(0, 10) + ' ' + e[1] + ' ' + (e[3] || '') + ' to ' + (e[6] || '')) : DASH;
      return '<tr' + (involves(e) ? ' class="own"' : '') + '><td class="date">' + (textVal(e[0]) ? esc(String(e[0]).slice(0, 10)) : DASH) + '</td><td><span class="sg-label">' + signIcon(k[0], true) + '<span><strong>' + esc(e[1]) + '</strong> ' + esc(k[1]) + '</span></span></td><td>' +
        place(e[3], e[4]) + '</td><td class="muted">→</td><td>' + place(e[6], e[7]) + '</td><td class="r">' + link + '</td></tr>';
    }).join('') + '</tbody></table></div></div>' +
    '<details class="legend"><summary>About this table</summary><p>Shaded rows name ' + esc(nameOf(t)) + ' directly; the others concern the rest of its lineage group. Each “istat.it” link asks ISTAT’s server for every record of that event type on that date, so the answer can list other municipalities too.</p></details>' +
    (shown.length < evs.length ? '<button type="button" class="linklike more" data-act="ledger-all">Show all ' + evs.length + ' events</button>' : '');
}

/* ─── reconciliation ─── */
function metric(n, key) { return key === 'ind_tot' ? indTotal(vals(n)) : key === 'ind_sum' ? indSum(vals(n)) : num(vals(n)[key]); }
function sumOf(ids, key) {
  var s = 0;
  for (var i = 0; i < ids.length; i++) { var v = metric(NODES[ids[i]], key); if (v === null) return null; s += v; }
  return s;
}
function near(a, b, tol) { return a !== null && b !== null && Math.abs(a - b) <= (tol === undefined ? .5 : tol); }
function subsetMatch(ids, key, target) {
  if (ids.length < 2 || ids.length > 14 || target === null || target < 100) return null;
  var found = null, hits = 0;
  for (var mask = 1; mask < (1 << ids.length); mask++) {
    var sub = [];
    for (var i = 0; i < ids.length; i++) if (mask & (1 << i)) sub.push(ids[i]);
    if (near(sumOf(sub, key), target, .01)) { found = sub; if (++hits > 1) return null; }
  }
  return found;
}
function termsHTML(ids, key) {
  return ids.map(function (id) {
    var n = NODES[id], v = vals(n), detail = fmt2(metric(n, key));
    if ((key === 'ind_tot' || key === 'ind_sum') && num(v.ind_w) !== null && num(v.comm_w) !== null) detail = fmt(v.ind_w) + ' industry + ' + fmt(v.comm_w) + ' commerce' +
      (key === 'ind_sum' && num(v.tot_w) !== null && num(v.tot_w) !== indSum(v) ? '; printed total ' + fmt(v.tot_w) + ' disagrees' : '');
    return esc(nameOf(n)) + ' [' + esc(provOf(n)) + '] <span class="muted">(' + detail + ')</span>';
  }).join(' + ');
}
var OK = ' <span class="ok">✓ reconciles</span>';
function provenance(t) {
  var tag = textVal(vals(t).prov_tag);
  return tag ? ' <span class="muted">Row provenance: ' + esc(tag) + '.</span>' : '';
}
function R(sign, method, deriv) { return { sign: sign, method: method, deriv: deriv }; }
function censusRecon(t, year, key, finalKey, ocrKey) {
  var finalV = num(vals(t)[finalKey]), ocrV = ocrKey ? num(vals(t)[ocrKey]) : null, p = ownPath(t.id);
  var all = p.all[year], own = p.own[year];
  if (!all.length) {
    return finalV === null ? R(null, 'Not available', 'No ' + year + ' predecessor is linked to this municipality.')
      : R(null, 'Base series', 'No ' + year + ' predecessor is linked, so the value cannot be re-derived from the scans.');
  }
  var s = own.length ? sumOf(own, key) : null;
  if (near(s, finalV)) {
    return own.length === 1
      ? R('unchanged', 'Direct 1:1', year + ': ' + termsHTML(own, key) + ' = ' + fmt(s) + OK)
      : R('merged', 'Exact sum', year + ': ' + termsHTML(own, key) + ' = <strong>' + fmt(s) + '</strong>' + OK);
  }
  var sub = subsetMatch(all, key, finalV);
  if (sub) {
    return R(sub.length > 1 ? 'merged' : null, 'Numerical match', year + ': ' + termsHTML(sub, key) + ' = ' + fmt(finalV) + '. <span class="muted">The only combination of linked records that gives this value; their identity alone does not establish it.</span>');
  }
  var shared = all.filter(function (id) { return own.indexOf(id) < 0 && assignTargets(id, 1950).indexOf(t.id) >= 0; });
  var d = own.length ? 'Attributable ' + year + ' records: ' + termsHTML(own, key) + (s === null ? ' (a component is missing)' : ' = ' + fmt(s)) + '. '
    : 'No ' + year + ' record can be attributed to this municipality alone. ';
  if (shared.length) d += 'Also linked but not separable: ' + termsHTML(shared.slice(0, 6), key) + (shared.length > 6 ? ' …' : '') + '. ';
  if (finalV === null) return R(null, 'Left blank', d + 'No final value is stored.');
  if (ocrV !== null && near(s, ocrV)) d += 'The linked sum equals the pure OCR value (' + fmt(ocrV) + '). ';
  d += '<span class="warnc">Final value ' + fmt(finalV) + ' is not reproduced by these links' + (s === null ? '' : ' (difference ' + (finalV - s > 0 ? '+' : '') + fmt(finalV - s) + ')') + '.</span>';
  d += provenance(t);
  return R(null, !own.length ? 'Not re-derivable' : s === null ? 'Base series' : 'Differs from scans', d);
}
function strictRecon(t, key, finalKey, ocrKey) {
  var v = vals(t), finalV = num(v[finalKey]), ocrV = ocrKey ? num(v[ocrKey]) : null, srcs = ownPath(t.id).d29;
  if (!srcs.length) return finalV === null ? R(null, 'Not available', 'No 1929 predecessor is linked.') : R(null, 'Base series', 'No 1929 predecessor is linked, so the value cannot be re-derived.');
  var split = srcs.filter(isSplitSource), sum = sumOf(srcs, key);
  if (finalV === null) {
    if (split.length) return R('split', 'Not separable', split.map(function (id) { return 'The 1929 record for ' + esc(nameOf(NODES[id])) + ' covers ' + (outE.get(id) || []).length + ' municipalities of 1950'; }).join('; ') + '. The strict value is left blank; see the weighted variable.');
    return R(null, 'Left blank', sum === null ? 'A linked 1929 value is missing: ' + termsHTML(srcs, key) + '.' : 'Blank in the final file although the linked records give ' + fmt(sum) + '.');
  }
  var d = '1929: ' + termsHTML(srcs, key) + (sum === null ? '' : ' = ' + fmt(sum));
  if (!split.length && near(sum, finalV)) return R(srcs.length > 1 ? 'merged' : 'unchanged', srcs.length > 1 ? 'Exact sum' : 'Direct 1:1', d + OK);
  var tail = '. ';
  if (ocrV !== null && near(sum, ocrV)) tail += 'The linked sum equals the pure OCR value. ';
  if (split.length) tail += 'A linked 1929 record is shared with other 1950 municipalities, so this stored value does not come from the links alone. ';
  if (sum === null) {
    return R(null, 'Base series', '1929: ' + termsHTML(srcs, key) + '. The linked cell is empty in the OCR extraction, so the stored value ' + fmt(finalV) + ' cannot be checked against it.' + provenance(t));
  }
  return R(null, near(sum, finalV) ? 'Base series' : 'Differs from scans', d + tail + '<span class="warnc">Stored value: ' + fmt(finalV) + '.</span>' + provenance(t));
}
function weightedRecon(t, key, strictKey, wKey) {
  var v = vals(t), stored = num(v[wKey]), strict = num(v[strictKey]);
  var edges = (inE.get(t.id) || []).filter(function (i) { return NODES[EDGES[i][0]].yr === 1929; });
  if (stored === null) return R(null, edges.length ? 'Left blank' : 'Not available', edges.length ? 'A 1929 input or a population needed for the allocation is missing.' : 'No 1929 predecessor is linked.');
  if (!edges.length) return R(null, 'Base series', 'No 1929 predecessor is linked.');
  var anySplit = edges.some(function (i) { return isSplitSource(EDGES[i][0]); });
  if (!anySplit && strict !== null && near(strict, stored, .01)) return R(edges.length > 1 ? 'merged' : 'unchanged', 'Equals strict value', 'No allocation needed: same value as the strict variable.');
  var total = 0, missing = false, allShare = true;
  var parts = edges.map(function (i) {
    var e = EDGES[i], src = NODES[e[0]], sv = num(vals(src)[key]), shared = isSplitSource(e[0]);
    var w = shared ? num(e[4]) : 1, note = '';
    if (shared) {
      var ps = popShare(e[0], t.id);
      if (ps && w !== null && Math.abs(ps.share - w) < .0006) {
        w = ps.share;
        note = ' <span class="muted">[1921 pop. ' + fmt(ps.num) + ' / ' + fmt(ps.den) + ']</span>';
      } else { allShare = false; note = ' <span class="warnc">[link weight, not reproducible as a 1921 population share]</span>'; }
    }
    if (sv === null || w === null) missing = true; else total += sv * w;
    return esc(nameOf(src)) + ' (' + fmt2(sv) + ')' + (shared ? ' × ' + (w === null ? '?' : (w * 100).toFixed(2) + '%') + note : '');
  });
  var d = parts.join(' + ') + (missing ? '' : ' = <strong>' + fmt2(total) + '</strong>');
  var method = anySplit ? (allShare ? '1921 pop.-weighted share' : 'Weighted allocation') : (edges.length > 1 ? 'Exact sum' : 'Direct 1:1');
  if (!missing && near(total, stored, Math.max(.6, Math.abs(stored) * .001))) return R(anySplit ? 'split' : (edges.length > 1 ? 'merged' : 'unchanged'), method, d + OK);
  if (strict !== null && near(strict, stored, .01)) return R(null, 'Carries strict value', d + '. <span class="warnc">The stored value ' + fmt2(stored) + ' is the strict figure, not this allocation.</span>');
  if (missing) return R(null, 'Base series', d + '. A linked input is empty in the OCR extraction, so the stored value ' + fmt2(stored) + ' cannot be checked.' + provenance(t));
  return R(null, 'Differs from links', d + '. <span class="warnc">Stored value: ' + fmt2(stored) + ' (difference ' + fmt2(stored - total) + ').</span>' + provenance(t));
}
var VARIABLES = [
  ['popres_1921_tot', 'Population over 6, 1921', 'pop21', function (t) { return censusRecon(t, 1921, 'pop_tot', 'pop21', 'ocr_pop21'); }],
  ['popres_1921_f', 'Female population over 6, 1921', 'pop21_f', function (t) { return censusRecon(t, 1921, 'pop_f', 'pop21_f', null); }],
  ['analfabeti_1921', 'Illiterates, 1921', 'analf21', function (t) { return censusRecon(t, 1921, 'analf', 'analf21', null); }],
  ['ind_workers_1927', 'Industry and commerce workers, 1927', 'ind27', function (t) { return censusRecon(t, 1927, 'ind_tot', 'ind27', 'ocr_ind27'); }],
  ['agri_workers_1929', 'Agricultural workers, strict', 'agr29', function (t) { return strictRecon(t, 'agr_w', 'agr29', 'ocr_agr29'); }],
  ['agri_workers_1929_weighted', 'Agricultural workers, weighted', 'agr29_w', function (t) { return weightedRecon(t, 'agr_w', 'agr29', 'agr29_w'); }],
  ['Agri_firms_1929', 'Agricultural firms, strict', 'firms29', function (t) { return strictRecon(t, 'agr_firms', 'firms29', 'ocr_firms29'); }],
  ['Agri_firms_1929_weighted', 'Agricultural firms, weighted', 'firms29_w', function (t) { return weightedRecon(t, 'agr_firms', 'firms29', 'firms29_w'); }],
  ['agri_famiglie_1931', 'Agricultural families, 1931', 'fam31', function (t) { return strictRecon(t, 'agr_fam', 'fam31', null); }]
];
/* ─── derivation on 1921 / 1927 / 1929 boundaries ─── */
function edgeWeight(e, dir) {
  var w = num(dir > 0 ? e[4] : e[7]);
  return w === null ? 1 : w;
}
/* The published link weights are rounded to four decimals. The stored panel uses full precision, so the
 * exact share is rebuilt from its basis and accepted only when it agrees with the published weight.
 * Basis: forward 1921→1927 by 1927 industry + commerce workers, forward into 1929 by 1931 population,
 * backward by 1921 population carried to the earlier date's boundaries. */
function stepPeers(id, year, dir) {
  var n = NODES[id];
  if (E2129.length && ((n.yr === 1921 && year === 1929) || (n.yr === 1929 && year === 1921))) {
    return uniq(((dir > 0 ? fwd2129 : bwd2129).get(id) || []).map(function (e) { return e[dir > 0 ? 1 : 0]; }));
  }
  return neighbours(id, dir).filter(function (x) { return NODES[x].yr === year; });
}
function indSum(v) { var a = num(v.ind_w), b = num(v.comm_w); return a === null || b === null ? null : a + b; }
function backBasis(id) {
  var n = NODES[id];
  if (n.yr === 1921) return num(vals(n).pop_tot);
  var p = num(panelOf(n).pop21_w);
  return p === null && n.yr === 1929 ? num(vals(n).pop31) : p;
}
var shareCache = new Map();
/* link a (earlier) – b (later); dir > 0 carries a's data forward, dir < 0 carries b's data backward */
function exactShare(a, b, dir, published) {
  var key = a + '|' + b + '|' + dir, hit = shareCache.get(key);
  if (hit) return hit;
  var A = NODES[a], B = NODES[b], out = { w: published, num: null, den: null, basis: '', exact: false };
  if (B.yr !== 1950) {
    var peers = dir > 0 ? stepPeers(a, B.yr, 1) : stepPeers(b, A.yr, -1);
    var getter = dir < 0 ? backBasis : B.yr === 1927 ? function (x) { return indSum(vals(NODES[x])); } : function (x) { return num(vals(NODES[x]).pop31); };
    var name = dir < 0 ? (A.yr === 1921 ? '1921 population' : '1921 population on ' + A.yr + ' boundaries') : B.yr === 1927 ? '1927 industry + commerce workers' : '1931 population';
    var mine = dir > 0 ? b : a;
    if (peers.length > 1 && peers.indexOf(mine) >= 0) {
      var values = peers.map(getter);
      var usable = values.every(function (x) { return x !== null && (dir < 0 ? x > 0 : x >= 0); });
      var den = usable ? values.reduce(function (t, x) { return t + x; }, 0) : 0;
      var w = den > 0 ? getter(mine) / den : 1 / peers.length;
      if (Math.abs(w - published) <= .00006 * peers.length + .00006) {
        out = den > 0 ? { w: w, num: getter(mine), den: den, basis: name, exact: true }
          : { w: w, num: 1, den: peers.length, basis: 'equal split: ' + name + ' missing', exact: true };
      }
    }
  }
  shareCache.set(key, out);
  return out;
}

/* records of year S that feed record f, with the share of each that lands on f */
function contributions(fid, S) {
  var Y = NODES[fid].yr, dir = S < Y ? 1 : -1; /* direction in which data travels, source → f */
  if (E2129.length && ((S === 1921 && Y === 1929) || (S === 1929 && Y === 1921))) {
    var rows = (S === 1921 ? bwd2129.get(fid) : fwd2129.get(fid)) || [];
    return rows.map(function (e) {
      var w = num(S === 1921 ? e[3] : e[4]);
      return { id: S === 1921 ? e[0] : e[1], w: w === null ? 1 : w };
    }).sort(function (a, b) { return byName(a.id, b.id); });
  }
  /* compose consecutive census links, multiplying shares along each route */
  var frontier = new Map([[fid, 1]]), at = YEARS.indexOf(Y), goal = YEARS.indexOf(S);
  while (at !== goal) {
    var next = new Map(), nextYear = YEARS[at - dir];
    frontier.forEach(function (share, id) {
      ((dir > 0 ? inE.get(id) : outE.get(id)) || []).forEach(function (i) {
        var e = EDGES[i], other = e[dir > 0 ? 0 : 1];
        if (NODES[other].yr !== nextYear) return;
        next.set(other, (next.get(other) || 0) + share * edgeWeight(e, dir));
      });
    });
    frontier = next; at -= dir;
  }
  return Array.from(frontier, function (x) { return { id: x[0], w: x[1] }; }).sort(function (a, b) { return byName(a.id, b.id); });
}
var RAW_KEY = { pop21: 'pop_tot', pop21_f: 'pop_f', analf21: 'analf', ind27: 'ind_sum', agr29: 'agr_w', firms29: 'agr_firms' };
var PANEL_ROWS = [
  ['pop21', 'popres_1921_tot', 'Population over 6, 1921'],
  ['pop21_f', 'popres_1921_f', 'Female population over 6, 1921'],
  ['analf21', 'analfabeti_1921', 'Illiterates, 1921'],
  ['ind27', 'ind_workers_1927', 'Industry and commerce workers, 1927'],
  ['agr29', 'agri_workers_1929', 'Agricultural workers, 1929'],
  ['firms29', 'Agri_firms_1929', 'Agricultural firms, 1929']
];
function near2(a, b) { return a !== null && b !== null && Math.abs(a - b) <= Math.max(.02, Math.abs(b) * .00002); }
function panelRecon(t, k) {
  var Y = t.yr, S = VAR_YEAR[k], raw = RAW_KEY[k], final = shown(panelOf(t), k), stored = final ? final.v : null;
  var arrow = S + ' → ' + Y;
  if (S === Y) {
    var nv = metric(t, raw);
    if (nv === null) return R(null, stored === null ? 'Not available' : 'Stored value', stored === null ? 'The ' + S + ' cell is empty in the OCR extraction.' : 'No raw ' + S + ' cell to compare with.');
    var d0 = termsHTML([t.id], raw) + ' = <strong>' + fmt2(nv) + '</strong>';
    if (stored !== null && near2(nv, stored)) return R('unchanged', 'Native (' + Y + ' scan)', d0 + OK);
    return R(null, 'Native (' + Y + ' scan)', d0 + '. <span class="warnc">Stored value: ' + (stored === null ? 'blank' : fmt2(stored)) + '.</span>');
  }
  var parts = contributions(t.id, S);
  if (!parts.length) return R(null, stored === null ? 'Not available' : 'Not re-derivable', 'No ' + S + ' record is linked to this municipality.');
  var total = 0, missing = false, anyShare = false, shared = false;
  var terms = parts.map(function (c) {
    var src = NODES[c.id], sv = metric(src, raw), partial = Math.abs(c.w - 1) > 1e-6, note = '';
    if (partial) {
      var ex = S < Y ? exactShare(c.id, t.id, 1, c.w) : exactShare(t.id, c.id, -1, c.w);
      c = { id: c.id, w: ex.w };
      note = ex.exact ? ' <span class="muted">[' + (ex.basis.indexOf('equal') === 0 ? esc(ex.basis) : esc(ex.basis) + ' ' + fmt2(ex.num) + ' / ' + fmt2(ex.den)) + ']</span>' : ' <span class="muted">[published link weight]</span>';
    }
    if (partial) anyShare = true;
    if (linkedIn(c.id, Y).length > 1) shared = true;
    if (sv === null) missing = true; else total += sv * c.w;
    return esc(nameOf(src)) + ' [' + esc(provOf(src)) + '] <span class="muted">(' + fmt2(sv) + ')</span>' + (partial ? ' × ' + (c.w * 100).toFixed(2) + '%' + note : '');
  });
  var sign = anyShare ? 'split' : parts.length > 1 ? 'merged' : 'unchanged';
  var method = anyShare ? (S < Y ? 'Weighted split' : 'Backward allocation') : parts.length > 1 ? (S < Y ? 'Summed' : 'Recombined') : 'Direct 1:1';
  method += ' (' + arrow + ')';
  var d = terms.join(' + ') + (missing ? '' : ' = <strong>' + (anyShare ? fmt2(total) : fmt(total)) + '</strong>');
  if (stored === null) {
    return R(null, 'Left blank', d + (missing ? '. A linked ' + S + ' input is empty.' : '. <span class="warnc">No value is stored' + (shared ? ': a linked record is shared with other municipalities' : '') + '.</span>'));
  }
  if (missing) return R(null, 'Not re-derivable', d + '. A linked input is empty in the OCR extraction, so the stored value ' + fmt2(stored) + ' cannot be checked.');
  if (near2(total, stored)) return R(sign, method, d + OK);
  return R(null, 'Differs from links', d + '. <span class="warnc">Stored value: ' + fmt2(stored) + ' (difference ' + fmt2(stored - total) + ').</span>');
}
function reconRows(t) {
  if (t.yr === 1950) {
    return VARIABLES.map(function (d) { return { variable: d[0], label: d[1], value: num(vals(t)[d[2]]), weighted: false, r: d[3](t) }; });
  }
  return PANEL_ROWS.map(function (d) {
    var x = shown(panelOf(t), d[0]);
    return { variable: d[1] + (x && x.w ? (isAgri(d[0]) ? '_weighted' : ' [w]') : ''), key: d[0], label: d[2], value: x ? x.v : null, weighted: !!(x && x.w), r: panelRecon(t, d[0]) };
  });
}
function reconHTML(t) {
  return '<div class="table-card"><div class="table-scroll"><table class="data recon"><thead><tr><th scope="col">Variable</th><th scope="col" class="r">' + yearTitle(t.yr) + ' value</th><th scope="col">Method</th><th scope="col">Derivation from source records</th></tr></thead><tbody>' +
    reconRows(t).map(function (row) {
      return '<tr><td><span class="varname">' + esc(row.variable) + '</span><span class="varlabel">' + row.label + '</span></td><td class="r final">' + (row.value === null ? DASH : NF2.format(row.value)) + (row.weighted ? wtag(row.value, row.key, t.yr) : '') + '</td><td><span class="method">' +
        (row.r.sign ? signIcon(row.r.sign, true) : '') + esc(row.r.method) + '</span></td><td class="deriv">' + row.r.deriv + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
}
function plainText(html) {
  return html.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
}

/* ─── primary sources ─── */
var CENSUS = {
  1921: { title: '1921 · VI Censimento Popolazione', sub: 'Population census of 1 December 1921' },
  1927: { title: '1927 · Censimento Industriale e Commerciale', sub: 'Industrial and commercial establishments' },
  1929: { title: '1929 · Catasto Agrario', sub: 'Agricultural cadastre, with 1930/31 tables' }
};
function pdfHref(path, page) { return encodeURI(path) + (page ? '#page=' + page : ''); }
function fileName(path) { return String(path).split('/').pop(); }
function templateLabel(t) {
  var s = textVal(t);
  if (!s) return '—';
  if (s === 'cens_agr_1930' || s === '1930_workers') return '1930 census, workers';
  if (/1931|componenti/i.test(s)) return '1931 census, family members';
  return s;
}
function rawCells(n) {
  var v = vals(n);
  if (n.yr === 1921) return [['Pop. >6, male', fmt(v.pop_m)], ['Pop. >6, female', fmt(v.pop_f)], ['Pop. >6, total', fmt(v.pop_tot)], ['Literate (alfabeti)', fmt(v.alf_mf)], ['Illiterate (analfabeti)', fmt(v.analf)]];
  if (n.yr === 1927) return [['Industry · establishments', fmt(v.ind_es)], ['Industry · workers (addetti)', fmt(v.ind_w)], ['Commerce · establishments', fmt(v.comm_es)], ['Commerce · workers (addetti)', fmt(v.comm_w)], ['Total · establishments', fmt(v.tot_es)], ['Total · workers (addetti)', fmt(v.tot_w)]];
  var cells = [['Population 1931', fmt(v.pop31)], ['Table template', templateLabel(v.tmpl)], ['Agricultural workers', fmt(v.agr_w)]];
  if (num(v.agr_sec) !== null) cells.push(['Secondary agri. workers', fmt(v.agr_sec)]);
  return cells.concat([['Agricultural families', fmt(v.agr_fam)], ['Agricultural firms', fmt(v.agr_firms)]]);
}
function citation(n) {
  var v = vals(n), ref = textVal(v.orig_ref);
  if (ref) return ref;
  var page = textVal(v.page);
  var extra = [];
  if (textVal(v.pdf)) extra.push(textVal(v.pdf));
  if (page) extra.push('p. ' + page);
  if (n.yr === 1921 && textVal(v.circ)) extra.push('Circondario di ' + v.circ);
  if (n.yr === 1929 && textVal(v.tav)) extra.push('Tav. ' + v.tav);
  return extra.join(' · ') || 'No archival citation recorded';
}
function sourceBlock(id, role, withActions, ctx) {
  var n = NODES[id], v = vals(n), path = textVal(v.crop_pdf);
  var actions = '';
  if (withActions) {
    actions = '<div class="source-actions">' + (path
      ? '<button type="button" class="btn btn-sm" data-src="' + esc(id) + '" data-ctx="' + esc(ctx) + '">Preview Cropped Scan' + (v.crop_page ? ' (p. ' + esc(v.crop_page) + ')' : '') + '</button><a class="btn btn-sm" href="' + esc(encodeURI(path)) + '" download="' + esc(fileName(path)) + '" aria-label="Download cropped PDF">⤓ PDF</a>'
      : '<span class="muted" style="font-size:12px">No cropped scan is linked to this record.</span>') + '</div>';
  }
  var eb = textVal(v.ebiblio_id);
  return '<div class="source' + (role ? ' context' : '') + '"><a class="who" href="' + hrefNode(n) + '">' + esc(nameOf(n)) + '</a><span class="provb">' + esc(provOf(n)) + '</span>' + (role ? '<span class="role">' + esc(role) + '</span>' : '') +
    '<p class="cite">' + esc(citation(n)) + '</p><table class="cells"><tbody>' + rawCells(n).map(function (c) { return '<tr><th scope="row">' + esc(c[0]) + '</th><td>' + esc(c[1]) + '</td></tr>'; }).join('') + '</tbody></table>' + (eb ? '<p class="ebiblio">' + ext(EBIBLIO, 'ISTAT Ebiblio · ' + esc(eb)) + '</p>' : '') + actions + '</div>';
}
function orderedSources(tid, year) {
  var p = ownPath(tid), mine = [], rest = [];
  p.all[year].forEach(function (id) { (p.set.has(id) ? mine : rest).push(id); });
  var pri = p.primary[year];
  mine.sort(function (a, b) { return (b === pri) - (a === pri) || byName(a, b); });
  return { mine: mine, rest: rest };
}
function roleOf(tid, id) {
  var Y = NODES[tid].yr, n = NODES[id];
  if (id === tid) return '';
  if (!ownPath(tid).set.has(id)) return 'Context: another member of the lineage group';
  var targets = linkedIn(id, Y);
  if (targets.length > 1) return 'Shared ' + n.yr + ' record, linked to ' + targets.length + ' municipalities of ' + Y;
  return '';
}
function sourceCards(t, expanded) {
  return '<div class="cards">' + [1921, 1927, 1929].map(function (y) {
    var o = orderedSources(t.id, y), ids = o.mine.concat(o.rest);
    var limit = Math.max(3, o.mine.length);
    var shownIds = expanded[y] || ids.length <= limit + 1 ? ids : ids.slice(0, limit);
    return '<article class="card' + (y === t.yr ? ' native' : '') + '"><div class="card-head"><h3>' + CENSUS[y].title + '</h3><p>' + (y === t.yr ? 'Native record' : plural(ids.length, 'linked record')) + ' ' + dirLabel(y, t.yr) + '</p></div>' +
      (shownIds.length ? shownIds.map(function (id) {
        var role = roleOf(t.id, id), block = sourceBlock(id, role, true, t.id);
        return o.mine.indexOf(id) < 0 ? block : block.replace('class="source context"', 'class="source"');
      }).join('') : '<div class="source"><p class="muted">No record is linked for this census.</p></div>') +
      (shownIds.length < ids.length ? '<div class="more-sources"><button type="button" class="linklike" data-act="more-src" data-year="' + y + '">Show ' + (ids.length - shownIds.length) + ' more records</button></div>' : '') +
      '</article>';
  }).join('') + '</div>';
}

var sheet = null;
function viewComune(Y, code) {
  var u = universe(Y), t = u.byCode.get(String(code));
  if (!t) return viewNotFound(Y, 'municipality with ISTAT code “' + code + '” on ' + yearTitle(Y) + ' boundaries');
  sheet = { t: t, whole: false, allEvents: false, expanded: {} };
  var c = clusterOf(t), signs = signsOf(t), sig = provOf(t), reg = regOf(t);
  var sibs = c ? u.list.filter(function (n) { return String(n.cid) === String(t.cid); }) : [];
  var sibHTML = '';
  if (sibs.length > 1) {
    var nearby = sibs;
    if (sibs.length > 24) {
      var related = new Set();
      connected(t.id).forEach(function (id) { linkedIn(id, Y).forEach(function (x) { related.add(x); }); });
      nearby = sibs.filter(function (n) { return n.id === t.id || related.has(n.id); }).slice(0, 24);
    }
    sibHTML = '<nav class="siblings" aria-label="Municipalities in the same lineage group"><span>Lineage group</span>' + nearby.map(function (n) {
      return n.id === t.id ? '<span class="cur" aria-current="page">' + esc(nameOf(n)) + '</span>' : '<a href="' + hrefNode(n) + '">' + esc(nameOf(n)) + '</a>';
    }).join('') + (nearby.length < sibs.length ? '<span>+ ' + (sibs.length - nearby.length) + ' more</span>' : '') + '</nav>';
  }
  var counts = c && YEARS.every(function (y) { return num(c['n' + shortY(y)]) !== null; })
    ? YEARS.map(function (y) { return num(c['n' + shortY(y)]); }) : censusCounts(Y, null, [t]);
  var view = { type: 'comune', y: Y, id: t.id, href: hrefNode(t) };
  var extra = '<p class="sheet-sentence">' + esc(describe(t)) + '</p>' +
    (signs.length ? '<div class="head-signs">' + signs.map(function (k) { return '<span class="item">' + signIcon(k) + esc(SIGNS[k].label) + '</span>'; }).join('') + '</div>' : '') + sibHTML;
  $('main').innerHTML = crumbs([['Italy', hrefItaly(Y)], [reg, hrefRegion(Y, reg)], [provName(t), hrefProv(Y, sig)], [nameOf(t)]]) +
    pageHead(nameOf(t), provName(t) + ' (' + sig + ') · ISTAT ' + t.code + (textVal(t.cat) && t.cat !== 'ND' ? ' · Belfiore ' + t.cat : '') + ' · ' + boundaryText(Y), extra) +
    progressHTML(counts, view, 'Records in this lineage group at each date.') +
    '<section class="section"><div class="section-head"><h2>Boundary lineage</h2></div>' +
    '<div class="panel"><div class="lineage" id="lineageHost"></div><div class="lineage-foot" id="lineageFoot"></div></div>' + legendHTML() + '<div id="ledgerHost"></div></section>' +
    '<section class="section"><div class="section-head"><h2>' + (Y === 1950 ? 'Harmonized 1950 row' : 'Harmonized row on ' + yearTitle(Y) + ' boundaries') + '</h2><button type="button" class="btn btn-sm" data-act="derivation-csv">⤓ Derivation CSV</button></div>' + reconHTML(t) + '</section>' +
    '<section class="section"><div class="section-head"><h2>Primary census sources</h2></div><div id="sourcesHost">' + sourceCards(t, sheet.expanded) + '</div></section>';
  drawSheetLineage();
  $('ledgerHost').innerHTML = ledgerHTML(t, false);
  currentView = {
    scope: { type: 'comune', y: Y, code: t.code }, label: nameOf(t) + ' (' + sig + ') · ' + yearTitle(Y), title: nameOf(t) + ' · ' + yearTitle(Y),
    exporter: function () { return { filename: 'comune_' + t.code + '_' + slug(nameOf(t)) + '_' + Y + '.csv', header: csvHeaderFor(Y), rows: [csvRowFor(Y)(t)] }; }
  };
}
function drawSheetLineage() {
  var sc = lineageScope(sheet.t, sheet.whole);
  $('lineageHost').innerHTML = lineageSVG(sheet.t, sc.ids, sc.eidx, livePalette(), false);
  var hidden = sc.total - sc.ids.length;
  $('lineageFoot').innerHTML = '<span>Arrows point toward the ' + yearTitle(sheet.t.yr) + ' boundaries · dashed: province change · select a card to open it.' + (sc.large && hidden ? ' ' + hidden + ' records of this large lineage group are hidden.' : '') + '</span><span class="actions">' +
    (sc.large ? '<button type="button" class="btn btn-sm" data-act="lineage-whole">' + (sheet.whole ? 'Show only this municipality’s feeders' : 'Show whole lineage group (' + sc.total + ' records)') + '</button>' : '') +
    '<button type="button" class="btn btn-sm" data-act="lineage-svg">⤓ SVG</button></span>';
}

/* ═════════════ file saving ═════════════ */
function csvText(header, rows) {
  function q(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  return [header].concat(rows).map(function (r) { return r.map(q).join(','); }).join('\r\n') + '\r\n';
}
function saveBlob(name, blob) {
  var url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}
function saveCSV(name, header, rows) { saveBlob(name, new Blob(['﻿' + csvText(header, rows)], { type: 'text/csv;charset=utf-8' })); }
function decompressDataset(b64) {
  var clean = String(b64).replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  var bin = atob(clean), bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).blob();
}

/* ═════════════ modals ═════════════ */
var openStack = [], lastFocus = null;
function openOverlay(id) {
  var o = $(id);
  if (!openStack.length) lastFocus = document.activeElement;
  openStack = openStack.filter(function (x) { return x !== id; });
  openStack.push(id);
  o.style.zIndex = String(50 + openStack.length);
  o.hidden = false;
  document.body.classList.add('modal-open');
  var c = o.querySelector('[data-close]');
  if (c) c.focus();
  hideTip();
}
function closeOverlay(id) {
  $(id).hidden = true;
  if (id === 'pdfOverlay') $('pdfFrame').innerHTML = '';
  openStack = openStack.filter(function (x) { return x !== id; });
  if (!openStack.length) {
    document.body.classList.remove('modal-open');
    if (lastFocus && document.body.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }
}
function closeAll() { openStack.slice().forEach(closeOverlay); }

function showPdf(path, page, title, sub) {
  $('pdfTitle').textContent = title;
  $('pdfSub').textContent = sub;
  var href = pdfHref(path, page);
  $('pdfNewTab').setAttribute('href', href);
  $('pdfDownload').setAttribute('href', encodeURI(path));
  $('pdfDownload').setAttribute('download', fileName(path));
  /* a fresh iframe each time: changing only #page does not move an existing PDF viewer */
  var frame = document.createElement('iframe');
  frame.title = 'Cropped scan: ' + title;
  frame.src = href;
  $('pdfFrame').innerHTML = '';
  $('pdfFrame').appendChild(frame);
}
function openNodeScan(nodeId, ctxId) {
  var n = NODES[nodeId];
  if (!n) return;
  var v = vals(n), path = textVal(v.crop_pdf), siblings = [];
  if (ctxId && NODES[ctxId]) { var o = orderedSources(ctxId, n.yr); siblings = o.mine.concat(o.rest); }
  $('pdfSplit').classList.remove('solo');
  var switcher = siblings.length > 1 ? '<div class="pdf-switch"><p>' + n.yr + ' records in this lineage</p>' + siblings.slice(0, 40).map(function (id) {
    return '<button type="button" class="chip" data-src="' + esc(id) + '" data-ctx="' + esc(ctxId) + '" aria-pressed="' + (id === nodeId) + '">' + esc(nameOf(NODES[id])) + '</button>';
  }).join('') + '</div>' : '';
  $('pdfSide').innerHTML = switcher + sourceBlock(nodeId, ctxId ? roleOf(ctxId, nodeId) : '', false) +
    '<p class="pdf-note">The scan opens at the top of the page. If the preview is blank, use “New Tab”.</p>';
  if (path) {
    $('pdfNewTab').hidden = false; $('pdfDownload').hidden = false;
    showPdf(path, v.crop_page, CENSUS[n.yr] ? CENSUS[n.yr].title : String(n.yr), nameOf(n) + ' (' + provOf(n) + ')' + (v.crop_page ? ' · cropped PDF page ' + v.crop_page : ''));
  } else {
    $('pdfTitle').textContent = CENSUS[n.yr] ? CENSUS[n.yr].title : String(n.yr);
    $('pdfSub').textContent = nameOf(n) + ' (' + provOf(n) + ')';
    $('pdfNewTab').hidden = true; $('pdfDownload').hidden = true;
    $('pdfFrame').innerHTML = '<div class="empty">No cropped scan is linked to this record.</div>';
  }
  openOverlay('pdfOverlay');
}

/* ─── download center ─── */
var STREAM_LABEL = { 1921: '1921 Population', 1927: '1927 Industry', 1929: '1929 Agriculture' };
var CATALOG = (META.pdf_catalog || []).slice();
function cleanPath(p) { return String(p || '').replace(/^\.\//, ''); }
var CATALOG_BY_PATH = new Map();
CATALOG.forEach(function (c, i) { c._i = i; CATALOG_BY_PATH.set(cleanPath(c.path), c); });
function catalogTitle(c) { return c.title || [c.prov_name || c.region || c.sigla, STREAM_LABEL[c.stream]].filter(Boolean).join(' · ') || fileName(c.path); }
function pdfRow(c, page) {
  var meta = [STREAM_LABEL[c.stream] || c.stream];
  if (num(c.pages) !== null) meta.push(plural(num(c.pages), 'page'));
  if (num(c.size_kb) !== null) meta.push(sizeLabel(c.size_kb));
  if (page) meta.push('opens at p. ' + page);
  return '<div class="dl-row"><div class="t">' + esc(catalogTitle(c)) + '<small>' + esc(meta.join(' · ')) + '</small></div><div class="a"><button type="button" class="btn btn-sm" data-cat="' + esc(cleanPath(c.path)) + '" data-catpage="' + (page || '') + '">Preview</button>' +
    '<a class="btn btn-sm" href="' + esc(encodeURI(c.path)) + '" download="' + esc(fileName(c.path)) + '" aria-label="' + esc('Download ' + catalogTitle(c)) + '">⤓ PDF</a></div></div>';
}
function sizeLabel(kb) { var k = num(kb); return k === null ? '' : k >= 1024 ? (k / 1024).toFixed(1) + ' MB' : NF0.format(k) + ' KB'; }
function scopeMunicipalities(scope) {
  var u = universe(scope.y);
  if (scope.type === 'region') return u.byReg.get(scope.reg) || [];
  if (scope.type === 'province') return provRows(scope.y, scope.sig);
  if (scope.type === 'comune') { var n = u.byCode.get(scope.code); return n ? [n] : []; }
  return [];
}
/* the cropped files cited by the 1921–1929 records linked to the municipalities in view */
function contextPdfs(scope) {
  var found = new Map(), seen = new Set();
  scopeMunicipalities(scope).forEach(function (t) {
    var mine = scope.type === 'comune' ? ownPath(t.id).set : null;
    connected(t.id).concat([t.id]).forEach(function (id) {
      if (seen.has(id)) return;
      seen.add(id);
      var n = NODES[id], v = vals(n), p = cleanPath(textVal(v.crop_pdf));
      if (!p || n.yr === 1950) return;
      var rec = found.get(p);
      if (!rec) {
        var c = CATALOG_BY_PATH.get(p) || { stream: n.yr, path: p, title: STREAM_LABEL[n.yr] + ' · ' + (n.yr === 1921 ? n.reg : provName(n)) };
        rec = { c: c, page: null, hits: 0 };
        found.set(p, rec);
      }
      rec.hits++;
      if (mine && mine.has(id) && v.crop_page && !rec.page) rec.page = v.crop_page;
    });
  });
  return Array.from(found.values()).sort(function (a, b) { return a.c.stream - b.c.stream || b.hits - a.hits || collator.compare(catalogTitle(a.c), catalogTitle(b.c)); });
}
var dlFilter = { q: '', stream: '' };
function catalogListHTML() {
  var q = norm(dlFilter.q);
  var list = CATALOG.filter(function (c) {
    return (!dlFilter.stream || String(c.stream) === dlFilter.stream) &&
      (!q || norm([c.title, c.region, c.prov_name, c.sigla, c.stream, fileName(c.path)].join(' ')).indexOf(q) >= 0);
  });
  return list.length ? list.map(function (c) { return pdfRow(c); }).join('') : '<p class="empty">No cropped PDF matches.</p>';
}
function openDownloads() {
  var view = currentView, h = '';
  var preview = view.exporter ? view.exporter() : null;
  var Y = view.scope.y;
  h += '<section class="dl-group"><h3>1 · Current view export</h3><p>' + esc(view.label) + ' boundaries, with your filters and sort order. Missing values are empty cells.</p>' +
    (preview ? '<div class="dl-row"><div class="t">' + esc(preview.filename) + '<small>' + plural(preview.rows.length, 'row') + ' · ' + preview.header.length + ' columns</small></div><div class="a"><button type="button" class="btn btn-primary btn-sm" data-act="export-view">⤓ Export Current Table (.csv)</button></div></div>' : '<p class="muted">There is no table on this page.</p>') +
    (Y !== 1950 ? '<div class="dl-row"><div class="t">Whole country on ' + yearTitle(Y) + ' boundaries<small>All variables, strict and weighted columns</small></div><div class="a"><button type="button" class="btn btn-sm" data-act="export-full">⤓ Export Full ' + Y + '-Boundary Harmonized Dataset (' + NF0.format(universe(Y).list.length) + ' rows, .csv)</button></div></div>' : '') + '</section>';
  var sets = META.datasets || [];
  h += '<section class="dl-group"><h3>2 · Full final datasets</h3><p>National CSV files. In these files, a missing value is written “NA”; in the province abbreviation column, “NA” can also mean Napoli.</p>' +
    (sets.length ? sets.map(function (d) {
      var info = [d.filename, num(d.rows) !== null ? NF0.format(num(d.rows)) + ' rows' : '', num(d.cols) !== null ? d.cols + ' columns' : '', sizeLabel(d.size_kb)].filter(Boolean).join(' · ');
      return '<div class="dl-row"><div class="t"><strong>' + esc(d.title || d.filename) + '</strong>' + (d.subtitle ? '<small>' + esc(d.subtitle) + '</small>' : '') + '<small>' + esc(info) + '</small></div><div class="a"><a class="btn btn-sm" href="' + esc(encodeURI(d.path || ('datasets/' + d.filename))) + '" download="' + esc(d.filename) + '" data-dataset="' + esc(d.id) + '">⤓ CSV</a></div></div>';
    }).join('') : '<p class="muted">No datasets are listed.</p>') + '<p class="dl-status" id="dlStatus" aria-live="polite"></p></section>';
  h += '<section class="dl-group"><h3>3 · OCR-cropped source PDFs</h3><p>Scans cropped to the columns that were read.</p>';
  if (view.scope.type !== 'italy') {
    var ctx = contextPdfs(view.scope);
    h += '<p class="dl-sub">Cited by ' + esc(view.label) + ' · ' + plural(ctx.length, 'file') + '</p>' +
      (ctx.length ? '<div class="dl-context">' + ctx.map(function (r) { return pdfRow(r.c, r.page); }).join('') + '</div>' : '<p class="muted">No cropped PDF is linked to this selection.</p>');
  }
  h += '<p class="dl-sub">All cropped PDFs · ' + CATALOG.length + '</p><div class="dl-filter"><input type="search" id="dlSearch" placeholder="Search by region, province or abbreviation" aria-label="Search cropped PDFs" value="' + esc(dlFilter.q) + '"><div class="chips" role="group" aria-label="Census">' +
    [['', 'All'], ['1921', '1921 Population'], ['1927', '1927 Industry'], ['1929', '1929 Agriculture']].map(function (s) {
      var n = s[0] ? CATALOG.filter(function (c) { return String(c.stream) === s[0]; }).length : CATALOG.length;
      return '<button type="button" class="chip" data-stream="' + s[0] + '" aria-pressed="' + (dlFilter.stream === s[0]) + '">' + s[1] + ' <em>' + n + '</em></button>';
    }).join('') + '</div></div><div class="dl-list" id="dlList">' + catalogListHTML() + '</div></section>';
  $('dlBody').innerHTML = h;
  $('dlSearch').addEventListener('input', function (ev) { dlFilter.q = ev.target.value; $('dlList').innerHTML = catalogListHTML(); });
  openOverlay('downloadOverlay');
  $('dlBody').scrollTop = 0;
}
function fullYearExport(Y) {
  return { filename: 'italy_' + Y + '_boundaries_harmonized_municipalities.csv', header: csvHeaderFor(Y), rows: universe(Y).list.map(csvRowFor(Y)) };
}

/* ═════════════ global search: active year first, other years labelled ═════════════ */
var searchIndex = {};
function yearIndex(y) {
  if (searchIndex[y]) return searchIndex[y];
  var u = universe(y), idx = [], at = ' · ' + yearTitle(y);
  function add(type, keys, label, hint, href, rank) { idx.push({ type: type, year: y, keys: uniq(keys.map(norm)).filter(Boolean), label: label, hint: hint + at, href: href, rank: rank }); }
  u.regions.forEach(function (r) { add('region', [r], r, 'Region', hrefRegion(y, r), 0); });
  u.provs.forEach(function (p) { add('province', [p.name, p.sigla], p.name, 'Province · ' + p.sigla, hrefProv(y, p.sigla), 1); });
  u.list.forEach(function (n) { add('comune', [n.name, vals(n).name50, n.code, n.cat === 'ND' ? '' : n.cat], nameOf(n), 'Municipality · ' + provOf(n) + ' · ' + regOf(n), hrefNode(n), 2); });
  return (searchIndex[y] = idx);
}
function matches(idx, q) {
  var hits = [];
  for (var i = 0; i < idx.length; i++) {
    var item = idx[i], best = 9;
    for (var k = 0; k < item.keys.length; k++) {
      var key = item.keys[k];
      var score = key === q ? 0 : key.indexOf(q) === 0 ? 1 : (' ' + key).indexOf(' ' + q) >= 0 ? 2 : q.length > 2 && key.indexOf(q) >= 0 ? 3 : 9;
      if (score < best) best = score;
    }
    if (best < 9) hits.push({ item: item, score: best });
  }
  return hits;
}
function hitOrder(a, b) { return a.score - b.score || a.item.rank - b.item.rank || collator.compare(a.item.label, b.item.label); }
function runSearch(query, Y) {
  var q = norm(query);
  if (!q) return [];
  Y = Y || 1950;
  var here = matches(yearIndex(Y), q).sort(hitOrder);
  var seen = new Set(here.map(function (h) { return h.item.type + '|' + norm(h.item.label); }));
  var other = [];
  YEARS.slice().reverse().forEach(function (y) {
    if (y === Y) return;
    matches(yearIndex(y), q).forEach(function (h) {
      var key = h.item.type + '|' + norm(h.item.label);
      if (!seen.has(key)) { seen.add(key); other.push(h); }
    });
  });
  other.sort(hitOrder);
  var extra = other.slice(0, Math.max(5, 14 - here.length));
  return here.slice(0, 14 - Math.min(extra.length, 5)).concat(extra).map(function (h) {
    return { label: h.item.label, hint: h.item.hint, href: h.item.href, year: h.item.year, other: h.item.year !== Y };
  });
}

/* ═════════════ router ═════════════ */
function parseHash(hash) {
  var parts = String(hash || '').replace(/^#\/?/, '').split('/').filter(function (s) { return s !== ''; }).map(function (s) {
    try { return decodeURIComponent(s); } catch (e) { return s; }
  });
  if (parts[0] === 'atlas') parts = parts.slice(1);
  var y = 1950;
  if (parts[0] === 'y') {
    y = Number(parts[1]);
    if (YEARS.indexOf(y) < 0) return { type: 'unknown', y: 1950, raw: parts.join('/') };
    parts = parts.slice(2);
  }
  if (!parts.length) return { type: 'italy', y: y, tab: 'regions' };
  if (parts[0] === 'provinces' || parts[0] === 'municipalities') return { type: 'italy', y: y, tab: parts[0] };
  if (parts[0] === 'region' && parts[1]) return { type: 'region', y: y, reg: parts[1], tab: parts[2] === 'municipalities' ? 'municipalities' : 'provinces' };
  /* one historical sigla is a name containing no slash, e.g. "Venezia Giulia" */
  if (parts[0] === 'province' && parts[1]) return { type: 'province', y: y, sig: parts[1] };
  if (parts[0] === 'comune' && parts[1]) return { type: 'comune', y: y, code: parts[1] };
  return { type: 'unknown', y: y, raw: parts.join('/') };
}
var keepScroll = false, firstRender = true, pendingNote = '', activeYear = 1950;
function redirect(href, note) {
  pendingNote = note || '';
  if (typeof location.replace === 'function') location.replace(href); else location.hash = href;
}
function render() {
  var cw = String(location.hash || '').indexOf('#/crosswalk') === 0;
  /* monograph chapters I, IV and V (monograph.js) */
  var h = String(location.hash || ''), mono = !!window.renderMonographRoute && (h === '' || h === '#' || h === '#/' || h.indexOf('#/overview') === 0 || h.indexOf('#/methodology') === 0 || h.indexOf('#/pipeline') === 0);
  if ($('monoRoot')) $('monoRoot').hidden = !mono;
  $('crosswalkRoot').hidden = !cw; $('main').hidden = cw || mono; $('btnCrosswalk').classList.toggle('btn-primary', cw);
  if (mono) {
    closeAll(); hideTip(); sheet = null; activeYear = 1950; keepScroll = false; firstRender = false; $('brandLink').setAttribute('href', '#/');
    currentView = window.renderMonographRoute(h); document.title = currentView.title + ' · Italian Municipalities 1921–1950';
    return;
  }
  if (cw) {
    closeAll(); hideTip(); sheet = null; activeYear = 1950; keepScroll = false; firstRender = false; $('brandLink').setAttribute('href', '#/');
    if (window.renderCrosswalkRoute) { currentView = window.renderCrosswalkRoute(location.hash); document.title = currentView.title + ' · Italian Municipalities 1921–1950'; }
    return;
  }
  var r = parseHash(location.hash);
  closeAll(); hideTip(); sheet = null;
  activeYear = r.y;
  viewNote = pendingNote; pendingNote = '';
  if (r.type === 'italy') viewItaly(r.y, r.tab);
  else if (r.type === 'region') viewRegion(r.y, r.reg, r.tab);
  else if (r.type === 'province') viewProvince(r.y, r.sig);
  else if (r.type === 'comune') viewComune(r.y, r.code);
  else viewNotFound(r.y, 'page “' + r.raw + '”');
  var brand = $('brandLink');
  if (brand) brand.setAttribute('href', hrefItaly(r.y));
  document.title = currentView.title + ' · Italian Municipalities 1921–1950';
  if (!keepScroll && !firstRender) { window.scrollTo(0, 0); $('main').focus({ preventScroll: true }); }
  keepScroll = false; firstRender = false;
}

/* ═════════════ tooltip & global events ═════════════ */
var tipTarget = null;
function showTip(el) {
  var tip = $('tooltip'), text = el.getAttribute('data-tip');
  if (!text) return;
  tipTarget = el; tip.textContent = text; tip.hidden = false;
  var r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  tip.style.top = (r.top - h - 8 < 8 ? r.bottom + 8 : r.top - h - 8) + 'px';
}
function hideTip() { tipTarget = null; var t = $('tooltip'); if (t) t.hidden = true; }

function init() {
  var search = $('globalSearch'), results = $('searchResults'), active = -1;
  function closeSearch() { results.hidden = true; active = -1; }
  function paintSearch() {
    var hits = runSearch(search.value, activeYear);
    if (!norm(search.value)) return closeSearch();
    results.innerHTML = hits.length ? hits.map(function (h, i) {
      return (h.other && (!i || !hits[i - 1].other) ? '<p class="sr-group">Other boundary years</p>' : '') + '<a class="sr-item' + (i === 0 ? ' active' : '') + (h.other ? ' other' : '') + '" role="option" aria-selected="' + (i === 0) + '" href="' + esc(h.href) + '"><span class="name">' + esc(h.label) + '</span><small>' + esc(h.hint) + '</small></a>';
    }).join('') : '<div class="sr-empty">No match. Try a current or historical name, or an ISTAT code.</div>';
    active = hits.length ? 0 : -1;
    results.hidden = false;
  }
  var searchTimer = 0;
  search.addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(paintSearch, 90); });
  search.addEventListener('focus', function () { if (search.value) paintSearch(); });
  search.addEventListener('keydown', function (ev) {
    var items = results.querySelectorAll('.sr-item');
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (!items.length) return;
      ev.preventDefault();
      active = (active + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach(function (a, i) { a.classList.toggle('active', i === active); a.setAttribute('aria-selected', String(i === active)); });
      items[active].scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      clearTimeout(searchTimer); paintSearch.call(null);
      var all = results.querySelectorAll('.sr-item');
      var pick = items.length && active >= 0 && items[active] && all[active] ? all[active] : all[0];
      if (pick) { location.hash = pick.getAttribute('href'); search.value = ''; closeSearch(); search.blur(); }
    } else if (ev.key === 'Escape') { search.value = ''; closeSearch(); search.blur(); }
  });
  results.addEventListener('click', function (ev) { if (ev.target.closest('.sr-item')) { search.value = ''; closeSearch(); search.blur(); } });

  $('btnDownload').addEventListener('click', openDownloads);
  $('btnIstat').addEventListener('click', function () { $('istatBody').innerHTML = istatModalHTML(); openOverlay('istatOverlay'); $('istatBody').scrollTop = 0; });
  $('btnTheme').addEventListener('click', function () {
    var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('atlas-theme', next); } catch (e) { /* storage may be unavailable on file:// */ }
    if (sheet) drawSheetLineage();
  });
  $('skipLink').addEventListener('click', function (ev) { ev.preventDefault(); $('main').focus(); });

  document.addEventListener('click', function (ev) {
    if (!ev.target.closest('.search')) closeSearch();
    if (ev.target.classList && ev.target.classList.contains('overlay')) { closeOverlay(ev.target.id); return; }
    var close = ev.target.closest('[data-close]');
    if (close) { closeOverlay(close.closest('.overlay').id); return; }
    var step = ev.target.closest('a.pstep');
    if (step) {
      if (step.getAttribute('aria-selected') === 'true') { ev.preventDefault(); return; }
      if (!ev.metaKey && !ev.ctrlKey && !ev.shiftKey) { pendingNote = step.getAttribute('data-note') || ''; keepScroll = true; refocusYear = step.getAttribute('data-year'); }
      return;
    }
    var tab = ev.target.closest('a[data-tab]');
    if (tab) { keepScroll = tab.getAttribute('href') !== (location.hash || '#/'); return; }
    var src = ev.target.closest('[data-src]');
    if (src) { ev.preventDefault(); openNodeScan(src.getAttribute('data-src'), src.getAttribute('data-ctx')); return; }
    var node = ev.target.closest('[data-node]');
    if (node) { activateNode(node.getAttribute('data-node')); return; }
    var cat = ev.target.closest('[data-cat]');
    if (cat) {
      var path = cat.getAttribute('data-cat'), c = CATALOG_BY_PATH.get(path) || { path: path };
      var page = cat.getAttribute('data-catpage') || '';
      $('pdfSplit').classList.add('solo'); $('pdfSide').innerHTML = '';
      $('pdfNewTab').hidden = false; $('pdfDownload').hidden = false;
      showPdf(c.path, page, catalogTitle(c), fileName(c.path) + (page ? ' · page ' + page : ''));
      openOverlay('pdfOverlay');
      return;
    }
    var stream = ev.target.closest('[data-stream]');
    if (stream) {
      dlFilter.stream = stream.getAttribute('data-stream');
      stream.parentNode.querySelectorAll('[data-stream]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === stream)); });
      $('dlList').innerHTML = catalogListHTML();
      return;
    }
    var ds = ev.target.closest('a[data-dataset]');
    if (ds) { handleDataset(ev, ds); return; }
    var act = ev.target.closest('[data-act]');
    if (act) handleAction(act);
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && openStack.length) { closeOverlay(openStack[openStack.length - 1]); return; }
    if (ev.key === 'Tab' && openStack.length) { trapFocus(ev); return; }
    var tag = (ev.target.tagName || '').toLowerCase();
    if (ev.key === '/' && !openStack.length && tag !== 'input' && tag !== 'textarea' && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); search.focus(); }
    if (ev.key === ' ' && ev.target.matches && ev.target.matches('a.pstep')) { ev.preventDefault(); ev.target.click(); return; }
    var svgHit = (ev.key === 'Enter' || ev.key === ' ') && ev.target.closest && ev.target.closest('g[data-node], g[data-src]');
    if (svgHit) {
      ev.preventDefault();
      if (svgHit.hasAttribute('data-src')) openNodeScan(svgHit.getAttribute('data-src'), svgHit.getAttribute('data-ctx'));
      else activateNode(svgHit.getAttribute('data-node'));
    }
  });

  document.addEventListener('mouseover', function (ev) { var el = ev.target.closest && ev.target.closest('[data-tip]'); if (el) showTip(el); else if (tipTarget) hideTip(); });
  document.addEventListener('focusin', function (ev) { var el = ev.target.closest && ev.target.closest('[data-tip]'); if (el) showTip(el); });
  document.addEventListener('focusout', hideTip);
  window.addEventListener('scroll', hideTip, { passive: true });
  window.addEventListener('hashchange', function () {
    render();
    if (refocusYear) {
      var again = document.querySelector('a.pstep[data-year="' + refocusYear + '"]');
      if (again) again.focus({ preventScroll: true });
      refocusYear = '';
    }
  });

  $('foot').textContent = 'Boundary events follow ISTAT SITUAS. Census values are OCR extractions: check the cropped scan before citing a figure.' +
    (META.generated_at ? ' Data build ' + META.generated_at + '.' : '');
  render();
}
var refocusYear = '';
function trapFocus(ev) {
  var box = $(openStack[openStack.length - 1]);
  var f = Array.from(box.querySelectorAll('a[href],button:not([disabled]),input,iframe,[tabindex="0"]')).filter(function (x) { return x.offsetParent !== null; });
  if (!f.length) return;
  var first = f[0], last = f[f.length - 1], inside = box.contains(document.activeElement);
  if (ev.shiftKey && (document.activeElement === first || !inside)) { ev.preventDefault(); last.focus(); }
  else if (!ev.shiftKey && (document.activeElement === last || !inside)) { ev.preventDefault(); first.focus(); }
}
function activateNode(id) {
  var n = NODES[id];
  if (!n) return;
  hideTip();
  if (!sheet || sheet.t.id !== id) location.hash = hrefNode(n);
}
function handleDataset(ev, link) {
  /* over HTTP the ordinary download link works; from file:// use the embedded gzip copy */
  if (location.protocol !== 'file:') return;
  var id = link.getAttribute('data-dataset');
  var bundle = window.CSV_BUNDLE && window.CSV_BUNDLE[id];
  if (!bundle || typeof DecompressionStream === 'undefined') return;
  ev.preventDefault();
  var name = link.getAttribute('download'), href = link.getAttribute('href');
  var status = $('dlStatus');
  if (status) status.textContent = 'Preparing ' + name + '…';
  var job;
  try { job = decompressDataset(bundle); } catch (e) { job = Promise.reject(e); }
  job.then(function (blob) {
    saveBlob(name, new Blob([blob], { type: 'text/csv;charset=utf-8' }));
    if (status) status.textContent = '';
  }).catch(function () {
    if (status) status.textContent = 'The embedded copy could not be unpacked; opening the file in the datasets folder instead.';
    var a = document.createElement('a');
    a.setAttribute('href', href); a.setAttribute('download', name);
    document.body.appendChild(a); a.click(); a.remove();
  });
}
function handleAction(btn) {
  var act = btn.getAttribute('data-act');
  if (act === 'export-view') {
    var x = currentView.exporter && currentView.exporter();
    if (x) saveCSV(x.filename, x.header, x.rows);
    return;
  }
  if (act === 'export-full') {
    var full = fullYearExport(currentView.scope.y);
    saveCSV(full.filename, full.header, full.rows);
    return;
  }
  if (!sheet) return;
  var t = sheet.t;
  if (act === 'lineage-whole') { sheet.whole = !sheet.whole; drawSheetLineage(); }
  else if (act === 'lineage-svg') {
    var sc = lineageScope(t, sheet.whole);
    saveBlob('lineage_' + t.code + '_' + slug(nameOf(t)) + '_' + t.yr + '.svg', new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + lineageSVG(t, sc.ids, sc.eidx, LIGHT_PAL, true)], { type: 'image/svg+xml' }));
  } else if (act === 'ledger-all') { $('ledgerHost').innerHTML = ledgerHTML(t, true); }
  else if (act === 'more-src') { sheet.expanded[btn.getAttribute('data-year')] = true; $('sourcesHost').innerHTML = sourceCards(t, sheet.expanded); }
  else if (act === 'derivation-csv') {
    saveCSV('comune_' + t.code + '_' + t.yr + '_derivation.csv', ['boundary_year', 'istat_code', 'municipality', 'sigla', 'variable', 'final_value', 'weighted', 'method', 'derivation'],
      reconRows(t).map(function (r) { return [t.yr, t.code, nameOf(t), provOf(t), r.variable, r.value, r.weighted ? 1 : 0, r.r.method, plainText(r.r.deriv)]; }));
  }
}

/* exposed for headless checks; unused by the page itself */
window.ATLAS_DEBUG = {
  parseHash: parseHash, ownPath: ownPath, describe: describe, reconRows: reconRows, universe: universe, counterpart: counterpart, transition: transition,
  mapRegion: mapRegion, runSearch: runSearch, contextPdfs: contextPdfs, fullYearExport: fullYearExport, lineageSVG: lineageSVG, lineageScope: lineageScope,
  palette: LIGHT_PAL, contributions: contributions, eventUrl: eventUrl, istatModalHTML: istatModalHTML, csvText: csvText, nodes: NODES
};

window.ATLAS_BRIDGE = Object.freeze({ openScan: openNodeScan, downloadCSV: saveCSV, rerender: render });

if (hasDOM && document.getElementById('main')) init();
})();
