#!/usr/bin/env node
/* tools/mapplan.mjs — WHAT IS THE MAP? Boots Gang City headless, dumps what the
   world knows about itself (roads, lots, districts, regions, special sites) to
   map.json, and draws it flat from that data (roads grey, a lot per coloured
   box with its kind and name, a red dot at each door, water blue):

     node tools/mapplan.mjs <outdir> [--root <tree>] [--box x0,x1,z0,z1 --ppm 1.5]

   plan-core.png  the downtown and what is round it, 1.2 px per metre
   plan-all.png   every road the world has, to fit 2400 px
   plan-box.png   the box you asked for (--box, world metres; --ppm pixels per metre)
   --root serves another checkout (a worktree of the previous commit, say) so
   the same plan can be drawn before and after a change to the layout. */
import fs from "node:fs"; import path from "node:path"; import { pathToFileURL } from "node:url";
import { fileURLToPath } from "node:url";
const argv = process.argv.slice(2), opt = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith("--")) { opt[argv[i].slice(2)] = argv[i + 1]; argv.splice(i, 2); i--; }
if (!argv[0]) { console.error("usage: mapplan.mjs <outdir> [--root <tree>] [--box x0,x1,z0,z1 --ppm 1.5]"); process.exit(2); }
const ROOT = path.resolve(opt.root || path.dirname(path.dirname(fileURLToPath(import.meta.url)))); const OUT = path.resolve(argv[0]);
fs.mkdirSync(OUT, { recursive: true });
const { launch, sleep } = await import(pathToFileURL(path.join(ROOT, "tools/lib/cdp.mjs")).href);
const rig = await launch({ rafBudget: 0, gpu: "real", window: "1180,700" });
const savePng = (name, dataUrl) => fs.writeFileSync(path.join(OUT, name), Buffer.from(String(dataUrl).split(",")[1], "base64"));
try {
  await rig.open("index.html", "seed=90210");
  await rig.wait("window.CBZ && CBZ.bootComplete && document.getElementById('playBtn')", 300000, 400);
  await rig.evl("(document.querySelector('[data-mode=\"city\"]')||{click(){}}).click(), document.getElementById('playBtn').click(), 1");
  await rig.wait("CBZ.game && CBZ.game.state==='playing' && CBZ.city && CBZ.city.arena", 400000, 1000);
  await rig.evl("(() => { if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; return 1; })()");
  for (let i = 0; i < 40; i++) { await rig.evl("(CBZ.game.state!=='playing' && CBZ.resumeGame && CBZ.resumeGame()), 1"); await sleep(1000); }
  const dump = await rig.evl(`JSON.stringify((() => {
    const A = CBZ.city.arena, C = CBZ.city, out = {};
    const short = (v) => v == null ? v : Array.isArray(v) ? 'array(' + v.length + ')' : typeof v === 'object' ? 'object{' + Object.keys(v).slice(0, 14).join(',') + '}' : typeof v === 'function' ? 'fn' : v;
    out.arenaKeys = Object.fromEntries(Object.keys(A).map((k) => [k, short(A[k])]));
    out.cityKeys = Object.fromEntries(Object.keys(C).filter((k) => k !== 'arena').slice(0, 80).map((k) => [k, short(C[k])]));
    out.roads = (A.roads || []).map((r) => ({ x: Math.round(r.x), z: Math.round(r.z), w: r.w, len: Math.round(r.len || 0), v: !!r.vertical, name: r.name, kind: r.kind || r.type || r.cls, hwy: !!(r.highway || r.hwy) }));
    out.lots = (A.lots || []).filter(Boolean).map((l) => ({ kind: l.kind, cx: Math.round(l.cx), cz: Math.round(l.cz), w: Math.round(l.w || (l.building && l.building.w) || 0), d: Math.round(l.d || (l.building && l.building.d) || 0), name: l.building && l.building.name, storeys: l.building && l.building.storeys, district: l.district, shop: l.building && l.building.shop && l.building.shop.kind, side: l.building && l.building.side, door: l.building && l.building.door ? [Math.round(l.building.door.x), Math.round(l.building.door.z)] : null }));
    out.blocks = (A.blocks || []).slice(0, 400).map((b) => ({ x0: b.minX != null ? Math.round(b.minX) : b.x0, x1: b.maxX != null ? Math.round(b.maxX) : b.x1, z0: b.minZ != null ? Math.round(b.minZ) : b.z0, z1: b.maxZ != null ? Math.round(b.maxZ) : b.z1, kind: b.kind || b.district || b.zone }));
    out.districts = (A.districts || C.districts || []).map ? (A.districts || C.districts || []).map((d) => short(d) && ({ name: d.name, kind: d.kind, cx: d.cx, cz: d.cz, minX: d.minX, maxX: d.maxX, minZ: d.minZ, maxZ: d.maxZ })) : short(A.districts || C.districts);
    out.regions = (C.regions || A.regions || []).map ? (C.regions || A.regions || []).slice(0, 200).map((r) => ({ name: r.name, kind: r.kind || r.biome, minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, cx: r.cx, cz: r.cz, r: r.r })) : null;
    out.annexPorts = (CBZ.annexPorts || []).map((p) => short(p) && ({ name: p.name, x: p.x, z: p.z }));
    out.landmasses = CBZ.landmasses ? CBZ.landmasses.length : null;
    out.special = {
      airport: (() => { try { const a = CBZ.airportById && CBZ.airportById('halloran'); return a ? { c: a.toWorld(0, 0), termZ: a.termZ, gates: (a.gates || []).length } : null; } catch (e) { return String(e); } })(),
      base: CBZ._militaryBase ? { gate: CBZ._militaryBase.gate, maxX: CBZ._militaryBase.maxX, minX: CBZ._militaryBase.minX, minZ: CBZ._militaryBase.minZ, maxZ: CBZ._militaryBase.maxZ } : null,
      speedway: CBZ.speedwayGate ? (() => { try { return CBZ.speedwayGate(); } catch (e) { return String(e); } })() : null,
      player: [Math.round(CBZ.player.pos.x), Math.round(CBZ.player.pos.z)],
      spawn: CBZ.SPAWN ? [Math.round(CBZ.SPAWN.x), Math.round(CBZ.SPAWN.z)] : null,
    };
    out.globals = Object.keys(CBZ).filter((k) => /^(city|world|metro|town|island|region|hwy|highway|road|map|district|zone|biome|continent)/i.test(k)).slice(0, 220);
    return out; })())`);
  fs.writeFileSync(path.join(OUT, "map.json"), dump);
  const D = JSON.parse(dump);
  console.log("roads", D.roads.length, "lots", D.lots.length, "blocks", D.blocks.length, "districts", Array.isArray(D.districts) ? D.districts.length : D.districts, "regions", D.regions ? D.regions.length : null);
  // the flat plan, drawn in the page
  const draw = (name, x0, x1, z0, z1, ppm) => rig.evl(`(() => {
    const A = CBZ.city.arena, x0 = ${x0}, x1 = ${x1}, z0 = ${z0}, z1 = ${z1}, s = ${ppm};
    const cv = document.createElement('canvas'); cv.width = Math.round((x1 - x0) * s); cv.height = Math.round((z1 - z0) * s);
    const g = cv.getContext('2d'); const X = (x) => (x - x0) * s, Z = (z) => (z - z0) * s;
    g.fillStyle = '#20262c'; g.fillRect(0, 0, cv.width, cv.height);
    // ground height / water sample
    const step = Math.max(4, Math.round(6 / s));
    for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) {
      let h = 0, w = false; try { h = CBZ.floorAt ? CBZ.floorAt(x, z) : 0; } catch (e) {}
      try { w = CBZ.isWater ? !!CBZ.isWater(x, z) : (h < -0.4); } catch (e) {}
      g.fillStyle = w ? '#1d4a66' : h > 30 ? '#6b6a5a' : h > 8 ? '#4a5a3c' : '#33402f';
      g.fillRect(X(x), Z(z), step * s + 1, step * s + 1);
    }
    g.fillStyle = '#8f949b';
    for (const r of (A.roads || [])) { const w = (r.w || A.ROAD || 12), l = r.len || 0; if (r.vertical) g.fillRect(X(r.x - w / 2), Z(r.z - l / 2), w * s, l * s); else g.fillRect(X(r.x - l / 2), Z(r.z - w / 2), l * s, w * s); }
    const COL = { tower: '#c9b27c', home: '#d9c9a0', house: '#d9c9a0', office: '#9fb7d9', bank: '#e6c84a', guns: '#d96a5a', food: '#e09a4a', store: '#e0b04a', casino: '#c85ac8', hospital: '#f0f0f0', police: '#5a8be0', motel: '#f08a3c', park: '#4f9a4f', arena: '#b06ad0', carlot: '#7fb0b0', chop: '#7f9090', jewelry: '#e6e68a', clothing: '#e68ac0', pawn: '#b89a6a', gym: '#8ac06a', gas: '#e05050' };
    g.font = Math.max(9, Math.round(11)) + 'px sans-serif'; g.textBaseline = 'top';
    for (const l of (A.lots || [])) { if (!l) continue; const b = l.building || {}; const w = l.w || b.w || 10, d = l.d || b.d || 10;
      g.fillStyle = COL[l.kind] || '#b0a090'; g.globalAlpha = 0.9; g.fillRect(X(l.cx - w / 2), Z(l.cz - d / 2), w * s, d * s); g.globalAlpha = 1;
      g.strokeStyle = '#111'; g.lineWidth = 1; g.strokeRect(X(l.cx - w / 2), Z(l.cz - d / 2), w * s, d * s);
      if (b.door) { g.fillStyle = '#ff3030'; g.fillRect(X(b.door.x) - 2, Z(b.door.z) - 2, 4, 4); }
      if (s >= 0.6) { g.fillStyle = '#000'; g.fillText(String(l.kind || '?'), X(l.cx - w / 2) + 2, Z(l.cz - d / 2) + 2); if (b.name && s >= 1) g.fillText(String(b.name).slice(0, 22), X(l.cx - w / 2) + 2, Z(l.cz - d / 2) + 14); }
    }
    // scale bar + north
    g.fillStyle = '#fff'; g.fillRect(12, cv.height - 22, 100 * s, 4); g.fillText('100 m', 12, cv.height - 40); g.fillText('x ' + x0 + '..' + x1 + '   z ' + z0 + '..' + z1 + '  (-z is up)', 12, 8);
    return cv.toDataURL('image/png'); })()`).then((u) => savePng(name, u));
  // bounds from the roads
  const xs = D.roads.flatMap((r) => r.v ? [r.x - 8, r.x + 8] : [r.x - r.len / 2, r.x + r.len / 2]);
  const zs = D.roads.flatMap((r) => r.v ? [r.z - r.len / 2, r.z + r.len / 2] : [r.z - 8, r.z + 8]);
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), bz0 = Math.min(...zs), bz1 = Math.max(...zs);
  console.log("road bounds", bx0, bx1, bz0, bz1);
  fs.writeFileSync(path.join(OUT, "bounds.json"), JSON.stringify({ bx0, bx1, bz0, bz1 }));
  const lx = D.lots.map((l) => l.cx), lz = D.lots.map((l) => l.cz);
  console.log("lot bounds", Math.min(...lx), Math.max(...lx), Math.min(...lz), Math.max(...lz));
  // the city core at 1.2 px/m (cropped to something a screen can hold), and everything at a coarse scale
  const cx0 = Math.max(bx0, -900), cx1 = Math.min(bx1, 900), cz0 = Math.max(bz0, -1500), cz1 = Math.min(bz1, 300);
  await draw("plan-core.png", cx0 - 40, cx1 + 40, cz0 - 40, cz1 + 40, 1.2);
  const span = Math.max(bx1 - bx0, bz1 - bz0) + 400;
  await draw("plan-all.png", bx0 - 200, bx1 + 200, bz0 - 200, bz1 + 200, Math.min(1, 2400 / span));
  if (opt.box) { const [a, b, c, d] = String(opt.box).split(",").map(Number); await draw("plan-box.png", a, b, c, d, Number(opt.ppm) || 1.5); }
  console.log("errors", JSON.stringify(rig.errors.slice(0, 4)).slice(0, 500));
} finally { await rig.close(); }
