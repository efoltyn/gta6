// Run each game separately. Use the runtime registry, so new styles participate
// without an allowlist. Keep the same intact glass for both approach probes,
// then fire from one side, move through and repeat from the other side.
import {loadGame} from "./lib/city-node.mjs";
import {checkWindowCrossings} from "./lib/window-crossing.mjs";
import assert from "node:assert/strict";
const frontier=process.argv.includes("--frontier"), phone=process.argv.includes("--phone");
const G=loadGame({frontier,device:phone?"phone":"desktop"}), C=G.CBZ, T=G.THREE;
const root=new T.Group();
Object.assign(C.game,{mode:"city",state:"playing"}); C.scene.add(root);
C.city.arena={root,lots:[],roads:[],shopLots:[],minX:-500,minZ:-500,maxX:900,maxZ:900,groundHeightAt:()=>0};
C.cityWorldEnsure();
const catalog=[];
for (const {id} of C.facadeList()) {
  const def=C.facadeDef(id), levels=def.minStoreys || Math.min(3,def.maxStoreys);
  const retail=["showroom","garage","mainstreet"].includes(id);
  catalog.push([id,levels,{dress:{style:id},retail,showroom:retail&&id!=="mainstreet"}]);
}
for(const facade of ["masonry","brick","modern","glass","industrial","fortified","civic"])
  catalog.push(["bare-"+facade,3,{facade,dress:false}]);
catalog.push(["office",6,{office:true,dress:false}],["project",3,{boarded:true,dress:false}],
  ["rowhouse",3,{party:[false,false,true,true],dress:{style:"brickhouse"}}],
  ["parking",5,{garageGround:true,office:true,dress:false}],
  ["firestation",2,{apparatus:{w:3.7,h:4.2},fh:5.2,retail:true,dress:{style:"brick"}}],
  ["hangar",2,{garageGround:true,hangarBay:{s:0,w:10},fh:5,dress:false}],
  ["shop",2,{retail:true,dress:{style:"stone"}}]);
const pick=process.env.ONLY?.split(",");
const failures=[];
function run(index,[id,levels,opts]) {
  if(pick&&!pick.includes(id))return;
  const x=20+index%9*52,z=10+(index/9|0)*52;
  const size=levels>=8?24:16;
  const b=C.cityMakeBuilding(root,x,z,size,size-2,levels,0x988272,index%4,opts);
  const stats=checkWindowCrossings(G,root,b,id,x,z);
  if(!stats.panes || Object.keys(stats.misses).length)failures.push(id);
}
catalog.forEach((spec,i)=>run(i,spec));
assert.deepEqual(failures,[]);
