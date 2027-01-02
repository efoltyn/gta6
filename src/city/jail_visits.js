// The phone and the visitor desk refer to the same custody id. No visit before
// intake, and nobody escapes just because somebody else knocked down a wall.
(function(C){
  "use strict";
  if(!C?.custody)return;
  const g=C.game, U=C.custody, seat=()=>C.presidency?.seat?.(), pres=()=>seat()?.kind==="country";
  const player=()=>C.player?.pos, dist=(a,b)=>a&&b?Math.hypot(a.x-b.x,a.z-b.z):Infinity;
  const note=msg=>C.city?.note?.(msg,3), dirty=()=>C.cityWorldMarkDirty?.();
  const eligible=r=>!!r&&r.agency!=="gang"&&["held","convicted"].includes(r.status);
  const records=()=>U.held().filter(eligible);
  const info=(ok,msg)=>({ok,msg,line:msg,why:ok?undefined:msg});
  const face=r=>String(r.name||"Detainee").split(" ")[0];
  let world, chosen, active, escaping, time=0, greeted=null;
  const going=[];                              // let go: {b, r, t, through}
  const selected=()=>world===g.cityWorld?chosen:null;
  const privileged=r=>r.kind==="former"||r.kind==="boss"||r.kind==="gang"&&!!r.title;
  const same=(a,b)=>a?.sid&&b?.sid?a.sid===b.sid:!!a?.name&&a.name===b?.name;
  function access(r){
    if(!eligible(r))return info(false,"Awaiting intake");
    if(pres())return info(true,"Presidential clearance");
    if(r.invited)return info(true,"On the visitor list");
    if(!privileged(r))return info(true,"Visitors welcome");
    if(r.requested)return info(false,"Awaiting an invitation");
    return info(false,"Request a visit");
  }
  // Two old cases give a new player someone to call on. Both are former
  // officeholders. No current office, gang leader or election is displaced.
  function openBook(){
    const w=g.cityWorld;
    if(!w||w.version!==2||!C.city?.built||g.mode!=="city")return;
    if(world!==w){world=w;active=chosen=escaping=null;}
    if(w.jailCases||C.net?.guest?.())return;
    const f=U.facility("police");
    if(!f||f.x==null||C.FRONTIER&&f.id!=="redbluff")return;
    const gang=(C.cityGangs||[]).find(q=>q&&!q.isPlayer&&!q.absorbed&&q.id!=="player");
    const cases=[
      {sid:"case:executive",kind:"former",name:"Elena Voss",gender:"f",title:"Former President",charges:["campaign fraud"],look:{skin:0xdfb7a3,face:{age:60}}},
      {sid:"case:syndicate",kind:"boss",name:"Victor Serra",gender:"m",title:"Former mob boss",gang:gang?.id,gangName:gang?.name,charges:["racketeering","bribery"],look:{skin:0xca9d82,face:{age:52}}}
    ];
    for(const p of cases)if(!U.get(p.sid))U.book(p,{status:"convicted",by:"police",facility:f});
    w.jailCases=1;dirty();
  }
  function booked(r){
    if(!eligible(r)||r.notified||String(r.sid).startsWith("case:"))return;
    r.notified=true;dirty();
    if(!pres()&&!(g.cityContacts||[]).some(c=>same(c,r)))return;
    C.jailCall?.(r);
    if(pres()&&(r.role||r.kind==="member"||r.kind==="former"))
      C.presidentPublic?.because?.("prison-"+r.id,"Free "+r.name,.63);
  }
  function facility(){
    const point=C.frontier?.jailAt?.();
    if(point)return {x:point.x,z:point.z+142,name:"Red Bluff State Prison"};
    const d=C.jailDesk?.();
    if(!C.FRONTIER&&d)return {x:d.x,z:d.z,name:"Precinct 13 · Visitor desk"};
    const f=U.facility("police");
    return f?.x==null?null:f;
  }
  function route(id){
    const r=U.get(id);
    if(!eligible(r))return info(false,"There's nobody here by that name.");
    const f=facility();
    if(!f)return info(false,"They haven't been processed yet.");
    world=g.cityWorld;chosen=r.id;
    let msg="Check in at "+f.name+".";
    if(!access(r).ok){
      if(!r.requested){
        const standing=r.gang!=null?C.cityGangStanding?.(r.gang)||0:0;
        if(standing < -20)return info(false,"Their gang turned you down. Make peace with them first.");
        const friend=(g.cityContacts||[]).some(c=>same(c,r));
        r.requested=friend||standing>18||g.respect>=25?1:r.kind==="former"?25:14;
        dirty();
      }
      msg="You asked to visit. The prison will call when you're on the list.";
    }
    if(C.fullMap?.setWaypoint)C.fullMap.setWaypoint(f.x,f.z,f.name+" · "+r.name,{exact:true});
    else C.citySetWaypoint?.(f.x,f.z,f.name);
    return {...info(true,msg),x:f.x,z:f.z,facility:f.name};
  }
  function localLeader(p){
    const S=C.stateVisit, visit=S?.state?.(), b=S?.ped?.();
    // "talking" is a visit to their country. Only the on-foot phases
    // of a guest's visit here place the actual leader in our jurisdiction.
    return visit?.cid===p.org && ["greet","inside","toCar"].includes(visit.phase) &&
      same(S.guest?.(),p) && b?.pos && !b.dead && !b._gone && !b._custodyExit &&
      !b.inCar && !b._cbzSeat && (b._sid&&p.sid?b._sid===p.sid:same(b,p)) ? b : null;
  }
  function canOrder(p){
    if(!p?.name||!pres()||p.dead||p.sid==="player"||!C.sentMen)return false;
    if(p.kind==="state"&&!localLeader(p))return false;
    if(U.records().some(r=>same(r,p)&&["held","taken","transit","convicted"].includes(r.status)))return false;
    return !C.sentMen.out().some(o=>o.name===p.name||o.pid===p.id);
  }
  function order(p){
    if(!canOrder(p))return info(false,"You can't order an arrest right now.");
    const person=C.presidentMeet?.who?.(p.id);
    if(person&&!same(person,p))return info(false,"Somebody else has that job now.");
    if(p.kind==="state"){
      const b=localLeader(p);
      if(!b)return info(false,"You can't arrest anyone there.");
      const team=C.sentMen.fetch(b,"police",{act:true,owner:"player"});
      return team?info(true,"Police are on their way to "+b.name+"."):info(false,"There's nobody available to send.");
    }
    const head=p.role==="police"?"bureau":"police";
    const a=C.sentMen.ask(head,p.id,"detain");
    return info(!!a.ok,a.line||(a.ok?"Order sent.":"Order refused."));
  }
  function ordered(){
    const list=records().reverse(),i=list.findIndex(r=>r.id===selected());
    if(i>0)list.unshift(...list.splice(i,1));
    return list;
  }
  function choices(admit,k=0){
    const list=ordered(),page=list.slice(k,k+2).map(r=>({id:"visit-"+r.id,label:()=>r.name,
      fn:()=>{if(!eligible(r))return;if(!access(r).ok){note(route(r.id).msg);return;}chosen=r.id;admit(r);}}));
    if(list.length>2)page.push({id:"visitors-page",label:k+2<list.length?"Next names":"First names",next:()=>choices(admit,k+2<list.length?k+2:0)});
    return page;
  }
  function quote(r){
    if(r.kind==="former")return pres()?"My supporters are outside. Sign my pardon and I'll ask them to go home.":"A lot of people still support me. Help me appeal.";
    if(r.kind==="boss"||r.gang!=null)return (r.gangName||"My crew")+" will remember who got me out.";
    if(r.role||r.member)return "You know why I'm in here. Are you going to let me go?";
    return r.visits>1?"Did you bring the bail money?":"Please get me out of here.";
  }
  const cost=r=>2500*(1+(r.charges||[]).length)+(r.status==="convicted"?7500:0);
  function free(r,pardon,fee){                 // (fee: a bondsman puts up the rest, city/civic.js)
    if(!eligible(r)||!access(r).ok||pardon&&!pres())return false;
    const price=pardon?0:fee??cost(r);
    if((g.cash||0)<price)return false;
    // (whoever is in the cell walks out of it by its door; else he comes out of the gate where nobody sees him come)
    const b=desk()&&U.inmate(r.id);
    const done=U.release(r.id,{how:pardon?"pardoned":"bail",body:!C.FRONTIER});
    if(!done)return false;
    if(b){U.identify(b,r);r.body=true;going.push({b,t:0});}
    g.cash-=price;
    if(r.gang!=null)C.cityGangAddStanding?.(r.gang,15);
    if(pardon){
      C.politics?.act?.("pardon",{target:{...r,_desc:1,kind:"person",notable:privileged(r) ? .92 : .45,lawless:r.gang!=null}});
      if(r.kind==="former")C.approvalShock?.(seat()?.id,3);
    }else C.city?.addRespect?.(privileged(r)?7:1);
    if(chosen===r.id)chosen=null;
    C.cityHudDirty?.();dirty();return true;
  }
  const desk=()=>!C.FRONTIER&&C.jailDesk?.(), atDesk=()=>dist(player(),desk())<3.6&&Math.abs(player()?.y||0)<2;
  function finish(){
    if(active&&active!==escaping)U.leaveVisit(active);
    active=null;
  }
  function admit(r){
    if(!atDesk()||!access(r).ok||g.wanted||C.player.driving||desk()?.breached)return false;
    if(C.cityHasGun?.()||g.cityMeleeWeapon){C.cityHolster?.(true);if(C.cityHasGun?.())return false;}
    if(active&&active!==r.id)finish();
    const result=U.visit(r.id,{admit:true});
    if(!result.ok){note(result.why);return false;}
    active=r.id;chosen=r.id;greeted=null;return true;
  }
  const current=()=>active&&U.inmate(active)&&eligible(U.get(active))?U.get(active):null;
  function decision(pardon){
    const r=current();
    if(!atDesk()||!r||!free(r,pardon))return false;
    active=null;note(r.name+" has been released.");return true;
  }
  const safe=()=>!C.player?.dead&&!C.player?.driving&&!(g.wanted>0);
  C.interactions?.registerZone?.({id:"jail-register",kind:"jail-register",thumb:true,prio:24,radius:3.6,
    find(){return desk()&&!desk().breached&&atDesk()&&safe()?desk():null;},
    options:[
      {id:"jail-intake",slot:"e",prio:20,label:"Check in",campaignSafe:true,canShow:()=>!current()&&records().length>0,
        next:()=>choices(admit)},
      {id:"jail-talk",slot:"e",prio:22,label:"Talk",campaignSafe:true,canShow:()=>!!current(),
        onSelect:()=>{const r=current();if(r)C.citySay?.(U.inmate(active),quote(r),null,{secs:4,force:true});}},
      {id:"jail-release",slot:"f",prio:21,campaignSafe:true,label:()=>pres()?"Pardon":current()?"Pay bail $"+cost(current()).toLocaleString("en-US"):"",
        canShow:()=>!!current(),onSelect:()=>{if(!decision(pres()))note("You need to pay the full bail.");}},
      {id:"jail-end",prio:19,label:"End visit",campaignSafe:true,canShow:()=>!!current(),onSelect:finish}
    ]});
  C.interactions?.describe?.("jail-register",()=>({label:current()?.name||"Visitor desk",note:current()?.title||"Precinct 13"}));
  // A broken rear wall is an alternate way into the cells, never a release.
  // Lead the prisoner across the actual wall plane, keeping the public window secure.
  function onBreach(){
    const d=desk();if(!d?.breached)return;
    U.stockCell(ordered().slice(0,d.cells.length).filter(r=>!U.inmate(r.id)));
  }
  C.onJailBreach=onBreach;
  function nearby(){
    const d=desk(),p=player();
    if(!d?.breached||!p||C.player.dead||C.player.driving||p.z>d.cell.z+1.8||p.y>2.2||dist(p,d.cell)>18)return null;
    let found=null,best=3;
    for(const r of records()){
      const b=U.inmate(r.id),delta=dist(p,b?.pos);
      if(b&&!b.dead&&delta<best){found=b;best=delta;}
    }
    return found;
  }
  function follow(b){
    if(!b||nearby()!==b||!b._held||escaping)return false;
    escaping=b._held;
    U.loose(escaping);
    b.staffPost=null;
    C.cityErrand?.hold(b);
    C.citySay?.(b,"Okay. I'll follow you.",null,2);return true;
  }
  C.interactions?.registerZone?.({id:"jail-rescue",kind:"jail-rescue",thumb:true,prio:37,radius:3,
    find:()=>!escaping?nearby():null,options:[{id:"jail-follow",slot:"e",prio:30,campaignSafe:true,label:"Follow me",onSelect:follow}]});
  C.interactions?.describe?.("jail-rescue",b=>({label:b.name,note:""}));
  function run(){
    const d=desk(),b=U.inmate(escaping),p=player(),E=C.cityErrand;
    if(!d?.breached||!b||b.dead||!p||C.player.dead||C.player.driving||!E||dist(p,b.pos)>24){
      if(b&&!b.dead)U.leaveVisit(escaping);
      escaping=null;return;
    }
    const w=d.wall;
    if(b.pos.z<w.z-.8&&p.z<w.z){
      U.release(escaping,{how:"escaped",body:false});
      if(active===escaping)active=null;
      escaping=null;b.npcWanted=Math.max(2,b.npcWanted||0);
      E.go(b,d.out.x,d.out.z-5,true);E.free(b);
      C.cityCrime?.(800,{x:p.x,z:p.z,type:"escape",instant:true});dirty();return;
    }
    if(dist(b.pos,p)<1.45){E.stand(b);return;}
    const out=p.z<w.z+1;
    E.through(b,out?d.out:p,4.1,{door:w,nx:0,nz:1});
  }
  // out by the cell's door and off into the street
  function goOut(dt){
    const d=desk(),E=C.cityErrand;let open=0;
    for(let i=going.length-1;i>=0;i--){
      const o=going[i],b=o.b,G=d?.gate;o.t+=dt;
      if(!G||!E||b.dead||!b.group?.parent||o.t>30){if(!b.dead)E?.free(b);going.splice(i,1);continue;}
      const near=dist(b.pos,G.in)<.35;
      if(b.pos.z>G.z+1){E.free(b);going.splice(i,1);open=dist(b.pos,G)<1.2?1:open;continue;}
      if(near||o.through||G.k>0&&dist(b.pos,G)<1.9)open=1;
      if(near&&G.k>.9)o.through=true;
      if(o.through){b._cr=.36;E.through(b,G.out,1.5,{door:G,nx:0,nz:1});}      // (a cell's door is narrower than a street's: with his shoulders in, peds.js bodyR)
      else if(near)E.stand(b);else E.through(b,G.in,1.5,null);
    }
    if(d?.gate)d.gate.want=open;
  }
  C.onUpdate?.(40.63,dt=>{
    if(g.mode!=="city"||g.state!=="playing")return;
    if(escaping)run();
    if(going.length||desk()?.gate?.want)goOut(dt);
    if((time+=dt||0)<.5)return;
    const step=time;time=0;
    if(world!==g.cityWorld||!world?.jailCases&&!C.net?.guest?.())openBook();
    if(active&&active!==escaping&&(dist(player(),desk())>9||!safe()||!eligible(U.get(active))))finish();
    const met=current(),D0=desk();
    if(met&&greeted!==active&&dist(U.inmate(active).pos,D0)<4.6){greeted=active;C.citySay?.(U.inmate(active),quote(met),null,{secs:4,force:true});}
    if(D0&&!D0.breached&&world===g.cityWorld&&dist(player(),D0)<60)U.stockCell(ordered().slice(0,3).filter(r=>!U.inmate(r.id)));
    if(desk()?.breached&&dist(player(),desk().cell)<19&&!escaping)onBreach();
    for(const r of (world?.custody?.records||[])){
      if(!r.requested||!eligible(r))continue;
      if((r.requested-=step)>0)continue;
      delete r.requested;r.invited=true;dirty();C.jailCall?.(r);
    }
  });
  C.jailVisits={access,route,selected,canOrder,order,booked,choices,cost,quote,free,admit,finish,follow,openBook};
})(window.CBZ);
