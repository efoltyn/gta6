/* ============================================================
   systems/officers.js — THE STAFF AS PEOPLE WITH A SHIFT TO GET THROUGH.

   entities/guards.js walks an officer's round and runs his eyes; this is
   what he does with the rest of his day, and who he is while he does it.

     TEMPER    every officer is one of four men, by his number, for good:
               strict (tries the doors, writes it down, looks twice), easy
               (finds a wall to lean on and somebody to talk to), old hand
               (thumbs in his belt, in no hurry, hands before tools), jumpy
               (looks behind him, reaches for the spray first). The count,
               the force he picks and how long he stands about all read it.
     THE RADIO a call is a man with his chin on his mic. While detection.js's
               call runs down his hand is up there, and it is the same call:
               put him down before it ends and nobody hears it. Whoever is
               sent answers on his own mic and comes.
     THE ROUND at the end of a leg he does something: stands and watches,
               leans, talks to the man whose round crosses his, tries a lock,
               has a coffee or writes the log at the duty desk.
     RELIEF    three times a day men on like posts change places: they meet,
               the ring of keys goes from one hand to the other, the new man
               calls it in, and each walks the other's round.
     KEYS      a locked door is a lock: he stops at it, gets the ring off his
               belt and turns the key (systems/bodydoors.js asks). Card doors
               take a card. A man running, or with a prisoner in his hands,
               is let through by whoever watches the board.

   guards.js: postStep(g, dt) before he walks on; jobStep(g, dt) for a job
   another file gives him ({kind, step(g, dt) -> bool, end(g)} on g._job).
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g0 = CBZ.game;
  const OB = () => CBZ.officerBody;
  const inPrison = () => !!(g0 && g0.mode === "escape" && CBZ.guards);
  const clock = () => (g0 && g0.elapsed) || 0;
  const pick = (a) => a[(Math.random() * a.length) | 0];
  const V3 = THREE.Vector3;

  // ---- who he is --------------------------------------------------------------
  /* look: seconds at a cell front; twice: he checks an empty one again;
     linger: how long he stands about; first: what he reaches for */
  const MEN = {
    strict: { name: "strict", look: 0.75, twice: true, linger: 0.8, first: "oc", stand: "back", w: { stand: 2, log: 3, door: 4, talk: 0.5, lean: 0, coffee: 0.3 } },
    easy: { name: "easy", look: 0.30, twice: false, linger: 1.7, first: "hands", stand: "pockets", w: { stand: 1, log: 0.3, door: 0, talk: 3, lean: 4, coffee: 3 } },
    old: { name: "old", look: 0.55, twice: true, linger: 1.2, first: "hands", stand: "belt", w: { stand: 3, log: 2, door: 1, talk: 1.5, lean: 1, coffee: 2 } },
    jumpy: { name: "jumpy", look: 0.50, twice: true, linger: 0.6, first: "oc", stand: "folded", w: { stand: 2.5, log: 1, door: 2, talk: 0.7, lean: 0, coffee: 0.7 } },
  };
  const ORDER = ["strict", "old", "easy", "jumpy", "old", "strict", "easy", "strict", "old", "easy"];
  function temper(g) {
    if (!g) return MEN.old;
    if (!g._temper) {
      g._temper = g.corrupt ? MEN.easy : g.kind === "warden" ? MEN.strict : MEN[ORDER[((g.id | 0) * 7 + 3) % ORDER.length]];
      if (g.char && g.kind !== "warden") g.char.standWay = g._temper.stand;
    }
    return g._temper;
  }
  function able(g) {
    return !!(g && g.group && !g.dead && !(g.ko > 0) && !g.asleep && !g.tied && g.intimidMode !== "scared" && !(g.bribed > 0));
  }
  // nothing on but his round
  function free(g) {
    return able(g) && g.kind !== "warden" && !g.towerPost && !g._duty && !g._job && !g._escort && !g._yardCase && !g._doorCase && !g._wardenEscort &&
      !g._wardenCall && !g._wardenDetail && !g._shakedown && !g._snitchTask && !g._pcEscort && !g._dayRoute && !(g.hunt > 0) && !(g.pause > 0) &&
      !(g.investigate && g.investigate.t > 0) && !(CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(g));
  }
  function nearest(x, z, r, test) {
    let b = null, bd = r * r; const L = CBZ.guards || [];
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (!o || !o.group) continue; const p = o.group.position, d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < bd && test(o)) { bd = d; b = o; } }
    return b;
  }
  function say(g, line, secs, force) { if (CBZ.prisonSay && line) { try { CBZ.prisonSay(g, line, { secs: secs || 1.8, force: force !== false }); } catch (e) {} } }
  const toYou = (g) => { const p = CBZ.player && CBZ.player.pos; return p ? Math.hypot(g.group.position.x - p.x, g.group.position.z - p.z) : 1e9; };

  // ---- later: small things that happen in a moment ------------------------------
  const soon = [];
  function later(t, fn) { soon.push({ t: t, fn: fn }); }

  // ================================================================ THE RADIO
  /* call(g, line, {secs, answer}) -> {state: "up" | "out" | "lost"}
     up: his hand is on the mic; out: he said it; lost: he never got to. */
  function call(g, line, o) {
    o = o || {};
    const C = { g: g, state: "up", t: 0, secs: o.secs || 1.9, line: line, answer: o.answer || null, done: o.done || null };
    const B = OB();
    const s = B && B.start(g, "mic", { secs: C.secs, onKey: function () { C.keyed = true; say(g, line, C.secs + 0.4); } });
    if (!s) { C.keyed = true; say(g, line, C.secs); }
    calls.push(C);
    return C;
  }
  const calls = [];
  const COPY = ["Copy.", "Copy that.", "On my way.", "Moving.", "Ten-four."];
  function answers(g, delay, line) {
    later(delay, function () {
      if (!able(g) || g._escort) return;
      const B = OB(), l = line || COPY[((g.id | 0) + ((clock() / 7) | 0)) % COPY.length];
      if (toYou(g) > 60) return;
      if (B && !(CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(g))) B.start(g, "mic", { secs: 0.7, onKey: function () { say(g, l, 1.1, false); } });
    });
  }
  // detection.js dispatchSearch: this man has just been sent somewhere by a call
  CBZ.officerCalled = function (g, by, n) { answers(g, 0.7 + 0.75 * (n || 0) + 0.3 * Math.random()); };
  function radioTick(dt) {
    const B = OB(), L = CBZ.guards;
    // detection.js's calls: his hand is on the mic for as long as the call is his to stop
    for (let i = 0; i < L.length; i++) {
      const g = L[i]; if (!g) continue;
      const up = g.radioT != null && able(g);
      if (up && !g._micUp) { g._micUp = true; if (B) B.start(g, "mic", { secs: 60 }); }
      else if (!up && g._micUp) {
        g._micUp = false; const s = B && B.on(g, "mic");
        if (s) { if (able(g)) { s.o.secs = (s.t - (s.keyed || s.t)) + 0.9; } else B.stop(g, "mic"); }
      }
    }
    for (let i = calls.length - 1; i >= 0; i--) {
      const C = calls[i]; C.t += dt;
      if (!able(C.g) || (C.g.hunt > 0 && !C.keyed)) { C.state = C.keyed && C.t > C.secs ? "out" : "lost"; if (B) B.stop(C.g, "mic"); calls.splice(i, 1); if (C.done) C.done(C.state); continue; }
      if (C.t >= C.secs + 0.35) {
        C.state = "out"; calls.splice(i, 1);
        if (C.answer) for (let k = 0; k < C.answer.length; k++) answers(C.answer[k], 0.4 + 0.8 * k);
        if (C.done) C.done("out");
      }
    }
    for (let i = soon.length - 1; i >= 0; i--) { const s = soon[i]; s.t -= dt; if (s.t <= 0) { soon.splice(i, 1); s.fn(); } }
  }

  // ================================================================ THE END OF A LEG
  /* A wall at his back, near enough to be worth the walk: solid, taller than
     he is, no door in it. */
  const _near = [];
  function wallNear(g, R) {
    const p = g.group.position, base = Math.random() * 0.4;
    if (!CBZ.segmentHitsCollider) return null;
    for (let k = 0; k < 8; k++) {
      const a = base + k * Math.PI / 4, dx = Math.sin(a), dz = Math.cos(a);
      let bt = R + 1, H = null;
      CBZ.segmentHitsCollider(p.x, p.z, p.x + dx * R, p.z + dz * R, 0.02, function (c) {
        if (c._bd || c.door || c.ent || (c.y1 != null && c.y1 < 2) || (c.y0 != null && c.y0 > 0.4)) return false;
        const tx = dx ? ((dx > 0 ? c.minX : c.maxX) - p.x) / dx : -1, tz = dz ? ((dz > 0 ? c.minZ : c.maxZ) - p.z) / dz : -1;
        const onX = tx > 0.2 && p.z + dz * tx > c.minZ + 0.5 && p.z + dz * tx < c.maxZ - 0.5, onZ = tz > 0.2 && p.x + dx * tz > c.minX + 0.5 && p.x + dx * tz < c.maxX - 0.5;
        const t = onX ? tx : onZ ? tz : -1;
        if (t > 0 && t < bt) { bt = t; H = onX ? { nx: -Math.sign(dx), nz: 0, x: p.x + dx * t, z: p.z + dz * t } : { nx: 0, nz: -Math.sign(dz), x: p.x + dx * t, z: p.z + dz * t }; }
        return false;
      });
      if (!H) continue;
      H.x += H.nx * 0.40; H.z += H.nz * 0.40;
      if (CBZ.bodyDoors && CBZ.bodyDoors.near(H.x, H.z, 1.8, _near).length) continue;
      return H;
    }
    return null;
  }
  // a shut lock within a few paces that is worth a pull
  function lockNear(g, R) {
    const BD = CBZ.bodyDoors, p = g.group.position; if (!BD) return null;
    const L = BD.near(p.x, p.z, R, _near); let best = null, bd = 1e9;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], rec = c._bd && c._bd.rec; if (!rec || (c.y0 != null && Math.abs(c.y0 - (p.y || 0)) > 1)) continue;
      if (BD.isOpen(c) || !(rec.keyed || /^prison-cell-/.test(rec.id || ""))) continue;
      const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2, d = Math.hypot(x - p.x, z - p.z);
      if (d < bd && c !== g._tried) { bd = d; best = c; }
    }
    return best;
  }
  // in front of a door on his side of it, and the handle's place on the leaf
  function atDoor(g, c, off) {
    const p = g.group.position, x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2, thinX = c.maxX - c.minX < c.maxZ - c.minZ;
    const nx = thinX ? (p.x > x ? 1 : -1) : 0, nz = thinX ? 0 : (p.z > z ? 1 : -1), half = (thinX ? c.maxZ - c.minZ : c.maxX - c.minX) / 2;
    const rx = -nz, rz = nx;                                         // (to his right as he faces it)
    const s = Math.min(half * 0.62, 0.5), hx = x + rx * s + nx * ((thinX ? c.maxX - c.minX : c.maxZ - c.minZ) / 2 + 0.03), hz = z + rz * s + nz * ((thinX ? c.maxX - c.minX : c.maxZ - c.minZ) / 2 + 0.03);
    return { x: hx - rx * 0.20 + nx * off, z: hz - rz * 0.20 + nz * off, hx: hx, hz: hz, nx: nx, nz: nz, cx: x, cz: z };
  }
  // the duty desk at the end of the wing (world/cellblock.js §6): the shift log and where a mug stands
  // (the door console, world/shiftroom.js, has the end of it from x 0.97)
  const DESK = { log: { x: -1.05, y: 0.806, z: -42.50, sx: -0.92, sz: -41.78 }, mug: { x: 0.80, y: 0.78, z: -42.30, sx: 0.68, sz: -41.78 } };
  const TALK = [
    ["Quiet one.", "Don't say that."], ["You off at three?", "If my relief shows."], ["Coffee's burnt again.", "It's always burnt."],
    ["Who has the tier tonight?", "Not me."], ["My back is killing me.", "Get the desk, then."], ["Watch the north end.", "I saw."],
    ["Did you do the locks?", "Twice."], ["They're too quiet.", "I like quiet."], ["Kid's birthday Saturday.", "You're working Saturday."],
    ["Warden's been round.", "What did he want?"], ["You see the game?", "I was here."],
  ];
  function endPost(g) {
    const S = g._post; if (!S) return; g._post = null;
    const ch = g.char, B = OB();
    if (ch && S.pose && ch.pose === S.pose) ch.pose = null;
    if (B) { if (B.on(g, "mug")) { if (S.spill) dropMug(g); B.stop(g, "mug"); } B.stop(g, "log"); if (S.kind === "door" || S.kind === "mug") B.stop(g, "hands"); if (S.kind === "log2") B.stop(g, "board"); }
    if (S.with && S.with._post && S.with._post.with === g) endPost(S.with);
    g._postNext = clock() + 9 + Math.random() * 16;
  }
  function begin(g, kind, S) { S.kind = kind; S.t = 0; S.ph = 0; S.tick = CBZ.now; g._post = S; return S; }
  function choose(g) {
    const T = temper(g), w = T.w, p = g.group.position, near = toYou(g) < 90, opts = [];
    const add = (k, v, d) => { if (v > 0) opts.push([k, v, d]); };
    add("stand", w.stand);
    if (!near) return begin(g, "stand", { secs: 4 * T.linger });            // (nobody to see it: he stands his beat)
    const desk = Math.hypot(p.x, p.z + 41.8) < 6;
    if (desk) { add("log", w.log * 1.6, DESK.log); if (!deskMug) add("mug", w.coffee * 1.8, DESK.mug); } else add("log2", w.log * 0.6);
    if (w.lean) { const W = wallNear(g, 3.2); if (W) add("lean", w.lean, W); }
    if (w.door) { const c = lockNear(g, 7); if (c) add("door", w.door, c); }
    if (w.talk && clock() - talkAt > 16 && clock() - (g._talkAt || -999) > 110) { const o = nearest(p.x, p.z, 11, (q) => q !== g && free(q) && !q._post && clock() - (q._talkAt || -999) > 60 && Math.abs((q.group.position.y || 0) - (p.y || 0)) < 1); if (o) add("talk", w.talk * 1.6, o); }
    let sum = 0; for (const q of opts) sum += q[1];
    let r = Math.random() * sum, c = opts[0]; for (const q of opts) { r -= q[1]; if (r <= 0) { c = q; break; } }
    const secs = (5 + Math.random() * 5) * T.linger;
    if (c[0] === "talk") {
      talkAt = g._talkAt = c[2]._talkAt = clock();
      const a = begin(g, "talk", { with: c[2], secs: 12, lines: chat(), first: true });
      const o = begin(c[2], "talk", { with: g, secs: 12, lines: a.lines, first: false }); o.wait = true; return a;
    }
    return begin(g, c[0], { secs: secs, d: c[2], x: c[2] && c[2].sx, z: c[2] && c[2].sz });
  }
  // (nobody says what the last lot said)
  let talkAt = -99, talkN = (Math.random() * 97) | 0;
  function chat() { talkN += 5; return TALK[talkN % TALK.length]; }
  const _o3 = new V3();
  // his eyes while he stands: you if he sees you, else slowly along whatever is in front of him
  function watch(g, S) {
    const p = CBZ.player && CBZ.player.pos, gp = g.group.position;
    if (g.seesPlayer && p && toYou(g) < 13) { CBZ.guardLookAt(g, p.x, p.z); return; }
    const quick = temper(g).name === "jumpy" ? 1.9 : 0.55, a = g.group.rotation.y + Math.sin((S.t + (g.id || 0)) * quick) * 0.85;
    CBZ.guardLookAt(g, gp.x + Math.sin(a) * 5, gp.z + Math.cos(a) * 5);
  }
  function goTo(g, S, x, z, dt, stop) {
    S.walk = (S.walk || 0) + dt;
    const d = CBZ.guardWalkTo(g, x, z, Math.min(2.2, g.speed || 2.2), dt, stop || 0.12);
    return d < (stop || 0.12) + 0.10 || S.walk > 7 ? (S.walk > 7 ? -1 : 1) : 0;
  }
  function run(g, S, dt) {
    const B = OB(), gp = g.group.position, stand = CBZ.guardStand, face = CBZ.guardFaceTo;
    S.t += dt; S.tick = CBZ.now;
    if (S.t > 40) return false;
    if (S.kind === "stand") {
      stand(g, dt); watch(g, S);
      return S.t < S.secs;
    }
    if (S.kind === "lean") {
      const W = S.d;
      if (S.ph === 0) { const r = goTo(g, S, W.x, W.z, dt); if (r < 0) return false; if (r) { S.ph = 1; S.t = 0; } return true; }
      stand(g, dt); face(g, gp.x + W.nx * 4, gp.z + W.nz * 4, 0.002, dt);
      const yaw = Math.atan2(W.nx, W.nz), off = Math.abs(Math.atan2(Math.sin(g.group.rotation.y - yaw), Math.cos(g.group.rotation.y - yaw)));
      if (off < 0.15) { const ch = g.char, gap = Math.max(0, (gp.x - W.x) * W.nx + (gp.z - W.z) * W.nz + 0.40 - 0.13); ch.leanTilt = Math.asin(Math.min(0.26, gap / (1.3 * (ch.group.scale.y || 1)))); ch.leanAt = CBZ.now; if (!ch.pose) { ch._lnPose = ch.pose = S.pose = "foldarms"; } }
      watch(g, S);
      return S.t < S.secs * 1.6;
    }
    if (S.kind === "talk") {
      const o = S.with; if (!o || o._post == null || o._post.with !== g || !able(o)) return false;
      const op = o.group.position, d = Math.hypot(op.x - gp.x, op.z - gp.z);
      if (S.first && S.ph === 0) {
        if (d > 1.35) { const r = goTo(g, S, op.x, op.z, dt, 1.2); if (r < 0) return false; face(g, op.x, op.z, 0.002, dt); if (!r) return true; }
        S.ph = 1; S.t = 0; o._post.ph = 1; o._post.t = 0; return true;
      }
      stand(g, dt); face(g, op.x, op.z, 0.002, dt); if (d < 5) CBZ.guardLookAt(g, op.x, op.z);
      if (S.ph === 1 && S.first && S.t > 0.5) { S.ph = 2; say(g, S.lines[0], 1.9, false); later(2.1, function () { if (o._post && o._post.with === g && able(o)) say(o, S.lines[1], 1.9, false); }); }
      if (S.first && S.ph === 2 && S.t > 5.4) { S.ph = 3; if (Math.random() < 0.6) { const L = chat(); say(o, L[0], 1.8, false); later(2.0, function () { if (g._post === S && able(g)) say(g, L[1], 1.8, false); }); } }
      return S.t < 6 + 4 * temper(g).linger;
    }
    if (S.kind === "door") {
      const c = S.d; if (!S.at) S.at = atDoor(g, c, 0.52);
      if (S.ph === 0) { const r = goTo(g, S, S.at.x, S.at.z, dt); if (r < 0) return false; if (r) { S.ph = 1; S.t = 0; g._tried = c; } return true; }
      stand(g, dt); face(g, gp.x - S.at.nx, gp.z - S.at.nz, 0.002, dt);
      const A = S.at;
      if (S.ph === 1 && S.t > 0.35) {
        S.ph = 2; S.t = 0; S.n = 0;
        if (B) B.start(g, "hands", { lean: 0.05, nod: 0.12, r: function (out) {
          const tug = S.t > 0.5 && S.t < 1.25 ? Math.max(0, Math.sin((S.t - 0.5) * 17)) * 0.035 : 0;
          out.p.set(A.hx + A.nx * (0.02 + tug), 1.06, A.hz + A.nz * (0.02 + tug)); out.n.set(A.nx * 0.5 - A.nz * 0.85, 0, A.nz * 0.5 + A.nx * 0.85); out.f.set(-A.nx, 0.05, -A.nz); out.pose = "grip";
        } });
      }
      if (S.ph === 2) {
        const k = S.t > 0.56 ? 1 : 0, k2 = S.t > 0.93 ? 1 : 0;
        if (k + k2 > S.n) { S.n = k + k2; if (CBZ.worldSfx) CBZ.worldSfx("metal_hit", A.hx, A.hz, { ref: 5, volume: 0.32, gap: 0.1 }); }
        if (S.t > 1.45) { if (B) B.stop(g, "hands"); S.ph = 3; }
      }
      return !(S.ph === 3 && S.t > 1.8);
    }
    if (S.kind === "log") {
      if (S.ph === 0) { const r = goTo(g, S, S.x, S.z, dt); if (r < 0) return false; if (r) { S.ph = 1; S.t = 0; } return true; }
      stand(g, dt); face(g, gp.x, gp.z - 4, 0.002, dt);
      if (S.ph === 1 && S.t > 0.4) { S.ph = 2; if (B) B.start(g, "log", { x: S.d.x, y: S.d.y, z: S.d.z, secs: S.secs }); }
      return S.t < S.secs + 0.6;
    }
    if (S.kind === "log2") {                                              // no desk: the board he carries
      stand(g, dt);
      if (S.ph === 0) { S.ph = 1; S.s = B && B.start(g, "board", {}); S.next = 0.7; S.n = 0; }
      if (S.s && S.n < 3 && S.t > S.next) { S.n++; S.next = S.t + 1.5; S.s.tick(); }
      if (S.n >= 3 && S.t > S.next) return false;
      return !!S.s;
    }
    if (S.kind === "mug") {
      if (S.ph === 0) { const r = goTo(g, S, S.x, S.z, dt); if (r < 0) return false; if (r) { S.ph = 1; S.t = 0; } return true; }
      if (S.ph === 1) {                                                   // the mug on the desk's end, into his hand
        stand(g, dt); face(g, gp.x, gp.z - 4, 0.002, dt);
        if (S.t > 0.3 && !S.r1) { S.r1 = true; mugOnDesk(true); if (B) B.start(g, "hands", { lean: 0.10, nod: 0.2, r: function (out) { out.p.set(S.d.x, S.d.y + 0.05, S.d.z); out.n.set(0.75, 0.1, 0.4); out.f.set(-0.25, 0, -1); out.pose = "hold034"; } }); }
        if (S.t > 0.85) { S.ph = 2; S.t = 0; mugOnDesk(false); if (B) { B.stop(g, "hands"); B.start(g, "mug", {}); } S.spill = true; }
        return true;
      }
      if (S.ph === 2) {
        const r = S.out ? 1 : goTo(g, S.w2 || (S.w2 = { walk: 0 }), 1.9, -39.6, dt);
        if (r) { S.out = true; stand(g, dt); face(g, 0, -20, 0.02, dt); watch(g, S); }
        if (S.t > 7 + S.secs * 1.5) { S.ph = 3; S.walk = 0; S.t = 0; }
        return true;
      }
      if (S.ph === 3) { const r = goTo(g, S, S.x, S.z, dt); if (r < 0) { S.spill = true; return false; } if (r) { S.ph = 4; S.t = 0; } return true; }
      stand(g, dt); face(g, gp.x, gp.z - 4, 0.002, dt);
      if (S.t > 0.35 && !S.r2) { S.r2 = true; if (B) { B.stop(g, "mug"); mugOnDesk(true); S.spill = false; B.start(g, "hands", { lean: 0.10, nod: 0.2, secs: 0.35, r: function (out) { out.p.set(S.d.x, S.d.y + 0.05, S.d.z); out.n.set(0.75, 0.1, 0.4); out.f.set(-0.25, 0, -1); out.pose = "hold034"; } }); } }
      return S.t < 0.9;
    }
    return false;
  }
  function postStep(g, dt) {
    if (g.kind === "warden" || g.towerPost || g._dayRoute || g._wardenDetail) return false;
    const S = g._post;
    if (S) { let on = false; try { on = run(g, S, dt); } catch (e) { on = false; } if (!on) { S.spill = false; endPost(g); } return on; }
    if (g._postWi !== g.wi) {
      const first = g._postWi == null; g._postWi = g.wi;
      if (first || g._returning || clock() < (g._postNext || 4 + (g.id | 0) % 9) || (CBZ.lockdownActive && CBZ.lockdownActive())) return false;
      temper(g); choose(g);
      return !!g._post;
    }
    return false;
  }

  // ---- the mug: on the desk, in his hand, or on the floor in bits of coffee --------
  let deskMug = null;
  function mugOnDesk(on) {
    const B = OB(); if (!B) return;
    if (on && !deskMug) { deskMug = B.take("mug"); deskMug.scale.setScalar(1); deskMug.quaternion.set(0, 0, 0, 1); deskMug.position.set(DESK.mug.x, DESK.mug.y + 0.046, DESK.mug.z); (CBZ.prisonRoot || CBZ.scene).add(deskMug); }
    else if (!on && deskMug) { B.give(deskMug); deskMug = null; }
  }
  /* LITTER: a small thing let go of. It falls, turns, bounces once and lies
     there; it is picked up when nobody is looking. */
  const litter = [];
  function drop(o, x, y, z, vx, vy, vz, floor, secs) {
    const B = OB(); (CBZ.prisonRoot || CBZ.scene).add(o); o.position.set(x, y, z); o.scale.setScalar(1);
    litter.push({ o: o, vx: vx || 0, vy: vy || 0, vz: vz || 0, f: floor || 0, t: secs || 60, rx: 3 + Math.random() * 5, rz: 2 + Math.random() * 4, down: false, rest: o.userData.rest || 0.036 });
    if (litter.length > 14) {                          // too many: the oldest that nobody sees, and only far over the count the oldest of all
      let i = CBZ.unseen ? litter.findIndex(function (L) { const p = L.o.position; return L.down && CBZ.unseen({ x: p.x, y: p.y, z: p.z, r: 0.15, h: 0.2 }); }) : 0; if (i < 0 && litter.length > 40) i = 0;
      if (i >= 0) { const L = litter.splice(i, 1)[0]; if (B && L.o.userData.kind) B.give(L.o); else if (L.o.parent) L.o.parent.remove(L.o); }
    }
  }
  // whatever lies within r of here is cleared up
  function tidy(x, z, r) {
    const B = OB();
    for (let i = litter.length - 1; i >= 0; i--) { const o = litter[i].o; if (Math.hypot(o.position.x - x, o.position.z - z) > r) continue; litter.splice(i, 1); if (B && o.userData.kind) B.give(o); else if (o.parent) o.parent.remove(o); }
  }
  function dropMug(g) {
    const B = OB(), s = B.on(g, "mug"); if (!s || !s.o3) return;
    _o3.set(0, 0, 0); s.o3.updateWorldMatrix(true, false); s.o3.localToWorld(_o3);
    const o = B.take("mug"); o.userData.rest = 0.037; const y = g.group.rotation.y;
    drop(o, _o3.x, _o3.y, _o3.z, Math.sin(y) * 0.8, 0.4, Math.cos(y) * 0.8, g.group.position.y || 0, 45);
    s.o3.visible = false;
  }
  function litterTick(dt) {
    const p = CBZ.player && CBZ.player.pos;
    for (let i = litter.length - 1; i >= 0; i--) {
      const L = litter[i], o = L.o; L.t -= dt;
      if (!L.down) {
        L.vy -= 9.8 * dt; o.position.x += L.vx * dt; o.position.y += L.vy * dt; o.position.z += L.vz * dt; o.rotation.x += L.rx * dt; o.rotation.z += L.rz * dt;
        if (o.position.y <= L.f + L.rest) {
          o.position.y = L.f + L.rest; if (CBZ.worldSfx) CBZ.worldSfx(o.userData.sfx || "thud", o.position.x, o.position.z, { ref: 5, volume: 0.45, gap: 0.08 });
          if (L.vy < -1.6) { L.vy *= -0.24; L.vx *= 0.4; L.vz *= 0.4; L.rx *= 0.3; L.rz *= 0.3; } else { L.down = true; o.rotation.x = o.userData.flat ? 0 : Math.PI / 2; o.rotation.z = o.userData.flat ? 0 : o.rotation.z; }
        }
      } else if (L.t <= 0 && p && Math.hypot(p.x - o.position.x, p.z - o.position.z) > 22 && (L.ask = (L.ask || 0) - dt) <= 0 &&
        (L.ask = 1, !CBZ.unseen || CBZ.unseen({ x: o.position.x, y: o.position.y, z: o.position.z, r: 0.15, h: 0.2 }))) { litter.splice(i, 1); const B = OB(); if (B && o.userData.kind) B.give(o); else if (o.parent) o.parent.remove(o); }      // (far is not enough: nobody sees it go)
    }
  }

  // ================================================================ RELIEF
  /* Two men on like posts change places. The one whose hours are up walks his
     relief's way; they meet, the ring goes over, the new man calls it in. */
  const SHIFTS = [6.75, 14.75, 22.75];
  let shiftDone = -1;
  function rounds(g) { const w = g._wp0 || (g._wp0 = { wps: g.waypoints, start: g.start.clone() }); return w; }
  function pairs() {
    const L = CBZ.guards, out = [], used = new Set();
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (!free(a) || used.has(a) || a.corrupt || a.post === "gate" || !a.waypoints || !a.waypoints.length) continue;
      let best = null, bd = 55;
      for (let k = i + 1; k < L.length; k++) {
        const b = L[k]; if (!free(b) || used.has(b) || b.corrupt || b.post !== a.post || (b.rank || 0) !== (a.rank || 0) || !b.waypoints || !b.waypoints.length) continue;
        const d = Math.hypot(a.group.position.x - b.group.position.x, a.group.position.z - b.group.position.z);
        if (d < bd) { bd = d; best = b; }
      }
      if (best) { used.add(a); used.add(best); out.push([a, best, Math.min(toYou(a), toYou(best))]); }
    }
    out.sort((p, q) => p[2] - q[2]);
    return out.slice(0, 5);
  }
  const RELIEF = [["You're relieved.", "All quiet."], ["I've got it.", "It's yours."], ["Anything?", "Nothing. Good night."], ["You're late.", "Traffic."], ["Keys.", "All there. Count them."]];
  function relieve(a, b) {
    endPost(a); endPost(b);
    const J = { ph: 0, t: 0, walk: 0, lines: pick(RELIEF), a: a, b: b, done: false };
    const mk = (me, him, giver) => ({ kind: "relief", soft: true, step: (g, dt) => relief(J, g, him, giver, dt), end: function () { if (!J.done) { J.done = true; if (him._job && him._job.J === J) dropJob(him); } const B = OB(); if (B) { B.stop(me, "hands"); if (J.ring) { B.give(J.ring); J.ring = null; } } }, J: J });
    a._job = mk(a, b, true); b._job = mk(b, a, false);
  }
  function relief(J, g, o, giver, dt) {
    if (J.done || !able(o) || !o._job || o._job.J !== J) return false;
    const B = OB(), gp = g.group.position, op = o.group.position, d = Math.hypot(op.x - gp.x, op.z - gp.z);
    if (giver) J.t += dt;
    if (J.ph === 0) {
      if (J.t > 45) return false;
      if (d > 1.15) CBZ.guardWalkTo(g, op.x, op.z, Math.min(2.6, g.speed || 2.4), dt, 0.95); else CBZ.guardStand(g, dt);
      if (giver && d <= 1.3) { J.ph = 1; J.t = 0; }
      return true;
    }
    CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, op.x, op.z, 0.002, dt); CBZ.guardLookAt(g, op.x, op.z);
    if (giver) {
      if (J.ph === 1 && J.t > 0.6) { J.ph = 2; J.t = 0; say(o, J.lines[0], 1.6, false); later(1.5, function () { if (!J.done) say(g, J.lines[1], 1.6, false); }); }
      else if (J.ph === 2 && J.t > 1.6) {
        J.ph = 3; J.t = 0;
        if (B) {
          const mid = function (out, s) { const x = (gp.x + op.x) / 2, z = (gp.z + op.z) / 2, dx = op.x - gp.x, dz = op.z - gp.z, l = Math.hypot(dx, dz) || 1; out.p.set(x, (gp.y || 0) + 1.12, z); return [dx / l, dz / l]; };
          const ring = B.take("keys"); J.ring = ring; ring.visible = false;
          const s1 = B.start(g, "hands", { nod: 0.2, r: function (out, s) { const k = mid(out, s); out.p.x -= k[0] * 0.05; out.p.z -= k[1] * 0.05; out.n.set(-k[1], 0.2, k[0]).multiplyScalar(-1); out.n.set(k[1] * -1, 0.25, k[0]); out.f.set(k[0], -0.1, k[1]); out.pose = "card"; if (!s.kr) { s.kr = true; ring.visible = true; B.seat(g.char, "r", ring, "card", [0, -0.02, 0.01]); B.jingle(g, 0.8); } } });
          B.start(o, "hands", { nod: 0.2, r: function (out, s) { if (J.t < 0.45) return false; const k = mid(out, s); out.p.x += k[0] * 0.06; out.p.z += k[1] * 0.06; out.p.y -= 0.05; out.n.set(0, -1, 0.02); out.f.set(-k[0], 0.05, -k[1]); out.pose = "plant"; } });
          if (!s1) { B.give(ring); J.ring = null; }
        }
      } else if (J.ph === 3 && J.t > 1.05 && !J.passed) {
        J.passed = true; if (B && J.ring) { B.seat(o.char, "r", J.ring, "card", [0, -0.02, 0.01]); B.jingle(o, 1); B.stop(g, "hands"); }
      } else if (J.ph === 3 && J.t > 1.6) {
        J.ph = 4; J.t = 0; if (B) { if (J.ring) { B.give(J.ring); J.ring = null; } B.stop(o, "hands"); }
        if (toYou(o) < 60) call(o, "Taking over here.", { secs: 1.2 });
      } else if (J.ph === 4 && J.t > 1.9) {
        const A = rounds(g), Bb = rounds(o), wa = g.waypoints, sa = g.start; g.waypoints = o.waypoints; o.waypoints = wa; g.start = o.start; o.start = sa; void A; void Bb;
        for (const q of [g, o]) { q.wi = 0; q._postWi = null; q._returning = true; let bd = 1e9; const p = q.group.position; for (let i = 0; i < q.waypoints.length; i++) { const w = q.waypoints[i], dd = Math.hypot(w.x - p.x, w.z - p.z); if (dd < bd) { bd = dd; q.wi = i; } } }
        dropJob(g); dropJob(o); J.done = true;
        return false;
      }
    }
    return !J.done;
  }
  function shiftTick() {
    const S = CBZ.prisonSchedule; if (!S || !S.enabled()) return;
    const h = S.hour(); let k = -1;
    for (let i = 0; i < SHIFTS.length; i++) if (h >= SHIFTS[i] && h < SHIFTS[i] + 1) k = i;
    if (k < 0) { shiftDone = -1; return; }
    if (shiftDone === k || S.countLive() || S.searching() || (CBZ.lockdownActive && CBZ.lockdownActive())) return;
    shiftDone = k;
    const P = pairs(); for (const q of P) relieve(q[0], q[1]);
  }

  // ================================================================ BRING HIM HOME
  /* A man the count did not find: the nearest free officer walks up to him,
     sends him to his cell (world/cellblock.js sendHome) and goes with him. */
  function fetch(n, cell, by) {
    const CB = CBZ.cellblock; if (!n || !n.group || n._fetchBy || !CB || !CB.sendHome) return false;
    const p = n.group.position, g = nearest(p.x, p.z, 90, (q) => q !== by && free(q)) || (by && able(by) && !by._job ? by : null);
    if (!g) return false;
    endPost(g); n._fetchBy = g;
    let ph = 0, t = 0, still = 0, lx = 0, lz = 0, told = 0;
    const tell = () => { told++; say(g, told > 1 ? "Keep walking." : "Count. Back to your cell.", 1.7); CB.sendHome(n); };
    g._job = { kind: "fetch", soft: true, end: function () { n._fetchBy = null; }, step: function (g, dt) {
      t += dt; if (n.dead || n.escaped || n.cuffed || n.ko > 0 || t > 90) return false;
      const a = g.group.position, b = n.group.position, d = Math.hypot(b.x - a.x, b.z - a.z);
      if (ph === 0) {
        if (d > 1.7) { CBZ.guardWalkTo(g, b.x, b.z, (g.speed || 2.4) * 1.15, dt, 1.4); return true; }
        ph = 1; t = 0; lx = b.x; lz = b.z; tell();
      }
      const home = Math.abs(b.x - cell.x) < cell.hx + 0.2 && Math.abs(b.z - cell.z) < cell.hz + 0.2;
      if (home) { if (ph === 1) { ph = 2; t = 0; if (toYou(g) < 60) call(g, cell.tag + " is in.", { secs: 1.1 }); } CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, b.x, b.z, 0.002, dt); return t < 2; }
      if (t < 0.9 || d < 1.5) { CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, b.x, b.z, 0.002, dt); }
      else CBZ.guardWalkTo(g, b.x, b.z, Math.min(2.6, (g.speed || 2.4) * 1.05), dt, 1.45);
      if (Math.hypot(b.x - lx, b.z - lz) > 0.6) { lx = b.x; lz = b.z; still = 0; } else if ((still += dt) > 5) { still = 0; if (told > 3) return false; if (d < 4) tell(); }
      return true;
    } };
    return true;
  }

  // ================================================================ THE SECOND MAN
  /* A man in cuffs is walked by two if there are two. The first has his wrist
     and his left arm (CBZ.verbs escort); another who is near and free comes up
     on his right, takes the other arm above the elbow and goes with them. Where
     it is too narrow for three he lets go and falls in behind. */
  const _ap = new V3();
  function second(first, n) {
    if (!n || !n.group || n._second) return false;
    const p = n.group.position, V = CBZ.verbs, B = OB();
    const g = nearest(p.x, p.z, 16, (q) => q !== first && free(q) && Math.abs((q.group.position.y || 0) - (p.y || 0)) < 1 && (temper(q).name !== "easy" || Math.hypot(q.group.position.x - p.x, q.group.position.z - p.z) < 6));
    if (!g || !V || !V.contactPoint || !B) return false;
    endPost(g); n._second = g; let t = 0, on = false, tight = 0;
    const live = () => first._escort && !n.dead && n._lawTake && !n._lawTake.done;
    const hold = function (o) {
      if (!on) return false; const y = n.group.rotation.y;
      if (!V.contactPoint(n.char, "upperArmR", _ap, true)) return false;
      const rx = -Math.cos(y), rz = Math.sin(y); o.p.copy(_ap); o.n.set(rx * 0.55 - Math.sin(y) * 0.8, 0, rz * 0.55 - Math.cos(y) * 0.8); o.f.set(-rx * 0.2 + Math.sin(y) * 0.3, 0.1, -rz * 0.2 + Math.cos(y) * 0.3); o.pose = "support";
    };
    g._job = { kind: "second", run: true, end: function () { on = false; if (n._second === g) n._second = null; B.stop(g, "hands"); g._returning = true; }, step: function (g, dt) {
      t += dt; if (!live() || t > 120) return false;
      const a = g.group.position, b = n.group.position, y = n.group.rotation.y, fx = Math.sin(y), fz = Math.cos(y), rx = -fz, rz = fx;
      // room for him at the man's side, a stride ahead of where they are as well
      const no = V.lineBlocked && (V.lineBlocked(b.x, (b.y || 0) + 0.9, b.z, b.x + rx * 1.05, b.z + rz * 1.05) || V.lineBlocked(b.x + fx * 0.9, (b.y || 0) + 0.9, b.z + fz * 0.9, b.x + fx * 0.9 + rx * 1.0, b.z + fz * 0.9 + rz * 1.0));
      tight = no ? 0.7 : Math.max(0, tight - dt);
      const tx = tight > 0 ? b.x - fx * 2.0 : b.x + rx * 0.66 - fx * 0.14, tz = tight > 0 ? b.z - fz * 2.0 : b.z + rz * 0.66 - fz * 0.14, d = Math.hypot(tx - a.x, tz - a.z);
      if (d > 1.3) CBZ.guardWalkTo(g, tx, tz, 2.4, dt, 0.2); else if (d > 0.05) CBZ.guardSidle(g, tx, tz, Math.min(2.2, 0.6 + d * 5), a.x + fx * 5, a.z + fz * 5, dt); else { CBZ.guardStand(g, dt); CBZ.guardFaceTo(g, a.x + fx * 5, a.z + fz * 5, 0.001, dt); }
      on = tight <= 0 && d < (on ? 0.42 : 0.28);
      if (on && !B.on(g, "hands")) B.start(g, "hands", { nod: 0.05, l: hold });
      return true;
    } };
    return true;
  }

  // ================================================================ JOBS
  function dropJob(g) { const J = g && g._job; if (!J) return; g._job = null; if (J.end) { try { J.end(g); } catch (e) {} } }
  function jobStep(g, dt) {
    const J = g._job; if (!J) return false;
    if (J.soft && ((g.investigate && g.investigate.t > 0) || g.alert > 0.6)) { dropJob(g); return false; }
    J.tick = CBZ.now;
    if (g._ocT > 0) { CBZ.guardStand(g, dt); return true; }                                                  // (spray in his eyes: it waits till he can see)
    let on = false; try { on = !!J.step(g, dt); } catch (e) { on = false; if (window.console) console.error("officer job " + J.kind, e); }
    if (!on) dropJob(g);
    return on;
  }

  // ================================================================ KEYS
  /* bodydoors.js: may this shut, locked door open for him now?
     look = true: only asking (the door's own reader), he does not start. */
  const VIEW = 42;
  function atLock(s, g, look) {
    if (!g || !g.group || !g.char) return true;
    if (s.isOpen && s.isOpen()) return true;
    const t = CBZ.now || 0;
    if (s._turnBy === g && t - s._turnAt < 6000) return true;
    const k = typeof s.keys === "function" ? s.keys() : s.keys;
    if (!s.keyed && !(k && k.length)) return true;
    if (toYou(g) > VIEW || g._escort || g._yardCase || (CBZ.verbs && CBZ.verbs.sessionOf && CBZ.verbs.sessionOf(g)) || !g.group.visible) return true;
    if (g.hunt > 0 || (g.investigate && g.investigate.t > 0) || g._doorCase || g._job && g._job.run) return true;       // (buzzed through)
    const B = OB(); if (!B) return true;
    if (look) return false;
    if (B.on(g, "keys")) { g._navWait = Math.max(g._navWait || 0, 0.2); return false; }
    const c = s.col && s.col(); if (!c || c.minX == null) return true;
    const A = atDoor(g, c, 0.55), gp = g.group.position;
    if (Math.abs((gp.x - A.hx) * A.nx + (gp.z - A.hz) * A.nz) > 0.95) return false;                                         // (up to it first)
    g._navWait = Math.max(g._navWait || 0, 1.7);
    const card = !!(k && k[0] === "Keycard");
    g._lockFace = { x: gp.x - A.nx, z: gp.z - A.nz, till: t + 1900 };
    if (card) {
      // the card on its reel, to the reader by the frame
      let fired = false;
      B.start(g, "hands", { nod: 0.16, secs: 0.75, r: function (out, S) { out.p.set(A.hx, 1.12, A.hz); out.n.set(-A.nz * 0.4, 0.2, A.nx * 0.4); out.n.x += A.nx * 0.5; out.n.z += A.nz * 0.5; out.f.set(-A.nx, 0.1, -A.nz); out.pose = "card"; if (!S.bg) { S.bg = true; } if (S.t > 0.42 && !fired) { fired = true; if (CBZ.worldSfx) CBZ.worldSfx("blip", A.hx, A.hz, { ref: 5, volume: 0.5, gap: 0.2 }); s._turnBy = g; s._turnAt = CBZ.now; g._navWait = 0.15; } } });
    } else B.start(g, "keys", { x: A.hx, y: 1.04, z: A.hz, nx: A.nx, nz: A.nz, onTurn: function () { s._turnBy = g; s._turnAt = CBZ.now; g._navWait = 0.35; } });
    return false;
  }
  CBZ.officerAtDoor = atLock;

  // ---------------------------------------------------------------- THE DAY
  let slow = 0;
  function reset() {
    const L = CBZ.guards || [], B = OB();
    for (let i = 0; i < L.length; i++) {
      const g = L[i]; if (!g) continue;
      if (g._post) { g._post.spill = false; endPost(g); } if (g._job) dropJob(g);
      g._micUp = false; g._talkAt = null; g._postWi = null; g._postNext = 0; g._tried = null; g._lockFace = null;
      if (g._wp0) { g.waypoints = g._wp0.wps; g.start = g._wp0.start; g._wp0 = null; }
    }
    if (B) B.clear();
    calls.length = 0; soon.length = 0; talkAt = -99; shiftDone = -1; mugOnDesk(false);
    for (const q of litter) { if (B && q.o.userData.kind) B.give(q.o); else if (q.o.parent) q.o.parent.remove(q.o); } litter.length = 0;
  }
  /* GOING TO LOOK, in the dark: stood at the place he heard it, the torch comes
     up beside his head and goes where his eyes go. The spot itself first, then
     along the floor, into the corners, up the wall and back. */
  const looks = (a) => { const I = a.investigate || a._chase; return !!(I && I.atPt && a.flashlightPresented && !a._job && !a._duty && !a._spraying); };
  function torchLook(g) {
    const B = OB(), I = g.investigate || g._chase, p = g.group.position, u = I.scan || 0, at = g._tAt || (g._tAt = new THREE.Vector3());
    const own = !I.i && u < 0.9 && I.x != null && Math.hypot(I.x - p.x, I.z - p.z) > 0.8, a = g.group.rotation.y + (g._lookWant || 0), r = 3.2 + 1.6 * Math.sin(u * 1.3);
    const tx = own ? I.x : p.x + Math.sin(a) * r, tz = own ? I.z : p.z + Math.cos(a) * r, ty = (p.y || 0) + (own ? 0.25 : 0.15 + 1.5 * Math.max(0, Math.sin(u * 1.9 + 0.6)));
    const s = B.on(g, "torch"); if (!s) at.set(tx, ty, tz); else { at.x += (tx - at.x) * 0.12; at.y += (ty - at.y) * 0.08; at.z += (tz - at.z) * 0.12; }
    if (!s) B.start(g, "torch", { at: at, keep: looks });
  }
  const newRun = CBZ.jailBoost ? CBZ.jailBoost.newRunWatcher(0.5) : null;
  CBZ.onUpdate(19.2, function (dt) {
    if (!inPrison()) return;
    if (newRun && newRun()) reset();
    radioTick(dt);
    if (litter.length) litterTick(dt);
    const L = CBZ.guards, t = CBZ.now || 0;
    for (let i = 0; i < L.length; i++) {
      const g = L[i]; if (!g) continue;
      // something louder came along: what he was doing is dropped where he stood
      if (g._post && t - g._post.tick > 260) endPost(g);
      if (g.flashlightPresented && looks(g) && able(g) && OB() && toYou(g) < 55) torchLook(g);
      if (g._job && g._job.tick != null && t - g._job.tick > 400) dropJob(g);
      if (g._lockFace) { if (t > g._lockFace.till) g._lockFace = null; else if (able(g) && (g._navWait || 0) > 0) CBZ.guardFaceTo(g, g._lockFace.x, g._lockFace.z, 0.002, dt); }
    }
    slow -= dt; if (slow > 0) return; slow = 1; if (g0.state === "playing") shiftTick();
  });
  if (CBZ.jailBoost && CBZ.jailBoost.onStateExit) CBZ.jailBoost.onStateExit(reset, ["title", "won", "lost"]);
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(reset);

  CBZ.officers = { temper: temper, able: able, free: free, nearest: nearest, call: call, answers: answers, later: later, say: say, postStep: postStep, jobStep: jobStep, dropJob: dropJob, endPost: endPost,
    relieve: relieve, fetch: fetch, second: second, tidy: tidy, drop: drop, atDoor: atDoor, begin: begin, reset: reset, DESK: DESK, MEN: MEN };
})();
