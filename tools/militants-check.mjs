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
  const inCover = p.posts.cover.filter((q) => !got(q, 0.3)).length;
  ok(p.posts.cover.length >= c.men.length && !inCover, c.id + ": " + p.posts.cover.length + " places behind the bags for " + c.men.length + " men, " + inCover + " of them blocked");
  const rect = (q, yaw, hw, hl) => { for (let a = -1; a <= 1; a += 0.25) for (let b = -1; b <= 1; b += 0.2) { const lx = a * hw, lz = b * hl, x = q.x + lx * Math.cos(yaw) + lz * Math.sin(yaw), z = q.z - lx * Math.sin(yaw) + lz * Math.cos(yaw); if (solidAt(x, z, 0.02)) return false; } return true; };
  ok(p.bays.every((b) => rect(b, b.face, 1.05, 2.7)), c.id + ": a pickup fits in each of the " + p.bays.length + " bays");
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
  // a car on the crest, 200 m out along the track or beside it
  let crest = null; for (let r = 90; r < 240 && !crest; r += 6) for (let a = -8; a <= 8; a++) { const t = p.face + a * 0.09, x = c.x + Math.sin(t) * r, z = c.z + Math.cos(t) * r; if (!M._t.duneBetween(gate.pos.x, gate.pos.y + 1.6, gate.pos.z, x, H(x, z) + 1.2, z) && !M.onRoad(x, z) && r > 130) { crest = [x, z, r]; break; } }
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
