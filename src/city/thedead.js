/* ============================================================
   city/thedead.js: A BODY IS SOMEWHERE, AND SOMEBODY FINDS IT OR NOBODY DOES.
   (Gang City, Frontier)

   The hands take the dead like anybody who lies there (systems/verbs.js: drag,
   carry, throw; what the thumb offers is city/restrain.js). Where he is put is
   what this file knows:

     a boot        city/cartrunk.js, its lid shut. In the bed of a pickup he lies
                   for everybody to see
     a dumpster    its lid goes up, he goes in, it comes down again (dumpsters,
                   below: the city's own, world/street_furniture.js, and a
                   Frontier town's, frontier/street.js)
     the water     he floats for a while, then he goes under (world/water_float.js)

   WHOEVER SEES HIM, with his own eyes in the light there is, stops, says so, walks
   off a few steps and rings the police, or keeps his mouth shut as that street does
   (city/brain_city.js finder). An officer has him on the radio at once. Then a car
   comes to the place (city/police.js cityPoliceCall), and only then an ambulance
   (city/morgue.js asks known()): it used to know of every death in the city by
   itself. Nobody comes by: after four minutes somebody has.
   A dumpster is looked into the next day, by whoever has something to throw away.

   SEEN WITH HIM you are seen with him: the crime is the street's own, "corpse"
   (city/wanted.js), with whoever saw it, every few seconds of it.

   He is asked for at home either way (city/missed.js).

     CBZ.theDead
       lies(p)        he lies there to be seen: not in a shut boot, not in a dumpster,
                      not under water, not in somebody's hands
       known(p)       somebody has told the police, or was bound to by now
       tell(p, by)    the police know of him now
       at(pos)        the dumpster within reach | null      put(p, d)   into it
       out(p)         and out of it, onto the ground before it
     CBZ.dumpsters   add({ root, x, y, z, ry, lift })   near(x, z, r)   open(d, on)
   ============================================================ */
(function () {
  "use strict";
  const C = window.CBZ, THREE = window.THREE;
  if (!C || !THREE || !C.onUpdate || C.theDead) return;
  const g = C.game, hyp = Math.hypot, safe = (f, d) => { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const day = () => (C.dayTime ? C.dayTime() : (g.elapsed || 0) / 1200), econ = () => !!(C.economyMode && C.economyMode()) && g.state === "playing";
  const PA = () => (C.city && C.city.playerActor) || null, say = (p, t) => { if (C.citySay && p && !p.dead) safe(() => C.citySay(p, t, null, { secs: 3, force: true })); };

  /* ---- THE DUMPSTERS ------------------------------------------------------ */
  const REACH = 2.3, TOP = 1.3, OWN = [];
  let LG = null; const UP = [];                              // the lids that are up (a pair for each one that stands open)
  function inScene(o) { for (; o; o = o.parent) if (o === C.scene || o.isScene) return true; return false; }
  function prune() {
    for (let i = OWN.length - 1; i >= 0; i--) if (OWN[i].root && !inScene(OWN[i].root)) {
      const d = OWN[i]; OWN.splice(i, 1); d.gone = true;                    // (his town has been let go of: so has he)
      for (const p of d.in || []) { p.collected = true; p._hid = null; }
    }
  }
  function lidMesh(d) {                                      // a Frontier town's: one mesh for the two, shut
    if (!LG) LG = { both: C.dumpsterLids && C.dumpsterLids(), l: C.dumpsterLids && C.dumpsterLids(-1), r: C.dumpsterLids && C.dumpsterLids(1) };
    if (!LG.both || !C.detailKit) return;
    const m = d.mesh = new THREE.Mesh(LG.both, C.detailKit.litMaterial()); m.name = "dumpster lids"; m.position.set(d.x, d.y + d.lift, d.z); m.rotation.y = d.ry;
    const q = d.root; m.applyMatrix4(new THREE.Matrix4().copy(q.matrixWorld).invert()); q.add(m); m.updateMatrix(); m.matrixAutoUpdate = false;
  }
  const DS = C.dumpsters = {
    all: OWN,
    add(o) { prune(); const d = { root: o.root || C.scene, x: o.x, y: o.y || 0, z: o.z, ry: o.ry || 0, lift: o.lift || 0, in: [] }; OWN.push(d); if (d.root) { d.root.updateWorldMatrix(true, false); safe(() => lidMesh(d)); } return d; },
    near(x, z, r) {
      let best = null, bd = r || REACH; prune();
      for (const d of OWN) { const q = hyp(d.x - x, d.z - z); if (q < bd) { bd = q; best = d; } }
      const DK = C.detailKit; if (DK && DK.instancesNear) for (const e of DK.instancesNear(x, z, bd, DUMP)) if (e.d < bd) { bd = e.d; best = e.item._d || (e.item._d = { root: null, x: e.item.x, y: e.item.y, z: e.item.z, ry: e.item.ry, lift: 0, in: [], item: e.item }); }
      return best;
    },
    // up (1) or down (0): `k` how far, 0..1. The shut pair is taken out of the picture while they are up
    open(d, k) {
      let u = UP.find((q) => q.d === d);
      if (!u) {
        if (!(k > 0)) return; if (!LG) LG = { both: null, l: C.dumpsterLids && C.dumpsterLids(-1), r: C.dumpsterLids && C.dumpsterLids(1) }; if (!LG.l) LG.l = C.dumpsterLids && C.dumpsterLids(-1); if (!LG.r) LG.r = C.dumpsterLids && C.dumpsterLids(1);
        u = UP.find((q) => !q.d);
        if (!u) { u = { g: new THREE.Group(), d: null }; for (const s of [-1, 1]) { const m = new THREE.Mesh(s < 0 ? LG.l : LG.r, C.detailKit ? C.detailKit.litMaterial() : new THREE.MeshLambertMaterial({ vertexColors: true })); m.position.set(s * 0.47, TOP, -0.6); u.g.add(m); } UP.push(u); }
        u.d = d; C.scene.add(u.g); u.g.position.set(d.x, d.y + d.lift, d.z); u.g.rotation.y = d.ry; shut(d, false);
      }
      if (!(k > 0)) { C.scene.remove(u.g); u.d = null; shut(d, true); return; }
      const e = k * k * (3 - 2 * k); u.g.children[0].rotation.x = u.g.children[1].rotation.x = -1.95 * e; u.g.children[1].rotation.x *= 0.96;
    },
  };
  const DUMP = { dumpster: 1 }, LID = { dumplid: 1 };
  function shut(d, on) {
    if (d.mesh) { d.mesh.visible = on; return; }
    const DK = C.detailKit; if (!DK || !DK.instancesNear) return;
    if (!d.lid) { const e = DK.instancesNear(d.x, d.z, 0.3, LID)[0]; if (!e) return; d.lid = e; }
    DK.showInstance(d.lid.batch, d.lid.i, on);
  }
  // what a body hangs from in there: its own frame, where the dumpster stands
  function frame(d) { if (!d.f) { d.f = new THREE.Group(); d.f.name = "in the dumpster"; d.f.position.set(d.x, d.y, d.z); d.f.rotation.y = d.ry; } if (!d.f.parent) C.scene.add(d.f); d.f.updateWorldMatrix(true, false); return d.f; }

  /* ---- IN: over the rim off your shoulder, as into a boot (city/cartrunk.js) --- */
  const JOBS = [], BOX = { halfX: 0.86, depth: 0.82, floorY: 0.34, zc: -0.12, cap: 1 };
  function at(pos) { if (!pos) return null; const d = DS.near(pos.x, pos.z, REACH); return d && Math.abs((pos.y || 0) - d.y) < 1.2 && !d.job && d.in.length < 2 ? d : null; }
  function put(p, d) {
    if (!p || !p.dead || !d || d.job || !C.npcLife || !C.carTrunk || !C.carTrunk.lieIn) return false;
    d.job = { d, p, ph: "up", t: 0 }; JOBS.push(d.job); return true;
  }
  function heave(j) {
    const p = j.p, d = j.d, f = frame(d), S = C.verbs && C.verbs.sessionOf ? C.verbs.sessionOf(p) : null;
    p.group.updateWorldMatrix(true, false); const from = f.worldToLocal(new THREE.Vector3().setFromMatrixPosition(p.group.matrixWorld));
    if (S && S.cancel) safe(S.cancel); if (C.rigEase) C.rigEase(p.char, p.group);
    if (C.bodyFall) C.bodyFall.clear(p);
    const a = C.carTrunk.lieIn(BOX, 0, p.char); a.z += d.in.length ? 0.1 : 0; a.y += d.in.length * 0.24;
    p._seatHold = true; if (!safe(() => C.npcLife.attach(p, f, Object.assign({}, a, { x: from.x, y: from.y, z: from.z })), false)) return false;
    p._lieT = 0; p.char.lying = { back: false, fold: true, vary: 0.7, phase: day() * 97 % 6.28, tight: true }; p.char.handsUp = false; p.group.visible = true; p.controlled = true; if (C.animChar) C.animChar(p.char, 0, 1e-4);      // (this frame is drawn)
    j.from = from; j.to = a; d.in.push(p); p._hid = { d, at: day(), open: true }; return true;
  }
  // and out: up over the rim, and let go of before it
  function out(p) {
    const h = p && p._hid, r = p && p._npcAttached; if (!h || h.d.job) return false; if (!r || !r.anchor) return free(p);
    const a = r.anchor; DS.open(h.d, 1); p.group.visible = true; h.open = true; JOBS.push(h.d.job = { d: h.d, p, ph: "lift", t: 0, from: { x: a.x, y: a.y, z: a.z }, to: { x: a.x, y: 1.5, z: a.z + 1.25 } }); return true;
  }
  function free(p) {
    const h = p && p._hid; if (!h) return false; const d = h.d, k = d.in.indexOf(p); if (k >= 0) d.in.splice(k, 1); p._hid = null; p._seatHold = undefined;
    const wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3(); p.group.updateWorldMatrix(true, false); p.group.matrixWorld.decompose(wp, wq, ws);
    if (C.npcLife && C.npcLife.detach) safe(() => C.npcLife.detach(p, { state: "dead" }));
    if (!d.in.length) DS.open(d, 0); const s = Math.sin(d.ry), c = Math.cos(d.ry); p.group.scale.setScalar(1); p.group.visible = true; p.group.quaternion.copy(wq); p.group.position.copy(wp); if (p.pos !== p.group.position) p.pos.copy(p.group.position);
    const took = safe(() => C.ragdollTake(p, { vx: s * 0.6, vy: 0, vz: c * 0.6 }), false); p.char.lying = null;
    if (!took && C.bodyFall) { p.group.rotation.set(0, p.group.rotation.y, 0); p.group.position.y = d.y; if (C.bodyFall.start(p, { dead: true, hold: true, force: 0, alreadyLying: true })) C.bodyFall.tick(p, 1e-4); }
    return true;
  }
  function tickJobs(dt) {
    for (let i = JOBS.length - 1; i >= 0; i--) {
      const j = JOBS[i], d = j.d, p = j.p; j.t += dt;
      if (d.gone || p.culled) { DS.open(d, 0); d.job = null; JOBS.splice(i, 1); continue; }
      if (j.ph === "up") {
        const S = C.verbs && C.verbs.sessionOf ? C.verbs.sessionOf(p) : null; DS.open(d, Math.min(1, j.t / 0.4));
        if (j.t >= 0.4) { j.t = 0; if (!S || S.tFree || !heave(j)) j.ph = "down"; else { j.ph = "in"; if (C.sfxAt) safe(() => C.sfxAt("whoosh", d.x, d.z, { volume: 0.4 })); } }
      } else if (j.ph === "in") {
        const rec = p._npcAttached, u = Math.min(1, j.t / 0.5), e = u * u * (3 - 2 * u); if (!rec) { j.ph = "down"; j.t = 0; continue; }
        rec.anchor.x = j.from.x + (j.to.x - j.from.x) * e; rec.anchor.z = j.from.z + (j.to.z - j.from.z) * e; rec.anchor.y = j.from.y + (j.to.y - j.from.y) * e * e + Math.sin(Math.PI * u) * 0.35;
        if (u >= 1) { if (C.sfxAt) safe(() => C.sfxAt("hit", d.x, d.z, { volume: 0.5 })); j.ph = "lie"; j.t = 0; }
      } else if (j.ph === "lift") {
        const rec = p._npcAttached, u = Math.min(1, j.t / 0.8), e = u * u * (3 - 2 * u), f = Math.min(1, u * 1.7), z = Math.max(0, (u - 0.4) / 0.6); if (rec) { rec.anchor.x = j.from.x; rec.anchor.y = j.from.y + (j.to.y - j.from.y) * f * f * (3 - 2 * f); rec.anchor.z = j.from.z + (j.to.z - j.from.z) * z * z * (3 - 2 * z); }
        if (u >= 1 || !rec) { d.job = null; JOBS.splice(i, 1); free(p); }
      } else if (j.ph === "lie") { if (j.t > 0.55) { j.ph = "down"; j.t = 0; } }
      else { DS.open(d, Math.max(0, 1 - j.t / 0.32)); if (j.t >= 0.32) { if (p._hid) { p._hid.open = false; p.group.visible = false; } if (C.sfxAt) safe(() => C.sfxAt("door_close", d.x, d.z, { volume: 0.5 })); d.job = null; JOBS.splice(i, 1); } }
    }
  }

  /* ---- WHERE HE IS --------------------------------------------------------- */
  const under = (p) => !!C.waterSubmergence && C.waterSubmergence(p.pos.x, (p.pos.y || 0) + 0.35, p.pos.z) > 0.5;
  const inHands = (p) => !!(p._phys && p._phys.heldBy) || !!(C.verbs && C.verbs.sessionOf && C.verbs.sessionOf(p));
  function lies(p) {
    if (!p || !p.dead || p.culled || p.collected || !p.pos || inHands(p)) return false;
    if (p._hid) return !!p._hid.open && !p._hid.d.job;
    if (p._inTrunk) { const T = C.carTrunk && C.carTrunk.of(p._inTrunk); return !!T && T.kind === "bed" || !!C.carTrunk && C.carTrunk.openT(p._inTrunk) > 0.3; }
    return !under(p);
  }
  const FOUND_BY_NOW = 240, age = (p) => (g.elapsed || 0) - (p._morgueDeathAt == null ? g.elapsed || 0 : p._morgueDeathAt);
  function known(p) { return !!p._found || !!p._copSecured || !p.dead || age(p) > FOUND_BY_NOW && !p._hid && !p._inTrunk; }

  /* ---- AND WHO FINDS HIM --------------------------------------------------- */
  const LINES = ["Oh God. Is he dead?", "There's somebody lying there. Hey! Hey, are you all right?", "Jesus. There's a body here.", "Somebody help! There's a dead man here!"];
  const LINES_F = ["Oh God. Is she dead?", "There's somebody lying there. Hey! Hey, are you all right?", "Jesus. There's a body here.", "Somebody help! There's a dead woman here!"];
  const PHONE = ["There's a body here. No, I don't know who. Please hurry.", "Police? Somebody is dead here. In the street.", "You have to send somebody. No, not breathing. There's so much blood."];
  const BIN = ["What is that smell? Oh no. Oh no, no.", "There's a hand in there. There's somebody in there!"];
  const hash = (a, b, s) => (C.hash01 ? C.hash01(a, b, s) : 0.5), pick = (L, p, s) => L[Math.floor(hash(p.pos.x + s, p.pos.z, 0xb0d) * L.length) % L.length];
  function tell(p, by, x, z) {
    if (!p || p._found) return; p._found = g.elapsed || 1;
    const call = C.cityPoliceCall ? safe(() => C.cityPoliceCall({ x: x != null ? x : p.pos.x, z: z != null ? z : p.pos.z, body: p }), null) : null;
    const s = (C.morgueScenes || []).find((q) => q.bodies.indexOf(p) >= 0); if (s) s.seen = true;
    H.last = { name: p.name, by: by && (by.name || by.kind) || "", call: !!call, at: g.elapsed };
  }
  const eyes = (q) => q && !q.dead && !q.isPlayer && !q.player && !(q.ko > 0) && !q.culled && !q._parked && !q._dormant && !q.child && !q.inCar && !q._npcAttached && !q.controlled && !q.rage && !q.surrender && !q.companion && !q.recruited && !q.restraint && !q.reportState && !q.gang && q.group && q.group.visible !== false && q.state !== "flee" && q.pos;
  function finder(p, r) {
    const b = C.brain && C.brain.perception; if (!b || !b.seesPoint) return null; let best = null, bd = r;
    const look = (L, cop) => { if (L) for (const q of L) { if (!(cop ? q && !q.dead && !(q.ko > 0) && q.pos && !q.curTarget && !q.npcTarget : eyes(q)) || q === p) continue; const d = hyp(q.pos.x - p.pos.x, q.pos.z - p.pos.z); if (d >= bd || Math.abs((q.pos.y || 0) - (p.pos.y || 0)) > 3 || !cop && p._shy && p._shy.indexOf(q) >= 0) continue; if (!safe(() => b.seesPoint(q, p.pos.x, p.pos.y || 0, p.pos.z, { range: r, targetY: 0.35 }), false)) continue; bd = d; best = q; } };
    look((C.cityPedsNear && C.cityPedsNear()) || C.cityPeds); const ped = best; look(C.cityCops, true); return best && best !== ped ? { q: best, cop: true } : best ? { q: best, cop: false } : null;
  }
  // he has seen it: it is his to decide (the street's code), and it takes him a moment
  const CALLS = [];
  function sees(p, f, L) {
    const q = f.q; p._askT = (g.elapsed || 0) + 9; if (C.cityPedFaceTo) safe(() => C.cityPedFaceTo(q, p.pos.x, p.pos.z, 2.2)); q.pause = Math.max(q.pause || 0, 2);
    if (f.cop) { say(q, pick(["Body here. Send a car and an ambulance.", "I've got one down. No pulse."], q, 1)); tell(p, q); return; }
    say(q, L || pick(p.gender === "f" || p.female ? LINES_F : LINES, q, p.pos.x)); q.fear = Math.min(10, (q.fear || 0) + 2);
    const B = C.cityBrain, keeps = B && B.keepCall ? safe(() => B.keepCall(q, { x: p.pos.x, z: p.pos.z, perp: null }), 1) : 1;
    if (!(B && B.found) || hash(q.pos.x, q.pos.z + (q.id || 0), 0xca11) >= keeps || !safe(() => B.found(q, p), false)) { (p._shy || (p._shy = [])).push(q); return; }      // he has seen nothing
    p._askT = (g.elapsed || 0) + 26; CALLS.push({ p, q });
  }
  let sub = false, acc = 0, seenT = 0;
  function hook() {
    const s = C.brain && C.brain.social; if (sub || !s || !s.onReport) return; sub = true;
    s.onReport("city", (r) => {
      const o = r && r.opts || {}; if (o.corpse) { say(r.witness, pick(PHONE, r.witness, 3)); tell(o.corpse, r.witness); return; }
      // whoever tells them of a killing tells them where he lies
      if (r.kind === "corpse" || r.severity > 0.45) for (const s of C.morgueScenes || []) for (const b of s.bodies) if (b && b.dead && !b._found && hyp(b.pos.x - r.x, b.pos.z - r.z) < 14) tell(b, r.witness);
    });
  }
  C.onUpdate(36.3, function (dt) {
    if (!econ()) return; if (JOBS.length) tickJobs(dt);
    // seen with him
    const S = C.verbs && PA() && C.verbs.sessionOf ? C.verbs.sessionOf(PA()) : null; if (seenT > 0) seenT -= dt;
    if (S && S.a === PA() && S.t && S.t.dead && !S.tFree && S.phase !== "approach" && seenT <= 0) { seenT = 3.5; if (C.cityCrime && !(C.sittingPresident && C.sittingPresident())) safe(() => C.cityCrime(70, { x: S.t.pos.x, z: S.t.pos.z, type: "corpse" })); }
    if ((acc += dt) < 0.4) return; acc = 0; hook();
    const now = g.elapsed || 0, P = C.player && C.player.pos; if (!P) return;
    for (let i = CALLS.length - 1; i >= 0; i--) { const c = CALLS[i], w = c.q._brain && c.q._brain.witness; if (c.p._found || c.q.dead || !w || w.cancelled || w.reported) { if (!c.p._found) c.p._askT = Math.min(c.p._askT, now + 3); CALLS.splice(i, 1); } }      // (he was stopped: the next who comes by)
    let n = 0;
    for (const s of C.morgueScenes || []) for (const p of s.bodies) {
      if (!p || !p.dead || p._found || n > 2) continue;
      if (p._askT == null) p._askT = now + 1.6; if (p._askT > now || !lies(p) || hyp(p.pos.x - P.x, p.pos.z - P.z) > 130) continue;
      n++; p._askT = now + 1; const f = finder(p, 15); if (f) sees(p, f);
    }
    // a dumpster is looked into by somebody who walks by it, from the next morning on, when you are not standing there
    for (const p of C.cityPeds || []) {
      const h = p && p._hid; if (!h) continue; if (h.open && !h.d.job && p._morgueClaimed) { const m = (C.cityMedics || []).find((q) => q && !q.dead && q.body === p); if (m && hyp(m.pos.x - p.pos.x, m.pos.z - p.pos.z) < 3) out(p); continue; }
      if (h.open || h.d.job || p._found || day() - h.at < 0.55 || hyp(h.d.x - P.x, h.d.z - P.z) < 12) continue; const f = finder(p, 5); if (!f) continue;
      h.open = true; p.group.visible = true; DS.open(h.d, 1); sees(p, f, pick(BIN, f.q, 5));
    }
  });
  const H = C.theDead = { lies, known, tell, at, put, out, finder, sees, last: null };
})();
