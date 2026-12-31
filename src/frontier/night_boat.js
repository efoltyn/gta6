/* The boat without a lamp. Mondays and Thursdays.

   Casimir Renner moves freight, and some of it at night. A dark launch comes down the west coast from the north, goes
   by Vane Rock at eleven, round the isle, and lies at his landing towards half past three; the harbour marshal's
   own launch goes with it so that nobody asks. By the morning it is money in his safe.

   Whoever has seen it can tell Ada Quill in Rivergate. The next night it runs, the police take both boats at the
   rock, and Renner and the harbour marshal with them; she pays for it.

     F.boatWay()          the way it takes: {pts, len}
     F.boatAt(n)          where it is at hour n (24 and more after midnight): a pure value, or null
     F.boatNight(wd)      is there one tonight (0 Monday)          F.nextBoat()  "tonight" or the day
     F.first.boat         {known, told, last, lies}: kept with the first hour                                   */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.first||!F.vane||!F.renner)return;
  const D=F.first,X=F.vane,Y=F.renner,g=C.game||{},SPEED=9,FROM=21.9,ABREAST=23.35,LOAD=2600,TIP=3000,hyp=Math.hypot;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,late=()=>{const h=hour();return h<6?h+24:h;},save=()=>{try{F.save&&F.save();}catch(e){}},$=n=>"$"+Math.round(n).toLocaleString("en-US"),say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)F.speak(p,t,s||4.5);},wd=()=>F.weekday?F.weekday():(day()+1)%7;
  const PTS=[[-4160,-760],[-4160,-240],[-3985,140],[-3935,330],[-3985,560],[-4120,1000],[-4080,1180],[-3925,1390],[-3940,1880],[-4000,2360],[-3850,2840],[-3600,3120],[-3340,3290],[-2880,3345],[-2620,3220],[-2405,2960],[-2350,2720],[-2322,2500],[-2272,2464]];
  let way=null;
  F.boatWay=()=>{
    if(way)return way;let a=PTS;for(let k=0;k<3;k++){const o=[a[0]];for(let i=0;i+1<a.length;i++){const p=a[i],q=a[i+1];o.push([p[0]*.75+q[0]*.25,p[1]*.75+q[1]*.25],[p[0]*.25+q[0]*.75,p[1]*.25+q[1]*.75]);}o.push(a[a.length-1]);a=o;}
    const s=[0];for(let i=1;i<a.length;i++)s.push(s[i-1]+hyp(a[i][0]-a[i-1][0],a[i][1]-a[i-1][1]));return way={pts:a,s,len:s[s.length-1]};
  };
  const on=q=>{const W=F.boatWay();q=Math.max(0,Math.min(W.len,q));let i=1;while(i<W.s.length-1&&W.s[i]<q)i++;const a=W.pts[i-1],b=W.pts[i],k=(q-W.s[i-1])/(W.s[i]-W.s[i-1]||1);return{x:a[0]+(b[0]-a[0])*k,z:a[1]+(b[1]-a[1])*k,h:Math.atan2(b[0]-a[0],b[1]-a[1])};};
  F.boatAt=n=>{
    const W=F.boatWay(),q=(n-FROM)*120*SPEED;if(q<0||n>29)return null;const p=on(q);p.s=q;p.lies=q>=W.len;return p;
  };
  F.boatNight=w=>w===0||w===3;
  const NAMES=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
  F.nextBoat=()=>{const w=wd();for(let k=0;k<7;k++){const q=(w+k)%7;if(F.boatNight(q)&&!(k===0&&late()>22.5))return k===0?"tonight":NAMES[q];}return"Thursday";};
  const lit=()=>!!(X.lit&&X.lit()),running=()=>!Y.D||!Y.D.gone;

  // ---------------------------------------------------------------- what the night came to
  function over(d){
    const R=Y.D,B=D.boat||(D.boat={}),taken=!!B.told;B.last={day:d,o:taken?"taken":"in"};
    if(!taken){if(R)R.cash=(R.cash||0)+LOAD;save();return;}
    B.told=null;B.lies=d;D.quill=Object.assign({told:d},D.quill,{s:"done",owes:TIP});if(F.rennerLaw&&R&&!R.gone)F.rennerLaw("boat");save();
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
    const p=C.player.pos,B=D.boat,n=late(),d=day(),L=B&&B.lies!=null?d-B.lies:-1;let a=null,b=null;
    // (taken: that night they lie where they were stopped, and for three days at the rock)
    if(L>=0&&L<4&&(L===0||L===1&&hour()<6)){a=F.boatAt(ABREAST);b=F.boatAt(ABREAST-26/(120*SPEED));for(const q of [a,b])if(q)q.still=true;}
    else if(L>=1&&L<4){a={x:X.x+X.way.x1+3,z:X.z+17,h:2.2,still:true};b={x:X.x+X.way.x1+4.5,z:X.z+25,h:2.4,still:true};}
    else if(F.boatNight(wd())&&running()){a=F.boatAt(n);b=a&&!a.lies?F.boatAt(n-26/(120*SPEED)):null;}
    if(b&&b.s!=null){b.x+=Math.cos(b.h)*9;b.z-=Math.sin(b.h)*9;}
    const near=a&&hyp(a.x-p.x,a.z-p.z)<1500;if(!near){if(G)for(const q of [G,H])q.visible=q.userData.wake.visible=false;return;}
    build();if(!G)return;bob+=dt;const dark=C.nightAmount||0,base=1-.955*Math.min(1,dark*1.05);
    for(const [q,o,m] of [[G,a,mat],[H,b,white]]){q.visible=!!o;if(!o){q.userData.wake.visible=false;continue;}q.userData.wake.position.set(o.x,.1,o.z);q.userData.wake.rotation.y=o.h;q.position.set(o.x,.08+(o.still?-.12:.07*Math.sin(bob*1.3+(q===H?1:0))),o.z);q.rotation.set(o.still?.05:.03*Math.sin(bob*1.1),o.h,o.still?.16:.05*Math.sin(bob*.9),"YXZ");const f=o.still?0:beam(o.x,o.z);m.color.setScalar(Math.min(1.15,base+f*1.3));q.userData.wake.visible=!o.still&&!o.lies;q.userData.wake.material.color.setScalar(Math.min(1,base*.8+.05+f));for(const k of q.children)if(k.userData.lettering&&k.material.color)k.material.color.setScalar(Math.min(1.15,base+f*1.3));}
    // he has seen it himself
    if(!(B&&B.known)&&!a.still&&n>21&&hyp(a.x-p.x,a.z-p.z)<620&&C.camera){const v=new T.Vector3(a.x,1,a.z).project(C.camera);if(v.z<1&&Math.abs(v.x)<.8&&Math.abs(v.y)<.9&&(seenT+=dt)>1.6){D.boat=Object.assign(D.boat||{},{known:"seen"});save();}}
  }

  // ---------------------------------------------------------------- who is told of it
  let wired=false;
  function wire(){
    const I=C.interactions,M=()=>F.marshal&&F.marshal.ped;if(wired||!I||!I.registerFixtures)return;wired=true;
    F.fixtures({id:"night-boat",kind:"nightboat",prio:10,
      list:(ctx,px,pz)=>{const m=M();return m&&!m.dead&&!m._gone&&!m.rage&&!C.player.driving&&hyp(m.pos.x-px,m.pos.z-pz)<4.6?[{who:"she",ped:m,x:m.pos.x,y:1.2,z:m.pos.z}]:null;},reach:()=>5,dot:()=>-.3,name:()=>"Ada Quill",
      verbs:[{id:"boat-report",slot:"q",prio:12,label:()=>"Report boat",canShow:()=>!!(D.boat&&D.boat.known&&!D.boat.told)&&running(),onSelect:r=>{D.boat.told=day()+1;save();const w=F.nextBoat();say(r.ped,(w==="tonight"?"Tonight":"On "+w)+" we'll be there. "+$(TIP)+" if it's true.",5);}}]});
  }

  if(F.localNews)F.localNews.push(["taken",3,()=>!!(D.boat&&D.boat.last&&D.boat.last.o==="taken"),"The police caught a smuggler's boat out by the rock last night."],["taken2",12,()=>!!(D.boat&&D.boat.last&&D.boat.last.o==="taken"),"They arrested the harbor marshal in his pajamas! Voss! Can you believe that?"]);
  let acc=0;
  if(C.onUpdate)C.onUpdate(41.857,dt=>{
    if(!D.came||!C.player||!C.player.pos||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing"||!X.D)return;dt=Math.min(dt||0,.1);show(dt);if((acc+=dt)<.5)return;acc=0;
    // the night is decided when it is abreast of the rock, whoever looks
    wire();if(F.boatNight(wd())&&running()&&late()>=ABREAST&&!(D.boat&&D.boat.last&&D.boat.last.day===day()))over(day());
  });
  // (nights slept through are nights all the same)
  if(C.onNewDay)C.onNewDay(()=>{const d=day()-1;if(D.came&&X.D&&F.boatNight((d+1)%7)&&running()&&!(D.boat&&D.boat.last&&D.boat.last.day>=d))over(d);});
})(window.CBZ);
