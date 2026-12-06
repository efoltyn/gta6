/* layout3d3-phone — what the two layout waves cost on a phone, place by
   place, and what the phone lane's trims took back. GENERATED from the
   measurement runs (tools/speed.mjs --device phone --places
   tools/phone-places.js on the tree before the first wave, on main, and on
   this branch): every page is a place, seen from where the numbers were
   taken, with the numbers drawn over it. The BEFORE shot carries two bars
   (before the waves, main now), the AFTER shot a third (after the trims).
   The island pages switch the game into the island's own mode (as
   lib/layout3d-isles-stage.mjs does), so they come last. */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const PANEL = "\nfunction __phonePanel(side, D) {\n  var el = document.getElementById(\"__phonePanel\");\n  if (!el) { el = document.createElement(\"div\"); el.id = \"__phonePanel\"; document.body.appendChild(el); }\n  el.style.cssText = \"position:fixed;right:14px;bottom:14px;width:560px;padding:12px 18px 10px;border-radius:14px;background:rgba(8,12,18,.86);color:#f4f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;z-index:2147483646;visibility:visible;pointer-events:none;text-shadow:none\";\n  var who = [[\"Before the layout waves\", \"#8d99a6\"], [\"Main now (both waves)\", \"#e08a4c\"], [\"After the phone trims\", \"#3fc483\"]];\n  var n = side === \"before\" ? 2 : 3;\n  var rows = [[\"Draw calls a frame\", \"calls\", \"\"], [\"Triangles a frame\", \"tris\", \"k\"], [\"Time a frame (test Mac)\", \"ms\", \" ms\"], [\"Memory in use\", \"mb\", \" MB\"], [\"Worst frame while it builds\", \"arr\", \" ms\"]];\n  var h = \"<div style='font-size:20px;font-weight:800;margin-bottom:6px'>What this place costs a phone</div>\";\n  h += \"<div style='display:flex;gap:12px;font-size:14px;margin-bottom:4px'>\";\n  for (var k = 0; k < n; k++) h += \"<span><span style='display:inline-block;width:12px;height:12px;border-radius:3px;background:\" + who[k][1] + \";margin-right:5px;vertical-align:-1px'></span>\" + who[k][0] + \"</span>\";\n  h += \"</div>\";\n  for (var q = 0; q < rows.length; q++) {\n    var key = rows[q][1], mx = 0;\n    for (var i = 0; i < n; i++) if (D.d[i] && D.d[i][key] > mx) mx = D.d[i][key];\n    h += \"<div style='margin-top:4px;font-size:16px;font-weight:700'>\" + rows[q][0] + \"</div>\";\n    for (var j = 0; j < n; j++) {\n      var v = D.d[j] ? D.d[j][key] : null, w = v == null || !mx ? 0 : Math.max(2, Math.round(380 * v / mx));\n      var t = v == null ? \"not measured\" : (key === \"tris\" ? (v >= 1000 ? (v / 1000).toFixed(2) + \"M\" : v + \"k\") : (key === \"arr\" && v >= 1000 ? (v / 1000).toFixed(1) + \" s\" : v + rows[q][2]));\n      h += \"<div style='display:flex;align-items:center;height:19px'><div style='width:\" + w + \"px;height:15px;border-radius:3px;background:\" + who[j][1] + \"'></div>\"\n        + \"<span style='margin-left:8px;font-size:16px;font-weight:700'>\" + t + \"</span></div>\";\n    }\n  }\n  el.innerHTML = h;\n}\n";

export default layout3dPreset({
  id: "layout3d3-phone",
  title: "The phone",
  description: "What both layout waves cost on the phone, place by place, and the trims that took it back.",
  subjects: [
  {
    "id": "phone-downtown",
    "kind": "layout",
    "label": "Downtown at street level, on a phone",
    "focus": "BEFORE: on main, 659 draw calls, 39.2 ms a frame; arriving froze 8.1 s. AFTER: 659 draw calls, 39.2 ms a frame; worst frame arriving 8.1 s.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":716,\"tris\":2977,\"ms\":40.3,\"mb\":null,\"arr\":24046},{\"calls\":659,\"tris\":2842,\"ms\":39.2,\"mb\":687,\"arr\":8109},{\"calls\":659,\"tris\":2842,\"ms\":39.2,\"mb\":687,\"arr\":8109}]});\nreturn { pos: [159.5, 1.7, -678], look: [159.5, 1.6, -838], fov: 62, stand: [159.5, 0.05, -678], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-federal",
    "kind": "layout",
    "label": "The federal floors (the Bureau, a desk floor), on a phone",
    "focus": "BEFORE: on main, 672 draw calls, 44.6 ms a frame. AFTER: 672 draw calls, 44.6 ms a frame.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":450,\"tris\":1930,\"ms\":27.8,\"mb\":null,\"arr\":1129},{\"calls\":672,\"tris\":2489,\"ms\":44.6,\"mb\":861,\"arr\":456},{\"calls\":672,\"tris\":2489,\"ms\":44.6,\"mb\":861,\"arr\":456}]});\nreturn { pos: [-2797, 9.7, -1363], look: [-2683, 9.6, -1363], fov: 62, stand: [-2797, 8.05, -1363], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-terrace",
    "kind": "layout",
    "label": "A terrace street with yards, on a phone",
    "focus": "BEFORE: on main, 504 draw calls, 34.2 ms a frame. AFTER: 504 draw calls, 34.2 ms a frame.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":513,\"tris\":1372,\"ms\":22.7,\"mb\":null,\"arr\":1901},{\"calls\":504,\"tris\":1409,\"ms\":34.2,\"mb\":959,\"arr\":544},{\"calls\":504,\"tris\":1409,\"ms\":34.2,\"mb\":959,\"arr\":544}]});\nreturn { pos: [980, 1.75, 3075], look: [980, 1.6500000000000001, 3215], fov: 62, stand: [980, 0.1, 3075], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-carpark",
    "kind": "layout",
    "label": "Kingsport's biggest car park, on a phone",
    "focus": "BEFORE: on main, 270 draw calls, 34.9 ms a frame. AFTER: 270 draw calls, 34.9 ms a frame.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":190,\"tris\":1052,\"ms\":22.6,\"mb\":null,\"arr\":195},{\"calls\":270,\"tris\":1097,\"ms\":34.9,\"mb\":945,\"arr\":167},{\"calls\":270,\"tris\":1097,\"ms\":34.9,\"mb\":945,\"arr\":167}]});\nreturn { pos: [-4115, 1.8599999999999999, 4106], look: [-4099, 1.3599999999999999, 4154], fov: 62, stand: [-4115, 0.21000000000000002, 4106], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-freight",
    "kind": "layout",
    "label": "Kingsport freight yard, on a phone",
    "focus": "BEFORE: on main, 289 draw calls, 30.7 ms a frame. AFTER: 289 draw calls, 30.7 ms a frame.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":199,\"tris\":1211,\"ms\":20.8,\"mb\":null,\"arr\":237},{\"calls\":289,\"tris\":1313,\"ms\":30.7,\"mb\":959,\"arr\":220},{\"calls\":289,\"tris\":1313,\"ms\":30.7,\"mb\":959,\"arr\":220}]});\nreturn { pos: [-1685, 8.095, 3725], look: [-1485, 1.095, 3689], fov: 62, stand: [-1685, 0.145, 3725], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-metroroofs",
    "kind": "layout",
    "label": "Metro roofs, from a roof, on a phone",
    "focus": "BEFORE: on main, 227 draw calls, 32.2 ms a frame; arriving froze 6.6 s. AFTER: 227 draw calls, 32.2 ms a frame; worst frame arriving 6.6 s.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":220,\"tris\":1129,\"ms\":31.5,\"mb\":null,\"arr\":1132},{\"calls\":227,\"tris\":966,\"ms\":32.2,\"mb\":1011,\"arr\":6644},{\"calls\":227,\"tris\":966,\"ms\":32.2,\"mb\":1011,\"arr\":6644}]});\nreturn { pos: [4364, 34.1, -1903], look: [4565, 18, -2125], fov: 62, stand: [4364, 32.449999999999996, -1903], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-mainstreet",
    "kind": "layout",
    "label": "A town's Main Street (Brandt Crossing), on a phone",
    "focus": "BEFORE: on main, 505 draw calls, 33.6 ms a frame. AFTER: 505 draw calls, 33.6 ms a frame.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":350,\"tris\":1383,\"ms\":23.3,\"mb\":null,\"arr\":1021},{\"calls\":505,\"tris\":1398,\"ms\":33.6,\"mb\":1040,\"arr\":655},{\"calls\":505,\"tris\":1398,\"ms\":33.6,\"mb\":1040,\"arr\":655}]});\nreturn { pos: [301.5, 2.1, -2219], look: [299, 3.2, -2330], fov: 62, stand: [301.5, 0.05, -2219], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-towerlift",
    "kind": "play",
    "label": "A town tower as somebody walks up to it, on a phone",
    "focus": "BEFORE: on main, 715 draw calls, 43.7 ms a frame; the lift's frame 71 ms. AFTER: 715 draw calls, 43.7 ms a frame; the lift's frame 71 ms.",
    "view": "__phonePanel(side, {\"d\":[null,{\"calls\":715,\"tris\":2516,\"ms\":43.7,\"mb\":1180,\"arr\":988},{\"calls\":715,\"tris\":2516,\"ms\":43.7,\"mb\":1180,\"arr\":988}]});\nreturn { pos: [159.6242188748085, 1.7, 1361.15], look: [159.6242188748085, 6, 1407.15], fov: 62, stand: [159.6242188748085, 0.05, 1361.15], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-island",
    "kind": "layout",
    "label": "Disaster Island's town street, on a phone",
    "focus": "BEFORE: on main, 168 draw calls, 8.8 ms a frame. AFTER: 168 draw calls, 8.8 ms a frame.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":125,\"tris\":669,\"ms\":7.5,\"mb\":null,\"arr\":579},{\"calls\":168,\"tris\":986,\"ms\":8.8,\"mb\":267,\"arr\":319},{\"calls\":168,\"tris\":986,\"ms\":8.8,\"mb\":267,\"arr\":319}]});\nconst want = \"survival\";\nconst standing = () => CBZ.game.state === \"playing\" && CBZ.game.mode === want && (want === \"archipelago\" ? !!(CBZ.archipelago && CBZ.archipelago.state().built && CBZ.archipelago.state().active && CBZ.island) : !!(CBZ.surv && CBZ.surv.arena && CBZ.island));\nif (!standing()) {\n  if (window.__l3d && window.__l3d.realRender) CBZ.renderer.render = window.__l3d.realRender;\n  const t0 = Date.now();\n  while (!standing() && Date.now() - t0 < 300000) {\n    if (CBZ.game.mode !== want) CBZ.setMode(want);\n    if (CBZ.game.state !== \"playing\" && CBZ.startRun) CBZ.startRun();\n    else for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30);\n    await new Promise((r) => setTimeout(r, 400));\n  }\n  try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}\n  for (let k = 0; k < 30; k++) { for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); }\n  if (CBZ.dayPhase) CBZ.dayPhase(0.42);\n}\nif (want === \"survival\" && CBZ.disasters && CBZ.disasters.start) { try { if (CBZ.disasters.state() !== \"idle\" || CBZ.disasters.timeLeft() < 6) CBZ.disasters.start(); } catch (_) {} }\nconst I = CBZ.island; if (!I || !I.buildings || !I.buildings.length) return null;\nconst fr = (b) => { const yaw = b.rotY || 0, si = Math.round(Math.sin(yaw)), co = Math.round(Math.cos(yaw)), ld = b.ld || b.d, hi = ld / 2;\n  return { D: 2 * hi, gy: b.gy || 0, at: (dp, lat) => [b.ox + (lat || 0) * co + (-hi + dp) * si, b.oz + (lat || 0) * (-si) + (-hi + dp) * co] }; };\nconst near = (L) => L.slice().sort((a, c) => Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(c.ox - I.cx, c.oz - I.cz))[0];\nconst b = near(I.buildings), F = fr(b), p = F.at(-9, 0), q = F.at(-9, 120);\nreturn { pos: [p[0], F.gy + 1.7, p[1]], look: [q[0], F.gy + 1.6, q[1]], fov: 62, stand: [p[0], F.gy + 0.1, p[1]], steps: 60, settleMs: 2500 };"
  },
  {
    "id": "phone-isles",
    "kind": "layout",
    "label": "The Isles: Port Royal's street, on a phone",
    "focus": "BEFORE: on main, 474 draw calls, 8.6 ms a frame. AFTER: 474 draw calls, 8.6 ms a frame.",
    "view": "__phonePanel(side, {\"d\":[{\"calls\":468,\"tris\":881,\"ms\":13.1,\"mb\":null,\"arr\":1447},{\"calls\":474,\"tris\":1179,\"ms\":8.6,\"mb\":392,\"arr\":473},{\"calls\":474,\"tris\":1179,\"ms\":8.6,\"mb\":392,\"arr\":473}]});\nconst want = \"archipelago\";\nconst standing = () => CBZ.game.state === \"playing\" && CBZ.game.mode === want && (want === \"archipelago\" ? !!(CBZ.archipelago && CBZ.archipelago.state().built && CBZ.archipelago.state().active && CBZ.island) : !!(CBZ.surv && CBZ.surv.arena && CBZ.island));\nif (!standing()) {\n  if (window.__l3d && window.__l3d.realRender) CBZ.renderer.render = window.__l3d.realRender;\n  const t0 = Date.now();\n  while (!standing() && Date.now() - t0 < 300000) {\n    if (CBZ.game.mode !== want) CBZ.setMode(want);\n    if (CBZ.game.state !== \"playing\" && CBZ.startRun) CBZ.startRun();\n    else for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30);\n    await new Promise((r) => setTimeout(r, 400));\n  }\n  try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}\n  for (let k = 0; k < 30; k++) { for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); }\n  if (CBZ.dayPhase) CBZ.dayPhase(0.42);\n}\nif (want === \"survival\" && CBZ.disasters && CBZ.disasters.start) { try { if (CBZ.disasters.state() !== \"idle\" || CBZ.disasters.timeLeft() < 6) CBZ.disasters.start(); } catch (_) {} }\nconst I = CBZ.island; if (!I || !I.buildings || !I.buildings.length) return null;\nconst fr = (b) => { const yaw = b.rotY || 0, si = Math.round(Math.sin(yaw)), co = Math.round(Math.cos(yaw)), ld = b.ld || b.d, hi = ld / 2;\n  return { D: 2 * hi, gy: b.gy || 0, at: (dp, lat) => [b.ox + (lat || 0) * co + (-hi + dp) * si, b.oz + (lat || 0) * (-si) + (-hi + dp) * co] }; };\nconst near = (L) => L.slice().sort((a, c) => Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(c.ox - I.cx, c.oz - I.cz))[0];\nconst b = near(I.buildings), F = fr(b), p = F.at(-9, 0), q = F.at(-9, 120);\nreturn { pos: [p[0], F.gy + 1.7, p[1]], look: [q[0], F.gy + 1.6, q[1]], fov: 62, stand: [p[0], F.gy + 0.1, p[1]], steps: 60, settleMs: 2500 };"
  }
].map((s) => Object.assign(s, { view: PANEL + s.view })),
});
