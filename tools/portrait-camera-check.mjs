// Project the real city camera through the shipping THREE build, without a browser.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import assert from "node:assert/strict";
const THREE = createRequire(import.meta.url)("../src/vendor/three.r187.js");
const programs = ["systems","city"].map(name => new vm.Script(
  readFileSync(new URL("../src/"+name+"/camera.js",import.meta.url),"utf8"),{filename:name+"/camera.js"}));
function frame({aspect=588/1189,device="phone",touch=true,mode="city",speed=0,tier="empty",yaw=0,reverse=false,room=false,wall=false}={}) {
  const camera = new THREE.PerspectiveCamera(60,aspect,.08,1000);
  const player = {pos:new THREE.Vector3(),sprint:speed>5};
  const C = {camera,player,game:{mode,state:"playing"},deviceClass:device,touchMode:touch,
    SPAWN:{x:0,z:0},TUNE:{sens:1,camDist:8},CONFIG:{},canvas:{addEventListener(){}},onAlways(){},keys:{},
    colliders:[],camColliders:[],losBlockers:[],floorAt:()=>0,islandModeOn:m=>m==="survival",
    weaponThirdPersonActive:()=>tier!=="empty",tpPresenting:()=>tier==="fire"||tier==="ads",isADS:()=>tier==="ads"};
  const win = vm.createContext({CBZ:C,THREE,console,performance,document:{addEventListener(){}},addEventListener(){}});
  win.window=win;
  for(const program of programs) program.runInContext(win);
  C.cam.yaw=yaw;
  if(reverse) C.camSetShoulder(-1);
  if(wall) C.colliders.push({minX:-6,maxX:6,minZ:2.2,maxZ:2.4,y0:0,y1:4});
  if(room) C.colliders.push({minX:-4,maxX:4,minZ:-4,maxZ:4,y0:2.55,y1:3},
    {minX:-1.6,maxX:-1.5,minZ:-4,maxZ:4},{minX:1.5,maxX:1.6,minZ:-4,maxZ:4});
  for(let i=0;i<180;i++){
    player.pos.x-=speed*Math.sin(yaw)/60;player.pos.z-=speed*Math.cos(yaw)/60;
    C.updateCamera(1/60);
  }
  camera.updateMatrixWorld();
  function project(x,y,z) {
    const p = new THREE.Vector3(x,y,z).applyAxisAngle(new THREE.Vector3(0,1,0),yaw).add(player.pos).project(camera);
    return [(1+p.x)/2,(1-p.y)/2];
  }
  return {head:project(0,1.8,0),foot:project(0,0,0),hip:project(0,.9,0),left:project(-.36,.88,.16),knee:project(-.14,.44,.12),
    lens:camera.position.toArray(),view:camera.quaternion.toArray(),fov:camera.fov,room:C.camAudit().enclosure};
}
// The game spans the bottom 1189 of 1280 px in the 588 px-wide reference.
// The movement knob is at (120,954), with a 46px radius. Add a 16px margin.
// Also check the near knee against the 102px movement disc below that knob.
const thumb = (p,y) => Math.hypot(p[0]*588-120,p[1]*1189+91-y);
const before = frame({touch:false,speed:7}), after = frame({speed:7});
assert.ok(before.hip[0]<.33 && thumb(before.left,954)<62);
assert.ok(thumb(after.left,954)>62 && thumb(after.knee,1062)>102);
assert.ok(before.foot[1]-after.foot[1]>.03 && before.foot[1]-after.foot[1]<.06);
console.log("Reference running frame",JSON.stringify({before,after,thumbPixels:[thumb(before.left,954),thumb(after.left,954)]}));
let checks = 0;
for (const aspect of [390/844,588/1189,360/640,414/736,0.68])
  for (const speed of [0,2,7]) for (const tier of ["empty","carry"]) for (const yaw of [0,1.65,-2.2]) {
    const q = frame({aspect,speed,tier,yaw});
    assert.ok(q.hip[0]>.48 && q.hip[0]<.50 && q.head[1]>.47 && q.foot[1]<.88);
    assert.ok(q.left[0]>.32);
    checks++;
  }
assert.ok(Math.abs(frame({reverse:true}).hip[0]+after.hip[0]-1)<.001);
const clipped=frame({wall:true});
assert.ok(clipped.lens[2]<2.1 && clipped.lens[2]>1.6 && clipped.hip[0]>.47);
assert.ok(frame({room:true}).room>.95);
for (const opts of [{tier:"ads"},{tier:"fire"},{device:"tablet"},{device:"desktop"},{aspect:1.1},{aspect:2.15},
                    {mode:"escape"},{mode:"survival"},{room:true}]) {
  assert.deepEqual(frame(opts),frame({...opts,touch:false}),"unchanged "+JSON.stringify(opts));
}
console.log("PASS",checks,"walking, sprint, idle and carry projections, shoulder swap, wall clamp, room and control views");
