/* tools/test-pieces-equal.mjs: WHAT IS MADE A PIECE AT A TIME IS WHAT WAS MADE AT ONCE.
     node tools/test-pieces-equal.mjs            both ways here, compared
     node tools/test-pieces-equal.mjs --hash     the prints alone (run in another checkout, compare by eye or diff)
   The grips of the town's guns (systems/fphands.js graspSteps) and the crowd's recorded walks (entities/crowdgpu.js bake). */
import { createHash } from "node:crypto";
import { loadGame } from "./lib/city-node.mjs";
const HASH = process.argv.includes("--hash"), { CBZ, THREE, print: tell } = loadGame({ device: "phone" }), H = CBZ.fpHands, out = {};
let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const print = (v) => createHash("sha1").update(ArrayBuffer.isView(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : JSON.stringify(v, (k, q) => typeof q === "function" || k === "solids" || k === "prism" ? undefined : typeof q === "number" ? Math.fround(q) : q)).digest("hex").slice(0, 12);
const drain = (it, each) => { let r, n = 0; while (!(r = it.next()).done) { n++; if (each) each(); } return [r.value, n]; };
process.on("uncaughtException", (e) => { tell(String(e.stack)); process.exit(1); }); let bad = 0; const say = (ok, m) => { tell((ok ? "ok   " : "WRONG ") + m); if (!ok) bad++; };
const spec = () => ({ side: 1, k: 1, name: "bar", cup: .005, thumb: "wrap", bore: null, prism: { o: V(0, -.03, -.09), axis: V(1, 0, 0), u: V(0, 1, 0), hw: .015, hh: .015, rc: .015, hl: Infinity }, n: V(0, 1, 0), heading: V(0, 0, -1), at: V(0, -.03, -.09), palm: [0, -.012, -.09] });
const V = (x, y, z) => new THREE.Vector3(x, y, z), other = () => ({ ...spec(), name: "o", k: 1.2, side: -1 });
out.grasp = print(H.grasp(spec()));
if (!HASH) { const [G, n] = drain(H.graspSteps(spec()), () => H.grasp(other())); say(n > 6 && print(G) === out.grasp, `a grip closed in ${n + 1} pieces, others closed between them`); }
// (his gait keeps notes from one recording to the next: what is compared is how far any bone lies from where it lay)
const B0 = () => { CBZ.crowdGPU.rebake(); }, far = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d = Math.max(d, Math.abs(a[i] - b[i])); return d; };
if (HASH) out.bake = (() => { const B = CBZ.crowdGPU.bake(); return [print(B.data), ...B.bodies.map((b) => b.lod.map((l) => print(l.position)).join())]; })();
else {
  const run = (pieces) => { B0(); seed = 7; let n = 0; const B = pieces ? (([b, m]) => (n = m, b))(drain(CBZ.crowdGPU.bake.steps())) : CBZ.crowdGPU.bake(); return { d: B.data.slice(), g: B.bodies.map((b) => b.lod.map((l) => print(l.position)).join()).join(), n }; };
  run(false); const a = run(false), b = run(false), c = run(true), usual = far(a.d, b.d), now = far(b.d, c.d);
  say(a.g === c.g && now <= usual + 1e-6, `the crowd's walks recorded in ${c.n + 1} pieces: at most ${now.toExponential(1)} m apart (twice at once: ${usual.toExponential(1)})`);
}
if (HASH) tell(JSON.stringify(out)); process.exit(bad ? 1 : 0);
