import assert from "node:assert/strict";
import {windowShot} from "./window-shot.mjs";

// Exercise both faces of every real opening, including yawed metro shells.
// Share the live player, surface index and traversal controller across a tile.
export function checkWindowCrossings(G,root,b,id,x=b.ox,z=b.oz,{obstruction}={}) {
  const C=G.CBZ, V=G.THREE.Vector3, P=C.player, rig=C.playerChar, tr=C.characterTraversal;
  P.radius=.38;
  const crossing={speed:7,sprinting:true,running:true,allowTop:true,cars:false};
  const up=new V(0,1,0);
  C.cityFlushPools();root.updateMatrixWorld(true);C.markCollidersDirty();
  P.pos.set(x,0,z);C.camera.position.copy(P.pos);C.surfaceIndexBuildNow?.();
  const panes=b.windows.filter(w=>w.win);
  const stats={id,style:b.dressStyle,panes:panes.length,shots:0,fired:0,attempts:0,crossed:0,walk:0,blocked:0,small:0,misses:{}};
  const problem=(k,w,d,more)=>{stats.misses[k]=(stats.misses[k]||0)+1;
    if(process.env.DETAIL && stats.misses[k]<4)G.print(JSON.stringify([id,k,d,[w.x-x,w.y,w.z-z,2*Math.max(w.hw,w.hd),2*w.hh,w.win.y0-w.win.fy0].map(v=>+v.toFixed(3)),more]));};
  // Sample every level and face of a tower, including the edges of a band.
  const groups=new Map();
  for(const w of panes) {
    const k=[w.win.horiz,w.win.out,w.win.fy0,w.win.y0,w.frontageRole].join(":");
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(w);
  }
  const sample=[...groups.values()].flatMap(g=>g.length<=4||!process.argv.includes("--quick")?g:[g[0],g[g.length>>1],g.at(-1)]);
  for(const dir of [1,-1]){
    if(dir<0)C.cityGlassReset();
    for(const w of sample){
      const a=w.win,fy=a.fy0, n=new V(a.horiz?0:a.out,0,a.horiz?a.out:0).applyAxisAngle(up,w.yaw || 0).multiplyScalar(dir),o=new V(w.x,w.y,w.z);
      const from=o.clone().addScaledVector(n,-.83),to=o.clone().addScaledVector(n,.83);
      P.pos.copy(from);P.pos.y=fy;P.grounded=true;P.vy=0;
      const width=Math.max(w.hw,w.hd)*2, rise=w.y-w.hh-fy;
      const fits=width>=P.radius*1.44 && 2*w.hh>=.62 && rise<=1.60;
      const place=()=>{P.pos.copy(o).addScaledVector(n,-1.18);P.pos.y=fy;rig.group.position.copy(P.pos);P.grounded=true;P.vy=0;};
      place();
      const test=()=>tr.probe(P,rig,n.x,n.z,crossing);
      const solid=test();
      if(fits) {
        if(!solid || new V(solid.endX,solid.endY,solid.endZ).sub(o).dot(n) <= P.radius)stats.blocked++;
        else problem("intact",w,dir,solid.kind);
      }
      // Steel braces and exterior window bars are real cover. Try lanes
      // between them rather than disabling their mesh hit tests.
      let r;
      for(const [u,v] of [[.26,-.32],[-.44,.3],[.61,.48],[-.62,-.39],[0,0]]) {
        const offset=new V(n.z,0,-n.x).multiplyScalar(u*width*.5);
        offset.y=v*w.hh;
        r=windowShot(C,from.clone().add(offset),to.clone().add(offset),{pane:w});
        stats.fired++;
        if(w.shattered&&r.clear)break;
      }
      if(w.shattered&&r.clear)stats.shots++;
      else problem("shot",w,dir,[r.reason,r.blockedAt,r.broke]);
      if(!w.shattered)continue;
      if(!fits) {stats.small++;continue;}
      place();stats.attempts++;tr.clearWhy();
      let hit=test();
      if(!hit && obstruction) {
        // A bed or stairwell beside a jamb can make a perpendicular
        // approach from the exact middle impossible. Try the clear side.
        for (const offset of [.14,-.14,.24,-.24,.08,-.08]) {
          if (Math.abs(offset)+P.radius*.72>width*.5) continue;
          place();
          P.pos.addScaledVector(new V(n.z,0,-n.x),offset);
          rig.group.position.copy(P.pos);
          hit=test();
          if (hit) break;
        }
      }
      if(!hit) {
        if(a.y0-fy<=.42 && !C.sweepCircle(from,to,P.radius,fy+.44,fy+1.76))stats.walk++;
        else {
          const item=obstruction && obstruction(b,w,n);
          if (!item) problem("stopped",w,dir,tr.stats().why);
          else {
            stats.obstructions ??= {};
            stats.obstructions[item]=(stats.obstructions[item]||0)+1;
          }
        }
        continue;
      }
      const s=tr.start(P,rig,n.x,n.z,crossing);
      assert(s);
      for(let k=0;k<120&&P._traversal;k++)tr.step(P,rig,1/60,false);
      if(P._traversal || P.pos.clone().sub(o).dot(n) < P.radius)problem("stuck",w,dir,s.kind);
      else stats.crossed++;
      if(P._traversal)tr.cancel(P);
    }
  }
  G.print(JSON.stringify(stats));
  return stats;
}
