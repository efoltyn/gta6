/* ============================================================
   systems/prisonstory.js: THE STAGE AN INSTITUTION WORKS A MAN ON.

   Scenes that happen to the player inside the prison (brought in on the bus,
   the hearing, the hole, the visit, the board, the way out) are all written as
   one kind of thing: a generator that is ticked with the game's own clock.
     yield 0.8                  wait that long
     yield () => done           wait until it is true
     yield [() => done, 12]     ...or twelve seconds, whichever is first
   and all share one cast, one set of hands on the player, one way to ask him
   something, one way out.

   THE CAST is a handful of real rigs (entities/character.js) that are nobody
   else's: not in CBZ.guards or CBZ.npcs, so no brain, count or fight picks
   them up. Each is told where to walk, whom to look at and what his hands do;
   his legs are entities/moves.js, his chair entities/moves_posture.js.
     S.cast(id, look)  A.go([[x,z],..], speed, faceYaw)  A.turn(yaw)
     A.at()  A.sit(spot, now)  A.rise()  A.pose  A.look  A.say(line)
   S.me is the player as one of them. S.me.take() while a scene moves his body,
   S.me.free() the moment it does not: he walks himself wherever he can.

   A SCENE NEVER TRAPS HIM: opts.skip lands him where it would have ended, and
   "Skip" is on the glass the whole time. An error in a scene lands him too.

   THE RECORD (S.rec) is what this prison has on him: systems/
   prisondiscipline.js writes it, systems/prisonboard.js reads it. It goes
   with him on a transfer; a new run is a new man.

   What each scene is: systems/prisonarrival.js, prisondiscipline.js,
   prisonboard.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.game || !THREE) return;
  const g = CBZ.game, CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  const player = CBZ.player, PI = Math.PI;
  const S = CBZ.prisonStory = { rec: null, wear: null };
  const wrap = function (a) { while (a > PI) a -= PI * 2; while (a < -PI) a += PI * 2; return a; };
  const damp = CBZ.damp || function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  const fadeEl = document.getElementById("fade");

  // the plain prison game, as an inmate: not the officer, not a man arrested in
  // Gang City (his sentence is that game's), not a jail another game is standing
  S.plain = function () {
    return g.mode === "escape" && g.state === "playing" && !!player && player.role !== "cop" && g.role !== "cop" &&
      !(CBZ.jailHost && CBZ.jailHost.on) && !g._cityArrestRun && !(CBZ.cityCampaignActive && CBZ.cityCampaignActive());
  };
  /* THE STAGED ONES (the bus in, the bus out) take the first or last minute of
     a run. The checks under tools/ press Play and expect to be standing in the
     cell, so a browser under automation goes straight there unless it asks:
     ?cfg_PRISON_INTAKE=2 plays it always, =0 never. */
  S.staged = function () {
    const v = CFG.PRISON_INTAKE;                       // (off the address bar a number is text)
    if (v === 0 || v === false || !CBZ.prisonIntake || !CBZ.prisonIntake.bus) return false;
    return +v === 2 || !(window.navigator && navigator.webdriver);
  };
  S.newRec = function () {
    return { day0: CBZ.dayCount ? CBZ.dayCount() : 0, t0: g.elapsed || 0, writeups: [], seg: 0, visits: 0, letter: false, denied: 0,
      bag: ["A wallet", "house keys", "a phone, cracked"], cash: 43 };
  };

  /* ==========================================================
     THE CAST
     ========================================================== */
  const pool = {}, live = [];
  const root = function () { return CBZ.prisonRoot || CBZ.scene; };
  const OFFICER = { legs: 0x202936, torso: 0x34475d, collar: 0xaab7c2, arms: 0x34475d, skin: 0xc99470, cap: 0x202b3b, capKind: "peaked:police", shoes: 0x111419 };
  function Actor(id, ch) {
    this.id = id; this.ch = this.char = ch; this.group = ch.group; this.pos = ch.group.position; this.data = { name: "" };
    this.kind = ""; this.m = null; this.path = []; this.sp = 1.2; this.want = null; this.y = 0; this.pose = null; this.look = null; this.nk = 0;
    this.ride = null; this.hold = null; this.gs = 0; this.floorAt = null; this.seated = false;
    this.at = there(this);
  }
  // "is he where he was sent, facing how he was told": handed to a scene as a thing to wait on, so it carries its own man
  function there(A) { return function () { return A.gone || !A.path.length && (A.want == null || Math.abs(wrap(A.want - A.group.rotation.y)) < 0.12); }; }
  Actor.prototype = {
    place: function (x, z, yaw, y) {
      if (this.src && !this.home) this.home = this.pos.clone();
      this.pos.set(x, y || 0, z); this.y = y || 0; this.group.position.copy(this.pos); this.group.rotation.set(0, yaw || 0, 0);
      this.path.length = 0; this.want = yaw || 0; this.gs = 0;
      CBZ.moves.reset(this.motor(), this.pos); this.m.yaw = yaw || 0;
      return this;
    },
    // an officer opens the doors in front of him with his own keys (systems/bodydoors.js); a prisoner follows
    motor: function () { return this.m || (this.m = CBZ.moves.motor(this.src || (this.kind === "guard" ? this : null))); },
    go: function (pts, sp, yaw) { this.path = pts.slice(); if (sp) this.sp = sp; this.want = yaw != null ? yaw : null; if (this.m) this.m.arrived = false; return this; },
    turn: function (yaw) { this.want = yaw; return this; },
    face: function (o) { const q = o.pos || o; this.want = Math.atan2(q.x - this.pos.x, q.z - this.pos.z); return this; },
    sit: function (spot, now) {
      this.path.length = 0; if (this.isMe) S.me.free(true);
      CBZ.moves.sit(this.isMe ? player : this, spot, { instant: !!now }); this.seated = true;
      return this;
    },
    rise: function (now) {
      if (this.isMe) S.me.free(true);
      this.ride = null; this.ch.sitPose = null; CBZ.moves.stand(this.isMe ? player : this, now ? { instant: true } : null); this.seated = false;
      return this;
    },
    busy: function () { return CBZ.moves.busy(this.isMe ? player : this); },
    say: function (line, secs) { if (CBZ.prisonSay) CBZ.prisonSay(this.isMe ? player : this, line, { force: true, secs: secs || 2.6 }); return this; },
  };
  // id: "o:desk" an officer, "c:2" a prisoner, "v:.." somebody in his own clothes
  S.cast = function (id, o) {
    o = o || {};
    let A = pool[id];
    if (!A) {
      let look = o.look || OFFICER;
      if (id.charAt(0) === "c" && CBZ.heritageRoll) look = CBZ.heritageRoll(null, "intake|" + id);
      const ch = CBZ.makeCharacter(look); ch.group.userData.dynamic = true;
      if (look.heritage && CBZ.heritageApply) CBZ.heritageApply(ch, look);
      A = pool[id] = new Actor(id, ch); A.kind = id.charAt(0) === "o" ? "guard" : "";
    }
    if (live.indexOf(A) < 0) live.push(A);
    root().add(A.group); A.group.visible = true;
    A.pose = A.look = A.hold = A.ride = A.floorAt = null; A.y = 0; A.nk = 0; A.seated = false; A.path.length = 0;
    if (o.name) A.data.name = o.name;
    const ch = A.ch; ch.crouch = false; ch.pose = null; ch.sitPose = null;
    if (CBZ.prisonDressChar && o.wear !== false) CBZ.prisonDressChar(ch, o.wear || (A.kind ? "corrections" : "inmate"));
    if (o.at) A.place(o.at[0], o.at[1], o.at[2] || 0, o.at[3]);
    return A;
  };
  /* ONE OF THE PRISON'S OWN OFFICERS, for as long as the scene needs him: the
     man whose post this is, not a double of him. His brain stands down
     (gd._escort, the flag every arrest uses) and he goes back to it from where
     he is left. null when he cannot be spared; if he goes down in the middle
     of it the scene loses him (A.gone) and carries on without. */
  S.adopt = function (gd) {
    if (!S.spare(gd) || !gd.char || CBZ.moves.posture(gd) !== "stand") return null;
    const A = new Actor("g", gd.char); A.src = gd; A.data = { name: S.nameOf(gd) }; A.kind = "guard"; A.y = gd.group.position.y || 0; A.want = gd.group.rotation.y;
    gd._escort = true; gd.char.crouch = false; live.push(A);
    return A;
  };
  S.nameOf = function (a) { return a ? a.data && a.data.name || a.name || "" : ""; };
  S.drop = function (A) {
    const i = live.indexOf(A); if (i < 0) return;
    live.splice(i, 1);
    if (A.src) {
      A.gone = true; A.src._escort = false; A.hold = null; A.ch.pose = null; A.ch.crouch = false;
      if (A.seated) { CBZ.moves.stand(A, { instant: true }); A.seated = false; }
      // (brought across the prison on a cut: he goes back the same way)
      if (A.home && Math.hypot(A.home.x - A.pos.x, A.home.z - A.pos.z) > 12) { A.pos.copy(A.home); CBZ.moves.reset(A.motor(), A.pos); }
      return;
    }
    if (CBZ.custodyIrons) CBZ.custodyIrons.off(A.ch);
    if (A.seated) { CBZ.moves.stand(A, { instant: true }); A.seated = false; }
    A.hold = null; A.ch.crouch = false; A.ch.pose = null; A.ch.sitPose = null;
    if (A.group.parent) A.group.parent.remove(A.group);
  };

  /* THE PLAYER AS ONE OF THEM. While a scene has his body physics stands down
     (player._doorArc, the one switch for it) and these legs are the cast's. */
  const me = S.me = Object.create(Actor.prototype);
  for (const k of ["ch", "char"]) Object.defineProperty(me, k, { get: function () { return CBZ.playerChar; } });
  Object.defineProperty(me, "group", { get: function () { return CBZ.playerChar.group; } });
  Object.defineProperty(me, "pos", { get: function () { return player.pos; } });
  Object.assign(me, { id: "me", isMe: true, kind: "", m: null, path: [], sp: 1.1, want: null, y: 0, pose: null, look: null, nk: 0, ride: null, hold: null, gs: 0, mine: false, seated: false, floorAt: null, data: { name: "" }, at: there(me) });
  function own() { player._doorArc = true; player._doorArcOwner = "jail"; player.vy = 0; player.crouch = false; player.sprint = false; }
  me.take = function () {
    if (!me.mine) {
      me.mine = true; me.path.length = 0; me.want = me.group.rotation.y; me.y = player.pos.y || 0;
      CBZ.moves.reset(me.motor(), player.pos); me.m.yaw = me.group.rotation.y;
    }
    own(); player.speed = 0;
    return me;
  };
  me.free = function (keep) {
    me.mine = !!keep;                                                  // (keep: a chair has him for a moment, and the scene after it)
    me.path.length = 0;
    if (player._doorArcOwner === "jail") { player._doorArc = false; player._doorArcOwner = null; }
    player.vy = 0;
    return me;
  };

  // one body for one frame
  function body(A, dt) {
    const ch = A.ch, G = A.group, MV = CBZ.moves, who = A.isMe ? player : A;
    if (!ch || A.isMe && !A.mine) { A.gs = 0; return; }
    if (A.src && (A.src.dead || A.src.ko > 0 || A.src.tied || !A.src._escort)) { S.drop(A); return; }
    const st = MV.posture(who);
    if (st === "transition") { A.was = true; return; }                 // (the posture sequence walks and animates him itself)
    if (A.isMe) own();
    if (A.was) { A.was = false; if (st !== "sit") { MV.reset(A.motor(), A.pos); A.m.yaw = G.rotation.y; if (A.want == null) A.want = G.rotation.y; } }
    if (st === "sit") {
      if (A.ride) {
        const b = A.ride.bus, q = A.ride.wheel ? b.driver(_q) : b.seat(A.ride.r, A.ride.s, _q);
        MV.seatMoved(who, q.x, q.y, q.z, b.ry + PI);
        if (A.isMe) player.pos.set(q.x, q.y, q.z);
        G.position.set(q.x, q.y, q.z); G.rotation.y = b.ry + PI; ch._custJolt = b.jolt * 40;
      }
      CBZ.animChar(ch, 0, dt); head(A, dt); return;
    }
    if (A.ride && A.ride.x == null) { G.position.copy(A.pos); return; }          // (he is getting to his seat)
    if (A.ride) {                                                      // on his feet on the bus, a hand from the cage
      const b = A.ride.bus; b.world(A.ride.x, b.floor, A.ride.z, _q); A.pos.set(_q.x, _q.y, _q.z); G.rotation.y = b.ry + (A.ride.yaw || 0);
      if (A.isMe) G.position.copy(player.pos);
      ch.pose = A.pose; CBZ.animChar(ch, 0, dt); head(A, dt); return;
    }
    const m = A.motor(); let sp;
    if (A.path.length) {
      const q = A.path[0], last = A.path.length === 1;
      MV.step(m, A.pos, G.rotation.y, q[0], q[1], { speed: A.sp, stop: last ? 0.05 : 0.2, lod: 1, leg: !last }, dt);
      sp = m.gs; G.rotation.y = m.yaw;
      const d = Math.hypot(q[0] - A.pos.x, q[1] - A.pos.z);
      if (d < (last ? 0.08 : 0.32) || (last && m.arrived)) { A.path.shift(); m.arrived = false; }
    } else {
      A.gs = damp(A.gs, 0, 10, dt); sp = A.gs < 0.05 ? 0 : A.gs; m.gs = sp;
      if (A.want != null) G.rotation.y = MV.face(m, G.rotation.y, A.want, dt);
    }
    A.gs = sp;
    const y = A.floorAt ? A.floorAt(A.pos.x, A.pos.z) : A.y;
    A.pos.y = Math.abs(y - A.pos.y) < 0.002 ? y : damp(A.pos.y, y, 13, dt);
    if (A.isMe) { G.position.copy(player.pos); player.speed = sp; }
    ch.pose = A.pose;
    CBZ.animChar(ch, sp, dt);
    head(A, dt);
  }
  function head(A, dt) {
    let t = 0;
    if (A.look) {
      const q = A.look.pos || A.look;
      t = wrap(Math.atan2(q.x - A.pos.x, q.z - A.pos.z) - A.group.rotation.y);
      t = Math.abs(t) > 2.2 ? 0 : Math.max(-1.0, Math.min(1.0, t));
    }
    A.nk = damp(A.nk || 0, t, 5, dt);
    if (Math.abs(A.nk) > 0.01 && A.ch.neck) A.ch.neck.rotation.y = A.nk;
  }
  const _q = { x: 0, y: 0, z: 0 };

  // a thing in a man's hands: put each frame where his hands are (his own frame).
  // hold = { o: object, x, y (over the hip), z (off the belly), ry, rx }. It comes
  // up from wherever it was lying: nothing jumps into anybody's arms
  const _v = new THREE.Vector3(), _w = new THREE.Quaternion(), _pw = new THREE.Quaternion();
  function carried(A, dt) {
    const H = A.hold, ch = A.ch; if (!H || !H.o || !ch.body || !CBZ.custodyHand) return;
    const d = CBZ.custodyHand.dims(ch); ch.body.updateWorldMatrix(true, false);
    ch.body.localToWorld(_v.set(H.x || 0, d.hip + H.y, d.D * 0.5 + H.z)); ch.body.getWorldQuaternion(_w);
    const o = H.o;
    if (H.k == null) { H.p0 = o.position.clone(); H.q0 = o.quaternion.clone(); H.k = o.visible && o.parent && H.p0.distanceTo(_v) < 1.7 ? 0 : 1; }
    o.position.copy(_v);
    if (o.parent) { o.parent.updateWorldMatrix(true, false); o.parent.worldToLocal(o.position); _w.premultiply(o.parent.getWorldQuaternion(_pw).invert()); }
    o.quaternion.copy(_w); if (H.ry) o.rotateY(H.ry); if (H.rx) o.rotateX(H.rx); o.visible = true;
    if (H.k < 1) { H.k = Math.min(1, H.k + dt / 0.38); const u = H.k * H.k * (3 - 2 * H.k); o.position.lerpVectors(H.p0, o.position, u); o.quaternion.slerpQuaternions(H.q0, _w.copy(o.quaternion), u); }
  }

  /* ==========================================================
     THE SCENE
     ========================================================== */
  let sc = null;
  S.busy = function () { return !!sc; };
  S.now = function () { return sc ? sc.name : ""; };
  // is he in somebody's custody this minute (nobody else in the prison takes him up on anything)
  S.custody = function () { return !!(sc && sc.custody); };
  S.setCustody = function (v) { if (sc) { sc.custody = !!v; if (!v) uncustody(); } };
  /* HIS CELL IN SEGREGATION. While he is inside the box he is where the prison
     put him: counted, sent nowhere, nobody's to arrest (systems/capture.js
     playerCellSealed). Outside it he is a man out of segregation. */
  let box = null;
  S.hold = function (b) { box = b || null; };
  S.held = function () { const p = player.pos; return !!(box && p.x > box.x0 && p.x < box.x1 && p.z > box.z0 && p.z < box.z1); };
  function uncustody() { if (player.captureState === "custody") { player.captureState = "normal"; player.captureT = 0; } }
  S.play = function (name, gen, o) {
    if (sc || !CBZ.moves) return false;
    sc = Object.assign({ name: name, it: gen, wait: 0, until: null, cap: 0, t: 0, custody: true, skip: null, clean: [], doors: [], asks: [] }, o || {});
    return true;
  };
  S.onEnd = function (fn) { if (sc) sc.clean.push(fn); };
  // hold a door open while the scene wants it (its closer has it after)
  S.prop = function (d, on) {
    if (!sc || !d) return;
    const i = sc.doors.indexOf(d);
    if (on === false) { if (i >= 0) sc.doors.splice(i, 1); d.setOpen(false); }
    else { if (i < 0) sc.doors.push(d); d.setOpen(true); }
  };
  function end() {
    const s = sc; if (!s) return; sc = null; box = null;
    for (const f of s.clean) { try { f(); } catch (e) { console.error("[prisonstory] cleanup", e); } }
    while (live.length) S.drop(live[live.length - 1]);
    for (const d of s.doors) d.setOpen(false);
    clearAsks();
    if (me.seated) { me.ride = null; CBZ.moves.stand(player, { instant: true }); me.seated = false; }
    me.pose = me.look = me.hold = me.ride = me.floorAt = null; me.free();
    const ch = CBZ.playerChar; if (ch) { ch.pose = null; ch.sitPose = null; ch.crouch = false; ch._custSign = null; }
    S.chain(false); eye(false); S.view(null); uncustody();
    aim = null;
    if (fade.want > 0) S.fade(0, 0.6);
  }
  CBZ.prisonStorySkip = function () {
    const s = sc; if (!s || !s.skip || s.skipping) return;
    s.skipping = true; s.asks.length = 0; clearAsks();
    s.it = (function* () { S.fade(1, 0.3); yield 0.34; const f = s.skip; end(); f(); S.fade(1, 0); S.fade(0, 0.6); })();
    s.until = null; s.wait = 0;
  };
  function run(dt) {
    const s = sc; if (!s) return;
    if (!S.plain() || player.dead) { S.fade(0, 0); end(); return; }
    s.t += dt;
    if (s.custody) { player.captureState = "custody"; player.captureT = 0.5; g.invuln = Math.max(g.invuln || 0, 0.5); }
    for (const d of s.doors) { d.openT = 0; if (!d.open) d.setOpen(true); }
    try {
      // (a beat that is already over hands straight on to the next, on the same frame)
      for (let n = 0; n < 8 && sc === s; n++) {
        if (s.until) { s.cap -= dt; if (!s.until(dt) && s.cap > 0) break; s.until = null; }
        else if (s.wait > 0) { s.wait -= dt; if (s.wait > 0) break; }
        dt = 0;
        const r = s.it.next();
        if (sc !== s) break;
        if (r.done) { end(); break; }
        const v = r.value;
        if (typeof v === "function") { s.until = v; s.cap = 1e9; }
        else if (Array.isArray(v)) { s.until = v[0]; s.cap = v[1]; }
        else s.wait = Math.max(0.0001, +v || 0);
      }
    } catch (e) {
      console.error("[prisonstory] " + s.name, e);
      const f = s.skip; if (sc === s) end(); S.fade(0, 0.3); if (f) f();
    }
    if (sc === s) asksArm();
  }

  /* ASKING HIM SOMETHING. A pill on the thing itself (systems/interactions.js
     prisonPrompt), as many as there are answers; S.ask returns a test that is
     true once he has picked. A line he can say is shown in full.
       const a = S.ask([{ verb, at, sub, near }...]);  yield a;  a.pick  */
  function clearAsks() { if (!CBZ.prisonPromptClear) return; for (let i = 0; i < 4; i++) CBZ.prisonPromptClear("story-" + i); CBZ.prisonPromptClear("story-skip"); }
  const KEYS = ["e", "q", "r", "f"];
  S.ask = function (list) {
    const a = function () { return a.pick >= 0; };
    a.pick = -1; a.list = Array.isArray(list) ? list : [list];
    if (sc) sc.asks = [a];
    return a;
  };
  S.unask = function () { if (sc) { sc.asks.length = 0; clearAsks(); } };
  function act(i) { return function () { const a = sc && sc.asks[0]; if (!a || a.pick >= 0 || !a.list[i]) return; a.pick = i; sc.asks.length = 0; clearAsks(); }; }
  for (let i = 0; i < 4; i++) CBZ["prisonStoryAct" + i] = act(i);
  const _glass = { left: 0, bottom: 0 };
  function asksArm() {
    if (!CBZ.prisonPrompt || !sc) return;
    const a = sc.asks[0]; let up = false;
    if (a) for (let i = 0; i < a.list.length; i++) {
      const q = a.list[i], at = typeof q.at === "function" ? q.at() : q.at;
      if (!at || q.near && Math.hypot(player.pos.x - at.x, player.pos.z - at.z) > q.near) continue;
      up = CBZ.prisonPrompt("story-" + i, "@prisonStoryAct" + i, q.verb, { at: at, key: q.key || KEYS[i], bind: true, sub: q.sub, group: "story", row: i, d2: 0.3, noReach: true, quote: q.verb.charAt(0) === '"' }) || up;
    }
    if (sc.skip && !sc.skipping && sc.t > 0.6) {
      _glass.left = Math.round(window.innerWidth / 2 - 44); _glass.bottom = 46;
      CBZ.prisonPrompt("story-skip", "@prisonStorySkip", "Skip", { glass: _glass, at: player.pos, key: "x", bind: true, group: "story", d2: up ? 40 : 1, noReach: true });
    }
  }

  // black, and back
  const fade = { k: 0, want: 0, r: 2 };
  function paint() { if (fadeEl) fadeEl.style.opacity = fade.k <= 0 ? "0" : fade.k.toFixed(2); }
  S.fade = function (v, secs) { fade.want = v; if (!(secs > 0)) { fade.k = v; paint(); } else fade.r = 1 / secs; };
  S.black = function () { return Math.abs(fade.k - fade.want) < 0.01; };      // (the fade is done, whichever way it was going)
  S.dark = function () { return fade.k > 0.98; };

  /* THE LENS. Where there is no room behind him (a bench on a bus) it is his
     own eyes, on his own head, looking where he looks: CBZ.cineCam's rigid
     channel, the one scripted camera systems/camera.js gives way to. */
  let eyes = false, eyeYaw = 0; const _e = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  function lens() {
    const ch = CBZ.playerChar, c = CBZ.cam, n = ch.neck || ch.group;
    // (the eyes go round with the look: fixed to his chest, his own ears came into view)
    n.getWorldPosition(_e.pos); _e.pos.y += 0.13; _e.pos.x -= Math.sin(c.yaw) * 0.14; _e.pos.z -= Math.cos(c.yaw) * 0.14;
    const p = Math.max(-1.1, Math.min(1.25, c.pitch - 0.16)), cp = Math.cos(p);
    _e.look.set(_e.pos.x - Math.sin(c.yaw) * cp, _e.pos.y - Math.sin(p), _e.pos.z - Math.cos(c.yaw) * cp);
    return _e;
  }
  lens.keepBody = true;                   // (he is still on the bench he sits on)
  function eye(on) {
    if (!!on === eyes) return; eyes = !!on;
    const c = CBZ.cineCam || (CBZ.cineCam = { active: false, x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, snap: false });
    if (on) { c.active = true; c.snap = true; c.rigid = lens; eyeYaw = CBZ.playerChar.group.rotation.y; CBZ.cam.yaw = eyeYaw + PI; CBZ.cam.pitch = 0.16; }
    else if (c.rigid === lens) { c.active = false; c.rigid = null; }
  }
  S.eye = eye;
  // ...or a place somebody else is looking from (the camera on its post). null gives it back
  let shotOn = null;
  S.view = function (pos, look) {
    const c = CBZ.cineCam || (CBZ.cineCam = { active: false, x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, snap: false });
    if (pos) { eye(false); shotOn = { pos: new THREE.Vector3(pos[0], pos[1], pos[2]), look: new THREE.Vector3(look[0], look[1], look[2]) }; c.active = true; c.snap = true; c.rigid = shotLens; }
    else if (shotOn) { shotOn = null; if (c.rigid === shotLens) { c.active = false; c.rigid = null; } }
  };
  function shotLens() { return shotOn; }
  shotLens.keepBody = true;
  // turn the view toward a thing, once, gently: his own hand on it wins
  let aim = null;
  S.aim = function (yaw, pitch, secs) { aim = { yaw: yaw, pitch: pitch, t: secs || 1.1, last: null }; };
  function aiming(dt) {
    const c = CBZ.cam; if (!c) return;
    if (eyes) { const b = CBZ.playerChar.group.rotation.y, d = wrap(b - eyeYaw); eyeYaw = b; c.yaw += d; if (aim && aim.last != null) aim.last += d; }
    if (!aim) return;
    if (aim.last != null && Math.abs(wrap(c.yaw - aim.last)) > 0.004) { aim = null; return; }
    c.yaw += wrap(aim.yaw - c.yaw) * (1 - Math.exp(-4.5 * dt)); if (aim.pitch != null) c.pitch = damp(c.pitch, aim.pitch, 4, dt);
    aim.last = c.yaw; if ((aim.t -= dt) <= 0) aim = null;
  }

  // IN CHAINS: hands at the belly, a short step (systems/cuffedplayer.js reads it)
  S.chain = function (on) {
    const C = CBZ.cuffedPlayer, ch = CBZ.playerChar; if (!C) return;
    C.chains = !!on;
    if (on) me.pose = "custChained"; else if (me.pose === "custChained") me.pose = null;
    if (CBZ.custodyIrons) { if (on) CBZ.custodyIrons.on(ch); else CBZ.custodyIrons.off(ch); }
    if (!on && ch && ch.pose === "custChained") ch.pose = null;
  };

  // his feet, on the floor of his own cell
  S.home = function () {
    if (!(CBZ.prisonLandInCell && CBZ.prisonLandInCell())) {
      player.pos.copy(CBZ.SPAWN); player.vy = 0; if (CBZ.bodyTeleported) CBZ.bodyTeleported(player); CBZ.playerChar.group.position.copy(player.pos);
    }
    if (me.m) CBZ.moves.reset(me.m, player.pos);
  };
  S.put = function (x, z, yaw, y) {
    player.pos.set(x, y || 0, z); player.vy = 0; if (CBZ.bodyTeleported) CBZ.bodyTeleported(player);
    CBZ.playerChar.group.position.copy(player.pos); CBZ.playerChar.group.rotation.set(0, yaw, 0);
    me.y = y || 0; me.want = yaw; me.path.length = 0; me.gs = 0;
    if (me.m) { CBZ.moves.reset(me.m, player.pos); me.m.yaw = yaw; }
    if (CBZ.cam) { CBZ.cam.yaw = yaw + PI; CBZ.cam.pitch = CBZ.CAM_DEFAULT_PITCH || 0.28; }
  };
  S.dress = function (id) { S.wear = id || null; if (CBZ.playerChar) CBZ.playerChar._prisonOutfitKey = null; if (CBZ.prisonOutfitSyncNow) CBZ.prisonOutfitSyncNow(); };
  S.near = function (x, z, r) { const p = player.pos; return (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < r * r; };
  S.sfx = function (name, at, o) { if (CBZ.worldSfx) CBZ.worldSfx(name, at.x, at.z, Object.assign({ ref: 6, volume: 0.7 }, o || {})); };

  // an officer of this prison who can be spared: awake, on his feet, not on somebody
  S.spare = function (gd) {
    return !!(gd && gd.group && gd.kind !== "warden" && !gd.dead && !(gd.ko > 0) && !gd.tied && !gd.asleep && !gd._escort && !(gd.hunt > 0) && !(gd.investigate && gd.investigate.t > 0));
  };
  // the nearest of them; clear: on this floor, with nothing between him and there, so he can walk it
  S.officer = function (x, z, r, clear) {
    let best = null, bd = (r || 60) * (r || 60);
    for (const gd of CBZ.guards || []) {
      if (!S.spare(gd) || gd.group.visible === false) continue;
      const dx = gd.group.position.x - x, dz = gd.group.position.z - z, d = dx * dx + dz * dz;
      if (d < bd && !(clear && (Math.abs(gd.group.position.y - player.pos.y) > 1.2 || CBZ.wallBetween && CBZ.wallBetween(gd.group.position.x, gd.group.position.z, x, z, player.pos.y + 0.9)))) { bd = d; best = gd; }
    }
    return best;
  };

  /* SOMETHING TRUE. What a man who has been here a while would tell you, read
     off this prison as it stands this minute (who is on the gate, who takes
     money, when the lights go), each thing once. Never a rumor: if it stops
     being true nobody says it. */
  const HOURS = ["midnight", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "noon"];
  S.hourWord = function (h) { h = Math.floor(((h % 24) + 24) % 24); return h > 12 ? HOURS[h - 12] : HOURS[h]; };
  S.block = function (id, d) { const T = CBZ.prisonTier && CBZ.prisonTier.tier && CBZ.prisonTier.tier(), b = T && T.blocks && T.blocks[id]; return b && isFinite(b.from) ? b.from : d; };
  S.fact = function (only) {
    const told = S.rec.told || (S.rec.told = {}), out = [], G = CBZ.guards || [], inv = g.inventory || {};
    const add = function (k, line) { if (line && !told[k] && (!only || only.indexOf(k) >= 0)) out.push([k, line]); };
    const post = function (p) { for (const gd of G) if (gd && gd.post === p && !gd.dead && S.nameOf(gd)) return gd; return null; };
    const gate = post("gate"); if (gate && !inv["Gate Key"]) add("gate", S.nameOf(gate) + " works the gate. The gate key is on his belt, nobody else's.");
    for (const gd of G) if (gd && gd.corrupt && !gd.dead && S.nameOf(gd)) { add("money", S.nameOf(gd) + " takes money. Ask him nicely, with smokes in your hand."); break; }
    add("lights", "Lights go at " + S.hourWord(S.block("night", 22)) + " and come back at " + S.hourWord(S.block("wake", 5)) + ". That's your quiet.");
    if (post("segregation") && !inv["Cell Key"]) add("cells", "The officer on the seg range carries cell keys. Same ring opens yours.");
    if (post("corridor") && !inv["Corridor Key"]) add("grilles", "One corridor key opens every grille in this place. The corridor officers carry it.");
    if (!inv["Contraband Map"] && !inv["Map"]) add("map", "Last cell in seg, south side, stands open. Somebody left a map on the bunk.");
    if (!inv["Gun-Room Key"]) add("cage", "The warden locks the gun-room key in his safe when he sleeps.");
    if (!out.length) return "";
    const f = out[Math.floor(Math.random() * out.length)]; told[f[0]] = 1;
    return f[1];
  };

  /* THE CALENDAR. Hours since the world began, counted from six in the morning
     as core/daynight.js counts its days, so a sentence can be served across a
     midnight; and what the prison calls the day. */
  S.hours = function () { const h = CBZ.prisonSchedule ? CBZ.prisonSchedule.hour() : 12; return (CBZ.dayCount ? CBZ.dayCount() | 0 : 0) * 24 + ((h - 6) % 24 + 24) % 24; };
  S.at = function (day, hour) { return day * 24 + hour - 6; };                   // that hour of that day
  S.next = function (hour, from) { const t = from == null ? S.hours() : from, b = Math.floor(t / 24) * 24 + ((hour - 6) % 24 + 24) % 24; return b > t + 1e-3 ? b : b + 24; };
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  S.weekday = function (t) { return DAYS[((Math.floor((t + 6) / 24) % 7) + 7) % 7]; };
  S.clock = function (t) { const h = Math.floor((t + 6) % 24); return S.hourWord(h) + (h === 0 || h === 12 ? "" : h < 12 ? " in the morning" : h < 18 ? " in the afternoon" : " at night"); };
  // the clock on to that hour (nobody sees it go: he is asleep, or it is dark)
  S.skipTo = function (t) { if (t - S.hours() > 0.03 && CBZ.dayJump) CBZ.dayJump((t + 6) % 24); };

  /* SOMEBODY WALKING HIM. shadow: an officer a pace and a half behind his
     shoulder. walkTo: he walks there himself; if he stands about or wanders off
     (area(x, z) is where he may be) the officer has a word, and in the end
     takes him the rest of the way. also(dt) = whatever else goes on meanwhile. */
  S.shadow = function (o, back, side) {
    const p = player.pos, y = CBZ.playerChar.group.rotation.y, x = p.x - Math.sin(y) * back + Math.cos(y) * side, z = p.z - Math.cos(y) * back - Math.sin(y) * side;
    if (Math.hypot(o.pos.x - x, o.pos.z - z) > 0.7) o.go([[x, z]], 1.9); else if (!o.path.length) o.face(player);
    o.look = player;
  };
  S.walkTo = function* (spot, r, o1, words, area, also) {
    let t = 0, said = 0, out = 0;
    me.free();
    yield function (dt) {
      t += dt;
      if (also) also(dt);
      S.shadow(o1, 1.7, 0.7);
      const moving = player.speed > 0.4, there = S.near(spot[0], spot[1], r);
      if (area && !area(player.pos.x, player.pos.z)) out += dt; else out = Math.max(0, out - dt * 2);
      if (!there && said < 3 && (t > 7 + said * 6 && !moving || out > 0.8 + said * 1.2)) { o1.say(words[Math.min(said, words.length - 1)]); said++; }
      return there || t > 34 || out > 4.5;
    };
    if (S.near(spot[0], spot[1], r)) return;
    o1.say("Come on. This way."); me.take().go([spot], 1.5);
    yield [function (dt) { if (also) also(dt); return me.at(); }, 14];
  };

  /* INTO THE HEARING ROOM BY ITS DOOR, AND DOWN ON THE STOOL. He walks in and
     sits by himself; if he hangs about outside he is brought in, through the
     doorway (he used to be sent straight at the stool, into the wall). */
  S.toStool = function* (H, stool, o, words, also) {
    const p = player.pos, inside = function () { return p.x > H.x0 && p.x < H.x1 && p.z > H.z0 && p.z < H.z1 - 0.3; };
    const wait = function (done, nag, most) { let t = 0; return function (dt) { t += dt; if (also) also(dt); S.shadow(o, 1.6, 0.65); if (t > nag && t - dt <= nag && !done()) o.say(words[0]); return done() || t > most; }; };
    me.free(); yield wait(inside, 7, 14);
    if (!inside()) {
      o.say("Come on. This way."); me.take().go([[H.dx, H.z1 + 1.1], [H.dx, H.z1 - 1.2]], 1.4); yield [me.at, 10];
      if (!inside()) { S.fade(1, 0.4); yield S.black; me.take(); S.put(H.dx, H.z1 - 1.2, PI, 0); S.fade(0, 0.5); }
      me.free();
    }
    const sit = S.ask({ verb: "Sit down", at: { x: stool.x, y: 0.6, z: stool.z }, near: 1.9 });
    yield wait(sit, 8, 15); S.unask();
    me.take().go([[stool.x - 0.8, stool.z + 0.1], [stool.x - 0.55, stool.z - 0.6]], 1.0); yield [me.at, 7];
    const by = { x: stool.x, z: stool.z - 0.55 };
    me.sit({ x: stool.x, y: 0, z: stool.z, face: PI, kind: "stool", cushion: stool.cushion, floorBelow: 0, entry: by, exit: by }); me.ch.sitPose = "custLap"; me.ch._custHead = 0;
    yield [function () { return !me.busy(); }, 5]; S.eye(true);
  };

  // both hands, top to bottom (secs), and him back on his feet after it
  S.standUp = function (o) { o.ch.crouch = false; o.ch._custPat = null; o.pose = null; };
  S.pat = function* (o, ch, on, secs) {
    const P = o.ch._custPat = { who: ch, k: 0 }; o.pose = "custPat"; let rub = 0;
    yield function (dt) {
      P.k = Math.min(1, P.k + dt / (secs || 4.6)); if ((rub -= dt) <= 0) { rub = 0.55; S.sfx("cloth", o.pos, { ref: 3, volume: 0.35, gap: 0.3 }); }
      if (on) on(P.k); return P.k >= 1 || o.gone;
    };
  };
  // to the mouth of his own cell, on the walkway outside it: out = metres off
  // the door, side = metres along the walkway. { x, z, yaw } looking in
  S.mouth = function (out, side) {
    const cb = CBZ.cellblock, c = cb && cb.playerCell; if (!c) return null;
    const dx = c.dx || 0, dz = c.dz || 0;
    return { x: c.doorX + dx * out - dz * (side || 0), z: c.doorZ + dz * out + dx * (side || 0), y: c.fy || 0, yaw: Math.atan2(-dx, -dz), cell: c };
  };
  S.inCell = function () {
    const cb = CBZ.cellblock, c = cb && cb.playerCell, p = player.pos;
    return !!(c && Math.hypot(p.x - c.x, p.z - c.z) < 2.3 && Math.abs(p.y - (c.fy || 0)) < 1);
  };
  // where a man stands to reach something lying on his own bunk (q): on the
  // room's side of it, level with the thing. nx, nz = off the bed toward him
  S.bedside = function (q) {
    const cb = CBZ.cellblock, c = cb && cb.playerCell, b = c && c.bunk; if (!b) return null;
    const z = b.along === "z", s = (z ? c.x - b.x : c.z - b.z) < 0 ? -1 : 1, o = (b.latOut || 0.56) + 0.40;
    return { x: z ? b.x + s * o : q.x, z: z ? q.z : b.z + s * o, yaw: z ? -s * PI / 2 : s > 0 ? PI : 0, nx: z ? s : 0, nz: z ? 0 : s };
  };
  // out of his arms and down onto something, his hands on it all the way
  S.setDown = function* (o, x, y, z, ry, nx, nz) {
    const p0 = o.position.clone(), q0 = o.quaternion.clone(), p1 = new THREE.Vector3(x, y, z), q1 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry || 0), at = me.ch._custAt = { x: 0, y: 0, z: 0, fx: -nx, fz: -nz };
    let k = 0; me.hold = null; me.ch._custSign = null; me.pose = "custCounter";
    yield function (dt) {
      k = Math.min(1, k + dt / 0.75); const u = k * k * (3 - 2 * k);
      o.position.lerpVectors(p0, p1, u); o.quaternion.slerpQuaternions(q0, q1, u); o.visible = true;
      at.x = o.position.x + nx * 0.2; at.y = o.position.y + 0.10; at.z = o.position.z + nz * 0.2; return k >= 1;
    };
    yield 0.25; me.pose = null;
  };
  // what "Skip" does from here on (null: there is nothing to skip to)
  S.skipping = function (fn) { if (sc) { sc.skip = fn || null; if (!fn && CBZ.prisonPromptClear) CBZ.prisonPromptClear("story-skip"); } };

  // his walk in chains, before physics takes his step; the scene and the cast after it
  CBZ.onUpdate(9.6, function () {
    const C = CBZ.cuffedPlayer; if (!C || !C.chains) return;
    if (!sc) { S.chain(false); return; }
  });
  CBZ.onUpdate(9.61, function () { if (sc && !me.mine && me.pose && CBZ.playerChar) CBZ.playerChar.pose = me.pose; });   // (walking himself, his hands still have what they have)
  CBZ.onUpdate(31.2, function (dt) {
    if (!sc) return;
    if (dt > 0.1) dt = 0.1;
    run(dt); if (!sc) return;
    if (CBZ.prisonIntake) CBZ.prisonIntake.bus.tick(dt, g.elapsed || 0);
    for (let i = live.length - 1; i >= 0; i--) body(live[i], dt);
    body(me, dt); aiming(dt);
  });
  // what they carry goes last, after every hand is where it will be drawn
  CBZ.onUpdate(41.6, function (dt) { if (!sc) return; for (let i = 0; i < live.length; i++) if (live[i].hold) carried(live[i], dt); if (me.hold) carried(me, dt); });
  CBZ.onAlways(42.9, function (dt) {
    if (fade.k !== fade.want) { const v = (dt || 0.016) * fade.r; fade.k = fade.k < fade.want ? Math.min(fade.want, fade.k + v) : Math.max(fade.want, fade.k - v); paint(); }
    if (sc && (g.mode !== "escape" || g.state !== "playing" && g.state !== "paused")) { S.fade(0, 0); end(); }
  });

  /* A NEW RUN. systems/state.js calls begin() once the world is reset, where it
     would start its look round the prison: true, and the run opens on a scene
     of this file's instead. A man shipped here from another prison keeps his
     record; anybody else is new. */
  S.resets = [];
  S.begin = function () {
    if (sc) end();
    S.fade(0, 0); S.wear = null;
    if (CBZ.prisonIntake) CBZ.prisonIntake.reset();
    const moved = g._storyCarry || null; g._storyCarry = null;
    S.rec = moved || S.newRec();
    for (const f of S.resets) { try { f(!!moved); } catch (e) { console.error("[prisonstory] reset", e); } }
    return !!(S.opening && S.plain() && S.opening(!!moved));
  };
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { if (sc) end(); for (const k in pool) delete pool[k]; });
})();
