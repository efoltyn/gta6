/* ON THE LAND: the grain elevator west of Westhaven's junction, the Two Rivers ranch, the winery between Orchard Row and
   Rivergate. (sites.js: how a place is set down; own metres: x along the front, z into the plot, -z the front.) */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.site||!F.SiteHand)return;
  const THREE=window.THREE,PI=Math.PI,H=(a,b,s)=>C.hash01(a,b,s||0),T=F.lettering;

  /* ---- THE GRAIN ELEVATOR. A cribbed house of planks on edge, the bins inside it as high as the eaves; a wagon tips in the shed,
     a belt of buckets lifts the wheat to the top, a pipe lets it down again into whichever bin is next. Trains called here once. ---- */
  const EV={x0:-13,x1:-2.4,z0:-5,z1:6,eave:23.4,cup:28.2};
  function railway(S,z,x0,x1){
    const K=S.K;for(let x=x0;x<=x1;x+=.62){const q=x+(H(x*9|0,1,3)-.5)*.05;K.box("tie",q,.19,z,.23,.15,2.5,(H(x*9|0,2,3)-.5)*.05);}
    S.face("ballast",[[x0-1,.13,z-1.7],[x1+1,.13,z-1.7],[x1+1,.13,z+1.7],[x0-1,.13,z+1.7]]);for(const s of [-1,1])S.face("ballast",[[x0-1,.13,z+s*1.7],[x1+1,.13,z+s*1.7],[x1+1,-.02,z+s*2.5],[x0-1,-.02,z+s*2.5]]);
    const end=x1-9;for(const s of [-.7175,.7175]){S.b("rail",x0,end,.265,.29,z+s-.065,z+s+.065);S.b("rail",x0,end,.29,.39,z+s-.01,z+s+.01);S.b("railTop",x0,end,.39,.43,z+s-.035,z+s+.035);}
    S.K.plat(x0,x1,z-1.25,z+1.25,.27);
    // the stop at the one end; at the other the rails were taken up and the sleepers left
    for(const s of [-.7,.7]){K.bar("red",x0+.4,.3,z+s,x0+.4,1.35,z+s,.16);K.bar("red",x0+.4,1.25,z+s,x0+2,.4,z+s,.12);}S.b("wood",x0+.24,x0+.5,.95,1.3,z-1.25,z+1.25,1);
  }
  F.site({id:"elevator",name:"Westhaven Grain",note:"wheat bought by the bushel, till six",icon:"mill",town:3,x:-2149,z:-625,q:0,w:126,d:66,door:[4.2,-14],
    ground:[["gravel",[{path:[[-30,-47],[-30,-26],[-20,-12],[4,-7],[24,-10],[34,-24],[34,-47]],half:5.5},{x:-1,z:-9,w:52,d:24}]],["trodden",[{path:[[-58,19],[58,19]],half:4}]]],
    *shell(S){
      const K=S.K,E=EV,mx=(E.x0+E.x1)/2,mz=(E.z0+E.z1)/2;
      S.paints({clad:[0xa8402f,"clap"],cladIn:[0x9a7a55,"board"],white:0xe6e1d4,trim:0xe6e1d4,roof:[0x8d8f90,"seam"],soffit:0x6d6257,conc:[0x9c968a,"conc"],wood:0x8a6a48,floor:[0x8f7352,"plank"],iron:0x2c2e30,galv:0xa7aeb2,bin:[0xb9c0c4,"corr"],steel:0x767c80,tie:0x4a3d30,ballast:0x8b857a,rail:0x5e4334,railTop:0xa9adb0,red:0xa8322a,dark:0x1c1b1a,wheat:0xd2a955});
      S.glow("lamp",0xffe2ad,1.2);
      // the house: a stone foot, the walls, the string course where the cribbing changes, the roof and the cupola on it
      S.b("conc",E.x0-.3,E.x1+.3,0,.5,E.z0-.3,E.z1+.3);S.K.solid(E.x0-.3,E.x1+.3,E.z0-.3,E.z1+.3,-.2,.3);
      const win=(c,y,w,h,panes)=>({c,w:w||.9,y0:y,y1:y+(h||1.3),is:"win",panes:panes||[2,2]});
      S.walls({k:"clad",in:"cladIn",x0:E.x0,x1:E.x1,z0:E.z0,z1:E.z1,y0:.5,y1:E.eave,t:.24,corner:"white",skirt:false,trim:"trim",
        f:[win(mx,2.2,1.1,1.4),win(E.x0+1.55,8.2),win(E.x0+1.55,14.2),win(E.x0+1.55,20.4)],b:[win(E.x0+1.55,5.2),win(E.x0+1.55,11.2),win(E.x0+1.55,17.4)],l:[win(-1.8,2.2,1.1,1.4),win(2.4,2.2,1.1,1.4)],r:[{c:.6,w:1.3,y0:.5,y1:2.75,is:"open"}]});
      S.gable({k:"roof",under:"soffit",x0:E.x0,x1:E.x1,z0:E.z0,z1:E.z1,y:E.eave,rise:4.0,axis:"z",over:.45,rake:.35,gable:"clad",gin:"cladIn",wt:.24,but:[[mx-2.5,mx+2.5,E.z0+.4,E.z1-.4]]});
      const c0=mx-2.6,c1=mx+2.6;
      S.walls({k:"clad",in:"cladIn",x0:c0,x1:c1,z0:E.z0+.3,z1:E.z1-.3,y0:E.eave+4*(1-2.6/((E.x1-E.x0)/2))-.04,y1:E.cup+1.4,t:.18,corner:"white",skirt:false,f:[win(mx-1.2,27.4,.8,1.2),win(mx+1.2,27.4,.8,1.2)],b:[win(mx,27.4,.9,1.2)],l:[win(-2.6,27.4,.9,1.2),win(.5,27.4,.9,1.2),win(3.4,27.4,.9,1.2)],r:[win(-2.6,27.4,.9,1.2),win(.5,27.4,.9,1.2),win(3.4,27.4,.9,1.2)],soft:true});
      K.solid(c0,c1,E.z0+.3,E.z0+.5,25.6,29.6);K.solid(c0,c1,E.z1-.5,E.z1-.3,25.6,29.6);K.solid(c0,c0+.2,E.z0+.3,E.z1-.3,25.6,29.6);K.solid(c1-.2,c1,E.z0+.3,E.z1-.3,25.6,29.6);
      S.gable({k:"roof",under:"soffit",x0:c0,x1:c1,z0:E.z0+.3,z1:E.z1-.3,y:E.cup+1.4,rise:1.7,axis:"z",over:.35,rake:.3,gable:"clad",gin:"cladIn",wt:.18});
      for(const y of [6.6,12.6,18.6])for(const z of [E.z0,E.z1])S.b("white",E.x0-.02,E.x1+.02,y,y+.14,z===E.z0?z-.035:z,z===E.z0?z:z+.035);
      // the name, painted across it, read from the highway and from the fields
      const name=(x,w,h)=>{x.globalAlpha=.94;T(x,"WESTHAVEN",w/2,h*.3,w*.94,h*.42,"#efe9da","700 $px 'Arial Narrow', Oswald, Arial, sans-serif");T(x,"GRAIN  CO-OPERATIVE",w/2,h*.72,w*.94,h*.24,"#efe9da","700 $px 'Arial Narrow', Oswald, Arial, sans-serif");x.globalAlpha=1;x.globalCompositeOperation="destination-out";for(let i=0;i<160;i++){x.fillStyle="rgba(0,0,0,"+(.2+.5*H(i,4,1))+")";x.fillRect(H(i,1,2)*w,H(i,2,3)*h,2+16*H(i,3,4),1.5);}};
      S.board(mx+1.0,16.1,E.z0-.012,7.6,3.4,PI,name,{px:64,clear:1});S.board(E.x0-.012,16.1,mz,7.6,3.4,-PI/2,name,{px:64});
      // the drive shed: a wagon comes in at one end, tips, goes out at the other
      const d0=E.x1,d1=E.x1+6.6,q0=-6.4,q1=8.2;S.tired();yield;
      S.floor("conc",d0,d1,q0,q1,.32,.34);for(const [z,s] of [[q0,-1],[q1,1]]){S.face("conc",[[d0+.6,.32,z],[d1-.4,.32,z],[d1-.4,0,z+s*3.4],[d0+.6,0,z+s*3.4]]);for(let i=0;i<4;i++)K.plat(d0+.6,d1-.4,Math.min(z+s*i*.85,z+s*(i+1)*.85),Math.max(z+s*i*.85,z+s*(i+1)*.85),.28-.08*i);}
      S.walls({k:"clad",in:"cladIn",x0:d0,x1:d1,z0:q0,z1:q1,y0:.32,y1:5.4,t:.2,corner:"white",skirt:false,l:null,f:[{c:d0+3.35,w:4.4,y0:.32,y1:4.7,is:"open"}],b:[{c:d0+3.35,w:4.4,y0:.32,y1:4.7,is:"open"}],r:[win(-3.4,2.0,1.2,1.2),{c:3.2,w:1,y0:.32,y1:2.45,is:"door",hex:0x5b3a26,label:"Office"},win(6.2,2.0,1.0,1.2)]});
      S.wall({k:"clad",in:"cladIn",x0:d0,x1:d0,z0:q0,z1:E.z0,y0:.32,y1:5.4,t:.2,s:1});S.wall({k:"clad",in:"cladIn",x0:d0,x1:d0,z0:E.z1,z1:q1,y0:.32,y1:5.4,t:.2,s:1});
      S.slab("roof",[[d0-.02,7.0,q0-.45],[d0-.02,7.0,q1+.45],[d1+.5,5.45,q1+.45],[d1+.5,5.45,q0-.45]],.13,"soffit");
      for(const [z,s] of [[q0,-1],[q1,1]]){S.face("clad",[[d0,5.4,z],[d1,5.4,z],[d0,6.85,z]],[0,0,s]);S.face("cladIn",[[d0,5.4,z-s*.2],[d1,5.4,z-s*.2],[d0,6.85,z-s*.2]],[0,0,-s]);
        // the doors, thrown back along the wall on their rail
        S.b("iron",d0+.4,d1+1.6,4.86,4.94,z+(s>0?.03:-.09),z+(s>0?.09:-.03));for(const a of [d1-.95]){S.b("white",a,a+2.2,.45,4.8,z+(s>0?.04:-.1),z+(s>0?.1:-.04),1);for(const y of [.45,2.5,4.62])S.b("red",a,a+2.2,y,y+.18,z+(s>0?.1:-.125),z+(s>0?.125:-.1));K.bar("red",a+.05,.6,z+s*.11,a+2.15,2.5,z+s*.11,.14,.03);K.bar("red",a+.05,2.6,z+s*.11,a+2.15,4.7,z+s*.11,.14,.03);}}
      // the office built against it
      const o0=d1,o1=d1+6.2,p0=.4,p1=7.4;S.b("conc",o0,o1+.1,0,.32,p0-.1,p1+.1,2);
      S.walls({k:"clad",in:"white",x0:o0,x1:o1,z0:p0,z1:p1,y0:.32,y1:3.1,t:.16,l:null,corner:"white",skirt:"trim",f:[win(o0+1.6,1.25,1.3,1.35),{c:o0+4.1,w:1,y0:.32,y1:2.5,is:"door",hex:0x3d5a3a,label:"Office"}],r:[win(3.9,1.25,1.6,1.35,[3,2])],b:[]});
      S.wall({k:"white",x0:o0+.02,x1:o0+.02,z0:p0+.16,z1:p1-.16,y0:.32,y1:3.1,t:.02,s:1,soft:1,holes:[{c:3.2,w:1.2,y0:.32,y1:2.55,is:"slit",glass:0},{c:6.2,w:1.2,y0:1.94,y1:3.1,is:"slit",glass:0}]});
      S.b("soffit",o0,o1-.01,3.1,3.18,p0+.01,p1-.01);S.slab("roof",[[o0-.02,4.55,p0-.35],[o0-.02,4.55,p1+.35],[o1+.4,3.2,p1+.35],[o1+.4,3.2,p0-.35]],.12,"soffit");for(const [z,s] of [[p0,-1],[p1,1]])S.face("clad",[[o0,3.1,z],[o1,3.1,z],[o0,4.45,z]],[0,0,s]);
      S.b("conc",o0+3.3,o0+4.9,0,.16,p0-.95,p0-.1,2);K.cyl("iron",o1-1.1,4.6,p1-1,.11,.11,2.2,8);K.cyl("iron",o1-1.1,5.74,p1-1,.19,.13,.12,8);
      S.lantern(o0+3.1,2.7,p0-.16);S.lampAt(o0+3.1,2.7,p0-.6);S.board(o0+1.6,2.86,p0-.03,2.2,.34,PI,(x,w,h)=>{x.fillStyle="#e6e1d4";x.fillRect(0,0,w,h);T(x,"SCALE HOUSE",w/2,h*.53,w*.9,h*.66,"#2d2a26");});
      // the pit in the floor and the big platform scale before the door
      const gx=d0+3.35;S.b("dark",gx-1.5,gx+1.5,.325,.33,-1.2,2.2);for(let i=0;i<=16;i++)S.b("steel",gx-1.5,gx+1.5,.33,.36,-1.2+i*.2125,-1.17+i*.2125);
      S.b("conc",10.2,20.4,0,.1,-15.8,-11.6);S.b("floor",10.6,20,.1,.2,-15.4,-12);K.plat(10.2,20.4,-15.8,-11.6,.2);for(const x of [10.6,20])S.b("iron",x-.05,x+.05,.1,.215,-15.4,-12);for(const x of [11,19.6]){K.cyl("white",x,.5,-16.2,.09,.09,1,8);}
      S.tired();yield;
      // the bins of the later years: rolled steel, their roofs, a ladder each, the bridge the grain goes over by
      const top=E.cup-1.2;for(const [i,x] of [9.6,20.2,30.8].entries()){
        const z=9.8+(i===0?4.4:3.2),r=4.4,h=10.6;K.cyl("conc",x,.2,z,r+.35,r+.4,.4,28);const G=new THREE.CylinderGeometry(r,r,h,30,1,true),U=G.attributes.uv;for(let j=0;j<U.count;j++)U.setXY(j,U.getY(j)*h,U.getX(j)*r*6.283);G.translate(x,.4+h/2,z);K.put("bin",G);
        for(let j=1;j<9;j++)K.cyl("galv",x,.4+j*h/9,z,r+.02,r+.02,.06,30,0,0,true);for(let j=0;j<15;j++){const a=j/15*2*PI;K.bar("galv",x+Math.sin(a)*(r+.05),.4,z+Math.cos(a)*(r+.05),x+Math.sin(a)*(r+.05),.4+h,z+Math.cos(a)*(r+.05),.08);}
        K.cyl("galv",x,.4+h+1.05,z,.45,r+.18,2.1,30);K.cyl("steel",x,.4+h+2.3,z,.5,.5,.5,14);K.cyl("galv",x,.4+h+2.62,z,.05,.62,.2,14);for(let j=0;j<12;j++){const a=j/12*2*PI;K.bar("galv",x+Math.sin(a)*.5,.42+h+2.1,z+Math.cos(a)*.5,x+Math.sin(a)*(r+.1),.46+h,z+Math.cos(a)*(r+.1),.06);}
        S.b("dark",x-.45,x+.45,1,2.2,z-r-.07,z-r-.02);S.b("steel",x-.55,x+.55,.92,1,z-r-.1,z-r);S.b("steel",x-.55,x+.55,2.2,2.28,z-r-.1,z-r);S.ladder("steel",x+1.6,z-r-.12,.6,.4+h);
        S.ring(x,z,r,.6,0,h);S.b("dark",x-.3,x+.3,.4,.8,z-r-1.1,z-r);
      }
      const y1=.4+10.6+2.9,bx=9.6;K.bar("galv",mx+2.7,top,3,bx,y1+.3,14.2,.36,.36);
      for(const [a,b,c,d] of [[9.6,14.2,20.2,13],[20.2,13,30.8,13]]){for(const s of [-.5,.5]){K.bar("steel",a,y1+.25,b+s,c,y1+.25,d+s,.09);K.bar("steel",a,y1+1.25,b+s,c,y1+1.25,d+s,.05);for(let i=0;i<=6;i++){const u=i/6,x=a+(c-a)*u,z=b+(d-b)*u+s;K.bar("steel",x,y1+.25,z,x,y1+1.25,z,.05);}}K.bar("galv",a,y1+.3,b,c,y1+.3,d,1,.05);K.bar("galv",a,y1+.75,b,c,y1+.75,d,.42,.36);}
      for(const [x,z] of [[9.6,14.2],[20.2,13],[30.8,13]])for(const s of [-.5,.5])K.bar("steel",x+s,.4+12.9,z,x+s,y1+.3,z,.07);
      // where the wheat comes down into a wagon on the rails: the spout, on its rope
      K.cyl("galv",mx,E.eave-9,E.z1+.35,.22,.22,13,10);K.bar("galv",mx,8.1,E.z1+.35,mx,6.1,E.z1+4.2,.4,.4);K.bar("galv",mx,6.1,E.z1+4.2,mx,4.9,E.z1+4.9,.3,.3);K.rod("iron",mx,12.4,E.z1+.2,mx,6.3,E.z1+4.2,.02,4);
      railway(S,E.z1+5.2+7.6,-58,58);
      const R=C.railStock;if(R)for(const [i,x] of [-31,-14.6,1.8].entries()){S.tinted(R.coveredHopper({seed:i+3,body:i===1?[.42,.2,.14]:undefined}),x,.43,E.z1+12.8,PI/2);K.solid(x-7.9,x+7.9,E.z1+11.3,E.z1+14.3,0,4.6);}
      // a yard is lit by one lamp on a pole
      for(const [x,z] of [[-22,-12],[25,-6]]){K.rod("wood",x,0,z,x,7.4,z,.13,8);K.solid(x-.14,x+.14,z-.14,z+.14,0,7);K.bar("iron",x,7.1,z,x,7.5,z+1.4,.05);K.cyl("iron",x,7.42,z+1.5,.1,.32,.18,12,0,0,true);K.cyl("lamp",x,7.35,z+1.5,.14,.14,.05,10);S.lampAt(x,7.3,z+1.5);}
      S.board(-30,2.15,-29.86,4.6,1.5,PI,(x,w,h)=>{x.fillStyle="#efe9da";x.fillRect(0,0,w,h);x.strokeStyle="#a8402f";x.lineWidth=h*.05;x.strokeRect(h*.06,h*.06,w-h*.12,h-h*.12);T(x,"WESTHAVEN GRAIN",w/2,h*.3,w*.86,h*.27,"#a8402f");T(x,"WHEAT  \u2022  BARLEY  \u2022  OATS",w/2,h*.58,w*.8,h*.15,"#2d2a26");T(x,"ALL LOADS STOP AT THE SCALE",w/2,h*.8,w*.8,h*.13,"#2d2a26");});
      S.b("white",-32.36,-27.64,1.36,2.94,-29.84,-29.78);for(const x of [-32,-28])S.post("wood",x,-29.72,0,3.1,.14,1);
      for(const [x,z,r] of [[-14.6,-6.1,0],[-13.9,-6.5,.3],[-14.2,-7.1,-.2]])K.cyl("wheat",x,.12,z,.02,.8,.24,14);
    },
    *rooms(S){
      const K=S.K,E=EV,mx=(E.x0+E.x1)/2;
      S.paints({wood:0x8a6a48,floor:[0x8f7352,"plank"],crib:[0x9a7a55,"clap"],iron:0x2c2e30,steel:0x767c80,galv:0xa7aeb2,red:0xa8322a,belt:0x2a2622,white:0xe6e1d4,trim:0xe6e1d4,wheat:0xd2a955,sack:0xb59b6c,sackB:0xa58b5c,tin:0x5f7b86});
      S.glow("lamp",0xffe2ad,1.2);
      // the working floor under the bins
      S.floor("floor",E.x0+.24,E.x1-.24,E.z0+.24,E.z1-.24,.52,.1);
      const st=E.x0+.26,sw=2.1,sh=st+sw;                                                                 // the stair well along the west wall
      S.wall({k:"crib",in:"crib",x0:sh,x1:sh,z0:E.z0+.24,z1:E.z1-.24,y0:.52,y1:21.06,t:.12,s:1,trim:"wood",case:.08,holes:[{c:E.z0+1.5,w:1.05,y0:.52,y1:2.7,is:"open"}]});
      S.b("crib",sh+.12,E.x1-.24,4.1,4.3,E.z0+.24,E.z1-.24);                                              // the floor of the bins
      for(let i=0;i<3;i++)for(let j=0;j<3;j++){const x=sh+1.55+i*2.45,z=E.z0+2.0+j*3.4;K.cyl("galv",x,3.7,z,.95,.2,.9,4);K.cyl("galv",x,3.05,z,.14,.14,.5,8);S.b("red",x-.22,x+.22,2.98,3.04,z-.06,z+.06);}
      for(const x of [sh+2.8,sh+5.3])for(const z of [E.z0+3.6,E.z1-3.9]){S.post("wood",x,z,.52,4.1,.3,1);}
      // the leg: two casings, a pulley in the boot, buckets on a belt (its little door stands open), all the way to the top
      for(const s of [-.32,.32]){S.b("wood",mx+1.4+s-.22,mx+1.4+s+.22,.52,26.6,E.z1-2.9,E.z1-2.4,1);}S.b("iron",mx+.7,mx+2.1,.52,1.35,E.z1-3.1,E.z1-2.2,1);S.b("belt",mx+1.0,mx+1.16,1.7,2.7,E.z1-2.935,E.z1-2.9);for(let i=0;i<4;i++)S.b("galv",mx+.99,mx+1.17,1.75+i*.26,1.9+i*.26,E.z1-3.0,E.z1-2.93);
      K.cyl("red",mx+2.25,1.0,E.z1-2.65,.36,.36,.08,18,0,PI/2);
      // the engine that drove it
      const ex=sh+1.6,ez=E.z1-1.6;S.b("iron",ex-.5,ex+.9,.52,.75,ez-.35,ez+.35);S.b("red",ex-.35,ex+.35,.75,1.35,ez-.25,ez+.25,1);K.cyl("iron",ex+.62,1.15,ez,.42,.42,.1,20,0,PI/2);K.cyl("steel",ex-.55,1.1,ez,.16,.16,.5,10,0,PI/2);
      for(const [x,z,n] of [[E.x1-1.0,E.z0+1.1,4],[E.x1-1.0,E.z0+2.0,3]])for(let i=0;i<n;i++)K.box(i%2?"sack":"sackB",x+(H(i,x*7|0,2)-.5)*.1,.63+i*.21,z,1,.2,.62,(H(i,3,4)-.5)*.14);K.solid(E.x1-1.6,E.x1-.4,E.z0+.7,E.z0+2.4,.5,1.3);
      S.b("steel",sh+.4,sh+1.2,.52,.6,E.z0+4,E.z0+4.7,1);S.b("steel",sh+.75,sh+.85,.6,1.6,E.z0+4.55,E.z0+4.65);S.b("tin",sh+.5,sh+1.1,1.5,1.72,E.z0+4.5,E.z0+4.62);
      S.pendant(sh+3.9,4.1,E.z0+2,.9);S.pendant(sh+3.9,4.1,E.z1-4.6,.9);S.lampAt(sh+3.9,3.1,E.z0+3);S.light(sh+.14,E.x1-.27,.53,4.09,E.z0+.27,E.z1-.27,[[sh+3.9,3.1,E.z0+2,1],[sh+3.9,3.1,E.z1-4.6,1]]);
      S.tired();yield;
      // the stairs, eight flights round, to the head house: a man walked them twice a day
      const z0=E.z0+2.4,z1=E.z1-2.0,run=z1-z0,fl=8,h=(21.2-.52)/fl,w=.96;
      for(let i=0;i<fl;i++){const y=.52+h*i,up=i%2===0,x=up?st+w/2:st+sw-w/2;S.stair({x,z:up?z0:z1,to:up?"z+":"z-",w,y0:y,y1:y+h,run,k:"wood",tread:"floor",rail:up?[0,0]:[0,0]});
        const lz=up?[z1,E.z1-.26]:[E.z0+.26,z0];if(i<fl-1)S.floor("floor",st,st+sw,lz[0],lz[1],y+h,.08);
        const a=up?z0:z1,b=up?z1:z0,mid=st+sw/2;K.bar("wood",mid,y+.95,a,mid,y+h+.95,b,.06);for(let j=0;j<=6;j++){const t=j/6;K.bar("wood",mid,y+h*t,a+(b-a)*t,mid,y+h*t+.95,a+(b-a)*t,.035);}}
      for(const y of [6,12,18]){K.cyl("lamp",st+.05,y+2,E.z0+.5,.07,.07,.12,8);S.light(st,st+sw,y-3,y+3,E.z0+.27,E.z1-.27,[[st+.4,y+2,E.z0+.6,.8]]);}
      // the head house: the turnhead that sends the grain where it is wanted, a rope, the view
      const c0=mx-2.6+.2,c1=mx+2.6-.2;S.floor("floor",st+sw+.0,E.x1-.3,E.z0+.3,E.z1-.3,21.2,.14);S.floor("floor",st,st+sw,E.z0+.26,z0,21.2,.08);
      S.rail("wood",[[st+sw,z0],[st+sw,E.z1-.3]],21.2,1,1.4);S.rail("wood",[[st,z0],[st+w,z0]],21.2,1,1.4);
      K.cyl("galv",mx+1.0,22.6,.5,.2,1.0,1.6,14);K.cyl("galv",mx+1.0,21.6,.5,.95,.95,.5,14);for(let i=0;i<6;i++){const a=i/6*2*PI;K.bar("galv",mx+1.0+Math.sin(a)*.8,21.7,.5+Math.cos(a)*.8,mx+1.0+Math.sin(a)*2.1,21.25,.5+Math.cos(a)*2.1,.26);}K.solid(mx+.1,mx+1.9,-.4,1.4,21.2,23.4);
      // (and by a last flight into the cupola, over the roof)
      S.stair({x:mx-1.7,z:-3.2,to:"z+",w:1.02,y0:21.2,y1:26.3,run:5.6,k:"wood",tread:"floor",rail:[1,1]});
      S.floor("floor",c0,c1,2.4,E.z1-.5,26.3,.1);S.floor("floor",mx-1.2,c1,E.z0+.5,2.4,26.3,.1);S.rail("wood",[[mx-1.2,-3.2],[mx-1.2,2.4]],26.3,1,1.4);S.rail("wood",[[c0,-3.2],[mx-1.2,-3.2]],26.3,1,1.4);S.floor("floor",c0,mx-1.2,E.z0+.5,-3.2,26.3,.1);
      K.cyl("iron",mx+1.4,27.2,E.z1-2.65,.5,.5,.22,20,PI/2);S.b("wood",mx+.7,mx+2.1,26.35,28,E.z1-2.9,E.z1-2.4,1);S.b("wood",mx+.4,mx+1.4,26.3,26.75,-3.9,-3.3,1);
      S.pendant(mx,29.4,1,.8);S.lampAt(mx,28.6,1);S.light(c0,c1,26.33,29.4,E.z0+.55,E.z1-.55,[[mx,28.5,1,1.2]]);S.light(st+sw,E.x1-.4,21.22,26.1,E.z0+.32,E.z1-.32,[[mx+1,24.6,-2,1]]);S.pendant(mx+1,26.2,-2,1.2);
      S.tired();yield;
      // the shed: the hoist that tips a wagon, chains, a broom
      const d0=E.x1,d1=E.x1+6.6,gx=d0+3.35;for(const x of [d0+.6,d1-.6]){S.post("steel",x,-.9,.32,5.2,.16,1);}S.b("steel",d0+.5,d1-.5,5.05,5.3,-1,-.8);K.rod("iron",gx,5.1,-.9,gx,2.6,-.9,.02,4);K.cyl("iron",gx,2.55,-.9,.1,.1,.1,8);
      S.pendant(gx,5.0,-3.6,.6);S.pendant(gx,5.0,5.2,.6);S.lampAt(gx,4.2,-3.6);S.light(d0+.2,d1-.22,.34,5.3,-6.2,8,[[gx,4.3,-3.6,1.2],[gx,4.3,5.2,1.2]]);S.drum(0x7f888b,d1-.7,-5.4,.32);S.drum(0x8a3a2c,d1-.7,-4.6,.32);
      // the office: a counter, a tester, the prices in chalk
      const o0=d1,p0=.4;S.floor("floor",o0+.02,o0+6.02,p0+.18,7.22,.33,.05);S.f("counter",o0+2.85,.33,3.9,PI,{len:2.5,tone:"warm"});S.f("desk",o0+4.7,.33,5.6,-PI/2,{len:1.4});S.f("shelf",o0+1.2,.33,6.9,PI,{len:1.8});S.f("bench",o0+5.6,.33,2,-PI/2,{len:1.3,back:false});
      S.b("galv",o0+1.85,o0+2.17,1.26,1.6,3.75,4.05);K.cyl("wheat",o0+2.5,1.33,3.9,.13,.09,.09,12);K.cyl("tin",o0+3.2,1.36,3.85,.07,.07,.2,10);
      K.cyl("iron",o0+5.0,.72,6.6-.2,.26,.3,.8,12);K.cyl("iron",o0+5.1,2.2,6.4,.08,.08,2.2,8);K.solid(o0+4.7,o0+5.4,6.1,6.75,.3,1.2);
      S.board(o0+3.35,2.1,7.18,1.9,1.15,PI,(x,w,h)=>{x.fillStyle="#6b4a2c";x.fillRect(0,0,w,h);x.fillStyle="#22302a";x.fillRect(h*.05,h*.05,w-h*.1,h*.9);T(x,"TODAY",w/2,h*.17,w*.6,h*.14,"#e9ebe2","italic 700 $px Georgia, serif");[["Wheat No. 1","5.42"],["Wheat No. 2","5.18"],["Barley","3.90"],["Oats","3.05"]].forEach(([a,b],i)=>{x.font="600 "+Math.round(h*.105)+"px Georgia, serif";x.fillStyle="#dfe4d8";x.textAlign="left";x.fillText(a,w*.09,h*(.36+i*.15));x.textAlign="right";x.fillText(b,w*.9,h*(.36+i*.15));});});
      S.pendant(o0+3,3.1,3,.5);S.lampAt(o0+3,2.5,3);S.light(o0+.02,o0+6.02,.35,3.08,.58,7.22,[[o0+3,2.5,3,1.2]]);
    },
    crew:[{id:"buyer",job:"grain buyer",x:7.0,z:4.9,y:.33,face:PI,in:1,archetype:"resident",hours:[7,18]},{id:"tip",job:"yard hand",x:1.6,z:-2.6,y:.32,face:PI*.9},{id:"yard",job:"yard hand",x:15,z:-10.4,face:PI},{id:"driver",job:"farm hand",x:8.6,z:1.6,y:.33,face:0,in:1,hours:[8,16.5]}]
  });

  /* ---- THE RANCH. Cattle country between Westhaven and Orchard Row: a barn, a silo, pens with a chute to load from, the house
     with its long porch, the bunkhouse for the hands, a wind pump that fills the trough. ---- */
  const BN={x0:12,x1:27,z0:-4,z1:24,y:5.0,loft:3.15},HS={x0:-46,x1:-30,z0:-14,z1:-5},BK={x0:-45,x1:-31.5,z0:13,z1:19};
  F.site({id:"ranch",name:"Harrow Creek Ranch",note:"cattle, and hands wanted at branding",icon:"mill",town:3,x:-2305,z:-103,q:1,w:130,d:110,door:[0,-48],
    ground:[["gravel",[{path:[[0,-84],[0,-40],[-2,-16],[4,-10],[19.5,-8]],half:3.4},{x:2,z:-12,w:44,d:20},{path:[[-2,-16],[-24,-19],[-38,-17.6]],half:1.8},{path:[[-6,-8],[-20,8],[-38,11.4]],half:1.4}]],["trodden",[{x:45,z:23,w:24,d:24},{x:19.5,z:28,w:16,d:8},{x:-9,z:31,w:10,d:10}]]],
    *shell(S){
      const K=S.K,B=BN,bx=(B.x0+B.x1)/2;
      S.paints({red:[0x8c3427,"board"],redP:0x8c3427,boardIn:[0x8d7355,"board"],white:0xe4dfd1,trim:0xe4dfd1,roof:[0x7f8486,"seam"],soffit:0x6a5d4d,wood:0x7c6146,rail:0x8a7a63,railOld:0x766a58,conc:[0x99948a,"conc"],iron:0x2b2d2f,steel:0x7c8387,galv:0xa9afb1,stone:[0x8f897c,"rubble"],log:[0x8d6b47,"log"],shake:[0x6b5a48,"shingle"],floor:[0x86694a,"plank"],tin:0x9aa2a5,water:0x3f5a5e,hay:0xc3a24c,hayB:0xb3913f,conc2:[0xa8a498,"stone"],plasterIn:0xd9d0bb,dark:0x1a1917,green:0x2f4a3a});
      S.glow("lamp",0xffe2ad,1.2);
      // ---- the gate: two trunks, a beam, the brand
      for(const x of [-4.6,4.6]){K.cyl("wood",x,2.9,-48,.2,.25,5.8,9);K.solid(x-.24,x+.24,-48.24,-47.76,0,5.8);}K.cyl("wood",0,5.55,-48,.19,.22,11.4,9,0,PI/2);K.cyl("wood",0,4.62,-48,.09,.09,9.2,8,0,PI/2);
      S.b("wood",-2.7,2.7,4.72,5.36,-48.06,-47.94);const nm=(x,w,h)=>{x.fillStyle="#5a4430";x.fillRect(0,0,w,h);for(let i=0;i<4;i++){x.fillStyle="rgba(0,0,0,.16)";x.fillRect(0,h*i/4,w,2);}T(x,"HARROW  CREEK",w/2,h*.53,w*.92,h*.62,"#eadfc4");};S.board(0,5.04,-48.07,5.3,.58,PI,nm);S.board(0,5.04,-47.93,5.3,.58,0,nm);
      K.cyl("iron",0,6.16,-48,.42,.42,.04,20,PI/2,0,true);K.bar("iron",-.3,6.16,-48,.3,6.16,-48,.05);for(const x of [-.28,.28])K.bar("iron",x,5.92,-48,x,6.4,-48,.05);
      for(const s of [-1,1])S.fence("rail",[[s*4.6,-48],[s*62,-48],[s*62,-10]],1.35,3,2.9);
      // ---- the barn
      S.b("stone",B.x0-.06,B.x0+.3,0,.5,B.z0,B.z1);S.b("stone",B.x1-.3,B.x1+.06,0,.5,B.z0,B.z1);for(const z of [B.z0,B.z1])for(const [a,b] of [[B.x0-.06,bx-2.2],[bx+2.2,B.x1+.06]])S.b("stone",a,b,0,.5,z-(z===B.z0?.06:.3),z+(z===B.z0?.3:.06));
      const sw=z=>({c:z,w:.9,y0:1.5,y1:2.3,is:"win",panes:[2,2]}),st=[-.9,2.7,6.3,9.9,13.5,17.1,20.7].map(z=>sw(z));
      const big=[{c:bx,w:4.4,y0:0,y1:4.1,is:"open"}];
      S.walls({k:"red",in:"boardIn",x0:B.x0,x1:B.x1,z0:B.z0,z1:B.z1,y0:0,y1:B.y,t:.18,corner:"white",skirt:false,f:[...big,{c:B.x0+2,w:.9,y0:1.5,y1:2.3,is:"win",panes:[2,2]},{c:B.x1-2,w:.9,y0:1.5,y1:2.3,is:"win",panes:[2,2]}],b:big,l:st,r:st.slice(1)});
      const P=[[8.05,-.35],[5.15,3.0],[0,5.15]];S.gambrel({k:"roof",under:"soffit",x0:B.x0,x1:B.x1,z0:B.z0,z1:B.z1,y:B.y,half:7.5,p:P,rake:.55,gable:"red",gin:"boardIn",t:.12});
      // the hood over the hay door, its beam and its hook, the door with its white cross
      for(const [z,s] of [[B.z0,-1],[B.z1,1]]){
        S.b("white",bx-7.55,bx+7.55,B.y-.08,B.y+.1,z+(s<0?-.05:0),z+(s<0?0:.05));
        const q=(x0,x1,y0,y1,k,t)=>S.b(k,x0,x1,y0,y1,z+(s<0?-(t||.05):0),z+(s<0?0:(t||.05)));q(bx-1.15,bx+1.15,5.75,8.0,"redP",.04);for(const [a,b,c,d] of [[bx-1.25,bx-1.05,5.65,8.1],[bx+1.05,bx+1.25,5.65,8.1],[bx-1.25,bx+1.25,7.95,8.13],[bx-1.25,bx+1.25,5.63,5.8],[bx-.06,bx+.06,5.7,8]])q(a,b,c,d,"white",.07);for(const e of [-1,1])K.bar("white",bx+e*.07,5.8,z+s*.055,bx+e*1.05,7.95,z+s*.055,.12,.03);
        if(s<0){K.bar("wood",bx,9.55,z+1,bx,9.55,z-1.7,.16,.2);K.cyl("iron",bx,9.35,z-1.4,.14,.14,.08,12,PI/2);K.rod("iron",bx,9.3,z-1.4,bx,8.4,z-1.4,.015,4);}
        // sliding doors, thrown back on their rail
        S.b("iron",bx-4.6,bx+4.6,4.22,4.3,z+(s<0?-.1:.04),z+(s<0?-.04:.1));for(const e of [-1,1]){const a=e<0?bx-4.45:bx+2.25,b=a+2.2,u=z+s*.05,v=z+s*.12;S.b("redP",a,b,.1,4.2,Math.min(u,v),Math.max(u,v),1);const m=z+s*.135;for(const y of [.18,2.15,4.1])K.bar("white",a+.02,y,m,b-.02,y,m,.15,.03);for(const x of [a+.08,b-.08])K.bar("white",x,.1,m,x,4.2,m,.03,.15);K.bar("white",a+.1,.25,m,b-.1,2.1,m,.13,.028);K.bar("white",a+.1,4.05,m,b-.1,2.2,m,.13,.028);}
      }
      S.b("conc",bx-2.2,bx+2.2,0,.06,B.z0-1.6,B.z0,2);
      // two ventilators and a vane on the ridge
      for(const z of [2,18]){S.b("white",bx-.55,bx+.55,9.9,11.2,z-.55,z+.55);for(let i=0;i<5;i++)for(const s of [-1,1]){S.b("soffit",bx-.4,bx+.4,10.32+i*.16,10.4+i*.16,z+s*.55-.02,z+s*.55+.02);S.b("soffit",bx+s*.55-.02,bx+s*.55+.02,10.32+i*.16,10.4+i*.16,z-.4,z+.4);}S.hip({k:"roof",under:"soffit",x0:bx-.55,x1:bx+.55,z0:z-.55,z1:z+.55,y:11.2,rise:.7,over:.18,t:.05});}
      K.rod("iron",bx,11.9,2,bx,13,2,.02,5);S.b("iron",bx-.012,bx+.012,12.72,12.8,1.3,2.6);S.b("iron",bx-.012,bx+.012,12.62,12.92,2.45,2.75);
      S.tired();yield;
      // a lean-to for the wagon and the bales
      const lx=B.x0-5;for(const z of [B.z0+3,B.z0+10,B.z0+17,B.z1-3.2]){S.post("wood",lx+.2,z,0,3.0,.2,1);K.bar("wood",lx+.2,3.0,z,B.x0,4.25,z,.12,.18);}K.bar("wood",lx+.2,3.0,B.z0+2.6,lx+.2,3.0,B.z1-2.8,.14,.2);S.slab("roof",[[B.x0-.02,4.6,B.z0+2.4],[B.x0-.02,4.6,B.z1-2.6],[lx-.4,3.1,B.z1-2.6],[lx-.4,3.1,B.z0+2.4]],.1,"soffit");
      for(let i=0;i<3;i++)for(let j=0;j<(i<2?4:3);j++)for(let k=0;k<2;k++)K.box((i+j+k)%2?"hay":"hayB",lx+2.2+k*.98,.26+i*.5,16+j*1.24+(i%2)*.1,.94,.48,1.2,(H(i,j,k)-.5)*.05);K.solid(lx+1.7,lx+3.7,15.4,20.4,0,1.5);
      // ---- the silo: staves, their hoops, a dome, the chute down its side
      const sx=B.x1+3.7,sz=5,SR=2.75,SH=16.5;K.cyl("conc",sx,.2,sz,SR+.25,SR+.3,.4,26);{const G=new THREE.CylinderGeometry(SR,SR,SH,26,1,true),U=G.attributes.uv;for(let j=0;j<U.count;j++)U.setXY(j,U.getX(j)*SR*6.283,U.getY(j)*SH);G.translate(sx,SH/2,sz);K.put("conc2",G);}for(let y=.7;y<SH;y+=.78)K.cyl("iron",sx,y,sz,SR+.02,SR+.02,.03,26,0,0,true);
      {const D=new THREE.SphereGeometry(SR+.06,22,7,0,2*PI,0,PI/2);D.translate(sx,SH,sz);K.put("galv",D);for(let i=0;i<8;i++){const a=i/8*2*PI;for(let j=0;j<5;j++){const u=j/5*PI/2,v=(j+1)/5*PI/2,R=SR+.09,p=(t)=>[sx+Math.sin(a)*Math.cos(t)*R,SH+Math.sin(t)*R,sz+Math.cos(a)*Math.cos(t)*R];K.bar("tin",...p(u),...p(v),.05);}}K.cyl("galv",sx,SH+SR+.1,sz,.2,.35,.3,12);}
      S.b("galv",sx-SR-.7,sx-SR+.1,3.2,SH+.4,sz-.42,sz+.42);S.ladder("iron",sx,sz-SR-.12,.4,SH+.2);S.ring(sx,sz,SR,.6,0,SH);
      S.b("red",B.x1,sx-SR+.2,.5,3.1,sz-1.3,sz+1.3);S.gable({k:"roof",under:"soffit",x0:B.x1-.1,x1:sx-SR+.2,z0:sz-1.3,z1:sz+1.3,y:3.1,rise:.8,axis:"x",over:.2,rake:0,t:.08});K.solid(B.x1,sx-SR+.2,sz-1.3,sz+1.3,0,3.1);
      // ---- the pens: rails you can sit on, a gate, a chute with a ramp for the lorry, a trough
      S.fence("railOld",[[36,10],[58,10],[58,36],[34,36],[34,20]],1.6,5,2.2);S.fence("railOld",[[46,10],[46,24]],1.6,5,2.2);S.fence("railOld",[[46,28],[46,36]],1.6,5,2.2);S.fence("railOld",[[34,20],[34,14]],1.6,5,2.2);
      {const K2=[[46,24.05],[42.4,22.4]];S.fence("rail",K2,1.5,4,2);}                                                          // (the gate between the two, open)
      for(const s of [-.5,.5])S.fence("railOld",[[58,31+s],[63.4,31+s]],1.9,5,1.4);for(let i=0;i<8;i++){S.b("wood",58.2+i*.62,58.2+(i+1)*.62,.1+i*.13,.17+i*.13,30.55,31.45);K.plat(58.2+i*.62,58.2+(i+1)*.62,30.55,31.45,.17+i*.13);}
      S.b("galv",36.5,39.6,.12,.68,33.6,34.5,1);S.b("water",36.6,39.5,.6,.62,33.7,34.4);for(const [x,z] of [[52,14],[52,30]]){S.b("wood",x-1.3,x+1.3,.5,.56,z-.45,z+.45);for(const e of [-1,1]){K.bar("wood",x-1.4,0,z+e*.6,x-1.4,1.2,z-e*.1,.09);K.bar("wood",x+1.4,0,z+e*.6,x+1.4,1.2,z-e*.1,.09);for(let i=0;i<9;i++)K.bar("wood",x-1.2+i*.3,.52,z+e*.05,x-1.2+i*.3,1.15,z+e*.5,.04);K.bar("wood",x-1.45,1.15,z+e*.52,x+1.45,1.15,z+e*.52,.07);}for(let i=0;i<5;i++)K.box(i%2?"hay":"hayB",x-.9+i*.45,.72+.06*H(i,x,1),z,.5,.28,.6,i);K.solid(x-1.4,x+1.4,z-.5,z+.5,0,1.1);}
      // ---- the wind pump
      const wx=-9,wz=31,WH=11.4;for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]])K.bar("galv",wx+a*1.35,0,wz+b*1.35,wx+a*.16,WH,wz+b*.16,.07);for(let j=0;j<6;j++){const y=.2+j*1.85,s=1.35-1.19*y/WH,y2=y+1.85,s2=1.35-1.19*y2/WH;for(const [a,b,c,d] of [[-1,-1,1,-1],[1,-1,1,1],[1,1,-1,1],[-1,1,-1,-1]]){K.bar("galv",wx+a*s2,y2,wz+b*s2,wx+c*s2,y2,wz+d*s2,.04);K.bar("galv",wx+a*s,y,wz+b*s,wx+c*s2,y2,wz+d*s2,.025);}}
      for(let i=0;i<16;i++){const a=i/16*2*PI,c=Math.cos(a),n=Math.sin(a);K.box("tin",wx+c*1.2,WH+.45+n*1.2,wz-.6,1.1,.33,.02,0,.35,a);}K.cyl("galv",wx,WH+.45,wz-.6,1.72,1.72,.05,24,PI/2,0,true);K.cyl("galv",wx,WH+.45,wz-.6,.72,.72,.05,18,PI/2,0,true);S.b("galv",wx-.2,wx+.2,WH+.2,WH+.7,wz-.45,wz+.4);K.bar("galv",wx,WH+.5,wz+.4,wx,WH+.55,wz+2.2,.05);S.b("redP",wx-.015,wx+.015,WH+.05,WH+1.1,wz+1.8,wz+2.9);
      K.solid(wx-1.3,wx+1.3,wz-1.3,wz+1.3,0,2.2);K.cyl("galv",wx+3.8,.36,wz,1.5,1.5,.72,22);K.cyl("water",wx+3.8,.7,wz,1.42,1.42,.03,22);K.solid(wx+2.4,wx+5.2,wz-1.4,wz+1.4,0,.75);K.rod("galv",wx,.9,wz,wx+2.6,.9,wz,.03);K.rod("galv",wx+2.6,.9,wz,wx+2.6,.72,wz,.03);
      S.tired();yield;
      // ---- the house: logs on a stone foot, a porch the length of it, a chimney of field stone
      const h=HS,f=.45,win=(c,w,o)=>Object.assign({c,w:w||1.1,y0:f+.95,y1:f+2.2,is:"win",panes:[2,2]},o);
      S.b("stone",h.x0-.1,h.x1+.1,0,f-.02,h.z0-.1,h.z1+.1);K.solid(h.x0-.1,h.x1+.1,h.z0-.1,h.z1+.1,-.2,f-.1);
      S.walls({k:"log",in:"plasterIn",x0:h.x0,x1:h.x1,z0:h.z0,z1:h.z1,y0:f,y1:f+2.75,t:.24,skirt:"soffit",trim:"green",f:[win(-44),{c:-39.8,w:1.02,y0:f,y1:f+2.15,is:"door",hex:0x3d2a1c,label:"The house"},win(-41.8,.9),win(-35.6,1.4,{panes:[3,2]}),win(-32.4)],b:[win(-43.4),win(-38.9,.6,{y0:f+1.4,panes:[1,2]}),win(-34.9),{c:-31.6,w:.95,y0:f,y1:f+2.15,is:"door",hex:0x3d2a1c,label:"Kitchen"}],l:[win(-7)],r:[win(-11.2),win(-7.6,.9)]});
      S.gable({k:"shake",under:"soffit",x0:h.x0,x1:h.x1,z0:h.z0,z1:h.z1,y:f+2.75,rise:2.5,axis:"x",over:.35,rake:.6,gable:"red",gin:"plasterIn",wt:.24});
      for(const x of [h.x0-.02,h.x1+.02])for(const [a,b] of [[h.z0,h.z1]])for(let i=0;i<11;i++)for(const z of [a,b])K.cyl("wood",x+(x<-40?-.12:.12),f+.13+i*.25,z+.12*(z===a?1:-1),.12,.12,.26,8,0,PI/2);
      const pz=h.z0-2.5;S.b("stone",h.x0-.1,h.x1+.1,0,.3,pz,h.z0-.1);S.floor("floor",h.x0-.1,h.x1+.1,pz-.1,h.z0-.06,f,.12);for(const x of [-45.8,-42.6,-38.6,-34.4,-30.2]){K.cyl("wood",x,f+1.18,pz+.12,.1,.12,2.36,9);K.solid(x-.1,x+.1,pz,pz+.24,f,f+2.4);}K.bar("wood",h.x0-.4,f+2.42,pz+.12,h.x1+.4,f+2.42,pz+.12,.16,.2);S.slab("shake",[[h.x0-.6,f+3.08,h.z0+.2],[h.x1+.6,f+3.08,h.z0+.2],[h.x1+.6,f+2.5,pz-.45],[h.x0-.6,f+2.5,pz-.45]],.1,"soffit");
      S.rail("wood",[[-45.8,pz+.12],[-42.6,pz+.12]],f,.9,.16,.03);S.rail("wood",[[-42.6,pz+.12],[-40.9,pz+.12]],f,.9,.16,.03);S.rail("wood",[[-38.6,pz+.12],[-34.4,pz+.12]],f,.9,.16,.03);S.rail("wood",[[-34.4,pz+.12],[-30.2,pz+.12]],f,.9,.16,.03);for(let i=0;i<2;i++){S.b("floor",-40.9,-38.6,i*.15,.15+i*.15,pz-.7+i*.32,pz-.38+i*.32,2);}
      S.chimney("stone",h.x0-.45,-10.4,0,f+6.2,.95,1.7,"conc");S.lantern(-41.0,f+1.95,h.z0-.14);S.lampAt(-41.0,f+2,h.z0-.7);S.lantern(-31.0,f+1.95,h.z1+.14);
      for(const x of [-37.4,-33.2]){const Q=S.sub(x,f,h.z0-.85,2);Q.b("wood",-.32,.32,.38,.43,-.3,.3,1);for(const e of [-.3,.3]){Q.b("wood",e-.03,e+.03,0,.62,.2,.26);Q.b("wood",e-.03,e+.03,0,1.15,-.32,-.26);Q.b("wood",e-.04,e+.04,.62,.66,-.3,.32);Q.bar("wood",e,.04,-.46,e,.04,.42,.05);}for(let i=0;i<5;i++)Q.b("wood",-.25+i*.11,-.2+i*.11,.43,1.12,-.3,-.27);Q.b("wood",-.32,.32,1.08,1.16,-.32,-.26);Q.seat(0,.43,.05,"chair");}
      // ---- the bunkhouse
      const b=BK,g=.35,bw=(c,o)=>Object.assign({c,w:.95,y0:g+1,y1:g+2.05,is:"win",panes:[2,2]},o);S.b("conc",b.x0-.1,b.x1+.1,0,g-.02,b.z0-.1,b.z1+.1);K.solid(b.x0-.1,b.x1+.1,b.z0-.1,b.z1+.1,-.2,g-.1);
      S.walls({k:"boardIn",in:"boardIn",x0:b.x0,x1:b.x1,z0:b.z0,z1:b.z1,y0:g,y1:g+2.55,t:.16,corner:"wood",skirt:false,trim:"white",f:[bw(-43.2),{c:-38.2,w:1,y0:g,y1:g+2.12,is:"door",hex:0x2f4a3a,label:"Bunkhouse"},bw(-36.2),bw(-33.2)],b:[bw(-42.4),bw(-38.2),bw(-34)],l:[bw(16)],r:[]});
      S.gable({k:"roof",under:"soffit",x0:b.x0,x1:b.x1,z0:b.z0,z1:b.z1,y:g+2.55,rise:1.7,axis:"x",over:.35,rake:.4,gable:"boardIn",wt:.16,t:.09});S.b("floor",-40.4,-36,.0,g,b.z0-1.5,b.z0-.1);K.plat(-40.4,-36,b.z0-1.5,b.z0-.1,g);S.b("floor",-39.4,-37,0,.17,b.z0-1.85,b.z0-1.5,2);for(const x of [-40.3,-36.1])S.post("wood",x,b.z0-1.4,g,g+2.3,.11,1);S.slab("roof",[[-40.8,g+2.66,b.z0+.1],[-35.6,g+2.66,b.z0+.1],[-35.6,g+2.3,b.z0-1.75],[-40.8,g+2.3,b.z0-1.75]],.08,"soffit");K.cyl("iron",-32.6,g+3.9,17.6,.09,.09,2.8,8);K.cyl("iron",-32.6,g+5.35,17.6,.18,.1,.14,8);S.lantern(-37.2,g+1.9,b.z0-.12);S.lampAt(-37.2,g+1.9,b.z0-.7);
      S.f("bench",-34.2,0,b.z0-.45,PI,{len:1.9,back:false});
      // the yard: a hitching rail, a lamp on a pole, a grindstone, firewood, a wagon with one wheel off
      for(const x of [-6,-2.6])S.post("wood",x,-21,0,1.1,.14,1);K.cyl("wood",-4.3,1.02,-21,.06,.06,4,8,0,PI/2);K.solid(-6,-2.6,-21.1,-20.9,.6,1.1);
      for(const [x,z] of [[8,-14],[-22,2]]){K.cyl("wood",x,3.6,z,.1,.14,7.2,8);K.solid(x-.14,x+.14,z-.14,z+.14,0,7);K.bar("iron",x,6.9,z,x-1.1,7.1,z,.05);K.cyl("iron",x-1.2,7.0,z,.1,.3,.18,12,0,0,true);K.cyl("lamp",x-1.2,6.93,z,.13,.13,.05,10);S.lampAt(x-1.2,6.9,z);}
      for(let j=0;j<5;j++)for(let i=0;i<13;i++)K.cyl(H(i,j,3)>.5?"wood":"rail",-29.2+.02*H(i,j,5),.1+j*.17,-12+i*.19+(j%2)*.09,.085,.085,.5,6,0,PI/2);K.solid(-29.5,-28.9,-12.2,-9.4,0,.9);
      {const Q=S.sub(-14,0,18,0);Q.b("wood",-1,1,.95,1.05,-1.9,1.9,1);for(const e of [-1,1]){Q.b("rail",e*1-.03,e*1+.03,1.05,1.5,-1.9,1.9);for(const z of [-1.2,1.2]){if(e>0&&z>0)continue;Q.cyl("iron",e*1.12,.55,z,.55,.55,.05,18,"x");Q.cyl("wood",e*1.12,.55,z,.12,.12,.16,10,"x");for(let i=0;i<4;i++)Q.bar("wood",e*1.12,.55+Math.sin(i*PI/4)*.5,z+Math.cos(i*PI/4)*.5,e*1.12,.55-Math.sin(i*PI/4)*.5,z-Math.cos(i*PI/4)*.5,.04);}}Q.b("wood",.95,1.25,0,.95,1.1,1.3);for(let i=0;i<4;i++){const [x,y,z]=[[-.84,0,-1.45],[-.32,0,-1.41],[.2,0,-1.47],[-.55,.44,-1.4]][i];Q.b(i%2?"hay":"hayB",x,x+.5,1.05+y,1.49+y,z,z+1.08);}}
    },
    *rooms(S){
      const K=S.K,B=BN,bx=(B.x0+B.x1)/2;
      S.paints({floor:[0x86694a,"plank"],dirt:[0x7d6a50,"adobe"],wood:0x7c6146,woodD:0x5d4732,boardIn:[0x8d7355,"board"],plasterIn:0xd9d0bb,trim:0xe4dfd1,hay:0xc3a24c,hayB:0xb3913f,iron:0x2b2d2f,steel:0x7c8387,galv:0xa9afb1,leather:0x6a3d22,rope:0xb8a070,stone:[0x8f897c,"rubble"],rug:[0x8a3a30,"rug"],rugB:0x2f4458,tin:0x9aa2a5,fire:0x3a1c10});
      S.glow("lamp",0xffe2ad,1.2);S.glow("ember",0xff7a30,1.2,true);
      // the barn: an aisle, four stalls a side, a tack room, the hay over them
      S.floor("dirt",B.x0+.2,B.x1-.2,B.z0+.02,B.z1-.02,.05,.06);const a0=bx-2.1,a1=bx+2.1,Zs=[0,4.1,8.2,12.3,16.4,20.5];
      for(const z of [B.z0+.25,...Zs,B.z1-.25])for(const x of [a0,a1])S.post("wood",x,z,.05,B.y+2.6,.2,1);
      for(const s of [-1,1]){const x=s<0?a0:a1,out=s<0?B.x0+.2:B.x1-.2,l=Math.min(x,out),r=Math.max(x,out);S.floor("floor",l-(s>0?.12:0),r+(s<0?.12:0),s<0?B.z0+.2:B.z0+4.2,B.z1-.2,B.loft,.09);for(let z=B.z0+.9;z<B.z1;z+=1.1)S.b("woodD",l,r,B.loft-.27,B.loft-.09,z-.04,z+.04);S.b("wood",x-.1,x+.1,B.loft-.36,B.loft-.09,B.z0+.2,B.z1-.2);
        for(let i=0;i<5;i++){const z0=Zs[i],z1=Zs[i+1];if(s>0&&i===4)continue;if(i<4||s<0)for(let j=0;j<6;j++)S.b("boardIn",l,r,.1+j*.24,.32+j*.24,z1-.03,z1+.03);K.solid(l,r,z1-.05,z1+.05,.05,1.5);
          // the half doors, one of them open
          const open=(i+(s>0?1:0))%3===2,g=[z0+.12,z0+1.1,z1-.12];S.b("boardIn",x-.03,x+.03,.1,1.45,g[1],g[2]);K.solid(x-.05,x+.05,g[1],g[2],.05,1.5);if(open){S.b("woodD",s<0?x-1.02:x,s<0?x:x+1.02,.12,1.4,z0+.1,z0+.15);}else{S.b("woodD",x-.03,x+.03,.12,1.4,g[0],g[1]);K.solid(x-.05,x+.05,g[0],g[1],.05,1.45);K.bar("wood",x-s*.04,.2,g[0]+.05,x-s*.04,1.32,g[1]-.05,.09,.03);}
          S.b("wood",x-.05,x+.05,1.45,1.53,z0+.1,z1-.1);S.b("hay",l+.2,r-.2,.05,.14,z0+.3,z1-.3);S.b("galv",s<0?out:out-.35,s<0?out+.35:out,.7,1.0,z0+1.4,z0+2.4);for(let k=0;k<4;k++)K.box("hayB",(s<0?out+.18:out-.18),1.02,z0+1.55+k*.24,.3,.14,.22,k);}}
      // tack: saddles on their rails, bridles, a bench with an anvil at the back
      const tx=B.x1-.2;S.wall({k:"boardIn",in:"boardIn",x0:a1,x1:tx,z0:Zs[4]+.02,z1:Zs[4]+.02,y0:.05,y1:B.loft-.1,t:.08,s:1,soft:true});for(let i=0;i<3;i++){const z=17.4+i*1.15,y=1.15;S.b("wood",tx-.7,tx,y,y+.08,z-.04,z+.04);const G=new THREE.CylinderGeometry(.27,.27,.5,12,1,false,-PI/2,PI);G.rotateZ(PI/2);G.scale(1,.8,1);G.translate(tx-.4,y-.02,z);K.put("leather",G);S.b("leather",tx-.68,tx-.62,y+.18,y+.34,z-.09,z+.09);S.b("leather",tx-.2,tx-.12,y+.2,y+.4,z-.16,z+.16);for(const e of [-1,1]){S.b("leather",tx-.5,tx-.3,y-.5,y+.02,z+e*.26-.015,z+e*.26+.015);S.b("woodD",tx-.47,tx-.33,y-.6,y-.5,z+e*.26-.05,z+e*.26+.05);}}
      for(let i=0;i<5;i++){K.cyl("rope",a1+.6+i*.55,1.75,Zs[4]+.14,.16,.16,.05,14,PI/2,0,true);K.cyl("rope",a1+.6+i*.55,1.72,Zs[4]+.16,.13,.13,.05,14,PI/2,0,true);S.b("iron",a1+.57+i*.55,a1+.63+i*.55,1.9,1.94,Zs[4]+.1,Zs[4]+.2);}
      S.b("wood",a1+.4,a1+2.6,.82,.9,23.1,23.75,1);for(const x of [a1+.5,a1+2.5])S.b("wood",x-.05,x+.05,.05,.82,23.2,23.7);S.b("iron",a1+.9,a1+1.3,.9,1.12,23.3,23.5);S.b("iron",a1+.8,a1+1.42,1.05,1.13,23.33,23.47);S.drum(0x7f888b,tx-.5,23.2,.05);
      // up to the hay: steep, against the front, over the first bay on the right
      S.stair({x:B.x1-1.0,z:B.z0+1.15,to:"z+",w:1,y0:.05,y1:B.loft,run:3.2,riser:.2,k:"wood",tread:"floor",rail:[1,0]});
      const stack=(x,z,nx,nz,ny,q)=>{for(let y=0;y<ny;y++)for(let i=0;i<nx;i++)for(let j=0;j<nz-(y>1?1:0);j++)K.box((i+j+y)%2?"hay":"hayB",x+i*1.02+.02*H(i,y,j),B.loft+.24+y*.47,z+j*.52+(y%2)*.05,.98,.45,.5,(H(i,j,y+q)-.5)*.06);K.solid(x-.5,x+nx*1.02-.5,z-.25,z+nz*.52-.25,B.loft,B.loft+ny*.47);};
      stack(B.x0+.85,1,3,11,3,1);stack(B.x0+.85,14,3,9,4,5);stack(a1+1.5,9,3,9,3,9);stack(a1+1.5,18.5,3,6,4,3);for(const [x,za] of [[a0+.12,B.z0+.4],[a1-.12,B.z0+4.4]]){S.rail("wood",[[x,za],[x,5.2]],B.loft,1,1.5);S.rail("wood",[[x,6.3],[x,B.z1-.4]],B.loft,1,1.5);}
      // (and a bridge over the aisle from the one loft to the other)
      S.floor("floor",a0+.1,a1-.1,5.2,6.3,B.loft,.07);for(const z of [5.28,6.22]){S.b("woodD",a0-.05,a1+.05,B.loft-.27,B.loft-.07,z-.05,z+.05);S.rail("wood",[[a0+.12,z],[a1-.12,z]],B.loft,1,1.5);}
      for(const z of [2,12,21]){S.pendant(bx,9.2,z,4.6);S.lampAt(bx,4.4,z);}S.light(B.x0+.22,B.x1-.22,.07,9,B.z0+.2,B.z1-.2,[[bx,4.4,2,1.6],[bx,4.4,12,1.6],[bx,4.4,21,1.6]]);
      for(let z=B.z0+2;z<B.z1;z+=3.7){K.bar("wood",B.x0+.2,B.y+.2,z,B.x1-.2,B.y+.2,z,.14,.2);for(const s of [-1,1]){K.bar("woodD",bx+s*7.4,B.y+.1,z,bx+s*5.05,B.y+2.85,z,.1,.14);K.bar("woodD",bx+s*5.05,B.y+2.85,z,bx,B.y+4.95,z,.1,.14);}}
      S.tired();yield;
      // ---- the house
      const h=HS,f=.45,C1=-37.6,C2=-9.2;S.floor("floor",h.x0+.24,h.x1-.24,h.z0+.24,h.z1-.24,f+.01,.05);S.b("plasterIn",h.x0+.2,h.x1-.2,f+2.75,f+2.81,h.z0+.2,h.z1-.2);for(let x=h.x0+1.4;x<h.x1;x+=1.6)S.b("woodD",x-.07,x+.07,f+2.59,f+2.75,h.z0+.24,h.z1-.24);
      const pt=(x0,z0,x1,z1,holes)=>S.wall({k:"plasterIn",in:"plasterIn",x0,z0,x1,z1,y0:f,y1:f+2.75,t:.1,s:1,trim:"wood",holes});
      pt(C1,h.z0+.26,C1,h.z1-.26,[{c:-12.2,w:1.4,y0:f,y1:f+2.15,is:"open"}]);pt(h.x0+.26,C2,C1,C2,[{c:-41.4,w:.9,y0:f,y1:f+2.08,is:"door",hex:0x6a4a30,label:"Bedroom"},{c:-38.6,w:.8,y0:f,y1:f+2.08,is:"door",hex:0x6a4a30,label:"Bath"}]);pt(-39.9,C2+.1,-39.9,h.z1-.26);
      // before the fire
      S.b("stone",h.x0+.24,h.x0+.75,f,f+1.25,-11.4,-9.42);S.b("stone",h.x0+.24,h.x0+.62,f+1.25,f+2.75,-11.2,-9.6,1);S.b("woodD",h.x0+.24,h.x0+.9,f+1.25,f+1.36,-11.5,-9.32);S.b("fire",h.x0+.74,h.x0+.765,f+.06,f+.8,-10.9,-9.9);for(let i=0;i<3;i++)K.cyl("woodD",h.x0+.82+i*.05,f+.13+i*.1,-10.4,.06,.06,.7,7,PI/2);S.b("ember",h.x0+.77,h.x0+.8,f+.08,f+.3,-10.7,-10.1);
      S.f("sofa",-42.3,f,-10.4,-PI/2,{len:2,tone:"warm"});S.f("armchair",-44.2,f,-12.8,-PI*.0,{tone:"warm"});S.b("rug",-44.6,-42.9,f+.01,f+.025,-11.8,-9.6);S.f("coffee",-43.6,f+.02,-10.5,PI/2,{len:1});S.f("lamp",-45.2,f,-13.2,0,{});S.f("shelf",-39.97,f,-9.45,PI,{len:1.5,h:1.9,deep:.35});S.books(-40.6,-39.5,f+.83,-9.52,.18,3);
      // the kitchen
      S.cabinets(-34.2,f,h.z1-.6,2,3,{sink:.2,wall:0});S.stove(-36.4,f,h.z1-.62,2);S.fridge(h.x1-.66,f,-12.6,1*3);S.f("table",-34.2,f,-10.4,0,{len:1.8,deep:.95,seats:6,tone:"warm"});K.cyl("tin",-33.9,f+.86,-10.3,.06,.08,.24,10);
      // the rancher's room, the bath
      S.f("bed",-44.6,f,-7.1,-PI/2,{len:2.05,wide:1.5,tone:"warm"});S.f("wardrobe",-41.2,f,h.z1-.6,PI,{len:1.3});S.f("chair",-40.6,f,-8.4,-PI/2,{});S.toilet(-38.2,f,h.z1-.62,2);S.basin(-39.5,f,-7,1);S.b("china",-39.3+.0,-37.9,f,f+.02,-8.8,-8.5);
      for(const [x,z,l] of [[-42,-11.6,1.2],[-34,-10.4,1.2],[-43.4,-7,.8],[-38.8,-7.2,.6]]){S.pendant(x,f+2.6,z,.35);S.lampAt(x,f+2,z);}
      S.light(h.x0+.27,C1-.02,f+.03,f+2.73,h.z0+.27,C2-.02,[[-42,f+2.2,-11.6,1.2],[h.x0+1.2,f+.5,-10.4,.7]]);S.light(C1+.12,h.x1-.27,f+.03,f+2.73,h.z0+.27,h.z1-.27,[[-34,f+2.2,-10.4,1.3]]);S.light(h.x0+.27,-40,f+.03,f+2.73,C2+.12,h.z1-.27,[[-43.4,f+2.2,-7,1]]);S.light(-39.78,C1-.02,f+.03,f+2.73,C2+.12,h.z1-.27,[[-38.8,f+2.2,-7.2,.8]]);
      // ---- the bunkhouse: eight beds, a stove, a table with a game on it
      const b=BK,g=.35;S.floor("floor",b.x0+.16,b.x1-.16,b.z0+.16,b.z1-.16,g+.01,.05);S.b("boardIn",b.x0+.1,b.x1-.1,g+2.55,g+2.6,b.z0+.1,b.z1-.1);
      for(const [x,z,q] of [[-43.0,17.7,1],[-40.6,17.7,1]])S.bunk(x,g,z,q);S.bunk(-44.2,g,14.6,0);S.bunk(-41.8,g,14.6,0,2);
      S.f("table",-36.6,g,16.7,0,{len:1.5,deep:.9,seats:4,tone:"warm"});for(let i=0;i<6;i++)K.box("trim",-36.9+i*.12,g+.75,16.7+(H(i,1,1)-.5)*.3,.06,.004,.09,i);K.cyl("iron",-32.6,g+.42,17.6,.28,.34,.84,12);K.cyl("iron",-32.6,g+1.7,17.6,.09,.09,1.7,8);K.solid(-32.95,-32.25,17.25,17.95,g,g+.9);S.b("ember",-32.72,-32.48,g+.3,g+.42,17.24,17.27);S.f("locker",-31.97,g,14.9,-PI/2,{n:4});
      // (coats on their pegs between the windows, a hat on the last)
      S.b("wood",-35.55,-33.85,g+1.66,g+1.78,13.18,13.21);for(const [i,k] of ["leather","rugB","blanketC"].entries())S.coat(k,-35.3+i*.5,g+1.7,13.21,0,.92+.1*(i%2),i+3);S.paint("blanketC",0x5a4a38);K.bar("iron",-33.98,g+1.7,13.2,-33.98,g+1.72,13.3,.022);K.cyl("leather",-33.98,g+1.66,13.33,.17,.17,.02,16,PI/2-.25);K.cyl("leather",-33.98,g+1.68,13.39,.075,.09,.11,12,PI/2-.25);
      S.pendant(-36.6,g+2.5,16.7,.6);S.lampAt(-36.6,g+1.9,16.7);S.light(b.x0+.18,b.x1-.18,g+.03,g+2.53,b.z0+.18,b.z1-.18,[[-36.6,g+1.9,16.7,1.4]]);
    },
    crew:[{id:"boss",job:"rancher",x:-37,z:-15.4,y:.45,face:PI*.95,archetype:"resident",hours:[6,20.5]},{id:"wrangler",job:"ranch hand",x:44,z:21,face:-PI*.6,hours:[6,18.5]},{id:"barn",job:"ranch hand",x:19.2,z:7,y:.05,face:PI,in:1,hours:[6,18.5]},{id:"cook",job:"ranch cook",x:-35.4,z:-6.9,y:.46,face:0,in:1,archetype:"resident",hours:[5.5,21]},{id:"yard",job:"ranch hand",x:-5,z:-19.6,face:PI*.1,hours:[7,19]}]
  });

  /* ---- THE WINERY. Stone, cut into nothing: a long cellar with a tasting room at its end, a crush pad under a roof, and the rows
     it all comes from between it and the road. ---- */
  const WN={x0:-15,x1:13,z0:8,z1:21,y:4.4,t:.5},WS=-5;
  // the vine, painted: a shoot's leaves (16 to a square, u 0 to .75), a bunch of grapes (the strip beside them), and plain wood (its foot)
  let VINE=null;
  function vineSkin(){
    if(VINE)return VINE;const n=C.deviceClass==="phone"?192:384,t=C.airfieldParts.canvasTex(n*4/3,n,x=>{const W=n;x.clearRect(0,0,W*4/3,W);
      for(let i=0;i<16;i++){const X=W*(.13+.247*(i%4)+.08*(H(i,1,21)-.5)),Y=W*(.13+.247*Math.floor(i/4)+.08*(H(i,2,21)-.5)),r=W*(.118+.022*H(i,3,21)),v=176+70*H(i,4,21);x.save();x.translate(X,Y);x.rotate((H(i,5,21)-.5)*2.6);x.fillStyle="rgb("+v+","+v+","+v+")";x.beginPath();x.moveTo(0,-r*.5);
          for(const [a,b,c,d] of [[-.35,-.98,-.62,-.72],[-.6,-.42,-.98,-.3],[-1.0,.1,-.62,.2],[-.7,.55,-.34,.62],[-.1,.72,0,1.02],[.1,.72,.34,.62],[.7,.55,.62,.2],[1.0,.1,.98,-.3],[.6,-.42,.62,-.72],[.35,-.98,0,-.5]])x.quadraticCurveTo(a*r,b*r,c*r,d*r);x.closePath();x.fill();
          x.strokeStyle="rgba(255,255,255,.35)";x.lineWidth=Math.max(1,W/256);x.beginPath();for(const [a,b] of [[0,.9],[-.8,-.25],[.8,-.25],[-.5,.5],[.5,.5]]){x.moveTo(0,-r*.45);x.lineTo(a*r,b*r);}x.stroke();x.restore();}
      // (berries, the near ones last)
      for(let i=0;i<46;i++){const u=(i%23)/23,w=(1-u*.78)*W*.105,X=W*1.17+(H(i,1,22)-.5)*2*w,Y=W*(.07+.66*u),r=W*.034,g=x.createRadialGradient(X-r*.35,Y-r*.4,r*.1,X,Y,r);g.addColorStop(0,"#fff");g.addColorStop(.35,i<23?"#8a8a8a":"#c4c4c4");g.addColorStop(1,i<23?"#4a4a4a":"#6e6e6e");x.fillStyle=g;x.beginPath();x.arc(X,Y,r,0,7);x.fill();}
      x.fillStyle="#fff";x.fillRect(W*1.06,W*.86,W*.26,W*.14);},false);
    t.name="vine leaves";t._shared=true;return VINE=Object.assign(new THREE.MeshLambertMaterial({map:t,alphaTest:.42,vertexColors:true,side:THREE.DoubleSide,name:"vine leaves"}),{_shared:true});
  }
  // cards of it: where in the picture a piece's own uv goes
  const onVine=(g,what)=>{const U=g.attributes.uv,[a,b,c,d]=what==="leaf"?[0,.75,0,1]:what==="bunch"?[.78,.98,.2,.97]:[.88,.9,.05,.07];for(let i=0;i<U.count;i++)U.setXY(i,a+(b-a)*U.getX(i),c+(d-c)*U.getY(i));return g;},
    vineCard=(x,y,z,s,a,b,what,h)=>onVine(new THREE.PlaneGeometry(s,h||s),what||"leaf").rotateX(b).rotateY(a).translate(x,y,z);
  F.site({id:"winery",name:"Old Ford Winery",note:"the red is good, the white is honest",icon:"bar",town:6,x:-1330,z:528,q:2,w:120,d:88,door:[-10,2],
    ground:[["gravel",[{path:[[0,-72],[0,-20],[0,0]],half:3.1},{x:4,z:1,w:46,d:10},{path:[[17,2],[27,9],[27,17]],half:4}]],["terrace",[{x:-10,z:3.4,w:11,d:8.4}]]],
    *shell(S){
      const K=S.K,W=WN,mx=(W.x0+W.x1)/2,mz=(W.z0+W.z1)/2;
      S.paints({stone:[0xa89a80,"rubble"],lime:[0xddd3bd,"adobe"],trim:0x5d4a35,quoin:[0xb8ad95,"stone"],roof:[0x8d4c33,"shingle"],soffit:0x5b4631,wood:0x6b5138,woodL:0x9a7a54,iron:0x2b2d2f,steel:0xb4babd,steelD:0x868d91,conc:[0x9d978a,"conc"],floor:[0x86694a,"plank"],roofM:[0x72797b,"seam"],white:0xe4dfd1,oak:0x8f6a42,hoop:0x3a3c3e,grape:0x4a2742});
      S.glow("lamp",0xffe2ad,1.2);
      const win=(c,o)=>Object.assign({c,w:1,y0:1.25,y1:2.75,is:"win",panes:[2,3]},o);
      S.b("conc",W.x0-.1,W.x1+.1,0,.16,W.z0-.1,W.z1+.1);S.K.solid(W.x0-.1,W.x1+.1,W.z0-.1,W.z1+.1,-.2,.1);
      S.walls({k:"stone",in:"lime",x0:W.x0,x1:W.x1,z0:W.z0,z1:W.z1,y0:.16,y1:W.y,t:W.t,skirt:false,case:.14,
        f:[win(-12.9,{w:1.4,y0:.9,panes:[3,3]}),{c:-10,w:1.5,y0:.16,y1:2.75,is:"pair",hex:0x3b4a35,label:"Tasting room"},win(-7.1,{w:1.4,y0:.9,panes:[3,3]}),win(-1.6,{w:.7,y0:2.1,y1:2.9,panes:[2,1]}),win(1.2,{w:.7,y0:2.1,y1:2.9,panes:[2,1]}),{c:5.2,w:2.7,y0:.16,y1:3.2,is:"open"},win(10,{w:.7,y0:2.1,y1:2.9,panes:[2,1]})],
        b:[win(-12.5),win(-8),win(-1,{w:.7,y0:2.1,y1:2.9,panes:[2,1]}),win(4,{w:.7,y0:2.1,y1:2.9,panes:[2,1]}),win(9,{w:.7,y0:2.1,y1:2.9,panes:[2,1]})],l:[win(11),win(18)],r:[{c:14.5,w:2.4,y0:.16,y1:3.1,is:"open"}]});
      for(const x of [W.x0,W.x1])for(const z of [W.z0,W.z1])for(let i=0;i<10;i++){const a=i%2?.62:.38,b=i%2?.38:.62,y=.16+i*.424;S.b("quoin",x-(x===W.x0?.04:a),x+(x===W.x0?a:.04),y,y+.41,z-(z===W.z0?.04:b),z+(z===W.z0?b:.04));}
      S.gable({k:"roof",under:"soffit",x0:W.x0,x1:W.x1,z0:W.z0,z1:W.z1,y:W.y,rise:4.4,axis:"x",over:.55,rake:.35,gable:"stone",gin:"lime",wt:W.t});
      // the great doors, open on their straps, and the arch of cut stone over them
      for(const s of [-1,1]){const a=5.2+s*1.35,Q=(x0,x1,y0,y1,k,z0,z1)=>S.b(k,Math.min(x0,x1),Math.max(x0,x1),y0,y1,W.z0+z0,W.z0+z1);Q(a,a+s*1.33,.2,3.15,"woodL",-.11,-.05);for(const y of [.55,1.7,2.8])Q(a,a+s*1.2,y,y+.08,"iron",-.125,-.11);for(let i=1;i<6;i++)Q(a+s*i*.222-.004,a+s*i*.222+.004,.2,3.15,"wood",-.114,-.11);K.solid(Math.min(a,a+s*1.33),Math.max(a,a+s*1.33),W.z0-.12,W.z0-.04,0,3.2);}
      for(let i=0;i<9;i++)K.box("quoin",5.2+(i-4)*.36,3.47,W.z0-.05,.34,.5,.16,0,0,(i-4)*-.045);
      // the loft window in the end wall, and a dove's hole over it
      for(const [x,s] of [[W.x0,-1]]){const u=(a,b)=>s<0?[x-b,x-a]:[x+a,x+b];const [a,b]=u(-.02,.05);S.b("trim",a,b,5.2,6.75,mz-.75,mz+.75);const [c,d]=u(.0,.065);S.b("glass",c,d,5.3,6.65,mz-.64,mz-.03);S.b("glass",c,d,5.3,6.65,mz+.03,mz+.64);}
      S.b("trim",-5.1,1.5,3.12,4.18,W.z0-.09,W.z0);S.board(-1.8,3.65,W.z0-.105,6.4,.92,PI,(x,w,h)=>{x.fillStyle="#ece4cf";x.fillRect(0,0,w,h);T(x,"OLD FORD WINERY",w/2,h*.4,w*.92,h*.54,"#4a1a24","700 $px Georgia, serif");T(x,"CELLAR  &  TASTING ROOM",w/2,h*.8,w*.62,h*.21,"#5a4636","600 $px Georgia, serif");});
      S.lantern(-11.35,2.35,W.z0-.18);S.lantern(-8.65,2.35,W.z0-.18);S.lampAt(-10,2.6,W.z0-.8);S.lantern(7.1,2.5,W.z0-.18);S.lampAt(5.2,3,W.z0-1);
      // a pergola before it, the oldest vine of the place grown over the top
      for(const x of [-15,-11.7,-8.3,-5]){S.post("wood",x,-.6,.0,2.7,.18,1);K.bar("wood",x,2.79,-.9,x,2.79,W.z0+.02,.12,.18);}for(const z of [-.6,3.4])K.bar("wood",-15.4,2.96,z,-4.6,2.96,z,.14,.16);for(let i=0;i<16;i++)S.b("wood",-15.3+i*.71,-15.24+i*.71,3.04,3.14,-1,W.z0-.05);
      for(const x of [-13.2,-9.9,-6.7]){S.barrel(x,.44,2.2,.3,.88);K.cyl("woodL",x,.9,2.2,.48,.48,.05,18);K.solid(x-.3,x+.3,1.9,2.5,0,.92);for(const a of [0,2.1,4.2]){const X=x+Math.sin(a)*.85,Z=2.2+Math.cos(a)*.85;K.cyl("woodL",X,.62,Z,.17,.17,.05,12);for(const [u,v] of [[-.1,-.1],[.1,-.1],[0,.12]])K.bar("iron",X+u,.6,Z+v,X+u*1.7,.03,Z+v*1.7,.025);S.seat(X,0,Z,Math.atan2(x-X,2.2-Z),"stool",.65);}}
      S.tired();yield;
      // the crush pad: a slab, a tin roof on posts, tanks standing in a row, the press
      const p0=W.x1+.02,p1=W.x1+11,q0=8.6,q1=20.6;S.b("conc",p0,p1,0,.14,q0,q1,2);for(const x of [p0+.4,p1-.3])for(const z of [q0+.3,(q0+q1)/2,q1-.3])if(x!==p0+.4||z!==(q0+q1)/2)S.post("steelD",x,z,.14,x===p0+.4?4.7:4.15,.16,1);S.post("steelD",p0+.09,(q0+q1)/2,3.3,4.75,.16);for(const z of [q0+.3,(q0+q1)/2,q1-.3])K.bar("steelD",p0+.4,4.75,z,p1-.3,4.2,z,.14,.22);S.slab("roofM",[[p0,5.0,q0-.4],[p0,5.0,q1+.4],[p1+.5,4.35,q1+.4],[p1+.5,4.35,q0-.4]],.1,"soffit");
      for(let i=0;i<4;i++){const x=p0+3.2+i*2.05,z=q1-1.6,r=.88;K.cyl("steel",x,2.0,z,r,r,2.5,22);K.cyl("steel",x,3.42,z,.3,r,.36,22);K.cyl("steelD",x,3.68,z,.24,.24,.18,14);K.cyl("steel",x,.62,z,r,.2,.32,22);for(let j=0;j<3;j++){const a=j*2.094+.5;K.bar("steelD",x+Math.sin(a)*.6,.14,z+Math.cos(a)*.6,x+Math.sin(a)*.6,.95,z+Math.cos(a)*.6,.07);}K.cyl("steelD",x,1.35,z-r-.02,.2,.2,.05,14,PI/2);K.cyl("steelD",x,2.5,z-r-.02,.08,.08,.05,12,PI/2);K.cyl("iron",x,.5,z-.35,.05,.05,.4,8,PI/2);for(const y of [1.7,2.7])K.cyl("steelD",x,y,z,r+.012,r+.012,.03,22,0,0,true);K.solid(x-r,x+r,z-r,z+r,.14,3.7);}
      {const x=p0+4.4,z=q0+3.2;for(const s of [-1,1]){K.bar("iron",x+s*1.1,.14,z-.4,x+s*1.1,1.1,z,.09);K.bar("iron",x+s*1.1,.14,z+.4,x+s*1.1,1.1,z,.09);}K.cyl("steel",x,1.15,z,.58,.58,2.0,20,0,PI/2);for(const u of [-.7,0,.7])K.cyl("steelD",x+u,1.15,z,.6,.6,.05,20,0,PI/2);S.b("steelD",x-1.4,x-1.0,.75,1.55,z-.35,z+.35);S.b("steel",x-.9,x+.9,.24,.42,z-.5,z+.5);K.solid(x-1.4,x+1.2,z-.65,z+.65,.14,1.8);}
      for(const [x,z] of [[p0+8.3,q0+1.7],[p0+8.3,q0+3.1],[p0+9.7,q0+2.4]]){S.b("woodL",x-.6,x+.6,.14,.24,z-.6,z+.6);for(const s of [-1,1]){S.b("white",x-.58,x+.58,.24,.86,z+s*.56-.025,z+s*.56+.025);S.b("white",x+s*.56-.025,x+s*.56+.025,.24,.86,z-.58,z+.58);}S.b("grape",x-.54,x+.54,.3,.76,z-.54,z+.54);K.solid(x-.6,x+.6,z-.6,z+.6,.14,.86);}
      S.pendant(p0+5.5,4.5,q0+4,.6);S.lampAt(p0+5.5,3.8,q0+4);
      // low walls of the same stone each side of the way in, the name on one
      for(const s of [-1,1]){S.b("stone",s<0?-8.6:4.2,s<0?-4.2:8.6,0,1.05,-42.4,-41.9,1);S.b("quoin",s<0?-8.7:4.3,s<0?-4.3:8.7,1.05,1.15,-42.46,-41.84);S.b("quoin",s*3.95-.35,s*3.95+.35,0,1.6,-42.5,-41.8,1);S.b("quoin",s*3.95-.42,s*3.95+.42,1.6,1.7,-42.57,-41.73);K.cyl("lamp",s*3.95,1.9,-42.15,.13,.13,.24,10);K.cyl("iron",s*3.95,2.06,-42.15,.05,.18,.1,10);S.lampAt(s*3.95,1.9,-42.15);}
      S.board(-6.2,.62,-42.42,4,.66,PI,(x,w,h)=>{T(x,"OLD FORD WINERY",w/2,h*.55,w*.95,h*.72,"#2b211a","700 $px Georgia, serif");},{clear:1});
      // the rows, on their wires, with a rose at the end of each as is the custom
      const list=[],posts=[],end=[];for(const s of [-1,1])for(let i=0;i<20;i++){const x=s*(6.4+i*2.55);if(Math.abs(x)>56)continue;const z0=-39,z1=s>0&&x<26?-8:-6;for(let z=z0;z<z1;z+=2){if(H(x*10|0,z,5)>.975)continue;list.push([x+(H(x*9|0,z,1)-.5)*.1,z+1,H(x*9|0,z,2)>.5?0:PI,.92+.2*H(x*9|0,z,3)]);}for(let z=z0;z<=z1;z+=6)posts.push([x,z]);end.push([x,z0-.7]);K.solid(x-.16,x+.16,z0-.1,z1+.1,0,1.5);for(const y of [.8,1.25,1.62])K.rod("steelD",x,y,z0,x,y,z1,.008,3);}
      // two metres of a row to a piece: the stem and its arm, leaves by the shoot (a card carries sixteen, each as broad as a hand), darker ones down the middle, the grapes under them
      const few=C.deviceClass==="phone",parts=[],n=few?6:19,m=few?1:3,wood=(g)=>onVine(g,"wood");
      if(few)parts.push([wood(new THREE.PlaneGeometry(.08,.82)).rotateY(PI/2).translate(0,.41,0),0x4a3a2a]);else{parts.push([wood(new THREE.CylinderGeometry(.03,.05,.82,3,1,true)).translate(0,.41,0),0x4a3a2a],[wood(new THREE.CylinderGeometry(.025,.025,1.9,3,1,true)).rotateX(PI/2).translate(0,.82,0),0x4a3a2a]);}
      for(let i=0;i<m;i++)parts.push([vineCard((H(i,1,8)-.5)*.1,1.24+.12*(i%2),few?0:-1+(i+.5)*2.1/m,few?1.5:.86,PI/2+(H(i,2,8)-.5)*.4,(H(i,3,8)-.5)*.3,"leaf",few?.9:.86),0x46602a]);
      for(let i=0;i<n;i++){const e=i%2?1:-1,z=(i+.5)/n*2.1-1.05+(H(i,1,9)-.5)*.1,h=H(i,2,9),top=h>.8;parts.push([vineCard(top?(H(i,3,9)-.5)*.24:e*(.15+.13*H(i,3,9)),top?1.68+.08*H(i,4,9):.98+.86*h,z,(few?.84:.56)+.12*H(i,5,9),e*PI/2+(H(i,6,9)-.5)*1.0,(top?-1.1:-.25)+(H(i,7,9)-.5)*.6),[0x6f8f3f,0x5f8036,0x7d9a45,0x93a04e][Math.floor(H(i,8,9)*3.4)]]);}
      for(const [e,z] of few?[[1,-.3]]:[[1,-.42],[-1,.46],[1,.7],[-1,-.75]])parts.push([vineCard(.27*e,.9,z,few?.2:.15,e*PI/2+(z>0?.35:-.3),0,"bunch",.27),z>.6?0x6a3a62:0x55305a]);
      S.scatter(parts,list,"vines",vineSkin());const po=few?new THREE.CylinderGeometry(.045,.045,1.75,3,1,true):new THREE.BoxGeometry(.07,1.75,.07);po.translate(0,.87,0);S.scatter([[po,0x8a7a63]],posts,"vine posts");
      const bush=[[wood(new THREE.CylinderGeometry(.02,.03,.6,3,1,true)).translate(0,.3,0),0x4a3a2a]];for(let i=0;i<(few?3:7);i++){const a=i*2.4;bush.push([vineCard(Math.sin(a)*.12,.72+.16*H(i,1,12),Math.cos(a)*.12,few?.5:.38,a,(H(i,2,12)-.5)*.9),i%2?0x3f5a2a:0x4c6a31]);}
      for(const [a,b,c] of [[.2,.85,.1],[-.15,.95,.12],[.05,.8,-.22],[-.2,.72,-.1],[.1,1,0]].slice(0,few?3:5))bush.push([wood((few?new THREE.TetrahedronGeometry(.07,0):new THREE.IcosahedronGeometry(.055,0))).translate(a,b,c),0xb0303a]);S.scatter(bush,end,"roses",vineSkin());
      if(C.townKit&&C.townKit.trees){const T4=(x,z,s)=>{const p=S.w(x,z);return{x:p[0],z:p[1],s};};C.townKit.trees({root:S.A.root,y:0,list:[T4(-20,12,1.15),T4(-20.5,20,1),T4(-14,27,1.2),T4(-2,27.5,1.05),T4(9,27,1.2),T4(30,27,1.1),T4(34,6,1)],key:"winery"});}
    },
    *rooms(S){
      const K=S.K,W=WN,f=.16,t=W.t+.02;
      S.paints({floor:[0x86694a,"plank"],flag:[0x9c9485,"stone"],lime:[0xddd3bd,"adobe"],stone:[0xa89a80,"rubble"],trim:0x5d4a35,wood:0x6b5138,woodL:0x9a7a54,iron:0x2b2d2f,oak:0x8f6a42,hoop:0x3a3c3e,glassB:0x27402c,glassR:0x4a1420,label:0xe9e2cf,brass:0xa98a45,white:0xe4dfd1,steel:0xb4babd,soffit:0x5b4631,rug:[0x6d2f2a,"rug"]});S.glow("lamp",0xffe2ad,1.2);
      const x0=W.x0+t,x1=W.x1-t,z0=W.z0+t,z1=W.z1-t;
      S.floor("floor",x0,WS,z0,z1,f+.02,.05);S.floor("flag",WS,x1,z0,z1,f+.02,.05);S.floor("flag",4,6.5,W.z0,z0,f+.02,.05);S.floor("flag",x1,W.x1,13.3,15.7,f+.02,.05);
      S.wall({k:"stone",in:"lime",x0:WS,x1:WS,z0,z1,y0:f,y1:W.y,t:.3,s:-1,skirt:false,soft:true,holes:[{c:17.6,w:1.3,y0:f,y1:2.6,is:"open"},{c:11.6,w:2.2,y0:1.1,y1:2.5,is:"win",panes:[4,2]}]});for(const [k,x,d] of [["stone",WS,1],["lime",WS-.318,-1]])S.face(k,[[x,W.y,W.z0+.1],[x,W.y,W.z1-.1],[x,W.y+4.33,(W.z0+W.z1)/2]],[d,0,0]);K.solid(WS-.3,WS,z0,16.95,f,1.1);K.solid(WS-.3,WS,18.25,z1,f,8);K.solid(WS-.3,WS,z0,16.95,1.1,8);
      // the tasting room: the bar, the wall of bottles behind, tables
      S.counter(-8.2,f+.02,14.8,2,4.2,{top:"woodL",rail:"brass"});for(let i=0;i<4;i++)S.f("stool",-9.8+i*1.05,f+.02,13.7,0,{h:.72});
      for(let i=0;i<5;i++){const y=f+.9+i*.42;S.b("wood",-10.4,-6.3,y-.03,y,18.0,18.35);if(i<4)for(let j=0;j<19;j++){const X=-10.25+j*.205+.02*H(i,j,1),k=H(i,j,2)>.45?"glassB":"glassR";K.cyl(k,X,y+.11,18.18,.037,.037,.22,8);K.cyl(k,X,y+.27,18.18,.014,.026,.1,7);S.b("label",X-.026,X+.026,y+.06,y+.16,18.138,18.146);}}S.b("wood",-10.5,-10.4,f,f+2.7,17.98,18.38,1);S.b("wood",-6.3,-6.2,f,f+2.7,17.98,18.38,1);S.b("wood",-10.4,-6.3,f+.02,f+.87,18.0,18.38,1);S.b("soffit",-10.4,-6.3,f+.9,f+2.58,18.35,18.38);K.solid(-10.5,-6.2,17.98,18.38,f,f+2.7);
      for(let i=0;i<5;i++){K.cyl("white",-9.6+i*.36,1.204,14.75,.03,.03,.008,10);K.rod("white",-9.6+i*.36,1.2,14.75,-9.6+i*.36,1.29,14.75,.004,4);K.cyl("white",-9.6+i*.36,1.34,14.75,.036,.02,.1,10,0,0,true);}for(let i=0;i<3;i++){K.cyl(i===1?"glassR":"glassB",-7.3+i*.14,1.31,14.9,.037,.037,.22,8);K.cyl(i===1?"glassR":"glassB",-7.3+i*.14,1.47,14.9,.014,.026,.1,7);}
      S.f("table",-12.9,f+.02,11.3,0,{len:1.3,deep:.85,seats:4,tone:"walnut"});S.f("table",-7.1,f+.02,10.8,0,{len:1.3,deep:.85,seats:4,tone:"walnut"});S.b("rug",-11,-9.1,f+.021,f+.035,9.3,12.6);
      S.board(WS-.34,2.95,11.6,2.2,.8,-PI/2,(x,w,h)=>{x.fillStyle="#2a2018";x.fillRect(0,0,w,h);T(x,"BY THE GLASS",w/2,h*.2,w*.7,h*.2,"#e8dcc0","italic 700 $px Georgia, serif");["Old Ford Red    6","The White    5","Late Harvest    8"].forEach((s,i)=>T(x,s,w/2,h*(.45+i*.2),w*.8,h*.16,"#e8dcc0","600 $px Georgia, serif"));});
      // upstairs: the office, over the tasting room, with a view of the barrels
      const L=3.5,s0=x0+1.02;S.stair({x:x0+.52,z:12.2,to:"z+",w:1,y0:f+.02,y1:L,run:5.2,k:"wood",tread:"floor",rail:[1,0],balus:1});S.floor("floor",s0,WS-.31,z0,z1,L,.16,"soffit");S.floor("floor",x0,s0,17.4,z1,L,.16,"soffit");S.floor("floor",x0,s0,z0,11.0,L,.16,"soffit");S.rail("wood",[[s0,11.0],[s0,17.4]],L,.95,.16,.03);S.rail("wood",[[x0,11.0],[s0,11.0]],L,.95,.16,.03);
      S.writingDesk(-8,L,13.6,3,1.6);S.f("chair",-7.1,L,13.6,-PI/2,{tone:"warm"});S.shelves(-9,L,20.2,2,2.4,1.1);S.f("table",-10.6,L,17.4,0,{len:1.9,deep:.7,seats:0,tone:"white"});for(let i=0;i<7;i++){K.cyl(i%3?"glassR":"steel",-11.3+i*.22,L+.86,17.4,.035,.035,.22,8);}S.shelves(-11.2,L,8.75,0,2.4,1.0);S.f("armchair",-8.4,L,10.7,-PI/4*0,{tone:"warm"});
      S.pendant(-10.2,3.32,11.4,.7);S.pendant(-8.2,3.32,14.8,.7);S.lampAt(-10.2,2.6,12.6);S.light(x0+.02,WS-.34,f+.04,3.3,z0+.02,z1-.02,[[-10.2,2.5,11.4,1.2],[-8.2,2.5,14.8,1.2]]);S.pendant(-9,7.4,13.8,1.6);S.light(s0,WS-.34,L+.02,5.4,z0+.4,z1-.4,[[-9,5.6,13.8,1.4]]);
      S.tired();yield;
      // the cellar: barrels on their racks, three rows; the big oval casks at the end; a bench for topping up
      for(const [a,b,z] of [[-3.7,3.2,20.0-.35],[-3.7,3.2,9.4],[7.6,11.8,9.4],[-3.6,9.4,14.2]])for(let l=0;l<2;l++){for(let x=a;x+.7<=b+.35;x+=.78){S.barrel(x+.35+(l?.0:0),f+.42+l*.78,z,.33,.9,"z");}for(const e of [-.28,.28]){S.b("wood",a-.05,b+.35,f+.04+l*.78,f+.11+l*.78,z+e-.04,z+e+.04);}K.solid(a-.1,b+.4,z-.46,z+.46,f,f+1.7);}
      for(const x of [6.4,9.6]){const z=19.0;const G=new THREE.CylinderGeometry(1.1,1.0,1.5,24);G.rotateX(PI/2);G.scale(1.15,1,1);G.translate(x,f+1.45,z);K.put("oak",G);for(const e of [-.62,-.3,.3,.62]){const g=new THREE.CylinderGeometry(1.1,1.1,.05,24,1,true);g.rotateX(PI/2);g.scale(1.15,1,1);g.translate(x,f+1.45,z+e);K.put("hoop",g);}for(const e of [-.5,.5])S.b("wood",x-1,x+1,f,f+.55,z+e-.1,z+e+.1);S.b("woodL",x-.25,x+.25,f+.5,f+1.0,z-.8,z-.75);K.cyl("brass",x,f+.62,z-.86,.03,.03,.2,8,PI/2);K.solid(x-1.27,x+1.27,z-.8,z+.8,f,f+2.6);}
      for(let x=-3;x<W.x1-1;x+=3.4){K.bar("wood",x,4.5,z0,x,4.5,z1,.2,.28);K.bar("wood",x,4.6,14.5,x,8.4,14.5,.18,.18);for(const s of [-1,1])K.bar("wood",x,4.7,14.5+s*3,x,6.5,14.5+s*2.9,.12,.12);}
      for(const x of [-1.5,4.5,10]){S.pendant(x,4.36,11.9,1.1);S.pendant(x,4.36,16.9,1.1);}S.lampAt(1.5,3.1,11.9);S.light(WS+.02,x1-.02,f+.04,6,z0+.02,z1-.02,[[-1.5,3.1,11.9,1],[4.5,3.1,11.9,1],[10,3.1,11.9,1],[-1.5,3.1,16.9,1],[4.5,3.1,16.9,1],[10,3.1,16.9,1]]);
      S.crate(11,f+.02,12.2,.6,.4,.4,.1);S.crate(11,f+.43,12.2,.6,.4,.4,-.06);
    },
    crew:[{id:"host",job:"wine steward",x:-8.4,z:16.2,y:.18,face:PI,in:1,archetype:"resident",hours:[9.5,19]},{id:"maker",job:"winemaker",x:2.2,z:16.4,y:.18,face:PI*.8,in:1,archetype:"resident",hours:[7,18]},{id:"cellar",job:"cellar hand",x:16.8,z:14.2,y:.14,face:0,hours:[7,17.5]},{id:"rows",job:"vineyard hand",x:-10.2,z:-18,face:PI/2,hours:[6.5,17]},{id:"rows2",job:"vineyard hand",x:12.7,z:-26,face:-PI/2,hours:[6.5,17]}]
  });
})(window.CBZ);
