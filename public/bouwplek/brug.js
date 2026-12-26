/* Boven het brugdek uitstekende constructies uit de ruwe hoogtemeting: bogen, vakwerk en tuien. Zuiver rekenwerk.
   cellen = [{ x, y, h }] boven of vlak naast het dek, dek(x, y) = hoogte van het rijvlak, hint = constructie volgens OpenStreetMap */
export function vindBogen({ cellen, dek, hint = '', stap = .5 }) {
  const q = (l, f) => l[Math.max(0, Math.min(l.length - 1, Math.floor(l.length * f)))], uit = [], hoog = [];
  for (const c of cellen) { if (c.h !== c.h) continue; const d = dek(c.x, c.y); if (d === null) continue; const e = c.h - d; if (e > 2.2 && e < 120) hoog.push({ x: c.x, y: c.y, e }); } if (hoog.length < 18) return uit;
  // groepen: gaten tot 6 m horen bij elkaar
  const V = 2, kaart = new Map(), sl = (i, j) => i + '|' + j; for (const c of hoog) { const k = sl(Math.floor(c.x / V), Math.floor(c.y / V)); (kaart.get(k) || kaart.set(k, []).get(k)).push(c); }
  const had = new Set(); for (const k0 of kaart.keys()) {
    if (had.has(k0)) continue; const st = [k0], l = []; had.add(k0); while (st.length) { const k = st.pop(), [i, j] = k.split('|').map(Number); l.push(...kaart.get(k)); for (let a = -4; a < 5; a++) for (let b = -4; b < 5; b++) { const n = sl(i + a, j + b); if (kaart.has(n) && !had.has(n)) { had.add(n); st.push(n); } } }
    if (l.length < 18) continue; const mx = l.reduce((a, c) => a + c.x, 0) / l.length, my = l.reduce((a, c) => a + c.y, 0) / l.length; let xx = 0, yy = 0, xy = 0; for (const c of l) { const a = c.x - mx, b = c.y - my; xx += a * a; yy += b * b; xy += a * b; }
    let hk = .5 * Math.atan2(2 * xy, xx - yy), beste = null;
    // richting fijn afstellen: de bogen staan in strakke lijnen langs de brug
    for (let g = -4; g <= 4.01; g += .25) { const a = hk + g * Math.PI / 180, u = [Math.cos(a), Math.sin(a)], T = new Map(); for (const c of l) { const t = Math.round(((c.y - my) * u[0] - (c.x - mx) * u[1]) / .75); T.set(t, (T.get(t) || 0) + 1); } let s = 0; for (const n of T.values()) s += n * n; if (!beste || s > beste.s) beste = { s, u }; }
    const u = beste.u, pt = l.map(c => ({ s: (c.x - mx) * u[0] + (c.y - my) * u[1], t: (c.y - my) * u[0] - (c.x - mx) * u[1], e: c.e })), S = pt.map(p => p.s).sort((a, b) => a - b), s0 = q(S, .01), s1 = q(S, .99), len = s1 - s0; if (len < 18) continue;
    // vlakken: posities dwars op de brug waar over een groot deel van de lengte iets uitsteekt
    const bk = new Map(); for (const p of pt) { const t = Math.round(p.t / .5); (bk.get(t) || bk.set(t, new Set()).get(t)).add(Math.floor(p.s / 3)); } const nb = len / 3, tel = t => { const z = new Set(); for (const a of [-1, 0, 1]) for (const v of bk.get(t + a) || []) z.add(v); return z.size / nb; };
    const top = [...bk.keys()].map(t => ({ t: t * .5, n: tel(t) })).filter(v => v.n > .38).sort((a, b) => b.n - a.n), vl = []; for (const v of top) if (!vl.some(w => Math.abs(w.t - v.t) < 2.6)) vl.push(v); if (!vl.length) continue; vl.sort((a, b) => a.t - b.t); const nm = Math.max(...vl.map(v => v.n)), sterk = vl.filter(v => v.n > nm * .62), pl = sterk.length > 1 ? [sterk[0].t, sterk.at(-1).t] : [sterk[0].t]; if (pl.length > 1 && pl[1] - pl[0] > 45) continue;
    const in2 = pt.filter(p => pl.some(t => Math.abs(p.t - t) < 1.1)); if (in2.length < pt.length * .35) continue;
    const env = new Map(); for (const p of in2) { const b = Math.round(p.s / 1.5); env.set(b, Math.max(env.get(b) || 0, p.e)); } const E = [...env].map(([b, e]) => [b * 1.5, e]).sort((a, b) => a[0] - b[0]), es = E.map(v => v[1]).sort((a, b) => a - b), hm = q(es, .97), mis = f => E.reduce((s, [x, e]) => { const r = e - f(x); return s + (r > 0 ? Math.min(r * 3, 12) : Math.min(-r, 6) * .4); }, 0) / E.length;
    let boog = null; const m = (s0 + s1) / 2; for (let c = m - 12; c <= m + 12; c += 2) for (let h = len / 2 - 2; h <= len / 2 * 1.3 + 8; h += 2) for (let H = hm - 1.5; H <= hm + 3; H += .5) { const v = mis(x => H * (1 - ((x - c) / h) ** 2)); if (!boog || v < boog.v) boog = { v, c, h, H }; }
    let vak = null; for (let H = hm - 2; H <= hm + 1; H += .25) { const v = mis(x => Math.min(H, Math.max(0, Math.min(x - s0, s1 - x) * 1.1 + H * .15))); if (!vak || v < vak.v) vak = { v, H }; }
    const spits = E.filter(v => v[1] > hm * .8), mast = hm > 16 && spits.length < E.length * .16; if (/arch/.test(hint)) boog.v *= .6; if (/truss/.test(hint)) vak.v *= .6;
    const g = { mid: [mx, my], u, vlak: pl }, rand = Math.min(...E.slice(0, 3).map(v => v[1])); if (mast || /cable-stayed|suspension/.test(hint) && hm > 12) { const ms = [], sp = spits.map(v => v[0]).sort((a, b) => a - b); for (const s of sp) if (!ms.length || s - ms.at(-1).b > 15) ms.push({ a: s, b: s }); else ms.at(-1).b = s; uit.push({ ...g, soort: 'tui', H: hm, masten: ms.map(v => (v.a + v.b) / 2), s0, s1 }); }
    else if (Math.min(boog.v, vak.v) > Math.max(1.6, hm * .3)) continue; else if (boog.v <= vak.v) uit.push({ ...g, soort: 'boog', c: boog.c, half: boog.h, H: boog.H, fout: boog.v }); else uit.push({ ...g, soort: 'vakwerk', s0, s1, H: vak.H, fout: vak.v }); }
  return uit;
}
/* Is het bovenvlak hier glad? Een kap, dek of dak wel, een boomkroon nooit. geeft het deel van de meetpunten op een plat of schuin vlak */
export function gladheid(op, x, y, r, stap) {
  const p = []; for (let a = -r; a <= r; a += stap) for (let b = -r; b <= r; b += stap) { if (a * a + b * b > r * r) continue; const h = op(x + a, y + b); if (h === h && h !== null) p.push([a, b, h]); } if (p.length < 12) return null;
  const hs = p.map(v => v[2]).sort((a, b) => a - b), md = hs[Math.floor(hs.length * .6)]; let l = p.filter(v => Math.abs(v[2] - md) < 1.2), beste = 0; if (l.length < 8) return 0;
  for (let ronde = 0; ronde < 3; ronde++) { let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0, sx = 0, sy = 0, sz = 0; const n = l.length; for (const [a, b, h] of l) { sx += a; sy += b; sz += h; } sx /= n; sy /= n; sz /= n; for (const [a0, b0, h0] of l) { const a = a0 - sx, b = b0 - sy, h = h0 - sz; xx += a * a; xy += a * b; yy += b * b; xz += a * h; yz += b * h; } const D = xx * yy - xy * xy; if (D < 1e-6) return 0; const A = (xz * yy - yz * xy) / D, B = (yz * xx - xz * xy) / D, C = sz - A * sx - B * sy; if (Math.hypot(A, B) > .5) return 0; const goed = p.filter(([a, b, h]) => Math.abs(h - A * a - B * b - C) < .14); beste = goed.length / p.length; if (goed.length < 8) return beste; l = goed; }
  return beste;
}
