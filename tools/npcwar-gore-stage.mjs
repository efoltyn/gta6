#!/usr/bin/env node
/* tools/npcwar-gore-stage.mjs — ONE BODY, ONE INJURY, UP CLOSE.
   Boots NPC War frozen, stands a body in front of the lens, opens it with --do (JS that sees `u`
   the body, `by` an enemy, `hit(y, side, along)` a point on its near flank), and photographs it at
   the given times after. The bench for how a wound LOOKS, where the fight film shows it in play.
     node tools/npcwar-gore-stage.mjs --out <dir> --q "a=lion*1&b=men*2" --team red [--times 0.3,2,6,14]
        --do "CBZ.battleGore.strike(by,u,60,'bite')" [--kill 8] [--dist 2.2] [--pitch .15] [--look .9] */
import { launch } from "./lib/cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; };
const OUT = arg("out", "/tmp/npcwar-gore"), T = arg("times", "0.3,2,6,14").split(",").map(Number), KILL = +arg("kill", 0);
mkdirSync(OUT, { recursive: true });
const rig = await launch({ rafBudget: 0, window: "900,620" }), files = [];
try {
  await rig.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 620, deviceScaleFactor: 1, mobile: false });
  await rig.open("games/battle.html", `auto=1&probe=1&slowmo=0&killcam=0&feel=0&arena=dunes&blood=1&${arg("q", "a=lion*1&b=men*2&bw=fists")}`);
  if (!(await rig.wait("window.__battle && __battle.audit().started", 240000, 300))) { console.log("never started", rig.errors.slice(0, 4)); process.exit(1); }
  await rig.evl("__battle.freeze(); __battle.advance(1, 1/60); 0", false);
  await rig.evl(`(() => { const s = document.createElement("style"); s.textContent = "body > *:not(canvas):not(#stage):not(#view){visibility:hidden!important} canvas{visibility:visible!important}"; document.head.appendChild(s);
    window.u = men.find(m => m.team === "${arg("team", "red")}" && !m.vehicle && m.group && m.group.visible); window.by = men.find(m => m.team !== u.team && !m.vehicle) || null;
    window.gx = u.pos.x; window.gz = u.pos.z;
    // the near flank, as the lens sees it
    window.hit = (y, along) => { const h = u.beast ? u.heading : 0, a = along || 0, r = u.beast ? (u.bodyW || .6) / 2 : 0.18; const g = u.group.position; return { x: g.x + Math.cos(h) * a + Math.cos(LY) * r, y: g.y + y, z: g.z + Math.sin(h) * a + Math.sin(LY) * r }; };
    window.LY = (u.beast ? u.heading : 0) + 1.57;
    window.look = () => { const S = u.char && u.char.skinSlots, p = S && S.torso ? new THREE.Box3().setFromObject(S.torso[0]).getCenter(new THREE.Vector3()) : u.group.position; setCamMode("free"); cam.wFocus.set(p.x, (u.dead ? -0.7 : 0) + MAP.groundAt(p.x, p.z) + ${arg("look", 0.9)} - 0.9, p.z); cam.wDist = ${arg("dist", 2.4)}; cam.wPitch = ${arg("pitch", 0.15)}; cam.wYaw = Math.PI / 2 - LY + ${arg("yaw", 0)}; cam.snap = true; __battle.advance(0.001, 1/60); }; look(); })()`, false);
  // nobody moves: this is a study of a wound
  await rig.evl(`men.forEach(m => { m.tgt = null; }); window._ps = men.map(m => [m, m.pos.x, m.pos.z]); window.hold = () => _ps.forEach(([m, x, z]) => { if (!m.dead) { m.pos.x = x; m.pos.z = z; } }); 0`, false);
  console.log("lens", await rig.evl("[cam.wYaw, CBZ.camera.position.x-u.pos.x, CBZ.camera.position.z-u.pos.z, Math.cos(LY), Math.sin(LY)].map(v=>+v.toFixed(2)).join()", false));
  console.log("do:", JSON.stringify(await rig.evl(`(() => { try { const r = (${arg("do", "0")}); return String(r); } catch (e) { return "threw " + e.stack; } })()`, false)));
  let t = 0, dead = false;
  for (const at of T) {
    while (t < at - 1e-6) { const d = Math.min(0.1, at - t); t += d; await rig.evl(`hold(); __battle.advance(${d}, 1/60); 0`, false); if (KILL && !dead && t >= KILL) { dead = true; await rig.evl("killMan(u, { by: by, cause: 'melee' }); 0", false); } }
    await rig.evl("look(); __battle.render(); 0", false);
    const p = await rig.send("Page.captureScreenshot", { format: "jpeg", quality: 90 }), f = `${OUT}/t${at}.jpg`; writeFileSync(f, Buffer.from(p.result.data, "base64")); files.push(f);
  }
  console.log("say:", JSON.stringify(await rig.evl(`(() => { try { return (${arg("say", "0")}); } catch (e) { return "threw " + e.message; } })()`, false)));
  spawnSync("python3", ["-c", `import sys
from PIL import Image
f=sys.argv[2:];I=[Image.open(x) for x in f];w,h=I[0].size
S=Image.new('RGB',(w*2,h*((len(f)+1)//2)))
for i,m in enumerate(I): S.paste(m,(i%2*w,i//2*h))
S.save(sys.argv[1],quality=88)`, `${OUT}/sheet.jpg`, ...files]);
  console.log("errors", JSON.stringify(rig.errors.slice(0, 5)));
} finally { await rig.close(); }
