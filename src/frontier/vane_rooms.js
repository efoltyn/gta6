/* The rooms of Vane House: a big house one old woman lives in.

   Three rooms are lived in and lit; one is kept as the day he left it; three are under
   dust sheets. Drawn by hand like Renner's (city/house_plan.js lot.ownPlan) and with the
   same tools (estate_rooms.js F.roomKit).                                              */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const P=F.vane,HALL=3.0;
  P.rooms=(plan,X)=>{
    const f=plan.F,h=X.PW/2,D=f.D,bands=F.roomBands;if(!bands||D<12.5||f.W<22||plan.st!==2)return false;
    const all=[0,1],a=X.snap(plan.wins,["lo","hi"],5.7,5.2,6.2,all),b=X.snap(plan.wins,["lo","hi"],7.5,7.0,8.1,all),c0=a+h,c1=b-h,n=Math.round((plan.tops[1]-plan.tops[0])/.175),g=.235,dT=a-h,lane=[HALL-1.3,HALL];
    plan.floors.forEach(fl=>{fl.ceil=fl.y+3.0;fl.ceilH=3.0;});plan.g={hLo:-HALL,hHi:HALL,fD:dT,c0,c1,b0:b+h,lane,dS:dT-(n-1)*g};
    for(const k of all){const fl=plan.floors[k],half=(R,t0,t1)=>{const o=[f.tLo,f.tHi];f.tLo=t0;f.tHi=t1;bands(plan,X,k,[R]);f.tLo=o[0];f.tHi=o[1];for(const r of fl.rooms){r.ext.lo=r.t0<f.tLo+.01;r.ext.hi=r.t1>f.tHi-.01;}};
      const L={d0:0,d1:a-h,door:"back",gaps:[],cells:k?[["sheeted",-6.6,{label:"the room"}],["bath",0,{label:"the bathroom"}]]:[["kitchen",-6.4,{gap:1,w:1.1,a:3.0,r:{also:"vcook"}}],["wc",0,{label:"the cloakroom"}]]},R={d0:0,d1:a-h,door:"back",gaps:[],cells:k?[["sheeted",0,{label:"the room"}]]:[["parlour",0,{label:"the morning room"}]]},
        B={d0:b+h,d1:D,door:"front",gaps:[],cells:k?[["hers",-3.6,{label:"her bedroom"}],["edmund",4.6,{label:"his room"}],["sheeted",13,{label:"the room"}]]:[["longtable",-4.6,{gap:1,w:1.5,r:{also:"silver"}}],["drawing",5.4,{gap:1,w:1.9,next:1.6}],["library",13,{label:"the library"}]]};
      half(L,f.tLo,-HALL-X.PW);half(R,HALL+X.PW,f.tHi);bands(plan,X,k,[B]);
      X.room(plan,k,k?"landing":"hall",0,c1,-HALL,HALL,{cor:{d0:c0,d1:c1,t0:f.tLo,t1:f.tHi},also:k?"windowlamp":"oldhall"});
      fl.walls.push({across:true,at:a,from:f.tLo,to:-HALL-X.PW,gaps:L.gaps},{across:true,at:a,from:HALL+X.PW,to:f.tHi,gaps:R.gaps},{across:true,at:b,from:f.tLo,to:f.tHi,gaps:B.gaps});for(const s of [-1,1])fl.walls.push({across:false,at:s*(HALL+h),from:0,to:a+h,gaps:[]});}
    plan.s=-1;plan.stair={lane,inner:lane[0],wall:lane[1],open:-1,dS:dT-(n-1)*g,dT,g,n,flights:[{k:0,y0:plan.tops[0],y1:plan.tops[1],rise:(plan.tops[1]-plan.tops[0])/n}]};
    const lib=plan.floors[0].rooms.find(r=>r.type==="library"),hers=plan.floors[1].rooms.find(r=>r.type==="hers");
    plan.spots={safe:{k:0,room:lib,d:lib.d1-.4,t:lib.t1-.7,fd:1,ft:0},wardrobe:{k:1,room:hers,d:hers.d0+.33,t:hers.t0+1.1,fd:-1,ft:0},rack:{k:0,room:lib,d:lib.d0+.31,t:lib.t0+1.2,fd:-1,ft:0}};
    return true;
  };
  const Q=F.roomKit,R=C.houseRooms;if(!Q||!R)return;
  const {mid,over,keep,furn,round,crown,canvas,canvasOn,ship,seat,stand,OAK,DARK,BRASS,PAPER}=Q,OLD=0x4a3424,SHEET=0xd9d6cc,SILVER=0xc8ccce;
  // a long case clock; it stopped, and nobody winds it
  const clock=(k,r,w,a)=>{const s=k.put(r,w,a,.62,.34,.6);if(!s)return;k.rw(r,w,s.a,k.fy+.95,.18,.44,1.9,.26,OLD);k.rw(r,w,s.a,k.fy+.14,.19,.58,.28,.34,OLD);k.rw(r,w,s.a,k.fy+2.02,.19,.56,.5,.34,OLD);k.rw(r,w,s.a,k.fy+2.03,.365,.38,.38,.01,PAPER);k.rw(r,w,s.a+.05,k.fy+2.06,.375,.012,.13,.006,DARK);k.rw(r,w,s.a-.05,k.fy+2.0,.375,.12,.012,.006,DARK);k.rw(r,w,s.a,k.fy+1.0,.315,.2,1.0,.01,0x20262a);round(k,s.d,k.fy+.8,s.t,.1,.1,BRASS,{seg:9});};
  // a ball, in nine slices
  const ball=(k,d,y,t,w,col,band)=>{for(let i=0;i<9;i++){const a=(i+.5)/9*2-1,q=Math.sqrt(Math.max(0,1-a*a));round(k,d,y+a*w/2,t,w*q,w/9+.004,band&&i%3===1?band:col,{seg:16});}};
  // a writing desk of hers or his: leather, drawers either side, an old chair to it
  const bureau=(k,r,tag,d,t,dd,dt,len)=>{const al=Math.abs(dd)>.5,B=(o,q,w,l,h,y,col)=>k.hb(d+(al?o:q),y,t+(al?q:o),al?w:l,h,al?l:w,col);B(0,0,.72,len,.05,k.fy+.76,OLD);B(0,0,.5,len-.3,.006,k.fy+.788,0x3f4a3c);for(const e of [-1,1]){B(0,e*(len/2-.22),.62,.4,.7,k.fy+.38,OLD);for(let i=0;i<3;i++)B((al?dd:dt)*.315,e*(len/2-.22),.012,.1,.02,k.fy+.2+i*.2,BRASS);}const p=k.F.R(d-(al?.36:len/2),d+(al?.36:len/2),t-(al?len/2:.36),t+(al?len/2:.36));k.B.solid(p.x0,p.x1,p.z0,p.z1,k.fy,k.fy+.78);keep(r,d,t,al?.5:len/2,al?len/2:.5);seat(k,r,tag,furn(k,"chair",d+dd*.72,t+dt*.72,-dd,-dt,{tone:{wood:OLD,cloth:0x6b3a30}}));keep(r,d+dd*.75,t+dt*.75,.35,.35);};
  R.oldhall=(r,k)=>{
    crown(k,2.1,-1.0,.95,k.ceil-.42,6,6);k.rug(2.6,-1,3.6,1.5,0x5a2f2c);k.rug(2.6,-1,3.4,1.3,0x8a5a44);clock(k,r,"lo",4.7);
    const s=k.put(r,"lo",2.6,1.3,.42,.6);if(s){k.kit("credenza",s,{len:1.3,h:.82,deep:.4,n:2,tone:{wood:OLD}});const p=k.F.P(s.d,s.t);k.FP.tableLamp(k.B,p.x,p.z,k.fy+.83,{r:3.2,i:.5,rect:k.loc(r)});round(k,s.d+.4,k.fy+.86,s.t,.22,.04,SILVER);}
    canvas(k,r,"lo",2.6,k.fy+1.95,1.15,.8,0x5f7078,[[0,-.24,1.15,.3,0x2f434c],[.18,.02,.06,.42,0xc9c6ba],[.18,.24,.12,.07,0xb8432e],[-.3,-.05,.3,.1,0x3a3026]]);
    {const d=.45,t=-2.55;round(k,d,k.fy+.3,t,.26,.6,BRASS,{seg:10});for(let i=0;i<3;i++)round(k,d+(i-1)*.06,k.fy+.62,t+.03*i,.035,.8,[DARK,0x2f3f4a,OLD][i],{seg:6});}
    stand(k,r,"butler",5.0,-2.1,-1,.3);stand(k,r,"walk",3.4,-1,1,0);
  };
  // on the landing a small table under the window over the door, and on it the lamp she lights for him
  R.windowlamp=(r,k)=>{const d=.42,t=.55;round(k,d,k.fy+.36,t,.07,.72,OLD);round(k,d,k.fy+.72,t,.5,.04,OLD);const p=k.F.P(d,t);k.FP.tableLamp(k.B,p.x,p.z,k.fy+.74,{r:3.6,i:.6,rect:k.loc(r)});keep(r,d,t,.35,.35);};
  // ---- the drawing room: his portrait over the fire, her piano at the window
  R.drawing=(r,k)=>{
    const c=mid(r);k.rug(c.d,c.t,4.4,5.6,0x3a4650);k.rug(c.d,c.t,4.1,5.3,0x8c7f6c);
    // the piano: the case, its long side curving in, the lid up, the keys
    {const d=r.d1-1.9,t=r.t0+2.2,y=k.fy+.78,B=(o,q,w,l,h,yy,col)=>k.hb(d+o,yy,t+q,w,h,l,col);for(let i=0;i<6;i++){const w=1.5-[0,.02,.1,.26,.46,.72][i];B(-(1.5-w)/2,.52+i*.24,w,.245,.3,y+.05,0x17130f);}B(0,.18,1.5,.5,.3,y+.05,0x17130f);B(0,-.12,1.44,.2,.1,y-.05,0x17130f);B(0,-.12,1.26,.15,.03,y+.015,0xe9e4d6);for(let i=0;i<14;i++)if(i%7!==2&&i%7!==6)B(-.56+i*.086,-.09,.04,.09,.03,y+.04,0x15120f);B(0,.06,.8,.02,.3,y+.36,0x17130f);k.hb(d-.02,y+.66,t+1.05,1.3,.04,1.5,0x17130f);k.hb(d+.6,y+.42,t+1.0,.03,.5,.03,0x17130f);for(const [o,q] of [[-.62,.1],[.62,.1],[-.2,1.6]])round(k,d+o,k.fy+.33,t+q,.09,.66,0x17130f,{seg:8});const p=k.F.R(d-.75,d+.75,t-.2,t+1.9);k.B.solid(p.x0,p.x1,p.z0,p.z1,k.fy,k.fy+1);keep(r,d,t+.7,1,1.6);
      for(let i=0;i<3;i++)k.hb(d-.2+i*.2,y+.36,t+.04,.17,.24,.008,PAPER);seat(k,r,"piano",furn(k,"bench",d,t-.62,0,1,{len:.8,tone:{wood:0x17130f}}));keep(r,d,t-.6,.6,.4);const l=k.F.P(d+.5,t+.12);k.FP.tableLamp(k.B,l.x,l.z,y+.21,{r:3.4,i:.6,rect:k.loc(r)});}
    k.fireplace(r,"hi",c.d,{over:(f,h)=>{const s=(h-.12)/1.2;if(k.plan.lot&&k.plan.lot.took&&k.plan.lot.took("portrait"))f(0,0,.014,1.07*s,1.32*s,.003,0x8f8a7c,{faces:16});else canvasOn(f,.95,1.2,0x2b3238,[[0,-.3,.6,.6,0x1c2a3a],[0,.12,.24,.3,0xd2a988],[0,.29,.3,.1,0xe4e0d4],[0,.35,.2,.06,0x1c2a3a],[-.12,-.16,.05,.2,BRASS],[.12,-.16,.05,.2,BRASS]],s);}});keep(r,c.d,r.t1,1.1,.9);
    for(const s of [-1,1]){const q=furn(k,"sofa",c.d+s*1.5,r.t1-2.6,-s,0,{len:2,tone:{cloth:0x5b6a5a,wood:OLD}});if(s<0)seat(k,r,"tea",q,0);}furn(k,"coffee",c.d,r.t1-2.6,0,1,{len:1.2,deep:.6,tone:{wood:OLD}});keep(r,c.d,r.t1-2.6,2.1,1.2);round(k,c.d,k.fy+.47,r.t1-2.6,.16,.12,SILVER);for(const s of [-.2,.2])round(k,c.d+.05,k.fy+.43,r.t1-2.6+s,.08,.05,0xeceae0,{seg:8});
    const s=k.put(r,"front",r.t1-1.3,1.5,.42,.6);if(s){k.kit("credenza",s,{len:1.5,h:.84,deep:.4,n:3,tone:{wood:OLD}});ship(k,s.d,k.fy+.86,s.t,.7);}over(k,c.d,c.t,{drop:.55,r:6,shade:0x8a7a5a});
  };
  // ---- the long table: chairs for ten, one place laid, at the end where one sees the door
  R.longtable=(r,k)=>{
    const c=mid(r),l=4.2,t0=c.t-l/2;keep(r,c.d,c.t,1.5,l/2+.9);k.rug(c.d,c.t,3,l+1.6,0x33413f);k.rug(c.d,c.t,2.75,l+1.35,0x7a7462);k.hb(c.d,k.fy+.74,c.t,1.15,.055,l,OLD);k.hb(c.d,k.fy+.67,c.t,.95,.09,l-.3,0x3a2819);for(const e of [-1,1]){k.hb(c.d,k.fy+.34,c.t+e*(l/2-.7),.4,.6,.14,OLD);k.hb(c.d,k.fy+.03,c.t+e*(l/2-.7),.8,.06,.2,OLD);}const p=k.F.R(c.d-.57,c.d+.57,c.t-l/2,c.t+l/2);k.B.solid(p.x0,p.x1,p.z0,p.z1,k.fy,k.fy+.77);
    for(let i=0;i<4;i++)for(const s of [-1,1])furn(k,"chair",c.d+s*.86,t0+.6+i*1,-s,0,{tone:{wood:OLD,cloth:0x4a5a50}});furn(k,"chair",c.d,c.t+l/2+.5,0,-1,{tone:{wood:OLD,cloth:0x4a5a50}});seat(k,r,"place",furn(k,"armchair",c.d,t0-.62,0,1,{tone:{wood:OLD,cloth:0x4a5a50}}));
    const q=t0+.3;round(k,c.d,k.fy+.776,q,.27,.012,0xf4f1ea,{seg:14});for(const s of [-1,1])k.hb(c.d+s*.18,k.fy+.776,q,.018,.008,.19,SILVER);round(k,c.d+.24,k.fy+.86,q+.2,.055,.17,0xdfe8ea,{glass:true,seg:8});k.hb(c.d-.3,k.fy+.775,q,.12,.006,.16,PAPER);round(k,c.d,k.fy+.8,q+.55,.1,.05,SILVER);round(k,c.d,k.fy+.92,q+.55,.022,.22,0xf6efe0,{seg:6});crown(k,c.d,c.t,1.0,k.ceil-.62,6,5.5);
  };
  // (where the cook stands: whatever is free before the run)
  R.vcook=(r,k)=>{for(const [a,b] of [[.45,.62],[.6,.5],[.35,.4],[.7,.35]]){const d=r.d0+(r.d1-r.d0)*a,t=r.t0+(r.t1-r.t0)*b;if(k.free(r,{d0:d-.3,d1:d+.3,t0:t-.3,t1:t+.3})){stand(k,r,"cook",d,t,0,1);return;}}};
  // ---- silver on the sideboard beside it
  R.silver=(r,k)=>{const s=k.put(r,"lo",null,1.9,.48,.6,{noWin:true})||k.put(r,"front",r.t0+1.4,1.7,.48,.6)||k.put(r,"hi",null,1.7,.48,.6);if(!s)return;k.kit("credenza",s,{len:1.7,h:.9,deep:.46,n:4,tone:{wood:OLD}});k.plan.silverAt={d:s.d,t:s.t};if(k.plan.lot&&k.plan.lot.took&&k.plan.lot.took("silver"))return;const along=s.wall==="lo"||s.wall==="hi",at=(o,h,w,hh)=>round(k,s.d+(along?o:0),k.fy+.9+h,s.t+(along?0:o),w,hh,SILVER,{seg:10});for(const e of [-.6,.6]){at(e,.02,.16,.04);at(e,.2,.03,.34);for(const q of [-.1,0,.1]){at(e+q,.4,.045,.05);at(e+q,.48,.022,.12);}}at(0,.1,.26,.2);at(0,.24,.12,.08);at(-.3,.05,.3,.02);at(.32,.08,.14,.16);};
  // ---- the library: books to the ceiling, his globe, the safe behind the chair
  R.library=(r,k)=>{
    const c=mid(r);for(const [w,a,l] of [["lo",c.d,3.2],["front",r.t1-1.6,2.4],["hi",r.d0+1.6,2.2],["hi",r.d1-3.2,1.6]]){const b=k.put(r,w,a,l,.34,.5,{noWin:true});k.bookcase(r,b,l,2.65);}
    k.rug(c.d,c.t,3,3,0x5a3a30);bureau(k,r,"desk",c.d+.2,c.t,1,0,1.8);k.hb(c.d+.15,k.fy+.8,c.t-.1,.24,.012,.34,PAPER);k.hb(c.d+.05,k.fy+.81,c.t-.55,.2,.05,.28,0x5a1f1c);const p=k.F.P(c.d+.1,c.t+.62);k.FP.tableLamp(k.B,p.x,p.z,k.fy+.79,{r:3.6,i:.55,rect:k.loc(r)});
    {const d=r.d0+1.3,t=r.t0+1.2;if(k.free(r,{d0:d-.4,d1:d+.4,t0:t-.4,t1:t+.4})){round(k,d,k.fy+.35,t,.07,.7,OLD);round(k,d,k.fy+.03,t,.5,.06,OLD);ball(k,d,k.fy+1.02,t,.52,0x5f7f86,0xb9a878);round(k,d,k.fy+1.02,t,.66,.025,BRASS,{seg:18});for(const e of [-1,1])k.hb(d+e*.31,k.fy+.86,t,.03,.34,.03,OLD);keep(r,d,t,.4,.4);}}
    furn(k,"armchair",r.d1-1.2,r.t0+1.2,-.5,.8,{tone:{cloth:0x6b3a30,wood:OLD}});over(k,c.d,c.t,{kind:"dome",r:5.5,i:.4});
  };
  // ---- the morning room, where she writes her letters and listens to the shipping forecast
  R.parlour=(r,k)=>{
    const c=mid(r);{const d=r.d0+1.35,t=c.t-1.7;bureau(k,r,"letters",d,t,1,0,1.4);k.hb(d,k.fy+.8,t,.22,.012,.3,PAPER);k.hb(d-.1,k.fy+.81,t+.4,.2,.05,.14,0xc9c2b0);k.hb(d-.15,k.fy+.9,t-.48,.18,.22,.32,OLD);k.hb(d-.055,k.fy+.92,t-.48,.01,.12,.18,0xb8a24a);}
    // the jigsaw on the round table by the window, a third of it done; it has been a third of it for a while
    {const d=r.d0+1.6,t=r.t1-1.7;round(k,d,k.fy+.72,t,1.15,.045,OLD,{seg:18});round(k,d,k.fy+.36,t,.1,.72,OLD);round(k,d,k.fy+.03,t,.55,.05,OLD);const p=k.F.P(d,t);k.B.solid(p.x-.5,p.x+.5,p.z-.5,p.z+.5,k.fy,k.fy+.74);keep(r,d,t,1.0,1.0);for(let i=0;i<34;i++){const a=i%6,b=Math.floor(i/6),far=i>17;k.hb(far?d+.42*Math.cos(i*2.4)*(.6+.4*(i%3)/2):d-.2+a*.062,k.fy+.747,far?t+.42*Math.sin(i*2.4)*(.6+.4*(i%4)/3):t-.16+b*.062,.055,.004,.055,[0x5f7f96,0x8fa6ae,0xd9d3c0,0x4a6a52][(i*7)%4]);}furn(k,"chair",d+.85,t,-1,0,{tone:{wood:OLD,cloth:0x6b3a30}});}
    k.fireplace(r,"back",r.t0+2.4);keep(r,r.d1,r.t0+2.4,.9,1.1);for(const e of [-1,1])seat(k,r,e<0?"chair":"guest",furn(k,"armchair",r.d1-1.9,r.t0+2.4+e*1.15,.7,-e*.5,{tone:{cloth:0x7a6a86,wood:OLD}}));keep(r,r.d1-1.9,r.t0+2.4,.7,1.8);k.rug(r.d1-1.6,r.t0+2.4,2,2.8,0x6a4a4a);round(k,r.d1-2,k.fy+.5,r.t0+2.4,.44,.04,OLD);round(k,r.d1-2,k.fy+.25,r.t0+2.4,.05,.5,OLD);const p=k.F.P(r.d1-2,r.t0+2.4);k.FP.tableLamp(k.B,p.x,p.z,k.fy+.52,{r:3.2,i:.5,rect:k.loc(r)});
    // photographs: him, him, the boat, a boy
    for(let i=0;i<5;i++)canvas(k,r,"lo",r.d0+1.2+i*.62,k.fy+1.55+.12*(i%2),.34,.42,[0xb0a48c,0x8c8674,0xa99c84][i%3],[[0,-.05,.16,.22,0x3a3630],[0,.11,.08,.09,0xcbb294]]);const b=k.put(r,"hi",null,1.4,.34,.5,{noWin:true});k.bookcase(r,b,1.4,1.7);
  };
  // ---- upstairs: hers
  R.hers=(r,k)=>{
    const c=mid(r),t=c.t,L=2;k.rug(r.d1-2,t,3,3.8,0x6d5a62);const p=k.F.P(r.d1-.2-L/2,t),bd=k.B.furn("bed",p.x,p.z,k.F.yaw(1,0),{len:L,wide:1.5,tone:{linen:0xf0ece2,duvet:0x8f7f86,frame:OLD}}),lot=k.plan.lot;if(lot&&lot.people&&bd&&bd.beds&&bd.beds[0])lot.people(k,r,"bed",{x:p.x,z:p.z,face:k.F.yaw(1,0),bed:bd.beds[0]});
    for(const a of [-.82,.82])for(const b of [.24,L+.02])round(k,r.d1-b,k.fy+1.05,t+a,.07,2.1,OLD,{seg:8});for(const a of [-.82,.82])k.hb(r.d1-1.13,k.fy+2.1,t+a,L-.2,.06,.06,OLD);for(const b of [.24,L+.02])k.hb(r.d1-b,k.fy+2.1,t,.06,.06,1.64,OLD);k.hb(r.d1-1.13,k.fy+2.13,t,L-.2,.015,1.6,0xb9a7a4);keep(r,r.d1-1.1,t,1.3,1.5);
    for(const s of [-1,1]){const v=k.F.P(r.d1-.35,t+s*1.15);k.hb(r.d1-.35,k.fy+.29,t+s*1.15,.42,.58,.44,OLD);k.FP.tableLamp(k.B,v.x,v.z,k.fy+.59,{r:3,i:.45,rect:k.loc(r)});}
    const s=k.put(r,"front",r.t1-1.4,1.3,.45,.8);if(s){k.kit("credenza",s,{len:1.3,h:.76,deep:.42,n:2,tone:{wood:OLD}});k.rw(r,"front",s.a,k.fy+1.35,.05,.8,1,.03,BRASS);k.rw(r,"front",s.a,k.fy+1.35,.068,.72,.92,.006,0xaebbc2);k.plan.jewelAt={d:s.d,t:s.t};if(!(lot&&lot.took&&lot.took("jewels"))){k.hb(s.d,k.fy+.82,s.t,.2,.1,.3,0x5a1f2a);for(let i=0;i<3;i++)round(k,s.d+.02,k.fy+.79,s.t-.4+i*.09,.05,.05,SILVER,{seg:8});}}
    seat(k,r,"window",furn(k,"armchair",r.d1-1.2,r.t0+1.1,1,.1,{tone:{cloth:0x8a7a6a,wood:OLD}}));over(k,c.d-.6,t,{kind:"dome",r:5,i:.4});
  };
  // ---- his, as it was: the chart on the table, his oilskin, the bed made. From this window one sees the tower
  R.edmund=(r,k)=>{
    const c=mid(r);{const d=r.d1-1.5,t=c.t;k.hb(d,k.fy+.86,t,1.1,.05,2.2,OLD);for(const a of [-.48,.48])for(const b of [-1,1])k.hb(d+a,k.fy+.43,t+b,.06,.84,.06,OLD);k.hb(d,k.fy+.889,t,.95,.006,1.7,0xb7c6c6);k.hb(d-.1,k.fy+.893,t-.3,.4,.004,.7,0xd9cfae);k.hb(d+.2,k.fy+.893,t+.5,.3,.004,.3,0xd9cfae);k.hb(d+.1,k.fy+.9,t+.1,.012,.01,.9,BRASS);round(k,d-.25,k.fy+.92,t+.62,.12,.05,BRASS);round(k,d+.3,k.fy+.93,t-.7,.05,.07,DARK,{seg:8});const q=k.F.R(d-.55,d+.55,t-1.1,t+1.1);k.B.solid(q.x0,q.x1,q.z0,q.z1,k.fy,k.fy+.9);keep(r,d,t,.9,1.4);k.plan.chartAt={d,t};}
    const L=2,t=r.t0+1.0,p=k.F.P(r.d0+1.6,t);k.B.furn("bed",p.x,p.z,k.F.yaw(-1,0),{len:L,wide:.95,tone:{linen:0xe9e6da,duvet:0x2f3f4a,frame:OLD}});keep(r,r.d0+1.6,t,1.3,.7);ship(k,r.d0+.3,k.fy+1.42,c.t+2.3,.55);k.rw(r,"front",c.t+2.3,k.fy+1.38,.16,.9,.03,.28,OLD);
    // the oilskin on its hook, boots under it, the big key beside
    k.rw(r,"hi",r.d0+1.4,k.fy+1.35,.09,.5,1.05,.12,0xb99a3a);k.rw(r,"hi",r.d0+1.4,k.fy+1.93,.09,.26,.16,.14,0xb99a3a);for(const e of [-.12,.12])k.rw(r,"hi",r.d0+1.4+e,k.fy+.17,.16,.12,.34,.26,0x23272a);k.rw(r,"hi",r.d0+2.1,k.fy+1.6,.02,.1,.26,.02,0x5b5f62);const b=k.put(r,"hi",r.d1-1,1.3,.34,.5);k.bookcase(r,b,1.3,1.8);over(k,c.d,c.t,{kind:"dome",r:4.6,i:.3});
  };
  // ---- the shut rooms: what was furniture, under sheets
  R.sheeted=(r,k)=>{
    const c=mid(r),lump=(d,t,a,b,h,h2)=>{if(!k.free(r,{d0:d-a/2,d1:d+a/2,t0:t-b/2,t1:t+b/2}))return;k.hb(d,k.fy+h/2,t,a,h,b,SHEET);k.hb(d,k.fy+.05,t,a+.14,.1,b+.14,0xc9c5b8);if(h2)k.hb(d-a*.36,k.fy+h2/2,t,a*.26,h2,b*.98,0xe0ddd3);const q=k.F.R(d-a/2,d+a/2,t-b/2,t+b/2);k.B.solid(q.x0,q.x1,q.z0,q.z1,k.fy,k.fy+(h2||h));keep(r,d,t,a/2,b/2);};
    lump(c.d,c.t,1.0,1.9,.76);lump(r.d0+.9,r.t1-1.3,.9,1.9,.5,.95);lump(r.d1-.9,r.t0+1.2,.8,.85,.5,1.05);lump(r.d0+.8,r.t0+1,1.1,1.0,1.25);for(let i=0;i<3;i++){const p=k.at(r,"back",r.t1-1.1-i*.16,.14+i*.1);if(k.free(r,{d0:p.d-.1,d1:p.d+.1,t0:p.t-.45,t1:p.t+.45}))k.hb(p.d,k.fy+.5,p.t,.05,1.0-.16*i,.85-.1*i,i%2?SHEET:0x6d5a3c);}over(k,c.d,c.t,{kind:"bulb",r:3.4,i:.18});
  };
})(window.CBZ);
