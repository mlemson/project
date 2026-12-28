/* Straatfoto's. Vrije 360-gradenfoto's (Panoramax) dienen alleen om te meten waar ramen en deuren zitten; ze komen niet in beeld.
   Alleen een foto die iemand zelf kiest (eigen foto, of uit de buurt via Mapillary) komt op een gevel. */
export const CAMHOOGTE = 2.35;
const RAD = Math.PI / 180;

/* De Nederlandse Panoramax-server; de centrale catalogus (api.panoramax.xyz) is te traag en valt geregeld uit */
export async function zoekPanoramas([la0, lo0, la1, lo1], max = 1000, sinds = '2025-01-01') {
  const r = await fetch(`https://nl.panoramax.xyz/api/search?limit=${max}&bbox=${lo0},${la0},${lo1},${la1}&datetime=${sinds}T00:00:00Z/..`, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error('straatfoto ' + r.status);
  return ((await r.json()).features || []).filter(f => f.properties['pers:interior_orientation']?.field_of_view === 360 && f.properties['view:azimuth'] != null).map(f => { const p = f.properties; return { id: f.id, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], az: p['view:azimuth'], nauw: p['quality:horizontal_accuracy'] ?? null, datum: p.datetime, door: p['geovisio:producer'] || f.providers?.[0]?.name || '', kunst: p.exif?.['Exif.Image.Artist'] || '', sd: f.assets.sd?.href, hd: f.assets.hd?.href }; });
}
/* Alleen professionele opnames met precieze plaatsbepaling zijn goed genoeg om op een gevel te leggen */
export const precies = p => /city of|gemeente|cyclomedia/i.test(p.kunst + ' ' + p.door) || (p.nauw != null && p.nauw <= .6);

export async function leesFoto(p, breed = 4096) {
  const r = await fetch(breed > 2048 ? p.hd : p.sd, { signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error('foto ' + r.status); const b = await r.blob(), im = await createImageBitmap(b), w = Math.min(breed, im.width), h = w / 2, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h); im.close?.(); return { d: g.getImageData(0, 0, w, h).data, w, h };
}
/* Beste opnames voor een gevel a->b (meters, oost/noord), zijde n = naar buiten */
export function kiesOpnames(g, fotos, vrij, aantal = 5) {
  const mx = (g.a[0] + g.b[0]) / 2, my = (g.a[1] + g.b[1]) / 2, len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), l = [];
  for (const f of fotos) {
    const dx = f.x - mx, dy = f.y - my, d = Math.hypot(dx, dy), v = dx * g.n[0] + dy * g.n[1]; if (v < 2.2 || d > 45) continue;
    const cs = v / d; if (cs < .34) continue; const zicht = [.12, .5, .88].filter(t => vrij(f.x, f.y, g.a[0] + (g.b[0] - g.a[0]) * t + g.n[0] * .5, g.a[1] + (g.b[1] - g.a[1]) * t + g.n[1] * .5)).length; if (zicht < 3) continue;
    l.push({ f, s: (f.bonus || 1) * cs * cs / (1 + Math.max(0, d - 7) / 9) / (1 + Math.max(0, len / 2 - v) / 6) });
  }
  return l.sort((a, b) => b.s - a.s).slice(0, aantal);
}
/* Rechtgetrokken gevelbeeld uit een 360-gradenfoto; conv = hoek tussen kaartnoorden en ware noorden */
export function trekRecht(g, f, conv, w, h) {
  const uit = new Uint8ClampedArray(w * h * 4), im = f.im, D = im.d, H = g.z1 - g.z0, s = im.w * 4;
  for (let i = 0; i < w; i++) {
    const t = (i + .5) / w, dx = g.a[0] + (g.b[0] - g.a[0]) * t - f.x, dy = g.a[1] + (g.b[1] - g.a[1]) * t - f.y, az = Math.atan2(dx, dy) + conv - f.az * RAD, hor = Math.hypot(dx, dy); let u = (az / 6.283185307 + .5) % 1; if (u < 0) u += 1;
    const px = u * im.w - .5, x0 = Math.floor(px), fx = px - x0, xa = (x0 + im.w) % im.w * 4, xb = (x0 + 1 + im.w) % im.w * 4;
    for (let j = 0; j < h; j++) {
      const el = Math.atan2(g.z1 - (j + .5) / h * H - f.z, hor), py = Math.min(im.h - 1.01, Math.max(0, (.5 - el / Math.PI) * im.h - .5)), y0 = py | 0, fy = py - y0, p = y0 * s + xa, q = y0 * s + xb, a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy, o = (j * w + i) * 4;
      for (let k = 0; k < 3; k++) uit[o + k] = D[p + k] * a + D[q + k] * b + D[p + s + k] * c + D[q + s + k] * e; uit[o + 3] = 255;
    }
  }
  return new ImageData(uit, w, h);
}
/* Vierhoek in een gewone foto (linksboven, rechtsboven, rechtsonder, linksonder) rechttrekken */
export function hoekpunten(bron, h, w, ho) {
  const M = [], doel = [[0, 0], [1, 0], [1, 1], [0, 1]];
  h.forEach(([X, Y], i) => { const [x, y] = doel[i]; M.push([x, y, 1, 0, 0, 0, -x * X, -y * X, X], [0, 0, 0, x, y, 1, -x * Y, -y * Y, Y]); });
  for (let i = 0; i < 8; i++) { let m = i; for (let k = i; k < 8; k++) if (Math.abs(M[k][i]) > Math.abs(M[m][i])) m = k; if (Math.abs(M[m][i]) < 1e-9) return null; [M[i], M[m]] = [M[m], M[i]]; for (let k = 0; k < 8; k++) if (k !== i) { const f = M[k][i] / M[i][i]; for (let j = i; j < 9; j++) M[k][j] -= f * M[i][j]; } }
  const H = M.map((r, i) => r[8] / r[i]); if (H.some(v => !Number.isFinite(v))) return null; const D = bron.getContext('2d').getImageData(0, 0, bron.width, bron.height).data, W = bron.width, uit = new Uint8ClampedArray(w * ho * 4);
  for (let j = 0; j < ho; j++) for (let i = 0; i < w; i++) {
    const x = (i + .5) / w, y = (j + .5) / ho, d = H[6] * x + H[7] * y + 1, X = Math.min(W - 1.01, Math.max(0, (H[0] * x + H[1] * y + H[2]) / d)), Y = Math.min(bron.height - 1.01, Math.max(0, (H[3] * x + H[4] * y + H[5]) / d)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, p = (y0 * W + x0) * 4, o = (j * w + i) * 4;
    for (let k = 0; k < 3; k++) uit[o + k] = (D[p + k] * (1 - fx) + D[p + 4 + k] * fx) * (1 - fy) + (D[p + W * 4 + k] * (1 - fx) + D[p + W * 4 + 4 + k] * fx) * fy; uit[o + 3] = 255;
  }
  return new ImageData(uit, w, ho);
}

/* ---- Mapillary: straatfoto's van vrijwilligers (CC BY-SA), met een eigen gratis sleutel ----
   De plaatsbepaling is een paar meter nauwkeurig: te grof om vanzelf goed te vallen, goed genoeg om de vier hoeken alvast klaar te zetten. */
export async function zoekMapillary(sleutel, [la0, lo0, la1, lo1]) {
  const velden = 'id,computed_geometry,geometry,computed_rotation,camera_type,camera_parameters,captured_at,is_pano,width,height,thumb_256_url,thumb_2048_url,thumb_original_url,creator', r = await fetch(`https://graph.mapillary.com/images?access_token=${encodeURIComponent(sleutel)}&fields=${velden}&bbox=${[lo0, la0, lo1, la1].map(v => v.toFixed(6))}&limit=500`, { signal: AbortSignal.timeout(20000) });
  if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error('sleutel'); if (!r.ok) throw new Error('mapillary ' + r.status);
  return ((await r.json()).data || []).filter(f => (f.computed_geometry || f.geometry) && f.thumb_2048_url).map(f => { const c = (f.computed_geometry || f.geometry).coordinates; return { id: f.id, lon: c[0], lat: c[1], rot: f.computed_rotation, pano: !!f.is_pano || /spherical|equirect/.test(f.camera_type || ''), soort: f.camera_type || 'perspective', par: f.camera_parameters || [.85, 0, 0], jaar: new Date(f.captured_at).getFullYear(), w: f.width || 4, h: f.height || 3, klein: f.thumb_256_url, groot: f.thumb_2048_url, orig: f.thumb_original_url, door: f.creator?.username || 'onbekend' }; });
}
function draaiing(v) {                       // hoek-as naar 3x3
  const t = Math.hypot(...v); if (t < 1e-9) return [1, 0, 0, 0, 1, 0, 0, 0, 1]; const [x, y, z] = v.map(a => a / t), c = Math.cos(t), s = Math.sin(t), C = 1 - c; return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
}
/* punt (kaartmeters t.o.v. de camera, z omhoog) naar camera-assen: x rechts, y omlaag, z vooruit */
export function naarCamera(f, dx, dy, dz, conv) { const c = Math.cos(conv), s = Math.sin(conv), E = dx * c + dy * s, N = dy * c - dx * s, R = f.R ||= draaiing(f.rot); return [R[0] * E + R[1] * N + R[2] * dz, R[3] * E + R[4] * N + R[5] * dz, R[6] * E + R[7] * N + R[8] * dz]; }
/* beeldplek 0..1 in een gewone foto, of null als het punt achter de camera ligt */
export function inFoto(f, [x, y, z]) {
  if (z < .15) return null; let u = x / z, v = y / z; const [F, k1 = 0, k2 = 0] = f.par, m = Math.max(f.w, f.h); if (/fisheye/.test(f.soort)) { const r = Math.hypot(u, v) || 1e-9, t = Math.atan(r); u *= t / r; v *= t / r; } const r2 = Math.min(1.5, u * u + v * v), d = F * (1 + r2 * (k1 + k2 * r2)); return [.5 + u * d * m / f.w, .5 + v * d * m / f.h];
}
/* rondomfoto: gewoon beeld uitsnijden dat recht naar de gevel kijkt */
export function kijkRaam(im, f, az, hoek, w, h, conv) {
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); const D = g.getImageData(0, 0, im.width, im.height).data, uit = new ImageData(w, h), t = Math.tan(hoek / 2), sa = Math.sin(az), ca = Math.cos(az);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const x = (2 * (i + .5) / w - 1) * t, y = (1 - 2 * (j + .5) / h) * t * h / w, q = naarCamera(f, sa + ca * x, ca - sa * x, y, conv), U = Math.min(im.width - 1, Math.max(0, (Math.atan2(q[0], q[2]) / 6.283185307 + .5) * im.width | 0)), V = Math.min(im.height - 1, Math.max(0, (.5 + Math.atan2(q[1], Math.hypot(q[0], q[2])) / Math.PI) * im.height | 0)), p = (V * im.width + U) * 4, o = (j * w + i) * 4; for (let k = 0; k < 3; k++) uit.data[o + k] = D[p + k]; uit.data[o + 3] = 255; }
  c.width = w; c.height = h; g.putImageData(uit, 0, 0); return c;
}
