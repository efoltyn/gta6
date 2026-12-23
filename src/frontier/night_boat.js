/* The boat without a lamp. Mondays and Thursdays.

   Casimir Renner moves freight, and some of it at night. A dark launch comes down the west coast from the north, goes
   by Vane Rock at eleven, round the isle, and lies at his landing towards half past three; the harbour marshal's
   own launch goes with it so that nobody asks. As long as the tower on the rock is dark nobody has ever seen it.

     dark             the freight comes in, and it is money in his safe by the morning
     the light burns  the beam goes over it, and it turns back. He has lost a load, and he wants it dark again:
                      two days, then somebody goes over to the rock with an iron bar
     and the marshal  if Ada Quill has been told of the boat, she stands at the foot of the cliff that night with a
                      flask of coffee, and what is written on the second launch is written in very large letters

     F.boatWay()          the way it takes: {pts, len}
     F.boatAt(n, lit)     where it is at hour n (24 and more after midnight): a pure value, or null
     F.boatNight(wd)      is there one tonight (0 Monday)
     F.boatEnd(o)         what a night comes to: {lit, told} -> "in" | "turned" | "taken"
     F.boat               {known, last}: kept with the first hour as F.first.boat                              */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.first||!F.vane||!F.renner)return;
  const D=F.first,X=F.vane,Y=F.renner,g=C.game||{},SPEED=9,FROM=21.9,LOAD=2600,hyp=Math.hypot;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,late=()=>{const h=hour();return h<6?h+24:h;},save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);},wd=()=>F.weekday?F.weekday():(day()+1)%7;
  const PTS=[[-4160,-760],[-4160,-240],[-3985,140],[-3935,330],[-3985,560],[-4120,1000],[-4080,1180],[-3925,1390],[-3940,1880],[-4000,2360],[-3850,2840],[-3600,3120],[-3340,3290],[-2880,3345],[-2620,3220],[-2405,2960],[-2350,2720],[-2322,2500],[-2272,2464]];
  let way=null;
  F.boatWay=()=>{
    if(way)return way;let a=PTS;for(let k=0;k<3;k++){const o=[a[0]];for(let i=0;i+1<a.length;i++){const p=a[i],q=a[i+1];o.push([p[0]*.75+q[0]*.25,p[1]*.75+q[1]*.25],[p[0]*.25+q[0]*.75,p[1]*.25+q[1]*.75]);}o.push(a[a.length-1]);a=o;}
    const s=[0];for(let i=1;i<a.length;i++)s.push(s[i-1]+hyp(a[i][0]-a[i-1][0],a[i][1]-a[i-1][1]));let turn=0;for(let i=0;i<a.length;i++)if(a[i][1]<X.z-70)turn=s[i];return way={pts:a,s,len:s[s.length-1],turn};
  };
  const on=q=>{const W=F.boatWay();q=Math.max(0,Math.min(W.len,q));let i=1;while(i<W.s.length-1&&W.s[i]<q)i++;const a=W.pts[i-1],b=W.pts[i],k=(q-W.s[i-1])/(W.s[i]-W.s[i-1]||1);return{x:a[0]+(b[0]-a[0])*k,z:a[1]+(b[1]-a[1])*k,h:Math.atan2(b[0]-a[0],b[1]-a[1])};};
  F.boatAt=(n,lit)=>{
    const W=F.boatWay(),q=(n-FROM)*120*SPEED;if(q<0||n>29)return null;
    if(lit&&q>W.turn){const b=W.turn-(q-W.turn)*1.35;if(b<=0)return null;const p=on(b);p.h+=Math.PI;p.back=true;p.s=b;return p;}
    const p=on(q);p.s=q;p.lies=q>=W.len;return p;
  };
  F.boatNight=w=>w===0||w===3;
  F.boatEnd=o=>o.lit?(o.told?"taken":"turned"):"in";
  const lit=()=>!!(X.lit&&X.lit()),told=()=>!!(D.quill&&D.quill.boat),running=()=>!Y.D||!Y.D.gone;

  // ---------------------------------------------------------------- what the night came to
  function over(o){
    const R=Y.D,B=D.boat||(D.boat={});B.last={day:day(),o};if(!R)return save();
    if(o==="in")R.cash=(R.cash||0)+LOAD;
    else if(o==="turned"){B.dark=day()+2;B.asked=false;}
    else if(o==="taken"){if(F.rennerLaw&&!R.gone)F.rennerLaw("boat");if(D.quill){D.quill.s="done";D.quill.owes=3000;}B.lies=day();}
    save();
  }
  // he wants it dark: two days after a lost load somebody goes over with an iron bar
  function iron(){
    const B=D.boat;if(!B||B.dark==null||day()<=B.dark)return;B.dark=null;if(!running()||!X.D.light){save();return;}
    X.D.light=false;if(X.D.parts){X.D.parts.lens=false;}X.D.saidLit=false;B.broke=day();save();if(C.city&&C.city.note)C.city.note("The light on Vane Rock went out in the night.",5);
  }

  // ---------------------------------------------------------------- the two launches
  let G=null,H=null,mat=null,white=null;
  const T=window.THREE;
  function hull(parts,m){
    const pos=[],nor=[],col=[],c=new T.Color();
    for(const [x,y,z,w,h,d,hex,bow] of parts){const b=new T.BoxGeometry(w,h,d).toNonIndexed(),p=b.attributes.position,q=b.attributes.normal;c.set(hex);for(let i=0;i<p.count;i++){let px=p.getX(i),py=p.getY(i),pz=p.getZ(i);if(bow&&pz>0){px*=bow;if(py<0)px*=.7;}pos.push(px+x,py+y,pz+z);const s=.62+.38*Math.max(0,q.getY(i))+.12*Math.abs(q.getX(i));col.push(c.r*s,c.g*s,c.b*s);nor.push(q.getX(i),q.getY(i),q.getZ(i));}b.dispose();}
    const o=new T.BufferGeometry();o.setAttribute("position",new T.Float32BufferAttribute(pos,3));o.setAttribute("normal",new T.Float32BufferAttribute(nor,3));o.setAttribute("color",new T.Float32BufferAttribute(col,3));const k=new T.Mesh(o,m);k.frustumCulled=true;return k;
  }
  const wake=()=>{const pos=[],col=[],idx=[],n=12;for(let i=0;i<=n;i++){const u=i/n,z=-4-u*46,w=.9+u*4.2,f=.5*Math.pow(1-u,1.6);for(const s of [-1,0,1]){pos.push(s*w,0,z);col.push(f*(s?.55:1),f*(s?.6:1),f*(s?.62:1));}if(i<n){const a=i*3;for(const k of [0,1])idx.push(a+k,a+k+3,a+k+1,a+k+1,a+k+3,a+k+4);}}const o=new T.BufferGeometry();o.setAttribute("position",new T.Float32BufferAttribute(pos,3));o.setAttribute("color",new T.Float32BufferAttribute(col,3));o.setIndex(idx);const m=new T.MeshBasicMaterial({vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}),k=new T.Mesh(o,m);return k;};
  function build(){
    const A=C.city&&C.city.arena;if(!T||!A||G)return;mat=new T.MeshBasicMaterial({vertexColors:true,fog:true});white=new T.MeshBasicMaterial({vertexColors:true,fog:true});
    G=new T.Group();H=new T.Group();
    // eleven metres, black, low, boxes under a sheet; no name on it
    G.add(hull([[0,.45,0,3.1,1.1,7.2,0x23292d],[0,.55,5.0,3.1,1.0,3.4,0x23292d,.22],[0,1.02,-.2,2.7,.06,6.8,0x4a4238],[0,1.75,2.1,2.1,1.5,2.2,0x343b40],[0,2.0,3.22,1.8,.6,.04,0x10161a],[0,2.56,2.0,2.3,.1,2.5,0x2a3034],[0,1.45,-1.5,2.3,.8,3.0,0x5a5442],[.3,1.95,-1.2,1.4,.3,1.8,0x4f4a3b],[0,1.1,-3.9,1.6,.6,.7,0x1b1f22]],mat));
    // the harbour marshal's: white, a blue band, and what it is in very large letters
    H.add(hull([[0,.5,0,2.7,1.2,5.6,0xe8ebe9],[0,.6,4.0,2.7,1.1,2.8,0xe8ebe9,.2],[0,.8,0,2.74,.26,5.64,0x24508c],[0,1.85,.9,2.0,1.5,2.4,0xe8ebe9],[0,2.1,2.12,1.7,.6,.04,0x1a262e],[0,2.66,.8,2.2,.1,2.7,0xd5dad8],[0,3.1,.6,.08,.9,.08,0x8a9296],[0,3.0,.1,1.0,.18,.24,0x24508c]],white));
    for(const s of [-1,1])if(F.board){const b=F.board({root:H},"HARBOUR MARSHAL",4.6,.62,s*1.39,1.18,-.3,s*Math.PI/2,"#e8ebe9","#173a6b");if(b&&b.material&&b.material.isMeshLambertMaterial){b.material=new T.MeshBasicMaterial({map:b.material.map||null});}if(b)b.userData.lettering=1;}
    for(const q of [G,H]){const w=wake();w.name="its wake";w.matrixAutoUpdate=true;w.userData.dynamic=true;w.visible=false;A.root.add(w);q.userData.wake=w;q.name=q===G?"the boat without a lamp":"the harbour marshal's launch";q.userData.dynamic=true;q.traverse(o=>{o.matrixAutoUpdate=true;o.userData.dynamic=true;});q.visible=false;A.root.add(q);}
    F.boat={G,H};
  }
  // how bright a thing stands there: the day, or the beam going over it
  const beam=(x,z)=>{const B=X.built&&X.built.light;if(!B||!lit()||!B.turn)return 0;const dx=x-X.x-X.tower.x,dz=z-X.z-X.tower.z,l=hyp(dx,dz)||1;if(l>560)return 0;const c=Math.abs(Math.sin(B.a)*dx+Math.cos(B.a)*dz)/l;return Math.pow(c,90)*(1-l/760);};
  let bob=0,seenT=0;
  function show(dt){
    const p=C.player.pos,B=D.boat,n=late(),d=day();let a=null,b=null;
    if(B&&B.lies!=null&&d-B.lies<3&&(d>B.lies||n>24)){a={x:X.x+X.way.x1+3,z:X.z+17,h:2.2,still:true};b={x:X.x+X.way.x1+4.5,z:X.z+25,h:2.4,still:true};}
    else if(F.boatNight(wd())&&running()){const L=lit()||!!(B&&B.last&&B.last.day===d&&B.last.o!=="in");a=F.boatAt(n,L);if(a){b=F.boatAt(n-26/(120*SPEED),L)||null;if(b){b.x+=Math.cos(b.h)*9;b.z-=Math.sin(b.h)*9;}if(a.lies)b=null;}}
    const near=a&&hyp(a.x-p.x,a.z-p.z)<1500;if(!near){if(G)for(const q of [G,H])q.visible=q.userData.wake.visible=false;return;}
    build();if(!G)return;bob+=dt;const dark=C.nightAmount||0,base=1-.955*Math.min(1,dark*1.05);
    for(const [q,o,m] of [[G,a,mat],[H,b,white]]){q.visible=!!o;if(!o){q.userData.wake.visible=false;continue;}q.userData.wake.position.set(o.x,.1,o.z);q.userData.wake.rotation.y=o.h;q.position.set(o.x,.08+(o.still?-.12:.07*Math.sin(bob*1.3+(q===H?1:0))),o.z);q.rotation.set(o.still?.05:.03*Math.sin(bob*1.1),o.h,o.still?.16:.05*Math.sin(bob*.9),"YXZ");const f=o.still?0:beam(o.x,o.z);m.color.setScalar(Math.min(1.15,base+f*1.3));q.userData.wake.visible=!o.still&&!o.lies;q.userData.wake.material.color.setScalar(Math.min(1,base*.8+.05+f));for(const k of q.children)if(k.userData.lettering&&k.material.color)k.material.color.setScalar(Math.min(1.15,base+f*1.3));}
    // he has seen it himself
    if(!(B&&B.known)&&!a.still&&n>21&&hyp(a.x-p.x,a.z-p.z)<620&&C.camera){const v=new T.Vector3(a.x,1,a.z).project(C.camera);if(v.z<1&&Math.abs(v.x)<.8&&Math.abs(v.y)<.9&&(seenT+=dt)>1.6){D.boat=Object.assign(D.boat||{},{known:"seen"});save();if(C.city&&C.city.note)C.city.note("A boat goes by the rock. It has no lamp lit.",4);}}
  }

  // ---------------------------------------------------------------- she stands at the foot of the cliff
  const vigil=()=>{const n=late();return told()&&lit()&&F.boatNight(wd())&&running()&&n>=21.3&&n<24.4&&!(D.boat&&D.boat.last&&D.boat.last.day===day()&&n>23.9);};
  F.quillAway=()=>vigil();
  let post=false,ped=null,line=0,car=null;
  function quill(){
    if(!post&&C.cityStaffPost){post=true;C.cityStaffPost({venue:"first",id:"first:quill2",x:X.x+X.way.x1+4,z:X.z-9.5,face:-Math.PI/2,near:120,far:230,job:null,archetype:"professional",alive:vigil,opts:F.same("quill",{name:"Ada Quill",gender:"f",age:52,outfit:"usmarshal",wealth:.5,aggr:.3,organization:"state",hp:140}),after:p=>{ped=F.part(p);p.job="city marshal";p.nameKnown=true;line=0;}});}
    const p=C.player.pos,v=vigil();
    if(v&&!car&&C.cityAddParkedCar&&hyp(p.x-X.x-X.way.x1,p.z-X.z)<(C.sight?C.sight().far+60:200)&&(!C.sightMayStand||C.sightMayStand(X.x+X.way.x1+8,X.z-13,3))){car=F.lawCar&&F.lawCar({x:X.x+X.way.x1+8.5,z:X.z-14,face:-2.4})||{none:true};}
    if(!v&&car){if(car.none)car=null;else if(!car.player&&(!C.leave||C.leave.unseen(car.pos))){if(C.cityScrapCar)C.cityScrapCar(car);car=null;}}
    if(!ped||ped.dead||ped._gone)return;const near=hyp(ped.pos.x-p.x,ped.pos.z-p.z)<14,n=late();
    if(line===0&&near&&n<22.8){line=1;say(ped,"You could not sleep either. ... Coffee? Then stand where I stand, and look at the water, not at the light.",6);}
    const a=F.boatAt(n,true);if(line<2&&near&&a&&a.back&&beam(a.x,a.z)+(n>23.05?1:0)>.35){line=2;say(ped,"There. ... And who is that beside it? HARBOUR MARSHAL. In very large letters.",6);}
    if(line===2&&n>23.2){line=3;if(near)say(ped,"Go to bed. I have some telephoning to do.",5);}
  }

  if(F.localNews)F.localNews.push(["taken",3,()=>!!(D.boat&&D.boat.last&&D.boat.last.o==="taken"),"They sat up here with a flask and waited, the marshal from Rivergate and the light. That is all it took."],["taken2",12,()=>!!(D.boat&&D.boat.last&&D.boat.last.o==="taken"),"Voss was in his nightshirt. He asked them whether they knew who he was. They did."],["turned",12,()=>!!(D.boat&&D.boat.last&&D.boat.last.o==="turned"&&D.boat.dark!=null),"A boat did not come in. Down at the cove nobody is whistling."],["iron",3,()=>!!(D.boat&&D.boat.broke!=null&&!X.D.light),"It burned, and somebody has put it out. With an iron bar, they say."]);
  let acc=0;
  if(C.onUpdate)C.onUpdate(41.857,dt=>{
    if(!D.came||!C.player||!C.player.pos||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing"||!X.D)return;dt=Math.min(dt||0,.1);show(dt);if((acc+=dt)<.5)return;acc=0;
    const p=C.player.pos;if(hyp(p.x-X.x,p.z-X.z)<900)quill();
    // the night is decided when it is abreast of the rock, whoever looks
    if(F.boatNight(wd())&&running()&&late()>=23.35&&!(D.boat&&D.boat.last&&D.boat.last.day===day()))over(F.boatEnd({lit:lit(),told:told()}));
    iron();
  });
  // (nights slept through are nights all the same)
  if(C.onNewDay)C.onNewDay(()=>{const d=day()-1,w=(d+1)%7;if(D.came&&X.D&&F.boatNight(w)&&running()&&!(D.boat&&D.boat.last&&D.boat.last.day>=d)){const o=F.boatEnd({lit:lit(),told:told()});over(o);if(D.boat.last)D.boat.last.day=d;if(o==="turned")D.boat.dark=d+2;save();}});
})(window.CBZ);
