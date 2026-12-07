#!/usr/bin/env node
/* tour.mjs — shoot many presets' pages in ONE browser, by place.

   Owner, 2026-12-06, on the book capture taking hours with two browsers:
   "Why can't one browser get multiple photos taken, almost like multiplayer?"
   A picture costs a few tens of milliseconds to draw. What cost a page ~11 s
   was the stage standing the player somewhere new and waiting a fixed 4-6.5 s
   plus 150-240 sim steps for the world there to build, page after page, in
   chapter order, so the camera bounced across the map and every stop rebuilt.

   THE TOUR. Presets that boot the same page share one boot (as `ba --batch`
   does). In each boot:
     1. every picture page is asked where it stands (the stage's planOnly:
        the view's own code, nothing moved or drawn);
     2. those stands are visited in a nearest-next route, so a place loads
        once and its pictures follow each other;
     3. each picture uses the stage's fast mode: a view near the last one gets
        a few steps and no fixed wait; a far one keeps its steps and waits only
        until nothing new is built;
     4. the play pages (checks that walk, drive or rob) run last, in their own
        order and at their own pace: their steps are the check.

   Output matches `ba`: <out>/<preset id>/shots/<side>/NN-<subject id>.png and
   <out>/<preset id>/<side>.json (each page's stage record and time).

     node tools/tour.mjs --presets a,b,c --out DIR [--side after] [--slow ids.json]
       --slow  a JSON object {"<preset id>/<subject id>": seconds} of pages known
               to be slow (they run with the play pages, not on the route)
       --skip-pictures a,b   presets whose picture pages another run already shot
               (only their checks run here: a second browser can take half the
               checks of a boot, like a second player in the same world)      */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a.startsWith("--")) { const k = a.slice(2), v = process.argv[i + 1]; if (v == null || v.startsWith("--")) args[k] = true; else { args[k] = v; i++; } }
}
if (!args.presets || !args.out) { console.error("usage: tour.mjs --presets a,b --out DIR [--side after] [--slow file]"); process.exit(2); }
const ROOT = path.resolve(String(args.root || path.dirname(path.dirname(fileURLToPath(import.meta.url)))));
const { launch, sleep } = await import(pathToFileURL(path.join(ROOT, "tools/lib/cdp.mjs")).href);
const OUT = path.resolve(String(args.out)), side = String(args.side || "after");
const slowKnown = args.slow ? JSON.parse(fs.readFileSync(String(args.slow), "utf8")) : {};
const skipPics = new Set(args["skip-pictures"] ? String(args["skip-pictures"]).split(",").map((n) => n.startsWith("layout3d3-") ? n : "layout3d3-" + n) : []);

function callableSource(fn) {
  const text = String(fn).trim();
  const isExpression = /^(async\s+)?function\b/.test(text) || /^\(/.test(text) || /^(async\s+)?[A-Za-z_$][\w$]*\s*=>/.test(text);
  return isExpression ? text : `Object.values({${text}})[0]`;
}
// a view whose code does more than look (steps the sim, walks, buys, waits) is a check
const isCheck = (pid, s) => s.kind === "play" || (slowKnown[pid + "/" + s.id] || 0) > 20
  || /stepSim|census\(|fireOn|setTimeout|await\s+wait|__l3dData\s*=/.test(String(s.view || ""));

const presets = [];
for (const name of String(args.presets).split(",")) {
  const file = path.join(ROOT, ".harness/presets", name + ".mjs");
  const p = (await import(pathToFileURL(file).href + "?t=" + Date.now())).default;
  const f = (p.frames && p.frames[0]) || null;
  const frame = { id: f ? f.id : "custom", width: (f && f.width) || (p.viewport && p.viewport.width) || 1180,
    height: (f && f.height) || (p.viewport && p.viewport.height) || 700, mobile: !!(f && f.mobile), ua: f && f.ua };
  presets.push({ name, p, id: p.id || name, frame, stageSrc: callableSource(p.stage),
    key: p.isolateBatch ? "iso:" + name : JSON.stringify([p.page || "index.html", p.urlParams || {}, p.readyExpression || "", frame.width, frame.height, frame.mobile, frame.ua || ""]) });
}
const groups = new Map();
// desktop groups first: a phone group's emulation (UA, touch) is not undone for the next page
for (const pr of presets.slice().sort((a, b) => a.frame.mobile - b.frame.mobile)) { if (!groups.has(pr.key)) groups.set(pr.key, []); groups.get(pr.key).push(pr); }

const t00 = Date.now();
const rig = await launch({ rafBudget: 0, gpu: "real", window: "1180,700" });
const summary = [];
try {
  for (const [, group] of groups) {
    const P0 = group[0].p, fr = group[0].frame, tg = Date.now();
    await rig.send("Emulation.setDeviceMetricsOverride", { width: fr.width, height: fr.height, deviceScaleFactor: 1, mobile: fr.mobile });
    if (fr.mobile) {
      await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await rig.send("Emulation.setUserAgentOverride", { userAgent: fr.ua || "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1", platform: "iPhone" });
    }
    await rig.open(P0.page || "index.html", new URLSearchParams(P0.urlParams || {}).toString());
    if (!(await rig.wait(P0.readyExpression || "document.readyState==='complete'", 300000, 300))) throw new Error("page never ready: " + group.map((g) => g.id));
    const items = [];
    for (const pr of group) (pr.p.subjects || []).forEach((s, si) => items.push({ pr, s, si, check: isCheck(pr.id, s) }));
    const input = (it, extra) => Object.assign({ subject: it.s, side, sourceUrl: rig.origin, width: it.pr.frame.width, height: it.pr.frame.height,
      frame: { id: it.pr.frame.id, width: it.pr.frame.width, height: it.pr.frame.height, dsf: 1, mobile: it.pr.frame.mobile },
      beforeLabel: "BEFORE", afterLabel: "AFTER", referenceStage: null }, extra || {});
    const call = async (it, extra) => {
      try { return await rig.evl(`(${it.pr.stageSrc})(${JSON.stringify(input(it, extra))})`, true); }
      catch (e) { return { ok: false, err: "stage threw: " + (e && e.message || e) }; }
    };
    // 1. where every picture page stands (the first call also boots the stage)
    const pics = items.filter((it) => !it.check && !skipPics.has(it.pr.id)), checks = items.filter((it) => it.check);
    const tp = Date.now();
    for (const it of pics) { const r = await call(it, { planOnly: true }); it.stand = r && r.ok && r.plan ? r.plan.stand : null; }
    const planS = (Date.now() - tp) / 1000;
    // 2. the route: nearest next stand, starting from the first page
    const todo = pics.filter((it) => it.stand), lost = pics.filter((it) => !it.stand), route = [];
    let at = todo.length ? todo[0].stand : null;
    while (todo.length) {
      let bi = 0, bd = Infinity;
      for (let k = 0; k < todo.length; k++) { const d = Math.hypot(todo[k].stand[0] - at[0], todo[k].stand[2] - at[2]); if (d < bd) { bd = d; bi = k; } }
      const it = todo.splice(bi, 1)[0]; route.push(it); at = it.stand;
    }
    // 3. the pictures along the route, then 4. the checks, then any page that would not plan
    const shoot = async (it, fast) => {
      const t0 = Date.now();
      const res = await call(it, { fast });
      await sleep(60);
      const shot = await rig.send("Page.captureScreenshot", { format: "png" });
      const dir = path.join(OUT, it.pr.id, "shots", side); fs.mkdirSync(dir, { recursive: true });
      const file = `${String(it.si + 1).padStart(2, "0")}-${it.s.id}.png`;
      if (shot.result && shot.result.data) fs.writeFileSync(path.join(dir, file), Buffer.from(shot.result.data, "base64"));
      it.rec = { id: it.s.id, file, ok: !!(res && res.ok === true), err: res && res.err || null, note: res && res.note || null, data: res && res.data || null,
        seconds: +((Date.now() - t0) / 1000).toFixed(1), fast, check: it.check };
      { const fj = path.join(OUT, it.pr.id, side + ".json"); let cur = { preset: it.pr.id, side, frame: it.pr.frame, pages: [] };
        try { cur = JSON.parse(fs.readFileSync(fj, "utf8")); } catch (_) {}
        cur.pages = (cur.pages || []).filter((r) => r && r.id !== it.s.id).concat([it.rec]);
        fs.writeFileSync(fj, JSON.stringify(cur, null, 1)); }
      console.log(`${it.rec.ok ? "ok  " : "FAIL"} ${it.pr.id.replace(/^layout3d3-/, "")}/${it.s.id}  ${it.rec.seconds}s${it.check ? " (check)" : ""}${it.rec.ok ? "" : "  " + String(it.rec.err).slice(0, 160)}`);
    };
    const tr = Date.now();
    for (const it of route) await shoot(it, true);
    const routeS = (Date.now() - tr) / 1000, tc = Date.now();
    for (const it of checks.concat(lost)) await shoot(it, false);
    const checkS = (Date.now() - tc) / 1000;
    const g = { presets: group.map((x) => x.id), pictures: route.length, checks: checks.length + lost.length, planS, routeS, checkS, totalS: (Date.now() - tg) / 1000,
      errors: rig.errors.slice(0, 6) };
    summary.push(g);
    console.log(`== group ${g.presets.join(",")}: ${g.pictures} pictures in ${routeS.toFixed(0)} s (plan ${planS.toFixed(0)} s), ${g.checks} checks in ${checkS.toFixed(0)} s, ${g.totalS.toFixed(0)} s with boot`);
    rig.errors.length = 0;
  }
} finally { await rig.close(); }
fs.writeFileSync(path.join(OUT, "tour-summary.json"), JSON.stringify({ side, totalS: (Date.now() - t00) / 1000, groups: summary }, null, 1));
console.log(`tour done in ${((Date.now() - t00) / 1000).toFixed(0)} s -> ${OUT}`);
