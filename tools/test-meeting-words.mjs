// WHAT YOU SAY TO WHOEVER SITS BEFORE YOU (city/president_meet.js read, city/statetalk.js read). The loaded game, no picture.
// node tools/test-meeting-words.mjs [--phone]
import {loadGame} from "./lib/city-node.mjs";
const device=process.argv.includes("--phone")?"phone":"desktop",G=loadGame({frontier:false,device}),C=G.CBZ,g=C.game,P=C.player,M=C.presidentMeet;
let ok=0,bad=0;const t=(n,v,x)=>{if(v)ok++;else{bad++;G.print("FAIL",n,x===undefined?"":JSON.stringify(x));}};
g.mode="city";g.state="playing";P.pos.set(0,0,0);C.cityWorldEnsure&&C.cityWorldEnsure();
// you hold the chair of the first country there is; everybody who can come is the game's own (staff, congress, owners, envoys); a boss, a rival, a man from the street
const recs=C.polity.list("country"),home=recs.find(r=>r.id==="republic")||recs[0]||{id:"republic",kind:"country",name:"The Republic",treasury:300000,office:{holder:"player"}};home.treasury=300000;
C.gov=Object.assign(C.gov||{},{holds:()=>({id:home.id,kind:"country",name:home.name,rec:home})});
C.cityGangs=(C.cityGangs||[]).concat([{id:"tst",name:"The Test",bossName:"Vito Marsh"}]);C.elections=Object.assign(C.elections||{},{status:()=>({candidates:[{name:"Rae Holt",sid:"rh"}]})});
const lst=C.polity.list.bind(C.polity),get=C.polity.get.bind(C.polity),far={id:"san",kind:"country",name:"San Test",short:"San",treasury:90000,approval:50,office:{holder:"x"}};C.polity.list=k=>k==="country"?lst(k).concat(far):lst(k);C.polity.get=i=>i==="san"?far:get(i)||(i===home.id?home:null);
C.cityDialogue=Object.assign(C.cityDialogue||{},{contacts:()=>[{id:"c1",name:"Ana Ruiz"}]});g.cash=60000;
const all=M.people(),of=k=>all.find(p=>p.kind===k);
G.print("kinds:",[...new Set(all.map(p=>p.kind))].join(" "));
const visit=p=>({id:p.id,t:0,state:"in",step:"root",asks:0,ped:{name:p.name,pos:{x:1,y:0,z:1},kind:"civ",cash:0}});
const say=(p,s)=>p?M.read(visit(p),s):"(nobody)";
const T={
  vp:[["Speak for me on television","f:speak"],["Get Congress behind us","f:hill"],["What do you really think?","f:truth"],["You can go","bye"],["thank you, good work","o:thanks"]],
  staff:[["can I count on you?","f:withme"],["tell me the truth","f:truth"],["You're fired","l:resign"],["You're under arrest","l:detain"]],
  sen:[["I need your vote","f:vote"],["Will you back me?","f:back"],["resign or else","l:resign"],["You'll regret this","l:threat"],["$20,000 for you","o:money"],["$20,000 and you vote with me","f:vote"],["Vote for my tax law and I give you $10,000","f:vote"],["vote for my law","f:vote"]],
  gov:[["Calm your streets","f:street"],["Stand with me","f:back"]],
  gang:[["Who planted the bomb?","f:name"],["Keep the streets quiet","f:quiet"],["$20,000 and you leave my people alone",null]],
  biz:[["I need money for this country","f:fund"],["$5,000 for you","o:money"],["Stand by me","f:back"]],
  press:[["Drop that story","f:bury"],["let me tell my side","f:fair"]],
  envoy:[["Open trade between us","f:trade"]],
  rival:[["A truce for a week","f:truce"]],
  met:[["What do people say about me?","f:word"],["work for me","o:job"]],
};
for(const k in T){const p=of(k);if(!p){G.print("  (no "+k+" in this world)");continue;}for(const [s,w] of T[k]){const r=say(p,s);t(k+": "+s,r===w,[r,w]);}}
// an order about somebody who is not in the room
{const p=all.find(q=>q.kind==="staff"&&C.sentMen&&C.sentMen.heads()[q.role]);if(p){const n=C.sentMen.names(p.role)[0],v=visit(p);t("arrest by name",M.read(v,"Have "+n.name+" arrested")==="h:detain"&&v.name===n.id,[v.name,n]);const w=visit(p);t("kill by name",M.read(w,"kill "+n.name.split(" ").pop())==="h:kill"&&w.name===n.id,w.name);t("nobody named",M.read(visit(p),"arrest somebody")==="h:who");}else G.print("  (no head of a service)");}
// what stands over him: his question, or that you can speak. Never a list of what to want
for(const p of all){const L=M.menu(visit(p));t("menu of "+p.kind,L.length===2&&/^(Speak|Accept)$/.test(L[0].label),L);}
// each act that can be read does something: a line, or an end
for(const k in T){const p=of(k);if(!p)continue;for(const [s,w] of T[k]){if(!w||/^l:|bye/.test(w))continue;const v=visit(p),c=M.read(v,s);let r=null;try{r=M.act(v,c,v.ped);}catch(e){r={err:String(e)};}t("answers "+k+": "+s,r&&!r.err&&(r.line||r.end),r);}}
// three examples for each, and each of them is understood by somebody
if(C.stateTalk){const cid=C.headsOfState&&C.polity&&C.polity.ids&&C.polity.ids().find(i=>i!=="republic");if(cid){const v={id:"state:"+cid,step:"root",ped:{pos:{x:1,y:0,z:1}}};let L=[];try{C.stateTalk.hello(v);L=C.stateTalk.menu(v);}catch(e){L=[{label:String(e)}];}t("a head of state asks",L.length===2&&L[0].label==="Accept",L);t("half way",C.stateTalk.read(v," let us meet half way ")==="d:half");}}
G.print((bad?"FAILED":"ok")+" meeting words: "+ok+" passed, "+bad+" failed");process.exit(bad?1:0);
