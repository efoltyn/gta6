#!/usr/bin/env node
/* tools/npc-trace.mjs — WHAT ARE THE NPCs CALLING, AND WHERE DOES IT GLITCH?

   Owner (2026-12-21): "Glitchy animations that get triggered, find those by
   running basically designing your own tests, running around the game doing
   things, and then when NPCs trigger weird... you don't even really need to
   watch visibly as much as you just watch debug of what is being called."

   Plays a list of scenes in one warm world (tools/cityhost.mjs), steps the sim
   itself, and reads every person within 60 m of the player on every tick:
   the branch animChar ran (ch._ab, ch._aa), the held pose, the state, every
   joint, the root. Nobody looks at a picture. What it reports:

     flip       a branch, pose or state went A -> B -> A inside 0.7 s
     pop        a joint turned more than 1.1 rad in one tick (30 a second) (no fall started)
     slide      the root travelled while the legs stood, sat or lay
     treadmill  the legs walked while the root stayed put
     backwards  walked backwards faster than 1.4 m/s
     spin       the whole body turned faster than 14 rad/s
     jump       the root moved more than 1.2 m in one tick
     frozen     moved without animChar running (a statue sliding)
     height     the feet were more than 0.4 m off the ground while walking

   Each is grouped by (kind, what), with how many people and the WRITERS: the
   functions whose flag writes came just before it, read from the call stack,
   and for pops the frame updater that moved the joint.

     node tools/cityhost.mjs --params "frontier=1&profile=1" &     (one world;
                 profile=1 names the updaters, then pauses once: press Resume)
     node tools/npc-trace.mjs --out DIR [--scenes calm,bump] [--secs 20]      */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 && argv[i + 1] != null ? argv[i + 1] : d; };
const OUT = opt("out", "/tmp/npc-trace"), SECS = +opt("secs", 20), TAG = opt("tag", "city");
/* --boot "frontier=1" starts its own world on the real GPU (about half a minute); without it, a running tools/cityhost.mjs is used. */
/* --node runs it in the whole real city in plain node (tools/lib/city-node.mjs: no browser, no pixels, ten minutes to boot, ONE at a time on this Mac):
     node --max-old-space-size=4096 tools/npc-trace.mjs --node --out DIR [--frontier] [--scenes bump,fists] [--secs 20] */
let rig = null, ev;
if (argv.includes("--node")) {
  const { loadGame, startRun } = await import("./lib/city-node.mjs"), W = loadGame({ frontier: argv.includes("--frontier"), search: "seed=90210", device: "desktop" }); console.log = W.print;
  await startRun(W); await W.play(30); W.CBZ.renderer.render = () => {}; for (const k of ["MouseEvent", "KeyboardEvent"]) if (!globalThis[k]) globalThis[k] = class { constructor(t, o) { this.type = t; Object.assign(this, o); } preventDefault() {} stopPropagation() {} };
  ev = async (expr) => { const v = (0, eval)("(function(){ " + (expr.includes("return ") ? expr : "return (" + expr + ")") + " })()"); return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); };
} else if (opt("boot", null) != null) {
  const { launch, sleep } = await import("./lib/cdp.mjs");
  rig = await launch({ rafBudget: 0, gpu: "real", window: "960,600" });
  // the updaters keep their file:line only when Debug was on at load
  await rig.send("Page.addScriptToEvaluateOnNewDocument", { source: "try{localStorage.setItem('CBZ_SETTINGS_V1',JSON.stringify({debug:true}))}catch(e){}" });
  await rig.open("index.html", "seed=90210&cfg_PAUSE_ON_HIDDEN=0&" + opt("boot", ""));
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 240000, 400);
  if (opt("origin", "")) await rig.evl(`(CBZ.setCityOrigin && CBZ.setCityOrigin("${opt("origin")}"), 1)`);
  await rig.evl("document.getElementById('playBtn').click(), 1");
  await rig.wait("CBZ.game && CBZ.game.state==='playing' && CBZ.city && CBZ.city.arena", 300000, 800);
  await sleep(3000);
  await rig.evl("(CBZ.debugView && CBZ.debugView.set(false), window.requestAnimationFrame = () => 0, 1)");
  ev = async (expr) => { const v = await rig.evl(`JSON.stringify((function(){ try { return { v: (function(){ ${expr.includes("return ") ? expr : "return (" + expr + ")"} })() }; } catch (e) { return { err: String(e && e.stack || e) }; } })())`); const j = JSON.parse(v); if (j.err) throw new Error(j.err.slice(0, 600)); return j.v; };
} else {
  const host = JSON.parse(await readFile(path.join(ROOT, "tools/.cityhost.json"), "utf8"));
  const API = `http://127.0.0.1:${host.port || 7801}`;
  ev = async (expr) => { const r = await fetch(API + "/eval", { method: "POST", body: JSON.stringify({ expr }) }); const j = await r.json(); if (j.err) throw new Error(String(j.err).slice(0, 600)); return j.v; };
}

const INPAGE = String(function () {
  const CBZ = window.CBZ, DT = 1 / 30, R2 = 60 * 60;
  if (window.__NT && window.__NT.off) window.__NT.off();
  const T = window.__NT = { scene: "", t: 0, ev: [], cost: 0 };
  const recs = new Map(), wrap = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  const JN = ["la", "ra", "ll", "rl"], NAMES = ["arm L", "arm R", "leg L", "leg R", "forearm L", "forearm R", "shin L", "shin R", "neck", "torso", "model"];
  function joints(ch, out) {
    const P = ch.parts || {}, L = ch.low || {};
    let k = 0;
    for (const o of [P.la, P.ra, P.ll, P.rl, L.la, L.ra, L.ll, L.rl, ch.neck, ch.body, ch.model]) { const r = o && o.rotation; out[k++] = r ? r.x : 0; out[k++] = r ? r.y : 0; out[k++] = r ? r.z : 0; }
    return out;
  }
  // angle between two XYZ Euler triples, so a 180 degree Euler flip is not called a pop
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e1 = new THREE.Euler();
  const ang = (a, b, i) => { if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) return 0;
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) < 0.5) return 0;
    q1.setFromEuler(e1.set(a[i], a[i + 1], a[i + 2])); q2.setFromEuler(e1.set(b[i], b[i + 1], b[i + 2])); return q1.angleTo(q2); };
  // ---- who wrote the flags the pose branches read
  const KEYS = { a: ["state", "surrender", "poseHandsUp", "poseCower", "poseAimBack", "raging", "ko", "_holstered"], c: ["handsUp", "surrender", "pose", "aimingPose", "carryPose", "crouch", "sitting", "lying", "koPose", "reachT", "punchT"] };
  const nv = (v) => typeof v === "number" ? v > 0 : (v == null || v === false ? null : v);
  function stack() {
    const out = [];
    for (const L of String(new Error().stack || "").split("\n")) { const m = L.match(/(src\/[^:?)\s]+\.js)(?:\?[^:)\s]*)?:(\d+)/); if (!m) continue; const f = (L.match(/at\s+(?:[\w$.]+\.)?([\w$<>]+)\s+\(/) || [])[1]; out.push((f ? f + " " : "") + m[1].replace(/^src\//, "") + ":" + m[2]); if (out.length > 2) break; }
    return out.join(" < ");
  }
  function trap(r, o, key, lab) {
    const d = o && Object.getOwnPropertyDescriptor(o, key);
    if (!o || (d && (d.get || !d.configurable || !d.writable))) return;
    let val = d ? d.value : undefined;
    Object.defineProperty(o, key, { configurable: true, enumerable: d ? d.enumerable : true, get: () => val, set: (v) => {
      if (nv(v) !== nv(val)) { r.w.push([T.t, lab, String(nv(val)), String(nv(v)), stack()]); if (r.w.length > 12) r.w.shift(); } val = v; } });
    r.traps.push([o, key, !d]);
  }
  function untrap(r) { for (const [o, k, absent] of r.traps) { const v = o[k]; delete o[k]; if (!(absent && v === undefined)) o[k] = v; } r.traps.length = 0; }
  T.off = () => { for (const r of recs.values()) untrap(r); recs.clear(); for (const u of wrapped) { u.fn = u.__nt; delete u.__nt; } wrapped.length = 0; };
  // ---- which updater moved a joint, for bodies that popped a moment ago
  const wrapped = [], hot = [];
  const A = new Float64Array(33), B = new Float64Array(33);
  function hook(u) {
    if (!u || u.__nt || typeof u.fn !== "function") return;
    const f = u.fn; u.__nt = f; wrapped.push(u);
    const name = String(u.source || "").replace(/^src\//, "") || ("order " + u.order);
    u.fn = function (dt) {
      if (!hot.length) return f(dt);
      for (const h of hot) joints(h.ch, h.b);
      const r = f(dt);
      for (const h of hot) { joints(h.ch, B); for (let j = 0; j < 11; j++) { const d = ang(h.b, B, j * 3); if (d > 0.5) h.by.push([T.t, NAMES[j], name, +d.toFixed(2)]); } if (h.by.length > 40) h.by.splice(0, 20); }
      return r;
    };
  }
  const who = (a, tag) => tag === "YOU" ? "YOU" : tag || a.kind || a.role || a.job || (a.gang ? "gang" : "") || "ped";
  function put(r, kind, what, extra) {
    const w = r.w.filter((e) => T.t - e[0] < 0.75).slice(-4).map((e) => `${e[1]} ${e[2]}>${e[3]} by ${e[4]}`);
    T.ev.push(Object.assign({ scene: T.scene, t: +T.t.toFixed(2), kind, what, who: who(r.a, r.tag), id: r.id, st: String(r.a.state || ""), writers: w }, extra || {}));
  }
  // where the gait has his feet, from under him: ahead, aside, up (m)
  function gaitOf(ch, g) { const G = ch._gv; if (!G) return null; const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y), f = (F) => { const x = F.x - g.position.x, z = F.z - g.position.z; return [+(x * s + z * c).toFixed(2), +(x * c - z * s).toFixed(2), +(F.y - g.position.y).toFixed(2), F.sw ? (F.idle ? "idle " : "swing ") + F.u.toFixed(2) : "planted"]; }; return { w: +G.w.toFixed(2), init: !!G.init, moving: !!G.moving, carried: !!G.carried, v: +G.v.toFixed(2), drop: +(G.drop || 0).toFixed(2), l: f(G.feet[0]), r: f(G.feet[1]) }; }
  let nid = 0;
  function see(a, ch, tag, P) {
    if (!a || !ch || !ch.group || !a.pos) return;
    let r = recs.get(ch);
    const g = ch.group, dx = g.position.x - P.x, dz = g.position.z - P.z;
    if (a.culled || g.visible === false || !g.parent || dx * dx + dz * dz > R2) { if (r) r.live = false; return; }
    if (r && r.a !== a) { untrap(r); recs.delete(ch); r = null; }
    if (!r) { r = { a, ch, tag, id: ++nid, w: [], traps: [], j: new Float64Array(33), b: new Float64Array(33), by: [], h: {}, live: false, slide: 0, tread: 0, back: 0, froz: 0, hgt: 0, last: {} }; recs.set(ch, r);
      for (const k of KEYS.a) trap(r, a, k, k); for (const k of KEYS.c) trap(r, ch, k, "ch." + k); }
    // only what the lens could see: the game skips the pose of a body behind it on purpose
    const ce = CBZ.camera.matrixWorld.elements, vx = g.position.x - ce[12], vz = g.position.z - ce[14], vd = Math.hypot(vx, vz) || 1;
    if (vd > 3 && (vx * -ce[8] + vz * -ce[10]) / vd / (Math.hypot(ce[8], ce[10]) || 1) < 0.35) { r.live = false; return; }
    const phys = a._phys, fall = !!(a.dead || a.ko > 0 || a.ragdoll || (phys && (phys.down > 0 || phys.air || phys.heldBy)) || (a._bf && a._bf.on) || (CBZ.ragdollPoints && CBZ.ragdollPoints(a)));
    const ab = ch._ab || "?", aa = ch._aa || "?", pose = String(ch.pose || ""), y = g.rotation.y, x = g.position.x, z = g.position.z, gy = g.position.y;
    const incar = !!(a.inCar || a.driving || a._seat || a._cbzSeat || (tag === "YOU" && CBZ.player.driving));
    const once = (k, gap) => { if (T.t - (r.last[k] || -99) < gap) return false; r.last[k] = T.t; return true; };
    if (r.live) {
      // flips
      for (const [k, v] of [["body", ab], ["arms", aa], ["pose", pose], ["state", String(a.state || "")]]) {
        const h = r.h[k] || (r.h[k] = []);
        if (!h.length || h[h.length - 1][1] !== v) { h.push([T.t, v]); if (h.length > 4) h.shift(); const n = h.length;
          if (n > 2 && h[n - 3][1] === v && T.t - h[n - 2][0] < 0.7 && !fall) put(r, "flip", `${k}: ${v || "none"} > ${h[n - 2][1] || "none"} > ${v || "none"}`, { gap: +(T.t - h[n - 2][0]).toFixed(2) }); }
      }
      joints(ch, A);
      const mv = Math.hypot(x - r.x, z - r.z), v = mv / DT;
      if (!fall && !r.fall) {
        for (let j = 0; j < 11; j++) { const d = ang(r.j, A, j * 3); if (d > 1.1 && once("pop" + j, 0.25)) {
          const by = r.by.filter((e) => T.t - e[0] < 0.02 && e[1] === NAMES[j]); put(r, "pop", `${NAMES[j]} in ${r.ab}/${r.aa} > ${ab}/${aa}${pose ? " pose " + pose : ""}`, Object.assign({ rad: +d.toFixed(2), by: by.map((e) => e[2]) }, j === 2 || j === 3 || j === 6 || j === 7 ? { gait: gaitOf(ch, g), was: [...r.j.slice(j * 3, j * 3 + 3)].map((q) => +q.toFixed(2)), is: [...A.slice(j * 3, j * 3 + 3)].map((q) => +q.toFixed(2)), moved: +mv.toFixed(3) } : null)); r.hotT = T.t; } }
        if (!incar) {
          if (mv > 1.2 && once("jump", 1)) put(r, "jump", `${ab} ${mv > 5 ? "far" : "near"}`, { m: +mv.toFixed(2) });
          const yr = Math.abs(wrap(y - r.y)) / DT; if (yr > 14 && once("spin", 0.5)) put(r, "spin", `${ab}/${aa}`, { rate: +yr.toFixed(1) });
          const still = ab === "sitting" || ab === "lying" || ab === "kneeling" || (ab === "locomotion" && (ch._abSpd || 0) <= 0.2);
          r.slide = still && v > 0.5 && mv < 1 ? r.slide + DT : 0; if (r.slide > 0.4 && once("slide", 3)) put(r, "slide", `${ab}${pose ? " pose " + pose : ""}`, { mps: +v.toFixed(2) });
          r.tread = ab === "locomotion" && (ch._abSpd || 0) > 0.8 && v < 0.08 ? r.tread + DT : 0; if (r.tread > 0.8 && once("tread", 4)) put(r, "treadmill", `legs at ${Math.round(ch._abSpd)} m/s, going nowhere`, { spd: +(ch._abSpd || 0).toFixed(2) });
          const fwd = (x - r.x) * Math.sin(y) + (z - r.z) * Math.cos(y);
          r.back = v > 1.4 && fwd / DT < -1.2 && mv < 1 ? r.back + DT : 0; if (r.back > 0.4 && once("back", 3)) put(r, "backwards", `${ab}/${aa}`, { mps: +v.toFixed(2) });
          const ran = ch._animAt != null && ch._animAt !== r.at; r.froz = !ran && v > 0.4 ? r.froz + DT : 0; if (r.froz > 0.3 && once("froz", 3)) put(r, "frozen", `last branch ${ab}`, { mps: +v.toFixed(2) });
          if (ab === "locomotion" && CBZ.floorAt) { let f = null; try { f = (CBZ.groundAt || CBZ.floorAt)(x, z, gy + 0.6); }      // (groundAt knows the storeys: floorAt called everybody upstairs a man in the air)
            catch (e) {} const off = f == null ? 0 : gy - f; r.hgt = Math.abs(off) > 0.4 && Math.abs(off) < 6 ? r.hgt + DT : 0; if (r.hgt > 0.5 && once("hgt", 4)) put(r, "height", off > 0 ? "floating" : "sunk", { off: +off.toFixed(2) }); }
        }
      }
      r.j.set(A);
    } else { joints(ch, r.j); r.h = {}; r.slide = r.tread = r.back = r.froz = r.hgt = 0; }
    r.live = true; r.x = x; r.z = z; r.y = y; r.ab = ab; r.aa = aa; r.fall = fall; r.at = ch._animAt; r.seen = (r.seen || 0) + DT;
  }
  T.step = function (n, tick) {
    for (const u of (CBZ.updaters || [])) hook(u); for (const u of (CBZ.always || [])) hook(u);
    for (let i = 0; i < n; i++) {
      if (tick) try { tick(T.t); } catch (e) { T.err = String(e && e.stack || e).slice(0, 300); }
      hot.length = 0; for (const r of recs.values()) if (r.live && T.t - (r.hotT || -99) < 6 && hot.length < 6) hot.push(r);
      CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(DT); T.t += DT;
      const P = CBZ.player.pos; if (CBZ.playerChar) see(CBZ.player, CBZ.playerChar, "YOU", P);
      for (const a of (CBZ.cityPeds || [])) if (a && a.char) see(a, a.char, null, P);
      for (const a of (CBZ.cityCops || [])) if (a && a.char) see(a, a.char, "cop", P);
    }
  };
  // ---- the player's hands: what a person at the keyboard would do
  const every = (t, n, at) => Math.round(t * 30) % Math.max(1, Math.round(n / 2)) === Math.round((at || 0) / 2);   // n, at in 60ths
  const key = (k, on) => { CBZ.keys[k] = !!on; };
  const near = (f) => { let b = null, bd = 1e9; const P = CBZ.player.pos; for (const a of CBZ.cityPeds || []) { if (!a || a.dead || a.culled || a.inCar || !a.pos || (f && !f(a))) continue; const d = Math.hypot(a.pos.x - P.x, a.pos.z - P.z); if (d < bd) { bd = d; b = a; } } return b; };
  const mouse = (down) => { const el = (CBZ.renderer && CBZ.renderer.domElement) || document.body; el.dispatchEvent(new MouseEvent(down ? "mousedown" : "mouseup", { bubbles: true, button: 0 })); };
  T.face = (a) => { const P = CBZ.player.pos; if (a) CBZ.cam.yaw = Math.atan2(-(a.pos.x - P.x), -(a.pos.z - P.z)); };
  T.crowd = () => { let b = null, bn = -1; const L = (CBZ.cityPeds || []).filter((a) => a && !a.dead && !a.inCar && a.pos && !a._parked); for (const a of L) { let n = 0; for (const c of L) if (Math.hypot(a.pos.x - c.pos.x, a.pos.z - c.pos.z) < 30) n++; if (n > bn) { bn = n; b = a; } } if (b) { const P = CBZ.player.pos; P.x = b.pos.x + 3; P.z = b.pos.z + 3; try { P.y = CBZ.floorAt(P.x, P.z, b.pos.y + 1); } catch (e) {} } return bn; };
  const gun = () => { try { CBZ.unlockWeapon && CBZ.unlockWeapon("pistol", { select: true }); } catch (e) {} CBZ.game.cityHolstered = false; };
  const calm = () => { CBZ.game.cityHolstered = true; for (const k of ["w", "a", "s", "d", "shift"]) key(k, false); mouse(false); CBZ.game.wanted = 0; CBZ.player.hp = CBZ.player.maxHp || 100; };
  const shopNear = () => { const P = CBZ.player.pos; let b = null, bd = 1e9; for (const s of (CBZ.city && CBZ.city.arena && CBZ.city.arena.lots) || []) { if (!s || !s.building || !s.building.shop && !s.kind) continue; const d = Math.hypot(s.cx - P.x, s.cz - P.z); if (d < bd && CBZ.cityTillTrade && CBZ.cityTillTrade(s.kind)) { bd = d; b = s; } } return b; };
  T.scenes = {
    calm: { go: calm },
    walk: { go: calm, tick: (t) => { key("w", true); if (every(t, 240, 0)) CBZ.cam.yaw += 1.57; } },
    bump: { go: calm, tick: (t) => { key("w", true); key("shift", ((t | 0) % 6) > 2); if (every(t, 12, 0)) T.face(near((a) => Math.hypot(a.pos.x - CBZ.player.pos.x, a.pos.z - CBZ.player.pos.z) > 1.2)); } },
    aim: { go: () => { calm(); gun(); }, tick: (t) => { const p = near(); if (every(t, 6, 0)) T.face(p); const d = p ? Math.hypot(p.pos.x - CBZ.player.pos.x, p.pos.z - CBZ.player.pos.z) : 0; key("w", d > 4); CBZ.game.cityHolstered = ((t | 0) % 10) > 6; } },
    shots: { go: () => { calm(); gun(); }, tick: (t) => { CBZ.game.cityHolstered = false; if (every(t, 120, 0) && CBZ.cityCrime) CBZ.cityCrime(55, { x: CBZ.player.pos.x, z: CBZ.player.pos.z, type: "shots-fired" }); } },      // (what a pulled trigger calls: systems/fpsmode.js)
    fists: { go: calm, tick: (t) => { const p = near(); if (every(t, 6, 0)) T.face(p); const d = p ? Math.hypot(p.pos.x - CBZ.player.pos.x, p.pos.z - CBZ.player.pos.z) : 9; key("w", d > 1.3); if (d < 1.9 && every(t, 40, 0)) { if (CBZ.citySwingOn) CBZ.citySwingOn(p); else if (CBZ.punch) CBZ.punch(p); } } },      // (CBZ.punch is the prison's: the street is told nothing of it)
    blast: { go: calm, tick: (t) => { if (every(t, 360, 30) && CBZ.cityExplosion) { const p = near((a) => Math.hypot(a.pos.x - CBZ.player.pos.x, a.pos.z - CBZ.player.pos.z) > 14); if (p) CBZ.cityExplosion(p.pos.x + 3, p.pos.z, {}); } CBZ.player.hp = CBZ.player.maxHp || 100; } },
    cops: { go: () => { calm(); CBZ.game.wanted = 3; }, tick: (t) => { CBZ.game.wanted = Math.max(CBZ.game.wanted, 3); CBZ.player.hp = CBZ.player.maxHp || 100; if (every(t, 300, 0)) CBZ.cam.yaw += 2; key("w", ((t | 0) % 8) > 3); } },
    rob: { go: () => { calm(); gun(); const s = shopNear(); if (s) { T.shop = s; const v = (s.building && s.building.shop && s.building.shop.vendor) || null; const P = CBZ.player.pos; P.x = v && v.pos ? v.pos.x + 2 : s.cx; P.z = v && v.pos ? v.pos.z : s.cz; try { P.y = CBZ.floorAt(P.x, P.z, 2); } catch (e) {} } }, tick: (t) => { if (every(t, 600, 60) && T.shop && CBZ.cityRacket) T.robbed = CBZ.cityRacket.rob(T.shop); CBZ.player.hp = CBZ.player.maxHp || 100; } },
    extort: { go: () => { T.scenes.rob.go(); }, tick: (t) => { if (every(t, 600, 60) && T.shop && CBZ.cityRacket) T.robbed = CBZ.cityRacket.extort(T.shop); CBZ.player.hp = CBZ.player.maxHp || 100; } },
  };
  T.run = function (name, secs, first) { const s = T.scenes[name]; if (first) { T.scene = name; for (const r of recs.values()) untrap(r); recs.clear(); T.crowd(); T.step(60, null); s.go && s.go(); T.t = 0; T.step(30, null); T.ev = []; T.t = 0; T.err = null; } T.step(Math.round(secs * 30), s.tick || null); let n = 0, ps = 0; for (const r of recs.values()) { n++; ps += r.seen || 0; } return { n, personSecs: Math.round(ps), events: T.ev.length, err: T.err || null }; };
});

await mkdir(OUT, { recursive: true });
await ev(`CBZ.loopHold = true; (${INPAGE})(); return Object.keys(window.__NT.scenes);`);
const names = opt("scenes", "") ? opt("scenes", "").split(",") : await ev("return Object.keys(window.__NT.scenes)");
const all = [], cover = [];
for (const n of names) {
  const t0 = Date.now(); let r = null;
  try { for (let s = 0; s < SECS; s += 0.5) r = await ev(`return __NT.run(${JSON.stringify(n)}, 0.5, ${s === 0})`); }
  catch (e) { console.log(`${n}: STOPPED ${e.message}`); }
  const evs = (await ev("return __NT.ev")) || [];
  all.push(...evs); cover.push({ scene: n, ...(r || {}), wall: Math.round((Date.now() - t0) / 1000) });
  await report();
  console.log(`${n.padEnd(7)} ${r ? `${r.n} people, ${r.personSecs} person-seconds, ${r.events} events` : "no result"}${r && r.err ? "  SCENE ERROR " + r.err.split("\n")[0] : ""}  (${Math.round((Date.now() - t0) / 1000)} s)`);
}
await ev("window.__NT.off(); return 1");
const kinds = await report();
console.log(`\n${kinds} kinds of glitch -> ${path.join(OUT, TAG + ".md")}`);

if (rig) { try { await rig.close(); } catch (e) {} process.exit(0); }

// written after every scene, so a run cut short still leaves its findings
async function report() {
// ---- group
const G = new Map();
for (const e of all) { const k = e.kind + " | " + e.what; let g = G.get(k); if (!g) G.set(k, g = { kind: e.kind, what: e.what, n: 0, people: new Set(), scenes: new Set(), who: new Map(), wr: new Map(), by: new Map(), max: 0 });
  g.n++; g.people.add(e.scene + e.id); g.scenes.add(e.scene); g.who.set(e.who, (g.who.get(e.who) || 0) + 1); for (const w of e.writers) g.wr.set(w, (g.wr.get(w) || 0) + 1); for (const b of e.by || []) g.by.set(b, (g.by.get(b) || 0) + 1); g.max = Math.max(g.max, e.rad || e.mps || e.m || e.rate || Math.abs(e.off || 0) || 0); }
const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
const rows = [...G.values()].sort((a, b) => b.people.size - a.people.size || b.n - a.n);
const ps = cover.reduce((a, c) => a + (c.personSecs || 0), 0);
let md = `# NPC call trace: ${TAG}\n\n${ps} person-seconds over ${cover.length} scenes, ${all.length} events (${(all.length / Math.max(1, ps) * 60).toFixed(1)} per person-minute). Commit ${opt("commit", "")}.\n\n| scene | people | person-seconds | events | error |\n|---|---|---|---|---|\n`;
for (const c of cover) md += `| ${c.scene} | ${c.n || 0} | ${c.personSecs || 0} | ${c.events || 0} | ${c.err ? c.err.split("\n")[0] : ""} |\n`;
const kinds = {}; for (const e of all) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
md += `\nBy kind: ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ")}\n`;
for (const g of rows.slice(0, 60)) { md += `\n## ${g.kind}: ${g.what}\n${g.n} times, ${g.people.size} people, worst ${g.max.toFixed(2)}, scenes ${[...g.scenes].join(", ")}, who ${top(g.who, 4).map(([k, v]) => `${k} ${v}`).join(", ")}\n`;
  for (const [b, n] of top(g.by, 3)) md += `- moved by ${b} (${n})\n`; for (const [w, n] of top(g.wr, 4)) md += `- ${w} (${n})\n`; }
await writeFile(path.join(OUT, TAG + ".json"), JSON.stringify({ cover, events: all }));
await writeFile(path.join(OUT, TAG + ".md"), md);
return rows.length;
}
