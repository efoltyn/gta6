// Offline stills, built with the actual player vehicles, vault and actor rig.
window.ActionArt.street = function(S) {
  function race(s) {
    const {C,T,opts}=s, late=opts.sky==='night';
    const neon=color=>new T.MeshBasicMaterial({color});
    const light=(x,y,z,c,p)=>s.add(new T.PointLight(c,p,17),x,y,z);
    if(!opts.badge) for(let sign of [-1,1]){
      let a=sign*6.6;
      s.box(a,.35,0,.4,.7,290,0x27394c);
      const strip=neon(late?(sign<0?0xff285e:0x11dfff):0xffbc71);
      s.box(a,.78,0,.21,.075,290,strip);
      for(let i=-12;i<3;i++){
        const z=i*11-4;
        s.box(a,4,z,.145,8,.145,0x233346);
        s.box(a-.82*sign,7.88,z,1.78,.15,.17,0x233346);
        s.box(a-sign,7.76,z,1.33,.09,.13,neon(0xfff7da));
        s.glow(a-sign,7.55,z,4,0xffbd72,.63);
        s.box(a*.93,.016,z,.16,.012,11,0xffc24c);
        s.box(a,.9,z,.15,.14,1,neon(0xe5ffff));
      }
      for(let z of [-30,-82]){
        s.box(a,13,z,1,28,1.4,0x482943);
        s.box(a-.52*sign,14,z,.06,24,.6,strip);
        for(let i=1;i<=12;i++){
          const length=5.0+i*2.08, h=12+i*1.07;
          for(let side of [-1,1]){
            const l=s.box(a,h/2,z+side*length/2,.092,Math.hypot(length,h),.092,0x82767e);
            l.rotation.x=-side*Math.atan(length/h);
          }
        }
        if(sign===1)s.box(0,22,z,14,1.6,1.2,0x51334b);
      }
      light(sign*4,2,-1,sign>0?0x3dddff:0xff475e,late?6:1);
    }
    if(!opts.badge) for(let z=-100;z<=20;z+=6)s.box(0,.01,z,.15,.01,3.25,0xd7deda);
    for(const [name,x,z,yaw,paint] of late?
       [['saetta',1.57,.48,.065,0xffac08],['kestrel',-1.64,-1.25,.033,0x00b3ff]]:
       [['aurore',1.60,-2.25,-.07,0x0ddffc],['vortice',-1.57,.52,-.09,0xef252b]]){
      if(opts.badge&&x<0)continue;
      const body=s.add(C.cityBuildPlayerCarVisual(name,paint),x,.015,z,yaw);
      const driver=s.actor(0,.045,-.19,0,{role:'suit',seed:38,pose:'sit',scale:.85,sunglasses:true});
      body.add(driver.group);driver.group.position.x=.37;
      for(let a of [-.79,.79]){
        const p=body.localToWorld(new T.Vector3(a,.48,2.24));
        s.glow(p.x,p.y,p.z,late?.85:.75,0xcffaff,.89);
        s.glow(p.x,p.y,p.z,.20,0xffffff,.76);
        light(p.x,.28,p.z+.45,0xa3dfff,late?.045:.035);
      }
    }
    light(0,3,3,0xffe6cd,late?4:1.6);
  }
  S.shot('night-run',{sky:'night',ground:'road',eye:[4.8,1.02,7.9],at:[.17,.97,.63],fov:32,roll:-.075,
    env:.51,exposure:.69,portrait:{eye:[5,1.33,10],at:[.3,.97,.5],fov:62},
    icon:{eye:[3.74,1.34,5.9],at:[1.55,.76,1.42],fov:41}},race);
  S.shot('redline',{sky:'sunset',ground:'road',eye:[-4.9,1.76,6.85],at:[-.22,.82,.28],fov:35,roll:.074,
    env:.46,exposure:.73,portrait:{eye:[-4.35,2,9.4],at:[-.28,1,.57],fov:61}},race);

  S.shot('vault',{sky:'night',ground:'none',eye:[.09,1.57,-3.12],at:[.12,1.36,-.42],fov:38,
      portrait:{eye:[.15,1.62,-3.96],at:[.12,1.32,-.5],fov:58},power:.18,fill:.32,exposure:.54,env:.2,rim:.06},s=>{
    const {C,T}=s;
    const hall=s.add(new T.Group());
    const box=(x,y,z,w,h,d,color)=>{
      const obj=s.box(x,y,z,w,h,d,color);hall.add(obj);return obj;
    };
    const lot={kind:'bank',cx:0,cz:0,building:{w:14,d:14,wt:.3,FH:3.4,ox:0,oz:0,name:'Harbour Trust',group:hall,floorTops:[0],door:{x:0,z:-7,nx:0,nz:1},lbox:box}};
    C.cityTill.declare(lot,{kind:'bank',point:'vault',name:'Harbour Trust',amount:()=>640000,drain:()=>{}});
    const v=C.cityVaultRoom(lot,{kind:'bank',tier:'branch',name:'Harbour Trust'});
    hall.add(v.group);v.group.visible=true;
    hall.position.set(-v.x,0,-v.z);
    s.box(0,-.06,0,15,.12,20,0x233548);
    s.box(0,3.35,0,15,.1,20,0x192031);
    for(const k of [-1,1]){
      s.box(k*2.2,1.65,-1.7,.2,3.3,5,0x2b3946);
      s.box(k*1.75,1.65,-.32,.04,2.8,.05,new T.MeshBasicMaterial({color:0x35edff}));
      s.add(new T.PointLight(k>0?0xff5d32:0x5deeff,5,6),k*1.7,2.25,-1.7);
    }
    s.actor(.55,0,-.73,-.45,{role:'banker',pose:'reach',seed:3});
    s.actor(-.51,0,-2.36,.53,{role:'suit',seed:8,gun:'Pistol',pitch:.09});
    s.add(new T.PointLight(0xfff5da,4,5),.2,2.75,-1.45);
  });

  S.shot('freefall',{sky:'dusk',ground:'city',eye:[2.8,2.1,3.5],at:[.13,1.24,.48],fov:34,roll:.155,elevation:39,
      portrait:{eye:[3.85,2.35,3.49],at:[.08,1.25,.55],fov:58}},s=>{
    const {T,rand}=s;
    s.box(0,1.56,-7.64,12,3.23,.2,0x192d42);
    for(let j=-5;j<=5;j++) s.box(j,1.56,-7.53,.032,3.23,.05,0xb99b7a);
    s.box(0,-.12,-3.9,12,.24,7.8,0x253040);
    s.box(0,3.25,-3.9,12,.2,7.8,0x1a2027);
    for(let i=-2;i<=2;i++){
      s.box(i*3+1.5,.5,0,.11,20,.13,0x262338);
      if(i)s.box(i*3,1.6,0,2.93,3.2,.05,new T.MeshStandardMaterial({color:0x5ec5f0,metalness:.8,roughness:.08,transparent:true,opacity:.43}));
      s.box(i*3,-3.57,0,2.9,7,.1,0x151f31);
      s.box(i*3,3.105,-2.42,2.18,.045,.09,new T.MeshBasicMaterial({color:0xffb974}));
    }
    s.box(0,.01,0,13,.08,.21,0xaeb9c2);
    s.add(new T.PointLight(0xff842d,23,9),-1,2.3,-2.1);
    s.add(new T.PointLight(0xb3e5ff,5,5),-.4,1.7,2.11);
    s.actor(-.3,0,-.38,.41,{role:'suit',seed:1,pose:'throw',sunglasses:true});
    const victim=s.actor(.01,.31,.56,Math.PI+.19,{role:'suit',seed:13,pose:'fall',look:{suitColor:0x9598a3}});
    victim.group.rotation.set(-.97,Math.PI+.19,.14,'YXZ');
    const shard=new T.TetrahedronGeometry(1);
    const glass=new T.MeshStandardMaterial({color:0xb5faff,roughness:.09,metalness:.6,transparent:true,opacity:.77,side:T.DoubleSide});
    for(let i=0;i<157;i++){
      const x=rand()*2.9-1.45,y=rand()*3.1,z=rand()**2*1.9;
      if(Math.abs(x)<.55&&y>1&&y<2)continue;
      const g=s.add(new T.Mesh(shard,glass),x,y,z);
      g.scale.set(.02+rand()*.07,.04+rand()*.14,.006);g.rotation.set(rand()*6,rand()*6,rand()*6);
    }
  });
};
