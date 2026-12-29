// The same inspection for a fare quote, the gate, a road checkpoint and
// arrivals. A permit belongs to a passport and an issuing government.
// A receipt belongs to one journey. Neither clears an arrest warrant.
(function(C){
  "use strict";
  const g=C.game,day=()=>C.dayCount?.()|0;
  const frontier=()=>C.frontier?.on && C.frontier.lands ? C.frontier : null;
  const L=()=>frontier()?.lands;
  const label=id=>{const i=L()?.index(id);return i>=0?L().short(i):C.polity?.get?.(id)?.name||id;};
  const local=()=>{const p=C.player?.pos;return p&&C.landAt?.(p.x,p.z);};
  const capital=id=>{const l=L(),i=l?.index(id);return i>=0?l.id(l.head(i)):id;};
  const dest=a=>{
    if(a==null)return null;
    if(typeof a==="string")return a;
    if(typeof a==="number")return L()?.id(a);
    const F=frontier(),i=F?.places.findIndex(p=>p[0]===a.city);
    return i>=0?F.lands.id(i):C.landAt?.(a.x,a.z);
  };
  function book(){
    const w=g.cityWorld||g;
    if(w.passport)return w.passport;
    const F=frontier(),start=F?.lives?.[w.origin||g.cityOrigin];
    return w.passport={citizen:F?F.lands.id(start||0):C.countryHome?.()||"republic",visas:{},stamps:{}};
  }
  const home=()=>book().citizen;
  const priceOf=(id)=>{
    const F=frontier(),i=F?.lands.index(id);
    return 20+10*Math.round(5*(F?.realm?.LAND[i]?.w??C.polity?.get?.(id)?.wealthLevel??.5));
  };
  // from: whose people. A ruler may shut his border to one neighbour alone (frontier/borderwatch.js)
  function law(id,from){
    const F=frontier(),i=F?.lands.index(id);
    if(i>=0&&i<F.realm.N){
      const j=from!=null&&F.watch?F.lands.index(from):-1,own=j>=0&&j<F.realm.N?F.watch.asks(i,j):"";
      if(own)return own;
      const f=F.state?.form(i),r=F.realm.row(i);
      if(r.entry&&r.entryForm===f)return r.entry;
      if(F.realm.calm(i)<23)return "permit";
      return ({junta:"permit",order:"permit",company:"fee",crown:"fee",commune:"open"})[f]||"standard";
    }
    return id==="kesh"?(F?"permit":"fee"):"standard";
  }
  const names={open:"Open entry",standard:"Passport",fee:"Entry fee",permit:"Visa required",closed:"Residents only"};
  function ties(a,b){
    if(a===b)return {war:false,pact:true,trust:100};
    const F=frontier(),i=L()?.index(a),j=L()?.index(b);
    if(i>=0&&j>=0&&i<F.realm.N&&j<F.realm.N)
      return {war:!!F.atWar?.(i,j),pact:F.realm.allied(i,j),trust:F.realm.likes(i,j)};
    const war=C.polwar?.allWars?.().some(w=>w.sides?.includes(a)&&w.sides.includes(b));
    const trust=C.relations?.get?.(a,b)||0;
    return {war:!!war,pact:trust>=60,trust};
  }
  function inspect(a,b){
    const from=capital(a),to=capital(b),citizen=capital(home()),rule=law(to,from);
    const q=C.jurisdiction?.check(a,b)||{},wanted=q.wanted|0,own=citizen===to;
    const base={from:a,to:b,rule,fee:0,ok:true,alert:false,wanted,warrant:q.extradite?label(q.source):false,apply:null};
    const pass=msg=>({...base,msg}),deny=(msg,alert=false)=>({...base,ok:false,msg,alert});
    if(wanted)return deny("Wanted in "+label(b),true);
    if(q.extradite)return deny("Arrest request from "+label(q.source),true);
    if(from===to)return pass(own?"Home":"Domestic");
    const route=ties(from,to),passport=citizen===from?route:ties(citizen,to);
    const plan=C.stateVisit?.plan?.();
    const guest=plan?.place?.host===to&&plan.by===C.countryHome?.();
    if(guest)return pass("Invited for talks");
    if(route.war)return deny("Border closed by war");
    if(own)return pass("Returning citizen");
    if(passport.war)return deny("Entry suspended during war");
    if(rule==="closed")return deny("Residents only");
    const visa=book().visas[to];
    if(visa?.citizen===home()&&visa.until>day())return pass("Visa · "+(visa.until-day())+"d left");
    if(passport.pact&&route.trust>-40)return pass("Allied passport");
    const F=frontier(),i=L()?.index(from);
    const unstable=i>=0&&i<F.realm.N&&(F.realm.calm(i)<28||C.polwar?.activeWarFor?.(from));
    if(F&&(rule==="permit"||route.trust<=-45||passport.trust<=-45||unstable&&rule!=="open")){
      const cost=priceOf(to)+30;
      const reason=route.trust<=-45||passport.trust<=-45?"Diplomatic restrictions":unstable?"Security review":"Visa required";
      return {...deny(reason+" · apply on map"),apply:"7-day visa · $"+cost,cost};
    }
    if(rule==="fee"||rule==="standard"&&Math.min(route.trust,passport.trust)<-15){
      const fee=priceOf(to);
      return {...pass("Entry $"+fee),fee};
    }
    return pass(rule==="open"?"Free entry":"Passport accepted");
  }
  function spend(id,n){
    if(!(n>0))return true;
    if(!(g.cash>=n))return false;
    if(C.city?.spend){if(!C.city.spend(n))return false;}
    else g.cash-=n;
    const r=C.polity?.get?.(id);
    if(r)r.treasury=(+r.treasury||0)+n;
    return true;
  }
  function apply(i){
    const to=L().id(i),from=local()||home(),q=inspect(from,to);
    if(!q.apply)return {ok:false,msg:q.msg};
    if(g.wanted>0)return {ok:false,msg:"Clear your local warrant first"};
    if(!spend(capital(to),q.cost))return {ok:false,msg:"You need $"+q.cost};
    book().visas[capital(to)]={citizen:home(),until:day()+7};
    C.cityWorldCommit?.();
    return {ok:true,msg:"Admitted for seven days · "+label(to)};
  }
  function status(i){
    const q=inspect(local()||home(),L().id(i));
    return {...q,border:names[q.rule],allowed:q.ok,travel:q.msg};
  }
  function stamp(b){
    const docs=book(),r=docs.stamps[b]||(docs.stamps[b]={first:day(),visits:0});
    if(r.last!==day()){r.last=day();r.visits++;C.cityWorldCommit?.();}
  }
  C.travelCheck=function({from,to,stage,ticket}){
    const a=dest(from),b=dest(to);
    if(!a||!b)return {ok:true,fee:0};
    const q=inspect(a,b);
    if(!q.ok){
      if(q.alert&&stage==="arrival")C.jurisdiction?.intercept(b);
      return q;
    }
    const receipt=ticket?.entry;
    if(receipt&&receipt.from===a&&receipt.to===b&&receipt.citizen===home()&&receipt.gov===capital(b))q.fee=0;
    if(stage==="gate"||stage==="arrival"||stage==="road"){
      if(!spend(capital(b),q.fee))return {...q,ok:false,msg:"Entry costs $"+q.fee};
      if(ticket&&q.fee)ticket.entry={from:a,to:b,gov:capital(b),citizen:home(),paid:q.fee};
      if(stage!=="gate"&&capital(a)!==capital(b))stamp(b);
    }
    return q;
  };
  // Naturalisation takes place at the government office, after two
  // separate days of legal entry. An old permit cannot be resold or reused.
  function eligible(i){
    const id=L().id(i),s=book().stamps[id],q=inspect(home(),id);
    return !!(s&&s.visits>=2&&day()-s.first>=3&&q.ok&&!g.wanted&&capital(id)===id&&id!==home());
  }
  function naturalize(i){
    if(!atOffice(i)||!eligible(i)||!spend(L().id(i),250))return false;
    const r=book();r.citizen=L().id(i);r.visas={};
    C.cityWorldCommit?.();C.sfx?.("coin");return true;
  }
  let hall,arena,desk;
  function counter(i,out){
    const F=frontier();
    if(i)return out?F.seatFront?.(i):F.seats?.[i]?.clerk;
    if(arena!==C.city?.arena){
      arena=C.city?.arena;
      desk=null;
      hall=(arena?.lots||[]).find(l=>l.kind==="cityhall"&&l.building?.door&&F.lands.at(l.cx,l.cz)===0);
    }
    if(!hall)return null;
    if(!out&&desk)return desk;
    const way=C.cityErrand?.wayIn?.(hall);
    const p=out?way?.out:way?.counter;
    if(!p)return null;
    const spot={x:p.x,z:p.z,y:p.y||0};
    if(!out)desk=spot;
    return spot;
  }
  function atOffice(i){
    const d=counter(i,false),p=C.player?.pos;
    return d&&p&&Math.abs(p.y-d.y)<1.6&&(p.x-d.x)**2+(p.z-d.z)**2<6.25;
  }
  C.passport={inspect,home,status,apply,law,stamp};
  C.installFrontierTravel=function(F){
    F.travel={...C.passport,office:i=>counter(i,true),citizen:()=>F.lands.index(home()),residency(i){
      if((i?!F.seats?.[i]:!counter(0,true))||F.lands.id(i)===home()||F.lands.head(i)!==i)return null;
      const s=book().stamps[F.lands.id(i)];
      if(eligible(i))return "Citizenship available · $250 at "+(i?"the town hall clerk":"City Hall reception");
      return "Citizenship · "+Math.min(2,s?.visits||0)+"/2 entry days, "+Math.min(3,s?day()-s.first:0)+"/3 days since first entry";
    }};
    let registered=false;
    C.onUpdate(41.96,()=>{
      if(registered||!C.interactions?.registerZone)return;
      registered=true;
      C.interactions.registerZone({id:"citizenship",kind:"citizenship",radius:2.5,driving:false,thumb:true,
        find(x,z){
          if(Math.abs(x)<950&&Math.abs(z)<950&&book().citizen!=="republic"&&atOffice(0)&&eligible(0)){
            const d=counter(0,false);return {...d,pos:d,i:0};
          }
          for(const s of F.seats||[])if(s?.clerk&&Math.abs(x-s.clerk.x)<2.5&&Math.abs(z-s.clerk.z)<2.5&&atOffice(s.i)&&eligible(s.i))
            return {...s.clerk,pos:s.clerk,i:s.i};
          return null;
        },name:t=>F.lands.short(t.i),options:[
          {id:"citizen-apply",slot:"e",label:"Citizenship · $250",onSelect:t=>{
            if(naturalize(t.i))C.city?.note?.("New passport · "+F.lands.short(t.i),3);
            else C.city?.note?.("Check your record and the $250 fee.",3);
          }}
        ]});
    });
  };
})(window.CBZ);
