/* The coach, drawn: Rivergate Lines, cream over green, eleven metres of it, thirty-two seats and one for whoever drives.

   The shell is the bus maker's (city/buses.js: one skin with round corners, the windows let into it, the room behind them),
   and this is its table: a high floor over luggage lockers, a screen in two panes with round glass at the corners, chrome
   where the city's bus has rubber, one door that goes back along the flank. The seats are the city's seat model
   (city/carseats.js), written down here instead of worked out, since no car has eight rows.

     CBZ.carStyleBuilders.coach()      the body, nose at +z, its door on the right behind the front bumper
     F.COACH                           the model it is ordered by (CBZ.cityMakeCar), its measures and its door
     F.coachSeats()                    the chairs                                                                          */
(function(C){
  "use strict";
  const F=C&&C.frontier,THREE=window.THREE,kit=C&&C.busKit;if(!F||!THREE||!kit)return;
  const M={L:11,W:2.5,hw:1.25,floor:1.05,belt:1.74,head:2.5,top:3.0,zF:3.15,zR:-2.65,R:.5,door:[3.92,4.86],rows:8,first:2.9,pitch:1.0,cushion:1.47},phone=kit.phone;
  F.COACH={name:"Rivergate Lines coach",value:48000,rarity:0,color:0x2f5a4c,s:1,body:"truck",detailStyle:"coach",designStyle:"coach",coach:true,seatFill:.16,
    dims:M,doorAt:{x:-(M.hw+.55),z:(M.door[0]+M.door[1])/2}};
  // ---- the chairs: the driver, then row by row, window and gangway, left and right (left is +x)
  const seats=F.coachSeats=()=>{
    const L=[kit.place("driver",0,.72,4.2,M.cushion,.52,.77,{col:"L",isDriver:true,window:false,roofY:2.4})];
    for(let r=0;r<M.rows;r++)for(const [id,x] of [["RW",-.93],["LW",.93],["RA",-.45],["LA",.45]])L.push(kit.place("r"+(r+1)+id[1]+id[0],r+1,x,M.first-r*M.pitch,M.cushion,.44,.77,{col:id[0],roofY:2.4}));
    return L;
  };
  const LINING=0xb9ae92,CHAIR=0x521f17,DARK=0x17191c,FLOOR=0x38322a,STEEL=0x9da3a6,panes=[];for(let z=3.5;z>-4.6;z-=1)panes.push([z-1,z]);panes.push([-5.12,-4.5]);
  const S={
    kind:"coach",L:M.L,hw:M.hw,y0:.42,belt:M.belt,head:M.head,yr:2.70,top:M.top,crown:.06,rF:.5,rB:.34,lean:.30,bow:.10,zF:M.zF,zR:[M.zR],R:M.R,Ra:.60,floor:M.floor,ceil:2.42,height:M.top+.16,rows:M.rows+1,plateY:.80,plateOff:.03,lining:LINING,
    well:{half:.56,y:2.87,z0:-5.1,z1:4.9},doors:[{side:-1,z0:M.door[0],z1:M.door[1],steps:[[-.14,M.floor],[-.50,.78],[-.90,.5],[-1.16,.5]]}],windows:{L:[[3.5,4.86]].concat(panes),R:[[2.5,3.84]].concat(panes.slice(1))},
    screen:{half:1.0,y0:1.62,y1:2.46,split:true},cornerPane:true,back:{half:.82,y0:1.86,y1:2.42},mirror:{y:2.42},wheel:{y:1.86,z:4.70,r:.23,rake:.9},dash:{z:4.86,y:1.78},board:{y:1.90,z:4.84,w:.32,rx:.45},
    strips:[[-.72,-.62,-4.9,3.4],[.62,.72,-4.9,3.4]],seats,dress,
    mats:K=>{const green=K.paintMat("coach",0x2f5a4c,{metalness:.2,roughness:.4,envMapIntensity:.8}),cream=K.sharedMat("coach-cream",0xded5ba);return{high:cream,post:cream,bright:K.chromeMat(),coats:[[1.08,green],[1.15,cream],[9,green]]};},
  };
  function dress(B){
    const{D,F:Q,P,T,K,room,dark,glass,sides,two}=B,hw=M.hw,chrome=K.chromeMat(),cream=B.M.high,green=K.paintMat("coach");
    const strip=(s,z0,z1,y0,y1,d)=>{for(const r of B.runs(s)){const q=two(T(z0,s),T(z1,s)),a=Math.max(q[0],r[0]),b=Math.min(q[1],r[1]);if(b>a+.02)B.bead(chrome,a,b,y0,y1,d);}};
    // ---- the flanks: two chrome strips, a gutter over the windows, the doors of the luggage lockers with their handles, the side lamps
    sides(s=>{
      strip(s,-5.2,4.92,1.30,1.335,.014);strip(s,-5.2,4.92,1.40,1.435,.014);{const q=two(T(-5.19,s),T(4.91,s));B.bead(cream,q[0],q[1],2.53,2.56,.022);}
      for(const [a,b] of [[-1.85,-.45],[-.38,1.02],[1.09,2.4]]){const q=two(T(a,s),T(b,s));B.frame(dark,q[0],q[1],.50,1.03,.01,.035,{width:.009,off:.007,n:2});if(!phone)for(let i=0;i<3;i++)B.panel(dark,q[0]+.10,q[0]+.30,.58+i*.035,.592+i*.035,{off:.008,ny:1});const c=(q[0]+q[1])/2;B.bead(chrome,c-.09,c+.09,.76,.795,.026);}
      for(const z of [-4.9,-1.5,2.35])for(const t of [two(T(z-.05,s),T(z+.05,s))])B.panel(B.tail,t[0],t[1],1.19,1.245,{off:.014,ny:1});
      const q=two(T(-3.5,s),T(-4.5,s));if(!phone)for(let i=0;i<5;i++)B.panel(dark,q[0],q[1],.60+i*.075,.632+i*.075,{off:.007,ny:1});          // (the engine breathes here)
    });
    B.word("coachname",T(.85,1),T(-1.25,1),1.47,1.695,false);B.word("coachname",T(-1.25,-1),T(.85,-1),1.47,1.695,false);
    // ---- the board over the screen, in a chrome frame, two lamps either side of it
    B.word("coach",-.70,.70,2.555,2.735,true,.014);B.frame(chrome,-.735,.735,2.53,2.76,.022,.02,{width:.016,off:.014,curved:true,n:2});
    // ---- the face: slats of chrome between round lamps, a wing of chrome under the screen, a bumper with its overriders
    B.frame(chrome,-.62,.62,.74,1.24,.02,.10,{width:.02,off:.016,curved:true});B.panel(dark,-.585,.585,.765,1.215,{off:.010,ny:1});for(let i=0,n=phone?3:7;i<n;i++){const y=.79+i*.40/n;B.bead(chrome,-.585,.585,y,y+.024,.022,.006);}
    B.bead(chrome,-Q.flank,Q.flank,1.34,1.385,.018);B.bead(chrome,-Q.flank-.18,Q.flank+.18,.42,.62,.075);if(!phone)for(const x of [-.62,.62])D.rbox(chrome,x-.045,x+.045,.40,.72,5.44,5.55,.035);
    sides(s=>{
      B.lampAt(s*.90,1.00,.112,B.head);B.lampAt(s*1.20,1.00,.070,B.amber);B.lampAt(s*.84,.72,.058,B.head);{const m=two(s*1.02,s*1.12);B.panel(B.amber,m[0],m[1],2.66,2.70,{off:.014,ny:1});}
      const w=(t,y,o)=>P(t,y,o);D.rod(dark,[w(s*.20,1.60,.03),w(s*.44,1.78,.045),w(s*.56,1.96,.03)],.010,0,5);D.rod(dark,[w(s*.38,1.70,.022),w(s*.74,2.22,.022)],.011,0,4);
      // ---- the tail: two round lamps and an amber one on a chrome base
      const c=Q.round-s*.96;B.lampAt(c,1.02,.066,B.tail);B.lampAt(c,1.20,.066,B.tail);B.lampAt(c,1.38,.052,B.amber);
    });
    { const c=Q.round;B.frame(dark,c-.80,c+.80,.72,1.62,.012,.06,{width:.012,off:.008,curved:true});for(let i=0,n=phone?3:8;i<n;i++){const y=.98+i*.56/n;D.surf(dark,Q.cuts(c-.70,c+.70),[0,1],(t,v)=>P(t,y+.045*v,.008+.022*(1-v)),{});}
      for(const x of [-.3,.3])B.bead(chrome,c+x-.05,c+x+.05,1.60,1.625,.03);B.bead(chrome,Q.back-.1,2*Q.round-Q.back+.1,.42,.62,.07);if(!phone)B.lampAt(c,.70,.03,B.K.lightFrontMat()); }
    // ---- the roof: a hump for the air with its slats, a hatch
    D.rbox(cream,-.62,.62,2.98,3.16,-3.05,-1.55,.07,0,"y");if(!phone)for(let i=0;i<4;i++)D.box(dark,-.5,.5,3.02+i*.028,3.034+i*.028,-1.552,-1.545);D.rbox(cream,-.36,.36,3.0,3.09,1.1,1.75,.03,0,"y");

    // ================ inside: the floor, the steps at the door, the rail behind the driver
    const IN=-hw+.055,fl=(x0,x1,y,z0,z1)=>D.box(room,x0,x1,y-.03,y,z0,z1,FLOOR,"xXyz"),d0=M.door[0],d1=M.door[1];
    fl(IN,-IN,M.floor,-5.42,d0-.04);fl(-.3,-IN,M.floor,d0-.04,5.2);fl(IN,-.3,.50,d0,d1);D.box(room,-.72,-.3,.50,.78,d0,d1,FLOOR,"Xy");D.box(room,-.32,-.3,.78,M.floor,d0,d1,LINING,"Xy");D.box(room,IN,-.3,.5,M.floor,d0-.05,d0-.04,LINING,"xXyz");D.box(room,IN,-.3,.5,1.30,d1+.02,d1+.03,LINING,"xXyZ");
    for(const [x0,x1,y] of [[IN,IN+.05,.5],[-.72,-.67,.78],[-.32,-.27,M.floor]])D.box(room,x0,x1,y,y+.004,d0,d1,0xc9b25a,"xXyzZ");
    D.box(room,-.24,.24,M.floor,M.floor+.006,-5.2,3.6,0x3f1613,"xXyzZ");D.box(room,IN,-IN,M.floor,1.86,-5.43,-5.36,LINING,"xXyz");
    D.box(room,.3,hw-.08,M.floor,1.66,3.68,3.72,LINING,"y");D.rod(room,[[.3,M.floor,3.7],[.3,2.87,3.7]],.018,STEEL);D.rod(room,[[-.30,M.floor,d0-.05],[-.30,2.87,d0-.05]],.018,STEEL);D.rod(room,[[-1.1,1.55,d0-.06],[-.30,1.55,d0-.06]],.015,STEEL);D.box(room,IN,-.32,M.floor,1.5,d0-.075,d0-.055,LINING,"y");
    // ---- the racks over the seats, and what somebody has put up there
    sides(s=>{D.box(room,s*.78,s*1.14,2.255,2.275,-5.1,2.9,LINING);D.rod(room,[[s*.78,2.33,-5.1],[s*.78,2.33,2.9]],.013,STEEL,6);for(let z=-5.1;z<3;z+=phone?4:1)D.box(room,s*.775,s*.785,2.255,2.42,z-.012,z+.012,STEEL,"yY");});
    for(const [c,z,s] of [[0x8c2f24,.9,1],[DARK,-1.7,-1],[0x6a5a3c,-3.4,1],[0x3b5a78,-.2,-1]])D.rbox(room,s*.82,s*1.10,2.28,2.41,z-.30,z+.28,.04,c);
    // ---- the chairs, with a cloth where the head goes
    for(const q of seats()){
      if(q.isDriver){D.rbox(room,q.x-.25,q.x+.25,1.33,M.cushion,q.z-.26,q.z+.24,.05,DARK);D.rbox(room,q.x-.24,q.x+.24,M.cushion,2.14,q.z-.38,q.z-.26,.05,DARK);D.box(room,q.x-.08,q.x+.08,M.floor,1.33,q.z-.1,q.z+.1,DARK,"yY");continue;}
      B.seat(q.x,q.z,q.cushionY,.45,{c:CHAIR,shell:0x2c1713,h:.72,grip:STEEL,floor:q.window?null:M.floor});D.box(room,q.x-.15,q.x+.15,2.03,2.20,q.z-.352,q.z-.292,0xd8cfb4,"y");
      if(q.window){D.box(room,q.side*.24,q.side*1.18,1.28,1.32,q.z-.04,q.z,STEEL);D.box(room,q.side*.22,q.side*.255,1.62,1.655,q.z-.22,q.z+.18,DARK);}
    }
    // ---- where he drives: the board, its dials, the wheel; the gangway's side of it is lower
    D.rbox(room,.12,1.02,1.30,1.62,4.84,5.30,.06,DARK);D.rbox(room,.38,1.06,1.55,1.80,4.86,5.08,.05,0x1b1e20);D.rbox(room,-1.0,.12,1.36,1.58,4.95,5.30,.05,DARK);
    B.steer(.72,1.86,4.70,.23,.9);D.rod(room,[[.38,M.floor,4.55],[.38,1.62,4.50]],.014,STEEL,6);D.rbox(room,.35,.41,1.60,1.68,4.47,4.53,.02,DARK);
    // ---- the door: one leaf of glass in a green frame, it goes back along the flank (buses.js doorHold slides this group)
    { const g=new THREE.Group(),E=B.pen(),z0=d0+.02,z1=d1-.02,X=-hw+.03,p=(m,y0,y1,a,b,t)=>E.rbox(m,X-(t||.05)/2,X+(t||.05)/2,y0,y1,a,b,.012);
      p(green,.46,.98,z0,z1);p(cream,2.38,2.48,z0,z1);p(green,.97,2.39,z0,z0+.08);p(green,.97,2.39,z1-.08,z1);p(green,1.50,1.58,z0+.07,z1-.07);E.box(glass,X-.006,X+.006,.98,2.38,z0+.06,z1-.06,0,"yYzZ");p(dark,.46,2.48,z0-.012,z0+.002,.06);p(dark,.46,2.48,z1-.002,z1+.012,.06);
      p(chrome,1.14,1.18,z0+.12,z0+.30,.10);if(!phone)E.rod(chrome,[[X+.05,1.25,z1-.16],[X+.09,1.28,z1-.16],[X+.09,2.0,z1-.16],[X+.05,2.03,z1-.16]],.012);E.done(g);g.name="busdoor:0:s";B.root.add(g); }
  }
  C.carStyleBuilders=C.carStyleBuilders||{};C.carStyleBuilders.coach=()=>kit.build(S);
})(window.CBZ);
