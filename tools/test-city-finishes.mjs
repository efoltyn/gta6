// node tools/test-city-finishes.mjs [--frontier] [--phone]
// Exercise the real street kits and material hooks, then validate the actual
// GLSL pairs Three sent to the fake WebGL context when glslang is installed.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {spawnSync} from "node:child_process";
import {loadGame} from "./lib/city-node.mjs";
const frontier = process.argv.includes("--frontier");
const device = process.argv.includes("--phone") ? "phone" : "desktop";
const {CBZ:C, THREE:T, gl, print} = loadGame({frontier, device});
const validator = !spawnSync("glslangValidator", ["--version"]).error;

function patched(mat, type) {
  const {vertexShader, fragmentShader} = T.ShaderLib[type];
  const sh = {vertexShader, fragmentShader, uniforms:{}};
  mat.onBeforeCompile(sh, C.renderer);
  return sh;
}
function inspect(tex, n) {
  assert(tex.isDataTexture && tex.generateMipmaps && tex._shared);
  assert.equal(tex.wrapS, T.RepeatWrapping);
  assert.equal(tex.wrapT, T.RepeatWrapping);
  assert.equal(tex.colorSpace, T.NoColorSpace);
  const {data, width, height} = tex.image;
  assert.equal(width, n);
  assert.equal(height, n);
  // A tile seen from a distance must converge to neutral relief, with real
  // roughness and coverage variation underfoot and no bias across seams.
  for (let c = 0; c < 4; c++) {
    let sum = 0, sum2 = 0;
    for (let i = c; i < data.length; i+=4) {
      const s = data[i]/255;
      sum += s; sum2 += s*s;
    }
    const mean = sum/(n*n);
    assert(Math.abs(mean-0.5)<(c<2 ? .002 : .03), [tex.name, c, mean]);
    assert(sum2/(n*n)-mean*mean>.001, [tex.name,c,"flat channel"]);
  }
  return data.length;
}
const first = C.streetKit.sharedAsphalt(3.6,2), second = C.streetKit.sharedAsphalt(3.6,1);
const road = patched(first,"standard");
assert.equal(road.uniforms.asAggregate.value, patched(second,"standard").uniforms.asAggregate.value);
assert.equal(first.metalness,0);
assert(!first.normalMap && !first.roughnessMap);
assert.match(road.fragmentShader,/asSlope\.x/);
const paint = C.vehicleMat("paint",0x7f8286), car = patched(paint,"physical");
assert.equal(car.uniforms.cbzFinish.value, patched(paint.clone(),"physical").uniforms.cbzFinish.value);
assert(car.uniforms.cbzFlake.value>0);
assert(!paint.map && !paint.normalMap && !paint.metalnessMap && !paint.roughnessMap);
assert.match(car.fragmentShader,/material\.clearcoat \*= 1.0 - cbzSteel - cbzPrimer/);
assert.match(car.fragmentShader,/metalnessFactor \+= .*cbzFilm\.a/);
const size = device==="phone" || C.lowPowerGPU ? 128 : 256;
const bytes = inspect(road.uniforms.asAggregate.value,size)+inspect(car.uniforms.cbzFinish.value,size/2);
const brick = C.wallSkin.mat(0x8b604e,1,true);
const panel = C.wallSkin.wear(new T.MeshStandardMaterial({vertexColors:true}));
const wk = patched(panel,"standard");
assert.equal(wk.uniforms.wkTex,patched(brick,"lambert").uniforms.wkTex);
assert.match(wk.fragmentShader,/wkMetal = mix\(wkMetal/);
assert.match(wk.fragmentShader,/vec2 relief = /);
const wet = C.always.find(a=>a.order===92.1 && String(a.fn).includes("WET.value"));
const weather=C.weather;
C.weather={wetness:.67};
wet.fn(1/60);
assert.equal(wk.uniforms.wkWet.value,.67);
C.weather=weather;
const scene = new T.Scene();
scene.fog = new T.Fog(0x888888,80,1400);
scene.add(new T.DirectionalLight(),new T.HemisphereLight(),new T.PointLight());
const g = new T.BoxGeometry();
for (const mat of [first,paint,brick,panel]) scene.add(new T.Mesh(g,mat));
scene.add(new T.InstancedMesh(g,paint.clone(),2),new T.InstancedMesh(g,brick,2));
C.renderer.compile(scene, C.camera);
const tmp = fs.mkdtempSync(path.join(process.cwd(),".finish-"));
let pairs=0;
try {
  for (const program of gl.fake.programs) {
    const [v,f] = program._fake.shaders.map(s=>s._fake.source);
    if(!/asAggregate|wkWall|cbzFinish/.test(f)) continue;
    pairs++;
    if(!validator) continue;
    const vs=path.join(tmp,"city.vert"), fsName=path.join(tmp,"city.frag");
    // glslang reserves "average" for its own extensions. Three uses the
    // same name for a helper in both stages (as in night-shader-check).
    fs.writeFileSync(vs,v.replace(/\baverage\b/g,"threeAverage"));
    fs.writeFileSync(fsName,f.replace(/\baverage\b/g,"threeAverage"));
    const q=spawnSync("glslangValidator",["-l",vs,fsName],{encoding:"utf8"});
    assert.equal(q.status,0,(f.match(/asAggregate|wkWall|cbzFinish/)||[])[0]+"\n"+q.stdout+q.stderr);
  }
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
assert(pairs>=6, "missing real shader variant");
C.CONFIG.GFX_SURFACE_TEX = false;
assert(!patched(paint,"physical").uniforms.cbzFinish);
const plain = C.asphaltDetail(C.roadMat({aggregate:true}),{});
assert(!patched(plain,"standard").uniforms.asAggregate);
print(JSON.stringify({frontier, device, tier:C.qualityLevel, bytes, pairs, validator}));
