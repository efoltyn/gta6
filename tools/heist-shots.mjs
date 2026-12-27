#!/usr/bin/env node
/* tools/heist-shots.mjs: the pictures of money and locks, shot again from any checkout.

     node tools/heist-shots.mjs [--out DIR] [--tree DIR] [--list] [subject ...]

   A subject is one beat of the lab kit "heist" (src/lab/kits/heist.js), seen by
   one camera that stands still two or three metres from the hands. It gives one
   strip, DIR/<subject>.jpg, and its frames in DIR/<subject>/. No city is built:
   half a minute each. No subject named: all of them. --tree shoots another
   checkout that has the kit, with the same cameras at the same moments. */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// subject: [the beat, how long it runs, where the camera stands and what it looks at, the moments]
const SHOTS = {
};

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url))), A = process.argv.slice(2), used = new Set();
const opt = (k, d) => { const i = A.indexOf(k); if (i < 0) return d; used.add(i); used.add(i + 1); return A[i + 1]; };
const TREE = path.resolve(opt("--tree", HERE)), OUT = path.resolve(opt("--out", path.join(os.homedir(), "harness/out/gta6/heist"))), COLS = 4;
if (A.includes("--list")) { console.log(Object.keys(SHOTS).join("\n")); process.exit(0); }
const named = A.filter((a, i) => !used.has(i)), wrong = named.filter((n) => !SHOTS[n]);
if (wrong.length) { console.error("no such subject: " + wrong.join(", ") + "\nthere are: " + Object.keys(SHOTS).join(", ")); process.exit(2); }
const JOIN = "import sys\nfrom PIL import Image\nc=int(sys.argv[2]);I=[Image.open(p).convert('RGB') for p in sys.argv[3:]];w,h=I[0].size\nS=Image.new('RGB',(w*min(c,len(I)),h*((len(I)+c-1)//c)))\nfor k,i in enumerate(I): S.paste(i,(k%c*w,k//c*h))\nS.save(sys.argv[1],quality=88)";
let short = 0;
for (const n of named.length ? named : Object.keys(SHOTS)) {
  const [params, secs, cam, ...at] = SHOTS[n], dir = path.join(OUT, n), strip = path.join(OUT, n + ".jpg");
  mkdirSync(dir, { recursive: true });
  const r = spawnSync(process.execPath, ["tools/lab/run.mjs", "--kit", "heist", "--params", params, "--seconds", String(secs), "--frames", at.join(","), "--cam", cam, "--size", "600x400", "--out", dir], { cwd: TREE, encoding: "utf8" });
  const files = at.map((t) => path.join(dir, `t${String(t).replace(".", "_")}-${cam.replace(/[^\w-]+/g, "_")}.jpg`)).filter((f) => existsSync(f));
  const joined = files.length && spawnSync("python3", ["-c", JOIN, strip, String(COLS), ...files]).status === 0;
  if (files.length < at.length) short++;
  console.log(`${n}: ${files.length} of ${at.length} pictures, ${joined ? strip : dir + " (no strip: that wants python3 with Pillow)"}\n   ${((r.stdout || "").match(/ran .*/) || [(r.stderr || "").trim().split("\n").pop()])[0].slice(0, 240)}`);
}
process.exit(short ? 1 : 0);
