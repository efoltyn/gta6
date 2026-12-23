/* The light on Vane Rock. It burns from dusk to dawn as long as somebody lives in the house; when she is dead it is dark.

     near       two shafts of haze going round, hardly there from the side; a pale patch runs over water and rock
     far off    a point on the horizon that flares when the beam comes over you, every seven seconds, from the cliff
                road, from the isles, from a boat; from Westhaven, where the hill is before it, a glow over the crest

     P.lit()            does it burn
     F.vaneFlare(a, b)  how bright the lamp is seen, from the angle between beam and eye     */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||!F.vane)return;
  const P=F.vane,D=P.D,g=C.game||{},TURN=.45;let S=null;
  P.lit=()=>!D.gone;

  // ---- what one sees
  F.vaneFlare=c=>{const q=Math.max(0,Math.abs(c));return .16+1.5*Math.pow(q,220)+.34*Math.pow(q,26);};
  F.vaneShaft=c=>.055+.5*Math.pow(Math.max(0,c),7);
  let B=null;
  function lamp(){
    const T=window.THREE;if(!T||B)return;const t=S.tower,G=new T.Group(),mat=(o)=>new T.MeshBasicMaterial(Object.assign({color:0xffffff,transparent:true,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide},o));
    // a shaft: one soft ribbon that turns about its own length to the eye. Brightest at the lens, gone by four hundred metres,
    // nothing at its edges. In clear air one hardly sees it from the side (the tick below gives it its strength by the angle)
    const RIB=9,LEN=400,shaft=(()=>{const n=16,pos=[],col=[],idx=[];for(let j=0;j<=n;j++){const u=j/n,z=1+LEN*Math.pow(u,1.8),w=.55+z*.032,f=Math.exp(-z/85)*(1-u*u);for(let i=0;i<=RIB;i++){const x=i/RIB*2-1,e=f*Math.pow(1-x*x,2.2);pos.push(x*w,0,z);col.push(e,e*.95,e*.82);if(i<RIB&&j<n){const q=j*(RIB+1)+i;idx.push(q,q+RIB+1,q+1,q+1,q+RIB+1,q+RIB+2);}}}const h=new T.BufferGeometry();h.setAttribute("position",new T.Float32BufferAttribute(pos,3));h.setAttribute("color",new T.Float32BufferAttribute(col,3));h.setIndex(idx);return h;})();
    const turn=new T.Group();turn.position.set(t.x,t.y,t.z);const arms=[0,Math.PI].map(s=>{const m=mat({vertexColors:true}),hold=new T.Group(),q=new T.Mesh(shaft,m);hold.rotation.y=s;hold.add(q);q.frustumCulled=false;q.renderOrder=6;turn.add(hold);return{s,m,q};});
    // where it runs over the water: a long soft blade, from the rocks out
    const blade=(()=>{const pos=[],col=[],idx=[],n=10,m=6;for(let j=0;j<=n;j++){const u=j/n,z=22+330*Math.pow(u,1.4),w=3+z*.05,f=.085*Math.pow(1-u,1.4)*Math.min(1,u*5);for(let i=0;i<=m;i++){const x=(i/m*2-1),e=f*Math.pow(1-x*x,2);pos.push(x*w,0,z);col.push(e,e*.94,e*.8);if(i<m&&j<n){const q=j*(m+1)+i;idx.push(q,q+m+1,q+1,q+1,q+m+1,q+m+2);}}}const h=new T.BufferGeometry();h.setAttribute("position",new T.Float32BufferAttribute(pos,3));h.setAttribute("color",new T.Float32BufferAttribute(col,3));h.setIndex(idx);return h;})(),sea=new T.Group();sea.position.set(t.x,.16,t.z);const m2=mat({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4});for(const s of [0,Math.PI]){const q=new T.Mesh(blade,m2);q.rotation.y=s;q.frustumCulled=false;q.renderOrder=5;sea.add(q);}
    // the point: a soft disc that turns to the eye
    const N=64,px=new Uint8Array(N*N*4);for(let y=0;y<N;y++)for(let x=0;x<N;x++){const d=Math.hypot(x-N/2+.5,y-N/2+.5)/(N/2),q=Math.max(0,1-d),v=Math.min(1,Math.pow(q,5)*2.4+Math.pow(q,1.8)*.22),k=(y*N+x)*4;px[k]=255*v;px[k+1]=246*v;px[k+2]=218*v;px[k+3]=255;}
    const tx=new T.DataTexture(px,N,N,T.RGBAFormat);tx.magFilter=tx.minFilter=T.LinearFilter;tx.needsUpdate=true;const m3=mat({map:tx}),dot=new T.Mesh(new T.PlaneGeometry(1,1),m3);dot.position.set(t.x,t.y,t.z);dot.frustumCulled=false;dot.renderOrder=7;
    // the loom: from Westhaven the lamp itself is behind the hill, and what one sees is its glow over the crest, coming and going
    const m4=mat({map:tx}),loom=new T.Mesh(new T.PlaneGeometry(1,1),m4);loom.position.set(t.x,t.y+14,t.z);loom.frustumCulled=false;loom.renderOrder=4;loom.scale.set(230,170,1);
    const core=new T.Mesh(new T.CylinderGeometry(.34,.34,1.1,12),new T.MeshBasicMaterial({color:0xfff2cf,fog:false}));core.position.set(t.x,t.y-.1,t.z);
    G.add(turn,sea,loom,dot,core);G.name="the Vane light";G.userData.dynamic=true;G.traverse(o=>{o.matrixAutoUpdate=true;o.userData.dynamic=true;});G.visible=false;S.A.root.add(G);B={G,turn,arms,sea,dot,loom,core,m2,m3,m4,a:0};S.light=B;
  }
  let t2=0;
  if(C.onUpdate)C.onUpdate(41.96,dt=>{
    if(g.mode&&g.mode!=="city"||!C.player)return;const p=C.player.pos;if((t2-=dt||0)<=0){t2=.5;S=P.life&&P.life.S;if(!B&&S&&S.tower)lamp();}if(!B)return;
    const n=C.nightAmount||0,on=P.lit()?Math.max(0,Math.min(1,(n-.12)/.3)):0,d=Math.hypot(p.x-S.tower.x,p.z-S.tower.z);
    const vis=on>.004&&d<5200;if(B.G.visible!==vis)B.G.visible=vis;if(!vis)return;
    B.a=(B.a+dt*TURN)%6.28318;B.turn.rotation.y=B.sea.rotation.y=B.a;const e=C.camera&&C.camera.position||p,x=e.x-S.tower.x,z=e.z-S.tower.z,y=e.y-S.tower.y,l=Math.hypot(x,y,z)||1,c=(Math.sin(B.a)*x+Math.cos(B.a)*z)/l,fl=F.vaneFlare(c);
    // each shaft: turned to the eye, and as strong as it points towards it (light is thrown forward by the haze, hardly sideways)
    for(const r of B.arms){const a=B.a+r.s,ex=x*Math.cos(a)-z*Math.sin(a),h=Math.hypot(ex,y);r.q.rotation.z=h>.01?Math.atan2(y,ex)+Math.PI/2:0;r.m.color.setScalar(on*F.vaneShaft((Math.sin(a)*x+Math.cos(a)*z)/l));}
    B.m2.color.setScalar(on);B.sea.visible=l<1500;B.m3.color.setScalar(Math.min(1.6,fl)*on);const s=(2.6+l*.011)*(1+1.9*Math.min(1,fl));B.dot.scale.set(s,s,1);if(C.camera){B.dot.quaternion.copy(C.camera.quaternion);B.loom.quaternion.copy(C.camera.quaternion);}
    const q=Math.max(0,Math.min(1,(l-420)/700));B.loom.visible=q>0;B.m4.color.setScalar(on*q*(.03+.17*Math.min(1,fl)));
  });
})(window.CBZ);
