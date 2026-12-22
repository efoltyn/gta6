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
                    "fly"     in the Black Hawk on the way there
                    "captain" on the ground behind our line, he reports
                    "line"    our men dug in across the road
                    "meet"    sixty metres behind them as the enemy comes and
                              his first hull burns; out.ms: the page's frame times
                    "camp"    the aid tent, somebody carried in
                    "siren"   a street at lunch, three seconds into the siren
                    "empty"   the same street half a minute later
                    "clear"   forty seconds after the even note (siren, empty, clear: in this order, one page)
                    "shut"    a shop at noon whose man has been called up
                    "card"    the card at his door, from a step away
                    "nextdoor" a clerk near it, who can be asked
                    "names"   the board beside the town hall door
                    "mother"  one of theirs at the President's gate
                    "after"   the field when it is over; who holds it, who fell

   One command, from a worktree root:
     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --origin president --file tools/war-page.js
       --var __war --scenes roads,gate,road,map,wall,fly,captain,line,meet,camp,after [--params device=phone]   */
(async () => {
  const C = window.CBZ, P = C.player, g = C.game, FL = C.frontline, PW = C.polwar, RG = C.roadGraph, scene = window.__war || "", T0 = performance.now(), out = { scene, moment: null };
  const me = C.warroom && C.warroom.nation && C.warroom.nation(); if (!me) return JSON.stringify({ err: "you are not the President: boot with --origin president" });
  const wall = () => (performance.now() - T0) / 1000, breath = () => new Promise((r) => setTimeout(r, 0)), H = (x, z) => (C.floorAt ? C.floorAt(x, z, 80) : 0);
  const heal = () => { P.dead = false; P.hp = P.maxHp || 100; if (C.cityHealWounds) C.cityHealWounds(); if (C.clearWounds) C.clearWounds(); };
  const until = async (f, s, dt) => { dt = dt || 0.1; let k = 0; for (let t = 0; t < s && wall() < 16; t += dt) { C.stepSim(dt); heal(); if (++k % 8 === 0) await breath(); if (f && f(t)) return true; } return !f; };
  const go = (x, z, y) => { if (P.driving && C.cityExitVehicle) { try { C.cityExitVehicle(); } catch (e) {} } P.pos.set(x, y == null ? H(x, z) : y, z); if (P.vel && P.vel.set) P.vel.set(0, 0, 0); };
  // stand there and stay there: a page that has just begun puts the President back at his desk (two of these were
  // filmed in his office); false when he is not where he was put
  const stand = async (x, z) => { for (let i = 0; i < 6; i++) { go(x, z); await until(null, 1.2, 0.1); if (Math.hypot(P.pos.x - x, P.pos.z - z) < 6) return true; } return false; };
  const near = (x, z, r) => Math.hypot(P.pos.x - x, P.pos.z - z) < r;
  const face = (x, z, pitch) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = pitch == null ? 0.1 : pitch; } if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = y; };
  const fp = (on) => { if (C.setFPS) { try { C.setFPS(on); } catch (e) {} } }, st = () => FL.status(), ours = () => st().columns.filter((c) => c.mine), lead = () => ours().sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0];
  heal(); fp(scene === "map" || scene === "wall");
  // why his people have their guns up, if they have: the city's own book of draws (actorweapons.js), and the detail's posture
  const guns = () => { try { const by = {}, L = C.gunDiscipline.log(), A = C.protection.detail("president") || {}; for (const e of L) { const k = e.kind + " " + e.why + " (" + (e.job || e.ak) + ")"; by[k] = (by[k] || 0) + 1; } const q = A.threat; return { posture: A.posture, reason: A.reason, threat: q ? [q.name || q.kind, q.job || "", q.state || "", q.armed ? "armed " + q.weapon : "unarmed", Math.round(Math.hypot(q.pos.x - P.pos.x, q.pos.z - P.pos.z)) + " m"].join(", ") : null, book: by, first: L.filter((e) => e.kind === "draw").slice(0, 2) }; } catch (e) { return String(e && e.message); } };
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
    } else if (scene === "siren" || scene === "empty" || scene === "clear") {
      // a busy street at lunch; the siren; the same street half a minute later
      if (P._aircraft && C.cityPlayerAircraftExit) C.cityPlayerAircraftExit(); const H0 = (C.city.arena.lots || []).find((q) => q.kind === "cityhall") || { cx: 0, cz: 0 }, L = (C.city.arena.lots || []).filter((l) => l.building && l.building.door && /food|clothing|bank|shop|electronics/.test(l.kind || "")), l = L.sort((a, b) => Math.hypot(a.cx - H0.cx, a.cz - H0.cz) - Math.hypot(b.cx - H0.cx, b.cz - H0.cz))[0], d = l && l.building.door, n = () => { const q = C.streetLife.audit(), h = C.warHome.state(); return { street: q.rows, running: h.running, inside: h.inside, phase: h.phase }; };
      if (scene === "siren") { C.cityHour(12.6); out.stands = await stand(d.x - d.nx * 5 + d.nz * 14, d.z - d.nz * 5 - d.nx * 14); face(d.x - d.nx * 5 - d.nz * 30, d.z - d.nz * 5 + d.nx * 30, 0.06); await until(null, 7, 0.1); out.before = n(); C.warHome.siren(true); await until(null, 3.2, 0.05); out.now = n(); out.moment = out.stands && out.before.street > 10 && out.now.running > 0; } else if (scene === "empty") { await until(null, 26, 0.1); out.now = n(); out.moment = out.now.phase === "warn" && out.now.street < 40; } else { out.before = n(); C.warHome.siren(false); await until(null, 40, 0.1); out.now = n(); out.moment = out.now.phase === "none" && out.now.street > out.before.street + 5; }
    } else if (scene === "shut" || scene === "card" || scene === "nextdoor" || scene === "names" || scene === "mother") {
      // the ones who were called up: a shut shop at noon, the board at the town hall, his mother at the gate
      if (P._aircraft && C.cityPlayerAircraftExit) C.cityPlayerAircraftExit(); const K = C.warCalled, w = PW.activeWarFor(me); C.cityHour(12); K.step(0.5); for (let i = 0; i < 480; i++) K.step(0.5);
      if ((scene === "names" || scene === "mother") && !K.state().names.length) C.presidency.emit("battle-ended", { warId: w.id, dead: { [me]: 31 } });
      const S = K.state(); out.called = S.called; out.total = S.total;
      if (scene === "shut") { const l = (C.city.arena.shopLots || []).filter((q) => K.shut(q) && q.building.door).sort((a, b) => Math.hypot(a.cx, a.cz) - Math.hypot(b.cx, b.cz))[0]; if (l) { const d = l.building.door, v = l.building.vendorSpot; out.shop = l.building.name; out.stands = await stand(d.x + d.nx * 1.6, d.z + d.nz * 1.6); face(v.x, v.z, 0.08); await until(null, 4); out.clerk = !!(l.building.vendor && !l.building.vendor.dead); out.till = C.cityTillFlow(l); out.moment = out.stands && near(d.x, d.z, 8) && !out.clerk && out.till === 0; } }
      else if (scene === "card") { const l = (C.city.arena.shopLots || []).filter((q) => K.shut(q) && q.building.door).sort((a, b) => Math.hypot(a.cx, a.cz) - Math.hypot(b.cx, b.cz))[0], d = l && l.building.door; if (d) { await stand(d.x - d.nx * 4.6 + d.nz * 1.1, d.z - d.nz * 4.6 - d.nx * 1.1); await until(null, 1); const c = K.state().called.map((q) => q.card).filter(Boolean).sort((a, b) => Math.hypot(a.x - d.x, a.z - d.z) - Math.hypot(b.x - d.x, b.z - d.z))[0]; out.card = c; if (c) { fp(true); go(c.x - d.nx * 2.1 + d.nz * 0.5, c.z - d.nz * 2.1 - d.nx * 0.5); face(c.x, c.z, 0.02); await until(null, 1.5); face(c.x, c.z, 0.02); out.moment = Math.hypot(c.x - d.x, c.z - d.z) < 4; } } }
      else if (scene === "nextdoor") { const S2 = (C.city.arena.shopLots || []), shut = S2.filter((q) => K.shut(q)); let best = null, bd = 90; for (const a of shut) for (const b of S2) { const q = Math.hypot(a.cx - b.cx, a.cz - b.cz); if (q < bd && !K.shut(b) && b.building.vendorSpot && b.building.door && C.cityShopOpenNow(b)) { bd = q; best = b; } } out.far = Math.round(bd); if (best) { const v = best.building.vendorSpot, d = best.building.door; await stand(d.x + d.nx * 1.2, d.z + d.nz * 1.2); await until(() => best.building.vendor, 6); fp(true); go(v.x + Math.sin(v.face) * 1.9, v.z + Math.cos(v.face) * 1.9); face(v.x, v.z, 0.06); await until(null, 2); face(v.x, v.z, 0.06); out.moment = !!best.building.vendor; out.shop = best.building.name; } }
      else if (scene === "names") { const A = (C.city.arena.lots || []).find((q) => q.kind === "cityhall" && q.building && q.building.door); if (A) go(A.building.door.x - A.building.door.nx * 60, A.building.door.z - A.building.door.nz * 60); await until(() => K.state().board, 3); const b = K.state().board; out.board = b; if (b) { go(b.x + Math.sin(b.h) * 3.6 + Math.cos(b.h) * 0.9, b.z + Math.cos(b.h) * 3.6 - Math.sin(b.h) * 0.9); face(b.x, b.z, 0.02); await until(null, 2); out.moment = true; } }
      else { const s = C.presidency.site(), o = C.perimeter.gateOut(s); go(s.gate.x - o.x * 90, s.gate.z - o.z * 90); face(s.gate.x - o.x * 200, s.gate.z - o.z * 200); await until(() => K.state().mother, 4); const m = K.state().mother; out.mother = m; if (m) { go(m.x - o.x * 0.4 + o.z * 2.6, m.z - o.z * 0.4 - o.x * 2.6); face(m.x, m.z, 0.06); await until(() => K.state().mother && K.state().mother.asking, 5); await until(null, 1.5); const D = C.campaignUI.state().dialogue; out.answers = D && D.choices.map((q) => q.label); out.moment = !!(D && D.choices.length === 2 && near(m.x, m.z, 6)); } }
    } else if (scene === "map" || scene === "wall") {
      const R = C.presidency._room, M = R && R.warMap; if (!M) { out.err = "the room is not built"; }
      else { const s = Math.sin(M.yaw), c = Math.cos(M.yaw); go(M.x + s * (scene === "map" ? 0.95 : 0.2), M.z + c * (scene === "map" ? 0.95 : 0.2), (R.floorY || 0) + 0.02); await until(null, 4); if (scene === "map") face(M.x - s * 0.1, M.z - c * 0.1, 0.95); else { let b = null; R.group.traverse((o) => { if (o.isMesh && o.material && o.material.map && o.material.map === R.board.tex) b = o; }); let p = { x: M.x - s * 6, z: M.z - c * 6 }; if (b) { b.geometry.computeBoundingBox(); p = b.localToWorld(b.geometry.boundingBox.getCenter(new window.THREE.Vector3())); } out.screen = !!b; face(p.x, p.z, -0.06); } await until(null, 0.6, 0.05); out.moment = true; out.blocks = M.units && M.units.children.length; }
    } else if (scene === "fly" || scene === "captain") {
      // from the pad at home: the call, the machine on the pad, you in it (its own crew flies), the captain at the other end
      const V = C.frontVisit, pads = C.cityHelipads(), h0 = { x: 0, z: 0 }, S0 = C.presidency.site && C.presidency.site(), at = S0 ? { x: S0.cx, z: S0.cz } : h0, pad = pads.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0];
      if (V.state().phase == null) { go(pad.x + 16, pad.z + 12); await until(null, 1); out.call = V.call(); } const v0 = V.state(); if (v0.phase === "call") { const y = P.pos.y; await until(() => V.state().phase === "stand", 110, 0.1); void y; } out.stood = V.state().phase;
      if (V.state().phase === "stand" && !P._aircraft) { const rec = V.state().rec; go(rec.pos.x + 4, rec.pos.z); C.citySpawnFlyableFromProp(rec); await until(() => V.state().phase === "air", 4, 0.05); }
      const c = P._aircraft, lz = V.state().lz; out.air = V.state().phase; out.lz = lz && [Math.round(lz.x), Math.round(lz.z), lz.side];
      if (scene === "fly") { out.moment = await until(() => c && c.pos.y - H(c.pos.x, c.pos.z) > 26 && c.speed > 22, 40, 0.05); await until(null, 1.5, 0.05); out.high = c && Math.round(c.pos.y - H(c.pos.x, c.pos.z)); out.kmh = c && Math.round(c.speed * 3.6); }
      else { if (c && lz && V.state().phase === "air") { const d = Math.hypot(lz.x - c.pos.x, lz.z - c.pos.z); if (d > 420) { c.pos.x = lz.x - (lz.x - c.pos.x) / d * 420; c.pos.z = lz.z - (lz.z - c.pos.z) / d * 420; c.pos.y = H(c.pos.x, c.pos.z) + 48; } }          // (the middle of the way is only way)
        out.landed = await until(() => V.state().phase === "ground", 80, 0.05); if (P._aircraft && C.cityPlayerAircraftExit) { C.cityPlayerAircraftExit(); await until(() => !P._aircraft, 5, 0.05); }
        const m = V.state().man; if (m) { const q = V.state().rec.pos, d = Math.hypot(m.pos.x - q.x, m.pos.z - q.z) || 1; go(q.x + (m.pos.x - q.x) / d * 9, q.z + (m.pos.z - q.z) / d * 9); face(m.pos.x, m.pos.z, 0.05); out.moment = await until(() => V.state().told >= 1, 14, 0.05); face(m.pos.x, m.pos.z, 0.05); await until(null, 0.4, 0.05); face(m.pos.x, m.pos.z, 0.05); } out.report = V.report(); }
    } else if (scene === "line") {
      // told to hold: they are out of their hulls and down across the road
      if (P._aircraft && C.cityPlayerAircraftExit) C.cityPlayerAircraftExit(); go(P.pos.x + 3000, P.pos.z); await loaded(); await fast(() => { out.order = FL.order(w.id, me, "hold"); return out.order.ok || /dug in/.test(out.order.why); }, 60); await fast(() => { const v = st(); return v.columns.some((q) => q.mine && !q.moving) && force(true).some((F) => F._dug); }, 900); await fast(null, 25);
      const F = force(true).find((q) => q._dug), B = F ? A.realm.bodies(F.rf) : [], f = FL.frontAt(w.sides[0], w.sides[1], w.fronts[0].position); if (B.length) { const c = B.reduce((n, b) => ({ x: n.x + b.x / B.length, z: n.z + b.z / B.length }), { x: 0, z: 0 }), d = Math.hypot(f.x - c.x, f.z - c.z) || 1, ux = (f.x - c.x) / d, uz = (f.z - c.z) / d; go(c.x - ux * 13 + uz * 16, c.z - uz * 13 - ux * 16); face(c.x + ux * 14 - uz * 22, c.z + uz * 14 + ux * 22, 0.08); await until(null, 5, 0.1); face(c.x + ux * 14 - uz * 22, c.z + uz * 14 + ux * 22, 0.08); await until(null, 0.4, 0.05); }
      const b2 = F ? A.realm.bodies(F.rf) : []; out.posts = { stand: b2.filter((b) => b.post === 0).length, knee: b2.filter((b) => b.post === 1).length, flat: b2.filter((b) => b.post === 2).length, bodies: b2.filter((b) => b.m).length }; out.moment = b2.length > 0 && out.posts.flat >= out.posts.stand;
    } else if (scene === "meet") {
      // they come at our dug-in line; he stands sixty metres behind it, where he can see the first hull that burns
      go(P.pos.x + 3000, P.pos.z); await loaded(); FL.order(w.id, me, "hold"); FL.order(w.id, w.sides.find((q) => q !== me), "attack"); const F0 = () => force(true).find((q) => q._dug) || force(true)[0], gap = () => { const a = st().columns, u = a.filter((c) => c.mine && !c.moving), t = a.filter((c) => !c.mine && c.men > 0); let d = 1e9; for (const p of u) for (const q of t) d = Math.min(d, Math.hypot(p.x - q.x, p.z - q.z)); return d; };
      await fast(() => gap() < 640 && !!F0() && F0()._dug, 900); out.gap = Math.round(gap()); const mid = (B) => B.reduce((n, b) => ({ x: n.x + b.x / B.length, z: n.z + b.z / B.length }), { x: 0, z: 0 }), foe = () => st().columns.filter((c) => !c.mine && c.men > 0).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0];
      const B = F0() ? A.realm.bodies(F0().rf) : [], e0 = foe(); if (B.length && e0) { const c = mid(B), d = Math.hypot(e0.x - c.x, e0.z - c.z) || 1; go(c.x - (e0.x - c.x) / d * 60 + (e0.z - c.z) / d * 14, c.z - (e0.z - c.z) / d * 60 - (e0.x - c.x) / d * 14); face(e0.x, e0.z, 0.04); }
      const lost = () => force(false).flatMap((F) => (F.rf ? A.realm.units(F.rf) : [])).find((u) => u.vehicle && u.dead); const close = () => { const e = foe(); return e && Math.hypot(e.x - P.pos.x, e.z - P.pos.z) < 330; }; out.moment = await until(() => { const L = lost(); return L && Math.hypot(L.pos.x - P.pos.x, L.pos.z - P.pos.z) < 480 || close() && st().columns.some((c) => !c.mine && c.dead > 2); }, 150, 0.1) || !!lost(); const L = lost(), e1 = L ? L.pos : foe(); out.burning = L ? [L.def.id, Math.round(Math.hypot(L.pos.x - P.pos.x, L.pos.z - P.pos.z))] : null; if (e1) face(e1.x, e1.z, 0.04); await until(null, 2, 0.05); if (e1) face(e1.x, e1.z, 0.04);
      const ms = []; let last = performance.now(); await new Promise((done) => { const f2 = () => { const t = performance.now(); ms.push(t - last); last = t; heal(); if (ms.length > 120 || wall() > 20) done(); else requestAnimationFrame(f2); }; requestAnimationFrame(f2); });
      const a = ms.slice(10).sort((x, y) => x - y); if (a.length) out.ms = { p50: +a[a.length >> 1].toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), max: +a[a.length - 1].toFixed(1), frames: a.length };
    } else if (scene === "camp") {
      // the aid tent: stand by it until somebody is carried in (or lies there)
      const q = FL.placeOf(w, me, (st().holds === false ? FL.ATTACK_BACK : FL.HOLD_BACK) + 130); go(q.x, q.z); await until(() => C.frontCamp.state(), 5, 0.1); const k = C.frontCamp.state(); if (k) { const a = k.w(4.5, -7), b = k.w(-0.5, 1.5); go(a.x, a.z); face(b.x, b.z, 0.08); out.moment = await until(() => { const v = C.frontCamp.state(); return v && v.team === "back" && Math.hypot(C.frontCamp._k().team.a.pos.x - v.x, C.frontCamp._k().team.a.pos.z - v.z) < 12; }, 150, 0.1) || C.frontCamp.state().lying > 0; const T1 = C.frontCamp._k().team, c = T1 && T1.phase === "back" ? T1.G.position : b; face(c.x, c.z, 0.08); await until(null, 0.5, 0.05); face(c.x, c.z, 0.08); if (T1 && T1.phase === "back") { const q = T1.G.position; go(q.x + Math.cos(T1.G.rotation.y) * 3.4, q.z - Math.sin(T1.G.rotation.y) * 3.4); face(q.x, q.z, 0.12); await until(null, 0.15, 0.05); face(T1.G.position.x, T1.G.position.z, 0.12); out.onIt = !!(T1.man && T1.man.group.visible); } const v = C.frontCamp.state(); out.camp = { lying: v.lying, carried: v.carried, brought: v.brought, team: v.team }; }
    } else if (scene === "after") {
      const x0 = P.pos.x, z0 = P.pos.z; go(x0 + 2600, z0); out.moment = await fast(() => st().phase !== "fight", 700); const n = lead(), dead = (A.realm && A.realm.corpseNear) ? A.realm.corpseNear(st().battle ? st().battle.x : x0, st().battle ? st().battle.z : z0, 400) : null; const q = dead && dead.pos ? dead.pos : n; if (q) { go(q.x + 9, q.z + 7); face(q.x, q.z, 0.12); } await until(null, 1.5, 0.05); if (q) face(q.x, q.z, 0.12); }
    const v = st(); out.phase = v.phase; out.battle = v.battle; out.columns = v.columns.map((c) => (c.mine ? "us " : "them ") + c.men + " men " + c.vehicles + " hulls at " + Math.round(c.x) + "," + Math.round(c.z) + (c.moving ? " moving" : "") + (c.contact ? " in contact" : "") + ", " + c.dead + " dead"); out.position = w.fronts[0].position; out.log = w.log.slice(-4).map((l) => l.text); if (C.army.ready) { const A = C.army.audit(); out.engine = { simT: A.simT, men: A.men, rows: A.rows }; }
  }
  out.guns = guns(); out.wall = +wall().toFixed(1); return JSON.stringify(out);
})()
