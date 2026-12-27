// Run with node tools/strike-map-check.mjs [--frontier --phone] [--live].
// One browser and a disposable President save, no external account.
import assert from 'node:assert/strict';
import { launch } from './lib/cdp.mjs';
const phone=process.argv.includes('--phone'),frontier=process.argv.includes('--frontier'), live=process.argv.includes('--live');
const rig=await launch({gpu:'real',rafBudget:14200});
const log=console.log;
try{
 await rig.send('Emulation.setTouchEmulationEnabled',{enabled:phone,maxTouchPoints:5});
 await rig.send('Emulation.setDeviceMetricsOverride',{width:phone?390:1360,height:phone?844:810,mobile:phone,deviceScaleFactor:1});
 await rig.open((live?'https://efoltyn.github.io/gta6/'+(frontier?'frontier':'gang-city')+'.html?':'index.html?')+'mode=city&seed=90210'+(frontier?'&frontier=1':'')+(phone?'&device=phone':'&device=desktop')+'&v='+Date.now());
 assert(await rig.wait('window.CBZ?.bootComplete && CBZ.streetRace && CBZ.startRun',35000));
 await rig.evl('CBZ.CONFIG.CONTROLS_AUTO=false;CBZ.CONFIG.SHADER_DEFER=true; CBZ.setMode("city");CBZ.setCityOrigin("president");document.getElementById("playBtn").click();true');
 assert(await rig.wait("CBZ.game.state==='playing' && CBZ.cardUp===0",90000));

 function test(){
   const C=window.CBZ,F=C.fullMap,A=C.phoneApps,W=C.warroom;
   const d=id=>document.getElementById("fullMap"+id);
   const take=()=>[F.picking(),d("Readout").textContent,d("Launch").textContent,d("Launch").disabled];
   const mark=(x,z)=>{
     const form=d("Coords");
     for(const [name,value] of Object.entries({x,z})){
       form.elements[name].value=value;
       form.elements[name].dispatchEvent(new Event('input',{bubbles:true}));
     }
     form.requestSubmit();
     return take();
   };
   const open=(id,cmd)=>{
     A.hangup(); C.phoneOpen("calls");
     const dial=A.call(id), choice=A.choose(cmd);
     if(!choice?.ok||!F.picking()||C.phoneIsOpen())throw Error(JSON.stringify([dial,choice,F.picking()]));
     return take();
   };
   const select=i=>{d('Targets').selectedIndex=i;d('Targets').dispatchEvent(new Event('change'));return take()};
   const tap=id=>{d(id).click();return take()};
   const frame=()=>["Coords","Targets","Launch","Clear","Readout"].map(d).filter(el=>!el.hidden).map(el=>{
     const {x,y,width,height}=el.getBoundingClientRect();
     return [el.id,x,y,width,height,x>=0&&y>0&&x+width<=innerWidth+1&&y+height<=innerHeight+1];
   });
   window.qa={C,F,A,W,mark,take,open,select,tap,frame,d,orders:[],impacts:[]};
   C.presidency.on("airstrike-ordered",e=>qa.orders.push(e));
   C.presidency.on("airstrike",e=>qa.impacts.push(e));
   return [C.game.cityOrigin,W.nation(),W.fleet(),W.bunkerChoices().length,C.touchMode];
 }
 const ev=rig.evl, sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const start=await ev('('+test+')()');log("Start",start);assert.equal(start[1],"republic");
 const geometry=async()=>{const f=await ev('qa.frame()');log(f);assert(f.length>=3&&f.every(r=>r.at(-1)))};
 let r=await ev("qa.open('general','strike')");assert.equal(r[0].x,null);assert.equal(r[3],true);
 assert.equal((await ev("qa.mark('', '1')"))[3],true);
 assert.equal((await ev("qa.mark('999999','-10')"))[1],"Outside the map");
 r=await ev('qa.mark(-90.5, "-620,25");qa.tap("Launch");qa.tap("Launch")');log('review',r);assert(r[0]&&r[2]==="Send");
 await geometry();
 assert.equal(await ev('qa.orders.length'),0);
 assert.equal(await ev('fullMapCoords.elements.x.value="21"; fullMapCoords.elements.x.dispatchEvent(new Event("input",{bubbles:true}));qa.F.pickConfirm()'),false);
 await ev('qa.tap("Clear")');assert.equal(await ev('qa.orders.length'),0);
 r=await ev("qa.open('general','nuke')");assert(r[0].title==="NUCLEAR STRIKE"&&r[0].x===null);
 await ev('qa.mark(2,-180);qa.tap("Launch");qa.tap("Clear")');
 assert.equal((await ev('qa.W.fleet()')).warhead,start[2].warhead);
 r=await ev("qa.open('general','bomber');qa.mark(-310,-650);qa.tap('Launch')");log("bomber",r);assert.match(r[1],/4 bombs/);await ev('qa.tap("Clear")');
 if(start[3]){
   r=await ev("qa.open('general','bunker');qa.select(2);qa.tap('Launch')");log('bunker',r);assert(r[0]?.label&&r[2]==="Send");
   await ev('qa.tap("Clear")');assert.equal((await ev('qa.W.fleet()')).mop,start[2].mop);
 }
 for(const who of ['bureau','cia']){
   const info=await ev("qa.open('"+who+"','attempt');[fullMapTargets.length,qa.select(1),qa.tap('Launch')]");
   log('person',info);assert(info[0]>1&&info[2][2]==="Give order");await geometry();
   await ev('qa.tap("Clear")');assert.equal(await ev('qa.C.presidentAttempt.status()'),null);
 }
 // Supply the hangar for this one call and verify cancellation is free.
 r=await ev('qa.C.game.cityOwnsHangar=true;qa.C.game.cash=6000;qa.open("jet","strike");qa.mark(-300,-610);qa.tap("Launch")');log('private',r);assert.match(r[1],/5,?000/);
 assert.equal(await ev('qa.tap("Clear");qa.C.game.cash'),6000);
 r=await ev("qa.open('general','strike');qa.mark(-200.5,-500.25);qa.tap('Launch')");log('review',r);assert.equal(r[2],"Send");
 await sleep(525);
 const flight=await ev('qa.tap("Launch");[qa.F.active,qa.orders.length,qa.impacts.length,qa.C.cityStrikeFlights().map(f=>[f.tx,f.tz,f.jets.length,f.total])]');
 log('dispatch',flight);assert.deepEqual(flight,[false,1,0,[[-200.5,-500.25,2,6]]]);
 assert.equal(await ev('qa.F.pickConfirm()'),false);
 assert.equal(await ev('qa.F.open();[fullMapCoords.hidden,fullMapTargets.hidden,fullMapLaunch.hidden].every(Boolean)'),true);
 await ev("qa.F.close(false);true");
 await ev(`qa.open("general","bomber");qa.mark(-300,-600);qa.tap("Launch")`);
 await sleep(500);
 log("bomber order",await ev(`qa.tap("Launch");[qa.F.active,qa.W.fleet(),qa.C.strategicSortieState().phase]`));
 const airborne=await rig.wait('CBZ.strategicSorties().some(s=>s.kind==="bomb")',25000);
 log("bomber launched",airborne,await ev(`[qa.W.fleet(),qa.C.strategicSorties().map(r=>[r.kind,r.phase]),qa.orders.length]`));
 assert(airborne);
 assert.equal(rig.errors.length,0);log('PASS');
}finally{log('errors',rig.errors.slice(-4),rig.netErrors.slice(-2));await rig.close()}
