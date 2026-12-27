/* tools/lib/house-walk.mjs: CAN ONE WALK THROUGH A HOUSE THAT STANDS, FURNISHED?

   walkHouse(CBZ, [{ name, b, plan }], { from: [x, z], margin }) floods the
   ground, the stairs and every storey of one house (all its blocks) from a
   point outside its front door, with a body 0.38 m round and 1.7 m tall on the
   game's own colliders and platforms (a step up of 0.42 m, doors open, loose chairs
   shoved aside as systems/pushables.js does), and
   says what it could not get to: a room, a part of a room of more than 1.2 m2,
   a doorway one cannot go through from one side to the other.

   .map(block, storey) draws one.

   nans(root) counts what has no position.                                  */
const S = 0.1, R = 0.378, TALL = 1.7, STEP = 0.42, DROP = 0.9;

export function nans(root) {
  const out = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    let n = o.matrixWorld.elements.some((v) => !Number.isFinite(v)) ? 1 : 0;
    const p = o.geometry && o.geometry.attributes && o.geometry.attributes.position; if (p && p.array) for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) n++;
    if (n) out.push((o.name || o.type) + (o.material && o.material.name ? "(" + o.material.name + ")" : "") + " " + n);
  });
  return out;
}

export function walkHouse(C, blocks, o) {
  const m = o.margin || 5, box = [1e9, -1e9, 1e9, -1e9], open = new Set();
  for (const { b, plan } of blocks) { box[0] = Math.min(box[0], b.ox - b.w / 2); box[1] = Math.max(box[1], b.ox + b.w / 2); box[2] = Math.min(box[2], b.oz - b.d / 2); box[3] = Math.max(box[3], b.oz + b.d / 2); for (const d of plan.doors || []) if (d.col) open.add(d.col); }
  box[0] = Math.min(box[0] - m, o.from[0] - 1); box[1] = Math.max(box[1] + m, o.from[0] + 1); box[2] = Math.min(box[2] - m, o.from[1] - 1); box[3] = Math.max(box[3] + m, o.from[1] + 1);
  for (const d of (C.cityDoorsGet && C.cityDoorsGet()) || []) for (const k of ["col", "col2", "collider"]) if (d && d[k]) open.add(d[k]);
  const [X0, X1, Z0, Z1] = box, nx = Math.ceil((X1 - X0) / S), nz = Math.ceil((Z1 - Z0) / S), BX = Math.ceil(X1 - X0) + 1, BZ = Math.ceil(Z1 - Z0) + 1;
  const bins = (list, pad) => { const G = Array.from({ length: BX * BZ }, () => []); for (const c of list) for (let i = Math.max(0, Math.floor(c.minX - pad - X0)); i <= Math.min(BX - 1, Math.floor(c.maxX + pad - X0)); i++) for (let j = Math.max(0, Math.floor(c.minZ - pad - Z0)); j <= Math.min(BZ - 1, Math.floor(c.maxZ + pad - Z0)); j++) G[i * BZ + j].push(c); return G; };
  const solid = bins(C.colliders.filter((c) => !c.door && !c.pushProp && !open.has(c)), R + 0.05), plats = bins(C.platforms, 0);
  // the floor under (x, z) for feet at y, or null
  const floor = (x, z, y) => {
    let best = y - DROP <= 0 && y + STEP >= 0 ? 0 : null;
    for (const p of plats[Math.floor(x - X0) * BZ + Math.floor(z - Z0)] || []) {
      if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue; let t = p.top; const r = p.ramp;
      if (r && !r.dir) { const a = r.axis === "x" ? [x, r.x0, r.x1] : [z, r.z0, r.z1]; t = r.y0 + (r.y1 - r.y0) * Math.max(0, Math.min(1, (a[0] - a[1]) / (a[2] - a[1]))); }
      if (t <= y + STEP + 0.03 && t >= y - DROP && (best == null || t > best)) best = t;
    }
    return best;
  };
  const stands = (x, z, y) => {
    for (const c of solid[Math.floor(x - X0) * BZ + Math.floor(z - Z0)] || []) {
      if (c.y0 != null && (c.y0 >= y + TALL || c.y1 <= y + STEP)) continue; let dx, dz;
      if (c.yaw && c.hw != null) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), u = x - c.cx, v = z - c.cz, a = u * k - v * s, b = u * s + v * k; dx = Math.max(0, Math.abs(a) - c.hw); dz = Math.max(0, Math.abs(b) - c.hd); }
      else { dx = Math.max(c.minX - x, 0, x - c.maxX); dz = Math.max(c.minZ - z, 0, z - c.maxZ); }
      if (dx * dx + dz * dz < R * R) return c;
    }
    return null;
  };
  // (a square of the grid is free where the body fits anywhere in it: a doorway of 0.8 m leaves his middle 4 cm)
  const hit = (x, z, y) => { const c = stands(x, z, y); if (!c) return null; for (const [u, v] of [[0.045, 0], [-0.045, 0], [0, 0.045], [0, -0.045], [0.022, 0], [-0.022, 0], [0, 0.022], [0, -0.022]]) if (!stands(x + u, z + v, y)) return null; return c; };
  const at = (i, j) => [X0 + (i + 0.5) * S, Z0 + (j + 0.5) * S], seen = new Map();
  const has = (i, j, y) => { const L = seen.get(i * nz + j); return !!L && L.some((v) => Math.abs(v - y) < 0.35); };
  const cell = (x, z) => [Math.floor((x - X0) / S), Math.floor((z - Z0) / S)], todo = [[...cell(...o.from), 0]];
  while (todo.length) {
    const [i, j, y0] = todo.pop(); if (i < 0 || j < 0 || i >= nx || j >= nz) continue; const [x, z] = at(i, j), y = floor(x, z, y0);
    if (y == null || has(i, j, y) || hit(x, z, y)) continue;
    const k = i * nz + j; seen.has(k) ? seen.get(k).push(y) : seen.set(k, [y]);
    todo.push([i + 1, j, y], [i - 1, j, y], [i, j + 1, y], [i, j - 1, y]);
  }
  const bad = []; let rooms = 0, doors = 0;
  const why = (x, z, y) => { const c = hit(x, z, y); return c ? "solid " + [c.minX - o.o[0], c.maxX - o.o[0], c.minZ - o.o[1], c.maxZ - o.o[1]].map((v) => v.toFixed(2)).join(" ") : "free"; };
  for (const { name, b, plan } of blocks) {
    const F = plan.F, W = (d, t) => { const p = F.P(d, t); return [b.ox + p.x, b.oz + p.z]; };
    for (const fl of plan.floors) for (const r of fl.rooms) {
      rooms++; const y = fl.y, a = W(r.d0, r.t0), q = W(r.d1, r.t1), lo = cell(Math.min(a[0], q[0]), Math.min(a[1], q[1])), hi = cell(Math.max(a[0], q[0]), Math.max(a[1], q[1])), left = new Set(); let got = 0;
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) if (has(i, j, y)) got++; else { const p = at(i, j), f = floor(p[0], p[1], y); if (f != null && Math.abs(f - y) < 0.25 && !hit(p[0], p[1], f)) left.add(i * nz + j); }
      const id = name + " storey " + fl.k + " " + r.type + " (" + [(a[0] + q[0]) / 2 - o.o[0], (a[1] + q[1]) / 2 - o.o[1]].map((v) => v.toFixed(1)).join(", ") + ")";
      if (!got) { bad.push("cannot get to " + id); continue; }
      // what is free and shut off: the floor a body has from there, not only where its middle can stand
      while (left.size) { const k0 = left.values().next().value, st = [k0]; left.delete(k0); let n = 0, sx = 0, sz = 0; while (st.length) { const k = st.pop(), i = Math.floor(k / nz), j = k % nz; n++; sx += i; sz += j; for (const e of [k + nz, k - nz, k + 1, k - 1]) if (left.delete(e)) st.push(e); } if (n * S * S > 1.2) { const p = at(sx / n, sz / n); bad.push((n * S * S).toFixed(1) + " m2 shut off in " + id + " about " + (p[0] - o.o[0]).toFixed(1) + ", " + (p[1] - o.o[1]).toFixed(1)); } }
    }
    // through every doorway, from 0.75 m on one side to 0.75 m on the other
    const way = (across, d, t, w, y, id) => {
      doors++; const mid = W(d, t), go = (e) => { const q = [cell(...mid)], did = new Set(); const c0 = q[0]; for (let n = 1; n <= w / 2 / S; n++) { const u = across ? W(d, t + n * S) : W(d + n * S, t), v = across ? W(d, t - n * S) : W(d - n * S, t); q.push(cell(...u), cell(...v)); }
        while (q.length) { const [i, j] = q.pop(), k = i * nz + j; if (did.has(k) || Math.abs(i - c0[0]) > 13 || Math.abs(j - c0[1]) > 13) continue; did.add(k); if (!has(i, j, y)) continue; const p = at(i, j), f = F.dOf(p[0] - b.ox, p[1] - b.oz), g = F.tOf(p[0] - b.ox, p[1] - b.oz), out = (across ? f - d : g - t) * e; if (out > 0.75) return true; if (out < -0.12) continue; q.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]); } return false; };
      const l = go(1), h = go(-1); if (l && h) return; const s = l ? -1 : 1, u = across ? W(d + s * 0.5, t) : W(d, t + s * 0.5);
      bad.push("the door " + id + " (" + (mid[0] - o.o[0]).toFixed(1) + ", " + (mid[1] - o.o[1]).toFixed(1) + ") " + (l || h ? "is blocked on one side: " : "cannot be got to: ") + why(...u, y));
    };
    for (const fl of plan.floors) {
      for (const w of fl.walls) for (const g of w.gaps) way(w.across, w.across ? w.at : g.c, w.across ? g.c : w.at, g.w, fl.y, name + " storey " + fl.k + " " + (g.label || ""));
      const wt = b.wt || 0.4; for (const w of plan.wins) if (w.out && w.k === fl.k) { const a = (w.a0 + w.a1) / 2, f = w.wall === "front" || w.wall === "back"; way(f, f ? (w.wall === "front" ? -wt / 2 : F.D + wt / 2) : a, f ? a : w.wall === "lo" ? F.tLo - wt / 2 : F.tHi + wt / 2, w.a1 - w.a0, fl.y, name + " storey " + fl.k + " outer " + w.wall); }
      if (fl.k === 0) way(true, -wt / 2, 0, 1.4, fl.y, name + " front");
    }
  }
  // a storey as text, 0.2 m to a letter: . reached, o free and not reached, # taken, blank no floor
  const map = (name, k) => { const { b, plan } = blocks.find((q) => q.name === name), y = plan.floors[k].y, lo = cell(b.ox - b.w / 2 - 1, b.oz - b.d / 2 - 1), hi = cell(b.ox + b.w / 2 + 1, b.oz + b.d / 2 + 1), L = []; for (let j = hi[1]; j >= lo[1]; j -= 2) { let s = (at(0, j)[1] - o.o[1]).toFixed(1).padStart(6) + " "; for (let i = lo[0]; i <= hi[0]; i += 2) { const p = at(i, j), f = floor(p[0], p[1], y); s += has(i, j, y) ? "." : f == null || Math.abs(f - y) > 0.25 ? " " : hit(p[0], p[1], f) ? "#" : "o"; } L.push(s); } L.push("x from " + (at(lo[0], 0)[0] - o.o[0]).toFixed(1)); return L.join("\n"); };
  return { bad, rooms, doors, cells: seen.size, map };
}
