/* ============================================================
   systems/prisonforce.js — WHAT AN OFFICER REACHES FOR.

   The word is said first (CBZ.brain.authority's ladder for an inmate,
   systems/capture.js's order for you). When the word has not worked, this
   picks the tool: by what the man is doing, how far off he is, who else is
   in the way, and who the officer is (systems/officers.js temper).

     a weapon in his hand, or running    the taser (systems/arrest.js)
     a man swinging, a few paces off     pepper spray; an old hand waits till
                                         he is in reach and uses the stick
     a man who will not go down          hands: he is taken down. A jumpy
                                         officer sprays him, and does not
                                         look who is standing behind him

   PEPPER SPRAY is a stream, not a dice roll. It leaves the nozzle where the
   can is, spreads as it goes and burns the face it is held on: the man he
   meant, a man who walked through it, another officer, you. A quarter of a
   second on the eyes and he cannot see: he lets go of whatever he was doing,
   both hands go to his face and he coughs for as long as it lasts. Yours
   water and blur, you cough and you are slower; you can still see.

     CBZ.prisonForce.use(officer, inmate)   for the authority's force rung
     CBZ.prisonForce.onYou(officer, d, swinging)   for capture.js's chase
     CBZ.prisonForce.spray(officer, target, {secs, hit(who)}) · baton(officer, target)
                                           the officer may be CBZ.player: your can
                                           is this can, and goes where you look
     CBZ.prisonForce.think(n, dt)           a blinded inmate's feet
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const V3 = THREE.Vector3, _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3();
  const RANGE = 4.3, HIT_S = 0.16, SPEED = 9.5;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const now = () => (CBZ.game && CBZ.game.elapsed) || 0;
  const inPrison = () => !!(CBZ.game && CBZ.game.mode === "escape");
  const you = (a) => a === CBZ.player || !!(a && a.isPlayer);
  const posOf = (a) => (you(a) ? CBZ.player.pos : a && a.group ? a.group.position : null);
  const chOf = (a) => (you(a) ? CBZ.playerChar : a && a.char);
  const temper = (g) => (CBZ.officers ? CBZ.officers.temper(g) : { name: "old", first: "hands" });
  const inFirst = () => !!(CBZ.fps && CBZ.fps.active && CBZ.camera);

  // where his eyes are
  function eyes(a, out) {
    const ch = chOf(a), p = posOf(a); if (!p) return false;
    if (you(a) && inFirst()) { out.copy(CBZ.camera.position); return true; }
    if (ch && ch.neck) { const R = ch.faceRest; ch.neck.localToWorld(out.set(0, R ? R.eyeY : 0.3, R ? R.eyeZ : 0.28)); return true; }
    out.set(p.x, (p.y || 0) + 1.6, p.z); return true;
  }

  // ---------------------------------------------------------------- THE STREAM
  const N = 220; let pts = null, head = 0;
  const P = new Float32Array(N * 3), VL = new Float32Array(N * 3), D = new Float32Array(N * 2), AGE = new Float32Array(N), LIFE = new Float32Array(N), SEED = new Float32Array(N);
  function build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aD", new THREE.BufferAttribute(D, 2).setUsage(THREE.DynamicDrawUsage));     // size (m), alpha
    g.boundingSphere = new THREE.Sphere(new V3(), 1e6);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uH: { value: 500 }, uC: { value: new THREE.Color(0xc98a4e) } },
      vertexShader: "attribute vec2 aD; uniform float uH; varying float vA;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main(){ vA = aD.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = min(160.0, aD.x * projectionMatrix[1][1] * uH / max(0.1, -mv.z));\n#include <logdepthbuf_vertex>\n}",
      fragmentShader: "uniform vec3 uC; varying float vA;\n#include <common>\n#include <logdepthbuf_pars_fragment>\nvoid main(){\n#include <logdepthbuf_fragment>\n vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; if (r > 1.0) discard; float a = (1.0 - r); gl_FragColor = vec4(uC, vA * a * a); }",
    });
    pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 6; pts.userData.dynamic = true; pts.name = "pepper";
    LIFE.fill(0); AGE.fill(1);
    (CBZ.scene || CBZ.prisonRoot).add(pts);
  }
  function puff(x, y, z, vx, vy, vz) {
    const i = head; head = (head + 1) % N;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; VL[i * 3] = vx; VL[i * 3 + 1] = vy; VL[i * 3 + 2] = vz;
    AGE[i] = 0; LIFE[i] = 0.75 + Math.random() * 0.55; SEED[i] = Math.random();
  }
  function drawStream(dt) {
    if (!pts || !pts.visible) return;
    let any = false; const dr = Math.exp(-2.6 * dt);
    for (let i = 0; i < N; i++) {
      if (AGE[i] >= LIFE[i]) { D[i * 2 + 1] = 0; continue; }
      any = true; AGE[i] += dt; const u = Math.min(1, AGE[i] / LIFE[i]);
      VL[i * 3] *= dr; VL[i * 3 + 1] = VL[i * 3 + 1] * dr - 0.9 * dt; VL[i * 3 + 2] *= dr;
      P[i * 3] += VL[i * 3] * dt; P[i * 3 + 1] = Math.max(0.03, P[i * 3 + 1] + VL[i * 3 + 1] * dt); P[i * 3 + 2] += VL[i * 3 + 2] * dt;
      D[i * 2] = 0.020 + 0.36 * u * (0.7 + 0.6 * SEED[i]); D[i * 2 + 1] = 0.62 * (1 - u) * (1 - u) * Math.min(1, 0.25 + u * 6);
    }
    const g = pts.geometry; g.attributes.position.needsUpdate = true; g.attributes.aD.needsUpdate = true;
    const r = CBZ.renderer; if (r && r.domElement) pts.material.uniforms.uH.value = r.domElement.height * 0.5;
    if (!any) pts.visible = false;
  }

  // ---------------------------------------------------------------- WHOSE FACE IT FINDS
  const YELL = ["My eyes!", "I can't see!", "I can't breathe!"];
  function wet(a, dt, share, by) {
    if (you(a)) {
      eyeK = Math.min(1, eyeK + dt * 2.6 * share);
      const L = CBZ.smokeLungs; if (L && L.me) L.me.d = Math.min(1.35, L.me.d + dt * 2.4 * share);
      if (eyeK > 0.35 && !eyeHit) { eyeHit = true; CBZ.player.stun = Math.max(CBZ.player.stun || 0, 0.35); }
      return;
    }
    a._ocE = (a._ocE || 0) + dt * share; a._ocAt = now();
    if (a._ocE < HIT_S) return;
    const fresh = !(a._ocT > 0); a._ocT = Math.min(13, Math.max(a._ocT || 0, 7) + (fresh ? 1.5 : dt * 6));
    if (!fresh) return;
    const SP = by && by._spraying; if (SP && SP.hit) { try { SP.hit(a); } catch (e) {} }           // (whose doing it is, while he is still doing what he was doing)
    a._ocWalk = Math.random() * 6.28;
    if (CBZ.officerBody) CBZ.officerBody.start(a, "burning", { secs: 8.5 + Math.random() * 2, keep: (q) => q._ocT > 0.6 });
    if (CBZ.guards && CBZ.guards.indexOf(a) >= 0) {
      if (a.hunt > 0) a.hunt = 0.1;
      a.pause = Math.max(a.pause || 0, 5); a.investigate = null;
      if (CBZ.officers) CBZ.officers.later(0.8, function () { CBZ.officers.say(a, "Watch your spray!", 1.8); });
      return;
    }
    letGo(a);
    if (CBZ.prisonSay && Math.random() < 0.6) CBZ.prisonSay(a, YELL[(Math.random() * 3) | 0], { secs: 1.8, force: true });
  }
  // whatever he was doing to whoever he was doing it to
  function letGo(n) {
    const f = n.foe; n.foe = null; n.huntPlayer = 0; n.rage = 0; n.pause = 0; n._demand = null;
    if (n.aiState === "fight" || n.aiState === "flee" || n.aiState === "escape") { n.aiState = "wander"; n.aiTimer = 2; }
    if (f && f.foe === n && f.aiState === "fight") { f.foe = null; f.aiState = "wander"; f.aiTimer = 1.5; f._brokenUpT = Math.max(f._brokenUpT || 0, 20); }
    const V = CBZ.verbs; if (V && V.cancelStrike && V.strikeOf && V.strikeOf(n)) V.cancelStrike(n);
  }
  /* One frame of spray from `noz` along `dir`: everybody whose eyes are in
     the cone, as far along as the stream has got, with nothing in between. */
  const R = { by: null, noz: null, dir: null, far: 0, stop: 0, dt: 0 };
  // the first head it runs into: nobody behind that one gets any
  function stops(a) {
    if (!a || a === R.by || a.dead || a.escaped) return;
    const p = posOf(a), noz = R.noz; if (!p || Math.abs(p.x - noz.x) > RANGE || Math.abs(p.z - noz.z) > RANGE || !eyes(a, _a)) return;
    _b.copy(_a).sub(noz); const al = _b.dot(R.dir); if (al < 0.25 || al >= R.stop) return;
    if (_b.lengthSq() - al * al < 0.026) R.stop = al;
  }
  function touch(a) {
    if (!a || a === R.by || a.dead || a.escaped) return;
    const p = posOf(a), noz = R.noz; if (!p || Math.abs(p.x - noz.x) > RANGE + 1 || Math.abs(p.z - noz.z) > RANGE + 1) return;
    if (!eyes(a, _a)) return;
    _b.copy(_a).sub(noz); const al = _b.dot(R.dir); if (al < 0.25 || al > R.far || al > R.stop + 0.35) return;
    const off = Math.sqrt(Math.max(0, _b.lengthSq() - al * al)), w = 0.13 + al * 0.075; if (off > w) return;
    const V = CBZ.verbs; if (V && V.lineBlocked && V.lineBlocked(noz.x, (p.y || 0) + 0.1, noz.z, p.x, p.z)) return;
    // (turned away, it is his neck that gets it)
    let fx, fz;
    if (you(a) && inFirst()) { CBZ.camera.getWorldDirection(_c); fx = _c.x; fz = _c.z; }
    else { const ch = chOf(a), yaw = ch && ch.group ? ch.group.rotation.y : 0; fx = Math.sin(yaw); fz = Math.cos(yaw); }
    wet(a, R.dt, (1 - 0.55 * off / w) * clamp(0.35 - (fx * R.dir.x + fz * R.dir.z), 0.12, 1), R.by);
  }
  function reach(by, noz, dir, far, dt) {
    R.by = by; R.noz = noz; R.dir = dir; R.far = far; R.dt = dt;
    const G = CBZ.guards || [], L = CBZ.npcs || [];
    R.stop = far; for (let i = 0; i < L.length; i++) stops(L[i]); for (let i = 0; i < G.length; i++) stops(G[i]); if (CBZ.player && !CBZ.player.dead) stops(CBZ.player);
    for (let i = 0; i < L.length; i++) touch(L[i]);
    for (let i = 0; i < G.length; i++) touch(G[i]);
    if (CBZ.player && !CBZ.player.dead) touch(CBZ.player);
  }

  /* HE SPRAYS HIM. He draws, the arm goes out, and he follows the man's face
     the way a hand follows: a beat behind. Whoever ducks out of it is missed. */
  function spray(gd, tgt, o) {
    const OB = CBZ.officerBody, secs = (o && o.secs) || 0.95;
    if (!OB || !gd || !chOf(gd) || OB.on(gd, "oc") || !posOf(tgt)) return false;
    if (!pts) build();
    const S = { tgt: tgt, live: 0, aim: new V3(), noz: new V3(), emit: 0, till: now() + 3.2, hit: (o && o.hit) || null };
    eyes(tgt, S.aim); if (you(gd)) yourAim(S.aim);
    const s = OB.start(gd, "oc", {
      secs: secs,
      at: function (out) {
        out.copy(S.aim);
        return !!posOf(tgt) && (you(tgt) || !tgt.dead);
      },
      onSpray: function (g, noz, aim, dt) {
        const w = posOf(gd), first = !S.live; S.live += dt; S.noz.copy(noz);
        if (first) { OB.hiss(gd, secs); if (CBZ.guardHear) CBZ.guardHear(w.x, w.z, 7, { ambient: true }); }
        _d.copy(aim).sub(S.noz); const dl = _d.length() || 1; _d.multiplyScalar(1 / dl); _d.y += dl * 0.012; _d.normalize();      // (held a hair high: it drops)
        S.emit += dt * 130; pts.visible = true;
        let lv = 1; try { lv = CBZ.prisonLights && CBZ.prisonLights.level ? CBZ.prisonLights.level(w.x, w.z) : 1; } catch (e) { lv = 1; }
        pts.material.uniforms.uC.value.setHex(0xc98a4e).multiplyScalar(clamp(0.25 + 0.75 * lv, 0.25, 1));
        while (S.emit > 1) {
          S.emit--; const v = SPEED * (0.88 + 0.24 * Math.random());
          puff(S.noz.x, S.noz.y, S.noz.z, (_d.x + (Math.random() - 0.5) * 0.11) * v, (_d.y + (Math.random() - 0.5) * 0.11) * v, (_d.z + (Math.random() - 0.5) * 0.11) * v);
        }
        reach(gd, S.noz, _d, Math.min(RANGE, S.live * SPEED * 0.8 + 0.4), dt);
      },
      onDone: function () { if (gd._spraying === S) gd._spraying = null; },
    });
    if (!s) return false;
    gd._spraying = S; gd._ocNext = now() + 9;
    return true;
  }
  // where YOU hold it: on his face while you are looking his way, and where you look when you are not
  function yourAim(out) {
    const cam = CBZ.camera, p = CBZ.player.pos; if (!cam) return;
    cam.getWorldDirection(_c); const dx = out.x - p.x, dz = out.z - p.z, l = Math.hypot(dx, dz) || 1, f = Math.hypot(_c.x, _c.z) || 1;
    if ((dx * _c.x + dz * _c.z) / (l * f) > 0.86 && l < RANGE + 1) return;
    out.set(p.x + _c.x / f * 3, (p.y || 0) + (inFirst() ? 1.62 + _c.y / f * 3 : 1.5), p.z + _c.z / f * 3);
  }
  // he stands and holds it on him; nobody walks and sprays
  function sprayTick(dt) {
    const G = CBZ.guards || [], N1 = CBZ.npcs || [];
    for (let i = 0; i < G.length; i++) {
      const g = G[i]; if (!g) continue;
      if (g._ocT > 0) { g._ocT -= dt; if (g._ocT <= 0) g._ocE = 0; }
      hold(g, dt);
    }
    // (in cuffs his feet are not his own, think() is not asked: it wears off all the same)
    for (let i = 0; i < N1.length; i++) { const n = N1[i]; if (n && n.cuffed && n._ocT > 0) { n._ocT -= dt; if (n._ocT <= 0) n._ocT = n._ocE = 0; } }
    if (CBZ.player && CBZ.player._spraying) hold(CBZ.player, dt);
  }
  function hold(g, dt) {
    const S = g._spraying; if (!S) return;
    if (now() > S.till || g.dead || g.ko > 0 || !CBZ.officerBody.on(g, "oc")) { g._spraying = null; return; }
    if (!posOf(S.tgt)) return;
    eyes(S.tgt, _a); if (you(g)) yourAim(_a);
    S.aim.lerp(_a, 1 - Math.exp(-6 * dt));
    if (!you(g)) { if (CBZ.guardFaceTo) CBZ.guardFaceTo(g, S.aim.x, S.aim.z, 0.002, dt); return; }
    const ch = CBZ.playerChar; if (inFirst() || !ch) return;
    const p = CBZ.player.pos; let d = Math.atan2(S.aim.x - p.x, S.aim.z - p.z) - ch.group.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); ch.group.rotation.y += d * (1 - Math.exp(-12 * dt));
  }

  // ---------------------------------------------------------------- THE STICK
  const STICK = { kind: "baton" }, BLOW = ["hook", "overhand", "hook"];
  // it comes out of the ring, and goes back in it a while after the last blow
  function sync(g) { if (CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(g); } catch (e) {} }
  function stickOut(gd, secs) {
    if (gd._sidearm) return false;                                                        // (his pistol is out: this is past sticks)
    if (!gd._stickWas) gd._stickWas = { weapon: gd.weapon, armed: gd.armed, hol: gd._holstered };
    if (gd.weapon !== "Baton" || !gd.armed || gd._holstered) { gd.weapon = "Baton"; gd.armed = true; gd._holstered = false; sync(gd); }
    gd._stick = Math.max(gd._stick || 0, secs);
    return true;
  }
  function put(o, k, v) { if (v === undefined) delete o[k]; else o[k] = v; }
  function stickIn(g) {
    const w = g._stickWas; g._stick = null; g._stickWas = null; if (!w) return;
    // (drawn on top of it since: what he puts back is what he had before both)
    if (g._sidearm) { if (g._sidearm.weapon === "Baton") g._sidearm = w; return; }
    if (g.weapon !== "Baton") return;
    put(g, "weapon", w.weapon); put(g, "armed", w.armed); put(g, "_holstered", w.hol); sync(g);
  }
  function stickTick(dt) {
    const G = CBZ.guards || [];
    for (let i = 0; i < G.length; i++) {
      const g = G[i]; if (!g || g._stick == null) continue;
      g._stick -= dt; if (g._stick <= 0 || g.dead || g.ko > 0) stickIn(g);
    }
  }
  function baton(gd, tgt, o) {
    const V = CBZ.verbs; if (!V || !V.strike || !posOf(tgt) || gd._stickOn > now()) return false;
    const gp = gd.group.position, n = (o && o.blows) || (temper(gd).name === "jumpy" ? 3 : 2); let k = 0;
    if (!stickOut(gd, 2.6)) return false;
    gd._stickOn = now() + 0.3 + n * 0.62 + 1.6;
    const land = function (res) {
      const p = posOf(tgt); if (!p) return;
      const dx = p.x - gp.x, dz = p.z - gp.z, l = Math.hypot(dx, dz) || 1, dir = res.dir || { x: dx / l, z: dz / l };
      if (CBZ.worldSfx) CBZ.worldSfx("punch", p.x, p.z, { ref: 8, volume: 0.9, gap: 0.05 });
      if (you(tgt)) {
        if (CBZ.hurtPlayer) CBZ.hurtPlayer(9 * (res.dmgMul || 1), gp.x, gp.z, { melee: true, stun: 0.45, heat: 0, shake: 0.35, sfx: "punch", by: gd, weapon: "baton", reacted: true, blunt: "baton", blocked: !!res.blocked, zone: res.blocked ? "armL" : res.zone, power: res.power * (res.blocked ? 0.4 : 1), point: res.point, dirX: dir.x, dirZ: dir.z });
        return;
      }
      if (tgt.dead) return;
      tgt.hp = Math.max(1, (tgt.hp != null ? tgt.hp : 100) - 9 * (res.dmgMul || 1));
      const out = CBZ.vitals && CBZ.vitals.blunt ? CBZ.vitals.blunt(tgt, { zone: res.zone || "legL", power: 0.5 + 0.35 * (res.power || 0.5), weapon: "baton", by: gd, dirX: dir.x, dirZ: dir.z }) : "none";
      if (CBZ.goreBlow) CBZ.goreBlow(tgt, gd, null, { dir: dir, zone: res.zone, force: 0.9 });
      tgt._stickN = (tgt._stickN || 0) + 1;
      if (tgt._stickN >= 2 || out === "knockdown") { letGo(tgt); if (tgt._lawBy) { tgt._lawAns = "comply"; tgt._lawAnsT = 6; } }
      if (tgt._stickN >= 3 || out === "knockdown") { tgt._stickN = 0; res.reaction = "knockdown"; }
    };
    const go = function () {
      if (gd.dead || gd.ko > 0 || gd._ocT > 0 || (tgt.dead && !you(tgt))) return;
      const q = posOf(tgt); if (!q || Math.hypot(q.x - gp.x, q.z - gp.z) > 2.6) return;
      if (k > 0 && !you(tgt) && !tgt.foe && tgt.aiState !== "fight") return;               // (he has had enough: so has the officer)
      stickOut(gd, 2.6);
      V.strike(gd, you(tgt) && V.playerActor ? V.playerActor() : tgt, { kind: BLOW[k % 3], arm: "r", weapon: STICK, power: 0.62, maxLunge: 0.9, aimErr: 0.05, onLand: land });
      if (++k < n && CBZ.officers) CBZ.officers.later(0.62, go);
    };
    if (CBZ.officers) CBZ.officers.later(0.28, go); else go();
    return true;
  }

  // ---------------------------------------------------------------- WHAT HE PICKS
  // one of his own standing where the spray would go
  function crowded(gd, tgt) {
    const a = gd.group.position, b = posOf(tgt), G = CBZ.guards || [], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    for (let i = 0; i < G.length; i++) {
      const g = G[i]; if (!g || g === gd || g === tgt || g.dead || g.ko > 0) continue;
      const p = g.group.position, u = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (l * l);
      if (u > 0.05 && u < 1.25 && Math.abs((p.x - a.x) * dz - (p.z - a.z) * dx) / l < 0.7) return true;
    }
    return false;
  }
  function pick(gd, tgt, d, fighting, armed, running) {
    if (armed || running) return "taser";
    const T = temper(gd), can = !!CBZ.officerBody && !gd._spraying && now() >= (gd._ocNext || 0) && d > 0.9 && d < RANGE - 0.4;
    if (fighting) {
      if (T.name === "old" && d < 2.3) return "baton";
      if (T.first === "oc" && can && (T.name === "jumpy" || !crowded(gd, tgt))) return "oc";
      if (T.name !== "easy" && d < 1.9 && !can) return "baton";
      return "taser";
    }
    // standing there and will not go down
    if (T.name === "jumpy" && can) return "oc";
    const asked = tgt._ocAsked && now() - tgt._ocAsked < 20; tgt._ocAsked = now();
    if (T.name === "strict" && can && asked && !crowded(gd, tgt)) return "oc";              // (told twice)
    return T.first === "hands" ? "hands" : "taser";
  }
  /* The authority's force rung asked for a taser. -> a result ({hit}) if
     something else was used, false if he means to use his hands, null: tase. */
  function use(gd, n) {
    if (!inPrison() || !n || !n.group || you(n) || !gd || !gd.char || !gd.group) return null;
    if (gd._spraying) return { hit: true, kind: "oc" };
    if (n._ocT > 0) return false;                                                         // he cannot see: hands
    const a = gd.group.position, b = n.group.position, d = Math.hypot(a.x - b.x, a.z - b.z);
    const fighting = n.aiState === "fight" || !!n.foe, running = ((n.char && n.char._abSpd) || 0) > 2.6 && !fighting;
    const t = pick(gd, n, d, fighting, !!(n.armed || n.weapon), running);
    if (t === "oc") { say(gd, "Spray!"); if (spray(gd, n)) { count("sprays"); return { hit: true, kind: "oc" }; } return null; }
    if (t === "baton" && d < 2.4 && baton(gd, n)) { count("batons"); return { hit: true, kind: "baton" }; }
    if (t === "hands") return false;
    return null;
  }
  function count(k) { if (CBZ.prisonLawCount) try { CBZ.prisonLawCount(k); } catch (e) {} }
  function say(g, l) { if (CBZ.officers) CBZ.officers.say(g, l, 1.3); }
  const STEEL = /gun|pistol|revolver|rifle|shotgun|smg|shiv|shank|knife|blade/i;
  function youArmed() {
    if (CBZ.fpsArmed && CBZ.fpsArmed()) return true;
    const h = CBZ.heldItem && CBZ.heldItem.current ? CBZ.heldItem.current() : null;
    return !!h && STEEL.test(String(h.name || h.kind || h.id || h));
  }
  // capture.js, the chase rung, on you. -> true: he is busy with it
  function onYou(gd, d, swinging) {
    if (!inPrison() || !gd || !gd.char) return false;
    if (gd._spraying) return true;
    if (eyeK > 0.4 || (youSprayed && now() - youSprayed < 12)) return false;                // (once is what it is for; then the taser, then hands)
    const t = pick(gd, CBZ.player, d, swinging, youArmed(), false);
    if (t === "oc") { say(gd, "Spray!"); if (spray(gd, CBZ.player)) { youSprayed = now(); count("sprays"); return true; } }
    if (t === "baton" && swinging && d < 2.3 && baton(gd, CBZ.player)) { count("batons"); return true; }
    return false;
  }
  let youSprayed = 0;

  // ---------------------------------------------------------------- A MAN WHO CANNOT SEE
  // entities/ai.js's inmate, through brain_prison.js: the pace he goes at, or null
  function think(n, dt) {
    if (n._ocE && !(n._ocT > 0) && now() - (n._ocAt || 0) > 1.5) n._ocE = 0;
    if (!(n._ocT > 0)) return null;
    const ch = n.char, t = n.target, p = n.group.position;
    n._ocT -= dt; n.foe = null; n.huntPlayer = 0; n.social = null; n._goHome = null; n.pause = 0;
    if (n.aiState !== "wander") { n.aiState = "wander"; n.aiTimer = 2; }
    if (n._ocT <= 0) { n._ocT = 0; n._ocE = 0; if (ch && !n._lawBy) ch.surrender = false; return null; }
    if (n._lawBy) {                                                                       // told to get down, and he can: down he goes
      n._lawAns = "comply"; n._lawAnsT = 4; if (t && t.set) t.set(p.x, 0, p.z);
      if (n._ocT < 7.2 && ch) { ch.handsUp = false; ch.surrender = true; }
      return 0;
    }
    // a few blind steps, a stop, a few more
    n._ocWalk = (n._ocWalk || 0) + Math.sin(n._ocT * 2.7 + (n.id || 0)) * 1.4 * dt;
    if (t && t.set) t.set(p.x + Math.sin(n._ocWalk) * 2, 0, p.z + Math.cos(n._ocWalk) * 2);
    return Math.sin(n._ocT * 1.9) > -0.2 ? 0.75 : 0;
  }

  // ---------------------------------------------------------------- YOUR EYES
  let eyeK = 0, eyeShown = 0, eyeHit = false;
  function eyeTick(dt) {
    if (eyeK > 0) eyeK = Math.max(0, eyeK - dt / 11);
    if (eyeK < 0.05) eyeHit = false;
    // the water in them: never shut, never dark
    const px = Math.round(eyeK * (0.82 + 0.18 * Math.sin(now() * 2.3)) * 4.2 * 4) / 4;
    if (px !== eyeShown && CBZ.canvasFilter) { eyeShown = px; CBZ.canvasFilter("pepper", px > 0 ? "blur(" + px + "px)" : ""); }
  }

  function reset() {
    eyeK = 0; eyeHit = false; youSprayed = 0; if (eyeShown && CBZ.canvasFilter) { eyeShown = 0; CBZ.canvasFilter("pepper", ""); }
    LIFE.fill(0); AGE.fill(1); if (pts) pts.visible = false; if (CBZ.player) CBZ.player._spraying = null;
    for (const L of [CBZ.guards || [], CBZ.npcs || []]) for (const a of L) if (a) { a._ocT = 0; a._ocE = 0; a._spraying = null; a._ocNext = 0; a._ocAsked = 0; a._stickN = 0; a._stickOn = 0; if (a._stick != null) stickIn(a); }
  }
  const newRun = CBZ.jailBoost ? CBZ.jailBoost.newRunWatcher(0.5) : null;
  CBZ.onUpdate(19.3, function (dt) {
    if (!inPrison()) { if (eyeShown) reset(); return; }
    if (newRun && newRun()) reset();
    sprayTick(dt); stickTick(dt); eyeTick(dt);
  });
  CBZ.onUpdate(92.6, drawStream);
  if (CBZ.jailBoost && CBZ.jailBoost.onStateExit) CBZ.jailBoost.onStateExit(reset, ["title", "won", "lost"]);

  CBZ.prisonForce = { use: use, onYou: onYou, spray: spray, baton: baton, stickOut: stickOut, stickIn: stickIn, letGo: letGo, think: think, pick: pick, reset: reset, blurred: () => eyeK };
})();
