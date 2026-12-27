/* WHAT CAME OUT OF NOWHERE. Paste into a running game (tools/net/live.mjs: curl localhost:PORT/host --data-binary @tools/probes/arrivals.js).
   For SECS seconds, whatever begins to be drawn while the place it stands in was in the picture already and no house was before it:
   sort, how many, how tall it was when it came (points of the screen), how far off. Kinds that end at a distance of their own
   (userData.drawDist and its like) are listed by CBZ.endOf in the second list: how tall one is where it ends. */
const SECS = window.__arrSecs || 22, H = window.innerHeight, C = CBZ.camera, T = THREE, W = (n) => new Promise((r) => setTimeout(r, n));
const fr = new T.Frustum(), pm = new T.Matrix4(), sp = new T.Sphere(), v = new T.Vector3(), last = new Map(), out = new Map(), balls = new WeakMap(); let turn = 0;
const pts = (size, d) => size * H / (2 * Math.tan(C.fov * Math.PI / 360)) / Math.max(1, d);
const hid = (x, y, z, r) => !!(CBZ.isSphereOccluded && CBZ.isSphereOccluded(x, y, z, Math.min(r, 6)));
function ball(o) {
  let b = balls.get(o); if (b && b.g === o.geometry && b.n === (o.count | 0)) return b;
  const g = o.geometry; if (!g || !g.attributes.position) return null; if (!g.boundingSphere) { if (!g.attributes.position.array) return null; g.computeBoundingSphere(); } if (!g.boundingBox && g.attributes.position.array) g.computeBoundingBox();
  const s = g.boundingSphere; if (!s || !(s.radius > 0)) return null; const q = g.boundingBox ? g.boundingBox.getSize(v).toArray().sort((a, c) => c - a) : [s.radius, s.radius];
  return balls.set(o, b = { g, n: o.count | 0, x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius, size: q[1] }), b;
}
const tag = (o) => o.name || Object.keys(o.userData || {}).slice(0, 3).join(",");
const label = (o) => { let s = tag(o) || o.type + ":" + (o.material && (o.material.name || o.material.type) || "") + "{" + Object.keys(o).filter((k) => k[0] === "_").slice(0, 6).join(",") + "}", p = o.parent, n = 0; while (p && p !== CBZ.scene && n < 4 && s.length < 60) { const q = tag(p); if (q) { s = q + ">" + s; n++; } p = p.parent; } return s.replace(/[0-9a-f]{6,}|[\d.-]+/g, "*").replace(/^shells[^>]*>/, "").slice(0, 110); };
const flags = (p) => Object.keys(p).filter((k) => p[k] === true && /^_|kind|vendor|clerk/.test(k)).slice(0, 5).join(",");
function came(kind, size, d, o) { const h = pts(size, d); if (h < 1) return; const e = out.get(kind) || { n: 0, h: 0, at: 0, near: 1e9 }; e.n++; if (h > e.h) { e.h = h; e.at = d; } if (d < e.near) e.near = d; out.set(kind, e); }
/* one ray from the eye to it: does anything solid that is drawn stand before it (glass does not) */
const ray = new T.Raycaster(), dir = new T.Vector3(), up = (o) => { for (; o; o = o.parent) if (o.visible === false) return false; return true; };
function open(o, x, y, z) {
  const e = C.position, d = Math.hypot(x - e.x, y - e.y, z - e.z); dir.set(x - e.x, y - e.y, z - e.z).normalize(); ray.set(e, dir); ray.near = 1.2; ray.far = Math.max(1.3, d - 1.5); ray.camera = C; const L = [];
  CBZ.scene.traverse((m) => { if (!m.isMesh || m === o || !m.geometry || !m.material || !m.geometry.attributes.position || !m.geometry.attributes.position.array || L.length) return; const q = Array.isArray(m.material) ? m.material[0] : m.material; if (q.transparent || q.visible === false || q.side === T.BackSide || !up(m)) return; for (let p = m; p; p = p.parent) if (p === o) return; try { const h = []; m.raycast(ray, h); for (const k of h) if (k.distance > ray.near && k.distance < ray.far) { L.push(k); break; } } catch (_) {} });
  return !L.length;
}
const asked = new Map();
function look(count) {
  turn++; C.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse)); const e = C.position;
  const one = (key, on, x, y, z, r, size, kind) => { sp.center.set(x, y, z); sp.radius = r * 0.5; const seen = fr.intersectsSphere(sp) && !hid(x, y, z, r), was = last.get(key); if (on && count && seen && (was ? !was.on && was.seen && was.t === turn - 1 : false)) { const k = kind(), d = Math.hypot(x - e.x, y - e.y, z - e.z), n = asked.get(k) | 0; if (pts(size, d) >= 1) { asked.set(k, n + 1); came((n < 4 ? open(key.group || key, x, y, z) ? "" : "(behind something) " : "(not asked) ") + k, size, d); } } if (was) { was.on = on; was.seen = seen; was.t = turn; } else last.set(key, { on, seen, t: turn, x, y, z }); };
  for (const [list, kind, size] of [[CBZ.cityPeds, "PERSON", 1.75], [CBZ.cityCars, "CAR", 1.5], [CBZ.cityCops, "PERSON cop", 1.75], [CBZ.cityWildlife, "ANIMAL", 1]]) for (const p of list || []) if (p && p.group && p.pos && !p.dead) one(p, kind === "CAR" ? !!((p.group.visible && p.group.parent) || p._proxy || (CBZ.farForms && CBZ.farForms.has(p))) : p.group.visible !== false && !!p.group.parent, p.pos.x, (p.pos.y || 0) + 1, p.pos.z, 1.2, size, () => kind + (p._street ? " street" : p._mob ? " mob" : "") + " " + (p.job || p.kind || "") + " " + flags(p));
  const own = new Set(); for (const L of [CBZ.cityPeds, CBZ.cityCars, CBZ.cityCops, CBZ.cityWildlife]) for (const p of L || []) if (p && p.group) own.add(p.group);
  const st = [[CBZ.scene, true]];
  while (st.length) {
    const [o, up] = st.pop(), on = up && o.visible !== false; if (own.has(o) || o._cbzRoom || o.name === "batch-interiors" || o === (CBZ.playerChar && CBZ.playerChar.group)) continue;
    if (o.isMesh && o.geometry && !(o.userData && o.userData.dynamic && o.isInstancedMesh)) {
      const b = ball(o); if (b && !o.isInstancedMesh && b.r < 300) { const m = o.matrixWorld.elements, x = m[0] * b.x + m[4] * b.y + m[8] * b.z + m[12], y = m[1] * b.x + m[5] * b.y + m[9] * b.z + m[13], z = m[2] * b.x + m[6] * b.y + m[10] * b.z + m[14], E = CBZ.endOf ? CBZ.endOf(o) : 0; one(o, on && (o.layers.mask & C.layers.mask) !== 0 && !(E > 0 && Math.hypot(x - e.x, y - e.y, z - e.z) - b.r > E), x, y, z, b.r, b.size, () => label(o)); }
    }
    for (const c of o.children) if (on || last.size < 60000) st.push([c, on]);
  }
}
look(false); const t0 = performance.now(); let n = 0; while (performance.now() - t0 < SECS * 1000) { await W(300); look(true); n++; }
return { looks: n, came: [...out].sort((a, b) => b[1].h * Math.sqrt(b[1].n) - a[1].h * Math.sqrt(a[1].n)).slice(0, 60).map(([k, q]) => `${q.h.toFixed(1)} pt at ${q.at.toFixed(0)} m (nearest ${q.near.toFixed(0)}) x${q.n}  ${k}`) };
