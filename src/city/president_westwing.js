/* ============================================================
   city/president_westwing.js — THE PEOPLE WHO RUN THE WING.
   (the President game)

   The building had a Chief, a press secretary and a Vice President, and
   nobody who worked for them. A folder appeared on the desk and a signed one
   was gone. Five people have those jobs now, each at a real desk:

     STAFF SECRETARY      the paper. Every folder that reaches the desk is
                          carried there: he takes it off his own, knocks on the
                          office door, waits while you talk, comes round the end
                          of the desk and lays it at your left hand. What you
                          have signed lies at the desk's edge until he fetches it.
     DEPUTY CHIEF         at the Chief's desk, a mug going cold
     SPEECHWRITER         at the table there, always behind
     COMMUNICATIONS       in the press office, downstairs
     RECEPTION            in the lobby; gets up when somebody walks in

   They come in at seven and go home at half past seven; the Staff Secretary and
   whoever is behind stay on. They tire. They take papers to each other, stand
   in the outer office and talk about what the country did this week and what
   you did about it, lower their voices when you come in, and quarrel.

   WHAT YOU SIGN COSTS PEOPLE. Each of them believes something (his view), and
   every order in the world's log is held against it. One who has had enough
   comes in with a letter instead of a folder. Ask him to stay and he may. If
   not, or if you dismiss him, he packs his desk into a cardboard box, somebody
   says goodbye, and he walks out with it. A new face has the desk next day.

   PUBLIC  CBZ.presWing = { bring(f, landed), signed(m, state), fetch(cb),
     takeBack(ped), staff(), scene(name), audit() }
   LOAD: after city/president_body.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, CC = CBZ && CBZ.presCast;
  if (!CC || CBZ.presWing) return;
  const PG = CBZ.presGame, PO = function () { return CBZ.presidentOffice || null; };
  const W = function () { return PG.state(); }, me = function () { const S = W(); return S ? S.c[PG.me()] : null; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const rnd = Math.random, pick = function (a) { return a[Math.floor(rnd() * a.length) % a.length]; }, first = function (n) { return String(n || "").split(" ")[0]; };
  const LIGHT = !!CBZ.touchMode;                      // a phone carries three of them, not five

  // view: what he will not swallow
  const JOBS = [
    { key: "runner", title: "Staff Secretary", view: "order", room: "outeroffice", pose: ["presWrite", "presRead", "presWrite"] },
    { key: "deputy", title: "Deputy Chief of Staff", view: "votes", room: "chiefofstaff", at: "desk", pose: ["presRead", "presChin", "presWrite"] },
    { key: "speech", title: "Speechwriter", view: "people", room: "chiefofstaff", at: "table", pose: ["presWrite", "presChin", "presWrite", "presRead"] },
    { key: "comms", title: "Communications Director", view: "truth", room: "pressoffice", pose: ["presRead", "presWrite", "presTable"], off: LIGHT },
    { key: "front", title: "Receptionist", view: "order", room: "lobby", pose: ["presTable", "presWrite", "presRead"], off: LIGHT },
  ].filter(function (j) { return !j.off; });
  let R = null; const TEAM = {}, SEEN = { n: 0 };

  // ---- where they sit: the wing's own desks, found among its chairs
  function rooms() {
    if (R) return R;
    const O = PO(), of = CC.room("ovaloffice"), oo = CC.room("outeroffice"), cs = CC.room("chiefofstaff"), cab = CC.room("cabinetroom"), pr = CC.room("pressroom"); if (!O || !of || !oo || !cs || !cab || !pr || !O.doorway || !O.doorway()) return null;
    const box = function (r) { return CC.seats(r.x - r.w / 2, r.x + r.w / 2, r.z - r.d / 2, r.z + r.d / 2, r.floorY); };
    const sofa = function (s) { return /sofa|couch|bench|armchair/.test(String(s.kind)); }, far = function (L, q) { return L.slice().sort(function (a, b) { return CC.hyp(b, q) - CC.hyp(a, q); })[0] || null; };
    const sec = oo.landmarks.secretary || of.landmarks.secretaryDesk, desks = box(oo).filter(function (s) { return !sofa(s) && CC.hyp(s, sec) > 1.8; });
    const C = box(cs).filter(function (s) { return !sofa(s); }), pack = function (s) { return C.filter(function (q) { return q !== s && CC.hyp(q, s) < 2.6; }).length; };
    C.sort(function (a, b) { return pack(a) - pack(b); });                                         // (a desk's chair stands alone, a table's in company)
    const y = cab.floorY, G = CC.seats(cab.x - 22, cab.x + 16, cab.z - 6, cab.z + 20, y).filter(function (s) { return !sofa(s); });
    const lob = cab.landmarks.lobby, pod = pr.landmarks.podium;
    const front = G.filter(function (s) { return CC.hyp(s, lob) < 8 && s.x > pr.x + pr.w / 2 && s.x > cab.x + cab.w / 2; }).sort(function (a, b) { return CC.hyp(a, lob) - CC.hyp(b, lob); })[0];
    const comms = G.filter(function (s) { return s.x < pod.x - 1.4; }).sort(function (a, b) { return CC.hyp(a, pod) - CC.hyp(b, pod); })[0];
    R = { y: of.floorY, g: y, oval: of, outer: oo, door: O.doorway(), seat: { runner: far(desks, sec), deputy: C[0] || null, speech: C.find(function (s) { return C[0] && CC.hyp(s, C[0]) > 2 && pack(s) > 0; }) || null, front: front || null, comms: comms || null }, lobby: { x: lob.x, y: y, z: lob.z } };
    const D = R.door, cl = function (x, z, r) { return O.standableAt(x, z, R.y, r || 0.36); };
    // where people stop to talk: clear of the way in, in the outer office
    R.talk = []; for (let x = oo.x - oo.w / 2 + 0.8; x < oo.x + oo.w / 2 - 0.8; x += 0.5) for (let z = oo.z - oo.d / 2 + 0.8; z < oo.z + oo.d / 2 - 0.8; z += 0.5) if (cl(x, z, 0.5) && cl(x + 0.95, z, 0.45) && CC.hyp({ x: x, z: z }, D.out1) > 1.8 && CC.hyp({ x: x, z: z }, D.out1) < 7) R.talk.push({ x: x, y: R.y, z: z });
    const s = CBZ.presidency.site ? CBZ.presidency.site() : null, d = s && s.security && s.security.doors ? s.security.doors.wing : null;
    R.out = d ? { x: d.x - d.nx * 5.4, y: 0.1, z: d.z - d.nz * 5.4 } : null;
    return R;
  }
  const topY = function (s) { return s.y + 0.76; };

  // ---- the desk in the Oval, in the world
  const _v = new THREE.Vector3();
  function onDesk(x, y, z) { const f = PO().deskFrame && PO().deskFrame(); if (!f) return null; f.updateWorldMatrix(true, false); f.localToWorld(_v.set(x, y, z)); return { x: _v.x, y: _v.y, z: _v.z }; }
  function deskYaw() { const a = onDesk(0, 0, 0), b = onDesk(0, 0, 1); return a && b ? Math.atan2(b.x - a.x, b.z - a.z) : 0; }
  // he stands at the desk's left end, where the pile is; or before it, if something is in the way
  function deskSpot() {
    const L = [[-1.50, 0.12], [-1.56, -0.12], [-1.46, -0.40], [-0.80, -1.12], [-0.30, -1.16]];
    for (const q of L) { const w = onDesk(q[0], 0, q[1]); if (w && PO().standableAt(w.x, w.z, R.y, 0.27)) return { x: w.x, y: R.y, z: w.z, end: q[0] < -1.2 }; }
    return null;
  }
  // a place for a signed folder that nothing on the desk already has
  const OUT = [];                                   // { mesh, at }
  function outSpot() {
    if (OUT.length) { const b = OUT[0].at; return { x: b.x, y: b.y + OUT.length * 0.0148, z: b.z }; }
    let P = []; try { P = PO().deskParts(); } catch (e) {}
    const L = [[-0.78, -0.30], [-0.74, -0.38], [-0.50, -0.40], [-0.22, -0.42], [0.22, -0.42], [0.50, -0.40]];
    for (const q of L) if (!P.some(function (b) { return b.min[1] < 0.12 && q[0] - 0.13 < b.max[0] && q[0] + 0.13 > b.min[0] && q[1] - 0.165 < b.max[2] && q[1] + 0.165 > b.min[2] && b.max[0] - b.min[0] < 1.2; })) return onDesk(q[0], 0.004, q[1]);
    return null;
  }

  // ================================================================ THE PAPER
  const IN = []; let going = null, idleSign = 0;
  function bring(f, landed) {
    const A = TEAM.runner; if (!A || !CC.fit(A) || !CC.quiet() || !rooms() || A.lent || A.leaving) return false;
    IN.push({ f: f, landed: landed, at: CBZ.now || 0 }); return true;
  }
  function land(b) { try { b.landed(); } catch (e) {} }
  function signed(m, state) {
    const at = rooms() && CC.here() ? outSpot() : null; if (!at || OUT.length >= 4) return;
    OUT.push({ mesh: CC.put("shut", at, deskYaw()), at: at, id: m && m.id, state: state }); CC.sfx("paper", at, 0.25); idleSign = 14 + rnd() * 10;
  }
  const SAYS = { economy: "From the Treasury, sir.", security: "This one is marked urgent, sir.", people: "For your signature, sir." };
  // at the office door, on its frame. full: both his arms are
  function rap(A, full, arm) {
    const D = R.door, n = { x: D.ox, z: D.oz }, side = { x: -n.z, z: n.x }, at = { x: D.door.x + n.x * 0.16 + side.x * 0.62, y: R.y + 1.32, z: D.door.z + n.z * 0.16 + side.z * 0.62 };
    if (full || CC.hyp(A.p.pos, at) > 1.35) CC.sfx("thud", at, 0.4); else CC.knock(A.p, at, n, { arm: arm || "r" });
  }
  function* paper(T) {
    const A = TEAM.runner, O = PO(), P = CBZ.player; going = T; A.busy = "paper";
    try {
      const batch = IN.slice(), many = batch.length > 1, fetch = !batch.length;
      yield* CC.standS(A); if (!CC.fit(A)) return;
      if (!fetch) {
        // off his own desk
        const s = A.seat0, F = s ? { x: Math.sin(s.face), z: Math.cos(s.face) } : null;
        if (s && Math.hypot(A.p.pos.x - s.x, A.p.pos.z - s.z) < 1.6) { const t = { x: s.x + F.x * 0.62, y: topY(s), z: s.z + F.z * 0.62 }; CC.turn(A, t); yield 0.5; let ok = 0; CC.take(A.p, t, s.face + Math.PI, many ? "stack" : "folder", { end: function () { ok = 1; } }); yield [function () { return ok; }, 3]; }
        if (!CC.holding(A.p)) CC.carry(A.p, many ? "stack" : "folder");
      }
      const D = R.door, wait = { x: D.out1.x, y: R.y, z: D.out1.z };
      if (!(yield* CC.walkS(A, wait))) return;
      CC.turn(A, D.door); yield 0.35;
      if (CC.here()) {
        // three knuckles on the frame, and he looks whether you are on the telephone
        rap(A, many);
        yield 1.1; let t = 0; while (CC.busy() && t < 40) { yield 0.5; t += 0.5; if (t === 14) CC.pulse(A, null, 0.1); }
      }
      const q = deskSpot(); if (!q || !(yield* CC.walkS(A, q))) return;
      const yaw = deskYaw();
      if (!fetch && batch.length) {
        const pile = q.end ? onDesk(-0.78, 0, 0.18) : onDesk(-0.52, 0, -0.36); CC.turn(A, pile); yield 0.45;
        let done = 0; CC.layDown(A.p, pile, yaw, { touch: function () { for (const b of batch) { const i = IN.indexOf(b); if (i >= 0) IN.splice(i, 1); land(b); } }, end: function () { done = 1; } });
        yield 0.5; const k = batch[0].f.m, more = IN.length; if (CC.near(A.p.pos, 6)) CC.say(A, many ? cap(count(batch.length)) + " for you, sir." : k.kind && SAYS[k.kind] && rnd() < 0.7 ? SAYS[k.kind] : A.tired > 0.8 ? "One more, sir. I'm sorry." : "This just came up, sir."); void more;
        yield [function () { return done; }, 4]; yield 0.4;
        // a law is worth a picture (city/president_signing.js)
        if (CBZ.presSign && CC.fit(A)) { for (const b of batch) CBZ.presSign.laid(b.f); const law = CBZ.presSign.due(); if (law) yield* CBZ.presSign.offer(A, law); }
      }
      if (OUT.length && CC.fit(A)) {
        const top = OUT[OUT.length - 1]; CC.turn(A, top.at); yield 0.45; let ok = 0; const n = OUT.length;
        CC.take(A.p, top.at, yaw, n > 1 ? "stack" : "folder", { touch: function () { while (OUT.length) CC.free(OUT.pop().mesh); }, end: function () { ok = 1; } }); yield [function () { return ok; }, 3];
        if (CC.near(A.p.pos, 6) && rnd() < 0.6) CC.say(A, n > 1 ? "I'll get these out today." : "It goes out within the hour.");
      }
      // out, and what is signed goes to the deputy
      const B = TEAM.deputy;
      if (CC.holding(A.p) && B && CC.fit(B) && B.st === "sit" && !B.busy && rnd() < 0.8) yield* deliver(A, B); else if (CC.holding(A.p)) { yield* CC.walkS(A, wait); }
    } finally {
      // whatever stopped him, what he was bringing is not lost
      const stale = IN.splice(0); if (T.done || !CC.fit(A)) for (const b of stale) land(b); else for (const b of stale) IN.push(b);
      if (CC.live(A)) { CC.drop(A.p); } A.busy = null; going = null;
    }
  }
  function count(n) { return ["no", "one", "two", "three", "four", "five"][n] || String(n); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // a paper from one to another at his desk: he looks up, takes it, one word
  function* deliver(A, B) {
    const s = B.seat0, F = { x: Math.sin(s.face), z: Math.cos(s.face) }; let q = null;
    for (const k of [[1.55, 0], [1.5, 0.5], [1.5, -0.5], [0.2, 1.05], [0.2, -1.05]]) { const x = s.x + F.x * k[0] + F.z * k[1], z = s.z + F.z * k[0] - F.x * k[1]; if (PO().standableAt(x, z, s.y, 0.3)) { q = { x: x, y: s.y, z: z }; break; } }
    if (!q || !(yield* CC.walkS(A, q)) || !CC.fit(B)) return false;
    CC.turn(A, s); yield 0.5; const at = { x: s.x + F.x * 0.75, y: topY(s), z: s.z + F.z * 0.75 }; let ok = 0, m = null;
    CC.pose(B, "presTable"); CC.layDown(A.p, at, s.face + Math.PI, { leave: true, touch: function (k) { m = k; }, end: function () { ok = 1; } }); yield [function () { return ok; }, 4];
    const L = pick([["@He signed it.", "All of it?"], ["This goes out today.", "Everything goes out today."], ["@He wants it done tonight.", "Of course @he does."]]);
    if (heard(A)) { CC.say(A, L[0]); yield CC.talkT(L[0]); CC.say(B, L[1]); CC.pose(B, "presRead"); yield CC.talkT(L[1]); }
    CC.pose(B, "presWrite"); const T0 = CC.run(function* () { yield 16 + rnd() * 20; }, { off: function () { if (m) CC.free(m); } }); void T0; return true;
  }
  const heard = function (A) { return CC.near(A.p.pos, 15); };
  // a law he laid down while the room was full of people: he comes back about it when it is not
  function* about(A, f) {
    A.busy = "about"; try {
      yield* CC.standS(A); if (!CC.fit(A) || !(yield* CC.walkS(A, { x: R.door.out1.x, y: R.y, z: R.door.out1.z }))) return;
      CC.turn(A, R.door.door); yield 0.35; rap(A, false); yield 1.2; let t = 0; while (CC.busy() && t < 30) { yield 0.5; t += 0.5; }
      if (!CBZ.presSign.wants(f)) return; const q = deskSpot(); if (!q || !(yield* CC.walkS(A, q)) || !CBZ.presSign.wants(f)) return;
      yield* CBZ.presSign.offer(A, f);
    } finally { if (A.busy === "about") A.busy = null; }
  }

  // ================================================================ THE DAY
  function team() { for (const j of JOBS) if (!TEAM[j.key]) TEAM[j.key] = fresh(j, 0); return TEAM; }
  function fresh(j, n) {
    const A = CC.hire({ key: "wing:" + j.key + (n ? ":" + n : "") + ":" + (PG.key || ""), title: j.title, job: "staff", archetype: "professional", wealth: 0.55 });
    A.j = j; A.n = n; A.faith = 0.55 + 0.35 * h(A.name + "faith"); A.hot = h(A.name + "hot"); A.late = h(A.name + "late") > 0.45; A.wire = wire(A); A.died = function () { A.gone = true; A.back = today() + 2; }; return A;
  }
  function h(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return (x >>> 0) / 4294967296; }
  function tiredOf(A) { const c = me(), H = hour(); return Math.max(0, Math.min(1, (H < 5 ? 1 : (H - 8) / 13) * 0.8 + (c && (c.war.length || c.unrest > 40) ? 0.2 : 0) + (A.hot - 0.5) * 0.15)); }
  const hours = function (A) { const H = hour(), end = A.j.key === "runner" ? 23.2 : A.late ? 21.5 : 19.4 + h(A.name) * 0.6; return H >= 6.9 + h(A.name + "in") * 0.7 && H < end; };
  // he comes in: at his desk if nobody can see it, else through the door with his mug
  function* arrive(A) {
    const s = A.seat0; if (!s) return;
    const spot = { x: s.x, y: s.y, z: s.z }, day1 = !A.once; A.once = true;
    if (CC.unseen(spot)) { const e = CBZ.propEntryPoint ? CBZ.propEntryPoint(s) : null; if (CC.come(A, { x: e && e.ok ? e.x : s.x, y: s.y, z: e && e.ok ? e.z : s.z, face: s.face }, { force: true })) { yield* CC.sitS(A, s, { instant: true, table: topY(s) }); dress(A); return; } }
    if (day1 && CC.near(spot, 16)) return;
    if (!R.out || !CC.come(A, [{ x: R.lobby.x, y: R.lobby.y, z: R.lobby.z }, R.out])) return;
    CC.carry(A.p, hour() < 11 ? "mug" : "folder"); if (yield* CC.sitS(A, s, { table: topY(s) })) dress(A); CC.drop(A.p);
  }
  // what lies on his own desk while he is there
  function dress(A) {
    if (A.desk) return; const s = A.seat0, F = { x: Math.sin(s.face), z: Math.cos(s.face) }, y = topY(s); A.desk = [];
    A.desk.push(CC.put("open", { x: s.x + F.x * 0.62, y: y, z: s.z + F.z * 0.62 }, s.face + Math.PI)); const k = h(A.name + "mug") < 0.5 ? 1 : -1; A.desk.push(CC.put("mug", { x: s.x + F.x * 0.66 + F.z * 0.42 * k, y: y, z: s.z + F.z * 0.66 - F.x * 0.42 * k }, rnd() * 6));
  }
  function clear(A) { if (A.desk) for (const m of A.desk) CC.free(m); A.desk = null; }

  function* life(A) {
    A.seat0 = R.seat[A.j.key]; if (!A.seat0) return;
    while (true) {
      yield 1 + rnd(); A.tired = tiredOf(A); A.pace = A.tired > 0.75 ? 1.35 : 1.65;
      if (A.gone && A.desk && CC.unseen(A.seat0)) clear(A);
      if (A.gone && TEAM[A.j.key] !== A) return;
      if (A.gone || A.lent) { if (A.lent && (A.lentT = (A.lentT || 0) + 1.5) > 110) A.lent = false; continue; }
      if (!CC.live(A)) { A.st = "off"; clear(A); if (hours(A) && CC.near(A.seat0, 46, 9)) yield* arrive(A); else yield 3; continue; }
      if (!CC.fit(A)) { yield 2; continue; }
      if (!CC.near(A.p.pos, 74, 14) && CC.vanish(A)) { clear(A); continue; }
      if (A.busy) continue;
      // the day is over
      if (!hours(A) && !(A.j.key === "runner" && (IN.length || CC.busy()))) { yield* homeward(A); continue; }
      if (A.j.key === "runner" && !(CBZ.presSign && CBZ.presSign.on()) && (IN.length || (OUT.length && (idleSign -= 1.5) <= 0 && CC.here() && !CC.busy()))) { const T = CC.run(paper, { name: "paper", keep: function () { return CC.quiet(); } }); yield [function () { return T.done; }, 150]; if (!T.done) T.stop("slow"); continue; }
      if (A.j.key === "runner" && CBZ.presSign && CC.here() && CC.quiet()) { const law = CBZ.presSign.due(); if (law) { const T = CC.run(function () { return about(A, law); }, { name: "about", keep: function () { return CC.quiet(); }, off: function () { if (A.busy === "about") A.busy = null; } }); yield [function () { return T.done; }, 120]; if (!T.done) T.stop("slow"); continue; } }
      if (A.quit && CC.here() && !CC.busy() && CC.quiet() && IN.length === 0) { yield* resign(A); continue; }
      if (A.st !== "sit") { CC.drop(A.p); if (!(yield* CC.sitS(A, A.seat0, { table: topY(A.seat0) }))) yield 4; else dress(A); continue; }
      // at his work, and now and then not
      const p = pick(A.j.pose); CC.pose(A, A.tired > 0.8 && rnd() < 0.5 ? "presChin" : p); yield 5 + rnd() * 9;
      if (!CC.fit(A) || A.busy || !CC.quiet() || !CC.near(A.p.pos, 40, 9)) continue;
      const r = rnd();
      if (r < 0.10) yield* sip(A);
      else if (r < 0.20 && A.j.key !== "front") yield* errand(A);
      else if (r < 0.30 && A.j.key !== "front" && !CHAT) { const B = partner(A); if (B) { CHAT = CC.run(function* () { yield* chat(A, B); }, { name: "talk", keep: function () { return CC.quiet(); }, off: function () { CHAT = null; A.busy = null; B.busy = null; } }); yield [function () { return !CHAT; }, 90]; } }
      else if (r < 0.34 && A.j.key === "front" && CC.near(A.p.pos, 7) && (CBZ.now || 0) > (A.met || 0)) { A.met = (CBZ.now || 0) + 300000; yield* CC.standS(A); CC.turn(A, CBZ.player.pos); CC.say(A, pick(["Good to see you, Mr. President.", "Mr. President."])); yield 3; }
    }
  }
  let CHAT = null;
  function* sip(A) {
    const mug = A.desk && A.desk[1]; if (!mug) return; mug.visible = false; CC.carry(A.p, "mug"); const ch = A.p.char; ch.pose = null;
    ch.sitPose = "presMug"; yield 0.7; ch.sitPose = "presSip"; yield 1.7; ch.sitPose = "presMug"; yield 0.7; CC.drop(A.p); mug.visible = true; CC.pose(A, A.j.pose[0]);
  }
  function partner(A) { const L = Object.keys(TEAM).map(function (k) { return TEAM[k]; }).filter(function (B) { return B !== A && B.j.key !== "front" && CC.fit(B) && B.st === "sit" && !B.busy && !B.lent && !B.gone && Math.abs(B.p.pos.y - A.p.pos.y) < 1; }); return L.length ? pick(L) : null; }
  function* errand(A) {
    const B = partner(A); if (!B) return; A.busy = "errand";
    try { yield* CC.standS(A); CC.carry(A.p, "folder:manila"); B.busy = "paper"; yield* deliver(A, B); } finally { A.busy = null; B.busy = null; if (CC.live(A)) CC.drop(A.p); }
  }
  function* homeward(A) {
    A.busy = "home"; if (A.st === "sit") { CC.pulse(A, "presTug", 0.6); yield 0.5; yield* CC.standS(A); } clear(A);
    if (CC.near(A.p.pos, 9)) { CC.turn(A, CBZ.player.pos); yield 0.4; CC.say(A, A.tired > 0.7 ? "Good night, sir. Get some sleep." : "Good night, Mr. President."); yield 1.8; }
    A.busy = null; CC.go(A, "wing"); yield 6;
  }

  // ================================================================ WHAT THEY THINK
  // the week's biggest thing they could be talking about: [he says, he answers (by view)]
  function news() {
    const S = W(), M = PG.me(), L = []; if (!S) return null;
    for (let i = S.log.length - 1; i >= 0 && L.length < 6; i--) {
      const e = S.log[i]; if (S.day - e.d > 40) break; const n = function (id) { return CC.named(S.c[id]); };
      if (e.k === "war" && (e.c === M || e.t === M)) L.push(["We are at war with " + n(e.c === M ? e.t : e.c) + ".", { people: "My brother is nineteen.", votes: "Wars are popular until they are not.", order: "Then somebody has to do the paper for it.", truth: "I have to say why at two o'clock." }]);
      else if (e.k === "crackdown" && e.c === M) L.push(["They cleared the square last night.", { people: "I know people who were in that square.", votes: "Nobody forgets a picture like that.", order: "It is quiet this morning.", truth: "They want me to say nobody was hurt." }]);
      else if (e.k === "tariff" && e.c === M && e.v > 0) L.push(["@He taxed everything from " + n(e.t) + ".", { people: "My groceries went up on Monday.", votes: "The factory towns will love it.", order: "Three phones, all day.", truth: "They ask who pays it. I know who pays it." }]);
      else if (e.k === "refused" && e.c === M) L.push(["One of them told @him no. To @his face.", { people: "Good.", votes: "Then he will not be here by Friday.", order: "That is not how it works.", truth: "Was anybody writing it down?" }]);
      else if (e.k === "leak" && e.c === M) L.push(["Somebody talked to the papers again.", { people: "Don't look at me.", votes: "It is always the one who says it is not him.", order: "I count every page that leaves this room.", truth: "It was true, though." }]);
      else if (e.k === "resigned" && e.c === M) L.push(["Did you see that office? Empty.", { people: "It was the right thing to do.", votes: "That is one vote less in the room.", order: "The keys were on the desk, at least.", truth: "I wrote something about more time at home." }]);
      else if (e.k === "deal" && (e.c === M || e.t === M)) L.push(["They signed with " + n(e.c === M ? e.t : e.c) + ".", { people: "Good. Something good.", votes: "Nobody votes on a trade deal.", order: "Four hundred pages. I read them.", truth: "I get to say something nice today." }]);
      else if (e.k === "war" && e.c !== M) L.push([cap(n(e.c)) + " went into " + n(e.t) + ".", { people: "Those poor people.", votes: "Are we in it?", order: "The phones start in ten minutes.", truth: "Ask me at two." }]);
    }
    const c = me(); if (c && c.approval < 36) L.push([Math.round(c.approval) + " percent. That is the number.", { people: "They are not wrong.", votes: "Do not say it out loud.", order: "Numbers go up and down.", truth: "I can't make that sound good." }]);
    if (c && c.approval > 60) L.push(["Did you see the poll?", { people: "@He's doing something right.", votes: "I had it framed.", order: "Don't jinx it.", truth: "For once they ask nice questions." }]);
    const wk = [["What time did you leave last night?", { people: "I didn't.", votes: "Ask me after the vote.", order: "Eleven. I was the last.", truth: "What day is it?" }], ["Is the coffee new?", { people: "It was new on Tuesday.", votes: "It is coffee.", order: "I put the date on it.", truth: "No comment." }]];
    wk.push(["Do you still have my stapler?", { people: "You can have it back.", votes: "It is the government's stapler.", order: "It is signed out to you.", truth: "I will neither confirm nor deny." }], ["My mother asked me what I do here.", { people: "Mine tells people I'm a teacher.", votes: "Tell her it polls well.", order: "Tell her you file.", truth: "Tell her it's all true." }], ["You have somewhere to be tonight?", { people: "My daughter's play. I'll miss it.", votes: "A dinner. Two hundred plates.", order: "Here.", truth: "Bed. In theory." }]);
    // (what they talked about last time is not news)
    const go = L.length && rnd() < 0.75 ? L.slice(0, 5) : wk, key = function (t) { return t[0].replace(/\d+/g, ""); }, fr = go.filter(function (t) { return SPOKEN.indexOf(key(t)) < 0; }), T = pick(fr.length ? fr : wk); SPOKEN.push(key(T)); if (SPOKEN.length > 5) SPOKEN.shift(); return T;
  }
  const SPOKEN = [];
  const ROWS = [["That is easy for you to say.", ["I have not been home since Sunday. Nothing is easy.", "Somebody in here has to say it."], "Then say it to @him, not to me."], ["You always do that.", ["Do what? Read what is on the page?", "And you never do."], "Fine. Fine. Put it in writing."], ["Whose side are you on?", ["The side that has to answer the phone.", "There are sides now?"], "Keep your voice down."]];
  /* TWO OF THEM IN THE OUTER OFFICE. One goes over, the other gets up; close together,
     low. When you come in they stop, straighten, and go back to work. */
  function* chat(A, B) {
    const q = R.talk.length ? pick(R.talk) : null; if (!q) return; A.busy = B.busy = "talk"; const T = news(), quarrel = A.hot + B.hot + (tiredOf(A) - 0.4) > 1.35 && A.j.view !== B.j.view;
    yield* CC.standS(A); yield* CC.standS(B); let there = 0; CC.walk(A, { x: q.x, y: R.y, z: q.z, face: Math.PI / 2 }, function () { there++; }); CC.walk(B, { x: q.x + 0.92, y: R.y, z: q.z, face: -Math.PI / 2 }, function () { there++; }); yield [function () { return there >= 2; }, 45];
    if (!CC.fit(A) || !CC.fit(B) || CC.hyp(A.p.pos, B.p.pos) > 2) return; CC.turn(A, B.p.pos); CC.turn(B, A.p.pos); yield 0.7;
    const L = [[A, T[0]], [B, T[1][B.j.view]]];
    const row = quarrel ? CC.vary("row", ROWS) : null; if (row) L.push([A, row[0]], [B, pick(row[1])], [A, row[2]]); else L.push([A, T[1][A.j.view]]);
    if (quarrel) { CC.pose(A, "foldarms"); face(A, "angry"); face(B, "angry"); }
    let hushed = false;
    for (const l of L) {
      const P = CBZ.player.pos; if (CC.near(A.p.pos, 4.6) && !CC.busy()) { hushed = true; break; } void P;
      if (!CC.fit(l[0])) return; if (heard(A)) CC.say(l[0], l[1]); yield CC.talkT(l[1]) + 0.35;
    }
    if (!CC.fit(A) || !CC.fit(B)) return;
    if (hushed) { CC.pose(A, null); CC.turn(A, CBZ.player.pos); CC.turn(B, CBZ.player.pos); CC.pulse(B, "presTug", 0.6); yield 0.5; CC.say(pick([A, B]), pick(["Mr. President.", "Sir."])); yield 1.6; if (!CC.live(A) || !CC.live(B)) return; }
    else if (quarrel) { CC.pose(A, null); CC.turn(A, B.p.pos.x < A.p.pos.x ? Math.PI / 2 : -Math.PI / 2); yield 0.6; }
    CC.pose(A, null); CC.pose(B, null);
  }
  function face(A, m) { try { if (CBZ.faceMood && A.p.char) CBZ.faceMood(A.p.char, m, 1, 6000); } catch (e) {} }

  // what each order costs each of them: read off the world's log once
  const COST = { people: { crackdown: -0.24, martial: -0.3, war: -0.16, postponed: -0.22, cancelled: -0.4, nuke: -0.6, freePress: 0.14, peace: 0.16, deal: 0.04 }, votes: { postponed: -0.2, cancelled: -0.45, crackdown: -0.08, tariff: 0.02, default: -0.2 },
    truth: { crackdown: -0.16, cancelled: -0.35, postponed: -0.2, nuke: -0.4, freePress: 0.16, print: -0.05 }, order: { default: -0.2, martial: -0.12, cancelled: -0.2, nuke: -0.4, peace: 0.05 } };
  function weigh() {
    const S = W(), M = PG.me(); if (!S) return; let top = SEEN.n;
    for (const e of S.log) {
      if (!(e.n > SEEN.n)) continue; if (e.n > top) top = e.n; if (e.c !== M || (e.k === "tariff" && !(e.v > 0)) || (e.k === "martial" && !e.on)) continue;
      for (const k in TEAM) { const A = TEAM[k], d = COST[A.j.view][e.k]; if (d) { A.faith = Math.max(0, Math.min(1, A.faith + d)); if (d < -0.1) A.why = e.k; } }
    }
    SEEN.n = top; const c = me();
    for (const k in TEAM) { const A = TEAM[k]; if (c.approval < 28) A.faith -= 0.0015; else if (A.faith < 0.8 && c.approval > 52) A.faith += 0.002; if (A.faith < 0.16 && !A.quit && !A.gone && !LEAVER && (CBZ.now || 0) > QUIET) { A.quit = true; LEAVER = A; } }
  }
  let LEAVER = null, QUIET = 0;                    // (one empty desk at a time: the others stay until somebody is found)
  const WHY = { crackdown: "I saw what they did in that square.", martial: "There are soldiers on my street, sir.", war: "I wrote the words that sent them. I can't write the next ones.", postponed: "You don't get to move an election.", cancelled: "There was supposed to be a vote.", nuke: "I can't look at that map any more.", default: "People lost what they saved. We told them it was safe." };
  /* A LETTER INSTEAD OF A FOLDER */
  function* resign(A) {
    A.busy = "resign"; const D = R.door; yield* CC.standS(A); CC.carry(A.p, "folder:manila");
    try {
      if (!(yield* CC.walkS(A, { x: D.out1.x, y: R.y, z: D.out1.z }))) return; CC.turn(A, D.door); yield 0.5;
      let q = null; for (const k of [[0, -1.12], [-0.4, -1.14], [0.45, -1.14]]) { const w = onDesk(k[0], 0, k[1]); if (w && PO().standableAt(w.x, w.z, R.y, 0.28)) { q = { x: w.x, y: R.y, z: w.z }; break; } }
      if (!q || !(yield* CC.walkS(A, q))) return; const at = onDesk(0.0, 0.004, -0.40); CC.turn(A, at); yield 0.6; if (!CC.here()) return;
      let L = null; CC.layDown(A.p, at, deskYaw() + Math.PI, { leave: true, touch: function (m) { L = m; } }); yield 1.5; CC.turn(A, CBZ.player.pos);
      yield* CC.sayS(A, WHY[A.why] || CC.vary("why", ["I don't recognize this place any more.", "I can't defend it at dinner any more, sir.", "I came here to do some good, sir. I don't think I am."])); let r = null;
      r = yield* CC.askS(A.name, "That's my resignation, sir.", [{ id: "stay", dir: "left", label: "Stay" }, { id: "go", dir: "right", label: "Let them go" }], A.p, CC.here, 45);
      A.quit = false; if (LEAVER === A) LEAVER = null; QUIET = (CBZ.now || 0) + 720000;
      if (r === "stay" && A.faith + 0.012 * me().approval + 0.2 * (1 - A.hot) > 0.62) { A.faith = 0.42; yield* CC.sayS(A, "Until the end of the month. Not a day more."); let ok = 0; CC.take(A.p, at, deskYaw() + Math.PI, "folder:manila", { touch: function () { if (L) CC.free(L); L = null; }, end: function () { ok = 1; } }); yield [function () { return ok; }, 3]; return; }
      yield* CC.sayS(A, r === "stay" ? "I can't, sir. I'm sorry." : "Thank you, sir. Good luck."); const m = L; CC.run(function* () { yield 90; }, { off: function () { if (m) CC.free(m); } });
      if (PG.news) PG.news("White House " + A.title.toLowerCase() + " " + A.name + " quits", { cat: String(me().capital || "Washington").toUpperCase() }); try { CBZ.politics && CBZ.politics.event && CBZ.politics.event("staff-quit", {}); } catch (e) {}
      yield* pack(A);
    } finally { if (CC.live(A) && CC.holding(A.p) !== "box") CC.drop(A.p); A.busy = null; A.quit = false; if (LEAVER === A) LEAVER = null; }
  }
  /* HIS DESK IN A BOX */
  function* pack(A) {
    A.leaving = true; A.busy = "pack"; const s = A.seat0, F = { x: Math.sin(s.face), z: Math.cos(s.face) }; yield* CC.standS(A);
    let q = null; for (const k of [[1.5, 0], [1.45, 0.45], [1.45, -0.45], [0.15, 0.95], [0.15, -0.95]]) { const x = s.x + F.x * k[0] + F.z * k[1], z = s.z + F.z * k[0] - F.x * k[1]; if (PO().standableAt(x, z, s.y, 0.28)) { q = { x: x, y: s.y, z: z }; break; } }
    if (q) yield* CC.walkS(A, q); if (!CC.fit(A)) return; CC.turn(A, { x: s.x + F.x * 0.7, z: s.z + F.z * 0.7 }); yield 0.6; if (!CC.fit(A)) return;
    // (the box on the part of the desk he can reach from where he stands)
    const dx = s.x + F.x * 0.7 - A.p.pos.x, dz = s.z + F.z * 0.7 - A.p.pos.z, dl = Math.hypot(dx, dz) || 1, dk = Math.min(dl, 0.60) / dl, bx = { x: A.p.pos.x + dx * dk, y: topY(s), z: A.p.pos.z + dz * dk }, box = CC.put("box", bx, s.face), f = CC.fwd(A.p);
    for (let i = 0; i < 3; i++) {                    // the picture, the mug, the last drawer
      const side = (i % 2 ? 1 : -1) * (0.26 + i * 0.05); let ok = 0;
      CC.touch(A.p, { arm: i % 2 ? "l" : "r", into: 0.5, hold: 0.25, out: 0.5, grip: "grip", at: { x: bx.x - f.x * 0.06 + f.z * side, y: bx.y + 0.05, z: bx.z - f.z * 0.06 - f.x * side }, n: { x: 0, y: 1, z: 0 }, f: { x: f.x, y: -0.4, z: f.z }, touch: function () { CC.sfx(i === 1 ? "paper" : "cloth", bx, 0.4); if (i === 1 && A.desk) clear(A); }, end: function () { ok = 1; } }); yield [function () { return ok; }, 3]; yield 0.15;
    }
    clear(A); CC.free(box); CC.carry(A.p, "box"); CC.sfx("cloth", bx, 0.4); yield 0.8;
    const B = partner(A); if (B && CC.fit(B)) { CC.pose(B, "presTable"); yield 0.6; if (heard(A)) { CC.say(B, pick(["You were good at this, " + first(A.name) + ".", "Call me when you land somewhere.", "I can't believe it."])); yield 2.2; CC.say(A, pick(["Look after yourself.", "Turn the light off when you go."])); yield 1.6; } }
    A.busy = null; A.gone = true; A.back = today() + 1; CC.go(A, "wing:quit");
  }
  function dismiss(A) {
    if (A.leaving || !CC.fit(A)) return; A.leaving = true; for (const k in TEAM) if (TEAM[k] !== A) TEAM[k].faith -= 0.05;
    CC.run(function* () { if (A.st === "sit") yield* CC.standS(A); CC.turn(A, CBZ.player.pos); yield* CC.sayS(A, A.faith < 0.4 ? "Good. I had the letter written." : A.hot > 0.55 ? "After everything I did for you?" : "Now, sir? Today?"); yield* pack(A); }, { name: "dismissed", off: function () { A.busy = null; } });
  }
  function wire(A) {
    return function (p) {
      const I = CBZ.interactions; if (!I || !I.registerFor) return; const ok = function () { return A.p === p && !p.dead && !A.leaving && !A.busy && CC.seated() && CC.quiet(); };
      I.registerFor(p, { id: "wing-talk-" + A.j.key, slot: "e", prio: 14, campaignSafe: true, forceYes: true, label: "Talk", canShow: ok, onSelect: function () { talk(A); } });
      I.registerFor(p, { id: "wing-dismiss-" + A.j.key, prio: 5, wheel: true, campaignSafe: true, forceYes: true, label: "Dismiss", canShow: ok, onSelect: function () { dismiss(A); } });
    };
  }
  // he says what he thinks, as far as he dares; the ear of the house hears who is on the way out
  function talk(A) {
    const c = me(), T = news(); if (!c) return; if (A.st === "stand") CC.turn(A, CBZ.player.pos); let l;
    if (A.faith < 0.3) l = WHY[A.why] || "You don't want to know what I think, sir.";
    else if (A.j.key === "runner" && IN.length) l = "On its way in, sir.";
    else { const low = lowest(); const r = rnd(); l = low && low !== A && low.faith < 0.34 && r < 0.45 ? "Talk to " + first(low.name) + ", sir. Soon." : A.tired > 0.8 && r < 0.6 ? pick(["I'm fine, sir. I slept on the sofa.", "Long day, sir."]) : r < 0.75 ? T[1][A.j.view] : c.approval > 50 ? "People are proud to work here again, sir." : "We'll turn it round, sir."; }
    A.faith = Math.min(1, A.faith + 0.02); CC.say(A, l);
  }
  function lowest() { let b = null; for (const k in TEAM) { const A = TEAM[k]; if (!A.gone && (!b || A.faith < b.faith)) b = A; } return b; }

  // ================================================================ for the others
  // somebody to send in with a message: he gets up and stands at the office door
  function fetch(cb) {
    const A = TEAM.runner; if (!A || !CC.fit(A) || A.busy || A.lent || !rooms()) { cb(null); return; }
    A.busy = "fetch"; let said = false; const tell = function (x) { if (!said) { said = true; A.busy = null; if (x) { A.lent = true; A.lentT = 0; } cb(x); } };
    CC.run(function* () { yield* CC.standS(A); const o = R.door.out2, ok = yield* CC.walkS(A, { x: o.x, y: R.y, z: o.z }); tell(ok && CC.fit(A) ? A : null); }, { name: "fetch", off: function () { tell(null); } });
  }
  function takeBack(p) { for (const k in TEAM) if (TEAM[k].p === p) { TEAM[k].lent = false; TEAM[k].st = "stand"; return true; } return false; }

  // ---- the clock
  let tick = 2, wT = 0; const RUN = {};
  CBZ.onUpdate(41.8, function (dt) {
    if ((tick -= dt || 0) > 0) return; tick = 1; if (!CC.playing() || !CC.seated() || !W() || !rooms()) return;
    team(); if ((wT -= 1) <= 0) { wT = 4; weigh(); }
    for (const k in TEAM) {
      const A = TEAM[k];
      if (A.gone && !CC.live(A) && today() >= A.back) { clear(A); TEAM[k] = fresh(A.j, (A.n | 0) + 1); if (RUN[k] && !RUN[k].done) RUN[k].stop("replaced"); RUN[k] = null; }
      if (!RUN[k] || RUN[k].done) { const B = TEAM[k]; if (CC.near(R.oval, 60, 12) || CC.live(B)) RUN[k] = CC.run(function* () { yield* life(B); yield 5; }, { name: "life:" + k, off: function () { B.busy = null; } }); }
    }
    // nothing waits for ever on somebody's arm
    for (let i = IN.length - 1; i >= 0; i--) if ((CBZ.now || 0) - IN[i].at > 75000 || !CC.live(TEAM.runner)) { const b = IN.splice(i, 1)[0]; land(b); }
    if (OUT.length && !CC.here() && CC.unseen(OUT[0].at)) while (OUT.length) CC.free(OUT.pop().mesh);
  });

  CBZ.presWing = { bring: bring, signed: signed, fetch: fetch, takeBack: takeBack, staff: function () { return TEAM; }, rooms: rooms, onDesk: onDesk, deskYaw: deskYaw, rap: rap, news: news, dismiss: function (k) { if (TEAM[k]) dismiss(TEAM[k]); },
    _chat: function (a, b) { const A = TEAM[a], B = TEAM[b]; if (CHAT || !A || !B) return false; CHAT = CC.run(function* () { yield* chat(A, B); }, { name: "talk", off: function () { CHAT = null; A.busy = B.busy = null; } }); return true; }, _quit: function (k) { const A = TEAM[k]; if (A) { A.quit = true; A.faith = 0.1; A.why = "crackdown"; } return !!A; },
    audit: function () { return { team: Object.keys(TEAM).map(function (k) { const A = TEAM[k]; return [k, A.name, A.st, A.busy || null, +A.faith.toFixed(2), +(A.tired || 0).toFixed(2), !!A.gone]; }), coming: IN.length, signed: OUT.length, seats: R ? Object.keys(R.seat).map(function (k) { const s = R.seat[k]; return [k, s ? [+s.x.toFixed(1), +s.y.toFixed(1), +s.z.toFixed(1), s.kind] : null]; }) : null, talk: R ? R.talk.length : 0 }; } };
})();
