/* Send a cannon round in flight, never a damage claim. The receiving pilot
   runs the same swept contact test against their own live aircraft. */
(function () {
  "use strict";
  const C = window.CBZ, net = C && C.net;
  if (!net) return;
  const peers = [], seen = new Map();
  let sequence = 0;
  function flying(r, now) {
    return r && !r.dead && !r.loading && r.fly && now - r.fly.up < 500 && r.carWay.last();
  }
  function candidate(q, now) {
    peers.length = 0;
    C.netRemoteList?.(peers);
    let nearest = Infinity, target = null;
    const speed = Math.hypot(q.vx, q.vy, q.vz);
    for (const r of peers) {
      const p = flying(r, now);
      if (!p) continue;
      const x = p.x - q.x, y = p.y - q.y, z = p.z - q.z;
      const along = (x*q.vx + y*q.vy + z*q.vz) / speed;
      if (along <= 0 || along >= nearest || along > 1750) continue;
      // Allow for a crossing target and a stale position. A single round
      // can reach one pilot, even if there are several in formation.
      const reach = 25 + Math.min(450, Math.abs(p.v)) * (0.2 + along / speed);
      if (x*x + y*y + z*z - along*along > reach*reach) continue;
      nearest = along; target = r.id;
    }
    return target;
  }
  net.fireCannon = function (q) {
    if (!net.active || C.game.mode !== "city") return false;
    const now = performance.now();
    let id;
    if (q.mine) {
      const c = C.player?._aircraft;
      if (!c || c.destroyed || c.onGround || !C.cityIsFighter?.(c)) return false;
      id = candidate(q, now);
    } else {
      const suspect = q.by && net.isHost() && C.armyHunt?.fugitive?.();
      if (!suspect || !(C.netWanted?.(suspect.id) >= 5) || !flying(suspect.actor, now)) return false;
      id = suspect.id;
    }
    if (id == null || id === net.id || !net.players.has(id)) return false;
    const b = [q.x,q.y,q.z,q.vx,q.vy,q.vz].map(v => Math.round(v * 10));
    net.sendEv({ e: "airgun", to: id, n: Math.round(now), s: ++sequence, b, ai: q.mine ? undefined : 1 });
    return true;
  };

  /* A ROUND FROM A GUN IN THE HAND meets another player's aircraft where it is drawn here:
     its fuselage, its wing, its fin (of a helicopter the cabin and the boom). Whoever fires
     says what he hit, as with a body (net.js "pvp"), and the pilot's own machine takes it. */
  const inv = new THREE.Matrix4(), o = new THREE.Vector3(), d = new THREE.Vector3(), rows = [];
  function box(x0, x1, y0, y1, z0, z1, max) {
    let near = 0, far = max;
    for (const [p, v, a, b] of [[o.x, d.x, x0, x1], [o.y, d.y, y0, y1], [o.z, d.z, z0, z1]]) {
      if (Math.abs(v) < 1e-9) { if (p < a || p > b) return -1; continue; }
      const s = (a - p) / v, t = (b - p) / v;
      near = Math.max(near, Math.min(s, t)); far = Math.min(far, Math.max(s, t));
      if (near > far) return -1;
    }
    return near;
  }
  function hitBullet(dmg, x, z, r) { net.sendEv({ e: "airhit", to: r.id, dmg: Math.round(dmg), x: Math.round(x), z: Math.round(z) }); }
  C.netAirRay = function (eye, dir, max) {
    let best = max, rec = null;
    rows.length = 0; C.netRemoteList?.(rows);
    for (const r of rows) {
      const vis = r.fly && !r.dead && !r.loading && r.carVis, D = vis && vis.userData.aircraftDims; if (!D) continue;
      vis.updateWorldMatrix(true, false); inv.copy(vis.matrixWorld).invert();
      o.copy(eye).applyMatrix4(inv); d.copy(dir).transformDirection(inv);
      const heli = /^heli/.test(r.fly.type), L = D.length / 2, H = D.height, w = Math.max(0.7, heli ? H * 0.28 : H * 0.2);
      const parts = heli
        ? [[-w, w, 0.2, H * 0.72, -L * 0.2, L * 0.55], [-0.35, 0.35, H * 0.3, H * 0.7, -L, -L * 0.2]]
        : [[-w, w, H * 0.12, H * 0.62, -L, L], [-D.span / 2, D.span / 2, H * 0.2, H * 0.45, -L * 0.35, L * 0.25], [-0.3, 0.3, H * 0.4, H, -L, -L * 0.6]];
      for (const p of parts) { const t = box(...p, best); if (t >= 0 && t < best) { best = t; rec = r; } }
    }
    return rec && { dist: best, x: eye.x + dir.x * best, y: eye.y + dir.y * best, z: eye.z + dir.z * best, rec, hitBullet };
  };
  net.onEv("airhit", function (m) {
    if (m.to !== net.id || !(m.dmg > 0 && m.dmg < 1000) || !net.players.has(m.id) || C.player?.dead) return;
    C.cityPlayerAircraftDamage?.(m.dmg, +m.x || 0, +m.z || 0);
  });

  // A sliding bitmap accepts reordered rounds once. Preserve the upper
  // bound even when the older copy arrives after the window moved on.
  function accept(id, seq, now, ai) {
    const key = ai ? -id : id;
    let r = seen.get(key);
    if (!r) { r = { high: 0, mask: 0, at: now, tokens: 6 }; seen.set(key, r); }
    const gap = seq - r.high;
    if (gap <= -32 || (gap <= 0 && (r.mask & (1 << -gap)))) return false;
    if (gap > 0) {
      r.mask = gap >= 32 ? 0 : r.mask << gap;
      r.high = seq;
    }
    r.mask |= 1 << (r.high - seq);
    r.tokens = Math.min(6, r.tokens + (now - r.at) * (ai ? 0.060 : 0.023));
    r.at = now;
    if (r.tokens < 1) return false;
    r.tokens--;
    return true;
  }
  net.on("welcome", () => seen.clear());
  net.on("_offline", () => seen.clear());
  net.on("leave", m => { seen.delete(m.id); seen.delete(-m.id); });
  net.onEv("airgun", function (m) {
    const P = C.player, c = P && P._aircraft, ai = m.ai === 1;
    if (!net.active || m.to !== net.id || m.id === net.id || !net.players.has(m.id) ||
        C.game.mode !== "city" || P?.dead || !c || c.onGround || c.destroyed || c.lost ||
        !Number.isSafeInteger(m.s) || m.s < 1 || !Number.isSafeInteger(m.n) ||
        !Array.isArray(m.b) || m.b.length !== 6 || !m.b.every(Number.isSafeInteger)) return;
    const now = performance.now(), [x,y,z,vx,vy,vz] = m.b.map(v => v / 10);
    const speed = Math.hypot(vx,vy,vz);
    if (speed < 900 || speed > 1480 || Math.hypot(x-c.pos.x,y-c.pos.y,z-c.pos.z) > 1750) return;
    let pilot;
    if (ai) {
      if (m.id !== net.hostId || !(C.netWanted?.(net.id) >= 5)) return;
    } else {
      const r = C.netRemoteActor?.(m.id), p = flying(r, now);
      if (!p || (r.fly.type !== "jet" && r.fly.type !== "f35" && !C.isFighterUnit?.(r.fly.type))) return;
      const ms = Math.abs(p.n - m.n);
      if (!(ms <= 350) || Math.hypot(x-p.x,y-p.y,z-p.z) > 18 + ms * 0.48 ||
          Math.abs(speed - 1000 - p.v) > 85) return;
      // Fighters fire along local +Z. Leave room for bank, network
      // jitter and the built-in lead assist, but never a shot backwards.
      const [a,b,d,w] = r.fly.q;
      const dot = 2*(a*d+b*w)*vx + 2*(b*d-a*w)*vy + (1-2*(a*a+b*b))*vz;
      if (!(dot > 0.78 * speed)) return;
      pilot = r;
    }
    if (!accept(m.id, m.s, now, ai)) return;
    // Count only time the projectile could already have flown. The
    // reciprocal baseline cancels the offset between the two pilot clocks.
    let path;
    const baseline = pilot?.clock?.baseline?.();
    if (Number.isFinite(baseline) && net.cannonPath) {
      const f = pilot.fly;
      const transit = f.up-f.sampled < 4000 && Number.isFinite(f.other)
        ? Math.max(0, Math.min(85, (baseline+f.other)*0.42)) : 0;
      const elapsed = Math.max(0, Math.min(90, now-m.n-baseline+transit));
      path = net.cannonPath(c, now, elapsed);
    }
    C.airFight?.incoming?.(c,x,y,z,vx,vy,vz,ai ? 5 : 18,path);
  });
})();
