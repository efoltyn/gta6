/* No renderer or city. Validates the real Frontier surface generator, including
   loading-card batching, cache invalidation and the eight-row live budget. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const src = path => readFileSync(path, "utf8");
const current = src("src/frontier/land.js");
const reference = process.argv.find(x => x.startsWith("--reference="))?.slice(12);
const lib = src("src/world/land_skin.js");
const db = new Map();
const THREE = {
  DataTexture: class { constructor(data, width, height) { this.image = { data, width, height }; } },
  MeshLambertMaterial: class { constructor(opts) { Object.assign(this, opts); } }
};
function build(deviceClass, cardUp, source, cases, tint = 0xff8866) {
  let hits = 0, yields = 0;
  const C = {
    frontier: {}, deviceClass, cardUp,
    roadLook: { asphalt() { return { tint }; } },
    bakeGet(k, sig) { const e = db.get(k); if (e?.sig === sig) { hits++; return e.data; } },
    bakePut(k, sig, data) { db.set(k, { sig, data }); }
  };
  Function("window", "THREE", lib + "\n" + source)({ CBZ: C }, THREE);
  const start = performance.now();
  const hash = createHash("sha256");
  for (const [kind, width] of cases) {
    const it = C.frontier.streetSkinSteps(kind, width);
    let r;
    while (!(r = it.next()).done) yields++;
    const tex = r.value.map.image;
    assert.equal(tex.data.length, tex.width * tex.height * 4);
    assert.equal(C.frontier.streetSkin(kind, width), r.value);
    hash.update(tex.data);
  }
  return { ms: Math.round(performance.now() - start), yields, hits, digest: hash.digest("hex").slice(0, 16) };
}
const roads = [["avenue", 5.4], ["avenue", 4.6], ["slum", 3.8], ["country", 4]];
for (const device of ["desktop", "phone"]) {
  db.clear();
  const before = build(device, 0, reference ? src(reference) : current, roads);
  db.clear();
  const cold = build(device, 1, current, roads), repeat = build(device, 1, current, roads);
  assert.equal(before.yields, device === "phone" ? 252 : 508);
  assert.equal(cold.digest, before.digest);
  assert.equal(repeat.digest, before.digest);
  assert.equal(cold.hits, 0);
  assert.equal(repeat.hits, 4);
  assert.equal(repeat.yields, 0);
  const other = build(device, 1, current, [["avenue", 5.4]], 0xff1111);
  assert.equal(other.hits, 0);
  assert.equal(db.size, 4);
  console.log({ device, [reference ? "before" : "live"]: before, cold, repeat });
}
const rest = [["snow", 3.8], ["dirt", 5], ["setts", 4], ["marks"], ["tarmac"], ["lawn"], ["lane", 4], ["slabs"], ["trodden"], ["marl"], ["terrace"], ["gravel"]];
assert.equal(build("phone", 0, reference ? src(reference) : current, rest).digest, build("phone", 1, current, rest).digest);
