/* tools/motel-page.js — A NIGHT IN A MOTEL. Evaluated in the page (Gang City, anybody but the President), one scene a call, window.__up = the scene.
   Every call steps the sim itself and gives numbers back; nothing waits on the clock. Each scene stands alone and may follow any other.
   Set by hand, and not what the pictures are about: the hour, which night it is, that you have paid, and who comes.
     couple / bag / hiding   nine in the evening, on the walk before the room beside the cheap one, the lens at the gap in its curtains
     bed                     in the cheap room at nine: the room, the neighbour through the wall in `said`
     police / thief / askers / help   half past two, you stand in the cheap room between bed and table; until the door is open (help: you open it). The lens from the bathroom at the door; askers: from the bays at the two men before your door, at their second question
     men / handles           ten in the evening, the motel pays you: two men on the way to a guest's door with you in between, or a man at a lock; the lens over your shoulder
     window                  you go out over the tub: the lens behind the motel, he is halfway through */
(async () => {
  const C = window.CBZ, P = C.player, scene = window.__up || "couple", DT = 1 / 20, T0 = performance.now(), out = { scene, NOT_REACHED: null, said: [] }, K = window.__mtK || (window.__mtK = { said: [] });
  if (!K.hook && C.speech) { K.hook = true; const f = C.speech.say; C.speech.say = function (p, l) { const r = f.apply(this, arguments); K.said.push((p && p.name) + ": " + l + (r ? "" : " (not heard)")); return r; }; }
  K.said.length = 0;
  const step = async (n) => { for (let i = 0; i < n; i++) { C.stepSim(DT); if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (s, ok) => { for (let i = 0; i < s / DT; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const put = (x, z, y) => { P.pos.set(x, y, z); P.vy = 0; P.grounded = true; P.hp = P.maxHp || 200; if (C.playerChar) C.playerChar.group.position.copy(P.pos); };
  const lens = async (a, b) => { const c = C.cineCam; if (!c) return; Object.assign(c, { active: true, rigid: null, snap: true, x: a.x, y: a.y, z: a.z, lx: b.x, ly: b.y, lz: b.z }); await step(2); };
  if (C.cineCam) C.cineCam.active = false; if (C.setFPS) C.setFPS(false);
  // what the scene before left behind: the stars, the officers they brought, a threat, hands up
  const clean = () => { const g = C.game; g.wanted = 0; g.heat = 0; g.cityCopTarget = 0; if (C.cityArrestAbort) { try { C.cityArrestAbort(); } catch (e) {} } g.busted = false; if (C.clearCityCops) { try { C.clearCityCops(); } catch (e) {} } for (const p of C.cityPeds || []) { if (p._ladder && C.cityLadder) C.cityLadder.cancel(p); if (p.rage && (p.rage.isPlayer || p.rage === (C.city && C.city.playerActor))) { p.rage = null; if (p.state === "fight") p.state = "walk"; } } P._traversal = null; };
  if (C.cityMotelCaller && C.cityMotelCaller.drop) C.cityMotelCaller.drop();
  clean();
  try {
    const N = C.cityMotelNight, Q = C.cityMotelCaller, all = () => C.cityMotels(), say = (e) => (e.name || "motel") + ": " + (e.M ? "rooms " + e.M.rooms.map((r) => r.label).join(" ") + "; let " + e.M.lets.map((r) => r.label + " " + r.grade).join(", ") + "; beside the cheap one " + (e.M.next ? e.M.next.label : "nobody") + "; hitman " + (e.M.hit ? e.M.hit.label : "none") : "not built"); let best = null;
    // (his own beginning puts him somewhere a moment after the page is ready: put him in the court until he stays)
    const stay = async (x, z) => { let back = -1; for (let i = 0; i < 14; i++) { if (Math.hypot(P.pos.x - x, P.pos.z - z) > 3 || P.pos.y > 4) { put(x, z, 0.2); back++; } await step(5); } return back; };
    if (!all().length) { await step(40); if (!all().length && C.cityMotelEnsure) { C.cityMotelEnsure(); await step(5); } }
    for (const e of all()) { if (!e.M) { await stay(e.lot.cx, e.lot.cz); await until(6, () => (all().find((q) => q.lot === e.lot) || {}).M); } const q = all().find((q) => q.lot === e.lot) || e; if (q.M && q.M.next && q.M.next.x != null && q.M.lets.some((r) => r.grade === "cheap")) { best = q; break; } }
    out.motels = all().map(say); if (!best) throw new Error("no motel with a room beside the cheap one: " + (out.motels.join(" | ") || "the list is empty")); out.putBack = await stay(best.lot.cx, best.lot.cz); const { lot, M } = best, next = M.next, mine = M.lets.find((r) => r.grade === "cheap"), y = mine.gy || 0; out.motel = best.name;
    const at = (r, x, z, h) => Object.assign(N.kit.at(r, [x, z]), { y: y + (h || 0) });
    const night = async (h) => { C.dayPhase(((h - 6) / 24 + 1) % 1); await step(3); }, who = async (k) => { let i = 0; for (; i < 30 && !((N.tonight(lot) || {}).kind === k && !N.tonight(lot).gone && !N.tonight(lot).quiet); i++) C.dayCount(C.dayCount() + 1); if (i >= 30) throw new Error("no such guest"); };
    const kind = { couple: "couple", bag: "bag", hiding: "hiding", askers: "bag", help: "couple" }[scene];
    if (kind === (scene === "askers" || scene === "help" ? null : scene)) {
      await night(21); await who(kind); const q = at(next, -0.7, 4.75); put(q.x, q.z, y); await step(120); const A = N.tonight(lot).people; out.people = A.map((p) => p.name + " at " + Math.hypot(p.pos.x - next.x, p.pos.z - next.z).toFixed(1) + " m from the middle"); out.lamp = (C.city.arena._lightCandidates || []).some((l) => Math.hypot(l.x - next.x, l.z - next.z) < 1.5);
      const e = at(next, -0.7, 4.5, 1.55), t = at(next, 0.1, 0.5, 1.1); put(at(next, 0.6, 5.0).x, at(next, 0.6, 5.0).z, y); await lens(e, t);
    } else if (scene === "men" || scene === "handles") {
      const W = C.cityMotelWatch, own = C.cityRacketMine; C.cityRacketMine = (l) => l === lot; await night(22); await who(scene === "men" ? "bag" : "hiding"); for (const d of [mine.door, next.door]) { d.forced = false; d.kicks = 0; if (d.open) C.cityUnitDoors.setOpen(d, false); }
      W.force(lot, scene); const r = scene === "men" ? next : M.lets.find((q) => q.label === W.job().room), q = at(r, scene === "men" ? 1.6 : 3.4, scene === "men" ? 6.6 : 8); put(q.x, q.z, y);
      if (!(await until(12, () => Q.live() && (scene === "men" ? Math.min(...Q.live().men.map((p) => Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z))) < 3.1 : Q.live().ph === "pick")))) out.NOT_REACHED = "nobody came"; await step(6);
      const a = Q.live() && Q.live().men[0]; if (a) { const dx = a.pos.x - P.pos.x, dz = a.pos.z - P.pos.z, l = Math.hypot(dx, dz) || 1; await lens({ x: P.pos.x - dx / l * 1.8 + dz / l * 0.8, y: y + 1.8, z: P.pos.z - dz / l * 1.8 - dx / l * 0.8 }, { x: a.pos.x, y: y + 1.2, z: a.pos.z }); }
      const I = C.interactions, cur = I && I.current && I.current(); out.row = cur && cur.kind; { const J = W.job(); out.job = J && J.kind + ", " + J.stage + ", room " + J.room; } out.log = Q.live() && Q.live().log; out.men = a && Q.live().men.map((p) => p.name + ", " + Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z).toFixed(1) + " m from you"); C.cityRacketMine = own;
    } else {
      C.game.cash = Math.max(C.game.cash | 0, 900); if (!(C.cityLodgingRoom() && C.cityLodgingRoom().grade === "cheap" && C.cityLodgingRoom().lot === lot)) C.cityMotelRent(lot, "cheap");
      if (scene === "bed") { await night(21); await who("couple"); const q = at(mine, 0.6, 0.6); put(q.x, q.z, y); await step(200); await lens(at(mine, 0.9, 3.2, 1.75), at(mine, -1.2, -0.6, 0.8)); }
      else if (scene === "window") {
        await night(2.5); const q = at(mine, -0.5, -2.5); put(q.x, q.z, y); C.cityMotelWindow.shut(mine); await step(6); const c = at(mine, 1.6, -7.2, 1.7), l = at(mine, -1.2, -4.2, 1.2); C.cityMotelWindow.climb(mine.sash, "out");
        await lens(c, l); if (!(await until(3, () => P._traversal))) out.NOT_REACHED = "the move did not start"; const s = P._traversal; await step(8); out.move = s && s.kind + "/" + s.gapStyle; out.z = +(((P.pos.x - mine.x) * mine.nx + (P.pos.z - mine.z) * mine.nz)).toFixed(1); await lens(c, l);
      } else {
        await night(2.5); if (kind) { await who(kind); } const q = at(mine, 0.4, 0.7); put(q.x, q.z, y); await step(30); if (scene === "police") C.game.wanted = Math.max(2, C.game.wanted | 0);
        for (const d of [mine.door, next.door]) { d.forced = false; d.kicks = 0; if (d.open) C.cityUnitDoors.setOpen(d, false); }
        if (!Q.start({ kind: scene, rec: mine, lot, wait: 0.6 })) throw new Error("nobody came"); let c = at(mine, 0.8, -1.3, 1.65), l = at(mine, 1.3, 3.6, 1.2);
        if (scene === "help") { await step(100); C.cityUnitDoors.setOpen(mine.door, true, "player"); await step(16); }
        else if (scene === "askers") { if (!(await until(12, () => Q.live() && Q.live().n >= 2 && Q.asks(mine.door)))) out.NOT_REACHED = "they asked nothing"; await step(16); const I = C.interactions, cur = I && I.current && I.current(); out.row = cur && cur.kind; c = at(mine, -1.6, 8.6, 1.9); l = at(mine, 1.2, 4.4, 1.2); }
        else if (!(await until(24, () => mine.door.open || !Q.live()))) out.NOT_REACHED = "the door stayed shut"; else await step(8);
        await lens(c, l); const L = Q.live() || Q.last(); out.log = L && L.log; out.men = Q.live() ? Q.live().men.map((p) => (p.name || "an officer") + ", " + Math.hypot(p.pos.x - mine.door.x, p.pos.z - mine.door.z).toFixed(1) + " m from the door") : "over: " + (L && L.why);
      }
    }
  } catch (e) { out.NOT_REACHED = String((e && e.message) || e); out.stack = String((e && e.stack) || "").split("\n").slice(0, 4); }
  Object.assign(out, { said: K.said.slice(-10), hp: Math.round(P.hp), cash: C.game.cash | 0, hour: +C.citySunHour().toFixed(1), night: +(C.nightAmount || 0).toFixed(2), took: ((performance.now() - T0) / 1000).toFixed(1) + " s" });
  return out;
})()
