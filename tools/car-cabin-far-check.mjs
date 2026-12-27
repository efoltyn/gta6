#!/usr/bin/env node
/* tools/car-cabin-far-check.mjs: NO CAR IS AN EMPTY SHELL, at any distance, on a desk or a phone. A few seconds, no browser.
   Walks up to one of every kind of car from 90 m to 1 m and away again, asking the renderer's own question
   (__cbzFar) of every cabin mesh: one cabin is drawn at each step, the light one or the whole one, never none and
   never both; the hand-over is as far out as CBZ.cabinFar says; and a phone lets the whole one go again. */
import { carWorld } from "./lib/car-node.mjs";
let bad = 0; const ok = (c, t) => { if (!c) { bad++; console.log("  FAIL " + t); } };
for (const phone of [false, true]) {
  const W = carWorld({ phone }), C = W.CBZ, T = W.THREE, far = W.ctx.__cbzFar, cam = C.camera = new T.PerspectiveCamera(60, 1.6, 0.1, 500), P = C.player || (C.player = {}), kinds = new Set(); P.pos = new T.Vector3(); cam.updateProjectionMatrix();
  let most = 0, least = 1e9, n = 0; C.cityCars.length = 0;
  for (const q of W.models) {
    if (kinds.has(q.style) || /motorcycle|boat|heli/.test(q.style)) continue; kinds.add(q.style); n++;
    const c = W.make(q), rooms = () => { const L = []; c.group.traverse((o) => { if (o.isMesh && o.geometry._cbzFar) L.push(o); }); return L; };
    const at = (d) => { cam.position.set(d * 0.6, 1.6, d * 0.8); P.pos.copy(cam.position); cam.updateMatrixWorld(true); W.update(42.5, 1); const S = rooms().filter((o) => !far(o, cam)).map((o) => o.name); return { light: S.includes("cabin_lite"), whole: S.includes("cabin_room"), n: S.length }; };
    let turn = null; const path = []; for (let d = 90; d >= 1; d--) path.push(d); for (let d = 2; d <= 90; d++) path.push(-d);
    for (const d of path) { const s = at(Math.abs(d)); ok(s.light !== s.whole, `${phone ? "phone" : "desk"} ${q.style} at ${d} m: ${s.light ? "both" : "empty"}`); if (d > 0 && s.whole && turn == null) turn = d; }
    ok(Math.abs(turn - C.cabinFar.in) < 2.5, `${phone ? "phone" : "desk"} ${q.style}: the whole cabin from ${turn} m, not ${C.cabinFar.in}`);
    if (phone) ok(!rooms().some((o) => o.name === "cabin_room"), `phone ${q.style}: still holds the whole cabin at 90 m`);
    const L = rooms().find((o) => o.name === "cabin_lite"), t = L ? (L.geometry.index ? L.geometry.index.count : L.geometry.attributes.position.count) / 3 : 0; ok(t > 300 && t < 2200, `${q.style}: a light cabin of ${t} triangles`); most = Math.max(most, t); least = Math.min(least, t);
    W.scrap(c);
  }
  console.log(`${phone ? "phone" : "desk "} ${n} kinds, light cabin ${least} to ${most} triangles, whole one inside ${C.cabinFar.in} m`);
}
console.log(bad ? bad + " FAILED" : "every car has a cabin at every distance"); process.exit(bad ? 1 : 0);
