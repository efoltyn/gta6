/* The desert road: a town without light, a tanker that did not come back, and the line.
   Copper Bend, Mesa Verde, Marigold, Salt Flats.

   DELL HASKINS has the diner in Copper Bend and the generator behind the string of bulbs along the road. Not one of them has
     burned for eleven days: nobody brings fuel. Four drums, and the Bend is seen from Mesa Verde again, for four nights.
   NORA PIKE sends the tankers out in Mesa Verde. The one who drove down there was her brother.
   AMOS BELL flies over that sand every morning, from Marigold, without a radio. For a case of radios he says what he sees:
     somebody in a tin cage, in one of the three camps, who waves at aeroplanes.
   EDDIE PIKE is in it (city/militantdeeds.js: a lock one breaks, and men who hear it). He does not want to go home. He has seen
     who sells them their cartridges: the man at the line, the one with the pen.
   TERESA CARDONA writes papers in Salt Flats, beside the money changer's. One man, one stamp, nine hundred.

   THE LINE. The arms stay down for a car with a man in it whom nobody announced. With a paper he is on his way to an aunt.
   Without one he lies in front of eight crates in a van: they look, and they do not unload. Or they take him, and the next
   evening he is back in the cage. Beyond it he gets out and walks, and Nora wants to know whether he has eaten.

   Kept with the first hour: F.first.desert { s: told | asked | where | free | over | paid | dead, camp, day, paper, light }     */
(function(C){
  "use strict";
  const F=C&&C.frontier,L=C&&C.loads,THREE=window.THREE;if(!F||!F.first||!F.crates||!L||!F.comesAlong||!F.place||!THREE)return;
  const D=F.first,g=C.game||{},hyp=Math.hypot,G=F.GOODS,BEND=11,MESA=7,GOLD=10,LINE=1,PAPER=900,FEE=3000,DRUMS=4,WAGE=560,NIGHTS=4,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,save=()=>{try{F.save&&F.save();}catch(e){}},say=(p,t,s)=>!!(p&&!p.dead&&F.speak(p,t,s||5)),Q=()=>D.desert||(D.desert={s:""}),st=()=>D.desert&&D.desert.s||"",set=s=>{Q().s=s;Q().day=day();save();};
  const pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();},spend=n=>C.city&&C.city.spend?!!C.city.spend(n):(g.cash||0)>=n&&((g.cash-=n),true),note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||4);},ok=m=>m&&!m.dead&&!m._gone&&!(m.ko>0)&&m.pos;
  const W=F.desert={dell:null,nora:null,amos:null,teresa:null,eddie:null,way:null,line:null,shut:0,gen:null,said:0,lit:false};

  // ---------------------------------------------------------------- where they stand
  const P=F.place,near=(b,x,z,r)=>hyp(b.x-x,b.z-z)<r;
  F.desertAt=()=>{
    const named=(i,n)=>P.door(i,l=>l.pick&&l.pick.name===n),d=named(BEND,"THE BEND DINER"),n=named(MESA,"COMPANY FUEL"),t=named(LINE,"CASA DE CAMBIO"),at=(q,L0)=>q&&P.first(L0,s=>P.by(q,s));
    const q=F.places[GOLD],T=F.layoutOf&&F.layoutOf(GOLD)&&F.layoutOf(GOLD).def.tower,a=T&&P.first([[41,-68],[38,-72],[46,-60],[30,-24],[27,-108]],o=>({x:q[1]+T.x+o[0],z:q[2]+T.z+o[1],face:2.2}));
    return{dell:at(d,[1.9,-1.9,2.6,-2.6]),door:d,nora:at(n,[2.1,-2.1,3,-3]),teresa:at(t,[2.6,-2.6,3.4,-3.4]),amos:a};
  };
  let posted=0;
  function post(){
    if(posted||!C.cityStaffPost)return;const A=F.desertAt();if(!A.dell||!A.nora||!A.amos||!A.teresa)return;posted=1;W.at=A;
    const put=(id,q,h0,h1,job,o)=>C.cityStaffPost({venue:"first",id:"first:"+id,x:q.x,z:q.z,face:q.face,near:95,far:180,job:null,archetype:"resident",alive:()=>{const h=hour();return h>=h0&&h<h1;},opts:F.same(id,o),after:p=>{F.part(p);p.nameKnown=true;p.job=job;W[id]=p;}});
    put("dell",A.dell,7,24,"keeps the diner",{name:"Dell Haskins",gender:"m",age:57,wealth:.25,aggr:.2,hp:115});
    put("nora",A.nora,6.5,20.5,"dispatcher",{name:"Nora Pike",gender:"f",age:38,outfit:"work",wealth:.4,aggr:.25,hp:110});
    put("amos",A.amos,7.5,19,"pilot",{name:"Amos Bell",gender:"m",age:66,wealth:.4,aggr:.1});
    put("teresa",A.teresa,9,23,"writes papers",{name:"Teresa Cardona",gender:"f",age:49,wealth:.5,aggr:.15});
  }

  /* ---------------------------------------------------------------- THE LIGHT OF COPPER BEND. A string of bulbs from post to post on both
     sides of the road, dead by day and dead by night; a green generator beside the diner; and with fuel in it, a street.            */
  function wires(){
    const A=C.city.arena,q=F.places[BEND],X=q[1],Z=q[2];if(W.world===A||!W.at)return;W.world=A;const pos=[],nor=[],col=[],c0=new THREE.Color(),B=[],discs=[];
    const add=(geo,c)=>{const o=geo.index?geo.toNonIndexed():geo,a=o.attributes.position.array,n=o.attributes.normal.array;c0.setHex(c);for(let i=0;i<a.length;i++){pos.push(a[i]);nor.push(n[i]);}for(let i=0;i<a.length/3;i++)col.push(c0.r,c0.g,c0.b);o.dispose();},box=(c,x,y,z,w,h,d,ry,rz)=>{const o=new THREE.BoxGeometry(w,h,d);if(rz)o.rotateZ(rz);if(ry)o.rotateY(ry);o.translate(x,y,z);add(o,c);};
    for(const s of [-1,1]){let last=null;for(let k=0;k<21;k++){const x=X-140+k*14,z=Z+s*12.5;if(!P.clear(x,z,.28)){last=null;continue;}const y=F.height(x,z);box(0x4a4034,x,y+2.2,z,.12,4.4,.12);discs.push({x,z:z-s*1.6,r:5.6,k:.34});
      if(C.colliderAdd)C.colliderAdd({minX:x-.1,maxX:x+.1,minZ:z-.1,maxZ:z+.1,y0:0,y1:4.4,ref:null,noCam:true});
      if(last){const n=9;let a=null;for(let j=0;j<=n;j++){const u=j/n,p=[last.x+(x-last.x)*u,last.y+(y-last.y)*u+4.3-Math.sin(u*Math.PI)*.62,z];if(a){const l=hyp(p[0]-a[0],p[1]-a[1]);box(0x1b1c1e,(p[0]+a[0])/2,(p[1]+a[1])/2,z,l,.018,.018,0,Math.atan2(p[1]-a[1],p[0]-a[0]));}if(j&&j<n)B.push([p[0],p[1]-.09,z]);a=p;}}last={x,y};}}
    // the generator: skids, a green hood with its slots, the tank on top, a pipe
    {const d=W.at.door,sd=P.first([5.2,-5.2,6.4,-6.4],s=>P.by(d,s)),x=sd.x,z=sd.z,y=Math.max(0,F.height(x,z)),r=sd.face,t=[Math.cos(r),-Math.sin(r)],f=[Math.sin(r),Math.cos(r)],bx=(c,a,h,b,w,hh,dd)=>box(c,x+a*t[0]+b*f[0],y+h,z+a*t[1]+b*f[1],w,hh,dd,r);W.gen={x,z,y,face:r};
      for(const s of [-.32,.32])bx(0x2a2c2e,0,.07,s,1.8,.14,.12);bx(0x3f5a3c,0,.62,0,1.6,.95,.86);bx(0x314a30,0,1.12,0,1.66,.07,.92);for(let i=0;i<6;i++)bx(0x1c241b,-.62+i*.13,.66,.436,.05,.5,.012);bx(0x2a2c2e,.45,.7,.44,.42,.44,.02);bx(0xc9a23a,.45,.86,.455,.1,.06,.01);bx(0x5f3a28,-.55,1.42,0,.5,.52,.6);bx(0x3a3c3e,.62,1.5,-.2,.09,.75,.09);
      if(C.colliderAdd)C.colliderAdd({minX:x-.9*Math.abs(t[0])-.5*Math.abs(f[0]),maxX:x+.9*Math.abs(t[0])+.5*Math.abs(f[0]),minZ:z-.9*Math.abs(t[1])-.5*Math.abs(f[1]),maxZ:z+.9*Math.abs(t[1])+.5*Math.abs(f[1]),y0:0,y1:1.3,ref:null});}
    const mesh=(P0,N0,K0,mat,name)=>{const o=new THREE.BufferGeometry();o.setAttribute("position",new THREE.Float32BufferAttribute(P0,3));if(N0)o.setAttribute("normal",new THREE.Float32BufferAttribute(N0,3));if(K0)o.setAttribute("color",new THREE.Float32BufferAttribute(K0,3));o.computeBoundingSphere();const m=new THREE.Mesh(o,mat);m.name=name;m.userData.dynamic=true;m.userData.drawDist=900;A.root.add(m);return m;};
    mesh(pos,nor,col,new THREE.MeshLambertMaterial({vertexColors:true}),"the string of Copper Bend");
    const b=[],bn=[];for(const [x,y,z] of B){const o=new THREE.OctahedronGeometry(.085,0);o.translate(x,y,z);b.push(...o.attributes.position.array);bn.push(...o.attributes.normal.array);}W.bulbs=mesh(b,bn,null,      /* (glass, lit by what lights it: a dark grey that shone by itself was white by night) */
      new THREE.MeshLambertMaterial({color:0x77736a,emissive:0x000000}),"the bulbs of Copper Bend");W.nBulbs=B.length;W.posts=discs;W.far=null;
    const w=F.wash&&F.wash(A.root,"the light of Copper Bend",[],discs,620);if(w)w.userData.off=()=>!W.lit;if(C.markCollidersDirty)C.markCollidersDirty();W.on=null;
  }
  const burns=()=>D.desert&&D.desert.light>day();
  // (from the next town they are points of light on the dark side of the hill: core/lodlights.js. It fades with the day by itself)
  function lights(){if(!W.posts)return;const b=!!burns();if(b!==W.far){W.far=b;const N=C.lodLights;if(N&&N.lights&&N.drop){if(b)N.lights("copper-bend",W.posts.map(q=>({x:q.x,y:F.height(q.x,q.z)+4,z:q.z,c:0xffd29a,s:.8,g:7,f:40})));else N.drop("copper-bend");}}
    if(!W.bulbs)return;W.lit=b;const on=W.lit&&(C.litAmount||0)>.2;if(on!==W.on){W.on=on;W.bulbs.material.emissive.setHex(on?0xffd08a:0x000000);}}
  const drums=()=>{const q=W.gen;return q?L.all().filter(b=>b.goods&&b.goods.id==="fuel"&&!b.goods.sold&&!b.dead&&!b.car&&!b.by&&(b===L.carried()||!b.carried&&near(b,q.x,q.z,14))):[];};

  // ---------------------------------------------------------------- the cage
  const camps=()=>(C.militants&&C.militants.camps||[]).filter(c=>c&&!c.dead),MD=()=>C.militantDeeds;
  const EDDIE={name:"Eddie Pike",gender:"m",age:33,outfit:"coveralls",wealth:.2,aggr:.15,hp:130};
  const WHO={job:"tanker driver",get opts(){return F.same("eddie",Object.assign({kind:"civilian"},EDDIE));},help:["Hey. Hey! Are you from Nora? Quietly!","The lock rings when one breaks it. The hinges do not, with an iron bar.","If they hear it, run. I shall be behind you."],after:p=>{W.eddie=F.part(p);p.nameKnown=true;},free:p=>{W.eddie=p;W.said=0;set("free");W.way=F.comesAlong(p,{hide:true});say(p,"Not home. ... I have seen who sells them their cartridges. The man at the line, the one with the pen. Take me across, before he hears that I am out.",8);}};
  function caged(){
    const L0=camps(),D0=Q();if(!L0.length||!MD()||!MD().hold)return;if((C.militants.camps||[]).some(c=>{const h=MD().captive(c);return h&&h.who;}))return;let c=L0.find(c=>c.id===D0.camp);if(!c){c=L0[Math.floor(H(day(),7,0xf11)*L0.length)%L0.length];D0.camp=c.id;save();}MD().hold(c,WHO);
  }
  const WAYS={north:"West of the road to Salt Flats, a good kilometre into the dunes.",south:"South of Copper Bend, where no road goes any more.",east:"Beyond the wells of Mesa Verde, to the south-east. Nobody drives there by mistake."};
  const mark=(x,z,t)=>{const M=C.fullMap;if(M&&M.setWaypoint)try{M.setWaypoint(x,z,t);}catch(e){}};

  // ---------------------------------------------------------------- the line
  const gate=()=>{const L0=F.borderGates&&F.borderGates();return L0&&L0[0];},guard=q=>{let b=null,bd=26;for(const p of C.cityPeds||[])if(ok(p)&&/border guard/.test(p.job||"")){const d=hyp(p.pos.x-q.X,p.pos.z-q.Z);if(d<bd){bd=d;b=p;}}return b;};
  F.borderHold=q=>{const n=W.line;return!!n&&!n.ok||W.shut>0;};
  function line(dt){
    if(W.shut>0)W.shut-=dt;const q=gate(),w=W.way,c=w&&w.car,m=W.eddie;if(!q||st()!=="free"||!c||!(m._cbzSeat||w.back)){W.line=null;return;}
    const dx=q.X-c.pos.x,dz=Math.abs(q.Z-c.pos.z),v=Math.abs(c.v||0);let n=W.line;
    if(!n){if(dx>4&&dx<44&&dz<15){n=W.line={t:0,ok:false,step:0};}else return;}
    if(n.ok){if(dx<-70&&!n.here){n.here=1;say(m,"Here. Here is far enough. Let me out.",4);}if(dx<-60&&v<2.4){w.off();W.line=null;over();}return;}
    if(dx>70||dz>40&&!n.ok){W.line=null;return;}n.t+=dt;const u=guard(q);
    if(!n.step){n.step=1;say(u,"Stop there. Switch it off.",3.4);}
    if(n.step===1&&(dx<19||n.t>14)&&v<1){n.step=2;n.t=0;}
    if(n.step===2&&n.t>1.6){
      n.step=3;n.t=0;
      if(Q().paper){say(u,"Pike, Edward. To see an aunt. ... She will be pleased. Go on.",4.5);n.go=2.6;}
      else if(w.back){const b=L.inCar(c)[0],id=b&&b.goods.id;say(u,"What is that, all of it? ... "+(id?cap(G[id].n):"Boxes")+". ... I am not unloading that. Go on.",5);n.go=3.2;}
      else{say(u,"And who is this? He is on nobody's list. ... You. Out of the car.",4.5);n.no=3;}
    }
    if(n.step===3&&n.go&&n.t>n.go){n.ok=true;}
    if(n.step===3&&n.no&&n.t>n.no){
      W.line=null;W.shut=25;w.off();set("where");Q().back=day()+1;Q().camp=null;save();W.way=null;if(C.cityCrime)C.cityCrime(120,{x:c.pos.x,z:c.pos.z,type:"smuggling",instant:true});if(C.cityUnpostNpc)W.led={m,t:0,to:{x:q.X-1.2,z:q.Z+13.6}};note("They lead him away. The man with the pen has got up from his chair.",5);}
  }
  const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
  function over(){
    set("over");say(W.eddie,"So that is what it looks like from here. ... Tell Nora I have eaten.",6.5);const p=W.eddie.pos;W.led={m:W.eddie,t:0,to:{x:p.x+140,z:p.z+6},gone:true};W.way=null;
  }
  function led(dt){const q=W.led;if(!q)return;const m=q.m;q.t+=dt;if(!ok(m)){W.led=null;return;}if(m._cbzArc)return;m.controlled=true;if(hyp(q.to.x-m.pos.x,q.to.z-m.pos.z)>1.6&&C.cityErrand)C.cityErrand.go(m,q.to.x,q.to.z,false);if(q.t>(q.gone?22:9)&&(!C.leave||C.leave.unseen(m.pos))||q.t>150){if(C.cityUnpostNpc)C.cityUnpostNpc(m);W.led=null;W.eddie=null;}}
  function along(dt){
    const w=W.way,m=W.eddie;if(st()!=="free")return;if(!w||!m){Q().s="where";save();return;}                                 // (another day, the same life: they had him again before you were awake)
    const p=C.player.pos,now=w.tick(dt);if(now==="dead"){set("dead");W.way=null;return;}if(now==="gone"||now==="run"&&hyp(m.pos.x-p.x,m.pos.z-p.z)>210){Q().s="where";Q().back=day()+1;save();W.way=null;m.controlled=false;if(C.cityErrand)C.cityErrand.free(m);note("You have lost him. The road down here belongs to them.",5);return;}
    if(now==="ride"){w.r=(w.r||0)+dt;if(!W.said&&w.r>9){W.said=1;say(m,w.back?"It smells of whatever this is. It is better than what it smelled of there.":"With a paper it is a road like any other. Without one somebody has to lie behind the boxes. In a van, and eight of them at least.",8);}else if(W.said===1&&w.r>45){W.said=2;say(m,"Eleven days. I counted aeroplanes. It was always the same one.",6);}}
  }

  // ---------------------------------------------------------------- what is said
  const LINES={dell:{0:["You are looking at it. By night you are not even doing that.",4.5],1:["Look at it burn. Somebody stopped yesterday because of it. For pie!",5]},
    nora:{"":["Fuel by the drum, there by the tanks. And look at the road down there, not at the scenery.",5.5],told:["Amos Bell, in Marigold. He is out there every morning.",4.5],asked:["Amos Bell, in Marigold. He is out there every morning.",4.5],where:["You know where he is? Then why are you standing here?",4.5],free:["Is that ... Do not say it. Not here, not on this street. Drive.",5],over:["",0],paid:["He has written. Half a page about bread.",5],dead:["Then I know it. That is something, too. ... Go, please.",6]},
    amos:{"":["I fly by the sun and land by the smell. They stole my radio, you see.",5],told:["I fly by the sun and land by the smell. They stole my radio, you see.",5],asked:["One case of radios. They have them in Southport.",4.5],where:["He waves every time. I wave back with the wings.",5],free:["The cage was empty this morning. I flew over it twice, for the pleasure.",5.5],over:["The cage was empty this morning. I flew over it twice, for the pleasure.",5.5],paid:["A voice in my ear again, after two years. It says I am too low.",5],dead:["Nobody waves any more.",4]},
    teresa:{"":["Everybody here waits for a paper. I write them. It is honest work, nearly.",5],free:["I need a name and nine hundred. The aunt I invent.",4.5],over:["He went across? Then the aunt was a good one.",4.5],paid:["He went across? Then the aunt was a good one.",4.5]}};
  const talk=(w,p)=>{const T=LINES[w],q=w==="dell"?T[burns()?1:0]:T[st()]&&T[st()][0]?T[st()]:T[""];say(p,q[0],q[1]);};
  const radios=()=>{const m=W.amos;return ok(m)?L.all().filter(b=>b.goods&&b.goods.id==="radios"&&!b.goods.sold&&!b.dead&&!b.by&&(b===L.carried()||!b.carried&&!b.car&&near(b,m.pos.x,m.pos.z,11))):[];},have=(L0,n,who)=>{L0.slice(0,n).forEach(b=>{if(b===L.carried())L.drop();b.goods.sold=who;b.goods.mine=false;b.goods.ts=0;});};
  let wired=false;
  const WORDS={id:"desert",kind:"desert",prio:12,
    list:(ctx,px,pz)=>{if(C.player.driving)return null;const o=[];for(const k of ["dell","nora","amos","teresa"]){const m=W[k];if(ok(m)&&!m.rage&&hyp(m.pos.x-px,m.pos.z-pz)<4.6)o.push({who:k,ped:m,x:m.pos.x,y:1.2,z:m.pos.z});}return o.length?o:null;},
    reach:()=>5,dot:()=>-.3,name:r=>({dell:"Dell Haskins",nora:"Nora Pike",amos:"Amos Bell",teresa:"Teresa Cardona"})[r.who],
    verbs:[
      {id:"desert-drums",slot:"e",prio:13,label:()=>"Four drums, $"+WAGE,canShow:r=>r.who==="dell"&&!burns()&&drums().length>=DRUMS,onSelect:r=>{have(drums(),DRUMS,"the generator");Q().light=day()+NIGHTS;save();pay(WAGE);say(r.ped,hour()>=19||hour()<6?"Stand there. ... No, there. And now look down the road.":"Come by when it is dark. You will want to see this, and so will everybody in Mesa Verde.",6);}},
      {id:"desert-dark",slot:"e",prio:12,label:()=>"Why is it so dark here?",canShow:r=>r.who==="dell"&&!burns()&&drums().length<DRUMS,onSelect:r=>{say(r.ped,st()==="paid"||st()==="over"?"Nobody drives it down any more. Four drums, from Mesa Verde, beside the green machine there. I pay five hundred and sixty.":"The generator is dry. Pike brought it down every week, and eleven days ago he did not. ... Four drums, there beside the green machine. I pay five hundred and sixty. And ask his sister, in Mesa Verde.",9);}},
      {id:"desert-brother",slot:"e",prio:12,label:()=>"Somebody has not come back?",canShow:r=>r.who==="nora"&&!st(),onSelect:r=>{set("told");say(r.ped,"Eddie. With a full tanker, on the road to Copper Bend. The company has written off the lorry, and him on the same sheet. ... Three thousand, if somebody brings me one word from him. Amos Bell, in Marigold, flies over that sand every morning.",11);}},
      {id:"desert-over",slot:"e",prio:14,label:()=>"He says he has eaten",canShow:r=>r.who==="nora"&&st()==="over",onSelect:r=>{set("paid");pay(FEE);say(r.ped,"... He always says that. ... Over the line? Good. No, it is good. Take this. It was for his lorry.",7.5);}},
      {id:"desert-see",slot:"e",prio:12,label:()=>"What do you see out there?",canShow:r=>r.who==="amos"&&st()==="told",onSelect:r=>{set("asked");say(r.ped,"A good deal. I would tell it over the radio, if I had one. ... A case of them, from Southport, and I tell you what I see every morning at ten past seven.",8);}},
      {id:"desert-radios",slot:"e",prio:14,label:()=>"A case of radios",canShow:r=>r.who==="amos"&&/^(told|asked)$/.test(st())&&radios().length>0,onSelect:r=>{have(radios(),1,"Amos Bell");set("where");caged();const c=camps().find(c=>c.id===Q().camp),w=c&&WAYS[c.id];say(r.ped,"A man in a tin cage, who waves. "+(w||"Out there, behind the dunes.")+" Two pickups, a mast, and eight or ten who do not wave.",10);if(c)mark(c.x,c.z,"The man in the cage");}},
      {id:"desert-way",slot:"e",prio:13,label:()=>"How does one get to him?",canShow:r=>r.who==="amos"&&st()==="where",onSelect:r=>say(r.ped,"From above one sees it: behind the cage two wrecks do not touch, a man gets through. By night three of them are awake, and none looks that way. No lamps, the last of it on foot. And take an iron bar, a lock that breaks is heard as far as Mesa Verde.",13)},
      {id:"desert-paper",slot:"e",prio:13,label:()=>"A paper for one man, $"+PAPER,canShow:r=>r.who==="teresa"&&st()==="free"&&!Q().paper&&(g.cash||0)>=PAPER,onSelect:r=>{if(!spend(PAPER))return;Q().paper=true;save();say(r.ped,"Pike. Edward. Going to see an aunt, she is not well. ... There. Do not fold the stamp.",6.5);}},
      {id:"desert-without",slot:"q",prio:11,label:()=>"And without a paper?",canShow:r=>r.who==="teresa"&&st()==="free"&&!Q().paper,onSelect:r=>say(r.ped,"They look into what is open. A van with eight boxes in it they would have to unload, and they are paid by the hour.",7)},
      {id:"desert-say",slot:"e",prio:7,label:()=>"Good day",canShow:()=>true,onSelect:r=>talk(r.who,r.ped)},
    ]};
  if(F.localNews)F.localNews.push(["bendlit",BEND,()=>!!burns(),"I read a letter in the street last night. In the street!"],["bendfar",MESA,()=>!!burns(),"One sees Copper Bend again at night. I had forgotten which hill it was behind."],["eddie",MESA,()=>st()==="paid","Nora Pike whistles in the office. Nobody dares to mention it."],["eddiel",LINE,()=>st()==="over"||st()==="paid","The man with the pen counted the cars twice this week."]);
  F.desertAnew=()=>{W.way=W.line=W.led=null;W.eddie=null;W.on=null;for(const c of camps()){const h=MD()&&MD().captive(c);if(h&&h.who){if(h.post)h.post.lost=true;MD().goods(c).captive=null;}}};
  let acc=0,slow=0;
  C.onUpdate(41.861,dt=>{
    if((acc+=Math.min(dt||0,.1))<.2)return;const t=acc;acc=0;const p=C.player&&C.player.pos;if(!p||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing"||!C.city||!C.city.arena)return;
    if(!wired&&C.interactions&&C.interactions.registerFixtures){wired=true;F.fixtures(WORDS);}post();along(t);line(t);led(t);if((slow-=t)>0)return;slow=1;const q=F.places[BEND];if(hyp(p.x-q[1],p.z-q[2])<(burns()?2600:1100))wires();lights();if(st()==="where"&&!(Q().back>day()))caged();
  });
  Object.assign(W,{words:WORDS,st,set,drums,wires,lights,caged,guard,gate});
})(window.CBZ);
