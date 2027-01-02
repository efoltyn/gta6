/* What walks out there at night. Between the towns, in the dark, on foot, one is not alone for long.

   Three or four dogs that belong to nobody. The first one knows of them is eyes: pairs of them, where the flashlight
   goes, that were not there before. They keep their distance and go where he goes. As long as he walks and turns the
   light on them they lose heart; in the dark, with his back to them, they come closer; and whoever runs has decided it
   for them. Then two of them come in, and the others wait. They stop where the lamps of a town begin, at a car door
   that shuts, at the first light of day, and when one of them has been hurt.

     F.packNerve(n, dt, o)  how bold they are after dt: {run, lit, still} -> 0 .. 1.2, a pure step
     F.pack                 {mode, nerve, dogs}                                                                 */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places)return;
  const g=C.game||{},hyp=Math.hypot,few=C.deviceClass==="phone",S=F.pack={mode:"",nerve:0,dogs:[],t:0,out:0,night:-1},BREED=["mutt","shepherd","mutt","pit"];
  const day=()=>C.dayCount?C.dayCount()|0:0,H=(a,b,k)=>C.hash01?C.hash01(a,b,k):.5;
  F.packNerve=(n,dt,o)=>Math.max(0,Math.min(1.2,n+dt*(o.run?.2:o.lit?-.09:o.still?.03:.045)));
  // lamps, houses, somebody's gate: they do not go there
  const peopled=(x,z,m)=>{for(const T of C.walkTowns||[]){const R=T.rect;if(R&&x>R.minX-m&&x<R.maxX+m&&z>R.minZ-m&&z<R.maxZ+m)return true;}for(const q of F.places)if(hyp(q[1]-x,q[2]-z)<150+m)return true;for(const q of F.motels||[])if(hyp(q.x-x,q.z-z)<45+m)return true;for(const q of [F.renner,F.vane])if(q&&hyp(q.x-x,q.z-z)<170+m)return true;return F.government&&Object.values(F.government).some(q=>hyp(q[0]-x,q[1]-z)<190+m)||false;};
  F.packPeopled=peopled;
  const beam=()=>{const L=C.playerFlashlight;return L&&L.on&&L.on()&&L.beam&&L.beam.on?L.beam:null;};
  const inBeam=(B,p,far)=>{if(!B)return false;const x=p.x-B.ox,z=p.z-B.oz,d=hyp(x,z),bx=B.x-B.ox,bz=B.z-B.oz,l=hyp(bx,bz);return d<far&&d>.5&&l>.3&&(x*bx+z*bz)/(d*l)>Math.min(.97,(B.cos||.9)-.02);};
  function begin(p){
    const n=few?3:4,yaw=C.cam?C.cam.yaw:0,D=[];                                              // (yaw: the way from him back to the camera)
    for(let i=0;i<n;i++){const a=yaw+(i-(n-1)/2)*.42,r=48+7*H(i,day(),5),x=p.x+Math.sin(a)*r,z=p.z+Math.cos(a)*r;if(F.coast&&F.coast(x,z)<6||C.npcMintSafe&&!C.npcMintSafe(x,z,22))continue;const d=C.citySpawnDog({x,z,role:"stray",breed:BREED[i%4],seed:9100+i*13+day()});if(d){d.brain=think;d._pack=i;D.push(d);}}
    if(D.length<2){for(const d of D)if(C.cityRemoveDog)C.cityRemoveDog(d);return false;}
    Object.assign(S,{mode:"eyes",nerve:0,dogs:D,t:0,night:day(),turn:H(p.x,p.z,3)*6.28,rush:0,bites:0});return true;
  }
  const alive=()=>S.dogs.filter(d=>d&&!d.dead&&!d._gone&&!d.tamed);
  const letGo=d=>{if(C.predatorRelease)try{C.predatorRelease(d,"called off");}catch(e){}if(C.predatorBreakOff)try{C.predatorBreakOff(d,1);}catch(e){}d.aggro=false;d.state="wander";};
  function leave(why){S.mode="gone";S.why=why;S.t=0;for(const d of alive())letGo(d);}
  // each of them, every frame it is near (city/dogs.js asks)
  function think(d,dt,h){
    const p=C.player&&C.player.pos;if(!p)return;const x=d.pos.x-p.x,z=d.pos.z-p.z,n=hyp(x,z)||1;d.look=p;
    if(S.mode==="gone"||!S.mode){d.mood.fear=.5;h.goTo(d,d.pos.x+x/n*20,d.pos.z+z/n*20,dt,1,S.t<8);return;}
    if(S.mode==="rush"&&d===S.first||S.mode==="rush"&&d===S.second&&S.t>1.6){d.mood.aggr=1;d.aggro=true;d.state="charge";h.hunt(d,dt);return;}
    // the ring, mostly behind him: closer the bolder they are, and wider for the one the light is on
    // (round him, never across: from where each stands a piece of the circle at a time)
    const k=d._pack,ca=Math.atan2(x,z),want=S.turn+(k-1.2)*.62-ca,a=ca+Math.max(-.5,Math.min(.5,Math.atan2(Math.sin(want),Math.cos(want)))),r=(S.mode==="rush"?9:27-18*Math.min(1,S.nerve))+(d._lit?7:0)+k*.8,tx=p.x+Math.sin(a)*r,tz=p.z+Math.cos(a)*r,off=hyp(tx-d.pos.x,tz-d.pos.z);
    d.mood.alert=1;d.mood.aggr=.25+.6*S.nerve;d.mood.fear=d._lit?.5:0;
    if(off>3.2)h.goTo(d,tx,tz,dt,1.4,off>9);else h.faceTo(d,p.x,p.z,dt);
    if((d._growl=(d._growl||2+k)-dt)<=0&&n<15){d._growl=3.5+2.5*H(k,S.t,7);h.say("growl",d);}
  }
  function tick(dt){
    const you=C.player,p=you.pos,v=S.px==null?0:hyp(p.x-S.px,p.z-S.pz)/Math.max(dt,.01);S.px=p.x;S.pz=p.z;S.v=(S.v||0)*.7+v*.3;const dark=(C.nightAmount||0)>.62;
    if(!S.mode){
      const ok=dark&&!you.driving&&!you.dead&&!you._aircraft&&!(g.wanted>0)&&(p.y||0)<60&&C.citySpawnDog&&S.night!==day()&&!peopled(p.x,p.z,55)&&!(C.playerIndoors&&C.playerIndoors());
      S.out=ok?S.out+dt:Math.max(0,S.out-dt*3);if(S.out>34+30*H(day(),7,9)){S.out=20;if(begin(p))S.out=0;}return;
    }
    S.t+=dt;const L=alive();
    if(S.mode==="gone"){for(const d of S.dogs)if(d&&!d.dead&&!d.tamed&&!d._gone&&S.t>6&&(hyp(d.pos.x-p.x,d.pos.z-p.z)>70&&(!C.leave||C.leave.unseen(d.pos))||S.t>60)&&C.cityRemoveDog)C.cityRemoveDog(d);if(!alive().length){S.mode="";S.dogs=[];}return;}
    if(L.length<2)return leave("too few");if(L.some(d=>d.hp<d.maxHp*.98))return leave("one of them is hurt");if(you.driving)return leave("a car");if(!dark)return leave("day");if(you.dead)return leave("he is dead");if(peopled(p.x,p.z,18))return leave("lamps");
    const B=beam();let lit=0;for(const d of L){d._lit=inBeam(B,d.pos,34);if(d._lit)lit++;}
    // they drift round to his back
    const yaw=C.cam?C.cam.yaw:0;S.turn+=Math.atan2(Math.sin(yaw-S.turn),Math.cos(yaw-S.turn))*Math.min(1,dt*.35);
    if(S.mode==="eyes"){
      S.nerve=F.packNerve(S.nerve,dt,{run:S.v>4.2,lit,still:S.v<.4});
      if(S.nerve>=1){const O=L.slice().sort((a,b)=>hyp(a.pos.x-p.x,a.pos.z-p.z)-hyp(b.pos.x-p.x,b.pos.z-p.z));S.first=O[0];S.second=O[1];S.mode="rush";S.t=0;S.rush++;}
      else if(S.t>240)leave("tired of it");return;
    }
    // some seconds of it, then they stand off again; after the second time they have had enough
    if(S.mode==="rush"&&S.t>8.5){letGo(S.first);letGo(S.second);S.first=S.second=null;S.mode="eyes";S.t=0;S.nerve=.4;if(S.rush>=2)leave("enough");}
  }
  // ---- the eyes: two points a head, where the light finds them, from twice as far as one sees the dog
  let P=null;const T=window.THREE,N=8;
  function eyes(){
    const L=S.mode?alive():[],B=L.length?beam():null;if(!B&&!P)return;
    if(!P){if(!T||!C.scene)return;const o=new T.BufferGeometry();o.setAttribute("position",new T.BufferAttribute(new Float32Array(N*3),3));o.setAttribute("color",new T.BufferAttribute(new Float32Array(N*3),3));P=new T.Points(o,new T.PointsMaterial({size:.085,sizeAttenuation:true,vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false}));P.frustumCulled=false;P.renderOrder=4;P.name="eyes in the dark";P.raycast=CBZ.noRay;C.scene.add(P);}
    let n=0;const q=P.geometry.attributes.position,c=P.geometry.attributes.color;
    if(B)for(const d of L){if(n+2>N||!inBeam(B,d.pos,58))continue;const h=d.faceH||0,fx=Math.cos(h),fz=Math.sin(h),hd=d.dims&&d.dims.headP||{x:.4,y:.6},x=d.pos.x+fx*(hd.x+.09),y=d.pos.y+hd.y+.04,z=d.pos.z+fz*(hd.x+.09),bx=B.ox-x,bz=B.oz-z,l=hyp(bx,bz)||1;if((fx*bx+fz*bz)/l<.4)continue;const k=1.5*(1-l/62);for(const s of [-1,1]){q.setXYZ(n,x-fz*s*.045,y,z+fx*s*.045);c.setXYZ(n,.55*k,.95*k,.6*k);n++;}}
    P.visible=n>0;if(!n)return;P.geometry.setDrawRange(0,n);q.needsUpdate=c.needsUpdate=true;
  }
  let acc=0;
  if(C.onUpdate)C.onUpdate(47.5,dt=>{
    if(!C.player||!C.player.pos||g.mode&&g.mode!=="city"||g.state&&g.state!=="playing")return;if(S.mode||P&&P.visible)eyes();if((acc+=Math.min(dt||0,.1))<.2)return;const t=acc;acc=0;tick(t);
  });
})(window.CBZ);
