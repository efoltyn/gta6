/* The light on Vane Rock. (step 6)

   It has been out since the ninth of November thirty-one years ago, when Edmund Vane went
   out in a north-wester to see to it. The lens was sold; it stands in the window of SALT &
   PLEDGE on Lantern Key. A burner can be had at RIGGING & TOOL in Southport. The key to the
   lantern hangs in his room, where he hung it. She tells whoever comes to see her twice.

   Mended, it burns from dusk to dawn, every night from then on, whoever is there to see:
     near       two shafts of light going round, a patch of it running over the water
     far off    a point on the horizon that flares when the beam comes over you, every
                seven seconds, from Westhaven, from the Outer Isles, from Southport's quay
   It goes out if she dies by your hand, or is driven from the house. Nobody winds it then.

     P.lit()            does it burn (vane_will.js asks)
     F.vaneFlare(a, b)  how bright the lamp is seen, from the angle between beam and eye     */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const P=F.vane,D=P.D,g=C.game||{},TURN=.45;Object.assign(D,{ask:D.ask||0,parts:D.parts||{},light:D.light||false});
  const day=()=>C.dayCount?C.dayCount()|0:0,say=(p,t,s)=>{if(p&&!p.dead&&C.citySay)C.citySay(p,t,null,s||4);},note=(t,s)=>{if(C.city&&C.city.note)C.city.note(t,s||4);},save=()=>{try{F.save&&F.save();}catch(e){}},$=n=>"$"+Math.round(n).toLocaleString("en-US");
  const SELL={lens:{shop:"SALT & PLEDGE",town:5,cost:1800,name:"The lighthouse lens"},burner:{shop:"RIGGING & TOOL",town:12,cost:240,name:"A lamp burner"}};
  P.lit=()=>!!D.light&&(!D.gone||D.gone.why==="died"||!!D.mine&&D.gone.why!=="killed");
  P.ready=()=>!!(D.parts.lens&&D.parts.burner&&D.parts.key);
  // ---- what she says, one thing a visit
  P.topic=(D,d)=>{
    if(D.light)return D.saidLit?null:(D.saidLit=true,"I slept. Do you know how long it is since I slept? ... It goes over the ceiling. Every seven seconds.");
    if(D.ask===0){D.ask=1;return"You are looking at the tower. Everybody does. It has not burned since he went out to see to it.";}
    if(D.ask===1){D.ask=2;return"The lens went to Lantern Key, to SALT & PLEDGE. A burner one could get in Southport, at RIGGING & TOOL. The key hangs in his room. I have never asked anybody. I am asking you.";}
    if(P.ready())return"You have it? All of it? Then go up before I change my mind.";
    const w=[!D.parts.lens&&"the lens",!D.parts.burner&&"the burner",!D.parts.key&&"the key in his room"].filter(Boolean);return"Still "+w.join(" and ")+"? There is no hurry. There has not been for thirty-one years.";
  };

  // ---- the parts, and the lantern
  let S=null,at=null,wired=false,work=0,first=0;
  function build(){
    const L=P.life;S=L&&L.S;const b=S&&S.shells.house&&S.shells.house.building,h=b&&b._house;if(!h||!S.tower)return;const r=h.floors[1].rooms.find(r=>r.type==="edmund"),p=h.F.P(r.d0+2.1,r.t1-.35);at={key:{x:b.ox+p.x,y:h.floors[1].y,z:b.oz+p.z}};lamp();
  }
  const keeper=q=>{const T=F.towns&&F.towns[q.town],l=T&&T.shops&&T.shops.find(l=>l.building&&l.building.name===q.shop),v=l&&l.building.vendor;return v&&!v.dead?v:null;};
  function wire(){
    const I=C.interactions;if(wired||!I||!I.registerFixtures)return;wired=true;
    I.registerFixtures({id:"vane-light",kind:"vanelight",prio:9,
      list:(ctx,px,pz)=>{if(!at||D.light||D.ask<2)return null;const y=C.player.pos.y||0,o=[],T=S.tower;
        for(const k in SELL)if(!D.parts[k]){const v=keeper(SELL[k]);if(v&&Math.hypot(v.pos.x-px,v.pos.z-pz)<4.6)o.push({who:k,ped:v,x:v.pos.x,y:1.2,z:v.pos.z});}
        if(!D.parts.key&&Math.hypot(at.key.x-px,at.key.z-pz)<1.8&&Math.abs(at.key.y-y)<1.6)o.push({who:"key",x:at.key.x,y:at.key.y+1.6,z:at.key.z});
        if(y>T.top-1&&Math.hypot(T.x-px,T.z-pz)<4)o.push({who:"lamp",x:T.x,y:T.top+1.4,z:T.z});return o.length?o:null;},
      reach:()=>4.6,dot:()=>-.4,name:r=>r.who==="key"?"A key on a hook":r.who==="lamp"?"The lantern":SELL[r.who].name,
      verbs:[
        {id:"vane-buy",slot:"e",prio:12,label:r=>SELL[r.who].name+", "+$(SELL[r.who].cost),canShow:r=>!!SELL[r.who],onSelect:r=>{const q=SELL[r.who];if((g.cash||0)<q.cost){say(r.ped,"For that? No.");return;}if(C.city&&C.city.spend?!C.city.spend(q.cost):!((g.cash-=q.cost)>=0))return;D.parts[r.who]=true;save();say(r.ped,r.who==="lens"?"Thirty years it has stood there. Mind the edges. Whose light is it for?":"Paraffin mantle, old thread. I did not think anybody still asked for these.",4.5);}},
        {id:"vane-key",slot:"e",prio:11,label:()=>"Take the key",canShow:r=>r.who==="key",onSelect:()=>{D.parts.key=true;save();note("A key as long as a hand, still oiled.",3);}},
        {id:"vane-mend",slot:"e",prio:12,label:()=>P.ready()?"Set the lens and light it":"Locked, and nothing in it",canShow:r=>r.who==="lamp"&&!work,onSelect:()=>{if(!P.ready()){note(D.parts.key?"The lantern is empty: no lens, no burner.":"The lantern door is locked.",3);return;}work=.001;note("The lens goes home in its ring. A match.",3.4);}},
      ]});
  }
  P.mended=()=>{D.light=true;D.kind+=3;D.litOn=day();first=.001;save();if(C.city&&C.city.big)C.city.big("THE VANE LIGHT");note("It catches.",3);};

  // ---- what one sees
  F.vaneFlare=c=>{const q=Math.max(0,Math.abs(c));return .16+1.5*Math.pow(q,220)+.34*Math.pow(q,26);};
  let B=null;
  function lamp(){
    const T=window.THREE;if(!T||B)return;const t=S.tower,G=new T.Group(),mat=(o)=>new T.MeshBasicMaterial(Object.assign({color:0xffffff,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide},o));
    // a shaft: open cones one in another, brightest at the lamp, nothing at its end, so that it has no edge and no stop
    const shaft=(len,r0,r1,k)=>{const n=14,m=11,pos=[],col=[],idx=[];for(let j=0;j<=m;j++){const u=j/m,z=1.3+len*Math.pow(u,1.7),v=z/len,f=k*Math.pow(1-u,1.9)*Math.min(1,.25+u*9);for(let i=0;i<=n;i++){const a=i/n*6.2832,r=r0+(r1-r0)*v;pos.push(Math.cos(a)*r,Math.sin(a)*r,z);col.push(f,f*.93,f*.78);if(i<n&&j<m){const q=j*(n+1)+i;idx.push(q,q+n+1,q+1,q+1,q+n+1,q+n+2);}}}const h=new T.BufferGeometry();h.setAttribute("position",new T.Float32BufferAttribute(pos,3));h.setAttribute("color",new T.Float32BufferAttribute(col,3));h.setIndex(idx);return h;};
    const turn=new T.Group();turn.position.set(t.x,t.y,t.z);const m1=mat({vertexColors:true});
    for(const s of [0,Math.PI])for(const [l,a,b,k] of [[620,.32,15,.20],[560,.22,8.5,.20],[480,.12,4,.24]]){const q=new T.Mesh(shaft(l,a,b,k),m1);q.rotation.y=s;q.frustumCulled=false;q.renderOrder=6;turn.add(q);}
    // where it runs over the water: a long soft blade, from the rocks out
    const blade=(()=>{const pos=[],col=[],idx=[],n=10,m=6;for(let j=0;j<=n;j++){const u=j/n,z=26+430*Math.pow(u,1.4),w=2.5+z*.045,f=.30*Math.pow(1-u,1.5)*Math.min(1,u*6);for(let i=0;i<=m;i++){const x=(i/m*2-1),e=f*Math.pow(1-x*x,1.5);pos.push(x*w,0,z);col.push(e,e*.94,e*.8);if(i<m&&j<n){const q=j*(m+1)+i;idx.push(q,q+m+1,q+1,q+1,q+m+1,q+m+2);}}}const h=new T.BufferGeometry();h.setAttribute("position",new T.Float32BufferAttribute(pos,3));h.setAttribute("color",new T.Float32BufferAttribute(col,3));h.setIndex(idx);return h;})(),sea=new T.Group();sea.position.set(t.x,.16,t.z);const m2=mat({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4});for(const s of [0,Math.PI]){const q=new T.Mesh(blade,m2);q.rotation.y=s;q.frustumCulled=false;q.renderOrder=5;sea.add(q);}
    // the point: a soft disc that turns to the eye
    const N=64,px=new Uint8Array(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const d=Math.hypot(x-N/2+.5,y-N/2+.5)/(N/2),q=Math.max(0,1-d),v=Math.min(1,Math.pow(q,5)*2.4+Math.pow(q,1.8)*.22),k=(y*N+x)*4;px[k]=255*v;px[k+1]=246*v;px[k+2]=218*v;px[k+3]=255;}
    const tx=new T.DataTexture(px,N,N,T.RGBAFormat);tx.magFilter=tx.minFilter=T.LinearFilter;tx.needsUpdate=true;const m3=mat({map:tx}),dot=new T.Mesh(new T.PlaneGeometry(1,1),m3);dot.position.set(t.x,t.y,t.z);dot.frustumCulled=false;dot.renderOrder=7;
    const core=new T.Mesh(new T.CylinderGeometry(.34,.34,1.1,12),new T.MeshBasicMaterial({color:0xfff2cf,fog:false}));core.position.set(t.x,t.y-.1,t.z);
    G.add(turn,sea,dot,core);G.name="the Vane light";G.userData.dynamic=true;G.traverse(o=>{o.matrixAutoUpdate=true;o.userData.dynamic=true;});G.visible=false;S.A.root.add(G);B={G,turn,sea,dot,core,m1,m2,m3,a:0};S.light=B;
  }
  let t2=0;
  if(C.onUpdate)C.onUpdate(41.96,dt=>{
    if(g.mode&&g.mode!=="city"||!C.player)return;const p=C.player.pos;if((t2-=dt||0)<=0){t2=.5;if(!at&&P.life)build();wire();}if(!B)return;
    if(work>0){const T=S.tower;if(C.player.dead||Math.hypot(p.x-T.x,p.z-T.z)>4.5||(p.y||0)<T.top-1.5)work=0;else if((work+=dt)>5){work=0;P.mended();}}
    const n=C.nightAmount||0,k=P.lit()?Math.max(0,Math.min(1,(n-.12)/.3)):0,d=Math.hypot(p.x-S.tower.x,p.z-S.tower.z);
    // lit by day for the first time, it shows for a while all the same
    let on=k;if(first>0){first+=dt;const q=first;on=Math.max(k,q<14?1:0)*(q<.5?.3:q<.9?.04:q<1.5?.55:q<1.9?.12:Math.min(1,.4+(q-1.9)*.35));if(q>14)first=0;}
    const vis=on>.004&&d<5200;if(B.G.visible!==vis)B.G.visible=vis;if(!vis)return;
    B.a=(B.a+dt*TURN)%6.28318;B.turn.rotation.y=B.sea.rotation.y=B.a;const e=C.camera&&C.camera.position||p,x=e.x-S.tower.x,z=e.z-S.tower.z,y=e.y-S.tower.y,l=Math.hypot(x,y,z)||1,c=(Math.sin(B.a)*x+Math.cos(B.a)*z)/l,fl=F.vaneFlare(c);
    B.m1.color.setScalar(on*(l<900?1:Math.max(.25,1-(l-900)/2600)));B.m2.color.setScalar(on);B.sea.visible=l<1500;B.m3.color.setScalar(Math.min(1.6,fl)*on);const s=(2.6+l*.011)*(1+1.9*Math.min(1,fl));B.dot.scale.set(s,s,1);if(C.camera)B.dot.quaternion.copy(C.camera.quaternion);
  });
  // ---- they notice
  const TALK=["The Vane light is burning again. I stood in the street like a child.","My father set his nets by that light. I had never seen it."];const told={};let tt=0;
  if(C.onUpdate)C.onUpdate(41.961,dt=>{
    if((tt-=dt||0)>0)return;tt=1;if(!P.lit()||!C.player||day()-(D.litOn||0)>12)return;const p=C.player.pos;for(const i of [3,13]){const T=F.towns&&F.towns[i],q=F.places[i];if(!T||!T.shops||Math.abs(p.x-q[1])>420||Math.abs(p.z-q[2])>420)continue;for(const l of T.shops){const v=l.building&&l.building.vendor;if(v&&!v.dead&&v.pos&&!told[l.building.name]&&Math.hypot(v.pos.x-p.x,v.pos.z-p.z)<4.5){told[l.building.name]=1;say(v,TALK[Object.keys(told).length%2],4.5);return;}}}
  });
})(window.CBZ);
