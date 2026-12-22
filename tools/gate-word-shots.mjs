#!/usr/bin/env node
/* tools/gate-word-shots.mjs — A MAN WITHOUT A GUN WALKS PAST THE ARCH OF THE WHITE HOUSE. A film for a human eye.
   One boot (Frontier, a new settler, no gun, no stars), stepped. Three times past the arch, beside it, over the barrier arm (through the arch
   a man without a gun may go in, and nobody says a word):
     1  he goes in at a quick walk, hears what he is told, stops about 20 m in and stands there for 15 s
     2  he turns round and walks out again, and stands 12 m outside the gate for 8 s
     3  he goes in and on, whatever they say: they run after him and throw him down (empty hands), and that is right
   Every second: where, health, stars, what was said to him, who aims at him.
     node tools/gate-word-shots.mjs [--phone] [--out dir] [--seed 90210] */
import { launch, sleep, ROOT } from "./lib/cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const OUT = path.resolve(ROOT, arg("--out", "artifacts/gate-word")), PHONE = args.includes("--phone"), W = PHONE ? 393 : 1280, H = PHONE ? 852 : 720; mkdirSync(OUT, { recursive: true });
const rig = await launch({ rafBudget: 0, gpu: arg("--gpu", "real"), window: W + "," + H }), T0 = Date.now(), t = () => ((Date.now() - T0) / 1000).toFixed(0) + "s";
const J = async (e) => { try { return await rig.evl(e, true); } catch (er) { return "ERR " + er.message; } }, run = (js) => J("(function(){ " + js + " })()");
const read = async (js) => { const r = await run("return JSON.stringify((function(){ " + js + " })());"); try { return JSON.parse(r); } catch (e) { console.log("  FAIL the page answered:", r); return null; } };
const frames = async (n) => { const f = await J("CBZ.renderer.info.render.frame"); await rig.wait(`CBZ.renderer.info.render.frame >= ${(+f || 0) + n}`, 60000, 200); };
async function shot(name) { await frames(5); const r = await rig.send("Page.captureScreenshot", { format: "png" }), f = path.join(OUT, (PHONE ? "phone-" : "") + name + ".png"); writeFileSync(f, Buffer.from((r.result || r).data, "base64")); console.log("  wrote", f, t()); }
const SEE = "var S = window.__gw, P = CBZ.player, G = S.G, say = S.said.splice(0), w = CBZ.protection._presidential(), n = 0; (CBZ.cityPeds || []).forEach(function (p) { if (p && !p.dead && p.rage && (p.rage === P || p.rage === (CBZ.city && CBZ.city.playerActor))) n++; }); return { inside: +(G.lineZ - P.pos.z).toFixed(1), hp: Math.round(P.hp), dead: !!P.dead, stars: CBZ.game.wanted | 0, lamp: w.gate && w.gate.lamp, posture: w.posture, against: n, guards: w.posts.filter(function (p) { return p.ped && !p.ped.dead; }).length, hit: S.hit.splice(0), said: say, after: w.posts.filter(function (p) { return p.after; }).length, nearest: Math.round(Math.min.apply(null, w.posts.filter(function (p) { return p.ped && p.role !== 'counter-sniper'; }).map(function (p) { return Math.hypot(p.ped.pos.x - P.pos.x, p.ped.pos.z - P.pos.z); }))), caught: S.caught || null };";
const look = (z) => run("var P = CBZ.player, S = window.__gw; if (CBZ.setFPS) CBZ.setFPS(false); var y = Math.atan2(S.G.x - P.pos.x, (" + z + ") - P.pos.z); CBZ.cam.yaw = y + Math.PI; CBZ.cam.pitch = 0.08; if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = y; return 1;");
try {
  await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: PHONE });
  if (PHONE) await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await rig.open("index.html", "mode=city&frontier=1&seed=" + arg("--seed", "90210") + "&cfg_PAUSE_ON_HIDDEN=0" + (PHONE ? "&device=phone" : ""));
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 300000, 500); console.log("title", t());
  await run("document.getElementById('playBtn').click(); return 1;"); await rig.wait("CBZ.game.state === 'playing' && CBZ.protection && CBZ.player && CBZ.player.pos", 300000, 800); console.log("in Frontier", t());
  // you stand before the gate, the camera the other way, until it is built and manned
  await run("var P = CBZ.player; if (CBZ.cityHour) CBZ.cityHour(11.5); P.pos.set(770, 0, -762); P.vy = 0; if (CBZ.bodyTeleported) CBZ.bodyTeleported(P); CBZ.cam.yaw = 0; CBZ.game.wanted = 0; CBZ.game.heat = 0; P.hp = P.maxHp || 100; return 1;");
  let G = null; for (let k = 0; k < 40 && !G; k++) { await run("for (var i = 0; i < 20; i++) CBZ.stepSim(1 / 20); return 1;"); await sleep(30); G = await read("var w = CBZ.protection._presidential(); if (!w.gate || w.posts.filter(function (p) { return p.role === 'gate' && p.ped; }).length < 2) return null; return { x: w.gate.arch.x, z: w.gate.arch.z, bx: w.gate.barrier.x, bz: w.gate.barrier.z };"); }
  console.log("the gate", JSON.stringify(G) + (G ? "" : " NOT REACHED: no guards came"));
  if (G) {
    await run("var S = window.__gw = { G: { x: " + G.bx + ", bz: " + G.bz + ", lineZ: " + G.z + " }, said: [], hit: [], t: 0 }, sp = CBZ.speech; if (sp && sp.say) { var s0 = sp.say; sp.say = function (who, text) { var r = s0.apply(this, arguments); if (r !== false) S.said.push((who && who.name || '?') + ': ' + text); return r; }; } var h0 = CBZ.cityHurtPlayer; CBZ.cityHurtPlayer = function (n, x, z, why) { S.hit.push(Math.round(n) + ' ' + why); return h0.apply(this, arguments); }; S.held = function () { var AR = CBZ.arrest; return !!(CBZ.game.busted || (AR && AR.active && AR.active()) || CBZ.protection._presidential().posts.some(function (p) { return p.ped && p.ped._seizing; })); }; S.go = function (n, v, to) { var P = CBZ.player; for (var i = 0; i < n * 20; i++) { if (S.held()) { if (!S.caught) S.caught = +(S.G.lineZ - P.pos.z).toFixed(1); CBZ.stepSim(1 / 20); S.t += 0.05; continue; } if (v && !P.dead) P.pos.z = v > 0 ? Math.max(to, P.pos.z - v / 20) : Math.min(to, P.pos.z - v / 20); /* the barrier arm (1.2 m) and the bollards behind it: he climbs over them */ if (!P.dead && P.pos.z < S.G.bz + 1.7 && P.pos.z > S.G.bz - 6.5) { P.pos.y = 1.4; P.vy = 0; } CBZ.stepSim(1 / 20); S.t += 0.05; if (!P.dead) { P.pos.x = S.G.x; } } }; return 1;");
    const back = () => run("var P = CBZ.player, S = window.__gw; if (P.dead) return 0; P.pos.set(S.G.x, 0, S.G.lineZ + 9); if (CBZ.bodyTeleported) CBZ.bodyTeleported(P); P.hp = P.maxHp || 100; return 1;");
    const sec = async (v, to, nm) => { await run("window.__gw.go(1, " + v + ", " + to + "); return 1;"); await sleep(20); const q = await read(SEE); console.log("  " + nm + " " + JSON.stringify(q)); return q; };
    await back(); await look(G.z - 60); let told = false, q = null, alive = null;
    console.log("--- 1: in at a quick walk, stops 20 m in"); for (let k = 0; k < 14; k++) { q = await sec(3.4, G.z - 20, "goes in "); if (!q || q.dead) break; if (!told && q.said.some((l) => /ground/i.test(l))) { told = true; await look(G.z - 60); await shot("1a-he-is-told"); } if (q.inside > 19.5) break; }
    for (let k = 0; k < 15 && q && !q.dead; k++) { q = await sec(0, 0, "stands  "); if (k === 6) { await look(G.z); await shot("1b-he-stands"); } } alive = !!(q && !q.dead); console.log("  15 s LATER HE IS", alive ? "ALIVE, health " + q.hp : "DEAD"); await shot("1c-15-s-later");
    if (alive) { console.log("--- 2: he turns round and goes"); await look(G.z + 40); for (let k = 0; k < 14 && !q.dead; k++) { q = await sec(-3, G.z + 12, "goes out"); if (q.inside < -11.5) break; } for (let k = 0; k < 8 && !q.dead; k++) q = await sec(0, 0, "outside "); console.log("  OUTSIDE HE IS", q.dead ? "DEAD" : "ALIVE, health " + q.hp + ", stars " + q.stars); await look(G.z - 20); await shot("2-outside-again"); }
    if (q && !q.dead) { console.log("--- 3: in and on, whatever they say"); await run("CBZ.game.wanted = 0; CBZ.game.heat = 0; return 1;"); await back(); await look(G.z - 60); let end = 0; for (let k = 0; k < 26 && !q.dead; k++) { q = await sec(3.4, G.z - 70, "goes on "); if (q.after && !told.run) { told = { run: true }; await shot("3a-they-run-after-him"); } if (q.caught && !end) { end = k; await look(G.z - 60); await shot("3b-thrown-down"); } if (end && k - end > 5) break; } await shot("3c-and-then"); console.log("  THE ONE WHO WENT ON IS", q.caught ? "THROWN DOWN, " + q.caught + " m inside, health " + q.hp : q.dead ? "DEAD" : "STILL WALKING, health " + q.hp); }
  }
  console.log("errors", rig.errors.slice(0, 8));
} catch (e) { console.log("FAILED:", e.message); } finally { await rig.close(); }
