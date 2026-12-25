/* Echte gevels en rechte daken uit gewone luchtfoto's.
   Op een luchtfoto ligt een punt op hoogte z verschoven over k*z meter (k = kanteling, per plek en per jaar anders).
   1. schatK: zoek de k waarbij de dakranden uit 3DBAG op de randen in de foto vallen.
   2. strook: lees elke gevel uit het jaar waarin hij het best zichtbaar is.
   Alle maten lokaal: x = oost, y = noord, z = hoogte boven maaiveld. */
export const JAREN = Array.from({ length: 6 }, (_, i) => `${new Date().getFullYear() - i}_orthoHR`);   // jaren die niet bestaan vallen vanzelf af
const rust = () => new Promise(r => setTimeout(r));
const WMS = 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0';

/* beeld: {d: RGBA, n: pixels, R: halve breedte in m} */
export async function haalBeeld(laag, cx, cy, R, n, bron = WMS) {
  const c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true }), k = Math.ceil(n / 2048), s = n / k, m = 2 * R / k;
  await Promise.all(Array.from({ length: k * k }, async (_, q) => {
    const i = q % k, j = q / k | 0, bb = [cx - R + i * m, cy + R - (j + 1) * m, cx - R + (i + 1) * m, cy + R - j * m];
    const r = await fetch(`${bron}?service=WMS&version=1.3.0&request=GetMap&layers=${laag}&styles=&crs=EPSG:28992&bbox=${bb.join()}&width=${s}&height=${s}&format=image/jpeg`, { signal: AbortSignal.timeout(20000) }); const b = await r.blob(); if (!/^image/.test(b.type)) throw new Error('geen beeld ' + laag);
    const im = await createImageBitmap(b); g.drawImage(im, i * s, j * s, s, s); im.close();
  }));
  const d = g.getImageData(0, 0, n, n).data; let wit = 0; for (let i = 0; i < d.length; i += 4004) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) wit++; if (wit > d.length / 4004 * .3) throw new Error('geen beeld hier ' + laag);
  c.width = c.height = 1; return { d, n, R };
}
function helling(b, stap) {                      // helderheid en verloop op ~0,25 m
  const m = Math.round(2 * b.R / stap), L = new Float32Array(m * m), f = b.n / m, GX = new Float32Array(m * m), GY = new Float32Array(m * m), q = Math.max(1, Math.round(f));
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let s = 0, t = 0; const x0 = i * f | 0, y0 = j * f | 0; for (let y = y0; y < y0 + q && y < b.n; y += Math.max(1, q >> 1)) for (let x = x0; x < x0 + q && x < b.n; x += Math.max(1, q >> 1)) { const p = (y * b.n + x) * 4; s += b.d[p] * .35 + b.d[p + 1] * .5 + b.d[p + 2] * .15; t++; } L[j * m + i] = s / t; }
  for (let j = 1; j < m - 1; j++) for (let i = 1; i < m - 1; i++) { const p = j * m + i, gx = L[p + 1] - L[p - 1], gy = L[p - m] - L[p + m], l = Math.hypot(gx, gy), w = l > 1 ? Math.min(l, 40) / l : 0; GX[p] = gx * w; GY[p] = gy * w; }
  return { m, GX, GY, R: b.R };
}
const KM = .48, KS = .03, KN = Math.round(2 * KM / KS) + 1;
/* panden: {m:[x,y], H, r:[[x1,y1,z1,x2,y2,z2],...] dakranden}; geeft per pand [kx, ky, zekerheid] */
export async function schatK(beeld, panden, max = 420) {
  const G = helling(beeld, Math.max(.25, 2 * beeld.R / beeld.n)), kaarten = [], sc = G.m / (2 * G.R), eis = [...panden].sort((a, b) => b.H * b.r.length - a.H * a.r.length)[max], grens = eis ? eis.H * eis.r.length : 0; let t0 = performance.now();
  for (const p of panden) {
    if (p.H * p.r.length < grens) { kaarten.push(null); continue; } if (performance.now() - t0 > 14) { await rust(); t0 = performance.now(); }
    const S = []; if (p.H > 3.2) for (const [x1, y1, z1, x2, y2, z2] of p.r) { const l = Math.hypot(x2 - x1, y2 - y1); if (l < .8) continue; const nx = -(y2 - y1) / l, ny = (x2 - x1) / l, n = Math.min(24, Math.ceil(l / .6)); for (let i = 0; i < n; i++) { const t = (i + .5) / n; S.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, z1 + (z2 - z1) * t, nx, ny); } }
    if (S.length < 40) { kaarten.push(null); continue; } const K = new Float32Array(KN * KN), st = Math.max(1, Math.ceil(S.length / 5 / 160)) * 5; let gem = 0;
    for (let b = 0; b < KN; b++) for (let a = 0; a < KN; a++) { const kx = -KM + a * KS, ky = -KM + b * KS; let s = 0, n = 0; for (let i = 0; i < S.length; i += st) { const x = (S[i] + kx * S[i + 2] + G.R) * sc | 0, y = (G.R - S[i + 1] - ky * S[i + 2]) * sc | 0; n++; if (x < 1 || y < 1 || x >= G.m - 1 || y >= G.m - 1) continue; const q = y * G.m + x; s += Math.abs(G.GX[q] * S[i + 3] + G.GY[q] * S[i + 4]); } K[b * KN + a] = s / n; gem += s / n; }
    gem /= KN * KN; let v = 0; for (const q of K) v += (q - gem) ** 2; v = Math.sqrt(v / K.length) || 1; for (let i = 0; i < K.length; i++) K[i] = (K[i] - gem) / v; kaarten.push(K);
  }
  const uit = [], met = panden.map((p, j) => j).filter(j => kaarten[j]); for (let i = 0; i < panden.length; i++) { const p = panden[i]; if (performance.now() - t0 > 14) { await rust(); t0 = performance.now(); }
    uit.push((() => { const T = new Float32Array(KN * KN); let w = 0; for (const j of met) { const K = kaarten[j], d = Math.hypot(p.m[0] - panden[j].m[0], p.m[1] - panden[j].m[1]); if (d > 75) continue; const g = Math.exp(-d * d / 1250) * Math.min(2, panden[j].H / 7) * (i === j ? 1.6 : 1); w += g; for (let q = 0; q < T.length; q++) T[q] += K[q] * g; }
    if (w < .3) return [0, 0, 0]; let bi = 0, tw = -1e9; for (let q = 1; q < T.length; q++) if (T[q] > T[bi]) bi = q; const a = bi % KN, b = bi / KN | 0; for (let q = 0; q < T.length; q++) if (Math.hypot(q % KN - a, (q / KN | 0) - b) > 4) tw = Math.max(tw, T[q]);
    const par = (l, m, r) => { const d = l - 2 * m + r; return d < 0 ? Math.max(-.5, Math.min(.5, (l - r) / (2 * d))) : 0; }, fa = a > 0 && a < KN - 1 ? par(T[bi - 1], T[bi], T[bi + 1]) : 0, fb = b > 0 && b < KN - 1 ? par(T[bi - KN], T[bi], T[bi + KN]) : 0;
    return [-KM + (a + fa) * KS, -KM + (b + fb) * KS, (T[bi] - tw) / w]; })());
  }
  return uit;
}
/* Gevel a->b met hoogte H rechttrekken: w x h pixels, bovenste rij = bovenkant */
export function strook(beeld, a, b, H, k, w, h) {
  const uit = new Uint8ClampedArray(w * h * 4), s = beeld.n / (2 * beeld.R), D = beeld.d, n = beeld.n;
  for (let j = 0; j < h; j++) { const z = H * (1 - (j + .5) / h); for (let i = 0; i < w; i++) { const t = (i + .5) / w, X = (a[0] + (b[0] - a[0]) * t + k[0] * z + beeld.R) * s - .5, Y = (beeld.R - a[1] - (b[1] - a[1]) * t - k[1] * z) * s - .5, x0 = Math.floor(X), y0 = Math.floor(Y), o = (j * w + i) * 4; if (x0 < 0 || y0 < 0 || x0 >= n - 1 || y0 >= n - 1) continue; const fx = X - x0, fy = Y - y0, p = (y0 * n + x0) * 4; for (let c = 0; c < 3; c++) uit[o + c] = (D[p + c] * (1 - fx) + D[p + 4 + c] * fx) * (1 - fy) + (D[p + n * 4 + c] * (1 - fx) + D[p + n * 4 + 4 + c] * fx) * fy; uit[o + 3] = 255; } }
  return { d: uit, w, h };
}

/* Ramen en deuren herkennen in een rechtgetrokken strook (12 px per meter).
   Een raam is een vlek die lichter (kozijn, vitrage) of donkerder (glas) is dan de muur en in beide richtingen kort is.
   Geeft { ramen: [[x0, x1, y0, y1, soort]] in meters, soort 1 licht kozijn, 2 donker, 3 deur; muur: [r,g,b]; groen; zeker } */
export const PPM = 12;
function lijnfilter(A, w, h, len, horiz, max) {   // opening/sluiting met een lijnstuk (Van Herk: even snel voor elke lengte)
  const uit = new Float32Array(A.length), tmp = new Float32Array(A.length), n = horiz ? w : h, m = horiz ? h : w, s = horiz ? 1 : w, t = horiz ? w : 1, k = Math.max(1, Math.min(len >> 1, n)), q = 2 * k + 1, N = n + 2 * k, B = new Float32Array(N), G = new Float32Array(N), H = new Float32Array(N);
  const pas = (van, naar, f, leeg) => { for (let j = 0; j < m; j++) { B.fill(leeg); for (let i = 0; i < n; i++) B[i + k] = van[j * t + i * s]; for (let i = 0; i < N; i++) G[i] = i % q ? f(G[i - 1], B[i]) : B[i]; for (let i = N - 1; i >= 0; i--) H[i] = i === N - 1 || i % q === q - 1 ? B[i] : f(H[i + 1], B[i]); for (let i = 0; i < n; i++) naar[j * t + i * s] = f(H[i], G[i + 2 * k]); } };
  pas(A, tmp, max ? Math.max : Math.min, max ? -1e9 : 1e9); pas(tmp, uit, max ? Math.min : Math.max, max ? 1e9 : -1e9); return uit;
}
/* Steenkleur zoals bij daglicht. In de zon: nevel eraf. In de schaduw: teruggerekend met de verhouding tussen zon- en schaduwgevels in dezelfde foto. */
export const inZon = m => m[0] * .35 + m[1] * .5 + m[2] * .15 > 112 && m[0] > m[2] * .99;
const midden = (l, c) => { const s = l.map(v => v[c]).sort((a, b) => a - b); return s[s.length >> 1]; }, stevig = (c, f) => { const l = c[0] * .35 + c[1] * .5 + c[2] * .15; return c.map(v => l + (v - l) * f); };
export const nevel = m => [(m[0] - 14) * 1.03, (m[1] - 21) * 1.03, (m[2] - 30) * 1.03];
export function lichtmaat(muren, ref) {      // muren van een jaar -> versterking voor schaduwgevels
  const b = muren.filter(m => !inZon(m)); return b.length > 5 ? [0, 1, 2].map(c => Math.min(5, Math.max(.8, ref[c] / Math.max(10, midden(b, c))))) : [2.4, 2, 1.65];
}
export const zonmaat = muren => { const a = muren.filter(inZon).map(nevel); return a.length > 14 ? [0, 1, 2].map(c => midden(a, c) * .82) : [148, 122, 104]; };
export function daglicht(m, maat) {
  const z = inZon(m), t = Math.min(1, Math.max(0, (m[2] / Math.max(8, m[0]) - 1.05) / .2)), l = m[0] * .35 + m[1] * .5 + m[2] * .15, vlak = Math.min(1.5, 165 / Math.max(40, l));
  const c = stevig(z ? nevel(m) : m.map((v, i) => v * (vlak + (maat[i] - vlak) * t)), z ? 1.35 : 1.3).map(v => v * (z ? .82 + .17 * Math.min(1, Math.max(0, (l - 165) / 45)) : .82));
  c[1] = Math.min(c[1], (c[0] + Math.min(c[0], c[2])) / 2 + 5); c[2] = Math.min(c[2], c[0] * 1.03); const top = Math.max(...c), l2 = c[0] * .35 + c[1] * .5 + c[2] * .15, ch = (top - Math.min(...c)) / Math.max(1, top);
  return (ch > .46 ? c.map(v => l2 + (v - l2) * .46 / ch) : c).map(v => Math.min(222, Math.max(24, v)));     // steen en stuc zijn warm of grijs, nooit fel
}
export function ramen(st, z) {
  const { d, w, h, m: mk } = st, N = w * h, L = new Float32Array(N); let gr = 0, leeg = 0;
  if (mk) { const l = []; for (let i = 0; i < N; i += 3) if (mk[i]) l.push(i); l.sort((a, b) => d[a * 4 + 1] - d[b * 4 + 1]); const q = l[l.length >> 1] || 0; for (let i = 0; i < N; i++) if (!mk[i]) for (let c = 0; c < 3; c++) d[i * 4 + c] = d[q * 4 + c]; }
  for (let i = 0; i < N; i++) { const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2]; if (!d[i * 4 + 3]) leeg++; L[i] = r * .35 + g * .5 + b * .15; if (g > r * 1.06 + 3 && g > b * 1.08 + 3) gr++; }
  const uit = { ramen: [], groen: gr / N, leeg: leeg / N, zeker: 0, muur: null, licht: 0 }; if (leeg / N > .1) return uit;
  const lh = Math.round(2.8 * PPM), lv = Math.round(2.3 * PPM), oh = lijnfilter(L, w, h, lh, true, false), ov = lijnfilter(L, w, h, Math.min(lv, h * 2), false, false), sh = lijnfilter(L, w, h, lh, true, true), sv = lijnfilter(L, w, h, Math.min(lv, h * 2), false, true);
  const V = new Float32Array(N), T = new Uint8Array(N); let som = [];
  for (let i = 0; i < N; i++) { const a = L[i] - Math.max(oh[i], ov[i]), b = Math.min(sh[i], sv[i]) - L[i]; V[i] = Math.max(a, b); T[i] = a >= b ? 1 : 2; }
  // muurkleur: de meest voorkomende tint buiten de vlekken
  som = Array.from(V).sort((a, b) => a - b); const mid = som[N >> 1], p95 = som[N * .95 | 0], dr = Math.max(11, mid * 2.2, p95 * .42), H = new Float32Array(4096), kan = []; let mb = 0;
  for (let i = 0; i < N; i++) if (V[i] < dr * .7) { const q = (d[i * 4] >> 4) << 8 | (d[i * 4 + 1] >> 4) << 4 | d[i * 4 + 2] >> 4; H[q]++; } for (let q = 0; q < 4096; q++) if (H[q] > H[mb]) mb = q;
  const mr = [(mb >> 8) * 16 + 8, (mb >> 4 & 15) * 16 + 8, (mb & 15) * 16 + 8], s = [0, 0, 0]; let c = 0; for (let i = 0; i < N; i++) if (V[i] < dr * .7 && Math.abs(d[i * 4] - mr[0]) < 26 && Math.abs(d[i * 4 + 1] - mr[1]) < 26 && Math.abs(d[i * 4 + 2] - mr[2]) < 26) { for (let q = 0; q < 3; q++) s[q] += d[i * 4 + q]; c++; }
  uit.muur = s.map(v => v / Math.max(1, c)); uit.deel = c / N;
  // samenhangende vlekken
  const B = new Uint8Array(N), lab = new Int32Array(N); for (let i = 0; i < N; i++) B[i] = V[i] > dr ? 1 : 0; const gx = Math.round(.22 * PPM), gy = Math.round(.3 * PPM);
  for (let y = 0; y < h; y++) { let l = -99; for (let x = 0; x < w; x++) if (B[y * w + x] === 1) { if (x - l <= gx) for (let q = l + 1; q < x; q++) B[y * w + q] = 3; l = x; } } for (let x = 0; x < w; x++) { let l = -99; for (let y = 0; y < h; y++) if (B[y * w + x]) { if (y - l <= gy) for (let q = l + 1; q < y; q++) B[q * w + x] ||= 3; l = y; } }
  let nr = 0; const st2 = []; for (let p = 0; p < N; p++) if (B[p] && !lab[p]) { nr++; let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0, li = 0, sterk = 0; lab[p] = nr; st2.push(p); while (st2.length) { const q = st2.pop(), x = q % w, y = q / w | 0; n++; if (T[q] === 1) li++; sterk += V[q]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, k = Y * w + X; if (X >= 0 && Y >= 0 && X < w && Y < h && B[k] && !lab[k]) { lab[k] = nr; st2.push(k); } } }
    kan.push({ x0, x1: x1 + 1, y0, y1: y1 + 1, n, li: li / n, sterk: sterk / n }); }
  const vaag = .08 / Math.max(z, .05), rek = Math.min(.35, vaag * .5);   // uitsmeren in de hoogte door de schuine blik
  let R = kan.filter(k => { const b = (k.x1 - k.x0) / PPM, g = (k.y1 - k.y0) / PPM; return b > .42 && b < 4.6 && g > .45 && g < 3.2 && k.n / ((k.x1 - k.x0) * (k.y1 - k.y0)) > .48 && b * g > .45 && !((k.x0 < 2 || k.x1 > w - 2) && (k.y1 - k.y0 > h * .8 || b < 1.1)) && !(k.y0 < 2 && k.y1 > h - 2) && !(mk && !mk[(k.y0 + 1) * w + (k.x0 + k.x1 >> 1)]); }).map(k => ({ x0: k.x0 / PPM, x1: k.x1 / PPM, y0: (h - k.y1) / PPM + rek * .5, y1: (h - k.y0) / PPM - rek * .5, li: k.li, s: k.sterk })).filter(r => r.y1 - r.y0 > .35);
  // zelfde bouwlaag: onder- en bovenkant gelijktrekken
  for (const kant of ['y0', 'y1']) { const l = [...R].sort((a, b) => a[kant] - b[kant]); let i = 0; while (i < l.length) { let j = i + 1; while (j < l.length && l[j][kant] - l[j - 1][kant] < .22 && l[j][kant] - l[i][kant] < .5) j++; const m = l[(i + j - 1) >> 1][kant]; for (let q = i; q < j; q++) l[q][kant] = m; i = j; } }
  const ruw = N / PPM / PPM, opp = R.reduce((a, r) => a + (r.x1 - r.x0) * (r.y1 - r.y0), 0) / ruw;
  uit.ramen = R.map(r => { const b = r.x1 - r.x0, laag = r.y0 < .55; return [r.x0, r.x1, laag && b < 1.35 && r.y1 > 1.7 ? 0 : Math.max(0, r.y0), r.y1, laag && b < 1.35 && r.y1 > 1.7 && r.y1 < 2.9 ? 3 : r.li > .5 ? 1 : 2, r.s]; });
  uit.opp = opp; uit.ruis = mid; uit.drempel = dr; uit.zeker = uit.groen > .2 || z < .17 ? 0 : R.length ? (opp > .035 && opp < .62 ? Math.min(1, z / .3) : 0) : (z > .22 && uit.deel > .72 ? .6 : 0); return uit;
}
/* Strook naar daglicht: kleur van de muur naar de gemeten steenkleur, in de hoogte iets verscherpt (de schuine blik smeert daar uit) */
export function fotoLicht(st, muur, doel) {
  const { d, w, h } = st, uit = new Uint8ClampedArray(d.length), f = muur.map((v, i) => Math.min(4, doel[i] / Math.max(12, v))), W5 = 3;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 4; for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let q = Math.max(0, y - W5); q <= Math.min(h - 1, y + W5); q++) { s += d[(q * w + x) * 4 + c]; n++; } const v = d[o + c]; uit[o + c] = (v + (v - s / n) * .9) * f[c]; } uit[o + 3] = 255; }
  return uit;
}

/* ---- auto's: wat op de weg staat en in de andere jaren niet, met de maat van een auto ----
   beelden: zelfde uitsnede uit verschillende jaren; op maaiveld liggen ze precies op elkaar. masker: 1 = weg, parkeervak of erf */
export async function zoekAutos(beelden, basis, masker) {
  const { n, R } = basis, px = 2 * R / n, N = n * n, idx = []; for (let i = 0; i < N; i++) if (masker[i]) idx.push(i); if (idx.length < 500 || beelden.length < 3) return [];
  const stap = Math.max(1, idx.length / 4000 | 0), mid = l => { l.sort((a, b) => a - b); return l[l.length >> 1]; }, peil = b => [0, 1, 2].map(c => { const l = []; for (let i = 0; i < idx.length; i += stap) l.push(b.d[idx[i] * 4 + c]); return mid(l); }), doel = peil(basis), ver = beelden.map(b => peil(b).map((v, c) => doel[c] / Math.max(20, v)));
  const V = new Float32Array(N), m = beelden.length, w = new Array(m); let t0 = performance.now();
  for (let q = 0; q < idx.length; q++) { const i = idx[q] * 4; let d = 0; for (let c = 0; c < 3; c++) { for (let k = 0; k < m; k++) { const v = beelden[k].d[i + c] * ver[k][c]; let a = k; while (a > 0 && w[a - 1] > v) { w[a] = w[a - 1]; a--; } w[a] = v; } const md = m & 1 ? w[m >> 1] : (w[m / 2 - 1] + w[m / 2]) / 2; d += (basis.d[i + c] - md) * (c === 1 ? .5 : .25); } V[idx[q]] = d; if (q % 60000 === 0 && performance.now() - t0 > 14) { await rust(); t0 = performance.now(); } }
  // een auto is een rechthoek die anders is dan de weg, met weg eromheen
  const uit = [], bezet = new Uint8Array(N), blob = (teken, drempel) => {
    const lab = new Uint8Array(N), st = []; for (const p of idx) { if (lab[p] || bezet[p] || V[p] * teken < drempel) continue; const l = []; lab[p] = 1; st.push(p); while (st.length) { const q = st.pop(); l.push(q); for (const o of [1, -1, n, -n]) { const r = q + o; if (r >= 0 && r < N && !lab[r] && !bezet[r] && masker[r] && V[r] * teken >= drempel) { lab[r] = 1; st.push(r); } } }
      const opp = l.length * px * px; if (opp < 3.6 || opp > 15) continue; let mx = 0, my = 0; for (const q of l) { mx += q % n; my += q / n | 0; } mx /= l.length; my /= l.length;
      let best = null; for (let a = 0; a < 36; a++) { const c = Math.cos(a * Math.PI / 36), s = Math.sin(a * Math.PI / 36); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const q of l) { const x = q % n - mx, y = my - (q / n | 0), u = x * c + y * s, v = y * c - x * s; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; } const L = (u1 - u0 + 1) * px, B = (v1 - v0 + 1) * px; if (!best || L * B < best.o) best = { o: L * B, L, B, h: a * Math.PI / 36, cu: (u0 + u1) / 2, cv: (v0 + v1) / 2 }; }
      if (best.L < best.B) { [best.L, best.B] = [best.B, best.L]; best.h += Math.PI / 2; [best.cu, best.cv] = [best.cv, -best.cu]; } if (best.L < 3.2 || best.L > 6.3 || best.B < 1.4 || best.B > 2.75 || opp / best.o < .6 || best.L / best.B < 1.5) continue;
      const c = Math.cos(best.h), s = Math.sin(best.h), X = mx + best.cu * c - best.cv * s, Y = my - (best.cu * s + best.cv * c), kl = [0, 1, 2].map(k => mid(l.map(q => basis.d[q * 4 + k]))); for (const q of l) bezet[q] = 1; uit.push({ x: (X + .5) * px - R, y: R - (Y + .5) * px, hoek: best.h, l: best.L, b: best.B, kleur: kl, sterk: teken * drempel }); } };
  for (const d of [42, 30, 21]) { blob(1, d); await rust(); blob(-1, d); await rust(); }
  return uit;
}
