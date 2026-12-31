/* WHAT THEY SHOUT BEFORE HIS HOUSE. Every order has somebody it hurts, and they know the way to the ruler's door.

   Juniper had this: a crowd at the gate of the White House (city/president_public.js). A town had nothing between silence and
   rifles (rising.js). Here each country keeps what its people are angry about, one thing at a time, and how much. Enough of it and
   they stand before the house by day with that on their signs. It passes, or it is given to them, or it grows: stones, then rifles,
   or the general decides that he has seen enough.

     F.outcry
       stir(i, n, key, sign, why)   n more of it (0..100 in all) about `key`; sign: what stands on the cardboard
       ease(i, key, n)              that thing is given to them (no n: all of it)
       heat(i)  signs(i)  about(i)  how much; the signs, the worst first; [key, why]
       crowd(i)                     they are there today: { n, id } or null
       order(i, how)                what whoever rules says about them: "clear" | "gas" | "shoot" | "hear" -> { ok, line }
       day()
   Kept in realm.js's rows: oc { k: { key: { n, s, w, d } }, on: day, n }
   LOAD: after rising.js, state.js; city/mob.js is asked when it is there                                                      */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q||!F.state)return;
  const g=C.game||{},{hypot,max,min,round,cos,sin,PI}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){console.error("[outcry]",e);return d;}},phone=C.deviceClass==="phone"||!!C.isMobileDevice;
  const day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,me=()=>C.player&&C.player.pos,short=Q.short,save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit());
  const wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));},rec=i=>C.polity&&C.polity.get?C.polity.get(Q.id(i)):null,move=(i,n)=>{const r=rec(i);if(r)r.approval=max(0,min(100,(r.approval==null?50:+r.approval)+n));};
  const row=i=>{const r=Q.row(i);return r.oc||(r.oc={k:{},on:-1,n:0});},guest=()=>C.worldIsMine?!C.worldIsMine():false;

  // ---------------------------------------------------------------- how much, and about what
  const heat=i=>{const k=row(i).k;let n=0;for(const q in k)n+=k[q].n;return min(100,n);},list=i=>Object.entries(row(i).k).sort((a,b)=>b[1].n-a[1].n);
  const signs=i=>list(i).filter(q=>q[1].s&&q[1].n>5).map(q=>q[1].s).slice(0,4),about=i=>{const q=list(i)[0];return q?[q[0],q[1].w||""]:null;};
  function stir(i,n,key,sign,why){
    if(!(i>=0)||!(n>0))return;i=Q.head(i);const k=row(i).k,q=k[key]||(k[key]={n:0});q.n=min(80,q.n+n);if(sign)q.s=String(sign).toUpperCase().slice(0,22);if(why)q.w=why;q.d=day();
    // (what is worst today is on the signs today, not tomorrow morning)
    if(heat(i)>=30&&row(i).on<day()&&hour()<18.5)call(i);if(L&&L.i===i&&C.mob&&C.mob.setSlogans)safe(()=>C.mob.setSlogans(L.id,words(i)));save();}
  function ease(i,key,n){i=Q.head(i);const k=row(i).k,q=k[key];if(!q)return 0;const was=q.n;q.n-=n==null?q.n:n;if(q.n<2)delete k[key];const o=was-(q.n>0?q.n:0);if(o>12&&L&&L.i===i&&C.mob){safe(()=>C.mob.react("cheer",L.id));if(heat(i)<16)home(false);}save();return o;}
  const words=i=>{const s=signs(i);return s.length?s:["HEAR US"];};

  // ---------------------------------------------------------------- they come
  function call(i){
    const r=row(i),h=heat(i),n=round(max(12,min(90,h*.9)));r.on=day();r.n=n;const w=about(i);
    if(!i){const p=C.presidentPublic;if(p&&p.protest)safe(()=>p.protest(max(30,n*2),w&&w[1]||"what was decided",w&&w[0],min(1,h/80)));return;}
    wire((n>50?"Hundreds of protesters are":"Protesters are")+" outside the mayor's house in "+short(i)+" over "+(w&&w[1]||"what was decided")+".");save();}
  const spot=(i,x,z)=>{const s=F.seats[i],c=round(cos(s.ry)),n=round(sin(s.ry));return{x:s.x+x*c+z*n,z:s.z-x*n+z*c,face:s.ry+PI};};
  let L=null,acc=0;                                                                   // the crowd that has bodies: { i, id, n }
  function home(run){if(!L)return;const q=L;L=null;if(C.mob)safe(()=>C.mob.disperse(q.id,!!run,run?F.seats[q.i]:null));}
  function look(){
    const p=me();if(!p||guest())return;
    if(L){const s=F.seats[L.i],h=hour(),st=C.mob&&safe(()=>C.mob.stage(L.id),null);if(!st||st==="disperse"){L=null;return;}if(!s||hypot(s.x-p.x,s.z-p.z)>330||h>=20.5||h<8||row(L.i).on!==day()){home(false);return;}
      // stones, when they are angry enough: the men at the gate shoot into the air first
      const h_=heat(L.i);if(h_>58&&!L.hot&&(L.t+=.5)>40){L.hot=1;const G=F.rulerDead&&F.rulerDead.guards?F.rulerDead.guards(L.i).filter(m=>m&&!m.dead):[];if(G[0])F.speak(G[0],"Back up! Everybody get back from the gate!",3);safe(()=>C.mob.confront(L.id));}return;}
    if(!C.mob||!C.mob.form||R().now)return;for(let i=1;i<Q.N;i++){const s=F.seats[i],r=row(i);if(!s||r.on!==day()||r.sent===day()||Q.head(i)!==i)continue;const h=hour(),d=hypot(s.x-p.x,s.z-p.z);if(d>250||h<8.5||h>=19.5)continue;
      const at=spot(i,0,22),n=min(phone?26:70,r.n),far=d>120,id=safe(()=>C.mob.form({at,face:at.face,size:n,side:"opposition",kind:"protest",place:"house:"+Q.id(i),slogans:words(i),anger:min(.85,.25+heat(i)/130),violent:heat(i)>58?.35:0,hold:true,quiet:true,width:18,arrive:far?null:{secs:50,first:4}}),null);if(id)L={i,id:id.id||id,n,t:0};return;}}
  const R=()=>F.rising||{};

  // ---------------------------------------------------------------- what he says about them
  const ORDER={
    hear(i){const w=about(i),q=w&&row(i).k[w[0]];if(!q)return"There's no one protesting right now.";q.n*=.6;move(i,2);if(L&&L.i===i)safe(()=>C.mob.lull(L.id,60,{hush:30}));return"You talked to them and it helped. They've calmed down for now.";},
    clear(i){for(const k in row(i).k)row(i).k[k].n*=.7;stir(i,14,"crowd","WE WILL BE BACK","the men who cleared the square");move(i,-3);row(i).sent=day();const w=guards(i)[0];if(w)F.speak(w,"Go home! All of you, go home!",3);if(L&&L.i===i)home(true);wire("Soldiers cleared protesters away from the mayor's house in "+short(i)+".");return"The square's clear. They're angry, though, so expect them back.";},
    gas(i){for(const k in row(i).k)row(i).k[k].n*=.75;stir(i,18,"crowd","STOP GASSING US","the gas in the square");move(i,-5);if(L&&L.i===i){const at=spot(i,0,25);const from=spot(i,0,13),y=max(0,F.height(from.x,from.z))+1.6,o={x:at.x-from.x,z:at.z-from.z},l=hypot(o.x,o.z)||1;for(const k of [-5.5,0,5.5]){const tx=-o.z/l*k,tz=o.x/l*k;safe(()=>C.mob.lob(from.x+tx*.4,y,from.z+tz*.4,at.x+tx,at.z+tz,"gas"));}safe(()=>C.mob.gassed(L.id));}wire("Soldiers used tear gas on protesters in "+short(i)+".");return"The gas worked and they're running. Some of them are already coming back, though.";},
    shoot(i){stir(i,46,"blood","MURDERER","the dead before the house");move(i,-16);row(i).sent=day();for(let k=0;k<Q.N;k++)if(k!==i&&Q.head(k)===k)Q.sour(k,i,F.state.decree(k)?-2:-12);const G=guards(i);
      if(L&&L.i===i){const id=L.id,bodies=(C.cityPeds||[]).filter(p=>p&&!p.dead&&p.pos&&p._mob!=null&&hypot(p.pos.x-F.seats[i].x,p.pos.z-F.seats[i].z)<55);G.forEach((m,k)=>{const f=bodies[k*2];if(f&&F.convoy)F.convoy.rage(m,f);});if(C.cityPanicRaise)safe(()=>C.cityPanicRaise(F.seats[i].x,F.seats[i].z,1.6));setTimeout(()=>{if(L&&L.id===id)home(true);},900);}
      wire("Soldiers opened fire on protesters in "+short(i)+". It isn't clear how many are dead.");if(C.generals)safe(()=>C.generals.shaken(i,-14,"He ordered us to shoot our own people."));return"They opened fire. The square's empty, but people are dead.";},
  };
  const guards=i=>F.rulerDead&&F.rulerDead.guards?F.rulerDead.guards(i).filter(m=>m&&!m.dead):[];
  function order(i,how){
    if(!i){const p=C.presidentPublic;if(!p||!p.protests)return{ok:false,line:"There's no one protesting right now."};const r=how==="hear"?safe(()=>p.crowdGive(),null):p.gateOrder?safe(()=>p.gateOrder({shoot:"fire",clear:"push"}[how]||how),null):null;return r&&typeof r==="object"?{ok:r.ok!==false,line:r.line||r.why||""}:{ok:!!r,line:r?"Done.":"There's no one protesting right now."};}
    if(row(i).on!==day())return{ok:false,line:"There's no one protesting right now."};const f=ORDER[how];return f?{ok:true,line:f(i)}:{ok:false,line:"What do you want us to do about the protesters?"};}

  // ---------------------------------------------------------------- a day of it
  function daily(){
    for(let i=0;i<Q.N;i++){const r=Q.row(i).oc;if(!r||Q.head(i)!==i)continue;const l=F.state.liked(i);
      for(const k in r.k){const q=r.k[k];q.n=q.n*(day()-q.d>5?.72:.86)-(l>60?3:1);if(q.n<2)delete r.k[k];}
      const h=heat(i);if(h<20)continue;
      if(h>=24&&H(i,day(),0xa11)<.35+h/120)call(i);
      if(h>34)move(i,-min(4,h/22));
      // it does not stay with cardboard. The street has rifles or it finds some; and an army has a general (city/generals.js)
      if(h>=66&&i&&F.rising&&!R().now){
        const G=C.generals,sure=G?safe(()=>G.loyal(i),55):55;
        if(G&&sure<38&&H(i,day(),0xa12)<.3){safe(()=>G.turns(i));continue;}
        if(H(i,day(),0xa13)<.32){if(F.arms)F.arms.give("opp:"+i,{rifles:6,ammo:6});if(F.rising.armed(i)>=48)safe(()=>F.rising.rise(i,"opp:"+i));else if(Q.yours(i))tell(i,"Heads up, some of the protesters are buying rifles. My own sister told me. I'd do something about this before it gets worse.");}}
      else if(h>=45&&Q.yours(i)&&r.told!==day()){r.told=day();tell(i,"The protesters are back outside. They're angry about "+(about(i)||[,"you"])[1]+". You might want to go out and talk to them, or just give them what they want.");}}}
  const tell=(i,t)=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"messages",from:"Chief of staff",text:t}));};
  F.outcry={stir,ease,heat,signs,about,order,day:daily,crowd:i=>row(i).on===day()?{n:row(i).n,id:L&&L.i===i?L.id:null}:null,_look:look};

  /* ---------------------------------------------------------------- WHAT HAPPENS ANYWAY, AND MAKES THEM ANGRY. Taxes, a war, a price at the
     harbour: whoever writes it (city/laws.js, moves.js, polwar.js) does not know about signs. Looked at once a second, against what was */
  const SEEN={};
  function notice(){
    for(let i=0;i<Q.N;i++){if(Q.head(i)!==i)continue;const p=rec(i);if(!p)continue;const tax=+p.taxRate||0,w=C.polwar&&C.polwar.activeWarFor?C.polwar.activeWarFor(Q.id(i)):null,form=F.state.form(i),s=SEEN[i]||(SEEN[i]={tax,w:w&&w.id,form});
      if(tax>s.tax+.004)stir(i,min(40,(tax-s.tax)*260),"tax",i%2?"NO NEW TAXES":"WE CAN'T AFFORD THIS","the taxes");else if(tax<s.tax-.004)ease(i,"tax",(s.tax-tax)*600);s.tax=tax;
      const id=w&&w.id;if(id!==s.w){if(id&&w.sides[0]===Q.id(i))stir(i,14,"war","BRING THEM HOME","the war");else if(!id)ease(i,"war");s.w=id;}
      if(form!==s.form){if(/crown|junta|order|company/.test(form))stir(i,form==="company"?26:34,"form",{crown:"NO KINGS",junta:"SOLDIERS OUT",order:"GIVE US OUR VOTE",company:"WE ARE NOT FOR SALE"}[form],{crown:"the crown",junta:"the soldiers in the ministries",order:"the vote they lost",company:"the sale of the country"}[form]);else ease(i,"form");s.form=form;}}}
  let d0=null,world=null,sec=0;
  if(C.onUpdate)C.onUpdate(42.2,dt=>{
    if(g.mode!=="city"||g.state!=="playing"||!C.FRONTIER)return;if((acc+=dt||0)<.5)return;const e=acc;acc=0;
    if(world!==g.cityWorld){world=g.cityWorld;d0=null;L=null;for(const k in SEEN)delete SEEN[k];}
    if((sec+=e)>1&&!guest()){sec=0;notice();}if(d0==null)d0=day();if(day()>d0){d0=day();if(!guest())daily();}look();
  });
})(window.CBZ);
