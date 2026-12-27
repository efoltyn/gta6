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
  "hold-up": ["beat=room&off=7&fp=0", 7, "at:-2.6,1.9,-2.0:0.2,0.85,0.7:50", 0.8, 1.3, 1.8, 5.5],
  "teller-threatened": ["beat=room&off=7&fp=0", 4, "at:0.35,1.9,-0.2:0.05,1.4,2.42:32", 0.45, 0.9, 1.3, 2.6],
  "teller-empties-drawer": ["beat=drawer&who=man&sweepAt=5.5", 9, "at:-1.6,1.95,2.9:0.05,1.02,1.8:34", 1.8, 3.2, 3.6, 6.2],
  "shop-till": ["beat=till", 5, "at:1.5,1.95,1.2:0.05,1.1,2.2:42", 0.5, 0.75, 0.95, 1.4],
  "vault-door": ["beat=vault&loadAt=30", 9, "at:-2.6,1.8,0.4:0.4,1.2,3.4:44", 1, 3, 5, 6],
  "loading": ["beat=load&amount=2300000&loadAt=5&liftAt=20", 23, "at:-0.75,1.6,3.3:1.0,0.68,4.25:42", 6.2, 8.6, 9.8, 20.8],
  "walking-out": ["beat=stow&inAt=90&outAt=91&downAt=92&lidAt=93&runAt=3&stopAt=6&carX=9&amount=460000", 7, "at:4.2,1.35,-10.4:1.0,1.0,-10.4:38", 3.38, 3.47, 3.56, 3.65],
  "van": ["beat=stow&van=1&amount=460000", 9, "at:2.95,1.72,-7.75:0.65,0.85,-9.45:50", 4.4, 4.9, 5.2, 5.6],
  "safe-crack": ["beat=safe&grade=floor&how=ear", 15, "at:1.5,1.6,0.8:0.0,0.6,2.4:36", 2, 8, 12.6, 13.2],
  "safe-drill": ["beat=safe&grade=floor&how=drill", 12, "at:-1.75,0.8,2.0:0.0,0.6,2.25:38", 0.8, 3, 9.2, 9.7],
  "safe-watch": ["beat=safe&grade=floor&how=key&keeps=Rolex", 7, "at:-1.7,0.95,1.75:0.0,0.45,2.45:40", 2.8, 3.4, 3.6, 4],
  "dye-pack": ["beat=dye&runAt=17.4&stopAt=18.4", 18, "at:1.7,1.45,-6.4:0.0,1.1,-5.05:42", 15.9, 16.1, 16.4, 17.3],
  "safe-home": ["beat=home&wallet=42000&outAt=13.5", 23, "at:-1.8,1.25,1.35:0.0,0.45,2.5:40", 3, 6.4, 8, 19],
  "deposit-boxes": ["beat=boxes", 6, "at:-1.35,1.55,6.7:-1.95,1.12,4.75:36", 1.7, 2.1, 3.05, 4.5],
  "truck-back": ["beat=truck&goAt=3", 13, "at:-1.9,2.0,-8.3:0.5,1.2,-10.9:46", 0.9, 5, 7, 9.5],
};

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url))), A = process.argv.slice(2), used = new Set();
const opt = (k, d) => { const i = A.indexOf(k); if (i < 0) return d; used.add(i); used.add(i + 1); return A[i + 1]; };
const TREE = path.resolve(opt("--tree", HERE)), OUT = path.resolve(opt("--out", path.join(os.homedir(), "harness/out/gta6/heist"))), COLS = 4;
if (A.includes("--list")) { console.log(Object.keys(SHOTS).join("\n")); process.exit(0); }
const named = A.filter((a, i) => !used.has(i)), wrong = named.filter((n) => !SHOTS[n]);
if (wrong.length) { console.error("no such subject: " + wrong.join(", ") + "\nthere are: " + Object.keys(SHOTS).join(", ")); process.exit(2); }
const JOIN = "import sys\nfrom PIL import Image\nc=int(sys.argv[2]);w,h=510,340;I=[Image.open(p).convert('RGB').resize((w,h),Image.LANCZOS) for p in sys.argv[3:]]\nS=Image.new('RGB',(w*min(c,len(I)),h*((len(I)+c-1)//c)))\nfor k,i in enumerate(I): S.paste(i,(k%c*w,k//c*h))\nS.save(sys.argv[1],quality=88)";
let short = 0;
for (const n of named.length ? named : Object.keys(SHOTS)) {
  const [params, secs, cam, ...at] = SHOTS[n], dir = path.join(OUT, n), strip = path.join(OUT, n + ".jpg");
  mkdirSync(dir, { recursive: true });
  const r = spawnSync(process.execPath, ["tools/lab/run.mjs", "--kit", "heist", "--params", params, "--seconds", String(secs), "--frames", at.join(","), "--cam", cam, "--size", "765x510", "--out", dir], { cwd: TREE, encoding: "utf8" });
  const files = at.map((t) => path.join(dir, `t${String(t).replace(".", "_")}-${cam.replace(/[^\w-]+/g, "_")}.jpg`)).filter((f) => existsSync(f));
  const joined = files.length && spawnSync("python3", ["-c", JOIN, strip, String(COLS), ...files]).status === 0;
  if (files.length < at.length) short++;
  console.log(`${n}: ${files.length} of ${at.length} pictures, ${joined ? strip : dir + " (no strip: that wants python3 with Pillow)"}\n   ${((r.stdout || "").match(/ran .*/) || [(r.stderr || "").trim().split("\n").pop()])[0].slice(0, 240)}`);
}
process.exit(short ? 1 : 0);
