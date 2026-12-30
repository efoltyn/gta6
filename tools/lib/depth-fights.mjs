/* tools/lib/depth-fights.mjs: WHICH DRAWN FACES THE DEPTH BUFFER CANNOT TELL APART.

   A face lying in another face's plane, or a hair above it, facing the same
   way and of another colour, flickers: the two come to the same depth to
   within a step or two of the buffer, which of them wins is decided by
   rounding, and the rounding changes with every move of the camera. This finds
   every such pair in a scene graph, by its triangles as the GPU is given them
   (merged and quantised batches, instances, vertex colours).

     const S = new FaceSet(THREE, cx, cz);      // positions are kept relative to (cx, cz), so millimetres survive Float32
     S.add(mesh, { x0, x1, z0, z1, wide });     // its triangles in that box (an InstancedMesh: every instance), and the walls wide metres round it
     for (const f of S.fights({ limit: 0.012 })) ...

   A FIGHT is { a, b, gap, gapMax, area, w, at: [x, y, z], n: [x, y, z], swap }:
   a the upper of the two, b the lower ({ mesh, mat, inst, rgb }), gap / gapMax
   the least and most distance between them where they overlap, area the
   overlap in m2 that can be seen, w its width (metres).

   HOW FAR OFF IT STARTS is `fightsFrom(f, near)`, from the depth buffer's own
   arithmetic (tools/lib/facade-geom.mjs depthFightRange): a buffer of 24 bits
   steps by z^2 / (near * 2^24) metres at z, and two faces need DEPTH_K = 4 of
   those steps between them. Seen aslant the line of sight crosses the gap at an
   angle, so a FLOOR under a standing eye (h metres over it, z away) shows
   gap * z / h of depth between the layers, and fights only from
   z = gap * near * 2^24 / (4 h); a WALL can be looked at square on. A corner's
   numbers are 32 bit floats of the mesh's own metres: a mesh whose vertices are
   given 2 km from its origin has them to 0.1 mm, and that is taken off the gap.

   NOT A FIGHT: the same look twice (one material, one colour within 4%); a pair
   where neither writes depth (they are painted in order); a pair the
   polygonOffset of the upper one holds apart; one that nobody can see (every
   way out from it comes out of something opaque: it lies inside a body or behind a skin);
   the same triangle drawn twice (its depth is the same number both times, and
   the later one wins every time). */
import { DEPTH_K } from "./facade-geom.mjs";

const LEVELS = 14, CELL0 = 0.25, HASH = 1 << 21, HMASK = HASH - 1;
const WAY = 3, HALL = 40, SLIT = 0.1, SHEET = 0.4, UNDER = 0.4;              // metres a way out is followed; a gap no eye gets into; as low as one goes
const SLANTS = [1, 0.87, 0.6, 0.3, 0.07];                       // cosines: from square on to the floor of a corridor from its other end
const F32 = Math.pow(2, -24), THIN = 0.004;                     // (an overlap narrower than 4 mm is a pixel at 4 m: a seam, not a stripe)

export function lookOf(m) {
  if (m._flick) return m._flick;
  const c = m.color || { r: 1, g: 1, b: 1 }, e = m.emissive && m.emissiveIntensity !== 0 ? m.emissive : null, k = e ? (m.emissiveIntensity == null ? 1 : m.emissiveIntensity) : 0;
  const tr = !!m.transparent, op = tr ? (m.opacity == null ? 1 : m.opacity) : 1;
  const q = {
    m, rgb: [c.r, c.g, c.b], em: e ? [e.r * k, e.g * k, e.b * k] : [0, 0, 0], map: m.map || null, basic: !!m.isMeshBasicMaterial, shader: !!m.isShaderMaterial, tr, op,
    vc: !!m.vertexColors, side: m.side | 0, dw: m.depthWrite !== false, dt: m.depthTest !== false,
    pf: m.polygonOffset ? +m.polygonOffsetFactor || 0 : 0, pu: m.polygonOffset ? +m.polygonOffsetUnits || 0 : 0,
    skip: m.visible === false || m.colorWrite === false || op < 0.04 || (m.userData && m.userData._cbzSightFade === "far"),
  };
  Object.defineProperty(m, "_flick", { value: q, configurable: true, enumerable: false });
  return q;
}

/* HOW FAR FROM THE EYE THE PAIR STARTS TO FIGHT, metres, and how far off it is still a thing to be seen: it flickers when the
   first is the smaller. In a room a strip is seen until it is thinner than a pixel (62 degrees over 1,080 lines: 1 mrad), and
   the room is ROOM across. Out of doors nothing under two pixels is looked at: a wall's parts from STREET, the ground from a
   ROOF, and what is big (0.25 m and more) from as far as it is five pixels wide, FAR at most. */
export const PIXEL = 0.001, ROOM = 25, STREET = 50, ROOF = 40, FAR = 70;
const square = (g, near, steps) => Math.sqrt(g * near * steps / DEPTH_K);
export function fightsFrom(f, o) {
  const steps = Math.pow(2, (o && o.bits) || 24), g = f.gap - f.err; if (g <= 0) return 0;
  let d = square(g, 0.1, steps); if (d > 30) d = Math.max(30, square(g, 0.2, steps));      // (the lens begins at 0.1 m by a wall, at 0.2 m and more in the open: city/mode.js lensNear)
  return f.inside && Math.abs(f.n[1]) > 0.7 ? Math.max(d, g * 0.1 * steps / (DEPTH_K * 1.6)) : d;
}
export function seenTo(f) { return f.inside ? Math.min(f.w / PIXEL, ROOM) : Math.min(f.w / PIXEL / 2, f.n[1] > 0.7 ? ROOF : Math.max(STREET, Math.min(FAR, f.w / PIXEL / 5))); }
export const flickers = (f) => (f.swap >= 0 ? Math.min(f.swap, fightsFrom(f)) : fightsFrom(f)) < seenTo(f);

const grow = (a, n) => { const b = new a.constructor(Math.max(n, a.length * 2)); b.set(a); return b; };

export class FaceSet {
  constructor(THREE, cx, cz) {
    this.T = THREE; this.cx = cx || 0; this.cz = cz || 0; this.n = 0;
    const c = 1 << 16;
    this.P = new Float32Array(c * 9); this.N = new Float32Array(c * 3); this.B = new Float32Array(c * 6); this.C = new Float32Array(c * 3);
    this.own = new Int32Array(c); this.V = new Int32Array(c); this.cls = new Uint8Array(c); this.lev = new Uint8Array(c); this.twin = new Uint8Array(c);
    this.items = [];                                          // { mesh, inst, mat }
  }
  /* every triangle of a mesh (of one instance, given `inst`) inside the box; list: only these (their first indices, of a mesh of one material) */
  add(mesh, box, inst, list) {
    const T = this.T, g = mesh.geometry, pos = g && g.attributes && g.attributes.position;
    if (!pos || !pos.count) return 0;
    if (mesh.isInstancedMesh && inst == null) { let k = 0; for (let i = 0; i < mesh.count; i++) k += this.add(mesh, box, i); return k; }
    let M = mesh.matrixWorld, tint = null;
    if (inst != null) {
      M = new T.Matrix4(); mesh.getMatrixAt(inst, M); M.premultiply(mesh.matrixWorld);
      if (mesh.instanceColor) { tint = new T.Color(); mesh.getColorAt(inst, tint); }
    }
    const e = M.elements;
    if (Math.abs(e[0]) + Math.abs(e[1]) + Math.abs(e[2]) < 1e-6) return 0;
    const mir = M.determinant() < 0 ? -1 : 1;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material], idx = g.index, col = g.attributes.color, dr = g.drawRange;
    const all = idx ? idx.count : pos.count, end = Math.min(all, dr.count === Infinity ? all : dr.start + dr.count);
    const groups = Array.isArray(mesh.material) && g.groups.length ? g.groups : [{ start: dr.start, count: end - dr.start, materialIndex: 0 }];
    const cx = this.cx, cz = this.cz, plain = !pos.isInterleavedBufferAttribute && !pos.normalized && pos.itemSize === 3 && pos.array ? pos.array : null;
    if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox, err = 2 * F32 * Math.max(-bb.min.x, bb.max.x, -bb.min.y, bb.max.y, -bb.min.z, bb.max.z);
    const q = this._q || (this._q = new Float64Array(9));
    let made = 0;
    for (const gr of groups) {
      const m = mats[gr.materialIndex || 0]; if (!m) continue;
      const L = lookOf(m); if (L.skip) continue;
      const vc = L.vc && col ? col : null; let item = -1;
      for (let at = 0, i = Math.max(gr.start, dr.start), to = Math.min(end, gr.start + gr.count); list ? at < list.length : i + 2 < to; i += 3) {
        if (list) i = list[at++];
        for (let k = 0; k < 3; k++) {
          const v = idx ? idx.getX(i + k) : i + k; let x, y, z;
          if (plain) { x = plain[v * 3]; y = plain[v * 3 + 1]; z = plain[v * 3 + 2]; } else { x = pos.getX(v); y = pos.getY(v); z = pos.getZ(v); }
          q[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12] - cx; q[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; q[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] - cz;
        }
        const x0 = Math.min(q[0], q[3], q[6]), x1 = Math.max(q[0], q[3], q[6]), z0 = Math.min(q[2], q[5], q[8]), z1 = Math.max(q[2], q[5], q[8]);
        let rim = 0;                                           // (outside the box: only what can stand in the way of a look, box.wide metres round it)
        if (box && (x1 < box.x0 - cx || x0 > box.x1 - cx || z1 < box.z0 - cz || z0 > box.z1 - cz)) {
          rim = box.wide || 0; if (!rim || L.tr || L.shader || x1 < box.x0 - cx - rim || x0 > box.x1 - cx + rim || z1 < box.z0 - cz - rim || z0 > box.z1 - cz + rim || Math.max(x1 - x0, z1 - z0) < 1) continue;
        }
        const ax = q[3] - q[0], ay = q[4] - q[1], az = q[5] - q[2], bx = q[6] - q[0], by = q[7] - q[1], bz = q[8] - q[2];
        let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(nl > 4e-5)) continue;                            // (under 0.2 cm2)
        const s = mir * (L.side === 1 ? -1 : 1) / nl; nx *= s; ny *= s; nz *= s;
        if (item < 0) { item = this.items.length; this.items.push({ mesh, inst: inst == null ? -1 : inst, mat: m, look: L, tint, err }); }
        let r = L.rgb[0], gg = L.rgb[1], b = L.rgb[2];
        if (vc) { const v0 = idx ? idx.getX(i) : i, v1 = idx ? idx.getX(i + 1) : i + 1, v2 = idx ? idx.getX(i + 2) : i + 2; r *= (vc.getX(v0) + vc.getX(v1) + vc.getX(v2)) / 3; gg *= (vc.getY(v0) + vc.getY(v1) + vc.getY(v2)) / 3; b *= (vc.getZ(v0) + vc.getZ(v1) + vc.getZ(v2)) / 3; }
        if (tint) { r *= tint.r; gg *= tint.g; b *= tint.b; }
        for (let f = L.side === 2 ? 2 : 1; f > 0; f--) {       // (a double sided face is a face each way)
          const t = this.n++; if (t * 9 + 9 > this.P.length) this._grow();
          const sg = f === 2 ? -1 : 1, N = this.N, B = this.B, P = this.P, C = this.C;
          for (let k = 0; k < 9; k++) P[t * 9 + k] = q[k];
          N[t * 3] = nx * sg; N[t * 3 + 1] = ny * sg; N[t * 3 + 2] = nz * sg; C[t * 3] = r; C[t * 3 + 1] = gg; C[t * 3 + 2] = b;
          B[t * 6] = x0; B[t * 6 + 1] = x1; B[t * 6 + 2] = Math.min(q[1], q[4], q[7]); B[t * 6 + 3] = Math.max(q[1], q[4], q[7]); B[t * 6 + 4] = z0; B[t * 6 + 5] = z1;
          const X = Math.abs(nx), Y = Math.abs(ny), Z = Math.abs(nz), a = Y >= X && Y >= Z ? 1 : X >= Z ? 0 : 2;
          this.twin[t] = f === 2 ? 1 : 0; this.cls[t] = rim ? 255 : a * 2 + (N[t * 3 + a] > 0 ? 1 : 0); this.own[t] = item; this.V[t] = idx ? idx.getX(i) : i;
          const ext = Math.max(x1 - x0, B[t * 6 + 3] - B[t * 6 + 2], z1 - z0); let l = 0; while (l < LEVELS - 1 && CELL0 * (1 << l) < ext) l++; this.lev[t] = l;
          made++;
        }
      }
    }
    return made;
  }
  _grow() { const n = this.own.length * 2; this.P = grow(this.P, n * 9); this.N = grow(this.N, n * 3); this.B = grow(this.B, n * 6); this.C = grow(this.C, n * 3); this.own = grow(this.own, n); this.V = grow(this.V, n); this.cls = grow(this.cls, n); this.twin = grow(this.twin, n); this.lev = grow(this.lev, n); }

  /* a hashed grid for each size of triangle: a triangle is filed in the cells (of its own size) it touches */
  index() {
    if (this.head) return;
    const n = this.n, B = this.B, head = this.head = new Int32Array(HASH).fill(-1); this.levels = [];
    let cap = Math.max(1024, n * 4), nx = new Int32Array(cap), who = new Int32Array(cap), k = 0; const used = new Uint8Array(LEVELS);
    for (let t = 0; t < n; t++) {
      const l = this.lev[t], c = CELL0 * (1 << l), b = t * 6; used[l] = 1;
      const x0 = Math.floor(B[b] / c), x1 = Math.floor(B[b + 1] / c), y0 = Math.floor(B[b + 2] / c), y1 = Math.floor(B[b + 3] / c), z0 = Math.floor(B[b + 4] / c), z1 = Math.floor(B[b + 5] / c);
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
        if (k === cap) { cap *= 2; nx = grow(nx, cap); who = grow(who, cap); }
        const h = key(l, x, y, z); who[k] = t; nx[k] = head[h]; head[h] = k++;
      }
    }
    this.next = nx; this.who = who; for (let l = 0; l < LEVELS; l++) if (used[l]) this.levels.push(l);
    this.stamp = new Int32Array(n).fill(-1); this.stampN = 0;
  }

  /* no eye sees the ray's start along it: within `len` it comes out of some opaque mesh more often than it goes into it (it began
     inside that body, or behind a skin that has only a front), or meets the front of one nearer than `slit`, where no eye fits */
  blocked(ox, oy, oz, dx, dy, dz, len, slit, skipA, skipB) {
    const IN = this._in || (this._in = []), HOW = this._how || (this._how = []); IN.length = HOW.length = 0; let hit = false;
    this.ray(ox, oy, oz, dx, dy, dz, len, skipA, skipB, (t, d, back, L) => {
      if (!back && d < (L.side === 2 ? SHEET : slit)) { hit = true; return 0; }
      if (L.side !== 2) { const o = this.own[t], q = IN.indexOf(o); if (q < 0) { IN.push(o); HOW.push(back ? 1 : -1); } else HOW[q] += back ? 1 : -1; }
      return len;
    });
    if (hit) return true; for (let q = 0; q < HOW.length; q++) if (HOW[q] > 0) return true; return false;
  }
  /* ... and, further out, the first thing the ray comes to is the back of a wall that has only a front: a house with nothing in it; or the
     back of the very thing the faces belong to, whatever its material draws: the hold of a closed wagon */
  hollow(ox, oy, oz, dx, dy, dz, skipA, skipB) {
    const A = this.own[skipA], B = this.own[skipB], shell = (t, L) => L.side !== 2 || this.own[t] === A || this.own[t] === B;
    const first = (x, y, z, dx, dy, dz, got) => { let best = HALL; this.ray(x, y, z, dx, dy, dz, best, skipA, skipB, (t, d, back, L) => { got(t, d < best - 1e-4, d < best + 1e-4, back, L); best = Math.min(best, d); return best + 1e-4; }); return best; };
    let shut = false, floor = false; const d = first(ox, oy, oz, dx, dy, dz, (t, nearer, same, back, L) => { const o = this.own[t]; if (nearer) { shut = back && shell(t, L); floor = !back && dy < 0 && this.N[t * 3 + 1] > 0.7 && o !== A && o !== B; } else if (same && back && shell(t, L)) shut = true; });
    // (or it comes down on the ground inside a body that stands on it: straight up from there is that body's top, from within)
    if (!shut && floor) first(ox + dx * d, oy + dy * d + 1e-3, oz + dz * d, 0, 1, 0, (t, nearer, same, back) => { const o = this.own[t]; if (nearer) shut = false; if ((nearer || same) && back && !this.twin[t] && (o === A || o === B)) shut = true; });
    return shut;
  }
  /* is there a place in the room for an eye as far from the point as it must be for the two to fight? A line of sight that meets them at a slant
     (cos c) crosses more of the gap between them, gap / c, and they hold for 1 / sqrt(c) times as far; what stands in its way ends it, and so does
     `to`, the distance from which nobody looks at so small a thing any more */
  farOff(x, y, z, nx, ny, nz, from, plain, to, a, b) {
    let ux = Math.abs(nx) < 0.8 ? 1 : 0, uy = ux ? 0 : 1, uz = 0; const d = ux * nx + uy * ny; ux -= d * nx; uy -= d * ny; uz -= d * nz; const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux; x += nx * 2e-4; y += ny * 2e-4; z += nz * 2e-4;
    let ways = 0; for (const c of SLANTS) for (let i = 0; i < (c === 1 ? 1 : 12); i++) {      // (one slanting line that finds a window is no place to stand: two)
      const w = i * Math.PI / 6 + 0.13, q = Math.sqrt(1 - c * c), dx = nx * c + (ux * Math.cos(w) + vx * Math.sin(w)) * q, dy = ny * c + (uy * Math.cos(w) + vy * Math.sin(w)) * q, dz = nz * c + (uz * Math.cos(w) + vz * Math.sin(w)) * q, len = plain ? from : from / Math.sqrt(c); if (len > to) return false;
      if (y + dy * len < 0.3 && dy < 0) continue;              // (nobody looks up out of the ground)
      let free = true; this.ray(x, y, z, dx, dy, dz, len, a, b, () => { free = false; return 0; }); if (free && (c === 1 || ++ways > 1)) return true;
    }
    return false;
  }
  // every opaque face on the ray, as the grid gives them: got(face, how far, from behind?, its look) says how far to go on
  ray(ox, oy, oz, dx, dy, dz, len, skipA, skipB, got) {
    const { B, P, N, head, next, who } = this, st = this.stamp2 || (this.stamp2 = new Int32Array(this.n).fill(-1)), id = this.rayN = (this.rayN | 0) + 1;
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(dx) < 1e-9 ? 1e9 : 1 / Math.abs(dx), iy = Math.abs(dy) < 1e-9 ? 1e9 : 1 / Math.abs(dy), iz = Math.abs(dz) < 1e-9 ? 1e9 : 1 / Math.abs(dz);
    for (const l of this.levels) {
      const c = CELL0 * (1 << l); let x = Math.floor(ox / c), y = Math.floor(oy / c), z = Math.floor(oz / c), at = 0;
      let tx = (sx > 0 ? (x + 1) * c - ox : ox - x * c) * ix, ty = (sy > 0 ? (y + 1) * c - oy : oy - y * c) * iy, tz = (sz > 0 ? (z + 1) * c - oz : oz - z * c) * iz;
      while (at <= len) {
        for (let k = head[key(l, x, y, z)]; k >= 0; k = next[k]) {
          const t = who[k]; if (st[t] === id) continue; st[t] = id;
          const m = t * 3, p = t * 9, nx = N[m], ny = N[m + 1], nz = N[m + 2], nd = nx * dx + ny * dy + nz * dz; if (nd < 1e-4 && nd > -1e-4 || t === skipA || t === skipB) continue;
          const d = ((P[p] - ox) * nx + (P[p + 1] - oy) * ny + (P[p + 2] - oz) * nz) / nd; if (d < 1e-5 || d > len) continue;
          const hx = ox + dx * d, hy = oy + dy * d, hz = oz + dz * d, b = t * 6, e = 1e-4; if (hx < B[b] - e || hx > B[b + 1] + e || hy < B[b + 2] - e || hy > B[b + 3] + e || hz < B[b + 4] - e || hz > B[b + 5] + e) continue;
          const L = this.items[this.own[t]].look; if (L.tr || L.shader || !L.dw || L.m.alphaTest > 0) continue;
          let in3 = true;
          for (let i = 0, sg = 0; i < 3 && in3; i++) {
            const q = p + i * 3, r = p + (i + 1) % 3 * 3, ux = P[r] - P[q], uy = P[r + 1] - P[q + 1], uz = P[r + 2] - P[q + 2], wx = hx - P[q], wy = hy - P[q + 1], wz = hz - P[q + 2];
            const s = (uy * wz - uz * wy) * nx + (uz * wx - ux * wz) * ny + (ux * wy - uy * wx) * nz; if (s < 1e-9 && s > -1e-9) continue; if (!sg) sg = s; else if (s * sg < 0) in3 = false;
          }
          if (in3) { len = got(t, d, nd > 0, L); if (!len) return; }
        }
        if (tx <= ty && tx <= tz) { at = tx; tx += c * ix; x += sx; } else if (ty <= tz) { at = ty; ty += c * iy; y += sy; } else { at = tz; tz += c * iz; z += sz; }
      }
    }
  }
  /* can an eye be anywhere it sees this point from? nine ways out, and two of them have to be free (one only: down the inside of a pipe) */
  seen(x, y, z, nx, ny, nz, a, b) {
    let ux = Math.abs(nx) < 0.8 ? 1 : 0, uy = ux ? 0 : 1, uz = 0; const d = ux * nx + uy * ny; ux -= d * nx; uy -= d * ny; uz -= d * nz; const l = Math.hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux; x += nx * 2e-4; y += ny * 2e-4; z += nz * 2e-4;
    if (ny < -0.7 && (y < UNDER || this.blocked(x, y, z, 0, -1, 0, UNDER, UNDER, a, b))) return false;      // (it looks at a floor from under the knee, or lies under the ground)
    const out = (dx, dy, dz) => !this.blocked(x, y, z, dx, dy, dz, WAY, SLIT, a, b) && !this.hollow(x, y, z, dx, dy, dz, a, b); let ways = out(nx, ny, nz) ? 1 : 0;
    for (let i = 0; i < 8; i++) { const w = i * Math.PI / 4 + 0.2, c = Math.cos(w) * 0.87, s = Math.sin(w) * 0.87; if (out(nx * 0.5 + ux * c + vx * s, ny * 0.5 + uy * c + vy * s, nz * 0.5 + uz * c + vz * s) && ++ways > 1) return true; }
    return false;
  }

  differ(i, j) {
    const A = this.items[this.own[i]].look, B = this.items[this.own[j]].look, C = this.C;
    const dc = Math.max(Math.abs(C[i * 3] - C[j * 3]), Math.abs(C[i * 3 + 1] - C[j * 3 + 1]), Math.abs(C[i * 3 + 2] - C[j * 3 + 2]), Math.abs(A.em[0] - B.em[0]), Math.abs(A.em[1] - B.em[1]), Math.abs(A.em[2] - B.em[2]));
    if (dc > 0.04) return true;
    if (A === B) return false;
    const img = (L) => (L.map ? L.map.image || L.map : null);
    return img(A) !== img(B) || A.basic !== B.basic || A.shader !== B.shader || Math.abs(A.op - B.op) > 0.04;
  }

  /* every pair within `limit` metres. own: { x0, x1, z0, z1 } world: only those whose middle is in it (a tile's own) */
  fights(o) {
    o = o || {}; const lim = o.limit || 0.012, minArea = o.minArea || 1e-4, minW = o.minW || THIN; this.inside = !!o.inside; this.all = !!o.all;
    this.index();
    const { P, N, B, cls, lev, own, stamp, head, next, who, levels } = this, out = [], n = this.n, cx = this.cx, cz = this.cz;
    const PA = new Float64Array(64), PB = new Float64Array(64);
    this.tests = 0; this.unseen = 0; this.apart = 0;
    for (let i = 0; i < n; i++) {
      if (cls[i] === 255) continue;
      const bi = i * 6, X0 = B[bi] - lim, X1 = B[bi + 1] + lim, Y0 = B[bi + 2] - lim, Y1 = B[bi + 3] + lim, Z0 = B[bi + 4] - lim, Z1 = B[bi + 5] + lim, li = lev[i], ci = cls[i], ni = i * 3;
      for (const l of levels) {
        if (l < li) continue;
        const c = CELL0 * (1 << l), x0 = Math.floor(X0 / c), x1 = Math.floor(X1 / c), y0 = Math.floor(Y0 / c), y1 = Math.floor(Y1 / c), z0 = Math.floor(Z0 / c), z1 = Math.floor(Z1 / c);
        for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let k = head[key(l, x, y, z)]; k >= 0; k = next[k]) {
          const j = who[k]; if (stamp[j] === i || (l === li && j >= i)) continue; stamp[j] = i;
          if (cls[j] !== ci) continue;
          const bj = j * 6; if (B[bj] > X1 || B[bj + 1] < X0 || B[bj + 2] > Y1 || B[bj + 3] < Y0 || B[bj + 4] > Z1 || B[bj + 5] < Z0) continue;
          const nj = j * 3; if (N[ni] * N[nj] + N[ni + 1] * N[nj + 1] + N[ni + 2] * N[nj + 2] < 0.9995) continue;
          this.tests++;
          const f = this._pair(i, j, ci >> 1, lim, minArea, minW, PA, PB); if (!f) continue;
          if (o.gone && (o.gone(f.a.mesh, f.at[0], f.at[2]) || o.gone(f.b.mesh, f.at[0], f.at[2]))) continue;
          if (o.own && (f.at[0] < o.own.x0 || f.at[0] >= o.own.x1 || f.at[2] < o.own.z0 || f.at[2] >= o.own.z1)) continue;
          out.push(f);
        }
      }
    }
    return out;
  }
  _pair(i, j, a, lim, minArea, minW, PA, PB) {
    const { P, N, items, own } = this, u = a === 0 ? 1 : 0, v = a === 2 ? 1 : 2, pi = i * 9, pj = j * 9;
    const Ii = items[own[i]], Ij = items[own[j]], Li = Ii.look, Lj = Ij.look;
    if (!Li.dw && !Lj.dw) return null; if (!Li.dt || !Lj.dt) return null;
    // j's triangle cut by i's three edges, in the plane of the other two axes
    let n = 3, S = PA, D = PB; for (let k = 0; k < 3; k++) { S[k * 2] = P[pj + k * 3 + u]; S[k * 2 + 1] = P[pj + k * 3 + v]; }
    const ax = P[pi + u], ay = P[pi + v], bx = P[pi + 3 + u], by = P[pi + 3 + v], ex = P[pi + 6 + u], ey = P[pi + 6 + v], ccw = (bx - ax) * (ey - ay) - (by - ay) * (ex - ax) > 0 ? 1 : -1;
    for (let k = 0; k < 3 && n >= 3; k++) {
      const x0 = k === 0 ? ax : k === 1 ? bx : ex, y0 = k === 0 ? ay : k === 1 ? by : ey, x1 = k === 0 ? bx : k === 1 ? ex : ax, y1 = k === 0 ? by : k === 1 ? ey : ay;
      n = cut(S, n, D, (px, py) => ccw * ((x1 - x0) * (py - y0) - (y1 - y0) * (px - x0))); const t = S; S = D; D = t;
    }
    if (n < 3) return null;
    // the height of each plane along axis a, as a function of (u, v): and what is between them
    const A = N[i * 3 + a], Ax = -N[i * 3 + u] / A, Ay = -N[i * 3 + v] / A, A0 = P[pi + a] - Ax * P[pi + u] - Ay * P[pi + v], Bn = N[j * 3 + a], Bx = -N[j * 3 + u] / Bn, By = -N[j * 3 + v] / Bn, B0 = P[pj + a] - Bx * P[pj + u] - By * P[pj + v];
    const k = A, sep = (x, y) => (A0 + Ax * x + Ay * y - B0 - Bx * x - By * y) * k;      // metres along the normal that i stands over j
    n = cut(S, n, D, (x, y) => lim - sep(x, y)); { const t = S; S = D; D = t; } if (n < 3) return null;
    n = cut(S, n, D, (x, y) => lim + sep(x, y)); { const t = S; S = D; D = t; } if (n < 3) return null;
    let ar = 0, mx = 0, my = 0, s0 = 1e9, s1 = -1e9, far = 0;
    for (let q = 0; q < n; q++) { const r = (q + 1) % n, x = S[q * 2], y = S[q * 2 + 1], w = x * S[r * 2 + 1] - S[r * 2] * y; ar += w; mx += x; my += y; const s = sep(x, y); if (s < s0) s0 = s; if (s > s1) s1 = s; for (let p = 0; p < q; p++) far = Math.max(far, Math.hypot(x - S[p * 2], y - S[p * 2 + 1])); }
    const area = Math.abs(ar / 2 / A), w = area / Math.max(far, 1e-6); if (area < minArea || w < minW) return null;
    mx /= n; my /= n;
    if (!this.differ(i, j)) return null;
    // the very same triangle: the same three numbers, the same depth
    if (s1 - s0 < 1e-9 && Math.abs(s0) < 1e-9 && sameTri(P, pi, pj)) return null;
    const up = (s0 + s1) / 2 >= 0, hi = up ? i : j, lo = up ? j : i, H = items[own[hi]], Q = items[own[lo]];
    const gap = s0 * s1 <= 0 ? 0 : Math.min(Math.abs(s0), Math.abs(s1)), gapMax = Math.max(Math.abs(s0), Math.abs(s1));
    // what polygonOffset gives the upper one over the lower (a step of slope, steps of depth)
    const pull = Q.look.pf - H.look.pf, unit = Q.look.pu - H.look.pu;
    if (pull >= 0 && unit >= 0 && (pull >= 0.35 || unit >= 2)) return null;      // (a third of a pixel's slope is many times what rounding makes of one plane)
    // ... or, the other way, the lower one over the upper: from this many metres on it shows through (a pixel's slope a step)
    const swap = pull <= -1 && unit <= 0 ? gap / -pull / PIXEL : -1; if (swap >= 0 && (swap < 1 || Q.look.tr && !Q.look.dw)) return null;      // (from the start: a stain in the paint; and a shadow laid over what lies on the ground)
    const f = { a: H, b: Q, gap, gapMax, area, w, n: [N[hi * 3], N[hi * 3 + 1], N[hi * 3 + 2]], swap, pull, unit, err: Math.max(H.err, Q.err), inside: this.inside };
    if (!this.all && !flickers(f)) { this.apart++; return null; }
    // somebody can see it: the middle, and a point toward each corner
    let vis = 0, tot = 0, at = null; const nx = N[hi * 3], ny = N[hi * 3 + 1], nz = N[hi * 3 + 2], pt = [0, 0, 0];
    for (let q = -1; q < n && tot < 3; q++) {
      const x = q < 0 ? mx : mx + (S[q * 2] - mx) * 0.7, y = q < 0 ? my : my + (S[q * 2 + 1] - my) * 0.7; pt[u] = x; pt[v] = y; pt[a] = up ? A0 + Ax * x + Ay * y : B0 + Bx * x + By * y; tot++;
      if (this.seen(pt[0], pt[1], pt[2], nx, ny, nz, i, j) && !vis++) at = [pt[0] + this.cx, pt[1], pt[2] + this.cz];
    }
    if (!vis) { this.unseen++; return null; }
    // (a floor with a ceiling over it is looked at in a room, by somebody who stands on it, however far down the hall)
    if (!f.inside && !this.all && ny > 0.7 && this.blocked(at[0] - this.cx, at[1] + 2e-4, at[2] - this.cz, 0, 1, 0, 120, 120, i, j)) { f.inside = true; if (!flickers(f)) { this.apart++; return null; } }
    const from = f.swap >= 0 ? Math.min(f.swap, fightsFrom(f)) : fightsFrom(f); if (from > 2 && !this.all && !this.farOff(at[0] - this.cx, at[1], at[2] - this.cz, nx, ny, nz, from, from === f.swap, seenTo(f), i, j)) { this.apart++; return null; }
    f.area = area * vis / tot; f.at = at; f.triA = this.tri(hi); f.triB = this.tri(lo); f.va = this.V[hi]; f.vb = this.V[lo]; f.rgbA = this.rgb(hi); f.rgbB = this.rgb(lo);
    return f;
  }
  tri(t) { const q = []; for (let i = 0; i < 9; i++) q.push(this.P[t * 9 + i] + (i % 3 === 0 ? this.cx : i % 3 === 2 ? this.cz : 0)); return q; }
  rgb(t) { return [this.C[t * 3], this.C[t * 3 + 1], this.C[t * 3 + 2]]; }
}
function key(l, x, y, z) { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(l + 1, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 13; return h & HMASK; }
function cut(S, n, D, f) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, x0 = S[i * 2], y0 = S[i * 2 + 1], x1 = S[j * 2], y1 = S[j * 2 + 1], a = f(x0, y0), b = f(x1, y1);
    if (a >= 0) { D[m * 2] = x0; D[m * 2 + 1] = y0; m++; }
    if ((a >= 0) !== (b >= 0)) { const t = a / (a - b); D[m * 2] = x0 + (x1 - x0) * t; D[m * 2 + 1] = y0 + (y1 - y0) * t; m++; }
  }
  return m;
}
function sameTri(P, a, b) {
  for (let i = 0; i < 3; i++) { let hit = false; for (let j = 0; j < 3 && !hit; j++) hit = P[a + i * 3] === P[b + j * 3] && P[a + i * 3 + 1] === P[b + j * 3 + 1] && P[a + i * 3 + 2] === P[b + j * 3 + 2]; if (!hit) return false; }
  return true;
}

/* what a shader throws away: the country's plate runs on under the sea in cells tens of metres wide and is cut at the water's edge by the
   pixel (world/water_shore.js shoreLand), by the field the sea itself is cut with. Is this mesh not drawn at x, z? */
export function cutAway(CBZ) {
  return (mesh, x, z) => {
    if (!/^continent-coast/.test(mesh.name)) return false;
    const t = CBZ.citySeaFieldTexture, B = CBZ.citySeaFieldBounds, I = t && t.image; if (!I || !I.data || !B) return false;
    const W = I.width, H = I.height, n = I.data.length / (W * H), u = (x - B.x) / (B.z - B.x) * W - 0.5, v = (z - B.y) / (B.w - B.y) * H - 0.5; if (!(u > 0 && v > 0 && u < W - 1 && v < H - 1)) return false;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, r = (p, q) => I.data[(q * W + p) * n] / 255, land = (r(i, j) * (1 - a) + r(i + 1, j) * a) * (1 - b) + (r(i, j + 1) * (1 - a) + r(i + 1, j + 1) * a) * b;
    return (0.5 - land) * (CBZ.citySeaRamp || 9) - 1.5 > 1.5;
  };
}
