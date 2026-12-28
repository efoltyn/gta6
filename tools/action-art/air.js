// Photo direction for the same airframes, loadouts, crew, hinges and guns used
// in the game. The stills hold the flight rig in one pose at exposure time.
window.ActionArt.air = function (S) {
  const PI = Math.PI;
  function frame(s) {
    const {C,T}=s, v=(...a)=>new T.Vector3(...a);
    let state=5324;
    const rnd=()=>((state=Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
    function fly(id,xyz,yaw,pitch,roll,aim){
      const m=C.milModels.build(id,{seed:Math.ceil(rnd()*17)}), g=m.group;
      s.add(g,...xyz,yaw);
      if(g.userData.pilot) g.userData.pilot.visible=true;
      C.cityUnitCrew(m.veh,true);
      m.rig.setGear?.(0);
      for(let i=0;i<20;i++){
        if(aim) C.milAirAim(g,...aim);
        C.milAirDrive(g,{thr:1,gear:0,agl:100,speed:aim?44:180,pilot:'player',afterburner:1},1/30);
      }
      if(m.rig.state.lean) m.rig.state.lean.rotation.set(0,0,0);
      g.rotation.set(pitch,yaw,roll,'YXZ');
      g.updateMatrixWorld(true);
      return m;
    }
    function ray(a,b,r,color,alpha=1,end=r){
      const d=b.clone().sub(a), mid=b.clone().lerp(a,.5);
      const mesh=new T.Mesh(new T.CylinderGeometry(end,r,d.length(),6,1,true),
        new T.MeshBasicMaterial({color,opacity:alpha,transparent:alpha<1,depthWrite:alpha===1,side:T.DoubleSide}));
      s.add(mesh,mid.x,mid.y,mid.z);
      mesh.quaternion.setFromUnitVectors(v(0,1,0),d.normalize());
    }
    const cv=document.createElement('canvas');cv.width=cv.height=128;
    const ctx=cv.getContext('2d'), grad=ctx.createRadialGradient(64,64,0,64,64,64);
    for(const [i,a] of [[0,1],[.2,.91],[.5,.39],[.84,.05],[1,0]]) grad.addColorStop(i,'rgba(255,255,255,'+a+')');
    ctx.fillStyle=grad;ctx.fillRect(0,0,128,128);
    const map=new T.CanvasTexture(cv);s.free?.push(map);
    function fog(p,r,col,opacity,add=false,h=1){
      const o=new T.Sprite(new T.SpriteMaterial({map,color:col,opacity,transparent:true,depthWrite:false,
        fog:!add,blending:add?T.AdditiveBlending:T.NormalBlending}));
      s.add(o,p.x,p.y,p.z);o.scale.set(r,r*h,1);return o;
    }
    function flash(p,size){
      fog(p,size*4,0xff610f,.79,true);fog(p,size,0xffed7e,1,true);fog(p,size*.6,0xffffff,1,true);
    }
    function flares(g,span,z,side,count){
      for(let j=1;j<=count;j++){
        const age=j/count, spin=side*(.26+rnd()*1.2);
        function pos(t){
          const end=g.localToWorld(v(side*span+t*spin*6,2+(.4+spin)*t*3,z-18*t));
          end.y-=t*t*6;
          return end;
        }
        for(let i=1;i<=16;i++){
          const t=age*i/16;
          fog(pos(t),.28+1.1*t,0xebf3ff,(.08+.12*t)*(.35+i/16));
        }
        const p=pos(age);
        ray(pos(age*.94),p,.037,0xffd475,.83,.09);
        fog(p,1.9,0xff4409,1,true);fog(p,.5,0xffedbb,1,true);fog(p,.28,0xffffff,1,true);
      }
    }
    return {fly,flash,flares,fog,ray,rnd,v};
  }

  S.shot('broken-arrow',{eye:[0,110,60],at:[0,77,0],fov:33,roll:-.05,
    portrait:{eye:[0,136,67],at:[0,77,0],fov:55}},s=>{
    const f=frame(s);
    const bomber=f.fly('b2_spirit',[-3,73,0],-.25,-.11,.34);
    f.fly('f15',[17,80,-20],-.57,.08,.49);
    const bay=bomber.rig.state.bays[0];
    for(let j=0;j<3;j++){
      const bomb=bay.bombs[j].mesh.clone();bomb.visible=true;
      s.add(bomb,-4+3.5*j,68-j*4,-j*6,-.48);
      bomb.rotation.set(.34+j*.18,-.48,0,'YXZ');
    }
  });
  S.shot('fox-two',{eye:[0,66,22.5],at:[0,60,0],fov:39,roll:.05,
    portrait:{eye:[-3,71,36],at:[-2,60,0],fov:61}},s=>{
    const f=frame(s);
    const jet=f.fly('f35',[-1.7,57.5,0],2.09,-.04,.77);
    const mark=f.fly('f16',[14.8,60,-20],2.24,-.2,.99);
    f.flares(mark.group,2.2,-3,-1,9);
    for(let side of [-1,1]){
      const g=jet.group;
      f.ray(g.localToWorld(f.v(side*5.05,1.9,-2)),g.localToWorld(f.v(side*5.05,1.9,-25)),.012,0xe7f1ff,.22,.135);
    }
    f.fog(jet.group.localToWorld(f.v(0,1.8,-8.4)),3.4,0xff640d,.79,true);
  });
  S.shot('dust-run',{eye:[0,1.47,7.6],at:[0,2.4,0],fov:42,roll:-.05,
    portrait:{eye:[0,1.15,12],at:[.9,3.0,0],fov:59}},s=>{
    const f=frame(s),{C,T}=s;
    const m=C.milModels.build('technical',{seed:3,ground:'sand',side:'red',nation:'black'});
    for(const seat of m.veh.seats) seat.implicit=true;
    C.cityAnimateUnit(m.veh,.04,0);
    const yaw=-1.44;
    s.add(m.group,-1.04,0,0,yaw);
    m.rig.turret.rotation.y=PI-.525-yaw;m.rig.gun.rotation.x=-.32;
    m.group.updateMatrixWorld(true);
    const p=m.rig.muzzle.getWorldPosition(new T.Vector3());
    f.flash(p,.43);
    const aim=[-.8,1,0];
    f.fly('ah64_apache',[8.45,6.95,-16],-.47,.06,.12,aim);
    f.fly('ah64_apache',[-11,11,-30],.54,.1,-.23,aim);
    for(let i=0;i<140;i++){
      const t=f.rnd();
      f.fog(f.v(1+t*11+f.rnd(),f.rnd()*(.4+t*1.9),-.4-t*5+f.rnd()*2),1+t*4,0xe9a869,.14);
    }
    const target=f.v(8.45,8.15,-16);
    for(const u of [.12,.36,.65]) f.ray(p.clone().lerp(target,u),p.clone().lerp(target,u+.055),.016,0xffeabe);
  });
  S.shot('sea-hawks',{eye:[0,10.1,20],at:[0,8.5,0],fov:32,
    portrait:{eye:[-.5,10,32],at:[1.55,9,0],fov:56}},s=>{
    const f=frame(s), aim=[-14,1,18];
    const lead=f.fly('ah64_apache',[-2,5.35,0],-.73,-.01,-.24,aim);
    f.fly('ah64_apache',[10,10,-14],-.34,.11,.14,aim);
    const muzzle=lead.rig.muzzleWorld(f.v(),{wid:'m230_30mm'});
    f.flash(muzzle,.46);
    for(let t of [.05,.16,.28])f.ray(muzzle.clone().lerp(f.v(...aim),t),muzzle.clone().lerp(f.v(...aim),t+.06),.022,0xffe0a4);
    for(let j=0;j<140;j++){
      const a=j*2.4, r=3+f.rnd()*6;
      f.fog(f.v(-2+Math.sin(a)*r,f.rnd()*.7,Math.cos(a)*r),1+f.rnd()*4,0xe0f7ff,.18,false,.59);
    }
  });
};
