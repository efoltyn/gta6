/* layout3d3-phone — what the two layout waves cost on a phone, place by
   place, and what the phone lane's trims took back. GENERATED from the
   measurement runs (tools/speed.mjs --device phone --places
   tools/phone-places.js on the tree before the first wave, on main, and on
   this branch): every page is a place, seen from where the numbers were
   taken, with the numbers drawn over it. The BEFORE shot carries two bars
   (before the waves, main now), the AFTER shot a third (after the trims). */
import { layout3dPreset } from "./lib/layout3d-stage.mjs";

const PANEL = "\nfunction __phonePanel(side, D) {\n  var el = document.getElementById(\"__phonePanel\");\n  if (!el) { el = document.createElement(\"div\"); el.id = \"__phonePanel\"; document.body.appendChild(el); }\n  el.style.cssText = \"position:fixed;right:14px;bottom:14px;width:560px;padding:12px 18px 10px;border-radius:14px;background:rgba(8,12,18,.86);color:#f4f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;z-index:2147483646;visibility:visible;pointer-events:none;text-shadow:none\";\n  var who = [[\"Before the layout waves\", \"#8d99a6\"], [\"Main now (both waves)\", \"#e08a4c\"], [\"After the phone trims\", \"#3fc483\"]];\n  var n = side === \"before\" ? 2 : 3;\n  var rows = [[\"Draw calls a frame\", \"calls\", \"\"], [\"Triangles a frame\", \"tris\", \"k\"], [\"CPU time a frame\", \"ms\", \" ms\"], [\"Memory (heap + GPU)\", \"mb\", \" MB\"]];\n  var h = \"<div style='font-size:20px;font-weight:800;margin-bottom:6px'>Phone cost here</div>\";\n  h += \"<div style='display:flex;gap:12px;font-size:14px;margin-bottom:6px'>\";\n  for (var k = 0; k < n; k++) h += \"<span><span style='display:inline-block;width:12px;height:12px;border-radius:3px;background:\" + who[k][1] + \";margin-right:5px;vertical-align:-1px'></span>\" + who[k][0] + \"</span>\";\n  h += \"</div>\";\n  for (var r = 0; r < rows.length; r++) {\n    var key = rows[r][1], mx = 0;\n    for (var i = 0; i < 3; i++) if (D.d[i] && D.d[i][key] > mx) mx = D.d[i][key];\n    h += \"<div style='margin-top:6px;font-size:17px;font-weight:700'>\" + rows[r][0] + \"</div>\";\n    for (var i2 = 0; i2 < n; i2++) {\n      var v = D.d[i2] ? D.d[i2][key] : null, w = v == null || !mx ? 0 : Math.max(2, Math.round(380 * v / mx));\n      h += \"<div style='display:flex;align-items:center;height:21px'><div style='width:\" + w + \"px;height:15px;border-radius:3px;background:\" + who[i2][1] + \"'></div>\"\n        + \"<span style='margin-left:8px;font-size:17px;font-weight:700'>\" + (v == null ? \"n/a\" : (key === \"tris\" ? (v >= 1000 ? (v / 1000).toFixed(2) + \"M\" : v + \"k\") : v + rows[r][2])) + \"</span></div>\";\n    }\n  }\n  el.innerHTML = h;\n}\n";

export default layout3dPreset({
  id: "layout3d3-phone",
  title: "The phone",
  description: "What both layout waves cost on the phone, place by place, and the trims that took it back.",
  subjects: [
  {
    "id": "phone-downtown",
    "kind": "layout",
    "label": "Downtown at street level, on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same street after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"Downtown at street level, on a phone\",\"d\":[{\"calls\":716,\"tris\":2977,\"ms\":55.6,\"gpu\":7.2,\"mb\":875},{\"calls\":678,\"tris\":2899,\"ms\":52.7,\"gpu\":6.9,\"mb\":968},{\"calls\":678,\"tris\":2899,\"ms\":52.7,\"gpu\":6.9,\"mb\":968}]});\nreturn { pos: [159.5, 1.7, -678], look: [159.5, 1.6, -838], fov: 62, stand: [159.5, 0.05, -678], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-federal",
    "kind": "layout",
    "label": "The federal floors (the Bureau, a desk floor), on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same floor after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"The federal floors (the Bureau, a desk floor), on a phone\",\"d\":[{\"calls\":450,\"tris\":1930,\"ms\":37.9,\"gpu\":5.3,\"mb\":978},{\"calls\":697,\"tris\":2496,\"ms\":62,\"gpu\":5.8,\"mb\":882},{\"calls\":697,\"tris\":2496,\"ms\":62,\"gpu\":5.8,\"mb\":882}]});\nreturn { pos: [-2797, 9.7, -1363], look: [-2683, 9.6, -1363], fov: 62, stand: [-2797, 8.05, -1363], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-terrace",
    "kind": "layout",
    "label": "A terrace street with yards, on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same street after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"A terrace street with yards, on a phone\",\"d\":[{\"calls\":513,\"tris\":1372,\"ms\":36.3,\"gpu\":4.8,\"mb\":986},{\"calls\":523,\"tris\":1419,\"ms\":54,\"gpu\":4.3,\"mb\":1140},{\"calls\":523,\"tris\":1419,\"ms\":54,\"gpu\":4.3,\"mb\":1140}]});\nreturn { pos: [980, 1.75, 3075], look: [980, 1.6500000000000001, 3215], fov: 62, stand: [980, 0.1, 3075], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-carpark",
    "kind": "layout",
    "label": "Kingsport's biggest car park, on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same car park after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"Kingsport's biggest car park, on a phone\",\"d\":[{\"calls\":190,\"tris\":1052,\"ms\":30.1,\"gpu\":3.3,\"mb\":834},{\"calls\":286,\"tris\":1107,\"ms\":47.7,\"gpu\":2.9,\"mb\":1028},{\"calls\":286,\"tris\":1107,\"ms\":47.7,\"gpu\":2.9,\"mb\":1028}]});\nreturn { pos: [-4115, 1.8599999999999999, 4106], look: [-4099, 1.3599999999999999, 4154], fov: 62, stand: [-4115, 0.21000000000000002, 4106], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-freight",
    "kind": "layout",
    "label": "Kingsport freight yard, on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same yard after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"Kingsport freight yard, on a phone\",\"d\":[{\"calls\":199,\"tris\":1211,\"ms\":35.2,\"gpu\":2.9,\"mb\":830},{\"calls\":278,\"tris\":1147,\"ms\":45.6,\"gpu\":2.9,\"mb\":989},{\"calls\":278,\"tris\":1147,\"ms\":45.6,\"gpu\":2.9,\"mb\":989}]});\nreturn { pos: [-1685, 8.095, 3725], look: [-1485, 1.095, 3689], fov: 62, stand: [-1685, 0.145, 3725], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-metroroofs",
    "kind": "layout",
    "label": "Metro roofs, from a roof, on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same view after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"Metro roofs, from a roof, on a phone\",\"d\":[{\"calls\":220,\"tris\":1129,\"ms\":35.1,\"gpu\":3.2,\"mb\":991},{\"calls\":253,\"tris\":1060,\"ms\":104.8,\"gpu\":3.7,\"mb\":1208},{\"calls\":253,\"tris\":1060,\"ms\":104.8,\"gpu\":3.7,\"mb\":1208}]});\nreturn { pos: [4364, 34.1, -1903], look: [4565, 18, -2125], fov: 62, stand: [4364, 32.449999999999996, -1903], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-mainstreet",
    "kind": "layout",
    "label": "A town's Main Street (Brandt Crossing), on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same street after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"A town's Main Street (Brandt Crossing), on a phone\",\"d\":[{\"calls\":350,\"tris\":1383,\"ms\":35.3,\"gpu\":6.9,\"mb\":945},{\"calls\":413,\"tris\":1362,\"ms\":50.7,\"gpu\":5.3,\"mb\":1267},{\"calls\":413,\"tris\":1362,\"ms\":50.7,\"gpu\":5.3,\"mb\":1267}]});\nreturn { pos: [301.5, 2.1, -2219], look: [299, 3.2, -2330], fov: 62, stand: [301.5, 0.05, -2219], steps: 120, settleMs: 4000 };"
  },
  {
    "id": "phone-island",
    "kind": "layout",
    "label": "Disaster Island's town street, on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same street after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"Disaster Island's town street, on a phone\",\"d\":[{\"calls\":125,\"tris\":669,\"ms\":11.3,\"gpu\":3.5,\"mb\":284},{\"calls\":124,\"tris\":763,\"ms\":12.4,\"gpu\":3.4,\"mb\":295},{\"calls\":124,\"tris\":763,\"ms\":12.4,\"gpu\":3.4,\"mb\":295}]});\nconst want = \"survival\";\nconst standing = () => CBZ.game.state === \"playing\" && CBZ.game.mode === want && (want === \"archipelago\" ? !!(CBZ.archipelago && CBZ.archipelago.state().built && CBZ.archipelago.state().active && CBZ.island) : !!(CBZ.surv && CBZ.surv.arena && CBZ.island));\nif (!standing()) {\n  if (window.__l3d && window.__l3d.realRender) CBZ.renderer.render = window.__l3d.realRender;\n  const t0 = Date.now();\n  while (!standing() && Date.now() - t0 < 300000) {\n    if (CBZ.game.mode !== want) CBZ.setMode(want);\n    if (CBZ.game.state !== \"playing\" && CBZ.startRun) CBZ.startRun();\n    else for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30);\n    await new Promise((r) => setTimeout(r, 400));\n  }\n  try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}\n  for (let k = 0; k < 30; k++) { for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); }\n  if (CBZ.dayPhase) CBZ.dayPhase(0.42);\n}\nif (want === \"survival\" && CBZ.disasters && CBZ.disasters.start) { try { if (CBZ.disasters.state() !== \"idle\" || CBZ.disasters.timeLeft() < 6) CBZ.disasters.start(); } catch (_) {} }\nconst I = CBZ.island; if (!I || !I.buildings || !I.buildings.length) return null;\nconst fr = (b) => { const yaw = b.rotY || 0, si = Math.round(Math.sin(yaw)), co = Math.round(Math.cos(yaw)), ld = b.ld || b.d, hi = ld / 2;\n  return { D: 2 * hi, gy: b.gy || 0, at: (dp, lat) => [b.ox + (lat || 0) * co + (-hi + dp) * si, b.oz + (lat || 0) * (-si) + (-hi + dp) * co] }; };\nconst near = (L) => L.slice().sort((a, c) => Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(c.ox - I.cx, c.oz - I.cz))[0];\nconst b = near(I.buildings), F = fr(b), p = F.at(-9, 0), q = F.at(-9, 120);\nreturn { pos: [p[0], F.gy + 1.7, p[1]], look: [q[0], F.gy + 1.6, q[1]], fov: 62, stand: [p[0], F.gy + 0.1, p[1]], steps: 60, settleMs: 2500 };"
  },
  {
    "id": "phone-isles",
    "kind": "layout",
    "label": "The Isles: Port Royal's street, on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same street after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"The Isles: Port Royal's street, on a phone\",\"d\":[{\"calls\":468,\"tris\":881,\"ms\":18.3,\"gpu\":4.9,\"mb\":463},{\"calls\":455,\"tris\":1174,\"ms\":12,\"gpu\":5.7,\"mb\":462},{\"calls\":455,\"tris\":1174,\"ms\":12,\"gpu\":5.7,\"mb\":462}]});\nconst want = \"archipelago\";\nconst standing = () => CBZ.game.state === \"playing\" && CBZ.game.mode === want && (want === \"archipelago\" ? !!(CBZ.archipelago && CBZ.archipelago.state().built && CBZ.archipelago.state().active && CBZ.island) : !!(CBZ.surv && CBZ.surv.arena && CBZ.island));\nif (!standing()) {\n  if (window.__l3d && window.__l3d.realRender) CBZ.renderer.render = window.__l3d.realRender;\n  const t0 = Date.now();\n  while (!standing() && Date.now() - t0 < 300000) {\n    if (CBZ.game.mode !== want) CBZ.setMode(want);\n    if (CBZ.game.state !== \"playing\" && CBZ.startRun) CBZ.startRun();\n    else for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30);\n    await new Promise((r) => setTimeout(r, 400));\n  }\n  try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}\n  for (let k = 0; k < 30; k++) { for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); }\n  if (CBZ.dayPhase) CBZ.dayPhase(0.42);\n}\nif (want === \"survival\" && CBZ.disasters && CBZ.disasters.start) { try { if (CBZ.disasters.state() !== \"idle\" || CBZ.disasters.timeLeft() < 6) CBZ.disasters.start(); } catch (_) {} }\nconst I = CBZ.island; if (!I || !I.buildings || !I.buildings.length) return null;\nconst fr = (b) => { const yaw = b.rotY || 0, si = Math.round(Math.sin(yaw)), co = Math.round(Math.cos(yaw)), ld = b.ld || b.d, hi = ld / 2;\n  return { D: 2 * hi, gy: b.gy || 0, at: (dp, lat) => [b.ox + (lat || 0) * co + (-hi + dp) * si, b.oz + (lat || 0) * (-si) + (-hi + dp) * co] }; };\nconst near = (L) => L.slice().sort((a, c) => Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(c.ox - I.cx, c.oz - I.cz))[0];\nconst b = near(I.buildings), F = fr(b), p = F.at(-9, 0), q = F.at(-9, 120);\nreturn { pos: [p[0], F.gy + 1.7, p[1]], look: [q[0], F.gy + 1.6, q[1]], fov: 62, stand: [p[0], F.gy + 0.1, p[1]], steps: 60, settleMs: 2500 };"
  },
  {
    "id": "phone-islesshop",
    "kind": "layout",
    "label": "The Isles: inside a shop, on a phone",
    "focus": "BEFORE: what a phone pays here now. AFTER: the same shop after the phone trims.",
    "view": "__phonePanel(side, {\"title\":\"The Isles: inside a shop, on a phone\",\"d\":[{\"calls\":805,\"tris\":1566,\"ms\":20.2,\"gpu\":5.1,\"mb\":464},{\"calls\":807,\"tris\":1588,\"ms\":19.9,\"gpu\":5.1,\"mb\":493},{\"calls\":807,\"tris\":1588,\"ms\":19.9,\"gpu\":5.1,\"mb\":493}]});\nconst want = \"archipelago\";\nconst standing = () => CBZ.game.state === \"playing\" && CBZ.game.mode === want && (want === \"archipelago\" ? !!(CBZ.archipelago && CBZ.archipelago.state().built && CBZ.archipelago.state().active && CBZ.island) : !!(CBZ.surv && CBZ.surv.arena && CBZ.island));\nif (!standing()) {\n  if (window.__l3d && window.__l3d.realRender) CBZ.renderer.render = window.__l3d.realRender;\n  const t0 = Date.now();\n  while (!standing() && Date.now() - t0 < 300000) {\n    if (CBZ.game.mode !== want) CBZ.setMode(want);\n    if (CBZ.game.state !== \"playing\" && CBZ.startRun) CBZ.startRun();\n    else for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30);\n    await new Promise((r) => setTimeout(r, 400));\n  }\n  try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}\n  for (let k = 0; k < 30; k++) { for (let i = 0; i < 4; i++) CBZ.stepSim(1 / 30); await new Promise((r) => setTimeout(r, 150)); }\n  if (CBZ.dayPhase) CBZ.dayPhase(0.42);\n}\nif (want === \"survival\" && CBZ.disasters && CBZ.disasters.start) { try { if (CBZ.disasters.state() !== \"idle\" || CBZ.disasters.timeLeft() < 6) CBZ.disasters.start(); } catch (_) {} }\nconst I = CBZ.island; if (!I || !I.buildings || !I.buildings.length) return null;\nconst fr = (b) => { const yaw = b.rotY || 0, si = Math.round(Math.sin(yaw)), co = Math.round(Math.cos(yaw)), ld = b.ld || b.d, hi = ld / 2;\n  return { D: 2 * hi, gy: b.gy || 0, at: (dp, lat) => [b.ox + (lat || 0) * co + (-hi + dp) * si, b.oz + (lat || 0) * (-si) + (-hi + dp) * co] }; };\nconst near = (L) => L.slice().sort((a, c) => Math.hypot(a.ox - I.cx, a.oz - I.cz) - Math.hypot(c.ox - I.cx, c.oz - I.cz))[0];\nconst shops = I.buildings.filter((b) => b.kind === \"shop\" || b.use === \"shop\" || /shop|store|market/i.test(b.name || \"\"));\nconst b = shops.length ? near(shops) : null; if (!b) return null;\nconst F = fr(b), p = F.at(0.8, 0.6), q = F.at(F.D - 1, 0.2);\nreturn { pos: [p[0], F.gy + 0.08 + 1.7, p[1]], look: [q[0], F.gy + 0.08 + 1.2, q[1]], fov: 68, stand: [p[0], F.gy + 0.1, p[1]], steps: 40, settleMs: 2000 };"
  }
].map((s) => Object.assign(s, { view: PANEL + s.view })),
});
