/* Vane Rock lives by the tide, and so does whoever is on it.

     F.vaneLife(S)    estate_west.js calls it once                                         */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const P=F.vane,g=C.game||{},hour=()=>C.cityHour?C.cityHour():12;
  F.vaneLife=S=>{P.life={S,tide:-1};if(C.onUpdate)C.onUpdate(41.87,tick);};
  /* The sea does not rise, the causeway goes down: from the shore it is the same. Whoever stands on it
     has the water at his ankles, then at his knees, then swims; a car left on it is lost to the bay. */
  function tide(L,k){if(Math.abs(k-L.tide)<.002)return;L.tide=k;const w=L.S.way,y=P.way.top+(P.way.low-P.way.top)*k;w.t=k;w.g.position.y=y;w.g.updateMatrixWorld(true);w.pl.top=y+.02;}
  function tick(){
    const L=P.life,p=C.player&&C.player.pos;if(!L||!L.S.way||!p||g.mode&&g.mode!=="city"||Math.abs(p.x-P.x)>900||Math.abs(p.z-P.z)>900)return;
    tide(L,F.vaneTide(hour()));
  }
})(window.CBZ);
