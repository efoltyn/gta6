/* ============================================================
   city/prestunnel.js — THE WAY OUT BEHIND THE CUPBOARD.

   A President's house has one. In a room near his office stands a cupboard; its back is a door; a ladder goes
   down behind it, and a hundred-odd metres on another one goes up into a lock-up outside the wall, where a car
   stands that nobody would look at twice.

   IT IS DARK. No lamp has burned there for years. With a torch he sees where he is going, and so does everybody
   behind him: a light is seen from seventy metres, a man without one from ten. It is quiet: his own steps, water,
   and what they are doing over his head.

   WHO COMES ALONG. The agent nearest to him, and the Vice President if she is near.

   THEY FIND IT if they saw him go in (seven seconds later), or late, when they have been through the rooms and
   somebody pulls at the cupboard. Then some of them come down after him. Caught, he is taken back up, into the
   hands of the storm (city/president_storm.js), whoever's it is: the army's or the crowd's.

   WHERE IT IS. On the map exactly where it would be, in a line under the lawn from the cupboard to the lock-up;
   so his place, every distance, the wall and "is he gone" (president_storm.js himGone) are what they should be.
   For the engine it lies at Y, over the roofs: people of this city can stand on a storey, not under the ground
   (city/occupy.js). Its walls can only be seen from inside, and it is there only while somebody is in it.

   COST: nothing until the cupboard is opened (the cupboard: 2 draws); the tunnel is 3 draws, and while he is in
   it the lens reaches no further than the tunnel does.
   PUBLIC  CBZ.presTunnel = { spot(), inside(), out(), open(), down(), up(where), state(), step(dt) }
   LOAD    after city/president_storm.js, city/president_office.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || CBZ.presTunnel) return;
  const Y = 90, HW = 0.95, H = 2.25, LEN = 120, LIT = 70, UNLIT = 10, ROOMS = ["cabinetroom", "chiefofstaff", "outeroffice", "vpoffice", "statedining", "blueroom", "statehall"];
  const NAME = { cabinetroom: "the Cabinet Room", chiefofstaff: "the Chief of Staff's office", outeroffice: "the outer office", vpoffice: "the Vice President's office", statedining: "the State Dining Room", blueroom: "the Blue Room", statehall: "the front hall" };
  const T = { spot: null, tried: 0, cup: null, tun: null, hut: null, in: false, open: 0, want: 0, with: [], after: [], foundAt: null, t: 0, drip: 3, bump: 5, fade: 0, out: false, told: false, seen: false, busy: false };
  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function P() { return CBZ.player; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; }
  function O() { return CBZ.presidentOffice || {}; }
  function st() { const S = CBZ.presStorm; return S && S._H && S._H.on ? S._H : null; }
  function root() { const A = CBZ.city && CBZ.city.arena; return A && A.root; }
  function site() { const q = CBZ.presidency && CBZ.presidency.site ? safe(CBZ.presidency.site, null) : null; return q && q.rect && q.security && q.security.doors ? q : null; }
  function his() { const c = CBZ.presidency && CBZ.presidency.current ? safe(CBZ.presidency.current, null) : null; return !!(c && c.kind === "player"); }
  function radio(t) { if (CBZ.speech && CBZ.speech.phone) safe(function () { CBZ.speech.phone(t, { secs: 3.6 }); }); }
  function say(p, t) { if (p && !p.dead && CBZ.citySay) safe(function () { CBZ.citySay(p, t, "#f2e6c8", 2.4); }); }
  const _r = {};
  function ray(x, y, z, dx, dz, m) { if (!CBZ.rayColliders) return null; return CBZ.rayColliders(x, y, z, dx, 0, dz, m, _r) ? _r.t : null; }

  /* THE CUPBOARD'S PLACE: a bare piece of wall in the first of those rooms that has one: flat for a metre and a half
     at three heights (no door, no window, no picture rail with a desk under it), room to stand before it. */
  function find() {
    if (T.spot) return T.spot; const s = site(), O1 = O(); if (!s || !CBZ.presidentInteriorRooms || !O1.standableAt) return null;
    if (T.tried && T.t < T.tried) return null; T.tried = T.t + 1.5; const R = CBZ.presidentInteriorRooms() || [];
    for (const key of ROOMS) {
      const r = R.filter(function (q) { return q.key === key; })[0]; if (!r || (r.floorY || 0) > 2) continue; const y = r.floorY || 0, cols = O1.colsNear ? O1.colsNear(r.x - 12, r.x + 12, r.z - 12, r.z + 12) : null; let best = null;
      for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let u = -5; u <= 5; u += 0.5) {
        const ox = r.x - d[1] * u, oz = r.z + d[0] * u; if (Math.abs(u) > 0.1 && ray(r.x, y + 1.1, r.z, -d[1] * Math.sign(u), d[0] * Math.sign(u), Math.abs(u) + 0.8) != null) continue;
        const t = ray(ox, y + 1.1, oz, d[0], d[1], 13); if (t == null || t < 1.7) continue; let flat = true;
        for (const h of [0.35, 1.9]) for (const v of [-0.75, 0, 0.75]) { const q = ray(ox - d[1] * v, y + h, oz + d[0] * v, d[0], d[1], 13); if (q == null || Math.abs(q - t) > 0.07) { flat = false; break; } }
        if (!flat) continue; const x = ox + d[0] * t, z = oz + d[1] * t, f = { x: x - d[0] * 1.15, z: z - d[1] * 1.15 }; if (!O1.standableAt(f.x, f.z, y, 0.4, cols)) continue;
        const w = Math.abs(u) + t * 0.05; if (!best || w > best.w) best = { w: w, room: key, x: x, z: z, y: y, nx: -d[0], nz: -d[1], front: f };       // (in a corner rather than in the middle of a wall)
      }
      // (the rooms are furnished a while after the house stands: a wall counts when it is as bare three seconds later)
      if (best) { const c = T.cand; if (c && c.room === best.room && Math.hypot(c.x - best.x, c.z - best.z) < 0.1) { if (T.t - c.t >= 3) { T.spot = best; return best; } } else { best.t = T.t; T.cand = best; } return null; }
    }
    T.cand = null; return null;
  }

  // ---- drawing ---------------------------------------------------------------------------------------------
  function mat(hex) { return CBZ.cmat ? CBZ.cmat(hex) : new THREE.MeshLambertMaterial({ color: hex }); }
  function boxes(L) {                                        // [cx, cy, cz, w, h, d, hex, yaw] in one mesh, coloured by vertex
    const pos = [], nor = [], col = [], c = new THREE.Color(), F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const b of L) { c.set(b[6]); const ca = Math.cos(b[7] || 0), sa = Math.sin(b[7] || 0); for (const n of F) {
      const u = n[0] ? [0, 1, 0] : [1, 0, 0], v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(function (k) { return [n[0] + u[0] * k[0] + v[0] * k[1], n[1] + u[1] * k[0] + v[1] * k[1], n[2] + u[2] * k[0] + v[2] * k[1]]; });
      for (const i of [0, 1, 2, 0, 2, 3]) { const x = q[i][0] * b[3] / 2, y = q[i][1] * b[4] / 2, z = q[i][2] * b[5] / 2; pos.push(b[0] + x * ca + z * sa, b[1] + y, b[2] - x * sa + z * ca); nor.push(n[0] * ca + n[2] * sa, n[1], -n[0] * sa + n[2] * ca); col.push(c.r, c.g, c.b); } } }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); g.computeBoundingSphere();
    return new THREE.Mesh(g, T.vc || (T.vc = new THREE.MeshLambertMaterial({ vertexColors: true })));
  }
  function norm(x, z) { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; }
  function mesh(M, m) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(M.pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(M.nor, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(M.col, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(M.uv, 2)); g.computeBoundingSphere(); return new THREE.Mesh(g, m); }
  // eight courses of old brick, wet joints (one small picture, drawn once)
  function bricks() {
    if (typeof document === "undefined") return null; const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext && c.getContext("2d"); if (!x) return null; x.fillStyle = "#5d5a55"; x.fillRect(0, 0, 128, 128);
    for (let r = 0; r < 8; r++) for (let i = -1; i < 4; i++) { const v = 176 + ((r * 37 + i * 61 + 200) % 70); x.fillStyle = "rgb(" + v + "," + Math.round(v * 0.97) + "," + Math.round(v * 0.93) + ")"; x.fillRect(i * 32 + (r % 2) * 16 + 1, r * 16 + 1, 30, 14); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  function ladder(L, x, z, yaw, y0, y1) { const c = Math.cos(yaw), s = Math.sin(yaw); for (const e of [-0.22, 0.22]) L.push([x + c * e, (y0 + y1) / 2, z - s * e, 0.045, y1 - y0, 0.045, 0x6b625a, yaw]); for (let y = y0 + 0.25; y < y1; y += 0.3) L.push([x, y, z, 0.44, 0.032, 0.032, 0x7a7066, yaw]); }
  function cupboard() {
    const q = find(), A = root(); if (T.cup || !q || !A || !THREE) return; const G = new THREE.Group(), W = 1.3, D = 0.5, HH = 2.12, wood = 0x4b2f1c, dk = 0x3a2415, L = [[-W / 2, HH / 2, 0, 0.05, HH, D, wood], [W / 2, HH / 2, 0, 0.05, HH, D, wood], [0, HH, 0, W + 0.12, 0.07, D + 0.06, dk], [0, 0.05, 0, W, 0.1, D, dk], [0, HH / 2, -D / 2 + 0.03, W, HH, 0.02, 0x050505]];
    ladder(L, 0, -D / 2 + 0.09, 0, 0.1, HH - 0.1); G.add(boxes(L)); const leaf = function (e) { const g = new THREE.Group(); g.position.set(e * W / 2, 0, D / 2); const m = boxes([[-e * W / 4, HH / 2 + 0.03, 0, W / 2 - 0.01, HH - 0.16, 0.035, wood], [-e * W / 4, HH * 0.72, 0.02, W / 2 - 0.16, 0.62, 0.012, dk], [-e * W / 4, HH * 0.3, 0.02, W / 2 - 0.16, 0.72, 0.012, dk], [-e * (W / 2 - 0.07), HH / 2, 0.035, 0.03, 0.03, 0.03, 0xb48a3c]]); g.add(m); G.add(g); return g; };
    const a = leaf(-1), b = leaf(1); G.position.set(q.x + q.nx * (D / 2 + 0.02), q.y, q.z + q.nz * (D / 2 + 0.02)); G.rotation.y = Math.atan2(q.nx, q.nz); G.name = "way-out-cupboard";
    const C = T.cup = { G: G, a: a, b: b, col: null };
    // (it comes to its wall only while nobody sees that wall; picture and collider together)
    const stand = function () { if (T.cup !== C || root() !== A) return; A.add(G); if (CBZ.colliders && CBZ.orientedCollider) { const col = C.col = CBZ.orientedCollider(G.position.x, G.position.z, W / 2, D / 2, G.rotation.y, q.y, q.y + HH); if (col) { col.tag = "way-out"; CBZ.colliders.push(col); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } } };
    if (CBZ.unseen) CBZ.unseen(G, stand); else stand();
  }

  /* THE LOCK-UP: outside the wall, about LEN metres off, on bare flat ground that is no road, no water, nobody's house. */
  function hutSpot() {
    const s = site(), q = T.spot, R = s.rect, O1 = O(); let best = null;
    for (let a = 0; a < 48; a++) for (let d = LEN - 40; d <= LEN + 70; d += 10) {
      const x = q.x + Math.sin(a * Math.PI / 24) * d, z = q.z + Math.cos(a * Math.PI / 24) * d; if (x > R.minX - 13 && x < R.maxX + 13 && z > R.minZ - 13 && z < R.maxZ + 13) continue;
      const gate = s.gate ? Math.hypot(x - s.gate.x, z - s.gate.z) : 99; if (gate < 60) continue; if (CBZ.cityWaterAt && safe(function () { return CBZ.cityWaterAt(x, z); }, false)) continue; if (CBZ.roadSegmentAt && CBZ.roadSegmentAt(x, z, 7)) continue;
      const C = O1.colsNear ? O1.colsNear(x - 8, x + 8, z - 8, z + 8) : []; if (C && C.length) continue; const f = CBZ.floorAt, y = f ? f(x, z) : 0; if (f && [[6, 6], [-6, 6], [6, -6], [-6, -6]].some(function (k) { return Math.abs(f(x + k[0], z + k[1]) - y) > 0.5; })) continue;
      let road = 90, face = Math.atan2(x - q.x, z - q.z); if (CBZ.roadSegmentAt) near: for (let k = 15; k < 90; k += 12) for (let j = 0; j < 8; j++) if (CBZ.roadSegmentAt(x + Math.sin(j * Math.PI / 4) * k, z + Math.cos(j * Math.PI / 4) * k, 0)) { road = k; face = j * Math.PI / 4; break near; }       // (its open side is to the road)
      const w = Math.abs(d - LEN) + road * 0.6 - Math.min(40, gate * 0.1); if (!best || w < best.w) best = { w: w, x: x, z: z, y: y, d: d, face: face };
    }
    return best;
  }
  function hut(at, yaw) {
    const A = root(), G = new THREE.Group(), br = 0x7d5a48, L = [[-2.3, 1.3, 0, 0.22, 2.6, 7, br], [2.3, 1.3, 0, 0.22, 2.6, 7, br], [0, 1.3, -3.4, 4.4, 2.6, 0.22, br], [0, 2.68, 0, 5, 0.16, 7.4, 0x55524c], [0, 2.4, 3.42, 4.4, 0.36, 0.14, 0x7f868c], [0, 0.03, 0, 4.4, 0.06, 6.8, 0x77736b], [-1.55, 0.075, -2.6, 0.9, 0.03, 0.9, 0x35322e]];
    ladder(L, -1.55, -2.95, 0, 0.05, 0.9); G.add(boxes(L)); G.children[0].castShadow = true; G.position.set(at.x, at.y, at.z); G.rotation.y = yaw; G.name = "way-out-lockup";
    const c = Math.cos(yaw), s = Math.sin(yaw), w = function (x, z) { return { x: at.x + x * c + z * s, z: at.z - x * s + z * c }; }, cols = []; if (CBZ.orientedCollider && CBZ.colliders) for (const b of [[-2.3, 0, 0.11, 3.5], [2.3, 0, 0.11, 3.5], [0, -3.4, 2.2, 0.11]]) { const p = w(b[0], b[1]), k = CBZ.orientedCollider(p.x, p.z, b[2], b[3], yaw, at.y, at.y + 2.6); if (k) cols.push(k); }
    const H1 = T.hut = { G: G, cols: cols, car: null, x: at.x, z: at.z, y: at.y, yaw: yaw, hatch: w(-1.55, -2.6), stand: w(-1.4, -1.5), raise: null };
    /* The lock-up, its walls and its car come when nobody can see the plot; should somebody be looking all the while he is
       on the ladder, then behind the black of climbing out (up()). */
    H1.raise = function () {
    H1.raise = null; if (T.hut !== H1 || root() !== A) return; A.add(G); for (const k of cols) CBZ.colliders.push(k); if (cols.length && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    // (whoever stands there steps aside, unseen with the rest)
    for (const q of CBZ.cityPeds || []) if (q && q.pos && Math.hypot(q.pos.x - at.x, q.pos.z - at.z) < 6.5 && Math.abs((q.pos.y || 0) - at.y) < 3) { const a = Math.atan2(q.pos.x - at.x, q.pos.z - at.z) || 1; q.pos.x = at.x + Math.sin(a) * 8.5; q.pos.z = at.z + Math.cos(a) * 8.5; q.path = null; q.moveOrder = null; if (q.target && q.target.set) q.target.set(q.pos.x, 0, q.pos.z); }
    let car = null; const E = CBZ.cityEcon, p = w(0.45, 0.35); if (CBZ.cityMakeCar) { const m = E && E.carByName ? E.carByName("Bison Vista") || null : null; car = safe(function () { return CBZ.cityMakeCar(p.x, p.z, yaw, false, m ? Object.assign({}, m, { color: 0x6f7470 }) : null, 0.7, 0x6f7470); }, null); if (car) { car.road = null; car.ai = false; car.parked = true; car.stolen = false; car.owned = true; car.persist = true; car.v = 0; } }
    H1.car = car;
    };
    if (CBZ.unseen) CBZ.unseen(G, function () { if (H1.raise) H1.raise(); }); else H1.raise();
    return H1;
  }

  // ---- the tunnel itself -------------------------------------------------------------------------------------
  function build() {
    if (T.tun) return true; const q = T.spot, A = root(); if (!q || !A) return false; if (!T.hut) { const at = hutSpot(); if (!at) return false; hut(at, at.face); } const h = T.hut.hatch;
    // one bend, so that its end is not to be seen from its beginning
    const dx = h.x - q.x, dz = h.z - q.z, l = Math.hypot(dx, dz) || 1, side = 9, m = { x: q.x + dx * 0.58 - dz / l * side, z: q.z + dz * 0.58 + dx / l * side }, pts = [{ x: q.x, z: q.z }, m, { x: h.x, z: h.z }], G = new THREE.Group(), SH = { pos: [], nor: [], col: [], uv: [] }, WL = { pos: [], nor: [], col: [], uv: [] }, WET = { pos: [], nor: [], col: [], uv: [] }, props = [], cols = [], plats = []; let len = 0;
    // (a surface is seen from the side its corners run round. The first time they ran the wrong way and there was nothing in
    // the page but beams in the air, page r45: so the corners are turned to the side the wall looks to, here and nowhere else)
    const quad = function (a, b, c, d, n, hex, M, uv) {
      const k = new THREE.Color(hex), e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], out = (e[1] * f[2] - e[2] * f[1]) * n[0] + (e[2] * f[0] - e[0] * f[2]) * n[1] + (e[0] * f[1] - e[1] * f[0]) * n[2] >= 0, V = [a, b, c, d], O4 = out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]; M = M || SH;
      for (const i of O4) { const v = V[i]; M.pos.push(v[0], v[1], v[2]); M.nor.push(n[0], n[1], n[2]); M.col.push(k.r, k.g, k.b); M.uv.push(uv ? uv[i][0] : 0, uv ? uv[i][1] : 0); }
    };
    // (the bend is mitred: the walls of both lengths end on the same line)
    const u0 = norm(m.x - q.x, m.z - q.z), u1 = norm(h.x - m.x, h.z - m.z), mit = (-u1[1] * u0[0] + u1[0] * u0[1]) / (1 + u0[0] * u1[0] + u0[1] * u1[1]);
    for (let i = 0; i < 2; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / L, uz = (b.z - a.z) / L, rx = -uz, rz = ux, yaw = Math.atan2(ux, uz), e0 = i ? 0 : -HW, e1 = i ? HW : 0; a.s = len; a.ux = ux; a.uz = uz; a.L = L; len += L;
      const at = function (s, r, y) { return [a.x + ux * s + rx * r, Y + y, a.z + uz * s + rz * r]; }, n = Math.max(6, Math.round(L / 2.4));
      for (let k = 0; k < n; k++) { const s0 = e0 + (L + e1 - e0) * k / n, s1 = e0 + (L + e1 - e0) * (k + 1) / n, t = 0.86 + 0.14 * ((k * 7 + i * 3) % 5) / 4, sh = function (h0) { return new THREE.Color(h0).multiplyScalar(t).getHex(); };
        const A0 = function (r) { return i && !k ? s0 - r * mit : s0; }, B0 = function (r) { return !i && k === n - 1 ? s1 + r * mit : s1; };
        quad(at(A0(-HW), -HW, 0), at(B0(-HW), -HW, 0), at(B0(HW), HW, 0), at(A0(HW), HW, 0), [0, 1, 0], sh(0x57524a)); quad(at(A0(-HW), -HW, H), at(A0(HW), HW, H), at(B0(HW), HW, H), at(B0(-HW), -HW, H), [0, -1, 0], sh(0x4a463f));
        for (const e of [-1, 1]) for (let j = 0; j < 3; j++) { const y0 = H * j / 3, y1 = H * (j + 1) / 3, w = sh(j ? 0x6a5347 : 0x4d4a3f), p = [at(A0(e * HW), e * HW, y0), at(A0(e * HW), e * HW, y1), at(B0(e * HW), e * HW, y1), at(B0(e * HW), e * HW, y0)]; quad(p[0], p[1], p[2], p[3], [-e * rx, 0, -e * rz], w, WL, [[s0 / 1.92, y0 / 0.96], [s0 / 1.92, y1 / 0.96], [s1 / 1.92, y1 / 0.96], [s1 / 1.92, y0 / 0.96]]); }
        if (k % 2) props.push([at(s0, 0, 0)[0], Y + H - 0.06, at(s0, 0, 0)[2], HW * 2, 0.12, 0.14, 0x3d2f22, yaw]);
        if (k % 5 === 2) { const c = at(s0, 0, 0); props.push([c[0], Y + H - 0.2, c[2], 0.1, 0.16, 0.1, 0x22231f, yaw]); }                        // (lamps that burn no more)
        // water stands on it here and there, and takes the light
        if (k % 4 === 1) { const o = (k * 13 % 7) / 7 - 0.5, w = 0.32 + (k * 5 % 4) * 0.09, a0 = s0 - 0.5, a1 = s0 + 0.9 + (k % 3) * 0.5; quad(at(a0, o - w, 0.008), at(a1, o - w, 0.008), at(a1, o + w, 0.008), at(a0, o + w, 0.008), [0, 1, 0], 0x1b2023, WET); } }
      const pc = at(L / 2, -HW + 0.09, 1.95); props.push([pc[0], pc[1], pc[2], 0.07, 0.07, L, 0x44484a, yaw]);
      const E = i ? at(L + HW, 0, 0) : at(-HW, 0, 0), f = i ? 1 : -1; { const p = [at(i ? L + HW : -HW, -HW, 0), at(i ? L + HW : -HW, HW, 0), at(i ? L + HW : -HW, HW, H), at(i ? L + HW : -HW, -HW, H)]; quad(p[0], p[1], p[2], p[3], [-f * ux, 0, -f * uz], 0x6a5347, WL, [[0, 0], [1, 0], [1, 2.3], [0, 2.3]]); }
      ladder(props, E[0] - f * ux * 0.12, E[2] - f * uz * 0.12, yaw, Y + 0.05, Y + H); const c0 = i ? 0 : -HW, c1 = i ? L + HW : L;
      if (CBZ.orientedCollider) for (const e of [-1, 1]) { const g0 = (i === 0 && e > 0) || (i === 1 && e > 0) ? 0 : 0.0, p = at((c0 + c1) / 2, e * (HW + 0.15), 0); cols.push(CBZ.orientedCollider(p[0], p[2], 0.15, (c1 - c0) / 2 - 0.35 + g0, yaw, Y - 0.5, Y + H + 0.5)); }
      if (CBZ.orientedCollider) { const p = at(i ? L + HW + 0.15 : -HW - 0.15, 0, 0); cols.push(CBZ.orientedCollider(p[0], p[2], HW + 0.3, 0.15, yaw, Y - 0.5, Y + H + 0.5)); }
      const mid = at(L / 2, 0, 0), r = L / 2 + 2; plats.push({ minX: mid[0] - r, maxX: mid[0] + r, minZ: mid[2] - r, maxZ: mid[2] + r, top: Y, thick: 0.3, obb: { cx: mid[0], cz: mid[2], ux: ux, uz: uz, hl: L / 2 + 1.6, hw: HW + 1.2 } });
      plats.push(Object.assign({}, plats[plats.length - 1], { top: Y + H + 0.3, thick: 0.3 }));                                                  // (and its roof: no rain in here)
    }
    boxes([[0, 0, 0, 1, 1, 1, 0]]); if (!T.brick) { T.brick = new THREE.MeshLambertMaterial({ vertexColors: true, map: bricks() }); T.wet = new THREE.MeshPhongMaterial({ color: 0x14181a, specular: 0x9aa4a8, shininess: 90 }); }
    G.add(mesh(WL, T.brick)); G.add(mesh(SH, T.vc)); G.add(boxes(props)); G.add(mesh(WET, T.wet)); G.name = "way-out-tunnel"; A.add(G); const los = [G.children[0], G.children[1]]; if (CBZ.losBlockers) for (const m of los) { if (CBZ.losAdd) CBZ.losAdd(m); else CBZ.losBlockers.push(m); }        // (the lens stays inside)
    /* A WALL WITHOUT A HEIGHT stands at every height for the collision (systems/physics.js), so in here too: those over which
       the way runs are given one, sixty metres, for as long as it is there. */
    const tall = [], X0 = Math.min(q.x, m.x, h.x) - 3, X1 = Math.max(q.x, m.x, h.x) + 3, Z0 = Math.min(q.z, m.z, h.z) - 3, Z1 = Math.max(q.z, m.z, h.z) + 3; for (const c of CBZ.colliders || []) if (c && (c.y0 == null || c.y1 == null || c.y1 > Y - 1) && c.maxX > X0 && c.minX < X1 && c.maxZ > Z0 && c.minZ < Z1) { tall.push([c, c.y0, c.y1]); if (c.y0 == null) c.y0 = -30; c.y1 = Math.min(c.y1 == null ? 60 : c.y1, 60); }
    const good = cols.filter(Boolean); if (CBZ.colliders) good.forEach(function (c) { c.tag = "way-out"; CBZ.colliders.push(c); }); if (CBZ.platforms) plats.forEach(function (p) { p.tag = "way-out"; CBZ.platforms.push(p); }); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p.x - 3); x1 = Math.max(x1, p.x + 3); z0 = Math.min(z0, p.z - 3); z1 = Math.max(z1, p.z + 3); } const dark = { dark: true, gone: false, x0: x0, x1: x1, z0: z0, z1: z1, y0: Y - 1, y1: Y + H + 1 }; if (CBZ.nightSight && CBZ.nightSight.room) safe(function () { CBZ.nightSight.room(dark); });
    T.tun = { G: G, pts: pts, len: len, cols: good, plats: plats, dark: dark, los: los, tall: tall }; return true;
  }
  function tear() {
    const t = T.tun; T.tun = null; if (!t) return; for (const k of t.tall) { k[0].y0 = k[1]; k[0].y1 = k[2]; if (k[1] == null) delete k[0].y0; if (k[2] == null) delete k[0].y1; } for (const m of t.los) { const i = CBZ.losBlockers ? CBZ.losBlockers.indexOf(m) : -1; if (i >= 0) { CBZ.losBlockers.splice(i, 1); if (CBZ.losGridDirty) CBZ.losGridDirty(); } } if (t.G.parent) t.G.parent.remove(t.G); t.G.children.forEach(function (m) { m.geometry.dispose(); }); for (const c of t.cols) { const i = CBZ.colliders.indexOf(c); if (i >= 0) CBZ.colliders.splice(i, 1); } for (const p of t.plats) { const i = CBZ.platforms ? CBZ.platforms.indexOf(p) : -1; if (i >= 0) CBZ.platforms.splice(i, 1); }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty(); t.dark.gone = true; if (CBZ.nightSight && CBZ.nightSight.noRoom) safe(function () { CBZ.nightSight.noRoom(t.dark); });
  }
  // the metre of the way somebody stands at, and the point at a metre
  function at(s) { const p = T.tun.pts, i = s > p[1].s ? 1 : 0, a = p[i], k = Math.max(0, Math.min(a.L, s - a.s)); return { x: a.x + a.ux * k, z: a.z + a.uz * k, ux: a.ux, uz: a.uz }; }
  function sOf(q) { const p = T.tun.pts; let b = 0, bd = 1e9; for (let i = 0; i < 2; i++) { const a = p[i], k = Math.max(0, Math.min(a.L, (q.x - a.x) * a.ux + (q.z - a.z) * a.uz)), d = Math.hypot(a.x + a.ux * k - q.x, a.z + a.uz * k - q.z); if (d < bd) { bd = d; b = a.s + k; } } return b; }

  // ---- going -------------------------------------------------------------------------------------------------
  function veil(then) {                                              // half a second of black: a ladder in the dark
    T.busy = true; const D = typeof document !== "undefined" && document.body ? document : null; let v = null; if (D) { v = D.createElement("div"); v.style.cssText = "position:fixed;inset:0;background:#000;opacity:0;transition:opacity .28s;z-index:60;pointer-events:none"; D.body.appendChild(v); setTimeout(function () { v.style.opacity = 1; }, 16); }
    T.veil = { t: 0.34, then: then, el: v };
  }
  function put(x, y, z, yaw) { const p = P(); p.pos.set(x, y, z); p.vy = 0; p.grounded = true; if (CBZ.playerChar && CBZ.playerChar.group) { CBZ.playerChar.group.position.copy(p.pos); if (yaw != null) CBZ.playerChar.group.rotation.y = yaw; } if (CBZ.cam && yaw != null) { CBZ.cam.yaw = yaw + Math.PI; CBZ.cam.pitch = 0.08; } if (CBZ.bodyTeleported) safe(function () { CBZ.bodyTeleported(PA()); }); }
  /* NO DAY DOWN THERE. The sun has no roof to stop it in this engine, so by day the tunnel was as bright as the lawn.
     While he is in it the picture has no sun, no sky and no bounce, and whoever draws lights (his torch, the lamps of
     those behind him) is told it is the darkest hour; only for the drawing: the people's own clock is not touched. */
  let KEEP = null;
  function noDay() { if (!T.in) return; KEEP = [CBZ.nightAmount, CBZ.dayness, CBZ.sunHeight]; CBZ.nightAmount = 1; CBZ.dayness = 0; CBZ.sunHeight = -0.6; }
  function gloom() {
    if (!T.in) return; const c = CBZ.camera; if (c && c.far > LEN + 40 && c.updateProjectionMatrix) { c.far = LEN + 40; c.updateProjectionMatrix(); }       // (city/mode.js sets it again every frame)
    if (CBZ.hemi) { CBZ.hemi.intensity = 0.1; CBZ.hemi.color.setRGB(0.8, 0.85, 1); CBZ.hemi.groundColor.setRGB(0.5, 0.5, 0.55); } if (CBZ.scene && CBZ.scene.fog) CBZ.scene.fog.color.setRGB(0, 0, 0);
  }
  function dayBack() { if (KEEP) { CBZ.nightAmount = KEEP[0]; CBZ.dayness = KEEP[1]; CBZ.sunHeight = KEEP[2]; KEEP = null; } }
  function company() {
    T.with = []; const p = P().pos, d = function (q) { return Math.hypot(q.pos.x - p.x, q.pos.z - p.z) + Math.abs((q.pos.y || 0) - p.y) * 4; }, ok = function (q, r) { return q && !q.dead && !(q.ko > 0) && !q._turned && !q._presStorm && q.pos && d(q) < r; };
    const Pr = CBZ.protection, id = CBZ.gov && CBZ.gov.holds ? safe(function () { return CBZ.gov.holds().id; }, null) : null, D = id && Pr && Pr.get ? Pr.get("off_" + id) : null, L = (D && D.memberPedRefs || []).filter(function (q) { return ok(q, 16); }).sort(function (a, b) { return d(a) - d(b); }); if (L[0]) T.with.push(L[0]);
    const V = CBZ.presidentStaff && CBZ.presidentStaff.vpHere ? safe(CBZ.presidentStaff.vpHere, null) : null; if (ok(V, 22) && CBZ.presidentStaff.lend && safe(function () { return CBZ.presidentStaff.lend("vp"); }, null) === V) { T.with.push(V); T.vp = V; } T.with = T.with.map(function (q, i) { q._order = { kind: "wayout" }; q.rage = null; return { p: q, wait: 1.1 + i * 1.3, down: false }; });
  }
  function floor(p, x, z, y) { p._inDark = y > Y - 1; p.pos.x = x; p.pos.z = z; p.moveOrder = null; p.path = null; if (y > 0.2) { p.pos.y = y; if (CBZ.cityFloorPed) CBZ.cityFloorPed(p, y); } else { if (CBZ.cityFloorPed) CBZ.cityFloorPed(p, 0); p.pos.y = CBZ.floorAt ? CBZ.floorAt(x, z) : 0; } if (p.group && p.group.position !== p.pos) p.group.position.copy(p.pos); if (CBZ.bodyTeleported) safe(function () { CBZ.bodyTeleported(p); }); }
  function walk(p, x, z, v, face) { p.controlled = true; p.staffPost = null; p.path = null; p.pause = 0; if (p.state !== "fight") p.state = "walk"; p.moveOrder = { x: x, z: z, speed: v, stop: 0.3, face: face == null ? null : face, strafe: false, vffX: 0, vffZ: 0, leg: false, t: CBZ.now || 0 }; if (p.target && p.target.set) p.target.set(x, 0, z); }

  function held() { const S = CBZ.presStorm; return !!(S && S.hasHim && S.hasHim()); }        // (hands on him: he goes nowhere)
  function down() {
    if (T.in || T.busy || held() || !find() || !build()) return false; const Hs = st(); T.seen = !!(Hs && Hs.last && (CBZ.now || 0) / 1000 - Hs.last.t < 4); company();
    // one hangs on a nail by the ladder, for whoever has none
    const inv = CBZ.game && CBZ.game.cityInv, torch = !(inv && inv.Flashlight > 0) && !!(CBZ.cityEcon && CBZ.cityEcon.add); if (torch) safe(function () { CBZ.cityEcon.add("Flashlight", 1); });
    veil(function () { const a = at(0.2); put(a.x, Y + 0.02, a.z, Math.atan2(a.ux, a.uz)); T.in = true; T.want = 0; T.out = false; T.inT = 0; if (Hs && T.foundAt == null && T.seen) T.foundAt = T.t + 7; if (!(CBZ.playerFlashlight && CBZ.playerFlashlight.on && CBZ.playerFlashlight.on()) && T.with[0]) say(T.with[0].p, torch ? "There's a torch on the nail, sir. They'll see it if they come." : "Mind the ladder, sir. No lights down here."); });
    return true;
  }
  function up(where) {                                              // "house" | "lockup"
    if (!T.in || T.busy) return false;
    veil(function () {
      T.in = false; if (where === "lockup") { const h = T.hut; if (h.raise) h.raise(); if (h.car && h.car._deferred && CBZ.cityMaterializeCar) safe(function () { CBZ.cityMaterializeCar(h.car); });        /* (a phone had not built it yet, and on a slow one never does) */ put(h.stand.x, h.y + 0.08, h.stand.z, h.yaw); T.out = true; T.outT = T.t; if (his()) radio(st() ? "You're outside the wall, sir. They're still turning your house over." : "You're outside the wall, sir."); } else { const q = T.spot; put(q.front.x, q.y + 0.02, q.front.z, Math.atan2(q.nx, q.nz)); T.want = 1; }
      if (where !== "lockup") home(0); else for (let i = T.with.length - 1; i >= 0; i--) { const w = T.with[i], h = T.hut; if (w.p.dead) continue; floor(w.p, h.stand.x + (i ? 0.9 : -0.6), h.stand.z + 0.7 * (i + 1), 0); if (w.p !== T.vp) { free(w.p); T.with.splice(i, 1); } }       // (his guard is the detail's again; she stays with him)
    });
    return true;
  }

  function free(p) { p._order = null; p.moveOrder = null; p.controlled = false; }
  // he is back in the house, and who was with him
  function home(off) { const q = T.spot; T.with.forEach(function (w, i) { if (w.p.dead) return; floor(w.p, q.front.x + (i % 2 ? 0.7 : -0.7) + off, q.front.z, q.y); free(w.p); }); T.with = []; giveBack(); }
  function giveBack() { const v = T.vp; T.vp = null; if (v && !v.dead) { free(v); if (CBZ.presidentStaff && CBZ.presidentStaff.takeBack) safe(function () { CBZ.presidentStaff.takeBack("vp", v); }); } }

  /* THEY COME AFTER HIM. Who goes in is taken from the band that is nearest; they walk with lamps, they run when they see him. */
  function hunt(dt) {
    let S = st(); if (S && S.phase === "over") S = null; if (!T.spot || (!S && !T.after.length)) return;
    if (S && T.foundAt == null && (T.in || T.out) && S.searched >= 5) { T.foundAt = T.t + 30; }
    if (S && T.foundAt != null && T.t > T.foundAt && (!T.found || (T.in && !T.after.length && T.t > T.again && T.tries < 4))) {       // (his guards shot the first four before the cupboard: others try)
      const q = T.spot, B = S.bands.filter(function (b) { return /^(in|go|look|wait|him)$/.test(b.st) && b.men.length; }).map(function (b) { const m = b.men.filter(function (p) { return p && !p.dead && !(p.ko > 0); })[0]; return { b: b, d: m ? Math.hypot(m.pos.x - q.x, m.pos.z - q.z) : 1e9 }; }).sort(function (a, b) { return a.d - b.d; })[0]; if (!B || B.d > 90) return;
      const first = !T.found; T.found = true; T.want = 1; T.again = T.t + 10; T.tries = first ? 1 : T.tries + 1; if (first && his()) radio(T.in ? "They've found the cupboard, sir. Keep moving." : "They've found the way you went, sir. You're ahead of them."); if (!T.in) return; build();
      B.b.men.filter(function (p) { return p && !p.dead && !(p.ko > 0) && p.state !== "fight"; }).slice(0, 4).forEach(function (p, i) { const k = B.b.men.indexOf(p); if (k >= 0) B.b.men.splice(k, 1); if (O().walkCancel) safe(function () { O().walkCancel(p); }); T.after.push({ p: p, wait: Math.min(14, B.d / 3) + 2 + i * 1.5, down: false, s: 0 }); });
    }
    for (let i = T.after.length - 1; i >= 0; i--) {
      const a = T.after[i], p = a.p; if (!p || p.dead || p.ko > 0) { T.after.splice(i, 1); continue; } if (!a.down) { if (!T.in) { back(a); T.after.splice(i, 1); continue; } walk(p, T.spot.front.x, T.spot.front.z, 3); if ((a.wait -= dt) > 0) continue; a.down = true; const q = at(0.2); floor(p, q.x, q.z, Y); if (i === 0) say(p, "Down here!"); if (CBZ.torchHold && CBZ.torchHold.hand && p.char && !p.armed) safe(function () { CBZ.torchHold.hand(p.char); }); continue; }
      if (!T.in || !S) {
        // he is out at the other end: those who were close behind come out of the ground after him; the others turn round
        if (!T.tun) { T.after.splice(i, 1); continue; } a.s = sOf(p.pos); const on = S && T.out && a.s > T.tun.len * 0.35, to = at(on ? a.s + 3 : Math.max(0, a.s - 3)); if (on ? a.s > T.tun.len - 1 : a.s < 1) { if (on) outAfter(a, S); else back(a); T.after.splice(i, 1); } else walk(p, to.x, to.z, on ? 4.6 : 2.6); continue;
      }
      const h = P().pos, s1 = sOf(h), d = Math.hypot(h.x - p.pos.x, h.z - p.pos.z); a.s = sOf(p.pos); const line = (a.s <= T.tun.pts[1].s) === (s1 <= T.tun.pts[1].s) || d < 6, sees = line && d < (P().flashlightOn ? LIT : P().crouch ? UNLIT * 0.6 : UNLIT); if (sees && !a.sees && T.t > (T.shout || 0)) { T.shout = T.t + 4; say(p, "There! I see him!"); } a.sees = sees;
      if (sees && d < 1.5 && P().hp > 0) { caught(p); return; }
      if (sees && p.armed && (S.mean === "kill" || S.armed)) { p.moveOrder = null; p.controlled = false; p.rage = PA(); p.state = "fight"; p.huntPlayer = 1; continue; } if (p.rage) { p.rage = null; p.huntPlayer = 0; }
      const q = at(Math.min(T.tun.len, a.s + 2.6)); walk(p, sees && d < 3 ? h.x : q.x, sees && d < 3 ? h.z : q.z, sees ? 4.6 : 2.3);
    }
  }
  function outAfter(a, S) { const h = T.hut, p = a.p; floor(p, h.stand.x, h.stand.z, 0); free(p); const d = Math.hypot(P().pos.x - p.pos.x, P().pos.z - p.pos.z); say(p, d < 60 ? "There he goes!" : "He had a car here."); if (d < 90 && CBZ.game) CBZ.game.cityLastKnown = { x: P().pos.x, z: P().pos.z, t: CBZ.now }; if (d < 60 && (S.army || S.mean === "kill")) { p.rage = PA(); p.state = "fight"; p.huntPlayer = 1; } else if (CBZ.leave && CBZ.leave.go) safe(function () { CBZ.leave.go(p, { tag: "storm" }); }); }
  function back(a) { const q = T.spot; if (a.down) floor(a.p, q.front.x + 0.6, q.front.z, q.y); if (CBZ.presStorm && CBZ.presStorm.rejoin) CBZ.presStorm.rejoin([a.p], T.spot.room); }
  function caught(p) {
    if (T.busy) return; const L = T.after.filter(function (a) { return a.down && !a.p.dead; }); say(p, "Got him!");
    veil(function () { const q = T.spot; T.in = false; T.want = 1; put(q.front.x, q.y + 0.02, q.front.z, Math.atan2(q.nx, q.nz)); L.forEach(function (a, i) { floor(a.p, q.front.x + (i % 2 ? 0.8 : -0.8), q.front.z + 0.6 * (1 + (i >> 1)), q.y); }); T.after = []; home(1.4); if (CBZ.presStorm && CBZ.presStorm.rejoin) CBZ.presStorm.rejoin(L.map(function (a) { return a.p; }), null); });
  }

  // ---- what is to be heard down there -------------------------------------------------------------------------
  function sound(kind, vol) {
    const A = CBZ.getAudioCtx ? safe(CBZ.getAudioCtx, null) : null, bus = CBZ.audioSfxBus ? (typeof CBZ.audioSfxBus === "function" ? safe(CBZ.audioSfxBus, null) : CBZ.audioSfxBus) : null; if (!A || !A.createOscillator || !A.createGain) return; const t = A.currentTime, out = bus || A.destination;
    safe(function () { for (let k = 0; k < (kind === "drip" ? 3 : 1); k++) { const o = A.createOscillator(), g = A.createGain(), t0 = t + k * 0.19, v = vol * Math.pow(0.36, k); if (kind === "drip") { o.frequency.setValueAtTime(1500, t0); o.frequency.exponentialRampToValueAtTime(620, t0 + 0.05); } else { o.frequency.setValueAtTime(64, t0); o.frequency.exponentialRampToValueAtTime(34, t0 + 0.25); } g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(v, t0 + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t0 + (kind === "drip" ? 0.12 : 0.4)); o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + 0.5); } });
  }

  // the Vice President keeps beside him; a car he takes, she takes; when he is in his own house again she goes about her day
  function her(dt, p) {
    const v = T.vp, B = CBZ.boarding, w = T.with[0]; if (v.dead || !w) { T.vp = null; T.with = []; return; } const c = p.driving && p._vehicle, s = site(), R = s && s.rect;
    if (R && !st() && p.pos.x > R.minX && p.pos.x < R.maxX && p.pos.z > R.minZ && p.pos.z < R.maxZ) { T.with = []; giveBack(); return; }
    if (B && B.seatOf && B.seatOf(v)) { if (!c && B.alight && (w.wait = (w.wait || 0) - dt) < 0) { w.wait = 2; safe(function () { B.alight(v); }); } return; } if (v._cbzArc) return;
    if (c && B && B.board) { if ((w.wait = (w.wait || 0) - dt) < 0) { w.wait = 1.5; v._order = null; v.moveOrder = null; safe(function () { B.board(v, c, { role: "guard", run: true }); }); } return; }
    v._order = v._order || { kind: "wayout" }; const dx = p.pos.x - v.pos.x, dz = p.pos.z - v.pos.z, d = Math.hypot(dx, dz) || 1; if (d > 60) return; walk(v, p.pos.x - dx / d * 1.6, p.pos.z - dz / d * 1.6, d > 6 ? 5 : d > 2.4 ? 3 : 0);
  }
  function verbs() {
    const I = CBZ.interactions; if (verbs.done || !I || !I.registerZone) return; verbs.done = true; const p0 = function () { return P() && P().pos; };
    I.registerZone({ id: "way-out-cupboard", kind: "wayout", radius: 2.2, prio: 30, thumb: "armed", driving: false, find: function (x, z) { const q = T.spot, p = p0(); return q && T.cup && !T.in && !T.busy && p && Math.abs((p.y || 0) - q.y) < 1.4 && Math.hypot(q.front.x - x, q.front.z - z) < 1.7 && (his() || T.found) ? { x: q.x, y: q.y + 1.2, z: q.z } : null; },
      options: [{ id: "way-out-open", slot: "e", prio: 40, campaignSafe: true, canShow: function () { return T.want < 1; }, label: "Open the cupboard", onSelect: function () { open(); } }, { id: "way-out-down", slot: "e", prio: 41, campaignSafe: true, canShow: function () { return T.want >= 1 && !held(); }, label: "Climb down", onSelect: function () { down(); } }] });
    I.registerZone({ id: "way-out-ends", kind: "wayout", radius: 2, prio: 40, thumb: "armed", driving: false, find: function () { if (!T.in || T.busy || !T.tun) return null; const s = sOf(p0()); T.end = s < 1.6 ? "house" : s > T.tun.len - 1.6 ? "lockup" : null; if (!T.end) return null; const q = at(T.end === "house" ? 0 : T.tun.len); return { x: q.x, y: Y + 1.2, z: q.z }; },
      options: [{ id: "way-out-up", slot: "e", prio: 40, campaignSafe: true, canShow: function () { return !!T.end; }, label: function () { return T.end === "lockup" ? "Climb out" : "Climb back up"; }, onSelect: function () { up(T.end); } }] });
    I.registerZone({ id: "way-out-hatch", kind: "wayout", radius: 1.6, prio: 30, thumb: "armed", driving: false, find: function (x, z) { const h = T.hut; return h && h.G.parent && !T.in && !T.busy && Math.hypot(h.hatch.x - x, h.hatch.z - z) < 1.6 ? { x: h.hatch.x, y: h.y + 0.4, z: h.hatch.z } : null; },
      options: [{ id: "way-out-back", slot: "e", prio: 30, campaignSafe: true, canShow: function () { return true; }, label: "Climb down", onSelect: function () { if (!build()) return; veil(function () { const q = at(T.tun.len - 0.2); put(q.x, Y + 0.02, q.z, Math.atan2(-q.ux, -q.uz)); T.in = true; T.out = false; }); } }] });
  }
  function open() { if (T.want < 1) { T.want = 1; if (CBZ.sfxAt && T.spot) safe(function () { CBZ.sfxAt("door_open", T.spot.x, T.spot.z, { vol: 0.4 }); }); } }

  function step(dt) {
    const gm = CBZ.game; if (!gm || gm.mode !== "city") { if (T.in) { T.in = false; } return; } dt = Math.min(0.1, dt || 0); T.t += dt; const p = P(); if (!p || !p.pos) return;
    if (T.world !== root()) { if (T.in) { T.in = false; } Object.assign(T, { world: root(), cand: null, spot: null, tried: 0, cup: null, tun: null, hut: null, open: 0, want: 0, with: [], after: [], vp: null, foundAt: null, found: false, out: false, told: false, veil: null, busy: false }); }        // (the city was built anew)
    if (T.veil) { const v = T.veil; if ((v.t -= dt) <= 0) { T.veil = null; v.then(); T.busy = false; if (v.el) { const e = v.el; e.style.opacity = 0; setTimeout(function () { if (e.parentNode) e.parentNode.removeChild(e); }, 320); } } }
    // the cupboard stands there while he is in the house
    if ((T.look = (T.look || 0) - dt) <= 0) { T.look = 1; const s = site(), R = s && s.rect, home = R && p.pos.x > R.minX && p.pos.x < R.maxX && p.pos.z > R.minZ && p.pos.z < R.maxZ; if (home || T.in) { if (find()) { cupboard(); verbs(); } } if (T.cup) T.cup.G.visible = !!home; const S = st(); if (S && T.spot && T.cup && !T.told && his() && !T.in && S.t > 4) { T.told = true; radio("There's a cupboard in " + NAME[T.spot.room] + ", sir. There's a way out behind it."); } if (!S && !T.in) { T.told = false; T.found = false; T.foundAt = null; } }
    if (T.cup && T.open !== T.want) { T.open += Math.sign(T.want - T.open) * Math.min(Math.abs(T.want - T.open), dt * 1.8); const k = T.open * T.open * (3 - 2 * T.open) * 1.9; T.cup.a.rotation.y = -k; T.cup.b.rotation.y = k; }
    hunt(dt);
    if (T.in) {
      T.inT += dt; if (p.dead) { T.in = false; return; } if (p.pos.y < Y - 1.2 || p.pos.y > Y + 3) { const q = at(sOf(p.pos)); put(q.x, Y + 0.02, q.z); }                                     // (never through the floor of it)
      for (const w of T.with) { const q = w.p; if (!q || q.dead) continue; if (!w.down) { if ((w.wait -= dt) > 0) { walk(q, T.spot.front.x, T.spot.front.z, 3); continue; } w.down = true; const a = at(0.2); floor(q, a.x, a.z, Y); continue; } const s = sOf(p.pos), i = T.with.indexOf(w), m = sOf(q.pos), to = at(Math.max(0, s - 1.5 - i * 1.2)), d = Math.hypot(to.x - q.pos.x, to.z - q.pos.z); const g = at(Math.max(0, Math.min(s - 1.3 - i * 1.2, m + 2.4))); walk(q, d > 2.6 ? g.x : to.x, d > 2.6 ? g.z : to.z, d > 5 ? 5 : d > 1 ? 3 : d > 0.4 ? 1.6 : 0); }
      if ((T.drip -= dt) <= 0) { T.drip = 2.2 + ((T.t * 7.3) % 1) * 4.5; sound("drip", 0.05); } if (st() && (T.bump -= dt) <= 0) { T.bump = 3 + ((T.t * 3.7) % 1) * 5; sound("bump", Math.max(0.04, 0.22 - sOf(p.pos) * 0.0022)); }
    } else {
      // he takes the wheel, and whoever came with him gets in
      if (T.vp) her(dt, p);
      if (T.tun && !T.after.length && !T.busy && (T.idle = (T.idle || 0) + dt) > 20) { tear(); T.idle = 0; } if (T.after.length || T.busy) T.idle = 0;
    }
  }
  if (CBZ.onUpdate) CBZ.onUpdate(39.32, step);
  if (CBZ.onAlways) { CBZ.onAlways(2.05, noDay); CBZ.onAlways(94.55, gloom); CBZ.onAlways(99.94, gloom); CBZ.onAlways(99.95, dayBack); }
  CBZ.sunless = function () { return T.in; };
  // for his guards he is at the cupboard as long as he is down there: they stand before it (city/protection.js)
  function standIn() { if (!T.in || !T.spot) return null; const q = T.spot, S = T.stand || (T.stand = Object.create(CBZ.player, { pos: { value: new THREE.Vector3(), writable: true } })); S.pos.set(q.front.x, q.y, q.front.z); return S; }
  CBZ.presTunnel = { spot: find, inside: function () { return T.in; }, standIn: standIn,
    // somebody is behind him, or is just about to be: the storm does not end yet (president_storm.js)
    chased: function () { return T.in && T.inT < 170 && (T.after.length > 0 || (T.foundAt != null && !T.found && T.t < T.foundAt + 3)); }, out: function () { return T.out; }, open: open, down: down, up: up, step: step, _T: T, _at: at, _sOf: sOf, Y: Y,
    state: function () { return { room: T.spot && T.spot.room, open: +T.open.toFixed(2), in: T.in, out: T.out, s: T.in && T.tun ? Math.round(sOf(P().pos)) : null, len: T.tun ? Math.round(T.tun.len) : null, lockup: T.hut ? [Math.round(T.hut.x), Math.round(T.hut.z)] : null, car: !!(T.hut && T.hut.car), with: T.with.length, after: T.after.map(function (a) { return a.down ? Math.round(a.s) : "up"; }), seen: T.seen, found: !!T.found }; } };
})();
