/* tools/tunnel-page.js — THE WAY OUT BEHIND THE CUPBOARD, in the real page (city/prestunnel.js).
   Evaluated in the page with --origin president, one scene a call, window.__wo = the scene; every call steps the sim
   itself and gives numbers back. It is noon, so that the dark down there is the tunnel's own.
     cupboard  the cupboard, shut, in the room it stands in
     open      open: the ladder behind it
     dark      down the ladder, eight metres in, no light
     torch     the same with his light on; `ms` is the page's own frame time in there
     with      twenty metres on: who came along, behind him
     behind    (a fresh page) the coup is in the house, they have found the cupboard and come after him with lamps
     lockup    out at the other end, the lens outside: the lock-up, the car, he
     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --origin president --file tools/tunnel-page.js --var __wo
       --scenes cupboard,open,dark,torch,with,lockup --params device=phone      (and --scenes behind on its own)  */
(async () => {
  const C = window.CBZ, P = C.player, scene = window.__wo || "cupboard", DT = 1 / 20, T0 = performance.now(), W = C.presTunnel, T = W && W._T, out = { scene, NOT_REACHED: null }, K = window.__woK || (window.__woK = { said: [] });
  if (!K.hook) { K.hook = true; if (C.speech && C.speech.phone) { const f = C.speech.phone; C.speech.phone = function (l) { K.said.push(l); return f.apply(this, arguments); }; } }
  const wall = () => (performance.now() - T0) / 1000, step = async (n) => { for (let i = 0; i < n && wall() < 17; i++) { C.stepSim(DT); if (i % 30 === 29) await new Promise((r) => setTimeout(r, 0)); } }, until = async (s, ok) => { for (let i = 0; i < s / DT && wall() < 17; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const lens = async (x, y, z, lx, ly, lz) => { const c = C.cineCam; if (!c || (C.cineBusy && C.cineBusy())) return; Object.assign(c, { active: true, rigid: null, snap: true, x, y, z, lx, ly, lz }); await step(1); }, free = () => { if (C.cineCam && C.cineCam.active && !(C.cineBusy && C.cineBusy())) C.cineCam.active = false; }; free(); if (C.setFPS) C.setFPS(false);
  const face = (q, back) => { const a = Math.atan2(q.ux, q.uz) + (back ? Math.PI : 0); C.cam.yaw = a + Math.PI; C.cam.pitch = 0.1; if (C.playerChar) C.playerChar.group.rotation.y = a; };
  const walk = async (a, b) => { for (let s = a; s <= b && wall() < 15; s += 0.16) { const q = W._at(s); P.pos.x = q.x; P.pos.z = q.z; face(q); await step(1); } }, heal = () => { P.hp = Math.max(P.hp || 0, 200); P.dead = false; };
  const front = async () => { await until(14, () => W.spot()); const q = W.spot(); if (!q) throw new Error("no wall for the cupboard in any of the rooms"); P.pos.set(q.front.x, q.y + 0.05, q.front.z); await until(3, () => T.cup); if (!T.cup) throw new Error("no cupboard"); return q; }, down = async () => { if (W.inside()) return; await front(); W.open(); await step(16); if (!W.down()) throw new Error("he does not get down: " + JSON.stringify(W.state())); if (!(await until(3, () => W.inside()))) throw new Error("the ladder has no end"); await step(4); };
  try {
    if (!W) throw new Error("no presTunnel in this page"); if (scene === "cupboard" || scene === "behind") { C.cityHour(12); await step(10); }
    if (scene === "cupboard" || scene === "open") {
      const q = await front(); P.pos.set(q.front.x + q.nx * 0.5 + q.nz * 0.9, q.y + 0.05, q.front.z + q.nz * 0.5 - q.nx * 0.9); if (scene === "open") W.open(); await step(24);
      const r = C.presidentInteriorRooms().find((k) => k.key === q.room), dx = r.x - q.x, dz = r.z - q.z, l = Math.hypot(dx, dz) || 1, k = Math.min(3.6, l); P.pos.set(q.x + q.nx * 1.1 - q.nz * 1.1 * Math.sign(q.nx * dz - q.nz * dx || 1), q.y + 0.05, q.z + q.nz * 1.1 + q.nx * 1.1 * Math.sign(q.nx * dz - q.nz * dx || 1)); await step(2); await lens(q.x + dx / l * k, q.y + 1.65, q.z + dz / l * k, q.x, q.y + 1.05, q.z); out.moment = true;
    } else if (scene === "dark" || scene === "torch") {
      await down(); C.playerFlashlight.set(false); await walk(0.3, 8); C.playerFlashlight.set(scene === "torch"); face(W._at(8)); await step(20); face(W._at(8)); await step(1); out.light = [C.playerFlashlight.owned(), C.playerFlashlight.kind(), C.playerFlashlight.on()]; out.moment = W.inside();
      if (scene === "torch") { const ms = []; let last = performance.now(); await new Promise((done) => { const f = () => { const n = performance.now(); ms.push(n - last); last = n; if (ms.length > 130 || wall() > 17) done(); else requestAnimationFrame(f); }; requestAnimationFrame(f); }); const a = ms.slice(10).sort((x, y) => x - y); if (a.length) out.ms = { p50: +a[a.length >> 1].toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1) }; const I = C.renderer && C.renderer.info; if (I) out.draws = I.render.calls; }
    } else if (scene === "with") {
      await down(); C.playerFlashlight.set(true); await walk(W._sOf(P.pos), 22); await step(40); face(W._at(22), true); await step(1); out.with = T.with.map((w) => [w.p.name, w.p.job, +Math.hypot(w.p.pos.x - P.pos.x, w.p.pos.z - P.pos.z).toFixed(1), +w.p.pos.y.toFixed(2)]); out.moment = out.with.some((w) => w[3] > 80);
    } else if (scene === "behind") {
      const JN = C.presJunta, M = C.milModels; if (M && M.load && !M.has("truck")) { try { await Promise.race([M.load(["truck"]), new Promise((r) => setTimeout(r, 6000))]); } catch (e) {} }
      await front(); if (!JN.start({ general: { name: "General Mensah" }, done() {} })) throw new Error("the coup does not come"); const H = C.presStorm._H; if (!(await until(80, () => { heal(); return H.inT; }))) throw new Error("no door gave");
      await down(); T.foundAt = T.t; C.playerFlashlight.set(false); await walk(0.3, 34); P.pos.x += 0; if (!(await until(40, () => { heal(); return T.after.some((a) => a.down && a.s > 12); }))) out.NOT_REACHED = "nobody comes after him"; face(W._at(34), true); await step(2); out.after = W.state().after; out.moment = !out.NOT_REACHED;
    } else if (scene === "lockup") {
      await down(); const L = T.tun.len; await walk(L - 4, L - 0.2); if (!W.up("lockup")) throw new Error("he does not get up"); await until(3, () => W.out() && !T.busy); await step(30); const h = T.hut, s = Math.sin(h.yaw), c = Math.cos(h.yaw); await lens(h.x + s * 11 + c * 4.5, h.y + 2.2, h.z + c * 11 - s * 4.5, h.x, h.y + 1.2, h.z);
      const car = h.car; out.car = car ? [!!car.group.parent, car.model && (car.model.name || car.name), +car.pos.y.toFixed(2)] : null; const R = C.presidency.site().rect; out.dead = (C.cityPeds || []).filter((p) => p && p.dead && p.pos && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) < 18).map((p) => [p.name, p.job || p.kind, p._deathCause || p.deathCause || p._cause || null, p._vt && p._vt.by && (p._vt.by.name || p._vt.by.job || (p._vt.by.isPlayer ? "you" : "?")), Math.round(Math.hypot(p.pos.x - h.x, p.pos.z - h.z)), p.deadT == null ? null : Math.round(p.deadT)]); out.outside = Math.round(Math.max(R.minX - h.x, h.x - R.maxX, R.minZ - h.z, h.z - R.maxZ)); out.moment = W.out();
    } else throw new Error("no such scene");
  } catch (e) { out.NOT_REACHED = String(e && e.message || e); out.stack = String(e && e.stack || "").split("\n").slice(0, 4); }
  Object.assign(out, { state: W && W.state(), spot: W && T.spot && { room: T.spot.room, x: +T.spot.x.toFixed(1), z: +T.spot.z.toFixed(1), n: [T.spot.nx, T.spot.nz] }, y: +P.pos.y.toFixed(2), hp: Math.round(P.hp), alive: !P.dead, said: K.said.slice(-4), sun: C.sun && +C.sun.intensity.toFixed(3), night: C.nightAmount, wall: +wall().toFixed(1) }); return JSON.stringify(out);
})()
