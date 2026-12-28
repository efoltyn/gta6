// node tools/test-city-air.mjs [--phone] [--frontier]
// Drive daylight and draw the real city materials through three's program
// builder. The Node rig captures shader pairs. Khronos validates them offline.
import assert from "node:assert/strict";
import {mkdtempSync, writeFileSync, unlinkSync, rmdirSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {join} from "node:path";
import {loadGame} from "./lib/city-node.mjs";

const frontier=process.argv.includes("--frontier"), device=process.argv.includes("--phone") ? "phone" : "desktop";
const {CBZ:C, THREE:T, gl, print, errors}=loadGame({frontier, device});
const r=C.renderer, scene=new T.Scene(), cam=new T.PerspectiveCamera(60,1,.1,3000);
scene.fog=new T.Fog(0xb6c4c8,300,650);
const mats=[new T.MeshLambertMaterial(),new T.MeshStandardMaterial(),new T.MeshPhongMaterial(),C.metroFabric.material()];
for(const mat of mats){
  const box=new T.Mesh(new T.BoxGeometry(9,9,9),mat);
  box.position.z=-100;
  scene.add(box);
}
const uniform=gl.uniform1f;
let strength, uploads=0;
gl.uniform1f=(loc,v)=>{
  if(loc?._fake?.name==="cbzCityAir"){strength=v;uploads++;}
  return uniform(loc,v);
};
function light({sun=1,cloud=0,inside=0,mode="city",under=false}={}){
  C.game.mode=mode;
  C.sunHeight=sun;
  C.weather={overcast:cloud};
  C.lightRig.place.inside=inside;
  C.cityCameraSubmerged=()=>under;
  C.lightRig.daylight(Math.max(0,sun),0);
  return strength;
}
light();
r.render(scene,cam);
assert.equal(strength,1,"new programs receive daylight");
const first=uploads;
light();
assert.equal(uploads,first,"steady sky must not walk the programs");
assert.equal(light({cloud:.5}),.5);
assert.equal(light({cloud:1}),0);
assert.equal(light({sun:.26}),.5);
assert.equal(light({sun:0}),0);
assert.equal(light({sun:-.8}),0);
assert.equal(light({inside:.5}),.5);
assert.equal(light({inside:1}),0);
assert.equal(light({under:true}),0);
assert.equal(light(),1);
assert.equal(light({mode:"escape"}),0);
assert.equal(light(),1);
C.CONFIG.AERIAL_HAZE_V1=false;
assert.equal(light(),0);
// FogExp2 has no fogFar. The open-sea tail must compile away there.
scene.fog=new T.FogExp2(0x888888,.001);
for(const mat of mats)mat.needsUpdate=true;
r.render(scene,cam);
assert.deepEqual(errors,[]);

// Regression for radial range and colour. Compare the middle distance
// correction before the final horizon mix. At long range the existing
// terrain air owns scaled facades, including in flight.
const chunk=T.ShaderChunk.fog_fragment;
assert.match(chunk,/0\.26 \* cbzPath \/ \( cbzPath \+ 520\.0 \) - cbzLongAir/);
assert.match(chunk,/cbzFogLen - cbzFogD, 0\.0 \) \/ 6750\.0/);
assert(chunk.indexOf("cbzVeil")<chunk.indexOf("float cbzFogF ="));
const veil=(d,scale=1,y=2)=>{
  const path=Math.max(0,d-45),long=d*(1-scale)/6750;
  return Math.max(0,.26*path/(path+520)-long)*(.30+.70*Math.exp(-y/110));
};
function shade(rgb,d,end=0){
  const fog=[.89,.91,.94], k=veil(d), l=rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
  return rgb.map((x,i)=>((x+(l-x)*k*.75)*(1-k)+fog[i]*[.73,.84,.98][i]*k)*(1-end)+fog[i]*end);
}
const brick=[.66,.32,.19], black=[.1,.1,.1], white=[.8,.8,.8];
assert.deepEqual(shade(brick,40),brick);
assert.deepEqual(shade(brick,650,1),[.89,.91,.94]);
let contrast=1,saturation=1;
for(const d of [50,125,250,500,900]){
  const b=shade(black,d),w=shade(white,d),c=shade(brick,d);
  assert(b[2]>b[1]&&b[1]>b[0],"subtle cool veil");
  assert(w[0]-b[0]<contrast);
  assert(c[0]-c[2]<saturation);
  contrast=w[0]-b[0]; saturation=c[0]-c[2];
}
assert(veil(500,1,400)<veil(500)*.4);
assert(veil(500,.1)>0&&veil(500,.1)<veil(500));
assert.equal(veil(2000,.1),0);

const pairs=gl.fake.programs.map(p=>p._fake.shaders.map(s=>s._fake.source)).filter(pair=>pair.some(s=>s.includes("cbzVeil")));
assert(pairs.length>=2*mats.length);
assert(pairs.some(pair=>pair.some(s=>s.includes('#define FOG_EXP2'))));
assert(pairs.some(pair=>pair.some(s=>s.includes("uCbzHazePar"))),"metro air not exercised");
const compiler=spawnSync("glslangValidator",["--version"]).status===0;
if(compiler) {
  const dir=mkdtempSync(join(process.cwd(),".air-check-"));
  const paths=[join(dir,"city.vert"),join(dir,"city.frag")];
  try {
    for(const pair of pairs){
      // glslang reserves the name of three's average() helper.
      pair.forEach((src,i)=>writeFileSync(paths[i],src.replace(/\baverage\b/g,'cbzAverage')));
      const linked=spawnSync("glslangValidator",["-l",...paths],{encoding:"utf8"});
      assert.equal(linked.status,0,linked.stdout+linked.stderr);
    }
  } finally { for(const file of paths)unlinkSync(file);rmdirSync(dir); }
}
// A reflection or CCTV camera must not consume the pending sun map
// update. The player's colour target must, or light shafts lag a frame.
const rt=new T.WebGLRenderTarget(64,64), sm=r.shadowMap, sun=new T.DirectionalLight();
sm.enabled=true; sm.autoUpdate=false;
sun.castShadow=true; sun.shadow.mapSize.set(64,64); sun.position.set(20,50,0);
scene.add(sun);
scene.children[0].castShadow=true;
r.setRenderTarget(rt);
sm.needsUpdate=true;
r.render(scene,cam);
assert(sm.needsUpdate&&!sun.shadow.map);
rt.cityOpticsMain=true;
r.render(scene,cam);
assert(!sm.needsUpdate&&sun.shadow.map);
r.setRenderTarget(null);rt.dispose();
assert.deepEqual(errors,[]);
print({frontier,device,linked:compiler?pairs.length:"validator unavailable",veil200:veil(200),veil500:veil(500),veil500Above:veil(500,1,400)});
