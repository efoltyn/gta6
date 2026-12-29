// Sample real traffic paint, its simplified geometry and the distant triangles.
// Both games run far_forms in city mode. Frontier also installs CBZ.frontier.
import { carWorld } from "./lib/car-node.mjs";
import assert from "node:assert/strict";

const errors = [];
for (const frontier of [false, true]) {
  const W = carWorld({ phone: true }), { CBZ: C, THREE: T } = W;
  const game = frontier ? "Frontier" : "Gang City";
  if (frontier) C.frontier = {};
  W.ctx.innerHeight = 390;
  C.city = { arena: { root: C.scene } };
  C.sight = () => ({ ...C.camera.position, far: 400 });
  let step;
  C.onAlways = (n, fn) => { if (n === 999.55) step = fn; };
  W.load("src/frontier/far_car_shapes.js");
  W.load("src/frontier/far_forms.js");
  const F = C.farForms;
  const ray = new T.Raycaster(undefined, new T.Vector3(0, -1, 0));
  const a = new T.Vector3(), b = a.clone(), c = a.clone(), hit = a.clone();
  let worst = 0, mid = 0, count = 0, dark = 0, models = 0;
  for (const q of W.models.slice(0, C.cityEcon.CARS.length)) {
    const car = W.make(q), f = F.form(q.name);
    const cut = C.carBody.hoods.get(q.style)?.cut.front;
    if (!cut) { W.scrap(car); continue; }
    models++;
    const paint = [], tone = new T.Color();
    // Spinnaker's entire upper deck is a second lacquer, baked into the
    // vertex colours of the trim mesh (carspinnaker.js, C.upper).
    const twoTone = q.style === "spinnaker";
    const onPaint = h => h.object.material._bodyPaint || twoTone &&
      tone.fromBufferAttribute(h.object.geometry.attributes.color, h.face.a).getHex() === 0xd9d2c1;
    car.group.traverseVisible(o => {
      if (o.isMesh && (o.material._bodyPaint || twoTone && o.material.vertexColors && o.geometry.attributes.color)) paint.push(o);
    });
    // Couronne has a narrow vertical spine along the centre line. Stay
    // on the same strip of paint at all three detail levels.
    const x = q.style === "couronne" ? .04 : .015;
    const samples = [];
    for (let z = cut.z0 + .02; z < cut.z1; z += .04) {
      ray.ray.origin.set(x, 4, z);
      const top = ray.intersectObjects(paint, false).find(onPaint);
      assert.ok(top && top.normal.y > .6, q.name + " source normal at " + z);
      samples.push([z, top.point.y]);
      let y = -Infinity, kind;
      for (let t = 0; t < f.length; t += 13) {
        if (ray.ray.intersectTriangle(a.fromArray(f, t), b.fromArray(f, t+3), c.fromArray(f, t+6), true, hit) && hit.y > y) {
          y = hit.y; kind = f[t+12];
        }
      }
      if (kind !== 1) dark++;
      count++;
      worst = Math.max(worst, Math.abs(y - top.point.y));
    }
    // Phone normals are stored as normalized bytes. Compare the middle tier
    // through the same mesh raycast, after the decimator has picked its wedges.
    for (const o of paint) {
      const g = o.geometry.clone(), n = g.attributes.normal;
      g.setAttribute("normal", new T.BufferAttribute(Int8Array.from(n.array, x => Math.round(127*x)), 3, true));
      o.geometry = C.carLod.decimate(g, C.carLod.EPS) || g;
    }
    for (const [z, y] of samples) {
      ray.ray.origin.set(x, 4, z);
      const top = ray.intersectObjects(paint, false).find(onPaint);
      assert.ok(top && top.normal.y > .6, q.name + " simplified normal at " + z);
      mid = Math.max(mid, Math.abs(top.point.y - y));
    }
    W.scrap(car);
  }
  assert.ok(models >= 37 && count > 1100);
  if (dark || worst > .06 || mid > .05) errors.push(game + " hood surface");
  const car = W.make(W.models[3]);
  const view = (d, frames = 6) => {
    C.camera.position.z = d; C.camera.updateMatrixWorld();
    for (let i = 0; i < frames; i++) step(.1);
  };
  view(15);
  C.carBodyD2(car);
  const radius = Math.sqrt(C.carBodyBase());
  assert.ok(radius >= 60 && radius <= 150);
  let stacked = 0;
  for (const proxy of [false, true]) {
    car._proxy = proxy; car.group.visible = !proxy;
    view(radius * .9);
    if (F.has(car)) stacked++;
    view(radius + 2, 2);
    if (!(F.has(car) && !F.full(car))) errors.push(game + " missing fade");
    view(radius + 2);
    assert.ok(F.full(car));
    car._proxy = false; car.group.visible = false;
    view(radius + 5);
    assert.ok(F.full(car));
    car._proxy = proxy; car.group.visible = !proxy;
    view(radius * .85);
    if (F.has(car)) stacked++;
    view(15);
  }
  car._proxy = false; car.group.visible = true; car._crash = { on: true };
  view(radius + 5);
  assert.ok(!F.has(car));
  if (stacked) errors.push(game + " opaque overlap");
  console.log(game, { models, count, dark, worstCm: +(100*worst).toFixed(2), midCm: +(100*mid).toFixed(2), stacked });
}
assert.deepEqual(errors, []);
