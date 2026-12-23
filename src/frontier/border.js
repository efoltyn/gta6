/* Salt Flats' border: a fence of sheet steel across the desert and one way through it.

     F.borderPost(A, town, at)   at {x, z, half}: the line runs north and south
         through at.x for `half` metres each way; the road crosses it at at.z.

   The arms lift for a car that slows down in front of them and for you, unless
   the police are after you: then they stay down, and a car that means to go
   through them will have to.                                                   */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,GATES=[];
  function board(text,w,h,bg,fg,px){
    const W=px||1024,c=document.createElement("canvas");c.width=W;c.height=Math.max(48,Math.round(W*h/w));const x=c.getContext("2d");x.fillStyle=bg;x.fillRect(0,0,c.width,c.height);x.fillStyle=fg;x.textAlign="center";x.textBaseline="middle";x.font="800 "+Math.round(c.height*.58)+"px 'Arial Narrow', Arial, sans-serif";x.fillText(text,W/2,c.height*.53,W*.957);
    const t=new THREE.CanvasTexture(c);if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;return new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshLambertMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.35}));
  }
  // a word on a board, hung at a place: F.board(A, text, wide, high, x, y, z, yaw, background, letters)
  F.board=(A,text,w,h,x,y,z,ry,bg,fg)=>{const m=board(text,w,h,bg||"#e4dfd0",fg||"#22262a",512);m.position.set(x,y,z);m.rotation.y=ry||0;m.name="board";m.userData.drawDist=Math.max(90,Math.min(1400,h*560));A.root.add(m);      /* (a line of letters is there while it is a pixel high) */return m;};
  F.borderPost=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+(at.z||0),L=O.mats(),K=new O.Frame(A.root,X,0,Z,0);
    // ---- the fence, stepping with the ground: rusted sheets between posts, a coil of wire along the top
    for(const s of [-1,1]){
      for(let d=15;d<at.half;d+=6){
        const z=s*(d+3),y=Math.min(F.height(X,Z+s*d),F.height(X,Z+s*(d+6)),F.height(X,Z+z))-.4,h=4.4+.25*(H(X,Z+z,0xd1)-.5),top=y+h;
        K.box(H(z,X,0xd2)<.6?"sheetA":"sheetB",0,y+h/2,z,.09,h,5.96);K.box("post",-.12,y+h/2+.2,s*d,.2,h+.5,.2);K.box("post",-.1,y+h*.55,z,.08,.12,5.9);
        for(let k=0;k<4;k++)K.box("wire",(k%2-.5)*.34,top+.22+(k>1?.24:0),z,.025,.025,6.05);for(let k=0;k<5;k++){K.box("wire",0,top+.33,z-2.6+k*1.3,.5,.025,.025,.7,0,.6);K.box("wire",0,top+.33,z-2.2+k*1.3,.5,.025,.025,-.7,0,-.6);}
        K.solid(-.25,.25,z-3.05,z+3.05,y,top+.4);
      }
      // watchtowers, a lamp on each
      for(const d of [36,190,350]){
        if(d>at.half-20)continue;const z=s*d,y=Math.max(0,F.height(X-7,Z+z)),px=-7;
        for(const a of [-1,1])for(const b of [-1,1]){K.bar("post",px+a*1.7,y-.5,z+b*1.7,px+a*1.25,y+7,z+b*1.25,.22,.22);}for(const q of [2.4,4.8])for(const b of [-1,1]){K.box("post",px,y+q,z+b*1.5,3.1,.1,.1);K.box("post",px+b*1.5,y+q,z,.1,.1,3.1);}
        K.box("deckB",px,y+7.05,z,3.6,.16,3.6);for(const b of [-1,1]){K.box("wallB",px,y+7.7,z+b*1.7,3.5,1.2,.1);K.box("wallB",px+b*1.7,y+7.7,z,.1,1.2,3.5);for(const a of [-1,1])K.box("post",px+a*1.65,y+8.8,z+b*1.65,.12,1.1,.12);}
        K.box("roofB",px,y+9.45,z,4.2,.16,4.2);for(let k=0;k<17;k++)K.box("post",px+2,y+.4+k*.4,z+.9,.05,.05,.5);for(const q of [.65,1.15])K.box("post",px+2,y+3.55,z+q,.06,7.1,.06);for(const q of [.5,3.6,6.8])K.box("post",px+1.75,y+q,z+.9,.55,.06,.5);K.box("lampB",px+1.9,y+9.2,z,.24,.3,.5);K.solid(px-1.9,px+1.9,z-1.9,z+1.9,y,y+7);F.lightAt?.(A,X+px+3,6,Z+z,0);
      }
      // ---- the station's own side of the road: a booth, its arm's housing, blocks, a searching bench, a flag
      K.box("wallB",-1.2,1.35,s*13.6,3.2,2.7,2.2);K.box("glassB",-1.2,1.75,s*12.47,2.4,.95,.04);K.box("roofB",-1.2,2.78,s*13.4,3.8,.16,3);K.box("dark",-1.2,1.1,s*14.72,.95,2.1,.05);K.box("lampB",-1.2,2.67,s*12.3,1.6,.08,.16);K.solid(-2.9,.5,s*13.6-1.15,s*13.6+1.15,0,2.8);
      K.box("yellow",2.6,.6,s*12.1,.6,1.2,.6);K.solid(2.3,2.9,s*12.1-.3,s*12.1+.3,0,1.2);
      for(let k=0;k<5;k++){const x=-9-k*3.4;K.box(k%2?"whiteB":"redB",x,.42,s*12.6,2,.84,.5);K.solid(x-1,x+1,s*12.6-.25,s*12.6+.25,0,.85);}
      K.box("steelB",-9,.92,s*17.5,4.6,.08,1.3);for(const a of [-2,2])for(const b of [-.5,.5])K.box("post",-9+a,.45,s*17.5+b,.07,.9,.07);K.solid(-11.3,-6.7,s*17.5-.65,s*17.5+.65,0,.95);
      K.cyl("whiteB",5,5,s*17,.07,.09,10,8);const f=s>0?["redB","whiteB","greenB"]:["blueB","whiteB","yellow"];f.forEach((c,k)=>K.box(c,5+1.5,9.4-k*.55,s*17,2.9,.54,.04));K.solid(4.8,5.2,s*17-.2,s*17+.2,0,3);
      // the canopy's legs
      for(const x of [-6,6]){K.box("steelB",x,2.95,s*15.6,.5,5.9,.5);K.solid(x-.25,x+.25,s*15.6-.25,s*15.6+.25,0,5.8);}
    }
    // ---- the canopy over all four lanes, its name both ways, tubes under it
    K.box("roofB",0,6.1,0,15,.5,33);for(const x of [-7.55,7.55])K.box("yellow",x,6.1,0,.12,.9,33.2);for(let z=-14;z<=14;z+=4)K.box("lampB",0,5.8,z,9,.06,.22);
    for(const z of [-9,-3,3,9])K.box("steelB",0,5.75,z,14.6,.22,.16);for(const x of [-7.6,7.6])for(const z of [-6.5,-2.2,2.2,6.5])K.box("steelB",x,7.1,z,.14,2,.12);        // (what the two boards stand on)
    F.finishPaint(K,{sheetA:L.paint(0x6b4a38),sheetB:L.paint(0x7c6a58),post:L.paint(0x3c3632),wire:L.paint(0x8f9294),deckB:L.paint(0x5b5147),wallB:L.paint(0x9a917d),roofB:L.paint(0x4a4e50),glassB:L.paint(0x22303a),dark:L.paint(0x1c1d1f),lampB:L.glow(0xfff0cf,1),yellow:L.paint(0xb98a24),whiteB:L.paint(0xcfccc2),redB:L.paint(0x97302a),greenB:L.paint(0x2f6a44),blueB:L.paint(0x2c4a7a),steelB:L.paint(0x6a7074)},{wire:false,lampB:false});
    if(typeof document!=="undefined")for(const s of [-1,1]){const b=board(s<0?"SALT FLATS CROSSING":"WELCOME TO FRONTIER",15,1.5,"#20343f","#f2ead2");b.position.set(X+s*7.72,7.35,Z);b.rotation.y=s*Math.PI/2;b.name="border sign";A.root.add(b);}
    for(const z of [-7,7])F.lightAt?.(A,X,5.4,Z+z,0);
    // ---- the arms: one from each side, meeting in the middle
    const arms=[],geo=new THREE.BoxGeometry(11.2,.16,.12);geo.translate(5.6,0,0);
    const stripe=new Float32Array(geo.attributes.position.count*3).fill(1);geo.setAttribute("color",new THREE.BufferAttribute(stripe,3));
    for(const s of [-1,1]){
      const g=new THREE.Group();g.position.set(X+2.6,1.12,Z+s*11.9);g.rotation.y=s*Math.PI/2;
      for(let k=0;k<8;k++){const m=new THREE.Mesh(new THREE.BoxGeometry(1.4,.17,.1),k%2?L.paint(0xcfccc2):L.paint(0xa52f27));m.position.x=.7+k*1.4;m.castShadow=true;g.add(m);}
      const w=new THREE.Mesh(new THREE.BoxGeometry(1.1,.4,.3),L.paint(0x3a3d3f));w.position.x=-.6;g.add(w);g.name="border arm";g.userData.dynamic=true;A.root.add(g);
      const col={minX:X+2.45,maxX:X+2.75,minZ:s<0?Z-11.9:Z,maxZ:s<0?Z:Z+11.9,y0:.7,y1:1.4};C.colliders.push(col);arms.push({g,s,col,a:0,want:0});
    }
    C.markCollidersDirty?.();GATES.push({A,X,Z,arms,t:0});
  };
  C.onUpdate&&C.onUpdate(41.97,dt=>{
    if(C.game.mode!=="city")return;const you=C.player,p=you&&you.pos;if(!p)return;
    for(const g of GATES){
      if(C.city?.arena!==g.A||Math.abs(p.x-g.X)+Math.abs(p.z-g.Z)>320)continue;
      if((g.t-=dt)<=0){
        g.t=.3;const hot=(C.game.wanted||0)>0;let need=0;
        if(!hot&&Math.abs(p.x-g.X-2.6)<17&&Math.abs(p.z-g.Z)<15)need=1;
        // (traffic is let through as well: it is on its way somewhere. Not while they are looking for you.)
        else if(!hot)for(const c of C.cityCars||[])if(c&&c.pos&&!c.dead&&Math.abs(c.pos.x-g.X-2.6)<24&&Math.abs(c.pos.z-g.Z)<13&&Math.abs(c.v||0)>.5){need=1;break;}
        if(need&&F.borderHold&&F.borderHold(g))need=0;                      // (somebody is being asked what he has in the back: desert_road.js)
        for(const a of g.arms)a.want=need;
      }
      for(const a of g.arms){
        const was=a.a;a.a+=Math.max(-dt*.75,Math.min(dt*1.1,a.want-a.a));if(a.a===was)continue;
        a.g.rotation.z=a.a*1.38;const shut=a.a<.45,y1=shut?1.4:-1;if(a.col.y1!==y1){a.col.y0=shut?.7:-2;a.col.y1=y1;C.markCollidersDirty?.();}
      }
    }
  });
  F.borderGates=()=>GATES;
})(window.CBZ);
