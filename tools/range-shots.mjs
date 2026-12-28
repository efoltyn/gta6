#!/usr/bin/env node
/* tools/range-shots.mjs: the two mountain ranges as a player sees them, always from the same twelve places.

     node tools/range-shots.mjs                                   all twelve, into tools/shots/range
     node tools/range-shots.mjs --only drive,city-town --out DIR     these, in this order
     node tools/range-shots.mjs --root ../other-checkout --out DIR    the same places in another checkout
     --phone     a phone's settings and its picture, and what a frame costs there

   It boots Frontier (up to 4 GB of memory), then Gang City round Mount Mercy (2 GB), puts the player down, lets the
   streamer finish what would stand a few seconds later, and keeps the game's own frame. A picture that is in DIR
   already is not taken again, so a run that was cut short goes on where it stopped. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const arg = (name, or) => { const i = process.argv.indexOf("--" + name); return i < 0 ? or : process.argv[i + 1]; };
const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ROOT = path.resolve(arg("root", HERE)), PHONE = process.argv.includes("--phone");
const OUT = path.resolve(arg("out", path.join(HERE, "tools/shots/range"))), ONLY = arg("only") && arg("only").split(",");
const [W, H] = PHONE ? [844, 390] : [1280, 720];

// eye: metres over the ground under the lens. stand: where the player is, when it is not under the lens
const WORLDS = [
  { query: "mode=city&frontier=1&seed=90210", cams: [
    { id: "juniper", pos: [8, 0, -1010], eye: 2.1, look: [-160, 190, -2300], fov: 50 },
    { id: "horn", pos: [430, 0, -1330], eye: 2, look: [880, 260, -1990], fov: 56 },
    { id: "drive", pos: [62, 0, -1500], eye: 2.1, look: [-150, 140, -2350], fov: 60 },
    { id: "pass", pos: [20, 0, -2080], eye: 2.1, look: [-460, 330, -2300], fov: 66 },
    { id: "town", pos: [-190, 0, -2830], eye: 1.8, look: [-520, 150, -2560], fov: 60 },
    { id: "run", pos: [-560, 0, -2578], eye: 1.8, look: [-880, 470, -2250], fov: 66 },
    { id: "red", pos: [2300, 0, -2905], eye: 1.9, look: [1800, 190, -2560], fov: 66 },
    { id: "heli", pos: [-60, 190, -1500], look: [-400, 190, -2300], fov: 60, stand: [30, -1600] },
    { id: "westair", pos: [-2700, 520, -1250], look: [-1100, 230, -2400], fov: 55, stand: [-2400, -1500] },
  ] },
  { query: "mode=city&seed=90210&slice=mercy", cams: [
    { id: "city-town", pos: [585, 0, -3575], eye: 1.8, look: [400, 150, -4200], fov: 64 },
    { id: "city-lake", pos: [180, 0, -3672], eye: 1.8, look: [330, 130, -4150], fov: 66 },
    { id: "city-heli", pos: [900, 520, -2900], look: [200, 200, -5000], fov: 58 },
  ] },
];

const { launch, sleep } = await import(pathToFileURL(path.join(ROOT, "tools/lib/cdp.mjs")).href);
fs.mkdirSync(OUT, { recursive: true });
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0) + " s", ...a);

async function boot(rig, query) {
  await rig.open("index.html?" + query + (PHONE ? "&device=phone" : ""));
  if (!await rig.wait("CBZ.game && CBZ.stepSim && document.getElementById('playBtn')", 900000)) throw new Error("the page never came up: " + rig.errors.slice(0, 3).join(" ; "));
  await rig.evl(`(()=>{ CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; const b = document.querySelector('[data-mode="city"]'); if (b) b.click(); })()`);
  for (const end = Date.now() + 1200000; ;) {
    if (await rig.evl(`(()=>{ if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true; const b = document.getElementById("playBtn"); if (b) b.click(); return false; })()`)) break;
    if (Date.now() > end) throw new Error("the game never began");
    await sleep(500);
  }
  // no loop of its own from here on: the simulation is stepped by hand, nothing is drawn but the pictures
  await rig.evl(`(async()=>{ ${PHONE ? "" : "CBZ.setQualityLevel && CBZ.setQualityLevel(3);"} await new Promise(r => setTimeout(r, 4000)); CBZ.setFPS && CBZ.setFPS(false);
    window.requestAnimationFrame = () => 0; CBZ.dayPhase && CBZ.dayPhase(0.42); for (let i = 0; i < 20; i++) CBZ.stepSim(1/30);
    const R = CBZ.renderer; window.__draw = R.render; R.render = () => {}; for (const el of document.body.children) if (el !== R.domElement && !el.contains(R.domElement)) el.style.visibility = "hidden"; })()`, true);
}

// in the page
const SHOOT = async function (c, time) {
  const CBZ = window.CBZ, THREE = window.THREE, R = CBZ.renderer, g = CBZ.camera, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ground = (x, z) => Math.max(...[CBZ.floorAt, CBZ.cityGroundHeight, CBZ.frontier && CBZ.frontier.height, CBZ.mercy && CBZ.mercy.height].map((f) => { try { const h = f ? +f(x, z) : NaN; return h < 3000 ? h : -1e9; } catch (e) { return -1e9; } }));
  const at = c.stand || [c.pos[0], c.pos[2]], eye = new THREE.Vector3(c.pos[0], c.eye == null ? c.pos[1] : ground(c.pos[0], c.pos[2]) + c.eye, c.pos[2]);
  CBZ.player.pos.set(at[0], Math.max(0.2, ground(at[0], at[1])), at[1]);
  for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30);
  for (const a of CBZ.always) if (a.order <= -99) a.fn(0);                 // (what was left out for the lens behind the player comes back: core/viewscope.js)
  const lens = () => { g.position.copy(eye); g.fov = c.fov; g.near = 0.2; g.lookAt(...c.look); g.updateProjectionMatrix(); g.updateMatrixWorld(true); };
  lens(); for (let n = 0; CBZ.streamTick && !CBZ.streamTick(true, 60) && n < 4000; n++) await wait(0);
  // what follows the lens every frame (haze, tiles, far forms, culling), long enough for the slowest of it
  for (let i = 0; i < 17; i++) {
    lens(); CBZ._matrixOwnStamp = (CBZ._matrixOwnStamp || 0) + 1;
    for (const a of CBZ.always) if ((a.order > 3.5 && a.order < 3.7) || (a.order > 91.4 && a.order < 92) || (a.order >= 94 && a.order < 94.3) || (a.order > 97.2 && a.order < 97.4)) a.fn(1 / 30);
    if (i % 5 === 0) await wait(300);
  }
  if (CBZ.frontier && CBZ.frontier.rangeLook) CBZ.frontier.rangeLook.tick();
  lens(); if (CBZ.skySync) CBZ.skySync();
  const body = CBZ.playerChar && CBZ.playerChar.group, up = body && body.parent; if (up) up.remove(body);
  const defer = R.cbzDeferUnlinked, may = R.cbzFreshMay, draw = () => window.__draw.call(R, CBZ.scene, g); R.cbzDeferUnlinked = false; R.cbzFreshMay = () => true;
  draw(); R.info.autoReset = false; R.info.reset(); draw();
  const out = { id: c.id, draws: R.info.render.calls, triangles: R.info.render.triangles, url: R.domElement.toDataURL("image/jpeg", 0.93) };
  if (time) { const gl = R.getContext(), px = new Uint8Array(4), T = []; for (let k = 0; k < time; k++) { const a = performance.now(); draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); T.push(performance.now() - a); } T.sort((a, b) => a - b); out.ms = +T[0].toFixed(1); }
  R.info.autoReset = true; R.cbzDeferUnlinked = defer; R.cbzFreshMay = may; if (up) up.add(body);
  return out;
};

let failed = 0;
for (const w of WORLDS) {
  const cams = (ONLY ? ONLY.map((id) => w.cams.find((c) => c.id === id)) : w.cams).filter((c) => c && !fs.existsSync(path.join(OUT, c.id + ".jpg"))); if (!cams.length) continue;
  const rig = await launch({ rafBudget: 0, window: W + "," + (H + 90) });
  try {
    await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await boot(rig, w.query); log("in the game:", w.query);
    for (const c of cams) {
      const r = await rig.evl(`(${SHOOT})(${JSON.stringify(c)}, ${PHONE ? 7 : 0})`, true); if (!r || !r.url) { failed++; log(c.id, "FAILED", rig.errors.slice(-2)); if (!r) break; continue; }
      fs.writeFileSync(path.join(OUT, c.id + ".jpg"), Buffer.from(r.url.split(",")[1], "base64")); delete r.url; log(JSON.stringify(r));
    }
    if (rig.errors.length) log(rig.errors.length + " errors in the page:", rig.errors.slice(0, 3));
  } catch (e) { failed++; log(String(e && e.message || e)); } finally { await rig.close(); }
}
process.exit(failed ? 1 : 0);
