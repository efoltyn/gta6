/* ============================================================
   systems/prisonarrival.js: IN BY THE GATE, AND OUT BY IT.

   Three scenes on the stage systems/prisonstory.js runs, in the rooms and on
   the bus world/prisonintake.js built:

   ARRIVAL (a man's first run, once on this machine). You are on a bench on the
     bus in a belly chain, looking out through the bars. The gate rolls, the bus
     pulls in, the gate shuts behind it, and only then does the man gate open.
     You stand up when you are told to, step down behind the others and shuffle
     to intake yourself; you put your own hands on the wall; pockets emptied and
     signed for, a picture taken, your clothes swapped for orange behind a
     curtain, a bedroll in your arms, the walk to your cell. Every step of it is
     you doing it, and "Skip" is there from the first second.
     THE MAN ACROSS THE AISLE is Tate. Be civil to him and he tells you one
     true thing now; he also ends up in the cell next to the one you will sit in
     if you go to segregation, and he remembers which it was.
   SHIPPED OUT (caught escaping, sent up a level). The same bus the other way:
     chained, walked up its steps, the last look at the place through the bars.
   RELEASED (the board said yes: systems/prisonboard.js). The same room walked
     backwards: your clothes, the bag with your name on it, the man gate, the
     big one, the road, and whoever came for you.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, S = CBZ && CBZ.prisonStory;
  if (!S) return;
  const g = CBZ.game, player = CBZ.player, PI = Math.PI;
  const SEEN = "cbz.prison.arrived";
  const CLOTHES = "denim_jacket";                  // what he was wearing when they picked him up
  const BUS_X = 99.5, BUS_IN = -108.8, BUS_FAR = -132;

  const intake = function () { return CBZ.prisonIntake; };
  const pcell = function () { const cb = CBZ.cellblock; return cb && cb.playerCell || null; };
  // the seat a man has on the bus, and the place in front of it he stands up into
  function bench(bus, r, s) {
    const q = bus.seat(r, s, {}), fx = -Math.sin(bus.ry), fz = -Math.cos(bus.ry);
    const e = { x: q.x + fx * 0.6, z: q.z + fz * 0.6 };
    return { x: q.x, y: bus.floor, z: q.z, face: bus.ry + PI, kind: "bench", cushion: 0.46, floorBelow: 0, entry: e, exit: e };
  }
  function ride(A, bus, r, s) {
    A.y = bus.floor; A.floorAt = bus.tread; A.pos.y = bus.floor;
    A.sit(bench(bus, r, s), true); A.ride = { bus: bus, r: r, s: s }; A.ch.sitPose = "custLap"; A.ch._custHead = 0.12;
    return A;
  }
  function atWheel(A, bus) {
    const q = bus.driver({});
    A.sit({ x: q.x, y: q.y, z: q.z, face: bus.ry + PI, kind: "bench", cushion: 0.46, floorBelow: 0 }, true); A.ride = { bus: bus, wheel: true };
    A.ch._custAt = null; return A;
  }
  // drive it to z = to and stop there: gathers way, brakes on the mark
  function drive(bus, to, vmax) {
    let hum = 0;
    return function (dt) {
      const d = Math.abs(to - bus.z), sgn = Math.sign(to - bus.z) * -Math.sign(Math.cos(bus.ry));
      if ((hum -= dt) <= 0) { hum = 0.42; S.sfx("rumble", bus, { ref: 9, volume: 0.22, gap: 0.2 }); }
      if (d < 0.03 || sgn < 0) { bus.move(0, dt || 0.016); S.sfx("whoosh", bus, { ref: 8, volume: 0.4 }); return true; }
      bus.move(Math.min(vmax, Math.sqrt(2 * 0.8 * d) + 0.05, bus.v + 0.85 * dt), dt || 0.016);
      return false;
    };
  }
  // his way out of a seat, down the aisle and the two steps, to the ground by the door
  function off(A, bus) {
    const side = bus.world(0, 0, -4.6, {}), step = bus.world(1.0, 0, -4.6, {}), out = bus.world(2.3, 0, -4.6, {}), mid = { x: bus.x, z: A.pos.z };
    return [[mid.x, mid.z], [side.x, side.z], [step.x, step.z], [out.x, out.z]];
  }
  // someone in uniform a pace and a half behind him, wherever he goes
  function shadow(o, back, side) {
    const p = player.pos, y = CBZ.playerChar.group.rotation.y, x = p.x - Math.sin(y) * back + Math.cos(y) * side, z = p.z - Math.cos(y) * back - Math.sin(y) * side;
    if (Math.hypot(o.pos.x - x, o.pos.z - z) > 0.7) o.go([[x, z]], 1.9); else if (!o.path.length) o.face(player);
    o.look = player;
  }
  /* WALK THERE YOURSELF. True when he is there; an officer has a word if he
     stands about or wanders off, and walks him the rest of the way if he will
     not be told. area(x, z) = where he may be on the way; also = what else goes on
     meanwhile. */
  function* walkTo(spot, r, o1, words, area, also) {
    let t = 0, said = 0, out = 0;
    S.me.free();
    yield function (dt) {
      t += dt;
      if (also) also(dt);
      shadow(o1, 1.7, 0.7);
      const moving = player.speed > 0.4, there = S.near(spot[0], spot[1], r);
      if (area && !area(player.pos.x, player.pos.z)) out += dt; else out = Math.max(0, out - dt * 2);
      if (!there && said < 3 && (t > 7 + said * 6 && !moving || out > 0.8 + said * 1.2)) { o1.say(words[Math.min(said, words.length - 1)]); said++; }
      return there || t > 34 || out > 4.5;
    };
    if (S.near(spot[0], spot[1], r)) return;
    o1.say("Come on. This way."); S.me.take().go([spot], 1.5);
    yield [function (dt) { if (also) also(dt); return S.me.at(); }, 14];
  }

  /* what comes out of his pockets, on the steel */
  let things = null;
  function pocket() {
    if (things) return things;
    const CK = CBZ.corridorKit, p = new CK.Paint(), G = new THREE.Group();
    G.userData.dynamic = G.userData.mover = true;
    p.box(-0.22, 0.012, 0, 0.11, 0.022, 0.085, 0x4b3324); p.box(-0.22, 0.0245, 0.0, 0.1, 0.004, 0.02, 0x3a281c);                 // the wallet
    p.box(0.22, 0.006, 0, 0.074, 0.011, 0.15, 0x15171b); p.box(0.22, 0.0122, 0, 0.066, 0.001, 0.13, 0x2b3138);                  // the phone, and the crack across it
    p.box(0.215, 0.0131, 0.01, 0.0015, 0.0006, 0.1, 0xb9c0c7); p.box(0.232, 0.0131, -0.02, 0.0015, 0.0006, 0.06, 0xb9c0c7);
    for (let i = 0; i < 3; i++) p.box(-0.01 + i * 0.014, 0.004 + i * 0.003, 0.02 + i * 0.004, 0.012, 0.003, 0.055, 0xb4a25a);   // the keys on their ring
    const ring = new THREE.TorusGeometry(0.016, 0.0018, 5, 16); ring.rotateX(PI / 2); ring.translate(0.003, 0.004, -0.018); p.add(ring, 0xb9c0c7);
    for (let i = 0; i < 4; i++) p.box(0.09 + i * 0.004, 0.003 + i * 0.0012, 0.0, 0.062, 0.001, 0.15, i & 1 ? 0x8fa383 : 0x9db08f);   // forty-three dollars
    p.mesh(G, true); return (things = G);
  }
  function lay(o, x, y, z, ry) { const root = CBZ.prisonRoot || CBZ.scene; if (o.parent !== root) root.add(o); o.position.set(x, y, z); o.rotation.set(0, ry || 0, 0); o.visible = true; return o; }

  /* THE BEDROLL is his for the run: in his arms, then on his bunk. */
  let roll = null;
  function bedroll() {
    if (!roll) { roll = new THREE.Group(); roll.userData.dynamic = roll.userData.mover = true; intake().roll(roll); }
    return roll;
  }
  function onBunk() {
    const c = pcell(); if (!c || !c.bunk) return;
    const b = c.bunk, along = b.along === "z", end = (b.mattLon || 1.8) / 2 - 0.22;
    lay(bedroll(), b.x + (along ? 0 : end), (c.fy || 0) + b.top + 0.15, b.z + (along ? end : 0), along ? PI / 2 : 0);
  }
  /* THE PICTURE. The camera on its post takes a real one: his face as it is, in
     front of the chart, once. It is clipped to his file, and the file is on the
     table whenever anybody decides something about him. */
  S.photo = null;
  function snap(at, look) {
    const R = CBZ.renderer; if (!R || S.photo && S.photo.taken) return;
    try {
      const rt = S.photo && S.photo.rt || new THREE.WebGLRenderTarget(192, 240), cam = new THREE.PerspectiveCamera(15, 192 / 240, 0.1, 12), was = R.getRenderTarget();
      cam.position.set(at[0], at[1], at[2]); cam.lookAt(look[0], look[1], look[2]); cam.updateMatrixWorld(true);
      if (CBZ.camera) cam.layers.mask = CBZ.camera.layers.mask;
      R.setRenderTarget(rt); R.render(CBZ.scene, cam); R.setRenderTarget(was);
      S.photo = { rt: rt, taken: true };
    } catch (e) { console.error("[prisonarrival] photo", e); }
  }
  function flash() {
    const b = intake().bulb; S.sfx("click", b.position, { ref: 5, volume: 0.9 });
    let k = 1.6; b.material.emissiveIntensity = k;
    return function (dt) { k = Math.max(0, k - dt * 5); b.material.emissiveIntensity = k; return k <= 0; };
  }

  /* ==========================================================
     1. ARRIVAL
     ========================================================== */
  const NAMES = { escort: "Officer Boyle", pen: "Officer Reyes", desk: "Officer Lund" };
  function* arrival() {
    const I = intake(), R = I.R, bus = I.bus, port = I.port, C = R.counter, me = S.me, F = R.feet;
    // ---- the bus, waiting outside the gate
    CBZ.moves.stand(player, { instant: true });
    S.fade(1, 0); port.reset(); bus.show(true); bus.put(BUS_X, BUS_FAR, PI); bus.door = bus.doorWant = 0;
    S.onEnd(function () { bus.show(false); bus.door = bus.doorWant = 0; port.set(false); if (things) things.visible = false; if (tray) tray.visible = false; });
    S.dress(CLOTHES);
    const drv = atWheel(S.cast("o:driver", { at: [0, 0, 0] }), bus);
    const o1 = S.cast("o:escort", { name: NAMES.escort, at: [BUS_X, BUS_FAR, 0] });
    o1.ride = { bus: bus, x: 0.42, z: -3.95, yaw: 0 }; o1.floorAt = bus.tread;
    const o2 = S.cast("o:pen", { name: NAMES.pen, at: [91.4, -105.7, PI / 2] });
    const desk = S.cast("o:desk", { name: NAMES.desk, at: [73.4, -102.75, PI], look: { build: "f", hair: 0x3a2418, legs: 0x202936, torso: 0x34475d, collar: 0xaab7c2, arms: 0x34475d, skin: 0xb9835c, shoes: 0x111419 } });
    desk.pose = "custClip";
    const c1 = S.cast("c:1", { name: "Ruiz", wear: "hoodie", at: [0, 0, 0] }), tate = S.cast("c:2", { name: "Tate", wear: "street", at: [0, 0, 0] }), c3 = S.cast("c:3", { name: "Bell", wear: "tracksuit", at: [0, 0, 0] });
    ride(c1, bus, 0, 1); ride(tate, bus, 1, -1); ride(c3, bus, 2, 1);
    for (const c of [c1, tate, c3]) { if (CBZ.custodyIrons) CBZ.custodyIrons.on(c.ch); c.pose = "custChained"; }
    S.chain(true); me.take(); ride(me, bus, 1, 1);
    yield 0.05; S.eye(true);
    if (CBZ.cam) CBZ.cam.yaw -= 0.18;
    S.fade(0, 1.6);
    c3.look = null; o1.look = c1;
    yield 0.9;
    port.set(true);
    yield 1.3;
    // ---- the man across the aisle
    tate.look = player; tate.ch._custHead = -0.02; tate.say("First time?", 3);
    const his = function () { return { x: tate.pos.x, y: tate.pos.y + 1.28, z: tate.pos.z + 0.1 }; };
    const a = S.ask([{ verb: "Yeah. What do I need to know?", at: his }, { verb: "Leave me alone.", at: his }]);
    let answered = false;
    const reply = function () {
      if (answered || a.pick < 0) return; answered = true;
      if (a.pick === 0) { S.rec.tate = "warm"; tate.say(S.fact(["gate", "money", "lights", "grilles", "cage"]) || "Keep your eyes down and your shoes on.", 4); }
      else { S.rec.tate = "cold"; tate.say("Suit yourself."); tate.look = null; tate.ch._custHead = 0.2; }
    };
    // ---- in, once there is room for it
    yield function () { reply(); return port.k > 0.66; };
    const go = drive(bus, BUS_IN, 2.7);
    let warned = false;
    yield function (dt) {
      reply();
      if (!warned && bus.z > -119) { warned = true; o1.say("Nobody moves till that gate's shut."); o1.look = player; }
      return go(dt);
    };
    S.unask(); tate.look = null;
    port.set(false);
    yield [port.isShut, 9];
    // ---- one gate at a time: now, and only now, the other one
    S.prop(port.man); S.prop(I.doors.in);
    bus.doorWant = 1; S.sfx("door_open", bus, { ref: 8 });
    yield 0.6;
    o1.say("On your feet. Single file. Watch the step.", 3);
    o1.ride = null; o1.y = 0; o1.go(off(o1, bus).slice(1).concat([[96.2, -102.9]]), 1.2, PI);
    yield 0.8;
    c1.ch._custHead = 0.16; c1.rise(); yield [function () { return !c1.busy(); }, 3];
    const inside = function (i) { return [[95.4, -105.6], [91.4, R.inZ], [83.2, R.inZ], [80.6, -106.6], [F[i].x, -106.9], [F[i].x, F[i].z]]; };
    c1.go(off(c1, bus).concat(inside(3)), 0.95, PI);
    yield 1.3; tate.ch._custHead = 0.14; tate.rise(); yield [function () { return !tate.busy(); }, 3];
    tate.go(off(tate, bus).concat(inside(2)), 0.95, PI);
    o1.look = player;
    // ---- you
    const rail = bus.world(0.76, bus.floor + 1.14, -2.55 + 0.25, {});
    const up = S.ask({ verb: "Stand up", at: rail });
    o1.say("You. Up.");
    yield [up, 7];
    if (up.pick < 0) { o1.say("You deaf? Up."); yield [up, 4]; S.unask(); }
    me.ch._custHead = 0.14; me.rise(); me.pose = "custChained"; me.floorAt = bus.tread; me.y = bus.floor;
    yield [function () { return !me.busy(); }, 3];
    me.take(); me.go(off(me, bus), 0.95); S.aim(PI / 2, 0.24, 1.4);
    yield [me.at, 14];
    me.floorAt = null; me.y = 0;
    S.eye(false); bus.solid(true);
    const face = Math.atan2(-6, -3.2); CBZ.cam.yaw = face + PI; CBZ.cam.pitch = 0.24;
    c3.rise();
    // ---- the shuffle across the pen
    let c3off = false;
    o2.look = player; o2.say("Inside. Find the feet on the floor.", 3);
    const between = function (x, z) { return x > 82 ? Math.abs(z - (x > 91 ? -105 : R.inZ)) < (x > 91 ? 4.2 : 2.4) : x > 74 && z > R.room.z0 && z < R.room.z1; };
    // the man behind you comes down when there is room for him, and the small
    // gate shuts when the last of them is through it
    const last = function () {
      if (!c3off) { if (!c3.busy() && !S.near(97, -104.2, 1.6)) { c3off = true; c3.go(off(c3, bus).concat(inside(0)), 0.95, PI); } }
      else if (c3.pos.x < 88.4 && o2.pos.x < 88.4 && player.pos.x < 88.4 && o1.pos.x < 88.4) S.prop(port.man, false);
      wallOn(c1); wallOn(tate); wallOn(c3);
    };
    yield* walkTo([F[1].x, F[1].z + 0.5], 1.15, o1, ["Stay in line.", "Inside. Now.", "Last time I say it."], between, last);
    // ---- hands on the wall
    const wall = S.ask({ verb: "Hands on the wall", at: { x: F[1].x, y: 1.5, z: R.wallZ }, near: 2.6 });
    o1.say("Feet on the feet. Hands on the wall.", 3);
    yield [function () { last(); return wall(); }, 7];
    S.unask();
    me.take().go([[F[1].x, F[1].z]], 0.9, PI); yield [me.at, 5];
    me.ch._custWall = { x: F[1].x, z: R.wallZ, nx: 0, nz: 1 }; me.ch._custIn = 0; me.pose = "custWall"; S.sfx("step", player.pos, { ref: 3 });
    S.aim(PI, 0.2);
    o2.go([[91.0, R.inZ], [83.2, R.inZ], [80.4, -106.4], [F[1].x, F[1].z + 0.62]], 1.9, PI);
    o1.go([[F[3].x + 0.1, F[3].z + 1.4]], 1.3, PI);
    yield [function () { last(); return o2.at(); }, 12];
    yield* pat(o2, me.ch, function (k) { if (k > 0.3 && !o2._q) { o2._q = 1; o2.say("Anything that's going to stick me?"); } });
    o2._q = 0;
    // ---- the irons come off where he crouched
    o2.ch._custPat = { who: me.ch, k: 0.97 }; o2.pose = "custPat"; yield 0.7; S.sfx("reload", player.pos, { ref: 5, volume: 0.8 });
    S.chain(false); me.pose = "custWall"; yield 0.5;
    standUp(o2); o2.go([[F[1].x + 0.5, F[1].z + 1.7]], 1.1); o2.want = PI;
    o2.say("Hands down. Property, that way.", 3); yield 0.4;
    me.pose = null; me.turn(0); yield [me.at, 2];
    // ---- (the others get theirs while you go on)
    const next = searcher(o1, [c1, tate, c3]), search = function (dt) { last(); next(dt); };
    // ---- the counter
    const top = { x: C.x0 + 2.4, y: C.top, z: C.z };
    desk.pose = null; desk.look = player; desk.say("Step up. Pockets, on the counter.", 3);
    me.free(); S.aim(Math.atan2(top.x - player.pos.x, top.z - 0.6 - player.pos.z) + PI, 0.22);
    const pockets = S.ask({ verb: "Empty your pockets", at: { x: top.x, y: top.y + 0.06, z: top.z - 0.1 }, near: 2.6 });
    yield [function (dt) { search(dt); shadow(o2, 2.2, 1.0); return pockets(); }, 26];
    S.unask();
    me.take().go([[top.x, C.z - 0.66]], 1.3, 0); yield [function (dt) { search(dt); return me.at(); }, 12];
    me.ch._custAt = { x: top.x, y: top.y + 0.006, z: C.z - 0.14, fx: 0, fz: 1 }; me.ch._custSign = null; me.pose = "custCounter";
    yield 0.5; lay(pocket(), top.x, top.y + 0.002, C.z + 0.1, 0); S.sfx("key", top, { ref: 4, volume: 0.8 }); yield 0.5;
    desk.go([[top.x, -103.08]], 0.8, PI);
    desk.say("One wallet. House keys. One phone, cracked. Forty-three dollars.", 4);
    yield [function (dt) { search(dt); return false; }, 2.8];
    desk.say("Sign for it. You get it back when you leave.", 3);
    const sign = S.ask({ verb: "Sign", at: { x: top.x, y: top.y + 0.03, z: C.z - 0.2 } });
    yield [function (dt) { search(dt); return sign(); }, 9]; S.unask();
    yield* signing(me);
    // into the paper sack, and up on the shelf with the rest
    const bag = lay(I.bag, top.x + 0.42, top.y, C.z + 0.12, PI); desk.pose = "custCounter"; desk.ch._custAt = { x: top.x, y: top.y + 0.02, z: C.z + 0.1, fx: 0, fz: -1 };
    yield 0.45; things.visible = false; S.sfx("cloth", top, { ref: 4 }); yield 0.35;
    desk.pose = "custBag"; desk.hold = { o: bag, x: 0, y: 0.16, z: 0.3 }; desk.turn(0); desk.look = null;
    yield 0.5; desk.go([[top.x, -102.12]], 0.9, 0); yield [desk.at, 3]; desk.ch._custOut = 1; yield 0.5;
    desk.hold = null; desk.ch._custOut = 0; desk.pose = null; lay(bag, I.bagHome.x, I.bagHome.y, I.bagHome.z, PI); S.sfx("cloth", bag.position, { ref: 4 });
    desk.go([[73.4, -102.75]], 0.9, PI);
    // ---- the picture
    me.pose = null; const ch = R.chart, mark = [ch.x, ch.z + 0.62];
    o2.go([[70.2, -105.2], [ch.x, ch.camZ + 0.5]], 1.6, PI); o2.say("Now the wall. Look at the lens.", 3);
    me.free(); S.aim(Math.atan2(mark[0] - player.pos.x, mark[1] - player.pos.z) + PI, 0.2);
    const stand = S.ask({ verb: "Stand on the marks", at: { x: mark[0], y: 0.9, z: mark[1] }, near: 3 });
    yield [function (dt) { search(dt); return stand() && o2.at(); }, 24]; S.unask();
    me.take().go([[mark[0], mark[1] + 0.7], mark], 1.2, 0); yield [me.at, 12];
    me.pose = "custStill"; o2.pose = "custCounter"; o2.ch._custAt = { x: ch.x, y: 1.5, z: ch.camZ + 0.06, fx: 0, fz: -1 }; yield 0.7;
    const lens = [ch.x, 1.57, ch.camZ - 0.16];
    S.view([ch.x + 0.02, 1.62, ch.camZ - 0.14], [ch.x, 1.5, ch.z + 0.6]); me.look = { x: ch.x, z: ch.camZ };
    yield 0.9; snap(lens, [ch.x, 1.6, ch.z + 0.6]); yield flash(); yield 0.35;
    o2.say("Turn."); me.look = null; me.turn(PI / 2); yield [me.at, 2]; yield 0.7; yield flash(); yield 0.3;
    S.view(null); o2.pose = null; me.pose = null; me.turn(0);
    // ---- the orange
    yield* change(me, o2, "Behind the curtain. Leave your own on the hook.", null, search);
    // ---- the bedroll
    const T = R.table; o2.go([[64.6, -103.5]], 1.4); o2.look = player; o2.say("Take one. That's your bed.", 3);
    const rl = lay(bedroll(), T.x + 0.88, T.top + 0.16, T.z + 0.05, 0);
    me.free(); S.aim(Math.atan2(T.x - player.pos.x, T.z - player.pos.z) + PI, 0.25);
    const take = S.ask({ verb: "Take it", at: { x: T.x + 0.5, y: T.top + 0.2, z: T.z }, near: 2.4 });
    yield [function (dt) { search(dt); return take(); }, 18]; S.unask();
    me.take().go([[T.x + 0.6, T.z - 0.78]], 1.2, 0); yield [me.at, 10];
    me.pose = "custCounter"; me.ch._custAt = { x: T.x + 0.8, y: T.top + 0.12, z: T.z - 0.1, fx: 0, fz: 1 }; yield 0.55;
    me.pose = "custCarry"; me.hold = { o: rl, x: 0, y: 0.52, z: 0.34, ry: PI / 2 }; S.sfx("cloth", player.pos, { ref: 4 }); yield 0.35;
    o2.say("Follow me. Eyes front."); o2.look = null; o2.go([[63.2, R.outZ], [58, R.outZ]], 1.5); S.prop(I.doors.out);
    me.free(); S.aim(PI / 2, 0.22);
    yield [function () { return player.pos.x < 61.2; }, 11];
    yield* toCell(o2);
  }
  // a man who has reached the feet puts his hands up on the wall by himself
  function wallOn(A) {
    if (A.pose === "custWall" || !A.at() || A.busy() || Math.abs(A.pos.z - intake().R.feet[0].z) > 0.3) return;
    A.ch._custWall = { x: A.pos.x, z: intake().R.wallZ, nx: 0, nz: 1 }; A.ch._custIn = 0; A.pose = "custWall";
  }
  function standUp(o) { o.ch.crouch = false; o.ch._custPat = null; o.pose = null; }
  // both hands, top to bottom, five seconds
  function* pat(o, ch, on) {
    const P = o.ch._custPat = { who: ch, k: 0 }; o.pose = "custPat"; let rub = 0;
    yield function (dt) {
      P.k = Math.min(1, P.k + dt / 4.6); if ((rub -= dt) <= 0) { rub = 0.55; S.sfx("cloth", o.pos, { ref: 3, volume: 0.35, gap: 0.3 }); }
      if (on) on(P.k); return P.k >= 1;
    };
  }
  // the other officer works down the line behind you, at his own pace
  function searcher(o, line) {
    let i = 0, st = 0, P = null;
    return function (dt) {
      const m = line[i]; if (!m) return;
      if (m.pose !== "custWall") { wallOn(m); if (m.pose !== "custWall") return; }
      if (st === 0) { o.go([[m.pos.x + 0.3, m.pos.z + 1.0], [m.pos.x, m.pos.z + 0.62]], 1.1, PI); st = 1; }
      else if (st === 1 && o.at()) { P = o.ch._custPat = { who: m.ch, k: 0 }; o.pose = "custPat"; st = 2; }
      else if (st === 2 && (P.k += dt / 6) >= 1) { standUp(o); st = 0; i++; }
    };
  }
  // the name on the form, at the counter he is already leaning on
  function* signing(A) {
    let k = 0.001, scr = 0; const ch = A.ch; ch._custSign = k;
    yield function (dt) { k += dt / 2.1; ch._custSign = Math.min(1, k); if ((scr -= dt) <= 0) { scr = 0.24; S.sfx("cloth", A.pos, { ref: 2.5, volume: 0.25, gap: 0.1 }); } return k >= 1; };
    ch._custSign = null;
  }
  // in behind the curtain in one man's clothes, out in another's
  function* change(me, o, words, wear, idle) {
    const I = intake(), ST = I.R.stall, cx = (ST.x0 + ST.x1) / 2 + 0.1;
    if (words) o.say(words, 3); me.free(); S.aim(Math.atan2(cx - player.pos.x, ST.z1 - player.pos.z) + PI, 0.22);
    const ask = S.ask({ verb: "Change", at: { x: cx, y: 1.25, z: ST.z1 - 0.2 }, near: 3 });
    yield [function (dt) { if (idle) idle(dt); return ask(); }, 24]; S.unask();
    me.take().go([[cx, ST.z1 + 0.6], [cx, ST.z1 - 0.95]], 1.2, 0); yield [me.at, 12];
    S.view([cx + 2.7, 1.72, ST.z1 + 2.6], [cx, 1.15, ST.z1]);
    I.curtain.want = 1; S.sfx("cloth", player.pos, { ref: 5, volume: 0.8 }); yield 0.9;
    for (let i = 0; i < 3; i++) { S.sfx("cloth", player.pos, { ref: 4, volume: 0.4 }); yield 0.45; if (i === 1) S.dress(wear); }
    I.curtain.want = 0; S.sfx("cloth", player.pos, { ref: 5, volume: 0.8 }); yield 0.75;
    S.view(null); CBZ.cam.yaw = PI; me.go([[cx, ST.z1 + 0.9]], 1.2, 0); yield [me.at, 4];
  }
  /* THE WALK TO THE CELL: the yard and the corridor are a cut; the last few
     metres and the bunk are his. */
  function* toCell(o2) {
    const me = S.me, c = pcell(); if (!c) return;
    S.fade(1, 0.5); yield S.black;
    const dx = c.dx || 0, dz = c.dz || 0, tx = -dz, tz = dx, mx = c.doorX + dx * 1.5, mz = c.doorZ + dz * 1.5, yaw = Math.atan2(-dx, -dz);
    if (CBZ.cellblock.setDoor && c.locked) CBZ.cellblock.setDoor(c, false);
    me.take(); S.put(mx + dx * 1.2, mz + dz * 1.2, yaw, c.fy || 0);
    o2.place(mx + tx * 1.5, mz + tz * 1.5, Math.atan2(-tx, -tz), c.fy || 0); o2.look = player; o2.kind = "guard";
    yield 0.3; S.fade(0, 0.7); me.free();
    const h = S.block("secure", 21); o2.say("This one's yours. Be in it at " + S.hourWord(h) + ", on the bunk.", 3.4);
    const b = c.bunk, spot = b ? { x: b.x, y: (c.fy || 0) + b.top + 0.1, z: b.z } : null;
    if (spot) {
      const put = S.ask({ verb: "Put it on the bunk", at: spot, near: 2.2 });
      yield [put, 26]; S.unask();
      if (S.near(b.x, b.z, 2.6)) {
        me.take(); me.face(spot); yield [me.at, 1.2]; me.pose = "custCounter"; me.hold = null; onBunk(); S.sfx("cloth", player.pos, { ref: 4 });
        me.ch._custAt = { x: b.x, y: spot.y + 0.04, z: b.z, fx: Math.sin(me.group.rotation.y), fz: Math.cos(me.group.rotation.y) }; yield 0.7; me.pose = null;
      } else { me.hold = null; onBunk(); }
    }
    me.pose = null; me.free();
    neighbor(c);
  }
  // whoever is really in the next cell, if he is there: a name, and one thing worth knowing
  function neighbor(c) {
    let best = null, bd = 9 * 9;
    for (const n of CBZ.npcs || []) {
      if (!n || n._crowd || n.dead || n.ko > 0 || !n.group || !n.data || !n.data.name || n.huntPlayer > 0 || Math.abs((n.group.position.y || 0) - (c.fy || 0)) > 1) continue;
      const dx = n.group.position.x - c.x, dz = n.group.position.z - c.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = n; }
    }
    const f = best && S.fact(); if (!f) return;
    if (CBZ.prisonSay) CBZ.prisonSay(best, "New man. " + f, { force: true, secs: 4 });
  }
  // where he ends up if he would sooner not watch: his cell, in orange, his things on the shelf
  function arrived() {
    const I = intake(); S.dress(null);
    if (I) { lay(I.bag, I.bagHome.x, I.bagHome.y, I.bagHome.z, PI); I.port.reset(); onBunk(); }
    S.home();
  }
  S.arrived = arrived;
  function firstTime() { try { return !localStorage.getItem(SEEN); } catch (e) { return false; } }
  S.opening = function (moved) {
    if (moved || !S.staged() || !(firstTime() || CBZ.CONFIG.PRISON_INTAKE === 2)) return false;
    try { localStorage.setItem(SEEN, "1"); } catch (e) {}
    return S.play("arrival", arrival(), { skip: arrived });
  };

  /* ==========================================================
     2. SHIPPED OUT. done = what the prison does with the run after it
        (systems/prisontiers.js transfer()).
     ========================================================== */
  function* shipped(done) {
    const I = intake(), bus = I.bus, port = I.port, me = S.me;
    S.fade(1, 0.5); yield S.black;
    port.reset(); bus.show(true); bus.put(BUS_X, -107.6, 0); bus.door = bus.doorWant = 1; bus.solid(true);
    S.onEnd(function () { bus.show(false); bus.door = bus.doorWant = 0; port.set(false); });
    atWheel(S.cast("o:driver", { at: [0, 0, 0] }), bus);
    const c1 = S.cast("c:1", { name: "Ruiz", at: [0, 0, 0] }); ride(c1, bus, 3, -1); if (CBZ.custodyIrons) CBZ.custodyIrons.on(c1.ch);
    const door = bus.world(2.3, 0, -4.6, {}), o1 = S.cast("o:escort", { name: NAMES.escort, at: [door.x + 0.9, door.z + 5.2, PI] });
    S.chain(true); me.take(); S.put(door.x + 0.2, door.z + 4.0, PI); me.pose = "custChained"; me.free();
    S.fade(0, 0.8);
    o1.look = player; o1.say("They want you somewhere with a bigger wall. Get on.", 3.4);
    const get = S.ask({ verb: "Get on", at: { x: bus.x + 1.3, y: 1.7, z: door.z }, near: 2.6 });
    yield [function () { shadow(o1, 1.5, 0.6); return get(); }, 14]; S.unask();
    me.take(); me.floorAt = bus.tread;
    const seat = bench(bus, 1, 1), step = bus.world(1.0, 0, -4.6, {}), aisle = bus.world(0, 0, -4.6, {});
    me.go([[door.x, door.z], [step.x, step.z], [aisle.x, aisle.z]], 0.95); yield [function () { return player.pos.y > 0.3 || me.at(); }, 9];
    bus.solid(false); S.eye(true);
    yield [me.at, 6];
    me.y = bus.floor; me.go([[bus.x, seat.entry.z - 0.1], [seat.entry.x, seat.entry.z]], 0.9, bus.ry + PI); yield [me.at, 6];
    me.sit(seat); yield [function () { return !me.busy(); }, 4]; me.ride = { bus: bus, r: 1, s: 1 }; me.ch.sitPose = "custLap";
    o1.go([[door.x, door.z], [step.x, step.z], [aisle.x + 0.4, aisle.z + 0.6]], 1.2); o1.floorAt = bus.tread; yield [o1.at, 6];
    o1.ride = { bus: bus, x: 0.42, z: -3.95, yaw: 0 };
    bus.doorWant = 0; S.sfx("door_close", bus, { ref: 8 }); yield 0.7;
    port.set(true); yield [function () { return port.k > 0.7; }, 8];
    const go = drive(bus, -152, 3.4);
    yield [function (dt) { go(dt); return bus.z < -128; }, 14];
    S.fade(1, 1.2);
    yield [function (dt) { go(dt); return S.black(); }, 2];
    done();
  }
  S.shipOut = function (done) { return S.plain() && S.staged() && S.play("transfer", shipped(done), { skip: done }); };

  /* ==========================================================
     3. RELEASED. who = the visitor who said she would be there, or null.
     ========================================================== */
  function* released(who) {
    const I = intake(), R = I.R, C = R.counter, port = I.port, me = S.me, bus = I.bus;
    const top = { x: C.x0 + 2.4, y: C.top, z: C.z };
    S.fade(1, 0.6); yield S.black;
    port.reset(); bus.show(false); S.onEnd(function () { if (things) things.visible = false; });
    me.take(); S.put(64.6, R.outZ, PI / 2); lay(I.bag, I.bagHome.x, I.bagHome.y, I.bagHome.z, PI);
    const o1 = S.cast("o:escort", { name: NAMES.escort, at: [66.4, -105.0, -PI / 2] }), desk = S.cast("o:desk", { name: NAMES.desk, at: [73.4, -102.12, 0] });
    o1.look = player; S.fade(0, 0.9);
    yield* change(me, o1, "Your own clothes are on the hook. Leave the orange.", CLOTHES);
    // ---- the bag with his name on it
    desk.pose = "custBag"; desk.ch._custOut = 1; desk.hold = { o: I.bag, x: 0, y: 0.16, z: 0.3 }; yield 0.5; desk.ch._custOut = 0;
    desk.go([[top.x, -103.02]], 0.9, PI); me.free(); S.aim(Math.atan2(top.x - player.pos.x, top.z - 0.6 - player.pos.z) + PI, 0.22);
    yield [desk.at, 4]; desk.hold = null; desk.pose = null; lay(I.bag, top.x + 0.42, top.y, C.z + 0.12, PI); desk.look = player;
    desk.say("Here's you. Step up and count it.", 3);
    const own = S.ask({ verb: "Look in the bag", at: { x: top.x + 0.42, y: top.y + 0.38, z: C.z + 0.1 }, near: 2.6 });
    yield [function () { shadow(o1, 2.0, 0.9); return own(); }, 26]; S.unask();
    me.take().go([[top.x, C.z - 0.66]], 1.3, 0); yield [me.at, 10];
    me.ch._custAt = { x: top.x, y: top.y + 0.006, z: C.z - 0.14, fx: 0, fz: 1 }; me.pose = "custCounter"; yield 0.5;
    lay(pocket(), top.x, top.y + 0.002, C.z + 0.1, 0); S.sfx("key", top, { ref: 4, volume: 0.8 });
    desk.say("Wallet, keys, phone. Forty-three, and fifty from the state.", 4); yield 2.2;
    const sign = S.ask({ verb: "Sign", at: { x: top.x, y: top.y + 0.03, z: C.z - 0.2 } }); yield [sign, 10]; S.unask();
    yield* signing(me); things.visible = false; I.bag.visible = false; S.sfx("cloth", player.pos, { ref: 4 }); me.pose = null; yield 0.3;
    // ---- out: the door, the small gate, the big one. One at a time
    o1.say("That's it. Door's open.", 3); S.prop(I.doors.in); S.prop(port.man);
    me.free(); S.aim(Math.atan2(82 - player.pos.x, R.inZ - player.pos.z) + PI, 0.2);
    const o2 = S.cast("o:pen", { name: NAMES.pen, at: [93.4, -104.6, -PI / 2] }); o2.look = player;
    const her = who ? S.cast("v:" + who.id, { name: who.name, look: who.look, wear: who.wear, at: [105.2, -126.4, PI] }) : null; if (her) her.look = player;
    let nag = 0;
    yield function (dt) { nag += dt; if (nag > 16) { nag = 0; o1.say("Go on. It's not a trick."); } if (player.pos.x > 84) S.prop(I.doors.in, false); return player.pos.x > 92.6; };
    S.prop(port.man, false); o2.say("Wait for the big one."); o2.turn(-PI / 2);
    yield [function () { return port.man.t <= 0.001; }, 4];
    port.set(true); yield 1.2; if (S.rec.writeups.length === 0) o2.say("Never had one word written on you. Don't start out there."); else o2.say("Don't let me see you again.");
    let hi = false, t = 0;
    yield function (dt) {
      t += dt; const p = player.pos;
      if (her && !hi && p.z < -112) { hi = true; her.pose = "custSalute"; her.say(who.hello, 3.4); }
      if (her && hi && p.z < -120 && her.pose) { her.pose = null; her.go([[p.x + 1.1, p.z - 2.4]], 1.3); }
      return p.z < -123.5 || (t > 60 && p.z < -118);
    };
    // ---- the gate behind him, and he keeps walking
    me.take(); const x = Math.max(99, Math.min(104, player.pos.x)); me.go([[x, -127], [x, -128.8]], 1.35);
    if (her) { her.pose = null; her.go([[x + 1.0, -127.2], [x + 1.0, -129]], 1.35); }
    S.view([102, 1.9, -119.6], [x, 1.35, -128]); port.set(false);
    yield 1.6; S.fade(1, 2.0); yield S.black;
    if (CBZ.winGame) CBZ.winGame("parole");
  }
  S.release = function (who) {
    const done = function () { if (CBZ.winGame) CBZ.winGame("parole"); };
    if (!intake()) { done(); return true; }
    return S.play("release", released(who), { skip: done });
  };

  // every new run: the roll goes back on the table, the bag to nobody
  S.resets.push(function () { if (roll && roll.parent) roll.parent.remove(roll); roll = null; if (things && things.parent) things.parent.remove(things); things = null; });
})();
