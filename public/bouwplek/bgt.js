/* Straat en openbare ruimte uit de BGT (Basisregistratie Grootschalige Topografie): soorten, namen, kleuren, randen en parkeervakken.
   Punten zijn lokaal: meters oost en noord van het midden. */
const T = p => `${p.fysiek_voorkomen || ''} ${p.plus_fysiek_voorkomen || ''}`.toLowerCase();
const F = p => `${p.functie || ''} ${p.plus_functie || ''}`.toLowerCase();
export const niveau = f => +f.properties.relatieve_hoogteligging || 0;
/* Tekenvolgorde: tunnels onderop, dan wat op bruggen ligt, het maaiveld bovenop */
export const opVolgorde = l => { const r = f => { const n = niveau(f); return n < 0 ? n - 1000 : n > 0 ? -n : 1; }; return [...l].sort((a, b) => r(a) - r(b)); };

/* De BGT geeft bogen als honderden puntjes op 2 cm afstand. Minder punten met dezelfde vorm (Douglas-Peucker), tot op eps meter */
export function rechter(l, eps = .02) {
  if (l.length < 3) return l; const af = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], k = x * x + y * y, t = k ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / k)) : 0; return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t); }, hou = new Uint8Array(l.length), st = [[0, l.length - 1]]; hou[0] = hou[l.length - 1] = 1;
  while (st.length) { const [a, b] = st.pop(); let m = eps, k = 0; for (let i = a + 1; i < b; i++) { const d = af(l[i], l[a], l[b]); if (d > m) { m = d; k = i; } } if (k) { hou[k] = 1; st.push([a, k], [k, b]); } } return l.filter((_, i) => hou[i]);
}
export const rondje = (r, eps = .02) => { if (r.length < 5) return r; const h = hoeken(r, eps); return h.length > 2 ? h : r; };

export const RIJ = 1, PARK = 2, FIETS = 3, VOET = 4, GROEN = 5, INRIT = 6, PLEIN = 7, ERF = 8, WATER = 9;
export function klasse(laag, p) {
  const t = T(p), f = F(p);
  if (laag === 'waterdeel' || laag === 'ondersteunendwaterdeel') return WATER;
  if (laag === 'begroeidterreindeel') return GROEN;
  if (laag === 'onbegroeidterreindeel') return ERF;
  if (laag === 'ondersteunendwegdeel') return /groen|onverhard/.test(t) || /eiland/.test(f) ? GROEN : ERF;
  if (/spoor|vliegverkeer/.test(f)) return 0;
  if (/parkeervlak/.test(f)) return PARK;
  if (/fiets/.test(f)) return FIETS;
  if (/voetgangersgebied|woonerf/.test(f)) return PLEIN;
  if (/voet|ruiter/.test(f)) return VOET;
  if (/inrit/.test(f)) return INRIT;
  return RIJ;
}
const VLAK = { b: .1, h: 0 }, GOOT = { b: .2, h: 0 }, BAND = { b: .12, h: .06 };
/* Wat ligt er tussen twee soorten: een vlakke band, een goot of een opstaande band. De stoeprand (rijbaan tegen stoep) maakt app.js zelf */
export function randSoort(a, b) {
  if (a > b) [a, b] = [b, a]; if (!a || a === b || b === WATER) return null;
  if (b === VOET && (a === RIJ || a === PARK)) return null; if (a === VOET && b === INRIT) return null;
  if (a === RIJ && b === PARK) return GOOT;
  if (b === GROEN) return a <= PARK ? BAND : VLAK;
  if (a === GROEN) return b === ERF ? null : VLAK;
  return VLAK;
}
/* Alle randen tussen twee verschillende soorten. vakjes: [{ k, hoog, ringen }], op(x, y) geeft de soort op een plek. Elke rand komt een keer terug */
export function zoekRanden(vakjes, op, R, d0 = .28, stap = 1) {
  const uit = [], binnen = p => Math.abs(p[0]) < R - .3 && Math.abs(p[1]) < R - .3;
  for (const { k, hoog, ringen } of vakjes) if (k && k !== WATER) for (const ring of ringen) {
    let deel = null; const klaar = () => { if (deel && deel.l.length > 1) uit.push(deel); deel = null; };
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < .02) continue;
      const nx = -(b[1] - a[1]) / len * d0, ny = (b[0] - a[0]) / len * d0, s = Math.max(1, Math.round(len / stap));
      for (let q = 0; q < s; q++) {
        const pt = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p0 = pt(q / s), p1 = pt((q + 1) / s), m = pt((q + .5) / s); if (!binnen(p0) || !binnen(p1)) { klaar(); continue; }
        const l = op(m[0] + nx, m[1] + ny), r = op(m[0] - nx, m[1] - ny), ander = l === k ? r : r === k ? l : 0, soort = ander > k ? randSoort(k, ander) : null;
        if (!soort) { klaar(); continue; }
        if (deel && deel.soort !== soort) klaar();
        if (!deel) deel = { soort, hoog, l: [p0] };
        if (q && deel.l.length > 1) deel.l[deel.l.length - 1] = p1; else deel.l.push(p1);
      }
    }
    klaar();
  }
  return uit;
}
/* Grens tussen twee losse parkeervakken naast elkaar: veel gemeenten meten elk vak apart in. ringen: [[[x, y], ...]] */
export function vakGrenzen(ringen) {
  const cel = 6, bak = new Map(), uit = []; ringen.forEach((r, i) => { const xs = r.map(p => p[0]), ys = r.map(p => p[1]); for (let a = Math.floor(Math.min(...xs) / cel); a <= Math.floor(Math.max(...xs) / cel); a++) for (let b = Math.floor(Math.min(...ys) / cel); b <= Math.floor(Math.max(...ys) / cel); b++) { const k = a + '|' + b; if (!bak.has(k)) bak.set(k, []); bak.get(k).push(i); } });
  const wie = (x, y, niet) => (bak.get(Math.floor(x / cel) + '|' + Math.floor(y / cel)) || []).find(i => i !== niet && inRing(x, y, ringen[i])) ?? -1;
  ringen.forEach((r, k) => r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < .3) return; const nx = -(b[1] - a[1]) / len * .12, ny = (b[0] - a[0]) / len * .12, s = Math.max(1, Math.round(len / .5)); let van = -1;
    for (let q = 0; q <= s; q++) { const t = (q + .5) / s, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, raak = q < s && (wie(x + nx, y + ny, k) > k || wie(x - nx, y - ny, k) > k); if (raak && van < 0) van = q; if (!raak && van >= 0) { if (q - van > 0 && len * (q - van) / s > .4) uit.push([van, q].map(v => [a[0] + (b[0] - a[0]) * v / s, a[1] + (b[1] - a[1]) * v / s])); van = -1; } }
  })); return uit;
}
const inRing = (x, y, r) => { let b = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) b = !b; return b; };
/* Parkeervakken. Staat er een heel parkeervlak in de BGT in plaats van losse vakken, dan volgt de verdeling uit de maat: langs de weg 6 m lang, haaks 2,5 m breed.
   Geeft null als de vorm te grillig is, anders { n, lijnen } */
export function vakken(ring) {
  if (ring.length < 4) return null; let best = null, opp = 0;
  ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; opp += (p[0] * q[1] - q[0] * p[1]) / 2; }); opp = Math.abs(opp);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1.5) continue; const c = (b[0] - a[0]) / l, s = (b[1] - a[1]) / l;
    let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const p of ring) { const u = p[0] * c + p[1] * s, v = p[1] * c - p[0] * s; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const o = (u1 - u0) * (v1 - v0); if (!best || o < best.o - .01) best = { o, c, s, u0, u1, v0, v1 };
  }
  if (best && opp >= 5 && opp <= 17 && Math.min(best.u1 - best.u0, best.v1 - best.v0) > 1.3 && Math.max(best.u1 - best.u0, best.v1 - best.v0) < 7) return { n: 1, lijnen: [] };          // een los vak, ook schuin of in een bocht
  const schuin = blok(ring, opp); if (schuin) return schuin;
  if (!best || opp / best.o < .8) return null; let { c, s, u0, u1, v0, v1 } = best; if (u1 - u0 < v1 - v0) [c, s, u0, u1, v0, v1] = [-s, c, v0, v1, -u1, -u0];
  const lang = u1 - u0, br = v1 - v0, lijnen = [], pt = (u, v) => [u * c - v * s, u * s + v * c]; let n, rijen = 1;
  if (br >= 1.6 && br <= 3.3) n = Math.max(1, Math.round(lang / 6)); else if (br >= 4 && br <= 6.6) n = Math.max(1, Math.round(lang / 2.5)); else if (br >= 8.8 && br <= 12.5) { n = Math.max(1, Math.round(lang / 2.5)); rijen = 2; } else return null;
  if (rijen === 1 && br > 4 && lang < 6.6 && n > 2) n = 2;
  for (let i = 1; i < n; i++) lijnen.push(stukBinnen(pt(u0 + lang * i / n, v0), pt(u0 + lang * i / n, v1), ring)); if (rijen === 2) lijnen.push(stukBinnen(pt(u0, (v0 + v1) / 2), pt(u1, (v0 + v1) / 2), ring));
  return { n: n * rijen, lijnen: lijnen.filter(Boolean) };
}
/* Blok met vier hoeken, ook scheef: de vakken lopen evenwijdig aan de korte kanten (schuin parkeren) */
function blok(ring, opp) {
  const q = hoeken(ring, .25); if (q.length !== 4) return null; const len = i => Math.hypot(q[(i + 1) % 4][0] - q[i][0], q[(i + 1) % 4][1] - q[i][1]), ri = i => [(q[(i + 1) % 4][0] - q[i][0]) / len(i), (q[(i + 1) % 4][1] - q[i][1]) / len(i)], gelijk = i => { const a = ri(i), b = ri(i + 2); return -(a[0] * b[0] + a[1] * b[1]) > .97; };
  const lang = [0, 1].filter(gelijk).sort((a, b) => len(b) + len(b + 2) - len(a) - len(a + 2)); for (const i of lang) {
    const k = i + 1, a = len(k % 4), b = len((k + 2) % 4), kort = (a + b) / 2, L = (len(i) + len(i + 2)) / 2; if (Math.min(a, b) < Math.max(a, b) * .72) continue;
    const n = kort >= 1.6 && kort <= 3.3 && L > 4 ? Math.round(L / 6) : kort >= 3.8 && kort <= 7 ? Math.round(opp / kort / 2.4) : 0; if (n < 1) continue;
    const pt = (u, v, t) => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t], lijnen = []; for (let j = 1; j < n; j++) lijnen.push([pt(q[i], q[(i + 1) % 4], j / n), pt(q[(i + 3) % 4], q[(i + 2) % 4], j / n)]); return { n, lijnen };
  } return null;
}
function hoeken(r, eps) {                   // alleen de echte hoeken van een ring
  const ver = p => r.reduce((b, q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); return d > b[1] ? [i, d] : b; }, [0, 0])[0], i = ver(r[0]), l = [...r.slice(i), ...r.slice(0, i)], j = l.indexOf(r[ver(l[0])]); return [...rechter(l.slice(0, j + 1), eps).slice(0, -1), ...rechter([...l.slice(j), l[0]], eps).slice(0, -1)];
}
function stukBinnen(a, b, ring) {           // deel van de lijn a-b dat in de ring ligt
  const t = []; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length], rx = b[0] - a[0], ry = b[1] - a[1], sx = q[0] - p[0], sy = q[1] - p[1], d = rx * sy - ry * sx; if (Math.abs(d) < 1e-9) continue; const k = ((p[0] - a[0]) * sy - (p[1] - a[1]) * sx) / d, w = ((p[0] - a[0]) * ry - (p[1] - a[1]) * rx) / d; if (w >= -.001 && w <= 1.001 && k > -.02 && k < 1.02) t.push(k); }
  if (t.length < 2) return null; const k0 = Math.min(...t), k1 = Math.max(...t), pt = k => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; return k1 - k0 < .2 ? null : [pt(k0), pt(k1)];
}
/* Kleur voor de strak getekende grond */
export function kleur(laag, p) {
  const t = T(p), f = F(p);
  const steen = () => /asfalt/.test(t) ? '#6b6b6d' : /beton(?!straat)/.test(t) ? '#8d8b86' : /gebakken/.test(t) ? '#8a6656' : /betonstraat/.test(t) ? '#8b8580' : /sier/.test(t) ? '#a3968a' : /tegel/.test(t) ? '#a7a39b' : /grasklinker/.test(t) ? '#848566' : /schelp|grind|gravel|puin/.test(t) ? '#b3a78f' : /zand/.test(t) ? '#c2b48f' : /boomschors/.test(t) ? '#7a6148' : null;
  if (laag === 'waterdeel') return '#4a5a55'; if (laag === 'ondersteunendwaterdeel') return /slik/.test(`${p.type || ''}`) ? '#7b7463' : '#66724c';
  if (laag === 'begroeidterreindeel') return /bouwland/.test(t) ? '#8a7857' : /heide/.test(t) ? '#786a5c' : /riet|moeras/.test(t) ? '#82804f' : /duin/.test(t) ? '#a59d72' : /gras/.test(t) ? '#6e7a52' : /bos|houtwal/.test(t) ? '#5b6b3c' : /roos|rozen|bodembedek|planten/.test(t) ? '#66734a' : /struik|heester/.test(t) ? '#5a6841' : '#6a764e';
  if (laag === 'ondersteunendwegdeel') return /groen|onverhard/.test(t) ? '#6e7a52' : steen() || '#a09b93';
  if (laag === 'onbegroeidterreindeel') return /erf/.test(t) ? '#98937f' : steen() || (/half/.test(t) ? '#aba28e' : /onverhard/.test(t) ? '#a3967a' : /gesloten/.test(t) ? '#77777a' : '#a09b93');
  if (/groen|berm/.test(t + f)) return '#6e7a52'; if (/fiets/.test(f)) return '#8d574b'; if (/voet/.test(f)) return steen() || '#a7a39b';
  if (/parkeervlak/.test(f)) return steen() === '#6b6b6d' ? '#77777a' : /grasklinker/.test(t) ? '#848566' : '#7b706b';
  return steen() || (/gesloten/.test(t) ? '#6b6b6d' : /half/.test(t) ? '#a4998a' : /onverhard/.test(t) ? '#a3967a' : '#8f7d75');
}
/* Korte naam voor het infopaneel */
const hoofd = s => s ? s[0].toUpperCase() + s.slice(1) : '';
export function naam(laag, p) {
  const f = p.functie || '', t = p.fysiek_voorkomen || '', geldig = v => v && !/waardeonbekend|niet-?bgt|onbekend/i.test(v) ? v : '', plus = geldig(p.plus_fysiek_voorkomen);
  if (laag === 'waterdeel') return hoofd(geldig(p.plus_type) || p.type || 'water'); if (laag === 'ondersteunendwaterdeel') return hoofd(p.type || 'oever');
  if (laag === 'begroeidterreindeel') return (t === 'groenvoorziening' ? 'Openbaar groen' : hoofd(t)) + (plus ? `, ${plus}` : '');
  if (laag === 'onbegroeidterreindeel') return hoofd(t) + (plus ? `, ${plus}` : '');
  const wat = f === 'parkeervlak' ? 'Parkeerplaats' : f === 'voetpad' ? 'Stoep of voetpad' : hoofd(f); return wat + (plus || t ? `, ${plus || t}` : '');
}
