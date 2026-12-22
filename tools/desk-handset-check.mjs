#!/usr/bin/env node
/* tools/desk-handset-check.mjs: IS THE RECEIVER IN HIS HAND?

   Page run 2026-12-22: the President on the telephone, the receiver in the air
   beside his face, both hands at his sides. Plain node, no browser: the real
   rig, hands, arm solve and touch (tools/lib/verbs-vm.mjs), the real
   city/desk_handset.js, a cradle where the desk has it. For a man, a woman and
   a heavy man, in the chair and standing on either side of the desk:
     grip     from the lift to the cradle his hand's own grip centre is on the
              receiver (< 2.5 cm), the arm not stretched
     ear      the ear cup at his ear (< 3.5 cm), the mouth cup by his mouth
     turned   he turns round with it: still so
     head     on its way it never goes through his head
     back     it ends exactly where it lay, and his hand is free
     far      across the room it says no and nothing moves
     node tools/desk-handset-check.mjs [--png dir]   exit 0 = ok */
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
import { renderViews } from "./lib/soft-render.mjs";
const ROOT = new URL("../", import.meta.url), PNG = process.argv.includes("--png") ? process.argv[process.argv.indexOf("--png") + 1] : null; if (PNG) mkdirSync(PNG, { recursive: true });
const X = loadVerbsVM({ mode: "city" }), { CBZ, THREE: T, ctx } = X, DT = 1 / 60;
{ const f = X.frame; X.frame = (dt) => { if (CBZ.deskHandset) CBZ.deskHandset._rest(); f(dt); }; }      // (in the game that is the first thing of a frame, before he is posed)
CBZ.scene = new T.Scene();
for (const f of ["src/systems/verbs_pickup.js", "src/city/desk_handset.js"]) vm.runInContext(readFileSync(new URL(f, ROOT), "utf8"), ctx, { filename: f });
X.updaters.sort((a, b) => a.order - b.order);
const D = CBZ.deskHandset, H = CBZ.fpHands; let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const V = (x, y, z) => new T.Vector3(x, y, z), cm = (v) => (v * 100).toFixed(1) + " cm";
const box = (w, h, d, c) => new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshLambertMaterial({ color: c }));
function room(phone, yaw) {
  const root = new T.Group(), ph = new T.Group(), hs = new T.Group(); CBZ.scene.add(root);
  ph.position.copy(phone); ph.rotation.y = yaw; root.add(ph); const base = box(0.2, 0.05, 0.21, 0x2a2d33); base.position.y = 0.025; ph.add(base);
  const g = box(0.15, 0.02, 0.036, 0x15171a); hs.add(g); for (const s of [-1, 1]) { const c = box(0.05, 0.026, 0.05, 0x15171a); c.position.set(s * 0.082, -0.008, 0); hs.add(c); }
  const home = { parent: ph, x: -0.052, y: 0.071, z: 0, rx: 0.2, ry: Math.PI / 2 };
  hs.position.set(home.x, home.y, home.z); hs.rotation.set(home.rx, home.ry, 0); ph.add(hs);
  return { root, ph, hs, home };
}
const hand = (ch) => { const h = ch.parts.ra.userData.cap, c = H.contactOf("grip", V()); if (h.userData.side < 0) c.x = -c.x; h.updateMatrixWorld(true); return h.localToWorld(c); };
const arm = (ch) => { const a = ch.parts.ra, l = a.userData.low; ch.group.updateMatrixWorld(true); return a.getWorldPosition(V()).distanceTo(l.getWorldPosition(V())); };
const at = (R, x, y, z) => { R.hs.updateWorldMatrix(true, false); return R.hs.localToWorld(V(x, y, z)); };
const head = (ch, x, y, z) => { const s = (ch.profile && ch.profile.headSize) || 0.6; ch.group.updateMatrixWorld(true); return V(x * s, y * s, z * s).applyMatrix4(ch.neck.matrixWorld); };
const BODIES = [["a man", { build: "m" }], ["a woman", { build: "f" }], ["a heavy man", { build: "m", physique: "heavy" }]];
// where the desk has it, seen from the chair (1.12 m behind the desk's middle)
const OFF = readFileSync(new URL("src/city/president_office.js", ROOT), "utf8"), DL = /DESK_L = \{ phone: \{ x: ([\d.]+), z: ([\d.]+) \}/.exec(OFF), BACK = +/THRONE_BACK = ([\d.]+)/.exec(OFF)[1], YAW = +/YAW: (-?[\d.]+)/.exec(OFF)[1];
const PLACES = [["in his chair", { sit: 1, phone: [-DL[1], 0.766, BACK - DL[2]] }], ["standing at the chair's side", { phone: [-0.55, 0.76, 0.95] }], ["standing in front of the desk", { phone: [0.35, 0.76, 1.15] }], ["with the desk behind him", { phone: [0.3, 0.76, -0.95] }]];
for (const [who, cast] of BODIES) for (const [where, W] of PLACES) {
  X.clearActors(); CBZ.verbs.touches.length = 0; const a = X.actor(Object.assign({ x: 0, z: 0, yaw: 0 }, cast)), ch = a.char, P = CBZ.player;
  CBZ.scene.add(ch.group); CBZ.playerChar = ch; P.pos = a.pos; P._propSeat = W.sit ? {} : null; ch.sitting = !!W.sit; a.pos.y = W.sit ? 0.06 : 0; P.speed = 0;      // (the cushion lifts him)
  const R = room(V(...W.phone), Math.PI + YAW); for (let i = 0; i < 40; i++) X.frame(DT);
  const len = arm(ch), h0 = at(R, 0, 0, 0), tag = who + " " + where; let worst = 0, when = "", through = 9, stretch = 0, n = 0, phase = "", shots = [];
  const look = () => { const p = D.phase(); if (!p) return; stretch = Math.max(stretch, Math.abs(arm(ch) - len)); if (p === "reach") return; // (anywhere along the grip will do: how far the hand's grip centre is off the bar)
    const h = hand(ch), A = at(R, -0.05, 0, 0), B = at(R, 0.05, 0, 0), ab = B.clone().sub(A), t = Math.max(0, Math.min(1, h.clone().sub(A).dot(ab) / ab.lengthSq())), miss = A.addScaledVector(ab, t).distanceTo(h); if (miss > worst) { worst = miss; when = p + " " + n; } n++;
    for (const s of [-0.082, 0, 0.082]) { const c = at(R, s, 0, 0), q = head(ch, 0, 0.5, 0), hs = ((ch.profile && ch.profile.headSize) || 0.6); const k = ch.neck.getWorldScale(V()).x; through = Math.min(through, c.distanceTo(q) / (hs * k)); } };
  const snap = (name) => { if (!PNG || who !== "a man") return; const y = ch.group.position.y; renderViews(T, CBZ.scene, [{ yaw: 0 }, { yaw: 0.9 }, { yaw: 1.7 }, { yaw: Math.PI }], { w: 300, h: 420, focus: [y + 0.55, y + 1.95], span: 1.45, file: path.join(PNG, (where + " " + name).replace(/[^a-z0-9]+/gi, "-") + ".png") }); };
  let ear = false, homeAgain = false; const took = D.take(R.hs, R.home, R.root, { free: () => true, onEar: () => { ear = true; }, onHome: () => { homeAgain = true; } });
  if (!took) { ok(false, tag + ": out of reach"); CBZ.scene.remove(R.root); continue; }
  for (let i = 0; i < 200 && !ear; i++) { X.frame(DT); look(); if (D.phase() === "up" && phase !== "up") { phase = "up"; snap("1 lift"); } }
  for (let i = 0; i < 20; i++) { X.frame(DT); look(); } snap("2 at the ear");
  const e = at(R, 0.082, -0.0215, 0).distanceTo(head(ch, -0.46, 0.47, -0.03)), m = at(R, -0.082, -0.0215, 0).distanceTo(head(ch, 0, 0.15, 0.52)); const early = worst;
  ok(ear && worst < 0.025 && n > 20, tag + ": in his hand all the way up (worst " + cm(worst) + ", " + when + ")"); ok(e < 0.035 && m < 0.12, tag + ": the ear cup " + cm(e) + " from his ear, the mouth cup " + cm(m) + " from his lips"); ok(through > 0.42, tag + ": never through his head (nearest " + through.toFixed(2) + " head widths from its middle)");
  if (!W.sit) { for (let i = 0; i < 60; i++) { ch.group.rotation.y += 0.05; X.frame(DT); look(); } ok(worst < 0.025, tag + ": he turns round with it, still in his hand (" + cm(worst) + ")"); ch.group.rotation.y -= 3.0; for (let i = 0; i < 5; i++) X.frame(DT); }
  D.back(); for (let i = 0; i < 200 && !homeAgain; i++) { X.frame(DT); look(); if (i === 30) snap("3 back"); } for (let i = 0; i < 40; i++) X.frame(DT);
  ok(homeAgain && at(R, 0, 0, 0).distanceTo(h0) < 1e-6 && worst < 0.025, tag + ": back in the cradle, by hand (worst " + cm(worst) + ")"); ok(stretch < 1e-4 && !CBZ.verbs.handBusy(P, "r"), tag + ": the arm whole, the hand free"); CBZ.scene.remove(R.root); CBZ.scene.remove(ch.group);
}
{ X.clearActors(); const a = X.actor({ x: 0, z: 0, yaw: 0 }); CBZ.playerChar = a.char; CBZ.player.pos = a.pos; CBZ.player._propSeat = null; const R = room(V(0, 0.76, 3.2), 0); for (let i = 0; i < 10; i++) X.frame(DT); ok(!D.take(R.hs, R.home, R.root, { free: () => true }) && !D.phase() && R.hs.parent === R.ph, "three metres off: no, and the receiver stays where it is"); }
if (X.errors.length) { console.log(X.errors.slice(0, 3).join("\n")); fails++; }
console.log(fails ? "DESK-HANDSET: FAIL " + fails : "DESK-HANDSET: OK"); process.exit(fails ? 1 : 0);
