import { layout3dPreset } from "./lib/layout3d-stage.mjs";

/* The grass lane: every loose grass blade and tuft is gone (the 3D grass
   field round the camera, the dune grass, the pasture tufts, the kerb weeds,
   the tufts on the backdrop hills), and the painted ground carries the grass.

   HARNESS TRAP: on main, flying the camera to Coyle Valley farm left a mesh
   whose buffer had been freed before it ever reached the GPU, and every
   render after it threw "Cannot read properties of null (reading
   'byteLength')" (the nature lane's open item). Each view below therefore
   runs a second time after the sim has stepped (`again`) and first hides any
   mesh in that state (it cannot be drawn on either build), noting what it
   was in window.__grassBroken for the report. */
const GUARD = `
  (function () {
    const R = CBZ.renderer, gl = R && R.getContext && R.getContext();
    const K = gl && self.__cbzGLAttr && self.__cbzGLAttr.get(gl);
    if (!K) return;
    const out = window.__grassBroken || (window.__grassBroken = []);
    CBZ.scene.traverse((o) => {
      if (!o.visible || !o.geometry || !(o.isMesh || o.isLine || o.isPoints)) return;
      const g = o.geometry, list = [];
      for (const k in g.attributes) list.push([k, g.attributes[k]]);
      if (g.index) list.push(["index", g.index]);
      if (o.isInstancedMesh) { list.push(["instanceMatrix", o.instanceMatrix]); if (o.instanceColor) list.push(["instanceColor", o.instanceColor]); }
      for (const [k, a] of list) {
        const base = a.isInterleavedBufferAttribute ? a.data : a;
        if (K.get(base)) continue;
        if ((a.isInterleavedBufferAttribute ? a.data.array : a.array) != null) continue;
        let n = o.name || "?", p = o.parent; for (let i = 0; i < 4 && p; i++, p = p.parent) n += " < " + (p.name || "?");
        const w = new THREE.Vector3(); o.getWorldPosition(w);
        out.push({ mesh: n, attr: k, geo: g.name || "", at: [Math.round(w.x), Math.round(w.z)], side });
        o.visible = false;
        return;
      }
    });
  })();
`;
// eye level: stand at (x, z), look at (tx, tz); y from the drawn floor
const EYE = `function eye(x, z, tx, tz, o) { o = o || {};
  const fy = (q, r) => { const f = CBZ.floorAt ? CBZ.floorAt(q, r) : 0; return Number.isFinite(f) ? f : 0; };
  const y = fy(x, z), ty = fy(tx, tz);
  return Object.assign({ pos: [x, y + 1.65, z], look: [tx, ty + (o.aim == null ? 0.15 : o.aim), tz], fov: 66, stand: [x, y + 0.2, z], steps: 140, settleMs: 2500, again: true }, o); }`;
const AIR = `function air(x, z, h, tx, tz, o) { const v = H.air(x, z, h, tx, tz, Object.assign({ steps: 120, settleMs: 3000, again: true }, o || {})); return v; }`;
const PRE = GUARD + EYE + AIR;
/* THE CHECKS RIDE THE SAME BOOT (one browser run per lane): the first view
   steps the sim ten seconds and counts the cars and people near the player
   that moved; the farm view counts the crops still planted; the last view
   lists every lot the way kit/lotsprobe.mjs does. The stage below hands
   them back in its result (ba's metadata.json, captures[].before/after.grass). */
const MOTION = `
  try { if (!window.__grassReport) {
    const R = window.__grassReport = {};
    const Pp = CBZ.player, px = Pp.pos.x, pz = Pp.pos.z;
    const cars = (CBZ.cityCars || []).filter((c) => c && c.pos && !c.dead && c !== CBZ.playerCar && !c.parked);
    const peds = (CBZ.cityPeds || []).filter((q) => q && q.pos && !q.dead);
    const c0 = cars.map((o) => [o.pos.x, o.pos.z]), p0 = peds.map((o) => [o.pos.x, o.pos.z]);
    for (let i = 0; i < 300; i++) CBZ.stepSim(1 / 30);
    const near = (q) => Math.hypot(q[0] - px, q[1] - pz) < 300;
    let cm = 0, cn = 0, pm = 0, pn = 0;
    cars.forEach((o, i) => { if (!near(c0[i])) return; cn++; if (Math.hypot(o.pos.x - c0[i][0], o.pos.z - c0[i][1]) > 4) cm++; });
    peds.forEach((o, i) => { if (!near(p0[i])) return; pn++; if (Math.hypot(o.pos.x - p0[i][0], o.pos.z - p0[i][1]) > 1) pm++; });
    R.motion = { carsMoved: cm, carsNear: cn, pedsMoved: pm, pedsNear: pn, carsAll: cars.length, pedsAll: peds.length, at: [Math.round(px), Math.round(pz)] };
  } } catch (e) { window.__grassReport = window.__grassReport || {}; window.__grassReport.motionErr = String(e && e.message || e); }
`;
const PLANTS = `
  try { if (window.__grassReport) { const cnt = {};
    CBZ.scene.traverse((o) => { if (o.isInstancedMesh && o.geometry && /^farm-/.test(o.geometry.name || "")) cnt[o.geometry.name] = (cnt[o.geometry.name] || 0) + o.count; });
    window.__grassReport.farmPlants = cnt; } } catch (_) {}
`;
const LOTS = `
  try { if (window.__grassReport) { const A = CBZ.city.arena, names = [];
    for (const l of A.lots) { if (l && l.building) names.push((l.kind || "?") + ":" + (l.building.name || "?") + "@" + Math.round(l.cx) + "," + Math.round(l.cz)); }
    window.__grassReport.lots = { n: A.lots.length, named: names.length, names: names.sort(), colliders: (CBZ.colliders || []).length }; } } catch (_) {}
`;

// the places, found the same way on both builds
const PARK = `const P = H.lot((l, b) => b.park); if (!P) throw new Error("no park lot");`;
const ROAD = `const RG = (CBZ.city.arena.regions || []).find((r) => r.name === "Coyle Road Link"); if (!RG) throw new Error("no Coyle Road Link");
  const RX = (RG.minX + RG.maxX) / 2, RZ = RG.minZ + 0.42 * (RG.maxZ - RG.minZ);`;
/* the farm's sheep pasture: the farm publishes its pastures on the new build
   (CBZ.farmPastures); on the old one the same parcel is the box round its own
   loose tufts (each tuft stood 2 m or more inside the parcel's edge), so the
   camera stands within a few metres of the same spot on both. The farm is
   parked at boot: the first pass stands the player near it, the second
   (again) finds the parcel. */
const FARM = `const FS = CBZ.farmlandSurface; let FX = 2050, FZ = -1430, FW = 160, FD = 160;
  if (FS && FS.geometry && FS.geometry.parameters) { const W = FS.geometry.parameters.width - 16, D = FS.geometry.parameters.height - 16;
    FX = FS.position.x - W / 2 + 130; FZ = FS.position.z + D / 2 - 140; }
  const FP = CBZ.farmPastures && CBZ.farmPastures.find((p) => p.sheep);
  if (FP) { FX = FP.x; FZ = FP.z; FW = FP.w; FD = FP.d; }
  else {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, n = 0; const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3();
    CBZ.scene.traverse((o) => { if (!o.isInstancedMesh || !o.geometry || o.geometry.name !== "farm-pasture-tuft") return;
      o.updateMatrixWorld(true);
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); v3.setFromMatrixPosition(m4).applyMatrix4(o.matrixWorld);
        if (Math.hypot(v3.x - FX, v3.z - FZ) > 300) continue; n++;
        x0 = Math.min(x0, v3.x); x1 = Math.max(x1, v3.x); z0 = Math.min(z0, v3.z); z1 = Math.max(z1, v3.z); } });
    if (n > 8) { FX = (x0 + x1) / 2; FZ = (z0 + z1) / 2; FW = x1 - x0 + 4; FD = z1 - z0 + 4; }
  }
  window.__grassFarm = { x: Math.round(FX), z: Math.round(FZ), w: Math.round(FW), d: Math.round(FD), src: FP ? "farmPastures" : "tufts" };`;
// a town house's front lawn: the house the survey found at (347, -2251)
const HOUSE = `const HL = H.lots((l, b) => /^House$/i.test(String(b.name || "")) && Math.hypot(l.cx - 347, l.cz + 2251) < 4)[0];
  if (!HL) throw new Error("no house at (347, -2251)"); const F = H.frame(HL.building);
  const at = (d, l) => { const v = F.at(d, l, 0); return [v.x, v.z]; };`;
const DUNE = `const PL = CBZ.cityBeachPalms && CBZ.cityBeachPalms(); const p0 = PL && PL.list && PL.list[0]; if (!p0) throw new Error("no beach palms");`;

const subjects = [
  { id: "grass-lawn-eye", kind: "fake3d", label: "A house's front lawn, where you stand",
    focus: "BEFORE: loose blades of grass stuck up all over the lawn, dark spikes with bare gaps between. AFTER: no loose blades. The lawn is painted turf: blades in tufts, thin patches and darker thatch.",
    view: MOTION + PRE + HOUSE + `const a = at(-3.2, -5.5), b = at(-3.4, 9); return eye(a[0], a[1], b[0], b[1], { aim: 0.05 });` },
  { id: "grass-lawn-air", kind: "fake3d", label: "The same lawns from the air",
    focus: "BEFORE: the lawns round the houses wore a field of loose blades. AFTER: the same lawns, painted, with no loose blades.",
    view: PRE + HOUSE + `const a = at(-16, -11), b = at(-3, 1); return air(a[0], a[1], 12, b[0], b[1]);` },
  { id: "grass-park-eye", kind: "fake3d", label: "Downtown park, where you stand",
    focus: "BEFORE: the park lawn bristled with loose dark blades. AFTER: no loose blades. A kept lawn with mowing stripes, blades and tufts painted into the turf.",
    view: PRE + PARK + `return eye(P.cx - 5, P.cz + 21, P.cx - 5, P.cz + 2, { aim: 0.2 });` },
  { id: "grass-park-air", kind: "fake3d", label: "Downtown park from the air",
    focus: "BEFORE: loose blades over every lawn of the park. AFTER: the lawns are painted turf with mowing stripes; the hedges, trees and benches are all still there.",
    view: PRE + PARK + `return air(P.cx - 26, P.cz + 24, 12, P.cx - 6, P.cz + 6);` },
  { id: "grass-verge-eye", kind: "fake3d", label: "A country road's verge, where you stand",
    focus: "BEFORE: a band of loose blades along the road, then a meadow of them. AFTER: no loose blades. The mown verge and the field behind it are painted grass.",
    view: PRE + ROAD + `return eye(RX + 18, RZ, RX + 14, RZ - 34, { aim: 0.1 });` },
  { id: "grass-verge-air", kind: "fake3d", label: "The same road from the air",
    focus: "BEFORE: loose blades up to the road's edge. AFTER: a gravel shoulder, a mown verge and the field, all painted.",
    view: PRE + ROAD + `return air(RX + 34, RZ + 16, 13, RX + 16, RZ - 4);` },
  { id: "grass-meadow-eye", kind: "fake3d", label: "Open meadow, where you stand",
    focus: "BEFORE: knee-high loose blades, seed heads and flowers out to sixty metres, then bare paint. AFTER: no loose blades. The meadow is painted grass all the way out, with no edge where the blades stopped.",
    view: PRE + ROAD + `return eye(RX + 130, RZ, RX + 168, RZ - 26, { aim: 0.1 });` },
  { id: "grass-meadow-air", kind: "fake3d", label: "The same meadow from the air",
    focus: "BEFORE: a disc of loose blades round where you stood. AFTER: the meadow is painted grass, the same near and far.",
    view: PRE + ROAD + `return air(RX + 112, RZ + 18, 14, RX + 134, RZ - 2);` },
  { id: "grass-metro-eye", kind: "fake3d", label: "A park in Kingsport, where you stand",
    focus: "BEFORE: loose dark blades over a lawn that was green velvet under them. AFTER: no loose blades. The lawn is painted turf with blades and tufts, mowing stripes kept.",
    view: PRE + `return eye(-3080, 2425, -3050, 2452, { aim: 0.1 });` },
  { id: "grass-beach-eye", kind: "fake3d", label: "The beach dune, where you stand",
    focus: "BEFORE: clumps of loose dune grass and sea oats stuck up out of the dune. AFTER: no loose tufts. The dune is wind-rippled sand behind its sand fence.",
    view: PRE + DUNE + `return eye(p0.x - 10, p0.z - 9, p0.x + 14, p0.z - 3, { aim: 0.4 });` },
  { id: "grass-beach-air", kind: "fake3d", label: "The beach dune from the air",
    focus: "BEFORE: rows of loose grass tufts along the dune. AFTER: the dune is sand, with its fence, crossovers and palms.",
    view: PRE + DUNE + `return air(p0.x - 16, p0.z - 22, 12, p0.x + 4, p0.z - 3);` },
  { id: "grass-farm-eye", kind: "fake3d", label: "A farm pasture, where you stand",
    focus: "BEFORE: a flat green sheet with a loose tuft of blades dropped on it every twenty metres. AFTER: no loose tufts. The pasture is painted grass up close, like the meadow round the farm.",
    view: PRE + FARM + PLANTS + `return eye(FX - FW * 0.22, FZ + FD * 0.22, FX + FW * 0.1, FZ - FD * 0.06, { aim: 0.1, steps: 200, settleMs: 4000 });` },
  { id: "grass-farm-air", kind: "fake3d", label: "The farm from the air",
    focus: "BEFORE: loose tufts scattered over the pasture. AFTER: the pasture is painted grass; the crops, hedges and fences are all still there.",
    view: PRE + FARM + LOTS + `return air(FX - FW * 0.3, FZ + FD * 0.38, 22, FX - FW * 0.05, FZ + FD * 0.08, { steps: 160, settleMs: 4000 });` },
];

const preset = layout3dPreset({
  id: "layout3d3-grass",
  title: "Grass: no loose blades",
  description: "Every loose grass blade and tuft taken out; the painted ground carries the grass",
  subjects,
});
// the shared stage, unchanged, with what the views measured attached to its result
preset.stage = new Function("return (async function grassStage(input) { const inner = (" + String(preset.stage) + ");"
  + " const r = await inner(input);"
  + " try { r.grass = { report: window.__grassReport || null, broken: window.__grassBroken || [], farm: window.__grassFarm || null }; } catch (_) {}"
  + " return r; })")();
// main's own farm bug (the nature lane's open item, on both builds): an updater
// reading a freed buffer once the farm has been visited. Expected, noted, not
// a reason to distrust the picture; any other error still fails a page.
preset.allowErrors = ["Cannot read properties of null (reading '0')", "Cannot read properties of null (reading 'byteLength')"];
export default preset;
