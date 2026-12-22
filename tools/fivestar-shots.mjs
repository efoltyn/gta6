#!/usr/bin/env node
/* tools/fivestar-shots.mjs — FIVE STARS, SEEN IN THE REAL PAGE (city/armyhunt.js,
   wayout.js, armydrone.js, aircraft.js, police.js). Pictures and a log for a human eye;
   what must be true is in tools/fivestar-check.mjs, fivestar-army-check.mjs, wayout-check.mjs.
     1  you stand outside Fort Brandt's gate and watch: the column forms up
        inside, drives out through the gate and comes for you
     2  in town: how they arrive, on the maps too, get out and stand in a line;
        then you put your hands up
     3  the same at midnight: the gunship's light looks where you were last seen,
        and finds you when it comes over you; the drone; a roof
     4  other clothes and another car, out of their sight
     5  four stars, in a car: the roadblock, and where its four men came from
   The world is stepped, not waited for. A line with FAIL or NOT REACHED is one.
     node tools/fivestar-shots.mjs [--out dir] [--phone] [--gpu real] [--only 1,2] [--seed 260811] */
import { launch, sleep, ROOT } from "./lib/cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const OUT = path.resolve(ROOT, arg("--out", "artifacts/fivestar")), PHONE = args.includes("--phone"), only = arg("--only", "").split(",").filter(Boolean), want = (n) => !only.length || only.includes(String(n));
const W = PHONE ? 393 : 1280, H = PHONE ? 852 : 720; mkdirSync(OUT, { recursive: true });
const rig = await launch({ rafBudget: 0, gpu: arg("--gpu", "real"), window: W + "," + H });
const T0 = Date.now(), t = () => ((Date.now() - T0) / 1000).toFixed(0) + "s";
const J = async (e) => { try { return await rig.evl(e, true); } catch (er) { return "ERR " + er.message; } };
const run = (js) => J("(function(){ " + js + " })()"), read = async (js) => { const r = await run("return JSON.stringify((function(){ " + js + " })());"); try { return JSON.parse(r); } catch (e) { console.log("  FAIL the page answered:", r); return null; } };
const frames = async (n) => { const f = await J("CBZ.renderer.info.render.frame"); await rig.wait(`CBZ.renderer.info.render.frame >= ${(+f || 0) + n}`, 60000, 200); };
async function shot(name) { await frames(6); const r = await rig.send("Page.captureScreenshot", { format: "png" }), f = path.join(OUT, (PHONE ? "phone-" : "") + name + ".png"); writeFileSync(f, Buffer.from((r.result || r).data, "base64")); console.log("  wrote", f, t()); }
const stand = (x, y, z, lx, lz) => run(`var P = CBZ.player; P.pos.set(${x}, ${y}, ${z}); P.vy = 0; P.grounded = true; if (CBZ.playerChar) CBZ.playerChar.group.position.copy(P.pos); if (CBZ.setFPS) CBZ.setFPS(true); if (CBZ.cam) { CBZ.cam.yaw = Math.atan2(-(${lx} - (${x})), -(${lz} - (${z}))); CBZ.cam.pitch = 0.05; } return 1;`);
/* THE WORLD, n SECONDS OF IT. You cannot die here, but what would have been taken
   from you is added up (hurt). Whatever becomes a real column does it unseen, or it is
   written down (pop). */
const HOOK = `window.__fs || ((function () { var f = CBZ.cityHurtPlayer; if (typeof f === 'function') CBZ.cityHurtPlayer = function (n, x, z, why, head, by) { var P = CBZ.player, a = P.hp, r = f.apply(this, arguments), d = a - (P.dead ? 0 : P.hp), F = window.__fs; if (d > 0 && F) { var w = (by ? by.vehicle ? by.unitId || 'a vehicle' : by.armyUnit || by.organization === 'military' ? 'soldiers' : by.kind === 'cop' ? (by.swat ? 'SWAT' : 'police') : by.isCar ? 'a car' : (by.job || by.kind || '?') : 'nobody named') + ': ' + (why || '?'); F.by[w] = (F.by[w] || 0) + d; } return r; }; })(), window.__fs = { t: 0, hurt: 0, by: {}, real: {}, pop: [], step: function (n) { var P = CBZ.player, g = CBZ.game; for (var i = 0; i < n * 20; i++) { var a = P.hp; CBZ.stepSim(1 / 20); this.t += 0.05; if (P.hp < a) this.hurt += a - P.hp; if (P.dead) { P.dead = false; this.hurt += a; } P.hp = P.maxHp || 200; if (this.stars) { g.wanted = this.stars; g.heat = Math.max(g.heat, this.stars >= 5 ? 90000 : 5000); }
  var L = CBZ.armyHunt.columns(); for (var k = 0; k < L.length; k++) if (L[k].real && !this.real[L[k].id]) { this.real[L[k].id] = 1; var s = CBZ.leave.seen({ x: L[k].x, y: 0, z: L[k].z }); this.pop.push('column ' + L[k].id + ' becomes real ' + s.dist + ' m from you, ' + (s.onScreen && !s.occluded && s.dist < CBZ.leave.FAR ? 'IN FRONT OF YOUR EYES: FAIL' : s.onScreen ? s.occluded ? 'behind something' : 'further off than people are drawn' : 'behind you')); } } } })`;
const secs = async (n) => { await run(HOOK + "; window.__fs.step(" + n + "); return 1;"); const p = await read("var p = window.__fs.pop; window.__fs.pop = []; return p;"); (p || []).forEach((l) => console.log("    " + l)); await sleep(30); };
const until = async (js, n) => { for (let k = 0; k < n; k++) { if ((await run("return !!(" + js + ");")) === true) return true; await secs(1); } console.log("  NOT REACHED:", js); return false; };
// look at a point, and say so if it is not in the picture
const aim = async (js) => { const r = await read("var q = (function(){ " + js + " })(), P = CBZ.player.pos; if (!q) return { no: 'nothing to look at' }; var dx = q.x - P.x, dz = q.z - P.z, e = Math.atan2(q.y - P.y - 1.6, Math.hypot(dx, dz)), v = null; if (CBZ.setFPS) CBZ.setFPS(true); CBZ.cam.yaw = Math.atan2(-dx, -dz); var S = [-1, 1]; for (var i = 0; i < 2; i++) { CBZ.cam.pitch = S[i] * e; CBZ.stepSim(1 / 60); CBZ.camera.updateMatrixWorld(true); v = new THREE.Vector3(q.x, q.y, q.z).project(CBZ.camera); if (Math.abs(v.x) < 0.8 && Math.abs(v.y) < 0.8 && v.z < 1) return { in: true, d: Math.round(Math.hypot(dx, dz, q.y - P.y)) }; } return { no: 'outside the frame', at: [v.x.toFixed(2), v.y.toFixed(2)] };"); if (r && r.in) return r; console.log("  NOT REACHED in the picture:", JSON.stringify(r)); return null; };
const ROW = "var P = CBZ.player.pos, H = CBZ.armyHunt, L = H.ledger() || {}, D = CBZ.armyDrone.state(), W = CBZ.wayOut.state(), F = window.__fs; return { t: Math.round(F.t), columns: H.columns().map(function (c) { return [c.id, c.state, c.job, c.real ? 'real' : 'numbers', c.men + ' men', Object.keys(c.units).map(function (k) { return c.units[k] + ' ' + k; }).join('+'), Math.round(Math.hypot(c.x - P.x, c.z - P.z)) + ' m']; }), soldiersNear: H.near(), onMap: H.seen().map(function (q) { return Math.round(q.ago) + ' s ago'; }), out: L.out, lost: L.lost, drone: D.phase + (D.has ? ' has you' : ''), theySeeYou: CBZ.armyEyes.sees(), k: W.k, sirensOff: H.hush(), hurt: Math.round(F.hurt), by: Object.keys(F.by).map(function (k) { return k + ' ' + Math.round(F.by[k]); }) };";
const row = async () => { const r = await read(ROW); console.log("  " + JSON.stringify(r)); return r; };
const COL = "var L = CBZ.armyHunt.columns().filter(function (c) { return c.real; }), P = CBZ.player.pos; L.sort(function (a, b) { return Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z); }); return L[0] ? { x: L[0].x, y: 1.4, z: L[0].z } : null;";
const stars = (n) => run(HOOK + "; window.__fs.stars = " + n + "; window.__fs.hurt = 0; window.__fs.by = {}; CBZ.cityRaiseStars && CBZ.cityRaiseStars(" + n + ", 'military'); var P = CBZ.player.pos; CBZ.game.cityLastKnown = { x: P.x, z: P.z, t: CBZ.now }; return 1;");
const calm = async () => { await run("window.__fs.stars = 0; CBZ.game.wanted = 0; CBZ.game.heat = 0; CBZ.armyHunt.home(); return 1;"); await secs(6); };
// a crossing in town with buildings round it, and a place on its pavement
const TOWN = "var R = CBZ.city.arena.roads, B = CBZ._militaryBase, best = null, s = 1e9; R.forEach(function (v) { if (!v.vertical) return; R.forEach(function (h) { if (h.vertical || Math.abs(h.z - v.z) > v.len / 2 - 30 || Math.abs(v.x - h.x) > h.len / 2 - 30) return; var d = Math.hypot(v.x, h.z + 700), q = d + Math.abs(Math.hypot(v.x - B.gate.x, h.z - B.gate.z) - 900) * 0.3; if (q < s) { s = q; best = { x: v.x + (v.w || 12) / 2 + 2.5, z: h.z + (h.w || 12) / 2 + 2.5, cx: v.x, cz: h.z, gate: Math.round(Math.hypot(v.x - B.gate.x, h.z - B.gate.z)) }; } }); }); return best;";
try {
  await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: PHONE });
  if (PHONE) await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await rig.open("index.html", "seed=" + arg("--seed", "260811") + "&cfg_PAUSE_ON_HIDDEN=0" + (PHONE ? "&device=phone" : ""));
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 300000, 500); console.log("title", t());
  await run("if (CBZ.setCityOrigin) CBZ.setCityOrigin('barfly'); var b = document.querySelector('[data-origin=\"barfly\"]'); if (b) b.click(); document.getElementById('playBtn').click(); return 1;");
  await rig.wait("CBZ.game.state === 'playing' && CBZ.armyHunt && CBZ.armyDrone && CBZ.wayOut && CBZ._militaryBase", 300000, 800); console.log("in the city", t()); await secs(3);
  console.log("the fort has", await run("var L = CBZ.armyHunt.ledger(); return JSON.stringify(L && { have: L.have, drones: L.drones, men: L.men });"));

  if (want(1)) {
    console.log("--- 1: you watch the gate"); const B = await read("var B = CBZ._militaryBase; return { x: B.gate.x, z: B.gate.z, c: B.center.x, yard: B.motorPool ? B.motorPool.x : null };"), s = Math.sign(B.x - B.c) || 1;
    await run("CBZ.dayPhase(0.35); return 1;"); await stand(B.x + s * 95, 0.3, B.z + 15, B.x, B.z); await secs(4); for (let k = 0; k < 80 && (await run("return CBZ.fortBrandtFleet.state();")) !== "ready"; k++) { await secs(0.5); await sleep(250); }      // (its files are loaded in real time, whatever the game's clock says)
    if ((await run("return CBZ.fortBrandtFleet.state();")) !== "ready") console.log("  NOT REACHED: the fleet is not all there"); console.log("  the fleet:", await run("return CBZ.fortBrandtFleet.state() + ' ' + JSON.stringify(CBZ.fortBrandtFleet.work()) + ', records ' + CBZ.fortBrandtFleet.records().length + ', page idle calls ' + (typeof requestIdleCallback);")); await stand(B.x + s * 95, 0.3, B.z + 15, B.x, B.z); await secs(1); await shot("1a-gate-before"); await stars(5);
    let seen = {}, done = false; for (let k = 0; k < 90 && !done; k++) { await secs(1); const R = k % 3 && !seen.next ? await read(ROW) : await row(); if (!R) break; const c = R.columns.filter((q) => q[3] === "real").sort((a, b) => parseInt(a[6]) - parseInt(b[6]))[0]; if (!c) continue; const d = parseInt(c[6]);
      const pic = async (n) => { if (seen[n]) return; seen[n] = 1; if (await aim(COL)) await shot(n); }; if (d < 135) await pic("1b-in-the-gate"); if (d < 80) await pic("1c-they-come"); if (c[1] === "there") { await secs(4); await pic("1d-out-of-the-trucks"); done = true; } }
    console.log("  GATE:", ["1b-in-the-gate", "1c-they-come", "1d-out-of-the-trucks"].map((n) => n + (seen[n] ? " yes" : " NOT REACHED")).join(", ")); await calm();
  }
  if (want(2)) {
    console.log("--- 2: in town"); await run("CBZ.dayPhase(0.35); return 1;"); const A = await read(TOWN); console.log("  the crossing", JSON.stringify(A)); await stand(A.x, 0.3, A.z, A.cx, A.cz - 40); await secs(5); console.log("  people in the street:", await run("var P = CBZ.player.pos; return CBZ.cityPeds.filter(function (q) { return !q.dead && !q._parked && Math.hypot(q.pos.x - P.x, q.pos.z - P.z) < 70; }).length;")); await stars(5);
    let seen = {}, map = 0, there = 0, h0 = 0; for (let k = 0; k < 260 && there < 14; k++) { await secs(1); const R = k % 5 ? await read(ROW) : await row(); if (!R) break; const c = R.columns.filter((q) => q[3] === "real").sort((a, b) => parseInt(a[6]) - parseInt(b[6]))[0];
      if (R.onMap.length && !map) { map = 1; await shot("2a-on-the-radar"); await run("CBZ.fullMap.open(); return 1;"); await sleep(900); await shot("2b-on-the-big-map"); await run("CBZ.fullMap.toggle(); return 1;"); } if (!c) continue; const d = parseInt(c[6]), pic = async (n) => { if (seen[n]) return; seen[n] = 1; if (await aim(COL)) await shot(n); };
      if (d < 110) await pic("2c-they-come"); if (c[1] === "unload") await pic("2d-they-get-out"); if (c[1] === "there") { if (!there) h0 = R.hurt; there++; if (there === 8) await pic("2e-the-line"); } }
    const R = await row(); console.log("  IN TOWN: on the map " + (map ? "yes" : "NOT REACHED") + ", " + ["2c-they-come", "2d-they-get-out", "2e-the-line"].map((n) => n + (seen[n] ? " yes" : " NOT REACHED")).join(", ") + "; in " + there + " s in front of them " + (R ? R.hurt - h0 : "?") + " health gone of 200; people in the street now:", await run("var P = CBZ.player.pos; return CBZ.cityPeds.filter(function (q) { return !q.dead && !q._parked && Math.hypot(q.pos.x - P.x, q.pos.z - P.z) < 70; }).length;"));
    // hands up
    const h1 = await run("CBZ.wayOut.handsUp(); return Math.round(window.__fs.hurt);"); await secs(2); if (await aim(COL)) await shot("2f-hands-up"); for (let k = 0; k < 20; k++) { await secs(1); if ((await run("return !!CBZ.game.busted;")) === true) break; } const e = await read("return { hurt: Math.round(window.__fs.hurt), busted: !!CBZ.game.busted, holding: CBZ.wayOut.holding(), state: CBZ.wayOut.state() };"); console.log("  HANDS UP: " + JSON.stringify(e) + (e && e.hurt > +h1 ? " FAIL: shot with your hands up" : "") + (e && e.busted ? " taken" : " NOT REACHED: nobody took you")); await shot("2g-taken");
    await run("CBZ.game.busted = false; return 1;"); await calm();
  }
  if (want(3)) {
    console.log("--- 3: midnight"); await run("CBZ.dayPhase(0.75); return 1;"); const A = await read(TOWN); await stand(A.x, 0.3, A.z, A.cx, A.cz - 40); await secs(4); await stars(5);
    const air = await until("(function () { var r = CBZ.cityMilitaryAirResponse(), h = r && r.helicopter; return h && h.phase === 'orbit'; })()", 150); await row();
    if (air) {
      // they last saw you 45 m from here: the light looks there
      await run("var P = CBZ.player.pos; CBZ.game.cityLastKnown = { x: P.x, z: P.z - 45, t: CBZ.now }; return 1;"); await secs(4); const l = await read("var L = CBZ.armyEyes.light(), P = CBZ.player.pos, k = CBZ.game.cityLastKnown; return L ? { fromYou: Math.round(Math.hypot(L.x - P.x, L.z - P.z)), fromLastSeen: Math.round(Math.hypot(L.x - k.x, L.z - k.z)), sees: CBZ.armyEyes.sees() } : null;"); console.log("  the light:", JSON.stringify(l) + (l ? "" : " NOT REACHED"));
      if (await aim("var L = CBZ.armyEyes.light(); return L ? { x: L.x, y: 0.2, z: L.z } : null;")) await shot("3a-the-light-searches"); if (await aim("var h = CBZ.cityMilitaryAirResponse().helicopter; return h ? { x: h.x, y: h.y, z: h.z } : null;")) await shot("3b-the-gunship");
      const got = await until("CBZ.armyEyes.sees('air')", 60); console.log("  it finds you: " + (got ? "yes" : "no")); if (got) { await aim("var L = CBZ.armyEyes.light(), P = CBZ.player.pos; return { x: P.x + 6, y: 0.1, z: P.z - 6 };"); await shot("3c-in-its-light"); }
    }
    const up = await until("CBZ.armyDrone.state().phase === 'over'", 200); if (up) { await secs(3); const d = await aim("var D = CBZ.armyDrone.state(); return D.body ? { x: D.x, y: D.y, z: D.z } : null;"); if (d) { console.log("  the drone, " + d.d + " m from you"); await shot("3d-the-drone"); } }
    await row(); await calm();
  }
  if (want(4)) {
    console.log("--- 4: other clothes, another car"); await run("CBZ.dayPhase(0.35); return 1;"); const A = await read(TOWN); await stand(A.x, 0.3, A.z, A.cx, A.cz - 40); await secs(3); await stars(5); await run("CBZ.armyEyes.report('ground'); return 1;"); await secs(1); const k = async (what) => console.log("  " + what + ":", await run("var W = CBZ.wayOut; return JSON.stringify(W.state()) + ', a soldier knows you at ' + W.range(75, 'army').toFixed(0) + ' m of 75, a policeman at ' + W.range(40, 'police').toFixed(0) + ' of 40';"));
    await k("as they saw you"); await secs(14); console.log("  other clothes:", await run("return String(CBZ.cityWearOutfit('exec_suit', { silent: true }));")); await k("in a suit"); await run("if (CBZ.setFPS) CBZ.setFPS(false); return 1;"); await secs(1); await shot("4a-in-a-suit");
    console.log("  a car:", await run("var P = CBZ.player.pos, c = CBZ.cityMakeCar(P.x + 4, P.z + 3, 0); window.__car = c; return String(CBZ.cityEnterVehicle(c, { instant: true })) + ', colour ' + c.color;")); await secs(1); await k("in a car nobody saw you get into"); await run("CBZ.armyEyes.report('ground'); return 1;"); await secs(1); await k("they see the car"); await secs(14); await run("window.__car.color = window.__car.color === 0x224466 ? 0x992222 : 0x224466; return 1;"); await k("resprayed, out of their sight"); await run("if (CBZ.cityExitVehicle) CBZ.cityExitVehicle(); return 1;"); await calm();
  }
  if (want(5)) {
    console.log("--- 5: four stars, in a car"); await run("CBZ.dayPhase(0.35); return 1;"); const A = await read(TOWN); await stand(A.x, 0.3, A.z, A.cx, A.cz - 40); await secs(2);
    await run("var A = " + JSON.stringify(A) + ", c = CBZ.cityMakeCar(A.cx + 3, A.cz, Math.PI); window.__car = c; CBZ.cityEnterVehicle(c, { instant: true }); return 1;"); const f0 = await read("return CBZ.cityPoliceForce();"); console.log("  the police have", JSON.stringify(f0)); await stars(4); let wall = null;
    for (let k = 0; k < 170 && !wall; k++) { await run(HOOK + "; for (var i = 0; i < 4; i++) { var c = window.__car, P = CBZ.player; c.v = 14; window.__fs.step(0.25); } return 1;"); const R = await read("var p = CBZ.cityRoadblockPos(), P = CBZ.player.pos; if (!p) return { driving: !!CBZ.player.driving, v: +(window.__car.v || 0).toFixed(1), x: Math.round(P.x), z: Math.round(P.z) }; var s = CBZ.leave.seen({ x: p.x, y: 0, z: p.z }); return { wall: true, x: p.x, z: p.z, d: Math.round(Math.hypot(p.x - P.x, p.z - P.z)), seen: s, men: CBZ.cityCops.filter(function (q) { return q._rbForce; }).length, force: CBZ.cityPoliceForce() };"); if (!R) break; if (k % 10 === 0) console.log("  " + k + " s  " + JSON.stringify(R)); if (R.wall) wall = R; }
    console.log("  ROADBLOCK: " + (wall ? JSON.stringify(wall) + (wall.force && f0 && wall.force.alive > f0.alive ? " FAIL: more officers than the city has" : "") : "NOT REACHED")); if (wall) { await run("if (CBZ.cityExitVehicle) CBZ.cityExitVehicle(); return 1;"); await stand(wall.x + 14, 0.3, wall.z + 14, wall.x, wall.z); await secs(0.2); if (await aim("var p = CBZ.cityRoadblockPos(); return p ? { x: p.x, y: 1.2, z: p.z } : null;")) await shot("5-the-roadblock"); } await calm();
  }
  console.log("errors", JSON.stringify(rig.errors.slice(0, 8)));
} catch (e) { console.log("FAILED:", e.message); }
finally { await rig.close(); process.exit(0); }
