/* tools/street-page.js — MOMENTS IN THE STREET, for the coordinator's one page run.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --params "" --file tools/street-page.js --var __cs --scenes post,postlies,wedge,petrol

   Each starts in the moment and steps the sim to the picture (CBZ.stepSim); nothing waits on the clock.
     post       a saloon at 35 mph has just met a lamp post: it is coming down, dark
     postlies   three seconds later: it lies along the road, the car has gone on
     wedge      a pickup with the ram wedge at 34 mph under the side of a saloon, half over
     petrol     a petrol fire on the road and somebody running out of it
   Returns JSON: what the numbers say. */
(async () => {
  const C = window.CBZ, P = C.player, scene = String(window.__cs || "post"), out = { scene }, end = (o) => JSON.stringify(Object.assign(out, o || {}));
  const step = (s) => { for (let i = 0; i < Math.max(1, Math.round(s * 60)); i++) { if (window.__speed && __speed.step) __speed.step(1); else C.stepSim(1 / 60); } };
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await new Promise((r) => setTimeout(r, 200));
  if (!C.cityAddParkedCar || !C.cityEcon) return end({ err: "no cars in this world" });
  if (!window.__stcam) { window.__stcam = { on: null }; for (const at of [96.1, 9999]) C.onAlways(at, () => { const q = window.__stcam.on; if (q && C.camera) { C.camera.position.set(...q.eye); C.camera.lookAt(...q.at); C.camera.updateMatrixWorld(true); if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false; } }); step(2); }
  window.__stcam.on = null; for (const c of window.__stcars || []) try { C.cityScrapCar(c); } catch (e) {} window.__stcars = [];
  const near = [], free = (x, z, r, but) => { C.queryCollidersNear(x, z, r, near); return !near.some((c) => c !== but && c.minX < x + r && c.maxX > x - r && c.minZ < z + r && c.maxZ > z - r && !(c.y1 != null && c.y1 < 0.3)); }, Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0);
  // a lamp post with a clear run up to it along one axis and room for the eye across from it
  const D = [[0, 1], [0, -1], [1, 0], [-1, 0]]; let pick = null; const posts = (C.colliders || []).filter((c) => c.post && c.post.type === "lamp").map((c) => ({ c, x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2 })).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z));
  out.posts = posts.length; for (const q of posts.slice(0, 60)) { for (const [dx, dz] of D) { let ok = true; for (let k = -9; k <= 14 && ok; k += 2.2) ok = free(q.x + dx * k, q.z + dz * k, 1.3, q.c); if (!ok) continue; for (const s of [1, -1]) if (!pick && [3, 5, 7, 9].every((k) => free(q.x + dz * s * k + dx, q.z - dx * s * k + dz, 0.8, q.c))) pick = { q, dx, dz, s }; } if (pick) break; }
  if (!pick) return end({ err: "no lamp post with a clear run" });
  const { q, dx, dz, s } = pick, put = (name, a, b, h) => { const x = q.x + dx * a + dz * b, z = q.z + dz * a - dx * b, c = C.cityAddParkedCar(x, z, h, { model: C.cityEcon.CARS.find((m) => m.name === name) }); if (!c) return null; (out.cars || (out.cars = [])).push(c.model && c.model.name); if (C.cityWakeCar) C.cityWakeCar(c); window.__stcars.push(c); return c; }, H = Math.atan2(dx, dz);
  const eye = (a, b, y, ta, tb, ty) => { const g = Y(q.x, q.z), w = (u, v) => [q.x + dx * u + dz * v, q.z + dz * u - dx * v], e = w(a, b), t = w(ta, tb); window.__stcam.on = { eye: [e[0], g + y, e[1]], at: [t[0], g + ty, t[1]] }; };
  const throwIt = (c, v) => { c.vx = dx * v; c.vz = dz * v; c.v = v; c._propParked = false; c._runaway = true; c.wreckT = 9; }; { const w = [q.x - dx * 4 + dz * s * 11, q.z - dz * 4 - dx * s * 11]; P.pos.set(w[0], Y(w[0], w[1]), w[1]); }
  if (scene === "post" || scene === "postlies") { const c = put("Bison Vista", -4.2, 0, H); if (!c) return end({ err: "no car" }); c.owned = true; throwIt(c, 15.6); let v1 = null; for (let i = 0; i < 40 && v1 == null; i++) { step(1 / 60); if (!q.c.post || !C.colliders.includes(q.c)) v1 = 1; } out.down = v1 != null; step(0.28); out.mph = +(Math.hypot(c.vx || 0, c.vz || 0) * 2.237).toFixed(0); step(scene === "post" ? 0.45 : 2.8); out.falling = (C.cityPostsFalling || []).length; eye(-1.5, s * 10, 2.4, 1.5, 0, 2.2); step(1 / 60); }
  else if (scene === "wedge") { const a = put("Bison Rampart", -5.2, s * 3.2, H), b = put("Bison Vista", 0, s * 3.2 + 0.25, H + Math.PI / 2); if (!a || !b) return end({ err: "no car" }); C.cityApplyCarMod(a, "wedge"); b._propParked = false; b.abandoned = true; throwIt(a, 15.2); step(0.95); out.over = b._crash ? Math.round(Math.abs(b._crash.a) * 57.3) : 0; eye(3, s * 11.5, 2.2, 4, s * 3.2, 0.8); step(1 / 60); }
  else if (scene === "petrol") { const F = C.fuelHazards, w = [q.x + dz * s * 3.4, q.z - dx * s * 3.4]; if (!F) return end({ err: "no fuel_hazards" }); F.spawnOilPuddle(w[0], w[1], { radius: 1.9, startR: 1.7 }); for (let k = 1; k < 6; k++) F.spawnOilPuddle(w[0] + dx * (1.6 + k * 1.5), w[1] + dz * (1.6 + k * 1.5), { radius: 0.55, startR: 0.5 }); const p = (C.cityPeds || []).find((k) => k && !k.dead && !k.inCar && !k.vendor && !k.child && k.pos && k.kind === "civilian"); if (p) p.pos.set(w[0], Y(w[0], w[1]), w[1]); const h0 = p && p.hp; F.igniteAt(w[0], w[1], 0.6, {}); step(1.1); out.health = p ? [h0, Math.round(p.hp)] : null; out.ran = p ? +Math.hypot(p.pos.x - w[0], p.pos.z - w[1]).toFixed(1) : null; out.lit = F.puddles.filter((k) => k.lit).length; eye(1.5, s * 11, 2.0, 2.2, s * 3.4, 0.7); step(1 / 60); }
  else return end({ err: "no such scene" });
  return end();
})()
