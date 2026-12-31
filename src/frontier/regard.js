/* What a town thinks of him, and why. Nobody keeps a number: it is what he did, read from where each story keeps it, and
   whoever talks about him and whoever puts up a hand for him (chair.js) say the same thing.

     F.regard(i) -> { points: -100..100, why: [[points, what a neighbour says of it], ...] }    the heaviest first; nothing done, nothing said
     F.did(i, what)       one more thing carried or brought there, counted with the trade (goods.js, shift.js)                 */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places)return;
  const day=()=>C.dayCount?C.dayCount()|0:0,safe=(f,o)=>{try{const v=f();return v==null?o:v;}catch(e){return o;}},one=s=>F.first&&F.first[s]||{},R=()=>F.renner&&F.renner.D||{},V=()=>F.vane&&F.vane.D||{};
  const BLUFF=8,PASS=9,MILL=15,MESA=7,CAPE=4,SOUTH=12,WEST=3,RIVER=14;
  // ---- each thing: the town, how much, and what is said. The two brothers, the old lady, the harbour, the truck, the coach
  const north=()=>one("north").s||"",desert=()=>one("desert").s||"",coach=()=>one("coach");
  const DID=[
    [BLUFF,()=>north()==="home"?16:0,"Caleb Reeve got out, and I've got a pretty good idea who helped."],
    [MILL,()=>north()==="home"?38:0,"He's the one who got Caleb Reeve out. Ask Caleb's sister."],
    [MILL,()=>north()==="told"?-55:0,"He ratted out the Reeves. Caleb's still in there because of him."],
    [PASS,()=>north()==="home"?10:0,"He bought explosives here, and the next day there was a hole in the prison wall. I like him."],
    [MESA,()=>desert()==="home"?36:0,"He got Nora's brother away from those militia guys."],
    [MESA,()=>desert()==="dead"?-22:0,"He was driving when Nora's brother got killed."],
    [WEST,()=>V().gone&&V().gone.why==="killed"?-60:0,"He killed that old lady out by the lighthouse."],
    [SOUTH,()=>R().gone?26:0,"I can finally run my boat without paying Renner."],[CAPE,()=>R().gone?14:0,"Nobody's shaking us down anymore, thanks to him."],
    [SOUTH,()=>!R().gone&&(R().done||0)>=2?-10:0,"He's a bagman for Holub."],
    [RIVER,()=>F.first&&F.first.load==="done"?22:0,"He got Dana's truck through with two guys chasing it."],[RIVER,()=>/robbed|dead|wreck/.test(F.first&&F.first.load||"")?-45:0,"He lost Dana Marsh's truck."],
    [RIVER,()=>one("quill").s==="done"?12:0,"The marshal likes him, and the marshal doesn't like anybody."],
    [RIVER,()=>coach().kind!=null?12:0,"He paid those robbers eighty dollars so Mrs. Amery could keep her ring."],
    [RIVER,()=>coach().free?20:0,"My sister was on that bus. He saved her life."],[RIVER,()=>coach().rob!=null?-34:0,"He robbed a whole bus full of people."]];
  // what the ones who know him by sight say: only those who are alive, whichever bench it is (locals.js: "4:7", "keeper:4:the galley")
  function faces(i){const M=F.data&&F.data.locals||{};let n=0;for(const k in M){const r=M[k],t=/^(?:keeper:)?(\d+):/.exec(k);if(t&&+t[1]===i&&r&&!r.dead&&(r.n||0)>=3)n++;}return n;}
  const NUM=["","one","two","three","four","five","six"];
  F.did=(i,what)=>{const d=F.data;if(!d||!(i>=0))return;const T=d.trade||(d.trade={}),B=T.did||(T.did={}),q=B[i]||(B[i]={});q[what]=(q[what]||0)+1;};
  function town(i){
    const L=[],add=(n,s)=>{if(n)L.push([Math.round(n),s]);},q=F.data&&F.data.trade&&F.data.trade.did&&F.data.trade.did[i]||{};
    for(const [t,f,s] of DID)if(t===i)add(safe(f,0),s);
    // they came for his house, here (comers.js): it is what he did about it that counts
    let met=0,held=0,lost=0;for(const q of one("comers").log||[])if(q[1]===i&&day()>q[0]){if(/stopped|turned/.test(q[4]))met++;else if(q[4]==="held")held++;else if(q[4]==="lost")lost++;}
    if(met)add(Math.min(28,met*14),"He stopped a truckload of gang members before they got here.");if(held)add(Math.min(14,held*7),"A gang tried to move in here and he fought them off.");if(lost)add(-Math.min(16,lost*8),"A gang came here looking for him, and now we're stuck with them.");
    const n=faces(i);if(n)add(Math.min(28,n*4),"I see him around here all the time. He's a nice guy.");
    // what he brought, and what there was none of before he came; what he carried like anybody else
    let short=null,all=0;for(const k in q){if(k==="carried")continue;const none=/^no:/.test(k);if(none){if(!short||q[k]>q[short])short=k;}else all+=q[k];}
    if(short&&F.GOODS&&F.GOODS[short.slice(3)])add(Math.min(24,10+q[short]*5),"We couldn't get any "+F.GOODS[short.slice(3)].n.replace(/^prison /,"")+" in this town until he started bringing it.");if(all)add(Math.min(18,all*1.2),"Half the stuff in that store is there because he brought it.");
    if(q.carried)add(Math.min(14,q.carried*.6),"He's a hard worker. I've seen him hauling crates all day.");
    const bad=F.badName&&safe(()=>F.badName(i),null);if(bad)add(-40,"Didn't he rob "+bad+"?");
    const S=F.towns&&F.towns[i]&&F.towns[i].shops||[],pay=C.cityRacketMine?S.filter(l=>safe(()=>C.cityRacketMine(l),false)).length:0;if(pay)add(-Math.min(30,6+pay*5),pay>1?(NUM[Math.min(6,pay)]||"six").replace(/^./,c=>c.toUpperCase())+" shops have to pay him protection money.":"One of the shops has to pay him protection money.");
    if((F.plots||[]).some(p=>p.building&&Math.hypot(p.x-F.places[i][1],p.z-F.places[i][2])<420))add(14,"He could've built his house anywhere, and he built it here.");
    return L.sort((a,b)=>Math.abs(b[0])-Math.abs(a[0]));
  }
  F.regard=i=>{const why=town(i);return{points:Math.max(-100,Math.min(100,why.reduce((s,q)=>s+q[0],0))),why};};
})(window.CBZ);
