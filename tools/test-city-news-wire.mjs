import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const frontier=process.argv.includes('--frontier');
const {CBZ:C,print,errors}=loadGame({frontier,device:'phone'});
const N=C.news, g=C.game, items=()=>C.phoneApps.news(), headlines=()=>items().map(r=>r.h);
Object.assign(g,{mode:'city',state:'playing',wanted:0,cityBounty:0});
C.cityWorldEnsure();
N.connect();
const poll=C.updaters.find(u=>u.order===48.5 && String(u.fn).includes('pollAcc'))?.fn;
assert(poll);
function step() {for(let j=0;j<9;j++)poll(.25);}
step();
const count=items().length;
for(const text of ['Wanted','WANTED ★★★','Wanted level 4','Wanted: 3','Wanted, 2 stars','★★★ WANTED: Murder','★ WANTED: Petty Theft','WANTED LEVEL (3)']){
  N.push(text); N.wire(text); N.event('wanted',{label:text}); assert.equal(C.cityPhoneNotify({app:'news',text}),null);
}
for(const crime of ['Reckless Driving','Vehicular Homicide','Petty Theft','Murder','Discharging a Firearm']){
  C.cityEvent("crime-reported",{crime,wantedPeak:2},{silent:true,noWanted:true});
}
C.cityEvent("crime",{crime:"Petty Theft",type:"theft",you:true,x:1,z:1},{silent:true,noWanted:true});
for(let n=1;n<=5;n++){g.wanted=n;step();}
assert.equal(items().length,count,JSON.stringify(headlines()));
g.cityBounty=18000;step();
assert.match(headlines()[0],/\$18,000/);
g.cityBounty=32500;step();
assert.match(headlines()[0],/\$32,500/);
assert.equal(items().length,count+1);
g.wanted=0;N.evaded();step();
assert.match(headlines()[0],/eludes police/);
assert.match(items()[0].sub,/\$32,500/);
g.wanted=3;step();
assert.equal(items().length,count+1,'An unchanged reward does not start a second story');
g.wanted=0;step();
assert.equal(items().length,count+1,'A reset does not imply an escape');
const h='Police arrest two suspects outside the convention center, hours after shots were fired at the White House';
const sub='Investigators say the vehicle seen outside the building was found abandoned several blocks away';
N.wire(h+'. '+sub);
assert.equal(headlines()[0],h);assert.equal(items()[0].sub,sub);assert(N.stories().at(-1).h.length<=76);
const rec={id:'republic',office:{holder:'us',deputy:'vp'},approval:70,govType:'democracy'};
C.gov.holds=()=>rec.office.holder==='us'?{kind:'country',id:'republic',rec}:null;
const crime=(type,kill=false)=>{C.now+=5000;return C.presidency.onPresidentialCrime({type,kill,x:1,z:1,stars:3});};
crime('shots-fired');
assert(headlines().some(h=>/president opening fire/i.test(h)),JSON.stringify(headlines()));
const shots=headlines().filter(h=>/fire|shooting/i.test(h)).length;
for(let j=0;j<7;j++)crime('vehicular-homicide',true);
assert.equal(headlines().filter(h=>/fire|shooting/i.test(h)).length,shots);
// nothing he does takes the office in the same minute (city/removal.js; its own check: tools/removal-check.mjs)
assert(!headlines().some(h=>/articles|removes president|warrant/i.test(h)),JSON.stringify(headlines()));
assert(!headlines().some(h=>/Senate votes|WANTED|scandal|crisis/i.test(h)));
assert.equal(rec.office.holder,'us');
assert(C.presidency.charge('Murder',null,true));
assert(items().some(s=>/charged with murder/i.test(s.sub)),JSON.stringify(items()));
print(JSON.stringify(items().map(x=>[x.h,x.sub])));assert.equal(errors.length,0);
