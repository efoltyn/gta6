/* WHAT A TREE LOOKS LIKE. They were folded paper: ten cones of green triangles on a stick, a ball of facets for a leaf tree.

   Now each kind is PAINTED, once, as bytes: from the side, bough by bough and needle by needle (or limb by limb and leaf by
   leaf), and from above. Three or four cards through the stem carry the side, a few shallow roofs of boughs carry the top, so it
   holds from the road and from a plane, and it costs fewer triangles than the paper did.

     F.flora[kind] = { geo(), map() }   kind: fir | firSnow | oak | oakGold | lime | apple | cypress | juniper
   trees.js plants them (F.grow), keeps the far forms, and lets them fall.                                                     */
(function(C){
  "use strict";
  const F=C&&C.frontier;if(!F||typeof THREE==="undefined")return;
  const phone=C.deviceClass==="phone",W=phone?112:192,H=W*2,{max,min,abs,floor,sin,cos,hypot,sqrt,PI}=Math;
  const seeded=s=>{const q=new Uint32Array([s]);return()=>{q[0]=q[0]*1664525+1013904223;return q[0]/4294967296;};},cl=(v,a,b)=>v<a?a:v>b?b:v;
  // one picture: the side in the lower two thirds, from above in the upper third
  function sheet(base){
    const D=new Uint8Array(W*(H+W)*4);for(let i=0;i<D.length;i+=4){D[i]=base[0]*255;D[i+1]=base[1]*255;D[i+2]=base[2]*255;}                // (what is cut away has a leaf's colour: the small mips take it in)
    const clip=[0,H-1];                                                                                                 // (the two pictures do not run into each other)
    const px=(x,y,c,k)=>{x|=0;y|=0;if(x<0||y<clip[0]||x>=W||y>=clip[1])return;const o=(y*W+x)*4,r=c[0]*k,g=c[1]*k,b=c[2]*k;D[o]=r>1?255:r*255;D[o+1]=g>1?255:g*255;D[o+2]=b>1?255:b*255;D[o+3]=255;};
    const line=(x0,y0,x1,y1,w,c,k,k1)=>{const n=max(1,Math.ceil(hypot(x1-x0,y1-y0)*1.3));for(let i=0;i<=n;i++){const t=i/n,x=x0+(x1-x0)*t,y=y0+(y1-y0)*t,q=k+((k1==null?k:k1)-k)*t;if(w<=1){const X=x|0,Y=y|0;if(X<0||Y<clip[0]||X>=W||Y>=clip[1])continue;const o=(Y*W+X)*4,r=c[0]*q,g=c[1]*q,b=c[2]*q;D[o]=r>1?255:r*255;D[o+1]=g>1?255:g*255;D[o+2]=b>1?255:b*255;D[o+3]=255;}else for(let a=-w/2;a<=w/2;a+=.8)for(let b=-w/2;b<=w/2;b+=.8)if(a*a+b*b<=w*w/4)px(x+a,y+b,c,q*(a>0?.9:1.06));}};
    // a leaf at x, y: sx, sy pixels to one of the tree's own measure, turned by a, l long
    const leaf=(cx,cy,sx,sy,a,l,r,g,b,k)=>{const u=cos(a),v=sin(a),pl=1/(l*l),pw=1/(l*l*.36),B=Math.ceil(l*sy)+1,qa=u*u*pl+v*v*pw,qb=u*v*(pl-pw)/qa,qc=(v*v*pl+u*u*pw)/qa;
      // (row by row: from edge to edge, the half toward the light first. Whole numbers only, in the inner loop)
      const r1=min(255,r*k*278)|0,g1=min(255,g*k*278)|0,b1=min(255,b*k*278)|0,r2=min(255,r*k*229)|0,g2=min(255,g*k*229)|0,b2=min(255,b*k*229)|0;
      for(let j=-B;j<=B;j++){const y=(cy+j)|0;if(y<clip[0]||y>=clip[1])continue;const Y=j/sy,m=-Y*qb,d=m*m-Y*Y*qc+1/qa;if(d<0)continue;const h=sqrt(d),x0=max(0,Math.ceil(cx+(m-h)*sx-.5))|0,x1=min(W-1,floor(cx+(m+h)*sx))|0,xm=v>1e-6?floor(cx+Y*u/v*sx)|0:Y*u>0?W:-1;
        let o=(y*W+x0)*4;for(let x=x0;x<=x1;x++,o+=4){if(x<=xm){D[o]=r1;D[o+1]=g1;D[o+2]=b1;}else{D[o]=r2;D[o+1]=g2;D[o+2]=b2;}D[o+3]=255;}}};
    /* a length of limb, r0 to r1 thick, round for the light, its bark running along it: furrows that wander, closer together at its edges */
    const limb=(x0,y0,r0,x1,y1,r1,sx,sy,c,k)=>{const c0=c[0]*255,c1=c[1]*255,c2=c[2]*255,dx=(x1-x0)/sx,dy=(y1-y0)/sy,l2=dx*dx+dy*dy||1e-9,l=sqrt(l2),m=max(r0,r1)+1/sx,a=max(0,floor(min(x0,x1)-m*sx)),e=min(W-1,Math.ceil(max(x0,x1)+m*sx)),f=max(clip[0],floor(min(y0,y1)-m*sy)),h=min(clip[1]-1,Math.ceil(max(y0,y1)+m*sy)),thin=.62/sx;
      for(let y=f;y<=h;y++)for(let x=a;x<=e;x++){const X=(x+.5-x0)/sx,Y=(y+.5-y0)/sy,t=(X*dx+Y*dy)/l2;if(t<-.02||t>1.02)continue;const R=max(thin,r0+(r1-r0)*t),s=(X*dy-Y*dx)/l/R;if(s<-1||s>1)continue;const u=Math.asin(s),bark=sin(u*9+sin(y*.11+u*2)*1.3)*sin(u*4.3+y*.045+1),q=k*(.66+.42*sqrt(1-s*s)-.16*s*(dy<0?-1:1))*(R*sx>1.5?1+.30*bark:1),o=(y*W+x)*4;D[o]=c0*q;D[o+1]=c1*q;D[o+2]=c2*q;D[o+3]=255;}};
    return{D,px,line,leaf,limb,top(){clip[0]=H+1;clip[1]=H+W;},tex(name){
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
     Painted from a tree that was grown (world/vegetation.js grow: one stem, limbs that fork off it and taper, clumps on their tips), so a
     limb goes to its leaves, there is sky between two boughs, and the picture from the side and the one from above are the same tree.
     o: { c the leaf's colour, w how broad the card is, st how it grows: grow's own numbers, rx how wide the crown gets, R a clump of it,
          leaf its size, k its light, thick: leaves to a clump, sub: lumps to a clump, fruit } */
  function leafMap(seed,o){
    const V=C.vegetationKit,r=seeded(seed),P=sheet([o.c[0]*.8,o.c[1]*.8,o.c[2]*.8]),ax=W/o.w,L0=(o.leaf||1)*.0125*(phone?1.35:1),K=o.k||1,[cr,cg,cb]=o.c,S=V.grow(Object.assign({seed:0x6000+seed,sway:.02,flare:.03,rBase:o.st.rMid*1.45,rTop:o.st.rMid*.2},o.st)),T=S.tips,N=T.length/7,A=S.p.slice();
    /* the limbs reach as far as the crown is wide and as high as the tree is: what is over the fork is drawn out to it, a limb much
       longer than the others less, and none past the edge of the picture; what stands far out stands lower (egg), what stands high nearer the stem (cone) */
    const X=[];let top=0;for(let i=0;i<N;i++){const j=i*7,R=o.R*.5;X.push(abs(T[j]+T[j+3]*R));top=max(top,T[j+1]+T[j+4]*R);}X.sort((a,b)=>b-a);
    const st=o.st.lo,kx=(o.rx-o.R)/X[2],ky=(.985-o.R*.95-st)/(top-st),far=o.w/2-o.R*1.02,egg=o.egg||.18,
      wide=(v,y)=>{const q=v*(1+(kx-1)*cl((y-st)/.06,0,1))*(1-(o.cone||0)*Math.pow(cl((y-st)/(top-st),0,1),1.5)),a=abs(q)/far;return a<.7?q:(q<0?-far:far)*(.7+.3*Math.tanh((a-.7)/.3));},up=(y,x,z)=>y<st?y:st+(y-st)*ky*(1-egg*min(1,(x*x+z*z)/(far*far)));
    for(let i=0;i<S.n;i++){const j=i*4,y=A[j+1];A[j]=wide(A[j],y);A[j+2]=wide(A[j+2],y);A[j+1]=up(y,A[j],A[j+2]);}
    // the clumps, the far ones first
    const Q=[];for(let i=0;i<N;i++){const j=i*7,R=o.R*min(1.15,T[j+6])*(.78+.40*r()),h=T[j+1]+T[j+4]*o.R*.5,x=wide(T[j]+T[j+3]*o.R*.5,h),z=wide(T[j+2]+T[j+5]*o.R*.5,h);Q.push({x,y:min(.985-R*.95,up(h,x,z)),z,R});}
    for(let i=0;i<(o.low||0);i++){const a=i*2.4,R=o.R*(.8+.3*r());Q.push({x:cos(a)*far*.62,y:R*.85+.02+(st+.12)*i/o.low,z:sin(a)*far*.6,R});}          // (in leaf to the ground)
    for(let i=0;i<N;i++){const c=Q[i],d=Q[(i*5+2)%N],f=.5+.2*r();Q.push({x:c.x*f+d.x*(1-f)*.6,y:max(c.y,d.y)*.75+min(c.y,d.y)*.25-.02,z:c.z*.55,R:o.R*(.72+.3*r())});}          // (what fills in between two boughs)
    Q.sort((a,b)=>a.z-b.z);
    const limb=(b,k0)=>{for(let i=0;i<b.n-1;i++){const a=(b.at+i)*4,e=a+4;P.limb(W/2+A[a]*ax,A[a+1]*H,A[a+3],W/2+A[e]*ax,A[e+1]*H,A[e+3],ax,H,BARK,k0*(1-.30*cl((A[a+1]-st)/.4,0,1)));}};
    // (a leaf on the picture, u across: the card is stretched, the leaf must not be. Lit from over the left shoulder: a clump is a lump with a top and an underside)
    const leaves=(c,sx,sy,X,Y,n,R,flat,k)=>{for(let i=0;i<n;i++){const a=r()*2*PI,f=Math.pow(r(),.55),u=cos(a)*f,v=sin(a)*f,lit=flat?1.02-.20*f+.30*r():.70+.42*v-.10*u+.34*r();P.leaf(X+u*R*sx,Y+v*R*.86*sy,sx,sy,r()*PI,L0*(.75+.5*r()),cr,cg,cb,k*lit);}};
    const thick=o.thick||95,sub=o.sub||3,lump=(c,k,n)=>{for(let m=0;m<sub;m++){const a=(m+r())/sub*2*PI,d=m?c.R*.50:0;leaves(c,ax,H,W/2+(c.x+cos(a)*d)*ax,(c.y+sin(a)*d*.7)*H,n/sub|0,c.R*(m?.62:.85),false,k*(1+.05*sin(a)));}};
    // (behind everything the far side of the crown, in its own shade; then bough by bough from the back)
    for(const c of Q)if(c.z<.02)leaves(c,ax,H,W/2+c.x*.80*ax,(c.y-.01)*H,thick*.4|0,c.R*1.10,false,.42*K);
    const mine=new Map();for(const b of S.b)if(b.level>0)mine.set(b,A[(b.at+b.n-1)*4+2]);
    const B=[...mine.keys()].sort((a,b)=>mine.get(a)-mine.get(b));let bi=0,stem=false;const wood=z=>{for(;bi<B.length&&mine.get(B[bi])<=z;bi++){if(!stem&&mine.get(B[bi])>0){stem=true;limb(S.b[0],.92);}limb(B[bi],mine.get(B[bi])<0?.66:.92);}};
    for(const c of Q){wood(c.z);if(!stem&&c.z>0){stem=true;limb(S.b[0],.92);}lump(c,K*(.80+.20*cl(c.z/o.rx*.5+.5,0,1)+.22*(c.y-.62)),thick);}
    wood(9);
    if(o.fruit)for(let i=0;i<30;i++){const c=Q[floor((.35+.65*r())*Q.length)];P.leaf(W/2+(c.x+(r()-.5)*c.R*1.5)*ax,(c.y+(r()-.75)*c.R*1.2)*H,ax,H,0,.012,o.fruit[0],o.fruit[1],o.fruit[2],.8+.5*r());}
    // from above: the same clumps, the low ones first
    P.top();let wd=0;for(const c of Q)wd=max(wd,hypot(c.x,c.z)+c.R*1.02);const Y=H+W/2,az=W/2/wd;Q.sort((a,b)=>a.y-b.y);
    for(const c of Q)leaves(c,az,az,W/2+c.x*.9*az,Y+c.z*.9*az,thick*.5|0,c.R*1.5,true,.46*K);
    for(const c of Q)leaves(c,az,az,W/2+c.x*az,Y+c.z*az,thick*.9|0,c.R*1.15,true,K*(.74+.30*cl((c.y-.4)/.55,0,1)));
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
  const round=(w,roofs,o)=>({geo:crown(w,roofs),map:()=>leafMap(o.seed,Object.assign({w},o))}),OAKTOP=[[.62,.42,.22],[.44,.40,.10]],ring=(...y)=>[0,.012,.04,...y],
    OAK={seed:12,c:[.100,.124,.048],rx:.55,R:.118,thick:62,st:{h:.78,rMid:.0265,rings:ring(.11,.19,.28,.38,.52,.78),limbs:7,lo:.19,hi:.50,wide:1.08,steep:.50,len:.44,share:.66,gnarl:.20,lift:.07}};
  const X=F.flora={
    fir:{geo:fir,map:()=>firMap(false)},firSnow:{geo:fir,map:()=>firMap(true)},
    oak:round(1.12,OAKTOP,OAK),
    oakGold:round(1.12,OAKTOP,Object.assign({},OAK,{seed:58,c:[.225,.172,.056]})),          // (dry country's own: straw and rust in it)
    lime:round(.60,[[.62,.23,.26],[.42,.22,.10]],{seed:63,c:[.110,.160,.054],rx:.285,R:.088,leaf:.9,thick:54,egg:.20,cone:.42,st:{h:.86,rMid:.018,rings:ring(.15,.27,.40,.55,.70,.86),limbs:12,lo:.27,hi:.80,wide:.95,steep:.50,len:.32,share:.52,gnarl:.14,lift:.09}}),
    apple:round(1,[[.56,.36,.24],[.42,.33,.08]],{seed:9,c:[.112,.152,.060],rx:.49,R:.116,thick:74,st:{h:.60,rMid:.026,rings:ring(.12,.21,.28,.36,.46,.60),limbs:7,lo:.21,hi:.40,wide:1.05,steep:.42,len:.40,share:.66,gnarl:.30,lift:.04},fruit:[.44,.045,.025]}),
    juniper:round(1,[[.44,.38,.32],[.22,.40,.10]],{seed:88,c:[.076,.098,.058],rx:.49,R:.104,leaf:.8,thick:72,egg:.22,cone:.66,low:7,st:{h:.84,rMid:.026,rings:ring(.10,.2,.34,.5,.68,.84),limbs:10,lo:.10,hi:.72,wide:1.25,steep:.40,len:.44,share:.56,gnarl:.30,lift:.10}}),
    cypress:{geo:()=>cards(3,.24,[[.30,.085,.16],[.62,.065,.16]],{mid:.4}),map:()=>leafMap(23,{w:.24,c:[.048,.086,.043],rx:.112,R:.050,leaf:.7,thick:32,sub:2,cone:.35,low:7,st:{h:.93,rMid:.014,rings:ring(.06,.2,.4,.6,.8,.93),limbs:17,lo:.04,hi:.88,wide:.40,steep:.16,len:.16,share:.42,gnarl:.08,lift:.14}})}
  };
  for(const k in X){const o=X[k],g=o.geo,m=o.map;let G=null,M=null;o.geo=()=>G||(G=g(),G._shared=true,G);o.map=()=>M||(M=m());}
})(window.CBZ);
