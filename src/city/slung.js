/* A LONG GUN THAT IS NOT IN THE HANDS IS ON THE BACK (Frontier).

   A calm guard, a rider, a crew's man with a rifle: his gun is put away (systems/actorweapons.js, the gun discipline), and put
   away was gone. Nobody could see from any distance who has a rifle and who has not, and in open country that is the first
   thing one looks for. It hangs where the player's own hangs (muzzle up past the shoulder),
   one mesh a gun, its colours in the corners, the same geometry for all who carry that gun. The frame it is in his hands it is
   not on his back. Past his body the far picture shows it (far_people.js, crowdgpu.js outline()).

     CBZ.slungGuns()      how many hang on a back now */
(function(){
  "use strict";
  const C=window.CBZ,THREE=window.THREE;if(!C||!THREE||!C.FRONTIER||!C.onAlways)return;
  const g=C.game||(C.game={}),GUN=new Map(),ON=[];let mat=null,t=0;
  function gun(name){
    const id=C.weaponIdFromName?C.weaponIdFromName(name):name;let G=GUN.get(id);if(G!==undefined)return G;G=null;
    if(C.holds&&C.holds.classOf&&C.holds.classOf(id)==="long"&&C.buildActorWeapon){
      let p=null;try{p=C.buildActorWeapon(id);}catch(e){}
      if(p){
        const k=p.scale.x,P=[],N=[],K=[],v=new THREE.Vector3(),m=new THREE.Matrix4(),n=new THREE.Matrix3();p.position.set(0,0,0);p.rotation.set(0,0,0);p.scale.setScalar(1);p.updateMatrixWorld(true);
        p.traverse(o=>{if(!o.isMesh||!o.geometry||!o.geometry.attributes.position)return;for(let q=o;q&&q!==p;q=q.parent)if(q.visible===false)return;const a=o.geometry.attributes.position,b=o.geometry.attributes.normal,ix=o.geometry.index,M=Array.isArray(o.material)?o.material[0]:o.material,c=M&&M.color||{r:.05,g:.05,b:.055},vc=M&&M.vertexColors&&o.geometry.attributes.color;if(M&&(M.visible===false||M.transparent&&M.opacity<.6))return;
          m.copy(o.matrixWorld);n.getNormalMatrix(m);const num=ix?ix.count:a.count;for(let i=0;i<num;i++){const j=ix?ix.getX(i):i;v.fromBufferAttribute(a,j).applyMatrix4(m);P.push(v.x,v.y,v.z);if(b)v.fromBufferAttribute(b,j).applyMatrix3(n).normalize();else v.set(0,1,0);N.push(v.x*127,v.y*127,v.z*127);K.push(...[c.r*(vc?vc.getX(j):1),c.g*(vc?vc.getY(j):1),c.b*(vc?vc.getZ(j):1)].map(x=>Math.min(255,x*255)));}});
        if(P.length){const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.BufferAttribute(new Float32Array(P),3));geo.setAttribute("normal",new THREE.BufferAttribute(new Int8Array(N),3,true));geo.setAttribute("color",new THREE.BufferAttribute(new Uint8Array(K),3,true));geo._shared=true;geo.computeBoundingSphere();G={id,geo,k:C.weaponHeldScale&&C.weaponHeldScale(id)||k,ud:p.userData};}
      }
    }
    GUN.set(id,G);return G;
  }
  const calm=p=>p.armed&&!p.dead&&!p._gunHidden&&!p.inCar&&!(p._weaponProp&&p._weaponProp.visible)&&!(p.char&&p.char.sitting);
  /* THE BACK. Where character.js charMounts would hang the player's: it finds that by a search over his body, his hip's holster
     with it, seven milliseconds a person here and thirty on a phone. For a man and a woman it comes to these. */
  const BACK={m:[1.6913,-.1583,.35465,.61174,-.35465,.61174,2.184],f:[1.6241,-.1522,.4082,.64114,-.29824,.57738,2.076]};
  function mount(ch){
    if(ch._slingAt&&ch._slingAt.parent===ch.body)return ch._slingAt;const f=ch.profile,b=BACK[ch.look&&ch.look.build==="f"?"f":"m"],s=f&&f.torsoH?(f.legUp+f.legLo+f.torsoH)/b[6]:1,o=new THREE.Group();
    o.name="sling";o.userData.isMount=true;o.position.set(0,b[0]*s,b[1]*s);o.quaternion.set(b[2],b[3],b[4],b[5]);ch.body.add(o);return ch._slingAt=o;
  }
  // where it lies on this back. (character.js charMountSeat searches the body's surface for it, twenty milliseconds a gun and a build.
  // This is what that search comes to for a man and a woman; a coat and a vest stand off a little more)
  function seat(q,G,ch){
    G.geo.boundingBox||G.geo.computeBoundingBox();const b=G.geo.boundingBox,k=G.k,f=ch.look&&ch.look.build==="f";let off=f?.056:.014;
    if(ch._jacketMesh&&ch._jacketMesh.visible)off+=.014;const L=ch.body&&ch.body.children||[];for(let i=0;i<L.length;i++){const u=L[i].visible&&L[i].userData;if(u&&/^vest/.test(u.armorKind||"")){off+=.045;break;}}
    q.position.set((b.max.x-b.min.x)/2*k+off,-(b.min.y+b.max.y)/2*k,-(b.min.z*.35+b.max.z*.65)*k);
  }
  function hang(p){
    const ch=p.char,G=gun(p.weapon||p._beltGun||"");if(!G||!ch||!ch.body)return;const back=mount(ch);
    let q=p._slung;
    if(!q||q.userData.gun!==G.id){if(q&&q.parent)q.parent.remove(q);if(!mat){mat=new THREE.MeshLambertMaterial({vertexColors:true,name:"slung-guns"});mat._shared=true;}q=p._slung=new THREE.Mesh(G.geo,mat);q.name="slung gun";q.scale.setScalar(G.k);q.castShadow=false;q.userData.gun=G.id;if(G.ud&&G.ud.anchors)q.userData.anchors=G.ud.anchors;}
    if(q.parent!==back){back.add(q);seat(q,G,ch);}
    q.visible=true;if(ON.indexOf(p)<0)ON.push(p);
  }
  // after the guns of the frame are up or down (actorweapons.js), before the bodies are drawn (96)
  C.onAlways(95.7,dt=>{
    if(g.mode!=="city")return;
    for(let i=ON.length-1;i>=0;i--){const p=ON[i],q=p._slung;if(q&&calm(p)&&p.char&&q.parent){if(!q.visible)q.visible=true;continue;}if(q)q.visible=false;ON.splice(i,1);}
    if((t-=dt)>0)return;t=.3;
    for(const L of [C.cityPeds,C.cityCops])if(L)for(let i=0;i<L.length;i++){const p=L[i];if(p&&p.armed&&p.char&&p.group&&p.group.visible!==false&&!(p._slung&&p._slung.visible&&ON.indexOf(p)>=0)&&calm(p))hang(p);}
  });
  C.slungGuns=()=>ON.length;
})();
