/* tools/frontier-places-page.js — THE WHITE HOUSE, THE CAPITOL AND THE FORT, AS YOU GET THERE.

   One expression that returns JSON (await it), in the real page or in the Node world:
   index.html?mode=city&frontier=1&seed=90210, after PLAY.

     window.__fp = "house:plan"      no picture: what stands there. Every building with its door and floors, the marked
                                     spots of every room, who is about, how much is drawn
                   "house:approach"  from the highway, as you drive up      (also capitol:, fort:)
                   "house:gate"      before the gate, on foot
                   "house:grounds"   inside it, on the way to the door
                   "house:door"      at the front door
                   "house:hall"      three steps inside it
                   "house:in:<programme>"  a floor by what it is for, from its own marked spots. The house: statehall,
                                     stateresidence, stateprivate; the West Wing: cabinetroom, ovaloffice. The Capitol:
                                     rotunda, capitolfloor, chamber, chambergallery. ("house:nightin:ovaloffice" at ten at night)
                   "house:back"      round behind
                   "house:night"     from before the gate at ten at night (inside it one is shot at, and rightly)
     fort: approach, gate, grounds, door and hall are the headquarters; "fort:barracks", "fort:hangar", "fort:armory", "fort:night"
   The JSON of every scene also carries: people near you, their jobs, your stars, the floor you stand on.           */
(async () => {
  // (it steps the game itself: nothing here waits on the clock)
  const C = window.CBZ, F = C.frontier, P = C.player, g = C.game, A = C.city.arena, [who, what, prog] = String(window.__fp || "house:plan").split(":");
  const step = async (s) => { for (let k = Math.round(s * 30); k > 0; k--) { C.stepSim(1 / 30); if (k % 30 === 0) await new Promise((r) => setTimeout(r, 0)); } }, D = (a, x, z) => Math.hypot(a.x - x, a.z - z), n1 = (v) => Math.round(v * 10) / 10;
  const SITE = { house: { x: 770, z: -910, r: 130, up: [770, -704], gate: [770, -776], in: [770, -845], id: /execmansion/ }, capitol: { x: -640, z: -895, r: 130, up: [-640, -704], gate: [-640, -778], in: [-640, -840], id: /capitol|congress/ }, fort: { x: -3160, z: -2350, r: 280, up: [-2560, -2350], gate: [-2878, -2350], in: [-2985, -2350] } }[who]; if (!SITE) return JSON.stringify({ error: "house, capitol or fort" });
  const look = (x, z, pitch) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = pitch == null ? 0.05 : pitch; } if (C.playerChar && C.playerChar.group) C.playerChar.group.rotation.y = y; };
  const stand = async (x, y, z, s) => { P.pos.set(x, y || 0, z); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P); await step(s); P.pos.x = x; P.pos.z = z; if (Math.abs(P.pos.y - (y || 0)) > 1.5) P.pos.y = y || 0; };
  if (C.setFPS) C.setFPS(false); if (C.cityHour) C.cityHour(/^night/.test(what) ? 22 : 11.5); g.wanted = 0; g.heat = 0; P.hp = P.maxHp || 100;
  // stand before the gate first, camera the other way: it is built and people come while nobody looks
  await stand(SITE.gate[0], 0, SITE.gate[1] + (who === "fort" ? 0 : 14), 0.2); look(SITE.up[0] * 2 - SITE.x, SITE.up[1] * 2 - SITE.z + 1); await step(what === "approach" || what === "gate" ? 6 : 9);
  const inSite = (x, z) => Math.abs(x - SITE.x) < SITE.r && Math.abs(z - SITE.z) < SITE.r, V = new THREE.Vector3(), shells = [], seen = new Set();
  const add = (b, name, lot) => { if (!b || !b.group || seen.has(b.group)) return; b.group.updateMatrixWorld(true); b.group.getWorldPosition(V); const x = lot && lot.cx != null ? lot.cx : V.x, z = lot && lot.cz != null ? lot.cz : V.z; if (!inSite(x, z)) return; seen.add(b.group); let d = (lot && lot.building && lot.building.door) || b.door || null; if (d && d.x != null && !inSite(d.x, d.z)) d = { x: x + d.x, z: z + d.z, nx: d.nx, nz: d.nz };
    const host = [b, lot && lot.building].find((q) => q && q._occupyAnchors), rooms = []; if (host) for (const k in host._occupyAnchors) for (const a of host._occupyAnchors[k]) rooms.push({ floor: +k, x: a.x, y: a.y, z: a.z, face: a.face, kind: a.kind || "?" });
    shells.push({ name: name || b.name || (lot && lot.building && lot.building.name) || "?", x: n1(x), z: n1(z), w: n1((lot && lot.w) || b.w || 0), d: n1((lot && lot.d) || b.d || 0), floors: b.storeys || (b.floors && b.floors.length) || 0, door: d ? { x: n1(d.x), z: n1(d.z), nx: d.nx, nz: d.nz } : null, program: host ? host._occupyProgrammed : null, rooms }); };
  for (const q of C.govShells ? C.govShells() : []) add(q.b, q.name, q.b && q.b.lot); for (const L of [A.lots, A.shopLots, A.homeLots, A.govLots]) for (const l of L || []) if (l && l.building) add(l.building, l.building.name, l);
  A.root.traverse((o) => { const b = o.userData && o.userData.bld; if (b && b.group) add(b, b.name, null); });
  shells.sort((a, b) => b.w * b.d - a.w * a.d); const main = shells.find((s) => s.door && s.rooms.length) || shells.find((s) => s.door) || shells[0];
  const crowd = () => { const by = {}; let n = 0; for (const p of C.cityPeds.concat(C.cityCops || [])) if (!p.dead && p.pos && D(p.pos, P.pos.x, P.pos.z) < 60) { n++; const j = p.job || p.kind || "?"; by[j] = (by[j] || 0) + 1; } return { within60m: n, jobs: by }; };
  const ways = main && main.door ? main.door : { x: SITE.x, z: SITE.z + 20, nx: 0, nz: 1 }; let nx = ways.nx || 0, nz = ways.nz || 0; if (main && (ways.x + nx - main.x) ** 2 + (ways.z + nz - main.z) ** 2 < (ways.x - main.x) ** 2 + (ways.z - main.z) ** 2) { nx = -nx; nz = -nz; }        // (out of the house, whichever way it was written)
  if (what === "plan") { let meshes = 0, tris = 0; A.root.traverse((o) => { if (!o.isMesh || !o.geometry) return; o.getWorldPosition(V); if (!inSite(V.x, V.z)) return; meshes++; const G = o.geometry; tris += ((G.index ? G.index.count : G.attributes.position ? G.attributes.position.count : 0) / 3) * (o.isInstancedMesh ? o.count : 1); });
    return JSON.stringify({ place: who, main: main && main.name, meshes, tris: Math.round(tris / 1000) + "k", people: crowd(), shells: shells.map((s) => Object.assign({}, s, { rooms: Object.entries(s.rooms.reduce((m, r) => { const k = "floor " + r.floor + " " + r.kind; m[k] = (m[k] || 0) + 1; return m; }, {})).map(([k, v]) => v + "x " + k) })) }); }
  const fort = who === "fort" && F && C.fortSites ? null : null, note = {}; let at = null, to = null, y = 0;
  // the rooms: one marked spot from each kind on each floor, seen from as far inside the same floor as there is
  const rooms = []; for (const s of shells) { const by = new Map(); for (const r of s.rooms) { const k = r.floor + r.kind; if (!by.has(k)) by.set(k, r); } for (const r of [...by.values()].sort((a, b) => a.floor - b.floor)) rooms.push(Object.assign({ in: s.name, sx: s.x, sz: s.z }, r)); }
  if (/^(night)?in$/.test(what)) {
    // which building and which floor it is comes from the row itself (govcomplex.js interiors); the wings keep no list of spots
    const site = (C.govComplexes || []).find((q) => SITE.id.test(q.def.id)), I = site && site.def.interiors, main0 = site && site.lot && site.lot._rawMain; if (!I) return JSON.stringify({ place: who, error: "no such site" });
    let b = null, f = I.main ? I.main.indexOf(prog) : -1; if (f >= 0) b = main0; else if (I.aux) { f = I.aux.indexOf(prog); b = f < 0 ? null : (C.govShells() || []).filter((q) => q.site === site.def.id && q.b !== main0 && (q.b.storeys || 1) > f).map((q) => q.b).sort((a, c) => c.w * c.d - a.w * a.d)[0]; }
    if (!b) return JSON.stringify({ place: who, error: "no such floor", floors: (I.main || []).concat(I.aux || []) });
    const ox = b.ox != null ? b.ox : b.group.position.x, oz = b.oz != null ? b.oz : b.group.position.z, fy = b.floorTops && b.floorTops[f] != null ? b.floorTops[f] : f * (b.FH || 3.6) + 0.14, free = (x, z) => !b.clearFloorPoint || b.clearFloorPoint(x, z, 0.7, f);
    // stand on that floor and let it be furnished
    await stand(ox, fy + 0.05, oz, 0.1); for (let i = 0; i < 12; i++) { await step(0.5); P.pos.set(ox, fy + 0.05, oz); P.vy = 0; if (C.game) { C.game.wanted = 0; C.game.heat = 0; } P.hp = P.maxHp || 100; }
    // the spot from which the middle is in plain sight, as far off as there is one (from the furthest corner one looked at a partition)
    const hit = {}, sees = (x, z) => { const dx = ox - x, dz = oz - z, l = Math.hypot(dx, dz); return l < 1 || !C.rayColliders || !C.rayColliders(x, fy + 1.5, z, dx / l, 0, dz / l, l - 0.6, hit, { any: true }); };
    let best = null; for (let u = -0.46; u <= 0.46; u += 0.04) for (let v = -0.46; v <= 0.46; v += 0.04) { const x = ox + u * b.w, z = oz + v * b.d, d = Math.hypot(u * b.w, v * b.d); if (d > (best ? best.d : 1.5) && d < 24 && free(u * b.w, v * b.d) && sees(x, z)) best = { d, x, z }; } note.back = best ? n1(best.d) : null;
    at = best ? [best.x, best.z] : [ox + b.w * 0.3, oz + b.d * 0.3]; to = [ox, oz]; y = fy + 0.05; note.floor = f; note.building = b.name || null; note.dressed = b._govDressed == null ? null : b._govDressed;
    if (C.setFPS) C.setFPS(true); P.hp = P.maxHp || 100; await stand(at[0], y, at[1], 0.2); look(to[0], to[1], 0.06); await step(1.2); P.pos.set(at[0], y, at[1]); look(to[0], to[1], 0.06); await step(0.3);
    return JSON.stringify(Object.assign({ scene: window.__fp, at: [n1(P.pos.x), n1(P.pos.y), n1(P.pos.z)], people: crowd(), stars: g.wanted | 0 }, note)); }
  else if (what === "approach") { at = SITE.up; to = [SITE.x, SITE.z]; } else if (what === "gate") { at = SITE.gate; to = [SITE.x, SITE.z]; } else if (what === "night" && who !== "fort") { at = [SITE.gate[0], SITE.gate[1] + 6]; to = [ways.x, ways.z]; } else if (what === "grounds" || what === "night") { at = SITE.in; to = [ways.x, ways.z]; }
  else if (what === "door") { at = [ways.x + nx * 6, ways.z + nz * 6]; to = [ways.x, ways.z]; } else if (what === "hall") { at = [ways.x - nx * 2.2, ways.z - nz * 2.2]; to = [ways.x - nx * 14, ways.z - nz * 14]; }
  else if (what === "back") { at = [main.x - nx * (Math.max(main.w, main.d) / 2 + 24), main.z - nz * (Math.max(main.w, main.d) / 2 + 24)]; to = [main.x, main.z]; }
  else { const s = shells.find((q) => new RegExp(what, "i").test(q.name)); if (!s) return JSON.stringify({ place: who, error: "no such view", buildings: shells.map((q) => q.name) }); const d = s.door || { x: s.x, z: s.z + s.d / 2 + 8 }; at = [d.x + (d.x - s.x) * 0.5, d.z + (d.z - s.z) * 0.5]; to = [s.x, s.z]; note.building = s.name; }
  await stand(at[0], y, at[1], 0.2); look(at[0] * 2 - to[0], at[1] * 2 - to[1]); await step(5); P.pos.x = at[0]; P.pos.z = at[1]; look(to[0], to[1], y > 1 || /hall|in$/.test(what) ? 0.12 : 0.03); await step(0.8);
  return JSON.stringify(Object.assign({ scene: window.__fp, main: main && main.name, at: [n1(P.pos.x), n1(P.pos.y), n1(P.pos.z)], people: crowd(), stars: g.wanted | 0, rooms: rooms.length }, note));
})()
