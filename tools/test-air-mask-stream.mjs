// Exercise the actual Three material classifier and fxwarm callbacks.
// Only link completion and the draw list are simulated. --before=REV
// runs the same flight against a second version of fxwarm.js from git.
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
const T = createRequire(import.meta.url)("../src/vendor/three.r187.js");
const source = readFileSync(new URL("../src/core/fxwarm.js", import.meta.url), "utf8");
const before = process.argv.find(s => s.startsWith("--before="))?.slice(9);

function flight(src, check) {
  let frame = 0, ready = 0, visits = 0, maxVisits = 0, duringLink = 0, unexpected = 0;
  const ticks = new Map(), props = new Map(), scene = new T.Scene(), links = [], times = [];
  const drawn = {opaque: [], transparent: [], transmissive: []};
  scene.fog = new T.Fog(0, 10, 500);
  const geom = new T.PlaneGeometry(1, 1);
  function ground(name, opts, mesh = geom) {
    const m = new T.MeshLambertMaterial(opts), o = new T.Mesh(mesh, m);
    o.name = name;
    o.userData.terrain = true;
    props.set(m, {currentProgram: {name}, _cbzFF: 4, fog: scene.fog});
    return o;
  }
  const r = {isWebGLRenderer: true, shadowMap: {enabled: false}, properties: props,
    extensions: {has: k => k === "KHR_parallel_shader_compile"},
    getContext: () => ({flush(){}}),
    renderLists: {get(s, i) {assert.equal(s, scene); assert.equal(i, 0); return drawn;}},
    compile(s) {
      s.traverse(o => {
        if (!(env.__cbzFragFlags & 1)) return;
        if (frame < ready) duringLink++;
        ready = frame + 7;
        links.push(o.name);
        const p = props.get(o.material);
        p._cbzFF = 5;
        p.currentProgram = {program: {}, isReady: () => frame >= ready, getUniforms() {unexpected++;}};
      });
    }};
  const CBZ = {CONFIG: {}, scene, camera: new T.PerspectiveCamera(), renderer: r,
    game: {mode: "city", state: "playing"}, player: {_aircraft: {}}, net: {active: true, players: new Map([[2, {}]])},
    onAlways: (k, f) => ticks.set(k, f)};
  const env = vm.createContext({window: {CBZ, THREE: T}, console, performance, __cbzFragFlags: 4,
    __cbzIsCutSurface(o, m) {visits++; return globalThis.__cbzIsCutSurface(o, m);}});
  vm.runInContext(src, env);
  const frames = n => {
    for (let i = 0; i < n; i++) {
      frame++;
      visits = 0;
      ticks.get(1.19)();
      const start = performance.now();
      ticks.get(1.3)(1 / 25);
      times.push(performance.now() - start);
      maxVisits = Math.max(maxVisits, visits);
      assert.equal(env.__cbzFragFlags, 4);
    }
  };
  // Prime the ordinary light signature exactly as a world queue would.
  CBZ.shaderQueue(new T.Group(), {full: true});
  const base = ground("runway"), fog = ground("farm", {alphaTest: 0.5, map: new T.Texture()});
  fog.visible = false;
  fog._cbzFogHid = true;
  const block = new T.Group(), later = ground("revealed", {transparent: true});
  block.visible = false;
  block.add(later);
  scene.add(base, fog, block);
  // Model a broad tree with 65k unrelated renderables. Share the geometry
  // and material like the city does. Count classifier calls per frame.
  const wall = new T.Mesh(geom, new T.MeshLambertMaterial());
  for (let i = 0; i < 65536; i++) scene.children.push(Object.create(wall));
  frames(140);
  const startup = times.splice(0);
  const parcel = new T.Group(), road = ground("parcel", {flatShading: true});
  const excluded = ground("exempt", {flatShading: true, color: 0xff0000});
  excluded.material.defines = {CBZ_NOMASK: 1};
  parcel.add(road, excluded, road.clone());
  scene.add(parcel);
  CBZ.shaderQueue(parcel, {full: true});
  frames(30);
  // New draw from a previously hidden group. No stream call this time.
  block.visible = true;
  for (let i = 0; i < 777; i++) drawn.opaque.push({object: wall, material: wall.material});
  drawn.transparent.push({object: later, material: later.material});
  frames(30);
  // A replaced material and an alternate vertex layout on a shared one.
  later.material.dithering = true;
  later.material.needsUpdate = true;
  const tri = new T.Mesh(new T.BufferGeometry(), base.material);
  tri.name = "other-layout";
  tri.userData.roadPaint = true;
  drawn.opaque.push({object: tri, material: tri.material});
  frames(200);
  const expected = ["runway", "farm", "parcel", "revealed", "revealed", "other-layout"];
  assert.equal(unexpected, 0);
  assert.equal(duringLink, 0);
  for (const p of props.values()) assert.equal(p._cbzFF, 4);
  if (check) {
    assert.deepEqual([...links].sort(), expected.sort());
    assert(maxVisits <= 2048 + 128);
  }
  const p95 = a => +a.sort((a,b) => a-b)[Math.floor(a.length * .95)].toFixed(3);
  return {links, missed: expected.length - links.length, maxVisits,
    peakStartupMs: +Math.max(...startup).toFixed(3), startupP95Ms: p95(startup), rollingP95Ms: p95(times)};
}
// A streamed root must include its own mesh, but a lamp fitting within
// the active budget has no reason to re-walk a whole city for its lights.
function settle(src, check) {
  let walks = 0;
  const scene = new T.Scene(), geometry = new T.PlaneGeometry(), camera = new T.PerspectiveCamera();
  const drawLights = [];
  scene.add(new T.DirectionalLight(), new T.PointLight(), new T.SpotLight());
  const wall = new T.Mesh(geometry, new T.MeshLambertMaterial());
  for (let i = 0; i < 65536; i++) scene.children.push(Object.create(wall));
  const visit = scene.traverseVisible;
  scene.traverseVisible = function (fn) { walks++; visit.call(this, fn); };
  const renderer = {isWebGLRenderer: true, shadowMap: {enabled: true},
    compile(s) {
      let count = 0;
      s.traverseVisible(o => { if (o.isLight) count++; });
      s.traverse(() => drawLights.push(count));
    }};
  const CBZ = {CONFIG: {LIGHT_COUNT_PIN: true, LIGHT_BUDGET_POINT: 1, LIGHT_BUDGET_SPOT: 1},
    scene, camera, renderer, onAlways(){}, lightPinApply(){}};
  vm.runInNewContext(src, {window: {CBZ, THREE: T}, console, performance});
  const opts = {full: true, streamed: true};
  CBZ.shaderQueue(new T.Group(), {full: true});
  assert.equal(walks, 1);
  const start = performance.now();
  for (let j = 0; j < 32; j++) {
    const parcel = new T.Group();
    const m = new T.MeshLambertMaterial();
    m.defines = {TEST_PARCEL: j};
    const lamp = new T.PointLight();
    lamp.layers.mask = 0; // outside the ranked budget
    parcel.add(new T.Mesh(geometry, m), lamp);
    scene.add(parcel);
    CBZ.shaderQueue(parcel, opts);
  }
  const elapsed = +(performance.now() - start).toFixed(3), repeated = walks - 1;
  assert.deepEqual(drawLights, Array(32).fill(3));
  if (check) assert.equal(repeated, 0);
  function refresh(root, options = opts) {
    const n = walks;
    CBZ.shaderQueue(root, options);
    assert.equal(walks, n + 1);
  }
  const changed = new T.Group(), m = new T.MeshLambertMaterial({flatShading:true});
  changed.add(new T.HemisphereLight(), new T.Mesh(geometry, m));
  scene.add(changed);
  refresh(changed);
  assert.equal(drawLights.at(-1), 4);
  const shadow = new T.SpotLight(); shadow.castShadow = true;
  refresh(shadow);
  camera.layers.enable(2);
  refresh(new T.Group());
  CBZ.CONFIG.LIGHT_BUDGET_POINT++;
  refresh(new T.Group());
  refresh(new T.Group(), {full: true});
  CBZ.CONFIG.LIGHT_COUNT_PIN = false;
  refresh(new T.Group());
  return {worldScansFor32Parcels: repeated, settleMs: elapsed};
}
function run(label, src, check) { console.log(label, JSON.stringify({...flight(src, check), ...settle(src, check)})); }
if (before) run(before, execFileSync("git", ["show", before + ":src/core/fxwarm.js"], {encoding:"utf8"}), false);
run("current", source, true);

// Exercise an actual Three material's first draw with a crater already
// open. Keeping the newly cached program but discarding its uniform table
// crashes that draw inside Three's clippingPlanes setup.
async function coldDraw() {
  const {fakeGL, fakeCanvas} = await import("./lib/fake-gl.mjs");
  globalThis.self = globalThis;
  const gl = fakeGL({parallel:true});
  const renderer = new T.WebGLRenderer({canvas:fakeCanvas(gl), context:gl});
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(60,1,0.1,200);
  const ticks = new Map();
  scene.fog = new T.Fog(0,10,150);
  camera.position.set(0,1,4); camera.lookAt(0,0,0);
  const CBZ = {CONFIG:{}, scene, camera, renderer, game:{mode:"city",state:"playing"},
    player:{_aircraft:{}}, onAlways:(k,fn)=>ticks.set(k,fn),
    groundSkin({name, extra}) {
      const m = new T.MeshLambertMaterial(extra);
      m.name = name; m.userData.groundSkin = true;
      return m;
    }};
  const ctx = vm.createContext({window:{CBZ,THREE:T}, console, performance, globalThis});
  vm.runInContext(readFileSync(new URL("../src/core/groundmask.js",import.meta.url),"utf8"),ctx);
  vm.runInContext(source,ctx);
  const slab = new T.Mesh(new T.PlaneGeometry(3,3),new T.MeshLambertMaterial());
  slab.userData.worldSurface = true;
  slab.rotation.x = -Math.PI/2;
  scene.add(slab);
  for (let i = 0; i < 18; i++) {
    ticks.get(1.19)(); ticks.get(1.3)(1/25);
    if (i%3 === 2) gl.fake.linkAll();
  }
  assert.equal(gl.fake.blocked,0);
  assert.equal(CBZ.groundMaskApply([{x:0,y:0,z:0,r:0.5}]).length,1);
  const material = CBZ.groundSkin({name:"farmland-ground", extra:{map:new T.Texture(),alphaTest:0.5}});
  const farm = new T.Mesh(slab.geometry, material);
  farm.rotation.x = slab.rotation.x;
  scene.add(farm);
  renderer.render(scene,camera);
  assert.equal(gl.fake.blocked,0);
  assert.equal(renderer.info.programs.filter(p => p.cbzDrawn && (p.cbzFragFlags&1)).length,2);
}
await coldDraw();
