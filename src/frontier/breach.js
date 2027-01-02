/* OVER A WALL AND UNDER IT (walls.js). A ladder and a spade from the hardware shop.

   THE LADDER is a double one that hooks over the top: up this side, over an old carpet laid on the wire, down the other. It stays where
   it is until somebody takes it down: whoever put it up, or the wall's own people the day after next.
   THE SPADE goes into the ground seven metres short of the wall and comes up seven metres behind it (systems/burrow.js). It is dug a
   spadeful at a time, by a man bent over it with both hands on the shaft, who goes in after his own hole; it can be left and gone on
   with. A tunnel is found one day and filled in.
   They do it too: at some of the walls there is a tunnel already, with what was left lying at its mouth.
   A man in a tower who can see it shouts, and rings the police of his country.

     F.breach  { ladder(q) -> l, down(l), tunnel(q, done) -> b, dig(who, b), digging, ladders, tunnels }      q: F.walls.near(x, z)
     CBZ.digSwing()      a blow with the spade in his hand (city/combat.js): true when it went into the ground
   LOAD: after walls.js, systems/burrow.js, systems/climb.js, world/ladderkit.js                                                       */
(function(C){
  "use strict";
  const F=C&&C.frontier,W=F&&F.walls,THREE=window.THREE;if(!W||!THREE||!C.burrow||!W.near)return;
  const {abs,min,max,floor,hypot,sin,cos,PI,atan2}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){return d;}},day=()=>C.dayCount?C.dayCount()|0:0,has=n=>!!C.cityEcon&&C.cityEcon.count(n)>0,note=t=>C.city&&C.city.note&&C.city.note(t,3),root=()=>C.city&&C.city.arena&&C.city.arena.root||C.scene,own=()=>F.places&&C.game&&(!C.game.mode||C.game.mode==="city");
  const LAD=[],TUN=[],OUT=7.2;
  let ALU=null,RUG=null;
  function mats(){if(ALU)return;ALU=new THREE.MeshLambertMaterial({color:0x7f8587,name:"ladder"});const c=document.createElement("canvas");c.width=c.height=128;const x=c.getContext("2d");x.fillStyle="#5c2f2a";x.fillRect(0,0,128,128);
    for(const [i,col] of [[6,"#b59a6a"],[12,"#2e3440"],[22,"#8c4a3a"]]){x.strokeStyle=col;x.lineWidth=3;x.strokeRect(i,i,128-2*i,128-2*i);}x.fillStyle="#b08f5e";for(let k=0;k<3;k++){x.save();x.translate(64,32+k*32);x.rotate(PI/4);x.fillRect(-8,-8,16,16);x.fillStyle="#2e3440";x.fillRect(-4,-4,8,8);x.restore();x.fillStyle="#b08f5e";}
    for(let k=0;k<900;k++){x.fillStyle="rgba("+(k%2?"20,12,8":"190,160,120")+",.10)";x.fillRect(H(k,1,3)*128,H(k,2,3)*128,2,2);}const t=new THREE.CanvasTexture(c);RUG=new THREE.MeshLambertMaterial({map:t,side:THREE.DoubleSide,name:"old carpet"});}

  // ================================================================ over it
  function ladder(q){
    mats();const top=q.top+(q.wire?.82:.12),K=C.ladderKit,g=new THREE.Group(),P=[],leg=s=>{const x=q.x+q.nx*s*(q.t+.16),z=q.z+q.nz*s*(q.t+.16),y0=F.height(x+q.nx*s*.6,z+q.nz*s*.6);return{x,z,nx:q.nx*s,nz:q.nz*s,y0,y1:top,rungTop:top-.02,ext:.96,rails:.95,standoff:0,cage:false,bottom:{x:x+q.nx*s*.85,z:z+q.nz*s*.85},name:"Ladder",mode:"city",tag:"breach"};};
    const a=leg(1),b=leg(-1);if(top-a.y0<1||top-b.y0<1)return null;for(const s of [a,b])P.push(...K.parts(s));
    // the two are one: a flat bar over the top on either side of the rungs
    const w=q.t*2+.32,ry=atan2(q.nx,q.nz);for(const s of [-1,1])for(const e of [.04,.95]){const h=new THREE.BoxGeometry(.055,.05,w+.06);h.translate(s*.24,top+e,0);h.rotateY(ry);h.translate(q.x,0,q.z);P.push(h);}
    for(const p of P){const m=new THREE.Mesh(p,ALU);m.castShadow=true;m.name="ladder part";g.add(m);}
    // an old carpet over the wire, hanging down on both sides
    const N=18,V=[],U=[],I=[],hw=.62;for(let i=0;i<=N;i++){const u=i/N*2-1,e=abs(u),o=e<.5?u*2*(q.t+.05):Math.sign(u)*(q.t+.05+.05*sin(e*9)),y=e<.5?top-.03-.10*(u*2)*(u*2):top-.13-(e-.5)*2*(1.1+.25*H(q.x,Math.sign(u),5));for(const s of [-1,1]){const r=.05*sin(i*1.7+s);V.push(q.x+q.nx*o-q.nz*s*(hw+r),y,q.z+q.nz*o+q.nx*s*(hw+r));U.push(s*.5+.5,i/N*2);}if(i<N){const k=i*2;I.push(k,k+1,k+2,k+1,k+3,k+2);}}
    const r=new THREE.BufferGeometry();r.setAttribute("position",new THREE.Float32BufferAttribute(V,3));r.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));r.setIndex(I);r.computeVertexNormals();RUG.map.wrapT=THREE.RepeatWrapping;const rm=new THREE.Mesh(r,RUG);rm.name="carpet";rm.castShadow=true;g.add(rm);
    g.name="ladder over a wall";g.userData.dynamic=true;root().add(g);g.updateMatrixWorld(true);
    const A=C.climb.add(a),B=C.climb.add(b);A.far=B;B.far=A;const l={g,A,B,q,day:day(),root:C.city&&C.city.arena};LAD.push(l);return l;}
  function down(l){C.climb.remove(l.A);C.climb.remove(l.B);l.g.removeFromParent();l.g.traverse(m=>m.geometry&&m.geometry.dispose());const i=LAD.indexOf(l);if(i>=0)LAD.splice(i,1);}

  // ================================================================ under it
  const flat=(x,z)=>F.coast(x,z)>6&&(!F.roadGap||F.roadGap(x,z)>5);
  function tunnel(q,done){
    const ax=q.x+q.nx*(q.t+OUT),az=q.z+q.nz*(q.t+OUT),bx=q.x-q.nx*(q.t+OUT),bz=q.z-q.nz*(q.t+OUT),g=F.height,ya=g(ax,az),yb=g(bx,bz),ym=g(q.x,q.z);
    if(!flat(ax,az)||!flat(bx,bz)||abs(ya-yb)>3.4||abs(ya-ym)>2.4||abs(yb-ym)>2.4)return null;if(TUN.some(b=>hypot(b.q.x-q.x,b.q.z-q.z)<4.5))return null;
    const b=C.burrow({ax,az,bx,bz,low:q.s.lo,deep:3.75,under:q.t*2+1,done:done||0,ground:g});if(!b)return null;b.q=q;b.day=day();b.root=C.city&&C.city.arena;TUN.push(b);if(done)litter(b);return b;}
  const fill=b=>{if(b.later)for(const j of b.later)j.off();if(b.junk){b.junk.removeFromParent();b.junk.traverse(m=>m.geometry&&m.geometry.dispose());}b.close();const i=TUN.indexOf(b);if(i>=0)TUN.splice(i,1);if(JOB&&JOB.b===b)JOB=null;};
  // what lies about at the mouth of an old one: planks that lay over it, a bucket, a rope
  function litter(b){mats();const g=b.junk=new THREE.Group(),wood=litter.w||(litter.w=new THREE.MeshLambertMaterial({color:0x7a6348,name:"old boards"})),tin=litter.t||(litter.t=new THREE.MeshLambertMaterial({color:0x6f7678,side:THREE.DoubleSide,name:"bucket"})),put=(geo,m,s,d,y,ry,rz)=>{const p=b.at(s,d),o=new THREE.Mesh(geo,m);o.position.set(p[0],F.height(p[0],p[1])+y,p[1]);o.rotation.set(rz||0,ry,0);o.castShadow=true;g.add(o);};
    for(const e of [0,1])for(let k=0;k<3;k++)put(new THREE.BoxGeometry(.2,.035,1.7+.4*H(k,b.L,7)),wood,e?b.L+1.1+k*.32:-1.3-k*.3,(e?-1:1)*(2.3+k*.12),.04+k*.03,H(k,e,8)*2.4,0);
    put(new THREE.CylinderGeometry(.16,.12,.3,14,1,true),tin,-1.2,1.35,.15,0,0);put(new THREE.CylinderGeometry(.12,.12,.02,14),tin,-1.2,1.35,.02,0,0);g.userData.dynamic=true;g.name="left at the tunnel";
    // each end's heap lies down only when nobody can see that end
    const ends=[new THREE.Group(),new THREE.Group()];for(const o of g.children.slice())ends[hypot(o.position.x-b.at(0)[0],o.position.z-b.at(0)[1])<hypot(o.position.x-b.at(b.L)[0],o.position.z-b.at(b.L)[1])?0:1].add(o);
    root().add(g);b.later=ends.map(e=>{e.updateMatrixWorld(true);return C.unseen(e,()=>{g.add(e);e.updateMatrixWorld(true);});});}

  /* THE MAN WITH THE SPADE. One turn of it: into the earth, his weight on it, up, and away over his shoulder's side. The points are his
     own (right, up, ahead): where the grip of it is and where its blade is; both hands are put on the shaft, the back bends to it */
  const KEY=[[0,[.17,1.02,.26],[-.02,.30,1.0],.42],[.30,[.07,.92,.44],[0,-.22,.90],.80],[.42,[.05,.86,.46],[0,-.27,.88],.86],[.62,[.16,.88,.26],[-.05,.36,1.0],.52],[.82,[.06,1.0,.26],[-.86,.86,.60],.34],[1,[.17,1.02,.26],[-.02,.30,1.0],.42]];
  let JOB=null,SPADE=null;const v1=new THREE.Vector3(),v2=new THREE.Vector3(),v3=new THREE.Vector3(),up=new THREE.Vector3(0,1,0),Z=new THREE.Vector3(0,0,-1),mx=new THREE.Matrix4(),CLOD=[];
  const spade=()=>{if(SPADE)return SPADE;const A=C.weaponAppearance&&C.weaponAppearance.shovel;SPADE=A?A({THREE}):new THREE.Group();SPADE.name="spade";SPADE.traverse(m=>{m.castShadow=true;});C.groundMaskSpare&&C.groundMaskSpare(SPADE);return SPADE;};
  const key=(t,n)=>{let i=0;while(i<KEY.length-2&&t>KEY[i+1][0])i++;const a=KEY[i],b=KEY[i+1],k=(t-a[0])/(b[0]-a[0]),s=k*k*(3-2*k);return n===3?a[3]+(b[3]-a[3])*s:a[n].map((v,j)=>v+(b[n][j]-v)*s);};
  function clods(x,y,z,vx,vz){for(let k=0;k<7;k++){let c=CLOD.find(c=>c.t>1.2);if(!c){if(CLOD.length>28)return;const s=.045+.05*H(CLOD.length,k,11);c={m:new THREE.Mesh(new THREE.IcosahedronGeometry(s,0),clods.m||(clods.m=new THREE.MeshLambertMaterial({color:0x4d3a25,flatShading:true,name:"clod"}))),v:new THREE.Vector3()};c.m.userData.dynamic=true;CLOD.push(c);}
      const r=()=>Math.random()-.5;c.t=0;c.m.visible=true;c.m.position.set(x+r()*.15,y+r()*.1,z+r()*.15);c.v.set(vx*(1.6+r())+r(),1.6+r()*1.4,vz*(1.6+r())+r());root().add(c.m);}}
  function dig(who,b){
    if(JOB||!b||b.done>=1)return false;const pl=who===C.player||who&&who.isPlayer;if(pl&&C.fpsArmed&&C.fpsArmed()&&C.playerHolster)C.playerHolster(true);
    JOB={b,who:pl?null:who,t:0,hit:false,flung:false,s:max(-.55,b.len-1),goal:max(-.55,b.len-1),pl};root().add(spade());if(C.groundMaskSpare){const c=pl?C.playerChar:who.char;c&&C.groundMaskSpare(c.group);}return true;}
  function leave(){if(!JOB)return;const ch=JOB.pl?C.playerChar:JOB.who.char;if(ch&&JOB.rest){ch.body.position.copy(JOB.rest.b);ch.parts.ll.position.copy(JOB.rest.l);ch.parts.rl.position.copy(JOB.rest.r);}SPADE&&SPADE.removeFromParent();JOB=null;}
  function work(dt){
    const J=JOB,P=C.player,b=J.b,ch=J.pl?C.playerChar:J.who.char,K=C.keys||{};if(!ch||!TUN.includes(b)){leave();return;}
    
    if(J.pl&&(P.dead||P.ko>0||P.driving||(J.age=(J.age||0)+dt)>.4&&(K.w||K.a||K.s||K.d||K[" "]||hypot(P.moveX||0,P.moveZ||0)>.2))||!J.pl&&J.who.dead){leave();return;}
    J.t+=dt/1.05;if(!J.hit&&J.t>.36){J.hit=true;b.dig(.62);J.goal=b.len-1.0;if(C.sfx)safe(()=>C.sfx("thud",{volume:.35}));if(b.done>=1)J.end=true;}
    J.s+=(J.goal-J.s)*min(1,dt*3);const s=min(J.s,b.len-.4),q=b.at(s),dx=b.at(1)[0]-b.at(0)[0],dz=b.at(1)[1]-b.at(0)[1],y=C.floorAt(q[0],q[1],b.floor(max(0,s))+.4),yaw=atan2(dx,dz);
    const pos=J.pl?P.pos:J.who.pos;pos.set(q[0],y,q[1]);if(J.pl){P.vy=0;P.speed=0;P.grounded=true;P._fighting=max(P._fighting||0,.3);}ch.group.position.copy(pos);ch.group.rotation.y=yaw;ch.group.updateMatrixWorld(true);
    const t=J.t%1,G=key(t,1),B=key(t,2),W3=(v,p)=>v.set(q[0]+dx*p[2]-dz*p[0],y+p[1],q[1]+dz*p[2]+dx*p[0]);W3(v1,G);W3(v2,B);v3.copy(v2).sub(v1).normalize();
    bend(J,ch,key(t,3),W3,q,dx,dz,y);
    const S=spade();mx.lookAt(v1,v2,up);S.quaternion.setFromRotationMatrix(mx);S.position.copy(v1).addScaledVector(v3,.235);S.visible=!(J.pl&&!ch.group.visible);
    if(C.charArmTo&&S.visible){C.charArmTo(ch,v2.copy(v1).addScaledVector(v3,.02),"r",1);C.charArmTo(ch,v2.copy(v1).addScaledVector(v3,.20+.25*(1-abs(key(t,3)-.42)/.44)),"l",1);ch.setHandPose&&ch.setHandPose("both","grip");}
    if(!J.flung&&t>.74){J.flung=true;W3(v2,key(.78,2));clods(v2.x,v2.y,v2.z,dz*1.5-dx*.4,-dx*1.5-dz*.4);}
    if(J.t>=1){J.t-=1;J.hit=J.flung=false;if(J.end){leave();litter(b);if(J.pl)note("You're through.");}}}
  // his hips low and behind his feet, the back folded over them, a foot ahead and one behind, both flat on what is there
  const h1=new THREE.Vector3(),h2=new THREE.Vector3(),ft=new THREE.Vector3(),h3=new THREE.Vector3();
  function bend(J,ch,k,W3,q,dx,dz,y){
    const B=ch.body,Pp=ch.parts||{},G=ch.group;if(!B||!Pp.ll||!Pp.rl)return;const R=J.rest||(J.rest={b:B.position.clone(),l:Pp.ll.position.clone(),r:Pp.rl.position.clone()});
    h1.copy(R.l).add(R.r).multiplyScalar(.5);W3(h2,[0,max(.7,1.0-.16*k),-.12-.12*k]);G.worldToLocal(h2);h3.copy(h2).sub(h1);Pp.ll.position.copy(R.l).add(h3);Pp.rl.position.copy(R.r).add(h3);
    B.rotation.set(k,-.10,0);h1.sub(R.b).applyEuler(B.rotation);B.position.copy(h2).sub(h1);if(ch.neck)ch.neck.rotation.x=-k*.35;G.updateMatrixWorld(true);
    if(C.climb&&C.climb.legTo)for(const n of ["ll","rl"]){Pp[n].getWorldPosition(h1);const side=(h1.x-q[0])*-dz+(h1.z-q[1])*dx>0?1:-1,x=q[0]-dz*side*.15+dx*(side<0?.26:-.24),z=q[1]+dx*side*.15+dz*(side<0?.26:-.24);ft.set(x,C.floorAt(x,z,y+.4)+.085,z);C.climb.legTo(ch,n,ft,1);}}
  C.digSwing=()=>{if(!own()||JOB)return JOB!=null;if((C.game.cityMeleeWeapon||"")!=="Shovel")return false;const p=C.player.pos,b=here(p.x,p.z);if(b)return dig(C.player,b);const q=W.near(p.x,p.z,9.5);return q?start(q):false;};
  // the unfinished one whose end he stands at
  const here=(x,z)=>TUN.find(b=>{if(b.done>=1)return false;const f=b.face();return hypot(f.x-x,f.z-z)<3.2;});
  function start(q){const b=tunnel(q,0);if(!b){note("No digging here.");return false;}seen(q);return dig(C.player,b);}
  // a tower with a man in it who can see you
  function seen(q){const S=W.cut(q.by,q.to),t=S.find(s=>s.n%27===13&&W.standing(q.key,s.n)&&hypot((s.x+s.u)/2-q.x,(s.z+s.v)/2-q.z)<(C.nightAmount>.5?34:75));if(!t)return;setTimeout(()=>{if(C.cityCrime)safe(()=>C.cityCrime(45,{x:q.x,z:q.z,type:"trespass"}));},2500);if(C.phoneNotify&&!seen.told){seen.told=1;note("The guards spotted you from the tower.");}}

  // ================================================================ what one can do there
  const near=()=>{const p=C.player&&C.player.pos;return p?W.near(p.x,p.z,3):null;};
  const WORDS={id:"wall-breach",kind:"wallbreach",prio:9,name:r=>r.k==="dig"?"Tunnel":"Wall",reach:()=>3,
    list:(ctx,x,z)=>{if(!own()||JOB||(ctx&&ctx.driving)||(ctx&&ctx.ped))return null;const b=here(x,z);if(b){const f=b.face();return[{x:f.x,y:f.y+.6,z:f.z,k:"dig",b}];}const l=LAD.find(l=>hypot(l.A.x-x,l.A.z-z)<1.9||hypot(l.B.x-x,l.B.z-z)<1.9);if(l){const e=hypot(l.A.x-x,l.A.z-z)<hypot(l.B.x-x,l.B.z-z)?l.A:l.B;return[{x:e.cx,y:e.y0+1.2,z:e.cz,k:"ladder",l}];}if(!has("Ladder")&&!has("Shovel"))return null;const q=W.near(x,z,3);return q?[{x:q.x+q.nx*(q.t+.35),y:F.height(x,z)+1.3,z:q.z+q.nz*(q.t+.35),k:"wall",q}]:null;},
    verbs:[
      {id:"wb-dig",slot:"e",prio:12,label:()=>"Dig",canShow:r=>r.k==="dig"&&has("Shovel"),onSelect:r=>dig(C.player,r.b)},
      {id:"wb-up",slot:"e",prio:11,label:()=>"Put up ladder",canShow:r=>r.k==="wall"&&has("Ladder"),onSelect:r=>{if(!ladder(r.q)){note("The ladder is too short here.");return;}C.cityEcon.take("Ladder",1);if(C.sfx)safe(()=>C.sfx("clank",{volume:.6}));seen(r.q);}},
      {id:"wb-under",slot:"f",prio:10,label:()=>"Dig under it",canShow:r=>r.k==="wall"&&has("Shovel"),onSelect:r=>start(r.q)},
      {id:"wb-down",slot:"q",prio:9,label:()=>"Take ladder",canShow:r=>r.k==="ladder"&&!r.l.A.climber&&!r.l.B.climber,onSelect:r=>{down(r.l);C.cityEcon.add("Ladder",1);}}]};

  // ================================================================ theirs: one in every few hundred metres of a wall, and it is found one day
  const OLD=new Map();
  // both mouths of a hole under this piece of wall: one is not opened or filled in while somebody looks
  const spot=q=>({x:q.x,z:q.z,r:q.t+OUT+1,h:1});
  function theirs(){
    const p=C.player&&C.player.pos;if(!p)return;const A=C.city&&C.city.arena;
    for(const L of [LAD.slice(),TUN.slice()])for(const e of L)if(e.root!==A||!W.standing(e.q.key,e.q.s.n)){e.g?down(e):fill(e);}
    for(const l of LAD.slice())if(day()-l.day>1&&hypot(l.q.x-p.x,l.q.z-p.z)>60&&C.unseen(l.g))down(l);for(const b of TUN.slice())if(!b.old&&day()-b.day>3&&hypot(b.q.x-p.x,b.q.z-p.z)>60&&C.unseen(spot(b.q)))fill(b);
    const want=new Set();for(const w of W.lines()){const key=w.by+">"+w.to,S=W.cut(w.by,w.to),wk=floor((day()+H(w.by,w.to,0x7a1)*9)/9);for(let n=20;n<S.length;n+=60){const i=n+floor(H(n+w.by*31,w.to+wk*7,0x7a2)*40);if(H(n*3+wk,w.by*17+w.to,0x7a3)>.42||!S[i]||i%27===13||!W.standing(key,i))continue;const s=S[i],x=(s.x+s.u)/2,z=(s.z+s.v)/2;if(hypot(x-p.x,z-p.z)>230)continue;const id=key+":"+i;want.add(id);
        const o=OLD.get(id);if(o&&(o===1||TUN.includes(o)))continue;const l=hypot(s.u-s.x,s.v-s.z),q=W.near(x-(s.v-s.z)/l*1.2,z+(s.u-s.x)/l*1.2,2.6);if(!q||!C.unseen(spot(q)))continue;const b=tunnel(q,1);if(b)b.old=true;OLD.set(id,b||1);}}
    for(const [id,b] of OLD)if(!want.has(id)&&(b===1||hypot(b.q.x-p.x,b.q.z-p.z)>260)){if(b!==1&&TUN.includes(b)){if(!C.unseen(spot(b.q)))continue;fill(b);}OLD.delete(id);}}
  let wired=false,acc=0;
  F.breach={ladder,down,tunnel,fill,dig,leave,get digging(){return JOB;},ladders:LAD,tunnels:TUN};
  C.onUpdate&&C.onUpdate(41.995,dt=>{if(!own())return;if(!wired&&F.fixtures&&C.interactions&&C.interactions.registerFixtures){wired=true;F.fixtures(WORDS);}if((acc+=dt||0)>1.5){acc=0;theirs();}
    for(const c of CLOD){if((c.t+=dt)>1.2){if(c.m.visible){c.m.visible=false;}continue;}c.v.y-=9.8*dt;c.m.position.addScaledVector(c.v,dt);c.m.rotation.x+=dt*7;const y=C.floorAt(c.m.position.x,c.m.position.z,c.m.position.y);if(c.m.position.y<y+.03){c.m.position.y=y+.03;c.v.set(0,0,0);}}});
  C.onAlways?C.onAlways(48.6,dt=>{if(JOB&&own())work(min(.1,dt||0));}):0;
})(window.CBZ);
