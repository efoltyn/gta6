/* tools/towns-page.js: A TOWN AS ONE SEES IT ON FOOT. One expression, returns
   JSON; the world is stepped, not waited for (a town stands in seconds). The
   camera stays where the scene put it, so the picture after it is the scene.

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --file tools/towns-page.js --var __town \
          --scenes lowport_street,lowport_green,lowport_church,lowport_out,lowport_quay

     <town>_street   the middle of Main Street, looking along it to where it leaves town
     <town>_back     the same, looking the other way
     <town>_green    the green and what stands on it
     <town>_church   the church
     <town>_out      the end of Main Street, looking on down the road
     <town>_quay     ten metres short of where that road ends
     <town>_at_X_Y_Z_AX_AY_AZ   an eye and what it looks at, for anything else
   What comes back: the shops of the town by name and trade, its homes, and what the console was told. */
(async () => {
  const C = window.CBZ, T = window.THREE, P = C.player, [id, view, ...at] = String(window.__town || "lowport_street").split("_"), out = { town: id, view }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!window.__townE) { const E = (window.__townE = []); const err = console.error; console.error = function () { E.push([].slice.call(arguments).map((x) => String((x && x.stack) || x)).join(" ").replace(/\?v=[^:)\s]*|https?:\/\/[^/]*\//g, "").slice(0, 400)); return err.apply(console, arguments); };
    window.__townCam = null; C.onAlways(9999, () => { P.hp = P.maxHp || 100; if (C.game) C.game.wanted = 0; const q = window.__townCam; if (q) { C.camera.position.set(q[0], q[1], q[2]); C.camera.lookAt(q[3], q[4], q[5]); C.camera.updateMatrixWorld(true); } }); }
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await sleep(200);
  const A = C.city.arena, plan = C.worldPlan && C.worldPlan.places && C.worldPlan.places[id]; let c = null;
  for (const n of C.COUNTRIES || []) for (const s of n.settlements) if (s.id === id) c = [s.cx, s.cz];
  if (!c && plan && plan.at) c = plan.at;
  if (!c) return JSON.stringify(Object.assign(out, { error: "no such town" }));
  if (C.dayPhase) C.dayPhase(0.22);
  const raf = window.requestAnimationFrame; let cb = null; window.requestAnimationFrame = (f) => { cb = f; return 0; };
  const stand = (x, z) => { P._aircraft = null; P.driving = false; P.pos.x = x; P.pos.z = z; P.pos.y = (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0) + 0.02; P.vy = 0; }, step = async (n) => { for (let i = 0; i < n; i++) { C.hitstop = C.slowmo = 0; C.stepSim(1 / 30); if (i % 10 === 9) { C.renderer.render(C.scene, C.camera); await sleep(0); } } };
  const lots = () => (A.lots || []).filter((l) => l && l.building && Math.hypot(l.cx - c[0], l.cz - c[1]) < 260), look = (...q) => { window.__townCam = q; };
  try {
    let n = -1, same = 0; for (let i = 0; i < 60 && (same < 4 || !n); i++) { stand(c[0], c[1]); await step(10); const m = lots().length; same = m === n ? same + 1 : 0; n = m; }
    const roads = (C.city.roads || A.roads || []).filter((r) => r && !r.owner && isFinite(r.x) && Math.hypot(r.x - c[0], r.z - c[1]) < 160), main = roads.find((r) => r.main) || roads.sort((p, q) => q.len - p.len)[0] || { x: c[0], z: c[1], len: 120, vertical: false }, d = main.vertical ? [0, 1] : [1, 0], M = [main.x, main.z];
    // out of town is the way the main street's road goes on: another road's end lies on that end of it
    const end = (s) => [M[0] + d[0] * s * main.len / 2, M[1] + d[1] * s * main.len / 2], on = (s) => { const e = end(s); let b = null; for (const r of C.city.roads || []) { if (!r || r === main || !isFinite(r.x) || !!r.vertical !== !!main.vertical || Math.abs(main.vertical ? r.x - e[0] : r.z - e[1]) > 6) continue; const lo = (main.vertical ? r.z : r.x) - r.len / 2, hi = lo + r.len, v = main.vertical ? e[1] : e[0], far = s > 0 ? hi : lo; if (lo - 8 <= v && hi + 8 >= v && (far - v) * s > 20 && (!b || r.owner)) b = { r, far }; } return b; };
    const s = on(1) ? 1 : on(-1) ? -1 : 1, e = end(s), go = on(s), side = [-d[1] * 4.8, d[0] * 4.8], name = (o, re) => { let b = null, bd = 1e9; C.scene.traverse((m) => { if (!m.name || !re.test(m.name)) return; const q = new T.Box3().setFromObject(m); if (q.isEmpty()) return; const p = q.getCenter(new T.Vector3()), l = Math.hypot(p.x - c[0], p.z - c[1]); if (l < 320 && l < bd) { bd = l; b = { o: m, q, p }; } }); return b; };
    out.main = { at: M.map(Math.round), len: Math.round(main.len), vertical: !!main.vertical, leaves: e.map(Math.round), on: go && (go.r.name || go.r.owner || go.r.district || "a road") };
    if (view === "at") { const q = at.map(Number); stand(q[0], q[2]); look(...q); }
    else if (view === "back") { stand(M[0], M[1]); look(M[0] + side[0], 1.7, M[1] + side[1], M[0] - d[0] * s * 40, 2.6, M[1] - d[1] * s * 40); }
    else if (view === "out") { stand(e[0] - d[0] * s * 6, e[1] - d[1] * s * 6); look(e[0] - d[0] * s * 6, 1.8, e[1] - d[1] * s * 6, e[0] + d[0] * s * 60, 2.4, e[1] + d[1] * s * 60 + side[1] * 0.4); }
    else if (view === "quay") { const f = go ? go.far - 10 * s : 0, q = main.vertical ? [M[0], go ? f : e[1]] : [go ? f : e[0], M[1]]; stand(q[0], q[1]); look(q[0], 1.9, q[1], q[0] + d[0] * s * 40, 2.2, q[1] + d[1] * s * 40); }
    else if (view === "green" || view === "church") { let q = null;
      if (view === "church") { const h = name(null, /town-church/); if (h) { const z = h.q.max.y - h.q.min.y, fr = [Math.sign(c[0] - h.p.x) || 1, Math.sign(c[1] - h.p.z) || 1]; q = [h.p.x + fr[0] * 24, 3.2, h.p.z + fr[1] * 20, h.p.x, z * 0.36, h.p.z]; out.church = h.p.toArray().map(Math.round); } }
      else { const g = (A.lots || []).concat(C.city.squares || []).find((l) => l && (l.park || l.square) && Math.hypot((l.cx ?? l.x) - c[0], (l.cz ?? l.z) - c[1]) < 120), sign = name(null, /diegetic-sign$/); const p = g ? [g.cx ?? g.x, g.cz ?? g.z] : sign ? [sign.p.x, sign.p.z] : c; q = [p[0] + 9, 2.2, p[1] + 9, p[0], 1.6, p[1]]; out.green = p.map(Math.round); }
      if (q) { stand(q[0], q[2]); look(...q); } }
    else { stand(M[0], M[1]); look(M[0] + side[0], 1.7, M[1] + side[1], M[0] + d[0] * s * 40, 2.6, M[1] + d[1] * s * 40); }
    await step(60);
    const L = lots(), nm = (l) => (l.building.shop && l.building.shop.name) || l.building.name || l.name || "?"; out.shops = L.filter((l) => l.kind !== "home").map((l) => nm(l) + " (" + l.kind + ")"); out.homes = L.filter((l) => l.kind === "home").length; out.cam = window.__townCam && window.__townCam.map((v) => Math.round(v * 10) / 10);
  } finally { window.requestAnimationFrame = raf; if (cb) raf.call(window, cb); }
  out.errors = window.__townE.splice(0).slice(0, 6); return JSON.stringify(out);
})()
