/* ============================================================
   city/mourning.js: FLOWERS AT THE GATE. (Gang City, Frontier)

   Whoever stood for a country has been shot, and for three days people come by day to where he lived: bunches lie on the
   ground, a few more every morning, and a handful of people stand there and say something about him. Whoever was seen
   doing it is known to them.

   One gate at a time, the one he is near. Whoever died, and where, is told by the file that knows it:
     CBZ.mourning.add(fn)   fn() -> [{ key, day (when it was), x, z, ry (out of the gate is +z, along it is x), beds: [[x0, x1, z0, z1], ...],
                                       n (bunches on the first day), places: [[x, z], ...], who: [name, gender], you, seen, lines(): [what they say] }]
     CBZ.mourning.state()   { key, flowers, people }
   Used by src/frontier/ruler_dead.js (the rulers) and city/pres_dead.js (the President)
   Cost: one look a second at the lists; near one, a draw for the flowers and three to six people who stand.
   LOAD: after city/firstpeople.js (its people), errand.js
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, K = CBZ && CBZ.cityFirstKit;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game || !K || CBZ.mourning) return;
  const g = CBZ.game, DAYS = 3, OPEN = [8.5, 19], NEAR = 240, hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const SRC = [], WHO = [["f", 61, "blouse"], ["m", 44, "denim_jacket"], ["f", 33, "blouse"], ["m", 70, "puffer"], ["f", 52, "blouse"], ["m", 27, "denim_jacket"]];
  let N = null;                                                           // { q: where and who, L: the people, mesh, t, k, day: they came on, knew, he }
  const me = function () { return CBZ.player.pos; }, far = function (q) { return Math.hypot(q.x - me().x, q.z - me().z); };
  const at = function (q, x, z) { const c = Math.cos(q.ry), s = Math.sin(q.ry), p = { x: q.x + x * c + z * s, z: q.z - x * s + z * c }; p.y = K.floor(p.x, p.z); return p; };
  const mourns = function (q) { return !!q && K.day() - q.day < DAYS; };

  // a bunch: a cone of paper lying on the ground, and seven heads out of it
  let BUNCH = null;
  function bunch() {
    const T = window.THREE; if (BUNCH || !T) return BUNCH; const pos = [], col = [];
    const add = function (g0, hex) { const q = g0.index ? g0.toNonIndexed() : g0, p = q.attributes.position, n = q.attributes.normal, c = new T.Color(hex); for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); const k = 0.62 + 0.38 * Math.max(0, n.getY(i)); col.push(c.r * k, c.g * k, c.b * k); } };
    add(new T.ConeGeometry(0.1, 0.4, 9, 1, true).rotateX(-Math.PI / 2).translate(0, 0.09, 0), 0xe9e2d2); for (let i = 0; i < 4; i++) add(new T.CylinderGeometry(0.007, 0.007, 0.2, 4).rotateX(Math.PI / 2).translate(-0.03 + i * 0.02, 0.085, -0.27), 0x4c6b36);
    for (let i = 0; i < 7; i++) { const a = i * Math.PI / 3, r = i === 6 ? 0 : 0.062; add(new T.SphereGeometry(0.036, 7, 5).translate(Math.cos(a) * r, 0.1 + Math.sin(a) * r * 0.8, 0.2 + (i === 6 ? 0.03 : 0)), [0xd9433f, 0xf1ece2, 0xe8b23a, 0xf1ece2, 0xd9433f, 0xc05a8a, 0xf1ece2][i]); }
    const G = new T.BufferGeometry(); G.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); G.setAttribute("color", new T.Float32BufferAttribute(col, 3)); G.computeVertexNormals();
    return (BUNCH = { g: G, m: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }) });
  }
  function lay(on) {
    if (N.mesh) { if (N.mesh.parent) N.mesh.parent.remove(N.mesh); N.mesh.dispose(); N.mesh = null; } if (!on) return;
    const B = bunch(), A = CBZ.city && CBZ.city.arena, T = window.THREE, q = N.q; if (!B || !A || !A.root) return;
    const n = Math.round(q.n * (1 + 0.5 * Math.min(2, Math.max(0, K.day() - q.day)))), I = new T.InstancedMesh(B.g, B.m, n), m = new T.Matrix4(), r = new T.Quaternion(), up = new T.Vector3(0, 1, 0), one = new T.Vector3(1, 1, 1), s = q.day + q.key.length;
    for (let k = 0; k < n; k++) { const b = q.beds[k % q.beds.length], p = at(q, b[0] + hash(s, k, 0x531) * (b[1] - b[0]), b[2] + hash(s, k, 0x532) * (b[3] - b[2])); r.setFromAxisAngle(up, q.ry + Math.PI + (hash(s, k, 0x533) - 0.5) * 1.5); I.setMatrixAt(k, m.compose(new T.Vector3(p.x, p.y + 0.02, p.z), r, one)); }
    I.computeBoundingSphere(); I.name = "flowers at the gate"; A.root.add(I); N.mesh = I;
  }
  // they stand there already when he comes near: never in his sight, and nobody the same day once they have gone
  function fill() {
    const q = N.q, P0 = q.places.map(function (p) { return at(q, p[0], p[1]); }); if (P0.some(function (p) { return !K.offstage(p) || far(p) < 14; })) return; N.day = K.day(); N.knew = false; N.t = 4; lay(true);
    N.L = P0.map(function (p, k) { const w = WHO[k % WHO.length]; return K.person(p, { k: "mourn" + k, seed: "mourn:" + q.key + ":" + q.day + ":" + k, gender: w[0], age: w[1], outfit: w[2], aggr: 0.1, wealth: 0.4 }); }).filter(Boolean); N.L.forEach(function (p) { p._part = "mourns"; });
  }
  function gone(home) { const L = N.L; N.L = []; for (const p of L) { if (K.gone(p)) continue; if (home) { if (!K.upset(p)) K.off(p); } else if (CBZ.cityUnpostNpc) K.safe(function () { CBZ.cityUnpostNpc(p); }, 0); } }
  const said = function (q, L) { const f = q.who[1] === "f"; return f ? L.map(function (t) { return t.replace(/\bHe\b/g, "She").replace(/\bhe\b/g, "she").replace(/\bhim\b/g, "her").replace(/\bhis\b/g, "her"); }) : L; };
  const all = function () { let L = []; for (const f of SRC) L = L.concat(K.safe(f, []) || []); return L; };
  function step(d) {
    // (what is known of it changes: who was seen, who paid)
    if ((look -= d) <= 0) { look = 5; const n = all().filter(function (p) { return p.key === N.q.key; })[0]; if (n) N.q = n; }
    const q = N.q, D = far(q), h = K.hour(), open = h >= OPEN[0] && h < OPEN[1]; N.L = N.L.filter(function (p) { return !K.gone(p); });
    if (!mourns(q) || D > NEAR + 60) { gone(D <= NEAR + 60); lay(false); N = null; return; } if (!open) { gone(true); return; }
    if (!N.L.length) { if (N.day !== K.day()) fill(); return; } const A = N.L.filter(function (p) { return !K.upset(p); }), t = function (p) { return K.hyp(p.pos, me()); }; if (!A.length) return;
    for (const p of A) K.stand(p, t(p) < 5 ? me() : q); if ((N.t -= d) > 0) return; A.sort(function (a, b) { return t(a) - t(b); }); if (t(A[0]) > 13 || CBZ.player.driving && t(A[0]) > 9) return;
    // (they have seen his picture)
    if (q.you && q.seen && !N.knew && t(A[0]) < 9) { N.knew = true; N.t = 1e6; K.say(A[0], "That's him! That's the one who shot " + (q.who[1] === "f" ? "her" : "him") + "!", 3.4); if (CBZ.cityRaiseStars) K.safe(function () { CBZ.cityRaiseStars(2, "murder"); }, 0); A.forEach(function (p) { CBZ.cityErrand.free(p); }); return; }
    const L = said(q, q.lines()), w = A[Math.floor(hash(N.k = (N.k || 0) + 1, q.day, 0x534) * Math.min(3, A.length))]; if (t(w) < 13) { K.say(w, L[N.k % L.length], 3.6); N.t = 9; } else N.t = 2;
  }
  let acc = 0, look = 0, WAS = null;
  CBZ.onUpdate(46.79, function (dt) {
    if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return; const w = g.cityWorld || null; if (w !== WAS) { WAS = w; if (N) { gone(false); lay(false); N = null; } } if (g.state !== "playing" || !w || !CBZ.cityErrand || (acc += dt || 0) < 0.25) return; const d = acc; acc = 0;
    if (N) { step(d); return; } if ((look -= d) > 0) return; look = 1;
    // (never before his eyes)
    for (const q of all()) if (mourns(q) && far(q) < NEAR && (far(q) > 90 || K.unseen({ x: q.x, y: K.floor(q.x, q.z), z: q.z }))) { N = { q: q, L: [], mesh: null, t: 4, k: 0, day: -1, knew: false }; lay(true); const h = K.hour(); if (h >= OPEN[0] && h < OPEN[1]) fill(); return; }
  });
  CBZ.mourning = { DAYS: DAYS, add: function (f) { SRC.push(f); }, state: function () { return { key: N ? N.q.key : "", flowers: N && N.mesh ? N.mesh.count : 0, people: N ? N.L.length : 0 }; } };
})();
