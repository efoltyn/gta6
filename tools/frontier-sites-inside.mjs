// tools/frontier-sites-inside.mjs: the places between Frontier's towns (src/frontier/sites*.js), looked over for what a builder
// does not see in his own numbers. Each is raised in Node at the origin, as it stands before it is one geometry. No page, half a minute.
//
//     node tools/frontier-sites-inside.mjs              every place and the two lighthouses
//     node tools/frontier-sites-inside.mjs baths lodge  these
//     node tools/frontier-sites-inside.mjs walk [names]  only the walk through them, a few seconds
//
//   WALK     a room, a door, a floor, the foot or the head of a stair that a body cannot get to on its feet, or a gap in the floor:
//            the player's own, .76 m wide, stepping .45 up or down, every door open, let loose in front of the place
//   NAN      a piece with a corner that is no number: it is not drawn at all
//   NOPAINT  a piece in a paint nobody mixed
//   EXPOSED  a room whose walls or ceiling are the outside of something: a neighbour's roof, bare boards, snow
//   WINDOW   a window with furniture, a board or a clock against it
//   DOOR     something solid within a step of a doorway
//   FLICKER  two paints in one plane, looking the same way, over each other, and nothing in front of them
//
// It fails (exit 1) on NAN, NOPAINT and WALK: the rest are to be looked at, a room may be meant to have a stone wall.
import fs from "node:fs";
import { loadGame } from "./lib/city-node.mjs";
const say1 = (s) => fs.writeSync(1, s + "\n");                     // (the game's console is not ours to print on)
const G = loadGame({ frontier: true }), C = G.CBZ, F = C.frontier, THREE = G.THREE || C.THREE || globalThis.THREE;
const quick = process.argv[2] === "walk", only = process.argv.slice(quick ? 3 : 2), AX = [0, 1, 2], XYZ = "xyz", f2 = (v) => v.toFixed(2);
let bad = 0, open = 0;

// ---- the walls as they were asked for: their holes, their linings
const WALLS = [], SKINS = new Set(["roof", "snow"]), wall0 = F.SiteHand.prototype.wall;
F.SiteHand.prototype.wall = function (o) {
  const X = Math.abs(o.x1 - o.x0) > Math.abs(o.z1 - o.z0);
  WALLS.push({ o, X, at: X ? o.z0 : o.x0, a: X ? Math.min(o.x0, o.x1) : Math.min(o.z0, o.z1), b: X ? Math.max(o.x0, o.x1) : Math.max(o.z0, o.z1), s: o.s, t: o.t || .2 });
  for (const h of o.holes || []) if ((h.is === "open" || h.is === "roll" || h.is === "slit") && h.w > .6 && h.y1 - h.y0 > 1.75 && !h.shut) doorway(this, X, (X ? o.z0 : o.x0) + o.s * (o.t || .2) / 2, h);
  if (o.in && o.in !== o.k) SKINS.add(o.k); return wall0.call(this, o);
};
// ---- where somebody should be able to stand: [what, x, z, y, how near] and floors [x0, x1, z0, z1, y]
const GOALS = [], FLOORS = [], hand = F.SiteHand.prototype, was = { stair: hand.stair, winder: hand.winder, floor: hand.floor, hang: hand.hang };
hand.stair = function (o) {
  const X = o.to[0] === "x", s = o.to[1] === "+" ? 1 : -1, r = was.stair.call(this, o), at = (a) => this.w(o.x + (X ? s * a : 0), o.z + (X ? 0 : s * a)), n = "stair " + o.to + " from " + f2(o.x) + "," + f2(o.z);
  for (const [w, a, y] of [["foot", -.42, o.y0], ["middle", r.run / 2, (o.y0 + o.y1) / 2], ["head", r.run + .42, o.y1]]) GOALS.push([n + ", its " + w, ...at(a), this.oy + y, .5]); return r;
};
hand.winder = function (o) {
  const R = typeof o.r1 === "function" ? o.r1 : () => o.r1, q = (u, y) => { const a = ((o.a0 || 0) + u) * 2 * Math.PI, r = (o.r0 + R(y)) / 2; return this.w(o.x + Math.sin(a) * r, o.z + Math.cos(a) * r); };
  for (const [w, u] of [["foot", 0], ["middle", .5], ["head", 1]]) { const y = o.y0 + (o.y1 - o.y0) * u; GOALS.push(["round stair, its " + w, ...q(o.turns * u, y), this.oy + y, .6]); } return was.winder.call(this, o);
};
hand.floor = function (k, x0, x1, z0, z1, y, ...o) { const a = this.w(x0, z0), b = this.w(x1, z1); if (Math.min(x1 - x0, z1 - z0) > .8) FLOORS.push([Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), this.oy + y, k]); return was.floor.call(this, k, x0, x1, z0, z1, y, ...o); };
const DOORS = [], doorway = (S, X, at, h) => { const n = "the door \"" + (h.label || h.is) + "\" at " + (X ? f2(h.c) + "," + f2(at) : f2(at) + "," + f2(h.c)); DOORS.push([n, [-1, 0, 1].map((e) => S.w(X ? h.c : at + e * .75, X ? at + e * .75 : h.c)), S.oy + h.y0]); };
hand.hang = function (X, v, h, o) { doorway(this, X, v, h); return was.hang.call(this, X, v, h, o); };
const inWall = (p) => WALLS.some((w) => {
  const u = w.X ? p[0] : p[2], d = ((w.X ? p[2] : p[0]) - w.at) * w.s;
  return d > -1e-4 && d < w.t + (w.o.in ? .0181 : 1e-4) && u > w.a && u < w.b && p[1] > (w.o.y0 || 0) - 1e-4 && p[1] < w.o.y1 + 1e-4 && !(w.o.holes || []).some((h) => !h.blind && Math.abs(u - h.c) < h.w / 2 - 1e-4 && p[1] > h.y0 + 1e-4 && p[1] < h.y1 - 1e-4);
});

// ---- its pieces as triangles: [paint, which hand, the piece, its box, corners]
function pieces(hands) {
  const L = []; for (const [who, S] of hands) for (const k in S.K.bk) for (const g of S.K.bk[k]) {
    const p = (g.index ? g.toNonIndexed() : g).attributes.position; g.computeBoundingBox();
    const T = []; for (let i = 0; i < p.count; i += 3) T.push([0, 1, 2].map((j) => [p.getX(i + j), p.getY(i + j), p.getZ(i + j)]));
    L.push({ k, who, g, S, T, b: g.boundingBox, n: g.attributes.position.count });
  } return L;
}
const cut = (P, side) => { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], p = side(a), q = side(b); if (p >= 0) o.push(a); if (p >= 0 !== q >= 0) { const t = p / (p - q); o.push(a.map((v, k) => v + (b[k] - v) * t)); } } return o; };
const flat = (P, c) => { let q = 0; for (let m = 0; m < P.length; m++) { const u = P[m], v = P[(m + 1) % P.length]; q += u[c[0]] * v[c[1]] - v[c[0]] * u[c[1]]; } return Math.abs(q) / 2; };
const apart = (b, B) => b.max.x < B[0][0] || b.min.x > B[0][1] || b.max.y < B[1][0] || b.min.y > B[1][1] || b.max.z < B[2][0] || b.min.z > B[2][1];

function windows(L, hands, say) {
  for (const W of WALLS) for (const h of W.o.holes || []) {
    if (h.blind || h.glass === 0 || h.is === "roll") continue;
    const inner = W.at + W.s * W.t, box = (d0, d1, u0, u1, y0, y1) => { const q = [Math.min(d0, d1), Math.max(d0, d1)]; return W.X ? [[u0, u1], [y0, y1], q] : [q, [y0, y1], [u0, u1]]; };
    const tag = (W.X ? "x " : "z ") + h.c.toFixed(1) + " y " + h.y0.toFixed(1) + ".." + h.y1.toFixed(1) + (W.X ? " z " : " x ") + W.at.toFixed(1);
    if (h.is === "win" || h.is === "slit" || !h.is) {
      const B = box(inner + W.s * .04, inner + W.s * .55, h.c - h.w / 2 + .06, h.c + h.w / 2 - .06, h.y0 + .1, h.y1 - .08), all = (h.w - .12) * (h.y1 - h.y0 - .18), c = W.X ? [0, 1] : [2, 1], hit = {};
      for (const q of L) if (!apart(q.b, B)) for (let P of q.T) { for (const a of AX) { P = cut(P, (v) => v[a] - B[a][0]); P = cut(P, (v) => B[a][1] - v[a]); } if (P.length > 2) hit[q.k] = (hit[q.k] || 0) + flat(P, c) / 2; }      // (front and back)
      const l = Object.keys(hit).filter((k) => hit[k] / all > .08); if (l.length) say("WINDOW", tag + "  behind " + l.map((k) => k + " " + (100 * hit[k] / all).toFixed(0) + "%").join(", "));
      for (const [, S] of hands) {
        const over = (x, y, z, w, hh) => { const u = W.X ? x : z, d = W.X ? z : x, D = B[W.X ? 2 : 0]; return d > D[0] - .08 && d < D[1] && Math.min(u + w / 2, h.c + h.w / 2) - Math.max(u - w / 2, h.c - h.w / 2) > .04 && Math.min(y + hh / 2, h.y1) - Math.max(y - hh / 2, h.y0) > .04; };
        for (const id in S.B || {}) for (const b of S.B[id].list) if (Math.abs(Math.cos(b.yaw)) > .7 === W.X && over(b.x, b.y, b.z, b.w, b.h)) say("WINDOW", tag + "  under a board at " + [b.x, b.y, b.z].map(f2));
        for (const b of S.dials || []) if (over(b.x, b.y, b.z, 2 * (b.r || .25), 2 * (b.r || .25))) say("WINDOW", tag + "  under a clock");
      }
    } else for (const e of [-1, 1]) {
      const d = e < 0 ? W.at - W.s * .08 : inner + W.s * .08, B = box(d, d + e * W.s * .75, h.c - h.w / 2 + .12, h.c + h.w / 2 - .12, h.y0 + .5, h.y0 + 1.9);
      for (const [, S] of hands) for (const k of S.K.cols) if (!k.door && !(k.maxX < B[0][0] || k.minX > B[0][1] || k.maxZ < B[2][0] || k.minZ > B[2][1] || k.y1 < B[1][0] || k.y0 > B[1][1])) say("DOOR", tag + (e < 0 ? " outside" : " inside") + ", x " + f2(k.minX) + ".." + f2(k.maxX) + " z " + f2(k.minZ) + ".." + f2(k.maxZ));
    }
  }
}

// from just inside a room to each of its sides, nine by nine: what does one see there?
function exposed(L, rooms, say) {
  const ray = new THREE.Ray(), v = new THREE.Vector3(), K = AX.map(() => new THREE.Vector3()), N = 9;
  rooms.forEach((r, n) => { for (const [ax, e] of [[0, -1], [0, 1], [2, -1], [2, 1], [1, 1]]) {
    const c = AX.filter((a) => a !== ax), seen = {};
    for (let i = 0; i < N * N; i++) {
      const o = [0, 0, 0], d = [0, 0, 0]; o[ax] = r[ax * 2 + (e > 0 ? 1 : 0)] - e * .05; d[ax] = e; c.forEach((a, j) => { o[a] = r[a * 2] + (r[a * 2 + 1] - r[a * 2]) * ((j ? i / N | 0 : i % N) + .5) / N; });
      ray.origin.set(...o); ray.direction.set(...d); let best = .6, k = null; const B = AX.map((a) => [Math.min(o[a], o[a] + d[a] * .6), Math.max(o[a], o[a] + d[a] * .6)]);
      for (const q of L) if (!apart(q.b, B)) for (const T of q.T) { T.forEach((p, j) => K[j].set(...p)); if (ray.intersectTriangle(K[0], K[1], K[2], true, v)) { const l = Math.abs(v.getComponent(ax) - o[ax]); if (l < best) { best = l; k = q.k; } } }
      if (k && SKINS.has(k)) (seen[k] = seen[k] || []).push(c.map((a) => o[a].toFixed(1)).join("/"));
    }
    for (const k in seen) say("EXPOSED", "room " + n + " (" + r.slice(0, 6).map((q) => q.toFixed(1)) + ") " + XYZ[ax] + (e < 0 ? "-" : "+") + " " + k + ", " + seen[k].length + " of " + N * N + " looks: " + seen[k].slice(0, 4).join("  "));
  } });
}

function flicker(L, say) {
  // (what lies inside a whole box or a wall is seen by nobody)
  const boxes = []; for (const q of L) if (q.n === 24 || q.n === 36) { const m = AX.map((a) => [q.b.min.getComponent(a), q.b.max.getComponent(a)]); if (q.T.every((T) => T.every((p) => AX.every((a) => Math.min(Math.abs(p[a] - m[a][0]), Math.abs(p[a] - m[a][1])) < 1e-4)))) boxes.push(m); }
  const hidden = (p) => p[1] < 0 || boxes.some((m) => AX.every((a) => p[a] > m[a][0] - 1e-4 && p[a] < m[a][1] + 1e-4)) || inWall(p), planes = {}, seen = {};
  for (const q of L) for (const T of q.T) {
    const u = AX.map((a) => T[1][a] - T[0][a]), v = AX.map((a) => T[2][a] - T[0][a]), N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...N), ax = AX.find((a) => Math.abs(N[a]) / l > .999); if (l < .02 || ax == null) continue;
    const c = AX.filter((a) => a !== ax), way = N[ax] > 0 ? 1 : -1, key = ax + (way > 0 ? "+" : "-") + Math.round(T[0][ax] / .003);
    (planes[key] = planes[key] || []).push({ q, ax, c, way, d: T[0][ax], P: T.map((p) => [p[c[0]], p[c[1]]]), R: c.map((a) => [Math.min(...T.map((p) => p[a])), Math.max(...T.map((p) => p[a]))]) });
  }
  for (const key in planes) { const M = planes[key]; for (let i = 0; i < M.length; i++) for (let j = i + 1; j < M.length; j++) {
    const a = M[i], b = M[j]; if (a.q.k === b.q.k || a.R.some((r, k) => r[0] >= b.R[k][1] || b.R[k][0] >= r[1])) continue;
    const Q = b.P, turn = Math.sign((Q[1][0] - Q[0][0]) * (Q[2][1] - Q[0][1]) - (Q[1][1] - Q[0][1]) * (Q[2][0] - Q[0][0])); let P = a.P;
    for (let e = 0; e < 3 && P.length; e++) { const A = Q[e], B = Q[(e + 1) % 3]; P = cut(P, (t) => ((B[0] - A[0]) * (t[1] - A[1]) - (B[1] - A[1]) * (t[0] - A[0])) * turn); }
    if (P.length < 3) continue; const s = flat(P, [0, 1]); if (s < .004) continue;
    const pt = [0, 0, 0]; pt[a.ax] = a.way * Math.max(a.d * a.way, b.d * a.way) + a.way * .004; a.c.forEach((x, k) => { pt[x] = P.reduce((n, p) => n + p[k], 0) / P.length; }); if (hidden(pt)) continue;
    const id = [a.q.k, b.q.k].sort().join(" / ") + "  looking " + (a.way > 0 ? "+" : "-") + XYZ[a.ax] + " at " + f2(a.d), q = seen[id] || (seen[id] = { s: 0, c: a.c, b: [[9e9, -9e9], [9e9, -9e9]] }); q.s += s; for (const p of P) q.b.forEach((r, k) => { r[0] = Math.min(r[0], p[k]); r[1] = Math.max(r[1], p[k]); });
  } }
  for (const id of Object.keys(seen).sort((a, b) => seen[b].s - seen[a].s)) { const q = seen[id]; if (q.s >= .1) say("FLICKER", id + "  " + f2(q.s) + " m2, " + q.b.map((r, k) => XYZ[q.c[k]] + " " + r.map(f2).join("..")).join("  ")); }
}

/* THE WALK. A body goes wherever it can in steps of a hand's breadth, as systems/physics.js lets it: the floor is the highest thing not more than
   a step above its feet, a solid stops it that reaches from above its knee to below its head (one thinner than a foot stops the feet too). Never
   further down than a step at once: so whatever it gets to it can leave again, and a gap in a doorway stops it. */
function walk(hands, rooms, half, start, say) {
  const G0 = .1, R = .38, UP = .45, KNEE = .42, TALL = 1.75, B = 1, plats = new Map(), cols = new Map(), key = (a, b) => (a + 500) * 1000 + b + 500;
  const lay = (M, q) => { for (let i = Math.floor((q.minX - R) / B); i <= Math.floor((q.maxX + R) / B); i++) for (let j = Math.floor((q.minZ - R) / B); j <= Math.floor((q.maxZ + R) / B); j++) { const k = key(i, j); M.has(k) ? M.get(k).push(q) : M.set(k, [q]); } };
  for (const [, S] of hands) { for (const p of S.K.plats) lay(plats, p); for (const c of S.K.cols) { if (c.door) continue; lay(cols, c); if (Math.min(c.maxX - c.minX, c.maxZ - c.minZ) >= .25 && !c.yaw) lay(plats, { minX: c.minX, maxX: c.maxX, minZ: c.minZ, maxZ: c.maxZ, top: c.y1, y0: c.y0 }); } }
  let under = null; const none = [];
  const floor = (x, z, from) => { let y = from >= -UP ? 0 : -99; under = null; for (const p of plats.get(key(Math.floor(x / B), Math.floor(z / B))) || none) {
    if (p.top <= y || p.top > from + UP || p.y0 > from + .1 || x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
    if (p.obb) { const o = p.obb, a = x - o.cx, b = z - o.cz; if (Math.abs(a * o.ux + b * o.uz) > o.hl || Math.abs(b * o.ux - a * o.uz) > o.hw) continue; } y = p.top; under = p; } return y; };
  const stopped = (x, z, y) => { for (const c of cols.get(key(Math.floor(x / B), Math.floor(z / B))) || none) {
    const thin = c.y1 - c.y0 >= .5 && (c.yaw ? Math.min(c.hw, c.hd) < .1 : Math.min(c.maxX - c.minX, c.maxZ - c.minZ) < .2); if (y + TALL <= c.y0 || y + (thin ? 0 : KNEE) >= c.y1) continue;
    let a, b; if (c.yaw) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), u = x - c.cx, v = z - c.cz; a = Math.max(0, Math.abs(u * k - v * s) - c.hw); b = Math.max(0, Math.abs(u * s + v * k) - c.hd); } else { a = Math.max(0, c.minX - x, x - c.maxX); b = Math.max(0, c.minZ - z, z - c.maxZ); }
    if (a * a + b * b < R * R - 1e-5) return c; } return null; };
  // (seen: for a square of the ground, the heights somebody has stood at on it)
  const seen = new Map(), N = Math.ceil(half / G0), at = (i, j) => (i + N) * (2 * N + 1) + j + N, been = (i, j, y) => { const l = seen.get(at(i, j)); return !!l && l.some((h) => Math.abs(h - y) < .12); }, gaps = {};
  const Q = [], go = (i, j, y) => { const k = at(i, j), l = seen.get(k); l ? l.push(y) : seen.set(k, [y]); Q.push(i, j, y); };
  go(Math.round(start[0] / G0), Math.round(start[1] / G0), 0);
  while (Q.length) {
    const y = Q.pop(), j = Q.pop(), i = Q.pop(), x = i * G0, z = j * G0; floor(x, z, y); const on = under;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const p = i + a, q = j + b; if (Math.abs(p) > N || Math.abs(q) > N) continue; const X = p * G0, Z = q * G0, h = floor(X, Z, y); if (h < y - UP || been(p, q, h) || stopped(X, Z, h)) continue;
      if (on !== under && y > .3 && Math.abs(h - y) < .3) { let low = 99; for (let t = 1; t < 10; t++) low = Math.min(low, floor(x + a * G0 * t / 10, z + b * G0 * t / 10, y)); if (low < Math.min(y, h) - UP) { gaps[[Math.round(x * 2) / 2, Math.round(z * 2) / 2, y.toFixed(1)]] = [x, z, y]; continue; } }
      go(p, q, h);
    }
  }
  const near = (x, z, y, r, dy) => { const n = Math.ceil(r / G0), i0 = Math.round(x / G0), j0 = Math.round(z / G0); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (i * i + j * j <= n * n) { const l = seen.get(at(i0 + i, j0 + j)); if (l && l.some((h) => Math.abs(h - y) < (dy || .3))) return true; } return false; };
  const any = (x0, x1, z0, z1, ok) => { for (let i = Math.ceil(x0 / G0); i * G0 <= x1; i++) for (let j = Math.ceil(z0 / G0); j * G0 <= z1; j++) { const l = seen.get(at(i, j)); if (l && l.some(ok)) return true; } return false; };
  for (const k in gaps) say("WALK", "a gap in the floor at " + gaps[k].map(f2).join(", "));
  for (const [n, x, z, y, r] of GOALS) if (!near(x, z, y, r)) say("WALK", n + " (" + [x, z, y].map(f2) + ")");
  for (const [n, P, y] of DOORS) { const m = P.map(([x, z], i) => near(x, z, y, i === 1 ? .15 : .35, .5)); if (m.includes(false)) say("WALK", n + ", height " + f2(y) + ": " + ["one side", "in it", "the other side"].filter((_, i) => !m[i]).join(", ")); }
  rooms.forEach((r, n) => { if (!any(r[0], r[1], r[4], r[5], (h) => h > r[2] - .5 && h < r[3] - 1)) say("WALK", "room " + n + " (" + r.slice(0, 6).map((q) => q.toFixed(1)) + ")"); });
  for (const f of FLOORS) if (!any(f[0], f[1], f[2], f[3], (h) => Math.abs(h - f[4]) < .1)) say("WALK", "the floor of " + f[5] + " x " + f2(f[0]) + ".." + f2(f[1]) + " z " + f2(f[2]) + ".." + f2(f[3]) + " at " + f2(f[4]));
}

// a lighthouse is set down with its town (sites_shore.js): its hand is taken before it finishes
function lighthouse(east) {
  const stand = F.SiteHand.prototype.stand; let S = null; F.SiteHand.prototype.stand = function () { S = S || this; return new THREE.Group(); };
  try { F.lighthouse({ root: new THREE.Group() }, { x: east ? 5000 : 0, z: 0 }, { x: east ? -5000 : 0, z: 0 }); } finally { F.SiteHand.prototype.stand = stand; } return S;
}
for (const o of [...F.siteList, { id: "light1", light: 0 }, { id: "light2", light: 1 }]) {
  if (only.length && !only.includes(o.id)) continue; WALLS.length = GOALS.length = FLOORS.length = DOORS.length = 0; SKINS.clear(); SKINS.add("roof").add("snow");
  const run = (fn) => { const S = new F.SiteHand({ root: new THREE.Group() }, Object.assign({}, o, { x: 0, z: 0, y: 0, q: 0 })); S.tired = () => false; const it = fn(S); if (it && it.next) while (!it.next().done); return S; };
  const hands = o.light != null ? [["outside", lighthouse(o.light)]] : [["outside", run(o.shell)], ...(o.rooms ? [["rooms", run(o.rooms)]] : [])], rooms = hands.flatMap((h) => h[1].rooms || []), L = quick ? [] : pieces(hands), found = [];
  const say = (what, s) => { found.push("  " + what.padEnd(8) + " " + s); if (what === "NAN" || what === "NOPAINT" || what === "WALK") bad++; else open++; };
  for (const q of L) if (q.T.some((T) => T.some((p) => !p.every(Number.isFinite)))) say("NAN", q.k + ", " + q.n + " corners, " + q.who);
  for (const [who, S] of hands) for (const k in S.K.bk) if (!S.m[k] && k !== "glass") say("NOPAINT", k + ", " + who);
  walk(hands, rooms, Math.max(o.w || 26, o.d || 26) / 2 + 3, o.light != null ? [0, 6] : [(o.door || [0, 0])[0], -(o.d / 2 + 1)], say);
  if (!quick) { exposed(L, rooms, say); windows(L, hands, say); flicker(L, say); }
  say1(o.id + ": " + rooms.length + " rooms, " + DOORS.length + " doorways, " + GOALS.length / 3 + " stairs" + (quick ? "" : ", " + L.length + " pieces") + (found.length ? "" : ", nothing")); if (found.length) say1(found.join("\n"));
}
say1(bad + " broken, " + open + " to look at"); process.exit(bad ? 1 : 0);
