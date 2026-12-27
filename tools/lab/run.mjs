#!/usr/bin/env node
/* tools/lab/run.mjs — run one lab kit in headless Chrome (SwiftShader, no GPU)
   and print numbers. The standalone door: no shot service, no testbus, one
   Chrome (borrowed from the shot pool when it is up, else launched).

     node tools/lab/run.mjs --kit person-chair                 boot + run the kit's script + probe
     node tools/lab/run.mjs --kit building --params 'style=brick&lot=corner'
     node tools/lab/run.mjs --kit car-chair --frames 0,1,2,3 --cam side   + a contact sheet
     node tools/lab/run.mjs --all                              every kit: boot ms, scripts, verdict
     node tools/lab/run.mjs --kit standoff --json              the whole probe as JSON
     node tools/lab/run.mjs --kit person-chair --boot-only     just the boot (ms, scripts, errors)
     node tools/lab/run.mjs --films deaths,windscreen --out DIR            every film these kits list, one filmstrip each: DIR/<name>-after.jpg
         --only a,b    just these    --as before    the end of the file names    --t, --cam, --size: other moments, another place, bigger
         --tree DIR    the game of another checkout under this checkout's lab: the same films of an older game

   --keep leaves the Chrome up and reuses it next time (state in os.tmpdir()),
   which is how a builder iterates: ~0.3-1 s a run after the first.
   --seconds N runs N sim seconds instead of the kit's duration.
   Exit 0 when the probe says ok, 1 when it says not, 2 on a boot failure. */
import { readFileSync, writeFileSync, mkdirSync, existsSync, unlinkSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { launchChrome, attachChrome, serve } from "../testbus/browser.mjs";
import { buildManifest, listKits } from "./deps.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const a = process.argv.slice(2);
const arg = (k, d) => { const i = a.indexOf(k); return i >= 0 && a[i + 1] != null ? a[i + 1] : d; };
const flag = (k) => a.includes(k);
const KEEP = path.join(os.tmpdir(), "cbz-lab-chrome.json");

async function chrome() {
  if (flag("--keep") && existsSync(KEEP)) {
    try { const s = JSON.parse(readFileSync(KEEP, "utf8")); process.kill(s.pid, 0); return { B: await attachChrome(s.dbg, s.pid), borrowed: true }; } catch (_) { try { unlinkSync(KEEP); } catch (_) {} }
  }
  // the shot service's pool, when it is up: one browser pool per machine
  try {
    const st = JSON.parse(readFileSync(path.join(os.homedir(), "harness/out/gta6/testbus/shot/status.json"), "utf8"));
    const c = (st.chromes || []).find((x) => x && x.dbg && !x.busy);
    if (c && st.pid) { process.kill(st.pid, 0); return { B: await attachChrome(c.dbg, c.pid), borrowed: true }; }
  } catch (_) {}
  const B = await launchChrome();
  if (flag("--keep")) writeFileSync(KEEP, JSON.stringify({ dbg: B.dbg, pid: B.pid }));
  return { B, borrowed: false, launchMs: B.startMs };
}

export async function runKit(B, origin, kit, opts = {}) {
  const pg = await B.newPage();
  const t0 = Date.now();
  try {
    const u = new URL("lab.html", origin);
    u.searchParams.set("kit", kit);
    for (const [k, v] of new URLSearchParams(opts.params || "")) u.searchParams.set(k, v);
    await pg.send("Page.navigate", { url: u.href });
    let ready = null;
    for (let i = 0; i < 600; i++) {
      ready = await pg.evl("window.__lab && __lab.boot ? {ready: __lab.ready, error: __lab.error} : null", 30e3).catch(() => null);
      if (ready) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    const wallBootMs = Date.now() - t0;
    const boot = await pg.evl("__lab.boot", 30e3).catch(() => null);
    const out = { kit, params: opts.params || "", wallBootMs, boot, ready: !!(ready && ready.ready), error: ready ? ready.error : "no __lab after 30 s", pageErrors: pg.errors.slice(0, 12) };
    if (!out.ready || opts.bootOnly) return out;
    const tr = Date.now();
    const secs = opts.seconds != null ? +opts.seconds : await pg.evl("(__lab.kit && __lab.kit.duration) || 5");
    const frames = [];
    const want = (opts.frames || []).map(Number).sort((x, y) => x - y);
    const cams = opts.cams || ["3q"];
    for (const ft of want) {
      if (ft > secs) break;
      await pg.evl(`__lab.runTo(${ft})`, 120e3);
      for (const cam of cams) {
        const r = await pg.evl(`__lab.capture(${JSON.stringify(cam)}, ${opts.W || 640}, ${opts.H || 400}, ${JSON.stringify(opts.mime || "image/jpeg")})`, 120e3);
        frames.push({ t: ft, cam, url: r && r.url, error: r && r.error });
      }
    }
    await pg.evl(`__lab.runTo(${secs})`, 300e3);
    out.simSeconds = secs;
    out.simWallMs = Date.now() - tr;
    out.probe = await pg.evl("__lab.probe()", 60e3);
    out.frames = frames;
    out.pageErrors = pg.errors.slice(0, 12);
    return out;
  } finally { await pg.closeTarget(); }
}

/* A KIT'S FILMS: kit.films = { name: { q, t: [s, ..], cam, size: [w, h], cell, cols } }.
   Every moment at one camera (kit:<name> goes with somebody), side by side in one picture. */
const LAB_FILE = /^\/(lab\.html$|src\/lab\/(?!deps\.json$))/;
async function films(kits) {
  const tree = arg("--tree") ? path.resolve(arg("--tree")) : null, dir = path.resolve(arg("--out", path.join(os.homedir(), "harness/out/gta6/lab/films"))), end = arg("--as", tree ? "before" : "after"), only = arg("--only") ? arg("--only").split(",") : null;
  mkdirSync(dir, { recursive: true });
  const srv = await serve(tree || ROOT, tree ? (rel) => LAB_FILE.test(rel) ? ROOT : null : null), { B, borrowed } = await chrome();
  let bad = 0;
  try {
    for (const kit of kits) {
      const src = await B.newPage(); await src.send("Page.navigate", { url: new URL("lab.html?kit=" + kit, srv.origin).href });
      let list = null; for (let i = 0; i < 1200 && !list; i++) { list = await src.evl("window.__lab && __lab.boot ? (__lab.kit && __lab.kit.films) || {} : null", 60e3).catch(() => null); if (!list) await new Promise((r) => setTimeout(r, 50)); }
      await src.closeTarget();
      for (const name in list || {}) {
        if (only && !only.includes(name)) continue;
        const F = Object.assign({}, list[name]), big = arg("--size"); if (big) { F.size = big.split("x").map(Number); F.cell = 0; } if (arg("--t")) F.t = arg("--t").split(",").map(Number); if (arg("--cam")) F.cam = arg("--cam");
        const [w, h] = F.size, cell = F.cell || w, cols = Math.min(F.t.length, F.cols || 99), t0 = Date.now(), pg = await B.newPage();
        try {
          await pg.send("Page.navigate", { url: new URL("lab.html?kit=" + kit + "&" + (F.q || ""), srv.origin).href });
          let up = null; for (let i = 0; i < 1200 && !up; i++) { up = await pg.evl("window.__lab && __lab.boot ? { ready: __lab.ready, error: __lab.error } : null", 60e3).catch(() => null); if (!up) await new Promise((r) => setTimeout(r, 50)); }
          if (!up || !up.ready) throw new Error("no start: " + (up && up.error));
          await pg.evl("window.__film = []");
          for (const t of F.t) {
            await pg.evl(`__lab.runTo(${t})`, 300e3);
            const e = await pg.evl(`(() => { const r = __lab.capture(${JSON.stringify(F.cam || "3q")}, ${w}, ${h}, "image/png"); if (r.url) __film.push(r.url); return r.error || ""; })()`, 300e3);
            if (e) throw new Error(e);
          }
          const url = await pg.evl(`(async () => {
            const C = ${cell}, R = Math.round(${h} * C / ${w}), n = __film.length, cols = ${cols}, c = document.createElement("canvas"), x = (c.width = C * cols, c.height = R * Math.ceil(n / cols), c.getContext("2d"));
            x.imageSmoothingQuality = "high";
            for (let i = 0; i < n; i++) { const m = new Image(); m.src = __film[i]; await m.decode(); x.drawImage(m, (i % cols) * C, Math.floor(i / cols) * R, C, R); }
            return c.toDataURL("image/jpeg", 0.9);
          })()`, 120e3);
          const file = path.join(dir, name + "-" + end + ".jpg"); writeFileSync(file, Buffer.from(url.split(",")[1], "base64"));
          const p = await pg.evl("__lab.probe()", 60e3);
          console.log(`${name.padEnd(18)} ${((Date.now() - t0) / 1000).toFixed(0).padStart(3)} s  ${file}  ${p.summary}${p.errors && p.errors.length ? "\n   ERRORS " + p.errors.slice(0, 4).join(" | ") : ""}`);
        } catch (e) { bad++; console.log(name.padEnd(18) + " FAILED: " + String(e.message || e).slice(0, 300)); } finally { await pg.closeTarget(); }
      }
    }
  } finally { srv.close(); if (borrowed || !flag("--keep")) await B.close().catch(() => {}); }
  return bad;
}

function fmtEvents(ev, max = 40) {
  return (ev || []).slice(0, max).map((e) => `  ${String(e.t.toFixed(2)).padStart(6)} s  ${e.who}: ${e.what}`).join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  buildManifest();                          // a stale manifest would load the wrong scripts
  if (arg("--films")) process.exit((await films(arg("--films").split(","))) ? 1 : 0);
  const kits = flag("--all") ? listKits() : [arg("--kit", "person-chair")];
  const srv = await serve(ROOT);
  const { B, borrowed, launchMs } = await chrome();
  const results = [];
  let code = 0;
  try {
    for (const kit of kits) {
      const frames = arg("--frames") ? arg("--frames").split(",") : [];
      const r = await runKit(B, srv.origin, kit, {
        params: arg("--params", ""), seconds: arg("--seconds"), bootOnly: flag("--boot-only"),
        // cams split on a comma that starts a NEW cam name: an at:x,y,z:lx,ly,lz
        // cam carries commas of its own (they are followed by digits)
        // (a cam name that starts with a digit, 3q, splits too: "front,3q")
        frames, cams: (arg("--cam", "3q")).split(/,(?=(?:3q|side|front|back|top|wide|close|play|orbit:|at:|follow:|kit:))/i),
        W: +(arg("--size", "640x400").split("x")[0]) || 640, H: +(arg("--size", "640x400").split("x")[1]) || 400,
      });
      results.push(r);
      if (r.frames && r.frames.length) {
        const dir = arg("--out", path.join(os.homedir(), "harness/out/gta6/lab", kit + "-" + Date.now().toString(36)));
        mkdirSync(dir, { recursive: true });
        r.files = r.frames.filter((f) => f.url).map((f) => { const p = path.join(dir, `t${String(f.t).replace(".", "_")}-${f.cam.replace(/[^\w-]+/g, "_")}.jpg`); writeFileSync(p, Buffer.from(f.url.split(",")[1], "base64")); return p; });
        r.frames = r.frames.map((f) => ({ t: f.t, cam: f.cam, error: f.error }));
        r.dir = dir;
      }
      if (!r.ready) code = Math.max(code, 2);
      else if (r.probe && !r.probe.ok && !flag("--boot-only")) code = Math.max(code, 1);
    }
  } finally {
    srv.close();
    // a borrowed Chrome: close only our pages; a launched one: close it unless --keep
    if (borrowed || !flag("--keep")) await B.close().catch(() => {});
  }
  if (flag("--json")) { console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 1)); process.exit(code); }
  if (launchMs) console.log(`chrome launched in ${launchMs} ms (SwiftShader)`);
  for (const r of results) {
    const b = r.boot || {};
    console.log(`\n== ${r.kit}${r.params ? " [" + r.params + "]" : ""}: ${r.ready ? "READY" : "FAILED"}  boot ${b.ms} ms in page (${r.wallBootMs} ms wall, nav->ready ${b.sincePageStart} ms)  ${b.scripts} scripts (${b.traced} traced) of ${b.indexCount}`);
    if (b.phases) console.log(`   phases ${JSON.stringify(b.phases)}  mode ${b.mode}`);
    if (r.error) console.log("   ERROR " + r.error);
    if (b.loadErrors && b.loadErrors.length) console.log("   load errors:\n     " + b.loadErrors.slice(0, 12).join("\n     "));
    if (b.missing && b.missing.length) console.log("   unresolved symbols: " + b.missing.join(", "));
    if (r.pageErrors && r.pageErrors.length) console.log("   page errors:\n     " + r.pageErrors.slice(0, 8).join("\n     "));
    if (r.probe) {
      console.log(`   ran ${r.simSeconds} sim s in ${r.simWallMs} ms  ->  ${r.probe.ok ? "OK" : "NOT OK"}: ${r.probe.summary}`);
      if (flag("-v") || !r.probe.ok) console.log(fmtEvents(r.probe.events, flag("-v") ? 200 : 40));
      if (r.probe.errors && r.probe.errors.length) console.log("   runtime errors:\n     " + r.probe.errors.slice(0, 8).join("\n     "));
    }
    if (r.files) console.log("   frames: " + r.dir);
  }
  process.exit(code);
}
