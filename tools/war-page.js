/* tools/war-page.js — THE PRESIDENT GOES TO WAR, in the real page.

   One expression that returns JSON (await it), for whoever has the browser,
   booted as the President. Nothing waits on the clock: a scene puts you where
   the picture is and steps the sim (CBZ.stepSim) until the moment has come,
   16 s of wall time at most; the minutes of empty road before it are stepped
   for the armies alone. Run them in this order: it is one war (Mbeya, the
   nearest), from the declaration to the first battle.

     window.__war = "roads"   no picture: for all four countries the length of
                              the road from gate to gate, where the front lies,
                              whether that is land (`road: null` = no way found)
                    "gate"    outside Fort Brandt's gate as our column comes out
                    "road"    at the roadside 900 m on as it goes by
                    "map"     the table in the Situation Room: the blocks
                    "wall"    its screen: both columns, the line of words
                    "meet"    behind our line as the battle begins; out.ms:
                              the page's own frame times
                    "after"   the field when it is over; who holds it, who fell

   One command, from a worktree root:
     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --origin president --file tools/war-page.js
       --var __war --scenes roads,gate,road,map,wall,meet,after [--params device=phone]   */
(async () => {
  const C = window.CBZ, P = C.player, g = C.game, FL = C.frontline, PW = C.polwar, RG = C.roadGraph, scene = window.__war || "", T0 = performance.now(), out = { scene, moment: null };
  const me = C.warroom && C.warroom.nation && C.warroom.nation(); if (!me) return JSON.stringify({ err: "you are not the President: boot with --origin president" });
  const wall = () => (performance.now() - T0) / 1000, breath = () => new Promise((r) => setTimeout(r, 0)), H = (x, z) => (C.floorAt ? C.floorAt(x, z, 80) : 0);
  const heal = () => { P.dead = false; P.hp = P.maxHp || 100; if (C.cityHealWounds) C.cityHealWounds(); if (C.clearWounds) C.clearWounds(); };
  const until = async (f, s, dt) => { dt = dt || 0.1; let k = 0; for (let t = 0; t < s && wall() < 16; t += dt) { C.stepSim(dt); heal(); if (++k % 8 === 0) await breath(); if (f && f(t)) return true; } return !f; };
  const go = (x, z, y) => { if (P.driving && C.cityExitVehicle) { try { C.cityExitVehicle(); } catch (e) {} } P.pos.set(x, y == null ? H(x, z) : y, z); if (P.vel && P.vel.set) P.vel.set(0, 0, 0); };
  const face = (x, z, pitch) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = pitch == null ? 0.1 : pitch; } if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = y; };
  const fp = (on) => { if (C.setFPS) { try { C.setFPS(on); } catch (e) {} } }, st = () => FL.status(), ours = () => st().columns.filter((c) => c.mine), lead = () => ours().sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0];
  heal(); fp(scene === "map" || scene === "wall");
  if (scene === "roads") {
    out.roads = {}; for (const id of ["mbeya", "veridia", "kesh", "solara"]) { const t = performance.now(), O = FL.warRoad(me, id), f = FL.frontAt(me, id, 0.5), e = FL.frontAt(me, id, 0.85), wet = (q) => !!(C.cityWaterAt && C.cityWaterAt(q.x, q.z)); out.roads[id] = { road: O ? Math.round(O.s1 - O.s0) : null, gaps: O && O.gaps.map((q) => [q.x0, q.z0, q.x1, q.z1, q.d].map(Math.round)), front: f && [Math.round(f.x), Math.round(f.z)], wet: f && wet(f), late: e && [Math.round(e.x), Math.round(e.z)], lateWet: e && wet(e), ms: Math.round(performance.now() - t), men: PW.militaryOf(id).soldiers }; }
    out.ours = PW.militaryOf(me).soldiers; out.moment = Object.values(out.roads).every((r) => r.road && !r.wet && !r.lateWet);
  } else {
    if (!PW.activeWarFor(me)) { PW.declareWar(me, "mbeya", { byPlayer: true }); }
    const w = PW.activeWarFor(me) || PW.warsOf(me, { all: true })[0], O = FL.warRoad(w.sides[0], w.sides[1]), B = C._militaryBase;
    const along = (s, side) => { const q = RG.pathAt(O.P, s); return { x: q.x + Math.cos(q.h) * side, z: q.z - Math.sin(q.h) * side, h: q.h }; };
    const A = C.army, force = (mine) => A.forces().filter((q) => !q.gone && (q.side === me) === mine), hulls = (mine) => { for (const F of force(mine)) { const m = F.driver && F.driver.convoy && F.driver.convoy.members.filter((q) => q.state !== "lost"); if (m && m.length) return m; } return null; };
    // the armies alone, nobody near them: minutes of road in a second or two
    const fast = async (f, secs) => { let k = 0; for (let t = 0; t < secs && wall() < 14; t += 0.2) { C.now += 200; if (A.ready) A.step(0.2); FL._step(0.2); if (++k % 12 === 0) await breath(); if (f && f()) return true; } return !f; };
    const sOf = (q) => RG.projectS(O.P, q.x, q.z), home = w.sides[0] === me ? 1 : -1;                        // our way along the war's road
    const loaded = async () => { while (!A.ready && wall() < 14) { FL._step(0.2); C.now += 200; await new Promise((r) => setTimeout(r, 30)); } };
    if (scene === "gate") {
      const G = C.worldPlan.brandt; go(G.gateX + 58, G.z + 16); face(G.gateX + 400, G.z + 16); await until(null, 1);                       // look the other way until they are there: nothing appears in front of you
      out.up = await fast(() => ours().length > 0, 90); await until(null, 0.5, 0.05); face(G.gateX, G.z, 0.04);
      out.moment = await until(() => { const m = hulls(true); return m && m.some((q) => Math.hypot(q.x - G.gateX - 14, q.z - G.z) < 12); }, 25, 0.05); face(G.gateX, G.z, 0.04);
    } else if (scene === "road") {
      await loaded(); await fast(() => { const m = hulls(true); return m && Math.abs(sOf(m[0]) - (home > 0 ? O.s0 : O.s1)) > 900; }, 120);
      const m0 = hulls(true); if (m0) { const s = sOf(m0[0]) + home * 95, q = along(s, home * 11), b = along(s - home * 60, 0); go(q.x, q.z); face(b.x, b.z, 0.05); out.moment = await until(() => { const m = hulls(true); return m && m.some((v) => Math.hypot(v.x - q.x, v.z - q.z) < 24); }, 14, 0.05); face(b.x, b.z, 0.05); }
      const m = hulls(true); out.kmh = m && m.map((v) => Math.round(v.v * 3.6)); out.hulls = m && m.map((v) => v.def.id);
    } else if (scene === "map" || scene === "wall") {
      const R = C.presidency._room, M = R && R.warMap; if (!M) { out.err = "the room is not built"; }
      else { const s = Math.sin(M.yaw), c = Math.cos(M.yaw); go(M.x + s * (scene === "map" ? 0.95 : 0.2), M.z + c * (scene === "map" ? 0.95 : 0.2), (R.floorY || 0) + 0.02); await until(null, 4); if (scene === "map") face(M.x - s * 0.1, M.z - c * 0.1, 0.95); else { let b = null; R.group.traverse((o) => { if (o.isMesh && o.material && o.material.map && o.material.map === R.board.tex) b = o; }); let p = { x: M.x - s * 6, z: M.z - c * 6 }; if (b) { b.geometry.computeBoundingBox(); p = b.localToWorld(b.geometry.boundingBox.getCenter(new window.THREE.Vector3())); } out.screen = !!b; face(p.x, p.z, -0.06); } await until(null, 0.6, 0.05); out.moment = true; out.blocks = M.units && M.units.children.length; }
    } else if (scene === "meet") {
      // until the two are a kilometre apart; then him beside our road where our first hull is about to be, and the whole world runs
      await loaded(); const gap = () => { const a = st().columns, u = a.filter((c) => c.mine), t = a.filter((c) => !c.mine); let d = 1e9; for (const p of u) for (const q of t) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); return d; };
      await fast(() => gap() < 1050 || st().phase === "fight", 900); out.gap = Math.round(gap()); const m0 = hulls(true), n0 = lead(); if (m0 || n0) { const s = sOf(m0 ? m0[0] : n0) + (m0 ? home * 60 : -home * 30), q = along(s, home * 12), e = along(s + home * 200, 0); go(q.x, q.z); face(e.x, e.z, 0.05); }
      out.moment = await until(() => st().phase === "fight" && st().columns.some((c) => c.contact), 60, 0.1);
      const us = (A.realm ? force(true).flatMap((F) => A.realm.units(F.rf)) : []).filter((u) => !u.dead && !u.air), em = st().columns.filter((c) => !c.mine).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0];
      if (us.length && em) { us.sort((a, b) => Math.hypot(a.pos.x - em.x, a.pos.z - em.z) - Math.hypot(b.pos.x - em.x, b.pos.z - em.z)); const n = us[0].pos, d = Math.atan2(em.x - n.x, em.z - n.z); go(n.x - Math.sin(d) * 19 + Math.cos(d) * 6, n.z - Math.cos(d) * 19 - Math.sin(d) * 6); face(em.x, em.z, 0.05); out.nearest = Math.round(Math.hypot(n.x - em.x, n.z - em.z)); } await until(null, 2.5, 0.05); if (em) face(em.x, em.z, 0.05);
      const ms = []; let last = performance.now(); await new Promise((done) => { const f2 = () => { const t = performance.now(); ms.push(t - last); last = t; heal(); if (ms.length > 120 || wall() > 20) done(); else requestAnimationFrame(f2); }; requestAnimationFrame(f2); });
      const a = ms.slice(10).sort((x, y) => x - y); if (a.length) out.ms = { p50: +a[a.length >> 1].toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), max: +a[a.length - 1].toFixed(1), frames: a.length };
    } else if (scene === "after") {
      const x0 = P.pos.x, z0 = P.pos.z; go(x0 + 2600, z0); out.moment = await fast(() => st().phase !== "fight", 700); const n = lead(), dead = (A.realm && A.realm.corpseNear) ? A.realm.corpseNear(st().battle ? st().battle.x : x0, st().battle ? st().battle.z : z0, 400) : null; const q = dead && dead.pos ? dead.pos : n; if (q) { go(q.x + 9, q.z + 7); face(q.x, q.z, 0.12); } await until(null, 1.5, 0.05); if (q) face(q.x, q.z, 0.12); }
    const v = st(); out.phase = v.phase; out.battle = v.battle; out.columns = v.columns.map((c) => (c.mine ? "us " : "them ") + c.men + " men " + c.vehicles + " hulls at " + Math.round(c.x) + "," + Math.round(c.z) + (c.moving ? " moving" : "") + (c.contact ? " in contact" : "") + ", " + c.dead + " dead"); out.position = w.fronts[0].position; out.log = w.log.slice(-4).map((l) => l.text); if (C.army.ready) { const A = C.army.audit(); out.engine = { simT: A.simT, men: A.men, rows: A.rows }; }
  }
  out.wall = +wall().toFixed(1); return JSON.stringify(out);
})()
