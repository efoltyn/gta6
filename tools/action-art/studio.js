// Off-line cameras for the shipping city models. Run by shoot.mjs only.
(() => {
 const A = window.ActionArt = {}, C=CBZ, T=THREE, V=T.Vector3;
 const shots=new Map();
 A.list=()=>{
   for(const k of ['cast','air','sea','street']) if(A[k])A[k](A);
   return [...shots.keys()];
 };
 A.shot=(name,opts,build)=>shots.set(name,{opts,build});
 function random(seed){return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);}
 const hues = {
  day: [0x075092,0xb2ddf6,0xfff4da,0xadd7ff,0xffefcf,0x6c9cc1,2.1,2.6],
  sunset:[0x154870,0xffbf73,0xff7630,0xc1dbff,0xffdbab,0xe7ab86,1.7,2.6],
  dusk:[0x081235,0xf48473,0xff4126,0xb2cdff,0xffb178,0x927793,1.65,1.9],
  storm:[0x0b192b,0x8dabbe,0xc6ecff,0xc1e2ff,0xffe3bc,0x8199ae,1.6,1.6],
  night:[0x020715,0x224475,0x5084ff,0xa2caff,0x9eccff,0x293553,1.15,1.35]
 };
 const vert=`varying vec3 wp; void main(){vec4 p=modelMatrix*vec4(position,1.);wp=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
 const noise=`float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 float noise(vec2 p){vec2 f=fract(p),i=floor(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0)),f.x),mix(hash(i+vec2(0,1.)),hash(i+1.),f.x),f.y);}
 float fbm(vec2 p){float x=0.,w=.5;for(int i=0;i<6;i++){x+=w*noise(p);p=mat2(1.65,1.25,-1.25,1.65)*p+19.32;w*=.5;}return x;}`;
 const display=`
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`;
 function shader(geo,values,fragment){
   return new T.Mesh(geo,new T.ShaderMaterial({uniforms:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,{value:v}])),side:T.DoubleSide,vertexShader:vert,fragmentShader:'varying vec3 wp;\n'+noise+fragment+display}));
 }
 function sky(s){
  const {colors,sun,opts}=s;
  const sphere=shader(new T.SphereGeometry(3700,32,20),{lo:colors[1],hi:colors[0],glow:colors[2],sun,cloud:opts.sky==='storm'?1.0:.61,disc:opts.sky==='night'?0:1},
   `uniform vec3 lo,hi,glow,sun; uniform float cloud,disc;
   void main(){vec3 d=normalize(wp-cameraPosition); float h=abs(d.y); float bl=1.-exp(-h*4.3);vec3 c=mix(lo*1.4,hi,bl);
   vec2 st=d.xz/(h+.057)*1.1; float b=fbm(st+1.4*fbm(st*.4));float puff=smoothstep(.32,.69,b)*cloud*smoothstep(0.,.13,h);
   c=mix(c,mix(lo*1.82,hi*.56,smoothstep(.3,.82,b)),puff);
   float a=length(d-sun);c+=glow*(.77*exp(-a*5.)+3.*exp(-a*20.)+11.*(1.-smoothstep(.027,.029,a)))*disc;
   gl_FragColor=vec4(c,1.);`);
  sphere.material.depthWrite=false;sphere.renderOrder=-9999;sphere.position.copy(s.camera.position);s.scene.add(sphere);
 }
 function floor(s){
   const {opts,colors,scene,light,camRight,camFront}=s, wet=opts.ground==='sea';
   if(opts.ground==='none')return;
   const ground=new T.PlaneGeometry(3500,3500);ground.rotateX(-Math.PI/2);
   let surface;
   if(wet||opts.ground==='road'){
     const rt=new T.WebGLRenderTarget(1024,640,{type:T.HalfFloatType});
     const proj=new T.Matrix4();
     surface=shader(ground,{map:rt.texture,proj,sun:s.sun,sky:colors[1],sea:wet?1:0},
      `uniform sampler2D map;uniform vec3 sun,sky; uniform mat4 proj; uniform float sea;
      void main(){
        vec3 v=normalize(cameraPosition-wp);float dist=length(cameraPosition-wp);
        vec2 st=wp.xz*vec2(.65,1.48);
        float r=fbm(st*2.7+3.*fbm(st*.45))-.5;float t=fbm(st*.95+6.2)-.5;
        vec3 n=normalize(vec3(t*.28,1.,r*.6));vec3 ray=reflect(-v,n);
        vec4 clip=proj*vec4(wp,1.);vec2 uv=clip.xy/clip.w*.5+.5;
        uv+=vec2(t,r)*mix(.018,.095,sea);
        vec3 reflected=texture2D(map,clamp(uv,.001,.999)).rgb;
        float fres=pow(1.-clamp(dot(v,n),0.,1.),4.);
        float gleam=pow(max(0.,dot(ray,sun)),110.)*(1.-smoothstep(36.,165.,dist)*.88);
        vec3 blue=mix(vec3(.008,.12,.185),vec3(.025,.48,.56),.32+2.*r)*(.34+sky.b*.7);
        float grit=hash(floor(wp.xz*175.));
        vec3 road=vec3(.07,.08,.106)*(.26+grit*.68+noise(st*2.)*.24);
        vec3 col=mix(mix(road,reflected,clamp((.06+.26*fres)*(.25+fbm(st*2.)),0.,.58)),mix(blue,reflected,.1+.54*fres),sea);
        col+=vec3(1.,.75,.4)*gleam*(.75+4.*sea);
        col=mix(col,sky*.86,1.-exp(-dist*(sea>.5?.00092:.009)));
        gl_FragColor=vec4(col,1.);`);
     s.reflect=R=>{
       const c=s.camera.clone(), aim=s.at.clone(); c.position.y*=-1;aim.y*=-1;c.up.set(0,-1,0);c.lookAt(aim);if(opts.roll)c.rotateZ(-opts.roll);
       c.updateMatrixWorld(true);proj.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse);
       surface.visible=false;R.setRenderTarget(rt);R.render(scene,c);R.setRenderTarget(null);surface.visible=true;
     };
     s.free.push(rt);
   }else{
    const cv=document.createElement('canvas');cv.width=cv.height=512;
    const ctx=cv.getContext('2d'),im=ctx.createImageData(512,512);
    for(let i=0;i<im.data.length;i+=4){let v=145+s.rand()*78;im.data.set([v,v,v,255],i);}
    ctx.putImageData(im,0,0);
    const tex=new T.CanvasTexture(cv);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(420,420);s.free.push(tex);
    surface=new T.Mesh(ground,new T.MeshStandardMaterial({color:opts.ground==='sand'?0xd4a576:0x7c8590,map:tex,roughness:1}));
   }
   surface.position.y=-.008-(opts.elevation||0);scene.add(surface);
   if(!wet){
     surface.receiveShadow=true;
     if(s.reflect){const sh=new T.Mesh(ground,new T.ShadowMaterial({opacity:.58}));sh.position.y=-.004;sh.receiveShadow=true;scene.add(sh);}
   }
 }
 function skyline(s){
   const {rand,scene,opts}=s,lights=opts.sky!=='day';
   const blocks=[], night=opts.sky==='night'||opts.sky==='dusk';
   for(let j=0;j<5;j++){
    const c=document.createElement('canvas');c.width=128;c.height=512;
    const x=c.getContext('2d');x.fillStyle=['#475661','#383c49','#597585','#364358','#8c846c'][j];x.fillRect(0,0,128,512);
    for(let y=0;y<512;y+=16)for(let i=0;i<128;i+=12){
      x.fillStyle=lights&&rand()>.72?['#ffcf7a','#fff9e6','#ffd575','#ffa844'][rand()*4|0]:['#264357','#85acc6','#263643','#406074'][rand()*4|0];x.fillRect(i+1,y+2,10,10);
    }
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
    const mat=new T.MeshStandardMaterial({map:tex,emissiveMap:tex,emissive:lights?0xffd7a8:0x263344,emissiveIntensity:night?.38:.10});
    blocks.push(mat);s.free.push(tex);
   }
   const g=new T.BoxGeometry(1,1,1);
   for(let i=0;i<130;i++){
     let a=rand()*Math.PI*2,R=65+rand()*280,w=9+rand()*16,h=10+rand()**2*R*.54;
     let b=new T.Mesh(g,blocks[rand()*blocks.length|0]);b.position.set(Math.cos(a)*R,h/2-(opts.elevation||0),Math.sin(a)*R);b.scale.set(w,h,w);scene.add(b);
     if(i%3===0)s.box(b.position.x,h-(opts.elevation||0)+1,b.position.z,w*.58,2,w*.6,0x364152);
   }
 }
 function make(opts,w,h){
    let seed=opts.seed||1452;
    const rand=random(seed);
    const scene=new T.Scene(),camera=new T.PerspectiveCamera(opts.fov||38,w/h,.05,6000),at=new V(...opts.at), eye=new V(...opts.eye);
    const cs=hues[opts.sky]||hues.day,colors=cs.slice(0,6).map(k=>new T.Color(k));
    camera.position.copy(eye);camera.lookAt(at);camera.rotateZ(opts.roll||0);camera.updateMatrixWorld(true);
    const camRight=new V(1,0,0).applyQuaternion(camera.quaternion),camFront=new V().subVectors(at,eye).normalize();
    const sun=camFront.clone();sun.y=0;sun.normalize().addScaledVector(camRight,.46);sun.y=opts.sky==='day'?.35:.105;sun.normalize();
    const s={T,C,opts,colors,camera,scene,at,rand,camFront,camRight,sun,free:[],actor:A.actor,
      add(o,x=0,y=0,z=0,yaw=0,scale=1){o.position.set(x,y,z);o.rotation.y=yaw;if(scale!==1)o.scale.setScalar(scale);scene.add(o);return o;},
      box(x,y,z,w,h,d,color,yaw=0){const mat=color?.isMaterial?color:new T.MeshStandardMaterial({color,roughness:.54});return this.add(new T.Mesh(new T.BoxGeometry(w,h,d),mat),x,y,z,yaw);},
      glow(x,y,z,r,col,opacity=.85){
        const cv=document.createElement('canvas');cv.width=cv.height=96; const ctx=cv.getContext('2d'),g=ctx.createRadialGradient(48,48,0,48,48,48);
        g.addColorStop(0,'#fff');g.addColorStop(.18,'#ffffff70');g.addColorStop(1,'#ffffff00');ctx.fillStyle=g;ctx.fillRect(0,0,96,96);
        const map=new T.CanvasTexture(cv);s.free.push(map);
        return s.add(new T.Sprite(new T.SpriteMaterial({map,color:col,opacity,transparent:true,depthWrite:false,blending:T.AdditiveBlending})),x,y,z,0,r);
      }};
    scene.fog=new T.FogExp2(colors[5],opts.fog??(opts.ground==='none'?.00048:opts.ground==='sea'?.0019:.006));
    scene.add(new T.HemisphereLight(colors[3],0xdbb999,cs[6]*(opts.fill??1)));
    const radius=opts.span||Math.max(5,eye.distanceTo(at)*.87);
    const key=s.light=new T.DirectionalLight(colors[4],cs[7]*(opts.power??1));
    key.position.copy(at).addScaledVector(camRight,-radius*.97).addScaledVector(camFront,-radius*.59);key.position.y+=radius*1.42;
    key.target.position.copy(at);scene.add(key,key.target);key.castShadow=true;
    const p=key.shadow.camera;Object.assign(p,{left:-radius,right:radius,top:radius,bottom:-radius,near:.1,far:radius*5});p.updateProjectionMatrix();
    key.shadow.mapSize.set(2048,2048);key.shadow.bias=-.00023;key.shadow.normalBias=.001*radius;
    const rim=new T.DirectionalLight(colors[2],opts.rim??2.1);rim.position.copy(sun).multiplyScalar(50);scene.add(rim);
    if(opts.badge) {
      // The icon is composed on its own backdrop to stay legible at 48px.
      const bg=document.createElement('canvas');bg.width=bg.height=768;
      const ctx=bg.getContext('2d'), grad=ctx.createLinearGradient(0,0,0,768);
      for(const [y,col] of opts.badge.stops)grad.addColorStop(y,col);
      ctx.fillStyle=grad;ctx.fillRect(0,0,768,768);
      ctx.fillStyle=opts.badge.sun;
      ctx.beginPath();ctx.arc(386,345,293,0,Math.PI*2);ctx.fill();
      const tex=new T.CanvasTexture(bg);tex.colorSpace=T.SRGBColorSpace;
      scene.background=tex;s.free.push(tex);
    }else sky(s);
    floor(s);
    if(!opts.badge&&['city','road'].includes(opts.ground))skyline(s);
    return s;
 }
 function environment(){
    const cv=document.createElement('canvas');cv.width=1024;cv.height=512;
    const c=cv.getContext('2d');let g=c.createLinearGradient(0,0,0,512);
    for(const [u,k]of [[0,'#9ac5fb'],[.37,'#dbeeff'],[.46,'#fdf2ce'],[.52,'#373749'],[.61,'#454960'],[1,'#20202a']])g.addColorStop(u,k);
    c.fillStyle=g;c.fillRect(0,0,1024,512);
    for(let i=0;i<17;i++){c.fillStyle=i%2?'#2f3544':'#617892';c.fillRect(i*66,210-(i*83)%76,40+i%12,132);}
    for(let i=0;i<5;i++){c.fillStyle='#fff';c.fillRect(74+i*178,95,117,25);}
    const t=new T.CanvasTexture(cv);t.mapping=T.EquirectangularReflectionMapping;t.colorSpace=T.SRGBColorSpace;return t;
 }
 A.take=async function(name,w,h,format,over={}){
   const shot=shots.get(name);if(!shot)throw Error('Unknown scene '+name);
   const opts={...shot.opts,...(h>w?shot.opts.portrait:w===h?shot.opts.icon:null),...over};
   if(h>w&&!shot.opts.portrait&&!over.eye){const target=new V(...opts.at);opts.eye=new V(...opts.eye).sub(target).multiplyScalar(1.69).add(target).toArray();opts.fov=Math.min(88,opts.fov*1.14);}
   const R=window.captureRenderer||=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,alpha:false,powerPreference:'high-performance'});
   R.setSize(w,h,false);R.shadowMap.enabled=true;R.shadowMap.type=T.PCFShadowMap;R.toneMapping=T.ACESFilmicToneMapping;R.toneMappingExposure=(opts.exposure??.88)*.62;
   const cm=T.ColorManagement, was=cm.enabled;
   cm.enabled=true;
   const s=make(opts,w,h),old=Math.random;
   s.scene.environment=window.artEnv||=environment();s.scene.environmentIntensity=(opts.env??.42)*.54;
   Math.random=s.rand;
   try{
     await shot.build(s);
     if(opts.shift)s.camera.setViewOffset(w,h,Math.round(-w*opts.shift),0,w,h);
     s.scene.traverse(o=>{
       // Keep the texture for the other camera and subsequent orientations.
       for (const m of [].concat(o.material || [])) {
         if (m.map?.isCanvasTexture) C.texKeep?.(m.map);
       }
       if(!o.isMesh||o.geometry?.type==='PlaneGeometry'||o.material?.isShaderMaterial)return;
       if(!o.material?.transparent)o.castShadow=true;
       o.receiveShadow=true;
     });
     s.scene.updateMatrixWorld(true);s.reflect?.(R);
     R.render(s.scene,s.camera);
     const image=R.domElement.toDataURL('image/'+format,format==='webp'?.83:.91);
     return {image,calls:R.info.render.calls,tris:R.info.render.triangles,errors:R.getContext().getError(),bytes:Math.round(image.length*.75)};
   }finally{
     cm.enabled=was;Math.random=old;s.light.shadow.dispose();
     s.scene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)for(const m of [].concat(o.material))m.dispose();});
     for(const o of s.free)o.dispose();
     R.renderLists.dispose();
   }
 };
})();
