// tools/air-horizon-check.mjs — plain node, no browser: THE AIR FROM A HEIGHT.
//
// Owner, iPhone, from the B-2 at ALT 614 and ALT 1286: the picture is "mostly flat
// white". The scene fog is by view depth and the aerial melt (core/renderer.js) takes
// everything in the last 23% of the fog slab to fog colour once the eye is up, so a fog
// that ends at a fixed distance is a ceiling on the eye. A phone's ended at 1800 m.
// core/sight.js now gives the air its own end (`horizon`, a number of eye-heights out)
// and leaves what a device stands as itself (`far`, `reach`, `build`) where it was.
//
// This runs the game's own core/sight.js (the real file, in a vm, on a stub camera) and
// the radial fog path at the lens edges. It retains the original axial
// measurements as a reference so the historical B-2 probe stays comparable.
//   1. the port is the game's: every modelled GLSL line is still in core/renderer.js,
//      city/mode.js hands `horizon` to the fog, and only far forms read it;
//   2. CBZ.CONFIG.AIR_HORIZON = false is the rule this replaced, re-stated here, to the
//      last field, on phone, tablet and desktop, flying and standing;
//   3. on a phone the flag moves the AIR only: far, reach, detail and build (1100 m
//      airborne: the memory rule) are identical with it on and off at every height;
//   4. the phone's horizon is 8 eye-heights, never nearer than the 1800 m it had (so
//      nothing changes below 225 m) nor past the sea's rim; continuous, never falling;
//      a desktop or tablet is untouched to 2200 m and never nearer than 5 heights above;
//   5. the seam law: the camera's far plane is 900 m past the air's end, the air ends
//      inside the sea's disc at the lens's corner, and at the end of the air the fog
//      factor is what it was (the horizon is as closed as before, on a smooth ramp);
//   6. THE PICTURE: under the new rule the nearest ground in the frame carries no scene
//      fog at any height to 13 km (phone, level camera or lower), where the old rule
//      had it melting from 917 m and fog colour from 1118 m; at the two probe views the
//      share of the ground that is fog colour falls from 40% / 84% to 14%, the band
//      under the horizon that is the sky's colour on every device; and the dome the
//      probe saw under the horizon with the fog pushed away (21%) was the 7 km far
//      plane, which now only ever cuts ground that is already the sky's colour;
//   7. a desktop above 2200 m is never more fogged than it was, and keeps its nearest
//      ground to 9 km where the 11 km law lost it at 6350 m.
// It prints the table the numbers come from: fog factor at the ground under the nose
// (the nearest ground in the frame) and 1, 2 and 4 km ahead, old rule against new.
//   nice -n 10 node tools/air-horizon-check.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ROOT = new URL("../", import.meta.url).pathname;
const read = (f) => readFileSync(ROOT + f, "utf8");

let fails = 0, checks = 0;
function ok(cond, msg) { checks++; if (!cond) { fails++; console.log("FAIL  " + msg); } }
const near = (a, b, eps) => Math.abs(a - b) <= (eps == null ? 1e-9 : eps);

/* ---- 1. the sources this file models ------------------------------------------- */
const SRC = {
  sight: read("src/core/sight.js"), renderer: read("src/core/renderer.js"), mode: read("src/city/mode.js"),
  metro: read("src/city/metro.js"), treelod: read("src/world/treelod.js"), water: read("src/world/water_spec.js"),
  farcull: read("src/core/farcull.js"), stream: read("src/core/citystream.js"), bake: read("src/core/bakecache.js"),
};
const has = (src, text, what) => ok(SRC[src].indexOf(text) >= 0, what + " (" + src + " no longer has: " + text + ")");
// the fog fragment law, line for line (installFog)
has("renderer", "float cbzFogFactor = smoothstep( fogNear, fogFar, cbzFogD );", "the base fog is a smoothstep on scaled depth");
has("renderer", '"  float cbzHazeY = 0.5 * ( cbzFogY + " + CAM_Y + " );"', "the height fog reads the mean of eye and fragment height");
has("renderer", '" * exp( - max( cbzHazeY, 0.0 ) / " + glslF(H, 2) + " );"', "the height fog is an exponential in that height");
has("renderer", 'body.push("  cbzFogFactor *= cbzHaze;");', "the height fog multiplies the factor");
has("renderer", "float cbzMelt = smoothstep( mix( fogNear, fogFar, 0.5 ), fogFar, cbzFogLen );", "the melt runs on radial distance over the slab's second half");
has("renderer", "cbzFogLen = cbzFogRaw > 1e-3 ? length( cbzFogV ) : cbzFogRaw", "the path is the full eye-to-surface distance");
has("renderer", "float cbzAir = cbzFogU.w;", "the eye height reaches the fragment");
has("renderer", "1 - Math.exp(-Math.max(camY, 0) / (2 * fogHeightH))", "the eye height factor is calculated on the CPU");
has("renderer", "cbzFogFactor = mix( cbzFogFactor, 1.0, cbzAir * cbzMelt * ( 1.0 - cbzTailOn ) );", "the melt lifts the factor");
has("renderer", "if (CBZ.CONFIG.RENDER_FOG_FLOOR == null) CBZ.CONFIG.RENDER_FOG_FLOOR = 0.30;", "the height fog's floor");
has("renderer", "const H = Math.max(1, +CBZ.CONFIG.RENDER_FOG_HEIGHT || 110);", "the height fog's scale height");
const FLOOR = 0.30, HH = 110;
// who reads the air's end, and who must not
has("mode", "CBZ.scene.fog.near = SG.near; CBZ.scene.fog.far = SG.horizon;", "the scene fog closes at the horizon");
has("metro", "(SG.horizonReach || SG.reach) + 60", "the built world's far copies reach the horizon");
has("treelod", "const seen = SG.horizonReach || SG.reach;", "the tree impostors reach the horizon");
// Terrain uses a configuration allowlist now. Visibility extends to
// the horizon but resident detail and streaming retain independent caps.
const groundCfg = /const GROUND_CFG = (\/.*?\/);/.exec(SRC.bake);
ok(groundCfg && !vm.runInNewContext(groundCfg[1]).test("AIR_HORIZON"), "changing the horizon cannot invalidate the terrain bake");
has("farcull", "Math.max(SG.far + 30, R0)", "the detailed ring stays on far");
has("farcull", "end: SG.horizon + 30", "far forms remain to the horizon");
has("stream", "const cap = SG.build > 0 ? SG.build : raw;", "the streamer caps work at the build radius");
has("stream", "(SG.horizonReach || SG.reach) + 60", "visibility reaches the same far forms as the metro");
has("sight", "S.build = S.airborne ? (isPhone ? Math.min(S.reach, 1100) : Math.min(S.reach, 1500)) : S.far * k + 40;", "the phone's build rule is the line it was");
// the sea's disc, from the file that draws it
const seaM = /const OUTER_R = (\d+);\s*\n\s*CBZ\.SEA_DISC_R = OUTER_R;/.exec(SRC.water);
ok(!!seaM, "world/water_spec.js publishes the sea disc's radius as CBZ.SEA_DISC_R");
const SEA_R = seaM ? +seaM[1] : 32000;

/* ---- the game's sight.js on a stub eye ------------------------------------------ */
// the three devices: quality tier 0 on the phone (fog 480, cull 260: read from the live
// phone world, whose flight lens is 66 deg at 0.462), the top tier elsewhere
const DEV = {
  phone:   { cls: "phone",   mobile: true,  fog: 480,  cull: 260, fov: 66, aspect: 0.462 },
  tablet:  { cls: "tablet",  mobile: true,  fog: 920,  cull: 420, fov: 62, aspect: 4 / 3 },
  desktop: { cls: "desktop", mobile: false, fog: 1650, cull: 520, fov: 62, aspect: 16 / 9 },
};
function lens(dev) {
  const tv = Math.tan(dev.fov * Math.PI / 360), th = tv * dev.aspect;
  return { tv, th, k: Math.sqrt(1 + tv * tv + th * th) };
}
function world(dev) {
  // no wall time: the one clock sight.js reads is pinned
  const ctx = vm.createContext({ console, Math, performance: { now: () => 0 }, Date: { now: () => 0 } });
  ctx.window = ctx.self = ctx;
  const cam = { position: { x: 0, y: 0, z: 0 }, fov: dev.fov, aspect: dev.aspect, isPerspectiveCamera: true };
  const P = { pos: { x: 0, y: 0, z: 0 }, grounded: true, vy: 0, _aircraft: null };
  const CBZ = ctx.CBZ = { CONFIG: {}, camera: cam, player: P, deviceClass: dev.cls, isMobileDevice: dev.mobile,
    cityFogFar: dev.fog, cityCullRadius: dev.cull, SEA_DISC_R: SEA_R };
  vm.runInContext(SRC.sight, ctx, { filename: "src/core/sight.js" });
  return function sight(h, flag, flying) {
    if (flag === undefined) delete CBZ.CONFIG.AIR_HORIZON; else CBZ.CONFIG.AIR_HORIZON = flag;
    cam.position.y = h; P.pos.y = flying ? h : 0;
    P.grounded = !flying; P._aircraft = flying ? {} : null;
    if (!flying) cam.position.y = Math.min(h, 12);          // a boom camera over a body on the ground
    const S = CBZ.sight();
    return { far: S.far, horizon: S.horizon, near: S.near, detail: S.detail, reach: S.reach,
      horizonReach: S.horizonReach, build: S.build, camFar: S.camFar, airborne: S.airborne };
  };
}
const SIGHT = { phone: world(DEV.phone), tablet: world(DEV.tablet), desktop: world(DEV.desktop) };

/* ---- 2. the rule this replaced, re-stated ---------------------------------------- */
function airFar(eyeY) { const t = Math.max(0, Math.min(1, (eyeY - 60) / 700)); return 4200 + 6800 * t * t * (3 - 2 * t); }
function oldSight(dev, h, flying) {
  const g = dev.fog, k = lens(dev).k, phone = dev.cls === "phone", ey = flying ? h : Math.min(h, 12);
  const air = flying && h > 24;
  const far = air ? Math.max(g, phone ? Math.min(1800, airFar(h)) : airFar(h)) : g;
  const reach = far * k + Math.max(0, ey) * 2;
  const build = dev.mobile ? (air ? Math.min(reach, phone ? 1100 : 1500) : far * k + 40)
    : (air ? Math.min(reach, 1650) : Math.min(reach, far * k + 140));
  return { far, horizon: far, near: Math.max(140, Math.round(far * 0.54)), detail: Math.min(g, dev.cull) + 36, reach,
    horizonReach: reach, build, camFar: air ? Math.max(7000, far + 900) : Math.max(1400, far + 180), airborne: air };
}
const HEIGHTS = [];
for (let h = 0; h <= 3000; h += 1) HEIGHTS.push(h);
for (let h = 3050; h <= 30000; h += 50) HEIGHTS.push(h);
const FIELDS = ["far", "horizon", "near", "detail", "reach", "horizonReach", "build", "camFar", "airborne"];
for (const name of Object.keys(DEV)) {
  const dev = DEV[name];
  let offBad = 0, groundBad = 0;
  for (const h of HEIGHTS) for (const flying of [true, false]) {
    const want = oldSight(dev, h, flying);
    for (const off of [false, 0, "0"]) {
      const got = SIGHT[name](h, off, flying);
      for (const f of FIELDS) if (!(got[f] === want[f] || near(got[f], want[f], 1e-6))) offBad++;
    }
    if (!flying) {                                        // 4c. on the ground the flag is nothing
      const on = SIGHT[name](h, undefined, false);
      for (const f of FIELDS) if (!(on[f] === want[f] || near(on[f], want[f], 1e-6))) groundBad++;
    }
  }
  ok(offBad === 0, name + ": AIR_HORIZON off (false, 0, \"0\") is the old rule in every field at every height (" + offBad + " differ)");
  ok(groundBad === 0, name + ": on the ground the new rule changes nothing (" + groundBad + " differ)");
}

/* ---- 3 and 4. what the flag moves --------------------------------------------------- */
{
  const dev = DEV.phone, k = lens(dev).k, cap = SEA_R / k;
  let thingsBad = 0, buildBad = 0, lawBad = 0, fall = 0, jump = 0, prev = 0;
  for (const h of HEIGHTS) {
    if (h <= 24) continue;                                 // airborne from 24 m
    const on = SIGHT.phone(h, undefined, true), off = SIGHT.phone(h, false, true);
    for (const f of ["far", "reach", "detail", "build", "airborne"]) if (on[f] !== off[f]) thingsBad++;
    if (on.build !== 1100 || on.far !== 1800) buildBad++;
    const want = Math.max(1800, Math.min(Math.max(11000, cap), 8 * h));
    if (!near(on.horizon, want, 1e-6)) lawBad++;
    if (on.horizon < prev - 1e-9) fall++;
    if (prev && h <= 3000 && on.horizon - prev > 16) jump++;          // metres of air per metre climbed
    prev = on.horizon;
  }
  ok(thingsBad === 0, "phone: far, reach, detail and build are the same with the flag on and off at every height (" + thingsBad + " differ)");
  ok(buildBad === 0, "phone: airborne build is 1100 m and far 1800 m at every height (" + buildBad + " differ)");
  ok(lawBad === 0, "phone: the horizon is 8 heights, never nearer than 1800 m (to 225 m) nor past the sea's rim, " + Math.round(cap) + " m (from 3253 m) (" + lawBad + " differ)");
  ok(fall === 0 && jump === 0, "phone: the horizon never falls as the eye climbs and never jumps (" + fall + " falls, " + jump + " jumps)");
  // the flag's number is the phone's heights, live
  ok(near(SIGHT.phone(614, 5, true).horizon, 3070) && near(SIGHT.phone(614, 12, true).horizon, 7368) &&
     near(SIGHT.phone(614, true, true).horizon, 4912) && near(SIGHT.phone(614, "12", true).horizon, 7368),
     "phone: AIR_HORIZON = 5 / 12 / true / \"12\" set the heights (3070 / 7368 / 4912 / 7368 m at 614 m)");
}
for (const name of ["tablet", "desktop"]) {
  const dev = DEV[name], cap = Math.max(11000, SEA_R / lens(dev).k);
  let lowBad = 0, highBad = 0;
  for (const h of HEIGHTS) {
    if (h <= 24) continue;
    const on = SIGHT[name](h, undefined, true), off = SIGHT[name](h, false, true);
    if (h <= 2200) { for (const f of FIELDS) if (on[f] !== off[f]) lowBad++; }
    else if (!near(on.horizon, Math.min(cap, 5 * h), 1e-6) || on.far !== on.horizon || on.horizon < off.horizon) highBad++;
  }
  ok(lowBad === 0, name + ": identical with the flag on and off up to 2200 m of height (" + lowBad + " fields differ)");
  ok(highBad === 0, name + ": above 2200 m the one number is min(sea disc / k, 5 heights), never nearer than before (" + highBad + " differ)");
}

/* ---- 5. the seam ------------------------------------------------------------------ */
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// the fragment law: `scale` is the surface's own vFogDepth scale (terrainFogScale: 0.08
// the country plate, 0.10 roads / far city / streets, 1 a thing that has none)
function fogAt(S, camY, depth, scale, fragY) {
  let f = smooth(S.near, S.horizon, depth * scale);
  f *= FLOOR + (1 - FLOOR) * Math.exp(-Math.max(0.5 * ((fragY || 0) + camY), 0) / HH);
  const melt = smooth(S.near + (S.horizon - S.near) * 0.5, S.horizon, depth);
  const air = 1 - Math.exp(-Math.max(camY, 0) / (2 * HH));
  return f + (1 - f) * air * melt;
}
for (const name of Object.keys(DEV)) {
  const k = lens(DEV[name]).k;
  let planeBad = 0, nearBad = 0, seaBad = 0, endBad = 0, reachBad = 0, skyBad = 0;
  for (const h of HEIGHTS) {
    if (h <= 24) continue;
    const on = SIGHT[name](h, undefined, true), off = SIGHT[name](h, false, true);
    if (on.camFar < on.horizon + 900) planeBad++;
    if (on.near !== Math.max(140, Math.round(on.horizon * 0.54))) nearBad++;
    if (on.horizon > 11000 && on.horizon > SEA_R / k + 1e-6) seaBad++;
    if (!near(on.horizonReach, on.reach + (on.horizon - on.far) * k, 1e-6) || on.horizonReach < on.reach) reachBad++;
    // at the air's end and past it: what the old end was at this height, on both kinds of surface
    for (const scale of [0.08, 1]) {
      const a = fogAt(on, h, on.horizon, scale), b = fogAt(off, h, off.horizon, scale);
      if (!near(a, b, 1e-9) || !near(fogAt(on, h, on.horizon * 3, scale), a, 1e-9)) endBad++;
      if (h >= 1014 && a < 0.99) skyBad++;
    }
  }
  ok(planeBad === 0, name + ": the camera's far plane is at least 900 m past the air's end (" + planeBad + " short)");
  ok(nearBad === 0, name + ": the fog starts at 54% of its end (" + nearBad + " differ)");
  ok(seaBad === 0, name + ": the air ends inside the sea's disc at the lens's corner, " + Math.round(SEA_R / k) + " m (" + seaBad + " past it)");
  ok(reachBad === 0, name + ": horizonReach is reach plus the extra air through the lens's corner (" + reachBad + " differ)");
  ok(endBad === 0, name + ": at the air's end the fog factor is what it was at the old end, and holds past it (" + endBad + " differ)");
  ok(skyBad === 0, name + ": from 1014 m of height the air's end is fog colour to 1% (" + skyBad + " short)");
}

/* ---- 6. the picture ----------------------------------------------------------------- */
// flat ground at y = 0, the eye h above it, the lens pitched `pitch` degrees below level.
// In the original axial probe a row at tangent t below the lens meets the ground
// at view depth h / (sin p + t cos p), the same across the whole row.
function rowDepth(h, p, t) { const q = Math.sin(p) + t * Math.cos(p); return q > 1e-9 ? h / q : Infinity; }
function aheadDepth(h, p, d) { return d * Math.cos(p) + h * Math.sin(p); }           // ground d metres ahead of the eye's foot
function aheadSeen(h, p, d, tv) { const z = aheadDepth(h, p, d); return z > 0 && Math.abs((h * Math.cos(p) - d * Math.sin(p)) / z) <= tv; }
// share of the ground's screen rows that are fog colour (factor >= 0.9: nine tenths gone), and the rows the ramp takes
function ground(S, h, pitchDeg, tv, rows) {
  const p = pitchDeg * Math.PI / 180;
  let below = 0, white = 0, ramp = 0, step = 0, last = null, back = 0;
  for (let i = 0; i < rows; i++) {
    const t = tv * (1 - 2 * (i + 0.5) / rows);              // bottom row first
    const z = rowDepth(h, p, t);
    if (!isFinite(z)) break;
    const f = fogAt(S, h, z, 0.08);
    below++;
    if (f >= 0.9) white++; else if (f > 0.05) ramp++;
    if (last != null) { step = Math.max(step, f - last); if (f < last - 1e-12) back++; }
    last = f;
  }
  return { below, white: below ? white / below : 0, ramp, step, back };
}
const SCREEN_ROWS = 1055;                                    // the probe shots' height
const TV = lens(DEV.phone).tv;
// Project the same flight views through the current radial shader.
// The nearest ground stays clear across the width of the phone. The
// left and right sides of the skyline meet the fog at the same range.
for (const h of [614,1286,2400]) {
  const S = SIGHT.phone(h,undefined,true), pitch = 16.04 * Math.PI / 180;
  const range = (x,t) => rowDepth(h,pitch,t) * Math.hypot(1,x,t);
  const edge = lens(DEV.phone).th;
  for (const x of [-edge,0,edge]) {
    ok(fogAt(S,h,range(x,TV),.08) < .01, "near ground carries no horizon fade");
    ok(fogAt(S,h,range(x,-Math.tan(pitch)+.001),.08) > .9, "ground at the skyline meets the air");
  }
  const z = rowDepth(h,pitch,TV);
  ok(range(edge,TV) > z && near(range(edge,TV),range(-edge,TV)), "radial reach is symmetric and exceeds axial depth at both corners");
}
const fx = (v) => (v >= 0.995 ? "1.00" : v.toFixed(2));
console.log("PHONE, AIRBORNE: what the eye is given (m)");
console.log("  alt      far  build  reach | old horizon  fog from | new horizon  fog from  camFar  horizonReach");
for (const h of [60, 150, 225, 300, 614, 1000, 1286, 1375, 1750, 2200, 3000, 6000, 12000]) {
  const on = SIGHT.phone(h, undefined, true), off = SIGHT.phone(h, false, true);
  console.log("  " + String(h).padStart(5) + String(on.far).padStart(7) + String(Math.round(on.build)).padStart(7) + String(Math.round(on.reach)).padStart(7) +
    " | " + String(Math.round(off.horizon)).padStart(11) + String(off.near).padStart(10) +
    " | " + String(Math.round(on.horizon)).padStart(11) + String(on.near).padStart(10) + String(Math.round(on.camFar)).padStart(8) + String(Math.round(on.horizonReach)).padStart(14));
}
console.log("");
console.log("PHONE: scene fog factor on the ground (0 = clear, 1 = fog colour). nose = the nearest ground in the");
console.log("frame; 1 / 2 / 4 km = ground that far ahead of the point under the eye (^ = outside the frame at that");
console.log("pitch); white = share of the ground's screen rows nine tenths fog colour or more. Ground is the plate (fog");
console.log("scale 0.08); 'thing' is a surface with no scale of its own, the worst case.");
console.log("   alt pitch | OLD nose   1km   2km   4km  white | NEW nose   1km   2km   4km  white | NEW thing: nose  4km");
const TABLE_ALT = [150, 300, 614, 1000, 1286, 1750, 2500, 5000, 10000], TABLE_PITCH = [0, 16, 40];
for (const h of TABLE_ALT) for (const pd of TABLE_PITCH) {
  const p = pd * Math.PI / 180, on = SIGHT.phone(h, undefined, true), off = SIGHT.phone(h, false, true);
  const cell = (S, scale, d) => {
    const z = d == null ? rowDepth(h, p, TV) : aheadDepth(h, p, d);
    return (fx(fogAt(S, h, z, scale)) + (d != null && !aheadSeen(h, p, d, TV) ? "^" : " ")).padStart(6);
  };
  const row = (S) => cell(S, 0.08, null) + cell(S, 0.08, 1000) + cell(S, 0.08, 2000) + cell(S, 0.08, 4000) +
    (Math.round(ground(S, h, pd, TV, SCREEN_ROWS).white * 100) + "%").padStart(6);
  console.log(String(h).padStart(6) + String(pd).padStart(6) + " |    " + row(off) + " |    " + row(on) + " |      " + cell(on, 1, null) + cell(on, 1, 4000));
}
console.log("");

// 6a. the nearest ground in the frame is clear under the new rule, wherever the lens is level or lower
{
  let newBad = 0, thingBad = 0, oldGone = 0, firstMelt = 0, firstGone = 0;
  for (const h of HEIGHTS) {
    if (h <= 24 || h > 13000) continue;
    const on = SIGHT.phone(h, undefined, true), off = SIGHT.phone(h, false, true);
    for (let pd = 0; pd <= 80; pd += 4) {
      const z = rowDepth(h, pd * Math.PI / 180, TV);
      if (fogAt(on, h, z, 0.08) > 1e-9) newBad++;
      if (h <= 9000 && fogAt(on, h, z, 1) > 1e-9) thingBad++;
    }
    const lvl = fogAt(off, h, rowDepth(h, 0, TV), 0.08);
    if (lvl > 0.01 && !firstMelt) firstMelt = h;
    if (lvl >= 0.9) { oldGone++; if (!firstGone) firstGone = h; }
  }
  ok(newBad === 0, "phone, new rule: the nearest ground in the frame carries no scene fog at any height to 13 km, any pitch from level to 80 deg down (" + newBad + " fogged)");
  ok(thingBad === 0, "phone, new rule: nor does an unscaled surface there, to 9 km of height (" + thingBad + " fogged)");
  ok(firstMelt > 850 && firstMelt < 950 && firstGone > 1050 && firstGone < 1170 && oldGone > 0,
    "phone, old rule: a level camera's nearest ground starts melting at " + firstMelt + " m of height and is fog colour from " + firstGone + " m");
  console.log("old rule, level camera: the nearest ground in the frame starts melting at " + firstMelt + " m and is fog colour from " + firstGone + " m of height");
}
// 6b. ahead of the aircraft: 1, 2 and 4 km of ground are clear wherever they are in the frame, from the height
// at which the new horizon has passed them by the melt's start (4 km: 0.77 x 8 h >= depth)
{
  let bad = 0, n = 0, oldWhite = 0;
  for (const h of [300, 400, 614, 800, 1000, 1286, 1750, 2500, 4000, 8000]) for (const pd of [0, 8, 16, 24, 32, 40]) for (const d of [1000, 2000, 4000]) {
    const p = pd * Math.PI / 180;
    if (!aheadSeen(h, p, d, TV)) continue;
    const on = SIGHT.phone(h, undefined, true), off = SIGHT.phone(h, false, true), z = aheadDepth(h, p, d);
    if (z > 0.77 * on.horizon) continue;                    // inside the horizon's own fade: the sky is meant to take it
    n++;
    if (fogAt(on, h, z, 0.08) > 1e-9) bad++;
    if (fogAt(off, h, z, 0.08) >= 0.9) oldWhite++;
  }
  ok(n >= 60 && bad === 0, "phone, new rule: ground 1, 2 and 4 km ahead is clear wherever it is in the frame short of the horizon's fade (" + bad + " of " + n + " fogged)");
  ok(oldWhite >= 30, "phone, old rule: " + oldWhite + " of those " + n + " points were fog colour");
  console.log("ground 1 / 2 / 4 km ahead, in frame, short of the new horizon's fade: " + n + " points; fog colour under the old rule " + oldWhite + ", fogged at all under the new " + bad);
}
// 6c. the two probe views (iphone-b2-perf/probe: eye 629 m and 1301 m, the horizon on row 761 of 1055: 16.04 deg down)
{
  const out = [];
  for (const h of [629, 1301]) {
    // every other device's law at this height, through the same lens: the fade the game already had
    const law = { near: Math.max(140, Math.round(airFar(h) * 0.54)), horizon: airFar(h) };
    const on = ground(SIGHT.phone(h, undefined, true), h, 16.04, TV, SCREEN_ROWS), off = ground(SIGHT.phone(h, false, true), h, 16.04, TV, SCREEN_ROWS),
      ref = ground(law, h, 16.04, TV, SCREEN_ROWS);
    out.push({ h, on, off, ref });
    console.log("probe view, eye " + h + " m, 16 deg down: ground rows at fog colour " + (off.white * 100).toFixed(1) + "% old, " + (on.white * 100).toFixed(1) +
      "% new; the new fade takes " + on.ramp + " of " + on.below + " ground rows, steepest row step " + on.step.toFixed(3) +
      " (the 11 km law through this lens: " + ref.ramp + " rows, " + ref.step.toFixed(3) + ")");
  }
  ok(out[0].off.white > 0.36 && out[0].off.white < 0.44 && out[1].off.white > 0.78 && out[1].off.white < 0.86,
    "probe views, old rule: 40% and 84% of the ground's rows are fog colour (the shots measured 32% and 63% of the frame under the horizon, the aircraft covering part)");
  ok(out[0].on.white < 0.16 && out[1].on.white < 0.16 && near(out[0].on.white, out[1].on.white, 0.01),
    "probe views, new rule: under 16% at both heights, the same picture at each");
  ok(out.every((o) => o.on.back === 0 && o.on.ramp >= 20 && o.on.ramp >= o.ref.ramp && o.on.step <= o.ref.step + 1e-9),
    "probe views, new rule: the fog only rises toward the horizon, over 20 rows or more, as many and no steeper per row than the fade every other device has there");
}

// 6d. the world's end. With the fog pushed away the probe saw the dome in 21% of the frame under the horizon at
// 1301 m: that was the camera's far plane (7000 m on a phone then) cutting ground that was not yet fog colour.
// The plane now stands 900 m past the air's end, so every row it cuts is already the sky's colour: no skirt needed.
{
  const p = 16.04 * Math.PI / 180;
  const cutShare = (h, plane, S) => {
    let below = 0, cut = 0, bare = 0;
    for (let i = 0; i < SCREEN_ROWS; i++) {
      const z = rowDepth(h, p, TV * (1 - 2 * (i + 0.5) / SCREEN_ROWS));
      if (!isFinite(z)) break;
      below++;
      if (z > plane) { cut++; if (S && fogAt(S, h, z, 0.08) < 0.99) bare++; }
    }
    return { share: cut / below, bare };
  };
  const probe = cutShare(1301, 7000, null);
  ok(near(probe.share, 0.21, 0.015), "the probe's 21% of sky under the horizon at 1301 m is a 7000 m far plane (model: " + (probe.share * 100).toFixed(1) + "%)");
  let bare = 0;
  for (const h of [1014, 1301, 1750, 2500, 5000, 10000]) { const S = SIGHT.phone(h, undefined, true); bare += cutShare(h, S.camFar, S).bare; }
  ok(bare === 0, "phone, new rule: from 1014 m up every ground row the far plane cuts is fog colour to 1% (" + bare + " are not)");
  console.log("the world's end: the probe's 21% of dome under the horizon at 1301 m is the old 7000 m far plane (model " + (probe.share * 100).toFixed(1) + "%); rows the new plane cuts short of fog colour: " + bare);
}

/* ---- 7. a desktop above 2200 m ------------------------------------------------------ */
{
  const tv = lens(DEV.desktop).tv;
  let newBad = 0, worse = 0, firstMelt = 0, firstGone = 0;
  for (const h of HEIGHTS) {
    if (h <= 2200 || h > 9000) continue;
    const on = SIGHT.desktop(h, undefined, true), off = SIGHT.desktop(h, false, true);
    for (let pd = 0; pd <= 80; pd += 8) {
      const z = rowDepth(h, pd * Math.PI / 180, tv);
      if (fogAt(on, h, z, 0.08) > 1e-9) newBad++;
      for (const zz of [z, z * 2, z * 4]) if (fogAt(on, h, zz, 0.08) > fogAt(off, h, zz, 0.08) + 1e-12 || fogAt(on, h, zz, 1) > fogAt(off, h, zz, 1) + 1e-12) worse++;
    }
    const lvl = fogAt(off, h, rowDepth(h, 0, tv), 0.08);
    if (lvl > 0.01 && !firstMelt) firstMelt = h;
    if (lvl >= 0.9 && !firstGone) firstGone = h;
  }
  ok(newBad === 0 && worse === 0, "desktop, new rule: above 2200 m nothing is more fogged than it was, and the nearest ground in the frame is clear to 9 km of height (" + newBad + " fogged, " + worse + " worse)");
  ok(firstMelt > 4800 && firstMelt < 5400 && firstGone > 6000 && firstGone < 6800, "desktop, old rule: a level camera's nearest ground starts melting at " + firstMelt + " m of height and is fog colour from " + firstGone + " m");
  console.log("");
  console.log("DESKTOP (62 deg, 16:9), level camera: unchanged to 2200 m; above it the 11 km law was the same ceiling");
  console.log("(old rule: the nearest ground in the frame starts melting at " + firstMelt + " m and is fog colour from " + firstGone + " m of height)");
  console.log("   alt | old far  nose  white | new far  nose  white");
  for (const h of [1286, 2200, 3000, 5000, 6500, 9000]) {
    const on = SIGHT.desktop(h, undefined, true), off = SIGHT.desktop(h, false, true);
    const c = (S) => String(Math.round(S.horizon)).padStart(8) + fx(fogAt(S, h, rowDepth(h, 0, tv), 0.08)).padStart(6) + (Math.round(ground(S, h, 0, tv, 1080).white * 100) + "%").padStart(7);
    console.log(String(h).padStart(6) + " |" + c(off) + " |" + c(on));
  }
}

console.log("");
console.log(fails ? fails + " of " + checks + " checks FAILED" : "air-horizon-check: all " + checks + " checks hold");
process.exit(fails ? 1 : 0);
