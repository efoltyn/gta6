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

const inc = (s) => s.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (m, n) => { if (THREE.ShaderChunk[n] == null) throw new Error("chunk " + n); return inc(THREE.ShaderChunk[n]); });
const loops = (s) => s.replace(/#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g,
  (m, a, b, body) => { let o = ""; for (let i = +a; i < +b; i++) o += body.replace(/\[\s*i\s*\]/g, "[ " + i + " ]").replace(/UNROLLED_LOOP_INDEX/g, i); return o; });
const nums = (s, L) => s.replace(/NUM_DIR_LIGHTS/g, 1).replace(/NUM_SPOT_LIGHTS/g, L.spot).replace(/NUM_SPOT_LIGHT_COORDS/g, 0).replace(/NUM_SPOT_LIGHT_MAPS/g, 0).replace(/NUM_RECT_AREA_LIGHTS/g, 0)
  .replace(/NUM_POINT_LIGHTS/g, L.point).replace(/NUM_HEMI_LIGHTS/g, 1).replace(/NUM_DIR_LIGHT_SHADOWS/g, 0).replace(/NUM_SPOT_LIGHT_SHADOWS_WITH_MAPS/g, 0).replace(/NUM_SPOT_LIGHT_SHADOWS/g, 0).replace(/\bNUM_[A-Z_]+\b/g, 0);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nightglsl-"));
function compile(name, kind, L, defs, coated) {
  const lib = THREE.ShaderLib[kind], sh = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  if (coated) { const m = new THREE.MeshLambertMaterial(); coat(m); m.onBeforeCompile(sh); }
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
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? "\n" + bad + " FAILED" : "\nall shaders compile");
process.exit(bad ? 1 : 0);
