async function stage(input) {
  const C = window.CBZ;
  if (!window.impactLot) {
    C.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    document.querySelector('.mode-btn[data-mode="city"]')?.click();
    document.getElementById('playBtn').click();
    const end = Date.now()+180000;
    while (!(C.game.state === 'playing' && (C.city?.arena || C.city)?.lots?.length)) {
      if (Date.now()>end) throw Error('City boot timeout');
      await new Promise(r=>setTimeout(r,250));
    }
    await new Promise(r=>setTimeout(r,1800));
    window.requestAnimationFrame = ()=>0;
    await new Promise(r=>setTimeout(r,300));
    // HARNESS TRAP: the two city generators place their lots on different
    // grids. Register the same city builder on a level test pad on both.
    const T=window.THREE, root=C.city.arena.root, x=6000,z=6000;
    const pad=new T.Mesh(new T.BoxGeometry(160,0.2,160),new T.MeshLambertMaterial({color:0x41444a}));
    pad.position.set(x,-0.1,z);root.add(pad);
    const building=C.cityMakeBuilding(root,x,z,18,14,5,0xc2ad95,1,{facade:'office',dress:{style:'brick'}});
    window.impactLot={cx:x,cz:z,w:22,d:18,building,kind:'office'};
    C.structure.extraLots.push(window.impactLot);
    await C.milModels.load(['m1_abrams']);
    window.testTank=C.citySpawnMilitaryUnit('m1_abrams',x-4,z+23,Math.PI,{y:0});
    if (!window.testTank) throw Error('Missing tank');
    C.markCollidersDirty?.();
    C.player.pos.set(x-4,1,z+24);
    if(!C.cityBoardMilitaryVehicle(window.testTank)) throw Error('Cannot enter tank');
    window.hits=[];
    const detonate=C.detonate;
    C.detonate=function(x,y,z,k,o){window.hits.push([x,y,z,k]);return detonate(...arguments);};
    const css=document.createElement('style');
    C.renderer.domElement.id='impactCanvas';
    css.textContent='body * {visibility:hidden!important} #impactCanvas {visibility:visible!important}';
    document.head.appendChild(css);
  }
  const lot=window.impactLot,b=lot.building, gy=b.gy||0, z=b.oz+b.d/2;
  const dist=30;
  const cam=[b.ox+dist*.28,gy+dist*.37,z+dist];

  function step(n) {
    for(let i=0;i<n;i++){C.cam.yaw=0; C.cam.pitch=(C.CAM_DEFAULT_PITCH??.46)-.052; C.player.hp=100; C.hitstop=C.slowmo=0; C.stepSim(1/20);}
  }
  for(const [kind,x,h,n] of input.subject.events){
    if(kind==='shell') {
      C.camera.position.set(b.ox-4,gy+5,z+24);
      C.camera.lookAt(b.ox-4,gy+2.6,z);
      C.camera.updateMatrixWorld(true);
      if(!C.cityArmorFire()) throw Error('Tank did not fire');
    } else if(kind==='missile') {
      if(!C.cityFireMissile(b.ox+x*b.w,gy+h,z+12,0,0,-1,{munition:'atgm',byPlayer:false})) throw Error('No launch');
    } else if(kind) C.detonate(b.ox+x*b.w,gy+h,z,kind,{dirz:-1,byPlayer:true});
    step(n);
  }
  const camera=C.camera;
  camera.position.set(...cam);
  camera.aspect=input.width/input.height;
  camera.fov=55;camera.near=.25;
  camera.lookAt(b.ox,gy+b.h*.39,z-1);
  camera.updateProjectionMatrix();
  C.skySync?.();
  C.renderer.render(C.scene,camera);
  const s=C.collapse.stats(b)||{};
  const bodies=C.collapse._bodies.filter(v=>v.S.grp===b.group).map(v=>({
    count:v.chunks.length,levels:v.parts.length,age:v.t,y:v.pos.y,vy:v.v.y,onBody:v.onBody,own:v.ownC.length,
    contact:v.contact,ground:v.floorY,tilt:v.tilt
  })).sort((a,b)=>b.count-a.count).slice(0,6);
  const remnants=[];
  C.scene.traverseVisible(o=>{
    if(o.name==='collapseBody'&&o.userData.cbzCollapseShell===s.key){
      const box=new window.THREE.Box3().setFromObject(o);
      if(!box.isEmpty()) remnants.push([box.min.y,box.max.y,o.children.length]);
    }
  });
  const hits=window.hits.slice();
  let prop;
  if(input.subject.id==='settled'){
    const lamp=C.cityStreetShootables().find(s=>s.type==='lamp' && s.brk && !s.brk.smashed);
    if(lamp){
      const p=lamp.brk;
      C.cityPropsBlast(p.x,lamp.y+80,p.z,10,2);
      const missed=!p.smashed;
      C.detonate(p.x,p.g.position.y+1,p.z,'shell',{byPlayer:false});
      prop={type:lamp.type,missed,broken:!!p.smashed};
    }
  }
  const proxy=C.metroBuiltRecords?.().find(r=>r.grp===b.group);
  return {ok:true,cam,bodies,prop,farCopy:!!(proxy && !proxy.gone),remnants:remnants.sort((a,b)=>b[1]-a[1]).slice(0,8),
    baked:s.baked,pancaked:s.pancaked,unsupported:C.collapse.unsupported?.().air,rooms:b.windows.filter(g=>g.win?.room || g.teeth).length,
    hits,lot:[b.ox,b.oz,b.w,b.d,b.storeys],metrics:{
    blasted:s.blasted||0, detached:s.detached||0, pieces:s.pieces||0,
    standing:Math.round((s.ready?s.standingMass:1)*100),stage:C.structure.state(lot)?.stage||0}};
}
export default {
 id:'impact-collapse',defaultBefore:'https://efoltyn.github.io/gta6/gang-city.html',title:'Gang City • Structural damage',
 description:'Repeated impacts on the same building, from first contact through settling.',
 readyExpression:"window.CBZ?.stepSim && document.getElementById('playBtn')",
 urlParams:{seed:90210},stageTimeoutMs:300000,viewport:{width:960,height:600},
 metrics:{blasted:{label:'Cells lost'},detached:{label:'Detached'},pieces:{label:'Fragments'},standing:{label:'Standing mass',unit:'%'},stage:{label:'Damage stage'}},
 subjects:[
 ['intact','Intact',[[null,0,0,8]]],
 ['shell','Tank shell • impact',[['shell',-.18,2,5]]],
 ['opening','Wall after one hit',[[null,0,0,34]]],
 ['missile','Missile • opposite corner',[['missile',.36,3,10]]],
 ['failure','Repeated hits at street level',[['tank',0,1.3,10],['hellfire',-.4,1.6,12],['hellfire',.12,1.4,16]]],
 ['breach','Exposed floors',[[null,0,0,65]]],
 ['fall','Support failure',[['hellfire',-.24,1.5,8],['hellfire',.38,1.5,35]]],
 ['drop','Falling sections',[[null,0,0,39]]],
 ['settled','Aftermath',[[null,0,0,140]]]
 ].map(([id,label,events])=>({id,label,events,focus:label})),stage
};
