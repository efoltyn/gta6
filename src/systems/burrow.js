/* A TUNNEL SOMEBODY HAS DUG: in at one place, under something, out at another.

   systems/solidground.js takes the earth away (one "tube" carving with a sloping floor), core/groundmask.js opens the ground at the
   two mouths, and this file is what one sees of it: the walls of it, raw earth that gets darker the deeper it goes, a frame of rough
   timber every metre and a half, the trodden rim and the heap of what came out. It is as long as it has been dug, so whoever digs goes
   in after his own spade.

     CBZ.burrow(o) -> b      o: ax, az, bx, bz (the two mouths), deep (its floor below the lower of them), under (the length in the
                             middle that is level), w (half its width, .95), h (2.0), done 0..1, ground(x, z), lamp
       b.dig(m)              m metres further; -> done
       b.set(done)           b.face() -> { x, y, z } where it ends today      b.close() it is filled in
     CBZ.burrows             all of them
   LOAD: after systems/solidground.js, core/groundmask.js, systems/physics.js                                                        */
(function(){
  "use strict";
  const C=window.CBZ,THREE=window.THREE;if(!C||!THREE||C.burrow)return;
  const {max,min,abs,hypot,sin,cos,PI,floor,sqrt,atan2}=Math,ALL=C.burrows=[],H=(a,b,s)=>C.hash01?C.hash01(a,b,s):.5;
  let EARTH=null,WOOD=null;
  // the earth itself: crumbs, roots' ends, small stones, damp patches
  function soil(){const S=256,c=document.createElement("canvas");c.width=c.height=S;const x=c.getContext("2d");x.fillStyle="#a89478";x.fillRect(0,0,S,S);const q=(n,k)=>H(n,k,0x6d1),dot=(u,v,a,b,col)=>{x.fillStyle=col;for(const i of [-S,0,S])for(const j of [-S,0,S]){if(u+i<-a||u+i>S+a||v+j<-b||v+j>S+b)continue;x.beginPath();x.ellipse(u+i,v+j,a,b,q(u|0,v|0)*3,0,PI*2);x.fill();}};
    for(let n=0;n<60;n++)dot(q(n,1)*S,q(n,2)*S,10+q(n,3)*30,8+q(n,4)*20,q(n,5)<.55?"rgba(60,42,26,.13)":"rgba(214,196,164,.10)");for(let n=0;n<2600;n++){const v=q(n,6);dot(q(n,7)*S,q(n,8)*S,.7+q(n,9)*2.6,.6+q(n,10)*1.9,v<.6?"rgba(52,36,22,"+(.16+.3*q(n,11))+")":"rgba(226,208,176,"+(.10+.24*q(n,11))+")");}
    for(let n=0;n<46;n++){const u=q(n,12)*S,v=q(n,13)*S,a=2+q(n,14)*4.5;dot(u+1,v+1.6,a*1.05,a*.8,"rgba(34,24,16,.55)");dot(u,v,a,a*.72,"rgb("+[150,142,130].map(t=>t*(.8+.45*q(n,15))|0)+")");}
    const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.name="dug earth";return t;}
  // a sawn board: long lines that bend round two knots, the saw's marks across
  function grain(){const S=256,c=document.createElement("canvas");c.width=c.height=S;const x=c.getContext("2d");x.fillStyle="#97774f";x.fillRect(0,0,S,S);const K=[[70,90],[190,180]];
    for(let l=0;l<54;l++){const y0=l*S/54+H(l,1,0xa1)*4;x.strokeStyle="rgba("+(H(l,2,0xa1)<.65?"52,34,18,":"214,182,132,")+(.12+H(l,3,0xa1)*.3)+")";x.lineWidth=.6+H(l,4,0xa1)*1.8;x.beginPath();for(let u=0;u<=S;u+=8){let y=y0+sin(u*.025+l*.3)*2;for(const k of K){const d=hypot(u-k[0],(y0-k[1])*1.6);y+=(y0<k[1]?-1:1)*13*Math.exp(-d*d/700);}u?x.lineTo(u,y):x.moveTo(u,y);}x.stroke();}
    for(const k of K){x.fillStyle="rgba(44,27,14,.75)";x.beginPath();x.ellipse(k[0],k[1],8,4.5,0,0,7);x.fill();}for(let l=0;l<30;l++){x.fillStyle="rgba(30,20,10,.07)";x.fillRect(l*8.6,0,2,S);}
    const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t;}
  const mats=()=>{if(EARTH)return;EARTH=new THREE.MeshLambertMaterial({map:soil(),vertexColors:true,side:THREE.DoubleSide,name:"dug earth"});WOOD=new THREE.MeshLambertMaterial({map:grain(),color:0xb9a184,name:"pit props"});if(C.groundMaskExempt){C.groundMaskExempt(EARTH);C.groundMaskExempt(WOOD);}};
  C.burrowSoil=soil;
  C.inBurrow=()=>{const p=C.player&&C.player.pos,B=C.burrows;if(!p||!B)return false;for(const b of B)if(b.inside&&b.inside(p.x,p.y+1.1,p.z))return true;return false;};
  C.burrow=function(o){
    if(!C.addCarving)return null;mats();
    const G=o.ground||C.groundBaseAt,L=hypot(o.bx-o.ax,o.bz-o.az),dx=(o.bx-o.ax)/L,dz=(o.bz-o.az)/L,w=o.w||.95,h=o.h||2.0,ga=G(o.ax,o.az),gb=G(o.bx,o.bz),low=min(ga,gb,o.low==null?1e9:o.low)-(o.deep||3.5),mid=o.under==null?3:o.under,ra=(L-mid)/2,R=w;
    const at=(s,d)=>[o.ax+dx*s-dz*(d||0),o.az+dz*s+dx*(d||0)],top=s=>{const q=at(s);return G(q[0],q[1]);};
    const deepAt=s=>s<=0?ga:s>=L?gb:s<ra?ga+(low-ga)*(s/ra):s>L-ra?gb+(low-gb)*((L-s)/ra):low;
    const b={L,len:0,grp:null,cols:[],carve:null,done:0,o};
    const wild=(s,k,n)=>1+.16*(H(floor(s*2.1)+k*13.7+o.ax,k*3.1+o.az,n||0x6e1)-.5);
    function drop(){if(b.carve)C.removeCarving(b.carve);b.carve=null;if(b.cols.length&&C.colliders){const q=new Set(b.cols);for(let k=C.colliders.length-1;k>=0;k--)if(q.has(C.colliders[k]))C.colliders.splice(k,1);b.cols=[];C.markCollidersDirty?.();}if(b.grp){b.grp.removeFromParent();b.grp.traverse(m=>m.geometry&&m.geometry.dispose());b.grp=null;}}
    // where the roof of it comes out of the ground: the mouth, from s0 to s1
    function mouth(end){let s0=null,s1=null;for(let s=end?L-ra:0;s<=(end?L:min(ra,b.len));s+=.1){const f=deepAt(s),t=top(s);if(f<t+.01&&f+h>t-.02){if(s0==null)s0=s;s1=s;}}return s0==null?null:[s0,s1];}
    function build(){
      drop();const E=b.len,open=E>=L-.01;if(E<.3){b.holes=null;return;}
      const end=open?L:E;
      b.carve=C.addCarving({kind:"box",cx:o.ax+dx*end/2,cz:o.az+dz*end/2,hw:R,hd:end/2,yaw:-atan2(dx,dz),y0:low,y1:1e3,open:true,dry:true,owner:"burrow",mode:C.game?C.game.mode:null});
      // (a box as wide as it is, its floor sloping, its top the vault: the same record as every hole in this world, with a floor and a roof of its own)
      b.carve.floorFn=(x,z)=>{const s=(x-o.ax)*dx+(z-o.az)*dz;return deepAt(max(0,min(end,s)));};b.carve.roofFn=(x,z)=>{const s=(x-o.ax)*dx+(z-o.az)*dz;return deepAt(max(0,min(end,s)))+h;};
      // its sides are solid, each piece as high as it is there
      const yaw=atan2(dx,dz),put=(s,d,hw,hd,y0,y1)=>{const q=at(s,d),c=C.orientedCollider(q[0],q[1],hw,hd,yaw,y0,y1);c.noCam=true;c.noBreach=true;C.colliders.push(c);b.cols.push(c);};
      for(let s=0;s<end;s+=.8){const m=min(end,s+.8),f=min(deepAt(s),deepAt(m)),t=min(top(s),top(m));if(t-f>.35)for(const d of [-1,1])put((s+m)/2,d*(R+.3),.3,(m-s)/2+.05,f-.6,min(t-.3,f+h+.4));}
      if(!open)put(E+.3,0,R,.3,deepAt(E)-.6,deepAt(E)+h);C.markCollidersDirty?.();
      // ---- what one sees
      const P=[],K=[],col=new THREE.Color(),K2=new THREE.Color(.54,.45,.34),N=12,shade=(x,y,z,t)=>{const d=max(0,t-y),v=H(floor(x*2.3),floor(z*2.3)+floor(y*3.1),0x6e2),q=max(.16,1-d*.27);col.setRGB(.43,.35,.26).lerp(K2,v*.6).multiplyScalar(q*(.8+.4*v));return[col.r,col.g,col.b];};
      const ring=s=>{const f=deepAt(s),t=top(s),r=[];for(let k=0;k<=N;k++){const a=PI*1.16*(k/N)-PI*.08,u=cos(a)*R*1.05*wild(s,k),v=k===0||k===N?-.06:sin(a)*h*wild(s,k,0x6e3)*(.96+.04*sin(a));const q=at(s,u);r.push([q[0],f+max(-.06,v),q[1],t]);}return r;};
      const tri=(a,b,c)=>{for(const q of [a,b,c]){P.push(q[0],q[1],q[2]);K.push(...shade(q[0],q[1],q[2],q[3]));}},quad=(a,b,c,d)=>{const t=q=>q[1]>q[3]+.03;if(t(a)&&t(b)&&t(c)&&t(d))return;const z=q=>t(q)?[q[0],q[3]+.03,q[2],q[3]]:q;a=z(a);b=z(b);c=z(c);d=z(d);tri(a,b,c);tri(a,c,d);};
      const n=max(2,Math.ceil((end+.12)/.42)),s0=-.12,s1=open?end+.12:end,S=[];for(let i=0;i<=n;i++)S.push(ring(s0+(s1-s0)*i/n));
      for(let i=0;i<n;i++){for(let k=0;k<N;k++)quad(S[i][k],S[i+1][k],S[i+1][k+1],S[i][k+1]);                    // the vault, and the floor under it, trodden hollow
        const A=S[i],B=S[i+1];for(let k=0;k<4;k++){const f=(Q,u)=>{const a=Q[0],c=Q[N],v=u/4;return[a[0]+(c[0]-a[0])*v,a[1]+(c[1]-a[1])*v-.07*sin(v*PI),a[2]+(c[2]-a[2])*v,a[3]];};quad(f(A,k),f(A,k+1),f(B,k+1),f(B,k));}}
      if(!open){const Z=S[n],m=[0,0,0,Z[0][3]];for(const q of Z){m[0]+=q[0]/Z.length;m[1]+=q[1]/Z.length;m[2]+=q[2]/Z.length;}m[0]+=dx*.18;m[2]+=dz*.18;const u=q=>{q[1]=min(q[1],q[3]+.03);return q;};u(m);for(const q of Z)u(q);for(let k=0;k<N;k++)tri(Z[k],Z[k+1],m);tri(Z[N],Z[0],m);}
      // the rim of a mouth, and what came out of it beside it
      b.holes=[];for(const e of open?[0,1]:[0]){const m=mouth(e);if(!m)continue;const c=(m[0]+m[1])/2,hl=(m[1]-m[0])/2,r=max(R,hl)+.12,q=at(c),y=top(c);b.holes.push({x:q[0],z:q[1],r,y});const gr=.3+.7*min(1,E/4);
        const M=30,I=[],E2=[],O=[],T=[];for(let k=0;k<=M;k++){const a=k%M/M*PI*2,j=H(k%M*7.1+o.ax+e*50,o.az,0x6e4),ia=hl*.97,ib=R*.98,out=1.12+(.16+.5*j)*gr,p=(u,v,l)=>{const g=at(c+u,v),t=G(g[0],g[1]);return[g[0],t+l,g[1],t+.4];};I.push(p(cos(a)*ia*.93,sin(a)*ib*.93,-.42));const w=max(0,(e?1:-1)*cos(a)),lo=1-w*w*(3-2*w)*.95;E2.push(p(cos(a)*(ia+.10),sin(a)*(ib+.08),(-.02+.06*j*gr)*lo));T.push(p(cos(a)*(r*.5+ia*.62+.16),sin(a)*(r*.5+ib*.62+.16),(.10+.17*j)*lo*gr+.012));O.push(p(cos(a)*r*out,sin(a)*r*out,-.05));}
        for(let k=0;k<M;k++){quad2(I[k],I[k+1],E2[k+1],E2[k]);quad2(E2[k],E2[k+1],T[k+1],T[k]);quad2(T[k],T[k+1],O[k+1],O[k]);}
        if(!e||open){const big=e?.45:min(1,.25+end/L*.8);heap(c-(e?-1:1)*0,e,big);}}
      function quad2(a,b,c,d){tri(a,b,c);tri(a,c,d);}
      function heap(c,e,k){const q=at(c+(e?.6:-.6),(R+1.9)*(e?-1:1)),r=1.7*sqrt(k),t=G(q[0],q[1]),M=26,hh=1.0*k,V=[[],[],[],[]];for(let i=0;i<=M;i++){const a=i%M/M*PI*2;for(const [n,f,y] of [[0,1.2,-.08],[1,.84,.24],[2,.52,.68],[3,.22,.94]]){const j=.55*H(i%M*3.3+q[0],n*2.7+q[1],0x6e5)+.45*(.5+.5*sin(a*3+n+q[0]));const x=q[0]+cos(a)*r*f*(.8+.4*j),z=q[1]+sin(a)*r*f*(.8+.4*j);V[n].push([x,(n?t:G(x,z))+hh*y*(.85+.3*j),z,t+1.1]);}}
        const p=[q[0],t+hh,q[1],t+1.1];for(let i=0;i<M;i++){quad2(V[0][i],V[0][i+1],V[1][i+1],V[1][i]);quad2(V[1][i],V[1][i+1],V[2][i+1],V[2][i]);quad2(V[2][i],V[2][i+1],V[3][i+1],V[3][i]);tri(V[3][i],V[3][i+1],p);}}
      const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(P,3));g.setAttribute("color",new THREE.Float32BufferAttribute(K,3));const U=[];for(let i=0;i<P.length;i+=9){const ux=P[i+3]-P[i],uy=P[i+4]-P[i+1],uz=P[i+5]-P[i+2],vx=P[i+6]-P[i],vy=P[i+7]-P[i+1],vz=P[i+8]-P[i+2],nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,flat=abs(ny)>.6*hypot(nx,nz);for(let k=0;k<9;k+=3){const x=P[i+k],y=P[i+k+1],z=P[i+k+2];U.push(flat?(x*dx+z*dz)/1.7:abs(nx*dx+nz*dz)>abs(nz*dx-nx*dz)?(z*dx-x*dz)/1.7:(x*dx+z*dz)/1.7,flat?(z*dx-x*dz)/1.7:y/1.7);}}
      g.setAttribute("uv",new THREE.Float32BufferAttribute(U,2));g.computeVertexNormals();{const A=g.attributes.normal,Q=new Map(),id=i=>(P[i*3]*50|0)+","+(P[i*3+1]*50|0)+","+(P[i*3+2]*50|0);for(let i=0;i<A.count;i++){const k=id(i),v=Q.get(k)||[0,0,0];v[0]+=A.getX(i);v[1]+=A.getY(i);v[2]+=A.getZ(i);Q.set(k,v);}for(let i=0;i<A.count;i++){const v=Q.get(id(i)),l=hypot(v[0],v[1],v[2]);if(l>.3)A.setXYZ(i,v[0]/l,v[1]/l,v[2]/l);}}
      const m=new THREE.Mesh(g,EARTH);m.name="dug earth";m.receiveShadow=true;
      const grp=b.grp=new THREE.Group();grp.name="burrow";grp.userData.dynamic=true;grp.add(m);
      // timber: two posts and a beam wherever there is earth overhead
      const W=[],box=(s,d,y,sx,sy,sz,rot)=>{const q=at(s,d),g=new THREE.BoxGeometry(sx,sy,sz);if(rot)g.rotateZ(rot);g.rotateY(atan2(dx,dz));g.translate(q[0],y,q[1]);W.push(g);};
      for(let s=.9;s<end-.4;s+=1.5){const f=deepAt(s),t=top(s);if(f+h>t-.15)continue;const j=(H(s*9,o.ax,0x6e6)-.5)*.08;for(const d of [-1,1])box(s,d*(R-.1),f+h*.44,.12,h*.92,.13,j*d);box(s,0,f+h*.89,R*2-.05,.13,.15,j);}
      for(const q of W){const m=new THREE.Mesh(q,WOOD);m.name="pit prop";grp.add(m);}
      (C.city&&C.city.arena&&C.city.arena.root||C.scene).add(grp);grp.updateMatrixWorld(true);
    }
    b.set=v=>{b.done=max(0,min(1,v));b.len=b.done*L;build();return b.done;};b.dig=m=>b.set((b.len+m)/L);
    b.face=()=>{const s=b.len,q=at(s);return{x:q[0],y:deepAt(s),z:q[1]};};b.at=at;b.floor=deepAt;
    b.inside=(x,y,z)=>{const s=(x-o.ax)*dx+(z-o.az)*dz,d=(z-o.az)*dx-(x-o.ax)*dz;return s>0&&s<b.len&&abs(d)<R&&y<top(s)-.6;};
    b.close=()=>{drop();const i=ALL.indexOf(b);if(i>=0)ALL.splice(i,1);};
    ALL.push(b);b.set(o.done==null?1:o.done);return b;
  };
  if(C.groundMaskProvide)C.groundMaskProvide(()=>{const L=[];for(const b of ALL)if(b.holes)for(const h of b.holes)L.push(h);return L;});
})();
