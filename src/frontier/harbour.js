/* A drawn town on the water (towns.js `bay`, `piers`, `boats`, `light`).

     F.harbour(K, A, town, lay)   called by dress.js inside the town's parcel: the
                                  quay edge along the bay, the piers and what is
                                  tied to them
     F.havens()                  [{ town, name, x, z, piers: [{ x, z, dx, dz, len, w }], quay, sea }]: where a boat can lie, in the
                                  world's metres; a pier runs from its foot (x, z) out along (dx, dz); sea: open water before it
     F.lighthouse(A, town, at)    stands with the town, seen from far off; its
                                  beam goes round after dark                     */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  let PORTS=null;
  F.havens=()=>{
    if(PORTS)return PORTS;if(!F.layoutOf)return[];const L=[];
    F.places.forEach(([,X,Z],i)=>{const D=(F.layoutOf(i)||{}).def;if(!D||!D.piers&&!D.port)return;
      const piers=(D.piers||[]).map(([x,z,dx,dz,len,w])=>({x:X+x,z:Z+z,dx,dz,len,w:w||3.2})),q=D.port&&F.portPlan?{x:X+D.port.x,z:Z+D.port.z+F.portPlan.quay,len:F.portPlan.w*2}:null,o=q||piers[0];
      // out of the basin: the nearest water three hundred metres from any shore
      let sea=null;for(let r=100;r<2600&&!sea;r+=50)for(let k=0;k<24&&!sea;k++){const x=o.x+Math.sin(k*Math.PI/12)*r,z=o.z+Math.cos(k*Math.PI/12)*r;if(F.coast(x,z)<-300)sea={x,z};}
      L.push({town:i,name:F.name?F.name(i):F.places[i][0],x:o.x,z:o.z,piers,quay:q,sea});});
    return PORTS=L;
  };
  if(!window.THREE)return;
  const THREE=window.THREE,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,SEA=()=>C.SEA_Y!=null?C.SEA_Y:-.48;
  // a hull lofted from stations [z, half width at the rail, half width at the water, rail height]: bow at +z
  function hull(st,draft){
    const P=[],I=[],n=st.length;
    st.forEach(([z,w,b,h])=>{P.push(-w,h,z, -b,0,z, 0,-draft,z*.96, b,0,z, w,h,z);});
    for(let i=0;i<n-1;i++)for(let k=0;k<4;k++){const a=i*5+k;I.push(a,a+5,a+1,a+1,a+5,a+6);}
    for(let k=1;k<4;k++)I.push(0,k,k+1);                                             // the transom
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(new Array(P.length/3*2).fill(0),2));g.setIndex(I);
    // both faces: you look down into it
    const m=I.slice();for(let i=0;i<m.length;i+=3)I.push(m[i],m[i+2],m[i+1]);g.setIndex(I);const q=g.toNonIndexed();q.computeVertexNormals();q.setIndex([...Array(q.attributes.position.count).keys()]);return q;
  }
  const BOATS={
    // a working boat, 13 m: wheelhouse forward, drum and gallows aft, floats and nets on deck
    trawler(T,k){
      const c=["hullA","hullB","hullC"][k%3],st=[[-6,1.9,1.5,1.15],[-3.6,2.15,1.8,1.0],[0,2.2,1.85,1.1],[3,1.9,1.4,1.5],[5.2,1.05,.6,2.0],[6.7,.08,.03,2.45]];T.put(c,hull(st,.7));
      T.box("deck",0,.62,-1.6,3.7,.06,8.4);T.box("wood",0,.8,3.2,2.4,.06,3.0);for(let i=0;i<st.length-1;i++){const [z,w,,h]=st[i],[z1,w1,,h1]=st[i+1];for(const s of [-1,1])T.beam("white",s*w,h+.04,z,s*w1,h1+.04,z1,.12);}
      T.box("white",0,1.85,1.7,2.3,2.4,2.2);T.box("white",0,3.12,1.6,2.7,.12,2.8);T.box("glass",0,2.35,2.82,2.0,.62,.04);for(const s of [-1,1])T.box("glass",s*1.16,2.35,1.8,.04,.6,1.5);T.box("wood",0,1.6,.58,.75,1.9,.05);
      T.beam("steel",0,3.1,.9,0,7.4,.9,.13);T.beam("steel",0,5.9,.9,0,4.2,-3.6,.09);T.beam("steel",0,7.2,.9,0,2.5,6.4,.02);T.beam("steel",0,7.2,.9,0,1.2,-5.9,.02);for(const s of [-1,1])T.beam("steel",s*1.55,.6,-5.1,s*1.1,3.6,-5.1,.12);T.beam("steel",-1.15,3.6,-5.1,1.15,3.6,-5.1,.12);
      T.cyl("netA",0,1.25,-3.9,.62,2.3,14,0,Math.PI/2);for(const s of [-1,1])T.cyl("steel",s*1.2,1.25,-3.9,.8,.07,16,0,Math.PI/2);T.box("netB",.7,.86,-1.9,1.5,.42,1.4,.2);for(let i=0;i<6;i++)T.ball("float",-1.2+(i%3)*.32,.82+(i>2?.22:0),-1.4+(i%2)*.3,.17);
      T.box("fishbox",-1.1,.82,-2.7,.8,.34,.5);T.box("fishbox",-1.1,1.16,-2.7,.8,.34,.5,.1);for(const s of [-1,1])for(const z of [-3,.6])T.ring("tyre",s*2.24,.75,z,.3,.11,0,1);T.box("lampOn",0,7.45,.9,.16,.2,.16);
      return [2.3,6.6,3.1];
    },
    // a rowing boat with its oars in
    dory(T,k){T.put(["hullB","white","hullA"][k%3],hull([[-2.1,.62,.5,.42],[-1,.85,.62,.38],[.6,.86,.6,.42],[1.7,.5,.28,.55],[2.3,.05,.02,.72]],.2));for(const z of [-1.2,.05,1.1])T.box("wood",0,.28,z,1.35,.04,.24);for(const s of [-1,1])T.beam("wood",s*.35,.38,-1.6,s*.5,.42,1.2,.05);T.ball("float",0,.3,1.6,.16);return [.9,2.3,.6];},
  };
  // where the ground stops along the town's side of the bay, in the world, the street's way round
  F.rim=lay=>{
    const [,x0,z0]=F.places[lay.id],[bx,bz,bw,bh]=lay.def.bay[0],rim=[];
    for(let a=196;a<=346;a+=1.5){
      const t=a*Math.PI/180;let ux=Math.cos(t)*bw,uz=Math.sin(t)*bh,x=x0+bx+ux,z=z0+bz+uz;
      for(let i=0;i<5;i++){const n=Math.hypot(ux,uz),c=F.coast(x,z)-1.4;x+=-ux/n*c;z+=-uz/n*c;}       // slid to where the ground really ends
      rim.push([x,z]);
    }
    return rim;
  };
  /* THE STREET'S TWO EDGES. The setts ran out into sand on the shops' side and
     into the quay on the other. A kerb of granite goes down both, dropped where
     a door, a lane or a yard gives onto the street, and the shops' side is paved
     from the kerb to their fronts. */
  const KERB=.3;
  // runs of {pts, half}: the shops' side from the first shop to the last, as wide as the fronts stand back; the water's side
  F.footways=lay=>{
    const m=lay.lanes.find(l=>l.main),shops=lay.lots.concat(lay.dead).filter(l=>l.street===m.name&&!(l.pick&&(l.pick.lotKind==="home"||l.pick.shopKind==="gas"))),out=[];let cur=null;
    for(const p of F.along(m.pts,2.5,.5)){
      const nx=p.uz,nz=-p.ux,near=shops.filter(l=>(l.cx-p.x)*nx+(l.cz-p.z)*nz>0&&Math.abs((l.door.x-p.x)*p.ux+(l.door.z-p.z)*p.uz)<(l.door.nx?l.d:l.w)/2+7&&Math.hypot(l.door.x-p.x,l.door.z-p.z)<34);
      if(!near.length){cur=null;continue;}
      if(!cur)out.push(cur={at:[],w:2.2});cur.at.push([p.x,p.z,nx,nz]);cur.w=Math.min(9,Math.max(cur.w,...near.map(l=>l.laneGap+1.2)));
    }
    // the water's side, as deep as the quay is there: its paving faded out before it met the street
    const rim=F.rim(lay),side={at:[],h:[]};
    for(const p of F.along(m.pts,2.5,.5)){
      const nx=-p.uz,nz=p.ux,x=p.x+nx*(m.half+KERB),z=p.z+nz*(m.half+KERB);let gap=99;for(const q of rim)if((q[0]-x)*nx+(q[1]-z)*nz>-1)gap=Math.min(gap,Math.hypot(q[0]-x,q[1]-z));
      if(gap>32)continue;const w=Math.max(1.6,Math.min(21,gap-.7));side.at.push([x+nx*w/2,z+nz*w/2]);side.h.push(w/2);
    }
    // (one width a run: the ground under a nearer front is under the building)
    return(side.at.length>2?[{pts:side.at,half:9,halves:side.h}]:[]).concat(out.filter(q=>q.at.length>2).map(q=>{const o=m.half+KERB+q.w/2;return{half:q.w/2,pts:q.at.map(p=>[p[0]+p[2]*o,p[1]+p[3]*o])};}));
  };
  function* kerbs(K,lay,x0,z0,tired){
    const m=lay.lanes.find(l=>l.main),cut=[];
    for(const l of lay.lots.concat(lay.dead))if(l.street===m.name)cut.push([l.laneTarget.x,l.laneTarget.z,l.pick&&/gas|chop/.test(l.pick.shopKind||"")?6:l.pick&&l.pick.lotKind==="home"?2.2:1.4]);
    for(const s of lay.lanes)if(s!==m)for(const p of s.pts)cut.push([p[0],p[1],s.half+1.1]);
    for(const p of F.along(m.pts,1.6,.8)){if(tired()){yield;tired(true);}for(const sg of [-1,1]){
      const o=m.half+KERB/2-.02,x=p.x-p.uz*sg*o,z=p.z+p.ux*sg*o;
      if(F.routes.some(([a,b,u,v])=>x>Math.min(a,u)-9&&x<Math.max(a,u)+9&&z>Math.min(b,v)-9&&z<Math.max(b,v)+9))continue;
      const low=cut.some(q=>Math.hypot(q[0]-x,q[1]-z)<q[2]),h=H(Math.round(x*3),Math.round(z*3),0xb7),top=low?.045:.135+(h-.5)*.016;
      K.box(h<.42?"stone":h<.8?"kerbA":"kerbB",x-x0,top/2-.05,z-z0,1.585,top+.1,KERB,Math.atan2(-p.uz,p.ux));
    }}
  }
  // Share one plan between the planking, rail spans and collision. Include
  // unoccupied owner slots so delivery never puts a boat behind a fence.
  function boardingPlan(town,D){
    const P=F.havens().find(p=>p.town===town.id);
    const gaps=(D.piers||[]).map(()=>[[],[]]);
    if(!P||!D.piers)return gaps;
    const add=(x,z,beam)=>{
      for(let i=0;i<P.piers.length;i++){
        const q=P.piers[i],u=x-q.x,v=z-q.z,t=u*q.dx+v*q.dz,off=q.dx?v:u;
        if(t<2||t>q.len-1||Math.abs(Math.abs(off)-(q.w+beam)/2)>.95)continue;
        gaps[i][off>0?1:0].push(t);
      }
    };
    for(const [x,z] of D.moor||[])add(town.x+x,town.z+z,2.1);
    for(const b of F.marinaSlots?.(P)||[])add(b.x,b.z,b.beam);
    for(const b of F.berths?.()||[])if(b.kind==="alongside")add(b.x,b.z,b.beam);
    return gaps;
  }
  function pierRail(K,A,X,Z,q,s,cuts){
    const [px,pz,dx,dz,len,w]=q,o=s*(w/2-.12);
    const x=t=>px+dx*t+(dz?o:0),z=t=>pz+dz*t+(dx?o:0);
    function post(t,light){
      K.box("white",x(t),.95,z(t),.09,1.1,.09);
      if(!light)return;
      K.box("steel",x(t),2.4,z(t),.08,2.6,.08);
      K.box("lampOn",x(t),3.78,z(t),.26,.26,.26);
      F.lightAt?.(A,X+x(t),4.2,Z+z(t),0);
    }
    function rail(a,b){
      if(b-a<.28)return;
      const m=(a+b)/2,n=Math.ceil((b-a)/3);
      for(let j=0;j<=n;j++)post(a+(b-a)*j/n,j===0&&cuts.length>0||j%5===3);
      for(const y of [1,1.46])K.box("white",x(m),y,z(m),dx?b-a:.06,.06,dz?b-a:.06);
      K.solid(Math.min(x(a),x(b))-.06,Math.max(x(a),x(b))+.06,Math.min(z(a),z(b))-.06,Math.max(z(a),z(b))+.06,.4,1.5);
    }
    let at=2;
    for(const t of cuts.sort((a,b)=>a-b)){
      rail(at,t-1.24);at=t+1.24;
      // A contrasting timber sill and steel cleats flank each opening.
      K.box("plankB",x(t),.407,z(t),dx?2.4:.23,.025,dz?2.4:.23);
      for(const u of [t-1.04,t+1.04]){
        K.box("steel",x(u),.475,z(u),.085,.14,.085);
        K.box("steel",x(u),.55,z(u),dx?.28:.07,.05,dz?.28:.07);
      }
    }
    rail(at,len-.2);
  }
  F.harbour=function*(K,A,town,lay,tired){
    const P=C.airfieldParts,D=lay.def,x0=town.x,z0=town.z;
    const thing=(x,z,ry,y)=>{const set=(k,g)=>{g.rotateY(ry);g.translate(x,y,z);K.put(k,g);};return{
      put:set,
      box(k,a,b,c,w,h,d,yaw){const g=P.box(w,h,d);if(yaw)g.rotateY(yaw);g.translate(a,b,c);set(k,g);},
      cyl(k,a,b,c,r,h,seg,rx,rz){const g=P.round(r,r,h,seg);if(rx)g.rotateX(rx);if(rz)g.rotateZ(rz);g.translate(a,b,c);set(k,g);},
      ball(k,a,b,c,r){set(k,P.ball(r,8,6).translate(a,b,c));},
      ring(k,a,b,c,R,r,rx,ry2){const g=P.ring(R,r,7,12);if(ry2)g.rotateY(Math.PI/2);if(rx)g.rotateX(rx);g.translate(a,b,c);set(k,g);},
      beam(k,a,b,c,a1,b1,c1,t){const L=Math.hypot(a1-a,b1-b,c1-c),g=new THREE.BoxGeometry(t,t,L),q=new THREE.Object3D();q.position.set((a+a1)/2,(b+b1)/2,(c+c1)/2);q.lookAt(a1,b1,c1);q.updateMatrix();g.applyMatrix4(q.matrix);set(k,g);},
    };};
    // ---- the quay: a coping of dressed stone where the ground stops, its wall going down, bollards, ladders, tyres
    const rim=D.beach||D.port?[]:F.rim(lay).map(p=>[p[0]-x0,p[1]-z0]);
    let run=0;
    for(let i=0;i+1<rim.length;i++){
      if(tired()){yield;tired(true);}
      const [ax,az]=rim[i],[cx,cz]=rim[i+1],L=Math.hypot(cx-ax,cz-az),ry=Math.atan2(-(cz-az),cx-ax),mx=(ax+cx)/2,mz=(az+cz)/2,T=thing(mx,mz,ry,0);
      T.box("stone",0,.09,0,L+.05,.3,1.25);T.box("stoneB",0,-1.75,.5,L+.05,3.4,.35);K.plat(mx-L/2,mx+L/2,mz-.625,mz+.625,.24,ry);                       // (+z is the water: the street goes round it clockwise)
      run+=L;if(i%4===1){T.cyl("iron",0,.45,.1,.15,.5,12);T.cyl("iron",0,.7,.1,.22,.09,12);}
      if(i%6===3){for(const s of [-.2,.2])T.box("iron",s,-1.1,.72,.05,2.7,.05);for(let k=0;k<7;k++)T.box("iron",0,-.05-k*.36,.72,.4,.04,.04);}
      if(i%3===0)T.ring("tyre",.3,-.42,.78,.36,.13,0,0);
    }
    if(D.kerbs)yield* kerbs(K,lay,x0,z0,tired);
    // ---- out of the water for the winter: on blocks and shored up, the ladder still against her
    for(const [kind,x,z,ry,k] of D.hauled||[]){
      if(tired()){yield;tired(true);}
      const big=kind==="trawler",up=big?1.3:.71,T=thing(x,z,ry,up),G=thing(x,z,ry,0),[hw,hl]=BOATS[kind](T,k);
      if(big){
        for(const q of [-4.4,-1.6,1.3,3.9]){G.box("pile",0,.17,q,1.7,.34,.36);G.box("wood",0,.47,q,1.2,.28,.32);}
        for(const s of [-1,1])for(const q of [-3.4,-.4,2.4]){G.beam("pile",s*3.05,.03,q,s*1.72,1.72,q,.15);G.box("wood",s*3.05,.03,q,.5,.06,.3);}
        for(const s of [-.2,.2])G.beam("wood",3.1,.05,-2.2+s,2.2,2.55,-2.2+s,.06);for(let i=0;i<7;i++){const t=(i+.7)/7.6;G.box("wood",3.1-.9*t,.05+2.5*t,-2.2,.05,.04,.42);}
        G.box("wood",-3.9,.72,.4,.3,.05,2.2);for(const q of [-.5,1.3])for(const s of [-1,1])G.beam("wood",-3.9+s*.24,.02,q,-3.9,.7,q,.05);G.cyl("hullB",-3.9,.85,.1,.1,.2,10);G.cyl("steel",-3.9,.84,.5,.1,.18,10);G.cyl("steel",-3.4,.1,1.5,.13,.2,10);
        // (three boxes along her keel, not one round her: she lies at a slant and her corners are air)
        for(const q of [-4.2,0,4]){const a=x+q*Math.sin(ry),b=z+q*Math.cos(ry);K.solid(a-2.3,a+2.3,b-2.3,b+2.3,0,up+(q?1.4:3.2));}
      }else{
        for(const q of [-1.1,1]){G.box("wood",0,up-.3,q,1.3,.09,.09);for(const s of [-1,1])for(const e of [-1,1])G.beam("wood",s*.72,.02,q+e*.24,s*.5,up-.3,q,.06);}
        const c=Math.abs(Math.cos(ry)),s=Math.abs(Math.sin(ry)),X=hw*c+hl*s,Z=hw*s+hl*c;K.solid(x-X*.8,x+X*.8,z-Z*.8,z+Z*.8,0,up+.5);
      }
    }
    // ---- the piers: planks on piles, straight out, square to the world so a foot finds them
    const gaps=boardingPlan(town,D);
    for(const [i,q] of (D.piers||[]).entries()){
      const [px,pz,dx,dz,len,wide]=q;
      const clear=(s,t)=>gaps[i][s>0?1:0].every(u=>Math.abs(u-t)>1.42);
      const w=wide||3.2,top=.4,n=Math.round(len/.34),y0=SEA();
      for(let i=0;i<n;i++){if(tired()){yield;tired(true);}const t=(i+.5)*.34,j=H(px+i,pz,0xb1);K.box(j<.7?"plank":"plankB",px+dx*t,top-.03,pz+dz*t,dx?.31:w,.055,dz?.31:w,(j-.5)*.02);}
      for(const s of [-1,1]){K.box("joist",px+dx*len/2+(dz?s*(w/2-.25):0),top-.17,pz+dz*len/2+(dx?s*(w/2-.25):0),dx?len:.2,.22,dz?len:.2);
        for(let t=1.2;t<len;t+=4.4){if(tired()){yield;tired(true);}const x=px+dx*t+(dz?s*(w/2-.12):0),z=pz+dz*t+(dx?s*(w/2-.12):0),up=H(x,z,0xb2)<.5&&clear(s,t);K.cyl("pile",x,(up?1.15:.36)/2-2.6,z,.15,.17,(up?1.15:.36)+5.2,9);if(up)K.cyl("rope",x,1.0,z,.19,.19,.14,9);
          // what grows on it: weed to the tide's mark, mussels in lumps under it, a dark foot
          K.cyl("tideweed",x,-.5,z,.165,.2,.5,9);for(let j=0;j<4;j++){const h=H(x*7+j,z*5,0xc1),a=h*19;K.cyl("mussel",x+Math.sin(a)*.07,-.85-j*.32-h*.2,z+Math.cos(a)*.07,.15+.05*h,.17+.04*h,.3,7);}K.solid(x-.17,x+.17,z-.17,z+.17,top,up?1.2:top+.02);}}
      const xa=px+dx*-1,xb=px+dx*len,za=pz+dz*-1,zb=pz+dz*len;K.plat(Math.min(xa,xb)-(dx?0:w/2),Math.max(xa,xb)+(dx?0:w/2),Math.min(za,zb)-(dz?0:w/2),Math.max(za,zb)+(dz?0:w/2),top);
      K.box("joist",px+dx*-.7,.14,pz+dz*-.7,dx?1.1:w,.28,dz?1.1:w);
      for(const t of [len*.35,len*.8]){if(!clear(1,t))continue;K.box("fishbox",px+dx*t+(dz?w/2-.5:0),top+.17,pz+dz*t+(dx?w/2-.5:0),.75,.34,.5);}
      F.lightAt?.(A,x0+px+dx*(len-2),4.2,z0+pz+dz*(len-2),0);K.cyl("pile",px+dx*(len-1.2)+(dz?1.3:0),2.4,pz+dz*(len-1.2)+(dx?1.3:0),.07,.08,4.2,8);K.box("lampOn",px+dx*(len-1.2)+(dz?1.3:0),4.4,pz+dz*(len-1.2)+(dx?1.3:0),.28,.26,.28);
    }
    // a pleasure pier: a rail and a string of lamps down both sides
    for(const [i,q] of (D.piers||[]).entries())if(q[5]&&q[5]<20)for(const s of [-1,1]){
      if(tired()){yield;tired(true);}
      pierRail(K,A,x0,z0,q,s,gaps[i][s>0?1:0]);
    }
    for(const [kind,x,z,ry,k] of D.boats||[]){
      if(tired()){yield;tired(true);}
      const T=thing(x,z,ry,SEA()+.02),[hw,hl,h]=BOATS[kind](T,k),c=Math.abs(Math.cos(ry)),s=Math.abs(Math.sin(ry)),X=hw*c+hl*s,Z=hw*s+hl*c;K.solid(x-X,x+X,z-Z,z+Z,SEA()-.6,SEA()+h*(kind==="dory"?1:.45));
    }
  };
  F.harbourPaints=L=>({stone:L.conc(0x9a968b),kerbA:L.paint(0x8d8a81),kerbB:L.paint(0x77756e),stoneB:L.conc(0x6d6a62),iron:L.paint(0x26282b),pile:L.paint(0x4c4034),rope:L.paint(0xa3916c),tideweed:L.paint(0x3d4a22),mussel:L.paint(0x23262c),hullA:L.paint(0x27506a),hullB:L.paint(0x7d2f28),hullC:L.paint(0x2f5a47),deck:L.paint(0x7a6a55),wood:L.paint(0x7a5c3d),netA:L.paint(0x2c5a52),netB:L.paint(0x3c6b7a),float:L.paint(0xc95f22),fishbox:L.paint(0x3f7f93)});
  const BEAMS=[];
  F.lighthouse=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame)return;
    const L=O.mats(),K=new O.Frame(A.root,town.x+at.x,0,town.z+at.z,0),R=y=>3.1-1.05*y/21;
    K.cyl("rock",0,.5,0,4.4,5.2,1.2,18);for(let i=0;i<7;i++){const y=1+i*3;K.cyl(i%2?"red":"white",0,y+1.5,0,R(y+3),R(y),3,24);}
    for(let i=0;i<4;i++)K.box("dark",0,4.2+i*4.6,R(4.2+i*4.6)-.03,.5,.85,.14);
    K.cyl("dark",0,22.1,0,3.0,2.6,.26,24);for(let i=0;i<16;i++){const a=i/16*6.2832;K.rod("dark",Math.cos(a)*2.85,22.2,Math.sin(a)*2.85,Math.cos(a)*2.85,23.2,Math.sin(a)*2.85,.03,5);}K.cyl("dark",0,23.2,0,2.88,2.88,.05,24);
    K.cyl("lantern",0,23.6,0,1.35,1.35,2.5,12,0,0,true);for(let i=0;i<12;i++){const a=i/12*6.2832;K.rod("dark",Math.cos(a)*1.38,22.3,Math.sin(a)*1.38,Math.cos(a)*1.38,24.9,Math.sin(a)*1.38,.04,5);}K.cyl("lampOn",0,23.6,0,.42,.42,1.3,10);K.cyl("red",0,25.6,0,.12,1.75,1.5,16);K.cyl("dark",0,26.6,0,.05,.05,1.2,6);
    // the keeper's house beside it, open, and the covered way from it to the tower: the stair is reached from the house
    F.hut?.(K,{x:7.4,z:1.5,w:6,d:5,h:3.4,face:"z+",at:0,dw:1.1,dh:2.15,wall:"white",leaf:"wood",iron:"dark",floor:"wood",windows:[["front",-1.9,.9,1.3,2.3],["front",1.9,.9,1.3,2.3],["right",0,1.1,1.3,2.3]]});K.box("lampOn",7.4,3.1,1.5,.34,.1,.34);
    K.box("white",3.7,1.15,1.5,1.5,2.3,1.5);K.box("roof",3.7,2.36,1.5,1.5,.12,1.8);const g=new THREE.CylinderGeometry(.01,3.1,2,4,1);g.rotateY(Math.PI/4);g.scale(1.42,1,1.2);g.translate(7.4,4.4,1.5);K.put("roof",g);K.box("stoneB",9.73,4.75,-.33,.6,2.2,.6);
    K.solid(-3.2,3.2,-3.2,3.2,0,24);K.solid(2.9,4.45,.75,2.25,0,2.4);
    K.finish({rock:L.conc(0x6a665d),white:L.paint(0xd9d6cc),red:L.paint(0x9c3327),dark:L.paint(0x25272a),lantern:L.glass(),lampOn:L.glow(0xffe6b0,1.4),wood:L.paint(0x6b4f36),roof:L.paint(0x4a4e52),stoneB:L.conc(0x7a4638)},{lantern:false});
    F.lightAt?.(A,town.x+at.x+5,4.6,town.z+at.z+6,0);
    const b=new THREE.Group();b.position.set(town.x+at.x,23.6,town.z+at.z);b.name="lighthouse beam";b.userData.dynamic=true;b.visible=false;
    const mat=new THREE.MeshBasicMaterial({color:0xfff0cc,transparent:true,opacity:.0,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide,fog:false});
    for(const s of [0,Math.PI]){const c=new THREE.CylinderGeometry(9,.5,170,14,1,true);c.rotateX(Math.PI/2);c.translate(0,0,85);c.rotateY(s);const m=new THREE.Mesh(c,mat);m.frustumCulled=false;b.add(m);}
    A.root.add(b);BEAMS.push({b,mat,A});
  };
  C.onUpdate&&C.onUpdate(41.95,dt=>{
    const n=C.nightAmount||0;for(const q of BEAMS){const on=n>.15&&C.city?.arena===q.A;if(q.b.visible!==on)q.b.visible=on;if(on){q.b.rotation.y+=dt*.52;q.mat.opacity=.055*Math.min(1,n*1.3);}}
  });
  /* WHERE A BOAT OF YOURS LIES. There was no marina in this country, so one bought on the phone came
     to the world's middle: a yacht on the highway south of Juniper, paid for. Now: alongside a pier of
     Cape Harbor or Lantern Key, where one steps in off the planks; what is too long for a pier lies at
     anchor off the end of it. Asked once by city/marina.js (its registry, its rules), {x, z, heading, loa, beam}. */
  // Keep Cape Harbor and Lantern Key slot IDs stable across saves. Port
  // Dawn has extra fingers for tenders and cruisers so a full collection
  // does not put a paddleboard at a superyacht anchorage.
  const DAWN=[[3.35,1],[4.2,1],[4.5,2],[5.5,1.9],[12,4],[13.5,4.3],[14,4.2]];
  const SIZES=[[9,3.4],[9,3.4],[21,6.4]],BIG=[[52,10],[95,16],[165,26]];
  F.berths=()=>{
    const out=[],deep=(x,z,h,loa,beam)=>{const s=Math.sin(h),c=Math.cos(h);for(const t of [-.5,0,.5])if(F.coast(x+s*loa*t,z+c*loa*t)>-(beam/2+2))return false;return true;};
    for(const i of [4,5,16]){
      const L=F.layoutOf&&F.layoutOf(i),P=F.places[i];if(!L||!P)continue;const X=P[1],Z=P[2],D=L.def,piers=(D.piers||[]).filter(q=>!(q[5]>20)),name=()=>F.towns[i]&&F.towns[i].name||P[0],mine=[];
      const clear=(x,z,r,h,beam)=>!(D.moor||[]).some(b=>Math.hypot(b[0]-x,b[1]-z)<r+3.8)&&!(D.boats||[]).some(b=>Math.hypot(b[1]-x,b[2]-z)<r+(b[0]==="trawler"?8:3))&&!mine.some(b=>Math.hypot(b[0]-x,b[1]-z)<r+b[2])&&!(D.piers||[]).some(q=>[-1,-.5,0,.5,1].some(e=>{const px=x+Math.sin(h)*r*e,pz=z+Math.cos(h)*r*e,t=(px-q[0])*q[2]+(pz-q[1])*q[3],w=Math.abs((px-q[0])*q[3]-(pz-q[1])*q[2]);return t>-beam&&t<q[4]+beam/2+1&&w<(q[5]||3.2)/2+beam/2+.4;}));
      const put=(x,z,h,loa,beam,kind,label)=>{mine.push([x,z,loa/2]);out.push({id:"frontier-"+i+"-"+mine.length,x:X+x,z:Z+z,heading:h,loa,beam,kind,get label(){return label(name());}});};
      for(const [loa,beam] of (i===16?DAWN:SIZES))find:for(const q of piers)for(let t=q[4]-loa/2-2;t>q[4]*.3;t-=3)for(const s of [1,-1]){
        const o=(q[5]||3.2)/2+beam/2+.7,x=q[0]+q[2]*t+q[3]*s*o,z=q[1]+q[3]*t-q[2]*s*o,h=Math.atan2(q[2],q[3]);
        if(!deep(X+x,Z+z,h,loa,beam)||!clear(x,z,loa/2,h,beam))continue;put(x,z,h,loa,beam,"alongside",n=>"the pier of "+n);break find;}
      if(i===16)continue;
      // (at anchor: out along the longest pier, bow to the sea)
      const q=piers.slice().sort((a,b)=>b[4]-a[4])[0];if(q)for(const [loa,beam] of BIG)find2:for(let r=20+loa/2;r<700;r+=15)for(const s of [0,1,-1,2,-2]){
        const x=q[0]+q[2]*(q[4]+r)+q[3]*s*(beam+24),z=q[1]+q[3]*(q[4]+r)-q[2]*s*(beam+24),h=Math.atan2(q[2],q[3]);if(!deep(X+x,Z+z,h,loa,beam)||F.coast(X+x,Z+z)>-(beam+14)||!clear(x,z,loa/2+4,h,beam))continue;put(x,z,h,loa,beam,"anchorage",n=>"anchor off "+n);break find2;}
    }
    return out;
  };
})(window.CBZ);
