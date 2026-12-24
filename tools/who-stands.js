/* WHO STANDS UNDER THE SCENE, by kind: for a page (an expression: CDP Runtime.evaluate, tools/memscope.mjs --eval, or the console).
   Every child of the scene and of the city's root is put with its like: its name, the first names under it, who it is (a car, a
   man, a house, a parcel), whether it stands at the nought of the world, how many things hang on it and how many bytes its places
   take. Compare two of them to see what grew. */
(function () {
  const C = window.CBZ, A = C.city && C.city.arena, root = A && A.root, m = {}, cars = new Set(), men = new Set();
  for (const c of C.cityCars || []) if (c && c.group) cars.add(c.group);
  for (const L of [C.cityPeds, C.cityCops, C.cityMedics, C.citySecurity, C.cityDormantPeds]) for (const p of L || []) if (p && p.group) men.add(p.group);
  const bytes = function (a) { if (!a) return 0; if (a._cbzGO || a._cbzHeld) return a._cbzArr ? a._cbzArr.byteLength : a._cbzZ ? a._cbzZ.z : 0; const d = Object.getOwnPropertyDescriptor(a, "array"); return d && d.value ? d.value.byteLength : 0; };
  for (const top of [C.scene, root]) if (top) for (const o of top.children) {
    if (o === root) continue; let n = 0, b = 0; const names = [];
    o.traverse(function (q) { n++; if (q.isInstancedMesh) b += bytes(q.instanceMatrix) + bytes(q.instanceColor); if (names.length < 4 && q !== o) { const t = q.name || (q.material && q.material.name) || (q.geometry && (q.geometry.name || q.geometry.type)); if (t && names.indexOf(t) < 0) names.push(t); } });
    const u = o.userData || {}, who = cars.has(o) ? "car" : men.has(o) ? "man" : u.bld ? "house" : u.streamJob ? "parcel" : u.carVisual ? "car of nobody" : u.charRig || u.humanScale ? "man of nobody" : "", at = Math.abs(o.position.x) + Math.abs(o.position.z) < 1 && !o.isMesh ? "at nought" : "";
    const k = (top === root ? "root" : "scene") + " | " + (o.name || o.type) + (who ? " (" + who + ")" : "") + " | " + (who ? "" : (o.geometry && (o.geometry.name || o.geometry.type) || "") + " " + (o.material && o.material.name || "") + " " + names.join(",") + " " + Object.keys(u).slice(0, 6).join(",")) + " " + at;
    const r = m[k] || (m[k] = [0, 0, 0]); r[0]++; r[1] += n; r[2] += b;
  }
  const L = Object.keys(m).map(function (k) { return [m[k][0], m[k][1], Math.round(m[k][2] / 1024), k.replace(/\s+/g, " ").slice(0, 190)]; }), by = {}, st = {};
  for (const j of C.streamJobs || []) st[(j.boot ? "boot " : j.fn ? "" : "no builder ") + j.state] = (st[(j.boot ? "boot " : j.fn ? "" : "no builder ") + j.state] || 0) + 1;
  // the cars with a body: why each keeps it, and what hangs on it
  const why = {}, eye = C.camera && C.camera.position; for (const c of C.cityCars || []) {
    const g = c && c.group; if (!g) continue; let n = 0, men = 0; g.traverse(function (o) { n++; if (o.name === "character-model" || o.userData && o.userData.charRig) men++; }); if (n < 3) continue;
    const u = g.userData, r = u.carVisual && u.carVisual._cbzDoorRig, d = eye ? Math.hypot(c.pos.x - eye.x, c.pos.z - eye.z) : 0;
    const k = [d < 150 ? "near" : d < 500 ? "to 500 m" : "far", c._sleep ? "asleep" : c._proxy ? "proxy" : "awake", c.road ? "in traffic" : "parked", men && "men " + men, c.occ && c.occ.rigs && "rigs " + c.occ.rigs, r && r._made && "doors made", r && r.split && "doors open", u.paintHex == null && "no paint of record", c._emergency && "emergency", c.npcDriver && "driver", c._patrolCar && "patrol", c._routeDrive && "on a route", c._persist && "persists", c.mods && "mods", c.crumple && "dented", C.cityCarKeeps && !c._shed && !c._deferred && "keeps it: " + (C.cityCarKeeps(c) || "may go"), c._cargoFleet && "cargo", c._builtN != null && g.children.length !== c._builtN && "hung on " + (g.children.length - c._builtN)].filter(Boolean).join(", ");
    const w = why[k] || (why[k] = [0, 0]); w[0]++; w[1] += n;
  }
  by.cars = Object.keys(why).map(function (k) { return [why[k][0], why[k][1], k]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 40);
  by.pictures = C.texFreeAudit ? C.texFreeAudit() : null;
  by.most = L.slice().sort(function (a, b) { return b[1] - a[1]; }).slice(0, 40); by.places = L.slice().sort(function (a, b) { return b[2] - a[2]; }).slice(0, 25);
  by.jobs = st; by.pieces = C.pieceStats; by.looks = C.cityCarShedAudit ? C.cityCarShedAudit() : null; by.adopted = C.streamStats && C.streamStats.adopted;
  return by;
})()
