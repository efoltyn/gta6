#!/usr/bin/env node
/* tools/president-visit-shots.mjs — LOOK AT THE VICE PRESIDENT AND AT
   SOMEBODY WHO CAME WHEN YOU CALLED. One boot of the real page, Gang City's
   own President (the estate slice), and these pictures:
     1-vp-office   the Vice President in his office, from its door
     2-vp-desk     sent for: he stands in front of your desk, his line and your
                   answers on screen
     3-calls       the phone's Calls list, the Vice President at the top
     4-ask         a governor on the line, "Come to my office" the first button
     5-arch        she stands for the officer at the gate arch
     6-guest-desk  she stands in front of your desk, the answers up
     7-side        you speak from the balcony, he is at your shoulder
   (Whether they walk, arrive and leave is tools/president-visit-check.mjs; this
   is only for a human eye.) The world is stepped, not waited for, so a visit
   of two minutes is taken as fast as the machine can step it.
     node tools/president-visit-shots.mjs [--out dir] [--phone] [--gpu real] [--only 1,2,5] */
import { launch, sleep, ROOT } from "./lib/cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const OUT = path.resolve(ROOT, arg("--out", "artifacts/president-visit")), PHONE = args.includes("--phone");
const only = arg("--only", "").split(",").filter(Boolean), want = (n) => !only.length || only.includes(String(n));
const W = PHONE ? 393 : 1280, H = PHONE ? 852 : 720;
mkdirSync(OUT, { recursive: true });
const rig = await launch({ rafBudget: 0, gpu: arg("--gpu", "real"), window: W + "," + H });
const T0 = Date.now(), t = () => ((Date.now() - T0) / 1000).toFixed(0) + "s";
const J = async (e) => { try { return await rig.evl(e, true); } catch (er) { return "ERR " + er.message; } };
const run = (js) => J("(function(){ " + js + " })()");
const frames = async (n) => { const f = await J("CBZ.renderer.info.render.frame"); await rig.wait(`CBZ.renderer.info.render.frame >= ${(+f || 0) + n}`, 60000, 200); };
async function shot(name) {
  await frames(6);
  const r = await rig.send("Page.captureScreenshot", { format: "png" }), f = path.join(OUT, (PHONE ? "phone-" : "") + name + ".png");
  writeFileSync(f, Buffer.from((r.result || r).data, "base64"));
  console.log("  wrote", f, t());
}
// step the world until `js` is true, `sec` seconds of it at most
// (an aide who comes in with a question is answered "no" on the way: with
// nobody answering him he stands there, and the visitor waits outside)
let last = "";
async function until(js, sec) {
  for (let s = 0; s < sec; s += 1) {
    const ok = await run("for (var i = 0; i < 20; i++) CBZ.stepSim(1/20); return !!(" + js + ");"); if (ok === true) return true;
    const w = await run("var a = CBZ.presidentOffice.audit(), g = CBZ.presidentOffice.guest(); if (a.aide === 'talk' && !(g && /^in:/.test(g.phase))) CBZ.campaignUI.choose('no'); return (g ? g.id + ' ' + g.phase : '-') + ' / aide ' + (a.aide ? a.aideRole + ' ' + a.aide : '-') + (a.turnedBack ? ' / turned back: ' + a.turnedBack : '');");
    if (w !== last) { last = w; console.log("    " + s + "s", w); }
  }
  console.log("  NOT REACHED:", js); return false;
}
// where you stand and what you look at (feet on the floor you name)
const stand = (x, y, z, lx, lz, pitch) => run(`var P = CBZ.player; P.pos.set(${x}, ${y}, ${z}); P.vy = 0; P.grounded = true; if (CBZ.playerChar) CBZ.playerChar.group.position.copy(P.pos);
  var dx = (${lx}) - (${x}), dz = (${lz}) - (${z}); if (CBZ.cam) { CBZ.cam.yaw = Math.atan2(-dx, -dz); CBZ.cam.pitch = ${pitch == null ? 0.05 : pitch}; } if (CBZ.setFPS) CBZ.setFPS(true); return 1;`);
const atDesk = () => run("if (CBZ.setFPS) CBZ.setFPS(false); CBZ.presidentOffice._relocate(); return 1;");
// ring somebody and have him at the gate now, himself, whatever his day looks like
const send = (find) => run(`var M = CBZ.presidentMeet, P = M.people().find(function (p) { return ${find}; }); if (!P) return null; M.memory().who[P.id] = { like: 30, fear: 0, owes: 0, wrong: null, wrongDay: -99, word: null, asked: -99, no: 0 };
  var a = M.ask(P.id), v = M.expected(P.id); if (v) { v.t = CBZ.dayTime(); v.sub = null; } return P.name + ": " + a.line;`);
const phase = (p) => `CBZ.presidentOffice.guest() && CBZ.presidentOffice.guest().phase === '${p}'`;
try {
  await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: PHONE });
  if (PHONE) await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await rig.open("index.html", "slice=estate&seed=260811&cfg_PAUSE_ON_HIDDEN=0" + (PHONE ? "&device=phone" : ""));
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 300000, 500); console.log("title", t());
  await run("if (CBZ.setCityOrigin) CBZ.setCityOrigin('president'); var b = document.querySelector('[data-origin=\"president\"]'); if (b) b.click(); document.getElementById('playBtn').click(); return 1;");
  await rig.wait("CBZ.game.state === 'playing' && CBZ.presidentOffice && CBZ.presidentOffice.audit().built && CBZ.presidentStaff", 300000, 800); console.log("in office", t());
  // (the first seconds of a term put him back at his desk whatever we do)
  await until("CBZ.presidentStaff.audit().vpAt === 'office' && !CBZ.presidentOffice.audit().aide && !CBZ.presidentOffice.audit().spawnPending", 60);
  console.log("vp", JSON.stringify(await J("CBZ.presidentStaff.audit()")));
  if (want(1)) {
    const r = await J("JSON.stringify(CBZ.presidentInteriorRooms().find(function (r) { return r.key === 'vpoffice'; }).landmarks)"), L = JSON.parse(r);
    await stand(L.doorIn.x, L.doorIn.y, L.doorIn.z, L.stand.x, L.stand.z); await until("true", 2); await shot("1-vp-office");
    await atDesk(); await until("true", 3);
  }
  if (want(2)) { console.log(await send("p.id === 'vp'")); if (await until(phase("in:talk"), 70)) { await until("true", 4); await shot("2-vp-desk"); } await run("if (CBZ.campaignUI) CBZ.campaignUI.choose('favour'); return 1;"); await until("true", 2); await shot("2b-vp-work"); await run("CBZ.campaignUI.choose('f:truth'); return 1;"); await until("true", 7); await run("CBZ.campaignUI.choose('bye'); return 1;"); await until("CBZ.presidentStaff.audit().vpAt === 'office'", 60); }
  if (want(3)) { await run("CBZ.phoneOpen('calls'); return 1;"); await sleep(1500); await shot("3-calls"); }
  if (want(4)) { await run("var P = CBZ.presidentMeet.people().find(function (p) { return p.kind === 'gov'; }); CBZ.phoneOpen('calls'); CBZ.phoneApps.call(P.id); return 1;"); await sleep(1500); await shot("4-ask"); await run("CBZ.phoneApps.hangup(); if (CBZ.phoneClose) CBZ.phoneClose(); return 1;"); }
  if (want(5) || want(6)) {
    console.log(await send("p.kind === 'gov'"));
    if (await until(phase("check") + " || " + phase("arch"), 60) && want(5)) {
      const G = JSON.parse(await J("JSON.stringify(CBZ.presidency.site().security.gate.arch)"));
      // two metres in front of her, on her side of the arch, no officer in between
      const Q = JSON.parse(await J("(function(){ var p = CBZ.presidentOffice.guest().ped.pos; return JSON.stringify({ x: p.x, z: p.z }); })()"));
      await stand(Q.x - 2.6, 0.1, Q.z + 1.2, Q.x, Q.z); await shot("5-arch"); await atDesk();
    }
    if (want(6) && await until(phase("in:talk"), 200)) { await until("true", 4); await shot("6-guest-desk"); await run("CBZ.campaignUI.choose('lean'); return 1;"); await until("true", 2); await shot("6b-guest-lean"); }
    await run("CBZ.campaignUI.clearDialogue(); return 1;"); await until("true", 5);
  }
  if (want(7)) { await run("CBZ.presidentPublic._startNow('speech'); return 1;"); await until("CBZ.presidentStaff.audit().vpAt === 'stage'", 170); await run("if (CBZ.setFPS) CBZ.setFPS(false); if (CBZ.cam) { CBZ.cam.yaw += 2.6; CBZ.cam.pitch = 0.1; } return 1;"); await until("true", 1); await shot("7-side"); }
  console.log("office", JSON.stringify(await J("CBZ.presidentOffice.audit()")).slice(0, 400)); console.log("errors", rig.errors.slice(0, 8));
} catch (e) { console.error("FAILED:", e.message); }
finally { await rig.close(); process.exit(0); }
