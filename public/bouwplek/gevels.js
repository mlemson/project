/* Echte gevels uit vrije 360-graden straatfoto's (Panoramax, CC BY-SA).
   Elke gevel wordt vanuit meerdere opnames rechtgetrokken; de mediaan haalt voorbijgangers, auto's en takken grotendeels weg. */
export const CAMHOOGTE = 2.35;
const RAD = Math.PI / 180;

export async function zoekPanoramas([la0, lo0, la1, lo1], max = 1500) {
  const uit = []; let u = `https://api.panoramax.xyz/api/search?limit=500&bbox=${lo0},${la0},${lo1},${la1}`;
  for (let i = 0; u && i < 6 && uit.length < max; i++) {
    const r = await fetch(u); if (!r.ok) throw new Error('straatfoto ' + r.status); const j = await r.json();
    for (const f of j.features || []) {
      const p = f.properties, fov = p['pers:interior_orientation']?.field_of_view; if (fov !== 360 || p['view:azimuth'] == null) continue;
      uit.push({ id: f.id, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], az: p['view:azimuth'], pitch: p['pers:pitch'] || 0, roll: p['pers:roll'] || 0, nauw: p['quality:horizontal_accuracy'] ?? null, datum: p.datetime, door: p['geovisio:producer'] || f.providers?.[0]?.name || '', kunst: p.exif?.['Exif.Image.Artist'] || '', sd: f.assets.sd?.href, hd: f.assets.hd?.href, lic: p.license });
    }
    u = (j.links || []).find(l => l.rel === 'next')?.href;
  }
  return uit;
}
/* Alleen professionele opnames met precieze plaatsbepaling zijn goed genoeg om op een gevel te leggen */
export const precies = p => /city of|gemeente|cyclomedia/i.test(p.kunst + ' ' + p.door) || (p.nauw != null && p.nauw <= .6);

export async function leesFoto(p, breed = 4096) {
  const b = await (await fetch(breed > 2048 ? p.hd : p.sd)).blob(), im = await createImageBitmap(b), w = Math.min(breed, im.width), h = w / 2, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h); im.close?.(); return { d: g.getImageData(0, 0, w, h).data, w, h };
}
/* Beste opnames voor een gevel a->b (meters, oost/noord), zijde n = naar buiten */
export function kiesOpnames(g, fotos, vrij, aantal = 5) {
  const mx = (g.a[0] + g.b[0]) / 2, my = (g.a[1] + g.b[1]) / 2, len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), l = [];
  for (const f of fotos) {
    const dx = f.x - mx, dy = f.y - my, d = Math.hypot(dx, dy), v = dx * g.n[0] + dy * g.n[1]; if (v < 2.2 || d > 45) continue;
    const cs = v / d; if (cs < .34) continue; const zicht = [.12, .5, .88].filter(t => vrij(f.x, f.y, g.a[0] + (g.b[0] - g.a[0]) * t + g.n[0] * .5, g.a[1] + (g.b[1] - g.a[1]) * t + g.n[1] * .5)).length; if (zicht < 3) continue;
    l.push({ f, s: cs * cs / (1 + Math.max(0, d - 7) / 9) / (1 + Math.max(0, len / 2 - v) / 6) });
  }
  return l.sort((a, b) => b.s - a.s).slice(0, aantal);
}
/* Rechtgetrokken gevelbeeld; conv = hoek tussen kaartnoorden en ware noorden */
export function trekRecht(g, keus, conv, ppm = 40) {
  const len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), H = g.z1 - g.z0, w = Math.max(4, Math.round(len * ppm)), h = Math.max(4, Math.round(H * ppm)), uit = new Uint8ClampedArray(w * h * 4), n = keus.length, R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), L = new Float32Array(n), ix = [];
  for (let j = 0; j < h; j++) {
    const z = g.z1 - (j + .5) / h * H;
    for (let i = 0; i < w; i++) {
      const t = (i + .5) / w, x = g.a[0] + (g.b[0] - g.a[0]) * t, y = g.a[1] + (g.b[1] - g.a[1]) * t;
      for (let k = 0; k < n; k++) {
        const f = keus[k].f, im = f.im, dx = x - f.x, dy = y - f.y, dz = z - f.z, az = Math.atan2(dx, dy) + conv - f.az * RAD, el = Math.atan2(dz, Math.hypot(dx, dy));
        let u = (az / 6.283185307 + .5) % 1; if (u < 0) u += 1; const px = u * im.w - .5, py = Math.min(im.h - 1.01, Math.max(0, (.5 - el / Math.PI) * im.h - .5)), x0 = Math.floor(px), y0 = py | 0, fx = px - x0, fy = py - y0, xa = (x0 + im.w) % im.w, xb = (xa + 1) % im.w, p = (y0 * im.w + xa) * 4, q = (y0 * im.w + xb) * 4, s = im.w * 4, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy, D = im.d;
        R[k] = D[p] * a + D[q] * b + D[p + s] * c + D[q + s] * e; G[k] = D[p + 1] * a + D[q + 1] * b + D[p + s + 1] * c + D[q + s + 1] * e; B[k] = D[p + 2] * a + D[q + 2] * b + D[p + s + 2] * c + D[q + s + 2] * e; L[k] = R[k] + G[k] + B[k];
      }
      // beste opname, tenzij die sterk afwijkt van wat de andere zien
      let r = R[0], gg = G[0], bb = B[0];
      if (n > 2) { for (let k = 0; k < n; k++) ix[k] = k; ix.sort((a, b) => L[a] - L[b]); const m = ix[n >> 1], d = Math.abs(R[0] - R[m]) + Math.abs(G[0] - G[m]) + Math.abs(B[0] - B[m]), f = Math.min(1, Math.max(0, (d - 70) / 60)); r += (R[m] - r) * f; gg += (G[m] - gg) * f; bb += (B[m] - bb) * f; }
      const o = (j * w + i) * 4; uit[o] = r; uit[o + 1] = gg; uit[o + 2] = bb; uit[o + 3] = 255;
    }
  }
  return new ImageData(uit, w, h);
}
