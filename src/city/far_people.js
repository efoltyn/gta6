/* WHO STANDS DOWN THE STREET. The people of a place with a name, a job or a counter are whole bodies (city/peds.js), and a body
   is drawn to fifty-two metres on a phone, sixty-six at the next setting. Past that nobody was there, and he who walked
   straight at one saw nobody at sixty either: a phone does not fade a body in, so it waited until he looked away. In Gang
   City the crowd fills the street behind them. A town in Frontier has thirty people and no crowd.

   So whoever is too far for his body is drawn as the crowd is: the same human from the same bake (entities/crowdgpu.js), in
   the colours he has on, walking as he walks, until he is six pixels tall. One layer for all of them, which past forty-four
   metres is one draw of two triangles each. Whoever stands here may get his body in plain view (peds.js 95.5), and gives it back
   at the band's edge though you watch him: what is drawn of him here thins out over his body, and has come in over it before
   that goes (entities/crowdgpu.js, NOBODY CHANGES FORM AT ONCE). At the far end he comes and goes in the same way.

   GANG CITY HAS ITS CROWD, and still: whoever has been put somewhere to stand there (the people with flowers before the White House, a man
   who waits for him at a door, the guards of a rich man) was never seen by him who walked straight at them on a phone. So there it is
   these alone (p._stands), and nobody else's rule is touched by it: reach() says 0.

     CBZ.farPeople.has(p)     he was drawn here in the last frame
     CBZ.farPeople.ready(p)   ...and where he really is: his body may take over in plain view (peds.js 95.5)
     CBZ.farPeople.take(p)    peds.js wants to let his body go: true when he stands here whole
     CBZ.farPeople.reach()    metres to where a person is six pixels tall; 0 where this is not on (peds.js pedDrawBand().far)
     His hat and a long gun change his outline, so they are on him out there too, in the same draw (crowdgpu.js outline()): on
     his back while he is calm (slung.js hangs it there on the body as well), in his hands when he has drawn it.
     CBZ.farPeople.stats() */
(function(){
  "use strict";
  const C=window.CBZ;if(!C||!C.crowdGPU||!C.onAlways)return;const OWN=!C.FRONTIER;                          // (only those who stand somewhere)
  const g=C.game||(C.game={}),TAU=Math.PI*2,CAP=C.deviceClass==="phone"?120:220,_xz={x:0,z:0},wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
  let L=null,ok=false,walkR=0,runR=0,idleR=.25,R=0,Rt=0,stamp=0,shown=0,cut=0,odd=false,seq=0,_hasStands=false,_standsAge=15,_standsLen=-1;const want=[],EDGE=24;
  // six pixels of the screen he holds (a man of a metre seventy-five), never past the haze
  function reach(){
    if(!ok||g.mode!=="city")return 0;
    const t=C.now||0;if(R&&Math.abs(t-Rt)<500)return R;Rt=t;
    const cam=C.camera,V=C.sight&&C.sight(),k=(window.innerHeight||800)/(2*Math.tan((cam&&cam.fov||60)*Math.PI/360));
    R=Math.max(0,Math.min(1.75*k/6,V?V.far*.94:300,300));if(V&&V.airborne&&!V.onHill)R=V.y<R?Math.sqrt(R*R-V.y*V.y):0;      /* (low over a street they are there too: it is the way through the air that counts) */const B=C.pedVis?C.pedVis():C.pedLOD&&C.pedLOD.vis||60;if(R<B+16)R=0;return R;
  }
  const hexOf=m=>{const q=m&&m.material,c=q&&!Array.isArray(q)&&!q.map&&q.color;return c&&c.getHex?c.getHex():null;};
  // what he has on, in the crowd's words: his outfit's record, else what he was made with; a coat over the shirt
  function lookOf(p){
    const ch=p.char,D=p._rigRel,fit=ch?ch._fitOn||null:D&&(D.fields&&D.fields._fitOn||D.fit)||null;
    if(p._farLook!=null&&(!ch||p._farFit===fit))return p._farLook;
    const o=ch&&ch.look||D&&D.look||{},c=fit&&fit.colors||{},rec=fit&&(fit.rec||fit)||null,co=rec&&rec.composite||null;let shirt=null;
    if(ch){if(ch._jacketMesh&&ch._jacketMesh.visible)shirt=hexOf(ch._jacketMesh);if(shirt==null&&rec&&rec.id&&C.cityPaintedBodyHex)try{shirt=C.cityPaintedBodyHex(rec,ch);}catch(e){}}
    if(shirt==null)shirt=c.torso!=null?c.torso:co&&co.shirt!=null?co.shirt:o.torso;
    const skin=o.skin!=null?o.skin:p.skin,arms=c.arms!=null?c.arms:shirt;
    p._farFit=fit;p._farSize=ch&&ch.profile&&o.age!=null&&o.age<18&&ch.hipY>0?Math.max(.42,Math.min(1,ch.hipY/.95)):p._farSize||(o.age!=null&&o.age<18?.45+.55*Math.min(1,o.age/18):1);
    return p._farLook=C.crowdGPU.look({build:o.build==="f"?"f":"m",skin,shirt,pants:c.legs!=null?c.legs:co&&co.legs!=null?co.legs:o.legs,
      hair:/^(bald|shaved)$/i.test(o.hairStyle||"")?skin:o.hair,hairStyle:ch&&C.charHairStyle&&C.charHairStyle(ch)||o.hairStyle,heritage:o.heritage,shoes:c.shoes!=null?c.shoes:o.shoes,sleeve:c.forearms!=null?c.forearms:o.shortSleeve&&!fit?skin:arms});
  }
  // what changes his outline: his hat (off his head, his outfit's record or what he was made with), and a long gun, on his back or in his hands
  const BRIM=/campaign|cowboy|fedora|trilby|sun|bucket|firehat|boonie|straw|safari/i;
  function gearOf(p){
    const ch=p.char,D=p._rigRel,fit=p._farFit;
    if(p._farHat===undefined||ch&&p._farHatOf!==fit){
      p._farHatOf=fit;const o=ch&&ch.look||D&&D.look||{},rec=fit&&(fit.rec||fit)||null,W=ch&&ch._hw&&ch._hw.layers;let kind=null,col=null;
      if(W)for(const k in W)if(W[k]&&W[k].kind){kind=String(W[k].kind)+":"+(W[k].variant||"");col=W[k].color;}
      if(!kind&&!W&&rec&&(rec.hat||rec.cap)){kind=rec.hat||"cap";col=rec.capColor!=null?rec.capColor:rec.hatHex;}
      if(!kind&&!W&&o.cap!=null){kind=o.capKind||"cap";col=o.cap;}
      p._farHat=kind?C.crowdGPU.gearCode(BRIM.test(kind)?{brim:1,hat:typeof col==="number"?col:0x3a3128}:{cap:1,hat:typeof col==="number"?col:0x3a3128}):0;
    }
    let code=p._farHat;const w=p.armed&&(p.weapon||p._beltGun);
    if(w){if(p._farGunOf!==w){p._farGunOf=w;p._farLong=!!(C.holds&&C.holds.classOf&&C.weaponIdFromName&&C.holds.classOf(C.weaponIdFromName(w))==="long");}
      if(p._farLong&&!p._gunHidden)code+=p._weaponProp&&p._weaponProp.visible?128:64;}
    return code;
  }
  // (_asRow and dead: a bomb took him where nobody could see him fall. He has no body, and lies there as one of these: peds.js dieAsRow)
  const fell=p=>p._asRow===true&&p.dead===true;
  function eligible(p){return p&&fell(p)||p&&(!OWN||p._stands)&&p.pos&&!p.dead&&!p.isPlayer&&!p.inCar&&!p._parked&&!p.culled&&!(p.enterT>0)&&!p._npcAttached&&!((p._occupyY||0)>2.5)&&!(p._streetRow>=0);}
  // (minted while one plays, he waits till nobody can see him begin: peds.js asks that for the roster, and here for the records)
  function born(p,x,z,far){
    if(!p._spawnHidden)return true;if(!p._dormant)return false;const t=C.now||0;if(t-(p._farTry||-1e9)<300)return false;p._farTry=t;
    if(C.npcTransitionSafe&&!C.npcTransitionSafe(x,z,{minDistance:0,maxDistance:far+4,y:(p.pos.y||0)+1.05,occlusion:true}))return false;p._spawnHidden=false;return true;
  }
  const has=p=>!!p&&p._farN===stamp&&stamp>0&&shown>0;
  // peds.js, 95.5: whoever may be seen now is. 96: the bodies are drawn. Between them: who is left over
  C.onAlways(95.55,dt=>{
    const CG=C.crowdGPU,cam=C.camera;
    if(g.mode!=="city"||!C.cityPeds||!cam){if(L&&shown){L.clear();shown=0;}ok=false;_hasStands=false;_standsAge=15;_standsLen=-1;return;}
    if(OWN){
      const P0=C.cityPeds;
      if(_hasStands||P0.length!==_standsLen||++_standsAge>=15){
        _standsAge=0;_standsLen=P0.length;_hasStands=false;
        for(let i=0;i<P0.length;i++){const p=P0[i];if(p&&p._stands&&!p.dead){_hasStands=true;break;}}
      }
      if(!_hasStands){if(shown){L.clear();shown=0;}return;}
    }
    if(!L){
      if(CG.ok&&!CG.ok())return;L=CG.layer({name:"far people",cap:CAP*3,parent:C.scene,maxDraw:320,kit:true});if(!L)return;
      const w=CG.clip("walk"),r=CG.clip("run"),i=CG.clip("idle");walkR=(w&&w.radPerM||4.4)/TAU;runR=(r&&r.radPerM||2.3)/TAU;idleR=1/(i&&i.period||4);
    }
    ok=true;const far=reach();if(!far){if(shown){L.clear();shown=0;}return;}
    const ex=cam.position.x,ez=cam.position.z,far2=far*far,P=C.cityPeds,S=C.cityDormantPeds||[];let n=0;
    // (cut on every other beat of the crowd's, five times a second; the card carries him between. And at once when somebody's body came or went,
    //  which is all that is asked in the frames between: a person is a big thing to read)
    if(CG.beat&&(!CG.beat()||(odd=!odd))){let turn=false;for(let i=0;i<P.length&&!turn;i++){const p=P[i],q=p.group;if(!q)continue;if(q.visible!==false){const w=takes(p);turn=shown>0&&(p._farN===stamp)!==w&&(w?eligible(p):true);}else if(p._farN!==stamp&&p._farBody===stamp)turn=true;if(q.visible!==false)p._farBody=stamp;}if(!turn)return;}
    const off2=(far+EDGE)*(far+EDGE);let real=0;
    // (body: he is drawn himself, and stands here only for as long as he goes out of it; past the end he is noted as elsewhere, and comes in softly)
    const see=(p,x,z,body)=>{const dx=x-ex,dz=z-ez,d2=dx*dx+dz*dz;if(d2>off2||n>=CAP*3||!eligible(p))return;const out=body||d2>far2;if(out?false:real>=CAP||!born(p,x,z,far))return;if(!out)real++;p._farOut=out;want[n++]=p;};
    for(let i=0;i<P.length;i++){const p=P[i];if(!p.group)continue;if(p.group.visible===false)see(p,p.pos.x,p.pos.z,false);else{p._farBody=stamp+1;see(p,p.pos.x,p.pos.z,!takes(p));}}
    for(let i=0;i<S.length;i++){const p=S[i];if(p){C.cityPersonXZ?C.cityPersonXZ(p,_xz):(_xz.x=p.pos.x,_xz.z=p.pos.z);see(p,_xz.x,_xz.z,false);if(p._spawnHidden)born(p,_xz.x,_xz.z,far);}}
    if(C.cityFellUnseen)for(const p of C.cityFellUnseen)see(p,p.pos.x,p.pos.z,false);
    const now=CG.now?CG.now():0,t=C.now||0,st=stamp+1;L.begin();
    for(let i=0;i<n;i++){
      const p=want[i];let x=p.pos.x,z=p.pos.z,y=p.pos.y||0;if(p._dormant&&C.cityPersonXZ){C.cityPersonXZ(p,_xz);if((x!==_xz.x||z!==_xz.z||p._farWalked)&&C.cityGroundHeightAt){p._farWalked=true;y=C.cityGroundHeightAt(_xz.x,_xz.z);}x=_xz.x;z=_xz.z;}else p._farWalked=false;
      let f=p._farAt;const h=p.group&&p.group.rotation?p.group.rotation.y:0;
      if(!f)f=p._farAt={x,y,z,h,vx:0,vz:0,ex:0,ez:0,sx:x,sz:z,ph:(i*.37)%1,t:0,m:0};
      let d=(t-f.t)/1000;if(!(d>0&&d<.6)||Math.hypot(f.x-x,f.z-z)>16||p._farN!==stamp){f.x=x;f.y=y;f.z=z;f.h=h;f.vx=f.vz=f.ex=f.ez=0;d=0;f.sx=x;f.sz=z;}
      // (stepped one frame in eight out there, a stride at a time: he is where the card has carried him, and on his way to where he is)
      f.x+=f.vx*d;f.z+=f.vz*d;f.y+=(y-f.y)*Math.min(1,d*5);
      // his own pace, evened out over the strides; and what he is behind by, made up on the way
      if(d>0){const q=Math.min(1,d*2.2);f.ex+=((x-f.sx)/d-f.ex)*q;f.ez+=((z-f.sz)/d-f.ez)*q;f.sx=x;f.sz=z;}
      const e=Math.hypot(f.ex,f.ez),gap=Math.hypot(x-f.x,z-f.z),vm=gap>2?3.4:Math.max(e*1.5+.25,gap>.5?1.3:0);let vx=f.ex+(x-f.x)*1.8,vz=f.ez+(z-f.z)*1.8,sp=Math.hypot(vx,vz);if(sp>vm){vx*=vm/sp;vz*=vm/sp;sp=vm;}
      f.m=sp>(f.m?.18:.4)?sp>2.4?2:1:0;if(!f.m){const q=Math.min(1,d*4);f.x+=(x-f.x)*q;f.z+=(z-f.z)*q;vx=vz=0;}f.vx=vx;f.vz=vz;f.t=t;
      f.h+=wrap((f.m?Math.atan2(vx,vz):p._dormant&&p._farWalked?f.h:h)-f.h)*Math.min(1,d*7);
      const lk=lookOf(p),w=f.m===1&&CG.walkOf?CG.walkOf(lk,p.char&&p.char._ws):null;
      const rate=f.m?sp*(f.m===2?runR:w?w.radPerM/TAU:walkR):idleR;f.ph=(f.ph+rate*d)%1;
      const sit=!f.m&&(p._propSeat||p.char&&p.char.sitting),lie=p._propBed||p._propLie||p.ko>0||fell(p);
      L.add(f.x,f.y,f.z,f.h,lk,lie?"down":sit?"sit":f.m===2?"run":f.m?w?w.index:"walk":"idle",f.ph-now*rate,rate,p._farSize||1,vx,vz,gearOf(p),0,p._farKey||(p._farKey=++seq),p._farOut?2:1);if(p._farOut)continue;if(p._farN!==stamp)p._farFrom=t;p._farN=st;
    }
    stamp=st;shown=real;cut++;L.commit(null);
    for(let i=n;i<want.length;i++)want[i]=null;
  });
  // may his body take over: is he drawn where he is? (woken out of a wall he stood ten metres off; from close by it is not waited for)
  function ready(p){
    if(!has(p))return false;const f=p._farAt,t=((C.now||0)-f.t)/1000,x=f.x+f.vx*t-p.pos.x,z=f.z+f.vz*t-p.pos.z,c=C.camera.position;
    return x*x+z*z<.36||(p.pos.x-c.x)**2+(p.pos.z-c.z)**2<900;
  }
  // his body may go when what is drawn of him here has come in over it
  function take(p){if(!ok)return true;p._farTake=C.now||0;return has(p)&&(C.now||0)-p._farFrom>520;}
  function takes(p){return p._farTake>0&&(C.now||0)-p._farTake<600;}
  C.farPeople={has,ready,take,stands:reach,reach:()=>OWN?0:reach(),lookOf,stats:()=>({reach:Math.round(reach()),people:shown,cuts:cut,drawn:L?L.drawn.slice():null})};
})();
