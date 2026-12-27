/* Going into the prison from outside, and whoever is held there.

   WHO IS HELD (city/custody.js: everybody the police took in this country) stands in the yard among the
   others whenever the jail is up, whoever our man is there. He comes along when told to, and if he is beside
   him when he gets out, he is out too, and wanted.

   THE DOOR. The officer before the south port has two or three words for whoever comes up:
     Visit <name>    weapons stay with him; the visiting room, the glass between them. There one can pay his bail.
     Go in           said to a colleague: only to a man in a prison officer's uniform nobody has seen through.
   He is there day and night. People come out of the middle door and go in by it: his relief at seven and at seven, another
   man some time after he was killed, he himself when one stands there before he does; and whoever one has paid for.
   And without a word: a charge on a port's outer door, or on the wall (prison.js), and one walks in with whatever one
   carries. The door lies before its frame, the wall stands open on the inside as well (jail.js), till he is far away again.

     F.jailHeld()    the records of those held here            (jail.js: C.jailHost.enter({as, at, who}))   */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const g=C.game,H=()=>C.jailHost,PORTS=[-50,0,50],FACE=135,ROOM={x:76,z:112.4},GLASS={x:76,z:108.2},DOOR=[60,113,102,127],OPEN_S=180;
  const J=()=>(F.prisons||[]).find(q=>q.A===(C.city&&C.city.arena)),CU=()=>C.custody,first=r=>String(r.name||"").split(" ")[0],$=n=>"$"+Math.round(n).toLocaleString("en-US");
  F.jailHeld=()=>{const L=CU()&&CU().held?CU().held():[];return L.filter(r=>r.agency!=="gang"&&r.name&&(r.status==="held"||r.status==="convicted"));};
  const freed=[];                                                      // paid for, and not yet out of the door
  let men=[],who=null;                                                 // { n, r } the held in the yard; the one behind the glass

  // The prison scene survives mode changes. Remove only the visitors'
  // custody actors so a later admission cannot duplicate a previous group.
  function clearHeld(){
    for(const {n,r} of men){
      if(n.dead&&(r.status==="held"||r.status==="convicted"))r.status="died";
      if(n.pfFriend)C.prisonCrew?.dismiss?.(n);
      const i=C.npcs.indexOf(n);if(i>=0)C.npcs.splice(i,1);
      n.group.parent?.remove(n.group);C.faceForget?.(n.char);C.wristwatch?.forget?.(n.char);
    }
    men=[];who=null;
  }
  C.onUpdate(40.61,()=>{if(men.length&&g.mode!=="escape")clearHeld();});

  // ---- the jail is up: they are in it (jail.js calls this when he is in)
  F.jailFill=o=>{
    clearHeld();if(!C.spawnJailNpc)return;const L=F.jailHeld(),pick=o&&o.who;
    const priority=pick||C.jailVisits?.selected?.();
    if(priority)L.sort((a,b)=>(b.id===priority)-(a.id===priority));
    L.slice(0,6).forEach((r,i)=>{
      const seat=pick===r.id,at=seat?[GLASS.x,GLASS.z]:[-14+i*5,34+(i%2)*4],saved=CU().personOptions(r,true);
      const look={...saved.savedFace,skin:saved.skin,build:saved.gender==="f"?"f":"m",torso:0xe8701d,arms:0xe8701d,legs:0xe8701d,shoes:0x242424};
      let n=null;
      try{n=C.spawnJailNpc({pos:at,region:seat?[at[0]-.3,at[0]+.3,at[1]-.2,at[1]+.2]:[-24,24,2,46],role:"inmate",speed:1.8,forceNeutral:true,skin:look,data:{name:r.name}});}catch(e){console.error("[jail] held",e);}
      if(!n)return;n._held=r.id;n._sid=r.sid;n.gender=r.gender;if(seat){r.visits=(r.visits|0)+1;n.pause=1e9;n.group.rotation.y=0;who={n,r,said:false};}men.push({n,r});
    });
    if(C.prisonOutfitSyncNow)C.prisonOutfitSyncNow();
  };
  // he is out: whoever of them (or of his own men in there) stood by him is out as well
  F.jailWith=()=>{const p=C.player.pos,L=C.prisonCrew?C.prisonCrew.withYou(16):[];return L.filter(n=>!n.dead).map(n=>({name:n.data&&n.data.name||"",held:n._held||null,dx:n.group.position.x-p.x,dz:n.group.position.z-p.z}));};
  F.jailOut=L=>{
    const p=C.player.pos;for(const m of L||[]){
      const r=m.held&&CU()?.get(m.held);
      if(m.held&&(!r||!(r.status==="held"||r.status==="convicted")))continue;
      const opts=r?CU().personOptions(r,true):{job:"laborer",archetype:"laborer",name:m.name,outfit:"inmate",allowVisibleSpawn:true};
      opts.src="jail:out";
      const b=C.cityPostNpc&&C.cityPostNpc(p.x+Math.max(-4,Math.min(4,m.dx||1.5)),p.z+Math.max(-1,Math.min(5,m.dz)),opts);
      if(!b)continue;
      if(r){CU().release(r.id,{how:"escaped",body:false});CU().identify(b,r);r.body=true;b.job=r.job||"civilian";}
      else if(m.name){b.name=m.name;b.nameKnown=true;}
      b.npcWanted=2;if(C.cityErrand&&C.cityErrand.free)C.cityErrand.free(b);b.state="flee";if(C.citySay)try{C.citySay(b,"I owe you one.",null,{secs:2.6,force:true});}catch(e){}
    }
  };
  C.prisonHeldFollow=a=>{if(!C.prisonHeldFree(a))return false;const ok=C.prisonCrew.enlist(a);if(C.prisonSay)C.prisonSay(a,ok?"Right behind you.":"You got enough people.",{force:true,secs:2});return ok;};
  C.prisonHeldFree=a=>!!(a?._held&&!a.dead&&H()?.on&&H().as!=="visitor"&&C.prisonCrew&&!C.prisonCrew.has(a)&&!(who&&who.n===a)&&a.group.position.distanceTo(C.player.pos)<4);

  // ---- the visiting room
  const visitable=()=>{
    const h=H(),p=C.player?.pos;
    return !!(h?.on&&h.as==="visitor"&&!h.busy()&&p&&inRoom(p)&&who?.r&&!who.paid&&!who.n.dead&&Math.abs(p.x-GLASS.x)<2&&p.z<113.4);
  };
  function pay(pardon){
    if(!visitable())return false;
    const r=who.r;
    if(!C.jailVisits?.free(r,pardon))return false;
    freed.push({r,t:0});
    C.prisonSay?.(who.n,pardon?"Tell the officer to open up.":"I won't forget it.",{force:true,secs:2.6});
    who.paid=true;who.r=null;return true;
  }
  C.jailVisitBail=()=>pay(false);
  C.jailVisitPardon=()=>pay(true);
  C.jailVisitTalk=()=>{
    if(!visitable())return false;
    C.prisonSay?.(who.n,C.jailVisits.quote(who.r),{force:true,secs:4});return true;
  };
  C.jailVisitLeave=()=>{if(!H().on||H().as!=="visitor")return false;return H().home();};
  const inRoom=p=>p.x>DOOR[0]&&p.x<DOOR[1]&&p.z>DOOR[2]&&p.z<DOOR[3]&&p.y<2;
  F.jailPass=()=>!!(H().on&&H().as==="visitor"&&inRoom(C.player.pos));
  const glassPoint={x:GLASS.x,y:1.15,z:110.6};
  C.onUpdate(40.62,()=>{
    const h=H();if(!h?.on||h.as!=="visitor"||h.busy()||!C.prisonPrompt||g.state!=="playing")return;
    const p=C.player.pos;if(!inRoom(p))return;
    if(visitable()){
      if(!who.said){who.said=true;C.jailVisitTalk();}
      const c=C.jailVisits.cost(who.r),pres=C.presidency?.seat?.()?.kind==="country";
      const offer=(id,act,label,row,key)=>C.prisonPrompt(id,act,label,{group:"visit",row,at:glassPoint,key,bind:true,d2:.5,noReach:true});
      offer("jail-talk","@jailVisitTalk","Talk to "+first(who.r),0,"e");
      if(pres)offer("jail-pardon","@jailVisitPardon","Pardon",1,"f");
      else if((g.cash||0)>=c)offer("jail-bail","@jailVisitBail","Pay bail "+$(c),1,"f");
      offer("jail-end","@jailVisitLeave","End visit",2,"q");
      return;
    }
    if(who?.paid||p.x<67&&Math.abs(p.z-115)<4)C.prisonPrompt("jail-home","@jailVisitLeave","Leave",{at:{x:p.x,y:1.3,z:p.z-.5},key:"e",bind:true,d2:1,noReach:true});
  });
  // ---- before the port, in the country
  const officer=()=>{const q=J(),p=q&&q.guards[3]&&q.guards[3].ped;return p&&!p.dead&&!(p.ko>0)&&p.pos?p:null;},uniform=()=>g.cityOutfitId==="corrections"&&!!C.cityDisguise&&!!(C.cityDisguise()||{}).trusted;
  const go=o=>{if(!H()||!H().takes()||H().busy())return false;C.blackCut("",()=>H().enter(o),700);return true;};
  const calm=()=>(g.wanted|0)<1&&H()&&H().takes()&&!C.player.driving;
  const checkIn={id:"jail-visit",slot:"e",prio:14,label:"Check in",canShow:()=>calm()&&!uniform()&&!!F.jailHeld().length,
    next:()=>C.jailVisits.choices(r=>{
      if(!calm()||!C.jailVisits.access(r).ok||!F.jailHeld().includes(r))return;
      const guard=officer();
      if(!guard||Math.hypot(guard.pos.x-C.player.pos.x,guard.pos.z-C.player.pos.z)>5)return;
      C.interactions.then(guard,[{id:"visit-confirm",label:"Store weapons and enter",fn:()=>{
        if(calm()&&C.jailVisits.access(r).ok&&F.jailHeld().includes(r))go({as:"visitor",at:ROOM,who:r.id});
      }},{id:"visit-cancel",label:"Cancel",fn(){}}],{name:r.name,armed:true});
    })};
  const WORDS={id:"jaildoor",kind:"jaildoor",prio:13,list:(c,x,z)=>{const p=officer();return p&&Math.hypot(p.pos.x-x,p.pos.z-z)<4.6?[{ped:p,x:p.pos.x,y:1.2,z:p.pos.z}]:null;},reach:()=>5,dot:()=>-.3,name:()=>"Visitor entrance",
    verbs:[checkIn,{id:"jail-in",slot:"e",prio:15,label:()=>"Go in",canShow:()=>calm()&&uniform(),onSelect:()=>go({as:"guard",at:{x:0,z:118}})}]};
  /* ---- THE MIDDLE DOOR AND WHO GOES THROUGH IT. A walk is { b, way, end }: points he goes to one after the other on the
     city's own mover, the first or the last of them behind the leaf. It opens while somebody is about to pass. */
  const E=()=>C.cityErrand,W=[],BACK=150,SHIFT=h=>h>=7&&h<19?1:0,door={k:0,want:0};let shift=null,none=0,dead=0,astray=0;
  const at=(q,x,z)=>({x:q.x+x,z:q.z+F.prisonPlan.d+z}),IN=q=>at(q,0,F.prisonPlan.leaf-1.1),OUT=q=>at(q,0,8.9),off=(b,p)=>Math.hypot(b.pos.x-p.x,b.pos.z-p.z);
  const own=b=>b&&b.pos&&!b.dead&&!(b.ko>0)&&!b.surrender&&!b.rage&&!b.restraint&&!b._keepFree&&!(b.alarmed>0);
  // out of the dark behind the leaf, where nobody has seen him come to be
  function come(q,o,way,end){
    const p=IN(q);if(!E()||!C.cityPostNpc||C.citySpawnDraining)return null;let b=null;try{b=C.cityPostNpc(p.x,p.z,Object.assign({pin:false,face:0,allowVisibleSpawn:true},o));}catch(e){console.error("[jail door] man",e);}
    if(b)W.push({b,way:[OUT(q)].concat(way),end,t:0});return b;
  }
  const enlist=(q,p,way,end)=>{const b=come(q,Object.assign({src:"staff:"+p.venue,job:p.job,archetype:p.archetype},p.opts),way,end);if(b){b.job=p.job;b._venueStaff=p.venue;}return b;};
  const stand=(p,b)=>{E().free(b);b.staffPost={x:p.x,z:p.z,face:p.face};b.state="idle";b.speed=0;};
  function walks(q,t){
    let want=0;for(let i=W.length-1;i>=0;i--){
      const w=W[i],b=w.b;if(!own(b)||(C.cityPeds||[]).indexOf(b)<0||(w.t+=t)>30){W.splice(i,1);if(b&&!b.dead&&E())E().free(b);continue;}
      const p=w.way[0];if(off(b,p)<.55){if(w.shut&&w.way.length<2&&door.k>0){E().stand(b);continue;}w.t=0;w.way.shift();if(!w.way.length){W.splice(i,1);w.end&&w.end(b);}continue;}      // (shut: not gone before the door is)
      const D=F.prisonPlan.d+F.prisonPlan.leaf,z=b.pos.z-q.z-D,inside=z<.7,goes=p.z-q.z-D<0;if(Math.abs(b.pos.x-q.x)<2.4&&(inside&&!goes||goes&&z<3.2&&z>-.4)){want=1;if(door.k<.7&&!open.has(0)){E().stand(b);continue;}}
      E().through(b,p,1.35);
    }
    door.want=want;
  }
  function officers(q,t){
    const p=q.guards&&q.guards[3],P=C.player.pos;if(!p||!C.cityStaffTake)return;const d=Math.hypot(P.x-p.x,P.z-p.z),near=d<130,round=at(q,2,10.4),s=SHIFT(C.cityHour?C.cityHour():12);
    if(p.lost){if((dead+=t)>BACK&&(g.wanted|0)<1){p.lost=false;dead=0;}return;}dead=0;
    let b=p.ped;if(b&&!b.dead&&(C.cityPeds||[]).indexOf(b)<0)b=null;
    // (nobody there and one looks: city/citystaff.js puts nobody down in plain view, so he comes out of the door)
    if(!b){shift=s;if(near&&(none+=t)>1.4&&!W.length){none=0;const n=enlist(q,p,[round,at(q,4.4,10.4),{x:p.x,z:p.z}],m=>{if(p.ped===m)stand(p,m);});if(n&&!C.cityStaffTake(p,n))C.cityUnpostNpc&&C.cityUnpostNpc(n);}return;}none=0;
    if(b.dead||W.some(w=>w.b===b))return;
    // he ran, or was taken: he is not coming back to it
    if(off(b,p)>25){if((astray+=t)>60){astray=0;C.cityStaffLet(p);if(C.leave&&!b.restraint)C.leave.go(b,{tag:"prison officer"});}return;}astray=0;
    if(!b.staffPost){if(own(b))W.push({b,way:[{x:p.x,z:p.z}],end:m=>stand(p,m),t:0});return;}              // (it is over, and he goes back to his place)
    if(shift===null||!near||(g.wanted|0)>0){shift=s;return;}
    if(s!==shift&&own(b)&&!W.length&&!(b._faceT>0)){shift=s;enlist(q,p,[round,at(q,3.4,10.4)],n=>{
      const o=p.ped;if(!o||o.dead||!own(o)){if(!o&&C.cityStaffTake(p,n))W.push({b:n,way:[{x:p.x,z:p.z}],end:m=>stand(p,m),t:0});else E().free(n);return;}
      C.cityStaffLet(p);o.staffPost=null;W.push({b:o,way:[at(q,4.8,11.2),at(q,1.4,11.2),OUT(q),IN(q)],end:m=>C.cityUnpostNpc&&C.cityUnpostNpc(m),shut:true,t:0});C.cityStaffTake(p,n);W.push({b:n,way:[{x:p.x,z:p.z}],end:m=>stand(p,m),t:0});});}
  }
  // the man one has paid for: a little after one stands outside oneself
  function outs(q,t){
    for(let i=freed.length-1;i>=0;i--){const f=freed[i],P=C.player.pos;if(Math.hypot(P.x-q.x,P.z-q.z)>400){freed.splice(i,1);continue;}if((f.t+=t)<4||W.length)continue;const r=f.r,o=CU().personOptions(r,false);
      const b=come(q,o,[at(q,-3,14),at(q,-9,30)],m=>{m._occupySrc=null;E().free(m);});if(!b)continue;freed.splice(i,1);CU().identify(b,r);r.body=true;return;}
  }
  C.onUpdate(41.95,dt=>{
    if(g.mode!=="city"||door.k===door.want||open.has(0)&&!door.k)return;const q=J();if(!q)return;const was=door.k;door.k=door.want?Math.min(1,was+dt*1.6):Math.max(0,was-dt*1.3);
    if(open.has(0)){door.k=0;return;}F.portDoor(q,1,false,door.k*door.k*(3-2*door.k));if(!was&&C.worldSfx)try{C.worldSfx("door_open",q.x,q.z+F.prisonPlan.d+F.prisonPlan.leaf,{ref:6,volume:.6});}catch(e){}
  });
  // a charge on an outer door: it stands open for three minutes, and one walks in
  const open=new Map();let wired=false,hook=false,acc=0;
  function blast(){
    if(hook||typeof C.cityExplosion!=="function")return;hook=true;const was=C.cityExplosion,now=function(x,z,o){const r=was.apply(this,arguments);try{const q=J();if(q&&g.mode==="city"&&!o?.noDamage&&!o?.airburst&&!((o&&o.y||0)>4))for(const X of PORTS)if(Math.hypot(x-q.o.x-X,z-q.o.z-FACE)<Math.min(6,(o&&o.radius||6)*.7)){open.set(X,OPEN_S);F.portDoor(q,PORTS.indexOf(X),true);if(o&&o.byPlayer&&C.cityCrime)C.cityCrime(700,{x,z,type:"bombing",instant:true});if(C.cityAlarm)C.cityAlarm(x,z,120,1);}}catch(e){console.error("[jail door]",e);}return r;};Object.assign(now,was);C.cityExplosion=now;
  }
  C.onUpdate(41.94,dt=>{
    if(g.mode!=="city"||(acc+=dt)<.2)return;const t=acc;acc=0;const q=J(),P=C.player;if(!q||!P||!P.pos)return;blast();
    if(!wired&&F.fixtures&&C.interactions&&C.interactions.registerFixtures){wired=true;F.fixtures(WORDS);}
    const lx=P.pos.x-q.x,lz=P.pos.z-q.z,far=Math.max(Math.abs(lx),Math.abs(lz))>330,free=!P.driving&&!P.dead&&P.pos.y<3;
    for(const [X,s] of open){if(s<=t&&far){open.delete(X);F.portDoor(q,PORTS.indexOf(X),false);continue;}open.set(X,Math.max(0,s-t));if(free&&Math.abs(P.pos.x-q.o.x-X)<1.3&&Math.abs(P.pos.z-q.o.z-FACE)<1.1){go({as:"intruder",at:{x:X,z:118}});return;}}
    walks(q,t);officers(q,t);outs(q,t);
    // (and behind whoever comes out, before the leaf falls shut)
    if(free&&door.k>.5&&Math.abs(lx)<.75&&lz<F.prisonPlan.d+F.prisonPlan.leaf-.2&&lz>F.prisonPlan.d+F.prisonPlan.leaf-2.1){go({as:"intruder",at:{x:0,z:118}});return;}
    // through the wall where it is down: a step past its line, and he stands where he stands
    if(free&&q.hole&&Math.abs(lx)<F.prisonPlan.w-.4&&Math.abs(lz)<F.prisonPlan.d-.4)go({as:"intruder",at:{x:Math.max(-122,Math.min(122,P.pos.x-q.o.x)),z:Math.max(-114,Math.min(126,P.pos.z-q.o.z))}});
  });
  F.jailDoor={open,walks:W,door,men:()=>men,visited:()=>who};
})(window.CBZ);
