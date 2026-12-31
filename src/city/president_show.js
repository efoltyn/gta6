/* ============================================================
   city/president_show.js   CBZ.presidentShow: "LOOK AT THIS, SIR."

   A crowd that has stood at his gate for two minutes and more is a line of
   heads over a hedge from any window of the West Wing. The Chief of Staff
   comes in and takes him to where it is seen: the balcony on the front of the
   house, a cut away, with a pair of field glasses. From there it is the whole
   avenue. They see him too. And there, with all of it in front of him, he is
   asked what he means to do about it (president_public.js threeWays: his own
   face at the racks, the Vice President's, or what they came for).

   Two crowds with a name each (city/standoff.js) are shown to him the same way: one on the left, one on the right, and the
   question is which of them he is with.

   Once a crowd. He can say "Not now"; then it is brought to him again when it
   has turned, as before (chiefSays).

     CBZ.presidentShow.tick(dt, ms)   president_public.js, while a crowd stands
     CBZ.presidentShow.start(true)    now, whatever the clock says (the look)
     CBZ.presidentShow.state()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.presidentShow) return;
  const SH = { ph: null, ped: null, lent: null, t: 0, i: 0, asked: null, tries: 0, at: -1e9, glass: 0, busy: false };
  const X = () => CBZ.presidentPublic && CBZ.presidentPublic._show, O = () => CBZ.presidentOffice;
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function now() { return (CBZ.now || 0) / 1000; }
  function say(l, secs) { if (SH.ped && !SH.ped.dead && CBZ.speech && CBZ.speech.say) safe(function () { return CBZ.speech.say(SH.ped, l, { secs: secs || 3.6, force: true, important: true }); }); }
  function thousand(n) { return n >= 1500 ? "About " + Math.round(n / 1000) + ",000 people" : Math.round(n / 100) * 100 + " people"; }

  /* WHERE HE STANDS TO SEE IT. The portico's columns stand seven metres before the balcony, two and a half metres left and right
     of its middle: set down two metres off it he looked at one of them, and through the glasses at nothing else (page, r76).
     Of all the places he can stand on it he gets the one from which it is open widest to BOTH sides of the crowd's middle: a
     fan of looks, eighteen degrees each way (an upright phone sees sixteen), and the middle five of it (the glasses see two)
     must all be open. That is his own place, behind the lectern, as long as the columns stand as they do. */
  const _hit = {};
  function crowdAt() { const x = X(), P = x && x.prot, m = P && P.mob && CBZ.mob && CBZ.mob.get ? safe(function () { return CBZ.mob.get(P.mob); }, null) : null; return m && m.centroid ? m.centroid : P ? P.at : null; }
  // of two crowds, the front rows of the one: they stand along the open road, the rest of them behind his own trees
  function front(k) { const P = X().prot, a = P.duel && CBZ.mob.get(P.mob), b = P.duel && P.rival && CBZ.mob.get(P.rival); if (!a || !b) return null; const c = (k === "rival" ? b : a).centroid, m = (k === "rival" ? a : b).centroid; return { x: c.x + (m.x - c.x) * 0.24, z: c.z + (m.z - c.z) * 0.24 }; }
  function open(x, y, z, q) {
    const a0 = Math.atan2(q.x - x, q.z - z); const shut = function (k) { const a = a0 + k * 0.035; return !!CBZ.rayColliders(x, y, z, Math.sin(a), 0, Math.cos(a), 24, _hit, { any: true }); };
    let l = 0, r = 0; if (shut(0)) return -1; while (l < 9 && !shut(-l - 1)) l++; while (r < 9 && !shut(r + 1)) r++; return Math.min(l, r) < 2 ? -1 : Math.min(l, r) * 3 + l + r;
  }
  function lookout(b) {
    const q = crowdAt(), o = O(); let best = null, bs = 0; if (q && CBZ.rayColliders) for (const dz of [1.05, 0.6, 0]) for (let i = 0; i <= 30; i++) { const dx = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.2, x = b.x + dx, z = b.z + dz; if (o && o.standableAt && !o.standableAt(x, z, b.y, 0.36)) continue; const n = open(x, b.y + 1.62, z, q) - Math.abs(dx) * 0.05; if (n > bs) { bs = n; best = { x: x, z: z }; } }
    return best || { x: b.x, z: b.z };
  }

  const two = function () { const S = CBZ.standoff; return S && S.on() && S.ways() ? S.names() : null; };
  function start(force) {
    const x = X(), o = O(), P = x && x.prot; if (!x || !o || !o.offer || !o.handOver || SH.ph || !P.active || !P.mob || P.breached) return false;
    const S = CBZ.presidentStaff; if (S && S.vacant && safe(function () { return S.vacant("chief"); })) return false;
    if (!force && (SH.asked === P.startT || now() - SH.at < 70 || SH.tries > 3)) return false;
    const a = safe(function () { return o.audit(); }, null); if (!a || !a.inOffice || a.aide) return false;
    SH.at = now(); SH.tries++; const who = S && S.person ? safe(function () { return S.person("chief"); }, null) : null;
    const ok = !!safe(function () { return o.offer({ now: true, id: "show:" + Math.floor(P.startT * 1000) + ":" + SH.tries, topic: "crowd", kind: "security", via: "aide", urgent: true, expires: 60, who: { name: (who && who.name) || "Chief of Staff", role: "chief" },
      line: "Look at this, sir. You can't see it from in here.", yes: { label: "Look", run: function () {} }, no: { label: "Reject", run: function () {} }, speak: ask }); });
    SH.wait = ok ? now() + 62 : 0; return ok;
  }
  function ask(ped, over) {
    const done = function (c) { SH.wait = 0; over(c); };
    const x = X(), UI = CBZ.campaignUI, P = x.prot; SH.asked = P.startT;
    if (!P.active || P.breached || P.duel && !two() || !UI || !UI.say) { done(null); return; }
    let pr = null; try { pr = UI.say(ped.name, "Look at this, sir. You can't see it from in here.", [{ id: "yes", label: "Look", dir: "left" }, { id: "no", label: "Reject", dir: "right" }], { actor: ped, cinematic: true, timeout: 16 }); } catch (e) { pr = null; }
    if (!pr || !pr.then) { done(null); return; }
    pr.then(function (c) {
      done(c);
      if (c !== "yes" || !P.active || P.breached || ped.dead) return;
      const h = O().handOver(ped); if (!h) return;
      SH.ped = ped; SH.lent = h.lent; SH.ph = "out"; SH.t = 0; SH.i = 0; SH.glass = 0; SH.busy = false;
      const b = CBZ.presidentPublic.balcony(); if (!b) { end(); return; }
      const at = SH.at0 = lookout(b); x.move(at.x, b.y + 0.02, at.z, 0);
    });
  }
  function put(p, q, y, face) {
    if (CBZ.presidentOffice.walkCancel) CBZ.presidentOffice.walkCancel(p);
    p.moveOrder = null; p.path = null; p.finalGoal = null; p.state = "idle"; p.speed = 0; p.controlled = true; p.pos.x = q.x; p.pos.z = q.z; if (p.target && p.target.set) p.target.set(q.x, 0, q.z);
    if (CBZ.cityFloorPed) safe(function () { CBZ.cityFloorPed(p, y); }); p.pos.y = y; if (p.group) p.group.rotation.y = face; if (CBZ.bodyTeleported) safe(function () { CBZ.bodyTeleported(p); });
  }
  function eyesOn(q, up) {                                           // his head goes to them; after that it is his
    const P = CBZ.player, C = CBZ.cam; if (!P || !C) return; const dx = q.x - P.pos.x, dz = q.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
    C.yaw = Math.atan2(dx, dz) + Math.PI; C.pitch = Math.atan2((P.pos.y || 0) + 1.6 - up, d); if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = Math.atan2(dx, dz);
  }
  function glasses(on) { const G = CBZ.hmBinoculars; if (G && G.active() !== on) safe(function () { G.toggle(on); }); SH.glass = on ? 9 : 0; }
  function end() {
    if (SH.glass > 0) glasses(false);
    const p = SH.ped, b = CBZ.presidentPublic.balcony(), P = CBZ.player && CBZ.player.pos;
    if (p && !p.dead) {
      // she goes in when he does, in the same cut; the way back to her desk is the one she takes every day
      if (b && (p.pos.y || 0) > b.y - 0.5 && Math.hypot(p.pos.x - b.x, p.pos.z - b.z) < 7 && p.pos.z > b.inside.z + 0.6) put(p, { x: b.inside.x + (P && Math.hypot(P.x - b.inside.x, P.z - b.inside.z) < 2 ? 1.5 : 0), z: b.inside.z - 0.5 }, b.inside.y, Math.PI);
      O().handBack(p, SH.lent);
    }
    SH.ped = null; SH.lent = null; SH.ph = null; SH.t = 0; SH.busy = false;
  }
  function decide(x) {
    const L = x.ways(), P = x.prot; SH.ph = "asked"; SH.t = 0; if (P.told) P.told.chief = true;
    x.threeWays(SH.ped, two() ? "They're both waiting to see what you do, sir. Do you want to back one of them?" : "They won't go home by themselves, sir. Somebody has to talk to them.", L, function (id) {
      SH.ph = "after"; SH.t = 0;
      // he said he would go: he is put down on the front step, and it is a hundred metres to the gate
      if (id === "out" && x.step) { const s = x.step(); if (s) setTimeout(function () { if (x.onBalcony(CBZ.player.pos)) x.move(s.x, s.y, s.z, 0); }, 2600); }
    });
  }
  function tick(dt, ms) {
    const x = X(); if (!x) return; const P = x.prot;
    if (!SH.ph) { if (ms && !P.duel && x.heavy() > 0.06 && ms.size >= 4000 && (ms.stage === "rally" || ms.stage === "confront") && !P.promised && !P.speech && !P.vpOut) start(false); return; }
    SH.t += dt; const Pp = CBZ.player, out = Pp && Pp.pos && x.onBalcony(Pp.pos);
    if (!SH.ped || SH.ped.dead || Pp.dead) { if (SH.glass > 0) glasses(false); SH.ph = null; SH.ped = null; return; }
    if (SH.ph === "out") {
      if (out) { const b = CBZ.presidentPublic.balcony(); const s = SH.at0 && SH.at0.x > b.x ? 1 : -1, h = Pp.pos; put(SH.ped, { x: h.x + s * 1.35, z: b.z + 0.45 }, b.y, 0); eyesOn(crowdAt() || P.at, 1.4); SH.ph = "there"; SH.t = 0; SH.i = 0; }
      else if (SH.t > 6) end();
      return;
    }
    if (!P.active || P.breached || !ms || ms.stage === "disperse" || !out) { end(); return; }
    if (SH.glass > 0 && (SH.glass -= dt) <= 0) glasses(false);
    if (SH.ph === "there") {
      if (SH.i === 0 && SH.t > 0.7 && two()) { SH.i = 1; say(two()[0].name + " on the left, sir. " + two()[1].name + " on the right.", 3.6); }
      if (SH.i === 0 && SH.t > 0.7) { SH.i = 1; say(thousand(ms.size) + ", sir. " + (ms.total > ms.size * 1.05 || x.heavy() < 0.9 ? "And they're still coming." : "They've filled the road."), 3.4); }
      if (SH.i === 1 && SH.t > 3.2) { SH.i = 2; P.mute *= 0.75; safe(function () { CBZ.mob.react("boo", P.mob); }); }
      if (SH.i === 2 && SH.t > 5) { SH.i = 3; say("They've seen you.", 2.2); }
      if (SH.i === 3 && SH.t > 7.4) { SH.i = 4; SH.ph = "take"; const UI = CBZ.campaignUI; let pr = null; try { pr = UI.say(SH.ped.name, "Take the glasses, sir.", [{ id: "yes", label: "Accept", dir: "left" }, { id: "no", label: "Reject", dir: "right" }], { actor: SH.ped, cinematic: true, timeout: 14 }); } catch (e) { pr = null; }
        if (!pr || !pr.then) { decide(x); return; }
        pr.then(function (c) { if (SH.ph !== "take") return; if (c === "yes") { SH.ph = "glass"; SH.t = 0; SH.i = 0; eyesOn(front("mob") || crowdAt() || P.at, 1.5); glasses(true); } else decide(x); }); }
    } else if (SH.ph === "glass") {
      const W = two(); if (W && SH.i === 0 && SH.t > 1.2) { SH.i = 1; say(CBZ.standoff.asks(W[0].id), 4.2); }
      if (W && SH.i === 1 && SH.t > 5.6) { SH.i = 2; const o = front("rival"); if (o) eyesOn(o, 1.5); say(CBZ.standoff.asks(W[1].id), 4.2); }
      if (W && SH.i === 2 && SH.t > 10.4) { SH.i = 3; glasses(false); decide(x); }
      if (W) return;
      if (SH.i === 0 && SH.t > 1.4) { SH.i = 1; say("The front ones have been there since the first hour. It's " + (P.why ? P.why.what : "you") + ".", 3.8); }
      if (SH.i === 1 && SH.t > 5.4) { SH.i = 2; say(ms.mood === "angry" || ms.mood === "furious" ? "See the ones in black? They didn't come to shout." : "They're only shouting. So far.", 3.4); }
      if (SH.i === 2 && SH.t > 9.4) { SH.i = 3; glasses(false); decide(x); }
    } else if (SH.ph === "after" && SH.t > 40) end();                  // (he stays out there by himself: she goes back to her desk)
  }
  CBZ.presidentShow = { lookout: function () { const b = CBZ.presidentPublic.balcony(); return b ? lookout(b) : null; }, tick: tick, start: start, end: end, state: function () { return { ph: SH.ph, wait: now() < (SH.wait || 0), i: SH.i, t: +SH.t.toFixed(1), tries: SH.tries, glass: SH.glass > 0, with: !!SH.ped }; }, reset: function () { SH.asked = null; SH.tries = 0; SH.at = -1e9; } };
})();
