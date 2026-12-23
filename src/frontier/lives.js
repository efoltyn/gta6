/* Whose life it is. What Nell, Renner, the old lady on the rock and everybody on a bench know, they know of the Settler; and it is
   kept with the land (F.data), not with him. Somebody else who begins here (a President, a pilot) is nobody they have met.

     F.asLife(id)     from now on it is this one's ("exec" is the Settler): what the other had is laid by, and what this one had is
                      brought out again, or there is nothing yet. -> true if it was somebody else's
     F.lifeNow()      whose it is                                                                                              */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F)return;
  const KEYS=["first","renner","vane","locals","heard","trade","dogs"],copy=o=>o==null?null:JSON.parse(JSON.stringify(o)),SETTLER="exec";
  F.lifeNow=()=>F.data&&F.data.life||SETTLER;
  F.asLife=id=>{
    const d=F.data;id=id||SETTLER;if(!d||F.lifeNow()===id)return false;
    const L=d.lives||(d.lives={}),was=L[F.lifeNow()]={};for(const k of KEYS)if(d[k]!=null)was[k]=copy(d[k]);
    const has=L[id]||null;delete L[id];d.life=id;if(F.anewAll)F.anewAll();if(F.firstAs)F.firstAs(has&&has.first);
    if(has)for(const k of KEYS){if(k==="first"||has[k]==null)continue;const q=copy(has[k]),P=F[k];
      // (Renner's and the rock's books are one object their files hold on to: it is filled, not replaced)
      if((k==="renner"||k==="vane")&&P&&P.D&&P.base){for(const n in P.D)delete P.D[n];Object.assign(P.D,q);d[k]=P.D;}else d[k]=q;}
    if(F.save)try{F.save();}catch(e){}return true;
  };
})(window.CBZ);
