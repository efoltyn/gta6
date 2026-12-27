#!/usr/bin/env node
// Is the Mercy Range there from every distance a man on foot sees it from? Each
// view is drawn with the range and without it, and the pixels that differ are
// counted: hidden, culled, clipped, see-through or lost in the fog all show.
// Boots the piece of the city round it (?slice=mercy), the terrain is whole there.

import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SHOTS = path.join(ROOT, "tools/shots");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const serverPort = 9160 + Math.floor(Math.random() * 80);
const debugPort = 10160 + Math.floor(Math.random() * 80);
const profile = `/tmp/cbz-mount-mercy-${debugPort}`;
const chromePath = process.env.CBZ_CHROME || (process.platform === "darwin"
  ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
  : "/opt/pw-browsers/chromium");

await mkdir(SHOTS, { recursive: true });
await rm(profile, { recursive: true, force: true });
const server = spawn("python3", [path.join(ROOT, "tools/devserver.py")], {
  env: { ...process.env, PORT: String(serverPort) }, stdio: "ignore",
});
const base = `http://127.0.0.1:${serverPort}/?mode=city&seed=90210&slice=mercy`;
const chrome = spawn(chromePath, [
  "--headless=new", "--no-sandbox", "--disable-dev-shm-usage",
  "--enable-unsafe-swiftshader", "--enable-webgl", "--mute-audio",
  "--window-size=1440,900", `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${profile}`, base,
], { stdio: "ignore" });

let ws = null, nextId = 1;
const pending = new Map();
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
    const timeout = setTimeout(() => {
      if (!pending.has(id)) return;
      pending.delete(id);
      reject(new Error(`${method} timed out`));
    }, 240000);
    if (timeout.unref) timeout.unref();
  });
}
async function evaluate(expression) {
  const out = await send("Runtime.evaluate", {
    expression, returnByValue: true, awaitPromise: true,
  });
  if (out && out.exceptionDetails) {
    throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text || "browser evaluation failed");
  }
  return out && out.result && out.result.value;
}

try {
  let page = null;
  for (let i = 0; i < 120 && !page; i++) {
    try {
      const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
      page = pages.find((p) => p.type === "page" && p.url.startsWith(new URL(base).origin));
    } catch (_) {}
    if (!page) await sleep(250);
  }
  if (!page) throw new Error("Chrome page did not become available");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);
    if (!msg.id || !pending.has(msg.id)) return;
    const p = pending.get(msg.id); pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
  });
  await send("Runtime.enable");
  await send("Page.enable");

  for (let i = 0; i < 480; i++) {
    if (await evaluate("!!(window.CBZ && CBZ.game && document.getElementById('playBtn'))")) break;
    await sleep(250);
  }
  await evaluate("(() => { if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN=false; return true; })()");
  let playing = false;
  for (let i = 0; i < 900 && !playing; i++) {
    await evaluate("(() => { const b=document.getElementById('playBtn'); if(b)b.click(); return true; })()");
    await sleep(500);
    playing = !!(await evaluate("CBZ.game && CBZ.game.state === 'playing'"));
  }
  if (!playing) throw new Error("city did not enter playing state");
  await sleep(6500);

  await evaluate(`(() => {
    if (CBZ.setFPS) CBZ.setFPS(false);
    if (CBZ.dayPhase) CBZ.dayPhase(0.36);
    if (!CBZ.renderer.__mountMercyAudit) {
      const original = CBZ.renderer.render.bind(CBZ.renderer);
      CBZ.renderer.render = function (scene, camera) {
        const q = window.__mountMercyCamera;
        if (q && camera) {
          camera.position.set(q[0], q[1], q[2]);
          camera.lookAt(q[3], q[4], q[5]);
          camera.updateMatrixWorld(true);
          const skyRig = CBZ.skyDome && CBZ.skyDome.parent;
          if (skyRig) { skyRig.position.copy(camera.position); skyRig.updateMatrixWorld(true); }
        }
        return original(scene, camera);
      };
      CBZ.renderer.__mountMercyAudit = true;
    }
    return true;
  })()`);

  // away: metres south of the foot of the run. turn: metres beside the summit that the camera looks at, least: the share of the picture that must be mountain
  const views = [
    { label: "near", away: 350, turn: 0, least: 0.05 },
    { label: "mid", away: 850, turn: 0, least: 0.03 },
    { label: "airfield", away: 1300, turn: 0, least: 0.02 },
    { label: "far", away: 1600, turn: 0, least: 0.015 },
    { label: "far-limit", away: 1900, turn: 0, least: 0.012 },
    // the range at the right edge of the picture: what is culled by a wrong bound goes here first
    { label: "camera-edge", away: 1300, turn: -1000, least: 0.008 },
  ];
  const samples = [];
  for (const view of views) {
    await evaluate(`(() => {
      const M=CBZ.mercy, top=M.summits[0], x=M.run.x(M.run.z1), z=M.run.z1+${view.away}, y=CBZ.floorAt ? (+CBZ.floorAt(x,z)||0) : 0;
      CBZ.player._aircraft=null; CBZ.player.driving=null; CBZ.player.pos.set(x, y, z);
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
      window.__mountMercyCamera=[x, y+${Math.min(92, 38 + view.away * 0.022)}, z, top.x+(${view.turn}), 90, top.z];
      return true;
    })()`);
    await sleep(1250);
    const state = JSON.parse(await evaluate(`JSON.stringify((() => {
      const R=CBZ.renderer, land=CBZ.scene.getObjectByName("Mercy Range land"), W=360, H=225, n=W*H*4;
      if (!land) return { label:${JSON.stringify(view.label)}, seen:0, squares:0, material:null };
      const to=new THREE.WebGLRenderTarget(W,H), a=new Uint8Array(n), b=new Uint8Array(n);
      const shot=(px)=>{ R.setRenderTarget(to); R.render(CBZ.scene,CBZ.camera); R.readRenderTargetPixels(to,0,0,W,H,px); R.setRenderTarget(null); };
      shot(a); const was=land.visible; land.visible=false; shot(b); land.visible=was; to.dispose();
      let seen=0; for (let i=0;i<n;i+=4) if (Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>12) seen++;
      const squares=land.children.filter(o=>o.isMesh&&o.name==="Mercy Range"), m=squares[0]&&squares[0].material;
      return { label:${JSON.stringify(view.label)}, away:${view.away}, seen:+(seen/(W*H)).toFixed(4), squares:squares.filter(o=>o.visible).length, cameraFar:CBZ.camera.far,
        material:m ? { type:m.type, transparent:!!m.transparent, opacity:m.opacity, depthWrite:!!m.depthWrite, fog:!!m.fog } : null };
    })())`));
    samples.push(state);
    if (view.label === "near" || view.label === "airfield" || view.label === "far-limit" || view.label === "camera-edge") {
      const shot = await send("Page.captureScreenshot", { format: "png" });
      await writeFile(path.join(SHOTS, `mount-mercy-${view.label}.png`), Buffer.from(shot.data, "base64"));
    }
  }

  const groomed = await evaluate("(() => { const M=CBZ.mercy, r=M.run, z=(r.z0+r.z1)/2, on=CBZ.snowLook&&CBZ.snowLook.onRun; return !!on && !!on(r.x(z),z) && !on(r.x(z)+r.half+20,z); })()");
  const failures = [];
  for (const [i, s] of samples.entries()) if (!(s.seen >= views[i].least)) failures.push(`${s.label}: the mountain covers ${s.seen} of the picture, less than ${views[i].least}`);
  const material = samples[0] && samples[0].material;
  if (!material || material.transparent || material.opacity !== 1 || !material.depthWrite) failures.push("mountain material is not fully opaque/depth-writing");
  if (!groomed) failures.push("the run is not groomed snow");
  console.log(JSON.stringify({ samples, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  if (chrome) chrome.kill("SIGTERM");
  if (server) server.kill("SIGTERM");
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
