/* Echte gevels en rechte daken uit gewone luchtfoto's.
   Op een luchtfoto ligt een punt op hoogte z verschoven over k*z meter (k = kanteling, per plek en per jaar anders).
   1. schatK: zoek de k waarbij de dakranden uit 3DBAG op de randen in de foto vallen.
   2. strook: lees elke gevel uit het jaar waarin hij het best zichtbaar is.
   Alle maten lokaal: x = oost, y = noord, z = hoogte boven maaiveld. */
export const JAREN = ['2026_orthoHR', '2025_orthoHR', '2024_orthoHR', '2023_orthoHR', '2022_orthoHR', '2021_orthoHR'];
const WMS = 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0';

/* beeld: {d: RGBA, n: pixels, R: halve breedte in m} */
export async function haalBeeld(laag, cx, cy, R, n) {
  const c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true }), k = Math.ceil(n / 2048), s = n / k, m = 2 * R / k;
  await Promise.all(Array.from({ length: k * k }, async (_, q) => {
    const i = q % k, j = q / k | 0, bb = [cx - R + i * m, cy + R - (j + 1) * m, cx - R + (i + 1) * m, cy + R - j * m];
    const r = await fetch(`${WMS}?service=WMS&version=1.3.0&request=GetMap&layers=${laag}&styles=&crs=EPSG:28992&bbox=${bb.join()}&width=${s}&height=${s}&format=image/jpeg`, { signal: AbortSignal.timeout(20000) }); const b = await r.blob(); if (!/^image/.test(b.type)) throw new Error('geen beeld ' + laag);
    const im = await createImageBitmap(b); g.drawImage(im, i * s, j * s, s, s); im.close();
  }));
  return { c, d: g.getImageData(0, 0, n, n).data, n, R };
}
function helling(b, stap) {                      // helderheid en verloop op ~0,25 m
  const m = Math.round(2 * b.R / stap), L = new Float32Array(m * m), f = b.n / m, GX = new Float32Array(m * m), GY = new Float32Array(m * m), q = Math.max(1, Math.round(f));
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { let s = 0, t = 0; const x0 = i * f | 0, y0 = j * f | 0; for (let y = y0; y < y0 + q && y < b.n; y += Math.max(1, q >> 1)) for (let x = x0; x < x0 + q && x < b.n; x += Math.max(1, q >> 1)) { const p = (y * b.n + x) * 4; s += b.d[p] * .35 + b.d[p + 1] * .5 + b.d[p + 2] * .15; t++; } L[j * m + i] = s / t; }
  for (let j = 1; j < m - 1; j++) for (let i = 1; i < m - 1; i++) { const p = j * m + i, gx = L[p + 1] - L[p - 1], gy = L[p - m] - L[p + m], l = Math.hypot(gx, gy), w = l > 1 ? Math.min(l, 40) / l : 0; GX[p] = gx * w; GY[p] = gy * w; }
  return { m, GX, GY, R: b.R };
}
const KM = .48, KS = .03, KN = Math.round(2 * KM / KS) + 1;
/* panden: {m:[x,y], H, r:[[x1,y1,z1,x2,y2,z2],...] dakranden}; geeft per pand [kx, ky, zekerheid] */
export function schatK(beeld, panden) {
  const G = helling(beeld, .25), kaarten = [], sc = G.m / (2 * G.R);
  for (const p of panden) {
    const S = []; if (p.H > 3.2) for (const [x1, y1, z1, x2, y2, z2] of p.r) { const l = Math.hypot(x2 - x1, y2 - y1); if (l < .8) continue; const nx = -(y2 - y1) / l, ny = (x2 - x1) / l, n = Math.min(24, Math.ceil(l / .6)); for (let i = 0; i < n; i++) { const t = (i + .5) / n; S.push(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, z1 + (z2 - z1) * t, nx, ny); } }
    if (S.length < 40) { kaarten.push(null); continue; } const K = new Float32Array(KN * KN), st = Math.max(1, Math.ceil(S.length / 5 / 160)) * 5; let gem = 0;
    for (let b = 0; b < KN; b++) for (let a = 0; a < KN; a++) { const kx = -KM + a * KS, ky = -KM + b * KS; let s = 0, n = 0; for (let i = 0; i < S.length; i += st) { const x = (S[i] + kx * S[i + 2] + G.R) * sc | 0, y = (G.R - S[i + 1] - ky * S[i + 2]) * sc | 0; n++; if (x < 1 || y < 1 || x >= G.m - 1 || y >= G.m - 1) continue; const q = y * G.m + x; s += Math.abs(G.GX[q] * S[i + 3] + G.GY[q] * S[i + 4]); } K[b * KN + a] = s / n; gem += s / n; }
    gem /= KN * KN; let v = 0; for (const q of K) v += (q - gem) ** 2; v = Math.sqrt(v / K.length) || 1; for (let i = 0; i < K.length; i++) K[i] = (K[i] - gem) / v; kaarten.push(K);
  }
  return panden.map((p, i) => {
    const T = new Float32Array(KN * KN); let w = 0; for (let j = 0; j < panden.length; j++) { const K = kaarten[j]; if (!K) continue; const d = Math.hypot(p.m[0] - panden[j].m[0], p.m[1] - panden[j].m[1]); if (d > 75) continue; const g = Math.exp(-d * d / 1250) * Math.min(2, panden[j].H / 7) * (i === j ? 1.6 : 1); w += g; for (let q = 0; q < T.length; q++) T[q] += K[q] * g; }
    if (w < .3) return [0, 0, 0]; let bi = 0, tw = -1e9; for (let q = 1; q < T.length; q++) if (T[q] > T[bi]) bi = q; const a = bi % KN, b = bi / KN | 0; for (let q = 0; q < T.length; q++) if (Math.hypot(q % KN - a, (q / KN | 0) - b) > 4) tw = Math.max(tw, T[q]);
    const par = (l, m, r) => { const d = l - 2 * m + r; return d < 0 ? Math.max(-.5, Math.min(.5, (l - r) / (2 * d))) : 0; }, fa = a > 0 && a < KN - 1 ? par(T[bi - 1], T[bi], T[bi + 1]) : 0, fb = b > 0 && b < KN - 1 ? par(T[bi - KN], T[bi], T[bi + KN]) : 0;
    return [-KM + (a + fa) * KS, -KM + (b + fb) * KS, (T[bi] - tw) / w];
  });
}
/* Gevel a->b met hoogte H rechttrekken: w x h pixels, bovenste rij = bovenkant */
export function strook(beeld, a, b, H, k, w, h) {
  const uit = new Uint8ClampedArray(w * h * 4), s = beeld.n / (2 * beeld.R), D = beeld.d, n = beeld.n;
  for (let j = 0; j < h; j++) { const z = H * (1 - (j + .5) / h); for (let i = 0; i < w; i++) { const t = (i + .5) / w, X = (a[0] + (b[0] - a[0]) * t + k[0] * z + beeld.R) * s - .5, Y = (beeld.R - a[1] - (b[1] - a[1]) * t - k[1] * z) * s - .5, x0 = Math.floor(X), y0 = Math.floor(Y), o = (j * w + i) * 4; if (x0 < 0 || y0 < 0 || x0 >= n - 1 || y0 >= n - 1) continue; const fx = X - x0, fy = Y - y0, p = (y0 * n + x0) * 4; for (let c = 0; c < 3; c++) uit[o + c] = (D[p + c] * (1 - fx) + D[p + 4 + c] * fx) * (1 - fy) + (D[p + n * 4 + c] * (1 - fx) + D[p + n * 4 + 4 + c] * fx) * fy; uit[o + 3] = 255; } }
  return { d: uit, w, h };
}
