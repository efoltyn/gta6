// node tools/test-snowboard.mjs [--desktop] [--mercy]
// Real height triangles, stick, controller, collider grid, character and damage
// calculation. Stop at the hand-off to the corpse or knockdown solver.
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
const log = console.log.bind(console);
const device = process.argv.includes("--desktop") ? "desktop" : "phone";
const frontier=!process.argv.includes("--mercy");
const G = loadGame({frontier,device}), C=G.CBZ, T=G.THREE, F=C.frontier;
const P=C.player, ch=C.playerChar, v=C.snowboardState, k=C.keys;
C.game.mode="city"; C.game.state="playing"; C.game.invuln=0;
C.city.arena={root:new T.Group(), roads:[], lots:[], shopLots:[], groundHeightAt:F?.height};
// (as in the game, city/world.js groundHeightAt: the land, and whatever is laid on it, the groomed run too)
const ground=(x,z)=>Math.max(F.height(x,z),C.cityGroundHeightAt(x,z));
if (frontier) C.registerGroundBase("city",ground);
const board=ch.group.getObjectByName("player-snowboard");
assert.equal(board.geometry,C.createSnowboard().geometry);
assert.equal(board.visible,false);
let axis, fling, fatal;
C.touchStickAxis=()=>axis;
C.body.fling=(_,opts)=>{fling=opts;};
C.cityKillPlayer=why=>{fatal=why; P.dead=true;};
function setup(x,z,angle,speed=4) {
  C.dismountSnowboard(true);
  P.hp=P.maxHp=200; P._armor=0; P.grounded=true; P.dead=false;
  P.pos.set(x,C.floorAt(x,z),z);
  axis=fling=fatal=null;
  k.w=k.s=k.d=k.a=k[" "]=false;
  assert(C.mountSnowboard({dirX:Math.sin(angle),dirZ:Math.cos(angle),speed}));
}
function step(hz) {
  C.feelDt=1/hz;
  assert(C.citySnowboardStep(C.feelDt));
  assert(Number.isFinite(P.pos.y+P.pos.x+P.pos.z+v.vy+v.vx+v.vz));
  if (v.grounded && v.mounted) assert(Math.abs(P.pos.y-C.floorAt(P.pos.x,P.pos.z)-.042)<1e-6);
}
if (!frontier) {
  const b=C._landmassBuilders.find(b=>/^lm:biome_snow\.js$/.test(b.bootKey)||b.order===30);
  b.fn(C.city.arena);
  C.registerGroundBase("city",C.snowTerrainHeightAt);
  assert(C.startSnowboardRun());
  const start=P.pos.clone();
  let frames=0;
  while(P.pos.z<start.z+370 && v.mounted && frames++<1800) {
    const p=P.pos;
    const err=Math.atan2(C.snowRunXAt(p.z+12)-p.x,12)-Math.atan2(v.vx,v.vz);
    const speed=Math.hypot(v.vx,v.vy,v.vz);
    axis={x:Math.max(-1,Math.min(1,-Math.sin(err)*4)),y:Math.min(.8,Math.max(-1,.25*(14-speed)-.26))};
    step(30);
  }
  const drop=start.y-P.pos.y;
  log(device,"Mount Mercy",{drop,seconds:frames/30,air:v.bestAir,crash:v.crash});
  assert(v.mounted && drop>95 && P.pos.z>=start.z+370 && v.bestAir>0);
  log("PASS");
  process.exit(0);
}
// Frontier world.js interpolates each of the two triangles per 20 m cell.
// A maximum is at a survey vertex. Check the entire mountain belt.
let peak={y:0};
for(let x=-3200;x<=2800;x+=20) for(let z=-4000;z<=-720;z+=20) {
  const y=C.floorAt(x,z);
  if(y>peak.y) peak={x,z,y};
}
log(device,peak);
assert(peak.y>620);
// It is a thing on the bar: no board, no ride; picked, he is on it; picked again, off it; a floor under him, under his arm.
const tick=(n=30)=>{for(let i=0;i<n;i++)for(const u of C.always||C.alwaysUpdaters||[])if(u.order===10.7||u.order===51.9||u.order===51.95)(u.fn||u)(1/30);};
P.pos.set(peak.x,peak.y,peak.z);P.grounded=true;P.dead=false;
C.game.cityHolstered=true;C.game.cityInv={};
assert(!C.inventory.selectKind("board"));tick();assert.equal(v.mounted,false);
C.game.cityInv.Snowboard=1;
assert.equal(C.inventory.entries().filter(e=>e.kind==="board").length,1);
assert(C.inventory.selectKind("board"));tick();
assert.equal(v.mounted,true);assert(C.inventory.entries().find(e=>e.kind==="board").active);
assert(C.inventory.selectKind("board"));tick();
assert.equal(v.mounted,false);assert.equal(board.visible,false);
{const at=C.ground.at,un=C.snowLook.onRun;C.ground.at=()=>"asphalt";C.snowLook.onRun=()=>false;
 C.inventory.selectKind("board");tick();assert.equal(v.mounted,false);assert.equal(board.visible,true);
 C.ground.at=at;C.snowLook.onRun=un;tick();assert.equal(v.mounted,true);
 C.inventory.selectKind("board");tick();assert.equal(v.mounted,false);}
F.skiHill(C.city.arena,{name:"Pinecrest"},2);
assert.equal(C.city.arena.root.children.filter(o=>o.geometry===board.geometry).length,3);
const R=F.skiRun(2);
function run(angle,hz,limit=0,piste=false) {
  setup(...(piste?R.pts[2]:[peak.x,peak.z]),angle);
  let i=2,frames=0,maxAir=0,top=0,off=0,metres=0;
  while(v.mounted && P.pos.y>2 && frames<100*hz) {
    const speed=Math.hypot(v.vx,v.vy,v.vz), p=P.pos;
    // Throttle / brake is not ground guidance on the summit. On Pinecrest's
    // marked run look 5 stations ahead and carve toward the centre line.
    let steer=0;
    if(piste) {
      const dist=j=>Math.hypot(p.x-R.pts[j][0],p.z-R.pts[j][1]);
      while(i<R.pts.length-1&&dist(i+1)<dist(i)) i++;
      if(i>=R.pts.length-5) break;
      off=Math.max(off,F.pisteAt(p.x,p.z)?.d??Infinity);
      const b=R.pts[Math.min(i+5,R.pts.length-1)];
      const e=Math.atan2(b[0]-p.x,b[1]-p.z)-Math.atan2(v.vx,v.vz);
      steer=Math.max(-1,Math.min(1,-Math.sin(e)*4));
    }
    axis={x:steer,y:limit?Math.max(-1,Math.min(.8,.25*(limit-speed)-.26)):1};
    step(hz);
    frames++;
    top=Math.max(top,speed); maxAir=Math.max(maxAir,v.airT); metres+=speed/hz;
    if(speed<.1&&frames>hz*8) break;
  }
  if(v.crash) {
    assert(P.hp<200);
    assert(!v.mounted && !board.visible && !P._snowboard);
    if(P.dead) assert.equal(fatal,"snowboard crash");
    else assert(fling && fling.force>0);
  }
  const round=n=>Math.round(n*100)/100;
  return {hz,seconds:round(frames/hz),metres:Math.round(metres),minHeight:round(P.pos.y),top:round(top),maxAir:round(maxAir),
    off:round(off),finish:piste?i>=R.pts.length-5:P.pos.y<=2,crash:v.crash,dead:P.dead,hp:Math.max(0,round(P.hp))};
}
for(const hz of [24,30,60,120]) {
  const marked=run(2.22,hz,14,true), fast=run(2.5,hz);
  log("Pinecrest",marked,"Frostback, full tuck",fast);
  assert(marked.finish && !marked.crash && marked.off<R.half);
  assert(fast.hp<170 && fast.crash==="landing");
}
// OFF THE RUN. The range is rock and gullies, sixty degrees under its summits: straight down from there without a brake nobody
// arrives. On the snow that lies on its lower sides he does who goes at a walk's ten metres a second and keeps to the fall line, and
// at sixteen every second one is thrown.
{
  const runs=Array.from({length:72},(_,i)=>run(i*Math.PI/36,30));
  const counts={trials:runs.length,valley:runs.filter(r=>r.minHeight<15&&!r.crash).length,
    crashed:runs.filter(r=>r.crash).length,dead:runs.filter(r=>r.dead).length};
  log("Tucked",counts);
  assert(counts.crashed>20 && counts.dead>0 && counts.crashed>counts.dead);
}
const H=C.floorAt, fall=(x,z,e)=>Math.atan2(H(x-e,z)-H(x+e,z),H(x,z-e)-H(x,z+e)), sides=[];
for(let k=0;sides.length<72;k++) {
  const x=-3000+5800*C.hash01(k,1,7), z=-3900+3000*C.hash01(k,2,7), g=Math.hypot(H(x+3,z)-H(x-3,z),H(x,z+3)-H(x,z-3))/6;
  if(H(x,z)>120 && g>.27 && g<.78 && C.surfaceAt(x,z)?.kind==="snow") sides.push([x,z]);
}
for(const limit of [10,16]) {
  let thrown=0, metres=0;
  for(const [x,z] of sides) {
    setup(x,z,fall(x,z,3));
    for(let f=0;f<360&&v.mounted;f++) {
      const p=P.pos, speed=Math.hypot(v.vx,v.vy,v.vz), e=fall(p.x,p.z,8)-Math.atan2(v.vx,v.vz);
      axis={x:Math.max(-1,Math.min(1,-Math.sin(e)*3)),y:Math.max(-1,Math.min(.8,.25*(limit-speed)-.26))};
      step(30); metres+=speed/30;
    }
    if(v.crash) thrown++;
  }
  log(limit+" m/s on the range's snow",{rides:sides.length,thrown,metres:Math.round(metres/sides.length)});
  assert(metres/sides.length>90 && thrown<sides.length*(limit>12?.65:.33));
}
// Ollie, edge direction, attachment and a mid-flight obstacle against the real solver.
C.registerGroundBase("city",()=>0);
C.surfaceAt=()=>({kind:"snow",firm:.88});
setup(0,0,0,12);
k.d=true;
for(let i=0;i<18;i++) step(60);
assert(P.pos.x<0,"turn right when the camera looks down +z");
ch.group.updateMatrixWorld(true);
const inverse=board.matrixWorld.clone().invert();
for (const k of ["ll","rl"]) {
  const foot=ch.parts[k].userData.foot;
  const ankle=new T.Vector3().setFromMatrixPosition(foot.matrixWorld).applyMatrix4(inverse);
  assert(Math.abs(Math.abs(ankle.z)-.265)<.02 && Math.abs(ankle.y-.11)<.03);
}
setup(0,0,0,16);
k[" "]=true;step(30);
assert(!v.grounded && !C.dismountSnowboard(false));
const wall={minX:-2,maxX:2,minZ:4,maxZ:4.2,y0:0,y1:4};
C.colliderAdd(wall);
for(let i=0;i<45&&v.mounted;i++) step(30);
assert.equal(v.crash,"obstacle"); assert(P.pos.z<4);
C.colliderRemove(wall);
setup(0,0,0,13);
k[" "]=true;
for(let i=0;i<30;i++)step(30);
assert(v.grounded && v.bestAir>.55 && v.bestAir<1 && !v.crash);
k[" "]=false;k.s=true;
for(let i=0;i<100;i++)step(30);
assert(C.dismountSnowboard(false));
assert.equal(P._snowboard,null);
log("PASS");
