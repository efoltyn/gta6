/* Going into the prison from outside, and whoever is held there.

   WHO IS HELD (city/custody.js: everybody the police took in this country) stands in the yard among the
   others whenever the jail is up, whoever our man is there. He comes along when told to, and if he is beside
   him when he gets out, he is out too, and wanted.

   THE DOOR. The officer before the south port has two or three words for whoever comes up:
     Visit <name>    weapons stay with him; the visiting room, the glass between them. There one can pay his bail.
     Go in           said to a colleague: only to a man in a prison officer's uniform nobody has seen through.
   And without a word: a charge on a port's outer door, or on the wall (prison.js), and one walks in with whatever one
   carries. The door lies before its frame, the wall stands open on the inside as well (jail.js), till he is far away again.

     F.jailHeld()    the records of those held here            (jail.js: C.jailHost.enter({as, at, who}))   */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const g=C.game,H=()=>C.jailHost,PORTS=[-50,0,50],FACE=135,ROOM={x:76,z:112.4},GLASS={x:76,z:108.2},DOOR=[60,113,102,127],OPEN_S=180;
  const J=()=>(F.prisons||[]).find(q=>q.A===(C.city&&C.city.arena)),CU=()=>C.custody,first=r=>String(r.name||"").split(" ")[0],$=n=>"$"+Math.round(n).toLocaleString("en-US");
  F.jailHeld=()=>{const L=CU()&&CU().held?CU().held():[];return L.filter(r=>r.agency!=="gang"&&r.name&&r.gender!=="f")                       /* (a men's prison) */;};
  const bail=r=>2500*(1+(r.charges||[]).length)+(r.status==="convicted"?7500:0);
  let men=[],who=null;                                                 // { n, r } the held in the yard; the one behind the glass

  // ---- the jail is up: they are in it (jail.js calls this when he is in)
  F.jailFill=o=>{
    men=[];who=null;if(!C.spawnJailNpc)return;const L=F.jailHeld(),pick=o&&o.who;if(pick)L.sort((a,b)=>(b.id===pick)-(a.id===pick));
    L.slice(0,6).forEach((r,i)=>{
      const seat=pick===r.id,at=seat?[GLASS.x,GLASS.z]:[-14+i*5,34+(i%2)*4],look=C.heritageRoll?C.heritageRoll():{};let n=null;
      try{n=C.spawnJailNpc({pos:at,region:seat?[at[0]-.3,at[0]+.3,at[1]-.2,at[1]+.2]:[-24,24,2,46],role:"inmate",speed:1.8,forceNeutral:true,skin:look,data:{name:r.name}});}catch(e){console.error("[jail] held",e);}
      if(!n)return;n._held=r.id;if(seat){n.pause=1e9;n.group.rotation.y=0;who={n,r,said:false};}men.push({n,r});
    });
    if(C.prisonOutfitSyncNow)C.prisonOutfitSyncNow();
  };
  // he is out: whoever of them (or of his own men in there) stood by him is out as well
  F.jailWith=()=>{const p=C.player.pos,L=C.prisonCrew?C.prisonCrew.withYou(16):[];return L.map(n=>({name:n.data&&n.data.name||"",held:n._held||null,dx:n.group.position.x-p.x,dz:n.group.position.z-p.z}));};
  F.jailOut=L=>{
    const p=C.player.pos;for(const m of L||[]){
      if(m.held&&CU())try{CU().release(m.held,{how:"escaped",body:false});}catch(e){}
      const b=C.cityPostNpc&&C.cityPostNpc(p.x+Math.max(-4,Math.min(4,m.dx||1.5)),p.z+Math.max(-1,Math.min(5,m.dz)),{job:"laborer",archetype:"laborer",outfit:"inmate",src:"jail:out"});
      if(!b)continue;if(m.name){b.name=m.name;b.nameKnown=true;}b.npcWanted=2;if(C.cityErrand&&C.cityErrand.free)C.cityErrand.free(b);b.state="flee";if(C.citySay)try{C.citySay(b,"I owe you one.",null,{secs:2.6,force:true});}catch(e){}
    }
  };
  C.prisonHeldFollow=a=>{if(!a||!a._held||!C.prisonCrew)return false;const ok=C.prisonCrew.enlist(a);if(C.prisonSay)C.prisonSay(a,ok?"Right behind you.":"You got enough people.",{force:true,secs:2});return ok;};
  C.prisonHeldFree=a=>!!(a&&a._held&&C.prisonCrew&&!C.prisonCrew.has(a)&&!(who&&who.n===a));

  // ---- the visiting room
  C.jailVisitBail=()=>{if(!who)return false;const c=bail(who.r);if((g.cash||0)<c)return false;g.cash-=c;try{CU().release(who.r.id,{how:"bail"});}catch(e){}if(C.prisonSay)C.prisonSay(who.n,"I won't forget it.",{force:true,secs:2.6});who.paid=true;who.r=null;if(C.cityHudDirty)C.cityHudDirty();return true;};
  C.jailVisitLeave=()=>{if(!H().on||H().as!=="visitor")return false;return H().home();};
  const inRoom=p=>p.x>DOOR[0]&&p.x<DOOR[1]&&p.z>DOOR[2]&&p.z<DOOR[3]&&p.y<2;
  F.jailPass=()=>!!(H().on&&H().as==="visitor"&&inRoom(C.player.pos));
  C.onUpdate(40.62,()=>{
    const h=H();if(!h||!h.on||h.as!=="visitor"||h.busy()||!C.prisonPrompt||g.state!=="playing")return;const p=C.player.pos;if(!inRoom(p))return;
    if(who&&!who.paid&&Math.abs(p.x-GLASS.x)<2&&p.z<113.4){
      if(!who.said){who.said=true;if(C.prisonSay)C.prisonSay(who.n,"Get me out of here.",{force:true,secs:3});}
      const c=bail(who.r);if((g.cash||0)>=c){C.prisonPrompt("jail-bail","@jailVisitBail","Pay bail "+$(c),{at:{x:GLASS.x,y:1.15,z:110.6},key:"e",bind:true,d2:.5,noReach:true});return;}
    }
    if(p.x<67&&Math.abs(p.z-115)<4)C.prisonPrompt("jail-home","@jailVisitLeave","Leave",{at:{x:62.4,y:1.3,z:115},key:"e",bind:true,d2:1,noReach:true});
  });

  // ---- before the port, in the country
  const officer=()=>{const q=J(),p=q&&q.guards[3]&&q.guards[3].ped;return p&&!p.dead&&!(p.ko>0)&&p.pos?p:null;},uniform=()=>g.cityOutfitId==="corrections"&&!!C.cityDisguise&&!!(C.cityDisguise()||{}).trusted;
  const go=o=>{if(!H()||!H().takes()||H().busy())return false;C.blackCut("",()=>H().enter(o),700);return true;};
  const calm=()=>(g.wanted|0)<1&&H()&&H().takes()&&!C.player.driving;
  const visit=i=>({id:"jail-visit"+i,slot:["e","q","r"][i],prio:14-i,label:()=>{const r=F.jailHeld()[i];return r?"Visit "+first(r):"";},canShow:()=>calm()&&!uniform()&&!!F.jailHeld()[i],onSelect:()=>{const r=F.jailHeld()[i];if(r)go({as:"visitor",at:ROOM,who:r.id});}});
  const WORDS={id:"jaildoor",kind:"jaildoor",prio:13,list:(c,x,z)=>{const p=officer();return p&&Math.hypot(p.pos.x-x,p.pos.z-z)<4.6?[{ped:p,x:p.pos.x,y:1.2,z:p.pos.z}]:null;},reach:()=>5,dot:()=>-.3,name:()=>"",
    verbs:[visit(0),visit(1),visit(2),{id:"jail-in",slot:"e",prio:15,label:()=>"Go in",canShow:()=>calm()&&uniform(),onSelect:()=>go({as:"guard",at:{x:0,z:118}})}]};
  // a charge on an outer door: it stands open for three minutes, and one walks in
  const open=new Map();let wired=false,hook=false,acc=0;
  function blast(){
    if(hook||typeof C.cityExplosion!=="function")return;hook=true;const was=C.cityExplosion,now=function(x,z,o){const r=was.apply(this,arguments);try{const q=J();if(q&&g.mode==="city"&&!((o&&o.y||0)>4))for(const X of PORTS)if(Math.hypot(x-q.o.x-X,z-q.o.z-FACE)<Math.min(6,(o&&o.radius||6)*.7)){open.set(X,OPEN_S);F.portDoor(q,PORTS.indexOf(X),true);if(o&&o.byPlayer&&C.cityCrime)C.cityCrime(700,{x,z,type:"bombing",instant:true});if(C.cityAlarm)C.cityAlarm(x,z,120,1);}}catch(e){console.error("[jail door]",e);}return r;};Object.assign(now,was);C.cityExplosion=now;
  }
  C.onUpdate(41.94,dt=>{
    if(g.mode!=="city"||(acc+=dt)<.2)return;const t=acc;acc=0;const q=J(),P=C.player;if(!q||!P||!P.pos)return;blast();
    if(!wired&&F.fixtures&&C.interactions&&C.interactions.registerFixtures){wired=true;F.fixtures(WORDS);}
    const lx=P.pos.x-q.x,lz=P.pos.z-q.z,far=Math.max(Math.abs(lx),Math.abs(lz))>330,free=!P.driving&&!P.dead&&P.pos.y<3;
    for(const [X,s] of open){if(s<=t&&far){open.delete(X);F.portDoor(q,PORTS.indexOf(X),false);continue;}open.set(X,Math.max(0,s-t));if(free&&Math.abs(P.pos.x-q.o.x-X)<1.3&&Math.abs(P.pos.z-q.o.z-FACE)<1.1){go({as:"intruder",at:{x:X,z:118}});return;}}
    // through the wall where it is down: a step past its line, and he stands where he stands
    if(free&&q.hole&&Math.abs(lx)<F.prisonPlan.w-.4&&Math.abs(lz)<F.prisonPlan.d-.4)go({as:"intruder",at:{x:Math.max(-122,Math.min(122,P.pos.x-q.o.x)),z:Math.max(-114,Math.min(126,P.pos.z-q.o.z))}});
  });
  F.jailDoor={open,men:()=>men,visited:()=>who};
})(window.CBZ);
