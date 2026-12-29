// A war's landing without the player's boat (city/naval.js war): the ships come from far out, the holders run to their bags, one side is left, and
// what is left belongs to the war (frontier/landings.js).   node tools/test-war-landing.mjs [--phone]
import {loadGame} from './lib/city-node.mjs';
import assert from 'node:assert/strict';
const has=k=>process.argv.includes('--'+k),phone=has('phone');
let seed=+(process.argv.find(a=>/^--seed=/.test(a))||'--seed=47').slice(7);
Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const G=loadGame({device:phone?'phone':'desktop',search:'seed=90210'}),{CBZ:C,THREE:T}=G,P=C.player,g=C.game,N=C.navalLanding;
Object.assign(g,{mode:'city',cityOrigin:'exec',cityOriginPicked:true,state:'playing'});C.loopHold=true;C.studio||={};C.studio.root='src/';
const pending=C.milModels.load(['m1_abrams']);for(let i=0;i<130&&!C.milModels.has('m1_abrams');i++)await G.play(1);await pending;
const root=new T.Group();C.scene.add(root);
C.city.arena={root,xLines:[],zLines:[],roads:[],lots:[],shopLots:[],minX:-900,maxX:900,minZ:-900,maxZ:900,groundHeightAt:()=>0};
Object.assign(C,{vehicleRoot:()=>root,cityWaterAt:(x,z)=>z<0,citySeaBedDepth:()=>20,citySeaHeightAt:()=>0,floorAt:()=>0,builtTopAt:()=>-Infinity});C.cityWorldEnsure();
P.pos.set(60,0,70);P.dead=false;C.camera.position.set(60,2,75);C.camera.lookAt(0,1,-60);C.camera.updateMatrixWorld(true);
const step=(n,key)=>C.updaters.find(a=>a.order===n&&String(a.fn).includes(key)).fn;
const ticks=[step(9.4,'tickRamp'),step(9.5,'activeMode'),step(12.68,'rollOff'),N.step,step(12.7,'H.vehicles'),step(38.8,'nMarine'),step(38.81,'syncMounted')],dt=1/(phone?30:60);
let end=null;const kits={landing:0,shore:0};
const r=N.war({sea:{x:0,z:-90},heading:0,kit:(p,s)=>kits[s]++,done:(w,o)=>{end={w,o};}});assert(r,'no beach');assert(!N.offer(null));
const q=N.state(),phases=[],times=[];let start=null,run=0;G.print('beach',r,'from',q.far);assert(q.far<-400);
for(let n=0;n<200/dt&&!end;n++){
  g.elapsed+=dt;C.now+=dt*1000;if(q.phase!==phases.at(-1)){phases.push(q.phase);G.print((n*dt).toFixed(1),q.phase,'men',q.team.length,q.beach.length,'step',q.step);}
  if(!start&&q.beach.length===5)start=q.beach.map(a=>Math.hypot(a.pos.x-r.x,a.pos.z-r.z));if(q.phase==='crossing'&&q.t>25)run=Math.max(run,...q.beach.filter(a=>!a.dead).map(a=>Math.hypot(a.pos.x-r.x,a.pos.z-r.z)));
  const t=performance.now();for(const k of ticks)k(dt);times.push(performance.now()-t);
}
times.sort((a,b)=>a-b);G.print({phases,kits,end:end&&{w:end.w,team:end.o.team.length,beach:end.o.beach.length,tank:!!end.o.tank},start,p95:times[Math.floor(times.length*.95)],max:times.at(-1)});
assert(end,'it never ended');assert(['landing','shore'].includes(end.w),end.w);assert.equal(kits.landing,6);assert(kits.shore>0);assert(phases.includes('crossing'));
assert.equal(N.state(),null);for(const a of end.o.team.concat(end.o.beach))assert(!a.dead&&!a._navalMission&&!a._npcAttached&&a.group.parent,'a survivor is not free');
if(end.w==='landing')assert(end.o.team.length>0);
G.print('PASS war landing',end.w);process.exit(0);
