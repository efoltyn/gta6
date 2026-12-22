#!/usr/bin/env node
/* tools/dogfight-shots.mjs — LOOK AT A DOGFIGHT. Pictures and a log for a human eye.
   One boot; you are put into an F-35 at 520 m over the country beside Fort Brandt with five
   stars, and flown by the stick alone (CBZ.touchStickAxis, what a thumb does), as somebody who
   has never played would: towards whoever is nearest. The world is stepped, not waited for.
     node tools/dogfight-shots.mjs [--out dir] [--phone] [--seed 260811] [--secs 150]
     --good         a better thumb: the pilot's own mind (city/airpilot.js, 0.7 of an ace) on YOUR stick, with the gun
                    only, and the eye held when somebody is behind it. One whole dogfight.
     --clip SECS    with it: that many seconds of the fight as pictures, 12 a second (clip-0001.jpg ...), from the
                    moment somebody is within 900 m. ffmpeg -framerate 12 -i clip-%04d.jpg -pix_fmt yuv420p fight.mp4
   Every two seconds a line for each enemy: who, what he is doing, how far, how fast, how high,
   whether he is in front of you and you in front of him. Pictures: he turns hard near you, you
   behind him, he behind you, one is hit, one goes down. */
import { launch, sleep, ROOT } from "./lib/cdp.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const OUT = path.resolve(ROOT, arg("--out", "artifacts/dogfight")), PHONE = args.includes("--phone"), W = PHONE ? 393 : 1280, H = PHONE ? 852 : 720; mkdirSync(OUT, { recursive: true });
const rig = await launch({ rafBudget: 0, gpu: arg("--gpu", "real"), window: W + "," + H }), T0 = Date.now(), t = () => ((Date.now() - T0) / 1000).toFixed(0) + "s";
const J = async (e) => { try { return await rig.evl(e, true); } catch (er) { return "ERR " + er.message; } }, run = (js) => J("(function(){ " + js + " })()");
const read = async (js) => { const r = await run("return JSON.stringify((function(){ " + js + " })());"); try { return JSON.parse(r); } catch (e) { console.log("  FAIL the page answered:", r); return null; } };
let held = false;      // (a clip: the page's own loop stands still, this tool turns the clock and draws)
const frames = async (n) => { if (held) { await run("for (var i = 0; i < 2; i++) CBZ.renderFrame(); return 1;"); return; } const f = await J("CBZ.renderer.info.render.frame"); await rig.wait(`CBZ.renderer.info.render.frame >= ${(+f || 0) + n}`, 60000, 200); };
// (the card a player reads on his first flight is in the way of every picture: look at it once, then press it away)
const card = () => run("var b = document.querySelectorAll('button.close, .close'); for (var i = 0; i < b.length; i++) if (/got it/i.test(b[i].textContent) && b[i].getBoundingClientRect().width > 4) { b[i].click(); return true; } if (CBZ.controls && CBZ.controls.hide) CBZ.controls.hide(); return false;");
async function shot(name) { if (name !== "0-the-card") await card(); await frames(5); const r = await rig.send("Page.captureScreenshot", { format: "png" }), f = path.join(OUT, (PHONE ? "phone-" : "") + name + ".png"); writeFileSync(f, Buffer.from((r.result || r).data, "base64")); console.log("  wrote", f, t()); }
try {
  await rig.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: PHONE });
  if (PHONE) await rig.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await rig.open("index.html", "seed=" + arg("--seed", "260811") + "&cfg_PAUSE_ON_HIDDEN=0" + (PHONE ? "&device=phone" : ""));
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 300000, 500); console.log("title", t());
  await run("if (CBZ.setCityOrigin) CBZ.setCityOrigin('hustler'); var b = document.querySelector('[data-origin=\"hustler\"]'); if (b) b.click(); document.getElementById('playBtn').click(); return 1;");
  await rig.wait("CBZ.game.state === 'playing' && CBZ.airPilot && CBZ._militaryBase && CBZ.citySpawnStolenJet", 300000, 800); console.log("in the city", t());
  await run("CBZ.dayPhase(0.35); CBZ.airWantJet && CBZ.airWantJet(); return 1;");
  let up = null; for (let k = 0; k < 80 && !up; k++) { up = await read("var B = CBZ._militaryBase, x = B.center.x + 1300, z = B.center.z + 900, c = CBZ.citySpawnStolenJet(x, z, 0.6, { owned: true }); if (!c) return null; c.pos.y = 520; c.onGround = false; c.airspeed = c.speed = 250; c.thr = 0.8; c.vx = Math.sin(0.6) * 250; c.vz = Math.cos(0.6) * 250; CBZ.player.pos.copy(c.pos); return { x: Math.round(x), z: Math.round(z), kind: c.kind };"); if (!up) await sleep(500); }
  console.log("in the air", JSON.stringify(up) + (up ? "" : " NOT REACHED"), t());
  // a thumb and nothing cleverer: the stick goes to whoever is nearest
  await run(`var S = window.__df = { t: 0, st: { x: 0, y: 0 }, hurt: [] }, G = CBZ.game; CBZ.touchStickAxis = function () { return S.st; };
    var d0 = CBZ.cityPlayerAircraftDamage; if (d0) CBZ.cityPlayerAircraftDamage = function (n) { S.hurt.push([+S.t.toFixed(1), Math.round(n)]); return d0.apply(this, arguments); };
    S.step = function (n) { for (var i = 0; i < n * 20; i++) { G.wanted = 5; G.heat = 90000; var c = CBZ.player._aircraft; if (!c) { if (S.down == null) S.down = S.t; return; }
      var L = CBZ.cityAirThreats().jets, b = null; for (var k = 0; k < L.length; k++) if (!b || L[k].dist < b.dist) b = L[k];
      var x = 0, y = 0; if (b) { var dh = Math.atan2(b.x - c.pos.x, b.z - c.pos.z) - c.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI; var e = Math.atan2(b.y - c.pos.y, Math.hypot(b.x - c.pos.x, b.z - c.pos.z)); x = Math.max(-1, Math.min(1, -dh * 1.6)); y = -Math.max(-0.7, Math.min(0.7, (e - c.pitch) * 1.8));
        // (a turn is flown level, and nobody hangs in the air: the first film climbed to 4900 m and stood there)
        if (c.speed < 130) y = 0.5; else if (Math.abs(dh) > 0.8) y = -Math.max(-0.5, Math.min(0.6, (Math.max(-0.2, Math.min(0.2, e)) - c.pitch) * 1.6 + 0.15)); }
      if (c.pos.y < 160) { y = -1; x *= 0.4; } S.st.x = x; S.st.y = y; if (c.thr < 0.85) c.thr += 0.02; if (S.fire) S.fire(c, b, i);
      CBZ.stepSim(1 / 20); S.t += 0.05; } }; return 1;`);
  // the trigger, as a thumb has it: held while the cross is near the ring, a tap when the square is red; flares when it screams
  await run(`var S = window.__df; S.shots = 0; S.fire = function (c, b, i) { var st = CBZ.lockonState && CBZ.lockonState(), near = b && b.dist < 900 && Math.abs(Math.atan2(b.x - c.pos.x, b.z - c.pos.z) - c.heading) % 6.283 < 0.14; if (st && st.locked && b && b.dist > 380 && i % 40 === 0) { CBZ.cityAircraftTrigger(true); CBZ.cityAircraftTrigger(false); S.shots++; } else CBZ.cityAircraftTrigger(!!near && b.dist < 700);
    var m = CBZ.cityAirThreats().missiles; for (var k = 0; k < m.length; k++) if (m[k].inbound && m[k].dist < 620 && m[k].dist > 270) { if (CBZ.cityAircraftFlare()) S.flared = (S.flared || 0) + 1; break; } }; return 1;`);
  const GOOD = args.includes("--good"), CLIP = +arg("--clip", "0");
  if (GOOD) await run(`var S = window.__df, G = CBZ.game, inv = function (v) { v = Math.max(-1, Math.min(1, v)); return Math.abs(v) < 0.02 ? 0 : (v < 0 ? -1 : 1) * (Math.pow(Math.abs(v), 0.8) * 0.88 + 0.12); }; S.mind = CBZ.airPilot.make(0.7, 11); S.kills = 0; S.mode = "";
    S.key = function (k, on) { if (CBZ.keys) CBZ.keys[k] = !!on; };
    S.tick = function (dt) { G.wanted = 5; G.heat = 90000; var c = CBZ.player._aircraft; if (!c) { if (S.down == null) S.down = S.t; return; } c.ammo = 0;
      var L = CBZ.cityAirThreats().jets, W = CBZ.airWound && CBZ.airWound.live(), b = null, far = null, man = null, i; for (i = 0; i < L.length; i++) if (L[i].y > 25 && (!far || L[i].dist < far.dist)) far = L[i]; for (i = 0; i < L.length; i++) { var q = L[i]; if (q.dist < 2600 && (!b || q.dist * (S.last && Math.hypot(q.x - S.last.x, q.z - S.last.z) < 60 ? 0.5 : 1) < b.w)) { b = q; b.w = q.dist * (S.last && Math.hypot(q.x - S.last.x, q.z - S.last.z) < 60 ? 0.5 : 1); } }
      if (W) for (i = 0; i < W.men.length; i++) { var m = W.men[i], d = Math.hypot(m.x - c.pos.x, m.y - c.pos.y, m.z - c.pos.z); if (!m.landed && (!man || d < man.d)) man = { d: d, open: m.open }; }
      var h = c.heading, x = 0, y = 0, thr = 0, gun = false; S.man = man; S.low = Math.min(S.low == null ? 999 : S.low, c.airspeed || c.speed);
      // (he used to fly round the man under his parachute for the rest of the clip, stick back, up to 1700 m and down to forty: r40. Now he looks, the way the game looks: city/playeraircraft.js fightView)
      // the eye, as a hand has it: somebody close behind him, and he holds it for two seconds and a half, and flies on
      var near = L.filter(function (q) { return q.dist < 900; }).sort(function (a, b) { return a.dist - b.dist; })[0], back = near && ((near.x - c.pos.x) * Math.sin(h) + (near.z - c.pos.z) * Math.cos(h)) / Math.max(1, near.dist) < -0.35; S.eyeT = (S.eyeT || 0) - dt; if (S.eye ? S.eyeT <= 0 || !back : back && S.eyeT <= 0) { S.eye = !S.eye; S.eyeT = S.eye ? 2.5 : 2; CBZ.camLookBack(S.eye); }
      if (c.hp <= 0) { S.mode = "the engine is gone"; if (S.gone == null) S.gone = S.t; }
      else { S.last = b ? { x: b.x, z: b.z } : null; var o = CBZ.airPilot.think(S.mind, { x: c.pos.x, y: c.pos.y, z: c.pos.z, heading: h, pitch: c.pitch, roll: c.roll, v: c.airspeed || c.speed, hp: c.hp / c.maxHp }, b ? { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz } : null, { floor: Math.max(0, CBZ.floorAt ? CBZ.floorAt(c.pos.x, c.pos.z) : 0) + 40, told: far ? { x: far.x, y: far.y, z: far.z, vx: far.vx, vy: far.vy, vz: far.vz } : null }, dt); x = o.roll; y = o.pitch; thr = o.thr; S.mode = o.mode;
        // the trigger as a hand has it: held while the cross is near the ring (the mind's own word for it, "gun", came 2.5 s in 150: r37)
        gun = false; if (b && b.dist < 900 && CBZ.airFight) { var ld = CBZ.airFight.lead(c.pos.x, c.pos.y, c.pos.z, c.vx || 0, c.vy || 0, c.vz || 0, b.x, b.y, b.z, b.vx, b.vy, b.vz), lx = ld.x - c.pos.x, ly = ld.y - c.pos.y, lz = ld.z - c.pos.z, ll = Math.hypot(lx, ly, lz) || 1, cp = Math.cos(c.pitch), dt9 = (lx * Math.sin(h) * cp + ly * Math.sin(c.pitch) + lz * Math.cos(h) * cp) / ll; gun = dt9 > Math.cos(0.09); } if (o.flare) CBZ.cityAircraftFlare(); }
      if (c.pos.y < 150) { y = 1; x *= 0.4; } S.st.x = inv(x); S.st.y = -inv(y); S.key(" ", thr > 0); S.key("control", thr < 0); if (gun !== S.gun) { S.gun = gun; CBZ.cityAircraftTrigger(!!gun); } S.shots = (S.shots || 0) + (gun ? dt : 0);
      CBZ.stepSim(dt); S.t += dt; };
    S.step = function (n) { for (var i = 0; i < n * 20; i++) S.tick(1 / 20); }; return 1;`);
  await sleep(400); await shot("0-the-card"); console.log("the card pressed away:", await card());
  const got = {}, seen = { all: 0, inn: 0, behind: 0 }; let last = 0, n0 = 0, lost = null, clip = 0, clipN = 0;
  for (let k = 0; k < +arg("--secs", "150"); k++) {
    if (CLIP && clip > 0) { for (let f = 0; f < 12; f++) { await run("window.__df.tick(1 / 24); window.__df.tick(1 / 24); CBZ.renderFrame(); return 1;"); const r = await rig.send("Page.captureScreenshot", { format: "jpeg", quality: 78 }); writeFileSync(path.join(OUT, "clip-" + String(++clipN).padStart(4, "0") + ".jpg"), Buffer.from((r.result || r).data, "base64")); } if (!--clip) { held = false; await run("CBZ.loopHold = false; return 1;"); console.log("  the clip ends:", clipN, "pictures", t()); } }
    else { await run("window.__df.step(1); return 1;"); await sleep(20); }
    const q = await read("var S = window.__df, c = CBZ.player._aircraft, L = CBZ.cityAirThreats(), nx, nz; if (!c) return { down: S.down }; nx = Math.sin(c.heading); nz = Math.cos(c.heading); return { t: Math.round(S.t), me: { v: Math.round(c.speed), y: Math.round(c.pos.y), hp: Math.round(c.hp), missiles: c.ammo, gun: c.gun, flares: c.flares }, msl: L.missiles.filter(function (m) { return m.inbound; }).length, jets: L.jets.map(function (j) { var dx = j.x - c.pos.x, dz = j.z - c.pos.z, d = Math.hypot(dx, dz) || 1, vh = Math.hypot(j.vx, j.vz) || 1; return { who: j.pilot, does: j.mode || j.phase, d: Math.round(j.dist), v: Math.round(j.speed), y: Math.round(j.y), hp: Math.round(j.hp), bank: +j.roll.toFixed(1), inFront: +((dx * nx + dz * nz) / d).toFixed(2), youInHis: +((-dx * j.vx - dz * j.vz) / d / vh).toFixed(2) }; }), hurt: S.hurt.splice(0) };");
    if (!q) break; if (q.down != null) { lost = q.down; break; }
    if (CLIP && !clipN && !clip && q.jets.some((j) => j.d < 900)) { await card(); await frames(4); clip = CLIP; held = true; await run("CBZ.loopHold = true; return 1;"); console.log("  the clip begins, second " + q.t); }
    if (GOOD && k % 2 === 0) console.log("      " + JSON.stringify(await read("var S = window.__df; return { thumb: S.mode, eye: !!S.eye, gun: +(S.shots || 0).toFixed(1), man: S.man ? { d: Math.round(S.man.d), open: S.man.open } : null };")));
    // is anybody in the picture, how near, how wide?
    const vis = await read("var c = CBZ.player._aircraft, L = CBZ.cityAirThreats().jets, n = 1e9, r = { any: 0, in7: 0, wide: 0, behind: false }; if (!c) return null; CBZ.camera.updateMatrixWorld(true); L.forEach(function (j) { if (j.y < 25 || j.dist > 1700) return; if (j.dist < n) { n = j.dist; r.behind = ((j.x - c.pos.x) * Math.sin(c.heading) + (j.z - c.pos.z) * Math.cos(c.heading)) / Math.max(1, j.dist) < -0.35; } var v = new THREE.Vector3(j.x, j.y, j.z), cd = v.distanceTo(CBZ.camera.position); v.project(CBZ.camera); if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) { var w = 13 / cd / Math.tan(CBZ.camera.fov * Math.PI / 360) * " + H + " / 2; r.any = 1; if (j.dist < 700) r.in7 = 1; r.wide = Math.max(r.wide, w); } }); var W = CBZ.airWatch; r.kill = !!(W && W.born && CBZ.now - W.born < 8000); if (r.kill) { var wv = new THREE.Vector3(W.pos.x, W.pos.y, W.pos.z).project(CBZ.camera); r.fallen = wv.z < 1 && Math.abs(wv.x) < 1 && Math.abs(wv.y) < 1 ? 1 : 0; } if (n > 1e8 && !r.kill) return null; r.d = n > 1e8 ? 9999 : Math.round(n); r.fov = Math.round(CBZ.camera.fov); return r;");
    if (vis && vis.kill) { seen.after = (seen.after || 0) + 1; if (vis.any || vis.fallen) seen.afterIn = (seen.afterIn || 0) + 1; } if (vis && vis.d < 9000) { seen.all++; if (vis.d < 700) seen.close = (seen.close || 0) + 1; if (vis.any) { seen.inn++; seen.w = (seen.w || 0) + vis.wide; } if (vis.in7) seen.in7 = (seen.in7 || 0) + 1; if (vis.behind) seen.behind++; }
    if (k % 2 === 0 || q.hurt.length) console.log("  " + JSON.stringify(q));
    const near = q.jets.filter((j) => j.d < 700).sort((a, b) => a.d - b.d)[0], pic = async (n, c) => { if (c && !got[n]) { got[n] = 1; await shot(n); } };
    if (near) { await pic("1-he-turns", near.inFront > 0.75 && Math.abs(near.bank) >= 0.6 && near.d < 450); await pic("2-you-behind-him", near.inFront > 0.95 && near.youInHis < -0.7 && near.d < 450); if (near.inFront < -0.7 && near.youInHis > 0.8 && !got["3-he-behind-you"]) { await run("CBZ.keys['c'] = true; return 1;"); await pic("3-he-behind-you", true); await run("CBZ.keys['c'] = false; return 1;"); } await pic("4-he-is-hit", near.hp < 70 && near.inFront > 0.6); await pic("6-the-ring", near.inFront > 0.93 && near.d < 800 && near.d > 200); } await pic("7-a-missile-behind-you", q.msl > 0);
    // the wreck, the wing by itself, the man under his parachute: when one of them is before you
    const w = await read("var c = CBZ.player._aircraft, W = CBZ.airWound && CBZ.airWound.live(), cp = Math.cos(c.pitch), n = [Math.sin(c.heading) * cp, Math.sin(c.pitch), Math.cos(c.heading) * cp], b = null; (W ? W.men : []).forEach(function (m) { var x = m.x - c.pos.x, y = m.y - c.pos.y, z = m.z - c.pos.z, d = Math.hypot(x, y, z) || 1; if (!b || d < b.d) b = { who: m.name, d: Math.round(d), front: +((x * n[0] + y * n[1] + z * n[2]) / d).toFixed(2), open: m.open, landed: m.landed, seen: (function () { var v = new THREE.Vector3(m.x, m.y + 2, m.z).project(CBZ.camera); return v.z < 1 && Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95; })() }; }); return { bits: W ? W.bits : 0, man: b, last: W && W.last ? W.last[0] : null };");
    if (w && (w.bits || w.man || (w.last && w.last.fell < 40)) && k % 2 === 0) console.log("      in the air:", JSON.stringify(w)); if (w && w.man) await pic("8-the-parachute", w.man.seen && w.man.d < 900 && w.man.open > 0.6 && !w.man.landed); if (w && w.bits) await pic("9-a-wing-by-itself", true);
    if (q.jets.length < n0) await pic("5-one-goes-down", true); n0 = q.jets.length; last = q.t;
  }
  console.log("  THE FIGHT: somebody within 700 m in " + (seen.close || 0) + " of " + seen.all + " looks; in the picture in " + seen.inn + ", within 700 m AND in the picture in " + (seen.in7 || 0) + ", " + Math.round((seen.w || 0) / Math.max(1, seen.inn)) + " points wide; in the eight seconds after a kill somebody (the next one, the wreck, the man under his parachute) in " + (seen.afterIn || 0) + " of " + (seen.after || 0) + "; the nearest behind you in " + seen.behind + "; your lowest speed " + Math.round(await run("return window.__df.low || 0;")));
  console.log("  DOGFIGHT:", ["1-he-turns", "2-you-behind-him", "3-he-behind-you", "4-he-is-hit", "5-one-goes-down", "6-the-ring", "7-a-missile-behind-you", "8-the-parachute", "9-a-wing-by-itself"].map((n) => n + (got[n] ? " yes" : " NOT REACHED")).join(", ") + "; " + (lost != null ? "you were brought down after " + Math.round(lost) + " s" : "you are still flying after " + last + " s")); console.log("errors", rig.errors.slice(0, 8));
} catch (e) { console.log("FAILED:", e.message); } finally { await rig.close(); }
