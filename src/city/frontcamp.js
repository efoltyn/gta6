/* ============================================================
   city/frontcamp.js — WHERE THE WOUNDED GO.

   Behind our own line, a hundred paces and more, off the road on flat ground:
   an aid tent with a red cross on its roof, litters in front of it, a medic
   who goes from one man to the next, two bearers with a stretcher. When
   somebody goes down out there (battle/core/infantry.js: his mates pull him
   behind something and tie him off) they run out for him, lay him on it and
   carry him back between them, and he lies in front of the tent.

   THE WOUNDED ARE THE WAR'S OWN. The man they pick up is the man who was shot:
   he leaves the battle (city/armyrealm.js evacuate) and is not one of its dead.

   It stands while a war is on and you are within a kilometre of our line; the
   people are there while you can see them (300 m). It moves with the front, never
   while you look at it.
   Cost: nothing without a war; a look four times a second near the front; the
   two bearers every frame while they carry.
   PUBLIC: CBZ.frontCamp = { state(), step(dt) }
   LOAD: after city/frontvisit.js, city/militantcamp.js (the tent).
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ, THREE = typeof window !== "undefined" && window.THREE;
  if (!CBZ || !THREE || CBZ.frontCamp) return;
  const SEE = 1000, PEOPLE = 300, BEHIND = 105, REACH = 460, RUN = 4.3, CARRY = 2.3, LITTERS = 6, HP = Math.PI / 2;
  let K = null, T = 0, acc = 0;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function you() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function me() { return CBZ.warroom && CBZ.warroom.home ? CBZ.warroom.home() : null; }
  function war() { const id = me(), W = CBZ.polwar; return id && W && W.activeWarFor ? W.activeWarFor(id) : null; }
  function d2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  function floor(x, z) { return CBZ.floorAt ? +safe(function () { return CBZ.floorAt(x, z, 80); }, 0) || 0 : 0; }

  // ---- the things ------------------------------------------------------------------------------
  // (the game's own coloured materials: a bare Lambert came out as pale as paper)
  function ink(hex) { return CBZ.cmat ? CBZ.cmat(hex) : new THREE.MeshLambertMaterial({ color: hex }); }
  // a white cloth with the red cross, the same from both sides
  function cross(s) { const G = new THREE.Group(), q = function (a, b, t, hex) { const o = new THREE.Mesh(new THREE.BoxGeometry(a, b, t), ink(hex)); G.add(o); }; q(s, s, 0.012, 0xe4dfd0); q(s * 0.62, s * 0.2, 0.02, 0xa31712); q(s * 0.2, s * 0.62, 0.022, 0xa31712); return G; }
  // a stretcher: two poles, olive canvas, four feet; its middle at the origin, along z
  function stretcher() {
    const G = new THREE.Group(), wood = ink(0x5a4229), cloth = ink(0x4a5030);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.36, 7), wood); p.rotation.x = HP; p.position.set(s * 0.29, 0, 0); G.add(p); for (const z of [-0.72, 0.72]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.13, 0.05), wood); f.position.set(s * 0.29, -0.08, z); G.add(f); } }
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.018, 1.84), cloth); c.position.y = -0.012; G.add(c);
    G.name = "front-stretcher"; G.traverse(function (o) { if (o.isMesh) o.castShadow = true; }); return G;
  }
  // a man on his back on it, his head to -z
  const LIE = { x: 0, y: 0.17, z: 0.86, yaw: -HP, roll: HP, pitch: 0, pose: "lie", state: "sit" };
  function lay(p, on) { if (p.char) p.char.lying = { back: true, vary: 0.35, fold: true }; p.speed = 0; return CBZ.npcLife && CBZ.npcLife.attach ? CBZ.npcLife.attach(p, on, LIE) : false; }
  function build(w, at) {
    const A = CBZ.city && CBZ.city.arena, root = A && A.root, MC = CBZ.militantCamp; if (!root) return null;
    const G = new THREE.Group(), y = floor(at.x, at.z), k = { war: w, x: at.x, z: at.z, y: y, h: at.h, root: root, G: G, litters: [], medic: null, team: null, people: false, cols: [], seenT: T, carried: 0, brought: 0, due: 0 };
    G.name = "front-camp"; G.position.set(at.x, 0, at.z); G.rotation.y = at.h;                     // +z looks at the enemy
    k.w = function (lx, lz) { const c = Math.cos(at.h), s = Math.sin(at.h); return { x: at.x + lx * c + lz * s, z: at.z - lx * s + lz * c }; };
    if (MC && MC.tent && MC.mats) { const t = MC.tent(0x5b6148), m = MC.mats(); [[t.canvas, m.canvas], [t.gear, m.solid]].forEach(function (q) { const o = new THREE.Mesh(q[0], q[1]); o.scale.setScalar(1.35); o.rotation.y = Math.PI; o.position.set(0, y, 4.6); o.castShadow = o.receiveShadow = true; G.add(o); });
      for (const s of [-1, 1]) { const c = cross(1.25); c.position.set(0, y + 3.0, 4.6 + s * 1.1); c.rotation.x = s > 0 ? -HP + 0.62 : -HP - 0.62; G.add(c); }
      if (CBZ.colliders && CBZ.orientedCollider) { const p = k.w(0, 4.6), c = CBZ.orientedCollider(p.x, p.z, 2.8, 2.05, at.h, y, y + 2.6); if (c) { c.tag = "front:tent"; CBZ.colliders.push(c); k.cols.push(c); } } }
    // the flag on its pole, boxes of dressings
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 4.2, 7), ink(0x6f6a5c)), P = k.w(-4.4, 2.2); pole.position.set(-4.4, floor(P.x, P.z) + 2.1, 2.2); G.add(pole); const fl = cross(0.95); fl.position.set(-3.88, floor(P.x, P.z) + 3.6, 2.2); G.add(fl);
    const box = ink(0x434a2c); [[3.9, 1.6, 0], [4.5, 1.75, 0.3], [4.15, 1.65, 0.05]].forEach(function (q, i) { const p = k.w(q[0], q[1]), b = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.32, 0.38), box); b.position.set(q[0], floor(p.x, p.z) + 0.16 + (i === 2 ? 0.32 : 0), q[1]); b.rotation.y = q[2]; b.castShadow = true; G.add(b); });
    for (let i = 0; i < LITTERS; i++) { const lx = (i - (LITTERS - 1) / 2) * 1.35, lz = -2.2 - (i & 1) * 0.35, p = k.w(lx, lz), s = stretcher(); s.position.set(lx, floor(p.x, p.z) + 0.15, lz); s.rotation.y = 0; s.visible = i < 3; G.add(s); k.litters.push({ G: s, x: p.x, z: p.z, man: null, seen: 0 }); }
    root.add(G); return k;
  }
  function soldier(x, z, o) { const p = CBZ.cityPostNpc && CBZ.cityPostNpc(x, z, Object.assign({ src: "front:camp", parent: K.root, job: "soldier", archetype: "military", kind: "security", armed: false, aggr: 0.1, hp: 120, gender: "m" }, o)); if (p) { p.organization = "military"; p.milRank = p.milRank || "private"; p._front = true; p.controlled = true; } return p; }
  // he takes the place of somebody who was lying there in plain sight: seen at once (peds.js keeps a new body hidden until you look away)
  function plain(p) { if (p) { p._spawnHidden = false; if (p.group) p.group.visible = true; } return p; }
  function gone(p) { if (!p) return; if (p.char) p.char.lying = null; if (p._npcAttached && CBZ.npcLife && CBZ.npcLife.detach) safe(function () { CBZ.npcLife.detach(p, { parent: K.root }); }); if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); }
  function down() { if (!K) return; empty(); K.cols.forEach(function (c) { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); }); if (K.G.parent) K.G.parent.remove(K.G); K.G.traverse(function (o) { if (o.isMesh && o.geometry && !/^kites/.test(o.name) && o.geometry.type !== "BufferGeometry") o.geometry.dispose(); }); K = null; }

  // ---- the people --------------------------------------------------------------------------------
  function wounded(L, i) { const p = soldier(L.x, L.z, { rng: null }); if (!p) return; if (!lay(p, L.G)) { gone(p); return; } L.G.visible = true; L.man = p; L.seen = -99 + i; }
  function fill() {
    K.people = true;
    // those who are lying there already: a man for every five we have lost, four at most, and whoever was brought in
    const m = CBZ.polwar.militaryOf ? CBZ.polwar.militaryOf(me()) : null, n = Math.min(LITTERS - 1, Math.max(K.brought, Math.min(4, Math.floor(((m && m.warDead) || 0) / 5))));
    for (let i = 0; i < n; i++) if (!K.litters[i].man) wounded(K.litters[i], i);
    const q = K.w(1.6, -0.4); K.medic = soldier(q.x, q.z, { job: "soldier" }); if (K.medic) K.medic.milRank = "sergeant";
    const a = K.w(-3.2, -0.6), b = K.w(-3.2, 1.4), A = soldier(a.x, a.z, {}), B = soldier(b.x, b.z, {}); if (A && B) { K.team = { a: A, b: B, G: stretcher(), phase: "wait", t: 0, man: null, job: null }; K.root.add(K.team.G); rest(); } else { gone(A); gone(B); }
  }
  function empty() { if (!K || !K.people) return; K.people = false; K.litters.forEach(function (L) { gone(L.man); L.man = null; }); gone(K.medic); K.medic = null; const S = K.team; if (S) { gone(S.man); gone(S.a); gone(S.b); if (S.G.parent) S.G.parent.remove(S.G); K.team = null; } }
  // a step for somebody nobody else is walking: the pace drives his legs (peds.js animates him off `speed`)
  function walk(p, x, z, v, dt, face) {
    const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz), s = Math.min(d, v * dt); let sp = 0;
    if (d > 0.06) { if (CBZ.bodyMove) CBZ.bodyMove(p.pos, dx / d * s, 0, dz / d * s, OPT); else { p.pos.x += dx / d * s; p.pos.z += dz / d * s; } sp = dt > 0 ? s / dt : 0; }
    const h = d > 0.3 ? Math.atan2(dx, dz) : face; if (h != null && p.group) { let e = h - p.group.rotation.y; e = Math.atan2(Math.sin(e), Math.cos(e)); p.group.rotation.y += e * Math.min(1, dt * 9); }
    p.pos.y = floor(p.pos.x, p.pos.z); p.speed = sp; p.state = sp > 0.1 ? "walk" : "idle"; if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z);
    if (p.group && p.group.position !== p.pos) p.group.position.copy(p.pos);
    return d;
  }
  const OPT = { radius: 0.35 };
  function pose(p, n) { if (p && p.char && p._fp !== n) { p._fp = n; if (CBZ.setCharPose) safe(function () { CBZ.setCharPose(p.char, n); }); } }
  // the stretcher between the two of them, at the height of their hands
  function carryBetween(S) { const a = S.a.pos, b = S.b.pos, h = Math.atan2(a.x - b.x, a.z - b.z), hi = 0.78; S.G.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 + hi, (a.z + b.z) / 2); S.G.rotation.set(Math.atan2(b.y - a.y, Math.max(0.5, d2(a, b))) * (S.flip ? -1 : 1), h + (S.flip ? Math.PI : 0), 0); }
  function rest() { const S = K.team, p = K.w(-4.1, 0.4); S.G.position.set(p.x, floor(p.x, p.z) + 0.15, p.z); S.G.rotation.set(0, K.h, 0); }
  // their hands on the poles: the first one's behind him, the second one's before him (after the walk has swung them)
  if (CBZ.onAlways) CBZ.onAlways(61.42, function () { const S = K && K.team; if (!S || S.phase === "wait" || S.phase === "load") return; [[S.a, 0.3], [S.b, -0.42]].forEach(function (q) { const P = q[0] && !q[0].dead && q[0].char && q[0].char.parts; if (!P) return; for (const n of ["la", "ra"]) if (P[n] && P[n].rotation) { P[n].rotation.x = q[1]; P[n].rotation.z = n === "ra" ? 0.1 : -0.1; } }); });
  // the nearest of ours who is down and has nobody shooting over him this second
  function next() {
    const F = CBZ.frontline, A = CBZ.army, R = A && A.realm, C = F && F.campaigns ? F.campaigns()[K.war.id] : null; if (!R || !R.bodies || !C) return null; let best = null, bd = REACH;
    for (const t of ["red", "blue"]) { const S = C.side[t]; if (S.id !== me()) continue; S.forces.forEach(function (f) { if (!f.rf || f.gone) return; R.bodies(f.rf).forEach(function (b) { if (!b.down) return; const d = d2(b, K); if (d < bd) { bd = d; best = { f: f, b: b, x: b.x, z: b.z }; } }); }); }
    return best;
  }
  function team(dt) {
    const S = K.team; if (!S) return; S.t += dt;
    if (S.a.dead || S.b.dead) { if (S.man) { gone(S.man); S.man = null; } if (S.G.parent) S.G.parent.remove(S.G); [S.a, S.b].forEach(function (p) { if (!p.dead) p.controlled = false; }); K.team = null; return; }
    if (S.phase === "wait") {
      const a = K.w(-3.2, -0.6), b = K.w(-3.2, 1.4); walk(S.a, a.x, a.z, 1.4, dt, K.h); walk(S.b, b.x, b.z, 1.4, dt, K.h);
      if (S.t > 2 && (S.look = (S.look || 0) - dt) <= 0) { S.look = 1.5; if (K.litters.some(function (L) { return !L.man; })) { const n = next(); if (n) { S.job = n; S.phase = "out"; S.t = 0; } } }
      return;
    }
    if (S.phase === "out") {
      const J = S.job, dx = J.x - S.a.pos.x, dz = J.z - S.a.pos.z, l = Math.hypot(dx, dz) || 1;
      const d = walk(S.a, J.x + dx / l * -0.2, J.z + dz / l * -0.2, RUN, dt); walk(S.b, S.a.pos.x - dx / l * 2.25, S.a.pos.z - dz / l * 2.25, RUN * 1.12, dt); carryBetween(S);
      // he may have died, or got up and gone: they turn round
      if ((S.look = (S.look || 0) - dt) <= 0) { S.look = 1; const L = CBZ.army.realm.bodies(J.f.rf).filter(function (b) { return b.down && d2(b, J) < 14; }).sort(function (p, q) { return d2(p, J) - d2(q, J); })[0]; if (!L) { S.phase = "home"; S.t = 0; return; } J.b = L; J.x = L.x; J.z = L.z; }
      if (d < 1.6) { S.phase = "load"; S.t = 0; S.h = Math.atan2(dx, dz); }
      if (S.t > 150) { S.phase = "home"; S.t = 0; }
      return;
    }
    if (S.phase === "load") {
      const J = S.job; walk(S.a, J.x + Math.sin(S.h) * 0.9, J.z + Math.cos(S.h) * 0.9, 1.6, dt, S.h + Math.PI); walk(S.b, J.x - Math.sin(S.h) * 1.1, J.z - Math.cos(S.h) * 1.1, 1.6, dt, S.h); pose(S.a, "tend"); pose(S.b, "tend");
      S.G.position.set(J.x + Math.cos(S.h) * 0.7 * (S.t < 1.6 ? 1 : 0), floor(J.x, J.z) + 0.15, J.z - Math.sin(S.h) * 0.7 * (S.t < 1.6 ? 1 : 0)); S.G.rotation.set(0, S.h, 0);
      if (S.t > 1.6 && !S.man) { const p = CBZ.army.realm.evacuate(J.f.rf, J.b) ? plain(soldier(J.x, J.z, {})) : null; if (p && lay(p, S.G)) { S.man = p; K.carried++; } else { gone(p); S.phase = "home"; S.t = 0; pose(S.a, "stand"); pose(S.b, "stand"); return; } }
      if (S.t > 3) { pose(S.a, "stand"); pose(S.b, "stand"); S.phase = "back"; S.t = 0; }
      return;
    }
    // back (with him) or home (without): the first of them leads, the other two paces behind
    const L = S.man ? S.to || (S.to = K.litters.find(function (q) { return !q.man; })) : null, g = L || K.w(-3.2, -0.6);
    // nobody walks round it: whoever stands nearer to where they are going goes first (the man on it lies as he lay)
    if (!S.led) { S.led = true; if (d2(S.b.pos, g) < d2(S.a.pos, g)) { const p = S.a; S.a = S.b; S.b = p; S.flip = !S.flip; } }
    const dx = g.x - S.a.pos.x, dz = g.z - S.a.pos.z, l = Math.hypot(dx, dz) || 1, v = S.man ? CARRY : 2.6;
    const d = walk(S.a, g.x + dx / l * (S.man ? 1.1 : 0), g.z + dz / l * (S.man ? 1.1 : 0), v, dt); walk(S.b, S.a.pos.x - dx / l * 2.25, S.a.pos.z - dz / l * 2.25, v * 1.12, dt); carryBetween(S);
    if (d < 1.4 || S.t > 260) {
      if (S.man) { const p = S.man; S.man = null; S.to = null; if (L && !L.man) { L.G.visible = true; lay(p, L.G); L.man = p; L.seen = -99; K.brought++; } else gone(p); }
      S.phase = "wait"; S.t = 0; S.job = null; S.led = S.flip = false; rest();
    }
  }
  // from one to the next: down on his knees beside him, then on; the one just brought in first
  function medic(dt) {
    const p = K.medic; if (!p || p.dead) return; const L = K.at;
    if (!L || !L.man) { const c = K.litters.filter(function (q) { return q.man; }).sort(function (a, b) { return a.seen - b.seen; })[0]; pose(p, "stand"); if (!c) { const q = K.w(1.6, -0.4); walk(p, q.x, q.z, 1.3, dt, K.h); return; } K.at = c; K.atT = 0; return; }
    const s = Math.cos(K.h) * 0.62, c = -Math.sin(K.h) * 0.62, d = walk(p, L.x + s, L.z + c, 1.5, dt, Math.atan2(-s, -c));
    if (d < 0.35) { pose(p, "tend"); if ((K.atT += dt) > 9) { L.seen = T; K.at = null; pose(p, "stand"); } }
  }

  // ---- is it there -----------------------------------------------------------------------------------
  function place(w) {
    const F = CBZ.frontline, V = CBZ.frontVisit; if (!F || !F.placeOf || !V || !V._open) return null;
    const s0 = F.status(), from = (s0.holds === false ? F.ATTACK_BACK : F.HOLD_BACK) + BEHIND;
    for (let back = from; back <= from + 200; back += 25) { const p = F.placeOf(w, me(), back), h = Math.atan2(p.face.x - p.x, p.face.z - p.z); for (const s of [-24, 24, -36, 36, -52, 52]) { const x = p.x + Math.cos(h) * s, z = p.z - Math.sin(h) * s; if (V._open(x, z)) return { x: x, z: z, h: h, back: back }; } }
    return null;
  }
  function look() {
    const w = war(), P = you();
    // (struck only where nobody sees its tents go)
    const off = function () { return !CBZ.unseen || CBZ.unseen({ x: K.x, z: K.z, r: 8, h: 5 }); };
    if (!w || !P || w.ended) { if (K && (!P || d2(P, K) > 420 && off())) down(); return; }
    if (K) {
      if (K.war !== w) { if (off()) down(); return; }
      const d = d2(P, K); if (d > SEE + 250 && off()) { down(); return; }
      if (d < PEOPLE && !K.people) fill(); else if (d > PEOPLE + 80 && K.people && !(K.team && K.team.man)) empty();
      // the front has gone on: strike it where nobody sees
      if (d > 520 && (K.moveT = (K.moveT || 0) - 0.25) <= 0) { K.moveT = 5; const n = place(w); if (n && d2(n, K) > 260 && off()) down(); }
      return;
    }
    const F = CBZ.frontline, q = F && F.placeOf ? F.placeOf(w, me(), F.HOLD_BACK) : null; if (!q || d2(P, q) > SEE) return;
    if ((T - (look.t || -9)) < 2) return; look.t = T; const n = place(w); if (n && (!CBZ.unseen || CBZ.unseen({ x: n.x, z: n.z, r: 8, h: 5 }))) K = build(w, n);
  }
  function step(dt) { T += dt; acc += dt; if (acc >= 0.25) { acc = 0; if (!CBZ.game || CBZ.game.mode !== "city") { if (K) down(); } else look(); } if (K && K.people) { team(dt); if (K && K.people) medic(dt); } }
  if (CBZ.onUpdate) CBZ.onUpdate(46.45, step);
  CBZ.frontCamp = { step: step, state: function () { return K ? { x: K.x, z: K.z, h: K.h, people: K.people, lying: K.litters.filter(function (L) { return L.man; }).length, carried: K.carried, brought: K.brought, team: K.team ? K.team.phase : null, w: K.w } : null; }, _k: function () { return K; } };
})();
