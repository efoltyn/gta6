/* ============================================================
   city/president_signing.js — YOUR NAME UNDER IT. (the President game)

   THE PEN. "Sign" stamped a page. Now the pen comes to the line and your name
   goes on it as the nib does, stroke by stroke, with the line under it; your
   hand is on the pen. "Veto" is the other thing on a president's desk: the
   stamp, brought down on the page.

   THE CAMERAS. When a law comes up from Congress the Staff Secretary asks
   whether you want it seen. Then the two who carried it through both houses
   stand at the ends of your desk, the photographers in front of it, and they
   all wait for you to open the folder. Sign, and there is a noise like rain
   and somebody wants the pen. Veto it with them standing there and see their
   faces. Do neither and after a while they have somewhere to be. The papers
   print whichever it was.

   PUBLIC  CBZ.presSign = { pen(f, page) -> seconds, stamp(f, page) -> seconds,
     wants(f), laid(f), due() -> f, offer(A, f) (inside a scene), on(), state(), _begin(f), _stop() }
   LOAD: after city/president_westwing.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, CC = CBZ && CBZ.presCast;
  if (!CC || CBZ.presSign) return;
  const PG = CBZ.presGame, PO = function () { return CBZ.presidentOffice || null; }, WW = function () { return CBZ.presWing || null; }, P = function () { return CBZ.player; };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, me = function () { const S = PG.state(); return S ? S.c[PG.me()] : null; };
  const rnd = Math.random, LIGHT = !!CBZ.touchMode, smooth = function (k) { k = k < 0 ? 0 : k > 1 ? 1 : k; return k * k * (3 - 2 * k); };
  // you, as a body the hands can be asked of
  const mine = function () { const c = CBZ.playerChar; return c && c.group ? { pos: P().pos, char: c, group: c.group } : null; };

  // ================================================================= THE PEN
  const UP = new THREE.Vector3(0, 1, 0);
  let H = null;                                        // the hand at work: { f, K, m, t, T, ... }
  function axes(K) { const o = K.world(0, 0, 0), x = K.world(512, 0, 0), z = K.world(0, 683, 0); if (!o || !x || !z) return null; return { x: x.sub(o).normalize(), z: z.sub(o).normalize() }; }
  function end(h) { if (H !== h) return; H = null; CC.free(h.m); if (h.R) h.R.t = Math.max(h.R.t, h.R.into + h.R.hold); h.K.done(); }
  const LEAD = 0.42, GAP = 0.13, LIFT = 0.40;
  function pen(f, K) {
    if (H) end(H); const A = axes(K); if (!A) return 0;
    const dir = new THREE.Vector3().addScaledVector(A.x, 0.36).addScaledVector(UP, 0.80).addScaledVector(A.z, 0.48).normalize(), S = K.strokes.map(function (k) { let l = 0; const L = [0]; for (let i = 1; i < k.p.length; i++) { l += Math.hypot(k.p[i][0] - k.p[i - 1][0], k.p[i][1] - k.p[i - 1][1]); L.push(l); } return { w: k.w, p: k.p, L: L, len: l }; });
    // the name takes its time, the line under it does not
    let t = LEAD; for (const s of S) { s.t0 = t; s.d = s === S[0] ? 1.15 : 0.30; t += s.d + GAP; s.i = 1; }
    const m = CC.put("pen", K.world(S[0].p[0][0], S[0].p[0][1], 0.05), 0), h = H = { kind: "pen", f: f, K: K, A: A, m: m, dir: dir, S: S, t: 0, T: t - GAP + LIFT, tip: new THREE.Vector3(), n: new THREE.Vector3().copy(A.x).multiplyScalar(0.72).addScaledVector(UP, 0.62).addScaledVector(A.z, 0.10).normalize(), fdir: dir.clone().negate(), sc: K.cv.getContext("2d") };
    m.quaternion.setFromUnitVectors(UP, dir); tipAt(h); seatPen(h); const b = mine();
    if (b) h.R = CC.touch(b, { arm: "r", into: LEAD * 0.9, hold: h.T - LEAD * 0.9 - 0.05, out: 0.45, grip: "card", n: h.n, f: h.fdir, at: function (out) { out.copy(h.tip).addScaledVector(h.dir, 0.034); } });
    return h.T;
  }
  function seatPen(h) { h.m.position.copy(h.tip).addScaledVector(h.dir, 0.076); }
  // where the nib is at h.t, and the ink it has left since
  function tipAt(h) {
    const S = h.S, K = h.K, t = h.t; let q = null, up = 0;
    for (let k = 0; k < S.length; k++) {
      const s = S[k]; if (t < s.t0) { const a = k ? S[k - 1].p[S[k - 1].p.length - 1] : [s.p[0][0] + 60, s.p[0][1] + 70], w = k ? (t - (s.t0 - GAP)) / GAP : t / LEAD, e = smooth(w), b = s.p[0]; q = [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e]; up = k ? Math.sin(Math.max(0, Math.min(1, w)) * Math.PI) * 0.010 : (1 - e) * 0.055; break; }
      const u = Math.min(1, (t - s.t0) / s.d), want = s.len * (k ? smooth(u) : u - Math.sin(u * 12.566) * 0.022), c = h.sc; let i = s.i;
      if (i < s.p.length) { c.save(); c.strokeStyle = K.color; c.lineCap = "round"; c.lineJoin = "round"; c.lineWidth = s.w; c.beginPath(); c.moveTo(s.p[i - 1][0], s.p[i - 1][1]); const from = i; while (i < s.p.length && s.L[i] <= want + 0.01) { c.lineTo(s.p[i][0], s.p[i][1]); i++; } if (i > from) { c.stroke(); K.wet(); } c.restore(); if (s.i === 1 && i > 1) CC.sfx("paper", h.tip, 0.22); s.i = i; }
      if (u < 1) { const j = Math.min(s.p.length - 1, i), a = s.p[j - 1], b = s.p[j], g = Math.max(0, Math.min(1, (want - s.L[j - 1]) / Math.max(0.01, s.L[j] - s.L[j - 1]))); q = [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g]; up = 0; break; }
    }
    if (!q) { const s = S[S.length - 1], b = s.p[s.p.length - 1], e = smooth((t - s.t0 - s.d) / LIFT); q = [b[0] + 50 * e, b[1] + 50 * e]; up = 0.06 * e; }
    const w = K.world(q[0], q[1], up); if (w) h.tip.copy(w);
  }

  // ---- the stamp: up, a look at it, down hard, and off
  function stamp(f, K) {
    if (H) end(H); const A = axes(K), at = K.world(K.stamp[0], K.stamp[1], 0.0005); if (!A || !at) return 0; const from = at.clone().addScaledVector(A.x, 0.17).addScaledVector(A.z, 0.20).addScaledVector(UP, 0.05), m = CC.put("stamp", from, 0), h = H = { kind: "stamp", f: f, K: K, m: m, at: at, from: from, t: 0, T: 1.25, tip: from.clone(), hit: false, yaw: Math.atan2(A.z.x, A.z.z) + 0.18, A: A }, b = mine();
    m.rotation.y = h.yaw; if (b) h.R = CC.touch(b, { arm: "r", into: 0.30, hold: 0.70, out: 0.42, grip: "cupover", n: { x: 0, y: 1, z: 0 }, f: { x: -A.z.x, y: -0.25, z: -A.z.z }, at: function (out) { out.copy(h.m.position); out.y += 0.088; } }); return h.T;
  }
  function stampAt(h) {
    const t = h.t, m = h.m; if (t < 0.30) { m.position.copy(h.from); return; }
    if (t < 0.58) { const e = smooth((t - 0.30) / 0.28); m.position.lerpVectors(h.from, h.at, e); m.position.y += Math.sin(e * Math.PI * 0.5) * 0.13; return; }
    if (t < 0.68) { const e = (t - 0.58) / 0.10; m.position.copy(h.at); m.position.y += 0.13 * (1 - e * e); return; }
    if (!h.hit) { h.hit = true; CC.sfx("thud", h.at, 0.5); h.K.done(); }
    const e = smooth((t - 0.80) / 0.40); m.position.lerpVectors(h.at, h.from, e); m.position.y += Math.sin(e * Math.PI) * 0.05;
  }
  // before the hand is put on it (president_body.js, 91.35)
  CBZ.onUpdate(91.34, function (dt) {
    const h = H; if (!h) return; h.t += Math.min(dt || 0, 0.1); if (h.kind === "pen") { tipAt(h); seatPen(h); } else stampAt(h);
    if (h.t >= h.T || !h.K.reading()) { if (h.kind === "stamp" && h.hit) h.K.done = function () {}; if (h.kind === "pen") h.sc = null; end(h); }
  });

  // ============================================================= THE CAMERAS
  const MEM = { last: -1e9, seen: {} };
  let C = null;                                        // the signing that is on
  const lawOf = function (f) { return f && f.m && f.m.memo ? String(f.m.memo.subject || "the bill") : "the bill"; };
  function wants(f) { const t = CBZ.now || 0, h = hour(); return !!(f && f.m && f.m.topic === "bill" && f.state === "closed" && !C && !MEM.seen[f.m.id] && t - MEM.last > 420000 && h > 8.4 && h < 20 && CC.here() && !CC.busy() && !CC.taken()); }
  // laws on the desk he has not been asked about yet; due(): one that could be asked about now
  let LAID = [];
  function laid(f) { if (f && f.m && f.m.topic === "bill" && !MEM.seen[f.m.id] && LAID.indexOf(f) < 0) LAID.push(f); }
  function due() { if (!LAID.length) return null; LAID = LAID.filter(function (f) { return f.state === "closed" && !MEM.seen[f.m.id]; }); return LAID.find(wants) || null; }
  // the Staff Secretary is at your desk with it
  function* offer(A, f) {
    MEM.seen[f.m.id] = 1; CC.turn(A, P().pos); const r = yield* CC.askS(A.name, "That one is the " + lawOf(f) + ", sir. The people who wrote it are in the hall. So are the photographers.", [{ id: "in", dir: "left", label: "Let them in" }, { id: "no", dir: "right", label: "No pictures" }], A.p, CC.here, 40);
    if (r === "in" && f.state === "closed") { CC.say(A, "I'll bring them in, sir."); begin(f); yield 1.4; } else if (r === "no") { CC.say(A, "Very good, sir."); yield 1; }
  }
  function begin(f) { if (C || !WW() || !WW().rooms() || !CC.quiet()) return false; MEM.last = CBZ.now || 0; C = { f: f, law: lawOf(f), st: "in", men: [], lens: [], flash: 0 }; C.task = CC.run(scene, { name: "signing", keep: function () { return CC.quiet(); }, off: over }); return true; }
  const spot = function (L, face) { for (const q of L) { const a = WW().onDesk(q[0], 0, q[1]), y = WW().rooms().y; if (a && PO().standableAt(a.x, a.z, y, 0.3) && !C.lens.concat(C.men).some(function (A) { return A.spot && CC.hyp(A.spot, a) < 0.8; })) return { x: a.x, y: y, z: a.z, face: face || 0 }; } return null; };
  function* scene() {
    const c = C, R = WW().rooms(), desk = WW().onDesk(0, 0, 0), look = function (q) { return Math.atan2(desk.x - q.x, desk.z - q.z); }, key = c.f.m.id + ":" + (PG.key || "");
    for (let i = 0; i < (LIGHT ? 1 : 2); i++) { const A = CC.hire({ key: "lens:" + i + ":" + (PG.key || ""), title: "Photographer", job: "photographer", archetype: "worker", wealth: 0.35 }); A.spot = spot(i ? [[0.95, -2.05], [1.35, -1.75], [0.5, -2.4]] : [[-0.80, -2.05], [-1.3, -1.8], [-0.4, -2.4]]); if (A.spot) { A.spot.face = look(A.spot); c.lens.push(A); } }
    for (let i = 0; i < (LIGHT ? 1 : 2); i++) { const A = CC.hire({ key: "law:" + i + ":" + key, title: i ? "Representative" : "Senator", job: "politician", archetype: "professional", wealth: 0.85 }); A.spot = spot(i ? [[-1.52, 0.42], [-1.58, 0.12], [-1.50, -0.35]] : [[1.52, 0.36], [1.58, 0.08], [1.50, -0.35]]); if (A.spot) { A.spot.face = look(A.spot); c.men.push(A); } }
    const all = c.men.concat(c.lens), S1 = c.men[0]; if (!S1) return; all.forEach(function (A, i) { walkIn(A, i, c); });
    const down = function (L) { return L.filter(function (A) { return A.in && CC.fit(A); }).length; }; yield [function () { return down(c.men) >= c.men.length && down(c.lens) >= Math.min(1, c.lens.length); }, 55]; if (!CC.fit(S1)) return; c.st = "wait";
    const f = c.f, d = votes(f); CC.say(S1, "Mr. President."); yield 1.5; if (CC.fit(S1)) CC.say(S1, d >= 60 ? CC.vary("law1", ["It went through with votes to spare, sir.", "Even the other side stood up for it."]) : d > 0 && d < 52 ? "It passed by a hair. I counted them twice." : CC.vary("law2", ["Eleven months to get that on your desk, sir.", "My father tried to pass this one. Twice."])); yield 2.4;
    // they wait. so do the cameras
    let t = 0, nag = 9; while (t < 130 && (f.state === "closed" || f.state === "open")) {
      yield 0.25; t += 0.25; if (!CC.here()) { if ((c.gone = (c.gone || 0) + 0.25) > 9) break; } else c.gone = 0; if (f.state === "open") { c.st = "read"; continue; } c.st = "wait";
      if ((nag -= 0.25) <= 0 && !CC.busy()) { nag = 13 + rnd() * 8; const L = c.lens.filter(CC.fit); if (t < 34 && L.length) CC.say(L[Math.floor(rnd() * L.length)], CC.vary("lens", ["Over here, sir!", "This way, Mr. President.", "Look up, sir!", "One more, sir."])); else if (CC.fit(S1)) CC.say(S1, t < 70 ? "Whenever you're ready, sir." : CC.vary("late2", ["It won't sign itself, sir.", "I have a train at four, sir."])); }
    }
    if (f.state === "signed") yield* signed(c, S1); else if (f.state === "returned") yield* vetoed(c, S1); else { c.st = "none"; if (CC.fit(S1)) { CC.turn(S1, P().pos); CC.say(S1, CC.here() ? "Another day, then. Mr. President." : "We'll leave it with @his people."); yield 2.2; } }
  }
  // sir, how many voted for it: read off the page's own first line
  function votes(f) { const m = /(\d+) to (\d+)/.exec(((f.m.memo || {}).body || [])[0] || ""); return m ? +m[1] : 0; }
  function walkIn(A, i, c) {
    const R = WW().rooms(); CC.run(function* () {
      yield i * 0.9; let n = 0; const O2 = R.door.out2; while (!CC.come(A, [{ x: O2.x + (i % 2) * 0.8, y: R.y, z: O2.z + 0.7 * (i >> 1) }, { x: R.outer.x, y: R.y, z: R.outer.z + i * 0.7 - 1 }, { x: R.lobby.x, y: R.lobby.y, z: R.lobby.z + i * 0.7 - 1 }, R.out].filter(Boolean)) && n++ < 40) yield 0.7; if (!CC.live(A)) return;
      const lens = c.lens.indexOf(A) >= 0; if (lens) CC.carry(A.p, "camera"); if (yield* CC.walkS(A, A.spot)) { A.in = true; if (!lens) { CC.pulse(A, "presLapels", 0.9); } } else A.in = CC.live(A);
      while (lens && C === c && CC.fit(A)) {
        CC.turn(A, P().pos); const hot = c.flash > 0 || c.st === "read"; if (c.st === "in" || (!hot && rnd() < 0.45)) { CC.carry(A.p, "camera"); yield 1.0 + rnd() * 1.8; continue; }
        CC.carry(A.p, "cameraUp"); yield hot ? 0.25 : 0.9; const k = c.flash > 0 ? 7 : 1 + Math.floor(rnd() * 2); for (let j = 0; j < k && CC.live(A); j++) { CC.sfx("click", A.p.pos, 0.4); yield 0.11 + rnd() * 0.09; } if (c.flash > 0) c.flash--; yield 0.3 + rnd() * (hot ? 0.5 : 1.8);
      }
    }, { name: "signing in", keep: function () { return C === c; } });
  }
  const other = function (c, A) { return c.men.find(function (B) { return B !== A && CC.fit(B); }) || null; };
  function* signed(c, S1) {
    c.st = "signed"; c.flash = 4; yield [function () { return !c.f.ink; }, 4]; for (const A of c.men) if (CC.fit(A)) { CC.pose(A, "presClap"); smile(A); } yield 2.6; for (const A of c.men) if (CC.fit(A)) CC.pose(A, null);
    yield [function () { return !CC.busy(); }, 8]; if (!CC.fit(S1) || !CC.here()) return;
    // he wants the pen, and comes round for it
    const p = P().pos, R = WW().rooms(), k = around(p, 0.92, R.y); if (k) yield* CC.walkS(S1, k); if (!CC.fit(S1)) return; CC.turn(S1, p); yield 0.4;
    const r = yield* CC.askS(S1.name, "Could I keep the pen, sir?", [{ id: "give", dir: "left", label: "Give it" }, { id: "keep", dir: "right", label: "It's my pen" }], S1.p, function () { return CC.here() && CC.fit(S1); }, 30); if (!CC.fit(S1)) return;
    if (r === "give" && CC.near(S1.p.pos, 1.7)) { let ok = 0; handPen(S1, function () { ok = 1; }); yield [function () { return ok; }, 4]; if (!CC.fit(S1)) return; CC.pulse(S1, "presLapels", 0.7); CC.say(S1, CC.vary("pen", ["That goes on my wall, sir.", "My mother will want this in her window."])); yield 2; S1.given = true; } else if (r === "keep") { CC.say(S1, "Of course, sir."); yield 1.4; }
    if (CC.near(S1.p.pos, 1.7)) { let ok = 0; CC.shake(S1.p, P(), { end: function () { ok = 1; } }); c.flash = 2; yield [function () { return ok; }, 4]; } if (CC.fit(S1)) CC.say(S1, "Thank you, Mr. President."); yield 1.4;
  }
  function around(p, r, y) { const O = PO(); let best = null, bd = 9; for (let i = 0; i < 16; i++) { const a = i * 0.3927, q = { x: p.x + Math.cos(a) * r, y: y, z: p.z + Math.sin(a) * r }; if (!O.standableAt(q.x, q.z, y, 0.24)) continue; const d = C && C.men[0] && C.men[0].p ? CC.hyp(q, C.men[0].p.pos) : 0; if (d < bd) { bd = d; best = q; } } return best; }
  // from your fingers to his: the pen is held by both a moment
  function handPen(A, done) {
    const b = mine(), p = P().pos, q = A.p.pos, dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1, F = { x: dx / l, y: 0.05, z: dz / l }, G = { x: -F.x, y: 0.05, z: -F.z }, mid = { x: p.x + dx * 0.5, y: (p.y || 0) + (P()._propSeat ? 0.92 : 1.12), z: p.z + dz * 0.5 }, m = CC.put("pen", mid, 0); m.quaternion.setFromUnitVectors(UP, new THREE.Vector3(-F.z, 0.25, F.x).normalize());
    const mv = new THREE.Vector3(mid.x, mid.y, mid.z), st = new THREE.Vector3(p.x + F.x * 0.24, mid.y - 0.10, p.z + F.z * 0.24), fin = new THREE.Vector3(q.x - F.x * 0.16, (q.y || 0) + 1.28, q.z - F.z * 0.16);
    if (b) CC.touch(b, { arm: "r", into: 0.55, hold: 0.45, out: 0.5, grip: "card", n: { x: -F.z, y: 0.5, z: F.x }, f: F, at: function (out, R) { out.lerpVectors(st, mv, Math.min(1, R.t / 0.55)); if (!R.hit) m.position.copy(out); } });
    CC.touch(A.p, { arm: "r", into: 0.80, hold: 0.55, out: 0.45, grip: "card", n: { x: -G.z, y: 0.5, z: G.x }, f: G, at: function (out, R) { const u = Math.max(0, R.t - R.into - 0.12) / 0.43; out.lerpVectors(mv, fin, smooth(u)); if (R.hit && u > 0) m.position.copy(out); }, end: function () { CC.free(m); done(); } });
  }
  function* vetoed(c, S1) {
    c.st = "vetoed"; c.flash = 5; const B = other(c, S1), d = votes(c.f); yield 1.3; if (!CC.fit(S1)) return; for (const A of c.men) if (CC.fit(A)) { grim(A); CC.turn(A, P().pos); }
    CC.say(S1, S1.name.length % 2 ? "You let me walk in here for that?" : "In front of the cameras. That's how you do it."); yield 2.6; if (B) { CC.pose(B, "foldarms"); CC.say(B, d >= 66 ? "We have the votes to do it without you, sir." : "People will remember who stood where today, sir."); yield 2.6; if (CC.fit(B)) CC.pose(B, null); } c.flash = 3; yield 0.5;
  }
  const smile = function (A) { try { if (CBZ.faceMood) CBZ.faceMood(A.p.char, "smile", 1, 6000); } catch (e) {} }, grim = function (A) { try { if (CBZ.faceMood) CBZ.faceMood(A.p.char, "angry", 1, 7000); } catch (e) {} };
  // they go; what the papers have is what the room saw
  function over(why) {
    const c = C; if (!c) return; C = null; let i = 0; const vet = c.st === "vetoed";
    for (const A of c.men.concat(c.lens)) { if (!CC.live(A)) continue; const X = A; if (why) X.pace = 2.7; else if (vet) X.pace = 1.9; CC.run(function* () { yield (i++) * 0.7; if (CC.live(X)) { if (CC.holding(X.p)) CC.carry(X.p, "camera"); CC.go(X, "signing"); } }, { name: "signing out" }); }
    if (c.st !== "signed" && !vet) return; const T = String((me() || {}).capital || "Washington").toUpperCase(); if (PG.news) PG.news(c.st === "signed" ? "President signs the " + c.law + " with the cameras in the room" : "President vetoes the " + c.law + " with its authors standing there", { cat: T });
    // the ones with the cameras like being let in; the ones who write remember it either way
    const L = CBZ.presPresser && CBZ.presPresser.MEM.corps; if (L) for (const A of L) A.like = Math.max(0, Math.min(1, A.like + (vet ? 0.02 : 0.05))); const W = WW().staff().comms; if (W) W.faith = Math.max(0, Math.min(1, W.faith + (vet ? -0.04 : 0.05)));
  }

  CBZ.presSign = { pen: pen, stamp: stamp, wants: wants, laid: laid, due: due, offer: offer, on: function () { return !!C; }, state: function () { return C ? { st: C.st, law: C.law, men: C.men.map(function (A) { return [A.name, A.st, !!A.in]; }), lens: C.lens.map(function (A) { return [A.st, CC.holding(A.p)]; }) } : null; }, _begin: begin, _stop: function () { if (C) C.task.stop("stopped"); }, _hand: function () { return H; } };
})();
