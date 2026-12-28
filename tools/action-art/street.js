// Offline stills, built with the actual player vehicles, vault and actor rig.
window.ActionArt.street = function(S) {
  function race(s) {
    const {C,T,opts:{late}}=s;
    for(const [name,x,z,yaw,paint] of late?
       [['saetta',1.57,.48,.065,0xffac08],['kestrel',-1.64,-1.25,.033,0x00b3ff]]:
       [['aurore',1.60,-2.25,-.07,0x0ddffc],['vortice',-1.57,.52,-.09,0xef252b]]){
      const body=s.add(C.cityBuildPlayerCarVisual(name,paint),x,.015,z,yaw);
      const driver=s.actor(0,-.094,-.19,0,{role:'suit',seed:38,pose:'sit',scale:.795,sunglasses:true});
      body.add(driver.group);driver.group.position.x=.37;
      for(let a of [-.79,.79]){
        const p=body.localToWorld(new T.Vector3(a,.48,2.24));
        s.glow(p.x,p.y,p.z,late?.85:.75,0xcffaff,.89);
        s.glow(p.x,p.y,p.z,.20,0xffffff,.76);
      }
    }
  }
  S.shot('night-run',{late:true,eye:[4.8,1.02,7.9],at:[.17,.97,.63],fov:32,roll:-.075,
    portrait:{eye:[5,1.33,10],at:[.3,.97,.5],fov:62},
    icon:{eye:[3.74,1.34,5.9],at:[1.55,.76,1.42],fov:41}},race);
  S.shot('redline',{eye:[-4.9,1.76,6.85],at:[-.22,.82,.28],fov:35,roll:.074,
    portrait:{eye:[-4.35,2,9.4],at:[-.28,1,.57],fov:61}},race);

  S.shot('vault',{eye:[.09,1.57,-3.12],at:[.12,1.36,-.42],fov:38,
      portrait:{eye:[.075,1.73,-2.99],at:[.08,1.26,-.85],fov:67}},s=>{
    s.actor(.55,0,-.73,-.45,{role:'banker',pose:'reach',seed:3});
    s.actor(-.51,0,-2.36,.53,{role:'suit',seed:8,gun:'Pistol',pitch:.09});
  });

  S.shot('freefall',{eye:[3.47,2.9,2.8],at:[-.12,1.12,.58],fov:34,roll:.155,
      portrait:{eye:[3.4,3.2,3.35],at:[-.12,1.12,.58],fov:58}},s=>{
    s.actor(-.3,0,-.38,.41,{role:'suit',seed:1,pose:'throw',sunglasses:true});
    const victim=s.actor(.01,.31,.56,Math.PI+.19,{role:'suit',seed:13,pose:'fall',look:{suitColor:0x9598a3}});
    victim.group.rotation.set(-.97,Math.PI+.19,.14,'YXZ');
  });
};
