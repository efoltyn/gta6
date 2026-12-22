/* tools/drive-keys.js — PUTS YOU AT THE WHEEL. Paste into the page's console (or run with scenes.mjs --file), then press keys.

     drive("van")            the car, on the straightest dry road near you
     drive("sports", "sand") on the open ground beside it, if the country there is sand
     drive("saloon", "snow") on the snow town's main street (Frontier)
     drive("suv", "wet")     the same road in heavy rain
   Cars: hatch saloon sports muscle suv van.   ground() says what is under you and what it holds. */
(() => {
  const C = window.CBZ, P = C.player, NAME = { hatch: "Kotori Pip", saloon: "Bison Vista", sports: "Adler 901 Turbo", muscle: "Bison Stampede", suv: "Bison Frontier", van: "Bison Hauler" }, Y = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0);
  window.ground = () => { const c = P._vehicle; if (!c) return "you are not in a car"; const g = C.ground.under(c), S = c._dyn || {}; return g.kind + ", holds " + g.mul.toFixed(2) + " of a dry road; " + Math.round(Math.abs(c.v || 0) * 2.237) + " mph, " + Math.round(Math.abs(S.lt || 0) * 100) + "% of the inner weight out"; };
  window.drive = (what, where) => {
    const m = C.cityEcon.CARS.find((q) => q.name === (NAME[what] || what)); if (!m) return "no such car";
    const A = C.city.arena; let x, z, h;
    if (where === "snow") { const t = ((C.frontier || {}).towns || []).find((q) => q.layout && ((q.layout.def || {}).surface || {}).street === "snow"); if (!t) return "no snow town in this world: open the page with frontier=1"; const l = t.layout.lanes.find((q) => q.main) || t.layout.lanes[0], a = l.pts[0], b = l.pts[Math.min(6, l.pts.length - 1)]; x = a[0]; z = a[1]; h = Math.atan2(b[0] - a[0], b[1] - a[1]); }
    else { const R = (A.roads || []).filter((r) => r.len > 180 && !(r.deckLo != null) && !r.elevated && (where !== "sand" || C.ground.at(r.vertical ? r.x + (r.w || 18) / 2 + 9 : r.x, r.vertical ? r.z : r.z + (r.w || 18) / 2 + 9) === "sand")).sort((p, q) => Math.hypot(p.x - P.pos.x, p.z - P.pos.z) - Math.hypot(q.x - P.pos.x, q.z - P.pos.z)), r = R[0]; if (!r) return "no such road in this world"; const off = where === "sand" ? (r.w || 18) / 2 + 9 : -3; x = r.vertical ? r.x + off : r.x - r.len / 2 + 20; z = r.vertical ? r.z - r.len / 2 + 20 : r.z + off; h = r.vertical ? 0 : Math.PI / 2; }
    if (where === "wet" && C.weatherDrive) C.weatherDrive({ rain: 1, snow: 0, pool: 0.02 }, 600);
    if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); P.pos.set(x, Y(x, z), z); const c = C.cityAddParkedCar(x, z, h, { model: m }); if (!c) return "it would not stand there"; c.owned = true; C.cityEnterVehicle(c); return c.model.name + " on " + C.ground.at(x, z) + ". W drives, S brakes, A and D steer, SPACE locks the rear wheels.";
  };
  return window.__cs ? JSON.stringify({ ready: true, said: drive(...String(window.__cs).split("+")), ground: window.ground() }) : "drive(\"van\")";
})()
