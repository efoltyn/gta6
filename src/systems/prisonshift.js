/* ============================================================
   systems/prisonshift.js — THE OFFICER'S SHIFT.

   Playing the cop used to be an inmate's game with the inmate parts switched
   off: he stood in the yard with every key in the compound and nothing was
   ever asked of him. This is the job, start to finish, on the prison's own
   clock (core/daynight.js) and its own timetable (systems/prisonschedule.js):

     05:00  the staff room. Card in the clock, keys off the hook, a radio, a
            can of spray. The sergeant reads the roll and gives you the ground
            tier and how many men the book says are on it.
     wake   the cells stay shut. You walk the tier and count the men in them:
            a man under a blanket is counted when he moves, not before. Then
            it is called in, and the number has to be right.
     rack   you throw the lever on the wing desk and the tier opens.
     day    the radio asks for you by name and wants an answer. Cells to shake
            down, fights to get to. The men's half (who carries what, who is
            about to be stabbed, who will talk, who will pay) is
            systems/prisonshift_men.js.
     16:45  another officer comes for the block. Keys back on the hook, what
            you took off men in the steel box, the sergeant's word, your card.
            You go home, and tomorrow they remember today.

   THE RECORD (S.rec) is the one number: up for work done, down for work not.
   It is never shown; the sergeant says it in the morning and at the end, the
   Warden hears of it (CBZ.warden.officer), low enough costs you the job and
   high enough gets you his stripes.

   Seams other files read:
     CBZ.prisonShift.hasKeys()      prisondoorwatch.js: no keys, no doors
     CBZ.prisonShift.takesCount(id) prisonschedule.js: you walk the morning
                                    count, so nobody else is sent to
     CBZ.prisonShift.holdDoors()    prisonschedule.js: the tier stays shut
                                    until you throw the lever
     CBZ.prisonShift.permits(cell)  prisondoorwatch.js: the cell you may open
                                    on the count, because nobody answered in it
     CBZ.prisonShift.tossing()      celltoss.js: a cell is yours to search, or
                                    about to be: nobody else starts one
     CBZ.prisonShift.keysFound()    prisonsnitch.js: another officer took your
                                    keys off the man who had them
     CBZ.prisonShift.good/bad(n, why, line)   the record
   An officer on one of this file's errands has it the way he has any other
   job, on g._job (systems/officers.js): errand() gives it, job() names it.
   Hands: entities/officerbody.js. Props: world/shiftroom.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate) return;

  const HOUR_MORNING = 78, HOUR_DAY = 44;       // real seconds to an hour: the count is slow work, the afternoon is not
  const START = 4.55, RELIEF = 16.6;
  const DAY_WAS = (CBZ.DAY_SECONDS && CBZ.DAY_SECONDS.escape) || 720;
  const G = () => CBZ.game || {};
  const P = () => CBZ.player;
  const pos = (a) => (a.group ? a.group.position : a.pos);
  const alive = (a) => !!(a && a.group && !a.dead && !a.escaped && !(a.ko > 0));
  const inmate = (a) => !!(a && a.group && !a._crowd && (a.kind === "inmate" || a.role === "inmate"));
  const dist = (a, x, z) => { const p = pos(a); return Math.hypot(p.x - x, p.z - z); };
  const pick = (L) => L[(Math.random() * L.length) | 0];
  function on() { const g = G(); return g.mode === "escape" && g.role === "cop" && g.state === "playing"; }
  function room() { return CBZ.shiftRoom || null; }
  function kit() { return CBZ.officerBody || null; }
  function sched() { return CBZ.prisonSchedule || null; }
  function hour() { return CBZ.clock ? CBZ.clock.hour() : 12; }
  function sfx(n, v) { if (CBZ.sfx) CBZ.sfx(n, { volume: v == null ? 0.6 : v }); }
  function at(n, x, z, v, ref) { if (CBZ.worldSfx) CBZ.worldSfx(n, x, z, { ref: ref || 8, volume: v == null ? 0.7 : v }); }
  function say(a, line, secs) { if (a && line && CBZ.prisonSay) CBZ.prisonSay(a, line, { force: true, secs: secs || 2.4 }); }
  function me(line, secs) { say(P(), line, secs || 1.8); }
  const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen",
    "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  function word(n) { n |= 0; return n <= 20 ? ONES[n] : n < 30 ? "twenty " + ONES[n - 20] : n < 40 ? "thirty" + (n > 30 ? " " + ONES[n - 30] : "") : String(n); }
  function Cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  // the last name of an officer, the name of a man
  function last(gd) { const n = (gd && gd.data && gd.data.name) || "Officer"; const L = String(n).replace(/\s*\(.*\)/, "").split(/\s+/); return L[L.length - 1]; }
  function nameOf(n) { return n && n.data && n.data.name ? Cap(String(n.data.name).replace(/^(the|a|an)\s+/i, "")) : "That man"; }
  function tagOf(c) { return c ? String(c.tag || c.name || ("Cell " + (c.i + 1))) : ""; }
  function zone(x, z) {
    const S2 = sched();
    if (S2 && S2.inBlock && S2.inBlock(x, z, 0.5)) return "the tier";
    if (x > -30 && x < -18 && z > 5 && z < 23) return "chow hall";
    if (z > 60) return "south block";
    if (z < -44) return "the wing";
    return "the yard";
  }

  /* ---------------- the state of him ---------------- */
  const S = CBZ._shiftState = {
    on: false, phase: "off", day: 0, rec: 0, dayRec: 0, respect: 0, has: null, clocked: false, count: null, hold: false, panelT: 0, call: null,
    events: [], evid: [], writes: 0, searches: 0, tossed: null, q: [], qT: 0, sgt: null, men: [], book: 0, dummy: null, walk: null, stolen: null, keyMan: null,
    hist: hist0(), fade: null, over: false, best: "", worst: "", t: 0, rapped: null,
  };
  function hist0() { return { pillowNew: false, keysGone: false, saved: false, sold: false, miscount: 0, missed: 0, blades: 0, lost: 0, bribes: 0, hands: 0, staff: false }; }
  function freshDay() {
    S.has = { keys: false, radio: false, spray: 0 }; S.clocked = false; S.count = null; S.hold = false; S.panelT = 0; S.call = null; S.events.length = 0;
    S.tossed = null; S.q.length = 0; S.qT = 0; S.book = 0; S.dummy = null; S.dayRec = 0; S.best = ""; S.worst = ""; S.t = 0; S.rapped = null;
    S.relief = null; S.pockets = null; S.fightCD = 0; S.alarm = null; S.wordSaid = false; S.lateT = 0; S.returned = { keys: false, radio: false, spray: false };
    S.dayWrites = 0; S.daySearch = 0; S.helpT = 0; S.roll = 0; S.nagD = false; S.open = null; S.tucked = false; S.tuckT = 0; S.answer = null; S.racking = null; S.punching = false;
    S.walk = null; S.stolen = null; S.radioGone = false; S.ever = false; S.buzz = 0; S.deaf = 0; S.levT = 0; S.brewN = 0; S.jumpT = 0; S.hitStaff = null; S.died = false; S.shotT = null; S.stripes = false; S.over = false;
  }
  // (a day is worth ten at the most: nobody is made on one good morning)
  function good(n, why, line) { n = Math.min(n, Math.max(0, 10 - S.dayRec)); S.rec += n; S.dayRec += n; if (why) S.best = why; if (CBZ.warden && CBZ.warden.officer && n >= 2) CBZ.warden.officer(1, null); if (line) radioIn(line); }
  function bad(n, why, line) { S.rec -= n; S.dayRec -= n; if (why) S.worst = why; if (why === "death") S.died = true; if (CBZ.warden && CBZ.warden.officer) CBZ.warden.officer(-1, null); if (line) radioIn(line); }

  /* ---------------- voices ----------------
     The radio is a radio: no set on your shoulder, no voice. */
  function radioIn(line, secs) {
    if (!S.has || !S.has.radio || !CBZ.speech) return false;
    sfx("blip", 0.45);
    CBZ.speech.phone(line, { secs: secs || 3.2 });
    return true;
  }
  function radioOut(line, fn) {
    const K = kit(); let said = false;
    const speak = function () { if (!said) { said = true; me(line, 2); } }, over = function () { speak(); if (fn) fn(); };
    if (!K || !K.start(P(), "mic", { secs: Math.max(0.9, 0.3 + String(line).length * 0.045), onKey: speak, onEnd: over })) over();
  }
  // lines said in turn: [who, line, secs, fn]
  function script(L) { for (let i = 0; i < L.length; i++) S.q.push(L[i]); }
  function talk(dt) {
    if (S.qT > 0) { S.qT -= dt; return; }
    const q = S.q.shift();
    if (!q) return;
    if (q[1]) { if (q[0] === "radio") radioIn(q[1], q[2]); else if (alive(q[0])) say(q[0], q[1], q[2] || 2.2); }
    if (q[3]) q[3]();
    S.qT = (q[2] || 2.2) + 0.25;
  }

  /* ---------------- pills ---------------- */
  function pill(id, fn, label, p, o) {
    o = o || {};
    if (!CBZ.prisonPrompt) return;
    CBZ.prisonPrompt("ps-" + id, "@" + fn, label, Object.assign({ at: p, key: "E", bind: true, noReach: true }, o));
  }
  // the radio's own button: it answers whatever else you are standing at
  function radioPill(fn, label, sub) { pill("radio", fn, label, null, { key: "Y", always: true, dock: true, group: "ps-radio", row: 9, sub: sub || undefined }); }
  /* YOUR HANDS do one thing at a time. A board under your arm is not in the way
     of the next thing, nor is what you are holding up for him to see; and one
     hand under a mattress leaves you the other (`up`). */
  function idle(p, up) {
    const K = kit(); if (!K) return true;
    const b = K.on(p, "board"), c = K.on(p, "clicker"); if ((b && b.mode !== "carry") || (c && c.tk > 0)) return false;
    const by = function (s) { const k = K.arm(p, s); return !k || k === "board" || k === "clicker" || k === "show" || (up && k === "hands"); };
    return by("l") && by("r");
  }
  function free(up) {
    const p = P(), V = CBZ.verbs;
    if (!p || p.dead || (p.stun || 0) > 0 || (p.captureState && p.captureState !== "normal")) return false;
    if (!idle(p, up === true)) return false;
    if (V && V.pickupOf && V.pickupOf(p)) return false;
    const C = V && V.touchOf ? V.touchOf(p) : null; if (C && !C.sustain) return false;      // (a hand resting on a wall is not a job)
    return !(V && V.busy && V.busy(p));
  }
  // a hand on a thing. (CBZ.verbs.touch runs fn itself when it cannot play, so fn runs once either way.)
  // With the count sheet under his left arm it is the right one that goes out.
  function hand(spec, fn) {
    const V = CBZ.verbs, K = kit(), arm = K && K.arm(P(), "l") ? "r" : undefined;
    if (V && V.touch) V.touch(P(), Object.assign({ kind: "handle", again: true, onTouch: fn, arm: arm }, spec)); else fn();
  }
  function near(p, r) { const q = P().pos; return !!p && Math.abs((p.y || 0) - (q.y || 0)) < 2.6 && Math.hypot(p.x - q.x, p.z - q.z) < r; }
  function facing(p, c) {
    const q = P().pos, yaw = CBZ.cam ? CBZ.cam.yaw : 0, dx = p.x - q.x, dz = p.z - q.z, L = Math.hypot(dx, dz);
    return L < 0.5 || (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / L > (c == null ? 0.35 : c);
  }

  /* ==========================================================
     THE MORNING
     ========================================================== */
  function groundCells() { const C = CBZ.cellblock; return C && C.cells ? C.cells.filter(function (c) { return !c.tier && !c.fy; }) : []; }
  function menIn(c) {
    const out = [], L = CBZ.npcs || [], C = CBZ.cellblock;
    for (let i = 0; i < L.length; i++) { const n = L[i]; if (!inmate(n) || n.dead || n.escaped) continue; const p = n.group.position; if (C.cellAt(p.x, p.z, 0.05, p.y) === c) out.push(n); }
    return out;
  }
  // everybody in his own rack, asleep, before you have your coat off
  function tuckIn() {
    const L = CBZ.npcs || [], R = CBZ.prisonRest;
    if (!R || !R.place || !R.beds.length) return false;
    for (let i = 0; i < L.length; i++) {
      const n = L[i];
      if (!inmate(n) || n.dead || n.escaped || n._sm) continue;
      if (n._propSeat && CBZ.rest.up) CBZ.rest.up(n, true);
      if (n._propLie || n._propBed) continue;
      const b = R.place(n); if (!b) continue;
      const q = CBZ.rest.approach(b), c = b._room, p = n.group.position;
      if (!q || !isFinite(q.x)) continue;
      p.set(q.x, c ? c.fy || 0 : 0, q.z);
      n.aiState = "wander"; n.foe = null; n.huntPlayer = 0; n.pause = 3;
      if (n.target && n.target.set) n.target.set(q.x, 0, q.z);
      if (CBZ.bodyTeleported) CBZ.bodyTeleported(n);
      try { CBZ.rest.sleep(n, b); } catch (e) {}
    }
    if (CBZ.cellblock) CBZ.cellblock.lockAll(true);
    return true;
  }
  /* THE ROLL: the sergeant is the senior man who is neither up a tower nor in
     somebody's pocket; three of the others stand it with you. */
  function officers() { return (CBZ.guards || []).filter(function (g2) { return alive(g2) && g2.kind === "guard" && !g2.towerPost && g2.post !== "tower"; }); }
  function muster() {
    const R = room(), L = officers();
    if (!R || !L.length) return;
    // the same sergeant every day: he is who remembers
    if (!alive(S.sgt)) S.sgt = L.slice().sort(function (a, b) { return (a.corrupt ? 1 : 0) - (b.corrupt ? 1 : 0) || (b.rank || 0) - (a.rank || 0); })[0];
    S.men = L.filter(function (x) { return x !== S.sgt; }).sort(function (a, b) { return dist(a, 0, -30) - dist(b, 0, -30); }).slice(0, 3);
    put(S.sgt, R.sergeant, "desk");
    S.men.forEach(function (m, i) { put(m, R.line[i], "muster"); });
  }
  function put(gd, q, k) {
    if (!gd || !q) return;
    errand(gd, k, { x: q.x, z: q.z, ry: q.ry }); gd._returning = false;
    gd.group.position.set(q.x, 0, q.z); gd.group.rotation.y = q.ry;
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(gd);
    if (CBZ.moves && CBZ.moves.motor) CBZ.moves.reset(CBZ.moves.motor(gd), gd.group.position);
  }
  /* AN ERRAND is a job like any other (g._job, systems/officers.js): whatever he
     was on is put down first, and he goes back to his round when it is over. */
  const HURRY = { sweep: 1, backup: 1, partner: 1, take: 1 };          // (control has the doors open ahead of these)
  function errand(gd, kind, o) {
    const F = CBZ.officers; if (!gd) return;
    if (F) { F.dropJob(gd); F.endPost(gd); }
    gd._duty = null; gd.investigate = null; gd.hunt = 0;
    gd._job = Object.assign({ kind: kind, t: 0, run: !!HURRY[kind], step: guardStep, end: function (g2) { g2._returning = true; if (kind === "take" && !this.two) later(2.5, gone2); } }, o);
  }
  function job(gd) { const J = gd && gd._job; return J && J.step === guardStep ? J.kind : null; }
  // the sergeant called away from his desk goes back to it
  function deskTick() { const m = S.sgt, R = room(); if (R && alive(m) && !m._job && !m._duty && loose(m)) errand(m, "desk", { x: R.sergeant.x, z: R.sergeant.z, ry: R.sergeant.ry }); }
  function release(gd) { if (job(gd)) { if (CBZ.officers) CBZ.officers.dropJob(gd); else gd._job = null; } }
  // somebody who could be sent: not the sergeant, not a man with a prisoner or a case of his own
  function loose(x) { return !x._yardCase && !x._escort && !(x.hunt > 0) && !(x._job && !x._job.soft); }
  function spare(x) { return x !== S.sgt && loose(x); }
  function duties(gd) { const w = (gd.waypoints && gd.waypoints[0]) || gd.start || gd.group.position; const x = w.x != null ? w.x : w[0], z = w.z != null ? w.z : w[1]; const s = zone(x, z); return s === "the tier" ? "upper tier" : s === "the yard" ? "yard" : s === "the wing" ? "wing door" : s; }

  /* WHAT KIND OF DAY IT IS. The first morning always has a man who will not
     get up; a dummy is one morning in two, and never two running. */
  function plan() {
    const R = room(), cells = groundCells().filter(function (c) { return menIn(c).length === 1; });
    const M = CBZ.prisonShiftMen;
    // a man who has your keys does not stay for breakfast
    const km = S.keyMan; S.keyMan = null;
    const hasKm = !!km && cells.some(function (c) { return menIn(c)[0] === km; });
    const wantDummy = R && cells.length > 6 && (hasKm || (S.lastDummy !== S.day - 1 && (S.day === 2 && !(S.lastDummy > 0) ? true : Math.random() < 0.5)));
    if (wantDummy) {
      const L = cells.map(function (c) { const n = menIn(c)[0]; return { c: c, n: n, w: (n === km ? 9 : 0) - (n._psRan || 0) + ((n.personality && n.personality.nerve) || 0.5) + Math.random() * 0.5 - (n.isLeader ? 1 : 0) - (n.role === "merchant" || n.role === "dealer" ? 1 : 0) }; });
      L.sort(function (a, b) { return b.w - a.w; });
      const o = L[0], h = hideSpot();
      if (o && h && R.dummy.show(o.c)) {
        const n = o.n;
        S.lastDummy = S.day; S.dummy = { cell: o.c, n: n, found: false, passed: false, t: 0 };
        if (CBZ.rest.up) { try { CBZ.rest.up(n, true); } catch (e) {} }
        if (CBZ.rest.unclaim) CBZ.rest.unclaim(n, "_restBed"); n._restBed = null;
        n._shiftGone = true; n.pause = 0; n._psRan = (n._psRan || 0) + 1;
        n._sm = { k: "hide", x: h.x, z: h.z, t: 0 };
        n.group.position.set(h.x, 0, h.z); if (CBZ.bodyTeleported) CBZ.bodyTeleported(n);
        if (n.target) n.target.set(h.x, 0, h.z);
      }
    }
    // the ones who will not get up for the klaxon
    const sl = cells.filter(function (c) { return !S.dummy || c !== S.dummy.cell; });
    const k = 1 + (Math.random() < 0.6 ? 1 : 0);
    for (let i = 0; i < k && sl.length; i++) { const n = menIn(sl.splice((Math.random() * sl.length) | 0, 1)[0])[0]; if (n) n._sleepIn = true; }
    // what the radio will want of you, and when
    S.events.push({ h: 7.7 + Math.random() * 0.5, fn: orderToss });
    if (M) {
      // the new man is looked over on his first morning, and again if the yard thinks he is soft
      if (S.day === 1 || S.respect < -2) S.events.push({ h: 7.25 + Math.random() * 0.2, fn: M.test });
      S.events.push({ h: 8.6 + Math.random() * 0.6, fn: M.brew });
      S.events.push({ h: 10.2 + Math.random() * 0.8, fn: M.informant });
      S.events.push({ h: 13.2 + Math.random() * 0.6, fn: S.day > 1 && Math.random() < 0.5 ? orderToss : M.brew });
      if (S.day > 1) S.events.push({ h: 15 + Math.random() * 0.6, fn: M.informant });
    }
  }
  /* SOMEWHERE TO LIE UP: on the ground hard against something his height,
     well off the block gate and out of chow. Read off the yard's own
     colliders, once. */
  let HIDES = null;
  function hides() {
    if (HIDES) return HIDES;
    HIDES = [];
    const N = CBZ.navGrid, L = CBZ.colliders || [];
    const solid = function (x, z, r) {
      for (let i = 0; i < L.length; i++) { const c = L[i]; if (!c || (c.y0 != null && c.y0 > 0.9) || (c.y1 != null && c.y1 < 0.15)) continue; if (c.maxX > x - r && c.minX < x + r && c.maxZ > z - r && c.minZ < z + r) return true; }
      return false;
    };
    const open = function (x, z) {
      if (Math.abs(x) > 41 || z < 9 || z > 51 || (x > -31 && x < -17 && z < 24)) return false;
      for (let i = 0; i < HIDES.length; i++) if (Math.hypot(HIDES[i].x - x, HIDES[i].z - z) < 4) return false;
      return !solid(x, z, 0.4) && (!N || !N.standable || N.standable(x, z));
    };
    for (let i = 0; i < L.length && HIDES.length < 24; i++) {
      const c = L[i], w = c.maxX - c.minX, d = c.maxZ - c.minZ, mx = (c.minX + c.maxX) / 2, mz = (c.minZ + c.maxZ) / 2;
      if ((c.y0 != null && c.y0 > 0.5) || (c.y1 != null && c.y1 < 1.0) || Math.max(w, d) < 0.7 || mz < 6 || mz > 53 || Math.abs(mx) > 44) continue;
      // the far side of it from the gate first
      const P4 = [[mx, c.maxZ + 0.6], [mx < 0 ? c.minX - 0.6 : c.maxX + 0.6, mz], [mx < 0 ? c.maxX + 0.6 : c.minX - 0.6, mz], [mx, c.minZ - 0.6]];
      for (let k = 0; k < 4; k++) if (open(P4[k][0], P4[k][1])) { HIDES.push({ x: P4[k][0], z: P4[k][1] }); break; }
    }
    if (HIDES.length < 3) [[-39, 47], [39, 47], [-39, 30], [39, 30]].forEach(function (q) { if (open(q[0], q[1])) HIDES.push({ x: q[0], z: q[1] }); });
    return HIDES;
  }
  function hideSpot() { const H = hides(); return H.length ? pick(H) : null; }

  function rollCall() {
    if (S.roll || !alive(S.sgt)) return;
    const K = kit(), sg = S.sgt, L = [], H = S.hist;
    S.roll = 1;
    if (K) K.start(sg, "board", { mode: "read", secs: 11 });
    const late = hour() > 5.02 && hour() < 12;
    if (late) L.push([sg, "You're late.", 1.6]);
    S.men.forEach(function (m) { if (alive(m)) L.push([sg, last(m) + ", " + duties(m) + ".", 1.5]); });
    // what he remembers, worst first
    const y = S.yday;
    if (y) {
      if (y.keys) L.push([sg, "Every lock in here got changed last night. That's you.", 3]);
      if (y.pillow) L.push([sg, "You counted a pillow yesterday.", 2.4]);
      else if (y.lost) L.push([sg, "A man bled out on your watch.", 2.4]);
      else if (y.saved) L.push([sg, "Good work on the yard yesterday.", 2.2]);
      else if (y.rec <= -2) L.push([sg, "Yesterday was a mess. Fix it.", 2.2]);
      else if (y.rec >= 4) L.push([sg, "Warden likes your numbers.", 2]);
      if (y.staff) L.push([sg, "You swung on one of mine. Do it again and you leave in cuffs.", 3.4]);
      else if (y.hands) L.push([sg, y.hands > 1 ? "They all say the same thing about you. Keep your hands off them." : "I heard you hit a man. Don't.", y.hands > 1 ? 3.4 : 2.4]);
      if (y.sold) { L.push([sg, "Somebody says you're for sale.", 2.6]); bad(2, "sold"); }
    } else L.push([sg, "New man. You've got the ground tier.", 2.4]);
    L.push([sg, Cap(word(S.book)) + " on it. Count them.", 2.4]);
    if (!y) L.push([sg, "If he doesn't move, he isn't counted.", 2.6]);
    const M = CBZ.prisonShiftMen, w = M && M.watch ? M.watch() : null;
    if (w && S.day > 1) L.push([sg, "Watch " + nameOf(w) + " today.", 2.2]);
    L.push([null, null, 0.2, function () { S.men.forEach(release); S.roll = 2; }]);
    script(L);
  }

  /* ---- the gear, off the wall ---- */
  function take(what) {
    const R = room(), V = CBZ.verbs; if (!R || !free()) return;
    const m = R.mesh[what];
    const got = function () {
      if (m) m.visible = false;
      if (what === "keys") { S.has.keys = S.ever = true; sfx("coin", 0.5); } else if (what === "radio") { S.has.radio = true; sfx("click", 0.6); } else { S.has.spray = 5; sfx("cloth", 0.5); }
      if (what === "radio" && S.phase !== "off") S.q.push(["radio", "Control to ground tier. Radio check.", 2.6]);
    };
    if (V && V.pickup && m) V.pickup(P(), m, { pose: "grip", onTaken: got }); else got();
  }
  function hang(what) {
    const R = room(), V = CBZ.verbs; if (!R || !free()) return;
    const m = R.mesh[what];
    const back = function () {
      if (m) m.visible = true;
      if (what === "keys") { S.has.keys = false; sfx("coin", 0.5); } else if (what === "radio") { S.has.radio = false; S.call = null; sfx("click", 0.6); } else { S.has.spray = 0; sfx("click", 0.4); }
      S.returned[what] = true;
    };
    if (V && V.putDown && m) { m.visible = false; V.putDown(P(), m, null, { pose: "grip", onPlaced: back }); } else back();
  }
  CBZ.psTakeKeys = () => take("keys"); CBZ.psTakeRadio = () => take("radio"); CBZ.psTakeSpray = () => take("spray");
  CBZ.psHangKeys = () => hang("keys"); CBZ.psHangRadio = () => hang("radio"); CBZ.psHangSpray = () => hang("spray");
  // the card: out of the rack, into the throat of the clock, back in the rack
  function punch(done) {
    const R = room(), V = CBZ.verbs; if (!R || !free() || S.punching) return;
    const card = R.mesh.card;
    const stamp = function () { sfx("rack", 0.55); at("metal_hit", R.at.card.x, R.at.card.z, 0.35, 5); };
    S.punching = true;
    const end = function () { S.punching = false; if (card) card.visible = true; done(); };
    if (!V || !V.pickup || !V.touch) { stamp(); end(); return; }
    V.pickup(P(), card, { pose: "card", keep: true, onTaken: function () { sfx("paper", 0.4); }, onDone: function () {
      const p = R.at.card;
      V.touch(P(), { point: { x: p.x, y: p.y, z: p.z }, normal: { x: p.nx, y: 0, z: p.nz }, kind: "card", hold: 0.35, key: "ps-clock", again: true, onTouch: stamp, onDone: end });
    } });
  }
  CBZ.psClockIn = function () { punch(function () { S.clocked = true; S.lateT = Math.max(0, hour() - 5); }); };
  CBZ.psClockOut = function () { punch(goHome); };

  /* ==========================================================
     THE COUNT
     ========================================================== */
  function takesCount(id) { return on() && S.on && id === "wake" && S.phase !== "off" && !S.over; }
  function startCount() {
    S.phase = "count"; S.hold = true;
    S.count = { n: new Map(), tally: 0, tries: 0, t: 0, said: 0, wait: false, held: false };
  }
  function cellHere() {
    const L = groundCells(), q = P().pos; let b = null, bd = 1.75;
    if (Math.abs(q.y || 0) > 1.2) return null;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], dx = q.x - c.doorX, dz = q.z - c.doorZ, out = dx * c.dx + dz * c.dz;
      const d = Math.hypot(dx, dz);
      if (d < bd && out > -0.25 && facing({ x: c.x, z: c.z }, 0.2)) { bd = d; b = c; }
    }
    return b;
  }
  let HERE = null;
  /* THE SHEET comes out at the first cell and stays under your arm between
     them; with a torch in your hand it is the thumb counter. Draw your weapon
     and it is put away. */
  const drawn = () => !!(CBZ.playerArmed && CBZ.playerArmed());
  function sheet() {
    const K = kit(), F = CBZ.playerFlashlight, dark = !!(F && F.on() && F.kind() !== "phone"), k = dark ? "clicker" : "board"; if (!K) return null;
    const o = dark ? "board" : "clicker"; if (K.on(P(), o)) K.stop(P(), o);
    return K.on(P(), k) || K.start(P(), k, { keep: function () { return !drawn(); } });
  }
  function away() { const K = kit(); if (K) { K.stop(P(), "board"); K.stop(P(), "clicker"); } }
  CBZ.psCount = function () {
    const C = S.count, c = HERE; if (!C || !c || !free()) return;
    C.n.set(c, (C.n.get(c) || 0) + 1); C.tally++;
    const s = sheet(); if (s) s.tick();
  };
  CBZ.psUncount = function () { const C = S.count, c = HERE; if (!C || !c || !(C.n.get(c) > 0)) return; C.n.set(c, C.n.get(c) - 1); C.tally--; sfx("paper", 0.4); };
  /* KNUCKLES ON THE BARS. A sleeper stirs and swears and gets up. A man who is
     up already looks round. A blanket does neither. */
  CBZ.psRap = function () {
    const c = HERE; if (!c || !free()) return;
    let k = 0;
    const knock = function () { at("metal_hit", c.doorX, c.doorZ, 0.55, 9); if (++k < 3) later(0.17, knock); else later(0.55, function () { answer(c); }); };
    const w = Math.min(0.42, (c.half || 0.6) * 0.6), side = c.dx ? { x: c.doorX, z: c.doorZ + w } : { x: c.doorX + w, z: c.doorZ };
    hand({ point: { x: side.x + c.dx * 0.06, y: (c.fy || 0) + 1.28, z: side.z + c.dz * 0.06 }, normal: { x: c.dx, y: 0, z: c.dz }, hold: 0.55, key: "ps-rap" + c.i }, knock);
  };
  const UP = ["Yeah. I'm up.", "All right, all right.", "I heard you.", "It's five in the morning, man."];
  const HI = ["Right here, boss.", "Still here.", "Where would I go?", "Yeah?"];
  function answer(c) {
    const L = menIn(c); let n = null;
    for (let i = 0; i < L.length && !n; i++) if (L[i]._sleepIn || L[i]._propLie) n = L[i];
    S.rapped = { c: c, t: S.t };
    if (!n) n = L[0];
    if (!n) return;                                        // nobody says a word
    if (n._sleepIn || n._propLie) {
      n._sleepIn = false;
      say(n, pick(UP), 2);
      later(0.7, function () { if (alive(n) && CBZ.rest.up) { try { CBZ.rest.up(n); } catch (e) {} } });
    } else { say(n, pick(HI), 1.7); if (CBZ.npcStare) CBZ.npcStare(n, 2.5, P().pos); }
  }
  CBZ.psOpen = function () {
    const c = HERE; if (!c || !free()) return;
    S.open = c;
    const r = CBZ.prisonDoorToggle ? CBZ.prisonDoorToggle("prison-cell-" + c.i) : null;
    if (c.locked && !r) CBZ.cellblock.setDoor(c, false, true);
  };
  CBZ.psPull = function () {
    const R = room(), D = S.dummy; if (!R || !D || !free()) return;
    const p = R.dummy.at(); if (!p) return;
    const pull = function () { sfx("cloth", 0.9); R.dummy.pull(); D.found = true; D.foundT = S.t; };
    hand({ point: p, normal: { x: Math.sign(P().pos.x - p.x) || 1, y: 0.3, z: 0 }, hold: 0.3, key: "ps-pull" + S.day }, pull);
  };
  CBZ.psCallIt = function () {
    if (!free()) return;
    const D = S.dummy, C = S.count;
    if (D && D.found && !D.called) { D.called = true; radioOut("Dummy in " + tagOf(D.cell) + ". One out.", function () { raise(true); }); return; }
    if (!C || !(C.tally > 0)) return;
    const n = C.tally;
    C.wait = true;
    radioOut("Ground tier, " + word(n) + ".", function () { later(0.9, function () { heard(n); }); });
  };
  function bodies() { let k = 0; groundCells().forEach(function (c) { k += menIn(c).length; }); return k; }
  function heard(n) {
    const C = S.count; if (!C) return;
    C.wait = false;
    const D = S.dummy, real = bodies(), gone = D && !D.found ? 1 : 0;
    // the one you took out of the yard yourself is in cuffs, not in his cell
    const out = D && D.early && menIn(D.cell).indexOf(D.n) < 0 ? 1 : 0;
    if (out && (n === real || n === real + 1)) { radioIn("Copy, " + word(real) + " and one in cuffs. Rack them."); good(1, "count"); cleared(); return; }
    if (n === S.book && real + gone === S.book) {
      if (gone) D.passed = true;
      radioIn(gone ? "Copy, " + word(n) + ". Rack them." : pick(["Good count. Rack them.", "Copy, " + word(n) + ". Rack them.", "Count's clear. Rack them."]));
      if (!gone) good(C.tries ? 0 : 1, "count");
      cleared();
      return;
    }
    C.tries++;
    S.hist.miscount++;
    if (C.tries >= 2) {
      // your number was right about him and you did not see why: somebody else goes and looks
      if (gone && n === real) { bad(1, "count", "Stay there. I'm sending a man."); C.held = true; later(9, function () { if (!D.found) { D.found = D.called = true; const R = room(); if (R) R.dummy.pull(); radioIn("It's a pillow. " + tagOf(D.cell) + ". You walked past it."); raise(false); } }); return; }
      bad(2, "count", "I'll send somebody who can count."); if (gone) D.passed = true; cleared(); return;
    }
    radioIn("Book says " + word(S.book) + ". Count again.");
    C.n.clear(); C.tally = 0; away();                      // (a clean sheet)
  }
  function cleared() { away(); S.count = null; S.phase = "rack"; S.panelT = 0; }

  /* ONE OUT. The siren, everybody behind his door, two officers to the yard,
     and whoever finds him first. */
  function raise(mine) {
    const D = S.dummy; if (!D || S.alarm) return;
    S.alarm = { t: 0, n: D.n };
    if (mine) radioIn("Lock it down. Find him."); else later(3, function () { radioIn("Lock it down. Find him."); });
    if (CBZ.sfx) CBZ.sfx("siren");
    if (CBZ.lockdown) CBZ.lockdown.begin("count", { hunt: false, max: 160 });
    if (mine) good(3, "dummy");
    if (S.count) { S.count.held = true; away(); }
    const H = hides().slice(), L = officers().filter(function (x) { return spare(x) && !x._duty; }).sort(function (a, b) { return dist(a, 0, 20) - dist(b, 0, 20); }).slice(0, 2);
    L.forEach(function (m, i) { errand(m, "sweep", { pts: H.filter(function (_, j) { return j % 2 === i; }), i: 0 }); });
    later(3.5, function () { radioIn("He's not in the wing. Try the yard."); });
  }
  /* YOU FOUND THE MAN BEFORE ANYBODY MISSED HIM. */
  function earlyCatch() {
    const D = S.dummy; if (!D || D.found || D.done || S.alarm || !D.n.cuffed || S.phase === "off") return;
    D.found = D.called = D.done = D.early = true; D.n._shiftGone = false;
    good(4, "caught"); S.hist.saved = true;
    radioOut("I've got one in the yard. He's out of " + tagOf(D.cell) + ".", function () { later(1, function () { radioIn("Out of a locked cell? Bring him in.", 2.8); }); });
  }
  function alarmTick(dt) {
    const A = S.alarm, n = A.n; if (!A) return;
    A.t += dt;
    const got = n.cuffed || n.ko > 0 || n.dead;
    if (!got && A.t < 150) return;
    S.alarm = null;
    officers().forEach(function (m) { if (job(m) === "sweep") release(m); });
    if (CBZ.lockdown) CBZ.lockdown.end();
    n._shiftGone = false;
    if (S.dummy) S.dummy.done = true;
    if (got) {
      const mine = dist(n, P().pos.x, P().pos.z) < 7;
      radioIn(mine ? "Good catch. That's your count." : "We have him. That's your count.");
      if (mine) { good(3, "caught"); S.hist.saved = true; }
    } else { radioIn("He's over the wire. Close it out."); n._sm = null; n.escaped = true; n.group.visible = false; bad(1, "lost"); }
    if (S.count) cleared();
  }

  /* ---- the lever ---- */
  // from the moment you come on until the lever is thrown
  function holdDoors() { return on() && S.on && (S.hold || S.phase === "setup" || S.phase === "in"); }
  CBZ.psRack = function () {
    const R = room(); if (!R || S.racking || !free()) return;
    const p = R.at.panel;
    hand({ point: { x: p.x, y: p.y, z: p.z }, normal: { x: 0, y: 0.6, z: 0.8 }, hold: 0.6, key: "ps-lever" + S.day }, rack);
  };
  function rack() {
    if (S.racking) return;
    S.racking = { t: 0, i: 0, L: groundCells() };
    const R = room(); if (R) at("switch", R.at.panel.x, R.at.panel.z, 0.9, 8);
  }
  function rackTick(dt) {
    const K = S.racking, R = room();
    if (!K) { if (S.levT > 0 && R) { S.levT -= dt; if (S.levT < 0.5) R.lever(Math.max(0, S.levT / 0.5)); } return; }      // eased back up for the evening
    K.t += dt;
    if (R) R.lever(Math.min(1, K.t / 0.4));
    while (K.i < K.L.length && K.t > 0.45 + K.i * 0.16) { const c = K.L[K.i++]; c._keyed = true; CBZ.cellblock.setDoor(c, false, true); }      // (each leaf voices itself)
    if (K.i >= K.L.length && K.t > 0.9 + K.L.length * 0.16) { S.racking = null; S.hold = false; S.levT = 5; if (S.phase === "rack") startDay(); }
  }
  function startDay() { S.phase = "day"; if (CBZ.DAY_SECONDS) CBZ.DAY_SECONDS.escape = HOUR_DAY * 24; }

  /* ==========================================================
     THE RADIO: it calls you, and it wants an answer
     ========================================================== */
  function ring(c) {                                      // {line, copy(), miss()}
    if (!S.has.radio && !S.radioGone) S.deaf++;            // he is calling a man who left his set on the wall
    if (!S.has.radio || S.call) return false;
    S.call = Object.assign({ t: 0, n: 1 }, c);
    radioIn(c.line, 3.6);
    return true;
  }
  CBZ.psCopy = function () {
    const c = S.call; if (!c || !free()) return;
    S.call = null;
    radioOut(pick(["Copy.", "On my way.", "Copy that."]), c.copy);
  };
  function callTick(dt) {
    const c = S.call; if (!c) return;
    c.t += dt;
    if (c.t < 9) return;
    c.t = 0;
    if (c.n++ >= 2) { S.call = null; S.hist.missed++; bad(1, "radio", "Ground tier, answer your radio."); if (c.miss) c.miss(); return; }
    radioIn("Control to ground tier. Answer me.", 2.8);
  }

  /* ---- SHAKE A CELL DOWN. The bed, the shelf, the places a man uses and the
     hands that go through them are the ones every officer's search has
     (systems/celltoss.js). This is the order for it, and what becomes of what
     you find. */
  const CT = () => CBZ.cellToss || null;
  function carried(n) {
    const E = CBZ.econ, C = CBZ.prisonSnitch && CBZ.prisonSnitch.contra, L = C && E && E.rollDrops ? E.rollDrops(n, { peek: true }) : null;
    return L ? L.items.filter(function (x) { return C.test(x); }) : [];
  }
  function tossing() { return on() && S.on && !!(S.tossed || (S.call && S.call.toss)); }
  function orderToss() {
    const X = CT(); if (!X || S.tossed) return;
    let L = groundCells().filter(function (c) { return c.bunk && !c._tossed && alive(c.owner); });
    const dirty = L.filter(function (c) { return carried(c.owner).length && X.keeps(c.owner); });
    if (dirty.length && Math.random() < 0.75) L = dirty;
    const c = pick(L); if (!c) return;
    const T = { cell: c, n: c.owner, t: 0, j: null };
    // (somebody else is in the middle of one, or the radio is busy: later)
    if (X.live() || !ring({ line: "Shake down " + tagOf(c) + ".", toss: true, copy: function () { S.tossed = T; S.open = c; } })) S.events.push({ h: hour() + 0.3, fn: orderToss });
  }
  function dropToss() { const T = S.tossed; S.tossed = null; S.open = null; if (T && T.j && !T.j.over) CT().end(T.j); }
  function tossTick(dt) {
    const T = S.tossed, X = CT(); if (!T) return;
    if ((T.t += dt) > 130) { dropToss(); bad(1, "search", tagOf(T.cell) + ". I asked you this morning."); return; }
    if ((!T.j || T.j.over) && dist({ pos: P().pos }, T.cell.x, T.cell.z) < 4.2) T.j = X.byHand(T.cell, { say: me });
  }
  CBZ.psToss = function () {
    const T = S.tossed, X = CT(), V = CBZ.verbs, a = T && T.j ? X.ask(T.j) : null; if (!a || !free(true)) return;
    const J = T.j, n = T.n;
    if (a.id !== "take") {
      if (!X.go(J, a.id) || a.id === "man") return;
      // he does not like it, if he is there to see it
      if (!T.said && alive(n) && dist(n, T.cell.x, T.cell.z) < 9) { T.said = true; if (CBZ.npcStare) CBZ.npcStare(n, 3, P().pos); later(0.8, function () { if (alive(n)) say(n, X.keeps(n) ? "There's nothing in there." : "You know I'm clean, man.", 2); }); }
      return;
    }
    const got = function () { const it = X.took(J); if (!it) return; if (/^block keys$/i.test(it)) CBZ.prisonShiftMen.gotKeys(n); else seize(n, it); };
    if (V && V.pickup && J.thing) V.pickup(P(), J.thing, { pose: "card", onTaken: got }); else got();
  };
  CBZ.psTossDone = function () {
    const T = S.tossed, J = T && T.j; if (!J || !free()) return;
    const L = J.found.slice(), left = !!(J.got && J.got.length);
    S.tossed = null; S.open = null;
    radioOut(tagOf(T.cell) + (L.length ? ". " + Cap(L.map(function (it) { const w = short(it); return (/s$/.test(w) ? "" : "one ") + w; }).join(", ")) + "." : "'s clean."), function () {
      if (!J.over) CT().end(J);
      if (!L.length && left) return later(1, function () { bad(1, "left it"); });       // he saw it and walked away from it
      good(L.length ? 2 : 1, "search"); later(0.8, function () { radioIn(L.length ? "Good. Box it." : "Copy, clean.", 2.2); });
    });
  };
  function short(item) { const s = String(item || "").toLowerCase(); return /shiv|shank|razor/.test(s) ? "blade" : /phone/.test(s) ? "phone" : /pill|powder|painkiller/.test(s) ? "bag of pills" : /hooch/.test(s) ? "bottle" : /block keys/.test(s) ? "keys" : s; }
  // off him (or out of his cell) and into your pocket: evidence, until it is in the box
  function seize(n, item) {
    const L = n && n.loadout && n.loadout.items; if (L) { const i = L.indexOf(item); if (i >= 0) L.splice(i, 1); }
    if (CBZ.econ && CBZ.econ.addItem) CBZ.econ.addItem(item, 1);
    S.evid.push({ item: item, from: n, day: S.day });
    if (/shiv|shank/i.test(item)) S.hist.blades++;
    if (n) { n.playerGrudge = Math.min(14, (n.playerGrudge || 0) + 2); n._psCaught = S.t; n._psWhat = short(item); }
    if (CBZ.refreshInventory) CBZ.refreshInventory();
  }
  function held() { const E = CBZ.econ; return S.evid.filter(function (e) { return !E || !E.hasItem || E.hasItem(e.item); }); }
  CBZ.psDrop = function () {
    const R = room(), e = held()[0]; if (!R || !e || !free() || e.going) return;
    const p = R.at.drop;
    e.going = true;
    hand({ point: { x: p.x, y: p.y, z: p.z }, normal: { x: p.nx, y: 0, z: p.nz }, kind: "card", hold: 0.3, key: "ps-drop" + (S.t * 10 | 0) }, drop);
    function drop() {
      at("metal_hit", p.x, p.z, 0.5, 6);
      if (CBZ.econ && CBZ.econ.takeItem) CBZ.econ.takeItem(e.item, 1);
      S.evid.splice(S.evid.indexOf(e), 1);
      if (!(S.pockets && S.pockets.asked)) good(1, "evidence");
      if (CBZ.refreshInventory) CBZ.refreshInventory();
    }
  };

  /* ---- A FIGHT YOU CANNOT SEE is a voice on your shoulder ---- */
  function fightWatch() {
    if (S.phase !== "day" || S.call || S.t < S.fightCD || !S.has.radio || S.answer) return;
    const L = CBZ.npcs || [], q = P().pos;
    for (let i = 0; i < L.length; i++) {
      const n = L[i];
      if (!alive(n) || n.aiState !== "fight" || !n.foe || !n.foe.group || n._lawBy) continue;
      const p = n.group.position, d = Math.hypot(p.x - q.x, p.z - q.z);
      if (d < 20 || d > 95 || Math.abs((p.y || 0) - (q.y || 0)) > 2.5) continue;
      S.fightCD = S.t + 70;
      const f = n.foe;
      ring({ line: "Fight, " + zone(p.x, p.z) + ". You're closest.", copy: function () { S.answer = { a: n, b: f, t: 0, x: p.x, z: p.z }; } });
      return;
    }
  }
  function answerTick(dt) {
    const A = S.answer; if (!A) return;
    A.t += dt;
    const q = P().pos, here = Math.hypot(q.x - A.x, q.z - A.z) < 9 || (alive(A.a) && dist(A.a, q.x, q.z) < 9);
    if (here && !A.here) { A.here = true; if (A.t < 45) good(1, "came"); }
    const over = !alive(A.a) || !alive(A.b) || (A.a.aiState !== "fight" && A.b.aiState !== "fight");
    if (A.here && over) { S.answer = null; if (alive(A.a) && alive(A.b)) { good(1, "broke it up"); radioIn("Copy, broken up.", 2); } return; }
    if (!A.here && A.t > 50) { S.answer = null; bad(2, "never came", "You said you were coming."); }
    else if (A.t > 90) S.answer = null;
  }

  /* ---- HELP. The button is there when it is needed, and somebody comes. ---- */
  function trouble() {
    const L = CBZ.npcs || [], q = P().pos; let b = null, bd = 12;
    for (let i = 0; i < L.length; i++) { const n = L[i]; if (!alive(n) || n.cuffed || n._ocT > 0) continue; if (!((n.huntPlayer || 0) > 0 || n._shankOut || (n.aiState === "fight" && n.foe))) continue; const d = dist(n, q.x, q.z); if (d < bd && Math.abs((n.group.position.y || 0) - (q.y || 0)) < 2) { bd = d; b = n; } }
    return b;
  }
  CBZ.psHelp = function () {
    const n = trouble(); if (!n || !free()) return;
    const q = P().pos, z = zone(q.x, q.z);
    S.helpT = S.t + 26;
    radioOut("Officer needs help, " + z + ".", function () {
      const L = officers().filter(function (x) { return spare(x) || job(x) === "partner"; }).sort(function (a, b) { return dist(a, q.x, q.z) - dist(b, q.x, q.z); }).slice(0, 3);
      L.forEach(function (m) { errand(m, "backup", { x: q.x, z: q.z }); });
      if (L[0]) later(0.7, function () { radioIn(last(L[0]) + "'s coming. Hold on.", 2.4); });
    });
  };

  /* ==========================================================
     OFFICERS ON THIS FILE'S ERRANDS (officers.js jobStep, every frame he is
     on one; false and it is over)
     ========================================================== */
  function guardStep(gd, dt) {
    const J = gd._job; if (!J || !on() || !S.on) return false;
    const W = CBZ.guardWalkTo, F = CBZ.guardFaceTo, ST = CBZ.guardStand, p = gd.group.position, q = P().pos;
    J.t += dt;
    if (J.kind === "muster" || J.kind === "desk") {
      const d = Math.hypot(J.x - p.x, J.z - p.z);
      if (d > 0.5) { W(gd, J.x, J.z, gd.speed || 2.4, dt, 0.3); return true; }
      ST(gd, dt);
      const dp = Math.hypot(q.x - p.x, q.z - p.z);
      if (J.kind === "desk" && dp < 4.5 && S.roll !== 1) F(gd, q.x, q.z, 0.001, dt);
      else F(gd, p.x + Math.sin(J.ry), p.z + Math.cos(J.ry), 0.001, dt);
      if (CBZ.guardLookAt && dp < 7) CBZ.guardLookAt(gd, q.x, q.z);
      return true;
    }
    if (J.kind === "sweep") {
      const n = S.alarm && S.alarm.n;
      if (!n || J.t > 170) return false;
      const d = Math.hypot(n.group.position.x - p.x, n.group.position.z - p.z);
      if (n._sm && n._sm.k === "spent" && d < 16 && CBZ.prisonBrain) { release(gd); CBZ.prisonBrain.beginCase(gd, n, "escape"); return true; }
      if (n._sm && n._sm.k === "run" && d < 22) { W(gd, n.group.position.x, n.group.position.z, (gd.speed || 2.4) * 1.9, dt, 0.9); return true; }
      const w = J.pts[J.i % Math.max(1, J.pts.length)]; if (!w) return false;
      if (Math.hypot(w.x - p.x, w.z - p.z) < 1.7 || (J.wt = (J.wt || 0) + dt) > 14) { J.look = (J.look || 0) + dt; ST(gd, dt); if (J.look > 1.6) { J.look = 0; J.wt = 0; J.i++; } return true; }
      gd.torchForce = true;
      W(gd, w.x, w.z, (gd.speed || 2.4) * 1.25, dt, 1.2);
      return true;
    }
    if (J.kind === "backup") {
      const n = trouble(), tx = n ? n.group.position.x : J.x, tz = n ? n.group.position.z : J.z, d = Math.hypot(tx - p.x, tz - p.z);
      if (J.t > 30) return false;
      if (d > 4) { W(gd, tx, tz, (gd.speed || 2.4) * 2.1, dt, 1.4); return true; }
      release(gd);
      if (n && CBZ.prisonBrain && CBZ.prisonBrain.beginCase) { say(gd, pick(["Get down!", "On the ground!", "Back off him!"]), 1.8); n.huntPlayer = Math.min(n.huntPlayer || 0, 1); CBZ.prisonBrain.beginCase(gd, n, "assault"); }
      return true;
    }
    if (J.kind === "partner") {
      // at your shoulder: he keeps your pace, looks where you are not looking,
      // and is in it before you ask when it starts
      if (S.phase !== "day" || J.t > J.max || gd.ko > 0) { if (S.phase === "day") say(gd, pick(["I gotta get back to my post.", "You're good. I'm heading back."]), 2); return false; }
      const n = trouble();
      if (n) { errand(gd, "backup", { x: q.x, z: q.z }); return true; }
      const yaw = CBZ.playerChar ? CBZ.playerChar.group.rotation.y : 0, sx = Math.sin(yaw), sz = Math.cos(yaw);
      const tx = q.x - sx * 0.95 + sz * 0.95, tz = q.z - sz * 0.95 - sx * 0.95, d = Math.hypot(tx - p.x, tz - p.z), dq = Math.hypot(q.x - p.x, q.z - p.z);
      if (d > 0.9 && dq > 1.5) { const sp = gd.speed || 2.4; W(gd, tx, tz, d > 6 ? sp * 2 : d > 2.2 ? sp * 1.45 : sp, dt, 0.5, false, q.y); return true; }
      ST(gd, dt);
      if ((J.look = (J.look || 0) - dt) < 0) { J.look = 1.6 + Math.random() * 2; J.a = yaw + (Math.random() - 0.5) * 2.6; }
      F(gd, p.x + Math.sin(J.a || yaw), p.z + Math.cos(J.a || yaw), 0.001, dt);
      return true;
    }
    if (J.kind === "take") {
      const d = Math.hypot(q.x - p.x, q.z - p.z), sp = gd.speed || 2.4;
      if (J.two) { if (d > 2.7) W(gd, q.x, q.z, sp * 1.6, dt, 2.3, false, q.y); else { ST(gd, dt); F(gd, q.x, q.z, 0.001, dt); } return true; }
      if (J.hold) { if (J.t - J.t0 > 11) gone2(); return true; }         // his hands are on you: the cuffing walks him
      if (J.t > 24) { gone2(); return true; }
      if (d > 1.9) { W(gd, q.x, q.z, sp * (d > 7 ? 1.9 : 1.2), dt, 1.3, false, q.y); return true; }
      if (J.t < J.wait) { ST(gd, dt); F(gd, q.x, q.z, 0.001, dt); return true; }        // he tells you first, and gives you the second to do it
      J.hold = true; J.t0 = J.t;
      const V = CBZ.verbs; let s = null;
      try { s = V && V.cuff ? V.cuff(gd, V.playerActor(), { far: 6, force: true, onOutcome: function (x, k) { later(k === "cuffed" ? 1.6 : 0.5, gone2); } }) : null; } catch (e) { s = null; }
      if (!s) { sfx("reload", 0.6); later(1.1, gone2); }
      return true;
    }
    if (J.kind === "handover") {                             // he has come for the block
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (J.said) { J.after = (J.after || 0) + dt; ST(gd, dt); F(gd, q.x, q.z, 0.001, dt); return J.after < 4; }
      if (d > 2.3 && J.t < 80) { W(gd, q.x, q.z, (gd.speed || 2.4) * 1.15, dt, 1.7, false, q.y); return true; }
      J.said = true; ST(gd, dt); say(gd, pick(["I got it. Go home.", "Go home. I got them.", "You're off. I have it."]), 2.6);
      S.phase = "off";
      return true;
    }
    return false;
  }

  /* "WITH ME." One of them walks with you for a while, if he thinks you are
     worth being seen with. Men do not start things in front of two uniforms. */
  function partner() { const L = CBZ.guards || []; for (let i = 0; i < L.length; i++) if (job(L[i]) === "partner" && alive(L[i])) return L[i]; return null; }
  function askAlong(gd) {
    if (!free() || S.phase !== "day" || partner() || !order(2)) return;
    me("Walk with me.", 1.4);
    const busyMan = gd._duty || gd._yardCase || gd._escort || gd.hunt > 0 || gd._job;
    later(0.9, function () {
      if (!alive(gd) || S.phase !== "day") return;
      if (busyMan) return say(gd, "I'm in the middle of something.", 2);
      if (S.rec < -2 || S.dayRec < -3) return say(gd, pick(["Ask somebody else.", "I heard about you. No."]), 2.2);
      if ((gd._psWalk || 0) > S.t) return say(gd, "I just did that.", 1.8);
      gd._psWalk = S.t + 170;
      say(gd, pick(["Sure.", "Yeah, all right.", "Lead the way."]), 1.6);
      errand(gd, "partner", { max: 80 + Math.random() * 30 });
    });
  }
  // one word at a time: a thing you said gets its answer before you say the next
  let ORDT = -9;
  function order(secs) { if (S.t < ORDT && ORDT - S.t < 5) return false; ORDT = S.t + (secs || 1.5); return true; }
  function sendBack(gd) { if (job(gd) !== "partner") return; me("I'm good. Go ahead.", 1.6); release(gd); }
  /* NO KEYS: the man at the board in control can see you standing at a door,
     and after he has looked at you for a while he opens it. */
  function boardTick() {
    if (S.has.keys || !S.ever || !CBZ.prisonDoorList) { S.buzz = 0; return; }
    const L = CBZ.prisonDoorList(), q = P().pos; let here = null;
    for (let i = 0; i < L.length && !here; i++) {
      const s = L[i]; if (!s || !s.at || /^prison-cell-/.test(String(s.id))) continue;
      let p = null; try { p = s.at(); } catch (e) {}
      if (p && Math.hypot(p.x - q.x, p.z - q.z) < 2.3 && Math.abs((p.y || 0) - (q.y || 0)) < 3) here = p;
    }
    if (!here) { S.buzz = 0; return; }
    const was = S.buzz; S.buzz += 0.5;
    if (was < 4 && S.buzz >= 4) at("switch", here.x, here.z, 0.9, 7);
  }
  function hasKeys() {
    if (!S.on || !S.has || S.has.keys || S.buzz >= 4) return true;
    const m = S.ever ? partner() : null; return !!m && dist(m, P().pos.x, P().pos.z) < 5;
  }

  /* ==========================================================
     THE END OF IT
     ========================================================== */
  function relief() {
    S.phase = "relief"; S.call = null; S.answer = null; dropToss();
    const q = P().pos, L = officers().filter(function (x) { return spare(x) && !x._duty; }).sort(function (a, b) { return dist(a, q.x, q.z) - dist(b, q.x, q.z); });
    if (L[0]) errand(L[0], "handover"); else { S.phase = "off"; radioIn("You're off. Bring my keys back."); }
    S.reliefT = S.t;
  }
  // another officer took them off him: they are back on the hook, and it was not you who got them there
  function keysFound() {
    if (!S.on || !S.stolen) return;
    const R = room(), q = P().pos; S.stolen = null;
    if (R) { R.mesh.keys.visible = true; if (S.radioGone) R.mesh.radio.visible = true; } S.radioGone = false;
    const m = officers().filter(function (x) { return x !== S.sgt; }).sort(function (a, b) { return dist(a, q.x, q.z) - dist(b, q.x, q.z); })[0];
    later(2.5, function () { if (m && dist(m, P().pos.x, P().pos.z) < 40) say(m, "Your keys are back on the hook. You're welcome.", 3); });
  }
  // you are back and there is nothing on your belt
  function noKeys() {
    const sg = S.sgt; S.returned.keys = true;
    if (S.stolen) { S.keyMan = S.stolen.n; S.hist.keysGone = true; script([[sg, "Where are my keys?", 2.4], [sg, "Every lock in the building. Tonight.", 2.8]]); bad(4, "keys"); }
    else { script([[sg, "You never left this room.", 2.6]]); bad(5, "idle"); }
  }
  function lastWord() {
    S.wordSaid = true;
    const sg = S.sgt, d = S.dayRec, L = [], E = held();
    if (S.deaf > 0) { L.push([sg, "I called you all day. You left your radio.", 2.8]); bad(2, "radio"); }
    if (S.hist.pillowNew) L.push([sg, "You counted a pillow.", 2.4], [sg, "He's in the next county by now.", 2.6]);
    else if (S.died) L.push([sg, "They mopped the yard. Think about it.", 2.8]);
    else if (S.hist.staff) L.push([sg, "Hands on an officer. I should walk you out now.", 3]);
    else if (S.hist.hands) L.push([sg, "You don't hit a man who quit. Not here.", 2.8]);
    else if (d >= 6) L.push([sg, "That's how it's done.", 2]);
    else if (d >= 2) L.push([sg, "Decent day.", 1.8]);
    else if (d <= -3) L.push([sg, "I've had men last a week. Not many.", 2.8]);
    else L.push([sg, pick(["See you at five.", "Same time tomorrow.", "Go home."]), 1.8]);
    if (S.shotT != null) L.push([sg, "You fired your weapon. I want it on paper before you leave.", 3.2]);
    if (E.length && (S.rec < 2 || S.hist.bribes || Math.random() < 0.4)) {
      L.push([sg, "Pockets. All of it.", 2.4, function () { if (held().length) S.pockets = { asked: true, t: 0 }; }]);
    }
    if (S.rec <= -7) L.push([sg, "Leave the badge too. You're done.", 3, function () { S.over = true; later(2.6, function () { finish(false, "fired"); }); }]);
    else if (S.day >= 3 && S.rec >= 22) L.push([sg, "Warden wants you in stripes.", 2.8, function () { S.stripes = true; }]);
    script(L);
  }
  function pocketsTick(dt) {
    const K = S.pockets; if (!K || !K.asked || K.over) return;
    K.t += dt;
    if (!held().length) { K.over = true; say(S.sgt, "Next time, before I ask.", 2.4); bad(1, "pockets"); return; }
    if (K.t > 16 && !K.again) { K.again = true; say(S.sgt, "In the box. Now.", 2.2); }
    if (K.t > 32) { K.over = true; dirtyEnd(); }
  }
  function dirtyEnd() { takeYou(S.sgt); }
  /* YOU ARE THE ONE IN CUFFS. One of them walks up and puts them on you, with
     his hands; another stands off your shoulder while he does it. */
  function takeYou(gd, line) {
    if (S.over || !S.on) return;
    S.over = true; S.q.length = 0; S.call = null; S.answer = null; S.fade = null;
    const q = P().pos, L = officers().filter(function (x) { return !x._yardCase && !x._escort; }).sort(function (a, b) { return dist(a, q.x, q.z) - dist(b, q.x, q.z); });
    if (!alive(gd) || gd.towerPost) gd = L[0];
    if (!gd) { later(2.5, gone2); return; }
    const two = L.filter(function (x) { return x !== gd && dist(x, q.x, q.z) < 45; })[0];
    [gd, two].forEach(function (m, i) { if (m) { errand(m, "take", { two: i === 1, wait: line ? 3.6 : 1.3 }); m._returning = false; } });
    if (line) say(gd, line, 2.2);
    later(line ? 2.3 : 0, function () { say(gd, "Turn around. Hands behind you.", 2.8); });
  }
  function gone2() { if (S.on) finish(false, "dirty"); }
  function finish(won, why) { S.over = true; stopAll(); if (won) { if (CBZ.winGame) CBZ.winGame(why); } else if (CBZ.loseGame) CBZ.loseGame(why); }

  let FADE = null;
  function fadeEl() {
    if (!FADE) { FADE = document.createElement("div"); FADE.style.cssText = "position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:60"; document.body.appendChild(FADE); }
    return FADE;
  }
  function goHome() {
    if (S.fade || S.over) return;
    if (S.pockets && S.pockets.asked && !S.pockets.over && held().length) { dirtyEnd(); return; }
    if (S.stripes) { finish(true, "stripes"); return; }
    S.fade = { t: 0, turned: false };
  }
  function fadeTick(dt) {
    const F = S.fade; if (!F) { if (FADE && FADE.style.opacity !== "0") FADE.style.opacity = "0"; return; }
    F.t += dt;
    const el = fadeEl();
    if (!F.turned) { el.style.opacity = String(Math.min(1, F.t / 1.3)); if (F.t > 1.8) { F.turned = true; F.t = 0; nextDay(); } }
    else { el.style.opacity = String(Math.max(0, 1 - (F.t - 1.4) / 1.4)); if (F.t > 2.9) { S.fade = null; el.style.opacity = "0"; } }
  }
  function nextDay() {
    const H = S.hist;
    S.yday = { rec: S.dayRec, pillow: !!H.pillowNew, lost: S.died, saved: !!H.saved, sold: !!H.sold, keys: !!H.keysGone, hands: H.hands | 0, staff: !!H.staff };
    H.pillowNew = H.saved = H.sold = H.keysGone = H.staff = false; H.hands = 0;
    const pl = P();
    pl.hp = Math.max(pl.hp || 0, 100);
    S.day++;
    begin();
  }
  /* the start of any day: the first, or tomorrow */
  function begin() {
    const R = room(), pl = P(), M = CBZ.prisonShiftMen;
    freshDay();
    if (M && M.reset) M.reset(true);
    if (CBZ.lockdown && CBZ.lockdown.end) CBZ.lockdown.end();
    (CBZ.npcs || []).forEach(function (n) { n._sleepIn = false; n._shiftGone = false; });
    // (yesterday's jobs, posts, litter and loose beds go with yesterday)
    if (CBZ.officers) CBZ.officers.reset(); if (CT()) CT().reset();
    if (CBZ.DAY_SECONDS) CBZ.DAY_SECONDS.escape = HOUR_MORNING * 24;
    CBZ.dayJump(START);
    if (R) { for (const k in R.mesh) if (R.mesh[k]) R.mesh[k].visible = true; R.dummy.hide(); R.lever(0); }
    if (CBZ.COP_SPAWN) { pl.pos.copy(CBZ.COP_SPAWN); if (CBZ.playerChar) CBZ.playerChar.group.position.copy(pl.pos); if (CBZ.bodyTeleported) CBZ.bodyTeleported(pl); }
    if (R && CBZ.cam) CBZ.cam.yaw = Math.atan2(-(R.sergeant.x - pl.pos.x), -(R.sergeant.z - pl.pos.z));
    S.on = true; S.phase = "setup"; S.setT = 0;
  }
  function stopAll() {
    const R = room();
    if (kit()) kit().clear(P());
    if (R) { R.dummy.hide(); R.lever(0); for (const k in R.mesh) if (R.mesh[k]) R.mesh[k].visible = true; }
    S.on = false; (CBZ.guards || []).forEach(release); dropToss();
    (CBZ.npcs || []).forEach(function (n) { n._sleepIn = false; n._shiftGone = false; });
    if (CBZ.prisonShiftMen && CBZ.prisonShiftMen.reset) CBZ.prisonShiftMen.reset(false);
    LATER.length = 0; S.on = false; S.phase = "off"; S.hold = false; S.racking = null; S.punching = false; S.fade = null; S.call = null; S.answer = null; S.alarm = null; S.q.length = 0;
    if (FADE) FADE.style.opacity = "0";
    if (CBZ.DAY_SECONDS) CBZ.DAY_SECONDS.escape = DAY_WAS;
  }

  const LATER = [];
  function later(t, fn) { LATER.push({ t: t, fn: fn }); }

  /* ==========================================================
     THE FRAME
     ========================================================== */
  const newRun = CBZ.jailBoost && CBZ.jailBoost.newRunWatcher ? CBZ.jailBoost.newRunWatcher(0.5) : null;
  let started = false, slow = 0;
  function newJob() {
    stopAll();
    S.day = 1; S.rec = 0; S.evid.length = 0; S.yday = null; S.sgt = null; S.lastDummy = -5; S.writes = 0; S.searches = 0; S.respect = 0; S.keyMan = null;
    S.hist = hist0();
    begin();
  }
  CBZ.onAlways(39.9, function () {
    const g = G(), st = g.state;
    if (g.mode === "escape" && g.role === "cop" && st !== "title" && st !== "lost" && st !== "won") return;
    if (S.on) stopAll();
    started = false; S.over = false;
  });
  CBZ.onUpdate(39.95, function (dt) {
    if (!on()) return;
    const fresh = newRun ? newRun() : false;
    if ((!started || fresh) && room()) { started = true; newJob(); }
    if (!S.on) return;
    S.t += dt;
    for (let i = LATER.length - 1; i >= 0; i--) { const L = LATER[i]; if (L && (L.t -= dt) <= 0) { LATER.splice(i, 1); try { L.fn(); } catch (e) { console.error("[shift]", e); } } }
    if (!S.on) return;                                     // one of those was the end of the job
    fadeTick(dt); talk(dt); rackTick(dt);
    if (S.over) return;
    if (S.phase === "setup") {
      S.setT += dt;
      if (S.setT > 0.7 && !S.tucked) { S.tucked = tuckIn(); if (S.tucked) { muster(); S.tuckT = S.setT; } }
      if (S.tucked && S.setT > S.tuckT + 1.4) { S.tucked = false; S.book = bodies(); plan(); S.phase = "in"; }
      return;
    }
    const q = P().pos, R = room(), h = hour(); if (!R) return;
    if (S.phase === "in" && !S.roll && (S.has.keys || near(R.you, 1.6) || S.t > 26)) rollCall();
    if ((S.phase === "in") && sched() && sched().id() === "wake") startCount();
    if (S.count && !S.count.held && !S.alarm) countTick(dt);
    if (S.alarm) alarmTick(dt);
    if (S.phase === "rack" && !S.racking) {
      S.panelT += dt;
      if (S.panelT > 40 && !S.nagD) { S.nagD = true; radioIn("Doors, please."); }
      if (S.panelT > 75) { bad(1, "doors"); rack(); }
    }
    if (S.phase === "day") {
      for (let i = 0; i < S.events.length; i++) if (h >= S.events[i].h && h < S.events[i].h + 3) { if (S.call || S.tossed || S.walk) break; const e = S.events.splice(i, 1)[0]; if (e.fn) e.fn(); break; }
      if (S.dummy && S.dummy.passed && !S.dummy.done && h > 6.6) gone();
      if (S.dummy && S.dummy.left && !S.dummy.told && h > 11.6) toldShort();
      tossTick(dt);
      if (h > RELIEF && h < 22) relief();
    }
    if (S.phase === "relief" && S.t - S.reliefT > 95) S.phase = "off";
    callTick(dt); answerTick(dt); pocketsTick(dt);
    if ((slow -= dt) <= 0) { slow = 0.5; fightWatch(); boardTick(); earlyCatch(); deskTick(); }
    if (S.phase === "off" && !S.wordSaid && near(R.sergeant, 9)) {
      if (!S.has.keys && !S.returned.keys) noKeys();
      if (S.returned.keys) lastWord();
    }
    prompts();
  });
  function countTick(dt) {
    const C = S.count; C.t += dt;
    if (P().pos.z < -46) away();                           // (off the tier: it goes back in the pocket)
    if (C.wait) return;
    const t = C.t;
    if (t > 95 && C.said < 1) { C.said = 1; radioIn("Ground tier, where's my count?"); }
    else if (t > 145 && C.said < 2) { C.said = 2; radioIn("I need a number.", 2); }
    else if (t > 185) { bad(2, "count", "Never mind. We did it for you."); if (S.dummy && !S.dummy.found) S.dummy.passed = true; cleared(); S.panelT = 60; }
  }
  // he is over the wire before the yard opens; nobody knows it till chow
  function gone() {
    const D = S.dummy, n = D.n; D.done = true; D.left = true;
    n._sm = null; n._shiftGone = false; n.escaped = true; if (n.group) n.group.visible = false;
  }
  function toldShort() {
    const D = S.dummy; D.told = true;
    S.hist.pillowNew = true; S.hist.lost++;
    bad(5, "pillow", tagOf(D.cell) + " is a pillow. Who counted it?");
    if (CBZ.lockdown) CBZ.lockdown.begin("count", { hunt: false, max: 35 });
  }

  /* ---- what is under your hand right now ---- */
  function prompts() {
    const R = room(), A = R.at, M = CBZ.prisonShiftMen, D = S.dummy, C = S.count;
    HERE = null;
    if (!P() || P().dead || S.fade) return;
    // the radio comes first: it is on your shoulder wherever you are
    if (S.has.radio) {
      const inTrouble = S.t > S.helpT && trouble();
      if (S.call) radioPill("psCopy", "Copy");
      else if (inTrouble) radioPill("psHelp", "Call for help");
      else if (D && D.found && !D.called) radioPill("psCallIt", "Call it in");
      else if (C && C.tally > 0 && !C.wait && !C.held) radioPill("psCallIt", "Call it in", String(C.tally));
      else if (S.tossed && S.tossed.j && !S.tossed.j.ph && (S.tossed.j.found.length || S.tossed.j.got || CT().gone(S.tossed.j))) radioPill("psTossDone", "Call it in");
    }
    if (P().pos.z < -48) {
      const inn = S.phase === "in" || S.phase === "count" || S.phase === "rack" || S.phase === "day", out = S.phase === "off";
      const reach = 1.45;
      if (!S.clocked && !out) { if (near(A.card, reach)) pill("card", "psClockIn", "Clock in", A.card); }
      else if (out && S.wordSaid && !S.q.length) { if (near(A.card, reach)) pill("card", "psClockOut", "Clock out", A.card); }
      if (near(A.keys, reach)) { if (R.mesh.keys.visible && inn) pill("keys", "psTakeKeys", "Take keys", A.keys); else if (S.has.keys && out) pill("keys", "psHangKeys", "Hang up keys", A.keys); }
      if (near(A.radio, reach)) { if (R.mesh.radio.visible && inn) pill("set", "psTakeRadio", "Take radio", A.radio); else if (S.has.radio && out) pill("set", "psHangRadio", "Rack radio", A.radio); }
      if (near(A.spray, reach)) { if (R.mesh.spray.visible && inn) pill("can", "psTakeSpray", "Take spray", A.spray); else if (!R.mesh.spray.visible && out) pill("can", "psHangSpray", "Rack spray", A.spray); }
      const L = near(A.drop, reach + 0.2) ? held() : null;
      if (L && L.length) pill("drop", "psDrop", "Drop it in", A.drop, { sub: L[0].item });
      return;
    }
    if (S.phase === "rack" && !S.racking && S.has.keys && near(A.panel, 1.7)) { pill("rack", "psRack", "Rack the doors", A.panel); return; }
    if (D && D.cell && !D.found && !D.left) { const p = R.dummy.at(), q = P().pos; if (p && !D.cell.locked && Math.hypot(p.x - q.x, p.z - q.z) < 1.5) { pill("pull", "psPull", "Pull the blanket", p, { d2: 0.0003 }); return; } }
    const J = S.tossed && S.tossed.j, a = J ? CT().ask(J) : null;
    if (a) { pill("spot", "psToss", a.label, { x: a.x, y: a.y, z: a.z }, { sub: a.sub || undefined, d2: 0.0004 }); return; }
    // at a cell front on the count
    if (C && S.has.keys && !C.wait) {
      const c = HERE = cellHere();
      if (c) {
        if (!C.held && !drawn()) sheet();
        const p = { x: c.doorX + c.dx * 0.1, y: (c.fy || 0) + 1.42, z: c.doorZ + c.dz * 0.1 }, o = { group: "ps-cell", d2: 0.0002, side: true };
        const n = C.n.get(c) || 0; let r = 0;
        const row = function (id, fn, label, key, sub) { pill(id, fn, label, p, Object.assign({}, o, { key: key, row: r++, sub: sub || undefined })); };
        pill("cn", "prisonNoop", tagOf(c), p, Object.assign({}, o, { row: r++, label: true, quote: true, bind: false }));
        if (!C.held) row("c1", "psCount", "Count one", "E", n ? String(n) : "");
        if (S.rapped && S.rapped.c === c && c.locked) row("c3", "psOpen", "Open", "L");
        row("c2", "psRap", "Rap the bars", "J");
        if (n && !C.held) row("c4", "psUncount", "Take one off", "K");
      }
    }
  }

  CBZ.prisonShift = {
    state: S, on: function () { return on() && S.on; },
    hasKeys: hasKeys, hunting: function () { return !!(S.on && S.alarm); }, order: order, partner: partner, askAlong: askAlong, sendBack: sendBack,
    takesCount: takesCount, holdDoors: holdDoors, tossing: tossing, keysFound: keysFound, errand: errand, job: job, release: release,
    permits: function (c) { return !!(S.on && c && (S.open === c || (S.dummy && S.dummy.found && S.dummy.cell === c) || S.racking || (S.phase === "day" && c._keyed))); },
    good: good, bad: bad, later: later, say: say, me: me, radioIn: radioIn, radioOut: radioOut, ring: ring, script: script,
    takeYou: takeYou, seize: seize, carried: carried, short: short, name: nameOf, zone: zone, officers: officers, free: free, trouble: trouble, held: held, hides: hides,
    // for a check: everything off the wall, or a named hour of the day
    draw: function () { if (!S.has) return false; S.has.keys = S.has.radio = S.ever = true; S.has.spray = 5; const R = room(); if (R) ["keys", "radio", "spray"].forEach(function (k) { R.mesh[k].visible = false; }); return true; },
    audit: function () {
      return { on: S.on, day: S.day, phase: S.phase, hour: +hour().toFixed(2), rec: S.rec, dayRec: S.dayRec, respect: S.respect, book: S.book, tally: S.count ? S.count.tally : null, bodies: S.on ? bodies() : 0,
        has: S.has, dummy: S.dummy ? { cell: tagOf(S.dummy.cell), found: S.dummy.found, passed: S.dummy.passed, sm: S.dummy.n._sm && S.dummy.n._sm.k } : null, call: S.call ? S.call.line : null, tossed: S.tossed ? tagOf(S.tossed.cell) : null,
        evid: S.evid.map(function (e) { return e.item; }), hold: S.hold, alarm: !!S.alarm, sgt: S.sgt ? last(S.sgt) : null, events: S.events.length, best: S.best, worst: S.worst };
    },
  };
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { stopAll(); started = false; HIDES = null; S.sgt = null; S.men = []; });
})();
