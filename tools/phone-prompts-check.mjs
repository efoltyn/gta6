#!/usr/bin/env node
/* tools/phone-prompts-check.mjs — the two phone cards (src/core/phoneprompts.js)
   on emulated phones, end to end.

     node tools/phone-prompts-check.mjs           # standalone pages, Android, desktop, iPad (~30 s)
     node tools/phone-prompts-check.mjs --hub     # + boots Gang Life (no card upright) and Shark Sim (card, pause) (~4 min)
     node tools/phone-prompts-check.mjs --out <dir>   # screenshots (default: $TMPDIR/phone-prompts)

   Emulation note: Playwright's setViewportSize also rewrites screen.*, and the
   module reads screen.* ONCE at load (it is the phone's short side). So a
   viewport change inside one page is "the phone turned / Safari's bars moved",
   and a fresh page life gets a fresh context. Exit 1 on any FAIL. */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium, devices } = require("playwright");
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const HUB = args.includes("--hub");
const OUT = path.resolve(arg("--out", path.join(os.tmpdir(), "phone-prompts")));
mkdirSync(OUT, { recursive: true });

const port = 8700 + Math.floor(Math.random() * 200);
const server = spawn("python3", [path.join(ROOT, "tools/devserver.py")], { cwd: ROOT, env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
const BASE = `http://127.0.0.1:${port}/`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { try { await fetch(BASE + "index.html"); break; } catch (_) { await sleep(150); } }

const IPHONE = devices["iPhone 14"].userAgent;
const ANDROID = devices["Pixel 7"].userAgent;
const lines = [];
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) fails++; lines.push((cond ? "PASS " : "FAIL ") + name + (extra ? "  (" + extra + ")" : "")); };
const ctx = (b, ua, w, h, screen) => b.newContext({ userAgent: ua, viewport: { width: w, height: h }, screen, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const vis = (p, id) => p.evaluate((id) => { const e = document.getElementById(id); return !!(e && !e.hidden && getComputedStyle(e).display !== "none"); }, id);
const scrollOn = (p) => p.evaluate(() => document.documentElement.classList.contains("pp-scroll"));
const still = (p) => p.evaluate(() => document.querySelectorAll(".pp-phone,.pp-island,.pp-arrow").forEach((e) => { e.style.animation = "none"; }));
const shot = async (p, name) => { await still(p); await sleep(120); await p.screenshot({ path: path.join(OUT, name) }); };
const IPHONE_SCREEN = { width: 390, height: 844 };

const browser = await chromium.launch();
try {
  // A. a standalone game on an iPhone: upright card, then the swipe card
  {
    const c = await ctx(browser, IPHONE, 390, 664, IPHONE_SCREEN);
    const p = await c.newPage();
    await p.goto(BASE + "games/bomb-survivor.html", { waitUntil: "domcontentloaded" });
    await sleep(2500);
    ok("iPhone upright: sideways card", await vis(p, "ppRotate"));
    ok("iPhone upright: no swipe card", !(await vis(p, "ppSwipe")));
    const mark = await p.evaluate(() => document.querySelector("#ppRotate .pp-mark").textContent);
    ok("wordmark from data-name/title", mark === "Bomb Survivor", mark);
    const icon = await p.evaluate(() => document.querySelector('link[rel="apple-touch-icon"]').href);
    ok("home-screen icon is the game's", icon.endsWith("assets/app/icon-bombsurvivor.png"), icon);
    const hint = await p.evaluate(() => document.querySelector("#ppRotate .pp-hint").textContent);
    ok("iOS rotation-lock hint", /top right corner/.test(hint) && /lock/.test(hint));
    await shot(p, "iphone-sideways-bomb-survivor.png");
    await p.setViewportSize({ width: 844, height: 300 });           // turned; Safari's bars up
    await sleep(600);
    ok("turned: sideways card gone", !(await vis(p, "ppRotate")));
    ok("turned + bars: swipe card", await vis(p, "ppSwipe"));
    ok("swipe card makes the page scrollable", (await scrollOn(p)) && await p.evaluate(() => document.documentElement.scrollHeight > innerHeight));
    await shot(p, "iphone-swipe-bomb-survivor.png");
    await p.setViewportSize({ width: 844, height: 390 });           // bars collapsed
    await sleep(600);
    ok("bars collapsed: swipe card leaves by itself", !(await vis(p, "ppSwipe")));
    ok("bars collapsed: page locked again", !(await scrollOn(p)));
    await p.setViewportSize({ width: 844, height: 300 });           // bars back mid-game
    await sleep(600);
    ok("bars back mid-game: no re-ask", !(await vis(p, "ppSwipe")));
    await c.close();

    const c2 = await ctx(browser, IPHONE, 844, 300, IPHONE_SCREEN);
    const p2 = await c2.newPage();
    await p2.goto(BASE + "games/bomb-survivor.html", { waitUntil: "domcontentloaded" });
    await sleep(1500);
    ok("fresh page, landscape + bars: asks", await vis(p2, "ppSwipe"));
    ok("Safari gets the Add to Home Screen line", await p2.evaluate(() => !!document.querySelector("#ppSwipe .pp-a2hs")));
    await p2.tap("#ppSwipe .pp-later");
    await sleep(600);
    ok("NOT NOW: card gone, page locked", !(await vis(p2, "ppSwipe")) && !(await scrollOn(p2)));
    await p2.reload({ waitUntil: "domcontentloaded" });
    await sleep(1500);
    ok("NOT NOW holds", !(await vis(p2, "ppSwipe")));
    await c2.close();
  }

  // A2. games built for upright get no sideways card
  for (const g of ["warlord", "president"]) {
    const c = await ctx(browser, IPHONE, 390, 664, IPHONE_SCREEN);
    const p = await c.newPage();
    await p.goto(BASE + "games/" + g + ".html", { waitUntil: "domcontentloaded" });
    await sleep(2500);
    ok(g + " upright: no card (it has a portrait layout)", !(await vis(p, "ppRotate")));
    await c.close();
  }

  // B. Android: Auto-rotate wording, PLAY FULL SCREEN, never a swipe card
  {
    const c = await ctx(browser, ANDROID, 412, 839, { width: 412, height: 915 });
    const p = await c.newPage();
    await p.goto(BASE + "games/race.html", { waitUntil: "domcontentloaded" });
    await sleep(2500);
    ok("Android upright: sideways card", await vis(p, "ppRotate"));
    ok("Android hint says Auto-rotate", /Auto-rotate/.test(await p.evaluate(() => document.querySelector("#ppRotate .pp-hint").textContent)));
    ok("Android: PLAY FULL SCREEN", await p.evaluate(() => !!document.querySelector("#ppRotate .pp-go")));
    await shot(p, "android-sideways-bullring.png");
    await p.setViewportSize({ width: 915, height: 340 });
    await sleep(600);
    ok("Android landscape: no swipe card", !(await vis(p, "ppSwipe")));
    await c.close();
  }

  // C. desktop and iPad: no cards are even built
  {
    const c = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const p = await c.newPage();
    await p.goto(BASE + "games/race.html", { waitUntil: "domcontentloaded" });
    await sleep(1500);
    ok("desktop: nothing", await p.evaluate(() => !document.getElementById("ppRotate") && !document.getElementById("ppSwipe")));
    await c.close();
    const c2 = await ctx(browser, devices["iPad Pro 11"].userAgent, 834, 1194, { width: 834, height: 1194 });
    const p2 = await c2.newPage();
    await p2.goto(BASE + "games/race.html", { waitUntil: "domcontentloaded" });
    await sleep(1500);
    ok("iPad upright: nothing", await p2.evaluate(() => !document.getElementById("ppRotate")));
    await c2.close();
  }

  // D. the hub (boots the real game). Gang Life plays upright: no card, ever.
  // Shark Sim can't: the card comes with play and pauses it.
  if (HUB) {
    const c = await ctx(browser, IPHONE, 390, 664, IPHONE_SCREEN);
    const p = await c.newPage();
    p.on("pageerror", (e) => { fails++; lines.push("FAIL pageerror: " + e.message); });
    await p.goto(BASE + "index.html?mode=city", { waitUntil: "domcontentloaded", timeout: 180000 });
    await p.waitForFunction(() => window.CBZ && CBZ.game && CBZ.game.state === "title", null, { timeout: 240000 });
    await sleep(1500);
    ok("hub title upright: no card (it has a portrait layout)", !(await vis(p, "ppRotate")));
    const accent = await p.evaluate(() => getComputedStyle(document.body).getPropertyValue("--accent").trim());
    ok("Gang Life accent on body", accent === "#ffc62e", accent);
    await p.setViewportSize({ width: 844, height: 300 });
    await sleep(1200);
    ok("hub landscape + bars: swipe card", await vis(p, "ppSwipe"));
    await shot(p, "iphone-swipe-gang-life.png");
    await p.setViewportSize({ width: 844, height: 390 });
    await sleep(800);
    ok("hub swiped: card gone", !(await vis(p, "ppSwipe")));
    await p.setViewportSize({ width: 844, height: 300 });
    await sleep(800);
    ok("hub bars back at the title: asks again", await vis(p, "ppSwipe"));
    await p.tap("#ppSwipe .pp-later");
    await p.setViewportSize({ width: 844, height: 390 });
    await p.evaluate(() => document.getElementById("playBtn").click());
    await p.waitForFunction(() => CBZ.game.state === "playing", null, { timeout: 240000 });
    await sleep(6000);
    ok("playing sideways: no cards", !(await vis(p, "ppRotate")) && !(await vis(p, "ppSwipe")));
    await p.setViewportSize({ width: 390, height: 664 });
    await sleep(1500);
    ok("Gang Life playing upright: no card", !(await vis(p, "ppRotate")));
    ok("Gang Life keeps playing upright", (await p.evaluate(() => CBZ.game.state)) === "playing");
    await c.close();

    const c2 = await ctx(browser, IPHONE, 390, 664, IPHONE_SCREEN);
    const p2 = await c2.newPage();
    p2.on("pageerror", (e) => { fails++; lines.push("FAIL pageerror: " + e.message); });
    await p2.goto(BASE + "index.html?mode=sharksim", { waitUntil: "domcontentloaded", timeout: 180000 });
    // Shark Sim has no title tap: it launches straight into play off its boot
    // screen (modes/shark_title.js), so the card arrives with the first frame
    await p2.waitForFunction(() => window.CBZ && CBZ.bootComplete && /^(playing|paused)$/.test(CBZ.game.state), null, { timeout: 300000 });
    await sleep(2500);
    ok("Shark Sim playing upright: sideways card", await vis(p2, "ppRotate"));
    ok("game paused under it", (await p2.evaluate(() => CBZ.game.state)) === "paused", await p2.evaluate(() => CBZ.game.state));
    const mark = await p2.evaluate(() => document.querySelector("#ppRotate .pp-mark").textContent);
    ok("hub wordmark is the game's own", /SHARK/.test(mark), mark);
    await shot(p2, "iphone-sideways-shark-sim.png");
    await p2.setViewportSize({ width: 844, height: 390 });
    await sleep(800);
    ok("turned: card gone, pause card waiting", !(await vis(p2, "ppRotate")) && (await p2.evaluate(() => CBZ.game.state)) === "paused");
    await c2.close();
  }
} finally {
  await browser.close();
  server.kill();
}
console.log(lines.join("\n"));
console.log(fails ? `\n${fails} FAILED` : `\nall ${lines.length} passed — screenshots in ${OUT}/`);
process.exit(fails ? 1 : 0);
