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
     8             (no picture, a boot of its own) a visitor nobody holds awake
                   falls asleep at the gate: that is how they were lost
   (Whether they walk, arrive and leave is tools/president-visit-check.mjs; this
   is only for a human eye.) The world is stepped, not waited for, so a visit
   of two minutes is taken as fast as the machine can step it.
     node tools/president-visit-shots.mjs [--out dir] [--phone] [--gpu real] [--only 1,2,5] [--seed 260811] [--day 0.4] [--attack check]
   --attack PHASE: the moment the visitor is at PHASE (gate, check, arch, walk,
   wait, in:talk) a car with gunmen starts up the drive; they get out 20 s
   later. A term has no attack of its own in its first days, so without this no
   run here goes through one. */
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
/* EVERY PHASE OF A VISIT, LOOKED AT EVERY TICK: how it ended first, then when,
   how far he is from the President (and from the camera: city/peds.js measures
   from both), whether his body is in the scene, on the roster, asleep as a far
   record. He is still followed after the visit has let go of him, once: that is
   when it matters. And THE WORLD ROUND THE HOUSE, because it ends visits: the
   detail's posture and why, the crowd's stage, anger, pressure and size, what
   raised them and from where, how many hold the gate, which of its two
   triggers let the crowd through, and who was next to every man who fell. */
const TRACE = `window.__vt || (window.__vt = (function () {
  var T = { t: 0, last: '', id: null, ped: null, told: null, ended: null, out: [], w: '', tick: 0, mob: null, over: false, down: [] };
  var say = function (l) { T.out.push(T.t.toFixed(1) + 's ' + l); };
  var from = function () { var L = String(new Error().stack).split('\\n').filter(function (l) { return /src\\/city/.test(l); }); return L.slice(0, 2).map(function (l) { var m = l.match(/([a-z_0-9]+\\.js)[^:]*:(\\d+)/i); return m ? m[1] + ':' + m[2] : '?'; }).join(' < '); };
  var mob = function () { try { var p = CBZ.presidentPublic.protests()[0]; return p && p.mob ? CBZ.mob.get(p.mob) : null; } catch (e) { return null; } };
  var mobLine = function (m) { return m ? 'crowd ' + m.size + ' (' + m.agents + ' bodies), stage ' + m.stage + ', anger ' + m.anger + ', pressure ' + m.pressure + (m.line ? ', police line ' + m.line.officers + ' men' + (m.line.broken ? ' BROKEN' : '') + ' strength ' + m.line.strength + '/' + m.line.breakAt : ', no police line') + ', dead ' + m.dead : 'no crowd'; };
  var gate = function () { try { var g = CBZ.protection.gateDefenseCount(), P = CBZ.protection._presidential().posts.filter(function (u) { return u.role === 'gate' || u.role === 'pen' || u.role === 'patrol'; });
    return 'gateDefenseCount alive ' + g.alive + ' (gate ' + g.gateAlive + ') of ' + g.total + ', on post ' + g.onPost + ', coming ' + g.coming + ', posts live ' + g.live + ': ' + P.map(function (u) { return u.id + (u.ped ? u.ped.dead ? ' DEAD' : u.ped._dormant ? ' asleep' : '' : ' EMPTY'); }).join(', '); } catch (e) { return 'gate ? ' + e.message; } };
  var alarm = function () { try { var d = CBZ.protection.detail('president'); return d.posture + (d.reason ? ' (' + d.reason + ')' : ''); } catch (e) { return '?'; } };
  ['provoke', 'setAnger', 'confront', 'react', 'openFire', 'alarm', 'shots', 'gas'].forEach(function (k) { var f = CBZ.mob && CBZ.mob[k]; if (typeof f !== 'function') return;
    CBZ.mob[k] = function () { var a = mob(), r = f.apply(this, arguments), b = mob(); if (a && b && (a.anger !== b.anger || a.pressure !== b.pressure || a.stage !== b.stage)) say('CROWD ' + k + '(' + [].slice.call(arguments, 1).join(', ') + ') from ' + from() + ': anger ' + a.anger + ' -> ' + b.anger + ', pressure ' + a.pressure + ' -> ' + b.pressure + ', ' + a.stage + ' -> ' + b.stage); T.mob = b; return r; }; });
  if (CBZ.protection && CBZ.protection.setGateOverrun) { var so = CBZ.protection.setGateOverrun; CBZ.protection.setGateOverrun = function (on) { if (on) { var m = mob(); say('*** THE GATE IS OVERRUN, called from ' + from() + '. Trigger: ' + (m && m.stage === 'breach' ? 'the crowd reached stage breach' : 'overrunByDef (too few alive at the gate), the crowd is only at stage ' + (m && m.stage)) + '. ' + mobLine(m) + '. ' + gate()); } return so.apply(this, arguments); }; }
  // the same name can be another body (a post always makes the same person): each has a number and an age
  var ids = new Map(), born = function (q) { var r = ids.get(q); if (!r) { r = { n: ids.size + 1, t: T.t }; ids.set(q, r); } return r; };
  var did = function (q) { var v = q._vt || {}, b = v.by; return '; put down by: ' + (b ? (b === CBZ.player || b.isPlayer ? 'the President' : who(b)) : 'nobody named') + ', cause ' + (v.cause || '?'); };
  var who = function (q) { var r = born(q); return (q.name || '?') + ' #' + r.n + ' (' + (T.t - r.t).toFixed(0) + ' s old) [' + (q._protRole || q.job || q.kind || '?') + (q._stormer ? ', stormer' : q._mob ? ', crowd' : '') + (q.armed ? ', armed ' + (q.weapon || '') : '') + ', ' + q.state + ']'; };
  T.world = function () {
    var m = mob(), k = alarm() + ' / shut ' + !!CBZ.presidentOffice.audit().shut + ' / ' + (m ? m.stage : 'no crowd') + (CBZ.presStorm && CBZ.presStorm.active() ? ' / STORM ' + JSON.stringify(CBZ.presStorm.audit()).slice(0, 160) : '');
    if (k !== T.w || (m && T.mob && Math.abs(m.anger - T.mob.anger) >= 0.08)) { T.w = k; T.mob = m; say('WORLD posture ' + k + ' / ' + mobLine(m)); }
    var P = CBZ.cityPeds;
    for (var j = 0; j < P.length; j++) if (P[j]._protRole || P[j]._protUnit || P[j]._stormer || P[j]._cellRank) born(P[j]);
    for (var i = 0; i < P.length; i++) { var q = P[i]; if (!(q.dead || q.ko > 0) || !(q === T.ped || q._presGuest || q._protRole || q._protUnit || q.kind === 'cop' || q.kind === 'security') || T.down.indexOf(q) >= 0) continue; T.down.push(q);
      var N = P.filter(function (o) { return o !== q && !o.dead && (o.rage === q || Math.hypot(o.pos.x - q.pos.x, o.pos.z - q.pos.z) < 4); }).slice(0, 5);
      say('DOWN ' + who(q) + (q._presGuest || q === T.ped ? ' *** THE VISITOR ***' : '') + (q.dead ? ' DEAD' : ' knocked out') + did(q) + ' at ' + q.pos.x.toFixed(0) + ',' + q.pos.z.toFixed(0) + '; by him or after him: ' + (N.map(function (o) { return who(o) + (o.rage === q ? ' AFTER HIM' : ''); }).join('; ') || 'nobody')); }
  };
  T.look = function () {
    var O = CBZ.presidentOffice, g = O.guest(), a = O.audit(), P = CBZ.player.pos, c = CBZ.camera.position;
    if ((T.tick++ % 5) === 0) T.world();
    if (g && g.ped && g.ped !== T.ped) { T.ped = g.ped; T.id = g.id; }
    var p = T.ped;
    if (a.told !== T.told) { T.told = a.told; say('YOU ARE TOLD: ' + a.told); }
    if (a.turnedBack !== T.ended) { T.ended = a.turnedBack; say('ENDED: ' + a.turnedBack); }
    var k = (g ? g.phase : 'NO VISIT') + (p ? ' ' + [p.group && p.group.parent ? 'in scene' : 'NOT IN SCENE', CBZ.cityPeds.indexOf(p) >= 0 ? 'on roster' : 'OFF ROSTER', p._dormant ? 'ASLEEP' : 'awake', p.dead ? 'DEAD' : p.restraint ? 'IN CUFFS' : p.state === 'flee' || p.state === 'fight' ? p.state : 'well'].join(', ') : '') + (a.aide ? ' / aide ' + a.aideRole + ' ' + a.aide : '') + (a.hold ? ' / ' + a.hold : '');
    if (k === T.last) return; T.last = k;
    var D = O.deskPoint && O.deskPoint(); if (a.aide && D) k += ' / you are ' + Math.hypot(P.x - D.x, P.z - D.z).toFixed(1) + ' m from your desk';
    say((T.id || '-') + ' ' + k + (p ? ' / ' + (p.name || '') + ', ' + (p.gender || '?') + ', ' + (p.job || '?') + ' / ' + Math.hypot(p.pos.x - P.x, p.pos.z - P.z).toFixed(0) + ' m from the President, ' + Math.hypot(p.pos.x - c.x, p.pos.z - c.z).toFixed(0) + ' m from the camera' : ''));
    if (!g) T.ped = null;
  };
  T.first = function () { var r = CBZ.presidency.status ? CBZ.presidency.status() : {}; say('START approval ' + r.approval + ' / ' + mobLine(mob()) + ' / posture ' + alarm() + ' / ' + gate() + ' / crisis ' + JSON.stringify(CBZ.presidentPublic.crisis()).slice(0, 200)); };
  T.first();
  return T;
})())`;
const flush = async () => { const L = await run("var T = " + TRACE + "; var o = T.out; T.out = []; return JSON.stringify(o);"); try { JSON.parse(L).forEach((l) => console.log("    " + l)); } catch (e) { console.log("    trace:", L); } };
// step the world until `js` is true, `sec` seconds of it at most
// (an aide who comes in with a question is answered "no" on the way: with
// nobody answering him he stands there, and the visitor waits outside)
const ATTACK = arg("--attack", ""); let attacked = false;
async function until(js, sec) {
  for (let s = 0; s < sec; s += 1) {
    if (ATTACK && !attacked && (await run("var g = CBZ.presidentOffice.guest(); return g ? g.phase : '';")) === ATTACK) {
      attacked = true; console.log("    *** THE ATTACK IS SET OFF NOW, she is at " + ATTACK + ":", await run("var Z = CBZ.presidency, t = Z._gateTarget(); if (!t) return 'no gate'; Z._att.armed = { at: t, t: 0, lit: false, fuse: 0, car: null }; return 'armed';"));
    }
    const ok = await run("var T = " + TRACE + "; for (var i = 0; i < 20; i++) { CBZ.stepSim(1/20); T.t += 0.05; T.look(); } return !!(" + js + ");"); await flush(); if (ok === true) return true;
    await run("var a = CBZ.presidentOffice.audit(), g = CBZ.presidentOffice.guest(); if (a.aide === 'talk' && !(g && /^in:/.test(g.phase))) CBZ.campaignUI.choose('no'); return 1;");
  }
  console.log("  NOT REACHED:", js); return false;
}
// how far somebody standing still may be before peds.js puts him to sleep, on this page's quality
const range = () => run("var v = CBZ.pedLOD && CBZ.pedLOD.vis || 95; return 'people drawn to ' + v + ' m, asleep past about ' + (Math.max(76, v * 1.6 + 4) + 12).toFixed(0) + ' m, quality ' + (CBZ.qualityLevel != null ? CBZ.qualityLevel : '?') + ', ' + CBZ.deviceClass;");
// where you stand and what you look at (feet on the floor you name)
const stand = (x, y, z, lx, lz, pitch) => run(`var P = CBZ.player; P.pos.set(${x}, ${y}, ${z}); P.vy = 0; P.grounded = true; if (CBZ.playerChar) CBZ.playerChar.group.position.copy(P.pos);
  var dx = (${lx}) - (${x}), dz = (${lz}) - (${z}); if (CBZ.cam) { CBZ.cam.yaw = Math.atan2(-dx, -dz); CBZ.cam.pitch = ${pitch == null ? 0.05 : pitch}; } if (CBZ.setFPS) CBZ.setFPS(true); return 1;`);
// from where you are, straight at whoever is visiting
const lookAt = () => run("var g = CBZ.presidentOffice.guest(), P = CBZ.player.pos; if (!g || !g.ped || !CBZ.cam) return 0; var dx = g.ped.pos.x - P.x, dz = g.ped.pos.z - P.z; CBZ.cam.yaw = Math.atan2(-dx, -dz); CBZ.cam.pitch = 0.05; if (CBZ.setFPS) CBZ.setFPS(true); return 1;");
const atDesk = () => run("if (CBZ.setFPS) CBZ.setFPS(false); CBZ.presidentOffice._relocate(); return 1;");
// ring somebody and have him at the gate now, himself, whatever his day looks
// like; on another seed the one asked for may refuse, then the next who will
const send = (find) => run(`var M = CBZ.presidentMeet, L = M.people(), T = [], said = [];
  L.forEach(function (p) { if (${find}) T.unshift(p); else if (/^(gov|sen|biz)$/.test(p.kind)) T.push(p); });
  for (var i = 0; i < T.length && i < 6; i++) { var P = T[i]; M.memory().who[P.id] = { like: 55, fear: 0, owes: 0, wrong: null, wrongDay: -99, word: null, asked: -99, no: 0 };
    var a = M.ask(P.id), v = M.expected(P.id); said.push(P.name + ": " + a.line); if (v) { v.t = CBZ.dayTime(); v.sub = null; break; } }
  return said.join(" | ");`);
const phase = (p) => `CBZ.presidentOffice.guest() && CBZ.presidentOffice.guest().phase === '${p}'`;
try {
  await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: PHONE });
  if (PHONE) await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await rig.open("index.html", "slice=estate&seed=" + arg("--seed", "260811") + "&cfg_PAUSE_ON_HIDDEN=0" + (PHONE ? "&device=phone" : ""));
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 300000, 500); console.log("title", t());
  await run("if (CBZ.setCityOrigin) CBZ.setCityOrigin('president'); var b = document.querySelector('[data-origin=\"president\"]'); if (b) b.click(); document.getElementById('playBtn').click(); return 1;");
  await rig.wait("CBZ.game.state === 'playing' && CBZ.presidentOffice && CBZ.presidentOffice.audit().built && CBZ.presidentStaff", 300000, 800); console.log("in office", t());
  // (--day: another time of the sky's day, 0..1, before anybody is rung)
  if (args.includes("--day")) await run("CBZ.dayPhase(" + (+arg("--day", "0.3")) + "); return 1;");
  console.log("seed", arg("--seed", "260811"), "hour", await run("return CBZ.citySunHour ? CBZ.citySunHour().toFixed(1) : '?';"));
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
  // no picture: the same walk to the gate with nobody held awake, as it was
  // when visitors were lost there. "ASLEEP" at the check is the cause, seen.
  if (only.length === 1 && want(8)) {
    console.log("WITHOUT THE HOLD (this one is meant to fall asleep at the check)"); console.log("  " + await range());
    await run("window.__wake = CBZ.cityPersonWake; CBZ.cityPersonWake = function (p, on) { return on === true ? p : window.__wake(p, on); }; return 1;");
    console.log(await send("p.kind === 'gov'")); await until(phase("arch"), 90);
    await run("CBZ.cityPersonWake = window.__wake; return 1;");
  }
  // THE WHOLE VISIT, and you never leave your chair: from the desk the gate is
  // far enough away for her to be lost there (she was). So this one goes first,
  // and the picture at the arch is taken of somebody else, afterwards.
  if (want(6)) {
    console.log(await send("p.kind === 'gov'")); console.log("  " + await range());
    if (await until(phase("in:talk"), 420)) { await until("true", 4); await lookAt(); await shot("6-guest-desk"); await run("CBZ.campaignUI.choose('lean'); return 1;"); await until("true", 2); await shot("6b-guest-lean"); }
    console.log("  " + await range());
    await run("CBZ.campaignUI.choose('l:threat'); return 1;"); await until("true", 7); await run("CBZ.campaignUI.choose('bye'); return 1;"); await until("true", 6); await atDesk(); await until("!CBZ.presidentOffice.guest() && !CBZ.presidentOffice.audit().aide", 40);
  }
  if (want(5)) {
    console.log(await send("p.kind === 'sen'"));
    if (await until(phase("check"), 90)) {
      // two metres in front of him, on his side of the arch, no officer in between
      const q = await run("var p = CBZ.presidentOffice.guest().ped.pos; return JSON.stringify({ x: p.x, z: p.z });");
      try { const Q = JSON.parse(q); await stand(Q.x - 2.6, 0.1, Q.z + 1.2, Q.x, Q.z); await shot("5-arch"); } catch (e) { console.log("  no picture at the arch:", q, e.message); }
      await atDesk();
    }
  }
  if (want(7)) { await run("CBZ.presidentPublic._startNow('speech'); return 1;"); await until("CBZ.presidentStaff.audit().vpAt === 'stage'", 170); await run("if (CBZ.setFPS) CBZ.setFPS(false); if (CBZ.cam) { CBZ.cam.yaw += 2.6; CBZ.cam.pitch = 0.1; } return 1;"); await until("true", 1); await shot("7-side"); }
  console.log("office", JSON.stringify(await J("CBZ.presidentOffice.audit()")).slice(0, 400)); console.log("errors", rig.errors.slice(0, 8));
} catch (e) { await flush(); console.log("FAILED:", e.message); }
finally { await rig.close(); if (only.length > 1 && want(8)) { const { spawnSync } = await import("node:child_process"); spawnSync(process.execPath, [process.argv[1], ...args.map((v, i) => (args[i - 1] === "--only" ? "8" : v))], { stdio: "inherit" }); } process.exit(0); }
