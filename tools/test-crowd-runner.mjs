// A sprint from behind a standing rally. First the crowd store at 15 Hz,
// then the promoted people through the real city's contact pass at render rate.
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
const THREE=createRequire(import.meta.url)("../src/vendor/three.r187.js");
const observed=process.argv.includes("--observe");
function setup(files) {
  const ticks={},pos=new THREE.Vector3(0,0,-20),player={pos,radius:.55,speed:0};
  const C={game:{mode:"city",state:"playing"},city:{},cityPeds:[],cityCops:[],player,camera:{position:pos},
    deviceClass:"desktop",CONFIG:{MOB_RIGS:0,CROWD_CAP:1800},floorAt:()=>0,onUpdate:(n,f)=>ticks[n]=f,onAlways(){},onReset(){}};
  const ctx=vm.createContext({window:{CBZ:C,THREE},CBZ:C,THREE,console,Math,performance});
  for(const file of files)vm.runInContext(readFileSync(new URL("../src/"+file+".js",import.meta.url),"utf8"),ctx,{filename:file});
  return {C,ticks,pos,player};
}
{
 const {C,pos,player}=setup(["entities/crowdstore","city/mob"]);
 const M=C.mob,S=C.crowds.S,id=M.form({at:{x:0,z:0},face:0,size:560,seed:33,side:"opposition",kind:"protest",hold:true,quiet:true,violent:0,anger:.05});
 const dt=1/15,step=()=>{C.crowds._step(dt); M._step(dt)};
 for(let i=0;i<45;i++)step();
 const rows=M.group(id).rows,prev=[];
 let peak=0,jerks=0,near=0,through=0;
 for(let i=0;i<55;i++){
   player.speed=player.velZ=6;
   pos.z+=6*dt;
   step();
   for(const j of rows){
     const x=S.x[j],z=S.z[j],d=Math.hypot(x-pos.x,z-pos.z),p=prev[j];
     if(p&&d<2.4){
       const dist=Math.hypot(x-p.x,z-p.z);
       peak=Math.max(peak,dist);near++;
       if(dist>.255)jerks++;
       if(d<.32)through++;
     }
     prev[j]={x,z};
   }
 }
 console.log({near,peak,jerks,through});
 if(!observed){assert(near>150);assert.equal(jerks,0);assert.equal(through,0);}
}
for(const fps of [30,60,120]){
 const {C,pos,player,ticks}=setup(["systems/spatialgrid","systems/humancontact"]);
 let seed=7; C.bodyImpact.rng=()=>((seed=seed*16807%2147483647)/2147483647);
 const dt=1/fps;
 for(let z=0;z<10;z++)for(let x=-2;x<=2;x++){
   const p={_mob:1,_mobAgent:C.cityPeds.length,kind:"civilian",state:"idle",pos:new THREE.Vector3(x*.63+(z%2?.14:-.14),0,z*.63),radius:.36};
   C.cityPeds.push(p);
 }
 pos.z=-1.8;
 const frame=()=>{for(const n of [.2,10.8,11.5,11.6,38,92])ticks[n](dt);};
 for(let i=0;i<fps;i++)frame();
 let peak=0,jerks=0,stall=0,closest=1,peakNpc=0;
 for(let i=0;i<2*fps;i++){
   const before=pos.clone(),originals=C.cityPeds.map(p=>p.pos.clone());
   player.speed=player.velZ=6;pos.z+=6*dt;
   const target=pos.clone();frame();
   peak=Math.max(peak,pos.distanceTo(target));
   if(pos.distanceTo(target)>.09)jerks++;
   if(pos.z-before.z<.3*dt)stall++;
   for(const p of C.cityPeds){
     closest=Math.min(closest,pos.distanceTo(p.pos));
     peakNpc=Math.max(peakNpc,p.pos.distanceTo(originals[p._mobAgent]));
   }
 }
 console.log({fps,progress:pos.z+1.8,peak,jerks,stall,closest,peakNpc});
 if(!observed){assert(pos.z>6 && pos.z<10.3);assert.equal(jerks,0);assert.equal(stall,0);assert(closest>.44);}      // (two trunks: 41 cm deep, 50 across)
}
// Promotion can also create the police line and the man who comes at you. Nobody is
// stood in, and whoever is after you comes up to the distance a fight is had at.
if(!observed) for(const variant of [{kind:"cop",_mob:1},{kind:"civilian"},{kind:"civilian",_mob:1,state:"fight"},{kind:"cop",_mob:1,huntPlayer:5},{kind:"civilian",_mob:1,state:"fight",char:{fightStance:true,group:{rotation:{y:0}}}}]){
 const {C,pos,ticks}=setup(["systems/spatialgrid","systems/humancontact"]);
 pos.z=0;
 const other={...variant,pos:new THREE.Vector3(0,0,.3),radius:.36},after=other.huntPlayer||other.char;
 C.cityPeds.push(other);
 for(let i=0;i<12;i++)ticks[38](.07);
 assert(pos.distanceTo(other.pos)>(after?.9:.44),(after?"whoever is after you keeps the fighting distance ":"nobody is stood in ")+pos.distanceTo(other.pos).toFixed(3));
}
