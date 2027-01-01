/* city/drumfire.js: ONE FIRE. A drum somebody warms his hands at, a mill's burner, a flare over an oil field. It was
   Frontier's alone (frontier/street.js); the drum before the tents at Fort Brandt burns with it too.
     CBZ.drumFire = { at(root, x, y, z, size) -> mesh   in the root's own metres; size 1 a drum's, 6 a mill's
                      pixels() }                        the eight moments, for whoever draws them himself            */
(function(C){
  "use strict";
  const THREE=window.THREE;if(!C||!THREE)return;const H=(x,z,s)=>C.hash01?C.hash01(x,z,s):.5;
  /* A FIRE'S FLAMES: tongues that sway, tear off and thin out to nothing, eight
     moments of them worked out once (no picture file, no canvas), on three upright
     planes through one another: one draw a fire. (They were three cones, and by night
     a gold pyramid stood on every drum.) `size` 1: a drum's; 6: the mill's burner.  */
  const FW=48,FH=72,FN=8;
  const pixels=()=>{
    const D=new Uint8Array(FW*FN*FH*4),T=Math.PI*2,sm=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x);};
    // (everything turns a whole number of times over the eight, so that the last runs into the first)
    const n=(x,y,t)=>.5+.22*Math.sin(x*7+3*y-T*t*2+1.3*Math.sin(y*5+T*t))+.16*Math.sin(x*13-y*9+T*t*3+2)+.12*Math.sin(x*23+y*17-T*t*4+.7);
    for(let f=0;f<FN;f++)for(let y=0;y<FH;y++)for(let x=0;x<FW;x++){
      const t=f/FN,u=(x+.5)/FW*2-1,v=(y+.5)/FH;let I=0;
      for(const [c,w,h,ph] of [[0,.50,.97,0],[-.34,.34,.62,.35],[.36,.32,.70,.7],[.08,.26,.80,.5]]){                 // one tall tongue, two at its sides, one in front
        const q=v/h,top=1-q;if(top<=0)continue;const sway=c*(1-.55*q)+.16*q*Math.sin(T*(t+ph)+q*3.2)+.07*q*q*Math.sin(T*(2*t+ph)+q*8),W=w*Math.pow(top,.62)*(.62+.38*Math.sin(Math.min(1,q*2.6+.25)*Math.PI*.5+.2)),d=Math.abs(u-sway)/Math.max(.02,W);
        I=Math.max(I,(1-d*d)*sm(0,.34,top)+(n(u,v*1.3-.0,t+ph)-.5)*(.35+.9*q)*(1-Math.min(1,d*.6)));
      }
      I*=sm(0,.06,v+.03);const a=sm(.06,.42,I)*(1-.35*v),k=(y*FW*FN+f*FW+x)*4,hot=sm(.42,1.02,I*(1.16-.95*v)),mid=sm(.05,.6,I);
      D[k]=Math.round(214+41*mid);D[k+1]=Math.round(50+84*mid+104*hot);D[k+2]=Math.round(12+16*mid+138*hot);D[k+3]=Math.round(255*Math.max(0,Math.min(1,a*.94)));
    }
    return{data:D,w:FW*FN,h:FH,frames:FN};
  };
  const FIRES=[],W=new THREE.Vector3();let clock=0,gone=3,LOOKS=null,flameGeo=null;
  function looks(){
    if(LOOKS)return LOOKS;const q=pixels();LOOKS=[0,3,5].map(ph=>{const t=new THREE.DataTexture(q.data,q.w,q.h,THREE.RGBAFormat);if(THREE.SRGBColorSpace)t.colorSpace=THREE.SRGBColorSpace;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearFilter;t.repeat.set(1/FN,1);t.needsUpdate=true;const m=new THREE.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,side:THREE.DoubleSide,name:"flames"});m._shared=true;return{t,m,ph};});
    const P=[],U=[],I=[];for(let k=0;k<3;k++){const a=k*Math.PI/3,c=Math.cos(a)*.5,s=Math.sin(a)*.5,o=k*4,e=.5/FW/FN;P.push(-c,0,-s,c,0,s,c,1,s,-c,1,-s);U.push(.02,.01,.98,.01,.98,.99,.02,.99);I.push(o,o+1,o+2,o,o+2,o+3);}
    flameGeo=new THREE.BufferGeometry();flameGeo.setAttribute("position",new THREE.Float32BufferAttribute(P,3));flameGeo.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));flameGeo.setIndex(I);flameGeo.computeVertexNormals();flameGeo._shared=true;return LOOKS;
  }
  const at=(root,x,y,z,size)=>{
    const L=looks(),k=size||1,q=L[Math.floor(H(x,z,0xf1a)*L.length)%L.length],f=new THREE.Mesh(flameGeo,q.m);f.position.set(x,y,z);f.scale.set(.66*k,.86*k,.66*k);f.rotation.y=H(x,z,0xf1b)*3;f.name="street fire";f.castShadow=false;f.userData.dynamic=true;f._k=k;root.add(f);FIRES.push(f);return f;
  };
  // (the streamer has put it away with its ground, and brings it back with it: it stood still from then on)
  const waits=f=>{const j=C.streamOwnerOf&&C.streamOwnerOf(f);return!!j&&j.state==="parked"&&!!C.streamJobs&&C.streamJobs.indexOf(j)>=0;};
  C.onUpdate&&C.onUpdate(41.9,dt=>{
    const p=C.player&&C.player.pos;if(!p||!FIRES.length||C.game.mode!=="city")return;clock+=dt;
    // (a fire goes with the ground it stood on)
    if((gone-=dt)<=0){gone=3;for(let i=FIRES.length-1;i>=0;i--){let q=FIRES[i];while(q.parent)q=q.parent;if((q===FIRES[i]||C.scene&&q!==C.scene)&&!waits(FIRES[i]))FIRES.splice(i,1);}}
    for(const q of LOOKS)q.t.offset.x=(Math.floor(clock*11+q.ph)%FN)/FN;
    for(const f of FIRES)if((f.getWorldPosition(W),Math.abs(p.x-W.x)+Math.abs(p.z-W.z)<90+60*f._k)){const k=f._k;f.scale.y=k*(.86+.10*Math.sin(clock*7.3+f.position.x)+.06*Math.sin(clock*13.1));f.rotation.y+=dt*.25;}
  });
  // (its look, linked before the first one is walked up to)
  (C.warmSets||(C.warmSets=[])).push({id:"drum-fire",order:75,upload:false,ready:()=>!!(C.game&&C.game.mode==="city"),make:()=>{const L=looks();return[new THREE.Mesh(flameGeo,L[0].m)];}});
  C.drumFire={at,pixels};
})(window.CBZ);
