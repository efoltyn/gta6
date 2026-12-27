/* ============================================================
   modes/surv_warn.js: CBZ.survWarn, HOW THE WORD GETS TO PEOPLE.

   A warning on this island was a card on the glass. The town has its own:

     THE SIRENS   on poles along the streets. Two horns turn on a motor that
                  takes seconds to wind up and longer to run down, and it is
                  the nearest pole you hear, with the next one a beat behind
                  it down the street. They go for what can be seen coming
                  (the sea, the wind, the mountain, a fire), and they are the
                  only siren there is. Nobody sounds them for an earthquake:
                  that is the birds' business (systems/disaster_omens.js).
     THE RADIO    one voice, on every set there is: the weather radio hung on
                  a storm box by a front door, the set on the camp table, the
                  car you are driving, a parked one somebody left on. It says
                  what is coming and what to do about it, then what is going
                  on: which street is burning, that the engine is out, that
                  there is a boat. You hear it where there is a set and
                  nowhere else.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, C = CBZ && CBZ.survCrew;
  if (!C) return;
  const g = CBZ.game, clamp = C.clamp, PHONE = CBZ.deviceClass === "phone", h01 = (a, b, s) => CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5;
  const N = CBZ.survWarn = { masts: [], line: "" };

  /* ---- the poles --------------------------------------------------------------------- */
  const POLE = 8.4;
  let S = null;
  const _near = [], _o = new THREE.Object3D();
  function poleGeo() {
    const B = C.build(), Z = 0x8d9498, D = 0x4a5054;
    B.cyl(0.24, 0.14, 0, 0.07, 0, 0x8b8a84); B.cyl(0.10, POLE, 0, POLE / 2, 0, Z); B.cyl(0.115, 0.05, 0, 2.9, 0, D); B.cyl(0.115, 0.05, 0, 5.9, 0, D);
    B.box(0.40, 0.62, 0.22, 0, 1.55, 0.20, D); B.box(0.34, 0.54, 0.012, 0, 1.55, 0.316, 0x5b6367); B.box(0.10, 0.07, 0.006, 0, 1.72, 0.325, 0xd9b321); B.rod(0.018, 0.10, 1.85, 0.12, 0.10, POLE - 0.3, 0.09, D);
    for (let i = 0; i < 9; i++) B.box(0.30, 0.018, 0.018, 0, 3.4 + i * 0.5, -0.02, D);
    B.box(0.34, 0.05, 0.34, 0, POLE + 0.02, 0, D);
    return B.geo();
  }
  function headGeo() {                                                                    // two horns back to back on the motor
    const B = C.build(), Y = 0xd8c24a, D = 0x3a3f42;
    B.cyl(0.17, 0.30, 0, 0.16, 0, D); B.box(0.24, 0.20, 0.34, 0, 0.40, 0, Y); B.cyl(0.06, 0.12, 0, 0.55, 0, D);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const w = 0.16 + 0.115 * i, z = s * (0.20 + i * 0.105), h = 0.14 + 0.075 * i; for (const q of [-1, 1]) { B.box(0.02, h, 0.112, q * w / 2, 0.40, z, Y, 0, s * q * 0.50); B.box(w + 0.02, 0.02, 0.112, 0, 0.40 + q * h / 2, z, Y, -s * q * 0.34); } }
    for (const s of [-1, 1]) B.box(0.13, 0.12, 0.02, 0, 0.40, s * 0.18, 0x15181a);
    return B.geo();
  }
  // a place for one: the outer edge of the footway, clear of everything
  function spots(A) {
    const W = C.roads(), out = [], want = PHONE ? 5 : 8; if (!W) return out;
    const L = [];
    W.roads.forEach((r, i) => { for (let k = 0; k < 7; k++) { const u = (k + 0.5 + 0.6 * (h01(i, k, 0x71) - 0.5)) / 7 - 0.5, sd = h01(i, k, 0x72) > 0.5 ? 1 : -1, w = 5.05; L.push({ x: r.vertical ? r.x + sd * w : r.x + u * (r.len - 12), z: r.vertical ? r.z + u * (r.len - 12) : r.z + sd * w, h: r.vertical ? -sd * Math.PI / 2 : sd > 0 ? Math.PI : 0, k: h01(i, k, 0x73) }); } });
    L.sort((a, b) => a.k - b.k);
    for (const p of L) {
      if (out.length >= want) break;
      if (out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 72) || C.inHouse(p.x, p.z, 0.9)) continue;
      if (W.roads.some((r) => r.vertical ? Math.abs(p.x - r.x) < 4.4 && Math.abs(p.z - r.z) < r.len / 2 + 5 : Math.abs(p.z - r.z) < 4.4 && Math.abs(p.x - r.x) < r.len / 2 + 5)) continue;      // (a side street comes out here)
      const c = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(p.x, p.z, 1.2, _near) : []; let hit = false;
      for (const q of c) if (q && q.minX < p.x + 0.6 && q.maxX > p.x - 0.6 && q.minZ < p.z + 0.6 && q.maxZ > p.z - 0.6 && (q.y1 == null || q.y1 > C.ground(p.x, p.z) + 0.1)) { hit = true; break; }
      if (hit) continue;
      p.y = C.ground(p.x, p.z); out.push(p);
    }
    return out;
  }
  function build(A) {
    const L = spots(A); S = A._survMasts = { L, n: L.length }; if (!L.length) return;
    S.pole = new THREE.InstancedMesh(poleGeo(), C.mat(), L.length); S.head = new THREE.InstancedMesh(headGeo(), C.mat(), L.length);
    S.pole.castShadow = !PHONE; S.pole.receiveShadow = true;
    L.forEach((p, i) => { _o.position.set(p.x, p.y - 0.04, p.z); _o.rotation.set(0, p.h, 0); _o.updateMatrix(); S.pole.setMatrixAt(i, _o.matrix); p.a = p.h; if (CBZ.colliderAdd) CBZ.colliderAdd({ minX: p.x - 0.2, maxX: p.x + 0.2, minZ: p.z - 0.2, maxZ: p.z + 0.2, y0: p.y, y1: p.y + POLE, noCam: true, _mast: true }); });
    S.pole.computeBoundingSphere && S.pole.computeBoundingSphere(); A.root.add(S.pole); A.root.add(S.head); turn(0);
    S.head.computeBoundingSphere && S.head.computeBoundingSphere();
  }
  function turn(da) { for (let i = 0; i < S.n; i++) { const p = S.L[i]; p.a += da; _o.position.set(p.x, p.y + POLE, p.z); _o.rotation.set(0, p.a, 0); _o.updateMatrix(); S.head.setMatrixAt(i, _o.matrix); } S.head.instanceMatrix.needsUpdate = true; }

  const LOUD = { flood: 1, flashflood: 1, hurricane: 1, tornado: 1, volcano: 1, nuke: 1, wildfire: 1, meteor: 1, blizzard: 1, storm: 1 };
  let w1 = null, w2 = null, spin = 0, blow = 0, on = 0;
  function mastTick(dt, adv) {
    if (!S || !S.n) return;
    on = adv && adv.phase === "active" ? on + dt : 0;                                          // (and for a few seconds after it has come)
    const go = !!(adv && LOUD[adv.id] && on < 7);
    blow = clamp(blow + (go ? dt / 1.5 : -dt / 5), 0, 1);
    spin += ((go ? 2.1 : 0) - spin) * Math.min(1, dt * (go ? 0.7 : 0.35));
    if (spin > 0.02) turn(spin * dt);
    if (blow <= 0) { if (w1) { w1.stop(); w2.stop(); w1 = w2 = null; } return; }
    if (!w1) { w1 = C.wail("mast"); w2 = C.wail("mast"); w2.t = -0.55; }                      // the far one is late, and lower
    const c = CBZ.camera.position; let a = null, b = null, ad = 1e9, bd = 1e9;
    for (const p of S.L) { const d = Math.hypot(p.x - c.x, p.z - c.z); if (d < ad) { b = a; bd = ad; a = p; ad = d; } else if (d < bd) { b = p; bd = d; } }
    // (it is louder as a horn comes round to you)
    const face = 0.75 + 0.25 * Math.abs(Math.cos(a.a - Math.atan2(c.x - a.x, c.z - a.z)));
    w1.set(a.x, a.z, blow * face); if (b) w2.set(b.x, b.z, blow * 0.75);
  }

  /* ---- the voice -------------------------------------------------------------------------- */
  const SAY = {
    flood: ["Tsunami warning. This is not a drill.", "Get off the quay. Get to high ground now.", "The hills, or the top of a tall building.", "The water comes back. Stay up there."],
    flashflood: ["Flash flood warning for the whole island.", "Get off the low streets. Climb.", "Do not try to walk through moving water."],
    storm: ["Severe thunderstorm warning.", "Get inside. Stay away from trees and open ground."],
    hurricane: ["Hurricane warning. Get indoors and go upstairs.", "Keep away from the windows.", "When it goes quiet it is not over. Stay in."],
    blizzard: ["Blizzard warning. Get indoors and stay together.", "If you are caught out, get behind a wall.", "Blankets first. Keep moving your hands."],
    meteor: ["We have objects coming in. Many of them.", "Get under a solid roof. Stay off the streets."],
    volcano: ["The mountain is going. Get away from it.", "Get indoors. Cover your nose and mouth.", "Stay out of the valleys below the peak."],
    wildfire: ["Fire warning. The wind has it.", "Get to a road, the beach or burnt ground.", "Do not go back for anything."],
    tornado: ["Tornado warning. Watch for the funnel.", "Run across its path. Never ahead of it.", "Lowest floor. Middle of the house."],
    nuke: ["Take cover. Take cover now.", "Get inside, as far in as you can go.", "Do not look at it."],
    quake: ["That was a strong earthquake. Get outside.", "Stand clear of the buildings.", "There will be more of them."],
    sinkhole: ["The ground is opening in places.", "If you see it crack, run."],
  };
  const CALM = ["That one has passed. Look after each other.", "There is water and a bed at St. Mary's.", "If you hear somebody call out, go to them.", "Fill what you can with clean water."];
  const NOW = { volcano: "Ash is falling. Breathe through a mask or a wet cloth.", hurricane: "Stay in. Stay away from the glass.", flood: "Stay up. More water is coming in.", blizzard: "Find a door. Any door. They will let you in.", wildfire: "If the smoke finds you, get low.", nuke: "Stay in. Keep the door shut." };
  let q = [], gap = 3, last = null, phase = "", voice = null, talkT = 0, newsT = 20, nth = 0, src = null, scan = 0;
  const CAR = { x: 0, y: 0, z: 0 }, SETS = new WeakMap();
  // the set you would hear it from
  function nearest() {
    const P = CBZ.player, px = P.pos.x, pz = P.pos.z; let best = null, bd = 13;
    if (P.driving) { const v = P._vehicle || P.driving; if (v && v.pos && v.body !== "boat") { CAR.x = v.pos.x; CAR.y = (v.group ? v.group.position.y : 0) + 0.95; CAR.z = v.pos.z; return CAR; } }
    const R = CBZ.survKit ? CBZ.survKit.boxes : [];
    for (const b of R) { if (b.gone) continue; const d = Math.hypot(b.x - px, b.z - pz); if (d < bd) { bd = d; best = b.radio || (b.radio = { x: b.x - Math.cos(b.h) * 0.58, y: b.y + 0.25, z: b.z + Math.sin(b.h) * 0.58 }); } }
    const K = CBZ.survCamp && CBZ.survCamp.at && CBZ.survCamp.at(); if (K && K.radio && C.wet(K.radio.x, K.radio.z) < 0.7) { const d = Math.hypot(K.radio.x - px, K.radio.z - pz); if (d < bd) { bd = d; best = K.radio; } }
    const L = CBZ.cityCars || [];
    for (let i = 0; i < L.length; i++) {
      const c = L[i]; if (!c.pos || c.dead || c._wrecked || c._flooded || c._svcTruck) continue;
      const d = Math.hypot(c.pos.x - px, c.pos.z - pz); if (d > bd - 1) continue;
      let s = SETS.get(c); if (s === undefined) { s = h01(Math.round(c.pos.x), Math.round(c.pos.z), 0x9d) < 0.34 ? { x: 0, y: 0, z: 0 } : null; SETS.set(c, s); }      // (one in three left it on)
      if (s) { s.x = c.pos.x; s.z = c.pos.z; s.y = (c.group ? c.group.position.y : 0) + 0.85; bd = d; best = s; }
    }
    return best;
  }
  const say = (L) => { q.length = 0; for (const s of L) q.push(s); gap = Math.min(gap, 0.5); };
  function news() {                                                                            // what is worth saying, the most pressing first
    const E = CBZ.survEvac && CBZ.survEvac.news && CBZ.survEvac.news(), F = CBZ.survFire, M = CBZ.survMedics, out = [];
    if (E && nth % 2 === 0) return E;
    if (F && F.fire && F.fire.b && F.fire.b.street && /board|roll|stop|take|walk|water/.test(F.state)) { out.push("House fire on " + F.fire.b.street + "."); out.push(F.state === "water" ? "The engine is there. Keep the street clear." : "The engine is on its way. Make room for it."); return out; }
    if (F && F.fire && F.fire.trap && /board|roll|stop|dig/.test(F.state)) return ["Somebody is trapped" + (F.fire.trap.kind === "snow" ? " under snow. " : ". ") + (F.state === "dig" ? "The engine crew are digging." : "The engine is on its way.")];
    if (M && /roll|out|trolley/.test(M.state || "")) return ["The ambulance is out. Let it through."];
    if (E) return E;
    const D = CBZ.disasters, id = D.state() === "active" ? D.currentId() : null;
    if (id) return NOW[id] ? [NOW[id]] : null;
    return C.calm() > 6 ? [CALM[nth % CALM.length]] : null;
  }
  function radioTick(dt, adv) {
    const key = adv ? adv.id + "/" + (adv.link || 0) : "";
    if (key !== last) { last = key; if (adv && SAY[adv.id]) { say(SAY[adv.id]); newsT = 16; } else newsT = Math.min(newsT, 5); }
    newsT -= dt; if (newsT <= 0 && !q.length) { const L = news(); nth++; newsT = 13 + 4 * h01(nth, 3, 0x51); if (L) say(L); }
    scan -= dt; if (scan <= 0) { scan = 0.3; src = nearest(); }
    if (talkT > 0) talkT -= dt;
    gap -= dt;
    if (gap <= 0 && q.length) {
      const line = q.shift(); N.line = line; const secs = 1.1 + line.length * 0.052; talkT = secs; gap = secs + 0.55;
      if (src) C.say(src, line, secs + 0.3, { radio: true, headY: 0.12, ear: 14 });
    }
    const on = talkT > 0 && src;
    if (on && !voice) voice = C.wail("voice"); if (voice) { voice.set(src ? src.x : voice.x, src ? src.z : voice.z, on ? (src === CAR ? 1.5 : 1) : 0); }
    if (voice && !on && (voice.idle = (voice.idle || 0) + dt) > 4) { voice.stop(); voice = null; } else if (voice && on) voice.idle = 0;
  }

  C.onMatch(function (A) {
    q.length = 0; gap = 3; last = null; talkT = 0; newsT = 14; nth = 0; src = null; blow = 0; spin = 0; on = 0; if (w1) { w1.stop(); w2.stop(); w1 = w2 = null; } if (voice) { voice.stop(); voice = null; }
    if (A._survMasts) S = A._survMasts; else build(A);
    N.masts = S ? S.L : [];
  });
  CBZ.onUpdate(24.8, function (dt) {
    if (!C.on() || !CBZ.disasters || !CBZ.disasters.advice) return;
    const adv = CBZ.disasters.advice();
    mastTick(dt, adv); radioTick(dt, adv);
  });
})();
