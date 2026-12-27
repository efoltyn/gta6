/* tools/blast-warm-check.mjs — WHAT A BLAST DRAWS FOR THE FIRST TIME IS READY, in plain Node.
   A hundred survivors, thirty of them killed in one frame, with the real wounds,
   blood and torn limbs. Every kind of thing in the picture that was not in the one
   before the blast (its material, how it is drawn, what its shape carries: what
   three.js picks a shader by) must have been declared ahead (core/fxwarm.js,
   warmSets). On a phone four that were not cost the picture 211 ms
   (wave3/looks/shader-audit-wave3.json).
     node tools/blast-warm-check.mjs     exit 0 = ok */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadVerbsVM } from "./lib/verbs-vm.mjs";
import { fakeDocument } from "./lib/fake-canvas.mjs";
const always = [], v = loadVerbsVM({ mode: "survival" }), { CBZ, THREE } = v, DT = 1 / 30;
{ const d = fakeDocument(), o = v.ctx.document; v.ctx.document = Object.assign(Object.create(o || {}), { createElement: (t) => String(t).toLowerCase() === "canvas" ? d.createElement(t) : o && o.createElement ? o.createElement(t) : d.createElement(t) }); }
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
CBZ.deviceClass = "phone"; CBZ.qualityLevel = 0; CBZ.isMobileDevice = true; CBZ.qScale = (a) => a;
CBZ.onAlways = (o, f) => always.push([o, f]); CBZ.onUpdate = (order, fn) => v.updaters.push({ order, fn, file: "crowd" });
CBZ.scene = new THREE.Scene(); CBZ.islandModeOn = (m) => m === "survival"; CBZ.makeGrid = () => ({ rebuild() {}, cellIndex: () => 0, bucket: () => null });
CBZ.renderer = { domElement: { width: 546, height: 1181, clientHeight: 844 } };
const root = new THREE.Group(); CBZ.scene.add(root);
const arena = { root, center: { x: 0, z: 0 }, radius: 60, hills: [], fragile: [], groundHeightAt: () => 0, randomPoint: () => ({ x: (rnd() - 0.5) * 44, z: (rnd() - 0.5) * 44 }) };
CBZ.buildDisasterArena = () => arena; CBZ.surv = { arena, floorAt: () => 0, stats: { total: 0 } }; CBZ.CONFIG.RAGDOLL_ANY_MODE = true;
for (const k of ["registerMode", "on", "onReset", "onModeEnter", "onModeExit", "sfx", "shake", "addFeed", "flashHint"]) if (!CBZ[k]) CBZ[k] = () => {};
const asked = []; CBZ.shaderQueue = (g) => { g.traverse((o) => { if (o.isMesh) asked.push(o); }); return null; };
for (const f of ["src/core/matrixskip.js", "src/systems/facial.js", "src/entities/pedinstance.js", "src/entities/heritage.js", "src/entities/survivorbot.js", "src/systems/debris.js", "src/systems/trauma.js", "src/systems/wounds.js", "src/systems/gore.js", "src/city/ragdoll.js", "src/modes/survival.js"])
  vm.runInContext(readFileSync(new URL("../" + f, import.meta.url), "utf8"), v.ctx, { filename: f });
CBZ.surv.arena = arena; CBZ.SURV = Object.assign({ staminaMax: 100, staminaRegen: 10, staminaDrain: 10 }, CBZ.SURV);
v.updaters.sort((a, b) => a.order - b.order); always.sort((a, b) => a[0] - b[0]);
CBZ.player.pos.set(4, 0, 16); CBZ.spawnSurvivorBots(100);
CBZ.bots.forEach((b, i) => { const a = i * 2.4, r = 1.2 * Math.sqrt(i); b.pos.x = Math.cos(a) * r; b.pos.z = Math.sin(a) * r; });
const cam = CBZ.camera, HIDE = 1 << CBZ.PED_INST_LAYER;
// what three.js picks a shader by, as far as anything here differs in it
const kind = (o) => { const m = o.material, g = o.geometry, a = g.attributes; return [o.isInstancedMesh ? "in a set" : o.isSkinnedMesh ? "skinned" : o.isPoints ? "points" : "alone", o.instanceColor ? "tinted" : "", m.type, m.map ? "picture" : "", m.vertexColors ? "colour" + (a.color ? a.color.itemSize : 0) : "", m.flatShading ? "flat" : "", "side" + m.side, m.fog === false ? "no fog" : "", m.toneMapped === false ? "no tone" : "", m.alphaTest > 0 ? "cut out" : "",
  m._cbzLook ? "skin" : "", m.isShaderMaterial ? m.uuid : "", g.morphAttributes && g.morphAttributes.position ? "morph" + g.morphAttributes.position.length : "", a.normal ? "" : "no normals", m.customProgramCacheKey && m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey() : ""].filter(Boolean).join(" "); };
function step(n) { for (let i = 0; i < n; i++) { CBZ.now += DT * 1000; CBZ._matrixOwnStamp = (CBZ._matrixOwnStamp || 0) + 1; for (const u of v.updaters) if (!/physics\.js$/.test(u.file)) { try { u.fn(DT); } catch (e) {} } for (const [, f] of always) { try { f(DT); } catch (e) {} } } }
function picture() {
  cam.position.set(0, 3.2, 17); cam.fov = 61; cam.aspect = 0.462; cam.lookAt(0, 1.2, 0); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); CBZ.scene.updateMatrixWorld();
  CBZ.scene.onBeforeRender(CBZ.renderer, CBZ.scene, cam, null); const K = new Map();
  CBZ.scene.traverseVisible((o) => { if (!(o.isMesh || o.isPoints || o.isLine) || !o.material || o.layers.mask === HIDE || (o.isInstancedMesh && !o.count)) return; const k = kind(o); if (!K.has(k)) K.set(k, o); });
  if (CBZ.scene.onAfterRender) CBZ.scene.onAfterRender(CBZ.renderer, CBZ.scene, cam); return K;
}
const before = new Map(); for (let i = 0; i < 20; i++) { step(1); for (const [k, o] of picture()) before.set(k, o); }
CBZ.bots.filter((b) => !b.dead).sort((a, b) => Math.hypot(a.pos.x, a.pos.z) - Math.hypot(b.pos.x, b.pos.z)).slice(0, 30).forEach((b) => CBZ.surv.hurt(b, 1e6, { fromX: 3, fromZ: -6, fling: 7, cause: "killed in the blast" }));
const after = new Map(); for (let i = 0; i < 6; i++) { step(1); for (const [k, o] of picture()) after.set(k, o); }
const declared = new Set(); for (const d of CBZ.warmSets || []) { let L = []; try { if (!d.ready || d.ready()) L = d.make() || []; } catch (e) {} for (const o of [].concat(L)) o.traverse((q) => { if (q.isMesh || q.isPoints) declared.add(kind(q)); }); }
const early = new Set(asked.map(kind)); let bad = 0, n = 0;
console.log(`${before.size} kinds of thing in the picture before the blast, ${CBZ.bots.filter((b) => b.dead).length} dead`);
for (const [k, o] of after) if (!before.has(k)) { n++; const ok = declared.has(k), e = early.has(k); if (!ok || !e) bad++; console.log((ok && e ? "ok   " : "FAIL ") + "new in it: " + k + " (" + (o.name || (o.parent && o.parent.name) || "?") + ")" + (ok ? "" : ": nobody declared it") + (e ? "" : ": not asked for with the crowd")); }
if (n < 3) { bad++; console.log("FAIL only " + n + " new kinds: nobody was wounded, this proves nothing"); }
console.log(bad ? "\n" + bad + " FAILED" : "\nall ok"); process.exit(bad ? 1 : 0);
