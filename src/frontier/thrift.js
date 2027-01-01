/* What nobody can see from here is not drawn.

   A shop at the far end of a street cost a phone twelve draws, and seven of them
   were a door handle, a lamp's globe, a camera, the glass in the door: things a
   few pixels tall. (Rivergate's exchange: 17 buildings in view, 187 draws.) Every
   small piece hung on a building of a drawn town goes when it would be smaller
   than that, and comes back before you could tell.

   It is the piece's LAYER that is switched, not `visible`: doors, breakage, the
   night's lamps and the streamer all use `visible` for reasons of their own.

   And the streets of the city over the river: from a town thirteen hundred metres
   away, standing up, they are a line thinner than a pixel, and they were a sixth
   of all the triangles in the picture. A flat thing goes when the picture of it is
   under a pixel and a half high; get on a roof or into the air and it is back.

   And the works out of town: a port's boxes, a prison's wire, a mill's planks are
   tens of thousands of triangles, and from two kilometres off they are a smudge.
   F.farOff(x, z, r, things): not drawn from further than r metres (three quarters of
   that on a phone). What stands up over the country, a crane, a stack, is left out of it.

     F.thriftFlat(o, eye) how high a flat mesh stands in the picture, in pixels
     F.thrift(lot)        the small pieces of a standing building (checks read it)
     F.thriftStats()      { pieces, off }                                          */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,BIG=1.7,PHONE=C.deviceClass==="phone"||!!C.isMobileDevice,FAR=PHONE?62:125,NEAR=PHONE?20:40;     // drawn out to FAR metres for each metre of radius, never less than NEAR
  let pieces=0,off=0;
  F.thrift=lot=>{
    const g=lot.building&&lot.building.group;if(!g||!g.parent)return null;
    let L=g._cbzThrift;                                                                  // (on the house itself, and let go of with it: core/citystream.js letGo. In a table of its own it kept every piece of every town he had been to)
    if(L&&L.n===g.children.length)return L;
    if(L)for(const p of L.list)p.o.layers.mask=p.was;                                  // (something was added or taken away: look again)
    L={n:g.children.length,list:[]};g._cbzThrift=L;
    const walk=o=>{
      if(o.userData&&(o.userData.dynamic||o.userData.streamJob))return;
      if(o.isMesh&&!o.isInstancedMesh&&!o._cbzInterior&&o.layers.mask){
        const s=o.geometry;if(s){if(!s.boundingSphere&&s.attributes.position&&s.attributes.position.array)s.computeBoundingSphere();
          if(s.boundingSphere){const e=o.matrixWorld.elements,r=s.boundingSphere.radius*Math.max(Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6]),Math.hypot(e[8],e[9],e[10]));if(r>0&&r<BIG)L.list.push({o,was:o.layers.mask,d:Math.max(NEAR,r*FAR)});}}
      }
      for(const c of o.children)walk(c);
    };
    g.updateWorldMatrix(true,true);walk(g);return L;
  };
  // looked at from height h at distance d, a floor of depth D is f*h*D/(d*(d+D)) high
  const FLAT=/^(street-footway|mainland-city-surface|street-kerb)$/,FLATS=[];let flatA=null,flatT=0,flatOff=0;
  F.thriftFlat=(o,eye)=>{
    const s=o.geometry;if(!s)return Infinity;if(!s.boundingBox){if(!s.attributes.position||!s.attributes.position.array)return Infinity;s.computeBoundingBox();}
    const b=s.boundingBox,m=o.matrixWorld.elements,dx=Math.max(0,b.min.x+m[12]-eye.x,eye.x-b.max.x-m[12]),dz=Math.max(0,b.min.z+m[14]-eye.z,eye.z-b.max.z-m[14]),d=Math.hypot(dx,dz),D=Math.hypot(b.max.x-b.min.x,b.max.z-b.min.z),h=Math.abs(eye.y-b.min.y-m[13]);
    return d<1?Infinity:900*h*D/(d*(d+D));
  };
  function flats(A,eye){
    if(A!==flatA){for(const q of FLATS)q.o.layers.mask=q.was;FLATS.length=0;flatT=0;}   // (a new game: let go of the old world)
    if((flatT-=.5)<=0){flatA=A;flatT=3;for(const o of A.root.children)if(o.isMesh&&FLAT.test(o.name)&&!FLATS.some(q=>q.o===o))FLATS.push({o,was:o.layers.mask});for(let i=FLATS.length-1;i>=0;i--)if(!FLATS[i].o.parent){FLATS[i].o.layers.mask=FLATS[i].was;FLATS.splice(i,1);}}
    flatOff=0;for(const q of FLATS){const m=F.thriftFlat(q.o,eye)<1.5?0:q.was;if(q.o.layers.mask!==m)q.o.layers.mask=m;if(!m)flatOff++;}
  }
  const WORKS=[];let worksOff=0,worksA=null;
  F.farOff=(x,z,r,things)=>{const M=[];for(const o of [].concat(things))if(o)o.traverse(q=>{if(q.isMesh)M.push({o:q,was:q.layers.mask});});const of=[];for(let o=M[0]&&M[0].o;o;o=o.parent)of.push(o);WORKS.push({x,z,r:PHONE?r*.75:r,M,of,on:true});};
  function works(A,eye){
    if(A!==worksA){worksA=A;for(let i=WORKS.length-1;i>=0;i--)if(!WORKS[i].of.includes(A.root))WORKS.splice(i,1);}      // (a new game: let go of the old world's. Asked of where it was put up: what the streamer has put away hangs nowhere, and was forgotten here for good)
    worksOff=0;for(let i=WORKS.length-1;i>=0;i--){const w=WORKS[i];const on=Math.hypot(eye.x-w.x,eye.z-w.z)<w.r*(w.on?1.04:1);if(on!==w.on){w.on=on;for(const q of w.M)q.o.layers.mask=on?q.was:0;}if(!on)worksOff+=w.M.length;}}
  F.thriftStats=()=>({pieces,off,flats:FLATS.length,flatsOff:flatOff,works:WORKS.length,worksOff});
  let t=0;
  C.onUpdate&&C.onUpdate(41.95,dt=>{
    if(C.game.mode!=="city"||(t-=dt)>0)return;t=.5;
    const A=C.city&&C.city.arena,p=C.camera&&C.camera.position;if(!A||!p||!F.layoutOf)return;
    pieces=off=0;flats(A,p);works(A,p);let newLots=0;
    for(const T of F.towns||[]){
      if(!T.layout||Math.abs(p.x-T.x)>700||Math.abs(p.z-T.z)>700)continue;
      const lots=T._thrift||(T._thrift=[]);
      if(lots.A!==A||lots.n!==A.lots.length+A.shopLots.length){lots.length=0;lots.A=A;lots.n=A.lots.length+A.shopLots.length;const R=T.layout.rect,s=new Set();for(const arr of [A.lots,A.shopLots,A.homeLots])if(arr)for(const l of arr)if(l.cx>R.minX&&l.cx<R.maxX&&l.cz>R.minZ&&l.cz<R.maxZ&&!s.has(l)){s.add(l);lots.push(l);}}
      for(const l of lots){
        const g=l.building&&l.building.group;if(!g||!g.parent)continue;
        const cached=g._cbzThrift&&g._cbzThrift.n===g.children.length;
        if(!cached){if(newLots>=2)continue;newLots++;}
        const L=F.thrift(l);if(!L||!L.list.length)continue;
        const d=Math.hypot(Math.max(0,Math.abs(p.x-l.cx)-l.w/2),Math.max(0,Math.abs(p.z-l.cz)-l.d/2),p.y>12?p.y-6:0);
        if(L._lastD!=null&&Math.abs(d-L._lastD)<5){pieces+=L.list.length;off+=L._lastOff||0;continue;}
        L._lastD=d;let lo=0;
        for(const s of L.list){const m=d>s.d?0:s.was;if(s.o.layers.mask!==m)s.o.layers.mask=m;pieces++;if(!m){off++;lo++;}}
        L._lastOff=lo;
      }
    }
  });
})(window.CBZ);
