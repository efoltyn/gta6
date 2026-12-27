/* ============================================================
   modes/gungame_match.js: THE MATCH AROUND THE FIGHT, Gun Game.

   modes/gungame.js owns the rules (rungs, deaths, spawns). This file owns what
   a match is like from the outside of a fight:

     THE START     everybody stands where he came in, the pistol comes up and
                   is made ready, three lights go on one by one, the horn. Until
                   the horn nobody moves and nothing fires.
     THE REPLAY    die, and after the fall you stand at the shoulder of the man
                   who did it and see the last second and a half the way he had
                   it: where he was, what he could see of you, the round. It is
                   the real thing played again (every body's joints are kept for
                   three seconds), on the real people, and only for the picture:
                   the match goes on underneath. Any press ends it.
     THE FISTS     somebody has climbed to the last rung. A siren, the lamps of
                   the shed go to amber, and a heart: it beats for whoever is
                   near him, faster the closer the nearest man who can stop him.
     THE END       the last blow, and the same blow again from the side, slow.
                   Then the winner is on his feet with the others round him, whole
                   again (how they stand is modes/gungame_poses.js): he has his
                   fist up, they clap, or do not. Then the table, and the vote on where
                   the next one is. The bots vote too, for the place they did
                   best at, and not for the one they have just had. When the time
                   is up it starts.

   CBZ.ggMatch: { state(), shot(by, from, to), skip(), vote(card, win), lens() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, G = CBZ && CBZ.gungame;
  if (!CBZ || !THREE || !G || !G.on) return;
  const g = CBZ.game;
  const live = () => g.mode === "gungame" && !!G.match;

  // ---- the page: three lights, the name at the end -------------------------------
  const hud = document.getElementById("ggHud") || document.getElementById("hud");
  const mk = function (tag, cls, p) { const e = document.createElement(tag); e.className = cls; if (p) p.appendChild(e); return e; };
  const lights = hud ? mk("div", "gg-lights", hud) : null, bulbs = [];
  if (lights) for (let i = 0; i < 3; i++) bulbs.push(mk("i", "", lights));
  const nameEl = mk("div", "gg-champ", document.body);
  const cls = (n, on) => document.body.classList.toggle(n, !!on);

  // ===========================================================================
  //  THE START
  // ===========================================================================
  const HOLD = 3.3;
  let beat = -1, goT = 0, finalist = null, heart = 0, sirenN = 0, sirenT = 0, amberT = 0;
  G.on("matchstart", function () {
    finaleEnd(); replayEnd(); tape.n = 0; tape.head = 0; shots.length = 0;
    finalist = null; sirenN = 0; amber(false); beat = -1; goT = 0;
    if (CBZ.CONFIG.GUNGAME_COUNT === false) return;
    G.match.hold = HOLD;
  });
  function startTick(dt) {
    const M = G.match;
    if (!(M.hold > 0)) { if (goT > 0) { goT -= dt; if (goT <= 0 && lights) lights.className = "gg-lights"; } return; }
    M.hold = Math.max(0, M.hold - dt);
    CBZ.player.stun = Math.max(CBZ.player.stun || 0, 0.12);        // no steps, no shots: he may look round
    G.spawnProtectT = 2;
    const b = Math.floor((HOLD - M.hold - 0.3) / 1);
    if (b !== beat && b >= 0 && b < 3) {
      beat = b;
      if (lights) { lights.className = "gg-lights on"; bulbs.forEach((e, i) => e.classList.toggle("lit", i <= b)); }
      if (CBZ.sfx) CBZ.sfx("blip", { pitch: 0.72, volume: 0.8 });
      if (b === 0 && CBZ.fpsReady) CBZ.fpsReady();
    }
    if (M.hold <= 0) {
      CBZ.player.stun = 0; goT = 0.6;
      if (lights) lights.className = "gg-lights on go";
      if (CBZ.sfx) { CBZ.sfx("horn", { volume: 0.9 }); CBZ.sfx("blip", { pitch: 1.44, volume: 0.9 }); }
      for (const q of G.bots) q.fireCD = Math.max(q.fireCD || 0, 0.4 + Math.random() * 0.6);
    }
  }

  // ===========================================================================
  //  THE TAPE: every body's joints, thirty times a second, for three seconds
  // ===========================================================================
  const CAP = 96, RIGS = 12, NODES = 44, W = 6, HZ = 30;
  const tape = { n: 0, head: 0, t: new Float64Array(CAP), v: null, vis: new Uint8Array(CAP * RIGS), rigs: [], clock: 0, acc: 0 };
  const shots = [];                                                // {t, i, gun, x0,y0,z0, x1,y1,z1}
  // the joints and the two hands; not what hangs in the hands (a gun is swapped at every rung)
  function nodesOf(ch) {
    const out = [], S = ch.sockets || {}, P = ch.parts || {}, stop = [S.leftHand, S.rightHand, S.weapon, S.thirdPersonWeapon];
    const hand = (k) => P[k] && P[k].userData && P[k].userData.cap, hl = hand("la"), hr = hand("ra");
    (function walk(o) {
      if (out.length >= NODES || stop.indexOf(o) >= 0) return;
      if (!o.isMesh || o.children.length || o === ch.group || o === hl || o === hr) out.push(o);
      for (const c of o.children) walk(c);
    })(ch.group);
    return out;
  }
  function rig(i, ch) {
    let r = tape.rigs[i];
    if (!r) r = tape.rigs[i] = { ch: null, nodes: [], keep: new Float32Array(NODES * W), keepVis: true, since: 0, put: false };
    if (r.ch !== ch) { r.ch = ch; r.nodes = nodesOf(ch); r.since = tape.clock; }   // (a new body: what came before was another's)
    return r;
  }
  const slot = (i) => (i === 0 ? CBZ.playerChar : G.bots[i - 1] && G.bots[i - 1].char);
  const slotOf = (who) => (who === "player" || who && who.isPlayer ? 0 : who ? G.bots.indexOf(who) + 1 || -1 : -1);
  function record(dt) {
    tape.clock += dt; tape.acc += dt;
    if (tape.acc < 1 / HZ) return; tape.acc = Math.min(tape.acc - 1 / HZ, 1 / HZ);
    if (!tape.v) tape.v = new Float32Array(CAP * RIGS * NODES * W);
    const f = tape.head; tape.head = (tape.head + 1) % CAP; tape.n = Math.min(CAP, tape.n + 1); tape.t[f] = tape.clock;
    for (let i = 0; i < RIGS; i++) {
      const ch = slot(i); if (!ch || !ch.group) { tape.vis[f * RIGS + i] = 0; continue; }
      const r = rig(i, ch); let k = (f * RIGS + i) * NODES * W;
      tape.vis[f * RIGS + i] = i === 0 || ch.group.visible && ch.group.parent ? 1 : 0;
      for (const o of r.nodes) { const p = o.position, e = o.rotation; tape.v[k++] = p.x; tape.v[k++] = p.y; tape.v[k++] = p.z; tape.v[k++] = e.x; tape.v[k++] = e.y; tape.v[k++] = e.z; }
    }
  }
  function shot(by, from, to) {
    const i = R ? -1 : slotOf(by); if (i < 0) return;
    shots.push({ t: tape.clock, i, gun: i ? by.weapon : null, x0: from.x, y0: from.y, z0: from.z, x1: to.x, y1: to.y, z1: to.z }); if (shots.length > 40) shots.shift();
  }

  // ===========================================================================
  //  THE LENS: worked out before the bodies are drawn into their pools (96), put
  //  there once more after everything else that likes to move a camera
  // ===========================================================================
  const lens = { on: false, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 52 };
  function aim(pos, look, fov) { lens.on = true; lens.pos.copy(pos); lens.look.copy(look); lens.fov = fov; point(); }
  function point() {
    const cam = CBZ.camera; cam.position.copy(lens.pos); cam.up.set(0, 1, 0); cam.lookAt(lens.look);
    if (Math.abs(cam.fov - lens.fov) > 0.01) { cam.fov = lens.fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
  }
  function clearTo(ax, ay, az, bx, by, bz) {                      // how much of the way from a to b is open, 0..1
    const h = { t: 1 }; return CBZ.rayColliders(ax, ay, az, bx - ax, by - ay, bz - az, 1, h, null) ? Math.max(0, h.t - 0.06) : 1;
  }

  // ===========================================================================
  //  THE REPLAY: `k` did it, `v` had it done to him, at tape time `at`
  // ===========================================================================
  const BEFORE = 1.45, AFTER = 0.34, SLOW = 0.42, FALL = 0.95;      // s of tape before the death, after it; the end of it slow; how long the fall is seen first
  let R = null, deadT = -1, deadAt = 0, deadBy = null;
  G.on("death", function () {
    const k = G.killer && G.killer.bot; deadT = 0; deadAt = tape.clock; deadBy = G.lastFall;
    if (!k || CBZ.CONFIG.GUNGAME_REPLAY === false) return;
    G.respawnT = FALL + (BEFORE - 0.12) + (AFTER + 0.12) / SLOW + 0.05;
  });
  G.on("respawn", function () { replayEnd(); deadT = -1; });
  const fr = { a: 0, b: 0, k: 0 };
  function frameAt(t) {                                            // the two frames round clock t, and how far between
    let a = -1, b = -1;
    for (let i = 0; i < tape.n; i++) { const f = (tape.head - 1 - i + CAP * 2) % CAP; if (tape.t[f] <= t) { a = f; break; } b = f; }
    if (a < 0) a = b; if (b < 0) b = a;
    fr.a = a; fr.b = b; fr.k = a === b ? 0 : Math.min(1, (t - tape.t[a]) / Math.max(1e-4, tape.t[b] - tape.t[a]));
  }
  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();

  /* THE GUN HE HAD THEN. Whoever wins an exchange has the next rung's gun in his
     hand before the picture is shown, and whoever lost it has none. For the
     picture both hold the one they had: a model of its own in the socket, the
     real one hidden beside it. Kept for next time, one per man in the picture. */
  const models = {};
  function gunFor(i, id, role, until) {
    const ch = slot(i), S = ch && ch.sockets, at = S && (S.thirdPersonWeapon || S.weapon || S.rightHand); if (!at) return null;
    let prop = null;
    if (id && CBZ.buildActorWeapon) try { prop = models[role + id] || (models[role + id] = CBZ.buildActorWeapon(id)); prop.visible = false; at.add(prop); } catch (e) { prop = null; }
    return { i, ch, at, prop, until, seen: [] };
  }
  const QS = [], PS = []; for (let i = 0; i < NODES; i++) { QS.push(new THREE.Quaternion()); PS.push(new THREE.Vector3()); }
  function holdGuns(on) {
    for (const h of R.guns) {
      if (!h) continue;
      if (!on) { for (const s of h.seen) s.o.visible = s.v; h.seen.length = 0; continue; }
      for (const o of h.at.children) { h.seen.push({ o, v: o.visible }); o.visible = false; }
      const r = tape.rigs[h.i], H = CBZ.gunHold; if (!h.prop || R.t > h.until || !r || !r.put) continue;
      h.prop.visible = true; if (!H || !H.ready) continue;
      if (h.i) { H.ready(h.ch, h.prop, false); continue; }         // (his arms are on the tape: only the grip into the hand)
      // yours are not: in first person nobody poses them. Up on the gun until you are hit, then they are the fall's
      const k = Math.max(0, Math.min(1, 1 - (R.t - R.at) / 0.12)), N = r.nodes; if (k <= 0) continue;
      if (k < 1) for (let n = 0; n < N.length; n++) { QS[n].copy(N[n].quaternion); PS[n].copy(N[n].position); }
      H.ready(h.ch, h.prop, true);
      if (k < 1) for (let n = 0; n < N.length; n++) { N[n].quaternion.slerp(QS[n], 1 - k); N[n].position.lerp(PS[n], 1 - k); }
    }
  }
  function replayStart(o) {                                         // {k, v, at, before, after, side, gunK, gunV}
    if (!(o.k >= 0) || !(o.v >= 0) || o.k === o.v || !tape.n || !slot(o.k) || !slot(o.v)) return false;
    const from = o.at - o.before; if (tape.t[(tape.head - tape.n + CAP) % CAP] > o.at - 0.2) return false;   // (nothing kept of it)
    R = Object.assign({ t: from, from, to: o.at + o.after, on: false, cam: false, hit: false, guns: null, pos: new THREE.Vector3(), look: new THREE.Vector3(), way: 0, ck: slot(o.k), cv: slot(o.v) }, o);
    R.guns = [gunFor(o.k, o.gunK, "k", 1e9), gunFor(o.v, o.gunV, "v", o.at + 0.1)];
    if (CBZ.fpsApplyView) CBZ.fpsApplyView(false);
    cls("gg-replay", true); return true;
  }
  function replayEnd() {
    if (!R) return; put(false);
    for (const h of R.guns) if (h && h.prop) { h.prop.visible = false; if (h.prop.parent) h.prop.parent.remove(h.prop); }
    // the hands back on what they hold now
    for (const i of [R.k, R.v]) { const b = i > 0 ? G.bots[i - 1] : null; if (b && !b.dead && b.armed && CBZ.syncActorWeapon) CBZ.syncActorWeapon(b); else if (slot(i) && slot(i).setHandPose) slot(i).setHandPose("r", "relaxed"); }
    if (CBZ.playerChar) CBZ.playerChar._aimHold = 0;
    R = null; lens.on = false; cls("gg-replay", false);
  }
  function skip() {
    if (F) { if (F.phase === 1) replayEnd(); else if (F.phase === 2 && F.s > 1.4) F.s = Math.max(F.s, SHOW); return; }
    if (R && R.t > R.from + 0.25) G.respawnT = Math.min(G.respawnT, 0.01);
  }
  addEventListener("pointerdown", function () { if (R || F) skip(); }, { passive: true });
  const near = (a, b) => (Math.abs(b - a) > 1.2 ? b : a);         // an angle that jumped is a new pose, not a spin
  /* on: the people are put where they were for the picture; off: back where
     they are. Run round the draw, never across a tick. */
  function put(on) {
    if (!R || R.on === on) return; R.on = on;
    if (!on) holdGuns(false);
    for (let i = 0; i < RIGS; i++) {
      const r = tape.rigs[i]; if (!r || !r.ch) continue;
      const N = r.nodes, S = r.keep, V = tape.v;
      if (on) {
        if (r.ch !== slot(i)) continue;
        r.put = true; r.keepVis = r.ch.group.visible; r.ch.group.visible = !!tape.vis[fr.a * RIGS + i] && tape.t[fr.a] >= r.since;
        let ka = (fr.a * RIGS + i) * NODES * W, kb = (fr.b * RIGS + i) * NODES * W, s = 0; const k = fr.k;
        for (const o of N) {
          const p = o.position, e = o.rotation; S[s++] = p.x; S[s++] = p.y; S[s++] = p.z; S[s++] = e.x; S[s++] = e.y; S[s++] = e.z;
          if (!r.ch.group.visible) { ka += W; kb += W; continue; }
          p.set(V[ka] + (V[kb] - V[ka]) * k, V[ka + 1] + (V[kb + 1] - V[ka + 1]) * k, V[ka + 2] + (V[kb + 2] - V[ka + 2]) * k);
          const x = near(V[ka + 3], V[kb + 3]), y = near(V[ka + 4], V[kb + 4]), z = near(V[ka + 5], V[kb + 5]);
          e.set(x + (V[kb + 3] - x) * k, y + (V[kb + 4] - y) * k, z + (V[kb + 5] - z) * k); ka += W; kb += W;
        }
        r.ch.group.updateMatrixWorld(true);
      } else if (r.put) {
        r.put = false; r.ch.group.visible = r.keepVis; let s = 0;
        for (const o of N) { o.position.set(S[s], S[s + 1], S[s + 2]); o.rotation.set(S[s + 3], S[s + 4], S[s + 5]); s += W; }
        r.ch.group.updateMatrixWorld(true);
      }
    }
    if (on) holdGuns(true);
  }
  function headOf(i, out) {
    const ch = slot(i), h = ch && (ch.head || ch.neck);
    if (h && h.getWorldPosition) return h.getWorldPosition(out);
    return out.set(ch.group.position.x, ch.group.position.y + 1.6, ch.group.position.z);
  }
  function replayDraw(dt) {
    // (one of the two has a new body: the man on the tape is not there to be put back)
    if (slot(R.k) !== R.ck || slot(R.v) !== R.cv || tape.rigs[R.k].ch !== R.ck) { replayEnd(); return; }
    const last = R.t; R.t = Math.min(R.to, R.t + dt * (R.t > R.at - R.slow ? SLOW : 1));
    put(false); frameAt(R.t); put(true);
    for (const s of shots) if ((s.i === R.k || s.i === R.v) && s.t > last && s.t <= R.t) {
      const L = Math.hypot(s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0) || 1;
      if (CBZ.tracerStreak) CBZ.tracerStreak(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { color: 0xffd9a0, life: 0.12, width: 0.02, ball: false });
      _p.set(s.x0, s.y0, s.z0); _q.set((s.x1 - s.x0) / L, (s.y1 - s.y0) / L, (s.z1 - s.z0) / L); if (CBZ.muzzleFlash) CBZ.muzzleFlash(_p, { scale: 0.7, dir: _q, life: 0.07 });
      if (CBZ.gunVoice && s.gun) CBZ.gunVoice(s.gun, 3);
    }
    if (!R.hit && R.t >= R.at) { R.hit = true; if (CBZ.sfx && !R.gunK) { CBZ.sfx("punch", { pitch: 0.72, volume: 0.9 }); CBZ.sfx("thud", { pitch: 0.6, volume: 0.8 }); } }
    headOf(R.k, _p); headOf(R.v, _q);
    let dx = _q.x - _p.x, dz = _q.z - _p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    let fov;
    if (R.side) {                                                   // the last blow: both of them, from the side that is open
      const mx = (_p.x + _q.x) / 2, my = Math.max(_p.y, _q.y) - 0.35, mz = (_p.z + _q.z) / 2, back = Math.max(2.3, Math.min(6, d * 0.75 + 1.9)) - 0.35 * Math.min(1, (R.t - R.from) / (R.to - R.from));
      if (!R.way) R.way = clearTo(mx, my, mz, mx - dz * back, my + 0.3, mz + dx * back) >= clearTo(mx, my, mz, mx + dz * back, my + 0.3, mz - dx * back) ? 1 : -1;
      _c.set(mx - dz * back * R.way - dx * 0.5, my + 0.28, mz + dx * back * R.way - dz * 0.5); _t.set(mx, my, mz); _q.copy(_t); _p.copy(_t); fov = 46;
    } else {                                                        // over his right shoulder, what he saw of you in the middle of it
      _q.y -= 0.28; const back = 1.05, side = 0.46;
      _c.set(_p.x - dx * back - dz * side, _p.y + 0.16, _p.z - dz * back + dx * side);
      fov = Math.max(30, Math.min(56, 2 * Math.atan(3.4 / Math.max(3, d)) * 180 / Math.PI));
    }
    _c.lerpVectors(_p, _c, clearTo(_p.x, _p.y, _p.z, _c.x, _c.y, _c.z));
    if (!R.cam) { R.cam = true; R.pos.copy(_c); R.look.copy(_q); }
    const k = 1 - Math.exp(-(R.side ? 7 : 14) * dt); R.pos.lerp(_c, k); R.look.lerp(_q, k);
    aim(R.pos, R.look, fov);
  }

  // ===========================================================================
  //  THE LAST RUNG
  // ===========================================================================
  G.on("final", function (e) {
    finalist = e && e.you ? "player" : G.bots.find((b) => b.name === (e && e.name)) || null;
    sirenN = 3; sirenT = 0; heart = 0; amber(true);
  });
  G.on("demote", function (e) { if (finalist === "player" && !(e && e.name)) settle(); });
  function settle() { const L = (CBZ.CONFIG.GUNGAME_LADDER || []).length - 1; const o = G.playerRung >= L ? "player" : G.bots.find((b) => b.rung >= L); finalist = o || null; if (!o) amber(false); }
  function amber(on) { const D = CBZ.ggDocks; if (D && D.alert) D.alert(!!on); amberT = on ? 1 : 0; }
  function fistsTick(dt) {
    if (sirenN > 0) { sirenT -= dt; if (sirenT <= 0) { sirenN--; sirenT = 0.95; if (CBZ.sfx) CBZ.sfx("alarm", { volume: 0.75, pitch: 0.82 }); } }
    if (!finalist) return;
    const L = (CBZ.CONFIG.GUNGAME_LADDER || []).length - 1;
    if (finalist === "player" ? G.playerRung < L : finalist.rung < L) { settle(); if (!finalist) return; }
    const you = finalist === "player", P = CBZ.player, f = you ? P : finalist;
    if (you ? P.dead : finalist.dead) return;
    // the nearest man who can stop him, and how near YOU are to any of it
    let d = 1e9; for (const b of G.bots) if (b !== finalist && !b.dead) d = Math.min(d, Math.hypot(b.pos.x - f.pos.x, b.pos.z - f.pos.z));
    const mine = you ? 0 : P.dead ? 99 : Math.hypot(P.pos.x - f.pos.x, P.pos.z - f.pos.z); if (!you) d = Math.min(d, mine);
    if (mine > 34) return;
    heart -= dt; if (heart > 0) return;
    const k = Math.max(0, Math.min(1, 1 - (d - 3) / 34)); heart = 1.15 - 0.72 * k;
    const vol = (0.26 + 0.4 * k) * (1 - mine / 46);
    if (CBZ.sfx) { CBZ.sfx("thud", { pitch: 0.5, volume: vol, force: true }); setTimeout(function () { if (live() && CBZ.sfx) CBZ.sfx("thud", { pitch: 0.42, volume: vol * 0.6, force: true }); }, 150); }
  }

  // ===========================================================================
  //  THE END: the blow, the blow again from the side and slow, the winner
  // ===========================================================================
  let F = null;
  const TAIL = 0.55, SHOW = 5.2;                                  // s of the fall kept for the picture; s the winner is seen before the table
  G.on("matchend", function (e) {
    replayEnd(); sirenN = 0; amber(false);
    F = { phase: 0, t: 0, s: 0, at: tape.clock, win: !!(e && e.win), who: e && e.who || "player", last: G.lastFall || null, cast: [], yaw: 0, shown: false };
    if (CBZ.doSlowmo) CBZ.doSlowmo(0.5);
    remember();
  });
  const actorOf = (w) => (w === "player" ? { char: CBZ.playerChar, pos: CBZ.player.pos } : w);
  function blow() {                                                // the last one again; false when there is nothing of it to show
    const f = F.last; if (!f || CBZ.CONFIG.GUNGAME_REPLAY === false) return false;
    return replayStart({ k: slotOf(f.by), v: slotOf(f.who), at: F.at, before: 1.15, after: TAIL, slow: 0.22, side: true, gunK: f.byGun, gunV: f.gun });
  }
  // where: his own ground if there is room round it, else the nearest that has; the lens on the side open the furthest
  function ground() {
    const w = actorOf(F.who), at = G.roomNear(w.pos.x, w.pos.z, 3), y = at.y + 1.3; let best = -1;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, o = clearTo(at.x, y, at.z, at.x + Math.sin(a) * 6, y + 0.3, at.z + Math.cos(a) * 6); if (o > best + 0.02) { best = o; F.yaw = a; } }
    F.at = at; F.r = Math.max(1.9, Math.min(3.7, best * 6 - 0.3));
  }
  /* WHAT HE MAKES OF IT is how he did. One rung short: hands on his head. Next:
     arms folded, he does not clap. Who was in it claps; who was not is out of
     breath, or sick of it, or has one nod for him. The man who took the last
     blow is bent double whatever his place. */
  function feeling(r, i, N) {
    if (F.last && (r.you ? F.last.who === "player" : F.last.who && F.last.who.name === r.name)) return "ggSpent";
    if (i === 0) return r.rung >= N - 2 ? "ggHead" : "foldarms";
    if (r.rung >= N * 0.45) return "ggClap";
    return ["ggHips", "ggClap", "ggNod", "ggSpent"][i % 4];
  }
  function stage() {
    F.phase = 2; F.s = 0; cls("gg-finale", true);
    if (CBZ.fpsApplyView) CBZ.fpsApplyView(false);
    if (CBZ.clearGore) CBZ.clearGore();
    G.standPlayer(); ground();
    const at = F.at, y = at.y + 1.3;
    place(F.who, at.x, at.y, at.z, F.yaw, "ggWin");
    nameEl.textContent = F.who === "player" ? "" : F.who.name;
    // the others: an arc behind and beside him, nearest first by how they did
    const rows = CBZ.gungameStandings().filter((r) => (r.you ? F.who !== "player" : !F.who.name || r.name !== F.who.name)), N = (CBZ.CONFIG.GUNGAME_LADDER || []).length;
    let n = 0;
    rows.forEach(function (r, i) {
      const who = r.you ? "player" : G.bots.find((b) => b.name === r.name); if (!who) return;
      let spot = null;
      for (; n < 40 && !spot; n++) {
        const ring = Math.floor(n / 8), k = n % 8, s = k % 2 ? -1 : 1, a = F.yaw + s * (1.35 + 0.42 * Math.floor(k / 2)) + ring * 0.2, R0 = 1.9 + ring * 1.05 + (k % 3) * 0.18;
        const x = at.x + Math.sin(a) * R0, z = at.z + Math.cos(a) * R0, c = G.floorIf(x, z); if (c == null || Math.abs(c - at.y) > 0.5) continue;
        if (clearTo(at.x, y, at.z, x, c + 1.3, z) < 0.92) continue;
        spot = { x, y: c, z };
      }
      if (spot) place(who, spot.x, spot.y, spot.z, Math.atan2(at.x - spot.x, at.z - spot.z), feeling(r, i, N));
      else if (who === "player") place(who, at.x - Math.sin(F.yaw) * 1.6, at.y, at.z - Math.cos(F.yaw) * 1.6, F.yaw, "ggSpent");
      else hide(who);
    });
    if (CBZ.corpses) CBZ.corpses.clear("gungame");                 // (they are all on their feet)
    if (CBZ.crowdVoice) CBZ.crowdVoice({ cheer: 0.55, size: Math.max(3, F.cast.length), dist: 4, volume: 0.5 });
  }
  function hide(b) { F.cast.push({ who: b, ch: b.char, hid: true }); b.group.visible = false; }
  function place(who, x, y, z, yaw, pose) {
    if (who === "player") { CBZ.player.vy = 0; hold(x, y, z, yaw); }
    else G.standBot(who, x, y, z, yaw);
    const ch = who === "player" ? CBZ.playerChar : who.char;
    ch._ggPh = (F.cast.length * 0.37) % 1; ch._ggName = null; F.cast.push({ who, ch, x, y, z, yaw, pose });
    if (CBZ.setCharPose) CBZ.setCharPose(ch, pose || null); else ch.pose = pose;
  }
  function hold(x, y, z, yaw) { const g0 = CBZ.playerChar.group; CBZ.player.pos.set(x, y, z); g0.position.set(x, y, z); g0.rotation.set(0, yaw, 0); g0.visible = true; }
  function finaleEnd() {
    if (!F) return;
    for (const c of F.cast) { if (c.hid && c.who.group) c.who.group.visible = true; if (c.ch) { if (CBZ.setCharPose) CBZ.setCharPose(c.ch, null); else c.ch.pose = null; if (CBZ.charArmTo && CBZ.charArmTo.contactRelease) CBZ.charArmTo.contactRelease(c.ch, "both"); } }
    if (F.phase) CBZ.player.stun = 0;
    F = null; lens.on = false; nameEl.textContent = ""; cls("gg-finale", false);
  }
  function finaleDraw(wall, dt) {
    F.t += wall;
    if (F.phase === 0) { record(dt); if (tape.clock < F.at + TAIL && F.t < 2.4) return; F.phase = 1; if (!blow()) { stage(); return; } }
    if (F.phase === 1) { if (R) replayDraw(wall); if (R && R.t < R.to - 1e-4) return; replayEnd(); stage(); }
    F.s += wall;
    for (const c of F.cast) {
      if (c.hid) continue;
      const you = c.who === "player"; if (you) hold(c.x, c.y, c.z, c.yaw);
      // (while the match is still ticking physics.js moves your own body: once a frame is enough)
      if (CBZ.animChar && !(you && g.state === "playing")) CBZ.animChar(c.ch, 0, wall);
      if (CBZ.ggStand) CBZ.ggStand(c.ch, wall);
    }
    const u = Math.min(1, F.s / 7), e = 1 - (1 - u) * (1 - u), a = F.yaw - 0.32 + 0.5 * e, r = F.r * (1.12 - 0.16 * e);
    _c.set(F.at.x + Math.sin(a) * r, F.at.y + 1.12 + 0.3 * e, F.at.z + Math.cos(a) * r); _t.set(F.at.x, F.at.y + 1.22, F.at.z);
    aim(_c, _t, 52);
    if (!F.shown && F.s > SHOW) { F.shown = true; nameEl.textContent = ""; if (G.finish) G.finish(F.win); }
  }

  // ===========================================================================
  //  WHERE NEXT
  // ===========================================================================
  const past = {};                                               // how each of them has done where: name -> map -> {s, n}
  function remember() {
    CBZ.gungameStandings().forEach(function (r, i) { const n = r.you ? "" : r.name; if (!n) return; const m = (past[n] = past[n] || {})[g.gungameMap] || (past[n][g.gungameMap] = { s: 0, n: 0 }); m.s += i; m.n++; });
  }
  const VOTE = 16, labels = new Map(); let V = null;               // (survival shares the cards: its own words go back on when this game is left)
  function botVote(b, ids) {
    let best = null, bs = -1e9;
    for (const id of ids) {
      const m = past[b.name] && past[b.name][id];
      // where he came in high he would like again; a place he has not had, he is curious about; the one they have just had is stale
      const s = (m ? 5 - m.s / m.n : 3.2) - (id === g.gungameMap ? 4.2 : 0) + ((b.skill || 0.5) * 7 + ids.indexOf(id) * 1.7) % 1.9;
      if (s > bs) { bs = s; best = id; }
    }
    return best;
  }
  function vote(card, win) {
    const box = card && card.querySelector(".card-box"), maps = CBZ.gungameMaps ? CBZ.gungameMaps() : [];
    if (!box || maps.length < 2) return;
    let el = box.querySelector(".gg-vote"); if (el) el.remove();
    el = document.createElement("div"); el.className = "gg-vote";
    const ids = maps.map((m) => m.id), btns = {};
    for (const m of maps) {
      const b = mk("button", "gg-vote-map", el); b.type = "button"; mk("span", "", b).textContent = m.label; btns[m.id] = { b, pips: mk("em", "", b) };
      b.addEventListener("click", function () { if (V) { V.you = m.id; paint(); } });
    }
    const bar = mk("div", "gg-vote-time", el), fill = mk("i", "", bar);
    const again = box.querySelector(win ? "#survAgainBtn" : "#loseAgainBtn"); if (again) { if (!labels.has(again)) labels.set(again, again.textContent); again.textContent = "Next Match"; }
    box.insertBefore(el, again || null);
    V = { t: VOTE, ids, btns, fill, again, you: null, cast: [], wait: G.bots.map((b, i) => ({ at: 0.9 + i * 0.55 + (b.skill || 0.5) * 1.3, id: botVote(b, ids) })) };
    if (again && !again._ggVote) { again._ggVote = true; again.addEventListener("click", settleVote, true); again.addEventListener("pointerup", settleVote, true); }
    paint();
  }
  function tally() {
    const n = {}; for (const id of V.ids) n[id] = 0; for (const c of V.cast) n[c]++; if (V.you) n[V.you]++;
    // level: yours, and failing that the one that is not this one
    return V.ids.slice().sort((a, b) => (n[b] - n[a]) || ((b === V.you) - (a === V.you)) || ((a === g.gungameMap) - (b === g.gungameMap)))[0];
  }
  function settleVote() { if (!V) return; const id = tally(); V = null; if (CBZ.setGungameMap) CBZ.setGungameMap(id); }
  function paint() {
    if (!V) return; const lead = tally();
    for (const id of V.ids) {
      const q = V.btns[id], n = V.cast.filter((c) => c === id).length + (V.you === id ? 1 : 0);
      while (q.pips.childElementCount < n) mk("i", "", q.pips); while (q.pips.childElementCount > n) q.pips.lastChild.remove();
      q.b.classList.toggle("you", V.you === id); q.b.classList.toggle("lead", id === lead && n > 0);
    }
  }
  function voteTick(dt) {
    if (!V) return;
    if (g.mode !== "gungame" || (g.state !== "won" && g.state !== "lost")) { V = null; return; }
    V.t -= dt; const age = VOTE - V.t; let new1 = false;
    for (let i = V.wait.length - 1; i >= 0; i--) if (age >= V.wait[i].at) { V.cast.push(V.wait[i].id); V.wait.splice(i, 1); new1 = true; }
    if (new1) paint();
    V.fill.style.transform = "scaleX(" + Math.max(0, V.t / VOTE).toFixed(3) + ")";
    if (V.t <= 0 && !document.hidden) { const a = V.again; settleVote(); if (a) a.click(); }
  }

  // ===========================================================================
  // (before anything of a frame runs: whoever was put back in time for the last picture is put forward again)
  CBZ.onUpdate(-9000, function () { if (R && R.on) put(false); });
  CBZ.onAlways(-9000, function () { if (R && R.on) put(false); });
  CBZ.onUpdate(23.05, function (dt) {
    if (!live()) return;
    if (F && F.phase) { CBZ.player.stun = Math.max(CBZ.player.stun || 0, 0.2); return; }      // he stands there: no steps, no shots
    if (G.match.over) return;
    startTick(dt); fistsTick(dt);
    const k = G.killer && G.killer.bot; if (deadT < 0 || !CBZ.player.dead || !k || CBZ.CONFIG.GUNGAME_REPLAY === false) return;
    const was = deadT; deadT += dt;
    if (was <= FALL && deadT > FALL) { const f = deadBy; replayStart({ k: slotOf(k), v: 0, at: deadAt, before: BEFORE, after: AFTER, slow: 0.12, side: false, gunK: f ? f.byGun : k.weapon, gunV: f ? f.gun : null }); }
  });
  /* 94.55: the bodies are where the tick left them, and neither what the lens
     can see (viewscope, 94.6) nor the bodies' pools (pedinstance, 96) have been
     worked out yet: people put back in time are drawn there, not a frame late. */
  CBZ.onAlways(94.55, function (dt) {
    const wall = Math.min(0.1, CBZ.wallDt > 0 ? CBZ.wallDt : dt || 0), st = g.state; voteTick(wall);
    if (g.mode !== "gungame") { if (labels.size) { labels.forEach((t, b) => { b.textContent = t; }); labels.clear(); } }
    if (!live() || st !== "playing" && st !== "won" && st !== "lost" && st !== "paused") { if (R) replayEnd(); if (F) finaleEnd(); return; }
    if (st === "paused") return;
    if (F) finaleDraw(wall, Math.min(0.1, dt || 0));
    else if (st === "playing") { if (R) replayDraw(wall); else record(Math.min(0.1, dt || 0)); }
  });
  CBZ.onAlways(9990, function () { if (lens.on) point(); });
  CBZ.ggMatch = {
    shot, skip, vote, end: finaleEnd,
    lens() { return lens.on; },                                     // (fpsmode.js asks: a lens that is taken is not put back in your head)
    state() { return { hold: live() ? G.match.hold || 0 : 0, replay: R ? { t: R.t - R.at, by: R.k, of: R.v, on: R.on } : null, finale: F ? { t: F.t, phase: F.phase, s: F.s, cast: F.cast.map((c) => [c.who === "player" ? "You" : c.who.name, c.pose || (c.hid ? "hidden" : "stand")]) } : null, vote: V ? { t: V.t, you: V.you, cast: V.cast.slice(), lead: tally() } : null, finalist: finalist === "player" ? "You" : finalist && finalist.name, frames: tape.n, nodes: tape.rigs.map((r) => r.nodes.length) }; },
  };
})();
