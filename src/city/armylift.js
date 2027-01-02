/* ============================================================
   city/armylift.js — EIGHT MEN BY HELICOPTER, WHEN THE ROAD IS LONG.

   OWNER: "how 5 star wanted aka military attacking you works ... make all this
   way realer and cooler". From Fort Brandt to the far end of town a column needs
   four minutes and more (city/armyhunt.js, 20 m/s along the real road). Then a
   Black Hawk that stands on the fort's ramp goes first.

   Two men fly it, eight sit in it. It flies over the roofs in a straight line,
   comes down on a crossing near the place you were last seen, round the corner
   from you, and stands there for a few seconds. Between tall houses, where no
   crossing has room for it, it hovers over the roofs and they come down a rope. The eight get out and are a squad
   like any other from then on (armyhunt.js drop). It flies home.
   You hear it before you see it, and you can shoot it down on the way: then the
   fort has one helicopter and eight men less, in the same book as the trucks.
   While it is out it does not stand on the ramp.

   Cost: one body and a few sums a frame while it flies; nothing otherwise.
   PUBLIC: CBZ.armyLift = { state(), craft() }; it stands in CBZ.cityAirExtras for
   whatever aims at things in the air (city/aircraft.js).
   Check: node tools/fivestar-check.mjs (I)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.armyLift) return;
  const g = CBZ.game || (CBZ.game = {});
  const LONG = 110;                        // s of road: from here on they fly
  const MUSTER = 12, AGAIN = 210;          // s
  const V = 60, MEN = 8;                   // m/s
  const DOWN_V = 7, STAY = 7;              // m/s, s on the ground
  const EXTRA = CBZ.cityAirExtras || (CBZ.cityAirExtras = []);
  let CLOCK = 0, five = 0, waitT = 0, askT = 0, standT = 0, coolT = 0, hidden = -1, model = null, loading = false, D = null;

  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function H() { return CBZ.armyHunt || null; }
  function books() { const L = H() && H().ledger ? safe(function () { return H().ledger(); }) : null; return L && L.helis ? L : null; }
  function ground(x, z) { return CBZ.airspace && CBZ.airspace.terrainAt ? safe(function () { return CBZ.airspace.terrainAt(x, z); }, 0) : 0; }
  function over(x, z, r) { const t = CBZ.airspace && CBZ.airspace.topNear ? safe(function () { return CBZ.airspace.topNear(x, z, r); }, 0) : 0; return Math.max(ground(x, z) + 55, t + 22); }
  function dYou(x, z) { const P = CBZ.player; return P && P.pos ? hyp(P.pos.x, P.pos.z, x, z) : 1e9; }
  function ramp() { const b = H() && H().bases ? safe(function () { return H().bases()[0]; }) : null, B = b && b.B, C = B && B.center; return b && C ? { id: b.id, x: C.x, z: C.z } : null; }

  function launch() {
    const f = ramp(), M = CBZ.milModels; if (!f || CBZ.unseen && !CBZ.unseen({ x: f.x, z: f.z, r: 9, h: 5 })) return false;
    if (!model && !loading && M && M.load) { loading = true; safe(function () { M.load(["uh60_black_hawk"]).then(function () { model = true; }); }); }
    D = { kind: "lift", base: f.id, phase: "muster", t: 0, pos: { x: f.x, y: ground(f.x, f.z) + 0.2, z: f.z }, from: { x: f.x, z: f.z }, h: 0, v: 0, vy: 0, tilt: 0, roll: 0, men: MEN, lz: null, hp: 150, downed: false, radius: 5.5, group: null, tries: 0,
      hurt: function (n) { if (!D || D.downed) return; D.hp -= n || 0; if (D.hp <= 0) { D.downed = true; D.phase = "down"; const L = books(); if (L) { L.helis.lost++; L.menLost += D.men; } if (CBZ.city && CBZ.city.note) CBZ.city.note(D.men ? "The helicopter is down, and everybody in it." : "The helicopter is down.", 3); } } };
    EXTRA.push(D); return true;
  }
  // two lines out of its doors, as long as they need to be
  function rope(on) {
    const T = window.THREE, G = D && D.group; if (!T || !G) return;
    if (on && !D.rope && T.BoxGeometry && T.Mesh) { D.rope = safe(function () { const R = new T.Group(), m = CBZ.cmat ? CBZ.cmat(0x2a2a26) : new T.MeshBasicMaterial({ color: 0x2a2a26 }), l = D.lz.hover - ground(D.lz.x, D.lz.z); for (const x of [-1.35, 1.35]) { const q = new T.Mesh(new T.BoxGeometry(0.06, l, 0.06), m); q.position.set(x, -l / 2 + 0.8, 0.4); R.add(q); } G.add(R); return R; }); }
    else if (!on && D.rope) { const R = D.rope; D.rope = null; if (R.parent) R.parent.remove(R); R.children.forEach(function (q) { if (q.geometry && q.geometry.dispose) q.geometry.dispose(); }); }
  }
  function strip() { if (D && D.rope) rope(false); const G = D && D.group; if (!G) return; if (G.parent) G.parent.remove(G); if (CBZ.disposeTree) safe(function () { CBZ.disposeTree(G); }); D.group = null; }
  // it lies there in its own pieces (city/airbreak.js); it was gone in its own fireball
  function wreck(p, vx, vz) { const G = D.group; if (!G || !CBZ.airBreak) return; rope(false); if (safe(function () { return CBZ.airBreak.crash(G, { x: p.x, y: p.y, z: p.z, vx: vx, vy: D.vy, vz: vz }); }, null)) D.group = null; }
  function end() { strip(); const i = EXTRA.indexOf(D); if (i >= 0) EXTRA.splice(i, 1); D = null; waitT = AGAIN; }

  // ---- it flies ---------------------------------------------------------------------------
  function head(x, z, dt, want) {
    let dh = Math.atan2(x - D.pos.x, z - D.pos.z) - D.h; while (dh > Math.PI) dh -= 6.2832; while (dh < -Math.PI) dh += 6.2832;
    if (hyp(x, z, D.pos.x, D.pos.z) > 6) { const w = Math.max(-0.7, Math.min(0.7, dh * 1.5)); D.h += w * dt; D.roll += (-w * D.v * 0.011 - D.roll) * Math.min(1, dt * 2); }
    const a = Math.max(-9, Math.min(6, want - D.v)); D.v = Math.max(0, D.v + a * dt * (Math.abs(want - D.v) < 1 ? 1 : 1.2)); D.tilt += ((a > 1 ? 0.16 : a < -1 ? -0.2 : 0.05 * D.v / V) - D.tilt) * Math.min(1, dt * 1.6);
    // (near the place it slides over it: a helicopter does not have to point where it goes)
    const near = hyp(x, z, D.pos.x, D.pos.z), k = near < 60 ? 1 : 0, dx = k ? (x - D.pos.x) / Math.max(near, 0.1) : Math.sin(D.h), dz = k ? (z - D.pos.z) / Math.max(near, 0.1) : Math.cos(D.h), s = k ? Math.min(D.v * dt, near) : D.v * dt;
    D.pos.x += dx * s; D.pos.z += dz * s; return near;
  }
  function rise(y, dt) { const d = y - D.pos.y, w = Math.max(-9, Math.min(10, d * 0.6)); D.vy += (w - D.vy) * Math.min(1, dt * 1.4); D.pos.y += D.vy * dt; }
  function fly(dt) {
    D.t += dt;
    if (D.phase === "down") {
      D.vy = (D.vy > 0 ? 0 : D.vy) - 9.8 * dt; D.pos.y += D.vy * dt; D.pos.x += Math.sin(D.h) * D.v * 0.5 * dt; D.pos.z += Math.cos(D.h) * D.v * 0.5 * dt; D.spin = (D.spin || 0) + dt * 2.6; D.h += Math.min(4, D.spin) * dt; D.roll += 0.5 * dt;
      if ((D.smokeT = (D.smokeT || 0) - dt) <= 0) { D.smokeT = 0.07; if (CBZ.cityCrashSmoke) safe(function () { CBZ.cityCrashSmoke(D.pos.x, D.pos.y, D.pos.z); }); }
      const y = ground(D.pos.x, D.pos.z), top = CBZ.airspace && CBZ.airspace.topNear ? safe(function () { return CBZ.airspace.topNear(D.pos.x, D.pos.z, 4); }, 0) : 0;
      if (D.pos.y <= Math.max(y, top) + 1) { const p = { x: D.pos.x, y: Math.max(y, top) + 1, z: D.pos.z }; wreck(p, Math.sin(D.h) * D.v * 0.5, Math.cos(D.h) * D.v * 0.5); if (CBZ.cityAirWreck) safe(function () { CBZ.cityAirWreck(p.x, p.y, p.z, top > y + 1); }); end(); }
      return;
    }
    if (D.phase === "muster") { D.power = Math.min(1, D.t / MUSTER); if (D.t > MUSTER) { D.phase = "out"; D.t = 0; } return; }
    if (D.phase === "home") {
      const near = head(D.from.x, D.from.z, dt, Math.min(hyp(D.from.x, D.from.z, D.pos.x, D.pos.z) < 260 ? 14 : V, Math.max(0.5, hyp(D.from.x, D.from.z, D.pos.x, D.pos.z))));
      rise(near < 30 ? ground(D.from.x, D.from.z) + 0.2 : Math.min(over(D.pos.x, D.pos.z, 50), ground(D.pos.x, D.pos.z) + 40 + near * 0.2), dt);
      // (down on its pad, its engines run out, and it stands there until nobody looks: it was gone two metres over it)
      if (near < 8 && D.pos.y < ground(D.from.x, D.from.z) + 0.5) { D.v = D.vy = 0; D.phase = "stood"; D.t = 0; } return;
    }
    if (D.phase === "stood") { D.tilt *= 0.95; D.roll *= 0.95; D.power = Math.max(0, 1 - D.t / 14); if (D.t > 2 && (!D.group || !CBZ.unseen || CBZ.unseenAge(D, D.group))) end(); return;
    }
    if (D.phase === "ground") {
      D.v = 0; D.vy = 0; D.tilt = D.roll = 0; const hang = D.lz && D.lz.hover != null; if (hang) { D.pos.y = D.lz.hover + Math.sin(D.t * 1.1) * 0.25; D.roll = Math.sin(D.t * 0.8) * 0.02; rope(true); }
      // out on the side away from you, one after the other behind the hull
      // (or down the rope, and they stand under it)
      if (D.men && D.t > (hang ? 4.5 : 1.5)) {
        const P = CBZ.player, off = hang ? 1.5 : 5, dx = P && P.pos ? D.pos.x - P.pos.x : 1, dz = P && P.pos ? D.pos.z - P.pos.z : 0, l = Math.hypot(dx, dz) || 1, n = safe(function () { return H().drop(D.base, { x: D.pos.x + dx / l * off, z: D.pos.z + dz / l * off }, D.men); }, 0);
        if (n) D.men = 0; else if (D.t > STAY - 1) D.stay = true;              // (no room for them round you: they stay in it)
      }
      if (D.t > (hang ? STAY + 3 : STAY)) { rope(false); D.phase = "home"; D.t = 0; } return;
    }
    // ---- out: over the roofs to the place, then down
    const to = safe(function () { return H().goal(); }); if (!to) return;
    const far = hyp(to.x, to.z, D.pos.x, D.pos.z);
    if (D.phase === "out") {
      if (far < 420 && (askT -= dt) <= 0) { askT = 1.5; D.lz = safe(function () { return H().landing(); }); if (D.lz) { D.phase = "in"; D.t = 0; } else if (++D.tries > 24) { D.phase = "home"; D.t = 0; return; } }
      // (nowhere to come down yet: it goes round the place)
      if (far < 300) { const a = Math.atan2(D.pos.x - to.x, D.pos.z - to.z) + 0.6; head(to.x + Math.sin(a) * 240, to.z + Math.cos(a) * 240, dt, 34); } else head(to.x, to.z, dt, V);
      rise(over(D.pos.x + Math.sin(D.h) * 60, D.pos.z + Math.cos(D.h) * 60, 70), dt); return;
    }
    if (D.phase === "in") {
      const L = D.lz;
      // over the roofs with it: it stops at the length of a rope
      if (L.hover != null) { const n2 = head(L.x, L.z, dt, Math.max(2, Math.min(V * 0.6, hyp(L.x, L.z, D.pos.x, D.pos.z) * 0.32))); rise(n2 > 12 ? Math.max(L.hover, over(D.pos.x, D.pos.z, 20) - 14) : L.hover, dt); if (n2 < 2 && Math.abs(D.pos.y - L.hover) < 1.2) { D.phase = "ground"; D.t = 0; } if (D.t > 90) { D.phase = "home"; D.t = 0; } return; }
      const near = head(L.x, L.z, dt, Math.max(2.5, Math.min(V * 0.6, hyp(L.x, L.z, D.pos.x, D.pos.z) * 0.32)));
      if (near > 4) rise(over(D.pos.x, D.pos.z, 26), dt); else {
        // down, and not on top of somebody who has walked under it
        const y = ground(L.x, L.z) + 0.2; D.vy = -Math.min(DOWN_V, Math.max(1.2, (D.pos.y - y) * 0.55)); D.pos.y = Math.max(y, D.pos.y + D.vy * dt); D.v = 0; D.roll *= 0.9; D.tilt *= 0.9; if (D.pos.y <= y + 0.05) { D.phase = "ground"; D.t = 0; }
      }
      if (D.t > 90) { D.phase = "home"; D.t = 0; }
    }
  }

  // ---- the body, the ramp, the sound ----------------------------------------------------------
  function body(dt) {
    const near = dYou(D.pos.x, D.pos.z) < (CBZ.sight ? Math.min(CBZ.sightTo(16), CBZ.sight().reach + 60) : 950), M = CBZ.milModels, A = CBZ.city && CBZ.city.arena, r = A && A.root;
    if (near && !D.group && r && M && M.load) {
      if (!model) { if (!loading) { loading = true; safe(function () { M.load(["uh60_black_hawk"]).then(function () { model = true; }); }); } }
      else if (!D.noBody) { const made = safe(function () { return M.build("uh60_black_hawk", {}); }), G = made && made.group; if (G && G.userData) { G.userData.keepFar = true; G.userData.dynamic = true; r.add(G); D.group = G; } else D.noBody = true; }
    } else if (!near && D.group) strip();
    if (!D.group) return;
    D.group.position.set(D.pos.x, D.pos.y, D.pos.z); D.group.rotation.y = D.h; D.group.rotation.x = D.tilt; D.group.rotation.z = D.roll;
    if (D.group.userData.unitDrive) safe(function () { D.group.userData.unitDrive({ thr: D.phase === "muster" || D.phase === "stood" ? D.power * 0.8 : 0.8, speed: D.v, agl: D.pos.y - ground(D.pos.x, D.pos.z), vy: D.vy }, dt); });
  }
  function stands() {
    const F = CBZ.fortBrandtFleet, R = F && F.records ? safe(function () { return F.records(); }) : null, L = R && R.length ? books() : null; if (!L) return;
    let away = L.helis.lost + (D && !D.downed ? 1 : 0); hidden = 0;
    for (let i = 0; i < R.length; i++) {
      const r = R[i], k = r && ((r.unitDef && r.unitDef.id) || r.unitId || r.id); if (k !== "uh60_black_hawk" || r.destroyed || r._aiActive || r._heldBy || (r.taken && !r._liftOut)) continue;
      const out = away > 0; if (out) { away--; hidden++; } if (out === !!r._liftOut) continue;
      const at = r.pos || (r.group && r.group.position); if (at && H().unseenAt && !H().unseenAt(at, 30)) { hidden++; continue; }
      r._liftOut = out; r.taken = out; if (r.group) r.group.visible = !out;
    }
  }
  // blades: a low note cut into beats, through the one door into the mix
  let S = null, humT = 0;
  function sound() {
    const d = D && !D.downed ? Math.hypot(dYou(D.pos.x, D.pos.z), D.pos.y) : 1e9, lv = d < 900 ? Math.pow(1 - d / 900, 1.5) * 0.3 * (D.phase === "muster" ? D.power || 0 : 1) : 0, X = CBZ.getAudioCtx ? CBZ.getAudioCtx() : null, bus = CBZ.audioSfxBus ? CBZ.audioSfxBus() : null; if (!X || !bus || X.state !== "running") return;
    try {
      if (!S) {
        if (lv <= 0) return;
        const out = X.createGain(), cut = X.createGain(), lp = X.createBiquadFilter(), a = X.createOscillator(), b = X.createOscillator(), beat = X.createOscillator(), depth = X.createGain();
        out.gain.value = 0.0001; cut.gain.value = 0.5; depth.gain.value = 0.5; lp.type = "lowpass"; lp.frequency.value = 260; a.type = "sawtooth"; a.frequency.value = 46; b.type = "triangle"; b.frequency.value = 93; beat.type = "square"; beat.frequency.value = 17.2;
        a.connect(lp); b.connect(lp); lp.connect(cut); beat.connect(depth); depth.connect(cut.gain); cut.connect(out); out.connect(bus); a.start(); b.start(); beat.start(); S = { out: out, L: [a, b, beat], quiet: 0 };
      }
      S.out.gain.setTargetAtTime(Math.max(0.0001, lv), X.currentTime, 0.4);
      if (lv > 0) S.quiet = 0; else if (++S.quiet > 8) { S.L.forEach(function (o) { o.stop(); }); S.out.disconnect(); S = null; }
    } catch (e) { S = null; }
  }

  if (CBZ.onUpdate) CBZ.onUpdate(38.77, function (dt) {
    dt = dt || 0; CLOCK += dt;
    const live = g.mode === "city" && g.state === "playing", hot = live && (g.wanted | 0) >= 5 && CBZ.jurisdiction?.canDeploy() !== false;
    if ((humT -= dt) <= 0) { humT = 0.4; sound(); }
    if (!live) { if (D) { end(); waitT = 0; } return; }
    five = hot ? five + dt : 0; if (waitT > 0) waitT -= dt; if (!hot && !D) waitT = 0;
    if (!D && hot && five > 6 && waitT <= 0 && (askT -= dt) <= 0) {
      askT = 2; const L = books(), h = H();
      if (L && h && L.helis.have - L.helis.lost > 0 && L.men - L.menLost > MEN && h.eta() > LONG && h.eta() < 1e8 && h.room() >= 5 && launch()) askT = 0;
    }
    // (the fifth star goes out for a moment and comes back: it does not turn round for that)
    coolT = hot ? 0 : coolT + dt;
    if (D && !D.downed) {
      if (coolT > 6 && D.phase !== "home" && D.phase !== "ground" && D.phase !== "stood") { if (D.phase === "muster") { D.phase = "stood"; D.t = 14 * (1 - (D.power || 0)); } else { D.phase = "home"; D.t = 0; } }
      else if (hot && D.phase === "home" && D.men && D.tries <= 24) { D.phase = "out"; D.t = 0; D.lz = null; }
    }
    if (D) { fly(dt); if (D) body(dt); }
    if ((hot || D || hidden !== 0) && (standT -= dt) <= 0) { standT = 1.5; stands(); }
  });

  CBZ.armyLift = {
    state: function () { return D ? { phase: D.phase, x: D.pos.x, y: D.pos.y, z: D.pos.z, men: D.men, hp: D.hp, body: !!D.group } : { phase: "base" }; },
    craft: function () { return D; },
  };
})();
