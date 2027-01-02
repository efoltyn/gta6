/* ============================================================
   city/motelnight.js: WHO LIVES NEXT DOOR TONIGHT. (Gang City, Frontier)

   Owner: "cool things at motels and apartments once sleeping is needed, because
   nighttime is dark and you can get robbed, beat up, killed, attacked."

   Beside the cheap room of a motel is one the clerk does not let (city/motel.js
   M.next). Most nights somebody is in it, for a reason, and is a person like any
   other: a body in a real room, heard through the wall, seen where the curtains
   do not quite meet, at the door if you knock.

     couple   they fight. Till two in the morning they are why nobody in the next
              room sleeps (city/nightstreet.js asks noise()). Knock, and they may
              keep it down; or tell you to mind your own room.
     bag      a man with a bag on the bed. He stands at the window, he talks on
              the phone. There is money in it and a gun in his belt. Knock twice
              and he goes, with the bag, on foot and in a hurry.
     hiding   somebody who does not want to be found. The big light stays off and
              nobody answers. Walk in and you are paid never to have seen them.

   Who it is comes from the motel and the night: the three take turns, and one
   night in six there is nobody. They are there from seven in the evening till
   six in the morning. Whoever left, was robbed or was killed stays so tonight.
   Bodies only while you are within seventy metres. Adults only.

   AN INN HAS ONE TOO (place(), city/fitout_house.js): one of its guest rooms, not
   the one the landlady lets, another each night, with the same people, the same
   words and the same door. A room is a record: { x, z, gy, nx, nz (out of its
   door), door, walk, site, label }; one that is not a motel's brings its own floor
   along: spots, sill (inside the door), via (the mouth of its entry), bag, bagY,
   inside(q). Whoever else sleeps in the inn is a tenant like one in a flat
   (city/fitout_plans.js), behind a bolted door (door.lodger).

   Everything runs on the game's own clock (one tick, four times a second).

   API  CBZ.cityMotelNight
     tonight(lot)   { kind, quiet, gone, knocks, bag, people } | null
     someone(door)  is this the shut door of a room somebody is in
     knock(door)    you knock
     place(lot, M)  a house with such rooms: M = { next (a getter), lets, any } -> M
     take(lot)      somebody else has them now (city/motelcaller.js) -> the people
     back(lot, L)   and gives them back
     takeBag(lot, by) by: whose pocket it goes into; nobody: yours
     noise(lot)     what comes through the wall for a whole night: a line, "" for
                    quiet, null when this motel has no such room
   Flag: CONFIG.MOTEL_NIGHTS (?cfg_MOTEL_NIGHTS=0)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.MOTEL_NIGHTS == null) CFG.MOTEL_NIGHTS = true;
  const NEAR = 70, FAR = 110;
  const on = function () { return CFG.MOTEL_NIGHTS !== false; };
  const hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const nightNo = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };          // (the sun's day turns over at six in the morning: one number for a whole night)
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; };
  const open = function () { const h = hour(); return h >= 19 || h < 6; };
  const HOUSES = new Map();                                    // lot -> { next, lets, any }: the inns
  const motelOf = function (lot) { return (lot && lot.building && lot.building.motelOf) || HOUSES.get(lot) || null; };
  const you = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; };
  const pay = function (n) { if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); if (CBZ.sfx) CBZ.sfx("coin"); };
  const crime = function (n, q, type) { if (CBZ.cityCrime) { try { CBZ.cityCrime(n, { x: q.x, z: q.z, type: type }); } catch (e) {} } };

  const SAY = {
    couple: [["You said tonight. You said it in the car.", "I said maybe."], ["Whose number is this?", "Give me that."], ["I'm not doing this again.", "Then go. There's the door."], ["Keep your voice down.", "Don't tell me to keep my voice down!"],
      ["That was the rent. That was all of it.", "I'll get it back."], ["Look at me when I talk to you.", "I'm tired. I'm so tired."]],
    bag: ["It's here. I'm looking at it.", "No. Nobody followed me.", "He said midnight. It's past midnight.", "Two of them. In a dark car. Is that you?", "I'm not opening it. I don't want to know."],
    hiding: ["Don't call this number again.", "They'll try the bus station first.", "One more night. Then I'm gone."],
  };
  const WALL = { couple: "They fought next door till two.", bag: "Somebody walked up and down next door, all night.", hiding: "" };
  const KINDS = ["couple", "bag", "hiding"];
  // where they stand, one after the other, in the room's own metres: the clear floor between bed, table and dresser
  const SPOT = { couple: [[[0.5, 2.5], [0.7, -0.2]], [[0.9, 1.4], [0.3, 0.1]], [[0.4, -0.9], [0.9, 2.2]]], bag: [[[0.1, 3.2]], [[0.6, 0.6]], [[0.5, -0.9]]], hiding: [[[0.7, -1.1]], [[0.15, 3.2]], [[0.7, -1.1]]] };
  const DOOR = [1.35, 3.1], BAG = [-0.55, 1.05], LAMP = [0, 0.95];

  /* ---- who it is: one record a night and a motel, bodies or not */
  const REC = new Map();
  function draw(lot, n) {
    const a = Math.round(lot.cx), b = Math.round(lot.cz);
    if (hash(a + n * 3.7, b - n * 1.9, 0x6e1) < 0.16) return null;
    return KINDS[(Math.floor(hash(a, b, 0x6e2) * 3) + n) % 3];
  }
  function recOf(lot, M) {
    const n = nightNo(); let R = REC.get(lot);
    if (R && R.night === n) return R;
    if (R) { away(R); mend(M); }
    const kind = M && (M.next || M.any) ? M.kind ? M.kind(n) : draw(lot, n) : null, h = hash(lot.cx + n * 5.3, lot.cz, 0x6e3);
    R = { night: n, lot: lot, kind: kind, h: h, peds: [], names: M && M.names && kind ? M.names() : [], quiet: false, knocks: 0, raps: 0, gone: !kind, t: 2 + h * 3, line: Math.floor(h * 97), who: 0, at: 0,
      door: 0, answer: "", told: false, inside: 0, paid: false, off: null, lamp: null, bag: kind === "bag" ? { cash: 600 + Math.round(h * 36) * 50, taken: false, mesh: null, x: 0, z: 0 } : null };
    REC.set(lot, R);
    return R;
  }

  // the doors that were kicked in last night have been seen to
  function mend(M) { for (const r of !M ? [] : M.inn ? Object.keys(M.rooms).map(function (k) { return M.rooms[k]; }) : M.lets.concat(M.next || [])) { const d = r.door; if (d) { d.forced = false; d.unlocked = false; d.kicks = d.knocks = 0; } if (r.sash && CBZ.cityMotelWindow) CBZ.cityMotelWindow.shut(r); } }

  // the room's own metres -> the world (its front points along nx, nz)
  function at(r, q) { return { x: r.x + r.nz * q[0] + r.nx * q[1], z: r.z - r.nx * q[0] + r.nz * q[1] }; }
  function inRoom(r, q) {
    if (r.inside) return r.inside(q);
    const dx = q.x - r.x, dz = q.z - r.z, lx = dx * r.nz - dz * r.nx, lz = dx * r.nx + dz * r.nz;
    return Math.abs(lx) < 2.15 && Math.abs(lz) < 3.75 && Math.abs((q.y || 0) - (r.gy || 0)) < 1.6;
  }

  function body(r, R, i) {
    if (!CBZ.cityPostNpc) return null;
    const q = at(r, (r.spots || SPOT)[R.kind][0][i]), bag = R.kind === "bag", woman = R.kind === "couple" ? i === 1 : R.kind === "hiding" && R.h > 0.5;
    let p = null;
    try {
      p = CBZ.cityPostNpc(q.x, q.z, { job: "motel guest", archetype: bag ? "professional" : "worker", gender: woman ? "f" : "m", name: R.names[i] || undefined, wealth: 0.3, aggr: bag ? 0.75 : 0.25,
        armed: bag, weapon: bag ? "Pistol" : undefined, floorY: r.gy, face: Math.atan2(r.nx, r.nz), src: "motel-night",
        rng: CBZ.seedStream ? CBZ.seedStream("motel-night:" + Math.round(r.x) + ":" + Math.round(r.z) + ":" + R.night + ":" + i) : undefined });
    } catch (e) { p = null; }
    if (!p) return null;
    R.names[i] = p.name; p._motelGuest = R; p.controlled = true; p._navOk = false; p.path = null; p.state = "idle";
    if (bag && CBZ.actorHolster) { try { CBZ.actorHolster(p, true); } catch (e) {} }
    return p;
  }
  // re-issued every tick: the mover (city/peds.js) drops an order nobody renews
  function move(p, q, v, face) {
    const d = Math.hypot(q.x - p.pos.x, q.z - p.pos.z);
    p.controlled = true; p.path = null; p.state = d > 0.25 ? "walk" : "idle";
    p.moveOrder = { x: q.x, z: q.z, speed: d > 0.2 ? v : 0, stop: 0.12, face: d > 0.6 ? null : face, strafe: false, vffX: 0, vffZ: 0, leg: false, t: CBZ.now || 1 };
    if (p.target && p.target.set) p.target.set(q.x, 0, q.z);
    return d;
  }
  // about his own room: round the corner of its entry, if it has one
  function walk(p, r, q, v, face) {
    const V = r.via; if (!V) return move(p, at(r, q), v, face);
    const dx = p.pos.x - r.x, dz = p.pos.z - r.z, lx = dx * r.nz - dz * r.nx, lz = dx * r.nx + dz * r.nz;
    if ((lz - V[1]) * (q[1] - V[1]) < -0.01 && Math.abs(lx - V[0]) > 0.22 && Math.hypot(lx - V[0], lz - V[1]) > 0.22) { move(p, at(r, V), v, null); return 99; }
    return move(p, at(r, q), v, face);
  }
  // his life is his own again
  function letGo(p) { if (!p) return; p.moveOrder = null; p.controlled = false; p._navOk = false; p._motelGuest = null; if (!p.dead && p.state === "idle") p.state = "walk"; }
  // (closing time and midnight come while he may be looking in: each goes only once he is out of sight)
  function away(R) {
    for (const p of R.peds) if (p && p._motelGuest === R) {
      p._motelGuest = null;
      try { if (CBZ.leave && CBZ.leave.go) CBZ.leave.go(p, { tag: "motel", drive: false }); else if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p); } catch (e) {}
    }
    if (R.off) letGo(R.off.p);
    R.off = null; R.peds.length = 0; lamp(R, null, false);
    const m = R.bag && R.bag.mesh;
    if (m && CBZ.unseen) { R.bag.mesh = null; CBZ.unseen(m, function () { if (m.parent) m.parent.remove(m); }); }
    else bagMesh(R, null, false);
  }

  // the bag on the bed: a dark holdall
  let bagGeo = null, bagMat = null;
  function bagMesh(R, r, want) {
    const B = R.bag; if (!B) return;
    if (!want || B.taken) { if (B.mesh && B.mesh.parent) B.mesh.parent.remove(B.mesh); B.mesh = null; return; }
    if (B.mesh || !THREE || !CBZ.scene) return;
    if (!bagGeo) { bagGeo = new THREE.CapsuleGeometry(0.15, 0.34, 3, 10); bagGeo.rotateZ(Math.PI / 2); bagMat = new THREE.MeshLambertMaterial({ color: 0x23272b }); }
    const m = new THREE.Mesh(bagGeo, bagMat), q = at(r, r.bag || BAG);
    m.position.set(q.x, (r.gy || 0) + (r.bagY || 0.73), q.z); m.rotation.y = Math.atan2(r.nx, r.nz) + 0.4; m.castShadow = true; m.userData.dynamic = true;
    CBZ.scene.add(m); B.mesh = m; B.x = q.x; B.z = q.z;
  }
  // the light in the room: one of the street's own (city/props.js lends its few real lights to the nearest bulbs)
  function lamp(R, r, want) {
    const A = CBZ.city && CBZ.city.arena, L = A && A._lightCandidates; if (!!R.lamp === want) return;
    if (!want) { const i = L ? L.indexOf(R.lamp) : -1; if (i >= 0) L.splice(i, 1); R.lamp = null; return; }
    if (!L || r.spots) return;                                // (an inn's rooms have their own light, city/fitout_house.js)
    const q = at(r, LAMP); R.lamp = { x: q.x, y: (r.gy || 0) + 2.2, z: q.z, kind: "lamp", ref: { broken: false } }; L.push(R.lamp);
  }

  function speak(p, line, loud) {
    if (!p || p.dead || !CBZ.speech) return false;
    // (through the wall it is a voice, not a face: systems/speech.js `wall`)
    try { return CBZ.speech.say(p, line, { wall: true, ear: loud ? 17 : 10, secs: 2.8 }); } catch (e) { return false; }
  }
  function swing(r, want) {
    const d = r.door; if (d && d.street) { const q = d.street; if (!!q.open !== want) { q.open = q.stay = want; q.noAuto = !want; q.hold = 0; } return; }      // (a house's own door, city/homedoor.js)
    if (d && !!d.open !== want && CBZ.cityUnitDoors) { try { CBZ.cityUnitDoors.setOpen(d, want, "body"); } catch (e) {} } }
  function turnOn(p) { if (p._motelGuest && p._motelGuest.kind === "bag" && CBZ.actorHolster) { try { CBZ.actorHolster(p, false); } catch (e) {} } p.moveOrder = null; p.controlled = false; p.rage = you(); p.state = "fight"; }

  /* ---- the evening in that room, four times a second */
  const watched = function (q) { return !!(q && CBZ.leave && CBZ.leave.unseen && !CBZ.leave.unseen(q)); };
  function live(R, r, dt) {
    const h = hour(), late = h >= 2 && h < 6, P = CBZ.player, couple = R.kind === "couple";
    // (nobody comes into being in a room somebody looks into)
    if (!R.peds.length && (r.spots || SPOT)[R.kind][0].some(function (q) { const w = at(r, q); return watched({ x: w.x, y: r.gy || 0, z: w.z }); })) return;
    if (!R.peds.length) for (let i = 0; i < (couple ? 2 : 1); i++) { const p = body(r, R, i); if (p) R.peds.push(p); }
    const A = R.peds[0], B = R.peds[1]; if (!A) return;
    bagMesh(R, r, true); lamp(R, r, R.kind !== "hiding" && !(couple && late));
    // blows, a gun, a run for it: from here their own brains have them
    if (R.peds.some(function (p) { return p.dead || p.rage || p.ko > 0 || p.surrender || p.state === "fight" || p.state === "flee"; })) { for (const p of R.peds) letGo(p); R.peds.length = 0; R.gone = true; lamp(R, r, false); return; }
    const out = Math.atan2(r.nx, r.nz);
    if (P && P.pos && !P.dead && inRoom(r, P.pos)) { inside(R, r, dt, A); return; }
    R.inside = 0;
    if (R.door > 0) {
      // you knocked: he comes to the door and says it to your face
      R.door -= dt;
      if (walk(A, r, r.sill || DOOR, 1.6, out) < 0.5 && !R.told) { R.told = true; swing(r, true); speak(A, R.answer, true); }
      if (R.door <= 0) { swing(r, false); R.t = 6; }
      return;
    }
    const S = (r.spots || SPOT)[R.kind], s = S[R.at % S.length];
    for (let i = 0; i < R.peds.length; i++) {
      const p = R.peds[i], o = R.peds[1 - i];
      walk(p, r, s[i], couple ? 1.5 : 0.9, o ? Math.atan2(o.pos.x - p.pos.x, o.pos.z - p.pos.z) : s[i][1] > 3 ? out : out + Math.PI + 0.6);
    }
    if ((R.t -= dt) > 0) return;
    const L = SAY[R.kind], say = L[R.line % L.length];
    if (couple) {
      if (late || R.quiet) { R.t = 30; return; }
      speak(R.who ? B || A : A, say[R.who], true);
      if (R.who && say[1].slice(-1) === "!" && CBZ.sfxAt) CBZ.sfxAt("hit", A.pos.x, A.pos.z, { volume: 0.4 });       // (something hits the wall)
      R.who ^= 1; if (!R.who) { R.line++; R.at++; }
      R.t = R.who ? 2.6 : 5 + (R.line * 7) % 5;
    } else {
      R.at++; if (R.at % 2 === 0) { speak(A, say, false); R.line++; }
      R.t = (R.kind === "bag" ? 7 : 14) + (R.line * 5) % 6;
    }
  }
  // you are standing in their room
  function inside(R, r, dt, A) {
    const first = R.inside === 0, face = Math.atan2(CBZ.player.pos.x - A.pos.x, CBZ.player.pos.z - A.pos.z); R.inside += dt;
    for (const p of R.peds) move(p, p.pos, 0, face);
    if (R.kind === "bag") { speak(A, "Wrong room.", true); turnOn(A); return; }
    if (R.kind === "couple") { if (first) { speak(A, "Get out of here! Get out!", true); crime(20, r, "trespass"); } else if (R.inside > 6) turnOn(A); return; }
    if (!R.paid) { R.paid = true; const n = 120 + Math.round(R.h * 9) * 20; speak(A, "Here. $" + n + ". You didn't see me.", true); pay(n); }
  }

  /* ---- your knuckles on the door */
  function roomOf(d) { const r = d && d.motelRoom, M = r && r.site ? motelOf(r.site) : null; return M && M.next === r ? r : null; }
  // a guest who only sleeps there (door.lodger -> him, or null when he is out or up and gone)
  function sleeper(d) { const p = d && d.lodger && !d.open ? d.lodger() : null; return p && !p.dead && !p.rage && p.state !== "flee" ? p : null; }
  function someone(d) {
    const r = roomOf(d); if (r && on() && !d.open && open()) { const R = recOf(r.site, motelOf(r.site)); if (R.kind && !R.gone) return r; }
    return sleeper(d) || (CBZ.cityNeighbours && CBZ.cityNeighbours.tenantAt(d)) || null;             // (a flat's tenant, city/neighbours.js)
  }
  function knock(d) {
    const at0 = someone(d); if (!at0) return false;
    const r = at0 === roomOf(d) ? at0 : null; if (!r) {
      const p = sleeper(d); if (!p) return CBZ.cityNeighbours.knock(d);
      d.knocks = (d.knocks || 0) + 1; if (CBZ.sfxAt) CBZ.sfxAt("hit", d.x, d.z, { volume: 0.35 });
      if (p) speak(p, d.knocks === 1 ? "What? It's the middle of the night." : d.knocks === 2 ? "Go away. I'll have the landlady up." : "I'm not opening.", true); return !!p;
    }
    const R = REC.get(r.site), A = R.peds[0]; if (R.door > 0 || R.raps > 0) return false;
    R.knocks++; R.raps = 3;
    if (!A) return true;
    if (R.kind === "couple") { const kind = R.knocks > 1 || R.h < 0.62; if (kind) R.quiet = true; R.answer = kind ? "Too loud? Yeah. Sorry. We're done." : "Mind your own room."; R.told = false; R.door = 6; }
    else if (R.kind === "bag") { if (R.knocks === 1) speak(A, "Who sent you?", true); else goes(R, A); }
    else speak(A, R.knocks === 1 ? "There's nobody here." : "Please. Go away.", true);
    return true;
  }
  // he takes the bag and goes: to the door, out on the walk, away. What was in the bag is on him
  function goes(R, A) {
    speak(A, "I'm gone. I was never here.", true);
    if (!R.bag.taken) { A.cash = (A.cash | 0) + R.bag.cash; R.bag.taken = true; bagMesh(R, null, false); }
    R.peds.length = 0; R.gone = true; R.off = { p: A, leg: 0, t: 0 }; lamp(R, null, false);
  }
  function off(R, r, dt) {
    const F = R.off, p = F.p; F.t += dt;
    if (p.dead || p.rage || p.ko > 0 || p.surrender || F.t > 14) { letGo(p); R.off = null; return; }
    if (F.leg === 0) { if (walk(p, r, r.sill || DOOR, 2.4, null) < 0.5) { swing(r, true); F.leg = 1; } return; }
    if (move(p, r.walk, 3.4, null) > 0.6) return;
    letGo(p); R.off = null;
    if (CBZ.leave && CBZ.leave.go) { try { CBZ.leave.go(p, { tag: "motel-bag", run: true }); } catch (e) {} }
  }

  function noise(lot) {
    const M = motelOf(lot); if (!M || !(M.next || M.any) || !on()) return null;
    const R = recOf(lot, M); return !R.kind || R.gone || R.quiet ? "" : WALL[R.kind];
  }

  /* ---- the bag, if you get to it */
  let wired = false;
  function wire() {
    const I = CBZ.interactions; if (wired || !I || !I.registerZone) return; wired = true;
    const T = { x: 0, y: 0, z: 0, R: null };
    I.registerZone({ id: "zone-motel-bag", kind: "motelbag", prio: 9, driving: false, thumb: "armed",
      find: function (px, pz) {
        for (const R of REC.values()) {
          const B = R.bag, m = B && !B.taken && B.mesh; if (!m || Math.hypot(B.x - px, B.z - pz) > 1.5 || Math.abs((CBZ.player.pos.y || 0) - (m.position.y - 0.73)) > 1.2) continue;
          T.x = B.x; T.y = m.position.y; T.z = B.z; T.R = R; return T;
        }
        return null;
      },
      options: [{ id: "motel-bag-take", slot: "e", bad: true, label: "Take the bag", canShow: function (t) { return !!(t && t.R && !t.R.bag.taken); }, onSelect: function (t) { takeBag(t.R); } }] });
    if (I.describe) I.describe("motelbag", function () { return { label: "Bag", note: "" }; });
  }
  function takeBag(R, by) {
    const B = R.bag; if (!B || B.taken) return 0;
    B.taken = true; bagMesh(R, null, false);
    if (by) { by.cash = (by.cash | 0) + B.cash; return B.cash; }
    pay(B.cash);
    if (CBZ.city && CBZ.city.note) CBZ.city.note("$" + B.cash.toLocaleString("en-US") + " in used notes.", 2.6);
    if (R.peds.some(function (p) { return p && !p.dead; })) crime(35, B, "burglary");
    return B.cash;
  }

  function place(lot, M) { if (M) HOUSES.set(lot, M); return HOUSES.get(lot) || null; }
  function take(lot) {
    const M = motelOf(lot), r = M && M.next, R = r ? recOf(lot, M) : null; if (!R || !R.kind || R.gone || !on()) return null;
    if (!R.peds.length) for (let i = 0; i < (R.kind === "couple" ? 2 : 1); i++) { const p = body(r, R, i); if (p) R.peds.push(p); }
    const L = R.peds.slice(); if (!L.length) return null;
    for (const p of L) p._motelGuest = null; bagMesh(R, r, true); lamp(R, r, false); R.peds.length = 0; R.gone = true; return L;
  }
  function back(lot, L) { const R = REC.get(lot); if (!R || R.night !== nightNo()) { for (const p of L) letGo(p); return; } R.gone = false; R.quiet = true; R.t = 40; R.peds = L.filter(function (p) { return p && !p.dead; }); for (const p of R.peds) p._motelGuest = R; }

  let acc = 0;
  function tick(dt) {
    if ((acc += dt || 0.016) < 0.25) return;
    const step = acc; acc = 0;
    if (g.mode !== "city" || g.state !== "playing" || !CBZ.cityMotels) return;
    wire();
    const P = CBZ.player; if (!P || !P.pos) return;
    const L = CBZ.cityMotels(), now = on() && open(); HOUSES.forEach(function (M, lot) { L.push({ lot: lot, M: M }); });
    for (let i = 0; i < L.length; i++) {
      const lot = L[i].lot, r = L[i].M && L[i].M.next, d = r ? Math.hypot(P.pos.x - r.x, P.pos.z - r.z) : Infinity;
      const o = REC.get(lot), stays = now && d > FAR && !!o && o.peds.some(function (p) { return p && !p.dead && watched(p.pos); });      // (far off, but still in his window before your eyes)
      if (!r || !now || d > FAR && !stays) { if (o && (o.peds.length || o.off)) away(o); continue; }
      const R = recOf(lot, L[i].M);
      if (R.raps > 0 && r.door) { R.raps--; if (CBZ.sfxAt) CBZ.sfxAt("hit", r.door.x, r.door.z, { volume: 0.35 }); }
      if (R.off) off(R, r, step);
      else if (!R.gone && (R.peds.length || d < NEAR)) live(R, r, step);
    }
    for (const R of REC.values()) if (R.night !== nightNo() && !L.some(function (q) { return q.lot === R.lot; })) { away(R); REC.delete(R.lot); }
  }
  CBZ.onUpdate(39.35, tick);
  /* which of an inn's rooms it is tonight: labels in, one label out, another one every night */
  function pick(lot, labels) { const n = labels.length; return n ? labels[(Math.floor(hash(lot.cx, lot.cz, 0x6e7) * n) + nightNo() * (n > 2 ? n - 1 : 1)) % n] : null; }
  CBZ.cityMotelNight = {
    pick: pick, hours: function () { return on() && open(); },
    tonight: function (lot) { const M = motelOf(lot); if (!M) return null; const R = recOf(lot, M); return R.kind ? { kind: R.kind, quiet: R.quiet, gone: R.gone, knocks: R.knocks, bag: R.bag ? { cash: R.bag.cash, taken: R.bag.taken } : null, people: R.peds.slice() } : null; },
    placeOf: motelOf, someone: function (d) { return !!someone(d); }, knock: knock, noise: noise, takeBag: function (lot, by) { const R = REC.get(lot); return R ? takeBag(R, by) : 0; }, take: take, back: back, place: place, _rec: REC,
    kit: { at: at, inRoom: inRoom, move: move, letGo: letGo, speak: speak, swing: swing },       // (city/motelcaller.js: the same rooms, the same bodies)
  };
})();
