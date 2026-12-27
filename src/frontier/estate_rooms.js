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
  const mid=r=>({d:(r.d0+r.d1)/2,t:(r.t0+r.t1)/2});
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

  /* A ROOM AS IT COMES. Each of these was drawn for one room of one house; a mansion has them in every size and with doors
     in any wall. What stands on the floor stands where it was drawn if that is clear of the doors and leaves a way round it,
     else at the nearest place that does (settle), else smaller or not at all; what stands on a wall is put's.            */
  const WAY=.8,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),ALL=["front","lo","hi","back"],SLIDE=[0];for(let i=1;i<=30;i++)SLIDE.push(i*.2,-i*.2);
  const RING=[];for(let i=-16;i<=16;i++)for(let j=-16;j<=16;j++)RING.push([i*.2,j*.2]);RING.sort((a,b)=>Math.hypot(a[0],a[1])-Math.hypot(b[0],b[1]));
  // which of a box's sides (d0, d1, t0, t1) have no way past them
  const tight=(r,b,way)=>[{d0:b.d0-way,d1:b.d0,t0:b.t0,t1:b.t1},{d0:b.d1,d1:b.d1+way,t0:b.t0,t1:b.t1},{d0:b.d0,d1:b.d1,t0:b.t0-way,t1:b.t0},{d0:b.d0,d1:b.d1,t0:b.t1,t1:b.t1+way}].map(q=>q.d0<r.d0-.01||q.d1>r.d1+.01||q.t0<r.t0-.01||q.t1>r.t1+.01||r._keep.some(c=>!c.door&&!c.way&&q.d1>c.d0+.02&&q.d0<c.d1-.02&&q.t1>c.t0+.02&&q.t0<c.t1-.02));
  const settle=(k,r,d,t,hd,ht,o)=>{
    const way=o&&o.way||WAY,most=o&&o.most!=null?o.most:2;
    for(let n=-1;n<=most;n++)for(const e of n<0?[RING[0]]:RING){
      const b={d0:d+e[0]-hd,d1:d+e[0]+hd,t0:t+e[1]-ht,t1:t+e[1]+ht};if(!k.free(r,b))continue;
      const q=tight(r,b,way);if(q[0]&&q[1]||q[2]&&q[3]||q.filter(Boolean).length>(n<0?most:n))continue;
      r._keep.push(b);return{d:d+e[0],t:t+e[1]};
    }
    return null;
  };
  // a wall's own frame: x along it, y off it into the room
  const on=(k,r,w)=>{const W=k.wallOf(r,w),S=W.d!=null,P=(x,y)=>k.at(r,w,x,y);return{w,lo:W.lo,hi:W.hi,deep:W.deep,mid:(W.lo+W.hi)/2,P,
    dir:(x,y)=>S?[W.dd*y,x]:[x,W.dt*y],box:(x0,x1,y0,y1)=>{const p=P(x0,y0),q=P(x1,y1);return{d0:Math.min(p.d,q.d),d1:Math.max(p.d,q.d),t0:Math.min(p.t,q.t),t1:Math.max(p.t,q.t)};},
    furn:(n,x,y,dx,dy,o)=>{const p=P(x,y);return S?furn(k,n,p.d,p.t,W.dd*dy,dx,o):furn(k,n,p.d,p.t,dx,W.dt*dy,o);},
    hb:(x,y,Y,wx,h,wy,col,o)=>{const p=P(x,y);k.hb(p.d,Y,p.t,S?wy:wx,h,S?wx:wy,col,o);},rug:(x,y,wx,wy,col)=>{const p=P(x,y);k.rug(p.d,p.t,S?wy:wx,S?wx:wy,col);},
    round:(x,Y,y,w,h,col,o)=>{const p=P(x,y);round(k,p.d,Y,p.t,w,h,col,o);}};};
  const glass=(k,r)=>["back","front","lo","hi"].filter(w=>k.winsOn(r,w).length);
  // the stretch of wall [x-h, x+h] nearest to `a` off which [y0, y1] is clear, and not all three sides of that shut
  const along=(k,r,w,a,h,y0,y1,also)=>{const f=on(k,r,w),S=w==="front"||w==="back";if(f.hi-f.lo<2*h)return null;for(const e of SLIDE){const x=clamp(a==null?f.mid:a,f.lo+h,f.hi-h)+e;if(x-h<f.lo-.01||x+h>f.hi+.01)continue;const b=f.box(x-h,x+h,y0,y1);if(!k.free(r,b))continue;const q=tight(r,b,WAY);if(q[{front:1,back:0,lo:3,hi:2}[w]]&&q[S?2:0]&&q[S?3:1])continue;if(also&&!also(x))continue;return{f,x,b};}return null;};
  // two sofas face to face with a low table between; where that is too much, one alone. h: half as wide, y: off the wall, v: half as deep
  const SETS=[{h:2.3,y:3.1,v:1.4,s:1.75,len:2.5,c:[1.5,.8]},{h:1.98,y:2.75,v:1.1,s:1.5,len:2,c:[1.2,.6]},{h:1.15,y:2.75,v:1.1,s:0,len:2.1,c:[1.1,.55]}];
  const sofas=(k,r,f,x,y,q)=>{
    const c=q.s?Math.min(q.h-.2,2.1):1.3;f.rug(x,y,c*2,q.v*2+.7,0x2f3f4a);f.rug(x,y,c*2-.3,q.v*2+.4,0x8a7a62);
    if(q.s)for(const s of [-1,1]){const p=f.furn("sofa",x+s*q.s,y,-s,0,{len:q.len,tone:k.tone});if(s<0)seat(k,r,"sofa",p,1);}else seat(k,r,"sofa",f.furn("sofa",x,y+.62,0,-1,{len:q.len,tone:k.tone}),0);
    const u=q.s?y:y-.5;f.furn("coffee",x,u,q.s?1:0,q.s?0:1,{len:q.c[0],deep:q.c[1],tone:k.tone});const m=(a,b)=>q.s?[x+b,u+a]:[x+a,u+b],o=m(.3,.08),j=m(-.35,.1);f.hb(o[0],o[1],k.fy+.45,.24,.05,.32,0x7b2f2a);f.round(j[0],k.fy+.5,j[1],.12,.18,0x9a6a22,{glass:true});for(const s of [-.1,.12]){const g=m(-.2,s);f.round(g[0],k.fy+.46,g[1],.07,.09,0xe9eef0,{glass:true,seg:8});}
  };
  // a fire on one of the walls [[wall, along], ...] with its picture. `sit`: the sofas go before it, and their middle comes back
  const fire=(k,r,ws,sit,wide,high,ground,bars)=>{
    const pic=!wide?{free:true}:{free:true,over:(f,h)=>canvasOn(f,wide,high,ground,bars,Math.min(1,(h-.12)/high))},hearth=(w,a)=>{const n=r._keep.length,P=k.put(r,w,a,1.95,.76,.55,{noWin:true,tall:3});if(P&&sit&&Math.abs(P.a-a)>.06){r._keep.length=n;r._sg=null;return null;}return P;};
    if(!sit){for(const [w,a] of ws){const P=hearth(w,a);if(P){k.fireplace(r,w,P.a,pic);return P;}}return null;}
    for(const q of SETS)for(const [w,a] of ws){let P=null;const g=along(k,r,w,a,q.h,q.y-q.v,q.y+q.v,x=>P=hearth(w,x));if(!g)continue;k.fireplace(r,w,P.a,pic);r._keep.push(g.b);sofas(k,r,g.f,g.x,q.y,q);return Object.assign({w},g.f.P(g.x,q.y));}
    return null;
  };
  // two chairs turned to a window, a little table between them
  const pair=(k,r,ws)=>{for(const [w,a] of ws){const g=along(k,r,w,a,1.45,.85,2.1);if(!g)continue;r._keep.push(g.b);for(const s of [-1,1])g.f.furn("armchair",g.x+s*.9,1.5,0,-1,{tone:k.tone});g.f.round(g.x,k.fy+.5,1.35,.5,.04,OAK);g.f.round(g.x,k.fy+.25,1.35,.06,.5,OAK);return g;}return null;};
  const potted=(k,r,d,t,s)=>{const b={d0:d-.3,d1:d+.3,t0:t-.3,t1:t+.3};if(k.free(r,b)){r._keep.push(b);plant(k,d,t,s);}};
  // the first of some walls with bare width for a picture
  const bare=(k,r,ws,a,wide)=>{for(const w of ws){const W=k.wallOf(r,w);for(const x of [a,(W.lo+W.hi)/2,W.lo+wide/2+.4,W.hi-wide/2-.4])if(x-wide/2>W.lo+.1&&x+wide/2<W.hi-.1&&k.clearOf(r,w,x,wide))return{w,a:x};}return null;};
  const ship=(k,d,y,t,l)=>{const T=(o,q,h,w,b,c)=>k.hb(d,y+q,t+o,b,h,w,c);T(0,.05,.1,l,.17,0x7c2a22);T(0,.13,.07,l*1.03,.19,0x20262c);for(let i=0;i<9;i++)for(let j=0;j<(i%3?2:1);j++)T(-l*.40+i*l*.078,.2+j*.062,.058,l*.07,.16,CARGO[(i*5+j*3)%6]);T(l*.39,.29,.24,l*.09,.15,0xeceae4);T(l*.45,.34,.12,l*.03,.05,0xb8432e);};
  const bottles=(k,r,w,a,y,len,off)=>{const n=Math.floor(len/.11),f=k.wp(r,w,a);for(let i=0;i<n;i++)k.TH.bottle(f,-len/2+.06+i*.11,y-k.fy,off,[0x3a5a2e,0x6b3a16,0x9a6a22,0x2c3a4a,0xb9c4c0][i*3%5],.29+(i*7%5)*.02);};

  // ---- the hall: marble, one ring of light, a table with flowers, the first ship he owned in a glass case
  R.greathall=(r,k)=>{
    const g=k.plan.g,own=Number.isFinite(g.c0+g.c1),m=mid(r),D=r.d1-r.d0>r.t1-r.t0;                       // (own: the hall it was drawn for, with the passage and the stair in it)
    const f=own?null:fire(k,r,[["back",null],["lo",null],["hi",null],["front",null]],true,1.7,1,0x3a4a3a,[[0,-.3,1.7,.4,0x4a5a34],[-.3,.02,.6,.3,0x6a7a5a],[.35,-.02,.24,.44,0x5a3a28]]);
    const c=settle(k,r,own?3.5:f?2*m.d-f.d:m.d,own?-1:f?2*m.t-f.t:m.t,.9,.9);crown(k,own?2.9:m.d,own?-.9:m.t,1.5,k.ceil-.52,10,8);
    if(c){k.rug(c.d,c.t,2.5,2.5,0x6b2f2a);k.rug(c.d,c.t,2.2,2.2,0xb79a6a);round(k,c.d,k.fy+.38,c.t,.3,.74,OAK);round(k,c.d,k.fy+.77,c.t,1.25,.05,OAK);round(k,c.d,k.fy+.93,c.t,.24,.28,0x2f5f86);
    for(let i=0;i<11;i++){const a=i*2.4,q=.04+.024*i,h=1.42-.03*i+.03*(i%3),d=c.d+Math.cos(a)*q,t=c.t+Math.sin(a)*q,p=k.F.P(c.d+Math.cos(a)*.04,c.t+Math.sin(a)*.04),e=k.F.P(d,t);k.B.beam(p.x,k.fy+1.05,p.z,e.x,k.fy+h-.03,e.z,.012,.012,0x4e6b3f);if(i%4===3){const o=k.F.P(d+Math.cos(a)*.1,t+Math.sin(a)*.1);k.B.beam(p.x,k.fy+1.08,p.z,o.x,k.fy+1.2,o.z,.012,.055,0x3f5f38);continue;}const w=[0xf1eadf,0xd99a96,0xf1eadf][i%3];round(k,d,k.fy+h,t,.105,.06,w,{seg:8,taper:.35});round(k,d,k.fy+h+.034,t,.075,.02,k.shade(w,.9),{seg:7});round(k,d,k.fy+h+.048,t,.03,.018,0xd9b24a,{seg:6});}{const p=k.F.P(c.d,c.t);k.B.solid(p.x-.55,p.x+.55,p.z-.55,p.z+.55,k.fy,k.fy+.8);}}
    for(const w of ["lo","hi"]){const s=k.put(r,w,own?5.4:null,1.8,.5,.6,{noWin:true});if(!s)continue;k.kit("credenza",s,{len:1.8,h:.8,deep:.46,n:3,tone:k.tone});ship(k,s.d,k.fy+.84,s.t,1.15);const q=k.F.P(s.d,s.t);k.B.box(q.x,k.fy+1.06,q.z,k.F.alongX?.36:1.4,.5,k.F.alongX?1.4:.36,0xdfeaea,{glass:true});k.hb(s.d,k.fy+1.325,s.t,1.42,.03,.38,BRASS);
      canvas(k,r,w,s.a,k.fy+2.15,1.7,.95,0x7f98a4,[[0,-.28,1.7,.4,0x3d5a66],[-.2,-.06,.9,.16,0x5a2f28],[.1,.06,.2,.2,0xe4dcc8],[.55,.24,.24,.24,0xe9c98a]]);break;}
    stand(k,r,"stand",6.9,-2.6,-1,.2);if(own){for(const t of [-3.3,1.5])plant(k,.6,t,t>0?3:5);for(const t of [-9,9])over(k,(g.c0+g.c1)/2,t,{kind:"dome",r:6});return;}
    for(const d of [r.d0+.6,r.d1-.6])for(const t of [r.t0+.6,r.t1-.6])potted(k,r,d,t,t>m.t?3:5);
    for(const e of [-.32,.32])over(k,m.d+(D?e*(r.d1-r.d0):0),m.t+(D?0:e*(r.t1-r.t0)),{kind:"dome",r:6});
  };
  R.pantry=(r,k)=>{for(const w of ["front","back","lo","hi"]){const s=k.put(r,w,null,2,.45,.7,{noWin:true,tall:1.9});if(!s)continue;for(const e of [-1,1])k.rw(r,w,s.a+e*.97,k.fy+.95,.24,.05,1.9,.44,OAK);for(let j=0;j<5;j++){const y=k.fy+.12+j*.42;k.rw(r,w,s.a,y,.24,1.9,.03,.44,OAK);if(j===4)break;if(j>1)bottles(k,r,w,s.a,y+.015,1.7,.2);else for(let i=0;i<5;i++)k.rw(r,w,s.a-.74+i*.37,y+.14,.24,.3,.22+.05*(i%2),.34,[0xb58a55,0xd9d0bc,0x7a5a3a,0x8a3b34][(i+j)%4]);}const q=k.F.R(s.R.d0,s.R.d1,s.R.t0,s.R.t1);k.B.solid(q.x0,q.x1,q.z0,q.z1,k.fy,k.fy+1.9);}};
  // ---- the kitchen has a second line of work down the middle, pans over it
  R.island=(r,k)=>{
    const m=mid(r);let c=null,D=true,l=2.8;
    for(const q of [2.8,2])for(const v of [true,false])if(!c&&(c=settle(k,r,m.d-(v?.2:0),m.t+(v?.6:0),v?q/2+.1:.6,v?.6:q/2+.1,{way:.95,most:1}))){D=v;l=q;}
    if(!c)return;
    const at=(x,y)=>D?[c.d+x,c.t+y]:[c.d+y,c.t+x],B=(x,Y,y,a,h,b,col)=>{const p=at(x,y);k.hb(p[0],Y,p[1],D?a:b,h,D?b:a,col);};k.FP.islandUnit(k.fp(c.d,c.t,D?0:1,D?1:0),l,{tier:"rich",seed:k.salt});
    B(0,k.ceil-.72,0,l-.5,.03,.5,STEEL);for(const e of [-1,1])B(e*(l/2-.3),k.ceil-.36,0,.02,.72,.02,STEEL);const n=l>2.4?7:5;for(let i=0;i<n;i++){const x=(i-(n-1)/2)*.32,w=.2+.05*(i%3),p=at(x,i%2?.14:-.14);round(k,p[0],k.ceil-.95,p[1],w,.13,i%3?0x9a5a34:0x4a4d50);k.hb(p[0],k.ceil-.82,p[1],.02,.18,.02,DARK);}
    {const p=at(.1,-1.05);stand(k,r,"island",p[0],p[1],D?0:1,D?1:0);}for(const y of [-1.8,2.2]){const p=at(0,y);if(p[0]>r.d0+.4&&p[0]<r.d1-.4&&p[1]>r.t0+.4&&p[1]<r.t1-.4)over(k,p[0],p[1],{kind:"dome",r:6});}
  };
  // ---- the men's own table, a rail with their jackets, a board of keys
  R.staffroom=(r,k)=>{const c=mid(r);const T=k.tableSet(r,c.d-.4,c.t,1.9,.85,6,true);seat(k,r,"seat",T&&T.piece,1);over(k,c.d-.4,c.t,{kind:"pendant",drop:.7});const l=k.put(r,"lo",null,1.7,.5,.7,{noWin:true});if(l)k.kit("locker",l,{n:4});const s=k.put(r,"hi",null,1.5,.45,.6,{noWin:true});if(s){k.kit("credenza",s,{len:1.5,h:.86,deep:.45,tone:k.tone});k.hb(s.d,k.fy+1.03,s.t,.3,.32,.26,0x2a2c2e);k.hb(s.d+.45,k.fy+.93,s.t,.24,.12,.2,0xe9e4da);}};

  // ---- a table for sixteen, laid; his chair at the head has arms
  R.dining16=(r,k)=>{
    // as long as the room lets it be, across the room or down it
    const m=mid(r);let c=null,X=false,l=0;for(let q=6.8;!c&&q>=1.7;q-=.75)for(const x of r.d1-r.d0>r.t1-r.t0+.5?[true,false]:[false,true])if(!c&&(c=settle(k,r,m.d,m.t,x?q/2+1.1:1.3,x?1.3:q/2+1.1,{most:1}))){X=x;l=q;}
    if(c){
      const n=clamp(Math.floor((l-.5)/.75),2,7),at=(x,y)=>X?[c.d+x,c.t+y]:[c.d+y,c.t+x],chair=(nm,x,y,dx,dy)=>{const p=at(x,y);return furn(k,nm,p[0],p[1],X?dx:dy,X?dy:dx,{tone:k.tone});},rug=(a,b,col)=>k.rug(c.d,c.t,X?a:b,X?b:a,col);rug(l+1.9,3.3,0x3a2a30);rug(l+1.6,3,0x7a3b34);
      // the table: a long top on turned pedestals, each on four feet, a stretcher through them; x along it, every place laid
      const G={mat:"grain"},f=k.fp(c.d,c.t,X?0:1,X?1:0),T=f.at(0,0,0,.765),DK=shadeOf(k,OAK),o=Math.max(l/2-.8,l*.28);f.put({round:.016},0,.742,0,l,.046,1.3,OAK,G);f(0,.68,0,l-.3,.085,1.02,DK,G);f.put({round:.006},0,.634,0,l-.27,.018,1.05,OAK,G);f(0,.19,0,o*2,.07,.09,DK,G);
      for(const e of l>3?[-1,0,1]:[-1,1]){const g=f.at(e*o,0);f.put({round:.012},e*o,.6,0,.3,.06,.8,OAK,G);g.stand({lathe:"balus",seg:14},0,.14,0,.23,.44,.23,OAK,G);for(const s of [-1,1])g.tube([[0,.24,s*.06],[0,.2,s*.2],[0,.08,s*.38],[0,.03,s*.5]],.036,OAK,{seg:7,mat:"grain"});}
      T.put({round:.002},0,.003,0,l*.8,.006,.32,0xe4dac6,{mat:"uph"});const p=X?k.F.R(c.d-l/2,c.d+l/2,c.t-.65,c.t+.65):k.F.R(c.d-.65,c.d+.65,c.t-l/2,c.t+l/2);k.B.solid(p.x0,p.x1,p.z0,p.z1,k.fy,k.fy+.77);
      const lay=(x,z,turn)=>k.TH.place(T.at(x,z,turn),0,0,0,true);
      for(let i=0;i<n;i++){const x=-l/2+.55+i*(l-1.1)/(n-1);for(const s of [-1,1]){chair("chair",x,s*.93,0,-s);lay(x,s*.45,s>0?Math.PI:0);}}
      seat(k,r,"head",chair("armchair",l/2+.72,0,-1,0));if(!X)stand(k,r,"stand",c.d-2.3,c.t+l/2-.4,1,.2);chair("chair",-l/2-.5,0,1,0);for(const e of [-1,1])lay(e*(l/2-.24),0,-e*Math.PI/2);k.TH.vase(T,0,.006,0,k.salt+4,{h:.22});
      for(const e of l>4?[-1,1]:[0]){const q=at(e*l*.26,0);crown(k,q[0],q[1],1.05,k.ceil-1,8,5.5);if(e)for(let i=0;i<3;i++)k.TH.candle(T,e*l*.26+(i-1)*.15,.006,0,i===1?.36:.3,BRASS);else for(const s of [-1,1])k.TH.candle(T,s*.3,.006,0,.3,BRASS);}
    }else over(k,m.d,m.t,{drop:.7,r:6});
    for(const w of ALL){const s=k.put(r,w,w==="front"?r.t0+1.7:null,2.2,.5,.6,{noWin:true});if(!s)continue;k.kit("credenza",s,{len:2.2,h:.88,deep:.48,n:4,tone:k.tone});bottles(k,r,w,s.a-.6,k.fy+.89,.7,.24);const q=k.at(r,w,s.a+.5,.27);round(k,q.d,k.fy+.97,q.t,.3,.16,0xc9cdd1);canvas(k,r,w,s.a,k.fy+1.85,1.5,.95,0x3a3028,[[0,-.1,.7,.6,0x7a4a34],[-.12,.05,.26,.34,0xd9b48e],[.3,-.3,.5,.2,0x9a8a5a]]);break;}
  };
  const shadeOf=(k,c)=>k.shade(c,.8);
  // ---- where he sits in the evening: two sofas at a fire, and chairs turned to the ships
  R.lounge=(r,k)=>{
    const c=mid(r),f=fire(k,r,[["hi",c.d],["lo",null],["back",null],["front",null]],true,1.5,.95,0xb7c4c4,[[0,-.3,1.5,.34,0x2f5f86],[-.3,-.04,.5,.3,0x6b7a5a],[.35,.12,.1,.5,0x8a8f93],[.42,.34,.42,.05,0x8a8f93]]);
    // a room this large has more than one place to sit in it
    const o=f?{d:2*c.d-f.d,t:2*c.t-f.t}:c,big=!f||(r.d1-r.d0)*(r.t1-r.t0)>105,L=r.d1-r.d0>r.t1-r.t0;
    if(big)for(const q of SETS){const s=settle(k,r,L?o.d:c.d,L?c.t:o.t,L?q.h:q.v,L?q.v:q.h,{most:1});if(!s)continue;sofas(k,r,on(k,r,L?"lo":"front"),L?s.d:s.t,L?s.t-r.t0:s.d-r.d0,q);over(k,s.d,s.t,{drop:.7,r:6});break;}
    pair(k,r,[["back",r.t0+2.5]].concat(glass(k,r).filter(w=>!f||w!==f.w).map(w=>[w,null])));
    // the glass he watches the channel through
    {const d=r.d1-.8,q=r.t1-1,b={d0:d-.6,d1:d+.6,t0:q-.5,t1:q+.5};if(k.winsOn(r,"back").length&&k.free(r,b)){for(let i=0;i<3;i++){const a=i*2.094,p=k.F.P(d,q);k.B.beam(p.x,k.fy+1.2,p.z,p.x+Math.cos(a)*.42,k.fy+.02,p.z+Math.sin(a)*.42,.035,.035,OAK);}const a=k.F.P(d-.4,q),e=k.F.P(d+.42,q),h=k.F.P(d+.55,q);k.B.beam(a.x,k.fy+1.2,a.z,e.x,k.fy+1.34,e.z,.1,.1,BRASS);k.B.beam(e.x,k.fy+1.34,e.z,h.x,k.fy+1.36,h.z,.13,.13,DARK);r._keep.push(b);}}
    for(const w of ["lo","hi","front","back"]){const s=k.put(r,w,w==="lo"?r.d0+1.5:null,1.9,.5,.6);if(!s)continue;k.kit("credenza",s,{len:1.9,h:.82,deep:.46,n:3,tone:k.tone});bottles(k,r,w,s.a,k.fy+.83,1.1,.22);break;}
    let n=0;for(const [w,a] of [["front",r.t1-1.4],["front",r.t0+1.4],["lo",null],["hi",null],["back",null]]){if(n>1)break;const b=k.put(r,w,a,1.8,.34,.5,{noWin:true});if(b){k.bookcase(r,b,1.8,2.3);n++;}}
    if(f)over(k,f.d,f.t,{drop:.7,r:6});if(!big&&Math.hypot(o.d-f.d,o.t-f.t)>2.6)over(k,clamp(o.d,r.d0+1,r.d1-1),clamp(o.t,r.t0+1,r.t1-1),{drop:.7,r:6});for(const q of [r.t0+.6,r.t1-.6])potted(k,r,r.d1-.45,q,7);
  };
  // ---- the study: his desk faces the door, the coast on the wall with a pin in every town that pays
  R.den=(r,k)=>{
    // the desk before the wall across from the door, or before the next with room for the chair behind it and its two before it
    const c=mid(r),dw=r.doors[0]?r.doors[0].wall:"back",ws=[{front:"back",back:"front",lo:"hi",hi:"lo"}[dw]];for(const w of ALL)if(!ws.includes(w)&&w!==dw)ws.push(w);ws.push(dw);let T=null,y0=0,l=0;
    for(const q of [2.2,1.8])for(const w of ws){if(T)break;y0=clamp(on(k,r,w).deep/2-.85,1.46,2.6);l=q;T=along(k,r,w,null,q/2+.12,y0-1.42,y0+1.42);}
    if(T){const f=T.f,x=T.x,y=k.fy+.78,e=l/2.2,wide=Math.min(3.8,2*Math.min(x-f.lo,f.hi-x)-.2),dp=Math.min(3.4,f.deep-.3),ry=clamp(y0+.55,dp/2+.1,f.deep-dp/2-.1);f.rug(x,ry,wide,dp,0x2b3a34);f.rug(x,ry,wide-.3,dp-.3,0x5a3a30);r._keep.push(T.b);
      seat(k,r,"desk",f.furn("bossDesk",x,y0,0,1,{len:l,tone:k.tone}));f.hb(x-.55*e,y0+.1,y+.02,.42,.05,.3,0x5a1f1c);f.hb(x-.55*e,y0+.1,y+.055,.38,.02,.26,PAPER);f.round(x+.7*e,y+.02,y0+.05,.2,.03,BRASS);f.hb(x+.7*e,y0+.05,y+.2,.03,.34,.03,BRASS);f.hb(x+.7*e,y0+.15,y+.37,.34,.09,.16,GREEN);{const u=f.P(x+.7*e,y0+.15),p=k.F.P(u.d,u.t);k.B.lamp(p.x,p.z,y+.34,{r:3.4,i:.55});}
      const b=f.box(x-1.4,x+1.4,y0+1.5,y0+2.65);if(f.deep-y0-2.65>=WAY&&k.free(r,b)){r._keep.push(b);for(const s of [-1,1])f.furn("armchair",x+s*.85,y0+2.1,-s*.25,-1,{tone:k.tone});}
    }else k.tableSet(r,c.d,c.t,1.5,.8,2,true);
    // the chart: sea, coast, the towns
    const q0=bare(k,r,["lo","hi","front","back"],c.d,2.4);if(q0){canvas(k,r,q0.w,q0.a,k.fy+1.75,2.4,1.5,0xa9c0c4,[[-.35,.1,1.5,1.1,0xd9cfae],[.35,-.35,.7,.5,0xd9cfae],[-.75,.35,.6,.5,0xc9b890],[.1,.05,.02,1.1,0x8a6a4a],[-.35,-.02,1.4,.02,0x8a6a4a]]);[[-.8,.3],[-.5,-.1],[-.1,.35],[.15,-.05],[.4,-.35],[.55,-.5],[-.3,.05]].forEach((q,i)=>{const p=k.at(r,q0.w,q0.a+q[0],.07);round(k,p.d,k.fy+1.75+q[1],p.t,.045,.045,i===4?0xe9c33a:0xb8322a,{shape:"oct"});});}
    const w=q0?q0.w:"lo",s=k.put(r,w,w==="lo"?r.d0+1.2:null,1.6,.45,.5)||k.put(r,w,null,1.4,.45,.5);if(s)k.kit("credenza",s,{len:w==="lo"||w==="hi"?s.R.d1-s.R.d0:s.R.t1-s.R.t0,h:.78,deep:.44,tone:k.tone});
    let n=0;for(const [v,a] of [["hi",r.d0+1.2],["hi",r.d1-1.4],["lo",null],["back",null],["front",null]]){if(n>1)break;if(q0&&v===q0.w)continue;const b=k.put(r,v,a,1.9,.34,.5,{noWin:true});if(b){k.bookcase(r,b,1.9,2.4);n++;}}over(k,c.d,c.t,{kind:"dome",r:6,i:.5});
  };
  // ---- cards, on Thursdays; the harbour marshal has his own chair
  R.cards=(r,k)=>{const m=mid(r),c=settle(k,r,m.d,m.t,1.6,1.6);if(!c){k.tableSet(r,m.d,m.t,1.2,.9,4,true);over(k,m.d,m.t,{drop:1.05,r:4.8,i:.75,shade:GREEN});return;}round(k,c.d,k.fy+.74,c.t,1.75,.05,OAK,{seg:20});round(k,c.d,k.fy+.768,c.t,1.5,.012,GREEN,{seg:20});round(k,c.d,k.fy+.37,c.t,.34,.72,OAK);{const p=k.F.P(c.d,c.t);k.B.solid(p.x-.75,p.x+.75,p.z-.75,p.z+.75,k.fy,k.fy+.78);}for(let i=0;i<6;i++){const a=i/6*6.2832+.3,d=c.d+Math.cos(a)*1.22,t=c.t+Math.sin(a)*1.22;seat(k,r,i?String(i):"head",furn(k,i?"chair":"armchair",i?d:c.d+Math.cos(a)*1.4,i?t:c.t+Math.sin(a)*1.4,-Math.cos(a),-Math.sin(a),{tone:k.tone}));for(let j=0;j<3;j++)round(k,c.d+Math.cos(a+j*.13-.13)*.6,k.fy+.785+.012*((i*3+j)%3),c.t+Math.sin(a+j*.13-.13)*.6,.045,.02+.024*((i*3+j)%3),[0xb8322a,0xeceae4,0x2a4a7a][j],{seg:8});for(const s of [0,1])k.hb(c.d+Math.cos(a-.35)*.55+s*.03,k.fy+.778,c.t+Math.sin(a-.35)*.55+s*.02,.09,.003,.062,0xf6f3ea);}
    over(k,c.d,c.t,{drop:1.05,r:4.8,i:.75,shade:GREEN});const s=k.put(r,"hi",null,1.8,.5,.6,{noWin:true});if(s){k.kit("credenza",s,{len:1.8,h:.9,deep:.46,n:3,tone:k.tone});bottles(k,r,s.wall,s.a,k.fy+.91,1.4,.22);}const b=k.put(r,"lo",null,1.5,.34,.5,{noWin:true});k.bookcase(r,b,1.5,2.1);};
  // ---- the gun room: long guns stood in glass, a bench to clean them at
  R.guns=(r,k)=>{const m=mid(r),c=settle(k,r,m.d,m.t,.9,.5,{way:1.25,most:0})||settle(k,r,m.d,m.t,.9,.5);for(const w of ["lo","hi"]){const s=k.put(r,w,r.d1-2.2,2.6,.42,.7,{noWin:true,tall:2.1})||k.put(r,w,null,1.8,.42,.7);if(!s)continue;const l=w==="lo"||w==="hi"?s.R.d1-s.R.d0:s.R.t1-s.R.t0;k.rw(r,w,s.a,k.fy+1.05,.04,l,2.1,.04,DARK);for(const e of [-1,1])k.rw(r,w,s.a+e*(l/2-.03),k.fy+1.05,.21,.06,2.1,.38,OAK);k.rw(r,w,s.a,k.fy+.2,.21,l,.4,.38,OAK);k.rw(r,w,s.a,k.fy+2.13,.21,l+.06,.08,.42,OAK);const n=Math.floor((l-.3)/.24);for(let i=0;i<n;i++){const a=s.a-l/2+.2+i*.24;k.rw(r,w,a,k.fy+.62,.2,.05,.42,.09,i%3?0x6a4326:0x23262a);k.rw(r,w,a,k.fy+1.2,.17,.032,.86,.045,0x23262a);k.rw(r,w,a,k.fy+1.0,.2,.045,.24,.07,0x2e3236);}k.rw(r,w,s.a,k.fy+1.3,.12,l-.12,.04,.08,OAK);const q=k.F.R(s.R.d0,s.R.d1,s.R.t0,s.R.t1);k.B.solid(q.x0,q.x1,q.z0,q.z1,k.fy,k.fy+2.1);}
    over(k,m.d,m.t,{drop:.8});if(!c)return;furn(k,"table",c.d,c.t,0,1,{len:1.6,deep:.8,seats:0,tone:k.tone});k.hb(c.d,k.fy+.79,c.t,.36,.04,.9,0x6b6a3a);k.hb(c.d,k.fy+.83,c.t,.05,.05,.7,0x23262a);round(k,c.d+.3,k.fy+.82,c.t-.45,.07,.12,0xc99a3a);};

  // ---- upstairs: his bed looks at the water
  R.master=(r,k)=>{
    // the bed's head to the wall it was drawn on, else to the next with room for it and its two tables; a plain wall before one with a window
    const c=mid(r),L=2.1;let s=null,h=0;for(const [len,o] of [[3.4,{noWin:true,tall:1.6}],[3.4,{}],[3.04,{}]])for(const [w,a] of [["front",r.t0+3.1],["lo",null],["hi",null],["back",null]])if(!s&&(s=k.put(r,w,a,len,2.3,.8,o)))h=len/2-.27;
    if(s){const f=on(k,r,s.wall),x=s.a,wide=2*Math.min(2.1,x-f.lo-.1,f.hi-x-.1),dp=Math.min(2.9,f.deep-1),u=f.P(x,.2+L/2),p=k.F.P(u.d,u.t),v0=f.dir(0,-1),lot=k.plan.lot;f.rug(x,.45+dp/2,wide,dp,0x3f4a52);f.rug(x,.45+dp/2,wide-.3,dp-.3,0x9a8f7e);
      const bd=f.furn("bed",x,.2+L/2,0,-1,{len:L,wide:2,tone:{linen:0xf0ece2,duvet:0x2f3f4a,frame:OAK}});if(lot&&lot.people&&bd&&bd.beds&&bd.beds[0])lot.people(k,r,"bed",{x:p.x,z:p.z,face:k.F.yaw(v0[0],v0[1]),bed:bd.beds[0]});k.B.loot(p.x,p.z,"mattress");
      {const f=k.wp(r,s.wall,x).at(0,.012),G={mat:"grain"},W=0x4a3528;f(0,.76,.022,2.7,1.52,.044,W,G);f.put({round:.012},0,1.55,.05,2.82,.07,.12,W,G);for(const e of [-1,1]){f.stand({lathe:"post",seg:12},e*1.36,0,.06,.1,1.62,.1,W,G);f.stand({lathe:"finial",seg:10},e*1.36,1.62,.06,.09,.14,.09,BRASS);}for(let i=0;i<5;i++)f.put({form:C.forms.pose(C.forms.shape({soft:.03,crown:.02},.5,1.08,.07),0,0,0)},-1.04+i*.52,.94,.075,1,1,1,0x8a7a62,{mat:"uph"});}
      for(const e of [-1,1]){const q=f.P(x+e*h,.36),v=k.F.P(q.d,q.t),w=f.dir(0,1),y=k.FP.nightstand(k.B,k.F,q.d,q.t,OAK,w[0],w[1]);k.FP.tableLamp(k.B,v.x,v.z,y,{r:3,i:.45,rect:k.loc(r)});}
      const b=f.box(x-.85,x+.85,2.4,3.1);if(f.deep>3.1+WAY&&k.free(r,b)){r._keep.push(b);f.furn("bench",x,2.75,0,1,{len:1.5,tone:k.tone});}}
    fire(k,r,[["hi",r.d0+2.6],["lo",null],["back",null],["front",null]],false,1.2,.8,0xc9b8a0,[[0,-.05,.4,.62,0x5a3a34],[0,.18,.2,.24,0xdcb894]]);
    pair(k,r,[["back",r.t1-2.3]].concat(glass(k,r).map(w=>[w,null])));
    for(const w of ["lo","hi","back","front"]){const q=k.put(r,w,w==="lo"?r.d1-1.8:null,1.6,.5,.7);if(q){k.kit("credenza",q,{len:1.6,h:.9,deep:.46,n:3,tone:k.tone});break;}}crown(k,c.d,c.t,1.1,k.ceil-.7,8,7);
  };
  R.wardrobe=(r,k)=>{
    // rails and drawers down the two long walls, as many bays as the doors leave; an island where there is a way all round it
    const P=C.cityPenthouse.props,m=mid(r),D=r.d1-r.d0>=r.t1-r.t0,c=settle(k,r,m.d,m.t,D?.9:.43,D?.43:.9,{way:1.42,most:0}),two=Math.min(r.d1-r.d0,r.t1-r.t0)>2.1;if(c){const p=k.F.P(c.d,c.t);P.dressIsland(k.B,p.x,p.z,D?k.F.yaw(0,1):k.F.yaw(1,0),1.7);}
    for(const w of D?["lo","hi"]:["front","back"]){const f=on(k,r,w);let s=null;for(let l=Math.min(5.7,f.hi-f.lo-.1);!s&&l>=1.6;l-=.95)s=k.put(r,w,null,l,.62,.75,{noWin:true,tall:2.4});if(!s)continue;const q=f.P(s.a,0),p=k.F.P(q.d,q.t),v=f.dir(0,1),len=D?s.R.d1-s.R.d0:s.R.t1-s.R.t0;P.wardrobeBays(k.B,p.x,p.z,k.F.yaw(v[0],v[1]),len);if(!two)break;}
    for(const w of D?["front","back"]:["lo","hi"]){const s=k.put(r,w,null,.8,.08,.6,{noWin:true,tall:2});if(s){k.FP.mirror(k.wp(r,w),s.a,1.12,.72,1.8,{frame:"wood"});break;}}over(k,m.d,m.t,{kind:"dome",r:5});
  };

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
  C.roomFit={settle,on,along,fire};                                                                      // (city/mansion_rooms.js places by them too)
  if(C.frontier)C.frontier.roomKit={mid,over,keep,furn,plant,round,crown,canvas,canvasOn,ship,bottles,seat,stand,OAK,DARK,BRASS,STEEL,PAPER};          // (the next house draws with the same hands: vane_rooms.js)
})(window.CBZ);
