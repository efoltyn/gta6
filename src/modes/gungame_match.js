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
     THE END       the last blow lands slow. Then the winner is on his feet with
                   the others round him, whole again: he has his fist up, the men
                   he beat clap, or do not. Then the table, and the vote on where
                   the next one is. The bots vote too, for the place they did
                   best at, and not for the one they have just had. When the time
                   is up it starts.

   CBZ.ggMatch: { state(), shot(by, from, to), skip(), vote(card, win) }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, G = CBZ && CBZ.gungame;
  if (!CBZ || !THREE || !G || !G.on) return;
  const g = CBZ.game;
  const live = () => g.mode === "gungame" && !!G.match;

  // ---- three ways to stand at the end ------------------------------------------
  function damp(c, t, r, dt) { return c + (t - c) * (1 - Math.exp(-r * dt)); }
  function arms(ch, dt, L, R, eL, eR) {
    const P = ch.parts || {}, J = ch.low || {};
    if (P.la) { P.la.rotation.x = damp(P.la.rotation.x, L[0], 10, dt); P.la.rotation.y = damp(P.la.rotation.y, L[1], 10, dt); P.la.rotation.z = damp(P.la.rotation.z, L[2], 10, dt); }
    if (P.ra) { P.ra.rotation.x = damp(P.ra.rotation.x, R[0], 10, dt); P.ra.rotation.y = damp(P.ra.rotation.y, R[1], 10, dt); P.ra.rotation.z = damp(P.ra.rotation.z, R[2], 10, dt); }
    if (J.la) J.la.rotation.x = damp(J.la.rotation.x, Math.min(0, eL), 12, dt);
    if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, Math.min(0, eR), 12, dt);
  }
  const POSE = CBZ.charPoses;
  if (POSE) {
    // he won: his chest still going, the fist goes up, holds, comes down to the hip, goes up again
    POSE.ggWin = function (ch, dt) {
      const t = ch._ggT = (ch._ggT || 0) + dt, c = t % 4.4, up = c < 0.35 ? c / 0.35 : c < 2.3 ? 1 : c < 2.9 ? 1 - (c - 2.3) / 0.6 : 0;
      const k = up * up * (3 - 2 * up), br = Math.sin(t * 4.6) * 0.03, pump = k * Math.sin(Math.min(1, c / 0.5) * Math.PI) * 0.16;
      arms(ch, dt, [-0.12 + br, 0, 0.13], [-0.15 - k * 2.45 - pump, 0, -0.12 - k * 0.08], -0.34, -0.5 - (1 - k) * 0.5 + k * 0.3);
      if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, -0.16 * k, 6, dt);
    };
    // the hands come together in front of the breastbone, not in time with anybody
    POSE.ggClap = function (ch, dt) {
      const t = ch._ggT = (ch._ggT || (ch._ggPh || 0) * 3) + dt, w = 0.5 + 0.5 * Math.cos(t * (12.5 + (ch._ggPh || 0) * 3)), o = 0.10 + 0.17 * w;
      arms(ch, dt, [-0.92, 0.40 - o, 0.02], [-0.92, -0.40 + o, -0.02], -1.18, -1.18);
    };
    // it is over and he has nothing left: bent, both hands on his thighs, getting his breath
    POSE.ggSpent = function (ch, dt) {
      const t = ch._ggT = (ch._ggT || 0) + dt, b = Math.sin(t * 3.4 + (ch._ggPh || 0) * 6) * 0.035;
      if (ch.body) ch.body.rotation.x = damp(ch.body.rotation.x, 0.52 + b, 7, dt);
      if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x || 0, -0.30 - b, 7, dt);
      arms(ch, dt, [-0.80 - b, 0, 0.12], [-0.80 - b, 0, -0.12], -0.34, -0.34);
    };
    POSE.ggClap.twist = POSE.ggWin.twist = POSE.ggSpent.twist = true;
  }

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
  const shots = [];                                                // {t, by, x0,y0,z0, x1,y1,z1}
  function nodesOf(ch, skip) {
    const out = [];
    (function walk(o) {
      if (o === skip || out.length >= NODES || (o !== ch.group && o.userData && (o.userData.weaponProp || o.userData.grips))) return;
      if (!o.isMesh || o.children.length || o === ch.group) out.push(o);
      for (const c of o.children) walk(c);
    })(ch.group);
    return out;
  }
  function rig(i, ch, skip) {
    let r = tape.rigs[i];
    if (!r) r = tape.rigs[i] = { ch: null, nodes: [], keep: new Float32Array(NODES * W), keepVis: true };
    if (r.ch !== ch) { r.ch = ch; r.nodes = nodesOf(ch, skip); }
    return r;
  }
  const slot = (i) => (i === 0 ? CBZ.playerChar : G.bots[i - 1] && G.bots[i - 1].char);
  function record(dt) {
    tape.clock += dt; tape.acc += dt;
    if (tape.acc < 1 / HZ) return; tape.acc = Math.min(tape.acc - 1 / HZ, 1 / HZ);
    if (!tape.v) tape.v = new Float32Array(CAP * RIGS * NODES * W);
    const f = tape.head; tape.head = (tape.head + 1) % CAP; tape.n = Math.min(CAP, tape.n + 1); tape.t[f] = tape.clock;
    for (let i = 0; i < RIGS; i++) {
      const ch = slot(i); if (!ch || !ch.group) { tape.vis[f * RIGS + i] = 0; continue; }
      const r = rig(i, ch, i ? G.bots[i - 1]._weaponProp : null); let k = (f * RIGS + i) * NODES * W;
      tape.vis[f * RIGS + i] = i === 0 ? 1 : ch.group.visible && ch.group.parent ? 1 : 0;
      for (const o of r.nodes) { const p = o.position, e = o.rotation; tape.v[k++] = p.x; tape.v[k++] = p.y; tape.v[k++] = p.z; tape.v[k++] = e.x; tape.v[k++] = e.y; tape.v[k++] = e.z; }
    }
  }
  function shot(by, from, to) {
    if (R || !by) return;
    shots.push({ t: tape.clock, by, x0: from.x, y0: from.y, z0: from.z, x1: to.x, y1: to.y, z1: to.z }); if (shots.length > 40) shots.shift();
  }

  // ===========================================================================
  //  THE REPLAY
  // ===========================================================================
  const BEFORE = 1.45, AFTER = 0.34, SLOW = 0.42, FALL = 0.95;      // s of tape before the death, after it; the end of it slow; how long the fall is seen first
  let R = null, deadT = -1, deadAt = 0;
  G.on("death", function () {
    const k = G.killer && G.killer.bot; deadT = 0; deadAt = tape.clock;
    if (!k || CBZ.CONFIG.GUNGAME_REPLAY === false) return;
    G.respawnT = FALL + (BEFORE - 0.12) + (AFTER + 0.12) / SLOW + 0.05;
  });
  G.on("respawn", function () { replayEnd(); deadT = -1; });
  function frameAt(t) {                                            // the two frames round clock t, and how far between
    let a = -1, b = -1;
    for (let i = 0; i < tape.n; i++) { const f = (tape.head - 1 - i + CAP * 2) % CAP; if (tape.t[f] <= t) { a = f; break; } b = f; }
    if (a < 0) a = b; if (b < 0) b = a;
    fr.a = a; fr.b = b; fr.k = a === b ? 0 : Math.min(1, (t - tape.t[a]) / Math.max(1e-4, tape.t[b] - tape.t[a]));
  }
  const fr = { a: 0, b: 0, k: 0 };
  const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();
  function replayStart() {
    const b = G.killer && G.killer.bot, i = b ? G.bots.indexOf(b) + 1 : 0;
    if (!i || !tape.n) return;
    R = { t: deadAt - BEFORE, i, b, done: 0, cam: false, seen: deadAt - BEFORE, on: false };
    cls("gg-replay", true);
  }
  function replayEnd() { if (!R) return; put(false); R = null; cls("gg-replay", false); }
  function skip() { if (R && R.t > deadAt - BEFORE + 0.12) { G.respawnT = Math.min(G.respawnT, 0.01); } }
  addEventListener("pointerdown", function () { if (R) skip(); }, { passive: true });
  const near = (a, b) => (Math.abs(b - a) > 1.2 ? b : a);         // an angle that jumped is a new pose, not a spin
  /* on: the people are put where they were for the picture; off: back where
     they are. Run round the draw, never across a tick. */
  function put(on) {
    if (!R || R.on === on) return; R.on = on;
    for (let i = 0; i < RIGS; i++) {
      const r = tape.rigs[i]; if (!r || !r.ch || r.ch !== slot(i)) continue;
      const N = r.nodes, S = r.keep;
      if (on) {
        r.keepVis = r.ch.group.visible; r.ch.group.visible = !!tape.vis[fr.a * RIGS + i];
        let ka = (fr.a * RIGS + i) * NODES * W, kb = (fr.b * RIGS + i) * NODES * W, s = 0; const V = tape.v, k = fr.k;
        for (const o of N) {
          const p = o.position, e = o.rotation; S[s++] = p.x; S[s++] = p.y; S[s++] = p.z; S[s++] = e.x; S[s++] = e.y; S[s++] = e.z;
          p.set(V[ka] + (V[kb] - V[ka]) * k, V[ka + 1] + (V[kb + 1] - V[ka + 1]) * k, V[ka + 2] + (V[kb + 2] - V[ka + 2]) * k);
          const x = near(V[ka + 3], V[kb + 3]), y = near(V[ka + 4], V[kb + 4]), z = near(V[ka + 5], V[kb + 5]);
          e.set(x + (V[kb + 3] - x) * k, y + (V[kb + 4] - y) * k, z + (V[kb + 5] - z) * k); ka += W; kb += W;
        }
        r.ch.group.updateMatrixWorld(true);
      } else {
        r.ch.group.visible = r.keepVis; let s = 0;
        for (const o of N) { o.position.set(S[s], S[s + 1], S[s + 2]); o.rotation.set(S[s + 3], S[s + 4], S[s + 5]); s += W; }
        r.ch.group.updateMatrixWorld(true);
      }
    }
  }
  function headOf(i, out) {
    const ch = slot(i), h = ch && (ch.head || ch.neck);
    if (h && h.getWorldPosition) return h.getWorldPosition(out);
    return out.set(ch.group.position.x, ch.group.position.y + 1.6, ch.group.position.z);
  }
  function clearTo(ax, ay, az, bx, by, bz) {                      // how much of the way from a to b is open, 0..1
    const h = { t: 1 }; return CBZ.rayColliders(ax, ay, az, bx - ax, by - ay, bz - az, 1, h, null) ? Math.max(0, h.t - 0.06) : 1;
  }
  function replayDraw(dt) {
    const last = R.t; R.t += dt * (R.t > deadAt - 0.12 ? SLOW : 1); R.t = Math.min(R.t, deadAt + AFTER);
    frameAt(R.t); R.on = false; put(true);
    for (const s of shots) if (s.by === R.b && s.t > last && s.t <= R.t && CBZ.tracerStreak) {
      const L = Math.hypot(s.x1 - s.x0, s.y1 - s.y0, s.z1 - s.z0) || 1;
      CBZ.tracerStreak(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, { color: 0xffd9a0, life: 0.12, width: 0.02, ball: false });
      _p.set(s.x0, s.y0, s.z0); _q.set((s.x1 - s.x0) / L, (s.y1 - s.y0) / L, (s.z1 - s.z0) / L); if (CBZ.muzzleFlash) CBZ.muzzleFlash(_p, { scale: 0.7, dir: _q, life: 0.07 });
      if (CBZ.gunVoice) CBZ.gunVoice(R.b.weapon, 3);
    }
    // over his right shoulder, what he saw of you in the middle of it
    headOf(R.i, _p); headOf(0, _q); _q.y -= 0.28;
    let dx = _q.x - _p.x, dz = _q.z - _p.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const back = 1.05, side = 0.46;
    _c.set(_p.x - dx * back - dz * side, _p.y + 0.16, _p.z - dz * back + dx * side);
    const open = clearTo(_p.x, _p.y, _p.z, _c.x, _c.y, _c.z); _c.lerpVectors(_p, _c, open);
    const cam = CBZ.camera, k = R.cam ? 1 - Math.exp(-14 * dt) : 1; R.cam = true;
    if (!R.pos) { R.pos = _c.clone(); R.look = _q.clone(); } R.pos.lerp(_c, k); R.look.lerp(_q, k);
    lens(cam, R.pos, R.look, Math.max(30, Math.min(56, 2 * Math.atan(3.4 / Math.max(3, d)) * 180 / Math.PI)));
  }
  function lens(cam, pos, look, fov) {
    cam.position.copy(pos); cam.up.set(0, 1, 0); cam.lookAt(look);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(true);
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
    if (CBZ.sfx) { CBZ.sfx("thump", { pitch: 0.55, volume: vol }); setTimeout(function () { if (live() && CBZ.sfx) CBZ.sfx("thump", { pitch: 0.46, volume: vol * 0.6 }); }, 150); }
  }

  // ===========================================================================
  //  THE END
  // ===========================================================================
  let F = null;
  const FELL = 1.5, SHOW = 6.2;                                   // s the last blow is watched; s until the table
  G.on("matchend", function (e) {
    replayEnd(); sirenN = 0;
    const who = e && e.who; F = { t: 0, win: !!(e && e.win), who: who || "player", cast: [], ang: 0, up: false, yaw: 0 };
    if (CBZ.doSlowmo) CBZ.doSlowmo(0.9);
    remember();
  });
  const actorOf = (w) => (w === "player" ? { char: CBZ.playerChar, pos: CBZ.player.pos } : w);
  function stage() {
    F.up = true; cls("gg-finale", true); amber(false);
    if (CBZ.fpsApplyView) CBZ.fpsApplyView(false);
    if (CBZ.clearGore) CBZ.clearGore();
    if (CBZ.player.dead || F.who !== "player") G.standPlayer();
    // where: his own ground if there is room round it, else the nearest that has
    const w = actorOf(F.who), at = G.roomNear(w.pos.x, w.pos.z, 3);
    // the lens stands on the side that is open the furthest
    let best = -1; const y = at.y + 1.3;
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, o = clearTo(at.x, y, at.z, at.x + Math.sin(a) * 6, y + 0.3, at.z + Math.cos(a) * 6); if (o > best + 0.02) { best = o; F.yaw = a; } }
    F.at = at; F.r = Math.max(1.9, Math.min(3.7, best * 6 - 0.3));
    place(F.who, at.x, at.y, at.z, F.yaw, "ggWin");
    nameEl.textContent = F.who === "player" ? "" : F.who.name;
    // the others: an arc behind and beside him, nearest first by how they did
    const rows = CBZ.gungameStandings().filter((r) => (r.you ? F.who !== "player" : !F.who.name || r.name !== F.who.name));
    let n = 0;
    for (const r of rows) {
      const who = r.you ? "player" : G.bots.find((b) => b.name === r.name); if (!who) continue;
      let spot = null;
      for (; n < 40 && !spot; n++) {
        const ring = Math.floor(n / 8), k = n % 8, s = k % 2 ? -1 : 1, a = F.yaw + s * (1.35 + 0.42 * Math.floor(k / 2)) + ring * 0.2, R0 = 1.9 + ring * 1.05 + (k % 3) * 0.18;
        const x = at.x + Math.sin(a) * R0, z = at.z + Math.cos(a) * R0, c = G.floorIf(x, z); if (c == null || Math.abs(c - at.y) > 0.5) continue;
        if (clearTo(at.x, y, at.z, x, c + 1.3, z) < 0.92) continue;
        spot = { x, y: c, z };
      }
      if (!spot) { if (who !== "player") hide(who); else { const q = at; place(who, q.x - Math.sin(F.yaw) * 1.6, q.y, q.z - Math.cos(F.yaw) * 1.6, F.yaw, "ggSpent"); } continue; }
      // what he makes of it: the close second folds his arms, those near it clap, who got nowhere is spent
      const N = (CBZ.CONFIG.GUNGAME_LADDER || []).length, i = rows.indexOf(r), pose = i === 0 ? "foldarms" : r.rung >= N * 0.45 ? "ggClap" : i % 3 === 0 ? "ggSpent" : i % 3 === 1 ? "ggClap" : null;
      place(who, spot.x, spot.y, spot.z, Math.atan2(at.x - spot.x, at.z - spot.z), pose);
    }
    if (CBZ.sfx && F.win) CBZ.sfx("whoosh", { volume: 0.4 });
  }
  function hide(b) { F.cast.push({ who: b, ch: b.char, hid: true }); b.group.visible = false; }
  function place(who, x, y, z, yaw, pose) {
    if (who === "player") { CBZ.player.pos.set(x, y, z); CBZ.player.vy = 0; CBZ.playerChar.group.position.set(x, y, z); CBZ.playerChar.group.rotation.set(0, yaw, 0); }
    else G.standBot(who, x, y, z, yaw);
    const ch = who === "player" ? CBZ.playerChar : who.char;
    ch._ggPh = ((F.cast.length * 0.37) % 1); ch._ggT = 0; F.cast.push({ who, ch, x, y, z, yaw, pose });
    if (CBZ.setCharPose) CBZ.setCharPose(ch, pose || null); else ch.pose = pose;
  }
  function finaleEnd() {
    if (!F) return;
    for (const c of F.cast) { if (c.hid && c.who.group) c.who.group.visible = true; if (c.ch) { if (CBZ.setCharPose) CBZ.setCharPose(c.ch, null); else c.ch.pose = null; } }
    F = null; nameEl.textContent = ""; cls("gg-finale", false);
  }
  function finaleDraw(dt) {
    F.t += dt;
    if (!F.up) { if (F.t < FELL) return; stage(); }
    for (const c of F.cast) {
      if (c.hid) continue;
      if (c.who === "player") { CBZ.player.pos.set(c.x, c.y, c.z); CBZ.playerChar.group.position.set(c.x, c.y, c.z); CBZ.playerChar.group.rotation.y = c.yaw; }
      if (CBZ.animChar) CBZ.animChar(c.ch, 0, dt);
    }
    const u = Math.min(1, (F.t - FELL) / 7), e = 1 - (1 - u) * (1 - u), a = F.yaw - 0.32 + 0.5 * e, r = F.r * (1.12 - 0.16 * e);
    _c.set(F.at.x + Math.sin(a) * r, F.at.y + 1.12 + 0.3 * e, F.at.z + Math.cos(a) * r); _t.set(F.at.x, F.at.y + 1.22, F.at.z);
    lens(CBZ.camera, _c, _t, 52);
    if (!F.shown && F.t > SHOW) { F.shown = true; if (G.finish) G.finish(F.win); }
  }

  // ===========================================================================
  //  WHERE NEXT
  // ===========================================================================
  const past = {};                                               // how each of them has done where: name -> map -> {s, n}
  function remember() {
    CBZ.gungameStandings().forEach(function (r, i) { const n = r.you ? "" : r.name; if (!n) return; const m = (past[n] = past[n] || {})[g.gungameMap] || (past[n][g.gungameMap] = { s: 0, n: 0 }); m.s += i; m.n++; });
  }
  const VOTE = 16; let V = null;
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
    const again = box.querySelector(win ? "#survAgainBtn" : "#loseAgainBtn"); if (again) again.textContent = "Next Match";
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
    if (!G.match.over) { startTick(dt); fistsTick(dt); }
    if (deadT >= 0 && CBZ.player.dead && !G.match.over && G.killer && G.killer.bot && CBZ.CONFIG.GUNGAME_REPLAY !== false) { deadT += dt; if (!R && deadT > FALL) replayStart(); }
  });
  CBZ.onAlways(9800, function (dt) {
    if (g.mode !== "gungame") { if (F) finaleEnd(); if (R) replayEnd(); V = null; return; }
    const d = Math.min(0.05, dt || 0);
    if (F) finaleDraw(d);
    else if (g.state === "playing" && live()) { if (R) replayDraw(d); else record(d); }
    voteTick(Math.min(0.1, CBZ.wallDt > 0 ? CBZ.wallDt : dt || 0));
  });
  CBZ.ggMatch = { shot, skip, vote, state() { return { hold: live() ? G.match.hold || 0 : 0, replay: R ? { t: R.t - deadAt, by: R.b.name } : null, finale: F ? { t: F.t, up: F.up, cast: F.cast.map((c) => [c.who === "player" ? "You" : c.who.name, c.pose || (c.hid ? "hidden" : "stand")]) } : null, vote: V ? { t: V.t, you: V.you, cast: V.cast.slice(), lead: tally() } : null, finalist: finalist === "player" ? "You" : finalist && finalist.name, frames: tape.n, nodes: tape.rigs.map((r) => r.nodes.length) }; }, end: finaleEnd };
})();
