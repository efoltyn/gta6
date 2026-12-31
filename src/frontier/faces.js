/* NAMED PEOPLE IN THREE TOWNS THAT HAD NONE, for whoever comes there (the lives that begin there have the same people for
   another reason: city/workoff.js, payback.js).

     JUNIPER        Rosa Menck, 58, before City Hall by day. She has seen everybody who wanted a chair, and says how it goes
     CAPE HARBOR    Lucia Fonte, 62, sells soup and owes four thousand. Sal Moroz, 44, stands by the motel in the evening
                    and collects it for Renner
     LANTERN KEY    Ines, 38, waits outside the motel for a man who does not know that it is off. Leonard Krall, 58, has
                    lunch at the Golden Lantern, and paid for it to be on. She has a letter for him, and cannot take it
                    herself

   What one does for them is said out loud when that town puts up its hands (chair.js F.favor).
   Kept with the life: cityWorld.faces { soup, letter: 1 has it | 2 given | 3 told }                                      */
(function(C){
  "use strict";
  const F=C&&C.frontier,K=C&&C.cityFirstKit;if(!F||!K||!K.company||!C.onUpdate)return;
  const g=C.game||{},hour=K.hour,late=()=>{const h=hour();return h<6?h+24:h;},life=()=>{const w=K.ledger();return w&&w.originPlayed?w:null;};
  const book=()=>{const w=life();return w?w.faces||(w.faces={}):{};},not=o=>{const w=life();return !!w&&w.origin!==o&&w.origin!=="president";};
  const motel=i=>{const m=(F.motels||[]).find(q=>q.town===i);return m&&m.lot&&m.lot.building?m.lot:null;},shop=(i,n)=>{const A=C.city.arena||{},t=F.places[i];return[(F.towns[i]||{}).shops,A.shopLots,A.lots].reduce((a,L)=>a||(L||[]).find(l=>l&&l.building&&String(l.building.name||"").toUpperCase()===n&&!l.demolished&&Math.hypot(l.cx-t[1],l.cz-t[2])<900),null)||null;};
  const hall=()=>((C.city.arena||{}).lots||[]).find(l=>l&&l.kind==="cityhall"&&l.building&&l.building.door)||null,by=l=>l?K.beside(l):null;
  const favor=(i,n,s,k)=>{if(F.favor)F.favor(i,n,s,k);};
  const pin=(l,t)=>{const w=l&&K.doorway(l),M=C.fullMap;if(w&&M&&M.setWaypoint)K.safe(()=>M.setWaypoint(w.out.x,w.out.z,t),0);};
  const CO=F.faces=K.company({
    rosa:{name:"Rosa Menck",g:"f",age:58,wears:"blouse",near:80,here:()=>!!life()&&hour()>=9&&hour()<16.5,at:()=>by(hall()),
      says:()=>["If this is about running for mayor, you'll have to talk to her, not me."],
      ask:()=>[["How do I run?","Tell the mayor you want to run against her. The next day at noon everybody shows up and votes, right out front."],
        ["What if I win?","Then you're the mayor. Win three towns and you'll be governor."],["What about the White House?","You'd need to win eight towns for that. Nobody's ever done it, but I'd love to see somebody try."]]},
    lucia:{name:"Lucia Fonte",g:"f",age:62,wears:"blouse",near:80,here:()=>not("debtor")&&hour()>=9&&hour()<17,at:()=>by(shop(4,"THE GALLEY")),
      says:()=>[book().soup?"There you are! Sit down, hon. Soup's on me today, and don't argue.":"Come on in, hon. Sit anywhere you like."],
      ask:()=>book().soup?[["How is it going?","He came for his money and I had all of it. You should've seen his face."]]:[["How's business?","Honestly? Bad. I owe a loan shark four thousand dollars, and I sell soup for a living."],["Who to?","His name's Sal. Leather jacket. He hangs around the motel every night."]]
        .concat((g.cash||0)>=400?[["Take four hundred","Are you serious? Oh my God. What's your name? I'm paying you back, I swear.",()=>{if(!C.city.spend(400))return;book().soup=1;K.save();favor(4,38,"He gave Lucia four hundred dollars when she was in trouble.","soup");if(C.sfx)C.sfx("coin");}]]:[])},
    sal:{name:"Sal Moroz",g:"m",age:44,wears:"leather",tough:1,near:95,here:()=>not("debtor")&&late()>=18&&late()<25,at:()=>by(motel(4)),
      says:()=>[book().soup&&!book().salsaid?"You're the one who bailed out the soup lady, right? Must be nice having money to throw around.":"I don't know you. You don't owe me money, so what do you want?"],
      ask:()=>[["Who owes you?","Anybody who borrowed from Renner. That's about half the harbor."],["I need money","Not from me, you don't. Trust me, I'm doing you a favor.",()=>{book().salsaid=1;}],["Is there work?","Go see Holub, down at the hiring hall in Southport. He's there from one to five."]]},
    ines:{name:"Ines",g:"f",age:38,wears:"blouse",near:95,here:()=>not("wick")&&late()>=18&&late()<25,at:()=>by(motel(5)),
      says:()=>{const n=book().letter;return[n===2?"Did he read it? What did he say?":n===3?"He wasn't on the bus tonight either.":n===1?"He has lunch there every day from noon to three. You can't miss him, he's the one in the expensive suit.":"Are you waiting for the bus too? I'm here every night."];},
      ask:()=>{const B=book();if(B.letter===2)return[["He said no",["I figured he would. Here, this is for your trouble. Thank you for coming back to tell me."],()=>{B.letter=3;K.save();C.city.addCash(300);favor(5,34,"He took Ines's letter to Krall when nobody else would.","letter");if(C.sfx)C.sfx("coin");}]];
        if(B.letter)return[["Who are you waiting for?","A friend of mine. Somebody put out a hit on him, so he ran. It's been called off, but he doesn't know that yet."]];
        return[["Who are you waiting for?","A friend of mine. Somebody put out a hit on him, so he left town. It's been called off, but I can't reach him to tell him."],["Who wanted him dead?","Leonard Krall. He eats at the Golden Lantern every day. I wrote him a letter asking for help, but I'm too scared to take it in there myself."]].concat([["I'll take it to him","You'd do that? Thank you. He's there from noon to three. Just hand it to him and leave.",()=>{B.letter=1;K.save();if(C.sfx)C.sfx("pickup");pin(shop(5,"THE GOLDEN LANTERN"),"Leonard Krall");}]]);}},
    krall:{name:"Leonard Krall",g:"m",age:58,wears:"suit",tough:1,near:95,here:()=>not("wick")&&hour()>=12&&hour()<15.2,at:()=>by(shop(5,"THE GOLDEN LANTERN")),
      says:()=>[book().letter===1?"Is that letter for me?":"This table's taken."],
      ask:()=>{const B=book();return B.letter===1?[["This is for you",["Hm. She wants me to help her find him.","Tell her no. And tell her to let it go, for her own good."],()=>{B.letter=2;K.save();}],["It's from Ines","Ines? All right, give it to me."]]:[["Who are you?","I'm a guy trying to eat his lunch."],["They say you pay for people","Who told you that? Get out of here before I have somebody walk you out."]];}},
  });
  let acc=0,WAS=null;
  C.onUpdate(48.3,dt=>{
    if(g.mode!=="city"||g.state&&g.state!=="playing"||!F.towns||!F.towns.length)return;const w=g.cityWorld||null;if(w!==WAS){WAS=w;CO.clear();}if((acc+=dt||0)<.25)return;const d=acc;acc=0;if(w&&C.player&&C.player.pos&&C.cityErrand)CO.tick(d);
  });
})(window.CBZ);
