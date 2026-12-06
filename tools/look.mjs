#!/usr/bin/env node
/* look.mjs — shoot a `ba` preset's subjects on ONE tree, fast (the Mac's real
   GPU), one PNG per subject. It runs the preset's own stage() in the page the
   same way `ba` does, so a view that looks right here looks right in the book.

     node tools/look.mjs --preset <preset.mjs> --out <dir> [--root <tree>]
                   [--subjects a,b] [--side before|after] [--w 1180 --h 700]
                   [--phone]       run the game's phone profile (iPhone UA + touch): half the
                                   memory of desktop (1.8 vs 3.4 GB measured), phone quality,
                                   shipped terrain bakes; use it for play checks
                   [--eval "js"]   run an expression after the last shot and print its JSON
                                   (e.g. --eval "JSON.stringify(CBZ.city.arena.lots.length)")

   --root is the checkout to SERVE (its tools/lib/cdp.mjs is the rig). It
   defaults to the checkout this file is in; point it at another tree (say a
   worktree of the previous commit) to see how the same views looked there. */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith("--")) { const k = a.slice(2), v = process.argv[i + 1]; if (v == null || v.startsWith("--")) args[k] = true; else { args[k] = v; i++; } }
}
if (!args.preset || !args.out) { console.error("usage: look.mjs --preset <file> --out <dir> [--root <tree>] [--subjects a,b] [--side after] [--eval js]"); process.exit(2); }
const ROOT = path.resolve(String(args.root || path.dirname(path.dirname(fileURLToPath(import.meta.url)))));
const { launch, sleep } = await import(pathToFileURL(path.join(ROOT, "tools/lib/cdp.mjs")).href);
const preset = (await import(pathToFileURL(path.resolve(String(args.preset))).href + "?t=" + Date.now())).default;
const OUT = path.resolve(String(args.out));
fs.mkdirSync(OUT, { recursive: true });
const W = Number(args.w) || (preset.viewport && preset.viewport.width) || 1180;
const H = Number(args.h) || (preset.viewport && preset.viewport.height) || 700;
const side = String(args.side || "after");
const only = args.subjects ? new Set(String(args.subjects).split(",")) : null;
const subjects = (preset.subjects || []).filter((s) => !only || only.has(s.id));
if (!subjects.length) { console.error("no subjects to shoot"); process.exit(2); }

function callableSource(fn) {
  const text = String(fn).trim();
  const isExpression = /^(async\s+)?function\b/.test(text) || /^\(/.test(text) || /^(async\s+)?[A-Za-z_$][\w$]*\s*=>/.test(text);
  return isExpression ? text : `Object.values({${text}})[0]`;
}

const rig = await launch({ rafBudget: 0, gpu: "real", window: `${W},${H}` });
let failed = 0;
try {
  const phone = !!args.phone;
  await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: phone });
  if (phone) {
    await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
    await rig.send("Emulation.setUserAgentOverride", { platform: "iPhone",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1" });
  }
  const query = new URLSearchParams(preset.urlParams || {}).toString();
  await rig.open(preset.page || "index.html", query);
  const t0 = Date.now();
  const ready = await rig.wait(preset.readyExpression || "document.readyState==='complete'", 300000, 300);
  if (!ready) throw new Error("page never became ready: " + preset.readyExpression);
  if (preset.initScript) console.error("note: preset.initScript is not run by look.mjs");
  for (const subject of subjects) {
    const input = { subject, side, sourceUrl: rig.origin, width: W, height: H,
      frame: { id: phone ? "phone" : "desktop", width: W, height: H, dsf: 1, mobile: phone },
      beforeLabel: preset.beforeLabel || "BEFORE", afterLabel: preset.afterLabel || "AFTER", referenceStage: null };
    let res = null;
    try { res = await rig.evl(`(${callableSource(preset.stage)})(${JSON.stringify(input)})`, true); }
    catch (e) { res = { ok: false, err: "stage threw: " + (e && e.message || e) }; }
    await sleep(120);
    const shot = await rig.send("Page.captureScreenshot", { format: "png" });
    const data = shot.result && shot.result.data;
    const file = path.join(OUT, `${subject.id}.${side}.png`);
    if (data) fs.writeFileSync(file, Buffer.from(data, "base64"));
    if (!res || res.ok !== true) failed++;
    console.log(`${res && res.ok === true ? "ok  " : "FAIL"} ${subject.id}  ${file}${res && res.ok !== true ? "  " + JSON.stringify(res) : ""}  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  if (args.eval) {
    try { console.log("eval:", await rig.evl(String(args.eval), true)); } catch (e) { console.log("eval threw:", e && e.message || e); }
  }
  const errs = rig.errors.slice(0, 12);
  console.log(errs.length ? "page errors: " + JSON.stringify(errs).slice(0, 3000) : "page errors: none");
} finally { await rig.close(); }
process.exit(failed ? 1 : 0);
