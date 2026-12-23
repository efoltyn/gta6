/* The two nights he has people in. (Renner's, step 7)

   From eight till two. They come in their own cars and leave them in the ring; a trio on
   the low stage, a floor full, glasses on the bar, couples out by the lit pool. The dogs
   are shut in and half the guards stand where the guests are, so the wall behind the
   kennels and the study are as empty as they ever get, and he himself is at the bar with
   the key of the safe in his pocket. Real people, each with a place the room offered.  */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.renner)return;
  const P=F.renner,g=C.game||{},few=C.deviceClass==="phone",W=-Math.PI/2;
  // they arrive over half an hour, and the first leave before the last
  const from=(i,x)=>Object.assign({when:d=>d.party&&d.n>=20.05+(i*7%11)*.05&&d.n<25.9-(i*5%7)*.1,job:"guest"},x),lady=(i,x)=>from(i,Object.assign({gender:"f",outfit:"dress"},x)),gent=(i,x)=>from(i,Object.assign({gender:"m",outfit:i%3?"suit":"tuxedo"},x)),put=(t,q)=>{(P.inside["party:"+t]=P.inside["party:"+t]||[]).push(q);};
  for(let i=0;i<(few?4:6);i++)put("dance"+i,(i%2?gent:lady)(i,{pose:i%2?"danceB":"dance"}));
  for(let i=0;i<(few?2:4);i++)put("stool"+i,(i%2?lady:gent)(6+i));
  for(let i=0;i<(few?1:3);i++){put("sofa"+i,lady(10+i));put("sofb"+i,gent(13+i));}
  for(let i=0;i<3;i++)put("band"+i,{job:"musician",gender:i===1?"f":"m",outfit:i===1?"dress":"tuxedo",when:d=>d.party});
  put("waiter",{job:"waiter",outfit:"waiter",when:d=>d.party});
  // two and two on the terrace
  P.guests=[[-52.4,-19.6,.5,1],[-51.5,-18.6,.5+Math.PI,0],[-70.6,-7,W+.5,1],[-70.4,-5.4,W-.6,0],[-49,8,W,0],[-50.2,8.6,Math.PI*.6,1]].slice(0,few?4:6);
  // where they left their cars: round the ring, noses to the tree
  P.guestCars=[["Adler 901 Turbo",0xb9bcc0,2.5],["Albion Obelisk",0x101f1c,2.0],["Falcone Furia",0xc9a227,1.45],["Bison Eldorado",0x5a1f22,-2.35],["Vitesse Millenne",0xe9e5da,-1.75]].slice(0,few?3:5).map(([model,color,a])=>({x:P.court.x+Math.sin(a)*12.4,z:P.court.z+Math.cos(a)*12.4,face:a+Math.PI,model,color}));
  P.party=S=>{
    const X=P.x,Z=P.z;if(C.cityStaffPost)P.guests.forEach(([x,z,face,f],i)=>{const q=(f?lady:gent)(16+i);C.cityStaffPost({venue:"renner",id:"renner:guest"+i,x:X+x,z:Z+z,face,near:120,far:210,job:"guest",archetype:"laborer",alive:()=>!!q.when(P.now()),opts:{gender:q.gender,outfit:q.outfit,wealth:.9,aggr:.1}});});
    if(F.parked)P.guestCars.forEach(q=>F.parked.push({x:X+q.x,z:Z+q.z,face:q.face,model:q.model,color:q.color,A:S.A,car:null,guest:1,when:()=>{const d=P.now();return d.party&&d.n<25.6;}}));
  };
  let acc=0;
  if(C.onUpdate)C.onUpdate(41.897,dt=>{
    const L=P.life,p=C.player&&C.player.pos;if(!L||!p||g.mode&&g.mode!=="city")return;const x=p.x-P.x,z=p.z-P.z;if(Math.abs(x)>260||Math.abs(z)>260)return;const d=L.day||P.now();
    if(d.party&&C.venueBeat&&!(L.alarm>0)){const q=P.salon,door={x:P.x+q.x,z:P.z+q.z-q.d/2};C.venueBeat(dt,C.player,door,L.zone==="salon:party");}
    if((acc+=dt)<2)return;acc=0;
    // a car whose owner has gone home, or that he himself has driven off in, is gone when nobody looks
    for(const q of F.parked||[])if((q.guest||q.renner)&&q.when&&q.car&&!q.gone&&!q.when()){const c=q.car;if(c.player||c.owned||c.stolen){if(q.guest)q.gone=1;continue;}if(!c.pos||!C.cityScrapCar)continue;if(!C.leave||C.leave.unseen({x:q.x,y:0,z:q.z})){C.cityScrapCar(c);q.car=null;}}
    for(const q of F.parked||[])if(q.guest&&q.gone&&!d.party){q.gone=0;q.car=null;}
  });
})(window.CBZ);
