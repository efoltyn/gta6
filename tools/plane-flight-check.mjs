// node tools/plane-flight-check.mjs — flies the player fixed-wing's pure step
// (CBZ.aeroPhysics.planeStep, src/city/aircraftphysics.js) headless, per class:
//   1. hands off for 10 s at cruise: straight and level
//   2. full right stick: banks right (roll +) and turns right (heading falls)
//   3. pull back: the nose comes up and it climbs
//   4. a released bank fades back to wings level
//   5. runway: no lift-off below rotate speed, rotates and climbs above it
//   6. the sea is not a runway: playeraircraft.js integrateV2 + ditchCraft,
//      run on stubs. Contact with open water ditches (slow and level) or
//      crashes (fast / nose-down / hard sink); a deck over the water and dry
//      land still land normally.
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ctx = { window: { CBZ: {} }, Math };
vm.runInNewContext(fs.readFileSync(path.join(root, "src/city/aircraftphysics.js"), "utf8"), ctx);
const A = ctx.window.CBZ.aeroPhysics;
if (!A || !A.planeStep) { console.error("FAIL planeStep missing"); process.exit(1); }

// the class rows, read out of playeraircraft.js so the check flies the real tuning
const src = fs.readFileSync(path.join(root, "src/city/playeraircraft.js"), "utf8");
const rows = {};
for (const cls of ["prop", "jet", "airliner"]) {
  const m = src.match(new RegExp("\\n\\s*" + cls + ":\\s*(\\{[^}]*\\})"));
  if (!m) { console.error("FAIL no WING_V2 row " + cls); process.exit(1); }
  rows[cls] = Function("return " + m[1])();
}

const DT = 1 / 60;
let fail = 0;
const check = (ok, msg) => { console.log((ok ? "ok   " : "FAIL ") + msg); if (!ok) fail++; };
function fly(st, inp, secs, C, ground) {
  const p = { y: 0 };
  for (let i = 0; i < secs / DT; i++) {
    const env = { onGround: ground && p.y <= 0.3, agl: 200 + p.y, authority: 1, groundMul: 1 };
    if (ground) env.agl = Math.max(0, p.y);
    A.planeStep(st, inp, DT, env, C);
    p.y += st.vy * DT;
    if (ground && p.y < 0) { p.y = 0; if (st.vy < 0) st.vy = 0; }
  }
  return p;
}
const NONE = { pitch: 0, roll: 0, yaw: 0, thr: 0 };
for (const cls of Object.keys(rows)) {
  const C = rows[cls];
  const cruise = Math.max(C.vstall * 1.6, C.vr * 1.3);
  const trim = Math.min(1, C.dragK * cruise * cruise / C.thrust);
  const air = () => ({ airspeed: cruise, thr: trim, heading: 0.7, pitch: 0, roll: 0, sag: 0 });
  {
    const st = air();
    const p = fly(st, NONE, 10, C);
    check(Math.abs(st.heading - 0.7) < 1e-6 && Math.abs(p.y) < 1 && Math.abs(st.roll) < 1e-6,
      cls + " hands off 10 s: heading " + (st.heading - 0.7).toFixed(4) + ", alt " + p.y.toFixed(2) + " m");
  }
  {
    // the bank ANSWERS: half a second of full stick reaches most of the bank
    // (owner 2026-12-21, "the aircraft feels slow to control": the jet was at
    // 76% here, the bank eased in over a second)
    const st = air();
    fly(st, { pitch: 0, roll: 1, yaw: 0, thr: 0 }, 0.5, C);
    const want = cls === "airliner" ? 0.6 : 0.85;
    check(st.roll >= C.rollMax * want, cls + " full right stick 0.5 s: bank " + (100 * st.roll / C.rollMax).toFixed(0) + "% of its limit (needs " + (want * 100) + "%)");
  }
  {
    const st = air();
    fly(st, { pitch: 0, roll: 1, yaw: 0, thr: 0 }, 3, C);
    check(st.roll > 0.3 && st.heading < 0.7 - 0.2, cls + " full right stick 3 s: roll " + st.roll.toFixed(2) + ", heading " + (st.heading - 0.7).toFixed(2));
    fly(st, NONE, 10, C);
    check(Math.abs(st.roll) < 0.05, cls + " bank released 10 s: roll " + st.roll.toFixed(3));
  }
  {
    const st = air(); st.thr = 1;
    const p = fly(st, { pitch: 1, roll: 0, yaw: 0, thr: 0 }, 1.5, C);
    check(st.pitch > 0.2 && st.vy > 5 && p.y > 2, cls + " pull up 1.5 s: pitch " + st.pitch.toFixed(2) + ", vy " + st.vy.toFixed(1));
  }
  {
    const st = air();
    fly(st, { pitch: 0, roll: 0, yaw: 1, thr: 0 }, 2, C);
    check(st.heading < 0.7 - 0.2, cls + " right rudder 2 s: heading " + (st.heading - 0.7).toFixed(2));
  }
  {
    const st = { airspeed: 0, thr: 0, heading: 0, pitch: 0, roll: 0, sag: 0 };
    let p = fly(st, { pitch: 1, roll: 0, yaw: 0, thr: 1 }, 1, C, true);
    check(p.y < 0.01 && st.pitch === 0, cls + " runway, slow, pulling: stays down");
    let t = 0;
    while (st.airspeed < C.vr && t < 120) { fly(st, { pitch: 0, roll: 0, yaw: 0, thr: 1 }, 0.5, C, true); t += 0.5; }
    p = fly(st, { pitch: 1, roll: 0, yaw: 0, thr: 1 }, 6, C, true);
    check(p.y > 10, cls + " rolls to Vr in " + t.toFixed(1) + " s, rotates, climbs " + p.y.toFixed(0) + " m");
  }
}
// ---- 6. the sea is not a runway ------------------------------------------------
{
  // a `function name(` inside the file's IIFE, through its closing brace at the same indent
  const fnOf = (name) => {
    const at = src.indexOf("  function " + name + "(") + 2;
    if (at < 2) throw new Error(name + " not found");
    const end = src.indexOf("\n  }\n", at);
    return src.slice(at, end + 4);
  };
  class V3 { constructor() { this.x = this.y = this.z = 0; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(v) { return this.set(v.x, v.y, v.z); } }
  const SEA = -0.48;
  const make = vm.runInNewContext("(function (S) {\n" +
    "const THREE = { Vector3: S.V3 }, FLARE_SINK = 3, GROUND_PAD = 0.05;\n" +
    "const CBZ = {}, treetops = () => {}, rolling = () => false, lookAhead = () => {}, gearRuts = () => {}, restOf = c => c.groundOffset, airframeDims = () => ({length:10}), tipLow = () => 0;\n" +
    "const sweptAirframeImpact = () => null, resolveAirframeImpact = () => false, animateAirframe = () => {}, setCraftRotation = () => {};\n" +
    "const damageCraft = () => {}, touchdownRisk = () => ({ severity: 0, chance: 0, damage: 0 }), touchdownRoll = () => 1;\n" +
    "const roofUnder = (c) => S.deck, floorY = (x, z) => (S.wet(x, z) ? " + SEA + " : 0), openWaterAt = (x, z) => S.wet(x, z);\n" +
    "const seaYAt = floorY, crashCraft = (c, imp) => { S.crashed = imp || { water: null }; c.destroyed = true; };\n" +
    fnOf("ditchCraft") + "\n" + fnOf("integrateV2") + "\nreturn integrateV2; })", { Math });
  const touch = (o) => {
    const S = { V3, deck: o.deck == null ? null : o.deck, wet: () => !!o.wet, crashed: null };
    const c = { kind: o.kind || "jet", pos: new V3().set(0, o.y, 0), vx: 0, vy: -(o.sink || 0), vz: o.speed || 0, pitch: o.pitch || 0, roll: 0, heading: 0,
      onGround: !!o.onGround, belly: 1, groundOffset: 0, group: { position: new V3() } };
    make(S)(c, 1 / 60);
    return { verdict: S.crashed ? S.crashed.water || "land-crash" : (c.onGround ? "landed" : "air"), c };
  };
  let r = touch({ wet: true, y: SEA + 0.2, speed: 40, sink: 1.5 });
  check(r.verdict === "ditch", "sea, settled into the 0.3 m band at 40 m/s: a ditching, not a landing (" + r.verdict + ")");
  r = touch({ wet: true, y: SEA + 0.2, speed: 40, sink: 0, onGround: true });
  check(r.verdict === "ditch", "sea, already 'down' per flyWing (rolling on the water): still a ditching (" + r.verdict + ")");
  r = touch({ wet: true, y: SEA - 1, speed: 150, sink: 60, pitch: -0.5 });
  check(r.verdict === "crash", "sea at 150 m/s nose-down: a crash (" + r.verdict + ")");
  r = touch({ wet: true, y: SEA - 0.2, speed: 60, sink: 15 });
  check(r.verdict === "crash", "sea, 15 m/s sink: a crash (" + r.verdict + ")");
  r = touch({ wet: true, y: SEA + 0.1, kind: "heli", speed: 2, sink: 2 });
  check(r.verdict === "ditch", "helicopter settling onto the sea: a ditching (" + r.verdict + ")");
  r = touch({ wet: true, y: SEA - 0.5, kind: "heli", speed: 5, sink: 11 });
  check(r.verdict === "crash", "helicopter dropping 11 m/s into the sea: a crash (" + r.verdict + ")");
  r = touch({ wet: true, y: SEA + 1.5, speed: 40, sink: 1 });
  check(r.verdict === "air", "1.5 m over the sea: still flying (" + r.verdict + ")");
  r = touch({ wet: true, deck: 3, y: 2.95, speed: 30, sink: 1 });
  check(r.verdict === "landed", "a deck over the water: lands on it (" + r.verdict + ")");
  r = touch({ wet: false, y: -0.1, speed: 60, sink: 2 });
  check(r.verdict === "landed", "dry land: lands as before (" + r.verdict + ")");
  check(/AI\.spare\(craft\)/.test(fnOf("crashCraft")) && /water !== "ditch" && AI && CBZ\.cityAircraftStrike/.test(fnOf("crashCraft")),
    "crashCraft: a ditching skips the strike and spares the impact tracker's safety net");
  const ai = fs.readFileSync(path.join(root, "src/city/aircraftimpact.js"), "utf8");
  check(/A\.spare = function/.test(ai), "aircraftimpact.js publishes A.spare");
  check(/leaveWreck\(craft,/.test(fnOf("crashCraft")) && /sinkWreck\(kept, craft, water\)/.test(fnOf("leaveWreck")), "crashCraft: a water crash's kept wreck is handed to the sea (waterFloat) to sink");
  const bo = fs.readFileSync(path.join(root, "src/city/bailout.js"), "utf8");
  check(/CBZ\.waterFloat\(c\.group/.test(bo), "bailout.js: a pilotless machine that hits the sea sinks instead of exploding at the waterline");
  const rec = bo.slice(bo.indexOf("if (G.recovered) {"), bo.indexOf("if (G.heli) {"));
  check(/impact\(c, gy\)/.test(rec), "bailout.js: a recovering pilotless machine still has a floor (it went through the sea and out again)");
}

if (fail) { console.error(fail + " plane check(s) failed"); process.exit(1); }
console.log("plane flight check: all good");
