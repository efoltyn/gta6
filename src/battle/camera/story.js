"use strict";
/* src/battle/camera/story.js — NPC War: THE REPORTER ON THE FIELD.

   The director (camera.js) scores units: who is shooting, who has the kills. It cut
   away from a tank on fire because a tank on fire has stopped shooting, and nobody
   ever saw a crew get out of one. A reporter goes where something is HAPPENING and
   stays until it is over. These are the things worth walking to, each filmed from a
   place on the ground with a clear view of it, on a lens that holds and pans:

     out       a crew climbing out of a burning hull, until the last man is clear
     cook      a hull whose own rounds are going off, until it blows
     down      a helicopter coming down without its engine, from where it will land
     chute     a pilot under his canopy, to the ground
     incoming  the last two seconds of a mortar round, from beside the men under it
     tube      a mortar crew at work while they fire for effect
     flare     the ground when a flare opens over it
     mud       a truck digging itself out
     shove     a tank putting its nose on a wreck and pushing it off its way

   When it is over he walks the field: the wrecks, the ground where most of them
   fell, the guns, one after another, slowly, and no more fighting.

   camera.js stepDirector asks storyWanted() and hands the frame to frameStory().
   He reads the battle's own lists. The battle never calls him. */
const STORY = { cur: null, at: -99, look: -99, seen: new WeakSet(), sites: null, n: 0 };
const _stP = { x: 0, y: 0, z: 0 };

const storyFloor = function (x, z) {
  return MAP.water ? MAP.camFloor(x, z) : MAP.groundAt(x, z);
};
// can the lens at (x, y, z) see that point
function storyClear(x, y, z, p, py) {
  if (CBZ.micro.segmentBlocked && CBZ.micro.segmentBlocked(x, y, z, p.x, py, p.z)) return false;
  return !(HOST.terrainLos && terrainBlocked(x, y, z, p.x, py, p.z));
}
// somewhere to stand: `dist` off it, `h` over the ground, as near to the bearing asked for as there is a clear view from
function storyStand(p, py, dist, h, yaw) {
  for (let r = 0; r < 2; r++)
    for (let k = 0; k < 9; k++) {
      const a = yaw + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.42,
        d = dist * (r ? 0.66 : 1),
        x = p.x + Math.sin(a) * d,
        z = p.z + Math.cos(a) * d,
        y = storyFloor(x, z) + h;
      if (underRoof(x, y, z) || !storyClear(x, y, z, p, py)) continue;
      // never inside a hull or a man's face
      let in_ = false;
      for (let i = 0; i < men.length && !in_; i++) {
        const m = men[i];
        if (!m.group || !m.group.visible) continue;
        const q = m.vehicle ? (m.vlen || 3) + 1.2 : 0.9;
        if (Math.abs(m.pos.x - x) < q && Math.abs(m.pos.z - z) < q && Math.abs(m.pos.y - y) < 4) in_ = true;
      }
      if (!in_) return { x: x, y: y, z: z };
    }
  return null;
}

/* ============================================================ WHAT IS HAPPENING
   w: how much it is worth leaving something else for. at(): what the lens is on, now.
   done(): it is over. hold: how long he stays after that. frame: metres of world the
   picture holds, top to bottom, at the subject. */
function storyScan() {
  const M = CBZ.npcwar.machines,
    N = CBZ.npcwar.sky,
    G = CBZ.npcwar.mortars;
  if (!M) return null;
  let best = null;
  const put = function (s) {
    if (!STORY.seen.has(s.key) && (!best || s.w > best.w)) best = s;
  };
  // on fire, and what is in it
  M.busy.forEach(function (u) {
    const c = u.cook;
    if (!c || !c.dur || c.done || u.air) return;
    put({
      kind: "cook",
      w: 12,
      key: c,
      p: u.pos,
      dist: 38,
      h: 1.5,
      yaw: Math.atan2(cam.focus.x - u.pos.x, cam.focus.z - u.pos.z),
      frame: 15,
      wide: 26,
      max: 11,
      hold: 4.2,
      at: function (o) {
        o.x = u.pos.x;
        o.y = u.pos.y + 3.6;
        o.z = u.pos.z;
      },
      done: function () {
        return c.done;
      },
    });
  });
  const K = M.wrecks;
  if (K)
    for (let i = 0; i < K.length; i++) {
      const w = K[i],
        u = w.by;
      if (!u || simT - w.byT > 0.3) continue;
      const mx = (u.pos.x + w.u.pos.x) / 2,
        mz = (u.pos.z + w.u.pos.z) / 2;
      put({
        kind: "shove",
        w: 8,
        key: w,
        p: { x: mx, z: mz },
        dist: 19,
        h: 1.1,
        yaw: u.h + 0.95,
        frame: 7.5,
        max: 9,
        hold: 1.6,
        pan: 0.35,
        at: function (o) {
          o.x = (u.pos.x + w.u.pos.x) / 2;
          o.y = u.pos.y + 1.5;
          o.z = (u.pos.z + w.u.pos.z) / 2;
        },
        done: function () {
          return simT - w.byT > 0.8;
        },
      });
    }
  let hull = null,
    side = 1;
  for (let i = 0; i < men.length; i++) {
    const m = men[i],
      x = m._exit;
    if (x && !x.post && !x.quiet && x.u && !m.dead && (!hull || (x.u.blaze && !hull.blaze))) {
      hull = x.u;
      side = x.side || 1;
    }
    if (m.gliding && m.fall) {
      const g = m.fall,
        agl = m.pos.y - MAP.groundAt(m.pos.x, m.pos.z);
      if (agl < 14) continue;
      const t = agl / (g.mode === "spin" ? 8.5 : 9.5),
        x1 = m.pos.x + Math.sin(g.h) * g.v * t * 0.8,
        z1 = m.pos.z + Math.cos(g.h) * g.v * t * 0.8;
      put({
        kind: "down",
        w: 14,
        key: m,
        p: { x: x1, z: z1 },
        py: MAP.groundAt(x1, z1) + 3,
        dist: 46,
        h: 1.6,
        yaw: g.h + 1.9,
        frame: bodySize(m) * 4.6,
        max: 18,
        hold: 3.6,
        pan: 0.2,
        at: function (o) {
          o.x = m.pos.x;
          o.y = m.pos.y + 1.6;
          o.z = m.pos.z;
        },
        done: function () {
          return !m.gliding;
        },
      });
    }
    if (m._bog)
      put({
        kind: "mud",
        w: 3,
        key: m._bog,
        p: m.pos,
        dist: 8.5,
        h: 0.9,
        yaw: m.h + Math.PI - 0.7,
        frame: 4.6,
        max: 6,
        hold: 1.4,
        at: function (o) {
          o.x = m.pos.x;
          o.y = m.pos.y + 1;
          o.z = m.pos.z;
        },
        done: function () {
          return !m._bog || m.dead;
        },
      });
  }
  if (hull) {
    const u = hull,
      H = u.vheight || 2.4,
      a = u.h + (side > 0 ? 1 : -1) * 1.15; // (off its quarter, on the side they come down)
    put({
      kind: "out",
      w: u.blaze || u.dead ? 11 : 6,
      key: u,
      p: u.pos,
      dist: 10 + (u.vlen || 3) * 1.1,
      h: 1.15,
      yaw: a,
      frame: 5.4,
      max: 12,
      hold: 2.2,
      pan: 0.45,
      at: function (o) {
        let n = 1,
          x = u.pos.x,
          y = u.pos.y + H * 0.6,
          z = u.pos.z;
        for (let i = 0; i < men.length; i++) {
          const m = men[i];
          if (m._exit && m._exit.u === u && !m.dead) {
            x += m.pos.x * 2;
            y += (m.pos.y + 1) * 2;
            z += m.pos.z * 2;
            n += 2;
          }
        }
        o.x = x / n;
        o.y = y / n;
        o.z = z / n;
      },
      done: function () {
        for (let i = 0; i < M.out.length; i++) if (M.out[i].u === u) return false;
        for (let i = 0; i < men.length; i++) if (men[i]._exit && men[i]._exit.u === u) return false;
        return true;
      },
    });
  }
  const C = M.chutes;
  if (C)
    for (let i = 0; i < C.length; i++) {
      const c = C[i],
        m = c.m;
      if (!(c.open > 0.5)) continue;
      const gy = MAP.groundAt(m.pos.x, m.pos.z),
        t = (m.pos.y - gy) / 6;
      if (t < 2 || t > 26) continue;
      const x = m.pos.x + 0.9 * t,
        z = m.pos.z + 0.45 * t;
      put({
        kind: "chute",
        w: 7,
        key: c,
        p: { x: x, z: z },
        py: MAP.groundAt(x, z) + 4,
        dist: 32,
        h: 1.5,
        yaw: crand() * 6.28,
        frame: 15,
        max: 12,
        hold: 2.4,
        at: function (o) {
          o.x = m.pos.x;
          o.y = m.pos.y + 3 * Math.min(1, (m.pos.y - gy) / 12) + 1;
          o.z = m.pos.z;
        },
        done: function () {
          return C.indexOf(c) < 0;
        },
      });
    }
  if (G)
    for (let i = 0; i < G.sections.length; i++) {
      const S = G.sections[i];
      if (S.st !== "effect" || !S.tgt) continue;
      const T = S.tubes.find(function (q) {
        return q.busy > 2 && q.t < 0.4;
      });
      if (!T) continue;
      const y = T.g.position.y;
      put({
        kind: "tube",
        w: 6,
        key: S.tgt,
        p: T.g.position,
        dist: 4.9,
        h: 1.3,
        yaw: T.yaw - 2.1,
        frame: 3.1,
        max: 7.6,
        hold: 0.8,
        at: function (o) {
          o.x = T.g.position.x;
          o.y = y + 1.12;
          o.z = T.g.position.z;
        },
        done: function () {
          return !T.busy;
        },
      });
    }
  for (let i = 0; i < rockets.length; i++) {
    const r = rockets[i];
    if (!r.shell || !r.warned || !r.at) continue;
    let n = 0;
    for (let k = 0; k < men.length; k++) {
      const m = men[k];
      if (!m.dead && !m.vehicle && Math.hypot(m.pos.x - r.at.x, m.pos.z - r.at.z) < 26) n++;
    }
    if (n < 2) continue;
    const q = r.at,
      y = MAP.groundAt(q.x, q.z);
    put({
      kind: "incoming",
      w: 8 + Math.min(3, n * 0.3),
      key: r,
      p: q,
      dist: 25,
      h: 1.15,
      yaw: Math.atan2(r.vel.x, r.vel.z) + 1.5,
      frame: 7.5,
      wide: 12,
      max: 5,
      hold: 3,
      at: function (o) {
        o.x = q.x;
        o.y = y + 1.3;
        o.z = q.z;
      },
      done: function () {
        return rockets.indexOf(r) < 0;
      },
    });
  }
  if (N && N.dark)
    for (let i = 0; i < N.flares.length; i++) {
      const f = N.flares[i];
      if (!f.open || simT - f.at > 2) continue;
      const y = MAP.groundAt(f.x, f.z),
        t = teamCOM[f.team] || cam.focus;
      put({
        kind: "flare",
        w: 5,
        key: f,
        p: { x: f.x, z: f.z },
        py: y + 4,
        dist: 66,
        h: 4.5,
        yaw: Math.atan2(t.x - f.x, t.z - f.z),
        frame: 34,
        max: 7.5,
        hold: 0,
        push: 1.2,
        at: function (o) {
          o.x = f.x;
          o.y = y + 5;
          o.z = f.z;
        },
      });
    }
  return best;
}

/* AFTER IT: where the field is worst. The wrecks nearest the middle of it, the two
   places where the most men lie, the other side's guns, and up. */
function storySites() {
  const L = [],
    add = function (x, z, frame, dist, h) {
      for (let i = 0; i < L.length; i++) if (Math.hypot(L[i].x - x, L[i].z - z) < 22) return false;
      L.push({ x: x, z: z, frame: frame, dist: dist, h: h });
      return true;
    };
  const D = [],
    W = [];
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    if (!m.dead) continue;
    if (m.vehicle) {
      if (!m.drone && m.group && m.group.visible) W.push(m);
    } else D.push(m.pos.x, m.pos.z);
  }
  if (MASS.on && STORE.cols) {
    const C = STORE.cols,
      n = STORE.rows || 0,
      st = Math.max(1, Math.ceil(n / 1500));
    for (let r = 0; r < n; r += st) if (C.life[r] === 4) D.push(C.x[r], C.z[r]);
  }
  const mid = warMid();
  W.sort(function (a, b) {
    return Math.hypot(a.pos.x - mid.x, a.pos.z - mid.z) - Math.hypot(b.pos.x - mid.x, b.pos.z - mid.z);
  });
  const thick = function () {
    let bx = 0,
      bz = 0,
      bn = 2;
    for (let i = 0; i < D.length; i += 2 * Math.max(1, Math.floor(D.length / 400))) {
      let n = 0;
      for (let j = 0; j < D.length; j += 2) if (Math.abs(D[j] - D[i]) < 11 && Math.abs(D[j + 1] - D[i + 1]) < 11) n++;
      if (
        n > bn &&
        !L.some(function (q) {
          return Math.hypot(q.x - D[i], q.z - D[i + 1]) < 30;
        })
      ) {
        bn = n;
        bx = D[i];
        bz = D[i + 1];
      }
    }
    return bn > 2 ? add(bx, bz, 5.5, 13, 0.95) : false;
  };
  if (W[0]) add(W[0].pos.x, W[0].pos.z, bodySize(W[0]) * 3.2, 15, 1.1);
  thick();
  if (W[1]) add(W[1].pos.x, W[1].pos.z, bodySize(W[1]) * 3.2, 17, 1.7);
  thick();
  if (W[2]) add(W[2].pos.x, W[2].pos.z, bodySize(W[2]) * 3, 15, 1);
  const G = CBZ.npcwar.mortars;
  if (G) for (let i = 0; i < G.sections.length; i++) if (G.sections[i].team !== winner) add(G.sections[i].x, G.sections[i].z, 5, 12, 1.3);
  return L;
}
function storyField() {
  if (!STORY.sites) STORY.sites = storySites();
  const q = STORY.sites.shift();
  if (!q) return null;
  const y = MAP.groundAt(q.x, q.z),
    V = CBZ.npcwar.sunDir,
    a = V ? Math.atan2(V.x, V.z) + (STORY.n++ & 1 ? 0.75 : -0.75) : crand() * 6.28; // (into the light, a little off it)
  return {
    kind: "field",
    w: 99,
    key: q,
    p: q,
    py: y + 1.2,
    dist: q.dist,
    h: q.h,
    yaw: a + Math.PI,
    frame: q.frame,
    max: 8.5,
    hold: 0,
    push: 0.42,
    at: function (o) {
      o.x = q.x;
      o.y = y + 0.9;
      o.z = q.z;
    },
  };
}

/* ============================================================ THE CUT */
// stepDirector asks: is there something to go to. `cut`: the shot in hand is over anyway
function storyWanted(cut) {
  if (cam.mode !== "auto" || cam.holdT > 0 || cam.shot === "round" || cam.pend) return null;
  let s;
  if (over) s = cut ? storyField() : null;
  else {
    if (simT < STORY.look && simT > STORY.look - 2) return null;
    STORY.look = simT + 0.35;
    s = storyScan();
    if (!s) return null;
    const on = cam.shot === "story" && STORY.cur,
      since = simT - STORY.at;
    if (on && !cut && s.w < STORY.cur.w + 4) return null;
    if (s.w < 11 && (since < 10 || simT - (cam.cutT || -9) < 2.2)) return null;
    if (since >= 0 && since < 3) return null;
  }
  if (!s) return null;
  const py = s.py != null ? s.py : (s.at(_stP), _stP.y),
    e = storyStand(s.p, py, s.dist, s.h, s.yaw + (crand() - 0.5) * 0.3);
  if (!e) {
    if (over) return storyWanted(cut);
    return null;
  }
  STORY.seen.add(s.key);
  s.eye = e;
  return s;
}
function storyCut(s) {
  if (cam.followM) SEEN.set(cam.followM, simT);
  STORY.cur = s;
  STORY.at = cam.cutT = simT;
  cam.cuts++;
  cam.anchor = cam.tri = cam.round = cam.followM = null;
  cam.shot = "story";
  cam.sinceWide++;
  cam.holdT = 0;
  cam.cutAt = simT + s.max;
  cam.ease = 0.012;
  s.at(_stP);
  s.x = _stP.x;
  s.y = _stP.y;
  s.z = _stP.z;
  s.fr = s.frame;
  frameStory(0);
  cam.snap = true;
  cam._lastShot = "story";
  cam._lastSide = cam.side;
}
function frameStory(dt) {
  const s = STORY.cur,
    k = dt > 0 ? 1 - Math.exp(-dt / (s.pan || 0.16)) : 1;
  s.at(_stP);
  s.x += (_stP.x - s.x) * k;
  s.y += (_stP.y - s.y) * k;
  s.z += (_stP.z - s.z) * k;
  if (s.push && dt > 0) {
    // a slow walk sideways past it
    const dx = s.x - s.eye.x,
      dz = s.z - s.eye.z,
      d = Math.hypot(dx, dz) || 1,
      v = s.push * dt * cam.side,
      x = s.eye.x + (dz / d) * v,
      z = s.eye.z - (dx / d) * v,
      y = storyFloor(x, z) + s.h;
    s.eye.x = x;
    s.eye.z = z;
    s.eye.y += (y - s.eye.y) * Math.min(1, dt * 2);
  }
  const dx = s.x - s.eye.x,
    dy = s.y - s.eye.y,
    dz = s.z - s.eye.z,
    hd = Math.hypot(dx, dz),
    d = Math.hypot(hd, dy) || 1;
  if (!cam.fpEye) cam.fpEye = V();
  cam.fpEye.set(s.eye.x, s.eye.y, s.eye.z);
  cam.fpDir = Math.atan2(dx, dz);
  cam.fpUp = Math.max(-1.2, Math.min(1.35, Math.atan2(dy, Math.max(0.01, hd))));
  cam.fpRoll = 0;
  if (s.over && s.wide) s.fr += (s.wide - s.fr) * Math.min(1, dt * 1.4); // (it has gone up: room for it)
  cam.wFov = Math.max(6, Math.min(52, (2 * Math.atan((s.fr * 0.5) / d) * 180) / Math.PI));
  if (dt === 0) cam.fov = cam.wFov;
  cam.wFocus.set(s.x, s.y - 1.2, s.z);
  if (!s.over && s.done && s.done()) {
    s.over = true;
    cam.cutAt = simT + s.hold;
  }
}
