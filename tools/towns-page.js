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
     <town>_quay     on the quay, where the town has one; else ten metres short of where that road ends
     <town>_works    what the town lives on, from where it is seen best: the ironworks (foundry), the border post (keshjunction), the stockyard (coylesiding), a quay, or what a village has (kesh_north the dye yard, kesh_east the well, mbeya_west the coffee, mbeya_south the dates, mbeya_east the bricks), or a market (cityborough)
     <town>_night    the same, at eleven at night
     <town>_shift    the same at two in the afternoon, twenty seconds after the hooter: `men` says who is about and where they go
     <town>_at_X_Y_Z_AX_AY_AZ   an eye and what it looks at, for anything else
   What comes back: the shops of the town by name and trade, its homes, and what the console was told. */
(async () => {
  const C = window.CBZ, T = window.THREE, P = C.player, [, id, view, rest] = /^(.+?)_(street|back|green|church|out|quay|works|night|shift|at)(?:_(.*))?$/.exec(String(window.__town || "lowport_street")) || [0, "lowport", "street"], at = rest ? rest.split("_") : [], out = { town: id, view }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  if (!window.__townE) { const E = (window.__townE = []); const err = console.error; console.error = function () { E.push([].slice.call(arguments).map((x) => String((x && x.stack) || x)).join(" ").replace(/\?v=[^:)\s]*|https?:\/\/[^/]*\//g, "").slice(0, 400)); return err.apply(console, arguments); };
    /* THE LENS IS SET BEFORE THE GAME CUTS FOR IT, not only before the draw: what stands behind what
     (core/viewscope.js, 94.6), who is in view (entities/pedinstance.js, 96) and which whole groups are
     (viewscope, 999.9) are asked of the camera as it is then. Set last of all, whatever the game's own
     camera had its back to was missing from the picture: a whole ironworks, and nothing wrong with it. */
    window.__townCam = null; for (const at of [94.5, 999.89]) C.onAlways(at, () => { P.hp = P.maxHp || 100; if (C.game) C.game.wanted = 0; const q = window.__townCam; if (q) { C.camera.position.set(q[0], q[1], q[2]); C.camera.lookAt(q[3], q[4], q[5]); C.camera.updateMatrixWorld(true); } }); }
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await sleep(200);
  const A = C.city.arena, plan = C.worldPlan && C.worldPlan.places && C.worldPlan.places[id]; let c = null;
  for (const n of C.COUNTRIES || []) for (const s of n.settlements) if (s.id === id) c = [s.cx, s.cz];
  if (!c && plan && plan.at) c = plan.at; if (!c) for (const t of (C.worldPlan && C.worldPlan.towns) || []) if (t.id === id) c = [t.cx, t.cz];
  if (view === "at" && at.length > 2) c = [+at[0], +at[2]];       // (an eye of one's own: anywhere, town or not)
  if (!c && id === "cityborough") c = [-449.5, -569.5];       // (Gang City West's market, by where it stands, built or not: x -500 to -399, z -599 to -540)
  if (!c) return JSON.stringify(Object.assign(out, { error: "no such town" }));
  if (C.dayPhase) C.dayPhase(0.22);
  const raf = window.requestAnimationFrame; let cb = null; window.requestAnimationFrame = (f) => { cb = f; return 0; };
  const stand = (x, z) => { P._aircraft = null; P.driving = false; P.pos.x = x; P.pos.z = z; P.pos.y = (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0) + 0.02; P.vy = 0; }, step = async (n) => { for (let i = 0; i < n; i++) { C.hitstop = C.slowmo = 0; C.stepSim(1 / 30); if (i % 10 === 9) { C.renderer.render(C.scene, C.camera); await sleep(0); } } };
  const lots = () => (A.lots || []).filter((l) => l && l.building && Math.hypot(l.cx - c[0], l.cz - c[1]) < 260), look = (...q) => { window.__townCam = q; };
  try {
    let n = -1, same = 0; for (let i = 0; i < (view === "at" ? 15 : 60) && (same < 4 || !n); i++) { stand(c[0], c[1]); await step(10); const m = lots().length; same = m === n ? same + 1 : 0; n = m; }
    const roads = (C.city.roads || A.roads || []).slice().filter((r) => r && !r.owner && isFinite(r.x) && Math.hypot(r.x - c[0], r.z - c[1]) < 160), main = roads.find((r) => r.main) || roads.sort((p, q) => q.len - p.len)[0] || { x: c[0], z: c[1], len: 120, vertical: false }, d = main.vertical ? [0, 1] : [1, 0], M = [main.x, main.z];
    // out of town is the way the main street's road goes on: another road's end lies on that end of it
    const end = (s) => [M[0] + d[0] * s * main.len / 2, M[1] + d[1] * s * main.len / 2], all = C.city.roads || A.roads || [], on = (s) => { const e = end(s); let b = null; for (const r of all) { if (!r || r === main || !isFinite(r.x) || !!r.vertical !== !!main.vertical || Math.abs(main.vertical ? r.x - e[0] : r.z - e[1]) > 6) continue; const lo = (main.vertical ? r.z : r.x) - r.len / 2, hi = lo + r.len, v = main.vertical ? e[1] : e[0], far = s > 0 ? hi : lo; if (lo - 8 <= v && hi + 8 >= v && (far - v) * s > 20 && (!b || r.owner)) b = { r, far }; } return b; };
    const s = on(1) ? 1 : on(-1) ? -1 : 1, e = end(s), go = on(s), side = [-d[1] * 4.8, d[0] * 4.8], name = (o, re) => { let b = null, bd = 1e9; C.scene.traverse((m) => { if (!m.name || !re.test(m.name)) return; const q = new T.Box3().setFromObject(m); if (q.isEmpty()) return; const p = q.getCenter(new T.Vector3()), l = Math.hypot(p.x - c[0], p.z - c[1]); if (l < 320 && l < bd) { bd = l; b = { o: m, q, p }; } }); return b; };
    /* AN EYE THAT SEES IT: from round about `t` (what to look at), at distance r, the first place
       that is inside nothing and has nothing between, nearest to where `w` asks from. */
    const eye = (t, r, y, w, skip) => { const L = (C.colliders || []).filter((q) => q && isFinite(q.minX) && Math.abs((q.minX + q.maxX) / 2 - t[0]) < r + 40 && Math.abs((q.minZ + q.maxZ) / 2 - t[2]) < r + 40 && !(q.y1 < y - 0.4) && !(q.y0 > y + 1) && !(skip && q.minX > skip.min.x - 1 && q.maxX < skip.max.x + 1 && q.minZ > skip.min.z - 1 && q.maxZ < skip.max.z + 1)), B = lots().map((l) => ({ minX: l.cx - (l.building.w || l.w || 8) / 2, maxX: l.cx + (l.building.w || l.w || 8) / 2, minZ: l.cz - (l.building.d || l.d || 8) / 2, maxZ: l.cz + (l.building.d || l.d || 8) / 2 })).concat(L), a0 = Math.atan2(w[1] - t[2], w[0] - t[0]);
      let best = null; for (const k of [1, 0.75, 1.25, 0.55]) { for (let i = 0; i < 48; i++) { const a = a0 + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 24, x = t[0] + Math.cos(a) * r * k, z = t[2] + Math.sin(a) * r * k; let hits = 0; for (let j = 0; j <= 30 && !(hits && best); j++) { const f = j / 34, px = x + (t[0] - x) * f, pz = z + (t[2] - z) * f, m = j ? 0.1 : 1.2; if (skip && px > skip.min.x && px < skip.max.x && pz > skip.min.z && pz < skip.max.z) break; for (const q of B) if (px > q.minX - m && px < q.maxX + m && pz > q.minZ - m && pz < q.maxZ + m) hits += j ? 1 : 100; } if (!hits) return [x, y, z]; if (!best || hits < best.h) best = { h: hits, p: [x, y, z] }; } } out.crowded = true; return best.p; };
    out.main = { at: M.map(Math.round), len: Math.round(main.len), vertical: !!main.vertical, leaves: e.map(Math.round), on: go && (go.r.name || go.r.owner || go.r.district || "a road") };
    if (view === "at") { const q = at.map(Number); stand(q[0], q[2]); look(...q); }
    else if (view === "back") { stand(M[0], M[1]); look(M[0] + side[0], 1.7, M[1] + side[1], M[0] - d[0] * s * 40, 2.6, M[1] - d[1] * s * 40); }
    else if (view === "out") { stand(e[0] - d[0] * s * 6, e[1] - d[1] * s * 6); look(e[0] - d[0] * s * 6, 1.8, e[1] - d[1] * s * 6, e[0] + d[0] * s * 60, 2.4, e[1] + d[1] * s * 60 + side[1] * 0.4); }
    else if (/works|night|shift/.test(view) && C.harbourViews && C.harbourViews[id]) { const q = C.harbourViews[id], to = async (h) => { for (let i = 0, p = C.dayPhase(); i < 400; i++) { const d = (h - C.citySunHour() + 24) % 24; if (d < 0.06) break; C.dayPhase((p += d > 2 ? 0.02 : d > 0.4 ? 0.004 : 0.0008) % 1); stand(q[0], q[2]); look(...q); C.stepSim(1 / 30); C.stepSim(1 / 30); C.stepSim(1 / 30); C.stepSim(1 / 30); if (i % 12 === 11) await sleep(0); } };
      const men = () => (C.cityPeds || []).filter((p) => p && p.pos && /foundry|border|rancher|docker|lorry|dyer|gardener|coffee|date picker|brickmaker/.test(p.job || "") && Math.hypot(p.pos.x - C.harbourViews[id][0], p.pos.z - C.harbourViews[id][2]) < 140).map((p) => [p.job, p.state, p._goalKind, Math.round(p.pos.x) + "," + Math.round(p.pos.z), "to", p.target && Math.round(p.target.x) + "," + Math.round(p.target.z), p.rage ? "ANGRY AT " + (p.rage === C.city.playerActor || p.rage === P ? "the player" : (p.rage.job || p.rage.kind || "a thing") + " " + (p.rage.name || "")) + ", told: " + (p._saidWhy || p.rageWhy || p._why || "-") : "", "aggr " + (p.aggr || 0).toFixed(2), "hp " + Math.round(p.hp == null ? -1 : p.hp), p.armed ? "armed " + p.weapon : "", p._sceneRole || p._scene ? "in a scene" : ""].filter(Boolean).join(" "));
      const first = (out.quarrels = []), watch = () => { for (const p of C.cityPeds || []) if (p && !p._watched && /foundry/.test(p.job || "")) { p._watched = true; let st = p.state; Object.defineProperty(p, "state", { configurable: true, enumerable: true, get: () => st, set: (v) => { if (v === "fight" && st !== "fight" && first.length < 6) first.push((p.job || "") + " " + (p.name || "") + " at " + Math.round(p.pos.x) + "," + Math.round(p.pos.z) + " at whom: " + (p.rage === C.city.playerActor ? "the player" : p.rage ? (p.rage.job || p.rage.kind) + " " + (p.rage.name || "") : "nobody yet") + " | " + new Error().stack.split("\n").slice(2, 7).map((l) => l.replace(/\?v=[^:)]*|https?:\/\/[^/]*\//g, "").trim()).join(" < ")); st = v; } }); } };
      const step0 = C.stepSim; C.stepSim = function () { watch(); return step0.apply(this, arguments); };
      stand(q[0], q[2]); look(...q); if (view === "night") await to(id === "cityborough" ? 21.5 : 23); if (view === "shift") { await to(13.2); await step(900); out.before = men(); await to(13.95); await step(690); } else if (view === "works") { if (/^(kesh|mbeya)_|^cityborough/.test(id)) await to(10); await step(id.includes("_") ? 1500 : id === "cityborough" ? 900 : 300); } out.hour = C.citySunHour && C.citySunHour(); out.men = men(); out.works = C._foundryWorks; C.stepSim = step0; }
    else if (view === "quay" && C.harbourViews && C.harbourViews[id]) { const q = C.harbourViews[id]; stand(q[0], q[2]); look(...q); }
    else if (view === "quay") { const f = go ? go.far - 10 * s : 0, q = main.vertical ? [M[0], go ? f : e[1]] : [go ? f : e[0], M[1]]; stand(q[0], q[1]); look(q[0], 1.9, q[1], q[0] + d[0] * s * 40, 2.2, q[1] + d[1] * s * 40); }
    else if (view === "green" || view === "church") { let q = null;
      if (view === "church") { const h = name(null, /town-church/); if (h) { const z = h.q.max.y - h.q.min.y, t = [h.p.x, z * 0.4, h.p.z]; q = eye(t, 30, 1.8, M, h.q).concat(t); out.church = h.p.toArray().map(Math.round); } }
      else { const g = Object.values(A._townSquares || {}).sort((a, b) => Math.hypot(a.x - c[0], a.z - c[1]) - Math.hypot(b.x - c[0], b.z - c[1]))[0]; if (!g) return JSON.stringify(Object.assign(out, { error: "no green" })); const p = [g.x, g.z], t = [g.x, 1.7, g.z]; q = eye(t, 9, 2.0, M, null).concat(t); out.green = p.map(Math.round); }
      if (q) { stand(q[0], q[2]); look(...q); } }
    else { stand(M[0], M[1]); look(M[0] + side[0], 1.7, M[1] + side[1], M[0] + d[0] * s * 40, 2.6, M[1] + d[1] * s * 40); }
    await step(view === "street" || view === "back" ? 600 : view === "at" ? 240 : 60);       // (a street fills by one every few seconds)
    out.people = (C.cityPeds || []).filter((p) => p && p.pos && !p.dead && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 90).map((p) => (p.job || p.kind || "?") + " " + Math.round(p.pos.x) + "," + Math.round(p.pos.z) + (p.vendor ? " behind a counter" : "")).slice(0, 30);
    // the street's own crowd (rows of city/streetlife.js, not bodies of the roster), and what the market has
    const W = C.crowds, rows = (f) => { let n = 0; if (W && W.S) for (let r = 0; r < W.hi(); r++) if (W.S.life[r] === W.ALIVE && !W.S.hide[r] && f(W.S.x[r], W.S.z[r])) n++; return n; }; out.walkers = rows((x, z) => Math.hypot(x - P.pos.x, z - P.pos.z) < 90);
    if (id === "cityborough") { const m = (x, z) => x > -500 && x < -399 && z > -599 && z < -540, st = (A.shopLots || []).filter((l) => l && l.market), mc = (C.metroCities || []).find((q) => q.id === "cityborough"); out.market = { inThePlan: !!(mc && mc.plan && mc.plan.market), built: C._marketSquare || false, stalls: st.length, keepers: st.filter((l) => l.building.vendor && !l.building.vendor.dead).map((l) => l.building.name), walkers: rows(m), bodies: (C.cityPeds || []).filter((p) => p && p.pos && !p.dead && !p.vendor && m(p.pos.x, p.pos.z)).length, goodsOut: C.marketSquare && ["food", "shop"].map((k) => !!(C.marketSquare.state[k] && C.marketSquare.state[k].visible)) }; }
    const L = lots(), nm = (l) => (l.building.shop && l.building.shop.name) || l.building.name || l.name || "?"; out.shops = L.filter((l) => l.kind !== "home").map((l) => nm(l) + " (" + l.kind + ")"); out.homes = L.filter((l) => l.kind === "home").length; out.cam = window.__townCam && window.__townCam.map((v) => Math.round(v * 10) / 10);
  } finally { window.requestAnimationFrame = raf; if (cb) raf.call(window, cb); }
  out.errors = window.__townE.splice(0).slice(0, 6); return JSON.stringify(out);
})()
