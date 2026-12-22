/* tools/president-uprising-page.js — THE CROWD AT THE GATE, from the first
   few dozen to the gate, in the real page.

   One expression that returns JSON (await it), for whoever has the browser.
   tools/president-uprising-check.mjs says the same in Node with stand-in
   people. The scenes are ONE story and run in this order, in one boot:

     node scenes.mjs <outdir> --origin president --file tools/president-uprising-page.js
        --var __up --scenes opening,gather,angry,push,breach [--params device=phone] --tries 700 --limit 1500

     opening   the crowd he inherits, a minute into the term: calm or loud, never at the racks
     gather    that crowd gone, the country at 28 percent, a curfew ordered: forty seconds after
               the first of the new crowd. The picture is the road from inside the gate: people
               walking in from the streets, not a full road
     angry     packed against the racks, things in the air
     push      they are at it: the racks going over, the officers giving ground
     breach    four seconds after the last of the ground is lost: through the vehicle lane, not the wall

   and on from there (step three; he does nothing, so it ends the way it ends):

     alone     (only to film the other ending, before breach) every man of his puts his gun down: his
               six and those at the gate have their hands and nothing else
     lawn      ninety metres from the house, looking back at the gate, 12 s after the breach: thousands
               running for the house, the guards in front of the doors
     door      in front of the front door, from 14 m to the side: shoulders against it
     hall      he is in his office; the picture is the door that has just given, from inside the
               house, and who comes through it (`where`: how far from him they are)
     found     over his shoulder, at the first of them who stands in front of him
     step      on the step, in front of everybody (or: how else it ended, `storm.how`)
     after     25 s later: who is President, what the paper says, where he is and in what state

   or, INSTEAD of push and what follows, from a crowd that is angry (one boot each):

     speak     he goes out to the gate, says it into the microphone, gives them what they came for:
               a minute after, how many are left and how angry
     leader    he sends for the one who speaks for them: the picture is the man in front of his desk
     call      his supporters called at the microphone; the picture is taken from the gate down the
               avenue when all of them are there: two crowds, to be told apart at sixty metres
     clash     from beside the front, twelve seconds after they went for each other
     routed    the moment one of the two has run (which one: `rivals.ran`)
     apart     (instead of clash) police sent in between, a minute later
     grief     SET BY HAND, not played: people were shot at this gate last week. Between gather and
               angry it turns "take him" into "kill him":
               opening,gather,grief,angry,push,alone,breach,found,step,after ends with him dead
     clear     he orders the street cleared while they are only shouting (use after opening)

   Every scene says: how long since the first of them came, how many are here (souls) and drawn
   (bodies), anger, mood, ground lost, men standing at the gate, racks over, what the radio and
   the news said, who came into being on the lens (popIn, 0 is the answer wanted), who of the
   gate is down and by whom, ms a step of the crowd.                                          */
(async () => {
  const C = window.CBZ, P = C.player, scene = window.__up || "opening", DT = 1 / 30, V = new window.THREE.Vector3();
  const PP = C.presidentPublic, M = C.mob, PR = C.protection, site = C.presidency.site(), G = site.security.gate, S = C.crowds.S, A = M._agents(), PO = C.presidentOffice;
  const K = window.__upK || (window.__upK = { t: 0, t0: null, said: [], news: [], prev: new Set(), popIn: 0, pops: [], ko: new Set(), down: [], shots: [] });
  if (!K.hook) {
    K.hook = true;
    if (C.speech && C.speech.phone) { const f = C.speech.phone; C.speech.phone = function (l) { K.said.push([Math.round(K.t), l]); return f.apply(this, arguments); }; }
    if (C.tracer) { const f = C.tracer; C.tracer = function (a, b, o) { const s = o && o.shooter; if (a && Math.hypot(a.x - G.x, a.z - G.z) < 400 && K.shots.length < 40) K.shots.push([Math.round(K.t), s ? (s.name || "?") + " (" + (s._protRole || s.job || s.kind || "") + ")" : "?", o && o.weapon, a && G ? Math.round(Math.hypot(a.x - G.x, a.z - G.z)) + " m from the gate" : "", o && o.targetActor ? "at " + (o.targetActor.name || "?") + (o.targetActor._mob ? " (crowd)" : "") : ""]); return f.apply(this, arguments); }; for (const k in f) C.tracer[k] = f[k]; }
    if (PO && PO.news) { const f = PO.news; PO.news = function (l) { K.news.push([Math.round(K.t), l]); return f.apply(this, arguments); }; }
  }
  K.said.length = 0; K.news.length = 0; K.popIn = 0; K.pops = [];
  const sees = (x, y, z) => { const cam = C.camera, d = Math.hypot(x - cam.position.x, z - cam.position.z); if (1.75 / (2 * d * Math.tan(cam.fov * Math.PI / 360)) < 0.0065) return false; V.set(x, y + 1.4, z).applyMatrix4(cam.matrixWorldInverse); if (V.z > -0.15) return false; V.applyMatrix4(cam.projectionMatrix); return Math.abs(V.x) <= 1 && Math.abs(V.y) <= 1 && !C.npcOccluded(x, y, z, cam); };
  const mob = () => { const p = PP.protests()[0]; return p && p.mob ? M.get(p.mob) : null; };
  let cut = true, steps = 0;
  const who = (q) => q ? (q === C.city.playerActor || q === P || q.isPlayer ? "the President" : (q.name || "?") + " (" + (q._protRole || (q._stormer ? "crowd, in" : q._mob ? "crowd" : q.job) || "") + ")") : null;
  function watch() {
    C.camera.updateMatrixWorld(); const now = new Set(); for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0) now.add(i);
    let k = 0; if (!cut) for (const i of now) if (!K.prev.has(i) && k++ < 300 && sees(S.x[i], S.y[i], S.z[i])) { K.popIn++; if (K.pops.length < 8) K.pops.push([+K.t.toFixed(1), Math.round(S.x[i] - P.pos.x), Math.round(S.z[i] - P.pos.z), A.aside[i] ? "officer" : "crowd"]); }
    K.prev = now; cut = false;
    for (const q of PR._presidential().posts) { const p = q.ped; if (!p || K.ko.has(p) || !(p.dead || p.ko > 0)) continue; K.ko.add(p); const v = p._vt || {}, ran = p._downT != null && C.now - p._downT < 1500 ? p._downBy : null; let nr = null, nd = 2.2; for (const o of C.cityPeds) { if (o === p || o.dead || !o.pos) continue; const d = Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z); if (d < nd) { nd = d; nr = o; } } K.down.push([Math.round(K.t), who(p), p.dead ? "dead" : "down", "by " + (who(v.by) || (ran ? "running into " + who(ran) : null) || "nobody named; nearest " + (nr ? who(nr) + " at " + nd.toFixed(1) + " m, " + (nr.speed || 0).toFixed(1) + " m/s, " + nr.state : "nobody")), v.cause || (ran ? "run into" : "?")]); }
    if (K.t0 == null && scene !== "opening") { const m = mob(); if (m && m.stage !== "disperse") K.t0 = K.t; }
  }
  class Stop extends Error {}
  const alive = () => { if (/^(step|after)$/.test(scene)) return; if (C.game.mode !== "city" || C.game.state !== "playing") throw new Stop("the game is " + C.game.mode + " / " + C.game.state + ", not the city"); const c = C.presidency.current(); if (!c || c.kind !== "player") throw new Stop("he is not President any more"); };
  const step = async (n, fn) => { for (let i = 0; i < n; i++) { if (steps % 15 === 0) alive(); if (fn) fn(); C.stepSim(DT); K.t += DT; steps++; watch(); if (P.maxHp && !/^(found|step|after)$/.test(scene)) P.hp = P.maxHp; if (steps % 30 === 0) await new Promise((r) => setTimeout(r, 0)); } };
  const run = (s, fn) => step(Math.round(s / DT), fn), until = async (s, ok) => { const n = Math.round(s / DT); for (let i = 0; i < n; i++) { if (ok()) return +(i * DT).toFixed(1); await step(1); } return null; };
  const put = (x, y, z) => { P.pos.set(x, y || 0, z); P.vy = 0; P.grounded = true; if (C.playerChar) C.playerChar.group.position.copy(P.pos); cut = true; };
  const face = (x, z, pitch) => { C.cam.yaw = Math.atan2(P.pos.x - x, P.pos.z - z); if (pitch != null) C.cam.pitch = pitch; };
  // where he watches from: on the drive, inside the gate, a little to the side of the lane
  const stand = () => { put(G.x - 4, 0, G.z - 13); face(G.x + 1, G.z + 12, 0.16); };
  // a lens of its own for the pictures of what he cannot see (the game's own scripted-camera channel); the next scene gives it back
  const lens = async (x, y, z, lx, ly, lz) => { const c = C.cineCam; if (!c || (C.cineBusy && C.cineBusy())) return false; Object.assign(c, { active: true, rigid: null, snap: true, x, y, z, lx, ly, lz }); await step(3); return true; };
  if (C.cineCam && C.cineCam.active && !(C.cineBusy && C.cineBusy())) C.cineCam.active = false;
  const out = { scene, NOT_REACHED: null };
  if (C.setFPS) C.setFPS(false);
  try {
  if (scene === "opening") { stand(); await run(60); }
  else if (scene === "gather") {
    const m0 = mob(); if (m0) M.disperse(m0.id, false);
    put(site.cx, 0, site.cz + 30); await run(4); PP._state().prot.until = 0; await until(150, () => !M.list().length);
    stand(); C.politics.setApproval(28); PP._state().prot.cooldownUntil = 0; C.presidency.emit("order", { key: "curfew", ok: true });
    if (await until(30, () => K.t0 != null) == null) out.NOT_REACHED = "nobody came"; else await run(40);
  } else if (scene === "angry") { stand(); if (await until(240, () => { const m = mob(); return m && /angry|furious/.test(m.mood); }) == null) out.NOT_REACHED = "angry"; await run(7); }
  else if (scene === "push") { stand(); if (await until(240, () => { const m = mob(); return m && m.give > 2.4; }) == null) out.NOT_REACHED = "2.4 m of ground lost"; }
  else if (scene === "alone") { const L = PR._presidential().posts.map((p) => p.ped).concat((PR.detail("president").units || []).map((u) => u.ped)).filter((q) => q && !q.dead); for (const q of L) { q.armed = false; q.ammo = 0; if (C.syncActorWeapon) C.syncActorWeapon(q); } out.disarmed = L.length; await run(1); }
  else if (/^(lawn|door|hall|found|step|after)$/.test(scene)) {
    const ST = C.presStorm, H = () => ST.house() || {}, D = site.security.doors, R = (k) => C.presidentInteriorRooms().find((r) => r.key === k), office = R("ovaloffice") || R("privatesuite"); K.hopsBad = K.hopsBad || 0;
    if (scene === "lawn") { if (!H().on) out.NOT_REACHED = "nobody is in"; put(D.mansion.x - 24, 0, D.mansion.z - D.mansion.nz * 30); face(G.x, G.z, 0.12); await run(8); }
    else if (scene === "door") { put(D.mansion.x - D.mansion.nz * 9 + 4, 0, D.mansion.z - D.mansion.nz * 9); face(D.mansion.x, D.mansion.z, 0.1); if (await until(90, () => (H().doors || []).some((d) => d.did > 12)) == null) out.NOT_REACHED = "nobody at a door"; }
    else if (scene === "hall") {          // he stays in his office; the lens stands in the house, seven metres inside the door that gives
      put(office.x, office.floorY, office.z);
      const gone = () => (H().doors || []).find((d) => d.broken); if (await until(240, () => gone() && C.cityPeds.some((q) => q._stormIn && !q.dead)) == null) out.NOT_REACHED = "nobody inside"; await run(1.2);
      out.where = C.cityPeds.filter((q) => q._stormIn && !q.dead).slice(0, 15).map((q) => q.name + ", " + q.state + ", " + Math.round(Math.hypot(q.pos.x - office.x, q.pos.z - office.z)) + " m from him");
      const g = gone(), d = g && D[g.name]; if (d) { out.door = g.name; await lens(d.x + d.nx * 7 + d.nz * 1.6, (C.floorAt ? C.floorAt(d.x + d.nx * 3, d.z + d.nz * 3) : 0) + 1.65, d.z + d.nz * 7 - d.nx * 1.6, d.x + d.nx * 1.2, 1.35, d.z + d.nz * 1.2); }
    }
    else if (scene === "found") {         // over his shoulder, at the first of them who stands in front of him (seen from the lawn does not count)
      if (P.pos.y < 2 || Math.hypot(P.pos.x - office.x, P.pos.z - office.z) > 12) put(office.x, office.floorY, office.z);
      const who1 = () => C.cityPeds.filter((q) => q._stormIn && !q.dead && !(q.ko > 0) && Math.abs(q.pos.y - P.pos.y) < 1 && Math.hypot(q.pos.x - P.pos.x, q.pos.z - P.pos.z) < 14 && (!C.clearLineOfFire || C.clearLineOfFire(q.pos.x, q.pos.y + 1.55, q.pos.z, P.pos.x, P.pos.y + 1.4, P.pos.z)) && !(C.wallBetween && C.wallBetween(q.pos.x, q.pos.z, P.pos.x, P.pos.z, P.pos.y + 1.5))).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z))[0];
      if (await until(330, () => who1() || H().held || H().how) == null) out.NOT_REACHED = "nobody found him"; await run(0.5);
      const p = who1(); out.finder = p ? p.name + ", " + Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z).toFixed(1) + " m" : null;
      if (p) { const l = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) || 1, ux = (p.pos.x - P.pos.x) / l, uz = (p.pos.z - P.pos.z) / l, y = P.pos.y + 1.72; let best = null; for (const s of [0.75, -0.75]) { const x = P.pos.x - ux * 1.2 + uz * s, z = P.pos.z - uz * 1.2 - ux * s; if (!C.camClearDist || C.camClearDist(P.pos.x, y, P.pos.z, x, y, z, 0.2) > 1.38) { best = [x, z]; break; } } if (!best) best = [P.pos.x + uz * 0.5, P.pos.z - ux * 0.5]; await lens(best[0], y, best[1], p.pos.x, p.pos.y + 1.25, p.pos.z); }
    }
    else if (scene === "step") { if (await until(240, () => H().phase === "out" || H().how) == null) out.NOT_REACHED = "neither the step nor an end"; if (H().phase === "out") await run(2.4); out.lens = ST._shot ? ST._shot() : null; }          // (the lens in front of him is the game's own)
    else { await run(25); { const d = Object.values(D).sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z))[0]; if (!P.dead) { face(d.x, d.z, 0.1); await step(4); } } out.president = C.presidency.current(); if (out.president) delete out.president.ped; out.alive = !P.dead; out.at = [P.pos.x - D.mansion.x, P.pos.y, P.pos.z - D.mansion.z].map((v) => +v.toFixed(0)); }
    out.storm = ST.house(); out.his = PR._presidential().posts.filter((p) => p.ped && !p.ped.dead && p.role === "gate").map((p) => Math.round(Math.hypot(p.ped.pos.x - D.mansion.x, p.ped.pos.z - D.mansion.z)) + " m from the front door, " + p.ped.state);
  }
  else if (scene === "speak") { put(G.x, 0, G.z - 5); if (await until(240, () => { const q = mob(); return q && /angry|furious/.test(q.mood); }) == null) out.NOT_REACHED = "angry"; const g0 = PP.crowdGive(); out.gave = g0 && (g0.why || g0.ok); await run(60); stand(); await run(1); }
  else if (scene === "leader") { const r = PP.askLeader(); out.asked = r; const o = C.presidentInteriorRooms().find((q) => q.key === "ovaloffice"); put(o.x, o.floorY, o.z); let him = null; if (await until(200, () => { him = C.cityPeds.find((q) => q._crowdLeader || q._presGuest); return him && Math.hypot(him.pos.x - P.pos.x, him.pos.z - P.pos.z) < 7 && Math.abs(him.pos.y - P.pos.y) < 1; }) == null) out.NOT_REACHED = "he never came in"; if (him) face(him.pos.x, him.pos.z, 0.05); await run(1); }
  else if (/^(call|clash|routed|apart)$/.test(scene)) {
    const mine = () => { const id = PP._state().prot.rival; return id ? M.get(id) : null; }, pen = PP._state().prot.pen, between = () => { const a = mob(), b = mine(); return a && b ? { x: (a.centroid.x + b.centroid.x) / 2, z: (a.centroid.z + b.centroid.z) / 2 } : null; }, clash = () => M._clash()[0];
    if (scene === "call") { stand(); out.called = C.address.rally("mansion", {}); if (!out.called) out.NOT_REACHED = "nobody could be called"; else if (await until(150, () => { const r = mine(); return r && r.size > r.total * 0.9; }) == null) out.NOT_REACHED = "they were never all there"; const b = between(); if (b) { put(G.x, 0, G.z - 3); face(b.x, b.z, 0.12); await run(1); } }
    else if (scene === "clash") { if (await until(200, () => { const c = clash(); return c && c.on; }) == null) out.NOT_REACHED = "they never met"; const c = clash(); if (c && pen) { put(c.x - pen.out.x * 13, 0, c.z - pen.out.z * 13); face(c.x, c.z, 0.12); await run(12); const d = clash(); if (d) face(d.x, d.z, 0.12); await step(2); } }
    else if (scene === "routed") { if (await until(260, () => !clash() || !mine()) == null) out.NOT_REACHED = "nobody gave way"; await run(4); const a = mob(), b = mine(); out.ran = !b || b.stage === "disperse" ? "his" : a && a.stage === "disperse" ? "the others" : "neither"; const p = b || a; if (p) face(p.centroid.x, p.centroid.z, 0.1); await step(2); }
    else { if (await until(200, () => { const q = mob(); return q && q.foe; }) == null) out.NOT_REACHED = "they never faced each other"; const r = PP.gateOrder("between"); out.sent = r.ok || r.why; if (await until(90, () => { const q = mob(); return q && q.apart; }) == null) out.NOT_REACHED = "nobody stood between them"; await run(60); const q = mob(); out.fighting = q && q.fighting; const b = between(); if (b && pen) { put(b.x - pen.out.x * 16, 0, b.z - pen.out.z * 16); face(b.x, b.z, 0.12); await run(0.5); } }
    const r = mine(), c = clash(); out.rivals = { ran: out.ran, his: r && { souls: r.size, bodies: r.agents, anger: r.anger, stage: r.stage, down: r.felled }, others: mob() && { down: mob().felled }, front: c || null, wholeBodiesFighting: C.cityPeds.filter((p) => p._mob && p.rage && p.state === "fight").length };
  }
  else if (scene === "grief") { PP.because("dead", "the people shot at the gate", 1); stand(); await run(12); }
  else if (scene === "clear") { stand(); const r = PP.gateOrder("push"); out.ordered = r && (r.why || r.ok); if (await until(200, () => { const q = mob(); return !q || q.stage === "disperse" || q.cleared; }) == null) out.NOT_REACHED = "the street was never empty"; await run(6); }
  else if (scene === "breach") { put(G.x - 9, 0, G.z - 34); face(G.x, G.z, 0.14); if (await until(300, () => { const m = mob(); return m && (m.stage === "breach" || m.stage === "inside"); }) == null) out.NOT_REACHED = "the breach"; await run(4); }
  } catch (e) { if (!(e instanceof Stop)) throw e; out.NOT_REACHED = e.message; }
  const m = mob(), gd = PR.gateDefenseCount(), st = PP._state().prot, au = M.audit();
  let wall = 0, inside = 0; for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0 && !A.aside[i] && S.z[i] < G.z - 0.6 && S.z[i] > site.rect.minZ && S.x[i] > site.rect.minX && S.x[i] < site.rect.maxX) { inside++; if (S.z[i] > G.z - 6 && Math.abs(S.x[i] - G.x) > 13.5) wall++; }
  Object.assign(out, { "since the first of them": K.t0 == null ? null : Math.round(K.t - K.t0) + " s", souls: m && m.size, bodies: m && m.agents, anger: m && m.anger, mood: m && m.mood, stage: m && m.stage, "ground lost": m && m.give, push: m && m.push, hold: m && m.hold,
    "men at the gate": gd.onPost + " of " + gd.total, "not at their posts": PR._presidential().posts.filter((p) => p.role === "gate" && p.ped && Math.hypot(p.ped.pos.x - p.x, p.ped.pos.z - p.z) > 2.4).map((p) => [p.id, p.ped.name, p.ped.state, Math.round(Math.hypot(p.ped.pos.x - p.x, p.ped.pos.z - p.z)) + " m off", [p.ped.pos.x - G.x, p.ped.pos.z - G.z].map((v) => +v.toFixed(1))]), shots: K.shots.slice(-14), racksOver: st.racks, why: PP.why(), slain: m && m.slain, slainBy: m && m.slainBy, deadOfAll: m && m.dead, whatHappenedToThem: (C.crowds.events ? C.crowds.events() : []).map((e) => ({ car: e.car || undefined, cause: e.cause || e.family, dead: e.dead, hurt: e.hurt, trampled: e.trampled, by: e.byPlayer ? "him" : typeof e.by === "string" ? e.by : e.by && (e.by.name || e.by.job), at: e.x != null ? [Math.round(e.x - G.x), Math.round(e.z - G.z)] : null })).slice(0, 8), inside, throughTheWall: wall, popIn: K.popIn, pops: K.pops, radio: K.said.slice(-8), news: K.news.slice(-8), down: K.down.slice(-12), rigs: au.rigs, stepMs: au.stepMs, hitByThings: au.struck, posture: PR.posture("president"), t: Math.round(K.t) });
  return JSON.stringify(out);
})()
