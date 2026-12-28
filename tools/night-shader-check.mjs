#!/usr/bin/env node
/* tools/night-shader-check.mjs — THE NIGHT'S SHADERS, COMPILED WITHOUT A BROWSER.

   core/renderer.js edits three's light chunks (the eye in the dark, what a lamp
   does to a road) and systems/weather.js writes a coat into every large
   surface (rain, puddles, what they mirror). A typo in either is a black world
   and a line in a console nobody has open. This puts the real strings through
   Khronos' own compiler: the vendored three's Lambert, Phong and Standard
   programs with the chunks as the game leaves them, unrolled for the desktop
   and the phone light budget, plain and coated.

     node tools/night-shader-check.mjs        (needs glslangValidator) */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
if (spawnSync("glslangValidator", ["--version"]).error) { console.log("skip: glslangValidator is not installed"); process.exit(0); }
const THREE = createRequire(import.meta.url)(path.join(root, "src/vendor/three.r187.js"));
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const iife = (src, name) => { const a = src.indexOf("(function " + name + "() {"), b = src.indexOf("\n  })();", a); if (a < 0 || b < 0) throw new Error(name + " not found"); return src.slice(a, b + 8); };

const CBZ = { CONFIG: {}, isMobileDevice: false };
const before = THREE.ShaderChunk.lights_fragment_begin;
vm.runInNewContext(iife(read("src/core/renderer.js"), "installNightEye"), { THREE, CBZ, String, Array });
let bad = 0;
const say = (ok, what, more) => { if (!ok) bad++; console.log((ok ? "  ok   " : "  FAIL ") + what + (more ? "\n" + more : "")); };
say(THREE.ShaderChunk.lights_fragment_begin !== before && /cbzSpotN,/.test(THREE.ShaderChunk.lights_fragment_begin), "three's light chunk took the edit");

// the coat, as systems/weather.js would put it on
let coat = null;
{
  const w = read("src/systems/weather.js"), a = w.indexOf("const COAT_FS ="), b = w.indexOf("function coatMat("), c = w.indexOf("\n  }", b);
  const pre = w.slice(w.indexOf("const uSnow = {"), a);
  const ctx = vm.createContext({ THREE, CBZ, String, Object, console, CFG: {} });
  vm.runInContext(pre + w.slice(a, c + 4) + "\n;globalThis.coatMat = coatMat;", ctx);
  coat = ctx.coatMat;
}

// what a house with no light on does to its rooms (city/fitout.js) and to the painted rooms behind its windows (city/interiorlight.js)
const patches = {};
{
  const f = read("src/city/fitout.js"), a = f.indexOf("  const FIT_NOISE ="), b = f.indexOf("  function fitShader(", a), c = f.indexOf("\n  }", b), ctx = vm.createContext({ CBZ: {}, Float32Array });
  vm.runInContext(f.slice(a, c + 4) + "\n;globalThis.fitShader = fitShader; globalThis.glowShader = glowShader; globalThis.lampShader = lampShader;", ctx);
  const g = read("src/city/interiorlight.js"), d = g.indexOf("  var U_GLOW = {"), e = g.indexOf("  function roomShader(", d), h = g.indexOf("\n  }\n", e), c2 = vm.createContext({ THREE, CBZ: { isMobileDevice:true } });
  const veil = g.slice(g.indexOf("  var PHONE ="),g.indexOf("  // how far off a house"));
  vm.runInContext(veil + g.match(/  var U_VEIL = .*;/)[0], c2);
  vm.runInContext(g.slice(d, h + 4) + "\n;globalThis.roomShader = roomShader;", c2);
  const m = { userData: { uLit: { value: 1 }, uWarm: { value: 1 } } };
  // the painted city's facade (city/metro_fabric.js), and the dots its windows become (core/lodlights.js)
  const k = read("src/city/metro_fabric.js"), k0 = k.indexOf("  const MF_VARY = ["), k1 = k.indexOf("  function makeMaterial(", k0), k2 = k.indexOf("\n  }\n", k1), c3 = vm.createContext({ THREE, CBZ: {}, FOG_SCALE: 0.1, hook() {}, Math, M_DECK: 0 });
  vm.runInContext(k.slice(k0, k2 + 4) + "\n;globalThis.makeMaterial = makeMaterial;", c3);
  patches.facade = (sh) => c3.makeMaterial(null).onBeforeCompile(sh);
  const q = read("src/core/lodlights.js"), q0 = q.indexOf("  const COMMON = ["), q1 = q.indexOf("  const VS_TRAFFIC", q0), c4 = vm.createContext({});
  vm.runInContext(q.slice(q0, q1) + "\n;globalThis.vs = VS_WINDOWS;", c4); patches.dots = c4.vs;
  Object.assign(patches, { fit: ctx.fitShader, glow: ctx.glowShader, lamp: ctx.lampShader, room: (sh) => c2.roomShader.call(m, sh) });
}

const inc = (s) => s.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (m, n) => { if (THREE.ShaderChunk[n] == null) throw new Error("chunk " + n); return inc(THREE.ShaderChunk[n]); });
const loops = (s) => s.replace(/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g,
  (m, a, b, body) => { let o = ""; for (let i = +a; i < +b; i++) o += body.replace(/\[\s*i\s*\]/g, "[ " + i + " ]").replace(/UNROLLED_LOOP_INDEX/g, i); return o; });
const nums = (s, L) => s.replace(/NUM_DIR_LIGHTS/g, 1).replace(/NUM_SPOT_LIGHTS/g, L.spot).replace(/NUM_SPOT_LIGHT_COORDS/g, 0).replace(/NUM_SPOT_LIGHT_MAPS/g, 0).replace(/NUM_RECT_AREA_LIGHTS/g, 0)
  .replace(/NUM_POINT_LIGHTS/g, L.point).replace(/NUM_HEMI_LIGHTS/g, 1).replace(/NUM_DIR_LIGHT_SHADOWS/g, 0).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g, 0).replace(/NUM_SPOT_LIGHT_SHADOWS/g, 0).replace(/\bNUM_[A-Z_]+\b/g, 0);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nightglsl-"));
function compile(name, kind, L, defs, coated, patch) {
  const lib = THREE.ShaderLib[kind], sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  if (coated) { const m = new THREE.MeshLambertMaterial(); coat(m); m.onBeforeCompile(sh); }
  if (patch) {
    const v0 = sh.vertexShader, f0 = sh.fragmentShader; patch(sh);
    say(sh.vertexShader !== v0 && sh.fragmentShader !== f0, name + ": the program took the edit");
    const v = path.join(tmp, name.replace(/\W+/g, "_") + ".vert");
    fs.writeFileSync(v, ["#version 300 es", "#define attribute in", "#define varying out", "#define texture2D texture", "#define average cbzAverage", "precision highp float;", "precision highp int;", "precision highp sampler2D;", ...defs.map((d) => "#define " + d),
      "uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix;", "uniform mat3 normalMatrix;", "uniform vec3 cameraPosition;", "uniform bool isOrthographic;", "in vec3 position;", "in vec3 normal;", "in vec2 uv;",
      "#ifdef USE_INSTANCING", "in mat4 instanceMatrix;", "#endif", "#ifdef USE_COLOR", "in vec3 color;", "#endif", ""].join("\n") + loops(nums(inc(sh.vertexShader), L)));
    const q = spawnSync("glslangValidator", [v], { encoding: "utf8" });
    say(q.status === 0, name + ", its vertices", q.status === 0 ? "" : (q.stdout + q.stderr).split("\n").filter((l) => /ERROR/.test(l)).slice(0, 6).join("\n"));
  }
  const pre = [
    "#version 300 es", "#define varying in", "layout(location = 0) out highp vec4 pc_fragColor;", "#define gl_FragColor pc_fragColor", "#define texture2D texture", "#define average cbzAverage", "#define textureCube texture", "#define texture2DLodEXT textureLod", "#define texture2DProj textureProj", "#define textureCubeLodEXT textureLod",
    "precision highp float;", "precision highp int;", "precision highp sampler2D;", "precision highp samplerCube;", "precision highp sampler3D;", "precision highp sampler2DArray;", "precision highp sampler2DShadow;", "precision highp samplerCubeShadow;", "precision highp sampler2DArrayShadow;", "precision highp isampler2D;",
    "#define " + (kind === "standard" ? "STANDARD" : kind === "phong" ? "PHONG" : "LAMBERT"), ...defs.map((d) => "#define " + d),
    "uniform mat4 viewMatrix;", "uniform vec3 cameraPosition;", "uniform bool isOrthographic;", "#define OPAQUE",
    inc("#include <colorspace_pars_fragment>"), "vec4 linearToOutputTexel( vec4 value ) { return value; }", "vec3 toneMapping( vec3 c ) { return c; }", "",
  ].join("\n");
  const f = path.join(tmp, name.replace(/\W+/g, "_") + ".frag");
  fs.writeFileSync(f, pre + loops(nums(inc(sh.fragmentShader), L)));
  const r = spawnSync("glslangValidator", [f], { encoding: "utf8" });
  say(r.status === 0, name, r.status === 0 ? "" : (r.stdout + r.stderr).split("\n").filter((l) => /ERROR/.test(l)).slice(0, 6).join("\n"));
}
const DESK = { spot: 4, point: 8 }, PHONE = { spot: 1, point: 3 };
for (const [n, L] of [["desktop", DESK], ["phone", PHONE]]) for (const kind of ["lambert", "phong", "standard"]) for (const c of [false, true])
  compile(kind + ", " + n + (c ? ", in the rain" : ""), kind, L, kind === "standard" ? ["USE_FOG", "USE_UV", "USE_NORMALMAP", "USE_NORMALMAP_TANGENTSPACE", "NORMALMAP_UV vMapUv", "vNormalMapUv vUv"].slice(0, 2) : ["USE_FOG"], c);
compile("flat-shaded and two-sided", "lambert", DESK, ["USE_FOG", "FLAT_SHADED", "DOUBLE_SIDED"], false);
compile("a fitted room", "lambert", PHONE, ["USE_FOG", "USE_COLOR"], false, patches.fit);
compile("a fitted room's chairs", "lambert", PHONE, ["USE_FOG", "USE_COLOR", "USE_INSTANCING"], false, patches.fit);
compile("a fitted room's lamps", "basic", PHONE, ["USE_FOG", "USE_COLOR"], false, patches.glow);
for (const d of [[], ["USE_INSTANCING"], ["USE_COLOR"]]) compile("a building's own lamp" + (d.length ? ", " + d[0] : ""), "lambert", PHONE, ["USE_FOG", ...d], false, patches.lamp);
compile("the painted room behind a window", "basic", PHONE, ["USE_FOG", "USE_INSTANCING"], false, patches.room);
compile("a painted facade", "lambert", PHONE, ["USE_FOG"], false, patches.facade);
{
  const v = path.join(tmp, "dots.vert"); fs.writeFileSync(v, ["#version 300 es", "#define attribute in", "#define varying out", "precision highp float;", "precision highp int;", "uniform mat4 modelMatrix, modelViewMatrix, projectionMatrix, viewMatrix;", "uniform vec3 cameraPosition;", "in vec3 position;", ""].join("\n") + patches.dots);
  const r = spawnSync("glslangValidator", [v], { encoding: "utf8" }); say(r.status === 0, "the dots its windows become", r.status === 0 ? "" : (r.stdout + r.stderr).split("\n").filter((l) => /ERROR/.test(l)).slice(0, 6).join("\n"));
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? "\n" + bad + " FAILED" : "\nall shaders compile");
process.exit(bad ? 1 : 0);
