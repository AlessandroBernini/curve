// Core v2: geometria strada -> curve -> range di velocità -> confronto con traccia GPS.
// Nessuna dipendenza dal DOM.
const R_EARTH = 6371008.8;

function makeProj(lon0, lat0) {
  const la0 = lat0 * Math.PI / 180, lo0 = lon0 * Math.PI / 180, c = Math.cos(la0);
  return {
    fwd: (lon, lat) => [((lon * Math.PI / 180) - lo0) * c * R_EARTH, ((lat * Math.PI / 180) - la0) * R_EARTH],
    inv: (x, y) => [(x / (c * R_EARTH) + lo0) * 180 / Math.PI, (y / R_EARTH + la0) * 180 / Math.PI],
  };
}

// Ricampiona la polilinea a passo costante ds (m). out[k] sta a distanza k*ds.
function resample(xy, ds) {
  const out = [xy[0].slice()];
  let cum = 0, next = ds;
  for (let i = 1; i < xy.length; i++) {
    const dx = xy[i][0] - xy[i - 1][0], dy = xy[i][1] - xy[i - 1][1];
    const L = Math.hypot(dx, dy);
    if (L === 0) continue;
    while (cum + L >= next) {
      const t = (next - cum) / L;
      out.push([xy[i - 1][0] + dx * t, xy[i - 1][1] + dy * t]);
      next += ds;
    }
    cum += L;
  }
  // non perdere l'ultimo tratto (fino a ds metri)
  const last = xy[xy.length - 1], lp = out[out.length - 1];
  if (Math.hypot(last[0] - lp[0], last[1] - lp[1]) > 1) out.push(last.slice());
  return out;
}

// Curvatura con segno (1/m), metodo di Menger su tre punti a distanza w campioni. Positivo = sinistra.
function curvature(pts, w) {
  const n = pts.length, k = new Array(n).fill(0);
  for (let i = w; i < n - w; i++) {
    const A = pts[i - w], B = pts[i], C = pts[i + w];
    const ab = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const bc = Math.hypot(C[0] - B[0], C[1] - B[1]);
    const ca = Math.hypot(A[0] - C[0], A[1] - C[1]);
    const cross = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
    const den = ab * bc * ca;
    k[i] = den > 1e-9 ? 2 * cross / den : 0;
  }
  return k;
}

function movingAvg(a, win) {
  const h = Math.floor(win / 2), out = new Array(a.length).fill(0);
  for (let i = 0; i < a.length; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - h); j <= Math.min(a.length - 1, i + h); j++) { s += a[j]; c++; }
    out[i] = s / c;
  }
  return out;
}

// Scala rally: 1 = più stretta, 6 = più dolce.
function severity(R) {
  if (R < 20) return 1;
  if (R < 40) return 2;
  if (R < 70) return 3;
  if (R < 110) return 4;
  if (R < 170) return 5;
  return 6;
}

// Trova le curve; unisce quelle nella stessa direzione a meno di mergeGap metri.
function detectCurves(kRaw, ds, opt) {
  const o = Object.assign({ enter: 1 / 200, exit: 1 / 300, minAngleDeg: 12, minLen: 15, mergeGap: 50 }, opt);
  const k = movingAvg(kRaw, 5);
  const found = [];
  let i = 0;
  while (i < k.length) {
    if (Math.abs(k[i]) >= o.enter) {
      const sign = Math.sign(k[i]);
      let s = i, e = i;
      while (e + 1 < k.length && Math.sign(k[e + 1]) === sign && Math.abs(k[e + 1]) >= o.exit) e++;
      while (s - 1 >= 0 && Math.sign(k[s - 1]) === sign && Math.abs(k[s - 1]) >= o.exit) s--;
      let kmax = 0, ang = 0;
      for (let j = s; j <= e; j++) { kmax = Math.max(kmax, Math.abs(kRaw[j])); ang += Math.abs(kRaw[j]) * ds; }
      const len = (e - s + 1) * ds, angDeg = ang * 180 / Math.PI;
      if (angDeg >= o.minAngleDeg && len >= o.minLen) found.push({ s, e, dirSign: sign, kmax });
      i = e + 1;
    } else i++;
  }
  const merged = [];
  for (const c of found) {
    const p = merged[merged.length - 1];
    if (p && p.dirSign === c.dirSign && (c.s - p.e) * ds <= o.mergeGap) {
      p.e = c.e; p.kmax = Math.max(p.kmax, c.kmax); p.merged = true;
    } else merged.push(Object.assign({}, c));
  }
  const curves = merged.map((c) => {
    let ang = 0;
    for (let j = c.s; j <= c.e; j++) ang += Math.abs(kRaw[j]) * ds;
    return {
      s: c.s, e: c.e, dir: c.dirSign > 0 ? 'S' : 'D', R: 1 / c.kmax,
      angDeg: ang * 180 / Math.PI, len: (c.e - c.s + 1) * ds, startM: c.s * ds, merged: !!c.merged, tipo: 'curva',
    };
  });
  for (let c = 0; c < curves.length; c++)
    curves[c].gapNext = c + 1 < curves.length ? (curves[c + 1].s - curves[c].e) * ds : null;
  return curves;
}

// Manovre OSRM -> tipo di punto. noRange = non si dà un range di velocità (non è una curva guidata).
const MANOVRE = {
  'roundabout': ['rotonda', true], 'rotary': ['rotonda', true], 'roundabout turn': ['rotonda', true],
  'exit roundabout': ['rotonda', true], 'exit rotary': ['rotonda', true],
  'turn': ['incrocio', true], 'end of road': ['incrocio', true],
  'depart': ['partenza/arrivo', true], 'arrive': ['partenza/arrivo', true],
  'fork': ['svincolo', false], 'merge': ['svincolo', false], 'on ramp': ['svincolo', false], 'off ramp': ['svincolo', false],
};
const NO_RANGE = new Set(['rotonda', 'incrocio', 'partenza/arrivo']);

function nearestIdx(pts, x, y) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const d = (pts[i][0] - x) ** 2 + (pts[i][1] - y) ** 2;
    if (d < bd) { bd = d; bi = i; }
  }
  return bi;
}

// steps: [{type, location:[lon,lat]}]. Segna le curve vicine (±40 m) a una manovra.
function flagManeuvers(curves, pts, proj, steps, margin) {
  const m = margin == null ? 4 : margin;
  const prio = { 'rotonda': 3, 'incrocio': 2, 'partenza/arrivo': 1, 'svincolo': 0, 'curva': -1 };
  for (const st of steps || []) {
    const kind = MANOVRE[st.type];
    if (!kind || !st.location) continue;
    const [x, y] = proj.fwd(st.location[0], st.location[1]);
    const idx = nearestIdx(pts, x, y);
    for (const c of curves) {
      if (idx >= c.s - m && idx <= c.e + m && prio[kind[0]] > prio[c.tipo]) c.tipo = kind[0];
    }
  }
}

// Range di velocità (km/h): v = sqrt(k * a_lat * R)
function speedRange(R, aLat, kLow, kHigh, cap) {
  const f = (k) => Math.min(cap, 3.6 * Math.sqrt(k * aLat * R));
  return [f(kLow), f(kHigh)];
}
const round5 = (v) => Math.round(v / 5) * 5;

function analyze(lonlat, params, steps) {
  const p = Object.assign({ ds: 10, w: 3, aLat: 4.0, kLow: 0.5, kHigh: 0.75, cap: 130 }, params);
  const proj = makeProj(lonlat[0][0], lonlat[0][1]);
  const xy = lonlat.map(([lo, la]) => proj.fwd(lo, la));
  const pts = resample(xy, p.ds);
  const kRaw = curvature(pts, p.w);
  const curves = detectCurves(kRaw, p.ds, p.detect);
  flagManeuvers(curves, pts, proj, steps);
  const rows = curves.map((c, i) => {
    const noRange = NO_RANGE.has(c.tipo);
    const [lo, hi] = speedRange(c.R, p.aLat, p.kLow, p.kHigh, p.cap);
    c.lo = lo; c.hi = hi;   // non arrotondati, usati nel confronto
    return {
      n: i + 1,
      km: +(c.startM / 1000).toFixed(2),
      tipo: c.tipo,
      lunghezza_m: Math.round(c.len),
      direzione: c.dir,
      raggio_min_m: Math.round(c.R),
      angolo_gradi: Math.round(c.angDeg),
      gravita: severity(c.R),
      v_min_kmh: noRange ? '' : round5(lo),
      v_max_kmh: noRange ? '' : round5(hi),
      distanza_prossima_m: c.gapNext === null ? '' : Math.round(c.gapNext),
    };
  });
  const latlngs = pts.map(([x, y]) => { const [lo, la] = proj.inv(x, y); return [la, lo]; });
  return { rows, curves, latlngs, pts, proj, params: p, ds: p.ds, totalM: (pts.length - 1) * p.ds };
}

// ---------- Traccia GPS ----------
// trace: [{t (ms), lat, lon, v (m/s o null), acc (m)}]. Riempie le velocità mancanti.
function fillSpeeds(trace) {
  const out = trace.map((f) => Object.assign({}, f));
  const proj = out.length ? makeProj(out[0].lon, out[0].lat) : null;
  for (let i = 0; i < out.length; i++) {
    if (out[i].v == null || out[i].v < 0 || Number.isNaN(out[i].v)) {
      if (i === 0) { out[i].v = 0; continue; }
      const [x1, y1] = proj.fwd(out[i - 1].lon, out[i - 1].lat), [x2, y2] = proj.fwd(out[i].lon, out[i].lat);
      const dt = (out[i].t - out[i - 1].t) / 1000;
      out[i].v = dt > 0 ? Math.hypot(x2 - x1, y2 - y1) / dt : 0;
    }
  }
  return out;
}

// Per ogni fix, l'indice del campione di percorso più vicino (-1 se troppo lontano). Procede solo in avanti.
function matchTrace(pts, proj, trace, maxDist) {
  const md = maxDist || 30, idxs = [];
  let prev = -1, good = 0, lost = 0;      // good = ultimo indice agganciato (si cerca solo in avanti)
  for (const f of trace) {
    const [x, y] = proj.fwd(f.lon, f.lat);
    const lim = Math.max(md, Math.min(f.acc || 0, 80) * 1.5), lim2 = lim * lim;
    let lo, hi;
    if (prev >= 0) { lo = Math.max(0, prev - 5); hi = Math.min(pts.length - 1, prev + 80); }
    else { lo = good; hi = Math.min(pts.length - 1, good + 1500); }   // dopo una perdita: avanti, max ~15 km
    let bi = -1, bd = Infinity;
    if (prev < 0 && good === 0) {
      // primo aggancio: il primo punto entro il limite, poi si affina localmente (andata/ritorno sulla stessa strada)
      for (let i = 0; i < pts.length; i++) {
        if ((pts[i][0] - x) ** 2 + (pts[i][1] - y) ** 2 <= lim2) {
          for (let j = i; j < Math.min(pts.length, i + 30); j++) {
            const d = (pts[j][0] - x) ** 2 + (pts[j][1] - y) ** 2;
            if (d < bd) { bd = d; bi = j; }
          }
          break;
        }
      }
    } else {
      for (let i = lo; i <= hi; i++) {
        const d = (pts[i][0] - x) ** 2 + (pts[i][1] - y) ** 2;
        if (d < bd) { bd = d; bi = i; }
      }
    }
    if (bi < 0 || bd > lim2) {
      idxs.push(-1);
      if (++lost > 10) prev = -1;
    } else { idxs.push(bi); prev = bi; good = bi; lost = 0; }
  }
  return idxs;
}

function median(a) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function compareTrace(an, traceIn) {
  const trace = fillSpeeds(traceIn), idxs = matchTrace(an.pts, an.proj, trace);
  const rows = [];
  an.curves.forEach((c, i) => {
    const r = an.rows[i];
    const inCurve = [], before = [];
    trace.forEach((f, j) => {
      const id = idxs[j];
      if (id < 0) return;
      if (id >= c.s && id <= c.e) inCurve.push(f.v);
      else if (id >= c.s - 8 && id < c.s) before.push(f.v);
    });
    const vmin = inCurve.length >= 2 ? Math.min(...inCurve) * 3.6 : null;   // con 1 solo punto il dato non è affidabile
    const vin = before.length ? before.reduce((a, b) => a + b, 0) / before.length * 3.6 : null;
    const noRange = NO_RANGE.has(c.tipo);
    let esito = 'n/d';
    if (noRange) esito = '—';
    else if (vmin !== null) esito = vmin < c.lo ? 'più lento' : vmin > c.hi ? 'più veloce' : 'nel range';
    const aReal = (vmin !== null && !noRange) ? (vmin / 3.6) ** 2 / c.R : null;
    const rall = (vmin !== null && vin !== null && vin > 0) ? Math.round((1 - vmin / vin) * 100) : '';
    rows.push({
      n: r.n, tipo: c.tipo, raggio_min_m: r.raggio_min_m, v_min_cons: r.v_min_kmh, v_max_cons: r.v_max_kmh,
      v_ingresso_kmh: vin === null ? '' : Math.round(vin), v_min_reale_kmh: vmin === null ? '' : Math.round(vmin),
      n_fix: inCurve.length, rallent_pct: rall, a_lat_reale: aReal === null ? '' : +aReal.toFixed(2),
      k_implicito: aReal === null ? '' : +(aReal / an.params.aLat).toFixed(2), esito,
    });
  });
  const ks = rows.filter((r) => !NO_RANGE.has(r.tipo) && r.n_fix >= 2 && r.raggio_min_m <= 150 && r.k_implicito !== '' && r.v_min_reale_kmh >= 10)
    .map((r) => r.k_implicito);
  const cnt = (e) => rows.filter((r) => r.esito === e).length;
  return {
    rows,
    summary: {
      fix_totali: trace.length, fix_agganciati: idxs.filter((x) => x >= 0).length,
      nel_range: cnt('nel range'), piu_lenti: cnt('più lento'), piu_veloci: cnt('più veloce'), nd: cnt('n/d'),
      k_implicito_mediano: median(ks), curve_usate_per_k: ks.length,
    },
  };
}

// passes: [{n: numero curve, rows: [{v: v_min reale km/h, f: n punti}]}] salvati su passaggi diversi della stessa strada.
// Per ogni curva si tiene il passaggio più veloce: il traffico peggiora solo alcuni passaggi.
function bestOfPasses(an, passes) {
  const ok = passes.filter((p) => p.n === an.curves.length);
  const rows = an.curves.map((c, i) => {
    const r = an.rows[i], noRange = NO_RANGE.has(c.tipo);
    let best = null, cnt = 0;
    for (const p of ok) {
      const q = p.rows[i];
      if (!q || q.v === '' || q.v == null || q.f < 2 || q.v < 10) continue;
      cnt++; if (best === null || q.v > best) best = q.v;
    }
    const a = best === null ? null : (best / 3.6) ** 2 / c.R;
    let esito = 'n/d';
    if (noRange) esito = '—'; else if (best !== null) esito = best < c.lo ? 'più lento' : best > c.hi ? 'più veloce' : 'nel range';
    return {
      n: r.n, tipo: c.tipo, raggio_min_m: r.raggio_min_m, v_min_cons: r.v_min_kmh, v_max_cons: r.v_max_kmh,
      v_migliore_kmh: best === null ? '' : best, passaggi: cnt,
      a_lat: (a === null || noRange) ? '' : +a.toFixed(2), k_implicito: (a === null || noRange) ? '' : +(a / an.params.aLat).toFixed(2), esito,
    };
  });
  const ks = rows.filter((r) => r.k_implicito !== '' && r.raggio_min_m <= 150).map((r) => r.k_implicito);
  return { rows, passes: ok.length, scartati: passes.length - ok.length, k_mediano: median(ks), curve_usate: ks.length };
}

function toCSV(rows) {
  if (!rows.length) return '';
  const h = Object.keys(rows[0]);
  return [h.join(','), ...rows.map((r) => h.map((k) => r[k]).join(','))].join('\n');
}

if (typeof module !== 'undefined')
  module.exports = { analyze, toCSV, bestOfPasses, resample, curvature, makeProj, severity, compareTrace, matchTrace, fillSpeeds };
