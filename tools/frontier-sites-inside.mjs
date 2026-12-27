// tools/frontier-sites-inside.mjs: the places between Frontier's towns (src/frontier/sites*.js), looked over for what a builder
// does not see in his own numbers. Each is raised in Node at the origin, as it stands before it is one geometry. No page, half a minute.
//
//     node tools/frontier-sites-inside.mjs              every place and the two lighthouses
//     node tools/frontier-sites-inside.mjs baths lodge  these
//
//   NAN      a piece with a corner that is no number: it is not drawn at all
//   NOPAINT  a piece in a paint nobody mixed
//   EXPOSED  a room whose walls or ceiling are the outside of something: a neighbour's roof, bare boards, snow
//   WINDOW   a window with furniture, a board or a clock against it
//   DOOR     something solid within a step of a doorway
//   FLICKER  two paints in one plane, looking the same way, over each other, and nothing in front of them
//
// It fails (exit 1) on the first two alone: the rest are to be looked at, a room may be meant to have a stone wall.
import fs from "node:fs";
import { loadGame } from "./lib/city-node.mjs";
const say1 = (s) => fs.writeSync(1, s + "\n");                     // (the game's console is not ours to print on)
const G = loadGame({ frontier: true }), C = G.CBZ, F = C.frontier, THREE = G.THREE || C.THREE || globalThis.THREE;
const only = process.argv.slice(2), AX = [0, 1, 2], XYZ = "xyz", f2 = (v) => v.toFixed(2);
let bad = 0, open = 0;

// ---- the walls as they were asked for: their holes, their linings
const WALLS = [], SKINS = new Set(["roof", "snow"]), wall0 = F.SiteHand.prototype.wall;
F.SiteHand.prototype.wall = function (o) {
  const X = Math.abs(o.x1 - o.x0) > Math.abs(o.z1 - o.z0);
  WALLS.push({ o, X, at: X ? o.z0 : o.x0, a: X ? Math.min(o.x0, o.x1) : Math.min(o.z0, o.z1), b: X ? Math.max(o.x0, o.x1) : Math.max(o.z0, o.z1), s: o.s, t: o.t || .2 });
  if (o.in && o.in !== o.k) SKINS.add(o.k); return wall0.call(this, o);
};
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

// a lighthouse is set down with its town (sites_shore.js): its hand is taken before it finishes
function lighthouse(east) {
  const stand = F.SiteHand.prototype.stand; let S = null; F.SiteHand.prototype.stand = function () { S = S || this; return new THREE.Group(); };
  try { F.lighthouse({ root: new THREE.Group() }, { x: east ? 5000 : 0, z: 0 }, { x: east ? -5000 : 0, z: 0 }); } finally { F.SiteHand.prototype.stand = stand; } return S;
}
for (const o of [...F.siteList, { id: "light1", light: 0 }, { id: "light2", light: 1 }]) {
  if (only.length && !only.includes(o.id)) continue; WALLS.length = 0; SKINS.clear(); SKINS.add("roof").add("snow");
  const run = (fn) => { const S = new F.SiteHand({ root: new THREE.Group() }, Object.assign({}, o, { x: 0, z: 0, y: 0, q: 0 })); S.tired = () => false; const it = fn(S); if (it && it.next) while (!it.next().done); return S; };
  const hands = o.light != null ? [["outside", lighthouse(o.light)]] : [["outside", run(o.shell)], ...(o.rooms ? [["rooms", run(o.rooms)]] : [])], rooms = hands.flatMap((h) => h[1].rooms || []), L = pieces(hands), found = [];
  const say = (what, s) => { found.push("  " + what.padEnd(8) + " " + s); if (what === "NAN" || what === "NOPAINT") bad++; else open++; };
  for (const q of L) if (q.T.some((T) => T.some((p) => !p.every(Number.isFinite)))) say("NAN", q.k + ", " + q.n + " corners, " + q.who);
  for (const [who, S] of hands) for (const k in S.K.bk) if (!S.m[k] && k !== "glass") say("NOPAINT", k + ", " + who);
  exposed(L, rooms, say); windows(L, hands, say); flicker(L, say);
  say1(o.id + ": " + rooms.length + " rooms, " + L.length + " pieces" + (found.length ? "" : ", nothing")); if (found.length) say1(found.join("\n"));
}
say1(bad + " broken, " + open + " to look at"); process.exit(bad ? 1 : 0);
