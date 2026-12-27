#!/usr/bin/env node
/* tools/bake-item-icons.mjs — THE BAG'S PHOTOGRAPHS, BAKED ONCE FOR PHONES.

   city/itemicons.js photographs every item in the bag (the real 3D asset,
   one camera, one light rig) with an offscreen WebGL context. A phone never
   opens that context (~25-35 MB of iOS graphics memory), so a phone's bag fell
   back to 12x12 sprites (owner, 2026-12-20, on the iPhone: the inventory looks
   cheap). This tool opens the studio ONCE, on this Mac's desktop profile,
   asks it for every face the game can show, and writes the photographs into
   assets/icons/items/: one small WebP per render key (the file name is a hash
   of its bytes, so a changed picture is a new URL) and index.json, which maps
   each render key to its file. itemicons.js on a phone reads index.json and
   shows those files; a key the bake never saw still draws its sprite.

     node tools/bake-item-icons.mjs            photograph and write
     node tools/bake-item-icons.mjs --only snowboard   the faces whose name matches, the rest kept (seconds)
     node tools/bake-item-icons.mjs --check    no browser: every file index.json
                                               names is on disk (exit 1 if not)

   WHEN TO RE-RUN: when an item's asset or tint changes (city/itemassets.js,
   the catalog in city/econ*), when a gun model changes, or when the icon
   studio's camera or lamps change. A stale file is never wrong, only old.

   Faces asked for: every catalog row (CBZ.cityEcon.ITEMS), every gun the
   ballistics table knows plus every catalog gun, the prison's pockets
   (CBZ.econ.ITEMS), and the guard's torch. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { launch, ROOT } from "./lib/cdp.mjs";

const OUT = path.join(ROOT, "assets", "icons", "items");
const INDEX = path.join(OUT, "index.json");

function check() {
  if (!existsSync(INDEX)) { console.log("no " + path.relative(ROOT, INDEX) + ": run node tools/bake-item-icons.mjs"); process.exit(1); }
  const m = JSON.parse(readFileSync(INDEX, "utf8"));
  const missing = Object.values(m.icons || {}).filter((f) => !existsSync(path.join(OUT, f)));
  console.log(Object.keys(m.icons || {}).length + " icons, " + missing.length + " missing" + (missing.length ? ": " + missing.slice(0, 5).join(", ") : ""));
  process.exit(missing.length ? 1 : 0);
}

const ONLY = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] || "" : "";

async function bake() {
  const t0 = Date.now();
  const rig = await launch({ rafBudget: 0, gpu: "real", window: "1280,800" });
  const quit = async () => { try { await rig.close(); } finally { process.exit(1); } };
  for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, quit);
  try {
    await rig.open("index.html", "mode=city");
    const ready = "document.readyState==='complete' && window.CBZ && CBZ.itemIcon && CBZ.iconStudio && CBZ.itemIconPhotos && CBZ.cityEcon && CBZ.cityEcon.ITEMS";
    if (!await rig.wait(ready, 300000, 250)) throw new Error("the page never loaded the icon studio");
    // into the city: the hunt's pelts and meat join the catalog only when it starts
    const PLAY = `(() => { if (CBZ.game.state === 'playing' && CBZ.game.mode === 'city') return true;
      if (CBZ.game.state === 'title' && (!window.__clk || performance.now() - window.__clk > 2500)) { window.__clk = performance.now();
        const pb = document.getElementById('playBtn'); if (pb) pb.click(); } return false; })()`;
    if (!await rig.wait(PLAY, 900000, 500)) throw new Error("the city never started");
    await rig.wait("!(CBZ.bootMeter && CBZ.bootMeter.active())", 300000, 300);
    // the city itself need not be drawn: on a software renderer it left the studio one picture a second
    await rig.evl("CBZ.renderer && (CBZ.renderer.render = function () {}), 1");
    const asked = await rig.evl(`(() => {
      if (CBZ.deviceClass === "phone") throw new Error("booted as a phone: the studio is off there");
      let n = 0;
      const only = ${JSON.stringify(ONLY)}, IT = CBZ.cityEcon.ITEMS;
      if (only) { const re = new RegExp(only, "i"); for (const k in IT) if (re.test(k)) { CBZ.itemIcon(k, IT[k]); n++; } return n; }
      for (const k in IT) { CBZ.itemIcon(k, IT[k]); n++; if (IT[k] && IT[k].gun) { CBZ.itemIconGun(IT[k].gun); n++; } }
      const G = (CBZ.ballistics && CBZ.ballistics.GUN) || {};
      for (const id in G) { CBZ.itemIconGun(id); n++; }
      const PI = (CBZ.econ && CBZ.econ.ITEMS) || {};
      for (const k in PI) { CBZ.itemIcon(k, PI[k]); n++; }
      if (CBZ.flashlightThumbnail) { CBZ.flashlightThumbnail(); n++; }
      return n;
    })()`);
    console.log("asked the studio for " + asked + " faces");
    // the studio photographs one per idle slice; wait until its queue is empty and stays empty
    let still = 0, said = 0;
    const until = Date.now() + 15 * 60000;
    while (still < 4 && Date.now() < until) {
      await new Promise((r) => setTimeout(r, 500));
      const left = await rig.evl("CBZ.iconStudio.pending()"); still = left === 0 ? still + 1 : 0;
      if (Date.now() - said > 20000) { said = Date.now(); console.log(left + " to go"); }
    }
    if (still < 4) throw new Error("the studio never finished its queue");
    // each photograph (a blob URL in the page) re-encoded as WebP, base64
    const shots = await rig.evl(`(async () => {
      // (24 at a time: one by one, beside a running city, took 11 minutes)
      const P = CBZ.itemIconPhotos(), only = ${JSON.stringify(ONLY)}, out = {}, keys = Object.keys(P).filter((k) => !only || new RegExp(only, "i").test(k));
      const one = async (k) => {
        const b = await (await fetch(P[k])).blob();
        const bm = await createImageBitmap(b);
        const c = new OffscreenCanvas(bm.width, bm.height);
        c.getContext("2d").drawImage(bm, 0, 0);
        const w = await c.convertToBlob({ type: "image/webp", quality: 0.9 });
        const u = new Uint8Array(await w.arrayBuffer());
        let s = "";
        for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
        out[k] = btoa(s);
      };
      for (let i = 0; i < keys.length; i += 24) await Promise.all(keys.slice(i, i + 24).map(one));
      return out;
    })()`, true);
    const keys = Object.keys(shots || {});
    if (!keys.length) throw new Error("the studio took no photographs (no WebGL?)");
    mkdirSync(OUT, { recursive: true });
    const icons = {}, keep = new Set(["index.json"]);
    let bytes = 0;
    for (const k of keys.sort()) {
      const buf = Buffer.from(shots[k], "base64");
      const file = createHash("sha1").update(buf).digest("hex").slice(0, 12) + ".webp";
      if (!keep.has(file)) writeFileSync(path.join(OUT, file), buf);
      keep.add(file); icons[k] = file; bytes += buf.length;
    }
    if (ONLY && existsSync(INDEX)) { const was = JSON.parse(readFileSync(INDEX, "utf8")).icons || {}; for (const k in was) { if (!icons[k]) icons[k] = was[k]; } for (const k in icons) keep.add(icons[k]); }
    for (const f of readdirSync(OUT)) if (!keep.has(f)) unlinkSync(path.join(OUT, f));
    writeFileSync(INDEX, JSON.stringify({ made: new Date().toISOString(), count: Object.keys(icons).length, icons: Object.fromEntries(Object.entries(icons).sort((a, b) => (a[0] < b[0] ? -1 : 1))) }, null, 1) + "\n");
    const errs = rig.errors.length;
    console.log(keys.length + " icons, " + (keep.size - 1) + " files, " + (bytes / 1024).toFixed(0) + " KB, " + errs + " page errors, " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
    console.log(path.relative(ROOT, INDEX));
  } finally {
    await rig.close();
  }
}

if (process.argv.includes("--check")) check();
else bake().then(() => process.exit(0), (e) => { console.error(e.message || e); process.exit(1); });
