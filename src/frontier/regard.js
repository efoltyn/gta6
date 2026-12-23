/* What a town thinks of him, and why. Nobody keeps a number: it is what he did, read from where each story keeps it, and
   whoever talks about him and whoever puts up a hand for him (chair.js) say the same thing.

     F.regard(i) -> { points: -100..100, why: [[points, what a neighbour says of it], ...] }    the heaviest first; nothing done, nothing said
     F.did(i, what)       one more thing carried or brought there, counted with the trade (goods.js, shift.js)                 */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places)return;
  const day=()=>C.dayCount?C.dayCount()|0:0,safe=(f,o)=>{try{const v=f();return v==null?o:v;}catch(e){return o;}},one=s=>F.first&&F.first[s]||{},R=()=>F.renner&&F.renner.D||{},V=()=>F.vane&&F.vane.D||{};
  const BLUFF=8,PASS=9,MILL=15,BEND=11,MESA=7,LINE=1,CAPE=4,SOUTH=12,WEST=3,ROW=13,RIVER=14;
  // ---- each thing: the town, how much, and what is said. North and desert road, the rock, the harbour, Nell, the coach
  const north=()=>one("north").s||"",desert=()=>one("desert").s||"",fifth=()=>one("fifth"),coach=()=>one("coach");
  const DID=[
    [BLUFF,()=>/letter|asked|yes|no|out|home|dead|told/.test(north())?24:0,"He drove the planks up here when nobody would."],
    [BLUFF,()=>north()==="home"?16:0,"One of ours is home. We do not ask who had the powder."],
    [MILL,()=>north()==="home"?38:0,"Caleb Reeve is home. Ask his sister who fetched him."],
    [MILL,()=>north()==="told"?-55:0,"He went to the gate, and Caleb is still in there."],
    [PASS,()=>north()==="home"?10:0,"He bought a keg here, and there was a wall less in Red Bluff. I like that."],
    [BEND,()=>one("desert").light>day()?45:0,"The lamps burn again. That was him."],
    [BEND,()=>one("desert").light&&one("desert").light<=day()?14:0,"We had light once. That was him."],
    [MESA,()=>/over|paid/.test(desert())?36:0,"He got Nora's brother out of a tin cage in the desert."],
    [MESA,()=>desert()==="dead"?-22:0,"Nora's brother was nearly home. He was the one who drove."],
    [LINE,()=>/over|paid/.test(desert())?12:0,"He took somebody past the man with the pen, and did not sell him."],
    [WEST,()=>V().light?30:0,"There is a light on the rock again."],[ROW,()=>V().light?18:0,"One sees the light from the orchard."],[CAPE,()=>V().light?8:0,"There is a light in the west again. One steers by it."],
    [WEST,()=>V().gone&&V().gone.why==="killed"?-60:0,"The old lady on the rock did not fall down the stairs."],
    [SOUTH,()=>R().gone?26:0,"Since Renner is gone a man can unload his own boat."],[CAPE,()=>R().gone?14:0,"Nobody comes for a fifth any more."],
    [SOUTH,()=>!R().gone&&(R().done||0)>=2?-10:0,"He carries envelopes for Holub."],
    [RIVER,()=>F.first&&F.first.nell==="friend"?22:0,"Ask Nell about him."],[RIVER,()=>/robbed|dead|wreck/.test(F.first&&F.first.nell||"")?-45:0,"That was Nell's truck."],[RIVER,()=>F.first&&F.first.nell==="sold"?-30:0,"He took the envelope from Nell. From Nell!"],
    [RIVER,()=>fifth().s==="stood"||fifth().s==="free"?26:0,"Three men came for Nell's window, and he was sitting there."],
    [RIVER,()=>one("quill").s==="done"?12:0,"The marshal says good morning to him, and means it."],
    [RIVER,()=>coach().kind!=null?12:0,"He paid eighty dollars so that old Mrs. Amery keeps her ring."],
    [RIVER,()=>coach().free?20:0,"My sister was in that coach. She would not be here."],[RIVER,()=>coach().rob!=null?-34:0,"He had them stand in the road with their hands up, the whole coach."]];
  // what the ones who know him by sight say: only those who are alive, whichever bench it is (locals.js: "4:7", "keeper:4:the galley")
  function faces(i){const M=F.data&&F.data.locals||{};let n=0;for(const k in M){const r=M[k],t=/^(?:keeper:)?(\d+):/.exec(k);if(t&&+t[1]===i&&r&&!r.dead&&(r.n||0)>=3)n++;}return n;}
  const NUM=["","one","two","three","four","five","six"];
  F.did=(i,what)=>{const d=F.data;if(!d||!(i>=0))return;const T=d.trade||(d.trade={}),B=T.did||(T.did={}),q=B[i]||(B[i]={});q[what]=(q[what]||0)+1;};
  function town(i){
    const L=[],add=(n,s)=>{if(n)L.push([Math.round(n),s]);},q=F.data&&F.data.trade&&F.data.trade.did&&F.data.trade.did[i]||{};
    for(const [t,f,s] of DID)if(t===i)add(safe(f,0),s);
    // they came for his house, here (comers.js): it is what he did about it that counts
    let met=0,held=0,lost=0;for(const q of one("comers").log||[])if(q[1]===i&&day()>q[0]){if(/stopped|turned/.test(q[4]))met++;else if(q[4]==="held")held++;else if(q[4]==="lost")lost++;}
    if(met)add(Math.min(28,met*14),"They were on their way here, and he stood in the road.");if(held)add(Math.min(14,held*7),"They came for his house in the night, and he sent them home.");if(lost)add(-Math.min(16,lost*8),"There was shooting because of him, and now we have the others.");
    const n=faces(i);if(n)add(Math.min(28,n*4),"I know him. He is about here a good deal.");
    // what he brought, and what there was none of before he came; what he carried like anybody else
    let short=null,all=0;for(const k in q){if(k==="carried")continue;const none=/^no:/.test(k);if(none){if(!short||q[k]>q[short])short=k;}else all+=q[k];}
    if(short&&F.GOODS&&F.GOODS[short.slice(3)])add(Math.min(24,10+q[short]*5),"There was no "+F.GOODS[short.slice(3)].n.replace(/^prison /,"")+" in this town, and he brought some.");if(all)add(Math.min(18,all*1.2),"Half of what is on that shelf he carried in.");
    if(q.carried)add(Math.min(14,q.carried*.6),"He has carried crates here with his own two hands.");
    const bad=F.badName&&safe(()=>F.badName(i),null);if(bad)add(-40,"And who robbed "+bad+"?");
    const S=F.towns&&F.towns[i]&&F.towns[i].shops||[],pay=C.cityRacketMine?S.filter(l=>safe(()=>C.cityRacketMine(l),false)).length:0;if(pay)add(-Math.min(30,6+pay*5),pay>1?(NUM[Math.min(6,pay)]||"six").replace(/^./,c=>c.toUpperCase())+" shops pay him, so that nothing happens to them.":"One of the shops pays him, so that nothing happens to it.");
    if((F.plots||[]).some((p,k)=>F.data&&Number.isInteger(F.data.deeds[k])&&Math.hypot(p.x-F.places[i][1],p.z-F.places[i][2])<420))add(14,"He built here. He could have built anywhere.");
    return L.sort((a,b)=>Math.abs(b[0])-Math.abs(a[0]));
  }
  F.regard=i=>{const why=town(i);return{points:Math.max(-100,Math.min(100,why.reduce((s,q)=>s+q[0],0))),why};};
})(window.CBZ);
