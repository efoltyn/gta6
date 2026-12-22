#!/usr/bin/env node
/* tools/night-rooms-check.mjs — IS THE LIGHT ON IN EVERY ROOM PEOPLE USE?

   The real world, built in plain node (tools/lib/city-node.mjs), at midnight. Every
   seat and every bed the game has registered is a place where somebody is; so is
   every counter a keeper stands behind and every room a building's own records
   name. Each is asked: is there a lid over it (the drawn scene itself, a ray up
   through the meshes), and if there is, does the night count it as a room, and how
   light is it for a man there. Somebody is up in the place while it is asked (an
   empty house is dark on purpose: tools/household-check.mjs). What stands outdoors
   under a roof of its own (a bench, a patio, a beach towel, a bedroll in a lean-to,
   a stall) is counted apart: it is night there.

     nice -n 10 node --max-old-space-size=4096 tools/night-rooms-check.mjs [--world frontier] [--device phone] [--all]
   One city at a time on this Mac. */
import { loadGame, bootCity } from "./lib/city-node.mjs";
const arg = (k, d) => { const i = process.argv.indexOf(k); return i < 0 ? d : process.argv[i + 1]; }, t0 = Date.now();
const G = loadGame({ device: arg("--device", "desktop"), frontier: arg("--world", "gang") === "frontier", search: "stream=0&seed=" + arg("--seed", "90210") }), log = G.print;
bootCity(G, {});
const C = G.CBZ, THREE = G.THREE, A = C.city.arena; C.game.state = "playing"; C.game.mode = "city";
log("built in " + Math.round((Date.now() - t0) / 1000) + " s; " + (C.propSeats || []).length + " seats, " + (C.propBeds || []).length + " beds, " + C.colliders.length + " colliders");
const tick = C.always.filter((u) => u.order === 1.9 || u.order === 2), night = (sec) => { for (let i = 0; i < sec * 10; i++) { C.now += 100; for (const u of tick) { try { u.fn(0.1); } catch (e) {} } C.dayPhase(0.75); C.dayCount(6); } };
C.dayPhase(0.75); C.dayCount(6); night(1);
// the drawn lids: what of each mesh lies over a point (its triangles, by a 6 m grid of the ones that are big enough to be one)
const root = A.root; root.updateMatrixWorld(true);
const meshes = []; root.traverse((o) => { if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.isSkinnedMesh) return; const ud = o.userData || {}; if (ud.waterSurface || /tree|leaf|foliage|canopy|cloud|light-pools|shop-glow/i.test(o.name || "")) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; if (!b || !Number.isFinite(b.min.x)) return; if (o.isInstancedMesh) { if (!o.boundingBox) o.computeBoundingBox(); meshes.push([o, o.boundingBox.clone().applyMatrix4(o.matrixWorld)]); } else meshes.push([o, b.clone().applyMatrix4(o.matrixWorld)]); });
const ray = new THREE.Raycaster(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), lidOver = (x, y, z) => { at.set(x, y + 1.7, z); ray.set(at, up); ray.far = 14; let best = null; for (const [o, b] of meshes) { if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z || b.max.y < y + 1.9 || b.min.y > y + 16) continue; const was = o.material, side = []; const ms = Array.isArray(was) ? was : [was]; ms.forEach((m) => { side.push(m.side); m.side = THREE.DoubleSide; }); let h = []; try { h = ray.intersectObject(o, false); } catch (e) {} ms.forEach((m, i) => { m.side = side[i]; }); if (h.length && (!best || h[0].distance < best.d)) best = { d: h[0].distance, o }; if (best && best.d < 4) break; } return best; };
const lots = [].concat(A.lots || [], A.shopLots || [], (A.annex && A.annex.lots) || []).filter((l) => l && l.building), nameNear = (x, z) => { let b = null, d = 260; for (const l of lots) { const q = Math.hypot(l.cx - x, l.cz - z); if (q < d) { d = q; b = l; } } return b ? (b.building.name || b.name || b.kind || "building") + (d > 40 ? " +" + Math.round(d) + " m" : "") : "open country"; };
const spots = []; for (const s of C.propSeats || []) spots.push([s.x, s.y || 0, s.z, "seat:" + s.kind]); for (const s of C.propBeds || []) spots.push([s.x, s.y || 0, s.z, "bed:" + (s.kind || "bed")]);
for (const l of lots) { const v = l.building.vendorSpot; if (v && v.x != null) spots.push([v.x, v.y || l.building.oy || 0, v.z, "counter"]); }
// at most one spot in three metres of the same floor: a row of chairs is one place
const OUTDOORS = /bench|patio|towel|bedroll|lounger|picnic/i; let outside = 0;
const seen = new Set(), pick = spots.filter((s) => { const k = Math.round(s[0] / 3) + "," + Math.round(s[1] / 3) + "," + Math.round(s[2] / 3); if (seen.has(k)) return false; seen.add(k); return true; });
const who = { pos: { x: 0, y: 0, z: 0 } }; C.cityPeds = [who]; C.cityPedsNear = null; C.cityCops = [];
const NS = C.nightSight, P = C.player, bad = new Map(), open = new Map(); let rooms = 0, n = { building: 0, walls: 0 }, dark = 0, vacant = 0, lowest = 1; const t1 = Date.now();
for (const [x, y, z, k] of pick) {
  const why = NS.roomAt ? NS.roomAt(x, z, y) : NS.indoors(x, z, y) ? "building" : "";
  const lid = why === "building" ? { d: 0 } : lidOver(x, y, z);
  if (!lid) { open.set(k, (open.get(k) || 0) + 1); continue; }
  if (!why && OUTDOORS.test(k)) { outside++; continue; }
  rooms++; if (why) n[why]++;
  who.pos.x = x + 0.5; who.pos.y = y; who.pos.z = z + 0.5;
  P.pos.x = x; P.pos.y = y; P.pos.z = z; C.camera.position.set(x + 1, y + 1.7, z); night(why === "building" ? 0.2 : 1);
  const v = C.lightAt(x, z, y), near = lots.filter((l) => Math.abs(l.cx - x) < 40 && Math.abs(l.cz - z) < 40).map((l) => l.building).filter((b) => b.w > 0 && Math.abs((b.ox || 0) - x) < b.w / 2 && Math.abs((b.oz || 0) - z) < b.d / 2); lowest = Math.min(lowest, v);
  // (a flat nobody rents has no light, whoever is in it: city/household.js)
  if (v < 0.6) { const q = near[0] && C.household && C.household.flatAt ? C.household.flatAt(near[0], P.pos) : null; if (q && q.t.vacant) { vacant++; continue; } }
  if (v < 0.6) { dark++; const w = nameNear(x, z) + "  (" + Math.round(x / 60) * 60 + ", " + Math.round(z / 60) * 60 + ")", b = bad.get(w) || { n: 0, k: new Set(), v: 1, e: "" }; b.n++; b.k.add(k); b.v = Math.min(b.v, v); b.e = b.e || x.toFixed(1) + "," + y.toFixed(1) + "," + z.toFixed(1) + " lid " + lid.d.toFixed(1) + " m " + ((lid.o && lid.o.name) || ""); bad.set(w, b); }
}
log(pick.length + " places, " + rooms + " under a lid: " + n.building + " by a building's footprint, " + n.walls + " by the walls round them (" + outside + " more are outdoors under a roof); " + dark + " dark (and " + vacant + " in vacant flats, on purpose); lowest " + lowest.toFixed(2) + " (" + Math.round((Date.now() - t1) / 1000) + " s)");
const list = [...bad].sort((a, b) => b[1].n - a[1].n); for (const [w, b] of process.argv.includes("--all") ? list : list.slice(0, 60)) log("  dark  " + String(b.n).padStart(4) + "  " + w + "  " + [...b.k].slice(0, 4).join(", ") + "  light " + b.v.toFixed(2) + "  e.g. " + b.e);
// the houses (city/household.js): are they found, have they painted rooms behind their windows, and do those go with the household
if (C.household && NS.house) {
  C.cityPeds = []; P.pos.x = P.pos.z = 60000;
  const all = new Set([].concat(A.lots || [], A.homeLots || [], (A.annex && A.annex.lots) || [], (A.annex && A.annex.homeLots) || []).filter((l) => l && l.building)), homes = [...all].filter((l) => NS.house(l) && l.building.w > 0), layers = [];
  root.traverse((o) => { if (/^cityInteriorGlow_/.test(o.name || "")) layers.push(o); });
  const at = (l) => { const b = l.building; return [b.ox != null ? b.ox : l.cx, b.oz != null ? b.oz : l.cz, b.w / 2 + 1.2, b.d / 2 + 1.2]; }, lamps = () => { const g = new Map(); for (const im of layers) { const a = im.instanceMatrix.array; for (let i = 0; i < im.count; i++) { const o = i * 16; if (!a[o] && !a[o + 5] && !a[o + 2]) continue; const z = Math.hypot(a[o + 8], a[o + 9], a[o + 10]), k = Math.floor(a[o + 12] / 32) + "," + Math.floor(a[o + 14] / 32), c = g.get(k), v = [a[o + 12], a[o + 14], z > 1.5 ? 1 : z > 0.75 ? 0 : -1]; if (c) c.push(v); else g.set(k, [v]); } } return g; };
  const hh = C.updaters || C.updates || [], tickH = (C.always || []).concat(hh).filter((u) => u && u.order === 37.6);
  for (const h of [22, 3]) {
    C.dayPhase((((h - 6) / 24) % 1 + 1) % 1); C.citySunHour = () => h; for (let i = 0; i < all.size / 4 + 20; i++) { C.now += 100; for (const u of tickH) u.fn(0.11); }
    const g = lamps(); let lit = 0, dk = 0, none = 0, own = 0, wrong = 0;
    for (const l of homes) { const [x, z, hw, hd] = at(l), v = []; for (let i = Math.floor((x - hw) / 32); i <= Math.floor((x + hw) / 32); i++) for (let j = Math.floor((z - hd) / 32); j <= Math.floor((z + hd) / 32); j++) for (const q of g.get(i + "," + j) || []) if (Math.abs(q[0] - x) < hw && Math.abs(q[1] - z) < hd) v.push(q[2]);
      if (!v.length) { none++; continue; } const on = v.includes(1); if (v.includes(0)) own++; else if (on) lit++; else dk++; if (NS.powered(l) && !NS.yours(l) && on !== C.household.up(x, z, h)) wrong++; }
    log("houses at " + h + ":00: " + homes.length + ", lit " + lit + ", dark " + dk + ", never switched " + own + ", no painted rooms " + none + ", window and household disagree " + wrong + " (" + tickH.length + " updater)");
  }
}
log(dark ? "FAIL " + dark + " of " + rooms + " places under a lid are dark at midnight" : "ALL " + rooms + " places under a lid are lit at midnight"); process.exit(dark ? 1 : 0);
