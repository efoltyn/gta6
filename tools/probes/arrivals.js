/* WHAT CAME OUT OF NOWHERE. Paste into a running game (tools/net/live.mjs: curl localhost:PORT/host --data-binary @tools/probes/arrivals.js).
   For SECS seconds, whatever begins to be drawn while the place it stands in was in the picture already and no house was before it:
   sort, how many, how tall it was when it came (points of the screen), how far off. Kinds that end at a distance of their own
   (userData.drawDist and its like) are listed by CBZ.endOf in the second list: how tall one is where it ends. */
const SECS = window.__arrSecs || 24, H = window.innerHeight, C = CBZ.camera, T = THREE, W = (n) => new Promise((r) => setTimeout(r, n));
const fr = new T.Frustum(), pm = new T.Matrix4(), sp = new T.Sphere(), v = new T.Vector3(), last = new Map(), out = new Map(), balls = new WeakMap(); let turn = 0;
const pts = (size, d) => size * H / (2 * Math.tan(C.fov * Math.PI / 360)) / Math.max(1, d);
const hid = (x, y, z, r) => !!(CBZ.isSphereOccluded && CBZ.isSphereOccluded(x, y, z, Math.min(r, 6)));
function ball(o) {
  let b = balls.get(o); if (b && b.g === o.geometry && b.n === (o.count | 0)) return b;
  const g = o.geometry; if (!g || !g.attributes.position) return null; if (!g.boundingSphere) { if (!g.attributes.position.array) return null; g.computeBoundingSphere(); } if (!g.boundingBox && g.attributes.position.array) g.computeBoundingBox();
  const s = g.boundingSphere; if (!s || !(s.radius > 0)) return null; const q = g.boundingBox ? g.boundingBox.getSize(v).toArray().sort((a, c) => c - a) : [s.radius, s.radius];
  return balls.set(o, b = { g, n: o.count | 0, x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius, size: q[1] }), b;
}
const label = (o) => { let s = o.name || "", p = o.parent, n = 0; while (p && n < 5 && s.length < 40) { if (p.name) { s = p.name + ">" + s; n++; } p = p.parent; } return (s || o.type + ":" + (o.material && o.material.name || "")).replace(/[0-9a-f]{6,}|[\d.-]+/g, "*").slice(-64); };
function came(kind, size, d, o) { const h = pts(size, d); if (h < 1) return; const e = out.get(kind) || { n: 0, h: 0, at: 0, near: 1e9 }; e.n++; if (h > e.h) { e.h = h; e.at = d; } if (d < e.near) e.near = d; out.set(kind, e); }
function look(count) {
  turn++; C.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse)); const e = C.position;
  const one = (key, on, x, y, z, r, size, kind) => { sp.center.set(x, y, z); sp.radius = r * 0.5; const seen = fr.intersectsSphere(sp) && !hid(x, y, z, r), was = last.get(key); if (on && count && seen && (was ? !was.on && was.seen && was.t === turn - 1 : false)) came(kind(), size, Math.hypot(x - e.x, y - e.y, z - e.z)); if (was) { was.on = on; was.seen = seen; was.t = turn; } else last.set(key, { on, seen, t: turn, x, y, z }); };
  for (const [list, kind, size] of [[CBZ.cityPeds, "PERSON", 1.75], [CBZ.cityCars, "CAR", 1.5], [CBZ.cityCops, "PERSON cop", 1.75], [CBZ.cityWildlife, "ANIMAL", 1]]) for (const p of list || []) if (p && p.group && p.pos && !p.dead) one(p, p.group.visible !== false && !!p.group.parent, p.pos.x, (p.pos.y || 0) + 1, p.pos.z, 1.2, size, () => kind + (p._street ? " street" : p._mob ? " mob" : ""));
  const st = [[CBZ.scene, true]];
  while (st.length) {
    const [o, up] = st.pop(), on = up && o.visible !== false; if (o.userData && (o.userData._pedOwned || o.userData.carOwned) || o === (CBZ.playerChar && CBZ.playerChar.group)) continue;
    if (o.isMesh && o.geometry && !(o.userData && o.userData.dynamic && o.isInstancedMesh)) {
      const b = ball(o); if (b && !o.isInstancedMesh && b.r < 300) { const m = o.matrixWorld.elements, x = m[0] * b.x + m[4] * b.y + m[8] * b.z + m[12], y = m[1] * b.x + m[5] * b.y + m[9] * b.z + m[13], z = m[2] * b.x + m[6] * b.y + m[10] * b.z + m[14], E = CBZ.endOf ? CBZ.endOf(o) : 0; one(o, on && (o.layers.mask & C.layers.mask) !== 0 && !(E > 0 && Math.hypot(x - e.x, y - e.y, z - e.z) - b.r > E), x, y, z, b.r, b.size, () => label(o)); }
    }
    for (const c of o.children) if (on || last.size < 60000) st.push([c, on]);
  }
}
look(false); const t0 = performance.now(); let n = 0; while (performance.now() - t0 < SECS * 1000) { await W(300); look(true); n++; }
return { looks: n, came: [...out].sort((a, b) => b[1].h * Math.sqrt(b[1].n) - a[1].h * Math.sqrt(a[1].n)).slice(0, 60).map(([k, q]) => `${q.h.toFixed(1)} pt at ${q.at.toFixed(0)} m (nearest ${q.near.toFixed(0)}) x${q.n}  ${k}`) };
