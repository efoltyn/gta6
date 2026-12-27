import {loadGame} from "./lib/city-node.mjs";
import {windowShot} from "./lib/window-shot.mjs";
import assert from "node:assert/strict";
const frontier=process.argv.includes("--frontier"),phone=process.argv.includes("--phone");
const G=loadGame({frontier,device:phone?"phone":"desktop"}), C=G.CBZ, T=G.THREE;
const P=C.player, rig=C.playerChar, root=new T.Group(), tr=C.characterTraversal;
Object.assign(C.game,{mode:"city",state:"playing"}); C.scene.add(root);
C.city.arena={root,lots:[],roads:[],shopLots:[],regions:[],minX:-500,minZ:-500,maxX:500,maxZ:500,center:{x:0,z:0},groundHeightAt:()=>0};
C.cityWorldEnsure();
P.radius=.38;
const V=T.Vector3;
const crossing={speed:7,sprinting:true,running:true,allowTop:true,cars:false};
C._landmassBuilders.find(l=>l.order===42).fn(C.city.arena);
// A full-height tower, including the drive-in hangar and the lift lobby.
const tower=C.cityMakeBuilding(root,70,75,36,32,52,0x223040,1,{
  garageGround:true,district:"core",hangarBay:{s:1,w:13,h:5.6,slotW:13,tail:9.5},
  dress:{style:"megabrace",helideck:true},glassKind:"clear",
  keepClear:[{x0:-18,x1:18,z0:-16,z1:16,y0:.01,y1:52*3.2-.01}],
});
C.cityTowerLobby({building:tower},{pt:(a,d)=>({x:tower.ox-16+d,z:tower.oz+a})},{
  box:tower.lbox,
  solid(y0,y1,minX,maxX,minZ,maxZ,ref){C.colliderAdd({y0,y1,minX,maxX,minZ,maxZ,ref});}
});
C.cityFlushPools(); root.updateMatrixWorld(true); C.markCollidersDirty(); C.surfaceIndexBuildNow?.();
const sites=C.govShells();
if(!frontier) {
  const command=sites.find(r=>r.site==="defence").b;
  assert(!command.windows.some(w=>w.win?.horiz && w.win.out===1),"no windows through a party wall");
}
const ground=w=>w.win && w.hh>.45 && w.win.fy0<.3 && Math.max(w.hw,w.hd)>.33;
const selected=sites.map(r=>[r.site+"-"+r.b.w,r.b.windows.filter(ground)]);
const levels=new Map();
for(const p of tower.windows) if(p.win && p.hh>.45) {
  const k=p.win.fy0+":"+p.win.horiz+":"+p.win.out;
  if(!levels.has(k))levels.set(k,p);
}
selected.push(["tower",[...levels.values()]]);
const offices=C.cityGlassRecs.filter(w=>w.frontageRole==="office-partition" && w.hh>.8 && Math.max(w.hw,w.hd)>.42);
assert(offices.some(w=>w._grp===tower.group));
const monitor=C.cityGlassRecs.filter(w=>w.frontageRole==="warehouse-monitor");
if(!frontier)assert.equal(monitor.length,20);
const report=[];
for(const dir of [1,-1]){
  C.cityGlassReset();
  const result={dir,shots:0,broken:0,clear:0,jumps:0,walks:0,obstructed:0,office:0,monitor:0};
  for(const [site,panes] of selected) {
    let passed=0;
    for(const p of panes) {
      const a=p.win,n=new V(a.horiz?0:a.out,0,a.horiz?a.out:0).multiplyScalar(dir),o=new V(p.x,p.y,p.z);
      const from=o.clone().addScaledVector(n,-.70),to=o.clone().addScaledVector(n,.70);
      function place(){
        P.pos.copy(o).addScaledVector(n,-1.22); P.pos.y=a.fy0;
        rig.group.position.copy(P.pos); P.grounded=true; P.vy=0;
      }
      place();
      const shot=windowShot(C,from,to,{pane:p});
      result.shots++;
      if(shot.broke)result.broken++;
      if(shot.clear)result.clear++;
      if(!p.shattered)continue;
      place();
      const probe=tr.probe(P,rig,n.x,n.z,crossing);
      if(!probe || (probe.endX-p.x)*n.x+(probe.endZ-p.z)*n.z<=P.radius) {
        if(a.y0-a.fy0<=.42 && !C.sweepCircle(from,to,P.radius,a.fy0+.44,a.fy0+1.76,{})){
          result.walks++;passed++;
        }else result.obstructed++;
        continue;
      }
      assert(tr.start(P,rig,n.x,n.z,crossing));
      for(let t=0;t<120 && P._traversal;t++)tr.step(P,rig,1/60,false);
      assert(!P._traversal && P.pos.clone().sub(o).dot(n)>P.radius,site+" landed in wall");
      passed++;result.jumps++;
    }
    // Physical props, stairs and internal partitions can prevent an approach.
    if(site.startsWith("agency-")||site.startsWith("defence-")||site==="tower")
      assert(passed>panes.length*.52,site+" blocked "+passed+" / "+panes.length);
    if(site==="freeport-64")assert(passed>=panes.length-2,"dock obstructs warehouse windows");
  }
  for(const p of [...offices,...monitor]){
    const n=new V(p.hw<p.hd?dir:0,0,p.hw<p.hd?0:dir),o=new V(p.x,p.y,p.z);
    const from=o.clone().addScaledVector(n,-.23),to=o.clone().addScaledVector(n,.23);
    const blocked=()=>C.sweepCircle(from,to,.09,p.y-.1,p.y+.2,{});
    assert(blocked(),"partition must block movement before a shot");
    const shot=windowShot(C,from,to,{pane:p});
    assert(shot.broke && !blocked(),"broken partition still solid at "+[p.x,p.y,p.z]);
    if(p.frontageRole==="office-partition")result.office++;else result.monitor++;
  }
  report.push(result);
  assert(result.broken>result.shots*.97,"too many windows stayed intact");
}
G.print(JSON.stringify({frontier,phone,buildings:sites.length,towerFaces:levels.size,report}));
