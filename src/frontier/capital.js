/* THE WHITE HOUSE AND THE CAPITOL, SO THAT ONE FINDS THEM.

   The two finest buildings of the land stood two hundred metres off the highway either
   side of Juniper, with no road to the gate, no sign, and not one lamp lit at night. Now:
   an avenue from the highway to each gate with lamps down both sides, boards on the road
   from either direction, the names on the map (life.js F.destinations), light up the
   walls after dark and behind the windows.

     F.capital(A, sign)   places.js calls it once                                        */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!window.THREE)return;
  const HWY=-700,SITES=F.capitals=[
    {id:"execmansion",name:"The White House",x:F.government.execmansion[0],gate:F.government.execmansion[1]+122,east:true,late:24},
    {id:"capitol",name:"The Capitol",x:F.government.capitol[0],gate:F.government.capitol[1]+112,east:false,late:23}];
  // The avenue is a ribbon, outside the city's road graph. Join it from the
  // highway itself, following its bends to an unseen stretch on either side.
  F.visitRoute=k=>{
    const gate=k.gateOut(1),door=k.door(),a=k.court("arr"),b=k.court("dep");
    if(!gate||!door||!a||!b||!a.pts.length||b.pts.length<=7)return null;
    const point=(x,dir)=>{
      const p=F.wayPoint?F.wayPoint(0,x):{x,z:HWY,dx:1,dz:0};
      return{x:p.x-dir*3*p.dz,z:p.z+dir*3*p.dx};
    };
    const unseen=q=>!C.leave||!C.leave.unseen||C.leave.unseen({x:q.x,y:0,z:q.z});
    for(const dist of [320,410,240,475,175])for(const side of [1,-1]){
      const at=(d,dir)=>point(gate.x+side*d,dir);
      if(!unseen(at(dist,-side))||!unseen(at(dist-40,-side)))continue;
      const pts=[],r=[],add=(q,bend=0)=>{pts.push(q);r.push(bend);};
      for(let i=dist;i>30;i-=20)add(at(i,-side));
      add({x:a.pts[0].x,z:HWY-side*3},11);
      for(const q of a.pts)add(q,8);
      for(const q of b.pts.slice(7))add(q,8);
      add({x:b.pts[b.pts.length-1].x,z:HWY+side*3},11);
      for(let i=dist%20+40;i<=dist;i+=20)add(at(i,side));
      const P=k.path(pts,r),g0=k.projectS(P,gate.x,gate.z,0,P.len*.5);
      return{P,gate:g0,stop:k.projectS(P,door.x,door.z,g0+20),end:P.len-30,from:pts[0]};
    }
    return null;
  };
  F.capital=(A,sign)=>{
    const O=C.outskirts,L=O&&O.Frame&&O.mats();
    for(const s of SITES){
      const x=s.x,z0=HWY-11,z1=s.gate+1;s.A=A;
      // ---- the avenue
      F.ribbon?.(A.root,[{pts:[[x,z0+3],[x,(z0+z1)/2],[x,z1]],half:5.6,fade0:0,fade1:0}],"avenue",1);
      if(L){const K=new O.Frame(A.root,0,0,0,0),D=[];for(let i=0;i<5;i++)for(const e of [-1,1]){const lx=x+e*8.2,lz=z0-7-i*((z0-z1-12)/4);K.cyl("iron",lx,.35,lz,.17,.26,.7,10);K.cyl("iron",lx,2.5,lz,.06,.095,3.8,8);K.cyl("lamp",lx,4.55,lz,.2,.15,.5,6);K.cyl("iron",lx,4.93,lz,.03,.26,.28,6);K.solid(lx-.22,lx+.22,lz-.22,lz+.22,0,4.4);F.lightAt?.(A,lx,4.6,lz,0);D.push({x:lx-e*1.2,z:lz,r:6.2,k:.42,c:[1,.74,.46]});}
        // two low walls where one turns in, the name on both
        for(const e of [-1,1]){K.box("stone",x+e*13.4,.75,z0-3.4,9,1.5,.7);K.box("cap",x+e*13.4,1.56,z0-3.4,9.4,.14,.95);K.solid(x+e*13.4-4.5,x+e*13.4+4.5,z0-3.8,z0-3,0,1.6);F.board?.(A,s.name.toUpperCase(),6.4,.62,x+e*13.4,.86,z0-3.03,0,"#cfc6b2","#23272b");D.push({x:x+e*13.4,z:z0-1.4,r:3.8,k:.5,c:[1,.8,.55]});}
        F.finishPaint(K,{iron:L.paint(0x24282c),lamp:L.glow(0xffe6b8,1.2),stone:L.paint(0xcfc6b2),cap:L.paint(0xb3aa96)},{lamp:false});F.wash?.(A.root,s.name+" avenue",[],D,600);}
      // ---- boards: from Juniper, and before the turn from either side
      if(sign){const w=s.east?1:-1,km=(Math.abs(x)-260)/1000;sign(A,w*262,HWY-w*-16,Math.PI/2,()=>s.name,()=>(s.east?"EAST":"WEST")+"   •   "+km.toFixed(1)+" KM",7);
        sign(A,x-70,HWY+16,Math.PI/2,()=>s.name,()=>"NEXT LEFT",7);sign(A,x+70,HWY-16,Math.PI/2,()=>s.name,()=>"NEXT RIGHT",7);}
    }
    if(C.markCollidersDirty)C.markCollidersDirty();
  };
  /* After dark. The shells of both stream in when one comes near, so their walls are lit when they stand:
     lamps in the ground along all four sides, higher on the main block; the rooms behind the glass by the
     city's own window light (city/interiorlight.js), the White House till midnight. */
  const face=(b,x,z,s)=>{const nx=[0,0,-1,1][s],nz=[-1,1,0,0][s],l=nx?b.d:b.w,n=Math.max(2,Math.round(l/5.4)),h=Math.min(15,(b.storeys||1)*(b.FH||3.6)),out=[];for(let i=0;i<n;i++){const t=-l/2+(i+.5)*l/n;out.push({x:x+nx*(b.w/2+.42)+(nx?0:t),y:.3,z:z+nz*(b.d/2+.42)+(nx?t:0),w:l/n*1.35,h,nx,nz,k:.55,c:[1,.8,.55]});}return out;};
  F.capitalLight=(A,s)=>{
    const L=(C.govShells?C.govShells():[]).filter(q=>q.site===s.id&&q.b&&q.b.group&&q.b.w>8&&q.b.d>6);if(!L.length)return 0;if(s.lit&&s.lit.group===L[0].b.group&&s.n===L.length)return s.n;
    if(s.lit&&s.lit.mesh&&s.lit.mesh.parent)s.lit.mesh.parent.remove(s.lit.mesh);const W=[],V=new THREE.Vector3();s.box=[];
    for(const {b} of L){b.group.updateMatrixWorld(true);b.group.getWorldPosition(V);const x=b.ox!=null?b.ox:V.x,z=b.oz!=null?b.oz:V.z;s.box.push([x-b.w/2-3,x+b.w/2+3,z-b.d/2-3,z+b.d/2+3,(b.storeys||1)*(b.FH||3.6)+6]);for(let k=0;k<4;k++)W.push(...face(b,x,z,k));}
    s.lit={group:L[0].b.group,mesh:F.wash?F.wash(A.root,s.name+" walls",W,[],700):null};s.n=L.length;return s.n;
  };
  let acc=0;
  if(C.onUpdate)C.onUpdate(41.899,dt=>{
    if((acc+=dt||0)<1.5)return;acc=0;const p=C.player&&C.player.pos;if(!p||C.game&&C.game.mode&&C.game.mode!=="city"||(C.litAmount||0)<.12)return;
    for(const s of SITES){if(!s.A||Math.abs(p.x-s.x)>420||Math.abs(p.z-s.gate)>420)continue;if(!F.capitalLight(s.A,s))continue;const h=C.cityHour?C.cityHour():20,share=h>=6&&h<s.late?.8:.22;if(C.cityInteriorGlowLamp)for(const q of s.box)C.cityInteriorGlowLamp(q[0],q[1],-1,q[4],q[2],q[3],share);}
  });
})(window.CBZ);
