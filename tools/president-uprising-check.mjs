#!/usr/bin/env node
/* ============================================================
   tools/president-uprising-check.mjs — NOBODY IS BORN FURIOUS.

   OWNER (2026-12-22): "the crowds outside the White House they can when
   really riled up storm in ... no fake shit". Measured in the page before
   this: a crowd of 58,650 came into being in one frame at anger 0.95 and
   was through the gate 0.2 s later.

   The real crowd (entities/crowdstore.js, city/mob.js), the real political
   model (city/politics.js), the real public life of the President
   (city/president_public.js), the real fence and gate detail, on the real
   estate, in plain node (tools/lib/security-world.mjs). The people are the
   crowd's own rows; the ones near you are bodies with no fighting brain.

     node tools/president-uprising-check.mjs            every scene; exit 1 on a fault
     --from <ref>   the crowd's files as they were there (numbers only)
     --only a,b     -v (the timeline)     --desktop (default is the phone's crowd)
   ============================================================ */
import { makeWorld } from "./lib/security-world.mjs";
const argv = process.argv.slice(2), has = (k) => argv.includes(k), val = (k) => (has(k) ? argv[argv.indexOf(k) + 1] : null), V = has("-v");
const only = val("--only") ? val("--only").split(",") : null, from = val("--from");
let bad = 0;
const fault = (c, m) => { if (c) { bad++; console.log("    FAULT  " + m); } };

function world(approval, more) {
  const W = makeWorld(Object.assign({ crowd: true, device: has("--desktop") ? "desktop" : "phone", approval, from, oldFiles: ["src/city/mob.js", "src/city/president_public.js", "src/city/protection.js", "src/city/perimeter.js"] }, more));
  const gz = W.site.rect.maxZ, cx = W.site.cx;
  W.at = { gz, cx, lawn: { x: cx + 2, z: gz - 40 }, road: { x: cx, z: gz + 55 } };
  W.P.pos.set(W.at.lawn.x, 0, W.at.lawn.z); W.lookAt(cx, gz);
  W.seat.on = true; W.CBZ.game.state = "title"; W.run(0.6); W.CBZ.game.state = "playing"; W.logging = true;
  return W;
}
// what stands at the gate, how it feels, what it won, who came through where
function watch(W, secs, each, after) {
  const C = W.CBZ, M = C.mob, S = C.crowds.S, A = M._agents(), log = { first: null, max: 0, breach: null, inView: 0, stages: [], anger: [], souls: [], bodies: 0, hot: null, give: 0, wall: 0, early: 0, inside: 0 };
  const t00 = W.T, { gz, cx } = W.at; let last = "", prev = new Set(), side = new Map();
  W.run(secs, () => {
    const t = +(W.T - t00).toFixed(1), pr = C.presidentPublic.protests()[0], id = (W.mobId) || (pr && pr.mob), m = id ? M.get(id) : null;
    // somebody who was not there a frame ago, on the lens; somebody across the line of the wall
    const now = new Set(); for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0) now.add(i);
    const L = W.lens(); let k = 0;
    for (const i of now) {
      if (t > 1 && !prev.has(i) && k++ < 400 && W.sees(S.x[i], S.y[i], S.z[i], L)) { log.inView++; if (V && log.inView < 6) console.log('      on the lens at ' + (S.x[i] - W.P.pos.x).toFixed(0) + ',' + (S.z[i] - W.P.pos.z).toFixed(0) + ' m at ' + t + ' s; officer: ' + !!A.aside[i]); }
      if (A.aside[i]) continue;
      const inn = S.z[i] < gz - 0.4 && Math.abs(S.x[i] - cx) < 220, was = side.get(i);
      if (inn && was === false) { log.inside++; if (log.breach == null) log.early++; if (Math.abs(S.x[i] - cx) > 12.8) {           // (the opening in the wall is 24 m: a planter, the vehicle lane, the arch)
         log.wall++; if (V && log.wall < 6) console.log('      through the wall at ' + (S.x[i] - cx).toFixed(1) + ', a body: ' + !!M.rigOf(i)); } }
      side.set(i, inn);
    }
    prev = now;
    if (m && m.stage !== "disperse") {
      if (log.first == null) { log.first = t; log.bornAt = m.anger; log.bornSouls = m.size; log.bornBodies = m.agents; }
      log.max = Math.max(log.max, m.anger); log.bodies = Math.max(log.bodies, m.agents); log.souls.push([t, m.size]); log.anger.push([t, m.anger]);
      if (log.hot == null && m.anger >= 0.72) log.hot = t;
      if (m.give != null && log.breach == null) log.give = Math.max(log.give, m.give);
      if (m.stage !== last) { log.stages.push(t + " s " + m.stage); last = m.stage; }
      if (log.breach == null && (m.stage === "breach" || m.stage === "inside")) log.breach = t;
    } else if (last && last !== "none") { log.stages.push(t + " s gone"); last = "none"; }
    if (log.breach != null && t > log.breach + (after || 3)) return true;
    if (each) return each(t, m, log);
  });
  return log;
}
const at = (L, t) => { let v = null; for (const q of L) { if (q[0] > t) break; v = q[1]; } return v; };
const line = (o) => Object.entries(o).map(([k, v]) => k + ": " + v).join("  /  ");

// the crowd he inherited goes home; the country is `ap` percent for him from here on
function later(ap, more) {
  const W = world(55, more), C = W.CBZ; W.logging = false; W.run(8);
  const pr = C.presidentPublic.protests()[0]; if (pr && pr.mob) C.mob.disperse(pr.mob, false);
  W.P.pos.set(W.at.cx, 0, W.at.gz - 160); W.run(5); C.presidentPublic._state().prot.until = 0; W.run(70); W.until(200, () => !C.mob.list().length);
  W.P.pos.set(W.at.lawn.x, 0, W.at.lawn.z); W.lookAt(W.at.cx, W.at.gz); W.logging = true; C.politics.setApproval(ap); C.presidentPublic._state().prot.cooldownUntil = 0; W.crowd.news.length = 0;
  return W;
}
const pen = (W) => W.CBZ.protection._presidential().posts.filter((p) => /gate:pen[0-3]/.test(p.id) && p.ped && !p.ped.dead).map((p) => p.ped.pos.z - W.at.gz);
const SCENES = {
  /* a new term at 55%: the controversy he inherited, nothing else. Five minutes at his gate */
  calm() {
    const W = world(55), L = watch(W, 300); fault(L.breach != null, "a calm crowd broke the gate at " + L.breach + " s"); fault(L.max > 0.62, "nobody did anything and the crowd reached anger " + L.max);
    return [W, L];
  },
  /* the same crowd, and every man at the gate gone: calm people do not storm an open gate */
  open() {
    const W = world(55), C = W.CBZ; W.run(10); for (const p of C.protection._presidential().posts) if (/gate/.test(p.id) && p.ped) { p.ped.dead = true; p.ped.hp = 0; }
    const L = watch(W, 150); fault(L.breach != null, "a calm crowd (" + L.max + ") stormed an empty gate at " + L.breach + " s");
    return [W, L];
  },
  /* the country turns on him, and he orders a curfew. How a furious crowd comes to be, and how long he has */
  fury() {
    const W = later(25), C = W.CBZ; if (C.presidency.emit) C.presidency.emit("order", { key: "curfew", ok: true });
    const d0 = pen(W), n0 = d0.length; let dMin = 99; const L = watch(W, 600, (t, m, l) => { if (l.breach == null) for (const z of pen(W)) dMin = Math.min(dMin, z); return false; }, 25);      // (once it is lost they are at the house)
    fault(L.first == null, "nobody came"); fault(L.bornAt > 0.5, "the crowd was furious the moment it existed: anger " + L.bornAt); fault(L.bornSouls > 3000, L.bornSouls + " people in one frame");
    fault(L.inView > 0, L.inView + " people came into being on the lens"); fault(L.breach != null && L.breach - L.first < 150, "from nobody to through the gate in " + (L.breach - L.first).toFixed(1) + " s");
    fault(L.breach == null, "a country this angry, left alone for ten minutes, never went for the gate");
    fault(L.early > 0, L.early + " people inside the wall before the line was lost"); fault(L.wall > 0, L.wall + " people walked through the wall beside the gate");
    fault(L.breach != null && !L.inside, "through the gate, and nobody went through it");
    const st = C.presidentPublic._state().prot; fault(L.breach != null && st.racks < 4 && !from, "only " + st.racks + " racks went over");
    return [W, L, { "people through the gate in 25 s": L.inside, "racks over": st.racks, "officers on the strip": n0 + ", from " + Math.max(0, ...d0).toFixed(1) + " m out, pushed back to " + (dMin > 90 ? "?" : dMin.toFixed(1)) + " m", "told him": W.said.filter((q) => q.who === "phone").map((q) => q.line).join(" | ") }];
  },
  /* the same country, and he sends shields the moment bottles fly */
  shields() {
    const W = later(25), C = W.CBZ; let sent = null; C.presidency.emit("order", { key: "curfew", ok: true });
    const L = watch(W, 420, (t, m) => { if (sent == null && m && m.anger >= 0.58) { const r = C.presidentPublic.gateOrder("shield"); if (r && r.line) sent = t; } return false; });
    fault(sent == null, "no shield line could be sent"); fault(L.breach != null && L.breach - L.hot < 240, "twenty men and a shield wall lasted " + (L.breach - L.hot).toFixed(0) + " s");
    return [W, L, { "shields sent at": sent + " s", "ground lost": L.give + " m of 5.6" }];
  },
  /* a quiet gate, then a crowd: the six for the strip are called out of the guard room at the back of the house, and get there */
  called() {
    const W = world(72), C = W.CBZ, G = W.S.gate; W.P.pos.set(G.x - 4, 0, G.z - 13); W.lookAt(G.x + 1, G.z + 12); W.run(20); const n0 = C.protection.gateDefenseCount();
    C.politics.setApproval(28); C.presidentPublic._state().prot.cooldownUntil = 0; C.presidency.emit("order", { key: "curfew", ok: true }); let all = null, near = 99;
    const L = watch(W, 120, (t) => { const g = C.protection.gateDefenseCount(); if (all == null && g.total >= 9 && g.onPost >= 9) all = t; const Q = C.protection._presidential().posts.filter((q) => /gate/.test(q.id) && q.ped).map((q) => q.ped); for (let i = 0; i < Q.length; i++) for (let j = 0; j < i; j++) if ((Q[i].speed || 0) + (Q[j].speed || 0) > 4) near = Math.min(near, Math.hypot(Q[i].pos.x - Q[j].pos.x, Q[i].pos.z - Q[j].pos.z)); return false; });
    const g1 = C.protection.gateDefenseCount(); fault(n0.onPost !== 3, n0.onPost + " men at a quiet gate, not 3"); fault(all == null, "two minutes after they were called, " + g1.onPost + " of " + g1.total + " are at their posts"); fault(all != null && all > 100, "it took them " + all + " s");
    return [W, L, { "all nine at their posts after": all + " s", "nearest two of them came to each other at a run": near.toFixed(2) + " m" }];
  },
  /* one shot at the gate, at the height of their anger, and at the start of it: who runs, who comes back, how angry */
  shot() {
    const more = {}; let W, L;
    for (const [name, when] of [["loud", 0.42], ["angry", 0.6], ["furious", 0.8]]) {
      W = later(25); const C = W.CBZ, M = C.mob, S = C.crowds.S, A = M._agents(); C.presidency.emit("order", { key: "curfew", ok: true }); let t1 = null, was = null, low = 1e9, back = null, n0 = 0, gone = null;
      const close = () => { let n = 0; for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0 && !A.aside[i] && Math.hypot(S.x[i] - W.at.cx, S.z[i] - W.at.gz) < 32) n++; return n; };
      // A late curfew can take nearly seven minutes to reach fury. Keep
      // measuring for the full 100 seconds after the shot in that case.
      const l = watch(W, 600, (t, m) => {
        if (t1 == null && m && m.anger >= when && m.size > 12000) { if (V) console.log("      " + name + " shot at " + t + " s"); n0 = close(); was = { size: m.size, anger: m.anger }; M.shots(W.at.cx + 2, W.at.gz + 3); t1 = t; return false; }
        if (t1 == null) return false; if ((!m || m.stage === "disperse") && gone == null) gone = t; if (Math.round(t * 20) % 10) return false;
        const n = close(); if (t < t1 + 40) low = Math.min(low, n); if (back == null && t > t1 + 12 && n > n0 * 0.7) back = t; if (t > t1 + 100) { was.after = m && m.size; was.later = m && m.anger; return true; } return false; });
      more[name] = t1 == null ? "never got that far" : was.size + " people at " + was.anger + ", " + n0 + " of the bodies within 32 m of the gate; after the shot " + low + (back ? ", back after " + (back - t1).toFixed(0) + " s" : ", not back in 100 s") + "; then " + was.after + " people at " + was.later + (gone ? ", GONE at " + (gone - t1).toFixed(0) + " s" : "");
      fault(t1 == null, name + ": this scene tested nothing"); if (t1 == null) continue; fault(low > n0 * 0.6, name + ": nobody ran from the shot"); fault(gone != null, name + ": one shot sent them all home"); fault(back == null, name + ": they never came back"); fault(name !== "loud" && was.after < was.size * 0.7, name + ": " + (was.size - was.after) + " of " + was.size + " went home over one shot"); fault(!(was.later > was.anger), name + ": they came back no angrier (" + was.anger + ", then " + was.later + ")");
      if (!L || l.breach != null) L = l; fault(l.wall > 0 || l.inView > 0, name + ": " + l.wall + " through the wall, " + l.inView + " on the lens");
    }
    return [W, L, more];
  },
  /* HE CALLS HIS OWN PEOPLE to the same street: who comes, over how long, from where, how it is to be told who is who, and what the two do */
  rivals() {
    const W = later(38, { rivals: true, storm: true }), C = W.CBZ, M = C.mob; C.presidency.emit("order", { key: "curfew", ok: true }); let called = null, id = null, at0 = null, full = null, on = null, end = null, sz = 0, hues = "", far = 0, last = null;
    const S = C.crowds.S, A = M._agents();
    const L = watch(W, 560, (t, m) => {
      if (called == null && m && m.anger > 0.56 && m.size > 9000) { const r = C.address.rally("mansion", {}); id = r; called = t; at0 = M.get(r); sz = at0 && at0.total; if (!r) return true; }
      if (called == null) return false; const r = id && M.get(id); if (m) last = m;
      if (r && full == null && r.size >= r.total * 0.95) { full = t; const G = [{}, {}]; for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0 && !A.aside[i]) { const q = M._dress(i); const k = S.x[i] !== undefined && M._mobOf(i) === id ? 1 : 0; G[k][q] = (G[k][q] || 0) + 1; } hues = G.map((g) => { const n = Object.values(g).reduce((a, b) => a + b, 0), b = Object.entries(g).sort((a, b) => b[1] - a[1])[0]; return b ? Math.round(b[1] / n * 100) + "% in #" + (+b[0]).toString(16).padStart(6, "0") : "?"; }).join(" against "); far = Math.hypot(r.centroid.x - m.centroid.x, r.centroid.z - m.centroid.z); }
      if (on == null && m && m.fighting) on = t; if (on != null && end == null && (!r || r.stage === "disperse" || !m || m.stage === "disperse")) { end = t; return false; } return end != null && t > end + 20; });
    const st = C.presidentPublic._state().prot, down = last ? last.felled : 0;
    fault(called == null || !id, "nobody could be called"); fault(at0 && at0.size > 400, at0 && at0.size + " of them in one frame"); fault(L.inView > 0, L.inView + " came into being on the lens"); fault(on == null, "the two never met"); fault(end == null, "nobody ever gave way"); fault(on != null && on - called < 25, "at each other " + (on - called) + " s after the call");
    return [W, L, { "called at": called + " s", "they are": sz, "all there after": full == null ? "never" : (full - called).toFixed(0) + " s", "apart": far.toFixed(0) + " m, middle to middle", "worn": hues, "at each other after": on == null ? "never" : (on - called).toFixed(0) + " s", "over after": end == null ? "never" : (end - on).toFixed(0) + " s, " + (M.get(id) && M.get(id).stage !== "disperse" ? "his stayed" : "his ran"), "down": down + " of the others", "whole bodies": W.fights.blows + " blows, " + W.fights.ko + " on the floor", "he is told": W.said.filter((q) => q.who === "phone" && /avenue|between|street, and|Your people/.test(q.line)).map((q) => q.line).join(" | ") }];
  },
  /* and he has men put between them before they meet */
  apart() {
    const W = later(38, { rivals: true, storm: true }), C = W.CBZ, M = C.mob; C.presidency.emit("order", { key: "curfew", ok: true }); let id = null, sent = null, there = null, fought = false, r0 = null;
    const L = watch(W, 460, (t, m) => { if (!id && m && m.anger > 0.56 && m.size > 9000) id = C.address.rally("mansion", {}); if (!id) return false; const r = M.get(id); if (!sent && m && m.foe) { r0 = C.presidentPublic.gateOrder("between"); if (r0.ok) sent = t; } if (sent && !there && m && m.apart) there = t; if (there && t > there + 3 && m && m.fighting) fought = true; return there && t > there + 90; });
    fault(!sent, "nobody could be sent: " + (r0 && r0.why)); fault(!there, "they never stood between them"); fault(fought, "and the two fought through a shield line");
    return [W, L, { "sent at": sent + " s", "between them after": there == null ? "never" : (there - sent).toFixed(0) + " s", "a minute and a half later": fought ? "FIGHTING" : "still two crowds shouting" }];
  },
  /* three hundred people with murder in their hearts are not an army */
  few() {
    const W = later(60), C = W.CBZ; C.presidentPublic._state().prot.cooldownUntil = 1e9; const pl = C.perimeter.openPen("execmansion", "test"); W.run(30);
    W.mobId = C.mob.form({ at: pl.at, face: pl.face, size: 300, side: "opposition", hold: true, quiet: true, violent: 0.2, anger: 0.9, aspect: 1.35, temper: { top: 1, rise: 0.01 }, bar: { men: () => C.protection.gateDefenseCount().onPost, width: 24, depth: 5.6, iron: 3 } });
    const L = watch(W, 150); fault(L.breach != null, "300 people pushed nine men off the gate at " + L.breach + " s");
    return [W, L];
  },
  /* he leaves by the road they stand on: shouting people make way at a walk and nobody is hurt; angry people do not, and the car waits */
  ride() {
    const more = {}; let last = null, L = null;
    for (const [name, anger] of [["shouting", 0.3], ["angry", 0.68]]) {
      const W = world(55), C = W.CBZ, M = C.mob; W.logging = false; W.run(6); W.P.pos.set(W.at.cx + 6, 0, W.site.cz - 2); W.run(45);
      const id = C.presidentPublic.protests()[0].mob; M.setAnger(id, anger); M.temper(id, { top: anger }); C.presidentPublic._state().prot.until = 1e9; const n0 = M.get(id);
      const hold = () => { M.setAnger(id, anger); }; const K = C.motorcade; K._boardPlayer(); K.run({ principal: "player", to: { x: W.at.cx + 60, z: W.at.gz + 260 }, name: "town" });
      let top = 0, near = 0, x = W.P.pos.x, z = W.P.pos.z, out = null; const n1 = M.get(id) && M.get(id).stage; const t = W.until(150, () => { hold(); const v = Math.hypot(W.P.pos.x - x, W.P.pos.z - z) / W.dt; x = W.P.pos.x; z = W.P.pos.z; if (z > W.at.gz - 2 && z < W.at.gz + 60) { const q = W.P._vehicle && M.ahead(x, z, Math.sin(W.P._vehicle.heading), Math.cos(W.P._vehicle.heading), 7, 5); if (q) { near = Math.max(near, q.n); top = Math.max(top, v); } } if (out == null && z > W.at.gz + 70) out = W.T; const a = K.active(); return !a || a.phase === "venue"; });
      const m = M.get(id) || n0, hurt = (m.dead | 0) + (m.hurt | 0), shut = W.said.filter((q) => /closed the road/.test(q.line)).length;
      more[name] = (out == null ? "never got past them" : "past them, " + (t == null ? "still on the road" : "there after " + t.toFixed(0) + " s")) + ", at most " + top.toFixed(1) + " m/s with people beside the car (" + near + " at once), " + hurt + " hurt or dead" + (shut ? ", told the road is closed" : "") + ", the crowd: " + n1 + " then " + (M.get(id) ? M.get(id).stage : "gone");
      fault(hurt > 0, name + ": the column ran " + hurt + " people over"); fault(top > 3.6, name + ": " + top.toFixed(1) + " m/s with people at the doors"); if (name === "shouting") fault(out == null, "people who only shout did not let him pass"); else { fault(!M.get(id) || M.get(id).stage === "disperse", "the crowd was not there to stop anybody"); fault(out != null, "the column drove through an angry crowd"); fault(!shut, "nobody told him the road is closed"); }
      last = W; L = { first: 0, bornSouls: n0.size, bornBodies: n0.agents, bornAt: n0.anger, souls: [], anger: [], stages: [], max: anger, inView: 0 };
    }
    return [last, L, more];
  },
  /* ---- WHAT HE CAN DO ABOUT IT. Each starts from the same furious country and the same curfew ---- */
  /* he gives them what they came for when they are at their angriest */
  give() {
    const W = later(25), C = W.CBZ; let r = null, a0 = 0, a1 = null, home = null; C.gov.lift = (k) => { W.lifted = k; return true; }; C.presidency.emit("order", { key: "curfew", ok: true });
    const L = watch(W, 460, (t, m) => { if (!r && m && m.stage === "confront" && m.give > 0.6) { a0 = m.anger; r = C.presidentPublic.crowdGive(); r.t = t; } if (r && m && a1 == null && t > r.t + 60) a1 = m.anger; if (r && !C.presidentPublic.protests().length && home == null) home = t; return home != null; });
    fault(!r || !r.ok, "the curfew could not be lifted"); fault(W.lifted !== "curfew", "the order was not really taken back (" + W.lifted + ")"); fault(L.breach != null, "they broke the gate although they got what they came for"); fault(!(a1 < 0.56), "a minute later they are still at " + a1); fault(home == null, "they never went home");
    return [W, L, { "gave in at": r && r.t + " s, anger " + a0, "a minute later": a1, "gone home after": home == null ? "never" : (home - r.t).toFixed(0) + " s", "he hears": r && r.line }];
  },
  /* he goes out and speaks: what he says is about the curfew, not about something else */
  speak() {
    const W = later(25), C = W.CBZ; C.gov.lift = () => true; C.presidency.emit("order", { key: "curfew", ok: true }); let said = null, a0 = 0, x0 = null, moved = 0;
    const L = watch(W, 260, (t, m) => { const st = C.presidentPublic._state().prot; if (!said && m && m.anger > 0.62 && st.micAt) { W.P.pos.set(st.micAt.x + 1.2, 0, st.micAt.z - 1); x0 = W.P.pos.clone(); a0 = m.anger; C.presidentPublic._startGateSpeech(); moved = W.P.pos.distanceTo(x0); said = { t, line: st.speech && st.speech.beats[0].line, a: st.speech && st.speech.beats[0].a.label, b: st.speech && st.speech.beats[0].b.label }; } if (said && !said.done && t > said.t + 1) { said.done = true; C.presidentPublic._chooseGate(0); } return said && t > said.t + 70; });
    fault(!said || !/curfew/.test(said.line || ""), "he spoke about " + (said && said.line)); fault(moved > 0.05, "he was put at the microphone, " + moved.toFixed(1) + " m"); const a1 = at(L.anger, said ? said.t + 60 : 0); fault(!(a1 < a0 - 0.2), "it did nothing: " + a0 + " to " + a1);
    return [W, L, { "he says": said && said.line + " [" + said.a + " / " + said.b + "]", "anger": a0 + " to " + a1 }];
  },
  /* more men, twice, once they are furious: they hold only when they are there */
  more() {
    const W = later(25), C = W.CBZ; C.presidency.emit("order", { key: "curfew", ok: true }); let n = 0, t1 = null, right = null, best = 0;
    const L = watch(W, 460, (t, m) => { const st = C.presidentPublic._state().prot; if (m && m.mood === "furious" && n < 3 && (t1 == null || t > t1 + 25)) { const r = C.presidentPublic.gateOrder("more"); if (r.ok) { n++; t1 = t; const lo = C.mob.lineOf(st.mob); if (n === 1) right = lo && lo.there; } } const lo = st.mob && C.mob.lineOf(st.mob); if (lo) best = Math.max(best, lo.there); return false; });
    fault(n < 2, "he could send for more men only " + n + " times"); fault(right > 0, right + " men stood there the moment he asked"); fault(L.breach != null && L.breach - L.hot < 260, "thirty more men lasted " + (L.breach - L.hot).toFixed(0) + " s");
    return [W, L, { "sent for": n + " times", "in the line at most": best, "ground lost": L.give + " m of 5.6" }];
  },
  /* he has them cleared: a calm crowd goes, and it is held against him */
  clear() {
    const W = world(45), C = W.CBZ; let t0 = null, done = null; const top0 = () => { const q = C.mob.get(C.presidentPublic.protests()[0].mob); return q.top; };
    W.run(20); const before = top0(); C.presidentPublic.gateOrder("push");
    const L = watch(W, 240, (t, m) => { if (t0 == null) t0 = t; const st = C.presidentPublic._state().prot; if (done == null && st.told && st.told.cleared) done = t; return done != null && t > done + 5; });
    const y = C.presidentPublic.why().filter((q) => q.key === "cleared")[0]; fault(done == null, "twelve men could not clear a calm crowd"); fault(!y || y.w < 0.4, "nobody holds it against him"); fault(L.breach != null, "they broke the gate");
    return [W, L, { "cleared after": done + " s", "remembered as": y && y.what + " (" + y.w + ")", "what they climbed to before": before }];
  },
  /* the same order against a furious avenue: they stand still and say so */
  stall() {
    const W = later(25), C = W.CBZ; C.presidency.emit("order", { key: "curfew", ok: true }); let t1 = null;
    const L = watch(W, 600, (t, m) => { if (t1 == null && m && m.anger > 0.8 && m.size > 40000) { const r = C.presidentPublic.gateOrder("push"); if (r.line !== null) t1 = t; } return t1 != null && t > t1 + 80; });
    const st = C.presidentPublic._state().prot; fault(st.told.cleared, "a dozen men drove sixty thousand furious people off the street"); fault(t1 == null, "the order was never given: this scene tested nothing"); fault(L.breach != null && L.breach < t1 + 40, "the gate was lost " + (L.breach - t1).toFixed(0) + " s after the order: this scene tested nothing"); fault(!st.told.stall, "nobody told him it does not work");
    return [W, L, { "ordered at": t1 + " s", "told him": W.said.filter((q) => /move them/.test(q.line)).map((q) => q.line).join(" ") }];
  },
  /* the one who speaks for them steps out in his own body, and goes back in with what he was told */
  leader() {
    const W = world(55), C = W.CBZ, PP = C.presidentPublic; W.run(30); const id = PP.protests()[0].mob, M = C.mob, L0 = PP.crowdLeader(); const n0 = M.get(id).agents, body = PP.crowdLeaderBody(), n1 = M.get(id).agents;
    fault(!L0 || !L0.name || !/sweeps|list|bailout|guns|gun|spy|surveillance|draft|war|memo|list/i.test(L0.what), "nobody speaks for them: " + JSON.stringify(L0)); fault(!body || body.name !== L0.name, "no body stepped out"); fault(n1 !== n0 - 1, "he is still in the crowd too: " + n0 + " and " + n1); fault(body && body._mob, "he still belongs to the crowd");
    if (body) { body.controlled = true; W.run(5); } const a0 = M.get(id).anger; PP.crowdLeaderTold("threat"); const a1 = M.get(id).anger; fault(!(a1 > a0 + 0.1), "a threat to him did not reach the crowd"); C.presidency.emit("meeting", { phase: "ended", id: "crowd", how: "detained" }); const y = PP.why().filter((q) => q.key === "leader")[0]; fault(!y, "they do not mind that he was taken");
    const back = PP.crowdLeaderBack(body), n2 = M.get(id).agents; fault(!back || n2 !== n0, "he did not go back in: " + n2 + " of " + n0); W.run(8); fault(!C.cityPeds.includes(body), "his body was thrown away on the way back");
    const L = watch(W, 20); return [W, L, { "speaks for them": L0 && L0.name + ", about " + L0.what + ": " + L0.ask + " [" + L0.give + "]", "after a threat": a0 + " to " + a1, "if he is taken": y && y.what }];
  },
};

const t0 = Date.now();
for (const k of Object.keys(SCENES)) {
  if (only && !only.includes(k)) continue;
  const b0 = bad, t1 = Date.now(); let r;
  console.log("\n" + k);
  try { r = SCENES[k](); } catch (e) { console.log("    FAULT  " + e.stack.split("\n").slice(0, 5).join(" < ")); bad++; continue; }
  const [W, L, more] = r;
  if (L.first == null) { console.log("    nobody came"); for (const n of W.crowd.news) console.log("      " + n.t + " s  " + n.h); if (W.errors.length) console.log("    errors " + [...new Set(W.errors)].slice(0, 6).join("\n      ")); continue; }
  console.log("    " + line({ "first people at": L.first + " s", "then": L.bornSouls + " people (" + L.bornBodies + " bodies), anger " + L.bornAt, "after 60 s": at(L.souls, L.first + 60) + ", anger " + at(L.anger, L.first + 60), "120 s": at(L.souls, L.first + 120) + ", anger " + at(L.anger, L.first + 120), "240 s": at(L.souls, L.first + 240) + ", anger " + at(L.anger, L.first + 240) }));
  console.log("    " + line({ "angriest": L.max, "furious from": L.hot == null ? "never" : L.hot + " s", "through the gate": L.breach == null ? "never" : L.breach + " s", "stages": L.stages.join(", "), "came into being on the lens": L.inView }));
  if (more) console.log("    " + line(more));
  if (V) for (const n of W.crowd.news) console.log("      " + n.t + " s  " + n.h);
  if (W.errors.length) { const u = [...new Set(W.errors)]; console.log("    errors " + W.errors.length + ": " + u.slice(0, 6).join("\n      ")); }
  console.log("    " + (bad > b0 ? "FAIL" : "ok") + "  " + ((Date.now() - t1) / 1000).toFixed(0) + " s");
}
console.log("\n" + (bad ? "FAIL: " + bad + " fault(s)" : "PASS") + "  (" + ((Date.now() - t0) / 1000).toFixed(0) + " s)");
process.exit(bad ? 1 : 0);
