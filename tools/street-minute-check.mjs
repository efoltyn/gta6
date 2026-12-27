#!/usr/bin/env node
/* tools/street-minute-check.mjs: SIXTY SECONDS ON ANY STREET, MEASURED.

   Owner: "improve NPC animation. Glitchy animations that get triggered, find
   those by ... debug of what is being called by NPCs". The real body
   (character.js, gait.js, poses.js), the real motor (moves.js, with the options
   city/peds.js gives it), posture, reactions, faces, contact and falls, in plain
   node, taken through what a player sees people do. Every joint is read after
   every frame as a ROTATION (not as three numbers: those can turn over by half a
   circle while nothing moves), and every write to a joint is remembered with the
   function that made it:

     jump     the furthest a joint turned in one frame beyond what it was already
              doing (degrees at 60 frames a second)
     fast     the furthest it turned in one frame at all
     slide    how far a planted foot travelled over the ground, cm a second
     bump     the hardest the chest was thrown up or down in one frame, cm (a kerb,
              a stair, a seat: a body rises over a few frames, it does not jump)
     sink     how far a sole went under the ground, cm
     still    the longest a walking, talking or turning man's upper body did not
              move at all, s
     two      frames in which two different owners each turned one joint, and
              pulled it opposite ways, by more than 3 degrees

     node tools/street-minute-check.mjs            the table, worst first
     node tools/street-minute-check.mjs sit --v    one scene, with its worst moments
     node tools/street-minute-check.mjs --json F
     BODY_SRC=/path/to/tree                        measure another tree
     FPS=30                                        as a phone runs it          */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import vm from "node:vm";
const argv = process.argv.slice(2), V = argv.includes("--v"), jsonAt = argv.indexOf("--json"), JSON_OUT = jsonAt >= 0 ? argv.splice(jsonAt, 2)[1] : null, ONLY = argv.find((a) => !a.startsWith("--")) || "";
const SRC = process.env.BODY_SRC ? new URL("file://" + process.env.BODY_SRC.replace(/\/?$/, "/")) : new URL("../", import.meta.url), DT = 1 / (+process.env.FPS || 60), DEG = 180 / Math.PI;
const { loadVerbsVM } = await import(new URL("tools/lib/verbs-vm.mjs", SRC).href);
const v = loadVerbsVM({ mode: "city", vitals: true }), { CBZ, THREE } = v, always = [];
CBZ.onAlways = (o, f) => always.push([o, f]); CBZ.onUpdate = (order, fn) => v.updaters.push({ order, fn, file: CBZ.__f || "late" });
CBZ.scene = new THREE.Scene(); CBZ.cityPeds = []; CBZ.cityCops = []; CBZ.city = { arena: { root: CBZ.scene, center: { x: 0, z: 0 } } };
for (const f of ["src/systems/facial.js", "src/systems/humancontact.js", "src/systems/reactions.js"]) { const u = new URL(f, SRC); if (!existsSync(u)) continue; CBZ.__f = f; try { vm.runInContext(readFileSync(u, "utf8"), v.ctx, { filename: f }); } catch (e) { v.errors.push(f + ": " + e.message); } }
v.updaters.sort((a, b) => a.order - b.order); always.sort((a, b) => a[0] - b[0]);
CBZ.player.pos.set(0, 0, -300); CBZ.playerChar.group.position.set(0, 0, -300); if (CBZ.playerChar.group.parent !== CBZ.scene) CBZ.scene.add(CBZ.playerChar.group);
CBZ.camera.position.set(0, 1.7, 6); CBZ.camera.lookAt(0, 1, 0); CBZ.camera.updateMatrixWorld(true);

const JOINTS = ["shoulder L", "shoulder R", "elbow L", "elbow R", "hip L", "hip R", "knee L", "knee R", "neck", "trunk", "body"], UPPER = [0, 1, 2, 3, 8, 9];
const nodes = (ch) => { const P = ch.parts, L = ch.low || {}; return [P.la, P.ra, L.la, L.ra, P.ll, P.rl, L.ll, L.rl, ch.neck, ch.body, ch.model]; };
// ---- who writes a joint: the engine's own change hook, asked only when a joint really turned
let WRITES = null;
const nameOf = (s) => { for (const l of String(s).split("\n").slice(2)) { if (/three\.|street-minute|verbs-vm/.test(l)) continue; const m = l.match(/at (?:Object\.)?([\w.$<>]+)? ?\(?.*?(src\/)?([\w/]+\.js):(\d+)/); if (m && !/^(damp|setElbow|set|lerp)$/.test(m[1] || "")) return (m[1] || "?").replace(/^.*\./, "") + " " + m[3].replace(/^.*\/(?=[^/]+\/)/, "") + ":" + m[4]; } return "?"; };
function hook(ch) { nodes(ch).forEach((o, j) => { if (!o || o.__hk) return; o.__hk = 1; const q = o.quaternion, last = q.clone(), was = o.rotation._onChangeCallback; o.rotation._onChange(function () { was.call(o.rotation); const a = 2 * Math.acos(Math.min(1, Math.abs(q.dot(last)))) * DEG; if (a > 0.4 && WRITES) { Error.stackTraceLimit = 9; WRITES.push({ j, a, who: nameOf(new Error().stack), from: last.clone(), to: q.clone() }); } last.copy(q); }); }); }

const _w = new THREE.Vector3(), _q = new THREE.Quaternion();
function soles(ch) { const g = CBZ.gait.geo(ch), out = []; for (const k of ["ll", "rl"]) { const foot = ch.parts[k].userData.foot; foot.updateWorldMatrix(true, false); const at = (z) => _w.set(0, -g.ha, z).applyMatrix4(foot.matrixWorld).clone(); out.push([at(-g.hb), at(0), at(g.bf)]); } return out; }

function walker(o = {}) {
  v.clearActors(); CBZ.cityPeds.length = 0; v.world({ floor: o.floor });
  const a = v.actor(Object.assign({ x: 0, z: 0, yaw: 0, build: "m" }, o.body)); a.kind = "civilian"; a.state = "idle"; a.speed = 0; a.ko = 0; a.name = o.name || "Otis Silva"; if (a.group.parent !== CBZ.scene) CBZ.scene.add(a.group); CBZ.cityPeds.push(a); hook(a.char);
  const m = CBZ.moves.motor(a), opt = { nbrs: null, nbrN: 0, lod: 0, vffX: 0, vffZ: 0 };
  // one frame of city/peds.js move(): where, how fast, which way he should face
  a.go = (tx, tz, spd, face, extra) => { opt.speed = spd || 0; opt.stop = 0.45; opt.leg = !!(extra && extra.leg); opt.accel = spd > 3 ? 5.5 : 3.6; opt.face = null; opt.strafe = !!(extra && extra.strafe); let rest = null; if (face != null) { if (CBZ.moves.look && !(spd > 0.05) && !(extra && extra.square)) rest = face; else opt.face = face; }
    if (!CBZ.moves.busy(a)) { CBZ.moves.step(m, a.pos, a.group.rotation.y, tx, tz, opt, DT); a.group.rotation.y = m.yaw; if (rest != null) a.group.rotation.y = CBZ.moves.look(m, a.group.rotation.y, rest, DT); else if (m.neck) CBZ.moves.lookRelax(m, DT);
      { const n = a.char.neck, r = m.neck || 0; if (n && (r || a._nk)) { n.rotation.y += r - (a._nk || 0); a._nk = r; } } }      // (the head first: peds.js lookNeck)
    if (o.floor) CBZ.moves.feet(a, a.pos, DT); a.speed = m.speed; a._gs = m.gs != null ? m.gs : m.speed; };
  a.stay = (face, extra) => a.go(a.pos.x, a.pos.z, 0, face, extra); a.m = m; return a;
}
/* THE GAME'S ORDER: what runs before the people (reactions take last frame's
   offsets out at 6, contact, falls), the people themselves at 34 (they decide,
   move and are animated in one go: city/peds.js), what runs after (posture 41.5,
   reactions 89, grapple 90, contact 92), then the always list (faces). */
const PEDS = 34, U = v.updaters.filter((u) => !/physics\.js$/.test(u.file)), call = (u) => { try { u.fn(DT); } catch (e) { v.errors.push(u.file + "@" + u.order + ": " + ((e && e.stack) || e)); } };
function frame(decide) {
  CBZ.now += DT * 1000; for (const u of U) if (u.order < PEDS) call(u);
  const a = v.actors[0]; if (decide) decide();
  if (!(CBZ.body && CBZ.body.busy && CBZ.body.busy(a)) && !CBZ.moves.busy(a) && !a._hide) CBZ.animChar(a.char, a._gs || 0, DT);      // (a man sitting down is animated by the sequencer: moves_posture.js)
  for (const u of U) if (u.order >= PEDS) call(u); for (const [, f] of always) f(DT); CBZ.scene.updateMatrixWorld(true);
}

const S = {};
const T = (t, a, b) => t >= a && t < b;
S["walk, stop, walk"] = { secs: 9, run: (a, t) => (T(t, 1, 3.5) || T(t, 5.5, 8) ? a.go(0, 40, 1.35) : a.stay()) };
S["run, stop"] = { secs: 7, run: (a, t) => (T(t, 1, 3.5) ? a.go(0, 60, 5.2) : a.stay()) };
// (behind the camera he walks on and is not animated: peds.js hiddenPose. The second he comes back is a second you see him)
S["runs into view"] = { secs: 7, run: (a, t) => { a._hide = T(t, 1.5, 2.6) || T(t, 4, 4.4); a.go(0, 200, 4.5); } };
S["walks into view"] = { secs: 7, run: (a, t) => { a._hide = T(t, 1.5, 3) || T(t, 4.5, 4.8); a.go(0, 200, 1.35); } };
S["walk, run, walk"] = { secs: 8, run: (a, t) => a.go(0, 90, T(t, 3, 5.5) ? 5 : 1.35) };
S["turn to somebody"] = { secs: 9, turning: 1, run: (a, t) => a.stay(t < 1 ? 0 : t < 4 ? 1.5 : t < 6.5 ? -1.5 : 0) };
S["turn round and go"] = { secs: 8, run: (a, t) => (t < 1 ? a.stay() : t < 4 ? a.go(0, 40, 1.35) : a.go(0, -40, 1.35)) };
S["stairs up"] = { secs: 7, floor: (x, z) => (z < 2 ? 0 : Math.min(14, Math.floor((z - 2) / 0.28) + 1) * 0.175), run: (a) => a.go(0, 40, 1.1) };
S["stairs down"] = { secs: 7, floor: (x, z) => (z < 2 ? 0 : -Math.min(14, Math.floor((z - 2) / 0.28) + 1) * 0.175), run: (a) => a.go(0, 40, 1.1) };
S["kerb"] = { secs: 6, floor: (x, z) => (z > 2.5 && z < 5.5 ? 0 : 0.14), run: (a) => a.go(0, 40, 1.35) };
const chair = () => ({ x: 0, y: 0, z: 1.6, face: Math.PI, cushionH: 0.46, kind: "chair", entry: { x: 0, z: 0.7 } });
S["sit down, get up"] = { secs: 14, run: (a, t) => { if (t < 0.5) a.stay(); else if (!a._sat) { a._sat = 1; a._spot = chair(); CBZ.moves.sit(a, a._spot, {}); } else if (t > 7.5 && !a._up) { a._up = 1; CBZ.moves.stand(a, { exit: { x: 0, z: 0.2 } }); } else if (t > 11.5) a.go(0, -30, 1.35); } };
S["kneel, get up"] = { secs: 7, run: (a, t) => { if (t > 1 && !a._k) { a._k = 1; CBZ.moves.kneel(a, {}); } if (t > 4 && !a._u) { a._u = 1; CBZ.moves.stand(a, {}); } if (t < 1 || t > 5.5) a.stay(); } };
S["talk with the hands"] = { secs: 9, talking: [1.5, 6], run: (a, t) => { a.char.pose = T(t, 1, 6) ? "talk" : null; a.stay(); } };
S["talk, then walk off"] = { secs: 7, run: (a, t) => { a.char.pose = T(t, 1, 3.5) ? "talk" : null; if (t < 3.5) a.stay(); else a.go(0, 40, 1.35); } };
S["walk and talk"] = { secs: 7, run: (a, t) => { a.char.pose = T(t, 1.5, 5) ? "talkWalk" : null; a.go(0, 60, 1.3); } };
S["on the phone, walking"] = { secs: 8, run: (a, t) => { a.char.pose = T(t, 1.5, 6) ? "phoneWalk" : null; a.go(0, 60, 1.3); } };
S["phone out, phone away"] = { secs: 7, run: (a, t) => { a.char.pose = T(t, 1, 5) ? "phone" : null; a.stay(); } };
S["films it"] = { secs: 6, run: (a, t) => { a.char.pose = T(t, 1, 4) ? "film" : null; a.stay(); } };
S["arms folded, walks off"] = { secs: 7, run: (a, t) => { a.char.pose = T(t, 1, 4) ? "foldarms" : null; if (t < 4) a.stay(); else a.go(0, 40, 1.35); } };
S["arms folded, leaned on"] = { secs: 6, run: (a, t) => { a.char.pose = t > 1 ? "foldarms" : null; a.stay(); if (T(t, 2.5, 4.5) && Math.round(t / DT) % 8 < 2) a.pos.z += 1.5 * DT; } };
S["smokes"] = { secs: 8, run: (a, t) => { a.char.pose = T(t, 1, 6) ? "smoke" : null; a.stay(); } };
S["a bag in the hand"] = { secs: 9, run: (a, t) => { if (t > 1 && !a._bag) { a._bag = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.4), new THREE.MeshBasicMaterial()); if (!CBZ.carry(a.char, a._bag, { side: "l", how: "hang", hold: { kg: 5, grip: [0, 0.17, 0], r: 0.012, box: [0.12, 0.3, 0.4] } })) a._bagErr = "not taken"; } if (t > 7 && !a._off) { a._off = 1; CBZ.carry.drop(a.char, a._bag); } if (t < 2) a.stay(); else a.go(0, 40, 1.35); } };
S["flinches at a shot"] = { secs: 6, run: (a, t) => { if (t > 1 && !a._c) { a._c = 1; a.poseCower = 1.4; } if (a.poseCower > 0) a.poseCower -= DT; a.stay(); } };
S["flinches twice"] = { secs: 6, run: (a, t) => { if ((t > 1 && !a._c) || (t > 2.3 && a._c === 1)) { a._c = (a._c || 0) + 1; a.poseCower = 1.0; } if (a.poseCower > 0) a.poseCower -= DT; a.stay(); } };
S["walks, shot, runs"] = { secs: 7, run: (a, t) => { if (t > 2 && !a._c) { a._c = 1; a.poseCower = 0.8; } if (a.poseCower > 0) a.poseCower -= DT; a.state = t < 2.8 ? "walk" : "flee"; if (t < 2) a.go(0, 40, 1.35); else if (t < 2.8) a.stay(); else a.go(0, -60, 5.2); } };
S["hands up, down again"] = { secs: 8, run: (a, t) => { const up = T(t, 1, 4.5); a.poseHandsUp = up; a.surrender = up; a.char.handsUp = up; a.stay(); } };
S["hands up, runs"] = { secs: 7, run: (a, t) => { const up = T(t, 1, 3.5); a.poseHandsUp = up; a.surrender = up; a.char.handsUp = up; a.state = t > 3.5 ? "flee" : "idle"; if (t < 3.5) a.stay(); else a.go(0, -60, 5.2); } };
S["covers his head"] = { secs: 7, run: (a, t) => { a.char.pose = T(t, 1, 4) ? "coverHead" : null; a.stay(); } };
S["shoved, stays up"] = { secs: 5, run: (a, t) => { if (t > 1 && !a._h) { a._h = 1; CBZ.body.hit(a, { dir: { x: 0, z: 1 }, force: 3 }); } a.stay(); } };
S["shoved from the side"] = { secs: 5, run: (a, t) => { if (t > 1 && !a._h) { a._h = 1; CBZ.body.hit(a, { dir: { x: 1, z: 0.2 }, force: 5 }); } a.stay(); } };
S["knocked down, gets up"] = { secs: 12, run: (a, t) => { if (t > 1 && !a._h) { a._h = 1; CBZ.body.hit(a, { dir: { x: 0.2, z: 1 }, force: 5, knockdown: 1.3 }); } if (CBZ.body.busy(a)) return; if (t > 8) a.go(0, 60, 1.35); else a.stay(); } };
S["knocked over backwards"] = { secs: 12, run: (a, t) => { if (t > 1 && !a._h) { a._h = 1; CBZ.body.hit(a, { dir: { x: 0.1, z: -1 }, force: 6, knockdown: 1.3 }); } if (CBZ.body.busy(a)) return; a.stay(); } };
S["dances"] = { secs: 8, run: (a, t) => { a.char.pose = T(t, 1, 6) ? "dance" : null; a.stay(); } };

const rows = [], who = [["m", {}], ["f", { build: "f", physique: "slim" }]];
for (const name in S) {
  if (ONLY && !name.includes(ONLY)) continue; const sc = S[name], R = { name, jump: 0, fast: 0, bump: 0, slide: 0, sink: 0, still: 0, two: 0, at: {} };
  for (const [tag, body] of who) {
    const a = walker({ floor: sc.floor, body }), ch = a.char, N = nodes(ch); let prev = null, vel = null, cy = null, cv = 0, foot = null, slide = 0, quiet = 0, moved = 0;
    for (let i = 0; i < 40; i++) frame(() => a.stay());                           // (he settles first)
    const F = Math.round(sc.secs / DT);
    for (let f = 0; f < F; f++) {
      const t = f * DT, x0 = a.pos.x, z0 = a.pos.z, y0 = a.group.rotation.y; WRITES = []; a._t = t; frame(() => sc.run(a, t)); const W = WRITES; WRITES = null;
      const now = N.map((o) => (o ? o.quaternion.clone() : null)), ang = [], d = []; let up = 0;
      if (prev) for (let j = 0; j < N.length; j++) { if (!now[j]) continue; _q.copy(prev[j]).invert().premultiply(now[j]); if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w); const s = Math.hypot(_q.x, _q.y, _q.z), an = 2 * Math.atan2(s, _q.w); const w = s > 1e-9 ? new THREE.Vector3(_q.x / s, _q.y / s, _q.z / s).multiplyScalar(an) : new THREE.Vector3(); d[j] = w; ang[j] = an * DEG; if (UPPER.includes(j)) up = Math.max(up, ang[j]); }
      if (prev && vel) for (let j = 0; j < N.length; j++) if (d[j]) { const jm = d[j].clone().sub(vel[j]).length() * DEG, note = () => tag + " " + t.toFixed(2) + "s " + JOINTS[j] + " " + ang[j].toFixed(0) + " deg" + (CBZ.gait && ch._ab ? " (" + ch._ab + "/" + ch._aa + ")" : "") + " by " + [...new Set(W.filter((q) => q.j === j && q.a > 1).map((q) => q.who + " " + q.a.toFixed(0)))].slice(-4).join(" < "); if (jm > R.jump) { R.jump = jm; R.at.jump = note(); } if (ang[j] > R.fast) { R.fast = ang[j]; R.at.fast = note(); } if (V && jm > 9) (R.list = R.list || []).push("jump " + jm.toFixed(0) + ": " + note()); }
      { ch.body.updateWorldMatrix(true, false); const y = _w.set(0, 1.5, 0).applyMatrix4(ch.body.matrixWorld).y; if (cy != null) { const b = Math.abs(y - cy - cv) * 100; if (f > 1 && b > R.bump) { R.bump = b; R.at.bump = tag + " " + t.toFixed(2) + "s " + ((y - cy) * 100).toFixed(1) + " cm in a frame"; } cv = y - cy; } cy = y; }
      // two owners, one joint, opposite ways
      for (let j = 0; j < N.length; j++) { const w = W.filter((q) => q.j === j && q.a > 3 && q.who !== "?" && !/^takeOut /.test(q.who) && !(/reactions\.js/.test(q.who) && W.some((z) => z.j === j && /^takeOut /.test(z.who)))), by = [...new Set(w.map((q) => q.who.split(" ")[1].split(":")[0]))]; if (by.length > 1) { const p = w[0], e = w[w.length - 1], back = 2 * Math.acos(Math.min(1, Math.abs(p.from.dot(e.to)))) * DEG; if (back < Math.max(p.a, e.a) * 0.5) { R.two++; R.at.two = tag + " " + t.toFixed(2) + "s " + JOINTS[j] + ": " + w.map((q) => q.who + " " + q.a.toFixed(0)).slice(0, 5).join(", "); } } }
      if (a._hide) { prev = null; vel = null; foot = null; cy = null; continue; }
      const vx = Math.hypot(a.pos.x - x0, a.pos.z - z0) / DT, onFeet = !(CBZ.body && CBZ.body.busy && CBZ.body.busy(a)) && !ch.sitting && !ch.lying && Math.abs(a.group.rotation.x) < 0.1;
      const so = soles(ch); if (foot && onFeet) for (let k = 0; k < 2; k++) { const g = so[k].map((p, i) => p.y - (sc.floor ? sc.floor(p.x, p.z) : 0)), g0 = foot[k].map((p) => p.y - (sc.floor ? sc.floor(p.x, p.z) : 0)); const lo = Math.min(...g); if (!sc.floor && -lo * 100 > R.sink) { R.sink = -lo * 100; R.at.sink = tag + " " + t.toFixed(2) + "s " + (k ? "right" : "left"); } if (lo < 0.012 && Math.min(...g0) < 0.012) { let s = Infinity; for (let i = 0; i < 3; i++) if (g[i] < lo + 0.012) s = Math.min(s, Math.hypot(so[k][i].x - foot[k][i].x, so[k][i].z - foot[k][i].z)); if (s < Infinity && s > 0.0008) { slide += s; if (V && s > 0.008) (R.list = R.list || []).push("slide " + (s * 100).toFixed(1) + " cm in a frame: " + tag + " " + t.toFixed(2) + "s " + (k ? "right" : "left")); if (s * 100 > (R.worstSlide || 0)) { R.worstSlide = s * 100; R.at.slide = tag + " " + t.toFixed(2) + "s " + (k ? "right" : "left") + " " + (s * 100).toFixed(1) + " cm in a frame"; } } } }
      const lively = (vx > 0.5) || (sc.talking && T(t, ...sc.talking)) || Math.abs(a.group.rotation.y - y0) > 0.02; if (lively && up < 0.05) { quiet += DT; if (quiet > R.still) { R.still = quiet; R.at.still = tag + " until " + t.toFixed(2) + "s"; } } else quiet = 0;
      prev = now; vel = d.length ? Array.from({ length: N.length }, (_, j) => d[j] || new THREE.Vector3()) : null; foot = onFeet ? so : null;
    }
    R.slide = Math.max(R.slide, slide * 100 / sc.secs); if (a._bagErr) R.err = a._bagErr;
    if (!Number.isFinite(R.jump)) R.err = "not a number";
  }
  rows.push(R);
}
const score = (r) => r.jump / 12 + Math.max(0, r.fast - 12) / 12 + r.bump / 2 + r.slide / 2 + r.sink / 3 + r.still / 0.5 + r.two / 10; rows.sort((a, b) => score(b) - score(a));
const p = (x, n) => String(typeof x === "number" ? x.toFixed(1) : x).padStart(n);
console.log("scene                       jump   fast   bump  slide   sink  still    two");
for (const r of rows) { console.log(r.name.padEnd(26), p(r.jump, 5), p(r.fast, 6), p(r.bump, 6), p(r.slide, 6), p(r.sink, 6), p(r.still, 6), String(r.two).padStart(6), r.err ? "  " + r.err : ""); if (V || ONLY) { for (const k in r.at) console.log("     " + k + ": " + r.at[k]); for (const l of (r.list || []).slice(0, 40)) console.log("       " + l); } }
const uniq = [...new Set(v.errors.map((e) => String(e).split("\n")[0]))]; if (uniq.length) console.log("errors: " + uniq.slice(0, 6).join(" | "));
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(rows.map(({ list, ...r }) => r), null, 1));
