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
     C.jailHost.as          what he is in there: "inmate", "visitor", "guard" (in the clothes of one), "intruder"
     C.jailHost.enter(o)    (o: {as, at: {x, z}, who} for whoever is not brought there: jail_visit.js) steps: the jail is built, the country round it, he is in his cell.
                            Run behind the black cut (city/wanted.js CBZ.blackCut)
     C.jailHost.out(how)    through the wall, whichever way (interactions.js, the wall itself)
     C.jailHost.release(why) served, or bail: out of the port in his own clothes, with his things
     C.jailHost.lost(why)   dead or transferred: no card, he wakes in his cell and it costs him time
     C.jailHost.leave()     whatever else ends it (the menu): the country in its place

   OUTSIDE THE JAIL IS THE LIGHT FORM AGAIN, AT ONCE (prison.js): the same wall, the same ports, in the
   same places. It was the jail itself for a while, drawn through a second group. Its sixty lamps came with
   it, past the light budget (core/lightpin.js): sixteen point lights where the picture has four, that
   number is in the key of every lit program there is, and until the driver had made them all again nothing
   was drawn, not the ground, not he himself (seen 2026-12-24: only sky). And nobody can carry it: ten
   seconds after he is out the jail is taken down (core/prisonlazy.js prisonDown), a few milliseconds a
   frame, and is built anew for the next time.                                                 */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!window.THREE)return;
  const THREE=window.THREE,g=C.game,WIRE=(C.WORLD&&C.WORLD.wings)||{x0:-124,x1:124,z0:-116,z1:128};
  const FRONT={x:0,z:WIRE.z1+14},PAST=14,DOWN=.0625;                     // (where one stands when the port has let one out; how far past the wall is out; the jail's floor lies five centimetres on the land)
  const S={busy:false,lost:false,away:[],off:false,down:0,keep:null};
  const root=()=>C.prisonRoot,arena=()=>C.city&&C.city.arena,site=()=>(F.prisons||[]).find(J=>J.A===arena())||null;
  F.jailAt=()=>{const J=site();return J?J.o:null;};
  const H=C.jailHost={on:false,as:"inmate",busy:()=>S.busy};

  // ---- the two places, one of them always where it belongs
  // It only slides: every matrix under it keeps its turn and its size, and its place moves by as much. Three sums a thing instead
  // of three's product of two matrices for each, in the one picture in which he goes through the wall. (Shifts of whole and of
  // sixteenth metres, so that what goes out comes back to the same number: core/drawpack.js divides anew what has moved.)
  function place(o,x,y,z){
    const dx=x-o.position.x,dy=y-o.position.y,dz=z-o.position.z;o.position.set(x,y,z);o.updateMatrix();o.matrixWorldNeedsUpdate=false;if(!dx&&!dy&&!dz)return;
    const L=[o];while(L.length){const q=L.pop(),e=q.matrixWorld.elements,k=q.children;e[12]+=dx;e[13]+=dy;e[14]+=dz;for(let i=0;i<k.length;i++)L.push(k[i]);}
  }
  function country(at){                                                 // at: the jail's origin in this country, or null: the country where it was
    const A=arena();if(!A)return;const v=C.worldShift.value;v.set(at?-at.x:0,at?-DOWN:0,at?-at.z:0);place(A.root,v.x,v.y,v.z);A.root.visible=true;
  }
  /* From behind an eleven metre wall one sees the hills, the trees on them and the sky. The rest of the country (streets,
     houses, what stands before the port) is put away while he is low and well inside, and is there before he can see it:
     within thirty metres of the wall, or up on something. */
  const HILLS=/land|mesa|tree|wood|veget|impostor|fir|pine/i,HIGH=5,NEAR=30;
  function wide(on){
    const A=arena();if(!A)return;
    // (six a picture, he is thirty metres from seeing it; all of what is left when he is through)
    if(on){S.off=false;for(let n=on===true?6:1e9;S.away.length&&n>0;n--)S.away.pop().visible=true;return;}
    if(S.off)return;S.off=true;for(const o of A.root.children)if(o.visible&&!o.isLight&&!HILLS.test(o.name||"")&&!(o.userData&&(o.userData.terrain||o.userData.vegetationLayer))){o.visible=false;S.away.push(o);}
  }
  const sees=p=>!!C.player._aircraft||p.y>HIGH||p.x<WIRE.x0+NEAR||p.x>WIRE.x1-NEAR||p.z<WIRE.z0+NEAR||p.z>WIRE.z1-NEAR;
  // (the land lies five centimetres under the jail's floors, and those are pushed back in depth farther than it is)
  const under=on=>{for(const m of F.landMats||[]){m.polygonOffsetFactor=on?18:1;m.polygonOffsetUnits=on?60:8;}};
  const body=(x,y,z)=>{const P=C.player;P.pos.set(x,y,z);P.vy=0;P.grounded=true;if(C.playerChar&&C.playerChar.group)C.playerChar.group.position.copy(P.pos);C.bodyTeleported?.(P);};

  if(F.JAIL_INSIDE==null)F.JAIL_INSIDE=true;
  H.takes=()=>!!(F.JAIL_INSIDE&&g.mode==="city"&&C.city&&C.city.built&&site()&&C.ensurePrison);
  // what he carries, in one place: the jail game empties his hands at the start of a run (systems/state.js)
  const arms=()=>({inv:(C.weaponInventory||[]).slice(),cur:C.currentWeaponId||null}),arm=a=>{if(!a||!C.unlockWeapon)return;for(const id of a.inv)C.unlockWeapon(id,{select:false});if(a.cur&&C.setCurrentWeapon)C.setCurrentWeapon(a.cur);};
  const own=H.own=()=>{if(C.playerChar)C.playerChar._prisonOutfitKey=null;if(C.cityOutfitApplyPlayer)try{C.cityOutfitApplyPlayer();}catch(e){}};
  // somebody who has no business where he is: not brought here, not dressed as one of them, not a visitor in the visitors' room
  H.guest=()=>H.on&&(H.as==="visitor"||H.as==="intruder");
  H.stranger=()=>H.guest()&&!(F.jailPass&&F.jailPass());
  /* THE WALL IS DOWN ON BOTH SIDES. The lengths a charge took out of it outside (prison.js) are taken out of the jail's own
     here, before it is merged: the run of wall and its coping leave, what is left of them on either side is put up again,
     the wire hangs over the gap. */
  function openWall(J){
    const K=C.prisonKit,gaps=(J.S||[]).filter(s=>!s.up&&!s.gate);if(!gaps.length||!K||!C.addBox)return;const R=root(),col=(C.COL&&C.COL.WALL)||0x9aa3ad,YH=(C.DIM&&C.DIM.YH)||11;
    for(const m of R.children.slice()){
      const q=m.isMesh&&m.geometry&&m.geometry.parameters,c=m.userData.collider,cope=q&&!c&&Math.abs(m.position.y-YH-.18)<.02;if(!q||!(cope||c&&c.noClimb&&c.noBreach))continue;const ax=q.width>q.depth,L=ax?q.width:q.depth,at=ax?m.position.x:m.position.z,line=ax?m.position.z:m.position.x;
      const cut=gaps.filter(s=>s.ax===ax&&Math.abs((ax?s.z-J.dz:s.x)-line)<2&&Math.abs((ax?s.x:s.z-J.dz)-at)<L/2+2).map(s=>(ax?s.x:s.z-J.dz)).sort((a,b)=>a-b);if(!cut.length)continue;
      const parts=[];let from=at-L/2;for(const g0 of cut){if(g0-2>from+.3)parts.push([from,g0-2]);from=Math.max(from,g0+2);}if(at+L/2>from+.3)parts.push([from,at+L/2]);
      if(c){if(C.colliderRemove)C.colliderRemove(c);const i=C.losBlockers.indexOf(m);if(i>=0){if(C.losRemoveMany)C.losRemoveMany([m]);else C.losBlockers.splice(i,1);}}R.remove(m);
      for(const [a,b] of parts){const w=b-a,mid=(a+b)/2,n=cope?C.addBox(ax?mid:line,m.position.y,ax?line:mid,ax?w:q.width,q.height,ax?q.depth:w,0x8f959c,{cast:false}):C.addBox(ax?mid:line,m.position.y,ax?line:mid,ax?w:q.width,q.height,ax?q.depth:w,col,{solid:true,blockLOS:true,y0:c.y0,y1:c.y1});
        if(n.parent!==R)R.add(n);K.skinBox(n,cope?"concrete":"panel",cope?0x9ea3a8:col);if(!cope)Object.assign(n.userData.collider,{noBreach:true,noClimb:true,_prison:true,_city:false});}
    }
    for(const s of gaps)for(let i=0;i<7;i++){const h=.3+.5*((i*37%11)/11),n=C.addBox(s.x+((i*53%17)/17-.5)*(s.ax?3.4:2.6),h/2,s.z-J.dz+((i*29%13)/13-.5)*(s.ax?2.6:3.4),.5+h,h,.4+h*.8,0x8f959c,{});if(n.parent!==R)R.add(n);n.rotation.y=i*1.3;K.skinBox(n,"concrete",0x9ea3a8);}
    if(C.markCollidersDirty)C.markCollidersDirty();
  }
  H.enter=function*(o){
    const J=site(),P=C.player;if(!J||H.on||S.busy)return;S.busy=true;S.down=0;
    try{
      // A return within the ten-second teardown grace period can otherwise
      // reuse the previous, already merged, intact wall after a new strike.
      if(C.prisonBuilt?.()&&H.wallVersion!==J.down)C.prisonDown?.();
      H.wallVersion=J.down;
      H.vehicleGateOpen=J.S.some(s=>s.gate&&!s.up);
      // The lazy builder restores the keys that existed at its original
      // parse point, before jailHost. Use the shared prison root for this flag.
      root().userData.vehicleGateOpen=H.vehicleGateOpen;
      try { yield* C.prisonSteps(true); }
      finally { delete root().userData.vehicleGateOpen; }
      openWall(J);
      // (merged in turns too, before anything asks for all of it at once; nothing runs meanwhile, C.loopHold)
      if(C.ensurePrisonBatched&&root()){root().visible=true;yield* C.stepped(C.ensurePrisonBatched,null,[]);root().visible=false;}
      // (the street he was taken in is let go, the land round the prison is there before he can look over the wall)
      if(P.driving&&C.cityExitVehicle)try{C.cityExitVehicle();}catch(e){}
      body(J.o.x+FRONT.x,0,J.o.z+FRONT.z);if(C.camera)C.camera.position.set(P.pos.x,2.2,P.pos.z);
      if(C.slice&&C.slice.stream&&C.streamTick){let n=0;while(!C.streamTick(true,40)&&n++<900)yield;}
      if(C.cityWorldCommit)try{C.cityWorldCommit();}catch(e){}
      S.keep={elapsed:g.elapsed||0,hunger:g.hunger,tired:g.tired,kills:g.kills};
      H.on=true;
      const as=H.as=o&&o.as||"inmate",hp=P.hp/(P.maxHp||200);let kit=null;if(as==="visitor"){S.bag=g.cityEvidence||null;g.cityEvidence=null;if(C.cityEvidenceSeize)C.cityEvidenceSeize();}      // (what lies here from another time is not handed out at the door)
      else if(as!=="inmate")kit=arms();
      if(as!=="inmate"){g._jailSentenceIn=0;g._jailBailIn=0;}g._cityArrestRun=true;g._arrestFrom="city";g._arrestIntake=true;
      C.setMode("escape");yield;C.setRole("inmate");C.startRun();country(J.o);J.shell.visible=false;under(true);S.off=false;S.ahead=undefined;
      if(C.prisonField)C.prisonField.visible=false;                          // (its own field is for the jail that stands in no country)
      if(as!=="inmate"){arm(kit);P.hp=Math.max(10,Math.round(100*hp));if(as==="guard"&&C.prisonUniform)C.prisonUniform.assume();else own();body(o.at.x,0,o.at.z);if(C.cam)C.cam.yaw=0;}
      if(F.jailFill)F.jailFill(o);
      const bag=as==="inmate"&&C.cityEvidenceHeld&&C.cityEvidenceHeld();if(bag&&(bag.guns||bag.melee)&&C.prisonPlaceItem)C.prisonPlaceItem(BAG,102.8,.8,104.77);     // (the property cage, world/prisonwings.js)
    }finally{S.busy=false;}
  };
  const BAG="Property Bag";

  /* Back into the country, at (x, y, z) in the jail's numbers. The jail game stops here; what it did to the
     run's own books (the clock, his hunger) is put back, what it did to HIM stays: his wounds, what he carries. */
  function back(x,y,z){
    const J=site(),P=C.player,o=J&&J.o;if(!H.on)return false;H.on=false;
    const hurt=Math.max(.2,Math.min(1,(P.hp||100)/100)),run=g.elapsed||0,wx=o?o.x:0,wz=o?o.z:0;
    C.prisonTier?.crown?.();                                            // (the next time he comes in he is a new man to them)
    wide("all");C.setMode("city");country(null);under(false);if(J)J.shell.visible=true;if(C.prisonField)C.prisonField.visible=true;S.down=10;
    const fly=P._aircraft;if(fly&&fly.pos){fly.pos.x+=wx;fly.pos.z+=wz;fly._world="city";if(fly._auto){fly._auto.to.x+=wx;fly._auto.to.z+=wz;}}      // (the machine he sits in comes along)
    const X=x+wx,Z=z+wz,G=C.floorAt?C.floorAt(X,Z,y+2):0;body(X,Math.max(y,Number.isFinite(G)?G:0),Z);C.cameraShift?.(wx,wz);
    P.maxHp=200;P.hp=Math.round(200*hurt);P.dead=false;P.captureState="normal";P.captureT=0;P.stun=0;P.subdue=0;P.crouch=false;P.stamina=C.CITY.staminaMax||100;if(C.playerChar)C.playerChar.cuffed=false;
    const k=S.keep||{};g.elapsed=(k.elapsed||0)+run;if(k.hunger!=null)g.hunger=k.hunger;if(k.tired!=null)g.tired=k.tired;if(k.kills!=null)g.kills=k.kills;S.keep=null;
    g.jailSentence=0;g._jailSentenceIn=0;g.jailBail=0;g._jailBailIn=0;g._cityArrestRun=false;g._arrestFrom=null;g.detection=0;g.busted=false;
    if(C.cityHudDirty)C.cityHudDirty();return true;
  }
  // behind the black the officer is at his place before the port again
  const stood=()=>{const J=site(),p=J&&J.guards&&J.guards[3];if(p&&C.cityStaffNow)try{C.cityStaffNow(p);}catch(e){console.error("[jail] officer",e);}};
  // OUT, and nobody said he could go
  H.out=how=>{
    if(!H.on||S.busy)return false;const p=C.player.pos,as=H.as,U=C.prisonUniform,on=!!(U&&U.on()),known=!(U&&U.trusted()),fit=on?"corrections":"inmate",men=F.jailWith?F.jailWith():[];if(!back(p.x,p.y,p.z))return false;
    if(F.jailOut)F.jailOut(men);
    // he came of his own accord: in what he came in, and wanted only for what they saw (or whom he took along)
    if(as!=="inmate"){
      own();if(known||men.length){g.heat=Math.max(g.heat||0,((C.CITY&&C.CITY.starHeat)||[0,300,650,1100])[3]+5);g.wanted=Math.max(3,g.wanted|0);g.cityCrimeLabel="Prison break";g.cityLastKnown={x:C.player.pos.x,z:C.player.pos.z,t:C.now};if(C.cityAddStars)try{C.cityAddStars(0,"Prison break");}catch(e){}}
      if(C.cityHudDirty)C.cityHudDirty();return true;
    }
    if(C.arrestCount)C.arrestCount("escapes");if(C.cityEvent)try{C.cityEvent("jail-escape",{respect:4,panic:2},{noWanted:true});}catch(e){}
    if(C.cityWearOutfit)try{C.cityWearOutfit(fit,{silent:true});}catch(e){}
    g.escapedConvict=true;g.escapedFromJail=true;const T=(C.CITY&&C.CITY.starHeat)||[0,300,650,1100,3200,12000];g.heat=Math.max(g.heat||0,T[3]+5);g.wanted=Math.max(3,g.wanted|0);
    if(C.cityAddStars)try{C.cityAddStars(0,"Escaped Convict");}catch(e){}
    g.cityCrimeLabel="Escaped Convict";g.cityLastKnown={x:C.player.pos.x,z:C.player.pos.z,t:C.now};if(C.cityHudDirty)C.cityHudDirty();
    if(C.worldSfx)try{C.worldSfx("lockdown",C.player.pos.x,C.player.pos.z-14,{ref:45,volume:.85,gap:1});}catch(e){}
    setTimeout(()=>{if(!H.on&&C.cityWorldCommit)try{C.cityWorldCommit();}catch(e){}},2500);return true;            // (the book is written when the picture has come to rest)
  };
  // out because they let him: behind a short black, before the port, in what he came in
  H.release=(why,settle)=>{
    if(!H.on||S.busy)return H.on;S.busy=true;
    C.blackCut(why==="served"?"Time served.":"",()=>{S.busy=false;if(!back(FRONT.x,0,FRONT.z))return;stood();if(C.cityEvidenceReturn)C.cityEvidenceReturn();if(C.cityOutfitApplyPlayer)try{C.cityOutfitApplyPlayer();}catch(e){}g.escapedConvict=false;settle&&settle();if(C.cam)C.cam.yaw=Math.PI;},900);
    return true;
  };
  // a visit is over: his weapons back, the street
  H.home=()=>{if(!H.on||S.busy||H.as!=="visitor")return false;S.busy=true;C.blackCut("",()=>{S.busy=false;if(!back(FRONT.x,0,FRONT.z))return;stood();if(C.cityEvidenceReturn)C.cityEvidenceReturn();g.cityEvidence=S.bag;S.bag=null;own();if(C.cam)C.cam.yaw=Math.PI;},700);return true;};
  // they have him, whoever he was: from here on he is one of the others
  function keep(){
    const T=C.cityJailSentence?C.cityJailSentence(3):{prison:156,bail:3050};if(H.as!=="visitor"&&C.cityEvidenceSeize)C.cityEvidenceSeize();
    H.as="inmate";g.jailSentence=T.prison;g.jailServed=2;g.jailBail=T.bail;g._jailStars=3;if(C.playerChar)C.playerChar._prisonOutfitKey=null;if(C.prisonOutfitSyncNow)C.prisonOutfitSyncNow();
    const bag=C.cityEvidenceHeld&&C.cityEvidenceHeld();if(bag&&(bag.guns||bag.melee)&&C.prisonPlaceItem)C.prisonPlaceItem(BAG,102.8,.8,104.77);
  }
  H.lost=why=>{
    if(!H.on)return false;if(S.lost)return true;S.lost=true;
    const line=why==="dead"?String(g._deathLine||"You bled out in the yard").replace(/\.*$/,"."):C.prisonTier&&C.prisonTier.card&&C.prisonTier.card()?C.prisonTier.card().line:"";
    C.blackCut(line,()=>{S.lost=false;if(!H.on)return;if(H.as!=="inmate")keep();g._jailSentenceIn=Math.round((+g.jailSentence||0)+60);g._jailBailIn=g.jailBail|0;g._arrestIntake=true;g._cityArrestRun=true;C.startRun();});
    return true;
  };
  H.leave=()=>{if(!H.on||S.busy)return;if(C.player.driving&&C.cityExitVehicle&&C.player._vehicle)try{C.cityExitVehicle();}catch(e){}back(FRONT.x,0,FRONT.z);};

  /* WHAT HE WILL SEE WHEN HE IS THROUGH IS SENT UP BEFORE: the country before the port was put away before it was ever drawn,
     and all of it went to the card in the picture after the wall (1.2 s of a phone's time). When he comes within sixty metres
     of the wall, or a helicopter is on its way, its programs are asked for and its corners and pictures go up, a little a picture. */
  function ahead(p){
    if(!S.ahead){if(S.ahead===null||!C.uploadSteps||!(Math.abs(p.x)>64||p.z>68||p.z<-56||F.jailHeli&&F.jailHeli.state()))return;const L=S.away.concat(site().shell);
      S.ahead=(function*(){for(const o of L){if(C.shaderQueue)C.shaderQueue(o,{full:true,limit:3});yield;const it=C.uploadSteps(o,{bytes:3e5});while(!it.next().done)yield;}})();}
    const t=performance.now();try{do{if(S.ahead.next().done){S.ahead=null;return;}}while(performance.now()-t<2);}catch(e){console.error("[jail] ahead",e);S.ahead=null;}
  }

  // ---- while he is in there: over the wall is out, however he came over it; and the bag with his things in the cage
  C.onUpdate(40.6,()=>{
    if(!H.on||S.busy||g.mode!=="escape")return;const p=C.player.pos;wide(sees(p));ahead(p);
    if(H.as!=="inmate"&&(C.player.captureState==="cuffed"||C.playerChar&&C.playerChar.cuffed))keep();
    if(!C.player.dead&&!C.crawling&&(p.x<WIRE.x0-PAST||p.x>WIRE.x1+PAST||p.z<WIRE.z0-PAST||p.z>WIRE.z1+PAST)){H.out("wall");return;}
    if(g.inventory&&g.inventory[BAG]){delete g.inventory[BAG];if(C.cityEvidenceReturn)C.cityEvidenceReturn();if(C.refreshInventory)C.refreshInventory();}
  });

  // ---- and when he has gone: ten seconds, and it is taken down (outside the frame's own lists, which it is taken out of)
  let turn=0;
  const step=()=>{turn=0;if(H.on||S.busy)return;const t=performance.now();let over=false;try{while(!(over=C.prisonDownStep())&&performance.now()-t<3);}catch(e){console.error("[jail] down",e);over=true;}if(!over)turn=setTimeout(step,12);};
  C.onAlways(94.2,dt=>{if(!S.down||H.on||S.busy)return;if((S.down-=Math.min(dt||0,.1))>0)return;S.down=0;if(C.prisonDown&&C.prisonDown()&&!turn)turn=setTimeout(step,0);});
})(window.CBZ);
