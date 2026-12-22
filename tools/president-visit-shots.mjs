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
     9-plot-ring   intelligence rings: somebody is planning something
     9a the receiver at his ear, front and back; 9b the question with both
     answers; 9c "Stop them", pressed by finger; 9d put down; 9e standing, the
     call that they are caught; 9f from across the room, on the speaker
     11a the desk phone rings, he stands in front of the desk; 11b answered by
     finger, on the speaker; 11c the question; 11d "Stop them"
     12            a man is hunted: a Kill order in front of the house, he runs
                   round its corner; 12a before, 12b after him, 12c the search,
                   12d over (with --day 0.75 the same at midnight)
     13            (with --full) a senator across town, named to the
                   Commissioner; 13a they come, 13b the arrest, 13c their car
     14            who he is decides: a poor man runs and hides, a governor
                   talks first, a clerk gives up under a Kill order and they ask
     15            who saw it: a killing on your word with two people looking
                   on; when it comes out, and the news on your phone
     16            the oath: the President is put out, his Vice President comes
                   down to the court; 16a they come out, 16b the hand on the
                   book, 16c the other sentence, 16d they go in again
     10            (no picture) a dozen people, one after the other, through
                   the gate: who sets a guard on them, and by which line
     8             (no picture, a boot of its own) a visitor nobody holds awake
                   falls asleep at the gate: that is how they were lost
   (Whether they walk, arrive and leave is tools/president-visit-check.mjs; this
   is only for a human eye.) The world is stepped, not waited for, so a visit
   of two minutes is taken as fast as the machine can step it.
     node tools/president-visit-shots.mjs [--out dir] [--phone] [--gpu real] [--only 1,2,5,12,13,14,15,16] [--seed 260811] [--day 0.4] [--attack check]
   --full: the whole city as a player loads it, not the piece round the Mansion.
   --attack PHASE: the moment the visitor is at PHASE (gate, check, arch, walk,
   wait, in:talk) a car with gunmen starts up the drive; they get out 20 s
   later. A term has no attack of its own in its first days, so without this no
   run here goes through one. */
import { launch, sleep, ROOT } from "./lib/cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const OUT = path.resolve(ROOT, arg("--out", "artifacts/president-visit")), PHONE = args.includes("--phone"), FULL = args.includes("--full");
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
  /* THE TRIPWIRE. A gate officer shot a visitor (2026-12-22) and a dozen places
     can set a guard on somebody: whichever does it to a visitor is caught in
     the act, with the way there. */
  var way = function () { return String(new Error().stack).split('\\n').slice(3).filter(function (l) { return /src\\//.test(l); }).slice(0, 6).map(function (l) { var m = l.match(/at ([^ ]+) .*?([a-z_0-9]+\\.js)[^:]*:(\\d+)/i) || l.match(/()([a-z_0-9]+\\.js)[^:]*:(\\d+)/i); return m ? (m[1] ? m[1] + ' ' : '') + m[2] + ':' + m[3] : '?'; }).join(' < '); };
  var trip = function (q, k, when) { if (!q || (q._trip || (q._trip = {}))[k]) return; q._trip[k] = 1; var v = q[k]; try { Object.defineProperty(q, k, { configurable: true, enumerable: true, get: function () { return v; }, set: function (n) { if (n !== v && when(n)) say('!!! ' + (q.pos ? who(q) : 'a post') + ' gets ' + k + ' = ' + (n && typeof n === 'object' ? who(n) : n) + ' by ' + way()); v = n; } }); } catch (e) {} };
  var guest = function (n) { return !!(n && n._presGuest); }, some = function (n) { return +n > 0; };
  T.wires = function () { for (var i = 0, P = CBZ.cityPeds; i < P.length; i++) { var q = P[i]; if (q._protRole || q._protUnit || q.kind === 'cop' || q.kind === 'security') { trip(q, 'rage', guest); trip(q, 'mem', guest); if (q._post) trip(q._post, 'seen', guest); } if (q._presGuest) { trip(q, 'npcWanted', some); trip(q, 'npcHeat', some); trip(q, 'rage', function (n) { return !!n; }); } } };
  ['provoke', 'setAnger', 'confront', 'react', 'openFire', 'alarm', 'shots', 'gas', 'disperse'].forEach(function (k) { var f = CBZ.mob && CBZ.mob[k]; if (typeof f !== 'function') return;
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
    T.wires(); if ((T.tick++ % 5) === 0) T.world();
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
  (function () { var f = CBZ.cityHurtPlayer; if (typeof f === 'function') CBZ.cityHurtPlayer = function (n, x, z, why, head, by) { var P = CBZ.player, a = P.hp, r = f.apply(this, arguments); if (P.hp < a) say('*** YOU ARE HURT, ' + (a - P.hp).toFixed(0) + ' of ' + (P.maxHp || 100) + ': ' + why + (by ? ', by ' + (by.pos ? who(by) : by.isCar ? 'a car' : '?') : '')); return r; }; })();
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
// 6 to 8 m from a man, where nothing stands between you and him, out of the guards' line of fire,
// from his front if there is a place there. Says so when there is no such place.
const near = async (js) => { const v = JSON.parse(await run("var p = " + js + ", x = p.pos.x, z = p.pos.z, f = p.group ? p.group.rotation.y : 0, best = null, G = CBZ.navGrid, men = CBZ.cityOrders2.force(); for (var r = 6; r <= 8; r++) for (var k = 0; k < 24; k++) { var a = k * Math.PI / 12, ax = x + Math.sin(a) * r, az = z + Math.cos(a) * r; if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(ax, 1.6, az, x, 1.3, z)) continue; try { if (G && G.ready && G.ready() && G.inWindow(ax, az) && !G.standable(ax, az)) continue; } catch (e) {} var way = false; CBZ.cityPeds.forEach(function (q) { if (way || q === p || q.dead || !q.pos) return; var qx = q.pos.x - ax, qz = q.pos.z - az, dx = (x - ax) / r, dz = (z - az) / r, al = qx * dx + qz * dz; if (al > -1 && al < r - 0.8 && Math.abs(qx * dz - qz * dx) < 0.9) way = true; }); men.forEach(function (q) { if (way || !q.pos) return; var L = Math.hypot(x - q.pos.x, z - q.pos.z) || 1, dx = (x - q.pos.x) / L, dz = (z - q.pos.z) / L, al = (ax - q.pos.x) * dx + (az - q.pos.z) * dz; if (al > 0 && al < L + 3 && Math.abs((ax - q.pos.x) * dz - (az - q.pos.z) * dx) < 2) way = true; }); if (way) continue; var off = Math.abs(Math.atan2(Math.sin(a - f), Math.cos(a - f))), s = Math.abs(off - 0.6) + Math.abs(r - 7) * 0.1; if (!best || s < best.s) best = { s: s, x: ax, z: az, tx: x, tz: z, r: r }; } return JSON.stringify(best);")); if (!v) { console.log("  NOT REACHED: no free view of him"); return false; } await stand(v.x, 0.2, v.z, v.tx, v.tz); await run("CBZ.stepSim(1/60); CBZ.stepSim(1/60); return 1;"); return true; };      // (whoever was out of view is not drawn until the world takes a step)
// from where you are, straight at whoever is visiting
const lookAt = () => run("var g = CBZ.presidentOffice.guest(), P = CBZ.player.pos; if (!g || !g.ped || !CBZ.cam) return 0; var dx = g.ped.pos.x - P.x, dz = g.ped.pos.z - P.z; CBZ.cam.yaw = Math.atan2(-dx, -dz); CBZ.cam.pitch = 0.05; if (CBZ.setFPS) CBZ.setFPS(true); return 1;");
// n seconds of the game's own time (until("true", n) is one step long whatever n is)
const simT = async () => +(await run("return window.__simT || 0;"));
const secs = async (n) => { const t0 = await simT(); for (let k = 0; k < n * 4 && (await simT()) - t0 < n; k++) await run("if (!window.__simOn) { window.__simOn = true; window.__simT = 0; CBZ.onUpdate(1, function (dt) { window.__simT += dt || 0; }); } for (var i = 0; i < 10; i++) CBZ.stepSim(1/20); return 1;"); await flush(); };
const atDesk = () => run("if (CBZ.setFPS) CBZ.setFPS(false); CBZ.presidentOffice._relocate(); return 1;");
// wait for something the page does in its own time (speech, the answers' fade), stepping it along
const wait = async (js, n) => { for (let k = 0; k < n; k++) { if ((await run("return !!(" + js + ");")) === true) return true; await run("for (var i = 0; i < 5; i++) CBZ.stepSim(1/20); return 1;"); await flush(); await sleep(90); } console.log("  NOT REACHED:", js); return false; };
const line = () => run("var a = CBZ.presidentOffice.audit(), t = CBZ.verbs && CBZ.verbs.touchOf ? CBZ.verbs.touchOf(CBZ.player, 'desk-handset') : null; return 'the call is on: ' + a.line + (t ? ', his hand ' + (t.res == null ? 'not on it' : (t.res * 100).toFixed(1) + ' cm off the receiver') : '');");
const cam = (turn) => run("var r = CBZ.playerChar.group.rotation.y; if (CBZ.setFPS) CBZ.setFPS(false); CBZ.cam.yaw = r + " + turn + "; CBZ.cam.pitch = 0.08; return 1;");
// a finger on the real button that says `label`
const press = async (label) => { const r = await run("var L = document.querySelectorAll('.cine-ans, .reply-btn, button'); for (var i = 0; i < L.length; i++) { var e = L[i], q = e.getBoundingClientRect(); if (e.textContent.trim() === '" + label + "' && q.width > 4 && getComputedStyle(e).pointerEvents !== 'none') { var x = q.left + q.width / 2, y = q.top + q.height / 2, h = document.elementFromPoint(x, y); return JSON.stringify({ x: x, y: y, hit: h === e || e.contains(h) }); } } return null;"); if (!r || /^ERR/.test(r)) { console.log("  NO BUTTON", label, r); return false; }
  const p = JSON.parse(r); if (PHONE) { await rig.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p.x, y: p.y }] }); await sleep(60); await rig.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); } else { await rig.send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 }); await rig.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 }); } console.log("  pressed", label, r); return true; };
const ANSWERS = "CBZ.campaignUI.cinematic() && CBZ.campaignUI.cinematic().ready";
// a senator was killed on his word; the days go by until the cell acts on it
const PLOT = "var Z = CBZ.presidency, S = Z._state(), P = CBZ.presidentMeet.people().find(function (p) { return p.kind === 'sen'; }), M = CBZ.presidentOffice._M; M.phoneQ.length = 0; M.aideQ.length = 0; S.beganDay = -99; S.lastAttackDay = -999; S.supply = 9; Z.emit('act', { verb: 'kill', by: 'self', news: true, target: { name: P ? P.name : 'Abel Stroud' } }); var d = CBZ.worldDay(); for (var i = 1; i < 60 && !Z.plot(); i++) { S.grudge.day = d + i; Z._tickCellDay(d + i); } return JSON.stringify(Z.plot());";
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
  await rig.open("index.html", (FULL ? "" : "slice=estate&") + "seed=" + arg("--seed", "260811") + "&cfg_PAUSE_ON_HIDDEN=0" + (PHONE ? "&device=phone" : ""));
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 300000, 500); console.log("title", t());
  await run("if (CBZ.setCityOrigin) CBZ.setCityOrigin('president'); var b = document.querySelector('[data-origin=\"president\"]'); if (b) b.click(); document.getElementById('playBtn').click(); return 1;");
  await rig.wait("CBZ.game.state === 'playing' && CBZ.presidentOffice && CBZ.presidentOffice.audit().built && CBZ.presidentStaff", 300000, 800); console.log("in office", t());
  // (--day: another time of the sky's day, 0..1, before anybody is rung)
  if (args.includes("--day")) await run("CBZ.dayPhase(" + (+arg("--day", "0.3")) + "); return 1;");
  await run("CBZ.stepSim(1/20); return 1;"); console.log("seed", arg("--seed", "260811"), "hour", await run("return CBZ.citySunHour ? CBZ.citySunHour().toFixed(1) : '?';"));
  // (the first seconds of a term put him back at his desk whatever we do)
  // (in the evening he has gone home, and that is right)
  await until("(CBZ.presidentStaff.audit().vpAt === 'office' || !CBZ.presidentStaff.vpPlan()) && !CBZ.presidentOffice.audit().aide && !CBZ.presidentOffice.audit().spawnPending", 60);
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
  if (only.includes("10")) {
    const ids = JSON.parse(await run("return JSON.stringify(CBZ.presidentMeet.people().filter(function (p) { return p.from !== 'house' && !p.role; }).map(function (p) { return p.id; }));")); let through = 0, n = 0;
    console.log("  through the gate, one by one:", ids.join(", "));
    for (let k = 0; k < 12; k++) {
      const id = ids[k % ids.length]; console.log("  " + (k + 1) + ".", await send("p.id === '" + id + "'")); n++;
      await until("!CBZ.presidentOffice.guest() || " + phase("walk"), 75);
      const alive = await run("var g = CBZ.presidentOffice.guest(); return !!(g && g.phase === 'walk' && !g.ped.dead);"); if (alive === true) through++; console.log("  " + (alive === true ? "through" : "LOST AT THE GATE")); await until("true", 3);
      await run("CBZ.presidentOffice._dismiss(); return 1;"); await until("!CBZ.presidentOffice.guest()", 6);
    }
    console.log("  GATE: " + through + " of " + n + " got through");
  }
  // INTELLIGENCE RINGS (city/presidency.js THE PLOT). Nothing is put in his
  // mouth: a senator has been killed on your word, the days go by until the
  // cell acts on it, and the phone does the rest.
  if (only.includes("9")) {
    console.log("  plot:", await run(PLOT));
    const seat = () => run("var d = CBZ.presidentOffice.deskPoint(), s = CBZ.propNearestSeat && CBZ.propNearestSeat(d.x, d.z, 1.6, d.y); if (s) CBZ.propSit(CBZ.player, s, { instant: true }); return s ? s.kind : 'no seat';");
    const up = (dx) => run("var P = CBZ.player, d = CBZ.presidentOffice.deskPoint(), w = CBZ.presidentOffice._room.phone.getWorldPosition(new THREE.Vector3()); if (P._propSeat) CBZ.propStand(P, { instant: true }); P.pos.set(w.x + (d.x - w.x) * " + dx + ", d.y, w.z + (d.z - w.z) * " + dx + " + (w.z - d.z) * 0.0); CBZ.playerChar.group.position.copy(P.pos); CBZ.playerChar.group.rotation.y = Math.atan2(w.x - P.pos.x, w.z - P.pos.z); return 1;");
    await run("CBZ.presidency.on('plot', function (e) { window.__pl = (window.__pl || []).concat(['plot ' + e.phase + (e.again ? ' again' : '')]); }); CBZ.presidency.on('attack-armed', function (e) { window.__pl = (window.__pl || []).concat(['attack-armed ' + (e.gate ? 'gate' : 'market')]); }); return 1;");
    const events = () => run("var L = window.__pl || []; window.__pl = []; return L.join(', ') || 'nothing';");
    // IN HIS CHAIR. It rings, he takes it, the question, the answer by finger.
    console.log("  he sits in the", await seat()); await wait("true", 1);
    if (await until("CBZ.presidentOffice.ringing()", 40)) {
      await cam(0.5); await shot("9-plot-ring"); await run("CBZ.presidentOffice._answer(); return 1;");
      await wait("CBZ.presidentOffice.audit().line === 'ear' || CBZ.presidentOffice.audit().line === 'speaker'", 30); console.log("  " + await line()); await shot("9a-ear-front"); await cam(3.6); await shot("9a-ear-back"); await cam(0.5);
      if (await wait(ANSWERS, 260)) {
        console.log("  answers up:", await run("return JSON.stringify(CBZ.campaignUI.cinematic());")); await shot("9b-plot-call"); await press("Stop them"); await wait("CBZ.presidency.plot() && CBZ.presidency.plot().guarded === true", 40);
        console.log("  after \"Stop them\":", await run("return JSON.stringify(CBZ.presidency.plot());")); await wait("true", 1); await shot("9c-plot-stop");
        await wait("!CBZ.presidentOffice.audit().line", 120); await wait("CBZ.deskHandset.phase() === null", 40); console.log("  the receiver is", await run("var R = CBZ.presidentOffice._room; return R.handset.parent === R.phone ? 'in its cradle' : 'NOT IN ITS CRADLE';")); await shot("9d-put-down");
        // its day comes (most are caught; if this one is not, that is said)
        await events(); await run("var p = CBZ.presidency.plot(); if (p) CBZ.presidency._tickCellDay(p.due); return 1;"); console.log("  on its day:", await events());
        if (await until("CBZ.presidentOffice.ringing()", 60)) { await up(0.75); await wait("true", 2); await run("CBZ.presidentOffice._answer(); return 1;"); await wait("CBZ.presidentOffice.audit().line === 'ear' || CBZ.presidentOffice.audit().line === 'speaker'", 30); console.log("  standing by the desk, " + await line()); await cam(0.5); await shot("9e-caught"); await cam(3.6); await shot("9e-caught-back"); await wait("!CBZ.presidentOffice.audit().line", 160); }
      }
      // NOBODY PICKS UP: it rings again the day before, and then they come
      await run("CBZ.presidentOffice._M.phoneQ.length = 0; var S = CBZ.presidency._state(), d = CBZ.worldDay() + 100; S.supply = 9; S.plot = { made: d - 2, due: d, gate: true, cause: 'killing', who: S.grudge && S.grudge.name, guarded: false, answer: null, again: false }; window.__d = d; return 1;"); await events();
      await run("CBZ.presidency._tickCellDay(window.__d - 1); return 1;"); console.log("  ignored, the day before:", await events()); await until("CBZ.presidentOffice.ringing()", 100); await until("!CBZ.presidentOffice.ringing()", 40);
      await run("CBZ.presidency._tickCellDay(window.__d); return 1;"); await until("true", 2); console.log("  ignored, on its day:", await events()); await until("CBZ.cityPeds.some(function (p) { return p._cellRank && !p.dead && p.armed; })", 40); console.log("  gunmen at the gate:", await run("return CBZ.cityPeds.filter(function (p) { return p._cellRank && p.armed; }).length;"));
      // FROM ACROSS THE ROOM: on the speaker
      await run("CBZ.presidentOffice._M.phoneQ.length = 0; CBZ.presidency._state().plot = null; CBZ.presidency.emit('plot', { phase: 'over' }); return 1;"); await run("CBZ.setFPS && CBZ.setFPS(false); CBZ.presidentOffice._relocate(); return 1;");
      if (await until("CBZ.presidentOffice.ringing()", 60)) { await run("CBZ.presidentOffice._answer(); return 1;"); await wait("true", 6); console.log("  in front of the desk, " + await line()); await shot("9f-speaker"); }
    }
  }
  // THE FIRST CALL OF A TERM. In Gang City he starts on his feet in front of his
  // desk, too far to reach the telephone: from its ring to his answer.
  if (only.includes("11")) {
    await atDesk(); await until("!CBZ.presidentOffice.audit().aide", 90); console.log("  plot:", await run(PLOT));
    if (await until("CBZ.presidentOffice.ringing()", 90)) {
      await cam(3.6); await wait("true", 1); await shot("11a-ring"); await press("Answer phone"); await wait("CBZ.presidentOffice.audit().line", 40); console.log("  " + await line()); await wait("true", 2);
      console.log("  heard:", await run("var a = CBZ.speech.audit().lines; return JSON.stringify(a);")); await shot("11b-speaker");
      if (await wait(ANSWERS, 260)) { await shot("11c-question"); await press("Stop them"); await wait("CBZ.presidency.plot() && CBZ.presidency.plot().guarded === true", 40); console.log("  after \"Stop them\":", await run("return JSON.stringify(CBZ.presidency.plot());")); await wait("true", 2); await shot("11d-answered"); }
    }
  }
  // A MAN IS HUNTED (city/orders.js, city/manhunt.js). You are in front of the
  // house with your detail; he runs round its corner; when none of them can see him
  // any more you give the order, and all they are told is that corner. He goes on
  // round the back of it and stands still. (This is about finding him.)
  // One line a second: where he is, where they are, and what each of them thinks.
  if (only.includes("12")) {
    const at = JSON.parse(await run("var S = CBZ.presidency.site ? CBZ.presidency.site() : null, F = S && S.security && S.security.footprints ? S.security.footprints : []; F = F.slice().sort(function (a, b) { return (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ); })[0]; return JSON.stringify(F ? { x0: F.minX, x1: F.maxX, z0: F.minZ, z1: F.maxZ } : null);"));
    if (!at) console.log("  NOT REACHED: no footprint of the house");
    else {
      await stand(at.x1 - 9, 0.1, at.z1 + 9, at.x1 + 4, at.z1 + 4); await until("CBZ.cityOrders2.force().length > 1", 60); await until("true", 6);
      console.log("  with you:", await run("return CBZ.cityOrders2.force().map(function (q) { return q.name + ' ' + Math.hypot(q.pos.x - CBZ.player.pos.x, q.pos.z - CBZ.player.pos.z).toFixed(0) + ' m'; }).join(', ');"));
      await run("var a = " + JSON.stringify(at) + ", p = CBZ.cityPostNpc(a.x1 + 1, a.z1 + 5, { job: 'clerk', gender: 'm', armed: false, src: 'shots' }); p.hp = p.maxHp = 5000; p.name = 'Marco Bell'; window.__hunt = p; window.__route = [{ x: a.x1 + 6, z: a.z1 + 4, y: 0 }, { x: a.x1 + 7, z: a.z0 - 6, y: 0 }, { x: (a.x0 + a.x1) / 2, z: a.z0 - 9, y: 0 }]; window.__hides = function () { return !CBZ.cityOrders2.force().some(function (q) { return q.pos && CBZ.clearLineOfFire(q.pos.x, (q.pos.y || 0) + 1.5, q.pos.z, p.pos.x, (p.pos.y || 0) + 1.2, p.pos.z); }); }; return 1;"); await until("true", 1); await stand(at.x1 - 9, 0.1, at.z1 + 9, at.x1 + 1, at.z1 + 5); await shot("12a-before");
      await run("CBZ.presidentOffice.walkHouse(window.__hunt, { x: 0, y: 0, z: 0, pts: window.__route }, { fixed: true, speed: 6, tag: 'shots' }); return 1;"); await until("window.__hides() && Math.hypot(window.__hunt.pos.x - window.__route[2].x, window.__hunt.pos.z - window.__route[2].z) < 4", 40); console.log("  behind the house, nobody sees him:", await run("return window.__hides() + ', he is at ' + window.__hunt.pos.x.toFixed(0) + ',' + window.__hunt.pos.z.toFixed(0);"));
      console.log("  the order:", await run("var r = CBZ.cityOrders2.order({ by: 'president', verb: 'kill', target: window.__hunt }); if (CBZ.manhunt.of(window.__hunt) || CBZ.manhunt.open(window.__hunt)) CBZ.manhunt.tell(window.__hunt, window.__route[0].x, window.__route[0].z, 'told'); return JSON.stringify(r) + ', he is at ' + window.__hunt.pos.x.toFixed(0) + ',' + window.__hunt.pos.z.toFixed(0) + ', they are told ' + window.__route[0].x.toFixed(0) + ',' + window.__route[0].z.toFixed(0);"));
      const row = "var p = window.__hunt, O = CBZ.cityOrders2.forceOrder(), H = CBZ.manhunt.list()[0], c = O ? O.crew : []; return p.name + ' ' + p.pos.x.toFixed(0) + ',' + p.pos.z.toFixed(0) + (p.dead ? ' DEAD' : '') + ' | ' + (O ? c.map(function (q) { var m = H && H.men.filter(function (x) { return x.name === q.name; })[0]; return q.name.split(' ').pop() + ' ' + q.pos.x.toFixed(0) + ',' + q.pos.z.toFixed(0) + (q.rage === p ? ' AT HIM' : '') + (m ? ' thinks ' + m.x.toFixed(0) + ',' + m.z.toFixed(0) + ' (' + m.how + ' ' + m.since + ' s' + (m.places != null ? ', ' + m.places + ' places left' : '') + ')' : ''); }).join(' | ') : 'the order is over');";
      let blind = 0, wrong = 0, done = false, took = 0, shots = 0, dark = 0;
      for (let k = 0; k < 110 && !done; k++) {
        await until("true", 1); const l = String(await run(row)); console.log("  " + (k + 1) + " s  " + l); took = k + 1; done = / DEAD|the order is over/.test(l);
        // aimed at through the house? (a second and a half of grace, as in the code)
        const thr = await run("var p = window.__hunt, O = CBZ.cityOrders2.forceOrder(); if (!O) return 0; return O.crew.filter(function (q) { return q.rage === p && CBZ.manhunt.where(p, q) && CBZ.manhunt.where(p, q).since > 2; }).length;"); if (+thr > 0) wrong++;
        if (/ places left/.test(l)) blind++;
        // the longest that NOBODY of them had him in sight or was told of him
        const gone = +(await run("var h = CBZ.manhunt.of(window.__hunt); return h ? CBZ.manhunt.since(window.__hunt).toFixed(1) : 0;")); if (isFinite(gone)) dark = Math.max(dark, gone);
        if ((k === 3 || blind === 3) && shots < 2) { shots++; const q = JSON.parse(await run("var O = CBZ.cityOrders2.forceOrder(), q = O && O.crew[0]; return JSON.stringify(q ? { x: q.pos.x, y: q.pos.y, z: q.pos.z, h: q.group.rotation.y } : null);")); if (q) { await stand(q.x - Math.sin(q.h) * 5 + 1.5, 0.1, q.z - Math.cos(q.h) * 5, q.x, q.z); await shot(k === 3 ? "12b-after-him" : "12c-search"); } }
      }
      console.log("  HUNT: " + (done ? "over after " + took + " s" : "NOT REACHED: still going after " + took + " s") + ", aimed at him blind in " + wrong + " of them" + (wrong ? " FAIL" : "") + ", " + (blind ? "searched " + blind + " s" : done && dark < 6 ? "SEEN ALL THE WAY (never longer than " + dark + " s without him), so nothing to search" : "searched 0 s NOT REACHED, " + dark + " s without him") + "; said:", await run("var a = CBZ.speech.audit().lines; return JSON.stringify(a);")); await shot("12d-over");
      await run("if (window.__hunt && !window.__hunt.dead) { CBZ.presidentOffice.walkCancel(window.__hunt); CBZ.cityUnpostNpc(window.__hunt); } return 1;"); await atDesk();
    }
  }
  // GO AND GET HER (city/sentmen.js): a senator who is not here, named to the
  // Commissioner. You wait near her door. (Run it with --full: the city has to be
  // there.) A line every two seconds: where they are, how far they have to go, and
  // whether there is a car with people in it.
  if (only.includes("13")) {
    await run("CBZ.presidentStaff.nudge('police', 45); return 1;");
    const t = JSON.parse(await run("var N = CBZ.sentMen.names('police'), n = N.filter(function (q) { return q.id.indexOf('sen:') === 0; })[0] || N[0]; if (!n) return 'null'; var P = CBZ.presidentMeet.who(n.id), a = CBZ.sentMen.answer('police', n.id, 'detain'), w = CBZ.sentMen.whereIs(P); return JSON.stringify({ id: n.id, name: n.name, ok: a.ok, line: a.line, x: w && w.x, z: w && w.z, what: w && w.what });"));
    console.log("  the name:", JSON.stringify(t));
    if (!t || t.x == null) console.log("  NOT REACHED: nobody to send for, or no address");
    else {
      // (you come from outside and look the other way first: nobody may appear in front of your eyes)
      await stand(t.x + 95, 0.3, t.z + 60, t.x + 300, t.z + 200); await secs(3); console.log("  the order:", await run("return JSON.stringify(CBZ.sentMen.ask('police', '" + t.id + "', 'detain'));")); await secs(4);
      await stand(t.x + 24, 0.3, t.z + 16, t.x, t.z); let done = false, a = 0, c = 0, v = 0, first = null, T0 = await simT();
      const NM = t.name.replace(/'/g, "");
      const ROW = "var o = CBZ.sentMen.out()[0], b = CBZ.cityPeds.filter(function (p) { return p.name === '" + NM + "'; })[0], j = b && CBZ.custody.jobOf(b), rd = null, bd = 1e9; if (o) ((CBZ.city.arena && CBZ.city.arena.roads) || []).forEach(function (r) { var dx = r.vertical ? Math.abs(o.x - r.x) : Math.max(0, Math.abs(o.x - r.x) - r.len / 2), dz = r.vertical ? Math.max(0, Math.abs(o.z - r.z) - r.len / 2) : Math.abs(o.z - r.z), d = Math.hypot(dx, dz); if (d < bd) { bd = d; rd = r; } }); return JSON.stringify({ team: o ? o.state : null, at: o ? [Math.round(o.x), Math.round(o.z)] : null, road: rd ? (rd.name || rd.district || 'road') + (rd.vertical ? ' x ' : ' z ') + Math.round(rd.vertical ? rd.x : rd.z) + ', ' + bd.toFixed(0) + ' m off it' : null, kmh: o ? Math.round(o.v * 3.6) : null, toGo: o ? o.left : null, wholeWay: o ? o.len : null, fromYou: o ? Math.round(Math.hypot(o.x - CBZ.player.pos.x, o.z - CBZ.player.pos.z)) : null, realCar: o ? o.real : null, men: o ? o.men : null, result: o ? o.result : null, target: b ? [Math.round(b.pos.x), Math.round(b.pos.z)] : null, held: b ? !!b.staffPost : null, officers: j ? j.officers.map(function (q) { return [Math.round(q.pos.x), Math.round(q.pos.z), +Math.hypot(q.pos.x - b.pos.x, q.pos.z - b.pos.z).toFixed(1), q.inCar ? 'in the car' : q._cuBlind ? 'looking' : 'sees']; }) : null, arrest: j ? j.phase : null, cuffs: b && b.restraint ? b.restraint.state : null, unseenThere: o && CBZ.leave ? CBZ.leave.unseen({ x: o.x, y: 0, z: o.z }, { minDistance: 25 }) : null, bx: b ? b.pos.x : null, bz: b ? b.pos.z : null });";
      for (let k = 0; k < 240 && !done; k++) {
        await secs(1); const R = JSON.parse(await run(ROW)), now = (await simT()) - T0;
        if (k % 5 === 0 || (R.realCar && first == null) || R.result) { const L = Object.assign({}, R); delete L.bx; delete L.bz; console.log("  " + now.toFixed(0) + " s  " + JSON.stringify(L)); }
        if (R.realCar && first == null) first = R.fromYou;
        if (R.realCar && R.fromYou < 60 && !a) { a = 1; await stand(t.x + 24, 0.3, t.z + 16, R.at[0], R.at[1]); await shot("13a-they-come"); }
        if (R.arrest && !c && R.bx != null) { c = 1; await secs(2); await near("CBZ.cityPeds.filter(function (q) { return q.name === '" + NM + "'; })[0]"); await shot("13b-arrest"); }
        if (R.cuffs === "in_vehicle" && !v) { v = 1; await shot("13c-in-their-car"); }
        done = !R.team && !R.arrest;
      }
      console.log("  SENT: " + (done ? "over" : "NOT REACHED: still going") + ", first a real car at " + (first == null ? "NOT REACHED" : first + " m") + ", arrest " + (c ? "seen" : "NOT REACHED") + (await run("var b = CBZ.sentMen.book(), q = b[b.length - 1]; return q && q.how === 'lost' ? ', FAIL: they lost the target' : '';")) + ", in their car " + (v ? "yes" : "NOT REACHED") + "; written down:", await run("var b = CBZ.sentMen.book(); return JSON.stringify(b[b.length - 1]);"));
      await atDesk();
    }
  }
  // THE MAN THEY COME FOR (city/hunted.js), three of them in front of the house: a
  // poor man wanted by the street (Detain), a governor (Detain), and a clerk you
  // order killed, who gives up: they ask you again, and this time you say Detain.
  if (only.includes("14")) {
    const at = JSON.parse(await run("var S = CBZ.presidency.site ? CBZ.presidency.site() : null, F = S && S.security && S.security.footprints ? S.security.footprints : []; F = F.slice().sort(function (a, b) { return (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ); })[0]; return JSON.stringify(F ? { x1: F.maxX, z0: F.minZ, z1: F.maxZ } : null);"));
    const CAST = [["poor", "{ job: 'drifter', gender: 'm', wealth: 0.1, armed: false, src: 'shots' }", "Otto Pike", "detain"], ["governor", "{ job: 'governor', gender: 'f', armed: false, src: 'shots' }", "Rosa Quill", "detain"], ["clerk", "{ job: 'clerk', gender: 'm', armed: false, src: 'shots' }", "Dale Morrow", "kill"]];
    if (!at) console.log("  NOT REACHED: no footprint of the house");
    else for (const [tag, o, name, verb] of CAST) {
      console.log("  --- " + tag + ", " + verb); await stand(at.x1 - 14, 0.1, at.z1 + 12, at.x1 + 3, at.z1 + 7); await until("CBZ.cityOrders2.force().length > 1", 40); await until("true", 5);
      await run("var p = CBZ.cityPostNpc(" + (at.x1 + 3) + ", " + (at.z1 + 7) + ", " + o + "); p.name = '" + name + "'; p.nameKnown = true; p.hp = p.maxHp = 3000; if ('" + tag + "' === 'poor') p.npcWanted = 1; p.group.rotation.y = -1.57; window.__hunt = p; return 1;"); await until("true", 1);
      console.log("  the order:", await run("return JSON.stringify(CBZ.cityOrders2.order({ by: 'president', verb: '" + verb + "', target: window.__hunt }));"));
      // (the clerk is one who stands still when he sees them: hands up before anybody fires)
      if (tag === "clerk") { await run("var p = window.__hunt, a = CBZ.cityOrders2.force()[0]; if (a) p.group.rotation.y = Math.atan2(a.pos.x - p.pos.x, a.pos.z - p.pos.z); var h = CBZ.manhunt.open(p, { verb: 'kill' }); CBZ.hunted.step(h, 0); if (h.prey) h.prey.act = 'freeze'; return 1;"); await near("window.__hunt"); }
      let seen = {}, end = false, asked = false, heard = false, handsHp = null;
      for (let k = 0; k < 75 && !end; k++) {
        await until("true", 1);
        const R = JSON.parse(await run("var p = window.__hunt, s = CBZ.hunted.state(p) || {}, j = CBZ.custody.jobOf(p), O = CBZ.cityOrders2.forceOrder(), P = CBZ.player.pos; return JSON.stringify({ hp: Math.round(p.hp), at: [Math.round(p.pos.x), Math.round(p.pos.z)], x: p.pos.x, z: p.pos.z, act: s.act, knows: s.how, hides: s.hiding, quit: s.quit, job: j ? j.phase : null, cuffs: p.restraint ? p.restraint.state : null, dead: !!p.dead, mode: O ? O.mode : null, said: CBZ.speech.audit().lines.map(function (l) { return l.who + ': ' + l.text; }) });"));
        const gap = await run("var p = window.__hunt, b = 99; CBZ.cityOrders2.force().concat((CBZ.custody._job(p) || { officers: [] }).officers).forEach(function (q) { if (q && q.pos && !q.dead) b = Math.min(b, Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z)); }); return b.toFixed(1);");
        const row = Object.assign({}, R, { nearest: gap }); delete row.x; delete row.z; console.log("  " + (k + 1) + " s  " + JSON.stringify(row));
        const pic = async (n) => { if (seen[n]) return; if (!(await near("window.__hunt"))) return; seen[n] = 1; await shot("14-" + tag + "-" + n); };
        if (R.quit && !asked) { if (handsHp == null) handsHp = R.hp; else if (R.hp < handsHp) { console.log("  FAIL: shot with his hands up, " + handsHp + " to " + R.hp); handsHp = R.hp; } }
        if (R.act === "run" && !R.hides && !R.quit) await pic("runs"); if (R.hides) await pic("hides"); if (R.quit) await pic("hands-up"); if (tag === "governor" && R.job === "close" && R.act === "stay") await pic("talks"); if (R.cuffs) await pic("taken");
        // the question, with its two buttons: a finger (or a click) on the real one
        if (R.said.some((l) => /Still want it done/.test(l))) heard = true;
        const Q = await run("var c = CBZ.campaignUI.cinematic(); return c ? JSON.stringify(c) : '';"); if (Q && !asked) { console.log("  the answers on the screen: " + Q); if (/"ready":true/.test(Q)) { asked = true; await shot("14-" + tag + "-asks");
          // nothing else a finger can hit under the answers
          console.log("  under the answers:", await run("var A = [].slice.call(document.querySelectorAll('.cine-ans')).map(function (e) { return e.getBoundingClientRect(); }).filter(function (r) { return r.width > 4; }), hit = []; document.querySelectorAll('button, .iopt, [role=button], .tverb').forEach(function (e) { if (e.classList.contains('cine-ans')) return; var r = e.getBoundingClientRect(), c = getComputedStyle(e); if (r.width < 4 || c.visibility === 'hidden' || c.pointerEvents === 'none' || +c.opacity < 0.05) return; if (A.some(function (a) { return r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top; })) hit.push(e.textContent.trim().slice(0, 20) || e.className); }); return hit.length ? hit.join(', ') + ' FAIL' : 'nothing';")); console.log("  you press:", JSON.stringify(await press("Take him alive"))); await until("true", 1); const m = await run("var O = CBZ.cityOrders2.forceOrder(), j = CBZ.custody.jobOf(window.__hunt); return (O ? O.mode : 'no order') + (j ? ', being taken' : '') + (CBZ.campaignUI.cinematic() ? ', THE BUTTONS ARE STILL THERE: FAIL' : '');"); console.log("  then: " + m + (/taken|detain/.test(m) ? "" : " FAIL")); } }
        end = R.dead || !!R.cuffs || (!R.job && !R.mode && k > 3);
      }
      console.log("  " + tag.toUpperCase() + ": " + (end ? "over" : "NOT REACHED: no end in 75 s") + ", pictures: " + Object.keys(seen).join(", ") + (tag === "clerk" ? (heard ? ", the question heard" : ", NOT REACHED: the question was not heard") + (asked ? ", answered with the button" : ", NOT REACHED: no buttons") : ""));
      await run("CBZ.cityOrders2.standDown(true); if (CBZ.custody.jobOf(window.__hunt)) CBZ.custody.free(window.__hunt); var p = window.__hunt; if (!p.dead) { p.restraint = null; CBZ.cityUnpostNpc(p); } return 1;"); await until("true", 3);
    }
    await atDesk();
  }
  // WHO SAW IT (city/known.js): a clerk is killed on your word in front of the
  // house, two people look on; News One has it when one of them has told it.
  if (only.includes("15")) {
    const at = JSON.parse(await run("var S = CBZ.presidency.site ? CBZ.presidency.site() : null, F = S && S.security && S.security.footprints ? S.security.footprints : []; F = F.slice().sort(function (a, b) { return (b.maxX - b.minX) * (b.maxZ - b.minZ) - (a.maxX - a.minX) * (a.maxZ - a.minZ); })[0]; return JSON.stringify(F ? { x1: F.maxX, z1: F.maxZ } : null);"));
    if (!at) console.log("  NOT REACHED: no footprint of the house");
    else {
      await stand(at.x1 - 14, 0.1, at.z1 + 12, at.x1 - 2, at.z1 + 9); await until("CBZ.cityOrders2.force().length > 1", 40); await until("true", 4);
      await run("var a = " + JSON.stringify(at) + ", mk = function (n, x, z, y) { var p = CBZ.cityPostNpc(x, z, { job: 'clerk', gender: n === 'Ann Teller' ? 'f' : 'm', armed: false, src: 'shots' }); p.name = n; p.nameKnown = true; p.group.rotation.y = y; return p; }; window.__hunt = mk('Dale Morrow', a.x1 - 2, a.z1 + 9, -1.57); window.__w = [mk('Ann Teller', a.x1 + 2, a.z1 + 13, -2.4), mk('Ben Teller', a.x1 + 3, a.z1 + 8, -1.7)]; window.__sen = CBZ.presidentMeet.people().filter(function (p) { return p.kind === 'sen'; })[0]; window.__f0 = window.__sen ? CBZ.presidentMeet._fear(window.__sen.id) : null; window.__kn = []; CBZ.presidency.on('order-known', function (e) { window.__kn.push(e); }); return 1;"); await until("true", 1); await shot("15a-before");
      console.log("  the order:", await run("return JSON.stringify(CBZ.cityOrders2.order({ by: 'president', verb: 'kill', target: window.__hunt }));"));
      let dead = false; for (let k = 0; k < 40 && !dead; k++) { await until("true", 1); const R = JSON.parse(await run("var h = CBZ.hunted.state(window.__hunt) || {}; if (h.quit) CBZ.cityOrders2.order({ by: 'president', verb: 'kill', target: window.__hunt }); return JSON.stringify({ dead: !!window.__hunt.dead, act: h.act, quit: h.quit });")); console.log("  " + (k + 1) + " s  " + JSON.stringify(R)); dead = R.dead; }
      if (!dead) console.log("  NOT REACHED: he is alive after 40 s");
      await until("true", 1); console.log("  who saw it:", await run("return JSON.stringify(CBZ.known.audit());")); await shot("15b-seen");
      const out = await until("window.__kn.length > 0", 90); console.log("  it comes out:", await run("return JSON.stringify(window.__kn);") + (out ? "" : "  NOT REACHED")); console.log("  a senator's fear of you:", await run("return window.__sen ? window.__f0 + ' before, ' + CBZ.presidentMeet._fear(window.__sen.id) + ' now' : 'no senator';"));
      await run("CBZ.phoneOpen('news'); return 1;"); await sleep(1500); await shot("15c-news"); await run("if (CBZ.phoneClose) CBZ.phoneClose(); window.__w.forEach(function (p) { if (!p.dead) CBZ.cityUnpostNpc(p); }); return 1;"); await atDesk();
    }
  }
  if (only.includes("16")) {
    // THE OATH (city/oath.js): the President is put out of office while he stands on his own court; you stay and watch
    const S = JSON.parse(await run("var s = CBZ.presidency.site(); return JSON.stringify({ x: s.cx, z: s.cz });")), // (they stand where no car is: the camera goes where they are, and to the side no car hides them from)
      eye = async () => { const q = JSON.parse(await run("var w = CBZ.presidentOath._w(), a = w && w.at || { x: " + S.x + ", z: " + (S.z - 3) + " }, best = null, C = CBZ.cityCars || []; for (var i = 0; i < 7; i++) { var h = [0.45, -0.45, 0.9, -0.9, 0, 1.3, -1.3][i], x = a.x + Math.sin(h) * 6.6, z = a.z + Math.cos(h) * 6.6, bad = CBZ.clearLineOfFire && !CBZ.clearLineOfFire(x, 1.6, z, a.x, 1.2, a.z) ? 5 : 0; for (var k = 0; k < C.length; k++) if (C[k] && C[k].pos) for (var u = 0; u <= 1; u += 0.1) if (Math.hypot(x + (a.x - x) * u - C[k].pos.x, z + (a.z - z) * u - C[k].pos.z) < 2.6) { bad += 1; break; } if (!best || bad < best.bad) best = { x: x, z: z, bad: bad }; } return JSON.stringify({ x: best.x, z: best.z, ax: a.x, az: a.z });")); return stand(q.x, 0.3, q.z, q.ax, q.az, 0.02); }, st = async () => { try { return JSON.parse(await run("return JSON.stringify(CBZ.presidentOath.state());")); } catch (e) { return { phase: "?" }; } };
    await eye(); await secs(3); await eye();
    console.log("16: out of office:", await run("var Z = CBZ.presidency, rec = Z.seat().rec, sid = rec.office.deputy, id = CBZ.officials.identityOf(sid); if (Z.oust) { Z.oust({ how: 'driven out', why: 'the crowd' }); return 'put out by the real way (presidency.js oust), after him ' + (id && id.name); } rec.office.holder = sid; rec.office.deputy = null; Z.emit('ousted', { victim: { name: 'The President' }, how: 'driven out', why: 'the crowd', successor: { name: id.name, sid: sid }, day: 1 }); Z.emit('succession', { successor: { kind: 'npc', name: id.name, sid: sid, how: 'deputy' }, day: 1 }); return 'only told so (this build has no oust), after him ' + id.name;"));
    const got = {}; let last = "";
    for (let k = 0; k < 420; k++) {
      await secs(0.5); await run("var e = document.getElementById('campaignTakeover'); if (e && e.classList.contains('show')) e.click(); return 1;"); await eye(); const q = await st(), w = q.phase + (q.said ? " " + q.said : ""); if (w !== last) { last = w; console.log("    " + (k / 2).toFixed(1) + " s: " + JSON.stringify(q)); }
      // he does not get on: what is there
      if (q.phase === "come") { const m = JSON.parse(await run("var w = CBZ.presidentOath._w(), p = w && w.P.man; return JSON.stringify(p ? [p.pos.x, p.pos.z] : null);")); if (m) { if (got.at && Math.hypot(m[0] - got.at[0], m[1] - got.at[1]) < 0.5) got.still = (got.still || 0) + 1; else { got.at = m; got.still = 0; } if (got.still === 8 && !(got.told > 2)) { got.told = (got.told || 0) + 1; console.log("      HE STANDS STILL: " + (await run("var p = CBZ.presidentOath._w().P.man, x = p.pos.x, z = p.pos.z, y = p.pos.y, o = p.moveOrder, D = (CBZ.cityDoorsGet() || []).filter(function (d) { return Math.hypot(d.wx - x, d.wz - z) < 4; }).map(function (d) { return { x: +(d.wx - x).toFixed(2), z: +(d.wz - z).toFixed(2), open: d.open, t: +(d.t || 0).toFixed(2), solid: d.colIn, inx: d.inx, inz: d.inz, w: d.w }; }), C = CBZ.colliders.filter(function (c) { return c && c.maxX > x - 0.9 && c.minX < x + 0.9 && c.maxZ > z - 0.9 && c.minZ < z + 0.9 && !((c.y1 != null ? c.y1 : 99) < y + 0.3 || (c.y0 != null ? c.y0 : -99) > y + 1.6); }).slice(0, 8).map(function (c) { return [(c.minX - x).toFixed(2), (c.maxX - x).toFixed(2), (c.minZ - z).toFixed(2), (c.maxZ - z).toFixed(2), c.y0, c.y1, c._leaf || c.leaf ? 'leaf' : c._bd ? 'body door' : c.ref && c.ref.name || ''].join(' '); }), N = CBZ.cityPeds.concat(CBZ.cityCops || []).filter(function (q) { return q !== p && !q.dead && q.pos && Math.hypot(q.pos.x - x, q.pos.z - z) < 1.8 && Math.abs(q.pos.y - y) < 1.5; }).map(function (q) { return (q.job || q.kind) + ' ' + (q.pos.x - x).toFixed(1) + ',' + (q.pos.z - z).toFixed(1); }), s = CBZ.presidency.site(); return JSON.stringify({ at: [+(x - s.cx).toFixed(1), +y.toFixed(2), +(z - s.cz).toFixed(1)], state: p.state, controlled: !!p.controlled, dormant: !!p._dormant, alarmed: p.alarmed || 0, speed: +(p.speed || 0).toFixed(2), order: o ? [+(o.x - x).toFixed(1), +(o.z - z).toFixed(1), o.speed] : null, walk: CBZ.presidentOffice.walkInfo ? CBZ.presidentOffice.walkInfo(p) : null, doors: D, solid: C, people: N, unseen: CBZ.leave.unseen(p.pos) });"))); } } }
      if (k % 10 === 0 && q.phase === "come") console.log("      " + (await run("var w = CBZ.presidentOath._w(), s = CBZ.presidency.site(), A0 = w.at || { x: s.cx, z: s.cz - 3 }, M = { man: [-0.5, 0], judge: [0.5, 0], left: [-2.6, -2], right: [2.6, -2.1], agent: [4.4, -1.2] }, o = []; for (var k in M) { var p = w.P[k]; o.push(k + ' ' + (p ? Math.hypot(p.pos.x - A0.x - M[k][0], p.pos.z - A0.z - M[k][1]).toFixed(0) + ' m' + (Math.abs(p.pos.y) > 1 ? ' (' + p.pos.y.toFixed(1) + ' up)' : '') : 'not there')); } return 'from their places: ' + o.join(', ');")));
      const near = await run("var w = CBZ.presidentOath._w(), n = 0, P = CBZ.player.pos; if (w) for (var k in w.P) { var p = w.P[k]; if (p && p.pos && Math.hypot(p.pos.x - P.x, p.pos.z - P.z) < 14) n++; } return n;");
      if (q.phase === "come" && +near >= 3 && !got.a) { got.a = 1; await shot("16a-they-come-out"); }
      if (q.phase === "oath" && q.said === 1 && !got.b) { got.b = 1; await secs(0.8); await eye(); await shot("16b-the-hand-on-the-book"); }
      if (q.phase === "speak" && q.said === 3 && !got.c) { got.c = 1; await secs(0.8); await eye(); await shot("16c-the-other-sentence"); }
      if (q.phase === "none" && k > 6) { await secs(5); await shot("16d-in-again"); break; }
    }
    const e = await st(); console.log("  OATH:", ["a", "b", "c"].map((n) => "16" + n + (got[n] ? " yes" : " NOT REACHED")).join(", ") + ", ended: " + JSON.stringify(e.last) + (e.last && e.last.how === "seen" ? "" : " FAIL"), "| you are the President still:", await run("return !!(CBZ.isSittingPresident && CBZ.isSittingPresident());"));
  }
  if (want(7)) { await run("CBZ.presidentPublic._startNow('speech'); return 1;"); await until("CBZ.presidentStaff.audit().vpAt === 'stage'", 170); await run("if (CBZ.setFPS) CBZ.setFPS(false); if (CBZ.cam) { CBZ.cam.yaw += 2.6; CBZ.cam.pitch = 0.1; } return 1;"); await until("true", 1); await shot("7-side"); }
  if (FULL) console.log("world", await run("var s = CBZ.slice, J = CBZ.streamJobs || []; return (s ? s.name + (s.stream ? ', streamed, kept to ' + s.keepR().toFixed(0) + ' m' : ', fixed') : 'all of it at once') + ', pieces built ' + J.filter(function (j) { return j.state === 'built'; }).length + ', parked ' + J.filter(function (j) { return j.state === 'parked'; }).length + ', people ' + CBZ.cityPeds.length + ', cars ' + (CBZ.cityCars || []).length;"));
  console.log("office", JSON.stringify(await J("CBZ.presidentOffice.audit()")).slice(0, 400)); console.log("errors", rig.errors.slice(0, 8));
} catch (e) { await flush(); console.log("FAILED:", e.message); }
finally { await rig.close(); if (only.length > 1 && want(8)) { const { spawnSync } = await import("node:child_process"); spawnSync(process.execPath, [process.argv[1], ...args.map((v, i) => (args[i - 1] === "--only" ? "8" : v))], { stdio: "inherit" }); } process.exit(0); }
