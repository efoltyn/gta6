// Offline screenshot direction. Actors use the shipping character, wardrobe,
// face morphs, articulated hands and actor weapon solver.
(() => {
  const art = window.ActionArt = window.ActionArt || {};
  const wardrobe = {
    soldier: 'soldier', suit: 'exec_suit', cop: 'police', inmate: 'inmate',
    president: 'president_suit', guard: 'detail', civilian: 'denim_jacket',
    banker: 'teller', pirate: 'wifebeater', insurgent: 'tactical'
  };
  const skin = [0xae7857, 0xe1b08c, 0x885238, 0xd59c74, 0x6c402e, 0xcc8d60, 0xeab48e];
  const cuts = ['short', 'slick', 'buzz', 'swept', 'fade', 'crop', 'receding'];
  function aimFlash(s, rig) {
    const { T } = s;
    const fire = new T.Group();
    rig.gun.add(fire);
    fire.position.copy(rig.gun.userData.muzzle);
    // Filaments are aligned to the actual muzzle, including pitched shots.
    const spark = (length, width, theta, offset, color) => {
      const mesh = new T.Mesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({
        color, toneMapped: false, blending: T.AdditiveBlending, transparent: true, depthWrite: false
      }));
      const tip = new T.Vector3(Math.sin(theta)*offset, Math.cos(theta)*offset, -length);
      mesh.position.copy(tip).multiplyScalar(.45);
      mesh.scale.set(width, width, tip.length()*.55);
      mesh.quaternion.setFromUnitVectors(new T.Vector3(0,0,1), tip.normalize());
      fire.add(mesh);
    };
    for (let i=0; i<8; ++i) spark(.04+.045*(i%3), .014, i*2.39, .05+.018*(i%4), 0xff9d37);
    spark(.26, .047, 0, 0, 0xffbd60);
    spark(.16, .035, 0, 0, 0xfff6da);
  }
  function lean(ch,radians) {
    // Torso pivot is at the soles, both thighs are separate siblings.
    // Rotate about the centre of the hips so clothes stay on the belt.
    const h=(ch.parts.ll.position.y+ch.parts.rl.position.y)*.5;
    ch.body.position.z+=h*(Math.sin(ch.body.rotation.x)-Math.sin(radians));
    ch.body.position.y+=h*(Math.cos(ch.body.rotation.x)-Math.cos(radians));
    ch.body.rotation.x=radians;
  }
  function actor(x,y,z,yaw=0,o={}) {
    const { C } = this, role = o.role || 'civilian';
    const n = Math.abs(o.seed|0), cat = C.cityOutfitCatalog();
    const pose = o.pose || (o.gun ? 'aim' : 'idle');
    let outfit = cat[o.outfit || wardrobe[role]] || cat.street;
    if (role === 'insurgent' && !o.outfit) outfit = C.cityOutfitFor({archetype:'militant', gender:'m', age:34, seed:n});
    if (role === 'suit' && !o.outfit) outfit = cat[['exec_suit','exec_navy','staff_grey','staff_black','warden'][n%5]];
    if (role==='insurgent' && o.veil) {
      const choice=Array.from({length:48},(_,i)=>C.cityOutfitFor({archetype:'militant',gender:'m',age:34,seed:i})).find(r=>r.hat==='shemagh:veil' && r.worn==='carrier');
      if(choice) outfit=choice;
    }
    const scared = ['handsup','fall','kneel'].includes(pose) || (role==='banker' && pose==='reach');
    const look = { ...outfit.colors, age:role==='president'?53:30+n%14, gender:'m',
      skin:skin[n%skin.length], hair:role==='president'?0x595455:[0x201715,0x392417,0x151315,0x533528][n%4],
      hairStyle:role==='president'?'swept':cuts[n%cuts.length], face:(n*7+3)%61, bodySeed:57+n,
      beard:outfit.groom?.beard || (role==='pirate'?'boxed':role==='guard'?'':n%3?'stubble':''),
      ...o.look };
    const ch=C.human.build(look,1);
    ch._lodExt=true;
    this.add(ch.group,x,y,z,yaw,o.scale ?? 1);
    C.human.dress(ch,outfit);
    C.human.faceLod(ch,true);
    C.human.faceMid(ch,false);
    if (role==='pirate' && !o.hat) C.headwear.wear(ch,'bandana',{owner:'outfit',color:n%2?0x8f2c20:0x292630});
    if (o.hat) C.headwear.wear(ch,o.hat,{owner:'outfit',color:o.hatColor ?? 0x212020});
    if (o.sunglasses && !ch._detailShades) {
      const glasses = C.eyewear.make(ch, typeof o.sunglasses==='string'?o.sunglasses:'aviator');
      if (glasses) ch.neck.add(glasses);
    }
    ch.handsUp=pose==='handsup';
    ch.t = n*.32;
    const speed=pose==='run'?6.7:0;
    for (let i=0;i<(speed?15:7);i++) C.animChar(ch,speed,1/30);
    const a=ch.parts, b=ch.low;
    function arm(side,upper,roll,elbow) {
      const k=side+'a';
      a[k].rotation.set(upper,0,roll);
      b[k].rotation.x=elbow;
    }
    switch (pose) {
      case 'run':
        lean(ch,.21);
        a.ll.rotation.x=-.89; b.ll.rotation.x=1.03;
        a.rl.rotation.x=.34; b.rl.rotation.x=.79;
        arm('r',-.97,-.17,-1.25); arm('l',.8,.18,-1.54);
        break;
      case 'throw':
        lean(ch,.15);
        arm('r',-1.69,-.15,-.26); arm('l',-1.48,.11,-.4);
        a.ll.rotation.x=-.46; b.ll.rotation.x=.67;
        break;
      case 'fall':
        arm('r',-1.6,-1.06,-.68); arm('l',-1.17,.96,-1.0);
        a.ll.rotation.x=-1.01; b.ll.rotation.x=1.29;
        a.rl.rotation.x=.23; b.rl.rotation.x=.62;
        ch.neck.rotation.x=.15;
        break;
      case 'reach':
        arm('r',-1.13,-.08,-.57); arm('l',-.83,.1,-.92);
        ch.neck.rotation.x=.24;
        break;
      case 'kneel':
        ch.cuffed=true;
        for (const k of ['ll','rl']) {a[k].rotation.x=-.06; b[k].rotation.x=1.72;}
        ch.model.position.y-=.37;
        ch.neck.rotation.x=.23;
        C.verbPoses.cuffArms(ch,1);
        break;
      case 'sit':
        for (const k of ['ll','rl']) {a[k].rotation.x=-1.55; b[k].rotation.x=1.61;}
        ch.model.position.y-=.42;
        arm('r',-.72,-.2,-.85);arm('l',-.72,.2,-.85);
        break;
    }
    if (o.gun) {
      const shooter = { char:ch, group:ch.group, pos:ch.group.position, armed:true, weapon:o.gun };
      C.gunDiscipline.trigger(shooter,'fired',3);
      const gun = C.syncActorWeapon(shooter);
      if (!gun) throw Error('Failed to equip '+o.gun);
      ch.gun=gun;
      if (pose==='aim' || pose==='sit') C.gunHold.pitchNpc(ch, gun, -(o.pitch||0));
      else C.gunHold.lowReady(ch, gun);
      if (o.flash) aimFlash(this,ch);
    }
    if (o.headYaw!=null) ch.neck.rotation.y=o.headYaw;
    if (o.headPitch!=null) ch.neck.rotation.x=o.headPitch;
    C.human.facePose(ch,{...C.human.faceRestPose,brow:scared?'f':o.gun?'a':'n',mouth:scared?'fear':o.gun?'down':'n',open:scared?.019:0,...o.expression});
    ch.group.updateMatrixWorld(true);
    return ch;
  }
  art.cast = function(S) {
    S.actor=actor;
    register(S);
  };

  // Keep the sight line on the lens despite the hero's gun being in his
  // right hand, displaced from centre. The other two cover the sides.
  function lastWord(s) {
    s.actor(.115,0,0,.05,{role:'suit',seed:15,gun:'Pistol',pitch:.074,
      look:{age:49,beard:'boxed',hairStyle:'slick',hair:0x262021},expression:{mouth:'grimace',open:.009}});
    s.actor(-.74,0,-.45,.253,{role:'suit',seed:8,pose:'guard',gun:'SMG',pitch:-.085,sunglasses:true,look:{beard:'full',hairStyle:'fade'}});
    s.actor(.88,0,-.4,-.315,{role:'suit',seed:12,gun:'Pistol',pitch:-.025,look:{age:36,hairStyle:'crop'}});
  }
  function standoff(s) {
    // Leave air between the two muzzles. Offset the rifles in depth so
    // each silhouette remains readable against the sun and the dust.
    s.actor(-1.09,0,-.14,1.37,{role:'soldier',seed:3,gun:'Rifle',pitch:.046,scale:1.05});
    s.actor(1.06,0,.14,-1.37,{role:'insurgent',seed:7,gun:'AK-47',pitch:-.019,veil:true,look:{beard:''}});
    const {T,rand}=s;
    // Blowing grit in the strip of light between the rifles.
    for(let i=0;i<68;i++) {
      const p=s.add(new T.Mesh(new T.TetrahedronGeometry(.0015+.006*rand()),new T.MeshBasicMaterial({color:0xffce7d})),
        (rand()-.5)*6,.4+rand()*2,-.24-rand()*5);
      p.scale.x=1+rand()*4;
      p.rotation.z=.35*rand();
    }
  }
  function detail(s) {
    s.actor(-.92,0,.25,.63,{role:'guard',gun:'SMG',flash:true,pitch:.022,seed:5,sunglasses:true});
    s.actor(.02,0,-.33,.32,{role:'president',pose:'run',seed:1,headYaw:-.8,
      expression:{brow:'f',mouth:'fear',open:.021}});
    const escort=s.actor(.69,0,-.37,-.15,{role:'guard',seed:3,pose:'run',headYaw:-.5,sunglasses:true});
    s.C.charArmTo(escort,new s.T.Vector3(.29,1.28,-.13),'r',1);
    s.actor(1.21,0,-.09,.13,{role:'guard',seed:7,gun:'Pistol',pitch:.045,flash:true});
  }
  function lockdown(s) {
    const {C,T}=s;
    const prisoner=s.actor(-.19,0,.18,-.71,{role:'inmate',pose:'kneel',seed:1,headYaw:.49,headPitch:.09,
      look:{age:37,hairStyle:'buzz',beard:'stubble'}});
    const officer=s.actor(.23,0,-.25,-.61,{role:'cop',pose:'reach',seed:5,headPitch:.41});
    lean(officer,.43);
    officer.group.updateMatrixWorld(true);
    for (const k of ['l','r']) {
      const p=prisoner.parts[k+'a'].getWorldPosition(new T.Vector3());
      p.y+=.035; p.z-=.038;
      C.charArmTo(officer,p,k,1);
    }
    const car={group:C.cityBuildAmbientCarVisual(C.cityCruiserModel())};
    C.cityMarkCruiser(car);
    s.add(car.group,0,0,-2.27,1.27);
    const bar=car.group.getObjectByName('police_lightbar');
    for(const side of [-1,1]) {
      const col=side>0?0xff202d:0x3689ff;
      const v=bar.localToWorld(new T.Vector3(side*.33,.088,.12));
      s.glow(v.x,v.y+.06,v.z+.16,1.12,col);
    }
  }
  // Sculpted festival masks, attached in head-local space. Tapered ridges
  // follow the brow, wrap around the jaw and curve into the horns.
  function mask(s,ch,tone,eyeColor,horns) {
    const {T}=s, root=new T.Group();
    ch.head.add(root);
    const enamel = new T.MeshStandardMaterial({color:tone,roughness:.34,metalness:.18});
    const bone = new T.MeshStandardMaterial({color:0xffdea2,roughness:.44});
    const gold = new T.MeshStandardMaterial({color:0xffb447,roughness:.24,metalness:.65});
    const black = new T.MeshStandardMaterial({color:0x0b0711,roughness:.64});
    const eyes = new T.MeshBasicMaterial({color:eyeColor,toneMapped:false});
    function oval(mat,x,y,z,w,h,d,a=0) {
      const p=new T.Mesh(new T.SphereGeometry(1,24,14),mat);
      p.position.set(x,y,z);p.scale.set(w,h,d);p.rotation.z=a;root.add(p);
    }
    function ridge(mat,r,side,...points) {
      const line = new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x*side,y,z)));
      const g = new T.TubeGeometry(line,16,r,12,false), pos=g.attributes.position;
      const q=new T.Vector3();
      for(let j=0;j<=16;j++) {
        const center=line.getPointAt(j/16), k=1-Math.pow(j/16,1.5);
        for(let i=j*13;i<j*13+13;i++){
          q.fromBufferAttribute(pos,i).sub(center).multiplyScalar(k).add(center);
          pos.setXYZ(i,q.x,q.y,q.z);
        }
      }
      g.computeVertexNormals();
      root.add(new T.Mesh(g,mat));
    }
    oval(black,0,.018,.022,.302,.33,.365);
    oval(enamel,0,.014,.188,.308,.315,.232);
    oval(enamel,0,-.177,.26,.221,.145,.181);
    oval(black,0,-.154,.397,.176,.081,.069);
    oval(enamel,0,-.041,.393,.066,.099,.062);
    for(const d of [-1,1]){
      oval(black,.104*d,.017,.409,.105,.061,.047,.36*d);
      oval(eyes,.111*d,.011,.447,.066,.021,.018,.38*d);
      oval(black,.098*d,.012,.464,.007,.022,.005);
      ridge(enamel,.056,d,[.028,.046,.422],[.141,.11,.389],[.231,.139,.295],[.324,.19,.182]);
      ridge(gold,.014,d,[.029,.084,.46],[.185,.16,.391],[.31,.19,.19]);
      ridge(enamel,.059,d,[.093,-.078,.379],[.21,-.059,.313],[.3,-.034,.216],[.364,.018,.082]);
      ridge(black,.021,d,[.019,-.058,.444],[.065,-.076,.44],[.09,-.094,.427]);
      ridge(enamel,.044,d,[.11,-.215,.367],[.188,-.162,.342],[.255,-.088,.283]);
      ridge(bone,.037,d,[.136,-.121,.427],[.145,-.182,.466],[.133,-.253,.472]);
      ridge(bone,.032,d,[.182,-.201,.359],[.219,-.133,.403],[.232,-.047,.421]);
      for(let i=0;i<3;i++) {
        const x=.019+.036*i;
        ridge(bone,.019,d,[x,-.099,.442],[x,-.124,.464],[x,-.157-i*.006,.465]);
        ridge(bone,.018,d,[x,-.222,.421],[x,-.201,.457],[x,-.171,.465]);
      }
      ridge(gold,.02,d,[.03,.12,.401],[.068,.18,.384],[.096,.28,.295]);
      if(horns===1) ridge(bone,.074,d,[.16,.225,.256],[.27,.326,.231],[.302,.442,.16],[.256,.546,.098]);
      else if(horns===2) ridge(gold,.081,d,[.21,.15,.217],[.38,.245,.213],[.46,.315,.116],[.49,.462,.095]);
      else ridge(bone,.05,d,[.124,.268,.244],[.132,.358,.268],[.183,.476,.241]);
    }
  }
  function nightmares(s) {
    const center=s.actor(.068,0,.03,.055,{role:'suit',seed:10,gun:'Pistol',pitch:-.083,headPitch:.14,look:{hairStyle:'buzz',gloves:0x1c1722}});
    const left=s.actor(-.692,0,-.42,.32,{role:'suit',seed:1,gun:'Pistol',pitch:-.14,headPitch:.08,look:{hairStyle:'buzz',gloves:0x1c1722}});
    const right=s.actor(.791,0,-.5,-.203,{role:'suit',seed:8,gun:'SMG',pitch:-.07,headPitch:.15,look:{hairStyle:'buzz',gloves:0x1c1722}});
    mask(s,center,0xac1218,0xffe375,1);
    mask(s,left,0xf5e0bf,0xe20818,0);
    mask(s,right,0x1f1728,0x91f7ff,2);
    s.glow(-.01,1.96,-1.77,2.81,0xfb1b34,.68);
  }
  function register(S) {
    S.shot('nightmares',{eye:[0,1.283,2.02],at:[.015,1.472,0],fov:31,roll:.045,
      portrait:{eye:[.12,1.28,3.48],at:[.06,1.23,0],fov:53}},nightmares);
    S.shot('last-word',{eye:[0,1.59,2.42],at:[0,1.39,0],fov:30,roll:-.048,
      portrait:{eye:[.1,1.5,3.39],at:[.06,1.2,0],fov:56}},lastWord);
    S.shot('red-line',{frames:52,eye:[0,1.14,3.07],at:[0,1.433,0],fov:30,roll:-.033,
      portrait:{eye:[-.82,1.47,4.05],at:[.01,1.31,.05],fov:69}},standoff);
    S.shot('the-detail',{eye:[-.34,1.11,3.93],at:[.04,1.21,-.03],fov:32,roll:.074,
      portrait:{eye:[-.46,.99,4.3],at:[-.15,1.01,-.14],fov:51}},detail);
    S.shot('lockdown',{eye:[.75,.83,2.71],at:[.01,1.12,0],fov:36,roll:-.057,
      portrait:{eye:[.72,.83,2.84],at:[-.08,1.03,0],fov:47}},lockdown);
  }
})();
