/* THE BORDER POSTS. Where a road goes from one country into another (lands.js F.lands.cross) there is a canopy over it, a booth
   on either side, an arm across each half, the two flags, the name of what one comes into, and a man of each country's own police.

     F.borderStands(A)           all of them (world.js calls it once). One set of geometry for all: a post costs two draws where it
                                 is seen, and nothing has to be built when one comes near
     F.borderPost(A, town, at)   Salt Flats' own, {x, z, half}: the same post, and a fence of sheet steel across the desert for
                                 `half` metres each way
     F.borderGates()             [{ X, Z, dx, dz, a, b, arms, men }]

   THE ARMS LIFT for a car that slows down in front of them and for you. Not while the police are after you, not when the two are at
   war, and where the two cannot stand each other whoever wants to cross pays. A car that comes fast enough takes the arm with it.  */
(function(C){
  "use strict";
  const F=C&&C.frontier;
  if(!F||!window.THREE)return;
  const THREE=window.THREE,H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,POSTS=[],g=C.game||{},hyp=Math.hypot,abs=Math.abs,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}};
  // The coordinates callers pass are the printed face. Give each plate a
  // back reaching its support without copying the words onto the edges.
  function plate(w,h,d){
    const g=new THREE.BoxGeometry(w,h,d).translate(0,0,-d/2),{uv,normal}=g.attributes;
    for(let i=0;i<uv.count;i++)if(normal.getZ(i)<.5)uv.setXY(i,.01,.01);
    return g;
  }
  function board(text,w,h,bg,fg,px){
    const W=px||1024,H0=Math.max(48,Math.round(W*h/w));      // (painted when it is first seen: core/texfree.js)
    const t=C.lazyCanvasTexture(W,H0,x=>{x.fillStyle=bg;x.fillRect(0,0,W,H0);x.fillStyle=fg;x.textAlign="center";x.textBaseline="middle";x.font="800 "+Math.round(H0*.58)+"px 'Arial Narrow', Arial, sans-serif";x.fillText(text,W/2,H0*.53,W*.957);},{name:"board"});if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;return new THREE.Mesh(plate(w,h,.045),new THREE.MeshLambertMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.35}));
  }
  // a word on a board, hung at a place: F.board(A, text, wide, high, x, y, z, yaw, background, letters)
  F.board=(A,text,w,h,x,y,z,ry,bg,fg)=>{const m=board(text,w,h,bg||"#e4dfd0",fg||"#22262a",512);m.position.set(x,y,z);m.rotation.y=ry||0;m.name="board";m.userData.drawDist=Math.max(90,Math.min(1400,h*560));A.root.add(m);      /* (a line of letters is there while it is a pixel high) */return m;};

  // ================================================================ one post, x along the road, z across it
  const GX=9.2;                                                                               // (the arms stand clear of the roof: a raised one went through it)
  F.barrierOffset=GX;
  let KIT=null;
  function kit(A){
    if(KIT)return KIT;const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return null;
    const L=O.mats(),K=new O.Frame(A.root,0,0,0,0),SOL=[],FLOOR=[];K.solid=(...v)=>{SOL.push(v);return{};};K.plat=(...v)=>{FLOOR.push(v);return{};};      /* (drawn once at nought: each post stands on its own) */
    for(const s of [-1,1]){
      F.hut(K,{x:-1.2,z:s*13.6,w:3.2,d:2.2,h:2.7,face:s>0?"z+":"z-",at:0,dw:.95,dh:2.1,wall:"wallB",leaf:"post",iron:"post",floor:"post",windows:[["back",0,2.4,1.275,2.225]]});K.box("roofB",-1.2,2.78,s*13.4,3.8,.16,3);K.box("lampB",-1.2,2.67,s*12.3,1.6,.08,.16);
      K.box("yellow",GX,.6,s*12.1,.6,1.2,.6);K.solid(GX-.3,GX+.3,s*12.1-.3,s*12.1+.3,0,1.2);
      for(let k=0;k<4;k++){const x=-s*(s<0?13:9)-s*k*3.4;K.box(k%2?"whiteB":"redB",x,.42,s*12.6,2,.84,.5);K.solid(x-1,x+1,s*12.6-.25,s*12.6+.25,0,.85);}
      K.box("steelB",-9,.92,s*17.5,4.6,.08,1.3);for(const a of [-2,2])for(const b of [-.5,.5])K.box("post",-9+a,.45,s*17.5+b,.07,.9,.07);K.solid(-11.3,-6.7,s*17.5-.65,s*17.5+.65,0,.95);
      // the canopy's legs
      for(const x of [-6,6]){K.box("steelB",x,2.95,s*15.6,.5,5.9,.5);K.solid(x-.25,x+.25,s*15.6-.25,s*15.6+.25,0,5.8);}
    }
    // the canopy over all four lanes, tubes under it, what the two boards stand on
    K.box("roofB",0,6.1,0,15,.5,33);for(const x of [-7.55,7.55])K.box("yellow",x,6.1,0,.12,.9,33.2);for(let z=-14;z<=14;z+=4)K.box("lampB",0,5.8,z,9,.06,.22);
    for(const z of [-9,-3,3,9])K.box("steelB",0,5.75,z,14.6,.22,.16);for(const x of [-7.6,7.6])for(const z of [-6.5,-2.2,2.2,6.5])K.box("steelB",x,7.1,z,.14,2,.12);
    const parts=K=>{const grp=F.finishPaint(K,PAINTS(L),{lampB:false}),out=grp.children.filter(m=>m.geometry).map(m=>({geo:m.geometry,mat:m.material,cast:m.castShadow}));A.root.remove(grp);return out;};
    const K2=new O.Frame(A.root,0,0,0,0);for(let k=0;k<8;k++)K2.box(k%2?"whiteB":"redB",.7+k*1.4,0,0,1.4,.17,.1);K2.box("post",-.6,0,0,1.1,.4,.3);
    return KIT={parts:parts(K),arm:parts(K2)[0],SOL,FLOOR};
  }
  const PAINTS=L=>({dark:L.paint(0x1c1d1f),post:L.paint(0x3c3632),wallB:L.paint(0x9a917d),roofB:L.paint(0x4a4e50),glassB:L.paint(0x22303a),lampB:L.glow(0xfff0cf,1),yellow:L.paint(0xb98a24),whiteB:L.paint(0xcfccc2),redB:L.paint(0x97302a),steelB:L.paint(0x6a7074)});
  /* EVERY COUNTRY'S NAME ON ONE PICTURE, seventeen strips of it, and one plate a name. */
  let SIGN=null;
  function sign(i){
    const L=F.lands,W=1024,HH=1024,R=56,key=()=>Array.from({length:L.n},(_,k)=>L.name(k)).join("|");
    if(!SIGN){
      const t=C.lazyCanvasTexture(W,HH/2,x=>{x.fillStyle="#20343f";x.fillRect(0,0,W,HH/2);x.fillStyle="#f2ead2";x.textAlign="center";x.textBaseline="middle";for(let n=0;n<L.n;n++){x.font="800 33px 'Arial Narrow', Arial, sans-serif";x.fillText(L.name(n).toUpperCase(),(n%2+.5)*W/2,(Math.floor(n/2)+.5)*R+1,W/2-34);}},{name:"border signs"});if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;
      SIGN={t,key:"",plates:[],mat:new THREE.MeshLambertMaterial({map:t,emissive:0xffffff,emissiveMap:t,emissiveIntensity:.35}),
        paint(){const k=key();if(k===this.key)return;this.key=k;t._cbzRelease();t.needsUpdate=true;}};
    }
    SIGN.paint();if(SIGN.plates[i])return SIGN.plates[i];
    const g=plate(13.6,1.5,.07),u=g.attributes.uv,r=Math.floor(i/2);for(let k=0;k<u.count;k++)u.setXY(k,(i%2+u.getX(k))/2,1-(r+1-u.getY(k))*R/(HH/2));return SIGN.plates[i]=g;
  }
  function post(A,X,Z,dx,dz,a,b){
    const T=kit(A);if(!T||!F.lands)return null;const ry=dx?0:-Math.PI/2,K=new C.outskirts.Frame(A.root,X,0,Z,ry),grp=new THREE.Group(),P={A,X,Z,dx,dz,a,b,arms:[],men:[null,null],wait:[0,0],t:0,paid:0,word:0};
    grp.name="border post";grp.position.set(X,0,Z);grp.rotation.y=ry;
    const add=(geo,mat,cast)=>{const m=new THREE.Mesh(geo,mat);m.castShadow=!!cast;m.receiveShadow=true;m.matrixAutoUpdate=false;grp.add(m);return m;};
    for(const q of T.parts)add(q.geo,q.mat,q.cast);for(const v of T.SOL)K.solid(...v);for(const v of T.FLOOR)K.plat(...v);
    // what one comes into, over the road
    for(const s of [-1,1]){const m=add(sign(s<0?b:a),SIGN.mat);m.name="border sign";m.position.set(s*7.72,7.342,0);m.rotation.y=s*Math.PI/2;m.updateMatrix();}
    A.root.add(grp);grp.updateMatrixWorld(true);
    for(const s of [-1,1]){const w=K.w(s*10,s*17);if(C.flags&&C.flags.pole)C.flags.pole(A.root,{x:w[0],y:0,z:w[1],height:10,base:true,finial:"ball",id:F.lands.id(s<0?a:b)});K.solid(s*10-.2,s*10+.2,s*17-.2,s*17+.2,0,3);}
    for(const z of [-7,7]){const w=K.w(0,z);F.lightAt?.(A,w[0],5.4,w[1],0);}
    // the arms: one from each side, meeting in the middle
    for(const s of [-1,1]){
      const m=new THREE.Mesh(T.arm.geo,T.arm.mat),w=K.w(GX,s*11.9);m.position.set(w[0],1.12,w[1]);m.rotation.order="YXZ";m.rotation.y=ry+s*Math.PI/2;m.castShadow=true;m.name="border arm";m.userData.dynamic=true;m.userData.drawDist=700;A.root.add(m);
      P.arms.push({g:m,s,y0:m.rotation.y,col:K.solid(GX-.15,GX+.15,s<0?-11.9:0,s<0?0:11.9,.7,1.4),a:0,want:0,broke:0});
    }
    C.standsTogether?.(A.root,"border crossing",[grp,...P.arms.map(a=>a.g)]);C.markCollidersDirty?.();POSTS.push(P);return P;
  }
  F.borderStands=C.steps(function*(A){for(const q of F.lands?F.lands.cross:[]){post(A,q.x,q.z,q.dx,q.dz,q.a,q.b);yield;}});

  const SHEET=["sheetA","sheetB","sheetC","sheetE"],RUST={sheetA:0x6b4a38,sheetB:0x7c6a58,sheetC:0x5d4436,sheetE:0x6f665c},k9=d=>(d-15)%36===0;
  F.borderPost=(A,town,at)=>{
    const O=C.outskirts;if(!O?.Frame||!F.finishPaint)return;
    const X=town.x+at.x,Z=town.z+(at.z||0),L=O.mats(),K=new O.Frame(A.root,X,0,Z,0);
    // ---- the fence, stepping with the ground: rusted sheets between posts, a coil of wire along the top
    for(const s of [-1,1]){
      for(let d=15;d<at.half;d+=6){
        const z=s*(d+3),y=Math.min(F.height(X,Z+s*d),F.height(X,Z+s*(d+6)),F.height(X,Z+z))-.4,h=4.4+.25*(H(X,Z+z,0xd1)-.5),top=y+h;
        // (five sheets to a length, one lapped over the next, each rusted its own way; the folds pressed into them)
        const nS=C.deviceClass==="phone"?2:5,wS=6/nS;for(let k=0;k<nS;k++){const u=z-3+(k+.5)*wS,r=H(u,X,0xd2),e=h+.16*(H(u,X,0xd3)-.5);K.box(SHEET[Math.floor(r*3.99)],k%2*.022,y+e/2,u,.05,e,wS+.04);if(C.deviceClass!=="phone")for(let q=0;q<3;q++)K.box(SHEET[Math.floor(r*3.99)]+"D",k%2*.022,y+e/2,u-.4+q*.4,.09,e-.06,.09);}
        K.box("post",-.12,y+h/2+.2,s*d,.2,h+.5,.2);for(const q of [.14,.86])K.box("post",-.1,y+h*q,z,.08,.12,5.9);if(k9(d))K.box("whiteB",.075,y+h*.52,z,.02,.6,.9),K.box("redB",.09,y+h*.52+.2,z,.012,.12,.8);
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
    }
    const RM={};for(const k in RUST){RM[k]=L.paint(RUST[k]);RM[k+"D"]=L.paint((RUST[k]&0xfefefe)-((RUST[k]>>3)&0x1f1f1f));}
    F.finishPaint(K,{...RM,post:L.paint(0x3c3632),wire:L.paint(0x8f9294),deckB:L.paint(0x5b5147),wallB:L.paint(0x9a917d),roofB:L.paint(0x4a4e50),glassB:L.paint(0x22303a),dark:L.paint(0x1c1d1f),lampB:L.glow(0xfff0cf,1),yellow:L.paint(0xb98a24),whiteB:L.paint(0xcfccc2),redB:L.paint(0x97302a),greenB:L.paint(0x2f6a44),blueB:L.paint(0x2c4a7a),steelB:L.paint(0x6a7074)},{wire:false,lampB:false});
    for(let k=POSTS.length-1;k>=0;k--)if(POSTS[k].A===A&&POSTS[k].fence)POSTS.splice(k,1);                        // (the parcel can be raised again)
    const P=post(A,X,Z,1,0,town.id==null?1:town.id,F.lands?F.lands.KESH:1);if(P)P.fence=true;
  };

  // ================================================================ who may pass
  const war=(a,b)=>{const L=F.lands,p=L.id(L.head(a)),q=L.id(L.head(b));return p!==q&&safe(()=>C.polwar.allWars().some(w=>w&&w.sides&&w.sides.includes(p)&&w.sides.includes(q)),false);};
  F.atWar=war;
  const local=(P,p)=>[(p.x-P.X)*P.dx+(p.z-P.Z)*P.dz,(p.z-P.Z)*P.dx-(p.x-P.X)*P.dz];
  function inspect(P,approach){
    const a=approach<0?P.a:P.b,b=approach<0?P.b:P.a;
    if(C.travelCheck){
      const q=C.travelCheck({from:a,to:b,stage:"post",ticket:P.receipt});
      if((g.wanted||0)>0)return {...q,ok:false,alert:true,msg:"The police are looking for you."};
      return q;
    }
    const closed=war(a,b);
    return {ok:!closed,fee:0,msg:closed?"The road's closed.":""};
  }
  // Cache the side of approach until the traveller clears the arm. Flipping
  // direction under the barrier used to drop it across a car's rear seat.
  function arrive(P,u,v,here){
    const side=u<GX?-1:1;
    if(!here){
      if(abs(u-GX)>29||abs(v)>19){
        P.side=0;P.receipt=null;P.crossed=false;P.word=0;P.check=null;
      }
      return "";
    }
    if(!P.side){P.side=side;P.receipt={};}
    if(P.crossed)return "";
    const q=P.check=inspect(P,P.side);
    if(side!==P.side&&abs(u-GX)>1&&!P.crossed){
      P.crossed=true;
      if(q.ok&&!q.fee)C.travelCheck?.({from:q.from,to:q.to,stage:"road",ticket:P.receipt});
      else if(P.men.some(m=>m&&!m.dead&&!m.culled)){
        // what his men do about it is the ruler's order (borderwatch.js): nothing, turned round, the cuffs, or one shout and then fire
        const to=side<0?P.a:P.b,from=side<0?P.b:P.a,l=F.watch?F.watch.level(to,from):"hold";
        if(l==="hold"){if(!C.jurisdiction?.intercept(q.to)&&!(g.wanted>0))C.cityAddStars?.(1,"Illegal crossing");C.cityPostAlert?.(P.X,P.Z,42);}
        if(l!=="wave"&&F.watch)F.watch.atPost(P,to,from,l);
      }
    }
    return P.crossed?"":!q.ok?q.alert?"hot":"denied":q.fee?"toll":"";
  }
  // a man of each country, at his own end; he comes when nobody looks and goes when you are far
  function men(A,P,d){
    if(d>420){for(let k=0;k<2;k++){const c=P.men[k];if(c&&!c.dead){if(c._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(c,"off"));if(C.cityDismissCop)C.cityDismissCop(c);}P.men[k]=null;P.wait[k]=0;}return;}
    if(d>270||!C.citySpawnCop||!C.cityCops)return;
    for(let k=0;k<2;k++){
      const c=P.men[k];if(c&&!c.dead&&!c.culled&&C.cityCops.indexOf(c)>=0)continue;if(c){P.men[k]=null;P.wait[k]=c.dead?240:3;}if((P.wait[k]-=.3)>0)continue;P.wait[k]=1;
      const s=k?1:-1,u=s*5,v=s*11.6,x=P.X+u*P.dx-v*P.dz,z=P.Z+u*P.dz+v*P.dx,land=k?P.b:P.a;if(C.npcMintSafe&&!C.npcMintSafe(x,z,24))continue;
      if(C.citySpawnCop.ready&&!C.citySpawnCop.ready(false)){P.wait[k]=0;continue;}
      const n=C.citySpawnCop(x,z,false);if(!n)continue;n.pos.set(x,A.groundHeightAt?A.groundHeightAt(x,z)||0:0,z);if(C.bodyTeleported)C.bodyTeleported(n);if(F.deputize)F.deputize(n,{town:land});
      const f={x,z,fx:s*P.dx,fz:s*P.dz,relaxed:true};if(n.group)n.group.rotation.y=Math.atan2(f.fx,f.fz);n._post=C.cityPostStand?C.cityPostStand(n,Object.assign(f,{kind:"watch",tag:"border:"+P.a+"-"+P.b+":"+k,job:n.job})):Object.assign(f,{mount:null,mountT:0});P.men[k]=n;
    }
  }
  let near=null;
  function through(P,s){                                                                       // he takes the arm with him
    const m=P.arms[s<0?0:1];if(m.broke)return;m.broke=1;m.col.y0=-2;m.col.y1=-1;if(C.sfxAt)C.sfxAt("crash",P.X,P.Z);if(C.cityAddStars)C.cityAddStars(1,"Ran the border");
  }
  C.onUpdate&&C.onUpdate(41.97,dt=>{
    if(g.mode!=="city")return;const you=C.player,p=you&&you.pos;if(!p||!F.lands)return;near=null;
    for(const P of POSTS){
      if(C.city?.arena!==P.A)continue;const d=hyp(p.x-P.X,p.z-P.Z);if(d>720&&!P.men[0]&&!P.men[1]&&!P.side)continue;const [u,v]=local(P,p);
      if((P.t-=dt)<=0){
        P.t=.3;men(P.A,P,d);if(d>240)for(const a of P.arms)if(a.broke){a.broke=0;a.a=0;a.g.rotation.set(0,a.y0,0);a.col.y0=.7;a.col.y1=1.4;}
        const here=abs(u-GX)<24&&abs(v)<15&&!you._aircraft&&Math.abs(p.y||0)<4,r=arrive(P,u,v,here);let need=0;P.rule=r;
        if(here&&!r)need=1;
        // (traffic is let through as well, from as far as the arms can be seen, and whoever stands before them too: they lifted only with you
        // within a hundred and twenty metres. From further off the cars drove through a shut arm, and the coach, which feels what is in
        // front of it, ran into it and stood across the highway for good. Not while they are looking for you.)
        else if(!here)for(const c of C.cityCars||[]){if(!c||!c.pos||c.dead||c.player)continue;const q=local(P,c.pos);if(abs(q[1])<13&&abs(q[0]-GX)<26+abs(c.v||0)){need=1;break;}}
        for(const a of P.arms)a.want=need;
        // the man at your end says why not, once each time you come
        if(here&&r&&!P.word){
          const m=P.men[P.side<0?0:1];
          if(m&&!m.dead&&C.citySay){
            P.word=1;
            C.citySay(m,P.check.msg,null,3.4);
            if(r==="hot")C.jurisdiction?.intercept(P.check.from);
          }
        }
      }
      if(P.rule==="toll"&&abs(u-GX)<22&&abs(v)<15&&!P.crossed)near=P;
      const car=you.driving&&you._vehicle;
      if(car&&abs(car.v||0)>10&&abs(v)<11.8){const side=u<GX?-1:1,vx=hyp(car.vx||0,car.vz||0)>1?(car.vx||0)*P.dx+(car.vz||0)*P.dz:-side*abs(car.v),to=(GX-u)/(vx||1e-6);if(to>0&&to<.35&&P.arms[v<0?0:1].a<.45)through(P,v);}
      for(const a of P.arms){
        if(a.broke){if(a.broke<2){a.broke=Math.min(2,a.broke+dt*2.4);const k=a.broke-1;a.g.rotation.set(0,a.y0+a.s*1.25*k,-.09*k);}continue;}
        const was=a.a;a.a+=Math.max(-dt*.75,Math.min(dt*1.1,a.want-a.a));if(a.a===was)continue;
        a.g.rotation.z=a.a*1.38;const shut=a.a<.45,y1=shut?1.4:-1;if(a.col.y1!==y1){a.col.y0=shut?.7:-2;a.col.y1=y1;}      // (its heights are asked of the box itself: nothing to file anew. Each lift of an arm sorted all the walls of the world again, a tenth of a second)
      }
    }
    wire();
  });
  let wired=false;const token={x:0,z:0,pos:null,q:null};
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerZone)return;wired=true;
    I.registerZone({id:"border-post",kind:"border",prio:62,radius:16,find:()=>{if(!near||!C.player)return null;token.x=C.player.pos.x;token.z=C.player.pos.z;token.q=near;return token;},options:[
      {id:"border-pay",slot:"e",label:()=>"Pay $"+(token.q?.check?.fee||0),
        canShow:()=>!!near&&near===token.q&&near.check.fee>0&&(g.cash||0)>=near.check.fee,
        onSelect:()=>{
          const P=token.q;
          if(!P||near!==P||P.crossed||!P.side||!C.travelCheck)return;
          const q=inspect(P,P.side);
          if(!q.ok||!q.fee)return;
          const paid=C.travelCheck({from:q.from,to:q.to,stage:"gate",ticket:P.receipt});
          if(!paid.ok)return;
          P.rule="";P.check.fee=0;near=null;P.t=0;C.sfx?.("coin");
        }}]});
  }
  F.borderGates=()=>POSTS;
})(window.CBZ);
