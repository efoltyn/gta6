/* What a drawn Frontier town (towns.js) has besides its lots.

     F.townExtras(A, town, lay)   called by places.js with the town: the shops
                                  nobody opened, the one thing only this town has,
                                  power poles and their wires, boardwalks, gravel
                                  in front of the shops, and what is parked there

   All of it is laid from the layout: a pole never stands in a lot, in a doorway
   or in a side street. One streamed parcel, merged by finish.                   */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,PARKED=F.parked=[],H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5;
  const box=l=>({x0:l.cx-l.w/2,x1:l.cx+l.w/2,z0:l.cz-l.d/2,z1:l.cz+l.d/2});
  // walk a line: a place every `step` metres, with the way it runs there
  function along(line,step,from){
    const out=[];let left=from==null?step/2:from;
    for(let i=0;i+1<line.length;i++){
      const dx=line[i+1][0]-line[i][0],dz=line[i+1][1]-line[i][1],n=Math.hypot(dx,dz)||1;let t=0;
      while(n-t>=left){t+=left;out.push({x:line[i][0]+dx*t/n,z:line[i][1]+dz*t/n,ux:dx/n,uz:dz/n});left=step;}
      left-=n-t;
    }
    return out;
  }
  F.along=along;
  /* THE WALLS THAT STAND ON A LOT, not the lot: a shop in the row fills it to 15 cm,
     one with a porch leaves two metres, and what is fixed to a wall (a meter, a hotel's
     sign) was fixed to the lot's line and hung in the air. */
  F.shellOf=(A,l)=>{const r=(A.lots||[]).find(q=>q.cx===l.cx&&q.cz===l.cz&&q.w&&q.d);const o=r?{w:r.w,d:r.d,at:0}:{w:l.w-1.5,d:l.d-1.5,at:0},q=r&&r.building&&r.building.door;
    if(q)o.at=(q.x-l.cx)*-l.door.nz+(q.z-l.cz)*l.door.nx;                // (at: how far along the street its middle stands from the lot's)
    return o;};
  /* A STREET'S THINGS ARE ONE DRAW. The kit makes a mesh a colour and a town asks
     for sixty colours. Whatever is plain paint (no picture, no glow, not see-through)
     goes into one mesh with its colour in the vertices; what casts no shadow into a
     second. Call it in place of K.finish. */
  /* A TOWN'S PAINTED THINGS ARE ONE MESH, and what sends a phone only its part (core/drawpack.js) divides a mesh by its index.
     Corners that are the same in place, normal and colour are one, wherever in the mesh they stand (a post or a drum is round:
     each corner of it is six triangles'), and the normals are a byte each. Every corner goes straight from its piece to where
     it stays, and a piece is let go of as soon as it has been read: a place laid out whole first, a corner to every triangle,
     was forty megabytes for two seconds beside the few that were kept of it. */
  /* GIVEN BACK AT ONCE, not at the next collection: a town's street was 24 MB of copies and as much again of outgrown
     working lists, all standing at the town's highest point. Only for arrays that nobody holds but here. */
  const free=a=>{if(a.byteLength>4096&&a.buffer.transfer)a.buffer.transfer(0);};
  function* joined(L,n,total,tired){
    const P=C.airfieldParts,at=new Uint32Array(total);let m=0,cap=8192,size=32768,o=0;
    let p2=new Float32Array(cap*3),bits=new Uint32Array(p2.buffer),n2=new Int8Array(cap*3),c2=new Uint8Array(cap*3),table=new Int32Array(size).fill(-1);
    const hash=(x,y,z,u,v,w,r,e,l)=>{let h=Math.imul(x,0x9e3779b1)^Math.imul(y,0x85ebca6b)^Math.imul(z,0xc2b2ae35)^Math.imul((u&255)|(v&255)<<8|(w&255)<<16,0x27d4eb2f)^Math.imul(r|e<<8|l<<16,0x165667b1);h=Math.imul(h^h>>>15,0x2c1b3c6d);return h^h>>>13;};
    const byte=q=>Math.max(-127,Math.min(127,Math.round(q*127))),F1=new Float32Array(3),U1=new Uint32Array(F1.buffer),rgb=[0,0,0];
    for(let i=0;i<L.length;i++){
      const [g0,q]=L[i],mo=g0.userData&&g0.userData.mottle,tn=g0.userData&&g0.userData.tint,g=P.plainShape(g0),p=g.attributes.position.array,N=g.attributes.normal.array,I=g.index&&g.index.array,v=[q.r,q.g,q.b].map(x=>x*255);L[i]=null;
      for(let a=0;a<3;a++)rgb[a]=Math.max(0,Math.min(255,Math.round(v[a])));
      for(let k=0;k<n[i];k++,o++){
        if((k&255)===0&&tired()){yield;tired(true);}
        const s=(I?I[k]:k)*3;F1[0]=p[s];F1[1]=p[s+1];F1[2]=p[s+2];
        // (mottle: a heap is not one colour; tint: its own, corner by corner)
        if(mo||tn){const f=mo?1+mo*(H(Math.round(F1[0]*1.7),Math.round(F1[2]*1.7),Math.round(F1[1]*2))-.45):1;for(let a=0;a<3;a++)rgb[a]=Math.max(0,Math.min(255,Math.round(v[a]*f*(tn?tn[k*3+a]:1))));}
        const x=U1[0],y=U1[1],z=U1[2],u=byte(N[s]),w=byte(N[s+1]),t=byte(N[s+2]),r=rgb[0],e=rgb[1],l=rgb[2];
        let h=hash(x,y,z,u,w,t,r,e,l)&(size-1),j;
        for(;(j=table[h])>=0;h=(h+1)&(size-1)){const d=j*3;if(bits[d]===x&&bits[d+1]===y&&bits[d+2]===z&&n2[d]===u&&n2[d+1]===w&&n2[d+2]===t&&c2[d]===r&&c2[d+1]===e&&c2[d+2]===l)break;}
        if(j<0){
          if(m===cap){cap=Math.ceil(cap*1.5);const A=new Float32Array(cap*3),B=new Int8Array(cap*3),D=new Uint8Array(cap*3);A.set(p2);B.set(n2);D.set(c2);free(p2);free(n2);free(c2);p2=A;n2=B;c2=D;bits=new Uint32Array(p2.buffer);}
          j=table[h]=m++;const d=j*3;bits[d]=x;bits[d+1]=y;bits[d+2]=z;n2[d]=u;n2[d+1]=w;n2[d+2]=t;c2[d]=r;c2[d+1]=e;c2[d+2]=l;
          if(m*2>size){size*=2;free(table);table=new Int32Array(size).fill(-1);for(let b=0,c=0;b<m;b++,c+=3){let a=hash(bits[c],bits[c+1],bits[c+2],n2[c],n2[c+1],n2[c+2],c2[c],c2[c+1],c2[c+2])&(size-1);while(table[a]>=0)a=(a+1)&(size-1);table[a]=b;}}
        }
        at[o]=j;
      }
      if(g!==g0)g.dispose();g0.dispose();
      {const own=g0.userData.spent,A=g0.attributes;if(own){free(A.position.array);free(A.normal.array);if(own===2)free(A.color.array);}}      // (2: its colours are its own too)
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.BufferAttribute(p2.slice(0,m*3),3));g.setAttribute("normal",new THREE.BufferAttribute(n2.slice(0,m*3),3,true));g.setAttribute("color",new THREE.BufferAttribute(c2.slice(0,m*3),3,true));
    g.setIndex(new THREE.BufferAttribute(m<65536?Uint16Array.from(at):at,1));      // (the longer number only where there are so many corners)
    free(p2);free(n2);free(c2);free(table);if(m<65536)free(at);
    return g;
  }
  // a few of them, or where nothing divides a mesh: laid out one after the other
  function* laid(K,L,n,total,tired){
    // (the kit's merger unindexes every piece in order and keeps no colours: they are laid on after it)
    const c=new Uint8Array(total*3);let o=0;
    for(let i=0;i<L.length;i++){const [g,q]=L[i];
      if(tired()){yield;tired(true);}
      const v=[q.r,q.g,q.b].map(x=>x*255),m=g.userData&&g.userData.mottle,tn=g.userData&&g.userData.tint,P=g.attributes.position,I=g.index;      // (mottle: a heap is not one colour; tint: its own, corner by corner)
      if(!m&&!tn){
        const r=Math.max(0,Math.min(255,Math.round(v[0]))),green=Math.max(0,Math.min(255,Math.round(v[1]))),b=Math.max(0,Math.min(255,Math.round(v[2])));
        for(let end=o+n[i]*3;o<end;o+=3){c[o]=r;c[o+1]=green;c[o+2]=b;}
        continue;
      }
      for(let k=0;k<n[i];k++,o+=3){let f=1;if(m){const j=I?I.getX(k):k,h=H(Math.round(P.getX(j)*1.7),Math.round(P.getZ(j)*1.7),Math.round(P.getY(j)*2));f=1+m*(h-.45);}for(let a=0;a<3;a++)c[o+a]=Math.max(0,Math.min(255,Math.round(v[a]*f*(tn?tn[k*3+a]:1))));}
    }
    const g=yield* C.airfieldParts.mergeSteps(L.map(q=>q[0]),false,tired,true);if(!g||g.attributes.position.count*3!==c.length){console.error("[frontier] paint merge",town0(K),g&&g.attributes.position.count,c.length/3);return null;}
    g.setAttribute("color",new THREE.BufferAttribute(c,3,true));
    return g;
  }
  const never=()=>false;
  F.finishPaint=(K,mats,shadow)=>F.finishPaintSteps(K,mats,shadow,never).next().value;
  F.finishPaintSteps=function*(K,mats,shadow,tired){                                          // (it may pause: config.js CBZ.pacer)
    const lists={painted:[],paintedFlat:[]};if(K.apart)yield* K.apart(mats,tired);
    for(const k of Object.keys(K.bk)){
      const m=mats[k];if(!m||m.map||m.transparent||m.polygonOffset||(m.emissive&&m.emissive.getHex()))continue;
      for(const g of K.bk[k])lists[shadow&&shadow[k]===false?"paintedFlat":"painted"].push([g,m.color]);delete K.bk[k];
    }
    const grp=yield* K.finishSteps(mats,shadow,tired);PAINT||(PAINT=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,name:"frontier-paint"}));
    for(const k in lists){
      const L=lists[k];if(!L.length)continue;
      const n=L.map(([g])=>g.index?g.index.count:g.attributes.position.count),total=n.reduce((a,b)=>a+b,0);
      const g=total>=3600&&(C.deviceClass==="phone"||!(C.CONFIG&&(C.CONFIG.DRAW_PACK===false||C.CONFIG.DRAW_PACK==="0")))?yield* joined(L,n,total,tired):yield* laid(K,L,n,total,tired);if(!g)continue;
      const m=new THREE.Mesh(g,PAINT);m.name=k;m.castShadow=k==="painted";m.receiveShadow=true;m.matrixAutoUpdate=false;m.updateMatrix();m.userData.outskirts=k;grp.add(m);
    }
    grp.updateMatrixWorld(true);return grp;
  };
  const town0=K=>Math.round(K.ox)+","+Math.round(K.oz);
  let PAINT=null;
  F.townExtras=(A,town,lay)=>{
    const D=lay.def,x0=town.x,z0=town.z,all=lay.lots.concat(lay.dead),R=lay.rect;
    const keep=all.map(box).concat(F.seatGrounds?F.seatGrounds():[]);
    for(const m of F.motels||[])if(m.town===town.id){keep.push({x0:m.x-15,x1:m.x+15,z0:m.z-15,z1:m.z+15});/* and its drive out to the road */const a=m.x+m.nx*15,b=m.z+m.nz*15,c=m.x+m.nx*32,d=m.z+m.nz*32,w=9;keep.push({x0:Math.min(a,c)-(m.nx?0:w),x1:Math.max(a,c)+(m.nx?0:w),z0:Math.min(b,d)-(m.nz?0:w),z1:Math.max(b,d)+(m.nz?0:w)});}
    for(const m of F.crewLots||[])if(m.town===town.id)keep.push({x0:m.x-12,x1:m.x+12,z0:m.z-(m.nz<0?17:12),z1:m.z+(m.nz>0?17:12)});
    // where they come together to hear somebody, and where they wait for the coach (squares.js, coach.js)
    {const q=F.squareOf&&F.squareOf(town.id),b=(x,z,r)=>keep.push({x0:x-r,x1:x+r,z0:z-r,z1:z+r});if(q){b(q.x,q.z,11);for(const d of [15,25])b(q.x+Math.sin(q.face)*d,q.z+Math.cos(q.face)*d,8);}if(F.coachStops)for(const s of F.coachStops())if(s.node===town.id){b(s.wait.x,s.wait.z,1.8);b(s.shelter.x,s.shelter.z,3);}}
    /* A HOUSE DOES NOT STAND IN THE MIDDLE OF ITS LOT (a row is not a ruler), and two metres of it
       stand outside: a drum fire burned in a trailer's wall. Its own walls count, as soon as it has some. */
    let walled=0,railed=false;const walls=()=>{if(!railed&&C.townRails){railed=true;C.townRails.forEach(r=>keep.push(r));}if(walled===all.length)return;const at=new Map();for(const l of A.lots||[])if(l.building&&l.building.ox!=null)at.set(l.cx+","+l.cz,l.building);
      for(const l of all){const b=!l._walls&&at.get(l.cx+","+l.cz);if(b){l._walls=true;walled++;keep.push({x0:b.ox-b.w/2,x1:b.ox+b.w/2,z0:b.oz-b.d/2,z1:b.oz+b.d/2});}}};
    // clear of every lot, the way from every door to its street, and every street
    const paths=all.map(l=>{
      const ax=l.door.x,az=l.door.z,bx=l.laneTarget.x,bz=l.laneTarget.z,dx=bx-ax,dz=bz-az;
      return {ax,az,dx,dz,len2:dx*dx+dz*dz||1,x0:Math.min(ax,bx),x1:Math.max(ax,bx),z0:Math.min(az,bz),z1:Math.max(az,bz)};
    });
    const clear=(x,z,r,own)=>{
      for(const k of keep)if(x>=k.x0-r&&x<=k.x1+r&&z>=k.z0-r&&z<=k.z1+r)return false;
      const d=1.3+r;
      for(const p of paths){
        if(x<p.x0-d||x>p.x1+d||z<p.z0-d||z>p.z1+d)continue;
        const q=Math.max(0,Math.min(1,((x-p.ax)*p.dx+(z-p.az)*p.dz)/p.len2));
        if(Math.hypot(x-p.ax-p.dx*q,z-p.az-p.dz*q)<=d)return false;
      }
      for(const s of lay.lanes){
        const w=s.half+(s===own?.4:1.6);
        for(const p of s.pts)if(Math.abs(p[0]-x)<=w&&Math.abs(p[1]-z)<=w&&Math.hypot(p[0]-x,p[1]-z)<=w)return false;
      }
      return true;
    };

    /* BEFORE A SHOP'S NAME nothing tall is set down: the board is four and a half metres wide over the door, and is read from the street
       and from either side of it (a line pole stood two metres before THE BLACK CAT, a news stand across its blade) */
    const names=lay.lots.filter(l=>l.pick&&l.pick.lotKind!=="home"&&l.pick.name);
    const named=(x,z,r)=>names.some(l=>{const dx=x-l.door.x,dz=z-l.door.z,o=dx*l.door.nx+dz*l.door.nz,t=Math.abs(dx*l.door.nz-dz*l.door.nx);return o>-.5&&o<7&&t<2.7+r+o*.5;});
    // (a big thing, a stall or a news stand, not before its blade at the end of the front either, nor before what is painted on the front half of its side)
    const lettered=(x,z,r)=>names.some(l=>{const dx=x-l.door.x,dz=z-l.door.z,o=dx*l.door.nx+dz*l.door.nz,t=Math.abs(dx*l.door.nz-dz*l.door.nx),h=(l.door.nx?l.d:l.w)/2;return o>-.5&&o<4+r&&t<h+1||o>-8-r&&o<=-.5&&t<h+4.5+r;});

    // ---- the shops nobody opened, the tenements, blocks and warehouses: real shells with a door and a bare inside (hulks.js)
    F.derelicts?.(A,town,lay);

    // ---- what is only here
    if(D.mine)C.outskirts?.mineHead?.({root:A.root,x:x0+D.mine.x,y:0,z:z0+D.mine.z,ry:D.mine.ry||0});
    if(D.tower)C.townKit?.waterTower?.({root:A.root,x:x0+D.tower.x,z:z0+D.tower.z,nx:0,nz:-1,w:16,d:16,name:town.name});

    if(D.church)C.townKit?.church?.({root:A.root,x:x0+D.church.x,y:0,z:z0+D.church.z,nx:D.church.nx,nz:D.church.nz,w:16,d:22,name:town.name,style:D.church.style});
    if(D.church)keep.push({x0:x0+D.church.x-13,x1:x0+D.church.x+13,z0:z0+D.church.z-13,z1:z0+D.church.z+13});
    if(D.school){const q=D.school;C.townKit?.school?.({root:A.root,x:x0+q.x,y:0,z:z0+q.z,nx:q.nx||0,nz:q.nz==null?-1:q.nz,w:28,d:35,name:town.name});keep.push({x0:x0+q.x-18,x1:x0+q.x+18,z0:z0+q.z-18,z1:z0+q.z+18});F.patch?.(A.root,[{path:[[x0+q.x,z0+q.z-17],[x0+q.x,z0+12]],half:1.3}],"slabs");}
    for(const [x,z] of D.stops||[]){F.shelter?.(A,x0+x,z0+z+Math.sign(z)*3.4,z<0?Math.PI:0,"RIVERGATE","COACH   "+(F.coachTimes?F.coachTimes("14:W",3):"10.15"));keep.push({x0:x0+x-4,x1:x0+x+4,z0:z0+z-6,z1:z0+z+1});}
    if(D.light){F.lighthouse?.(A,town,D.light);keep.push({x0:x0+D.light.x-6,x1:x0+D.light.x+11,z0:z0+D.light.z-6,z1:z0+D.light.z+6});}
    if(D.border){F.borderPost?.(A,town,D.border);keep.push({x0:x0+D.border.x-22,x1:x0+D.border.x+12,z0:z0-20,z1:z0+20},{x0:x0+D.border.x-10,x1:x0+D.border.x+3,z0:z0-D.border.half,z1:z0+D.border.half});}
    if(D.wheel)F.bigWheel?.(A,town,D.wheel,D.piers);
    if(D.strip)F.airstrip?.(A,town,D);
    if(D.sawmill){F.sawmill?.(A,town,D.sawmill);keep.push({x0:x0+D.sawmill.x-56,x1:x0+D.sawmill.x+56,z0:z0+D.sawmill.z-56,z1:z0+D.sawmill.z+56});}
    if(D.surplus){F.surplusYard?.(A,town,D.surplus);keep.push({x0:x0+D.surplus.x-23,x1:x0+D.surplus.x+23,z0:z0+D.surplus.z-17,z1:z0+D.surplus.z+17});}
    if(D.plinth){F.tankPlinth?.(A,x0+D.plinth.x,z0+D.plinth.z,D.plinth.ry);keep.push({x0:x0+D.plinth.x-6,x1:x0+D.plinth.x+6,z0:z0+D.plinth.z-6,z1:z0+D.plinth.z+6});}
    if(D.trail){F.trail?.(A,D.trail.map(p=>[x0+p[0],z0+p[1]]));const e=D.trail[D.trail.length-1];F.fenceCut?.(A,x0+e[0],z0+e[1]);}
    const one=(name,f)=>{if(C.standsTogether)C.standsTogether(A.root,name,f);else f();};               // (a trolley hangs from its crane, a chair from its cable: core/slice.js)
    if(D.port)one("port of "+town.name,()=>F.port?.(A,town,D.port));
    if(D.prison)F.prison?.(A,town,D.prison);                                          // (its ground is one of the town's pads)
    if(D.ski){
      // Opposite the lift queue. Derive the normal from its two stations
      // so the cable and tower terrain samples only run once, in skiHill.
      const {base,head}=D.ski,dx=head[0]-base[0],dz=head[1]-base[1],off=6.4/Math.hypot(dx,dz);
      for(const [at,model] of [[base,"Ridge 900 Rally"],[head,"Summit 450 Enduro"]]){
        PARKED.push({x:x0+at[0]+dz*off,z:z0+at[1]-dx*off,face:Math.atan2(-dx,-dz),model,A,car:null});
        keep.push({x0:x0+at[0]-9,x1:x0+at[0]+9,z0:z0+at[1]-9,z1:z0+at[1]+9});
      }
      one("ski hill of "+town.name,()=>F.skiHill?.(A,town,town.id));
    }
    F.forecourts?.(A,town,lay,PARKED);
    if(D.oil){F.oilField?.(A,town,D.oil,D.jacks,PARKED);keep.push({x0:x0+D.oil.x-69,x1:x0+D.oil.x+69,z0:z0+D.oil.z-69,z1:z0+D.oil.z+69});}
    for(const q of D.jacks||[])keep.push({x0:x0+q[0]-4,x1:x0+q[0]+4,z0:z0+q[1]-5,z1:z0+q[1]+5});
    if(D.auction){F.auctionYard?.(A,town,D.auction,PARKED);keep.push({x0:x0+D.auction.x-26,x1:x0+D.auction.x+26,z0:z0+D.auction.z-20,z1:z0+D.auction.z+18});}
    for(const k of ['outfitter','yard'])if(D[k]&&C.outfitter){C.outfitter.inTown(A,town,D[k],k==='yard'?'yard':'store');const r=C.outfitter.rectOf(Object.assign({kind:k==='yard'?'yard':'store'},D[k]));keep.push({x0:x0+r.minX,x1:x0+r.maxX,z0:z0+r.minZ,z1:z0+r.maxZ});}
    if(D.gate){watergate(D.gate);for(const s of [-1,1])keep.push({x0:x0+D.gate.x+s*19-6,x1:x0+D.gate.x+s*19+6,z0:z0+D.gate.z-7,z1:z0+D.gate.z+7});}
    if(D.barn){C.outskirts?.barn?.({root:A.root,x:x0+D.barn.x,y:0,z:z0+D.barn.z,ry:D.barn.ry||0});keep.push({x0:x0+D.barn.x-12,x1:x0+D.barn.x+12,z0:z0+D.barn.z-14,z1:z0+D.barn.z+14});}
    if(D.stand){C.outskirts?.farmStand?.({root:A.root,x:x0+D.stand.x,y:0,z:z0+D.stand.z,ry:D.stand.ry||0});keep.push({x0:x0+D.stand.x-4,x1:x0+D.stand.x+4,z0:z0+D.stand.z-4,z1:z0+D.stand.z+4});}
    if(D.mill)keep.push({x0:x0+D.mill.x-3,x1:x0+D.mill.x+3,z0:z0+D.mill.z-3,z1:z0+D.mill.z+3});
    for(const [px,pz,dx,dz,len] of D.piers||[])keep.push({x0:x0+Math.min(px,px+dx*len)-3,x1:x0+Math.max(px,px+dx*len)+3,z0:z0+Math.min(pz,pz+dz*len)-3,z1:z0+Math.max(pz,pz+dz*len)+3});
    for(const [k,bx,bz] of D.hauled||[]){const r=k==="trawler"?7.4:2.6;keep.push({x0:x0+bx-r,x1:x0+bx+r,z0:z0+bz-r,z1:z0+bz+r});}
    // (one fishes at the end of a pier: city/fishing.js, the rod stands there. The beach and the river it knew are not in this country)
    for(const q of D.piers||[]){const [px,pz,dx,dz,len]=q,wx=px+dx*(len+6),wz=pz+dz*(len+6);if((D.piers||[]).some(o=>o!==q&&Math.abs(wx-o[0]-o[2]*o[4]/2)<(o[2]?o[4]/2:(o[5]||3.2)/2)&&Math.abs(wz-o[1]-o[3]*o[4]/2)<(o[3]?o[4]/2:(o[5]||3.2)/2)))continue;
      C.fishSpotRegister?.(x0+px+dx*(len-.8)-(dz?.9:0),z0+pz+dz*(len-.8)-(dx?.9:0),{name:town.name,face:Math.atan2(dx,dz),y:.4,water:{x:x0+wx,z:z0+wz}});}
    for(const q of D.moor||[])PARKED.push({x:x0+q[0],z:z0+q[1],face:q[2],model:q[3],A,car:null,wet:true});
    if(D.mine)keep.push({x0:x0+D.mine.x-14,x1:x0+D.mine.x+14,z0:z0+D.mine.z-7,z1:z0+D.mine.z+15});
    if(D.stack){const q=D.stack;keep.push({x0:x0+q.x-4,x1:x0+q.x+4,z0:z0+q.z-4,z1:z0+q.z+4},{x0:x0+q.x-10,x1:x0+q.x+8,z0:z0+q.z+9,z1:z0+q.z+45},{x0:x0+q.x-52,x1:x0+q.x-14,z0:z0+q.z-10,z1:z0+q.z+34});}
    if(D.tower)keep.push({x0:x0+D.tower.x-6,x1:x0+D.tower.x+6,z0:z0+D.tower.z-6,z1:z0+D.tower.z+6});

    // ---- the street's own things, one parcel
    const lines=lay.lanes.map(s=>({pts:s.pts,half:s.half,s,main:s.main}));
    // (a town along a road has its poles there too: the road's own stretch, or the whole width of the town)
    if(D.road){const a=D.road.line?[x0+D.road.line[0][0],z0+D.road.line[0][1]]:[R.minX-30,z0],b=D.road.line?[x0+D.road.line[1][0],z0+D.road.line[1][1]]:[R.maxX+30,z0],n=Math.max(2,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/4)),q=Array.from({length:n+1},(_,i)=>[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]);lines.push({pts:[a,b],half:14.4,main:true,road:true});lay.roadLine={pts:q.filter(p=>p[0]>=R.minX&&p[0]<=R.maxX&&p[1]>=R.minZ&&p[1]<=R.maxZ),half:12.5};}
    for(const q of D.park||[])PARKED.push({x:x0+q[0],z:z0+q[1],face:q[2],model:q[3],A,car:null,kerb:true});      // (free kerbs all: tools/parked-cars.mjs finds the places and fails when one meets a wall)
    /* A PIECE AT A TIME, two and a half milliseconds each: at Port Dawn it was 233 in one frame, on the way in. It is held out of
       the scene until it is whole (core/citystream.js), and begun a hundred and forty metres past where the haze closes. */
    const raise=function*(){const tired=C.pacer(2.5);
      const O=C.outskirts;if(!O?.Frame||!C.airfieldParts)return;
      const L=O.mats(),K=new O.Frame(A.root,x0,0,z0,0),X=x=>x-x0,Z=z=>z-z0,poles=[];
      const stood=(x,z)=>PARKED.some(q=>q.A===A&&!q.kerb&&Math.abs(q.x-x)<2.9&&Math.abs(q.z-z)<2.9);      // (a car on a lot was there first)
      // poles down one side of the main road, three wires, a transformer now and then
      for(const ln of lines){
        if(!ln.main||D.poles===0)continue;
        const sg=D.poles||1;let last=null;
        for(const [i,p] of along(ln.pts,38,6).entries()){
          if(tired()){yield;tired(true);}
          let at=null;
          for(const [slide,o] of [[0,1.5],[3,1.5],[-3,1.5],[6,1.5],[-6,1.5],[9,1.5],[-9,1.5],[0,2.6]]){const x=p.x+p.ux*slide+p.uz*sg*(ln.half+o),z=p.z+p.uz*slide-p.ux*sg*(ln.half+o);if(clear(x,z,.35,ln.s)&&!named(x,z,.2)&&!stood(x,z)){at={x,z};break;}}
          if(!at)continue;                                    // (the wire just spans it)
          poles.push(at);
          const lean=(H(at.x,at.z,0xa11)-.5)*(D.dying?.09:.03),TOP=8.6,tx=X(at.x)+lean*TOP,tz=Z(at.z);
          K.rod("pole",X(at.x),0,tz,tx,TOP,tz,.13,8);K.solid(X(at.x)-.16,X(at.x)+.16,tz-.16,tz+.16,0,TOP);
          const a={x:-p.uz,z:p.ux};                            // the cross arm: across the road's run
          K.rod("pole",tx-a.x*1.05,TOP-.5,tz-a.z*1.05,tx+a.x*1.05,TOP-.5,tz+a.z*1.05,.055,6);
          const pins=[-.95,0,.95].map(q=>[tx+a.x*q,TOP-.28,tz+a.z*q]);for(const q of pins)K.cyl("pin",q[0],q[1]-.06,q[2],.045,.05,.16,8);
          if(i%4===1){K.cyl("can",tx+a.x*.42,TOP-1.6,tz+a.z*.42,.27,.27,.85,12);K.cyl("pin",tx+a.x*.42,TOP-1.1,tz+a.z*.42,.05,.05,.16,8);}
          if(last)for(let q=0;q<3;q++){if(D.dying&&q===2&&i%3===1)continue;const s=last[q],e=pins[q],n=5;for(let k=0;k<n;k++){const f=t=>[s[0]+(e[0]-s[0])*t,s[1]+(e[1]-s[1])*t-2.8*t*(1-t),s[2]+(e[2]-s[2])*t],u=f(k/n),v=f((k+1)/n);K.rod("wire",u[0],u[1],u[2],v[0],v[1],v[2],.013,3);}}
          last=pins;
        }
      }
      const curb=F.kerbside?yield* F.kerbside(K,A,town,lay,clear,tired):[];                // before, beside and behind the shops (kerbside.js)
      if(D.stack){smelter(K,D.stack);yield;tired(true);}
      F.forecourtDress?.(K,A,town,lay,clear);F.lawBay?.(K,A,town.id,x0,z0);if(tired()){yield;tired(true);}
      if(D.auction){F.auctionDress?.(K,A,town,D.auction);yield;tired(true);}
      if(D.mine){
        const m=D.mine;
        for(const [x,z,n] of [[-16,-20,4],[17,-24,3]]){for(let j=0;j<n;j++)for(let i=0;i<5-j;i++)K.rod("pole",m.x+x+(i-(4-j)/2)*.42,.2+j*.36,m.z+z-2.6,m.x+x+(i-(4-j)/2)*.42,.2+j*.36,m.z+z+2.6,.2,7);K.solid(m.x+x-1.1,m.x+x+1.1,m.z+z-2.7,m.z+z+2.7,0,1.4);}
      }
      if(D.woods&&D.woods.kind==="firSnow")for(const s of lay.lanes){berm(K,s);if(tired()){yield;tired(true);}}
      walls();
      if(F.streetLife)yield* F.streetLife(K,A,town,lay,(x,z,r)=>clear(x,z,r)&&curb.every(q=>Math.hypot(q.x-x,q.z-z)>q.r+r)&&!(r>=1.2&&(named(x,z,r)||lettered(x,z,r)))&&poles.every(q=>Math.hypot(q.x-x,q.z-z)>r+.4)&&!(D.stack&&Math.hypot(x-x0-D.stack.x,z-z0-D.stack.z)<4+r)&&F.routes.every(([a,b,u,v])=>x<Math.min(a,u)-12-r||x>Math.max(a,u)+12+r||z<Math.min(b,v)-12-r||z>Math.max(b,v)+12+r),tired);
      for(const q of [].concat(D.ghost||[]))ghost(q);
      if(D.bay&&F.harbour)yield* F.harbour(K,A,town,lay,tired);
      if(D.wheel){F.resortNight?.(K,A,town,lay);yield;tired(true);}
      if(D.mill)mill(K,D.mill);
      if(tired()){yield;tired(true);}
      let br=null;if(K.bk.berm||K.bk.bermB)for(const it=F.streetSkinSteps("trodden");;){const q=it.next();if(q.done){br=q.value;break;}if(tired()){yield;tired(true);}}                // (the trodden snow's picture: only where the plough threw some up)
      const own=Object.assign({},F.harbourPaints?.(L),F.streetPaints?.(L),F.kerbPaints?.(L)),snowy=hex=>new THREE.MeshLambertMaterial({color:hex,map:br.map});
      yield* F.finishPaintSteps(K,{...own,pole:L.paint(0x4a3d30),pin:L.paint(0x8f979a),can:L.paint(0x747b7e),wire:L.paint(0x16171a),tinM:L.paint(0x9aa0a2),redM:L.paint(0x9a2f24),...(br?{berm:snowy(0xf0f2f5),bermB:snowy(0xc9c4bb)}:{}),
        brick:L.paint(0x7a4030),brickDk:L.paint(0x4d2d24),rust:L.paint(0x6e4430),steel:L.paint(0x4c4744),slag:L.paint(0x171615),conc:L.conc(0x7d766b),...(K.bk.chain?{chain:F.chain()}:{})},{wire:false,chain:false,ember:false,snow:false,berm:false,bermB:false,paper:false,paperB:false},tired);
    };
    const whole=()=>{const it=raise();while(!it.next().done);};
    // the snow the plough threw up: long low banks along both edges of a street,
    // open where a path or a side street comes in, rounded, tailing off at the ends.
    // THE BANK LIES AT THE STREET'S EDGE, the trodden path is behind it (town_walks.js: 1.3 m
    // off the edge). It was two metres wide with its ridge on the path itself, so everybody in
    // the four snow towns walked along inside it, thirteen to thirty-seven centimetres deep, and
    // no foot knew it was there (Eli: "npcs legs look halfway underground"). It is open where
    // they cross, and whoever climbs over it stands on it.
    function berm(K,s){
      const PROF=[[-.5,0],[-.3,.6],[-.02,1],[.24,.62],[.5,0]],W=F.walks&&F.walks(town.id),X=[];
      // the ways that go through it: over the street and round the corners, not the path along it
      if(W)for(const [a,b,kind] of W.edges){const p=W.nodes[a],q=W.nodes[b],l=Math.hypot(q[0]-p[0],q[1]-p[1])||1;X.push([p[0],p[1],(q[0]-p[0])/l,(q[1]-p[1])/l,l,kind]);}
      const open=(x,z,ux,uz)=>X.every(e=>{if(!e[5]&&Math.abs(e[2]*uz-e[3]*ux)<.45)return true;const t=Math.max(0,Math.min(e[4],(x-e[0])*e[2]+(z-e[1])*e[3]));return Math.hypot(x-e[0]-e[2]*t,z-e[1]-e[3]*t)>1.25;});
      for(const sg of [-1,1]){
        const row=along(s.pts,1.25,1).map(p=>{const nx=-p.uz*sg,nz=p.ux*sg,o=s.half+.47+(H(Math.round(p.x/3),Math.round(p.z/3),0xa21)-.5)*.1;return{x:p.x+nx*o,z:p.z+nz*o,nx,nz,ux:p.ux,uz:p.uz};});
        let run=[];const flush=()=>{if(run.length>=5)bank(K,run);run=[];};
        row.forEach(q=>{if(clear(q.x,q.z,.7,s)&&open(q.x,q.z,q.ux,q.uz)&&H(Math.round(q.x/9),Math.round(q.z/9),0xa22)>.22)run.push(q);else flush();});flush();
      }
      function bank(K,run){
        const n=run.length,P=[],U=[],I=[];
        run.forEach((q,i)=>{const end=Math.min(1,Math.min(i,n-1-i)/2.2),h=(.20+.17*H(Math.round(q.x/4),Math.round(q.z/4),0xa23))*end;q.top=h;
          PROF.forEach(([a,y],k)=>{const w=(H(q.x+k,q.z,0xa24)-.5)*.16;P.push(q.x-x0+q.nx*(a+w)*(.55+.45*end),.005+h*y*(1+w*1.6),q.z-z0+q.nz*(a+w)*(.55+.45*end));U.push(q.x/3+a/3,q.z/3+a/5);if(i<n-1&&k<4){const b=i*5+k;I.push(b,b+1,b+5,b+1,b+6,b+5);}});});
        // what a foot finds there: the ridge, two lengths to a piece
        for(let i=0;i+1<n;i+=2){const a=run[i],b=run[Math.min(n-1,i+2)],m=run[Math.min(n-1,i+1)],cx=(a.x+b.x)/2,cz=(a.z+b.z)/2,l=Math.hypot(b.x-a.x,b.z-a.z)||1,r=l/2+.35,p=K.plat(cx-x0-r,cx-x0+r,cz-z0-r,cz-z0+r,.8*m.top);if(p)p.obb={cx,cz,ux:(b.x-a.x)/l,uz:(b.z-a.z)/l,hl:l/2,hw:.3};}
        // wound to face up whichever side of the street it is
        const v=(a,b)=>P[a*3+b],up=(v(I[1],2)-v(I[0],2))*(v(I[2],0)-v(I[0],0))-(v(I[1],0)-v(I[0],0))*(v(I[2],2)-v(I[0],2));
        if(up<0)for(let k=0;k<I.length;k+=3){const t=I[k+1];I[k+1]=I[k+2];I[k+2]=t;}
        const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.setIndex(I);g.computeVertexNormals();K.put(H(run[0].x,run[0].z,0xa25)<.3?"bermB":"berm",g);
      }
    }
    // the company's name along a brick wall, forty winters old
    function ghost(q){
      const l=lay.lots.find(l=>l.pick&&(l.pick.shopKind===q.on||l.pick.name===q.on));if(!l||typeof document==="undefined")return;
      const W=1024,h=112,t=C.lazyCanvasTexture(W,h,x=>{x.clearRect(0,0,W,h);
      x.fillStyle="rgba(228,220,198,.86)";x.fillRect(0,0,W,6);x.fillRect(0,h-6,W,6);x.textAlign="center";x.textBaseline="middle";x.font="700 74px Georgia, 'Times New Roman', serif";x.fillText(q.text[0],W/2,h/2+2,W-40);
      x.globalCompositeOperation="destination-out";for(let i=0;i<900;i++){x.fillStyle="rgba(0,0,0,"+(.15+.6*H(i,3,1)).toFixed(2)+")";x.fillRect(H(i,1,2)*W,H(i,2,3)*h,2+H(i,4,5)*22,1+H(i,5,6)*3);}},{name:"painted wall"});if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;
      // on the side the highway sees first
      const tx=-l.door.nz,tz=l.door.nx,far=s=>Math.hypot(l.cx+tx*s*5-x0,l.cz+tz*s*5-z0),
        // (the shell as it stands: a shop in a row is thirty centimetres short of its lot, and its brick stands out from that. The words were
        //  half a metre inside the wall, all of them, and nobody ever read them. On a side where one can stand off it.)
        S=(A.lots||[]).find(o=>Math.abs(o.cx-l.cx)<1&&Math.abs(o.cz-l.cz)<1)||l,air=C.cityWallAir?C.cityWallAir((A.lots||[]).map(o=>o===S?null:{cx:o.cx,cz:o.cz,w:o.w,d:o.d,_foot:[o.building&&o.building.x||o.cx,o.building&&o.building.z||o.cz,o.w,o.d]}).filter(Boolean),null,S.cx,S.cz,S.w,S.d):()=>1e9,
        room=s=>air(l.door.nx?(tz*s<0?0:1):(tx*s<0?2:3)),want=q.side||(far(1)<far(-1)?1:-1),s=room(want)>=8||room(want)>=room(-want)?want:-want,run=(l.door.nx?S.d:S.w)/2+.19,deep=(l.door.nx?l.w:l.d)-3;
      const m=new THREE.Mesh(new THREE.PlaneGeometry(deep,deep*h/W),new THREE.MeshLambertMaterial({map:t,transparent:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}));
      m.position.set(l.cx+tx*s*(run+.05),3.55,l.cz+tz*s*(run+.05));m.rotation.y=Math.atan2(tx*s,tz*s);m.name="painted wall";A.root.add(m);
    }
    // the old river gate: two stone towers and an arch, the north road through it. The river moved; it did not
    function watergate(m){
      const O=C.outskirts;if(!O?.Frame)return;const L=O.mats(),K=new O.Frame(A.root,x0+m.x,0,z0+m.z,0),W=19;
      for(const s of [-1,1]){
        K.box("gst",s*W,1.4,0,11,2.8,11);K.box("gst",s*W,12,0,9.4,19,9.4);K.box("gdk",s*W,21.7,0,10.8,1.2,10.8);for(let i=0;i<4;i++)for(const q of [-1,1]){K.box("gst",s*W+(i-1.5)*2.9,23.1,q*4.9,1.7,1.7,.9);K.box("gst",s*W+q*4.9,23.1,(i-1.5)*2.9,.9,1.7,1.7);}
        K.box("gst",s*W,22.4,0,9.6,.3,9.6);for(const y of [7,12.5,18])for(const q of [-1,1]){K.box("gbk",s*W,y,q*4.72,.7,2.3,.08);K.box("gbk",s*W+q*4.72,y,0,.08,2.3,.7);}for(const y of [5.2,10,15.4])K.box("gdk",s*W,y,0,9.7,.3,9.7);
        for(let j=0;j<9;j++)for(const q of [-1,1])K.box("gdk",s*W-4.3+(j%3)*3.1+(j>2?.7:0),3.4+j*1.9,q*4.71,1.5+(j%2)*.6,.75,.05);
        K.solid(s*W-5.5,s*W+5.5,-5.5,5.5,0,22);K.cyl("gdk",s*W-s*3,25.85,0,.07,.07,6.7,6);K.box("gred",s*W-s*3+1.1,28.2,0,2.2,1.3,.04);
      }
      // the arch: each stone as wide as its share of the curve, square to it
      const RX=15.2,RY=7.6,n=23;for(let i=0;i<n;i++){const p=q=>[Math.cos(q)*RX,Math.sin(q)*RY],a=i/n*Math.PI,b=(i+1)/n*Math.PI,[ax,ay]=p(a),[ex,ey]=p(b),L=Math.hypot(ex-ax,ey-ay),z=Math.atan2(ay-ey,ax-ex);K.box(i%2?"gst":"gdk",(ax+ex)/2,6.4+(ay+ey)/2,0,L*1.12,i===11?3.3:2.7,6.6,0,0,z);}
      K.box("gst",0,17.2,0,29,3.4,6);K.box("gdk",0,19.05,0,29.4,.4,6.6);for(let i=0;i<9;i++)for(const q of [-1,1])K.box("gst",(i-4)*3.2,19.9,q*2.9,1.7,1.4,.7);for(let i=0;i<8;i++){const h=1.9-Math.abs(i-3.5)*.25;K.box("giron",(i-3.5)*3.2,15.7-h/2,-1.2,.16,h,.16);}
      K.box("gdk",0,17.3,3.05,7,2.2,.12);K.box("gst",0,17.3,3.14,6.2,1.5,.06);
      K.finish({gst:L.conc(0x958d7c),gdk:L.conc(0x6f695c),gbk:L.paint(0x14130f),gred:L.paint(0x8f2b22),giron:L.paint(0x23211f)},{});
      for(const s of [-1,1])F.lightAt?.(A,x0+m.x+s*12,4.6,z0+m.z+7,0);
    }
    // the wind pump that waters the rows: a lattice mast, a tail, a tank to fill
    function mill(K,m){
      for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){K.bar("steel",m.x+a*1.5,0,m.z+b*1.5,m.x+a*.22,11,m.z+b*.22,.09,.09);}
      for(let j=1;j<6;j++){const y=j*1.8,s=1.5-1.28*y/11;for(const [a,b,c,d] of [[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]]){K.bar("steel",m.x+a*s,y,m.z+b*s,m.x+c*s,y,m.z+d*s,.05,.05);const t=1.5-1.28*(y-1.8)/11;K.bar("steel",m.x+a*t,y-1.8,m.z+b*t,m.x+c*s,y,m.z+d*s,.04,.04);}}
      for(let i=0;i<14;i++){const a=i/14*Math.PI*2,c=Math.cos(a),s=Math.sin(a);K.box("tinM",m.x+c*1.25,11.3+s*1.25,m.z+.55,.95,.34,.03,0,.3,a);}K.cyl("steel",m.x,11.3,m.z+.45,.14,.14,.3,10,Math.PI/2);K.box("steel",m.x,11.3,m.z-.9,.06,.06,2.6);K.box("steel",m.x,11.12,m.z,.5,.42,.56);K.box("redM",m.x,11.35,m.z-2.3,.04,.95,1.1);
      K.cyl("tinM",m.x+3.4,1.1,m.z,1.5,1.5,2.2,18);K.cyl("steel",m.x+3.4,2.24,m.z,1.56,1.56,.08,18);K.solid(m.x-1.4,m.x+1.4,m.z-1.4,m.z+1.4,0,2.4);K.solid(m.x+2,m.x+4.8,m.z-1.4,m.z+1.4,0,2.3);
    }
    // the smelter: 42 m of chimney seen from ten kilometres off, the hall it
    // stood beside down to its ribs, and the black heaps it left
    function smelter(K,s){
      K.cyl("brick",s.x,21,s.z,1.9,3.1,42,20);K.cyl("brickDk",s.x,41.6,s.z,2.15,2.05,1.3,20);K.cyl("brickDk",s.x,33,s.z,2.36,2.42,.5,20);K.cyl("brickDk",s.x,1.2,s.z,3.6,3.8,2.4,20);K.solid(s.x-3.2,s.x+3.2,s.z-3.2,s.z+3.2,0,42);
      for(let j=0;j<20;j++)K.box("steel",s.x,2.5+j*1.9,s.z-3.12+j*.055,.5,.05,.12);                 // the ladder up it
      const hx=s.x-1,hz=s.z+27,W=8;K.box("conc",hx,.07,hz,W*2+2,.14,34);
      for(let j=0;j<6;j++){const z=hz-15+j*6,gone=j===2?1:j===4?-1:0;for(const q of [-1,1]){const h=gone===q?2.6+j*.3:7;K.box("steel",hx+q*W,h/2+.1,z,.32,h,.32);K.solid(hx+q*W-.2,hx+q*W+.2,z-.2,z+.2,0,h);if(gone!==q)K.bar("steel",hx+q*W,7,z,hx+q*(gone?W*.35:0),gone?8.9:9.9,z,.26,.26);}}
      for(let j=0;j<5;j++)for(const [x,y] of [[-W,7],[W,7],[-W*.5,8.45],[W*.5,8.45],[0,9.85]])if((j*5+Math.round(x)+20)%4)K.box(j%2?"rust":"steel",hx+x,y,hz-12+j*6,.16,.2,6);
      for(let j=0;j<11;j++){const h=[3.4,3.1,1.2,.8,2.4,3.6,1.6,.6,1.1,2.8,3.2][j];K.box(j%3?"brick":"brickDk",hx-W-.35,h/2,hz-15+j*3,.4,h,3.02);K.solid(hx-W-.6,hx-W-.1,hz-16.5+j*3,hz-13.5+j*3,0,h);}
      K.bar("rust",hx-3,.3,hz-8,hx+5.5,2.2,hz-3,.3,.3);K.bar("steel",hx+1,.25,hz+3,hx-5,.4,hz+9,.26,.26);
      for(const [x,z] of [[4,9],[5.2,9.6],[-5,-11],[2,12.5]]){K.cyl("rust",hx+x,.5,hz+z,.32,.32,.9,12);K.solid(hx+x-.3,hx+x+.3,hz+z-.3,hz+z+.3,0,.95);}
      for(const [x,z,r,h] of [[-34,10,15,9.5],[-24,25,10,6.4],[-43,-3,8.5,5]]){K.put("slag",C.outskirts.tipHeap(r,h,r*.8,x+90).translate(s.x+x,0,s.z+z));
        for(let i=0;i<13;i++){const a=H(i,x+90,0xc2)*6.2832,q=1.02+H(i,x+90,0xc3)*.3,w=.22+Math.pow(H(i,x+90,0xc4),2)*.75,g=new THREE.DodecahedronGeometry(w,0);g.scale(1,.7,.85);g.rotateY(a*3);g.translate(s.x+x+Math.cos(a)*r*q,w*.3,s.z+z+Math.sin(a)*r*.8*q);g.userData.mottle=1.4;K.put("slag",g);}
        for(const [a,b] of [[1,.4],[.66,.66]])K.solid(s.x+x-r*a,s.x+x+r*a,s.z+z-r*b,s.z+z+r*b,0,h*.62);}
    }
    if(C.sliceAt)C.sliceAt({minX:R.minX-30,maxX:R.maxX+30,minZ:R.minZ-12,maxZ:R.maxZ+12},whole,{name:"street "+town.name,gen:raise});else whole();
  };
  // the trucks and cars standing about: once the city's own kerbs are parked
  let t=0,lx=1e9,lz=0,calm=0;
  C.onUpdate&&C.onUpdate(41.8,dt=>{
    if(!PARKED.length||C.game.mode!=="city"||(t-=dt)>0)return;t=1.5;
    const p=C.player&&C.player.pos,A=C.city&&C.city.arena;if(!p||!A||A.kerbParked==null||!C.cityAddParkedCar)return;
    if(Math.hypot(p.x-lx,p.z-lz)>200)calm=4;lx=p.x;lz=p.z;if(calm>0)calm--;const far=(C.sight?C.sight().far:680)+90;
    // (of some cars there is one: while it stands or drives anywhere, its other place stays empty. city/economy.js `single`)
    const E=C.cityEcon,met=n=>{const m=n&&E&&E.free&&E.carByName(n);return!!m&&!!m.single&&!E.free(m);};
    for(const q of PARKED)if(!q.car&&q.A===A&&(!q.when||q.when())&&(d=>d<far&&(calm>0||d>far-150||!C.sightCanSee||!C.sightCanSee(q.x,1,q.z,3)))(Math.hypot(p.x-q.x,p.z-q.z))&&!met(q.model))q.car=q.spawn?q.spawn()||{}:C.cityAddParkedCar(q.x,q.z,q.face,{modelName:q.model,model:q.make?q.make():null,color:q.color,force:q.wet})||{};
  });
})(window.CBZ);
