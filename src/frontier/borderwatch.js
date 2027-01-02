/* WHO GUARDS THE LINE, AND WHAT THEY DO WITH WHOEVER WALKS OVER IT.

   A border was a line on the map and an arm across the road: a hundred metres beside the post nobody asked. Now whoever rules
   says what his men do there, in a sentence ("shoot whoever crosses", "let the refugees in", "more guards at the wall":
   city/terms_read.js border), and they do it to everybody: to you, to another player, to the people who come at night with what
   they can carry. What the papers say at the post is one thing (city/passport.js law); this is the other: what happens in the field.

     wave   nobody stops you
     back   a pickup, four men: turn round. Who goes on is held
     hold   hands up; the cuffs; the jail of that country. Whoever came to stay sits in the yard behind the post
     shoot  they call once

     F.watch
       level(i, b)        what i's men do with somebody out of b            men(i)  1..3, how many of them there are
       set(i, b, o)       the order. b: a country or null for everybody; o: { lvl, entry, men, step, till } -> line
       asks(i, b)         the papers at i's post for people out of b, "" when it is as for everybody (city/passport.js)
       flow(a, b)         how many of a's people try for b in a day         tally(i)  { in, back, held, shot } of the last days
       crossed(T)         somebody has walked over: { i, from, net, group }. (a guest's machine tells the host's)
       now                [ what they are about ]                           day()

   THE TOWERS of a wall (walls.js) have a man in them where somebody is near enough to see him. A patrol comes out of the dark from
   two hundred metres off, on its own wheels; who sees you first is a matter of the hour, the wall and how many they are.
   WHO COMES: out of a country with a war, a bad year or a bad ruler, into one that has it better. A wall sends them to the gap in it, or
   to the arm at the post, where they stand and wait. What is done to them there is in both papers, on the signs before the
   ruler's house (outcry.js) and in what the neighbour thinks of him.
   LOAD: after border.js, walls.js, convoy.js, taken.js, state.js, outcry.js                                                      */
(function(C){
  "use strict";
  const F=C&&C.frontier,Q=F&&F.realm;if(!F||!Q||!F.lands||!F.state||!F.walls)return;
  const g=C.game||{},{hypot,max,min,round,floor,abs,sin,cos,PI,atan2}=Math,H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5,safe=(f,d)=>{try{const v=f();return v==null?d:v;}catch(e){console.error("[border]",e);return d;}},phone=C.deviceClass==="phone"||!!C.isMobileDevice;
  const N=Q.N,LV=["wave","back","hold","shoot"],S=F.state,W=F.walls,L=F.lands,P=()=>C.player,me=()=>C.player&&C.player.pos,D=(a,b)=>hypot(a.x-b.x,a.z-b.z),day=()=>C.dayCount?C.dayCount()|0:0,hour=()=>C.cityHour?C.cityHour():12,dark=()=>C.nightAmount!=null?C.nightAmount>.5:hour()<6||hour()>20,save=()=>safe(()=>C.cityWorldCommit&&C.cityWorldCommit()),short=Q.short,V=()=>F.convoy,net=()=>C.net&&C.net.active?C.net:null,guest=()=>!!(net()&&!net().isHost());
  const wire=t=>{if(C.phoneNotify)safe(()=>C.phoneNotify({app:"news",from:"City Desk",text:t}));},rec=i=>C.polity&&C.polity.get?C.polity.get(Q.id(i)):null,move=(i,n)=>{const r=rec(i);if(r)r.approval=max(0,min(100,(r.approval==null?50:+r.approval)+n));},you=()=>C.city&&C.city.playerActor,ok=m=>!!m&&!m.dead&&!m._gone&&!(m.ko>0),clamp=(a,b,v)=>max(a,min(b,v)),say=(m,t,s)=>!!(ok(m)&&F.speak(m,t,s||3));

  // ================================================================ the order
  const base=i=>{const f=S.form(i);return f==="junta"||f==="order"?"hold":f==="commune"?"back":"hold";};
  function level(i,b){
    i=Q.head(i);b=b==null?null:Q.head(b);if(i===b)return"wave";const d=Q.row(i).gd||{};if(b!=null&&d[b])return d[b];if(b!=null&&F.atWar(i,b))return"shoot";if(d["*"])return d["*"];
    if(b!=null){if(Q.allied(i,b))return"wave";const f=S.form(i);if((f==="junta"||f==="order")&&Q.likes(i,b)<=-30)return"shoot";}return base(i);}
  const men=i=>{const r=Q.row(Q.head(i));return r.gm||(S.decree(Q.head(i))?2:1);},PAY=[0,0,400,900];
  const asks=(i,b)=>{const r=Q.row(Q.head(i)),e=r.entryOf&&r.entryOf[Q.head(b)];return e||"";};
  const WHO=b=>b==null?"whoever crosses":"whoever crosses from "+short(b);
  function set(i,b,o){
    i=Q.head(i);b=b==null?null:Q.head(b);const r=Q.row(i),k=b==null?"*":String(b),was=b==null?(r.gd&&r.gd["*"]||base(i)):level(i,b);let lvl=o.lvl;if(!lvl&&o.step)lvl=LV[clamp(0,3,LV.indexOf(was)+o.step)];
    if(o.till)(r.gt||(r.gt=[])).push({d:day()+o.till,k,lvl:lvl?r.gd&&r.gd[k]||0:null,e:o.entry?(b==null?r.entry||0:r.entryOf&&r.entryOf[k]||0):null});
    if(lvl){if(b==null)r.gd={"*":lvl};else(r.gd||(r.gd={}))[k]=lvl;}
    if(o.entry){if(b==null){r.entry=o.entry;r.entryForm=S.form(i);delete r.entryOf;}else(r.entryOf||(r.entryOf={}))[k]=o.entry;}
    if(o.men)r.gm=clamp(1,3,men(i)+o.men);
    // who it hurts, and who likes it
    const near=b==null?W.mine(i).map(q=>q.b):[b],bad=b!=null&&Q.likes(i,b)<=-25,O=F.outcry;
    if(lvl&&lvl!==was){const up=LV.indexOf(lvl)-LV.indexOf(was);for(const q of near)Q.sour(q,i,lvl==="shoot"?-13:up>0?-3*up:4*-up);
      if(lvl==="shoot"&&O)O.stir(i,bad?9:22,"border","THEY ARE PEOPLE","the shooting at the border");else if(O)O.ease(i,"border",lvl==="hold"?8:22);
      if(lvl==="wave"&&O)O.stir(i,b==null?14:8,"open","WHO GUARDS US","the open border");else if(O)O.ease(i,"open");}
    if(o.entry){const shut=o.entry==="closed",war=b!=null&&F.atWar(i,b);for(const q of near)Q.sour(q,i,shut?-9:o.entry==="permit"?-4:o.entry==="open"?6:0);if(O){if(shut&&!war)O.stir(i,b==null?16:7,"shut","OPEN THE BORDER","the closed border");else O.ease(i,"shut");}}
    TOW.sig="";save();return word(i,b,Object.assign({},o,{lvl}));}
  const DO={wave:"Nobody is stopped at the border",back:"The guards turn back ",hold:"The guards arrest ",shoot:"The guards shoot "},IN={open:"The border is open",standard:"Passports are checked",fee:"Everybody pays to get in",permit:"Nobody comes in without a visa",closed:"The border is closed"};
  function word(i,b,o){const L_=[];if(o.entry)L_.push(IN[o.entry]+(b==null?"":o.entry==="open"||o.entry==="closed"?" to "+short(b):" for people from "+short(b)));let l=o.lvl;if(!l&&o.step&&i>=0)l=LV[clamp(0,3,LV.indexOf(level(i,b))+o.step)];if(l)L_.push(l==="wave"?(o.entry==="open"?"":DO.wave+(b==null?"":" with "+short(b))):DO[l]+WHO(b));if(o.men)L_.push(o.men>0?"More men at the border":"Fewer men at the border");return L_.filter(Boolean).join(". ");}

  // ================================================================ somebody has walked over
  /* T: { i, from, lvl, net, group, x, z }. The body: his actor on this machine (you, another player's puppet), or a group's */
  const LIVE=[],bodyOf=T=>T.group?T.group.men.find(ok)||T.group.men[0]:T.net!=null?C.netRemoteActor&&C.netRemoteActor(T.net):you(),spotOf=T=>{if(T.group){const m=T.group.men.find(ok);return m?m.pos:null;}if(T.net!=null){const r=bodyOf(T);return r&&!r.dead&&!r.loading?r.pos:null;}const p=P();return p&&!p.dead?p.driving&&p._vehicle?p._vehicle.pos:p.pos:null;};
  const rides=T=>T.group?false:T.net!=null?!!(bodyOf(T)||{}).driving:!!P().driving,off=T=>T.net==null&&!T.group&&(P()._aircraft||P().dead||g.busted||C.cityArrestActive&&C.cityArrestActive());
  const tells=(T,t)=>{if(T.net!=null&&net())net().sendEv({e:"border",to:T.net,op:"say",s:t});};
  const free=(x,z)=>F.coast(x,z)>5&&!(C.cityWaterAt&&C.cityWaterAt(x,z))&&F.height(x,z)<230&&abs(F.height(x+3,z)-F.height(x-3,z))<2.4&&abs(F.height(x,z+3)-F.height(x,z-3))<2.4,unseen=(x,z,y)=>!C.leave||!C.leave.unseen||C.leave.unseen({x,y:y!=null?y:max(0,F.height(x,z))+1.3,z});
  function crossed(T){
    T.i=Q.head(T.i);T.from=Q.head(T.from);T.lvl=T.lvl||level(T.i,T.from);if(T.lvl==="wave"||T.i===T.from||T.i>=N)return null;const o=LIVE.find(q=>q.net===T.net&&!!q.group===!!T.group&&(!T.group||q.group===T.group));if(o){if(o.i===T.i)return o;stop(o);}
    if(LIVE.length>(phone?1:3))return null;const q=spotOf(T);if(!q)return null;T.x=q.x;T.z=q.z;T.st="seen?";T.t=0;T.roll=1.5;T.tick=0;LIVE.push(T);return T;}
  // who has eyes there: a tower, the men at the post, or somebody with a pair of glasses on the ridge
  function spotted(T,q){
    const t=TOW.men.find(m=>ok(m.p)&&m.by===T.i&&D(m,q)<(dark()?70:135));if(t){say(t.p,T.lvl==="shoot"?"Hey, you! Stop right there!":"Hey! You down there!",2.6);return true;}
    for(const p of F.borderGates())if(D({x:p.X,z:p.Z},q)<(dark()?70:120)&&p.men.some(m=>ok(m)))return true;return H(round(q.x),round(q.z),floor(performance.now()/1000)&1023)<(.10+.11*men(T.i))*(dark()?.7:1)*(rides(T)?1.4:1);}
  function patrol(T,q){
    const v=V();if(!v)return false;const h0=atan2(q.x-T.x,q.z-T.z);for(let k=0;k<9;k++){const a=h0+(k%2?1:-1)*((k+1)>>1)*.5+(H(T.n=(T.n||0)+1,k,0xb0)-.5)*.4,d=(phone?125:165)+(k%3)*28,x=q.x+sin(a)*d,z=q.z+cos(a)*d;if(Q.head(L.at(x,z))!==T.i||!free(x,z)||!unseen(x,z)||C.npcMintSafe&&!C.npcMintSafe(x,z,60))continue;
      const r=v.rig(T.i,{x,z},atan2(q.x-x,q.z-z),{gun:T.lvl==="shoot"||men(T.i)>2?1:0,men:phone?3:4,k});if(!r)continue;T.r=r;T.hp=sum(r);return true;}return false;}
  const sum=r=>r.crew.reduce((s,m)=>s+(m&&!m.dead?m.hp||0:0),0),team=T=>T.r?V().live(T.r):[],afoot=T=>team(T).filter(m=>!V().sits(m));
  const CALL={back:["That's far enough. Turn around.","You can't come in without papers. Go back."],hold:["Stop right there! Hands!","Hands up! You're on the wrong side of the line."],shoot:["Stop! Stop or we'll shoot!","Don't move! One more step and we'll shoot!"]};
  function step(T,dt){
    T.t+=dt;const q=spotOf(T),v=V();if(!q||off(T)){stop(T,T.net==null&&!T.group&&P().dead?"dead":T.group?"dead":"");return;}
    const at=L.at(q.x,q.z),out=at<0||at>=N||Q.head(at)!==T.i;if(out){T.out=(T.out||0)+dt;if(T.out>(T.lvl==="shoot"&&T.st==="fire"?6:1.5)&&L.edge(q.x,q.z)>(T.lvl==="shoot"?45:4)){stop(T,"left");return;}}else T.out=0;
    if(T.st==="seen?"){
      if((T.roll-=dt)<=0){T.roll=5;if(spotted(T,q))T.st="sent";else if(T.t>170||L.edge(q.x,q.z)>380){stop(T,"");return;}}return;}
    if(T.st==="sent"){if((T.roll-=dt)<=0){T.roll=1.2;if(patrol(T,q)){T.st="come";T.t=0;v.go(T.r.car,{target:bodyOf(T)},phone?20:25,{stopDist:9});}else if(T.t>90)stop(T,"");}return;}
    const c=T.r.car,m=team(T);if(!m.length){stop(T,"beaten");return;}
    const near=m.reduce((b,x)=>min(b,D(x.inCar?c.pos:x.pos,q)),1e9),hot=sum(T.r)<T.hp-1;if(hot&&T.st!=="fire"&&!T.group){T.lvl="shoot";T.st="fire";T.said=1;T.t=3;dismount(T);}
    if(T.st==="come"){
      const d=D(c.pos,q);if(c.dead||c.player||d<(rides(T)?15:24)||T.t>18&&abs(c.v||0)<.5&&d<95||T.t>60){if(d>150){stop(T,"lost");return;}v.halt(c);dismount(T);T.st="call";T.t=0;const s=CALL[T.lvl][(T.n||0)%2];say(afoot(T)[0]||m[0],s,3);tells(T,s);if(T.group)T.group.halt=1;}return;}
    if(T.st==="call"){
      // they come at him at a run, spread out, rifles up; for the cuffs one of them comes all the way
      afoot(T).forEach((x,k)=>{if(x.rage||x._cbzArc||x._seizing)return;const a=atan2(x.pos.x-q.x,x.pos.z-q.z)+(k-1)*.012,d=D(x.pos,q),w=T.lvl==="hold"&&k===0&&!T.group?(T.t>4.5||C.playerChar&&C.playerChar.handsUp||T.net!=null?.95:2.6):6+k*1.3,hx=q.x+sin(a)*w,hz=q.z+cos(a)*w;jog(x,hx,hz,d>w+7?3.7:d>w+.3?1.9:0,atan2(q.x-x.pos.x,q.z-x.pos.z));if(!x._up){x._up=1;if(C.actorHolster)safe(()=>C.actorHolster(x,false));}x.poseAimBack=d<34&&!(w<1&&d<3.4);});
      if(T.lvl==="back"){if(T.group){if(T.t>5)group.back(T);if(T.t>6)stop(T,"back");return;}if(out)return;const far=hypot(q.x-T.x,q.z-T.z);if(T.d0==null)T.d0=L.edge(q.x,q.z);if(T.t>16&&L.edge(q.x,q.z)>T.d0-6||T.t>7&&L.edge(q.x,q.z)>T.d0+34||far>400){T.lvl="hold";T.t=0;const s="Get on your knees! Hands on your head!";say(m[0],s,3);tells(T,s);}return;}
      if(T.lvl==="hold"){if(T.group){group.held(T,dt);return;}cuffs(T,q,dt);return;}
      if(T.t>2.8){T.st="fire";T.t=0;if(T.group)group.run(T);}return;}
    if(T.st==="fire"){
      if((T.tick-=dt)<=0){T.tick=.6;const f=T.group?T.group.men.filter(ok):[bodyOf(T)];if(!f.length||!f[0]){stop(T,"dead");return;}afoot(T).forEach((x,k)=>{const y=f[k%f.length];x.moveOrder=null;x.poseAimBack=false;if(x.rage!==y&&y&&y.pos)v.rage(x,y);});}
      const x=T.r.mount;if(x&&!x.dead&&ok(x.gunner)&&!x.you){const f=bodyOf(T);if(f&&near<140)C.gunMount.serve(x,f,dt,{range:120});}
      // he drives: so do they
      if(rides(T)&&near>70&&v.driver(T.r)&&T.st==="fire"){if(!T.chase){T.chase=1;v.go(c,{target:bodyOf(T)},28);}}else if(T.chase&&near<40){T.chase=0;v.halt(c);}
      if(near>260||T.t>120)stop(T,"lost");}}
  // where to, how fast, looking where; for as long as it is said again (peds.js moveOrder)
  const ORD=new WeakMap(),hands=(m,on)=>{m.surrender=!!on;m.surrenderT=on?120:0;m.poseHandsUp=!!on;};
  function jog(m,x,z,v,face){if(m._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(m,"watch"));m.controlled=false;m.pause=0;let o=ORD.get(m);if(!o)ORD.set(m,o={stop:.3,leg:false,strafe:false,vffX:0,vffZ:0});o.x=x;o.z=z;o.speed=v;o.face=v>2.5?null:face;o.t=C.now||1;m.moveOrder=o;if(m.state!=="walk")m.state="walk";}
  function dismount(T){const v=V();v.halt(T.r.car);for(const m of team(T))if(m._role!=="gun"&&!(m._role==="driver"&&rides(T)))v.out(T.r,m);}
  // the wrists: his own machine closes them (city/wanted.js, net/netcases.js)
  function cuffs(T,q,dt){
    const m=afoot(T)[0];if(!m)return;const d=D(m.pos,q);
    if(!T.star){T.star=1;if(T.net!=null){if(C.netHeat)C.netHeat(T.net,1);}else if(!(C.jurisdiction&&C.jurisdiction.intercept(Q.id(T.i)))&&!(g.wanted>0)&&C.cityAddStars)C.cityAddStars(1,"Illegal crossing");}
    if(T.net==null&&!(g.wanted>0)&&d<60&&C.cityRaiseStars)C.cityRaiseStars(1);                                                          // (they are looking at him: he is not forgotten meanwhile)
    if(m._seizing)return;T.hand=(T.hand||0)-dt;
    if(!rides(T)&&T.hand<=0){
      if(T.net!=null){if(d<1.75){T.hand=.7;m.sees=true;safe(()=>C.netCuff(m,bodyOf(T)));}}
      // hands up: the cuffs. Not: they are asked for once more, and then he is brought down (wanted.js, verbs.js tackle)
      else{const up=!!(C.playerChar&&C.playerChar.handsUp||C.wayOut&&C.wayOut.holding&&C.wayOut.holding());
        if(up&&d<1.7){T.hand=1;if(safe(()=>C.cityArrestTake(m,{surrender:true}),false)){got(T);return;}}
        else if(!up&&T.t>4.5&&d<2.3&&C.verbs&&C.verbs.tackle){T.hand=1.8;m.moveOrder=null;m.poseAimBack=false;const s=safe(()=>C.verbs.tackle(m,you(),{far:true,backup:afoot(T).filter(x=>x!==m&&D(x.pos,q)<7).length,onEnd(r){m._seizing=null;const o=r&&r.result&&r.result.outcome;if(o!=="open"&&o!=="wall")return;if(C.arrest&&C.arrest.subdue)C.arrest.subdue(2.2,"pinned");if(safe(()=>C.cityArrestTake(m,{pinned:true,violent:true}),false))got(T);}}),null);if(s){m._seizing=s;return;}}}}
    // he runs or drives off: it is in every radio now
    if(T.t>14&&T.star<2){T.star=2;if(T.net!=null){if(C.netHeat)C.netHeat(T.net,2);}else if(C.cityRaiseStars)C.cityRaiseStars(2,"Ran from the border guard");}
    if(T.t>45||d>120)stop(T,"lost");}
  const got=T=>{const k=LIVE.indexOf(T);if(k>=0)LIVE.splice(k,1);T.st="done";note(T,"held");for(const x of afoot(T)){x.poseAimBack=false;x.moveOrder=null;}setTimeout(()=>leave(T),30000);};
  function leave(T){const v=V();if(!T.r)return;for(const m of team(T)){m.rage=null;m.poseAimBack=false;m.moveOrder=null;m._up=0;}const c=T.r.car;if(!c.dead&&!c.player){for(const m of afoot(T))if(D(m.pos,c.pos)<24)v.aboard(T.r,m,!v.driver(T.r)?"driver":m._role==="driver"?"shotgun":m._role);if(v.driver(T.r)){const p=home(T.i);if(p)v.go(c,p,15);}}v.leave(T.r,null);T.r=null;}
  const home=i=>{const b=F.bases&&F.bases[i];return b&&b.gate?{x:b.gate.x,z:b.gate.z}:F.places[i]?{x:F.places[i][1],z:F.places[i][2]}:null;};
  function stop(T,why){const k=LIVE.indexOf(T);if(k>=0)LIVE.splice(k,1);if(why==="dead")note(T,"shot");else if(why==="back"||why==="left"&&T.r)note(T,"back");else if(why==="beaten"){wire("A border patrol from "+short(T.i)+" was attacked and killed near "+short(T.from)+".");Q.sour(T.i,T.from,-10);}if(T.r)leave(T);if(T.group)group.done(T,why);}
  // what it was, in the paper
  function note(T,what){
    const t=tally(T.i);if(!T.group)t[what]=(t[what]||0)+1;const who=T.group?"":T.net!=null&&C.net.players&&C.net.players.get(T.net)?C.net.players.get(T.net).name||"A man":C.cityPlayerName&&C.cityPlayerName()||"A man";if(T.group)return;
    if(what==="shot"){wire(short(T.i)+"'s border guards shot "+who+" crossing over from "+short(T.from)+".");Q.sour(T.from,T.i,-4);if(F.outcry)F.outcry.stir(T.i,9,"border","THEY ARE PEOPLE","the shooting at the border");}else if(what==="held")wire(who+" was arrested crossing the border from "+short(T.from)+" into "+short(T.i)+".");save();}

  // ================================================================ the men in the towers
  const TOW={men:[],t:0,sig:""},DECK=3.2;
  function towerAt(e,k,s,by){const l=hypot(s.u-s.x,s.v-s.z)||1,tx=(s.u-s.x)/l,tz=(s.v-s.z)/l,mx=(s.x+s.u)/2,mz=(s.z+s.v)/2,side=L.at(mx-tz*46,mz+tx*46)===by?1:-1,o=side*(k==="concrete"?2.6:2.2),top=s.hi+{concrete:10,steel:7,log:6}[k];return{x:mx-tz*o,z:mz+tx*o,y:top+(k==="concrete"?1.6:.6)+.25,face:atan2(tz*side,-tx*side),by};}
  function towers(){
    const p=me();if(!p)return;const R=phone?150:235;
    for(let k=TOW.men.length-1;k>=0;k--){const m=TOW.men[k],d=D(m,p);if(ok(m.p)&&d<R+70&&W.standing(m.key,m.n))continue;if(m.p&&!m.p.dead&&!unseen(m.x,m.z,m.y))continue;if(m.p&&!m.p.dead){if(m.p._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(m.p,"off"));if(C.cityUnpostNpc)safe(()=>C.cityUnpostNpc(m.p));}const q=C.platforms?C.platforms.indexOf(m.deck):-1;if(q>=0)C.platforms.splice(q,1);TOW.men.splice(k,1);}
    if(TOW.men.length>=(phone?2:5)||!W._live)return;
    for(const [id,e] of W._live){const key=id.split(":")[0],by=+key.split(">")[0],to=+key.split(">")[1],h=Q.head(by);if(level(h,to)==="wave"&&men(h)<2)continue;
      for(const s of e.S){if(s.n%27!==13||s.n>=e.up||e.hit.has(s.n)||men(h)<2&&s.n%54!==13)continue;const mx=(s.x+s.u)/2,mz=(s.z+s.v)/2,d=hypot(mx-p.x,mz-p.z);if(d>R||d<45||TOW.men.some(m=>m.key===key&&m.n===s.n))continue;if((TOW.dead||{})[key+s.n]>=day())continue;
        const q=towerAt(e,e.k,s,by);if(!unseen(q.x,q.z,q.y))continue;const deck={minX:q.x-DECK/2,maxX:q.x+DECK/2,minZ:q.z-DECK/2,maxZ:q.z+DECK/2,top:q.y};const m=F.soldier(h,{x:q.x,z:q.z,face:q.face},{src:"watch",allowVisibleSpawn:true,pieces:true},TOW.H&&TOW.H.of===key+s.n?TOW.H:(TOW.H={of:key+s.n}));if(!m)return;TOW.H=null;
        if(C.platforms)C.platforms.push(deck);m.pos.y=q.y;if(m.group)m.group.position.set(q.x,q.y,q.z);if(C.bodyTeleported)safe(()=>C.bodyTeleported(m));m.controlled=false;const T_={p:m,x:q.x,y:q.y,z:q.z,key,n:s.n,by:h,to,deck};
        if(C.cityPostStand)safe(()=>C.cityPostStand(m,{x:q.x,z:q.z,y:q.y,face:q.face,kind:"watch",leash:2,radius:.8,relaxed:false,minStars:9,tag:"tower",threat:()=>{const I=LIVE.find(I=>I.i===h&&I.st==="fire"),b=I&&bodyOf(I);return b&&b.pos&&D(b.pos,T_)<120?b:null;}}));TOW.men.push(T_);return;}}}

  // ================================================================ WHO COMES AT NIGHT
  const bad=i=>{const r=rec(i),w=C.polwar&&C.polwar.activeWarFor?C.polwar.activeWarFor(Q.id(i)):null;return(w?32:0)+max(0,48-Q.calm(i))*.8+max(0,50-(r&&r.approval!=null?r.approval:50))*.5+(1-Q.LAND[i].w)*16+(F.outcry?F.outcry.heat(i)*.2:0);};
  const flow=(a,b)=>{a=Q.head(a);b=Q.head(b);return a===b?0:max(0,round((bad(a)-bad(b)+(Q.LAND[b].w-Q.LAND[a].w)*26-9)*.8+H(a*17+b,day(),0xb1)*9-3));};
  const PAIRS=()=>{const o=[],s={};for(const q of L.cross){const a=Q.head(q.a),b=Q.head(q.b);if(a>=N||b>=N||a===b||s[a+">"+b])continue;s[a+">"+b]=s[b+">"+a]=1;o.push([a,b],[b,a]);}return o;};
  const tally=i=>{const r=Q.row(Q.head(i));return r.gc||(r.gc={in:0,back:0,held:0,shot:0});};
  function daily(){
    const d=day();
    for(let i=0;i<N;i++){if(Q.head(i)!==i)continue;const r=Q.row(i);if(r.gm>1&&!Q.pay(i,PAY[r.gm]*(1+Q.LAND[i].w))){r.gm=1;if(Q.yours(i))wire(short(i)+" has run out of money to pay its border guards, and they've gone home.");}
      if(r.gt)r.gt=r.gt.filter(q=>{if(q.d>d)return true;if(q.lvl!=null){if(q.lvl)(r.gd||(r.gd={}))[q.k]=q.lvl;else if(r.gd)delete r.gd[q.k];}if(q.e!=null){if(q.k==="*"){if(q.e)r.entry=q.e;else delete r.entry;}else if(r.entryOf){if(q.e)r.entryOf[q.k]=q.e;else delete r.entryOf[q.k];}}return false;});
      if(r.gc)for(const k in r.gc)r.gc[k]=floor(r.gc[k]*.8);}
    let told=0;const T={};
    for(const [a,b] of PAIRS()){const n=flow(a,b);if(n<2)continue;const l=level(b,a),law=C.passport&&C.passport.law?C.passport.law(Q.id(b),Q.id(a)):"standard",cov=W.cover(a,b),wall=W.of(a,b),t=tally(b),o={in:0,back:0,held:0,shot:0};
      if(law==="open"||l==="wave"){o.in=n;}
      else{const come=round(n*(1-.7*cov)),got=round(come*min(.92,.2+.18*men(b)+.25*cov));o.in=come-got;if(l==="shoot"){o.shot=round(got*.3);o.back=got-o.shot;}else o[l==="hold"?"held":"back"]=got;}
      for(const k in o){t[k]+=o[k];(T[b]||(T[b]={}))[k]=(T[b][k]||0)+o[k];}T[b].from=T[b].from==null||n>T[b].n?a:T[b].from;T[b].n=max(T[b].n||0,n);
      if(o.shot){Q.sour(a,b,-min(9,2+o.shot));if(F.outcry)F.outcry.stir(b,min(26,5+o.shot*4),"border","THEY ARE PEOPLE","the dead at the border");}
      if(o.in>12&&F.outcry&&!S.decree(b))F.outcry.stir(b,min(9,o.in/4),"open","WHO GUARDS US","the open border");
      if(o.in){const r=rec(b);if(r)r.treasury=(+r.treasury||0)+o.in*22;move(a,-min(2,n/18));}}
    // one line of it in the paper; your own country's always
    for(const b in T){const t=T[b],mine=Q.yours(+b);if(!mine&&(told||t.shot<2&&H(+b,d,0xb2)>.12))continue;if(!mine)told=1;const from=short(t.from),s=[];if(t.shot)s.push(t.shot+(t.shot===1?" person was":" people were")+" shot");if(t.held)s.push(t.held+" were held");if(t.back)s.push(t.back+" were sent back");if(t.in)s.push(t.in+" got in");if(s.length&&(mine||t.shot||t.in>8))wire("The border of "+short(+b)+" last night, most of them from "+from+": "+s.join(", ")+".");}
    save();}

  /* A HANDFUL OF THEM, WHERE YOU ARE: three to five with what they can carry, over the field at a place where no wall stands, or to the arm
     at the post when one does */
  const group={now:null,t:20,WHERE:["Is this it? Did we make it?","Stay low and keep walking.","My cousin said to turn left when we see the lights."],ASK:["Please, we can't go back there. They'll kill us.","Please. We just want to work.","We've been walking for four days."],YARD:["Do you have any water?","Do you know how long they're going to keep us here?"],
    // (who: which of the bags and coats come next. notes: one for each of them, then he is made a piece at a time and not there before he is
    // done, city/occupy.js; `ask`: only whether all of them are. Made whole they were 53 ms each, three in one step)
    men(a,q,h,n,notes,who,ask){if(who==null)who=this.deal();const o=[];for(let k=0;k<n;k++){who++;const x=q.x+cos(h)*(k-(n-1)/2)*1.5-sin(h)*(k%2)*1.7,z=q.z-sin(h)*(k-(n-1)/2)*1.5-cos(h)*(k%2)*1.7,s={src:"watch",kind:"civilian",archetype:["laborer","worker","student","retiree"][k%4],outfit:["farmer","denim_jacket","hiker","hoodie","coveralls"][(k*2+who%5)%5],gender:H(round(x),k,0xb3)<.45?"f":"m",aggr:.05,wealth:.05,hp:80,behavior:"passive"};
      if(ask){if(!safe(()=>C.cityPostAhead(notes[k],x,z,s),true))return false;continue;}
      const m=safe(()=>notes?C.cityPostSoon(notes[k],x,z,s):C.cityPostNpc(x,z,s),null);if(!m)continue;F.part(m);m._walker=a;m.baseSpeed=1.55+H(k,round(z),0xb4)*.25;m.cash=round(H(k,round(x),0xb5)*60);m._bag=[["pack",0x4a5a3a],["bedroll+pack",0x5b4632],["sack",0x7a6a4c],["pack",0x33424f],["knotted",0x6d3b32]][who%5];o.push(m);}return ask?true:o;},
    deal(){return(this.dealt=(this.dealt||0)+1)*2;},
    // they are on their way: there when all of them are made and nobody looks at the place
    arrive(dt){const q=this.due,p=me(),d=D(q.S,p);if((q.t+=dt)>25||d>240||d<40){for(const h of q.H)if(h.J)h.J.drop();this.due=null;return;}
      if(!this.men(q.a,q.S,q.h,q.n,q.H,q.who,true)||!unseen(q.S.x,q.S.z))return;this.due=null;const M=this.men(q.a,q.S,q.h,q.n,q.H,q.who);
      if(M.length<2){for(const m of M)drop(m);return;}this.now={a:q.a,b:q.b,men:M,S:q.S,G:q.G,M:q.M,t:0,st:"walk",tick:0};},
    // where the line is nearest in this direction, and whether something stands on it
    line(p,h){const a=L.at(p.x,p.z);let lo=0,hi=0;for(let d=40;d<=300;d+=20){const b=L.at(p.x+sin(h)*d,p.z+cos(h)*d);if(b>=0&&b<N&&Q.head(b)!==Q.head(a)){hi=d;break;}lo=d;}if(!hi)return null;for(let k=0;k<6;k++){const m=(lo+hi)/2,b=L.at(p.x+sin(h)*m,p.z+cos(h)*m);if(b>=0&&b<N&&Q.head(b)!==Q.head(a))hi=m;else lo=m;}const q={x:p.x+sin(h)*hi,z:p.z+cos(h)*hi,h,here:Q.head(a),there:Q.head(L.at(p.x+sin(h)*hi,p.z+cos(h)*hi))};
      const w=W.of(q.here,q.there);if(w){const c=W.cut(q.here,q.there),key=w.by+">"+w.to,s=c.find(s=>hypot((s.x+s.u)/2-q.x,(s.z+s.v)/2-q.z)<11);q.wall=!!(s&&W.standing(key,s.n));}return q;},
    come(){
      const p=me(),A=L.at(p.x,p.z);if(!(A>=0&&A<N)||L.edge(p.x,p.z)>230||P()._aircraft)return false;const h0=H(day()*7+(this.try=(this.try|0)+1),floor(hour()*6),0xb6)*PI*2,all=[];for(let k=0;k<10;k++){const q=this.line(p,h0+k*PI/5);if(q&&!q.wall)all.push(q);}
      all.sort((u,v)=>D(u,p)-D(v,p));for(const q of all){let a=q.here,b=q.there,s=-1;if(flow(b,a)>flow(a,b)){a=q.there;b=q.here;s=1;}if(flow(a,b)<3)continue;const dx=sin(q.h)*s,dz=cos(q.h)*s,S0={x:q.x+dx*46,z:q.z+dz*46},G={x:q.x-dx*150,z:q.z-dz*150},M={x:q.x,z:q.z};       /* (they come from the far side of it when they come to you) */
        if(D(S0,p)<48||D(S0,p)>215||!free(S0.x,S0.z)||!free(M.x,M.z)||!unseen(S0.x,S0.z)||C.npcMintSafe&&!C.npcMintSafe(S0.x,S0.z,30))continue;const n=phone?3:3+floor(H(day(),round(S0.x),0xb7)*3);this.due={a,b,S:S0,G,M,h:atan2(-dx,-dz),n,H:Array.from({length:n},()=>({})),who:this.deal(),t:0};return true;}
      return false;},
    go(K,to,v){K.way=to;K.v=v||1.4;},
    // every frame: they walk, close together, each at his own step, with what they own on their backs
    move(){const K=this.now;if(!K)return;K.men.forEach((m,k)=>{if(!ok(m)||m.rage)return;if(m._bag&&C.wornKit&&m.char&&m.char.torsoShape&&!(m.char._wornKit&&m.char._wornKit.userData.kind===m._bag[0]))safe(()=>C.wornKit.wear(m.char,m._bag[0],m._bag[1]));if(!K.way||m.controlled)return;const x=K.way.x+(k%3-1)*1.4,z=K.way.z+(k/3|0)*1.6,d=hypot(x-m.pos.x,z-m.pos.z);jog(m,x,z,d>.6?K.v*(.94+H(k,K.a,0xbc)*.14):0,null);});},
    step(dt){
      const K=this.now,p=me();if(!K){if(this.due)return this.arrive(dt);if((this.t-=dt)>0)return;this.t=dark()?14:40;if(guest()||F.rising&&F.rising.now||V()&&(V().raid||V().run))return;if(this.come())this.t=dark()?110:260;return;}
      K.t+=dt;const M=K.men.filter(ok);if(!M.length){if(!K.T)this.now=null;else if(K.T.st!=="fire")this.now=null;return;}const m=M[0],d=D(m.pos,p);
      if(d>300&&M.every(x=>unseen(x.pos.x,x.pos.z))){for(const x of M)drop(x);this.now=null;return;}
      if(K.st==="walk"){if((K.tick-=dt)<=0){K.tick=1.2;const over=Q.head(L.at(m.pos.x,m.pos.z))===K.b;this.go(K,over?K.G:K.M.done?K.G:K.M);if(D(m.pos,K.M)<9)K.M.done=1;if(over&&!K.over){K.over=1;if(d<40)say(m,this.WHERE[0],2.8);const l=level(K.b,K.a);if(l!=="wave"&&H(day(),round(K.S.x+K.S.z),0xb8)<.35+.2*men(K.b)){K.T={i:K.b,from:K.a,group:K,lvl:l};const T=crossed(K.T);if(T){T.st="sent";T.roll=3;}else K.T=null;}else tally(K.b).in+=M.length;}else if(!K.over&&d<22&&!K.said){K.said=1;say(m,this.WHERE[1],2.6);}
          if(D(m.pos,K.G)<16){K.st="gone";K.way=null;for(const x of M){x.moveOrder=null;x.controlled=false;if(C.leave&&C.leave.go)safe(()=>C.leave.go(x,{tag:"watch"}));}if(d<30)say(M[1]||m,this.WHERE[2],3);}}
        if(K.halt&&K.st==="walk"){K.st="stopped";K.way=null;for(const x of M){if(x._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(x,"stop"));x.controlled=true;x.state="idle";hands(x,1);}say(m,pickOf(this.ASK),3);}}
      else if(K.st==="gone"&&K.t>200)this.now=null;},
    back(T){const K=T.group;if(K.st==="back")return;K.st="back";tally(T.i).back+=K.men.filter(ok).length;for(const m of K.men)if(ok(m)){m.controlled=false;hands(m,0);}this.go(K,{x:K.S.x+(K.S.x-K.M.x)*2,z:K.S.z+(K.S.z-K.M.z)*2});say(K.men.filter(ok)[1]||K.men.find(ok),"Come on. We'll try again tomorrow.",2.8);},
    // both knees, hands behind the head (character.js kneel, with arms of its own)
    down(m){const ch=m.char;if(!ch)return;if(C.moves&&C.moves.kneel)safe(()=>C.moves.kneel(m));if(C.charPoses&&!C.charPoses.heldKneel)C.charPoses.heldKneel=(ch,dt)=>{const J=ch.low||{},k=1-Math.exp(-8*dt),to=(o,a,x,y,z)=>{if(!o)return;o.rotation.x+=(x-o.rotation.x)*k;o.rotation.y+=(y-o.rotation.y)*k;o.rotation.z+=(z-o.rotation.z)*k;};ch.kneelBoth=min(1,(ch.kneelBoth||0)+dt*1.6);to(ch.parts&&ch.parts.ra,0,-2.55,0,-.62);to(ch.parts&&ch.parts.la,0,-2.55,0,.62);to(J.ra,0,-2.05,0,.55);to(J.la,0,-2.05,0,-.55);if(ch.neck)ch.neck.rotation.x+=(.22-ch.neck.rotation.x)*k;};ch.pose="heldKneel";m._heldK=1;},
    up(m){const ch=m.char;if(m._heldK&&ch){if(ch.pose==="heldKneel")ch.pose=null;ch.kneelBoth=0;m._heldK=0;}if(C.moves&&C.moves.stand)safe(()=>C.moves.stand(m));},
    // on their knees, and then with the men to the yard behind the post, if one is near; or into the dark behind the pickup's lights
    held(T,dt){const K=T.group,M=K.men.filter(ok);if(K.st!=="held"){K.st="held";K.h=0;tally(T.i).held+=M.length;for(const m of M){m.controlled=true;hands(m,0);this.down(m);}say(afoot(T)[0],"Everybody get down on your knees! Put your bags in front of you!",3);}
      K.h+=dt;if(K.h>13&&!K.led){K.led=1;const y=yard.near(T.i,T.r.car.pos,330);K.to=y?y.gate:{x:T.r.car.pos.x+(T.r.car.pos.x-K.M.x)*1.6,z:T.r.car.pos.z+(T.r.car.pos.z-K.M.z)*1.6};K.y=y;for(const m of M)this.up(m);say(afoot(T)[0],y?"Okay, on your feet. Walk to the post.":"Okay, on your feet. Everybody in the truck.",3);setTimeout(()=>{for(const m of M)if(ok(m)){m.controlled=false;hands(m,1);}this.go(K,K.to,1.25);},1400);}
      if(K.led){if((T.tick2=(T.tick2||0)-dt)<=0){T.tick2=1;afoot(T).forEach((s,k)=>{const m=M[k%M.length];if(m)s._by=[m,k];});}afoot(T).forEach(s=>{const b=s._by;if(b&&ok(b[0])&&!s.rage){const e=b[0],h=e.group?e.group.rotation.y:0,o=b[1]%2?1.9:-1.9;jog(s,e.pos.x+cos(h)*o-sin(h)*1.2,e.pos.z-sin(h)*o-cos(h)*1.2,hypot(e.pos.x-s.pos.x,e.pos.z-s.pos.z)>5?2.8:1.3,null);s.poseAimBack=false;}});const m=M[0];if(!m||D(m.pos,K.to)<6&&K.h>18||K.h>150){if(K.y)yard.take(K.y,M);else for(const x of M)drop(x,true);stop(T,"yard");this.now=null;}}},
    run(T){const K=T.group;K.st="run";K.way=null;for(const m of K.men)if(ok(m)){m.moveOrder=null;m.controlled=false;hands(m,0);if(m._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(m,"run"));m.fear=10;m.baseSpeed=3.1;if(C.cityBrain&&C.cityBrain.perform)safe(()=>C.cityBrain.perform(m,"flee",{x:T.r.car.pos.x,z:T.r.car.pos.z,armed:true}));}K.n0=K.men.length;},
    done(T,why){const K=T.group,M=K.men.filter(ok);K.T=null;if(K.st==="run"||why==="dead"){const n=K.men.length-M.length;tally(T.i).shot+=n;if(n){wire(n+(n===1?" person was":" people were")+" shot at the border between "+short(T.from)+" and "+short(T.i)+". They appear to have been unarmed refugees.");Q.sour(T.from,T.i,-5-n);if(F.outcry)F.outcry.stir(T.i,8+n*5,"border","THEY ARE PEOPLE","the dead at the border");}}K.st=K.st==="yard"?"yard":"gone";for(const m of M){if(m.controlled&&K.st==="gone"&&why!=="yard"){m.controlled=false;hands(m,0);}}K.t=170;},
  };
  let nth=0;const pickOf=a=>a[(nth++)%a.length],drop=(m,soft)=>{if(!m||m.dead)return;if(m._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(m,"off"));if(soft&&!unseen(m.pos.x,m.pos.z)){m.controlled=false;if(C.leave&&C.leave.go)safe(()=>C.leave.go(m,{tag:"watch"}));}else if(C.cityUnpostNpc)safe(()=>C.cityUnpostNpc(m));};

  /* THE YARD: mesh between posts, a roof over half of it, two benches, behind the post on the side of whoever holds people. It is put up when he
     has somebody to put in it, and nobody looks. Who stands in it can be let out by anybody with a hand for the bolt */
  const THREE=window.THREE,yard={all:[],
    at(p,s){const u=s*31,v=s*23.5;return{x:p.X+u*p.dx-v*p.dz,z:p.Z+u*p.dz+v*p.dx};},
    near(i,q,r){const y=this.all.filter(y=>y.i===i&&D(y,q)<r).sort((a,b)=>D(a,q)-D(b,q))[0];return y||null;},
    want(){
      const p=me();for(let k=this.all.length-1;k>=0;k--){const y=this.all[k],d=D(y,p);if(y.arena!==C.city.arena||(d>420||!(tally(y.i).held>0)&&!y.men.some(ok)&&d>90)&&C.unseen({x:y.x,y:F.height(y.x,y.z),z:y.z,r:8,h:3})){for(const m of y.men){if(m._propSeat&&C.propSeatRelease)safe(()=>C.propSeatRelease(m));drop(m);}if(C.propUnregister)safe(()=>C.propUnregister(y.bench.map(b=>b.seat).filter(Boolean)));if(y.g){y.g.removeFromParent();y.g.traverse(m=>m.geometry&&m.geometry.dispose());}if(C.colliders){for(const c of y.cols){const n=C.colliders.indexOf(c);if(n>=0)C.colliders.splice(n,1);}C.markCollidersDirty&&C.markCollidersDirty();}this.all.splice(k,1);}}
      if(this.all.length>1||!THREE)return;for(const P_ of F.borderGates()){if(P_.fence||D({x:P_.X,z:P_.Z},p)>max(330,min(900,C.sight().reach+30)))continue;for(const s of [-1,1]){const i=Q.head(s<0?P_.a:P_.b),q=this.at(P_,s);if(i>=N||tally(i).held<3||level(i,s<0?P_.b:P_.a)!=="hold"||this.all.some(y=>D(y,q)<30))continue;const d=D(q,p);if(d<34||!C.unseen({x:q.x,y:F.height(q.x,q.z),z:q.z,r:8,h:3}))continue;if([[-6,-5],[6,-5],[-6,5],[6,5],[0,0]].some(e=>abs(F.height(q.x+e[0],q.z+e[1])-F.height(q.x,q.z))>.9||F.roadGap&&F.roadGap(q.x+e[0],q.z+e[1])<4||F.coast(q.x+e[0],q.z+e[1])<4))continue;this.build(P_,s,i,q);return;}}
      for(const y of this.all)if(!y.sent&&D(y,p)<240&&y.men.filter(ok).length<min(phone?3:6,tally(y.i).held)&&!y.open&&!guest()&&unseen(y.x,y.z)){if(!y.H){y.H=[{}];y.who=group.deal();}const m=group.men(y.from,{x:y.x+(H(y.men.length,3,0xb9)-.5)*5,z:y.z+(H(y.men.length,4,0xb9)-.5)*4},y.h,1,y.H,y.who)[0];if(!m){if(!y.H[0].J)y.sent=1;return;}y.H=null;this.sit(y,m);return;}},
    sit(y,m){const k=y.men.length;y.men.push(m);if(m._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(m,"in"));m.controlled=true;m.state="idle";const b=y.bench[k%y.bench.length];if(k<y.bench.length&&C.propSit&&b.seat&&safe(()=>C.propSit(m,b.seat,{instant:true}),false)){m._bag=null;return;}m.pos.set(b.x+sin(b.face)*(1.1+k*.3),m.pos.y,b.z+cos(b.face)*(1.1+k*.3));if(C.bodyTeleported)safe(()=>C.bodyTeleported(m));if(m.group)m.group.rotation.y=b.face+(k-2)*.7;},
    take(y,M){for(const m of M){if(m._post&&C.cityPostRelease)safe(()=>C.cityPostRelease(m,"in"));this.walk(y,m);}},
    walk(y,m){m.controlled=false;m.moveOrder=null;hands(m,0);const b=y.bench[y.men.length%y.bench.length];F.roadmen.walk(m,b.x+sin(b.face)*1.1,b.z+cos(b.face)*1.1);y.men.push(m);},
    build(p,s,i,q){
      const h=p.dx?0:-PI/2,gr=new THREE.Group(),y0=F.height(q.x,q.z),c=cos(h),n=sin(h),w=(x,z)=>({x:q.x+x*c+z*n,z:q.z-x*n+z*c}),geos={steel:[],wire:[],roof:[],wood:[],slab:[]},box=(k,x,yy,z,a,b,d,ry)=>{const e=new THREE.BoxGeometry(a,b,d);if(ry)e.rotateY(ry);e.translate(x,yy,z);geos[k].push(e);},X=6,Z=4.6,hi=2.7,door=s>0?-1:1;
      const run=(x0,z0,x1,z1,gap)=>{const l=hypot(x1-x0,z1-z0),ry=atan2(x1-x0,z1-z0),m=round(l/2.4);for(let k=0;k<=m;k++)box("steel",x0+(x1-x0)*k/m,hi/2,z0+(z1-z0)*k/m,.08,hi,.08);for(const yy of [.12,1.35,hi-.06])box("steel",(x0+x1)/2,yy,(z0+z1)/2,.045,.045,l,ry);const st=phone?.3:.17;for(let e=st;e<l;e+=st)box("wire",x0+(x1-x0)*e/l,hi/2,z0+(z1-z0)*e/l,.014,hi-.1,.014,ry);for(let yy=.3;yy<hi;yy+=phone?.5:.3)box("wire",(x0+x1)/2,yy,(z0+z1)/2,.012,.012,l,ry);};
      run(-X,-Z,X,-Z);run(-X,Z,X,Z);run(-X*door,-Z,-X*door,Z);run(X*door,-Z,X*door,-1.1);run(X*door,1.1,X*door,Z);
      box("slab",0,-.47,0,2*X+.5,1,2*Z+.5);for(const x of [-X+.4,X-.4])for(const z of [.6,Z-.3])box("steel",x,1.45,z,.09,2.9,.09);box("roof",0,2.95,Z/2+.2,2*X-.2,.05,Z+.1);for(const z of [1.1,Z-.7])box("roof",0,2.86,z,2*X-.4,.12,.07);
      const bench=[];for(const x of [-2.9,2.9]){box("wood",x,.44,Z-.75,3.4,.06,.42);for(const e of [-1.4,1.4])box("steel",x+e,.21,Z-.75,.07,.42,.36);for(const e of [-1,0,1]){const b=w(x+e,Z-.75);bench.push({x:b.x,z:b.z,face:h+PI,seat:C.propRegisterSeat?safe(()=>C.propRegisterSeat(b.x,y0+.03,b.z,h+PI,"bench",null,{cushion:.47}),null):null});}}
      const MAT=yard.mat||(yard.mat={steel:new THREE.MeshLambertMaterial({color:0x3a3f42,name:"yard steel"}),wire:new THREE.MeshLambertMaterial({color:0x4b5153,name:"yard wire"}),roof:new THREE.MeshLambertMaterial({color:0x343a3a,name:"yard roof",side:THREE.DoubleSide}),slab:new THREE.MeshLambertMaterial({color:0x3f3d38,name:"yard slab"}),wood:new THREE.MeshLambertMaterial({color:0x4c3a26,name:"yard bench"})});
      for(const k in geos){const e=THREE.BufferGeometryUtils.mergeGeometries(geos[k]);for(const o of geos[k])o.dispose();const m=new THREE.Mesh(e,MAT[k]);m.castShadow=k!=="wire";m.receiveShadow=true;m.name="holding yard";if(k==="wire")m.userData.drawDist=150;gr.add(m);}
      const leaf=new THREE.Mesh(THREE.BufferGeometryUtils.mergeGeometries([...[.12,1.3,2.5].map(yy=>new THREE.BoxGeometry(.05,.05,2.1).translate(0,yy,1.05)),...[0,2.1].map(z=>new THREE.BoxGeometry(.05,2.45,.05).translate(0,1.3,z)),...Array.from({length:phone?6:12},(_,k)=>new THREE.BoxGeometry(.014,2.4,.014).translate(0,1.3,.16+k*(phone?.32:.165)))]),MAT.steel);leaf.position.set(X*door,0,-1.05);leaf.name="yard gate";leaf.castShadow=true;gr.add(leaf);
      gr.position.set(q.x,y0,q.z);gr.rotation.y=h;gr.name="holding yard";gr.userData.dynamic=true;gr.userData.drawDist=400;(C.city.arena.root||C.scene).add(gr);gr.updateMatrixWorld(true);
      const cols=[],wall=(x0,z0,x1,z1)=>{const a=w(x0,z0),b=w(x1,z1),k={minX:min(a.x,b.x)-.06,maxX:max(a.x,b.x)+.06,minZ:min(a.z,b.z)-.06,maxZ:max(a.z,b.z)+.06,y0:y0-.5,y1:y0+hi,noCam:true};C.colliders.push(k);cols.push(k);return k;};wall(-X,-Z,X,-Z);wall(-X,Z,X,Z);wall(-X*door,-Z,-X*door,Z);wall(X*door,-Z,X*door,-1.1);wall(X*door,1.1,X*door,Z);const gc=wall(X*door,-1.1,X*door,1.1);C.markCollidersDirty&&C.markCollidersDirty();
      const o=w((X+1.3)*door,0),y={x:q.x,z:q.z,h,i,from:Q.head(s<0?p.b:p.a),g:gr,cols,gc,leaf,men:[],bench,arena:C.city.arena,gate:o,out:w((X+40)*door,18*-door),a:0,open:0,post:p};this.all.push(y);return y;},
    // somebody opens it
    free(y,by){if(!y||y.open)return;y.open=1;y.gc.y0=-9;y.gc.y1=-8;if(C.sfxAt)C.sfxAt("clack",y.gate.x,y.gate.z);const M=y.men.filter(ok);M.forEach((m,k)=>setTimeout(()=>{if(!ok(m))return;if(m._propSeat&&C.propStand)safe(()=>C.propStand(m));else if(C.moves&&C.moves.stand)safe(()=>C.moves.stand(m));setTimeout(()=>{if(!ok(m))return;m.controlled=false;(y.run||(y.run=[])).push(m);},900);},k*350));
      if(M[0])say(M[0],"Thank you! Come on, run!",2.6);const n=tally(y.i).held;tally(y.i).held=0;tally(y.i).in+=n;if(by){Q.sour(y.from,y.i,3);if(F.favor)F.favor(y.from,14,"He let our people out of that holding yard at the border.","yard"+day());if(!Q.yours(y.i)){if(F.favor)F.favor(y.i,-10,"He broke all those people out of our holding yard.","yard"+day());if(y.post.men.some(m=>ok(m)&&D(m.pos,y)<60)&&C.cityAddStars)C.cityAddStars(2,"Opened the holding yard");}wire("Somebody broke open a holding yard on the border between "+short(y.from)+" and "+short(y.i)+". "+n+" people escaped.");}save();},
    step(dt){for(const y of this.all)if(y.run)for(let k=y.run.length-1;k>=0;k--){const m=y.run[k];if(!ok(m)){y.run.splice(k,1);continue;}const out=m._yOut||(m._yOut=D(m.pos,y.gate)<1.3?1:0),to=out?y.out:y.gate;if(out&&D(m.pos,y.out)<5){y.run.splice(k,1);m._yOut=0;m.moveOrder=null;y.men=y.men.filter(o=>o!==m);if(C.leave&&C.leave.go)safe(()=>C.leave.go(m,{tag:"watch"}));continue;}jog(m,to.x+(out?(k%3-1)*2:0),to.z,3.2,null);}
      for(const y of this.all)if(y.open&&y.a<1){y.a=min(1,y.a+dt*1.1);y.leaf.rotation.y=(y.x-y.gate.x)*0+(y.a*(2-y.a))*1.75*(y.leaf.position.x>0?1:-1);}},
  };

  // ================================================================ the player himself: whose ground he stood on, whose he stands on
  const Y={at:-1,t:0};
  function mine(){
    const p=me();if(!p||P().dead||P()._aircraft||g.busted||!C.passport||!C.passport.inspect){Y.at=-1;return;}const a=L.at(p.x,p.z);if(a<0){return;}if(Y.at<0||hypot(p.x-Y.x,p.z-Y.z)>120){Y.at=a;Y.x=p.x;Y.z=p.z;return;}const b=Y.at;Y.x=p.x;Y.z=p.z;if(a===b)return;Y.at=a;if(a>=N||b>=N||Q.head(a)===Q.head(b))return;
    if(abs((p.y||0)-max(0,F.height(p.x,p.z)))>40&&!(P()._burrow))return;                                                         // (under it, or high over it)
    const gate=F.borderGates().find(q=>hypot(q.X-p.x,q.Z-p.z)<34&&q.side);if(gate)return;                                               // (border.js has asked him)
    over(a,b);}
  function over(a,b){const q=safe(()=>C.passport.inspect(Q.id(Q.head(b)),Q.id(Q.head(a))),null),l=level(a,b);if(!q||q.ok&&!(l==="shoot"&&Q.row(Q.head(a)).gd))return;if(guest())net().sendEv({e:"border",to:net().hostId,op:"over",i:a,b});else crossed({i:a,from:b,net:null});}
  if(C.net&&C.net.onEv)C.net.onEv("border",m=>{const n=C.net;if(m.op==="say"){if(m.id===n.hostId&&!n.isHost()&&C.city&&C.city.note)C.city.note("“"+String(m.s).slice(0,90)+"”",4);return;}if(m.op!=="over"||!n.isHost()||!n.players.has(m.id)||!(m.i>=0&&m.i<N)||!(m.b>=0&&m.b<N))return;const r=C.netRemoteActor&&C.netRemoteActor(m.id);if(!r||!r.pos||Q.head(L.at(r.pos.x,r.pos.z))!==Q.head(m.i)&&L.edge(r.pos.x,r.pos.z)>40)return;crossed({i:m.i,from:m.b,net:m.id});});
  // at the post, through the arm that was shut to him: the two who stand there act on the order at once, the pickup comes after (border.js)
  function atPost(P_,a,b,l){
    if(guest()){net().sendEv({e:"border",to:net().hostId,op:"over",i:a,b});return true;}const M=P_.men.filter(ok),m=M.sort((x,y)=>D(x.pos,me())-D(y.pos,me()))[0];
    if(l==="shoot"||l==="back"){say(m,CALL[l][0],3);if(l==="shoot")setTimeout(()=>{const p=me(),y=you();if(!p||P().dead||Q.head(L.at(p.x,p.z))!==Q.head(a)||hypot(p.x-P_.X,p.z-P_.Z)>140)return;for(const x of P_.men)if(ok(x)&&V())V().rage(x,y);},2600);}
    if(l==="hold")return true;const T=crossed({i:a,from:b,net:null});if(T&&T.st==="seen?"){T.st="sent";T.roll=0;}return!!T;}

  /* ================================================================ A WALL, BY A WORD
     b: against whom; null: every neighbour's side for a demolition, the one he likes least for building. how: "build" | "off" | "stop" */
  const hisWalls=i=>{const o=[];for(let a=0;a<N;a++)if(Q.head(a)===i)for(let b=0;b<N;b++){const q=W.of(a,b);if(q&&q.by===a&&!q.down)o.push([a,b]);}return o;},worst=i=>{const l=W.mine(i).filter(q=>!W.of(i,q.b)).sort((p,q)=>Q.likes(i,p.b)-Q.likes(i,q.b))[0];return l?l.b:null;};
  function wallNo(i,b,how){
    i=Q.head(i);const O=hisWalls(i).filter(q=>b==null||q[1]===b||Q.head(q[1])===Q.head(b));if(how!=="build")return O.length?"":b!=null&&W.of(b,i)&&W.of(b,i).by===b?"That's "+short(b)+"'s wall. You'd have to talk to them.":"There's no wall there to "+(how==="off"?"tear down":"stop")+".";
    if(b==null)return worst(i)==null&&!O.some(q=>W.of(q[0],q[1]).stop)?"Every border already has a wall.":"";const q=W.of(i,b);if(q&&q.by===i&&!q.stop)return q.down?"They're still tearing the old one down.":q.done>=1?"That wall's already built.":"They're already building it.";
    if(q&&q.by!==i)return short(b)+" already built a wall there.";return W.mine(i).some(e=>e.b===b)?"":"We don't share a border with "+short(b)+".";}
  function wall(i,b,how,why){
    i=Q.head(i);const no=wallNo(i,b,how);if(no)return{ok:false,line:no};const O=hisWalls(i).filter(q=>b==null||q[1]===b||Q.head(q[1])===Q.head(b)),C_=F.outcry;
    if(how==="off"){for(const [a,e] of O){W.raze(a,e);Q.sour(e,a,14);if(C_)C_.ease(a,"wall");}move(i,1);wire(short(i)+" is tearing down its border wall"+(O.length===1?" with "+short(O[0][1]):"")+".");return{ok:true,line:"They've started tearing it down. People came out to cheer."};}
    if(how==="stop"){for(const [a,e] of O)W.stop(a,e,true);return{ok:true,line:"Okay, I've told them to stop building."};}
    const go=b==null?(O.find(q=>W.of(q[0],q[1]).stop)||[])[1]:null;if(go!=null)b=go;if(b==null)b=worst(i);const q=W.of(i,b);if(q&&q.stop){W.stop(i,b,false);return{ok:true,line:"Okay, they'll start building again in the morning."};}
    const cost=W.cost(i,b),bad=Q.likes(i,b)<-20;W.order(i,b);move(i,why==="alone"?-14:bad?3:-3);Q.sour(b,i,-16);if(C_){C_.stir(i,why==="alone"?34:bad?8:22,"wall","NO WALL","the wall against "+short(b));C_.stir(b,6,"theirs","TEAR DOWN THE WALL","the wall "+short(i)+" builds");}
    wire(short(i)+" is building a wall on its border with "+short(b)+".");return{ok:true,line:"They'll start tomorrow morning, at the road. It's "+W.km(i,b)+" of wall and it'll cost $"+round(cost).toLocaleString("en-US")+"."};}
  // (what stands on the line one speaks on at the desk: three of them, his to change)
  const lines=i=>{i=Q.head(i);const b=W.mine(i).map(q=>q.b).sort((x,y)=>Q.likes(i,x)-Q.likes(i,y))[0];if(b==null)return[];const l=level(i,b),w=hisWalls(i)[0];return[l==="shoot"?"Arrest anyone crossing from "+short(b)+", but don't shoot":l==="hold"?"Shoot anyone crossing from "+short(b):"Arrest anyone crossing from "+short(b),w?"Tear down the wall with "+short(w[1]):"Build a wall on the border with "+short(b),l==="wave"?"More guards at the border":"Let the refugees in"];};

  let zone=0;const tok={x:0,z:0,y:null};
  function wireUp(){const I=C.interactions;if(zone||!I||!I.registerZone)return;zone=1;I.registerZone({id:"border-yard",kind:"border",prio:64,radius:3.2,find:()=>{const p=me(),y=p&&yard.all.find(y=>!y.open&&y.men.some(ok)&&D(y.gate,p)<3);if(!y)return null;tok.x=y.gate.x;tok.z=y.gate.z;tok.y=y;return tok;},options:[{id:"yard-open",slot:"e",label:()=>"Open the gate",canShow:()=>!!tok.y&&!tok.y.open,onSelect:()=>yard.free(tok.y,true)}]});}

  F.watch={LEVELS:LV,level,men,set,asks,word,wall,wallNo,lines,flow,tally,crossed,atPost,day:daily,get now(){return LIVE;},group,yard,towers:TOW,step};
  let d0=null,world=null,t1=0,t2=0;
  if(C.onUpdate)C.onUpdate(42.05,dt=>{
    if(g.mode!=="city"||g.state!=="playing"||!C.FRONTIER)return;dt=min(.1,dt||0);if(world!==g.cityWorld){world=g.cityWorld;d0=null;}if(d0==null)d0=day();if(day()>d0){d0=day();if(!guest())daily();}
    for(const T of LIVE.slice())step(T,dt);group.move();yard.step(dt);if((t1+=dt)>.4){const e=t1;t1=0;wireUp();mine();group.step(e);}if((t2+=dt)>1.1){t2=0;if(!guest()){towers();yard.want();}}
  });
})(window.CBZ);
