#!/usr/bin/env node
/* tools/fight-pictures.mjs: people fighting, as filmstrips: one picture a subject, a few moments of one motion.

     node tools/fight-pictures.mjs                        every subject of this checkout -> artifacts/visual-comparisons/fights/<subject>-after.jpg
     node tools/fight-pictures.mjs --only knife,crowd-on-one     some of them
     node tools/fight-pictures.mjs --root <checkout> --tag before      the same seed, camera and moments in another checkout
     --out <dir>    --at 1:0.1:24   (24 moments a tenth apart from 1.0 s on, six in a row: to choose from)

   fistfight knife crowd-on-one two-gangs police-terrorists shot bat machete: the "fight" bench (src/lab/kits/fight.js), a minute each on one core.
   police-street president landing: the real Gang City, one boot for the three (five minutes and more on one core). */
import path from "node:path"; import { existsSync, copyFileSync, mkdirSync, writeFileSync } from "node:fs"; import { fileURLToPath } from "node:url";
const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url))), argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d; };
const ROOT = path.resolve(opt("root", HERE)), OUT = path.resolve(opt("out", path.join(HERE, "artifacts/visual-comparisons/fights"))), TAG = opt("tag", "after"), ONLY = opt("only", "").split(",").filter(Boolean), AT = opt("at", "").split(":").map(Number);
const from = (a, d, n) => Array.from({ length: n }, (_, i) => +(a + i * d).toFixed(3));

// subject: what the bench is asked for, the moments (s), the camera(s), a frame's size, how many in a row
const BENCH = {
  fistfight: { p: "red=1&blue=1&seed=2&track=all", t: [1.0, 1.4, 1.5, 1.7, 1.9, 2.4], cam: ["side:1.25:1.1"], size: [440, 560] },
  knife: { p: "red=1&blue=1&rw=knife&bhp=260&seed=2&track=all", t: [1.4, 2.6, 3.0, 3.4, 3.8, 4.2], cam: ["side:1.6:1.0"], size: [440, 560] },
  "crowd-on-one": { p: "red=6&blue=1&bhp=420&seed=4&track=b0&mercy=5", t: [1.4, 3.0, 4.2, 5.4, 7.0, 9.8], cam: ["orbit:35:20:1.25"], size: [620, 480], cols: 3 },
  "two-gangs": { p: "red=5&blue=5&seed=3&rw=fists/bat/fists/knife/fists&bw=fists/crowbar/fists/machete/fists&hp=180&track=all", t: [1.0, 2.2, 3.4, 5.0, 7.0, 8.6], cam: ["orbit:35:20:1.35"], size: [760, 480], cols: 3 },
  "police-terrorists": { p: "red=4&blue=4&rw=Carbine/Shotgun/Carbine/Pistol&bw=AK-47&rl=police&rt=swat&bl=hoodie&map=street&gap=14&seed=5&rhp=300&bhp=300&track=all", t: [1.0, 2.6, 4.2, 5.8, 7.4, 9.0], cam: ["orbit:-112:10:4"], size: [760, 440], cols: 3 },
  shot: { p: "red=1&blue=1&gap=6&track=b0&do=0.3:b0:shot-gut:1", t: [0.36, 0.6, 0.84, 1.08, 1.32, 1.56], cam: ["orbit:-65:8:0.75"], size: [440, 560] },
  bat: { p: "red=1&blue=1&rw=bat&gap=1.45&seed=3&track=all&hp=900&do=0.5:r0:guard,0.5:b0:guard,1.2:r0:bat", t: [0.35, 1.1, 1.34, 1.42, 1.5, 1.78], cam: ["side:0.85:1.12", "orbit:-160:8:0.95"], size: [440, 500] },
  machete: { p: "red=1&blue=1&rw=machete&gap=1.3&seed=3&track=all&hp=900&do=0.5:r0:guard,0.5:b0:guard,1.2:r0:slash", t: [0.35, 1.1, 1.32, 1.4, 1.46, 1.6], cam: ["side:0.85:1.12", "orbit:-160:8:0.95"], size: [440, 500] },
};

// ---- what runs in the page of the real city ----
const SET = () => {
  const C = CBZ, T = THREE, P = C.player, nap = () => new Promise((r) => setTimeout(r, 0)); C.loopHold = true;
  const F = window.__F = { cam: null, t: 0, on: null, nap, cast: new Set(), cars: new Set(), props: [], M: null };
  const put = () => { const q = F.cam, c = C.camera; if (!q) return; if (q.fov && c.fov !== q.fov) { c.fov = q.fov; c.updateProjectionMatrix(); } c.position.fromArray(q.eye); c.lookAt(q.at[0], q.at[1], q.at[2]); c.updateMatrixWorld(true); if (C.playerChar) C.playerChar.group.visible = false; };
  C.onAlways(95.2, put); C.onAlways(9999, put);
  F.step = (dt = 1 / 30) => { C.hitstop = 0; C.slowmo = 0; P.hp = P.maxHp || 100; if (F.on) F.on(dt); C.stepSim(dt); F.t += dt; };
  // (the whole city is not drawn for a picture of one street: a software renderer builds every material it meets, half a second each)
  F.near = (R) => { const e = C.camera.getWorldPosition(new T.Vector3()), v = new T.Vector3(); C.scene.updateMatrixWorld(true); C.scene.traverse((o) => { if (!o.isMesh || !o.visible || !o.geometry || o.isInstancedMesh || o.isSkinnedMesh) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const b = o.geometry.boundingSphere, r = b.radius * o.matrixWorld.getMaxScaleOnAxis(); if (r < 200 && v.copy(b.center).applyMatrix4(o.matrixWorld).distanceTo(e) - r > R) o.visible = false; }); };
  F.shot = () => { if (!F.thin) { F.thin = 1; put(); F.near(120); } const cv = C.renderer.domElement; for (const k of Array.from(document.body.children)) if (k !== cv && !k.contains(cv)) k.style.visibility = "hidden"; put(); (C.renderFrame ? C.renderFrame() : C.renderer.render(C.scene, C.camera)); return cv.toDataURL("image/jpeg", 0.92); };
  F.stay = (x, y, z) => { P.pos.set(x, y, z); P.vy = 0; if (P.vel && P.vel.set) P.vel.set(0, 0, 0); if (C.playerChar) C.playerChar.group.position.copy(P.pos); };
  // the last scene's people and things off the set
  F.strike = () => { for (const a of F.cast) { a.group.visible = false; a.pos.x += 900; a.pos.z += 900; a.group.position.set(a.pos.x, 0, a.pos.z); a.controlled = true; a.rage = null; } F.cast.clear(); F.thin = 0; for (const v of F.cars) { v.pos.x += 900; if (v.group) v.group.position.x += 900; } F.cars.clear(); for (const p of F.props) { C.scene.remove(p.m); const i = C.colliders.indexOf(p.c), j = (C.losBlockers || []).indexOf(p.m); if (i >= 0) C.colliders.splice(i, 1); if (j >= 0) C.losBlockers.splice(j, 1); } F.props.length = 0; if (C.rebuildColliderGrid) C.rebuildColliderGrid(); F.on = null; F.t = 0; };
  /* A STRETCH OF OPEN STREET near the player: no box in it, open sky, dry, outdoors. at(s, o): s metres along it, o across */
  F.street = () => {
    if (F.M) return F.M;
    const LEN = 26, HALF = 7, up = new T.Vector3(0, 1, 0), rc = new T.Raycaster(); rc.camera = C.camera;
    const near = (x, z, r) => C.queryCollidersNear(x, z, r, []).filter((c) => c.minX != null && (c.y0 == null || c.y0 < 2.2) && (c.y1 == null || c.y1 > 0.3));
    const sky = (x, z) => { rc.set(new T.Vector3(x, 1.9, z), up); rc.near = 0.4; rc.far = 24; return !rc.intersectObjects(C.scene.children, true).length; };
    const inside = (x, z) => C.cityNav && C.cityNav.indoorLotAt && C.cityNav.indoorLotAt(x, z);
    const blocked = (cx, cz, dx, dz) => { for (let s = -LEN / 2 - 3; s <= LEN / 2 + 3; s += 4) for (const q of near(cx + dx * s, cz + dz * s, HALF + 3)) { const u = (q.minX + q.maxX) / 2 - cx, v = (q.minZ + q.maxZ) / 2 - cz, hw = (q.maxX - q.minX) / 2, hd = (q.maxZ - q.minZ) / 2; if (Math.abs(u * dx + v * dz) - (hw * Math.abs(dx) + hd * Math.abs(dz)) < LEN / 2 + 3 && Math.abs(u * dz - v * dx) - (hw * Math.abs(dz) + hd * Math.abs(dx)) < HALF) return true; } return false; };
    for (let r = 0; r <= 170; r += 5) for (let k = 0; k < Math.max(1, r / 4); k++) {
      const a = k / Math.max(1, r / 4) * Math.PI * 2, x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r;
      if (C.cityWaterAt && C.cityWaterAt(x, z)) continue;
      for (const [dx, dz] of [[1, 0], [0, 1]]) {
        const h = LEN / 2; if (blocked(x, z, dx, dz) || [-h, 0, h].some((s) => inside(x + dx * s, z + dz * s) || !sky(x + dx * s, z + dz * s))) continue;
        return F.M = { x, z, dx, dz, len: LEN, y: C.floorAt(x, z, 1) || 0, head: Math.atan2(dx, dz), at: (s, o) => ({ x: x + dx * s - dz * o, z: z + dz * s + dx * o }) };
      }
    }
    throw new Error("no open street near the player");
  };
  let far = 0;
  F.clear = () => {
    const M = F.M, pk = M.at(-64, 0); F.stay(pk.x, M.y, pk.z); C.game.wanted = 0;
    for (const L of [C.cityPeds, C.cityCops]) for (const p of L) { if (!p || F.cast.has(p) || p.dead || !p.pos || Math.hypot(p.pos.x - M.x, p.pos.z - M.z) > 75) continue; const x = M.x + 190 + (far % 20) * 2.4, z = M.z + 190 + (far / 20 | 0) % 20 * 2.4; far++; p.pos.x = x; p.pos.z = z; p.group.position.set(x, 0, z); if (p.target && p.target.set) p.target.set(x, 0, z); p.rage = p.curTarget = p.npcTarget = null; if (p.state === "fight") p.state = "walk"; }
    for (const v of C.cityCars) { if (!v || !v.pos || F.cars.has(v) || v.player || Math.hypot(v.pos.x - M.x, v.pos.z - M.z) > 45) continue; v.pos.x += 300; v.pos.z += 300; if (v.group) v.group.position.set(v.pos.x, v.pos.y || 0, v.pos.z); v.v = 0; }
  };
  F.car = (s, o, turn, model) => { const M = F.M, p = M.at(s, o); let v = null; try { v = C.cityMakeCar(p.x, p.z, M.head + turn, Math.abs(M.dz) > 0.5, model, 0); } catch (e) { return null; } if (!v) return null; F.cars.add(v); v.parked = true; v.v = v.vx = v.vz = 0; v.ai = false; v.npcDriver = null; return v; };
  F.box = (s, o, w, d, h) => { const M = F.M, p = M.at(s, o), X = Math.abs(M.dx) > 0.5, bx = X ? d : w, bz = X ? w : d, m = new T.Mesh(new T.BoxGeometry(bx, h, bz), new T.MeshLambertMaterial({ color: 0x9a958a })); m.position.set(p.x, M.y + h / 2, p.z); m.castShadow = m.receiveShadow = true; m.updateMatrixWorld(true); C.scene.add(m); const c = { minX: p.x - bx / 2, maxX: p.x + bx / 2, minZ: p.z - bz / 2, maxZ: p.z + bz / 2, y0: M.y, y1: M.y + h, ref: m, _city: true }; C.colliders.push(c); if (C.losBlockers) C.losBlockers.push(m); F.props.push({ m, c }); if (C.rebuildColliderGrid) C.rebuildColliderGrid(); };
  F.rnd = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  F.place = (a, s, o, face) => { const M = F.M, p = M.at(s, o); a.pos.x = p.x; a.pos.z = p.z; a.pos.y = M.y; a.group.position.set(p.x, M.y, p.z); a.group.rotation.y = face; F.cast.add(a); return a; };
  F.man = (rnd, o, s, x, face) => { const a = C.cityMakePed(0, 0, rnd, o); (C.city.arena.root || C.scene).add(a.group); if (C.cityPeds.indexOf(a) < 0) C.cityPeds.push(a); if (o.ammo) a.ammo = o.ammo; if (o.armed && C.syncActorWeapon) C.syncActorWeapon(a); return F.place(a, s, x, face); };
  F.look = (e, l, fov, dx) => { const M = F.M, E = M.at(e[0] + (dx || 0), e[1]), L = M.at(l[0] + (dx || 0), l[1]); return { eye: [E.x, M.y + e[2], E.z], at: [L.x, M.y + l[2], L.z], fov }; };
  return 1;
};
const CITY = {
  // five of the police by their cars, five men with rifles down the street, barriers between; the one officer out in the open is hit
  "police-street": { t: [2.6, 4.0, 5.4, 6.8, 8.2, 10.4], size: [760, 440], cols: 3, set: async (C, F) => {
    const M = F.street(), L = M.len / 2, cruiser = C.cityCruiserModel ? C.cityCruiserModel() : undefined; F.clear();
    F.car(-L + 2.6, -2.6, Math.PI / 2 - 0.12, cruiser); F.car(-L + 1.6, 3.4, Math.PI / 2 + 0.2, cruiser); F.car(L - 3.2, -3.4, Math.PI / 2 + 0.1); F.car(L - 1.6, 2.6, -Math.PI / 2 + 0.15);
    F.box(-4.4, 1.2, 3.4, 0.5, 0.95); F.box(1.2, -3.0, 3.4, 0.5, 0.95); F.box(5.4, 2.4, 3.2, 0.5, 0.95); await F.nap();
    const cops = [], bad = [], rnd = F.rnd(77);
    for (let i = 0; i < 5; i++) { const s = i === 2 ? -L + 5 : -L - 1.8 + (i % 2) * 0.9, o = i === 2 ? -0.6 : (i - 2) * 2, p = M.at(s, o), c = C.citySpawnCop(p.x, p.z, true); if (!c) continue; F.place(c, s, o, M.head); c.hp = c.maxHp = 260; c._post = c._duty = null; cops.push(c); }
    for (let i = 0; i < 5; i++) { const b = F.man(rnd, { gender: "m", archetype: "militant", job: "militant", kind: "civilian", armed: true, weapon: "AK-47", aggr: 0.95, hp: 200, ammo: 600, name: "Man " + i }, L + 1.4 - (i % 2) * 0.9, (i - 2) * 2, M.head + Math.PI); b.maxHp = b.hp; b.organization = "cell"; b.npcWanted = 3; b._goalCD = 1e9; b.bravery = 1.3; b._braverySrc = b.aggr; b.nerve = 1; bad.push(b); }
    const near = (a, l) => { let b = null, d = 1e9; for (const o of l) { const q = Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z); if (!o.dead && !(o.ko > 0) && q < d) { d = q; b = o; } } return b; };
    let hit = false; const man = cops[2];
    F.on = () => {
      F.clear(); if (!hit && F.t > 1.2 && man) { hit = true; C.cityHurtCop(man, 1e3, { attacker: bad[2], byPlayer: false, shot: true, cal: 1, fromX: bad[2].pos.x, fromZ: bad[2].pos.z, point: { x: man.pos.x, y: man.pos.y + 0.98, z: man.pos.z } }); }
      for (const c of cops) if (!c.dead) { if (!c.curTarget || c.curTarget.dead) { const b = near(c, bad); if (b) { c.curTarget = c.npcTarget = b; c.retarget = 1.2; } } c.giveUp = false; c.searchT = 0; }
      for (const b of bad) if (!b.dead) { if (!b.rage || b.rage.dead) b.rage = near(b, cops); if (b.rage && b.state !== "fight") b.state = "fight"; b.fear = b.surrenderT = b.panic = 0; b.surrender = false; if (b.ammo < 60) b.ammo = 600; }
    };
    return () => F.look([-L - 5.5, 4.2, 2.3], [-L + 5, 0, 0.9], 48);
  } },
  // the President walks along a line of people to his car, six of the detail round him; a man in the line draws
  president: { t: [1.7, 2.75, 3.1, 3.8, 4.5, 5.6], size: [760, 440], cols: 3, set: async (C, F) => {
    const M = F.street(), rnd = F.rnd(41), by = (n) => { try { const m = C.cityEcon.carByName(n); return m && Object.assign({}, m, { color: 0x101114 }); } catch (e) { return null; } }; F.clear();
    F.car(10.6, -1.7, 0, by("Adler Kanzler")); F.car(17.2, -1.7, 0, by("Bison Frontier") || by("Adler Kanzler")); await F.nap();
    const S0 = -5, pres = F.man(rnd, { gender: "m", archetype: "professional", job: "president", kind: "civilian", wealth: 0.95, name: "The President", hp: 160 }, S0, 0, M.head); pres.controlled = true; pres.fear = 0; pres.state = "walk";
    const ring = [[-0.7, 0.6], [2.6, 0], [0.4, -2.2], [0.4, 2.2], [-2.6, 0], [4.4, 0.6]].map(([s, o], i) => { const q = F.man(rnd, { gender: "m", archetype: "security", kind: "security", job: "secret service", armed: true, weapon: "Pistol", aggr: 0.6, hp: 170, ammo: 200, controlled: true, name: "Agent " + i }, S0 + s, o, M.head); q.controlled = q._vipGuard = true; q.maxHp = 170; if (!i) q._protRole = "shift-leader"; return q; });
    for (let i = 0; i < 14; i++) { const sd = i < 10 ? 1 : -1, s = i < 10 ? -4 + i * 1.5 : i < 12 ? -10 + (i - 10) * 1.4 : 13 + (i - 12) * 1.4, q = F.man(rnd, { archetype: "civilian", kind: "civilian", name: "P" + i }, s, sd * (4.6 + rnd() * 1.1), M.head + (sd > 0 ? -1 : 1) * -Math.PI / 2); q.state = "idle"; q.pause = 30; }
    const gun = F.man(rnd, { gender: "m", archetype: "thug", kind: "civilian", job: "drifter", armed: true, weapon: "Pistol", aggr: 0.95, hp: 130, ammo: 60, name: "Gunman" }, 7.2, 5, M.head + Math.PI); gun.state = "idle"; gun.pause = 30; gun._goalCD = 1e9; gun.bravery = 1.4; gun.nerve = 1; gun._gunLowered = true;
    const PS = { posture: "normal", threat: null, hostile: false, at: { x: 0, z: 0 }, reason: null }; let t = -1.2, run = 0;
    const walk = (s, o, speed) => { const p = M.at(s, o), q = pres.moveOrder || (pres.moveOrder = {}); Object.assign(q, { x: p.x, z: p.z, speed, stop: 0.35, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: C.now || 0 }); pres.state = "walk"; pres.path = pres.finalGoal = null; };
    F.on = (dt) => {
      t += dt; F.clear(); const on = t > 2.65;
      if (t > 2.2 && !gun.dead) { gun._gunLowered = gun.surrender = false; gun.rage = pres; gun.state = "fight"; gun.fear = gun.panic = 0; if (gun.ammo < 20) gun.ammo = 60; }
      PS.posture = on ? "evac" : "normal"; PS.threat = on && !gun.dead ? gun : null; PS.hostile = !!PS.threat; PS.reason = on ? "gunfire" : null; PS.at.x = gun.pos.x; PS.at.z = gun.pos.z;
      if (!pres.dead) { if (!on) walk(9, 0, 1.3); else if ((run += dt) > 1) walk(9.2, -0.2, 3.9); else if (pres.moveOrder) { pres.moveOrder.speed = 0.01; pres.moveOrder.t = C.now || 0; } pres.hp = Math.max(pres.hp, 120); pres.fear = 0; C.protection.guardRing(pres, dt, PS, ring); }
    };
    F.cam = F.look([2.2, -4.6, 1.75], [0.5, 0.3, 0.95], 52); for (let i = 0; i < 36; i++) { F.step(); if (i % 6 === 0) await F.nap(); }
    let f = null; return () => { const s = (pres.pos.x - M.x) * M.dx + (pres.pos.z - M.z) * M.dz; f = f == null ? s : f + (s - f) * 0.75; return F.look([2.2, -4.6, 1.75], [0.5, 0.3, 0.95], 52, f); };
  } },
  // the cutter's own landing (city/naval.js): the ramp, the wade, the waterline, the beach
  landing: { t: [0.3, 1.7, 3.1, 5.2, 8.0, 11.5], size: [760, 440], cols: 3, set: async (C, F) => {
    const P = C.player, N = C.navalLanding, ship = C.cityBerth.byId("naval-cutter").occupant;
    C.cityWakeCar(ship); P.pos.copy(ship.pos); P.driving = ship.player = true; P._vehicle = ship; P.dead = false;
    if (!C.milModels.has("m1_abrams")) { C.milModels.load(["m1_abrams"]).catch(() => {}); for (let i = 0; i < 300 && !C.milModels.has("m1_abrams"); i++) await new Promise((r) => setTimeout(r, 100)); }
    if (!N.begin(ship, false)) throw new Error("no beach");
    const q = N.state(), r = q.r, here = (u, v) => ({ x: r.x + Math.cos(r.h) * u + Math.sin(r.h) * v, z: r.z - Math.sin(r.h) * u + Math.cos(r.h) * v }), b = here(0, 12), y = C.floorAt(b.x, b.z, 1) || 0, e = here(15, 14), a = here(0, 3), cam = { eye: [e.x, y + 2.3, e.z], at: [a.x, y + 0.9, a.z], fov: 50 };
    F.cam = cam; let n = 0; while (q.phase !== "crossing" && n++ < 900) { F.step(1 / 15); if (n % 4 === 0) await F.nap(); if (q.phase === "done") throw new Error("called off before it left the ship"); }
    // (the crossing is not what is filmed; and a craft that brakes for the men on its own deck is put on the beach by hand)
    const S = q.lander._navalStation; S.v = -38; q.escort._navalStation.v = -70; q.guard._navalStation.v = -80; let was = S.v, dry = 0; n = 0;
    while (q.phase === "crossing" && n++ < 900) { F.step(1 / 15); if (n % 5 === 0) await F.nap(); if (n % 60 === 0) { if (Math.abs(S.v - was) < 2 && !dry++) { S.v = -15; F.said = "the craft would not go in: put on the beach by hand"; } was = S.v; } }
    if (q.phase === "done") throw new Error("over before it landed"); return () => cam;
  } },
};

// ---- the runs ----
const want = (n) => !ONLY.length || ONLY.includes(n), T0 = Date.now(), say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(0) + "s", ...a), moments = (e) => (AT.length === 3 ? from(...AT) : e.t), cols = (e, c) => (AT.length === 3 ? 6 : c > 1 ? e.t.length : e.cols || e.t.length);
// the strip is put together in the page: rows of `n`, a frame at its own size but no strip wider than 2400
const STRIP = (urls, n) => Promise.all(urls.map((u) => { const i = new Image(); i.src = u; return i.decode().then(() => i); })).then((I) => { const k = Math.min(1, 2400 / (n * I[0].width)), w = Math.round(I[0].width * k), h = Math.round(I[0].height * k), c = document.createElement("canvas"); c.width = w * n; c.height = h * Math.ceil(I.length / n); const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; I.forEach((im, i) => g.drawImage(im, (i % n) * w, (i / n | 0) * h, w, h)); return c.toDataURL("image/jpeg", 0.9); });
const save = (name, url) => { const f = path.join(OUT, `${name}-${TAG}.jpg`); writeFileSync(f, Buffer.from(url.slice(url.indexOf(",") + 1), "base64")); return f; };
mkdirSync(OUT, { recursive: true }); let bad = 0;
const bench = Object.keys(BENCH).filter(want), city = Object.keys(CITY).filter(want);
if (bench.length) {
  const kit = "src/lab/kits/fight.js"; if (!existsSync(path.join(ROOT, kit))) copyFileSync(path.join(HERE, kit), path.join(ROOT, kit));      // (a checkout from before the bench)
  process.chdir(ROOT); const { runKit } = await import(path.join(ROOT, "tools/lab/run.mjs")), { launchChrome, serve } = await import(path.join(ROOT, "tools/testbus/browser.mjs")); (await import(path.join(ROOT, "tools/lab/deps.mjs"))).buildManifest();
  const srv = await serve(ROOT), B = await launchChrome(), page = await B.newPage();
  for (const n of bench) try {
    const e = BENCH[n], t = moments(e), r = await runKit(B, srv.origin, "fight", { params: e.p, seconds: t[t.length - 1] + 0.02, frames: t, cams: e.cam, W: e.size[0], H: e.size[1] });
    const url = []; for (const c of e.cam) for (const f of r.frames || []) if (f.cam === c && f.url) url.push(f.url);
    if (!url.length) throw new Error(r.error || "no frames"); say(save(n, await page.evl(`(${STRIP})(${JSON.stringify(url)},${cols(e, e.cam.length)})`)), r.probe && r.probe.summary, (r.pageErrors || []).slice(0, 2).join(" ; "));
  } catch (x) { bad++; say(n, "FAILED", String(x && x.message || x).slice(0, 400)); }
  srv.close(); await B.close().catch(() => {});
}
if (city.length) {
  const { launch, sleep } = await import(path.join(ROOT, "tools/lib/cdp.mjs")), rig = await launch({ rafBudget: 0, window: "760,440" });
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, async () => { await rig.close().catch(() => {}); process.exit(3); });
  try {
    await rig.send("Emulation.setDeviceMetricsOverride", { width: 760, height: 440, deviceScaleFactor: 1, mobile: false }); await rig.open("index.html", "seed=90210&mode=city&cfg_PAUSE_ON_HIDDEN=0&cfg_RENDER_FRAMES=0");        // (nothing is drawn but the pictures: the world alone steps many times faster)
    if (!(await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 6e5, 400))) throw new Error("never booted");
    await rig.evl("(()=>{const m=document.querySelector('.mode-btn[data-mode=\"city\"]'); if(m) m.click(); document.getElementById('playBtn').click(); return 1})()");
    if (!(await rig.wait("(()=>{ if(CBZ.game.state==='playing' && CBZ.city && CBZ.city.arena && CBZ.city.playerActor) return true; const b=document.getElementById('playBtn'); if(b && CBZ.game.state!=='playing') b.click(); return false })()", 6e5, 900))) throw new Error("never playing");
    await sleep(2500); await rig.evl(`(${SET})()`); say("the city is up");
    for (const n of city) try {
      const e = CITY[n], t = moments(e), url = []; await rig.evl(`__F.strike(); (${e.set})(CBZ, __F).then((c) => { __F.look1 = c; __F.t = 0; return 1; })`, true); say(n, "is on the set");
      for (const x of t) { url.push(await rig.evl(`(() => { while (__F.t < ${x} - 1e-4) { __F.cam = __F.look1(); __F.step(); } __F.cam = __F.look1(); return __F.shot(); })()`)); say("  " + x + " s,", await rig.evl("CBZ.renderer.info.programs.length"), "programs"); }
      say(save(n, await rig.evl(`(${STRIP})(${JSON.stringify(url)},${cols(e, 1)})`, true)), (await rig.evl("__F.said || ''")) || "", rig.errors.slice(0, 2).join(" ; ").slice(0, 300)); rig.clearErrors();
    } catch (x) { bad++; say(n, "FAILED", String(x && x.message || x).slice(0, 600)); }
  } catch (x) { bad++; say("the city FAILED", String(x && x.message || x).slice(0, 600)); }
  await rig.close().catch(() => {});
}
process.exit(bad ? 1 : 0);
