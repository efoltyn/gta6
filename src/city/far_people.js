/* WHO FELL WHERE NOBODY SAW HIM. A bomb on a city takes hundreds at once who had no body, and three hundred whole ones built inside a
   minute to lie down in is a phone's tab put away for its memory: so peds.js dieAsRow counts and mourns them, and they lie here, one
   draw for all of them (entities/crowdgpu.js), in what they had on. Nobody who lives is drawn here. This file used to stand in for
   the living past fifty metres as well, two triangles a man: they are whole bodies as far as they can be seen now (peds.js).

     CBZ.farPeople.lookOf(p)   what he has on, in the crowd's words; peds.js asks before his body goes
     CBZ.farPeople.stats() */
(function(){
  "use strict";
  const C=window.CBZ;if(!C||!C.crowdGPU||!C.onAlways)return;
  const g=C.game||(C.game={}),CAP=160;let L=null,drawn=-1,last=null,t=0,ex=0,ez=0;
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
  C.onAlways(95.55,dt=>{
    const F=C.cityFellUnseen,cam=C.camera,on=g.mode==="city"&&!!F&&F.length>0&&!!cam;
    if(!on){if(L&&drawn>0)L.clear();drawn=0;last=null;return;}
    if((t-=dt)>0&&last===F[F.length-1]&&Math.hypot(cam.position.x-ex,cam.position.z-ez)<6)return;t=1;last=F[F.length-1];ex=cam.position.x;ez=cam.position.z;
    if(!L){const G=C.crowdGPU;if(G.ok&&!G.ok())return;L=G.layer({name:"the fallen",cap:CAP,parent:C.scene,maxDraw:CAP});if(!L)return;}
    const far=(C.sight?C.sight().far:300)+20;drawn=0;L.begin();
    for(let i=0;i<F.length&&drawn<CAP;i++){const p=F[i],x=p.pos.x,z=p.pos.z;if(Math.hypot(x-ex,z-ez)>far)continue;drawn++;
      L.add(x,p.pos.y||0,z,p._fellH==null?(p._fellH=(x*7.3+z*3.1)%6.28):p._fellH,lookOf(p),"down",0,0,p._farSize||1);}
    L.commit(null);
  });
  C.farPeople={lookOf,stats:()=>({people:drawn})};
})();
