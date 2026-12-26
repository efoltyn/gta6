// The active stars belong to the place that is looking for you. At a
// crossing the previous case stays on file there. Foreign warrants are
// actionable at a checkpoint, not clairvoyance for every cop on the map.
(function(C){
  "use strict";
  const g=C.game;
  let world=null, book=null, here=null, transfer=null, owner=null;
  const land=()=>C.frontier?.on&&C.frontier.lands;
  const at=p=>p&&C.landAt?.(p.x,p.z);
  function bind(){
    const w=g.cityWorld||g;
    if(w===world&&book)return;
    world=w;book=w.warrants||(w.warrants={});
    here=null;transfer=null;owner=null;
  }
  const key=id=>typeof id==="number"?land()?.id(id):id;
  function sovereign(id){
    const L=land(),i=L?L.index(id):-1;
    return i>=0?L.id(L.head(i)):id;
  }
  function wanted(id){
    bind();id=key(id);
    if(!id)return 0;
    if(id===(here||at(C.player?.pos)))return g.wanted|0;
    return book[id]?.stars|0;
  }
  function threshold(a,b){
    a=sovereign(a);b=sovereign(b);
    if(a===b)return 1;
    const L=land(),i=L?L.index(a):-1,j=L?L.index(b):-1;
    const war=C.polwar?.activeWarFor?.(a);
    if(war?.sides?.includes(b)||a==="kesh"||b==="kesh")return 6;
    if(i>=0&&j>=0){
      if(C.frontier.atWar?.(i,j))return 6;
      const R=C.frontier.realm;
      if(R.allied(i,j))return 3;
      return R.likes(i,j)<=-40?6:4;
    }
    const rel=C.relations?.get?.(a,b)||0;
    return rel<=-40?6:rel>=50?3:4;
  }
  function check(from,to){
    bind();from=key(from)||here||at(C.player?.pos);to=key(to);
    const out={wanted:wanted(to),extradite:false,source:null,heat:0};
    if(!to)return out;
    // Changing planes in a third country doesn't erase an arrest notice.
    function consider(id){
      if(!id||id===to)return;
      const stars=id===here&&transfer?transfer.local.stars:wanted(id);
      if(stars<1||stars<threshold(id,to))return;
      const heat=Math.min(3,stars); // warrant arrest, not permission to shoot
      if(!out.extradite||stars>wanted(out.source)){
        out.source=id;out.extradite=true;out.heat=heat;
      }
    }
    consider(from);
    for(const id of Object.keys(book))if(id!==from)consider(id);
    if(here!==from)consider(here);
    return out;
  }
  function snapshot(){
    return {stars:g.wanted|0,heat:g.heat||0,label:g.cityCrimeLabel||null,
      murders:g.cityMurders|0,kills:g.cityCopKills|0};
  }
  function write(id,q){
    if(!id)return;
    if(q?.stars>0||q?.heat>0)book[id]=q;
    else delete book[id];
    C.cityWorldMarkDirty?.();
  }
  function change(id){
    if(!id||here===id)return;
    if(here)write(here,transfer?transfer.local:snapshot());
    else if(!book[id]){here=id;return;}
    here=id;transfer=null;
    const q=book[id]||{};
    g.wanted=q.stars|0;g.heat=q.heat||0;g.cityCrimeLabel=q.label||null;
    g.cityMurders=q.murders|0;g.cityCopKills=q.kills|0;
    g.cityLastKnown=null;g.cityCopTarget=0;g._wantedPeak=g.wanted;
    g._copsFiredUponT=g._copWoundT=0;
    C.cityLawCrossing?.();
    C.cityHudDirty?.();
  }
  function intercept(to){
    if(g.mode!=="city"||g.busted||C.player?.dead)return false;
    bind();to=key(to);
    const p=C.player?.pos,id=at(p);
    if(!id||id!==to)return false;
    change(id);
    const q=check(null,to);
    if(q.extradite&&(!transfer||transfer.source!==q.source)){
      transfer={source:q.source,local:transfer?.local||snapshot()};
      if(q.heat>=(g.wanted|0)){
        g.wanted=q.heat;g.heat=C.CITY.starHeat[q.heat]+5;
        g.cityCrimeLabel="Extradition to "+(C.landName?.(q.source)||q.source);
      }
    }
    if(!(g.wanted>0))return false;
    g.cityLastKnown={x:p.x,z:p.z,t:C.now};
    C.cityHudDirty?.();
    return true;
  }
  // Late witness calls charge the place where the act was observed.
  function report(x,z,stars,label){
    if(g.mode!=="city"||!C.landAt)return false;
    bind();change(at(C.player?.pos));
    const id=C.landAt(x,z);
    if(!id||!here||id===here){
      if(transfer)transfer=null;
      return false;
    }
    const q=book[id]||{};
    if(stars>(q.stars|0))write(id,{...q,stars,heat:C.CITY.starHeat[stars]+5,label});
    return true;
  }
  // A warrant is served at intake. Cuffs alone (or escaping the escort)
  // do not discharge it. The custody system uses the existing county jail.
  function booked(){
    bind();
    if(transfer)write(transfer.source,null);
    write(here,null);transfer=null;owner=null;
  }
  const canDeploy=()=>g.mode!=="city"||!here||sovereign(here)==="republic";
  function mayPursue(c,suspect){
    const dest=suspect?.pos?at(suspect.pos):here;
    if(g.mode!=="city"||!dest||!c)return true;
    const L=land();
    const jurisdiction=L&&c._office!=null?L.id(c._office):
      (c._lawOrigin||(c._lawOrigin=at(c.pos)));
    return !jurisdiction||jurisdiction===dest||sovereign(jurisdiction)===sovereign(dest);
  }
  C.jurisdiction={wanted,check,intercept,report,booked,canDeploy,mayPursue,
    current:()=>here,source:()=>transfer?.source,
    convict:()=>!owner||!here||owner===here};
  C.onUpdate(32.94,()=>{
    if(g.mode!=="city"||g.state!=="playing"||g.busted||C.player?.dead||!C.player?.pos)return;
    bind();
    const id=at(C.player.pos);
    if(!id)return;
    if(!g.escapedConvict)owner=null;
    else if(!owner)owner=here||id;
    if(transfer&&!(g.wanted>0))transfer=null;
    if(id===here)return;
    // An officer who actually saw the crossing can radio the neighbouring
    // force. A back road, masked escape, or overflight leaves no sighting.
    const seen=here&&g.wanted>=3&&!g.cityMasked&&!C.player._aircraft&&
      C.cityCops?.some(c=>c.sees&&!c.dead&&c.curTarget===C.city?.playerActor&&c.pos&&
        Math.hypot(c.pos.x-C.player.pos.x,c.pos.z-C.player.pos.z)<55);
    change(id);
    if(seen)intercept(id);
  });
})(window.CBZ);
