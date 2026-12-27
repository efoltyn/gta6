#!/usr/bin/env node
/* HATS AND GLASSES ON PEOPLE, drawn by the game itself (lab.html, kit "humans").
   Every subject on two people, front, three-quarter and side, a picture each:
     node tools/headgear-pictures.mjs --out DIR [--root CHECKOUT] [--name after] [--only beanie,hood]
   or a sheet of whatever you ask for, a line of views for each row:
     node tools/headgear-pictures.mjs --rows "ballcap:back#2a2d33@2,-@1+aviator" --out x.jpg [--views front,side,back,under] [--cast ...]
   A row: kind:variant#colour/second colour@person+glasses!metal, "-" for a bare head. A person: sex-build-skin-outfit-age~hair^beard@heritage.
   --tile pixels, --tall height by width, --frame metres from top to bottom, --up how far over the head its middle is, --cols, --labels 1,
   --lod 2 the far ones, --light soft|shade, --js code run once (W, rigs, THREE, CBZ), --each code run for a row (ch, S, CBZ, THREE, hat, glasses). */
import { pathToFileURL } from "node:url";
import path from "node:path";
import { mkdirSync, writeFileSync } from "node:fs";

const a = process.argv.slice(2), arg = (k, d) => { const i = a.indexOf("--" + k); return i >= 0 && a[i + 1] != null ? a[i + 1] : d; };
const ROOT = path.resolve(arg("root", path.join(import.meta.dirname, ".."))), OUT = arg("out", null);
if (!OUT) { console.error("--out DIR (or, with --rows, a picture)"); process.exit(2); }

const PEOPLE = "m-average-1-street-34~short^none@white,f-average-4-street-27~long^none@black,m-heavy-5-street-46~crop^full@latino,f-slim-2-street-29~bob^none@eastasian,m-average-3-street-63~short^moustache@southasian,f-average-2-street-58~bun^none@white,m-average-7-street-29~afro^goatee@black,f-average-6-street-31~braids^none@black,f-average-3-street-33~long^none@mideast,m-average-4-street-41~curly^full@southasian,m-average-2-street-38~long^full@white,f-average-7-street-26~afro^none@black";
// name: [the two of them, metres from top to bottom, how far over the head the middle is]
const SUBJECTS = {
  "baseball-cap": ["ballcap#1b2a4a@0,ballcap#7a1f1f@3", 0.33, 0.03],
  "cap-backwards": ["ballcap:back#2a2d33@2,ballcap:back#c9c4b8@1", 0.33, 0.03],
  "beanie": ["beanie#3a4a3a@0,beanie#6b2f3a@1", 0.33, 0.03],
  "fedora": ["fedora#4a4038@4,fedora#2a2a2e@3", 0.40, 0.04],
  "cowboy-hat": ["cowboy:cattleman@2,cowboy:lady@1", 0.46, 0.04],
  "bucket-hat": ["bucket@0,bucket#c2b48c@5", 0.36, 0.03],
  "sun-hat": ["sun@8,sun#f0e6cc@3", 0.50, 0.02],
  "beret": ["beret#5a1f24@4,beret#26282c@11", 0.36, 0.03],
  "turban": ["turban#1f3a6b@9,turban#7a2a3a@4", 0.36, 0.03],
  "hijab": ["hijab#3a5a5a@8,hijab#8a4a3a@1", 0.36, 0.01],
  "hood": ["hood#4a4f57@0,hood#6b2f3a@1", 0.36, 0.01],
  "balaclava": ["balaclava#1c1e22@2,balaclava#1c1e22@5", 0.36, 0.01],
  "hard-hat": ["hardhat#e8c020@2,hardhat#e8e6dc@3", 0.36, 0.03],
  "police-cap": ["peaked:police@0,peaked:police@5", 0.36, 0.02],
  "swat-helmet": ["ballistic:swat#1c1e20@2,ballistic:swat#1c1e20@3", 0.36, 0.02],
  "soldiers-helmet": ["ballistic#6f6650@9,b6b47#51573c@1", 0.36, 0.02],
  "motorcycle-helmet": ["moto#a8261f@0,moto#e8e6dc@1", 0.38, 0.03],
  "chefs-hat": ["toque@4,toque@3", 0.42, 0.06],
  "hat-over-long-hair": ["cowboy:tele@10,beanie#2a2d33@8", 0.48, 0.02],
  "hat-over-afro": ["ballcap#26364f@6,beanie#8a4a2a@11", 0.36, 0.02],
  "hat-over-braids": ["ballcap#7a1f1f@7,fedora#6b5a44@7", 0.40, 0.02],
  "aviators": ["-@2+aviator,-@1+aviator", 0.27, 0],
  "wayfarers": ["-@0+wayfarer,-@3+wayfarer", 0.27, 0],
  "sport-wrap": ["-@9+sport,-@5+sport", 0.27, 0],
  "round": ["-@4+round,-@1+round", 0.27, 0],
  "wide-glasses": ["-@3+honey,-@2+onyx", 0.27, 0],
  "reading-glasses": ["-@4+reader,-@5+wire", 0.27, 0],
};
const rowsOf = (s) => s.split(",").map((r) => {
  const m = /^([\w-]*?)(?::(\w+))?(?:#([0-9a-fA-F]+))?(?:\/([0-9a-fA-F]+))?(?:@(\d+))?(?:\+(\w+))?(?:!(\w+))?$/.exec(r.trim());
  if (!m) throw new Error("not a row: " + r);
  return { kind: m[1] && m[1] !== "-" ? m[1] : null, variant: m[2] || "", color: m[3] ? parseInt(m[3], 16) : undefined, accent: m[4] ? parseInt(m[4], 16) : undefined, who: +(m[5] || 0), glasses: m[6] || null, metal: m[7] };
});

const sheet = arg("rows", null), base = { views: arg("views", "front,threeq,side").split(","), tile: +arg("tile", 427), tall: +arg("tall", 1), cols: +arg("cols", 1), labels: +arg("labels", 0), lod: +arg("lod", 1), each: arg("each", "") }, jobs = [];
if (sheet) jobs.push([OUT, { ...base, rows: rowsOf(sheet), frame: +arg("frame", 0.36), up: +arg("up", 0.03) }]);
else {
  const only = arg("only", "").split(",").filter(Boolean), name = arg("name", "after"); mkdirSync(OUT, { recursive: true });
  for (const k of only) if (!SUBJECTS[k]) throw new Error("no such subject: " + k + "; there are " + Object.keys(SUBJECTS).join(", "));
  for (const k in SUBJECTS) if (!only.length || only.includes(k)) jobs.push([path.join(OUT, k + "-" + name + ".jpg"), { ...base, rows: rowsOf(SUBJECTS[k][0]), frame: SUBJECTS[k][1], up: SUBJECTS[k][2] }]);
}

// in the page: one picture. P.rows, a line of P.views for each
function shoot(P) {
  const L = window.__lab, W = L.W || CBZ.labWorld.W, T = THREE, R = CBZ.labWorld.renderer(), dist = 2, w = P.tile, h = Math.round(w * P.tall), n = P.views.length, C = P.cols, v = new T.Vector3(), log = [];
  const cam = new T.PerspectiveCamera(2 * Math.atan(P.frame / 2 / dist) * 180 / Math.PI, 1 / P.tall, 0.05, 200), cv = document.createElement("canvas"); cv.width = w * n * C; cv.height = h * Math.ceil(P.rows.length / C); const x = cv.getContext("2d");
  const ROUND = { front: 0, threeq: 34, q: 60, side: 90, backq: 146, back: 180, threeqr: -34, sider: -90, top: 20, under: 25 }, OVER = { up: -24, under: -18, down: 28, top: 48 };
  R.setSize(w, h, false); W.rigs.forEach((r) => { r.ch.group.visible = false; });
  P.rows.forEach((S, i) => {
    const ch = W.rigs[S.who].ch; ch.group.visible = true; ch.neck.rotation.set(0, 0, 0);
    const hat = CBZ.headwear.wear(ch, S.kind, { owner: "outfit", variant: S.variant || undefined, color: S.color, accent: S.accent, metal: S.metal }), glasses = S.glasses && CBZ.eyewear.STYLES[S.glasses] ? CBZ.eyewear.make(ch, S.glasses) : null, sync = CBZ.eyewear.sync;
    if (P.lod > 1) ch.setHandLod(2);
    if (glasses) { ch.neck.add(glasses); if (sync) sync(ch); if (ch._specs) ch._specs.visible = false; }
    if (P.each) new Function("ch", "S", "CBZ", "THREE", "hat", "glasses", P.each)(ch, S, CBZ, T, hat, glasses);
    CBZ.human.facePose(ch, null); W.scene.updateMatrixWorld(true);
    let tris = 0, meshes = 0; for (const o of [hat, glasses]) if (o) o.traverse((m) => { if (m.isMesh && m.visible) { meshes++; tris += (m.geometry.index || m.geometry.attributes.position).count / 3; } });
    log.push([S.kind || "-", S.variant, S.glasses].filter(Boolean).join(" ") + ": " + tris + " triangles, " + meshes + " meshes");
    P.views.forEach((name, j) => {
      const p = (OVER[name] ?? 4) * Math.PI / 180, r = (ROUND[name] || 0) * Math.PI / 180, X = ((i % C) * n + j) * w, Y = Math.floor(i / C) * h;
      ch.head.getWorldPosition(v); v.y += P.up; cam.position.set(v.x + Math.sin(r) * Math.cos(p) * dist, v.y + Math.sin(p) * dist, v.z + Math.cos(r) * Math.cos(p) * dist); cam.lookAt(v); cam.updateMatrixWorld(true);
      R.render(W.scene, cam); x.drawImage(R.domElement, X, Y, w, h);
      if (P.labels && !j) { x.font = "bold " + Math.max(11, Math.round(w / 17)) + "px sans-serif"; x.fillStyle = "#fff"; x.fillText(log[log.length - 1].split(":")[0], X + 5, Y + 15); }
    });
    if (glasses) { ch.neck.remove(glasses); if (sync) sync(ch); }
    if (P.lod > 1) ch.setHandLod(1);
    CBZ.headwear.wear(ch, null, { owner: "outfit" }); ch.group.visible = false;
  });
  return { url: cv.toDataURL("image/jpeg", 0.93), log };
}

const { launchChrome, serve } = await import(pathToFileURL(path.join(ROOT, "tools/testbus/browser.mjs")).href);
const t0 = Date.now(), srv = await serve(ROOT), B = await launchChrome();
try {
  const pg = await B.newPage(), u = new URL("lab.html", srv.origin); u.searchParams.set("kit", "humans"); u.searchParams.set("cast", arg("cast", PEOPLE)); u.searchParams.set("gap", arg("gap", "0.4"));
  await pg.send("Page.navigate", { url: u.href });
  let up = null; for (let i = 0; i < 2400 && !up; i++) { up = await pg.evl("window.__lab && __lab.boot ? { ready: __lab.ready, error: __lab.error } : null", 30e3).catch(() => null); if (!up) await new Promise((r) => setTimeout(r, 50)); }
  if (!up || !up.ready) throw new Error("the people did not come up: " + JSON.stringify(up) + " " + pg.errors.slice(0, 4).join(" | "));
  await pg.evl(`(() => { __lab.runTo(0.3); const W = __lab.W || CBZ.labWorld.W, light = ${JSON.stringify(arg("light", "sun"))};
    if (light !== "sun") W.scene.traverse((o) => { if (o.isDirectionalLight) o.intensity *= light === "soft" ? 0.35 : 0; if (o.isHemisphereLight || o.isAmbientLight) o.intensity *= light === "soft" ? 1.5 : 1.6; });
    new Function("W", "rigs", "THREE", "CBZ", ${JSON.stringify(arg("js", ""))})(W, W.rigs, THREE, CBZ); window.__shoot = ${shoot}; return 1; })()`, 280e3);
  for (const [file, P] of jobs) {
    const got = await pg.evl(`__shoot(${JSON.stringify(P)})`, 280e3);
    if (!got || typeof got.url !== "string") { console.log("NO PICTURE", file, JSON.stringify(got).slice(0, 400)); process.exitCode = 1; continue; }
    writeFileSync(file, Buffer.from(got.url.split(",")[1], "base64")); console.log(file, ((Date.now() - t0) / 1000).toFixed(0) + " s", got.log.join("; "));
  }
  const bad = [...pg.errors, ...await pg.evl("CBZ.labWorld.runtimeErrors.slice(0, 6)").catch(() => [])]; if (bad.length) { console.log("errors in the page:", JSON.stringify(bad.slice(0, 6))); process.exitCode = 1; }
} finally { srv.close(); await B.close(); }
