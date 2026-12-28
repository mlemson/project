/* Zelf gekozen foto's op een gevel zetten: rechttrekken, en foto's uit de buurt zoeken (Mapillary, met eigen sleutel).
   Er wordt niets vanzelf op de gevels geplakt. */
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
