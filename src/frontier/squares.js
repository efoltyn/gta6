/* Where a town comes together to hear somebody. (Asked for by the President's rallies, city/president_public.js; whoever wants
   to stand on a box and talk may have it.)

   One place in each town that has the room: level ground for a stage, thirty metres open before it, a road close enough to drive up
   to. Found once, from the towns' own plans; nothing is built or grown there afterwards (F.reservedAt says so to the trees and the
   groves, F.squareOf to whoever sets out benches: dress.js).

     F.squares()          [{ id, name, x, z, face, road: { x, z } }]    id: the town's name in the politics (F.townId, nation.js)
     F.squareOf(i)        the one of town i, or null
     F.squareAt(x,z,pad)  is this ground of one                                                                          */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places)return;
  const hyp=Math.hypot,STAGE=12,DEEP=29,WIDE=10;
  // what stands in a town, as boxes; the ground of its streets apart
  function town(i){
    const L=F.layoutOf&&F.layoutOf(i);if(!L)return null;const [,X,Z]=F.places[i],D=L.def,B=[],box=(x,z,w,d)=>B.push([x-w,x+w,z-d,z+d]);
    for(const l of L.lots.concat(L.dead||[]))box(l.cx,l.cz,(l.w||12)/2+1,(l.d||l.w||12)/2+1);for(const m of (F.motels||[]).concat(F.crewLots||[]))box(m.x,m.z,17,17);for(const p of F.plots||[])box(p.x,p.z,25,25);
    for(const k in F.MARKS||{})if(D[k]&&D[k].x!=null)box(X+D[k].x,Z+D[k].z,F.MARKS[k]+1,F.MARKS[k]+1);for(const q of D.pads||[])B.push([X+q[0],X+q[1],Z+q[2],Z+q[3]]);for(const q of D.park||[])box(X+q[0],Z+q[1],3.2,3.2);
    if(F.coachStops)for(const s of F.coachStops())if(s.node===i){box(s.wait.x,s.wait.z,3,3);box(s.shelter.x,s.shelter.z,4.2,4.2);}                       // (nobody waits for a coach in the middle of a speech)
    if(D.strip)B.push([X+D.strip.x-30,X+D.strip.x+30,Z+D.strip.z0-10,Z+D.strip.z1+10]);if(D.port)box(X+D.port.x,Z+D.port.z,190,80);if(D.prison)box(X+D.prison.x,Z+D.prison.z,90,75);if(D.border)box(X+D.border.x,Z+D.border.z,26,26);if(D.ski)box(X+(D.ski.base[0]+D.ski.head[0])/2,Z+(D.ski.base[1]+D.ski.head[1])/2,Math.abs(D.ski.base[0]-D.ski.head[0])/2+14,Math.abs(D.ski.base[1]-D.ski.head[1])/2+14);
    const roads=[];for(const l of L.lanes){let a=l.pts[0];for(let k=1;k<l.pts.length;k++){const b=l.pts[k];if(k<l.pts.length-1&&hyp(b[0]-a[0],b[1]-a[1])<13)continue;roads.push([a[0],a[1],b[0],b[1],l.half+2,0]);a=b;}}for(const [a,b,u,v] of F.routes)roads.push([a,b,u,v,13.5,8.9]);
    return{L,X,Z,B,roads};
  }
  const toRoad=(r,x,z)=>{const dx=r[2]-r[0],dz=r[3]-r[1],t=Math.max(0,Math.min(1,((x-r[0])*dx+(z-r[1])*dz)/(dx*dx+dz*dz||1))),px=r[0]+dx*t,pz=r[1]+dz*t;return{d:hyp(x-px,z-pz),x:px,z:pz};};
  // (only how far: thousands of times)
  const off=(r,x,z)=>{const dx=r[2]-r[0],dz=r[3]-r[1],t=Math.max(0,Math.min(1,((x-r[0])*dx+(z-r[1])*dz)/(dx*dx+dz*dz||1)));return hyp(x-r[0]-dx*t,z-r[1]-dz*t);};
  const bare=(T,x,z,r)=>T.B.every(b=>x<b[0]-r||x>b[1]+r||z<b[2]-r||z>b[3]+r),free=(T,x,z,r)=>bare(T,x,z,r)&&T.roads.every(q=>off(q,x,z)>q[4]+r)&&F.coast(x,z)>r+6&&!(F.reserved||[]).some(q=>hyp(x-q.x,z-q.z)<q.r+r);
  function find(i){
    const RINGS=[];for(let a=-52;a<=52;a++)for(let b=-52;b<=52;b++)RINGS.push([hyp(a*7,b*7),a*7,b*7]);RINGS.sort((a,b)=>a[0]-b[0]);
    const T=town(i);if(!T)return null;let best=null,bs=1e9;const R=T.L.rect;
    // from the middle outwards, and no farther than the best one can still be beaten
    for(const [c,dx,dz] of RINGS){if(c-12>bs)break;const x=T.X+dx,z=T.Z+dz;if(x<R.minX-70||x>R.maxX+70||z<R.minZ-70||z>R.maxZ+70||!bare(T,x,z,STAGE))continue;let near=null,nd=1e9;for(const q of T.roads){const d=off(q,x,z)-q[5];if(d<nd){nd=d;near=q;}}
      if(nd<15||nd>40||!free(T,x,z,STAGE))continue;const road=Object.assign(toRoad(near,x,z),{o:near[5]});let lo=1e9,hi=-1e9;for(const [a,b] of [[0,0],[9,0],[-9,0],[0,9],[0,-9]]){const h=F.height(x+a,z+b);lo=Math.min(lo,h);hi=Math.max(hi,h);}if(hi-lo>.55||lo<-.1)continue;
      for(let k=0;k<8;k++){
        const f=k*Math.PI/4,s=Math.sin(f),o=Math.cos(f);if(![STAGE+2,20,DEEP].every(m=>free(T,x+s*m,z+o*m,WIDE-1)&&Math.abs(F.height(x+s*m,z+o*m)-F.height(x,z))<1.3))continue;
        // (as near to the middle of the town as may be, and he looks towards it)
        const to=((T.X-x)*s+(T.Z-z)*o)/(c||1),n=c-to*12;if(n<bs){bs=n;const u=(x-road.x)/(road.d||1),v=(z-road.z)/(road.d||1);best={x:Math.round(x*10)/10,z:Math.round(z*10)/10,face:f,road:{x:road.x+u*road.o,z:road.z+v*road.o}};}
      }
    }
    return best;
  }
  // the search itself takes a third of a second, so what it finds is written down: [town, x, z, which way in eighths, the road]. After a change to a town's plan: F.squaresFind()
  F.squaresFind=()=>F.places.map((p,i)=>{const q=find(i);return q&&Object.assign(q,{town:i});}).filter(Boolean);
  const AT=[[1,2428,-728,2,2428,-708.9],[2,-28,-2928,4,-8.9,-2928],[3,-2428,-672,6,-2428,-691.1],[4,-28,1872,4,-8.9,1872],[5,4986,1872,2,4986,1891.1],[6,-2372,-2935,2,-2391.1,-2935],[7,2414,1935,6,2414,1908.9],[8,2435,-2900,0,2408.9,-2900],[9,1207,-2928,6,1207,-2908.9],[10,2428,607,4,2408.9,607],[11,1130,1844,3,1152.3,1850.3],[12,-2428,1893,7,-2408.9,1893],[13,-2428,558,6,-2408.9,558],[14,28,628,0,8.9,628],[15,-1221,-2865,6,-1221,-2891.1],[16,6011,-879,0,6010.5,-903.4]];
  const list=AT.map(([i,x,z,k,rx,rz])=>Object.defineProperties({town:i,x,z,face:k*Math.PI/4,road:{x:rx,z:rz}},{id:{enumerable:true,get:()=>F.townId?F.townId(i):"frontier"+i},name:{enumerable:true,get:()=>F.towns&&F.towns[i]&&F.towns[i].name||F.places[i][0]}}));
  F.squares=()=>list;
  F.squareOf=i=>F.squares().find(q=>q.town===i)||null;
  F.squareAt=(x,z,pad)=>{const r=pad||0;for(const q of F.squares()){const dx=x-q.x,dz=z-q.z;if(hyp(dx,dz)<STAGE+r)return q;const s=Math.sin(q.face),o=Math.cos(q.face),a=dx*s+dz*o,b=Math.abs(dx*o-dz*s);if(a>0&&a<DEEP+4+r&&b<WIDE+2+r)return q;}return null;};
  const was=F.reservedAt;if(was)F.reservedAt=(x,z,pad)=>was(x,z,pad)||F.squareAt(x,z,pad?Math.min(pad,3):0)||null;
})(window.CBZ);
