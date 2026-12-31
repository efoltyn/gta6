#!/usr/bin/env node
/* tools/three/orphan-check.mjs — a drawn shape or instanced mesh that is dropped WITHOUT dispose()
   is collected, and its vertex arrays are deleted. Plain Node, the fake GL.
     node --expose-gc tools/three/orphan-check.mjs [three.js file] */
import fs from "node:fs";
import vm from "node:vm";
import { fakeGL } from "../lib/fake-gl.mjs";
const file = process.argv[2] || new URL("../../src/vendor/three.r187.js", import.meta.url).pathname;
if (!globalThis.gc) { console.error("run with --expose-gc"); process.exit(2); }
globalThis.self = globalThis.window = globalThis;
globalThis.WebGL2RenderingContext = function () {}; globalThis.WebGLRenderingContext = function () {};
vm.runInThisContext(fs.readFileSync(file, "utf8"), { filename: file });
const T = globalThis.THREE, gl = fakeGL({}), canvas = { width: 64, height: 64, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => gl };
let vaos = 0; const make = gl.createVertexArray, cut = gl.deleteVertexArray;
gl.createVertexArray = function () { vaos++; return make.apply(gl, arguments); }; gl.deleteVertexArray = function () { vaos--; return cut.apply(gl, arguments); };
const R = new T.WebGLRenderer({ canvas, context: gl }), scene = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, 0.1, 100), mat = new T.MeshBasicMaterial(), shared = new T.BoxGeometry(1, 1, 1);
cam.position.z = 5; const N = 300;
const add = (o) => { scene.add(o); }, keep = new T.Mesh(shared, mat); add(keep);
R.render(scene, cam); const base = vaos, geos = R.info.memory.geometries, refs = [];
(() => { for (let i = 0; i < N; i++) { const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), mat), q = new T.InstancedMesh(shared, mat, 2); refs.push(new WeakRef(m.geometry), new WeakRef(q)); add(m); add(q); } })();
R.render(scene, cam); const full = vaos;
while (scene.children.length > 1) scene.remove(scene.children[scene.children.length - 1]);
R.render(scene, cam); R.render(scene, cam);
for (let i = 0; i < 6; i++) { gc(); await new Promise((r) => setTimeout(r, 20)); }
const alive = refs.filter((r) => r.deref()).length;
R.render(scene, cam);
const never = new T.BoxGeometry(1, 1, 1); never.dispose();
console.log(`vertex arrays ${base} -> ${full} drawn -> ${vaos} after they are gone; still alive ${alive} of ${refs.length}; three counts ${geos} -> ${R.info.memory.geometries} shapes`);
const ok = full >= base + 2 * N && vaos <= base + 4 && alive <= 4 && R.info.memory.geometries <= geos + 2;
console.log(ok ? "ok" : "FAIL"); process.exit(ok ? 0 : 1);
