/* The jail of the jail game, standing in Red Bluff.

   Everything in there (src/world/*, src/systems/prison*) is written in the jail's own
   numbers, round its own origin, and that origin is a highway in this country. So the
   jail does not move: THE COUNTRY DOES. For as long as he is behind the wall the whole
   Frontier hangs in the scene shifted by where Red Bluff's prison stands (F.jailAt), the
   hills over the wall are the hills of Red Bluff, and the jail game runs as it always
   ran, line for line. When he is outside the wall the country goes back to its place and
   he with it, between two pictures: the same wall behind him, the same ground under him.
   No card, no menu, no loading.

     C.jailHost.on          he is inside, and the jail game is running
     C.jailHost.takes()     whoever is sentenced in this world comes here (city/wanted.js)
     C.jailHost.enter()     steps: the jail is built, the country round it, he is in his cell.
                            Run behind the black cut (city/wanted.js CBZ.blackCut)
     C.jailHost.out(how)    through the wall, whichever way (interactions.js, the wall itself)
     C.jailHost.release(why) served, or bail: out of the port in his own clothes, with his things
     C.jailHost.lost(why)   dead or transferred: no card, he wakes in his cell and it costs him time
     C.jailHost.leave()     whatever else ends it (the menu): the country in its place

   When he is far enough off, what the jail held on the graphics card is given back.        */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!window.THREE)return;
  const THREE=window.THREE,g=C.game,WIRE=(C.WORLD&&C.WORLD.wings)||{x0:-124,x1:124,z0:-116,z1:128};
  const FRONT={x:0,z:WIRE.z1+14},PAST=14,DOWN=.05;                     // (where one stands when the port has let one out; how far past the wall is out; the jail's floor lies five centimetres on the land)
  const S={busy:false,lost:false,view:null,hid:[],free:null,keep:null};
  const root=()=>C.prisonRoot,arena=()=>C.city&&C.city.arena,site=()=>(F.prisons||[]).find(J=>J.A===arena())||null;
  F.jailAt=()=>{const J=site();return J?J.o:null;};
  const H=C.jailHost={on:false,busy:()=>S.busy};

  // ---- the two places, one of them always where it belongs
  function place(o,x,y,z){o.position.set(x,y,z);o.updateMatrix();o.matrixWorld.copy(o.matrix);o.matrixWorldNeedsUpdate=false;for(const c of o.children)c.updateMatrixWorld(true);}
  function country(at){                                                 // at: the jail's origin in this country, or null: the country where it was
    const A=arena();if(!A)return;const v=C.worldShift.value;v.set(at?-at.x:0,at?-DOWN:0,at?-at.z:0);place(A.root,v.x,v.y,v.z);A.root.visible=true;
  }
  // The jail seen from the country: hidden for the game (its walls, prisonRoot.visible), drawn through a second group that shows the same children
  function show(on){
    const R=root(),J=site();if(!R)return;
    if(!S.view){S.view=new THREE.Group();S.view.name="jail from the country";S.view.userData.dynamic=true;S.view.matrixAutoUpdate=false;S.view.children=R.children;S.view.visible=false;C.scene.add(S.view);}
    if(J)J.shell.visible=!on&&!H.on;S.view.visible=on;if(C.prisonField)C.prisonField.visible=!on;          // (its own field is for the jail that stands in no country)
  }
  // (the men in there stand still when nobody is with them; those on the towers do that anyway)
  function still(on){
    if(!on){for(const q of S.hid)q.visible=true;S.hid.length=0;return;}
    for(const a of [].concat(C.npcs||[],C.guards||[])){const q=a&&a.group;if(q&&q.visible&&q.position.y<8){q.visible=false;S.hid.push(q);}}
  }
  const body=(x,y,z)=>{const P=C.player;P.pos.set(x,y,z);P.vy=0;P.grounded=true;if(C.playerChar&&C.playerChar.group)C.playerChar.group.position.copy(P.pos);C.bodyTeleported?.(P);};

  // (off until the country is drawn again when he steps out: seen 2026-12-24)
  if(F.JAIL_INSIDE==null)F.JAIL_INSIDE=false;
  H.takes=()=>!!(F.JAIL_INSIDE&&g.mode==="city"&&C.city&&C.city.built&&site()&&C.ensurePrison);
  H.enter=function*(){
    const J=site(),P=C.player;if(!J||H.on||S.busy)return;S.busy=true;S.free=null;
    try{
      yield* C.prisonSteps(true);
      // (the street he was taken in is let go, the land round the prison is there before he can look over the wall)
      if(P.driving&&C.cityExitVehicle)try{C.cityExitVehicle();}catch(e){}
      body(J.o.x+FRONT.x,0,J.o.z+FRONT.z);if(C.camera)C.camera.position.set(P.pos.x,2.2,P.pos.z);
      if(C.slice&&C.slice.stream&&C.streamTick){let n=0;while(!C.streamTick(true,40)&&n++<900)yield;}
      if(C.cityWorldCommit)try{C.cityWorldCommit();}catch(e){}
      S.keep={elapsed:g.elapsed||0,hunger:g.hunger,tired:g.tired,kills:g.kills};
      show(false);still(false);H.on=true;place(root(),0,0,0);
      g._cityArrestRun=true;g._arrestFrom="city";g._arrestIntake=true;
      C.setMode("escape");yield;C.setRole("inmate");C.startRun();country(J.o);J.shell.visible=false;
      if(C.prisonField)C.prisonField.visible=false;
      const bag=C.cityEvidenceHeld&&C.cityEvidenceHeld();if(bag&&(bag.guns||bag.melee)&&C.prisonPlaceItem)C.prisonPlaceItem(BAG,102.8,.8,104.77);     // (the property cage, world/prisonwings.js)
    }finally{S.busy=false;}
  };
  const BAG="Property Bag";

  /* Back into the country, at (x, y, z) in the jail's numbers. The jail game stops here; what it did to the
     run's own books (the clock, his hunger) is put back, what it did to HIM stays: his wounds, what he carries. */
  function back(x,y,z){
    const J=site(),P=C.player,o=J&&J.o;if(!H.on)return false;H.on=false;
    const hurt=Math.max(.2,Math.min(1,(P.hp||100)/100)),run=g.elapsed||0,wx=o?o.x:0,wz=o?o.z:0;
    C.prisonTier?.crown?.();                                            // (the next time he comes in he is a new man to them)
    C.setMode("city");country(null);
    if(o)place(root(),o.x,DOWN,o.z);still(true);show(true);S.free=0;
    const X=x+wx,Z=z+wz,G=C.floorAt?C.floorAt(X,Z,y+2):0;body(X,Math.max(y,Number.isFinite(G)?G:0),Z);C.cameraShift?.(wx,wz);
    P.maxHp=200;P.hp=Math.round(200*hurt);P.dead=false;P.captureState="normal";P.captureT=0;P.stun=0;P.subdue=0;P.crouch=false;P.stamina=C.CITY.staminaMax||100;if(C.playerChar)C.playerChar.cuffed=false;
    const k=S.keep||{};g.elapsed=(k.elapsed||0)+run;if(k.hunger!=null)g.hunger=k.hunger;if(k.tired!=null)g.tired=k.tired;if(k.kills!=null)g.kills=k.kills;S.keep=null;
    g.jailSentence=0;g._jailSentenceIn=0;g.jailBail=0;g._jailBailIn=0;g._cityArrestRun=false;g._arrestFrom=null;g.detection=0;g.busted=false;
    if(C.cityHudDirty)C.cityHudDirty();return true;
  }
  // OUT, and nobody said he could go
  H.out=how=>{
    if(!H.on||S.busy)return false;const p=C.player.pos;if(!back(p.x,p.y,p.z))return false;
    if(C.arrestCount)C.arrestCount("escapes");if(C.cityEvent)try{C.cityEvent("jail-escape",{respect:4,panic:2},{noWanted:true});}catch(e){}
    if(C.cityWearOutfit)try{C.cityWearOutfit("inmate",{silent:true});}catch(e){}
    g.escapedConvict=true;g.escapedFromJail=true;const T=(C.CITY&&C.CITY.starHeat)||[0,300,650,1100,3200,12000];g.heat=Math.max(g.heat||0,T[3]+5);g.wanted=Math.max(3,g.wanted|0);
    if(C.cityAddStars)try{C.cityAddStars(0,"Escaped Convict");}catch(e){}
    g.cityCrimeLabel="Escaped Convict";g.cityLastKnown={x:C.player.pos.x,z:C.player.pos.z,t:C.now};if(C.cityHudDirty)C.cityHudDirty();
    if(C.worldSfx)try{C.worldSfx("lockdown",C.player.pos.x,C.player.pos.z-14,{ref:45,volume:.85,gap:1});}catch(e){}
    if(C.cityWorldCommit)try{C.cityWorldCommit();}catch(e){}return true;
  };
  // out because they let him: behind a short black, before the port, in what he came in
  H.release=(why,settle)=>{
    if(!H.on||S.busy)return H.on;S.busy=true;
    C.blackCut(why==="served"?"Time served.":"",()=>{S.busy=false;if(!back(FRONT.x,0,FRONT.z))return;if(C.cityEvidenceReturn)C.cityEvidenceReturn();if(C.cityOutfitApplyPlayer)try{C.cityOutfitApplyPlayer();}catch(e){}g.escapedConvict=false;settle&&settle();if(C.cam)C.cam.yaw=Math.PI;},900);
    return true;
  };
  H.lost=why=>{
    if(!H.on)return false;if(S.lost)return true;S.lost=true;
    const line=why==="dead"?String(g._deathLine||"You bled out in the yard").replace(/\.*$/,"."):C.prisonTier&&C.prisonTier.card&&C.prisonTier.card()?C.prisonTier.card().line:"";
    C.blackCut(line,()=>{S.lost=false;if(!H.on)return;g._jailSentenceIn=Math.round((+g.jailSentence||0)+60);g._jailBailIn=g.jailBail|0;g._arrestIntake=true;g._cityArrestRun=true;C.startRun();});
    return true;
  };
  H.leave=()=>{if(H.on&&!S.busy)back(FRONT.x,0,FRONT.z);};

  // ---- while he is in there: over the wall is out, however he came over it; and the bag with his things in the cage
  C.onUpdate(40.6,()=>{
    if(!H.on||S.busy||g.mode!=="escape")return;const p=C.player.pos;
    if(!C.player.dead&&!C.crawling&&(p.x<WIRE.x0-PAST||p.x>WIRE.x1+PAST||p.z<WIRE.z0-PAST||p.z>WIRE.z1+PAST)){H.out("wall");return;}
    if(g.inventory&&g.inventory[BAG]){delete g.inventory[BAG];if(C.cityEvidenceReturn)C.cityEvidenceReturn();if(C.refreshInventory)C.refreshInventory();}
  });

  // ---- and when he has gone: the light form for the jail itself once he cannot see the change, and the card gets its memory back
  const seen=(o,p)=>{const c=C.camera;if(!c)return false;const e=c.matrixWorld.elements,dx=o.x-p.x,dz=o.z-p.z,d=Math.hypot(dx,dz)||1,l=Math.hypot(e[8],e[10])||1;return -(e[8]*dx+e[10]*dz)/(d*l)>-.45;};
  function let_go(q){                                                   // one of the prison's things
    C.releaseGPU?.(q,()=>!H.on&&!(S.view&&S.view.visible));
    q.traverse(m=>{for(const t of m.material?[].concat(m.material):[])for(const k of ["map","bumpMap","emissiveMap","alphaMap"]){const x=t[k];if(x&&(x._cbzLazy||x._cbzLive)&&C.texDispose)C.texDispose(x);}});
  }
  C.onAlways(94.2,()=>{
    if(S.free==null||H.on||S.busy)return;const J=site(),R=root(),p=C.camera&&C.camera.position;if(!J||!p||!R)return;
    if(S.view&&S.view.visible){const d=Math.max(Math.abs(p.x-J.x)-F.prisonPlan.w,Math.abs(p.z-J.z)-F.prisonPlan.d);if(d>420||d>70&&!seen(J.o,p)){show(false);S.free=0;}return;}
    const t=performance.now();while(S.free<R.children.length&&performance.now()-t<1.5)let_go(R.children[S.free++]);if(S.free>=R.children.length)S.free=null;
  });
})(window.CBZ);
