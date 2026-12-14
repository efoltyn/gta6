#!/usr/bin/env node
// Deterministic regression gate for the shared Gang City character traversal.
// This executes physics.js in a tiny VM world, so obstacle geometry, reach,
// landing safety, car orientation, and trajectory completion are tested without
// relying on a particular city spawn or camera angle.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const physicsPath = path.join(root, "src/systems/physics.js");
const physicsSource = await readFile(physicsPath, "utf8");

function vec3(x = 0, y = 0, z = 0) {
  return {
    x, y, z,
    set(nx, ny, nz) { this.x = nx; this.y = ny; this.z = nz; return this; },
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; },
  };
}

function rotation() {
  return {
    x: 0, y: 0, z: 0,
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; },
  };
}

function rig(height = 1.82) {
  return {
    metric: { height },
    group: { position: vec3(), rotation: rotation(), scale: vec3(1, 1, 1) },
    model: { rotation: rotation() },
  };
}

function actor(x = 0, z = 0) {
  return {
    pos: vec3(x, 0, z),
    radius: 0.5,
    grounded: true,
    speed: 0,
    vy: 0,
  };
}

class TestBox3 {
  constructor() {
    this.min = { x: 0, y: 0, z: 0 };
    this.max = { x: 0, y: 0, z: 0 };
  }
  setFromObject(ref) {
    const b = ref._testBounds;
    this.min = { ...b.min };
    this.max = { ...b.max };
    return this;
  }
  isEmpty() {
    return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z;
  }
}

const updates = [];
const playerRig = rig();
const CBZ = {
  now: 0,
  game: { mode: "city" },
  CONFIG: { PLAYER_SLIDE: false, PLAYER_PRONE: false },
  TUNE: {
    walkSpeed: 6.4,
    crouchSpeed: 2.4,
    jumpVel: 8.2,
    gravity: 22,
  },
  player: {
    pos: vec3(),
    radius: 0.55,
    grounded: true,
    speed: 0,
    vy: 0,
    stamina: 100,
  },
  playerChar: playerRig,
  keys: {},
  cam: { yaw: Math.PI },
  feelDt: 0.016,
  colliders: [],
  platforms: [],
  cityCars: [],
  animChar() {},
  lerpAngle(a, b, t) { return a + (b - a) * t; },
  damp(a, b, rate, dt) { return a + (b - a) * (1 - Math.exp(-rate * dt)); },
  floorAt() { return 0; },
  // physics.js landingClear asks this (world/water_survival.js owns it in the game)
  islandModeOn() { return false; },
  onUpdate(order, fn) { updates.push({ order, fn }); },
  sfx() {},
};

const context = vm.createContext({
  window: { CBZ, THREE: { Box3: TestBox3 } },
  performance: { now: () => CBZ.now },
});
vm.runInContext(physicsSource, context, { filename: physicsPath });

assert.ok(CBZ.characterTraversal, "physics.js must publish the shared traversal capability");
assert.ok(updates.some((u) => u.order === 10), "player physics update must still register");

function world(colliders, cars = []) {
  CBZ.colliders.splice(0, CBZ.colliders.length, ...colliders);
  CBZ.cityCars.splice(0, CBZ.cityCars.length, ...cars);
  CBZ.markCollidersDirty();
}

function box(y1, minZ = 1.15, maxZ = 2.05, extra = {}) {
  return {
    minX: -1.2, maxX: 1.2,
    minZ, maxZ,
    y0: 0, y1,
    _city: true,
    ...extra,
  };
}

function finish(a, r) {
  let frames = 0;
  while (a._traversal && frames++ < 80) {
    CBZ.now += 50;
    CBZ.characterTraversal.step(a, r, 0.05, false);
  }
  assert.ok(frames < 80, "traversal must finish in a bounded time");
  assert.equal(a._traversal, null, "trajectory must release transform ownership");
  assert.equal(r.traversePose, null, "animation ownership must clear on landing");
}

// A running body clears a waist-high solid instead of performing the old
// vertical-only jump into its near face.
{
  const obstacle = box(0.92);
  world([obstacle]);
  const a = actor(), r = rig();
  const state = CBZ.characterTraversal.start(a, r, 0, 1, {
    speed: 7, radius: a.radius, running: true, allowTop: false, cars: false,
  });
  assert.equal(state && state.kind, "vault");
  assert.ok(["speed", "kong"].includes(state.style),
    "ordinary forward Jump must traverse without spending a sprint lazy vault");
  finish(a, r);
  assert.ok(a.pos.z > obstacle.maxZ + a.radius,
    "vault landing must clear the obstacle's far collision face");
  assert.equal(a.pos.y, 0);
}

// The canonical player owner must translate an actual W+Space input frame into
// that same shared traversal state. Shift is an acrobatic modifier, never a
// requirement for getting past a solid.
{
  const obstacle = box(0.96);
  world([obstacle]);
  CBZ.player.pos.set(0, 0, 0);
  CBZ.player.grounded = true;
  CBZ.player.dead = false;
  CBZ.player.driving = false;
  CBZ.player.ko = 0;
  CBZ.player.vy = 0;
  CBZ.player.stamina = 100;
  playerRig.group.position.copy(CBZ.player.pos);
  CBZ.keys.w = true;
  CBZ.keys.shift = false;
  CBZ.keys[" "] = true;
  updates.find((u) => u.order === 10).fn(0.016);
  assert.equal(CBZ.player._traversal && CBZ.player._traversal.kind, "vault",
    "W+Space without Shift must enter traversal instead of a vertical-only jump");
  assert.notEqual(CBZ.player._traversal && CBZ.player._traversal.style, "lazy",
    "walking/running Jump without Shift must use a controlled vault");
  CBZ.keys.w = false;
  CBZ.keys.shift = false;
  CBZ.keys[" "] = false;
  finish(CBZ.player, playerRig);
  assert.ok(CBZ.player.pos.z > obstacle.maxZ + CBZ.player.radius);
}

// NPC run gait is an explicit input. Their human-scale speed is lower than the
// player tune, but a fleeing/running NPC must still choose a flowing vault.
{
  world([box(0.86)]);
  const slowA = actor(), slowR = rig();
  const withoutRunGait = CBZ.characterTraversal.probe(slowA, slowR, 0, 1, {
    speed: 3, radius: slowA.radius, allowTop: false, cars: false,
  });
  assert.equal(withoutRunGait && withoutRunGait.kind, "mantle");
  const runA = actor(), runR = rig();
  const withRunGait = CBZ.characterTraversal.probe(runA, runR, 0, 1, {
    speed: 3, radius: runA.radius, running: true, allowTop: false, cars: false,
  });
  assert.equal(withRunGait && withRunGait.kind, "vault");
  assert.notEqual(withRunGait && withRunGait.style, "lazy");
}

// A ledge above jump height but within hand reach becomes a two-hand mantle.
{
  const obstacle = box(2.12, 1.15, 1.72);
  world([obstacle]);
  const a = actor(), r = rig();
  const state = CBZ.characterTraversal.start(a, r, 0, 1, {
    speed: 7, radius: a.radius, running: true, allowTop: false, cars: false,
  });
  assert.equal(state && state.kind, "mantle");
  assert.ok(state.hangY > 0, "mantle must include a raised hang/contact phase");
  assert.ok(Number.isFinite(state.ledgeX) && Number.isFinite(state.ledgeZ),
    "mantle animation must receive the actual near-edge hand target");
  CBZ.characterTraversal.step(a, r, state.duration * 0.32, false);
  assert.ok(Number.isFinite(state.rootY), "mantle pose must receive the live root height");
  finish(a, r);
  assert.ok(a.pos.z > obstacle.maxZ + a.radius);
}

// A wall above the rig's believable reach is rejected; traversal must not grant
// a superhero climb.
{
  world([box(2.52)]);
  const a = actor(), r = rig();
  const state = CBZ.characterTraversal.probe(a, r, 0, 1, {
    speed: 8, radius: a.radius, running: true, allowTop: true, cars: false,
  });
  assert.equal(state, null);
}

// A broad climbable solid receives the player on top. The temporary support
// record keeps ordinary ground following stable until the player steps off.
{
  const obstacle = box(1.08, 1.15, 6.0);
  world([obstacle]);
  const a = actor(), r = rig();
  const state = CBZ.characterTraversal.start(a, r, 0, 1, {
    speed: 7, radius: a.radius, running: true, allowTop: true, cars: false,
  });
  assert.equal(state && state.kind, "mantle");
  assert.equal(state.landOnTop, true);
  finish(a, r);
  assert.equal(a.pos.y, obstacle.y1);
  assert.equal(CBZ.characterTraversal.surfaceY(a, a.pos.x, a.pos.z, 0), obstacle.y1);
  assert.equal(CBZ.characterTraversal.surfaceY(a, 9, 9, 0), 0,
    "support must release when the actor leaves the top");
}

// Real, nearly-stationary city cars can be crossed side-on. A normal Jump uses
// a controlled speed vault; a committed sprint unlocks the two-beat lazy / hood-slide vault.
// Their long axis and moving traffic remain non-traversable.
{
  const parkedCar = {
    pos: vec3(0, 0, 2),
    heading: Math.PI / 2,
    v: 0, vx: 0, vz: 0,
    dims: { width: 2.0, length: 4.4, height: 1.42 },
    group: { position: vec3(0, 0, 2), rotation: rotation() },
  };
  world([], [parkedCar]);
  const normalA = actor(), normalR = rig();
  const normal = CBZ.characterTraversal.start(normalA, normalR, 0, 1, {
    speed: 8, radius: normalA.radius, running: true, allowTop: false, cars: true,
  });
  assert.equal(normal && normal.kind, "vault");
  assert.notEqual(normal.style, "lazy",
    "a parked car must not trigger a sprint lazy vault when the actor was not sprinting");
  finish(normalA, normalR);

  const a = actor(), r = rig();
  const state = CBZ.characterTraversal.start(a, r, 0, 1, {
    speed: 8, radius: a.radius, running: true, sprinting: true,
    allowTop: false, cars: true,
  });
  assert.equal(state && state.kind, "vault");
  assert.equal(state.style, "lazy");
  assert.equal(state.car, parkedCar);
  assert.ok(state.duration >= 0.45 && state.duration <= 0.90,
    "a sprint lazy / hood-slide vault carries momentum cleanly across the car");
  finish(a, r);
  assert.ok(a.pos.z > parkedCar.pos.z + parkedCar.dims.width * 0.5 + a.radius);

  const longA = actor(-3.4, 2), longR = rig();
  assert.equal(CBZ.characterTraversal.probe(longA, longR, 1, 0, {
    speed: 8, radius: longA.radius, running: true, allowTop: false, cars: true,
  }), null, "approaching along a car's long axis must route around");

  parkedCar.v = 2.5;
  const movingA = actor(), movingR = rig();
  assert.equal(CBZ.characterTraversal.probe(movingA, movingR, 0, 1, {
    speed: 8, radius: movingA.radius, running: true, allowTop: false, cars: true,
  }), null, "moving traffic must never become parkour geometry");

  parkedCar.v = 0;
  parkedCar.model = { name: "Speedboat", body: "boat" };
  const marineA = actor(), marineR = rig();
  assert.equal(CBZ.characterTraversal.probe(marineA, marineR, 0, 1, {
    speed: 8, radius: marineA.radius, running: true, allowTop: false, cars: true,
  }), null, "the shared vehicle bus must not turn marine hulls into road-car vaults");
}

// Legacy solid props may lack y0/y1 but retain the real mesh they registered.
// Character physics may read that mesh's bounds without changing prop solidity.
{
  const ref = {
    visible: true,
    _testBounds: {
      min: { x: -1.2, y: 0, z: 1.15 },
      max: { x: 1.2, y: 0.88, z: 2.05 },
    },
  };
  const obstacle = { minX: -1.2, maxX: 1.2, minZ: 1.15, maxZ: 2.05, ref, _city: true };
  world([obstacle]);
  const a = actor(), r = rig();
  const state = CBZ.characterTraversal.start(a, r, 0, 1, {
    speed: 8, radius: a.radius, running: true, allowTop: false, cars: false,
  });
  assert.equal(state && state.kind, "vault");
  finish(a, r);
  assert.ok(a.pos.z > obstacle.maxZ + a.radius);
}

// Heightless/full-height boxes with no visual height are not invented into
// climbable props. Another system may make decorative props solid; this
// controller only consumes an explicit band or an existing registered mesh.
{
  world([{ minX: -1.2, maxX: 1.2, minZ: 1.15, maxZ: 2.05, _city: true }]);
  const a = actor(), r = rig();
  assert.equal(CBZ.characterTraversal.probe(a, r, 0, 1, {
    speed: 8, radius: a.radius, running: true, allowTop: true, cars: false,
  }), null);
}

/* ---- GOING THROUGH A HOLE, not over it ------------------------------------
   The owner's airport window: city/buildings.js's carveHole leaves a SILL
   course under the opening and a HEADER course above it, with the wall's own
   collider spliced out between them. Every one of those was refused before
   the `through` kind existed, because the only trajectory this file had went
   UP — straight into the header — and the clearance sweep then threw the whole
   traversal away. These cases pin the fix AND its limits: a hole a body fits
   through is passable, and masonry is still masonry. */
// DELIBERATELY NOT `_city`-stamped, unlike box() above. physics.js filters
// city-stamped colliders out of every query outside city mode (the airport and
// military rects overlap the prison's coordinate space), so a `_city` fixture
// would be invisible in escape/survival and the mode-portability assertions
// further down would be testing the harness instead of the engine.
function aperture(sillTop, headerBottom, opts) {
  opts = opts || {};
  const w = opts.halfWidth != null ? opts.halfWidth : 4;
  const cols = [];
  if (sillTop > 0) {
    cols.push({ minX: -w, maxX: w, minZ: 1.2, maxZ: 1.2 + (opts.thick || 0.4),
      y0: 0, y1: sillTop, ref: {} });
  }
  cols.push({ minX: -w, maxX: w, minZ: 1.2, maxZ: 1.2 + (opts.thick || 0.4),
    y0: headerBottom, y1: 6.0, ref: {} });
  return cols;
}
function probeGap(sillTop, headerBottom, opts, probeOpts) {
  world(aperture(sillTop, headerBottom, opts));
  const a = actor(), r = rig();
  return {
    state: CBZ.characterTraversal.probe(a, r, 0, 1, Object.assign({
      speed: 7, radius: a.radius, running: true, allowTop: true, cars: false,
    }, probeOpts || {})),
    a, r,
  };
}
{
  // THE REPORTED BUG. A shot-out window over a waist-high sill: the body must
  // commit and dive, because the header is exactly where a vault's head goes.
  const win = probeGap(0.90, 2.30);
  assert.equal(win.state && win.state.kind, "through",
    "a broken window with a sill below and a header above must be passable");
  assert.equal(win.state.gapStyle, "dive",
    "an opening shorter than the body is a committed dive, not a stride");
  // The root must actually THREAD the hole: sampled inside the wall its feet
  // clear the sill and its diving profile clears the header, which is the one
  // thing an arcing vault could never do.
  const s = CBZ.characterTraversal.start(win.a, win.r, 0, 1, {
    speed: 7, radius: win.a.radius, running: true, allowTop: true, cars: false,
  });
  assert.ok(s && s.kind === "through");
  assert.ok(s.passY >= 0.90 && s.passY <= 1.05,
    "the pass height must sit just above the sill, not arc over it");
  assert.ok(s.passY + 0.58 <= 2.30 + 0.02,
    "a diving body's profile must fit under the header");
  /* THE POSE MUST BE TOLD THE ENVELOPE IT WAS MEASURED AGAINST. The fit check
     above only holds if the drawn body really is that short — and this rig is
     1.82 m standing, so entities/character.js has to lay the whole model down
     rather than just pitch the torso over vertical legs. It sizes that lay-out
     from `passH`, so this field travelling with the state is what keeps the
     drawn body and the arithmetic talking about the same body. */
  assert.ok(s.passH > 0 && s.passH <= 0.62,
    "the threading envelope must travel with the move for the animator to use");
  assert.ok(s.passY + s.passH <= 2.30 + 0.02,
    "and it must be the envelope the header clearance was actually proved with");
  finish(win.a, win.r);
  assert.ok(win.a.pos.z > 1.6, "the body must end up on the far side of the wall");
  assert.equal(win.a.pos.y, 0, "and back down on the floor");
  assert.ok(win.r.landPose && win.r.landPose.roll,
    "coming out of a committed dive rolls; bodies do not land a dive on their feet");
}
{
  // ROOM TO STRIDE. Headroom that nearly clears the standing body is stepped
  // through with a ducked head, not dived. (Note the boundary above it: give
  // the same low lip enough headroom to carry a body OVER the top — 2.90 here
  // — and it stops being an aperture at all and goes back to being an ordinary
  // vault, which is the correct answer and the reason the headroom test is
  // measured against the vault's arc rather than against the hole.)
  const tall = probeGap(0.55, 2.05);
  assert.equal(tall.state && tall.state.kind, "through");
  assert.equal(tall.state.gapStyle, "step",
    "an ankle-high lip under a duckable header is a stride, not a dive");
  const overTheTop = probeGap(0.55, 2.35);
  assert.equal(overTheTop.state && overTheTop.state.kind, "vault",
    "give the same low lip room to fold a body over the top and it is a vault again");
  // SAME headroom, higher sill: the legs can no longer do the work, so the
  // only way through is horizontal. This pair is the whole step/dive rule.
  const sill = probeGap(0.95, 2.45);
  assert.equal(sill.state && sill.state.kind, "through");
  assert.equal(sill.state.gapStyle, "dive",
    "a waist-high sill takes the legs out of it — that is what makes it a dive");
}
{
  // FM 3-06.11's 2 lb mousehole: crawl-sized, and still a passage.
  const mouse = probeGap(0.55, 1.55);
  assert.equal(mouse.state && mouse.state.kind, "through");
  assert.equal(mouse.state.gapStyle, "dive");
}
{
  // AND THE LIMITS. None of these may open a path.
  assert.equal(probeGap(0.90, 1.30).state, null,
    "a 0.4 m crack is not a hole a body threads");
  assert.equal(probeGap(2.40, 3.90).state, null,
    "an opening above hand reach needs a wall run, not a dive");
  assert.equal(probeGap(0.90, 2.30, { thick: 3.2 }).state, null,
    "a 3.2 m tunnel is not one traversal move");
  // A SEALED WALL. The 'header' starts at the floor, so there is no aperture at
  // all — the body must not dive into masonry just because the near face is
  // shaped like a sill.
  world([{ minX: -4, maxX: 4, minZ: 1.2, maxZ: 1.6, y0: 0, y1: 6.0, ref: {} }]);
  const sealedA = actor(), sealedR = rig();
  assert.equal(CBZ.characterTraversal.probe(sealedA, sealedR, 0, 1, {
    speed: 7, radius: sealedA.radius, running: true, allowTop: true, cars: false,
  }), null, "a solid full-height wall must stay solid");
  // A SECOND WALL a short step behind the opening still vetoes: the exemption
  // is the aperture's own two boxes, never "anything near a hole".
  const blocked = aperture(0.90, 2.30);
  blocked.push({ minX: -4, maxX: 4, minZ: 2.0, maxZ: 2.4, y0: 0, y1: 6.0, ref: {} });
  world(blocked);
  const wallA = actor(), wallR = rig();
  assert.equal(CBZ.characterTraversal.probe(wallA, wallR, 0, 1, {
    speed: 7, radius: wallA.radius, running: true, allowTop: true, cars: false,
  }), null, "an opening that leads into a second solid wall must be refused");
}

/* ---- ROOT MOTION IS CONTINUOUS THROUGH THE MOVE ---------------------------
   The measured cause of "the vault looks glitchy": smooth01 has zero
   derivative at both ends, so a body running at 8 m/s dropped to 0.2 m/s the
   moment it reached the obstacle and left the far side at 1.0 m/s, with the
   gait resuming instantly at 8. Two velocity discontinuities per vault. This
   pins the Hermite carry-through so the regression cannot come back. */
{
  world([box(0.92)]);
  const a = actor(), r = rig();
  const approach = 8;
  const s = CBZ.characterTraversal.start(a, r, 0, 1, {
    speed: approach, radius: a.radius, running: true, allowTop: false, cars: false,
  });
  assert.equal(s && s.kind, "vault");
  assert.ok(s.duration <= 0.55,
    "a sprint vault must be timed off the approach speed, not a fixed float window");
  const dt = 1 / 120;
  const speeds = [];
  let prevX = a.pos.x, prevZ = a.pos.z, guard = 0;
  while (a._traversal && guard++ < 500) {
    CBZ.now += dt * 1000;
    CBZ.characterTraversal.step(a, r, dt, false);
    speeds.push(Math.hypot(a.pos.x - prevX, a.pos.z - prevZ) / dt);
    prevX = a.pos.x; prevZ = a.pos.z;
  }
  // The last sample is the snap onto the exact endpoint, which is a sub-frame
  // remainder rather than a velocity; every sample before it is real motion.
  const moving = speeds.slice(0, -1);
  const slowest = Math.min(...moving);
  assert.ok(slowest > approach * 0.7,
    `root motion must carry the run through the vault (slowest ${slowest.toFixed(2)} m/s of ${approach})`);
  assert.ok(moving[0] > approach * 0.7, "and must not stall on entry");
  assert.ok(moving[moving.length - 1] > approach * 0.7, "and must not stall on exit");
  finish(a, r);
}

/* ---- CATCHING THE EDGE ----------------------------------------------------
   A body in the air with a lip in front of it at hand height. Nothing ever
   looked up from a falling body before, because the obstacle band is measured
   against the FEET and a falling body's feet are already below the ledge it
   just missed. */
{
  // A roof lip the jump came up short of: caught, and hauled onto the top.
  const roof = { minX: -3, maxX: 3, minZ: 1.4, maxZ: 6, y0: 0, y1: 3.0, _city: true };
  world([roof]);
  const a = actor(), r = rig();
  a.pos.set(0, 2.35, 0.35);          // airborne, chest just under the lip
  a.grounded = false;
  a.vy = -3.2;                        // and falling
  const caught = CBZ.characterTraversal.catchLedge(a, r, 0, 1, { radius: a.radius });
  assert.ok(caught, "a falling body must catch a lip within hand reach");
  assert.equal(caught.kind, "mantle");
  assert.equal(caught.landOnTop, true, "a catch resolves onto the surface it grabbed");
  assert.equal(a.vy, 0, "the catch arrests the fall");
  finish(a, r);
  assert.ok(Math.abs(a.pos.y - roof.y1) < 0.02, "and finishes standing on the roof");
  assert.ok(CBZ.characterTraversal.surfaceY(a, a.pos.x, a.pos.z, 0) >= roof.y1 - 0.02,
    "the arrival surface must be one the ground resolver keeps holding");
}
{
  const roof = { minX: -3, maxX: 3, minZ: 1.4, maxZ: 6, y0: 0, y1: 3.0, _city: true };
  world([roof]);
  // RISING past the same lip is not a missed jump — do not grab on the way up.
  const up = actor(); up.pos.set(0, 2.35, 0.35); up.grounded = false; up.vy = 4.0;
  assert.equal(CBZ.characterTraversal.catchLedge(up, rig(), 0, 1, { radius: up.radius }), null,
    "a rising body has not come up short yet");
  // A body ON THE GROUND is not catching anything; that is the vault's job.
  const down = actor(); down.pos.set(0, 0, 0.35); down.grounded = true; down.vy = 0;
  assert.equal(CBZ.characterTraversal.catchLedge(down, rig(), 0, 1, { radius: down.radius }), null,
    "a grounded body must route through the ordinary probe");
  // No committed direction = no reach. An auto-grab that fires on a straight
  // drop past a wall is a magnet, not a save.
  const idle = actor(); idle.pos.set(0, 2.35, 0.35); idle.grounded = false; idle.vy = -3.2;
  assert.equal(CBZ.characterTraversal.catchLedge(idle, rig(), 0, 0, { radius: idle.radius }), null,
    "catching an edge requires holding a direction into it");
  // A lip far above the hands is out of reach.
  const high = actor(); high.pos.set(0, 0.2, 0.35); high.grounded = false; high.vy = -3.2;
  assert.equal(CBZ.characterTraversal.catchLedge(high, rig(), 0, 1, { radius: high.radius }), null,
    "a ledge above the head is not a handhold");
}

/* ---- THE LANDING ---------------------------------------------------------- */
{
  const r = rig();
  assert.equal(CBZ.characterTraversal.land(r, 4.4, 6, null), null,
    "a step off a kerb is absorbed by the ankles and needs no pose");
  const soft = CBZ.characterTraversal.land(r, 8.2, 6, null);
  assert.ok(soft && !soft.roll, "an ordinary jump lands on its feet with a small settle");
  assert.ok(soft.hard > 0 && soft.hard < 0.5, "and does not spend the whole budget");
  const rolled = CBZ.characterTraversal.land(r, 13.0, 6, null);
  assert.ok(rolled && rolled.roll, "a drop past FALL_SAFE with forward line rolls out");
  const stuck = CBZ.characterTraversal.land(r, 13.0, 0.4, null);
  assert.ok(stuck && !stuck.roll,
    "a body that lands stationary has nowhere to roll and takes it standing");
}

/* ---- THE THREE MODES THE OWNER NAMED --------------------------------------
   "parkour animation added to gang city and jail game and natural disaster."
   Those are `city`, `escape` and `survival`. Nothing in this file's traversal
   reads a city record, so the capability table (systems/modecaps.js) is what
   decides whether the whole mechanic exists in a mode — assert it here rather
   than in prose, so a future row edit that quietly drops one shows up as a
   failing test instead of as a mode where jump silently stops working. */
{
  const capsSrc = await readFile(path.join(root, "src/systems/modecaps.js"), "utf8");
  for (const mode of ["city", "escape", "survival", "gungame"]) {
    const row = new RegExp(`\\n\\s*${mode}:\\s*\\{[^}]*\\}`).exec(capsSrc);
    assert.ok(row, `systems/modecaps.js must carry a capability row for "${mode}"`);
    assert.match(row[0], /traverse:\s*1/,
      `${mode} must grant the traverse capability — that is what makes parkour exist there`);
  }
  // And the probe itself must gate on the CAPABILITY, never on a mode name.
  assert.match(physicsSource, /modeHas\s*\(\s*"traverse"\s*\)/,
    "the traversal probe must ask for the capability, not test a mode enum");

  /* BEHAVIOURALLY, not just in the table. Run the SAME window opening in each
     mode with the capability granted, and require the same answer — this is
     what catches a city-shaped dependency hiding inside the move (the water
     check in landingClear is exactly that shape: it asks the CITY's water
     field, and asking it inside the prison would refuse every aperture in the
     block). A mode name must change nothing about the geometry. */
  const realMode = CBZ.game.mode;
  CBZ.modeHas = (cap) => cap === "traverse";
  for (const mode of ["city", "escape", "survival", "gungame"]) {
    CBZ.game.mode = mode;
    world(aperture(0.90, 2.30));
    const a = actor(), r = rig();
    const s = CBZ.characterTraversal.probe(a, r, 0, 1, {
      speed: 7, radius: a.radius, running: true, allowTop: true, cars: false,
    });
    assert.equal(s && s.kind, "through",
      `the aperture move must resolve identically in "${mode}" — the geometry is engine, not a scenario`);
    assert.equal(s.gapStyle, "dive", `and pick the same silhouette in "${mode}"`);
  }
  // With the capability withheld, the whole mechanic must be absent.
  CBZ.modeHas = () => false;
  world(aperture(0.90, 2.30));
  const denied = actor(), deniedRig = rig();
  assert.equal(CBZ.characterTraversal.probe(denied, deniedRig, 0, 1, {
    speed: 7, radius: denied.radius, running: true, allowTop: true, cars: false,
  }), null, "a mode without the traverse capability must get no traversal at all");
  assert.equal(CBZ.characterTraversal.catchLedge(
    Object.assign(actor(), { grounded: false, vy: -3 }), rig(), 0, 1, {}), null,
    "and no edge catch either");
  delete CBZ.modeHas;
  CBZ.game.mode = realMode;
}

/* ---- THE ONE-LINE REVERT, PROVED RATHER THAN ASSERTED ---------------------
   doctrine's DEGRADE-SAFE point: `CBZ.CONFIG.PARKOUR_V2 = false` must restore
   the shipped traversal exactly. It is also the mechanism that makes
   tools/visual-presets/parkour-moves.mjs a true before/after — the "before"
   side is this same checkout with the flag off — so if the flag ever stopped
   reverting cleanly, that comparison would silently be showing two versions of
   the new code and claiming one was the old one. */
{
  CBZ.CONFIG.PARKOUR_V2 = false;
  // The window closes again: this is exactly the refusal the owner reported.
  assert.equal(probeGap(0.90, 2.30).state, null,
    "with the flag off the aperture must be refused, as it shipped");
  // The vault comes back on its fixed window and its zero-derivative fade.
  world([box(0.92)]);
  const oldA = actor(), oldR = rig();
  const old = CBZ.characterTraversal.start(oldA, oldR, 0, 1, {
    speed: 8, radius: oldA.radius, running: true, allowTop: false, cars: false,
  });
  assert.equal(old && old.kind, "vault");
  assert.equal(old.tangent, null, "flag off must leave the Hermite tangent unset");
  assert.ok(old.duration > 0.65,
    "flag off must restore the fixed duration window, not the speed-matched one");
  const dt = 1 / 120;
  let px = oldA.pos.x, pz = oldA.pos.z, slowest = Infinity, guard = 0;
  const samples = [];
  while (oldA._traversal && guard++ < 500) {
    CBZ.now += dt * 1000;
    CBZ.characterTraversal.step(oldA, oldR, dt, false);
    samples.push(Math.hypot(oldA.pos.x - px, oldA.pos.z - pz) / dt);
    px = oldA.pos.x; pz = oldA.pos.z;
  }
  slowest = Math.min(...samples.slice(0, -1));
  assert.ok(slowest < 8 * 0.2,
    `flag off must reproduce the old stall at the obstacle (got ${slowest.toFixed(2)} m/s)`);
  finish(oldA, oldR);
  // And the three new mechanics simply do not exist.
  const offRig = rig();
  assert.equal(CBZ.characterTraversal.land(offRig, 14, 6, null), null,
    "flag off must have no landing beat");
  assert.equal(offRig.landPose, undefined);
  world([{ minX: -3, maxX: 3, minZ: 1.4, maxZ: 6, y0: 0, y1: 3.0 }]);
  const offCatch = actor();
  offCatch.pos.set(0, 2.35, 0.35); offCatch.grounded = false; offCatch.vy = -3.2;
  assert.equal(CBZ.characterTraversal.catchLedge(offCatch, rig(), 0, 1, { radius: 0.5 }), null,
    "flag off must have no edge catch");
  CBZ.CONFIG.PARKOUR_V2 = true;
  // …and turning it back on restores the aperture, so the flag is a switch and
  // not a one-way door.
  assert.equal(probeGap(0.90, 2.30).state.kind, "through");
}

/* ---- SURFACE JUMPING: BOXES, PICKUP TRUCK BEDS, CAR HOODS/ROOFS, RIDING --- */
{
  const stepPlayer = updates.find((u) => u.order === 10).fn;
  const carryCar = updates.find((u) => u.order === 38.5).fn;
  assert.ok(typeof carryCar === "function", "moving-car rider carry must register at order 38.5");

  // Save/restore real Gang City jump tune (jumpVel=6.5, gravity=22, radius=0.38)
  const savedTune = { ...CBZ.TUNE };
  const savedRadius = CBZ.player.radius;
  CBZ.TUNE.walkSpeed = 2.0;
  CBZ.TUNE.runSpeed = 5.0;
  CBZ.TUNE.jumpVel = 6.5;
  CBZ.TUNE.gravity = 22;
  CBZ.player.radius = 0.38;

  function resetPlayer(x, y, z, yaw = Math.PI) {
    CBZ.player._traversal = null;
    CBZ.player._traverseSurface = null;
    CBZ.player._rideCar = null;
    CBZ.player._velX = 0; CBZ.player._velZ = 0;
    CBZ.player._velPx = x; CBZ.player._velPz = z;
    CBZ.player._velAt = CBZ.now;
    CBZ.player._noGrabT = 0;
    CBZ.player._stepLag = 0;
    CBZ.player._ceilDuck = false;
    CBZ.player.pos.set(x, y, z);
    CBZ.player.vy = 0;
    CBZ.player.grounded = true;
    CBZ.player.speed = 0;
    CBZ.player.dead = false;
    CBZ.player.driving = false;
    CBZ.player.ko = 0;
    CBZ.player.crouch = false;
    CBZ.player.prone = false;
    CBZ.player.stamina = 100;
    playerRig.group.position.copy(CBZ.player.pos);
    playerRig.traversePose = null;
    playerRig.landPose = null;
    playerRig.airPose = null;
    CBZ.cam.yaw = yaw; // yaw = Math.PI => W moves along +Z
    CBZ.keys.w = CBZ.keys.s = CBZ.keys.a = CBZ.keys.d = CBZ.keys.shift = CBZ.keys[" "] = false;
  }
  function tick(frames, dt = 1 / 60) {
    for (let i = 0; i < frames; i++) {
      CBZ.now += dt * 1000;
      CBZ.feelDt = dt;
      stepPlayer(dt);
      carryCar(dt);
    }
  }

  // 1) Ballistic jump onto a noStep crate/table (1.05 m tall) with real jumpVel=6.5:
  //    walking into it blocks; jumping onto it lands cleanly on top; walking off drops under gravity.
  {
    const table = { minX: -1.5, maxX: 1.5, minZ: 1.0, maxZ: 3.0, y0: 0, y1: 1.05, noStep: true, _city: true };
    world([table]);
    resetPlayer(0, 0, 0.2);
    CBZ.keys.w = true;
    tick(25);
    assert.ok(CBZ.player.pos.y < 0.05 && CBZ.player.pos.z <= 1.0 - CBZ.player.radius + 0.02,
      `walking into a noStep table must stop at its face (y=${CBZ.player.pos.y}, z=${CBZ.player.pos.z})`);

    // 1a) Ballistic jump with approach momentum onto a 1.05m noStep surface (NO traversal needed)
    resetPlayer(0, 0, 0.45);
    CBZ.player._velZ = 3.0;
    CBZ.keys[" "] = true;
    tick(1);
    CBZ.keys[" "] = false;
    CBZ.keys.w = true;
    for (let i = 0; i < 45; i++) {
      tick(1);
      if (CBZ.player.grounded) break;
    }
    CBZ.keys.w = false;
    tick(5);
    assert.equal(CBZ.player._traversal, null, "ballistic jump onto 1.05m table lands directly without hanging in traversal");
    assert.ok(CBZ.player.grounded && Math.abs(CBZ.player.pos.y - 1.05) < 0.02,
      `ballistic jump must land cleanly onto 1.05m noStep surface (y=${CBZ.player.pos.y.toFixed(3)}, z=${CBZ.player.pos.z.toFixed(3)}, grounded=${CBZ.player.grounded})`);
    assert.ok(CBZ.player.pos.z > 1.0 && CBZ.player.pos.z < 3.0, "player must stand on the table surface");

    // 1b) Standstill vertical jump (vel=0, Space then W mid-air): edge catch saves it onto the 1.05m table
    resetPlayer(0, 0, 0.45);
    CBZ.keys[" "] = true; tick(1); CBZ.keys[" "] = false;
    CBZ.keys.w = true;
    for (let i = 0; i < 90; i++) {
      tick(1);
      if (CBZ.player.grounded && !CBZ.player._traversal) break;
    }
    CBZ.keys.w = false;
    tick(4);
    assert.ok(CBZ.player.grounded && Math.abs(CBZ.player.pos.y - 1.05) < 0.02,
      `standstill jump + mid-air W must still land/mantle cleanly onto 1.05m table (y=${CBZ.player.pos.y.toFixed(3)}, grounded=${CBZ.player.grounded})`);

    // Walking off the edge enters gravity (does NOT snap 1.05 m down in one frame)
    CBZ.keys.w = true;
    let sawAir = false;
    for (let i = 0; i < 60; i++) {
      tick(1);
      if (!CBZ.player.grounded && CBZ.player.pos.y > 0.2 && CBZ.player.pos.y < 1.03) sawAir = true;
    }
    assert.ok(sawAir, "walking off a 1.05m surface must fall naturally under gravity");
    assert.ok(CBZ.player.grounded && Math.abs(CBZ.player.pos.y) < 0.02, "and land back on the ground");
  }

  // 2) Thin rail (< STAND_MIN 0.25 m) stays a blocker, never a floor you land on;
  //    thin teller glass / cage blade (< 0.20 m) is NEVER tucked over in mid-air.
  {
    const rail = { minX: -3, maxX: 3, minZ: 1.0, maxZ: 1.18, y0: 0, y1: 1.0, noStep: true, _city: true };
    world([rail]);
    resetPlayer(0, 0, 0.5);
    CBZ.keys[" "] = true; tick(1); CBZ.keys[" "] = false;
    CBZ.keys.w = true; tick(55);
    assert.ok(CBZ.player.pos.y < 0.05, `jumping over an 18cm rail must never land on the rail (y=${CBZ.player.pos.y})`);

    const glass = { minX: -3, maxX: 3, minZ: 1.0, maxZ: 1.04, y0: 0, y1: 1.22, _city: true };
    world([glass]);
    resetPlayer(0, 0, 0.45);
    CBZ.player._velZ = 4.5;
    CBZ.keys[" "] = true; tick(1); CBZ.keys[" "] = false;
    CBZ.keys.w = true; tick(45);
    assert.ok(CBZ.player.pos.z < 1.0,
      `thin 4cm glass blade taller than jump apex (1.22m > 0.96m) must block mid-air without airTuck (z=${CBZ.player.pos.z.toFixed(3)})`);
  }

  // 3) Pickup truck: real hollow bed (floor 0.92 m, walls 1.28 m, cab roof 1.93 m).
  function makePickup(x, z, heading = 0) {
    const partCtx = {
      w: 2.03, len: 5.85, style: "pickup", frontZ: 2.925, rearZ: -2.925,
      noseTopY: 1.24, tailTopY: 1.28, yCowl: 1.29, yDeck: 1.28, roofY: 1.93,
      roofW: 1.65, zCowl: 1.305, zRoofF: 0.705, zRoofR: -0.635, zDeck: -0.715, beltY: 1.28,
      bed: { z0: -2.855, z1: -0.775, floorY: 0.92, halfX: 0.875, wallY: 1.28 },
    };
    return {
      pos: vec3(x, 0, z), heading, v: 0, vx: 0, vz: 0, _bk: "pickup",
      dims: { width: 2.03, length: 5.85, height: 1.93 },
      group: {
        position: vec3(x, 0, z), rotation: { x: 0, y: heading, z: 0 },
        userData: { bodyKind: "pickup", carStyle: "pickup", partCtx },
      },
    };
  }
  {
    // 3a) Ballistic jump from behind the tailgate straight INTO the pickup bed!
    const truck = makePickup(0, 4.0, 0); // tail at z = 4.0 - 2.925 = 1.075, bed z in [1.145, 3.225]
    world([], [truck]);
    resetPlayer(0, 0, 0.55);
    CBZ.player._velZ = 3.2; // short running approach into tailgate jump
    CBZ.keys[" "] = true; tick(1); CBZ.keys[" "] = false;
    CBZ.keys.w = true; tick(42);
    CBZ.keys.w = false; tick(8);
    assert.ok(CBZ.player.grounded && Math.abs(CBZ.player.pos.y - 0.92) < 0.03,
      `ballistic jump over pickup tailgate must land IN the bed at y=0.92 (got y=${CBZ.player.pos.y.toFixed(3)}, z=${CBZ.player.pos.z.toFixed(3)})`);
    assert.ok(CBZ.player.pos.z > 1.15 && CBZ.player.pos.z < 3.22,
      `player must be inside the bed Z bounds (z=${CBZ.player.pos.z.toFixed(3)})`);
    assert.equal(CBZ.player._rideCar, truck, "standing in pickup bed must latch _rideCar");

    // 3b) Bed side walls keep the player inside the bed while walking sideways
    CBZ.keys.d = true; tick(35); CBZ.keys.d = false;
    assert.ok(Math.abs(CBZ.player.pos.x) <= 0.875 - CBZ.player.radius + 0.03,
      `bed side wall must contain player inside bed (x=${CBZ.player.pos.x.toFixed(3)})`);
    assert.ok(Math.abs(CBZ.player.pos.y - 0.92) < 0.03, "still standing on bed floor");

    // 3c) Moving pickup truck carries the player smoothly inside the bed!
    const beforeLocalX = CBZ.player.pos.x - truck.pos.x;
    const beforeLocalZ = CBZ.player.pos.z - truck.pos.z;
    for (let i = 0; i < 20; i++) {
      CBZ.now += 16.67;
      CBZ.feelDt = 1 / 60;
      stepPlayer(1 / 60);
      truck.pos.z += 0.25;
      truck.group.position.z = truck.pos.z;
      truck.heading += 0.02;
      truck.group.rotation.y = truck.heading;
      carryCar(1 / 60);
    }
    const dx = CBZ.player.pos.x - truck.pos.x, dz = CBZ.player.pos.z - truck.pos.z;
    const c = Math.cos(truck.heading), s = Math.sin(truck.heading);
    const afterLocalX = dx * c - dz * s, afterLocalZ = dx * s + dz * c;
    assert.ok(Math.abs(afterLocalX - beforeLocalX) < 0.05 && Math.abs(afterLocalZ - beforeLocalZ) < 0.05,
      `moving/turning pickup must carry rider in bed (dLocal=${(afterLocalX - beforeLocalX).toFixed(3)}, ${(afterLocalZ - beforeLocalZ).toFixed(3)})`);
    assert.ok(Math.abs(CBZ.player.pos.y - 0.92) < 0.03, "rider stays on bed floor while truck moves");

    // 3d) W+Space from behind the pickup tailgate climbs directly INTO the bed
    const truck2 = makePickup(0, 4.0, 0);
    world([], [truck2]);
    resetPlayer(0, 0, 0.35);
    CBZ.keys.w = true; CBZ.keys[" "] = true;
    tick(1);
    assert.ok(CBZ.player._traversal && CBZ.player._traversal.dropInto && CBZ.player._traversal.landOnTop,
      "W+Space at pickup tailgate must enter dropInto climb into bed");
    CBZ.keys[" "] = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    assert.ok(Math.abs(CBZ.player.pos.y - 0.92) < 0.03,
      `W+Space climb into pickup bed must finish on bed floor (y=${CBZ.player.pos.y.toFixed(3)})`);
    assert.equal(CBZ.player._rideCar, truck2);

    // 3e) From inside the pickup bed, W+Space toward the cab climbs UP onto the cab roof (1.93 m)!
    CBZ.player.pos.set(0, 0.92, 2.75);
    playerRig.group.position.copy(CBZ.player.pos);
    CBZ.keys.w = true; CBZ.keys[" "] = true;
    tick(1);
    assert.ok(CBZ.player._traversal && CBZ.player._traversal.landOnTop,
      "W+Space inside pickup bed facing cab must climb onto cab roof");
    CBZ.keys[" "] = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    assert.ok(Math.abs(CBZ.player.pos.y - 1.93) < 0.05,
      `climbing from pickup bed to cab must finish on cab roof (y=${CBZ.player.pos.y.toFixed(3)})`);

    // 3f) From inside the pickup bed, jumping sideways hops cleanly OUT over the 1.28 m bed wall onto the street!
    resetPlayer(0, 0.92, 2.0);
    CBZ.player._rideCar = truck2;
    CBZ.player._velX = -3.0;
    CBZ.keys[" "] = true; tick(1); CBZ.keys[" "] = false;
    CBZ.keys.d = true; tick(45);
    CBZ.keys.d = false; tick(5);
    assert.ok(CBZ.player.grounded && CBZ.player.pos.y < 0.05 && Math.abs(CBZ.player.pos.x) > 1.0,
      `jumping sideways out of pickup bed must clear bed wall and land on street (x=${CBZ.player.pos.x.toFixed(3)}, y=${CBZ.player.pos.y.toFixed(3)})`);

    // 3g) W+Space from the SIDE of the pickup bed (no Shift) hops right INTO the bed!
    resetPlayer(-1.55, 0, 2.2, -Math.PI / 2); // yaw=-PI/2 => W moves along +X into bed side
    CBZ.keys.w = true; CBZ.keys[" "] = true;
    tick(1);
    assert.ok(CBZ.player._traversal && CBZ.player._traversal.dropInto && CBZ.player._traversal.landOnTop,
      "W+Space at pickup bed side (without Shift) must climb into the bed");
    CBZ.keys[" "] = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    assert.ok(Math.abs(CBZ.player.pos.y - 0.92) < 0.03 && Math.abs(CBZ.player.pos.x) < 0.875,
      `side climb into pickup bed must finish inside bed (x=${CBZ.player.pos.x.toFixed(3)}, y=${CBZ.player.pos.y.toFixed(3)})`);
  }

  // 4) Sedan: jump onto hood -> walk right up the windshield onto the roof!
  {
    const sedanCtx = {
      w: 1.85, len: 4.69, style: "tesla-3", frontZ: 2.345, rearZ: -2.345,
      noseTopY: 0.72, tailTopY: 0.96, yCowl: 0.97, yDeck: 1.02, roofY: 1.44,
      roofW: 1.42, zCowl: 1.065, zRoofF: 0.125, zRoofR: -0.815, zDeck: -1.595, beltY: 0.99,
      bed: null,
    };
    const sedan = {
      pos: vec3(0, 0, 3.5), heading: Math.PI, v: 0, vx: 0, vz: 0, _bk: "sedan",
      dims: { width: 1.85, length: 4.69, height: 1.44 },
      group: {
        position: vec3(0, 0, 3.5), rotation: { x: 0, y: Math.PI, z: 0 },
        userData: { bodyKind: "sedan", carStyle: "tesla-3", partCtx: sedanCtx },
      },
    }; // heading=PI => nose faces -Z (toward player at z=0.55, nose at z=1.155)
    world([], [sedan]);
    resetPlayer(0, 0, 0.55);
    CBZ.player._velZ = 3.2;
    CBZ.keys[" "] = true; tick(1); CBZ.keys[" "] = false;
    CBZ.keys.w = true; tick(32);
    CBZ.keys.w = false; tick(4);
    assert.ok(CBZ.player.grounded && CBZ.player.pos.y > 0.65 && CBZ.player.pos.y < 1.15,
      `ballistic jump from front of sedan must land on hood (y=${CBZ.player.pos.y.toFixed(3)}, grounded=${CBZ.player.grounded})`);
    assert.equal(CBZ.player._rideCar, sedan);

    // Walk straight along +Z up the windshield onto the roof!
    CBZ.keys.w = true;
    let maxY = 0;
    for (let i = 0; i < 45; i++) {
      tick(1);
      if (CBZ.player.pos.y > maxY) maxY = CBZ.player.pos.y;
    }
    CBZ.keys.w = false;
    assert.ok(maxY >= 1.40,
      `walking from sedan hood up windshield must reach the 1.44m roof smoothly (maxY=${maxY.toFixed(3)})`);
  }

  // 5) catchLedge catches BOTH a tall SUV roof AND a static platform balcony!
  {
    const suv = {
      pos: vec3(0, 0, 2.2), heading: Math.PI / 2, v: 0, vx: 0, vz: 0, _bk: "suv",
      dims: { width: 2.04, length: 5.20, height: 1.88 },
      group: { position: vec3(0, 0, 2.2), rotation: { x: 0, y: Math.PI / 2, z: 0 }, userData: { bodyKind: "suv" } },
    };
    world([], [suv]);
    const a = actor(0, 0.72), r = rig();
    a.pos.y = 1.15; a.grounded = false; a.vy = -1.5;
    const caughtCar = CBZ.characterTraversal.catchLedge(a, r, 0, 1, { radius: 0.38 });
    assert.ok(caughtCar && caughtCar.car === suv && caughtCar.landOnTop,
      "falling next to a tall SUV roof must catch the roof edge");
    finish(a, r);
    assert.ok(a.pos.y >= 1.80, `catching SUV roof must land on top (y=${a.pos.y.toFixed(3)})`);

    // Static platform balcony catch
    world([]);
    CBZ.platforms.splice(0, CBZ.platforms.length, { minX: -3, maxX: 3, minZ: 1.4, maxZ: 5.0, top: 2.4 });
    CBZ.markPlatformsDirty();
    const pa = actor(0, 0.55), pr = rig();
    pa.pos.y = 1.65; pa.grounded = false; pa.vy = -2.0;
    const caughtPlat = CBZ.characterTraversal.catchLedge(pa, pr, 0, 1, { radius: 0.38 });
    assert.ok(caughtPlat && caughtPlat.landOnTop && Math.abs(caughtPlat.endY - 2.4) < 0.02,
      "falling next to a static platform ledge must catch and mantle onto it");
    finish(pa, pr);
    assert.ok(Math.abs(pa.pos.y - 2.4) < 0.02);
    CBZ.platforms.length = 0;
    CBZ.markPlatformsDirty();
  }

  // 6) Bank counter under a 2.8m room ceiling: still jumpable via knee-tuck AND auto-ducks under ceiling
  {
    const counter = { minX: -2, maxX: 2, minZ: 1.0, maxZ: 2.6, y0: 0, y1: 1.10, noStep: true, _city: true };
    world([counter]);
    CBZ.platforms.splice(0, CBZ.platforms.length, { minX: -5, maxX: 5, minZ: -5, maxZ: 5, top: 3.04, thick: 0.24 });
    CBZ.markPlatformsDirty();
    resetPlayer(0, 0, 0.50);
    CBZ.player._velZ = 3.0;
    CBZ.keys[" "] = true; tick(1); CBZ.keys[" "] = false;
    CBZ.keys.w = true; tick(35);
    CBZ.keys.w = false; tick(5);
    assert.ok(CBZ.player.grounded && Math.abs(CBZ.player.pos.y - 1.10) < 0.03,
      `jumping onto 1.10m counter under 2.8m ceiling must land on counter (y=${CBZ.player.pos.y.toFixed(3)})`);
    assert.equal(CBZ.player._ceilDuck, true, "landing on counter under 2.8m ceiling must auto-duck");
    CBZ.platforms.length = 0;
    CBZ.markPlatformsDirty();
  }

  // 7) Front-of-car climbing from ANY angle (diagonal, corner-graze, sidewalk fender,
  //    pickup front hood, low sports car from curb, standstill Space->W), while keeping
  //    Shift+W+Space side-on car vaulting 100% intact!
  {
    const sedanCtx = {
      w: 1.85, len: 4.69, style: "tesla-3", frontZ: 2.345, rearZ: -2.345,
      noseTopY: 0.72, tailTopY: 0.96, yCowl: 0.97, yDeck: 1.02, roofY: 1.44,
      roofW: 1.42, zCowl: 1.065, zRoofF: 0.125, zRoofR: -0.815, zDeck: -1.595, beltY: 0.99,
      bed: null,
    };
    const sedan = {
      pos: vec3(0, 0, 3.5), heading: Math.PI, v: 0, vx: 0, vz: 0, _bk: "sedan",
      dims: { width: 1.85, length: 4.69, height: 1.44 },
      group: {
        position: vec3(0, 0, 3.5), rotation: { x: 0, y: Math.PI, z: 0 },
        userData: { bodyKind: "sedan", carStyle: "tesla-3", partCtx: sedanCtx },
      },
    };
    world([], [sedan]);

    // 7a) Diagonal 55-deg approach from sidewalk onto front fender/hood (W+Space, no Shift):
    //     MUST hop cleanly onto hood (hopUp=true, landOnTop=true), NEVER vault across!
    resetPlayer(1.45, 0, 1.35, Math.PI * 0.68); // moves roughly (-0.84, +0.54) into front fender/hood
    CBZ.keys.w = true; CBZ.keys[" "] = true;
    tick(1);
    assert.ok(CBZ.player._traversal && CBZ.player._traversal.landOnTop && CBZ.player._traversal.hopUp,
      `diagonal front-fender W+Space must hop onto hood, not vault (got ${CBZ.player._traversal && CBZ.player._traversal.kind}/${CBZ.player._traversal && CBZ.player._traversal.landOnTop})`);
    CBZ.keys[" "] = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    assert.ok(CBZ.player.pos.y >= 0.70 && CBZ.player.pos.y <= 1.15 && CBZ.player._rideCar === sedan,
      `diagonal hood hop must finish standing on hood (y=${CBZ.player.pos.y.toFixed(3)})`);

    // 7b) Front corner-graze: player center is 15 cm outside car width (x=1.08 > hw=0.925),
    //     shoulder blocked by front headlight corner — must STILL hop onto hood!
    resetPlayer(1.08, 0, 0.55, Math.PI); // moves straight +Z grazing corner
    CBZ.keys.w = true; CBZ.keys[" "] = true;
    tick(1);
    assert.ok(CBZ.player._traversal && CBZ.player._traversal.landOnTop && CBZ.player._traversal.car === sedan,
      "front corner-graze W+Space must climb onto hood instead of returning null");
    CBZ.keys[" "] = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    assert.ok(CBZ.player.pos.y >= 0.70 && CBZ.player._rideCar === sedan);

    // 7c) Side-on car: normal W+Space climbs ONTO the car, Shift+W+Space VAULTS OVER the car!
    resetPlayer(1.55, 0, 3.5, Math.PI / 2); // yaw=PI/2 => W moves along -X across car width
    CBZ.keys.w = true; CBZ.keys[" "] = true;
    tick(1);
    assert.ok(CBZ.player._traversal && CBZ.player._traversal.landOnTop,
      "normal W+Space at car side must climb onto car");
    CBZ.keys[" "] = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    assert.ok(CBZ.player.pos.y >= 1.25 && CBZ.player._rideCar === sedan);

    resetPlayer(1.55, 0, 3.5, Math.PI / 2);
    CBZ.keys.w = true; CBZ.keys.shift = true; CBZ.keys[" "] = true;
    tick(1);
    assert.equal(CBZ.player._traversal && CBZ.player._traversal.kind, "vault",
      "Shift+W+Space side-on must still VAULT right over the car");
    assert.equal(CBZ.player._traversal && CBZ.player._traversal.landOnTop, false);
    CBZ.keys[" "] = false; CBZ.keys.shift = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    assert.ok(CBZ.player.pos.x < -1.1 && Math.abs(CBZ.player.pos.y) < 0.05,
      `sprint car vault must clear the far side (x=${CBZ.player.pos.x.toFixed(3)}, y=${CBZ.player.pos.y.toFixed(3)})`);

    // 7d) Standstill ballistic jump right at front bumper (vel=0, Space then W mid-air):
    //     responsive takeoff steer hops cleanly onto the hood!
    resetPlayer(0, 0, 0.72, Math.PI);
    CBZ.keys[" "] = true; tick(1); CBZ.keys[" "] = false;
    CBZ.keys.w = true;
    for (let i = 0; i < 45; i++) {
      tick(1);
      if (CBZ.player.grounded && CBZ.player.pos.y > 0.65) break;
    }
    CBZ.keys.w = false; tick(4);
    assert.ok(CBZ.player.grounded && CBZ.player.pos.y >= 0.70 && CBZ.player._rideCar === sedan,
      `standstill Space->W at front bumper must land on hood (y=${CBZ.player.pos.y.toFixed(3)}, g=${CBZ.player.grounded})`);

    // 7e) Pickup truck FRONT hood (Bison Rampart, yNose=1.24 < bed.wallY=1.28):
    //     climbing onto front hood must NOT trigger rear-bed inCavity wall push-out!
    const frontTruck = makePickup(0, 4.0, Math.PI); // nose faces -Z at z = 4.0 - 2.925 = 1.075
    world([], [frontTruck]);
    resetPlayer(0, 0, 0.45, Math.PI);
    CBZ.keys.w = true; CBZ.keys[" "] = true;
    tick(1);
    assert.ok(CBZ.player._traversal && CBZ.player._traversal.landOnTop && CBZ.player._traversal.hopUp,
      "W+Space at pickup truck front hood must hop onto hood");
    CBZ.keys[" "] = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    tick(10);
    assert.ok(CBZ.player.grounded && CBZ.player.pos.y >= 1.20 && CBZ.player._rideCar === frontTruck,
      `standing on pickup front hood must stay supported, never pushed off by bed walls (y=${CBZ.player.pos.y.toFixed(3)}, g=${CBZ.player.grounded})`);
    // Walk up windshield onto pickup cab roof (1.93 m)
    CBZ.keys.w = true;
    let peakY = 0;
    for (let i = 0; i < 45; i++) { tick(1); if (CBZ.player.pos.y > peakY) peakY = CBZ.player.pos.y; }
    CBZ.keys.w = false;
    assert.ok(peakY >= 1.88, `walking from pickup hood up windshield must reach 1.93m cab roof (peakY=${peakY.toFixed(3)})`);

    // 7f) Low sports car nose (yN=0.50m) approached from a 0.18m sidewalk curb (rise=0.35m < 0.42m):
    const sportCtx = {
      w: 1.98, len: 4.61, style: "ferrari", frontZ: 2.305, rearZ: -2.305,
      noseTopY: 0.50, tailTopY: 0.93, yCowl: 0.85, yDeck: 0.98, roofY: 1.21,
      roofW: 1.40, zCowl: 0.875, zRoofF: -0.025, zRoofR: -0.505, zDeck: -1.675, beltY: 0.85,
      bed: null,
    };
    const sport = {
      pos: vec3(0, 0, 3.5), heading: Math.PI, v: 0, vx: 0, vz: 0, _bk: "sports",
      dims: { width: 1.98, length: 4.61, height: 1.21 },
      group: {
        position: vec3(0, 0, 3.5), rotation: { x: 0, y: Math.PI, z: 0 },
        userData: { bodyKind: "sports", carStyle: "ferrari", partCtx: sportCtx },
      },
    };
    world([], [sport]);
    resetPlayer(0, 0.18, 0.60, Math.PI); // standing on 18cm sidewalk curb
    CBZ.keys.w = true; CBZ.keys[" "] = true;
    tick(1);
    assert.ok(CBZ.player._traversal && CBZ.player._traversal.landOnTop && CBZ.player._traversal.hopUp,
      "W+Space from curb onto low sports car nose must hop onto hood");
    CBZ.keys[" "] = false; CBZ.keys.w = false;
    finish(CBZ.player, playerRig);
    assert.ok(CBZ.player.pos.y >= 0.50 && CBZ.player._rideCar === sport);
  }

  Object.assign(CBZ.TUNE, savedTune);
  CBZ.player.radius = savedRadius;
}

const stats = CBZ.characterTraversal.stats();
assert.ok(stats.vaults >= 2 && stats.mantles >= 2 && stats.cars >= 1);
assert.ok(stats.throughs >= 1 && stats.dives >= 1, "the aperture move must be counted");
assert.ok(stats.catches >= 1, "the edge catch must be counted");
assert.ok(stats.gapRefused >= 3, "and every refused aperture must be counted too");
assert.equal(stats.completed, stats.vaults + stats.mantles + stats.throughs);

console.log("PASS character traversal: vault, mantle, aperture dive, edge catch, " +
  "landing budget, continuous root motion, top support, parked-car rules, " +
  "surface jumping, pickup bed entry/riding, sedan hood-to-roof, ceiling duck, and platform catches");
