/* Hulpweergave zonder videokaart, alleen voor controle (open de site met ?proef). Tekent de scène met de processor. */
import * as THREE from 'three';
export function proefRenderer(canvas) {
  const r = { proef: true, shadowMap: {}, info: { render: {} }, capabilities: { maxTextureSize: 4096, getMaxAnisotropy: () => 1 }, setPixelRatio() {}, getPixelRatio: () => 1, compile() {}, render() {},
    setSize(w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }, setAnimationLoop(f) { const s = t => { f(t); setTimeout(() => s(performance.now()), 200); }; s(performance.now()); } };
  const cache = new Map(), pix = m => { const im = m?.image; if (!im || !im.getContext) return null; const k = m.version + '|' + m.uuid; if (!cache.has(m.uuid) || cache.get(m.uuid).k !== k) cache.set(m.uuid, { k, w: im.width, h: im.height, d: im.getContext('2d').getImageData(0, 0, im.width, im.height).data }); return cache.get(m.uuid); };
  r.beeld = (scene, camera, zon) => {
    const W = canvas.width, H = canvas.height, g = canvas.getContext('2d'), out = g.createImageData(W, H), D = out.data, Z = new Float32Array(W * H).fill(1e9); for (let i = 0; i < W * H; i++) { D[i * 4] = 196; D[i * 4 + 1] = 214; D[i * 4 + 2] = 226; D[i * 4 + 3] = 255; }
    scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); const VP = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); let tel = 0;
    const lijnen = [], teken = (geo, mat, MW, tint) => {
      const P = geo.attributes.position, I = geo.index?.array, U = geo.attributes.uv, C = mat.vertexColors && geo.attributes.color, n = I ? I.length : P.count, T = pix(mat.map), M = new THREE.Matrix4().multiplyMatrices(VP, MW).elements, w = MW.elements, X = new Float32Array(P.count), Y = new Float32Array(P.count), Q = new Float32Array(P.count), k = mat.color || { r: 1, g: 1, b: 1 }, tr = tint || { r: 1, g: 1, b: 1 };
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), q = M[3] * x + M[7] * y + M[11] * z + M[15]; Q[i] = q; X[i] = ((M[0] * x + M[4] * y + M[8] * z + M[12]) / q * .5 + .5) * W; Y[i] = (.5 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / q * .5) * H; }
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), op = mat.transparent ? mat.opacity : 1;
      for (let t = 0; t < n; t += 3) {
        const i = I ? I[t] : t, j = I ? I[t + 1] : t + 1, l = I ? I[t + 2] : t + 2; if (Q[i] < .3 || Q[j] < .3 || Q[l] < .3) continue; const x0 = X[i], y0 = Y[i], x1 = X[j], y1 = Y[j], x2 = X[l], y2 = Y[l], ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (!ar) continue;
        const ax = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - .5)), bx = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - .5)), ay = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - .5)), by = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) - .5)); if (ax > bx || ay > by) continue; tel++;
        a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, j); c.fromBufferAttribute(P, l); b.sub(a); c.sub(a); b.cross(c).transformDirection(MW); const li = .55 + .6 * Math.max(0, Math.abs(b.dot(zon)) * (b.dot(zon) > 0 || mat.side === 2 ? 1 : 0)), cr = (C ? C.getX(i) : 1) * k.r * tr.r, cg = (C ? C.getY(i) : 1) * k.g * tr.g, cb = (C ? C.getZ(i) : 1) * k.b * tr.b, s = v => 255 * Math.min(1, Math.pow(v, .4545) * li), R = s(cr), G = s(cg), B = s(cb), q0 = 1 / Q[i], q1 = 1 / Q[j], q2 = 1 / Q[l];
        for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
          const e1 = ((x + .5 - x0) * (y2 - y0) - (x2 - x0) * (y + .5 - y0)) / ar, e2 = ((x1 - x0) * (y + .5 - y0) - (x + .5 - x0) * (y1 - y0)) / ar, e0 = 1 - e1 - e2; if (e0 < 0 || e1 < 0 || e2 < 0) continue; const q = e0 * q0 + e1 * q1 + e2 * q2, z = 1 / q, p = y * W + x; if (z >= Z[p] && mat.depthTest !== false) continue; let rr = R, gg = G, bb = B;
          if (T && U) { const u = (e0 * U.getX(i) * q0 + e1 * U.getX(j) * q1 + e2 * U.getX(l) * q2) * z, v = 1 - (e0 * U.getY(i) * q0 + e1 * U.getY(j) * q1 + e2 * U.getY(l) * q2) * z, o = (Math.min(T.h - 1, Math.max(0, v * T.h | 0)) * T.w + Math.min(T.w - 1, Math.max(0, u * T.w | 0))) * 4; if (mat.alphaTest && T.d[o + 3] < 90) continue; rr = Math.min(255, T.d[o] * R / 255 * 1.15); gg = Math.min(255, T.d[o + 1] * G / 255 * 1.15); bb = Math.min(255, T.d[o + 2] * B / 255 * 1.15); }
          const o = p * 4; D[o] += (rr - D[o]) * op; D[o + 1] += (gg - D[o + 1]) * op; D[o + 2] += (bb - D[o + 2]) * op; if (op === 1) Z[p] = z;
        }
      }
    };
    const loop = o => { if (!o.visible) return; if (o.isMesh && !o.material.isShaderMaterial && o.geometry.attributes.position) { if (o.isInstancedMesh) { const m = new THREE.Matrix4(), k = new THREE.Color(1, 1, 1); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); if (o.instanceColor) o.getColorAt(i, k); teken(o.geometry, o.material, m, k); } } else teken(o.geometry, o.material, o.matrixWorld); } else if (o.isLineSegments2) lijnen.push(o); for (const c of o.children) loop(c); }; loop(scene);
    g.putImageData(out, 0, 0); r.info.render.triangles = tel; const v = new THREE.Vector3();
    for (const o of lijnen) { const s = o.geometry.attributes.instanceStart.data.array, m = o.material; g.strokeStyle = '#' + m.color.getHexString(); g.lineWidth = m.linewidth; g.globalAlpha = m.opacity; g.lineCap = 'round'; g.beginPath(); for (let i = 0; i < s.length; i += 6) { const a = v.set(s[i], s[i + 1], s[i + 2]).project(camera).toArray(), za = a[2], b = v.set(s[i + 3], s[i + 4], s[i + 5]).project(camera); if (za > 1 || b.z > 1) continue; g.moveTo((a[0] + 1) / 2 * W, (1 - a[1]) / 2 * H); g.lineTo((b.x + 1) / 2 * W, (1 - b.y) / 2 * H); } g.stroke(); g.globalAlpha = 1; }
    return tel;
  };
  return r;
}
