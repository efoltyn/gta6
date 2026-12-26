import vm from "node:vm";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const town={id:"t",kind:"city",office:{holder:"mayor"}};
const world={realm:{r:[]}};
const C={game:{mode:"city"},CONFIG:{},onUpdate(){},onAlways(){},onThird(){},onThirdDriving(){},
  polity:{list:kind=>kind==="city"?[town]:[],get:()=>town},cityWorldEnsure:()=>world};
const ctx=vm.createContext({CBZ:C,console,performance,addEventListener(){},setInterval(){}});
ctx.window=ctx;
for(const f of ["vendor/three.r187","city/officials","city/presidency","city/president_meet"]) {
  vm.runInContext(readFileSync(new URL("../src/"+f+".js",import.meta.url),"utf8"),ctx,{filename:f});
}
const title=C.officeTitle;
assert.equal(title({job:"secret service agent",_stateStaff:true}),null);
assert.equal(title({job:"governor",_sid:"nobody"}),null);
assert.equal(title({_sid:"mayor"}),"Mayor");
town.office.holder="next";
assert.equal(title({_sid:"mayor"}),null);
const cabinet=C.presidency.cabinet();
for(const role of C.presidency.CABINET_ROLES){
  const c=cabinet[role.key],p={_sid:c.sid,name:c.name};
  const want=role.key==="vp"?"VP":role.title;
  assert.equal(title(p),want);
  assert.equal(title({_presOfficer:role.key,name:c.name}),want);
  for(const mark of ["restraint","_custody","dead"]) assert.equal(title({...p,[mark]:true}),null);
  const record=C.presidency.cabinetRecord(role.key);
  record.vacant=true;
  assert.equal(title(p),null);
  record.vacant=false; record.sid="replacement";
  assert.equal(title(p),null);
  assert.equal(title({_sid:"replacement"}),want);
  record.sid=c.sid;
}
const S=C.game.presWorld;
S.staff={press:{sid:"press",name:"Ada"}};
assert.equal(title({_presStaff:"press",name:"Ada"}),"Press Secretary");
const m={sid:"sen",status:"sitting"};
S.politics={congress:{members:[m]}};
assert.equal(title({_congress:"sen"}),"Senator");
m.status="held";
assert.equal(title({_congress:"sen"}),null);
m.status="sitting"; m.chamber="house";
assert.equal(title({_congress:"sen"}),"Representative");
const mayor={frontierMayor:0,name:"Iris Grant"};
C.frontier={towns:[{mayor}],townId:()=>"t"};
assert.equal(title(mayor),"Mayor");
world.realm.r[0]={gov:[mayor.name],over:1};
assert.equal(title(mayor),"Governor");
world.realm.r[0].gov[0]="Other";
assert.equal(title(mayor),null);
const owner={isCompanyOwner:true},co={owner};
C.cityCompanies={coByOwnerPed:()=>co};
assert.equal(title(owner),"CEO");
co.owner=null;
assert.equal(title(owner),null);
console.log("PASS",Object.keys(cabinet).length,"cabinet roles, dismissals, replacements, custody, Congress, Frontier, mayor, press, CEO and uniform exclusions.");
