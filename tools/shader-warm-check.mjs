/* tools/shader-warm-check.mjs — the shader warm-up, checked on the real
   renderer with no browser.

   Runs the game's own three r187 bundle, its own core/fxwarm.js and its own
   systems/debris.js in a vm, on a WebGL context that draws nothing and counts
   everything (tools/lib/fake-gl.mjs). The driver's parallel link is a switch
   this check holds: a program is "still linking" until the check says it is
   done, and any question that would make a real driver wait for the link is
   counted (gl.fake.blocked). Counts only, never milliseconds.

   What it holds:
     A. the vendored three never waits for a link when asked not to
        (renderer.cbzDeferUnlinked): the object is left out, polled once a
        frame, drawn when the driver is done; a render target and the flag
        off behave as stock three;
     B. the declared warm sets (CBZ.warmSets) are worked through in bounded
        steps: per frame at most `issue` programs handed to the driver, at
        most `flight` in flight, at most `touch` first-use questions, one
        make() and never beside an issue; every set ends done;
     C. after the pump, firing every declared effect builds NO new program
        and blocks on nothing: the real debris pools, chips of every family,
        dust, glints, and stand-in declared sets;
     D. the walker tells two geometry layouts of one material apart (the hole
        that left the bomber's normal-less inlet to link at its first draw);
     E. an UNDECLARED effect is a miss in CBZ.shaderWarmAudit() with its type
        and name, the frame is not blocked for it, and it draws once linked;
     F. flags: SHADER_WARM off makes nothing and the effects are misses;
        SHADER_DEFER off waits for the link as stock three does;
     G. a duplicate set id is refused and reported;
     H. without KHR_parallel_shader_compile the pump still finishes inside
        its (slower) bounds;
     I. every warm set the effect modules declare has a unique id, and the
        ones this change added are all there (a static read of src/).

     nice -n 10 node tools/shader-warm-check.mjs      exit 0 = PASS, 1 = FAIL */
import { readFileSync, readdirSync, statSync } from "node:fs";
import vm from "node:vm";
import { fakeGL, fakeCanvas } from "./lib/fake-gl.mjs";
import { fakeDocument } from "./lib/fake-canvas.mjs";

const ROOT = new URL("../", import.meta.url);
const read = (f) => readFileSync(new URL(f, ROOT), "utf8");
const THREE_SRC = read("src/vendor/three.r187.js"), FXWARM_SRC = read("src/core/fxwarm.js"), DEBRIS_SRC = read("src/systems/debris.js");

let failed = 0;
const ok = (cond, what, got) => { if (!cond) failed++; console.log((cond ? "  ok    " : "  FAIL  ") + what + (got !== undefined ? "  [" + got + "]" : "")); };

/* One page: the bundle, a renderer on the counting context, a CBZ that is
   just enough of the game for fxwarm (and debris) to load, and a frame()
   that runs the always-hooks in order and then draws, as core/loop.js does. */
function page(o) {
  o = o || {};
  const ctx = vm.createContext({ console, Math, Date, performance, setTimeout, clearTimeout, queueMicrotask });
  ctx.window = ctx; ctx.self = ctx; ctx.document = fakeDocument();
  vm.runInContext(THREE_SRC, ctx, { filename: "three.r187.js" });
  const THREE = ctx.THREE;
  // (three tells a buffer's type with instanceof: arrays handed to it must be the page's own)
  THREE.F32 = vm.runInContext("Float32Array", ctx);
  const gl = fakeGL({ parallel: o.khr !== false });
  ctx.gl = gl; ctx.canvas = fakeCanvas(gl, 390, 844);
  const r = vm.runInContext("new THREE.WebGLRenderer({ canvas: canvas, context: gl })", ctx);
  r.debug.checkShaderErrors = false;
  const hooks = [];
  const CBZ = ctx.CBZ = {
    CONFIG: Object.assign({}, o.config), game: { state: "menu", mode: "city" }, renderer: r,
    isMobileDevice: true, deviceClass: "phone",
    onAlways(order, fn) { hooks.push([order, fn]); hooks.sort((a, b) => a[0] - b[0]); },
    onUpdate() {}, onReset() {}, onModeEnter() {}, floorAt: () => 0,
  };
  const scene = CBZ.scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xbbc9cf, 259, 480);
  const cam = CBZ.camera = new THREE.PerspectiveCamera(60, 390 / 844, 0.2, 5600);
  cam.position.set(0, 2, 10); cam.updateMatrixWorld();
  scene.add(new THREE.DirectionalLight(0xffffff, 1), new THREE.HemisphereLight(0xffffff, 0x444444, 1));
  CBZ.player = { pos: new THREE.Vector3(0, 0, 0) };
  if (o.debris) vm.runInContext(DEBRIS_SRC, ctx, { filename: "debris.js" });
  if (o.before) o.before(CBZ, THREE);
  if (!o.rendererOnly) vm.runInContext(FXWARM_SRC, ctx, { filename: "fxwarm.js" });
  // the driver: a program is linked `lag` frames after it was handed over
  const lag = o.lag == null ? 3 : o.lag, ages = [];
  const P = { ctx, THREE, gl, r, CBZ, scene, cam, frames: 0, maxNew: 0,
    frame(n) {
      for (let k = 0; k < (n || 1); k++) {
        const before = r.info.programs.length;
        for (let i = 0; i < hooks.length; i++) hooks[i][1](1 / 60);
        P.hookNew = r.info.programs.length - before;
        r.render(scene, cam);
        P.frames++;
        ages.push(gl.fake.programs.length);
        if (ages.length > lag) { const upTo = ages.shift(); for (let i = 0; i < upTo; i++) gl.fake.link(gl.fake.programs[i]); }
      }
    },
    audit() { return CBZ.shaderWarmAudit(); },
  };
  return P;
}
// the world a phone has at play start: a few ordinary lit things
function dress(P) {
  const T = P.THREE;
  P.scene.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshLambertMaterial({ color: 0x808080 })));
  P.scene.add(new T.Mesh(new T.SphereGeometry(1, 6, 4), new T.MeshStandardMaterial({ color: 0x406080 })));
}
function start(P) { P.frame(3); P.CBZ.game.state = "playing"; P.frame(3); P.gl.fake.reset(); }
// run until the pump has nothing left (or `max` frames), recording the most
// any one frame handed to the driver
function drain(P, max) {
  let worst = 0, n = 0;
  for (; n < (max || 1200); n++) {
    P.frame(1);
    if (P.hookNew > worst) worst = P.hookNew;
    const a = P.CBZ.shaderWarmAudit({ owners: false });
    if (n > 40 && a.sets.length && !a.pending.sets && !a.pending.flight && !a.pending.touch) break;
  }
  return { frames: n, worst };
}

// ---------------------------------------------------------------- A
console.log("A. three: an object whose program is still linking is left out, not waited for");
{
  // Exercise three in isolation here. fxwarm polls links on its own
  // multi-frame cadence, driven by the real hook loop in sections B onward.
  const P = page({ lag: 1e9, rendererOnly:true }), T = P.THREE, r = P.r, gl = P.gl;
  const mat = new T.MeshLambertMaterial({ color: 0xff0000 });
  for (let i = 0; i < 5; i++) P.scene.add(new T.Mesh(new T.BoxGeometry(1, 1, 1), mat));
  r.cbzDeferUnlinked = true;
  r.render(P.scene, P.cam);
  ok(gl.fake.blocked === 0 && gl.fake.draws === 0 && r.info.programs.length === 1, "first frame: program built, nothing drawn, nothing waited for", `blocked ${gl.fake.blocked} draws ${gl.fake.draws}`);
  ok((gl.fake.calls.completionStatus | 0) === 1, "five objects, one program: the driver is asked once a frame", gl.fake.calls.completionStatus | 0);
  gl.fake.reset(); r.render(P.scene, P.cam);
  ok(gl.fake.blocked === 0 && gl.fake.draws === 0, "still linking: still left out", `draws ${gl.fake.draws}`);
  gl.fake.linkAll(); gl.fake.reset(); r.render(P.scene, P.cam);
  ok(gl.fake.blocked === 0 && gl.fake.draws === 5, "linked: all five drawn that frame", `draws ${gl.fake.draws}`);
  gl.fake.reset(); r.render(P.scene, P.cam);
  ok((gl.fake.calls.completionStatus | 0) === 0, "a linked program is never asked again", gl.fake.calls.completionStatus | 0);
  const view = T.screenTarget(new T.WebGLRenderTarget(4,4));
  view.cityOpticsMain = true;
  const box = new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial());
  P.scene.add(box);
  gl.fake.reset(); r.setRenderTarget(view); r.render(P.scene, P.cam); r.setRenderTarget(null);
  ok(!gl.fake.blocked && gl.fake.draws === 5, "city camera with optics still defers unlinked surfaces", `blocked ${gl.fake.blocked} draws ${gl.fake.draws}`);
  P.scene.remove(box);
  view.dispose();
  const rt = new T.WebGLRenderTarget(4, 4);
  P.scene.add(new T.Mesh(new T.SphereGeometry(1, 6, 4), new T.MeshBasicMaterial({ color: 1 })));
  gl.fake.reset(); r.setRenderTarget(rt); r.render(P.scene, P.cam); r.setRenderTarget(null);
  ok(gl.fake.blocked > 0 && gl.fake.draws === 6, "a render target waits and draws everything (a bake is complete)", `blocked ${gl.fake.blocked} draws ${gl.fake.draws}`);
  r.cbzDeferUnlinked = false;
  P.scene.add(new T.Mesh(new T.SphereGeometry(1, 6, 4), new T.MeshPhongMaterial({ color: 1 })));
  gl.fake.reset(); r.render(P.scene, P.cam);
  ok(gl.fake.blocked > 0 && gl.fake.draws === 7, "switch off: stock three, the frame waits for the link", `blocked ${gl.fake.blocked}`);
  const Q = page({ khr: false, lag: 0 });
  Q.scene.add(new Q.THREE.Mesh(new Q.THREE.BoxGeometry(1, 1, 1), new Q.THREE.MeshLambertMaterial()));
  Q.r.cbzDeferUnlinked = true; Q.r.render(Q.scene, Q.cam);
  ok(Q.gl.fake.draws === 1, "no parallel-compile extension: nothing is ever left out", `draws ${Q.gl.fake.draws}`);
}

// the sets a test page declares: stand-ins and real pools, as the modules do
function declare(CBZ, T, bag) {
  const sets = CBZ.warmSets || (CBZ.warmSets = []);
  bag.made = {};
  bag.mats = {
    glare: () => new T.SpriteMaterial({ color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }),
    teeth: new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, transparent: true, side: T.DoubleSide, depthWrite: false }),
    room: new T.MeshBasicMaterial({ vertexColors: true }),
    shader: new T.ShaderMaterial({ vertexShader: "uniform float uA; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position * uA, 1.0); }", fragmentShader: "void main(){ gl_FragColor = vec4(1.0); }", uniforms: { uA: { value: 1 } } }),
    hull: [new T.MeshPhongMaterial({ color: 0x4a5238 }), new T.MeshPhongMaterial({ color: 0x222222, side: T.DoubleSide }), new T.MeshBasicMaterial({ color: 0x050505 })],
  };
  bag.teethGeo = new T.BoxGeometry(1, 1, 1);
  bag.teethGeo.setAttribute("color", new T.BufferAttribute(new T.F32(24 * 3), 3));
  bag.pool = null;
  const count = (id) => { bag.made[id] = (bag.made[id] || 0) + 1; };
  sets.push({ id: "t-glare", order: 12, make() { count("t-glare"); return [CBZ.warmStandIn(bag.mats.glare(), "", "s")]; } });
  sets.push({ id: "t-teeth", order: 13, make() {
    count("t-teeth");
    bag.pool = new T.InstancedMesh(bag.teethGeo, bag.mats.teeth, 32);
    bag.pool.instanceColor = new T.InstancedBufferAttribute(new T.F32(32 * 3).fill(1), 3);
    bag.pool.count = 0; bag.pool.visible = false; bag.pool.frustumCulled = false;
    CBZ.scene.add(bag.pool);
    return [bag.pool];
  } });
  sets.push({ id: "t-room", order: 14, make() { count("t-room"); return [CBZ.warmStandIn(bag.mats.room, "nc", "i"), CBZ.warmStandIn(bag.mats.shader, "", "p")]; } });
  // a machine: a group of parts, one of them on geometry with no normals
  sets.push({ id: "t-unit", order: 70, upload: false, ready: () => bag.unitReady === true, make() {
    count("t-unit");
    const g = new T.Group();
    g.add(new T.Mesh(new T.BoxGeometry(2, 1, 4), bag.mats.hull[0]), new T.Mesh(new T.PlaneGeometry(1, 1), bag.mats.hull[1]));
    const bare = new T.BufferGeometry(); bare.setAttribute("position", new T.BufferAttribute(new T.F32(9), 3));
    g.add(new T.Mesh(bare, bag.mats.hull[2]));
    return [g];
  } });
  sets.push({ id: "t-broken", order: 80, make() { count("t-broken"); throw new Error("provider threw"); } });
}
// the effects fire: the real things appear in the scene and are drawn
function fire(P, bag) {
  const T = P.THREE, S = P.scene;
  S.add(new T.Sprite(bag.mats.glare()));
  bag.pool.count = 4; bag.pool.visible = true;
  const rooms = new T.InstancedMesh(bag.teethGeo, bag.mats.room, 4); rooms.frustumCulled = false; S.add(rooms);
  const pg = new T.BufferGeometry(); pg.setAttribute("position", new T.BufferAttribute(new T.F32(30), 3));
  const pts = new T.Points(pg, bag.mats.shader); pts.frustumCulled = false; S.add(pts);
  const g = new T.Group();
  g.add(new T.Mesh(new T.BoxGeometry(2, 1, 4), bag.mats.hull[0]), new T.Mesh(new T.PlaneGeometry(1, 1), bag.mats.hull[1]));
  const bare = new T.BufferGeometry(); bare.setAttribute("position", new T.BufferAttribute(new T.F32(9), 3));
  const m3 = new T.Mesh(bare, bag.mats.hull[2]); m3.frustumCulled = false; g.add(m3);
  S.add(g);
}
function fireDebris(P) {
  const D = P.CBZ.debris;
  for (const shape of ["stone", "clod", "flake", "shard", "cube", "plank", "plate", "link", "wheel", "hatch"])
    D.bit(0, 2, 0, { shape, kind: shape === "shard" || shape === "cube" ? "glass" : "concrete", count: 6 });
  D.dust(0, 1, 0, {}); D.glints(0, 1, 0, { count: 8 });
}

// ---------------------------------------------------------------- B, C, D, E
console.log("B. the declared warm sets are worked through in bounded steps (phone limits, parallel link)");
{
  const bag = {};
  const P = page({ debris: true, before: (CBZ, T) => declare(CBZ, T, bag) }), T = P.THREE, gl = P.gl;
  dress(P);
  // D: one material, two layouts, both in the world at play start
  const twin = new T.MeshBasicMaterial({ color: 0x334455 });
  const bare = new T.BufferGeometry(); bare.setAttribute("position", new T.BufferAttribute(new T.F32(9), 3));
  const a = new T.Mesh(new T.BoxGeometry(1, 1, 1), twin), b = new T.Mesh(bare, twin);
  a.visible = b.visible = false; b.frustumCulled = false;
  P.scene.add(a, b);
  bag.unitReady = false;
  start(P);
  const L = P.CBZ.shaderWarmLimits();
  const boot = P.audit().boot;
  const run = drain(P);
  let A = P.audit();
  const state = Object.fromEntries(A.sets.map((s) => [s.id, s.state]));
  ok(A.khr === true && A.on === true && A.defer.on === true, "flags default on, parallel link seen", `khr ${A.khr}`);
  ok(["debris", "t-glare", "t-teeth", "t-room"].every((id) => state[id] === "done"), "every ready set ends done", JSON.stringify(state));
  ok(state["t-unit"] === "wait" && !bag.made["t-unit"], "a set that is not ready (unit file not on the page) is not made");
  ok(state["t-broken"] === "error" && A.sets.find((s) => s.id === "t-broken").error === "provider threw", "a provider that throws is reported and does not stop the rest");
  ok(A.peak.issue <= L.issue && run.worst <= 3, "never more than `issue` objects handed over in a frame", `peak ${A.peak.issue} of ${L.issue}; most programs in one frame ${run.worst}`);
  ok(A.peak.flight <= L.flight + 2, "programs in flight on the driver stay bounded", `peak ${A.peak.flight}, cap ${L.flight}`);
  ok(A.peak.touch <= L.touch && A.peak.make <= 1, "at most `touch` first-use questions and one make() a frame", `touch ${A.peak.touch} make ${A.peak.make}`);
  ok(gl.fake.blocked === 0, "the whole warm-up never waited for a link", `blocked ${gl.fake.blocked} ${gl.fake.blockedOn.slice(0, 3)}`);
  ok(A.misses.length === 0, "nothing the pump did is a miss", A.misses.length);
  ok(A.boot === boot && A.warmed >= 9, "programs filed: boot unchanged, the sets' programs warmed", `boot ${A.boot} warmed ${A.warmed} of ${A.programs}`);
  const dset = A.sets.find((s) => s.id === "debris");
  ok(dset.objects === 33 && dset.programs >= 5 && dset.bytes > 0, "debris: 29 pools, glints and 3 cut-piece stand-ins; buffers sent ahead (dust is systems/gpufx.js's own set)", `objects ${dset.objects} programs ${dset.programs} bytes ${dset.bytes}`);
  ok(P.scene.children.filter((o) => o.userData && (o.userData.debrisGrit || o.userData.debrisDust)).every((o) => o.visible === false), "the pools built ahead stay hidden until used (no empty draws)");
  bag.unitReady = true;
  P.frame(120); drain(P);
  A = P.audit();
  ok(A.sets.find((s) => s.id === "t-unit").state === "done" && bag.made["t-unit"] === 1, "the unit set is made once its file arrives", `made ${bag.made["t-unit"]}`);
  ok(Object.values(bag.made).every((n) => n === 1), "every provider's make() ran exactly once", JSON.stringify(bag.made));
  console.log("     cost fields the audit reports (ms are not asserted): " + Object.keys(A.cost).join(" "));

  console.log("C. then the effects fire: no new program, nothing waited for");
  const before = P.r.info.programs.length;
  gl.fake.reset();
  fire(P, bag); fireDebris(P);
  P.frame(6);
  A = P.audit();
  ok(P.r.info.programs.length === before, "declared sets and real debris (ten families, dust, glints): 0 new programs", `${before} -> ${P.r.info.programs.length}`);
  ok(A.misses.length === 0 && gl.fake.blocked === 0, "audit: no miss; no frame waited", `misses ${A.misses.length} blocked ${gl.fake.blocked}`);
  ok(A.defer.drawsHeld === 0, "nothing had to be left out of a frame", A.defer.drawsHeld);
  ok(P.scene.children.filter((o) => o.userData && o.userData.debrisGrit && o.visible).length >= 10, "used pools are shown");

  console.log("D. two geometry layouts of one material are two programs, both queued at play start");
  a.visible = b.visible = true;
  P.frame(3);
  ok(P.r.info.programs.length === before && P.audit().misses.length === 0, "boxed and normal-less mesh of one material: both already linked", `${before} -> ${P.r.info.programs.length}`);

  console.log("E. an undeclared effect: named in the audit, drawn late, never waited for");
  const rogue = new T.ShaderMaterial({ name: "rogue-fx", vertexShader: "void main(){ gl_Position = vec4(position, 1.0); }", fragmentShader: "void main(){ gl_FragColor = vec4(0.5); }" });
  const rm = new T.Mesh(new T.BoxGeometry(1, 1, 1), rogue); rm.name = "rogue-mesh"; rm.frustumCulled = false; P.scene.add(rm);
  gl.fake.reset();
  const d0 = gl.fake.draws;
  P.frame(1);
  A = P.audit();
  ok(A.misses.length === 1 && A.misses[0].type === "ShaderMaterial" && A.misses[0].name === "rogue-fx" && A.misses[0].held === true, "the miss carries type, name, frame and that the frame was spared", JSON.stringify(A.misses[0]));
  ok(/rogue-mesh/.test(A.misses[0].owner), "and an object that draws with it", A.misses[0].owner);
  P.frame(8);
  ok(gl.fake.blocked === 0 && P.audit().defer.drawsHeld > 0, "no frame waited; the object was left out while linking", `blocked ${gl.fake.blocked} held ${P.audit().defer.drawsHeld}`);
  const dA = gl.fake.draws; P.frame(1);
  const perFrame = gl.fake.draws - dA;
  rm.visible = false; const dB = gl.fake.draws; P.frame(1);
  ok(perFrame - (gl.fake.draws - dB) === 1, "once linked it is drawn every frame", `${perFrame} draws with it, ${gl.fake.draws - dB} without`);
  // a photograph waits
  const rogue2 = new T.ShaderMaterial({ name: "rogue-2", vertexShader: "void main(){ gl_Position = vec4(position, 1.0); }", fragmentShader: "void main(){ gl_FragColor = vec4(0.25); }" });
  const rm2 = new T.Mesh(new T.BoxGeometry(1, 1, 1), rogue2); rm2.frustumCulled = false; P.scene.add(rm2);
  const held = P.r.cbzDeferUnlinked; P.r.cbzDeferUnlinked = false; gl.fake.reset(); P.r.render(P.scene, P.cam); P.r.cbzDeferUnlinked = held;
  ok(gl.fake.blocked > 0, "with the switch held off (CBZ.renderFrame, a tool's grab) the picture waits and is complete", `blocked ${gl.fake.blocked}`);
}

// ---------------------------------------------------------------- F
console.log("F. the flags, read at run time");
{
  const bag = {};
  const P = page({ debris: true, config: { SHADER_WARM: false }, before: (CBZ, T) => declare(CBZ, T, bag) });
  dress(P); bag.unitReady = true; start(P);
  P.frame(300);
  let A = P.audit();
  ok(A.on === false && Object.keys(bag.made).length === 0 && A.warmed === 0, "SHADER_WARM off: no set is made, nothing warmed", `made ${Object.keys(bag.made).length} warmed ${A.warmed}`);
  fireDebris(P); P.frame(6);
  A = P.audit();
  ok(A.misses.length >= 4 && P.gl.fake.blocked === 0, "the same debris is then first built by draws (misses), still without a wait", `misses ${A.misses.length} blocked ${P.gl.fake.blocked}`);
  P.CBZ.CONFIG.SHADER_WARM = true;
  drain(P);
  ok(Object.keys(bag.made).length >= 4, "switched on mid-run: the pump starts", Object.keys(bag.made).length);

  const Q = page({ config: { SHADER_DEFER: false } });
  dress(Q); start(Q);
  Q.frame(60); Q.gl.fake.reset();
  Q.scene.add(new Q.THREE.Mesh(new Q.THREE.BoxGeometry(1, 1, 1), new Q.THREE.MeshPhongMaterial({ color: 3 })));
  Q.frame(1);
  A = Q.audit();
  ok(Q.gl.fake.blocked > 0 && A.misses.length === 1 && A.misses[0].held === false && A.defer.active === false, "SHADER_DEFER off: the frame waits for the link, and the audit says so", `blocked ${Q.gl.fake.blocked} held ${A.misses[0] && A.misses[0].held}`);
}

// ---------------------------------------------------------------- G
console.log("G. one owner per effect");
{
  const bag = {}; let second = 0;
  const P = page({ before: (CBZ, T) => { declare(CBZ, T, bag); CBZ.warmSets.push({ id: "t-glare", make() { second++; return []; } }); } });
  dress(P); bag.unitReady = true; start(P); drain(P);
  const A = P.audit();
  ok(A.dupes.length === 1 && A.dupes[0] === "t-glare" && second === 0, "a second set with a taken id is refused and listed", JSON.stringify(A.dupes));
  ok(new Set(A.sets.map((s) => s.id)).size === A.sets.length, "set ids in the audit are unique", A.sets.length);
}

// ---------------------------------------------------------------- H
console.log("H. a driver without the parallel-compile extension");
{
  const bag = {};
  const P = page({ khr: false, lag: 0, debris: true, before: (CBZ, T) => declare(CBZ, T, bag) });
  dress(P); bag.unitReady = true; start(P);
  const L = P.CBZ.shaderWarmLimits();
  const run = drain(P, 3000);
  const A = P.audit();
  ok(A.khr === false && A.pending.sets === 0 && A.pending.flight === 0, "the pump still finishes", `frames ${run.frames}`);
  ok(L.issue === 1 && L.every >= 2 && A.peak.issue <= 1 && A.peak.touch <= 1, "one program at a time, spaced out", `every ${L.every} frames, peak ${A.peak.issue}`);
  const before = P.r.info.programs.length;
  fire(P, bag); fireDebris(P); P.frame(4);
  ok(P.r.info.programs.length === before && P.audit().misses.length === 0, "and the effects then build nothing new", `${before} -> ${P.r.info.programs.length}`);
}

// ---------------------------------------------------------------- I
console.log("I. what the modules declare (a read of src/)");
{
  const files = [];
  (function walk(dir) {
    for (const f of readdirSync(new URL(dir, ROOT))) {
      const p = dir + f;
      if (f === "vendor") continue;
      if (statSync(new URL(p, ROOT)).isDirectory()) walk(p + "/"); else if (f.endsWith(".js")) files.push(p);
    }
  })("src/");
  const found = {};
  let pushes = 0;
  for (const f of files) {
    const s = read(f);
    if (s.indexOf("warmSets") < 0) continue;
    pushes += (s.match(/warmSets\s*\|\|\s*\(CBZ\.warmSets\s*=\s*\[\]\)\)\.push\(|sets\.push\(\{ id:/g) || []).length;
    const re = /\bid:\s*"([a-z0-9:_-]+)"\s*(?:\+\s*id)?\s*,\s*order:/g;
    let m;
    while ((m = re.exec(s))) {
      if (m[1] === "unit:" && /WARM_UNITS = \[([^\]]*)\]/.test(s)) {
        for (const u of RegExp.$1.split(",")) { const id = "unit:" + u.trim().replace(/"/g, ""); (found[id] || (found[id] = [])).push(f); }
      } else if (f !== "src/core/fxwarm.js" || m[1] !== "debris") (found[m[1]] || (found[m[1]] = [])).push(f);
    }
  }
  const want = ["debris", "volfx", "glass-teeth", "broken-window-rooms", "car-glass", "unit:m1_abrams", "unit:b2_spirit", "car-bodies", "car-pools", "water-fx", "fitout"];
  const ids = Object.keys(found);
  ok(want.every((id) => found[id] && found[id].length === 1), "each expected set is declared exactly once", want.filter((id) => !found[id] || found[id].length !== 1).join(",") || want.length + " sets");
  ok(ids.every((id) => found[id].length === 1), "no id is declared by two modules", ids.filter((id) => found[id].length > 1).join(",") || ids.length + " ids");
  ok(pushes >= ids.length - 1, "every declaration goes through CBZ.warmSets", `${pushes} pushes, ${ids.length} ids`);
  console.log("     " + ids.map((id) => id + " (" + found[id][0].replace("src/", "") + ")").join(", "));
  const b = read("tools/three/build.mjs");
  ok(/cbzDeferUnlinked/.test(b) && /cbzDeferUnlinked/.test(THREE_SRC), "the bundle's defer patch is in tools/three/build.mjs and in the committed bundle");
}

console.log(failed ? "\nFAIL: " + failed + " check(s)" : "\nPASS");
process.exit(failed ? 1 : 0);
