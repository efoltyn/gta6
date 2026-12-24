/* A helicopter into the yard.

   Somebody outside flies for money. He is rung from the phones in the yard and paid at once; he comes
   in over the south wall from the open country, puts down where there is room and waits a minute with the
   rotor turning. The prison sees him come: the siren, the doors, and whoever is up a tower shoots at the
   machine. Whoever boards is flown out, over the wall and into the country (jail.js takes the machine along),
   and set down in open ground beside the highway. After that it is his.

   The prison lies under a mountain of four hundred metres. So he comes and goes where the land is low: every way in is
   looked at along its whole length (F.height), the lowest is taken, and it is flown forty-five metres up. He is over the
   wall a quarter of a minute after the call and down before half a minute is gone.

   The flight is city/playeraircraft.js: airFerry brings it, airFlyTo takes him out.
     F.jailHeli.call()        rings (true: he comes)      .state()   null | "coming" | "waits" | "out" | "leaves" */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const g=C.game,PRICE=15000,PHONE={x:12.15,z:17.9},WAIT=60,ROOM=6.5,FAR=600,UP=45;
  let V=null,acc=0,busy=0;const H=()=>C.jailHost,craftOf=()=>C.player&&C.player._aircraft;
  // where in the yard a rotor has room: no wall, bench or mast within six metres, the nearest to the phones
  function spot(){
    const L=(C.colliders||[]).filter(c=>c._prison&&c.maxX>-40&&c.minX<40&&c.maxZ>-14&&c.minZ<58);let best=null,bd=1e9;
    for(let x=-22;x<=22;x+=2)for(let z=0;z<=45;z+=2){const d=Math.hypot(x-PHONE.x,z-PHONE.z);if(d<9||d>=bd||L.some(c=>c.minX<x+ROOM&&c.maxX>x-ROOM&&c.minZ<z+ROOM&&c.maxZ>z-ROOM))continue;bd=d;best={x,y:0,z};}
    return best;
  }
  function call(){
    if(V||busy>0||!H()||!H().on||(g.cash||0)<PRICE||!C.airFerry||!C.airParkFlyable)return false;busy=1.5;
    const to=spot();if(!to)return false;const w=way(to);
    const c=C.airParkFlyable({x:w.x,y:0,z:w.z,heading:Math.PI,variant:"vip",name:"Helicopter"});if(!c)return false;
    if(C.airEnsurePilot){C.airEnsurePilot(c);const p=c.group.userData.pilot;if(p)p.visible=true;}
    const f=C.airFerry({craft:c,to,air:{x:w.x,z:w.z},low:w.up,onLanded:()=>{if(V){V.is="waits";V.t=0;}},onFail:()=>{if(V&&V.is==="coming")over(true);}});
    if(!f){C.airUnpark(c);return false;}
    g.cash-=PRICE;if(C.cityHudDirty)C.cityHudDirty();V={is:"coming",c,f,to,w,t:0,rung:false,shot:0};if(C.sfx)C.sfx("key");return true;
  }
  function over(gone){const v=V;V=null;sound(null);if(v&&gone&&v.c&&craftOf()!==v.c&&!v.c.destroyed)C.airUnpark(v.c);}
  // it is seen from the wall on. The doors shut and the men are driven in; the officers look up, and he is let alone till he is aboard
  function seen(){
    if(V.rung)return;V.rung=true;if(C.lockdown&&C.lockdown.begin)try{C.lockdown.begin("escape",{hunt:false});}catch(e){}
  }
  function fire(dt){
    if((V.shot-=dt)>0)return;V.shot=.8;const p=V.c.pos,T=C.towerWatch&&C.towerWatch.shooter&&C.towerWatch.shooter(p.x,p.z),q=T&&T.group&&T.group.position;if(!q)return;
    if(C.tracer)try{C.tracer({x:q.x,y:q.y+1.5,z:q.z},{x:p.x,y:p.y+1,z:p.z});}catch(e){}if(C.sfx)try{C.sfx("shoot_carbine",{dist:Math.hypot(q.x-C.player.pos.x,q.z-C.player.pos.z),ghost:true});}catch(e){}
    C.airCraftDamage(V.c,2.2,q.x,q.z);
  }
  // the highest ground on the way from a to b, thirty metres to each side as well (the country's own numbers)
  function top(a,b){const dx=b.x-a.x,dz=b.z-a.z,L=Math.hypot(dx,dz)||1,n=Math.ceil(L/20);let h=0;for(let i=0;i<=n;i++)for(const s of [-30,0,30])h=Math.max(h,F.height(a.x+dx*i/n-dz/L*s,a.z+dz*i/n+dx/L*s));return h;}
  const height=h=>Math.max(UP,h+24);
  // where he comes from: { x, z } and how high he flies, in the jail's numbers
  function way(to){const J=F.jailAt(),b={x:J.x+to.x,z:J.z+to.z};let best=null;for(let k=0;k<32;k++){const a=k/32*Math.PI*2,q={x:b.x+Math.sin(a)*FAR,z:b.z+Math.cos(a)*FAR},h=top(q,b);if(!best||h<best.h-1)best={x:q.x-J.x,z:q.z-J.z,h};}best.up=height(best.h);return best;}
  // where he sets him down: level, open, away from streets and houses, and the way there low. In the numbers that hold now
  function field(){
    const J=F.jailAt(),on=H().on,p=V?V.to:{x:0,z:22},a={x:J.x+p.x,z:J.z+p.z};let best=null;
    for(let k=0;k<32;k++)for(let d=420;d<=900;d+=60){const w=k/32*Math.PI*2,x=a.x+Math.sin(w)*d,z=a.z+Math.cos(w)*d;if(F.clearance&&F.clearance(x,z)<34||F.coast&&F.coast(x,z)<60)continue;
      const h=[[0,0],[9,0],[-9,0],[0,9],[0,-9]].map(q=>F.height(x+q[0],z+q[1])),lo=Math.min(...h),hi=Math.max(...h);if(hi-lo>1.6)continue;const t=top(a,{x,z}),c=t*3+d*.1+(hi-lo)*20;if(!best||c<best.c)best={x,z,y:h[0],c,t};}
    if(!best)best={x:a.x,z:J.z+240,y:0,t:0};return{x:best.x-(on?J.x:0),z:best.z-(on?J.z:0),y:best.y,up:height(best.t)};
  }
  /* WHAT ONE HEARS OF IT. Nothing in the game had a rotor's sound: a loop of air chopped eleven times a second (two blades),
     the slap on top of it, quieter and duller the farther it is. */
  let S=null;
  function sound(c){
    const X=C.getAudioCtx&&C.getAudioCtx(),bus=C.audioLoopBus&&C.audioLoopBus();if(!X||!bus){return;}
    if(!c){if(S){const q=S;S=null;try{q.gain.gain.setTargetAtTime(0,X.currentTime,.3);q.src.stop(X.currentTime+1.5);}catch(e){}}return;}
    if(!S)try{
      const n=Math.floor(X.sampleRate*8/11),b=X.createBuffer(1,n,X.sampleRate),d=b.getChannelData(0);let seed=77,lo=0;
      for(let i=0;i<n;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const w=seed/2147483648-1,p=(i/n*8)%1,chop=Math.exp(-p*7);lo+=(w-lo)*.18;d[i]=lo*(.35+1.5*chop)+Math.sin(p*38)*Math.exp(-p*16)*.5;}
      const src=X.createBufferSource(),f=X.createBiquadFilter(),gain=X.createGain();src.buffer=b;src.loop=true;f.type="lowpass";gain.gain.value=0;src.connect(f);f.connect(gain);gain.connect(bus);src.start();S={src,f,gain};
    }catch(e){return;}
    const p=C.camera?C.camera.position:C.player.pos,d=Math.hypot(c.pos.x-p.x,c.pos.y-p.y,c.pos.z-p.z),t=X.currentTime,r=Math.max(0,Math.min(1.15,(c.rotorRate||0)/28));
    S.gain.gain.setTargetAtTime(r<.05?0:.55*Math.min(1,28/(28+d*.28)),t,.15);S.f.frequency.setTargetAtTime(500+5200/(1+d/70),t,.2);S.src.playbackRate.setTargetAtTime(Math.max(.2,r),t,.2);
  }
  function tick(dt){
    if(busy>0)busy-=dt;if(!V)return;const c=V.c,me=craftOf()===c;V.t+=dt;
    if(c.destroyed){over(false);return;}
    if(!H().on&&!me&&V.is!=="out"){over(true);return;}
    const near=Math.abs(c.pos.x)<150&&Math.abs(c.pos.z)<150;
    if(H().on&&near){seen();if(V.is!=="coming"||V.t>1)fire(dt);}
    if(V.is==="waits"){
      c.rotorRate=Math.max(c.rotorRate||0,24);
      if(me){if((V.in=(V.in||0)+dt)>1){if(C.prisonOffense)C.prisonOffense("escape",{});const to=field();V.is="out";V.fly=C.airFlyTo({low:to.up,to:{x:to.x,y:to.y,z:to.z},onLanded:()=>over(false),onFail:()=>over(false)});if(!V.fly)over(false);}}
      else{V.in=0;if(V.t>WAIT){V.is="leaves";const f=C.airFerry({craft:c,low:V.w.up,to:{x:V.w.x,z:V.w.z},onLanded:()=>over(true),onFail:()=>over(true)});if(!f)over(true);}}
    }
  }
  C.jailHeliCall=()=>call();C.jailHeliBoard=()=>!!(V&&V.is==="waits"&&C.airBoard(V.c));
  C.onUpdate(40.65,dt=>{
    if(!V&&!(H()&&H().on))return;tick(dt);sound(V?V.c:null);if(!H().on||g.state!=="playing"||!C.prisonPrompt)return;const p=C.player.pos;if(C.player.dead||C.player.driving)return;
    if(!V&&(g.cash||0)>=PRICE){const d=(p.x-PHONE.x)**2+(p.z-PHONE.z)**2;if(d<4&&p.y<1.5)C.prisonPrompt("jail-heli","@jailHeliCall","Call pilot $"+PRICE.toLocaleString("en-US"),{at:{x:PHONE.x,y:1.12,z:17.35},key:"q",bind:true,d2:d+.01,noReach:true});}
    if(V&&V.is==="waits"){const c=V.c,d=Math.hypot(c.pos.x-p.x,c.pos.z-p.z);if(d<5)C.prisonPrompt("jail-heli-in","@jailHeliBoard","Board",{at:{x:c.pos.x,y:c.pos.y+.4,z:c.pos.z},key:"f",bind:true,d2:Math.max(.01,(d-2)**2),noReach:true});}
  });
  if(C.onPrisonDown)C.onPrisonDown(()=>{if(V&&craftOf()!==V.c&&V.is!=="out")over(true);});
  F.jailHeli={call,state:()=>V?V.is:null,spot,field,way};
})(window.CBZ);
