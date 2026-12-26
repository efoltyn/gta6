// node tools/test-port-dawn-flight.mjs [--desktop]
// The renderer can reject an entire city while metroAudit still reports every tile drawn.
// Retain building IDs before upload, then check the actual main-camera submissions.
import assert from "node:assert/strict";
import {loadGame, startRun} from "./lib/city-node.mjs";

const device = process.argv.includes("--desktop") ? "desktop" : "phone";
// Desktop asset loaders use relative URLs. Resolve them as the page would
// before city-node's stub fetch receives them.
globalThis.Request = class extends Request {
  constructor(input, init) {
    super(typeof input === "string" ? new URL(input, "http://localhost/") : input, init);
  }
};
const G = loadGame({device, frontier: true}), {CBZ: C, THREE: T} = G;
const ids = new WeakMap(), upload = C.gpuOnlyAttrs;
C.gpuOnlyAttrs = function (g) {
  const id = g.attributes?.aFarId;
  if (id) ids.set(g, new Set(id.array));
  return upload.apply(this, arguments);
};
C.studio ||= {};
C.studio.root = "src/";
const loading = C.milModels.load(["b2_spirit"]);
for (let i=0; i<100 && !C.milModels.has("b2_spirit"); i++) await G.play(1);
await loading;
const arena = await startRun(G, {origin:"pilot", plane:"B-2 SPIRIT"});
for (let i=0; i<180; i++) {
  await G.play(1);
  const a = C.metroAudit().built;
  if (a && a.tiles === a.farBuilt && C.player._aircraft) break;
}
const plane = C.player._aircraft, cam = C.camera;
assert.equal(plane?.group.userData.unitId, "b2_spirit");
const town = C.frontier.towns.find(t=>t.name==="Port Dawn");
const {minX,maxX,minZ,maxZ} = town.layout.rect;
const townBuildings = C.metroBuiltRecords().filter(r=>!r.gone && r.x>=minX && r.x<=maxX && r.z>=minZ && r.z<=maxZ);
assert.ok(townBuildings.length >= 200, "missing island lots");

// The observed stale sphere came from measuring the first populated tile while
// the rest were empty. Recreate that order even on a fast machine.
const parent = arena.root.getObjectByName("metro-built");
const test = new T.Group();
Object.assign(test.userData, parent.userData);
test.add(new T.Mesh(new T.BoxGeometry(20,20,20)), new T.Mesh(new T.BufferGeometry()));
C.subtreeSphere(test);
test.children[1].position.set(town.x,0,town.z);
test.children[1].geometry = new T.BoxGeometry(20,20,20);
const bounds = C.subtreeSphere(test);
assert.ok(bounds.dyn || Math.hypot(bounds.x-town.x,bounds.z-town.z) <= bounds.r, "partial metro sphere reused");

const submitted = new Set(), renderer = C.renderer, direct = renderer.renderBufferDirect;
renderer.renderBufferDirect = function(camera,scene,geo,mat,obj) {
  if (camera === cam && obj?.userData.metroFar) for (const id of ids.get(geo) || []) submitted.add(id);
  return direct.apply(this,arguments);
};
// Aim after the aircraft camera and before sight, fog, viewscope and Three's frustum pass.
let height, offset;
C.onAlways(93.8, ()=>{
  cam.position.set(town.x,height,town.z-offset);
  cam.lookAt(town.x,0,town.z+.01);
  cam.updateMatrixWorld(true);
});
C.always.sort((a,b)=>a.order-b.order);
for ([height,offset] of [[1750,3300],[1750,0],[614,0],[300,750],[3000,0]]) {
  G.clock.skew += 1800;
  for (let i=0; i<5; i++) {
    plane.pos.set(town.x,height,town.z-offset);
    plane.group.position.copy(plane.pos);
    C.player.pos.copy(plane.pos);
    submitted.clear();
    await G.play(1);
  }
  const view = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
  const roofs = townBuildings.filter(r=>view.containsPoint(new T.Vector3(r.x,r.fab.h,r.z)));
  const drawn = roofs.filter(r=>submitted.has(r.slot) && r.ready<1 && !r.gone);
  G.print(device, height+"m up", offset+"m ahead", drawn.length+"/"+roofs.length, "roof centers submitted");
  assert.ok(roofs.length>=100 && C.sight().airborne, "invalid flyover camera");
  assert.equal(drawn.length, roofs.length, "a visible roof had no far draw");
}
assert.deepEqual(G.errors, []);
