/* The naval stills are built in the city's running renderer, using the same
   hull registry, deck coordinates, airframe and unit rigs as the missions. */
window.ActionArt.sea = function (S) {
  const PI = Math.PI;
  function crew(s, boat, x, y, z, yaw, opts) {
    if (!s.actor) return;
    const rig = s.actor(x, y, z, yaw, opts);
    if (boat) boat.add(rig.group);
    return rig;
  }
  function lamp(s,x,y,z,color,power,range) {
    s.add(new s.T.PointLight(color,power,range,2),x,y,z);
  }
  // Whitecaps start at the stem, split off on the chines, then trail back at
  // the side of the wake. Keep their surface level independent of vessel roll.
  function wake(s,b,key,intensity) {
    const {T,C}=s,p=C.marineHulls.get(key).spec, w=p.beam, l=p.loa;
    const root=s.add(new T.Group(),b.position.x,0,b.position.z,b.rotation.y);
    let seed=Math.floor((b.position.x+2000)*83);
    function rnd(){return ((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;}
    const vv=[], triangles=[], rgba=[];
    function rim(x,y,z,alpha) {
      vv.push(x,y,z);rgba.push(.82,.97,1,alpha);
    }
    for (const side of [-1,1]) for(let lane=0;lane<9;lane++) {
      const start=vv.length/3;
      for(let j=0;j<=155;j++) {
        const t=j/155, aft=t*2.25, split=Math.max(0,aft-.21);
        const z=l*(.425-aft), hit=Math.min(1,t*16)*Math.pow(1-t,1.8);
        const x=side*(w*(.12+.395*Math.min(1,aft*4.65)+.006*lane)+split*l*(.10+.012*lane)+(.06*Math.sin(36*t+lane)+rnd()*.052)*w);
        const width=(.018+(.018*lane)+rnd()*.09)*w*(.22+hit);
        const alpha=intensity*hit*(.33+rnd()*.55)*(1-lane*.087);
        const h=.07+.042*Math.sin(j*.42)+.08*hit;
        rim(x,h,z,alpha);
        rim(x+side*width,h+.015,z,0);
        if(j){const k=start+(j-1)*2;triangles.push(k,k+1,k+2,k+2,k+1,k+3);}
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(vv,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(rgba,4));
    geo.setIndex(triangles);
    root.add(new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false})));
    const drops = new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshBasicMaterial({color:0xd6faff,transparent:true,opacity:.72,depthWrite:false}),800);
    const m=new T.Object3D();
    for(let i=0;i<800;i++){
      const t=rnd(), side=i%2?1:-1, r=Math.pow(rnd(),2)*.034*w+.003, ft=rnd();
      const x=w*(.28+.28*Math.min(t*5,1)+ft*.55*t+.1*rnd()),z=l*(.35-.74*t);
      m.position.set(x*side, .095+Math.sin(PI*ft)*Math.min(1.45,w*.51)*intensity*(1-t)*rnd(),z);
      m.scale.set(.42*r,.52*r,2.4*r);
      m.rotation.set((ft-.5)*1.1,-side*.68,0);
      m.updateMatrix();drops.setMatrixAt(i,m.matrix);
    }
    root.add(drops);
  }
  function hull(s,key,x,z,h=0,speed=0) {
    const g=s.C.marineHulls.build(key);
    if(!g)throw Error('Missing hull '+key);
    s.add(g,x,0,z,h);
    if(speed) wake(s,g,key,speed);
    return g;
  }
  function skiff(s,x,z,yaw,i,attacking) {
    const b=hull(s,'pirate_skiff',x,z,yaw,1);
    b.rotation.order='YXZ'; b.rotation.x=-.043; b.rotation.z=.023*(i%2?-1:1);
    crew(s,b,0,.32,-2.54,0,{role:'pirate',seed:16+i,outfit:['leather','mariner','fisherman'][i],pose:'sit'});
    crew(s,b,.41,.30,-.52,.12,{role:'pirate',seed:125+i,look:{skin:0x5e3826,hair:0x211515},outfit:['wifebeater','tactical','street'][i],pose:'aim',gun:'AK-47',pitch:.23});
    crew(s,b,-.32,.30,.77,.14,{role:'pirate',seed:48+i,look:{skin:0x704731,hair:0x251711},outfit:['gang:vipers','denim_jacket','wifebeater'][i],pose:'aim',gun:'AK-47',pitch:.28,flash:attacking});
    return b;
  }
  function lift(s,x,y,z,heading,variant) {
    const heli = s.C.airframes.build('heli',{variant});
    s.add(heli,x,y,z,heading);
    heli.rotation.order='YXZ'; heli.rotation.x=.035;heli.rotation.z=-.07;
    for(let i=0;i<30;i++)s.C.airframes.animate(heli,{power:.82,running:true,rotor:1.14,lights:'on',landing:true},1/30);
    const seat=s.C.airframes.cabin(heli)?.pilots[0];
    if(seat)crew(s,heli,seat.x,seat.y-.5,seat.z,seat.heading,{role:'guard',outfit:'pilot',seed:42,pose:'sit',sunglasses:true});
    const disc=heli.userData.rotorDisc;
    if(disc){disc.visible=true;disc.material=disc.material.clone();disc.material.opacity=.084;}
    return heli;
  }
  function gun(s,b,yaw) {
    const g=b.getObjectByName('deck_gun');
    if(g)g.rotation.y=yaw;
  }
  function departure(s) {
    const boat=hull(s,'yacht88',0,0,0,.40);
    const pad=boat.userData.yacht.pads[0];
    const heli=lift(s,-1.5,pad.y+4.72,pad.z+1,.13,'vip');
    lamp(s,-1,pad.y+3,pad.z+1,0xffdda4,15,12);
    lamp(s,-5,pad.y+3,pad.z+6,0xffd59e,22,14);
    crew(s,boat,-4.2,pad.y-.33,pad.z-3,.6,{role:'suit',seed:51});
    crew(s,boat,3.9,pad.y-.33,pad.z-4,-.58,{role:'guard',seed:17});
    hull(s,'yacht46',38,-49,-.37,.72);
    return heli;
  }
  function chase(s) {
    const target=hull(s,'yacht46',20,17,1.27,.62);
    crew(s,target,2.9,2.95,-19.7,1.93,{role:'guard',seed:11,gun:'Pistol',pitch:-.23});
    crew(s,target,3.94,3.03,-12.5,2.1,{role:'suit',seed:3,pose:'run'});
    skiff(s,0,0,.21,0,true);
    skiff(s,4.9,-.4,.24,1,false);
    skiff(s,-4.8,6,.17,2,false);
    lamp(s,-1,2,2,0xff8f37,7,5);
  }
  function landing(s) {
    const b=hull(s,'landing',0,0,0,.28), incline=.168;
    b.userData.ramp.rotation.x=incline;
    const made=s.C.milModels.build('m1_abrams',{seed:517});
    if(!made)throw Error('Preload CBZ.milModels.load(["m1_abrams"])');
    const tank=s.add(made.group,0,.95+.085-(14-11.8)*Math.tan(incline),14);
    tank.rotation.x=incline;
    made.rig.turret.rotation.y=-.32;
    const beach=s.box(0,-.42,63,175,1,98,0xd0b881);
    beach.rotation.x=-.022;
    beach.position.y+=.022*49;
    for (let j=0;j<4;j++) {
      const a=j%2?-1:1;
      crew(s,b,a*2.47,.96,j<2?10.35:7,.16*a,{role:'soldier',seed:16+j,gun:'Rifle',pose:'run'});
    }
    crew(s,null,3.4,.19,18,.38,{role:'soldier',seed:1,gun:'Rifle',pose:'aim'});
    crew(s,null,-3.1,.17,16.8,-.31,{role:'soldier',seed:10,gun:'Rifle',pose:'run'});
    const escort=hull(s,'patrol',-28,-8,.22,.94);gun(s,escort,-.35);
    const second=hull(s,'landing',34,-5,-.24,.7);
    gun(s,second,.64);
    lift(s,17,9,-26,.18,'civil');
  }
  function intercept(s) {
    const lead=hull(s,'patrol',0,0,.12,1);
    lead.rotation.order='YXZ';lead.rotation.x=-.055;
    gun(s,lead,-.58);
    crew(s,lead,0,1.1,.95,0,{role:'cop',seed:6,pose:'sit'});
    crew(s,lead,-.94,1.1,-2.64,-.58,{role:'cop',seed:10,gun:'Rifle',flash:true});
    crew(s,lead,-.76,1.1,-4.44,-.45,{role:'cop',seed:8,outfit:'swat',gun:'Rifle'});
    const cutter=hull(s,'cutter',1,-42,.31,.65);
    gun(s,cutter,.52);
    lift(s,-.73,6.55,-10,.1,'police');
  }
  S.shot('offshore',{sky:'sunset',ground:'sea',eye:[-5.4,2.5,-4.15],at:[.9,1.97,2.85],fov:37,
    portrait:{eye:[-6,3.3,-8.25],at:[.32,2.3,1.8],fov:50}},chase);
  S.shot('departure',{sky:'day',ground:'sea',eye:[-11.5,9.6,38],at:[0,8.98,29],fov:36,
    portrait:{eye:[-12,11,53],at:[0,8.6,29],fov:57}},departure);
  S.shot('beachhead',{sky:'day',ground:'sea',eye:[-9,3.5,22.8],at:[0,2.22,13.25],fov:32,
    portrait:{eye:[-7,4.3,27.5],at:[0,2.6,13.3],fov:55}},landing);
  S.shot('intercept',{sky:'dusk',ground:'sea',eye:[-9,3.4,11.9],at:[-.05,3.1,-1.9],fov:36,
    portrait:{eye:[-4.2,3.5,19],at:[0,4,-1],fov:58}},intercept);
  S.shot('tender',{sky:'sunset',ground:'sea',eye:[-24,12,43],at:[0,8.2,22],fov:28,
    portrait:{eye:[-19,17,62],at:[0,10,29],fov:51}},departure);
};
