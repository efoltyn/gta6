/* ============================================================
   city/oath.js — THE OATH.

   OWNER: "crowds outside the White House they can when really riled up storm in
   and search and kill the president or capture". And then the office is somebody
   else's. It was one line of news: "takes the oath of office", and nobody took one.

   WHO. The Vice President, himself: the body that had the office next to yours
   (president_staff.js give), if he is in the house and alive, else the same person
   from the country's books. A judge with a book, two of the staff, an agent.
   WHERE AND WHEN. On the carriage court under the balcony, when the last of the
   crowd is out of the house (CBZ.presStorm.crowdOn) and a few seconds more. They
   come out of the front door on their own feet and go in again the same way;
   nobody appears or vanishes where you can see it.
   WHAT. One hand on the book, one hand up, two sentences.
   Are you further away than you could see it (SHOW_R), News One says what he said.
   An army that takes the capital (successor.how "junta") swears nothing.

   It listens to presidency.js by itself ("ousted", "assassinated", "succession").
   PUBLIC: CBZ.presidentOath = { start({ name, sid }, why), state() }
   Cost: nothing until a President falls; then five people for a minute.
   Check: node --max-old-space-size=4096 tools/oath-check.mjs (the real house)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || CBZ.presidentOath) return;
  const g = CBZ.game || (CBZ.game = {});
  const SHOW_R = 230, WAIT = 12, DROP = 420;          // m; s after the last of them is out; s and it is old news
  const BOOK_Y = 1.13;
  let CLOCK = 0, W = null, wired = false, why = null;
  const GOING = [];                                   // on their way in again
  const V = { a: new THREE.Vector3(), b: new THREE.Vector3() };

  function safe(fn, d) { try { const v = fn(); return v == null ? (d == null ? null : d) : v; } catch (e) { return d == null ? null : d; } }
  function site() { const p = CBZ.presidency; return p && p.site ? safe(function () { return p.site(); }) : null; }
  function office() { return CBZ.presidentOffice || null; }
  function hyp(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
  function unseen(x, z) { return !CBZ.leave || !CBZ.leave.unseen || !!safe(function () { return CBZ.leave.unseen({ x: x, y: 0, z: z }); }, false); }
  function live(p) { return !!(p && !p.dead && !(p.ko > 0) && !p.restraint && p.group && p.group.parent); }
  function surname(n) { const a = String(n || "").trim().split(/\s+/); return a[a.length - 1] || ""; }
  function dYou(x, z) { const P = CBZ.player; return P && P.pos && !P.dead ? hyp(P.pos.x, P.pos.z, x, z) : 1e9; }
  // the court in front of the door (city/president_public.js: facade 17 m north of the middle, the perron's steps before it)
  // and not where a car stands: the President's own is parked there as often as not
  const SPOT = [[0, -3], [0, -6.5], [7, -3], [-7, -3], [9, -6], [-9, -6], [0, 2.5], [12, -2], [-12, -2]];
  function clearOf(x, z) {
    const L = CBZ.cityCars || [];
    for (let i = 0; i < L.length; i++) {
      const c = L[i]; if (!c || !c.pos || hyp(c.pos.x, c.pos.z, x, z) > 9) continue;
      const h = c.heading || 0;
      for (const k in MARKS) { const dx = x + MARKS[k].dx - c.pos.x, dz = z + MARKS[k].dz - c.pos.z; if (Math.abs(dx * Math.cos(h) - dz * Math.sin(h)) < 1.9 && Math.abs(dx * Math.sin(h) + dz * Math.cos(h)) < 3.8) return false; }
    }
    return true;
  }
  function place() {
    const s = site(); if (!s || !isFinite(s.cx)) return null;
    if (W && W.at) return W.at;
    let k = SPOT[0]; for (let i = 0; i < SPOT.length; i++) if (clearOf(s.cx + SPOT[i][0], s.cz + SPOT[i][1])) { k = SPOT[i]; break; }
    return { x: s.cx + k[0], z: s.cz + k[1], hall: { x: s.cx, z: s.cz - 17 - 3.4 } };
  }

  // ---- who stands where. He and the judge face each other, side on to whoever watches from the gate
  const MARKS = {
    man: { dx: -0.5, dz: 0, face: Math.PI / 2 }, judge: { dx: 0.5, dz: 0, face: -Math.PI / 2 },
    left: { dx: -2.6, dz: -2, face: 0.3 }, right: { dx: 2.6, dz: -2.1, face: -0.3 }, agent: { dx: 4.4, dz: -1.2, face: 0.1 },
  };
  const CAST = { judge: { job: "judge", archetype: "official" }, left: { job: "chief of staff", archetype: "professional" }, right: { job: "official", archetype: "professional" }, agent: { job: "secret service", archetype: "military", armed: true, weapon: "Pistol" } };
  /* THESE FIVE STAY THEMSELVES. A person nobody looks at may become a line in a
     list, and his body somebody else's (city/peds.js recordable). What kept the
     Vice President out of that was his post on the staff, and handing him over takes
     the post away: ten seconds later "he" was walking about two kilometres off. */
  function keep(p, on) { if (p) p._recKeep = !!on; }
  function make(key, at, who) {
    if (!CBZ.cityPostNpc) return null;
    const p = safe(function () { return CBZ.cityPostNpc(at.x, at.z, Object.assign({ aggr: 0.05, wealth: 0.85, armed: false, gender: (who && who.gender) || undefined, src: "oath" }, CAST[key] || { job: "politician", archetype: "official" })); });
    if (!p) return null;
    if (who) { p.name = who.name; p.nameKnown = true; p._sid = who.sid; }
    p.organization = "state"; p._iOnly = true; keep(p, true);
    return p;
  }
  function book(p) {
    const B = new THREE.Group(), mat = function (c) { return CBZ.cmat ? CBZ.cmat(c) : new THREE.MeshLambertMaterial({ color: c }); };
    const add = function (w, h, d, c, y) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.y = y; m.castShadow = true; B.add(m); };
    add(0.17, 0.008, 0.24, 0x4a1518, 0.022); add(0.158, 0.036, 0.226, 0xe9e2cf, 0); add(0.17, 0.008, 0.24, 0x4a1518, -0.022);
    B.name = "oath-book"; B.userData.dynamic = true; p.group.parent.add(B); return B;
  }

  function start(who, because) {
    if (W || !who || !who.sid || !who.name) return false;
    const S = CBZ.presidentStaff, id = CBZ.officials && CBZ.officials.identityOf ? safe(function () { return CBZ.officials.identityOf(who.sid); }) : null;
    // (now, before the office sends its people home: president_staff.js)
    const b = S && S.give ? safe(function () { return S.give("vp", who.sid); }) : null;
    W = { who: { name: who.name, sid: who.sid, gender: (b && b.gender) || (id && id.gender) || "m" }, why: because || null, t: 0, calm: 0, phase: "wait", retry: [], P: { man: live(b) ? b : null }, book: null, k: 0, said: 0 };
    if (W.P.man) { const p = W.P.man; keep(p, true); p.staffPost = { x: p.pos.x, z: p.pos.z, face: p.group.rotation.y }; p.controlled = false; }
    return true;
  }
  // what he says second is about how he got here
  function second() {
    const y = W.why || {}, n = surname(y.victim);
    if (y.kind === "dead") return (n ? n + " is dead" : "The President is dead") + ". The Vice President takes over.";
    if (y.kind === "out") return "You wanted a new President, and now you've got one. Go home and let me get to work.";
    return "We've got a lot of work to do.";
  }
  function first() { return "I swear to serve this country and obey its laws."; }
  function tell() {
    const N = CBZ.news, line = second();
    if (N && N.push) safe(function () { N.push(surname(W.who.name) + ": \"" + line + "\"", { sub: W.who.name + " takes the oath at the White House", cat: "NATION", key: "oath:" + W.who.sid, phone: true }); });
  }

  // ---- they come out ------------------------------------------------------------------
  /* HE IS THERE WHEN HE IS THERE. A walk that ends is not an arrival: in the real
     house the Vice President came out of the West Wing's own door, found no straight
     way to the court, stood on its step, and swore his oath 50 m from the book. From
     another building he goes the way into the big house, which is known, and turns
     off to the court at its front steps. */
  function way(p, to, at) {
    const O = office(); if (!O || !O.houseOf || !O.houseRoute) return null;
    const mine = O.houseOf(p.pos), big = O.houseOf({ x: at.hall.x, y: 0, z: at.hall.z }); if (!mine || mine === big) return null;
    const R = safe(function () { return O.houseRoute(p.pos, { x: at.hall.x, y: 0, z: at.hall.z }); }); if (!R || !R.length) return null;
    let k = -1; for (let i = 0; i < R.length; i++) if (!O.houseOf(R[i])) k = i;               // (the last step of it under the open sky)
    return k < 0 ? null : R.slice(0, k + 1).concat([{ x: to.x, y: 0, z: to.z }]);
  }
  function send(key, p, at, again) {
    const O = office(), m = MARKS[key], to = { x: at.x + m.dx, y: 0, z: at.z + m.dz };
    p.staffPost = null; W.there = W.there || {}; W.there[key] = false;
    const done = function () {
      if (!W || W.P[key] !== p) return;
      p.path = null; p.finalGoal = null; p.state = "idle"; p.speed = 0; p.moveOrder = null; p.controlled = false;
      if (hyp(p.pos.x, p.pos.z, to.x, to.z) < 1.2) { W.there[key] = true; p.staffPost = { x: to.x, z: to.z, face: m.face }; if (p.target && p.target.set) p.target.set(to.x, 0, to.z); return; }
      p.staffPost = { x: p.pos.x, z: p.pos.z, face: p.group.rotation.y };
      if ((again | 0) < 3) W.retry.push({ key: key, p: p, n: (again | 0) + 1, at: W.t + 0.8 });
    };
    const pts = way(p, to, at), q = pts ? Object.assign({ pts: pts }, to) : to;
    if (!(O && O.walkHouse && O.walkHouse(p, q, { tag: "oath", speed: 1.6, done: done }))) done();
  }
  /* THEY STAND IN THE HALL BEFORE THE FIRST ONE GOES. In the page the judge came out
     alone: his place behind the door was hidden, the next one was in view through the
     glass beside it, and four people waited for it until it was over. Any place in
     that hall will do that you do not see (and that no wall stands before). Whoever
     has none after a while is not in it: a Vice President and a judge are enough. */
  const HALL_X = [-0.9, 0.9, -2.4, 2.4, -4, 4, 0], HALL_Z = [0, -1.3, -2.6, -4.2, -6];
  function spot(at) {
    const L = CBZ.clearLineOfFire, s = site(), y = ((s && s.floorY) || 0) + 1.2;
    for (let j = 0; j < HALL_Z.length; j++) for (let i = 0; i < HALL_X.length; i++) {
      const x = at.hall.x + HALL_X[i], z = at.hall.z + HALL_Z[j]; let free = unseen(x, z);
      for (const k in W.P) { const p = W.P[k]; if (free && p && p.pos && hyp(p.pos.x, p.pos.z, x, z) < 0.8) free = false; }
      if (free && L && (i || j)) free = !!safe(function () { return L(at.hall.x, y, at.hall.z, x, y, z); }, true);
      if (free) return { x: x, z: z };
    }
    return null;
  }
  function gather(at) {
    let n = 0;
    for (const k in MARKS) {
      if (!W.P[k]) { const q = spot(at); if (q) W.P[k] = make(k, q, k === "man" ? W.who : null); }
      if (W.P[k]) n++;
    }
    const go = n === 5 || (W.pt > 15 && W.P.man && W.P.judge); if (!go) return false;
    if (!W.sent) W.sent = {};
    for (const k in MARKS) if (W.P[k] && !W.sent[k]) { W.sent[k] = true; send(k, W.P[k], at); }
    return true;
  }
  function away(p) {
    const O = office(), at = place(); if (!p || p.dead) return;
    p.staffPost = null; GOING.push({ p: p, t: 0 });
    if (at && O && O.walkHouse) O.walkHouse(p, { x: at.hall.x, y: 0, z: at.hall.z - 1 }, { tag: "oath", done: function () { p.controlled = false; p.staffPost = { x: p.pos.x, z: p.pos.z, face: 0 }; } });
  }
  function end(how) {
    const L = W; W = null; if (!L) return;
    if (L.book && L.book.parent) L.book.parent.remove(L.book);
    // (from the gate you saw them, and heard nothing: News One says what he said)
    if (how !== "off" && (how !== "seen" || (L.heard || 0) < 3)) { W = L; tell(); W = null; }
    for (const k in L.P) away(L.P[k]);
    last = { how: how, name: L.who.name };
  }
  let last = null;
  // out loud, in front of a house (a voice carries 14 m: systems/speech.js); counted when it reached you
  const LOUD = 45;
  function say(p, line, s) {
    const S = CBZ.speech, ok = !!safe(function () { return S && S.say ? S.say(p, line, { secs: s || 3.4, ear: LOUD, force: true, important: true }) : CBZ.citySay && CBZ.citySay(p, line, "#e8e2cf", s || 3.4); }, false);
    if (W && ok) W.heard = (W.heard || 0) + 1;
  }

  function step(dt) {
    const at = place(); W.t += dt; if (!at) { tell(); W = null; return; }
    if (W.phase === "wait") {
      const S = CBZ.presStorm, on = !!(S && ((S.crowdOn && safe(function () { return S.crowdOn(); }, false)) || (S.active && safe(function () { return S.active(); }, false))));
      W.calm = on ? 0 : W.calm + dt;
      if (W.t > DROP) { end("late"); return; }
      if (W.calm < WAIT) return;
      if (dYou(at.x, at.z) > SHOW_R) { end("far"); return; }
      W.at = at; W.phase = "come"; W.pt = 0; return;                       // (from now on it is there)
    }
    W.pt += dt;
    // somebody shoots: that is the end of it, and everybody for himself
    for (const k in W.P) if (W.P[k] && !live(W.P[k])) { end("broken off"); return; }
    if (W.phase === "come") {
      const all = gather(at), T = W.there || {};
      for (let i = W.retry.length - 1; i >= 0; i--) { const q = W.retry[i]; if (W.t < q.at) continue; W.retry.splice(i, 1); if (live(q.p)) send(q.key, q.p, at, q.n); }
      if (all && T.man && T.judge && (["left", "right", "agent"].every(function (k) { return T[k] || !W.P[k]; }) || W.pt > 60)) { W.phase = "oath"; W.pt = 0; }
      else if (W.pt > 170) end(T.judge ? "he did not come" : "nobody came out");      // (from the other building, down two flights of stairs)
      return;
    }
    if (W.phase === "oath") {
      W.k = Math.min(1, W.k + dt / 0.9);
      if (!W.said && W.pt > 1.6) { W.said = 1; say(W.P.man, first(), 3.6); }
      if (W.said === 1 && W.pt > 6) { W.said = 2; say(W.P.judge, W.who.gender === "f" ? "Madam President." : "Mr. President.", 2); }
      if (W.pt > 7.6) { W.phase = "speak"; W.pt = 0; }
      return;
    }
    // he turns to whoever is out there, and says the other sentence
    W.k = Math.max(0, W.k - dt / 0.7);
    const m = W.P.man; if (m.staffPost) m.staffPost.face = 0;
    if (W.said === 2 && W.pt > 1.4) { W.said = 3; say(m, second(), 4); }
    if (W.pt > 6.5) end("seen");
  }

  // ---- the hands, after every pose of the frame ----------------------------------------------
  function hands() {
    const J = W && W.P.judge, M = W && W.P.man; if (!J || !live(J)) return;
    if (!W.book) W.book = book(J);
    const f = J.group.rotation.y, sx = Math.sin(f), sz = Math.cos(f), k = W.k * W.k * (3 - 2 * W.k), A = CBZ.charArmTo;
    // under his arm on the way; held out flat between them for the oath
    const c = V.a.set(J.pos.x + sx * (0.2 + 0.24 * k) + sz * 0.1 * (1 - k), (J.pos.y || 0) + 1.2 + (BOOK_Y - 1.2) * k, J.pos.z + sz * (0.2 + 0.24 * k) - sx * 0.1 * (1 - k));
    W.book.position.copy(c); W.book.rotation.set(0, f, 0); W.book.rotateX((1 - k) * 1.35);
    if (!A) return;
    safe(function () { A(J.char, V.b.set(c.x + sz * 0.09, c.y - 0.05, c.z - sx * 0.09), "r", 1); if (k > 0) A(J.char, V.b.set(c.x - sz * 0.09, c.y - 0.05, c.z + sx * 0.09), "l", k); });
    if (k <= 0 || !M || !live(M)) return;
    const h = M.group.rotation.y, hx = Math.sin(h), hz = Math.cos(h);
    safe(function () {
      A(M.char, V.b.set(c.x, c.y + 0.055, c.z), "l", k);                                    // on the book
      const s = M.char.parts && M.char.parts.ra; if (!s) return; s.getWorldPosition(V.b);
      V.b.x += hx * 0.2 - hz * 0.1; V.b.z += hz * 0.2 + hx * 0.1; V.b.y += 0.22; A(M.char, V.b, "r", k);     // and one up
    });
  }

  function wire() {
    const p = CBZ.presidency; if (wired || !p || !p.on) return; wired = true;
    p.on("ousted", function (e) { why = { kind: "out", victim: e && e.victim && (e.victim.name || e.victim), at: CLOCK }; });
    p.on("assassinated", function (e) { why = { kind: "dead", victim: e && e.victim && (e.victim.name || e.victim), at: CLOCK }; });
    p.on("succession", function (e) {
      const s = e && e.successor; if (!s || !s.sid || !s.name || s.kind === "player" || (s.how && s.how !== "deputy")) return;
      start(s, why && CLOCK - why.at < 5 ? why : null);
    });
  }
  wire();
  if (CBZ.onUpdate) {
    CBZ.onUpdate(38.79, function (dt) {
      dt = Math.min(0.1, dt || 0); CLOCK += dt; wire();
      if (g.mode !== "city") { W = null; GOING.length = 0; return; }
      for (let i = GOING.length - 1; i >= 0; i--) {
        const q = GOING[i]; q.t += dt;
        if (!q.p || q.p.dead || !q.p.group || !q.p.group.parent) { GOING.splice(i, 1); continue; }
        // (indoors, and nobody sees him for a whole second: a pillar on the way hides
        // him too, and in the real house three people never came out behind it)
        const O9 = office(), in_ = !O9 || !O9.houseOf || !!O9.houseOf(q.p.pos); q.un = unseen(q.p.pos.x, q.p.pos.z) ? (q.un || 0) + dt : 0;
        if (q.t > 2 && q.un > (in_ ? 1 : 20)) { const O = office(); if (O && O.walkCancel) O.walkCancel(q.p); safe(function () { CBZ.cityUnpostNpc(q.p); }); GOING.splice(i, 1); }
      }
      if (W && g.state === "playing") step(dt);
    });
    CBZ.onUpdate(91.7, function () { if (W && W.P.judge && W.phase !== "wait") hands(); });
  }

  CBZ.presidentOath = {
    start: start,
    state: function () { return W ? { phase: W.phase, t: +W.t.toFixed(1), name: W.who.name, people: Object.keys(W.P).filter(function (k) { return W.P[k]; }), said: W.said, going: GOING.length } : { phase: "none", last: last, going: GOING.length }; },
    // (somebody else sits at that desk already: city/takeover.js)
    stop: function () { if (W) end("off"); },
    _w: function () { return W; },
  };
})();
