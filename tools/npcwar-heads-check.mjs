/* tools/npcwar-heads-check.mjs — HOW BIG ON THE GLASS IS A STAND-IN'S HEAD.
   The crowd's drawn body has no features on its face. A whole man wears his to
   19 m and the same simple head past it, so nobody nearer than that may be a
   stand-in, and none should be big enough to make out. Rides a battle for 45 s
   and measures it under each device's cap of whole bodies.
     node tools/npcwar-heads-check.mjs dunes 100 1000 <cap|0> "&af=usa&bf=irgc" [--check]
   --check fails on a stand-in head over 13 px (1080 line picture) or one inside 19 m. */
// the biggest head (pixels tall, 1080 line picture, 24 cm head) on any man in the lens's view who is NOT a whole body, frame by frame
import { boot, settle, G } from "./lib/npcwar-node.mjs";
const [map, a, b, cap, extra] = process.argv.slice(2);
const W = boot(`?map=${map}&red=${a}&blue=${b}&auto=1&probe=0&slowmo=0&killcam=0&cam=ride:a${extra || ""}`, { seed: 3, town: map === "city", boxes: map === "city" ? [{ minX: 9000, maxX: 9001, minZ: 9000, maxZ: 9001, y0: 0, y1: 2 }] : undefined });
if (W.err) throw W.err; await settle(); const B = W.B(), ground = G(W, "HOST.groundAt"), I = () => G(W, "MASS.I"), P = [], D = [], R = []; if (+cap) G(W, "MASS").caps.full = +cap;
let t = 0, seen = 0; for (; seen < 45 && t < 200; t += 1/30) { B.advance(1/30, 1/30); if (+cap) G(W, "MASS").caps.full = Math.min(+cap, G(W, "MASS").caps.full); const s = B.rideState(); if (!s.on || s.dark > 0.5) continue; seen += 1/30;
  const C = G(W, "STORE.cols"), n = G(W, "STORE.rows"), c = W.CBZ.camera, f = Math.tan(c.fov * Math.PI / 360), me = G(W, "RIDE.m && RIDE.m.row"), hx = Math.sin(s.yaw), hz = Math.cos(s.yaw), ii = I(); let best = 0, bd = 0, rigs = 0;
  for (let r = 0; r < n; r++) { if (C.life[r] !== 1 && C.life[r] !== 2) continue; if (C.tier[r] === 0) { rigs++; continue; } if (r === me) continue; const dx = C.x[r] - c.position.x, dz = C.z[r] - c.position.z, d = Math.hypot(dx, dz), z = dx * hx + dz * hz; if (z < 0.5 || Math.abs(dx * hz - dz * hx) > z * f * 16 / 9) continue; const px = 0.24 * 1080 / (2 * z * f); if (px <= best) continue; if (!ii.lineClear(c.position.x, c.position.y, c.position.z, C.x[r], ground(C.x[r], C.z[r]) + (C.post[r] === 2 || C.down[r] ? 0.3 : C.post[r] === 1 ? 1.1 : 1.6), C.z[r])) continue; best = px; bd = d; }
  P.push(best); D.push(bd); R.push(rigs); if (B.audit().over) break; }
const q = (A, f) => { const S = A.slice().sort((x, y) => x - y); return S[Math.min(S.length - 1, (S.length * f) | 0)] || 0; }, near = D.filter((x) => x > 0);
console.log(`${map} ${a} v ${b} cap ${cap || "own"}: whole bodies ${q(R, 0.5)} median ${q(R, 1)} most; biggest stand-in head in view ${q(P, 0.5).toFixed(1)} px median, ${q(P, 0.95).toFixed(1)} 95%, ${q(P, 1).toFixed(1)} worst; nearest stand-in ${q(near, 0).toFixed(0)} m at worst, ${q(near, 0.05).toFixed(0)} m 5%`);
if (process.argv.includes("--check")) { const bad = q(P, 1) > 13 || (near.length && q(near, 0) < 19); console.log(bad ? "npcwar-heads: FAIL" : "npcwar-heads: ok"); process.exit(bad ? 1 : 0); }
