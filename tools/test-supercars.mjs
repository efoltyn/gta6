// Build both games' player cars and dealer inventory without Chrome. The
// delivery driver, network transport and terrain are outside this test.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { carWorld } from "./lib/car-node.mjs";

// name, style, engine, price, seats, the axis its doors turn round
const coupes = [
  ["Albion Kestrel", "kestrel", "v12", 1125000, 2, "y"],
  ["Falcone Vortice", "vortice", "mid8", 1850000, 2, "x"],
  ["Vitesse Aurore", "aurore", "mid12", 3250000, 2, "x"],
  ["Vitesse Couronne", "couronne", "mid16w", 4800000, 2, "y"],
  ["Falcone Artiglio", "artiglio", "mid8h", 3600000, 2, "x"],
  ["Albion Halcyon", "halcyon", "long8", 13000000, 2, "y"],
  ["Falcone Maratona", "maratona", "v12c", 52000000, 2, "y"],
  ["Adler Meridian", "meridian", "v12", 7900000, 2, "y"],
];
const grand = [
  ["Albion Menhir", "menhir", "v12", 620000, 4, "y"],
  ["Albion Spinnaker", "spinnaker", "v12", 28000000, 4, "y"],
  ["Adler Schwinge", "schwinge", "i8", 142000000, 2, "z"],
];
const SIXTY = { halcyon: 7 };                             // seconds to 60 mph at the most: two tonnes and a blown straight eight of 1938

function dealers(W, frontier) {
  const { CBZ: C, THREE: T } = W;
  C.CITY = {};
  C.FRONTIER = frontier;
  C.steps = C.stepped = f => f;
  C.onUpdateSorted = () => {};
  if (frontier) {
    for (const f of ["world/land_skin", "frontier/world", "frontier/land", "frontier/towns", "frontier/carlots"]) W.load("src/" + f + ".js");
    const F = C.frontier, west = F.places.findIndex(p => p[0] === "Westhaven"), lay = F.layoutOf(west);
    const stock = [];
    F.forecourts({ root: C.scene }, {}, lay, stock);
    const lot = stock.filter(r => r.lot.pick.name === "GRAND MARQUE");
    for (const [name] of coupes.concat(grand)) {
      const pad = lot.find(r => r.model === name);
      assert.equal(pad.make(), C.cityEcon.carByName(name));
      for (const other of lot) if (pad !== other) assert.ok(Math.hypot(other.x - pad.x, other.z - pad.z) > 3);
    }
  } else {
    W.load("src/city/shopplans.js");
    W.load("src/city/buildings.js");
    const pads = [];
    const limited = C.cityEcon.CARS.filter(m => m.single && m.body === "coupe" && m.value >= 1000000);
    for (const [name] of coupes) assert.ok(limited.some(m => m.name === name), name + " has a dealer");
    for (let i = 0; i <= limited.length; i++) {
      const width = i === 1 ? 16 : 30;
      const b = { group: new T.Group(), w: width, d: 28, lbox() {} };
      C.cityFurnishShowroomFloor(b, "carlot", { nx: 0, nz: 1 }, 0, 0);
      pads.push(C.cityShowroomCars(b.group).map((r) => r.model));
    }
    const all = pads.flat().filter(m => m.single).map(m => m.name);
    assert.equal(new Set(all).size, all.length, "nobody on two floors");
    for (const [name] of coupes.concat(grand)) if (!C.isMobileDevice || name !== "Albion Menhir") assert.ok(all.includes(name), name + " on a dealer's floor");
  }
}

// CarDyn on level asphalt at 60 Hz. Sample the input and integrate the
// wheel speeds without a renderer or city traffic in the loop.
function run(C, c, style, fast) {
  const CD = C.carDyn, feel = C.cityFeelFor(style);
  const P = CD.params(C.cityCarDynamics(c, feel), feel.dyn);
  assert.equal(P.L, c.dims.wheelbase);
  const S = CD.newState(), dt = 1 / 60, mph60 = 26.8224;
  let time = 0, distance = 0;
  for (let i = 1; i <= 900; i++) {
    CD.step(S, { throttle: 1 }, P, dt);
    if (S.vx >= mph60 && !time) time = i * dt;
  }
  const brake = CD.newState();
  brake.vx = mph60;
  brake.gear = 3;
  for (let i = 0; i < 360 && brake.vx > 0.05; i++) {
    const initial = brake.vx;
    CD.step(brake, { brake: 1 }, P, dt);
    distance += (initial + brake.vx) * dt / 2;
  }
  assert.ok(time > 1 && time < (SIXTY[style] || (fast ? 5 : 5.6)) && S.vx > (fast ? 60 : 50) && brake.vx <= 0.05, style + " " + time.toFixed(2) + " s, " + S.vx.toFixed(1) + " m/s");
  return { time, distance, speed: S.vx };
}

for (const frontier of [false, true]) for (const phone of [false, true]) {
  const W = carWorld({ phone }), C = W.CBZ;
  dealers(W, frontier);
  C.net = { on() {}, onEv() {} };
  W.load("src/net/networld.js");
  W.load("src/city/phone_apps.js");
  W.load("src/frontier/far_car_shapes.js");
  const entries = C.phoneApps.carvanaList("cars", "desc"), orders = [], road = {};
  C.cityAssistant = { deliverNew(o, d) { orders.push([o, d]); return { ok: true }; } };
  for (const [name, style, engine, price, seats, axis] of coupes.concat(grand)) {
    const q = W.models.find(m => m.name === name), m = q.model;
    assert.equal(C.cityInferCarStyle(m), style);
    assert.equal(C.net.carModel(m), name);
    assert.equal(C.net.carModelOf(JSON.parse(JSON.stringify(C.net.carModel(m)))), m);
    assert.ok(C.carScreens[style]?.every(Number.isFinite) && Array.isArray(C.farCarShapes[name]));
    assert.ok(!C.cityPlayerCarStyles.includes(style), "keep saved style indices");
    const listing = entries.find(e => e.name === name);
    assert.equal(listing.price, price);
    assert.equal(listing.sub, m.specLine);
    assert.ok(existsSync(new URL("../" + listing.photo, import.meta.url)), listing.photo);
    C.game.cash = price - 1;
    assert.equal(C.phoneApps.carvanaBuy(listing.id).ok, false);
    C.game.cash = price;
    assert.equal(C.phoneApps.carvanaBuy(listing.id).ok, true);
    assert.equal(C.game.cash, 0);
    assert.equal(orders.length, 1);
    const [order, delivery] = orders.pop();
    assert.equal(order.name, name);
    assert.equal(order.color, m.color);
    assert.equal(delivery.dest, "kerb");
    const c = W.make(q);
    assert.equal(C.cityEcon.free(m), false);
    assert.equal(c.group.userData.carStyle, style);
    C.ensureCabin?.(c);
    C.carBench.tend(c.pos);
    assert.ok(c._hero?.pit?.parent, name + " near cockpit");
    assert.equal(C.engineBay.kindOf(c), engine);
    assert.equal(C.carSeats.of(c).seats.length, seats);
    let meshes = 0;
    c.group.traverseVisible(o => {
      if (!o.isMesh) return;
      meshes++;
      for (const a of Object.values(o.geometry.attributes)) assert.ok(a.array.every(Number.isFinite));
    });
    assert.ok(meshes > 0 && (!phone || meshes <= (coupes.some(q => q[1] === style) ? 22 : 30)), style + " " + meshes + " meshes");
    for (const door of ["FL", "FR"]) {
      assert.ok(C.carDoorPose(c, door, 1));
      const g = C.carDoorGroup(c, door);
      assert.ok(Math.abs(g.rotation[axis]) > (axis === "x" ? 0.7 : 0.8), style + " " + door);
      assert.ok(C.carDoorPose(c, door, 0));
    }
    for (const end of C.engineBay.isRear(engine) ? ["front", "rear"] : ["front"]) {
      const kind = end === "front" && C.engineBay.isRear(engine) ? "boot" : engine;
      assert.equal(C.carHoodSpec(c, end).kind, kind);
      assert.ok(C.carHoodPose(c, 1, end));
      assert.equal(C.carHoodState(c, end), "open");
      assert.ok(C.carHoodPose(c, 0, end));
      if (phone) for (const stage of [0, 1, 2, 3]) {
        const b = C.engineBay.build(C.engineBay.frameFor(c, end), kind, stage);
        assert.ok(b.tris > 0 && b.tris <= 2650, kind + " " + stage + ": " + b.tris);
      }
    }
    C.carBench.tend({ x: 0, y: 0, z: 32 });
    assert.ok(!c._hero.pit);
    road[style] = run(C, c, style, coupes.some(q => q[1] === style));
    const { time, distance } = road[style];
    console.log(frontier ? "Frontier" : "Gang City", phone ? "phone" : "desktop", style,
      meshes + " meshes", "0–60 mph", time.toFixed(2) + " s", "60–0 mph", distance.toFixed(1) + " m");
    W.scrap(c);
    assert.ok(C.cityEcon.free(m));
  }
  assert.ok(road.aurore.time < road.vortice.time && road.vortice.time < road.kestrel.time);
  assert.ok(road.vortice.distance < road.aurore.distance && road.aurore.distance < road.kestrel.distance);
}
