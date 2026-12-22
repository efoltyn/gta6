/* What nobody can see from here is not drawn.

   A shop at the far end of a street cost a phone twelve draws, and seven of them
   were a door handle, a lamp's globe, a camera, the glass in the door: things a
   few pixels tall. (Rivergate's exchange: 17 buildings in view, 187 draws.) Every
   small piece hung on a building of a drawn town goes when it would be smaller
   than that, and comes back before you could tell.

   It is the piece's LAYER that is switched, not `visible`: doors, breakage, the
   night's lamps and the streamer all use `visible` for reasons of their own.

     F.thrift(lot)        the small pieces of a standing building (checks read it)
     F.thriftStats()      { pieces, off }                                          */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,BIG=1.7,PHONE=C.deviceClass==="phone"||!!C.isMobileDevice,FAR=PHONE?62:125,NEAR=PHONE?20:40;     // drawn out to FAR metres for each metre of radius, never less than NEAR
  const SEEN=new WeakMap(),scale=new THREE.Vector3(),a=new THREE.Vector3(),q=new THREE.Quaternion();let pieces=0,off=0;
  F.thrift=lot=>{
    const g=lot.building&&lot.building.group;if(!g||!g.parent)return null;
    let L=SEEN.get(g);if(L&&L.n===g.children.length)return L;
    if(L)for(const p of L.list)p.o.layers.mask=p.was;                                  // (something was added or taken away: look again)
    L={n:g.children.length,list:[]};SEEN.set(g,L);
    const walk=o=>{
      if(o.userData&&(o.userData.dynamic||o.userData.streamJob))return;
      if(o.isMesh&&!o.isInstancedMesh&&!o._cbzInterior&&o.layers.mask){
        const s=o.geometry;if(s){if(!s.boundingSphere&&s.attributes.position&&s.attributes.position.array)s.computeBoundingSphere();
          if(s.boundingSphere){o.matrixWorld.decompose(a,q,scale);const r=s.boundingSphere.radius*Math.max(scale.x,scale.y,scale.z);if(r>0&&r<BIG)L.list.push({o,was:o.layers.mask,d:Math.max(NEAR,r*FAR)});}}
      }
      for(const c of o.children)walk(c);
    };
    g.updateWorldMatrix(true,true);walk(g);return L;
  };
  F.thriftStats=()=>({pieces,off});
  let t=0;
  C.onUpdate&&C.onUpdate(41.95,dt=>{
    if(C.game.mode!=="city"||(t-=dt)>0)return;t=.35;
    const A=C.city&&C.city.arena,p=C.camera&&C.camera.position;if(!A||!p||!F.layoutOf)return;
    pieces=off=0;
    for(const T of F.towns||[]){
      if(!T.layout||Math.abs(p.x-T.x)>700||Math.abs(p.z-T.z)>700)continue;
      const lots=T._thrift||(T._thrift=[]);
      if(lots.A!==A||lots.n!==A.lots.length+A.shopLots.length){lots.length=0;lots.A=A;lots.n=A.lots.length+A.shopLots.length;const R=T.layout.rect,s=new Set();for(const l of A.lots.concat(A.shopLots,A.homeLots||[]))if(l.cx>R.minX&&l.cx<R.maxX&&l.cz>R.minZ&&l.cz<R.maxZ&&!s.has(l)){s.add(l);lots.push(l);}}
      for(const l of lots){
        const L=F.thrift(l);if(!L||!L.list.length)continue;
        const d=Math.hypot(Math.max(0,Math.abs(p.x-l.cx)-l.w/2),Math.max(0,Math.abs(p.z-l.cz)-l.d/2),p.y>12?p.y-6:0);
        for(const s of L.list){const m=d>s.d?0:s.was;if(s.o.layers.mask!==m)s.o.layers.mask=m;pieces++;if(!m)off++;}
      }
    }
  });
})(window.CBZ);
