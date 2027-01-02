/* ============================================================
   city/gangmansion.js: WHERE A BOSS LIVES, AND HOW HE GETS ABOUT. (Gang City, Frontier)

   OWNER: "do a huge overhaul of gangs and mafia ... gang bosses not always being at hq but mansions with tons of gang members as
   security and traveling with them and those gang mansions can be found by following gang members".

   A boss sat at his desk day and night. Now he has a day:

     THE HOUSE   six of the great houses that stand in the world anyway (city/mansions.js) belong to six crews. From the street it is
                 any rich man's house: nobody has written his name on it. What gives it away is what is there: his men at the gate, at
                 the door, on the balcony, walking round it, inside; more by night than by day. They let their own in, tell a stranger
                 to go, twice, and then they shoot; and they telephone for more.
     THE DAY     (want) he sleeps and has breakfast there, sits at his desk at the HQ, goes to a restaurant, to a club, and home.
                 Where he is, there he is: at the HQ his lieutenant has the chair until he comes (city/gangs.js, the stand-in).
     THE ROAD    he drives in three cars. His men are out first and stand round him, and get in last (step: load, ride, out). The other
                 crews' bosses, who have no such house, drive to their table and their club in the same way, and sleep over the HQ.
     HOW YOU     every three hours two men take a bag from the HQ to the house in one car and come back. Go after them. Too close, and they
     FIND IT     take a longer way; closer still, and one gets out and asks. Or a man of theirs you hold tells you, for his life. A house
                 you have seen guarded is on your map from then on, and whose it is as soon as you know.
     TAKING IT   when nobody of his is left standing in it and you are, it is yours (city/zillow.js give). His death is what it always
                 was (city/gangs.js cityGangMemberDown, succeedBoss).

   FAR AWAY none of it has a body: a party is a place, or a distance along a road. The cars and the men are there before you can see
   them and go when you no longer can. The host simulates; a guest sees the men and the cars, and has the gates and his own map.

   A PARTY is whoever drives somewhere together. KIND says how many cars, who sits where, whom they drive (vip) and where they want to
   be at this hour; city/gangblood.js adds his family, the men who come for you, and the ones who took your money.

     CBZ.gangMansion   list()  of(gangId)  opens(id, x, z)  known()  learn(gangId, whose)  down(gang, ped, how)  crime(type, x, z)
                       kind(name, def)  party(gang, kind)  give(gangId, toId | "player")  audit()
   LOAD: after city/gangs.js, city/mansions.js, city/errand.js, city/garrison.js, city/citystaff.js, city/boarding.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !CBZ.roadGraph) return;
  const g = CBZ.game || (CBZ.game = {}), RG = CBZ.roadGraph, hyp = Math.hypot, PI = Math.PI, H01 = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5; };
  const PHONE = CBZ.deviceClass === "phone" || !!CBZ.isMobileDevice;
  const MOST = 6;                                            // (of the nine; the others are for sale)
  const FIRST = { cosa: 0.25, cartel: 0.35 };                // (who chooses before the rest: their way counts as that much shorter)
  const V = 13, TOP = 14, GAP = 8.6, NEAR = PHONE ? 205 : 235, FAR = 470, GONE = 540;
  const str = function (s) { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return Math.abs(h) % 99991; };
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; }, hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, today = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const E = function () { return CBZ.cityErrand; }, arena = function () { return CBZ.city && CBZ.city.arena; }, me = function () { return CBZ.player; }, actor = function () { return CBZ.city && CBZ.city.playerActor; };
  const dist = function (a, b) { return hyp(a.x - b.x, a.z - b.z); }, up = function (m) { return !!(m && !m.dead && !(m.ko > 0) && !m.restraint && !m.culled); };
  const unseen = function (x, z, y) { return !CBZ.leave || CBZ.leave.unseen({ x: x, y: y || 0, z: z }); }, hidden = function (m) { return unseen(m.pos.x, m.pos.z, m.pos.y); };
  // open ground somebody can stand on
  const clear = function (x, z, r) { for (const c of CBZ.colliders || []) if (c && x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r && !(c.y0 > 1.8) && !(c.y1 < 0.3)) return false; return !(CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)); };
  const plain = function (p, r) { if (!CBZ.leave || dist(p, me().pos) > r) return false; const s = CBZ.leave.seen(p); return !!(s && s.onScreen && !s.occluded); };
  const say = function (m, t, s) { if (!up(m)) return false; return CBZ.FRONTIER && CBZ.frontier && CBZ.frontier.speak ? CBZ.frontier.speak(m, t, s || 3) : CBZ.citySay && CBZ.citySay(m, t, null, { secs: s || 3, ear: 34 }); };
  const crews = function () { return (CBZ.cityGangs || []).filter(function (q) { return q && !q.isPlayer && !q.absorbed && q.kind !== "militia"; }); };
  const gangOf = function (id) { return (CBZ.cityGangs || []).find(function (q) { return q && q.id === id; }) || null; };
  const hqOf = function (q) { return q.hq && q.hq.lot || q.turf && q.turf[0] || null; };
  const recOf = function (id) { const M = CBZ.mansions; return M && id ? M.list.find(function (r) { return r.id === id; }) || null : null; };
  const houseOf = function (q) { return q && q.house && !q.house.lost ? recOf(q.house.id) : null; };
  const first = function (q) { return String(q.bossName || q.boss && q.boss.name || "the boss").split(" ")[0]; };

  /* ================================================================ WHOSE HOUSE
     Nearest first, and it stays his (city/gangs.js saves gang.house = { id, known: 0 | 1 seen | 2 and whose, lost }). */
  let mark = "";
  const keyOf = function (L) { return L.map(function (q) { return q.id + (q.house ? q.house.id + (q.house.lost ? "-" : "") : "?"); }).join() + CBZ.mansions.list.length; };
  function settle() {
    const M = CBZ.mansions, L = crews(); if (!M || !M.list.length || !L.length) return;
    const own = function (r) { const h = r.lot.building.home; return !!(h && h.owned) || !!(CBZ.cityOwnsLot && CBZ.cityOwnsLot(r.lot)); };
    if (keyOf(L) === mark && M.list[0].lot._gangSet) return;
    const used = {}; let n = 0;
    for (const q of L) if (q.house && q.house.id) { used[q.house.id] = 1; if (houseOf(q) && own(houseOf(q))) q.house.lost = true; if (!q.house.lost) n++; }
    const pairs = [];
    for (const q of L) { const l = !q.house && hqOf(q); if (l) for (const r of M.list) if (!used[r.id] && !own(r)) pairs.push([hyp(l.cx - r.lot.cx, l.cz - r.lot.cz) * (FIRST[q.id] || 1), q, r]); }
    pairs.sort(function (a, b) { return a[0] - b[0]; });
    for (const p of pairs) { if (n >= MOST) break; if (p[1].house || used[p[2].id]) continue; p[1].house = { id: p[2].id, known: 0, lost: false }; used[p[2].id] = 1; n++; }
    for (const q of L) if (!q.house && hqOf(q)) q.house = { id: null, known: 0, lost: false };
    // off the market while it is his (lot.private: city/zillow.js, city/plots.js), and nobody else lives there (city/residents.js)
    for (const r of M.list) { const q = L.find(function (k) { return houseOf(k) === r; }) || null, was = r.lot._gang; r.lot._gangSet = true; r.lot._gang = q ? q.id : null; if (q) r.lot.private = true; else if (was) r.lot.private = false; }
    mark = keyOf(L);
  }
  // one of theirs, a friend of theirs, or somebody they have been told to let in
  function welcome(q) {
    const m = g.cityMembership; if (!q) return false; const S = SITES.get(q.id); if (S && S.hot > 0 || q.wrong) return false;
    return !!(m && m.gangId === q.id || q.playerFriendly || S && S.guest > 0 || CBZ.cityAreAllied && g.playerGang && CBZ.cityAreAllied("player", q.id) || (CBZ.cityGangStanding && CBZ.cityGangStanding(q.id) >= 45));
  }

  /* ================================================================ THE GROUND
     Where a car gets to from the gate, and where a man stands: a metre grid of what is solid there now, the pools and the drive.
     Read off the place itself, so it is right for every house of the list and for the next one. */
  function ground(rec) {
    const M = CBZ.mansions, est = rec && M.built.get(rec.id); if (!est || est.down || !est.group) return null; if (est._ground) return est._ground.ok ? est._ground : null;
    const L = M.lands().find(function (l) { return l.id === rec.id; }); if (!L) return null;
    const x0 = L.minX, z0 = L.minZ, W = Math.ceil(L.maxX - x0), D = Math.ceil(L.maxZ - z0), car = new Uint8Array(W * D), man = new Uint8Array(W * D), pave = new Uint8Array(W * D);
    const lay = function (A, a0, a1, b0, b1, r, v) { const i0 = Math.max(0, Math.ceil(a0 - r - x0 - 0.5)), i1 = Math.min(W - 1, Math.floor(a1 + r - x0 - 0.5)), j0 = Math.max(0, Math.ceil(b0 - r - z0 - 0.5)), j1 = Math.min(D - 1, Math.floor(b1 + r - z0 - 0.5)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) A[j * W + i] = v; };
    const own = function (q) { const a = est.w(q[0], q[2]), b = est.w(q[1], q[3]); return [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])]; };
    const leaves = new Set((est.leaves || []).map(function (l) { return l.solid; }));
    for (const c of CBZ.colliders || []) { if (!c || c.maxX < x0 || c.minX > L.maxX || c.maxZ < z0 || c.minZ > L.maxZ || leaves.has(c) || c.y0 != null && c.y0 > 1.5 || c.y1 != null && c.y1 < 0.3) continue; lay(car, c.minX, c.maxX, c.minZ, c.maxZ, 1.3, 1); lay(man, c.minX, c.maxX, c.minZ, c.maxZ, 0.45, 1); }
    for (const p of est.pools || []) { const q = own([p[0] - p[3] / 2, p[0] + p[3] / 2, p[2] - p[4] / 2, p[2] + p[4] / 2]); lay(car, q[0], q[1], q[2], q[3], 1.6, 1); lay(man, q[0], q[1], q[2], q[3], 0.8, 1); }
    for (const p of est.paved || []) { const q = own(p); lay(pave, q[0], q[1], q[2], q[3], 0.2, 1); }
    const at = function (i) { return { x: x0 + (i % W) + 0.5, z: z0 + ((i / W) | 0) + 0.5 }; }, cell = function (x, z) { const i = Math.floor(x - x0), j = Math.floor(z - z0); return i < 0 || j < 0 || i >= W || j >= D ? -1 : j * W + i; };
    const gate = L.gate, bd = rec.lot.building, dr = bd.door, hx = bd.x, hz = bd.z, s = (hx - gate.x) * gate.nx + (hz - gate.z) * gate.nz < 0 ? -1 : 1, nx = gate.nx * s, nz = gate.nz * s;      // (n: in)
    const G = est._ground = { ok: false, rec: rec, est: est, gate: { x: gate.x, z: gate.z, nx: nx, nz: nz, w: gate.w || 5 }, land: L, outer: { x: gate.x - nx * 5, z: gate.z - nz * 5 }, front: { x: dr.x - dr.nx * 5.2, z: dr.z - dr.nz * 5.2, nx: dr.nx, nz: dr.nz } };
    // the drive: from the gate over what is paved, as near to the front door as a car comes
    let from = -1; for (let k = 2; k < 9 && from < 0; k++) { const c = cell(gate.x + nx * k, gate.z + nz * k); if (c >= 0 && !car[c]) from = c; }
    if (from < 0) return null;
    const cost = new Float32Array(W * D).fill(1e9), prev = new Int32Array(W * D).fill(-1), Q = [[from]]; cost[from] = 0;       // (buckets of half a metre)
    for (let b = 0; b < Q.length; b++) for (let k = 0; Q[b] && k < Q[b].length; k++) {
      const c = Q[b][k], i = c % W, j = (c / W) | 0; if (cost[c] < b / 2 - 0.5) continue;
      for (let e = 0; e < 8; e++) { const a = i + [1, -1, 0, 0, 1, 1, -1, -1][e], o = j + [0, 0, 1, -1, 1, -1, 1, -1][e]; if (a < 0 || o < 0 || a >= W || o >= D) continue; const n = o * W + a; if (car[n] || e > 3 && (car[j * W + a] || car[o * W + i])) continue; const t = cost[c] + (e > 3 ? 1.414 : 1) * (pave[n] ? 1 : 5); if (t < cost[n] - 0.01) { cost[n] = t; prev[n] = c; const u = Math.round(t * 2); (Q[u] || (Q[u] = [])).push(n); } }
    }
    let best = -1, bs = 1e9; for (let c = 0; c < W * D; c++) if (cost[c] < 1e8) { const p = at(c), v = hyp(p.x - G.front.x, p.z - G.front.z) + cost[c] * 0.04 + (pave[c] ? 0 : 5); if (v < bs) { bs = v; best = c; } }
    if (best < 0) return null;
    const line = [], clear = function (a, b) { const d = hyp(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / 0.5)), soft = !pave[cell(a.x, a.z)] || !pave[cell(b.x, b.z)]; for (let k = 0; k <= n; k++) { const c = cell(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n); if (c < 0 || car[c] || !soft && !pave[c]) return false; } return true; };
    for (let c = best; c >= 0; c = prev[c]) line.push(at(c)); line.reverse();
    const pull = [line[0]]; for (let i = 0; i < line.length - 1;) { let k = line.length - 1; while (k > i + 1 && !clear(line[i], line[k])) k--; pull.push(line[k]); i = k; }
    G.drive = [G.outer, { x: gate.x, z: gate.z }].concat(pull).map(function (p) { return { x: p.x, z: p.z, r: 6 }; });
    // the cars' own ground is kept clear of standing men
    const solid = man.slice(), P = RG.path(G.drive, G.drive.map(function (q) { return q.r; }), null); G.len = P.len; for (let k = 0; k < P.n; k++) lay(man, P.x[k], P.x[k], P.z[k], P.z[k], 1.9, 1);
    // places beside the drive where a car stands and the drive stays free: on the paving first, then on the grass
    G.lots = []; for (const soft of [false, true]) for (let v = P.len - 2; v > 13 && G.lots.length < (soft ? 6 : 11); v -= 1.5) { const o = RG.pathAt(P, v); for (const s of [3.5, -3.5, 6.7, -6.7]) {
      const x = o.x + Math.cos(o.h) * s, z = o.z - Math.sin(o.h) * s, sh = Math.sin(o.h), ch = Math.cos(o.h); let ok = hyp(x - G.front.x, z - G.front.z) > 4.5; for (let k = 0; ok && k < P.n; k++) if (hyp(P.x[k] - x, P.z[k] - z) < 3) ok = false;
      for (let a = -2.8; ok && a <= 2.8; a += 0.7) for (const b of [-1.2, 0, 1.2]) { const c = cell(x + sh * a + ch * b, z + ch * a - sh * b); if (c < 0 || solid[c] || !soft && !pave[c]) { ok = false; break; } }
      if (ok && !G.lots.some(function (q) { const dx = q.x - x, dz = q.z - z; return Math.abs(dx * sh + dz * ch) < 6 && Math.abs(dx * ch - dz * sh) < 2.9; })) G.lots.push({ x: x, z: z, h: o.h + PI });
    } }
    for (const q of G.lots) lay(man, q.x - Math.abs(Math.sin(q.h)) * 1.6, q.x + Math.abs(Math.sin(q.h)) * 1.6, q.z - Math.abs(Math.cos(q.h)) * 1.6, q.z + Math.abs(Math.cos(q.h)) * 1.6, 1.3, 1);
    G.lot = function (n) { const L = G.lots.filter(function (q) { return !((q.t || 0) > (CBZ.now || 0)) && !(CBZ.cityCars || []).some(function (c) { return c && c.pos && !c._scrapped && Math.abs(c.pos.x - q.x) < 9 && hyp(c.pos.x - q.x, c.pos.z - q.z) < 3.6; }); }); return L.length < n ? null : L.slice(0, n); };
    G.free = function (x, z, r) { let o = null, bd2 = 1e9; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const c = cell(x + i, z + j), d = i * i + j * j; if (c >= 0 && !man[c] && d < bd2) { bd2 = d; o = at(c); } } return o; };
    // the balconies and the flat roofs one can stand on: nothing over them, as wide as two men
    const PL = (CBZ.platforms || []).filter(function (p) { const t = p.top; return t > 2.6 && t < 12 && p.minX > x0 && p.maxX < L.maxX && p.minZ > z0 && p.maxZ < L.maxZ && p.maxX - p.minX > 1.7 && p.maxZ - p.minZ > 1.7; }); G.high = [];
    for (const p of PL) {
      const x = clamp(gate.x, p.minX + 0.8, p.maxX - 0.8), z = clamp(gate.z, p.minZ + 0.8, p.maxZ - 0.8), t = p.top, on = function (q, a) { return x > q.minX - 0.35 && x < q.maxX + 0.35 && z > q.minZ - 0.35 && z < q.maxZ + 0.35 && a; };
      if (PL.some(function (q) { return q !== p && on(q, q.top > t + 0.3 && q.top < t + 4.5); }) || (CBZ.colliders || []).some(function (q) { return on(q, (q.y0 == null ? 0 : q.y0) < t + 1.7 && (q.y1 == null ? 99 : q.y1) > t + 0.25); })) continue;
      if (!G.high.some(function (q) { return hyp(q.x - x, q.z - z) < 6; })) G.high.push({ x: x, z: z, y: t, d: hyp(x - gate.x, z - gate.z) });
    }
    G.high.sort(function (a, b) { return a.d - b.d; });
    G.ok = true; return G;
  }
  const inside = function (l, p, r) { return p.x > l.minX + r && p.x < l.maxX - r && p.z > l.minZ + r && p.z < l.maxZ - r; };
  const indoors = function (rec, p) { const b = rec.lot.building; return Math.abs(p.x - b.x) < b.w / 2 && Math.abs(p.z - b.z) < b.d / 2; };

  /* ================================================================ HIS MEN AT THE HOUSE
     A post each (city/citystaff.js mints and takes back the body, city/garrison.js stands it there and fights from it). The dead are
     missing until the next day, and then only as many come as he can pay. */
  const SITES = new Map();
  const face = function (x, z) { return Math.atan2(x, z); };
  function site(q) {
    const rec = houseOf(q), old = SITES.get(q.id); if (old) { if (old.rec === rec && rec && !rec.lot.demolished) return old; drop(old); }
    if (!rec || rec.lot.demolished) return null; const G = ground(rec); if (!G) return null;
    const S = { gang: q, rec: rec, G: G, venue: "gangmansion:" + q.id, posts: [], dogs: [], hot: 0, foe: null, warn: 0, warnT: 0, calm: 0, guest: 0, called: 0, gate: 0, lost: 0 };
    SITES.set(q.id, S); CBZ.cityStaffVenue(S.venue, { stations: 0, note: "gang house" });
    const k = G.gate, tx = -k.nz, tz = k.nx, f = G.front, ux = -f.nz, uz = f.nx, b = rec.lot.building, out = face(-k.nx, -k.nz), night = function () { const h = hour(); return h >= 19.5 || h < 6.5; };
    const post = function (id, x, z, dir, o) {
      o = o || {}; const at = o.y || o.in ? { x: x, z: z } : G.free(x, z, 5); if (!at) return;
      const rk = o.rk || "soldier", opts = Object.assign(CBZ.cityGangMan.opts(q, rk), { pin: false, seed: S.venue + id, allowVisibleSpawn: false }); if (o.weapon) opts.weapon = o.weapon; if (o.y) opts.floorY = o.y;
      const R = { S: S, id: id, rk: rk, ring: o.ring || null, i: 0, wait: 0, x: at.x, z: at.z, y: o.y || 0 };
      R.post = CBZ.cityStaffPost({ venue: S.venue, id: S.venue + ":" + id, x: at.x, z: at.z, face: dir, job: "gang guard", opts: opts, near: 175, far: 330,
        alive: function () { return SITES.get(q.id) === S && (!o.when || o.when() || S.hot > 0); },
        after: function (m) { CBZ.cityGangMan.join(m, q, rk); m._site = R; CBZ.cityPostStand(m, { x: at.x, z: at.z, y: o.y || null, face: dir, kind: o.kind || "watch", radius: o.y ? 0.8 : 1.1, leash: o.leash || 34, senses: 30, relaxed: true, minStars: 9, returnT: 6, tag: "gangmansion:" + id, threat: function (a) { return foeOf(S, a); } }); },
        release: function (m) { CBZ.cityGangMan.leave(m); if (m._post) CBZ.cityPostRelease(m, "released"); return false; } });
      if (R.post) S.posts.push(R);
    };
    const w2 = k.w / 2 + 1.5;
    post("gateL", k.x + k.nx * 1.8 + tx * w2, k.z + k.nz * 1.8 + tz * w2, out, { rk: "enforcer", leash: 30 }); post("gateR", k.x + k.nx * 1.8 - tx * w2, k.z + k.nz * 1.8 - tz * w2, out, { leash: 30 });
    post("doorL", f.x + ux * 2.6 + f.nx * 1.6, f.z + uz * 2.6 + f.nz * 1.6, face(-f.nx, -f.nz), { rk: "enforcer" }); post("doorR", f.x - ux * 2.6 + f.nx * 1.6, f.z - uz * 2.6 + f.nz * 1.6, face(-f.nx, -f.nz), {});
    if (G.high[0]) post("highA", G.high[0].x, G.high[0].z, face(k.x - G.high[0].x, k.z - G.high[0].z), { y: G.high[0].y, leash: 3, weapon: "Carbine" });
    if (G.high[1]) post("highB", G.high[1].x, G.high[1].z, face(G.high[1].x - b.x, G.high[1].z - b.z), { y: G.high[1].y, leash: 3, weapon: "Carbine", when: PHONE ? night : null });
    // round the house: two together by day, two more by night
    const ring = [], hw = b.w / 2 + 6, hd = b.d / 2 + 6, L = G.land; for (const [i, j] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) { const p = G.free(clamp(b.x + i * hw, L.minX + 3, L.maxX - 3), clamp(b.z + j * hd, L.minZ + 3, L.maxZ - 3), 5); if (p) ring.push(p); }
    if (ring.length > 3) { const r = function (i) { return ring[i % ring.length]; }; post("walkA", r(1).x, r(1).z, 0, { ring: ring }); post("walkB", r(1).x + 1.4, r(1).z + 0.5, 0, { ring: ring }); const h = ring.length >> 1; post("walkC", r(1 + h).x, r(1 + h).z, 0, { ring: ring, when: night }); if (!PHONE) post("walkD", r(1 + h).x + 1.4, r(1 + h).z + 0.5, 0, { ring: ring, when: night }); }
    // the garden side, and the hall
    const gx = b.x + (b.x - f.x), gz = b.z + (b.z - f.z); post("backA", gx + ux * 7, gz + uz * 7, face(gx - b.x, gz - b.z), {}); post("backB", gx - ux * 7, gz - uz * 7, face(gx - b.x, gz - b.z), { when: PHONE ? night : null });
    const d = b.door; for (const s of [1, -1]) { const p = G.free(d.x + d.nx * 1.4 + ux * 1.9 * s, d.z + d.nz * 1.4 + uz * 1.9 * s, 2); if (p && indoors(rec, p)) post(s > 0 ? "hallL" : "hallR", p.x, p.z, face(-d.nx, -d.nz), { in: true, rk: s > 0 ? "lt" : "soldier", leash: 16, when: s < 0 && PHONE ? night : null }); }
    CBZ.cityStaffStations(S.venue, S.posts.length); return S;
  }
  function drop(S) { SITES.delete(S.gang.id); if (CBZ.cityStaffVenue) CBZ.cityStaffVenue(S.venue, { stations: 0 }); for (const o of S.dogs) LEFT.push({ dog: o }); if (CBZ.gangBlood) CBZ.gangBlood.left(S); }
  const menOf = function (S) { const o = []; for (const R of S.posts) if (R.post.ped && up(R.post.ped)) o.push(R.post.ped); for (const p of PARTIES) if (p.gang === S.gang && p.at === "home" && p.ph !== "ride") for (const m of p.men) if (up(m) && !m.inCar) o.push(m); return o; };
  function foeOf(S, a) { const f = S.foe; if (!(S.hot > 0) || !f || f.dead || !f.pos) return null; return dist(f.pos, a.pos) < 75 ? f : null; }
  function alarm(S, foe, by) {
    if (!foe || foe.dead || foe.gang === S.gang.id) return; const again = S.hot > 0; S.hot = 28; S.foe = foe; if (again) return;
    const L = menOf(S), P = foe.pos; L.sort(function (a, b) { return dist(a.pos, P) - dist(b.pos, P); }); if (L[0]) say(by && up(by) ? by : L[0], ["At the wall! At the wall!", "Gun! Gun at the house!", "He's in the grounds!"][str(S.gang.id) % 3], 2.6);
    if (CBZ.cityPostAlert) CBZ.cityPostAlert(S.rec.lot.cx, S.rec.lot.cz, 80, foe);
    S.callT = 6; if (foe === actor()) wrong(S.gang, "shot", 0);
  }
  // you have done them a wrong, and they know it was you (city/gangblood.js: what they do about it)
  function wrong(q, what, n) { if (CBZ.gangBlood) CBZ.gangBlood.wrong(q, what, n); else if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(q.id, 0.6); }
  const drawn = function () { return !!(CBZ.cityHasGun && CBZ.cityHasGun()); };
  function look(S, dt) {
    const P = me(), A = actor(), L = menOf(S), G = S.G, q = S.gang; S.guest = Math.max(0, S.guest - dt);
    // who has put a hand on one of them
    for (const m of L) if (m.rage && !m.rage.dead && m.rage.gang !== q.id && (!(S.hot > 0) || m.rage !== S.foe)) { alarm(S, m.rage, m); break; }
    if (S.hot > 0) {
      const f = S.foe, there = f && !f.dead && f.pos && hyp(f.pos.x - S.rec.lot.cx, f.pos.z - S.rec.lot.cz) < 95; S.hot = there ? Math.max(S.hot, 12) : S.hot - dt; if (f && f.dead || S.hot <= 0) { S.hot = 0; S.foe = null; S.warn = 0; }
      if (S.callT > 0 && (S.callT -= dt) <= 0 && S.called <= 0 && L.length) { S.called = 600; say(L[L.length - 1], "They're at the house. Send everybody.", 3); help(S); }
    }
    S.called = Math.max(0, S.called - dt);
    for (const R of S.posts) walk(R, dt);
    if (!P || !P.pos || P.dead || !A || CBZ.aloft && CBZ.aloft(30)) return;
    const p = P.pos, dg = hyp(p.x - G.gate.x, p.z - G.gate.z), inL = inside(G.land, p, 0.4) && p.y < 25, ok = welcome(q), man = function () { return L.slice().sort(function (a, b) { return dist(a.pos, p) - dist(b.pos, p); }); };
    // you have seen it for yourself: men with guns at a rich man's gate. Whose they are you know when you have seen HIM there
    if (dg < 110 && q.house.known < 2) { const M = L.find(function (m) { return plain(m.pos, 95); }), b = q.boss; S.look = M ? (S.look || 0) + dt : 0; if (S.look > 1.2) learn(q, 1); if (b && !b.dead && b.pos && inside(G.land, b.pos, -6) && plain(b.pos, 40)) learn(q, 2); }
    if (!inL) S.eyes = false; if (S.hot > 0 && S.foe === A) { S.eyes = true; return; }
    if (ok) { S.warn = 0; if (dg < 9 && S.gate <= 0 && !inL) { S.gate = 90; const m = man()[0]; if (m && dist(m.pos, p) < 14) say(m, ["Go on up. He knows you're coming.", "Evening. Go on through.", "You're all right. In you go."][(str(q.id) + today()) % 3], 2.8); } S.gate = Math.max(0, S.gate - dt); return; }
    S.gate = Math.max(0, S.gate - dt);
    if (!inL) { if ((S.calm += dt) > 25) S.warn = 0; if (dg < 10 && S.gate <= 0) { const m = man()[0]; if (m && dist(m.pos, p) < 16) { S.gate = 24; m._lookAt = A; m._lookUntil = (CBZ.now || 0) + 4000; say(m, S.warn || drawn() ? "I told you. Keep moving." : ["This is a private road. Turn round.", "Nothing here for you. Keep walking.", "You lost? Back the way you came."][str(q.id) % 3], 3); S.warn = S.warn || 0.5; } } return; }
    S.calm = 0; const see = man().find(function (m) { return CBZ.brain && CBZ.brain.perception ? CBZ.brain.perception.sees(m, A) : dist(m.pos, p) < 20; }); if (!see) return; S.eyes = true;
    see._lookAt = A; see._lookUntil = (CBZ.now || 0) + 1500; if (S.stole) { wrong(q, "stole", S.stole); S.stole = 0; alarm(S, A, see); return; } if (S.warn < 1) { S.warn = 1; S.warnT = 0; say(see, "Hey. You're on the wrong side of that wall. Out.", 3); return; }
    S.warnT += dt * (indoors(S.rec, p) ? 3 : 1) * (drawn() ? 4 : 1);
    if (S.warn < 2 && S.warnT > 8) { S.warn = 2; say(see, "Last time. Walk back out, now.", 3); } else if (S.warnT > 14) alarm(S, A, see);
  }
  // the ones who walk: to the next corner, a while there, and on
  function walk(R, dt) {
    const m = R.post.ped; if (!R.ring || !up(m) || !m._post || m.rage) return; if (hyp(m.pos.x - m._post.x, m.pos.z - m._post.z) > 1.8) return; if ((R.wait -= dt) > 0) return;
    R.i = R.i ? R.i + 1 : 1 + R.ring.findIndex(function (p) { return hyp(p.x - R.x, p.z - R.z) < 3; }); const n = R.ring[R.i % R.ring.length], s = /B|D/.test(R.id) ? 1.3 : 0, b = R.S.rec.lot.building, l = hyp(n.x - b.x, n.z - b.z) || 1;
    m._post.x = n.x + (n.z - b.z) / l * s; m._post.z = n.z - (n.x - b.x) / l * s; m._post.fx = (n.x - b.x) / l; m._post.fz = (n.z - b.z) / l; R.wait = 3 + 7 * H01(R.i, str(R.id), 0x6a1);
  }
  // two dogs in the garden, as at the HQ (city/dogs.js)
  function dogs(S) {
    if (!CBZ.citySpawnDog) return; const p = me().pos, d = hyp(S.rec.lot.cx - p.x, S.rec.lot.cz - p.z); S.dogs = S.dogs.filter(function (o) { return o && !o.dead && !o.tamed; });
    if (d > 330) { for (const o of S.dogs.slice()) if (o.pos && unseen(o.pos.x, o.pos.z) && CBZ.cityRemoveDog && CBZ.cityRemoveDog(o)) { S.dogs.splice(S.dogs.indexOf(o), 1); S.dogDay = -1; } return; }
    if (d > 200 || d < 40 || S.dogs.length || S.dogDay === today()) return; S.dogDay = today(); const b = S.rec.lot.building, f = S.G.front;
    for (const s of [1, -1]) { const q = S.G.free(b.x + (b.x - f.x) * 0.9 + s * 9, b.z + (b.z - f.z) * 0.9 + s * 3, 6); if (q && unseen(q.x, q.z)) { const o = CBZ.citySpawnDog({ x: q.x, z: q.z, role: "guard", breed: s > 0 ? "mastiff" : "pit", gang: S.gang.id, home: { x: q.x, z: q.z }, homeRadius: 11, heading: s }); if (o) S.dogs.push(o); } }
  }
  /* NOBODY OF HIS IS LEFT STANDING IN IT, AND YOU ARE: it is yours, and the keys are on the hook. */
  function taken(S) {
    const P = me(); if (!P || !P.pos || P.dead || !inside(S.G.land, P.pos, 0) || !(S.lost > 4)) return; if (menOf(S).some(function (m) { return !m.surrender; })) return;
    const b = S.gang.boss; if (b && up(b) && inside(S.G.land, b.pos, 0) && !b.surrender) return; give(S.gang, "player");
  }
  /* the house changes hands: by force, or because it was agreed. to: another crew, or you */
  function give(q, to) {
    q = typeof q === "string" ? gangOf(q) : q; const rec = houseOf(q); if (!rec) return false; const o = to === "player" ? null : typeof to === "string" ? gangOf(to) : to, S = SITES.get(q.id); if (to !== "player" && !o) return false;
    q.house.lost = true; if (S) drop(S); if (o) { if (houseOf(o)) o.house.lost = true; o.house = { id: rec.id, known: q.house.known, lost: false }; q.house = { id: null, known: 0, lost: false }; }
    settle(); if (!o) { const Z = CBZ.cityZillow; if (Z && Z.give) Z.give(rec.lot); } if (CBZ.cityGangAddStanding && !o && S && S.lost) CBZ.cityGangAddStanding(q.id, -20); return true;
  }

  /* ================================================================ HIS DAY */
  const clock = function () { return today() * 24 + ((CBZ.cityHour ? CBZ.cityHour() : 12) + 18) % 24; };
  const own = function (p, k) { return (hour() + 24 - (H01(str(p.gang.id), k || 3, 0x6b1) - 0.5) * 2) % 24; };             // (nobody does it all on the stroke)
  // where he eats, buys and sits at night: one of the nearest four, another every day
  const PLACES = { meal: /^(restaurant|diner|steak|steakhouse|bistro|grill|food|cafe|eatery|pizza)$/i, club: /^(club|nightclub|stripclub|casino|bar|lounge)$/i, shop: /^(clothing|jewelry|shoes|eyewear|electronics|grocery|pharmacy|barber|tailor|boutique|general|store|market)$/i };
  function spot(q, leg, salt) {
    const h = hqOf(q), A = arena(); if (!h || !A) return null; const k = q._spots || (q._spots = {}), id = leg + (salt || ""); if (k[id] && k[id].day === today() && k[id].n === A.lots.length) return k[id].lot;
    const L = []; for (const l of A.lots.concat(A.annex && A.annex.lots || [])) { const b = l && l.building, t = b && (b.shop && b.shop.kind || l.kind); if (!b || !b.door || l.demolished || !t || !PLACES[leg].test(t)) continue; const d = hyp(l.cx - h.cx, l.cz - h.cz); if (d < 1500 && d > 25) L.push([d, l]); }
    L.sort(function (a, b) { return a[0] - b[0]; }); const n = Math.min(4, L.length), lot = n ? L[Math.floor(H01(str(q.id) + (salt || 0) * 37, today(), str(leg)) * n) % n][1] : null; k[id] = { day: today(), n: A.lots.length, lot: lot }; return lot;
  }
  const wayIn = function (lot) { try { return E() ? E().wayIn(lot) : null; } catch (e) { return null; } };
  function place(q, leg, p) {
    if (p && KIND[p.kind].place) { const o = KIND[p.kind].place(p, leg); if (o) return o; }
    if (leg === "home") { const rec = houseOf(q); if (!rec) return null; const l = CBZ.mansions.lands().find(function (o) { return o.id === rec.id; }), G = ground(rec); return { leg: leg, rec: rec, lot: rec.lot, G: G, x: l.gate.x, z: l.gate.z, w: G ? wayIn(rec.lot) : null }; }
    const lot = leg === "hq" ? hqOf(q) : PLACES[leg] ? spot(q, leg, p && p.salt) : null; if (!lot) return null; const w = wayIn(lot); return { leg: leg, lot: lot, w: w, x: w ? w.out.x : lot.cx, z: w ? w.out.z : lot.cz };
  }
  function kerb(pl) {
    if (pl.k) return pl.k; let s = null; if (CBZ.cityKerbSpot && !CBZ.FRONTIER) try { s = CBZ.cityKerbSpot(pl.x, pl.z, { reach: 60, halfW: 1.1, halfL: 11 }) || CBZ.cityKerbSpot(pl.x, pl.z, { reach: 90, halfW: 1.1, halfL: 3 }); } catch (e) {}
    if (s) return pl.k = { x: s.x, z: s.z, h: s.heading }; return pl.k = edge(pl);
  }
  // the edge of the lane beside a place: where one stops for a man on the pavement
  function edge(pl) {
    const G = roads(), n = G && RG.snap(G, pl.x, pl.z); if (!n) return { x: pl.x, z: pl.z, h: 0 }; const sg = G.segs[n.si], w = (sg.r && sg.r.w || 9) / 2 - 1.6; let ux = sg.ux, uz = sg.uz; if ((pl.x - n.x) * -uz + (pl.z - n.z) * ux < 0) { ux = -ux; uz = -uz; }
    return { x: n.x - uz * w, z: n.z + ux * w, h: Math.atan2(ux, uz) };
  }

  // ================================================================ THE ROAD
  const roads = function () { const A = arena(); return A && A.roads ? RG.of(A.roads) : null; };
  const shut = function (si, sg) { if (sg && sg.line && sg.line.kind === "street") return false; return !!(CBZ.roadOpen && sg && sg.r && (sg.r.noTraffic ? sg.r.access : !CBZ.roadOpen(sg.r))); };       // (a house's own lane has no traffic, and is the way to it)
  function lanes(a, b) { const G = roads(); if (!G) return []; let R = null; try { R = RG.route(G, a, b, { avoid: shut }); if (!R || !R.ok) R = RG.route(G, a, b); } catch (e) { R = null; } if (!R) return []; const L = RG.lanes(G, R); return L.pts.map(function (q, i) { return { x: q.x, z: q.z, r: L.radii[i] || 0 }; }); }
  const kerbOf = function (pl) { return pl.leg === "home" ? pl.G ? pl.G.outer : { x: pl.x, z: pl.z, h: 0 } : kerb(pl); };
  /* OUT OF A PLACE IN A CAR PARK. The nearest lane may lie behind a lamp post, a wall or somebody's bonnet: round them, and into the
     lane some way along it. What has a clear line to the road takes it. */
  function outOf(a, R) {
    if (R.length < 2) return R; const L = RG.path(R, R.map(function (q) { return q.r || 0; }), null), s = Math.min(11, L.len / 2), o = RG.pathAt(L, s), b = { x: o.x, z: o.z, r: 7 }, D = hyp(a.x - b.x, a.z - b.z); if (D > 90) return R;
    const m = 16, x0 = Math.min(a.x, b.x) - m, x1 = Math.max(a.x, b.x) + m, z0 = Math.min(a.z, b.z) - m, z1 = Math.max(a.z, b.z) + m, W = (CBZ.colliders || []).filter(function (c) { return c && c.maxX > x0 && c.minX < x1 && c.maxZ > z0 && c.minZ < z1 && !(c.y0 > 1.8) && !(c.y1 < 0.3) && !c._car && !c.car; }), K = (CBZ.cityCars || []).filter(function (c) { return c && c.pos && !c.dead && c.pos.x > x0 && c.pos.x < x1 && c.pos.z > z0 && c.pos.z < z1 && hyp(c.pos.x - a.x, c.pos.z - a.z) > 1.8 && Math.abs(c.v || 0) < 0.5; });
    const shut = function (x, z, r) { for (const c of W) if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) return true; for (const c of K) if (hyp(c.pos.x - x, c.pos.z - z) < r + 1.35) return true; return false; };
    let far = R.findIndex(function (q) { return RG.projectS(L, q.x, q.z, 0, L.len) > s + 3; }); if (far < 0) far = R.length - 1; const rest = [b].concat(R.slice(far)); let clear = true; for (let d = 3; d < D && clear; d += 0.8) clear = !shut(a.x + (b.x - a.x) * d / D, a.z + (b.z - a.z) * d / D, 1.15); if (clear) return rest;
    const T = RG.terrain(a, b, { groundAt: null, blockedAt: shut }, { cell: 1, margin: m - 2, r: 1.25, maxCells: 9000 }); return T.ok ? T.pts.slice(1, -1).map(function (q) { return { x: q.x, z: q.z, r: 4 }; }).concat(rest) : R;
  }
  // from where they are to there: down the drive, by the road, up the drive or along the kerb
  /* THE WALL DOWN THE MIDDLE. The graph knows no side of a road: a gate across from your lane is one turn away for it, through the
     concrete. So: on with the traffic to where the wall ends, round, and back on the other side. */
  let mids = null, midN = -1; const midwalls = function () { const C = CBZ.colliders || []; if (mids && Math.abs(C.length - midN) < 40) return mids; midN = C.length; return mids = C.filter(function (c) { if (!c || c.car || c._car || !(c.y1 > c.y0 + 0.5) || c.y1 - c.y0 > 1.5) return false; const w = c.maxX - c.minX, d = c.maxZ - c.minZ; return Math.min(w, d) < 1.2 && Math.max(w, d) > 7; }); };
  function wallOn(a, b) { let hit = null, bt = 2; for (const c of midwalls()) { const X = c.maxX - c.minX > c.maxZ - c.minZ, k = X ? (c.minZ + c.maxZ) / 2 : (c.minX + c.maxX) / 2, p = X ? a.z : a.x, q = X ? b.z : b.x; if ((p - k) * (q - k) >= 0) continue; const t = (k - p) / (q - p), o = X ? a.x + (b.x - a.x) * t : a.z + (b.z - a.z) * t; if (o < (X ? c.minX : c.minZ) - 1 || o > (X ? c.maxX : c.maxZ) + 1 || t > bt) continue; bt = t; hit = { X: X, k: k, o: o, lo: X ? c.minX : c.minZ, hi: X ? c.maxX : c.maxZ }; } return hit; }
  function round(L) {
    for (let i = 1, n = 0; i < L.length && n < 4; i++) {
      const a = L[i - 1], b = L[i], W = wallOn(a, b); if (!W) continue; const G = roads(), sn = G && RG.snap(G, W.X ? W.o : W.k, W.X ? W.k : W.o), R = sn && G.segs[sn.si].r; if (!R || R.w < 12) continue;
      const half = R.w / 2 - 2.3, la = W.X ? a.z - W.k : a.x - W.k, lb = W.X ? b.z - W.k : b.x - W.k, s = Math.sign(la), u = W.X ? s : -s, on = Math.abs(la) < half + 1.3, off = Math.abs(lb) > half + 1.3, A = s * clamp(Math.abs(la), 2.2, half), B = -s * clamp(Math.max(Math.abs(lb), 10.5 - Math.abs(A)), 2.2, half);
      let e = u > 0 ? W.hi : W.lo; for (let g = 0, more = true; g < 60 && more; g++) { more = false; for (const c of midwalls()) { const X = c.maxX - c.minX > c.maxZ - c.minZ; if (X !== W.X || Math.abs((X ? c.minZ + c.maxZ : c.minX + c.maxX) / 2 - W.k) > 0.6) continue; const lo = X ? c.minX : c.minZ, hi = X ? c.maxX : c.maxZ; if (u > 0 ? lo < e + 6 && hi > e + 0.1 : hi > e - 6 && lo < e - 0.1) { e = u > 0 ? hi : lo; more = true; } } } if (Math.abs(e - W.o) > 1600) continue;
      const q = function (o, l, r) { return W.X ? { x: o, z: W.k + l, r: r } : { x: W.k + l, z: o, r: r }; }, ao = W.X ? a.x : a.z, bo = W.X ? b.x : b.z, N = []; if (!on) N.push(q(ao, A, 6)); N.push(q(e + u * 13, A, 5), q(e + u * 13, B, 5)); if (off) N.push(q(bo, B, 6)); let k = i; if (off) while (k < L.length - 1 && Math.abs((W.X ? L[k].z : L[k].x) - (W.k + B)) < 7) k++; L.splice.apply(L, [i, k - i].concat(N)); i += N.length; n++;
    } return L;
  }
  function way(p, from, to, at, via) {
    const L = []; let a = at || (from ? kerbOf(from) : to);
    if (from && from.leg === "home" && from.G) { const D = from.G.drive.slice().reverse(); let k = 0; if (at) { let b = 1e9; D.forEach(function (q, i) { const d = hyp(q.x - at.x, q.z - at.z); if (d < b) { b = d; k = i; } }); L.push({ x: at.x, z: at.z, r: 0 }); if (k < D.length - 1 && b < 6) k++; } for (const q of D.slice(k)) L.push(q); a = from.G.outer; } else L.push({ x: a.x, z: a.z, r: 0 });
    const e = to.leg === "home" ? to.G ? to.G.outer : { x: to.x, z: to.z } : kerbOf(to), add = function (R) { for (const q of R) { const l = L[L.length - 1]; if (!l || hyp(l.x - q.x, l.z - q.z) > 3) L.push(q); } };
    const first = !(from && from.leg === "home"); if (via) { add(first ? outOf(a, lanes(a, via)) : lanes(a, via)); a = via; add(lanes(a, e)); } else add(first ? outOf(a, lanes(a, e)) : lanes(a, e));
    if (to.leg === "home") { if (to.G) { while (L.length > 1 && hyp(L[L.length - 1].x - e.x, L[L.length - 1].z - e.z) < 4) L.pop(); for (const q of to.G.drive) L.push({ x: q.x, z: q.z, r: q.r }); } }
    else { const u = [Math.sin(e.h), Math.cos(e.h)]; while (L.length > 1 && hyp(L[L.length - 1].x - e.x, L[L.length - 1].z - e.z) < 30) L.pop(); add([{ x: e.x - u[0] * 24 + u[1] * 1.4, z: e.z - u[1] * 24 - u[0] * 1.4, r: 8 }, { x: e.x - u[0] * 10, z: e.z - u[1] * 10, r: 8 }, { x: e.x + u[0] * GAP, z: e.z + u[1] * GAP, r: 0 }]); }
    if (L.length < 2) L.push({ x: e.x, z: e.z, r: 0 }); round(L); return RG.path(L, L.map(function (q) { return q.r || 0; }), null);
  }
  // the same line, ending so much earlier: every car of the row has its own end
  function cut(P, len) { let n = P.n; while (n > 2 && P.s[n - 2] >= len) n--; const o = Object.assign({}, P), t = n - 1, a = P.s[t - 1], u = clamp((len - a) / Math.max(0.01, P.s[t] - a), 0, 1); for (const k of ["x", "z", "s", "h", "k"]) o[k] = P[k].slice(0, n); o.x[t] = P.x[t - 1] + (P.x[t] - P.x[t - 1]) * u; o.z[t] = P.z[t - 1] + (P.z[t] - P.z[t - 1]) * u; o.s[t] = Math.min(len, P.s[t]); o.n = n; o.len = o.s[t]; return o; }
  function send(p, i) {
    const c = p.cars[i], P = p.P; if (!c || !P) return; const fast = p.flee, Q = cut(P, Math.max(4, P.len - i * GAP)), cap = Array.from(P.caps(fast ? 24 : TOP, fast ? 5 : 3, fast ? 5 : 3, 1)).slice(0, Q.n); for (let k = 0; k < Q.n; k++) cap[k] = Math.min(cap[k], Math.sqrt(2 * 2.3 * Math.max(0, Q.len - Q.s[k])) + 0.6);
    c._propParked = false; c._crewIn = true; c.ai = true; c.abandoned = false; c.road = null; c._parkX = c._parkZ = c._parkH = null; if (CBZ.carSetBrake) CBZ.carSetBrake(c, false); if (CBZ.cityWakeCar) CBZ.cityWakeCar(c); c._routeDrive = null;
    const s = RG.projectS(Q, c.pos.x, c.pos.z, 0, Q.len), e = Q.n - 1; CBZ.cityRouteDrive(c, { mode: "goto", goalX: Q.x[e], goalZ: Q.z[e], topV: fast ? 24 : TOP, offRoadTopV: 8, heed: !fast, pull: 3, brakeA: 8, stopDist: 0, allowOffRoad: true, route: { P: Q, capC: cap, kind: "road", calm: !fast, tx: Q.x[e], tz: Q.z[e], at: CBZ.now || 0, ver: 0 }, s: s, dirty: false });
    if (c._routeDrive) { c._routeDrive.s = s; c._routeDrive.dirty = false; }
  }
  function park(c) { if (!c || c.dead) return; if (CBZ.cityClearRouteDrive) CBZ.cityClearRouteDrive(c, false); c._routeDrive = null; c.ai = false; c.v = c.vx = c.vz = 0; c.road = null; c._propParked = true; if (CBZ.carSetBrake) CBZ.carSetBrake(c, true); }
  const carOk = function (c) { return !!(c && !c.dead && !c._scrapped && !c.player && !c.owned && !c.stolen && c.group); };
  const mix = function (c, k) { return (((c >> 16) & 255) * k | 0) << 16 | (((c >> 8) & 255) * k | 0) << 8 | ((c & 255) * k | 0); };
  // what they drive: a family dark saloons, a cartel dark trucks, the rest what they like; every car of a crew of one colour
  function wheels(p, i, x, z, h) {
    const t = p.gang.type, sed = "Adler Kanzler", suv = "Bison Frontier", own = KIND[p.kind].model && KIND[p.kind].model(p, i), low = /^(bag|mug)$/.test(p.kind), name = own ? own[0] : low ? t === "syndicate" ? sed : t === "brawlers" ? "Bison Rampart" : "Bison Eldorado" : t === "syndicate" ? sed : t === "brawlers" ? "Bison Rampart" : i === 1 && p.kind === "boss" ? sed : suv;
    const dark = [0x0b0c0f, 0x14161a, 0x1b1517][str(p.gang.id) % 3], c = CBZ.cityAddParkedCar && CBZ.cityAddParkedCar(x, z, h, { modelName: name, color: own && own[1] != null ? own[1] : low && t !== "syndicate" ? mix(p.gang.color, 0.55) : dark, force: true }); if (!c || !c.pos) return null;
    c._persist = true; c.npcDriver = null; c._gangRide = p.gang.id; if (CBZ.carOccupancyClear) CBZ.carOccupancyClear(c); if (c._deferred) try { CBZ.cityDispatchCar(c); } catch (e) {} return c;      // (emptied first: a driver and his mate were modelled, 70 ms, and taken out again)
  }
  const side = function (c, r, f) { const h = c.heading || 0; return { x: c.pos.x - Math.cos(h) * r + Math.sin(h) * f, z: c.pos.z + Math.sin(h) * r + Math.cos(h) * f }; };

  /* ================================================================ A PARTY
       at    where they are ("hq" | "home" | "meal" | "club" | ..)      to    where they are going
       ph    "stay" | "load" | "ride" | "ask" | "out"                   s     how far along the road
       live  they have bodies
     KIND: cars, crew [[car, seat, rank]], vip(p) -> whom they drive, his [car, seat], want(p) -> where they would be now,
           stay(p, M, vip, dt) while they are there (true: it is seen to), out(p, M, vip, dt) as they arrive, over(p) it is done with  */
  const PARTIES = [], LEFT = [];
  const KIND = {
    boss: { cars: 3, crew: [[0, "driver", "soldier"], [1, "driver", "soldier"], [2, "driver", "soldier"], [0, "shotgun", "soldier"], [1, "shotgun", "enforcer"], [2, "shotgun", "soldier"], [1, "rearL", "lt"]], his: [1, "rearR", "boss"],
      vip: function (p) { return p.gang.boss && !p.gang.boss.dead ? p.gang.boss : null; },
      want: function (p) {
        const q = p.gang, home = houseOf(q) ? "home" : "hq", h = own(p), S = SITES.get(q.id); if (S && S.hot > 0 && p.at === "home") return "home";           // (nobody drives through the shooting)
        if (h < 10.5 || h >= 22.8) return home; if (h >= 13 && h < 14.4 && spot(q, "meal")) return "meal"; return h >= 19.5 && spot(q, "club") ? "club" : "hq";
      } },
    bag: { cars: 1, crew: [[0, "driver", "soldier"], [0, "shotgun", "runner"]], want: function (p) { return houseOf(p.gang) && (own(p) + H01(str(p.gang.id), 4, 0x6b2)) % 3 < 1 ? "home" : "hq"; }, out: carryIn },
    help: { cars: 2, crew: [[0, "driver", "soldier"], [0, "shotgun", "enforcer"], [0, "rearL", "soldier"], [1, "driver", "soldier"], [1, "shotgun", "soldier"], [1, "rearL", "soldier"]], want: function (p) { return p.over ? "hq" : "home"; },
      out: function (p, M) { for (const m of M) if (m.inCar) { out(p, m); return; } p.ph = "stay"; p.t = 0; }, stay: helped, over: function (p) { return p.over && p.at === "hq"; } },
  };
  function party(q, kind, o) { const p = Object.assign({ gang: q, kind: kind, at: "hq", to: null, ph: "stay", s: 0, P: null, live: false, men: [], cars: [], gone: 0, h: clock(), t: 0, acc: 0, foe: null, hot: 0, sus: 0, asked: 0, turns: 0, flee: false, salt: 0 }, o || {}); PARTIES.push(p); return p; }
  const spotOf = function (p) { if (p.ph === "ride" && p.P) { if (p.live && p.cars[0]) return p.cars[0].pos; return RG.pathAt(p.P, p.s); } const pl = p.pl || (p.pl = place(p.gang, p.at, p)); return pl ? p.live && p.cars[0] && carOk(p.cars[0]) ? p.cars[0].pos : pl : null; };
  const seated = function (m, c) { return !!(m && c && (m.inCar === c || m._occCar === c || m._cbzSeat && m._cbzSeat.veh === c)); };
  const vip = function (p) { const f = KIND[p.kind].vip, b = f ? f(p) : null; return b && !b.dead ? b : null; }, hisCar = function (p) { const h = KIND[p.kind].his; return p.cars[h ? h[0] : 0]; };
  const crewOf = function (p) { return KIND[p.kind].crew; };

  // ---- the bodies come and go where nobody sees it
  // (past NEAR no man is asked about, but a car there is still plain to see: it asks for itself)
  function cansee(x, z, d) { if (d > NEAR) return !!CBZ.unseen && !CBZ.unseen({ x: x, z: z, r: 2.5, h: 2 }); return !(d > 60 && unseen(x, z)); }
  function appear(p) {
    const P = me().pos, ps = p.pl = place(p.gang, p.at, p), n = KIND[p.kind].cars, C = []; if (p.ph !== "ride" && !ps) return;
    if (p.ph === "ride") for (let i = 0; i < n; i++) { const o = RG.pathAt(p.P, Math.max(0, p.s - i * (GAP + 1.5))); C.push([o.x, o.z, o.h]); }
    // at the house they stand beside the drive with their noses to the gate; at a kerb one behind the other
    else if (ps.leg === "home") { if (!ps.G) return; const L = ps.G.lot(n); if (L) for (const o of L.reverse()) C.push([o.x, o.z, o.h, o]); else if (p.kind !== "boss" && !p.salt) return; else if (p.kind === "boss") { const D = RG.path(ps.G.drive, ps.G.drive.map(function (q) { return q.r; }), null); for (let i = 0; i < n; i++) { const o = RG.pathAt(D, clamp(D.len - 1.5 - (n - 1 - i) * GAP, 9, D.len)); C.push([o.x, o.z, o.h + PI]); } } }
    else { const k = kerb(ps), ux = Math.sin(k.h), uz = Math.cos(k.h), b = p.kind === "boss" ? 1 : -2 - (p.salt || 0); for (let i = 0; i < n; i++) C.push([k.x + ux * GAP * (b - i), k.z + uz * GAP * (b - i), k.h]); }
    for (const c of C) if (cansee(c[0], c[1], hyp(c[0] - P.x, c[1] - P.z))) return;
    for (const c of C) if (c[3]) c[3].t = (CBZ.now || 0) + 6000;                    // (promised for a few seconds: his car is on its way there)
    p.live = true; p.ready = false; p.men = []; p.cars = []; p.Q = [];
    C.forEach(function (o, i) { p.Q.push(function () { p.cars[i] = wheels(p, i, o[0], o[1], o[2]); }); });
    // (a man in a seat needs the car's body, and the first of its look is seconds of a phone's work: it is made in pieces, and they wait for it, five seconds at the most)
    C.forEach(function (o, i) { let till = 0; p.Q.push(function () { const c = p.cars[i]; till = till || CBZ.waited() + 5000; return !(c && c._deferred && CBZ.cityCarLookReady && !CBZ.cityCarLookReady(c.model, true) && CBZ.waited() < till); }); });
    if (C.length) crewOf(p).slice(0, Math.max(KIND[p.kind].his ? 0 : 1, crewOf(p).length - p.gone)).forEach(function (r, i) { const H = {}; p.Q.push(function () { return mint(p, r, i, H); }); });
    p.Q.push(function () { bossIn(p, ps); });
  }
  function mint(p, r, i, H) {
    const c = p.cars[r[0]], A = arena(); if (!c || !A) return; const q = p.gang, o = side(c, r[1] === "driver" || r[1] === "rearL" ? -2 : 2, /rear/.test(r[1]) ? -0.8 : 0.6), rk = r[2];
    const m = CBZ.cityPostSoon(H, o.x, o.z, Object.assign(CBZ.cityGangMan.opts(q, rk), { src: "gangmansion", pin: false, parent: A.root, rng: CBZ.seedStream ? CBZ.seedStream("gangmansion:" + q.id + p.kind + p.salt + i + today()) : undefined })); if (!m) { if (H.J && hyp(o.x - me().pos.x, o.z - me().pos.z) < 90) H.J.first(8); return !H.J; }
    enter(p, m, r); if (p.ph === "ride" || r[1] === "driver" && KIND[p.kind].his && p.at !== "home" && p.at !== "hq") sit(p, m, true); else stand(p, m);
  }
  // he belongs to them from here on (the men who robbed you were bodies before they were a party: city/gangblood.js)
  function enter(p, m, r) { CBZ.cityGangMan.join(m, p.gang, r[2]); m._ride = p; m._seat = r; m.controlled = true; m.pause = 0; p.men.push(m); if (p.kind === "bag" && r[1] === "shotgun") bag(p, m); }
  function bag(p, m) { m._bag = p.kind === "mug" || p.at === "hq" || p.to === "home"; if (!m._bag) return; if (p.kind === "bag") m.cash = Math.max(m.cash || 0, 900 + Math.round(3600 * H01(str(p.gang.id), today(), 0x6c1))); if (m.char && CBZ.carry && !m.inCar) try { CBZ.carry(m.char, CBZ.carry.model("duffel"), { side: "l", now: true }); } catch (e) {} }
  const empty = function (m) { if (m._bag && m.char && CBZ.carry) try { CBZ.carry(m.char, null, { side: "l", now: true }); } catch (e) {} };
  function gone(m) { if (!m || m.dead) return; if (m._post && CBZ.cityPostRelease) CBZ.cityPostRelease(m, "off"); if (m._npcAttached && CBZ.cityUnseat) CBZ.cityUnseat(m, { state: "walk", keepPose: true }); if (CBZ.carSeats && m._occCar) try { CBZ.carSeats.releaseRef(m._occCar, m); } catch (e) {} m.inCar = null; CBZ.cityGangMan.leave(m); if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(m); }
  // whoever is left over goes when nobody looks: a car you have taken is yours
  function sweep() { const P = me().pos; for (let i = LEFT.length - 1; i >= 0; i--) { const o = LEFT[i], b = o.car || o.man || o.dog; if (!b || b.dead || b._scrapped || b.culled || o.car && (b.player || b.owned || b.stolen)) { LEFT.splice(i, 1); continue; } if (dist(b.pos, P) < (o.car ? 140 : 60) || !unseen(b.pos.x, b.pos.z, b.pos.y)) continue; if (o.car) { if (CBZ.cityScrapCar) CBZ.cityScrapCar(b); } else if (o.man) gone(b); else if (CBZ.cityRemoveDog) CBZ.cityRemoveDog(b); LEFT.splice(i, 1); } }
  function fold(p) {
    if (crewOf(p).length) p.gone = Math.max(p.gone, crewOf(p).length - p.men.filter(function (m) { return !m.dead; }).length); const b = vip(p); if (b && b._ride === p && b.inCar) off(b, b.pos.x, b.pos.z); if (KIND[p.kind].fold) KIND[p.kind].fold(p);
    for (const m of p.men) gone(m); for (const c of p.cars) if (carOk(c) && CBZ.cityScrapCar) CBZ.cityScrapCar(c); p.men = []; p.cars = []; p.Q = null; p.live = false; p.ready = false; p.foe = null; p.hot = 0; p.flee = false; p.pl = null; if (p.ph === "load") p.ph = "stay"; else if (p.ph === "out") p.ph = "stay"; else if (p.ph === "ask") { p.ph = "ride"; }
  }
  function disband(p) { for (const m of p.men) if (!m.dead) { m.controlled = false; m._ride = null; LEFT.push({ man: m }); } for (const c of p.cars) if (c) { park(c); LEFT.push({ car: c }); } if (KIND[p.kind].fold) KIND[p.kind].fold(p, true); p.men = []; p.cars = []; p.live = false; p.ready = false; p.ph = "stay"; p.foe = null; p.hot = 0; p.gone = 0; p.pl = null; }

  // ---- into a seat, out of it, to a place
  function sit(p, m, now) {
    const r = m._seat, c = p.cars[r[0]]; if (!carOk(c) || m._sits) return; const put = function () { m._sits = false; if (m.dead || !carOk(c)) return; empty(m); m.moveOrder = null; m.controlled = true; if (!c._occFrame && CBZ.cityMaterializeCar) CBZ.cityMaterializeCar(c); CBZ.carOccupancySeat(c, r[1], m, { armed: !!m.armed, spawned: false }); if (r[1] === "driver") c.npcDriver = m; };
    if (m._post) CBZ.cityPostRelease(m, "off"); m.controlled = true; if (now) return put(); let ok = false; try { ok = !!(CBZ.boardingBoard && CBZ.boardingBoard(m, c, r[1], put)); } catch (e) { ok = false; } if (ok) m._sits = true; else put();
  }
  function off(m, x, z) { if (CBZ.carSeats && m._occCar) try { CBZ.carSeats.releaseRef(m._occCar, m); } catch (e) {} if (m._npcAttached && CBZ.cityUnseat) CBZ.cityUnseat(m, { x: x, z: z, state: "idle", ground: true }); m.inCar = m._occCar = m._occSeat = null; m.controlled = true; }
  function out(p, m) { const c = p.cars[m._seat ? m._seat[0] : 0]; if (!c || m.dead) return; if (c.npcDriver === m) c.npcDriver = null; if (CBZ.carOccupantStepOut && m._occCar === c) CBZ.carOccupantStepOut(c, m, { state: "idle", stumble: false, leaveOpen: false }); else { const s = side(c, m._seat && /L$|driver/.test(m._seat[1]) ? -2 : 2, 0); off(m, s.x, s.z); } m.inCar = null; m.controlled = true; m._sits = false; if (m._bag && m.char && CBZ.carry) try { CBZ.carry(m.char, CBZ.carry.model("duffel"), { side: "l", now: true }); } catch (e) {} }
  function at(m, x, z, dir, p) { m.moveOrder = null; if (p.run && hyp(m.pos.x - x, m.pos.z - z) > 2) { if (m._post) CBZ.cityPostRelease(m, "off"); m.controlled = true; E().go(m, x, z, true); return false; } if (m._post) { m._post.x = x; m._post.z = z; if (dir != null) { m._post.fx = Math.sin(dir); m._post.fz = Math.cos(dir); } } else { m.controlled = false; CBZ.cityPostStand(m, { x: x, z: z, face: dir || 0, kind: "watch", radius: 0.7, leash: 26, senses: 26, relaxed: true, minStars: 9, returnT: 5, tag: "gangmansion:party", threat: function () { return p.hot > 0 && p.foe && !p.foe.dead ? p.foe : null; } }); } return hyp(m.pos.x - x, m.pos.z - z) < 1.3; }
  // his place while they wait: the drivers by their cars, two at the door, the others round his car
  function stand(p, m) {
    const r = m._seat, c = p.cars[r[0]], ps = p.pl, w = ps && ps.w, his = KIND[p.kind].his; if (!carOk(c)) return;
    if (r[1] === "driver" && ps && ps.leg !== "home" && ps.leg !== "hq" && his) { if (!seated(m, c)) sit(p, m); return; }
    if (w && (r[1] === "shotgun" && !(his && r[0] === his[0]) || p.kind === "bag")) { const s = (r[1] === "driver" || r[0] === 0) ? 1 : -1, q = his ? 2.1 : 4.4; at(m, w.out.x - w.nz * q * s + w.nx * 0.7, w.out.z + w.nx * q * s + w.nz * 0.7, face(-w.nx, -w.nz), p); return; }
    const a = r[1] === "driver" ? side(c, -1.9, 0.8) : side(c, r[1] === "rearL" ? -1.9 : 1.9, -1.4); at(m, a.x, a.z, (c.heading || 0) + (r[1] === "driver" || r[1] === "rearL" ? 1 : -1) * PI / 2, p);
  }

  /* ---- WHOEVER THEY DRIVE, INDOORS. When nobody sees him he is where the hour has him: his desk, the table, the sofa, his bed. If you
     stand in the room with him he stays where he is: he has company. */
  function chair(p, b) {
    const h = hour(), L = [], ps = p.pl || (p.pl = place(p.gang, p.at, p)); if (!ps || !ps.lot) return null; const free = function (s) { return !s.occupant || s.occupant === b; };
    if (p.at === "home") {
      const lot = ps.lot; if (h >= 1 && h < 8.3 && CBZ.propBeds) { const B = CBZ.propBeds.filter(function (o) { return o.lot === lot && free(o) && !(o.len < 1.7); }).sort(function (a, o) { return o.y - a.y || (o.w || 0) - (a.w || 0); }); if (B[0]) return { bed: B[0] }; }
      const re = h >= 8.3 && h < 9.4 || h >= 19 && h < 21 ? /dining|chair|table/i : h >= 9.4 && h < 19 && p.kind === "boss" ? /desk|office|throne|boss/i : /sofa|couch|arm|lounge/i; for (const s of CBZ.propSeats || []) if (s.lot === lot && indoors(ps.rec, s) && !s.tipped && free(s)) L.push([re.test(s.kind) ? 0 : /sofa|couch|arm|chair/i.test(s.kind) ? 1 : 2, s.y, s]);
    } else if (p.at !== "hq") { const l = ps.lot; for (const s of CBZ.propSeats || []) if (hyp(s.x - l.cx, s.z - l.cz) < Math.max(l.w || 16, l.d || 16) * 0.6 && s.y < 2 && !s.tipped && free(s)) L.push([/stool|bench/i.test(s.kind) ? 1 : 0, ps.w ? -hyp(s.x - ps.w.door.x, s.z - ps.w.door.z) : 0, s]); }
    L.sort(function (a, o) { return a[0] - o[0] || a[1] - o[1]; }); return L[p.salt | 0] ? { seat: L[p.salt | 0][2] } : L[0] ? { seat: L[0][2] } : null;
  }
  // his desk at the HQ, and who sits at it
  function desk(q) { const l = hqOf(q), o = l && l._occupancy, b = q.boss; if (q._desk && q._desk.lot === l) return q._desk; const m = b && b._occupyOf && b._npcAttached ? b : q.standin && q.standin._npcAttached ? q.standin : null; if (!o || !m) return null; return q._desk = { lot: l, parent: m._npcAttached.parent, anchor: m._npcAttached.anchor, y: m._occupyY || 0, floor: m._occupyFloor || 0 }; }
  function free(b) { if (b._post) CBZ.cityPostRelease(b, "off"); if (b._propSeat || b._propBed) try { CBZ.propStand(b, { instant: true }); } catch (e) {} if (b._npcAttached && CBZ.cityUnseat) CBZ.cityUnseat(b, { x: b.group.position.x, z: b.group.position.z, state: "idle", keepPose: true }); b.staffPost = null; b.inCar = null; b._chair = null; }
  function put(b, x, z, y) { free(b); if (E()) E().stand(b); b.pos.set(x, y || 0, z); if (b.group && b.group.position !== b.pos) b.group.position.copy(b.pos); if (b.target && b.target.set) b.target.set(x, 0, z); b._occupyY = y > 0.2 ? y : undefined; if (CBZ.bodyTeleported) CBZ.bodyTeleported(b); }
  function sub(q, on) {
    const D = q._desk, o = D && D.lot._occupancy; if (!D || !o) return; let m = q.standin && up(q.standin) ? q.standin : null;
    if (on) { if (!m) m = o.peds.find(function (k) { return up(k) && k !== q.boss && !k.isFamily && !k._occupyNoFight && k._occupyFloor === D.floor && hidden(k); }) || null; if (!m || m._npcAttached || !hidden(m)) return; q.standin = m; m._back = m._occupyPost ? { x: m.pos.x, z: m.pos.z, y: m.pos.y } : null; m.staffPost = null; if (CBZ.npcLife) CBZ.npcLife.attach(m, D.parent, D.anchor); m._occupyNoFight = false; }
    else if (m && m._npcAttached) { const b = m._back; if (CBZ.cityUnseat) CBZ.cityUnseat(m, { x: b ? b.x : m.group.position.x, z: b ? b.z : m.group.position.z, state: "idle", keepPose: !b }); const w = b || deskSide(D); m.pos.set(w.x, D.y, w.z); m._occupyY = D.y > 0.2 ? D.y : undefined; m.staffPost = { x: w.x, z: w.z, face: 0 }; }
  }
  const deskSide = function (D) { const v = new window.THREE.Vector3((D.anchor.x || 0) + 1.6, 0, (D.anchor.z || 0) + 0.8); if (D.parent.localToWorld) D.parent.localToWorld(v); return v; };
  function bossIn(p, ps) {
    const K = KIND[p.kind], q = p.gang; if (!K.his) return; const s = p.ph === "ride" ? side(hisCar(p) || p.cars[0], 2, -1) : ps.w ? ps.w.inside : ps;
    if (p.kind === "boss") { if (!q.boss && !q.bossDead && !(p.at === "hq" && (q.bench || []).some(function (b) { return b.boss; }))) CBZ.cityGangMan.boss(q, s.x, s.z); } else if (K.make && !vip(p)) K.make(p, s);
    const b = vip(p); if (!b) return; b._ride = p; b._house = q.id; if (p.ph === "ride" && hisCar(p) && !b.inCar) { free(b); b._seat = K.his; sit(p, b, true); }
  }
  function settleBoss(p) {
    const q = p.gang, b = vip(p); if (!b || b.rage || b.restraint || b.surrender || b.ko > 0 || b.companion || b.hostage || !hidden(b)) return; b._ride = p; b._house = q.id;
    if (p.at === "hq" && p.kind === "boss") {
      const D = desk(q); if (!D) { const w = p.pl && p.pl.w; if (w && !b._occupyOf && hyp(b.pos.x - w.inside.x, b.pos.z - w.inside.z) > 1.5 && unseen(w.inside.x, w.inside.z)) put(b, w.inside.x, w.inside.z, 0); return; }
      if (b._npcAttached || b._propSeat) { if (b._chair !== "desk" && !b._occupyOf) free(b); else return; } const w = deskSide(D); if (!unseen(w.x, w.z, D.y)) return; if (q.standin && q.standin._npcAttached) { if (!hidden(q.standin)) return; sub(q, false); } free(b); if (CBZ.npcLife && CBZ.npcLife.attach(b, D.parent, D.anchor)) b._chair = "desk"; return;
    }
    if (!p.pl) p.pl = place(q, p.at, p); const ps = p.pl, near = ps && me().pos && dist(ps, me().pos) < 260, c = near ? chair(p, b) : null, w = ps && ps.w;
    if (!c) { const s = w ? w.inside : ps; if (s && !b._chair && hyp(b.pos.x - s.x, b.pos.z - s.z) > 2 && unseen(s.x, s.z)) put(b, s.x, s.z, 0); return; }
    const o = c.bed || c.seat; if (b._chair === o || !unseen(o.x, o.z, o.y)) return; put(b, o.x, o.z, o.y); const ok = c.bed ? CBZ.propSleep && CBZ.propSleep(b, o, { instant: true }) : CBZ.propSit && CBZ.propSit(b, o, { instant: true }); b._chair = ok ? o : null; b.controlled = true;
  }

  // ---- one step of a party that has bodies (eight a second)
  function live(p, dt) {
    if (p.Q) { const f = p.Q[0]; if (f) { if (f() !== false) p.Q.shift(); return; } p.Q = null;          // (false: he is being made, ask again)
      p.ready = true; if (p.ph === "ride") { relay(p); return; } }
    const K = KIND[p.kind], M = p.men.filter(up), b = vip(p); p.t += dt;
    // somebody has gone for them
    for (const m of b ? M.concat(b) : M) if (m.rage && !m.rage.dead && m.rage.gang !== p.gang.id && m.rage !== p.foe) { hit(p, m.rage); break; }
    if (p.hot > 0 || p.cars.some(function (c) { return !carOk(c); })) { if (fight(p, M, b, dt)) return; }
    if (p.ph === "stay") {
      if (K.stay && K.stay(p, M, b, dt)) return;
      if (p.t > 1) { p.t = 0; for (const m of M) if (!m._sits && !seated(m, p.cars[m._seat[0]])) stand(p, m); if (b) settleBoss(p); if (p.at === "home") turn(p, M); }
      if (!p.cars.length) return; if (p.held > 0) { p.held -= dt; return; } const t = K.want(p); if (t && t !== p.at && place(p.gang, t, p)) { p.to = t; p.ph = "load"; p.t = 0; p.b = 0; } return;
    }
    if (p.ph === "load") return load(p, M, b, dt);
    if (p.ph === "ride") return ride(p, M, b, dt);
    if (p.ph === "ask") return ask(p, M, dt);
    if (p.ph === "out") return alight(p, M, b, dt);
  }
  // from the drive into the places beside it, noses to the gate, once nobody looks. One who has no car outside gets it out of the garage
  function turn(p, M) {
    const G = p.pl && p.pl.G, n = KIND[p.kind].cars; if (!G || p.tidy === p.pl || M.some(function (m) { return m.inCar; }) || !p.cars.every(carOk)) return; const c = p.cars; if (!c.every(function (q) { return unseen(q.pos.x, q.pos.z) && dist(q.pos, me().pos) > 25; })) return;
    const L = G.lot(n); if (!L || !L.every(function (q) { return unseen(q.x, q.z) && hyp(q.x - me().pos.x, q.z - me().pos.z) > 25; })) return; L.reverse(); if (!c.length) { for (let i = 0; i < n; i++) c[i] = wheels(p, i, L[i].x, L[i].z, L[i].h); p.tidy = p.pl; return; }
    c.forEach(function (q, i) { const s = L[i]; q.pos.x = s.x; q.pos.z = s.z; q.heading = s.h; if (q.group) { q.group.position.x = s.x; q.group.position.z = s.z; q.group.rotation.y = s.h; } if (CBZ.cityWakeCar && !q._deferred) CBZ.cityWakeCar(q); park(q); }); p.tidy = p.pl;
  }
  function board(p, M, late) { let all = true; for (const m of M) { const k = p.cars[m._seat[0]]; if (seated(m, k)) continue; all = false; if (m._sits) continue; const s = side(k, /L$|driver/.test(m._seat[1]) ? -1.9 : 1.9, /rear/.test(m._seat[1]) ? -0.9 : 0.6); if (at(m, s.x, s.z, k.heading, p) || late && hidden(m)) sit(p, m); } return all; }
  // HE COMES OUT: two stand at his door of the car, he walks between the others, gets in, and they after him
  function load(p, M, b, dt) {
    const w = p.pl && p.pl.w, c = hisCar(p), late = p.t > 70; if (!c) return; if (!KIND[p.kind].his) { if (board(p, M, late) || late && p.t > 90) go(p); return; }
    const H = KIND[p.kind].his, door = side(c, H[1] === "driver" ? -2 : 2, H[1] === "driver" ? 0.4 : -0.9);
    if (b && !seated(b, c)) {
      if (b.rage) return;
      if (!p.b) {
        const o = w ? w.inside : null;
        if (!o || !b._chair && !b._npcAttached && (hyp(b.pos.x - o.x, b.pos.z - o.z) < 4 || !indoorsOf(w, b))) p.b = !o || !indoorsOf(w, b) && hyp(b.pos.x - o.x, b.pos.z - o.z) > 4 ? 2 : 1;
        else if (hidden(b) && unseen(o.x, o.z)) { if (p.at === "hq" && p.kind === "boss") desk(p.gang); b._occupyOf = null; b._occupyPinned = false; put(b, o.x, o.z, 0); if (p.at === "hq" && p.kind === "boss") { p.gang.out = true; sub(p.gang, true); } p.b = 1; }
        else { if (p.t > 200) { p.ph = "stay"; p.t = 0; p.held = 60; } return; } p.t = 0;
      }
      // (they are at their places before he sets foot outside)
      const g3 = M.find(function (m) { return m._seat[1] === "rearL"; }), g1 = M.find(function (m) { return m._seat[0] === H[0] && m._seat[1] === "shotgun"; }); let set = true;
      if (g1) { const s = side(c, 2.5, 1.2); set = at(g1, s.x, s.z, (c.heading || 0) - PI / 2, p) && set; } if (g3) { const s = side(c, 2.5, -2.6); set = at(g3, s.x, s.z, (c.heading || 0) - PI / 2, p) && set; } for (const m of M) if (m._seat[1] === "driver" && !seated(m, p.cars[m._seat[0]]) && !m._sits) { const s = side(p.cars[m._seat[0]], -1.9, 0.6); if (at(m, s.x, s.z, 0, p)) sit(p, m); }
      if (!set && p.t < 14 && p.b < 2) return;
      if (p.b === 1) { b.controlled = true; if (w && p.t < 40) { E().through(b, w.out, 1.5, w); if (hyp(b.pos.x - w.out.x, b.pos.z - w.out.z) < 1.1) p.b = 2; } else p.b = 2; return; }
      const d = hyp(b.pos.x - door.x, b.pos.z - door.z); if (d > 1.3 && !(p.t > 60 && hidden(b))) { E().go(b, door.x, door.z, false); return; } if (!b._sits) { E().stand(b); b._seat = H; sit(p, b); } return;
    }
    if (board(p, M, late) || p.t > 110) { for (const m of M) if (!seated(m, p.cars[m._seat[0]]) && hidden(m)) sit(p, m, true); go(p); }
  }
  function go(p) { const from = p.pl || place(p.gang, p.at, p), to = place(p.gang, p.to, p); if (!to) { p.ph = "stay"; p.t = 0; return; } p.from = p.at; p.P = way(p, from, to, p.live && p.cars[0] ? p.cars[0].pos : null); p.s = 0; p.ph = "ride"; p.t = 0; p.sus = 0; p.turns = 0; p.still = 0; p.whole = p.to !== "home" || !!to.G; if (p.kind === "boss") p.gang.out = p.to !== "hq"; if (p.live) relay(p); }
  const anew = function (p, via) { const to = place(p.gang, p.to, p), c = p.live ? p.cars[0] && p.cars[0].pos : RG.pathAt(p.P, p.s); if (!to || !c) return false; p.P = way(p, null, to, { x: c.x, z: c.z }, via); p.s = 0; p.whole = p.to !== "home" || !!to.G; return true; };
  function relay(p) { p.cars.forEach(function (c, i) { if (carOk(c)) send(p, i); }); }
  function ride(p, M, b, dt) {
    const c = p.cars[0]; if (!carOk(c)) return; const rd = c._routeDrive, P = p.P; if (rd) p.s = rd.s || p.s;
    // the house has been put up as they came nearer: the drive belongs to the way now
    if (!p.whole) { const to = place(p.gang, "home", p); if (to && to.G && anew(p)) { relay(p); return; } }
    p.cars.forEach(function (k, i) { const f = p.cars[i - 1], r = k && k._routeDrive; if (!i || !f || !r) return; const d = dist(f.pos, k.pos); r.topV = clamp((f.v || 0) + (d - 11) * 0.55, 0, (p.flee ? 26 : TOP + 4)); });
    // the first one does not leave the others at a light: he slows, and stands, until they are behind him again (where nobody is looking they are)
    if (rd && p.cars.length > 1 && !p.flee) { let gap = 0; for (let i = 1; i < p.cars.length; i++) if (carOk(p.cars[i]) && carOk(p.cars[i - 1])) gap = Math.max(gap, dist(p.cars[i].pos, p.cars[i - 1].pos)); rd.topV = gap > 75 ? 0.4 : gap > 38 ? 6 : TOP; p.lost = gap > 55 ? (p.lost || 0) + dt : 0;
      if (p.lost > 14 && p.s > p.cars.length * GAP + 12) { const O = p.cars.map(function (k, i) { return RG.pathAt(P, p.s - i * GAP); }); if (p.cars.every(function (k, i) { return !i || unseen(k.pos.x, k.pos.z) && unseen(O[i].x, O[i].z); })) { p.lost = 0; p.cars.forEach(function (k, i) { if (!i || !carOk(k)) return; k.pos.x = O[i].x; k.pos.z = O[i].z; k.heading = O[i].h; }); relay(p); return; } } }
    if (KIND[p.kind].chase && (p.chT = (p.chT || 0) + dt) > 5) { p.chT = 0; if (KIND[p.kind].chase(p)) { p.goal = null; if (anew(p)) { relay(p); return; } } }
    const v = Math.abs(c.v || 0), left = P.len - p.s; p.still = v < 0.6 ? p.still + dt : 0;
    if (left < 4 && v < 1.2 || left < 40 && p.still > 9) { for (const k of p.cars) if (carOk(k)) park(k); p.at = p.to; p.pl = place(p.gang, p.at, p); p.ph = "out"; p.t = 0; p.tOut = -9; p.b = 0; p.flee = false; if (p.kind === "boss") p.gang.out = p.at !== "hq"; return; }
    if (p.still > 30) { p.still = 0; if (p.cars.every(function (k) { return unseen(k.pos.x, k.pos.z); })) { const s = p.s + 14; p.cars.forEach(function (k, i) { const o = RG.pathAt(P, Math.max(0, s - i * GAP)); k.pos.x = o.x; k.pos.z = o.z; k.heading = o.h; }); } relay(p); }
    if ((p.to === "home" || p.kind === "boss" || p.kind === "mug") && !KIND[p.kind].chase) tail(p, M, dt);
  }
  // THEY ARE THERE: his men first, round the car, then he, and in; the drivers stay with the cars
  function alight(p, M, b, dt) {
    const K = KIND[p.kind], w = p.pl && p.pl.w, c = hisCar(p); if (!c) { p.ph = "stay"; return; } if (K.out && !K.his) return K.out(p, M, b, dt);
    const wait = p.at !== "home" && p.at !== "hq", H = K.his; for (const m of M) if (m.inCar && !(wait && m._seat[1] === "driver")) { if (p.t - p.tOut > 0.35) { p.tOut = p.t; out(p, m); } return; }
    const car = side(c, 2.6, 0), seat = b && seated(b, c);
    for (const m of M) if (!m.inCar && !m._sits) { const r = m._seat; if (seat && r[0] === H[0] && r[1] !== "driver") { const s = side(c, 2.6, r[1] === "shotgun" ? 1.4 : -2.6); at(m, s.x, s.z, (c.heading || 0) - PI / 2, p); } else if (b && p.b > 0 && p.b < 3 && r[0] === H[0] && r[1] !== "driver") { const h = Math.atan2((w ? w.out.x : car.x) - b.pos.x, (w ? w.out.z : car.z) - b.pos.z), k = r[1] === "shotgun" ? 1 : -1; at(m, b.pos.x + Math.cos(h) * 1.2 * k + Math.sin(h) * 0.7, b.pos.z - Math.sin(h) * 1.2 * k + Math.cos(h) * 0.7, h, p); } else stand(p, m); }
    if (!b || b._ride !== p) { p.ph = "stay"; p.t = 0; return; }
    if (seat) { if (p.t > (M.length ? 3 : 1)) { out(p, b); p.b = 1; p.t = 0; } return; }
    if (b._post) CBZ.cityPostRelease(b, "off"); const s = w ? w.out : car; if (p.b <= 1) { E().go(b, s.x, s.z, false); if (hyp(b.pos.x - s.x, b.pos.z - s.z) < 1.3 || p.t > 40) p.b = 2; return; }
    if (w) { E().through(b, w.inside, 1.5, w); if (hyp(b.pos.x - w.inside.x, b.pos.z - w.inside.z) > 0.9 && p.t < 60) return; } E().stand(b); b._chair = null; p.ph = "stay"; p.t = 0; p.in = true; p.inT = 40;
  }
  // the bag goes in; nobody follows it through that door
  function carryIn(p, M) {
    const w = p.pl && p.pl.w; for (const m of M) if (m.inCar) { if (p.t - p.tOut > 0.5) { p.tOut = p.t; out(p, m); } return; }
    const m = M.find(function (k) { return k._bag; }) || M.find(function (k) { return k._seat[1] === "shotgun"; });
    if (m && w && p.b < 3) {
      if (p.b < 1) { E().go(m, w.out.x, w.out.z, false); if (hyp(m.pos.x - w.out.x, m.pos.z - w.out.z) < 1.4 || p.t > 25) p.b = 1; }
      else if (p.b < 2) { E().through(m, w.inside, 1.5, w); if (hyp(m.pos.x - w.inside.x, m.pos.z - w.inside.z) < 1 || p.t > 40) { p.b = 2; p.tb = p.t; E().stand(m); } }
      else if (p.b > 2 || p.t - p.tb > 5) { if (p.b === 2) { if (p.at === "home") { empty(m); if (m._bag && CBZ.gangBlood) CBZ.gangBlood.brought(p, m); m._bag = false; } else if (p.kind === "bag") bag(p, m); p.b = 2.5; } E().through(m, w.out, 1.5, w); if (hyp(m.pos.x - w.out.x, m.pos.z - w.out.z) < 1.2 || p.t > 60) p.b = 3; } return;
    }
    p.ph = "stay"; p.t = 0; p.held = 20;
  }

  // ---- trouble on the road
  function hit(p, foe) { if (!foe || foe.dead || foe.gang === p.gang.id) return; if (!(p.hot > 0) && KIND[p.kind].his && p.men.length) { const m = p.men.find(function (k) { return up(k) && !k.inCar; }) || p.men.find(up); if (m) say(m, "In the car! Move!", 2.4); } p.foe = foe; p.hot = 16; const S = SITES.get(p.gang.id); if (S && p.at === "home" && p.ph !== "ride") alarm(S, foe); }
  const indoorsOf = function (w, b) { return (b.pos.x - w.door.x) * w.nx + (b.pos.z - w.door.z) * w.nz > 0.6; };
  function fight(p, M, b, dt) {
    const f = p.foe, near = f && !f.dead && f.pos && dist(f.pos, spotOf(p) || f.pos) < 110; p.hot = near ? Math.max(p.hot, 5) : p.hot - dt; const ok = p.cars.length && p.cars.every(function (c) { return carOk(c) && (p.ph !== "ride" || !c.npcDriver || up(c.npcDriver)); });
    if (p.hot <= 0) { p.hot = 0; p.foe = null; if (p.flee) { p.flee = false; if (p.ph === "ride") relay(p); } if (!ok) { regroup(p, M, b); return true; } for (const m of M) { m.rage = null; if (m.state === "fight") m.state = "walk"; } if (p.ph === "ride" && M.concat(b || []).some(function (m) { return !m.inCar; })) { p.pl = { leg: "road", x: p.cars[0].pos.x, z: p.cars[0].pos.z, lot: null, w: null }; p.ph = "load"; p.t = 0; p.b = 2; } return false; }
    // rolling, and every car goes: they put their foot down
    if (p.ph === "ride" && ok && !p.cars.some(function (c) { return Math.abs(c.v || 0) < 1; })) { if (!p.flee) { p.flee = true; relay(p); } return false; }
    if (p.ph === "ride" && ok && !p.flee) { p.flee = true; p.t = 0; relay(p); return false; } if (p.ph === "ride" && ok && p.t < 4) return false;
    for (const c of p.cars) if (carOk(c) && Math.abs(c.v || 0) < 6) park(c);
    for (const m of M) { const c = p.cars[m._seat[0]]; if (m.inCar) { if (!c || Math.abs(c.v || 0) < 2) out(p, m); continue; } if (m._sits) continue; m.moveOrder = null; if (m._post) CBZ.cityPostRelease(m, "fight"); if (f && !f.dead) { m.controlled = false; m.rage = f; m.state = "fight"; m.alarmed = 8; } }
    // he goes for the nearest door: his house, his table, or the ground; and only a boss turns round and shoots
    if (b && b._ride === p && !b.inCar && !b._sits && f && f.pos) { const w = p.pl && p.pl.w, brave = p.kind === "boss"; if (b._chair || b._npcAttached || b._propSeat || b._propBed) { if (dist(b.pos, f.pos) < 14 && !hidden(b)) { free(b); b.controlled = false; if (brave) { b.rage = f; b.state = "fight"; } else if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(b, f.pos.x, f.pos.z); } } else if (w && hyp(b.pos.x - w.door.x, b.pos.z - w.door.z) < 25 && !indoorsOf(w, b)) { if (hyp(b.pos.x - w.out.x, b.pos.z - w.out.z) > 1.6 && !p.bIn) E().go(b, w.out.x, w.out.z, true); else { p.bIn = true; E().through(b, w.inside, 3, w); } } else if (dist(b.pos, f.pos) < 22) { b.controlled = false; if (brave) { b.rage = f; b.state = "fight"; } else if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(b, f.pos.x, f.pos.z); } }
    return true;
  }
  // what is left of them: if the cars are gone they go home on foot, and tomorrow there are new ones
  function regroup(p, M, b) { if (b && b._ride === p) { b.rage = null; b._chair = null; if (b.inCar) out(p, b); b._ride = null; if (p.kind === "boss") STRAY.push({ b: b, p: p, t: 0 }); } const n = Math.max(0, crewOf(p).length - M.length); disband(p); p.gone = n; p.at = "hq"; p.wait = 90; if (p.kind === "boss") p.gang.out = false; p.bIn = false; }
  const STRAY = [];                                          // (a boss without a car: he walks off, and is at the HQ when nobody looks)
  function strays(dt) { for (let i = STRAY.length - 1; i >= 0; i--) { const o = STRAY[i], b = o.b, w = o.p.pl && o.p.pl.w || (o.p.pl = place(o.p.gang, "hq", o.p)) && o.p.pl.w; o.t += dt; if (b.dead || b !== o.p.gang.boss || b.restraint || b.companion || b.hostage) { STRAY.splice(i, 1); continue; } if (b.rage && !b.rage.dead) continue; if (hidden(b) && o.t > 6) { STRAY.splice(i, 1); b._ride = o.p; settleBoss(o.p); continue; } if (w && !(b.ko > 0) && !b.surrender) E().go(b, w.out.x, w.out.z, true); } }

  /* ================================================================ SOMEBODY IS BEHIND THEM
     They look in the mirror. Forty metres and more is a car on the same road; nearer than that, for long, is somebody. */
  function tail(p, M, dt) {
    const P = me(), A = actor(); if (!P || !P.pos || P.dead || !A || welcome(p.gang) || !M.length) return; const c = p.cars[p.cars.length - 1]; if (!carOk(c)) return; p.asked = Math.max(0, p.asked - dt);
    const h = c.heading || 0, dx = P.pos.x - c.pos.x, dz = P.pos.z - c.pos.z, d = hyp(dx, dz), behind = -(dx * Math.sin(h) + dz * Math.cos(h)) > d * 0.35, v = P.driving && P._vehicle ? Math.abs(P._vehicle.v || 0) : 0, on = d < 60 && behind && (v > 3 || !P.driving && d < 20);
    p.sus = clamp(p.sus + dt * (on ? d < 16 ? 0.16 : d < 28 ? 0.075 : d < 42 ? 0.022 : 0 : -0.05), 0, 1.2); if (p.sus < 1 || p.asked > 0) return;
    p.sus = 0.45; p.asked = 9; p.turns++;
    // the first time round the long way; after that one of them gets out
    if (p.turns === 1) { const q = p.P, m = RG.pathAt(q, Math.min(q.len, p.s + 140)), a = m.h + (H01(str(p.gang.id), today(), 0x6d1) < 0.5 ? 1 : -1) * PI / 2, G = roads(), n = G && RG.snap(G, m.x + Math.sin(a) * 260, m.z + Math.cos(a) * 260); if (n && n.d < 160 && q.len - p.s > 160 && anew(p, { x: n.x, z: n.z })) { relay(p); return; } }
    if (d > 45 || P.driving && v > 12) { p.sus = 0.7; return; }
    p.cars.forEach(function (k) { if (carOk(k)) park(k); }); p.ph = "ask"; p.t = 0; p.qd = null; p.askee = M.slice().reverse().find(function (m) { return m._seat[0] === p.cars.length - 1 && m._seat[1] !== "driver"; }) || null;
  }
  function ask(p, M, dt) {
    const P = me(), m = p.askee, on = function () { p.ph = "ride"; p.t = 0; p.asked = Math.max(p.asked, 40); p.askee = null; p.qd = null; relay(p); }, back = function () { if (m && !m.dead && !m.inCar && !m._sits) { const c = p.cars[m._seat[0]]; if (!carOk(c)) return on(); const s = side(c, 1.9, 0.6); if (at(m, s.x, s.z, 0, p) || p.t > 65) sit(p, m, p.t > 65 && hidden(m)); return; } if (!m || m.inCar || m.dead) on(); };
    if (!up(m) || P.dead) p.qd = "done"; const d = up(m) ? dist(m.pos, P.pos) : 99; if (p.qd === "done" || p.t > 45 || d > 60) return back(); if (m.inCar) { out(p, m); return; }
    if (d > 3.2) { const a = Math.atan2(m.pos.x - P.pos.x, m.pos.z - P.pos.z); at(m, P.pos.x + Math.sin(a) * 2.6, P.pos.z + Math.cos(a) * 2.6, a + PI, p); if (d > 5.5) return; } if (p.qd) return; p.qd = "asked";
    const q = p.gang, low = !(CBZ.cityGangStanding && CBZ.cityGangStanding(q.id) >= 10) || !!q.wrong;
    question(m, "You've been behind us a while. Who are you?", [{ id: "no", label: "Wrong car. My mistake" }, { id: "see", label: "I want to see " + first(q).slice(0, 11) }], function (pick) {
      if (p.ph !== "ask") return; p.qd = "done"; if (pick === "see") { if (low) { say(m, "He doesn't want to see you. Turn round.", 3); if (p.kind === "bag") p.to = "hq"; anew(p); } else { say(m, "All right. Stay behind us, and slowly.", 3); const S = SITES.get(q.id); q._guestAt = clock(); if (S) S.guest = 400; p.asked = 999; } }
      else if (pick === "no") { say(m, "Then go another way.", 2.6); if (p.kind === "bag") { p.to = "hq"; anew(p); } } else { say(m, "I'm talking to you.", 2.4); hit(p, actor()); }
    });
  }
  /* he says it, and you have two answers (city/interactions.js: one word leads to the next; the keys, the phone's column, a tap) */
  let ASKED = null;
  function question(m, text, L, done, secs) {
    const I = CBZ.interactions, P = me(); if (!I || !I.then || ASKED || !say(m, text, 4.5)) return done(null);
    const q = ASKED = { m: m, until: (CBZ.now || 0) + (secs || 12) * 1000, done: done }, end = function (id) { if (ASKED !== q) return; ASKED = null; done(id); };
    I.then(m, L.map(function (o) { return { id: "gm-" + o.id, label: o.label, bad: !!o.bad, fn: function () { end(o.id); } }; }), { secs: secs || 12, reach: 9, armed: true, seat: !!(P && P.driving) }); q.end = end;
  }
  function waits() { const q = ASKED; if (q && ((CBZ.now || 0) > q.until || q.m.dead || q.m.ko > 0 || dist(q.m.pos, me().pos) > 14)) q.end(null); }

  /* ---- A MAN YOU HOLD. Hands up in front of your gun, or tied: after a while he has something to say. */
  let hold = 0, held = null;
  function talks(dt) {
    const P = me(), p = P && P.pos; if (!p || P.dead || P.driving || ASKED) { hold = 0; return; } let m = null;
    for (const q of CBZ.cityPeds || []) { if (!q || q.dead || !q.gang || q._told || q.ko > 0 || !q.pos || Math.abs(q.pos.x - p.x) > 4 || Math.abs(q.pos.z - p.z) > 4) continue; if (q.surrender || q.state === "surrender" || q.restraint) { const k = gangOf(q.gang); if (houseOf(k) && k.house.known < 2) { m = q; break; } } }
    if (m !== held) { held = m; hold = 0; } if (!m || (hold += dt) < 2.6) return; m._told = true; hold = 0; const q = gangOf(m.gang), loyal = m.gstat && m.gstat.loyalty != null ? m.gstat.loyalty : 0.6; if (m.isBoss || loyal > 0.85 && H01(m.pos.x | 0, m.pos.z | 0, 0x6d2) < 0.5) { say(m, "I've got nothing to say to you.", 3); return; }
    question(m, "Don't. I can tell you where " + first(q) + " sleeps.", [{ id: "yes", label: "Where?" }, { id: "no", label: "Shut up" }], function (k) { if (k !== "yes" || m.dead) return; const r = houseOf(q); if (!r) return; say(m, r.name + ". " + (r.lot.streetAddress || "") + ". You didn't hear it from me.", 5); learn(q, 2); if (m.gstat) m.gstat.loyalty = 0.1; });
  }
  function learn(q, whose) { q = typeof q === "string" ? gangOf(q) : q; const n = whose || 2; if (!houseOf(q) || q.house.known >= n) return false; q.house.known = n; return true; }

  // ---- the ones he telephones for
  function help(S) { if (PARTIES.some(function (p) { return p.kind === "help" && p.gang === S.gang; })) return; const p = party(S.gang, "help", { to: "home" }); go(p); if (!p.P) return; p.s = Math.max(0, p.P.len - 420); p.foe = S.foe; }
  function helped(p, M, b, dt) { const S = SITES.get(p.gang.id); if (p.at !== "home" || p.over) return false; if (S && S.hot > 0) { p.idle = 0; for (const m of M) if (!m.inCar && S.foe && !S.foe.dead && !m.rage) { if (m._post) CBZ.cityPostRelease(m, "fight"); m.controlled = false; m.rage = S.foe; m.state = "fight"; } } else { if ((p.idle = (p.idle || 0) + dt) > 60) p.over = true; for (const m of M) if (!m.rage && !m._post) stand(p, m); } return true; }

  /* ================================================================ THE CLOCK OF ALL OF IT */
  let slow = 0, world = null, dayN = -1, acc = 0;
  function reset() { for (const p of PARTIES) { p.men = []; p.cars = []; } PARTIES.length = 0; SITES.clear(); LEFT.length = STRAY.length = 0; mark = ""; ASKED = null; if (CBZ.gangBlood) CBZ.gangBlood.reset(); }
  const has = function (q, kind) { return PARTIES.some(function (p) { return p.gang === q && p.kind === kind; }); };
  function all(dt) {
    settle(); const L = crews(), P = me().pos, fresh = today() !== dayN; dayN = today();
    for (let i = PARTIES.length - 1; i >= 0; i--) { const p = PARTIES[i], K = KIND[p.kind]; if (L.indexOf(p.gang) < 0 || K.over && K.over(p)) { disband(p); PARTIES.splice(i, 1); } }
    for (const S of Array.from(SITES.values())) if (L.indexOf(S.gang) < 0 || houseOf(S.gang) !== S.rec) drop(S);
    for (const q of L) {
      if (!hqOf(q)) continue; if (!has(q, "boss")) { const p = party(q, "boss"), t = KIND.boss.want(p); p.at = place(q, t, p) ? t : "hq"; q.out = p.at !== "hq"; }
      const r = houseOf(q); if (r && !has(q, "bag")) party(q, "bag"); if (CBZ.gangBlood) CBZ.gangBlood.each(q, r, fresh);
      if (r && hyp(r.lot.cx - P.x, r.lot.cz - P.z) < 330) { const S = site(q); if (S) { if (S.day !== dayN) { const n = S.day == null ? 0 : Math.min(S.lost || 0, 2 + Math.floor((q.treasury || 0) / 250)); let k = n; for (const R of S.posts) if (R.post.lost && k-- > 0) R.post.lost = false; q.treasury = Math.max(0, (q.treasury || 0) - n * 250); S.lost = Math.max(0, S.lost - n); S.day = dayN; } if (S.guest <= 0 && q._guestAt > clock() - 4) S.guest = 60; dogs(S); taken(S); } }
    }
    if (fresh) for (const p of PARTIES) p.gone = Math.max(0, p.gone - 3); sweep();
  }
  function far(p, dt) {
    const K = KIND[p.kind], h = clock(), d = clamp(h - p.h, 0, 6) * 120, step = Math.max(dt, d); p.h = h; if (p.wait > 0) { p.wait -= step; return; }
    if (p.kind === "help" && p.ph === "stay" && p.at === "home") p.over = true;
    if (p.ph === "load" || p.ph === "out") p.ph = "stay";
    if (p.ph === "stay") { if (p.held > 0) p.held -= step; else { const t = K.want(p); if (t && t !== p.at && place(p.gang, t, p)) { p.to = t; go(p); } } }
    else if (p.ph === "ride") { if (K.chase && K.chase(p)) { p.goal = null; anew(p); } p.s += V * step; if (p.s >= p.P.len) { p.at = p.to; p.ph = "stay"; p.pl = null; p.P = null; if (p.kind === "boss") p.gang.out = p.at !== "hq"; if (K.far) K.far(p); } }
    const o = spotOf(p), P = me().pos, r = o ? hyp(o.x - P.x, o.z - P.z) : 1e9;
    // (a boss who has a body, in a world where nobody is near him: it is where he is. And one who stands at his HQ with you before him
    // is at his HQ, whatever his day says)
    const b = p.kind === "boss" ? vip(p) : null, hq = b && hqOf(p.gang); if (hq && !b.inCar && (p.at !== "hq" || p.ph === "ride") && hyp(b.pos.x - hq.cx, b.pos.z - hq.cz) < 45 && (hyp(b.pos.x - P.x, b.pos.z - P.z) < 120 || !hidden(b))) { p.at = "hq"; p.to = null; p.ph = "stay"; p.P = null; p.pl = null; p.held = 50; p.gang.out = false; return; } if (b && o && !b.inCar && !b.companion && !b.restraint && !b.hostage && !b.rage && hyp(b.pos.x - P.x, b.pos.z - P.z) > 120 && hidden(b)) { if (p.at === "hq" && p.ph === "stay") { if (!b._npcAttached || !b._occupyOf) settleBoss(p); } else { if (b._occupyOf) { desk(p.gang); b._occupyOf = null; b._occupyPinned = false; const oc = hqOf(p.gang) && hqOf(p.gang)._occupancy, i = oc ? oc.peds.indexOf(b) : -1; if (i >= 0) oc.peds.splice(i, 1); } if (p.ph === "ride") { if (hyp(b.pos.x - o.x, b.pos.z - o.z) > 40 && r > 200) put(b, o.x, o.z, 0); } else settleBoss(p); if (p.gang.out) sub(p.gang, true); } }
    if (r < FAR && !(CBZ.aloft && CBZ.aloft(60)) && !me().dead) appear(p);
  }
  CBZ.onUpdate(41.94, function (dt) {
    if (g.mode !== "city" || g.state !== "playing" || CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return; const A = arena(); if (!A || !me() || !me().pos || !CBZ.cityGangMan || !CBZ.cityPostNpc || !CBZ.cityStaffPost) return; if (A !== world) { reset(); world = A; }
    dt = Math.min(dt || 0, 0.25); if ((slow += dt) > 1) { all(slow); slow = 0; strays(1); }
    for (let i = PARTIES.length - 1; i >= 0; i--) {
      const p = PARTIES[i]; p.acc += dt; if (p.live && p.Q || p.acc >= (p.live ? 0.12 : 0.9) + i * 0.003) { const t = p.acc; p.acc = 0; if (!p.live) far(p, t); else { p.h = clock(); live(p, t); const o = p.cars[0] && p.cars[0].pos || spotOf(p); if (p.live && !p.Q && o && dist(o, me().pos) > GONE && p.men.every(hidden) && p.cars.every(function (c) { return !carOk(c) || !CBZ.unseen || CBZ.unseen(c.group); })) { if (p.ph === "ride" && p.P) p.s = clamp(p.s, 0, p.P.len); fold(p); } } }
    }
    for (const S of SITES.values()) { S.acc = (S.acc || 0) + dt; if (S.acc > 0.25) { if (hyp(S.rec.lot.cx - me().pos.x, S.rec.lot.cz - me().pos.z) < 260) look(S, S.acc); S.acc = 0; } }
    acc += dt; if (acc > 0.4) { waits(); talks(acc); if (CBZ.gangBlood) CBZ.gangBlood.tick(acc); acc = 0; }
  });
  // the gates and the map are everybody's own (a guest has them too)
  let slowG = 0;
  CBZ.onUpdate(41.945, function () { if (g.mode === "city" && CBZ.net && CBZ.net.noSim && CBZ.net.noSim() && CBZ.now - slowG > 2000) { slowG = CBZ.now; settle(); const p = me() && me().pos; if (p) for (const q of crews()) { const r = houseOf(q); if (r && !q.house.known && hyp(r.lot.cx - p.x, r.lot.cz - p.z) < 100 && (CBZ.cityPeds || []).some(function (m) { return !m.dead && m.gang === q.id && plain(m.pos, 80); })) learn(q, 1); } } });

  CBZ.gangMansion = {
    list: function () { return crews().filter(houseOf).map(function (q) { return { gang: q.id, id: q.house.id, known: q.house.known }; }); },
    of: function (id) { settle(); const q = gangOf(id), r = houseOf(q); return r ? { id: r.id, name: r.name, lot: r.lot, known: q.house.known } : null; },
    save: function (q) { return q.house ? { id: q.house.id, known: q.house.known | 0, lost: !!q.house.lost } : undefined; },
    // does that gate open: null: it is nobody's (whoever comes up to it), true, false (city/mansions.js)
    opens: function (rec, x, z) {
      if (!rec.lot._gang) return null; const q = gangOf(rec.lot._gang); if (!q) return null; const P = me(); if (P && P.pos && (P.pos.x - x) ** 2 + (P.pos.z - z) ** 2 < 121 && Math.abs(P.pos.y) < 3 && welcome(q)) return true;
      for (const c of CBZ.cityCars || []) if (c && c.pos && !c.dead && !c.player && Math.abs(c.pos.x - x) < 14 && Math.abs(c.pos.z - z) < 14 && Math.abs(c.v || 0) > 0.4) return true;
      for (const m of CBZ.cityPeds || []) if (m && m.gang === q.id && !m.dead && m.pos && Math.abs(m.pos.x - x) < 5 && Math.abs(m.pos.z - z) < 5 && CBZ.leave && CBZ.leave.busy && CBZ.leave.busy(m)) return true; return false;
    },
    known: function () { return crews().filter(function (q) { return houseOf(q) && q.house.known; }).map(function (q) { const r = houseOf(q); return { gang: q, whose: q.house.known > 1, x: r.lot.cx, z: r.lot.cz, name: r.name, address: r.lot.streetAddress }; }); },
    learn: learn, give: give, welcome: welcome, question: question,
    // is he where everybody may know him to be: at his HQ, or in front of your eyes (city/hud.js)
    open: function (b) { const q = b && gangOf(b.gang); if (!q || q.isPlayer || !q.out) return true; return !!(b.pos && plain(b.pos, 45)); },
    // one of the house or of the road is dead (city/gangs.js cityGangMemberDown)
    down: function (q, m, how) {
      const by = how && how.byPlayer !== false ? how && how.attacker || actor() : how && how.attacker, S = SITES.get(q.id), p = m._ride; if (m._site && S) S.lost++; if (S && by && by.pos && (m._site || inside(S.G.land, m.pos, 0))) { const w = menOf(S).some(function (k) { return k !== m && dist(k.pos, m.pos) < 45 && (!CBZ.brain || !CBZ.brain.perception || CBZ.brain.perception.sees(k, m) || dist(k.pos, m.pos) < 18); }); if (w) alarm(S, by); }
      if (p && by && by.pos && PARTIES.indexOf(p) >= 0) hit(p, by);
    },
    /* YOU TOOK SOMETHING THERE. If one of them has seen you he knows it was you, now; if nobody has, they have been robbed by nobody. */
    crime: function (type, x, z, n) { if (!/burgl|theft|rob|steal/i.test(type || "")) return; for (const S of SITES.values()) if (x > S.G.land.minX && x < S.G.land.maxX && z > S.G.land.minZ && z < S.G.land.maxZ && !(g.cityMembership && g.cityMembership.gangId === S.gang.id)) { S.stole = (S.stole || 0) + (n || 1200); if (S.eyes) { wrong(S.gang, "stole", S.stole); S.stole = 0; } } },
    kind: function (name, def) { KIND[name] = def; return def; },
    // for city/gangblood.js: the same cars, the same doors, the same walk
    kit: { clear: clear, GAP: GAP, edge: edge, wallOn: wallOn, party: party, place: place, houseOf: houseOf, hqOf: hqOf, gangOf: gangOf, crews: crews, spot: spot, own: own, carryIn: carryIn, enter: enter, bag: bag, empty: empty, sit: sit, out: out, at: at, stand: stand, side: side, park: park, carOk: carOk, seated: seated, up: up, hidden: hidden, unseen: unseen, plain: plain, say: say, dist: dist, str: str, first: first, inside: inside, indoors: indoors, indoorsOf: indoorsOf, chair: chair, free: free, put: put, clock: clock, hour: hour, today: today, LEFT: LEFT, disband: disband, go: go, menOf: menOf, wheels: wheels, kerb: kerb, alarm: alarm, send: send },
    ground: ground, parties: PARTIES, sites: SITES, way: way,
    audit: function () { return { parties: PARTIES.map(function (p) { return { gang: p.gang.id, kind: p.kind, at: p.at, to: p.to, ph: p.ph, live: p.live, s: Math.round(p.s), len: p.P ? Math.round(p.P.len) : 0, men: p.men.filter(up).length, cars: p.cars.filter(carOk).length, sus: +p.sus.toFixed(2) }; }), sites: Array.from(SITES.values()).map(function (S) { return { gang: S.gang.id, house: S.rec.id, posts: S.posts.length, men: menOf(S).length, hot: +S.hot.toFixed(1), warn: S.warn, high: S.G.high.length, drive: Math.round(S.G.len) }; }) }; },
  };
})();
