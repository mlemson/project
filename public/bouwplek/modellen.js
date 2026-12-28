/* Ontwerpen uit tekenprogramma's inlezen: IFC (Revit, Archicad, BlenderBIM, SketchUp) en SketchUp zelf (SKP, en de export naar DAE en KMZ).
   Alles gebeurt in de browser; het bestand gaat nergens naartoe. De lezers zijn groot en worden pas opgehaald als ze nodig zijn. */
import * as THREE from 'three';
const WEBIFC = 'https://cdn.jsdelivr.net/npm/web-ifc@0.0.81/', KAAL = '#e9e6df';

/* KMZ, IFCZIP en ZIP: de bestanden die erin zitten */
export async function pakUit(files) {
  const uit = []; for (const f of files) {
    if (!/\.(kmz|ifczip|zip)$/i.test(f.name)) { uit.push(f); continue; }
    const { unzipSync } = await import('fflate'), z = unzipSync(new Uint8Array(await f.arrayBuffer()));
    for (const [pad, d] of Object.entries(z)) { const naam = pad.split(/[\\/]/).pop(); if (naam && !naam.startsWith('._') && d.length) uit.push(new File([d], naam)); }
  }
  return uit;
}

/* Elk materiaal naar een soort die met zon en omgevingslicht meedoet */
export function zelfdeLicht(o, kleur = true) {
  const zet = m => new THREE.MeshStandardMaterial({ name: m.name, color: kleur ? m.color : KAAL, map: m.map || null, roughness: .8, side: THREE.DoubleSide, transparent: m.opacity < 1, opacity: m.opacity });
  o.traverse(c => { if (c.isMesh) c.material = Array.isArray(c.material) ? c.material.map(zet) : zet(c.material); }); return o;
}

export async function leesDae(tekst, man) {
  const { ColladaLoader } = await import('three/addons/loaders/ColladaLoader.js'), r = new ColladaLoader(man).parse(tekst, ''); if (!r) throw new Error('geen geldige DAE'); return zelfdeLicht(r.scene);
}

/* SketchUp: componenten blijven gedeeld; wat verborgen is of op een verborgen tag staat blijft weg. Geeft een GLB in meters */
export async function skpNaarGlb(buf) {
  const { buildInstancedScene, toInstancedGLB } = await import('openskp'), s = buildInstancedScene(new Uint8Array(buf)), snoei = k => { k.children = k.children.filter(c => !c.hidden && !s.layerHidden?.[c.layer]); k.children.forEach(snoei); }; snoei(s.sceneHierarchy);
  const glb = toInstancedGLB(s, { textures: true }); return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength);
}

/* IFC: alle bouwdelen, per kleur samengevoegd. Ruimtes, sparingen en het terrein van de tekenaar blijven weg: de echte ondergrond ligt er al */
export async function leesIfc(buf) {
  const I = await import('web-ifc'), api = new I.IfcAPI(); api.SetWasmPath(WEBIFC, true); await api.Init(undefined, true);
  try {
    const id = api.OpenModel(new Uint8Array(buf)); if (id < 0) throw new Error('geen geldige IFC');
    const weg = new Set([I.IFCSITE, I.IFCSPACE, I.IFCOPENINGELEMENT, I.IFCVIRTUALELEMENT, I.IFCANNOTATION, I.IFCGRID]), vorm = new Map(), kleuren = new Map(); let nul = null;
    api.StreamAllMeshes(id, mesh => {
      if (weg.has(api.GetLineType(id, mesh.expressID))) return;
      for (let i = 0; i < mesh.geometries.size(); i++) {
        const g = mesh.geometries.get(i), nr = g.geometryExpressID; if (g.geomType) continue;
        if (!vorm.has(nr)) { const q = api.GetGeometry(id, nr); vorm.set(nr, { v: api.GetVertexArray(q.GetVertexData(), q.GetVertexDataSize()).slice(), i: api.GetIndexArray(q.GetIndexData(), q.GetIndexDataSize()).slice() }); q.delete(); }
        const q = vorm.get(nr); if (!q.i.length) continue; const c = g.hasColor === false ? null : g.color, k = c ? [c.x, c.y, c.z, c.w].map(v => v.toFixed(3)).join() : 'kaal', M = [...g.flatTransformation];
        nul ||= [M[12], M[14]];            // modellen staan soms op echte RD-coördinaten: te groot voor de videokaart
        (kleuren.get(k) || kleuren.set(k, { c: c && [c.x, c.y, c.z, c.w], l: [] }).get(k)).l.push({ q, M });
      }
    });
    const uit = new THREE.Group(), n3 = new THREE.Matrix3(), m4 = new THREE.Matrix4(), n = new THREE.Vector3();
    for (const { c, l } of kleuren.values()) {
      const nv = l.reduce((s, d) => s + d.q.v.length / 6, 0), P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), X = new Uint32Array(l.reduce((s, d) => s + d.q.i.length, 0)); let o = 0, x = 0;
      for (const { q: { v, i }, M } of l) {
        n3.getNormalMatrix(m4.fromArray(M)); const spiegel = m4.determinant() < 0, o0 = o;
        for (let k = 0; k < v.length; k += 6, o++) { const a = v[k], b = v[k + 1], d = v[k + 2]; P[o * 3] = M[0] * a + M[4] * b + M[8] * d + M[12] - nul[0]; P[o * 3 + 1] = M[1] * a + M[5] * b + M[9] * d + M[13]; P[o * 3 + 2] = M[2] * a + M[6] * b + M[10] * d + M[14] - nul[1]; n.set(v[k + 3], v[k + 4], v[k + 5]).applyMatrix3(n3).normalize().toArray(N, o * 3); }
        for (let k = 0; k < i.length; k += 3, x += 3) { X[x] = i[k] + o0; X[x + 1] = i[k + (spiegel ? 2 : 1)] + o0; X[x + 2] = i[k + (spiegel ? 1 : 2)] + o0; }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(new THREE.BufferAttribute(X, 1));
      const a = c ? c[3] : 1; uit.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: c ? new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace) : KAAL, roughness: a < 1 ? .1 : .8, side: THREE.DoubleSide, transparent: a < 1, opacity: Math.max(.15, a), depthWrite: a >= 1 })));
    }
    if (!uit.children.length) throw new Error('geen vormen in dit IFC-bestand'); return uit;
  } finally { api.Dispose(); }
}
