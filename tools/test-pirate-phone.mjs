// Real home screen, Calls app, inventory, keyboard handler and call log.
// The raid clock is advanced explicitly so UI races can be reproduced.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const phone=process.argv.includes('--phone'), frontier=process.argv.includes('--frontier');
const wide=phone&&process.argv.includes('--wide');
const G=loadGame({frontier,device:phone?'phone':'desktop'});
const C=G.CBZ, app=C.phoneApps, P=C.player, root=new G.THREE.Group();
C.city.arena={root,roads:[],lots:[],groundHeightAt:()=>0};
C.scene.add(root);C.vehicleRoot=()=>root;C.cityWaterAt=()=>true;
C.game.mode='city';C.game.state='playing';C.cityMenuOpen=false;
C.touchMode=phone;
if(wide){globalThis.innerWidth=844;globalThis.innerHeight=390;}
C.camera.aspect=innerWidth/innerHeight;
C.camera.updateProjectionMatrix();
const rect=()=>({left:0,top:0,right:innerWidth,bottom:innerHeight,width:innerWidth,height:innerHeight});
(C.renderer?.domElement||C.canvas).getBoundingClientRect=rect;
document.getElementById('hotbar').getBoundingClientRect=()=>({...rect(),top:innerHeight-55,height:55});
const boat=C.citySpawnNaval('patrol',0,0,0);
assert(boat);P._vehicle=boat;P.driving=boat.player=true;
const printed=[];
const create=document.createElement;
document.createElement=(tag,...args)=>{
  const el=create.call(document,tag,...args);
  if(tag==='canvas') el.getContext('2d').fillText=(s)=>printed.push(s);
  return el;
};
// input.js wraps keyboard callbacks to protect editable fields. Send the
// event through the same registered listeners, including that guard.
const press=k=>{
 let stopped=false;
 const e={key:k,code:k==='p'?'KeyP':k,target:document.body,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){stopped=true;}};
 for (const [type,fn] of G.listeners) {
   if (type==='keydown') fn(e);
   if (stopped) break;
 }
};
const toggle=()=>phone?C.inventory.selectKind('phone'):press('p');
const state=C.always.find(t=>t.order===50.4&&String(t.fn).includes('RINGING')).fn;
const render=C.always.find(t=>t.order===52.2&&String(t.fn).includes('wasRinging')).fn;
const tick=(n=1)=>{for(let i=0;i<n;i++){state(.2);render(.2);}};
const find=word=>C._phoneHits().find(h=>h.word===word);
const tap=word=>{
 const h=find(word);assert.ok(h,word+' '+JSON.stringify(C._phoneHits()));
 assert.ok(h.x>=0&&h.y>=0&&h.x+h.w<=(wide?1024:512)&&h.y+h.h<=(wide?512:1024));
 assert.ok(C._phoneTap(h.x+h.w/2,h.y+h.h/2));
};
// Project a point on the handset through the game camera, then let
// the game's actual input listener raycast back to the glass.
function pressGlass(word) {
 const h=find(word);assert(h);
 const cam=C.cockpitLens?.()||C.camera;
 cam.updateMatrixWorld(true);
 const gl=cam.children.find(o=>o.userData.glass).userData.glass;
 gl.geometry.computeBoundingBox();
 const size=gl.geometry.boundingBox.getSize(new G.THREE.Vector3());
 const x=((h.x+h.w/2)/(wide?1024:512)-.5)*size.x;
 const y=(.5-(h.y+h.h/2)/(wide?512:1024))*size.y;
 const ndc=gl.localToWorld(new G.THREE.Vector3(x,y,0)).project(cam);
 const point={clientX:(ndc.x+1)*innerWidth/2,clientY:(1-ndc.y)*innerHeight/2,identifier:4};
 assert(point.clientX>0&&point.clientX<innerWidth&&point.clientY>0&&point.clientY<innerHeight-55);
 for(const event of phone?['touchstart','touchend']:['mousedown','mouseup']){
   const listener=G.listeners.find(([t,f])=>t===event&&String(f).includes(event.endsWith('start')||event==='mousedown'?'down(':'up(')&&String(f).includes('ST.'))[1];
   let handled=false;
   listener({...point,changedTouches:[point],preventDefault(){handled=true;},stopImmediatePropagation(){}});
   assert(handled,event);
 }
}
let q=null,calls=0,cancels=0;
const fresh=()=>({canCall:true,reported:false,eta:null,calling:false});
C.pirateEmergency=()=>q;
C.pirateCallPolice=()=>{calls++;if(!q?.canCall)return false;q.calling=true;q.canCall=false;return true;};
C.pirateCancelCall=()=>{if(q?.calling){q=fresh();cancels++;return true;}return false;};
const call='Call Police';
const noShortcut=()=>assert(!find(call)&&!find('Call police'),'No police shortcut outside Calls');
function enterCalls(){
 assert.equal(C._phoneState().app,'home');
 noShortcut();
 const before=calls;
 pressGlass('Calls');
 assert.equal(C._phoneState().app,'calls');
 assert.equal(calls,before,'Opening Calls must not place a call');
 assert.ok(find(call));
}
assert(C.phoneOpen('news'));assert(!find(call));toggle();assert(!C.phoneIsOpen());
q=fresh();toggle();tick();
assert(C.phoneIsOpen()&&C._phoneState().app==='news'&&C.phoneAudit().wide===wide);
noShortcut();press('Escape');enterCalls();
assert.equal(calls,0);pressGlass(call);
assert(q.calling&&app.conv().id==='police-dispatch'&&app.conv().choices.length===0);
assert(!find(call));assert.equal(app.callPolice(),null);assert.equal(calls,1);
pressGlass('Hang up');assert.equal(cancels,1);assert(!app.conv());assert.equal(app.log()[0].role,'Cancelled');
assert.equal(C._phoneState().app,'calls');pressGlass(call);toggle();tick();
assert(!C.phoneIsOpen()&&q.calling&&P._vehicle===boat&&P.driving);
q={calling:false,canCall:false,reported:true,eta:11.6};tick();
assert.equal(app.log()[0].role,'Position received');assert(app.log()[0].callable);
toggle();tick();assert(printed.includes('Patrol ETA 12 s'));assert(!find(call));
tick(14);assert(!app.conv());q.eta=3.1;tick();assert(find(call));
assert(app.callBack(app.log()[0].n));tick(11);assert.equal(calls,2);app.hangup();tick();
q=fresh();tick();tap(call);q=null;tick();
assert.equal(app.log()[0].role,'Call interrupted');assert.equal(app.conv().reply,'Connection lost.');
press('Escape');tick(15);
assert(!app.conv());if(!C.phoneIsOpen())toggle();tick();
app.ring({id:'peer',key:'test',name:'Lee',line:'Hello',choices:[]});tick();
assert.ok(app.ringing());q=fresh();tick();noShortcut();assert.equal(app.callPolice(),null);assert.equal(calls,3);
pressGlass('Decline');tick();
assert(!app.ringing()&&app.log().some(e=>e.dir==='missed'&&e.name==='Lee'));
enterCalls();pressGlass(call);assert.equal(app.conv().id,'police-dispatch');
press('Escape');assert.equal(cancels,2);
assert.equal(calls,4);assert(!app.conv());
// A crew report that races the call must not be undone by hanging up.
q=fresh();tick();tap(call);q={canCall:false,reported:true,calling:false,eta:null};
tap('Hang up');assert.equal(cancels,2);assert.equal(app.log()[0].role,'Position received');
tick();assert(find(call));
// Answer and finish the other conversation with ordinary phone controls.
q=null;press('Escape');app.ring({id:'peer2',key:'test2',name:'Taylor',line:'Hello',choices:[]});tick(41);
pressGlass('Answer');q=fresh();tick();noShortcut();
assert.equal(app.callPolice(),null);assert.equal(app.conv().name,'Taylor');assert.equal(calls,5);
pressGlass('Hang up');enterCalls();pressGlass(call);assert.equal(app.conv().id,'police-dispatch');
// Hang up and end the raid before the next frame. Police stays in Contacts.
assert.equal(calls,6);pressGlass('Hang up');assert.equal(cancels,3);assert(find(call));
q=null;tick();assert(find(call));assert(!app.conv());
assert.equal(app.contacts().filter(c=>c.name==="Police").length,1);
assert(!printed.some(s=>/report pirate|marine police|no one in custody|jail visits/i.test(s)));
assert(!find("View Jail visits"));
let units=0;
C.marinePolice.assist=b=>{assert.equal(b,boat);units++;return true;};
pressGlass(call);tick(4);pressGlass("Hang up");tick(15);assert.equal(units,0);
pressGlass(call);tick(11);assert.equal(units,1);assert.equal(app.conv().name,"Police");assert.equal(calls,6);
C.phoneClose();
// The President's shortcut uses the existing glass, with people only.
// Closing it restores the full Calls directory, including dispatch.
const oldNet=C.netMeet;
let invited=0;
C.netMeet={
  contacts:()=>[{id:"peer:716",name:"Alex",kind:"player"}],
  has:id=>id==="peer:716",
  script:()=>({line:"Where should we meet?",choices:[
    {id:"invite",label:"Invite here",run(){invited++;return {ok:true,line:"Sent."};}},
    {id:"visit",label:"Ask to visit"}
  ]})
};
assert(C.phoneOpen("calls",{invite:true}));tick();
assert(!find(call));pressGlass("Call Alex");tick();
assert(find("Ask to visit"));pressGlass("Invite here");tick();
assert.equal(invited,1);C.phoneClose();tick(18);
assert(C.phoneOpen("calls"));tick();
assert(find(call) && find("Call Alex"));
C.phoneClose();C.netMeet=oldNet;
G.print(JSON.stringify({phone,frontier,wide,calls,cancels,passed:true}));
