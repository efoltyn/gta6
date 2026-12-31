/* A shift. Whoever has nothing at all can still carry something.

   At the pallets of every town that makes something stands somebody of the yard, and there is always more of it where it comes
   from: at the saw, at the barn, on the quay. Eight of them, from there to here, by hand or with a car, so much apiece, paid as
   each is set down. What one has carried stands on the pallets afterwards, and is sold there.
   In Iron Pass the rock has to come down first: a keg, carried to the face, set down, lit, and then one is somewhere else.
   Twice a day in one town; the third time there is nothing left to carry. Whoever has nothing is told of it; whoever has a little asks.

     F.shiftWage(good)      what one of them pays; pure
     F.shift                { on: the one you are at, start(i), step(dt) }
   Kept with the life: F.data.trade.shift { town: [day, how many] }                                                          */
(function(C){
  "use strict";
  const F=C&&C.frontier,L=C&&C.loads;if(!F||!F.crates||!F.place||!L)return;
  const G=F.GOODS,T=F.trade,g=C.game||{},hyp=Math.hypot,N=8,MINE=9,LOOSE=6,FACE=60,OF={15:["sawmill","the saw"],9:["mine","the face"],7:["oil","the pumps"],12:["port","the quay"],13:["barn","the barn"],3:["auction","the yard"],6:["surplus","the shed"],8:["prison","the gate"],4:["light","the boats"],10:["strip","the hives"],11:["stack","the heap"],1:["border","the still"],2:["lift","the dairy"],14:["gate","the store"]};
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.citySunHour?C.citySunHour():C.cityHour?C.cityHour():12,say=(p,t,s)=>!!(p&&!p.dead&&F.speak(p,t,s||4)),$=n=>"$"+Math.round(n).toLocaleString("en-US"),pay=n=>{if(C.city&&C.city.addCash)C.city.addCash(n);else g.cash=(g.cash||0)+n;if(C.sfx)C.sfx("coin");if(C.cityHudDirty)C.cityHudDirty();};
  // (what is dear is not carried by just anybody for much more: ten dollars, and a little of its worth)
  F.shiftWage=id=>Math.round((9+G[id].worth*.035)/1)|0;
  const W=F.shift={on:null},book=()=>{const B=T.book();return B.shift||(B.shift={});},times=i=>{const q=book()[i];return q&&q[0]===day()?q[1]:0;},hand=S=>{const p=S.post&&S.post.ped;return p&&!p.dead&&!p._gone&&!(p.ko>0)&&!p.rage?p:null;};
  /* where it comes from: some twenty steps from the pallets towards the work itself, on the first clear ground */
  const from=S=>{const D=F.layoutOf&&F.layoutOf(S.i),k=OF[S.i],q=D&&k&&D.def[k[0]],o=F.places[S.i],a0=q&&q.x!=null?Math.atan2(o[1]+q.x-S.x,o[2]+(q.z!=null?q.z:((q.z0||0)+(q.z1||0))/2)-S.z):S.ry+Math.PI;
    for(let k=0;k<44;k++){const a=a0+(k%2?1:-1)*Math.ceil(k/2)*.14,d=[21,18,25,15][(k>>2)%4],x=S.x+Math.sin(a)*d,z=S.z+Math.cos(a)*d;if(F.place.clear(x,z,1.3)&&(!F.coast||F.coast(x,z)>4)&&!onRoad(S.i,x,z))return{x,z,a};}return{x:S.x+Math.sin(a0)*18,z:S.z+Math.cos(a0)*18,a:a0};};
  const onRoad=(i,x,z)=>{const D=F.layoutOf(i);if(!D)return false;if(D.lots.some(l=>Math.abs(x-l.cx)<l.w/2+1.2&&Math.abs(z-l.cz)<l.d/2+1.2))return true;for(const s of D.lanes)for(let k=0;k+1<s.pts.length;k++){const [ax,az]=s.pts[k],dx=s.pts[k+1][0]-ax,dz=s.pts[k+1][1]-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));if(hyp(ax+dx*t-x,az+dz*t-z)<s.half+1.2)return true;}return false;};
  function lay(w,n){for(let k=0;k<n;k++){const c=Math.cos(w.A.a),s=Math.sin(w.A.a),u=(k%4-1.5)*.68,v=0,l=(k/4)|0,x=w.A.x+u*c+v*s,z=w.A.z-u*s+v*c,b=L.put(x,Math.max(0,F.height(x,z))+l*L.H,z,w.i===MINE?{how:"scrap",name:"a tub of ore",job:true,shift:w.i}:{how:G[w.id].how,tone:G[w.id].tone,name:G[w.id].one,job:true,shift:w.i},{rot:w.A.a});if(!b)break;w.n++;}}
  function start(i){
    const S=F.tradeAt[i];if(!S||W.on||times(i)>=2)return false;const w=W.on={i,S,id:S.id,A:from(S),n:0,done:0,got:0,wage:F.shiftWage(S.id),phase:"carry",t:0};book()[i]=[day(),times(i)+1];const m=hand(S);
    if(i===MINE){
      const p=C.player.pos,D=F.layoutOf(i),o=F.places[i],q=D&&D.def.mine;w.face=q?{x:o[1]+q.x,z:o[2]+q.z-7}:{x:w.A.x,z:w.A.z};w.phase="rock";w.keg=L.put(p.x,p.y||0,p.z,{how:"keg",name:"a keg for the face",charge:true,soft:true,job:true,shift:i});if(!w.keg){W.on=null;return false;}if(!L.carried())L.pickup(w.keg);
      say(m,"Put it down right up there and light it. Then run!",4);
    }else{lay(w,N);say(m,"Put them down here by the pallets.",3);}
    return true;
  }
  function end(){const w=W.on;W.on=null;for(const b of L.all().slice())if(b.goods&&b.goods.shift===w.i&&b!==L.carried()&&(!C.leave||!C.leave.unseen||C.leave.unseen({x:b.x,y:b.y,z:b.z})))L.gone(b);}
  function step(dt){
    const w=W.on,p=C.player&&C.player.pos;if(!w||!p)return;w.t+=dt;const S=w.S,m=hand(S),h=hour();
    if(hyp(p.x-S.x,p.z-S.z)>420||h>=21.2||h<5.5||C.player.dead){end();return;}
    if(w.phase==="rock"){
      const k=w.keg;if(k&&!k.dead){if(!k.goods.lit&&!k.carried&&!w.told&&hyp(k.x-w.face.x,k.z-w.face.z)<9){w.told=true;say(m,"Okay, light it and run!",3);}w.at={x:k.x,z:k.z};return;}
      const good=w.at&&hyp(w.at.x-w.face.x,w.at.z-w.face.z)<11;w.phase="carry";if(!good){say(m,"Not there! Are you crazy? You could've killed somebody! Go home!",5);end();return;}
      pay(FACE);w.got+=FACE;w.A={x:w.face.x,z:w.face.z,a:0};lay(w,LOOSE);say(m,"Nice! That broke loose "+LOOSE+" tubs of ore. Haul them down here and I'll pay you "+$(w.wage)+" each.",4);return;
    }
    let left=0;for(const b of L.all().slice()){if(!b.goods||b.goods.shift!==w.i||b.dead)continue;
      if(!b.car&&!b.carried&&!b.air&&hyp(b.x-S.x,b.z-S.z)<3.1){L.gone(b);w.done++;w.got+=w.wage;pay(w.wage);if(F.did)F.did(w.i,"carried");const B=T.book();B.made[w.i]=Math.min(23,(B.made[w.i]||0)+1);if(w.n-w.done===Math.ceil(w.n/2))say(m,"That's half of it. Keep going.",3.2);continue;}left++;}
    if(!left){say(m,w.done?"That's all of it. "+$(w.got)+".":"Where'd all the crates go?",5);W.on=null;}
  }
  Object.assign(W,{start,step,from,times});
  F.shiftAnew=()=>{if(W.on)end();W.on=null;W.ask=null;W.no={};};
  // what he says to somebody who can carry: { i, ped }
  W.ask=null;W.no={};const ear=(p,n)=>{const e=C.cityEar;if(e)n?e.take(p,n):e.drop(p);},hears=p=>{const e=C.cityEar&&C.cityEar.who();return !e||e===p;};
  const may=i=>!W.on&&!L.carried()&&hour()>=6&&hour()<19.5&&times(i)<2;
  function offer(i,m){const S=F.tradeAt[i],k=OF[i]?OF[i][1]:"over there";W.ask={i,ped:m};ear(m,24);say(m,i===MINE?"Take this keg up to the mine and light it. "+$(FACE)+".":"Eight of these, from "+k+" to here. "+$(F.shiftWage(S.id))+" each.",5);}
  function near(){const p=C.player.pos;for(const i in F.tradeAt||{}){const m=hand(F.tradeAt[i]);if(m&&hyp(m.pos.x-p.x,m.pos.z-p.z)<4.2)return{i:+i,m};}return null;}
  function asking(){
    if(W.ask){const m=W.ask.ped,p=C.player.pos;if(W.on||m.dead||m.rage||hyp(m.pos.x-p.x,m.pos.z-p.z)>7){ear(m,0);W.ask=null;}return;}
    if((g.cash||0)>=40||C.player.driving||(g.wanted|0)>0)return;const q=near();if(q&&may(q.i)&&W.no[q.i]!==day()&&hears(q.m))offer(q.i,q.m);
  }
  let wired=false,acc=0;
  const WORDS={id:"shift",kind:"shift",prio:11,list:(ctx,px,pz)=>{if(C.player.driving||W.on)return null;for(const i in F.tradeAt||{}){const S=F.tradeAt[i],m=hand(S);if(m&&hyp(m.pos.x-px,m.pos.z-pz)<4.5)return[{ped:m,S,x:m.pos.x,y:1.3,z:m.pos.z}];}return null;},reach:()=>4.8,dot:()=>-.35,name:()=>"",
    verbs:[
      {id:"shift-yes",slot:"e",prio:14,label:()=>"Accept",canShow:r=>!!W.ask&&W.ask.ped===r.ped,onSelect:r=>{W.ask=null;ear(r.ped,0);start(r.S.i);}},
      {id:"shift-no",slot:"q",prio:13,label:()=>"Reject",canShow:r=>!!W.ask&&W.ask.ped===r.ped,onSelect:r=>{W.ask=null;ear(r.ped,0);W.no[r.S.i]=day();say(r.ped,"Suit yourself.",2.2);}}]};
  // asked for work ("Ask", then "Work": goods.js): is there any use in asking; and his answer
  W.asks=()=>!W.ask&&!W.on&&!L.carried()&&hour()>=6&&hour()<19.5&&(g.cash||0)<400;
  W.want=(i,m)=>{if(times(i)>=2){say(m,"Nothing left today. Tomorrow.",3);return;}offer(+i,m);};
  C.onUpdate(41.866,dt=>{if((acc+=Math.min(dt||0,.1))<.2)return;const t=acc;acc=0;if(g.mode&&g.mode!=="city"||g.state&&g.state!=="playing"||!C.city||!C.city.arena)return;if(!wired&&C.interactions&&C.interactions.registerFixtures){wired=true;F.fixtures(WORDS);}asking();step(t);});
  W.words=WORDS;
})(window.CBZ);
