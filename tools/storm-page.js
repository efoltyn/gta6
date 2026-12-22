/* tools/storm-page.js — THE CROWD IN THE HOUSE, STARTED AT THE BREACH. Evaluated in the page (Gang City, he is President), one scene a call,
   window.__up = the scene; every call steps the sim itself and gives numbers back. Nothing waits on the clock.
   Set by hand, and not what the pictures are about: the crowd is there and furious, the gate gives at once, the first ten stand before the doors, the doors after a push, the ways through
   the house are known, his men have put their guns down (they have not in `guards`).
     take     he is in the room nearest a door; picture: the lens over his shoulder at the first who stands before him
     asked    goes on from `take`: they have him, and the three words are on the screen
     plead / stop / resign   goes on from `asked`: he says it, and it runs on until they have answered him; the last line of `log` is what came of it
     step     goes on from there: on the step in front of everybody, the game's own lens
     after    twelve seconds later: he has been let go. Is he alive, who hit him, who is President
     kill     (a fresh page) the same, but people have died: he is in his office; picture as in take
     killed   goes on until it is over
     torches  (a fresh page) after dark: the crowd is furious and still outside; he stands behind the gate and looks at them. `torches`: how many carry one
     guards   (a fresh page) his men keep their guns; until it is over, however it ends
   Put "night-" before take, kill or guards and it is evening and dark. */
(async () => {
  const C = window.CBZ, P = C.player, name = window.__up || "take", night = /^night-/.test(name), scene = name.replace("night-", ""), DT = 1 / 20, T0 = performance.now();
  const PP = C.presidentPublic, ST = C.presStorm, H = ST._H, site = C.presidency.site(), S = site.security, D = S.doors, K = window.__stK || (window.__stK = { t: 0, hits: [], said: [], news: [] });
  if (!K.hook) {
    K.hook = true;
    const h = C.cityHurtPlayer; C.cityHurtPlayer = function (d, x, z, why, hs, by) { K.hits.push([+K.t.toFixed(1), Math.round(d), why, by ? (by.name || "?") + (by._stormer ? " (crowd, in)" : by._mob ? " (crowd)" : " (" + (by.job || by.kind || "") + ")") : null]); return h.apply(this, arguments); };
    if (C.speech && C.speech.phone) { const f = C.speech.phone; C.speech.phone = function (l) { K.said.push([Math.round(K.t), l]); return f.apply(this, arguments); }; }
    const O = C.presidentOffice; if (O && O.news) { const f = O.news; O.news = function (l) { K.news.push([Math.round(K.t), l]); return f.apply(this, arguments); }; }
  }
  const step = async (n) => { for (let i = 0; i < n; i++) { C.stepSim(DT); K.t += DT; if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (s, ok) => { for (let i = 0; i < s / DT; i++) { if (ok()) return true; await step(1); } return false; };
  const put = (q) => { P.pos.set(q.x, q.y, q.z); P.vy = 0; P.grounded = true; P.hp = P.maxHp || 100; if (C.playerChar) C.playerChar.group.position.copy(P.pos); };
  const lens = async (x, y, z, lx, ly, lz) => { const c = C.cineCam; if (!c || (C.cineBusy && C.cineBusy())) return; Object.assign(c, { active: true, rigid: null, snap: true, x, y, z, lx, ly, lz }); await step(2); };
  if (C.cineCam && C.cineCam.active && !(C.cineBusy && C.cineBusy())) C.cineCam.active = false;
  if (C.setFPS) C.setFPS(false);
  const out = { scene: name, NOT_REACHED: null }, d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  // the first of them who really stands before him: near, on his floor, nothing between
  const finder = () => C.cityPeds.filter((q) => q._stormIn && !q.dead && !(q.ko > 0) && Math.abs(q.pos.y - P.pos.y) < 1 && d2(q.pos, P.pos) < 7 && !(C.wallBetween && C.wallBetween(q.pos.x, q.pos.z, P.pos.x, P.pos.z, P.pos.y + 1.5))).sort((a, b) => d2(a.pos, P.pos) - d2(b.pos, P.pos))[0];
  try {
    if (/^(take|kill|guards)$/.test(scene)) {
      C.dayPhase(night ? 14.5 / 24 : 7 / 24); await step(4);              // (half past eight in the evening, or one o'clock)
      if (C.politics && C.politics.setApproval) C.politics.setApproval(25);
      PP.because(scene === "kill" ? "dead" : "curfew", scene === "kill" ? "the people shot at the gate" : "the curfew", scene === "kill" ? 1 : 0.5);
      PP._protestNow(9000); await step(20);                             // (a jump of the clock sends home whoever stood there)
      const m = PP.protests()[0]; if (!m) throw new Error("no crowd"); C.mob.setAnger(m.mob, 0.95); C.mob.temper(m.mob, { top: 0.95 });
      for (let i = 0; i < 60 && !ST.ready(true); i++);
      const len = (w) => w.reduce((a, q, i) => a + (i ? d2(q, w[i - 1]) : 0), 0), R = ST._rooms().filter((r) => r.way && r.spot), r = scene === "take" ? R.filter((q) => len(q.way) > 9).sort((a, b) => len(a.way) - len(b.way))[0] : R.find((q) => q.key === "ovaloffice") || R[0];
      out.room = r.key + ", " + len(r.way).toFixed(0) + " m from the door";
      // (his own beginning puts him at his desk a moment after the page is ready: put him there until he stays)
      out.putBack = -1; for (let i = 0; i < 12; i++) { if (d2(P.pos, r.spot) > 1.5 || Math.abs(P.pos.y - r.spot.y) > 1) { put(r.spot); out.putBack++; } await step(5); }
      if (scene !== "guards") { const L = C.protection._presidential().posts.map((p) => p.ped).concat((C.protection.detail("president").units || []).map((u) => u.ped)).filter((q) => q && !q.dead); for (const q of L) { q.armed = false; q.ammo = 0; if (C.syncActorWeapon) C.syncActorWeapon(q); } out.disarmed = L.length; }
      PP._stormGate(); if (!H.on) throw new Error("no storm"); for (const d of H.doors) d.need = 3;
      // the first of them are across the lawn already
      await step(30); for (const b of H.bands) if (b.st === "lawn") b.men.forEach((q, i) => { const d = b.door, x = d.x - d.nx * (7 + i) + d.nz * (i % 3 - 1), z = d.z - d.nz * (7 + i) - d.nx * (i % 3 - 1); q.pos.set(x, C.floorAt ? C.floorAt(x, z) : 0, z); });
      if (scene === "guards") { if (!(await until(150, () => H.how))) out.NOT_REACHED = "no end"; }
      else {
        if (!(await until(90, () => finder() || H.hold || H.how))) out.NOT_REACHED = "nobody came to him"; await step(5);
        const p = finder() || (H.hold && H.hold.a); out.finder = p ? p.name + ", " + d2(p.pos, P.pos).toFixed(1) + " m" : null;
        if (p) { const l = d2(p.pos, P.pos) || 1, ux = (p.pos.x - P.pos.x) / l, uz = (p.pos.z - P.pos.z) / l, y = P.pos.y + 1.75; let b = null; for (const s of [0.8, -0.8, 0.3]) { const x = P.pos.x - ux * 1.3 + uz * s, z = P.pos.z - uz * 1.3 - ux * s; if (!C.camClearDist || C.camClearDist(P.pos.x, y, P.pos.z, x, y, z, 0.2) > Math.hypot(1.3, s) - 0.05) { b = [x, z]; break; } } if (!b) b = [P.pos.x + uz * 0.4, P.pos.z - ux * 0.4]; await lens(b[0], y, b[1], p.pos.x, p.pos.y + 1.2, p.pos.z); }
      }
    } else if (scene === "torches") {
      C.dayPhase(15 / 24); await step(4); PP._protestNow(9000); await step(10); const G = S.gate, m = PP.protests()[0]; if (!m) throw new Error("no crowd");
      // (his own beginning puts him at his desk a moment after the page is ready: put him there until he stays)
      const spot = { x: G.x - 5, y: 0, z: G.z - 9 }; out.putBack = -1; for (let i = 0; i < 12; i++) { if (d2(P.pos, spot) > 1.5 || P.pos.y > 1) { put(spot); out.putBack++; } await step(8); }
      C.cam.yaw = Math.atan2(P.pos.x - (G.x + 2), P.pos.z - (G.z + 14)); C.cam.pitch = 0.14;
      for (let i = 0; i < 6; i++) { C.mob.setAnger(m.mob, 0.93); C.mob.temper(m.mob, { top: 0.93 }); P.hp = P.maxHp || 100; if (d2(P.pos, spot) > 1.5) { put(spot); out.putBack++; } await step(30); }
      const A = C.mob._agents(); let n = 0; for (let i = 0; i < A.hi; i++) if (A.amob[i] >= 0 && A.arole[i] === 9) n++; out.torches = n; const L = C.city.arena._lightCandidates || []; out.lights = L.filter((l) => l.ref && l.ref.broken === false && Math.hypot(l.x - P.pos.x, l.z - P.pos.z) < 60).length;
    } else if (scene === "asked") {
      const D = () => ST.words && ST.words();
      if (!(await until(90, () => D() || H.how))) out.NOT_REACHED = "nobody asked him"; await step(16); out.words = D() && D().name + ": " + D().set.map((c) => c.label).join(", ");
    } else if (/^(plead|stop|resign)$/.test(scene)) {
      const w = ST.words && ST.words(), q = w && w.set.find((c) => c.id === "storm-" + scene); const n = ST.house().log.length; if (q) q.fn(); else out.NOT_REACHED = "that word was not offered"; if (q && !(await until(15, () => (ST.house().log || []).length > n))) out.NOT_REACHED = "nobody answered him"; await step(16);
    } else if (scene === "step") { if (!(await until(90, () => H.phase === "out" || H.how))) out.NOT_REACHED = "not on the step"; await step(40); out.lens = ST._shot && ST._shot(); }
    else if (scene === "killed") { if (!(await until(90, () => H.how))) out.NOT_REACHED = "no end"; await step(20); }
    else if (scene === "after") { await until(20, () => H.how); await step(240); const d = Object.values(D).sort((a, b) => d2(a, P.pos) - d2(b, P.pos))[0]; if (!P.dead) { C.cam.yaw = Math.atan2(P.pos.x - d.x, P.pos.z - d.z); C.cam.pitch = 0.12; await step(6); } }
    else throw new Error("no such scene");
  } catch (e) { out.NOT_REACHED = String(e && e.message || e); out.stack = String(e && e.stack || "").split("\n").slice(0, 4); }
  const cur = C.presidency.current(), hs = ST.house();
  Object.assign(out, { alive: !P.dead, hp: Math.round(P.hp), president: cur && cur.name, how: H.how, held: !!H.hold, known: H.known, log: hs && hs.log, bands: hs && hs.bands, killed: H.killed, guards: H.guards, hits: K.hits.slice(-12), radio: K.said.slice(-8), news: K.news.slice(-8), hour: C.citySunHour ? +C.citySunHour().toFixed(1) : null, night: +(C.nightAmount || 0).toFixed(2), t: Math.round(K.t), took: ((performance.now() - T0) / 1000).toFixed(1) + " s" });
  return out;
})()
