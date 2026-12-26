/* Kerktorens en dakruiters uit de ruwe hoogtemeting. Het kant-en-klare 3D-model kapt spitsen vaak af, omdat er te weinig
   meetpunten op een smalle spits vallen. Hier: romp als rechthoek langs de kerk, en een spits met het gemeten profiel.
   cellen = [{ x, y, h }] (h boven maaiveld, NaN = geen meting) binnen het gebouw, as = richting van de kerk. Zuiver rekenwerk. */
export function vindTorens({ cellen, as, opp, kerk, los = false, stap = .5 }) {
  const q = (l, f) => l[Math.max(0, Math.min(l.length - 1, Math.floor(l.length * f)))], vast = cellen.filter(c => c.h === c.h && c.h > 2.5), hs = vast.map(c => c.h).sort((a, b) => a - b), uit = []; if (hs.length < 12) return uit;
  const slank = los || opp < 130, top0 = hs.at(-1), schip = slank ? 0 : q(hs, .8), drempel = slank ? Math.max(3, q(hs, .35) * .6) : schip + Math.max(2.6, schip * .14); if (top0 < drempel) return uit;
  const kaart = new Map(), sl = (i, j) => i + '|' + j; for (const c of cellen) { c.i = Math.round(c.x / stap); c.j = Math.round(c.y / stap); c.m = c.h > drempel; c.g = 0; kaart.set(sl(c.i, c.j), c); }
  const buur = c => { const l = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (a || b) { const n = kaart.get(sl(c.i + a, c.j + b)); if (n) l.push(n); } return l; };
  for (let k = 0; k < 3; k++) { const e = cellen.filter(c => !c.m && c.h !== c.h && buur(c).filter(n => n.m).length >= 3); for (const c of e) c.m = true; }   // lei en koper slikken de laser: gaten opvullen
  let g = 0; for (const c0 of cellen) { if (!c0.m || c0.g) continue; const l = [c0]; c0.g = ++g; for (let k = 0; k < l.length; k++) for (const n of buur(l[k])) if (n.m && !n.g) { n.g = g; l.push(n); } const mv = l.filter(c => c.h === c.h); if (mv.length < 3) continue;
    const uv = l.map(c => [c.x * as[0] + c.y * as[1], c.y * as[0] - c.x * as[1]]), U = uv.map(p => p[0]).sort((a, b) => a - b), V = uv.map(p => p[1]).sort((a, b) => a - b), rand = l.length > 60 ? .035 : 0, u0 = q(U, rand) - stap / 2, u1 = q(U, 1 - rand) + stap / 2, v0 = q(V, rand) - stap / 2, v1 = q(V, 1 - rand) + stap / 2, A = u1 - u0, B = v1 - v0, um = (u0 + u1) / 2, vm = (v0 + v1) / 2, mid = [um * as[0] - vm * as[1], um * as[1] + vm * as[0]], mh = mv.map(c => c.h).sort((a, b) => a - b), ht = mh.at(-1);
    if (Math.max(A, B) < 2.7) { if (kerk && ht - schip > 3 && l.length >= 3) uit.push({ soort: 'ruiter', mid, A: Math.min(2.4, Math.max(1.1, A)), B: Math.min(2.4, Math.max(1.1, B)), ht, hb: null, cel: l }); continue; }
    if (Math.min(A, B) < 2.4 || Math.max(A, B) > 18 || Math.max(A, B) / Math.min(A, B) > 1.9 || l.length * stap * stap / (A * B) < .5) continue;
    // profiel: hoogte per ring van buiten naar binnen (ring = afstand als deel van de halve breedte)
    const a = Math.min(A, B) / 2, n = Math.max(3, Math.round(a / stap)), ring = Array.from({ length: n }, () => []); for (const c of mv) { const u = Math.abs(c.x * as[0] + c.y * as[1] - um) / (A / 2), v = Math.abs(c.y * as[0] - c.x * as[1] - vm) / (B / 2), r = Math.max(u, v); if (r < 1) ring[Math.min(n - 1, r * n | 0)].push(c.h); }
    const P = ring.map((l, i) => { l.sort((a, b) => a - b); return l.length ? { r: (i + .5) / n, h: q(l, i === n - 1 ? .75 : .6), n: l.length } : null; }).filter(Boolean); if (P.length < 2) continue; for (let i = P.length - 2; i >= 0; i--) P[i].h = Math.max(P[i].h, P[i + 1].h);
    const op = r => { if (r <= P[0].r) return P[0].h; for (let i = 1; i < P.length; i++) if (r <= P[i].r) return P[i - 1].h + (P[i].h - P[i - 1].h) * (r - P[i - 1].r) / (P[i].r - P[i - 1].r); return P.at(-1).h; };
    const helling = Math.max(0, op(.5) - op(.85)) / .35, plat = ht - op(.55) < 1.6; let hb = plat ? q(mh, .55) : Math.max(drempel, op(.88) - helling * .12), prof = [];
    if (!plat) { prof = P.filter(p => p.r > .1 && p.r < .9 && p.h > hb + .35 && p.h < ht - .4).map(p => [p.r, p.h]).reverse(); if (ht - hb < 2) continue;
      // een sprong tussen twee ringen met daarna een vlak stuk is een getrapte toren: rechtop, geen schuin dak
      prof.sort((a, b) => b[0] - a[0]); const trap = []; let vh = hb, vr = .95; prof.forEach(([r, h], i) => { const na = prof[i + 1]?.[1] ?? ht; if (h - vh > 3.5 && na - h < (h - vh) * .45 && r > .25) { const rw = Math.min(vr, r + .5 / n); trap.push([rw, vh + .02, false], [rw, h, true]); } else trap.push([r, h, false]); vh = h; vr = r; }); prof = trap; } else if (!kerk) continue;
    uit.push({ soort: 'toren', mid, A, B, hb, ht: plat ? hb : ht, plat, prof, slank, cel: l }); }
  uit.schip = slank ? 0 : (() => { const l = cellen.filter(c => c.h === c.h && !c.m && !buur(c).some(n => n.m)).map(c => c.h).sort((a, b) => a - b); return l.length ? q(l, .985) : schip; })(); return uit;
}
