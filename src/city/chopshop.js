/* ============================================================
   city/chopshop.js — THE CHOP SHOP: A PLACE WHERE WORK IS DONE ON A CAR.

   OWNER: "when you go to chop shop to either sell or modify really cool
   options ... all physical assets logic and see how each of these ideas
   combines".

   WHAT IT WAS. Standing still for 1.2 s in the bay sold your car and deleted it
   where it stood. A part was on the car in the frame you paid for it. Nothing
   ever came off a car, nobody did anything, and the shops in the towns had the
   garage and no way to ask for anything.

   WHAT IT IS. A shop has one lift, straight behind its roller door, and a man.
   You drive on to it, say what you want, and get out. He walks to the car, the
   car goes up, he works at the part you named, takes it off, carries it to its
   place on the floor and fetches the next. It takes the time it takes; you can
   watch, walk off, or stop him. What he has taken off lies there.

     ON THE CAR   the verbs are where the work is: the engine at the nose, doors
                  and wheels at the side, what hangs on the tail at the tail
     THE MAN      what concerns the whole car: sell it, strip it, put it right,
                  respray it
     PRICES       city/carworth.js: from what is really on the car and really
                  wrong with it. Whole is quick; in pieces is more, and minutes.
     HOT CARS     cheaper whole, and while one is on the lift anybody of the law
                  who can see it through the open door has seen it. The dear ones
                  carry a tracker: he finds it, and you have a minute.
     THE PIECES   what he bought goes when nobody is looking. What is yours
                  stays where he put it: sell it later, or have it fitted to the
                  next car on the lift.

   A car he bought stands there like any car until you are out of sight.

   PUBLIC  CBZ.chopShop = {
     open(lot, bay)  close(lot)     city/modshop.js builds the room and hands
                                    over its bay: { x, z, y, yaw, H, lift(h),
                                    spots, rack }
     fits(def)       a thing he can bolt on (city/modshop.js and others):
                     { id, place, on(car) -> price rows, .. } see FITS below
     start(S, job)  stop(S)  letGo(car) -> bool  at(car) -> S | null  shops
   }
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.carWorth) return;
  const W = CBZ.carWorth, g = CBZ.game, V3 = THREE.Vector3;
  const shops = new Map(), UP = 1.0, LOW = 0.5;            // working height; what a car without wheels is left standing at
  const _v = new V3(), _b = new THREE.Box3(), _q = new THREE.Quaternion(), _hit = { hit: false, t: 0 };
  const money = (n) => "$" + Math.round(n).toLocaleString("en-US");
  const ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  const note = (s, t) => { if (CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 2); };
  const sfx = (n, o) => { if (CBZ.sfx) { try { CBZ.sfx(n, o); } catch (e) {} } };
  const world = () => (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
  const dims = (c) => c._visualDims || c.dims || { width: 1.9, length: 4.5, height: 1.5 };
  const bodyOf = (c) => (c.group && c.group.userData && c.group.userData.carVisual) || c.group;

  // ---- WHAT IS THIS CAR WORTH -------------------------------------------------
  function sheet(car) {
    const EB = CBZ.engineBay, root = bodyOf(car), D = dims(car), E = (CBZ.CITY && CBZ.CITY.econ) || {}, kind = CBZ.carEngine ? CBZ.carEngine(car).kind : null;
    return W.look({ value: car.model ? car.model.value || 3000 : 3000, owned: !!car.owned && !car.stolen, hp: car.engineHp, burnt: !!car._husk, P: car._parts || null, crash: car._crash || null, glass: CBZ.carGlass && CBZ.carGlass.state ? Object.keys(CBZ.carGlass.state(car) || {}).length : 0, flats: car._flats | 0,
      doors: (CBZ.carDoors && CBZ.carDoors(root) || []).map((d) => d.id), hood: !!(EB && EB.has(car)), motor: kind, bumpers: !!(root && root.userData && root.userData.loftBody && D.height <= 2.3),
      kg: CBZ.carKg ? CBZ.carKg(car) : 1400, rate: { owned: E.chopOwned || W.RATE.owned, stolen: E.chopStolen || W.RATE.stolen } });
  }
  /* BY DAY IT IS A REPAIR SHOP with a slow man and its door wide open. From eight
     in the evening to four it is what it is called: he works half as fast again,
     behind a door pulled down to his hip, and takes on what he would not touch in
     daylight, a stolen car on his lift. */
  const hour = () => (CBZ.citySunHour ? CBZ.citySunHour() : 12), night = () => { const h = hour(); return h >= 20 || h < 4; }, pace = () => (night() ? 1.5 : 0.9);
  const notNow = (car) => !!car.stolen && !night();
  // what is bolted on to it, sold with the car
  const extras = (car) => Math.round(FITS.reduce((a, f) => a + (f.has && f.worth && f.has(car) ? f.worth(car) : 0), 0) * (car.owned && !car.stolen ? 0.8 : 0.5));
  const tooBig = (car) => { const D = dims(car); return D.length > 6.6 || D.width > 2.75; };

  /* WHAT HE CAN BOLT ON. A part registers itself: { id, name, place: "front" |
     "side" | "rear" | "man", sec, kg, rows(car) -> [{ label, price, tier }],
     put(car, tier), piece(car, tier) -> Object3D | null, off(car) -> stuff | null,
     back(car, stuff), worth(car) , low } */
  const FITS = [];
  function fits(def) { const i = FITS.findIndex((f) => f.id === def.id); if (i >= 0) FITS[i] = def; else FITS.push(def); return def; }
  const fitOf = (id) => FITS.find((f) => f.id === id) || null;

  // ---- THE SHOPS ----------------------------------------------------------------
  function open(lot, bay) {
    let S = shops.get(lot);
    if (!S) { S = { lot: lot, car: null, h: 0, job: null, run: null, dt: 0, floor: [], his: [], hot: false, seenT: 0, tag: -1, scared: 0, said: 0, hold: null, tg: {} }; S.hold = { shop: S, vehicles: [], cargo: [], chop: true }; shops.set(lot, S); S.bay = bay; again(S); }
    S.bay = bay; if (bay.lift) bay.lift(S.h); if (bay.door && S.door) bay.door(S.door); return S;
  }
  // the room is gone from the scene (you are far off): the shop is not
  function close(lot) { const S = shops.get(lot); if (S && S.bay) S.bay.lift = S.bay.door = null; }
  function forget(lot) { const S = shops.get(lot); if (!S) return; shops.delete(lot); if (S.car) release(S); for (const p of S.floor) if (p.obj && p.obj.parent) p.obj.parent.remove(p.obj); }
  const at = (car) => (car && car._onLift) || null;
  function manOf(S) { const b = S.lot && S.lot.building, m = b && b.vendor; return m && !m.dead && !(m.ko > 0) && m.group ? m : null; }
  const say = (S, s) => { const m = manOf(S); if (m && CBZ.citySay) { try { CBZ.citySay(m, s, "#ffffff", 2.6); return; } catch (e) {} } note(s, 2.4); };
  const far = (S) => { const P = CBZ.player; return !P || !P.pos || Math.hypot(P.pos.x - S.bay.x, P.pos.z - S.bay.z) > 70; };

  // the car on the lift: held, at the lift's height
  function seat(S) {
    const c = S.car; if (!c || !c.group) return; const y = S.bay.y + S.h;
    c.pos.y = y; c.group.position.set(c.pos.x, y, c.pos.z); c.group.rotation.set(0, c.heading || 0, 0);
  }
  function release(S) {
    const c = S.car; if (!c) return; S.car = null; S.hot = false; S.tag = -1;
    litter(S); c._onLift = null; if (c._heldBy === S.hold) c._heldBy = null; c._cineLocked = false; c._propParked = true; c.v = c.vx = c.vz = 0;
  }
  // somebody wants to drive it away: only when it is down and nobody is at it
  function letGo(car) {
    const S = at(car); if (!S) return true;
    if (S.job || S.h > 0.05) return false;
    release(S); return true;
  }

  // ---- HIS HANDS ------------------------------------------------------------------
  // Each of these is a stretch of time: a generator that yields once a frame.
  // (`drop`: what he lets go of at once when he is told to leave it and somebody is coming)
  const dropIt = (S) => !!(S.halt && S.coming);
  function* wait(S, sec, fn, drop) { let t = 0; while (t < sec) { if (drop && dropIt(S)) return; t += S.dt; if (fn) fn(Math.min(1, t / sec)); yield 0; } }
  function face(m, x, z) { if (m && m.group) m.group.rotation.y = Math.atan2(x - m.pos.x, z - m.pos.z); }
  function pose(m, p) { if (m && m.char && CBZ.setCharPose) CBZ.setCharPose(m.char, p || "stand"); }
  /* A KEEPER IS HELD TO HIS POST by the mover itself (city/peds.js: a vendor is
     rooted) until he is let go, _keepFree. Free, he is routed round walls like
     anybody (city/pednav.js). */
  function send(m, x, z) { m._keepFree = true; CBZ.cityErrand.go(m, x, z); }
  // round the car on the lift, not through it: by the corner that is nearest to his way
  function round(S, p, x, z) {
    const c = S.car, end = { x: x, z: z, last: true }; if (!c) return [end]; const D = dims(c), w = D.width / 2 + 0.5, l = D.length / 2 + 0.45, h = c.heading || 0, s = Math.sin(h), k = Math.cos(h), loc = (a, b) => { const u = a - c.pos.x, v = b - c.pos.z; return [k * u - s * v, s * u + k * v]; }, wor = (q) => ({ x: c.pos.x + k * q[0] + s * q[1], z: c.pos.z - s * q[0] + k * q[1] });
    const hits = (a, b) => { for (let i = 1; i < 12; i++) { const t = i / 12, u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t; if (Math.abs(u) < w - 0.12 && Math.abs(v) < l - 0.12) return true; } return false; }, len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const A = loc(p.x, p.z), B = loc(x, z); if (!hits(A, B)) return [end]; const C = [[w, l], [-w, l], [w, -l], [-w, -l]]; let best = null, bl = 1e9;
    for (const q of C) if (!hits(A, q) && !hits(q, B)) { const n = len(A, q) + len(q, B); if (n < bl) { bl = n; best = [q]; } }
    if (!best) for (const q of C) for (const r of C) if (q !== r && !hits(A, q) && !hits(q, r) && !hits(r, B)) { const n = len(A, q) + len(q, r) + len(r, B); if (n < bl) { bl = n; best = [q, r]; } }
    return (best || []).map(wor).concat([end]);
  }
  function* walk(S, x, z) {
    const m = manOf(S), E = CBZ.cityErrand;
    if (!m || !E || far(S)) { yield* wait(S, 1.4); return; }
    if (!S.carry) pose(m);
    for (const q of round(S, m.pos, x, z)) {
      send(m, q.x, q.z); let t = 0; const max = 5 + Math.hypot(m.pos.x - q.x, m.pos.z - q.z), r = q.last ? 0.75 : 0.5;          // (something in his way: he works from where he got to)
      while (Math.hypot(m.pos.x - q.x, m.pos.z - q.z) > r && t < max) { t += S.dt; if (!manOf(S)) return; yield 0; }
    }
    E.stand(m);
  }
  // a place on the car (its own frame: x left, z forward) and where he stands to reach it
  function spotOf(S, id) {
    const c = S.car, D = dims(c), w = D.width / 2, l = D.length / 2, q = String(id).split(":"), rear = CBZ.carEngine && CBZ.carEngine(c).rear; let x = 0, z = 0, sx = 0, sz = 0, y = D.height * 0.45;
    if (q[0] === "door") { const d = (CBZ.carDoors(bodyOf(c)) || []).find((k) => k.id === q[1]) || { side: 1, z0: 0, z1: 0 }; x = d.side * w; z = ((d.z0 || 0) + (d.z1 || 0)) / 2; sx = d.side * (w + 0.62); sz = z; }
    else if (q[0] === "wheel") { const i = +q[1], s = i & 1 ? -1 : 1, b = (D.wheelbase || D.length * 0.6) / 2; x = s * w; z = i & 2 ? -b : b; sx = s * (w + 0.62); sz = z; y = 0.34; }
    else if (id === "bump:rear" || id === "rear" || (id === "motor" && rear)) { z = -l + (id === "motor" ? 0.8 : 0); sz = -l - 0.55; y = id === "motor" ? D.height * 0.6 : 0.5; }
    else if (id === "roof") { y = D.height; x = w * 0.5; sx = w + 0.55; sz = z = -0.2; }
    else if (id === "side") { x = w; sx = w + 0.62; }
    else { z = l - (id === "motor" || id === "hood" ? 0.8 : 0); sz = l + 0.55; y = id === "motor" ? D.height * 0.6 : 0.5; }
    const h = c.heading || 0, s = Math.sin(h), k = Math.cos(h), at2 = (a, b) => ({ x: c.pos.x + k * a + s * b, z: c.pos.z - s * a + k * b });
    const P = at2(x, z), T = at2(sx, sz); return { x: P.x, y: y, z: P.z, sx: T.x, sz: T.z };
  }
  /* At it: the wrench, and sparks where he cuts. `how`: "wrench", "cut", "spray" */
  function* labour(S, id, sec, how, fn) {
    const p = spotOf(S, id), m = manOf(S); let beat = 0;
    if (m && !far(S)) { face(m, p.x, p.z); pose(m, "tend"); }
    sec /= pace(); yield* wait(S, sec, (t) => {
      beat -= S.dt; if (fn) fn(t);
      if (beat > 0 || far(S)) return;
      const y = S.bay.y + S.h + p.y;
      if (how === "cut") { beat = 0.07; if (CBZ.bulletImpact) CBZ.bulletImpact(_v.set(p.x, y, p.z), { x: 0, y: 1, z: 0 }, { kind: "spark", power: 0.7 }); if (t * sec % 0.6 < 0.08) sfx("steam", { volume: 0.25 }); }
      else if (how === "spray") { beat = 0.5; sfx("steam", { volume: 0.18, pitch: 1.6 }); }
      else { beat = 0.42 + 0.5 * ((t * 7.3) % 1); sfx("rack", { volume: 0.4, pitch: 1.5 }); }
    }, true);
    pose(m);
  }
  function* lift(S, to) {
    const from = S.h, sec = Math.abs(to - from) / 0.34; if (sec < 0.05) return;
    if (S.car) S.car._cineLocked = true;
    if (from < 0.05) yield* wait(S, 1.1, (t) => { if (S.bay.lift) S.bay.lift(from, ease(t)); });               // the arms, in under the sills
    sfx("rumble", { volume: 0.25 });
    yield* wait(S, sec, (t) => { S.h = from + (to - from) * ease(t); if (S.bay.lift) S.bay.lift(S.h); });
    S.h = to; if (S.bay.lift) S.bay.lift(to, 1); if (to < 0.05) yield* wait(S, 1.1, (t) => { if (S.bay.lift) S.bay.lift(to, 1 - ease(t)); });
    if (S.car) S.car._cineLocked = to > 0.05;
  }

  // ---- PIECES: in his hands, and on the floor ------------------------------------
  // its middle, its thin way and how thick it is, in its own frame
  function measure(o) {
    const inv = new THREE.Matrix4(), M = new THREE.Matrix4(), box = new THREE.Box3(); o.updateMatrixWorld(true); inv.copy(o.matrixWorld).invert();
    o.traverse((q) => { if (!q.isMesh || !q.geometry) return; if (!q.geometry.boundingBox) q.geometry.computeBoundingBox(); _b.copy(q.geometry.boundingBox).applyMatrix4(M.multiplyMatrices(inv, q.matrixWorld)); box.union(_b); });
    if (box.isEmpty()) box.set(new V3(-0.2, -0.2, -0.2), new V3(0.2, 0.2, 0.2));
    const s = box.getSize(new V3()), a = s.x < s.y && s.x < s.z ? "x" : s.z < s.y ? "z" : "y"; return { c: box.getCenter(new V3()), s: s, thin: a, t: s[a] };
  }
  function place(o, M, x, y, z, quat) { o.quaternion.copy(quat); _v.copy(M.c).multiply(o.scale).applyQuaternion(quat); o.position.set(x - _v.x, y - _v.y, z - _v.z); }
  // flat on the floor, or as it stands
  function layQuat(M, yaw, up) {
    const q = new THREE.Quaternion().setFromAxisAngle(new V3(0, 1, 0), yaw), r = new THREE.Quaternion();
    if (!up && M.thin === "x") r.setFromAxisAngle(new V3(0, 0, 1), Math.PI / 2); else if (!up && M.thin === "z") r.setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2);
    return q.multiply(r);
  }
  const KINDS = ["motor", "hood", "door", "wheel", "bump", "fit"];
  function lieAt(S, kind, th) {
    const L = S.bay.spots, i = Math.max(0, KINDS.indexOf(kind)) % L.length, s = L[i]; let y = 0;
    for (const p of S.floor) if (p.spot === i) y += p.t; return { i: i, x: s.x, z: s.z, y: S.bay.y + y + th / 2 };
  }
  // from where it is, by hand (or on the hoist, for what no man carries) to its place on the floor
  function* bring(S, o, M, kind, up) {
    const L = lieAt(S, kind, up ? M.s.y : M.t), q1 = layQuat(M, S.bay.yaw, up), q0 = o.quaternion.clone(), heavy = kind === "motor", m = heavy ? null : manOf(S);
    const c0 = _v.copy(M.c).multiply(o.scale).applyQuaternion(q0).add(o.position).clone(); let from = c0;
    if (heavy) {
      const top = S.bay.y + Math.max(S.h + 1.75, 2.35), C = hoist(S); const hang = (x, y, z) => { place(o, M, x, y, z, q0); chain(x, y + M.s.y / 2, z); };
      // (the chain is run down to it from the beam and back up after: it is never just there, or gone)
      const chain = (x, y, z) => { if (!C) return; const y1 = S.bay.y + S.bay.H; if (S.chainJ) S.chainJ.off(); C.visible = true; C.position.set(x, (y + y1) / 2, z); C.scale.y = Math.max(0.05, y1 - y); };
      const run = (x, z, a, b) => wait(S, 1, (t) => chain(x, a + (b - a) * ease(t), z)), roof = S.bay.y + S.bay.H;
      yield* run(c0.x, c0.z, roof, c0.y + M.s.y / 2);
      yield* wait(S, 2.6, (t) => hang(c0.x, c0.y + (top - c0.y) * ease(t), c0.z));
      const d = Math.hypot(L.x - c0.x, L.z - c0.z); yield* wait(S, d / 0.8, (t) => hang(c0.x + (L.x - c0.x) * ease(t), top, c0.z + (L.z - c0.z) * ease(t)));
      yield* wait(S, 2.2, (t) => hang(L.x, top + (L.y - top) * ease(t), L.z)); yield* run(L.x, L.z, L.y + M.s.y / 2, roof); if (C) C.visible = false;
    } else if (m && !far(S) && within(m, c0, 3.4)) {                      // (you came back halfway: he takes hold only of what he stands at)
      const away = 0.75; take(S, m, o, M, kind);
      const dx = L.x - S.bay.x, dz = L.z - S.bay.z, d = Math.hypot(dx, dz) || 1, tx = L.x - dx / d * away, tz = L.z - dz / d * away; yield* walk(S, tx, tz); face(m, L.x, L.z); setDown(S); pose(m, "tend"); from = _v.copy(M.c).multiply(o.scale).applyQuaternion(o.quaternion).add(o.position).clone(); const q2 = o.quaternion.clone();
      yield* wait(S, 0.7, (k) => place(o, M, from.x + (L.x - from.x) * k, from.y + (L.y - from.y) * k, from.z + (L.z - from.z) * k, _q.copy(q2).slerp(q1, ease(k)))); pose(m);
    }
    place(o, M, L.x, L.y, L.z, q1); o.updateMatrixWorld(true); sfx("thud", { volume: 0.4 }); return L.i;
  }
  const within = (m, p, r) => Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < r;
  /* HE TAKES HOLD OF IT (entities/carry.js) and it goes where he goes: a wheel against the belly, a door or a
     hood at his side by its lower edge, a bumper on the shoulder, whatever is small in both arms. */
  function take(S, m, o, M, kind, kg) {
    const C = CBZ.carry, s = M.s, a = [s.x * o.scale.x, s.y * o.scale.y, s.z * o.scale.z], n = a.slice().sort((p, q) => p - q), z = o.scale.x || 1; if (!C || !m.char) return;
    const how = kind === "bump" || n[2] > 1.2 && n[1] < 0.5 ? "shoulder" : n[1] > 0.52 && kind !== "wheel" ? "sheet" : "arms";
    if (C(m.char, o, { how: how, keep: true, scale: z, hold: { kg: Math.min(24, kg || { wheel: 19, door: 22, hood: 16, bump: 8 }[kind] || 5), box: [s.x, s.y, s.z], mid: [M.c.x, M.c.y, M.c.z], disc: kind === "wheel" ? 1 : 0 } })) S.carry = { o: o, m: m };
  }
  // out of his arms, lying in the air where they had it
  function setDown(S) { const c = S.carry; S.carry = null; if (c && CBZ.carry.has(c.m.char, c.o)) { CBZ.carry.drop(c.m.char, c.o); if (c.o.parent !== world()) world().attach(c.o); } }
  let chainG = null, chainM = null;
  // what a broken-off job leaves falls to the floor (he let go of it), and goes with the chain once nobody looks
  const FALL = [];
  function unchain(S) { const c = S.chain; if (!c || !c.visible) return; if (S.chainJ) S.chainJ.off(); S.chainJ = CBZ.unseen(c, () => { c.visible = false; }); }
  function fall(S, o) { if (!o || !o.parent || FALL.some((f) => f.o === o)) return; o.updateMatrixWorld(true); FALL.push({ o: o, y: o.position.y - (_b.setFromObject(o).min.y - S.bay.y), v: 0 }); }
  function hoist(S) {
    if (S.chain && S.chain.parent) return S.chain;
    if (!chainG) { chainG = new THREE.CylinderGeometry(0.014, 0.014, 1, 5); chainM = new THREE.MeshLambertMaterial({ color: 0x55595e }); chainG._shared = chainM._shared = true; }
    const m = new THREE.Mesh(chainG, chainM); m.visible = false; m.name = "hoist"; world().add(m); return (S.chain = m);
  }
  function lay(S, it) { S.floor.push(it); if (it.mine) keep(S); return it; }
  function pick(S, it) { const i = S.floor.indexOf(it); if (i >= 0) S.floor.splice(i, 1); if (it.obj && it.obj.parent) it.obj.parent.remove(it.obj); restack(S, it.spot); if (it.mine) keep(S); }
  /* WHAT IS YOURS IS STILL THERE TOMORROW: written into the world's own record
     (the one garages are in), by shop; laid out again when the shop is. */
  const keyOf = (S) => Math.round(S.lot.cx) + "," + Math.round(S.lot.cz);
  function keep(S) {
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; if (!w) return; const L = S.floor.filter((p) => p.mine).map((p) => ({ id: p.id, kind: p.kind, fit: p.fit, name: p.name, pay: p.pay, kg: p.kg, stuff: p.stuff, body: p.body }));
    const C = w.chop || (w.chop = {}); if (L.length) C[keyOf(S)] = JSON.parse(JSON.stringify(L)); else delete C[keyOf(S)]; if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} }
  }
  let boxG = null, boxM = null;
  function again(S) {
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null, L = w && w.chop && w.chop[keyOf(S)]; if (!Array.isArray(L)) return;
    for (const q of L) {
      const f = q.fit ? fitOf(q.fit) : null; let o = null; if (q.fit && !f) continue;
      try { o = f && f.piece ? f.piece({ mods: f.stand ? f.stand(q.stuff) : {} }, null) : null; } catch (e) { o = null; }
      if (!o || !o.children.length) { if (!boxG) { boxG = new THREE.BoxGeometry(0.9, 0.42, 0.6); boxM = new THREE.MeshLambertMaterial({ color: 0x7d6240 }); boxG._shared = boxM._shared = true; } o = new THREE.Group(); o.add(new THREE.Mesh(boxG, boxM)); }      // (crated, for a thing that has no shape without its car)
      world().add(o); const M = measure(o), up = q.kind === "fit" || q.kind === "motor", s = lieAt(S, q.kind, up ? M.s.y : M.t); place(o, M, s.x, s.y, s.z, layQuat(M, S.bay.yaw, up)); S.floor.push(Object.assign({}, q, { obj: o, M: M, t: up ? M.s.y : M.t, spot: s.i, y: s.y, mine: true }));
    }
  }
  function restack(S, i) { const s = S.bay.spots[i]; if (!s) return; let y = S.bay.y; for (const p of S.floor) if (p.spot === i && p.obj) { p.obj.position.y += y + p.t / 2 - p.y; p.y = y + p.t / 2; y += p.t; } }

  // ---- THE JOBS ---------------------------------------------------------------------
  /* one part off the car: walk to it, work at it, carry it to the floor. */
  function* offOne(S, p, mine) {
    const c = S.car, motor = p.kind === "motor", at0 = spotOf(S, p.id);
    yield* walk(S, at0.sx, at0.sz);
    if (motor && CBZ.carHoodPose) yield* wait(S, 0.8, (t) => CBZ.carHoodPose(c, ease(t), CBZ.carEngine(c).rear ? "rear" : "front"));
    yield* labour(S, p.id, p.sec, "wrench");
    if (!S.car || dropIt(S)) return null;
    const o = CBZ.carDents && CBZ.carDents.take ? CBZ.carDents.take(c, p.id) : null; sfx(p.kind === "door" ? "door_open" : "thud", { volume: 0.5 });
    const pay = p.pay; let spot = 0, M = null;
    if (o) { world().add(o); S.loose = o; M = measure(o); spot = yield* bring(S, o, M, p.kind, motor); }
    if (motor && CBZ.carHoodPose && CBZ.carHoodState && CBZ.carHoodState(c) === "open") CBZ.carHoodPose(c, 0);
    const it = lay(S, { id: p.id, kind: p.kind, name: p.name, pay: pay, kg: p.kg, obj: o, M: M, t: M ? (motor ? M.s.y : M.t) : 0.2, spot: spot, y: o && M ? _v.copy(M.c).multiply(o.scale).applyQuaternion(o.quaternion).add(o.position).y : 0, mine: !!mine });
    if (!mine) paid(S, pay, p.name.charAt(0).toUpperCase() + p.name.slice(1) + ", " + money(pay) + ".");
    return it;
  }
  function paid(S, n, line) { if (n > 0 && CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); sfx("coin"); if (line) say(S, line); }
  // on to the lift, straight, from where you left it
  function* roll(S) {
    const c = S.car, B = S.bay, x0 = c.pos.x, z0 = c.pos.z, h0 = c.heading || 0; let h1 = B.yaw, d = h1 - h0; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2));
    if (Math.abs(d) > Math.PI / 2) { d -= Math.sign(d) * Math.PI; } h1 = h0 + d;
    // the posts stand behind the front doors, whichever way it came in
    const nose = Math.cos(h1 - B.yaw) > 0 ? 1 : -1, x1 = B.x + Math.sin(B.yaw) * 0.75 * nose, z1 = B.z + Math.cos(B.yaw) * 0.75 * nose, sec = Math.max(0.6, Math.hypot(x1 - x0, z1 - z0) / 1.1);
    yield* wait(S, sec, (t) => { const k = ease(t); c.pos.x = x0 + (x1 - x0) * k; c.pos.z = z0 + (z1 - z0) * k; c.heading = h0 + d * k; });
  }
  function* script(S, J) {
    const c = S.car; if (!J.placed) { yield* roll(S); }
    if (J.kind === "wait") return;
    if (S.hot && !S.halt) say(S, J.kind === "whole" ? "No papers, no questions. That's the price." : "Mind the door. This one is hot.");
    if (J.kind === "whole") {
      for (const p of ["front", "door:FL", "rear"]) { const s = spotOf(S, p); yield* walk(S, s.sx, s.sz); const m = manOf(S); face(m, s.x, s.z); yield* wait(S, 1.1); }
      const L = sheet(c), n = L.whole + extras(c); paid(S, n, (L.pct > 0.93 ? "Clean. " : "") + money(n) + "."); sold(S, c); return;
    }
    const low = J.fit && J.fit.low; yield* lift(S, low ? 0.12 : Math.max(0.3, Math.min(UP, S.bay.H - dims(c).height - 0.35)));
    if (J.kind === "strip") {
      // what you had bolted on comes off first, and stays yours
      for (const f of FITS) if (!S.halt && f.has && f.has(c) && f.off && (!J.only || (f.over || []).some((k) => J.only({ kind: k, id: k + ":x" })))) yield* unfit(S, f);
      let n = 0; const total = () => sheet(c).parts.filter((p) => !J.only || J.only(p));
      for (let L = total(); L.length && !S.halt && S.car === c; L = total()) { yield* offOne(S, L.sort(order)[0]); if (++n > 24) break; }
      if (!J.only && !S.halt && S.car === c) { yield* walk(S, spotOf(S, "rear").sx, spotOf(S, "rear").sz); yield* labour(S, "rear", 6, "cut"); const L = sheet(c); paid(S, L.shell, "And " + money(L.shell) + " for the shell."); sold(S, c); }
    } else if (J.kind === "right") {
      const L = sheet(c).right; for (const id of L.jobs) { if (S.halt) break; const s = spotOf(S, id === "body" ? "side" : id); yield* walk(S, s.sx, s.sz); yield* labour(S, id === "body" ? "side" : id, L.sec / L.jobs.length, id === "body" ? "cut" : "wrench"); }
      if (!S.halt) { mend(c); say(S, "Good as it left the factory."); } else if (J.price) paid(S, J.price * 0.5, "Half back, then.");
    } else if (J.kind === "paint") {
      const hex = J.color, a = new THREE.Color(c.color == null ? 0x808080 : c.color), b = new THREE.Color(hex), k = new THREE.Color(); let last = -1;
      for (const q of ["front", "door:FL", "rear", "door:FR"]) { const s = spotOf(S, q), i = ["front", "door:FL", "rear", "door:FR"].indexOf(q); yield* walk(S, s.sx, s.sz);
        yield* labour(S, q, 5, "spray", (t) => { const u = (i + t) / 4; if (u - last < 0.04) return; last = u; if (CBZ.cityRecolorCarBody) CBZ.cityRecolorCarBody(bodyOf(c), k.copy(a).lerp(b, u).getHex()); }); }
      c.color = hex; if (CBZ.cityRecolorCarBody) CBZ.cityRecolorCarBody(bodyOf(c), hex); say(S, "Give it an hour before you lean on it.");
    } else if (J.kind === "fit") yield* fitIt(S, J);
    else if (J.kind === "unfit") yield* unfit(S, J.fit);
    if (S.car) { const P = c._parts, stand = P && P.gone; yield* lift(S, stand ? LOW : 0); if (stand) c._cineLocked = true; }
  }
  // dear and quick first
  const order = (a, b) => b.pay / b.sec - a.pay / a.sec;
  function* fitIt(S, J) {
    const f = J.fit, c = S.car, bench = S.bay.rack, it = J.item; let o = null, M = null;
    if (!it && f.steps) {                                    // a job in pieces: each cut, carried and fixed by itself
      for (const q of f.steps(c, J.tier)) {
        if (S.halt || !S.car) break; const m = manOf(S), s = spotOf(S, q.at); let o = null, M = null; yield* walk(S, bench.x, bench.z); try { o = q.piece ? q.piece() : null; } catch (e) { o = null; }
        if (o) { M = measure(o); world().add(o); S.loose = o; place(o, M, bench.x, S.bay.y + 0.8, bench.z, o.quaternion.clone()); if (m && !far(S) && within(m, bench, 3)) take(S, m, o, M, "piece", 6); }
        yield* walk(S, s.sx, s.sz); setDown(S); if (!S.car) { if (o && o.parent) o.parent.remove(o); return; }
        q.put(); const g = c._plateG && o && c._plateG[o.userData.plate]; if (o) { if (g) yield* seatIt(S, o, M, g); if (o.parent) o.parent.remove(o); drop3(o); }
        yield* labour(S, q.at, q.sec, f.how || "wrench");
      }
      if (S.car) say(S, "That's on."); return;
    }
    // what is in the way comes off first and is yours
    if (f.instead) for (const id of f.instead(c, J.tier) || []) { const p = sheet(c).parts.find((q) => q.id === id); if (p) yield* offOne(S, p, true); }
    if (it) yield* walk(S, S.bay.spots[it.spot].x, S.bay.spots[it.spot].z); else yield* walk(S, bench.x, bench.z);
    try { o = it && it.obj ? it.obj : f.piece ? f.piece(c, J.tier) : null; } catch (e) { o = null; }
    if (it) { const i = S.floor.indexOf(it); if (i >= 0) S.floor.splice(i, 1); restack(S, it.spot); keep(S); }
    const s = spotOf(S, f.at || f.place), m = manOf(S);
    if (o) { S.loose = o; M = measure(o); if (!o.parent) { world().add(o); place(o, M, bench.x, S.bay.y + 0.6, bench.z, o.quaternion.clone()); }
      if (m && !far(S) && within(m, bench, 3)) take(S, m, o, M, "piece", f.kg); }
    yield* walk(S, s.sx, s.sz); setDown(S);
    if (o) { const c0 = _v.copy(M.c).multiply(o.scale).applyQuaternion(o.quaternion).add(o.position).clone(), y = S.bay.y + S.h + s.y; yield* wait(S, 0.8, (t) => place(o, M, c0.x + (s.x - c0.x) * t, c0.y + (y - c0.y) * t, c0.z + (s.z - c0.z) * t, o.quaternion)); if (o.parent) o.parent.remove(o); if (!it) drop3(o); }
    if (!S.car) return;
    if (it && f.back) f.back(c, it.stuff); else f.put(c, J.tier);
    yield* labour(S, f.at || f.place, f.sec, f.how || "wrench"); say(S, "That's on.");
  }
  // the last arm's length: from his hands to where it is going to sit (`g`, already there, unseen until it arrives)
  function* seatIt(S, o, M, g) {
    g.updateWorldMatrix(true, true); const q1 = g.getWorldQuaternion(new THREE.Quaternion()), p1 = _v.copy(M.c).applyQuaternion(q1).add(g.getWorldPosition(new V3())).clone(), q0 = o.quaternion.clone(), c0 = _v.copy(M.c).multiply(o.scale).applyQuaternion(q0).add(o.position).clone(); g.visible = false;
    yield* wait(S, 0.9, (t) => { const k = ease(t); place(o, M, c0.x + (p1.x - c0.x) * k, c0.y + (p1.y - c0.y) * k, c0.z + (p1.z - c0.z) * k, _q.copy(q0).slerp(q1, k)); }); g.visible = true;
  }
  function* unfit(S, f) {
    const c = S.car, s = spotOf(S, f.at || f.place); yield* walk(S, s.sx, s.sz); yield* labour(S, f.at || f.place, f.sec * 0.6, "wrench"); if (!S.car) return;
    const pay = f.worth ? Math.round(f.worth(c)) : 0; let o = null; try { o = f.piece ? f.piece(c, null) : null; } catch (e) { o = null; }
    const stuff = f.off(c); if (stuff == null) return; let M = null, spot = 0;
    if (o) { world().add(o); S.loose = o; if (!o.position.lengthSq()) o.position.set(s.x, S.bay.y + S.h + s.y, s.z); o.rotation.y = c.heading || 0; M = measure(o); place(o, M, s.x, S.bay.y + S.h + s.y, s.z, o.quaternion.clone()); spot = yield* bring(S, o, M, "fit", true); }
    lay(S, { id: "fit:" + f.id, kind: "fit", fit: f.id, name: f.name, pay: pay, kg: f.kg, obj: o, M: M, t: M ? M.s.y : 0.3, spot: spot, y: o && M ? _v.copy(M.c).applyQuaternion(o.quaternion).add(o.position).y : 0, mine: true, stuff: stuff, body: styleOf(c) });
  }
  const styleOf = (c) => (c.group && c.group.userData && c.group.userData.carStyle) || (c.model && c.model.name) || "";
  function drop3(o) { o.traverse((q) => { if (q.geometry && !q.geometry._shared) q.geometry.dispose(); }); }
  function mend(c) {
    c._kept = false; c.engineHp = 100; c._smoking = false; c._flats = 0; if (c._onFire && CBZ.cityCarExtinguish) { try { CBZ.cityCarExtinguish(c); } catch (e) {} }
    if (CBZ.cityCarUncrumple) CBZ.cityCarUncrumple(c); c.crumple = 0; c._parts = null; c._wreckRec = null; c._fluid = null;
    if (CBZ.engineBay) { const H = CBZ.engineBay.get(c, "front"); if (H) CBZ.engineBay.close(c, "front"); }
    if (CBZ.cityTyresMend) CBZ.cityTyresMend(c);
  }
  // his now. It stands where it stands until nobody can see it go
  function sold(S, c) {
    c.owned = false; c.stolen = false; c.ai = false; c._persist = true; c._playerLeft = false; c._chopHis = S; S.his.push(c);
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(2); S.soldHot = S.hot;
    if (S.hot && CBZ.cityCrime) CBZ.cityCrime(heat(), { type: "chop", x: S.bay.x, z: S.bay.z });
    c._sold = true; const h = S.h; release(S); if (h > 0.05) { c._heldBy = S.hold; c._cineLocked = true; }
  }
  const heat = () => (CBZ.CITY && CBZ.CITY.econ && CBZ.CITY.econ.chopHeat) || 14;
  /* SEEN BY THE LAW it is no rumour: its own word is the charge (wanted.js first-hand),
     one star for a stolen car on a lift, two for a dear one. A number alone does not do
     it: report() takes a one-star crime at 0.7 and never past its own star. */
  const dear = (S) => !!(S.car && S.car.model && (S.car.model.value || 0) >= 70000);
  const charge = (S) => ({ type: dear(S) ? "gta" : "chop", x: S.bay.x, z: S.bay.z, instant: true, firsthand: true }), weight = (S) => (dear(S) ? 120 : 60);

  function mount(S, car) {
    if (S.car === car) return true; if (S.car || S.job || tooBig(car)) return false;
    if (S.h > 0.05) { if (S.his.some((c) => c._heldBy === S.hold)) return false; S.h = 0; if (S.bay.lift) S.bay.lift(0); }
    if (CBZ.cityWakeCar) CBZ.cityWakeCar(car);
    const P = CBZ.player; if (P && P._vehicle === car && CBZ.cityExitVehicle) CBZ.cityExitVehicle();
    S.car = car; S.hot = !!car.stolen; S.tag = -1; S.seenT = 0; car._onLift = S; car._heldBy = S.hold; car._persist = true; car._cineLocked = true; car.v = car.vx = car.vz = 0; return true;
  }
  /* J: { kind: "whole" | "strip" | "right" | "paint" | "fit" | "unfit" | "wait",
          only(part), color, fit, tier, item, price } */
  function start(S, J, car) {
    if (S.job) return false; car = car || S.car; if (!car) return false;
    if (J.kind !== "wait" && !manOf(S)) { note("Nobody here to do it.", 1.8); return false; }
    if (notNow(car) && J.kind !== "whole") { say(S, "Not in daylight. Bring it back after eight."); return false; }
    if (S.car !== car) { if (S.car) { note("There is a car on the lift.", 1.6); return false; } if (tooBig(car)) { if (J.kind !== "whole") { note("That will not go on the lift.", 1.8); return false; } } }
    else J.placed = true;
    if (J.price > 0 && !(CBZ.city && CBZ.city.spend && CBZ.city.spend(J.price))) { note("That runs " + money(J.price) + ".", 1.8); return false; }
    if (S.car !== car && !mountAny(S, car, J)) { if (J.price > 0) CBZ.city.addCash(J.price); return false; }
    S.halt = false; S.sign = 0; S.coming = null; S.job = J; S.run = script(S, J); return true;
  }
  // (a truck too long for the lift is sold standing where it is)
  function mountAny(S, car, J) {
    if (!tooBig(car)) return mount(S, car);
    const P = CBZ.player; if (P && P._vehicle === car && CBZ.cityExitVehicle) CBZ.cityExitVehicle();
    S.car = car; S.hot = !!car.stolen; car._onLift = S; car._heldBy = S.hold; car._cineLocked = true; J.placed = true; return true;
  }
  function stop(S) { if (S.job) S.halt = true; }
  // the piece that was on its way when a job was broken off: it does not hang in the air
  function litter(S) {
    const o = S.loose; S.loose = null; setDown(S); unchain(S);
    if (!o || !o.parent || S.floor.some((p) => p.obj === o)) return;
    fall(S, o); CBZ.unseen(o, () => { if (o.parent) o.parent.remove(o); });
  }
  function endJob(S) { const m = manOf(S); litter(S); S.run = null; S.job = null; S.halt = false; pose(m); if (m && CBZ.cityErrand && m.controlled) homeward(S, m); if (S.car && S.h <= 0.05) S.car._cineLocked = false; }
  // back behind his counter, and then he is the keeper again
  function homeward(S, m) { const v = S.lot.building.vendorSpot; if (!v) { atPost(m, null); return; } S.home = { m: m, x: v.x, z: v.z, t: 0, face: v.face, way: round(S, m.pos, v.x, v.z) }; const q = S.home.way[0]; send(m, q.x, q.z); }
  // the keeper again (from where he got to, if something was in his way: city/keepers.js walks him the rest)
  function atPost(m, v) { CBZ.cityErrand.free(m); m.state = "idle"; if (!v || Math.hypot(m.pos.x - v.x, m.pos.z - v.z) < 0.9) { m._keepFree = false; if (v && v.face != null) { if (CBZ.cityPedFaceYaw) CBZ.cityPedFaceYaw(m, v.face, 1.5); else if (m.group) m.group.rotation.y = v.face; } } }

  // ---- WHO CAN SEE IT -----------------------------------------------------------------
  // the straight line from his eyes to the car, through the open door or not at all
  function sees(S, a, at) {
    const c = at ? { pos: at } : S.car, y0 = (a.pos.y || 0) + 1.62, y1 = at ? at.y : S.bay.y + S.h + 0.9, dx = c.pos.x - a.pos.x, dz = c.pos.z - a.pos.z, dy = y1 - y0, d = Math.hypot(dx, dy, dz); if (d > 48) return false; if (d < 3) return true;
    _hit.hit = false; if (CBZ.rayColliders) { try { CBZ.rayColliders(a.pos.x, y0, a.pos.z, dx / d, dy / d, dz / d, d - (at ? 0.6 : 1.6), _hit); } catch (e) { return false; } } return !_hit.hit;
  }
  function watch(S, dt) {
    if (!S.hot || !S.car || !S.job || S.halt) return;                          // (told to leave it, he is letting a car down: nothing to see in that)
    const v = S.car.model ? S.car.model.value || 0 : 0;
    if (S.tag === -1 && v >= 70000 && S.job.kind !== "whole") { S.tag = -2; S.tagIn = 9; }
    if (S.tag === -2 && (S.tagIn -= dt) <= 0) { S.tag = 60; say(S, "There's a tracker in this one. A minute, and they are at the door."); }
    if (S.tag > 0 && (S.tag -= dt) <= 0) { S.tag = -3; if (CBZ.cityReport) CBZ.cityReport(weight(S), charge(S)); }
    if ((S.seenT -= dt) > 0) return; S.seenT = 0.5;
    /* Behind the half-shut door he sees nothing. But a strip of light under a door at
       that hour is a sign too: somebody who can see it from the street for a while
       comes over and bends down. The man notices him first; you have ten seconds. */
    if (S.door > 0.8 && !S.coming) { const D = S.bay.doorAt, f = { x: D.x - Math.sin(S.bay.yaw) * 0.9, y: S.bay.y + 0.5, z: D.z - Math.cos(S.bay.yaw) * 0.9 }; let who = null; for (const a of CBZ.cityCops || []) if (a && !a.dead && a.pos && !(a.ko > 0) && (a.pos.x - D.x) * Math.sin(S.bay.yaw) + (a.pos.z - D.z) * Math.cos(S.bay.yaw) < -1 && Math.hypot(a.pos.x - D.x, a.pos.z - D.z) < 32 && sees(S, a, f)) { who = a; break; }
      S.sign = who ? (S.sign || 0) + 0.5 : Math.max(0, (S.sign || 0) - 0.5); if (S.sign >= 6) { S.coming = { a: who, t: 10 }; say(S, "Somebody is looking at our light. Leave it."); } }
    if (S.coming) { S.coming.t -= 0.5; if (S.coming.a.dead) S.coming = null; else if (S.coming.t <= 0) { S.coming = null; S.sign = 0; caught(S); return; } }
    for (const a of CBZ.cityCops || []) if (a && !a.dead && a.pos && !(a.ko > 0) && sees(S, a)) { caught(S); return; }
  }
  function caught(S) { S.seenT = 20; if (CBZ.cityCrime) CBZ.cityCrime(weight(S), charge(S)); say(S, "Law, at the door."); S.halt = true; }
  // the roller door: down to his hip while he works at night, up for a car
  function shut(S, dt) { const w = S.car && S.job && S.job.kind !== "wait" && night() ? 1 : 0, k = S.door || 0; if (k === w) return; if (k === 0 || k === 1) sfx("rumble", { volume: 0.3, pitch: 1.4 }); S.door = w > k ? Math.min(1, k + dt / 2.2) : Math.max(0, k - dt / 2.2); if (S.bay.door) S.bay.door(S.door); }

  function tick(S, dt) {
    S.dt = dt; const m = manOf(S), P = CBZ.player;
    if (S.home) { const H = S.home, q = H.way[0], d = Math.hypot(H.m.pos.x - q.x, H.m.pos.z - q.z); H.t += dt; if (!H.m.dead && H.way.length > 1 && d < 0.6) { H.way.shift(); send(H.m, H.way[0].x, H.way[0].z); } else if (H.m.dead || H.t > 26 || (q.last && d < 0.5) || S.job) { if (!H.m.dead && !S.job && CBZ.cityErrand) atPost(H.m, H); S.home = null; } }
    // somebody is shooting at him: he lets it fall and runs like anybody (he takes the job up again after: what hangs on the hoist hangs there till then)
    if (S.job && m && m.controlled && ((S.hp != null && m.hp < S.hp - 1) || m.alarmed > 0)) { S.scared = 14; pose(m); const c = S.carry; setDown(S); if (c) fall(S, c.o); if (CBZ.cityErrand) CBZ.cityErrand.free(m); }
    S.hp = m ? m.hp : null;
    shut(S, dt); if (!S.job) { S.sign = 0; S.coming = null; }
    if (S.scared > 0) S.scared -= dt;
    else if (S.run) {
      if (!m && S.job.kind !== "wait" && S.lot.building.vendor && S.lot.building.vendor.dead) S.halt = true;
      let r = null; try { r = S.run.next(); } catch (e) { console.error("[chop shop]", e); r = { done: true }; }
      if (r.done) endJob(S);
    }
    if (S.car) { seat(S); watch(S, dt); if (S.car.dead || !S.car.group || !S.car.group.parent) { S.run = null; S.job = null; release(S); } }
    // what is his goes when nobody can see it go
    for (let i = S.his.length - 1; i >= 0; i--) { const c = S.his[i];
      if (c.player || c.stolen || c.owned) { S.his.splice(i, 1); c._chopHis = null; if (c._heldBy === S.hold) c._heldBy = null; continue; }
      if (P && Math.hypot(P.pos.x - c.pos.x, P.pos.z - c.pos.z) > 24 && (!CBZ.leave || CBZ.leave.unseen(c.pos))) { S.his.splice(i, 1); c._heldBy = null; if (CBZ.cityScrapCar) CBZ.cityScrapCar(c); if (S.h > 0 && !S.car) { S.h = 0; if (S.bay.lift) S.bay.lift(0); } } }
    for (let i = S.floor.length - 1; i >= 0; i--) { const p = S.floor[i]; if (p.mine) continue; if (P && Math.hypot(P.pos.x - S.bay.x, P.pos.z - S.bay.z) > 24 && (!p.obj || !CBZ.leave || CBZ.leave.unseen(p.obj.position))) { pick(S, p); if (p.obj) drop3(p.obj); } }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(37.3, function (dt) {
    if (g.mode !== "city") return;
    for (let i = FALL.length - 1; i >= 0; i--) { const f = FALL[i]; f.v += 9.8 * dt; f.o.position.y = Math.max(f.y, f.o.position.y - f.v * dt); if (f.o.position.y <= f.y || !f.o.parent) FALL.splice(i, 1); }
    shops.forEach(function (S) { if (S.car || S.job || S.home || S.door || S.his.length || S.floor.length) tick(S, dt); });
  });

  // ---- WHAT YOU CAN ASK FOR ------------------------------------------------------------
  const CANS = [["black", 0x15171a], ["white", 0xe8e8ec], ["silver", 0x9aa0a6], ["red", 0xb02a2a], ["blue", 0x1f5fb0], ["green", 0x2f6b45], ["sand", 0xb8a37a], ["grey", 0x4a4f55]], RESPRAY = 1200;
  // never the colour it is: two cans that are plainly another car's
  function cans(car) {
    const a = new THREE.Color(car.color == null ? 0x808080 : car.color), d = (h) => { const b = new THREE.Color(h); return Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b); };
    return CANS.filter((c) => c[1] !== car.color && d(c[1]) > 0.22).sort((x, y) => d(y[1]) - d(x[1])).slice(0, 2);
  }
  /* ONE WORD LEADS TO THE NEXT (owner, 2026-12-23: no "More"). Nothing here has more than three words at once: a word is
     { label, run, kids, price }, and a word with `kids` leads to the next three. The man: Sell car / Strip / Fit. The side of the car
     one stands at: Fit / Repair / Paint (the parts that go there, the colours). More parts than three for one place: grouped by
     what they are (see KIND). Dearest last. */
  const plural = { door: "doors", wheel: "wheels", bump: "bumpers" };
  const byPrice = (L) => L.slice().sort((a, b) => (a.price || 0) - (b.price || 0));
  /* WHAT THE PARTS ARE, in a mechanic's words. A set of more than three is grouped by that (Bumpers / Plates / Weapons / Engine /
     Wheels / Lights), and a kind with one part is that part itself. Past that, by price: "$1,200 to $5,000". */
  const KIND = { bar: "Bumpers", wedge: "Bumpers", booster: "Engine", perf: "Engine", quiet: "Exhaust", runflat: "Wheels", lift: "Wheels", glow: "Lights", launcher: "Weapons", "gun-roof": "Weapons", "gun-bed": "Weapons" };
  const BROAD = { Bumpers: "Armour", Plates: "Armour", Exhaust: "Engine", Weapons: "Weapons", Engine: "Engine", Wheels: "Wheels", Lights: "Lights" };
  const kindOfFit = (f) => KIND[f.id] || (/^plates/.test(f.id) ? "Plates" : f.name.charAt(0).toUpperCase() + f.name.slice(1));
  function sets(R) {
    R = byPrice(R.filter(Boolean)); if (R.length <= 3) return R;
    for (const key of ["kind", "broad"]) {
      const G = []; for (const r of R) { const k = key === "kind" ? r.kind : BROAD[r.kind] || r.kind; let g = G.find((x) => x.k === k); if (!g) G.push(g = { k: k, rows: [] }); g.rows.push(r); }
      if (G.length >= 2 && G.length <= 3) return G.map((g) => (g.rows.length === 1 ? g.rows[0] : { label: g.k, price: Math.max.apply(null, g.rows.map((r) => r.price || 0)), kids: () => sets(g.rows) }));
    }
    const n = Math.ceil(R.length / 3), C = []; for (let i = 0; i < R.length; i += n) C.push(R.slice(i, i + n));
    return C.map((c) => (c.length === 1 ? c[0] : { label: money(c[0].price || 0) + " to " + money(c[c.length - 1].price || 0), price: c[c.length - 1].price, kids: () => sets(c) }));
  }
  function sellRow(S, L, only, name) {
    const P = L.parts.filter(only); if (!P.length) return null; const n = P.reduce((a, p) => a + p.pay, 0);
    return { label: "Sell " + (P.length > 1 && plural[P[0].kind] ? plural[P[0].kind] : name || W.PART[P[0].kind].name) + " " + money(n), price: n, run: () => start(S, { kind: "strip", only: only }) };
  }
  // what goes at one place: a fit is a word of its own when it has several tiers (Bumper -> ram bar / heavy / stock)
  function fitRows(S, place) {
    const R = [], car = S.car;
    for (const f of FITS) { if (f.place !== place || (f.when && !f.when(car))) continue; let L = []; try { L = f.rows(car) || []; } catch (e) { L = []; }
      const kind = kindOfFit(f), G = [];
      const mine = S.floor.find((p) => p.fit === f.id && p.mine && (!f.sameBody || p.body === styleOf(car)));
      if (mine && !(f.has && f.has(car))) G.push({ label: "Fit " + f.name + " " + money(f.labour || 400), price: f.labour || 400, run: () => start(S, { kind: "fit", fit: f, item: mine, price: f.labour || 400 }) });
      for (const q of L) G.push({ label: q.label + " " + money(q.price), price: q.price, run: () => (q.run ? pay(S, q) : start(S, { kind: "fit", fit: f, tier: q.tier, price: q.price })) });
      if (f.has && f.has(car)) G.push({ label: "Remove " + f.name, price: 0, run: () => start(S, { kind: "unfit", fit: f }) });
      for (const g of G) { g.kind = kind; R.push(g); } }
    return R;
  }
  function pay(S, q) { if (!(CBZ.city && CBZ.city.spend && CBZ.city.spend(q.price))) { note("That runs " + money(q.price) + ".", 1.8); return; } q.run(); }
  const fitWord = (R) => R.length ? [{ label: "Fit", price: 0, kids: () => sets(R) }] : [];
  // Strip: everything, or one part of it (front, then the rest)
  function stripWord(S, c, L, go) {
    if (notNow(c)) return [{ label: "Strip at night", run: go({ kind: "strip" }) }];
    if (!(L.strip > 0)) return [];
    const front = sets([sellRow(S, L, (p) => p.kind === "motor"), sellRow(S, L, (p) => p.kind === "hood")]), rest = sets([sellRow(S, L, (p) => p.kind === "door"), sellRow(S, L, (p) => p.kind === "wheel"), sellRow(S, L, (p) => p.kind === "bump")]);
    const kids = [{ label: "Strip all " + money(L.strip + L.shell), run: go({ kind: "strip" }) }];
    if (front.length) kids.push(front.length === 1 ? front[0] : { label: "Front", kids: () => front });
    if (rest.length) kids.push(rest.length === 1 ? rest[0] : { label: "Sides", kids: () => rest });
    return [{ label: "Strip " + money(L.strip + L.shell), kids: () => kids }];
  }
  // `car` null: it is on the lift already
  function whole(S, car) {
    const c = car || S.car, L = sheet(c), R = [], go = (J) => () => start(S, J, c), big = tooBig(c); if (!L) return R;
    if (car && !big && !notNow(c)) R.push({ label: "Lift car", run: go({ kind: "wait" }) });
    R.push({ label: "Sell car " + money(L.whole + extras(c)), run: go({ kind: "whole" }) });
    if (big) return R;
    R.push.apply(R, stripWord(S, c, L, go));
    return R.concat(car ? [] : fitWord(fitRows(S, "man")));
  }
  // at a side of the car: Fit / Repair / Paint
  function sideWords(S, place) {
    const c = S.car, L = sheet(c), R = [], go = (J) => () => start(S, J, c); R.push.apply(R, fitWord(fitRows(S, place)));
    if (!L || tooBig(c) || notNow(c)) return R;
    if (L.right.jobs.length && L.right.cost < (c.model ? c.model.value || 3000 : 3000)) R.push({ label: "Repair " + money(L.right.cost), run: go({ kind: "right", price: L.right.cost }) });
    const K = cans(c); if (K.length) R.push({ label: "Paint", kids: () => K.map((k) => ({ label: "Paint " + k[0] + " " + money(RESPRAY), price: RESPRAY, run: go({ kind: "paint", color: k[1], price: RESPRAY }) })) });
    return R;
  }
  function rowsAt(S, where) {
    if (where === "wheel") { const c = CBZ.player._vehicle; return c ? whole(S, c) : []; }
    if (S.job) return S.halt || S.job.kind === "whole" || S.job.kind === "wait" ? [] : [{ label: "Stop work", run: () => stop(S) }];
    if (where === "man") return S.car ? whole(S, null) : [];
    if (where.pay != null) { const it = where; return it.mine ? [{ label: "Sell " + it.name + " " + money(it.pay), run: () => { pick(S, it); if (it.obj) drop3(it.obj); paid(S, it.pay, money(it.pay) + "."); } }] : []; }
    return S.car ? sideWords(S, where === "left" || where === "right" ? "side" : where) : [];
  }
  let memo = { S: null, w: null, t: -1e9, R: [] };
  function rows(S, w) { const now = CBZ.now || 0; if (memo.S === S && memo.w === w && now - memo.t < 250 && now >= memo.t) return memo.R; memo = { S: S, w: w, t: now, R: rowsAt(S, w) }; return memo.R; }
  // a word and what leads on from it (CBZ.interactions: `next`)
  const sayOf = (r) => { const s = r ? r.label : "", K = CBZ.cityVerbWord; if (K && K.keep) K.keep(s); return s; };
  function toWord(r) { return { id: "chop-" + String(r.label).toLowerCase().replace(/[^a-z]+/g, "-"), label: sayOf(r), fn: () => { memo.t = -1e9; if (r.run) r.run(); }, next: r.kids ? () => r.kids().map(toWord) : null }; }
  // where round the car on the lift is this
  function placeAt(S, x, z) {
    const c = S.car, D = dims(c), h = c.heading || 0, dx = x - c.pos.x, dz = z - c.pos.z, lx = Math.cos(h) * dx - Math.sin(h) * dz, lz = Math.sin(h) * dx + Math.cos(h) * dz, w = D.width / 2, l = D.length / 2;
    if (Math.abs(lx) > w + 1.9 || Math.abs(lz) > l + 1.9) return null;
    return Math.abs(lz) > l - 0.35 && Math.abs(lx) < w + 0.5 ? (lz > 0 ? "front" : "rear") : lx > 0 ? "left" : "right";
  }
  function slots(id, n) {
    const out = []; for (let i = 0; i < n; i++) out.push({ id: id + i, wheel: i > 0, thumb: i === 1, slot: i ? undefined : "e", prio: 30 - i, forceYes: true, canShow: (t) => !!(t && rows(t.S, t.where)[i]),
      label: (t) => sayOf(t && rows(t.S, t.where)[i]), onSelect: (t) => { const r = t && rows(t.S, t.where)[i]; memo.t = -1e9; if (r && r.run) r.run(); },
      next: (t) => { const r = t && rows(t.S, t.where)[i]; return r && r.kids ? r.kids().map(toWord) : null; } });
    return out;
  }
  const target = (S, where, key, x, z) => { const t = S.tg[key] || (S.tg[key] = { S: S }); t.where = where; t.x = x; t.z = z; t._keepClear = where !== "wheel" ? S.car : null; t.pos = { x: x, y: S.bay.y + 1, z: z }; return t; };
  function wire() {
    if (wire.done || !CBZ.interactions || !CBZ.interactions.registerZone) return; wire.done = true; const I = CBZ.interactions;
    I.registerZone({ id: "zone-chop-wheel", thumb: "seat", kind: "chopbay", prio: 14, driving: true, options: slots("chop-wheel-", 3), find: function (x, z) {
      const c = CBZ.player && CBZ.player._vehicle; if (!c || Math.abs(c.v || 0) > 2) return null; let best = null;
      shops.forEach((S) => { if (S.job || S.car || !S.bay) return; const dx = x - S.bay.x, dz = z - S.bay.z, B = S.bay, f = dx * Math.sin(B.yaw) + dz * Math.cos(B.yaw), a = dx * Math.cos(B.yaw) - dz * Math.sin(B.yaw); if (Math.abs(f) < 3.6 && Math.abs(a) < 2.0) best = S; });
      return best ? target(best, "wheel", "wheel", best.bay.x, best.bay.z) : null; } });
    I.registerZone({ id: "zone-chop-car", thumb: true, kind: "chopcar", prio: 66, radius: 3.4, options: slots("chop-car-", 3), find: function (x, z) {
      let t = null; shops.forEach((S) => { if (t || !S.bay || Math.hypot(x - S.bay.x, z - S.bay.z) > 9) return;
        let near = null, bd = 1.25; for (const p of S.floor) if (p.mine && p.obj) { const s = S.bay.spots[p.spot], d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; near = p; } }
        if (near) { t = target(S, near, "part", S.bay.spots[near.spot].x, S.bay.spots[near.spot].z); return; }
        const w = S.car ? placeAt(S, x, z) : null; if (w) { const s = spotOf(S, w === "left" ? "door:FL" : w === "right" ? "door:FR" : w); t = target(S, w, w, s.x, s.z); } }); return t; } });
    if (I.describe) { I.describe("chopbay", () => ({ label: "Lift", note: "" })); I.describe("chopcar", (t) => ({ label: t && t.where && t.where.name ? t.where.name.charAt(0).toUpperCase() + t.where.name.slice(1) : "Car", note: "" })); }
    // the man: what concerns the whole car
    const shopOf = (v) => (v && v.vendor && v.vendor.kind === "chop" ? shops.get(v.vendor) : null), his = (v) => { const S = shopOf(v); return S && S.bay && (S.car || S.job) ? rows(S, "man") : null; };
    I.register("ped:vendor", { id: "chop-how", slot: "i", prio: 90, canShow: (v) => { const S = shopOf(v); return !!S && !!S.bay && !S.car && !S.job; }, label: "Ask price", onSelect: (v) => { if (CBZ.citySay) CBZ.citySay(v, "Drive it in and on to the lift. I'll look at it.", "#ffffff", 2.6); } });
    for (let i = 0; i < 3; i++) I.register("ped:vendor", { id: "chop-man-" + i, slot: ["i", "j", "k"][i], prio: 90 - i, forceYes: true, canShow: (v) => { const R = his(v); if (R && v) v._keepClear = shopOf(v).car; return !!(R && R[i]); }, label: (v) => { const R = his(v); return sayOf(R && R[i]); }, onSelect: (v) => { const R = his(v), r = R && R[i]; memo.t = -1e9; if (r && r.run) r.run(); },
      next: (v) => { const R = his(v), r = R && R[i]; return r && r.kids ? r.kids().map(toWord) : null; } });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(99.7, function () { if (g.mode === "city") wire(); });

  CBZ.chopShop = { shops: shops, open: open, close: close, forget: forget, at: at, letGo: letGo, start: start, stop: stop, fits: fits, fitOf: fitOf, FITS: FITS, rows: rowsAt, sheet: sheet, sees: sees, tick: tick, cans: cans, mount: mount };
})();
