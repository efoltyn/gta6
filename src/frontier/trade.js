/* What each town makes, and what it is short of. (The numbers; the crates are goods.js, who wants them off you is roadmen.js)

   Fifteen towns had the same shops with the same full shelves, and nothing in the one was worth more in the other. Now each
   makes one thing: apples, planks, powder, copper, fuel. It stands in crates where it is made, a dozen a day, and the towns
   that do not make it eat two or three crates of it between one morning and the next. Lorries bring some. What nobody has
   brought is not on the shelf there (CBZ.shopShort, city/nightgoods.js), and a keeper with an empty shelf pays well.

   THE PRICE is one number out of one number: how many crates the town has.
       none          one and six tenths of what it is worth
       each one more seven in a hundred less, and never under half
   So the first town pays best, the fourteenth crate is worth a third of the first, and one drives on. At night, when nobody
   brings anything, a third more.

     F.GOODS               id -> what it is
     F.tradeTurn(B, day)   the nights since then, over a book; a pure step
     F.tradePrice(h, n, night)   what crate n (0 the first) brings where there are h; pure
     F.trade.want(i)       [{ id, have, pay }] what town i is short of, dearest first
     F.trade.pays(i, id, n, night)   for n crates, all of them
     F.trade.sold(i, id, n) / .bought(i, n) / .left(i)
     F.trade.short(i, ware)    nobody has brought what this ware is made of
   Kept with the life: F.data.trade { day, have: [{ id: crates }], made: [left today] }                                   */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.places)return;
  // from: the town. cost: a crate where it is made. worth: elsewhere. eats: whose shelf. wares: what is missing there without it. kg; how: the look of it
  const G=F.GOODS={
    apples:  {n:"apples",       one:"a crate of apples",        from:13,cost:8,  worth:25, kg:18,eats:["food","store"],      wares:["Apple","Orange","Banana"],how:"apples"},
    fish:    {n:"fish",         one:"a box of fish",            from:4, cost:18, worth:40, kg:22,eats:["food","bar","store"],wares:["Fresh Fish","Prawns","Crab","Fried Fish"],how:"fish",spoil:14},
    planks:  {n:"planks",       one:"a bundle of planks",       from:15,cost:20, worth:46, kg:34,eats:["hardware"],          wares:["Hatchet","Pickaxe","Shovel","Ladder"],how:"planks",burn:1},
    honey:   {n:"honey",        one:"a crate of honey",         from:10,cost:26, worth:56, kg:20,eats:["food","store","pharmacy"],wares:["Honey"],how:"jars",tone:0xd9962e},
    cheese:  {n:"cheese",       one:"a crate of cheese",        from:2, cost:30, worth:64, kg:24,eats:["food","store"],      wares:["Cheese","Fondue","Pizza Slice"],how:"rounds",spoil:40},
    boots:   {n:"prison boots", one:"a case of prison boots",   from:8, cost:34, worth:70, kg:16,eats:["clothing"],          wares:["Work boots, square toe","Sneakers","Jordans"],how:"case",tone:0x4a3a2c},
    copper:  {n:"scrap copper", one:"a tub of scrap copper",    from:11,cost:40, worth:80, kg:40,eats:["pawn","electronics"],wares:["Batteries","Phone Charger"],how:"scrap"},
    fuel:    {n:"fuel",         one:"a drum of fuel",           from:7, cost:52, worth:92, kg:46,eats:["gas"],               wares:["Gas Can","Motor Oil"],how:"drum",burn:2},
    parts:   {n:"car parts",    one:"a case of car parts",      from:3, cost:68, worth:112,kg:36,eats:["chop","gas"],        wares:["Toolbox"],how:"case",tone:0x3d5566},
    army:    {n:"army goods",   one:"a chest of army goods",    from:6, cost:80, worth:128,kg:28,eats:["clothing","guns"],   wares:["Beanie","Cargo Pants","Body Armor"],how:"chest"},
    tequila: {n:"tequila",      one:"a crate without stamps",   from:1, cost:94, worth:150,kg:22,eats:["bar","store"],       wares:["Whiskey","Vodka","Rum"],how:"bottles",burn:1},
    powder:  {n:"powder",       one:"a keg of powder",          from:9, cost:112, worth:172,kg:26,eats:["guns","hardware"],   wares:["Ammo Box","Grenade"],how:"keg",burn:3},
    radios:  {n:"radios",       one:"a case of radios",         from:12,cost:150, worth:220,kg:14,eats:["electronics","pawn"],wares:["Speakers","Boombox","Camera"],how:"case",tone:0x9a7a52},
    medicine:{n:"medicine",     one:"a case of medicine",       from:14,cost:168, worth:240,kg:10,eats:["pharmacy","hospital"],wares:["Painkillers","Bandage","First Aid Kit","Medkit"],how:"case",tone:0xd8d6cc}
  },IDS=Object.keys(G),MAX=14,H=(a,b,s)=>C.hash01?C.hash01(a*13.7+3,b*7.3+1,s):.5;
  for(const k of IDS)G[k].id=k;
  F.goodOf=i=>IDS.find(k=>G[k].from===i)||null;
  /* WHERE IT STANDS: two pallets by the street its work is in, a board with the price of a crate, somebody of the yard from six
     to nine in the evening (street.js puts them there with everything else of a town). And every town has a board now.      */
  const SITE={1:["Mercado",.45,1],2:["Season Row",.4,1],3:["Auction Road",.3,-1],4:["Harbour Street",.24,1],6:["Depot Road",.75,1],7:["Tank Road",.85,1],8:["Visitors Road",.75,1],9:["Pass Street",.9,-1],10:["Tailwind Lane",.45,1],11:["Smelter Road",.45,1],12:["Port Road",.85,1],13:["Grange Lane",.16,1],14:["Dock Road",.42,1],15:["Mill Street",.88,1]},
    HAND={1:"bottler",2:"dairyman",3:"breaker",4:"fishmonger",6:"depot hand",7:"tank hand",8:"prison clerk",9:"powder man",10:"beekeeper",11:"scrap dealer",12:"docker",13:"fruit picker",14:"warehouseman",15:"yard hand"};
  F.tradeLife=(i,lay)=>{const L=[],D=lay&&lay.def||{},q=SITE[i],m=lay&&(lay.lanes.find(s=>s.main)||lay.lanes[0]);if(!(D.life||[]).some(l=>l[0]==="board")&&m)L.push(["board",m.name,.4,-1,0,"board"]);if(q)L.push(["stock",q[0],q[1],q[2],0,"stock"]);return L;};
  F.tradePeople=i=>SITE[i]?[["stock",-1.9,.9,HAND[i],{face:.3,opts:{armed:false}}]]:[];

  F.tradePrice=(have,n,night)=>Math.max(.5,1.6*Math.pow(.93,have+(n||0)))*(night?1.33:1);
  // its shops (Juniper is Gang City's own grid: nobody wrote down which of its lots are shops)
  let first=null,arena=null;
  F.tradeShops=i=>{const t=F.towns&&F.towns[i];if(t&&t.shops&&t.shops.length)return t.shops;const A=C.city&&C.city.arena,p=F.places[i];if(i||!A||!A.lots)return[];if(!first||arena!==A){arena=A;first=A.lots.filter(l=>l&&l.kind&&l.building&&l.building.door&&Math.hypot(l.cx-p[1],l.cz-p[2])<420);if(!first.length)first=null;}return first||[];};
  // what town i uses: whatever is sold in one of its shops and not made there
  const shopsOf=i=>{const L=F.layoutOf&&F.layoutOf(i);if(L)return L.lots.filter(l=>l.pick&&l.pick.shopKind).map(l=>({kind:l.pick.shopKind,building:{name:l.pick.name}}));const T=F.tradeShops(i);return T.length?T:["food","store","gas","guns","hardware","pawn","clothing","bar","pharmacy","electronics","carlot"].map(k=>({kind:k}));};
  const USES=[];F.tradeUses=i=>USES[i]||(USES[i]=(S=>IDS.filter(g=>G[g].from!==i&&S.some(l=>G[g].eats.includes(l.kind)&&sells(l,G[g].wares))))(shopsOf(i)));
  const make=(i,d)=>9+Math.floor(H(i,d,0xd11)*7);
  /* A NIGHT: each town eats, and in one night of two a lorry has been there. Every town for itself, so what one brings to
     Red Bluff on Monday is gone on Thursday whether he looks or not.                                                      */
  F.tradeTurn=(B,day)=>{
    const n=F.places.length;if(!B.have||B.have.length!==n){B.have=[];B.made=[];for(let i=0;i<n;i++){const q=B.have[i]={};for(const g of F.tradeUses(i)){const r=H(i*3+IDS.indexOf(g),1,0xd12);q[g]=r<.36?0:Math.floor(1+(r-.36)*11);}B.made[i]=make(i,day);}B.day=day;return B;}
    let k=Math.min(12,day-B.day);if(!(k>0))return B;
    for(;k>0;k--){const d=day-k+1;for(let i=0;i<n;i++){const q=B.have[i];for(const g of F.tradeUses(i)){const s=i*31+IDS.indexOf(g);let h=(q[g]||0)-2-Math.floor(H(s,d,0xd13)*2);if(H(s,d,0xd14)<.46)h+=3+Math.floor(H(s,d,0xd15)*4);q[g]=Math.max(0,Math.min(MAX,h));}}}
    for(let i=0;i<n;i++)B.made[i]=make(i,day);B.day=day;return B;
  };

  // ---------------------------------------------------------------- the book of this life
  const day=()=>C.dayCount?C.dayCount()|0:0,save=()=>{try{F.save&&F.save();}catch(e){}};
  const book=()=>{const d=F.data||(F.mem0=F.mem0||{}),B=d.trade||(d.trade={}),t=day();if(B.day!==t||!B.have){F.tradeTurn(B,t);save();}return B;};
  // WHAT A WAR EATS is dear in every town while it lasts: up in four minutes, and down again as slowly (the city's market does the same: sim/market.js)
  const WAR={medicine:1.5,fuel:1.45,powder:1.6},RISE=240;let want=0,wantAt=null;
  F.warWant=()=>{const t=(C.now||0)/1000,on=!!(C.polwar&&C.polwar.activeWarFor&&(()=>{try{return C.polwar.activeWarFor("republic");}catch(e){return null;}})()),d=wantAt==null?0:Math.max(0,Math.min(60,t-wantAt));wantAt=t;return want=Math.max(0,Math.min(1,want+(on?d:-d)/RISE));};
  const wants=id=>WAR[id]?1+(WAR[id]-1)*F.warWant():1;
  // (a bookshop is a "store" and wants no fish: a shop with a trade of its own takes what it sells, city/trades.js)
  const sells=(lot,wares)=>{const t=C.shopTrade&&C.shopTrade(lot);if(!t||!C.cityEcon)return true;const L=C.cityEcon.stockFor(lot.kind,lot);return wares.some(w=>L.includes(w));};
  const T=F.trade={
    book,uses:F.tradeUses,
    have:(i,id)=>book().have[i][id]||0,
    pay:(i,id,n,night)=>Math.round(G[id].worth*F.tradePrice(T.have(i,id),n,night)*wants(id)),
    pays:(i,id,n,night)=>{let s=0;for(let k=0;k<n;k++)s+=T.pay(i,id,k,night);return s;},
    want:i=>F.tradeUses(i).map(id=>({id,have:T.have(i,id),pay:T.pay(i,id,0)})).sort((a,b)=>a.have-b.have||b.pay-a.pay),
    sold(i,id,n){const q=book().have[i];q[id]=Math.min(MAX+10,(q[id]||0)+n);save();T.changed(i);},
    // What somebody took off a shelf is gone from the town: six pieces are a crate. A shelf bare in the morning buys dear.
    // (asked by a break-in: city/shopnight.js; answers the crates that went)
    taken(lot,ware,n){
      const i=T.townOf(lot);if(i<0||!(n>0))return 0;const B=book(),bits=B.bits||(B.bits={});let c=0;
      for(const id of T.buys(lot))if(G[id].wares.includes(ware)){const k=i+id,q=B.have[i];bits[k]=(bits[k]||0)+n;const m=Math.min(q[id]||0,Math.floor(bits[k]/6));bits[k]=q[id]-m>0?bits[k]%6:0;if(m){q[id]-=m;c+=m;}break;}
      save();if(c)T.changed(i);return c;},
    left:i=>book().made[i]||0,
    bought(i,n){const B=book();B.made[i]=Math.max(0,(B.made[i]||0)-n);save();},
    short(i,ware){const L=F.tradeUses(i);for(let k=0;k<L.length;k++)if(G[L[k]].wares.includes(ware))return T.have(i,L[k])<=0;return false;},
    // (a shelf that has filled or emptied is stood again: city/storegoods.js)
    changed(i){if(C.storeGoodsSync)for(const l of F.tradeShops(i))try{C.storeGoodsSync(l);}catch(e){}},
    // the town this shop is in
    townOf(lot){if(!lot)return -1;if(lot._tradeTown!=null)return lot._tradeTown;let i=-1;for(let k=0;k<F.places.length;k++)if(F.tradeShops(k).includes(lot)){i=k;break;}if(i>=0)lot._tradeTown=i;return i;},
    // what this shop buys
    buys(lot){const i=T.townOf(lot);return i<0?[]:F.tradeUses(i).filter(id=>G[id].eats.includes(lot.kind)&&sells(lot,G[id].wares));},
    near(x,z){let b=-1,bd=1e9;F.places.forEach((p,i)=>{const d=Math.hypot(p[1]-x,p[2]-z);if(d<bd){bd=d;b=i;}});return b;}
  };
  /* What he says when one asks what he needs: the one he has not got, and what he would give. Never more than two. */
  F.tradeSays=(lot,night)=>{
    const i=T.townOf(lot),L=T.buys(lot).map(id=>({id,h:T.have(i,id),p:T.pay(i,id,0,night)})).sort((a,b)=>a.h-b.h||b.p-a.p);if(!L.length)return"Nothing you could carry in here.";
    const a=L[0],from=F.places[G[a.id].from][0],s=n=>"$"+n;if(a.h>8)return"I'm all stocked up. Try the next town.";
    const one=a.h<=0?["I haven't had any "+G[a.id].n+" in weeks. I'll pay "+s(a.p)+" a crate if you can find some.","I'm all out of "+G[a.id].n+". They've got it in "+from+". I'll pay "+s(a.p)+" for "+G[a.id].one+"."]:["I could use "+G[a.id].n+". "+s(a.p)+" a crate.","I'll take "+G[a.id].n+". It's "+s(a.p)+" today, but I'll pay less if you bring a lot."];
    const b=L[1]&&L[1].h<=1&&L[1].id!==a.id?" And "+G[L[1].id].n+", "+s(L[1].p)+".":"";return one[(i+day())%2]+b;
  };
  const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
  // the shelves: asked by city/storegoods.js and city/shops.js through this one word
  const was=C.shopShort;C.shopShort=function(lot,ware){if(was&&was(lot,ware))return true;const i=T.townOf(lot);return i>=0&&T.short(i,ware);};
})(window.CBZ);
