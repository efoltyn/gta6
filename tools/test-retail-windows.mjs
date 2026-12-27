// Every city store type. Use the first actual parcel for each trade. The
// district's architecture, floor plan, closets and counters are generated
// by the city's own shop and fit-out passes.
import fs from "node:fs";
import assert from "node:assert/strict";
import {loadGame} from "./lib/city-node.mjs";
import {windowShot} from "./lib/window-shot.mjs";
const frontier=process.argv.includes("--frontier");
const G=loadGame({frontier,device:frontier?"phone":"desktop"}), C=G.CBZ, T=G.THREE;
const P=C.player, rig=C.playerChar, root=new T.Group(), tr=C.characterTraversal;
Object.assign(C.game,{mode:"city",state:"playing"}); C.scene.add(root);
const plan=frontier ? C.frontier.plan(0,0): C.downtownPlan(0,0);
const rows=fs.readFileSync(new URL("../src/city/buildings.js",import.meta.url),"utf8").split("const SHOPS = [")[1].split("];")[0];
const kinds=new Map([...rows.matchAll(/\{ kind:\s*"([^"]+)".*storeys: (\d+)/g)].map(m=>[m[1],+m[2]]));
for(const r of C.CIVIC_SHOPS)kinds.set(r.kind,r.storeys);
const lots=[];
for(const [use,storeys] of kinds) {
  let lot=plan.lots.find(l=>l.plan.use===use);
  if(!lot) {
    const t=lots.length;
    lot={cx:250+t%4*40,cz:-200+40*(t>>2),w:30,d:30,bi:40,bj:t,face:{side:t%4},district:0,plan:{use,storeys},_sample:true};
  }
  lots.push(lot);
}
const city=C.city.arena={root,lots,plan,blocks:plan.blocks,districts:C.CITY.districts || [],rng:C.seedStream("world"),
  xLines:plan.xLines,zLines:plan.zLines,NX:plan.NX,NZ:plan.NZ,N:plan.NZ,roads:[],shopLots:[],regions:[],
  minX:-500,minZ:-500,maxX:500,maxZ:500,center:{x:0,z:0},groundHeightAt:()=>0,districtAt:()=>null,
  lotAt:(x,z)=>lots.find(l=>Math.abs(l.cx-x)<l.w/2+2&&Math.abs(l.cz-z)<l.d/2+2)||null,
  blockOf:(i,j)=>plan.blocks[i*plan.NZ+j]||null,lotsOnBlock:(i,j)=>lots.filter(l=>l.bi===i && l.bj===j)};
C.cityWorldEnsure();
P.radius=.38;
C.cityBuildings(city);
for (const l of lots) {
 if(l.kind==="bank")C.cityBankDress?.(l);
 if(l.kind==="casino")C.dressCasino?.(root,l);
}
C.cityFlushPools();
assert(kinds.size>=34, "lost a shop category");
const records=[];
for(const lot of lots){
 const b=lot.building, fit=C.fitoutBuildNow(b,0), gas=b.fuelStation;
 const glass=gas?C.cityGlassRecs.filter(w=>Math.abs(w.x-lot.cx)<lot.w/2 && Math.abs(w.z-lot.cz)<lot.d/2):b.windows;
 const panes=(glass||[]).filter(w=>gas||w.win&&w.win.fy0<.4);
 const r={kind:lot.kind,plan:!lot._sample,fit:!!fit,fitMeshes:fit?.meshes?.length||0,cols:fit?.cols?.length||0,panes:panes.length};
 records.push({r,b,panes,fit,lot});
}
root.updateMatrixWorld(true); C.markCollidersDirty(); C.surfaceIndexBuildNow?.();

const V=T.Vector3, crossing={speed:7,running:true,sprinting:true,allowTop:true,cars:false};
const allProps=new Set(records.flatMap(({fit})=>fit?.cols||[])), totals={};
const grade=C.cityGlassRealityAudit();
assert(grade.frontageColumns>0 && !grade.offGradeColumns && !grade.colliderMissing,JSON.stringify(grade));
const testPane=C.cityGlassRecs.find(w=>w.frontageRole==="storefront" && w.y-w.hh<.6);
assert(testPane);
testPane.y+=.15;
assert.equal(C.cityGlassRealityAudit().offGradeColumns,1,"grade check failed to detect a lifted pane");
testPane.y-=.15;
const partition=C.cityGlassRecs.filter(w=>w.frontageRole==="realtor-partition");
if(!frontier) assert(partition.length>2,"missing realtor glass");
let partitionShots=0;
for(const dir of [1,-1]) {
  C.cityGlassReset();
  for (const p of partition) {
    const n=new V(p.hw<p.hd?dir:0,0,p.hw<p.hd?0:dir), o=new V(p.x,p.y,p.z);
    const from=o.clone().addScaledVector(n,-.23),to=o.clone().addScaledVector(n,.23);
    const blocked=()=>C.sweepCircle(from,to,.065,p.y-.1,p.y+.2,{});
    assert(blocked(),"realtor partition missing solid pane");
    const shot=windowShot(C,from,to,{pane:p});
    assert(shot.broke && !blocked(),"realtor partition remains solid after shot "+[p.x,p.y,p.z]);
    partitionShots++;
  }
  const blocked=[];
  for(const {r,b,panes,lot,fit} of records){
    const stat=r[dir===1?"out":"in"]={fired:0,broken:0,clear:0,fit:0,cross:0,walk:0,blockedByFit:0};
    for(const p of panes){
      if(!p.col)continue;
      const a=p.win,fy=a?a.fy0:p.y-p.hh-.45;
      const n=(a?new V(a.horiz?0:a.out,0,a.horiz?a.out:0):new V(-Math.sin(p.yaw||0),0,-Math.cos(p.yaw||0))).multiplyScalar(dir);
      const o=new V(p.x,p.y,p.z),from=o.clone().addScaledVector(n,-.75),to=o.clone().addScaledVector(n,.75);
      const place=()=>{
        P.pos.copy(o).addScaledVector(n,-1.22); P.pos.y=fy; P.grounded=true; P.vy=0;
        rig.group.position.copy(P.pos);
      };
      place();
      const shot=windowShot(C,from,to,{pane:p});
      stat.fired++;
      if(shot.broke)stat.broken++;
      if(shot.clear)stat.clear++;
      if(!shot.clear || !shot.broke) {
        const h=from.clone().addScaledVector(n, shot.blockedAt??.75), snap=x=>+x.toFixed(2);
        const colliders=C.queryCollidersNear(h.x,h.z,.02,[]).filter(c=>c.pane!==p&&
          c.minX-.02<h.x && c.maxX+.02>h.x && c.minZ-.02<h.z && c.maxZ+.02>h.z&&
          (c.y0==null||c.y0<h.y) && (c.y1==null||c.y1>h.y));
        const cause=colliders.map(c=>[allProps.has(c)?"fit":b.colliders?.includes(c)?"built":"ext",
          snap(c.maxX-c.minX),snap(c.maxZ-c.minZ),c.y0!=null?snap(c.y0):null,c.y1!=null?snap(c.y1):null,c.ref?.name||c.material||"",Object.keys(c).filter(k=>!k.startsWith("_")).join(".")]);
        const id=shot.reason||"intact";
        const hit=r.hits||(r.hits=[]);
        if(process.env.DETAIL||hit.length<4)hit.push([dir,id,snap(shot.blockedAt??0),snap(p.x-lot.cx),snap(p.z-lot.cz),
          snap(p.y),snap(p.hh*2),cause]);
      }
      if(!p.shattered || Math.max(p.hw,p.hd)*2<.56 || p.hh*2<.62 || p.y-p.hh-fy>1.6)continue;
      stat.fit++;
      const canCross=()=>{
        place();
        const s=tr.probe(P,rig,n.x,n.z,crossing);
        if(s && (s.endX-p.x)*n.x+(s.endZ-p.z)*n.z>P.radius) return "jump";
        if((a?.y0??(p.y-p.hh))-fy<=.42 && !C.sweepCircle(from,to,P.radius,fy+.44,fy+1.76,{}))return "walk";
        return null;
      };
      const action=canCross();
      if(action==="jump"){
        assert(tr.start(P,rig,n.x,n.z,crossing));
        for(let t=0;t<120&&P._traversal;t++)tr.step(P,rig,1/60,false);
        assert(!P._traversal&&P.pos.clone().sub(o).dot(n)>P.radius,"landed in a wall in "+r.kind);
        stat.cross++;
      }else if(action==="walk")stat.walk++;
      else blocked.push({stat,canCross});
    }
  }
  // Retry only missed approaches without the finish layer. The building,
  // its stairs, safes, and the eager shop walls stay put for this probe.
  const removed=[]; C.colliderRemoveMany(allProps,removed);
  C.markCollidersDirty();
  for(const t of blocked)if(t.canCross())t.stat.blockedByFit++;
  C.colliderAddMany(removed);
  C.markCollidersDirty();
}
for(const q of records) for(const dir of ["out","in"])
  for(const [key,value] of Object.entries(q.r[dir])) totals[key]=(totals[key]||0)+value;
G.print(JSON.stringify({frontier,partitionShots,grade,actualParcels:records.filter(q=>q.r.plan).length,types:records.length,totals,records:records.map(q=>q.r)}));
for(const {r} of records){
  assert(r.fit || r.kind==="gas","missing shop fit-out in "+r.kind);
  for(const stat of [r.out,r.in]){
    assert(stat.fired && stat.broken,"shots did not break any panes in "+r.kind);
    assert(stat.cross+stat.walk>0,"no escape in "+r.kind);
  }
  assert.equal(r.in.fired,r.in.broken,"an exterior blocked glass in "+r.kind);
}
