/* layout3d3-phone — what the two layout waves cost on a phone, place by
   place, and what the phone lane's trims took back.

   THE NUMBERS are not in this file. They are in layout3d3-phone.numbers.json
   beside it, written by tools/phone-numbers.mjs from tools/speed.mjs runs on
   the phone profile (tools/phone-places.js says where each place is). The
   file has three slots: before the layout waves (b0), main as this wave
   found it (m), and this build (me). Until the measuring run has filled
   `me`, the AFTER panels say "not measured" and the focus says so.

   Every place page is the place as a player there sees it, from where the
   numbers were taken (the camera speed.mjs stood at), with the numbers drawn
   over it: the BEFORE shot carries two bars (before the waves, main), the
   AFTER shot a third (this build). Two play pages check in the running game
   that the trims took nothing away: a downtown lift whose landing doors are
   now one instanced mesh a kind still opens at the landing it is ridden to,
   and a gang-held block still wears its tag. The island pages switch the
   game into the island's own mode, so they come last. */
import fs from "node:fs";
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

let NUM = { places: {}, boot: {}, runs: {} };
try { NUM = JSON.parse(fs.readFileSync(new URL("./layout3d3-phone.numbers.json", import.meta.url), "utf8")); } catch (e) { /* no numbers yet: the pages say so */ }
const P = NUM.places || {};

// the panel over the picture: one bar per build, five rows
const PANEL = String.raw`
function __phonePanel(side, D) {
  var el = document.getElementById("__phonePanel");
  if (!el) { el = document.createElement("div"); el.id = "__phonePanel"; document.body.appendChild(el); }
  el.style.cssText = "position:fixed;right:14px;bottom:14px;width:560px;padding:12px 18px 10px;border-radius:14px;background:rgba(8,12,18,.86);color:#f4f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;z-index:2147483646;visibility:visible;pointer-events:none;text-shadow:none";
  var who = [["Before the layout waves", "#8d99a6"], ["Main, both waves in", "#e08a4c"], ["Now, this wave and the trims", "#3fc483"]];
  var n = side === "before" ? 2 : 3;
  var rows = [["Draw calls a frame", "calls", ""], ["Triangles a frame", "tris", "k"], ["Time a frame (test Mac, phone settings)", "ms", " ms"], ["Memory in use", "live", " MB"], ["Worst frame while it builds", "arr", " ms"]];
  var h = "<div style='font-size:20px;font-weight:800;margin-bottom:6px'>What this place costs a phone</div>";
  h += "<div style='display:flex;gap:12px;font-size:13px;margin-bottom:4px'>";
  for (var k = 0; k < n; k++) h += "<span><span style='display:inline-block;width:12px;height:12px;border-radius:3px;background:" + who[k][1] + ";margin-right:5px;vertical-align:-1px'></span>" + who[k][0] + "</span>";
  h += "</div>";
  for (var q = 0; q < rows.length; q++) {
    var key = rows[q][1], mx = 0;
    for (var i = 0; i < n; i++) if (D[i] && D[i][key] > mx) mx = D[i][key];
    h += "<div style='margin-top:4px;font-size:15px;font-weight:700'>" + rows[q][0] + "</div>";
    for (var j = 0; j < n; j++) {
      var v = D[j] ? D[j][key] : null, w = v == null || !mx ? 0 : Math.max(2, Math.round(380 * v / mx));
      var t = v == null ? "not measured" : (key === "tris" ? (v >= 1000 ? (v / 1000).toFixed(2) + "M" : v + "k") : (key === "arr" && v >= 1000 ? (v / 1000).toFixed(1) + " s" : v + rows[q][2]));
      h += "<div style='display:flex;align-items:center;height:19px'><div style='width:" + w + "px;height:15px;border-radius:3px;background:" + who[j][1] + "'></div>"
        + "<span style='margin-left:8px;font-size:15px;font-weight:700'>" + t + "</span></div>";
    }
  }
  el.innerHTML = h;
}
`;
const bars = (key) => {
  const p = P[key] || {}, one = (v) => v ? { calls: v.calls, tris: v.tris, ms: v.ms, live: v.live, arr: v.arr } : null;
  return JSON.stringify([one(p.b0), one(p.m), one(p.me)]);
};
const sec = (ms) => ms == null ? "?" : ms >= 1000 ? (ms / 1000).toFixed(1) + " s" : Math.round(ms) + " ms";
const froze = (v) => v && v.arr > 2500 ? `; arriving froze ${sec(v.arr)}` : "";
const lift = (v) => v && v.probe && v.probe.lift && v.probe.lift.built ? `; the frame that raised the lift ${v.probe.lift.frameMs} ms against ${v.probe.lift.medianMs} ms round it` : "";
function focusOf(key) {
  const p = P[key] || {}, m = p.m, me = p.me;
  if (!m) return "Not measured on main: the measuring run did not reach this place.";
  const was = p.b0 ? ` (before the layout waves: ${p.b0.calls} calls, ${p.b0.ms} ms)` : "";
  const before = `BEFORE: on main a phone draws ${m.calls} calls here, ${m.ms} ms a frame${was}${froze(m)}${lift(m)}.`;
  const after = me ? ` AFTER: ${me.calls} calls, ${me.ms} ms a frame${froze(me)}${lift(me)}.` : " AFTER: not measured yet (the phone measuring run fills it in before the report).";
  return before + after;
}
// a place's camera: where speed.mjs stood to take its numbers
function camOf(key) {
  const p = P[key] || {}, sp = (p.me && p.me.spot) || (p.m && p.m.spot);
  if (!sp) return null;
  const c = sp.cam || { x: sp.x, y: sp.y + 1.7, z: sp.z, lx: sp.x + 1, ly: sp.y + 1.6, lz: sp.z };
  return `return { pos: [${c.x}, ${c.y}, ${c.z}], look: [${c.lx}, ${c.ly}, ${c.lz}], fov: 62, stand: [${sp.x}, ${sp.y}, ${sp.z}], steps: 120, settleMs: 4000 };`;
}
// an island page: the game is switched into the island's own mode first (as
// lib/layout3d-isles-stage.mjs does), then the camera stands where the
// measuring run stood (the street before the building nearest the island's
// middle, or the ground floor of the nearest shop)
const ISLAND = (want, shop) => `return (async () => {
const want = "${want}";
const standing = () => CBZ.game.state === "playing" && CBZ.game.mode === want && (want === "archipelago" ? !!(CBZ.archipelago && CBZ.archipelago.state().built && CBZ.archipelago.state().active && CBZ.island) : !!(CBZ.surv && CBZ.surv.arena && CBZ.island));
if (!standing()) {
  if (window.__l3d && window.__l3d.realRender) CBZ.renderer.render = window.__l3d.realRender;
  const t0 = Date.now();
  while (!standing() && Date.now() - t0 < 300000) {
    if (CBZ.game.mode !== want) CBZ.setMode(want);
    if (CBZ.game.state !== "playing" && CBZ.startRun) CBZ.startRun();
    else for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30);
    await new Promise((r) => setTimeout(r, 400));
  }
  try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
  for (let k = 0; k < 30; k++) { for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); }
  if (CBZ.dayPhase) CBZ.dayPhase(0.42);
  // the mode's own screens came up with it: off the picture, as the stage does
  const cv = CBZ.renderer.domElement;
  for (const el of Array.from(document.body.children)) { if (el === cv || (el.contains && el.contains(cv)) || el.id === "__l3dOverlay" || el.id === "__phonePanel") continue; el.style.visibility = "hidden"; }
}
if (want === "survival" && CBZ.disasters && CBZ.disasters.start) { try { if (CBZ.disasters.state() !== "idle" || CBZ.disasters.timeLeft() < 6) CBZ.disasters.start(); } catch (_) {} }
const I = CBZ.island; if (!I || !I.buildings || !I.buildings.length) return null;
const fr = (b) => { const yaw = b.rotY || 0, si = Math.round(Math.sin(yaw)), co = Math.round(Math.cos(yaw)), ld = b.ld || b.d, hi = ld / 2;
  return { D: 2 * hi, gy: b.gy || 0, at: (dp, lat) => [b.ox + (lat || 0) * co + (-hi + dp) * si, b.oz + (lat || 0) * (-si) + (-hi + dp) * co] }; };
const near = (L) => L.slice().sort((a, c) => Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(c.ox - I.cx, c.oz - I.cz))[0];
${shop
  ? `const shops = I.buildings.filter((b) => b.kind === "shop" || b.use === "shop" || /shop|store|market/i.test(b.name || ""));
const b = shops.length ? near(shops) : null; if (!b) return null;
const F = fr(b), p = F.at(0.8, 0.6), q = F.at(F.D - 1, 0.2);
return { pos: [p[0], F.gy + 0.08 + 1.7, p[1]], look: [q[0], F.gy + 0.08 + 1.2, q[1]], fov: 68, stand: [p[0], F.gy + 0.1, p[1]], steps: 40, settleMs: 2000 };`
  : `const b = near(I.buildings), F = fr(b), p = F.at(-9, 0), q = F.at(-9, 120);
return { pos: [p[0], F.gy + 1.7, p[1]], look: [q[0], F.gy + 1.6, q[1]], fov: 62, stand: [p[0], F.gy + 0.1, p[1]], steps: 60, settleMs: 2500 };`}
})();`;

const PLACES = [
  { id: "phone-downtown", key: "city/downtown", label: "Downtown at street level, on a phone" },
  { id: "phone-federal", key: "city/federal", label: "The federal floors (the Bureau, a desk floor), on a phone" },
  { id: "phone-terrace", key: "city/terrace", label: "A terrace street with yards, on a phone" },
  { id: "phone-carpark", key: "city/carpark", label: "Kingsport's biggest car park, on a phone" },
  { id: "phone-freight", key: "city/freight", label: "Kingsport freight yard, on a phone" },
  { id: "phone-metroroofs", key: "city/metroroofs", label: "Metro roofs, from a roof, on a phone" },
  { id: "phone-mainstreet", key: "city/mainstreet", label: "A town's Main Street (Brandt Crossing), on a phone" },
  { id: "phone-towerlift", key: "city/towerlift", kind: "play", label: "A town tower as somebody walks up to it, on a phone" },
];
const ISLANDS = [
  { id: "phone-island", key: "survival/island", want: "survival", label: "Disaster Island's town street, on a phone" },
  { id: "phone-islandshop", key: "survival/islandshop", want: "survival", shop: true, label: "Disaster Island: inside a shop, on a phone" },
  { id: "phone-isles", key: "archipelago/isles", want: "archipelago", label: "The Isles: Port Royal's street, on a phone" },
  { id: "phone-islesshop", key: "archipelago/islesshop", want: "archipelago", shop: true, label: "The Isles: inside a shop, on a phone" },
];

const subjects = [];
for (const p of PLACES) {
  const cam = camOf(p.key);
  if (!cam) continue;
  subjects.push({ id: p.id, kind: p.kind || "layout", label: p.label, focus: focusOf(p.key), view: PANEL + `__phonePanel(side, ${bars(p.key)});\n` + cam });
}

/* THE TRIMS, CHECKED IN PLAY. Both pages run on both builds: the picture and
   the note must read the same on main and now (a trim changes what a frame
   costs, never what it shows). */
const PLAY = (id) => `const ST = window.__phonePlay || (window.__phonePlay = {});
const M = ST[${JSON.stringify(id)}] || (ST[${JSON.stringify(id)}] = { pass: 0 });
M.pass++;
const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
const errOf = (e) => String((e && e.message) || e).slice(0, 160);
const plain = (o) => { try { return JSON.parse(JSON.stringify(o)); } catch (e) { return { unserializable: errOf(e) }; } };
const done = (v) => Object.assign(v, { note: M.note || null, data: M.r ? plain(M.r) : null });
const hidePanel = () => { const el = document.getElementById("__phonePanel"); if (el) el.style.visibility = "hidden"; };
// the middle of the downtown grid (the junctions' mean): both builds have it
const mid = () => { const I = (CBZ.city.arena && CBZ.city.arena.intersections) || []; let x = 0, z = 0; for (const i of I) { x += i.x; z += i.z; } return I.length ? { x: x / I.length, z: z / I.length } : { x: 0, z: -700 }; };
`;
subjects.push({
  id: "phone-lift-ride", kind: "play", label: "A downtown lift called, ridden four floors up, its doors open there",
  focus: "The trim: a lift's landing doors, call buttons and hall lanterns were four meshes a storey (about 150 draws for one tall tower in view); they are now one instanced mesh of each kind per lift. Checked in play on both builds: the lift is called at the ground floor, ridden four landings up, and its doors open there as before.",
  view: PLAY("lift") + `hidePanel();
const P = CBZ.player;
if (M.pass === 1) { const c = mid(); return { pos: [c.x + 30, 40, c.z + 30], look: [c.x, 0, c.z], stand: [c.x, 0.3, c.z], steps: 150, settleMs: 2000, again: true }; }
if (M.pass === 2) {
  const r = {};
  try {
    const c = mid(), els = CBZ.cityElevators ? CBZ.cityElevators() : [];
    let el = null, bd = 1e9;
    for (const e of els) {
      if (!e.stops || e.stops.length < 6 || !e.b || !e.b.group || !e.b.group.parent) continue;
      const s0 = e.stops[0], d = Math.hypot(s0.pad.x - c.x, s0.pad.z - c.z);
      if (d < 600 && d < bd) { bd = d; el = e; }
    }
    r.lifts = els.length;
    if (el) {
      let pools = 0; el.b.group.traverse((o) => { if (o.isInstancedMesh && /^lift-(leafs|buttons|lanterns)$/.test(o.name)) pools++; });
      r.building = el.b.name || "?"; r.landings = el.stops.length; r.instancedPools = pools;
      const s0 = el.stops[0], k = Math.min(4, el.stops.length - 2), sk = el.stops[k];
      P.pos.set(s0.pad.x, s0.floor + 0.05, s0.pad.z); if (P.vel) P.vel.set(0, 0, 0); step(8);
      r.called = CBZ.cityLiftCall ? !!CBZ.cityLiftCall() : false;
      let n = 0; while (n < 400 && !(s0.rig.open > 0.95)) { step(1); n++; }
      r.groundOpened = s0.rig.open > 0.95;
      const q = s0.pt(0, s0.door * 0.5); P.pos.set(q.x, s0.floor + 0.05, q.z); step(12);
      r.rideAsked = CBZ.cityLiftGoTo ? !!CBZ.cityLiftGoTo(k) : false;
      let m = 0; while (m < 1500 && !(Math.abs(P.pos.y - sk.floor) < 0.6 && sk.rig.open > 0.95)) { step(1); m++; }
      r.landing = k; r.rideSeconds = +(m / 30).toFixed(1);
      r.arrived = Math.abs(P.pos.y - sk.floor) < 0.6; r.doorsOpen = sk.rig.open > 0.95;
      // where the open leaf is drawn: by its own mesh (main) or by its instance (now)
      const L = sk.rig.leaves[0];
      r.leafMoved = +Math.hypot(L.m.position.x - L.baseX, L.m.position.z - L.baseZ).toFixed(2);
      if (L.im) { const mm = new THREE.Matrix4(); L.im.getMatrixAt(L.ii, mm); const v = new THREE.Vector3().setFromMatrixPosition(mm); r.leafDrawnMoved = +Math.hypot(v.x - L.baseX, v.z - L.baseZ).toFixed(2); }
      const o = sk.pt(0, sk.door + 3.2), i = sk.pt(0, sk.door * 0.4);
      M.cam = { pos: [o.x, sk.floor + 1.6, o.z], look: [i.x, sk.floor + 1.3, i.z] };
    }
  } catch (e) { r.err = errOf(e); }
  M.r = r;
  M.note = r.err ? "The check failed: " + r.err
    : !r.building ? "No tall lift standing downtown."
    : "The " + r.building + "'s lift (" + r.landings + " landings, " + (r.instancedPools ? r.instancedPools + " instanced meshes for its doors, buttons and lanterns" : "a mesh for every door, button and lantern") + "): called " + (r.groundOpened ? "and opened" : "but did not open") + " at the ground; ridden to landing " + r.landing + " in " + r.rideSeconds + " s, " + (r.arrived ? "arrived" : "did not arrive") + ", doors " + (r.doorsOpen ? "open" : "shut") + (r.leafDrawnMoved != null ? " (the drawn door moved " + r.leafDrawnMoved + " m)" : "") + ".";
}
if (!M.cam) { const c = mid(); return done({ pos: [c.x + 30, 40, c.z + 30], look: [c.x, 0, c.z], fov: 60 }); }
return done({ pos: M.cam.pos, look: M.cam.look, fov: 64, near: 0.05, showPlayer: true });`,
});
subjects.push({
  id: "phone-gang-tag", kind: "play", label: "A gang's tag on the block it holds, downtown",
  focus: "The trim: finding the wall spot for a gang's tag hit-tested every mesh near the wall, and the first refresh downtown froze the game for 6 to 19 s on a phone; it now tests only the facade's own triangles, one new wall a refresh. Checked in play on both builds: standing before the gang-held block nearest the middle of downtown, its tag is on the wall.",
  view: PLAY("tag") + `hidePanel();
const A = CBZ.city.arena;
if (M.pass === 1) {
  const c = mid();
  const held = (A.lots || []).filter((l) => l && l.building && l.building.gang && l.building.door && !l.demolished)
    .sort((a, b) => Math.hypot(a.cx - c.x, a.cz - c.z) - Math.hypot(b.cx - c.x, b.cz - c.z));
  const f = held.length && CBZ.cityLotFront ? CBZ.cityLotFront(held[0]) : null;
  M.front = f ? { x: f.x, z: f.z, ox: f.ox, oz: f.oz, lot: [Math.round(held[0].cx), Math.round(held[0].cz)], gang: held[0].building.gang } : null;
  if (!f) return { pos: [c.x + 30, 40, c.z + 30], look: [c.x, 0, c.z], stand: [c.x, 0.3, c.z], steps: 30, again: true };
  return { pos: [f.x + f.ox * 12, 1.7, f.z + f.oz * 12], look: [f.x, 2.2, f.z], stand: [f.x + f.ox * 12, 0.3, f.z + f.oz * 12], steps: 240, settleMs: 1500, again: true };
}
if (M.pass === 2) {
  const r = {}, f = M.front;
  try {
    step(60);
    const tags = CBZ.cityTurfTags ? CBZ.cityTurfTags() : [];
    r.tagsNear = tags.length; r.front = f;
    if (f) {
      let best = null, bd = 1e9;
      for (const t of tags) { const d = Math.hypot(t.x - f.x, t.z - f.z); if (d < bd) { bd = d; best = t; } }
      r.onThisWall = !!(best && bd < 8); r.tag = best ? { gang: best.gang, x: +best.x.toFixed(2), y: +best.y.toFixed(2), z: +best.z.toFixed(2), off: +bd.toFixed(2) } : null;
    }
  } catch (e) { r.err = errOf(e); }
  M.r = r;
  M.note = r.err ? "The check failed: " + r.err
    : !f ? "No gang holds a block downtown."
    : (r.onThisWall ? "The tag is on this block's wall" : "No tag on this block's wall") + "; tags on walls round the player: " + r.tagsNear + ".";
}
const f = M.front;
if (!f) { const c = mid(); return done({ pos: [c.x + 30, 40, c.z + 30], look: [c.x, 0, c.z], fov: 60 }); }
return done({ pos: [f.x + f.ox * 12, 1.7, f.z + f.oz * 12], look: [f.x, 2.2, f.z], fov: 60 });`,
});

for (const p of ISLANDS) {
  if (!P[p.key] || !P[p.key].m) continue;
  subjects.push({ id: p.id, kind: "layout", label: p.label, focus: focusOf(p.key), view: PANEL + `__phonePanel(side, ${bars(p.key)});\n` + ISLAND(p.want, p.shop) });
}

export default layout3dPreset({
  id: "layout3d3-phone",
  title: "The phone",
  description: "What both layout waves cost on the phone, place by place, and the trims that took it back.",
  subjects,
});
