/* ============================================================
   games/bomb-survivor-ground.js — THE SECOND NIGHT: UNDER THE BOMBS.

   You live in it now. The same streets, with what fell on them last night
   still there: your craters in the crossings, the houses you brought down,
   the guns you wrecked standing wrecked, dark searchlights if you had the
   power station, dry hoses if you had the waterworks.

     DUSK      people about their evening. One window is showing a light.
     THE SIREN everybody goes to ground, each in his own way.
     THE RAID  nine heavies in four waves. They go for what still works, what
               is shooting at them and what is burning. You can lay a gun
               yourself, dig a man out, carry one down, walk somebody who has
               stopped, or sit it out in a cellar and listen.
     DAWN      the all clear, and who comes up the steps.

     BombGround(G) -> R { begin(at), step(dt), camera(dt), over, end, me }
   ============================================================ */
(function () {
  "use strict";
  window.BombGround = function (G) {
    const THREE = G.THREE, CBZ = G.CBZ, clamp = G.clamp, wrap = G.wrapPi, C = G.city, K = G.plane, S = G.snd, F = G.folk, T = G.stream, micro = CBZ.micro, cam = CBZ.camera, ctl = G.ctlWalk, rnd = Math.random;
    const R = { end: null, me: null, t: 0, raid: [], down: 0, lit: null }, _w = new THREE.Vector3(), CEL = F.CEL;
    const D2 = function (a, x, z) { return Math.hypot(a.x - x, a.z - z); };
    let me = null, dawnT = -1, fadeT = 0, fadeFn = null, clearT = -1;

    // ============================================================ THE RAID
    // [when it sets out, how many]
    const WAVES = [[20, 2], [58, 2], [98, 3], [146, 2]], TOTAL = 9;
    let wave = 0, bear = 0;
    /* What a man with a bombsight can see from up there and what he was told to
       hit: the works, a gun that is firing, a fire, a lit window. Two of them
       do not go for the same thing if there is another. */
    function mark() {
      let best = null, bs = -1;
      const add = function (x, z, s, ref) {
        for (const w of R.raid) if (w.up && w.state === "in" && Math.hypot(w.tgt.x - x, w.tgt.z - z) < 40) s *= 0.35;
        s *= 0.7 + 0.6 * rnd(); if (s > bs) { bs = s; best = { x: x, z: z, ref: ref }; }
      };
      for (const w of C.works) if (w.ok) add(w.x, w.z, 1, w);
      for (const g of C.guns) if (g.ok) add(g.x, g.z, 0.32 + Math.min(0.75, (g.shots || 0) / 34), g);
      for (const f of C.fires) if (G.inTown(f.x, f.z)) add(f.x, f.z, 0.42 * f.size, f);
      if (R.lit && R.lit.on) add(R.lit.L.cx, R.lit.L.cz, 1.5, R.lit);
      if (bs < 0.5) { const L = G.LOTS[(rnd() * G.LOTS.length) | 0]; if (!C.isDown(L)) add(L.cx, L.cz, 0.6, L); }
      for (const g of C.guns) g.shots = (g.shots || 0) * 0.5;
      return best || { x: CEL.x, z: CEL.z };
    }
    function send(n) {
      bear += 0.7 + rnd() * 0.9;
      for (let i = 0; i < n; i++) {
        const t = mark(), a = bear + (i - (n - 1) / 2) * 0.13, r = 2500 + i * 330, x = CEL.x + Math.sin(a) * r, z = CEL.z + Math.cos(a) * r;
        const w = T.heavy({ x: x, z: z, alt: 320 + 34 * i + rnd() * 40, yaw: Math.atan2(x - t.x, z - t.z), tgt: t, load: 8, tough: 1.25,
          exit: { x: CEL.x - Math.sin(a) * 2600, z: CEL.z - Math.cos(a) * 2600 },
          tell: function (k) { if (k !== "burn") return; R.down++; const g = me && me.gun; if (g && g.mark === w) { const m = [g.range, g.layer, g.loader].find(function (q) { return q && !q.dead && !q.air; }); if (m) F.speak(m, "He's lit! You got him!", { force: true }); } } });
        R.raid.push(w); G.targets.push(w);
      }
    }
    function stepRaid(dt) {
      const t = R.t; while (wave < WAVES.length && t > WAVES[wave][0] && dawnT < 0) send(WAVES[wave++][1]);
      let near = 1e9, up = 0; for (const a of G.targets) a.litBy = 0;
      const under = clamp((C.load || 0) / 10, 0, 1) * 0.4;      // a town on fire lights them from below
      for (const w of R.raid) { if (!w.up) continue; T.step(w, dt); if (!w.up) continue; up++; near = Math.min(near, cam.position.distanceTo(w.pos)); }
      C.step(dt);
      for (const w of R.raid) if (w.up) w.lit += (Math.max(under, clamp(w.litBy * 0.55, 0, 1)) - w.lit) * Math.min(1, dt * 7);
      T.stepChutes(dt); S.drone(clamp(1.25 - near / 1500, 0, 1), 1);
      for (const l of C.lights) l.on = F.alarm && !F.clear;
      if (wave >= WAVES.length && !up && clearT < 0) clearT = 6;
      // the guns you are not on are laid by their own crews, for as long as there is a man on the seat
      for (const g of C.guns) if (g.ok && g !== (me && me.gun) && F.alarm && g.layer && !g.layer.dead && !g.layer.air) { const b0 = g.feed; C.lay(g, dt, { base: 150, best: 96, dmg: 0.8, gap: 2.2, max: 1100 }); if (g.feed < b0) g.shots = (g.shots || 0) + 1; }
      // one coming: how long it has got and how near it will be is what you hear
      for (const b of C.falling) {
        if (!b.on || b.sang || !b.land) continue; const left = b.land.t - b.t; if (left > 2.6) continue; b.sang = true;
        const d = Math.hypot(b.land.x - me.pos.x, b.land.z - me.pos.z), k = clamp(1.15 - d / 230, 0, 1) * (me.under ? 0.5 : 1); if (k > 0) S.whistle(left, k);
      }
    }

    // ============================================================ A LIGHT SOMEBODY HAS LEFT SHOWING
    function lamp(at) {
      let best = null, bd = 1e9;
      for (const L of G.LOTS) { if (C.isDown(L) || !L.door || L.burnt > 0.3) continue; const d = Math.hypot(L.door.x - at.x, L.door.z - at.z); if (d > 9 && d < bd) { bd = d; best = L; } }
      if (!best) return;
      // (the door point is a pace and a half out from the wall)
      const n = best.door, tx = -n.nz, tz = n.nx, g = new THREE.Group(), x = n.x - n.nx * 1.45 + tx * 2.5, z = n.z - n.nz * 1.45 + tz * 2.5, gy = G.groundAt(n.x, n.z);
      g.position.set(x, gy, z); g.rotation.y = Math.atan2(n.nx, n.nz); CBZ.scene.add(g);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), new THREE.MeshBasicMaterial({ color: 0xffc977, fog: false, toneMapped: false })); pane.position.set(0, 1.75, 0.02); g.add(pane);
      const W = 0x3a2a1c, fr = new THREE.Mesh(K.merge([K.box(1.3, 0.09, 0.09, 0, 2.44, 0.03, W), K.box(1.36, 0.1, 0.16, 0, 1.06, 0.05, W), K.box(0.09, 1.4, 0.09, -0.6, 1.75, 0.03, W), K.box(0.09, 1.4, 0.09, 0.6, 1.75, 0.03, W), K.box(0.04, 1.3, 0.05, 0, 1.75, 0.04, W), K.box(1.1, 0.04, 0.05, 0, 1.9, 0.04, W)]), new THREE.MeshLambertMaterial({ vertexColors: true })); g.add(fr);
      const cur = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 1.32).translate(-0.56, 0, 0), new THREE.MeshLambertMaterial({ color: 0x0c0b0d })); cur.position.set(0.56, 1.75, 0.035); cur.scale.x = 0.06; g.add(cur);
      const sp = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 4.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x5a3f1c, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false })); sp.position.set(0, 0.06, 2.5); g.add(sp);
      R.lit = { L: best, on: true, x: x + n.nx * 0.95, z: z + n.nz * 0.95, wx: x, wz: z, y: gy, root: g, cur: cur, sp: sp, pane: pane, k: 0 };
    }
    function stepLamp(dt) {
      const l = R.lit; if (!l) return; if (l.on && C.isDown(l.L)) { l.on = false; l.root.visible = false; l.k = 1; }
      if (!l.on && l.k < 1) { l.k = Math.min(1, l.k + dt / 0.8); const e = l.k * l.k * (3 - 2 * l.k); l.cur.scale.x = 0.06 + 0.94 * e; l.sp.material.opacity = 0.4 * (1 - e); if (l.k >= 1) { l.pane.visible = false; l.sp.visible = false; } }
    }

    // ============================================================ YOU
    R.begin = function (at) {
      const p = at || start(); me = R.me = F.person("civilian", { variant: 12, uniform: { legs: 0x2f3138, torso: 0x5a4632, collar: 0x5a4632, arms: 0x5a4632, shoes: 0x1b1814, cap: 0x3d4038, capKind: "pasgt" } }, p.x, p.z, { job: "you" });
      F.all.splice(F.all.indexOf(me), 1);      // (what a blast does to you goes through R.hurt, not the crowd's)
      me.vx = 0; me.vz = 0; me.cy = p.yaw || 0; me.cp = 0.06; me.yaw = me.cy; me.flatOn = false; me.gun = null; me.load = null; me.under = null; me.back = 4.3; me.kn = 0; me.kick = 0; me.cut = true; G.me = me;
      lamp(me.pos); ctl.show(true); S.start(); S.muffle(0); G.scene3.mood("night", "night", 1); G.nightK = 1; bear = rnd() * 6; ctl.lock(); return me;
    };
    function start() { const g = C.guns.find(function (q) { return q.ok; }) || C.guns[0], x = g.x + 13, z = g.z + 17; return { x: x, z: z, yaw: Math.atan2(g.x - x, g.z - z) }; }
    R.start = start;

    let lab = "", labLit = false, fireLab = "", pr = "";
    function show(label, lit, f) {
      if (label !== lab || lit !== labLit) { lab = label; labLit = lit; ctl.button("use", !!label, lit, label || "GO"); }
      if (f !== fireLab) { fireLab = f; ctl.button("fire", !!f, false, f || "DOWN"); }
      const p = ctl.touch ? "" : label; if (p !== pr) { pr = p; G.hud.prompt(p || null, null, "E"); }
    }
    /* WHAT YOUR HANDS COULD DO from where you are standing: the one nearest
       thing, by what it is. Asked every frame, so it makes nothing: V is
       written over and the words are all there already. */
    const V = { k: "", o: null, l: "" }, THEM = { CARRY: ["CARRY HIM", "CARRY HER"], TAKE: ["TAKE HIM DOWN", "TAKE HER DOWN"] };
    const ACT = {
      off: getOff, up: goUp, set: setDown, down: goDown, take: goDown, carry: lift, gun: getOn,
      come: function (a) { a.state = "follow"; a.char.pose = null; me.reach = { t: 0, a: a }; F.speak(me, "With me. Come on.", { force: true }); },
      light: function (l) { l.on = false; me.reach = { t: 0, x: l.wx, y: l.y + 1.6, z: l.wz }; S.scrape(0.2); const w = F.warden; if (w && !w.dead && D2(w.pos, me.pos.x, me.pos.z) < 40) F.speak(w, "That's better.", { force: true }); },
    };      // (dig is held, not done: R.step)
    let vd = 1;
    function is(k, o, l) { V.k = k; V.o = o; V.l = l; return V; }
    function see(k, o, x, z, r, l) { const d = Math.hypot(x - me.pos.x, z - me.pos.z) / r; if (d < vd) { vd = d; is(k, o, l); } }
    const manned = function (g) { for (const a of g.crew) if (!a.dead) return true; return false; };
    function verb() {
      if (me.air || me.dead || me.lifting) return null; const p = me.pos;
      if (me.gun) return is("off", null, "GET OFF");
      if (me.under) return p.x > CEL.x + 0.4 || p.z < CEL.z + (me.under.dig < 1 ? 3.9 : 4.6) ? null : me.under.dig < 1 ? is("dig", me.under, "DIG") : is("up", null, "GO UP");
      const H = F.shelterNear(p.x, p.z);
      if (me.load) return H && D2(p, H.mouth.x, H.mouth.z) < 3.4 ? is("take", H, THEM.TAKE[me.load.f ? 1 : 0]) : is("set", null, "SET DOWN");
      vd = 1; V.k = "";
      for (const a of F.trapped) see("dig", a, a.pos.x, a.pos.z, 2.7, "DIG");
      for (const s of F.shelters) if (s.dig < 1) see("dig", s, s.mouth.x, s.mouth.z, 3.0, "DIG");
      for (const a of F.civs) {
        if (a.dead || a.hidden) continue;
        if (a.state === "down") see("carry", a, a.pos.x, a.pos.z, 2.0, THEM.CARRY[a.f ? 1 : 0]);
        else if (a.state === "frozen" || a.state === "cower" || a.state === "wait") see("come", a, a.pos.x, a.pos.z, 2.1, "COME ON");
      }
      for (const g of C.guns) if (g.ok && manned(g)) see("gun", g, g.x, g.z, 4.6, "GUN");
      const l = R.lit; if (l && l.on) see("light", l, l.x, l.z, 2.0, "LIGHT OUT");
      if (H && F.alarm) see("down", H, H.mouth.x, H.mouth.z, 2.8, "GO DOWN");
      return V.k ? V : null;
    }

    // ------------------------------------------------------------ on the gun
    function getOn(g) {
      me.gun = g; me.kick = 0; me.flatOn = false; me.char.pronePose = false; me.sp = 0; g.ay = g.yaw; g.ap = g.pitch; g.burst = 0; g.fuse = 1.1; me.vx = me.vz = 0; me.k = 0; S.clink(1);
      const m = [g.layer, g.range, g.loader].find(function (q) { return q && !q.dead; }); if (m) F.speak(m, F.alarm ? "Lead him! Lead him!" : "Have a feel of it.", { force: true });
    }
    function getOff() {
      const g = me.gun; if (!g) return; me.gun = null; me.pos.set(g.x, g.gy, g.z + 2.7);       // (the way in through the sandbags is on +Z)
      me.char.sitting = false; me.char.seatRef = null; me.cy = g.yaw; me.cp = 0.05; me.yaw = g.yaw; g.burst = 0; g.mark = null; g.cd = 1.5; F.hurry = 1;
    }
    /* You swing it and you lead with it. The man with the tube reads the range
       to whatever is nearest the way the barrels point and the fuses are set
       for that; whether the burst is where the aeroplane has got to is you. */
    function layGun(dt) {
      const g = me.gun, m = me; if (!g.ok) { getOff(); return; } const slew = 1.25 * dt;
      g.ay = wrap(g.ay + ctl.look.x * 0.75 - ctl.move.x * dt * 0.8); g.ap = clamp(g.ap + ctl.look.y * 0.75 + ctl.move.y * dt * 0.6, 0.04, 1.45);
      // a ton and a half of mount follows your hands, it does not jump to them
      const lead = wrap(g.ay - g.yaw); if (Math.abs(lead) > 0.5) g.ay = wrap(g.yaw + clamp(lead, -0.5, 0.5));
      const dA = clamp(wrap(g.ay - g.yaw) * Math.min(1, dt * 9), -slew, slew); g.dA = dA / Math.max(dt, 1e-3); g.yaw = wrap(g.yaw + dA); g.pitch += clamp((g.ap - g.pitch) * Math.min(1, dt * 9), -slew * 0.8, slew * 0.8);
      const cp0 = Math.cos(g.pitch), fx0 = Math.sin(g.yaw) * cp0, fy = Math.sin(g.pitch), fz0 = Math.cos(g.yaw) * cp0; let best = null, ba = 0.42;
      for (const w of R.raid) { if (!w.up) continue; const dx = w.pos.x - g.x, dy = w.pos.y - g.gy - 1.8, dz = w.pos.z - g.z, d = Math.hypot(dx, dy, dz); if (d > 1700) continue; const a = Math.acos(clamp((dx * fx0 + dy * fy + dz * fz0) / d, -1, 1)); if (a < ba) { ba = a; best = w; } }
      g.mark = best;
      // the fuses on the clip in the guide are the ones he set a moment ago, so a new range takes a moment to come through
      const reads = g.range && !g.range.dead && !g.range.air; let want = g.fuse;
      if (best) { let tf = 1; for (let i = 0; i < 3; i++) tf = Math.hypot(best.pos.x + best.vel.x * tf - g.x, best.pos.y + best.vel.y * tf - 1.8, best.pos.z + best.vel.z * tf - g.z) / C.SHELL_V; want = tf; }
      g.fuse += (want - g.fuse) * Math.min(1, dt * (reads ? 3.2 : 0.7));
      const shoot = ctl.held("fire") || (!ctl.touch && micro.input.buttons[0]); g.rt = Math.max(0, (g.rt || 0) - dt); F.hurry = g.feed < 5 ? 1.35 : 1.1;
      if (shoot && g.rt <= 0) {
        if (g.feed > 0) { g.rt = 0.14; g.feed--; g.shots = (g.shots || 0) + 1; C.fireGun(g, clamp(g.fuse + (rnd() - 0.5) * 0.03, 0.35, 2.6), { r: 24, dmg: 1 }); m.kick = 1; }
        else { g.rt = 0.45; S.clink(1); }
      }
      m.kick = Math.max(0, (m.kick || 0) - dt * 9);
      // on the seat, both hands on the wheel, the wheel turning with the mount
      const sy = Math.sin(g.yaw), cy = Math.cos(g.yaw), ch = m.char; m.pos.set(g.x + 0.78 * cy + sy * -0.6, g.gy + 0.6, g.z - 0.78 * sy + cy * -0.6); m.yaw = g.yaw; m.sp = 0;
      ch.sitting = true; if (!ch.seatRef) ch.seatRef = { cushion: 0.47, floorBelow: 0, kind: "stool" }; ch.pronePose = false; ch.kneelB = 0; ch.pose = null; m.wheel = (m.wheel || 0) + g.dA * dt * 5;
      m.group.rotation.y = m.yaw; try { CBZ.animChar(ch, 0, dt); } catch (e) {} ch.body.rotation.x += 0.1 - 0.05 * m.kick; m.group.updateMatrixWorld(true);
      const c = Math.cos(m.wheel) * 0.13, d = Math.sin(m.wheel) * 0.13, at = function (lx, ly, lz, arm) { F.hand(m, arm, g.x + lx * cy + sy * lz, g.gy + ly, g.z - lx * sy + cy * lz, 1); };
      at(0.6, 1.63 + d, -0.22 + c, "l"); at(0.72, 1.63 - d * 0.6, -0.22 - c * 0.6, "r");
    }

    // ------------------------------------------------------------ somebody on your shoulder
    /* A hand down to him first; he gets up on the good leg with it; then he
       goes over the shoulder (CBZ.verbs: the lift, the grip and the walk are
       the verb's). No room to get him up, an arm round him and he limps. */
    function lift(a) {
      if (a.helper) { a.helper.helping = null; a.helper = null; } a.state = "held"; a.path = null; a.sp = 0; a.rise = 0.85; me.lifting = a; me.flatOn = false; me.char.pronePose = false; me.vx = me.vz = 0; me.reach = { t: 0, a: a }; F.speak(a, "Thank you. Oh, thank you.", { force: true });
    }
    function rising(dt) {
      const a = me.lifting; if (!a) return; if (a.dead || me.dead || me.air) { me.lifting = null; if (!a.dead) a.state = "down"; return; }
      a.rise -= dt; const ch = a.char, h = Math.atan2(me.pos.x - a.pos.x, me.pos.z - a.pos.z); if (a.rise < 0.5) { ch.sitting = false; ch.seatRef = null; ch.pose = null; ch.legHurt = ch.legHurt || { t: 999, sev: 0.7, side: 1 }; } a.yaw += clamp(wrap(h - a.yaw), -dt * 5, dt * 5); F.pose(a, dt);
      F.hand(a, "r", me.pos.x + Math.sin(me.yaw) * 0.32, me.pos.y + 1.05, me.pos.z + Math.cos(me.yaw) * 0.32, clamp((0.85 - a.rise) * 3, 0, 1));
      if (a.rise > 0) return; me.lifting = null; let s = null; const v = CBZ.verbs; try { s = v && v.carry(me, a, { force: true, allowDown: true, noStruggle: true }); } catch (e) { console.warn("[carry]", e); }
      if (s) { me.load = a; me.hold = s; return; }
      a.state = "limp"; a.H = F.shelterNear(a.pos.x, a.pos.z); if (a.H) F.go(a, a.H.mouth.x, a.H.mouth.z, 1.5);
    }
    function letGo(how) { const a = me.load; if (!a) return null; try { if (me.hold && !me.hold.done) { if (how) CBZ.verbs.release(me, how); else me.hold.cancel(); } } catch (e) { console.warn("[carry]", e); } me.hold = null; me.load = null; return a; }
    function setDown() { const a = letGo("set"); if (!a) return; a.set = 1.05; a.pend = "down"; a.bleed = Math.max(0, (a.bleed || 0) - 20); }
    function dropped() { const a = letGo("drop"); if (!a) return; a.set = 1.4; a.pend = "down"; }
    // the verb lets go of him over a second; he is not sat on the ground until it has
    function stepSet(dt) {
      if (me.load && me.hold && me.hold.done) { const a = me.load; me.load = null; me.hold = null; a.set = 0.2; a.pend = "down"; }
      for (const a of F.civs) if (a.set > 0 && (a.set -= dt) <= 0) { if (a.dead) continue; a.state = a.pend || "down"; a.pend = null; a.t = 0; a.char.seatRef = null; a.pos.y = G.groundAt(a.pos.x, a.pos.z); a.yaw = a.group.rotation.y; a.group.rotation.set(0, a.yaw, 0); }
    }

    // ------------------------------------------------------------ under the street
    function fade(fn) { if (fadeFn) return; fadeFn = fn; fadeT = 0; }
    function goDown(H) {
      fade(function () {
        if (me.dead) return; const a = letGo(null);
        if (a) { a.set = 0; a.lying = true; a.group.rotation.set(0, 0, 0); a.char.legHurt = null; F.shelterIn(a, H); F.saved++; a.bleed = 0; }
        for (const c of F.civs) if (c.state === "follow") { F.shelterIn(c, H); F.saved++; }
        me.under = H; G.indoors = true; F.enter(H); me.pos.set(CEL.x - 0.7, CEL.y, CEL.z + 4.4); me.cy = Math.PI; me.yaw = Math.PI; me.cp = -0.03; me.vx = me.vz = 0; me.flatOn = false; me.char.pronePose = false; S.muffle(1); G.scene3.mood("cellar", "cellar", 1);
      });
    }
    function goUp() { fade(function () { comeUp(); me.cp = 0.05; S.muffle(0); G.scene3.mood("night", "night", 1); }); }
    function comeUp() { const H = me.under; if (!H) return; me.under = null; G.indoors = false; F.leave(); me.pos.set(H.mouth.x, G.groundAt(H.mouth.x, H.mouth.z), H.mouth.z); me.cy = H.yaw; me.yaw = H.yaw; }

    // ------------------------------------------------------------ what a blast does to you: the same as to anybody
    R.hurt = function (dmg, at) {
      if (!me || me.dead || me.under || dawnT >= 0) return; if (me.char.pronePose) dmg *= 0.45; if (me.gun) dmg *= 0.7;      // (there are sandbags round it)
      me.hp -= dmg; me.hurtT = 0; S.muffle(0.55); me.deaf = 1.2 + dmg / 30; const dx = me.pos.x - at.x, dz = me.pos.z - at.z, d = Math.hypot(dx, dz) || 1;
      if (dmg > 26) { dropped(); if (me.gun) getOff(); }
      if (me.hp <= 0) { me.hp = 0; if (me.gun) getOff(); dropped(); show("", false, ""); F.die(me, at); me.deadT = 0; return; }
      if (dmg > 22 && !me.char.pronePose) { const v = clamp(dmg / 15, 1.5, 5.5); let ok = false; try { ok = CBZ.ragdollThrow && CBZ.ragdollThrow(me, { vx: dx / d * v, vy: 1.4 + v * 0.4, vz: dz / d * v }, { x: me.pos.x, y: me.pos.y + 0.8, z: me.pos.z }); } catch (e) {} if (ok) { me.air = true; me.airT = 0; } }
    };
    /* Overpressure falls off fast, and a wall between, or lying flat, is worth
       more than another ten paces. Everybody in the street is asked the same
       question; the join hands this to the strike resolver. */
    G.blastPeople = function (x, y, z, W) {
      let n = 0; const reach = 25 * Math.cbrt((W > 0 ? W : 89) / 89);
      const one = function (a, f) {
        const h = Math.abs(y - (a.pos.y || 0)), d = Math.hypot(a.pos.x - x, h > 3 ? (h - 3) * 1.4 : 0, a.pos.z - z); if (d > reach) return; let k = 185 * Math.pow(1 - d / reach, 1.7);
        if (d > 3.5) { let shut = false; try { shut = micro.segmentBlocked(x, y + 1.4, z, a.pos.x, (a.pos.y || 0) + 1.1, a.pos.z); } catch (e) {} if (shut) k *= 0.2; }
        if (k > 2) { f(k, { x: x, z: z }); n++; }
      };
      for (const a of F.all) if (!a.dead && !a.hidden && a.state !== "in") one(a, function (k, at) { F.hurt(a, k, at); });
      if (me && !me.under) one(me, R.hurt); return n;
    };

    // ============================================================ ON FOOT
    // a heap is walked round, not through (eased, so one that lands on your toes does not throw you)
    function round(p, q, r, dt) { const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d >= r) return; const s = Math.min(r - d, dt * 6), n = d > 1e-3 ? 1 / d : 0; p.x += (n ? dx * n : 1) * s; p.z += dz * n * s; }
    function walk(dt) {
      const ch = me.char, p = me.pos; me.say = Math.max(0, me.say - dt);
      if (me.air) { me.airT += dt; if (!me._ragActive) { me.air = false; me.vx = me.vz = 0; me.yaw = me.group.rotation.y; p.y = G.groundAt(p.x, p.z); } return; }
      const mv = ctl.move, mag = Math.min(1, Math.hypot(mv.x, mv.y)), st = micro.touch && micro.touch.stick, run = !me.load && !me.flatOn && (ctl.touch ? st && st.rim : ctl.held("sprint"));
      if (ctl.tapped("fire") && !me.load && !me.under) { me.flatOn = !me.flatOn; if (me.flatOn) S.thud(8); }
      const busy = !!me.reach || !!me.lifting || (me.kn > 0.35 && me.dig), limp = me.hp < 40 ? 0.72 : 1, up = me.load && me.hold && me.hold.phase !== "hold" ? 0 : 1;      // (not a step until he is on the shoulder)
      const top = (me.flatOn ? 0.75 : me.load ? 1.9 * up : me.under ? 1.6 : run ? 5.4 : 2.9) * limp * mag, s = Math.sin(me.cy), c = Math.cos(me.cy); let wx = 0, wz = 0;
      if (mag > 0.05 && !busy) { wx = (s * mv.y - c * mv.x) / mag * top; wz = (c * mv.y + s * mv.x) / mag * top; }
      const k = Math.min(1, dt * (mag > 0.05 ? 7 : 10)); me.vx += (wx - me.vx) * k; me.vz += (wz - me.vz) * k; const v = Math.hypot(me.vx, me.vz), ox = p.x, oz = p.z; p.x += me.vx * dt; p.z += me.vz * dt;
      if (me.under) { p.x = clamp(p.x, CEL.x - 1.75, CEL.x + 1.75); p.z = clamp(p.z, CEL.z - 6.9, CEL.z + (me.under.dig < 1 ? 5.0 : 6.4)); p.y = CEL.y; if (p.z > CEL.z + 4.6) p.x = Math.min(p.x, CEL.x + 0.75); }
      else {
        for (const a of F.trapped) round(p, a.pos, 1.45, dt); for (const q of F.shelters) if (q.shut) round(p, q.pos, 1.7, dt);
        micro.resolveCircle(p, 0.36, p.y, 1.75); if (G.groundAt(p.x, p.z) < G.SEA_Y) { p.x = ox; p.z = oz; }
        // over the lip of a crater and down into it
        let gy = G.groundAt(p.x, p.z); for (const q of C.craters) { const d = Math.hypot(q.x - p.x, q.z - p.z) / q.r; if (d < 1.35) gy += d < 0.8 ? 0.03 : 0.19 * q.r * 0.5 * (1 - Math.abs(d - 1) / 0.35); } p.y += (gy - p.y) * Math.min(1, dt * 14);
      }
      me.sp = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-3); if (v > 0.25 && !busy) { const h = Math.atan2(me.vx, me.vz); me.yaw += clamp(wrap(h - me.yaw), -dt * 9, dt * 9); }
      ch.pronePose = me.flatOn; ch.legHurt = me.hp < 40 ? ch.legHurt || { t: 999, sev: 0.55, side: 1 } : null;
    }
    function hands(dt) {
      const ch = me.char; if (me.air || me.dead || me.gun) return; const dig = me.dig; me.kn = clamp(me.kn + (dig ? dt * 3.4 : -dt * 3), 0, 1); ch.kneelB = me.flatOn ? 0 : me.kn;
      if (dig) { const q = me.under ? F.STAIR : dig.pos; me.yaw += clamp(wrap(Math.atan2(q.x - me.pos.x, q.z - me.pos.z) - me.yaw), -dt * 6, dt * 6); }
      me.group.rotation.y = me.yaw; try { CBZ.animChar(ch, me.sp, dt); } catch (e) {} me.group.updateMatrixWorld(true); if (me.hold) return;       // (his arms are the verb's)
      if (dig && me.kn > 0.6) F.scrabble(me, dt);
      else if (me.reach) {
        const r = me.reach, a = r.a, x = a ? a.pos.x : r.x, y = a ? a.pos.y + 1.12 : r.y + 0.1, z = a ? a.pos.z : r.z; r.t += dt; F.hand(me, "r", x, y, z, Math.sin(clamp(r.t / 0.9, 0, 1) * Math.PI)); me.yaw += clamp(wrap(Math.atan2(x - me.pos.x, z - me.pos.z) - me.yaw), -dt * 6, dt * 6); if (r.t > 0.9) me.reach = null;
      } else if (me.under && F.jolt() > 0.12) { const k = Math.min(1, F.jolt() * 2.2); ch.body.rotation.x += 0.28 * k; me.group.updateMatrixWorld(true); F.local(me, -0.085, 1.66, 0.12, _w); F.hand(me, "l", _w.x, _w.y, _w.z, k); F.local(me, 0.085, 1.66, 0.12, _w); F.hand(me, "r", _w.x, _w.y, _w.z, k); }
    }

    // ============================================================ YOUR EYES
    const cp = new THREE.Vector3(), cl = new THREE.Vector3(); let fov = 66, crane = null;
    R.camera = function (dt) {
      if (!me) return; let want = 66; cam.up.set(0, 1, 0);
      if (dawnT >= 0 && crane) {
        // stood behind you in the street a while; then up off it, and round, over what there is
        const t = dawnT, u = clamp((t - 5) / 16, 0, 1), e = u * u * (3 - 2 * u), a = crane.a + t * 0.012 + e * crane.da, r = 7 + e * 250, px = crane.x + (CEL.x - crane.x) * e + Math.sin(a) * r, pz = crane.z + (CEL.z - crane.z) * e + Math.cos(a) * r;
        // (up over a roof before it gets to it: it feels a little way ahead)
        let over = 1.9 + 118 * (1 - (1 - e) * (1 - e)); for (let k = 0; k < 3; k++) { const L = G.lotAt(px + Math.sin(a) * k * 5, pz + Math.cos(a) * k * 5, 2.5); if (L && !C.isDown(L)) over = Math.max(over, L.h + 7); } if (e > 0) crane.y += (over - crane.y) * Math.min(1, dt * 2.2); cam.position.set(px, crane.y, pz);
        cl.set(crane.lx + (CEL.x - crane.lx) * e, 1.5 + e * 6, crane.lz + (CEL.z - crane.lz) * e); cam.lookAt(cl); want = 58;
      } else if (me.gun) {
        // over the breech, down the barrels; the camera is on the mount, so it goes up and down with them
        const g = me.gun, sy = Math.sin(g.yaw), cy = Math.cos(g.yaw), sp = Math.sin(g.pitch), c2 = Math.cos(g.pitch), up = 0.78, bk = 2.05 + me.kick * 0.05, h = -bk * c2 - up * sp; cp.set(g.x + sy * h, Math.max(g.gy + 0.55, g.gy + 1.85 + up * c2 - bk * sp), g.z + cy * h);
        cam.position.lerp(cp, me.cut ? 1 : 1 - Math.pow(0.00002, dt)); const q = g.pitch + 0.035; cl.set(cam.position.x + sy * Math.cos(q) * 50, cam.position.y + Math.sin(q) * 50, cam.position.z + cy * Math.cos(q) * 50); cam.lookAt(cl); want = 60;
      } else {
        const p = me.pos, low = me.flatOn || me.kn > 0.5 || me.dead ? 0.75 : 1.55; if (!me.dead) { me.cy = wrap(me.cy + ctl.look.x); me.cp = clamp(me.cp + ctl.look.y, -0.5, 1.15); } me.hy = me.hy == null ? low : me.hy + (low - me.hy) * Math.min(1, dt * 5);
        const s = Math.sin(me.cy), c = Math.cos(me.cy), sp = Math.sin(me.cp), c2 = Math.cos(me.cp), sh = 0.42, gy = me.under ? CEL.y : G.groundAt(p.x, p.z), hx = p.x - c * sh, hy = p.y + me.hy + 0.18, hz = p.z + s * sh; let bk = me.under ? 2.5 : me.dead ? 6.5 : 4.3;
        if (sp > 0) bk = Math.min(bk, Math.max(1.0, (hy - gy - 0.35) / Math.max(0.05, sp)));        // looking up, it comes in close and low rather than under the road
        if (!me.under) for (let i = 0; i < 5; i++) { if (!micro.segmentBlocked(p.x, hy, p.z, hx - s * c2 * bk, hy - sp * bk + 0.1, hz - c * c2 * bk)) break; bk *= 0.72; }
        me.back += (bk - me.back) * Math.min(1, dt * (bk < me.back ? 14 : 3)); cp.set(hx - s * c2 * me.back, hy - sp * me.back + 0.1, hz - c * c2 * me.back);
        if (me.under) { cp.x = clamp(cp.x, CEL.x - 1.5, CEL.x + 1.5); cp.z = clamp(cp.z, CEL.z - 7.1, CEL.z + 7.1); cp.y = clamp(cp.y, CEL.y + 0.8, CEL.y + 1.95); } else cp.y = Math.max(cp.y, G.groundAt(cp.x, cp.z) + 0.35);
        cam.position.lerp(cp, me.cut ? 1 : 1 - Math.pow(0.000001, dt)); cl.set(cam.position.x + s * c2 * 20, cam.position.y + sp * 20, cam.position.z + c * c2 * 20); cam.lookAt(cl); want = me.sp > 4 ? 71 : 66;
      }
      const near = dawnT >= 0 ? 0.5 : me.under || me.back < 2 ? 0.12 : 0.25; if (cam.near !== near) { cam.near = near; cam.updateProjectionMatrix(); }
      me.cut = false; fov += (want - fov) * Math.min(1, dt * 4); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = fov; cam.updateProjectionMatrix(); }
    };

    // ============================================================ THE FRAME
    R.step = function (dt) {
      if (!me) return; R.t += dt; const t = R.t, w = F.warden;
      if (!F.alarm && !F.clear && t > 13) { F.alarm = true; F.alarmT = 0; }
      // the siren: on the mains if there are any, by hand if there are not
      const wound = w && !w.dead && w.siren.w > 3, can = C.power() || wound; S.siren(!can ? 0 : F.clear ? (dawnT < 9 ? 2 : 0) : F.alarm && F.alarmT < 24 ? 1 : 0);
      stepRaid(dt); F.step(dt); stepLamp(dt); stepSet(dt);
      if (R.lit && R.lit.on && !R.lit.told && t > 5 && w && !w.dead && D2(w.pos, me.pos.x, me.pos.z) < 40) R.lit.told = F.speak(w, "Put that light out!", { ear: 60, force: true });
      if (me.deaf > 0 && (me.deaf -= dt) <= 0 && !me.under) S.muffle(0);
      if (dawnT < 0) {
        const v = fadeFn ? null : verb(); me.dig = null;
        if (me.dead) { me.deadT += dt; if (me.deadT > 4.5) fade(function () { quick(); dawn(); }); }
        else {
          if (me.gun) layGun(dt); else { if (v && v.k === "dig" && ctl.held("use")) { me.dig = v.o; if (me.kn > 0.6) F.digAt(v.o, dt, me); } walk(dt); hands(dt); rising(dt); }
          const tap = ctl.tapped("use"), l = v ? v.l : ""; if (tap && v && ACT[v.k]) ACT[v.k](v.o); show(l, !!v, me.gun ? "FIRE" : me.under || me.load ? "" : me.flatOn ? "GET UP" : "GET DOWN");
        }
        me.hurtT = (me.hurtT || 0) + dt; if (me.hurtT > 7 && me.hp > 0 && me.hp < 70) me.hp = Math.min(70, me.hp + dt * 3);
        G.hud.health(Math.max(0, me.hp) / 100); G.hud.danger(me.under || me.dead ? 0 : F.danger(me.pos.x, me.pos.z) * 0.75); if (CBZ.eyes && CBZ.eyes.hurt) CBZ.eyes.hurt(me.dead ? 0 : clamp((40 - me.hp) / 35, 0, 1), "body");
        if (clearT > 0 && (clearT -= dt) <= 0) { clearT = 0; fade(dawn); }
      } else {
        dawnT += dt; const k = clamp(dawnT / 14, 0, 1); if ((R.mk = (R.mk || 0) - dt) <= 0) { R.mk = 0.2; G.scene3.mood("night", "dawn", 0.35 + 0.65 * k); G.nightK = 1 - 0.8 * k; }
        if (!me.dead) { me.group.rotation.y = me.yaw; try { CBZ.animChar(me.char, 0, dt); } catch (e) {} } if (dawnT > 7 && !R.end) R.end = count();
      }
      const B = G.el("black");
      if (fadeFn) { fadeT += dt; if (fadeT < 0.45) B.style.opacity = String(fadeT / 0.45); else { B.style.opacity = "1"; const f = fadeFn; fadeFn = null; try { f(); } catch (e) { console.error("[ground]", e); } me.cut = true; me.back = 3; R.up = 0.001; } }
      else if (R.up > 0) { R.up += dt; const q = clamp((R.up - 0.15) / 0.6, 0, 1); B.style.opacity = String(1 - q); if (q >= 1) R.up = 0; }
    };
    // you were not there for the rest of it. It happened all the same.
    function quick() {
      let left = 0; while (wave < WAVES.length) left += WAVES[wave++][1]; for (const w of R.raid) if (w.up) { if (w.state === "in" && w.load > 3) left++; T.away(w); }
      for (let i = 0; i < left; i++) { const m = mark(); for (let k = 0; k < 3; k++) C.blast(m.x + (rnd() - 0.5) * 34, 0.5, m.z + (rnd() - 0.5) * 34, 89, "raid", {}); }
    }
    function dawn() {
      if (me.gun) getOff(); me.lifting = null; { const a = letGo(null); if (a) { a.state = "down"; a.char.seatRef = null; a.pos.y = G.groundAt(a.pos.x, a.pos.z); a.group.rotation.set(0, a.yaw, 0); } } comeUp(); for (const w of R.raid) if (w.up) T.away(w); for (const b of C.falling) b.on = false;
      dawnT = 0; F.allOut(); S.muffle(0); S.drone(0, 1); show("", false, ""); ctl.show(false); G.hud.prompt(null); G.hud.danger(0); G.hud.health(1); for (const l of C.lights) l.on = false; me.flatOn = false; me.dig = null; me.reach = null; me.kn = 0; if (!me.dead) { me.char.pronePose = false; me.char.kneelB = 0; }
      for (const f of C.fires) { f.fuel = Math.min(f.fuel, 26); f.size *= 0.6; }
      // in the street, looking at the nearest house that is not there any more
      let L = null, bd = 1e9; for (const q of G.LOTS) if (C.isDown(q)) { const d = Math.hypot(q.door.x - me.pos.x, q.door.z - me.pos.z) + (C.clock - q.downT < 20 ? 400 : 0);      // (not one that is still coming down)
        if (d < bd) { bd = d; L = q; } }
      if (L && !me.dead) { me.pos.set(L.door.x + L.door.nx * 7, 0, L.door.z + L.door.nz * 7); me.pos.y = G.groundAt(me.pos.x, me.pos.z); me.yaw = Math.atan2(-L.door.nx, -L.door.nz); }
      const s = Math.sin(me.yaw), c = Math.cos(me.yaw); crane = { x: me.pos.x, z: me.pos.z, lx: me.pos.x + s * 6, lz: me.pos.z + c * 6, a: me.yaw + Math.PI - 0.5, y: 1.9, da: 0 };
      // behind you, on whichever side there is no wall; and away from the middle of town as it goes up
      for (let k = 0; k < 17; k++) { const q = me.yaw + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.38, at = function (r, b) { return G.lotAt(crane.x + Math.sin(b) * r, crane.z + Math.cos(b) * r, 0.7); }; if (!at(7, q) && !at(4, q) && !at(7, q + 0.1)) { crane.a = q; break; } }
      crane.da = wrap(Math.atan2(crane.x - CEL.x, crane.z - CEL.z) - crane.a); try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) {}
    }
    R.dawn = function () { fade(dawn); };
    function count() { const n = C.tally(); return { standing: n.standing, houses: n.houses, alive: n.alive, people: n.people, yours: C.log.you.houses, theirs: C.log.all.houses - C.log.you.houses, down: R.down, of: TOTAL, you: !me.dead, dug: F.dug, saved: F.saved }; }
    R.send = send; R.getOn = getOn; R.getOff = getOff; R.lift = lift; R.setDown = setDown; R.goDown = goDown; R.goUp = goUp; R.verb = verb; R.phase = function () { return dawnT >= 0 ? "dawn" : "night"; };
    return R;
  };
})();
