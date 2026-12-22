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
    if (C.tracer) { const f = C.tracer; C.tracer = function (a, b, o) { const s = o && o.shooter; if (K.shots.length < 16) K.shots.push([Math.round(K.t), s ? (s.name || "?") + " (" + (s._protRole || s.job || s.kind || "") + ")" : "?", o && o.weapon, a && G ? Math.round(Math.hypot(a.x - G.x, a.z - G.z)) + " m from the gate" : "", o && o.targetActor ? "at " + (o.targetActor.name || "?") + (o.targetActor._mob ? " (crowd)" : "") : ""]); return f.apply(this, arguments); }; for (const k in f) C.tracer[k] = f[k]; }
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
  const alive = () => { if (C.game.mode !== "city" || C.game.state !== "playing") throw new Stop("the game is " + C.game.mode + " / " + C.game.state + ", not the city"); const c = C.presidency.current(); if (!c || c.kind !== "player") throw new Stop("he is not President any more"); };
  const step = async (n, fn) => { for (let i = 0; i < n; i++) { if (steps % 15 === 0) alive(); if (fn) fn(); C.stepSim(DT); K.t += DT; steps++; watch(); if (P.maxHp) P.hp = P.maxHp; if (steps % 30 === 0) await new Promise((r) => setTimeout(r, 0)); } };
  const run = (s, fn) => step(Math.round(s / DT), fn), until = async (s, ok) => { const n = Math.round(s / DT); for (let i = 0; i < n; i++) { if (ok()) return +(i * DT).toFixed(1); await step(1); } return null; };
  const put = (x, y, z) => { P.pos.set(x, y || 0, z); P.vy = 0; P.grounded = true; if (C.playerChar) C.playerChar.group.position.copy(P.pos); cut = true; };
  const face = (x, z, pitch) => { C.cam.yaw = Math.atan2(P.pos.x - x, P.pos.z - z); if (pitch != null) C.cam.pitch = pitch; };
  // where he watches from: on the drive, inside the gate, a little to the side of the lane
  const stand = () => { put(G.x - 4, 0, G.z - 13); face(G.x + 1, G.z + 12, 0.16); };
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
  else if (scene === "breach") { put(G.x - 9, 0, G.z - 34); face(G.x, G.z, 0.14); if (await until(300, () => { const m = mob(); return m && (m.stage === "breach" || m.stage === "inside"); }) == null) out.NOT_REACHED = "the breach"; await run(4); }
  } catch (e) { if (!(e instanceof Stop)) throw e; out.NOT_REACHED = e.message; }
  const m = mob(), gd = PR.gateDefenseCount(), st = PP._state().prot, au = M.audit();
  let wall = 0, inside = 0; for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0 && !A.aside[i] && S.z[i] < G.z - 0.6 && S.z[i] > site.rect.minZ) { inside++; if (S.z[i] > G.z - 6 && Math.abs(S.x[i] - G.x) > 13.5) wall++; }
  Object.assign(out, { "since the first of them": K.t0 == null ? null : Math.round(K.t - K.t0) + " s", souls: m && m.size, bodies: m && m.agents, anger: m && m.anger, mood: m && m.mood, stage: m && m.stage, "ground lost": m && m.give, push: m && m.push, hold: m && m.hold,
    "men at the gate": gd.onPost + " of " + gd.total, "not at their posts": PR._presidential().posts.filter((p) => p.role === "gate" && p.ped && Math.hypot(p.ped.pos.x - p.x, p.ped.pos.z - p.z) > 2.4).map((p) => [p.id, p.ped.name, p.ped.state, Math.round(Math.hypot(p.ped.pos.x - p.x, p.ped.pos.z - p.z)) + " m off", [p.ped.pos.x - G.x, p.ped.pos.z - G.z].map((v) => +v.toFixed(1))]), shots: K.shots, racksOver: st.racks, why: PP.why(), slain: m && m.slain, deadOfAll: m && m.dead, inside, throughTheWall: wall, popIn: K.popIn, pops: K.pops, radio: K.said.slice(-8), news: K.news.slice(-8), down: K.down.slice(-12), rigs: au.rigs, stepMs: au.stepMs, hitByThings: au.struck, posture: PR.posture("president"), t: Math.round(K.t) });
  return JSON.stringify(out);
})()
