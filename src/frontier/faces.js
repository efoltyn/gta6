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
      says:()=>["If it's about the chair, you ask the mayor, not me."],
      ask:()=>[["What chair?","The mayor's. Everybody asks one day. You ask her to her face, and at noon the next day they put up their hands."],
        ["And if they do?","Then you're the mayor. Do it in three towns, and the governor packs."],["What about the White House?","Eight towns. Nobody ever had eight towns. I keep the letter paper for it, though."]]},
    lucia:{name:"Lucia Fonte",g:"f",age:62,wears:"blouse",near:80,here:()=>not("debtor")&&hour()>=9&&hour()<17,at:()=>by(shop(4,"THE GALLEY")),
      says:()=>[book().soup?"There you are. It's herring today.":"Sit or stand, but not in the door."],
      ask:()=>book().soup?[["How is it going?","He came, and I had it. You should have seen him count."]]:[["How's business?","I owe four thousand, and I sell soup. You work it out."],["Who to?","A man with a nice coat. He'll be by the motel tonight, he always is."]]
        .concat((g.cash||0)>=400?[["Take four hundred","For what? ... What's your name? Say it again, slowly.",()=>{if(!C.city.spend(400))return;book().soup=1;K.save();favor(4,38,"He gave Lucia four hundred dollars. For nothing.","soup");if(C.sfx)C.sfx("coin");}]]:[])},
    sal:{name:"Sal Moroz",g:"m",age:44,wears:"leather",tough:1,near:95,here:()=>not("debtor")&&late()>=18&&late()<25,at:()=>by(motel(4)),
      says:()=>[book().soup&&!book().salsaid?"Somebody paid for the soup woman. That was you. I don't like it when it's that easy.":"You're not one of mine. I know all of mine."],
      ask:()=>[["Who's yours?","Whoever owes Renner. Half the harbour."],["I need money","No. Not from me. I'd have to like you less first.",()=>{book().salsaid=1;}],["Is there work?","Ask Holub. In Southport, one till five. He never asks how you slept."]]},
    ines:{name:"Ines",g:"f",age:38,wears:"blouse",near:95,here:()=>not("wick")&&late()>=18&&late()<25,at:()=>by(motel(5)),
      says:()=>{const n=book().letter;return[n===2?"Did he read it in front of you?":n===3?"The coach was empty again tonight.":n===1?"He's there from noon till three. He sits with his back to the wall.":"You look at the door like somebody who waits. So do I."];},
      ask:()=>{const B=book();if(B.letter===2)return[["He said no",["He says that first. ... Here. You didn't have to come back and tell me."],()=>{B.letter=3;K.save();C.city.addCash(300);favor(5,34,"He took Ines's letter to Krall. Nobody else would touch it.","letter");if(C.sfx)C.sfx("coin");}]];
        if(B.letter)return[["Who are you waiting for?","A man they paid to have killed. It's off, and he doesn't know it. He'll get off that coach and look at everybody twice."]];
        return[["Who for?","A man they paid to have killed. It's off, and nobody has told him."],["Who paid?","Krall. He has lunch at the Golden Lantern. I wrote him a letter. If I bring it, I don't walk out again."]].concat([["I'll take it to him","Noon till three. Give it to him, and don't sit down.",()=>{B.letter=1;K.save();if(C.sfx)C.sfx("pickup");pin(shop(5,"THE GOLDEN LANTERN"),"Leonard Krall");}]]);}},
    krall:{name:"Leonard Krall",g:"m",age:58,wears:"suit",tough:1,near:95,here:()=>not("wick")&&hour()>=12&&hour()<15.2,at:()=>by(shop(5,"THE GOLDEN LANTERN")),
      says:()=>[book().letter===1?"I know that handwriting.":"The table's taken."],
      ask:()=>{const B=book();return B.letter===1?[["This is for you",["Hm. ... She writes well.","Tell her no. And tell her I said it politely."],()=>{B.letter=2;K.save();}],["It's from Ines","Then I know what's in it. Give it here."]]:[["Who are you?","Somebody who eats here."],["They say you pay for people","They say. ... Finish that sentence somewhere else."]];}},
  });
  let acc=0,WAS=null;
  C.onUpdate(48.3,dt=>{
    if(g.mode!=="city"||g.state&&g.state!=="playing"||!F.towns||!F.towns.length)return;const w=g.cityWorld||null;if(w!==WAS){WAS=w;CO.clear();}if((acc+=dt||0)<.25)return;const d=acc;acc=0;if(w&&C.player&&C.player.pos&&C.cityErrand)CO.tick(d);
  });
})(window.CBZ);
