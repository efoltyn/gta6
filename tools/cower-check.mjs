/* A COWER LETS GO OF HIS ARMS (systems/reactions.js over entities/character.js,
   the real files in plain node). A scare lays a pose over whatever a man is
   doing; when it is over he goes back to it at the speed of an arm. His arms
   used to be two and three radians away in the frame it ended (the coordinator's
   tracer: "held pose foldarms", guards and staff).
     jump   no arm or forearm turns further than a quick arm does in 1/30 s
     back   he ends in the pose he had
   node tools/cower-check.mjs          BODY_SRC=<tree> asks another tree */
import { readFileSync } from "node:fs";
import vm from "node:vm";
const SRC = process.env.BODY_SRC ? new URL("file://" + process.env.BODY_SRC.replace(/\/?$/, "/")) : new URL("../", import.meta.url);
const { loadVerbsVM } = await import(new URL("tools/lib/verbs-vm.mjs", SRC).href);
const v = loadVerbsVM({ mode: "city" }), { CBZ, THREE } = v, DT = 1 / 60;
CBZ.playerChar = null; CBZ.game.mode = "city"; CBZ.game.state = "playing"; CBZ.bots = [];
vm.runInContext(readFileSync(new URL("src/systems/reactions.js", SRC), "utf8"), v.ctx, { filename: "src/systems/reactions.js" });
v.updaters.sort((a, b) => a.order - b.order);
const scene = new THREE.Scene(); let fails = 0;
const ok = (c, t) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + t); };
const turn = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
const CASES = [["arms folded, a short scare", "foldarms", 1.4, {}], ["standing, a short scare", null, 1.4, {}], ["arms folded, a long one", "foldarms", 4, {}],
  ["arms folded, scared twice", "foldarms", 0.6, { again: 0.9 }], ["standing, held up, let go", null, 0, { hands: 2 }]];
for (const [name, pose, cower, o] of CASES) {
  const a = v.actor({ build: "m", x: 0, z: 0, yaw: 0, bot: true }), ch = a.char;
  scene.add(a.group); ch._lodExt = true; ch.pose = pose; a.state = "idle"; a.hp = 100; CBZ.cityPeds = [a]; CBZ.camera.position.set(0, 2, -6);
  const arms = () => ["la", "ra"].flatMap((k) => [ch.parts[k].quaternion.clone(), ch.low[k].quaternion.clone()]);
  let prev = null, base = null, worst = 0, at = 0;
  for (let f = 0; f < 600; f++) {
    if (f === 60) a.poseCower = cower;
    if (o.again && f === 60 + Math.round(o.again * 60)) a.poseCower = cower;
    if (o.hands) a.poseHandsUp = f >= 60 && f < 60 + o.hands * 60;
    if (a.poseCower > 0) a.poseCower -= DT;                    // (peds.js)
    CBZ.now += 1000 * DT;
    let posed = false;
    for (const u of v.updaters) {
      if (!posed && u.order >= 20) { CBZ.animChar(ch, 0, DT); posed = true; }
      if (/physics\.js|grapple|survivorbot/.test(u.file)) continue;
      try { u.fn(DT); } catch (e) { v.errors.push(u.file + ": " + e.message); }
    }
    const J = arms(); if (f === 59) base = J;
    if (prev && f > 60) J.forEach((q, i) => { const d = turn(q, prev[i]) * 2; if (d > worst) { worst = d; at = f / 60; } });
    prev = J;
  }
  const off = Math.max(...prev.map((q, i) => turn(q, base[i]) * 57.3));
  ok(worst < 1.1, `${name}: no arm turns more than ${worst.toFixed(2)} rad in 1/30 s (at ${at.toFixed(2)} s)`);
  ok(off < 6, `${name}: back in his own pose, to ${off.toFixed(0)} degrees`);
  scene.remove(a.group);
}
if (v.errors.length) { console.log("errors: " + [...new Set(v.errors)].slice(0, 3).join(" | ")); fails++; }
console.log(fails ? `\n${fails} FAILED` : "\nall ok");
process.exit(fails ? 1 : 0);
