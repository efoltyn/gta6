/* WHO IS SWITCHED ON BEFORE YOUR EYES. For SECS seconds, in the very picture a person begins to be drawn: rays from the eye to his head,
   his chest and his knees; he counts when one of them is free. (curl localhost:PORT/host --data-binary @tools/probes/people_on.js, core/rig: tools/net/live.mjs) */
const SECS = window.__arrSecs || 28, T = THREE, C = CBZ.camera, was = new Map(), out = [], cnt = { on: 0, offPicture: 0, behind: 0, open: 0, fading: 0 };
const ray = new T.Raycaster(), dir = new T.Vector3(), fr = new T.Frustum(), pm = new T.Matrix4(), pt = new T.Vector3(), up = (o) => { for (; o; o = o.parent) if (o.visible === false) return false; return true; };
// (in a house: behind its painted window, which the ray takes for glass)
const inside = (p) => (CBZ.city && CBZ.city.arena && CBZ.city.arena.lots || []).some((l) => l.building && !l.demolished && Math.abs(p.pos.x - l.cx) < (l.building.w || 0) / 2 && Math.abs(p.pos.z - l.cz) < (l.building.d || 0) / 2);
const free = (p, x, y, z) => {
  const e = C.position, d = Math.hypot(x - e.x, y - e.y, z - e.z); dir.set(x - e.x, y - e.y, z - e.z).normalize(); ray.set(e, dir); ray.near = 1.2; ray.far = Math.max(1.3, d - 0.7); ray.camera = C; let hit = null;
  CBZ.scene.traverse((m) => { if (hit || !m.isMesh || !m.geometry || !m.material || !m.geometry.attributes.position || !m.geometry.attributes.position.array) return; const q = Array.isArray(m.material) ? m.material[0] : m.material; if (q.transparent || q.visible === false || q.side === T.BackSide || !up(m)) return; for (let o = m; o; o = o.parent) if (o === p.group) return; try { const h = []; m.raycast(ray, h); for (const k of h) if (k.distance > ray.near && k.distance < ray.far) { hit = m; break; } } catch (_) {} });
  return !hit;
};
return await new Promise((done) => {
  const t0 = performance.now(); let first = true, stop = false;
  const q = { order: 96.5, fn() {
    if (stop) return; C.updateMatrixWorld(); fr.setFromProjectionMatrix(pm.multiplyMatrices(C.projectionMatrix, C.matrixWorldInverse)); const H = window.innerHeight / (2 * Math.tan(C.fov * Math.PI / 360));
    for (const p of CBZ.cityPeds) {
      if (!p || !p.group || !p.pos) continue; const on = p.group.visible !== false && !!p.group.parent, w = was.get(p); was.set(p, on); if (first || !on || w || p.inCar) continue; if (w === undefined && !on) continue; cnt.on++;
      const y = p.pos.y || 0, d = Math.hypot(p.pos.x - C.position.x, y + 1 - C.position.y, p.pos.z - C.position.z); if (!fr.containsPoint(pt.set(p.pos.x, y + 1, p.pos.z))) { cnt.offPicture++; continue; }
      if (H * 1.75 / d < 1) continue; const L = [1.62, 1.1, 0.5].map((h) => free(p, p.pos.x, y + h, p.pos.z)); if (!L.some(Boolean)) { cnt.behind++; continue; } cnt.open++; if (p._fadeIn || p._rigFade) cnt.fading++;
      out.push((H * 1.75 / d).toFixed(1) + " pt at " + d.toFixed(0) + " m  " + (p._street ? "street " : "") + (p.job || p.kind) + " " + (w === undefined ? "new " : "") + JSON.stringify({ indoors: inside(p), L: L.map(Number).join("") }) + " " + Object.keys(p).filter((k) => p[k] === true && k[0] === "_").slice(0, 6).join(","));
    }
    first = false; if (performance.now() - t0 > SECS * 1000) { stop = true; done({ cnt, out: out.sort((a, b) => parseFloat(b) - parseFloat(a)).slice(0, 40) }); }
  } };
  CBZ.onAlways(q.order, q.fn);
});
