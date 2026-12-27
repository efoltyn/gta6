/* tools/militants-check.mjs: THE KITES' CAMPS, WITHOUT A BROWSER.

   Loads every script of index.html in plain Node (tools/lib/city-node.mjs), does
   NOT build the city, and stands only the camps up, on the desert's own height.
   Asks what can be asked without a picture:
     the ground   level inside, a way in for a pickup, hidden from the road
     the place    every place a man has can be stood on and walked to from the
                  gate; a pickup fits in each bay and out of the gate
     the day      nobody shares a cot, a seat or a post, at any hour
     the sight    a dune hides a man; lamps by night and dust by day do not
     the words    seen, warned twice, shot at; and he may leave
     --shots DIR  also draws it (tools/lib/soft-shot.mjs)
   Usage: nice -n 10 node tools/militants-check.mjs [--device phone] [--shots DIR]  */
import { loadGame } from "./lib/city-node.mjs";
import { shoot } from "./lib/soft-shot.mjs";
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const device = arg("device", "desktop"), shots = arg("shots", null);
let pass = 0, fail = 0;
const print = console.log.bind(console);          // (the loader silences the page's console)
const ok = (c, s) => { c ? pass++ : fail++; print((c ? "  ok    " : "  FAIL  ") + s); };
const G = loadGame({ device }), CBZ = G.CBZ, THREE = G.THREE;
const M = CBZ.militants, MC = CBZ.militantCamp;
if (!M || !MC) { print("FAIL  militants.js did not load"); process.exit(1); }
const root = new THREE.Group(); CBZ.scene.add(root);
/* the sand as the game draws it: flat triangles between points 7 m apart, split
   the way biome_desert.js splits them (what the ruts are pressed into) */
{ const T = 7, F = CBZ.desertCamps.ground; CBZ.desertTerrainHeightAt = F;
  CBZ.cityGroundHeightAt = (x, z) => { const i = Math.floor(x / T), j = Math.floor(z / T), tx = x / T - i, tz = z / T - j, h = (a, b) => F(a * T, b * T), b = h(i, j + 1), d = h(i + 1, j); if (tx + tz <= 1) { const a = h(i, j); return a + (d - a) * tx + (b - a) * tz; } return h(i + 1, j + 1) * (tx + tz - 1) + b * (1 - tx) + d * (1 - tz); }; }
const was = CBZ.sliceAt; CBZ.sliceAt = null;           // (this world has no streamer)
CBZ.colliders.length = 0;
const t0 = performance.now(); M._t.buildAll({ root }); const ms = performance.now() - t0; CBZ.sliceAt = was;
const H = MC.ground;

print("\nTHE PLACE (" + M.camps.length + " camps, " + device + ", built in " + ms.toFixed(0) + " ms)");
ok(M.camps.length === 3 && M.camps.every((c) => c.place), "three camps stand");
for (const c of M.camps) {
  const p = c.place, meshes = []; p.group.traverse((o) => o.isMesh && meshes.push(o));
  print("  " + c.id + "  " + p.tris + " triangles in " + meshes.length + " meshes, " + CBZ.colliders.length + " colliders in all");
  let hi = 0; for (let a = 0; a < 40; a++) for (let r = 0; r <= 32; r += 4) hi = Math.max(hi, Math.abs(H(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r) - p.y));
  ok(hi < 0.02, c.id + ": level to " + hi.toFixed(3) + " m inside the wall");
  // the tracks: no steeper than a pickup climbs, and they do reach the road
  let g = 0, side = 0, len = 0; const L = p.path;
  for (let i = 1; i < L.length; i++) { const d = Math.hypot(L[i].x - L[i - 1].x, L[i].z - L[i - 1].z); len += d; if (d > 1) g = Math.max(g, Math.abs(H(L[i].x, L[i].z) - H(L[i - 1].x, L[i - 1].z)) / d); if (d > 1) { const ux = (L[i].x - L[i - 1].x) / d, uz = (L[i].z - L[i - 1].z) / d; side = Math.max(side, Math.abs(H(L[i].x + uz * 0.8, L[i].z - ux * 0.8) - H(L[i].x - uz * 0.8, L[i].z + ux * 0.8)) / 1.6); } }
  const e = L[L.length - 1];
  ok(Math.hypot(e.x - c.road.x, e.z - c.road.z) < 1 && len < 1.7 * Math.hypot(c.x - c.road.x, c.z - c.road.z), c.id + ": tracks of " + Math.round(len) + " m reach the road " + Math.round(Math.hypot(c.x - c.road.x, c.z - c.road.z)) + " m off");
  ok(Math.atan(g) * 57.3 < 22 && Math.atan(side) * 57.3 < 24, c.id + ": their steepest climb " + (Math.atan(g) * 57.3).toFixed(0) + " deg, their steepest lean " + (Math.atan(side) * 57.3).toFixed(0));
  { const g = p.soil.geometry, A = g.attributes.position, I = g.index; let down = 0, sunk = 0; for (let i = 0; i < I.count; i += 3) { const [a, b, d] = [0, 1, 2].map((k) => I.getX(i + k)), ny = (A.getZ(b) - A.getZ(a)) * (A.getX(d) - A.getX(a)) - (A.getX(b) - A.getX(a)) * (A.getZ(d) - A.getZ(a)); if (ny < -1e-6) down++; } for (let i = 0; i < A.count; i++) if (A.getY(i) < CBZ.cityGroundHeightAt(A.getX(i), A.getZ(i)) + 0.01) sunk++;
    ok(!down && !sunk, c.id + ": what is painted on the ground is on it (" + down + " of " + I.count / 3 + " triangles face down, " + sunk + " points under the sand)"); }
  // from the road, 1.4 m up, is anything of it seen (its tents are 2.9 m high)?
  let seen = 0, n = 0; const D = Math.hypot(c.x - c.road.x, c.z - c.road.z), ux = (c.x - c.road.x) / D, uz = (c.z - c.road.z) / D;
  for (let k = -5; k <= 5; k++) { const x = c.road.x - uz * k * 50, z = c.road.z + ux * k * 50; if (!M.onRoad(x, z)) continue; n++; if (!M._t.duneBetween(x, H(x, z) + 1.4, z, c.x, p.y + 2.9, c.z)) seen++; }
  ok(seen === 0, c.id + ": seen from " + seen + " of " + n + " places along its road; its smoke stands " + 43 + " m over the ground");
  // WHERE CAN A MAN WALK? 0.25 m cells inside 52 m, his body 0.3 m, everything solid under 1.6 m
  const R = 56, C = 0.25, N = Math.ceil(2 * R / C), free = new Uint8Array(N * N).fill(1), body = 0.3;
  const solidAt = (x, z, r) => CBZ.colliders.some((k) => { if (k.y0 != null && k.y0 > p.y + 1.6) return false; if (k.yaw != null) { const dx = x - k.cx, dz = z - k.cz, co = Math.cos(k.yaw), si = Math.sin(k.yaw), lx = dx * co - dz * si, lz = dx * si + dz * co; return Math.abs(lx) < k.hw + r && Math.abs(lz) < k.hd + r; } return x > k.minX - r && x < k.maxX + r && z > k.minZ - r && z < k.maxZ + r; });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (solidAt(c.x - R + i * C, c.z - R + j * C, body)) free[j * N + i] = 0;
  const cell = (q) => [Math.round((q.x - c.x + R) / C), Math.round((q.z - c.z + R) / C)], reach = new Uint8Array(N * N);
  { const out = p.w(0, 44), [a, b] = cell(out), st = [[a, b]]; reach[b * N + a] = 1; while (st.length) { const [i, j] = st.pop(); for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + di, y = j + dj; if (x < 0 || y < 0 || x >= N || y >= N || reach[y * N + x] || !free[y * N + x]) continue; reach[y * N + x] = 1; st.push([x, y]); } } }
  const got = (q, r) => { const [i, j] = cell(q), k = Math.ceil(r / C); for (let y = j - k; y <= j + k; y++) for (let x = i - k; x <= i + k; x++) if (reach[y * N + x]) return true; return false; };
  const names = ["gate0", "gate1", "look0", "look1", "radio", "head", "cook", "bench", "stash", "talk0", "talk1", "sit0", "sit1", "sit2", "sit3", "sit4", "sit5", "bed0", "bed1", "bed2", "bed3", "bed4", "bed5"];
  const bad = names.filter((k) => !got(M._t.station(c, k), /^(sit|bed)/.test(k) ? 1.0 : 0.3));
  ok(!bad.length, c.id + ": " + (names.length - bad.length) + " of " + names.length + " places can be walked to from outside the gate" + (bad.length ? ", not " + bad.join(" ") : ""));
  { const T = M._t, all = names.map((k) => [k, T.station(c, k)]), pts = all.map(([k, q]) => [k, q.out || q]).concat(c.covers.map((q, i) => ["cover" + i, q])); let n = 0, straight = 0; const lost = []; for (const [a, A] of pts) for (const [b, B] of pts) if (a !== b && !/^look/.test(a + b) && !/look/.test(b)) { n++; if (T.clear(c, A.x, A.z, B.x, B.z)) { straight++; continue; } const v = T.bend(c, A.x, A.z, B.x, B.z); if (!v) lost.push(a + ">" + b); } ok(lost.length / n < 0.03, c.id + ": of " + n + " ways from place to place " + straight + " are straight, " + (n - straight - lost.length) + " have one bend, " + lost.length + " have none" + (lost.length ? " (" + lost.slice(0, 5).join(", ") + ")" : "")); }
  const inCover = p.posts.cover.filter((q) => !got(q, 0.3)).length;
  ok(c.covers.length >= c.men.length - 4 && !inCover, c.id + ": " + c.covers.length + " of " + p.posts.cover.length + " places behind the bags used, for " + c.men.length + " men, " + inCover + " of them blocked");
  const rect = (q, yaw, hw, hl) => { for (let a = -1; a <= 1; a += 0.25) for (let b = -1; b <= 1; b += 0.2) { const lx = a * hw, lz = b * hl, x = q.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z = q.z - lx * Math.sin(yaw) + lz * Math.cos(yaw); if (solidAt(x, z, 0.02)) return false; } return true; };
  ok(p.bays.every((b) => rect(b, b.face, 1.05, 2.7)), c.id + ": a pickup fits in each of the " + p.bays.length + " bays");
  { let hit = []; p.bays.forEach((b, i) => { const g = p.w(0, 21.5), L = Math.hypot(g.x - b.x, g.z - b.z), yaw = Math.atan2(g.x - b.x, g.z - b.z); for (let d = 0; d < L; d += 0.5) if (!rect({ x: b.x + Math.sin(yaw) * d, z: b.z + Math.cos(yaw) * d }, yaw, 1.05, 2.6)) { hit.push(i + " at " + d.toFixed(1) + " m"); break; } if (Math.abs(Math.atan2(Math.sin(yaw - b.face), Math.cos(yaw - b.face))) > 0.12) hit.push(i + " points past the gate"); });
    ok(!hit.length, c.id + ": each truck is out of the gate in one go" + (hit.length ? ", not " + hit.join("; ") : "")); }
  { let clear = true; for (let lz = 13; lz < 40; lz += 1) if (!rect(p.w(0, lz), p.face, 1.7, 0.6)) clear = false; ok(clear, c.id + ": 3.4 m clear out of the gate"); }
  // the wall is a wall: from how much of the ring outside can you walk straight in between the wrecks?
  { let holes = 0; for (let a = 0; a < 360; a += 1) { const t = (a / 180) * Math.PI; if (Math.abs(Math.atan2(Math.sin(t), Math.cos(t))) < 0.40) continue; let open = true; for (let r = 17; r < 25; r += 0.2) { const q = p.w(Math.sin(t) * r, Math.cos(t) * r); if (solidAt(q.x, q.z, 0.3)) { open = false; break; } } if (open) holes++; } ok(holes < 40, c.id + ": the wall is open at " + holes + " of 314 degrees (besides the gate)"); }
}

print("\nTHE DAY");
{
  const c = M.camps[0], seen = {}; let twice = [];
  for (const part of [2, 12, 20]) { CBZ.cityHour(part); const at = c.men.map((m) => M._t.want(m)); const d = at.filter((k, i) => at.indexOf(k) !== i); if (d.length) twice.push(part + "h " + d.join(" ")); seen[part] = at; }
  ok(!twice.length, "nobody shares a place" + (twice.length ? ": " + twice.join("; ") : ""));
  for (const h of [12, 20, 2]) print("    " + String(h).padStart(2) + " h: " + ["gate", "look", "radio", "head", "cook", "bench", "stash", "talk", "sit", "bed"].map((k) => { const n = seen[h].filter((q) => q.startsWith(k)).length; return n ? n + " " + k : null; }).filter(Boolean).join(", "));
  ok(seen[2].filter((k) => /^(gate|look)/.test(k)).length >= (device === "phone" ? 2 : 4) && seen[2].filter((k) => /^bed/.test(k)).length >= 5, "at night the watch is up and the rest are asleep");
}

print("\nTHE SIGHT");
{
  const c = M.camps[0], p = c.place, man = (x, z, yaw) => { const pos = new THREE.Vector3(x, H(x, z), z), group = new THREE.Object3D(); group.rotation.y = yaw; group.position.copy(pos); return { pos, group, hp: 100 }; };
  const look = p.posts.look[0], eye = man(look.x, look.z, Math.atan2(c.x - look.x, c.z - look.z)), mid = man(c.x, c.z, 0);
  const setNight = (n) => { CBZ.nightAmount = n; };
  setNight(0);
  ok(!!M.sees(eye, mid, { range: 130 }), "by day the lookout sees a man in the middle of the camp, " + Math.round(Math.hypot(look.x - c.x, look.z - c.z)) + " m off");
  const far = man(c.road.x, c.road.z, 0), gate = man(p.posts.gate[0].x, p.posts.gate[0].z, p.face);
  ok(!M.sees(gate, far, { range: 900 }), "the gate does not see a man on the road (the dunes)");
  // a car on the crest past the hollow, along the track or beside it
  let crest = null; for (let r = 90; r < 240 && !crest; r += 6) for (let a = -8; a <= 8; a++) { const t = p.face + a * 0.09, x = c.x + Math.sin(t) * r, z = c.z + Math.cos(t) * r; if (!M._t.duneBetween(gate.pos.x, gate.pos.y + 1.6, gate.pos.z, x, H(x, z) + 1.2, z) && !M.onRoad(x, z) && r > 96) { crest = [x, z, r]; break; } }
  if (crest) {
    const P = CBZ.player, car = { pos: new THREE.Vector3(crest[0], H(crest[0], crest[1]), crest[1]), v: 4, _lampsOn: false }, you = CBZ.city.playerActor || P;
    P.pos.copy(car.pos); if (you.pos !== P.pos && you.pos) you.pos.copy(car.pos); P.driving = true; P._vehicle = car;
    ok(!M.sees(gate, you, { range: 75 }), "a car standing on the crest at " + crest[2] + " m by day is not made out");
    car.v = 18; const dust = M.sees(gate, you, { range: 75 }); ok(dust && dust.why === "dust", "the same car at 65 km/h is a plume");
    setNight(1); car.v = 18; ok(!M.sees(gate, you, { range: 75 }), "at night without lights it is not seen");
    car._lampsOn = true; const lit = M.sees(gate, you, { range: 75 }); ok(lit && lit.why === "lights", "with its lights on it is");
    P.driving = false; P._vehicle = null;
  } else ok(false, "no open line from the gate to a crest to test with");
  setNight(0);
}

print("\nTHE WORDS");
{
  const c = M.camps[1], p = c.place, P = CBZ.player, you = CBZ.city.playerActor || P, heard = [];
  const sayWas = CBZ.speech.say; CBZ.speech.say = (a, t) => { heard.push(t); return true; };
  CBZ.cityHour(12); CBZ.nightAmount = 0; CBZ.cityHasGun = () => false;
  c.men.forEach((m) => { m.at = M._t.want(m); const s = M._t.station(c, m.at), pos = new THREE.Vector3(s.x, p.y, s.z), group = new THREE.Object3D(); group.position.copy(pos); group.rotation.y = s.face; m.ped = { pos, group, hp: 130, char: {}, asleep: /^bed/.test(m.at), kind: "civilian", organization: "cell" }; m.hp = 130; m.going = false; });
  const put = (lz) => { const q = p.w(0, lz); P.pos.set(q.x, H(q.x, q.z), q.z); if (you.pos && you.pos !== P.pos) you.pos.copy(P.pos); };
  const run = (s, f) => { for (let t = 0; t < s; t += 0.2) { f && f(t); M._t.S.t += 0.2; c.think += 0; M._t.think(c, 0.2); } };
  put(56); run(2); ok(c.warn === 1 && !c.up, "at 56 m out of the gate: \"" + (heard[heard.length - 1] || "nothing") + "\"");
  run(20, (t) => put(56 + t * 1.6)); ok(!c.warn && !c.up, "he walks off and nothing comes of it");
  put(56); run(2); const n = heard.length; run(12); ok(c.up && heard.length > n, "he stays: \"" + heard.slice(n).join("\" ... \"") + "\", and they are up (" + c.why + ")");
  M.standDown(c); c.wary = 0; put(300); run(1); put(20); run(5); ok(c.up && c.why === "inside", "inside the wall nobody asks twice (" + (c.why || "nothing") + ")");
  M.standDown(c); c.wary = 0; put(300); run(1); c.men[2].ped.hp -= 40; c.men[2].ped.mem = you; run(0.4); ok(c.up && c.foe === you, "one of them is hit: they are up, and know who");
  M.standDown(c); c.wary = 0; c.foe = null; c.men[0].ped.dead = true; run(0.4); ok(c.up && !c.foe && !c.men[0].alive, "one falls to a single round out of nowhere: they are up, and know nobody");
  run(60); ok(!c.up, "a minute with nobody to see and they go back to it");
  CBZ.speech.say = sayWas;
}

print("\nTHE MAN ON THE ROAD");
{
  const W = M.walker; CBZ.cityHour(12); CBZ.player.pos.set(0, 0, 0); if (CBZ.dayCount) CBZ.dayCount(5);
  const posts = []; const pw = CBZ.cityStaffPost; CBZ.cityStaffPost = (s) => { posts.push(s); return s; };
  M._t.S.t = 100; const game = CBZ.game.mode; CBZ.game.mode = "city"; M._t.tick(0.3); CBZ.game.mode = game; CBZ.cityStaffPost = pw;
  ok(W.on && W.L && W.len > 200, W.on ? "he walks " + Math.round(W.len) + " m of road from the west camp's tracks to the pumps, from " + Math.round(W.len - W.s) + " m out" : "nobody walks");
  if (W.on) { const q = posts[0] && posts[0].at(); ok(q && !M._t.onRoadHard, "he starts at " + Math.round(q.x) + ", " + Math.round(q.z) + ", on the shoulder"); let off = 0; for (let s = 0; s < W.len; s += 20) { const a = M._t.along(W.L, s, 0); if (!M.onRoad(a.x, a.z)) off++; } ok(off < 3, "his line leaves the road at " + off + " of " + Math.ceil(W.len / 20) + " points"); }
}

print("\nTHE OLD TRACK");
{
  if (process.argv.includes("--track")) { const S = M.oldTrack(true), o = []; let d = 99; S.forEach((p, i) => { if (i) d += Math.hypot(p.x - S[i - 1].x, p.z - S[i - 1].z); if (d >= 25 || i === S.length - 1) { o.push(Math.round(p.x * 2) / 2, Math.round(p.z * 2) / 2); d = 0; } }); print("OLD " + o.join(",")); process.exit(0); }
  const t = performance.now(), L = M.oldTrack(), ms = performance.now() - t; ok(L && L.length > 100, "there is a way round (" + ms.toFixed(1) + " ms)");
  if (L) {
    let len = 0, g = 0, open = 0, n = 0, camp = 1e9; const R = M.roads(); for (let i = 1; i < L.length; i++) { const d = Math.hypot(L[i].x - L[i - 1].x, L[i].z - L[i - 1].z); len += d; if (d > 1) g = Math.max(g, Math.abs(H(L[i].x, L[i].z) - H(L[i - 1].x, L[i - 1].z)) / d); }
    for (let i = 0; i < L.length; i += 2) { const p = L[i]; for (const c of M.camps) camp = Math.min(camp, Math.hypot(p.x - c.x, p.z - c.z)); let q = null, bd = 1e9; for (const l of R) for (const v of l) { const e = Math.hypot(v.x - p.x, v.z - p.z); if (e < bd) { bd = e; q = v; } } n++; if (bd < 400 && bd > 0 && !M._t.duneBetween(q.x, H(q.x, q.z) + 1.5, q.z, p.x, H(p.x, p.z) + 1.4, p.z)) open++; }
    const e = L[L.length - 1], j = M.camps[0].road; ok(M.onRoad(e.x, e.z), Math.round(len) + " m, back on the highway " + Math.round(Math.hypot(e.x - j.x, e.z - j.z)) + " m past the camp's tracks"); ok(Math.atan(g) * 57.3 < 20, "steepest " + (Math.atan(g) * 57.3).toFixed(0) + " deg"); ok(camp > 225, "never nearer than " + Math.round(camp) + " m to a camp"); ok(open / n < 0.3, Math.round(100 - 100 * open / n) + "% of it cannot be seen from the road");
  }
}

print("\nTHE ROAD (their groups; stand-in cars and people, no city)");
{
  const R = CBZ.militantRoad, g0 = CBZ.game.mode; CBZ.game.mode = "city"; const P = CBZ.player, you = CBZ.city.playerActor || P;
  const put = (x, z) => { P.pos.set(x, H(x, z), z); if (you.pos && you.pos !== P.pos) you.pos.copy(P.pos); };
  CBZ.dayCount && CBZ.dayCount(9); M.walker.day = 9; M.camps.forEach((c) => { c.up = false; c.foe = null; c.dead = false; c.men.forEach((m) => { m.ped = null; m.alive = true; }); });
  // what it needs of the city: a car with a bed, a person, a seat
  const mk = CBZ.cityMakeCar, pn = CBZ.cityPostNpc, un = CBZ.cityUnpostNpc, rd = CBZ.cityRouteDrive, seat = CBZ.carOccupancySeat, clr = CBZ.carOccupancyClear, uns = CBZ.cityUnseat, leave = CBZ.leave, mint = CBZ.npcLife.attach, ld = CBZ.gunMount.load; let cars = 0, people = 0;
  CBZ.city.arena = CBZ.city.arena || { root, roads: [] }; CBZ.leave = null; CBZ.gunMount.load = () => Promise.resolve(false); CBZ.cityCars.length = 0;
  CBZ.cityMakeCar = (x, z, h) => { const group = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = h; group.userData.carVisual = group; group.userData.vehicleDims = { width: 2.03, length: 5.85, height: 1.95 }; group.userData.partCtx = { bed: { z0: -2.86, z1: -1.12, floorY: 0.92 }, roofY: 1.95, roofZ: -0.3 }; root.add(group); const c = { group, pos: group.position, heading: h, v: 0, engineHp: 100 }; CBZ.cityCars.push(c); cars++; return c; };
  CBZ.cityPostNpc = (x, z, o) => { people++; const group = new THREE.Group(); group.position.set(x, H(x, z), z); root.add(group); return { pos: group.position, group, hp: 130, char: { head: null }, kind: o.kind, job: o.job, weapon: o.weapon }; };
  CBZ.cityUnpostNpc = () => { people--; }; CBZ.carOccupancyClear = () => {}; CBZ.carOccupancySeat = (c, s, p) => { p._npcAttached = { parent: c.group }; p._occSeat = { slot: s }; return true; }; CBZ.npcLife.attach = (p, par) => { p._npcAttached = { parent: par }; return true; }; CBZ.cityUnseat = (p, o) => { p._npcAttached = null; if (o.x != null) p.pos.set(o.x, H(o.x, o.z), o.z); };
  CBZ.cityRouteDrive = (c, o) => { c._routeDrive = Object.assign({}, o); };
  const drive = (dt) => { for (const c of CBZ.cityCars) { const r = c._routeDrive; if (!r) continue; const gx = r.target ? r.target.pos.x : r.goalX, gz = r.target ? r.target.pos.z : r.goalZ, d = Math.hypot(gx - c.pos.x, gz - c.pos.z), v = Math.min(r.topV, d * 1.5); c.heading = Math.atan2(gx - c.pos.x, gz - c.pos.z); c.v = v; c.vx = Math.sin(c.heading) * v; c.vz = Math.cos(c.heading) * v; c.pos.x += c.vx * dt; c.pos.z += c.vz * dt; for (const q of [c]) q.group.rotation.y = q.heading; } };
  const run = (s, f) => { for (let t = 0; t < s; t += 0.1) { if (f) f(t); drive(0.1); M._t.S.t += 0.1; R._t.tick(0.1); } };
  const said = [], sw = CBZ.speech.say; CBZ.speech.say = (a, t) => { said.push(t); return true; };
  CBZ.nightAmount = 0; CBZ.cityHour(12); put(0, 0); CBZ.player.driving = false; R._t.tick(0.3);
  const L = R.groups; ok(L.length === 3, L.length + " groups: " + L.map((g) => g.id + " " + g.trucks.length + " trucks").join(", "));
  print("    " + [3, 8, 12, 18, 21, 23.8].map((h) => { CBZ.cityHour(h); return h + "h " + L.map((g) => R._t.plan(g)).join("/"); }).join("   ")); CBZ.cityHour(12);
  for (const g of L) {
    const b = g.block; ok(b && M.onRoad(b.x, b.z), g.id + ": its checkpoint is on the road" + (b ? ", " + Math.round(Math.hypot(b.x - g.c.road.x, b.z - g.c.road.z)) + " m from its tracks" : ""));
    if (!b) continue; const st = g.state; g.state = "block"; const Q = g.trucks.map((t) => R._t.slot(g, t.i)); g.state = st;
    // what is left of the road between the trucks for a car 2 m wide that has to weave
    const free = (o, w) => { for (let s = -14; s < 26; s += 0.5) { const k = s < 2 ? 0 : s > 8 ? 1 : (s - 2) / 6, l = o[0] * (1 - k) + o[1] * k, x = b.x + Math.sin(b.h) * s + Math.cos(b.h) * l, z = b.z + Math.cos(b.h) * s - Math.sin(b.h) * l; for (const q of Q) { const dx = x - q.x, dz = z - q.z, lx = dx * Math.cos(q.h) - dz * Math.sin(q.h), lz = dx * Math.sin(q.h) + dz * Math.cos(q.h); if (Math.abs(lx) < 1.02 + w && Math.abs(lz) < 2.93 + w) return false; } } return true; };
    let way = null; for (let a = -4; a <= 4 && !way; a += 0.4) for (let c = -4; c <= 4; c += 0.4) if (free([a, c], 1.1)) { way = [a, c]; break; }
    ok(!!way && !free([1.8, 1.8], 1.0) && !free([-1.8, -1.8], 1.0), g.id + ": neither lane is open straight through, but a car can weave between the trucks" + (way ? " (" + way.map((v) => v.toFixed(1)).join(" to ") + " m)" : ""));
  }
  // you come to the first one by car
  const g = L[0], b = g.block, car = { pos: new THREE.Vector3(), v: 0, vx: 0, vz: 0, heading: 0, group: new THREE.Group() }; P.driving = true; P._vehicle = car; CBZ.game.cash = 2000;
  // (d metres short of it, on the road's own side)
  const come = (d, v) => { const x = b.x - Math.sin(b.h) * d + Math.cos(b.h) * 1.8, z = b.z - Math.cos(b.h) * d - Math.sin(b.h) * 1.8; put(x, z); car.pos.copy(P.pos); car.v = v; car.heading = b.h; car.vx = Math.sin(b.h) * v; car.vz = Math.cos(b.h) * v; };
  const sees = CBZ.brain.sees; CBZ.brain.sees = (o, t, q) => Math.hypot(o.pos.x - t.pos.x, o.pos.z - t.pos.z) < (q.range || 60);
  come(600, 20); run(1); ok(!g.real && g.state === "block", "600 m off it is a number at its checkpoint");
  come(280, 20); run(1); ok(g.real && g.trucks.every((t) => t.car), "at 280 m it is real: " + g.trucks.length + " trucks, " + people + " people"); const n0 = people;
  ok(g.trucks.every((t) => t.mount && t.mount.gunner), "a gunner at each gun"); ok(g.trucks.every((t) => t.crew.filter((p) => !p._npcAttached).length === 2), "two of each crew stand in the road");
  run(8, (t) => come(280 - t * 26, 18)); run(2, () => come(20, 0)); const ask = g.toll && g.toll.ask; ok(g.toll && g.toll.stage === 1, "he stops: " + JSON.stringify(said.slice(-2)));
  const c0 = CBZ.game.cash; ok(R.pay() && CBZ.game.cash === c0 - ask && M.camps.every((c) => c.pass > M._t.S.t), "he pays " + ask + ", and every camp knows it: \"" + said[said.length - 1] + "\"");
  run(5, (t) => come(20 - t * 20, 15)); ok(!g.foe, "and drives on"); come(-900, 20); run(3); ok(!g.real && people === n0 - n0, "gone: the group is a number again, nobody left standing (" + people + ")");
  // back again when the pass is over, and through without stopping
  M._t.S.t += 1300; M._t.S.pass = 0; M.camps.forEach((c) => (c.pass = 0)); g.done = -999; come(280, 20); run(1); run(9, (t) => come(280 - t * 34, 25)); ok(g.state === "hunt" && g.foe === you, "he does not stop: they are after him (" + (M.log.filter((e) => e.what === "hunt").pop() || {}).why + ")");
  const calls = M.log.filter((e) => e.what === "radio"); ok(calls.length >= 1, "and call the others: " + (calls.map((e) => e.to + " from " + e.d + " m").join(", ") || "nobody"));
  const o = L.find((q) => q.state === "cut"); if (o) { const d = Math.hypot(o.cut.x - P.pos.x, o.cut.z - P.pos.z), a = Math.abs(Math.atan2(Math.sin(Math.atan2(o.cut.x - P.pos.x, o.cut.z - P.pos.z) - b.h), Math.cos(Math.atan2(o.cut.x - P.pos.x, o.cut.z - P.pos.z) - b.h))) * 57.3; ok(d > 450 && M.onRoad(o.cut.x, o.cut.z), o.id + " goes to the road " + Math.round(d) + " m on, " + Math.round(a) + " deg off his way"); }
  { const p = P.pos.clone(); run(12, (t) => { put(p.x + Math.sin(b.h) * t * 22, p.z + Math.cos(b.h) * t * 22); car.pos.copy(P.pos); car.v = 22; }); const D = g.trucks.filter((t) => t.car).map((t) => Math.round(Math.hypot(t.car.pos.x - P.pos.x, t.car.pos.z - P.pos.z))); ok(g.state === "hunt" && Math.min(...D) < 120, "twelve seconds at 80 km/h: they are " + D.join(" and ") + " m from him"); ok(g.trucks.some((t) => t.mount && t.mount.held) || g.trucks.every((t) => !t.mount || !t.mount.turret), "the guns are on him (no drawing of the gun here: laid only)"); }
  CBZ.brain.sees = () => false; run(26); ok(g.state === "seek", "nobody has seen him for 24 s: they look where he was"); run(60); ok(g.state !== "hunt" && !g.foe, "and give it up (" + g.state + ")");
  // a crew shot to pieces leaves you a truck
  CBZ.brain.sees = sees; put(b.x + 5000, b.z); run(2); const h = L[1]; h.state = "block"; const hb = h.block; put(hb.x + 60, hb.z); P.driving = false; run(1.5); const t = h.trucks[0], tc = t.car;
  if (tc) { t.crew.forEach((p) => { p.dead = true; p.mem = you; }); run(1); ok(tc._yours && tc.owned && !t.alive && h.c.grudge >= 1, "its crew is dead: the truck is yours, gun and all (" + (tc._gunMount ? tc._gunMount.rounds + " rounds" : "no gun") + "), and the camp remembers (grudge " + h.c.grudge + ")"); ok(h.foe === you, "the other truck fights you"); } else ok(false, "no truck there");
  Object.assign(CBZ, { cityMakeCar: mk, cityPostNpc: pn, cityUnpostNpc: un, cityRouteDrive: rd, carOccupancySeat: seat, carOccupancyClear: clr, cityUnseat: uns, leave }); CBZ.npcLife.attach = mint; CBZ.gunMount.load = ld; CBZ.brain.sees = sees; CBZ.speech.say = sw; CBZ.game.mode = g0; P.driving = false; P._vehicle = null;
}

print("\nWHAT CAN BE DONE TO A CAMP");
{
  const D = CBZ.militantDeeds, c = M.camps[2], p = c.place, P = CBZ.player, you = CBZ.city.playerActor || P, m0 = CBZ.game.mode; CBZ.game.mode = "city"; let day = 20; const dc = CBZ.dayCount; CBZ.dayCount = () => day;
  const put = (q) => { P.pos.set(q.x, p.y, q.z); if (you.pos && you.pos !== P.pos) you.pos.copy(P.pos); }; P.driving = false; c.dead = false; c.up = false; c.men.forEach((m) => { m.alive = true; m.ped = null; }); const run = (s) => { for (let t = 0; t < s; t += 0.1) { M._t.S.t += 0.1; D._t.tick(0.1); } };
  const fm = CBZ.fuelHazards && CBZ.fuelHazards.detonateFuelMassive; let booms = 0; if (CBZ.fuelHazards) CBZ.fuelHazards.detonateFuelMassive = (x, y, z, o) => { booms++; D.blast(x, z, { power: 2.8, radius: 12, byPlayer: o.byPlayer }); };
  put({ x: c.x + 900, z: c.z }); run(0.5); const s0 = D.state(c); ok(s0.money > 0 && s0.rifles === 12 && s0.mast, "it has " + s0.men + " men, $" + s0.money + ", " + s0.rifles + " rifles, " + s0.fuel + " l" + (s0.captive ? ", somebody in the cage" : ""));
  const spots = { money: p.w(0.9, -12.4), stash: p.posts.stash, fuel: p.w(12.2, 8.6), mast: p.w(6.9, -14.6), }; const hit = Object.keys(spots).filter((k) => { put(spots[k]); const t = D._t.near(); return !t || t.k !== k; }); ok(!hit.length, "each thing is under your hand where you can stand" + (hit.length ? ", not " + hit.join(" ") : ""));
  const c1 = (CBZ.game.cash = 100); D.take(c, "money"); ok(CBZ.game.cash === c1 + s0.money && c.grudge >= 1, "the money is yours, and they will remember it");
  put(spots.mast); D.fell(c); run(5); const up = new THREE.Vector3(0, 13, 0).applyQuaternion(p.mast.mesh.quaternion); ok(up.y < 1.2 && !D.state(c).mast, "the mast lies down (its tip " + up.y.toFixed(1) + " m up) and the radio is dead");
  put({ x: c.x + 300, z: c.z }); const men = D.state(c).men; D.blast(p.fuel.x, p.fuel.z, { power: 1, radius: 5 }); run(2); ok(booms === 1 && D.state(c).fuel === 0, "a shell on the drums and the fuel goes up"); ok(D.state(c).men < men, (men - D.state(c).men) + " of " + men + " men die in it");
  const A = p.canvas.geometry.attributes, near = [], farC = []; for (let i = 0; i < A.position.count; i += 9) { const d = Math.hypot(A.position.getX(i) - p.fuel.x, A.position.getZ(i) - p.fuel.z), l = A.color.getX(i); (d < 8 ? near : d > 18 ? farC : []).push(l); } const av = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length); ok(av(near) < av(farC) * 0.5, "the nets by it are black (" + av(near).toFixed(2) + " against " + av(farC).toFixed(2) + ")");
  D.blast(c.x, c.z, { power: 6, radius: 14, byPlayer: false }); run(1); const left = D.state(c).men; ok(left > 0 && left <= 2, "a bomb in the middle leaves " + left + ": the lookout, out on the lip"); p.posts.look.forEach((q) => D.blast(q.x, q.z, { power: 1, radius: 6 })); run(1); ok(c.dead && D.state(c).men === 0, "one more on him and there is nobody left"); const told = c.told; ok(told, "and it is reported");
  put({ x: c.x + 3000, z: c.z }); day = 23; run(1); ok(c.dead, "three days later it is empty"); day = 24; run(1); ok(!c.dead && D.state(c).men > 6, "on the fourth men have come from another hill (" + D.state(c).men + ")");
  let f = 0, n = 0; const ids = M.camps.map((q) => q.id); for (day = 30; day < 330; day++) { n++; let k = 0; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (D.feud(ids[i], ids[j])) k++; if (k === 1) f++; else if (k > 1) f = -999; } ok(f > 60 && f < 140, "two camps quarrel on " + f + " of " + n + " days, never three");
  CBZ.dayCount = dc; CBZ.game.mode = m0; if (CBZ.fuelHazards) CBZ.fuelHazards.detonateFuelMassive = fm;
}

print("\nSTILL SO TOMORROW (the city's own ledger, worldstate.js, through a reload)");
{
  const D = CBZ.militantDeeds, R = CBZ.militantRoad, S = M._t.S, g = CBZ.game, m0 = g.mode, dc = CBZ.dayCount; g.mode = "city"; let day = 30; CBZ.dayCount = () => day; const cl = CBZ.leave; CBZ.leave = null; CBZ.player.pos.set(0, 0, 0); if (CBZ.city.playerActor && CBZ.city.playerActor.pos) CBZ.city.playerActor.pos.set(0, 0, 0);
  const run = (s) => { for (let t = 0; t < s; t += 0.25) { S.t += 0.25; R._t.tick(0.25); D._t.tick(0.25); } }, [a, b, c] = M.camps; M.camps.forEach((k) => { k.up = false; k.foe = null; }); if (CBZ.cityWorldReset) CBZ.cityWorldReset(); run(1);
  ok(M.camps.every((k) => !k.dead && k.men.every((m) => m.alive)) && CBZ.cityWorldEnsure(), "a new life: three whole camps");
  // what you did to them
  const purse = Math.round(b.purse); D.take(b, "money"); D.take(b, "rifle"); D.take(b, "rifle"); D.fell(b); D.burn(b, null, 0.1); run(1); a.men.forEach((m) => { m.alive = false; }); D._t.hurt(a, 0, 0, 0); run(1); c.grudge = 1.75; c.men[4].alive = false; c.group.trucks[1].alive = false; c.group.trucks[1].men = 0; c.group.trucks[0].men = 2; c.group.trucks[0].rounds = 111; D.goods(c).captive = null; D.hold(c); S.pass = S.t + 600; run(5);
  const w = CBZ.cityWorldEnsure(); ok(!!w.kites, "is in the ledger, " + JSON.stringify(w.kites || {}).length + " characters"); const saved = JSON.parse(JSON.stringify(w)), was = JSON.stringify(saved.kites), before = M.camps.map((k) => JSON.stringify(D.state(k))), grp = JSON.stringify(R.groups.map((k) => { const q = R.state(k); return [q.men, q.trucks]; }));
  // two days go by, then the page is loaded again: another object, the calendar at nought, the camps as built
  day = 32; run(4); const old = CBZ.cityWorldEnsure(), txt = JSON.parse(JSON.stringify(old)); day = 0; M._t.buildAll({ root }); g.cityWorld = txt; run(1);
  const A = M.camps[0], B = M.camps[1], C2 = M.camps[2], sb = D.state(B), sc = D.state(C2);
  ok(A.dead && !A.place.fire.lit, "the dead camp is dead, its fire out"); ok(sb.rifles === 10 && sb.fuel === 0 && B.place.scorched, "ten rifles are left in the second, its fuel is gone and the nets are black"); ok(sb.mast || B.place.mast.up === false, "its mast: " + (sb.mast ? "put up again after two days" : "down"));
  ok(sc.grudge > 0.9 && !C2.men[4].alive && sc.captive, "the third still looks for you (" + sc.grudge.toFixed(2) + "), its headman is dead, somebody is in the cage"); const G = C2.group; ok(!G.trucks[1].alive && G.trucks[0].men === 2 && G.trucks[0].rounds === 111, "the truck you took is gone, two men and 111 rounds in the other"); ok(sb.money < purse, "the tent you emptied holds what came in since ($" + sb.money + ", it was $" + purse + ")");
  day = 1; run(1); ok(A.dead, "a day later the first is still empty (three of four days)"); day = 2; run(1); ok(!A.dead && D.state(A).men > 6, "on the fourth day, counted through the reload, men have come (" + D.state(A).men + ")");
  if (CBZ.cityWorldReset) CBZ.cityWorldReset(); run(1); ok(M.camps.every((k) => !k.dead && !k.grudge && k.men.every((m) => m.alive) && D.state(k).rifles === 12), "another life starts with whole camps");
  // a camp nobody has come near (a phone has not built it) and a bomb beside it
  const pl = B.place; B.place = null; D.blast(B.x + 40, B.z, { radius: 6, power: 1 }); ok(!B.dead && B.men.some((m) => m.alive), "a bomb 40 m from a camp that is not built yet does not wipe it out"); B.place = pl;
  CBZ.dayCount = dc; g.mode = m0; CBZ.leave = cl;
}

if (shots) {
  const c = M.camps[+arg("camp", 0)], p = c.place;
  // the sand round it, on the game's own lattice spacing
  const n7 = 100, ox = Math.round(c.x / 7), oz = Math.round(c.z / 7), g = new THREE.PlaneGeometry(n7 * 7, n7 * 7, n7, n7); g.rotateX(-Math.PI / 2); const A = g.attributes.position; for (let i = 0; i < A.count; i++) A.setY(i, H(ox * 7 + A.getX(i), oz * 7 + A.getZ(i))); g.computeVertexNormals();
  const sand = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xcaa86e })); sand.position.set(ox * 7, 0, oz * 7); root.add(sand); root.updateMatrixWorld(true);
  const w = (lx, y, lz) => { const q = p.w(lx, lz); return [q.x, H(q.x, q.z) + y, q.z]; }, at = (n, eye, to, fov) => shoot({ CBZ, THREE }, { scene: CBZ.scene, eye, at: to, fov: fov || 65, w: 1280, h: 720, far: 700, file: shots + "/" + n + ".png" });
  const VIEWS = {
    above: () => at("above", w(22, 24, 36), w(0, 0, -1)), gate: () => at("gate", w(1.5, 1.7, 34), w(0, 1.6, 0)), fire: () => at("fire", w(5.5, 1.7, 7.5), w(-3, 1.1, -6)),
    radio: () => at("radio", w(0.5, 1.7, -5.5), w(4.6, 1.9, -15)), fuel: () => at("fuel", w(5, 1.7, 5), w(12.5, 0.7, 11)), cage: () => at("cage", w(-3.5, 1.7, -8.5), w(-7.6, 1, -15)),
    bench: () => at("bench", w(-4.6, 1.7, 3.6), w(-8, 1.0, 9.6), 60), tent: () => at("tent", w(-8.5, 1.6, 2.6), w(-14, 1.0, 3.5), 60), arms: () => at("arms", w(4.4, 1.7, -5.6), w(9.2, 0.7, -10.8), 60), bays: () => at("bays", w(1.2, 1.7, 5.5), w(-7.5, 1.6, 14), 70),
    road: () => { const q = p.sign, a = p.path[p.path.length - 1], dx = a.x - q.x, dz = a.z - q.z, L = Math.hypot(dx, dz); at("road", [q.x - dx / L * 16 + dz / L * 4, H(q.x, q.z) + 1.7, q.z - dz / L * 16 - dx / L * 4], [q.x + dx * 0.6, H(q.x, q.z) + 0.6, q.z + dz * 0.6]); },
    tracks: () => { const n = p.path.length, a = p.path[n - 3], b = p.path[Math.max(0, n - 14)]; at("tracks", [a.x + 1.5, H(a.x, a.z) + 2.2, a.z], [b.x, H(b.x, b.z), b.z]); },
    crest: () => { const t = p.face + 0.5, x = c.x + Math.sin(t) * 105, z = c.z + Math.cos(t) * 105; at("crest", [x, H(x, z) + 1.7, z], [c.x, 2, c.z], 40); },
  };
  if (arg("only")) for (const k of arg("only").split(",")) VIEWS[k](); else for (const k in VIEWS) VIEWS[k]();
  print("\npictures in " + shots);
}
print("\n" + pass + " ok, " + fail + " failed"); process.exit(fail ? 1 : 0);
