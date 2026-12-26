// The plot ledger owns both improvements. A cellar does not use the surface
// building slot. The first three survey plan numbers are in old saves.
(function(C){
  "use strict";
  if(!C)return;
  const catalog=[
    {floors:1,cost:450,title:"Cabin"}, {floors:6,cost:5500,title:"Apartments"},
    {floors:24,cost:32000,title:"Skyscraper"}, {floors:2,cost:14500,title:"Mansion",kind:"mansion"},
    {floors:16,cost:46500,title:"Glass Tower",kind:"tower"}
  ];
  const below=4800,rooms=new Map(),amount=n=>"$"+n.toLocaleString("en-US");
  const P=C.cityPlots, pos=()=>C.player?.pos, arena=()=>C.city?.arena||C.frontier?.arena;
  const owns=p=>!!p&&P?.byId(p.id)===p;
  function plotOf(s){
    const lot=C.cityZillow?.recById?.(s.id)?.lot;
    return lot&&P?.ofLot(lot);
  }
  function notify(msg){C.city?.note?.(msg,3);}
  function commit(){ P?.save(); C.cityWorldCommit?.(); C.cityHudDirty?.(); }
  function sideOf(p){return p.lot.survey?.side ?? p.lot.side ?? [0,3,1,2][p.front.side];}
  function site(p){
    const side=sideOf(p);
    return {id:p.id,x:p.center.x,z:p.center.z,nx:[0,0,-1,1][side],nz:[-1,1,0,0][side],side};
  }
  function access(p){
    const s=site(p);
    if(p.data.cellar?.side!=null){
      const side=p.data.cellar.side;
      return {...s,side,nx:[0,0,-1,1][side],nz:[-1,1,0,0][side]};
    }
    if(!C.cityLair?.canBuild||C.cityLair.canBuild(s))return s;
    // A sloping verge may preclude an entrance on one side of a level plot.
    for(let side=0;side<4;side++){
      if(side===s.side)continue;
      const alt={...s,side,nx:[0,0,-1,1][side],nz:[-1,1,0,0][side]};
      if(C.cityLair.canBuild(alt))return alt;
    }
    return null;
  }
  function reserved(p,r){
    if(!p.lot?.isLandParcel)return false;
    const b=p.lot.survey?.building || p.lot._raised, {x,z}=p.center;
    const overlaps=(cx,cz,w,d)=>r.minX<cx+w/2&&r.maxX>cx-w/2&&r.minZ<cz+d/2&&r.maxZ>cz-d/2;
    if(b&&overlaps(x,z,b.w+1,b.d+1))return true;
    if(!p.data.cellar)return false;
    const {nx,nz}=access(p)||site(p);
    return overlaps(x+16.5*nz+6*nx,z-16.5*nx+6*nz,nx?17:5,nx?5:17);
  }
  function near(p){
    const v=pos();
    return v&&Math.hypot(v.x-p.center.x,v.z-p.center.z)<=46;
  }
  function canStart(p){
    return owns(p)&&p.lot.isLandParcel&&!p.data.sale&&!p.lot._raised&&!p.lot.survey?.building&&
      !C.compoundKit?.piecesOn?.(p)?.some(x=>x?.alive);
  }
  function raise(A,s,k){
    const plan=catalog[k];
    if(!A||!plan||!C.cityMakeBuilding)return null;
    const {x,z,side}=s,n=plan.floors,house=n<=2;
    const style=plan.kind&&C.cityEstate?.plan(plan.kind,x,z,side);
    if(plan.kind&&!style)return null;
    const {w,d,color,opts}=style||{w:house?14:26,d:house?12:24,color:house?0xe0b878:0xb4c7cd,
      opts:{facade:house?"house":"office",stairs:!house,dress:{style:n>6?"artdeco":"stone"}}};
    const b=C.cityMakeBuilding(A.root,x,z,w,d,n,color,side,opts);
    if(!b)return null;
    b.name=s.label+" "+plan.title;
    b.side=side;
    const D=b.localDoor;
    b.door=D?{x:x+D.x,z:z+D.z,nx:D.nx,nz:D.nz}:
      {x:x+s.nx*(w/2-1.6),z:z+s.nz*(d/2-1.6),nx:-s.nx,nz:-s.nz};
    const lot={cx:x,cz:z,w:s.w||48,d:s.d||48,building:b,kind:"residence",wealth:plan.kind?1:.6,i:s.i,j:0};
    if(house)C.cityHouse?.furnish(b,lot);
    else {
      C.cityLiftPick?.(b);
      C.cityLiftBuild?.(lot);
      (A.elevatorLots||(A.elevatorLots=[])).push(lot);
      // Use the apartment planner on every landing. It preserves the
      // stairwell and lift, registers beds and switches, and streams dressing.
      for(let f=0;f<n;f++)C.cityFurnishApartment?.(b,f*(b.FH||3.2),((x|0)+3*(z|0))^(f*7));
    }
    if(style)C.cityEstate.dress(b,plan.kind);
    b._projectLot=lot;
    C.markCollidersDirty?.();
    return b;
  }
  function place(p,k){
    const lot=p.lot;
    if(lot._raised)return lot._raised;
    const b=raise(arena(),Object.assign(site(p),{w:lot.w,d:lot.d,label:p.name,i:2000+Math.round(lot.cx)}),k);
    if(b)lot._raised=b;
    return b;
  }
  function build(p,k){
    const o=catalog[k];
    if(!o||!canStart(p)||!near(p))return false;
    if(p.lot.survey)return C.frontier.construct(p.lot.survey,k);
    if(C.game.cash<o.cost){notify("Bring "+amount(o.cost)+" in cash");return false;}
    if(!place(p,k))return false;
    p.data.project=k; C.game.cash-=o.cost; commit(); notify(o.title+" complete"); return true;
  }
  function remove(id){
    const old=rooms.get(id);
    if(old){old.live.dispose();rooms.delete(id);}
  }
  function mount(p){
    if(!C.cityLair||!arena()?.root)return null;
    const old=rooms.get(p.id);
    if(old?.plot===p&&old.root===arena().root)return old.live;
    remove(p.id);
    const entry=access(p);
    if(!entry)return null;
    const live=C.cityLair.build(arena().root,entry);
    if(live)rooms.set(p.id,{plot:p,live,side:entry.side,root:arena().root});
    return live;
  }
  function canDig(p){
    return !!C.cityLair&&canStart(p)&&Math.min(p.lot.w,p.lot.d)>=42&&!p.data.cellar;
  }
  function dig(p){
    if(!canDig(p)||!near(p))return false;
    if(!(C.game.cash>=below)){notify("Bring "+amount(below)+" in cash");return false;}
    const live=mount(p);
    if(!live){notify("No clear approach to the ramp");return false;}
    p.data.cellar={cash:0,ammo:{},side:rooms.get(p.id).side};
    C.game.cash-=below; commit();
    route(live.entry,"Lair entrance");notify("Lair ready. Enter from the side yard.");return true;
  }
  function route(at,name){
    if(C.fullMap?.setWaypoint)C.fullMap.setWaypoint(at.x,at.z,name,{exact:true});
    else C.citySetWaypoint?.(at.x,at.z,name);
  }
  // Use the current weapon's own reserve. A switch of gun may not turn
  // handgun rounds into rockets, or unload a round from the magazine.
  const weapon=()=>C.fps?.weapon, rounds=()=>C.fps?.reserves?.[weapon()]||0;
  const gun=()=>C.cityHasGun?.()&&Number.isInteger(weapon())&&C.fps?.reserves&&C.fpsAddAmmo;
  function byLocker(t){
    const v=pos(),s=t.pos;
    return !!v&&owns(t.plot)&&rooms.get(t.plot.id)?.live.stash===s&&Math.hypot(s.x-v.x,s.z-v.z)<2.8&&Math.abs(v.y-s.y)<2.3;
  }
  function transfer(t,what,out){
    if(!byLocker(t))return false;
    const box=t.plot.data.cellar;
    if(what==="cash"){
      const n=Math.min(1000,Math.floor(out?box.cash:C.game.cash));
      if(!(n>0))return false;
      const d=out?n:-n;
      C.game.cash+=d;box.cash-=d;
    }else{
      if(!gun())return false;
      const k=weapon(),inBox=box.ammo[k]||0,n=Math.min(60,out?inBox:rounds());
      if(!(n>0))return false;
      const d=out?n:-n;
      C.fpsAddAmmo(d);box.ammo[k]=inBox-d;
    }
    commit();return true;
  }
  const locker={id:"lair-locker",kind:"lair-locker",radius:2.8,near:2.5,thumb:true,
    find(x,z){
      for(const {plot,live} of rooms.values()){
        const s=live.stash;
        if(Math.abs(x-s.x)>2.8||Math.abs(z-s.z)>2.8)continue;
        const t={plot,pos:s,x:s.x,z:s.z,name:"Locker"};
        if(byLocker(t))return t;
      }
      return null;
    },
    options:["cash","ammo"].flatMap(what=>[false,true].map(out=>{
      const count=t=>what==="cash"?Math.min(1000,Math.floor(out?t.plot.data.cellar.cash:C.game.cash)):
        gun()?Math.min(60,out?t.plot.data.cellar.ammo[weapon()]||0:rounds()):0;
      return {id:"locker-"+what+"-"+(out?"take":"store"),slot:out?"f":"e",prio:7,campaignSafe:true,
        label:t=>(out?"Take ":"Store ")+(what==="cash"?amount(count(t)):count(t)+" rounds"),
        canShow:t=>byLocker(t)&&count(t)>0,onSelect:t=>transfer(t,what,out)};
    }))
  };
  C.interactions?.registerZone(locker);
  C.interactions?.describe?.(locker.kind,t=>({label:"Lair locker",note:amount(t.plot.data.cellar.cash)+" · "+(t.plot.data.cellar.ammo[weapon()]||0)+" rounds"}));
  function actions(p,onlyBasement){
    if(!owns(p)||!p.lot.isLandParcel)return [];
    const list=[];
    function choice(label,fn){
      list.push({label,run(){
        if(!owns(p))return {ok:false,msg:"Deed required."};
        if(!near(p)){route(p.front,p.name);return {ok:false,msg:"GPS set to "+p.name+"."};}
        const ok=!!fn();return {ok,msg:ok?"Work complete.":"Check the space and cash needed."};
      }});
    }
    if(!onlyBasement&&canStart(p))for(const k of [3,4])choice("Build "+catalog[k].title+" ("+amount(catalog[k].cost)+")",()=>build(p,k));
    if(canDig(p))choice("Underground lair ("+amount(below)+")",()=>dig(p));
    if(p.data.cellar)list.push({label:"Find lair entrance",run(){
      const room=owns(p)&&rooms.get(p.id)?.live;
      if(room)route(room.entry,"Lair entrance");
      return {ok:!!room,msg:room?"GPS set to the side entrance.":"No access."};
    }});
    return list;
  }
  function restore({type,plot}){
    if(type==="sell"){remove(plot.id);return;}
    if(!plot.lot.isLandParcel||!owns(plot))return;
    if(plot.data.cellar)mount(plot);
    if(!plot.lot.survey&&catalog[plot.data.project])place(plot,plot.data.project);
  }
  P?.onChange(restore);
  P?.addPanelSection(p=>({rows:actions(p,!!p.lot.survey).map(a=>({buttons:[{label:a.label,onClick:a.run}]}))}));
  C.cityProjects={catalog,raise,build,canStart,canDig,dig,plotOf,actions,reserved,reset(){for(const id of rooms.keys())remove(id);}};
})(window.CBZ);
