#!/usr/bin/env node
/* tools/hands-shots.mjs: the hands, photographed for the eye, in one command.

     node tools/hands-shots.mjs                          every picture, into ~/harness/out/gta6/hands
     node tools/hands-shots.mjs --only first,reload      some groups (the names in RUNS)
     node tools/hands-shots.mjs --out DIR --tag after    DIR/<subject>-after.jpg

   Same places, same moments, same crops every time, so two checkouts give
   pairs: --root <other checkout> photographs that one (it needs the lab kits
   hands, fpgun and driver). A picture is a crop of one frame, or a few side by
   side. Exit 1 when a run gave no picture. */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const a = process.argv.slice(2);
const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 && a[i + 1] != null ? a[i + 1] : d; };
const ROOT = path.resolve(arg("--root", path.join(path.dirname(fileURLToPath(import.meta.url)), "..")));
const OUT = path.resolve(arg("--out", path.join(os.homedir(), "harness/out/gta6/hands")));
const TAG = arg("--tag", ""), ONLY = arg("--only", "").split(",").filter(Boolean);
const from = (f) => import(pathToFileURL(path.join(ROOT, f)).href);

const HIP = [360, 400, 640, 400], SIGHTS = [320, 300, 640, 400], RELOAD = [240, 200, 960, 600];
const play = (name, t, crop) => ({ name, at: [[t, "play"]], crop });
// both sides of one hand: the back from the person's right, the palm from inside
const sides = (name, x) => ({ name, at: [-0.34, 0.34].map((d) => [0.4, `at:${+(x + d).toFixed(2)},1.43,0.42:${x},1.37,0.31`]) });
const PEOPLE = "guns=none&who=m-4a2c1c,m-9a6440,m-f0c8a8,f-e8b896,m-d9a47a-74&lod=0&gap=1.2&pose=";
const five = (p) => [["dark", -2.61], ["brown", -1.41], ["light", -0.21], ["woman", 1.03], ["old", 2.19]].map(([n, x]) => sides(p + "-hand-" + n, x));
const outside = (name, x, y, z, l) => [["right", x - l, y + 0.08, z - 0.05], ["left", x + l, y - 0.08, z + 0.04]].map(([s, X, Y, Z]) =>
  ({ name: `outside-${name}-${s}`, at: [[0.5, `at:${[X, Y, Z].map((v) => +v.toFixed(3))}:${x},${y},${z}`]] }));
const you = (gun) => ({ name: "you-" + gun, at: [[1.0, "orbit:-60:10"], [1.0, "orbit:120:15"]] });

const RUNS = {
  first: { kit: "fpgun", params: "gun=sidearm,smg,carbine,shotgun,sniper&do=tour", seconds: 7.95, shots: [
    play("first-pistol", 0.65, [520, 400, 640, 400]), play("first-pistol-sights", 1.5, SIGHTS),
    play("first-smg", 2.25, HIP), play("first-smg-sights", 3.1, SIGHTS),
    play("first-rifle", 3.85, HIP), play("first-rifle-sights", 4.7, SIGHTS),
    play("first-shotgun", 5.45, [440, 400, 640, 400]), play("first-shotgun-sights", 6.3, SIGHTS),
    play("first-sniper", 7.05, HIP), play("first-sniper-scope", 7.9)] },
  fists: { kit: "fpgun", params: "gun=none&do=fire", seconds: 1.05, shots: [0.5, 0.75, 0.85, 1.0].map((t, i) => play("first-fists-" + (i + 1), t)) },
  reload: { kit: "fpgun", params: "gun=carbine,sidearm&do=reload", seconds: 4.75, shots: [
    ...[0.95, 1.8, 2.0].map((t, i) => play("reload-rifle-" + (i + 1), t, RELOAD)),
    ...[4.0, 4.55, 4.7].map((t, i) => play("reload-pistol-" + (i + 1), t, RELOAD))] },
  outside: { kit: "hands", params: "guns=sidearm,carbine,shotgun,bazooka,glauncher,knife&who=m&gap=2.4&lod=0", seconds: 0.55, shots: [
    ...outside("pistol", -6.19, 1.33, 0.60, 0.42), ...outside("rifle", -3.74, 1.43, 0.40, 0.50), ...outside("shotgun", -1.33, 1.475, 0.45, 0.50),
    ...outside("launcher", 1.01, 1.46, 0.29, 0.50), ...outside("grenade-launcher", 3.49, 1.395, 0.45, 0.50)] },
  sniper: { kit: "hands", params: "guns=sniper&who=m&lod=0", seconds: 0.55, shots: [
    { name: "outside-sniper-right", at: [[0.5, "at:-0.75,1.52,0.42:-0.14,1.42,0.38"]] }, { name: "outside-sniper-left", at: [[0.5, "at:0.52,1.36,0.62:-0.14,1.42,0.38"]] }] },
  open: { kit: "hands", params: PEOPLE + "open", seconds: 0.45, size: [900, 900], shots: five("open") },
  fist: { kit: "hands", params: PEOPLE + "fist", seconds: 0.45, size: [900, 900], shots: five("fist") },
  wheel: { kit: "driver", params: "view=fp", seconds: 1.4, shots: [play("wheel-straight", 0.5), play("wheel-turned", 1.35)] },
  door: { kit: "hands", params: "guns=none&who=m,f&door=1&on=fire&lod=0", seconds: 1.05, shots: [{ name: "door-lever", at: [[1.0, "orbit:-120:20"], [1.0, "orbit:-60:15"]] }] },
  knife: { kit: "hands", params: "guns=knife&who=m&lod=0", seconds: 0.55, shots: [{ name: "outside-knife", at: [[0.5, "at:-0.72,1.38,0.80:-0.05,1.23,0.63"], [0.5, "at:0.58,1.36,0.90:-0.05,1.23,0.63"]] }] },
  you: ["carbine", "sidearm", "knife", "bat"].map((g) => ({ kit: "fpgun", params: `gun=${g}&view=tp&do=ads`, seconds: 1.05, shots: [you(g)] })),
};

const { runKit } = await from("tools/lab/run.mjs"), { buildManifest } = await from("tools/lab/deps.mjs"), { launchChrome, serve } = await from("tools/testbus/browser.mjs");
// runs in the page: frames, their crop [x, y, w, h], the picture's width -> one JPEG, side by side
async function compose(urls, crop, W) {
  const I = await Promise.all(urls.map((u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; })));
  const c = document.createElement("canvas"), x = c.getContext("2d"), n = I.length, [cx, cy, cw, ch] = crop || [0, 0, I[0].width, I[0].height], w = W / n;
  c.width = W; c.height = Math.round(ch * w / cw); x.imageSmoothingQuality = "high";
  I.forEach((i, k) => x.drawImage(i, cx, cy, cw, ch, k * w, 0, w, c.height));
  return c.toDataURL("image/jpeg", 0.92);
}
buildManifest();
mkdirSync(OUT, { recursive: true });
const srv = await serve(ROOT), B = await launchChrome();
let bad = 0;
try {
  const desk = await B.newPage();
  for (const [group, r] of Object.entries(RUNS)) {
    if (ONLY.length && !ONLY.includes(group)) continue;
    for (const run of [].concat(r)) {
      const want = run.shots.flatMap((s) => s.at), [W, H] = run.size || [1280, 800];
      const got = await runKit(B, srv.origin, run.kit, { params: run.params, seconds: run.seconds, W, H, mime: "image/png", frames: [...new Set(want.map((w) => w[0]))], cams: [...new Set(want.map((w) => w[1]))] });
      const frame = ([t, cam]) => { const f = (got.frames || []).find((f) => f.t === t && f.cam === cam); return f && f.url; };
      for (const s of run.shots) {
        const urls = s.at.map(frame);
        if (urls.some((u) => !u)) { bad++; console.log("no picture: " + s.name + " " + (got.error || (got.frames || []).map((f) => f.error).filter(Boolean)[0] || "")); continue; }
        const url = await desk.evl(`(${compose})(${JSON.stringify(urls)}, ${JSON.stringify(s.crop || null)}, 1280)`, 60e3);
        writeFileSync(path.join(OUT, s.name + (TAG ? "-" + TAG : "") + ".jpg"), Buffer.from(url.split(",")[1], "base64"));
      }
      console.log(`${group}: ${run.shots.length} pictures${got.probe ? "; " + got.probe.summary : ""}${got.pageErrors && got.pageErrors.length ? "; page errors: " + got.pageErrors.slice(0, 3).join(" | ") : ""}`);
    }
  }
} finally { srv.close(); await B.close().catch(() => {}); }
console.log("in " + OUT);
process.exit(bad ? 1 : 0);
