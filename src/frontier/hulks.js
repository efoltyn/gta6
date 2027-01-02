/* The buildings in a drawn town that nobody trades from: a slum's emptied tenements, a dock's shut warehouses, the walk-up
   blocks between the places with names, and the shops nobody opened (towns.js [DEAD, front, depth, kind]).

   Eli, Dec 23: "find all these fake buildings. There's a lot of completely fake buildings still in the Frontier game."
   These were the worst of them: sixty boxes of painted brick with a drawn door and one solid collider the size of the whole
   building, and eight shut shops with a plank wall laid over a real door. None could be entered.

   Now each is what it looks like: an ordinary shell from the one builder (cityMakeBuilding) with its own door, raised by the
   streamer as a "town lot" (the far copy a house has, city/metro.js BUILT, stands for it until it is real), and a plain inside
   from the fit-out that is already there:
        warehouse        "storage": rows of racks and cartons, a washroom
        block, tenement  "empty": bare floors on every floor, a stair
        shop             "empty": one floor, a counter's worth of nothing, its front one of the town's own
   They are lots like the crew houses (places.js): the lot is data from the start, the shell is made when one is near and
   freed behind him. Nothing is drawn twice, and nothing stands in a town that one cannot walk into.

     F.derelictPlan(lot)           pure: what a dead lot is { kind, storeys, fh, color, prog, opts }
     F.derelicts(A, town, lay)     every dead lot of the layout as a lot and a streamed job; returns how many
     F.hut(K, o)                   a one-room hut on a Frame K that one walks into (port gate, airstrip office, oil control hut,
                                   border booths, prison gatehouse, the auction's pay hut, the ticket hut): four walls and the
                                   door's gap under its lintel, a floor, the door thrown open, a desk, a stove. The caller keeps
                                   its roof and lamp. windows: [front|back|left|right, offset, width, sill, head] with offsets from the wall centre.
        o { x, z, w, d, h, face: "z-"|"z+"|"x-"|"x+" (the wall the door is in), at (the door's middle along it, from the hut's),
            dw, dh, y, wall (key of the walls), leaf (the door and the desk), iron (the stove), floor (key), inside: "office"|"bare" } */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F)return;
  const H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5;
  const BRICKS=[0x6a3f31,0x5a3a30,0x74503c,0x54423a,0x5e4a40],WARE=[0x5b3c31,0x6b5a4c,0x4f4642],LET=["To Let","Closed Down","Closed","To Let","Premises to Let"],BLOCK=[0x8a5c4a,0x9a7a62,0x7f6a5c,0x8d8577,0x754a3c,0xa08a70];
  F.derelictPlan=l=>{
    const h=k=>H(l.cx+k*1.7,l.cz-k*2.3,0xc1),kind=l.hulk,flats={stairs:true,retail:false,storefront:false,dress:{style:kind==="warehouse"?"brick":"walkup"}};
    if(kind==="warehouse")return{kind,storeys:2,fh:4.3,color:WARE[Math.floor(h(2)*3)],prog:"storage",opts:Object.assign({fh:4.3},flats)};
    if(kind==="block")return{kind,storeys:3+Math.floor(h(1)*3),fh:3.2,color:BLOCK[Math.floor(h(2)*6)],prog:"empty",opts:flats};
    if(kind==="tenement")return{kind,storeys:3+(h(1)<.45?1:0),fh:3.2,color:BRICKS[Math.floor(h(2)*5)],prog:"empty",opts:flats};
    // a shop: dealt with the open ones on its street (towns.js fronts())
    const f=l.front;return{kind:"shop",storeys:1,fh:f.fh,color:f.wall,prog:"empty",opts:Object.assign({reach:f.reach},f.opts),front:f};
  };
  // a finished thing of world/propkit.js laid into the frame's own painted mesh, in its own colours (mats: vc, plain white)
  // (only where it stands is this one's own: the colours are the model's, never written to. clone() copied them for every place, and handed the model's userData on)
  F.stood=m=>{const A=m.attributes,g=new window.THREE.BufferGeometry();for(const k of ["position","normal"])g.setAttribute(k,new window.THREE.BufferAttribute(A[k].array.slice(),3));g.setAttribute("color",new window.THREE.BufferAttribute(A.color.array,3));g.userData={...m.userData,tint:A.color.array,spent:true};return g;};      // (spent: these positions and normals are nobody else's)
  F.stand=(K,name,o,x,y,z,ry,rx)=>{const m=C.propModel&&C.propModel(name,o);if(!m)return;const g=F.stood(m);if(rx)g.rotateX(rx);if(ry)g.rotateY(ry);g.translate(x,y,z);K.put("vc",g);};
  // a wire fence, straight along x or z: capped posts, a rail along the top, the fabric in the frame's own "chain" (mats: F.chain())
  F.chain=()=>C.baseKit.chainMat();
  F.wireFence=(K,key,x0,z0,x1,z1,h)=>{
    const l=Math.hypot(x1-x0,z1-z0),n=Math.max(1,Math.round(l/3)),ax=Math.abs(x1-x0)>Math.abs(z1-z0),mx=(x0+x1)/2,mz=(z0+z1)/2,g=new window.THREE.PlaneGeometry(l,h-.12),u=g.attributes.uv;
    for(let i=0;i<=n;i++){const x=x0+(x1-x0)*i/n,z=z0+(z1-z0)*i/n,r=i%n?.032:.045;K.cyl(key,x,h/2,z,r,r,h,7);K.cyl(key,x,h+.03,z,.004,r+.012,.06,7);}
    K.cyl(key,mx,h-.03,mz,.022,.022,l,6,ax?0:Math.PI/2,ax?Math.PI/2:0);K.cyl(key,mx,.1,mz,.008,.008,l,4,ax?0:Math.PI/2,ax?Math.PI/2:0);
    for(let i=0;i<u.count;i++)u.setXY(i,u.getX(i)*l/.5,u.getY(i)*(h-.12)/.5);if(!ax)g.rotateY(Math.PI/2);g.translate(mx,(h+.04)/2,mz);K.put("chain",g);
    K.solid(Math.min(x0,x1)-.06,Math.max(x0,x1)+.06,Math.min(z0,z1)-.06,Math.max(z0,z1)+.06,0,h);
  };
  F.hut=(K,o)=>{
    const x=o.x,z=o.z,w=o.w,d=o.d,h=o.h,y=o.y||0,t=o.t||.22,dw=o.dw||1.1,dh=o.dh||2.2,at=o.at||0,face=o.face||"z-",X=face[0]==="x",L=X?d:w,D=X?w:d,wall=o.wall,leaf=o.leaf||wall,iron=o.iron||leaf,floor=o.floor||wall;
    // (a, b): a along the door's wall, b in from it; the same boxes whichever way the door looks
    const wx=(a,b)=>face==="z-"?x+a:face==="z+"?x+a:face==="x-"?x-D/2+b:x+D/2-b,wz=(a,b)=>face==="z-"?z-D/2+b:face==="z+"?z+D/2-b:z+a;
    const box=(k,a0,a1,b0,b1,y0,y1)=>{const cx=wx((a0+a1)/2,(b0+b1)/2),cz=wz((a0+a1)/2,(b0+b1)/2),la=a1-a0,lb=b1-b0;K.box(k,cx,y+(y0+y1)/2,cz,X?lb:la,y1-y0,X?la:lb);},
      sol=(a0,a1,b0,b1,y0,y1)=>{const p=wx(a0,b0),q=wx(a1,b1),r=wz(a0,b0),s=wz(a1,b1);K.solid(Math.min(p,q),Math.max(p,q),Math.min(r,s),Math.max(r,s),y+y0,y+y1);},
      part=(a0,a1,b0,b1,y0,y1)=>{box(wall,a0,a1,b0,b1,y0,y1);sol(a0,a1,b0,b1,y0,y1===h?h+.2:y1);};
    // Split both the mesh and the solids at the same jambs. An open window
    // has a real reveal and a projecting sill, never an opaque painted pane.
    function panel(name,side,edge){
      const half=side?D/2:L/2-t, cuts=[];
      if(name==="front")cuts.push([at-dw/2,at+dw/2,0,dh]);
      for(const [where,mid,width,sill,head] of o.windows||[])if(where===name)
        cuts.push([mid-width/2,mid+width/2,sill,head]);
      const span=(draw,a,b,lo,hi,pad=0)=>{
        if(b<=a||hi<=lo)return;
        if(side)draw(edge-pad,edge+t+pad,D/2+a,D/2+b,lo,hi);
        else draw(a,b,edge-pad,edge+t+pad,lo,hi);
      };
      const trim=(...q)=>box(iron,...q);
      let from=-half;
      for(const [a,b,lo,hi] of cuts.sort((a,b)=>a[0]-b[0])){
        span(part,from,a,0,h); span(part,a,b,0,lo); span(part,a,b,hi,h);
        if(lo>0){
          span(trim,a-.06,b+.06,lo-.06,lo,.07);
          // Reinforce wide service windows at the header. The former
          // centre bar crossed the open passage, directly in line with
          // the door of the shallow border booths.
          const wide=b-a>1.6;
          span(trim,a-.05,b+.05,hi,hi+(wide ? .12 : .05),wide ? .05 : .022);
          for(const x of [a-.045,b])span(trim,x,x+.045,lo,hi,.022);
        }
        from=b;
      }
      span(part,from,half,0,h);
    }
    panel("left",true,-L/2); panel("right",true,L/2-t);
    panel("back",false,D-t); panel("front",false,0);
    const f=[wx(-L/2+t,0),wx(L/2-t,D),wz(-L/2+t,0),wz(L/2-t,D)];box(floor,-L/2+t,L/2-t,0,D,0,.1);
    K.plat(Math.min(f[0],f[1]),Math.max(f[0],f[1]),Math.min(f[2],f[3]),Math.max(f[2],f[3]),y+.1);
    box(leaf,at-dw/2+.02,at-dw/2+.07,t,t+dw-.1,.1,dh);                                                       // (the door, thrown back against the jamb)
    if(o.inside!=="bare"){
      // In shallow border and ticket booths the desk blocked the
      // approach to the service window. Run the worktop along the
      // side wall instead, ending before the corner stove.
      const compact=D<3&&(o.windows||[]).some(w=>w[0]==="back");
      const n=Math.min(2.4,L-t*2-1.4);
      const desk=compact?[L/2-t-.5,L/2-t,t+.04,D-t-.8]:[-n/2,n/2,D-t-.8,D-t-.1];
      box(leaf,...desk,.1,.85);sol(...desk,.1,.85);
      const sa=L/2-t-.45,sb=D-t-.45;box(iron,sa-.25,sa+.25,sb-.25,sb+.25,.1,1.0);sol(sa-.25,sa+.25,sb-.25,sb+.25,0,1.0);           // the stove in the corner
      K.cyl(iron,wx(sa,sb),y+1.0+(h-1.0)/2+.1,wz(sa,sb),.06,.06,h-1.0+.2,6);
    }
  };
  F.derelicts=(A,town,lay)=>{
    let n=0;
    for(const l of lay.dead){
      const p=F.derelictPlan(l),w=p.front?p.front.w:l.w-1,d=p.front?p.front.d:l.d-1,dn=l.door.nx,dz=l.door.nz;
      // the lot as a record, like a crew house: what far systems and the far copy read before the shell stands
      const bd={name:{warehouse:"Warehouse",block:"Walk-up block",tenement:"Tenement",shop:"Empty shop"}[p.kind],sign:p.color,w,d,side:l.doorSide,storeys:p.storeys,shop:false,derelict:true,
        door:{x:l.door.x+dn*1.6,z:l.door.z+dz*1.6,nx:dn,nz:dz},
        far:{storeys:p.storeys,color:C.cityGradeHex?C.cityGradeHex(p.color):p.color,facade:"office",masonry:true,isHouse:false,roof:p.front?p.front.roof:"flat",style:null,fh:p.fh}};
      const lot={cx:l.cx,cz:l.cz,w:l.w,d:l.d,kind:"vacant",district:"frontier"+town.id,town:town.name,grid:false,building:bd};
      l.lot=lot;A.lots.push(lot);n++;
      const raise=()=>{
        const keys=Object.keys(bd).filter(k=>!bd._own||bd._own.includes(k)),b=C.cityMakeBuilding(A.root,l.cx,l.cz,w,d,p.storeys,p.color,l.doorSide,p.opts);
        if(!b)return;
        if(!bd._own)Object.defineProperty(bd,"_own",{value:keys});
        const keep={};for(const k of bd._own)keep[k]=bd[k];
        Object.assign(bd,b,keep);
        if(p.front&&C.cityShopFront)C.cityShopFront(b,l.doorSide,w,d,p.color,LET[Math.floor(H(l.cx,l.cz,0xd7)*LET.length)],"empty");      // (its board is there, and says so)
        C.fitoutDeclareBuilding?.(b,p.prog,{door:b.localDoor});
      };
      const rect={minX:l.cx-l.w/2-6,maxX:l.cx+l.w/2+6,minZ:l.cz-l.d/2-6,maxZ:l.cz+l.d/2+6},name="town lot "+town.name+" derelict "+n;
      if(C.sliceAt)C.sliceAt(rect,raise,{name});else raise();
    }
    return n;
  };
})(window.CBZ);
