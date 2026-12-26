#!/usr/bin/env node
/* tools/npcwar-fight-film.mjs — WATCH ONE FIGHT, frame by frame, as one sheet.
   Boots NPC War with a matchup, runs it frozen until two enemies meet, then lays a lens beside
   the pair and takes a picture every --dt seconds. Prints what each picture holds.
     node tools/npcwar-fight-film.mjs --out <dir> --q "a=lion*1&b=gray_wolf*3&arena=field"
       [--n 12] [--dt 0.25] [--dist 5] [--pitch 0.12] [--side 1.57] [--cols 4] [--w 640] [--h 400]
       [--from contact|start|<seconds>] [--skip 0] [--who beast|dead|any] [--stay] [--eval "js before the film"]
   --stay keeps the lens on the first subject (its death too); the lens otherwise takes the nearest pair. */
import { launch } from "./lib/cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; }, has = (k) => argv.includes("--" + k);
const OUT = arg("out", "/tmp/npcwar-fight"), Q = arg("q", "a=lion*1&b=gray_wolf*3&arena=field"), N = +arg("n", 12), DT = +arg("dt", 0.25);
const DIST = +arg("dist", 5), PITCH = +arg("pitch", 0.12), SIDE = +arg("side", 1.57), COLS = +arg("cols", 4), W = +arg("w", 640), H = +arg("h", 400);
const FROM = arg("from", "contact"), SKIP = +arg("skip", 0), WHO = arg("who", "beast"), PRE = arg("eval", "");
mkdirSync(OUT, { recursive: true });
const rig = await launch({ rafBudget: 0, window: `${W},${H}` });
const T0 = Date.now(), files = [];
try {
  await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await rig.open("games/battle.html", `auto=1&probe=1&slowmo=0&killcam=0&feel=0&${Q}`);
  if (!(await rig.wait("window.__battle && __battle.audit().started", 240000, 300))) { console.log("never started", rig.errors.slice(0, 4)); process.exit(1); }
  await rig.evl("__battle.freeze()");
  await rig.evl(`(() => { const s = document.createElement("style"); s.textContent = "body > *:not(canvas):not(#stage):not(#view){visibility:hidden!important} canvas{visibility:visible!important}"; document.head.appendChild(s); })()`, false);
  if (PRE) console.log("eval", JSON.stringify(await rig.evl(PRE, false)));
  await rig.evl(`window.__film = {
    pair() { const L = men.filter(m => !m.dead && !m.vehicle); let b = null, bd = 1e9;
      for (const p of L) { if ("${WHO}" === "beast" && !p.beast) continue; for (const q of L) { if (q.team === p.team) continue; const d = Math.hypot(p.pos.x - q.pos.x, p.pos.z - q.pos.z) - (p.rad || .4) - (q.rad || .4); if (d < bd) { bd = d; b = [p, q]; } } }
      return b && { a: b[0], b: b[1], d: bd }; },
    aim(stay) { let s = this.s; if (!s || (!stay && (s.a.dead || s.b.dead))) { const n = this.pair(); if (n) s = this.s = n; } if (!s) return null;
      const A = s.a.group.position, B = s.b.group.position, near = Math.hypot(A.x - B.x, A.z - B.z) < 14, x = near ? (A.x + B.x) / 2 : A.x, z = near ? (A.z + B.z) / 2 : A.z;
      if (this.yaw == null) this.yaw = Math.atan2(B.x - A.x, B.z - A.z) + ${SIDE};
      setCamMode("free"); cam.wFocus.set(x, MAP.groundAt(x, z) + Math.min(1.2, (s.a.bodyH || 1.7) * 0.3) - 0.9, z); cam.wDist = ${DIST}; cam.wPitch = ${PITCH}; cam.wYaw = this.yaw; cam.snap = true;
      const w = u => (u.species ? u.species.id : "man") + (u.dead ? " DEAD" : "") + " hp" + Math.round(u.hp) + " " + (u._atkStyle || u._apeStyle || u._act || u.state || "");
      return w(s.a) + " | " + w(s.b) + " | d " + Math.hypot(A.x - B.x, A.z - B.z).toFixed(1); } }; 0`, false);
  let t = 0;
  if (FROM === "contact") { while (t < 90 && (await rig.evl("(() => { const p = __film.pair(); return p ? p.d : 99; })()", false)) > 0.9) { await rig.evl("__battle.advance(0.25, 1/60)"); t += 0.25; } }
  else if (FROM !== "start") { await rig.evl(`__battle.advance(${+FROM}, 1/60)`); t = +FROM; }
  if (SKIP) { await rig.evl("__film.aim(true)", false); await rig.evl(`__battle.advance(${SKIP}, 1/60)`); t += SKIP; }
  console.log("filming from", t.toFixed(2), "s; boot+run", ((Date.now() - T0) / 1000).toFixed(0), "s");
  for (let i = 0; i < N; i++) {
    const say = await rig.evl(`__film.aim(${has("stay")})`, false);
    await rig.evl(`__battle.advance(${DT}, 1/60)`); await rig.evl("__film.aim(true); __battle.advance(0.001, 1/60); __battle.render()", false); t += DT;
    const p = await rig.send("Page.captureScreenshot", { format: "jpeg", quality: 88 }), f = `${OUT}/f${String(i).padStart(2, "0")}.jpg`;
    writeFileSync(f, Buffer.from(p.result.data, "base64")); files.push(f); console.log(i, t.toFixed(2), say);
  }
  const py = `import sys
from PIL import Image
f=sys.argv[3:];c=int(sys.argv[2]);I=[Image.open(x) for x in f];w,h=I[0].size
S=Image.new('RGB',(w*c,h*((len(f)+c-1)//c)))
for i,m in enumerate(I): S.paste(m,(i%c*w,i//c*h))
S.save(sys.argv[1],quality=86)`;
  const r = spawnSync("python3", ["-c", py, `${OUT}/sheet.jpg`, String(COLS), ...files]); if (r.status) console.log("no sheet (needs PIL):", String(r.stderr).slice(-200));
  console.log("errors", await rig.evl("window.CBZ && CBZ.rifleFight && CBZ.rifleFight.err").catch(() => ""), JSON.stringify(rig.errors.slice(0, 4)), "total", ((Date.now() - T0) / 1000).toFixed(0), "s");
} finally { await rig.close(); }
