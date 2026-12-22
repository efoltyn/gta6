#!/usr/bin/env node
/* tools/crash-film.mjs — CRASHES AS ROWS OF PICTURES. For whoever has the browser.

     node tools/crash-film.mjs <outdir>                          the six scenes, desktop, then two on the phone
     node tools/crash-film.mjs <outdir> --only film-pole,film-roll --no-phone
     node tools/crash-film.mjs <outdir> --only none --phone film-pole,film-truck

   Each scene is one row, <outdir>/<scene>.jpg: before | contact | one second
   after | at rest, and <scene>.json: what happened to each car, its parts and
   the people in it. The world is stepped by hand at 60 a second, so contact is
   the frame of contact. On the phone profile every frame round the contact is
   also timed (the step, and the drawing with the graphics card waited for):
   <outdir>/phone-<scene>.jpg and .json "frames". One boot per profile.
   tools/crash-page.js sets the scenes up (film-*). */
import path from "node:path"; import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from "node:fs"; import { execFileSync } from "node:child_process";
import { launch, sleep } from "./lib/cdp.mjs";
const arg = process.argv.slice(2), opt = (k, d) => { const i = arg.indexOf("--" + k); return i >= 0 ? arg[i + 1] : d; }, dir = arg[0]; if (!dir || dir[0] === "-") { console.log("usage: node tools/crash-film.mjs <outdir>"); process.exit(2); } mkdirSync(dir, { recursive: true });
const ALL = "film-truck,film-pole,film-roll,film-lamp,film-petrol,film-nobelt", list = (s) => String(s || "").split(",").filter((x) => x && x !== "none");
const src = readFileSync(new URL("./crash-page.js", import.meta.url), "utf8");
// in the page: the clock is ours, the game's own loop stands still
const RIG = `(() => { if (window.__film) return 1; const C = CBZ, gl = C.renderer.getContext(), px = new Uint8Array(4);
  window.requestAnimationFrame = () => 0; window.__speed = { step: (n) => { for (let i = 0; i < n; i++) { C.hitstop = 0; C.slowmo = 0; C.stepSim(1 / 60); } } };
  const aim = () => { const R = window.__crrun, q = window.__crcam && window.__crcam.on; if (!R || !q || R.still) return; const p = R.a.pos, k = 0.18; q.at = [q.at[0] + (p.x - q.at[0]) * k, R.y0 + 0.7, q.at[2] + (p.z - q.at[2]) * k]; };
  const cars = () => { const R = window.__crrun; return [R.a, R.b].filter(Boolean); }, met = () => { const R = window.__crrun; return R.a._crash && (R.a._crash.T > 0 || (R.a._crash.n || 0) > 0 || R.a._crash.hard > 0); };
  const rest = () => cars().every((c) => Math.hypot(c.vx || 0, c.vz || 0) < 0.05 && !(c._crash && c._crash.on && !c._crash.still));
  const frame = (time) => { const a = performance.now(); window.__speed.step(1); aim(); const b = performance.now(); if (!time) return null; C.renderer.render(C.scene, C.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return [+(b - a).toFixed(1), +(performance.now() - b).toFixed(1)]; };
  // (timed frames are drawn as the game draws them: what is still linking is left out, not waited for. Only the pictures wait.)
  const misses = () => { try { return C.shaderWarmAudit().misses.map((m) => (m.owner || m.name || m.type) + (m.held ? " (left out until linked)" : "")); } catch (e) { return []; } };
  window.__film = { ready: () => { for (let i = 0; i < 2; i++) { const q = window.__crcam.on, C1 = C.camera; if (q) { C1.position.set(...q.eye); C1.lookAt(...q.at); C1.updateMatrixWorld(true); if (C.playerChar && C.playerChar.group) C.playerChar.group.visible = false; } C.renderFrame(); } window.__film.m0 = misses().length; return 1; }, linked: () => JSON.stringify(misses().slice(window.__film.m0)), shot: () => { C.renderFrame(); return C.renderer.domElement.toDataURL("image/jpeg", 0.9); },
    toContact: (time) => { const f = []; for (let i = 0; i < 300 && !met(); i++) f.push(frame(time)); for (let i = 0; i < 2; i++) f.push(frame(time)); return JSON.stringify({ met: !!met(), f: time ? f.slice(-22) : [] }); },
    go: (n, time) => { const f = []; for (let i = 0; i < n; i++) f.push(frame(time && i < 45)); return JSON.stringify(f.filter(Boolean)); },
    // the last picture from the side that was hit, from wherever the other car is not in the way
    round: () => { const R = window.__crrun; if (!R.side || !R.b) return 0; const a = R.a, b = R.b, h = a.heading, L = [Math.cos(h), -Math.sin(h)], F = [Math.sin(h), Math.cos(h)], bh = b.heading, half = (b.dims.length || 5) / 2; let best = null;
      for (const t of [-1.0, -0.6, 0, 0.6, 1.0]) for (const r of [4.6, 5.8]) { const x = a.pos.x + (L[0] * Math.cos(t) + F[0] * Math.sin(t)) * r, z = a.pos.z + (L[1] * Math.cos(t) + F[1] * Math.sin(t)) * r; let gap = 99;
        for (let k = 0; k <= 1; k += 0.1) { const px = x + (a.pos.x - x) * k * 0.7, pz = z + (a.pos.z - z) * k * 0.7, dx = px - b.pos.x, dz = pz - b.pos.z, f = Math.abs(dx * Math.sin(bh) + dz * Math.cos(bh)) - half, u = Math.abs(dx * Math.cos(bh) - dz * Math.sin(bh)) - 1.4; gap = Math.min(gap, Math.max(f, u)); }
        const s = Math.min(gap, 1.2) - Math.abs(t) * 0.25; if (!best || s > best[0]) best = [s, x, z]; }
      window.__crcam.on = { eye: [best[1], R.y0 + 1.75, best[2]], at: [a.pos.x, R.y0 + 0.65, a.pos.z] }; return 1; },
    toRest: (max) => { let i = 0; for (; i < max && !rest(); i++) frame(false); return i; }, facts: () => JSON.stringify(window.__crrun.J()) };
  return 1; })()`;
async function run(profile, scenes) {
  if (!scenes.length) return; const phone = profile === "phone", W = phone ? 390 : 960, H = phone ? 760 : 600;
  const rig = await launch({ rafBudget: 0, gpu: "real", window: `${W},${H}` }), kill = setTimeout(async () => { console.log("TIMEOUT"); try { await rig.close(); } catch (e) {} process.exit(2); }, 1500000);
  try {
    await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: phone ? 2 : 1, mobile: phone }); if (phone) await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await rig.open("index.html", "seed=90210&mode=city&cfg_PAUSE_ON_HIDDEN=0" + (phone ? "&device=phone" : "")); await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 240000, 400);
    await rig.evl("document.getElementById('playBtn').click(), 1"); await rig.wait("CBZ.game && CBZ.game.state==='playing' && CBZ.city && CBZ.city.arena && CBZ.crashPhys", 300000, 800); await sleep(9000);
    await rig.evl(RIG);
    for (const s of scenes) {
      const t = Date.now(), name = (phone ? "phone-" : "") + s, shots = []; let v = "";
      const shot = async () => { const u = String(await rig.evl("__film.shot()")); const f = path.join(dir, `.${name}-${shots.length}.jpg`); writeFileSync(f, Buffer.from(u.slice(u.indexOf(",") + 1), "base64")); shots.push(f); };
      await rig.evl(`window.__cr=${JSON.stringify(s)}; window.__crfilm=1; window.__crrun=null; window.__out=null; Promise.resolve((0,eval)(${JSON.stringify(src)})).then(r=>{window.__out=r}, e=>{window.__out='ERR '+(e&&e.stack||e)}); 1`);
      for (let i = 0; i < 600 && !v; i++) { await sleep(400); v = await rig.evl("window.__out || ''"); }
      if (!/^\{/.test(v) || !(await rig.evl("!!(window.__crrun && window.__crrun.a)"))) { console.log(name, "NOT SET UP", String(v).slice(0, 400)); continue; }
      await rig.evl("__film.ready()"); await sleep(900); await rig.evl("__film.ready()"); await shot();             // before, from where the rest is taken (the first drawing of the place also uploads it)
      const c = JSON.parse(await rig.evl(`__film.toContact(${phone})`)); await shot();
      const f1 = JSON.parse(await rig.evl(`__film.go(58, ${phone})`)); await shot();
      const n = await rig.evl("__film.toRest(720)"); await rig.evl(`__film.round(), __film.go(${/petrol|nobelt|roll/.test(s) ? 100 : 20}, false)`); await shot();
      const linked = JSON.parse(await rig.evl("__film.linked()")), facts = JSON.parse(await rig.evl("__film.facts()")), frames = c.f.concat(f1), med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1], sum = frames.map((q) => q[0] + q[1]);
      const cost = phone && sum.length ? { usualMs: med(sum.slice(0, 18)), worstMs: Math.max(...sum), over33: sum.filter((x) => x > 33).length, over50: sum.filter((x) => x > 50).length, worstStep: Math.max(...frames.map((q) => q[0])), worstDraw: Math.max(...frames.map((q) => q[1])), contactAt: c.f.length - 3, linkedDuringIt: linked, frames } : undefined;
      writeFileSync(path.join(dir, name + ".json"), JSON.stringify(Object.assign({ scene: s, met: c.met, atRestAfter: +((n + 60) / 60).toFixed(1), cost }, facts), null, 1));
      execFileSync("python3", ["-c", `
import sys
from PIL import Image, ImageDraw
fs=sys.argv[2:]; ims=[Image.open(f).convert("RGB") for f in fs]; h=420; ims=[i.resize((round(i.width*h/i.height),h)) for i in ims]
S=Image.new("RGB",(sum(i.width for i in ims)+6*3,h),(20,20,20)); x=0; d=ImageDraw.Draw(S)
for i,t in zip(ims,["before","contact","after 1 s","at rest"]): S.paste(i,(x,0)); d.rectangle((x+6,6,x+14+7*len(t),24),fill=(0,0,0)); d.text((x+10,9),t,fill=(255,255,255)); x+=i.width+6
S.save(sys.argv[1],quality=90)`, path.join(dir, name + ".jpg"), ...shots]); shots.forEach((f) => unlinkSync(f));
      console.log(name.padEnd(18), c.met ? "met" : "NEVER MET", `${((Date.now() - t) / 1000).toFixed(0)} s`, cost ? `usual ${cost.usualMs.toFixed(1)} ms, worst ${cost.worstMs.toFixed(1)}, ${cost.over33} frames over 33, ${cost.over50} over 50; worst step ${cost.worstStep}, worst draw ${cost.worstDraw}; linked during it: ${linked.length ? linked.join(", ") : "nothing"}` : "");
    }
    console.log(profile, "page errors:", JSON.stringify((rig.errors || []).slice(0, 5)).slice(0, 700));
  } catch (e) { console.log("FAILED", String((e && e.message) || e).slice(0, 400)); } finally { clearTimeout(kill); try { await rig.close(); } catch (e) {} }
}
await run("desktop", list(opt("only", ALL)));
if (!arg.includes("--no-phone")) await run("phone", list(opt("phone", "film-pole,film-truck")));
process.exit(0);
