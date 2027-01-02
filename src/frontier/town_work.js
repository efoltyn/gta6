/* SOMEBODY IS AT WORK IN THIS TOWN. By day a van comes round the corner, pulls in before a shop, and its
   driver gets out, goes to the back, and carries boxes to the door till they stand there in a stack. Then he
   gets in and drives off. One van, in the town he is in, every minute or two; it is made and taken away where
   nobody looks. It is a van like any other: one may take it while he is at the door.

   And people come by car. One or two of them drive in, park at the kerb, get out by their own doors, go into the
   shop, are in there a while, and come out again, now and then with something under the arm; and off they go.

   And one dog, always the same, that belongs to nobody: before the food shop by day, by the fire at night.

     F.vanJob(i, p, V)  the next door to go to in town i, and where to stand for it, seen from p
     F.van, F.visit     what the two are doing (a page script and the test read them)                      */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.layoutOf)return;
  const H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5,g=C.game||{},hyp=Math.hypot;
  const blank=wait=>({phase:"",t:0,wait,n:0,car:null,man:null,two:null,job:null,trip:0,stack:[]}),WANTS={food:1,store:1,bar:1,hardware:1,clothing:1,electronics:1,pharmacy:1,pawn:1,jewelry:1},CALLS=Object.assign({bank:1,barber:1,eyewear:1,shoes:1,gym:1,hospital:1},WANTS);
  const hour=()=>C.cityHour?C.cityHour():12,safe=(x,z,d)=>!C.npcMintSafe||C.npcMintSafe(x,z,d),unseen=p=>!C.leave||!C.leave.unseen||C.leave.unseen(p);
  // the town he stands in, or none
  const townAt=(x,z)=>{for(const T of C.walkTowns||[]){const R=T.rect;if(R&&x>R.minX-40&&x<R.maxX+40&&z>R.minZ-40&&z<R.maxZ+40)return T.id;}return -1;};
  F.townHere=townAt;
  // A pedestrian can be hidden behind the van, or beyond the crowd's draw
  // distance, while the whole van is still in view. Test it as a vehicle.
  const away=p=>hyp(p.x-C.player.pos.x,p.z-C.player.pos.z)>45;
  F.vehicleHidden=c=>{
    const q=c.pos,eye=C.camera&&C.camera.position;
    return away(q)&&(!eye||hyp(q.x-eye.x,q.z-eye.z)>45)&&
      !(C.sightCanSee&&C.sightCanSee(q.x,(q.y||0)+1.2,q.z,5))&&unseen(q);
  };
  // Boarding uses _cbzArc. The door on the way OUT is driven by moves.
  const crossing=m=>m&&(m._cbzArc||m._boardOwn||C.moves?.carBeat?.(m));
  F.kerbAfoot=m=>!m||!crossing(m)&&!m._cbzSeat&&!m._npcAttached;
  /* where a van stands for a door: at the kerb on the door's side, facing the way that side drives, its back doors at the shop */
  function stand(lay,l){
    const s=lay.lanes.find(q=>q.name===l.street);if(!s||s.half<3.9)return null;let bd=1e9,q=null;
    for(let i=0;i+1<s.pts.length;i++){const [ax,az]=s.pts[i],dx=s.pts[i+1][0]-ax,dz=s.pts[i+1][1]-az,t=Math.max(0,Math.min(1,((l.door.x-ax)*dx+(l.door.z-az)*dz)/(dx*dx+dz*dz||1))),x=ax+dx*t,z=az+dz*t,d=hyp(l.door.x-x,l.door.z-z);if(d<bd){bd=d;q={x,z};}}
    if(!q||bd<.5)return null;const ux=(l.door.x-q.x)/bd,uz=(l.door.z-q.z)/bd,fx=uz,fz=-ux,o=s.half-1.25,x=q.x+ux*o+fx*3.4,z=q.z+uz*o+fz*3.4;
    return{x,z,fx,fz,via:{x:x-fx*15,z:z-fz*15},door:{x:l.door.x+l.door.nx*1.15,z:l.door.z+l.door.nz*1.15,nx:l.door.nx,nz:l.door.nz},
      // (what is carried is put down beside the door: he stood in the doorway with his boxes, and nobody got into the shop)
      drop:{x:l.door.x+l.door.nx*1.15-l.door.nz*1.75,z:l.door.z+l.door.nz*1.15+l.door.nx*1.75,nx:l.door.nx,nz:l.door.nz},lot:l,name:l.pick.name};
  }
  F.kerbFor=stand;F.cornerFor=(i,at,p,lo,hi)=>corner(i,at,p,lo,hi);                 // (who drives home does it by the same rules: commuters.js)
  F.kerbAt=(i,name)=>{const lay=F.layoutOf(i),l=lay&&lay.lots.find(l=>l.pick.name===name);return l?stand(lay,l):null;};
  F.vanJob=(i,p,V)=>{V=V||F.van;const want=V===F.visit?CALLS:WANTS;
    const lay=F.layoutOf(i);if(!lay)return null;const L=[];
    for(const l of lay.lots){if(!want[l.pick.shopKind]||l.pick.name===F.van.last||l.pick.name===F.visit.last||V===F.visit&&(l.wealth!=null&&l.wealth<.15||F.shopOpen&&!F.shopOpen(l.pick.shopKind,l.pick.name)))continue;const d=hyp(l.door.x-p.x,l.door.z-p.z);if(d<12||d>105)continue;const s=stand(lay,l);if(s&&!(C.cityCars||[]).some(c=>c&&!c.dead&&hyp(c.pos.x-s.x,c.pos.z-s.z)<6.5))L.push([Math.abs(d-(V===F.visit?26:34))+H(l.cx+V.n*7.3,l.cz,0xa1)*40,s]);}
    L.sort((a,b)=>a[0]-b[0]);return L.length?L[0][1]:null;
  };
  // a street corner out of his sight from which it can come, or to which it can go
  function corner(i,at,p,lo,hi){
    const N=F.streetNodes(i).slice().sort((a,b)=>Math.abs(hyp(a[0]-at.x,a[1]-at.z)-110)-Math.abs(hyp(b[0]-at.x,b[1]-at.z)-110));
    for(const q of N){const d=hyp(q[0]-at.x,q[1]-at.z),you=hyp(q[0]-p.x,q[1]-p.z);if(d<lo||d>hi||you<40||!safe(q[0],q[1],35)||(C.cityCars||[]).some(c=>c&&!c.dead&&hyp(c.pos.x-q[0],c.pos.z-q[1])<9))continue;
      const W=F.streetWay(i,q[0],q[1],at.x,at.z);if(!W||W.length<4)continue;let len=0;for(let k=1;k<W.length;k++)len+=hyp(W[k].x-W[k-1].x,W[k].z-W[k-1].z);if(len>420)continue;const b=W[1];if(!safe(b.x,b.z,35))continue;return{x:b.x,z:b.z,face:Math.atan2(W[2].x-b.x,W[2].z-b.z)};}
    return null;
  }
  // ---------------------------------------------------------------- the box: one of a few, in his arms (entities/carry.js)
  if(!window.THREE)return;
  const box=(k,small)=>{if(!C.carry)return null;const i=k%5,z=small?.72:1,w=+((.46+.08*H(i,3,1))*z).toFixed(3),h=+((.32+.08*H(i,5,2))*z).toFixed(3),o=C.carry.model("cardbox",{w,h,d:+(.36*z).toFixed(3),seed:i+1,label:1,kg:small?3:8});if(o)o.userData.h=h;return o;};
  /* ONE ERRAND WITH A CAR: it comes, stops, they get out, do what they came for, get in, and it goes. `VISIT`: people
     with something to buy; else the van with its boxes.                                                          */
  function errand(VISIT){
  const V=blank(VISIT?16:7),MODELS=["Kotori Pip","Bison Vista","Bison Vista","Kotori Kaze","Bison Frontier","Bison Rampart"],PAINT=[0x7a2f2a,0x2f4a63,0xb9b8b0,0x2c2e31,0x55624a,0x9a8a68];
  const take=(m,small,at)=>{const b=m.char&&box(++V.n,small),A=C.city&&C.city.arena;if(!b)return;if(at&&A)C.carry.put(b,A.root,at.x,F.height(at.x,at.z)+.95,at.z,m.group?m.group.rotation.y:0);if(C.carry(m.char,b,{keep:true}))V.box=b;else if(b.parent)b.parent.remove(b);};
  function put(m){
    const b=V.box;if(!b)return;V.box=null;const D=V.job&&(V.job.drop||V.job.door),A=C.city&&C.city.arena;if(VISIT||!D||!A||V.phase!=="carry"){const ch=C.carry.who(b),c=V.car,g=c&&c.group;if(!ch){if(b.parent)b.parent.remove(b);return;}
      /* into the car, if he stands at it; else he goes off with it in his arms. (It was gone out of them) */
      if(g&&m&&hyp(m.pos.x-c.pos.x,m.pos.z-c.pos.z)<4){C.carry.drop(ch,b,{leave:true});const l=(c.dims&&c.dims.length||4.4)/2;C.carry.put(b,g,0,.42,.75-l,0);}
      else if(!C.unseen||C.unseen(b)){C.carry.drop(ch,b,{leave:true});if(b.parent)b.parent.remove(b);}else if(upset(m))C.carry.spill(ch,null,b);return;}
    const k=V.stack.length,x=D.x-D.nx*.55-D.nz*(.62+.52*(k%2)),z=D.z-D.nz*.55+D.nx*(.62+.52*(k%2)),y=k>1?V.stack[k-2].position.y+V.stack[k-2].userData.h:F.height(x,z),yaw=Math.atan2(D.nx,D.nz)+Math.PI/2+(H(k,V.n,7)-.5)*.3;
    b.name="a box at the door";V.stack.push(b);if(!(m&&!m.dead&&C.verbs&&C.verbs.putDown&&C.verbs.putDown(m,b,{x,y,z,yaw,root:A.root},{carry:true})))C.carry.put(b,A.root,x,y,z,yaw);
  }
  // ---------------------------------------------------------------- the errand
  const say=(p,t)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,3);},upset=m=>m.dead||m.ko>0||m.rage||m.state==="flee"||m.state==="fight"||m.state==="surrender"||m.restraint||m._gone;
  const release=m=>{if(m&&m._post&&C.cityPostRelease){try{C.cityPostRelease(m,"done");}catch(e){}}};
  const go=(m,x,z)=>{if(!m._post||!C.cityPostStand){if(C.cityPostStand){m.controlled=false;C.cityPostStand(m,{x,z,kind:"watch",relaxed:true,minStars:9,tag:VISIT?"a visitor":"the van",radius:.45});}return;}m._post.x=x;m._post.z=z;};
  function end(s){release(V.man);release(V.two);if(V.box)put(V.man);V.left={man:V.man,two:V.two,car:V.car,mine:V.car&&!V.car.stolen&&!V.car.player};V.why=s;V.car=V.man=V.two=V.job=null;V.phase="";V.wait=(VISIT?14:26)+50*H(V.n,hour()*3|0,0xa2);}
  function begin(i,p){
    const j=F.vanJob(i,p,V);if(!j)return;const c0=corner(i,j.via,p,55,320);if(!c0||!C.cityAddParkedCar||!C.cityPostNpc||!C.boarding)return;V.n++;
    const c=C.cityAddParkedCar(c0.x,c0.z,c0.face,{modelName:VISIT?MODELS[(H(j.x,V.n*3.3,0xa5)*MODELS.length)|0]:"Bison Hauler",color:VISIT?PAINT[(H(V.n,j.z,0xa6)*PAINT.length)|0]:[0xe6e3da,0x3f6b57,0x8d3b2e,0x35506e,0xc9a23a][(H(j.x,j.z,0xa3)*5)|0],force:true});if(!c||!c.pos)return;c._persist=true;
    // (it never stands where it is made, a street corner with traffic: it drives from its first moment. Far off nobody
    // needs a man at the wheel, a phone has no cabin for him there; crew() puts him in when there is one)
    const old=V.stack.splice(0);if(F.keepBoxes&&!VISIT)F.keepBoxes(old);else for(const b of old)C.carry.leave(b,1);c._crewIn=true;      /* (what is in them, and at whose door they stay: city/nightgoods.js) */
    Object.assign(V,{car:c,man:null,two:null,pair:VISIT&&H(V.n*5.1+j.z,j.x,0xa7)<.55,buys:VISIT&&/food|store|hardware|clothing|electronics|pharmacy|pawn/.test(j.lot.pick.shopKind)&&H(V.n*7.3+j.x,j.z,0xa8)<.6,job:j,town:i,phase:"go",why:"",t:0,trip:0,last:j.name,still:0,warned:false,ask:1.2,px:c.pos.x,pz:c.pos.z,trips:2+((H(j.x,V.n,0xa4)*3)|0)});F.streetDrive(c,V.town,{x:j.x,z:j.z,via:j.via},10,1.6);
  }
  const hire=(x,z)=>{const m=C.cityPostNpc(x,z,VISIT?{src:"a visitor",archetype:"resident",kind:"civilian",aggr:.15,wealth:.35+.4*H(V.n,x,0xa9)}:{src:"the van",job:"delivery driver",archetype:"laborer",kind:"civilian",outfit:"coveralls",aggr:.25,wealth:.3});if(m)m.controlled=true;return m;};
  // the man in the painted driver's place, once there is a cabin; or, if the van stopped where nobody sees it, beside it
  function crew(late){
    const c=V.car;if(V.man)return true;if(C.carOccupancySeat&&c.occ&&c._occFrame){const S=c.occ.seats.find(q=>q.slot==="driver");if(S&&S.ped){V.man=S.ped;return true;}const m=hire(c.pos.x,c.pos.z);if(m){if(C.carOccupancySeat(c,"driver",m)){V.man=m;if(V.pair){const w=hire(c.pos.x,c.pos.z);if(w){if(C.carOccupancySeat(c,"shotgun",w))V.two=w;else if(C.cityUnpostNpc)C.cityUnpostNpc(w);}}for(const o of c.occ.seats)if(o.ped!==m&&o.ped!==V.two){o.gone=true;if(o.blob)o.blob.visible=false;}return true;}      /* (nobody else is in it) */if(C.cityUnpostNpc)C.cityUnpostNpc(m);}}
    if(late&&unseen(c.pos)){const h=c.heading||0,m=hire(c.pos.x+Math.cos(h)*1.9,c.pos.z-Math.sin(h)*1.9);if(m){V.man=m;
      if(C.carOccupancyClear)C.carOccupancyClear(c);              // (he IS the driver: the painted one stayed at the wheel, became somebody when you came near, and the van's own man could never get in again)
      return true;}}return false;
  }
  const park=c=>{c._routeDrive=null;c.ai=false;c.v=0;c.vx=0;c.vz=0;c.road=null;c._propParked=true;c._persist=true;c.npcDriver=null;};
  const sits=m=>m._cbzSeat&&m._cbzSeat.veh===V.car&&!m._cbzArc,seated=()=>sits(V.man)&&(!V.two||sits(V.two)),board=()=>{for(const [m,slot] of [[V.man,"driver"],[V.two,"shotgun"]])if(m&&!m._cbzArc&&!sits(m))C.boarding.board(m,V.car,{slot,role:slot==="driver"?"driver":"partner"});},wheel=()=>{V.car.npcDriver=V.man;V.man.inCar=V.car;V.car.abandoned=false;};
  // it did not work out: it drives on, it does not stay standing in the street
  function leave(why){const c=V.car,p=C.player.pos,q=corner(V.town,c.pos,p,90,400)||{x:V.job.x+V.job.fx*160,z:V.job.z+V.job.fz*160};V.why=why;V.away=q;c._propParked=false;c._crewIn=true;F.streetDrive(c,V.town,q,11,6);V.phase="away";V.t=0;V.still=0;V.ask=1.2;V.px=c.pos.x;V.pz=c.pos.z;}
  function step(dt,p){
    const c=V.car,m=V.man,j=V.job;V.t+=dt;
    if(!c||c.dead||c._exploded||c._scrapped||(C.cityCars&&C.cityCars.indexOf(c)<0)){end("the van is gone");return;}
    if(V.phase==="go"&&!m)crew();else if(!m&&!/stop|away/.test(V.phase)){end("nobody at the wheel");return;}
    if(m&&m.dead){end("he is dead");return;}if(V.two&&(V.two.dead||upset(V.two))){V.two=null;}
    if(c.player){if(m)say(m,VISIT?"Hey! That's my car!":"Hey! HEY! That's my van!");c.stolen=true;end("one has taken it");return;}
    if(m&&upset(m)&&V.phase!=="away"){end("something else came up");return;}
    if(V.phase==="in2"){
      if(seated()){wheel();{const q=corner(V.town,j,p,90,400)||{x:j.x+j.fx*160,z:j.z+j.fz*160};V.away=q;F.streetDrive(c,V.town,q,11,6);V.phase="away";}V.t=0;V.still=0;V.px=c.pos.x;V.pz=c.pos.z;V.ask=1.2;}
      // (with nobody looking he needs no door: a phone's car further off than sixty metres has no body to get into, and he stood beside it till he was given up. It drives off as it came)
      else if(V.t>3&&C.cityUnpostNpc&&F.vehicleHidden(c)&&unseen(m.pos)&&(!V.two||unseen(V.two.pos))){for(const q of [m,V.two])if(q){if(C.boarding.alight&&q._cbzArc)C.boarding.alight(q);C.cityUnpostNpc(q);}V.man=V.two=null;leave("off again");}
      else if((V.again=(V.again||0)-dt)<=0){V.again=2;board();}if(V.t>30)end("he cannot get in");return;
    }
    if(V.phase==="go"||V.phase==="away"){
      const to=V.phase==="go"?j:V.away,d=hyp(c.pos.x-to.x,c.pos.z-to.z);
      const turning=!!(C.cityRouteTurning&&C.cityRouteTurning(c));          // (past it to turn round, or in the middle of turning: neither there nor stuck)
      if((V.ask-=dt)<=0){V.ask=1.2;if(hyp(c.pos.x-V.px,c.pos.z-V.pz)<1.2&&!turning)V.still+=1.2;else{V.still=0;V.px=c.pos.x;V.pz=c.pos.z;}if(!c._routeDrive&&d>4&&V.still<4)F.streetDrive(c,V.town,V.phase==="go"?{x:j.x,z:j.z,via:d>24?j.via:null}:to,10,V.phase==="go"?1.6:6);}
      if(V.phase==="go"){if(!turning&&(d<2.4||(d<12&&V.still>2))||V.t>110||V.still>9){park(c);V.t=0;if(d<14)V.phase="stop";else leave("it never got there");}return;}
      if(hyp(c.pos.x-p.x,c.pos.z-p.z)>85&&unseen(c.pos)||V.t>140){end(V.why&&/never|nobody/.test(V.why)?V.why:"off again");clear();}return;
    }
    if(V.phase==="stop"){
      if(!crew(true)){if(V.t>9)leave("nobody got out");return;}const q=V.man;V.phase="out";V.t=0;if(q._occCar===c&&C.carOccupantStepOut)C.carOccupantStepOut(c,q,{stumble:false,leaveOpen:false});if(V.two&&V.two._occCar===c&&C.carOccupantStepOut)C.carOccupantStepOut(c,V.two,{stumble:false,leaveOpen:false});return;
    }
    const back={x:c.pos.x-Math.sin(c.heading||0)*3.5,z:c.pos.z-Math.cos(c.heading||0)*3.5};const tail={x:c.pos.x-Math.sin(c.heading||0)*2.7,z:c.pos.z-Math.cos(c.heading||0)*2.7};
    if(V.phase==="out"){
      if(F.kerbAfoot(m)&&F.kerbAfoot(V.two)&&V.t>.6){
        c._crewIn=false;m.inCar=null;if(V.two)V.two.inCar=null;
        V.phase=VISIT?"visit":"carry";V.leg=0;V.t=V.at=0;
        if(!VISIT)go(m,back.x,back.z);
      }else if(V.t>(VISIT?14:12))end(VISIT?"they will not get out":"he will not get out");
      return;
    }
    if(V.phase==="visit"){visit(dt,c,m,j);return;}
    if(V.phase==="carry"){
      const to=V.leg?j.drop||j.door:back;go(m,to.x,to.z);const d=hyp(m.pos.x-to.x,m.pos.z-to.z);
      if(!V.warned&&V.leg&&hyp(m.pos.x-p.x,m.pos.z-p.z)<2){V.warned=true;say(m,"Mind your back.");}
      if(d>1.1){V.at=0;if(V.t>45){put(m);V.phase="last";}return;}
      if((V.at=(V.at||0)+dt)<(V.leg?1.1:1.6))return;V.at=0;V.t=0;
      if(!V.leg){if(V.trip>=V.trips)V.phase="last";else{take(m,false,tail);V.leg=1;}}else{put(m);V.leg=0;V.trip++;}return;
    }
    if(V.phase==="last"){release(m);m.controlled=true;if(V.two){release(V.two);V.two.controlled=true;}V.phase="in2";V.t=0;V.again=0;}
  }
  // to the door, straight in, a while in there, straight out, back to the car: the one behind the other
  function visit(dt,c,m,j){
    const D=j.door,b=V.shop||(V.shop=(()=>{const T=F.towns&&F.towns[V.town],l=T&&T.shops&&T.shops.find(q=>q.building&&q.building.name===j.name);return l&&l.building||{};})()),sp=s=>C.interiorDoorPost&&(C.interiorDoorPost(b,3.4,s)||C.interiorDoorPost(b,2.6,s*.6)),h=c.heading||0,all=[m,V.two].filter(Boolean);
    const to=(k,leg)=>{const s=k?.75:-.75;if(leg===1){const q=sp(s);if(q)return q;return{x:D.x-D.nz*(1.7+k*.8),z:D.z+D.nx*(1.7+k*.8)};}if(leg===3){const l=k?-1.7:1.7;return{x:c.pos.x+Math.cos(h)*l,z:c.pos.z-Math.sin(h)*l};}return{x:D.x+D.nx*(k*.9),z:D.z+D.nz*(k*.9)};};
    let there=true;all.forEach((q,k)=>{const t=to(k,V.leg);go(q,t.x,t.z);if(hyp(q.pos.x-t.x,q.pos.z-t.z)>1.05)there=false;});
    if(!there){V.at=0;if(V.t>50){V.phase="last";if(V.box)put(V.box.userData.who);}return;}
    if((V.at+=dt)<(V.leg===1?22+30*H(V.n,3,0xaa):.35))return;V.at=0;V.t=0;
    if(V.leg===1&&V.buys&&!V.box){const w=V.two||m;take(w,true);if(V.box)V.box.userData.who=w;}
    if(V.leg===3){if(V.box)put(V.box.userData.who);V.phase="last";V.shop=null;}else V.leg++;
  }
  // what is left behind goes when nobody looks: the man on foot and the van that nobody took
  function clear(){
    const L=V.left;if(!L)return;
    const c=L.car;
    if(c&&(!L.mine||c.player||c.owned||c.stolen||c.dead||c._scrapped))L.car=null;
    if(crossing(L.man)||crossing(L.two)||L.car&&!F.vehicleHidden(c))return;
    for(const k of ["man","two"]){
      const m=L[k];if(!m)continue;
      if(m.dead||m._gone)L[k]=null;
      else if(C.cityUnpostNpc&&away(m.pos)&&unseen(m.pos)){C.cityUnpostNpc(m);L[k]=null;}
    }
    if(L.car&&C.cityScrapCar){C.cityScrapCar(c);L.car=null;}
    if(!L.man&&!L.car&&!L.two)V.left=null;
  }
  const drop=()=>{for(const b of V.stack)if(b.parent)b.parent.remove(b);V.stack.length=0;};
  // once a tick, and once a second
  return{V,tick(t,p){if(V.phase)step(t,p);},second(i,p){
    if(V.left)clear();if(!V.phase&&!V.left&&i>=0&&(V.wait-=1)<=0){V.wait=5;const h=hour();if(h>=(VISIT?8.5:7)&&h<(VISIT?20:18.5)||!VISIT&&F.nightRun&&F.nightRun(h))begin(i,p);}
    if(V.stack.length&&!V.phase&&hyp(V.stack[0].position.x-p.x,V.stack[0].position.z-p.z)>300)drop();
  },anew(){V.phase="";V.car=V.man=V.two=V.job=V.left=V.box=null;V.stack.length=0;V.wait=VISIT?16:7;}};
  }
  const VAN=errand(false),GUESTS=errand(true);F.van=VAN.V;F.visit=GUESTS.V;

  // ---------------------------------------------------------------- the dog
  const DOGS=new Map(),SEWN=new Map(),COATS=["mutt","mutt","lab","shepherd","pit"];
  F.dogHome=(i,h)=>{const lay=F.layoutOf(i);if(!lay)return null;const f=lay.lots.filter(l=>l.pick.shopKind==="food").sort((a,b)=>H(a.cx,a.cz,0xb1)-H(b.cx,b.cz,0xb1))[0]||lay.lots[0],K=F.campsOf?F.campsOf(i):[];if((h>=20||h<6)&&K.length)return{x:K[0].x+3,z:K[0].z+2,r:7};return f?{x:f.door.x+f.door.nx*2.4,z:f.door.z+f.door.nz*2.4,r:18}:null;};
  function dog(i,p){
    if(!C.citySpawnDog)return;for(const [k,d] of DOGS){if(d.dead||d.tamed){DOGS.set(k,{gone:true,dead:d.dead,pos:d.pos});if(F.data){(F.data.dogs||(F.data.dogs={}))[k]=-1;}continue;}if(d.gone)continue;if(d.trust>0&&F.data)(F.data.dogs||(F.data.dogs={}))[k]=+d.trust.toFixed(2);if(k!==i&&hyp(d.pos.x-p.x,d.pos.z-p.z)>260&&C.cityRemoveDog&&C.cityRemoveDog(d))DOGS.delete(k);}
    if(i<0)return;const kept=F.data&&F.data.dogs&&F.data.dogs[i];if(kept<0)return;                 // (dead, or his: it is not made again. Fed, it remembers you)
    const q=F.dogHome(i,hour()),d=DOGS.get(i);if(!q)return;if(d){if(!d.gone){d.home={x:q.x,z:q.z};d.homeRadius=q.r;}return;}
    if(hyp(q.x-p.x,q.z-p.z)<170&&safe(q.x,q.z,20)){const breed=COATS[(H(i,3,0xb2)*COATS.length)|0],seed=7001+i*37;
      // (his body is cut a piece at a time before he is there: 78 ms in one)
      if(C.inPieces&&C.dogModel&&C.dogModel.ahead&&!C.cardUp){if(!SEWN.has(i))SEWN.set(i,C.inPieces(C.dogModel.ahead(breed,seed),{name:"a town's dog",soon:true}));if(!SEWN.get(i).done)return;SEWN.delete(i);}
      const o=C.citySpawnDog({x:q.x,z:q.z,role:"stray",breed,seed,home:{x:q.x,z:q.z},homeRadius:q.r});if(o){if(kept>0)o.trust=kept;DOGS.set(i,o);}}
  }
  F.townDogs=DOGS;F.dogsAnew=()=>{if(F.data)delete F.data.dogs;for(const [k,d] of DOGS)if(d.gone)DOGS.delete(k);};

  let acc=0,dt2=0,world=null;
  if(C.onUpdate)C.onUpdate(41.83,dt=>{
    const A=C.city&&C.city.arena,p=C.player&&C.player.pos;if(!A||!p||g.mode!=="city"||g.state&&g.state!=="playing")return;if(world!==A){world=A;VAN.anew();GUESTS.anew();DOGS.clear();}
    acc+=Math.min(dt||0,.1);if(acc<.12)return;const t=acc;acc=0;VAN.tick(t,p);GUESTS.tick(t,p);
    if((dt2-=t)>0)return;dt2=1;const i=townAt(p.x,p.z);dog(i,p);VAN.second(i,p);GUESTS.second(i,p);
  });
})(window.CBZ);
