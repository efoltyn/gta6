#!/usr/bin/env node
/* THE PICTURES OF THE BODIES: grown people in everyday clothes, the light from the side, three tiles that
   fill the height. Without a browser (tools/rig-render.mjs), a few seconds a picture.

     node tools/body-pictures.mjs <folder> [after|before] [name,name]
     RIG_SRC=<another checkout> node tools/body-pictures.mjs <folder> before      the same pictures of that tree

   writes <folder>/<name>-<after|before>.jpg (python3 with PIL makes the jpg; without it a png is left). */
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { loadPeople, lookFor, dress, pose, draw, LIGHT, YAW } from "./rig-render.mjs";
import { writePNG } from "./lib/soft-render.mjs";

const TEE = "teejeans", F3 = ["front", "side", "back"], L = [];
const one = (name, who, fit, o = {}) => L.push(Object.assign({ name, tiles: (o.views || F3).map((v) => ({ who, fit, view: v, pose: o.pose || "idle" })), w: 426, h: 900, frame: "tall" }, o));
const row = (name, tiles, o = {}) => L.push(Object.assign({ name, tiles, w: 426, h: 900, frame: "tall" }, o));

for (const b of ["slim", "average", "athletic", "muscular", "heavy"]) one("man-" + b, "m:" + b, TEE);
for (const b of ["slim", "average", "athletic", "heavy"]) one("woman-" + b, "f:" + b, TEE);
one("man-older-heavy", "m@68:heavy:short::b8b4ae", TEE);
const M5 = ["m:slim", "m:average", "m:athletic", "m:muscular", "m:heavy"], W4 = ["f:slim", "f:average", "f:athletic", "f:heavy"];
row("men-builds", F3.flatMap((v) => M5.map((who) => ({ who, fit: TEE, view: v, pose: "idle" }))), { w: 256, h: 540, per: 5 });
row("women-builds", F3.flatMap((v) => W4.map((who) => ({ who, fit: TEE, view: v, pose: "idle" }))), { w: 256, h: 540, per: 4 });
one("suit-man", "m:average", "suit:0"); one("suit-woman", "f:average", "suit:1");
one("man-coat", "m:average", "trade:coat:6b4a32:2b3240:worn=longcoat"); one("woman-coat", "f:average", "trade:coat:7a2f3a:2b3240:worn=longcoat");
one("woman-dress", "f:average", "dress"); one("woman-dress-walking", "f:average", "dress", { views: ["threeq", "side", "threeqback"], pose: "gait:1.45:0.62" }); one("woman-skirt", "f:average", "trade:blouse:3f6b5e:2b2b30:skirtc=4a3f5c.len=48e-2.tights.foot=court");
one("man-tank-top", "m:muscular", "tank"); one("woman-tank-top", "f:athletic", "tank");
one("man-polo", "m:heavy", "trade:polo:2f5d8a:6b6250:short"); one("man-hoodie", "m:athletic", "hoodie");
for (const [n, who] of [["man-arms", "m:muscular"], ["woman-arms", "f:average"]]) row(n, [["flex", "front"], ["up", "front"], ["push", "threeq"]].map(([p, v]) => ({ who, fit: TEE, view: v, pose: p })), { frame: "reach", h: 760 });
for (const [n, who] of [["man-walks-away", "m:average"], ["woman-walks-away", "f:average"]]) row(n, ["gait:1.45:0.36", "gait:1.45:0.62", "gait:1.45:0.88"].map((p, i) => ({ who, fit: TEE, view: i === 1 ? "threeqback" : "back", pose: p })));
for (const [n, who] of [["man-seated", "m:average"], ["woman-seated", "f:average"]]) row(n, ["threeq", "side", "threeqback"].map((v) => ({ who, fit: TEE, view: v, pose: "sit" })), { frame: "seat", h: 640 });
one("police-man", "m:average", "police"); one("police-woman", "f:average", "police"); one("soldier", "m:athletic", "soldier"); one("guard-heavy", "m:heavy", "security");
for (const [n, who] of [["man", "m:average"], ["woman", "f:average"]]) row("shoulder-" + n, ["front", "back", "above"].flatMap((v) => ["f0", "f45", "f90", "f135", "s45", "s90", "s135", "x"].map((p) => ({ who, fit: TEE, view: v, pose: p }))), { w: 300, h: 300, per: 8, frame: "shoulder" });

// [camera y, look y, distance, field of view, how far he is moved back]
const FRAME = { tall: [0.98, 0.915, 3.55, 30], reach: [1.35, 1.22, 3.1, 34], seat: [1.15, 1.07, 3.35, 30, 0.26], shoulder: [1.42, 1.34, 1.75, 30], above: [2.55, 1.30, 1.15, 34] };
const [, , dir, mode = "after", names] = process.argv;
if (!dir) { console.log("node tools/body-pictures.mjs <folder> [after|before] [name,name]"); process.exit(1); }
mkdirSync(dir, { recursive: true });
const P = loadPeople(), { CBZ, THREE } = P, want = names ? new Set(names.split(",")) : null;
for (const J of L) {
  if (want && !want.has(J.name)) continue;
  const t0 = Date.now(), per = J.per || J.tiles.length, rows = Math.ceil(J.tiles.length / per), W = J.w * per, H = J.h * rows, out = Buffer.alloc(W * H * 3);
  J.tiles.forEach((T, i) => {
    const ch = CBZ.makeCharacter(lookFor(T.who, 0, T.fit)); dress(CBZ, ch, T.fit); pose(ch, T.pose, CBZ);
    const f = FRAME[T.view === "above" ? "above" : J.frame], root = new THREE.Group(), yaw = YAW[T.view] || 0; ch.group.rotation.y = yaw; if (f[4]) ch.group.position.set(-f[4] * Math.sin(yaw), 0, -f[4] * Math.cos(yaw)); root.add(ch.group); root.updateMatrixWorld(true);
    const px = draw(THREE, root, { pos: [0, f[0], f[2]], at: [0, f[1], 0], fov: f[3] }, Object.assign({ w: J.w, h: J.h, ss: 2, detail: CBZ.bodyDetailJS }, LIGHT.side));
    const x = (i % per) * J.w, y = Math.floor(i / per) * J.h; for (let k = 0; k < J.h; k++) px.copy(out, ((y + k) * W + x) * 3, k * J.w * 3, (k + 1) * J.w * 3);
  });
  const png = join(dir, J.name + "-" + mode + ".png"), jpg = png.replace(/png$/, "jpg"); writePNG(png, W, H, out);
  const r = spawnSync("python3", ["-c", "import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).convert('RGB').save(sys.argv[2],quality=91)", png, jpg]); if (!r.status) rmSync(png);
  console.log((r.status ? png : jpg) + " " + W + "x" + H + " " + ((Date.now() - t0) / 1000).toFixed(0) + "s");
}
