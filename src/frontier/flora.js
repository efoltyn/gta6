/* WHAT A TREE LOOKS LIKE. They were folded paper: ten cones of green triangles on a stick, a ball of facets for a leaf tree.

   Now each kind is PAINTED, once, as bytes: from the side, bough by bough and needle by needle (or limb by limb and leaf by
   leaf), and from above. Three or four cards through the stem carry the side, a few shallow roofs of boughs carry the top, so it
   holds from the road and from a plane, and it costs fewer triangles than the paper did.

     F.flora[kind] = { geo(), map() }   kind: fir | firSnow | oak | oakGold | lime | apple | cypress | juniper
     F.saguaro()                        the cactus of the dry country, a solid
   trees.js plants them (F.grow), keeps the far forms, and lets them fall.                                                     */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||typeof THREE==="undefined")return;
  const phone=C.deviceClass==="phone",W=phone?112:192,H=W*2,{max,min,abs,floor,sin,cos,hypot,sqrt,PI}=Math;
  const seeded=s=>()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;},cl=(v,a,b)=>v<a?a:v>b?b:v;
  // one picture: the side in the lower two thirds, from above in the upper third
  function sheet(base){
    const D=new Uint8Array(W*(H+W)*4);for(let i=0;i<D.length;i+=4){D[i]=base[0]*255;D[i+1]=base[1]*255;D[i+2]=base[2]*255;}                // (what is cut away has a leaf's colour: the small mips take it in)
    const clip=[0,H-1];                                                                                                 // (the two pictures do not run into each other)
    const px=(x,y,c,k)=>{x|=0;y|=0;if(x<0||y<clip[0]||x>=W||y>=clip[1])return;const o=(y*W+x)*4;D[o]=cl(c[0]*k,0,1)*255;D[o+1]=cl(c[1]*k,0,1)*255;D[o+2]=cl(c[2]*k,0,1)*255;D[o+3]=255;};
    const line=(x0,y0,x1,y1,w,c,k,k1)=>{const n=max(1,Math.ceil(hypot(x1-x0,y1-y0)*1.3));for(let i=0;i<=n;i++){const t=i/n,x=x0+(x1-x0)*t,y=y0+(y1-y0)*t,q=k+((k1==null?k:k1)-k)*t;if(w<=1)px(x,y,c,q);else for(let a=-w/2;a<=w/2;a+=.8)for(let b=-w/2;b<=w/2;b+=.8)if(a*a+b*b<=w*w/4)px(x+a,y+b,c,q*(a>0?.9:1.06));}};
    return{D,px,line,top(){clip[0]=H+1;clip[1]=H+W;},tex(name){
      /* (a leaf an inch wide is gone in the third mip, and the tree with it: every mip is made here, and its cover brought back to
         what the first one had) */
      const M=[{data:D,width:W,height:H+W}];let cov=0;for(let i=3;i<D.length;i+=4)if(D[i]>127)cov++;cov/=D.length/4;
      for(let w=W,h=H+W,P=D;w>1||h>1;){const w1=max(1,w>>1),h1=max(1,h>>1),Q=new Uint8Array(w1*h1*4),hist=new Uint32Array(256);
        for(let y=0;y<h1;y++)for(let x=0;x<w1;x++){let r=0,g=0,b=0,a=0,m=0;for(let j=0;j<2;j++)for(let i=0;i<2;i++){const o=(min(h-1,y*2+j)*w+min(w-1,x*2+i))*4,q=P[o+3]+2;r+=P[o]*q;g+=P[o+1]*q;b+=P[o+2]*q;a+=P[o+3];m+=q;}const o=(y*w1+x)*4;Q[o]=r/m;Q[o+1]=g/m;Q[o+2]=b/m;Q[o+3]=a/4;hist[Q[o+3]]++;}
        let need=cov*w1*h1,t=255;while(t>8&&(need-=hist[t])>0)t--;const k=127/max(12,t);M.push({data:Q,width:w1,height:h1});P=Q.slice();for(let i=3;i<Q.length;i+=4)Q[i]=min(255,Q[i]*k);w=w1;h=h1;}
      const t=new THREE.DataTexture(D,W,H+W,THREE.RGBAFormat,THREE.UnsignedByteType);t.mipmaps=M;t.generateMipmaps=false;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.anisotropy=phone?2:4;t.name=name;t.needsUpdate=true;return t;}};
  }
  // ---------------------------------------------------------------- a conifer
  const FIR=[.058,.088,.044],BARK=[.115,.084,.062],SNOW=[.66,.71,.77],SHADE=[.34,.41,.52];
  function firMap(snow){
    const r=seeded(snow?77:31),P=sheet([.050,.075,.036]),X=W/2,U=H/384;
    P.line(X,0,X,H*.97,5.5*U,BARK,.9,.6);for(let i=0;i<90;i++)P.px(X+(r()-.5)*5*U,r()*H*.3,BARK,.55+.7*r());
    /* a bough: out, and down under its own weight, up again at the tip; needles hang from it on both sides. From behind to the
       front: those behind are nearly black */
    const bough=(y,s,L,front)=>{
      const sag=(.16+.14*r())*(1-.55*y),n=max(5,floor(L*W/2.6)),k0=(front?.90:.30)*(.62+.6*r());let px0=X,py0=y*H;const load=snow&&front&&r()<.80,lumps=6+7*r(),lump=r()*6.28,deep=(2.6+3.6*r())*U*(1.15-.4*y);
      for(let i=1;i<=n;i++){const t=i/n,x=X+s*L*t*W,yy=(y-sag*L*(t*1.5-t*t*.75)*.62)*H+(r()-.5)*.6;P.line(px0,py0,x,yy,1,BARK,.6*k0);
        const len=(5.2+5*r())*U*(1.12-.62*t)*(front?1:1.15);
        for(let q=0;q<4;q++){const a=-PI/2+(r()-.5)*1.7+s*.5*(q&1?1:-.4);P.line(x,yy+1.2*U,x+cos(a)*len,yy+sin(a)*len*.85,1,FIR,k0*(.62+.45*t+.35*r()),k0*(.95+.5*t+.3*r()));}
        // (it lies in pads on the bough, thick near the stem and gone from the tip, grey underneath)
        if(load&&t>.10){const h=deep*(1-.62*t)*(.62+.38*sin(t*lumps+lump)+.42*sin(t*lumps*2.7+lump*3))+(r()-.5)*U;if(h>1.1*U){P.line(px0,py0+h*.30,x,yy+h*.30,h,SHADE,.95);P.line(px0,py0+h*.62,x,yy+h*.62,max(1,h*.80),SNOW,.86+.14*r());}}
        px0=x;py0=yy;}};
    const R=y=>.47*Math.pow(1-y,.86)*(y<.13?.72+2*y:1);
    for(const front of [0,1])for(let y=.075;y<.975;y+=(front?.0165:.014)*(1-.35*y)){for(const s of [-1,1])if(r()<.93)bough(y+(r()-.5)*.012,s,R(y)*(.60+.52*r())*(front?1:.92),front);if(front&&r()<.8)bough(y,r()<.5?-1:1,R(y)*(.25+.3*r()),1);}
    for(let i=0;i<14;i++)P.line(X,H*(.955+.003*i),X+(r()-.5)*5*U,H*(.94+.003*i),1,snow&&i%2?SNOW:FIR,1.1);
    // from above: boughs like spokes
    const Y=H+W/2;P.top();for(const front of [0,1])for(let b=0;b<(front?15:17);b++){const a=(b+(front?.5:0)+.5*r())/(front?15:17)*2*PI,L=W*.49*(.74+.27*r()),c=cos(a),s=sin(a),k0=front?1:.5;
      for(let d=2;d<L;d+=1.05*U){const x=X+c*d,y=Y+s*d,len=(3+W*.085*(1-d/L)+2*r())*(front?.9:1.15);for(const q of [-1,1]){const e=a+q*(.85+.3*r());P.line(x,y,x+cos(e)*len,y+sin(e)*len,1,FIR,k0*(.7+.4*r()),k0*(1.05+.45*r()));}if(snow&&front){const h=(4.4-2.8*d/L)*U*(.7+.5*sin(d*.21/U+b*2.1));if(h>1.2&&d>L*.12)P.line(x,y,x+c,y+s,h,SNOW,.84+.14*r());}}}
    return P.tex("frontier "+(snow?"fir in snow":"fir"));
  }
  /* ---------------------------------------------------------------- a leaf tree, in the tree's own measure (it is 1 high).
     o: { c the leaf's colour, w how broad the card is, y rx ry the crown, R a clump of it, n how many, egg: narrower to the top,
          stem how high the first fork is, girth, leaf its size, fruit } */
  function leafMap(seed,o){
    const r=seeded(seed),P=sheet(o.c.map(v=>v*.8)),ax=W/o.w,L0=(o.leaf||1)*.0125*(phone?1.35:1),bark=o.bark||BARK;
    // (a leaf on the picture, u across: the card is stretched, the leaf must not be)
    const put=(cx,cy,sx,sy,a,l,k)=>{const u=cos(a),v=sin(a),w=l*.60,A=Math.ceil(l*sx)+1,B=Math.ceil(l*sy)+1;for(let i=-A;i<=A;i++)for(let j=-B;j<=B;j++){const X=i/sx,Y=j/sy,p=X*u+Y*v,q=-X*v+Y*u;if(p*p/(l*l)+q*q/(w*w)<=1)P.px(cx+i,cy+j,o.c,k*(q>0?1.09:.90));}};
    const clump=(x,y,R,k,n)=>{for(let i=0;i<n;i++){const a=r()*2*PI,q=Math.pow(r(),.6),u=cos(a)*q,v=sin(a)*q,lit=.60+.40*v+.10*u+.36*r();put(W/2+(x+u*R)*ax,(y+v*R)*H,ax,H,r()*PI,L0*(.75+.5*r()),k*lit*1.22);}};
    const S=[];for(let i=0;i<o.n;i++){const a=r()*2*PI,q=sqrt((i+.5)/o.n),v=sin(a)*q;S.push([cos(a)*q*o.rx*(1-(o.egg||0)*max(0,v)),o.y+v*o.ry,o.R*(.75+.5*r())]);}
    for(const [x,y,R] of S)if(r()<.8)clump(x*.90,y,R*1.12,.42,60);                                                                              // (the far side of the crown, in its own shade)
    // the stem forks, and a limb goes to where there are leaves
    const X=v=>W/2+v*ax,st=o.stem||.24,g=(o.girth||.045);P.line(X(0),0,X(.004),st*H,g*ax,bark,.95,.8);P.line(X(0),0,X(0),.02*H,g*1.5*ax,bark,.8,.9);
    for(let k=0;k<(o.fork==null?7:o.fork);k++){const q=S[floor(r()*S.length)],mx=q[0]*.42,my=st+(q[1]-st)*.55;P.line(X(.004),st*H,X(mx),my*H,max(1.4,g*.52*ax),bark,.82,.7);P.line(X(mx),my*H,X(q[0]*.92),q[1]*H,max(1,g*.26*ax),bark,.7,.55);}
    S.sort((a,b)=>a[2]-b[2]);for(const [x,y,R] of S)clump(x,y,R,.80+.26*(y-o.y)/o.ry+.10*r(),70);
    if(o.fruit)for(let i=0;i<30;i++){const q=S[floor(r()*S.length)],c=o.c;o.c=o.fruit;put(X(q[0]+(r()-.5)*o.R*1.6),(q[1]+(r()-.7)*o.R*1.5)*H,ax,H,0,.012,.8+.5*r());o.c=c;}
    // from above
    P.top();const Y=H+W/2,az=W/(o.rx*2.35);for(const k of [.48,1])for(let i=0;i<30;i++){const a=r()*2*PI,q=sqrt(r())*o.rx*.94,R=o.R*1.1;for(let m=0;m<64;m++){const b=r()*2*PI,e=Math.pow(r(),.6)*R,x=cos(a)*q+cos(b)*e,z=sin(a)*q+sin(b)*e;put(W/2+x*az,Y+z*az,az,az,r()*PI,L0*(.8+.5*r()),k*(.80+.42*r())*(1.08-.35*q/o.rx));}}
    return P.tex("frontier tree "+seed);
  }
  /* the cards: `n` upright ones `w` wide, roofs [[y, r, rise]] of the picture from above. Lit as one round thing: a normal leads
     out from the stem, and trees.js (round) turns what is before the stem to the eye */
  function cards(n,w,roofs,o){
    const P=[],U=[],N=[],K=[],I=[],v1=H/(H+W),e=.5/W;const nrm=(x,y,z)=>{const l=hypot(x,y,z)||1;N.push(x/l,y/l,z/l);},mid=o&&o.mid||.5;
    for(let k=0;k<n;k++){const a=k/n*PI+.35,c=cos(a),s=sin(a),b=P.length/3,rows=[0,.5,1];
      for(const t of rows)for(const u of [-1,1]){P.push(c*u*w/2,t,s*u*w/2);U.push(u<0?e:1-e,t*v1*.998);const y=t-mid+.28;nrm(c*u*.80,y*1.15,s*u*.80);const g=.80+.24*t;K.push(g,g,g);}
      for(const j of [0,2])I.push(b+j,b+j+1,b+j+3,b+j,b+j+3,b+j+2);}
    roofs.forEach(([y,r,rise],q)=>{const b=P.length/3,t0=q*.7;P.push(0,y+rise,0);U.push(.5,(H+W/2)/(H+W));nrm(0,1,0);const g0=.84+.22*y;K.push(g0,g0,g0);
      for(let i=0;i<4;i++){const a=t0+i*PI/2,c=cos(a),s=sin(a);P.push(c*r*1.414,y,s*r*1.414);U.push([e,1-e,1-e,e][i],[H+1,H+1,H+W-1,H+W-1][i]/(H+W));nrm(c,.95,s);K.push(g0,g0,g0);}
      for(let i=0;i<4;i++)I.push(b,b+1+(i+1)%4,b+1+i);});
    const g=new THREE.BufferGeometry();for(const [k,A,m] of [["position",P,3],["normal",N,3],["color",K,3],["uv",U,2]])g.setAttribute(k,new THREE.Float32BufferAttribute(A,m));g.setIndex(I);return g;
  }
  const fir=()=>cards(phone?2:3,.47,phone?[[.26,.155,.10],[.55,.095,.10]]:[[.17,.180,.10],[.36,.145,.10],[.55,.100,.10],[.74,.058,.08]],{mid:.4}),
    crown=(w,roofs)=>()=>cards(phone?3:4,w,roofs,{mid:.62});
  const round=(w,roofs,o)=>({geo:crown(w,roofs),map:()=>leafMap(o.seed,Object.assign({w},o))}),OAK={seed:12,c:[.100,.124,.048],n:40,rx:.42,ry:.225,y:.655,R:.125,egg:.35,stem:.20,girth:.052},OAKTOP=[[.62,.42,.22],[.44,.40,.10]];
  const X=F.flora={
    fir:{geo:fir,map:()=>firMap(false)},firSnow:{geo:fir,map:()=>firMap(true)},
    oak:round(1.12,OAKTOP,OAK),
    oakGold:round(1.12,OAKTOP,Object.assign({},OAK,{seed:47,c:[.225,.172,.056],n:34})),          // (dry country's own: straw and rust in it)
    lime:round(.60,[[.62,.23,.26],[.42,.22,.10]],{seed:63,c:[.110,.160,.054],n:34,rx:.20,ry:.285,y:.625,R:.092,egg:.55,stem:.27,girth:.036}),
    apple:round(1,[[.56,.36,.24],[.42,.33,.08]],{seed:9,c:[.112,.152,.060],n:26,rx:.36,ry:.225,y:.635,R:.12,egg:.2,stem:.22,girth:.050,fruit:[.44,.045,.025]}),
    juniper:round(1,[[.44,.38,.32],[.22,.40,.10]],{seed:88,c:[.076,.098,.058],n:42,rx:.36,ry:.37,y:.47,R:.11,egg:.6,stem:.12,girth:.05,fork:4,leaf:.8}),
    cypress:{geo:()=>cards(3,.24,[[.30,.085,.16],[.62,.065,.16]],{mid:.4}),map:()=>leafMap(23,{w:.24,c:[.048,.086,.043],n:54,rx:.072,ry:.45,y:.52,R:.036,egg:.75,stem:.06,girth:.028,fork:0,leaf:.7})}
  };
  // ---------------------------------------------------------------- a saguaro: a ribbed column, two or three arms that turn up
  F.saguaro=()=>{
    const T=[],r=seeded(4),N=8;const tube=(pts,R)=>{let prev=null;pts.forEach((p,k)=>{const end=k===pts.length-1,q=pts[min(k+1,pts.length-1)],o=pts[max(0,k-1)],d=[q[0]-o[0],q[1]-o[1],q[2]-o[2]],l=hypot(...d),t=d.map(v=>v/l),u=abs(t[1])>.8?[1,0,0]:[0,1,0],a=[t[1]*u[2]-t[2]*u[1],t[2]*u[0]-t[0]*u[2],t[0]*u[1]-t[1]*u[0]],al=hypot(...a),A=a.map(v=>v/al),B=[t[1]*A[2]-t[2]*A[1],t[2]*A[0]-t[0]*A[2],t[0]*A[1]-t[1]*A[0]],Rk=R*(end?.35:k===pts.length-2?.86:1);
      const ring=[];for(let i=0;i<N*2;i++){const w=i/(N*2)*2*PI,q2=Rk*(i&1?.80:1.06);ring.push([p[0]+(A[0]*cos(w)+B[0]*sin(w))*q2,p[1]+(A[1]*cos(w)+B[1]*sin(w))*q2,p[2]+(A[2]*cos(w)+B[2]*sin(w))*q2,i&1]);}
      if(prev)for(let i=0;i<N*2;i++){const j=(i+1)%(N*2),c=(v,k2)=>{const g=v[3]?.50:1,h=.86+.2*r()*k2;return[v[0],v[1],v[2],.120*g*h,.150*g*h,.078*g*h];};T.push(c(prev[i],1),c(prev[j],1),c(ring[i],1),c(prev[j],1),c(ring[j],1),c(ring[i],1));}prev=ring;});};
    tube([[0,-.02,0],[0,.35,0],[.005,.7,0],[0,.95,.004],[0,1,.004]],.050);
    tube([[.03,.40,0],[.13,.41,.01],[.175,.46,.012],[.18,.62,.012],[.178,.72,.01],[.178,.75,.01]],.036);
    tube([[-.03,.52,0],[-.11,.53,-.02],[-.15,.58,-.025],[-.152,.76,-.025],[-.15,.85,-.02],[-.15,.88,-.02]],.034);
    const g=new THREE.BufferGeometry(),n=T.length,P=new Float32Array(n*3),K=new Float32Array(n*3);T.forEach((v,i)=>{P.set(v.slice(0,3),i*3);K.set(v.slice(3),i*3);});g.setAttribute("position",new THREE.BufferAttribute(P,3));g.setAttribute("color",new THREE.BufferAttribute(K,3));g.computeVertexNormals();return g;
  };
  for(const k in X){const o=X[k],g=o.geo,m=o.map;let G=null,M=null;o.geo=()=>G||(G=g(),G._shared=true,G);o.map=()=>M||(M=m());}
})(window.CBZ);
