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
  function hull(s,key,x,z,h=0,speed=0) {
    const g=s.C.marineHulls.build(key);
    if(!g)throw Error('Missing hull '+key);
    s.add(g,x,s.surface(x,z),z,h);
    if(speed) s.sail(g,key,speed);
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
  }
  function landing(s) {
    const b=hull(s,'landing',0,0,0,.28), incline=.168;
    b.userData.ramp.rotation.x=incline;
    const made=s.C.milModels.build('m1_abrams',{seed:517});
    if(!made)throw Error('Preload CBZ.milModels.load(["m1_abrams"])');
    const tank=s.add(made.group,0,.95+.085-(14-11.8)*Math.tan(incline),14);
    tank.rotation.x=incline;
    made.rig.turret.rotation.y=-.47;
    for (let j=0;j<4;j++) {
      const a=j%2?-1:1;
      crew(s,b,a*2.47,.96,j<2?10.35:7,.16*a,{role:'soldier',seed:16+j,gun:'Rifle',pose:'run'});
    }
    crew(s,null,3.65,s.bed(3.65,18.45),18.45,.38,{role:'soldier',seed:1,gun:'Rifle',pose:'aim'});
    crew(s,null,-3.1,s.bed(-3.1,16.8),16.8,-.31,{role:'soldier',seed:10,gun:'Rifle',pose:'run'});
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
    lift(s,-.73,7.85,-10,.1,'police');
  }
  S.shot('offshore',{eye:[-5.4,2.5,-4.15],at:[1.49,1.97,2.85],fov:36,
    portrait:{eye:[-6,3.3,-8.25],at:[.32,2.3,1.8],fov:50}},chase);
  S.shot('departure',{eye:[-11.5,9.6,38],at:[0,9.56,29],fov:39,
    portrait:{eye:[-12,11,53],at:[0,8.6,29],fov:57}},departure);
  S.shot('beachhead',{eye:[-9,3.5,22.8],at:[0,1.59,13.25],fov:43,
    portrait:{eye:[-7,4.3,27.5],at:[0,2.6,13.3],fov:55}},landing);
  S.shot('intercept',{eye:[-9,3.4,11.9],at:[-.05,3.61,-.4],fov:41,
    portrait:{eye:[-4.2,3.5,19],at:[0,4,-1],fov:58}},intercept);
  S.shot('tender',{eye:[-24,12,43],at:[0,8.2,22],fov:28,
    portrait:{eye:[-19,17,62],at:[0,10,29],fov:51}},departure);
};
