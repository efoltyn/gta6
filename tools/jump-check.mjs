#!/usr/bin/env node
/* city/bailout.js + city/jumpkit.js: out of an aircraft or off a roof, and every way down. Plays each one in the real game
 * (nothing is drawn, so it runs at full speed) and holds it to what the real thing does.
 *   node tools/jump-check.mjs [frontier|city]        both when not said                                                     */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const { chromium } = createRequire(import.meta.url)("playwright");
const port = 10900 + Math.floor(Math.random() * 90), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = spawn("python3", [path.join(ROOT, "tools/devserver.py")], { cwd: ROOT, env: { ...process.env, PORT: String(port) }, stdio: "ignore" });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio"] });
let failed = 0; const T0 = Date.now();
const want = process.argv[2] ? [process.argv[2]] : ["frontier", "city"];

async function play(world) {
  const ok = (c, name, got) => { if (!c) failed++; console.log(`${((Date.now() - T0) / 1000).toFixed(0)}s ${c ? "PASS" : "FAIL"} ${world}: ${name}${got == null ? "" : "  (" + got + ")"}`); };
  const p = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage(), errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  // a page without a mouse answers a mouse lock with an endless stream of moves, gigabytes of them
  await p.addInitScript(() => { Element.prototype.requestPointerLock = () => Promise.resolve(); });
  await p.goto(`http://127.0.0.1:${port}/index.html?mode=city&seed=90210&cfg_RENDER_FRAMES=0${world === "frontier" ? "&frontier=1" : ""}`, { waitUntil: "domcontentloaded", timeout: 120000 });
  for (let i = 0; i < 120; i++) { const s = await p.evaluate(() => { const g = window.CBZ && CBZ.game; if (g && g.state === "title" && CBZ.bootComplete) document.getElementById("playBtn").click(); return g && g.state; }).catch(() => ""); if (s === "playing") break; await sleep(1000); }
  await p.evaluate(() => {
    const C = CBZ, P = C.player, E = C.cityEcon, home = { x: P.pos.x, z: P.pos.z };
    const J = window.J = {
      home, st: () => C.cityChuteState(), agl: () => { const s = C.cityChuteState(); return s ? s.agl : 0; },
      // k: called every frame; ends when it says so or after so many seconds of the game
      run: (k, secs) => new Promise((done) => { J.go = { k, secs, t: 0, done }; setTimeout(() => { if (J.go && J.go.done === done) { J.go = null; done(-1); } }, 60000); }),
      reset: (x, y, z) => { for (const q in C.keys) C.keys[q] = false; P.dead = false; P.hp = 200; if (C.game) C.game.wanted = 0; P.driving = false; P.pos.set(x, y, z); P.vy = 0; P.grounded = false; P._fallPeak = 0; },
      jump: (h, o) => { o = o || {}; const x = o.x == null ? home.x : o.x, z = o.z == null ? home.z : o.z; J.reset(x, (C.floorAt ? C.floorAt(x, z) || 0 : 0) + h, z); C.cam.yaw = o.yaw || 0; C.cam.pitch = o.pitch == null ? 0.22 : o.pitch; C.cityJump.begin({ heading: C.cam.yaw + Math.PI, vx: -Math.sin(C.cam.yaw) * 40, vz: -Math.cos(C.cam.yaw) * 40, vy: 0 }); },
      stand: async () => { J.reset(home.x, (CBZ.floorAt(home.x, home.z) || 0) + 0.05, home.z); await J.run(() => !J.st() && P.grounded, 4); },
      own: (n, on) => { while (E.count(n) > 0) E.take(n, 1); if (on) E.add(n, 1); }, key: (k, on) => { C.keys[k] = on; if (on) dispatchEvent(new KeyboardEvent("keydown", { key: k })); },
    };
  });
  await p.evaluate(() => { J.frames = 0; CBZ.onUpdate(99, (dt) => { J.frames++; const g = J.go; if (!g) return; g.t += dt; if (g.k() || g.t > g.secs) { J.go = null; g.done(g.t); } }); });
  const t00 = Date.now(), run = (f, a) => p.evaluate(f, a);
  let r;

  r = await run(async () => { const S = CBZ.cityEcon.SHOP_STOCK, I = CBZ.cityEcon.ITEMS; return { a: Object.keys(S).filter((k) => S[k].includes("Wingsuit")), b: Object.keys(S).filter((k) => S[k].includes("Parachute")), v: CBZ.cityEcon.buyPrice("Wingsuit"), q: CBZ.cityEcon.buyPrice("Parachute") }; });
  ok(r.a.length && r.b.length && r.v > r.q && r.q > 0, "both are for sale", `suit ${r.a} $${r.v}, parachute ${r.b} $${r.q}`);

  r = await run(async () => { J.own("Wingsuit", 0); J.own("Parachute", 0); J.jump(600); let v = 0; await J.run(() => { v = Math.max(v, -CBZ.player.vy); return J.agl() < 250; }, 25); const s = J.st(); return { v, suit: s && s.suit }; });
  ok(r.v > 48 && r.v < 60 && !r.suit, "without a suit he falls at about 54 m/s", r.v.toFixed(1));

  r = await run(async () => { CBZ.player.pos.y += 350; CBZ.cityChuteDeploy(); const t = await J.run(() => { const s = J.st(); return !s || s.opening >= 1; }, 8); await J.run(() => false, 3); return { t, sink: -CBZ.player.vy, sp: CBZ.bailoutAudit().vf }; });
  ok(r.t > 1.8 && r.t < 4, "the parachute takes two or three seconds to open", r.t.toFixed(1) + " s");
  ok(r.sink > 3 && r.sink < 6 && r.sp > 8 && r.sp < 15, "it glides", `sinks ${r.sink.toFixed(1)}, goes ${r.sp.toFixed(1)} m/s`);

  r = await run(async () => { const y0 = CBZ.cam.yaw; J.key("d", true); await J.run(() => false, 2); const b = J.st().bank, d = CBZ.cam.yaw - y0; J.key("d", false); return { b, d }; });
  ok(r.b > 0.15 && r.d < -0.8, "the right brake turns it right", `bank ${r.b.toFixed(2)}, ${(r.d * 57.3).toFixed(0)} deg`);

  r = await run(async () => { J.key("f", true); await J.run(() => false, 0.3); const a = J.st(); await J.run(() => false, 0.5); const held = J.st().phase; J.key("f", false); await J.run(() => false, 0.6); J.key("f", true); await J.run(() => J.st() && J.st().phase === "canopy", 1); J.key("f", false); const b = J.st(); return { a: a.phase, held, b: b.phase, left: b.left }; });
  ok(r.a === "freefall" && r.held === "freefall", "let go, he falls again and the held key does not pull the reserve");
  ok(r.b === "canopy" && r.left === 0, "the reserve opens, and it is the last one", `left ${r.left}`);

  r = await run(async () => { await J.run(() => J.st().opening >= 1, 6); CBZ.player.pos.y -= Math.max(0, J.agl() - 30); await J.run(() => { const s = J.st(); if (s && s.agl < 5) CBZ.keys.s = true; return !s; }, 25); await J.run(() => false, 0.5); CBZ.keys.s = false; const P = CBZ.player; return { on: !J.st(), hp: P.hp, dead: P.dead, y: P.pos.y - CBZ.floorAt(P.pos.x, P.pos.z), can: 0 }; });
  ok(r.on && !r.dead && r.hp >= 195, "flared, he lands unhurt", `hp ${r.hp}, ${r.y.toFixed(1)} m over the ground`);

  r = await run(async () => { J.own("Wingsuit", 1); J.jump(900); const P = CBZ.player; await J.run(() => J.st().speed > 30 && J.st().agl < 700, 25); const a = { x: P.pos.x, y: P.pos.y, z: P.pos.z }; await J.run(() => !J.st() || a.y - P.pos.y > 150, 25); const s = J.st(); const g = Math.hypot(P.pos.x - a.x, P.pos.z - a.z) / (a.y - P.pos.y); return { g, suit: s && s.suit, v: s && s.speed }; });
  ok(r.suit && r.g > 1.9 && r.g < 3.4, "the suit flies 2 to 3.4 m forward for each one down", `${r.g.toFixed(2)} at ${r.v.toFixed(0)} m/s`);

  r = await run(async () => { J.jump(900, { pitch: 1.0 }); const P = CBZ.player; let dive = 0, sink = 0; await J.run(() => { dive = Math.max(dive, J.st().speed); return J.st().agl < 550; }, 20); CBZ.cam.pitch = -0.3; let up = -99, low = 1e9; await J.run(() => { up = Math.max(up, P.vy); low = Math.min(low, J.st() ? J.st().speed : 0); return false; }, 9); return { dive, up, low }; });
  ok(r.dive > 50 && r.up > 0 && r.low < r.dive * 0.6, "a dive is fast, and pulled up it is spent on height", `${r.dive.toFixed(0)} m/s, climbs ${r.up.toFixed(1)}, slows to ${r.low.toFixed(0)}`);

  r = await run(async () => { await J.stand(); J.own("Wingsuit", 0); J.own("Parachute", 0); const P = CBZ.player; let o = J.home; for (let k = 0; k < 400; k++) { const x = J.home.x + Math.cos(k * 2.4) * k * 2, z = J.home.z + Math.sin(k * 2.4) * k * 2; if (!CBZ.cityWaterAt(x, z) && [-6, 0, 6].every((a) => [-6, 0, 6].every((b) => CBZ.surfaceTopAt(x + a, z + b, 1e6, 1) < CBZ.floorAt(x, z) + 1))) { o = { x, z }; break; } } const top = (h) => { J.reset(o.x, CBZ.floorAt(o.x, o.z) + h, o.z); P.vy = -9; P._fallPeak = 9; }; if (CBZ.game.cityOutfitId === "wingsuit") CBZ.cityWearOutfit("street", { silent: true }); top(120); await J.run(() => !!J.st(), 2.5); const none = !!J.st(); J.own("Parachute", 1); top(120); await J.run(() => !!J.st(), 2.5); const has = !!J.st(), did = CBZ.cityChuteDeploy(); await J.run(() => !J.st(), 30); return { none, has, did, hp: P.hp, dead: P.dead }; });
  ok(!r.none && r.has && r.did && !r.dead, "off a roof: only who owns a parachute has one", JSON.stringify(r));

  r = await run(async () => { let w = null; for (let R = 200; R < 5200 && !w; R += 60) for (let k = 0; k < 48 && !w; k++) { const x = J.home.x + Math.cos(k * 0.1309) * R, z = J.home.z + Math.sin(k * 0.1309) * R; if (CBZ.cityWaterAt(x, z) && [[160, 0], [-160, 0], [0, 160], [0, -160], [80, 80], [-80, 80], [80, -80], [-80, -80]].every((d) => CBZ.cityWaterAt(x + d[0], z + d[1]))) w = { x, z }; } if (!w) return null; J.jump(130, w); CBZ.cityChuteDeploy(); const P = CBZ.player; await J.run(() => { const s = J.st(); if (s && s.agl > 25 && s.opening >= 1) P.pos.y -= s.agl - 20; return !s; }, 40); await J.run(() => !!P._swim, 3); return { swim: !!P._swim, dead: P.dead, hp: P.hp, y: P.pos.y, still: J.st(), w, water: CBZ.cityWaterAt(P.pos.x, P.pos.z), fl: CBZ.floorAt(P.pos.x, P.pos.z), gr: P.grounded }; });
  ok(r && r.swim && !r.dead, "into the water, and he swims", JSON.stringify(r));

  r = await run(async () => { const B = CBZ.city && CBZ.city.arena, P = CBZ.player; J.own("Wingsuit", 1); const a = CBZ.game.cityOutfitId; J.reset(J.home.x, CBZ.floorAt(J.home.x, J.home.z) + 0.05, J.home.z); await J.run(() => P.grounded, 2); if (a === "wingsuit") CBZ.cityJump.wear("Wingsuit"); const was = CBZ.game.cityOutfitId; CBZ.cityJump.wear("Wingsuit"); await J.run(() => false, 0.3); const on = CBZ.game.cityOutfitId, cloth = !!(CBZ.playerChar._wingsuit && CBZ.playerChar._wingsuit.mesh.visible); CBZ.cityJump.wear("Wingsuit"); await J.run(() => false, 0.3); return { was, on, off: CBZ.game.cityOutfitId, cloth, gone: !CBZ.playerChar._wingsuit || !CBZ.playerChar._wingsuit.mesh.visible }; });
  ok(r.on === "wingsuit" && r.cloth && r.off === r.was && r.gone, "put on and taken off again, he is back in what he wore", `${r.was} > ${r.on} > ${r.off}`);
  r = await run(async () => { J.own("Wingsuit", 1); J.jump(70); const P = CBZ.player; const s0 = CBZ.cityJump.worn("Wingsuit"); await J.run(() => !J.st(), 20); return { s0, dead: P.dead, hp: P.hp }; });
  ok(r.s0 && (r.dead || r.hp < 150), "who does not pull hits the ground", `hp ${Math.round(r.hp)}`);

  // hit in the seat or in the air, he was "grounded" up there, and killed by a street 400 metres below him
  r = await run(async () => { J.own("Wingsuit", 0); await J.stand(); const P = CBZ.player, out = []; for (const [air, when] of [[true, 0], [true, 1.5], [false, 1.5]]) { const hit = () => Object.assign(P._phys = P._phys || {}, { air, down: air ? 0 : 1.5, vx: 4, vy: 3, vz: 0, spin: 1, kx: 0, kz: 0, fl: 0 }); if (!when) hit(); J.jump(400); if (when) { await J.run(() => false, when); hit(); } await J.run(() => false, 1.5); out.push({ agl: Math.round(J.agl()), hp: Math.round(P.hp), dead: P.dead }); } CBZ.cityChuteDeploy(); await J.run(() => J.st() && J.st().opening >= 1, 6); CBZ.playerThrow({ vx: 5, vy: 3, vz: 0 }); await J.run(() => false, 0.5); out.push({ agl: Math.round(J.agl()), hp: Math.round(P.hp), dead: P.dead }); return out; });
  ok(r.every((q) => q.agl > 60 && q.hp > 195 && !q.dead), "knocked about in the air, he goes on falling", JSON.stringify(r));

  const fr = await run(() => J.frames); console.log(`     ${world}: ${fr} frames in ${((Date.now() - t00) / 1000).toFixed(0)} s`);
  ok(!errs.length, "no errors", errs.slice(0, 3).join(" | ") || null);
  await p.context().close();
}
try { await Promise.all(want.map((w) => play(w).catch((e) => { failed++; console.log("FAIL " + w + ": " + e.message.slice(0, 400)); }))); }
finally { await browser.close(); server.kill(); }
console.log(failed ? failed + " failed" : "all good"); process.exit(failed ? 1 : 0);
