import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { JAREN, PPM, haalBeeld, schatK, strook, ramen, fotoLicht, inZon, zonmaat, lichtmaat, daglicht } from './lucht.js?v=1798307482';
import { klasse, zoekRanden, vakken, vakGrenzen, rechter, rondje, kleur as bgtKleur, naam as bgtNaam, opVolgorde, niveau, WATER } from './bgt.js?v=1798307483';
import { pakUit, zelfdeLicht, leesDae, skpNaarGlb, leesIfc } from './modellen.js?v=1798307479';
import { vindAutos } from './auto.js?v=1798307477';
import { dakNet } from './dak.js?v=1798307477';
import { zoekDingen } from './dingen.js?v=1798307478';
import { vindTorens } from './toren.js?v=1798307478';
import { soortVan, kiesPanden, watertoren, vuurtoren, schoorsteen, zendmast, windturbine, molen, stadion, kasteeltoren, kantelen, omRechthoek, zoekVeld, balk as staaf, BEKEND as BEKENDE, LANDMARK, STOF } from './bijzonder.js?v=1798307486';
import { MODELLEN, modellenVan, pasMaat, bouwModel } from './gebouwen.js?v=1798307486';
import { vindBogen, gladheid } from './brug.js?v=1798307478';
import { straatmodel, samen } from './straatmodellen.js?v=1798307478';
import { vindTafels, vindLuifels, vindParasols, bladerdek } from './terras.js?v=1798307478';
import { CAMHOOGTE, zoekPanoramas, precies, leesFoto, kiesOpnames, trekRecht, hoekpunten, zoekMapillary, naarCamera, inFoto, kijkRaam } from './gevels.js?v=1798307482';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TOUCH = matchMedia('(pointer:coarse)').matches;
const nl = (v, d = 0) => Number(v).toLocaleString('nl-NL', { minimumFractionDigits: d, maximumFractionDigits: d });

/* ============ 1. Databronnen (allemaal open data, zonder sleutel) ============ */
const API = {
  zoek: 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/',
  pand: 'https://api.3dbag.nl/collections/pand/items',
  bgt: 'https://api.pdok.nl/kadaster/bgt/ogc/v1/collections/',
  top10: 'https://api.pdok.nl/brt/top10nl/ogc/v1/collections/',
  ahn: 'https://service.pdok.nl/rws/ahn/wcs/v1_0',
  foto: 'https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0',
  bag: 'https://service.pdok.nl/kadaster/bag/wfs/v2_0',
  kad: 'https://service.pdok.nl/kadaster/kadastralekaart/wfs/v5_0',
  plan: 'https://service.pdok.nl/kadaster/plu/wms/v1_0',
  osm: 'https://postpass.geofabrik.de/api/0.2/interpreter'
};
const RD = 'http://www.opengis.net/def/crs/EPSG/0/28992';
const url = (b, p) => b + (b.includes('?') ? '&' : '?') + new URLSearchParams(p);

/* Een dataserver laat soms een enkele vraag een halve minuut hangen: na 7 seconden dezelfde vraag nog eens stellen en de snelste nemen */
function vlot(u, soort) {
  return new Promise((ok, nee) => { const l = []; let open = 0, klok2 = 0, af = false; const start = () => { const a = new AbortController(); l.push(a); open++; fetch(u, { signal: a.signal }).then(async r => { if (!r.ok) throw new Error('status ' + r.status); return r[soort](); }).then(v => { if (af) return; af = true; clearTimeout(klok2); ok(v); for (const b of l) if (b !== a) b.abort(); }).catch(e => { if (--open || af) return; af = true; clearTimeout(klok2); nee(e); }); }; start(); if (soort === 'json') klok2 = setTimeout(start, 7000); });
}
async function haal(u, soort = 'json', pogingen = 3) {
  for (let i = 0; ; i++) {
    try {
      return await vlot(u, soort);
    } catch (e) {
      if (i >= pogingen - 1) throw e;
      await new Promise(k => setTimeout(k, 600 * 2 ** i));
    }
  }
}
async function parallel(taken, n = 6) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, taken.length) }, async () => { while (i < taken.length) await taken[i++](); }));
}
async function hoogteraster(laag, x0, y0, x1, y1, n) {
  const u = API.ahn + `?service=WCS&version=2.0.1&request=GetCoverage&coverageId=${laag}&format=image/tiff&subset=x(${x0},${x1})&subset=y(${y0},${y1})&scalesize=x(${n}),y(${n})`;
  const img = await (await GeoTIFF.fromArrayBuffer(await haal(u, 'arrayBuffer'))).getImage();
  const w = img.getWidth(), h = img.getHeight(), a = (await img.readRasters())[0], uit = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = a[Math.min(h - 1, Math.floor(j * h / n)) * w + Math.min(w - 1, Math.floor(i * w / n))];
    uit[j * n + i] = v > -50 && v < 400 ? v : NaN;           // rij 0 = noord
  }
  return uit;
}
/* Schaduwen in de luchtfoto zijn blauwgroen en erg donker: neutraler en iets lichter maken */
const SK = Array.from({ length: 256 }, (_, l) => clamp((92 - l) / 70, 0, 1));
function schaduwKleur(g, s) { const im = g.getImageData(0, 0, s, s), d = im.data; for (let i = 0; i < d.length; i += 4) { const r = d[i], v = d[i + 1], b = d[i + 2], l = (r * 77 + v * 141 + b * 38) >> 8, t = SK[l]; if (!t || r > b + 14) continue; const m = t * .8, f = 1 + .7 * t; d[i] = (r + (l * 1.05 - r) * m) * f; d[i + 1] = (v + (l - v) * m) * f; d[i + 2] = (b + (l * .93 - b) * m) * f; } g.putImageData(im, 0, 0); }
async function luchtfoto(x0, y0, x1, y1, px, opDeel, laag = 'Actueel_orthoHR') {
  const c = document.createElement('canvas'); c.width = c.height = px;
  const g = c.getContext('2d', { willReadFrequently: false }), k = Math.ceil(px / 2048), s = px / k, dx = (x1 - x0) / k, dy = (y1 - y0) / k;
  g.fillStyle = '#8d9484'; g.fillRect(0, 0, px, px);
  const taken = [];
  for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) taken.push(async () => {
    const bb = [x0 + i * dx, y1 - (j + 1) * dy, x0 + (i + 1) * dx, y1 - j * dy];
    const b = await haal(url(API.foto, { service: 'WMS', version: '1.3.0', request: 'GetMap', layers: laag, styles: '', crs: 'EPSG:28992', bbox: bb.join(), width: s, height: s, format: 'image/jpeg' }), 'blob');
    if (!/^image/.test(b.type)) throw new Error('geen beeld');
    const im = await createImageBitmap(b), t = document.createElement('canvas'); t.width = t.height = s; const tg = t.getContext('2d', { willReadFrequently: true }); tg.drawImage(im, 0, 0, s, s); im.close?.(); schaduwKleur(tg, s); g.drawImage(t, i * s, j * s); opDeel?.(taken.length);
  });
  await parallel(taken, 4);
  return c;
}
async function bgt(laag, bb) {
  let u = url(API.bgt + laag + '/items', { f: 'json', limit: 1000, bbox: bb.join(), 'bbox-crs': RD, crs: RD, datetime: new Date().toISOString().slice(0, 19) + 'Z' });
  const uit = [];
  for (let i = 0; u && i < 12; i++) {
    const j = await haal(u);
    uit.push(...j.features.filter(f => f.geometry && !f.properties.eind_registratie && !f.properties.termination_date));
    u = (j.links || []).find(l => l.rel === 'next')?.href;
  }
  return uit;
}
/* OpenStreetMap: bomen, lantaarns, bankjes, hagen, winkels en het soort gebouw */
async function osm(bb) {
  const [a, b] = rdNaarWgs(bb[0], bb[1]), [c, d] = rdNaarWgs(bb[2], bb[3]), [e, f] = rdNaarWgs(bb[0], bb[3]), [g, h] = rdNaarWgs(bb[2], bb[1]), v = [Math.min(b, f), Math.min(a, g), Math.max(d, h), Math.max(c, e)].map(x => x.toFixed(6));
  const q = `SELECT osm_type,osm_id,tags,geom FROM postpass_pointlinepolygon WHERE geom && ST_MakeEnvelope(${v.join()},4326) AND (tags->>'natural' IN ('tree','tree_row') OR tags->>'highway'='street_lamp' OR (tags ? 'amenity' AND tags->>'amenity' NOT IN ('parking','parking_space','vending_machine','recycling','post_box','parking_entrance')) OR tags ? 'barrier' OR tags ? 'shop' OR tags ? 'building' OR tags ? 'office' OR tags ? 'craft' OR tags->>'railway' IN ('station','halt','platform') OR tags->>'tourism' IN ('hotel','museum','gallery') OR tags->>'man_made' IN ('windmill','water_tower','bridge','lighthouse','silo','storage_tank','gasometer') OR tags->>'historic' IN ('castle','manor') OR tags ? 'bridge:structure' OR tags->>'leisure' IN ('sports_hall','sports_centre','fitness_centre','outdoor_seating','stadium','pitch') OR (tags ? 'highway' AND tags ? 'name'))`;
  const r = await fetch(API.osm, { method: 'POST', body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('osm ' + r.status);
  const uit = { boom: [], lamp: [], bank: [], bak: [], paaltje: [], fiets: [], zaak: [], laad: [], haag: [], hek: [], muur: [], perron: [], terras: [], brug: [], straat: new Map(), pand: new Map() }, xy = c => { const [x, y] = wgsNaarRd(c[1], c[0]); return [x - W.cx, y - W.cy]; };
  for (const f of (await r.json()).features || []) {
    const t = f.properties.tags || {}, g = f.geometry; if (!g) continue;
    if (t.building && t['ref:bag']) for (const id of String(t['ref:bag']).split(/[;,]/)) uit.pand.set(id.trim().padStart(16, '0'), t);
    if (t['bridge:structure'] || t.man_made === 'bridge') { const l = []; (function plat(c) { if (typeof c[0] === 'number') l.push(xy(c)); else c.forEach(plat); })(g.coordinates); for (let i = l.length - 1; i > 0; i--) { const d = Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); if (d < 400) for (let k = 6; k < d; k += 6) l.push([l[i - 1][0] + (l[i][0] - l[i - 1][0]) * k / d, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * k / d]); } uit.brug.push({ s: t['bridge:structure'] || '', l }); if (t.man_made === 'bridge') continue; }
    if (g.type === 'Point') {
      const p = xy(g.coordinates); if (t.natural === 'tree') uit.boom.push({ p, h: parseFloat(t.height) || 0, r: (parseFloat(t.diameter_crown) || 0) / 2, naald: t.leaf_type === 'needleleaved' });
      else if (t.highway === 'street_lamp') uit.lamp.push(p); else if (t.amenity === 'bench') uit.bank.push({ p, d: parseFloat(t.direction) }); else if (t.amenity === 'waste_basket') uit.bak.push(p); else if (t.amenity === 'charging_station') uit.laad.push(p); else if (t.barrier === 'bollard') uit.paaltje.push(p); else if (t.amenity === 'bicycle_parking') uit.fiets.push({ p, n: clamp(parseInt(t.capacity) / 2 || 4, 2, 12) });
      if (/^(bench|waste_basket|bicycle_parking|charging_station)$/.test(t.amenity || '')) continue; if (t.shop || t.amenity || t.office || t.craft || t.railway || t.tourism || t.man_made || t.leisure) uit.zaak.push({ p, naam: t.name || '', t });
    } else if (t.leisure === 'pitch') { for (const q of g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) (uit.veld ||= []).push(q[0].map(xy)); } else if (t.leisure === 'outdoor_seating') { if (g.type === 'Polygon') uit.terras.push(g.coordinates[0].map(xy)); } else if (t.highway && t.name) { for (const l of g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) { const k = t.name.toLowerCase(); (uit.straat.get(k) || uit.straat.set(k, []).get(k)).push(l.map(xy)); }
    } else if (t.railway === 'platform') { if (g.type === 'Polygon') uit.perron.push({ v: g.coordinates.map(l => l.map(xy)) }); else if (g.type === 'LineString') uit.perron.push({ l: g.coordinates.map(xy) });
    } else if (t.building && !t['ref:bag'] && g.type === 'Polygon') { const l = g.coordinates[0].map(xy), n = l.length; uit.zaak.push({ p: l.reduce((a, q) => [a[0] + q[0] / n, a[1] + q[1] / n], [0, 0]), naam: t.name || '', t });
    } else if (t.barrier) { const l = (g.type === 'LineString' ? [g.coordinates] : g.type === 'Polygon' ? g.coordinates : []).map(l => l.map(xy)), k = t.barrier === 'hedge' ? 'haag' : t.barrier === 'fence' ? 'hek' : t.barrier === 'wall' ? 'muur' : null; if (k) uit[k].push(...l); }
  }
  return uit;
}
/* TOP10NL: kerken, stadions, torens, molens en andere bijzondere gebouwen, met hun naam */
async function top10(bb) {
  const uit = { vlak: [], punt: [] }, X = W.cx, Y = W.cy, haalLaag = async laag => { let u = url(API.top10 + laag + '/items', { f: 'json', limit: 1000, bbox: bb.join(), 'bbox-crs': RD, crs: RD }), l = []; for (let i = 0; u && i < 8; i++) { const j = await haal(u, 'json', 2); l.push(...j.features); u = (j.links || []).find(l => l.rel === 'next')?.href; } return l; }, lk = r => r.slice(0, -1).map(q => [q[0] - X, q[1] - Y]);
  const [vlak, punt, los] = await Promise.all([haalLaag('gebouw_vlak'), haalLaag('gebouw_punt').catch(() => []), haalLaag('inrichtingselement_punt').catch(() => [])]), basis = p => ({ type: p.typegebouw || '', naam: String(p.naam || '').split('|').sort((a, b) => /stadion|arena|veste|borg|kuip|horst|lenstra/i.test(b) - /stadion|arena|veste|borg|kuip|horst|lenstra/i.test(a))[0].replace(/^.*(opleiding|college|landstede|noorderpoort).*$/i, ''), leer: String(p.soortnaam || '').split(' & ')[0] });
  for (const f of vlak) if (f.geometry && soortVan(f.properties.typegebouw)) for (const g of f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates]) uit.vlak.push({ ...basis(f.properties), r: lk(g[0]), gaten: g.slice(1).map(lk) });
  for (const f of punt) if (f.geometry && soortVan(f.properties.typegebouw)) uit.punt.push({ ...basis(f.properties), p: [f.geometry.coordinates[0] - X, f.geometry.coordinates[1] - Y] });
  for (const f of los) if (f.geometry && /zendmast/.test(Object.values(f.properties).join('|'))) uit.punt.push({ type: 'zendmast', naam: '', leer: '', p: [f.geometry.coordinates[0] - X, f.geometry.coordinates[1] - Y] });
  return uit;
}
/* BAG: gebruiksdoel, bouwjaar en aantal adressen per pand */
async function gebruik(bb) {
  const m = new Map(), deel = i => haal(url(API.bag, { service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'bag:pand', outputFormat: 'application/json', srsName: 'EPSG:28992', count: 1000, startIndex: i, propertyName: 'identificatie,gebruiksdoel,aantal_verblijfsobjecten,bouwjaar', bbox: bb.join() }), 'json', 2);
  for (let i = 0; i < 5000; i += 1000) { const f = (await deel(i)).features; for (const { properties: q } of f) m.set(String(q.identificatie), { d: new Set((q.gebruiksdoel || '').split(',').map(x => x.trim().replace('functie', '')).filter(Boolean)), n: q.aantal_verblijfsobjecten || 0 }); if (f.length < 1000) break; }
  return m;
}
/* Alle adressen met hun gebruik: hoeveel winkels in een pand, en aan welke kant */
async function adressen(bb) {
  const m = new Map(); for (let i = 0; i < 6000; i += 1000) { const f = (await haal(url(API.bag, { service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'bag:verblijfsobject', outputFormat: 'application/json', srsName: 'EPSG:28992', count: 1000, startIndex: i, propertyName: 'gebruiksdoel,oppervlakte,openbare_ruimte,huisnummer,pandidentificatie', bbox: bb.join() }), 'json', 2)).features; for (const { properties: q, geometry: g } of f) if (g?.coordinates) { const k = String(q.pandidentificatie); (m.get(k) || m.set(k, []).get(k)).push({ p: g.coordinates, d: (q.gebruiksdoel || '').replace(/functie/g, ''), opp: q.oppervlakte || 0, straat: q.openbare_ruimte || '', nr: q.huisnummer }); } if (f.length < 1000) break; }
  return m;
}
/* Wat is dit voor gebouw? Combineert OpenStreetMap, BAG, bouwjaar en vorm. st = uiterlijk in de gevelshader */
const SOORT = { woning: ['Woonhuis', 1, '#f0c36b'], flat: ['Appartementen', 8, '#e39a4b'], winkel: ['Winkel', 1, '#d8574a'], horeca: ['Horeca', 1, '#b5447c'], kantoor: ['Kantoor', 2, '#5a7fc4'], bedrijf: ['Bedrijf', 4, '#7b8794'], school: ['School', 7, '#4fa48a'], zorg: ['Zorg', 7, '#6cc1d9'], kerk: ['Kerk', 3, '#7d5ba6'], station: ['Station', 7, '#1f3f8f'], sport: ['Sport', 4, '#7fb24a'], publiek: ['Publiek gebouw', 7, '#3c8c90'], hotel: ['Hotel', 2, '#c77dba'], boerderij: ['Boerderij of schuur', 9, '#a3794f'], bijgebouw: ['Garage of schuurtje', 0, '#d9d5cc'], kas: ['Kas', 5, '#a9d6ae'], molen: ['Molen', 1, '#8c6d46'], moskee: ['Moskee', 3, '#4c8f7a'], synagoge: ['Synagoge', 3, '#6a74b8'], klokkentoren: ['Klokkentoren', 3, '#7d5ba6'], stadion: ['Stadion', 4, '#4f9a3a'], watertoren: ['Watertoren', 6, '#3f86b0'], vuurtoren: ['Vuurtoren', 6, '#c23b2e'], toren: ['Toren', 3, '#8f7ab0'], schoorsteen: ['Schoorsteen', 6, '#8a5a4a'], silo: ['Silo of tank', 6, '#a7adab'], kasteel: ['Kasteel of paleis', 1, '#a8506a'], fort: ['Fort of bunker', 6, '#7f7a6a'], parkeren: ['Parkeergarage', 6, '#8892a0'], overig: ['Overig', 1, '#bdb9b0'] };
function herken(p, H, jaar) {
  const o = p.osm || {}, b = o.building || '', g = W.gebruik?.get(p.id), d = g?.d || new Set(), n = g?.n ?? 0, alle = [o, ...p.zaken.map(z => z.t)], heeft = (k, re) => alle.some(t => re.test(t[k] || '')), uit = (k, bron) => { p.bron = bron; return k; };
  if (p.at.b3_kas_warenhuis || b === 'greenhouse') return uit('kas', 'OSM/3DBAG');
  if (b === 'train_station' || heeft('railway', /^(station|halt)$/) && p.opp > 60) return uit('station', 'OpenStreetMap');
  if (b === 'mosque' || heeft('religion', /muslim/) && heeft('amenity', /place_of_worship/)) return uit('moskee', 'OpenStreetMap'); if (b === 'synagogue' || heeft('religion', /jewish/) && heeft('amenity', /place_of_worship/)) return uit('synagoge', 'OpenStreetMap');
  if (b === 'stadium' || heeft('leisure', /^stadium$/) && p.opp > 1500) return uit('stadion', 'OpenStreetMap'); if (b === 'water_tower' || heeft('man_made', /water_tower/)) return uit('watertoren', 'OpenStreetMap'); if (heeft('man_made', /lighthouse/)) return uit('vuurtoren', 'OpenStreetMap'); if (/^(silo|storage_tank)$/.test(b) || heeft('man_made', /^(silo|storage_tank|gasometer)$/)) return uit('silo', 'OpenStreetMap'); if (/^(castle|palace)$/.test(b) || heeft('historic', /^(castle|manor)$/)) return uit('kasteel', 'OpenStreetMap'); if (b === 'bunker') return uit('fort', 'OpenStreetMap'); if (b === 'parking' || heeft('amenity', /^parking$/) && heeft('parking', /multi-storey/)) return uit('parkeren', 'OpenStreetMap');
  if (/church|chapel|cathedral|mosque|synagogue|temple|religious/.test(b) || heeft('amenity', /place_of_worship/)) return uit('kerk', 'OpenStreetMap');
  if (heeft('man_made', /windmill/) || b === 'windmill') return uit('molen', 'OpenStreetMap');
  if (/^(garage|garages|shed|carport|hut|roof)$/.test(b) || (!n && p.opp < 60 && H < 5.5)) return uit('bijgebouw', b ? 'OpenStreetMap' : 'vorm');
  if (/^(farm|farm_auxiliary|barn|stable|cowshed|sty)$/.test(b)) return uit(b === 'farm' && d.has('woon') ? 'woning' : 'boerderij', 'OpenStreetMap');
  if (d.has('onderwijs') || /school|university|college|kindergarten/.test(b) || heeft('amenity', /^(school|kindergarten|college|university)$/)) return uit('school', d.has('onderwijs') ? 'BAG' : 'OpenStreetMap');
  if (/hospital/.test(b) || heeft('amenity', /^(hospital|clinic|nursing_home)$/) || (d.has('gezondheidszorg') && !d.has('winkel') && (d.size === 1 || p.opp > 400))) return uit('zorg', d.has('gezondheidszorg') ? 'BAG' : 'OpenStreetMap');
  if (heeft('amenity', /^(townhall|library|theatre|cinema|police|fire_station|community_centre|courthouse|arts_centre)$/) || heeft('tourism', /museum/) || /^(public|civic|government|museum)$/.test(b)) return uit('publiek', 'OpenStreetMap');
  if (heeft('amenity', /^(cafe|restaurant|bar|pub|fast_food|ice_cream|biergarten|nightclub)$/)) return uit('horeca', 'OpenStreetMap');
  if (heeft('shop', /./) || heeft('amenity', /^(bank|pharmacy)$/) || d.has('winkel') || /^(retail|supermarket|shop)$/.test(b)) return uit('winkel', d.has('winkel') ? 'BAG' : 'OpenStreetMap');
  if (d.has('logies') && !d.has('woon') || heeft('tourism', /hotel/) || b === 'hotel') return uit('hotel', d.has('logies') ? 'BAG' : 'OpenStreetMap');
  if (d.has('sport') || /sports/.test(b) || heeft('leisure', /sports|fitness/)) return uit('sport', d.has('sport') ? 'BAG' : 'OpenStreetMap');
  if ((d.has('industrie') && !d.has('woon')) || /industrial|warehouse|hangar|manufacture/.test(b)) return uit('bedrijf', d.has('industrie') ? 'BAG' : 'OpenStreetMap');
  if ((d.has('kantoor') && !d.has('woon')) || b === 'office' || (heeft('office', /./) && !d.has('woon'))) return uit('kantoor', d.has('kantoor') ? 'BAG' : 'OpenStreetMap');
  if (d.has('woon') || /apartments|house|terrace|detached|semidetached|residential/.test(b)) return uit((n >= 4 || b === 'apartments') && (H > 9.5 || p.opp > 190) ? 'flat' : 'woning', d.has('woon') ? 'BAG' : 'OpenStreetMap');
  if (d.has('bijeenkomst')) return uit('publiek', 'BAG');
  if (p.opp > 350 && jaar > 1950 && H < 14) return uit('bedrijf', 'vorm'); if (p.opp < 90 && H < 6) return uit('bijgebouw', 'vorm'); return uit(H > 13 && p.opp > 300 ? 'flat' : 'overig', 'vorm');
}
async function panden(bb, opDeel) {
  const pag = o => haal(url(API.pand, { bbox: bb.join(), limit: 100, ...(o > 1 ? { offset: o } : {}) }));
  const gezien = new Set();
  const verwerk = j => {
    const tr = j.metadata?.transform || j.transform, l = [];
    for (const f of j.features) if (!gezien.has(f.id)) { gezien.add(f.id); const p = leesPand(f, f.transform || tr); if (p) l.push(p); }
    opDeel(l, Math.min(gezien.size, j.numberMatched), j.numberMatched);
  };
  const een = await pag(1); verwerk(een);
  const rest = []; for (let o = 101; o <= een.numberMatched; o += 100) rest.push(async () => verwerk(await pag(o)));
  await parallel(rest, 5);
}
function leesPand(f, tr) {
  const V = f.vertices, pt = i => [V[i][0] * tr.scale[0] + tr.translate[0], V[i][1] * tr.scale[1] + tr.translate[1], V[i][2] * tr.scale[2] + tr.translate[2]];
  let at = {}, voet = [], polys = [];
  for (const o of Object.values(f.CityObjects)) {
    if (o.type === 'Building') { at = o.attributes || {}; const g = o.geometry?.find(g => g.lod === '0'); if (g) for (const s of g.boundaries) voet.push(s[0].map(pt)); }
    const gs = (o.geometry || []).filter(g => g.type === 'Solid').sort((a, b) => b.lod - a.lod)[0];
    if (!gs) continue;
    gs.boundaries.forEach((shell, si) => shell.forEach((ringen, i) => {
      const k = gs.semantics?.values?.[si]?.[i], t = k == null ? null : gs.semantics.surfaces[k]?.type;
      if (t !== 'GroundSurface') polys.push({ t: t === 'RoofSurface' ? 'dak' : t === 'WallSurface' ? 'muur' : null, r: ringen.map(r => r.map(pt)) });
    }));
  }
  if (!polys.length) return null;
  return { id: f.id.split('.').pop(), at, voet, polys, grond: at.b3_h_maaiveld ?? Math.min(...polys.flatMap(p => p.r[0].map(q => q[2]))) };
}
/* Reserve als 3DBAG niet bereikbaar is: BAG-omtrek, hoogte uit AHN */
async function pandenReserve(bb, opDeel) {
  const j = await haal(url(API.bag, { service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'bag:pand', outputFormat: 'application/json', srsName: 'EPSG:28992', count: 1000, bbox: bb.join() }));
  const l = j.features.map(f => {
    const r = f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates[0], o = r[0].slice(0, -1);
    const hs = []; for (const [x, y] of o) hs.push(W.dsmOp(x * .98 + o[0][0] * .02 - W.cx, y - W.cy)); const m = o.reduce((a, p) => [a[0] + p[0] / o.length, a[1] + p[1] / o.length], [0, 0]);
    const g = W.hoogteRD(m[0] - W.cx, m[1] - W.cy), top = Math.max(g + 2.6, W.dsmOp(m[0] - W.cx, m[1] - W.cy) || g + 6);
    if (opp2(o) < 0) o.reverse();
    const polys = [{ t: 'dak', r: [o.map(p => [p[0], p[1], top])] }];
    o.forEach((p, i) => { const q = o[(i + 1) % o.length]; polys.push({ t: 'muur', r: [[[...p, g], [...q, g], [...q, top], [...p, top]]] }); });
    return { id: f.properties.identificatie, at: { oorspronkelijkbouwjaar: f.properties.bouwjaar, status: f.properties.status, b3_h_maaiveld: g, b3_h_dak_max: top }, voet: [o.map(p => [...p, g])], polys, grond: g };
  });
  opDeel(l, l.length, l.length);
}

/* RD <-> WGS84 (benaderingsreeksen, nauwkeurig op decimeters) */
function rdNaarWgs(x, y) {
  const a = (x - 155000) * 1e-5, b = (y - 463000) * 1e-5;
  const la = 3235.65389 * b - 32.58297 * a * a - .2475 * b * b - .84978 * a * a * b - .0655 * b ** 3 - .01709 * a * a * b * b - .00738 * a + .0053 * a ** 4 - .00039 * a * a * b ** 3 + .00033 * a ** 4 * b - .00012 * a * b;
  const lo = 5260.52916 * a + 105.94684 * a * b + 2.45656 * a * b * b - .81885 * a ** 3 + .05594 * a * b ** 3 - .05607 * a ** 3 * b + .01199 * b - .00256 * a ** 3 * b * b + .00128 * a * b ** 4;
  return [52.1551744 + la / 3600, 5.38720621 + lo / 3600];
}
function wgsNaarRd(lat, lon) {
  const p = .36 * (lat - 52.1551744), l = .36 * (lon - 5.38720621);
  return [155000 + 190094.945 * l - 11832.228 * p * l - 114.221 * p * p * l - 32.391 * l ** 3 - .705 * p - 2.34 * p ** 3 * l - .608 * p * l ** 3 - .008 * l * l + .148 * p * p * l ** 3,
  463000 + 309056.544 * p + 3638.893 * l * l + 73.077 * p * p - 157.984 * p * l * l + 59.788 * p ** 3 + .433 * l - 6.439 * p * p * l * l - .032 * p * l + .092 * l ** 4 - .054 * p * l ** 4];
}

/* ============ 2. Scène ============ */
const canvas = $('gl');
let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { if (/[?&]proef/.test(location.search)) renderer = (await import('./proef.js?v=1798307479')).proefRenderer(canvas); else { $('stat').textContent = 'Deze browser kan geen 3D tonen. Zet hardwareversnelling aan in de instellingen, of open Bouwplek in een actuele Chrome, Edge, Firefox of Safari.'; throw e; } }
renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.75 : 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
const MAXTEX = Math.min(renderer.capabilities.maxTextureSize, TOUCH ? (devicePixelRatio >= 2.5 ? 3072 : 2048) : 4096);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, .5, 9000);
const ctl = new OrbitControls(camera, canvas);
ctl.enableDamping = true; ctl.dampingFactor = .09; ctl.maxPolarAngle = 1.53; ctl.minDistance = 6; ctl.zoomToCursor = !TOUCH;
let vuil = 3; const teken = () => { vuil = 3; };
ctl.addEventListener('change', teken);

const zon = new THREE.DirectionalLight('#fff', 3); zon.castShadow = true;
zon.shadow.mapSize.setScalar(TOUCH ? 2048 : 4096); zon.shadow.bias = -.00025; zon.shadow.normalBias = .12;
const hemel = new THREE.HemisphereLight('#dfe9f2', '#8b8576', .5);
scene.add(zon, zon.target, hemel);
const lucht = new Sky(); lucht.scale.setScalar(8000);
Object.assign(lucht.material.uniforms.turbidity, { value: 3.2 }); lucht.material.uniforms.rayleigh.value = 1.1; lucht.material.uniforms.mieCoefficient.value = .004; lucht.material.uniforms.mieDirectionalG.value = .8;
const koepel = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: { z: { value: new THREE.Vector3(0, 1, 0) }, maq: { value: 0 } }, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec3 d;uniform vec3 z;uniform float maq;
float wh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float wn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(wh(i),wh(i+vec2(1,0)),f.x),mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x),f.y);}
 void main(){vec3 n=normalize(d);float h=max(n.y,0.),dag=smoothstep(-.12,.16,z.y),laag=1.-smoothstep(.0,.38,z.y),s=max(dot(n,z),0.);
 vec3 top=mix(vec3(.035,.05,.095),vec3(.29,.50,.75),dag),hor=mix(vec3(.10,.12,.17),vec3(.80,.87,.91),dag);
 hor=mix(hor,vec3(.95,.72,.50),laag*dag*pow(s,2.)*.85);vec3 c=mix(hor,top,pow(h,.52));

 if(n.y>.02&&maq<.5){vec2 p=n.xz/(n.y+.16)*1.15;float w=0.,a=.5;vec2 q=p+vec2(3.7,1.3);for(int i=0;i<5;i++){w+=a*wn(q);q=q*2.07+vec2(1.7,9.2);a*=.5;}float dk=smoothstep(.50,.80,w)*smoothstep(.02,.20,n.y);vec3 wk=mix(vec3(.09,.10,.13),mix(vec3(1.),vec3(1.,.86,.74),laag*.8)*(.99-.16*smoothstep(.6,.95,w)),dag);c=mix(c,wk,dk*.72);}
 c+=vec3(1.,.86,.66)*(pow(s,350.)*.7+pow(s,14.)*.16)*dag;c=mix(c,mix(vec3(.16),vec3(.905,.90,.885),dag),maq);
 gl_FragColor=vec4(c,1.);}` }));
koepel.frustumCulled = false; koepel.renderOrder = -1; scene.add(koepel);
const pm = new THREE.PMREMGenerator(renderer), luchtScene = new THREE.Scene(); let omgRT = null;

const wereld = new THREE.Group(); scene.add(wereld);
const S = { stijl: 'echt', straal: TOUCH ? 150 : 200, loop: false, gen: 0 };
const W = {};          // alles van de geladen plek
const U = { tijd: { value: 0 }, ram: { value: new THREE.DataTexture(new Float32Array(4), 1, 1, THREE.RGBAFormat, THREE.FloatType) }, dak: { value: null }, dakR: { value: 1 }, toon: { value: new THREE.Vector2(1, 1) }, dagl: { value: 1 }, vlak: { value: null }, nacht: { value: 0 } }; { const w = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); w.needsUpdate = true; U.dak.value = U.vlak.value = w; } U.ram.value.needsUpdate = true;
const CEL = .25;       // rastermaat waarmee de shader een gemeten raam opzoekt

/* ---- materialen ---- */
/* Een luchtfoto heeft zelf al zon en schaduw. fotoToon haalt de blauwe zweem uit schaduw en trekt donker op zonder licht te laten uitbijten;
   NEUTRAAL laat de lucht de foto niet nog eens blauw kleuren */
const FOTO = `uniform vec2 uToon;uniform float uDagl;float gL=9.;vec3 fotoToon(vec3 c){float l=dot(c,vec3(.3,.55,.15)),k=smoothstep(.80,1.02,c.b/max(c.g,.0005));gL=l*uToon.x/.135;c=mix(c,l*vec3(1.035,1.,.94),k*.86);float g=mix(uToon.x,1.,.25*k);return c*uToon.x/(1.+(uToon.x-1.)*min(l/max(uToon.y,.01),2.));}`;
const neutraal = m => { m.userData.na = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '{vec3 w=vec3(.3,.55,.15);float a=dot(diffuseColor.rgb,w),b=dot(outgoingLight,w);b=max(b,a*.92*uDagl*(1.-smoothstep(.3,.95,gL)));outgoingLight=mix(outgoingLight,mix(vec3(a),diffuseColor.rgb,.84)*(b/max(a,.0005)),.9*uDagl);}\n#include <opaque_fragment>'); }; return m; };
const RUIS = `
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
`;
function patch(m, vKop, vMain, fKop, fMain, na = 'color_fragment') {
  m.onBeforeCompile = s => {
    s.uniforms.uTijd = U.tijd; s.uniforms.uRam = U.ram; s.uniforms.uVlak = U.vlak; s.uniforms.uVR = U.dakR; s.uniforms.uNacht = U.nacht; s.uniforms.uToon = U.toon; s.uniforms.uDagl = U.dagl;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + vKop).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vMain);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + RUIS + fKop).replace(`#include <${na}>`, `#include <${na}>\n` + fMain);
    m.userData.na?.(s);
  };
  m.customProgramCacheKey = () => fMain + vMain; return m;
}
const M = {};
M.grond = patch(new THREE.MeshStandardMaterial({ roughness: .95 }), 'varying vec2 vG;', 'vG=position.xz;', 'varying vec2 vG;uniform sampler2D uVlak;uniform float uVR;' + FOTO, `
 diffuseColor.rgb=fotoToon(diffuseColor.rgb);
 float pw=max(length(fwidth(vG)),.0001);vec3 vl=texture2D(uVlak,vec2(vG.x+uVR,uVR-vG.y)/(2.*uVR)).rgb;
 float n1=vn(vG*3.1)*.5+vn(vG*9.)*.5, n2=vn(vG*31.)*.6+vn(vG*77.)*.4;
 float d=(n1-.5)*.16*(1.-smoothstep(.08,.5,pw))+(n2-.5)*.3*(1.-smoothstep(.01,.07,pw));
 d*=1.-.6*max(vl.r,vl.g);
 {float na=1.-smoothstep(.02,.075,pw);if(na>0.&&vl.r>.05){vec2 k=vG/vec2(.21,.105);float rij=floor(k.y);k.x+=.5*mod(rij,2.);vec2 f=abs(fract(k)-.5);float vg=max(smoothstep(.45,.49,f.x),smoothstep(.41,.48,f.y));d+=vl.r*na*((h21(floor(k))-.5)*.24-vg*.26);}
  float nt=1.-smoothstep(.03,.12,pw);if(nt>0.&&vl.g>.05){vec2 k=vG/.3;vec2 f=abs(fract(k)-.5);d+=vl.g*nt*((h21(floor(k)+7.)-.5)*.10-smoothstep(.465,.495,max(f.x,f.y))*.24);}
  float ng=1.-smoothstep(.01,.06,pw);if(ng>0.&&vl.b>.05){float h=vn(vG*vec2(95.,41.))*.55+vn(vG*vec2(37.,88.)+3.)*.45;d+=vl.b*ng*(h-.5)*.55;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.93,1.05,.86),vl.b*ng*.6);}}
 diffuseColor.rgb*=1.+d;{float gl=dot(diffuseColor.rgb,vec3(.3,.55,.15));diffuseColor.rgb=max(vec3(0.),mix(vec3(gl),diffuseColor.rgb,1.14));}`);
M.grondMaq = new THREE.MeshStandardMaterial({ roughness: 1 });
M.zijkant = new THREE.MeshStandardMaterial({ color: '#8a7f72', roughness: 1 });
M.zijkantMaq = new THREE.MeshStandardMaterial({ color: '#dcdcd9', roughness: 1 });
M.dak = patch(new THREE.MeshStandardMaterial({ roughness: .82, side: THREE.DoubleSide }), 'varying vec3 vP;varying vec3 vNo;attribute vec4 aT;varying vec4 vT;', 'vP=position;vNo=normal;vT=aT;', 'varying vec3 vP;varying vec3 vNo;varying vec4 vT;' + FOTO, `
 {vec3 n=normalize(vNo);if(vT.r+vT.g+vT.b<=.004||n.y>=.965)diffuseColor.rgb=fotoToon(diffuseColor.rgb);if(vT.r+vT.g+vT.b>.004){float lt=dot(diffuseColor.rgb,vec3(.3,.55,.15));diffuseColor.rgb=vT.rgb*clamp(pow(max(lt,.0005)/max(vT.a,.002),.55),.72,1.32);}else{float lu=dot(diffuseColor.rgb,vec3(.3,.55,.15)),hel=n.y<.965?.72:.22;vec3 kl=diffuseColor.rgb/max(lu,.012);kl=mix(kl,vec3(1.06,1.,.92),smoothstep(.09,.015,lu)*.75);float dl=n.y<.965?.17:.24;lu=mix(lu,dl,hel);diffuseColor.rgb=kl*(lu<dl?lu:dl+(lu-dl)*.6);}if(n.y>.34&&n.y<.965){vec2 d=normalize(n.xz);float s=dot(vP.xz,d)/n.y/.33,t=dot(vP.xz,vec2(-d.y,d.x))/.23;float f=max(fwidth(s),fwidth(t)),na=1.-smoothstep(.12,.55,f);
  float r=fract(s),k=abs(fract(t)-.5)*2.;float sch=1.-.42*smoothstep(.80,.99,r)+.10*smoothstep(.0,.2,r)-.34*smoothstep(.72,1.,k);
  diffuseColor.rgb*=mix(1.,sch*(.90+.2*h21(floor(vec2(s,t)))),na);}}`);
neutraal(M.grond); neutraal(M.dak);
/* Doek: overkappingen, luifels en schuurdaken dragen de foto zelf */
M.doek = neutraal(patch(new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide }), '', '', 'uniform float uVR;' + FOTO, '#ifdef USE_MAP\n{float lod=log2(max(1.,float(textureSize(map,0).x)*1.5/(2.*uVR)));vec3 zacht=textureLod(map,vMapUv,lod).rgb;diffuseColor.rgb=mix(zacht*diffuse,diffuseColor.rgb,.38);}\n#endif\ndiffuseColor.rgb=fotoToon(diffuseColor.rgb);'));
M.maq = new THREE.MeshStandardMaterial({ color: '#f4f3f0', roughness: .9, side: THREE.DoubleSide });
/* Materialen (nummers in STOF van bijzonder.js): u langs het vlak, v omhoog, w = meters per beeldpunt. Fijne patronen vervagen op afstand */
const STOFGL = `
vec3 stofBlok(vec3 c,vec2 q,vec2 m,float w,float sterk){vec2 b=q/m;float rij=floor(b.y);b.x+=.5*mod(rij,2.)+.23*h21(vec2(rij,3.));float na=1.-smoothstep(m.y*.22,m.y*.7,w);vec2 f=abs(fract(b)-.5);float vg=max(smoothstep(.5-.022/m.x-w/m.x,.5-.008/m.x,f.x),smoothstep(.5-.022/m.y-w/m.y,.5-.008/m.y,f.y));c*=1.+(h21(floor(b)+11.)-.5)*sterk*na;return mix(c,c*.62,vg*.75*na);}
vec3 weer(vec3 c,vec2 q,float s){return c*(1.+s*((vn(q*vec2(.35,.22))-.5)*.34+(vn(vec2(q.x*1.7,q.y*.07+9.))-.5)*.26));}
vec3 stof(vec3 c,int m,vec2 q,float w,float schuin){
 if(m==1){float na=1.-smoothstep(.02,.055,w);vec2 b=q/vec2(.22,.0625);float rij=floor(b.y);b.x+=.5*mod(rij,2.);vec2 f=abs(fract(b)-.5);float vg=max(smoothstep(.45,.485,f.x),smoothstep(.40,.47,f.y));c*=1.+(h21(floor(b))-.5)*.36*na;c=mix(c,c*.5+vec3(.13,.12,.105),vg*.6*na);c*=1.+(h21(floor(q/vec2(.66,.25)))-.5)*.13*(1.-smoothstep(.08,.22,w));return weer(c,q,.75);}
 if(m==2)return weer(stofBlok(c,q,vec2(.95,.42),w,.30),q,1.);
 if(m==3){float na=1.-smoothstep(.05,.2,w);vec2 b=q/vec2(.26,.2);float rij=floor(b.y);b.x+=.5*mod(rij,2.);vec2 f=fract(b);c*=1.+((h21(floor(b))-.5)*.42-.34*smoothstep(.2,.0,f.y)-.22*smoothstep(.44,.5,abs(f.x-.5)))*na;c*=1.+(h21(vec2(floor(q.x/1.3),floor(q.y/.6)))-.5)*.12;return weer(c,q,.6);}
 if(m==4){float na=1.-smoothstep(.02,.09,w);c*=1.+(vn(q*vec2(34.,5.))-.5)*.6*na;c*=1.+(vn(q*vec2(2.2,1.1))-.5)*.35;c*=1.-.2*smoothstep(.86,1.,fract(q.y/1.15))*(1.-smoothstep(.1,.3,w));return c;}
 if(m==5){float b=q.x/.2,na=1.-smoothstep(.03,.12,w);c*=1.+((h21(vec2(floor(b),5.))-.5)*.4+(vn(vec2(q.x*40.,q.y*2.5))-.5)*.3)*na;return mix(c,c*.4,smoothstep(.42,.49,abs(fract(b)-.5))*na);}
 if(m==6){float na=1.-smoothstep(.06,.4,w);c*=1.-.24*smoothstep(.46-w/2.4,.495,abs(fract(q.y/2.4)-.5))*na;c*=1.+(h21(vec2(floor(q.y/2.4),2.))-.5)*.09;c*=1.+(vn(q*vec2(9.,1.))-.5)*.08*(1.-smoothstep(.03,.1,w));return weer(c,q,.85);}
 if(m==7){float na=1.-smoothstep(.05,.25,w),b=q.x/.6;c*=1.+(h21(vec2(floor(b),7.))-.5)*.1;c=mix(c,c*.6,smoothstep(.44-w/.6,.49,abs(fract(b)-.5))*na*.8);return weer(c,q,.45);}
 if(m==8){float na=1.-smoothstep(.08,.45,w);vec2 b=q/vec2(1.5,1.2);c*=1.+(h21(floor(b)+4.)-.5)*.1;vec2 f=abs(fract(b)-.5);return mix(c,c*.6,max(smoothstep(.475-w/1.5,.495,f.x),smoothstep(.47-w/1.2,.495,f.y))*na);}
 if(m==9){float na=1.-smoothstep(.05,.25,w),b=q.x/.55;c=mix(c,vec3(.14,.105,.075),.55*smoothstep(.62,.95,vn(vec2(q.x*1.1,q.y*.16+3.))));c*=1.+(vn(q*vec2(1.3,.5))-.5)*.4;return mix(c,c*.6,smoothstep(.43-w/.55,.49,abs(fract(b)-.5))*na*.8);}
 if(m==10)return weer(stofBlok(c,q,vec2(.46,.24),w,.42),q,1.2);
 return c;}
`;
/* Gevel: baksteen, ramen en deuren op schaal, afgeleid van bouwjaar, hoogte en gevelbreedte */
M.muur = patch(new THREE.MeshStandardMaterial({ roughness: .88, vertexColors: true, side: THREE.FrontSide }),
  'attribute vec4 aW;attribute vec4 aS;attribute vec4 aG;varying vec2 vW;varying float vGu;flat varying vec2 vT;flat varying vec4 vS;flat varying highp vec3 vR;', 'vW=aW.xy;vT=aW.zw;vS=aS;vGu=aG.x;vR=aG.yzw;', 'varying vec2 vW;varying float vGu;flat varying vec2 vT;flat varying vec4 vS;flat varying highp vec3 vR;uniform highp sampler2D uRam;uniform float uNacht;float gGlas;float gLicht;' + STOFGL, `
 {
  gGlas=0.;gLicht=0.;
  float u=vW.x,v=vW.y,len=vT.x,eave=vT.y,base=vS.x,code=floor(vS.y+.01),st=mod(code,10.),era=floor(code/10.),seed=vS.z,dicht=vS.w,rest=fract(vS.y);
  bool kast=rest>.15&&rest<.33,paleis=rest>.33&&rest<.48;if(kast||paleis)era=0.;
  int soortSteen=rest>.7&&rest<.8||rest>.33&&rest<.385?1:rest>.6&&rest<.7?10:rest>.43&&rest<.6?2:0;bool spek=soortSteen==1;
  bool voor=dicht>19.;if(voor)dicht-=20.;bool winkel=dicht>5.;if(winkel)dicht-=10.;
  float fu=max(fwidth(u),.0005),fv=max(fwidth(v),.0005),fw=max(fu,fv);
  bool publ=st==7.,balk=st==8.,plank=st==9.;if(publ||balk)st=2.;if(plank)st=4.;
  if(st<5.5){
  vec3 steen=diffuseColor.rgb;
  if(soortSteen>0&&st<3.5){diffuseColor.rgb=stof(diffuseColor.rgb,soortSteen,vec2(u+seed*40.,v),fw,1.);
   if(spek){float na=1.-smoothstep(.05,.3,fw),bd=smoothstep(.085+fv,.085,abs(fract(v/1.45)-.5)*1.45);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.46,.38),bd*mix(.35,.85,na));}
   if(v<.6)diffuseColor.rgb*=.72;
  }else if(st<3.5){
   vec2 b=vec2(u/.22,v/.0625);float rij=floor(b.y);b.x+=.5*mod(rij,2.);
   float nabij=(1.-smoothstep(.012,.045,fw))*(1.-.88*smoothstep(.44,.60,dot(steen,vec3(.3,.55,.15))));
   vec2 bf=abs(fract(b)-.5);float voeg=max(smoothstep(.45,.485,bf.x),smoothstep(.40,.47,bf.y));
   float toon=h21(floor(b)+seed*7.);
   if(st<2.5||st==3.){diffuseColor.rgb*=1.+(toon-.5)*.38*nabij;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.5+(era>3.?vec3(.09):vec3(.17,.16,.145)),voeg*.65*nabij);}
   diffuseColor.rgb*=.90+.16*vn(vec2(u*.6+seed*31.,v*.45))+.05*vn(vec2(u*3.,v*2.));
   if(st==3.||kast)diffuseColor.rgb*=1.+(h21(floor(vec2(u/.66,v/.25))+seed*3.)-.5)*.14*(1.-smoothstep(.08,.24,fw))+(vn(vec2(u*1.6+seed*9.,v*.08))-.5)*.16;
   if(v<.32&&st<2.5)diffuseColor.rgb*=.66;
  }else if(plank){float pl=u/.19,f=fract(pl);diffuseColor.rgb=mix(vec3(.10,.085,.07),vec3(.20,.16,.12),h21(vec2(floor(pl),seed*9.)))*(1.-.5*smoothstep(.42,.5,abs(f-.5))*(1.-smoothstep(.02,.1,fu)));if(v<.5)diffuseColor.rgb=vec3(.33,.20,.15);
  }else if(st==4.){float gol=.5+.5*sin(u*31.4);diffuseColor.rgb*=1.-.22*gol*(1.-smoothstep(.02,.09,fu));}
  if(st<2.5)diffuseColor.rgb*=1.-.28*smoothstep(eave-.45,eave,v)*step(v,eave+.02);
  diffuseColor.rgb*=.86+.14*smoothstep(0.,1.1,v);
  float H=max(eave,2.4);
  float lagen=max(1.,floor(H/(kast?4.1:paleis?4.4:st==2.?3.2:era<1.?3.15:2.75)+.3)),lh=H/lagen,laag=floor(v/lh),y=v-laag*lh;
  float vak=kast?3.7:paleis?2.9:st==2.?3.0:st==4.?5.0:era<1.5?2.05:era<2.5?3.0:2.6;
  float nv=max(1.,floor(len/vak+.25)),vb=len/nv,vi=floor(clamp(u/vb,0.,nv-1.)),x=u-(vi+.5)*vb;
  float r=h21(vec2(vi+seed*91.,laag+seed*17.)),r2=h21(vec2(floor(seed*50.),laag*5.+2.)),r3=h21(vec2(vi*3.+seed*13.,7.));
  bool ok=len>1.5&&v>0.&&v<eave&&laag*lh>=base-.4&&r<dicht&&(laag+1.)*lh<=eave+.05;
  float hw=.6,y0=.85,y1=min(lh-.32,2.35);bool deur=false;float roede=0.;
  if(era<1.5){hw=min(vb*.5-.3,.52+.1*r2);y0=.72;y1=min(lh-.3,2.55);roede=1.;}
  else if(era<2.5){hw=min(vb*.5-.28,.85+.35*r2);y0=.95;}
  else if(era<3.5){hw=min(vb*.5-.3,.6+.25*r2);y0=.9;}
  else{hw=min(vb*.5-.3,.5+.4*r2);y0=r2>.5?.12:.8;y1=min(lh-.25,2.5);}
  if(st==1.&&laag==0.&&!kast&&!paleis){
   float dv=floor(seed*nv);bool dr=voor?(vi==dv||(nv>5.&&mod(vi-dv,3.)==0.)):vi==dv;
   if(dr){hw=.48;y0=0.;y1=min(lh-.25,era<1.5?2.65:2.3);deur=true;ok=len>1.5&&v>0.&&dicht>.2;}
   else{hw=min(vb*.5-.2,era<1.5?.75:1.25);y0=voor?.55:.12;y1=min(lh-.28,era<1.5?2.65:2.35);}
  }
  if(kast){roede=0.;deur=false;x-=(r3-.5)*max(0.,vb-2.2)*.5;ok=len>2.2&&v>0.&&v<eave&&laag*lh>=base-.4&&(laag+1.)*lh<=eave+.05&&r<dicht;
   if(laag==0.){hw=.22;y0=1.5;y1=2.6;}else{hw=.5;y0=1.05;y1=min(lh-.55,2.75);}
   ok=ok&&laag*lh+y0>base+(base>.5?.4:-.1)&&(laag>0.||lagen>1.)&&(lagen<2.5&&eave<9.5?laag==0.:true);
   if(voor&&len>6.&&abs(u-len*.5)<2.2){ok=false;if(laag==0.){x=u-len*.5;hw=1.25;y0=0.;y1=min(lh-.4,3.2);deur=true;ok=v>0.;}}}
  if(paleis){hw=min(vb*.5-.4,.62);y0=.75;y1=min(lh-.55,laag==0.?3.1:laag>=lagen-1.&&lagen>2.?2.2:3.3);deur=false;if(voor&&laag==0.&&vi==floor(nv*.5)){hw=min(vb*.5-.3,.8);y0=0.;deur=true;ok=len>1.5&&v>0.;}}
  if(st==0.){hw=min(vb*.5-.2,1.15);y0=0.;y1=min(2.15,eave-.15);deur=true;ok=len>2.4&&len<5.5&&v>0.&&vi==floor(seed*nv)&&dicht>.1;}
  if(winkel&&laag==0.){hw=vb*.5-.13;y0=.3;y1=min(lh-.3,2.75);deur=false;ok=len>1.7&&v>0.;}
  bool nieuw=st==3.&&era>1.5;
  if(nieuw){float kl=max(1.,floor(len/2.7)),kb=len/kl;x=u-(floor(clamp(u/kb,0.,kl-1.))+.5)*kb;hw=min(kb*.5-.4,.42);y=v;y0=max(base,0.)+(eave>5.?1.5:.9);y1=min(eave-.6,y0+8.);ok=len>3.&&v<eave&&dicht>.3&&y1-y0>.8;if(voor&&abs(u-len*.5)<1.5&&v<2.7){x=u-len*.5;hw=1.3;y0=0.;y1=2.5;deur=true;ok=true;}}
  else if(st==3.){float kl=max(1.,floor(len/3.8)),kb=len/kl;x=u-(floor(clamp(u/kb,0.,kl-1.))+.5)*kb;hw=min(kb*.5-.6,.75);y=v;y0=max(base,0.)+1.9;y1=min(eave-.7,y0+6.5);ok=len>2.6&&v<eave&&dicht>.3&&y1-y0>1.;if(voor&&abs(u-len*.5)<1.3&&v<3.4){x=u-len*.5;hw=1.05;y0=0.;y1=3.1;deur=true;ok=true;}}
  if(st==2.&&!(winkel&&laag==0.)){hw=vb*.5-.22;y0=laag==0.?.25:.8;y1=lh-.38;}
  if(publ){hw=vb*.5-.3;y0=laag==0.&&r3>.75?.05:.95;y1=min(lh-.3,2.75);if(voor&&laag==0.&&vi==floor(nv*.5)){hw=min(vb*.5-.15,1.4);y0=0.;y1=2.6;deur=false;ok=len>1.5&&v>0.;}}
  if(balk){hw=vb*.5-.32;y0=mod(vi+floor(seed*2.),2.)<.5?.1:.85;y1=lh-.3;if(laag==0.&&voor&&vi==floor(nv*.5)){y0=0.;}}
  if(plank){ok=ok&&laag==0.&&r3>.45;}
  if(st==4.){hw=vb*.5-.5;if(laag==0.&&r3>.55){y0=0.;y1=min(3.6,eave-.6);deur=true;}else{y0=lh-1.3;y1=lh-.55;}}
  bool gem=vR.z>.5&&!(winkel&&laag==0.),donker=false;
  if(gem){ok=false;deur=false;vec2 c=floor(vec2(vGu,v)/${CEL});if(v>0.&&c.x>=0.&&c.x<vR.y&&c.y<vR.z){highp float id=vR.x+c.y*vR.y+c.x;vec4 t=texelFetch(uRam,ivec2(int(mod(id,2048.)),int(id/2048.)),0);
   if(t.y!=0.){x=vGu-(c.x+.5)*${CEL}-t.x;hw=abs(t.y);donker=t.y<0.;y=v;y0=t.z;y1=t.w;deur=y0<.03&&hw<.7;ok=true;vec2 wie=vec2(floor((vGu-x)*7.+.5)+seed*31.,floor(y0*5.));r=h21(wie);r3=h21(wie+3.);}}}
  if(ok&&hw>.2&&y1>y0+.3){
   float yb=y1;if((st==3.&&!nieuw)||(era<1.&&seed>.55&&st==1.&&!paleis&&!(kast&&!deur)))yb=y1-.16*(x*x)/(hw*hw);if(kast&&deur)yb=y1-1.1*(1.-sqrt(max(0.,1.-x*x/(hw*hw))));
   float a=smoothstep(hw+fu*.7,hw-fu*.7,abs(x))*smoothstep(y0-fv*.7,y0+fv*.7,y)*smoothstep(yb+fv*.7,yb-fv*.7,y);
   float k=st==2.?.05:era>3.?.055:.08;
   float bin=smoothstep(hw-k+fu*.7,hw-k-fu*.7,abs(x))*smoothstep(y0+k-fv*.7,y0+k+fv*.7,y)*smoothstep(yb-k+fv*.7,yb-k-fv*.7,y);
   if(hw>.68&&!deur)bin*=1.-smoothstep(k*.5+fu*.7,k*.5-fu*.7,abs(x-hw*.3));
   if(kast&&!deur&&hw>.3){bin*=1.-smoothstep(.07+fu*.7,.07-fu*.7,abs(x));bin*=1.-smoothstep(.07+fv*.7,.07-fv*.7,abs(y-mix(y0,y1,.58)));}
   if(paleis&&!deur)bin*=1.-smoothstep(.022+fu*.7,.022-fu*.7,abs(abs(x)-hw*.33));
   if(!deur&&roede>.5)bin*=1.-smoothstep(.035+fv*.7,.035-fv*.7,abs(y-(y1-.55)));
   vec3 koz=era<1.5?(seed<.8?vec3(.82,.81,.77):vec3(.07,.13,.10)):era<2.5?vec3(.80,.80,.78):era<3.5?(seed<.5?vec3(.30,.19,.12):vec3(.78,.77,.74)):(seed<.7?vec3(.10,.11,.12):vec3(.80));
   if(publ)koz=era<2.5?vec3(.80,.79,.75):vec3(.16,.22,.26);else if(balk)koz=vec3(.80,.80,.78);else if(st==2.)koz=mix(vec3(.16,.17,.18),vec3(.7),step(.7,seed));
   if((publ||balk)&&!deur){float q=fract((x+hw)/.95);bin*=1.-smoothstep(.45,.48,abs(q-.5))*(1.-smoothstep(.05,.3,fu));}
   if(gem&&!deur){if(st<2.5)koz=donker?vec3(.075,.08,.085):vec3(.80,.79,.76);if(hw>1.1){float q=fract((x+hw)/(2.*hw/floor(hw/.55)));float qb=2.*hw/floor(hw/.55);bin*=1.-smoothstep(.5-.05/qb-fu,.5-.03/qb,abs(q-.5))*(1.-smoothstep(.05,.3,fu));}}
   float gord=smoothstep(hw*.55,hw*.7,abs(x))*step(.45,r)*(st==1.&&!kast?1.:0.);
   vec3 glas=mix(vec3(.035,.045,.055),vec3(.40,.38,.35),gord*.7);if(kast){float ruit=max(smoothstep(.36,.5,abs(fract((x+y)/.17)-.5)),smoothstep(.36,.5,abs(fract((x-y)/.17)-.5)))*(1.-smoothstep(.02,.08,fw));glas=mix(vec3(.045,.055,.06),vec3(.012),ruit);}else if(r>.8&&st<3.)glas=mix(glas,vec3(.45,.43,.40),step(y1-.7*r3-.2,y)*.8);
   glas*=mix(1.,.45,smoothstep(y1-.35,y1-k,y));
   vec3 deurk=st==4.?vec3(.34,.36,.38):seed<.3?vec3(.04,.11,.08):seed<.55?vec3(.05,.08,.15):seed<.75?vec3(.20,.04,.035):vec3(.26,.25,.23);
   if(st==0.||st==4.)deurk*=.86+.14*step(.5,fract(y*3.));
   if(st==3.){float ld=max(smoothstep(.40,.5,abs(fract(x/.22)-.5)),smoothstep(.42,.5,abs(fract(y/.3)-.5)))*(1.-smoothstep(.03,.12,fw));glas=mix(mix(vec3(.05,.06,.09),vec3(.16,.09,.07),h21(floor(vec2(x/.22,y/.3))+seed)),vec3(.03),ld);koz=nieuw?vec3(.10,.11,.12):vec3(.52,.49,.43);deurk=vec3(.13,.08,.05);if(deur&&abs(x)<.03)deurk*=.3;}
   if(kast){koz=deur?vec3(.42,.39,.33):vec3(.55,.51,.43);if(deur)deurk=vec3(.115,.07,.04)*(.75+.25*step(.12,fract(x/.24)));}
   vec3 vul=deur?deurk:glas;
   if(deur&&st==1.&&!kast){float bl=era<1.5?2.18:1.72;if(y>bl&&y<y1-.06&&abs(x)<.36)vul=glas;if(abs(x)<.36&&abs(y-1.)<.42&&max(abs(x)-.27,abs(y-1.)-.33)>0.)vul*=.8;}
   diffuseColor.rgb=mix(diffuseColor.rgb,mix(koz,vul,bin),a);
   gGlas=deur?0.:a*bin;gLicht=deur?0.:a*bin*(winkel&&laag==0.?1.1:step(st==2.?.62:.45,r)*(.45+.55*r3));
   if(!deur&&y0>.1){float d=smoothstep(hw+.07,hw+.05,abs(x))*step(y0-.09,y)*step(y,y0);diffuseColor.rgb=mix(diffuseColor.rgb,era<1.5?vec3(.50,.48,.44):vec3(.30,.27,.25),d*(1.-a));}
   if(st<2.5&&!winkel){float l=smoothstep(hw+.13,hw+.11,abs(x))*step(yb,y)*step(y,yb+.2)*(1.-a);vec3 lk=era<1.5&&seed<.6?vec3(.60,.57,.50):steen*(.62+.25*step(.12,fract(u/.075)));diffuseColor.rgb=mix(diffuseColor.rgb,lk,l*.85);}
   float sl=smoothstep(.10,0.,yb-y)*a*bin;diffuseColor.rgb*=1.-.35*sl;
  }
  if(!gem&&balk&&laag>0.&&!(dicht<.05)&&mod(vi+floor(seed*2.),2.)<.5&&abs(x)<vb*.5-.12&&v<eave){if(y<1.02&&y>.0){diffuseColor.rgb=mix(seed<.5?vec3(.72,.72,.70):vec3(.45,.50,.52),diffuseColor.rgb,step(.5,fract(u/.11))*.55*(1.-smoothstep(.02,.08,fu)));gGlas=0.;}if(y<.16)diffuseColor.rgb=vec3(.62,.61,.59);}
  }
  if(st==6.&&rest>.05&&rest<.15&&dicht>.3){          // parkeergarage: open stroken met een hek ervoor, alleen waar echt muur is
   float lg=max(1.,floor(eave/2.95+.25)),lh=eave>2.6?max(2.6,min(3.3,eave/lg)):3.,k=floor(v/lh),y=v-k*lh,n=max(1.,floor(len/7.5+.5)),vb=len/n,x=abs(fract(u/vb)-.5)*vb;
   float a=smoothstep(1.05-fv,1.05+fv,y)*smoothstep(lh-.45+fv,lh-.45-fv,y)*smoothstep(vb*.5-.25+fu,vb*.5-.25-fu,x)*step(base-.2,k*lh)*step((k+1.)*lh,eave+.3)*step(1.5,len);
   float hek=smoothstep(.05+fv,.05,abs(y-1.4));diffuseColor.rgb*=.93+.1*vn(vec2(u*.5,v*.5+seed*9.));diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.028,.032,.036),vec3(.30,.31,.31),hek*(1.-smoothstep(.03,.12,fv))),a);
  }
  if(st==5.){float rx=abs(fract(u/1.6)-.5)*1.6,ry=abs(fract(v/1.1)-.5)*1.1;float l=1.-smoothstep(.02,.02+fw,.8-rx)*smoothstep(.02,.02+fw,.55-ry);diffuseColor.rgb=mix(vec3(.30,.37,.37),vec3(.75),l);gGlas=1.-l;}
 }`);
M.muur.userData.na = s => { s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.06,gGlas);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mix(metalness,.35,gGlas);').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=gLicht*uNacht*vec3(1.,.66,.34)*1.25;'); };
M.water = patch(new THREE.MeshStandardMaterial({ color: '#26383a', roughness: .07, metalness: .25 }), 'varying vec2 vG;', 'vG=position.xz;', 'varying vec2 vG;uniform float uTijd;', `
 vec2 q=vG*.55;float e=.06;
 #define GOLF(p) (vn((p)+uTijd*.25)+.5*vn((p)*2.7-uTijd*.4)+.25*vn((p)*6.1+uTijd*.6))
 float g0=GOLF(q);vec2 gr=vec2(GOLF(q+vec2(e,0))-g0,GOLF(q+vec2(0,e))-g0)/e;
 gr*=.055*(1.-smoothstep(.2,2.5,length(fwidth(vG))));
 normal=normalize(normal+(viewMatrix*vec4(-gr.x,0.,-gr.y,0.)).xyz);`, 'normal_fragment_maps');
M.waterMaq = new THREE.MeshStandardMaterial({ color: '#c3ced3', roughness: .35 });
M.paal = new THREE.MeshStandardMaterial({ color: '#5b6166', roughness: .5, metalness: .5 });
M.lampkop = new THREE.MeshStandardMaterial({ color: '#e9e6dc', emissive: '#ffd9a0', emissiveIntensity: 0 });
M.lichtvlek = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), v = g.createRadialGradient(64, 64, 2, 64, 64, 64); v.addColorStop(0, '#ffdfae'); v.addColorStop(.35, '#ffcf8c88'); v.addColorStop(1, '#ffc87800'); g.fillStyle = v; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }); })();
M.zon = (() => { const c = document.createElement('canvas'); c.width = 192; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#0a0d13'; g.fillRect(0, 0, 192, 320); for (let j = 0; j < 10; j++) for (let i = 0; i < 6; i++) { const v = (i * 7 + j * 5) % 4; g.fillStyle = ['#12161f', '#131822', '#10141c', '#141a25'][v]; g.fillRect(8 + i * 29.6, 8 + j * 30.6, 27.6, 28.6); } g.strokeStyle = '#ffffff14'; g.lineWidth = 1; for (let i = 0; i < 18; i++) { g.beginPath(); g.moveTo(13 + i * 9.87, 8); g.lineTo(13 + i * 9.87, 312); g.stroke(); } g.strokeStyle = '#3d434b'; g.lineWidth = 7; g.strokeRect(2, 2, 188, 316); const t = tex(c); return new THREE.MeshStandardMaterial({ map: t, roughness: .38, metalness: .1, envMapIntensity: 1.1 }); })();
M.dakglas = new THREE.MeshStandardMaterial({ color: '#4d6273', roughness: .06, metalness: .55, envMapIntensity: 1.6, emissive: '#ffb765', emissiveIntensity: 0 });
M.koepel = new THREE.MeshStandardMaterial({ color: '#dfe6ea', roughness: .22, metalness: .05, emissive: '#ffb765', emissiveIntensity: 0 });
M.opbouw = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }), 'attribute float aM;flat varying float vM;varying vec3 vP;varying vec3 vNo;', 'vM=aM;vP=position;vNo=normal;', 'uniform float uDagl;flat varying float vM;varying vec3 vP;varying vec3 vNo;' + STOFGL, `
 {int m=int(vM+.5);if(m>0){vec3 n=normalize(vNo);float vl=length(n.xz);vec2 d=vl>.02?n.xz/vl:vec2(1.,0.);vec2 q=vec2(dot(vP.xz,vec2(-d.y,d.x)),vl>.02?vP.y/max(vl,.25):dot(vP.xz,d));float w=max(max(length(dFdx(q)),length(dFdy(q))),.0005);diffuseColor.rgb=stof(diffuseColor.rgb,m,q,w,vl);}}`); M.opbouw.userData.na = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '{vec3 w=vec3(.3,.55,.15);float a=dot(diffuseColor.rgb,w),b=dot(outgoingLight,w);outgoingLight=mix(outgoingLight,diffuseColor.rgb*(b/max(a,.0005)),.8*uDagl);}\n#include <opaque_fragment>'); };
M.abri = new THREE.MeshStandardMaterial({ color: '#8fa6ad', roughness: .12, metalness: .2, transparent: true, opacity: .38, side: THREE.DoubleSide });
M.kast = new THREE.MeshStandardMaterial({ color: '#7d857c', roughness: .7 }); M.oranje = new THREE.MeshStandardMaterial({ color: '#d9661f', roughness: .6 }); M.bord = new THREE.MeshStandardMaterial({ color: '#dfe2e3', roughness: .5, side: THREE.DoubleSide }); M.stoep = new THREE.MeshStandardMaterial({ color: '#85837d', roughness: .95, side: THREE.DoubleSide });
M.rail = new THREE.MeshStandardMaterial({ color: '#8b7d72', roughness: .35, metalness: .7, side: THREE.DoubleSide });
M.ligger = new THREE.MeshStandardMaterial({ color: '#8f8a82', roughness: .95 });
M.lijn = new THREE.MeshStandardMaterial({ color: '#7d7a73', roughness: .95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }); M.vak = M.lijn.clone(); M.vak.color.set('#c4c2bb'); M.lijnMaq = M.lijn.clone(); M.lijnMaq.color.set('#bdbcb7'); M.put = M.lijn.clone(); M.put.color.set('#45443f');
M.perron = new THREE.MeshStandardMaterial({ color: '#b4b1aa', roughness: .95, side: THREE.DoubleSide });
M.hek = new THREE.MeshStandardMaterial({ color: '#6a665e', roughness: .9, side: THREE.DoubleSide });
M.leer = new THREE.MeshStandardMaterial({ color: '#4d4e4d', roughness: .95, side: THREE.DoubleSide }); M.schuurdeur = new THREE.MeshStandardMaterial({ color: '#4c5a50', roughness: .8 });
M.schutting = patch(new THREE.MeshStandardMaterial({ color: '#75685a', roughness: .95, side: THREE.DoubleSide }), 'varying vec3 vP;', 'vP=position;', 'varying vec3 vP;', '{float u=(vP.x+vP.z)/.14,f=fract(u),k=1.-smoothstep(.05,.35,fwidth(u));diffuseColor.rgb*=1.-.35*k*smoothstep(.40,.5,abs(f-.5))+(h21(vec2(floor(u),3.))-.5)*.25*k;}');
M.hout = new THREE.MeshStandardMaterial({ color: '#8b6a48', roughness: .85 });
M.muurtje = new THREE.MeshStandardMaterial({ color: '#8d6d59', roughness: .95, side: THREE.DoubleSide });
M.haag = patch(new THREE.MeshStandardMaterial({ color: '#47543a', roughness: 1, side: THREE.DoubleSide }), 'varying vec3 vP;', 'vP=position;', 'varying vec3 vP;', 'vec3 hn=abs(normalize(cross(dFdx(vP),dFdy(vP))));vec2 hk=hn.y>.6?vP.xz:vec2(hn.x>hn.z?vP.z:vP.x,vP.y);float hf=max(length(fwidth(hk)),.0001);float hb=vn(hk*4.)*.35+vn(hk*13.+5.)*.35*(1.-smoothstep(.04,.12,hf))+vn(hk*37.+9.)*.45*(1.-smoothstep(.012,.05,hf));hb+=.175*smoothstep(.04,.12,hf)+.225*smoothstep(.012,.05,hf);diffuseColor.rgb*=.38+1.15*hb;diffuseColor.rgb*=mix(vec3(.9,1.,.8),vec3(1.12,1.04,.86),vn(hk*21.+3.));');
M.functie = patch(new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide, userData: { fun: true } }), 'attribute vec3 aF;varying vec3 vF;', 'vF=aF;', 'varying vec3 vF;', 'diffuseColor.rgb=vF;');
M.maqGlas = new THREE.MeshStandardMaterial({ color: '#e9e6de', roughness: .9, side: THREE.DoubleSide, transparent: true, opacity: .66 });
M.kies = new THREE.MeshBasicMaterial({ color: '#d8401f', transparent: true, opacity: .34, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

/* ---- bomen ---- */
function rnd(z) { return () => { z |= 0; z = z + 0x6D2B79F5 | 0; let t = Math.imul(z ^ z >>> 15, 1 | z); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const bladTex = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'), r = rnd(4);
  for (let i = 0; i < 1150; i++) {
    const a = r() * 6.283, d = Math.sqrt(r()) * 116, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, l = 150 + r() * 105 | 0;
    g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.fillStyle = `rgb(${l},${l},${l * .92 | 0})`; g.beginPath(); g.ellipse(0, 0, 4.6 + r() * 3.4, 2.2 + r() * 1.6, 0, 0, 6.3); g.fill(); g.restore();
  }
  g.fillStyle = '#8a8a80'; g.fillRect(0, 0, 14, 14);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
})();
M.blad = new THREE.MeshStandardMaterial({ map: bladTex, alphaTest: .36, roughness: .9, side: THREE.DoubleSide, vertexColors: true });
M.kiesBoom = new THREE.MeshBasicMaterial({ color: '#d8401f', map: bladTex, alphaTest: .36, transparent: true, opacity: .6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const inPand = s => { s.uniforms.uDak = U.dak; s.uniforms.uDakR = U.dakR; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', `#include <begin_vertex>
 {vec4 w=vec4(position,1.);
 #ifdef USE_INSTANCING
 w=instanceMatrix*w;
 #endif
 vWp=(modelMatrix*w).xyz;}`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;uniform sampler2D uDak;uniform float uDakR;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{float h=texture2D(uDak,vec2(vWp.x+uDakR,uDakR-vWp.z)/(2.*uDakR)).r;if(h>.002&&vWp.y<h*150.-29.4)discard;}'); };
M.blad.onBeforeCompile = s => { inPand(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aK;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\ntransformed.y=aK.y+(position.y-aK.y)/.36*clamp(length(instanceMatrix[0].xyz)/length(instanceMatrix[1].xyz),.12,.7);\n#endif').replace('vec4 w=vec4(position,1.)', 'vec4 w=vec4(transformed,1.)'); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;'); };
M.boomMaq = new THREE.MeshStandardMaterial({ color: '#ecebe6', roughness: 1 }); M.boomMaq.onBeforeCompile = inPand;
/* Boom met hoogte 1 en kroonstraal 1; soort: 0 loof, 1 naald, 2 zuil */
function boomGeo(soort, seed, kaarten) {
  const r = rnd(seed), P = [], N = [], T = [], C = [], I = [], K = [];
  const kroonY = soort === 1 ? .56 : .62, ry = soort === 1 ? .43 : .37;
  const breed = t => soort === 1 ? Math.max(.06, 1 - t) : 1;     // t = 0 onder, 1 top
  const add = (p, n, u, c) => { P.push(...p); N.push(...n); T.push(...u); C.push(...c); K.push(...p); return P.length / 3 - 1; };
  const bruin = [.30, .25, .20];
  for (let k = 0; k < 6; k++) {                                   // stam
    const a = k / 6 * 6.283, b = (k + 1) / 6 * 6.283, q = (a, y, s) => add([Math.cos(a) * s, y, Math.sin(a) * s], [Math.cos(a), 0, Math.sin(a)], [.02, .98], bruin);
    const i0 = q(a, -.03, .075), i1 = q(b, -.03, .075), i2 = q(b, .6, .035), i3 = q(a, .6, .035); I.push(i0, i2, i1, i0, i3, i2);
  }
  const ico = new THREE.IcosahedronGeometry(1, 1), ip = ico.attributes.position;   // donkere kern tegen doorkijk
  for (let i = 0; i < ip.count; i++) {
    const x = ip.getX(i), y = ip.getY(i), z = ip.getZ(i), t = (y + 1) / 2, s = .54 * breed(t * .9);
    I.push(add([x * s, kroonY + y * ry * .6, z * s], [x, y, z], [.02, .98], [.80, .82, .68]));
  }
  for (let k = 0; k < kaarten; k++) {
    const a = r() * 6.283, y = r() * 2 - 1, q = Math.sqrt(1 - y * y), d = .62 + .36 * r(), t = (y * d + 1) / 2;
    const c = [Math.cos(a) * q * d * breed(t), kroonY + y * ry * d, Math.sin(a) * q * d * breed(t)], n = new THREE.Vector3(Math.cos(a) * q, y * .9 + .25, Math.sin(a) * q).normalize();
    const e = new THREE.Euler(r() * 3.1, r() * 6.28, r() * 3.1), X = new THREE.Vector3(1, 0, 0).applyEuler(e), Y = new THREE.Vector3(0, 1, 0).applyEuler(e); if (k % 5 < 3) { const h = r() * 6.28, u = new THREE.Vector3(Math.abs(n.y) > .8 ? 1 : 0, Math.abs(n.y) > .8 ? 0 : 1, 0).cross(n).normalize(), w = new THREE.Vector3().crossVectors(n, u); X.copy(u).multiplyScalar(Math.cos(h)).addScaledVector(w, Math.sin(h)).addScaledVector(n, (r() - .5) * .7).normalize(); Y.crossVectors(n, X).normalize(); } const g = (soort === 1 ? .34 : .44) * (.8 + .5 * r()), l = .62 + .38 * t + .12 * r();
    const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add([c[0] + (X.x * i + Y.x * j) * g, c[1] + (X.y * i + Y.y * j) * g * .36, c[2] + (X.z * i + Y.z * j) * g], [n.x, n.y, n.z], [.065 + (i + 1) * .4675, (j + 1) * .4675], [l, l, l]));
    I.push(id[0], id[1], id[2], id[0], id[2], id[3]); for (const i of id) for (let j = 0; j < 3; j++) K[i * 3 + j] = c[j];
  }
  return maakGeo(P, N, { uv: [T, 2], color: [C, 3], aK: [K, 3] }, I);
}
function boomBlok(soort) {
  const P = [], N = [], I = [], add = (x, y, z, nx, ny, nz) => { P.push(x, y, z); N.push(nx, ny, nz); I.push(P.length / 3 - 1); };
  const st = new THREE.CylinderGeometry(.05, .06, .5, 5, 1, true).toNonIndexed(), kr = soort === 1 ? new THREE.ConeGeometry(1, .86, 9).toNonIndexed() : new THREE.IcosahedronGeometry(1, 2);
  let p = st.attributes.position, n = st.attributes.normal; for (let i = 0; i < p.count; i++) add(p.getX(i), p.getY(i) + .24, p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
  p = kr.attributes.position; n = kr.attributes.normal; for (let i = 0; i < p.count; i++) add(p.getX(i), soort === 1 ? p.getY(i) + .57 : .63 + p.getY(i) * .37, p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
  return maakGeo(P, N, {}, I);
}
function maakGeo(P, N, extra, I) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (N) g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  for (const k in extra) g.setAttribute(k, new THREE.Float32BufferAttribute(...extra[k])); if (I) g.setIndex(I); return g;
}
const BOOM = [0, 1, 2].map(s => ({ echt: [boomGeo(s, 11 + s, TOUCH ? 60 : 130), boomGeo(s, 51 + s, TOUCH ? 54 : 115)], maq: boomBlok(s) }));

/* ============ 3. Rasters en vormen ============ */
function vulGaten(a, n) {                 // gaten (onder gebouwen, water) vullen vanuit de randen
  const lagen = [[Float32Array.from(a, v => v === v ? v : 0), Float32Array.from(a, v => v === v ? 1 : 0), n]];
  while (lagen.at(-1)[2] > 1) {
    const [v, w, m] = lagen.at(-1), k = Math.ceil(m / 2), V = new Float32Array(k * k), G = new Float32Array(k * k);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const q = (j >> 1) * k + (i >> 1), p = j * m + i; V[q] += v[p] * w[p]; G[q] += w[p]; }
    for (let q = 0; q < k * k; q++) if (G[q] > 0) { V[q] /= G[q]; G[q] = Math.min(1, G[q]); }
    lagen.push([V, G, k]);
  }
  for (let l = lagen.length - 2; l >= 0; l--) {
    const [v, w, m] = lagen[l], [V, , k] = lagen[l + 1];
    const op = (i, j) => V[clamp(j, 0, k - 1) * k + clamp(i, 0, k - 1)];
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) if (!w[j * m + i]) {
      const x = (i - .5) / 2, y = (j - .5) / 2, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      v[j * m + i] = (op(x0, y0) * (1 - fx) + op(x0 + 1, y0) * fx) * (1 - fy) + (op(x0, y0 + 1) * (1 - fx) + op(x0 + 1, y0 + 1) * fx) * fy; w[j * m + i] = 1;
    }
  }
  return lagen[0][0];
}
const opp2 = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
function knip(ring, R) {                  // Sutherland-Hodgman op het vierkant [-R,R]
  for (const [as, t] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
    const uit = [], bin = p => p[as] * t <= R;
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], a = bin(p), b = bin(q); if (a) uit.push(p);
      if (a !== b) { const f = (R * t - p[as]) / (q[as] - p[as]); uit.push(as ? [p[0] + f * (q[0] - p[0]), R * t] : [R * t, p[1] + f * (q[1] - p[1])]); }
    });
    ring = uit; if (ring.length < 3) return [];
  }
  return ring;
}
const polygonen = f => f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [];
const lijnen = f => f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [];
const lok = r => r.map(p => [p[0] - W.cx, p[1] - W.cy]);
const dicht = r => { const a = r[0], b = r.at(-1); return a[0] === b[0] && a[1] === b[1] ? r.slice(0, -1) : r; };
function masker(polys, n, R) {            // polygonen (lokaal) naar raster, rij 0 = noord
  const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }), k = n / (2 * R);
  g.fillStyle = '#fff'; for (const rs of polys) { g.beginPath(); for (const r of rs) { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + R) * k, (R - p[1]) * k)); g.closePath(); } g.fill('evenodd'); }
  const d = g.getImageData(0, 0, n, n).data, m = new Uint8Array(n * n); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 110 ? 1 : 0; return m;
}
function vlakGeo(ringen, y, uv) {         // plat of licht hellend vlak; y = getal of functie(x, noord)
  const c = ringen[0].map(p => new THREE.Vector2(...p)), g = ringen.slice(1).map(r => r.map(p => new THREE.Vector2(...p))), t = THREE.ShapeUtils.triangulateShape(c, g), a = [...c, ...g.flat()], P = [], T = [], I = [];
  for (const p of a) { P.push(p.x, typeof y === 'function' ? y(p.x, p.y) : y, -p.y); T.push((p.x + W.R) / (2 * W.R), (p.y + W.R) / (2 * W.R)); }
  for (const [i, j, k] of t) { const s = (a[j].x - a[i].x) * (a[k].y - a[i].y) - (a[k].x - a[i].x) * (a[j].y - a[i].y); s > 0 ? I.push(i, j, k) : I.push(i, k, j); }
  const geo = maakGeo(P, null, uv ? { uv: [T, 2] } : {}, I); geo.computeVertexNormals(); return geo;
}
function voegSamen(gs) {
  const P = [], N = [], T = [], I = []; let o = 0; const uv = gs[0]?.attributes.uv;
  for (const g of gs) { for (const v of g.attributes.position.array) P.push(v); for (const v of g.attributes.normal.array) N.push(v); if (uv) for (const v of g.attributes.uv.array) T.push(v); for (const i of g.index.array) I.push(i + o); o += g.attributes.position.count; }
  return maakGeo(P, N, uv ? { uv: [T, 2] } : {}, I);
}

/* ============ 4. Plek laden ============ */
const stat = {}, klok = []; let t0 = 0;
function meld(k, t, fout) { stat[k] = [t, fout]; klok.push(`${((performance.now() - t0) / 1000).toFixed(1)}s ${k}: ${t}`); tekenStat(); }
function tekenStat() {
  const el = $('stat'), rij = Object.entries(stat); el.replaceChildren();
  for (const [k, [t, f]] of rij) { const d = document.createElement('div'), a = document.createElement('span'), b = document.createElement('span'); a.textContent = k; b.textContent = t; if (f) d.className = 'err'; d.append(a, b); el.append(d); }
  const klaar = rij.filter(r => /^klaar|^niet hier/.test(r[1][0]) || r[1][1]).length, b = document.createElement('div'), i = document.createElement('i'); b.id = 'bar'; i.style.width = klaar / rij.length * 100 + '%'; b.append(i); el.append(b);
  const fout = rij.some(r => r[1][1]); el.hidden = false;
  if (klaar === rij.length) { if (fout) { const k = document.createElement('button'); k.className = 'btn'; k.textContent = 'Probeer opnieuw'; k.onclick = () => laad(W.cx, W.cy, W.naam); const s = document.createElement('button'); s.className = 'btn'; s.textContent = 'Sluit'; s.onclick = () => { el.hidden = true; }; el.append(k, s); } else { const g = S.gen; setTimeout(() => { if (g === S.gen) el.hidden = true; }, 900); } }
}
function ruimOp(o) { o.traverse(c => { if (!c.userData.deelGeo) c.geometry?.dispose(); c.dispose?.(); }); o.removeFromParent(); }

async function laad(cx, cy, naam) {
  t0 = performance.now(); klok.length = 0; const gen = ++S.gen, nog = () => gen === S.gen, R = S.straal, bb = [cx - R, cy - R, cx + R, cy + R], verhuisd = W.cx !== cx || W.cy !== cy;
  while (wereld.children.length) ruimOp(wereld.children[0]);
  for (const t of [W.grondTex, W.fotoTex, W.kaartTex, W.aoTex, W.verTex, W.bordTex, W.ramTex, W.dakTex, W.vlakTex, W.strakTex]) t?.dispose();
  const ontwerp = W.ontwerp, verborgen = verhuisd ? new Set() : W.verborgen || new Set(), bomenWeg = verhuisd ? [] : W.bomenWeg || [];
  for (const k in W) delete W[k];
  const step = R <= 250 ? (TOUCH ? 1.25 : 1) : 2, n = Math.round(2 * R / step);
  Object.assign(W, { cx, cy, R, naam, n, step, panden: [], batches: [], verborgen, bomenWeg, ontwerp, G: {} });
  for (const k of ['grond', 'pand', 'boom', 'boomMaq', 'straat', 'perceel', 'water', 'kies', 'meet', 'ver', 'foto', 'zaak', 'spoor', 'auto', 'opbouw', 'licht', 'meubel', 'lijn']) { W.G[k] = new THREE.Group(); W.G[k].name = k; wereld.add(W.G[k]); }
  W.wgs = rdNaarWgs(cx, cy); $('naam').textContent = naam || 'Gekozen plek'; $('herlaad').hidden = true;
  $('dock').classList.toggle('dicht', innerWidth <= 800);
  history.replaceState(null, '', `#rd=${cx.toFixed(1)},${cy.toFixed(1)}&r=${R}&n=${encodeURIComponent(naam || '')}`);
  for (const k in stat) delete stat[k];
  for (const k of ['Hoogte', 'Luchtfoto', 'Gebouwen', 'Straat en water', 'Bomen', 'Gevels']) stat[k] = ['wacht', 0]; tekenStat(); bronnen();

  // Hoogte eerst: alles staat daarop
  meld('Hoogte', 'laden');
  let ruw, dsm;
  try {
    [ruw, dsm] = await Promise.all([hoogteraster('dtm_05m', ...bb, n), hoogteraster('dsm_05m', ...bb, n)]); if (!nog()) return;
    if (!ruw.some(v => v === v)) { if (dsm.some(v => v === v)) ruw = dsm.slice(); else ruw.fill(0); }
    meld('Hoogte', 'klaar');
  } catch (e) { if (!nog()) return; ruw = new Float32Array(n * n); dsm = new Float32Array(n * n).fill(NaN); meld('Hoogte', 'mislukt', 1); }
  W.ruw = ruw; W.dsm = dsm; W.dtm = vulGaten(ruw, n);
  const opRaster = (a, x, y) => { const i = clamp((x + R) / step - .5, 0, n - 1.001), j = clamp((R - y) / step - .5, 0, n - 1.001), i0 = i | 0, j0 = j | 0, fx = i - i0, fy = j - j0, p = j0 * n + i0; return (a[p] * (1 - fx) + a[p + 1] * fx) * (1 - fy) + (a[p + n] * (1 - fx) + a[p + n + 1] * fx) * fy; };
  W.hoogteRD = (x, y) => opRaster(W.dtm, x, y); W.dsmOp = (x, y) => { const v = dsm[clamp((R - y) / step | 0, 0, n - 1) * n + clamp((x + R) / step | 0, 0, n - 1)]; return v === v ? v : null; };
  W.nul = W.hoogteRD(0, 0);
  W.hoogte = (x, z) => W.hoogteRD(x, -z) - W.nul;
  bouwGrond(); cameraStart(verhuisd); zetZon(); plaatsOntwerp(); teken();

  const foto = (async () => {
    let i = 0; meld('Luchtfoto', 'laden');
    try { const c = await luchtfoto(...bb, MAXTEX, t => { i++; if (nog()) meld('Luchtfoto', `${i} van ${t}`); }); if (!nog()) return; W.fotoTex = tex(c); vlekkenAan(); stijl(); meld('Luchtfoto', 'klaar'); }
    catch (e) { if (nog()) meld('Luchtfoto', 'mislukt', 1); }
  })();
  const vboKlaar = adressen(bb).then(m => { if (nog()) W.vbo = m; }).catch(e => { console.warn('adressen', e); klok.push('geen adressen ' + e.message); });
  const topKlaar = top10(bb).then(t => { if (nog()) W.top = t; }).catch(e => { console.warn('TOP10NL niet beschikbaar', e); klok.push('geen TOP10NL ' + e.message); });
  const osmKlaar = osm(bb).then(o => { if (nog()) { W.osm = o; bronnen(); } }).catch(e => console.warn('OpenStreetMap niet beschikbaar', e));
  const pand = (async () => {
    meld('Gebouwen', 'laden'); const bagKlaar = gebruik(bb).then(m => { if (nog()) W.gebruik = m; }).catch(e => console.warn('BAG niet beschikbaar', e)); let wacht = [], open = false;
    const doe = ([l, i, t]) => { if (!nog()) return; bouwPanden(l); meld('Gebouwen', `${i} van ${t}`); teken(); }, op = (...a) => open ? doe(a) : wacht.push(a), info = Promise.race([Promise.all([osmKlaar, bagKlaar]), new Promise(r => setTimeout(r, 3000))]).then(() => { open = true; wacht.forEach(doe); wacht = []; });
    try { await Promise.all([panden(bb, op), info]); if (nog()) meld('Gebouwen', 'klaar'); }
    catch (e) {
      if (!nog()) return; console.warn(e);
      await info; if (W.panden.length) return meld('Gebouwen', 'deels geladen', 1);
      try { await pandenReserve(bb, op); if (nog()) { meld('Gebouwen', 'klaar'); toast('De 3D-daken zijn nu niet beschikbaar. Je ziet vereenvoudigde gebouwen.'); } } catch (e) { if (nog()) meld('Gebouwen', 'mislukt', 1); }
    }
    if (nog()) { W.pandMasker = masker(W.panden.map(p => p.voet.map(lok)), n, R); W.pandAlles = W.pandMasker; if (W.verborgen.size) bijwerken(); schaduwGrond(); teken(); }
  })();
  const straat = (async () => {
    meld('Straat en water', 'laden');
    const nf = Math.min(1200, Math.round(2 * R / .5)), fijn = hoogteraster('dsm_05m', ...bb, nf).then(a => ({ a, n: nf, s: 2 * R / nf })).catch(() => null), groen = haalBeeld('Actueel_orthoHRIR', cx, cy, R, 1024, 'https://service.pdok.nl/hwh/luchtfotocir/wms/v1_0').catch(() => haalBeeld('Actueel_ortho25IR', cx, cy, R, 1024, 'https://service.pdok.nl/hwh/luchtfotocir/wms/v1_0')).catch(e => { console.warn('infrarood', e.message); klok.push('geen infrarood ' + e.message); return null; });
    W.percelen = haalPercelen(bb).catch(() => null);
    const L = {}, lagen = ['scheiding_vlak', 'overigbouwwerk', 'waterdeel', 'overbruggingsdeel', 'wegdeel', 'ondersteunendwegdeel', 'begroeidterreindeel', 'onbegroeidterreindeel', 'vegetatieobject_punt', 'vegetatieobject_vlak', 'paal', 'scheiding_lijn', 'spoor', 'mast', 'straatmeubilair', 'bord', 'bak', 'kast', 'ondersteunendwaterdeel', 'put']; let i = 0, mis = 0;
    await parallel(lagen.map(k => async () => { try { L[k] = await bgt(k, bb); } catch (e) { L[k] = []; if (k !== 'put' && k !== 'ondersteunendwaterdeel') mis++; } if (nog()) meld('Straat en water', `${++i} van ${lagen.length}`); }), 6);
    if (!nog()) return; W.bgt = L; { const geenDek = f => /pijler|landhoofd|sloof/.test(f.properties.type_overbruggingsdeel || '') || Object.values(f.properties).includes('pijler'); W.pijlers = L.overbruggingsdeel.filter(geenDek); L.overbruggingsdeel = L.overbruggingsdeel.filter(f => !geenDek(f)); } L.spoor = L.spoor.filter(f => !(f.properties.relatieve_hoogteligging < 0)); bouwWater(); bouwKaart(); await pand; await osmKlaar; if (!nog()) return; await Promise.race([topKlaar, new Promise(r => setTimeout(r, 5000))]); if (!nog()) return; dubbelWeg(); heel('bijzonder', herkenBijzonder); { const z = heel('materiaal', zetStof); if (z) klok.push(z); } samenvallend(); eigenGevels(); W.df = await fijn; W.groen = await groen; W.kadaster = await W.percelen; if (!nog()) return; await Promise.race([vboKlaar, new Promise(r => setTimeout(r, 4000))]); if (!nog()) return; gevelRollen(); vlakSoorten(); try { bouwZaken(); } catch (e) { console.warn(e); klok.push('FOUT winkels ' + e.message); } heel('bruggen', bouwBruggen); heel('spoor', bouwSpoor); heel('straatlijnen', bouwLijnen); await Promise.race([foto, new Promise(r => setTimeout(r, 7000))]); if (!nog()) return; heel('straat', bouwStraat); await Promise.race([kerkMeting(nog), new Promise(r => setTimeout(r, 6000))]); if (!nog()) return; heel('torens', bouwTorens); heel('bijzondere vormen', bouwBijzonder); if ($('lStraat').checked) heel('meubels', bouwMeubels); try { bouwOpbouw(); } catch (e) { console.warn(e); klok.push('FOUT opbouw ' + e.message); } heel('eigen soorten', zetTypes); schaduwGrond();
    meld('Straat en water', mis ? 'deels geladen' : 'klaar', mis); teken();
  })();
  await Promise.all([foto, pand, straat]); if (!nog()) return;
  meld('Bomen', 'laden'); await new Promise(r => setTimeout(r, 20));
  if (!nog()) return; try { bouwBomen(); meld('Bomen', 'klaar'); } catch (e) { console.error(e); meld('Bomen', 'mislukt', 1); }
  stijl(); teken(); W.klaar = true;
  try { await eigenFotos(nog); } catch (e) { console.warn(e); }
  if (nog()) try { await luchtGevels(nog); } catch (e) { console.warn(e); klok.push('FOUT ' + e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' ').replace(/https?:\S+\//g, '')); if (nog()) meld('Gevels', 'niet hier'); }
}
function bronnen() { $('src').textContent = '© Kadaster, PDOK, AHN, Beeldmateriaal.nl, 3DBAG' + (W.osm ? ', OpenStreetMap' : '') + (W.fotoBron ? `, straatfoto’s ${W.fotoBron} via Panoramax (CC BY-SA)` : '') + (W.creds?.size ? `, foto’s: ${[...W.creds].join('; ')}` : ''); }
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; }

function bouwGrond() {
  const { n, step, R, dtm, nul } = W, P = new Float32Array(n * n * 3), T = new Float32Array(n * n * 2), I = new Uint32Array((n - 1) * (n - 1) * 6);
  const rand = i => i === 0 ? -R : i === n - 1 ? R : -R + (i + .5) * step;
  for (let j = 0, p = 0; j < n; j++) for (let i = 0; i < n; i++, p++) { const x = rand(i), z = rand(j); P[p * 3] = x; P[p * 3 + 1] = dtm[p] - nul; P[p * 3 + 2] = z; T[p * 2] = (x + R) / (2 * R); T[p * 2 + 1] = (R - z) / (2 * R); }
  let q = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; I[q++] = a; I[q++] = c; I[q++] = b; I[q++] = b; I[q++] = c; I[q++] = d; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeVertexNormals();
  W.grond = new THREE.Mesh(g, M.grond); W.grond.receiveShadow = true; W.grond.userData.soort = 'grond'; W.G.grond.add(W.grond);
  bouwRand();
}
function bouwRand() {                     // zijkanten: de plek als uitgesneden blok
  if (W.rand) ruimOp(W.rand);
  const { n, R } = W, a = W.grond.geometry.attributes.position, P = [], I = []; let laag = 1e9; for (let i = 0; i < a.count; i++) laag = Math.min(laag, a.getY(i));
  const d = laag - Math.max(4, R * .03), kant = f => { for (let i = 0; i < n; i++) { const p = f(i), o = P.length / 3; P.push(a.getX(p), a.getY(p), a.getZ(p), a.getX(p), d, a.getZ(p)); if (i) I.push(o - 2, o - 1, o, o, o - 1, o + 1); } };
  kant(i => (n - 1) * n + i); kant(i => n - 1 - i); kant(i => i * n); kant(i => (n - 1 - i) * n + n - 1);
  const g = maakGeo(P, null, {}, I); g.computeVertexNormals(); W.rand = new THREE.Mesh(g, S.stijl !== 'echt' ? M.zijkantMaq : M.zijkant); W.G.grond.add(W.rand); W.bodem = d;
}
/* Zachte schaduw van gebouwen op de grond (hoeveel lucht ziet elk punt?) */
function schaduwGrond() {
  const { n, step, dtm, dsm, pandMasker: pm } = W; if (!pm) return;
  const k = n > 260 ? 2 : 1, m = Math.floor(n / k), H = new Float32Array(m * m), G = new Float32Array(m * m);
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const p = j * k * n + i * k; G[j * m + i] = dtm[p]; H[j * m + i] = pm[p] && dsm[p] === dsm[p] ? Math.max(dsm[p], dtm[p]) : dtm[p]; }
  const c = document.createElement('canvas'); c.width = c.height = m; const g = c.getContext('2d'), im = g.createImageData(m, m), D = []; for (let a = 0; a < 12; a++) D.push([Math.cos(a / 12 * 6.283), Math.sin(a / 12 * 6.283)]);
  const st = [1, 2, 3, 5, 8, 12, 18].map(s => s / (step * k));
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    let s = 0; const h = G[j * m + i];
    for (const [dx, dy] of D) { let t = 0; for (const r of st) { const x = Math.round(i + dx * r), y = Math.round(j + dy * r); if (x < 0 || y < 0 || x >= m || y >= m) break; t = Math.max(t, (H[y * m + x] - h) / (r * step * k)); } s += 1 - t / Math.sqrt(1 + t * t); }
    const v = clamp(s / 12, 0, 1) * 255, p = (j * m + i) * 4; im.data[p] = im.data[p + 1] = im.data[p + 2] = v; im.data[p + 3] = 255;
  }
  g.putImageData(im, 0, 0); W.aoTex?.dispose(); W.aoTex = tex(c, false); W.aoTex.channel = 0; stijl();
}

/* ---- gebouwen ---- */
const inVeelhoek = (q, r) => { let b = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > q[1]) !== (r[j][1] > q[1]) && q[0] < (r[j][0] - r[i][0]) * (q[1] - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) b = !b; return b; };
const MATERIAAL = { brick: '#8f5742', concrete: '#a3a19b', glass: '#7e8f96', metal: '#9ba1a5', wood: '#8a6a4b', plaster: '#dcd7cb', stone: '#a79d8b', render: '#dcd7cb' };
function osmKleur(t) { const k = t?.['building:colour'] || MATERIAAL[t?.['building:material']]; if (!k || !/^(#[0-9a-f]{3}([0-9a-f]{3})?|[a-z]+)$/i.test(k) || (k[0] !== '#' && !(k.toLowerCase() in THREE.Color.NAMES))) return null; kleur.set(k.toLowerCase()); return [kleur.r, kleur.g, kleur.b]; }
const kleur = new THREE.Color();
function gevelKleur(p, r) {
  const j = p.at.oorspronkelijkbouwjaar || 1970, k = r(); let l;
  if (oudSlot(p)) l = ['#7d6b59', '#82705d', '#77695a'];
  else if (p.st === 3 && j < 1945) l = j < 1800 ? ['#8a6652', '#80604f', '#93705a'] : ['#84503e', '#7a4939', '#8b5a47'];
  else if (p.st === 4) l = ['#9aa0a3', '#b9bcbb', '#7f8a90', '#c9c6bd', '#8c8f8a'];
  else if (p.st === 2) l = j < 1960 ? ['#8a5f4a', '#a08268', '#b3a68f'] : ['#a9a59c', '#8f8f8c', '#9b7a66', '#c4bfb3', '#77716a'];
  else if (j < 1945) l = ['#8a4a36', '#7c4433', '#96583f', '#6e4236', '#a0674a', '#d9d4c8'];
  else if (j < 1975) l = ['#9a5e47', '#a77558', '#b08b68', '#8d5a48', '#a5806a'];
  else if (j < 1995) l = ['#b39a7a', '#a88468', '#9b6a52', '#bcab90', '#8b6353'];
  else l = ['#8d5a47', '#6d5248', '#a98a6f', '#5e4d47', '#dedad0', '#9a6c56'];
  kleur.set(l[k * l.length | 0]); const h = (r() - .5) * .08; return [kleur.r * (1 + h), kleur.g * (1 + h), kleur.b * (1 + h)];
}
function bouwPanden(lijst) {
  const mp = [], mn = [], mc = [], mw = [], ms = [], dp = [], dn = [], dt = [], mf = [], df = [], batch = { b: [] }, { cx, cy, nul, R } = W, bi = W.batches.length;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), Nn = new THREE.Vector3(), E1 = new THREE.Vector3(), E2 = new THREE.Vector3();
  for (const p of lijst) {
    p.opp = p.voet.reduce((s, r) => s + Math.abs(opp2(r)), 0); const top = Math.max(...p.polys.flatMap(q => q.r[0].map(v => v[2]))), H = top - p.grond, jaar = p.at.oorspronkelijkbouwjaar || 1970; p.H = H;
    const rand = p.voet[0]?.map(v => [v[0] - cx, v[1] - cy]); p.osm = W.osm?.pand.get(p.id); p.zaken = rand ? (W.osm?.zaak || []).filter(z => Math.abs(z.p[0] - rand[0][0]) < 120 && Math.abs(z.p[1] - rand[0][1]) < 120 && inVeelhoek(z.p, rand)) : [];
    p.soort = herken(p, H, jaar); p.st = stijlVan(p, p.soort); if (p.st === 1 && (H > 12.5 && p.opp > 160 || p.opp > 420)) p.st = p.soort === 'winkel' && H < 9 && jaar > 1960 ? 4 : 2; if (p.st === 8 && jaar < 1946) p.st = p.opp < 420 ? 1 : 2; if (p.soort === 'sport' && p.opp < 200) p.st = 1; if (p.soort === 'bijgebouw' && (p.opp > 90 || H > 6)) p.st = 9;
    const winkel = (p.soort === 'winkel' || p.soort === 'horeca') && p.st < 3 ? 10 : 0; p.gev = [];
    const vakje = `${jaar}|${Math.round(p.opp / 18)}|${Math.round(((p.voet[0]?.[0][0] || 0)) / 70)}|${Math.round(((p.voet[0]?.[0][1] || 0)) / 70)}`, r = rnd(p.st === 1 && p.opp < 130 ? [...vakje].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7) : Number(p.id.slice(-8)) || 1), seed = r(), kl = gevelKleur(p, r), era = jaar < 1920 ? 0 : jaar < 1945 ? 1 : jaar < 1976 ? 2 : jaar < 1996 ? 3 : 4, schuin = p.at.b3_dak_type === 'slanted', goot = schuin ? (seed < .5 ? [.62, .62, .60] : [.30, .31, .32]) : (seed < .6 ? [.20, .21, .22] : [.55, .55, .54]), oc = osmKleur(p.osm); if (oc) kl.splice(0, 3, ...oc); p.muur = [mp.length / 3, 0]; p.dak = [dp.length / 3, 0]; p.bi = bi;
    const m = p.voet[0] ? p.voet[0].reduce((a, q) => [a[0] + q[0] / p.voet[0].length, a[1] + q[1] / p.voet[0].length], [0, 0]) : p.polys[0].r[0][0]; p.mid = [m[0] - cx, m[1] - cy]; if (Math.max(Math.abs(p.mid[0]), Math.abs(p.mid[1])) > R) { p.polys = null; continue; }
    // muurvlakken die in elkaars verlengde liggen delen een raamverdeling
    const vlakken = new Map(), nv = new THREE.Vector3();
    for (const poly of p.polys) { const o = poly.r[0]; nv.set(0, 0, 0); o.forEach((a, i) => { const b = o[(i + 1) % o.length]; nv.x += (a[2] - b[2]) * (-a[1] - b[1] + 2 * cy); nv.y += (cy - a[1] - cy + b[1]) * (a[0] + b[0] - 2 * cx); nv.z += (a[0] - b[0]) * (a[2] + b[2] - 2 * nul); }); if (nv.lengthSq() < 1e-8) continue; nv.normalize(); if (poly.t ? poly.t !== 'muur' : Math.abs(nv.y) >= .2) continue; const h = Math.hypot(nv.x, nv.z) || 1, ex = nv.z / h, ez = -nv.x / h, k = Math.round(Math.atan2(nv.z, nv.x) * 8) + '|' + Math.round(((o[0][0] - cx) * nv.x + (cy - o[0][1]) * nv.z) / h / .8); let g = vlakken.get(k); if (!g) vlakken.set(k, g = { ex, ez, a: 1e9, b: -1e9, pt: [] }); poly.vl = g; for (const q of o) { const u = (q[0] - cx) * g.ex + (cy - q[1]) * g.ez; g.a = Math.min(g.a, u); g.b = Math.max(g.b, u); g.pt.push([u, q[2] - p.grond]); } }
    for (const g of vlakken.values()) { let la = -1e9, lb = -1e9; g.top = -1e9; for (const [u, y] of g.pt) { if (u < g.a + .15) la = Math.max(la, y); if (u > g.b - .15) lb = Math.max(lb, y); g.top = Math.max(g.top, y); } g.eave = Math.min(la, lb); }
    for (const poly of p.polys) { const g = poly.vl; if (!g) continue; const o = poly.r[0], us = o.map(q => (q[0] - cx) * g.ex + (cy - q[1]) * g.ez), a = Math.min(...us), b = Math.max(...us); if (b - a < Math.max(1.6, (g.b - g.a) * .45)) continue; let la = -1e9, lb = -1e9; o.forEach((q, i) => { const y = q[2] - p.grond; if (us[i] < a + .15) la = Math.max(la, y); if (us[i] > b - .15) lb = Math.max(lb, y); }); g.eave = Math.max(g.eave, Math.min(la, lb)); }   // breed hoog deel telt, niet de lage aanbouw ernaast
    /* Vlakke bovenrand met sprongen: de hoogste rand die over minstens een kwart van de gevel of 5 m loopt, ook als een uiteinde lager is */
    for (const g of vlakken.values()) { if (g.b - g.a < 4 || g.top - g.eave < 1.2) continue; const N = 48, T = Array(N).fill(-1e9); for (const poly of p.polys) if (poly.vl === g) { const l = poly.r[0].map(q => [(q[0] - cx) * g.ex + (cy - q[1]) * g.ez, q[2] - p.grond]); for (let i = 0; i < N; i++) { const u = g.a + (g.b - g.a) * (i + .5) / N; l.forEach((v, j) => { const w = l[(j + 1) % l.length]; if ((v[0] <= u) !== (w[0] <= u)) T[i] = Math.max(T[i], v[1] + (w[1] - v[1]) * (u - v[0]) / (w[0] - v[0])); }); } }
      let vlak = 0; for (let i = 1; i < N; i++) if (Math.abs(T[i] - T[i - 1]) < .04) vlak++; if (vlak < N * .72) continue; const t = T.filter(v => v > 0).sort((a, b) => b - a), k = t.find((v, i) => { let n = i; while (n < t.length && t[n] > v - .3) n++; return n - i >= N * Math.min(.25, 5 / (g.b - g.a)); }); if (k) g.eave = Math.max(g.eave, k); }
    for (const poly of p.polys) {
      const ringen = poly.r.map(ring => ring.map(v => new THREE.Vector3(v[0] - cx, v[2] - nul, cy - v[1]))), o = ringen[0]; if (o.length < 3) continue;
      Nn.set(0, 0, 0); o.forEach((a, i) => { const b = o[(i + 1) % o.length]; Nn.x += (a.y - b.y) * (a.z + b.z); Nn.y += (a.z - b.z) * (a.x + b.x); Nn.z += (a.x - b.x) * (a.y + b.y); });
      if (Nn.lengthSq() < 1e-8) continue; Nn.normalize();
      const muur = poly.t ? poly.t === 'muur' : Math.abs(Nn.y) < .2;
      if (Math.abs(Nn.y) > .9) E1.set(1, 0, 0); else E1.set(0, 1, 0).cross(Nn).normalize(); E2.crossVectors(Nn, E1);
      const v2 = ringen.map(q => q.map(v => new THREE.Vector2(v.dot(E1), v.dot(E2)))); let tri; try { tri = THREE.ShapeUtils.triangulateShape(v2[0], v2.slice(1)); } catch { continue; }
      const al = ringen.flat(), g = p.grond - nul;
      let w0, len, eave, base, dichtheid;
      if (muur) {
        const us = v2[0].map(q => q.x), a = Math.min(...us), b = Math.max(...us); w0 = a; len = b - a;
        let la = -1e9, lb = -1e9, mt = -1e9; base = 1e9; o.forEach((v, i) => { const y = v.y - g; if (us[i] < a + .12) la = Math.max(la, y); if (us[i] > b - .12) lb = Math.max(lb, y); base = Math.min(base, y); mt = Math.max(mt, y); });
        const vl = poly.vl; eave = Math.min(la, lb); if (vl) { w0 = vl.a; len = vl.b - vl.a; eave = vl.eave; } const gevelpunt = (vl ? vl.top : mt) - eave > 1.2; dichtheid = p.soort === 'kasteel' ? (p.st === 1.25 ? .55 : 1) : p.st === 1 ? (gevelpunt ? .5 : .96) : p.st === 2 ? .97 : p.st === 4 ? .55 : p.st === 3 ? .7 : 1; if (base > 1.2) dichtheid *= p.st === 1 || p.st === 4 || p.st === 3 || p.soort === 'kasteel' ? .75 : 1; else dichtheid += winkel;
        if (Math.abs(Nn.y) < .1) p.gev.push({ s: mp.length / 3, c: tri.length * 3, n: [Nn.x, Nn.z] });
      }
      for (const [i, j, k] of tri) {
        const a = al[i], b = al[j], c = al[k], om = A.subVectors(b, a).cross(B.subVectors(c, a)).dot(Nn) < 0;
        for (const q of om ? [a, c, b] : [a, b, c]) {
          if (muur) { const y = q.y - g, zak = y < .15 ? 1.2 : 0; mp.push(q.x, q.y - zak, q.z); mn.push(Nn.x, Nn.y, Nn.z); mc.push(...kl); mw.push(poly.vl ? q.x * poly.vl.ex + q.z * poly.vl.ez - w0 : q.dot(E1) - w0, y - zak, len, eave); ms.push(base, p.st + era * 10, seed, dichtheid); }
          else { dp.push(q.x, q.y, q.z); dn.push(Nn.x, Math.abs(Nn.y), Nn.z); dt.push((q.x + R) / (2 * R), (R - q.z) / (2 * R)); }
        }
      }
    }
    if ((p.st < 3 || p.st > 6) && H > 2.2) for (const poly of p.polys) if (poly.vl) {   // dakgoot of dakrand langs de bovenkant van elke muur
      const o = poly.r[0], n = [-poly.vl.ez, poly.vl.ex], uit = schuin ? .15 : .06, hg = schuin ? .13 : .24, langs = (a, b) => (b[0] - a[0]) * poly.vl.ex - (b[1] - a[1]) * poly.vl.ez; let laagst = 1e9, zin = 0; o.forEach((a, i) => { const b = o[(i + 1) % o.length], d = langs(a, b); if (Math.abs(d) > .3 && a[2] + b[2] < laagst) { laagst = a[2] + b[2]; zin = Math.sign(d); } });
      for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; if (langs(a, b) * zin >= 0 || Math.abs(a[2] - b[2]) > .12 || a[2] - p.grond < 1.9 || Math.hypot(a[0] - b[0], a[1] - b[1]) < .7) continue;
        const y = Math.min(a[2], b[2]) - nul + (schuin ? .03 : .05), A = [a[0] - cx, cy - a[1]], B = [b[0] - cx, cy - b[1]], pt = (q, d, z) => [q[0] + n[0] * d, z, q[1] + n[1] * d], quad = (p1, p2, p3, p4, nn) => { for (const q of [p1, p2, p3, p1, p3, p4]) { mp.push(...q); mn.push(...nn); mc.push(...goot); mw.push(0, 0, 0, 0); ms.push(0, 6, seed, 0); } };
        (p.goot ||= []).push([mp.length / 3, 18, (A[0] + B[0]) / 2 + n[0] * .5, -(A[1] + B[1]) / 2 - n[1] * .5, y + nul]); quad(pt(A, uit, y - hg), pt(B, uit, y - hg), pt(B, uit, y), pt(A, uit, y), [n[0], 0, n[1]]); quad(pt(A, 0, y), pt(A, uit, y), pt(B, uit, y), pt(B, 0, y), [0, 1, 0]); quad(pt(A, 0, y - hg), pt(A, uit, y - hg), pt(B, uit, y - hg), pt(B, 0, y - hg), [0, -1, 0]); } }
    { const dr = []; for (const q of p.polys) if (q.t === 'dak') { const o = q.r[0]; for (let i = 0; i < o.length && dr.length < 160; i++) { const a = o[i], b = o[(i + 1) % o.length]; dr.push([a[0] - cx, a[1] - cy, a[2] - p.grond, b[0] - cx, b[1] - cy, b[2] - p.grond]); } } p.dr = dr; }
    p.muur[1] = mp.length / 3 - p.muur[0]; p.dak[1] = dp.length / 3 - p.dak[0]; kleur.set(SOORT[p.soort][2]); for (let i = 0; i < p.muur[1]; i++) mf.push(kleur.r, kleur.g, kleur.b); for (let i = 0; i < p.dak[1]; i++) df.push(kleur.r, kleur.g, kleur.b); p.polys = null; batch.b.push(p); W.panden.push(p);
  }
  batch.muur = new THREE.Mesh(maakGeo(mp, mn, { color: [mc, 3], aW: [mw, 4], aS: [ms, 4], aF: [mf, 3], aG: [new Float32Array(mp.length / 3 * 4), 4] }), M.muur); batch.dak = new THREE.Mesh(maakGeo(dp, dn, { uv: [dt, 2], aF: [df, 3], aT: [new Float32Array(dp.length / 3 * 4), 4] }), M.dak);
  for (const k of ['muur', 'dak']) { const o = batch[k]; o.castShadow = o.receiveShadow = true; o.userData = { soort: k, bi }; W.G.pand.add(o); }
  W.batches.push(batch); stijl();
  for (const p of lijst) if (W.verborgen.has(p.id)) verberg(p, true, false);
}
function verberg(p, weg, meldt = true) {
  if (!!p.weg === weg) return; p.weg = weg; p.kopie ||= {};
  for (const k of ['muur', 'dak']) { const at = W.batches[p.bi][k].geometry.attributes.position, [s, c] = p[k]; if (weg) { p.kopie[k] = at.array.slice(s * 3, (s + c) * 3); at.array.fill(0, s * 3, (s + c) * 3); for (let i = s * 3 + 1; i < (s + c) * 3; i += 3) at.array[i] = -50; } else at.array.set(p.kopie[k], s * 3); at.needsUpdate = true; }
  for (const f of [...(p.fg || []), ...(p.extra || [])]) { const at = f.m.geometry.attributes.position; if (weg) { f.k = at.array.slice(f.s * 3, (f.s + f.c) * 3); at.array.fill(-50, f.s * 3, (f.s + f.c) * 3); } else if (f.k) at.array.set(f.k, f.s * 3); at.needsUpdate = true; }
  W.verborgen[weg ? 'add' : 'delete'](p.id); vlekWeg(p, weg || !!p.typeM); if (!weg && !p.type && W.typesKlaar) { const t = eigenTypes()[p.id]; if (t) zetType(p, t); } bijwerken(); if (meldt) kies(null); toonVerborgen(); teken();
}
/* Wat verborgen is ook uit de luchtfoto halen. Vlekken kunnen elkaar overlappen: terugzetten gaat daarom via een stapel */
function vlek(o, weg, verf) {
  const l = W.vlekken ||= [], i = l.findIndex(v => v.o === o); if (weg) { if (i < 0) { l.push({ o, verf }); vlekZet(l.at(-1)); } return; } if (i < 0) return;
  const na = l.splice(i); for (const v of [...na].reverse()) vlekAf(v); for (const v of na.slice(1)) { l.push(v); vlekZet(v); }
}
const vlekDoek = () => (W.grondTex || W.fotoTex)?.image;
function vlekZet(v) { const c = vlekDoek(); v.c = c; v.beeld = c ? v.verf(c.getContext('2d'), c.width / (2 * W.R), c) : null; }
function vlekAf(v) { const c = vlekDoek(); if (c && v.beeld && v.c === c) c.getContext('2d').putImageData(...v.beeld); v.beeld = null; }
const vlekkenAf = () => { for (const v of [...W.vlekken || []].reverse()) vlekAf(v); }, vlekkenAan = () => { for (const v of W.vlekken || []) vlekZet(v); };
const vlekWeg = (p, weg) => vlek(p, weg, (g, k, c) => {          // dak van een pand
  const pts = p.voet.map(r => lok(r).map(v => [(v[0] + W.R) * k, (W.R - v[1]) * k])), al = pts.flat(); if (!al.length) return null;
  const x0 = Math.max(0, Math.floor(Math.min(...al.map(v => v[0])) - 9 - .5 * p.H * k)), y0 = Math.max(0, Math.floor(Math.min(...al.map(v => v[1])) - 9 - .5 * p.H * k)), w = Math.min(c.width, Math.ceil(Math.max(...al.map(v => v[0])) + 9 + .5 * p.H * k)) - x0, h = Math.min(c.height, Math.ceil(Math.max(...al.map(v => v[1])) + 9 + .5 * p.H * k)) - y0; if (w < 1 || h < 1) return null;
  const oud = g.getImageData(x0, y0, w, h); g.beginPath(); for (const r of pts) { r.forEach((v, i) => g[i ? 'lineTo' : 'moveTo'](...v)); g.closePath(); } g.fillStyle = g.strokeStyle = '#948b79'; g.lineWidth = Math.max(2, .9 * k); g.lineJoin = 'round'; g.fill(); g.stroke(); if (p.kf) for (let t = .25; t <= 1; t += .25) { g.save(); g.translate(p.kf[0] * p.H * t * k, -p.kf[1] * p.H * t * k); g.fill(); g.stroke(); g.restore(); } return [oud, x0, y0];
});
const kroonWeg = (b, weg) => vlek(b, weg, (g, k, c) => {         // boomkroon: vul met de kleur die elk BGT-vlak er vlak naast heeft
  const { R } = W, r = b.r * 1.2 + .5, m = r * 2 + 2, x0 = Math.max(0, Math.floor((b.x - m + R) * k)), y0 = Math.max(0, Math.floor((R - b.y - m) * k)), w = Math.min(c.width, Math.ceil((b.x + m + R) * k)) - x0, h = Math.min(c.height, Math.ceil((R - b.y + m) * k)) - y0; if (w < 2 || h < 2) return null;
  const oud = g.getImageData(x0, y0, w, h), d = oud.data, buur = (W.bomen || []).filter(t => t !== b && Math.hypot(t.x - b.x, t.y - b.y) < m * 1.5 + t.r), pt = [], st = m / 16;
  for (let y = b.y - m; y <= b.y + m; y += st) for (let x = b.x - m; x <= b.x + m; x += st) { const a = Math.hypot(x - b.x, y - b.y); if (a < r || a > m || inMasker(W.pandAlles, x, y) || buur.some(t => Math.hypot(t.x - x, t.y - y) < t.r * 1.1 + .3)) continue; const i = Math.floor((x + R) * k) - x0, j = Math.floor((R - y) * k) - y0; if (i < 0 || j < 0 || i >= w || j >= h) continue; const o = (j * w + i) * 4; pt.push([x, y, d[o], d[o + 1], d[o + 2]]); }
  const kl = l => { if (l.length < 6) return null; l = [...l].sort((p, q) => p[2] + p[3] + p[4] - q[2] - q[3] - q[4]); const n = l.slice(l.length * .45 | 0, Math.max(l.length * .75 | 0, (l.length * .45 | 0) + 1)); return `rgb(${[2, 3, 4].map(i => Math.round(n.reduce((a, q) => a + q[i], 0) / n.length))})`; };       // iets boven het midden: geen schaduw
  const v = document.createElement('canvas'); v.width = w; v.height = h; const q = v.getContext('2d'); q.fillStyle = kl(pt) || '#948b79'; q.fillRect(0, 0, w, h);
  W.bgtVak ||= BGTVLAK.flatMap(laag => opVolgorde((W.bgt?.[laag] || []).filter(f => niveau(f) >= 0)).flatMap(f => polygonen(f).map(pg => { const rs = pg.map(e => rondje(dicht(lok(e)))), X = rs[0].map(p => p[0]), Y = rs[0].map(p => p[1]); return { laag, f, rs, x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y) }; })));
  for (const f of W.bgtVak) { if (f.x1 < b.x - r || f.x0 > b.x + r || f.y1 < b.y - r || f.y0 > b.y + r) continue; q.fillStyle = kl(pt.filter(e => inVeelhoek(e, f.rs[0]) && !f.rs.slice(1).some(z => inVeelhoek(e, z)))) || bgtKleur(f.laag, f.f.properties); q.beginPath(); for (const e of f.rs) { e.forEach((p, i) => q[i ? 'lineTo' : 'moveTo']((p[0] + R) * k - x0, (R - p[1]) * k - y0)); q.closePath(); } q.fill('evenodd'); }
  q.globalCompositeOperation = 'destination-in'; const mx = (b.x + R) * k - x0, my = (R - b.y) * k - y0, z = q.createRadialGradient(mx, my, r * k * .8, mx, my, r * k); z.addColorStop(0, '#000'); z.addColorStop(1, '#0000'); q.fillStyle = z; q.fillRect(0, 0, w, h); g.drawImage(v, x0, y0); return [oud, x0, y0];
});
let bijK; function bijwerken() { clearTimeout(bijK); const g = S.gen; bijK = setTimeout(() => { if (g !== S.gen) return; { const t = W.grondTex || W.fotoTex; if (t) t.needsUpdate = true; } if (W.pandMasker) { W.pandMasker = masker(W.panden.filter(p => !p.weg && !p.open).map(p => p.voet.map(lok)), W.n, W.R); schaduwGrond(); if (W.dakTex) dakMasker(); } teken(); }, 30); }
function boomWeg(b, weg) { if (!!b.weg === weg) return; b.weg = weg; W.bomenWeg = (W.bomenWeg || []).filter(q => Math.hypot(q[0] - b.x, q[1] - b.y) > .01); if (weg) W.bomenWeg.push([b.x, b.y]); kroonWeg(b, weg); bijwerken(); const D = new THREE.Object3D(); for (const [m, i] of b.ref) { if (weg) { b.mat ||= []; const M4 = new THREE.Matrix4(); m.getMatrixAt(i, M4); b.mat.push(M4); D.scale.setScalar(0); D.updateMatrix(); m.setMatrixAt(i, D.matrix); } else m.setMatrixAt(i, b.mat.shift()); m.instanceMatrix.needsUpdate = true; } }
function toonVerborgen() { const n = W.verborgen.size, b = (W.bomen || []).filter(t => t.weg).length; $('verb').hidden = !n && !b; $('verbN').textContent = [n && (n === 1 ? '1 gebouw' : `${n} gebouwen`), b && (b === 1 ? '1 boom' : `${b} bomen`)].filter(Boolean).join(' en ') + ' verborgen'; }
function legenda() { const el = $('leg'); el.hidden = S.stijl !== 'fun'; if (el.hidden) return; const m = {}; for (const p of W.panden) m[p.soort] = (m[p.soort] || 0) + 1; el.replaceChildren(...Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => { const d = document.createElement('div'), i = document.createElement('i'); i.style.background = SOORT[k][2]; d.append(i, `${SOORT[k][0]} (${n})`); return d; })); }
function kies(p) {
  while (W.G?.kies.children.length) ruimOp(W.G.kies.children[0]); teken(); if (!p) return;
  if (p.typeM) { for (const q of p.typeM) { const m = new THREE.Mesh(q.geometry, M.kies); m.userData.deelGeo = true; W.G.kies.add(m); } return; }
  for (const k of ['muur', 'dak']) { const at = W.batches[p.bi][k].geometry.attributes.position, [s, c] = p[k], m = new THREE.Mesh(maakGeo(Array.from(at.array.subarray(s * 3, (s + c) * 3))), M.kies); W.G.kies.add(m); }
}

/* Panden die (bijna) helemaal binnen een ander, even hoog of hoger pand liggen, en goten die in de buren steken, geven dubbele vlakken */
function wisVlak(at, s, c) { at.array.fill(-50, s * 3, (s + c) * 3); at.needsUpdate = true; }
function dubbelWeg() {
  const V = 30, bak = new Map(), bij = (x, y) => bak.get(Math.floor(x / V) + '|' + Math.floor(y / V)) || []; for (const p of W.panden) { p.rr = lok(p.voet[0] || []); if (p.rr.length < 3) continue; const xs = p.rr.map(q => q[0]), ys = p.rr.map(q => q[1]); for (let i = Math.floor(Math.min(...xs) / V); i <= Math.floor(Math.max(...xs) / V); i++) for (let j = Math.floor(Math.min(...ys) / V); j <= Math.floor(Math.max(...ys) / V); j++) { const k = i + '|' + j; (bak.get(k) || bak.set(k, []).get(k)).push(p); } }
  for (const p of [...W.panden].sort((a, b) => a.opp - b.opp)) { if (p.weg || p.rr.length < 3) continue; const pts = [p.mid, ...p.rr.map(q => [q[0] + (p.mid[0] - q[0]) * .12, q[1] + (p.mid[1] - q[1]) * .12])]; for (const q of bij(...p.mid)) if (q !== p && !q.weg && q.rr.length > 2 && q.opp >= p.opp && p.H <= q.H + .6 && pts.filter(e => inVeelhoek(e, q.rr)).length >= pts.length * .85) { for (const k of ['muur', 'dak']) wisVlak(W.batches[p.bi][k].geometry.attributes.position, ...p[k]); p.weg = p.dub = true; break; } }
  for (const p of W.panden) { if (p.weg) continue; const at = W.batches[p.bi].muur.geometry.attributes.position; for (const [s, c, x, y, z] of p.goot || []) if (bij(x, y).some(q => q !== p && !q.weg && q.rr.length > 2 && z < q.grond + q.H + .4 && inVeelhoek([x, y], q.rr))) wisVlak(at, s, c); }
  W.panden = W.panden.filter(p => !p.dub);
}

function dakHoogte(q, x, y) { const a = W.batches[q.bi].dak.geometry.attributes.position.array, z = -y; let h = null; for (let i = q.dak[0]; i < q.dak[0] + q.dak[1]; i += 3) { const o = i * 3, ax = a[o], az = a[o + 2], bx = a[o + 3] - ax, bz = a[o + 5] - az, cx = a[o + 6] - ax, cz = a[o + 8] - az, D = bx * cz - cx * bz; if (Math.abs(D) < 1e-6) continue; const px = x - ax, pz = z - az, u = (px * cz - cx * pz) / D, v = (bx * pz - px * bz) / D; if (u < -.001 || v < -.001 || u + v > 1.001) continue; const y0 = a[o + 1] + u * (a[o + 4] - a[o + 1]) + v * (a[o + 7] - a[o + 1]); if (h === null || y0 > h) h = y0; } return h; }
/* Muren en daken van verschillende panden die in hetzelfde vlak liggen, flikkeren door elkaar. De grootste blijft staan, de andere schuift er net achter. */
function samenvallend() {
  const M = [], bak = new Map(); let tel = 0; for (const p of W.panden) { if (p.weg) continue; const at = W.batches[p.bi].muur.geometry.attributes.position.array; for (const d of p.gev) { const h = Math.hypot(...d.n), nx = d.n[0] / h, nz = d.n[1] / h, m = { p, d, nx, nz, u0: 1e9, u1: -1e9, y0: 1e9, y1: -1e9, v: 0 }; for (let i = d.s; i < d.s + d.c; i++) { const x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2], u = x * nz - z * nx; m.u0 = Math.min(m.u0, u); m.u1 = Math.max(m.u1, u); m.y0 = Math.min(m.y0, y); m.y1 = Math.max(m.y1, y); m.v += (x * nx + z * nz) / d.c; } if (m.u1 - m.u0 < .03 || m.y1 - m.y0 < .03) continue; m.opp = (m.u1 - m.u0) * (m.y1 - m.y0); M.push(m); } }
  M.sort((a, b) => b.opp - a.opp);
  M.forEach((b, nr) => {
    const vak = new Set(), k = Math.ceil((b.u1 - b.u0) / 3); for (let i = 0; i <= k; i++) { const u = b.u0 + (b.u1 - b.u0) * i / k, x = b.nz * u + b.nx * b.v, z = -b.nx * u + b.nz * b.v; for (const [q, w] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]) vak.add(Math.floor((x + q) / 6) + '|' + Math.floor((z + w) / 6)); }
    let duw = 0; const wint = []; for (let ronde = 0; ronde < 2; ronde++) { const gezien = new Set(), v = b.v - duw; let erbij = 0; for (const c of vak) for (const a of bak.get(c) || []) { if (gezien.has(a) || a.nx * b.nx + a.nz * b.nz < .996) continue; gezien.add(a); if (Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) < .03) continue;
        const pt = u => { const x = b.nz * u + b.nx * v, z = -b.nx * u + b.nz * v; return [x * a.nz - z * a.nx, x * a.nx + z * a.nz - a.v]; }, [ua, da] = pt(b.u0), [ub, db] = pt(b.u1), lo = Math.max(a.u0, Math.min(ua, ub)), hi = Math.min(a.u1, Math.max(ua, ub)); if (hi - lo < .015) continue; const op = u => da + (db - da) * (u - ua) / (ub - ua || 1), d0 = op(lo), d1 = op(hi), mx = Math.max(d0, d1), mn = Math.min(d0, d1); if (mn > .035 || mx < -.035 || mx > .45) continue; erbij = Math.max(erbij, mx + .05); wint.push(a); }
      if (!erbij) break; duw += erbij; }
    if (duw) { tel++; const at = W.batches[b.p.bi].muur.geometry.attributes.position; for (let i = b.d.s; i < b.d.s + b.d.c; i++) { at.array[i * 3] -= b.nx * duw; at.array[i * 3 + 2] -= b.nz * duw; } at.needsUpdate = true; b.v -= duw; if (wint.length) for (const g of b.p.goot || []) { const [s0, c0, x, y, z] = g, X = x, Z = -y; for (const a of wint) { const u = X * a.nz - Z * a.nx, dv = X * a.nx + Z * a.nz - a.v; if (dv > 0 && dv < 1 && u > a.u0 - .1 && u < a.u1 + .1 && z - W.nul < a.y1 - .2) { wisVlak(at, s0, c0); break; } } } }
    for (const c of vak) (bak.get(c) || bak.set(c, []).get(c)).push(b);
  });
  // daken: driehoeken die op dezelfde hoogte in het dak van een groter buurpand liggen, zakken iets
  const V = 30, dak = new Map(), geo = p => W.batches[p.bi].dak.geometry.attributes.position; for (const p of W.panden) { if (p.weg || !(p.rr?.length > 2)) continue; const xs = p.rr.map(q => q[0]), ys = p.rr.map(q => q[1]); p.kader = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; for (let i = Math.floor(p.kader[0] / V); i <= Math.floor(p.kader[2] / V); i++) for (let j = Math.floor(p.kader[1] / V); j <= Math.floor(p.kader[3] / V); j++) { const k = i + '|' + j; (dak.get(k) || dak.set(k, []).get(k)).push(p); } }
  for (const p of W.panden) { if (p.weg || !p.kader) continue; const buren = [...new Set((dak.get(Math.floor(p.mid[0] / V) + '|' + Math.floor(p.mid[1] / V)) || []))].filter(q => q !== p && !q.weg && (q.opp > p.opp || q.opp === p.opp && q.id > p.id) && q.kader[0] < p.kader[2] - .05 && q.kader[2] > p.kader[0] + .05 && q.kader[1] < p.kader[3] - .05 && q.kader[3] > p.kader[1] + .05); if (!buren.length) continue; const at = geo(p), a = at.array; let om = false;
    for (let i = p.dak[0]; i < p.dak[0] + p.dak[1]; i += 3) { const o = i * 3, P = [0, 3, 6].map(k => [a[o + k], a[o + k + 1], -a[o + k + 2]]), m = [0, 1, 2].map(k => (P[0][k] + P[1][k] + P[2][k]) / 3), pts = [m, ...P.map(q => q.map((v, k) => v * .8 + m[k] * .2))]; if (buren.some(q => pts.some(e => { if (!inVeelhoek([e[0], e[2]], q.rr)) return false; const h = dakHoogte(q, e[0], e[2]); return h !== null && Math.abs(h - e[1]) < .09; }))) { for (const k of [1, 4, 7]) a[o + k] -= .2; om = true; tel++; } } if (om) at.needsUpdate = true; }
  klok.push(`${tel} samenvallende vlakken uit elkaar`);
}

/* Welke gevel ligt aan de straat, welke is een blinde scheidingsmuur? */
function gevelRollen() {
  const R = W.R, m = Math.min(2048, R * 6), k = m / (2 * R), pd = masker(W.panden.map(p => p.voet.map(lok)), m, R), weg = W.bgt ? masker(W.bgt.wegdeel.filter(f => !/fiets|berm|spoor/.test(f.properties.functie || '')).flatMap(polygonen).map(pg => pg.map(lok)), m, R) : null, op = (M, x, y) => { const i = (x + R) * k | 0, j = (R - y) * k | 0; return i >= 0 && j >= 0 && i < m && j < m && M[j * m + i]; }, soort = re => W.bgt ? masker(W.bgt.wegdeel.filter(f => re.test(f.properties.functie || '')).flatMap(polygonen).map(pg => pg.map(lok)), m, R) : null, druk = soort(/voetgangersgebied|regionale|woonerf|OV-baan/), rij = soort(/rijbaan lokale|parkeer/);
  /* Voorkant = de kant van de straat uit het adres (regel uit de Rijssen-generator) */
  const naarStraat = (m, n, namen) => { let b = 99; for (const s of namen) for (const l of W.osm?.straat.get(s) || []) for (let i = 0; i < l.length - 1; i++) { const [a, c] = [l[i], l[i + 1]], ex = c[0] - a[0], ey = c[1] - a[1], D = n[0] * ey - n[1] * ex; if (Math.abs(D) < 1e-6) continue; const t = ((a[0] - m[0]) * ey - (a[1] - m[1]) * ex) / D, u = ((a[0] - m[0]) * n[1] - (a[1] - m[1]) * n[0]) / D; if (t > 0 && t < b && u > -.05 && u < 1.05) b = t; } return b; };
  for (const p of W.panden) { if (p.weg) continue; const namen = [...new Set((W.vbo?.get(p.id) || []).map(v => (v.straat || '').toLowerCase()).filter(Boolean))]; const a = W.batches[p.bi].muur.geometry.attributes.aS; let beste = null; const gs = gevels(p); for (const g of gs) { const pt = (t, d) => [g.a[0] + (g.b[0] - g.a[0]) * t + g.n[0] * d, g.a[1] + (g.b[1] - g.a[1]) * t + g.n[1] * d]; g.blind = [.2, .5, .8].every(t => op(pd, ...pt(t, .9))); g.dek = 0; if (g.blind && g.H > 4) { const l = [.2, .5, .8].flatMap(t => [1.5, 2.6, 4, 5.5].map(d => W.dsmOp(...pt(t, d)))).filter(v => v !== null).sort((a, b) => a - b), m = l.length > 3 ? l[l.length >> 2] - W.nul - g.z0 : 99; if (g.H - m > 2.6) { g.blind = false; g.dek = Math.max(.5, m); } }   // hoger dan het buurdak: daarboven wel ramen
    g.straat = 99; if (!g.blind && weg) for (let d = 1; d < 16; d += .7) { const q = pt(.5, d); if (op(weg, ...q)) { g.straat = d; break; } if (d > 1 && op(pd, ...q)) break; } g.druk = 0; if (!g.blind && druk) for (let d = 1; d < 24; d += .8) { const q = pt(.5, d); if (d > 1.7 && op(pd, ...q)) break; if (op(druk, ...q)) { g.druk = 2; break; } if (op(rij, ...q)) { g.druk = 1; break; } } const ad = W.vbo?.get(p.id), na = ad?.length ? ad.reduce((a, v) => a + Math.abs((v.p[0] - W.cx - g.a[0]) * g.n[0] + (v.p[1] - W.cy - g.a[1]) * g.n[1]), 0) / ad.length : 0; { const d = namen.length && !g.blind ? naarStraat(pt(.5, 0), g.n, namen) : 99; g.naam = d < 45; if (g.naam && g.straat > 90 && d < 40) { let vrij = true; for (let e = 1.5; e < d - 2 && vrij; e += 1) if (op(pd, ...pt(.5, e))) vrij = false; if (vrij) g.straat = Math.min(30, d); else g.naam = false; } } g.score = g.straat * (g.naam ? .45 : 1) - g.len * .15 - g.druk * 4 + Math.min(8, na) * .5 - (g.naam ? 5 : 0); if (g.len > 2.4 && g.straat < 99 && g.onder - g.z0 < 1.5 && (!beste || g.score < beste.score)) beste = g; }
    p.voor = beste; for (const g of gs) for (const d of g.d) for (let i = d.s; i < d.s + d.c; i++) { if (g.dek) a.array[i * 4] = Math.max(a.array[i * 4], g.dek); let v = a.array[i * 4 + 3] % 20; if (g.blind) v = 0; else if (g === beste) v += 20; else if (v > 5) v -= 10; a.array[i * 4 + 3] = v; } a.needsUpdate = true; }
}

/* ---- winkels: echte puien met etalage, deur, lichtbak of klassieke lijst ----
   Hoeveel winkels en waar: adressen met winkelfunctie (BAG) en zaken uit OpenStreetMap. Vormgeving en etalage zijn ingetekend. */
const ZAAK = [
  [/cloth|shoes|fashion|boutique|jewel|bag|tailor|fabric|leather|watch|second_hand/, 0], [/bakery|butcher|cheese|deli|confection|pastry|chocolate|seafood|wine|alcohol|tea|coffee|ice_cream|fast_food/, 1], [/supermarket|convenience|greengrocer|farm|variety|department|discount/, 2], [/florist|garden/, 3],
  [/book|stationery|gift|toys|newsagent|kiosk|art|music|games|tobacco|ticket|travel/, 4], [/cafe|restaurant|bar|pub|biergarten|nightclub|hotel/, 5], [/hairdresser|beauty|massage|tattoo|nail|cosmetic|perfum/, 6], [/furniture|interior|kitchen|curtain|carpet|bed|lamp|lighting|household|doityourself|hardware|paint|houseware|tiles|bathroom/, 7],
  [/mobile|computer|electronics|hifi|bicycle|car|motor|sports|outdoor|photo|electrical|appliance/, 8], [/pharmacy|chemist|optician|medical|hearing|health|dentist|doctor/, 9], [/bank|estate|insurance|office|lawyer|accountant|employment|copyshop/, 10]];
const zaakSoort = t => { const w = [t.shop, t.amenity, t.office && 'office', t.tourism].filter(Boolean).join(' '); return (ZAAK.find(z => z[0].test(w)) || [0, 11])[1]; };
let ETAL = null;
function etalages() {                        // 12 etalages van 384 x 340 pixels: wat je door het glas ziet
  if (ETAL) return ETAL; const c = document.createElement('canvas'); c.width = 1536; c.height = 1024; const g = c.getContext('2d'), r = rnd(4), k = (...l) => l[r() * l.length | 0], vak = (kl, x, y, w, h) => { g.fillStyle = kl; g.fillRect(x, y, w, h); };
  const wand = ['#cfc6b8', '#b98d5f', '#d9dcd9', '#a9b7a0', '#b9a58a', '#4b3427', '#e3dcd6', '#c9bfae', '#c3cad0', '#e4ebec', '#cdd2d6', '#b9b4aa'], bont = ['#b8433a', '#2f5d8a', '#d8a63a', '#3f7d55', '#ece6da', '#2b2d33', '#8a4b7a', '#d97b3f'];
  for (let q = 0; q < 12; q++) { const X = q % 4 * 384, Y = (q / 4 | 0) * 341, W0 = 384, H0 = 340; g.save(); g.beginPath(); g.rect(X, Y, W0, H0); g.clip(); g.translate(X, Y);
    const b = g.createLinearGradient(0, 0, 0, H0); b.addColorStop(0, '#6d6458'); b.addColorStop(.5, wand[q]); b.addColorStop(1, '#5c5348'); g.fillStyle = b; g.fillRect(0, 0, W0, H0);
    g.fillStyle = '#3b3630'; g.beginPath(); g.moveTo(0, 0); g.lineTo(W0, 0); g.lineTo(330, 46); g.lineTo(54, 46); g.fill(); g.fillStyle = q === 5 ? '#4a3324' : '#7d7265'; g.beginPath(); g.moveTo(0, H0); g.lineTo(W0, H0); g.lineTo(330, 262); g.lineTo(54, 262); g.fill(); g.fillStyle = '#0003'; g.fillRect(0, 0, 54, H0); g.fillRect(330, 0, 54, H0);
    const plank = (x, y, w, n, h, f) => { for (let i = 0; i < n; i++) { vak('#6b5136', x, y + i * h, w, 4); let a = x + 3; while (a < x + w - 8) a += f(a, y + i * h) + 2; } };
    if (q === 0) { for (const x of [84, 160, 232, 300]) { const kl = k(...bont), h = 150; vak('#d8c7b4', x - 5, 262 - h - 26, 10, 14); g.fillStyle = kl; g.beginPath(); g.moveTo(x - 20, 262 - h - 8); g.lineTo(x + 20, 262 - h - 8); g.lineTo(x + 13, 262 - h + 52); g.lineTo(x + 22, 262 - h + 92); g.lineTo(x - 22, 262 - h + 92); g.lineTo(x - 13, 262 - h + 52); g.fill(); vak('#2c2c30', x - 11, 262 - h + 92, 8, 60); vak('#2c2c30', x + 3, 262 - h + 92, 8, 60); } vak('#8d8d8d', 60, 92, 270, 3); for (let x = 64; x < 326; x += 9) vak(k(...bont), x, 95, 7, 46); }
    if (q === 1) { plank(66, 104, 250, 3, 44, (x, y) => { const w = 14 + r() * 14; g.fillStyle = k('#c98f4a', '#b9793a', '#dba860', '#a9672f'); g.beginPath(); g.ellipse(x + w / 2, y - 7, w / 2, 8, 0, 0, 7); g.fill(); return w; }); vak('#ece7dd', 40, 222, 304, 62); vak('#bcd0d4', 46, 196, 292, 28); for (let x = 52; x < 330; x += 20) { g.fillStyle = k('#d9a35a', '#b56a3a', '#efd9b0', '#8a3f35'); g.beginPath(); g.arc(x + 6, 214, 8, 0, 7); g.fill(); } }
    if (q === 2) { plank(60, 88, 264, 4, 42, () => { const w = 6 + r() * 9; return w; }); for (let j = 0; j < 4; j++) for (let x = 62; x < 320; x += 11) vak(k(...bont, '#f2f0ea', '#4d9a4b'), x, 62 + j * 42 + r() * 6, 9, 24); for (let i = 0; i < 6; i++) { vak('#7a5a34', 30 + i * 56, 262, 50, 40); for (let j = 0; j < 12; j++) { g.fillStyle = [['#c9402f'], ['#e0902e'], ['#6fa043'], ['#e8c93f'], ['#8a3a5a'], ['#7fae4a']][i][0]; g.beginPath(); g.arc(36 + i * 56 + j % 6 * 8, 262 - (j / 6 | 0) * 7, 5, 0, 7); g.fill(); } } }
    if (q === 3) { for (let i = 0; i < 150; i++) { const x = 20 + r() * 344, y = 150 + r() * 130; g.fillStyle = r() < .55 ? k('#4c7d3c', '#6b9a4f', '#2f5c33') : k('#d8506a', '#f0c23a', '#f2ece2', '#b25ab0', '#e2703a'); g.beginPath(); g.arc(x, y, 5 + r() * 9, 0, 7); g.fill(); } for (let i = 0; i < 8; i++) vak('#8f9296', 26 + i * 44, 268, 30, 36); }
    if (q === 4) { plank(58, 90, 268, 4, 44, (x, y) => { const w = 5 + r() * 9, h = 24 + r() * 14; vak(k(...bont), x, y - h, w, h); return w; }); vak('#8b6a45', 60, 272, 264, 40); for (let i = 0; i < 9; i++) vak(k(...bont), 70 + i * 28, 250 + r() * 8, 20, 24); }
    if (q === 5) { for (const x of [70, 160, 250, 330]) { vak('#222', x, 0, 2, 78); g.fillStyle = '#ffd58a'; g.beginPath(); g.arc(x + 1, 86, 13, 0, 7); g.fill(); g.fillStyle = '#ffcf7a33'; g.beginPath(); g.arc(x + 1, 86, 42, 0, 7); g.fill(); } vak('#2f2018', 60, 150, 264, 62); for (let x = 66; x < 318; x += 10) vak(k('#6b8a5a', '#c98a3a', '#d8d2c0', '#8a3a30'), x, 124 + r() * 6, 6, 26); for (const x of [40, 150, 262]) { vak('#8a5a34', x, 246, 84, 8); vak('#3a2a20', x + 38, 254, 8, 60); vak('#2a2320', x - 10, 222, 10, 90); vak('#2a2320', x + 84, 222, 10, 90); } }
    if (q === 6) { for (const x of [74, 176, 278]) { vak('#f4f4f2', x - 4, 94, 58, 96); vak('#9fb4bd', x, 98, 50, 88); vak('#2b2b2e', x + 8, 204, 34, 44); vak('#77777a', x + 21, 248, 8, 40); } vak('#d9c7b8', 40, 288, 304, 14); }
    if (q === 7) { vak('#8c7b66', 50, 222, 150, 50); vak('#a08d75', 50, 196, 150, 30); vak('#d8a63a', 66, 204, 30, 24); vak('#5b7f8a', 140, 204, 34, 24); vak('#5a4330', 230, 236, 90, 7); vak('#5a4330', 236, 243, 6, 50); vak('#5a4330', 308, 243, 6, 50); vak('#222', 270, 46, 2, 60); g.fillStyle = '#f2dcae'; g.beginPath(); g.moveTo(250, 132); g.lineTo(292, 132); g.lineTo(280, 104); g.lineTo(262, 104); g.fill(); vak('#b8433a', 84, 92, 54, 70); vak('#ece6da', 92, 100, 38, 54); }
    if (q === 8) { for (const x of [66, 150, 234]) for (const y of [84, 150]) { vak('#17191d', x, y, 74, 48); vak(k('#3f7fb0', '#7fae4a', '#c9603a', '#8a4b9a'), x + 4, y + 4, 66, 40); } for (const x of [70, 220]) { g.strokeStyle = '#22252b'; g.lineWidth = 4; for (const d of [0, 66]) { g.beginPath(); g.arc(x + d + 16, 268, 24, 0, 7); g.stroke(); } g.strokeStyle = k('#b8433a', '#2f5d8a', '#3f7d55'); g.lineWidth = 6; g.beginPath(); g.moveTo(x + 16, 268); g.lineTo(x + 38, 232); g.lineTo(x + 68, 236); g.lineTo(x + 46, 268); g.lineTo(x + 38, 232); g.moveTo(x + 68, 222); g.lineTo(x + 82, 268); g.stroke(); } }
    if (q === 9) { plank(58, 92, 268, 4, 42, (x, y) => { const w = 9 + r() * 10; vak(k('#f6f6f4', '#cfe3e6', '#9cc4cf', '#e9d9a8', '#7fae8a'), x, y - 26, w, 26); return w; }); vak('#f4f6f6', 60, 266, 264, 46); }
    if (q === 10) { vak('#e9edf0', 70, 84, 110, 74); vak('#2f5d8a', 80, 94, 90, 40); for (const x of [90, 220]) { vak('#8d7a62', x, 226, 96, 8); vak('#5a5a5e', x + 6, 234, 6, 66); vak('#5a5a5e', x + 84, 234, 6, 66); vak('#17191d', x + 28, 196, 40, 26); } for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) vak('#f7f7f4', 206 + i * 30, 86 + j * 34, 24, 28); }
    if (q === 11) { plank(70, 110, 244, 3, 52, (x, y) => { const w = 14 + r() * 26, h = 14 + r() * 26; vak(k(...bont, '#b9a98a', '#8a8f94'), x, y - h, w, h); return w + 6; }); vak('#8b7a62', 90, 268, 200, 36); }
    for (let i = 0; i < 5; i++) { const x = 70 + i * 61; g.fillStyle = '#fff4d8'; g.beginPath(); g.ellipse(x, 36, 7, 3, 0, 0, 7); g.fill(); const l = g.createRadialGradient(x, 36, 0, x, 36, 80); l.addColorStop(0, '#ffe9b455'); l.addColorStop(1, '#ffe9b400'); g.fillStyle = l; g.fillRect(x - 80, 0, 160, 130); }
    g.fillStyle = '#1d242b5c'; g.fillRect(0, 0, W0, H0); const s = g.createLinearGradient(0, 0, W0, H0); s.addColorStop(0, '#a9c0d05e'); s.addColorStop(.32, '#a9c0d01c'); s.addColorStop(.36, '#dfeaf052'); s.addColorStop(.5, '#dfeaf01a'); s.addColorStop(1, '#30383e55'); g.fillStyle = s; g.fillRect(0, 0, W0, H0); g.restore(); }
  return ETAL = tex(c);
}
function bouwZaken() {
  const { R } = W, B = [[], [], []], Gl = [[], [], []], T = [[], [], []], rk = [[], [], []], lin = h => { kleur.set(h); return [kleur.r, kleur.g, kleur.b]; }, lijst = [], naamZaak = t => t.shop || t.railway || /cafe|restaurant|bar|pub|fast_food|ice_cream|bank|pharmacy|library|theatre|cinema|dentist|doctors/.test(t.amenity || '') || t.tourism || /estate|insurance|lawyer/.test(t.office || '');
  // zaken die op de stoep getekend zijn: bij de dichtstbijzijnde voorgevel
  { const binnen = new Set(W.panden.flatMap(p => p.zaken)); let los = 0; for (const z of W.osm?.zaak || []) { if (binnen.has(z) || !naamZaak(z.t) || z.t.railway) continue; let b = null, bd = 7; for (const p of W.panden) { const g = p.voor; if (!g || p.weg || Math.abs(p.mid[0] - z.p[0]) > 60 || Math.abs(p.mid[1] - z.p[1]) > 60) continue; const u = clamp((z.p[0] - g.a[0]) * (g.b[0] - g.a[0]) / g.len + (z.p[1] - g.a[1]) * (g.b[1] - g.a[1]) / g.len, 0, g.len), d = Math.hypot(g.a[0] + (g.b[0] - g.a[0]) * u / g.len - z.p[0], g.a[1] + (g.b[1] - g.a[1]) * u / g.len - z.p[1]) + (p.st === 0 ? 4 : 0); if (d < bd) { bd = d; b = p; } } if (b) { b.zaken.push(z); los++; } } klok.push(`zaken ${W.osm?.zaak?.length || 0}, los ${los}`); }
  for (const p of W.panden) { const g = p.voor; if (p.weg || !g || g.len < 2.4 || g.H < 2.5 || p.st === 5) continue; const z = p.zaken.filter(z => naamZaak(z.t)), v = (W.vbo?.get(p.id) || []).filter(v => /winkel/.test(v.d)), w = z.filter(z => !z.t.railway && !/library|theatre|cinema/.test(z.t.amenity || '') && !/museum|attraction/.test(z.t.tourism || '')), pui = p.st !== 3 && p.st !== 7 && p.soort !== 'kasteel' && (w.length || v.length || /^(winkel|horeca)$/.test(p.soort)); if (!pui && !z.some(q => q.naam) && !(p.osm?.name && /station|hotel|publiek|school/.test(p.soort))) continue; lijst.push({ p, g, z, w, v, pui, d: Math.hypot(...p.mid) }); }
  lijst.sort((a, b) => a.d - b.d); lijst.length = Math.min(lijst.length, 220);
  const c = document.createElement('canvas'); c.width = 2048; c.height = 2048; const g2 = c.getContext('2d'); g2.fillStyle = '#222'; g2.fillRect(0, 0, 2048, 2048); let nb = 0, aantal = 0;
  const bordje = (t, bg, fg, w, h, lettertype) => { if (nb >= 204) return null; const x = nb % 4 * 512, y = (nb >> 2) * 40; nb++; g2.fillStyle = bg; g2.fillRect(x, y, 512, 40); g2.font = lettertype; g2.fillStyle = fg; g2.textBaseline = 'middle'; g2.textAlign = 'center'; const tw = Math.min(490, g2.measureText(t).width), br = Math.min(508, Math.max(tw + 14, 40)); g2.fillText(t, x + br / 2, y + 21, br - 10); return { x, y, w: br }; };
  for (const q of lijst) {
    const { p, g } = q, rx = (g.b[0] - g.a[0]) / g.len, ry = (g.b[1] - g.a[1]) / g.len, van = [B, Gl, T].map(l => l[0].length / 3), plek = (gv, u) => [gv.a[0] + (gv.b[0] - gv.a[0]) * u / gv.len, gv.a[1] + (gv.b[1] - gv.a[1]) * u / gv.len];
    let F = g, FX = [rx, ry], y0 = g.z0; const pt = (u, y, d) => [F.a[0] + FX[0] * u + F.n[0] * d, y, -(F.a[1] + FX[1] * u + F.n[1] * d)], om = () => FX[1] * F.n[0] - FX[0] * F.n[1] < 0;   // +u, omhoog, naar buiten: draairichting per gevel
    const vlak = (L, a, b, c2, d, n, ex) => { for (const i of om() ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) { L[0].push(...[a, b, c2, d][i]); L[1].push(...n); L[2].push(...(ex.length === 4 ? ex[i] : ex)); } }, nu = s => [F.n[0] * s, 0, -F.n[1] * s], zu = s => [FX[0] * s, 0, -FX[1] * s];
    const doos = (u0, u1, a, b, d0, d1, k) => { vlak(B, pt(u0, a, d1), pt(u1, a, d1), pt(u1, b, d1), pt(u0, b, d1), nu(1), k); vlak(B, pt(u0, b, d1), pt(u1, b, d1), pt(u1, b, d0), pt(u0, b, d0), [0, 1, 0], k); vlak(B, pt(u0, a, d0), pt(u1, a, d0), pt(u1, a, d1), pt(u0, a, d1), [0, -1, 0], k); vlak(B, pt(u0, a, d0), pt(u0, a, d1), pt(u0, b, d1), pt(u0, b, d0), zu(-1), k); vlak(B, pt(u1, a, d1), pt(u1, a, d0), pt(u1, b, d0), pt(u1, b, d1), zu(1), k); };
    const ruit = (u0, u1, a, b, d, s, f0, f1) => { const x = s % 4 * .25, y = 1 - (s / 4 | 0) * 341 / 1024, uv = (f, h) => [x + .25 * clamp(f, .01, .99), y - 340 / 1024 * (1 - h)]; vlak(Gl, pt(u0, a, d), pt(u1, a, d), pt(u1, b, d), pt(u0, b, d), nu(1), [uv(f0, .04), uv(f1, .04), uv(f1, .99), uv(f0, .99)]); };
    const tekst = (b, u, y, h, d, br, zij) => { const w = Math.min(br, h * b.w / 40), hh = w * 40 / b.w, uv = [[b.x, b.y + 40], [b.x + b.w, b.y + 40], [b.x + b.w, b.y], [b.x, b.y]].map(q => [q[0] / 2048, 1 - q[1] / 2048]), sp = !om(); if (!zij) vlak(T, pt(u - w / 2, y - hh / 2, d), pt(u + w / 2, y - hh / 2, d), pt(u + w / 2, y + hh / 2, d), pt(u - w / 2, y + hh / 2, d), nu(1), sp ? uv : [uv[1], uv[0], uv[3], uv[2]]); };
    if (!q.pui) { const n = (q.z.find(z => z.naam)?.naam || p.osm.name).slice(0, 30), st = p.soort === 'station', b = bordje(n, st ? '#12307a' : '#23303a', '#ffffff', 0, 0, '700 25px "Instrument Sans",sans-serif'); if (b) { const h = Math.min(.6, (g.len - .6) * 40 / b.w); tekst(b, g.len / 2, y0 + Math.min(3.3, g.H - .5), h, .14, 8); } }
    else {
      const at = W.batches[p.bi].muur.geometry.attributes; let eave = 0; for (const d of g.d) eave = Math.max(eave, at.aW.array[d.s * 4 + 3]); const era = Math.floor(at.aS.array[g.d[0].s * 4 + 1] / 10), H = Math.max(eave, 2.4), lagen = Math.max(1, Math.floor(H / (p.st === 2 ? 3.2 : era < 1 ? 3.15 : 2.75) + .3)), hp = lagen === 1 ? clamp(eave - .12, 2.2, 3.3) : clamp(H / lagen - .06, 2.5, 3.5);
      const br = Math.min(g.len - .1, 42), st0 = (g.len - br) / 2, n = clamp(Math.max(q.w.length, q.v.length, 1), 1, Math.max(1, Math.floor(br / 3.4))), eenheid = q.w.map(z => ({ z, u: (z.p[0] - g.a[0]) * rx + (z.p[1] - g.a[1]) * ry })).sort((a, b) => a.u - b.u), vakken = Array(n).fill(null);
      for (const e of eenheid) { let k = clamp(Math.floor((e.u - st0) / (br / n)), 0, n - 1); for (let d = 0; d < n; d++) { const a = [k - d, k + d].find(i => i >= 0 && i < n && !vakken[i]); if (a !== undefined) { vakken[a] = e.z; break; } } }
      const m = plek(g, g.len / 2); y0 = Math.max(g.z0, Math.min(g.z0 + .5, W.hoogteRD(m[0] + g.n[0], m[1] + g.n[1]) - W.nul));
      vakken.forEach((z, i) => { const h = h01(p.mid[0] + i * 7.3, p.mid[1]), h2 = h01(p.mid[1], p.mid[0] + i * 3.1), a = st0 + br / n * i + .04, b = st0 + br / n * (i + 1) - .04, w = b - a, soort = z ? zaakSoort(z.t) : p.soort === 'horeca' ? 5 : [11, 0, 4, 7, 11, 8][h2 * 6 | 0], naam = z?.naam || (n === 1 && /winkel|horeca/.test(p.soort) ? p.osm?.name : '') || ''; aantal++;
        const oud = era < 1.5 && h < .7, paneel = era >= 2 && era < 3 && h < .55, kl = oud ? ['#23382f', '#5a1f1d', '#1f2c44', '#e3dccb', '#3a2a20', '#2d2f31'][h2 * 6 | 0] : paneel ? ['#a83a2d', '#1f5a88', '#d6ab36', '#2f6b4a', '#d9d4c8', '#2b2d30'][h2 * 6 | 0] : ['#26292c', '#34383b', '#dcdbd6', '#2a3542', '#6d1f24', '#23303a'][h2 * 6 | 0], fk = lin(kl), kz = oud ? fk : lin(paneel ? '#d5d4cf' : h > .5 ? '#2a2c2e' : '#8e9294'), L = fk[0] * .3 + fk[1] * .6 + fk[2] * .1, fg = L > .3 ? '#23282c' : h2 > .5 ? '#ffffff' : '#f3e6c4';
        const lat = oud ? .62 : .56, pl = oud ? .48 : paneel ? .3 : .1, pil = Math.min(.26, w * .05), top = y0 + hp - lat;
        doos(a, b, top, y0 + hp, 0, .2, fk); if (oud) { doos(a - .03, b + .03, y0 + hp - .06, y0 + hp + .04, 0, .32, fk); doos(a, b, top - .05, top, 0, .24, fk); } doos(a, a + pil, y0 - .6, top, 0, .17, oud ? fk : kz); doos(b - pil, b, y0 - .6, top, 0, .17, oud ? fk : kz);
        const dub = w > 7.5, dw = dub ? 1.75 : 1, ds = w < 4.4 ? (h2 < .5 ? a + pil : b - pil - dw) : dub ? (a + b) / 2 - dw / 2 : h2 < .34 ? a + pil : h2 < .67 ? b - pil - dw : (a + b) / 2 - dw / 2, dt = y0 + Math.min(2.2, hp - lat - .12);
        const fx = u => { const s = Math.max(w, 5.2); return ((u - a) + (s - w) * h) / s; };
        ruit(ds + .07, ds + dw - .07, y0 + .06, dt - .06, .07, soort, fx(ds), fx(ds + dw)); for (const x of dub ? [ds, ds + dw / 2 - .035, ds + dw - .07] : [ds, ds + dw - .07]) doos(x, x + .07, y0, top, 0, .13, kz); doos(ds, ds + dw, dt - .06, dt + .02, 0, .13, kz); if (top - dt > .12) ruit(ds + .07, ds + dw - .07, dt + .02, top, .07, soort, fx(ds), fx(ds + dw)); doos(ds, ds + dw, y0 - .4, y0 + .06, 0, .16, lin('#6f6d69')); for (const x of dub ? [ds + dw / 2 - .1, ds + dw / 2 + .07] : [ds + dw - .16]) doos(x, x + .03, y0 + .85, y0 + 1.25, .13, .17, lin('#b9bcbd'));
        for (const [s, e] of [[a + pil, ds], [ds + dw, b - pil]]) { if (e - s < .35) continue; const nr = Math.max(1, Math.round((e - s) / (oud ? 1.6 : 2.3))), rb = (e - s) / nr; doos(s, e, y0 - .6, y0 + pl, 0, .15, oud ? fk.map(v => v * .8) : paneel ? lin('#77706a') : kz); for (let j = 0; j < nr; j++) { const u0 = s + j * rb, u1 = u0 + rb; ruit(u0 + .03, u1 - .03, y0 + pl, top, .07, soort, fx(u0), fx(u1)); if (j) doos(u0 - .035, u0 + .035, y0 + pl, top, 0, .14, kz); } if (oud) doos(s, e, top - .5, top - .44, 0, .14, kz); }
        if (naam) { const b2 = bordje(naam.slice(0, 28), kl, fg, 0, 0, oud ? '700 27px Georgia,serif' : '700 27px "Instrument Sans",sans-serif'); if (b2) tekst(b2, (a + b) / 2, top + lat * (oud ? .46 : .5), lat * .74, .235, w - .5); }
        if (z && h > .45) { const u = h2 < .5 ? a + .3 : b - .36, y = y0 + hp + .45; doos(u - .02, u + .02, y + .62, y + .66, 0, .95, lin('#2b2d2f')); doos(u - .04, u + .04, y, y + .6, .28, .9, fk); doos(u - .07, u + .07, y + .1, y + .5, .36, .82, lin(fg)); }   // uithangbord
        const vrij = (u, d) => { const t = [F.a[0] + FX[0] * u + F.n[0] * d, F.a[1] + FX[1] * u + F.n[1] * d]; return Math.abs(t[0]) < R - 2 && Math.abs(t[1]) < R - 2 && !inMasker(W.pandAlles, ...t) && !(W.wegMasker && inMasker(W.wegMasker, ...t) && !inMasker(W.voetMasker, ...t)); }, grondY = (u, d) => W.hoogteRD(F.a[0] + FX[0] * u + F.n[0] * d, F.a[1] + FX[1] * u + F.n[1] * d) - W.nul;
        if (soort === 3) for (let j = 0; j < 9; j++) { const u = a + .3 + j * (w - .6) / 8; if (Math.abs(u - ds - dw / 2) < .8 || !vrij(u, .8)) continue; const y = grondY(u, .6), hh = h01(j, w); doos(u - .16, u + .16, y, y + .32, .4, .72, lin('#8f9296')); doos(u - .2, u + .2, y + .32, y + .52 + hh * .2, .36, .76, lin(['#4c7d3c', '#d8506a', '#e8b93a', '#b25ab0', '#f0ebe0'][hh * 5 | 0])); }
        if (z && h2 > .62 && soort !== 10 && vrij(ds + dw / 2 + 1, 1.2)) { const u = clamp(ds + dw / 2 + (h < .5 ? 1.1 : -1.1), a + .3, b - .3), y = grondY(u, 1.1); doos(u - .28, u + .28, y + .06, y + .98, .98, 1.04, fk); doos(u - .23, u + .23, y + .14, y + .9, 1.0, 1.07, lin('#e9e6dc')); }
      });
      // winkel op de hoek: ook ramen om de hoek
      if (n && g.len < 16) for (const s of gevels(p)) { if (s === g || s.blind || s.straat > 9 || s.len < 2.6 || Math.abs(s.n[0] * g.n[0] + s.n[1] * g.n[1]) > .35 || s.onder - s.z0 > 1) continue; const op = Math.min(...[g.a, g.b].map(a => Math.hypot(a[0] - s.a[0], a[1] - s.a[1]))) < 1.5, bij = Math.min(...[g.a, g.b].map(a => Math.hypot(a[0] - s.b[0], a[1] - s.b[1]))) < 1.5; if (!op && !bij) continue; F = s; FX = [(s.b[0] - s.a[0]) / s.len, (s.b[1] - s.a[1]) / s.len]; const w = Math.min(s.len - .1, 5.5), a = op ? .05 : s.len - .05 - w, b = a + w, fk = lin('#3a3c3e'), z = vakken[0] || vakken[n - 1], so = z ? zaakSoort(z.t) : 11, nr = Math.max(1, Math.round(w / 2.2)); doos(a, b, y0 + hp - .3, y0 + hp, 0, .12, fk); doos(a, b, y0 - .6, y0 + .4, 0, .12, lin('#77706a')); for (let j = 0; j <= nr; j++) { const u = a + w * j / nr; doos(clamp(u - .05, a, b - .1), clamp(u + .05, a + .1, b), y0 + .4, y0 + hp - .3, 0, .12, fk); if (j < nr) ruit(u + .04, u + w / nr - .04, y0 + .4, y0 + hp - .3, .06, so, .05 + .9 * j / nr, .05 + .9 * (j + 1) / nr); } }
    }
    [B, Gl, T].forEach((l, i) => { const e = l[0].length / 3; if (e > van[i]) rk[i].push([p, van[i], e - van[i]]); });
  }
  const maak = (geo, mat, rij) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; W.G.zaak.add(m); for (const [p, s, c] of rij) (p.extra ||= []).push({ m, s, c }); };
  if (B[0].length) maak(maakGeo(B[0], B[1], { color: [B[2], 3] }), M.opbouw, rk[0]); if (Gl[0].length) { const t = etalages(); M.etalage ||= new THREE.MeshStandardMaterial({ map: t, roughness: .1, metalness: .05, envMapIntensity: .8, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: .16 }); maak(maakGeo(Gl[0], Gl[1], { uv: [Gl[2], 2] }), M.etalage, rk[1]); } if (T[0].length) { W.bordTex = tex(c); maak(maakGeo(T[0], T[1], { uv: [T[2], 2] }), new THREE.MeshStandardMaterial({ map: W.bordTex, roughness: .6 }), rk[2]); } klok.push(`winkelpuien ${aantal}, borden ${nb}, adressen ${W.vbo?.size || 0}`);
}
/* Spoor met rails en dwarsliggers, bovenleidingmasten en perrons */
function bouwSpoor() {
  const R = W.R, bin = p => Math.abs(p[0]) < R && Math.abs(p[1]) < R, D = new THREE.Object3D(), P = [], I = [], lig = [], G = W.G.spoor;
  for (const f of W.bgt.spoor) { const tram = /tram/.test(f.properties.functie || ''), op = f.properties.relatieve_hoogteligging > 0 ? loopRD : W.hoogteRD; for (const l of lijnen(f).map(lok)) for (let i = 0; i < l.length - 1; i++) {
    const [a, b] = [l[i], l[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < .05) continue; const n = Math.max(1, Math.ceil(len / 4)), dx = (b[0] - a[0]) / len, dy = (b[1] - a[1]) / len;
    for (let k = 0; k < n; k++) { const q = [k / n, (k + 1) / n].map(t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); if (!bin(q[0]) || !bin(q[1])) continue; const h = q.map(e => op(...e) - W.nul + (tram ? .03 : .2)); for (const z of [-.7175, .7175]) { const o = P.length / 3; for (let e = 0; e < 2; e++) for (const [d, y] of [[-.04, -.16], [-.04, 0], [.04, 0], [.04, -.16]]) P.push(q[e][0] - dy * (z + d), h[e] + y, -(q[e][1] + dx * (z + d))); for (const [u, v] of [[0, 1], [1, 2], [2, 3]]) I.push(o + u, o + u + 4, o + v, o + v, o + u + 4, o + v + 4); } }
    if (!tram) for (let t = .3; t < len; t += .6) { const e = [a[0] + dx * t, a[1] + dy * t]; if (bin(e)) lig.push([e[0], e[1], Math.atan2(dy, dx), op(...e)]); } } }
  if (P.length) { const g = maakGeo(P, null, {}, I).toNonIndexed(); g.computeVertexNormals(); const m = new THREE.Mesh(g, M.rail); m.castShadow = m.receiveShadow = true; m.userData.eigen = M.rail; G.add(m); }
  const stap = Math.ceil(lig.length / 5000), l2 = lig.filter((_, i) => i % stap === 0); if (l2.length) { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(.24, .14, 2.5), M.ligger, l2.length); l2.forEach((e, i) => { D.position.set(e[0], e[3] - W.nul - .02, -e[1]); D.rotation.set(0, e[2], 0); D.updateMatrix(); m.setMatrixAt(i, D.matrix); }); m.receiveShadow = true; m.userData.eigen = M.ligger; G.add(m); }
  const mast = (W.bgt.mast || []).filter(f => f.geometry.type === 'Point' && /bovenleiding/.test(f.properties.plus_type || '')).map(f => lok([f.geometry.coordinates])[0]).filter(bin); if (mast.length) { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(.22, 7.6, .22).translate(0, 3.8, 0), M.paal, mast.length); mast.forEach((e, i) => { D.position.set(e[0], W.hoogteRD(...e) - W.nul, -e[1]); D.rotation.set(0, 0, 0); D.updateMatrix(); m.setMatrixAt(i, D.matrix); }); m.castShadow = true; m.userData.eigen = M.paal; G.add(m); }
  const pg = []; for (const q of W.osm?.perron || []) { let v = q.v; if (!v) { const l = q.l, L = [], Q = []; for (let i = 0; i < l.length; i++) { const a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / d * 1.5, (b[0] - a[0]) / d * 1.5]; L.push([l[i][0] + n[0], l[i][1] + n[1]]); Q.unshift([l[i][0] - n[0], l[i][1] - n[1]]); } v = [[...L, ...Q]]; }
    const r = knip(dicht(v[0]), R); if (r.length < 3) continue; const m = r.reduce((a, e) => a + W.hoogteRD(...e), 0) / r.length - W.nul, y = m + .8; pg.push(vlakGeo([r], y, true)); const S0 = [], T0 = [], I0 = []; r.forEach((e, i) => { const f = r[(i + 1) % r.length], o = S0.length / 3; S0.push(e[0], y, -e[1], f[0], y, -f[1], f[0], y - 1.3, -f[1], e[0], y - 1.3, -e[1]); for (let k = 0; k < 4; k++) T0.push(0, 0); I0.push(o, o + 1, o + 2, o, o + 2, o + 3); }); const z = maakGeo(S0, null, { uv: [T0, 2] }, I0); z.computeVertexNormals(); pg.push(z); }
  if (pg.length) { const m = new THREE.Mesh(voegSamen(pg), M.perron); m.castShadow = m.receiveShadow = true; m.userData.eigen = M.perron; G.add(m); }
}

/* ---- water, bruggen, kaart, straatmeubilair ---- */
function bouwWater() {
  const { n, R, dsm, ruw, dtm, nul } = W, geos = [], vol = W.waterMasker = new Uint8Array(n * n);
  // een brug boven het water mag de waterstand niet bepalen
  const bm = masker([...W.bgt.overbruggingsdeel, ...W.pijlers || []].flatMap(polygonen).map(pg => pg.map(lok)), n, R), bs = Math.ceil(4 / W.step), brug = new Uint8Array(n * n); for (let i = 0; i < bm.length; i++) if (bm[i]) for (let a = -bs; a <= bs; a++) for (let b = -bs; b <= bs; b++) { const x = i % n + b, y = (i / n | 0) + a; if (x >= 0 && y >= 0 && x < n && y < n) brug[y * n + x] = 1; }
  for (const f of W.bgt.waterdeel) {
    if (/greppel|droge/.test(f.properties.type) || f.properties.relatieve_hoogteligging < 0) continue;
    for (const pg of polygonen(f)) {
      const rs = pg.map(r => knip(dicht(lok(r)), R)).filter(r => r.length > 2); if (!rs.length) continue;
      const m = masker([rs], n, R), hs = [], alt = []; for (let i = 0; i < m.length; i++) if (m[i]) { vol[i] = 1; if (!brug[i] && dsm[i] === dsm[i]) hs.push(dsm[i]); if (ruw[i] === ruw[i]) hs.push(ruw[i]); alt.push(dtm[i]); }
      if (!alt.length) continue; hs.sort((a, b) => a - b); alt.sort((a, b) => a - b);
      const peil = hs.length > 12 ? hs[hs.length * .2 | 0] : alt[alt.length * .1 | 0] - .4;
      for (let i = 0; i < m.length; i++) if (m[i]) dtm[i] = Math.min(dtm[i], peil - .9);
      geos.push(vlakGeo(rs, peil - nul, false));
    }
  }
  if (geos.length) {
    const a = W.grond.geometry.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, dtm[i] - nul); a.needsUpdate = true; W.grond.geometry.computeVertexNormals(); W.grond.geometry.computeBoundingSphere(); bouwRand();
    const m = new THREE.Mesh(voegSamen(geos), M.water); m.receiveShadow = true; m.userData.soort = 'water'; W.G.water.add(m);
  }
}
/* Een balk tussen twee punten [x, noord, hoogte], b breed en d hoog */
function balk(K, p, q, b, d, k) {
  const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...u) || 1; for (let i = 0; i < 3; i++) u[i] /= l; const hz = Math.hypot(u[0], u[1]), z = hz > .02 ? [-u[1] / hz, u[0] / hz, 0] : [1, 0, 0], o = [z[1] * u[2] - z[2] * u[1], z[2] * u[0] - z[0] * u[2], z[0] * u[1] - z[1] * u[0]], pt = (e, a, c) => [e[0] + z[0] * a * b / 2 + o[0] * c * d / 2, e[2] + z[2] * a * b / 2 + o[2] * c * d / 2, -(e[1] + z[1] * a * b / 2 + o[1] * c * d / 2)], H = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) { const a = H[i], c = H[(i + 1) % 4]; K.v4(pt(p, ...a), pt(q, ...a), pt(q, ...c), pt(p, ...c), k); }
}
/* Bruggen: dek op de gemeten hoogte (ook hellend), pijlers, leuningen, en bogen, vakwerk of tuien uit de hoogtemeting */
function bouwBruggen() {
  const { R, n, dtm, nul } = W, f = W.df || { a: W.dsm, n: W.n, s: W.step }, bekend = Object.values(BEKENDE).map(b => [b.x - W.cx, b.y - W.cy, b.open ? 40 : 22]).filter(b => Math.hypot(b[0], b[1]) < R * 1.5 + 40), st = f.s, V = 2, m = Math.ceil(2 * R / V), veld = new Float32Array(m * m).fill(NaN), delen = [], hoogOp = (x, y) => { const i = Math.floor((x + R) / st), j = Math.floor((R - y) / st); if (i < 0 || j < 0 || i >= f.n || j >= f.n) return NaN; const v = f.a[j * f.n + i]; return bekend.some(b => Math.hypot(x - b[0], y - b[1]) < b[2]) && v > W.hoogteRD(x, y) + 8 ? NaN : v; };
  for (const q of W.bgt.overbruggingsdeel) for (const pg of polygonen(q)) { const rs = pg.map(r => knip(dicht(lok(r)), R)).filter(r => r.length > 2); if (rs.length) delen.push({ rs, opp: Math.abs(opp2(rs[0])), xs: rs[0].map(p => p[0]), ys: rs[0].map(p => p[1]) }); }
  if (!delen.length) return; const al = masker(delen.map(d => d.rs), f.n, R), inDek = (x, y) => { const i = Math.floor((x + R) / st), j = Math.floor((R - y) / st); return i >= 0 && j >= 0 && i < f.n && j < f.n && al[j * f.n + i] === 1; };
  const dekOp = (x, y) => { const i = Math.floor((x + R) / V), j = Math.floor((R - y) / V); for (const r of [1, 3]) { let s = 0, g = 0; for (let b = j - r; b <= j + r; b++) for (let a = i - r; a <= i + r; a++) { if (a < 0 || b < 0 || a >= m || b >= m) continue; const v = veld[b * m + a]; if (v !== v) continue; const w = 1 / (((a + .5) * V - R - x) ** 2 + (R - (b + .5) * V - y) ** 2 + .6); s += v * w; g += w; } if (g) return s / g; } return null; };
  const geo = [], K = kleurBouw(), beton = LIN('#9b9a95'), staal = LIN('#8f9ba0'), reling = LIN('#6f7679'); let zak = false, nl = 0;
  for (const d of delen) {
    const [r0] = d.rs, x0 = Math.min(...d.xs), x1 = Math.max(...d.xs), y0 = Math.min(...d.ys), y1 = Math.max(...d.ys), bak = new Map(), hs = []; for (let y = y0 + st / 2; y < y1; y += st) for (let x = x0 + st / 2; x < x1; x += st) { const h = hoogOp(x, y); if (h !== h || !inVeelhoek([x, y], r0) || d.rs.slice(1).some(g => inVeelhoek([x, y], g))) continue; hs.push(h); const k = Math.floor((R - y) / V) * m + Math.floor((x + R) / V); (bak.get(k) || bak.set(k, []).get(k)).push(h); }
    if (hs.length < 3) continue; hs.sort((a, b) => a - b); d.med = hs[hs.length * .45 | 0]; d.groot = d.opp > 150 && Math.max(x1 - x0, y1 - y0) > 25; d.goed = true;
    for (const k of bak.keys()) { if (!d.groot) { veld[k] = d.med; continue; } const l = []; for (let b = -2; b < 3; b++) for (let a = -2; a < 3; a++) l.push(...bak.get(k + b * m + a) || []); l.sort((a, b) => a - b); veld[k] = l[l.length * .35 | 0]; }
  }
  W.brugDek = (x, y) => inDek(x, y) ? dekOp(x, y) : null; W.brugBij = (x, y, d) => { for (const s of [0, d * .5, d]) for (let a = 0; a < (s ? 8 : 1); a++) if (inDek(x + Math.cos(a * .785) * s, y + Math.sin(a * .785) * s)) return dekOp(x + Math.cos(a * .785) * s, y + Math.sin(a * .785) * s); return null; };
  const wegM = masker([...W.bgt.wegdeel, ...W.bgt.ondersteunendwegdeel].flatMap(polygonen).map(pg => pg.map(lok)), n, R); let nr = 0;
  for (const d of delen) {
    if (!d.goed) continue; const los = nr++ % 9 * .025, y = (x, no) => (d.groot ? dekOp(x, no) ?? d.med : clamp(W.dsmOp(x, no) ?? d.med, d.med - .8, d.med + .5)) - nul + .06 + los, dik = d.groot ? 1.25 : .6, rs = d.rs.map(r => { if (!d.groot) return r; const u = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length], k = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6)); for (let t = 0; t < k; t++) u.push([p[0] + (q[0] - p[0]) * t / k, p[1] + (q[1] - p[1]) * t / k]); }); return u; });
    geo.push(vlakGeo(rs, y, true)); const mk = masker([d.rs], n, R); for (let i = 0; i < mk.length; i++) if (mk[i]) { const h = (d.groot ? dekOp(-R + (i % n + .5) * W.step, R - ((i / n | 0) + .5) * W.step) ?? d.med : d.med) - 1.3; if (dtm[i] > h) { dtm[i] = h; zak = true; } }
    const links = opp2(rs[0]) > 0; for (const r of rs) r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], a = y(...p), b = y(...q), l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < .02) return; K.v4([p[0], a - dik, -p[1]], [q[0], b - dik, -q[1]], [q[0], b, -q[1]], [p[0], a, -p[1]], beton);
      if (r !== rs[0] || l < .3) return; const nn = links ? [(q[1] - p[1]) / l, -(q[0] - p[0]) / l] : [-(q[1] - p[1]) / l, (q[0] - p[0]) / l], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, ux = mx + nn[0] * 1.3, uy = my + nn[1] * 1.3; if (inDek(ux, uy) || inMasker(wegM, ux, uy) && !W.waterMasker?.[celVan(ux, uy)] && W.hoogteRD(ux, uy) - nul > (a + b) / 2 - 1.2 || W.hoogteRD(ux, uy) - nul > (a + b) / 2 - .9) return;
      const k = Math.max(1, Math.round(l / 2)), P = t => [p[0] + (q[0] - p[0]) * t - nn[0] * .12, p[1] + (q[1] - p[1]) * t - nn[1] * .12, a + (b - a) * t]; for (let t = 0; t < k; t++) { const e = P(t / k); K.blok(e[0], e[1], .06, .06, e[2], e[2] + 1.05, reling, (q[0] - p[0]) / l, (q[1] - p[1]) / l); } for (const h of [.35, .7, 1.06]) { const A = P(0), B = P(1); balk(K, [A[0], A[1], A[2] + h], [B[0], B[1], B[2] + h], .05, h > 1 ? .07 : .03, reling); } nl++; });
    if (d.groot) { const o = vlakGeo(d.rs, (x, no) => y(x, no) - dik, false).toNonIndexed(), a = o.attributes.position.array; for (let i = 0; i < a.length; i += 9) K.v4([a[i + 6], a[i + 7], a[i + 8]], [a[i + 3], a[i + 4], a[i + 5]], [a[i], a[i + 1], a[i + 2]], [a[i], a[i + 1], a[i + 2]], beton); }
  }
  // pijlers uit de topografie, van de bodem tot onder het dek
  let np = 0; for (const q of W.pijlers || []) for (const pg of polygonen(q)) { let r = knip(dicht(lok(pg[0])), R); if (r.length < 3) continue; if (opp2(r) < 0) r = r.slice().reverse(); const c = r.reduce((a, p) => [a[0] + p[0] / r.length, a[1] + p[1] / r.length], [0, 0]), h = W.brugBij(...c, 4); if (h === null) continue; const top = h - nul - 1.2, voet = Math.min(...r.map(p => W.hoogteRD(...p))) - nul - 1.5; if (top - voet < 1) continue; r.forEach((p, i) => { const w = r[(i + 1) % r.length]; K.v4([p[0], voet, -p[1]], [w[0], voet, -w[1]], [w[0], top, -w[1]], [p[0], top, -p[1]], beton); }); np++; }
  // samenhangende bruggen, en wat er boven het dek uitsteekt
  const had = new Uint8Array(m * m), uit = []; for (let k0 = 0; k0 < m * m; k0++) {
    if (veld[k0] !== veld[k0] || had[k0]) continue; const sk = [k0], c = []; had[k0] = 1; while (sk.length) { const k = sk.pop(), i = k % m, j = k / m | 0; c.push(k); for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const x = i + a, y = j + b, z = y * m + x; if (x >= 0 && y >= 0 && x < m && y < m && veld[z] === veld[z] && !had[z]) { had[z] = 1; sk.push(z); } } }
    if (c.length < 60 || !W.df) continue; const S = new Set(c), van = (x, y) => S.has(Math.floor((R - y) / V) * m + Math.floor((x + R) / V)), hint = [...new Set((W.osm?.brug || []).filter(b => b.s && b.l.filter(p => van(...p)).length > 2).map(b => b.s))].join(' '), spoor = W.bgt.spoor.some(q => lijnen(q).some(l => lok(l).some(p => van(...p)))), cellen = [], ruim = new Set(); for (const k of c) for (const a of [-1, 0, 1]) for (const b of [-m, 0, m]) ruim.add(k + a + b);
    for (const k of ruim) { const X = -R + k % m * V, Y = R - (k / m | 0) * V; for (let i = Math.ceil((X + R) / st - .5); (i + .5) * st < X + R + V; i++) for (let j = Math.ceil((R - Y) / st - .5); (j + .5) * st < R - Y + V; j++) { if (i < 0 || j < 0 || i >= f.n || j >= f.n) continue; const x = -R + (i + .5) * st, y = R - (j + .5) * st; if (al[j * f.n + i] || [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]].some(([a, b]) => inDek(x + a, y + b))) cellen.push({ x, y, h: f.a[j * f.n + i] }); } }
    for (const b of vindBogen({ cellen, dek: dekOp, hint, stap: st })) {
      // draden boven het spoor en geluidsschermen zijn geen vakwerk
      if (b.soort === 'vakwerk' && !/truss/.test(hint) || b.soort === 'boog' && !/arch/.test(hint) && (b.vlak.length < 2 || b.fout > .6 || hint) || b.soort === 'boog' && (b.H < 5 || b.H / b.half < .13) || b.soort === 'tui' && !/cable|suspension/.test(hint) && b.H < 20) continue; if (spoor && !hint && b.H < 9) continue;
      const [ux, uy] = b.u, pt = (s, t, e) => { const x = b.mid[0] + ux * s - uy * t, y = b.mid[1] + uy * s + ux * t; return [x, y, (dekOp(x, y) ?? W.hoogteRD(x, y)) - nul + e]; }, twee = b.vlak.length > 1, br = twee ? b.vlak[1] - b.vlak[0] : 0; uit.push(`${b.soort} ${(b.half * 2 || b.s1 - b.s0).toFixed(0)}x${b.H.toFixed(1)}${b.fout ? ' fout ' + b.fout.toFixed(2) : ''}${hint ? ' (' + hint + ')' : ''}`);
      if (b.soort === 'boog') { const e = s => b.H * (1 - ((s - b.c) / b.half) ** 2), ns = Math.max(10, Math.round(b.half * 2 / 3)), dk = clamp(b.half * .022, .5, 1.6), hs = b.half * 2 / Math.max(6, Math.round(b.half * 2 / clamp(b.half * .13, 4, 9))), basis = pt(b.c, b.vlak[0], 0)[2]; const P = (s, t, x) => { const q = pt(s, t, 0); q[2] = Math.max(q[2] - 1, Math.min(basis, q[2] + 1.5) * .5 + q[2] * .5) + x; return q; };
        for (const t of b.vlak) { for (let i = 0; i < ns; i++) { const s = [i, i + 1].map(k => b.c - b.half + b.half * 2 * k / ns); balk(K, P(s[0], t, e(s[0]) - dk / 2), P(s[1], t, e(s[1]) - dk / 2), dk * .75, dk, staal); } for (let s = b.c - b.half + hs; s < b.c + b.half - hs * .5; s += hs) if (e(s) > 1.6) balk(K, pt(s, t, 0), P(s, t, e(s) - dk), .14, .14, staal); balk(K, pt(b.c - b.half, t, .35), pt(b.c, t, .35), .35, .7, staal); balk(K, pt(b.c, t, .35), pt(b.c + b.half, t, .35), .35, .7, staal); }
        if (twee && br > 3) { let v = null; for (let s = b.c - b.half + hs; s < b.c + b.half - hs * .5; s += hs) { if (e(s) < 5.4) { v = null; continue; } const A = P(s, b.vlak[0], e(s) - dk / 2), B = P(s, b.vlak[1], e(s) - dk / 2); balk(K, A, B, .35, .4, staal); if (v) { balk(K, v[0], B, .2, .22, staal); balk(K, v[1], A, .2, .22, staal); } v = [A, B]; } } }
      else if (b.soort === 'vakwerk') { const len = b.s1 - b.s0, np2 = Math.max(4, Math.round(len / clamp(b.H * .95, 3, 10))), ps = len / np2; for (const t of b.vlak) for (let i = 0; i < np2; i++) { const s = b.s0 + i * ps, z = s + ps, laag = .2, h0 = i === 0 ? laag : b.H, h1 = i === np2 - 1 ? laag : b.H; balk(K, pt(s, t, h0), pt(z, t, h1), .45, .5, staal); balk(K, pt(s, t, laag), pt(z, t, laag), .4, .5, staal); if (i) { balk(K, pt(s, t, laag), pt(s, t, b.H), .28, .28, staal); if (i < np2 - 1) i % 2 ? balk(K, pt(s, t, laag), pt(z, t, b.H), .26, .3, staal) : balk(K, pt(s, t, b.H), pt(z, t, laag), .26, .3, staal); } } if (twee && b.H > 5) for (let i = 1; i < np2; i++) { const s = b.s0 + i * ps; balk(K, pt(s, b.vlak[0], b.H), pt(s, b.vlak[1], b.H), .3, .35, staal); if (i < np2 - 1) balk(K, pt(s, b.vlak[0], b.H), pt(s + ps, b.vlak[1], b.H), .18, .2, staal); } }
      else for (const ms of b.masten) { for (const t of b.vlak) { const a = pt(ms, t, -1), z = pt(ms, t, b.H); balk(K, a, z, 1.4, 1.8, staal); for (const [k, eind] of [[-1, b.s0], [1, b.s1]]) { const L = Math.abs(eind - ms); if (L > 15) for (let i = 1; i <= 7; i++) balk(K, pt(ms, t, b.H * (.55 + .06 * i)), pt(ms + k * L * i / 7, t, .3), .12, .12, staal); } } if (twee) balk(K, pt(ms, b.vlak[0], b.H * .9), pt(ms, b.vlak[1], b.H * .9), 1, 1.2, staal); }
    } }
  if (zak) { const a = W.grond.geometry.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, dtm[i] - nul); a.needsUpdate = true; W.grond.geometry.computeVertexNormals(); bouwRand(); }
  if (geo.length) { const q = new THREE.Mesh(voegSamen(geo), M.dak); q.castShadow = q.receiveShadow = true; q.userData.soort = 'brug'; W.G.water.add(q); } if (K.P.length) { const q = new THREE.Mesh(maakGeo(K.P, K.N, { color: [K.C, 3] }), M.opbouw); q.castShadow = q.receiveShadow = true; q.userData.soort = 'brug'; q.userData.eigen = M.opbouw; W.G.water.add(q); }
  klok.push(`bruggen ${nr}, pijlers ${np}, leuningen ${nl}${uit.length ? ', ' + uit.join(', ') : ''}`);
}
/* De foto van een hoog brugdek ligt ook op de grond eronder: daar de strook ernaast gespiegeld neerleggen */
function brugWeg(g, bron, k) {
  if (!W.brugDek) return; const R = W.R, V = 2, m = Math.ceil(2 * R / V), M2 = new Uint8Array(m * m), pt = (i, j) => [-R + (i + .5) * V, R - (j + .5) * V], l = []; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const [x, y] = pt(i, j); if (W.brugBij(x, y, 2.6) !== null) { M2[j * m + i] = 1; l.push([i, j]); } }
  const kp = 1024, kl = document.createElement('canvas'); kl.width = kl.height = kp; const kg = kl.getContext('2d', { willReadFrequently: true }); kg.drawImage(bron, 0, 0, kp, kp); const kd = kg.getImageData(0, 0, kp, kp).data, licht = (x, y) => { const o = (clamp((R - y) / (2 * R) * kp | 0, 0, kp - 1) * kp + clamp((x + R) / (2 * R) * kp | 0, 0, kp - 1)) * 4; return kd[o] * .3 + kd[o + 1] * .55 + kd[o + 2] * .15; }, T = [];
  for (const [i, j] of l) { const [x, y] = pt(i, j), h = W.brugBij(x, y, 2.6); if (h === null || h - W.hoogteRD(x, y) < 1.6) continue; let b = null, bd = 1e9; for (let a = -14; a < 15; a++) for (let c = -14; c < 15; c++) { const d = a * a + c * c, u = i + a, v = j + c; if (d >= bd || u < 0 || v < 0 || u >= m || v >= m || M2[v * m + u]) continue; bd = d; b = [a, c]; } if (!b) continue; const d = Math.sqrt(bd), f = 2 + 2 / d, bronnen = [1, -1].map(z => pt(i + b[0] * f * z * (z < 0 ? 2.2 : 1), j + b[1] * f * z * (z < 0 ? 2.2 : 1))).filter(q => Math.max(Math.abs(q[0]), Math.abs(q[1])) < R - 3 && W.brugBij(...q, 2.6) === null); if (bronnen.length) T.push({ x, y, wm: W.waterMasker?.[celVan(x, y)], q: bronnen.map(q => ({ q, l: licht(...q), wm: W.waterMasker?.[celVan(...q)] })) }); }
  const land = T.filter(t => !t.wm); if (!land.length) return; const al = land.flatMap(t => t.q.filter(q => !q.wm).map(q => q.l)).sort((a, b) => a - b), med = al[al.length * .6 | 0] || 90, ok = q => !q.wm && q.l > med * .72 && q.l < med * 1.45, goed = []; for (const t of land) { t.b = t.q.find(ok); if (t.b) goed.push(t); }
  const w = 5, px = Math.max(8, Math.round(w * k)), st = document.createElement('canvas'); st.width = st.height = px; const sg = st.getContext('2d'); for (const t of land) { let b = t.b; if (!b) { let bd = 1e9; for (const o of goed) { const d = (o.x - t.x) ** 2 + (o.y - t.y) ** 2; if (d < bd) { bd = d; b = o.b; } } } if (!b) continue; sg.globalCompositeOperation = 'copy'; sg.drawImage(bron, (b.q[0] - w / 2 + R) * k, (R - b.q[1] - w / 2) * k, w * k, w * k, 0, 0, px, px); sg.globalCompositeOperation = 'destination-in'; const v = sg.createRadialGradient(px / 2, px / 2, px * .16, px / 2, px / 2, px / 2); v.addColorStop(0, '#000'); v.addColorStop(1, '#0000'); sg.fillStyle = v; sg.fillRect(0, 0, px, px); g.drawImage(st, (t.x - w / 2 + R) * k, (R - t.y - w / 2) * k, w * k, w * k); }
}
/* Hoogte waar je op staat: het brugdek als er een is, anders het maaiveld */
const loopRD = (x, y) => W.brugDek?.(x, y) ?? W.hoogteRD(x, y);
function bouwKaart() {                    // rustige kaart als ondergrond voor de maquette
  const px = Math.min(MAXTEX, 2048), c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'), k = px / (2 * W.R); g.fillStyle = '#eeedea'; g.fillRect(0, 0, px, px);
  const vul = (fs, kl) => { for (const f of fs) { g.fillStyle = typeof kl === 'function' ? kl(f.properties) : kl; g.beginPath(); for (const pg of polygonen(f)) for (const r of pg) { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] - W.cx + W.R) * k, (W.R - p[1] + W.cy) * k)); g.closePath(); } g.fill('evenodd'); } };
  const L = W.bgt; vul(L.onbegroeidterreindeel, '#eeedea'); vul(L.begroeidterreindeel, '#e0e4d8'); vul(L.ondersteunendwegdeel, '#e4e6de');
  vul(opVolgorde(L.wegdeel), p => /voet|trottoir|berm/.test(p.functie) ? '#e3e2df' : /fiets/.test(p.functie) ? '#dcd6d2' : /parkeer/.test(p.functie) ? '#c9cbd0' : '#d3d3d1'); vul(L.waterdeel, '#c3ced3');
  g.strokeStyle = '#a9a9a7'; g.lineWidth = .16 * k; for (const f of L.spoor) for (const l of lijnen(f)) { g.beginPath(); l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] - W.cx + W.R) * k, (W.R - p[1] + W.cy) * k)); g.stroke(); }
  W.kaartTex = tex(c); stijl();
}
/* Vinkje "Foto op straat en grond" uit: de grond getekend uit de topografie in plaats van de luchtfoto */
function strakKaart() {
  if (W.strakTex) return W.strakTex; if (!W.bgt) return null; const px = Math.min(MAXTEX, TOUCH ? 2048 : 4096), c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'), k = px / (2 * W.R), L = W.bgt; g.fillStyle = '#8f9478'; g.fillRect(0, 0, px, px);
  const pad = r => { r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + W.R) * k, (W.R - p[1]) * k)); g.closePath(); }, vul = (laag, fs) => { for (const f of fs) { g.fillStyle = bgtKleur(laag, f.properties); g.beginPath(); for (const pg of polygonen(f)) for (const r of pg) pad(lok(r)); g.fill('evenodd'); } };
  for (const laag of ['onbegroeidterreindeel', 'begroeidterreindeel', 'ondersteunendwaterdeel', 'ondersteunendwegdeel', 'wegdeel']) vul(laag, opVolgorde(L[laag] || [])); g.fillStyle = '#b3aa9d'; for (const r of W.terras || []) { g.beginPath(); pad(r); g.fill(); } vul('waterdeel', L.waterdeel); g.fillStyle = '#77736d'; for (const p of W.panden) { g.beginPath(); for (const r of p.voet) pad(lok(r)); g.fill('evenodd'); }
  W.strakTex = tex(c); W.strakTex.userData.toon = [.85, 1]; return W.strakTex;
}
/* Hoogte boven maaiveld uit de fijne hoogtemeting (0,5 m), 0 als er niets staat */
function topOp(x, y) { const f = W.df; if (!f) return 0; const i = (x + W.R) / f.s | 0, j = (W.R - y) / f.s | 0; if (i < 0 || j < 0 || i >= f.n || j >= f.n) return 0; const v = f.a[j * f.n + i]; return v === v ? v - W.hoogteRD(x, y) : 0; }
const groenOp = (x, y) => { const g = W.groen; if (!g) return null; const i = clamp((x + W.R) / (2 * W.R) * g.n | 0, 0, g.n - 1), j = clamp((W.R - y) / (2 * W.R) * g.n | 0, 0, g.n - 1), o = (j * g.n + i) * 4; return (g.d[o] - g.d[o + 1]) / (g.d[o] + g.d[o + 1] + 1); };
/* Groen volgens infrarood of volgens de gewone luchtfoto: de een mist kale struiken in de winter, de ander schaduw */
function groenKaart() { const f = W.df, im = W.fotoTex?.image; W.exg = null; if (!f || !im) return; const c = document.createElement('canvas'); c.width = c.height = f.n; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, f.n, f.n); const d = g.getImageData(0, 0, f.n, f.n).data, u = W.exg = new Float32Array(f.n * f.n); W.fkl = d; for (let i = 0; i < u.length; i++) { const a = d[i * 4], b = d[i * 4 + 1], e = d[i * 4 + 2]; u[i] = 1.5 * ((2 * b - a - e) / (a + b + e + 1) - .015); } }
const celVan = (x, y) => { const f = W.df; return clamp((W.R - y) / f.s | 0, 0, f.n - 1) * f.n + clamp((x + W.R) / f.s | 0, 0, f.n - 1); };
const groen2 = (x, y) => { const a = groenOp(x, y), b = W.exg ? W.exg[celVan(x, y)] : null; return a === null ? b : b === null ? a : Math.max(a, b); };
/* Gemiddelde kleur op de luchtfoto binnen een vierhoek, als materiaalkleur */
const ontblauw = c => { const l = c[0] * .3 + c[1] * .55 + c[2] * .15, k = clamp((c[2] / Math.max(1, c[1]) - .82) / .2, 0, 1) * .85, d = [l * 1.03, l, l * .95]; return c.map((v, i) => v + (d[i] - v) * k); };
function fotoKleur(r, l0 = 45, l1 = 205) { if (!W.fkl) return null; const l = [], xs = r.map(p => p[0]), ys = r.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), dx = Math.max(...xs) - x0, dy = Math.max(...ys) - y0; for (let i = 1; i < 9; i++) for (let j = 1; j < 9; j++) { const x = x0 + dx * i / 9, y = y0 + dy * j / 9; if (!inVeelhoek([x, y], r)) continue; const o = celVan(x, y) * 4; l.push([W.fkl[o], W.fkl[o + 1], W.fkl[o + 2]]); } if (!l.length) return null; l.sort((a, b) => a[1] - b[1]); const m = ontblauw(l[l.length * .6 | 0]), h = (m[0] + m[1] + m[2]) / 3 || 1, k = clamp(h * 1.05, l0, l1) / h; return m.map(v => clamp((h + (v - h) * .8) * k / 255, 0, 1) ** 2.2); }
const inMasker = (m, x, y) => { const i = (x + W.R) / W.step | 0, j = (W.R - y) / W.step | 0; return i >= 0 && j >= 0 && i < W.n && j < W.n && !!m?.[j * W.n + i]; };
function langsHoogte(l, stap = .5) {        // hoogste punt vlak langs een lijn, per halve meter
  const uit = []; for (let i = 0; i < l.length - 1; i++) { const [a, b] = [l[i], l[i + 1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < .05) continue; const n = Math.max(1, Math.round(d / stap)), nx = -(b[1] - a[1]) / d * .35, ny = (b[0] - a[0]) / d * .35; for (let k = 0; k < n; k++) { const t = (k + .5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; uit.push({ x, y, h: Math.max(topOp(x, y), topOp(x + nx, y + ny), topOp(x - nx, y - ny)), pand: inMasker(W.pandAlles, x, y) || inMasker(W.pandAlles, x + nx * 2.4, y + ny * 2.4) || inMasker(W.pandAlles, x - nx * 2.4, y - ny * 2.4) }); } } return uit;
}
const deelVan = (l, q) => { l.sort((a, b) => a - b); return l[Math.min(l.length - 1, l.length * q | 0)]; };
function gemetenHoogte(l, anders, min, max) { const s = langsHoogte(l).filter(e => !e.pand).map(e => e.h); if (s.length < 2) return anders; const h = deelVan(s, .55); return h >= min && h <= max ? h : anders; }
/* Schuttingen en hagen op de perceelgrens: de grens zegt waar, de hoogtemeting of er iets staat, infrarood of het groen is */
function erfgrenzen(bezet) {
  const uit = { schutting: [], haag: [] }, f = W.df; if (!f || !W.kadaster) return uit; const had = new Set(), pk = a => Math.round(a[0] * 10) + ',' + Math.round(a[1] * 10), weg = masker(W.bgt.wegdeel.flatMap(polygonen).map(pg => pg.map(lok)), W.n, W.R);
  for (const ring of W.kadaster.features.flatMap(q => polygonen(q).flat().map(lok))) for (let i = 0; i < ring.length - 1; i++) { const a = ring[i], b = ring[i + 1], ka = pk(a), kb = pk(b), sl = ka < kb ? ka + ' ' + kb : kb + ' ' + ka; if (had.has(sl)) continue; had.add(sl); if (Math.max(Math.abs(a[0]), Math.abs(a[1]), Math.abs(b[0]), Math.abs(b[1])) > W.R - 1) continue;
    const s = langsHoogte([a, b]); let k = 0; while (k < s.length) { const ok = e => e && !e.pand && e.h > .75 && e.h < 2.7 && !inMasker(weg, e.x, e.y) && !bezet(e.x, e.y); if (!ok(s[k])) { k++; continue; } let e = k, mis = 0; while (e + 1 < s.length && (ok(s[e + 1]) || ++mis < 4)) { if (ok(s[e + 1])) mis = 0; e++; } while (!ok(s[e])) e--; if (e - k >= 5) { const deel = s.slice(k, e + 1).filter(ok), h = deelVan(deel.map(q => q.h), .5), g = deel.reduce((t, q) => t + (groen2(q.x, q.y) ?? 0), 0) / deel.length, hg = g > .1; uit[hg ? 'haag' : 'schutting'].push({ l: [[s[k].x, s[k].y], [s[e].x, s[e].y]], h: hg ? h : clamp(h, 1, 2.2), b: hg ? .7 : 0 }); } k = e + 1; } }
  return uit;
}
/* Struiken: alles tussen 0,45 en 2,4 m dat groen is of volgens de topografie beplanting is */
const STRUIK = (() => { const g = boomGeo(0, 77, 15), p = g.attributes.position, P = [], N = [], T = [], C = [], n = g.attributes.normal, u = g.attributes.uv, c = g.attributes.color, I = g.index.array; for (let i = 36 * 0; i < I.length; i++) { const v = I[i]; if (v < 24) continue; const kern = v < 264 ? .62 : 1.15; P.push(p.getX(v) * kern, Math.max(-.05, (p.getY(v) - .28) * (v < 264 ? 1.05 : 1.35)), p.getZ(v) * kern); N.push(n.getX(v), n.getY(v), n.getZ(v)); T.push(u.getX(v), u.getY(v)); C.push(c.getX(v), c.getY(v), c.getZ(v)); } return maakGeo(P, N, { uv: [T, 2], color: [C, 3], aK: [P.slice(), 3] }); })();
function bouwStruiken(bezet, lijst, op) {
  const { R, n } = W, weg = masker([...W.bgt.wegdeel, ...W.bgt.waterdeel, ...W.bgt.overbruggingsdeel, ...W.bgt.overigbouwwerk].flatMap(polygonen).map(pg => pg.map(lok)), n, R), plant = masker(W.bgt.begroeidterreindeel.filter(q => !/planten|bodembedek|rozen/i.test(q.properties.plus_fysiek_voorkomen || '') && /struik|heester|houtwal|bosplantsoen/i.test(q.properties.fysiek_voorkomen + ' ' + (q.properties.plus_fysiek_voorkomen || ''))).flatMap(polygonen).map(pg => pg.map(lok)), n, R), r = rnd(21), st = 1.05;
  const l = lijst.map(q => ({ ...q, h: q.h * (.94 + r() * .12) })), vak = new Set(l.map(q => Math.round(q.x / 1.2) + '|' + Math.round(q.y / 1.2)));
  for (let y = -R + .6; y < R; y += st) for (let x = -R + .6; x < R; x += st) { if (!inMasker(plant, x, y) || inMasker(weg, x, y) || bezet(x, y) || op?.[celVan(x, y)] || vak.has(Math.round(x / 1.2) + '|' + Math.round(y / 1.2)) || [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]].some(([a, b]) => inMasker(W.pandAlles, x + a, y + b)) || topOp(x, y) > 2.4 || r() > .7) continue; l.push({ x: x + (r() - .5) * .5, y: y + (r() - .5) * .5, h: .55 + r() * .45, r: .62, g: .2 }); }
  const s2 = .75; for (const q of W.bgt.begroeidterreindeel) if (niveau(q) >= 0 && /planten|bodembedek|rozen/i.test(q.properties.plus_fysiek_voorkomen || '')) for (const pg of polygonen(q)) { const rs = pg.map(r => dicht(lok(r))), xs = rs[0].map(p => p[0]), ys = rs[0].map(p => p[1]), erin = (x, y) => inVeelhoek([x, y], rs[0]) && !rs.slice(1).some(g => inVeelhoek([x, y], g)), m = .42; for (let y = Math.max(-R, Math.min(...ys)) + m; y < Math.min(R, Math.max(...ys)); y += s2) for (let x = Math.max(-R, Math.min(...xs)) + m; x < Math.min(R, Math.max(...xs)); x += s2) { const u = x + (r() - .5) * .4, v = y + (r() - .5) * .4; if ([[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].every(([a, b]) => erin(u + a, v + b)) && !bezet(u, v) && !op?.[celVan(u, v)] && !inMasker(W.pandAlles, u, v) && topOp(u, v) < 1.2) l.push({ x: u, y: v, h: .3 + r() * .2, r: .36, g: .2 }); } }     // plantvak in openbaar groen
  const max = TOUCH ? 3000 : 11000, deel = Math.max(1, l.length / max), k = []; for (let i = 0; i < l.length; i += deel) k.push(l[i | 0]); if (!k.length) return 0; const m = new THREE.InstancedMesh(STRUIK, M.blad, k.length), D = new THREE.Object3D(), kl = new THREE.Color(), br = 1.12 * Math.min(1.6, Math.sqrt(deel));
  k.forEach((q, i) => { D.position.set(q.x, W.hoogteRD(q.x, q.y) - W.nul, -q.y); D.scale.set(br * q.r * (.9 + r() * .3), q.h, br * q.r * (.9 + r() * .3)); D.rotation.y = r() * 6.28; D.updateMatrix(); m.setMatrixAt(i, D.matrix); const kaal = q.g < .04; kl.setHSL(kaal ? .13 + r() * .06 : .22 + r() * .09, (kaal ? .14 : .2) + r() * .14, .17 + r() * .1); m.setColorAt(i, kl); }); m.castShadow = m.receiveShadow = true; m.userData.deelGeo = true; m.computeBoundingSphere(); W.G.boom.add(m); return k.length;
}
/* Welke kant op ligt de dichtstbijzijnde rijweg (draaiing om de y-as, +x wijst naar de weg) */
function naarWeg(x, y) { const m = W.wegMasker; if (!m) return x * 7; for (let d = .5; d < 14; d += .75) for (let k = 0; k < 16; k++) { const a = k / 16 * 6.2832; if (inMasker(m, x + Math.cos(a) * d, y + Math.sin(a) * d)) return a; } return x * 7; }
/* Exacte lijnen uit de BGT: randen tussen rijbaan, parkeervak, stoep, fietspad, groen en erf; parkeervakken en putten */
const BGTVLAK = ['onbegroeidterreindeel', 'begroeidterreindeel', 'ondersteunendwaterdeel', 'waterdeel', 'ondersteunendwegdeel', 'wegdeel'];
function bouwLijnen() {
  const t1 = performance.now();
  const { R, nul } = W, n = Math.min(2400, Math.round(R * 8)), k = n / (2 * R), ras = new Uint8Array(n * n), op = (x, y) => { const i = (x + R) * k | 0, j = (R - y) * k | 0; return i >= 0 && j >= 0 && i < n && j < n ? ras[j * n + i] : 0; };
  const al = BGTVLAK.flatMap(laag => (W.bgt[laag] || []).filter(f => niveau(f) >= 0).map(f => ({ k: klasse(laag, f.properties), hoog: niveau(f) > 0, park: /parkeervlak/.test(f.properties.functie || ''), pg: polygonen(f).map(pg => pg.map(r => rondje(dicht(lok(r))))) })));
  for (const hoog of [true, false]) for (let c = 1; c <= WATER; c++) { const l = al.filter(q => q.k === c && q.hoog === hoog); if (!l.length) continue; const m = masker(l.flatMap(q => q.pg), n, R); for (let i = 0; i < m.length; i++) if (m[i]) ras[i] = c; }
  const lijn = strook => { const P = [], I = []; for (const { l, b, h, hoog } of strook) {
    const q = []; l.forEach((p, i) => { if (i) { const a = l[i - 1], d = Math.hypot(p[0] - a[0], p[1] - a[1]); if (d < .02) return; const s = Math.ceil(d / 2); for (let t = 1; t < s; t++) q.push([a[0] + (p[0] - a[0]) * t / s, a[1] + (p[1] - a[1]) * t / s]); } q.push(p); }); if (q.length < 2) continue;
    const ri = q.slice(1).map((p, i) => { const d = Math.hypot(p[0] - q[i][0], p[1] - q[i][1]) || 1; return [-(p[1] - q[i][1]) / d, (p[0] - q[i][0]) / d]; }), z = hoog ? loopRD : W.hoogteRD, o = P.length / 3, w = h > 0 ? 4 : 2;
    q.forEach((p, i) => { const u = ri[i - 1] || ri[0], v = ri[i] || ri.at(-1), d = Math.max(.35, 1 + u[0] * v[0] + u[1] * v[1]), nx = (u[0] + v[0]) / d * b / 2, ny = (u[1] + v[1]) / d * b / 2, y = z(...p) - nul + .015 + h; if (w === 4) P.push(p[0] + nx, y - h - .12, -p[1] - ny); P.push(p[0] + nx, y, -p[1] - ny, p[0] - nx, y, -p[1] + ny); if (w === 4) P.push(p[0] - nx, y - h - .12, -p[1] + ny); });
    for (let i = 0; i < q.length - 1; i++) for (let e = 0; e < w - 1; e++) { const a = o + i * w + e; I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
  } if (!P.length) return null; let g = maakGeo(P, null, {}, I); if (strook.some(q => q.h)) g = g.toNonIndexed(); g.computeVertexNormals(); return g; };
  const zet = (g, mat, soort) => { if (!g) return; const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.userData.eigen = mat; m.userData.lijn = soort; W.G.lijn.add(m); };
  const rand = zoekRanden(al.map(q => ({ k: q.k, hoog: q.hoog, ringen: q.pg.flat() })), op, R, Math.max(.28, 1.1 / k)).map(q => ({ l: q.l, hoog: q.hoog, ...q.soort }));
  zet(lijn(rand.filter(q => !q.h)), M.lijn, 'rand'); zet(lijn(rand.filter(q => q.h)), M.lijn, 'rand');
  let np = 0; const vl = []; for (const q of al) if (q.park) for (const pg of q.pg) { const m = pg[0].reduce((a, p) => [a[0] + p[0] / pg[0].length, a[1] + p[1] / pg[0].length], [0, 0]); if (Math.max(...m.map(Math.abs)) > R) continue; const v = pg.length === 1 && vakken(pg[0]); if (!v) continue; np += v.n; for (const l of v.lijnen) if (l.every(p => Math.max(...p.map(Math.abs)) < R - .3)) vl.push({ l, b: .1, h: 0, hoog: q.hoog }); } zet(lijn(vl), M.vak, 'vak');
  { const l = al.filter(q => q.park && !q.hoog).map(q => q.pg[0]?.[0]).filter(r => r?.length > 2 && r.some(p => Math.max(...p.map(Math.abs)) < R)), g = vakGrenzen(l).filter(q => q.every(p => Math.max(...p.map(Math.abs)) < R - .3)); zet(lijn(g.map(l => ({ l, b: .1, h: 0 }))), M.vak, 'rand'); W.vakGrens = g.length; }
  const putten = (W.bgt.put || []).filter(f => f.geometry.type === 'Point' && niveau(f) >= 0).map(f => ({ p: lok([f.geometry.coordinates])[0], kolk: /kolk/.test(`${f.properties.type || ''} ${f.properties.plus_type || ''}`) })).filter(q => Math.max(...q.p.map(Math.abs)) < R && !inMasker(W.pandAlles, ...q.p));
  for (const [kolk, geo] of [[true, new THREE.PlaneGeometry(.42, .3)], [false, new THREE.CircleGeometry(.31, 14)]]) { const l = putten.filter(q => q.kolk === kolk); if (!l.length) continue; const D = new THREE.Object3D(), m = new THREE.InstancedMesh(geo.rotateX(-Math.PI / 2), M.put, l.length); l.forEach((q, i) => { D.position.set(q.p[0], W.hoogteRD(...q.p) - nul + .02, -q.p[1]); D.updateMatrix(); m.setMatrixAt(i, D.matrix); }); m.receiveShadow = true; m.userData.eigen = M.put; m.userData.lijn = 'put'; m.computeBoundingSphere(); W.G.lijn.add(m); }
  W.lijnTel = { randen: rand.length, vakgrenzen: W.vakGrens, parkeervakken: np, putten: putten.length }; klok.push(`straatlijnen ${JSON.stringify(W.lijnTel)} in ${Math.round(performance.now() - t1)} ms`); stijl();
}
/* Wat ligt hier volgens de BGT? Het maaiveld gaat voor een brug of tunnel */
function bgtHier(x, y) {
  let best = null; for (const laag of BGTVLAK) for (const f of W.bgt?.[laag] || []) if (niveau(f) >= 0 && (!best || niveau(f) < niveau(best.f))) for (const pg of polygonen(f)) { const r = pg.map(q => rondje(dicht(lok(q)))); if (inVeelhoek([x, y], r[0]) && !r.slice(1).some(g => inVeelhoek([x, y], g))) best = { laag, f, r }; }
  if (!best) return []; const v = /parkeervlak/.test(best.f.properties.functie || '') && best.r.length === 1 ? vakken(best.r[0]) : null, opp = Math.abs(opp2(best.r[0])); return [['Soort grond', bgtNaam(best.laag, best.f.properties)], ['Oppervlakte van dit vlak', nl(opp) + ' m²'], ['Parkeerplaatsen', v?.n > 1 ? `ongeveer ${v.n} (geschat uit de maat)` : null]];
}
/* Soort bestrating per plek voor de grondshader: rood klinkers, groen tegels, blauw gras */
function vlakSoorten() {
  const R = W.R, px = TOUCH ? 1024 : 2048, k = px / (2 * R), c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, px, px); const vul = (fs, kl) => { g.fillStyle = kl; for (const f of fs) for (const pg of polygonen(f)) { g.beginPath(); for (const r of pg) { lok(r).forEach((p, i) => g[i ? 'lineTo' : 'moveTo']((p[0] + R) * k, (R - p[1]) * k)); g.closePath(); } g.fill('evenodd'); } }, L = W.bgt, open = f => /open verhard/.test(f.properties.fysiek_voorkomen || ''), voet = f => /voet/.test(f.properties.functie || '');
  vul(L.begroeidterreindeel.filter(f => /gras|groen/.test(f.properties.fysiek_voorkomen || '')), '#00f'); vul(L.ondersteunendwegdeel.filter(f => /groen/.test(f.properties.fysiek_voorkomen || '')), '#00f'); vul(L.wegdeel, '#000'); vul(L.wegdeel.filter(f => open(f) && !voet(f)), '#f00'); vul(L.wegdeel.filter(f => open(f) && voet(f)), '#0f0'); vul(L.onbegroeidterreindeel.filter(open), '#0f0');
  W.vlakTex?.dispose(); W.vlakTex = new THREE.CanvasTexture(c); W.vlakTex.generateMipmaps = false; W.vlakTex.minFilter = THREE.LinearFilter; U.vlak.value = W.vlakTex; U.dakR.value = R; W.voetMasker = masker(L.wegdeel.filter(f => /voetgangersgebied/.test(f.properties.functie || '')).flatMap(polygonen).map(pg => pg.map(lok)), W.n, R); W.wegMasker = masker(L.wegdeel.filter(rijweg).flatMap(polygonen).map(pg => pg.map(lok)), W.n, R);
}
/* Stoepranden waar rijbaan of parkeervak aan een stoep grenst */
function stoepranden() {
  const R = W.R, n = Math.min(2400, Math.round(R * 8)), k = n / (2 * R), vm = masker(W.bgt.wegdeel.filter(f => /voetpad/.test(f.properties.functie || '') && !/trap/.test(f.properties.functie)).flatMap(polygonen).map(pg => pg.map(lok)), n, R), op = (x, y) => { const i = (x + R) * k | 0, j = (R - y) * k | 0; return i >= 0 && j >= 0 && i < n && j < n && vm[j * n + i]; }, uit = [];
  for (const f of W.bgt.wegdeel) if (rijweg(f) && !/voetgangersgebied|woonerf/.test(f.properties.functie || '')) for (const ring of polygonen(f).flat().map(q => { const r = rondje(dicht(lok(q))); return [...r, r[0]]; })) { let deel = []; const klaar = () => { if (deel.length > 1) uit.push({ l: deel, h: .075 }); deel = []; }; for (let i = 0; i < ring.length - 1; i++) { const [a, b] = [ring[i], ring[i + 1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < .02) continue; const s = Math.max(1, Math.round(d / 2)), nx = -(b[1] - a[1]) / d * .4, ny = (b[0] - a[0]) / d * .4; for (let q = 0; q < s; q++) { const p0 = [a[0] + (b[0] - a[0]) * q / s, a[1] + (b[1] - a[1]) * q / s], p1 = [a[0] + (b[0] - a[0]) * (q + 1) / s, a[1] + (b[1] - a[1]) * (q + 1) / s], mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2; if (op(mx + nx, my + ny) || op(mx - nx, my - ny)) { if (!deel.length) deel.push(p0); deel.push(p1); } else klaar(); } } klaar(); }
  return uit;
}
/* ---- kerktorens: romp en spits uit de ruwe hoogtemeting, in plaats van het afgekapte model ---- */
/* Bij een groot gebied is het hoogteraster grover dan een spits breed is: dan per kerk een eigen stukje op 0,5 m ophalen */
async function kerkMeting(nog) {
  if (!W.df || W.df.s < .55) return; const { cx, cy } = W, l = W.panden.filter(p => p.kader && !p.weg && p.kader[2] - p.kader[0] < 130 && p.kader[3] - p.kader[1] < 130 && (p.st === 3 && (p.opp > 120 || p.H > 14) || p.opp < 330 && p.opp > 16 && p.H > 16 && p.H > Math.sqrt(p.opp) * 1.5)).slice(0, 14);
  await Promise.all(l.map(async p => { const mx = Math.round(p.kader[0] + p.kader[2]) / 2, my = Math.round(p.kader[1] + p.kader[3]) / 2, h = Math.ceil(Math.max(p.kader[2] - p.kader[0], p.kader[3] - p.kader[1]) / 2) + 2, n = h * 4; try { const a = await hoogteraster('dsm_05m', cx + mx - h, cy + my - h, cx + mx + h, cy + my + h, n); if (nog()) p.fijn = { a, n, s: .5, x: mx - h, y: my + h }; } catch (e) { console.warn('kerk', e.message); } }));
}
/* Panden naast een hoge toren kregen in 3DBAG soms een stuk van die toren mee: terug tot de hoogte van hun eigen dak */
function knipBuren(toren, x, y, r) {
  const { nul } = W; let n = 0; for (const q of W.panden) { if (q === toren || q.weg || q.vorm || !q.kader || BEKENDE[q.id] || /toren|molen|schoorsteen/.test(q.soort) || x < q.kader[0] - r || x > q.kader[2] + r || y < q.kader[1] - r || y > q.kader[3] + r) continue; const b = W.batches[q.bi], g = q.grond - nul, D = b.dak.geometry.attributes.position.array, l = []; let tot = 0, top = 0;
    for (let i = q.dak[0]; i < q.dak[0] + q.dak[1]; i += 3) { const o = i * 3, opp = Math.abs((D[o + 3] - D[o]) * (D[o + 8] - D[o + 2]) - (D[o + 6] - D[o]) * (D[o + 5] - D[o + 2])) / 2, h = Math.max(D[o + 1], D[o + 4], D[o + 7]) - g; if (opp < .01) continue; l.push([h, opp]); tot += opp; top = Math.max(top, h); } if (!l.length) continue; l.sort((a, b) => a[0] - b[0]); let s = 0, h = l[0][0]; for (const e of l) { s += e[1]; if (s >= tot * .5) { h = e[0]; break; } } if (h > 25 && q.opp < 400) h = l[0][0]; if (h > 25 && h > Math.sqrt(q.opp) * 4) h = 4; h = Math.max(3, h); if (top < h * 1.7 + 6) continue;
    const m = g + h + 1.5; for (const [k, rg] of [['muur', q.muur], ['dak', q.dak]]) { const G = b[k].geometry.attributes, A = G.position.array; for (let i = rg[0]; i < rg[0] + rg[1]; i++) { if (A[i * 3 + 1] > m) { if (k === 'muur' && G.aW) G.aW.array[i * 4 + 1] -= A[i * 3 + 1] - m; A[i * 3 + 1] = m; } if (k === 'muur' && G.aW && G.aW.array[i * 4 + 3] > h + 1.5) G.aW.array[i * 4 + 3] = h + 1.5; } G.position.needsUpdate = true; if (G.aW) G.aW.needsUpdate = true; } q.H = h + 1.5; if (q.dr) q.dr = q.dr.filter(e => e[2] < h + 2 && e[5] < h + 2); n++; } return n;
}
/* Panden tegen een bekend gebouw aan: metingen van die toren horen daar niet bij */
const naastBekend = (x, y) => W.panden.some(q => BEKENDE[q.id] && !q.weg && q.kader && x > q.kader[0] - 3 && x < q.kader[2] + 3 && y > q.kader[1] - 3 && y < q.kader[3] + 3);
/* Ronde hoektoren: cirkel passen op het stuk omtrek van het pand om de gemeten plek. Geeft [x, y, r] of null */
function torenCirkel(p, m, r0) {
  let c = [...m, r0 * 1.15]; const P = []; for (let i = 0; i < p.rr.length; i++) { const a = p.rr[i], b = p.rr[(i + 1) % p.rr.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(l / .4)); if (l > r0 * 1.6) continue; for (let j = 0; j < k; j++) P.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); }
  let q = []; for (let t = 0; t < 6; t++) { const tol = [1.6, 1.2, .9, .6, .5, .45][t]; q = P.filter(a => Math.abs(Math.hypot(a[0] - c[0], a[1] - c[1]) - c[2]) < tol); if (q.length < 14) return null; let sx = 0, sy = 0; for (const a of q) { sx += a[0]; sy += a[1]; } sx /= q.length; sy /= q.length; let uu = 0, uv = 0, vv = 0, uw = 0, vw = 0, w = 0; for (const a of q) { const u = a[0] - sx, v = a[1] - sy, z = u * u + v * v; uu += u * u; uv += u * v; vv += v * v; uw += u * z; vw += v * z; w += z; } const D = uu * vv - uv * uv; if (Math.abs(D) < 1e-6) return null; const x = (uw * vv - vw * uv) / D / 2, y = (vw * uu - uw * uv) / D / 2; c = [sx + x, sy + y, Math.sqrt(x * x + y * y + w / q.length)]; if (!(c[2] < r0 * 1.7) || c[2] < r0 * .85 || Math.hypot(c[0] - m[0], c[1] - m[1]) > r0 * .8) return null; }
  const vak = new Set(q.map(a => Math.floor((Math.atan2(a[1] - c[1], a[0] - c[0]) + Math.PI) / (Math.PI / 8)))); return vak.size >= 7 ? c : null;
}
/* Rond de voet van een kerktoren: resten van de toren uit 3DBAG weghalen zonder de dakvlakken van het schip te verbuigen, en het gat dat dan overblijft dichten in het vlak van het dak ernaast */
/* Een kort stukje muur dat naast de torenhoek doorloopt sluit de kerk aan op de toren: inkorten tot de hoek in plaats van weghalen */
function muurstuk(A, o, mx, my, co, si, a, b) {
  const L = [0, 3, 6].map(k => { const dx = A[o + k] - mx, dy = -A[o + k + 2] - my; return [dx * co + dy * si, dy * co - dx * si]; }), br = i => Math.max(...L.map(q => q[i])) - Math.min(...L.map(q => q[i])), i = br(0) > br(1) ? 0 : 1, half = i ? b : a; if (br(i) < .1) return false;
  const op = L.some(q => q[i] > half + .1), neer = L.some(q => q[i] < -half - .1); if (op === neer) return false; const s = op ? 1 : -1;
  L.forEach((q, j) => { if (q[i] * s < half - .05) q[i] = s * (half - .05); A[o + j * 3] = mx + q[0] * co - q[1] * si; A[o + j * 3 + 2] = -(my + q[0] * si + q[1] * co); }); return true;
}
function torenVoet(p, bin, cellen, st, g0, m, r) {
  const Z = 1.7, b = W.batches[p.bi], dak = b.dak.geometry.attributes, muur = b.muur.geometry.attributes, vak = new Map(); for (const c of cellen) if (c.h === c.h && !bin(c.x, -c.y, .55) && Math.hypot(c.x - m[0], c.y - m[1]) < r * 1.5 + 9) vak.set(Math.floor(c.x / st) + '|' + Math.floor(c.y / st), c.h);
  const gemeten = (x, y, d, q) => { const l = [], n = Math.ceil(d / st), i0 = Math.floor(x / st), j0 = Math.floor(y / st); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const v = vak.get(i0 + i + '|' + (j0 + j)); if (v !== undefined) l.push(v); } l.sort((a, b) => a - b); return l.length ? g0 + l[Math.min(l.length - 1, l.length * q | 0)] : null; };
  const A = dak.position.array, D = muur.position.array, vlakken = [], weg = []; for (let i = p.dak[0]; i < p.dak[0] + p.dak[1]; i += 3) { const o = i * 3, V = [0, 3, 6].map(k => [A[o + k], A[o + k + 1], A[o + k + 2]]); if (V[0][1] < -40) continue; const c = [0, 1, 2].map(k => (V[0][k] + V[1][k] + V[2][k]) / 3), dicht = V.every(v => bin(v[0], v[2], Z)), naast = V.every(v => bin(v[0], v[2], 5)); if (naast) { const h = gemeten(c[0], -c[2], .8, .5); if (dicht && h === null || h !== null && c[1] > h + (dicht ? 1.3 : 2.4)) { weg.push(i); continue; } } vlakken.push(V); }
  for (const i of weg) wisVlak(dak.position, i, 3);
  for (let i = p.muur[0]; i < p.muur[0] + p.muur[1]; i += 3) { const o = i * 3; if (D[o + 1] < -40 || ![0, 3, 6].every(k => bin(D[o + k], D[o + k + 2], 5))) continue; const zone = [0, 3, 6].every(k => bin(D[o + k], D[o + k + 2], Z)); /* oude torenmuur vlak voor de nieuwe: weg */ if (zone && Math.max(...[[0, 3], [3, 6], [6, 0]].map(([j, k]) => Math.hypot(D[o + j] - D[o + k], D[o + j + 2] - D[o + k + 2]))) > r * 1.25) { wisVlak(muur.position, i, 3); continue; } let hs = [0, 3, 6].map(k => gemeten(D[o + k], -D[o + k + 2], .9, .95)); if (zone && hs.every(h => h === null)) { hs = [0, 3, 6].map(k => gemeten(D[o + k], -D[o + k + 2], 2.6, .5)); if (hs.every(h => h === null)) { wisVlak(muur.position, i, 3); continue; } } else if (!zone && hs.some(h => h === null)) continue; const hm = Math.max(...hs.map(h => h ?? -1e9)); const yt = Math.max(D[o + 1], D[o + 4], D[o + 7]), over = zone ? .5 : 1.8; if (hm > -1e8 && hs.every(h => yt > (h ?? hm) + over)) [0, 3, 6].forEach((k, j) => { const h = hs[j] ?? (zone ? hm : null); if (h !== null && D[o + k + 1] > h + over) D[o + k + 1] = h; }); } muur.position.needsUpdate = true;
  // open plekken tussen toren en dak
  const vl = vlakken.map(V => { const u = V[1].map((v, k) => v - V[0][k]), w = V[2].map((v, k) => v - V[0][k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; return { V, n: n.map(v => v / l * Math.sign(n[1] || 1)), a: l }; }).filter(q => q.n[1] > .12 && q.a > .6 && q.V.some(v => bin(v[0], v[2], 7))), in3 = (x, z, V) => { const d = (a, b) => (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]), q = [d(V[0], V[1]), d(V[1], V[2]), d(V[2], V[0])]; return q.every(v => v >= -.02) || q.every(v => v <= .02); }; if (!vl.length) return;
  const e = .3, P = [], N = [], T = [], F = [], R = W.R, hg = (q, x, z) => q.V[0][1] - (q.n[0] * (x - q.V[0][0]) + q.n[2] * (z - q.V[0][2])) / q.n[1]; kleur.set(SOORT[p.soort][2]);
  for (let y = m[1] - r * 1.5 - 6; y < m[1] + r * 1.5 + 6; y += e) for (let x = m[0] - r * 1.5 - 6; x < m[0] + r * 1.5 + 6; x += e) { const X = x + e / 2, Y = y + e / 2; if (bin(X, -Y, -.35) || !bin(X, -Y, 5) || !inVeelhoek([X, Y], p.rr) || vlakken.some(V => in3(X, -Y, V))) continue; const h = gemeten(X, Y, 1, .5); if (h === null) continue; let q = null, f = 1.6; for (const v of vl) { const d = Math.abs(hg(v, X, -Y) - h) + .05 * Math.min(...v.V.map(w => Math.hypot(w[0] - X, w[2] + Y))); if (d < f) { f = d; q = v; } }
    const H = (a, b) => q ? hg(q, a, -b) : h, n = q ? q.n : [0, 1, 0]; for (const [a, b] of [[x, y], [x + e, y], [x + e, y + e], [x, y], [x + e, y + e], [x, y + e]]) { P.push(a, H(a, b), -b); N.push(...n); T.push((a + R) / (2 * R), (b + R) / (2 * R)); F.push(kleur.r, kleur.g, kleur.b); } }
  if (!P.length) return; const n = P.length / 3, k = new THREE.Mesh(maakGeo(P, N, { uv: [T, 2], aF: [F, 3], aT: [new Float32Array(n * 4), 4] }), M.dak); k.castShadow = k.receiveShadow = true; k.userData.soort = 'dak'; k.userData.toren = p; W.G.pand.add(k); (p.extra ||= []).push({ m: k, s: 0, c: n });
}
function bouwTorens() {
  const f = W.df; if (!f) return; const { R, nul } = W, tel = [], kerken = W.panden.filter(p => p.st === 3 && p.kader && !/^(klokkentoren|toren)$/.test(p.soort));
  // een toren staat vaak als los pand in de BAG: smal, hoog, zonder adres en tegen een kerk aan
  for (const p of W.panden) { if (!p.kader || p.vorm || SOORT[p.soort][1] === 6 || p.soort === 'molen' || p.st === 3 && p.opp > 260 && !/^(klokkentoren|toren)$/.test(p.soort) || p.opp > 420 || p.opp < 9) continue; const top = /^(klokkentoren|toren)$/.test(p.soort); if (p.opp < 16 && !top || p.opp > 330 && !top) continue; const naam = `${p.osm?.building || ''} ${/toren|kerk|klok/i.test(p.osm?.name || '') ? p.osm?.man_made || '' : ''}`, slank = p.H / Math.sqrt(p.opp), k = kerken.find(k => k !== p && p.rr.some(q => q[0] > k.kader[0] - 2 && q[0] < k.kader[2] + 2 && q[1] > k.kader[1] - 2 && q[1] < k.kader[3] + 2 && (inVeelhoek(q, k.rr) || k.rr.some((a, i) => { const b = k.rr[(i + 1) % k.rr.length], ex = b[0] - a[0], ey = b[1] - a[1], t = clamp(((q[0] - a[0]) * ex + (q[1] - a[1]) * ey) / (ex * ex + ey * ey || 1), 0, 1); return Math.hypot(q[0] - a[0] - ex * t, q[1] - a[1] - ey * t) < 1.5; })))); if (top) { p.los = k || p; continue; } if ((k || /tower|campanile/.test(naam)) && (W.vbo?.get(p.id)?.length || 0) <= (slank > 2.4 ? 1 : 0) && p.H > 13 && slank > 1.5) { p.los = k || p; p.st = 3; p.soort = 'kerk'; p.bron = 'vorm en ligging'; } }
  for (const p of W.panden) {
    const kerk = p.st === 3 || p.soort === 'kasteel', uur = /^(kerk|klokkentoren)$/.test(p.soort); if (p.weg || p.vorm || BEKENDE[p.id] || SOORT[p.soort][1] === 6 || p.soort === 'molen' || !p.kader || !(p.rr?.length > 2) || !kerk && (p.opp > 260 || p.H < 6) || p.opp < 9) continue; const cellen = [], [x0, y0, x1, y1] = p.kader, F = p.fijn || (p.los && p.los.fijn && p.fijn) || { a: f.a, n: f.n, s: f.s, x: -R, y: R }, st = F.s; if ((x1 - x0) * (y1 - y0) > 12000) continue; let top = -1e9;
    for (let j = Math.floor((F.y - y1) / st); j <= (F.y - y0) / st; j++) for (let i = Math.floor((x0 - F.x) / st); i <= (x1 - F.x) / st; i++) { const x = F.x + (i + .5) * st, y = F.y - (j + .5) * st; if (i < 0 || j < 0 || i >= F.n || j >= F.n || !inVeelhoek([x, y], p.rr)) continue; const v = F.a[j * F.n + i], h = v === v && !naastBekend(x, y) ? v - p.grond : NaN; if (h > top) top = h; cellen.push({ x, y, h, i, j: -j }); }
    if (!kerk && (top < p.H + 6 || top < 18 || top < Math.sqrt(p.opp) * 2.4)) continue; let lang = 0, as = [1, 0]; p.rr.forEach((a, i) => { const b = p.rr[(i + 1) % p.rr.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > lang) { lang = d; as = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; } });
    if (p.los) { const hc = cellen.filter(c => c.h > top * .55); let mn = 1e9; if (hc.length > 20) for (let g = 0; g < 90; g += 2.5) { const c = Math.cos(g * Math.PI / 180), s = Math.sin(g * Math.PI / 180), U = hc.map(q => q.x * c + q.y * s).sort((a, b) => a - b), V = hc.map(q => q.y * c - q.x * s).sort((a, b) => a - b), k = hc.length * .03 | 0, o = (U.at(-1 - k) - U[k]) * (V.at(-1 - k) - V[k]); if (o < mn) { mn = o; as = [c, s]; } } }
    const l = vindTorens({ cellen, as, opp: p.opp, kerk, los: !!p.los, stap: st }).filter(t => { if (Math.max(Math.abs(t.mid[0]), Math.abs(t.mid[1])) + Math.max(t.A, t.B) * .7 > R - 1) return false; if (p.los) return t.ht > 10; const g = t.cel.reduce((a, c) => a + (groen2(c.x, c.y) ?? 0), 0) / t.cel.length; if (g > .17 && !t.slank) return false; const fout = [], md = []; for (const c of t.cel) { const h = dakHoogte(p, c.x, c.y), d = h === null ? null : h + nul - p.grond; if (d !== null) md.push(d); if (c.h === c.h) fout.push(d === null ? 9 : Math.abs(d - c.h)); } fout.sort((a, b) => a - b); if (kerk && t.soort === 'toren' && !t.slank && t.ht > Math.max(t.A, t.B) * 2.2 && t.mid && fout.length > 12) return true; return t.soort === 'ruiter' || !md.length || fout[fout.length >> 1] > 1 || Math.abs(t.ht - Math.max(...md)) > 1.8; });
    // staat er op de kaart een toren op deze plek die nog niet gevonden is? Dan alleen daar zoeken, met de maat van de kaart
    if (kerk && !p.los) for (const h of W.torenHint || []) { if (!inVeelhoek(h.mid, p.rr) || l.some(t => t.soort === 'toren' && Math.hypot(t.mid[0] - h.mid[0], t.mid[1] - h.mid[1]) < Math.max(t.A, t.B) * .8 + 1)) continue; const c = cellen.filter(q => inVeelhoek([q.x, q.y], h.r)).map(({ x, y, h, i, j }) => ({ x, y, h, i, j })), t = vindTorens({ cellen: c, as, opp: 60, kerk, los: true, stap: st }).filter(t => t.soort === 'toren').sort((a, b) => b.ht - a.ht)[0]; if (t && t.ht > 8 && t.ht > (l.schip || 0) * .8) { t.slank = false; t.hint = true; l.push(t); } }
    if (!l.length) continue;
    // een traptorentje tegen de toren of een steunbeer is geen dakruiter: die staat midden op het dak
    for (let i = l.length - 1; i >= 0; i--) { const t = l[i]; if (t.soort !== 'ruiter') continue; const v = dakHoogte(p, ...t.mid), bij = l.some(q => q.soort === 'toren' && Math.hypot(q.mid[0] - t.mid[0], q.mid[1] - t.mid[1]) < Math.max(q.A, q.B) * .72 + 2.5), rand = Math.min(...p.rr.map((a, j) => { const b = p.rr[(j + 1) % p.rr.length], ex = b[0] - a[0], ey = b[1] - a[1], k = clamp(((t.mid[0] - a[0]) * ex + (t.mid[1] - a[1]) * ey) / (ex * ex + ey * ey || 1), 0, 1); return Math.hypot(t.mid[0] - a[0] - ex * k, t.mid[1] - a[1] - ey * k); })); if (bij || rand < 1.2 || v !== null && t.ht - (v + nul - p.grond) > 22) l.splice(i, 1); } if (!l.length) continue;
    const slot = p.soort === 'kasteel' && p.st !== 1.4; const schip = l.schip ?? 0, K = kleurBouw(), g0 = p.grond - nul, muur = W.batches[p.bi].muur.geometry.attributes, dak = W.batches[p.bi].dak.geometry.attributes.position, bron = p.los || p, kl = [0, 1, 2].map(i => W.batches[bron.bi].muur.geometry.attributes.color.array[bron.muur[0] * 3 + i]), era = Math.max(0, Math.floor((muur.aS.array[p.muur[0] * 4 + 1] || 0) / 10)), seed = muur.aS.array[p.muur[0] * 4 + 2] || .5, lmT = (p.stof || p.los?.stof)?.toren, stof = lmT ? STOFDEEL[lmT[1]] || 0 : (bron.stof ? STOFDEEL[bron.stof.muur?.[1]] || 0 : bron.steen || 0), lmM = p.stof?.midden, tk = lmT && !p.eigenKleur ? LIN(lmT[0]) : kl, mc = [], mp = [], mn = [], mw = [], ms = []; p.toren = [];
    for (const t of l) {
      if (slot && t.soort === 'toren') { const c = torenCirkel(p, t.mid, Math.sqrt(t.A * t.B) / 2); if (c) { t.mid = [c[0], c[1]]; t.A = t.B = c[2] * 2; t.cirkel = true; } }
      const [mx, my] = t.mid, co = as[0], si = as[1], a = t.A / 2, b = t.B / 2, pt = (u, v) => [mx + u * co - v * si, my + u * si + v * co], lm = p.stof || p.los?.stof || {}, lei = lm.spits ? LIN(...lm.spits) : LIN(['#3d434a', '#41474b', '#4a4d4f'][h01(mx, my) * 3 | 0], STOF.lei), lood = LIN('#8d9193', STOF.zink), steen = LIN('#b9b0a0', STOF.natuursteen), lant = lm.lantaarn ? LIN(...lm.lantaarn) : TINT(steen, .8), donker = LIN('#16181a'), ring = (ru, rv, h, vier) => Array.from({ length: 8 }, (_, i) => { const w = i / 8 * 6.28319 + .3927, c = Math.cos(w), s = Math.sin(w), m = vier ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 1.04, [x, y] = pt(c * m * ru, s * m * rv); return [x, h, -y]; });
      const spits = (lv, k0) => { for (let i = 0; i < lv.length - 1; i++) for (let j = 0; j < 8; j++) { const n = (j + 1) % 8, k = lv[i + 1].wand ? lant : k0, c = TINT(k, .94 + .1 * h01(j, i + mx)); K.v4(lv[i][j], lv[i][n], lv[i + 1][n], lv[i + 1][j], c); } };
      if (t.soort === 'ruiter') { const voet = (dakHoogte(p, mx, my) ?? g0 + schip) - .6, tp = g0 + t.ht, bh = voet + .6 + (tp - voet - .6) * .42; K.blok(mx, my, t.A, t.B, voet, bh, lood, co, si); for (const s of [-1, 1]) { K.blok(...pt(s * (a + .01), 0), .03, t.B * .5, bh - (bh - voet) * .5, bh - .2, donker, co, si); K.blok(...pt(0, s * (b + .01)), t.A * .5, .03, bh - (bh - voet) * .5, bh - .2, donker, co, si); } spits([ring(a * 1.18, b * 1.18, bh, true), ring(a * .5, b * .5, bh + (tp - bh) * .35), ring(.04, .04, tp)], lei); K.blok(mx, my, .05, .05, tp - .1, tp + .8, donker, co, si); p.toren.push(t); continue; }
      const hb = g0 + t.hb, ht = g0 + t.ht, mid = lmM && !p.eigenKleur && Math.hypot(mx - p.stof.x + W.cx, my - p.stof.y + W.cy) < 28;
      // restanten van het afgekapte model opruimen: vlakken in de toren weg, uitsteeksels ernaast tot schiphoogte terug
      const bin = (x, z, m) => { const dx = x - mx, dy = -z - my; return t.cirkel ? dx * dx + dy * dy < (a + m) ** 2 : Math.abs(dx * co + dy * si) < a + m && Math.abs(dy * co - dx * si) < b + m; };
      let naast = 1e9; if (slot) { const v = []; for (let w = 0; w < 48; w++) for (const e of [2.5, 3.5, 4.5]) { const c = Math.cos(w / 48 * 6.2832), s = Math.sin(w / 48 * 6.2832), x = mx + c * (Math.max(a, b) + e), y = my + s * (Math.max(a, b) + e); if (!inVeelhoek([x, y], p.rr)) continue; const h = meetHoogte(x, y, p); if (h === h) v.push(h - nul); } v.sort((a, b) => a - b); if (v.length > 5) naast = Math.min(v[v.length * .85 | 0] + .6, hb - .4); else naast = g0 + t.hb * .6; }
      for (const [at, rg] of [[muur.position, p.muur], [dak, p.dak]]) { const A = at.array; if (t.cirkel) for (let i = rg[0]; i < rg[0] + rg[1]; i += 3) {
          // korte stukjes op de torenrand schuiven naar binnen; een lange muur loopt in zijn eigen richting door tot in de toren
          const V = [0, 3, 6].map(k => { const o = i * 3 + k, dx = A[o] - mx, dy = -A[o + 2] - my; return { o, dx, dy, d: Math.hypot(dx, dy) }; }), ver = V.reduce((q, v) => v.d > q.d ? v : q), lang = ver.d > a + 2; if (lang && A === dak.array) continue; for (const v of V) { if (v.d <= a - .3 || v.d >= a + (lang ? 1.3 : .85)) continue; if (!lang) { A[v.o] = mx + v.dx / v.d * (a - .3); A[v.o + 2] = -(my + v.dy / v.d * (a - .3)); continue; } const ex = v.dx - ver.dx, ey = v.dy - ver.dy, l = Math.hypot(ex, ey); if (l < 1) continue; for (const e of [.8, 1.4, 2]) { const x = v.dx + ex / l * e, y = v.dy + ey / l * e; if (Math.hypot(x, y) < a - .1) { A[v.o] = mx + x; A[v.o + 2] = -(my + y); break; } } } }
        if (naast < 1e8) for (let i = rg[0]; i < rg[0] + rg[1]; i += 3) { const o = i * 3, heel3 = [0, 3, 6].every(k => bin(A[o + k], A[o + k + 2], 3)); for (const k of [0, 3, 6]) if (A[o + k + 1] > naast && (heel3 || bin(A[o + k], A[o + k + 2], .6))) A[o + k + 1] = naast; } const aansluit = at === muur.position && !p.los && !t.slank && !t.cirkel && !slot; for (let i = rg[0]; i < rg[0] + rg[1]; i += 3) { const o = i * 3; if (aansluit && [0, 3, 6].every(k => bin(A[o + k], A[o + k + 2], .8)) && muurstuk(A, o, mx, my, co, si, a, b)) continue; if (p.los || t.slank && t.cel.length * st * st > p.opp * .6 || [0, 3, 6].every(k => bin(A[o + k], A[o + k + 2], t.cirkel ? .12 : slot ? .3 : .8))) { wisVlak(at, i, 3); continue; } } at.needsUpdate = true; }
      if (!p.los && !slot && !t.slank) torenVoet(p, bin, cellen, st, g0, [mx, my], Math.max(a, b));
      // het kerkmodel ernaast heeft vaak een scherf van de toren meegekregen: terug tot de hoogte van het schip
      if (p.los && p.los !== p) { const k = p.los, kb = W.batches[k.bi], kh = []; for (let y = k.kader[1]; y < k.kader[3]; y += 1.5) for (let x = k.kader[0]; x < k.kader[2]; x += 1.5) if (inVeelhoek([x, y], k.rr) && !bin(x, -y, 5)) { const i = Math.floor((x + R) / f.s), j = Math.floor((R - y) / f.s), v = f.a[j * f.n + i]; if (v === v && i >= 0 && i < f.n) kh.push(v); } kh.sort((a, b) => a - b); if (kh.length > 20) { const mh = kh[kh.length * .97 | 0] - nul; for (const [at, rg] of [[kb.muur.geometry.attributes.position, k.muur], [kb.dak.geometry.attributes.position, k.dak]]) { const A = at.array; for (let i = rg[0]; i < rg[0] + rg[1]; i += 3) { const o = i * 3; if ([0, 3, 6].every(j => bin(A[o + j], A[o + j + 2], .3))) { wisVlak(at, i, 3); continue; } for (const j of [0, 3, 6]) if (A[o + j + 1] > mh + .8 && bin(A[o + j], A[o + j + 2], 6)) A[o + j + 1] = mh; } at.needsUpdate = true; } if (k.dr) k.dr = k.dr.filter(q => ![[0, 1, 2], [3, 4, 5]].some(j => q[j[2]] > mh - g0 + .8 && bin(q[j[0]], -q[j[1]], 6))); } }
      if (p.dr) p.dr = p.dr.filter(q => !p.los && ![[0, 1, 2], [3, 4, 5]].some(k => bin(q[k[0]], -q[k[1]], q[k[2]] > schip + .8 && (p.los || t.slank || slot) ? 5 : .8)));
      if (slot) { (p.burcht ||= []).push({ x: mx, y: my, A: t.A, B: t.B, as, g: g0, hb: t.hb, ht: t.ht, rond: t.cirkel || t.cel.length * st * st / (t.A * t.B) < .9 }); p.toren.push(t); continue; }
      const e = .05, H4 = [[-a - e, -b - e], [a + e, -b - e], [a + e, b + e], [-a - e, b + e]].map(q => pt(...q)); H4.forEach((q, i) => { const w = H4[(i + 1) % 4], len = Math.hypot(w[0] - q[0], w[1] - q[1]), n = [(w[1] - q[1]) / len, -(w[0] - q[0]) / len]; for (const [z, h] of [[q, 0], [w, 0], [w, 1], [q, 0], [w, 1], [q, 1]]) { mp.push(z[0], h ? hb : g0 - 1.2, -z[1]); mn.push(n[0], 0, -n[1]); mw.push(z === q ? 0 : len, h ? t.hb : -1.2, len, t.hb); ms.push(0, 3 + era * 10 + (mid ? STOFDEEL[lmM[1]] || 0 : stof), seed, 0); mc.push(...(mid ? LIN(lmM[0]) : tk)); }
        // galmgaten en wijzerplaat, alleen waar de gevel boven het schip uitkomt
        const rx = (w[0] - q[0]) / len, ry = (w[1] - q[1]) / len, vr = inMasker(W.pandAlles, (q[0] + w[0]) / 2 + n[0] * 2, (q[1] + w[1]) / 2 + n[1] * 2) ? schip + .8 : 3, pl = (u, y, d) => [q[0] + rx * u + n[0] * d, g0 + y, -(q[1] + ry * u + n[1] * d)], gw = clamp(len * .16, .55, 1.25), gh = clamp((t.hb - vr) * .28, 1.2, gw * 3), y1 = t.hb - clamp(t.hb * .035, .6, 1.3); if (y1 - gh < vr) return;
        for (const u of len > 4.2 ? [len * .3, len * .7] : [len / 2]) { const boog = (r, d, k) => { const P2 = [[-r, y1 - gh - (r - gw / 2)], [r, y1 - gh - (r - gw / 2)], [r, y1 - r], [r * .62, y1 - r * .3 + .0], [0, y1 + r * .35], [-r * .62, y1 - r * .3], [-r, y1 - r]]; for (let j = 1; j < P2.length - 1; j++) K.v4(pl(u + P2[0][0], P2[0][1], d), pl(u + P2[j][0], P2[j][1], d), pl(u + P2[j + 1][0], P2[j + 1][1], d), pl(u + P2[j + 1][0], P2[j + 1][1], d), k); }; boog(gw / 2 + .16, .02, steen); boog(gw / 2, .05, donker); const ns = Math.max(3, Math.round((gh - gw * .6) / .35)); for (let j = 0; j < ns; j++) { const y = y1 - gh + .12 + j * (gh - gw * .6) / ns; K.v4(pl(u - gw / 2 + .04, y, .13), pl(u + gw / 2 - .04, y, .13), pl(u + gw / 2 - .04, y + .16, .06), pl(u - gw / 2 + .04, y + .16, .06), LIN('#4b443b')); } }
        const cr = clamp(len * .15, .55, 1.25), cy2 = y1 - gh - cr * 1.7; if (uur && t.hb > 12 && cy2 - cr > vr) { for (const [r0, d, k] of [[cr, .05, LIN('#c9a24a')], [cr * .93, .07, LIN('#1b222b')]]) for (let j = 0; j < 20; j++) { const A1 = j / 20 * 6.28319, B1 = (j + 1) / 20 * 6.28319, o = pl(len / 2, cy2, d), c = pl(len / 2 + Math.cos(A1) * r0, cy2 + Math.sin(A1) * r0, d), z = pl(len / 2 + Math.cos(B1) * r0, cy2 + Math.sin(B1) * r0, d); K.v4(o, c, z, z, k); } const goud = LIN('#d8b45a'), streep = (hoek, r0, r1, b2, d) => { const c = Math.sin(hoek), s = Math.cos(hoek), z = (r, w2) => pl(len / 2 + c * r + s * w2, cy2 + s * r - c * w2, d); K.v4(z(r0, -b2), z(r0, b2), z(r1, b2), z(r1, -b2), goud); }; for (let j = 0; j < 12; j++) streep(j / 12 * 6.28319, cr * .74, cr * .88, .035, .085); streep(5.3, -.1, cr * .5, .05, .1); streep(1.05, -.1, cr * .75, .035, .11); } });
      K.blok(mx, my, t.A + .5, t.B + .5, hb - .28, hb + .02, steen, co, si);
      if (t.plat) { for (const s of [-1, 1]) { K.blok(...pt(s * a, 0), .28, t.B + .3, hb, hb + .95, steen, co, si); K.blok(...pt(0, s * b), t.A + .3, .28, hb, hb + .95, steen, co, si); } }
      else { const steil = t.trap || (t.ht - t.hb) / Math.min(a, b) > 2.1, lv = t.trap ? [ring(Math.min(a, b) * t.prof[0][0] + .02, Math.min(a, b) * t.prof[0][0] + .02, hb + .01)] : [ring(a + .22, b + .22, hb + .02, true)];
        // achtkante lantaarn: borstwering eromheen en in elk vlak een hoge galmopening
        if (t.trap) { for (const s of [-1, 1]) { K.blok(...pt(s * a, 0), .28, t.B + .3, hb, hb + .95, steen, co, si); K.blok(...pt(0, s * b), t.A + .3, .28, hb, hb + .95, steen, co, si); } const m0 = Math.min(a, b), rr = t.prof[0][0] * m0, top = g0 + t.prof[1][1]; if (rr > 1.2 && top - hb > 3) for (let i = 0; i < 8; i++) { const w = i / 8 * 6.28319, c = Math.cos(w), s = Math.sin(w), d = rr * 1.04 * .924 + .05, br = rr * .2, P = (u, y) => { const [x, y2] = pt(c * d - s * u, s * d + c * u); return [x, y, -y2]; }, y0 = hb + (top - hb) * .2, y1 = top - (top - hb) * .18; K.v4(P(-br, y0), P(br, y0), P(br, y1), P(-br, y1), donker); K.v4(P(-br, y1), P(br, y1), P(0, y1 + br * 1.1), P(0, y1 + br * 1.1), donker); } } for (const [r, h, w] of t.prof) { const y = g0 + h; if (y > lv.at(-1)[0][1] + (t.prof.some(q => q[2]) ? .01 : .3)) { const m0 = Math.min(a, b), l = t.trap ? ring(m0 * r, m0 * r, y) : ring(a * r, b * r, y, !steil); l.wand = w; lv.push(l); } } if (steil && lv.length === 1) lv.push(ring(a * .72, b * .72, hb + (ht - hb) * .22)); lv.push(ring(.05, .05, ht, !steil)); spits(lv, lei); const goud = LIN('#b8923f'); K.blok(mx, my, .07, .07, ht - .3, ht + 1.7, donker, co, si); K.blok(mx, my, .3, .3, ht + .25, ht + .55, goud, co, si); if (p.soort === 'moskee') { for (let j = 0; j < 9; j++) { const w = .5 + j / 8 * 5.3 - 1.57; K.blok(mx + Math.sin(w) * .36, my, .14, .08, ht + 1.45 - Math.cos(w) * .36, ht + 1.57 - Math.cos(w) * .36, goud); } } else if (/^(kerk|klokkentoren)$/.test(p.soort)) K.blok(mx, my, .7, .05, ht + 1.15, ht + 1.23, donker, co, si); }
      p.toren.push(t); }
    if (mp.length) { const n = mp.length / 3, c = []; c.push(...mc); const fk = []; kleur.set(SOORT[p.soort][2]); for (let i = 0; i < n; i++) fk.push(kleur.r, kleur.g, kleur.b); const m = new THREE.Mesh(maakGeo(mp, mn, { color: [c, 3], aW: [mw, 4], aS: [ms, 4], aF: [fk, 3], aG: [new Float32Array(n * 4), 4] }), M.muur); m.castShadow = m.receiveShadow = true; m.userData.soort = 'muur'; m.userData.toren = p; W.G.pand.add(m); p.torenM = m; (p.extra ||= []).push({ m, s: 0, c: n }); }
    if (K.P.length) { const m = new THREE.Mesh(maakGeo(K.P, K.N, { color: [K.C, 3], aM: [K.stof(), 1] }), M.opbouw); m.castShadow = m.receiveShadow = true; W.G.opbouw.add(m); (p.extra ||= []).push({ m, s: 0, c: K.P.length / 3 }); }
    p.torenH = Math.max(...l.map(t => t.ht)); tel.push(`${p.osm?.name || p.id} ${l.map(t => `${t.soort}${t.cirkel ? ' rond' : ''}${t.hint ? '*' : ''} ${t.A.toFixed(1)}x${t.B.toFixed(1)} ${t.hb?.toFixed(1) ?? ''}-${t.ht.toFixed(1)}`).join(', ')}`);
  }
  if (tel.length) klok.push('torens: ' + tel.join(' | '));
}
/* ---- bijzondere gebouwen (bijzonder.js) ---- */
/* Bekende gebouwen krijgen hun eigen gevelmateriaal (LANDMARK), andere alleen als de kaart natuursteen noemt.
   Het materiaal zit achter de komma van de gevelcode: .55 natuursteen, .65 tufsteen, .75 baksteen met banden, .45 en .36 hetzelfde met paleisramen */
const STOFDEEL = { [STOF.natuursteen]: .55, [STOF.tufsteen]: .65, [STOF.speklaag]: .75 };
function zetStof() {
  const uit = []; for (const p of W.panden) {
    if (p.weg || BEKENDE[p.id]) continue; const m = p.osm?.['building:material'], steen = p.st === 3 && (/^(stone|sandstone|limestone)$/.test(m) ? .55 : m === 'tuff' ? .65 : 0), lm = LANDMARK.find(l => { const x = l.x - W.cx, y = l.y - W.cy; return Math.hypot(p.mid[0] - x, p.mid[1] - y) < 120 && (l.toren && p.los && Math.hypot(p.mid[0] - x, p.mid[1] - y) < 45 || p.opp > (l.min || 200) && p.rr?.length > 2 && inVeelhoek([x, y], p.rr)); });
    if (!lm && !steen) continue; const [k, s] = lm?.muur || [], d = lm ? STOFDEEL[s] || 0 : steen; if (lm) { p.stof = lm; uit.push(lm.naam); } p.steen = d; const g = W.batches[p.bi].muur.geometry.attributes, S4 = g.aS.array; if (k) kleur.set(k); for (let i = p.muur[0]; i < p.muur[0] + p.muur[1]; i++) { const c = S4[i * 4 + 1]; if (c === 6) continue; const h = Math.floor(c), f = c - h; const paleis = f > .3 && f < .5 || lm?.paleis; if (paleis) S4[i * 4 + 1] = h - h % 10 + 1 + (d === .55 ? .45 : d === .75 ? .36 : .4); else if (d && f < .1 && (h % 10 < 3.5 || h % 10 === 7)) S4[i * 4 + 1] = h + d; if (k) g.color.array.set([kleur.r, kleur.g, kleur.b], i * 3); } g.aS.needsUpdate = g.color.needsUpdate = true; }
  return uit.length ? 'materiaal: ' + uit.join(', ') : '';
}
/* Kasteel: dikke muren met weinig, kleine kruisvensters (1.25). Paleis of landhuis: hoge schuiframen op een rij (1.4) */
const stijlVan = (p, soort) => soort === 'parkeren' ? 6.1 : soort !== 'kasteel' ? SOORT[soort][1] : /paleis|landhuis|huis ten/i.test(`${p.type10 || ''} ${p.naam || ''} ${p.osm?.name || ''} ${p.osm?.building || ''}`) && !/kasteel|slot\b/i.test(p.naam || '') || !p.burcht && (p.at.oorspronkelijkbouwjaar || 0) >= 1680 && !/kasteel|slot\b|burcht/i.test(`${p.naam || ''} ${p.osm?.name || ''}`) ? 1.4 : 1.25;
const oudSlot = p => p.soort === 'kasteel' && p.st === 1.25 && (p.at.oorspronkelijkbouwjaar || 1500) < 1700;   // oude, met de hand gevormde steen: grijsbruin
function zetSoort(p, soort, bron) {
  p.bron = bron; if (p.soort === soort && p.st === stijlVan(p, soort)) return; if (p.soort === soort && soort !== 'kasteel') return; const oud = p.st; p.soort = soort; const st = p.st = stijlVan(p, soort), b = W.batches[p.bi], g = b.muur.geometry.attributes, S4 = g.aS.array, [s, c] = p.muur, nieuw = st === 3 && oud !== 3 && !osmKleur(p.osm) && !p.eigenKleur ? gevelKleur(p, rnd(Number(p.id.slice(-8)) || 1)) : oudSlot(p) && !osmKleur(p.osm) && !p.eigenKleur ? gevelKleur(p, rnd(Number(p.id.slice(-8)) || 1)) : null; kleur.set(SOORT[soort][2]); const f = [kleur.r, kleur.g, kleur.b];
  for (let i = s; i < s + c; i++) { g.aF.array.set(f, i * 3); if (S4[i * 4 + 1] === 6) continue; const era = Math.floor(S4[i * 4 + 1] / 10); S4[i * 4 + 1] = st + 10 * (st === 6 ? Math.max(1, era) : era); S4[i * 4 + 3] = (st === 3 ? .7 : st === 4 ? .55 : st === 1.25 ? .55 : 1) * (S4[i * 4] > 1.2 ? .75 : 1); if (nieuw) g.color.array.set(nieuw, i * 3); } for (const k of ['aS', 'aF', 'color']) g[k].needsUpdate = true;
  const d = b.dak.geometry.attributes.aF; for (let i = p.dak[0]; i < p.dak[0] + p.dak[1]; i++) d.array.set(f, i * 3); d.needsUpdate = true;
}
function herkenBijzonder() {
  if (!W.top) return;
  // losse tribunes rond een veld: samen een stadion, met de omhullende als omtrek
  { const l = W.top.vlak.filter(t => soortVan(t.type)?.soort === 'stadion' && !t.gaten.length), dichtbij = (a, b) => a.r.some(p => b.r.some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 25)), klaar = new Set(); for (const t of l) { if (klaar.has(t)) continue; const g = [t]; klaar.add(t); for (let i = 0; i < g.length; i++) for (const q of l) if (!klaar.has(q) && dichtbij(g[i], q)) { g.push(q); klaar.add(q); } const pt = g.flatMap(q => q.r).sort((a, b) => a[0] - b[0] || a[1] - b[1]), half = P => { const h = []; for (const p of P) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(p); } return h.slice(0, -1); }, om = [...half(pt), ...half([...pt].reverse())]; for (const q of g) q.om = om; } } const L = W.panden.filter(p => !p.weg && p.rr?.length > 2); W.torenHint = W.top.vlak.filter(t => /toren/.test(t.type) && !/huizenblok|kerk|water|vuur|licht/.test(t.type) && Math.abs(opp2(t.r)) < 420).map(t => ({ r: t.r, mid: t.r.reduce((a, q) => [a[0] + q[0] / t.r.length, a[1] + q[1] / t.r.length], [0, 0]) })); for (const p of L) { const g = W.gebruik?.get(p.id), alle = [p.osm || {}, ...p.zaken.map(z => z.t)]; p.info = { doel: g?.d || new Set(), woon: (g?.d.has('woon') && g.n) || 0, kerk: alle.some(t => t.amenity === 'place_of_worship' || /church|chapel|mosque|synagogue/.test(t.building || '')), horeca: p.soort === 'horeca' || alle.some(t => /cafe|restaurant|bar|pub/.test(t.amenity || '')) }; }
  const tel = [], zeker = new Set(['bijgebouw', 'overig', 'bedrijf', 'publiek', 'sport', 'kantoor', 'school', 'zorg', 'station', 'kas']);
  for (const [p, t] of kiesPanden(W.top.vlak.filter(t => !Object.values(BEKENDE).some(b => b.naam === t.naam && b.soort !== soortVan(t.type).soort)), L)) { if (BEKENDE[p.id]) continue; let s = t.soort; const lager = /^(sport|station|zorg|school|publiek|kas)$/.test(s); if (lager && (!zeker.has(p.soort) || p.bron === 'BAG' && s !== 'station')) continue; if (s === 'toren' && (p.info.woon > 1 || (W.gebruik?.get(p.id)?.n || 0) > 2 || p.opp > 420)) continue; if (s === 'kerk' && p.H < 3) continue; if (s === 'parkeren' && (p.info.woon > 3 || (W.gebruik?.get(p.id)?.n || 0) > 8)) continue;          // woningen of kantoren boven op een garage
     if (/^(moskee|synagoge)$/.test(p.soort) && s === 'kerk') s = p.soort; p.top = t.top; p.type10 = t.type; if (t.naam && !(t.blok && /universiteit|school/i.test(t.naam))) p.naam = t.naam; if (/^(kerk|moskee|synagoge)$/.test(s)) p.leer = t.leer; zetSoort(p, s, 'TOP10NL'); tel.push(`${s} ${t.naam || p.id}`); }
  for (const p of L) { const b = BEKENDE[p.id]; if (b) { p.naam = b.naam; zetSoort(p, b.soort, 'vaste lijst'); p.open = b.open; } delete p.info; }
  // onder en in een stadion lopen soms wegen op een brug: die horen niet dwars door het veld
  W.stadions = L.filter(p => p.soort === 'stadion' && p.top).map(p => p.top.om || p.top.r); if (W.stadions.length) W.bgt.overbruggingsdeel = W.bgt.overbruggingsdeel.filter(f => !polygonen(f).some(pg => { const l = dicht(lok(pg[0])); let q = 0; l.forEach((a, i) => { const b = l[(i + 1) % l.length], k = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6); for (let j = 0; j < k; j++) if (W.stadions.some(r => inVeelhoek([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k], r))) q++; }); return q > 3; }));
  if (L.some(p => p.open)) { W.pandMasker = masker(W.panden.filter(p => !p.weg && !p.open).map(p => p.voet.map(lok)), W.n, W.R); schaduwGrond(); }
  klok.push('bijzonder: ' + (tel.join(', ') || 'niets'));
}
/* Hoogte boven zeeniveau op de fijnste kaart die er is */
function meetHoogte(x, y, p) { for (const F of [p?.fijn, W.df && { a: W.df.a, n: W.df.n, s: W.df.s, x: -W.R, y: W.R }]) { if (!F) continue; const i = Math.floor((x - F.x) / F.s), j = Math.floor((F.y - y) / F.s); if (i < 0 || j < 0 || i >= F.n || j >= F.n) continue; const v = F.a[j * F.n + i]; if (v === v) return v; } return NaN; }
function wisPand(p) { for (const [k, r] of [['muur', p.muur], ['dak', p.dak]]) wisVlak(W.batches[p.bi][k].geometry.attributes.position, ...r); for (const e of p.extra || []) wisVlak(e.m.geometry.attributes.position, e.s, e.c); p.extra = []; p.torenM = null; p.dr = []; p.gev = []; p.gg = []; p.goot = []; p.voor = null; p.vorm = true; }
function bouwBijzonder() {
  const { nul, R } = W, tel = [], hang = (K, p, groep = 'opbouw') => { if (!K.P.length) return null; const m = new THREE.Mesh(maakGeo(K.P, K.N, { color: [K.C, 3], aM: [K.stof(), 1] }), M.opbouw); m.castShadow = m.receiveShadow = true; if (p) { m.userData.toren = p; (p.extra ||= []).push({ m, s: 0, c: K.P.length / 3 }); } W.G[groep].add(m); return m; }, grond = (x, y) => W.hoogteRD(clamp(x, -R, R), clamp(y, -R, R)) - nul;
  const piek = (x, y, r, p, g) => { const l = []; for (let a = -r; a <= r; a += .5) for (let b = -r; b <= r; b += .5) if (a * a + b * b <= r * r) { const v = meetHoogte(x + a, y + b, p); if (v === v) l.push([v - nul - g, x + a, y + b, Math.hypot(a, b)]); } return l.sort((a, b) => a[0] - b[0]); };
  // bekende gebouwen
  for (const p of W.panden) { const b = BEKENDE[p.id]; if (!b || p.weg) continue; heel(b.naam, () => { const K = kleurBouw(); b.bouw(K, { x: b.x - W.cx, y: b.y - W.cy, g: p.grond - nul }); wisPand(p); if (!b.open) { const n = knipBuren(p, b.x - W.cx, b.y - W.cy, 32); if (n) klok.push(`buurpanden geknipt bij ${b.naam}: ${n}`); } hang(K, p); p.vormH = b.h; p.geschat = 'Met de hand nagebouwd; details zijn benaderd'; tel.push(b.naam); }); }
  // losse torens, molens en schoorstenen: een pand, of alleen een punt op de kaart
  const maak = { watertoren, vuurtoren, schoorsteen, molen, windturbine, zendmast }, vast = { watertoren: 32, vuurtoren: 25, schoorsteen: 30, molen: 16, windturbine: 80, zendmast: 35 }, straal = { watertoren: 4.5, vuurtoren: 3.2, schoorsteen: 1.6, molen: 4.4, windturbine: 2, zendmast: 1.5 };
  const zet = (soort, x, y, r, p, o = {}) => { if (Math.max(Math.abs(x), Math.abs(y)) > R - 1) return false; const g = p ? p.grond - nul : grond(x, y), l = piek(x, y, Math.max(r, soort === 'zendmast' ? 3 : 1.5), p, g), t = l.length ? l[Math.min(l.length - 1, Math.floor(l.length * (soort === 'molen' ? .93 : .985)))][0] : NaN, goed = t > vast[soort] * .3, h = goed ? t : p && p.H > vast[soort] * .3 ? p.H : vast[soort], rand = l.filter(q => q[3] > r * .72 && q[3] < r * .95 && q[0] > h * .5).map(q => q[0]).sort((a, b) => a - b), K = kleurBouw(); let voet = g; if (soort === 'zendmast') { const q = W.panden.find(q => !q.weg && q.rr?.length > 2 && inVeelhoek([x, y], q.rr)), d = q && dakHoogte(q, x, y); if (d !== null && d !== undefined) voet = d; } maak[soort](K, { x, y, r, g: voet, h: Math.max(3, h - (voet - g)), goot: rand.length > 5 ? rand[rand.length >> 1] : 0, jaar: p?.at.oorspronkelijkbouwjaar, type: o.type, naam: `${o.naam || ''} ${p?.osm?.name || ''}`, kleur: p?.osm?.['building:colour']?.match(/^#[0-9a-f]{6}$/i)?.[0] }); hang(K, p); if (p) { p.vormH = h; p.geschat = { molen: 'Kap, wieken en ramen', watertoren: 'Vorm van de schacht en ramen', vuurtoren: 'Lichthuis, omgang en ramen', schoorsteen: 'Verloop naar boven' }[soort] + (goed || p.H > vast[soort] * .3 ? '' : ', en de hoogte'); } tel.push(`${soort} ${o.naam || ''} r${r.toFixed(1)} h${h.toFixed(1)}${goed ? '' : '?'}`); return true; };
  for (const p of W.panden) { if (p.weg || p.vorm || !maak[p.soort] || !(p.rr?.length > 2)) continue; heel(p.soort, () => { const g = p.grond - nul, al = []; for (let x = p.kader[0]; x <= p.kader[2]; x += .5) for (let y = p.kader[1]; y <= p.kader[3]; y += .5) if (inVeelhoek([x, y], p.rr)) { const v = meetHoogte(x, y, p); if (v === v) al.push([v - nul - g, x, y]); } const top = al.length ? al.map(q => q[0]).sort((a, b) => a - b)[Math.floor(al.length * .97)] : 0, hoog = al.filter(q => q[0] > top * .62), X = hoog.map(q => q[1]).sort((a, b) => a - b), Y = hoog.map(q => q[2]).sort((a, b) => a - b), deel = hoog.length / Math.max(1, al.length), compact = Math.min(p.kader[2] - p.kader[0], p.kader[3] - p.kader[1]) / Math.max(p.kader[2] - p.kader[0], p.kader[3] - p.kader[1]) > .62, alleen = compact && (p.opp < 200 || p.opp < 330 && (deel > .5 || !al.length)), mid = alleen || hoog.length < 8 ? [(p.kader[0] + p.kader[2]) / 2, (p.kader[1] + p.kader[3]) / 2] : [X[X.length >> 1], Y[Y.length >> 1]], r = alleen ? Math.sqrt(p.opp / Math.PI) : hoog.length >= 8 ? clamp(Math.sqrt(hoog.length * .25 / Math.PI), 1, 9) : straal[p.soort];
      if (alleen) wisPand(p); else for (const [k, rg] of [['muur', p.muur], ['dak', p.dak]]) { const at = W.batches[p.bi][k].geometry.attributes.position, A = at.array; for (let i = rg[0]; i < rg[0] + rg[1]; i += 3) { const o = i * 3; if ([0, 3, 6].every(j => Math.hypot(A[o + j] - mid[0], -A[o + j + 2] - mid[1]) < r + 1.2)) wisVlak(at, i, 3); } } if (!alleen) { const l = al.filter(q => Math.hypot(q[1] - mid[0], q[2] - mid[1]) > r + 2 && q[0] > 1.5).map(q => q[0]).sort((a, b) => a - b), top2 = l.length > 8 ? l[Math.floor(l.length * .8)] + 1 : 0; if (top2 && top2 < top * .75) for (const [k, rg] of [['muur', p.muur], ['dak', p.dak]]) { const at = W.batches[p.bi][k].geometry.attributes.position, A = at.array; for (let i = rg[0]; i < rg[0] + rg[1]; i++) if (A[i * 3 + 1] > g + top2 && Math.hypot(A[i * 3] - mid[0], -A[i * 3 + 2] - mid[1]) < r + 14) A[i * 3 + 1] = g + top2; at.needsUpdate = true; } } zet(p.soort, ...mid, r, p, { type: p.type10, naam: p.naam }); }); }
  const staat = []; for (const t of [...W.top?.vlak || []].sort((a, b) => Math.abs(opp2(b.r)) - Math.abs(opp2(a.r)))) { const s = soortVan(t.type); if (!s || s.blok || !maak[s.soort] || W.panden.some(p => p.top === t)) continue; const X = t.r.map(q => q[0]), Y = t.r.map(q => q[1]), m = [(Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2]; if (staat.some(q => q[0] === s.soort && Math.hypot(q[1] - m[0], q[2] - m[1]) < 9)) continue; staat.push([s.soort, ...m]); heel(s.soort, () => zet(s.soort, (Math.min(...X) + Math.max(...X)) / 2, (Math.min(...Y) + Math.max(...Y)) / 2, clamp(Math.sqrt(Math.abs(opp2(t.r)) / Math.PI), .8, 7), null, t)); }
  for (const t of W.top?.punt || []) { const s = t.type === 'zendmast' ? 'zendmast' : soortVan(t.type)?.soort; if (!maak[s] || W.panden.some(p => p.soort === s && Math.hypot(p.mid[0] - t.p[0], p.mid[1] - t.p[1]) < 15)) continue; heel(s, () => zet(s, ...t.p, straal[s], null, t)); }
  // stadions: het veld is het gat in de omtrek van TOP10NL
  for (const p of W.panden) { if (p.weg || p.vorm || p.soort !== 'stadion') continue; heel('stadion', () => { const t = p.top || W.top?.vlak.find(t => soortVan(t.type)?.soort === 'stadion' && inVeelhoek(p.mid, t.r)), buiten = t?.om || t?.r, v = t?.gaten.filter(g => Math.abs(opp2(g)) > 3500).sort((a, b) => Math.abs(opp2(b)) - Math.abs(opp2(a)))[0] || t && zoekVeld(buiten, (x, y) => meetHoogte(x, y, p) - nul, p.grond - nul); if (!v) return; const h = []; for (let i = 0; i < v.length; i++) for (let j = 1; j < 8; j++) { const m = v.reduce((a, q) => [a[0] + q[0] / v.length, a[1] + q[1] / v.length], [0, 0]), z = meetHoogte(m[0] + (v[i][0] - m[0]) * j / 9, m[1] + (v[i][1] - m[1]) * j / 9); if (z === z) h.push(z - nul); } h.sort((a, b) => a - b); const g0 = p.grond - nul, dicht = h.length > 9 && h[h.length >> 1] > g0 + 25, g = h.length > 9 && !dicht ? h[h.length * .8 | 0] : g0, K = kleurBouw(), dP = [], dN = [], dT = [];
      const dak = (a, b, c, d) => { for (const [i, j, k] of [[a, b, c], [a, c, d]]) { const u = j.map((q, m) => q - i[m]), w = k.map((q, m) => q - i[m]); let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n); if (l < 1e-6) continue; n = n.map(q => q / l * (n[1] < 0 ? -1 : 1)); for (const q of n[1] >= 0 && u[2] * w[0] - u[0] * w[2] < 0 ? [i, k, j] : [i, j, k]) { dP.push(...q); dN.push(...n); dT.push((q[0] + R) / (2 * R), (R - q[2]) / (2 * R)); } } };
      const plaats = () => { const n = dP.length / 3, f = []; if (!n) return; kleur.set(SOORT.stadion[2]); for (let i = 0; i < n; i++) f.push(kleur.r, kleur.g, kleur.b); const m = new THREE.Mesh(maakGeo(dP, dN, { uv: [dT, 2], aF: [f, 3], aT: [new Float32Array(n * 4), 4] }), M.dak); m.castShadow = m.receiveShadow = true; m.userData.soort = 'dak'; m.userData.toren = p; W.G.pand.add(m); (p.extra ||= []).push({ m, s: 0, c: n }); };
      // dicht dak zonder bekend veld: 3DBAG klopt aan de buitenkant, alleen het gat boven het veld krijgt het gemeten dak
      if (dicht && !t.gaten.length) { const st = 1.25, X = buiten.map(q => q[0]), Y = buiten.map(q => q[1]), x0 = Math.min(...X), y0 = Math.min(...Y), nx = Math.ceil((Math.max(...X) - x0) / st), ny = Math.ceil((Math.max(...Y) - y0) / st), leeg = new Uint8Array(nx * ny); let gat = 0, top = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + .5) * st, y = y0 + (j + .5) * st; if (inVeelhoek([x, y], buiten) && dakHoogte(p, x, y) === null) { leeg[j * nx + i] = 1; gat++; } }
        if (gat < nx * ny * .5) {
          // hoogte per vakje: alleen metingen op het dak zelf (glas laat de laser door), uit het gat en niet van de daken ernaast
          const hc = new Float32Array(nx * ny).fill(NaN), hk = new Map(), is = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && leeg[j * nx + i] === 1; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (is(i, j)) { let l = []; for (const e of [1, 3, 5, 8]) { l = []; for (let b = -e; b <= e; b++) for (let a = -e; a <= e; a++) if (is(i + a, j + b)) { const z = meetHoogte(x0 + (i + a + .5) * st, y0 + (j + b + .5) * st, p) - nul; if (z > g0 + p.H * .6) l.push(z); } if (l.length > 3) break; } l.sort((a, b) => a - b); if (l.length) hc[j * nx + i] = l[l.length >> 1]; }
          const hh = (i, j) => { const k = j * 9999 + i; if (!hk.has(k)) { let s = 0, n = 0; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) if (is(i + a, j + b)) { const v = hc[(j + b) * nx + i + a]; if (v === v) { s += v; n++; } } hk.set(k, n ? s / n : NaN); } return hk.get(k); }, pt = (a, b, h) => [x0 + a * st, h, -(y0 + b * st)];
          for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (!is(i, j)) continue; const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => pt(a, b, hh(a, b))); if (c.some(q => !(q[1] > g0 + 10))) continue; for (const q of c) top = Math.max(top, q[1]); dak(...c);
            for (const [a, b, e, f] of [[-1, 0, 3, 0], [1, 0, 1, 2], [0, -1, 0, 1], [0, 1, 2, 3]]) if (!is(i + a, j + b)) { const v = (dakHoogte(p, x0 + (i + a + .5) * st, y0 + (j + b + .5) * st) ?? g0 + 12) - .5; if (v < c[e][1] || v < c[f][1]) K.v4([c[e][0], Math.min(v, c[e][1]), c[e][2]], [c[f][0], Math.min(v, c[f][1]), c[f][2]], c[f], c[e], LIN('#aab6bd')); } } hang(K, p); plaats(); p.vormH = Math.max(p.H, top - g0); p.geschat = 'Ramen in de gevel'; tel.push(`stadion ${p.naam || ''} dak dicht, gat ${Math.round(gat * st * st)} m2 gevuld`); return; } }
      const u = stadion(K, { veld: v, buiten, g, g0, hoogte: (x, y) => meetHoogte(x, y, p) - nul, stoel: { 'De Kuip': '#8d2f2b', 'Johan Cruijff Arena': '#a83228', 'Philips Stadion': '#a83228' }[p.naam] }, dak); for (const q of W.panden) if (q === p || !q.weg && q.rr?.length > 2 && [q.mid, ...q.rr].filter(e => inVeelhoek(e, buiten)).length > q.rr.length * .8) wisPand(q); hang(K, p);
      plaats();
      p.vormH = u.top - g0; p.geschat = 'Rijen, stoelkleur, gevel en lijnen op het veld'; tel.push(`stadion ${p.naam || ''} veld ${u.L.toFixed(0)}x${u.B.toFixed(0)} hoog ${p.vormH.toFixed(0)}${u.dicht ? ' dak dicht' : ''}`); }); }
  // kerken: steunberen tussen de ramen en een kruis op de topgevel; parkeergarages: open verdiepingen
  const K = kleurBouw(), reeks = [], steen = LIN('#a89c88'), zwart = LIN('#17191b'), hek = LIN('#9a9d9c');
  for (const p of W.panden) { if (p.weg || p.vorm || p.los || !/^(kerk|kasteel)$/.test(p.soort)) continue; const s0 = K.P.length / 3, jaar = p.at.oorspronkelijkbouwjaar || 1970, at = W.batches[p.bi].muur.geometry.attributes; heel('kerkdetails', () => { let kruis = 0;
    if (p.soort === 'kasteel') { if (p.burcht && p.st === 1.4 && stijlVan(p, 'kasteel') === 1.25) zetSoort(p, 'kasteel', p.bron); if (p.st !== 1.25 && !p.burcht) return; const kl = slotKleur(p, [0, 1, 2].map(j => at.color.array[p.muur[0] * 3 + j])), T = p.burcht || []; for (const t of T) kasteeltoren(K, { ...t, k: kl });
      // kantelen alleen op vrije buitenmuren met een vlakke bovenkant: een weergang of plat dak erachter, geen schuin dak en niet aan de binnenplaats
      for (const g of gevels(p)) { if (g.len < 4) continue; const e = [(g.b[0] - g.a[0]) / g.len, (g.b[1] - g.a[1]) / g.len], pt = (u, d) => [g.a[0] + e[0] * u + g.n[0] * d, g.a[1] + e[1] * u + g.n[1] * d], mid = pt(g.len / 2, 0); let hof = false; for (let d = 3; d < 45; d += 2) if (inVeelhoek(pt(g.len / 2, d), p.rr)) { hof = true; break; } if (hof) continue;
        kantelen(K, g.a, e, g.n, g.len, u => { const h = (u, d) => dakHoogte(p, ...pt(u, d)), a = h(u, -.35), wijkt = (v, m) => v !== null && Math.abs(v - a) > m; return a === null || a - g.z0 < 4 || wijkt(h(u, -1.6), .5) || wijkt(h(Math.max(.1, u - 1), -.35), .25) || wijkt(h(Math.min(g.len - .1, u + 1), -.35), .25) ? null : a; }, u => !T.some(t => Math.hypot(t.x - pt(u, 0)[0], t.y - pt(u, 0)[1]) < Math.max(t.A, t.B) * .58), kl.map(v => v * 1.08)); }
      p.steun = { i: [] }; const C = K.C, q = kl[0] / kl[1], w = kl[1] / kl[2]; for (let i = s0; i < K.P.length / 3; i++) if (Math.abs(C[i * 3] / C[i * 3 + 1] - q) < .004 && Math.abs(C[i * 3 + 1] / C[i * 3 + 2] - w) < .004) p.steun.i.push(i); return; } for (const g of gevels(p)) { if (g.blind || g.len < 5) continue; const e = [(g.b[0] - g.a[0]) / g.len, (g.b[1] - g.a[1]) / g.len], pt = (u, d) => [g.a[0] + e[0] * u + g.n[0] * d, g.a[1] + e[1] * u + g.n[1] * d], goot = at.aW.array[g.d[0].s * 4 + 3], vrij = u => !inMasker(W.pandAlles, ...pt(u, 1.6)) && !(p.toren || []).some(t => Math.hypot(t.mid[0] - pt(u, 0)[0], t.mid[1] - pt(u, 0)[1]) < Math.max(t.A || 0, t.B || 0) * .8), z0 = g.z0;
      if (jaar < 1945 && goot > 4.5 && g.len > 11 && g.H - goot < 2 && g.onder < z0 + .5) { const n = Math.max(1, Math.floor(g.len / 3.8)), kb = g.len / n; for (let i = 1; i < n; i++) { const u = clamp(i * kb, .32, g.len - .32); if (!vrij(u)) continue; const dh = dakHoogte(p, ...pt(u, -.5)), top = Math.min(goot * .8, goot - .9, dh === null ? 0 : dh - z0 - .7); if (top < 2.5) continue; const br = .6, c = [[u - br / 2, .02], [u + br / 2, .02], [u + br / 2, .62], [u - br / 2, .62]].map(q => pt(...q)), kl = steunKleur([0, 1, 2].map(j => at.color.array[p.muur[0] * 3 + j])), i0 = K.P.length / 3 + 6; if (opp2(c) < 0) c.reverse(); const diep = q => Math.abs((q[0] - g.a[0]) * g.n[0] + (q[1] - g.a[1]) * g.n[1]) > .3; K.plaat(c, c.map(q => z0 + top - (diep(q) ? .85 : 0)), top + 1, steen, kl); (p.steun ||= { i: [] }); for (let i = i0; i < K.P.length / 3; i++) p.steun.i.push(i); } }
      // topgevel: roosvenster recht onder de punt, en zonder toren een kruis erop
      let ph = -1e9, pu = 0, pn = 0; for (const d of g.d) for (let i = d.s; i < d.s + d.c; i++) { const y = at.position.array[i * 3 + 1], u = (at.position.array[i * 3] - g.a[0]) * e[0] + (-at.position.array[i * 3 + 2] - g.a[1]) * e[1]; if (y > ph + .15) { ph = y; pu = u; pn = 1; } else if (y > ph - .15) { pu = (pu * pn + u) / (pn + 1); pn++; } } const punt = ph - z0 - goot; if (punt < 2.4 || g.len < 5 || pu < 1.5 || pu > g.len - 1.5 || !vrij(pu)) continue;
      if (jaar < 1945 && punt > 3) { const ro = Math.min(1.3, punt * .17), hy = z0 + goot + punt * .36, w = (a, f, d) => { const q = pt(pu + Math.cos(a) * ro * f, d); return [q[0], hy + Math.sin(a) * ro * f, -q[1]]; }, mid = d => { const q = pt(pu, d); return [q[0], hy, -q[1]]; }; for (const [f, d, k] of [[1.2, .05, steen], [1, .08, zwart]]) for (let i = 0; i < 20; i++) K.v4(mid(d), w(i / 20 * 6.2832, f, d), w((i + 1) / 20 * 6.2832, f, d), w((i + 1) / 20 * 6.2832, f, d), k); for (let i = 0; i < 8; i++) staaf(K, w(i / 8 * 6.2832, .3, .12), w(i / 8 * 6.2832, 1, .12), .09, steen); for (let i = 0; i < 12; i++) staaf(K, w(i / 12 * 6.2832, .3, .12), w((i + 1) / 12 * 6.2832, .3, .12), .09, steen); }
      if (p.soort === 'kerk' && !p.toren?.length && !kruis) { const q = pt(pu, -.12), y = ph; kruis = 1; K.blok(...q, .12, .12, y - .1, y + 1.5, hek); K.blok(...q, .75 * Math.abs(e[0]) + .1, .75 * Math.abs(e[1]) + .1, y + .95, y + 1.07, hek); } } }); const c = K.P.length / 3 - s0; if (c) { reeks.push([p, s0, c]); p.geschat ||= p.soort === 'parkeren' ? 'Open verdiepingen' : 'Vorm van de ramen en steunberen'; } }
  const m = hang(K, null); for (const [p, s, c] of reeks) { (p.extra ||= []).push({ m, s, c }); if (p.steun) p.steun.m = m; } klok.push('vormen: ' + (tel.join(' | ') || 'geen'));
}
const slotKleur = (p, k) => oudSlot(p) ? k.map((v, i) => (v * .45 + [.17, .16, .145][i] * .55) * .9) : steunKleur(k);
const steunKleur = k => { const g = k[0] * .3 + k[1] * .55 + k[2] * .15; return k.map(v => (v * .82 + g * .18) * .84); };      // zoals de muurshader een muur op afstand kleurt
/* De toren krijgt dezelfde steenkleur als de kerk, ook als die later uit de foto's komt */
function torenKleur(p) { if (p.steun) { const a = W.batches[p.bi].muur.geometry.attributes.color.array, o = p.muur[0] * 3, k = slotKleur(p, [a[o], a[o + 1], a[o + 2]]), c = p.steun.m.geometry.attributes.color; for (const i of p.steun.i) c.setXYZ(i, ...k); c.needsUpdate = true; } if (!p.torenM) return; const c = W.batches[(p.eigenKleur ? p : p.los || p).bi].muur.geometry.attributes.color.array, o = (p.eigenKleur ? p : p.los || p).muur[0] * 3, a = p.torenM.geometry.attributes.color; for (let i = 0; i < a.count; i++) a.setXYZ(i, c[o], c[o + 1], c[o + 2]); a.needsUpdate = true; }
/* Wat boven het gemodelleerde dak uitsteekt volgens de hoogtemeting: schoorstenen, dakkapellen, liftopbouwen, installaties */
function bouwOpbouw() {
  const f = W.df; if (!f) return; const { R } = W, st = f.s, P = [], N = [], C = [], reeks = [], tel = [0, 0, 0], v3 = (a, b, c, k) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; for (const p of [a, b, c]) { P.push(...p); N.push(n[0] / l, n[1] / l, n[2] / l); C.push(...k); } }, vlak = (a, b, c, d, k) => { v3(a, b, c, k); v3(a, c, d, k); };
  const doos = (m, e, hl, hb, y0, y1, zij, boven) => { const q = (u, v, y) => [m[0] + e[0] * u - e[1] * v, y, -(m[1] + e[1] * u + e[0] * v)], h = [[-hl, -hb], [hl, -hb], [hl, hb], [-hl, hb]]; for (let i = 0; i < 4; i++) { const a = h[i], b = h[(i + 1) % 4]; vlak(q(...a, y0), q(...b, y0), q(...b, y1), q(...a, y1), zij); } vlak(q(...h[0], y1), q(...h[1], y1), q(...h[2], y1), q(...h[3], y1), boven); return q; };
  /* Een echte schoorsteen steekt alleen uit: rondom ligt het dak op zijn plek en is er geen knik naar een ander niveau */
  const losstaand = (p, m, voet, top) => { let goed = 0, n = 0; for (let k = 0; k < 12; k++) { const a = k / 12 * 6.2832, x = m[0] + Math.cos(a) * 1.35, y = m[1] + Math.sin(a) * 1.35, h = dakHoogte(p, x, y), v = f.a[clamp((R - y) / st | 0, 0, f.n - 1) * f.n + clamp((x + R) / st | 0, 0, f.n - 1)]; if (h !== null && Math.abs(h - voet) > 1.75) return false; if (h === null || v !== v) continue; n++; if (Math.abs(v - W.nul - h) < Math.min(.4, top * .5)) goed++; } return n >= 6 && goed / n >= .75; };
  const steen = [.30, .15, .10], zink = [.42, .43, .43], wit = [.72, .72, .70], glas = [.05, .06, .075], donker = [.10, .105, .11]; let t = 0;
  for (const p of W.panden) {
    if (p.weg || p.vorm || !p.kader || p.opp < 14 || p.H < 2.4 || p.st === 5 || p.st === 3 || p.soort === 'kasteel') continue; if (++t > 4000) break; const nx = Math.ceil((p.kader[2] - p.kader[0]) / st), ny = Math.ceil((p.kader[3] - p.kader[1]) / st); if (nx * ny > 60000) continue; const x0 = p.kader[0], y0 = p.kader[1], D = new Float32Array(nx * ny), had = new Uint8Array(nx * ny); let iets = false;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = x0 + (i + .5) * st, y = y0 + (j + .5) * st; if (Math.abs(x) > R - 1 || Math.abs(y) > R - 1 || ![[0, 0], [.62, 0], [-.62, 0], [0, .62], [0, -.62]].every(([a, b]) => inVeelhoek([x + a, y + b], p.rr))) continue; const v = f.a[clamp((R - y) / st | 0, 0, f.n - 1) * f.n + clamp((x + R) / st | 0, 0, f.n - 1)]; if (v !== v) continue; const h = dakHoogte(p, x, y); if (h === null) continue; const d = v - W.nul - h; if (d > .42 && d < 5) { D[j * nx + i] = d; iets = true; } }
    if (!iets) continue; let beste = 0, e = [1, 0]; p.rr.forEach((a, i) => { const b = p.rr[(i + 1) % p.rr.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > beste) { beste = d; e = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; } }); const schuin = p.at.b3_dak_type === 'slanted', s0 = P.length / 3; let n = 0; const sp = [];
    for (let q0 = 0; q0 < D.length && n < 40; q0++) { if (!D[q0] || had[q0]) continue; const c = [], sk = [q0]; had[q0] = 1; while (sk.length) { const q = sk.pop(), qx = q % nx, qy = q / nx | 0; c.push(q); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = qx + a, Y = qy + b, z = Y * nx + X; if (X >= 0 && Y >= 0 && X < nx && Y < ny && D[z] && !had[z] && Math.abs(D[z] - D[q]) < .9) { had[z] = 1; sk.push(z); } } }
      const pt = c.map(q => [x0 + (q % nx + .5) * st, y0 + ((q / nx | 0) + .5) * st, D[q]]), hs = pt.map(a => a[2]).sort((a, b) => a - b), md = hs[hs.length >> 1], mm = [0, 1].map(k => pt.reduce((a, b) => a + b[k], 0) / pt.length); if (pt.reduce((a, b) => a + (groenOp(b[0], b[1]) ?? 0), 0) / pt.length > .16 || p.toren?.some(t => Math.hypot(t.mid[0] - mm[0], t.mid[1] - mm[1]) < Math.max(t.A, t.B) / 2 + 2)) continue; let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9; for (const [x, y] of pt) { const u = (x - mm[0]) * e[0] + (y - mm[1]) * e[1], w = (y - mm[1]) * e[0] - (x - mm[0]) * e[1]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
      const hl = (u1 - u0 + st) / 2, hb = (w1 - w0 + st) / 2, uc = (u0 + u1) / 2, wc = (w0 + w1) / 2, m = [mm[0] + e[0] * uc - e[1] * wc, mm[1] + e[1] * uc + e[0] * wc], vulling = pt.length * st * st / (4 * hl * hb), voet = dakHoogte(p, ...m); if (voet === null) continue;
      if (pt.length <= 5 && hl < .9 && hb < .9) { if (hs.at(-1) < .6 || hs.at(-1) > 2.6 || pt.length < (schuin ? 1 : 2) || !losstaand(p, m, voet, hs.at(-1)) || sp.some(o => Math.hypot(o[0] - m[0], o[1] - m[1]) < 2.2) || sp.length >= 2 + p.opp / 90) continue; sp.push(m); const helt = Math.max(...[[.5, 0], [-.5, 0], [0, .5], [0, -.5]].map(([a, b]) => Math.abs((dakHoogte(p, m[0] + a, m[1] + b) ?? voet) - voet))) > .15; const van = P.length / 3, B = clamp(Math.sqrt(pt.length) * st * .42, .22, .42), top = voet + hs.at(-1); doos(m, e, B, B, voet - 1.2, top, helt && p.st !== 3 ? steen : zink, donker); if (helt) doos(m, e, B + .05, B + .05, top - .02, top + .07, [.45, .44, .42], donker); (p.pijp ||= []).push({ x: m[0], y: m[1], s: van, c: P.length / 3 - van }); n++; tel[0]++; continue; }
      if (vulling < .6 || hs[hs.length * .9 | 0] - hs[hs.length * .1 | 0] > (schuin ? 1.9 : 1)) continue;
      if (schuin) { if (pt.length < 6 || hl > 6 || hb > 6) continue; const tops = pt.map(a => dakHoogte(p, a[0], a[1]) + a[2]).sort((a, b) => a - b), top = tops[tops.length * .6 | 0], G = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => { const h = dakHoogte(p, m[0] + (e[0] * a - e[1] * b) * .8, m[1] + (e[1] * a + e[0] * b) * .8); return h === null ? 1e9 : h; }), laag = G.indexOf(Math.min(...G)); if (G[laag] > voet - .2 || top < voet + .3) continue; const o = [[1, 0], [-1, 0], [0, 1], [0, -1]][laag], q = doos(m, e, hl, hb, voet - 2.2, top, wit, zink), L = o[0] ? hl : hb, Br = (o[0] ? hb : hl) - .16, vo = dakHoogte(p, m[0] + (e[0] * o[0] - e[1] * o[1]) * L * .96, m[1] + (e[1] * o[0] + e[0] * o[1]) * L * .96) ?? voet - 1, on = Math.max(vo + .25, top - 1.35), bo = top - .16; if (bo - on > .35 && Br > .3) { const k = Math.max(1, Math.round(Br * 2 / .95)); for (let i = 0; i < k; i++) { const a = -Br + i * 2 * Br / k + .035, b = -Br + (i + 1) * 2 * Br / k - .035, Q = (w, y) => o[0] ? q(o[0] * (L + .025), w, y) : q(w, o[1] * (L + .025), y); vlak(Q(a, on), Q(b, on), Q(b, bo), Q(a, bo), glas); } } n++; tel[1]++; }
      else { const top = voet + md; doos(m, e, hl, hb, voet - .3, top, md > 1.7 ? [.38, .36, .34] : zink, [.33, .34, .34]); n++; tel[2]++; } }
    if (P.length / 3 > s0) reeks.push([p, s0, P.length / 3 - s0]);
  }
  klok.push(`schoorstenen ${tel[0]}, dakkapellen ${tel[1]}, dakopbouwen ${tel[2]}`); if (!P.length) return; const m = new THREE.Mesh(maakGeo(P, N, { color: [C, 3] }), M.opbouw); m.castShadow = m.receiveShadow = true; W.G.opbouw.add(m); W.pijpMesh = m; for (const [p, s, c] of reeks) (p.extra ||= []).push({ m, s, c });
}
/* ---- daken: zonnepanelen, dakramen, lichtkoepels en de kleur van de pannen ---- */
function dakVlakken(p) {                      // vlakken van een dak met normaal, plus hoogte en vlaknummer per 0,1 m
  const A = W.batches[p.bi].dak.geometry.attributes.position.array, [s, c] = p.dak, V = [], T = []; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, laag = 1e9;
  for (let i = s; i < s + c; i += 3) { const q = [0, 1, 2].map(k => [A[(i + k) * 3], A[(i + k) * 3 + 1], A[(i + k) * 3 + 2]]), u = q[1].map((v, k) => v - q[0][k]), w = q[2].map((v, k) => v - q[0][k]); let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n); if (l < 1e-5) continue; n = n.map(v => v / l * (n[1] < 0 ? -1 : 1)); if (n[1] < .25) continue; const d = n[0] * q[0][0] + n[1] * q[0][1] + n[2] * q[0][2]; let v = V.findIndex(v => v.n[0] * n[0] + v.n[1] * n[1] + v.n[2] * n[2] > .995 && Math.abs(v.d - d) < .3); if (v < 0) { if (V.length > 250) continue; v = V.length; V.push({ n, d, opp: 0, tri: [] }); } V[v].opp += l / 2; V[v].tri.push(i); T.push([q, v]); for (const a of q) { x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); y0 = Math.min(y0, -a[2]); y1 = Math.max(y1, -a[2]); laag = Math.min(laag, a[1]); } }
  if (!T.length) return null; x0 -= 1.6; y1 += 1.6; const w = 2 * Math.ceil((x1 + 1.6 - x0) * 5), h = 2 * Math.ceil((y1 - y0 + 1.6) * 5); if (w * h > 1.1e6) return null; const H = new Float32Array(w * h).fill(laag), id = new Uint8Array(w * h);
  for (const [q, v] of T) { const P = q.map(a => [(a[0] - x0) * 10 - .5, (y1 + a[2]) * 10 - .5, a[1]]), D = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (P[1][1] - P[0][1]); if (Math.abs(D) < 1e-6) continue; const a0 = Math.max(0, Math.ceil(Math.min(P[0][0], P[1][0], P[2][0]))), a1 = Math.min(w - 1, Math.floor(Math.max(P[0][0], P[1][0], P[2][0]))), b0 = Math.max(0, Math.ceil(Math.min(P[0][1], P[1][1], P[2][1]))), b1 = Math.min(h - 1, Math.floor(Math.max(P[0][1], P[1][1], P[2][1]))); for (let y = b0; y <= b1; y++) for (let x = a0; x <= a1; x++) { const e1 = ((x - P[0][0]) * (P[2][1] - P[0][1]) - (P[2][0] - P[0][0]) * (y - P[0][1])) / D, e2 = ((P[1][0] - P[0][0]) * (y - P[0][1]) - (x - P[0][0]) * (P[1][1] - P[0][1])) / D; if (e1 < -.001 || e2 < -.001 || e1 + e2 > 1.001) continue; const z = P[0][2] + e1 * (P[1][2] - P[0][2]) + e2 * (P[2][2] - P[0][2]), o = y * w + x; if (!id[o] || z > H[o]) { H[o] = z; id[o] = v + 1; } } }
  const w2 = w >> 1, h2 = h >> 1, m = new Uint8Array(w2 * h2); let n = 0; for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) if (id[(2 * y) * w + 2 * x] || id[(2 * y + 1) * w + 2 * x + 1]) { m[y * w2 + x] = 1; n++; } return { V, x0, y1, w, h, H, id, m, n, f: [] };
}
/* Dak recht van boven uit een (scheve) luchtfoto lezen */
function dakBeeld(D, p, b, k) { const { w, h, H, x0, y1 } = D, s = b.n / (2 * b.R), d = b.d, n = b.n, u = new Uint8ClampedArray(w * h * 3), nul = W.nul - p.grond; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x, z = Math.max(0, H[o] + nul), X = (x0 - (b.ox || 0) + (x + .5) * .1 + k[0] * z + b.R) * s - .5, Y = (b.R - y1 + (b.oy || 0) + (y + .5) * .1 - k[1] * z) * s - .5, a = X | 0, c = Y | 0; if (a < 0 || c < 0 || a >= n - 1 || c >= n - 1) return null; const fx = X - a, fy = Y - c, q = (c * n + a) * 4; for (let i = 0; i < 3; i++) u[o * 3 + i] = (d[q + i] * (1 - fx) + d[q + 4 + i] * fx) * (1 - fy) + (d[q + n * 4 + i] * (1 - fx) + d[q + n * 4 + 4 + i] * fx) * fy; } return u; }
function nokken(p, [P, N, C], V, kl) {
  if (!V.some(v => v.schuin) || p.H < 3 || p.st > 3 && p.st < 7) return; const y0 = p.grond - W.nul, M2 = new Map(), k2 = v => Math.round(v * 4), lin = a => (a / 255) ** 2.2, vol = (x, y) => W.pandAlles && inMasker(W.pandAlles, x, y);
  for (const e of p.dr) { const k = [k2((e[0] + e[3]) / 2), k2((e[1] + e[4]) / 2), k2((e[2] + e[5]) / 2)].join(); (M2.get(k) || M2.set(k, []).get(k)).push(e); }
  const b = kl.flat().sort((a, b) => b.l - a.l)[0], t = b ? pannen(b.c, b.m).map(v => lin(v) * .82) : [.10, .07, .055], wit = h01(p.mid[0], p.mid[1]) < .5, hout = p.wit || wit ? [.60, .59, .56] : [.045, .047, .05];
  const vlak = (a, b, c, d, k) => { const u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]); let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l); for (const q of [a, b, c, a, c, d]) { P.push(...q); N.push(...n); C.push(...k); } };
  for (const l of M2.values()) { const [x0, y, z0, x1, y1, z1] = l[0], len = Math.hypot(x1 - x0, y1 - y); if (len < 1) continue; const dx = (x1 - x0) / len, dy = (y1 - y) / len, q = (e, s, h) => [e ? x1 + -dy * s : x0 + -dy * s, y0 + (e ? z1 : z0) + h, -(e ? y1 + dx * s : y + dx * s)];
    if (l.length > 1 && Math.abs(z1 - z0) < .15 && z0 > p.H * .6) { vlak(q(0, 0, .1), q(0, -.15, .0), q(1, -.15, .0), q(1, 0, .1), t); vlak(q(1, 0, .1), q(1, .15, .0), q(0, .15, .0), q(0, 0, .1), t); }
    else if (l.length === 1 && Math.abs(z1 - z0) > .6 && z0 + z1 > 4.4) { const mx = (x0 + x1) / 2, my = (y + y1) / 2, A = vol(mx - dy * .7, my + dx * .7), B = vol(mx + dy * .7, my - dx * .7); if (A && B) continue; const s = A ? -1 : 1, u = (e, a, h) => q(e, a * s, h), f = [[u(0, .06, .07), u(0, .06, -.2), u(1, .06, -.2), u(1, .06, .07)], [u(0, -.05, .07), u(0, .06, .07), u(1, .06, .07), u(1, -.05, .07)]]; for (const [a, b, c, d] of f) if (s > 0) vlak(d, c, b, a, hout); else vlak(a, b, c, d, hout); } }
}
async function dakRonde(jaren, pan, nog) {
  const js = jaren.slice(0, TOUCH ? 2 : 3), { cx, cy, R } = W, lim = Math.min(R, 320), T = TOUCH ? 72 : 88, teg = new Map(), tel = { af: 0, van: 0, zon: 0, ramen: 0, koepels: 0 }, start = performance.now();
  for (const j of js) { let x = 0, y = 0, n = 0; for (const k of j.K) if (k[2] > .3) { x += k[0]; y += k[1]; n++; } j.gem = n ? [x / n, y / n, 1] : null; }
  pan.forEach(({ p }, q) => { if (Math.max(Math.abs(p.mid[0]), Math.abs(p.mid[1])) > lim || p.opp < 9 || p.st === 5) return; const a = Math.round(p.mid[0] / T), b = Math.round(p.mid[1] / T), k = a + '|' + b; let t = teg.get(k); if (!t) teg.set(k, t = { d: Math.hypot(a, b), l: [] }); t.l.push({ p, q }); tel.van++; });
  const rij = [...teg.values()].sort((a, b) => a.d - b.d), net = dakNet(TOUCH ? 3 : Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 2)));
  const haal2 = async t => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; t.d2 = []; for (const { p, q } of t.l) { if (p.weg) { tel.af++; continue; } const D = dakVlakken(p); if (!D) { tel.af++; continue; } const m = 1.5 + p.H * .4; if (D.w > 1300 || D.h > 1300) { tel.af++; continue; } x0 = Math.min(x0, D.x0 - m); x1 = Math.max(x1, D.x0 + D.w / 10 + m); y0 = Math.min(y0, D.y1 - D.h / 10 - m); y1 = Math.max(y1, D.y1 + m); t.d2.push({ p, q, D }); } if (!t.d2.length) return; const ox = (x0 + x1) / 2, oy = (y0 + y1) / 2, r = Math.ceil(Math.max(x1 - x0, y1 - y0) / 2);
    await Promise.all(js.map(async (j, i) => { let b; try { b = await haalBeeld(j.laag, cx + ox, cy + oy, r, r * 20); } catch { return; } if (!nog()) return; b.ox = ox; b.oy = oy; for (const { p, q, D } of t.d2) { const k = j.K[q][2] > .25 ? j.K[q] : j.gem || [0, 0, 0], u = dakBeeld(D, p, b, k); if (u) D.f.push({ u, m: j.m, jaar: j.jaar, i }); } })); };
  try { let straks = haal2(rij[0] || { l: [] }); for (let i = 0; i < rij.length && nog(); i++) { await straks; if (!nog()) return; straks = i + 1 < rij.length ? haal2(rij[i + 1]) : null; const l = rij[i].d2.filter(d => d.D.f.length); tel.af += rij[i].d2.length - l.length; if (l.length) await dakDetails(l, nog, net, tel); rij[i].d2 = null; meld('Daken', `${tel.af} van ${tel.van}`); } } finally { net.stop(); }
  if (nog()) { klok.push(`daken ${tel.af}, zonnepanelen ${tel.zon}, dakramen ${tel.ramen}, koepels ${tel.koepels}, ${((performance.now() - start) / 1000).toFixed(1)}s`); meld('Daken', 'klaar'); }
}
async function dakDetails(lijst, nog, net, tel) {      // lijst: {p, D} met D.f = [{u, m, jaar, i}]
  const G = { zon: [[], [], []], glas: [[], [], []], koepel: [[], [], []], rand: [[], [], []] }, reeks = []; let t0 = performance.now(); const raak = new Set();
  const doos = (g, v, u0, u1, a0, a1, h0, h1, kl) => { const [P, N, X] = G[g], om = v.n[0] * (v.e[1] * v.s[2] - v.e[2] * v.s[1]) + v.n[1] * (v.e[2] * v.s[0] - v.e[0] * v.s[2]) + v.n[2] * (v.e[0] * v.s[1] - v.e[1] * v.s[0]) < 0, pt = (u, a, h) => [0, 1, 2].map(i => v.e[i] * u + v.s[i] * a + v.n[i] * (v.d + h)), nm = (a, b, c, d, n, uv) => { for (const [q, t] of om ? [[a, 0], [c, 2], [b, 1], [a, 0], [d, 3], [c, 2]] : [[a, 0], [b, 1], [c, 2], [a, 0], [c, 2], [d, 3]]) { P.push(...q); N.push(...n); if (kl) X.push(...kl); else X.push(...(uv ? [[0, 0], [1, 0], [1, 1], [0, 1]][t] : [.01, .01])); } }, q = [[u0, a0], [u1, a0], [u1, a1], [u0, a1]]; nm(...q.map(c => pt(...c, h1)), v.n, 1); [[0, v.s, -1], [1, v.e, 1], [2, v.s, 1], [3, v.e, -1]].forEach(([i, n, t]) => { const a = q[i], b = q[(i + 1) % 4]; nm(pt(...a, h0), pt(...b, h0), pt(...b, h1), pt(...a, h1), n.map(c => c * t)); }); };
  const verwerk = async ({ p, D }) => {
    const { w, h, V, id, H, x0, y1 } = D, w2 = w >> 1, h2 = h >> 1, S = new Float32Array(w2 * h2 * 2); let gew = 0;
    for (const f of D.f) { const X = new Float32Array(w * h * 3), dl = 1 / (f.m * .6 + 20); for (let i = 0; i < X.length; i++) X[i] = (f.u[i] - f.m) * dl; const g = f.i === 0 ? 1.15 : 1, r = await net.reken(X, w, h, D.m); if (!nog()) return; gew += g; for (let i = 0; i < S.length; i++) S[i] += r[i] * g; }
    if (!gew) return; for (let i = 0; i < S.length; i++) S[i] /= gew; const cel = (x, y) => id[(2 * y + 1) * w + 2 * x + 1] || id[2 * y * w + 2 * x], van = {}; for (const g in G) van[g] = G[g][0].length / 3; let hier = [0, 0, 0];
    if (p.weg) return;
    let lang = 0, le = [1, 0]; p.rr?.forEach((a, i) => { const b = p.rr[(i + 1) % p.rr.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d > lang) { lang = d; le = [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; } });
    for (const v of V) { const g = Math.hypot(v.n[0], v.n[2]); v.schuin = g > .12; v.e = v.schuin ? [v.n[2] / g, 0, -v.n[0] / g] : [le[0], 0, -le[1]]; v.s = [v.n[1] * v.e[2] - v.n[2] * v.e[1], v.n[2] * v.e[0] - v.n[0] * v.e[2], v.n[0] * v.e[1] - v.n[1] * v.e[0]].map(q => -q); if (v.schuin ? v.s[1] < 0 : v.s[2] > 0) v.s = v.s.map(q => -q); v.ram = []; }
    const pos = o => { const x = o % w2, y = o / w2 | 0, X = x0 + (2 * x + 1) * .1, Z = -(y1 - (2 * y + 1) * .1), Y = H[(2 * y + 1) * w + 2 * x + 1]; return [X, Y, Z]; };
    const vlekken = (c, dr) => { const had = new Uint8Array(w2 * h2), uit = []; for (let o = 0; o < had.length; o++) { if (had[o] || S[o * 2 + c] < dr) continue; const v = cel(o % w2, o / w2 | 0); if (!v) continue; const st = [o], l = []; had[o] = 1; while (st.length) { const q = st.pop(), x = q % w2, y = q / w2 | 0; l.push(q); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b, k = Y * w2 + X; if (X >= 0 && Y >= 0 && X < w2 && Y < h2 && !had[k] && S[k * 2 + c] >= dr && cel(X, Y) === v) { had[k] = 1; st.push(k); } } } uit.push({ v: V[v - 1], l, z: l.reduce((a, q) => a + S[q * 2 + c], 0) / l.length }); } return uit; };
    const inVlak = (v, e, s, u, a) => { const X = e[0] * u + s[0] * a + v.n[0] * v.d, Z = e[2] * u + s[2] * a + v.n[2] * v.d, i = (X - x0) * 10 | 0, j = (y1 + Z) * 10 | 0; return i >= 0 && j >= 0 && i < w && j < h && V[id[j * w + i] - 1] === v; };
    const bereik = (v, e, s, u, a, langsA) => { const st = .1, ok = t => langsA ? inVlak(v, e, s, u, t) : inVlak(v, e, s, t, a); let c = langsA ? a : u; if (!ok(c)) return null; let lo = c, hi = c; while (lo > c - 40 && (ok(lo - st) || ok(lo - 2 * st))) lo -= st; while (hi < c + 40 && (ok(hi + st) || ok(hi + 2 * st))) hi += st; return [lo - st / 2, hi + st / 2]; }, mid = (l, q) => { l.sort((a, b) => a - b); return l[Math.min(l.length - 1, l.length * q | 0)]; };
    // dakramen en koepels
    for (const { v, l, z } of vlekken(1, .5)) { const opp = l.length * .04 / v.n[1]; if (opp < .2 || opp > 5 || z < .6) continue; let u0 = 1e9, u1 = -1e9, a0 = 1e9, a1 = -1e9; for (const o of l) { const q = pos(o), u = q[0] * v.e[0] + q[1] * v.e[1] + q[2] * v.e[2], a = q[0] * v.s[0] + q[1] * v.s[1] + q[2] * v.s[2]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); a0 = Math.min(a0, a); a1 = Math.max(a1, a); } const vul = opp / ((u1 - u0 + .2) * (a1 - a0 + .2 / v.n[1])); if (vul < .5) continue; const kies = (l, m) => l.reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a), um = (u0 + u1) / 2, am = (a0 + a1) / 2; let B = u1 - u0 + .02, L = a1 - a0 + .02; if (L / B > 2.6 || B / L > 2.6) continue;
      if (v.schuin) { B = kies([.55, .78, .94, 1.14, 1.34, 1.8], B); L = kies([.78, .98, 1.18, 1.4, 1.6, 1.9], L); } else { B = clamp(B, .6, 2.2); L = clamp(L, .6, 2.2); }
      v.ram.push({ um, am, B, L }); }
    // zonnepanelen
    for (const { v, l, z } of vlekken(0, .5)) { const opp = l.length * .04 / v.n[1]; if (opp < 1.5 || z < .6) continue; const ps = l.map(pos); let best = null; for (let t = 0; t < (v.schuin ? 1 : 18); t++) { const c = Math.cos(t * Math.PI / 36), q = Math.sin(t * Math.PI / 36), e = [0, 1, 2].map(i => v.e[i] * c + v.s[i] * q), s = [0, 1, 2].map(i => v.s[i] * c - v.e[i] * q); let u0 = 1e9, u1 = -1e9, a0 = 1e9, a1 = -1e9; for (const p of ps) { const u = p[0] * e[0] + p[1] * e[1] + p[2] * e[2], a = p[0] * s[0] + p[1] * s[1] + p[2] * s[2]; u0 = Math.min(u0, u); u1 = Math.max(u1, u); a0 = Math.min(a0, a); a1 = Math.max(a1, a); } const o = (u1 - u0) * (a1 - a0) * (t ? 1.08 : 1); if (!best || o < best.o) best = { o, e, s, u0: u0 - .1, u1: u1 + .1, a0: a0 - .1 / v.n[1], a1: a1 + .1 / v.n[1] }; }
      { const kant = (as, lo, hi) => { const n = Math.max(1, Math.ceil((hi - lo) / .1)), T = new Float32Array(n); for (const p of ps) { const q = p[0] * as[0] + p[1] * as[1] + p[2] * as[2]; for (let i = -1; i < 2; i++) { const k = Math.floor((q - lo) / .1 + i * .8); if (k >= 0 && k < n) T[k]++; } } const g = Float32Array.from(T).sort()[n * .75 | 0] * .42; let a = 0, b = n - 1; while (a < b && T[a] < g) a++; while (b > a && T[b] < g) b--; return [lo + a * .1, lo + (b + 1) * .1]; }; [best.u0, best.u1] = kant(best.e, best.u0, best.u1); [best.a0, best.a1] = kant(best.s, best.a0, best.a1); }
      const b = { ...v, ...best }, U1 = b.u1 - b.u0, A1 = b.a1 - b.a0; if (U1 < .8 || A1 < .8) continue; let ks = null; for (const [bu, ba] of [[1.05, 1.74], [1.74, 1.05]]) { const nu = Math.max(1, Math.round(U1 / bu)), na = Math.max(1, Math.round(A1 / ba)), fout = Math.abs(U1 / nu / bu - 1) + Math.abs(A1 / na / ba - 1); if (!ks || fout < ks.fout - .02) ks = { nu, na, fout, bu: clamp(U1 / nu, bu * .86, bu * 1.12), ba: clamp(A1 / na, ba * .86, ba * 1.12) }; }
      let { nu, na, bu, ba } = ks, us = (b.u0 + b.u1) / 2 - nu * bu / 2, as = (b.a0 + b.a1) / 2 - na * ba / 2;
      // het raster hoort binnen het dakvlak: vrij van goot, nok en zijkant; past het niet, dan iets kleinere panelen of een rij minder
      { const um = (b.u0 + b.u1) / 2, am = (b.a0 + b.a1) / 2, rA = [], rU = []; for (let i = 0; i < 9; i++) { const q = bereik(v, b.e, b.s, b.u0 + U1 * (i + .5) / 9, am, true), t = bereik(v, b.e, b.s, um, b.a0 + A1 * (i + .5) / 9, false); if (q) rA.push(q); if (t) rU.push(t); }
        const pas = (l, n, m, start, lang, goot) => { if (l.length < 3) return [n, m, start]; const lo = mid(l.map(q => q[0]), .5) + goot, hi = mid(l.map(q => q[1]), .5) - .1, vol = hi - lo; if (n * m > vol) { const k = n > 1 && vol / n < lang * .9 ? Math.max(1, Math.floor(vol / (lang * .94))) : n; m = Math.min(lang * 1.06, vol / k); if (m < lang * .8) return [0, m, start]; n = k; } return [n, m, clamp(start, lo, Math.max(lo, hi - n * m))]; }, st = bu < ba ? [1.05, 1.74] : [1.74, 1.05];
        [na, ba, as] = pas(rA, na, ba, (b.a0 + b.a1) / 2 - na * ba / 2, st[1], v.schuin ? .14 : .3); [nu, bu, us] = pas(rU, nu, bu, (b.u0 + b.u1) / 2 - nu * bu / 2, st[0], v.schuin ? .1 : .3); if (!na || !nu) continue; }
      const T = new Float32Array(nu * na); for (const p of ps) { const i = Math.floor((p[0] * b.e[0] + p[1] * b.e[1] + p[2] * b.e[2] - us) / bu), j = Math.floor((p[0] * b.s[0] + p[1] * b.s[1] + p[2] * b.s[2] - as) / ba); if (i >= 0 && j >= 0 && i < nu && j < na) T[j * nu + i] += .04 / v.n[1]; }
      const vol = (i, j) => i >= 0 && j >= 0 && i < nu && j < na && T[j * nu + i] >= bu * ba * .5; for (let j = 0; j < na; j++) for (let i = 0; i < nu; i++) { const buren = vol(i - 1, j) + vol(i + 1, j) + vol(i, j - 1) + vol(i, j + 1); if (T[j * nu + i] < bu * ba * (buren > 1 ? .3 : .5)) continue; const u = us + i * bu, c = as + j * ba; if (![[.06, .06], [bu - .06, .06], [bu - .06, ba - .06], [.06, ba - .06]].every(([x, y]) => inVlak(v, b.e, b.s, u + x, c + y))) continue; (v.pan ||= []).push({ b, u, c, bu, ba, i, j }); } (v.raster ||= []).push({ b, us, as, bu, ba, nu, na, T }); }
    // dakraam en panelen op elkaar afstemmen: het raam vult het gat in het raster, en ligt altijd binnen het dakvlak
    for (const v of V) { for (const q of v.ram) { const over = m => { const e = m.b.e, t = m.b.s, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], U = q.um * dot(v.e, e) + q.am * dot(v.s, e), A = q.um * dot(v.e, t) + q.am * dot(v.s, t); return [Math.min(U + q.B / 2, m.u + m.bu) - Math.max(U - q.B / 2, m.u), Math.min(A + q.L / 2, m.c + m.ba) - Math.max(A - q.L / 2, m.c)]; }, raakt = m => { const [a, b] = over(m); return a > 0 && b > 0 ? a * b : 0; };
        if (v.schuin) { const p = (l, m, h, g) => l ? clamp(m, l[0] + h / 2 + g, Math.max(l[0] + h / 2 + g, l[1] - h / 2 - .15)) : m, A = bereik(v, v.e, v.s, q.um, q.am, true), U = bereik(v, v.e, v.s, q.um, q.am, false); if (A && A[1] - A[0] < q.L + .4 || U && U[1] - U[0] < q.B + .2) { q.weg = true; continue; } q.am = p(A, q.am, q.L, .3); q.um = p(U, q.um, q.B, .15); }
        // hellend dak: het raam neemt precies het vak in waar de foto het minst een paneel ziet; de buren blijven panelen
        const G2 = v.schuin && v.raster?.find(g => q.um > g.us - .1 && q.um < g.us + g.nu * g.bu + .1 && q.am > g.as - .1 && q.am < g.as + g.na * g.ba + .1); if (G2) { const { b, us, as, bu, ba, nu, na, T } = G2, vak = []; for (let j = 0; j < na; j++) for (let i = 0; i < nu; i++) { const a = Math.min(q.um + q.B / 2, us + (i + 1) * bu) - Math.max(q.um - q.B / 2, us + i * bu), e = Math.min(q.am + q.L / 2, as + (j + 1) * ba) - Math.max(q.am - q.L / 2, as + j * ba); if (a > .02 && e > .02) vak.push({ i, j, w: a * e * (1.25 - Math.min(1, T[j * nu + i] / (bu * ba))) }); }
          if (vak.length) { vak.sort((a, b) => b.w - a.w); const k = vak[0]; q.B = Math.min(q.B, bu - .14); q.L = Math.min(q.L, ba - .14); q.um = clamp(q.um, us + k.i * bu + q.B / 2 + .06, us + (k.i + 1) * bu - q.B / 2 - .06); q.am = clamp(q.am, as + k.j * ba + q.L / 2 + .06, as + (k.j + 1) * ba - q.L / 2 - .06); v.pan = (v.pan || []).filter(m => !(m.b === b && m.i === k.i && m.j === k.j)); const op = (i, j) => v.pan.some(m => m.b === b && m.i === i && m.j === j); for (const o of vak.slice(1)) if (!op(o.i, o.j) && T[o.j * nu + o.i] > bu * ba * .12 && op(o.i - 1, o.j) + op(o.i + 1, o.j) + op(o.i, o.j - 1) + op(o.i, o.j + 1) > 1) v.pan.push({ b, u: us + o.i * bu, c: as + o.j * ba, bu, ba, i: o.i, j: o.j }); } continue; }
        if (v.pan?.length) { let l = v.pan.map(m => [raakt(m), m]).filter(e => e[0] > .02).sort((a, b) => b[0] - a[0]); if (l.length) { const af = l.filter((e, i) => !i || e[0] > Math.min(e[1].bu * e[1].ba, q.B * q.L) * .33).map(e => e[1]); if (v.schuin) { const g = { u0: Math.min(...af.map(m => m.u)), u1: Math.max(...af.map(m => m.u + m.bu)), a0: Math.min(...af.map(m => m.c)), a1: Math.max(...af.map(m => m.c + m.ba)) }; q.B = Math.min(q.B, Math.max(.55, g.u1 - g.u0 - .12)); q.L = Math.min(q.L, Math.max(.78, g.a1 - g.a0 - .12)); q.um = clamp(q.um, g.u0 + q.B / 2 + .06, Math.max(g.u0 + q.B / 2 + .06, g.u1 - q.B / 2 - .06)); q.am = clamp(q.am, g.a0 + q.L / 2 + .06, Math.max(g.a0 + q.L / 2 + .06, g.a1 - q.L / 2 - .06)); } v.pan = v.pan.filter(m => { if (af.includes(m)) return false; const [a, b] = over(m); return !(a > .01 && b > .01); }); } } }
      for (const { um, am, B, L, weg } of v.ram) { if (weg) continue; if (v.schuin) { doos('rand', v, um - B / 2, um + B / 2, am - L / 2, am + L / 2, -.05, .1, [.075, .08, .085]); doos('glas', v, um - B / 2 + .06, um + B / 2 - .06, am - L / 2 + .07, am + L / 2 - .07, .03, .12); hier[1]++; } else { doos('rand', v, um - B / 2, um + B / 2, am - L / 2, am + L / 2, -.05, .2, [.62, .63, .63]); doos('koepel', v, um - B / 2 + .06, um + B / 2 - .06, am - L / 2 + .06, am + L / 2 - .06, .12, .26); doos('koepel', v, um - B / 2 + .2, um + B / 2 - .2, am - L / 2 + .2, am + L / 2 - .2, .2, .36); hier[2]++; } }
      for (const m of v.pan || []) { doos('zon', m.b, m.u + .01, m.u + m.bu - .01, m.c + .01, m.c + m.ba - .01, .05, .1); hier[0]++; }
      if (p.pijp && W.pijpMesh) { const pos = W.pijpMesh.geometry.attributes.position, plek = (e, t, u, a) => [e[0] * u + t[0] * a + v.n[0] * v.d, -(e[2] * u + t[2] * a + v.n[2] * v.d)]; for (const c of p.pijp) { if (c.weg) continue; const nabij = v.ram.some(q => { if (q.weg) return false; const [x, y] = plek(v.e, v.s, q.um, q.am); return Math.hypot(x - c.x, y - c.y) < Math.max(q.B, q.L) / 2 + .35; }) || (v.pan || []).some(m => { const [x, y] = plek(m.b.e, m.b.s, m.u + m.bu / 2, m.c + m.ba / 2); return Math.hypot(x - c.x, y - c.y) < .75; }); if (nabij) { c.weg = true; wisVlak(pos, c.s, c.c); } } } }
    // kleur van de pannen: uit de zonkant, zonder panelen en ramen
    D.pan = V.map(() => 0); { const t = V.map(() => 0); for (let o = 0; o < w2 * h2; o++) { const v = cel(o % w2, o / w2 | 0); if (v) { t[v - 1]++; if (S[o * 2] > .5) D.pan[v - 1]++; } } D.pan = D.pan.map((a, i) => a / (t[i] || 1)); }
    const kl = V.map(() => []); for (const f of D.f) { const b = V.map(() => []); for (let y = 1; y < h2 - 1; y += 1) for (let x = 1; x < w2 - 1; x += 1) { const o = y * w2 + x, v = cel(x, y); if (!v || S[o * 2] > .42 || S[o * 2 + 1] > .3 || cel(x - 1, y) !== v || cel(x + 1, y) !== v || cel(x, y - 1) !== v || cel(x, y + 1) !== v) continue; const q = ((2 * y) * w + 2 * x) * 3; b[v - 1].push([f.u[q], f.u[q + 1], f.u[q + 2]]); } b.forEach((l, i) => { if (l.length < 14) return; l.sort((a, b) => a[1] - b[1]); const vol = D.pan?.[i] > .2, q = l.slice(l.length * (vol ? .68 : .4) | 0, Math.max(l.length * (vol ? .92 : .6) | 0, (l.length * (vol ? .68 : .4) | 0) + 1)), m = [0, 1, 2].map(k => q.reduce((a, b) => a + b[k], 0) / q.length); kl[i].push({ c: m, l: (m[0] * .3 + m[1] * .55 + m[2] * .15) * 100 / f.m, m: f.m, jaar: f.jaar, n: l.length }); }); }
    const groepen = V.map((v, i) => i).filter(i => V[i].schuin && kl[i].length), zon = groepen.flatMap(i => kl[i].map(k => ({ ...k, i, g: k.n }))).filter(k => k.n > 20).sort((a, b) => b.l - a.l); if (zon.length) { const top = zon[Math.min(zon.length - 1, zon.length * .15 | 0)], at = W.batches[p.bi].dak.geometry.attributes.aT; const doel = pannen(top.c, top.m);
      V.forEach((v, i) => { if (!v.schuin) return; const k = kl[i].find(k => k.jaar === W.fotoJaar) || kl[i][0]; let c = doel; const eigen = kl[i].sort((a, b) => b.l - a.l)[0]; if (eigen && eigen.l > top.l * .8) c = pannen(eigen.c, eigen.m); const q = k ? schaduwPunt(k.c) : [90, 90, 90], lin = a => (a / 255) ** 2.2, lu = lin(q[0]) * .3 + lin(q[1]) * .55 + lin(q[2]) * .15; for (const t of v.tri) for (let n = t; n < t + 3; n++) { at.array[n * 4] = lin(c[0]); at.array[n * 4 + 1] = lin(c[1]); at.array[n * 4 + 2] = lin(c[2]); at.array[n * 4 + 3] = lu; } }); raak.add(at); }
    p.opdak = { zon: hier[0], ramen: hier[1], koepels: hier[2] }; tel.zon += hier[0]; tel.ramen += hier[1]; tel.koepels += hier[2]; nokken(p, G.rand, V, kl); for (const g in G) if (G[g][0].length / 3 > van[g]) reeks.push([p, g, van[g], G[g][0].length / 3 - van[g]]); D.f = null; tel.af++;
  };
  try { let i = 0; await Promise.all(Array.from({ length: 4 }, async () => { while (i < lijst.length && nog()) { const q = lijst[i++]; try { await verwerk(q); } catch (e) { console.warn(e); if (!klok.some(k => /FOUT dak/.test(k))) klok.push('FOUT dak ' + e.message); } if (performance.now() - t0 > 700) { t0 = performance.now(); meld('Daken', `${tel.af} van ${tel.van}`); await new Promise(r => setTimeout(r)); } } })); } catch (e) { console.warn(e); } if (!nog()) return;
  const mat = { zon: M.zon, glas: M.dakglas, koepel: M.koepel, rand: M.opbouw }, mesh = {}; for (const g in G) { const [P, N, X] = G[g]; if (!P.length) continue; const m = mesh[g] = new THREE.Mesh(maakGeo(P, N, g === 'rand' ? { color: [X, 3] } : { uv: [X, 2] }), mat[g]); m.userData.mat = mat[g]; m.castShadow = g !== 'glas'; m.receiveShadow = true; W.G.opbouw.add(m); } for (const [p, g, s, c] of reeks) if (mesh[g]) (p.extra ||= []).push({ m: mesh[g], s, c }); for (const a of raak) a.needsUpdate = true; stijl();
}
const schaduwPunt = c => { const [r, v, b] = c, l = (r * 77 + v * 141 + b * 38) >> 8, t = SK[l]; if (!t || r > b + 14) return c; const m = t * .8, f = 1 + .7 * t; return [(r + (l * 1.05 - r) * m) * f, (v + (l - v) * m) * f, (b + (l * .93 - b) * m) * f]; };
/* Pannenkleur zoals bij neutraal licht: nevel eraf, belichting van de foto gelijkgetrokken */
function pannen(c, m) { const p = pannen0(c, m), l = p[0] * .3 + p[1] * .55 + p[2] * .15, k = p[2] > p[0] * 1.04 ? .62 : 0; return p.map((v, i) => v + (l * [.97, 1, 1.06][i] - v) * k); }
function pannen0(c, m) { const f = clamp(96 / m, .75, 1.45), q = [(c[0] - 10) * f, (c[1] - 15) * f, (c[2] - 22) * f].map(v => Math.max(6, v)), l = q[0] * .3 + q[1] * .55 + q[2] * .15, t = clamp(((q[0] - q[2]) / q[0] - .3) / .22, 0, 1), d = Math.min(150 - 14 * t, l * (.74 + .04 * t)) / l; return q.map((v, i) => clamp((l + (v - l) * (1.15 + .02 * t)) * d * (i === 1 ? 1 - .07 * t : 1), 12, 215)); }
/* Schuurtjes die in geen register staan: vlak, rechthoekig, niet groen, 1,7 tot 3,3 m hoog */
/* Bouwer voor losse vormen met een kleur per vlak: blokken langs een richting, schuine platen, panelen */
function kleurBouw() {
  const P = [], N = [], C = [], T = [], S = [], v4 = (a, b, c, d, k, uv) => { const u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]); let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map(v => v / l); [a, b, c, a, c, d].forEach((q, i) => { P.push(...q); N.push(...n); if (k) { C.push(...k); if (k.m) S[P.length / 3 - 1] = k.m; } if (uv) T.push(...uv[[0, 1, 2, 0, 2, 3][i]]); }); };
  /* plaat: vierhoek r (tegen de klok in, van boven) met een hoogte per hoek en een dikte */
  const plaat = (r, h, d, boven, zij = boven, onder = zij) => { const t = r.map((q, i) => [q[0], h[i], -q[1]]), o = r.map((q, i) => [q[0], h[i] - d, -q[1]]); v4(t[0], t[1], t[2], t[3], boven); v4(o[3], o[2], o[1], o[0], onder); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; v4(o[i], o[j], t[j], t[i], zij); } };
  const blok = (x, y, b, d, h0, h1, k, co = 1, si = 0, boven = k) => plaat([[-b, -d], [b, -d], [b, d], [-b, d]].map(([u, v]) => [x + (u * co - v * si) / 2, y + (u * si + v * co) / 2]), [h1, h1, h1, h1], h1 - h0, boven, k);
  return { P, N, C, T, S, v4, plaat, blok, stof: () => { const a = new Float32Array(P.length / 3); S.forEach((m, i) => { a[i] = m; }); return a; }, mesh(mat, uv, groep = 'straat') { if (!P.length) return null; const m = new THREE.Mesh(maakGeo(P, N, uv ? { uv: [T, 2] } : { color: [C, 3] }), mat); m.castShadow = m.receiveShadow = true; m.userData.eigen = mat; W.G[groep].add(m); return m; } };
}
const LIN = (h, m) => { kleur.set(h); const k = [kleur.r, kleur.g, kleur.b]; if (m) k.m = m; return k; };
const TINT = (k, f) => { const t = k.map(v => v * f); if (k.m) t.m = k.m; return t; };
const krap = (r, d) => { const c = r.reduce((a, q) => [a[0] + q[0] / r.length, a[1] + q[1] / r.length], [0, 0]); return r.map(q => { const l = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1, k = (l - d * 1.41) / l; return [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]; }); };
/* Alle doeken in een keer: vierhoeken of veelhoeken met hoogte per punt en de foto erop, verschoven voor de kijkhoek van de foto */
function bouwDoek() {
  const l = W.doeken; if (!l) return; if (W.doekMesh) ruimOp(W.doekMesh); W.doekMesh = null; if (!l.length) return; const k = W.fotoKijk || [0, 0], R = W.R, P = [], T = [], zet = (x, y, h, g) => { P.push(x, h, -y); T.push(clamp((x + k[0] * g + R) / (2 * R), 0, 1), clamp((y + k[1] * g + R) / (2 * R), 0, 1)); };
  for (const q of l) { const g = vlakGeo([q.r], 0, false).toNonIndexed(), a = g.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const x = a[i], y = -a[i + 2], h = q.op(x, y); zet(x, y, h + .012, h - W.hoogteRD(x, y) + W.nul); } if (q.rand) q.r.forEach((p, i) => { const w = q.r[(i + 1) % q.r.length], c = q.r.reduce((s, o) => [s[0] + o[0] / q.r.length, s[1] + o[1] / q.r.length], [0, 0]), bin = o => [o[0] + (c[0] - o[0]) * .06, o[1] + (c[1] - o[1]) * .06], hp = q.op(...p), hw = q.op(...w), n0 = P.length; for (const [o, h, d] of [[p, hp, .01], [w, hw, .01], [w, hw, -q.rand], [p, hp, .01], [w, hw, -q.rand], [p, hp, -q.rand]]) { zet(o[0], o[1], h + d, 2.5); const e = bin(o), t = T.length; T[t - 2] = clamp((e[0] + k[0] * 2.5 + R) / (2 * R), 0, 1); T[t - 1] = clamp((e[1] + k[1] * 2.5 + R) / (2 * R), 0, 1); } }); }
  const g = maakGeo(P, null, { uv: [T, 2] }); g.computeVertexNormals(); const m = W.doekMesh = new THREE.Mesh(g, M.doek); m.castShadow = m.receiveShadow = true; m.userData.eigen = M.doek; W.G.straat.add(m); stijl();
}
/* Overkapping: dun dak op palen, om de vier meter een paal langs de rand en 12 cm naar binnen (regel uit de Rijssen-generator); geen palen waar hij tegen een huis rust */
const heel = (naam, f) => { try { return f(); } catch (e) { console.warn(naam, e); if (!klok.some(k => k.startsWith('FOUT ' + naam))) klok.push(`FOUT ${naam} ${e.message}`); } };
function overkapping(K, r, h, op) {
  op ||= () => Math.max(...h); if (h.length !== r.length) h = r.map(q => op(...q)); W.doeken.push({ r, op }); if (opp2(r) < 0) { r = r.slice().reverse(); h = h.slice().reverse(); } const z = r.reduce((a, q) => a + h01(q[0], q[1]), 0) % 1, kap = LIN('#6d6f70'), rand = LIN(['#e4e2dc', '#3a3d40', '#7a5b40', '#54585b'][z * 4 | 0]), n = r.length;
  if (n === 4) K.plaat(r, h, .16, kap, rand, LIN('#b9b2a4')); else { const g = vlakGeo([r], (x, y) => op(x, y), false).toNonIndexed(), a = g.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (const [dy, k, o] of [[0, kap, [0, 3, 6]], [-.16, rand, [6, 3, 0]]]) { for (const e of o) { K.P.push(a[i + e], a[i + e + 1] + dy, a[i + e + 2]); K.N.push(0, dy ? -1 : 1, 0); K.C.push(...k); } } r.forEach((q, i) => { const w = r[(i + 1) % n], t = h[i], v = h[(i + 1) % n]; K.v4([q[0], t - .16, -q[1]], [w[0], v - .16, -w[1]], [w[0], v, -w[1]], [q[0], t, -q[1]], rand); }); }
  const b = krap(r, .16); let palen = 0; b.forEach((p, i) => { const q = b[(i + 1) % n], d = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.max(1, Math.ceil(d / 4)); if (d < .4) return; const co = (q[0] - p[0]) / d, si = (q[1] - p[1]) / d; for (let t = 0; t < k; t++) { const x = p[0] + (q[0] - p[0]) * t / k, y = p[1] + (q[1] - p[1]) * t / k; if ([[0, 0], [.7, 0], [-.7, 0], [0, .7], [0, -.7]].some(([a, c]) => inMasker(W.pandAlles, x + a, y + c))) continue; const top = h[i % h.length] + (h[(i + 1) % h.length] - h[i % h.length]) * t / k - .15, g = W.hoogteRD(x, y) - W.nul; K.blok(x, y, .12, .12, g - .2, top, rand, co, si); palen++; } if (n === 4) K.blok((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, d, .1, Math.min(h[i], h[(i + 1) % n]) - .3, Math.min(h[i], h[(i + 1) % n]) - .14, rand, co, si); });
  return palen;
}
/* Schuur: houten of stenen wanden, overstekend dak en een deur in de lange kant */
function schuur(K, Wd, r, h) {
  if (opp2(r) < 0) { r = r.slice().reverse(); h = h.slice().reverse(); } const n = r.length, fk = fotoKleur(r) || LIN('#4d4e4d'), g = r.map(q => W.hoogteRD(...q) - W.nul), P = [], I = []; r.forEach((q, i) => { const j = (i + 1) % n, w = r[j], o = P.length / 3; P.push(q[0], h[i], -q[1], w[0], h[j], -w[1], w[0], g[j] - .3, -w[1], q[0], g[i] - .3, -q[1]); I.push(o, o + 2, o + 1, o, o + 3, o + 2); }); const z = maakGeo(P, null, {}, I); z.computeVertexNormals(); Wd.push(z);
  const br = krap(r, -.14); { const [p0, p1, , p3] = r, e = n === 4 ? [[p1[0] - p0[0], p1[1] - p0[1]], [p3[0] - p0[0], p3[1] - p0[1]]] : null, D = e && e[0][0] * e[1][1] - e[0][1] * e[1][0]; W.doeken.push({ r: br, op: n === 4 && Math.abs(D) > .1 ? (x, y) => { const dx = x - p0[0], dy = y - p0[1], u = (dx * e[1][1] - dy * e[1][0]) / D, v = (e[0][0] * dy - e[0][1] * dx) / D; return h[0] + .09 + (h[1] - h[0]) * u + (h[3] - h[0]) * v; } : () => Math.max(...h) + .09 }); } if (n === 4) K.plaat(br, h.map(v => v + .09), .16, fk, fk.map(v => v * .7)); else K.P.push(...(() => { const a = vlakGeo([br], Math.max(...h) + .09, false).toNonIndexed().attributes.position.array; for (let i = 0; i < a.length / 3; i++) { K.N.push(0, 1, 0); K.C.push(...fk); } return a; })());
  let bi = 0, bl = 0; r.forEach((a, i) => { const b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l, m = [(a[0] + b[0]) / 2 + nx * .9, (a[1] + b[1]) / 2 + ny * .9], v = l * (inMasker(W.pandAlles, ...m) ? .1 : 1); if (v > bl) { bl = v; bi = i; } }); const a = r[bi], b = r[(bi + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1.3) return; const co = (b[0] - a[0]) / l, si = (b[1] - a[1]) / l, dh = Math.min(2, Math.min(h[bi], h[(bi + 1) % n]) - Math.max(g[bi], g[(bi + 1) % n]) - .15), wd = l > 3.6 ? 1.5 : .86; if (dh > 1.2) K.blok((a[0] + b[0]) / 2 + si * .02, (a[1] + b[1]) / 2 - co * .02, wd, .08, g[bi] - .05, g[bi] + dh, LIN(['#4c5a50', '#e2dfd6', '#5b4634', '#3a4048'][h01(...a) * 4 | 0]), co, si);
}
/* Zonneveld: schuine tafels op palen, met de hoogte en helling uit de meting en losse panelen op echte maat */
function zonneveld(l) {
  const Z = kleurBouw(), K = kleurBouw(), grijs = LIN('#8d9296'), achter = LIN('#c9ccce'); let n = 0;
  for (const q of l) { const g = q.r.map(p => W.hoogteRD(...p) - W.nul), y = [g[0] + q.h[0], g[1] + q.h[0], g[2] + q.h[1], g[3] + q.h[1]], P = q.r.map((p, i) => [p[0], y[i], -p[1]]), op = (u, v, d = 0) => [0, 1, 2].map(k => (P[0][k] * (1 - u) + P[1][k] * u) * (1 - v) + (P[3][k] * (1 - u) + P[2][k] * u) * v + (k === 1 ? d : 0)), L = Math.hypot(q.r[1][0] - q.r[0][0], q.r[1][1] - q.r[0][1]), B = Math.hypot(Math.hypot(q.r[3][0] - q.r[0][0], q.r[3][1] - q.r[0][1]), q.h[1] - q.h[0]); let b = null;
    for (const [w, h] of [[1.05, 1.76], [1.76, 1.05]]) { const nu = Math.max(1, Math.round(L / w)), nv = Math.max(1, Math.round(B / h)), f = Math.abs(L / nu / w - 1) + Math.abs(B / nv / h - 1) * 1.5; if (!b || f < b.f) b = { nu, nv, f, staand: h > w }; }
    for (let i = 0; i < b.nu; i++) for (let j = 0; j < b.nv; j++) { const e = .012 / L * 1.2, f = .012 / B * 1.2, u0 = i / b.nu + e, u1 = (i + 1) / b.nu - e, v0 = j / b.nv + f, v1 = (j + 1) / b.nv - f; Z.v4(op(u0, v0), op(u1, v0), op(u1, v1), op(u0, v1), null, b.staand ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]]); n++; }
    K.v4(op(0, 1, -.05), op(1, 1, -.05), op(1, 0, -.05), op(0, 0, -.05), achter); for (const [a, c] of [[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[1, 1], [0, 1]], [[0, 1], [0, 0]]]) K.v4(op(...a, -.05), op(...c, -.05), op(...c), op(...a), grijs);
    const co = (q.r[1][0] - q.r[0][0]) / L, si = (q.r[1][1] - q.r[0][1]) / L, k = Math.max(1, Math.round(L / 3.2)); for (let i = 0; i < k; i++) for (const v of [.22, .78]) { const p = op((i + .5) / k, v, -.06), gr = W.hoogteRD(p[0], -p[2]) - W.nul; if (p[1] > gr + .15) K.blok(p[0], -p[2], .09, .09, gr - .3, p[1], grijs, co, si); }
    for (const v of [.22, .78]) { const a = op(0, v, -.05), c = op(1, v, -.05); K.blok((a[0] + c[0]) / 2, -(a[2] + c[2]) / 2, L, .07, (a[1] + c[1]) / 2 - .13, (a[1] + c[1]) / 2 - .01, grijs, co, si); } }
  Z.mesh(M.zon, true); K.mesh(M.opbouw); return n;
}
/* Straatmodellen uit de eigen Rijssen-generator, als geometrie met kleur per punt; draai = voorkant naar +x in plaats van +z */
const modelGeo = (m, draai) => { const g = maakGeo(m.P, m.N, { color: [m.C, 3] }); return draai ? g.rotateY(Math.PI / 2) : g; };
const voegSamen2 = l => { const P = [], N = [], C = []; for (const g of l) { P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); C.push(...g.attributes.color.array); } return maakGeo(P, N, { color: [C, 3] }); };
let ZIT = null; const zitGeo = () => ZIT ||= [samen(straatmodel('terrasset'), straatmodel('parasol')), straatmodel('terrasset'), samen(straatmodel('terrasset'), straatmodel('parasol', 'wijnrood'))].map(m => modelGeo(m));
function zetZitjes(l) { const D = new THREE.Object3D(); zitGeo().forEach((g, s) => { const q = l.filter(e => e.s === s); if (!q.length) return; const m = new THREE.InstancedMesh(g, M.opbouw, q.length); q.forEach((e, i) => { D.position.set(e.x, W.hoogteRD(e.x, e.y) - W.nul + .015, -e.y); D.rotation.set(0, e.a, 0); D.updateMatrix(); m.setMatrixAt(i, D.matrix); }); m.castShadow = m.receiveShadow = true; m.userData.deelGeo = true; m.userData.eigen = M.opbouw; m.computeBoundingSphere(); W.G.meubel.add(m); }); }
/* Parasol op gemeten plek en maat, doek in de kleur van de foto */
function parasol(K, q) {
  const g = W.hoogteRD(q.x, q.y) - W.nul, k = q.k ? ontblauw(q.k).map(v => clamp(v, 25, 200) ** 2.2 / 255 ** 2.2) : fotoKleur(q.r, 55, 190) || LIN('#c9c2b2'), paal = LIN('#6a6d70'), n = 8, top = [q.x, g + q.h + .12, -q.y], ry = g + q.h - .32, co = Math.cos(q.a), si = Math.sin(q.a), pt = i => { const t = i / n * 6.2832 + .3927, m = 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))), u = Math.cos(t) * m * q.L / 2, v = Math.sin(t) * m * q.B / 2; return [q.x + u * co - v * si, q.y + u * si + v * co]; };
  for (let i = 0; i < n; i++) { const a = pt(i), b = pt(i + 1), mid = f => [(a[0] * (1 - f) + b[0] * f), (a[1] * (1 - f) + b[1] * f)], t = k.map(v => v * (.93 + .07 * (i % 2))), A = [a[0], ry, -a[1]], B = [b[0], ry, -b[1]], h = p => [(p[0] + top[0]) / 2, (p[1] + top[1]) / 2 - .05, (p[2] + top[2]) / 2]; K.v4(A, B, h(B), h(A), t); K.v4(h(A), h(B), top, top, t); K.v4([a[0], ry - .13, -a[1]], [b[0], ry - .13, -b[1]], B, A, t.map(v => v * .9)); }
  K.blok(q.x, q.y, .05, .05, g, g + q.h, paal); K.blok(q.x, q.y, .6, .6, g, g + .07, LIN('#8d8a84'));
}
/* Cafeterrassen: tafels en stoelen op de plek en in de kleur van de foto, luifels tegen de gevel */
let CAFE = null; const cafeGeo = () => CAFE ||= (() => { const K = kleurBouw(), wit = [1, 1, 1], ij = LIN('#2b2e31'); const n = 10, r = .37; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, p = (t, y) => [Math.cos(t) * r, y, -Math.sin(t) * r]; K.v4([0, .75, 0], p(a, .75), p(b, .75), p(b, .75), wit); K.v4(p(a, .72), p(b, .72), p(b, .75), p(a, .75), wit); K.v4([0, .72, 0], p(b, .72), p(a, .72), p(a, .72), ij); } K.blok(0, 0, .05, .05, .03, .72, ij); K.blok(0, 0, .42, .07, 0, .035, ij); K.blok(0, 0, .07, .42, 0, .035, ij); const tafel = maakGeo(K.P, K.N, { color: [K.C, 3] });
  const S2 = kleurBouw(), b = LIN('#4a3d31'), m = LIN('#33363a'); S2.plaat([[-.2, -.2], [.21, -.21], [.21, .21], [-.2, .2]], [.45, .46, .46, .45], .035, b); S2.v4([-.2, .5, .19], [-.2, .5, -.19], [-.27, .84, -.17], [-.27, .84, .17], b); S2.v4([-.225, .5, -.19], [-.225, .5, .19], [-.295, .84, .17], [-.295, .84, -.17], b); for (const [x, y] of [[-.18, -.18], [.18, -.18], [.18, .18], [-.18, .18]]) S2.blok(x, y, .028, .028, 0, .43, m); for (const y of [-.2, .2]) { S2.blok(0, y, .36, .03, .62, .65, m); S2.blok(.17, y, .025, .025, .44, .62, m); } return { tafel, stoel: maakGeo(S2.P, S2.N, { color: [S2.C, 3] }) }; })();
const horecaPlek = () => { const l = (W.osm?.zaak || []).filter(z => /cafe|restaurant|bar|pub|biergarten|ice_cream|fast_food|food_court/.test(z.t.amenity || '')).map(z => z.p); for (const p of W.panden) if (p.soort === 'horeca') l.push(p.mid); return l; };
/* Openbare bestrating, plus verharde eigen grond binnen 20 m van horeca: daar staan terrassen, geen schuttingen */
function terrasGrond(m) {
  const R = W.R, pol = l => l.flatMap(polygonen).map(pg => pg.map(lok)), a = masker(pol(W.bgt.wegdeel.filter(f => /voet|woonerf|inrit/.test(f.properties.functie || ''))), m, R), b = masker(pol(W.bgt.onbegroeidterreindeel), m, R), st = 2 * R / m, k = Math.ceil(20 / st); for (const h of horecaPlek()) { const ci = (h[0] + R) / st | 0, cj = (R - h[1]) / st | 0; for (let j = Math.max(0, cj - k); j < Math.min(m, cj + k); j++) for (let i = Math.max(0, ci - k); i < Math.min(m, ci + k); i++) if (b[j * m + i] && Math.hypot(i - ci, j - cj) < k) a[j * m + i] = 1; } return a;
}
async function bouwCafes(nog) {
  if (!W.bgt || !W.fotoJaar && !W.fotoTex || !W.bezet) return; const { cx, cy, R } = W, r = Math.min(R, TOUCH ? 90 : 130), jaar = W.fotoJaar || JAREN[0].slice(0, 4), laag = JAREN.find(l => l.startsWith(jaar)) || JAREN[0], pol = l => l.flatMap(polygonen).map(pg => pg.map(lok));
  const plein = W.bgt.wegdeel.filter(f => /voet|woonerf|inrit/.test(f.properties.functie || '')), horeca = horecaPlek(); const winkels = W.panden.filter(p => p.soort === 'winkel').map(p => p.mid); if (!horeca.length && !winkels.length || !plein.length) return;
  const b = await haalBeeld(laag, cx, cy, r, 2 * Math.round(r / .08)); if (!nog()) return; const m = Math.round(4 * R), pm = terrasGrond(m), hm = masker(W.panden.map(p => p.voet.map(lok)), m, R), op = (M2, x, y) => { const i = (x + R) / (2 * R) * m | 0, j = (R - y) / (2 * R) * m | 0; return i >= 0 && j >= 0 && i < m && j < m && M2[j * m + i]; }, ok = (x, y) => op(pm, x, y) && !op(hm, x, y);
  const bij = (x, y, d) => horeca.some(h => Math.abs(h[0] - x) < d && Math.hypot(h[0] - x, h[1] - y) < d), gr = vindTafels(b, (x, y) => ok(x, y) && bij(x, y, 34)); if (!nog()) return; const kijk = W.fotoKijk || [0, 0], schuif = q => { q.x -= kijk[0] * .7; q.y -= kijk[1] * .7; return q; };
  const gv = W.panden.filter(p => !p.weg && (bij(...p.mid, 45) || p.soort === 'winkel') && Math.max(Math.abs(p.mid[0]), Math.abs(p.mid[1])) < r - 6).flatMap(p => gevels(p)).filter(g => !g.blind && g.len > 2.4 && g.onder - g.z0 < 1), lf = vindLuifels(b, ok, gv, (x, y) => W.doeken.some(q => inVeelhoek([x, y], q.r)));
  // onder bladerdek is de grond niet te zien: daar een recente foto zonder blad gebruiken
  if (!TOUCH) try { const dek = bladerdek(b); let vol = 0, tel = 0; for (let x = -r + 1; x < r; x += 2) for (let y = -r + 1; y < r; y += 2) if (ok(x, y) && bij(x, y, 34)) { tel++; if (dek(x, y)) vol++; } if (vol > 25) for (const laag2 of JAREN.filter(l => l !== laag).slice(0, 3)) { const b2 = await haalBeeld(laag2, cx, cy, r, b.n).catch(() => null); if (!nog()) return; if (!b2) continue; const dek2 = bladerdek(b2); let nogDicht = 0; for (let x = -r + 1; x < r; x += 2) for (let y = -r + 1; y < r; y += 2) if (ok(x, y) && bij(x, y, 34) && dek(x, y) && dek2(x, y)) nogDicht++; if (nogDicht > vol * .3) continue; gr.push(...vindTafels(b2, (x, y) => ok(x, y) && dek(x, y) && bij(x, y, 34)).map(g => ({ ...g, ander: true }))); klok.push(`onder bomen: foto ${laag2.slice(0, 4)}`); break; } } catch (e) { console.warn(e); }
  let weg = 0; { const al = gr.flatMap(g => [...g.tafels, ...g.stoelen]); W.pleindak = W.pleindak.filter(q => { const n = al.filter(t => inVeelhoek([t.x, t.y], q.d.r)).length, opp = Math.abs(opp2(q.d.r)), xs = q.d.r.map(p => p[0]), ys = q.d.r.map(p => p[1]), pk = 2 * b.R / b.n; let bont = 0, tel = 0; for (let x = Math.min(...xs); x < Math.max(...xs); x += .25) for (let y = Math.min(...ys); y < Math.max(...ys); y += .25) { if (!inVeelhoek([x, y], q.d.r)) continue; const i = (x + kijk[0] * 2.7 + b.R) / pk | 0, j = (b.R - y - kijk[1] * 2.7) / pk | 0; if (i < 0 || j < 0 || i >= b.n || j >= b.n) continue; const o = (j * b.n + i) * 4, c = [b.d[o], b.d[o + 1], b.d[o + 2]]; tel++; if (c[0] - Math.max(c[1], c[2]) > 38 || Math.max(...c) - Math.min(...c) > 90) bont++; } bont /= tel || 1; klok.push(`pleindak ${opp | 0} m2: ${n} tafels, bont ${bont.toFixed(2)}`); if (n < 4 || n / opp < .07 || bont > .16) return true; ruimOp(q.m); W.doeken = W.doeken.filter(d => d !== q.d); weg++; return false; }); }
  const tf = gr.flatMap(g => g.tafels).map(schuif).filter(q => !op(hm, q.x, q.y)), st = gr.flatMap(g => g.stoelen).map(schuif).filter(q => !op(hm, q.x, q.y)), max = TOUCH ? 500 : 2500, D = new THREE.Object3D(), kl = new THREE.Color(), G = cafeGeo();
  const zet = (geo, mat, l, kleurt) => { if (!l.length) return; l = l.slice(0, max); const i2 = new THREE.InstancedMesh(geo, mat, l.length); l.forEach((q, i) => { D.position.set(q.x, W.hoogteRD(q.x, q.y) - W.nul + .01, -q.y); D.rotation.set(0, q.a ?? q.hoek ?? 0, 0); D.updateMatrix(); i2.setMatrixAt(i, D.matrix); if (kleurt) { const c = ontblauw(q.k), h = (c[0] + c[1] + c[2]) / 3, f = clamp(h * 1.05, 62, 178) / (h || 1); kl.setRGB(...c.map(v => clamp((h + (v - h) * .9) * f / 255, 0, .85)), THREE.SRGBColorSpace); i2.setColorAt(i, kl); } }); i2.castShadow = i2.receiveShadow = true; i2.userData.deelGeo = true; i2.userData.eigen = mat; i2.computeBoundingSphere(); W.G.meubel.add(i2); };
  M.tafel ||= (() => { const t = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, side: THREE.DoubleSide }); t.onBeforeCompile = M.auto.onBeforeCompile; return t; })(); zet(G.tafel, M.tafel, tf, true); zet(G.stoel, M.opbouw, st);
  { const t = W.grondTex || W.fotoTex, c = t?.image, g = c?.getContext('2d'); if (g && tf.length) { const k = c.width / (2 * R), pk = 2 * b.R / b.n, l = gr.filter(q => !q.ander).flatMap(q => [...q.tafels, ...q.stoelen]), kleurOp = (x, y) => { const i = clamp((x + b.R) / pk | 0, 0, b.n - 1), j = clamp((b.R - y) / pk | 0, 0, b.n - 1), o = (j * b.n + i) * 4; return [b.d[o], b.d[o + 1], b.d[o + 2]]; }; g.save(); for (const q of l) { const x = q.x + kijk[0] * .7, y = q.y + kijk[1] * .7, m = []; for (let i = 0; i < 24; i++) { const a = i * 2.4, d = .5 + i * .07; m.push(kleurOp(x + Math.cos(a) * d, y + Math.sin(a) * d)); } m.sort((a, c) => a[1] - c[1]); const v = m[9], X = (x + R) * k, Y = (R - y) * k, z = g.createRadialGradient(X, Y, 0, X, Y, .72 * k), u = v.map(e => e | 0).join(); z.addColorStop(0, `rgba(${u},1)`); z.addColorStop(.6, `rgba(${u},.92)`); z.addColorStop(1, `rgba(${u},0)`); g.fillStyle = z; g.fillRect(X - .72 * k, Y - .72 * k, 1.44 * k, 1.44 * k); } g.restore(); t.needsUpdate = true; } }
  const pr = vindParasols(b, (x, y) => ok(x, y) && bij(x, y, 34) && !lf.some(q => inVeelhoek([x, y], q.r)), gr.filter(g => !g.ander).flatMap(g => g.tafels)).map(q => { q.x -= kijk[0] * 2.7; q.y -= kijk[1] * 2.7; return q; });
  const K = kleurBouw(); for (const q of pr) parasol(K, q); for (const q of lf) { const z = q.g.z0, h0 = 2.95, h1 = clamp(2.95 - q.d * .13, 2.25, 2.8), A = q.g.a, nn = q.g.n, op2 = (x, y) => { const d = clamp(((x - A[0]) * nn[0] + (y - A[1]) * nn[1]) / q.d, 0, 1); return z + h0 + (h1 - h0) * d; }; W.doeken.push({ r: q.r, op: op2, rand: .2 }); const ij = LIN('#d8d5cd'); for (const [a, c] of [[q.r[0], q.r[3]], [q.r[1], q.r[2]]]) { const l = Math.hypot(c[0] - a[0], c[1] - a[1]), co = (c[0] - a[0]) / l, si = (c[1] - a[1]) / l; if (q.d > 3.2) K.blok(c[0] - co * .12, c[1] - si * .12, .08, .08, W.hoogteRD(...c) - W.nul, z + h1 - .05, ij, co, si); } }
  K.mesh(M.opbouw, false, 'meubel'); if (lf.length || weg) bouwDoek(); klok.push(`daken weg ${weg}, cafetafels ${tf.length}, stoelen ${st.length}, luifels ${lf.length}, parasols ${pr.length}`); stijl(); teken();
}
/* Tuinterras: het verharde stuk tegen de achtergevel, zover het op de foto niet groen is en er niets op staat */
function terrassen(u, bezet) {
  const uit = [], R = W.R; const vrij = (x, y) => Math.abs(x) < R - 2 && Math.abs(y) < R - 2 && !inMasker(W.pandAlles, x, y) && !bezet(x, y) && !u?.op[celVan(x, y)] && topOp(x, y) < .45, gr = (x, y) => { let s = 0; for (const [a, b] of [[0, 0], [.4, 0], [-.4, 0], [0, .4], [0, -.4]]) s += groen2(x + a, y + b) ?? .3; return s / 5; };
  const weg = masker([...W.bgt.wegdeel, ...W.bgt.waterdeel, ...W.bgt.ondersteunendwegdeel].flatMap(polygonen).map(pg => pg.map(lok)), W.n, R);
  for (const p of W.panden) { if (p.weg || !/woning|boerderij/.test(p.soort) || p.opp < 32 || !p.voor) continue; let b = null; for (const g of gevels(p)) { if (g === p.voor || g.blind || g.len < 2.8 || g.onder - g.z0 > 1 || g.n[0] * p.voor.n[0] + g.n[1] * p.voor.n[1] > -.4) continue; const e = [(g.b[0] - g.a[0]) / g.len, (g.b[1] - g.a[1]) / g.len], pt = (t, d) => [g.a[0] + e[0] * t + g.n[0] * d, g.a[1] + e[1] * t + g.n[1] * d], nb = Math.max(2, Math.round(g.len / 1)), dp = []; for (let i = 0; i < nb; i++) { const t = (i + .5) * g.len / nb; let d = .9; while (d < 5.2) { const q = pt(t, d); if (!vrij(...q) || inMasker(weg, ...q) || gr(...q) > .12) break; d += .5; } dp.push(d - .5); }
      for (let i = 0; i < nb; i++) { let m = 9; for (let j = i; j < nb; j++) { m = Math.min(m, dp[j]); const w = (j - i + 1) * g.len / nb; if (m < 2.1) break; if (w < 2.4) continue; const o = Math.min(w, 7) * Math.min(m, 4); if (!b || o > b.o) b = { o, g, e, pt, t0: i * g.len / nb, t1: (j + 1) * g.len / nb, d: Math.min(m, 4.2) }; } } }
    if (!b) continue; const r = [b.pt(b.t0, .05), b.pt(b.t1, .05), b.pt(b.t1, b.d), b.pt(b.t0, b.d)]; uit.push(r); }
  W.terras = uit; return uit.length;
}
function blokGeo(r, top, diep) {            // vlak met opstaande randen; top = hoogte per punt
  const uit = [vlakGeo([r], top, false)], P = [], I = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length], o = P.length / 3, a = top(...p), b = top(...q); P.push(p[0], a, -p[1], q[0], b, -q[1], q[0], b - diep, -q[1], p[0], a - diep, -p[1]); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }); const z = maakGeo(P, null, {}, I); z.computeVertexNormals(); uit.push(z); return uit;
}
/* Objecten uit de topografie: afvalbakken, kasten, borden, abri's, brievenbussen */
function straatDingen(zet, bin) {
  const pt = (l, re) => (W.bgt[l] || []).filter(f => !re || re.test(`${f.properties.type || ''} ${f.properties.plus_type || ''}`)).map(f => { const c = f.geometry.type === 'Point' ? f.geometry.coordinates : f.geometry.type === 'Polygon' ? f.geometry.coordinates[0].reduce((a, p, i, l) => [a[0] + p[0] / l.length, a[1] + p[1] / l.length], [0, 0]) : null; return c && lok([c])[0]; }).filter(p => p && bin(p) && !inMasker(W.pandAlles, ...p)), vrij = (l, o, d) => l.filter(p => !(o || []).some(q => Math.hypot((q.p || q)[0] - p[0], (q.p || q)[1] - p[1]) < d)), bx = (b, h, d, x, y, z) => new THREE.BoxGeometry(b, h, d).translate(x, y, z), cil = (r, h, y) => new THREE.CylinderGeometry(r, r, h, 9).translate(0, y, 0), O = W.osm, dr = l => i => naarWeg(...l[i]);
  const bak = vrij(pt('bak', /afval|bak/), O?.bak, 2), con = pt('bak', /container|ondergronds/), kast = pt('kast'), bord = pt('bord', /verkeer|bord|^\s*$/), abri = pt('straatmeubilair', /abri/), bank = vrij(pt('straatmeubilair', /bank|picknick/), O?.bank, 2.5), post = pt('straatmeubilair', /brieven/), rek = vrij(pt('straatmeubilair', /fietsenrek/), O?.fiets, 4), zuil = pt('straatmeubilair', /reclame|zuil|informatie/);
  const md = (n, v) => modelGeo(straatmodel(n, v), true), ond = pt('bak', /ondergronds/), rol = con.filter(p => !ond.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < .3)), bakken = bak.filter(p => !con.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < .3)), bloem = pt('straatmeubilair', /bloem|planten/); bloem.push(...pt('bak', /bloem|planten/));
  zet(md('afvalbak'), M.opbouw, bakken, dr(bakken)); ['kgrijs', 'kblauw', 'koranje', 'kgroen'].forEach((k, i) => { const l = ond.filter((p, j) => j % 4 === i); zet(md('ondergronds', k), M.opbouw, l, dr(l)); }); zet(md('rolcontainer'), M.opbouw, rol, dr(rol)); zet(md('schakelkast'), M.opbouw, kast, dr(kast)); zet(md('brievenbus'), M.opbouw, post, dr(post)); zet(md('plantenbak'), M.opbouw, bloem, dr(bloem)); zet(voegSamen([cil(.03, 2.7, 1.35)]), M.paal, bord); zet(new THREE.CircleGeometry(.3, 18).rotateY(Math.PI / 2).translate(.05, 2.55, 0), M.bord, bord, i => naarWeg(...bord[i]) + Math.PI / 2);
  zet(voegSamen([bx(1.4, .08, 3.8, 0, 2.4, 0), bx(.08, 2.4, .08, -.62, 1.2, -1.8), bx(.08, 2.4, .08, -.62, 1.2, 1.8), bx(.35, .06, 2.2, -.35, .5, 0)]), M.paal, abri, dr(abri)); zet(voegSamen([bx(.03, 2.1, 3.6, -.62, 1.25, 0), bx(1.1, 2.1, .03, -.1, 1.25, -1.82)]), M.abri, abri, dr(abri)); zet(md('bank'), M.opbouw, bank, dr(bank));
  zet(voegSamen2([0, 1, 2, 3].map(i => modelGeo(straatmodel('nietje')).translate(0, 0, i * .8 - 1.2))), M.opbouw, rek, dr(rek)); zet(bx(.35, 2.7, 1.3, 0, 1.35, 0), M.kast, zuil, dr(zuil)); klok.push(`bakken ${bak.length + con.length}, kasten ${kast.length}, borden ${bord.length}, abri's ${abri.length}, bankjes ${bank.length}`);
}
/* Straatmeubilair, losse voorwerpen en terrassen: alleen als de gebruiker erom vraagt */
function bouwMeubels() {
  if (W.meubels || !W.straatKlaar) return; W.meubels = true; const { R, u } = W, bin = p => Math.abs(p[0]) < R && Math.abs(p[1]) < R, D = new THREE.Object3D();
  const pl = W.bgt.paal.filter(f => f.geometry.type === 'Point' && /licht/.test(f.properties.plus_type || '')).map(f => lok([f.geometry.coordinates])[0]).filter(bin);
  for (const q of W.osm?.lamp || []) if (bin(q) && !pl.some(e => (e[0] - q[0]) ** 2 + (e[1] - q[1]) ** 2 < 20)) pl.push(q);
  if (pl.length) {
    const lt = straatmodel('lantaarn'), m = new THREE.InstancedMesh(modelGeo(lt), M.opbouw, pl.length); m.userData.eigen = M.opbouw;
    pl.dr = pl.map(p => naarWeg(...p)); pl.forEach((p, i) => { D.position.set(p[0], loopRD(...p) - W.nul, -p[1]); D.rotation.y = pl.dr[i]; D.updateMatrix(); m.setMatrixAt(i, D.matrix); }); m.castShadow = true; W.G.meubel.add(m);
    const kop = new THREE.InstancedMesh(maakGeo(lt.licht.P, lt.licht.N, {}), M.lampkop, pl.length), vlek = new THREE.InstancedMesh(new THREE.CircleGeometry(8, 24).rotateX(-Math.PI / 2), M.lichtvlek, pl.length); pl.forEach((p, i) => { D.position.set(p[0], loopRD(...p) - W.nul, -p[1]); D.rotation.y = pl.dr[i]; D.updateMatrix(); kop.setMatrixAt(i, D.matrix); D.position.y += .09; D.updateMatrix(); vlek.setMatrixAt(i, D.matrix); }); vlek.renderOrder = 2; W.G.licht.add(kop, vlek);
  }
  const zet = (geo, mat, l, draai) => { if (!l.length) return; const m = new THREE.InstancedMesh(geo, mat, l.length); l.forEach((p, i) => { D.position.set(p[0], loopRD(...p) - W.nul, -p[1]); D.rotation.y = draai ? draai(i) : 0; D.updateMatrix(); m.setMatrixAt(i, D.matrix); }); m.castShadow = m.receiveShadow = true; m.userData.eigen = mat; W.G.meubel.add(m); };
  if (W.osm) {
    const o = W.osm, bx = (b, h, d, x, y, z) => new THREE.BoxGeometry(b, h, d).translate(x, y, z), bank = o.bank.filter(b => bin(b.p)), rek = []; for (const f of o.fiets) if (bin(f.p)) for (let i = 0; i < f.n; i++) rek.push([f.p[0] + (i - f.n / 2) * .8, f.p[1]]);
    zet(modelGeo(straatmodel('bank')), M.opbouw, bank.map(b => b.p), i => bank[i].d === bank[i].d ? Math.PI - bank[i].d * Math.PI / 180 : naarWeg(...bank[i].p) + Math.PI / 2);
    zet(modelGeo(straatmodel('afvalbak'), true), M.opbouw, o.bak.filter(bin), i => naarWeg(...o.bak.filter(bin)[i])); zet(modelGeo(straatmodel('paaltje')), M.opbouw, o.paaltje.filter(bin)); { const l = o.laad.filter(bin); zet(modelGeo(straatmodel('laadpaal'), true), M.opbouw, l, i => naarWeg(...l[i])); }
    zet(modelGeo(straatmodel('nietje'), true), M.opbouw, rek);
  }
  heel('straatdingen', () => straatDingen(zet, bin));
  if (u) heel('voorwerpen', () => { const K = kleurBouw();
    const kliko = [], rij = masker(W.bgt.wegdeel.filter(rijweg).flatMap(polygonen).map(pg => pg.map(lok)), W.n, R), straat = q => [3, 6, 9].some(d => [0, 1, 2, 3, 4, 5, 6, 7].some(k => inMasker(rij, q.x + Math.cos(k * .785) * d, q.y + Math.sin(k * .785) * d))); for (const q of u.kist) { const dicht2 = [2.5, 5].some(d => [0, 1, 2, 3, 4, 5, 6, 7].some(k => inMasker(W.pandAlles, q.x + Math.cos(k * .785) * d, q.y + Math.sin(k * .785) * d))); if (dicht2 && q.B < 1.05 && q.L < 2.1 && q.h > .85 && q.h < 1.4) { const n = Math.max(1, Math.round(q.L / .68)); for (let i = 0; i < n; i++) { const t = (i + .5) / n * q.L - q.L / 2; kliko.push([q.x + q.co * t, q.y + q.si * t, Math.atan2(q.si, q.co) + (h01(q.x, q.y) < .5 ? 0 : Math.PI), (h01(q.x, q.y) * 4 + i | 0) % 4]); } continue; } if (q.h < 1.25 && q.h > .5 && q.B > .9 && q.L > 1.2 && q.L < 4 && dicht2 && !straat(q)) q.zit = true; }   // de rest is niet te herkennen (vaak een auto of aanhanger van toen): liever niets dan een kaal blok
    ['kgroen', 'kgrijs', 'kblauw', 'koranje'].forEach((k, i) => { const l = kliko.filter(q => q[3] === i); zet(modelGeo(straatmodel('kliko', k)), M.opbouw, l, j => l[j][2]); });
    for (const q of u.parasol) parasol(K, q);
    K.mesh(M.opbouw, false, 'meubel'); zetZitjes(u.kist.filter(k => k.zit).map(k => ({ x: k.x, y: k.y, a: Math.atan2(k.si, k.co), s: 1 }))); });
  stijl();
}
function bouwStraat() {
  const { R } = W, bin = p => Math.abs(p[0]) < R && Math.abs(p[1]) < R, D = new THREE.Object3D();
  const fl = Math.round(R * 4), lijnvak = new Uint8Array(fl * fl), bezet = (x, y) => { const i = (x + R) * 2 | 0, j = (R - y) * 2 | 0; return i < 0 || j < 0 || i >= fl || j >= fl || !!lijnvak[j * fl + i]; }, merk = l => { for (let i = 0; i < l.length - 1; i++) { const d = Math.hypot(l[i + 1][0] - l[i][0], l[i + 1][1] - l[i][1]), k = Math.max(1, Math.ceil(d / .4)); for (let t = 0; t <= k; t++) { const x = l[i][0] + (l[i + 1][0] - l[i][0]) * t / k, y = l[i][1] + (l[i + 1][1] - l[i][1]) * t / k, a = (x + R) * 2 | 0, b = (R - y) * 2 | 0; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) if (a + u >= 0 && b + v >= 0 && a + u < fl && b + v < fl) lijnvak[(b + v) * fl + a + u] = 1; } } };
  const pleinM = masker(W.bgt.wegdeel.filter(f => /voetgangersgebied|woonerf/.test(f.properties.functie || '')).flatMap(polygonen).map(pg => pg.map(lok)), W.n, R);   // op een plein meet je parasols, geen hek
  const band = (soort, mat, h0, d, extra = [], min = .4, max = 2.8) => {
    const P = [], I = [], alle = extra.slice(); for (const f of W.bgt.scheiding_lijn) if (soort?.test(f.properties.plus_type || f.properties.type || '')) alle.push(...lijnen(f).map(lok)); { const had = new Set(); for (const e of alle) { const dd = e.b || d, q = rechter(e.l || e).filter((p, i, l) => !i || Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) > .04), h = e.h || (max < 5 && q.some(p => inMasker(pleinM, ...p) || inMasker(pleinM, p[0] + 1.2, p[1]) || inMasker(pleinM, p[0] - 1.2, p[1])) ? Math.min(h0, 1.1) : gemetenHoogte(q, h0, min, max)); if (q.length < 2) continue; merk(q); const rond = q.length > 3 && Math.hypot(q[0][0] - q.at(-1)[0], q[0][1] - q.at(-1)[1]) < .06, rn = q.slice(1).map((p, i) => { const l = Math.hypot(p[0] - q[i][0], p[1] - q[i][1]) || 1; return [-(p[1] - q[i][1]) / l, (p[0] - q[i][0]) / l]; }), hoekn = i => { const a = rn[i - 1] || (rond ? rn.at(-1) : rn[0]), b = rn[i] || (rond ? rn[0] : rn.at(-1)), k = 1 + a[0] * b[0] + a[1] * b[1]; return k < .35 ? b.map(v => v * dd / 2) : [(a[0] + b[0]) / k * dd / 2, (a[1] + b[1]) / k * dd / 2]; }; for (let i = 0; i < q.length - 1; i++) { const len = Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]), s = Math.max(1, Math.ceil(len / 4)); if (!len) continue; const sl = [q[i], q[i + 1]].map(a => a.map(v => Math.round(v * 20)).join()).sort().join(' '); if (had.has(sl)) continue; had.add(sl); const n0 = hoekn(i), n1 = hoekn(i + 1);
      for (let k = 0; k < s; k++) { const u = [k / s, (k + 1) / s].map(t => [q[i][0] + (q[i + 1][0] - q[i][0]) * t, q[i][1] + (q[i + 1][1] - q[i][1]) * t]); if (!bin(u[0]) || !bin(u[1])) continue; const o = P.length / 3; for (let w = 0; w < 2; w++) { const e = u[w], t = (k + w) / s, nx = n0[0] + (n1[0] - n0[0]) * t, ny = n0[1] + (n1[1] - n0[1]) * t, y = W.hoogteRD(...e) - W.nul; P.push(e[0] + nx, y - .3, -e[1] - ny, e[0] + nx, y + h, -e[1] - ny, e[0] - nx, y + h, -e[1] + ny, e[0] - nx, y - .3, -e[1] + ny); } for (const [a, b] of [[0, 1], [1, 2], [2, 3]]) I.push(o + a, o + b, o + 4 + a, o + b, o + 4 + b, o + 4 + a); } } } }
    if (P.length) { let g = maakGeo(P, null, {}, I).toNonIndexed(); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.userData.eigen = mat; W.G.straat.add(m); }
  };
  const kaal = !W.bgt.scheiding_lijn.length, O = W.osm; band(/^hek/, M.hek, 1.05, .05, kaal && O ? O.hek : []); band(/^muur/, M.muurtje, 1.2, .22, kaal && O ? O.muur : []); { const bg = W.bgt.vegetatieobject_vlak.filter(f => /haag/.test(f.properties.plus_type || f.properties.type || '')).flatMap(polygonen).map(p => lok(p[0])), hl = (O?.haag || []).filter(l => { const m = l[l.length >> 1]; return !bg.some(r => inVeelhoek(m, r) || r.some(q => Math.hypot(q[0] - m[0], q[1] - m[1]) < 1.2)); }); if (hl.length) band(null, M.haag, 1.3, .6, hl); } band(/geluid/, M.hek, 3, .2, [], 1.5, 9);
  const hg = []; for (const f of W.bgt.vegetatieobject_vlak) if (/haag/.test(f.properties.plus_type || f.properties.type || '')) for (const pg of polygonen(f)) {
    const r = knip(dicht(lok(pg[0])), R); if (r.length < 3) continue; const hh = gemetenHoogte([...r, r[0]], 1.25, .4, 3.4), y = (x, n) => W.hoogteRD(x, n) - W.nul + hh; merk([...r, r[0]]); hg.push(vlakGeo([r], y, false));
    const P = [], I = []; r.forEach((p, i) => { const q = r[(i + 1) % r.length], o = P.length / 3, a = y(...p), b = y(...q); P.push(p[0], a, -p[1], q[0], b, -q[1], q[0], b - hh - .25, -q[1], p[0], a - hh - .25, -p[1]); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }); const z = maakGeo(P, null, {}, I); z.computeVertexNormals(); hg.push(z);
  }
  if (hg.length) { const m = new THREE.Mesh(voegSamen(hg), M.haag); m.castShadow = m.receiveShadow = true; m.userData.eigen = M.haag; W.G.straat.add(m); }
  // muren met breedte, overkappingen en andere bouwsels op hun gemeten hoogte
  const vlakH = (r, anders, min, max) => { const xs = r.map(p => p[0]), ys = r.map(p => p[1]), l = []; for (let x = Math.min(...xs) + .2; x < Math.max(...xs); x += .5) for (let y = Math.min(...ys) + .2; y < Math.max(...ys); y += .5) if (inVeelhoek([x, y], r)) l.push(topOp(x, y)); if (l.length < 2) return gemetenHoogte([...r, r[0]], anders, min, max); const h = deelVan(l, .6); return h >= min && h <= max ? h : anders; };
  const mv = [], ob = [], randen = []; for (const f of W.bgt.scheiding_vlak || []) for (const pg of polygonen(f)) { const r = knip(dicht(lok(pg[0])), R); if (r.length < 3) continue; const opp = Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2, om = r.reduce((s, p, i) => s + Math.hypot(r[(i + 1) % r.length][0] - p[0], r[(i + 1) % r.length][1] - p[1]), 0), h = 2 * opp / om > 1 ? vlakH(r, .14, .3, 5) : vlakH(r, 1, .25, 5); merk([...r, r[0]]); if (pg.length > 1 || 2 * opp / om > 1) { randen.push({ l: [...r, r[0]], h: pg.length > 1 ? vlakH(r, .4, .14, 2) : .14 }); continue; } mv.push(...blokGeo(r, (x, y) => W.hoogteRD(x, y) - W.nul + h, h + .3)); }
  W.doeken = []; W.pleindak = []; groenKaart(); const K = kleurBouw(), wand = [], bebouwd = []; let nk = 0, ns = 0;
  for (const f of W.bgt.overigbouwwerk || []) { const t = `${f.properties.type || ''} ${f.properties.plus_type || ''}`; if (/bassin|bezink|windturbine/.test(t)) continue; for (const pg of polygonen(f)) { let r = knip(dicht(lok(pg[0])), R); if (r.length < 3 || r.filter(p => inMasker(W.pandAlles, ...p)).length > r.length * .7) continue; if (opp2(r) < 0) r = r.slice().reverse(); const licht = /overkapping|open loods|luifel/.test(t), klein = /schuur/.test(t), h = vlakH(r, klein ? 2.4 : 2.7, klein ? 1.6 : 1.9, 12), m = r.reduce((a, p) => a + W.hoogteRD(...p) / r.length, 0) - W.nul, hh = r.map(() => m + h); bebouwd.push(r); merk([...r, r[0]]); if (licht) { heel('overkapping', () => overkapping(K, r, hh)); nk++; } else if (klein || Math.abs(opp2(r)) < 60) { heel('schuur', () => schuur(K, wand, r, hh)); ns++; } else ob.push(...blokGeo(r, () => m + h, h + .4)); } }
  for (const [l, mat] of [[mv, M.muurtje], [ob, M.perron]]) if (l.length) { const m = new THREE.Mesh(voegSamen(l), mat); m.castShadow = m.receiveShadow = true; m.userData.eigen = mat; W.G.straat.add(m); }
  let eg = { schutting: [], haag: [] }, u = null; const f0 = W.df;
  if (f0) try {
    const { n, s: st } = f0, H = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = f0.a[j * n + i]; H[j * n + i] = v === v ? v - W.hoogteRD(-R + (i + .5) * st, R - (j + .5) * st) : 0; }
    const rails = W.bgt.spoor.flatMap(lijnen).map(lok).flatMap(l => l.slice(1).map((b, i) => { const a = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = -(b[1] - a[1]) / d * 3.6, y = (b[0] - a[0]) / d * 3.6; return [[[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]]]; })), pol = l => l.flatMap(polygonen).map(pg => pg.map(lok));
    const terrasM = terrasGrond(W.n);
    u = W.dingen = zoekDingen({ n, s: st, R, H, groen: groen2, bezet, pand: masker(W.panden.map(p => p.voet.map(lok)), n, R), weg: masker(pol(W.bgt.wegdeel.filter(f => rijweg(f) && !/voetgangersgebied|woonerf/.test(f.properties.functie || ''))), n, R), plein: terrasGrond(n), taboe: masker([...pol(W.bgt.waterdeel), ...pol(W.bgt.overbruggingsdeel), ...bebouwd.map(r => [r]), ...(W.stadions || []).map(r => [r]), ...(W.osm?.veld || []).map(r => [r]), ...rails], n, R),
      tussen: v => { for (const q of v.daken) merk([...q.r, q.r[0]]); eg = erfgrenzen((x, y) => bezet(x, y) || inMasker(terrasM, x, y)); return [...eg.schutting, ...eg.haag]; } });
  } catch (e) { console.warn(e); klok.push('FOUT dingen ' + e.message); }
  if (u) heel('voorwerpen', () => {
    for (const q of u.daken) heel('dak', () => { const g = q.r.reduce((a, p) => a + W.hoogteRD(...p) / q.r.length, 0) - W.nul, h = q.hk.map(v => v + g), op = (x, y) => q.op(x, y) + g; if (q.soort === 'schuur') { schuur(K, wand, q.r, q.r.length === 4 ? h : q.r.map(p => op(...p))); ns++; } else if (q.plein) { const K2 = kleurBouw(); overkapping(K2, q.r, q.r.map(p => op(...p)), op); W.pleindak.push({ m: K2.mesh(M.opbouw), d: W.doeken.at(-1) }); nk++; } else { overkapping(K, q.r, q.r.map(p => op(...p)), op); nk++; } });
    u.zonAantal = zonneveld(u.zon);
  });
  K.mesh(M.opbouw); if (wand.length) { const m = new THREE.Mesh(voegSamen(wand), M.schutting); m.castShadow = m.receiveShadow = true; m.userData.eigen = M.schutting; W.G.straat.add(m); }
  W.hagen = [...eg.haag, ...(u?.heg || [])]; band(null, M.schutting, 1.8, .07, [...eg.schutting, ...(u?.schut || []).map(q => ({ l: q.l, h: q.h }))]); band(null, M.haag, 1.4, .55, W.hagen); W.struiken = bouwStruiken(bezet, u?.struik || [], u?.op); const tt = heel('terras', () => terrassen(u, bezet)) || 0; W.bezet = bezet; bouwDoek(); const sr = stoepranden(); band(null, M.stoep, .075, .13, sr); band(null, M.stoep, .14, .2, randen); W.u = u; W.straatKlaar = true; klok.push(`schuurtjes ${ns}, overkappingen ${nk}, terrassen ${tt}, parasols ${u?.parasol.length || 0}, zonnepanelen op de grond ${u?.zonAantal || 0}, losse voorwerpen ${u?.kist.length || 0}, stoepranden ${sr.length}, schuttingen ${eg.schutting.length + (u?.schut.length || 0)}, hagen ${W.hagen.length}, struiken ${W.struiken}, muurvlakken ${mv.length / 2}`);
  stijl();
}

/* ---- bomen uit de hoogtemeting: oppervlak min maaiveld, buiten gebouwen ---- */
/* hoogtekaart van de daken: bladeren die in een gebouw zouden steken, worden niet getekend */
/* Kale boom: stam en takken, voor de wintermaanden */
function kaleBoom(seed, smal) {
  const r = rnd(seed), P = [], N = [], T = [], C = [], tak = (a, d, l, dik, diep) => { const b = [a[0] + d[0] * l, a[1] + d[1] * l, a[2] + d[2] * l], h = Math.abs(d[1]) > .9 ? [1, 0, 0] : [0, 1, 0], u = [d[1] * h[2] - d[2] * h[1], d[2] * h[0] - d[0] * h[2], d[0] * h[1] - d[1] * h[0]], ul = Math.hypot(...u), U1 = u.map(v => v / ul), V1 = [d[1] * U1[2] - d[2] * U1[1], d[2] * U1[0] - d[0] * U1[2], d[0] * U1[1] - d[1] * U1[0]], z = diep > 1 ? 3 : 4, k = .85 + r() * .3, q = (p, t, w) => { const n = U1.map((v, i) => v * Math.cos(t) + V1[i] * Math.sin(t)); return [p.map((v, i) => v + n[i] * w * (i === 1 ? .45 : 1)), n]; }; for (let i = 0; i < z; i++) { const t0 = i / z * 6.2832, t1 = (i + 1) / z * 6.2832, A = q(a, t0, dik), B = q(a, t1, dik), D = q(b, t1, dik * .6), E = q(b, t0, dik * .6); for (const [p, n] of [A, B, D, A, D, E]) { P.push(...p); N.push(...n); T.push(.02, .98); C.push(1.05 * k, .74 * k, .72 * k); } }
    if (diep > 3) return; const nT = diep ? 3 : smal ? 6 : 7; for (let i = 0; i < nT; i++) { const t = diep ? .45 + .55 * (i + r() * .6) / nT : .32 + .62 * i / nT, a2 = a.map((v, j) => v + d[j] * l * t), an = i * 2.4 + r(), op = smal ? 1.1 : .35 + r() * .5, w = [Math.cos(an), 0, Math.sin(an)], m = [0, 1, 2].map(j => (diep ? d[j] * .75 : 0) + w[j] * (smal ? .45 : .9) + (j === 1 ? op * .5 : 0)), ml = Math.hypot(...m); tak(a2, m.map(v => v / ml), l * (diep ? .5 : smal ? .34 : .62) * (.8 + r() * .4), dik * (diep ? .5 : .45), diep + 1); } };
  tak([0, -.02, 0], [0, 1, 0], .72, .07, 0); let mx = 0, my = 0; for (let i = 0; i < P.length; i += 3) { mx = Math.max(mx, Math.hypot(P[i], P[i + 2])); my = Math.max(my, P[i + 1]); } for (let i = 0; i < P.length; i += 3) { P[i] *= 1 / mx; P[i + 2] *= 1 / mx; P[i + 1] *= 1 / my; } return maakGeo(P, N, { uv: [T, 2], color: [C, 3], aK: [P.slice(), 3] });
}
let KAAL = null, seizoenNu = '';
function seizoen(dwing) {
  if (!W.G) return; const d = (Z.m || 0) * 31 + (Z.d || 1), aan = $('lSeizoen').checked, s = !aan ? 'zomer' : d > 11 * 31 - 6 || d < 3 * 31 + 8 ? 'winter' : d > 9 * 31 + 8 ? 'herfst' : d < 4 * 31 ? 'lente' : 'zomer'; if (s === seizoenNu && !dwing) return; seizoenNu = s; if (s === 'winter' && !KAAL) KAAL = { 0: [kaleBoom(5), kaleBoom(6)], 2: [kaleBoom(7, true), kaleBoom(8, true)] }; const k = new THREE.Color(), h = {};
  for (const m of W.G.boom.children) { const b = m.userData.boom; if (!b || b[0] === 1) continue; m.geometry = s === 'winter' ? KAAL[b[0]][b[1]] : BOOM[b[0]].echt[b[1]]; m.userData.kl ||= m.instanceColor.array.slice(); const a = m.instanceColor.array, o = m.userData.kl; for (let i = 0; i < m.count; i++) { k.setRGB(o[i * 3], o[i * 3 + 1], o[i * 3 + 2]); const q = h01(i, b[0] * 7 + b[1]); if (s === 'winter') k.setRGB(.16 + q * .07, .14 + q * .06, .115 + q * .05); else if (s === 'herfst') { k.getHSL(h); k.setHSL(.045 + q * .10, .55, h.l * 1.05); } else if (s === 'lente') { k.getHSL(h); k.setHSL(h.h - .015, h.s * 1.1, h.l * 1.22); } a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; } m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); }
  teken();
}
/* hoogtekaart */
function dakMasker() {
  const R = W.R, px = 1024, k = px / (2 * R), c = document.createElement('canvas'); c.width = c.height = px; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, px, px); g.lineWidth = .5 * k;
  for (const p of W.panden.filter(p => !p.weg).sort((a, b) => a.H - b.H)) { const v = clamp(Math.round((p.grond + p.H - W.nul + 30) / 150 * 255), 1, 255); g.fillStyle = g.strokeStyle = `rgb(${v},${v},${v})`; g.beginPath(); for (const q of p.voet) { lok(q).forEach((a, i) => g[i ? 'lineTo' : 'moveTo']((a[0] + R) * k, (R - a[1]) * k)); g.closePath(); } g.fill(); g.stroke(); }
  W.dakTex?.dispose(); const t = W.dakTex = new THREE.CanvasTexture(c); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; U.dak.value = t; U.dakR.value = R;
}
function bouwBomen() {
  const { n, step, R, dsm, dtm, ruw } = W, K = new Float32Array(n * n), pm = W.pandAlles || new Uint8Array(n * n), wm = W.waterMasker || new Uint8Array(n * n);
  const brug = masker((W.bgt?.overbruggingsdeel || []).flatMap(polygonen).map(pg => pg.map(lok)), n, R), grond = vulGaten(ruw, n), v = Math.max(1, Math.round(1 / step));
  // boven het spoor staan masten en draden, geen bomen
  const rail = (W.bgt?.spoor || []).filter(f => !/tram/.test(f.properties.functie || '')).flatMap(lijnen).map(lok).flatMap(l => l.slice(1).map((b, i) => { const a = l[i], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = -(b[1] - a[1]) / d * 4.2, y = (b[0] - a[0]) / d * 4.2; return [[[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]]]; })); for (const q of rail) { const m = q[0], x0 = clamp(((Math.min(...m.map(v => v[0])) + R) / step | 0) - 1, 0, n - 1), x1 = clamp(((Math.max(...m.map(v => v[0])) + R) / step | 0) + 1, 0, n - 1), y0 = clamp(((R - Math.max(...m.map(v => v[1]))) / step | 0) - 1, 0, n - 1), y1 = clamp(((R - Math.min(...m.map(v => v[1]))) / step | 0) + 1, 0, n - 1); for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (inVeelhoek([-R + (i + .5) * step, R - (j + .5) * step], m)) brug[j * n + i] = 1; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const p = j * n + i; let dichtbij = brug[p]; for (let a = -v; a <= v && !dichtbij; a++) for (let b = -v; b <= v; b++) { const y = j + a, x = i + b; if (x >= 0 && y >= 0 && x < n && y < n && pm[y * n + x]) { dichtbij = 1; break; } }
    const h = dsm[p] - grond[p]; K[p] = !dichtbij && h > 0 && h < 45 ? h : 0;
  }
  const G = new Float32Array(n * n); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const p = j * n + i; G[p] = (K[p] * 4 + (K[p - 1] + K[p + 1] + K[p - n] + K[p + n]) * 2 + K[p - n - 1] + K[p - n + 1] + K[p + n - 1] + K[p + n + 1]) / 16; }
  let bomen = [];
  for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
    const p = j * n + i, h = G[p]; if (h < 2.4 || wm[p] && h < 4) continue; const r = clamp(Math.round((.9 + h * .13) / step), 1, 5); let top = true, vol = 0, tel = 0;
    for (let a = -r; a <= r && top; a++) for (let b = -r; b <= r; b++) { const y = j + a, x = i + b; if (x < 0 || y < 0 || x >= n || y >= n) continue; const q = G[y * n + x]; if (q > h || (q === h && y * n + x < p)) { top = false; break; } tel++; if (q > h * .4) vol++; }
    if (!top || vol < Math.max(4, tel * .28)) continue;
    let kr = 0; for (let k = 0; k < 8; k++) { const dx = Math.cos(k * .785), dy = Math.sin(k * .785); let d = 1, vo = h; for (; d < 9 / step; d++) { const q = G[clamp(Math.round(j + dy * d), 0, n - 1) * n + clamp(Math.round(i + dx * d), 0, n - 1)]; if (q < h * .38 || q > vo + .35) break; vo = q; } kr += d; }
    const piek = Math.max(h, K[p] * .97); bomen.push({ x: -R + (i + .5) * step, y: R - (j + .5) * step, h: piek, r: clamp(kr / 8 * step * 1.05, .9, Math.max(1.3, piek * .52)) });
  }
  // bruggen, kappen en perrondaken zijn vlak: daar staat geen boom, ook al steekt er iets boven de grond uit
  { const f = W.df, hoog = f && ((x, y) => { const i = Math.floor((x + R) / f.s), j = Math.floor((R - y) / f.s); return i < 0 || j < 0 || i >= f.n || j >= f.n ? NaN : f.a[j * f.n + i]; }), kap = masker([...(W.bgt?.overigbouwwerk || []).flatMap(polygonen).map(pg => pg.map(lok)), ...(W.doeken || []).map(q => [q.r])], n, R), voor = bomen.length;
    bomen = bomen.filter(b => { const p = clamp((R - b.y) / step | 0, 0, n - 1) * n + clamp((b.x + R) / step | 0, 0, n - 1); if (kap[p] && b.h < 14) return false; const d = W.brugBij?.(b.x, b.y, 6.5) ?? null; if (wm[p]) { const s = Math.max(1, Math.round(3.5 / step)); let land = false; for (let a = -s; a <= s && !land; a++) for (let c = -s; c <= s; c++) { const q = p + a * n + c; if (q >= 0 && q < n * n && !wm[q]) { land = true; break; } } if (!land) return false; } if (d !== null && (wm[p] || grond[p] + b.h < d + 2.5)) return false; const g = hoog ? gladheid(hoog, b.x, b.y, Math.max(1.8, 2.4 * f.s / .5 * .8), f.s) : null; return !(g > .6); }); klok.push(`geen boom maar kap of brug: ${voor - bomen.length}`); }
  // lage bollen op bestrating die niet groen zijn en niet als boom bekend staan, zijn parasols en kramen
  if (W.bgt) { const plein = masker(W.bgt.wegdeel.filter(f => /voet|woonerf/.test(f.properties.functie || '')).flatMap(polygonen).map(pg => pg.map(lok)), n, R), bekend = [...(W.bgt.vegetatieobject_punt || []).filter(f => f.geometry.type === 'Point').map(f => lok([f.geometry.coordinates])[0]), ...(W.osm?.boom || []).map(b => b.p)]; bomen = bomen.filter(b => b.h > 4.6 || !inMasker(plein, b.x, b.y) || (groen2(b.x, b.y) ?? 0) > .16 || bekend.some(p => Math.hypot(p[0] - b.x, p[1] - b.y) < 2)); }
  // bekende bomen uit de topografie erbij als de hoogtemeting ze miste
  for (const f of W.bgt?.vegetatieobject_punt || []) {
    if (f.geometry.type !== 'Point' || !/boom/.test(f.properties.plus_type || f.properties.type || '')) continue; const [x, y] = lok([f.geometry.coordinates])[0]; if (Math.abs(x) > R - 1 || Math.abs(y) > R - 1) continue;
    if (bomen.some(b => (b.x - x) ** 2 + (b.y - y) ** 2 < Math.max(9, b.r * b.r * .8))) continue; bomen.push({ x, y, h: 5.5, r: 1.6, gok: true });
  }
  for (const b of W.osm?.boom || []) { const [x, y] = b.p; if (Math.abs(x) > R - 1 || Math.abs(y) > R - 1) continue; const t = bomen.find(t => (t.x - x) ** 2 + (t.y - y) ** 2 < Math.max(9, t.r * t.r * .8)); if (t) { if (b.naald) t.naald = true; } else bomen.push({ x, y, gok: !b.h, h: b.h || 6, r: b.r || (b.h ? b.h * .28 : 1.7), naald: b.naald }); }
  // kronen passen naast de gebouwen: wat binnen een pand staat of eigenlijk een dakrand is, vervalt
  { const V = 24, vak = new Map(), ring = W.panden.filter(p => !p.weg && p.rr?.length > 2); for (const p of ring) { const xs = p.rr.map(q => q[0]), ys = p.rr.map(q => q[1]); for (let i = Math.floor((Math.min(...xs) - 10) / V); i <= Math.floor((Math.max(...xs) + 10) / V); i++) for (let j = Math.floor((Math.min(...ys) - 10) / V); j <= Math.floor((Math.max(...ys) + 10) / V); j++) { const k = i + '|' + j; (vak.get(k) || vak.set(k, []).get(k)).push(p); } }
    bomen = bomen.filter(b => { b.r = Math.min(b.r, b.h * .48); for (const p of vak.get(Math.floor(b.x / V) + '|' + Math.floor(b.y / V)) || []) { if (inVeelhoek([b.x, b.y], p.rr)) return false; let d = 1e9; for (let i = 0, j = p.rr.length - 1; i < p.rr.length; j = i++) { const [ax, ay] = p.rr[j], ex = p.rr[i][0] - ax, ey = p.rr[i][1] - ay, t = clamp(((b.x - ax) * ex + (b.y - ay) * ey) / (ex * ex + ey * ey || 1), 0, 1); d = Math.min(d, Math.hypot(b.x - ax - ex * t, b.y - ay - ey * t)); } if (d < .5 || (d < 2 && Math.abs(b.h - p.H) < 1.4)) return false; if (b.h * .3 < p.H) b.r = Math.min(b.r, Math.max(.7, d * .97)); } return b.r > .6; }); }
  if (W.hagen?.length) { const V = new Set(), c = (x, y) => Math.round(x) + '|' + Math.round(y); for (const q of W.hagen) for (let i = 0; i < q.l.length - 1; i++) { const [a, b] = [q.l[i], q.l[i + 1]], k = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5) || 1; for (let t = 0; t <= k; t++) V.add(c(a[0] + (b[0] - a[0]) * t / k, a[1] + (b[1] - a[1]) * t / k)); } bomen = bomen.filter(b => b.h > 4.2 || !V.has(c(b.x, b.y))); }
  if (W.dingen) bomen = bomen.filter(b => b.h > 5 || !W.dingen.daken.some(q => Math.hypot(q.r[0][0] - b.x, q.r[0][1] - b.y) < 40 && inVeelhoek([b.x, b.y], krap(q.r, -.4))));
  if (W.stadions?.length) bomen = bomen.filter(b => !W.stadions.some(r => inVeelhoek([b.x, b.y], r)));
  const max = TOUCH ? 1500 : 5000; if (bomen.length > max) { const r = rnd(3); bomen = bomen.map(b => [r(), b]).sort((a, b) => a[0] - b[0]).slice(0, max).map(b => b[1]); }
  const naald = masker((W.bgt?.begroeidterreindeel || []).filter(f => /naald/.test(f.properties.fysiek_voorkomen)).flatMap(polygonen).map(pg => pg.map(lok)), n, R), r = rnd(9), bak = {};
  for (const b of bomen) { const p = clamp((R - b.y) / step | 0, 0, n - 1) * n + clamp((b.x + R) / step | 0, 0, n - 1), s = naald[p] || b.naald ? 1 : b.r / b.h < .17 && b.h > 7 ? 2 : r() < .05 ? 1 : 0; b.s = s; b.v = r() < .5 ? 0 : 1; (bak[s + '' + b.v] ||= []).push(b); }
  const D = new THREE.Object3D(), kl = new THREE.Color(), perSoort = {};
  const zet = (m, l, kleuren) => { l.forEach((b, i) => { D.position.set(b.x, grond[clamp((R - b.y) / step | 0, 0, n - 1) * n + clamp((b.x + R) / step | 0, 0, n - 1)] - W.nul - .05, -b.y); D.scale.set(b.r, b.h, b.r); D.rotation.y = b.x * 7.1; D.updateMatrix(); m.setMatrixAt(i, D.matrix); (b.ref ||= []).push([m, i]); if (kleuren) { kl.setHSL(b.s === 1 ? .33 + r() * .05 : .21 + r() * .06, .20 + r() * .14, b.s === 1 ? .15 + r() * .05 : .21 + r() * .09); m.setColorAt(i, kl); } }); m.castShadow = m.receiveShadow = true; m.userData.deelGeo = true; m.computeBoundingSphere(); };
  for (const k in bak) { const l = bak[k], m = new THREE.InstancedMesh(BOOM[k[0]].echt[k[1]], M.blad, l.length); zet(m, l, true); m.userData.boom = [+k[0], +k[1]]; m.userData.bomen = l; W.G.boom.add(m); (perSoort[k[0]] ||= []).push(...l); }
  for (const k in perSoort) { const m = new THREE.InstancedMesh(BOOM[k].maq, M.boomMaq, perSoort[k].length); zet(m, perSoort[k], false); m.userData.bomen = perSoort[k]; W.G.boomMaq.add(m); }
  W.bomen = bomen; const weg = W.bomenWeg; W.bomenWeg = []; for (const q of weg) { const t = bomen.filter(t => !t.weg).map(t => [t, Math.hypot(t.x - q[0], t.y - q[1])]).sort((a, b) => a[1] - b[1])[0]; if (t && t[1] < 1.5) boomWeg(t[0], true); } dakMasker(); seizoen(true); toonVerborgen();
}
/* Perceelgrenzen: dikke lijnen die over het maaiveld lopen, met een laag schermpje zodat ze ook bij hoogteverschil zichtbaar blijven */
const lijnMat = (k, d, o, diep) => { const m = new LineMaterial({ color: k, linewidth: d, transparent: true, opacity: o, depthTest: diep, depthWrite: false }); m.resolution.set(innerWidth, innerHeight); return m; };
M.pRand = lijnMat('#ffffff', 3.6, .5, true); M.pLijn = lijnMat('#d8452f', 1.9, .9, true); M.pDoor = lijnMat('#d8452f', 1.2, .2, false); M.pKies = lijnMat('#0b57d0', 6, 1, false);
M.scherm = new THREE.MeshBasicMaterial({ color: '#d8452f', transparent: true, opacity: .13, side: THREE.DoubleSide, depthWrite: false }); M.schermKies = new THREE.MeshBasicMaterial({ color: '#0b57d0', transparent: true, opacity: .3, side: THREE.DoubleSide, depthWrite: false });
function langsGrond(ringen, stap = 1.5) {        // lijnstukken over het maaiveld, binnen het gebied
  const P = [], R = W.R, had = new Set(), pk = a => Math.round(a[0] * 10) + ',' + Math.round(a[1] * 10); for (const q of ringen) for (let i = 0; i < q.length - 1; i++) { const ka = pk(q[i]), kb = pk(q[i + 1]), sl = ka < kb ? ka + ' ' + kb : kb + ' ' + ka; if (had.has(sl)) continue; had.add(sl); const s = Math.max(1, Math.ceil(Math.hypot(q[i + 1][0] - q[i][0], q[i + 1][1] - q[i][1]) / stap)); for (let k = 0; k < s; k++) { const u = [k / s, (k + 1) / s].map(t => [q[i][0] + (q[i + 1][0] - q[i][0]) * t, q[i][1] + (q[i + 1][1] - q[i][1]) * t]); if (u.some(e => Math.abs(e[0]) > R || Math.abs(e[1]) > R)) continue; for (const e of u) P.push(e[0], W.hoogteRD(...e) - W.nul + .34, -e[1]); } } return P;
}
function dikkeLijn(P, mat, orde) { const g = new LineSegmentsGeometry(); g.setPositions(P); const l = new LineSegments2(g, mat); l.renderOrder = orde; l.frustumCulled = false; return l; }
function schermpje(P, h, mat) { const Q = [], I = []; for (let i = 0; i < P.length; i += 6) { const o = Q.length / 3; Q.push(P[i], P[i + 1] - .3, P[i + 2], P[i + 3], P[i + 4] - .3, P[i + 5], P[i + 3], P[i + 4] + h, P[i + 5], P[i], P[i + 1] + h, P[i + 2]); I.push(o, o + 1, o + 2, o, o + 2, o + 3); } const m = new THREE.Mesh(maakGeo(Q, null, {}, I), mat); m.renderOrder = 4; return m; }
function naambord(t, x, y, h) {
  const c = document.createElement('canvas'), g = c.getContext('2d'); g.font = '600 40px "Instrument Sans",sans-serif'; const b = Math.ceil(g.measureText(t).width) + 28; c.width = b; c.height = 58; g.font = '600 40px "Instrument Sans",sans-serif'; g.fillStyle = '#ffffffeb'; g.beginPath(); g.roundRect(0, 0, b, 58, 12); g.fill(); g.fillStyle = '#a81c0d'; g.textBaseline = 'middle'; g.fillText(t, 14, 31);
  const m = new THREE.SpriteMaterial({ map: tex(c), depthTest: false, transparent: true }), s = new THREE.Sprite(m); s.position.set(x, W.hoogteRD(x, y) - W.nul + .6, -y); s.scale.set(h * b / 58, h, 1); s.renderOrder = 8; return s;
}
const haalPercelen = bb => haal(url(API.kad, { service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'kadastralekaart:Perceel', outputFormat: 'application/json', srsName: 'EPSG:28992', count: 1000, bbox: bb.join() }), 'json', 2);
const kadAan = () => S.stijl === 'kad' || $('lPerceel').checked;
async function bouwPerceel() {
  if (W.perceelBezig || !W.hoogte) return; W.perceelBezig = true; const gen = S.gen, R = W.R;
  try {
    const j = await W.percelen || await (W.percelen = haalPercelen([W.cx - R, W.cy - R, W.cx + R, W.cy + R])); if (gen !== S.gen) return;
    const P = langsGrond(j.features.flatMap(f => polygonen(f).flat().map(lok))), G = W.G.perceel; if (!P.length) return;
    G.add(dikkeLijn(P, M.pDoor, 5), dikkeLijn(P, M.pRand, 6), dikkeLijn(P, M.pLijn, 7), schermpje(P, .45, M.scherm));
    const nrs = j.features.map(f => f.properties).filter(p => p.perceelnummerPlaatscoordinaatX).map(p => ({ t: `${p.sectie} ${p.perceelnummer}`, x: p.perceelnummerPlaatscoordinaatX - W.cx, y: p.perceelnummerPlaatscoordinaatY - W.cy, h: clamp(Math.sqrt(p.kadastraleGrootteWaarde || 100) * .09, .9, 3) })).filter(p => Math.abs(p.x) < R && Math.abs(p.y) < R).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)).slice(0, TOUCH ? 150 : 400); for (const p of nrs) G.add(naambord(p.t, p.x, p.y, p.h)); teken();
  } catch (e) { W.perceelBezig = false; console.warn(e); toast('De perceelgrenzen konden niet worden geladen. Probeer het zo nog eens.'); }
}
function kiesPerceel(f) {                       // aangetikt perceel: vlak, rand en scherm in blauw
  const pg = polygonen(f).map(r => r.map(lok)), P = langsGrond(pg.flat(), 1), V = []; if (!P.length) return; const xs = P.filter((_, i) => i % 3 === 0), zs = P.filter((_, i) => i % 3 === 2), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), st = Math.max(.5, Math.max(x1 - x0, z1 - z0) / 160), binnen = (x, y) => pg.some(r => inVeelhoek([x, y], r[0]) && !r.slice(1).some(g => inVeelhoek([x, y], g)));
  for (let x = x0; x < x1; x += st) for (let z = z0; z < z1; z += st) if (binnen(x + st / 2, -(z + st / 2))) { const h = (a, b) => W.hoogte(a, b) + .13, a = [x, h(x, z), z], b = [x + st, h(x + st, z), z], c = [x + st, h(x + st, z + st), z + st], d = [x, h(x, z + st), z + st]; V.push(...a, ...d, ...b, ...b, ...d, ...c); }
  if (V.length) W.G.kies.add(new THREE.Mesh(maakGeo(V), M.schermKies)); W.G.kies.add(schermpje(P, 2.2, M.schermKies), dikkeLijn(P, M.pKies, 9)); teken();
}

/* ---- echte gevelfoto's ---- */
/* Muurvlakken in hetzelfde vlak samenvoegen tot gevels; a links en b rechts, van buiten gezien */
function gevels(p) {
  if (p.weg || p.typeM) return []; if (p.gg) return p.gg; const at = W.batches[p.bi].muur.geometry.attributes.position.array, m = new Map();
  for (const d of p.gev) { const l = Math.hypot(...d.n), n = [d.n[0] / l, d.n[1] / l], x = at[d.s * 3], z = at[d.s * 3 + 2], hoek = Math.round(Math.atan2(n[1], n[0]) / (Math.PI / 24)), k = hoek + '|' + Math.round((x * n[0] + z * n[1]) / 1.2); let g = m.get(k); if (!g) m.set(k, g = { k, n3: n, d: [], u0: 1e9, u1: -1e9, z0: p.grond - W.nul, z1: -1e9, onder: 1e9, v: -1e9 }); g.d.push(d); for (let i = d.s; i < d.s + d.c; i++) { const u = at[i * 3] * g.n3[1] - at[i * 3 + 2] * g.n3[0], y = at[i * 3 + 1]; g.u0 = Math.min(g.u0, u); g.u1 = Math.max(g.u1, u); g.z1 = Math.max(g.z1, y); g.onder = Math.min(g.onder, y); g.v = Math.max(g.v, at[i * 3] * g.n3[0] + at[i * 3 + 2] * g.n3[1]); } }
  return p.gg = [...m.values()].filter(g => g.u1 - g.u0 > 1.4 && g.z1 - g.z0 > 1.8).map(g => { const e = [g.n3[1], -g.n3[0]], pt = u => [e[0] * u + g.n3[0] * g.v, -(e[1] * u + g.n3[1] * g.v)]; return Object.assign(g, { p, e, a: pt(g.u0), b: pt(g.u1), n: [g.n3[0], -g.n3[1]], len: g.u1 - g.u0, H: g.z1 - g.z0 }); });
}
function fotoMesh(lijst, texture, W0, H0) {       // lijst: [{g, x, y, w, h}] in pixels van de texture
  const P = [], N = [], T = [], reeks = []; for (const { g, x, y, w, h } of lijst) { const at = W.batches[g.p.bi].muur.geometry.attributes.position.array, s0 = P.length / 3; if (g.p.weg) continue; for (const d of g.d) for (let i = d.s; i < d.s + d.c; i++) { const X = at[i * 3], Y = at[i * 3 + 1], Z = at[i * 3 + 2], u = clamp((X * g.e[0] + Z * g.e[1] - g.u0) / g.len, 0, 1), v = clamp((Y - g.z0) / g.H, 0, 1); P.push(X + g.n3[0] * .04, Y, Z + g.n3[1] * .04); N.push(g.n3[0], 0, g.n3[1]); T.push((x + .5 + u * (w - 1)) / W0, 1 - (y + .5 + (1 - v) * (h - 1)) / H0); } reeks.push([g.p, s0, P.length / 3 - s0]); }
  if (!P.length) return; const mat = new THREE.MeshStandardMaterial({ map: texture, roughness: .85, emissiveMap: texture, emissive: '#ffffff', emissiveIntensity: .16, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), m = new THREE.Mesh(maakGeo(P, N, { uv: [T, 2] }), mat); m.receiveShadow = true; W.G.foto.add(m); for (const [p, s, c] of reeks) (p.fg ||= []).push({ m, s, c }); teken(); return m;
}
/* ---- echte gevels uit luchtfoto's (lucht.js) ----
   Gebouwen staan op luchtfoto's nooit precies recht: per jaar zie je een andere kant. Daaruit komen steenkleur, ramen en deuren, overal in Nederland. */
async function luchtGevels(nog) {
  const rij = 'Gevels', { cx, cy, R } = W, pan = W.panden.filter(p => !p.weg && p.dr.length).map(p => ({ p, m: p.mid, H: p.H, r: p.dr })); if (!pan.length) return meld(rij, 'niet hier'); meld(rij, 'zoeken');
  // 1. kleine beelden van alle jaren: hoe schuin staat elk gebouw erop?
  const nk = Math.min(2048, Math.round(2 * R / .25)), jaren = []; let af = 0;
  await parallel(JAREN.map((laag, i) => async () => { try { const b = await haalBeeld(laag, cx, cy, R, nk); if (!nog()) return; let l = []; for (let i = 0; i < b.d.length; i += 4 * 97) l.push((b.d[i] + b.d[i + 1] + b.d[i + 2]) / 3); l.sort((a, b) => a - b); jaren.push({ i, laag, jaar: laag.slice(0, 4), m: l[l.length >> 1], K: await schatK(b, pan), b }); } catch (e) { console.warn(e.message); } if (nog()) meld(rij, `kijkhoek ${++af} van ${JAREN.length}`); }), 3);
  if (!nog()) return; if (!jaren.length) return meld(rij, 'niet hier'); jaren.sort((a, b) => a.i - b.i);
  for (const j of jaren) { let s = 0, g = 0; j.K.forEach((k, q) => { if (k[2] > .3) { const w = Math.min(12, pan[q].H); s += Math.hypot(k[0], k[1]) * w; g += w; } }); j.scheef = g ? s / g : 9; }
  const recht = j => { const raakt = new Set(); j.K.forEach((k, q) => { const p = pan[q].p; if (k[2] < .3) return; p.kf = k; const b = W.batches[p.bi].dak.geometry.attributes, [s, c] = p.dak, P = p.weg && p.kopie?.dak || null; for (let i = 0; i < c; i++) { const x = P ? P[i * 3] : b.position.array[(s + i) * 3], y = P ? P[i * 3 + 1] : b.position.array[(s + i) * 3 + 1], z = P ? P[i * 3 + 2] : b.position.array[(s + i) * 3 + 2], h = Math.max(0, y + W.nul - p.grond); b.uv.array[(s + i) * 2] = clamp((x + k[0] * h + R) / (2 * R), 0, 1); b.uv.array[(s + i) * 2 + 1] = clamp((-z + k[1] * h + R) / (2 * R), 0, 1); } raakt.add(b.uv); }); for (const u of raakt) u.needsUpdate = true; };
  const schoon = () => {                     // schuin afgebeelde daken van de grond halen: anders zie je elk dak twee keer
    const bron = W.fotoTex?.image; if (!bron) return; vlekkenAf(); const c = document.createElement('canvas'); c.width = c.height = bron.width; const g = c.getContext('2d'), k = c.width / (2 * R); g.drawImage(bron, 0, 0); const vol = (x, y) => { const i = (x + R) / W.step | 0, j = (R - y) / W.step | 0; return i < 0 || j < 0 || i >= W.n || j >= W.n || W.pandAlles?.[j * W.n + i]; };
    for (const { p } of pan) { const q = p.kf; if (!q) continue; const sx = q[0] * p.H, sy = q[1] * p.H, l = Math.hypot(sx, sy); if (l < .15) continue; const rs = p.voet.map(lok), al = rs.flat(), dx = sx * (1 + .5 / l), dy = sy * (1 + .5 / l), voor = al.filter(a => (a[0] - p.mid[0]) * sx + (a[1] - p.mid[1]) * sy > 0); if (voor.filter(a => vol(a[0] + sx + dx * .6, a[1] + sy + dy * .6)).length > voor.length * .6) continue;
      const m = .15, x0 = Math.max(0, Math.floor((Math.min(...al.map(a => a[0])) + Math.min(0, sx) - m + R) * k)), x1 = Math.min(c.width, Math.ceil((Math.max(...al.map(a => a[0])) + Math.max(0, sx) + m + R) * k)), y0 = Math.max(0, Math.floor((R - Math.max(...al.map(a => a[1])) - Math.max(0, sy) - m) * k)), y1 = Math.min(c.height, Math.ceil((R - Math.min(...al.map(a => a[1])) - Math.min(0, sy) + m) * k)); if (x1 <= x0 || y1 <= y0) continue;
      g.save(); g.beginPath(); for (let t = 0; t <= 1.001; t += 1 / Math.max(1, Math.ceil(l / 1.2))) for (const v of rs) { v.forEach((a, i) => { const b = 1 + m * 2 / Math.max(3, Math.hypot(a[0] - p.mid[0], a[1] - p.mid[1])); g[i ? 'lineTo' : 'moveTo']((p.mid[0] + (a[0] - p.mid[0]) * b + sx * t + R) * k, (R - p.mid[1] - (a[1] - p.mid[1]) * b - sy * t) * k); }); g.closePath(); } g.clip(); g.drawImage(bron, x0 + dx * k, y0 - dy * k, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0); g.restore(); }
    try { brugWeg(g, bron, k); } catch (e) { console.warn(e); }
    W.grondTex?.dispose(); W.grondTex = tex(c); vlekkenAan();
  };
  // 2. ondergrond en daken: neem uit de laatste drie jaar de foto die het rechtst van boven is
  const grond = (async () => {
    const nu = jaren[0], best = jaren.slice(0, 3).reduce((a, b) => b.scheef < a.scheef - .06 ? b : a, nu); if (best !== nu) try { const c = await luchtfoto(cx - R, cy - R, cx + R, cy + R, MAXTEX, null, best.laag); if (!nog()) return; W.fotoTex?.dispose(); W.fotoTex = tex(c); } catch { recht(nu); schoon(); return stijl(); } recht(best); schoon(); W.fotoJaar = best.jaar; { const l = best.K.filter(k => k[2] > .3), md = q => l.map(k => k[q]).sort((a, b) => a - b)[l.length >> 1] || 0; W.fotoKijk = [md(0), md(1)]; } bouwDoek(); stijl();
  })().catch(e => { console.warn(e); klok.push('FOUT grond ' + e.message); });
  // details kosten extra foto's en rekentijd: pas doen als het vinkje aan staat
  await grond; if (!nog()) return; W.nog = nog; W.taak = { lAuto: () => zoekAutos(nog), lStraat: () => bouwCafes(nog), lDak: () => dakRonde(jaren, pan, nog) }; W.gedaan = {}; for (const j of jaren) j.b = null;
  const rijden = detail('lAuto'), dakwerk = Promise.all([detail('lStraat'), detail('lDak')]);
  // 3. per gevel het jaar kiezen waarin hij het best zichtbaar is
  const straat = panoHier(Math.min(R, TOUCH ? 60 : 130)), F = Math.min(R, TOUCH ? 100 : 130), werk = new Map(), al = []; pan.forEach(({ p }, q) => { if (Math.max(Math.abs(p.mid[0]), Math.abs(p.mid[1])) > F - 4) return; for (const g of gevels(p)) { if (g.blind || g.eigen || g.len < 1.8 || g.H < 2.2) continue; const l = jaren.map(j => { const k = j.K[q]; return { j, k, z: k[2] > .3 ? -(k[0] * g.n[0] + k[1] * g.n[1]) : 0 }; }).filter(o => o.z > .07).sort((a, b) => b.z * (1 - b.j.i * .025) - a.z * (1 - a.j.i * .025)); if (!l.length) continue; const w = { p, g, u: [] }; al.push(w); for (const o of l.filter((o, i) => i === 0 || (i === 1 && o.z > l[0].z * .8 && o.z > .2))) (werk.get(o.j) || werk.set(o.j, []).get(o.j)).push({ w, k: o.k, z: o.z }); } });
  const n = 2 * Math.round(F / .08);
  const rond = [...werk].sort((a, b) => b[1].length - a[1].length); let nr = 0; const laadt = rond.map(() => null), pak = i => i < rond.length ? laadt[i] ||= haalBeeld(rond[i][0].laag, cx, cy, F, n).catch(() => null) : null;
  for (const [j, l] of rond) {
    if (!nog()) return; meld(rij, `foto ${j.jaar} (${++nr} van ${rond.length})`); pak(nr - 1); if (!TOUCH) pak(nr); const b = await laadt[nr - 1]; laadt[nr - 1] = null; if (!b) continue; let t = performance.now();
    for (const o of l) { const { g } = o.w, w = Math.max(6, Math.round(g.len * PPM)), H = Math.min(g.H, 45), h = Math.max(6, Math.round(H * PPM)), st = strook(b, g.a, g.b, H, o.k, w, h); st.m = gevelMasker(g, w, h, H); const wk = wandKleur(st, H, g.dek || 0), u = ramen(st, o.z); u.z = o.z; u.wk = wk; u.j = j; u.st = st; if (u.muur && u.leeg < .1) o.w.u.push(u); if (performance.now() - t > 14) { await new Promise(r => setTimeout(r)); if (!nog()) return; t = performance.now(); } }
  }
  await meetStraat(al, await straat, nog, rij).catch(e => { console.warn(e); klok.push('FOUT straatfoto ' + e.message); }); await rijden; if (!nog()) return;
  // 4. steenkleur: schaduwkanten per jaar terugrekenen naar daglicht
  const goed = u => u.groen < .12 && u.deel > .2, ref = zonmaat(al.flatMap(w => w.u.filter(goed).map(u => u.muur))), licht = new Map(rond.map(([j]) => [j, lichtmaat(al.flatMap(w => w.u.filter(u => u.j === j && goed(u)).map(u => u.muur)), ref)]));
  // licht of donker: vergelijk elke muur met muren die in hetzelfde jaar dezelfde kant op staan
  const licht2 = new Map(); { const M = []; for (const w of al) for (const u of w.u) if (u.wk && u.wk.groen < .15) { const c = [u.wk.c[0] - 12, u.wk.c[1] - 17, u.wk.c[2] - 24].map(v => Math.max(3, v)); M.push({ p: w.p, g: w.g, j: u.j, n: w.g.n, L: c[0] * .35 + c[1] * .5 + c[2] * .15, rb: c[0] / c[2], w: Math.min(.3, u.z) * Math.min(14, u.wk.n) * (w.g.H > w.p.H * .75 ? 1 : .45), c: u.wk.c }); }
    for (const a of M) { const l = M.filter(b => b.j === a.j && b.p !== a.p && b.n[0] * a.n[0] + b.n[1] * a.n[1] > .75).map(b => b.L).sort((x, y) => x - y); a.rho = l.length > 5 ? a.L / l[l.length >> 1] : 0; } for (const a of M) if (a.rho) { const q = licht2.get(a.p) || licht2.set(a.p, { s: 0, r: 0, w: 0, l: [] }).get(a.p); q.s += Math.log(a.rho) * a.w; q.r += Math.log(a.rb) * a.w; q.w += a.w; q.l.push(a); } for (const q of licht2.values()) { q.rho = Math.exp(q.s / q.w); q.rb = Math.exp(q.r / q.w); q.wit = q.w > 1.6 && q.rho > 1.33 && q.rb < 1.3; } klok.push(`lichte gevels ${[...licht2.values()].filter(q => q.wit).length} van ${licht2.size}`); W.dbg2 = [...licht2].sort((a, b) => b[1].rho - a[1].rho).map(([p, q]) => `${p.mid.map(v => v.toFixed(0))}: ${q.rho.toFixed(2)}/${q.rb.toFixed(2)}/${q.w.toFixed(1)}`).join('  '); }
  { const m = al.map(w => w.p).sort((a, b) => Math.hypot(...a.mid) - Math.hypot(...b.mid))[0]; W.dbg = (licht2.get(m)?.l || []).map(a => `${a.j.jaar} n${a.n.map(v => v.toFixed(1))} h${a.g.H.toFixed(1)} [${a.c.map(v => v | 0)}] rho ${a.rho.toFixed(2)} rb ${a.rb.toFixed(2)} w ${a.w.toFixed(2)}`).join(' | ') + ' || ' + W.dbg2; }
  const per = new Map(); for (const w of al) for (const u of w.u) if (goed(u)) { const c = daglicht(u.muur, licht.get(u.j)); if (c[1] > c[0] + 3 && c[1] > c[2] + 3) continue; (per.get(w.p) || per.set(w.p, []).get(w.p)).push({ c, g: u.z * w.g.len * Math.min(9, w.g.H) * (inZon(u.muur) ? 1 : .4) * u.deel, l: c[0] * .35 + c[1] * .5 + c[2] * .15, j: u.j.jaar, z: inZon(u.muur) }); }
  const raak = new Set(); for (const [p, l] of per) { if (p.osm?.['building:colour'] || p.st === 5 || p.eigenKleur || oudSlot(p)) continue; const tot = l.reduce((a, q) => a + q.g, 0); if (tot < 1.1) continue; l.sort((a, b) => a.l - b.l); let s = 0, m = l[0]; for (const q of l) { s += q.g; if (s >= tot / 2) { m = q; break; } } const lw = licht2.get(p); kleur.setRGB(...m.c.map(v => v / 255), THREE.SRGBColorSpace); if (lw?.wit) { const t = clamp((lw.rho - 1.33) / .35, 0, 1), b = clamp((lw.rb - 1) / .4, 0, 1); kleur.setRGB((214 + 16 * t) / 255, (208 + 18 * t - 10 * b) / 255, (197 + 23 * t - 32 * b) / 255, THREE.SRGBColorSpace); p.wit = true; } else if (!m.z) { const a = W.batches[p.bi].muur.geometry.attributes.color.array, o = p.muur[0] * 3; kleur.lerp(new THREE.Color(a[o], a[o + 1], a[o + 2]), .42); } p.kleurJaar = m.j; const at = W.batches[p.bi].muur.geometry.attributes; for (let i = p.muur[0]; i < p.muur[0] + p.muur[1]; i++) if (at.aS.array[i * 4 + 1] !== 6) { at.color.array[i * 3] = kleur.r; at.color.array[i * 3 + 1] = kleur.g; at.color.array[i * 3 + 2] = kleur.b; } raak.add(at.color); }
  { const vast = W.panden.filter(p => p.kleurJaar); for (const p of W.panden) { if (p.weg || p.kleurJaar || p.eigenKleur || p.osm?.['building:colour'] || p.st === 5 || p.st === 9 || oudSlot(p)) continue; const j = p.at.oorspronkelijkbouwjaar || 0; let b = null, bd = 160; for (const q of vast) { if (q.st !== p.st || Math.abs((q.at.oorspronkelijkbouwjaar || 0) - j) > 3 || q.opp > p.opp * 2.2 || q.opp < p.opp / 2.2) continue; const d = Math.hypot(q.mid[0] - p.mid[0], q.mid[1] - p.mid[1]) * (q.wit ? 1.6 : 1); if (d < bd) { bd = d; b = q; } } if (!b) continue; const A = W.batches[b.bi].muur.geometry.attributes, o = b.gev[0]?.s ?? b.muur[0], at = W.batches[p.bi].muur.geometry.attributes, h = .96 + h01(...p.mid) * .08; for (let i = p.muur[0]; i < p.muur[0] + p.muur[1]; i++) if (at.aS.array[i * 4 + 1] !== 6) for (let k = 0; k < 3; k++) at.color.array[i * 3 + k] = A.color.array[o * 3 + k] * h; raak.add(at.color); } }
  // 5. ramen en deuren doorgeven aan de gevelshader
  const zet = []; let basis = 1, totaal = 0; for (const w of al) { const u = w.s || w.u.filter(u => u.zeker > .5).sort((a, b) => b.ramen.length * b.z - a.ramen.length * a.z)[0], { p, g } = w; if (!u || p.st === 5 || p.st === 3 || (!u.ramen.length && (g === p.voor || u.z < .25))) continue; const l = u.ramen.filter(r => r[2] > (g.dek || 0) - .3).map(r => r.slice(0, 5)), kol = Math.ceil(g.len / CEL), rijen = Math.ceil(Math.min(g.H, 45) / CEL); if (basis + kol * rijen > 6e6) break;
    if (g === p.voor && p.st === 1 && !l.some(r => r[4] === 3)) { const vol = l.filter(r => r[2] < 2).sort((a, b) => a[0] - b[0]); let x = .15, best = null; for (const r of [...vol, [g.len - .15, 0]]) { if (r[0] - x > 1.15 && (!best || r[0] - x > best[1] - best[0])) best = [x, r[0]]; x = Math.max(x, r[1]); } if (best && !g.dek) { const m = (best[0] + best[1]) / 2; l.push([m - .48, m + .48, 0, 2.25, 3]); } }
    const don = l.filter(r => r[4] === 2).length > l.filter(r => r[4] === 1).length * 1.5; g.gem = { n: l.length, van: `${w.s ? 'straatfoto' : 'luchtfoto'} ${u.j.jaar}`, l, u }; totaal += l.length; zet.push({ g, l, kol, rijen, basis, don }); basis += kol * rijen; }
  const br = 2048, hg = Math.max(1, Math.ceil(basis / br)), D = new Float32Array(br * hg * 4); for (const { g, l, kol, rijen, basis: b0, don } of zet) {
    const best = new Float32Array(kol * rijen); for (const [x0, x1, y0, y1] of l) { const X0 = x0 - .16, X1 = x1 + .16, Y0 = y0 - .12, Y1 = y1 + .24; for (let q = Math.max(0, Math.floor(Y0 / CEL)); q < Math.min(rijen, Math.ceil(Y1 / CEL)); q++) for (let i = Math.max(0, Math.floor(X0 / CEL)); i < Math.min(kol, Math.ceil(X1 / CEL)); i++) { const deel = Math.max(0, Math.min(x1, (i + 1) * CEL) - Math.max(x0, i * CEL)) * Math.max(0, Math.min(y1, (q + 1) * CEL) - Math.max(y0, q * CEL)) + 1e-4; if (deel <= best[q * kol + i]) continue; best[q * kol + i] = deel; const o = (b0 + q * kol + i) * 4; D[o] = (x0 + x1) / 2 - (i + .5) * CEL; D[o + 1] = (x1 - x0) / 2 * (don ? -1 : 1); D[o + 2] = y0; D[o + 3] = y1; } }
    const at = W.batches[g.p.bi].muur.geometry.attributes, P = at.position.array; for (const d of g.d) for (let i = d.s; i < d.s + d.c; i++) { at.aG.array[i * 4] = P[i * 3] * g.e[0] + P[i * 3 + 2] * g.e[1] - g.u0; at.aG.array[i * 4 + 1] = b0; at.aG.array[i * 4 + 2] = kol; at.aG.array[i * 4 + 3] = rijen; } raak.add(at.aG); }
  // 6. bewaar per gevel de beste strook, om te tonen bij het aantikken
  for (const w of al) { const l = w.u.filter(u => u.z > .19 && u.groen < .4 && u.leeg < .02 && u.muur).sort((a, b) => (b === w.g.gem?.u) - (a === w.g.gem?.u) || b.z * (inZon(b.muur) ? 1.25 : 1) - a.z * (inZon(a.muur) ? 1.25 : 1)); if (l.length) w.g.strook = { d: fotoLicht(l[0].st, l[0].muur, daglicht(l[0].muur, licht.get(l[0].j))), w: l[0].st.w, h: l[0].st.h, jaar: l[0].j.jaar }; w.u = []; if (w.g.gem) w.g.gem.u = null; }
  for (const a of raak) a.needsUpdate = true; for (const p of W.panden) torenKleur(p); const t = new THREE.DataTexture(D, br, hg, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; W.ramTex = U.ram.value = t; W.gemeten = { gevels: zet.length, straat: al.filter(w => w.s).length, ramen: totaal, kleur: per.size, jaren: jaren.map(j => `${j.jaar}:${j.scheef.toFixed(2)}`).join(' ') }; klok.push(JSON.stringify(W.gemeten)); stijl(); meld(rij, zet.length || per.size ? 'klaar' : 'niet hier'); await dakwerk;
}
/* Een onderdeel herkennen zodra het gevraagd is en de basis er staat; per plek maar een keer */
async function detail(id) {
  if (!$(id).checked || !W.taak?.[id] || W.gedaan[id]) return; W.gedaan[id] = true; const nog = W.nog, naam = { lAuto: 'Auto’s', lStraat: 'Straat en terras' }[id]; if (naam) meld(naam, 'zoeken'); try { await W.taak[id](); if (naam && nog()) meld(naam, 'klaar'); } catch (e) { console.warn(e); klok.push(`FOUT ${id} ${e.message}`); if (naam && nog()) meld(naam, 'niet hier'); } if (nog()) { stijl(); teken(); }
}
/* Auto's op de luchtfoto zoeken, eruit halen en als model terugzetten */
async function zoekAutos(nog) {
  const { cx, cy, R } = W, laag = JAREN.find(l => l.startsWith(W.fotoJaar || '')) || JAREN[0], r = Math.min(R, 250), b = await haalBeeld(laag, cx, cy, r, Math.round(r * 8)); if (!nog()) return;
  const c2 = pg => pg.map(lok), m = masker([...W.bgt.wegdeel.filter(rijweg), ...W.bgt.onbegroeidterreindeel.filter(f => /verhard|erf/.test(f.properties.fysiek_voorkomen || ''))].flatMap(polygonen).map(c2), b.n, b.R), erf = masker(W.bgt.onbegroeidterreindeel.filter(f => !/verhard/.test(f.properties.fysiek_voorkomen || '')).flatMap(polygonen).map(c2), b.n, b.R), pd = masker(W.panden.map(p => p.voet.map(lok)), b.n, b.R); for (let i = 0; i < m.length; i++) if (pd[i]) m[i] = 0;
  const l = (await vindAutos(b, m, .44)).filter(a => a.zeker > .52 || !erf[Math.floor((b.R - a.y) / (2 * b.R) * b.n) * b.n + Math.floor((a.x + b.R) / (2 * b.R) * b.n)]); if (nog()) bouwAutos(l);
}

const h01 = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
const rijweg = f => !/fiets|voet|spoor|ruiter|trap/.test(f.properties.functie || '');
/* Auto's als vloeiende carrosserie: doorsneden langs de lengte, ramen, wielkasten, wielen, lampen, spiegels. Neus naar +x, 4,4 m lang */
const AUTO = [
  // x, onderkant, schouderhoogte, dakhoogte, halve breedte schouder, halve breedte dak
  { a: [-1.36, 1.34], cab: [[-2.08, -1.62], [.42, 1.22]], stijl: [-.55, .32], l: [[-2.2, .42, .7, .72, .66, .6], [-2.16, .3, .9, .95, .8, .66], [-2.05, .24, .97, 1.06, .87, .66], [-1.85, .22, .98, 1.25, .895, .64], [-1.58, .21, .975, 1.42, .9, .625], [-1.1, .2, .965, 1.475, .9, .62], [-.5, .2, .95, 1.49, .9, .62], [.05, .2, .94, 1.475, .9, .615], [.42, .2, .93, 1.41, .895, .61], [.8, .2, .925, 1.19, .89, .64], [1.2, .2, .915, .965, .88, .7], [1.6, .21, .87, .905, .865, .68], [1.92, .22, .81, .835, .835, .64], [2.1, .24, .735, .755, .785, .58], [2.2, .34, .64, .65, .69, .52]] },
  { a: [-1.38, 1.36], cab: [[-2.14, -1.86], [.5, 1.3]], stijl: [-1.25, -.4, .42], l: [[-2.2, .42, .72, .76, .7, .62], [-2.17, .3, .95, 1.02, .83, .68], [-2.08, .24, 1.0, 1.26, .885, .67], [-1.9, .22, 1.0, 1.5, .9, .65], [-1.6, .21, .995, 1.57, .905, .645], [-1, .21, .985, 1.6, .905, .64], [-.4, .21, .975, 1.6, .905, .64], [.1, .21, .97, 1.58, .905, .635], [.5, .21, .96, 1.51, .9, .63], [.88, .21, .955, 1.27, .895, .66], [1.28, .21, .95, 1.0, .885, .71], [1.65, .22, .91, .945, .87, .69], [1.95, .23, .85, .875, .845, .65], [2.11, .25, .78, .8, .795, .6], [2.2, .35, .69, .7, .71, .54]] },
  { a: [-1.35, 1.42], cab: [[-2.4, -2.39], [1.22, 1.78]], stijl: [.62], bus: true, l: [[-2.2, .34, 1.05, 1.86, .86, .78], [-2.17, .26, 1.08, 1.93, .9, .81], [-2, .24, 1.1, 1.96, .91, .82], [-1.2, .24, 1.1, 1.98, .915, .82], [-.3, .24, 1.1, 1.98, .915, .82], [.6, .24, 1.09, 1.97, .915, .815], [1.15, .24, 1.07, 1.9, .91, .79], [1.5, .24, 1.05, 1.52, .9, .76], [1.8, .25, 1.0, 1.08, .88, .72], [2.05, .28, .86, .89, .82, .64], [2.2, .42, .66, .68, .68, .52]] }].map(t => {
  const P = [], N = [], C = [], lak = [1, 1, 1], glas = [.035, .045, .055], zwart = [.025, .025, .028], grijs = [.06, .063, .066], velg = [.36, .37, .38], S = t.l, nr = 11;
  // punten van een halve doorsnede, van dorpel tot midden van het dak
  const snee = ([x, o, s, d, w, wd]) => { const k = clamp((d - s) / .5, 0, 1), m = (a, b, f) => a + (b - a) * f; return [[w * .86, o], [w * .95, o + .05], [w * .985, m(o, s, .32)], [w, m(o, s, .62)], [w * .985, s - .05], [w * .95, s], [m(w * .95, wd, .5 + .06 * k), m(s, d, .52)], [m(w * .95, wd, .93), m(s, d, .92)], [wd * .86, m(s, d, .99) + .012 * k], [wd * .5, d + .018 * k], [0, d + .025 * k]].map(([z, y]) => [x, y, z]); };
  const Q = S.map(snee), nm = Q.map((r, i) => r.map((_, j) => { const a = Q[Math.max(0, i - 1)][j], b = Q[Math.min(Q.length - 1, i + 1)][j], c = r[Math.max(0, j - 1)], d = j === nr - 1 ? [r[j][0], r[j - 1][1], -r[j - 1][2]] : r[j + 1], u = b.map((v, k) => v - a[k]), w = d.map((v, k) => v - c[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1; return n.map(v => v / l); }));
  { const e = Q.length - 1; for (let j = 0; j < nr; j++) { nm[0][j] = [-.8, nm[0][j][1] * .3, nm[0][j][2] * .5]; nm[e][j] = [.8, nm[e][j][1] * .3 + .1, nm[e][j][2] * .5]; } }
  const tri = (a, b, c, na, nb, nc, k) => { for (const z of [1, -1]) for (const [p, n] of z > 0 ? [[a, na], [b, nb], [c, nc]] : [[a, na], [c, nc], [b, nb]]) { const l = Math.hypot(...n) || 1; P.push(p[0], p[1], p[2] * z); N.push(n[0] / l, n[1] / l, n[2] * z / l); C.push(...k); } };
  const vier = (a, b, c, d, na, nb, nc, nd, k) => { tri(a, b, c, na, nb, nc, k); tri(a, c, d, na, nc, nd, k); };
  for (let i = 0; i < Q.length - 1; i++) for (let j = 0; j < nr - 1; j++) { const xm = (S[i][0] + S[i + 1][0]) / 2, hoog = Math.min(S[i][3] - S[i][2], S[i + 1][3] - S[i + 1][2]), ruit = t.cab.some(([a, b]) => xm > a && xm < b); let k = j < 1 ? grijs : lak; if (j >= 5 && j <= 6 && (hoog > .3 || ruit && hoog > .02 && j === 6) && (!t.bus || xm > .55)) k = glas; if (j >= 7 && ruit) k = glas; if (i > Q.length - 4 && (j === 3 || j === 4) && i < Q.length - 1) k = i > Q.length - 4 + (t.bus ? 1 : 0) || j === 4 ? [.82, .84, .85] : lak; if (i < 2 && (j === 3 || j === 4 || t.bus && j === 2)) k = [.36, .012, .01]; vier(Q[i][j], Q[i + 1][j], Q[i + 1][j + 1], Q[i][j + 1], nm[i][j], nm[i + 1][j], nm[i + 1][j + 1], nm[i][j + 1], k); }
  for (const [r, nx] of [[Q[0], -1], [Q.at(-1), 1]]) { const c = [r[0][0], (r[0][1] + r[nr - 1][1]) / 2, 0]; for (let j = 0; j < nr - 1; j++) if (nx > 0) tri(c, r[j + 1], r[j], [1, 0, 0], [1, 0, 0], [1, 0, 0], j < 3 ? zwart : lak); else tri(c, r[j], r[j + 1], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], lak); }
  const plat = (a, b, c, d, k) => { const u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; vier(a, b, c, d, n, n, n, n, k); }, op = (x, j) => { let i = 0; while (i < S.length - 2 && S[i + 1][0] < x) i++; const f = (x - S[i][0]) / (S[i + 1][0] - S[i][0]); return Q[i][j].map((v, k) => v + (Q[i + 1][j][k] - v) * f); };
  // stijlen tussen de ruiten
  for (const x of t.stijl) { const w = .035, g = (x, j) => { const p = op(x, j); return [p[0], p[1], p[2] + .008]; }; for (const j of [5, 6]) plat(g(x - w, j), g(x + w, j), g(x + w, j + 1), g(x - w, j + 1), t.bus ? lak : zwart); }
  // naad van de portieren en greep
  for (const x of t.bus ? [.6] : [...t.stijl, t.stijl.at(-1) + .72]) for (const j of [2, 3]) { const g = (x, j) => { const p = op(x, j); return [p[0], p[1], p[2] + .004]; }; plat(g(x - .007, j), g(x + .007, j), g(x + .007, j + 1), g(x - .007, j + 1), [.18, .18, .18]); }
  // wielkasten en wielen
  for (const x of t.a) { const z = op(x, 2)[2] + .004, ry = .325, n = 14; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, c = (r, h, zz) => [x + Math.cos(h) * r, Math.max(.0, ry + Math.sin(h) * r), zz], v = [0, 0, 1], kant = h => [Math.cos(h), Math.sin(h), 0]; if (Math.sin((a + b) / 2) > -.4) tri([x, ry, z + .004], c(.395, a, z + .004), c(.395, b, z + .004), v, v, v, zwart); vier(c(.2, a, z + .022), c(.325, a, z + .012), c(.325, b, z + .012), c(.2, b, z + .022), v, v, v, v, [.03, .03, .032]); tri([x, ry, z + .02], c(.2, a, z + .02), c(.2, b, z + .02), v, v, v, i % 3 === 1 ? grijs : velg); vier(c(.325, a, z - .2), c(.325, b, z - .2), c(.325, b, z + .012), c(.325, a, z + .012), kant(a), kant(b), kant(b), kant(a), zwart); } }
  // lampen, kenteken, bumper, spiegels
  const dwars = (x, y0, y1, b, k) => { const s = Math.sign(x); if (s > 0) plat([x, y0, b], [x, y0, 0], [x, y1, 0], [x, y1, b], k); else plat([x, y0, 0], [x, y0, b], [x, y1, b], [x, y1, 0], k); }; dwars(2.206, .37, .56, .46, zwart); dwars(2.214, .43, .53, .26, [.75, .52, .04]); dwars(-2.212, t.bus ? .56 : .5, t.bus ? .67 : .61, .26, [.75, .52, .04]); if (t.bus) { dwars(-2.19, 1.2, 1.7, .62, glas); }
  { const x = t.bus ? 1.22 : .72, y = t.bus ? 1.18 : 1.0, z = op(x, 5)[2]; for (const [a, b, c, d] of [[[x - .08, y, z], [x + .06, y, z], [x + .04, y, z + .17], [x - .08, y, z + .19]], [[x - .08, y + .13, z + .19], [x + .04, y + .13, z + .17], [x + .06, y + .13, z], [x - .08, y + .13, z]], [[x + .06, y, z], [x + .06, y + .13, z], [x + .04, y + .13, z + .17], [x + .04, y, z + .17]], [[x - .08, y, z + .19], [x + .04, y, z + .17], [x + .04, y + .13, z + .17], [x - .08, y + .13, z + .19]], [[x - .08, y + .13, z], [x - .08, y, z], [x - .08, y, z + .19], [x - .08, y + .13, z + .19]]]) plat(a, b, c, d, lak); }
  return maakGeo(P, N, { color: [C, 3] });
});
M.auto = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28, metalness: .2, envMapIntensity: 1.2, side: THREE.DoubleSide }); M.auto.onBeforeCompile = h => { h.vertexShader = h.vertexShader.replace('#include <color_vertex>', 'vColor=color;\n#ifdef USE_INSTANCING_COLOR\nif(min(color.r,min(color.g,color.b))>.98)vColor.xyz*=instanceColor.xyz;\n#endif'); };
function bouwAutos(l) {
  while (W.G.auto.children.length) ruimOp(W.G.auto.children[0]); klok.push(`auto's ${l.length}`); W.autos = l; if (!l.length) return; const vorm = l.map(a => { const w = h01(a.y, a.x); return w > .93 ? 2 : w > .62 ? 1 : 0; }), ms = AUTO.map((g, q) => { const n = vorm.filter(v => v === q).length; return n ? new THREE.InstancedMesh(g, M.auto, n) : null; }), nr = [0, 0, 0], D = new THREE.Object3D(), kl = new THREE.Color(), c = (W.grondTex || W.fotoTex)?.image, g = c?.getContext('2d'), k = c ? c.width / (2 * W.R) : 0; let kd = null; const kp = 1024, kk = kp / (2 * W.R); if (c) { const q = document.createElement('canvas'); q.width = q.height = kp; const h = q.getContext('2d', { willReadFrequently: true }); h.drawImage(c, 0, 0, kp, kp); kd = h.getImageData(0, 0, kp, kp).data; }
  l.forEach((a, i) => { const wat = h01(a.x, a.y), m = ms[vorm[i]], qi = nr[vorm[i]]++, L = vorm[i] === 2 ? 4.9 : vorm[i] ? 4.35 + wat * .35 : 3.85 + wat * .6, B = vorm[i] === 2 ? 1.92 : 1.76 + wat * .06, hoogte = L < 4.05 && !vorm[i] ? 1.03 : 1, ca = Math.cos(a.hoek), sa = Math.sin(a.hoek), h = (x, y) => loopRD(x, y) - W.nul, vo = h(a.x + ca * L * .4, a.y + sa * L * .4), ac = h(a.x - ca * L * .4, a.y - sa * L * .4); D.position.set(a.x, (vo + ac) / 2 + .02, -a.y); D.rotation.set(0, a.hoek, Math.atan2(vo - ac, L * .8), 'YXZ'); D.scale.set(L / 4.4, hoogte, B / 1.8); D.updateMatrix(); m.setMatrixAt(qi, D.matrix); const f = a.kleur, gem = (f[0] + f[1] + f[2]) / 3, grijs = Math.max(...f) - Math.min(...f) < 30 || (f[2] >= f[1] && f[2] - f[0] < 58); kl.setRGB(...f.map(v => clamp((grijs ? gem : gem + (v - gem) * 1.5) * (gem > 150 ? 1.02 : .85), 10, 245) / 255), THREE.SRGBColorSpace); m.setColorAt(qi, kl);
    if (!g) return; const X = (a.x + W.R) * k, Y = (W.R - a.y) * k, rx = L / 2 + .45, ry = B / 2 + .4, ring = []; for (let q = 0; q < 28; q++) { const t = q / 28 * 6.283, u = Math.cos(t) * (rx + .5) * 1.12, v = Math.sin(t) * (ry + .5) * 1.12, x = (a.x + u * ca - v * sa + W.R) * kk | 0, y = (W.R - a.y - u * sa - v * ca) * kk | 0; if (x < 0 || y < 0 || x >= kp || y >= kp) continue; const o = (y * kp + x) * 4; ring.push([kd[o], kd[o + 1], kd[o + 2]]); } if (ring.length < 8) return; const med = q => deelVan(ring.map(p => p[q]), .5), rgb = [0, 1, 2].map(med); g.save(); g.translate(X, Y); g.rotate(-a.hoek); for (let q = 0; q < 5; q++) { g.fillStyle = `rgba(${rgb.join()},${[.35, .45, .6, .8, 1][q]})`; const u = (4 - q) * .09; g.fillRect(-(rx + u) * k, -(ry + u) * k, 2 * (rx + u) * k, 2 * (ry + u) * k); } g.restore(); });
  for (const m of ms) if (m) { m.castShadow = m.receiveShadow = true; m.userData.deelGeo = true; m.computeBoundingSphere(); W.G.auto.add(m); } const t = W.grondTex || W.fotoTex; if (t) t.needsUpdate = true; stijl();
}
/* Zelf gekozen of doorgegeven gevelkleuren gaan voor op de meting. BEKEND: door gebruikers gemeld, geldt voor iedereen. */
const BEKEND = { '1742100000008848': '#e0dcd3' }, KLEUREN = [['Wit', '#e0dcd3'], ['Crème', '#dccfb4'], ['Lichtgrijs', '#b9b9b5'], ['Antraciet', '#4b4d4f'], ['Geel', '#c0a070'], ['Oranje', '#b0714a'], ['Rood', '#8d4b38'], ['Bruin', '#6b4a3a']];
const eigenKleuren = () => { try { return JSON.parse(localStorage.getItem('bouwplek-gevelkleur') || '{}'); } catch { return {}; } };
function zetGevelkleur(p, hex) { const g = W.batches[p.bi].muur.geometry.attributes, [s, c] = p.muur; p.kleur0 ||= g.color.array.slice(s * 3, (s + c) * 3); if (hex) { kleur.set(hex); for (let i = s; i < s + c; i++) if (g.aS.array[i * 4 + 1] !== 6) { g.color.array[i * 3] = kleur.r; g.color.array[i * 3 + 1] = kleur.g; g.color.array[i * 3 + 2] = kleur.b; } } else g.color.array.set(p.kleur0, s * 3); p.eigenKleur = hex || null; g.color.needsUpdate = true; torenKleur(p); if (p.typeM) zetType(p, p.type); teken(); }
function eigenGevels() { const e = eigenKleuren(); for (const p of W.panden) { const h = e[p.id] || BEKEND[p.id]; if (h && p.muur) zetGevelkleur(p, h); } }
function kleurKeuze(p) { const v = $('iG'); v.hidden = false; v.replaceChildren(...[...KLEUREN, ['Automatisch', '']].map(([t, h]) => { const b = document.createElement('button'); b.className = h ? 'staal' : 'btn'; if (h) { b.style.background = h; b.title = t; b.setAttribute('aria-label', `Gevelkleur ${t}`); b.setAttribute('aria-pressed', p.eigenKleur === h); } else b.textContent = t; b.onclick = () => { const e = eigenKleuren(); if (h) e[p.id] = h; else delete e[p.id]; try { localStorage.setItem('bouwplek-gevelkleur', JSON.stringify(e)); } catch {} zetGevelkleur(p, h); kleurKeuze(p); }; return b; })); $('iGt').hidden = false; }
/* Muurkleur uit een strook: alleen echte muur, zonder dakrand, voet en het deel achter een lager dak */
function wandKleur({ d, w, h, m }, H, dek) { const l = []; for (let y = 0; y < h; y++) { const z = H * (1 - (y + .5) / h); if (z < dek + .3) continue; for (let x = 1; x < w - 1; x++) { const o = y * w + x, up = Math.round(.35 * PPM); if (!m[o] || !m[Math.max(0, y - up) * w + x] || !d[o * 4 + 3]) continue; l.push(o); } } if (l.length < 90) return null; const L = o => d[o * 4] * .35 + d[o * 4 + 1] * .5 + d[o * 4 + 2] * .15; l.sort((a, b) => L(a) - L(b)); const c = [0, 0, 0], a = l.length * .4 | 0, b = Math.max(a + 1, l.length * .85 | 0); let g = 0; for (let i = a; i < b; i++) for (let k = 0; k < 3; k++) c[k] += d[l[i] * 4 + k] / (b - a); for (const o of l) if (d[o * 4 + 1] > d[o * 4] * 1.06 + 3 && d[o * 4 + 1] > d[o * 4 + 2] * 1.08 + 3) g++; return { c, n: l.length / PPM / PPM, groen: g / l.length }; }
function gevelMasker(g, w, h, H) {           // welk deel van de rechthoek is echt muur (topgevels lopen schuin toe)
  const m = new Uint8Array(w * h), P = W.batches[g.p.bi].muur.geometry.attributes.position.array, sx = w / g.len, sy = h / H; for (const d of g.d) for (let t = d.s; t < d.s + d.c; t += 3) { const q = [0, 1, 2].map(i => [(P[(t + i) * 3] * g.e[0] + P[(t + i) * 3 + 2] * g.e[1] - g.u0) * sx, h - (P[(t + i) * 3 + 1] - g.z0) * sy]), y0 = Math.max(0, Math.floor(Math.min(q[0][1], q[1][1], q[2][1]))), y1 = Math.min(h - 1, Math.ceil(Math.max(q[0][1], q[1][1], q[2][1]))); for (let y = y0; y <= y1; y++) { let a = 1e9, b = -1e9; for (let i = 0; i < 3; i++) { const A = q[i], B = q[(i + 1) % 3], c = y + .5; if ((A[1] <= c) === (B[1] <= c)) continue; const x = A[0] + (B[0] - A[0]) * (c - A[1]) / (B[1] - A[1]); a = Math.min(a, x); b = Math.max(b, x); } for (let x = Math.max(0, Math.round(a)); x < Math.min(w, Math.round(b)); x++) m[y * w + x] = 1; } } return m;
}
/* Straatfoto's (Panoramax, nu vooral Amsterdam): alleen om te meten waar ramen en deuren zitten, de foto zelf komt niet op de gevel */
async function panoHier(F) {
  const { cx, cy } = W, p0 = rdNaarWgs(cx - F, cy - F), p1 = rdNaarWgs(cx + F, cy + F); let l; try { l = (await zoekPanoramas([Math.min(p0[0], p1[0]), Math.min(p0[1], p1[1]), Math.max(p0[0], p1[0]), Math.max(p0[1], p1[1])])).filter(precies); } catch (e) { console.warn('geen straatfoto’s', e.message); return []; }
  const uniek = new Map(); if (W.cx !== cx || W.cy !== cy) return []; for (const f of l) { const [x, y] = wgsNaarRd(f.lat, f.lon); f.x = x - cx; f.y = y - cy; f.z = W.hoogteRD(f.x, f.y) - W.nul + CAMHOOGTE; const mnd = +f.datum.slice(5, 7); f.bonus = (mnd >= 11 || mnd <= 4 ? 1.3 : 1) * (1 + (+f.datum.slice(0, 4) - 2020) * .03); const q = Math.round(f.x / 3) + '|' + Math.round(f.y / 3); if (!uniek.has(q) || uniek.get(q).bonus < f.bonus) uniek.set(q, f); } return [...uniek.values()];      // zonder blad ziet de foto meer gevel
}
async function meetStraat(al, fotos, nog, rij) {
  if (!nog() || !fotos.length) return; const R = W.R, m = Math.min(2048, R * 8), vol = masker(W.panden.map(p => p.voet.map(lok)), m, R), sch = m / (2 * R), bezet = (x, y) => { const i = (x + R) * sch | 0, j = (R - y) * sch | 0; return i >= 0 && j >= 0 && i < m && j < m && vol[j * m + i]; };
  const vrij = (x0, y0, x1, y1) => { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / .3); for (let i = 0; i <= n; i++) if (bezet(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false; return true; };
  const doel = [], F = Math.max(...fotos.map(f => Math.hypot(f.x, f.y))) + 45; for (const p of W.panden) if (!p.weg && Math.hypot(...p.mid) < F) for (const g of gevels(p)) { if (g.blind || g.eigen || g.len < 1.8 || g.H < 2.2 || g.H > 45) continue; const o = kiesOpnames(g, fotos, vrij, 6).filter(({ f }) => { const x = f.x - (g.a[0] + g.b[0]) / 2, y = f.y - (g.a[1] + g.b[1]) / 2; return (x * g.n[0] + y * g.n[1]) / Math.hypot(x, y) > .5; });      // te schuin gezien: de maten kloppen dan niet
       if (o.length) doel.push({ g, o, af: Math.hypot(g.a[0], g.a[1]) }); }
  doel.sort((a, b) => a.af - b.af); const max = TOUCH ? 22 : 70, per = new Map(), wie = new Map(al.map(w => [w.g, w])), conv = (W.wgs[1] - 5.38720621) * Math.sin(W.wgs[0] * Math.PI / 180) * Math.PI / 180, fijn = 3; let i = 0, bron = '';
  for (const d of doel) { const goed = d.o.filter(o => o.s > d.o[0].s * .82), f = (goed.find(o => per.has(o.f)) || goed[0]).f; if (!per.has(f)) { if (per.size >= max) continue; per.set(f, []); } per.get(f).push(d); }
  await parallel([...per].map(([f, l]) => async () => {
    if (!nog()) return; try { f.im = await leesFoto(f, 2048); if (!nog()) return; for (const { g } of l) {
      const w = Math.max(6, Math.round(g.len * PPM)), h = Math.max(6, Math.round(g.H * PPM)), b = trekRecht(g, f, conv, w * fijn, h * fijn).data, d = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 4; c++) { let t = 0; for (let j = 0; j < fijn; j++) for (let k = 0; k < fijn; k++) t += b[(((y * fijn + j) * w * fijn) + x * fijn + k) * 4 + c]; d[(y * w + x) * 4 + c] = t / fijn / fijn; }
      const u = ramen({ d, w, h, m: gevelMasker(g, w, h, g.H) }, 1, true); if (u.zeker <= .5 || !u.ramen.length) continue; u.z = 1; u.j = { jaar: f.datum.slice(0, 4) }; let q = wie.get(g); const vlak = u => u.ramen.reduce((a, r) => a + (r[1] - r[0]) * (r[3] - r[2]), 0), lucht = q ? Math.max(0, ...q.u.filter(u => u.zeker > .5).map(vlak)) : 0; if (vlak(u) < lucht * .6) continue;      // auto of boom ervoor: dan is de luchtfoto beter
      if (!q) { wie.set(g, q = { p: g.p, g, u: [] }); al.push(q); } q.s = u; bron ||= f.kunst || f.door; }
    } catch (e) { console.warn(e); } finally { f.im = null; } if (nog()) meld(rij, `straatfoto ${++i} van ${per.size}`); await new Promise(r => setTimeout(r));
  }), 3); if (bron && nog()) { W.fotoBron = /amsterdam/i.test(bron) ? 'Gemeente Amsterdam' : bron; bronnen(); }
}
/* Zelf een foto op een gevel zetten; blijft bewaard in deze browser */
const kluis = (modus, f) => new Promise((ja, nee) => { const o = indexedDB.open('bouwplek', 1); o.onupgradeneeded = () => o.result.createObjectStore('gevel'); o.onerror = () => nee(o.error); o.onsuccess = () => { const t = o.result.transaction('gevel', modus), q = f(t.objectStore('gevel')); t.oncomplete = () => { o.result.close(); ja(q?.result); }; t.onerror = () => nee(t.error); }; });
function zetFoto(g, bron) { const t = tex(bron); fotoMesh([{ g, x: 0, y: 0, w: bron.width, h: bron.height }], t, bron.width, bron.height); g.eigen = true; stijl(); }
async function eigenFotos(nog) {
  let ks; try { ks = await kluis('readonly', s => s.getAllKeys()); } catch { return; } const m = new Map(); for (const k of ks || []) { const id = k.slice(0, 16); (m.get(id) || m.set(id, []).get(id)).push(k); }
  for (const p of W.panden) for (const k of m.get(p.id) || []) { const b = await kluis('readonly', s => s.get(k)), g = gevels(p).map(g => [Math.hypot(W.cx + g.a[0] - b.a[0], W.cy + g.a[1] - b.a[1]) + Math.hypot(W.cx + g.b[0] - b.b[0], W.cy + g.b[1] - b.b[1]), g]).sort((a, b) => a[0] - b[0])[0]; if (!g || g[0] > 2) continue; const im = await createImageBitmap(b.blob); if (!nog()) return; const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); zetFoto(g[1], c); if (b.cred) { (W.creds ||= new Set()).add(b.cred); bronnen(); } }
}
const GF = { hoek: [], i: -1 };
async function openGevelfoto(g, file, cred = '', hoeken = null) { GF.cred = cred;
  let im; try { im = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { return toast('Deze foto kan niet worden gelezen. Gebruik JPG, PNG of WebP.'); }
  const k = Math.min(1, 2600 / Math.max(im.width, im.height)), c = GF.bron = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); GF.g = g; GF.hoek = (hoeken || [[.15, .12], [.85, .12], [.85, .88], [.15, .88]]).map(([x, y]) => [clamp(x, 0, 1), clamp(y, 0, 1)]).map(([x, y]) => [x * c.width, y * c.height]); $('gfT').textContent = `Sleep de vier punten naar de hoeken van de gevel (${nl(g.len, 1)} m breed, ${nl(g.H, 1)} m hoog).`; $('gf').hidden = false; tekenGF();
}
function tekenGF() {
  const c = $('gfC'), v = c.parentElement.getBoundingClientRect(), d = Math.min(devicePixelRatio, 2), b = GF.bron, s = GF.s = Math.min((v.width - 36) / b.width, (v.height - 36) / b.height); c.width = v.width * d; c.height = v.height * d; const g = c.getContext('2d'); g.scale(d, d); const ox = GF.ox = (v.width - b.width * s) / 2, oy = GF.oy = (v.height - b.height * s) / 2; g.drawImage(b, ox, oy, b.width * s, b.height * s);
  const h = GF.hoek.map(([x, y]) => [ox + x * s, oy + y * s]); g.beginPath(); g.rect(0, 0, v.width, v.height); h.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.closePath(); g.fillStyle = '#0008'; g.fill('evenodd'); g.strokeStyle = '#d8401f'; g.lineWidth = 2; g.beginPath(); h.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](...p)); g.closePath(); g.stroke(); for (const p of h) { g.beginPath(); g.arc(...p, 11, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 4; g.stroke(); }
}
{ const c = $('gfC'), pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left - GF.ox) / GF.s, (e.clientY - r.top - GF.oy) / GF.s]; };
  c.onpointerdown = e => { const p = pos(e), d = GF.hoek.map(h => Math.hypot(h[0] - p[0], h[1] - p[1])), i = d.indexOf(Math.min(...d)); if (d[i] * GF.s < 60) { GF.i = i; GF.o = [GF.hoek[i][0] - p[0], GF.hoek[i][1] - p[1]]; c.setPointerCapture(e.pointerId); } };
  c.onpointermove = e => { if (GF.i < 0) return; const p = pos(e); GF.hoek[GF.i] = [clamp(p[0] + GF.o[0], 0, GF.bron.width), clamp(p[1] + GF.o[1], 0, GF.bron.height)]; tekenGF(); }; c.onpointerup = c.onpointercancel = () => { GF.i = -1; };
  $('gfX').onclick = () => { $('gf').hidden = true; }; addEventListener('resize', () => { if (!$('gf').hidden) tekenGF(); });
  $('gfOk').onclick = async () => {
    const g = GF.g, ppm = Math.min(60, 2000 / Math.max(g.len, g.H)), im = hoekpunten(GF.bron, GF.hoek, Math.round(g.len * ppm), Math.round(g.H * ppm)); if (!im) return toast('De vier punten moeten samen een vierhoek vormen.'); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; c.getContext('2d').putImageData(im, 0, 0); $('gf').hidden = true; zetFoto(g, c); if (GF.cred) { (W.creds ||= new Set()).add(GF.cred); bronnen(); } const cred = GF.cred; kies(null); toast('De foto staat op de gevel.');
    c.toBlob(b => { const a = [W.cx + g.a[0], W.cy + g.a[1]], q = [W.cx + g.b[0], W.cy + g.b[1]]; kluis('readwrite', s => s.put({ blob: b, a, b: q, cred }, `${g.p.id}|${a.map(v => v.toFixed(0))}|${q.map(v => v.toFixed(0))}`)).catch(() => toast('De foto staat erop, maar kon niet worden bewaard in deze browser.')); }, 'image/jpeg', .88);
  };
}
/* Vrije foto's met locatie van Wikimedia Commons, om op een gevel te zetten */
const plat = h => new DOMParser().parseFromString(h || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
/* Straatfoto's van Mapillary die deze gevel zien, beste eerst; de vier hoeken staan al ongeveer goed */
const mapSleutel = () => { try { return localStorage.getItem('bouwplek-mapillary') || ''; } catch { return ''; } };
async function straatFotos(g) {
  const el = $('fkM'); el.replaceChildren(); const sleutel = mapSleutel(), knop = (t, f) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = t; b.onclick = f; return b; };
  const vraag = fout => { const p = document.createElement('p'), a = document.createElement('a'), i = document.createElement('input'); p.append(fout ? 'Deze sleutel werkt niet. ' : 'Op Mapillary staan vrije straatfoto’s. Daar is een gratis sleutel voor nodig (Client Token): ', a); a.textContent = 'sleutel maken'; a.href = 'https://www.mapillary.com/dashboard/developers'; a.target = '_blank'; a.rel = 'noopener'; i.type = 'text'; i.placeholder = 'MLY|…'; i.autocomplete = 'off'; i.setAttribute('aria-label', 'Mapillary-sleutel'); el.replaceChildren(p, i, knop('Bewaar sleutel', () => { const v = i.value.trim(); if (!v) return; try { localStorage.setItem('bouwplek-mapillary', v); } catch { /* geen opslag */ } straatFotos(g); })); };
  if (!sleutel) return vraag(); const mx = (g.a[0] + g.b[0]) / 2, my = (g.a[1] + g.b[1]) / 2, V = 45, ps = [[-V, -V], [V, V], [-V, V], [V, -V]].map(([x, y]) => rdNaarWgs(W.cx + mx + g.n[0] * 20 + x, W.cy + my + g.n[1] * 20 + y)), las = ps.map(p => p[0]), los = ps.map(p => p[1]), conv = (W.wgs[1] - 5.38720621) * Math.sin(W.wgs[0] * Math.PI / 180) * Math.PI / 180;
  const wacht = document.createElement('p'); wacht.textContent = 'Straatfoto’s zoeken…'; el.append(wacht); let l; try { l = await zoekMapillary(sleutel, [Math.min(...las), Math.min(...los), Math.max(...las), Math.max(...los)]); } catch (e) { if (e.message === 'sleutel') { try { localStorage.removeItem('bouwplek-mapillary'); } catch { /* geen opslag */ } return vraag(true); } wacht.textContent = 'Mapillary gaf geen antwoord. Probeer het zo nog eens.'; return; }
  const goed = []; for (const f of l) { const [X, Y] = wgsNaarRd(f.lat, f.lon); f.x = X - W.cx; f.y = Y - W.cy; f.z = W.hoogteRD(f.x, f.y) - W.nul + 1.8; const dx = f.x - mx, dy = f.y - my, d = Math.hypot(dx, dy), v = dx * g.n[0] + dy * g.n[1]; if (v < 2 || d > 50 || v / d < .3) continue; f.d = d; const punten = [[g.a, g.z1], [g.b, g.z1], [g.b, g.z0], [g.a, g.z0]]; if (!f.pano) { if (!f.rot) continue; const m = inFoto(f, naarCamera(f, mx - f.x, my - f.y, (g.z0 + g.z1) / 2 - f.z, conv)); if (!m || m[0] < .08 || m[0] > .92) continue; const h = punten.map(([p, z]) => inFoto(f, naarCamera(f, p[0] - f.x, p[1] - f.y, z - f.z, conv))); f.hoeken = h.every(Boolean) && h.every(q => q[0] > -.5 && q[0] < 1.5 && q[1] > -.5 && q[1] < 1.5) ? h : null; } else if (!f.rot) continue; f.s = v / d / (1 + Math.max(0, d - 9) / 12) * (1 + (f.jaar - 2020) * .04) * (f.pano ? 1.15 : f.hoeken ? 1.1 : .8); goed.push(f); }
  goed.sort((a, b) => b.s - a.s); wacht.textContent = goed.length ? 'Straatfoto’s van Mapillary die deze gevel zien' : 'Geen straatfoto’s van deze gevel op Mapillary.'; const doos = document.createElement('div'); doos.className = 'fkrij'; el.append(doos);
  doos.append(...goed.slice(0, 24).map(f => { const b = document.createElement('button'), im = document.createElement('img'), t = document.createElement('span'); im.src = f.klein; im.alt = ''; im.loading = 'lazy'; t.textContent = `${f.jaar}, ${nl(f.d)} m${f.pano ? ', rondom' : ''}`; b.append(im, t); b.onclick = async () => { wacht.textContent = 'Foto laden…'; try { let bl = await (await fetch(f.orig || f.groot).then(r => r.ok ? r : fetch(f.groot))).blob(), h = f.hoeken; if (f.pano) { let im = await createImageBitmap(bl); if (im.width > 6000) im = await createImageBitmap(im, { resizeWidth: 6000, resizeHeight: 3000 }); const az = Math.atan2(mx - f.x, my - f.y), ho = clamp(2 * Math.atan(Math.max(g.len, g.H * 1.4) * .75 / f.d) + .35, .9, 2.2), c = kijkRaam(im, f, az, ho, 1600, 1200, conv), T = Math.tan(ho / 2); h = [[g.a, g.z1], [g.b, g.z1], [g.b, g.z0], [g.a, g.z0]].map(([p, z]) => { const dx = p[0] - f.x, dy = p[1] - f.y, v = Math.max(.2, dx * Math.sin(az) + dy * Math.cos(az)), q = dx * Math.cos(az) - dy * Math.sin(az); return [.5 + q / v / T / 2, .5 - (z - f.z) / v / T / 2 * 1600 / 1200]; }); bl = await new Promise(r => c.toBlob(r, 'image/jpeg', .92)); } $('fk').hidden = true; openGevelfoto(g, bl, `${f.door}, CC BY-SA 4.0, Mapillary`, h); } catch (e) { console.warn(e); wacht.textContent = 'Deze foto kon niet worden geladen. Kies een andere.'; } }; return b; }));
}
async function buurtFotos(g) {
  straatFotos(g);
  $('fk').hidden = false; $('fkT').textContent = 'Foto’s zoeken…'; $('fkL').replaceChildren(); const x = (g.a[0] + g.b[0]) / 2 + g.n[0] * 12, y = (g.a[1] + g.b[1]) / 2 + g.n[1] * 12, [la, lo] = rdNaarWgs(W.cx + x, W.cy + y);
  try {
    const j = await haal(url('https://commons.wikimedia.org/w/api.php', { action: 'query', format: 'json', origin: '*', generator: 'geosearch', ggscoord: `${la.toFixed(6)}|${lo.toFixed(6)}`, ggsradius: 250, ggslimit: 80, ggsnamespace: 6, prop: 'imageinfo|coordinates', iiprop: 'url|mime|extmetadata', iiurlwidth: 480, colimit: 80 }), 'json', 2), l = Object.values(j.query?.pages || {}).filter(p => p.imageinfo?.[0] && p.imageinfo[0].mime === 'image/jpeg').map(p => { const c = p.coordinates?.[0], [X, Y] = c ? wgsNaarRd(c.lat, c.lon) : [W.cx + x, W.cy + y]; return { p, i: p.imageinfo[0], d: Math.hypot(X - W.cx - x, Y - W.cy - y) }; }).sort((a, b) => a.d - b.d).slice(0, 40);
    $('fkT').textContent = l.length ? 'Kies een foto waarop deze gevel staat' : 'Geen vrije foto’s in de buurt gevonden. Maak er zelf een met je telefoon en kies “Eigen foto op deze gevel”.';
    $('fkL').append(...l.map(({ p, i, d }) => { const m = i.extmetadata || {}, wie = plat(m.Artist?.value).slice(0, 60) || 'onbekend', lic = plat(m.LicenseShortName?.value), b = document.createElement('button'), im = document.createElement('img'), t = document.createElement('span'); im.src = i.thumburl; im.alt = p.title.replace(/^File:|\.jpe?g$/gi, ''); im.loading = 'lazy'; t.textContent = `${im.alt} (${nl(d)} m)`; b.append(im, t); b.onclick = async () => { $('fkT').textContent = 'Foto laden…'; try { const r = await fetch(i.thumburl.replace(/\/\d+px-/, '/1920px-')).then(r => r.ok ? r : fetch(i.url)); const bl = await r.blob(); $('fk').hidden = true; openGevelfoto(g, bl, `${wie}, ${lic}, Wikimedia Commons`); } catch { $('fkT').textContent = 'Deze foto kon niet worden geladen. Kies een andere.'; } }; return b; }));
  } catch { $('fkT').textContent = 'De foto’s konden niet worden opgehaald. Probeer het zo nog eens.'; }
}
$('fkX').onclick = () => { $('fk').hidden = true; };
function kiesGevelfoto(g) { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { if (i.files[0]) openGevelfoto(g, i.files[0]); }; i.click(); }
async function wisFotos(p) { try { const ks = (await kluis('readonly', s => s.getAllKeys())).filter(k => k.startsWith(p.id)); await kluis('readwrite', s => { for (const k of ks) s.delete(k); }); } catch { /* niets bewaard */ } for (const f of p.fg || []) { f.m.geometry.attributes.position.array.fill(-50, f.s * 3, (f.s + f.c) * 3); f.m.geometry.attributes.position.needsUpdate = true; } p.fg = []; for (const g of p.gg || []) g.eigen = false; teken(); toast('Foto’s van dit gebouw verwijderd.'); }

/* ---- stijl ---- */
/* Donkere luchtfoto's iets optrekken, zodat elk jaar en elke plek even helder is */
const FOTOLICHT = .92;
function fotoLicht2(t) {                    // [versterking, witpunt] zodat het midden van de foto op daglicht komt
  if (t === W.kaartTex) return [1, 1]; if (t.userData.toon) return t.userData.toon; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(t.image, 0, 0, 64, 64); const d = g.getImageData(0, 0, 64, 64).data, l = []; for (let i = 0; i < d.length; i += 4) l.push(((d[i] * .3 + d[i + 1] * .55 + d[i + 2] * .15) / 255) ** 2.2); l.sort((a, b) => a - b); return t.userData.toon = [clamp(.135 / Math.max(.02, l[l.length >> 1]), .85, 2.2), Math.max(.28, l[l.length * .97 | 0])];
}
function stijl() {
  if (!W.G) return; typeNaloop(); const maq = S.stijl !== 'echt';
  M.grond.map = (!$('lGrond').checked && strakKaart()) || W.grondTex || W.fotoTex || W.kaartTex || null; M.dak.map = W.fotoTex || null; M.dak.color.set(W.fotoTex ? '#fff' : '#8f7f75'); M.grondMaq.map = W.kaartTex || null; if (M.grond.map) { M.grond.color.setScalar(FOTOLICHT); U.toon.value.set(...fotoLicht2(M.grond.map)); } else M.grond.color.set('#b9b8ae'); M.doek.map = W.fotoTex || null; M.doek.color.set(W.fotoTex ? '#fff' : '#8f8b84'); M.doek.color.multiplyScalar(FOTOLICHT); M.doek.needsUpdate = true; M.grondMaq.color.set(W.kaartTex ? '#fff' : '#eeedea');
  for (const m of [M.grond, M.grondMaq]) { m.aoMap = W.aoTex || null; m.aoMapIntensity = maq ? 1.15 : .95; m.needsUpdate = true; } M.dak.needsUpdate = true;
  if (W.grond) W.grond.material = maq ? M.grondMaq : M.grond; if (W.rand) W.rand.material = maq ? M.zijkantMaq : M.zijkant;
  for (const o of W.G.pand.children) { o.material = S.stijl === 'kad' ? M.maqGlas : S.stijl === 'fun' ? M.functie : maq ? M.maq : M[o.userData.soort]; o.castShadow = S.stijl !== 'kad'; }
  for (const o of W.G.water.children) o.material = o.userData.soort === 'water' ? (maq ? M.waterMaq : M.water) : (maq ? M.maq : o.userData.eigen || M.dak);
  for (const o of [...W.G.straat.children, ...W.G.meubel.children, ...W.G.spoor.children]) o.material = maq ? M.maq : o.userData.eigen || M.paal;
  W.G.lijn.visible = $('lLijn').checked; for (const o of W.G.lijn.children) { o.material = maq ? M.lijnMaq : o.userData.eigen; o.visible = o.userData.lijn === 'vak' ? maq || !$('lGrond').checked : o.userData.lijn === 'rand' || !maq; }          // op de foto staan de echte vakstrepen al
  const b = $('lBomen').checked; W.G.boom.visible = b && !maq; W.G.boomMaq.visible = b && (S.stijl === 'maq' || S.stijl === 'fun'); W.G.zaak.visible = !maq && $('lPand').checked; legenda(); W.G.straat.visible = $('lErf').checked && S.stijl !== 'kad'; W.G.meubel.visible = $('lStraat').checked && S.stijl !== 'kad'; W.G.pand.visible = $('lPand').checked; W.G.opbouw.visible = $('lPand').checked && S.stijl !== 'kad'; for (const o of W.G.opbouw.children) o.material = maq ? M.maq : o.userData.mat || M.opbouw; W.G.licht.visible = !maq && U.nacht.value > .02 && $('lStraat').checked; W.G.auto.visible = $('lAuto').checked && S.stijl !== 'kad'; for (const o of W.G.auto.children) o.material = maq ? M.maq : M.auto; W.G.perceel.visible = kadAan(); { const k = S.stijl === 'kad'; M.pLijn.linewidth = k ? 2.6 : 1.9; M.pRand.linewidth = k ? 4.6 : 3.6; } if (kadAan() && !W.perceelBezig && W.dtm) bouwPerceel(); W.G.foto.visible = !maq && $('lPand').checked;
  W.G.ver.visible = S.loop; for (const o of W.G.ver.children) o.material = maq ? M.verMaq : M.ver;
  for (const k of $('stijl').children) k.setAttribute('aria-pressed', k.dataset.v === S.stijl); teken();
}

/* ============ 5. Zon ============ */
const Z = { datum: new Date(), min: 14 * 60 };
{ const d = new Date(); Z.y = d.getFullYear(); Z.m = 5; Z.d = 21; }
function zomertijd(y, m, d) { const z = mo => new Date(Date.UTC(y, mo + 1, 0)).getUTCDate() - new Date(Date.UTC(y, mo + 1, 0)).getUTCDay(), t = Date.UTC(y, m, d); return t >= Date.UTC(y, 2, z(2)) && t < Date.UTC(y, 9, z(9)); }
function zonStand(y, m, d, min, lat, lon) {
  const u = Date.UTC(y, m, d, 0, min) - (zomertijd(y, m, d) ? 120 : 60) * 60000, n = u / 864e5 - 10957.5, r = Math.PI / 180, L = (280.46 + .9856474 * n) * r, g = (357.528 + .9856003 * n) * r, l = L + (1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * r, e = (23.439 - 4e-7 * n) * r;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l)), st = (18.697374558 + 24.06570982441908 * n) * 15 * r + lon * r, H = st - ra, f = lat * r;
  return { h: Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)), az: Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H)) };
}
const uur = m => String(m / 60 | 0).padStart(2, '0') + ':' + String(Math.round(m % 60)).padStart(2, '0');
let envKlok = 0;
function zetZon(snel) {
  if (!W.wgs) return; const [lat, lon] = W.wgs, s = zonStand(Z.y, Z.m, Z.d, Z.min, lat, lon), conv = (lon - 5.38720621) * Math.sin(lat * Math.PI / 180) * Math.PI / 180, az = s.az - conv, gr = s.h * 180 / Math.PI;
  const v = new THREE.Vector3(Math.sin(az) * Math.cos(s.h), Math.sin(s.h), -Math.cos(az) * Math.cos(s.h)); W.zonv = v;
  const dag = clamp((gr + 4) / 12, 0, 1), hoog = clamp(gr / 35, 0, 1);
  const maq = S.stijl !== 'echt'; koepel.material.uniforms.z.value.copy(v); koepel.material.uniforms.maq.value = +maq;
  zon.color.setRGB(1, .72 + .24 * hoog, .46 + .43 * hoog); zon.intensity = gr > 0 ? (maq ? 2.1 : 3.5) * clamp(gr / 9, .06, 1) : 0;
  hemel.color.set(maq ? '#ffffff' : '#dfe9f2'); hemel.groundColor.set(maq ? '#d9d6cf' : '#8b8576'); hemel.intensity = maq ? .35 + 1.15 * dag : .3 + .65 * dag; renderer.toneMappingExposure = maq ? 1.02 : .98;
  scene.environmentIntensity = .17 + .29 * dag; U.dagl.value = clamp((gr - 4) / 14, 0, 1); U.nacht.value = maq ? 0 : clamp((3 - gr) / 9, 0, 1); M.lampkop.emissiveIntensity = U.nacht.value * 3; if (M.etalage) M.etalage.emissiveIntensity = .16 + U.nacht.value * .75; M.dakglas.emissiveIntensity = M.koepel.emissiveIntensity = U.nacht.value * .55; M.lichtvlek.opacity = U.nacht.value * .5; if (W.G) W.G.licht.visible = U.nacht.value > .02 && $('lStraat').checked; seizoen();
  lucht.material.uniforms.sunPosition.value.copy(v.y > -.06 ? v : v.clone().setY(-.06)); schaduwVak();
  clearTimeout(envKlok); if (snel) envKlok = setTimeout(maakOmg, 160); else maakOmg();
  $('tijdO').textContent = uur(Z.min); $('tijd').value = Z.min; $('dag').value = `${Z.y}-${String(Z.m + 1).padStart(2, '0')}-${String(Z.d).padStart(2, '0')}`;
  let op = 0, onder = 0, vorig = -1; for (let m = 0; m < 1440; m += 2) { const h = zonStand(Z.y, Z.m, Z.d, m, lat, lon).h + .0145; if (h > 0 && vorig <= 0) op = m; if (h <= 0 && vorig > 0) onder = m; vorig = h; }
  $('zonI').textContent = `Zon op ${uur(op)}, onder ${uur(onder)}. ` + (gr > 0 ? `Nu ${nl(gr)}° hoog in het ${['noorden', 'noordoosten', 'oosten', 'zuidoosten', 'zuiden', 'zuidwesten', 'westen', 'noordwesten'][Math.round(((s.az * 180 / Math.PI + 360) % 360) / 45) % 8]}.` : 'De zon is nu onder.');
  teken();
}
function maakOmg() { if (renderer.proef) return; luchtScene.add(lucht); const rt = pm.fromScene(luchtScene, 0, 1, 9000); omgRT?.dispose(); omgRT = rt; scene.environment = S.stijl !== 'echt' ? null : rt.texture; teken(); }
function schaduwVak() {                   // schaduwkaart volgt wat je bekijkt, dan blijft hij scherp
  if (!W.zonv) return; const c = zon.shadow.camera, d = S.loop ? 90 : clamp(camera.position.distanceTo(ctl.target) * .75, 60, (W.R || 200) * 1.45), t = S.loop ? camera.position : ctl.target, st = d / 24, tx = Math.round(t.x / st) * st, tz = Math.round(t.z / st) * st;
  if (c.right !== d) { c.left = c.bottom = -d; c.right = c.top = d; c.near = 1; c.far = 1600; c.updateProjectionMatrix(); }
  zon.target.position.set(tx, 0, tz); zon.position.set(tx, 0, tz).addScaledVector(W.zonv, 800);
}

/* ============ 6. Camera en lopen ============ */
function cameraStart(opnieuw) {
  if (!opnieuw && camera.position.lengthSq() > 1) return; const d = W.R * (innerWidth < innerHeight ? 2.6 : 1.95); ctl.target.set(0, 2, 0); camera.position.set(d * .4, d * .56, d * .74); ctl.maxDistance = W.R * 6; ctl.update();
}
let vlucht = null;
function vlieg(pos, doel, ms = 700) { if (matchMedia('(prefers-reduced-motion:reduce)').matches) { camera.position.copy(pos); ctl.target.copy(doel); return teken(); } vlucht = { a: camera.position.clone(), b: pos, c: ctl.target.clone(), d: doel, t: performance.now(), ms }; teken(); }
const loop = { yaw: 0, pitch: 0, toets: {}, jx: 0, jy: 0, bew: null };
const vast = (x, z) => { const { n, step, R, pandMasker: m } = W; if (Math.abs(x) > R - 2 || Math.abs(z) > R - 2) return true; const p = clamp((z + R) / step | 0, 0, n - 1) * n + clamp((x + R) / step | 0, 0, n - 1); return !!m?.[p] || !!W.waterMasker?.[p] && (W.dsmOp(x, -z) ?? -99) < W.dtm[p] + 1.6; };
function startLoop(x, z) {
  if (!W.grond) return; const o = W.ontwerp?.obj.position || new THREE.Vector3(); S.oud = [camera.position.clone(), ctl.target.clone()];
  if (x === undefined) { zoek: for (let r = 26; r < W.R; r += 5) for (let k = 0; k < 16; k++) { const a = 1.2 + k * .785 * 2.5, X = o.x + Math.cos(a) * r, Zz = o.z + Math.sin(a) * r; if (![[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].some(([i, j]) => vast(X + i, Zz + j))) { x = X; z = Zz; break zoek; } } if (x === undefined) { x = o.x; z = o.z + 20; } }
  S.loop = true; vlucht = null; document.body.classList.add('loopt'); $('walk').hidden = false; ctl.enabled = false; camera.fov = 62; camera.near = .15; camera.updateProjectionMatrix();
  camera.position.set(x, W.hoogte(x, z) + 1.65, z); loop.yaw = Math.atan2(-(o.x - x), -(o.z - z)); loop.pitch = .06; $('hint').textContent = TOUCH ? 'Loop met de knop, kijk rond door te slepen' : 'Loop met W A S D of de pijltjes (Shift is sneller), kijk rond door te slepen'; setTimeout(() => { $('hint').hidden = true; }, 7000); $('hint').hidden = false;
  canvas.focus(); verte(); stijl(); zetZon();
}
const stopLoopAls = () => { if (S.loop) stopLoop(); };
function stopLoop() { S.loop = false; loop.toets = {}; loop.jx = loop.jy = 0; document.body.classList.remove('loopt'); $('walk').hidden = true; ctl.enabled = true; camera.fov = 42; camera.near = .5; camera.updateProjectionMatrix(); camera.position.copy(S.oud[0]); ctl.target.copy(S.oud[1]); ctl.update(); scene.fog = null; stijl(); zetZon(); }
/* Verre omgeving, alleen zichtbaar op ooghoogte, zodat de horizon klopt */
async function verte() {
  if (W.verBezig) return; W.verBezig = true; const gen = S.gen, V = W.R * 7, m = 100;
  try {
    const [h, c] = await Promise.all([hoogteraster('dtm_05m', W.cx - V, W.cy - V, W.cx + V, W.cy + V, m).catch(() => new Float32Array(m * m).fill(W.nul)), luchtfoto(W.cx - V, W.cy - V, W.cx + V, W.cy + V, 2048)]); if (gen !== S.gen) return;
    const H = vulGaten(h, m), P = [], T = [], I = [], st = 2 * V / m; for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) { const x = -V + (i + .5) * st, z = -V + (j + .5) * st, bin = Math.max(Math.abs(x), Math.abs(z)) < W.R + st; P.push(x, H[j * m + i] - W.nul - (bin ? 6 : .6), z); T.push((x + V) / (2 * V), (V - z) / (2 * V)); }
    for (let j = 0; j < m - 1; j++) for (let i = 0; i < m - 1; i++) { const a = j * m + i; I.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
    W.verTex = tex(c); M.ver ||= new THREE.MeshStandardMaterial({ roughness: 1 }); M.verMaq ||= new THREE.MeshStandardMaterial({ roughness: 1, color: '#e6e5e2' }); M.ver.map = W.verTex; M.ver.needsUpdate = true;
    const g = maakGeo(P, null, { uv: [T, 2] }, I); g.computeVertexNormals(); W.G.ver.add(new THREE.Mesh(g, M.ver)); stijl();
  } catch (e) { W.verBezig = false; }
}
function stapLoop(dt) {
  const k = loop.toets, vx = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0) + loop.jx, vz = (k.s || k.arrowdown ? 1 : 0) - (k.w || k.arrowup ? 1 : 0) + loop.jy;
  if (vx || vz) { const s = (k.shift ? 6 : 2.4) * dt, l = Math.max(1, Math.hypot(vx, vz)), c = Math.cos(loop.yaw), q = Math.sin(loop.yaw), dx = (vx * c + vz * q) / l * s, dz = (-vx * q + vz * c) / l * s, p = camera.position, klem = vast(p.x, p.z); if (klem || !vast(p.x + dx * 1.2 + Math.sign(dx) * .3, p.z)) p.x = clamp(p.x + dx, 2 - W.R, W.R - 2); if (klem || !vast(p.x, p.z + dz * 1.2 + Math.sign(dz) * .3)) p.z = clamp(p.z + dz, 2 - W.R, W.R - 2); teken(); }
  const p = camera.position, d = W.waterMasker && W.dsmOp(p.x, -p.z); let y = W.hoogte(p.x, p.z); const i = clamp((p.z + W.R) / W.step | 0, 0, W.n - 1) * W.n + clamp((p.x + W.R) / W.step | 0, 0, W.n - 1); if (W.waterMasker?.[i] && d) y = d - W.nul; y += 1.65; if (Math.abs(y - p.y) > .003) { p.y += (y - p.y) * Math.min(1, dt * 9); teken(); }
  camera.rotation.set(loop.pitch, loop.yaw, 0, 'YXZ');
}

/* ============ 6c. Van soort wisselen ============ */
/* Een aangeklikt gebouw krijgt een andere soort: met een model uit gebouwen.js dat past op de omtrek, of in de gemeten vorm met andere gevels. De keuze blijft in de browser. */
const SOORTGROEP = [['Wonen', ['woning', 'flat', 'boerderij', 'bijgebouw']], ['Winkels en horeca', ['winkel', 'horeca', 'hotel']], ['Werken', ['kantoor', 'bedrijf', 'kas', 'silo', 'schoorsteen']], ['Voorzieningen', ['school', 'zorg', 'sport', 'publiek', 'station', 'parkeren', 'stadion']], ['Kerken en gebedshuizen', ['kerk', 'moskee', 'synagoge']], ['Bijzonder', ['kasteel', 'molen', 'watertoren', 'vuurtoren']]], VRIJEHOOGTE = /^(kerk|moskee|kasteel|molen|watertoren|vuurtoren|schoorsteen|silo|stadion)$/;
const eigenTypes = () => { try { return JSON.parse(localStorage.getItem('bouwplek-soort') || '{}'); } catch { return {}; } };
const deelWeg = (at, s, c) => { const k = at.array.slice(s * 3, (s + c) * 3); wisVlak(at, s, c); return [at, s, k]; }, deelTerug = l => { for (const [at, s, k] of l.splice(0)) { at.array.set(k, s * 3); at.needsUpdate = true; } };
/* Rechthoek voor het model: het midden van het pand, met de voorkant naar de straat. Bij een hoekige omtrek een kleinere rechthoek, zodat het model niet over de buren valt */
function modelPlek(p) {
  if (p.plek) return p.plek; const r = lok(p.voet[0]), b = omRechthoek(r), vol = clamp(p.opp / Math.max(1, b.L * b.B), .3, 1), k = vol > .82 ? 1 : Math.sqrt(vol); let n = p.voor?.n; if (p.toren?.x !== undefined) n = [p.toren.x - b.m[0], p.toren.y - b.m[1]];
  const as = [b.as, [-b.as[1], b.as[0]], [-b.as[0], -b.as[1]], [b.as[1], -b.as[0]]]; if (!n) { const weg = (W.bgt?.wegdeel || []).flatMap(polygonen).flatMap(q => lok(q[0])); let beste = 1e9; n = [0, -1]; for (const q of weg) { const d = Math.hypot(q[0] - b.m[0], q[1] - b.m[1]); if (d < beste) { beste = d; n = [q[0] - b.m[0], q[1] - b.m[1]]; } } }
  const uit = as.reduce((a, q) => q[0] * n[0] + q[1] * n[1] > a[0] * n[0] + a[1] * n[1] ? q : a), ev = [-uit[0], -uit[1]], langs = Math.abs(uit[0] * b.as[0] + uit[1] * b.as[1]) > .7; let m = b.m; if (k < 1) { let A = 0, x = 0, y = 0; r.forEach((q, i) => { const w = r[(i + 1) % r.length], c = q[0] * w[1] - w[0] * q[1]; A += c; x += (q[0] + w[0]) * c; y += (q[1] + w[1]) * c; }); m = [x / (3 * A), y / (3 * A)]; }
  return p.plek = { m, ev, eu: [ev[1], -ev[0]], W: (langs ? b.B : b.L) * k - .02, D: (langs ? b.L : b.B) * k - .02 };
}
/* Welke modellen passen op dit pand (een kwart kleiner of draaien mag) */
const pastModel = (id, q) => { const [a, b] = MODELLEN[id][5]; return Math.min(q.W, q.D) >= a * .75 && Math.max(q.W, q.D) <= b * 1.8; };
function besteModel(p, soort) {
  const q = modelPlek(p), H = p.type0?.H ?? p.vormH ?? p.torenH ?? p.H, l = modellenVan(soort).filter(id => pastModel(id, q)), ver = id => { const [, , , g, h, m] = MODELLEN[id], uit = (v, a, b) => v < a ? Math.log(a / v) : v > b ? Math.log(v / b) : 0; return (VRIJEHOOGTE.test(soort) ? 0 : 3 * uit(H, ...h)) + 2 * uit(q.W, ...m) + 2 * uit(q.D, ...m) + .35 * Math.abs(Math.log(q.W * q.D / g[0] / g[1])); };
  return l.sort((a, b) => ver(a) - ver(b))[0] || null;
}
function besteHoogte(p, id) { const q = modelPlek(p), m = MODELLEN[id], H = p.type0?.H ?? p.vormH ?? p.torenH ?? p.H, vrij = VRIJEHOOGTE.test(m[1]) && (p.type0?.soort ?? p.soort) !== m[1]; return Math.round(pasMaat(id, q.W, q.D, vrij ? m[3][2] * clamp(Math.sqrt(q.W * q.D / m[3][0] / m[3][1]), .5, 1.5) : H).H * 2) / 2; }
/* Het model als twee meshes: muren (baksteen, beplating) en de rest */
function modelMesh(id, o, soort) {
  const K = kleurBouw(), { muren: S5, H } = bouwModel(id, K, o), l = []; kleur.set(SOORT[soort][2]); const f = [kleur.r, kleur.g, kleur.b], vul = n => { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(f, i * 3); return a; };
  const bij = (P, N, C, naam, mat, extra = {}) => { const n = P.length / 3; if (!n) return; const m = new THREE.Mesh(maakGeo(P, N, { color: [C, 3], aF: [vul(n), 3], ...extra }), mat); m.castShadow = m.receiveShadow = true; m.userData.soort = naam; l.push(m); };
  bij(S5.P, S5.N, S5.C, 'muur', M.muur, { aW: [S5.W, 4], aS: [S5.S, 4], aG: [new Float32Array(S5.P.length / 3 * 4), 4] }); bij(K.P, K.N, K.C, 'opbouw', M.opbouw, { aM: [K.stof(), 1] }); return { l, H };
}
/* t = { s: soort, m: model of niets, h: hoogte }, of niets voor het herkende gebouw */
function zetType(p, t) {
  if (p.weg) return; const o = p.type0 ||= { soort: p.soort, bron: p.bron, st: p.st, vorm: p.vorm, geschat: p.geschat, vormH: p.vormH, H: p.vormH ?? p.torenH ?? p.H };
  if (p.typeM) { for (const m of p.typeM) ruimOp(m); p.extra = p.extra.filter(e => !p.typeM.includes(e.m)); p.typeM = null; vlekWeg(p, false); } deelTerug(p.typeWeg ||= []);
  for (const [a, s, k] of p.typeStijl || []) { a.array.set(k, s); a.needsUpdate = true; } p.typeStijl = null; Object.assign(p, { soort: o.soort, bron: o.bron, st: o.st, vorm: o.vorm, geschat: o.geschat, vormH: o.vormH, type: null });
  if (t && SOORT[t.s]) {
    const b = W.batches[p.bi]; if (t.m && MODELLEN[t.m]?.[1] === t.s) {
      const q = modelPlek(p), maat = pasMaat(t.m, q.W, q.D, t.h || besteHoogte(p, t.m)), schuif = Math.max(0, (q.D - maat.D) / 2) * (VRIJEHOOGTE.test(t.s) ? 0 : 1), x = q.m[0] - q.ev[0] * schuif, y = q.m[1] - q.ev[1] * schuif;
      const { l, H } = modelMesh(t.m, { x, y, g: p.grond - W.nul, eu: q.eu, ev: q.ev, ...maat, kleur: p.eigenKleur, seed: Number(p.id.slice(-7)) || 1 }, t.s);
      p.typeM = l; typeNaloop([p]); for (const m of l) { m.userData.toren = p; W.G.pand.add(m); (p.extra ||= []).push({ m, s: 0, c: m.geometry.attributes.position.count }); }
      Object.assign(p, { soort: t.s, vorm: true, vormH: H, geschat: `Model “${MODELLEN[t.m][0]}”, passend gemaakt op de omtrek` }); vlekWeg(p, true);
    } else {
      const g = b.muur.geometry.attributes, [s, c] = p.muur, kopie = (a, w, r) => [a, r[0] * w, a.array.slice(r[0] * w, (r[0] + r[1]) * w)], kl = kopie(g.color, 3, p.muur); p.typeStijl = [kopie(g.aS, 4, p.muur), kopie(g.aF, 3, p.muur), kopie(b.dak.geometry.attributes.aF, 3, p.dak)]; zetSoort(p, t.s, 'zelf gekozen'); if (g.color.array.subarray(s * 3, (s + c) * 3).some((v, i) => v !== kl[2][i])) p.typeStijl.push(kl);
      if (t.s !== o.soort) for (const e of p.extra || []) if (W.G.zaak.children.includes(e.m) && !/^(winkel|horeca)$/.test(t.s) || e.m === p.steun?.m) p.typeWeg.push(deelWeg(e.m.geometry.attributes.position, e.s, e.c));
    }
    p.bron = 'zelf gekozen'; p.type = t;
  }
}
/* Het echte gebouw en alles wat er later nog op gezet is (panelen, luifels) weghalen zolang er een model staat */
function typeNaloop(l = W.typesKlaar ? W.panden.filter(p => p.typeM && !p.weg) : []) {
  for (const p of l) { const doe = (at, s, c) => { if (c && !p.typeWeg.some(q => q[0] === at && q[1] === s)) p.typeWeg.push(deelWeg(at, s, c)); }; for (const k of ['muur', 'dak']) doe(W.batches[p.bi][k].geometry.attributes.position, ...p[k]); for (const e of [...(p.extra || []), ...(p.fg || [])]) if (!p.typeM.includes(e.m)) doe(e.m.geometry.attributes.position, e.s, e.c); }
}
function zetTypes() { const e = eigenTypes(); let n = 0; for (const p of W.panden) if (e[p.id] && !p.weg) { zetType(p, e[p.id]); n++; } W.typesKlaar = true; return n ? `${n} gewisseld` : ''; }
function kiesType(p, t) { const e = eigenTypes(); if (t) e[p.id] = t; else delete e[p.id]; try { localStorage.setItem('bouwplek-soort', JSON.stringify(e)); } catch { /* geen opslag */ } zetType(p, t); kies(null); stijl(); bijwerken(); infoPand(p, null); }
const optie = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; }, groepen = l => l.map(([naam, op]) => { const g = document.createElement('optgroup'); g.label = naam; g.append(...op); return g; });
function typeKeuze(p) {
  $('iS').hidden = !W.typesKlaar; if (!W.typesKlaar) return; const t = p.type, o = p.type0 || p, q = modelPlek(p), s = $('iSs'), v = $('iSm'), h = $('iSh');
  s.replaceChildren(optie('', `Automatisch (${SOORT[o.soort][0].toLowerCase()})`), ...groepen(SOORTGROEP.map(([n, l]) => [n, l.map(k => optie(k, SOORT[k][0]))]))); s.value = t?.s || '';
  s.onchange = () => { const m = s.value && besteModel(p, s.value); kiesType(p, s.value ? { s: s.value, ...(m ? { m, h: besteHoogte(p, m) } : {}) } : null); };
  const soort = t?.s || o.soort, l = modellenVan(soort).filter(id => pastModel(id, q)); $('iSmr').hidden = !l.length; v.replaceChildren(optie('', 'Gemeten vorm'), ...l.map(id => optie(id, MODELLEN[id][0]))); v.value = t?.m || '';
  v.onchange = () => kiesType(p, v.value ? { s: soort, m: v.value, h: besteHoogte(p, v.value) } : t ? { s: soort } : null);
  $('iShr').hidden = !t?.m; if (t?.m) { const [a, b] = MODELLEN[t.m][4]; h.min = a; h.max = b; h.step = .5; h.value = t.h; const toon = () => { $('iSho').textContent = nl(+h.value, 1) + ' m'; }; toon(); h.oninput = toon; h.onchange = () => kiesType(p, { ...t, h: +h.value }); }
  $('iSn').textContent = t && !t.m && modellenVan(t.s).length && !l.length ? 'Voor deze soort past geen model op dit gebouw. De gemeten vorm blijft staan, met andere gevels.' : t?.m && !t.m.startsWith('_') ? 'Je ziet een model, niet het echte gebouw.' : '';
}
/* Een model uit de bibliotheek als eigen ontwerp */
function zetBieb(id, maat) {
  const m = MODELLEN[id], [w, d, h] = maat || m[3], nieuw = !maat || W.ontwerp?.bieb?.id !== id, g = new THREE.Group(); g.add(...modelMesh(id, { x: 0, y: 0, g: 0, eu: [1, 0], ev: [0, 1], W: w, D: d, H: h, seed: 7 }, m[1]).l);
  if (nieuw) { zetOntwerp(g, m[0], { bieb: { id, maat: [w, d, h] } }); return; } const o = W.ontwerp; o.as.remove(o.model); o.model.traverse(c => c.geometry?.dispose()); o.model = g; o.as.add(g); o.bieb.maat = [w, d, h]; schikModel(); plaatsOntwerp(); toonOntwerp();
}
function biebMaten() { const b = W.ontwerp?.bieb; $('oBieb').hidden = !b; if (!b) return; const [, , , , hh, ww] = MODELLEN[b.id]; [['oBw', ww], ['oBd', ww], ['oBh', hh]].forEach(([i, [a, z]], k) => { const e = $(i); e.min = a; e.max = z; e.step = .5; e.value = b.maat[k]; $(i + 'O').textContent = nl(b.maat[k], 1) + ' m'; e.oninput = () => { $(i + 'O').textContent = nl(+e.value, 1) + ' m'; }; e.onchange = () => zetBieb(b.id, ['oBw', 'oBd', 'oBh'].map(q => +$(q).value)); }); }

/* ============ 7. Ontwerp ============ */
const gltf = new GLTFLoader().setDRACOLoader(new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/')).setMeshoptDecoder(MeshoptDecoder);
async function leesModel(files) {
  files = [...files]; let hoofd; toast('Model wordt geladen…', 60000);          // kopie: het bestandsveld wordt zo leeggemaakt
  try {
    const l = await pakUit(files), kaart = new Map(l.map(f => [f.name.toLowerCase(), URL.createObjectURL(f)])), man = new THREE.LoadingManager(teken); man.setURLModifier(u => kaart.get(decodeURIComponent(u).split(/[\\/]/).pop().toLowerCase()) || u);
    hoofd = l.find(f => /\.(ifc|skp|dae|glb|gltf|obj)$/i.test(f.name)); if (!hoofd) return toast('Kies een IFC-, SketchUp- (SKP), DAE-, KMZ-, GLB-, GLTF- of OBJ-bestand.', 6000);
    const soort = hoofd.name.split('.').pop().toLowerCase(), ld = new GLTFLoader(man).setDRACOLoader(gltf.dracoLoader).setMeshoptDecoder(MeshoptDecoder); let o;
    if (soort === 'ifc' || soort === 'skp') await new Promise(r => setTimeout(r, 60));          // eerst de melding tonen, een groot model rekent even
    if (soort === 'ifc') o = await leesIfc(await hoofd.arrayBuffer());
    else if (soort === 'skp') o = (await ld.parseAsync(await skpNaarGlb(await hoofd.arrayBuffer()), '')).scene;
    else if (soort === 'dae') o = await leesDae(await hoofd.text(), man);
    else if (soort === 'obj') { const ob = new OBJLoader(man), mtl = l.find(f => /\.mtl$/i.test(f.name)); if (mtl) { const m = new MTLLoader(man).parse(await mtl.text(), ''); m.preload(); ob.setMaterials(m); } o = zelfdeLicht(ob.parse(await hoofd.text()), !!mtl); }
    else o = (await ld.parseAsync(await hoofd.arrayBuffer(), '')).scene;
    zetOntwerp(o, files.length === 1 ? files[0].name : hoofd.name, { obj: soort === 'obj', maatvast: /^(ifc|skp|dae)$/.test(soort) }); toast('Je ontwerp staat op de plek.');
  } catch (e) { console.error(e); toast(/skp$/i.test(hoofd?.name) ? 'Dit SketchUp-bestand kon niet worden gelezen. Kies in SketchUp Bestand > Exporteren > 3D-model en bewaar het als DAE of GLB.' : /ifc$/i.test(hoofd?.name) ? 'Dit IFC-bestand kon niet worden gelezen. Exporteer het opnieuw als IFC2x3 of IFC4.' : 'Dit bestand kon niet worden gelezen. Bestaat het model uit meer bestanden, kies ze dan samen, of exporteer het als GLB.', 9000); }
}
function zetOntwerp(model, naam, { obj, maatvast, bieb } = {}) {       // maatvast: het bestand geeft zelf de eenheid en het peil
  if (W.ontwerp) scene.remove(W.ontwerp.obj); const g = new THREE.Group(), as = new THREE.Group(); as.add(model); g.add(as); model.traverse(c => { if (c.isMesh) { c.castShadow = c.receiveShadow = true; } if (c.isLight || c.isCamera) c.visible = false; });
  const v = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()), gr = Math.max(v.x, v.y, v.z); if (!(gr > 0)) throw new Error('leeg model');
  const e = maatvast || bieb ? 1 : gr > 2500 ? .001 : gr > 400 ? .01 : 1, zop = !!obj && v.z < v.y && v.y > 1.5 * Math.min(v.x, v.z) ? true : false;
  W.ontwerp = { obj: g, as, model, naam, e, zop, bieb, rot: 0, dh: 0 }; scene.add(g); g.position.set(0, 0, 0); schikModel(); if (maatvast) { const o = W.ontwerp, onder = -o.as.position.y; if (onder < -.02 && onder >= -5 && onder + o.maat.y > 1) o.dh = onder; } plaatsOntwerp(); toonOntwerp(); tab('ontwerp'); bekijkOntwerp(); maakVrij(true);
}
function schikModel() {                   // eenheid en stand toepassen, daarna centreren met de onderkant op nul
  const o = W.ontwerp; o.obj.rotation.y = 0; const oud = o.obj.position.clone(); o.obj.position.set(0, 0, 0); o.as.position.set(0, 0, 0); o.as.rotation.x = o.zop ? -Math.PI / 2 : 0; o.as.scale.setScalar(o.e); o.obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(o.as), c = b.getCenter(new THREE.Vector3()); o.as.position.set(-c.x, o.bieb ? 0 : -b.min.y, -c.z); o.maat = b.getSize(new THREE.Vector3()); if (o.bieb) o.maat.y = b.max.y; o.obj.position.copy(oud);
}
function plaatsOntwerp() {
  const o = W.ontwerp; if (!o) return; if (o.obj.parent !== scene) scene.add(o.obj); if (o.plek && o.plek !== W.cx + ',' + W.cy) o.obj.position.set(0, 0, 0); o.plek = W.cx + ',' + W.cy; const p = o.obj.position; p.x = clamp(p.x, -W.R, W.R); p.z = clamp(p.z, -W.R, W.R); p.y = W.hoogte(p.x, p.z) + o.dh; o.obj.rotation.y = -o.rot * Math.PI / 180; o.obj.updateMatrixWorld(true); teken();
}
function toonOntwerp() {
  const o = W.ontwerp; $('ontw').hidden = !o; $('geenOntwerp').hidden = !!o; biebMaten(); if (!o) return; $('oEr').hidden = $('oZr').hidden = !!o.bieb; $('oNaam').textContent = `${o.naam}: ${nl(o.maat.x, 1)} × ${nl(o.maat.z, 1)} m, ${nl(o.maat.y, 1)} m hoog`; $('oRot').value = o.rot; $('oRotO').textContent = nl(o.rot) + '°'; $('oH').value = o.dh; $('oHO').textContent = nl(o.dh, 2) + ' m'; $('oE').value = String(o.e); $('oZ').checked = o.zop;
}
function bekijkOntwerp() { const o = W.ontwerp; if (!o) return; const p = o.obj.position, r = Math.max(o.maat.x, o.maat.y, o.maat.z, 8) * (innerWidth < innerHeight ? 3.6 : 2.5), d = new THREE.Vector3(p.x, p.y + o.maat.y * .4, p.z); vlieg(d.clone().add(new THREE.Vector3(r * .55, r * .5, r * .75)), d); }
function maakVrij(stil) {                 // verberg bestaande panden die onder het ontwerp vallen
  const o = W.ontwerp; if (!o) return; const b = new THREE.Box3().setFromObject(o.obj), pb = o.obj, inv = pb.matrixWorld.clone().invert(), q = new THREE.Vector3(); let n = 0;
  const raakt = p => p.voet.some(r => { const l = lok(r).map(v => { q.set(v[0], pb.position.y, -v[1]).applyMatrix4(inv); return [q.x, q.z]; }); let k = l; for (const [as, t, m] of [[0, 1, o.maat.x], [0, -1, o.maat.x], [1, 1, o.maat.z], [1, -1, o.maat.z]]) { const L = m / 2 - .2, uit = [], bin = v => v[as] * t <= L; k.forEach((v, i) => { const w = k[(i + 1) % k.length], a = bin(v), c = bin(w); if (a) uit.push(v); if (a !== c) { const f = (L * t - v[as]) / (w[as] - v[as]); uit.push([v[0] + f * (w[0] - v[0]), v[1] + f * (w[1] - v[1])]); } }); k = uit; if (k.length < 3) return false; } return Math.abs(opp2(k)) > .5; });
  const l = W.panden.filter(p => !p.weg && raakt(p)); if (stil) { if (l.length) toast(l.length === 1 ? 'Er staat een bestaand gebouw op deze plek. Kies “Maak plek vrij” om het te verbergen.' : `Er staan ${l.length} bestaande gebouwen op deze plek. Kies “Maak plek vrij” om ze te verbergen.`, 6000); return; }
  for (const p of l) { verberg(p, true, false); n++; } let bm = 0; for (const t of W.bomen || []) if (!t.weg) { q.set(t.x, pb.position.y, -t.y).applyMatrix4(inv); if (Math.abs(q.x) < o.maat.x / 2 + 1 && Math.abs(q.z) < o.maat.z / 2 + 1) { boomWeg(t, true); bm++; } }
  kies(null); teken(); const d = [n && (n === 1 ? '1 gebouw' : `${n} gebouwen`), bm && (bm === 1 ? '1 boom' : `${bm} bomen`)].filter(Boolean); toast(d.length ? d.join(' en ') + ' verborgen.' : 'De plek is al vrij.'); toonVerborgen();
}
function voorbeeld() {
  const g = new THREE.Group(), hout = new THREE.MeshStandardMaterial({ color: '#a77a4f', roughness: .75 }), glas = new THREE.MeshStandardMaterial({ color: '#1d2a30', roughness: .05, metalness: .5 }), wit = new THREE.MeshStandardMaterial({ color: '#efece5', roughness: .8 }), bx = (b, h, d, x, y, z, m) => { const k = new THREE.Mesh(new THREE.BoxGeometry(b, h, d), m); k.position.set(x, y + h / 2, z); g.add(k); };
  bx(13, 3.1, 8, 0, 0, 0, wit); bx(10, 3, 9.4, 2.2, 3.1, .5, hout); bx(13.6, .28, 8.6, 0, 3.02, 0, wit); bx(10.5, .28, 9.9, 2.2, 6.1, .5, wit);
  for (const x of [-4.6, -1.6, 1.4, 4.4]) bx(2.5, 2.45, .12, x, .15, 4.03, glas); for (const x of [-1, 2.2, 5.4]) bx(2.4, 1.9, .12, x, 3.75, 5.22, glas); for (const x of [-4, 0, 4]) bx(2, 1.5, .12, x, .95, -4.03, glas); for (let x = -2.6; x < 7.2; x += .42) bx(.07, 2.72, .1, x, 3.35, 5.27, hout);
  zetOntwerp(g, 'Voorbeeldgebouw');
}

/* ============ 8. Aanwijzen, info, meten ============ */
const straal = new THREE.Raycaster(), muis = new THREE.Vector2();
function raak(e, wat) { const r = canvas.getBoundingClientRect(); muis.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); straal.setFromCamera(muis, camera); return straal.intersectObjects(wat, true)[0]; }
/* Boom onder de muis, als hij in beeld is */
function raakBoom(e) {
  const l = [W.G.boom, W.G.boomMaq].filter(g => g?.visible).flatMap(g => g.children.filter(m => m.userData.bomen)); if (!l.length) return null; const r = canvas.getBoundingClientRect(); muis.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); straal.setFromCamera(muis, camera);
  for (const h of straal.intersectObjects(l, false)) { const b = h.object.userData.bomen[h.instanceId]; if (b && !b.weg) return { b, distance: h.distance }; } return null;
}
function kiesBoom(b) { kies(null); const [m, i] = b.ref.find(q => q[0].parent?.visible) || b.ref[0], k = new THREE.Mesh(m.geometry, M.kiesBoom); k.matrixAutoUpdate = false; m.getMatrixAt(i, k.matrix); k.userData.deelGeo = true; W.G.kies.add(k); teken(); }
function infoBoom(b) {
  tikNr++;
  $('iF').hidden = $('iFt').hidden = $('iG').hidden = $('iGt').hidden = $('iS').hidden = true; $('iT').textContent = b.weg ? 'Boom weggehaald' : 'Boom'; $('iN').textContent = b.weg ? 'Bij Ontwerp zet je alles in een keer terug.' : 'Staat de boom in de weg? Haal hem dan weg uit dit model.'; dl([['Hoogte', b.gok ? `ongeveer ${nl(b.h, 1)} m (geschat)` : nl(b.h, 1) + ' m'], ['Breedte van de kroon', 'ongeveer ' + nl(b.r * 2, 1) + ' m']]);
  if (b.weg) kies(null); else kiesBoom(b); knoppen([[b.weg ? 'Zet boom terug' : 'Haal boom weg', () => { boomWeg(b, !b.weg); toonVerborgen(); infoBoom(b); }], ['Maak dit het midden', () => ga(W.cx + b.x, W.cy + b.y, 'Gekozen plek')], ['Open Street View', 0, straatlink(b.x, b.y)]]); tab('info');
}
let neer = null, sleep = null, meet = null; const vl = new THREE.Plane(new THREE.Vector3(0, 1, 0)), hv = new THREE.Vector3();
canvas.addEventListener('pointerdown', e => {
  neer = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; if (S.loop) { loop.bew = neer; canvas.setPointerCapture(e.pointerId); return; }
  if (W.ontwerp && huidig === 'ontwerp' && e.isPrimary && e.button === 0) { const h = raak(e, [W.ontwerp.obj]); if (h) { const g = raak(e, [...W.G.pand.children].filter(() => $('lPand').checked)); const t = raakBoom(e); if ((!g || g.distance > h.distance) && !(t && t.distance < h.distance)) { vl.constant = -h.point.y; sleep = h.point.clone().sub(W.ontwerp.obj.position); ctl.enabled = false; canvas.setPointerCapture(e.pointerId); } } }
}, true);
canvas.addEventListener('pointermove', e => {
  if (S.loop) { if (loop.bew?.id === e.pointerId) { const s = 1.6 / Math.min(innerWidth, 900); loop.yaw += (e.clientX - loop.bew.x) * s * (TOUCH ? 1.5 : 1.7); loop.pitch = clamp(loop.pitch + (e.clientY - loop.bew.y) * s * 1.4, -1.2, 1.3); loop.bew.x = e.clientX; loop.bew.y = e.clientY; teken(); } return; }
  if (sleep) { const r = canvas.getBoundingClientRect(); muis.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); straal.setFromCamera(muis, camera); if (straal.ray.intersectPlane(vl, hv)) { W.ontwerp.obj.position.set(hv.x - sleep.x, 0, hv.z - sleep.z); plaatsOntwerp(); } }
});
addEventListener('pointerup', e => {
  if (S.loop) { if (loop.bew?.id === e.pointerId) loop.bew = null; return; } const wasSleep = sleep; if (sleep) { sleep = null; ctl.enabled = true; }
  if (!neer || e.target !== canvas) return; const stil = Math.hypot(e.clientX - neer.x, e.clientY - neer.y) < 7 && performance.now() - neer.t < 500; neer = null; if (stil && !wasSleep && e.isPrimary) klik(e);
}); addEventListener('pointercancel', () => { neer = sleep = null; loop.bew = null; if (!S.loop) ctl.enabled = true; });
function klik(e) {
  if (!W.grond) return; const wat = [W.grond, ...W.G.water.children, ...($('lPand').checked ? [...W.G.pand.children, ...W.G.opbouw.children.filter(m => m.visible && W.G.opbouw.visible && m.userData.toren)] : [])]; if (W.ontwerp) wat.push(W.ontwerp.obj); const h = raak(e, wat), t = meet ? null : raakBoom(e); if (t && (!h || t.distance < h.distance)) return infoBoom(t.b); if (!h) return kies(null);
  if (meet) return meetPunt(h.point); if (W.ontwerp && h.object.userData.soort === undefined && !h.object.userData.toren) return tab('ontwerp');
  if (h.object.userData.toren) { kies(h.object.userData.toren); return infoPand(h.object.userData.toren, null); }
  if (h.object.userData.bi !== undefined) { const k = h.object.userData.soort, v = h.faceIndex * 3, p = W.batches[h.object.userData.bi].b.find(p => v >= p[k][0] && v < p[k][0] + p[k][1]); if (p) { const g = k === 'muur' ? gevels(p).find(g => g.d.some(d => v >= d.s && v < d.s + d.c)) : null; kies(p); infoPand(p, g); } } else { kies(null); infoGrond(h.point.x, -h.point.z); }
}
function dl(rijen) { $('iD').replaceChildren(...rijen.filter(r => r[1] != null && r[1] !== '').flatMap(([a, b]) => { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; return [t, d]; })); }
function knoppen(l) { $('iK').replaceChildren(...l.map(([t, f, h]) => { const b = document.createElement(h ? 'a' : 'button'); b.className = 'btn'; b.textContent = t; if (h) { b.href = h; b.target = '_blank'; b.rel = 'noopener'; b.style.textDecoration = 'none'; } else b.onclick = f; return b; })); }
const wfs = (basis, laag, x, y, r, n = 50) => haal(url(basis, { service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: laag, outputFormat: 'application/json', srsName: 'EPSG:28992', count: n, bbox: [x - r, y - r, x + r, y + r].join() }));
const straatlink = (x, y) => { const [a, b] = rdNaarWgs(W.cx + x, W.cy + y); return `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${a.toFixed(6)},${b.toFixed(6)}`; };
const appellink = (x, y) => { const [a, b] = rdNaarWgs(W.cx + x, W.cy + y); return `https://maps.apple.com/look-around?coordinate=${a.toFixed(6)},${b.toFixed(6)}`; };
let tikNr = 0;          // een laat antwoord van een vorige tik mag het paneel niet overschrijven
async function infoPand(p, gevel) {
  const nr = ++tikNr;
  const a = p.at, daken = { slanted: 'Schuin', horizontal: 'Plat', 'multiple horizontal': 'Plat, meerdere niveaus' }, basis = [[p.type ? 'Soort' : 'Herkend als', `${SOORT[p.soort][0]} (${p.bron})`], ['Bouwjaar', a.oorspronkelijkbouwjaar], ['Hoogte', p.vormH ? nl(p.vormH, 1) + ' m' : p.torenH ? `${nl(p.torenH, 1)} m (toren, gemeten)` : a.b3_h_dak_max ? nl(a.b3_h_dak_max - p.grond, 1) + ' m' : nl(p.H, 1) + ' m'], ['Bouwlagen (geschat)', a.b3_bouwlagen], ['Dak', daken[a.b3_dak_type]], ['Op het dak', p.opdak && [[p.opdak.zon, 'zonnepaneel', 'zonnepanelen'], [p.opdak.ramen, 'dakraam', 'dakramen'], [p.opdak.koepels, 'lichtkoepel', 'lichtkoepels']].filter(q => q[0]).map(q => `${q[0]} ${q[q[0] === 1 ? 1 : 2]}`).join(', ')], ['Grondvlak', nl(p.opp) + ' m²'], ['Inhoud', a.b3_volume_lod22 ? nl(a.b3_volume_lod22) + ' m³' : null], ['Maaiveld', nl(p.grond, 2) + ' m NAP'], ['In dit gebouw', [...new Set((p.zaken || []).map(z => z.naam).filter(Boolean))].slice(0, 6).join(', ')], ['BAG-nummer', p.id]].filter(b => !p.typeM || !/^(Bouwlagen|Dak$|Op het dak|Inhoud)/.test(b[0]));
  const plek = gevel ? [(gevel.a[0] + gevel.b[0]) / 2 + gevel.n[0] * 8, (gevel.a[1] + gevel.b[1]) / 2 + gevel.n[1] * 8] : p.mid; { const m = (gevel ? [gevel] : gevels(p)).filter(g => g.gem), n = m.reduce((a, g) => a + g.gem.n, 0); if (p.typeM) basis.push(['Gevels', 'Van het gekozen model']); else if (m.length) basis.push([gevel ? 'Deze gevel' : 'Gevels', `${n} ${n === 1 ? 'raam of deur' : 'ramen en deuren'} gemeten uit ${[...new Set(m.map(g => g.gem.van))].sort().join(', ')}`]); else basis.push([gevel ? 'Deze gevel' : 'Gevels', p.eigenKleur ? 'Kleur ingesteld, ramen geschat' : p.kleurJaar ? 'Kleur gemeten, ramen geschat' : 'Geschat op bouwjaar en vorm']); }
  { const c = $('iF'), q = gevel?.strook; c.hidden = !q; $('iFt').hidden = !q; if (q) { const k = document.createElement('canvas'); k.width = q.w; k.height = q.h; k.getContext('2d').putImageData(new ImageData(q.d, q.w, q.h), 0, 0); const v = Math.min(4, 340 / q.w); c.width = Math.round(q.w * v * 2); c.height = Math.round(q.h * v * 2); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(k, 0, 0, c.width, c.height); $('iFt').textContent = `Deze gevel op de luchtfoto van ${q.jaar}`; } }
  typeKeuze(p); kleurKeuze(p); $('iT').textContent = 'Gebouw'; if (p.leer) basis.unshift(['Gemeente of functie', p.leer]); if (p.naam || p.osm?.name) basis.unshift(['Naam', p.naam || p.osm.name]); if (p.geschat) basis.push(['Zelf ingevuld', p.geschat]); $('iN').textContent = 'Adres en gebruik worden opgehaald…'; dl(basis); knoppen([...(gevel ? [['Eigen foto op deze gevel', () => kiesGevelfoto(gevel)], ['Foto’s uit de buurt', () => buurtFotos(gevel)]] : []), ...(p.fg?.length ? [['Verwijder gevelfoto’s', () => wisFotos(p)]] : []), ['Verberg gebouw', () => { verberg(p, true); tab('ontwerp'); }], ['Maak dit het midden', () => ga(W.cx + p.mid[0], W.cy + p.mid[1], $('iT').textContent)], ['Open Street View', 0, straatlink(...plek)], ['Open Apple Rondkijken', 0, appellink(...plek)]]); tab('info'); const g = W.G;
  try { const j = p.bagA ||= await wfs(API.bag, 'bag:verblijfsobject', W.cx + p.mid[0], W.cy + p.mid[1], Math.max(25, Math.sqrt(p.opp) * 1.4), 400); if (W.G !== g || nr !== tikNr) return; const v = j.features.map(f => f.properties).filter(q => String(q.pandidentificatie) === p.id); $('iN').textContent = ''; if (v[0]) { const q = v[0]; $('iT').textContent = `${q.openbare_ruimte} ${q.huisnummer}${q.huisletter || ''}${q.toevoeging ? '-' + q.toevoeging : ''}`; dl([['Plaats', `${q.postcode || ''} ${q.woonplaats}`], ['Adressen in dit pand', v.length > 1 ? v.length : null], ['Gebruik', [...new Set(v.flatMap(q => q.gebruiksdoel.split(',')))].map(s => s.replace('functie', '')).join(', ')], ['Vloeroppervlak', nl(v.reduce((s, q) => s + q.oppervlakte, 0)) + ' m²'], ...basis]); } else $('iN').textContent = 'Dit gebouw heeft geen eigen adres.'; } catch (e) { if (nr === tikNr) $('iN').textContent = 'Adres kon niet worden opgehaald.'; }
}
async function infoGrond(x, y) {
  const nr = ++tikNr;
  const X = W.cx + x, Y = W.cy + y, [la, lo] = rdNaarWgs(X, Y), basis = [...bgtHier(x, y), ['Maaiveld', nl(W.hoogteRD(x, y), 2) + ' m NAP'], ['RD-coördinaten', `${nl(X)} / ${nl(Y)}`]]; $('iF').hidden = $('iFt').hidden = $('iG').hidden = $('iGt').hidden = $('iS').hidden = true; $('iT').textContent = 'Grond'; $('iN').textContent = 'Perceel en bestemming worden opgehaald…'; dl(basis);
  knoppen([['Maak dit het midden', () => ga(X, Y, 'Gekozen plek')], ['Loop vanaf hier', () => startLoop(x, -y)], ['Open Street View', 0, straatlink(x, y)], ['Open Apple Rondkijken', 0, appellink(x, y)], ['Regels op de kaart', 0, `https://omgevingswet.overheid.nl/regels-op-de-kaart/zoeken/locatie?locatie-stelsel=RD&locatie-x=${X.toFixed(0)}&locatie-y=${Y.toFixed(0)}`]]); tab('info'); const g = W.G;
  const plan = url(API.plan, { service: 'WMS', version: '1.3.0', request: 'GetFeatureInfo', layers: 'enkelbestemming', query_layers: 'enkelbestemming', styles: '', crs: 'EPSG:28992', bbox: [X - 2, Y - 2, X + 2, Y + 2].join(), width: 101, height: 101, i: 50, j: 50, info_format: 'application/json' });
  const [k, b] = await Promise.allSettled([wfs(API.kad, 'kadastralekaart:Perceel', X, Y, .05, 1), haal(plan)]); if (W.G !== g || nr !== tikNr) return; const q = k.value?.features[0]?.properties, z = b.value?.features[0]?.properties, r = [];
  if (q) r.push(['Perceel', `${q.kadastraleGemeenteWaarde} ${q.sectie} ${q.perceelnummer}`], ['Perceelgrootte', nl(q.kadastraleGrootteWaarde) + ' m²']); if (q) kiesPerceel(k.value.features.find(f => polygonen(f).some(r => inVeelhoek([x, y], lok(r[0])))) || k.value.features[0]); if (z) r.push(['Bestemming', z.naam || z.bestemmingshoofdgroep], ['Hoofdgroep', z.bestemmingshoofdgroep !== z.naam ? z.bestemmingshoofdgroep : null], ['Planstatus', z.dossierstatus || z.planstatus]); if (/^https:\/\/[^\s]+$/.test((z?.verwijzingnaartekst || '').split(',')[0])) { const a = document.createElement('a'); a.className = 'btn'; a.textContent = 'Lees de planregels'; a.href = z.verwijzingnaartekst.split(',')[0]; a.target = '_blank'; a.rel = 'noopener'; a.style.textDecoration = 'none'; $('iK').append(a); } dl([...r, ...basis]); $('iN').textContent = z ? 'Controleer altijd het actuele omgevingsplan; nieuwere wijzigingen staan in Regels op de kaart.' : 'Geen bestemmingsplan gevonden in dit bestand. Kijk in Regels op de kaart.';
}
function meetPunt(p) {
  if (meet.length === 2) { meet.length = 0; while (W.G.meet.children.length) ruimOp(W.G.meet.children[0]); } meet.push(p.clone()); const b = new THREE.Mesh(new THREE.SphereGeometry(clamp(camera.position.distanceTo(p) * .006, .06, 2), 12, 8), new THREE.MeshBasicMaterial({ color: '#d8401f', depthTest: false })); b.position.copy(p); b.renderOrder = 9; W.G.meet.add(b);
  if (meet.length === 2) { const [a, c] = meet, l = new THREE.Line(maakGeo([...a.toArray(), ...c.toArray()]), new THREE.LineBasicMaterial({ color: '#d8401f', depthTest: false })); l.renderOrder = 9; W.G.meet.add(l); const t = `Afstand ${nl(a.distanceTo(c), 2)} m, horizontaal ${nl(Math.hypot(a.x - c.x, a.z - c.z), 2)} m, hoogteverschil ${nl(Math.abs(a.y - c.y), 2)} m`; $('meetO').textContent = t; toast(t, 7000); } else $('meetO').textContent = 'Tik nu het tweede punt aan.'; teken();
}

/* ============ 9. Export ============ */
function bewaar(blob, naam) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = naam; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3e4); }
const bestand = e => `bouwplek-${(W.naam || 'plek').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)}-rd${W.cx.toFixed(0)}-${W.cy.toFixed(0)}.${e}`;
function foto() {
  const pr = renderer.getPixelRatio(), f = Math.min(3840 / Math.max(innerWidth, innerHeight), 4); renderer.setPixelRatio(f); renderer.setSize(innerWidth, innerHeight, false); renderer.render(scene, camera);
  const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const g = c.getContext('2d'); g.drawImage(canvas, 0, 0); const s = Math.round(c.width / 110); g.font = `${s}px "Instrument Sans",sans-serif`; const t = $('src').textContent, w = g.measureText(t).width; g.fillStyle = '#fffc'; g.fillRect(c.width - w - s * 1.6, c.height - s * 2, w + s * 1.6, s * 2); g.fillStyle = '#222'; g.fillText(t, c.width - w - s * .8, c.height - s * .7);
  c.toBlob(b => bewaar(b, bestand('png')), 'image/png'); renderer.setPixelRatio(pr); maat();
}
function exportScene() {
  const g = new THREE.Group(); g.name = 'Omgeving'; g.userData = { rd_x: W.cx, rd_y: W.cy, nap_nul: W.nul, bron: $('src').textContent }; const maq = S.stijl !== 'echt', st = (k, naam) => new THREE.MeshStandardMaterial({ name: naam, color: k, roughness: .9, side: THREE.DoubleSide });
  const wit = st('#f1f0ec', 'Maquette'), grond = maq ? st('#e9e8e4', 'Ondergrond') : new THREE.MeshStandardMaterial({ name: 'Luchtfoto', map: W.grondTex || W.fotoTex, roughness: 1 }), dak = maq ? wit : new THREE.MeshStandardMaterial({ name: 'Daken', map: W.fotoTex, roughness: .9, side: THREE.DoubleSide }), add = (geo, m, n) => { const o = new THREE.Mesh(geo, m); o.name = n; g.add(o); };
  add(W.grond.geometry, grond, 'Maaiveld'); const cache = {};
  for (const o of W.G.pand.children) if (o.userData.toren && !o.userData.toren.weg) add(o.geometry, maq ? wit : new THREE.MeshStandardMaterial({ name: 'Eigen vorm', roughness: .9, side: THREE.DoubleSide, vertexColors: true }), `Gebouw ${o.userData.toren.id}`);
  for (const p of W.panden) if (!p.weg && !p.typeM) for (const k of ['muur', 'dak']) { const [s, c] = p[k]; if (!c) continue; const a = W.batches[p.bi][k].geometry.attributes, sub = (n, w) => Array.from(a[n].array.subarray(s * w, (s + c) * w)), geo = maakGeo(sub('position', 3), sub('normal', 3), k === 'dak' ? { uv: [sub('uv', 2), 2] } : {}); let m = dak; if (k === 'muur') { const [r, gg, b] = a.color.array.subarray(s * 3, s * 3 + 3), h = new THREE.Color(r, gg, b); m = maq ? wit : cache[h.getHexString()] ||= st(h, 'Gevel ' + h.getHexString()); } add(geo, m, `${k === 'dak' ? 'Dak' : 'Gevel'} ${p.id}`); }
  if (!maq && W.G.foto.visible) for (const o of W.G.foto.children) add(o.geometry, new THREE.MeshStandardMaterial({ name: 'Gevelfoto', map: o.material.map, roughness: .9, side: THREE.DoubleSide }), 'Gevelfoto');
  for (const o of W.G.water.children) add(o.geometry, o.userData.soort === 'water' ? st('#5c7377', 'Water') : o.userData.eigen && !maq ? new THREE.MeshStandardMaterial({ name: 'Brug', roughness: .8, side: THREE.DoubleSide, vertexColors: true }) : dak, o.userData.soort);
  { const vast = m => { const nm = new THREE.MeshStandardMaterial({ name: 'Objecten', color: maq ? '#f1f0ec' : m.color || '#999', roughness: .9, side: THREE.DoubleSide, vertexColors: !maq && !!m.vertexColors }); return nm; }; for (const gr of [W.G.opbouw, W.G.straat, W.G.meubel, W.G.lijn]) if (gr.visible) for (const o of gr.children) if (o.visible && o.isMesh && !o.isInstancedMesh) add(o.geometry, vast(o.userData.eigen || o.material), gr === W.G.opbouw ? 'Dakopbouwen' : 'Hekken en muren'); }
  if ($('xBoom').checked && W.G.boomMaq.children.length) { const m = maq ? wit : st('#5f7340', 'Bomen'), M4 = new THREE.Matrix4(); for (const im of W.G.boomMaq.children) { const P = [], N = [], I = [], b = im.geometry, ps = b.attributes.position, no = b.attributes.normal, v = new THREE.Vector3(), nm = new THREE.Matrix3(), stap = Math.ceil(im.count / 1200); for (let i = 0; i < im.count; i += stap) { im.getMatrixAt(i, M4); nm.getNormalMatrix(M4); const o = P.length / 3; for (let j = 0; j < ps.count; j++) { v.fromBufferAttribute(ps, j).applyMatrix4(M4); P.push(v.x, v.y, v.z); v.fromBufferAttribute(no, j).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z); } for (const q of b.index.array) I.push(q + o); } add(maakGeo(P, N, {}, I), m, 'Bomen'); } }
  if (W.ontwerp) { const o = W.ontwerp.obj.clone(); o.name = 'Ontwerp'; g.add(o); } return g;
}
async function exporteer(soort) {
  if (!W.klaar) return toast('Wacht tot de omgeving klaar is met laden.'); toast('Bestand wordt gemaakt…', 60000); await new Promise(r => setTimeout(r, 60));
  try {
    const g = exportScene(); g.updateMatrixWorld(true); if (soort === 'glb') bewaar(new Blob([await new GLTFExporter().parseAsync(g, { binary: true, maxTextureSize: 4096 })]), bestand('glb'));
    else { const uit = [`# Bouwplek ${W.naam || ''}\n# Meters, Y omhoog. Nulpunt RD ${W.cx.toFixed(2)} ${W.cy.toFixed(2)}, NAP ${W.nul.toFixed(2)}\n# ${$('src').textContent}\n`], v = new THREE.Vector3(); let o = 1; g.traverse(m => { if (!m.isMesh) return; const p = m.geometry.attributes.position, l = [`o ${m.name.replace(/\s+/g, '_') || 'deel'}\n`]; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); l.push(`v ${v.x.toFixed(3)} ${v.y.toFixed(3)} ${v.z.toFixed(3)}\n`); } const x = m.geometry.index?.array, n = x ? x.length : p.count; for (let i = 0; i < n; i += 3) l.push(x ? `f ${x[i] + o} ${x[i + 1] + o} ${x[i + 2] + o}\n` : `f ${i + o} ${i + 1 + o} ${i + 2 + o}\n`); o += p.count; uit.push(l.join('')); }); bewaar(new Blob(uit), bestand('obj')); }
    toast('Bestand opgeslagen.');
  } catch (e) { console.error(e); toast('Exporteren lukte niet. Probeer een kleiner gebied of zet bomen uit.'); }
}

/* ============ 10. Bediening ============ */
let toastK; function toast(t, ms = 3600) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastK); toastK = setTimeout(() => { $('toast').hidden = true; }, ms); }
let huidig = 'plek'; function tab(t) { huidig = t; $('dock').classList.remove('dicht'); for (const p of document.querySelectorAll('[data-p]')) p.hidden = p.dataset.p !== t; for (const b of document.querySelectorAll('[data-t]')) b.setAttribute('aria-selected', b.dataset.t === t); $('panel').scrollTop = 0; }
for (const b of document.querySelectorAll('[data-t]')) b.onclick = () => { if (huidig === b.dataset.t && innerWidth <= 800 && !$('dock').classList.contains('dicht')) $('dock').classList.add('dicht'); else tab(b.dataset.t); };
$('loop').onclick = () => startLoop(); $('uit').onclick = stopLoop;
for (const b of $('stijl').children) b.onclick = () => { S.stijl = b.dataset.v; stijl(); zetZon(); };
$('lSeizoen').onchange = () => seizoen(true); $('zSchuin').onclick = () => { stopLoopAls(); const d = W.R * (innerWidth < innerHeight ? 1.9 : 1.35); vlieg(new THREE.Vector3(d * .45, d * .5, d * .72), new THREE.Vector3(0, 2, 0)); }; $('zBoven').onclick = () => { stopLoopAls(); vlieg(new THREE.Vector3(0, W.R * (innerWidth < innerHeight ? 4.6 : 2.9), .5), new THREE.Vector3(0, 0, 0)); }; $('zStraat').onclick = () => { if (!S.loop) startLoop(); };
const LAGEN = ['lBomen', 'lErf', 'lPand', 'lGrond', 'lLijn', 'lStraat', 'lAuto', 'lDak']; try { const v = JSON.parse(localStorage.getItem('bouwplek-lagen') || '{}'); for (const i of LAGEN) if (i in v) $(i).checked = v[i]; } catch { /* geen opslag */ }
for (const i of LAGEN) $(i).onchange = () => { try { localStorage.setItem('bouwplek-lagen', JSON.stringify(Object.fromEntries(LAGEN.map(k => [k, $(k).checked])))); } catch { /* geen opslag */ } if (i === 'lStraat' && $(i).checked && W.straatKlaar) bouwMeubels(); stijl(); detail(i); }; $('lPerceel').onchange = stijl;
const toonStraal = () => { $('straalO').textContent = S.straal + ' m'; }; $('straal').value = S.straal; toonStraal(); $('straal').oninput = e => { S.straal = +e.target.value; toonStraal(); $('herlaad').hidden = S.straal === W.R; }; $('herlaad').onclick = () => laad(W.cx, W.cy, W.naam);
$('file').onchange = e => { if (e.target.files.length) leesModel(e.target.files); e.target.value = ''; };
addEventListener('dragover', e => { e.preventDefault(); $('drop').classList.add('over'); }); addEventListener('dragleave', () => $('drop').classList.remove('over')); addEventListener('drop', e => { e.preventDefault(); $('drop').classList.remove('over'); if (e.dataTransfer.files.length) leesModel(e.dataTransfer.files); });
$('voorbeeld').onclick = voorbeeld; { const g = {}; for (const [id, m] of Object.entries(MODELLEN)) (g[m[2]] ||= []).push(optie(id, m[0])); $('bieb').append(...groepen(Object.entries(g))); $('biebZet').onclick = () => zetBieb($('bieb').value); } $('oRot').oninput = e => { W.ontwerp.rot = +e.target.value; plaatsOntwerp(); toonOntwerp(); }; $('oH').oninput = e => { W.ontwerp.dh = +e.target.value; plaatsOntwerp(); toonOntwerp(); };
$('oE').onchange = e => { W.ontwerp.e = +e.target.value; schikModel(); plaatsOntwerp(); toonOntwerp(); bekijkOntwerp(); }; $('oZ').onchange = e => { W.ontwerp.zop = e.target.checked; schikModel(); plaatsOntwerp(); toonOntwerp(); };
$('oVrij').onclick = () => maakVrij(); $('oZoom').onclick = bekijkOntwerp; $('oWeg').onclick = () => { scene.remove(W.ontwerp.obj); W.ontwerp = null; toonOntwerp(); teken(); }; $('verbT').onclick = () => { for (const { o } of [...W.vlekken || []].reverse()) if (o.ref) boomWeg(o, false); else verberg(o, false, false); for (const p of W.panden) if (p.weg) verberg(p, false, false); W.verborgen.clear(); for (const t of W.bomen || []) if (t.weg) boomWeg(t, false); toonVerborgen(); teken(); };
$('tijd').oninput = e => { stopSpeel(); Z.min = +e.target.value; zetZon(true); }; $('dag').onchange = e => { const [y, m, d] = e.target.value.split('-').map(Number); if (d) { Z.y = y; Z.m = m - 1; Z.d = d; zetZon(); } };
$('dagen').append(...[['21 mrt', 2, 21], ['21 jun', 5, 21], ['21 sep', 8, 21], ['21 dec', 11, 21]].map(([t, m, d]) => { const b = document.createElement('button'); b.className = 'btn'; b.style.flex = '1 1 70px'; b.style.padding = '0 6px'; b.textContent = t; b.onclick = () => { Z.m = m; Z.d = d; zetZon(); }; return b; }));
let speelt = false; function stopSpeel() { speelt = false; $('speel').textContent = 'Speel de dag af'; } $('speel').onclick = () => { if (speelt) return stopSpeel(); speelt = true; $('speel').textContent = 'Stop'; if (Z.min > 1290) Z.min = 300; };
$('meet').onclick = () => { meet = meet ? null : []; $('meet').setAttribute('aria-pressed', !!meet); $('meet').textContent = meet ? 'Stop met meten' : 'Afstand meten'; $('meetO').textContent = 'Tik twee punten aan voor afstand en hoogteverschil.'; while (W.G?.meet.children.length) ruimOp(W.G.meet.children[0]); teken(); };
$('xPng').onclick = foto; $('xGlb').onclick = () => exporteer('glb'); $('xObj').onclick = () => exporteer('obj'); $('deel').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('Link gekopieerd.'); } catch { toast(location.href, 9000); } };
$('komp').onclick = () => { const d = camera.position.distanceTo(ctl.target), y = camera.position.y - ctl.target.y; vlieg(new THREE.Vector3(ctl.target.x, camera.position.y, ctl.target.z + Math.sqrt(Math.max(1, d * d - y * y))), ctl.target.clone()); };
addEventListener('keydown', e => { if (!S.loop) return; if (e.key === 'Escape') return stopLoop(); loop.toets[e.key.toLowerCase()] = true; if (e.key.startsWith('Arrow')) e.preventDefault(); teken(); }); addEventListener('keyup', e => { delete loop.toets[e.key.toLowerCase()]; }); addEventListener('blur', () => { loop.toets = {}; });
{ const j = $('joy'), k = j.firstChild; let id = null; const zet = e => { const r = j.getBoundingClientRect(); let x = (e.clientX - r.left - 58) / 44, y = (e.clientY - r.top - 58) / 44; const l = Math.max(1, Math.hypot(x, y)); loop.jx = x / l * 1.5; loop.jy = y / l * 1.5; k.style.transform = `translate(${x / l * 34}px,${y / l * 34}px)`; teken(); }; j.onpointerdown = e => { id = e.pointerId; j.setPointerCapture(id); zet(e); }; j.onpointermove = e => { if (e.pointerId === id) zet(e); }; j.onpointerup = j.onpointercancel = () => { id = null; loop.jx = loop.jy = 0; k.style.transform = ''; }; }

/* zoeken */
let zk, zi = -1, zn = 0; const TYPE = { adres: 'adres', weg: 'straat', woonplaats: 'plaats', postcode: 'postcode', gemeente: 'gemeente', perceel: 'perceel' };
const punt = s => s.match(/POINT\(([\d.]+) ([\d.]+)\)/).slice(1).map(Number);
function ga(x, y, naam) { if (x < 10000 || x > 280000 || y < 300000 || y > 625000) return toast('Deze plek ligt buiten Nederland.'); $('sug').hidden = true; $('q').blur(); if (huidig === 'info') tab('plek'); stopSpeel(); return laad(x, y, naam); }
async function vraag(q) {
  const m = q.match(/^\s*(-?\d+(?:[.,]\d+)?)[\s,;]+(\d+(?:[.,]\d+)?)\s*$/); if (m) { const a = +m[1].replace(',', '.'), b = +m[2].replace(',', '.'); const [x, y] = a > 1000 ? [a, b] : wgsNaarRd(a, b); return [{ weergavenaam: `${nl(x)}, ${nl(y)}`, type: 'punt', rd: [x, y] }]; }
  const p = { q, rows: 8, fq: 'type:(adres OR weg OR woonplaats OR postcode OR gemeente OR perceel)', fl: 'id,weergavenaam,type,centroide_rd' }; let d = (await haal(url(API.zoek + 'suggest', { ...p, fl: 'id,weergavenaam,type' }), 'json', 2)).response.docs; if (!d.length) d = (await haal(url(API.zoek + 'free', p), 'json', 2)).response.docs; return d;
}
async function kiesTreffer(d) { $('q').value = d.weergavenaam; $('sug').hidden = true; try { const xy = d.rd || punt(d.centroide_rd || (await haal(url(API.zoek + 'lookup', { id: d.id, fl: 'centroide_rd' }))).response.docs[0].centroide_rd); ga(...xy, d.weergavenaam); } catch (e) { toast('Deze plek kon niet worden opgehaald. Probeer het nog eens.'); } }
function toonTreffers(l) { const u = $('sug'); zi = -1; u.hidden = false; if (!l.length) { const p = document.createElement('p'); p.textContent = 'Niets gevonden. Probeer straat, huisnummer en plaats.'; return u.replaceChildren(p); } u.replaceChildren(...l.map(d => { const li = document.createElement('li'), b = document.createElement('button'), s = document.createElement('span'), t = document.createElement('small'); b.type = 'button'; s.textContent = d.weergavenaam; t.textContent = TYPE[d.type] || d.type; b.append(s, t); b.onclick = () => kiesTreffer(d); li.append(b); return li; })); }
async function zoek(direct) { const q = $('q').value.trim(), n = ++zn; if (q.length < 3) { $('sug').hidden = true; return; } try { const l = await vraag(q); if (n !== zn) return; if (direct && l.length) return kiesTreffer(l[0]); toonTreffers(l); } catch (e) { if (n === zn) toast('Zoeken lukt nu niet. Controleer je verbinding.'); } }
$('q').oninput = () => { clearTimeout(zk); zk = setTimeout(zoek, 220); }; $('q').onfocus = () => $('q').select();
$('q').onkeydown = e => { const b = [...$('sug').querySelectorAll('button')]; if (e.key === 'Escape') $('sug').hidden = true; if (!b.length || !/^Arrow(Up|Down)$/.test(e.key)) return; e.preventDefault(); zi = (zi + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length; b.forEach((k, i) => k.classList.toggle('on', i === zi)); };
$('zoek').onsubmit = e => { e.preventDefault(); clearTimeout(zk); const b = $('sug').querySelectorAll('button')[zi]; if (b && !$('sug').hidden) b.click(); else zoek(true); }; canvas.addEventListener('pointerdown', () => { $('sug').hidden = true; });

/* beeldlus: tekent alleen als er iets verandert */
function maat() { const w = innerWidth, h = innerHeight; for (const k of ['pRand', 'pLijn', 'pDoor', 'pKies']) M[k].resolution.set(w, h); renderer.setSize(w, h, false); camera.aspect = w / h; if (w > 800) camera.setViewOffset(w, h, -206, 0, w, h); else camera.setViewOffset(w, h, 0, S.loop ? 0 : ($('dock').offsetHeight - 70) / 2, w, h); if (S.loop) camera.clearViewOffset(); camera.updateProjectionMatrix(); teken(); }
addEventListener('resize', maat); new MutationObserver(maat).observe(document.body, { attributeFilter: ['class'] }); new ResizeObserver(maat).observe($('dock'));
let vorigT = performance.now(), sch = 0;
renderer.setAnimationLoop(t => {
  const dt = Math.min(.05, (t - vorigT) / 1000); vorigT = t;
  if (speelt) { Z.min += dt * 70; if (Z.min >= 1435) { Z.min = 1435; stopSpeel(); } zetZon(true); }
  if (vlucht) { const k = clamp((performance.now() - vlucht.t) / vlucht.ms, 0, 1), e = k * k * (3 - 2 * k); camera.position.lerpVectors(vlucht.a, vlucht.b, e); ctl.target.lerpVectors(vlucht.c, vlucht.d, e); if (k === 1) vlucht = null; teken(); }
  if (S.loop) stapLoop(dt); else if (ctl.enabled) ctl.update();
  if (S.loop && W.G?.water.children.length && S.stijl === 'echt') { U.tijd.value += dt; vuil = Math.max(vuil, 1); }
  if (vuil > 0) { vuil--; if (!S.loop && W.hoogte) { const p = camera.position, m = Math.abs(p.x) < W.R && Math.abs(p.z) < W.R ? W.hoogte(p.x, p.z) + 1.2 : W.bodem + 2; if (p.y < m) p.y = m; } if (!S.loop && W.hoogte) { const p = camera.position, h = p.y - W.hoogte(clamp(p.x, -W.R, W.R), clamp(p.z, -W.R, W.R)), nb = clamp(Math.min(h, p.distanceTo(ctl.target)) * .06, .25, 25); if (Math.abs(nb - camera.near) > camera.near * .12) { camera.near = nb; camera.updateProjectionMatrix(); } } schaduwVak(); const r = S.loop ? loop.yaw : Math.atan2(camera.position.x - ctl.target.x, camera.position.z - ctl.target.z); $('naald').setAttribute('transform', `rotate(${r * 180 / Math.PI} 22 22)`); renderer.render(scene, camera); }
});
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); toast('De 3D-weergave is gestopt. Herlaad de pagina, liefst met een kleiner gebied.', 2e4); });

/* start: link met plek, anders de Markt in Rijssen */
tab('plek'); maat(); W.wgs = [52.31, 6.52]; zetZon();
{ const h = new URLSearchParams(location.hash.slice(1)), rd = h.get('rd')?.split(',').map(Number); if (rd?.length === 2 && rd.every(Number.isFinite)) { const r = +h.get('r'); if (r >= 50 && r <= 500) { S.straal = r; $('straal').value = r; toonStraal(); } ga(...rd, h.get('n') || 'Gedeelde plek'); } else ga(232650, 480650, 'Centrum van Rijssen'); }
if (renderer.proef) renderer.ram = U.ram; if (renderer.proef) addEventListener('keydown', e => {          // alleen controleweergave
  const doel = { 6: 'winkel', 7: 'kerk', 8: 'station', 9: 'flat', 0: 'horeca' }[e.key], gp = doel && W.panden.filter(p => p.soort === doel && p.voor).sort((a, b) => (b.zaken.length > 0) - (a.zaken.length > 0) || Math.hypot(...a.mid) - Math.hypot(...b.mid))[0]; if (gp) { const g = gp.voor, d = Math.max(16, g.len * 1.1), mx = (g.a[0] + g.b[0]) / 2, my = (g.a[1] + g.b[1]) / 2; camera.position.set(mx + g.n[0] * d + g.n[1] * d * .5, g.z0 + (doel === 'winkel' || doel === 'horeca' ? 3.4 : 12), -(my + g.n[1] * d - g.n[0] * d * .5)); ctl.target.set(mx, g.z0 + 4, -my); ctl.update(); $('dock').hidden = true; camera.clearViewOffset(); renderer.beeld(scene, camera, W.zonv.clone().normalize()); }
  if (e.key === 'n') { $('stat').hidden = false; $('stat').style.cssText = 'width:820px;font-size:12px'; $('stat').textContent = W.panden.filter(p => !/woning|bijgebouw|overig/.test(p.soort)).map(p => `${p.osm?.name || p.zaken.map(z => z.naam).filter(Boolean).slice(0, 2).join('+') || '-'}: ${p.soort} (${p.bron}, ${p.at.oorspronkelijkbouwjaar})`).join(' | ').slice(0, 5200); }
  const z = { 1: [.9, 1.1, 1.2], 2: [.25, .16, .32], 3: [-.2, .1, .25], 4: [.02, 2.2, .3] }[e.key]; if (z) { const d = W.R; camera.position.set(z[0] * d, z[1] * d, z[2] * d); ctl.target.set(0, 4, 0); ctl.update(); } if (e.key === 'z') renderer.zoekDubbel = !renderer.zoekDubbel; if (z || e.key === 'p' || e.key === 'z') { $('dock').hidden = true; camera.clearViewOffset(); camera.updateProjectionMatrix(); renderer.beeld(scene, camera, W.zonv.clone().normalize()); if (renderer.zoekDubbel) { $('stat').hidden = false; $('stat').style.width = '600px'; $('stat').textContent = renderer.dubbel; } } if (e.key === 'm') { $('stat').hidden = false; $('stat').style.width = '900px'; $('stat').textContent = W.dbg; } if (e.key === 'k') { $('stat').hidden = false; $('stat').style.width = '600px'; $('stat').textContent = klok.join(' | '); }
});
if (renderer.proef && /[?&]zicht=/.test(location.search)) { const rij = location.search.match(/zicht=([0-9a-z]+)/)[1], wacht = setInterval(() => { if (!W.klaar || !$('stat').hidden) return; clearInterval(wacht); const oog = location.search.match(/oog=([-\d.,]+)/)?.[1].split(',').map(Number); for (const k of rij) dispatchEvent(new KeyboardEvent('keydown', { key: k })); if (oog) { camera.position.set(oog[0], oog[1], oog[2]); ctl.target.set(oog[3], oog[4], oog[5]); ctl.update(); dispatchEvent(new KeyboardEvent('keydown', { key: 'p' })); } document.title = 'gereed'; }, 400); }
window.__bouwplek = { MODELLEN, kiesType, zetBieb, besteModel, infoPand, kies, boomWeg, verberg, bouwAutos, klok, SOORT, W, S, Z, gevels, openGevelfoto, scene, camera, ctl, renderer, zetZon, stijl, buurtFotos, laad: ga, startLoop, stopLoop, voorbeeld, exportScene, teken };
