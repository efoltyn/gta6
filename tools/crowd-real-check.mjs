#!/usr/bin/env node
/* tools/crowd-real-check.mjs — IS EVERYBODY IN THE PICTURE A REAL PERSON?

   Owner, on the disaster videos: "the faceless players that often show in that
   flicker between real and faceless, that's fucking terrible" and "no fake
   shit, the fake faces of nat disaster was HORRIBLE slop".

   The real survivorbot.js, facial.js, pedinstance.js and character.js in plain
   node: a hundred survivors on a street, and pictures taken of them the ways
   pictures get taken: the game's camera, a zoomed one, a phone, and a film
   take that moves the lens AFTER the tick, twice (two shots of one moment).
   For every picture, everybody whose head is PX or more pixels tall must be

     real      his own full rig, visible, in the scene (no stand-in body)
     faced     the real head on it: sockets, eyeballs, lids, lips
     himself   the hair, skin, shirt and beard he was dealt, for the whole match
     whole     every part of him drawn: by its instance pool at his place, or by
               itself, and never by nothing

   and nobody's head may change between real and light more than once a second.
   Then what it costs: draw calls, vertices, and the CPU of a frame.

     node tools/crowd-real-check.mjs             exit 0 = ok
     BODY_SRC=/path/to/another/checkout ...      ask another tree */
import { readFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const SRC = process.env.BODY_SRC ? new URL("file://" + process.env.BODY_SRC.replace(/\/?$/, "/")) : new URL("../", import.meta.url);
const { loadVerbsVM } = await import(new URL("tools/lib/verbs-vm.mjs", SRC).href);
const PX = 8, HEAD_M = 0.24, DT = 1 / 60;
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? "ok   " : "FAIL ") + m); };

const always = [];
const v = loadVerbsVM({ mode: "survival" });
const { CBZ, THREE } = v;
CBZ.onAlways = (o, f) => always.push([o, f]);
CBZ.onUpdate = (order, fn) => v.updaters.push({ order, fn, file: "crowd" });
CBZ.scene = new THREE.Scene();
CBZ.islandModeOn = (m) => m === "survival";
CBZ.makeGrid = () => ({ rebuild() {}, cellIndex: () => 0, bucket: () => null });          // (the crowd's elbow room: not this check's business)
CBZ.renderer = { domElement: { width: 1920, height: 1080 } };
const root = new THREE.Group(); CBZ.scene.add(root);
let seed = 42; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const arena = { root, center: { x: 0, z: 0 }, radius: 60, hills: [], fragile: [], groundHeightAt: () => 0,
  randomPoint: () => ({ x: (rnd() - 0.5) * 44, z: (rnd() - 0.5) * 44 }) };
CBZ.buildDisasterArena = () => arena;
CBZ.surv = { arena, floorAt: () => 0, stats: { total: 0 } };
// (core/matrixskip.js: the page's render walk leaves alone the bodies pedinstance has already composed)
for (const f of ["src/core/matrixskip.js", "src/systems/facial.js", "src/entities/pedinstance.js", "src/entities/heritage.js", "src/entities/survivorbot.js"]) {
  const u = new URL(f, SRC); if (existsSync(u)) vm.runInContext(readFileSync(u, "utf8"), v.ctx, { filename: f });
}
v.updaters.sort((a, b) => a.order - b.order); always.sort((a, b) => a[0] - b[0]);
CBZ.player.pos.set(0, 0, -200);

const cam = CBZ.camera;
const place = (c, x, y, z, lx, ly, lz, fov, aspect) => { c.position.set(x, y, z); c.fov = fov; c.aspect = aspect; c.lookAt(lx, ly, lz); c.updateProjectionMatrix(); c.updateMatrixWorld(true); };
CBZ.spawnSurvivorBots(100);
const dealt = CBZ.bots.map((b) => ({ ...b._spec }));

let cpu = 0, ticks = 0;
function tick() {
  CBZ.now += DT * 1000; CBZ._matrixOwnStamp = (CBZ._matrixOwnStamp || 0) + 1;
  const t = performance.now();
  for (const u of v.updaters) if (!/physics\.js$/.test(u.file)) { try { u.fn(DT); } catch (e) { v.errors.push(u.file + ": " + e.message); } }
  for (const [, f] of always) { try { f(DT); } catch (e) { v.errors.push("always: " + e.message); } }
  cpu += performance.now() - t; ticks++;
}
const HIDE = CBZ.PED_INST_LAYER ? 1 << CBZ.PED_INST_LAYER : 0;
const fr = new THREE.Frustum(), pm = new THREE.Matrix4(), w = new THREE.Vector3(), sph = new THREE.Sphere(), im = new THREE.Matrix4();
const light = new Map();
/* one picture: what three.render does before it draws, and then who is in it */
function shoot(c, H, tag, T) {
  CBZ.scene.updateMatrixWorld();
  if (CBZ.scene.onBeforeRender) CBZ.scene.onBeforeRender(CBZ.renderer, CBZ.scene, c, null);
  pm.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
  const k = HEAD_M * H * 0.5 * c.projectionMatrix.elements[5];
  for (let i = 0; i < CBZ.bots.length; i++) {
    const b = CBZ.bots[i];
    if (b.dead || b.culled) continue;
    w.set(b.pos.x, b.pos.y + 1.55, b.pos.z);
    sph.center.copy(w); sph.radius = 0.2;
    if (!fr.intersectsSphere(sph)) continue;
    const px = k / w.distanceTo(c.position);
    if (px < PX) continue;
    T.seen++; T.maxPx = Math.max(T.maxPx, px);
    const ch = b.char;
    if (!ch || !ch.group || !ch.group.parent || ch.group.visible === false) { T.fake++; T.fakePx = Math.max(T.fakePx, px); continue; }
    if (!ch.faceRest.near) { T.light++; T.lightPx = Math.max(T.lightPx, px); }
    const L = light.get(b); if (L && L.near !== ch.faceRest.near) L.flips++; if (!L) light.set(b, { near: ch.faceRest.near, flips: 0 }); else L.near = ch.faceRest.near;
    // his own looks
    const sp = dealt[i], S = ch.skinSlots, hex = (m) => (m && m.material && m.material.color ? m.material.color.getHex() : -1);
    if (hex(ch.head) !== sp.skin || (S.hair && S.hair[0] && hex(S.hair[0]) !== sp.hair) || hex(S.torso[0]) !== sp.torso ||
      (sp.hairStyle && S.hair[0].userData.hairStyle !== sp.hairStyle) || (sp.beard !== "stubble" && !!sp.beard !== bearded(ch))) T.other++;
    // every part drawn, where he is
    if (HIDE) ch.group.traverse((o) => {
      if (!o.isMesh || o.layers.mask !== HIDE) return;
      for (let p = o; p; p = p.parent) if (p.visible === false) return;
      const r = o._pinst;
      if (!r || r.parked || r.slot < 0 || !r.pool.mesh) { T.missing++; return; }
      const e = r.pool.mesh.instanceMatrix.array, a = r.slot * 16;
      if (Math.hypot(e[a + 12] - b.pos.x, e[a + 14] - b.pos.z) > 1.6 || Math.abs(e[a + 13] - b.pos.y) > 2.6) T.astray++;
    });
  }
  if (CBZ.scene.onAfterRender) CBZ.scene.onAfterRender(CBZ.renderer, CBZ.scene, c);
}
// (stubble is a piece of its own only near by: it is not asked for)
const bearded = (ch) => { let y = false; ch.neck.traverse((o) => { if (o.name === "beard" && o.visible) y = true; }); return y; };
const fresh = () => ({ seen: 0, fake: 0, fakePx: 0, light: 0, lightPx: 0, other: 0, missing: 0, astray: 0, maxPx: 0 });
function report(tag, T) {
  ok(T.seen > 0 && !T.fake, `${tag}: a real body every time (${T.seen} people in the pictures, heads up to ${T.maxPx.toFixed(0)} px; ${T.fake} stand-ins, up to ${T.fakePx.toFixed(0)} px)`);
  ok(!T.light, `${tag}: the real head every time (${T.light} light heads, up to ${T.lightPx.toFixed(0)} px)`);
  ok(!T.other, `${tag}: his own hair, skin, shirt and beard (${T.other} wearing somebody else's)`);
  ok(!T.missing && !T.astray, `${tag}: drawn whole and in place (${T.missing} parts drawn by nothing, ${T.astray} parts away from their body)`);
}

for (let i = 0; i < 30; i++) tick();
CBZ.CONFIG.PED_INSTANCED = true;
{ // the game's own camera, walking through them
  const T = fresh(); light.clear();
  for (let f = 0; f < 360; f++) { const a = f * 0.012; place(cam, Math.cos(a) * 16, 1.8, Math.sin(a) * 16, 0, 1.2, 0, 60, 16 / 9); tick(); shoot(cam, 1080, "", T); }
  report("street, 1080p", T);
  let most = 0; for (const L of light.values()) most = Math.max(most, L.flips);
  ok(most <= 6, `street, 1080p: no flicker (the busiest face changed ${most} times in 6 s)`);
}
{ // a long lens: 40 m off, 20 degrees
  const T = fresh();
  for (let f = 0; f < 90; f++) { place(cam, 0, 2, -46 + f * 0.02, 0, 1.4, 0, 20, 16 / 9); tick(); shoot(cam, 1080, "", T); }
  report("zoomed in from 46 m", T);
}
{ // a phone held up: 390 x 844 at 2x
  CBZ.renderer.domElement.height = 1688; const T = fresh();
  for (let f = 0; f < 90; f++) { place(cam, 6, 1.7, -14, 0, 1.4, f * 0.05, 62, 0.46); tick(); shoot(cam, 1688, "", T); }
  report("phone, portrait", T);
}
{ // a film: the tick sees one camera, then the lens is put somewhere else, twice
  CBZ.renderer.domElement.height = 1920; const T = fresh(), A = fresh();
  for (let f = 0; f < 120; f++) {
    place(cam, 40, 12, 40, 80, 2, 80, 60, 0.56); tick();             // the game's camera has its back to them
    place(cam, -8 + f * 0.05, 1.65, -10, 0, 1.3, 0, 58, 0.56); shoot(cam, 1920, "", T);
    place(cam, 9, 1.65, 12 - f * 0.05, 0, 1.3, 0, 62, 0.56); shoot(cam, 1920, "", A);
  }
  report("film, first shot", T); report("film, second shot of the same tick", A);
}
{ // the bill, over the street
  CBZ.renderer.domElement.height = 1080; cpu = 0; ticks = 0;
  for (let f = 0; f < 240; f++) { place(cam, Math.cos(f * 0.01) * 20, 1.8, Math.sin(f * 0.01) * 20, 0, 1.2, 0, 60, 16 / 9); tick(); shoot(cam, 1080, "", fresh()); }
  pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
  let draws = 0, verts = 0;
  CBZ.scene.traverse((o) => {
    if (!o.isMesh || (HIDE && o.layers.mask === HIDE)) return;
    for (let p = o; p; p = p.parent) if (p.visible === false) return;
    const n = o.geometry.attributes.position.count;
    if (o.isInstancedMesh) { if (o.count) { draws++; let live = 0; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, im); if (im.elements[0] || im.elements[5] || im.elements[1]) live++; } verts += n * live; } return; }
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    sph.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
    if (fr.intersectsSphere(sph)) { draws++; verts += n; }
  });
  console.log(`cost, 100 people, camera in the crowd: ${draws} draw calls, ${(verts / 1000).toFixed(0)}k vertices, ${(cpu / ticks).toFixed(2)} ms of script a tick (this machine, node)`);
  ok(draws < 700, `draw calls stay under 700 (${draws})`);
}
{ // A WHOLE PERSON OR NOBODY (looks/eyes-main-live, 2026-12-22): a lens the tick knew nothing of
  // found skulls with hollow sockets, a ponytail with no hair, a head in the air. The skull and the
  // hair draw themselves; the eyes, the lids and the body are the crowd's sets, cut for another view.
  // For whoever is in the picture, every part of him that is not hidden must be drawn by somebody.
  const W = { people: 0, parts: 0, missing: 0, hollow: 0, who: {} }, eye = new THREE.Vector3();
  const views = [[0, 1.7, -9, 0, 1.4, 6], [30, 1.7, 0, 0, 1.4, 0], [-3, 1.6, 2, 6, 1.5, 9], [0, 22, -30, 0, 1, 0], [2, 1.6, 2, -9, 1.5, -7]];
  for (let f = 0; f < 40; f++) {
    place(cam, 0, 1.7, -60, 0, 1.6, -200, 58, 0.56); tick();                    // the tick has its back to everybody
    const V = views[(f / 2 | 0) % views.length]; place(cam, ...V, 58, 0.56);    // ..and the picture is of them, from somewhere else every other time
    CBZ.scene.updateMatrixWorld(); CBZ.scene.onBeforeRender(CBZ.renderer, CBZ.scene, cam, null);
    pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm);
    for (const b of CBZ.bots) {
      if (b.dead || !fr.containsPoint(b.char.head.getWorldPosition(eye))) continue;
      W.people++; let gone = 0;
      b.char.group.traverse((o) => {
        if (!o.isMesh || !o.material || o.material.visible === false) return;
        for (let p = o; p && p !== b.group; p = p.parent) if (p.visible === false) return;
        W.parts++;
        const r = o._pinst, set = HIDE && o.layers.mask === HIDE;
        const drawn = set ? !!(r && !r.parked && r.slot >= 0 && r.pool.mesh && r.pool.mesh.visible && r.slot < r.pool.mesh.count) : b.group.visible !== false;
        if (!drawn) { gone++; const n = o === b.char.head ? "head" : o.userData.hairStyle ? "hair" : o.name || "body"; W.who[n] = (W.who[n] || 0) + 1; }
      });
      if (gone) { W.missing += gone; W.hollow++; }
    }
    if (CBZ.scene.onAfterRender) CBZ.scene.onAfterRender(CBZ.renderer, CBZ.scene, cam);
  }
  ok(W.people > 200 && !W.missing, `a lens the tick knew nothing of: everybody in the picture is whole (${W.people} people looked at, ${W.parts} parts, ${W.missing} drawn by nobody, ${W.hollow} people with a piece missing ${JSON.stringify(W.who).slice(0, 160)})`);
}
{ // A BLAST: everybody standing, then everybody thrown in one tick, filmed from where they stood
  // (01-meteor-hit-floating-heads.jpg: heads and hips left hanging in the air). Whatever is DRAWN of
  // a man, by a pool or by itself, must be where that part of him is, for as long as he flies.
  const T = { drawn: 0, left: 0, far: 0, who: {} }, own = new THREE.Matrix4(), inv = new THREE.Matrix4();
  for (let f = 0; f < 20; f++) { place(cam, 0, 1.7, -24, 0, 1.4, 0, 58, 0.56); tick(); shoot(cam, 1920, "", fresh()); }
  CBZ.bots.forEach((b, i) => { b._throwV = [Math.cos(i * 2.4) * (6 + i % 7), 9 + i % 5, Math.sin(i * 2.4) * (6 + i % 5)]; b.dead = true; b.deadT = 0; b._fallSeen = true; });      // (in the air: nothing lays him down)
  for (let f = 0; f < 90; f++) {
    for (const b of CBZ.bots) { const V = b._throwV; b.group.position.x += V[0] * DT; b.group.position.y = Math.max(0, b.group.position.y + V[1] * DT); b.group.position.z += V[2] * DT; V[1] -= 22 * DT; b.group.rotation.x += 0.05; }
    place(cam, 40, 12, 40, 80, 2, 80, 60, 0.56); tick();              // the tick looks the other way, as a film's does
    place(cam, 0, 1.7, -9, 0, 1.4, 6, 58, 0.56);
    CBZ.scene.updateMatrixWorld(); CBZ.scene.onBeforeRender(CBZ.renderer, CBZ.scene, cam, null);
    if (f === 0) for (const b of CBZ.bots) if (!b.group.visible) T.parked = 1;
    for (const b of CBZ.bots) b.group.traverse((o) => {
      if (!o.isMesh) return;
      for (let p = o; p; p = p.parent) if (p.visible === false) return;
      // where this part really is: composed fresh from the joints, whatever anybody left in matrixWorld
      // (an eyeball is written straight into its matrix, entities/faces.js ballAt: its position says nothing)
      own.identity(); for (let p = o; p; p = p.parent) { if (!p.matrixAutoUpdate && p.position.lengthSq() === 0) inv.copy(p.matrix); else inv.compose(p.position, p.quaternion, p.scale); own.premultiply(inv); }
      let e = o.matrixWorld.elements, x = e[12], y = e[13], z = e[14];
      if (HIDE && o.layers.mask === HIDE) {
        const r = o._pinst; if (!r || r.parked || r.slot < 0 || !r.pool.mesh) return;      // drawn by nothing
        r.pool.mesh.getMatrixAt(r.slot, im); if (r.L) im.multiply(inv.copy(r.L).invert());
        x = im.elements[12]; y = im.elements[13]; z = im.elements[14];
      }
      T.drawn++;
      const d = Math.hypot(x - own.elements[12], y - own.elements[13], z - own.elements[14]);
      if (d > 0.02) { T.left++; T.far = Math.max(T.far, d); const n = o === b.char.head ? "head" : o.userData.hairStyle ? "hair" : o.name || "body"; T.who[n] = (T.who[n] || 0) + 1; }
    });
    if (CBZ.scene.onAfterRender) CBZ.scene.onAfterRender(CBZ.renderer, CBZ.scene, cam);
    for (const b of CBZ.bots) if (!b.group.visible) T.gone = (T.gone || 0) + 1;
  }
  ok(!T.gone, `a hundred thrown at once: everybody is back in the scene after the draw`);
  ok(T.drawn > 0 && !T.left, `a hundred thrown at once: nothing of anybody is left behind (${T.drawn} drawn parts, ${T.left} not where he is, up to ${T.far.toFixed(1)} m off ${JSON.stringify(T.who)})`);
}
if (v.errors.length) { console.log("runtime errors: " + [...new Set(v.errors)].slice(0, 5).join(" | ")); fails++; }
console.log(fails ? `\n${fails} FAILED` : "\nall ok");
process.exit(fails ? 1 : 0);
