/* tools/lib/soft-shot.mjs — A PICTURE OF THE NODE CITY, WITHOUT A BROWSER.

   tools/lib/city-node.mjs builds and plays the real city with nothing drawn.
   This draws what stands in its scene graph: a z-buffer over every visible
   mesh and instance in view, flat-lit by one sun and a sky, with material and
   vertex colours. Skinned people are posed by their bones.

   It answers "what stands where, how full, how big, what colour". It has no
   shadows, no post, and no canvas textures (the Node canvas keeps no pixels: a
   sign's words and a floor's grain are missing, a mapped surface shows its
   tint). Two things ARE drawn pixel by pixel: a map that is a THREE.DataTexture
   (its bytes are read), and a material whose shader has a twin in JS,
   material.userData.soft(rgba, wx, wy, wz, nx, ny, nz), which works on the linear
   colour as its GLSL does. Judge a LOOK in the real page; use this to lay a room or a street out.

     import { shoot, keepArrays } from "./lib/soft-shot.mjs";
     const G = loadGame(...); keepArrays(G);        // before the run starts
     shoot(G, { eye: [x, y, z], at: [x, y, z], fov: 70, w: 960, h: 540, file: "x.png", far: 400 });
     returns { tris, meshes } drawn, and with pick: [[px, py], ...] what is at
     those pixels: { name, path, mat, at } */
import { writePng } from "./png.mjs";

/* The static batches let go of their vertex arrays once the GPU has them
   (core/batch.js): remember each one as it goes up. */
export function keepArrays(G) {
  if (G.CBZ) G.CBZ.keepTextures = true;                 // (src/frontier/land.js lets go of its pictures too)
  G.THREE.BufferAttribute.prototype.onUpload = function (cb) { this.onUploadCallback = function () { this._kept = this.array; cb.call(this); }; return this; };
}
const back = (a) => { if (a && !a.array && a._kept) { a.array = a._kept; return a; } return null; };

export function shoot(G, o) {
  const THREE = G.THREE, scene = o.scene || G.CBZ.scene, W = o.w || 960, H = o.h || 540, far = o.far || 300, near = 0.08;
  const cam = new THREE.PerspectiveCamera(o.fov || 65, W / H, near, far);
  cam.position.set(...o.eye); if (o.up) cam.up.set(...o.up); cam.lookAt(...o.at); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  const V = cam.matrixWorldInverse, f = 1 / Math.tan((cam.fov * Math.PI) / 360), fx = (f / cam.aspect) * W / 2, fy = f * H / 2;
  const PV = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, V), fr = new THREE.Frustum().setFromProjectionMatrix(PV, cam.coordinateSystem);
  const zb = new Float32Array(W * H).fill(1e9), px = new Float32Array(W * H * 3), who = o.pick ? new Int32Array(W * H).fill(-1) : null, seen = [];
  const sky = o.sky || [0.62, 0.74, 0.86], gnd = [0.42, 0.44, 0.4]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (y * W + x) * 3, c = y < H / 2 ? sky : gnd; px[k] = c[0]; px[k + 1] = c[1]; px[k + 2] = c[2]; }
  const sun = new THREE.Vector3(0.45, 0.8, 0.35).normalize(), v = new THREE.Vector3(), M = new THREE.Matrix4(), MV = new THREE.Matrix4(), IM = new THREE.Matrix4(), S = new THREE.Sphere();
  let tris = 0, meshes = 0;
  const glass = [];
  function poly(P, n, col, a) {                     // P: view-space points (z negative ahead), already clipped to the near plane
    const X = [], Y = [], Z = []; for (let i = 0; i < n; i++) { const w = -P[i][2]; X.push(W / 2 + (P[i][0] * fx) / w); Y.push(H / 2 - (P[i][1] * fy) / w); Z.push(1 / w); }
    for (let i = 1; i + 1 < n; i++) {
      const x0 = X[0], y0 = Y[0], x1 = X[i], y1 = Y[i], x2 = X[i + 1], y2 = Y[i + 1], ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(ar) < 1e-6) continue;
      const a0 = Math.max(0, Math.floor(Math.min(x0, x1, x2))), a1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2))), b0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))), b1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      for (let y = b0; y <= b1; y++) for (let x = a0; x <= a1; x++) {
        const qx = x + 0.5, qy = y + 0.5, w0 = ((x1 - qx) * (y2 - qy) - (x2 - qx) * (y1 - qy)) / ar, w1 = ((x2 - qx) * (y0 - qy) - (x0 - qx) * (y2 - qy)) / ar, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const d = 1 / (w0 * Z[0] + w1 * Z[i] + w2 * Z[i + 1]), k = y * W + x; if (d > zb[k] + 0.0006 * d) continue;
        if (a == null) { if (who) who[k] = seen.length - 1; zb[k] = d; px[k * 3] = col[0]; px[k * 3 + 1] = col[1]; px[k * 3 + 2] = col[2]; } else for (let c = 0; c < 3; c++) px[k * 3 + c] = px[k * 3 + c] * (1 - a) + col[c] * a;
      }
    }
  }
  // the same for a surface shaded pixel by pixel: P's points carry [view xyz, world xyz, normal xyz, linear rgba, u, v]
  const RGB = [0, 0, 0], soft = [];
  function texel(t, u, v, out) {
    const im = t.image, w = im.width, h = im.height, d = im.data; u = u * t.repeat.x + t.offset.x; v = v * t.repeat.y + t.offset.y;
    const x = Math.floor(((u % 1) + 1) % 1 * w) % w, y = Math.floor(((v % 1) + 1) % 1 * h) % h, k = (y * w + x) * 4, lin = t.colorSpace === THREE.SRGBColorSpace;
    for (let c = 0; c < 3; c++) out[c] = lin ? Math.pow(d[k + c] / 255, 2.2) : d[k + c] / 255; out[3] = d[k + 3] / 255; return out;
  }
  const TX = [1, 1, 1, 1];
  function shade(P, n, m, a) {
    const X = [], Y = [], Z = [], q = new Float64Array(15); for (let i = 0; i < n; i++) { const w = -P[i][2]; X.push(W / 2 + (P[i][0] * fx) / w); Y.push(H / 2 - (P[i][1] * fy) / w); Z.push(1 / w); }
    const bias = (m.polygonOffsetFactor || 0) * 0.0004;
    for (let i = 1; i + 1 < n; i++) {
      const T = [0, i, i + 1], x0 = X[0], y0 = Y[0], x1 = X[i], y1 = Y[i], x2 = X[i + 1], y2 = Y[i + 1], ar = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (Math.abs(ar) < 1e-6) continue;
      const a0 = Math.max(0, Math.floor(Math.min(x0, x1, x2))), a1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2))), b0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))), b1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      for (let y = b0; y <= b1; y++) for (let x = a0; x <= a1; x++) {
        const qx = x + 0.5, qy = y + 0.5, w0 = ((x1 - qx) * (y2 - qy) - (x2 - qx) * (y1 - qy)) / ar, w1 = ((x2 - qx) * (y0 - qy) - (x0 - qx) * (y2 - qy)) / ar, w2 = 1 - w0 - w1; if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const iz = w0 * Z[0] + w1 * Z[i] + w2 * Z[i + 1], d = 1 / iz, k = y * W + x; if (d > zb[k] * (1 - bias) + 0.0006 * d) continue;
        const B = [w0 * Z[0] * d, w1 * Z[i] * d, w2 * Z[i + 1] * d]; for (let c = 3; c < 15; c++) q[c] = P[T[0]][c] * B[0] + P[T[1]][c] * B[1] + P[T[2]][c] * B[2];
        const nl = Math.hypot(q[6], q[7], q[8]) || 1; RGB[0] = q[9]; RGB[1] = q[10]; RGB[2] = q[11]; RGB[3] = q[12]; let al = (a == null ? 1 : a) * q[12];
        if (m.map && m.map.image && m.map.image.data) { texel(m.map, q[13], q[14], TX); RGB[0] *= TX[0]; RGB[1] *= TX[1]; RGB[2] *= TX[2]; al *= TX[3]; } if (m.transparent && al < 0.01) continue; if (!m.transparent) al = 1;
        if (m.userData && m.userData.soft) m.userData.soft(RGB, q[3], q[4], q[5], q[6] / nl, q[7] / nl, q[8] / nl, d);
        const L = 0.42 + 0.18 * (q[7] / nl) + 0.6 * Math.max(0, (q[6] * sun.x + q[7] * sun.y + q[8] * sun.z) / nl); if (who) who[k] = seen.length - 1; if (al > 0.98) zb[k] = d;
        for (let c = 0; c < 3; c++) { const o1 = Math.min(1, Math.pow(Math.max(0, RGB[c] * L), 1 / 2.2)); px[k * 3 + c] = al > 0.98 ? o1 : px[k * 3 + c] * (1 - al) + o1 * al; }
      }
    }
  }
  function clip15(p) { const C = []; for (let i = 0; i < 3; i++) { const A = p[i], B = p[(i + 1) % 3], ina = A[2] < -near, inb = B[2] < -near; if (ina) C.push(A); if (ina !== inb) { const t = (-near - A[2]) / (B[2] - A[2]); C.push(A.map((v0, c) => v0 + (B[c] - v0) * t)); } } return C; }
  function face(p, n3, base, m, a) {
    let dot = n3.dot(sun); const side = m.side; if (side === THREE.DoubleSide) dot = Math.abs(dot); const sl = 0.42 + 0.18 * n3.y, L = o.inside ? 0.72 + 0.16 * Math.abs(n3.y) + 0.1 * Math.abs(n3.x) : sl + 0.6 * Math.max(0, dot);
    const e = m.emissive && m.emissiveIntensity !== 0 ? m.emissive : null, k = m.isMeshBasicMaterial ? 1 : L, col = [0, 1, 2].map((c) => Math.min(1, Math.pow(Math.max(0, base[c] * k + (e ? [e.r, e.g, e.b][c] * (m.emissiveIntensity || 1) * 0.8 * (m.userData.glowByColor ? Math.min(4, base[c] / Math.max(1e-4, [m.color.r, m.color.g, m.color.b][c])) : 1) : 0)), 1 / 2.2)));
    const C = []; for (let i = 0; i < 3; i++) { const A = p[i], B = p[(i + 1) % 3], ina = A[2] < -near, inb = B[2] < -near; if (ina) C.push(A); if (ina !== inb) { const t = (-near - A[2]) / (B[2] - A[2]); C.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, -near]); } }
    if (C.length >= 3) { tris++; if (a != null) glass.push([C, col, a]); else poly(C, C.length, col); }
  }
  const A3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
  function mesh(obj, world, tint) {
    const g = obj.geometry, pos = g && g.attributes && g.attributes.position; if (!pos || !pos.count) return;
    for (const a of [pos, g.attributes.color, g.attributes.uv, g.attributes.normal, g.index]) { const b = back(a); if (b) lent.push(b); if (a && !a.array) return; }
    if (!g.boundingSphere) g.computeBoundingSphere(); S.copy(g.boundingSphere).applyMatrix4(world); if (!obj.isSkinnedMesh && isFinite(S.radius) && (!fr.intersectsSphere(S) || S.center.distanceTo(cam.position) - S.radius > far)) return;
    if (o.min && S.radius / Math.max(1, S.center.distanceTo(cam.position)) < o.min) return;
    meshes++; if (who) seen.push(obj); const mats = Array.isArray(obj.material) ? obj.material : [obj.material], idx = g.index, col = g.attributes.color, dr = g.drawRange, end = Math.min(idx ? idx.count : pos.count, dr.start + dr.count);
    const groups = Array.isArray(obj.material) && g.groups.length ? g.groups : [{ start: dr.start, count: end - dr.start, materialIndex: 0 }]; MV.copy(V);
    for (const gr of groups) {
      const m = mats[gr.materialIndex || 0]; if (!m || m.visible === false || m.colorWrite === false) continue; const op = m.transparent ? (m.opacity == null ? 1 : m.opacity) : 1; if (op < 0.04 || (m.isShaderMaterial && !m.color)) continue;
      const mc = m.color || { r: 0.7, g: 0.7, b: 0.7 }, a = op < 0.98 ? op : null, bs = m.side === THREE.DoubleSide ? 0 : m.side === THREE.BackSide ? -1 : 1;
      const each = (m.userData && m.userData.soft) || (m.map && m.map.image && m.map.image.data && m.map.image.data.length >= m.map.image.width * m.map.image.height * 4), uv = g.attributes.uv, nr = g.attributes.normal;
      if (each && !obj.isSkinnedMesh) {
        const NM = new THREE.Matrix3().getNormalMatrix(world);
        for (let i = gr.start; i + 2 < Math.min(end, gr.start + gr.count); i += 3) {
          const Q = []; for (let k = 0; k < 3; k++) {
            const j = idx ? idx.getX(i + k) : i + k, w = A3[k].fromBufferAttribute(pos, j).applyMatrix4(world); v.copy(w).applyMatrix4(MV); const n0 = nr ? e1.fromBufferAttribute(nr, j).applyMatrix3(NM) : e1.set(0, 1, 0), vc = m.vertexColors && col;
            Q.push([v.x, v.y, v.z, w.x, w.y, w.z, n0.x, n0.y, n0.z, mc.r * (vc ? col.getX(j) : 1), mc.g * (vc ? col.getY(j) : 1), mc.b * (vc ? col.getZ(j) : 1), vc && col.itemSize === 4 ? col.getW(j) : 1, uv ? uv.getX(j) : 0, uv ? uv.getY(j) : 0]);
          }
          nn.crossVectors(e1.subVectors(A3[1], A3[0]), e2.subVectors(A3[2], A3[0])); const facing = (cam.position.x - A3[0].x) * nn.x + (cam.position.y - A3[0].y) * nn.y + (cam.position.z - A3[0].z) * nn.z; if (bs && facing * bs <= 0) continue;
          const C = clip15(Q); if (C.length < 3) continue; tris++; if (m.transparent) soft.push([C, m, a, obj.renderOrder || 0, m.polygonOffsetFactor || 0]); else shade(C, C.length, m, null);
        }
        continue;
      }
      for (let i = gr.start; i + 2 < Math.min(end, gr.start + gr.count); i += 3) {
        const I = [0, 1, 2].map((k) => (idx ? idx.getX(i + k) : i + k)); for (let k = 0; k < 3; k++) { if (obj.isSkinnedMesh) obj.getVertexPosition(I[k], A3[k]); else A3[k].fromBufferAttribute(pos, I[k]); A3[k].applyMatrix4(world); }
        nn.crossVectors(e1.subVectors(A3[1], A3[0]), e2.subVectors(A3[2], A3[0])); if (nn.lengthSq() < 1e-14) continue; nn.normalize();
        const facing = (cam.position.x - A3[0].x) * nn.x + (cam.position.y - A3[0].y) * nn.y + (cam.position.z - A3[0].z) * nn.z; if (bs && facing * bs <= 0) continue; if (facing < 0) nn.negate();
        const va = col && col.itemSize === 4 && m.transparent ? (col.getW(I[0]) + col.getW(I[1]) + col.getW(I[2])) / 3 : 1, c = col ? [col.getX(I[0]), col.getY(I[0]), col.getZ(I[0])] : [1, 1, 1], b = [mc.r * c[0], mc.g * c[1], mc.b * c[2]]; if (tint) { b[0] *= tint.r; b[1] *= tint.g; b[2] *= tint.b; } if (!m.vertexColors && col) { b[0] = mc.r; b[1] = mc.g; b[2] = mc.b; }
        face(A3.map((q) => { v.copy(q).applyMatrix4(MV); return [v.x, v.y, v.z]; }), nn, b, m, va < 0.98 ? va * (a == null ? 1 : a) : a);
      }
    }
  }
  const tc = new THREE.Color(), lent = [];
  (function walk(ob) {
    if (!ob.visible && !ob._cbzScopeHidden) return;        // (core/viewscope.js switches off what the GAME's camera cannot see; this one stands elsewhere)
    if (ob.matrixAutoUpdate) ob.updateMatrix(); if (ob.parent) ob.matrixWorld.multiplyMatrices(ob.parent.matrixWorld, ob.matrix); else ob.matrixWorld.copy(ob.matrix);
    if (ob.isMesh && !ob.userData.metroFar && !(o.skip && o.skip(ob))) {       // (the far city's stand-ins fade themselves out up close, in their shader)
      if (ob.isInstancedMesh) for (let i = 0; i < ob.count; i++) { ob.getMatrixAt(i, IM); M.multiplyMatrices(ob.matrixWorld, IM); if (Math.abs(IM.elements[0]) + Math.abs(IM.elements[1]) + Math.abs(IM.elements[2]) < 1e-5) continue; if (ob.instanceColor) ob.getColorAt(i, tc); mesh(ob, M.clone(), ob.instanceColor ? tc : null); }
      else mesh(ob, ob.matrixWorld, null);
    }
    for (const c of ob.children) walk(c);
  })(scene);
  for (const a of lent) a.array = null;
  soft.sort((p, q) => p[3] - q[3] || q[4] - p[4]); for (const [C, m, a] of soft) shade(C, C.length, m, a);
  glass.sort((p, q) => p[0][0][2] - q[0][0][2]); for (const [C, c, a] of glass) poly(C, C.length, c, a);
  if (o.file) writePng(o.file, W, H, (x, y) => { const k = (y * W + x) * 3; return [px[k] * 255, px[k + 1] * 255, px[k + 2] * 255]; });
  const out = { tris, meshes };
  if (who) out.pick = o.pick.map(([x, y]) => { const m = seen[who[y * W + x]]; if (!m) return null; const path = []; for (let q = m; q && path.length < 6; q = q.parent) path.push(q.name || q.type); const mt = Array.isArray(m.material) ? m.material[0] : m.material, bs = m.geometry.boundingBox || (m.geometry.computeBoundingBox(), m.geometry.boundingBox);
    return { name: m.name, path: path.join(" < "), mat: (mt.name || mt.type) + " #" + (mt.color ? mt.color.getHexString() : "?") + (mt.map ? " map" : "") + " side" + mt.side + " op" + mt.opacity, data: Object.keys(m.userData).join(), box: [bs.min, bs.max].map((v) => [v.x, v.y, v.z].map((n) => +n.toFixed(1))), at: [m.matrixWorld.elements[12], m.matrixWorld.elements[13], m.matrixWorld.elements[14]].map((n) => +n.toFixed(1)) }; });
  return out;
}
