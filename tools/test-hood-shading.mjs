// Verify the actual interpolated shading across the bonnet. The centre line
// and the triangle's geometric normal both survived the old fender collapse.
import { carWorld } from "./lib/car-node.mjs";
import assert from "node:assert/strict";

let failures = 0;
for (const phone of [true, false]) {
  const W = carWorld({ phone }), { CBZ: C, THREE: T } = W;
  const ray = new T.Raycaster(undefined, new T.Vector3(0, -1, 0));
  const models = ["hatch", "vista", "pickup", "tesla-3", "tesla-y", "ferrari", "veyron", "porsche", "muscle"];
  let minUp = 1, minDot = 1, changed = 0, points = 0;
  for (const style of models) {
    const car = W.make(W.models.find(m => m.style === style));
    const cut = C.carBody.hoods.get(style).cut.front;
    const paint = [];
    car.group.traverseVisible(o => {
      if (!o.isMesh || !o.material._bodyPaint) return;
      paint.push(o);
      if (phone) {
        const g = o.geometry = o.geometry.clone(), n = g.attributes.normal;
        g._shared = true;
        g.setAttribute("normal", new T.BufferAttribute(Int8Array.from(n.array, v => Math.round(127 * v)), 3, true));
      }
    });
    const sample = () => {
      const result = [];
      for (let i = 0; i < 11; i++) for (const x of [-.57, -.47, -.25, .01, .25, .47, .57]) {
        ray.ray.origin.set(x, 4, cut.z0 + (i + .5) / 11 * (cut.z1 - cut.z0));
        const [h] = ray.intersectObjects(paint, false);
        assert.ok(h?.normal, style + " missing hood");
        result.push(h.normal.normalize());
      }
      return result;
    };
    const full = sample();
    const simplified = o => C.carLod.lodOf(o.geometry, C.carLod.relScale(o, car.group), o.material);
    paint.forEach(simplified);
    C.carLod.work(10000);
    for (const o of paint) o.geometry = simplified(o);
    assert.ok(paint.some(o => o.geometry._carLodSrc), style + " bypassed LOD");
    sample().forEach((n, i) => {
      const dot = full[i].dot(n);
      if (n.y < .75 || dot < .8) changed++;
      minUp = Math.min(minUp, n.y);
      minDot = Math.min(minDot, dot);
      points++;
    });
    W.scrap(car);
  }
  console.log(phone ? "phone" : "desktop", { models: models.length, points, minUp, minDot, changed });
  failures += changed;
}
assert.equal(failures, 0, "simplification shaded an upward hood like a side panel");
