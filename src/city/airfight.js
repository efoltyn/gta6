/* ============================================================
   city/airfight.js — WHAT FLIES BETWEEN TWO AIRCRAFT.

   A cannon that was a die (14 to 38 per cent, wherever his nose was), a missile
   that turned seven radians a second and could be neither fooled nor out-flown,
   and no gun at all for you. Now, for you and for him alike:
   THE GUN. Every round leaves along the nose at 1000 m/s on top of the aircraft's
   own speed and is somewhere at every moment; it hits what it meets. So you aim
   where he will be, and lead() says where that is: the ring in your sight.
   THE SEEKER. A missile follows what it can see: forty-five degrees round its nose,
   and it turns so and so fast, not more. Turn hard across it while it is still a
   few hundred metres off and it goes past; fly straight and it has you.
   FLARES. Burning for three seconds, hotter than an engine for the first two. In
   front of a missile that is still a few hundred metres off it goes for them.
   Too early: it finds you again when they are out. Too late: it is past fooling.

   PUBLIC: CBZ.airFight = {
     fire({ x,y,z, dx,dy,dz, vx,vy,vz, mine, by, dmg, r })   one round; mine = yours
     flares(who, x,y,z, vx,vy,vz)       a burst of them; who = "you" or his record
     seeker(m, who, tp) -> {x,y,z} | null     what missile m goes for; null: nothing any more
     spent(m)                           it has reached a flare: off it goes
     rate(m)                            rad/s it can turn, against an aircraft
     lead(ax,ay,az, avx,avy,avz, bx,by,bz, bvx,bvy,bvz, out) -> { x,y,z, t }  aim there
     live() }
   Uses: CBZ.roundStreak (the look of every round), cityAircraftRayTest / Damage (his
   side), cityPlayerAircraftDamage (yours). Cost: nothing while nobody fights up there.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ || CBZ.airFight) return;
  const V0 = 1000, LIFE = 1.15, CAP = 140;                    // m/s, s, rounds in the air at once
  const HOT = 2.1, BURN = 3.4, FOV = Math.cos(45 * Math.PI / 180), BLIND = 260;      // s, s, what a seeker sees, m: nearer than this it is not fooled
  let seed = 7331; function rnd() { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

  // ---- rounds ----------------------------------------------------------------------
  const R = []; for (let i = 0; i < CAP; i++) R.push({ t: -1 }); let head = 0, n = 0, count = 0;
  function reserve() {
    const q = R[head]; head = (head + 1) % CAP; if (q.t < 0) n++;
    q.target = null; q.visualOnly = false;
    return q;
  }
  // Already spread and carrying the shooter's velocity. Do not apply
  // either twice or echo this shot back to the sender.
  function incoming(craft, x, y, z, vx, vy, vz, dmg, path) {
    const q = reserve();
    q.t = 0; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz;
    q.mine = q.wait = false; q.by = null; q.dmg = dmg; q.r = 4.5;
    q.target = craft; q.bright = (++count) % 2 === 0;
    if (!path) return;
    // Resolve the same moving-body sweep for each already elapsed
    // segment. A miss resumes ordinary flight from its advanced pose.
    for (let i=1; i<path.length; i++) {
      const a = path[i-1], b = path[i], dt = (b.t-a.t)/1000;
      if (crosses(q, a.x,a.y,a.z, vx*dt-(b.x-a.x),vy*dt-(b.y-a.y),vz*dt-(b.z-a.z))) {
        q.t = -1; q.target = null; n--;
        CBZ.cityPlayerAircraftDamage?.(q.dmg, q.x, q.z);
        return;
      }
      q.x += vx*dt; q.y += vy*dt; q.z += vz*dt; q.t += dt;
    }
  }
  function fire(o) {
    const q = reserve();
    const s = o.spread == null ? 0.0035 : o.spread, ax = (rnd() - 0.5) * 2 * s, ay = (rnd() - 0.5) * 2 * s, h = Math.hypot(o.dx, o.dz) || 1;
    const dx = o.dx + o.dz / h * ax, dy = o.dy + ay, dz = o.dz - o.dx / h * ax, l = Math.hypot(dx, dy, dz) || 1;
    q.t = 0; q.x = o.x; q.y = o.y; q.z = o.z; q.vx = dx / l * V0 + (o.vx || 0); q.vy = dy / l * V0 + (o.vy || 0); q.vz = dz / l * V0 + (o.vz || 0);
    q.wait = !o.mine; q.mine = !!o.mine; q.by = o.by || null; q.dmg = o.dmg || 9; q.r = o.r || 4.5; q.bright = (++count) % 2 === 0;
    // The host still sees the pursuit, but a fighter assigned to a guest
    // must not apply that guest's hits to the host's own plane.
    if (CBZ.net?.active && CBZ.net.fireCannon?.(q) && !q.mine) q.visualOnly = true;
  }
  function near(px, py, pz, q, dx, dy, dz, len, r) {
    const cx = px - q.x, cy = py - q.y, cz = pz - q.z, t = Math.max(0, Math.min(len, cx * dx + cy * dy + cz * dz)), ex = dx * t - cx, ey = dy * t - cy, ez = dz * t - cz; return ex * ex + ey * ey + ez * ez < r * r;
  }
  function crosses(q,x,y,z,dx,dy,dz) {
    const len = Math.hypot(dx,dy,dz), scale = len ? 1/len : 0;
    return near(x,y,z,q,dx*scale,dy*scale,dz*scale,len,q.r);
  }
  function step(dt) {
    if (n) for (let i = 0; i < CAP; i++) {
      const q = R[i]; if (q.t < 0) continue; if (q.wait) { q.wait = false; continue; }
      const v = Math.hypot(q.vx, q.vy, q.vz) || 1, dx = q.vx / v, dy = q.vy / v, dz = q.vz / v, len = v * dt; let gone = (q.t += dt) > LIFE;
      if (!gone) {
        if (q.mine) {
          const hit = CBZ.cityAircraftRayTest ? CBZ.cityAircraftRayTest(q.x, q.y, q.z, dx, dy, dz, len) : null;
          if (hit) { gone = true; if (CBZ.cityAircraftDamage) CBZ.cityAircraftDamage(q.dmg, q.x, q.z); if (CBZ.bulletImpact) try { CBZ.bulletImpact(hit, { x: -dx, y: -dy, z: -dz }, { kind: "spark", power: 1.6 }); } catch (e) {} }
        } else if (q.target) {
          const c = q.target;
          if (!CBZ.net?.active || CBZ.player?._aircraft !== c || CBZ.player.dead || c.onGround || c.destroyed || c.lost) gone = true;
          else {
            // Both bodies have moved this frame. Sweep in the aircraft's
            // frame of reference so a crossing jet can't skip a round.
            const a = c.vx || 0, b = c.vy || 0, d = c.vz || 0;
            if (crosses(q, c.pos.x-a*dt, c.pos.y-b*dt, c.pos.z-d*dt,
                (q.vx-a)*dt, (q.vy-b)*dt, (q.vz-d)*dt)) {
              gone = true;
              CBZ.cityPlayerAircraftDamage?.(q.dmg, q.x, q.z);
            }
          }
        } else if (!q.visualOnly) {
          const P = CBZ.player, c = P && !P.dead ? P._aircraft : null;
          if (c && !c.destroyed && near(P.pos.x, P.pos.y, P.pos.z, q, dx, dy, dz, len, q.r)) { gone = true; if (CBZ.cityPlayerAircraftDamage) CBZ.cityPlayerAircraftDamage(q.dmg, q.x, q.z); }
        }
        const fl = CBZ.floorAt ? CBZ.floorAt(q.x + q.vx * dt, q.z + q.vz * dt) || 0 : 0;
        if (!gone && q.y + q.vy * dt < fl) { gone = true; if (CBZ.bulletImpact) try { CBZ.bulletImpact({ x: q.x, y: fl + 0.1, z: q.z }, { x: 0, y: 1, z: 0 }, { kind: "dust", power: 1.4 }); } catch (e) {} }
      }
      const nx = q.x + q.vx * dt, ny = q.y + q.vy * dt, nz = q.z + q.vz * dt;
      if (q.bright && CBZ.roundStreak) CBZ.roundStreak(nx - dx * Math.min(len, 26), ny - dy * Math.min(len, 26), nz - dz * Math.min(len, 26), nx, ny, nz, true, q.mine ? 0xffd27a : 0xff5a2a, 25, dt);
      q.x = nx; q.y = ny; q.z = nz; if (gone) { q.t = -1; q.target = null; n--; }
    }
    for (let i = F.length - 1; i >= 0; i--) {
      const f = F[i]; f.t += dt; if (f.t < 0) continue;
      if (f.t > BURN) { if (f.tube && f.P) f.P.close(f.tube); if (f.spr) f.spr.visible = false; F.splice(i, 1); continue; }
      const k = Math.exp(-1.1 * dt); f.vx *= k; f.vz *= k; f.vy = f.vy * k - 7 * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt; glow(f);
    }
  }
  function lead(ax, ay, az, avx, avy, avz, bx, by, bz, bvx, bvy, bvz, out) {
    const rx = bx - ax, ry = by - ay, rz = bz - az; let t = Math.hypot(rx, ry, rz) / V0;
    for (let k = 0; k < 3; k++) t = Math.hypot(rx + (bvx - avx) * t, ry + (bvy - avy) * t, rz + (bvz - avz) * t) / V0;
    out = out || {}; out.x = bx + (bvx - avx) * t; out.y = by + (bvy - avy) * t; out.z = bz + (bvz - avz) * t; out.t = t; return out;
  }

  // ---- flares -----------------------------------------------------------------------
  const F = [], SPR = [];
  function flares(who, x, y, z, vx, vy, vz) {
    const v = Math.hypot(vx, vz) || 1, sx = vz / v, sz = -vx / v;
    for (let i = 0; i < 4; i++) { const s = i % 2 ? 1 : -1, w = 26 + rnd() * 16; F.push({ who: who, t: -0.11 * i, x: x + vx * 0.11 * i, y: y - 1 + vy * 0.11 * i, z: z + vz * 0.11 * i, vx: vx * 0.55 + sx * s * w, vy: vy * 0.5 - 6, vz: vz * 0.55 + sz * s * w, tube: null, P: null, spr: null }); }
    if (CBZ.sfx) { const P = CBZ.player, d = P && P.pos ? Math.hypot(P.pos.x - x, P.pos.y - y, P.pos.z - z) : 0; CBZ.sfx("whoosh", { dist: d, ghost: true, volume: 0.45, pitch: 1.5 }); }
    return true;
  }
  let GREY = null, tex = null;
  function dot(T) {
    if (tex) return tex;
    // The sprite spans the glare, not the burning pellet. Keep the core
    // small at cockpit distances and let its halo fall off into the sky.
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d"), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.065, "rgba(255,249,231,1)");
    g.addColorStop(0.14, "rgba(255,219,151,0.68)");
    g.addColorStop(0.30, "rgba(255,161,65,0.24)");
    g.addColorStop(0.57, "rgba(255,112,38,0.075)");
    g.addColorStop(1, "rgba(255,98,22,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (tex = new T.CanvasTexture(c));
  }
  function glow(f) {
    const T = window.THREE, root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root; if (!T || !T.Sprite || !root) return;
    if (!f.spr) {
      let s = null; for (let i = 0; i < SPR.length; i++) if (!SPR[i].visible) { s = SPR[i]; break; }
      if (!s) { if (SPR.length > 24) return; s = new T.Sprite(new T.SpriteMaterial({ map: dot(T), color: 0xfff0cf, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); s.userData.fx = true; s.userData.noHit = true; s.raycast = function () {}; root.add(s); SPR.push(s); }
      s.visible = true; f.spr = s;
      if (CBZ.smokeTrail && CBZ.smokeTrail.shared) try { f.P = CBZ.smokeTrail.shared(); f.tube = f.P.open({ w0: 0.3, w1: 2.6, life: 2.4, a0: 0.6, col: GREY || (GREY = new T.Color(0.85, 0.85, 0.85)), rise: 0.3, wind: 0.4, drag: 1.2 }); } catch (e) { f.tube = null; }
      f.lx = f.x; f.ly = f.y; f.lz = f.z;
    }
    const k = Math.max(0, 1 - f.t / BURN), sz = 5.5 * (0.35 + 0.65 * k) * (0.85 + 0.15 * Math.sin(f.t * 61 + f.x)); f.spr.position.set(f.x, f.y, f.z); f.spr.scale.set(sz, sz, 1); f.spr.material.opacity = Math.min(1, k * 1.6);
    if (f.tube) { if (Math.hypot(f.x - f.lx, f.y - f.ly, f.z - f.lz) > 5) { f.P.push(f.tube, f.x, f.y, f.z, 0, 0, 0); f.lx = f.x; f.ly = f.y; f.lz = f.z; } else f.P.head(f.tube, f.x, f.y, f.z); }
  }

  // ---- what a missile goes for -------------------------------------------------------
  const AT = { x: 0, y: 0, z: 0 };
  function sees(m, x, y, z) { const p = m.group.position, dx = x - p.x, dy = y - p.y, dz = z - p.z, d = Math.hypot(dx, dy, dz) || 1; return (dx * m.dir.x + dy * m.dir.y + dz * m.dir.z) / d > FOV ? d : 0; }
  // it has reached what it took for you: it goes off there
  function spent(m) { const f = m.lure, p = m.group.position; return !!f && Math.hypot(f.x - p.x, f.y - p.y, f.z - p.z) < 30; }
  function at(f) { AT.x = f.x; AT.y = f.y; AT.z = f.z; return AT; }
  function seeker(m, who, tp) {
    const f0 = m.lure;
    if (f0) { if (f0.t < BURN && F.indexOf(f0) >= 0 && sees(m, f0.x, f0.y, f0.z)) return at(f0); m.lure = null; }
    const d = tp ? sees(m, tp.x, tp.y, tp.z) : 0;
    if (F.length && (!d || d > BLIND)) for (let i = 0; i < F.length; i++) {
      const f = F[i]; if (f.who !== who || f.t < 0 || f.t > HOT) continue; const e = sees(m, f.x, f.y, f.z);
      if (e > 30 && (!d || e < d + 260)) { m.lure = f; m.fooled = true; return at(f); }
    }
    return d ? tp : null;                      // (out of its sight: it flies on straight)
  }
  const TURN = { mine: 2.7, his: 1.8 };
  function rate(m) { return m.byPlayer ? TURN.mine : TURN.his; }

  /* AFTER THE JETS HAVE MOVED (city/aircraft.js 42), so that a round is held against where he is and not where
     he was one frame ago. A small thing, measured: 49 of 60 at a crossing jet before, 55 now, at twenty frames.
     (Theirs are fired at 42 and wait for the next frame: you move first, at 12.) */
  if (CBZ.onUpdate) CBZ.onUpdate(42.1, function (dt) { if (n || F.length) step(dt || 0); });
  CBZ.airFight = { fire: fire, incoming: incoming, flares: flares, seeker: seeker, spent: spent, rate: rate, TURN: TURN, lead: lead, step: step, V0: V0, live: function () { return { rounds: n, flares: F.length }; },
    clear: function () { for (let i = 0; i < CAP; i++) { R[i].t = -1; R[i].target = null; } n = 0; for (let i = 0; i < F.length; i++) { if (F[i].tube) F[i].P.close(F[i].tube); if (F[i].spr) F[i].spr.visible = false; } F.length = 0; } };
})();
