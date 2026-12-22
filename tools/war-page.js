/* tools/war-page.js — THE PRESIDENT GOES TO WAR, in the real page.

   One expression that returns JSON (await it), for whoever has the browser,
   booted as the President. Nothing waits on the clock: a scene puts you where
   the picture is and steps the sim (CBZ.stepSim) until the moment has come,
   16 s of wall time at most. Run them in this order: it is one war (Mbeya, the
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
    out.roads = {}; for (const id of ["mbeya", "veridia", "kesh", "solara"]) { const t = performance.now(), O = FL.warRoad(me, id), f = FL.frontAt(me, id, 0.5), e = FL.frontAt(me, id, 0.85), wet = (q) => !!(C.cityWaterAt && C.cityWaterAt(q.x, q.z)); out.roads[id] = { road: O ? Math.round(O.s1 - O.s0) : null, front: f && [Math.round(f.x), Math.round(f.z)], wet: f && wet(f), late: e && [Math.round(e.x), Math.round(e.z)], lateWet: e && wet(e), ms: Math.round(performance.now() - t), men: PW.militaryOf(id).soldiers }; }
    out.ours = PW.militaryOf(me).soldiers; out.moment = Object.values(out.roads).every((r) => r.road && !r.wet && !r.lateWet);
  } else {
    if (!PW.activeWarFor(me)) { PW.declareWar(me, "mbeya", { byPlayer: true }); }
    const w = PW.activeWarFor(me) || PW.warsOf(me, { all: true })[0], O = FL.warRoad(w.sides[0], w.sides[1]), B = C._militaryBase;
    const along = (s, side) => { const q = RG.pathAt(O.P, s); return { x: q.x + Math.cos(q.h) * side, z: q.z - Math.sin(q.h) * side, h: q.h }; };
    if (scene === "gate") {
      // look the other way until they are there: nothing appears in front of you
      go(B.gate.x + 62, B.gate.z + 17); face(B.gate.x + 400, B.gate.z + 17); out.up = await until(() => ours().length > 0, 75); face(B.gate.x, B.gate.z, 0.04);
      const near = () => { const F = C.army.forces().find((q) => q.side === me && q.driver && q.driver.convoy), m = F && F.driver.convoy.members; return m && m.some((q) => Math.hypot(q.x - B.gate.x, q.z - B.gate.z) < 16); }; out.moment = await until(near, 20, 0.05); face(B.gate.x, B.gate.z, 0.04); await until(null, 0.3, 0.05);
    } else if (scene === "road") {
      const q = along(O.s0 + 1000, 15), far = along(O.s0 + 900, 0); go(q.x, q.z); face(far.x, far.z, 0.05); const cv = () => { const F = C.army.forces().find((f) => f.side === me && f.driver && f.driver.convoy); return F && F.driver.convoy.members; };
      out.moment = await until(() => { const m = cv(); return m && m.some((v) => Math.hypot(v.x - q.x, v.z - q.z) < 34); }, 90); face(far.x, far.z, 0.05); await until(null, 0.3, 0.05); const m = cv(); out.kmh = m && m.map((v) => Math.round(v.v * 3.6)); out.hulls = m && m.map((v) => v.def.id);
    } else if (scene === "map" || scene === "wall") {
      const R = C.presidency._room, M = R && R.warMap; if (!M) { out.err = "the room is not built"; }
      else { const s = Math.sin(M.yaw), c = Math.cos(M.yaw); go(M.x + s * (scene === "map" ? 0.95 : 0.2), M.z + c * (scene === "map" ? 0.95 : 0.2), (R.floorY || 0) + 0.02); await until(null, 4); if (scene === "map") face(M.x - s * 0.1, M.z - c * 0.1, 0.95); else { let b = null; R.group.traverse((o) => { if (o.isMesh && o.material && o.material.map && o.material.map === R.board.tex) b = o; }); let p = { x: M.x - s * 6, z: M.z - c * 6 }; if (b) { b.geometry.computeBoundingBox(); p = b.localToWorld(b.geometry.boundingBox.getCenter(new window.THREE.Vector3())); } out.screen = !!b; face(p.x, p.z, -0.06); } await until(null, 0.6, 0.05); out.moment = true; out.blocks = M.units && M.units.children.length; }
    } else if (scene === "meet") {
      const f = FL.frontAt(w.sides[0], w.sides[1], w.fronts[0].position), home = w.sides[0] === me ? -1 : 1, s = RG.projectS(O.P, f.x, f.z), q = along(s + home * 640, 22), e = along(s - home * 200, 0); go(q.x, q.z); face(e.x, e.z, 0.05);
      out.moment = await until(() => { const v = st(); return v.phase === "fight" && v.columns.some((c) => c.contact); }, 170); const n = lead(); if (n) { const d = Math.atan2(e.x - n.x, e.z - n.z); go(n.x - Math.sin(d) * 26 + Math.cos(d) * 9, n.z - Math.cos(d) * 26 - Math.sin(d) * 9); face(e.x, e.z, 0.05); } await until(null, 2, 0.05);
      const ms = []; let last = performance.now(); await new Promise((done) => { const f2 = () => { const t = performance.now(); ms.push(t - last); last = t; heal(); if (ms.length > 120 || wall() > 20) done(); else requestAnimationFrame(f2); }; requestAnimationFrame(f2); });
      const a = ms.slice(10).sort((x, y) => x - y); if (a.length) out.ms = { p50: +a[a.length >> 1].toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), max: +a[a.length - 1].toFixed(1), frames: a.length };
    } else if (scene === "after") { out.moment = await until(() => st().phase !== "fight", 400); const v = st(), n = lead(); if (n) { go(n.x + 14, n.z + 10); if (v.front) face(v.front.x, v.front.z, 0.08); } await until(null, 1, 0.05); }
    const v = st(); out.phase = v.phase; out.battle = v.battle; out.columns = v.columns.map((c) => (c.mine ? "us " : "them ") + c.men + " men " + c.vehicles + " hulls at " + Math.round(c.x) + "," + Math.round(c.z) + (c.moving ? " moving" : "") + (c.contact ? " in contact" : "") + ", " + c.dead + " dead"); out.position = w.fronts[0].position; out.log = w.log.slice(-4).map((l) => l.text); if (C.army.ready) { const A = C.army.audit(); out.engine = { simT: A.simT, men: A.men, rows: A.rows }; }
  }
  out.wall = +wall().toFixed(1); return JSON.stringify(out);
})()
