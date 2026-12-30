/* tools/lib/car-node.mjs — EVERY CAR IN THE GAME, BUILT IN PLAIN NODE.

   The real pipeline (playercars.js, carparts.js, carbody.js, emergencykit.js,
   armored.js, fueltanker.js, race_car.js, vehicles.js's merge, look templates
   and baked doors) with crashdeform.js and enginebay.js on top, and nothing
   that needs a page. For tools/engine-bay-check.mjs and whoever has to look at
   a car's geometry without a browser.

     const W = carWorld();                      { CBZ, THREE, ctx, tick(dt) }
     const car = W.make(W.models[3]);           a car record standing at 0, 0
     W.models                                   [{ name, style, model }]      */
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";
const ROOT = process.env.CAR_ROOT ? process.env.CAR_ROOT + "/" : new URL("../../", import.meta.url).pathname;   // CAR_ROOT: another tree of the game
const read = (f) => readFileSync(ROOT + f, "utf8");
const ctx2d = () => new Proxy({}, {
  get: (t, k) => {
    if (k === "getImageData" || k === "createImageData") return (x, y, w, h) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4), width: w, height: h });
    if (k === "createLinearGradient" || k === "createRadialGradient" || k === "createPattern") return () => ({ addColorStop() {} });
    if (k === "measureText") return () => ({ width: 10 });
    return k in t ? t[k] : () => {};
  },
  set: (t, k, v) => { t[k] = v; return true; },
});
const el = () => ({ width: 1, height: 1, style: {}, getContext: () => ctx2d(), addEventListener() {}, toDataURL: () => "", appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {} } });

export function carWorld(o = {}) {
  const document = { createElement: el, createElementNS: el, addEventListener() {}, body: el(), documentElement: el(), getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] };
  const ctx = vm.createContext({ console, Math: Object.create(Object.getPrototypeOf(Math), Object.getOwnPropertyDescriptors(Math)), document, performance, setTimeout: () => 0, clearTimeout() {}, navigator: { userAgent: "node" }, location: { search: "" },
    URLSearchParams, URL, AbortController, AbortSignal, Headers: globalThis.Headers, Request: class { constructor(u) { this.url = u; } }, fetch: () => new Promise(() => {}), Float32Array, Int8Array, Int16Array, Uint8Array, Uint16Array, Uint32Array, Uint8ClampedArray, Map, Set, WeakMap, Proxy });
  let seed = 1234567; ctx.Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;     // the same car every run
  ctx.window = ctx; ctx.self = ctx;
  const ups = [];
  ctx.CBZ = { CONFIG: {}, game: { mode: "city", state: "playing" }, player: { pos: { x: 0, y: 0, z: 6 } }, onAlways() {}, onThirdDriving(ord, fn) { this.onUpdate(ord, fn); }, onUpdate(ord, fn) { ups.push([ord, fn]); }, on() {}, flags: {}, cityCars: [],
    isMobileDevice: !!o.phone, deviceClass: o.phone ? "phone" : "desktop" };
  ctx.CBZ.stepped = function* (fn, self, args) { return fn.steps ? yield* fn.steps.apply(self, args || []) : fn.apply(self, args || []); };      // (config.js)
  ctx.addEventListener = () => {}; ctx.removeEventListener = () => {}; ctx.requestAnimationFrame = () => 0;
  const CBZ = ctx.CBZ, load = (f) => { if (existsSync(ROOT + f)) vm.runInContext(read(f), ctx, { filename: f }); };
  load("src/vendor/three.r187.js");
  const THREE = ctx.THREE;
  CBZ.scene = new THREE.Scene(); CBZ.camera = new THREE.PerspectiveCamera(60, 1.7, 0.1, 500); CBZ.camera.position.set(0, 1.7, 6);
  for (const f of (o.files || []).concat(["src/core/daynight.js", "src/world/materials.js", "src/world/carfx.js", "src/city/economy.js", "src/city/carlamps.js", "src/city/carparts.js", "src/city/carbody.js", "src/city/carbench.js", "src/city/caratelier.js", "src/city/carfuria.js", "src/city/carkanzler.js", "src/city/carvista.js", "src/city/carsaetta.js", "src/city/carlido.js", "src/city/carobelisk.js", "src/city/carmassiv.js", "src/city/carspinnaker.js", "src/city/carschwinge.js", "src/city/carmenhir.js", "src/city/carcouronne.js", "src/city/carartiglio.js", "src/city/carhalcyon.js", "src/city/carmaratona.js", "src/city/carmeridian.js", "src/city/carwheels.js",
    "src/city/carseats.js", "src/city/cardash.js", "src/city/playercars.js", "src/city/enginebay.js", "src/city/crashdeform.js", "src/city/crashburst.js", "src/city/crashcabin.js", "src/city/crashparts.js", "src/city/emergencykit.js", "src/city/fueltanker.js", "src/city/buses.js", "src/city/fuel_hazards.js", "src/city/carfluids.js", "src/city/carlod.js", "src/city/cardyn.js", "src/city/crashphys.js", "src/city/standing.js", "src/city/overrun.js", "src/city/vehicles.js", "src/city/armored.js"])) load(f);
  const models = CBZ.cityEcon.CARS.map((m) => ({ name: m.name, style: CBZ.cityInferCarStyle(m), model: m }));
  const M = CBZ.emergencyKit.models, one = (m) => (Array.isArray(m) ? m[0] : m);
  for (const k of ["interceptor", "pursuit", "ambulance", "bearcat", "firetruck"]) { const m = one(M[k]); if (m) models.push({ name: k, style: CBZ.cityInferCarStyle(m), model: m }); }
  for (const s of ["semi", "armored", "tanker"]) models.push({ name: s, style: s, model: { name: s, detailStyle: s, body: s === "semi" ? "semi" : "truck", color: 0xb0b8c0, s: 1 } });
  return {
    CBZ, THREE, ctx, models, load,
    tick(dt, n = 1) { for (let i = 0; i < n; i++) for (const u of ups) if (u[0] > 37.8 && u[0] < 37.96) u[1](dt); },
    // run one updater by its order (38: vehicles.js's smoke and fire)
    update(order, dt, n = 1) { for (let i = 0; i < n; i++) for (const u of ups) if (u[0] === order) u[1](dt); },
    make(q, x = 0, z = 0) {
      let grp;
      const inf = CBZ.cityInferCarStyle;
      if (/^(semi|armored|tanker)$/.test(q.style)) CBZ.cityInferCarStyle = (m) => (m && (m.detailStyle || (m.model && m.model.detailStyle)) === q.style ? q.style : inf(m));
      try { grp = CBZ.cityBuildAmbientCarVisual(q.model); } finally { CBZ.cityInferCarStyle = inf; }
      grp.position.set(x, 0, z); CBZ.scene.add(grp); grp.updateMatrixWorld(true);
      const d = grp.userData.vehicleDims || { width: 2, length: 4.6, height: 1.5 };
      const car = { group: grp, pos: grp.position, heading: 0, v: 0, vx: 0, vz: 0, model: q.model, dims: d, engineHp: 100, color: q.model.color, crumple: 0 };
      { const bk = car._bk = grp.userData.bodyKind || { compact: "hatch", hatch: "hatch", suv: "suv", pickup: "pickup", van: "van", semi: "semi", armored: "truck", tanker: "truck", muscle: "muscle", coupe: "coupe" }[q.style] || (q.model && q.model.body) || "sedan";
        const own = CBZ.crashPhys && CBZ.crashPhys.BODY[q.style]; car.mass = CBZ.crashPhys ? CBZ.crashPhys.kg(own && own.own ? q.style : bk) / 1350 : { coupe: 0.9, muscle: 1.12, suv: 1.36, pickup: 1.44, van: 1.5, semi: 4.2, truck: 3, hatch: 0.96 }[bk] || 1.05; }
      CBZ.cityCars.push(car);
      return car;
    },
    scrap(car) { if (CBZ.cityCarImpactReset) CBZ.cityCarImpactReset(car); CBZ.scene.remove(car.group); CBZ.cityCars.splice(CBZ.cityCars.indexOf(car), 1); },
    // a straight hit on the nose (dir +1) or the tail (-1) at this speed
    crash(car, energy, dir = 1, x = 0) {
      const d = car.dims, z = dir * d.length / 2; car.vz = dir * energy;
      CBZ.cityCarImpact(car, { x: car.pos.x + x, y: d.height * 0.42, z: car.pos.z + z }, { x: 0, y: 0, z: -dir }, energy);
      car.vz = 0;
    },
  };
}
