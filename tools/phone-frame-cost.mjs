/* Gang City sim cost per source file on a phone profile (iPhone UA, mobile
   viewport, touch, no drawing): every updater and always-runner is timed over
   N stepped frames and mapped back to its file through the function's source
   location. Pair it with docs/old-code/files.csv to see which old code the
   phone actually pays for.
     node tools/phone-frame-cost.mjs [out.json] [frames=600] */
import { launch, sleep, ROOT } from "./lib/cdp.mjs";
import fs from "fs";
import path from "path";
const OUT = process.argv[2] || "phone-frame-cost.json";
const FRAMES = +(process.argv[3] || 600);
const rig = await launch({ rafBudget: 0 });
try {
  const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
  await rig.send("Emulation.setUserAgentOverride", { userAgent: UA, platform: "iPhone" });
  await rig.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await rig.open("index.html", "seed=90210&cfg_RENDER_FRAMES=0&cfg_PAUSE_ON_HIDDEN=0");
  const t0 = Date.now();
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 300000, 400);
  await rig.evl("document.getElementById('playBtn').click(), 1");
  await rig.wait("CBZ.game && CBZ.game.state==='playing' && CBZ.city && CBZ.city.arena", 400000, 1000);
  console.log("built", ((Date.now() - t0) / 1000).toFixed(0), "s; device", await rig.evl("CBZ.deviceClass"));
  // let the streamer and the first-minute work settle on the live loop
  for (let i = 0; i < 90; i++) {
    await rig.evl("(CBZ.game.state!=='playing' && CBZ.resumeGame && CBZ.resumeGame()), 1");
    const s = await rig.evl("(s => s ? `built ${s.built} parked ${s.parked} queued ${s.queued}` : '')(CBZ.streamStats)");
    if (i % 10 === 0) console.log("settle", i, s);
    await sleep(1000);
  }
  // wrap every runner
  const n = await rig.evl(`(() => {
    const T = window.__tax = { list: [] };
    const wrap = (arr, kind) => arr.forEach((u, i) => {
      if (u.__orig) return;
      const f = u.fn, rec = { kind, order: u.order, ms: 0, calls: 0, max: 0 };
      T.list.push(rec); rec.fn = f;
      u.__orig = f;
      u.fn = function (dt) { const a = performance.now(); try { return f.call(this, dt); } finally { const d = performance.now() - a; rec.ms += d; rec.calls++; if (d > rec.max) rec.max = d; } };
    });
    wrap(CBZ.updaters, "update"); wrap(CBZ.always, "always");
    return T.list.length;
  })()`);
  console.log("runners", n);
  // warm 60 frames, reset, measure
  await rig.evl(`(() => { if (CBZ.game.state!=='playing' && CBZ.resumeGame) CBZ.resumeGame(); for (let i = 0; i < 60; i++) CBZ.stepSim(1/60); for (const r of __tax.list) { r.ms = 0; r.calls = 0; r.max = 0; } return 1; })()`);
  const tw = Date.now();
  for (let k = 0; k < FRAMES / 60; k++) {
    await rig.evl(`(() => { if (CBZ.game.state!=='playing' && CBZ.resumeGame) CBZ.resumeGame(); for (let i = 0; i < 60; i++) CBZ.stepSim(1/60); return 1; })()`);
  }
  console.log("measured", FRAMES, "frames in", ((Date.now() - tw) / 1000).toFixed(1), "s; state", await rig.evl("CBZ.game.state"));
  // map each runner to its file: function location -> script source head -> file
  await rig.send("Debugger.enable");
  const heads = new Map();
  const files = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").match(/src\/[^"?]+\.js/g);
  const fileHead = files.map(f => { try { return [f, fs.readFileSync(path.join(ROOT, f), "utf8").slice(0, 400)]; } catch { return [f, ""]; } });
  const rows = [];
  for (let i = 0; i < n; i++) {
    const r = await rig.evl(`(() => { const x = __tax.list[${i}]; return { kind: x.kind, order: x.order, ms: x.ms, calls: x.calls, max: x.max }; })()`);
    const h = await rig.send("Runtime.evaluate", { expression: `__tax.list[${i}].fn` });
    let file = "?", line = -1;
    const oid = h.result && h.result.result && h.result.result.objectId;
    if (oid) {
      const p = await rig.send("Runtime.getProperties", { objectId: oid, ownProperties: false });
      const loc = ((p.result && p.result.internalProperties) || []).find(q => q.name === "[[FunctionLocation]]");
      if (loc) {
        const { scriptId, lineNumber } = loc.value.value;
        line = lineNumber + 1;
        if (!heads.has(scriptId)) {
          const src = await rig.send("Debugger.getScriptSource", { scriptId });
          const head = ((src.result && src.result.scriptSource) || "").slice(0, 400);
          const m = fileHead.find(([, fh]) => fh && fh === head);
          heads.set(scriptId, m ? m[0] : "?inline");
        }
        file = heads.get(scriptId);
      }
    }
    rows.push({ ...r, file, line, perFrame: r.ms / FRAMES });
  }
  fs.writeFileSync(OUT, JSON.stringify({ frames: FRAMES, rows }, null, 1));
  const byFile = {};
  for (const r of rows) byFile[r.file] = (byFile[r.file] || 0) + r.perFrame;
  const tot = Object.values(byFile).reduce((a, b) => a + b, 0);
  console.log("total sim ms/frame", tot.toFixed(2));
  for (const [f, ms] of Object.entries(byFile).sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(ms.toFixed(3).padStart(8), f);
  console.log("errors", JSON.stringify(rig.errors.slice(0, 5)).slice(0, 600));
} finally { await rig.close(); }
