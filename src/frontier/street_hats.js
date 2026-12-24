/* THE HATS OF THE STREET. Out here a man without a hat is somebody from elsewhere, and the walkers of the
   crowd (entities/crowdgpu.js) were all bare headed, near and far. One hat a body is baked with them, in the
   colour each has; which of them wear it is dealt from what they have on (city/outfits.js cityLookHat), so
   whoever comes near enough to be a whole person has the same one on his head.                          */
(function(C){
  "use strict";
  const F=C&&C.frontier,G=C&&C.crowdGPU;if(!F||!G||!G.gear||!C.headwear||C.CONFIG&&C.CONFIG.COUNTRY_HATS===false)return;
  G.gear((ch,B)=>{
    const H=C.headwear,fem=B&&B.build==="f",M=[];
    H.wear(ch,fem?"cowboy:lady":"cowboy:cattleman",{owner:"outfit",color:0xffffff});
    const L=ch._hw&&ch._hw.layers&&ch._hw.layers.outfit,g=L&&L.group;if(!g)return;
    g.traverse(o=>{if(o.isMesh)M.push(o);});
    const at=g.parent,hat=new window.THREE.Group();hat.name="street-hat";hat.position.copy(g.position);hat.quaternion.copy(g.quaternion);hat.scale.copy(g.scale).multiplyScalar(1.05);
    // (the light one: this is a crowd)
    const E=H.geometry("cowboy",ch.headForm||(fem?"f":"m"),fem?"lady":"cattleman",1);
    for(const k of ["main","under"]){const q=E&&E.geos[k];if(!q)continue;const m=new window.THREE.Mesh(q,new window.THREE.MeshLambertMaterial({color:0xffffff}));m.name="street-hat";m.userData.cgGear=1;m.userData.cgSlot=8;hat.add(m);}
    H.wear(ch,null,{owner:"outfit"});if(at)at.add(hat);
  });
  G.hats(lk=>{const h=C.cityLookHat&&C.cityLookHat(lk,lk.body===1);return h?{near:true,color:h.color}:null;});
})(typeof window!=="undefined"?window.CBZ:null);
