/* The rooms of a rich man's house, for the houses drawn by hand (city/house_plan.js lot.ownPlan).
   city/fitout_house.js calls CBZ.houseRooms[type](room, bag) only while you are at the house and frees
   it when you leave; `bag` is everything that file draws by (put slides a piece along a wall until it
   stands free, kit is the one furniture kit, hb a box in the room's own frame: d in from the front
   wall, t along it). Nothing here runs per frame.                                                */
(function(C){
  "use strict";
  if(!C)return;
  const R=C.houseRooms=C.houseRooms||{},OAK=0x5b3a22,DARK=0x2b211b,BRASS=0xb08d3c,STEEL=0x7d8488,PAPER=0xece4d2,GREEN=0x1f5a3c,
    CARGO=[0xa8452e,0x2f5f86,0xc99a3a,0x4e7a4a,0x8a8f93,0x6b3f5e];
  const mid=r=>({d:(r.d0+r.d1)/2,t:(r.t0+r.t1)/2}),far=(k,w)=>k.plan.wins.filter(q=>q.wall===w);
  const over=(k,d,t,o)=>{const p=k.F.P(d,t);k.B.light(p.x,p.z,Object.assign({kind:"pendant",drop:.8,r:5.4,i:.62,shade:0x2b2e33},o||{}));};
  const keep=(r,d,t,hd,ht)=>r._keep.push({d0:d-hd,d1:d+hd,t0:t-ht,t1:t+ht});
  const furn=(k,n,d,t,dd,dt,o)=>{const p=k.F.P(d,t);return k.B.furn(n,p.x,p.z,k.F.yaw(dd,dt),o||{});};
  const plant=(k,d,t,s)=>{const p=k.F.P(d,t);k.FP.plant(k.B,p.x,p.z,k.fy,true,k.salt+s);};
  const round=(k,d,y,t,w,h,col,o)=>{const p=k.F.P(d,t);k.B.box(p.x,y,p.z,w,h,w,col,Object.assign({shape:"cyl",seg:14},o||{}));};
  /* A SEAT OR A SPOT SOMEBODY MAY HAVE: the lot's own people(bag, room, tag, spot) says who (frontier/renner.js) */
  const seat=(k,r,tag,piece,i)=>{const L=k.plan.lot,s=piece&&piece.seats&&piece.seats[i||0];if(L&&L.people&&s&&s.rec)L.people(k,r,tag,{x:s.x-k.B.ox,z:s.z-k.B.oz,face:s.face,seat:s.rec});};
  const stand=(k,r,tag,d,t,dd,dt,up)=>{const L=k.plan.lot;if(!L||!L.people)return;const p=k.F.P(d,t);L.people(k,r,tag,{x:p.x,z:p.z,face:k.F.yaw(dd,dt),up:up||0});};
  // a chandelier `w` across, its candles n to the ring and the ring at height y
  const crown=(k,d,t,w,y,n,r)=>{const p=k.F.P(d,t),top=k.ceil-k.fy;k.FP.chandelier(k.FP.pen(k.B,p.x,p.z,0,{y:k.fy,free:true}),top,Math.max(.06,k.ceil-y-.34),BRASS,{grand:n>6,wide:w,n});k.FP.rose(k.B,p.x,p.z,.7,0xf6f3ec);k.B.light(p.x,p.z,{kind:"none",y:y+.1,r:r||7,i:.85});};
  // a canvas of flat colours in a gilt frame, `bars` as [a, y, wide, high, colour] on it: on a pen at its middle, or on a wall
  const canvasOn=(f,wide,high,ground,bars,s)=>{s=s||1;f.form(C.forms.panel(wide*s+.12,high*s+.12,.042,{rail:.066,deep:.024,bev:.03,open:true}),0,0,.012,0xb8924a);f(0,0,.0135,wide*s+.02,high*s+.02,.003,ground,{faces:16});
    (bars||[]).forEach((b,i)=>f(b[0]*s,b[1]*s,.0165+i*.0025,b[2]*s,b[3]*s,.003,b[4],{faces:16}));};
  const canvas=(k,r,w,a,y,...of)=>canvasOn(k.wp(r,w,a).at(0,0,0,y-k.fy),...of);
  // the same over a mantel, as large as the breast has room for
  const mantel=(k,r,w,a,wide,high,ground,bars)=>k.fireplace(r,w,a,{over:(f,h)=>canvasOn(f,wide,high,ground,bars,Math.min(1,(h-.12)/high))});
  const ship=(k,d,y,t,l)=>{const T=(o,q,h,w,b,c)=>k.hb(d,y+q,t+o,b,h,w,c);T(0,.05,.1,l,.17,0x7c2a22);T(0,.13,.07,l*1.03,.19,0x20262c);for(let i=0;i<9;i++)for(let j=0;j<(i%3?2:1);j++)T(-l*.40+i*l*.078,.2+j*.062,.058,l*.07,.16,CARGO[(i*5+j*3)%6]);T(l*.39,.29,.24,l*.09,.15,0xeceae4);T(l*.45,.34,.12,l*.03,.05,0xb8432e);};
  const bottles=(k,r,w,a,y,len,off)=>{const n=Math.floor(len/.11),f=k.wp(r,w,a);for(let i=0;i<n;i++)k.TH.bottle(f,-len/2+.06+i*.11,y-k.fy,off,[0x3a5a2e,0x6b3a16,0x9a6a22,0x2c3a4a,0xb9c4c0][i*3%5],.29+(i*7%5)*.02);};

  // ---- the hall: marble, one ring of light, a table with flowers, the first ship he owned in a glass case
  R.greathall=(r,k)=>{
    crown(k,2.9,-.9,1.5,k.ceil-.52,10,8);const c={d:3.5,t:-1};k.rug(c.d,c.t,2.5,2.5,0x6b2f2a);k.rug(c.d,c.t,2.2,2.2,0xb79a6a);round(k,c.d,k.fy+.38,c.t,.3,.74,OAK);round(k,c.d,k.fy+.77,c.t,1.25,.05,OAK);round(k,c.d,k.fy+.93,c.t,.24,.28,0x2f5f86);
    for(let i=0;i<11;i++){const a=i*2.4,q=.04+.024*i,h=1.42-.03*i+.03*(i%3),d=c.d+Math.cos(a)*q,t=c.t+Math.sin(a)*q,p=k.F.P(c.d+Math.cos(a)*.04,c.t+Math.sin(a)*.04),e=k.F.P(d,t);k.B.beam(p.x,k.fy+1.05,p.z,e.x,k.fy+h-.03,e.z,.012,.012,0x4e6b3f);if(i%4===3){const o=k.F.P(d+Math.cos(a)*.1,t+Math.sin(a)*.1);k.B.beam(p.x,k.fy+1.08,p.z,o.x,k.fy+1.2,o.z,.012,.055,0x3f5f38);continue;}const w=[0xf1eadf,0xd99a96,0xf1eadf][i%3];round(k,d,k.fy+h,t,.105,.06,w,{seg:8,taper:.35});round(k,d,k.fy+h+.034,t,.075,.02,k.shade(w,.9),{seg:7});round(k,d,k.fy+h+.048,t,.03,.018,0xd9b24a,{seg:6});}{const p=k.F.P(c.d,c.t);k.B.solid(p.x-.55,p.x+.55,p.z-.55,p.z+.55,k.fy,k.fy+.8);}keep(r,c.d,c.t,.9,.9);
    const w="lo",s=k.put(r,w,5.4,1.8,.5,.6);if(s){k.kit("credenza",s,{len:1.8,h:.8,deep:.46,n:3,tone:k.tone});ship(k,s.d,k.fy+.84,s.t,1.15);const q=k.F.P(s.d,s.t);k.B.box(q.x,k.fy+1.06,q.z,k.F.alongX?.36:1.4,.5,k.F.alongX?1.4:.36,0xdfeaea,{glass:true});k.hb(s.d,k.fy+1.325,s.t,1.42,.03,.38,BRASS);}
    canvas(k,r,w,5.4,k.fy+2.15,1.7,.95,0x7f98a4,[[0,-.28,1.7,.4,0x3d5a66],[-.2,-.06,.9,.16,0x5a2f28],[.1,.06,.2,.2,0xe4dcc8],[.55,.24,.24,.24,0xe9c98a]]);
    stand(k,r,"stand",6.9,-2.6,-1,.2);for(const t of [-3.3,1.5])plant(k,.6,t,t>0?3:5);over(k,(k.plan.g.c0+k.plan.g.c1)/2,-9,{kind:"dome",r:6});over(k,(k.plan.g.c0+k.plan.g.c1)/2,9,{kind:"dome",r:6});
  };
  R.pantry=(r,k)=>{for(const w of ["front","back","lo","hi"]){const s=k.put(r,w,null,2,.45,.7,{noWin:true,tall:1.9});if(!s)continue;for(const e of [-1,1])k.rw(r,w,s.a+e*.97,k.fy+.95,.24,.05,1.9,.44,OAK);for(let j=0;j<5;j++){const y=k.fy+.12+j*.42;k.rw(r,w,s.a,y,.24,1.9,.03,.44,OAK);if(j===4)break;if(j>1)bottles(k,r,w,s.a,y+.015,1.7,.2);else for(let i=0;i<5;i++)k.rw(r,w,s.a-.74+i*.37,y+.14,.24,.3,.22+.05*(i%2),.34,[0xb58a55,0xd9d0bc,0x7a5a3a,0x8a3b34][(i+j)%4]);}const q=k.F.R(s.R.d0,s.R.d1,s.R.t0,s.R.t1);k.B.solid(q.x0,q.x1,q.z0,q.z1,k.fy,k.fy+1.9);}};
  // ---- the kitchen has a second line of work down the middle, pans over it
  R.island=(r,k)=>{const c={d:(r.d0+r.d1)/2-.2,t:(r.t0+r.t1)/2+.6};if(!k.free(r,{d0:c.d-1.7,d1:c.d+1.7,t0:c.t-1,t1:c.t+1}))c.t-=1.2;keep(r,c.d,c.t,1.5,.6);k.FP.islandUnit(k.fp(c.d,c.t,0,1),2.8,{tier:"rich",seed:k.salt});
    k.hb(c.d,k.ceil-.72,c.t,2.3,.03,.5,STEEL);for(const e of [-1,1])k.hb(c.d+e*1.1,k.ceil-.36,c.t,.02,.72,.02,STEEL);for(let i=0;i<7;i++){const d=c.d-.95+i*.32,w=.2+.05*(i%3);round(k,d,k.ceil-.95,c.t+(i%2?.14:-.14),w,.13,i%3?0x9a5a34:0x4a4d50);k.hb(d,k.ceil-.82,c.t+(i%2?.14:-.14),.02,.18,.02,DARK);}
    stand(k,r,"island",c.d+.1,c.t-1.05,0,1);over(k,c.d,c.t-1.8,{kind:"dome",r:6});over(k,c.d,c.t+2.2,{kind:"dome",r:6});};
  // ---- the men's own table, a rail with their jackets, a board of keys
  R.staffroom=(r,k)=>{const c=mid(r);const T=k.tableSet(r,c.d-.4,c.t,1.9,.85,6,true);seat(k,r,"seat",T&&T.piece,1);over(k,c.d-.4,c.t,{kind:"pendant",drop:.7});const l=k.put(r,"lo",null,1.7,.5,.7,{noWin:true});if(l)k.kit("locker",l,{n:4});const s=k.put(r,"hi",null,1.5,.45,.6,{noWin:true});if(s){k.kit("credenza",s,{len:1.5,h:.86,deep:.45,tone:k.tone});k.hb(s.d,k.fy+1.03,s.t,.3,.32,.26,0x2a2c2e);k.hb(s.d+.45,k.fy+.93,s.t,.24,.12,.2,0xe9e4da);}};

  // ---- a table for sixteen, laid; his chair at the head has arms
  R.dining16=(r,k)=>{
    const c=mid(r),l=Math.min(6.8,r.t1-r.t0-3.2),n=7;keep(r,c.d,c.t,1.6,l/2+1.1);k.rug(c.d,c.t,3.3,l+1.9,0x3a2a30);k.rug(c.d,c.t,3,l+1.6,0x7a3b34);
    // the table: a long top on three turned pedestals, each on four feet, a stretcher through them; x along it, sixteen places laid
    const G={mat:"grain"},f=k.fp(c.d,c.t,1,0),T=f.at(0,0,0,.765),DK=shadeOf(k,OAK);f.put({round:.016},0,.742,0,l,.046,1.3,OAK,G);f(0,.68,0,l-.3,.085,1.02,DK,G);f.put({round:.006},0,.634,0,l-.27,.018,1.05,OAK,G);f(0,.19,0,l-1.6,.07,.09,DK,G);
    for(const e of [-1,0,1]){const g=f.at(e*(l/2-.8),0);f.put({round:.012},e*(l/2-.8),.6,0,.3,.06,.8,OAK,G);g.stand({lathe:"balus",seg:14},0,.14,0,.23,.44,.23,OAK,G);for(const s of [-1,1])g.tube([[0,.24,s*.06],[0,.2,s*.2],[0,.08,s*.38],[0,.03,s*.5]],.036,OAK,{seg:7,mat:"grain"});}
    T.put({round:.002},0,.003,0,l*.8,.006,.32,0xe4dac6,{mat:"uph"});
    const p=k.F.R(c.d-.65,c.d+.65,c.t-l/2,c.t+l/2);k.B.solid(p.x0,p.x1,p.z0,p.z1,k.fy,k.fy+.77);
    const lay=(x,z,turn)=>k.TH.place(T.at(x,z,turn),0,0,0,true),sd=f.P(1,0),x1=k.F.P(c.d,c.t+1),sg=Math.sign((sd.x-k.F.P(c.d,c.t).x)*(x1.x-k.F.P(c.d,c.t).x)+(sd.z-k.F.P(c.d,c.t).z)*(x1.z-k.F.P(c.d,c.t).z))||1;
    for(let i=0;i<n;i++){const t=c.t-l/2+.55+i*(l-1.1)/(n-1);for(const s of [-1,1]){furn(k,"chair",c.d+s*.93,t,-s,0,{tone:k.tone});lay(sg*(t-c.t),s*.45,s>0?Math.PI:0);}}
    seat(k,r,"head",furn(k,"armchair",c.d,c.t+l/2+.72,0,-1,{tone:k.tone}));stand(k,r,"stand",c.d-2.3,c.t+l/2-.4,1,.2);furn(k,"chair",c.d,c.t-l/2-.5,0,1,{tone:k.tone});for(const e of [-1,1])lay(e*(l/2-.24),0,-e*Math.PI/2);k.TH.vase(T,0,.006,0,k.salt+4,{h:.22});
    for(const e of [-1,1]){crown(k,c.d,c.t+e*l*.26,1.05,k.ceil-1,8,5.5);for(let i=0;i<3;i++)k.TH.candle(T,e*l*.26+(i-1)*.15,.006,0,i===1?.36:.3,BRASS);}
    const s=k.put(r,"front",r.t0+1.7,2.2,.5,.6);if(s){k.kit("credenza",s,{len:2.2,h:.88,deep:.48,n:4,tone:k.tone});bottles(k,r,"front",s.a-.6,k.fy+.89,.7,.24);round(k,s.d,k.fy+.97,s.t+.5,.3,.16,0xc9cdd1);canvas(k,r,"front",s.a,k.fy+1.85,1.5,.95,0x3a3028,[[0,-.1,.7,.6,0x7a4a34],[-.12,.05,.26,.34,0xd9b48e],[.3,-.3,.5,.2,0x9a8a5a]]);}
  };
  const shadeOf=(k,c)=>k.shade(c,.8);
  // ---- where he sits in the evening: two sofas at a fire, and chairs turned to the ships
  R.lounge=(r,k)=>{
    const c=mid(r),t=r.t1-3.1;k.rug(c.d,t,4.2,3.6,0x2f3f4a);k.rug(c.d,t,3.9,3.3,0x8a7a62);mantel(k,r,"hi",c.d,1.5,.95,0xb7c4c4,[[0,-.3,1.5,.34,0x2f5f86],[-.3,-.04,.5,.3,0x6b7a5a],[.35,.12,.1,.5,0x8a8f93],[.42,.34,.42,.05,0x8a8f93]]);keep(r,c.d,r.t1,1.1,.9);
    for(const s of [-1,1]){const q=furn(k,"sofa",c.d+s*1.75,t,-s,0,{len:2.5,tone:k.tone});if(s<0)seat(k,r,"sofa",q,1);}furn(k,"coffee",c.d,t,0,1,{len:1.5,deep:.8,tone:k.tone});keep(r,c.d,t,2.4,1.5);k.hb(c.d+.3,k.fy+.45,t,.32,.05,.24,0x7b2f2a);round(k,c.d-.35,k.fy+.5,t+.1,.12,.18,0x9a6a22,{glass:true});for(const s of [-.1,.12])round(k,c.d-.2,k.fy+.46,t+s,.07,.09,0xe9eef0,{glass:true,seg:8});
    for(const q of [r.t0+1.6,r.t0+3.4]){furn(k,"armchair",r.d1-1.5,q,1,0,{tone:k.tone});keep(r,r.d1-1.5,q,.7,.7);}round(k,r.d1-1.35,k.fy+.5,r.t0+2.5,.5,.04,OAK);round(k,r.d1-1.35,k.fy+.25,r.t0+2.5,.06,.5,OAK);
    // the glass he watches the channel through
    {const d=r.d1-.8,q=r.t1-1;for(let i=0;i<3;i++){const a=i*2.094,p=k.F.P(d,q);k.B.beam(p.x,k.fy+1.2,p.z,p.x+Math.cos(a)*.42,k.fy+.02,p.z+Math.sin(a)*.42,.035,.035,OAK);}const a=k.F.P(d-.4,q),b=k.F.P(d+.42,q);k.B.beam(a.x,k.fy+1.2,a.z,b.x,k.fy+1.34,b.z,.1,.1,BRASS);k.B.beam(b.x,k.fy+1.34,b.z,k.F.P(d+.55,q).x,k.fy+1.36,b.z,.13,.13,DARK);keep(r,d,q,.6,.5);}
    const s=k.put(r,"lo",r.d0+1.5,1.9,.5,.6);if(s){k.kit("credenza",s,{len:1.9,h:.82,deep:.46,n:3,tone:k.tone});bottles(k,r,"lo",s.a,k.fy+.83,1.1,.22);}const b=k.put(r,"front",r.t1-1.4,1.8,.34,.5);k.bookcase(r,b,1.8,2.3);const e=k.put(r,"front",r.t0+1.4,1.8,.34,.5);k.bookcase(r,e,1.8,2.3);
    over(k,c.d,t,{drop:.7,r:6});over(k,c.d,r.t0+2.6,{drop:.7,r:6});for(const q of [r.t0+.6,r.t1-.6])if(k.free(r,{d0:r.d1-.6,d1:r.d1-.2,t0:q-.2,t1:q+.2}))plant(k,r.d1-.45,q,7);
  };
  // ---- the study: his desk faces the door, the coast on the wall with a pin in every town that pays
  R.den=(r,k)=>{
    const c=mid(r),in_=c.d-.3;k.rug(in_,c.t,3.4,3.8,0x2b3a34);k.rug(in_,c.t,3.1,3.5,0x5a3a30);seat(k,r,"desk",furn(k,"bossDesk",in_-.55,c.t,1,0,{len:2.2,tone:k.tone}));keep(r,in_-.6,c.t,1.5,1.4);const y=k.fy+.78;k.hb(in_-.45,y+.02,c.t-.55,.3,.05,.42,0x5a1f1c);k.hb(in_-.45,y+.055,c.t-.55,.26,.02,.38,PAPER);round(k,in_-.5,y+.02,c.t+.7,.2,.03,BRASS);k.hb(in_-.5,y+.2,c.t+.7,.03,.34,.03,BRASS);k.hb(in_-.4,y+.37,c.t+.7,.16,.09,.34,GREEN);{const p=k.F.P(in_-.4,c.t+.7);k.B.lamp(p.x,p.z,y+.34,{r:3.4,i:.55});}
    for(const s of [-1,1])furn(k,"armchair",in_+1.55,c.t+s*.85,-1,-s*.25,{tone:k.tone});keep(r,in_+1.55,c.t,.6,1.5);
    // the chart: sea, coast, the towns
    const w="lo";canvas(k,r,w,c.d,k.fy+1.75,2.4,1.5,0xa9c0c4,[[-.35,.1,1.5,1.1,0xd9cfae],[.35,-.35,.7,.5,0xd9cfae],[-.75,.35,.6,.5,0xc9b890],[.1,.05,.02,1.1,0x8a6a4a],[-.35,-.02,1.4,.02,0x8a6a4a]]);[[-.8,.3],[-.5,-.1],[-.1,.35],[.15,-.05],[.4,-.35],[.55,-.5],[-.3,.05]].forEach((q,i)=>{const p=k.at(r,w,c.d+q[0],.07);round(k,p.d,k.fy+1.75+q[1],p.t,.045,.045,i===4?0xe9c33a:0xb8322a,{shape:"oct"});});
    const s=k.put(r,w,r.d0+1.2,1.6,.45,.5)||k.put(r,w,null,1.4,.45,.5);if(s)k.kit("credenza",s,{len:s.R.d1-s.R.d0,h:.78,deep:.44,tone:k.tone});
    for(const q of [r.d0+1.2,r.d1-1.4]){const b=k.put(r,"hi",q,1.9,.34,.5,{noWin:true});k.bookcase(r,b,1.9,2.4);}over(k,c.d,c.t,{kind:"dome",r:6,i:.5});
  };
  // ---- cards, on Thursdays; the harbour marshal has his own chair
  R.cards=(r,k)=>{const c=mid(r);round(k,c.d,k.fy+.74,c.t,1.75,.05,OAK,{seg:20});round(k,c.d,k.fy+.768,c.t,1.5,.012,GREEN,{seg:20});round(k,c.d,k.fy+.37,c.t,.34,.72,OAK);{const p=k.F.P(c.d,c.t);k.B.solid(p.x-.75,p.x+.75,p.z-.75,p.z+.75,k.fy,k.fy+.78);}keep(r,c.d,c.t,1.6,1.6);for(let i=0;i<6;i++){const a=i/6*6.2832+.3,d=c.d+Math.cos(a)*1.22,t=c.t+Math.sin(a)*1.22;seat(k,r,i?String(i):"head",furn(k,i?"chair":"armchair",i?d:c.d+Math.cos(a)*1.4,i?t:c.t+Math.sin(a)*1.4,-Math.cos(a),-Math.sin(a),{tone:k.tone}));for(let j=0;j<3;j++)round(k,c.d+Math.cos(a+j*.13-.13)*.6,k.fy+.785+.012*((i*3+j)%3),c.t+Math.sin(a+j*.13-.13)*.6,.045,.02+.024*((i*3+j)%3),[0xb8322a,0xeceae4,0x2a4a7a][j],{seg:8});for(const s of [0,1])k.hb(c.d+Math.cos(a-.35)*.55+s*.03,k.fy+.778,c.t+Math.sin(a-.35)*.55+s*.02,.09,.003,.062,0xf6f3ea);}
    over(k,c.d,c.t,{drop:1.05,r:4.8,i:.75,shade:GREEN});const s=k.put(r,"hi",null,1.8,.5,.6,{noWin:true});if(s){k.kit("credenza",s,{len:1.8,h:.9,deep:.46,n:3,tone:k.tone});bottles(k,r,s.wall,s.a,k.fy+.91,1.4,.22);}const b=k.put(r,"lo",null,1.5,.34,.5,{noWin:true});k.bookcase(r,b,1.5,2.1);};
  // ---- the gun room: long guns stood in glass, a bench to clean them at
  R.guns=(r,k)=>{const c=mid(r);for(const w of ["lo","hi"]){const s=k.put(r,w,r.d1-2.2,2.6,.42,.7,{noWin:true,tall:2.1})||k.put(r,w,null,1.8,.42,.7);if(!s)continue;const l=w==="lo"||w==="hi"?s.R.d1-s.R.d0:s.R.t1-s.R.t0;k.rw(r,w,s.a,k.fy+1.05,.04,l,2.1,.04,DARK);for(const e of [-1,1])k.rw(r,w,s.a+e*(l/2-.03),k.fy+1.05,.21,.06,2.1,.38,OAK);k.rw(r,w,s.a,k.fy+.2,.21,l,.4,.38,OAK);k.rw(r,w,s.a,k.fy+2.13,.21,l+.06,.08,.42,OAK);const n=Math.floor((l-.3)/.24);for(let i=0;i<n;i++){const a=s.a-l/2+.2+i*.24;k.rw(r,w,a,k.fy+.62,.2,.05,.42,.09,i%3?0x6a4326:0x23262a);k.rw(r,w,a,k.fy+1.2,.17,.032,.86,.045,0x23262a);k.rw(r,w,a,k.fy+1.0,.2,.045,.24,.07,0x2e3236);}k.rw(r,w,s.a,k.fy+1.3,.12,l-.12,.04,.08,OAK);const q=k.F.R(s.R.d0,s.R.d1,s.R.t0,s.R.t1);k.B.solid(q.x0,q.x1,q.z0,q.z1,k.fy,k.fy+2.1);}
    furn(k,"table",c.d,c.t,0,1,{len:1.6,deep:.8,seats:0,tone:k.tone});keep(r,c.d,c.t,.9,.6);k.hb(c.d,k.fy+.79,c.t,.36,.04,.9,0x6b6a3a);k.hb(c.d,k.fy+.83,c.t,.05,.05,.7,0x23262a);round(k,c.d+.3,k.fy+.82,c.t-.45,.07,.12,0xc99a3a);over(k,c.d,c.t,{drop:.8});};

  // ---- upstairs: his bed looks at the water
  R.master=(r,k)=>{
    const c=mid(r),t=r.t0+3.1,L=2.1;k.rug(r.d0+1.9,t,2.9,4.2,0x3f4a52);k.rug(r.d0+1.9,t,2.6,3.9,0x9a8f7e);const p=k.F.P(r.d0+.2+L/2,t);const bd=k.B.furn("bed",p.x,p.z,k.F.yaw(-1,0),{len:L,wide:2,tone:{linen:0xf0ece2,duvet:0x2f3f4a,frame:OAK}}),lot=k.plan.lot;if(lot&&lot.people&&bd&&bd.beds&&bd.beds[0])lot.people(k,r,"bed",{x:p.x,z:p.z,face:k.F.yaw(-1,0),bed:bd.beds[0]});k.B.loot(p.x,p.z,"mattress");{const f=k.wp(r,"front").at(t,.012),G={mat:"grain"},W=0x4a3528;f(0,.76,.022,2.7,1.52,.044,W,G);f.put({round:.012},0,1.55,.05,2.82,.07,.12,W,G);for(const e of [-1,1]){f.stand({lathe:"post",seg:12},e*1.36,0,.06,.1,1.62,.1,W,G);f.stand({lathe:"finial",seg:10},e*1.36,1.62,.06,.09,.14,.09,BRASS);}for(let i=0;i<5;i++)f.put({form:C.forms.pose(C.forms.shape({soft:.03,crown:.02},.5,1.08,.07),0,0,0)},-1.04+i*.52,.94,.075,1,1,1,0x8a7a62,{mat:"uph"});}
   keep(r,r.d0+1.2,t,1.4,1.8);
    for(const s of [-1,1]){const d=r.d0+.36,q=t+s*1.45,v=k.F.P(d,q);const y=k.FP.nightstand(k.B,k.F,d,q,OAK,1,0);k.FP.tableLamp(k.B,v.x,v.z,y,{r:3,i:.45,rect:k.loc(r)});}furn(k,"bench",r.d0+2.75,t,1,0,{len:1.5,tone:k.tone});keep(r,r.d0+2.75,t,.4,.9);
    for(const q of [r.t1-3.1,r.t1-1.5])furn(k,"armchair",r.d1-1.6,q,1,0,{tone:k.tone});keep(r,r.d1-1.6,r.t1-2.3,.6,1.5);mantel(k,r,"hi",r.d0+2.6,1.2,.8,0xc9b8a0,[[0,-.05,.4,.62,0x5a3a34],[0,.18,.2,.24,0xdcb894]]);keep(r,r.d0+2.6,r.t1,1.1,.9);
    const s=k.put(r,"lo",r.d1-1.8,1.6,.5,.7);if(s)k.kit("credenza",s,{len:1.6,h:.9,deep:.46,n:3,tone:k.tone});crown(k,c.d,c.t,1.1,k.ceil-.7,8,7);
  };
  R.wardrobe=(r,k)=>{const P=C.cityPenthouse.props,c=mid(r);let n=0;
    for(const w of ["lo","hi"]){const L=r.d1-r.d0-.5,s=k.put(r,w,c.d,L>5.8?5.6:Math.max(1.9,L),.62,.8,{noWin:true,tall:2.4})||k.put(r,w,null,1.9,.62,.8,{noWin:true,tall:2.4});if(!s)continue;const len=s.R.d1-s.R.d0,W=k.wallOf(r,w),q=k.at(r,w,s.a,0),p=k.F.P(q.d,q.t);P.wardrobeBays(k.B,p.x,p.z,k.F.yaw(0,W.dt),len);n++;}
    const I={d0:c.d-1.7,d1:c.d+1.7,t0:c.t-1,t1:c.t+1};if(n&&k.free(r,I)){const p=k.F.P(c.d,c.t);P.dressIsland(k.B,p.x,p.z,k.F.yaw(0,1),1.7);keep(r,c.d,c.t,1.7,1);}
    for(const w of ["front","back"]){const s=k.put(r,w,null,.8,.08,.6,{noWin:true,tall:2});if(s){k.FP.mirror(k.wp(r,w),s.a,1.12,.72,1.8,{frame:"wood"});break;}}over(k,c.d,c.t,{kind:"dome",r:5});};

  // ---- the salon: a floor to dance on, a bar along the hill side, sofas to the water, a stage for four
  R.party=(r,k)=>{
    const c=mid(r),W=r.t1-r.t0,b=c.t+1,len=9;k.rw(r,"back",b,k.fy+.52,1.5,len,1.04,.5,DARK);k.rw(r,"back",b,k.fy+1.07,1.48,len+.2,.06,.7,0x3b3a38,{mat:"stone"});k.rw(r,"back",b,k.fy+.12,1.79,len-.2,.05,.05,BRASS);const bp=k.F.R(r.d1-1.8,r.d1-1.15,b-len/2,b+len/2);k.B.solid(bp.x0,bp.x1,bp.z0,bp.z1,k.fy,k.fy+1.1);
    for(let j=0;j<3;j++){const y=k.fy+1.15+j*.42;k.rw(r,"back",b,y,.18,len-1,.04,.3,OAK);k.rw(r,"back",b,y-.03,.3,len-1,.02,.02,0xffd592,{glow:true});bottles(k,r,"back",b,y+.02,len-1.3,.16);}k.rw(r,"back",b,k.fy+.45,.24,len-1,.9,.46,OAK);k.rw(r,"back",b,k.fy+1.6,.02,len-1,1.4,.03,0x6b7a80);
    for(let i=0;i<9;i++){const q=furn(k,"stool",r.d1-2.15,b-len/2+.6+i*(len-1.2)/8,1,0,{h:.76,tone:k.tone});if(i%2)seat(k,r,"stool"+(i>>1),q);}keep(r,r.d1-1.3,b,1.3,len/2+.4);stand(k,r,"barman",r.d1-.72,b+1,-1,0);stand(k,r,"waiter",c.d+2.6,r.t0+6,-1,.3);stand(k,r,"bar",r.d1-2.6,b-len/2-.7,-.6,.4);
    // the stage in the west corner, four stands and a drum
    {const d=2.3,t=r.t0+2.1;k.hb(d,k.fy+.15,t,3.8,.3,3.8,DARK,{mat:"wood"});const p=k.F.R(d-1.9,d+1.9,t-1.9,t+1.9);k.B.solid(p.x0,p.x1,p.z0,p.z1,k.fy,k.fy+.3);round(k,d-.8,k.fy+.62,t-.7,.62,.6,0x8a2f2a);for(const e of [[-.3,-1.2],[-1.3,-.2],[-.4,-.1]])round(k,d+e[0]*.9,k.fy+.72,t+e[1]*.9,.4,.3,0xe4ded0);for(const e of [[1.2,.9],[.2,1.3]]){round(k,d+e[0],k.fy+1,t+e[1],.03,1.4,0x2a2c2e,{seg:6});k.hb(d+e[0],k.fy+1.72,t+e[1],.08,.1,.08,0x1c1d1f);}for(const e of [-1,1])k.hb(d+e*1.6,k.fy+.8,t+1.6,.42,1,.4,0x1c1d1f);keep(r,d,t,2.1,2.1);[[1.05,.75],[.05,1.05],[-1.35,-1.05]].forEach((e,i)=>stand(k,r,"band"+i,d+e[0]-(i<2?.32:0),t+e[1]-(i<2?.25:0),i<2?.5:.9,i<2?.85:.6,.3));}
    k.hb(c.d-.6,k.fy+.008,c.t+.6,4.8,.012,6.4,0x2a211b,{faces:4});for(let i=0;i<4;i++)for(let j=0;j<5;j++)if((i+j)%2)k.hb(c.d-2.4+i*1.2,k.fy+.016,c.t-1.96+j*1.28,1.18,.006,1.26,0xd9cdb6,{faces:4});
    for(let i=0;i<6;i++){const a=i*1.047+.3,rr=i%2?1.9:1.1;stand(k,r,"dance"+i,c.d-.6+Math.cos(a)*rr*.9,c.t+.6+Math.sin(a)*rr*1.25,-Math.cos(a+.5),-Math.sin(a+.5));}
    for(const [i,t] of [r.t0+6.4,r.t1-7.4,r.t1-3].entries()){const s=k.put(r,"front",t,2.6,.92,.9);if(s){const q=k.kit("sofa",s,{len:2.6,tone:{cloth:0x6b2f34,wood:OAK}});seat(k,r,"sofa"+i,q,0);seat(k,r,"sofb"+i,q,1);const u=k.at(r,"front",s.a,1.6);furn(k,"coffee",u.d,u.t,1,0,{len:1.2,deep:.5,tone:k.tone});}}
    for(const [d,t] of [[c.d+1.2,r.t0+4.6],[c.d-1.4,r.t1-1.6],[c.d+2,r.t1-1.7],[c.d+3.4,r.t0+2]]){round(k,d,k.fy+1.06,t,.7,.04,0x3b3a38,{seg:14});round(k,d,k.fy+.54,t,.08,1,BRASS);round(k,d,k.fy+.02,t,.46,.04,BRASS);const p=k.F.P(d,t);k.B.solid(p.x-.3,p.x+.3,p.z-.3,p.z+.3,k.fy,k.fy+1.08);round(k,d,k.fy+1.13,t+.12,.06,.12,0xe9eef0,{glass:true,seg:8});}
    crown(k,c.d-.6,c.t+.6,2.3,k.ceil-1,14,9);for(const t of [r.t0+3,r.t1-3])over(k,c.d+.4,t,{drop:.9,r:7});for(let i=0;i<4;i++)over(k,r.d1-1.5,b-3.3+i*2.2,{drop:.95,r:3.2,i:.5,shade:0x6b2f34});void W;
  };

  // ---- the men: six screens, the yard on them, a rack behind, a hand of cards left lying
  R.guards=(r,k)=>{
    const s=k.put(r,"hi",r.d0+2.6,3.2,.8,1.2);if(s){const y=k.fy+.74;k.rw(r,s.wall,s.a,y,.42,3.2,.05,.8,0x4a4d50);for(const e of [-1.5,0,1.5])k.rw(r,s.wall,s.a+e,k.fy+.36,.42,.06,.72,.74,0x2c2f32);for(let j=0;j<2;j++)for(let i=0;i<3;i++){const a=s.a-1+i,h=y+.42+j*.58;k.rw(r,s.wall,a,h,.1,.94,.54,.06,0x15171a);k.rw(r,s.wall,a,h,.134,.86,.46,.008,[0x5f7f78,0x4a666c,0x6a8a7a][(i+j)%3],{glow:true});k.rw(r,s.wall,a-.1,h-.1,.14,.5,.12,.004,0x9fb6a4,{glow:true});k.rw(r,s.wall,a+.22,h+.06,.14,.14,.2,.004,0x22302e,{glow:true});}for(let i=0;i<2;i++){k.rw(r,s.wall,s.a-.6+i*1.2,y+.045,.56,.42,.03,.16,0x1d1f22);const p=k.at(r,s.wall,s.a-.6+i*1.2,1.25),h=furn(k,"taskChair",p.d,p.t,0,s.dt?-s.dt:0,{});if(!i)seat(k,r,"screens",h);}round(k,k.at(r,s.wall,s.a+1.3,.5).d,y+.08,k.at(r,s.wall,s.a+1.3,.5).t,.08,.1,0xeceae4,{seg:9});}
    const c={d:(r.d0+r.d1)/2+.6,t:r.t0+3.1};const T=k.tableSet(r,c.d,c.t,1.6,.9,4,false);for(const i of [0,1])seat(k,r,"table"+i,T&&T.piece,i*2);for(let i=0;i<7;i++)k.hb(c.d-.2+(i*3%5)*.09,k.fy+.765,c.t-.4+i*.13,.09,.003,.062,i%2?0xb8322a:0xf6f3ea);over(k,c.d,c.t,{drop:.8,shade:0x3a3d40});
    const g=k.put(r,"back",r.t1-4.6,2,.36,.6);if(g){k.rw(r,"back",g.a,k.fy+1.25,.03,2,1.5,.04,OAK);k.rw(r,"back",g.a,k.fy+.62,.16,2,.06,.26,OAK);for(let i=0;i<6;i++){const a=g.a-.82+i*.33;k.rw(r,"back",a,k.fy+.84,.14,.05,.4,.1,0x23262a);k.rw(r,"back",a,k.fy+1.34,.12,.034,.7,.05,0x23262a);}}
    const l=k.put(r,"front",r.t1-1.4,1.7,.5,.7,{noWin:true});if(l)k.kit("locker",l,{n:4});
    // a sofa before a set, where the ones off shift sit; the coffee that is always on
    const v=k.put(r,"back",r.t0+6.6,1.5,.42,2.9);if(v){k.FP.drawTV(k.B,v.x,v.z,v.yaw,1.5);const q=k.at(r,"back",v.a,3);seat(k,r,"sofa",furn(k,"sofa",q.d,q.t,1,0,{len:2.1,tone:{cloth:0x4a4238,wood:DARK}}));const u=k.at(r,"back",v.a,1.95);furn(k,"coffee",u.d,u.t,1,0,{len:1.1,deep:.5,tone:k.tone});keep(r,u.d-.5,u.t,1.6,1.2);}
    const m=k.put(r,"front",r.t0+1.1,1.2,.5,.6);if(m){k.kit("credenza",m,{len:1.2,h:.88,deep:.46,tone:k.tone});k.hb(m.d,k.fy+1.06,m.t-.2,.28,.34,.3,0x1f2124);round(k,m.d+.02,k.fy+.97,m.t-.2,.12,.13,0x4a2a18,{glass:true});for(let i=0;i<4;i++)round(k,m.d,k.fy+.93,m.t+.16+i*.09,.07,.09,0xeceae4,{seg:8});}over(k,r.d0+2.4,r.t1-2.6,{kind:"strip",len:1.5,r:5.5});
  };
  // ---- where it is counted: a steel table, two machines, scales, crates, the door you do not come through
  R.count=(r,k)=>{
    const c=mid(r);k.hb(c.d,k.fy+.86,c.t,1.1,.05,3,STEEL);for(const a of [-.48,.48])for(const b of [-1.4,0,1.4])k.hb(c.d+a,k.fy+.42,c.t+b,.05,.84,.05,STEEL);k.hb(c.d,k.fy+.22,c.t,.95,.03,2.8,0x5a6064);const p=k.F.R(c.d-.55,c.d+.55,c.t-1.5,c.t+1.5);k.B.solid(p.x0,p.x1,p.z0,p.z1,k.fy,k.fy+.89);keep(r,c.d,c.t,1.2,1.7);r.table={d:c.d,t:c.t,y:k.fy+.885};k.plan.countAt={d:c.d,t:c.t,y:k.fy+.885};
    for(const s of [-.8,.8]){k.hb(c.d-.2,k.fy+1.0,c.t+s,.3,.22,.34,0x2b2f33);k.hb(c.d-.05,k.fy+1.08,c.t+s,.1,.1,.24,0x9ad0a4,{glow:true});}for(const s of [-1,1]){const q=furn(k,"stool",c.d+.95,c.t+s*.8,-1,0,{h:.6,tone:k.tone});if(s>0)seat(k,r,"stool",q);}stand(k,r,"stand",r.d0+.9,c.t-1.9,1,.4);
    for(const w of ["hi","back","lo"]){const s=k.put(r,w,null,2,.5,.7,{noWin:true,tall:1.9});if(!s)continue;for(const e of [-.98,.98])k.rw(r,w,s.a+e,k.fy+.95,.26,.04,1.9,.46,STEEL);for(let j=0;j<4;j++){const y=k.fy+.15+j*.55;k.rw(r,w,s.a,y,.26,1.94,.03,.46,STEEL);if(j<3)for(let i=0;i<3+(j%2);i++)k.rw(r,w,s.a-.7+i*(1.4/(2+(j%2))),y+.17,.26,.38,.3,.36,[0xb58a55,0x5a6a72,0xa67c4a][(i+j)%3]);}const q=k.F.R(s.R.d0,s.R.d1,s.R.t0,s.R.t1);k.B.solid(q.x0,q.x1,q.z0,q.z1,k.fy,k.fy+1.9);}
    // iron in the windows
    for(const w of ["front","back","lo","hi"])for(const q of k.winsOn(r,w)){const n=Math.max(3,Math.round((q.a1-q.a0)/.16)),y=k.fl.y-k.plan.tops[k.k]+(q.y0+q.y1)/2;for(let i=0;i<=n;i++)k.rw(r,w,q.a0+(q.a1-q.a0)*i/n,y,-.06,.022,q.y1-q.y0,.022,0x2a2d30);for(const e of [.25,.75])k.rw(r,w,(q.a0+q.a1)/2,q.y0+(q.y1-q.y0)*e,-.06,q.a1-q.a0,.03,.03,0x2a2d30);}
    over(k,c.d,c.t-.8,{kind:"strip",len:1.4,r:5});over(k,c.d,c.t+1,{kind:"strip",len:1.4,r:5});
  };
  void far;
  if(C.frontier)C.frontier.roomKit={mid,over,keep,furn,plant,round,crown,canvas,canvasOn,ship,bottles,seat,stand,OAK,DARK,BRASS,STEEL,PAPER};          // (the next house draws with the same hands: vane_rooms.js)
})(window.CBZ);
