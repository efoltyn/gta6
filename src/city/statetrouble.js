/* ============================================================
   city/statetrouble.js — THE EVENING ANOTHER PRESIDENT COMES TO DINNER, AND SOMEBODY DOES NOT WANT IT.

   Three things, each out of somebody's own reasons; most evenings have none or one.
     the street     people who do not want him in this house stand at your gate before he does. How likely: how little he
                    or you are liked, and whether he rules by force. It is the same crowd as any other
                    (city/president_public.js): a microphone, a spokesman, your own people coming to meet them. What they
                    want can be given: "Send him home." An angry crowd in the road stops his cars (city/statevisit.js).
     the gardener   a man works on the lawn at seven in the evening. When your guest stands on the steps he comes over, and
                    he has a gun. The country your guest is afraid of has paid him. Your detail sees the gun when it is out;
                    you can see him before that, and one of your men says so.
     your deputy    your Vice President has met your guest behind your back. The guest lets it slip, or not; you can ask
                    him, and the next morning the Vice President rings.
   Cost: a look twice a second while a visit is on (city/statevisit.js calls it).
   PUBLIC  CBZ.stateTrouble = { begin(V), look(V, s), over(), plan(cid), force(name), vp(cid), askedVp(cid), state() }
   LOAD    after city/statevisit.js, city/statetalk.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.stateTrouble) return;
  const g = CBZ.game || (CBZ.game = {}); let T = null, FORCE = null;
  function I() { return CBZ.stateVisit && CBZ.stateVisit._in; }
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function HS() { return CBZ.headsOfState; }
  function seat() { const h = CBZ.presidency && CBZ.presidency.seat ? safe(function () { return CBZ.presidency.seat(); }, null) : null; return h && h.id ? h : null; }
  function rel(a, b) { return CBZ.relations && CBZ.relations.get ? safe(function () { return +CBZ.relations.get(a, b); }, 0) : 0; }
  function hash(s) { return HS()._hash ? HS()._hash(s) : 7; }
  function day() { return CBZ.dayCount ? CBZ.dayCount() | 0 : CBZ.worldDay ? CBZ.worldDay() | 0 : 0; }
  function later(n, o) { o.day = day() + n; I().book().next.push(o); }
  function vpRec() { const S = CBZ.presidentStaff, P = CBZ.presidentMeet, r = P && P.who ? safe(function () { return P.who("vp"); }, null) : null; return r && r.name && !(S && S.vacant && safe(function () { return S.vacant("vp"); }, false)) ? r : null; }
  function vpLoyal() { const M = CBZ.presidentMeet, v = M && M._like ? safe(function () { return +M._like("vp"); }, null) : null; return v == null ? 60 : v; }

  // what there is this evening, out of who he is and what day it is: the same answer however often you ask
  function plan(cid) {
    const h = HS().of(cid), R = seat(); if (!h || !R) return {}; const z = hash("trouble:" + h.sid + ":" + day()), a = (z % 1000) / 1000, b = ((z >>> 10) % 1000) / 1000, c = ((z >>> 20) % 1000) / 1000, ap = R.rec && R.rec.approval != null ? +R.rec.approval : 50, l = vpLoyal();
    const street = 0.12 + (h.uniform ? 0.35 : 0) + Math.max(0, -rel(R.id, cid)) * 0.006 + Math.max(0, 50 - ap) * 0.008;
    return { street: a < street, gun: b < 0.2 && !!CBZ.stateTalk, vp: !!vpRec() && c < (l < 40 ? 0.75 : l < 60 ? 0.35 : 0.08) };
  }
  function begin(V) { const p = FORCE || plan(V.cid); FORCE = null; T = { cid: V.cid, h: V.head, street: !!p.street, gun: !!p.gun, vp: !!p.vp, man: null, st: null, t: 0, tries: 0 }; }
  function over() { const m = T && T.man; if (m && !m.dead && T.st !== "drawn" && I()) I().unpost(m); T = T && T.man && T.st === "drawn" ? T : null; if (T) T.done = true; }

  // ---- the street ------------------------------------------------------------------------------------------------------
  function street(V) { const P = CBZ.presidentPublic, h = T.h; T.street = false; if (P && P.protest) T.crowd = safe(function () { return P.protest(5, "the visit of " + h.display, "visit", h.uniform ? 0.6 : 0.45); }, false); if (T.crowd) I().tell("There are people at the gate, sir. They don't want " + h.display + " in this house."); }

  // ---- the gardener ----------------------------------------------------------------------------------------------------
  function hire(V) {
    const d = I().door(); if (!d || !CBZ.cityPostNpc) return; // from round the corner of the house, or he stood on the lawn before you looked (protection.js offstage: a hundred metres off in the open, or behind walls)
    const Pr = CBZ.protection, off = function (q) { return Pr && Pr.offstage ? !!safe(function () { return Pr.offstage(q.x, q.z, 0, false); }, false) : I().unseen(q.x, q.z, 0); }, L = [[36, 12], [-36, 12], [40, -30], [-40, -30], [46, -48], [-46, -48], [30, -56], [-30, -56]]; for (let i = 0; i < L.length; i++) { const q = { x: d.x + L[i][0], z: d.z + L[i][1] }; if (!off(q)) continue;
      const m = safe(function () { return CBZ.cityPostNpc(q.x, q.z, { archetype: "resident", job: "groundskeeper", armed: false, aggr: 0.1, hp: 110, face: Math.atan2(q.x - d.x, q.z - d.z), allowVisibleSpawn: true, src: "statetrouble:gardener" }); }, null); if (!m) continue; m.controlled = true; m._iOnly = true; T.man = m; T.st = "waits"; const O = CBZ.presidentOffice, w = { x: d.x + (L[i][0] > 0 ? 36 : -36), y: 0, z: d.z + 12 }; if (i > 1 && O && O.walkHouse) O.walkHouse(m, w, { tag: "statetrouble", done: function () { if (m.group && T && T.st === "waits") m.group.rotation.y = L[i][0] > 0 ? Math.PI / 2 : -Math.PI / 2; } }); return; }
    if (++T.tries > 40) T.gun = false;
  }
  function guardNear(p) { let b = null, bd = 60; const L = CBZ.cityPeds || []; for (let i = 0; i < L.length; i++) { const q = L[i]; if (!q || q.dead || q.ko > 0 || !q.pos || !(q._protUnit || q._protRole)) continue; const d = I().hyp(q.pos, p); if (d < bd) { bd = d; b = q; } } return b; }
  /* EVERYBODY ON DUTY IS TOLD WHO IT IS, for as long as he has the gun out. Your own detail looks sixty metres round YOU
     (city/protection.js scanThreats); if you are at your desk, or never came down, your guest died on your steps and the
     men twenty metres away had not been told of anybody. */
  function shout(m) { if (CBZ.protection && CBZ.protection.alarm) safe(function () { CBZ.protection.alarm(m.pos.x, m.pos.z, "armed attacker", m); }); }
  function draw(V) {
    const m = T.man, p = V.ped; T.st = "drawn"; T.t = 0; m._iOnly = false; m.controlled = false; m.staffPost = null; m.path = null; m.moveOrder = null; m.pause = 0; m.armed = true; m.weapon = "Pistol"; if (CBZ.syncActorWeapon) safe(function () { CBZ.syncActorWeapon(m); }); m.ammo = Math.max(m.ammo || 0, 24); m.aggr = 0.98; m.organization = "cell"; m._campaignTarget = true; m.rage = p; m.state = "fight";      // (a cell's man with a gun out: city/protection.js scanThreats knows him)
    I().speak(m, "This is for my brother!", 2.4); shout(m);
    // and he runs for the door; so does whoever came with him
    T.hp = p.hp; V.hold9 = true; const hall = I().hall(), d = I().door(), to = hall ? { x: hall.x, y: 0.14, z: hall.z } : { x: d.x, y: 0.3, z: d.z - 9 }; [p, V.partner].forEach(function (q) { if (q && !q.dead) { const O = CBZ.presidentOffice; if (O && O.walkHouse) O.walkHouse(q, to, { speed: 4.1, tag: "statevisit", done: function () {} }); } }); I().speak(p, HS().say(V.cid, "shot"), 2);
  }
  function gun(V, s) {
    const m = T.man, p = V.ped; if (!m) { if (V.phase === "ready" || V.phase === "coming") hire(V); return; } T.t += s;
    const down = m.dead || m.ko > 0 || !!(CBZ.custody && CBZ.custody.holds && safe(function () { return CBZ.custody.holds(m); }, false)) || m.restraint;
    if (T.st !== "drawn") {
      if (down) { T.st = "caught"; T.gun = false; I().tell("The man on the lawn had a gun on him, sir."); if (CBZ.stateTalk) later(1, { k: "gunman", cid: V.cid, x: T.x || null, how: "before" }); HS().feel(V.cid, 10, "saved"); return; }
      if (T.st === "waits" && V.phase === "greet" && V.stands) { T.st = "walks"; T.t = 0; const d = I().door(), sd = m.pos.x > d.x ? 1 : -1, O = CBZ.presidentOffice, at = { x: d.x + sd * 12, y: 0, z: d.z + 1.5 }; T.x = CBZ.stateTalk && CBZ.stateTalk.rival ? CBZ.stateTalk.rival(V.cid) : null; if (!O || !O.walkHouse || O.walkHouse(m, at, { tag: "statetrouble", done: function () { T && (T.near = true); } }) === false) T.near = true; }
      else if (T.st === "walks") { if (T.t > 5 && !T.said) { T.said = true; const q = guardNear(V.ped.pos); if (q) I().speak(q, "Who is that on the lawn?", 2.6); }
        if (V.phase !== "greet") { T.st = "waits"; T.near = false; T.gun = false; I().unpost(m); T.man = null; }        // (too late: he is in the house)
        else if (T.near || I().hyp(m.pos, p.pos) < 13 || T.t > 40) draw(V); }
      return;
    }
    const hurt = p && !p.dead && T.hp != null && p.hp < T.hp - 25; if (p && p.dead) { if (!T.told9) { T.told9 = true; if (CBZ.stateTalk) later(1, { k: "gunman", cid: V.cid, x: T.x || null, how: "dead" }); } return; }
    if (!down && T.t < 75) { shout(m); if (m.rage !== p && !m.rage) m.rage = p; return; }
    // it is over, and he is alive
    T.gun = false; T.st = "over"; if (!down) { m.rage = null; m.state = "flee"; } if (CBZ.stateTalk) later(1, { k: "gunman", cid: V.cid, x: T.x || null, how: "alive" }); I().news("Shots on the President's lawn", T.h.name + " is alive"); HS().feel(V.cid, hurt ? -4 : 12, "saved"); V.hold9 = false;
    if (hurt) { I().speak(p, HS().say(V.cid, "storm")); I().leave("shot"); } else { I().speak(p, HS().say(V.cid, "missed")); V.met = true; V.fin = 4; if (V.phase === "greet") V.t = 0; }
  }

  // ---- your deputy -----------------------------------------------------------------------------------------------------
  // the line he lets slip after your first no or half (city/statetalk.js), and what he says if you ask
  function vp(cid) { const r = T && T.cid === cid && T.vp && !T.vpAsked ? vpRec() : null; return r ? { name: r.name, slip: HS().say(cid, "vpslip", { vp: r.name }) } : null; }
  function askedVp(cid) { const r = vpRec(); if (!r || !T) return ""; T.vpAsked = true; later(1, { k: "vp", cid: cid, name: r.name }); return HS().say(cid, "vptell", { vp: r.name, o: r.gender === "f" ? "She" : "He" }); }

  function look(V, s) { if (!T || T.cid !== V.cid || !I()) return; if (T.street && V.phase === "ready" && V.t > 3) street(V); if (T.gun) gun(V, s); }
  CBZ.stateTrouble = { begin: begin, look: look, over: over, plan: plan, vp: vp, askedVp: askedVp, force: function (n) { FORCE = { street: n === "street", gun: n === "gun", vp: n === "vp" }; return FORCE; }, vpRec: vpRec,
    state: function () { return T ? { street: !!T.crowd, gun: T.gun, st: T.st, t: +T.t.toFixed(1), vp: T.vp, man: T.man ? { x: Math.round(T.man.pos.x), z: Math.round(T.man.pos.z), dead: !!T.man.dead } : null, from: T.x || null } : null; }, _man: function () { return T && T.man; } };
})();
