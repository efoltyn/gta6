// In a disposable page load three.r187.js, sand_look.js,
// water_planar.js, water_spec.js,
// water_shore.js and this file. Call waterPlanarSmoke() after creating CBZ.
// Use the real city shader and a small red building straddling the waterline.
// The production code never reads pixels. This probe checks the image and
// the final water composition independently, including the submerged cut.
window.waterPlanarSmoke = function (pixels=true) {
  const T=window.THREE, C=window.CBZ, W=C.waterPlanar;
  const r=C.renderer || new T.WebGLRenderer({antialias:false});
  const s=new T.Scene(), cam=new T.PerspectiveCamera(60,1.5,.1,300);
  const test={renderer:r, scene:s, camera:cam, game:{mode:"city",state:"playing"}, qualityLevel:3,
    citySea:null, citySeaUniforms:null, waterField:null, seaShown:true, cardUp:0, wallDt:.016, frameWorkMs:1};
  const prev={};
  for(const k in test) { prev[k]=C[k]; C[k]=test[k]; }
  const target=new T.WebGLRenderTarget(240,160);
  const block=new T.Mesh(new T.BoxGeometry(3,8,2),new T.MeshBasicMaterial({color:0xff0000}));
  const drowned=new T.Mesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0x00ff00}));
  const trees=new T.InstancedMesh(new T.ConeGeometry(.95,4,12),new T.MeshBasicMaterial({color:0x0000ff}),2);
  const oldTarget=r.getRenderTarget();
  const seaMat=C.waterSeaMaterial({kind:"city"});
  const sea=C.citySea=new T.Mesh(C.waterBuildSeaGeometry(1),seaMat);
  C.citySeaUniforms=seaMat.uniforms;
  const U=seaMat.uniforms;
  U.uSeaY.value=0;
  block.position.set(0,0,-6);
  drowned.position.set(3,-1,-4);
  trees.setMatrixAt(0,new T.Matrix4().makeTranslation(-3,2,-5));
  trees.setMatrixAt(1,new T.Matrix4().makeTranslation(3,2,-5));
  cam.position.set(0,2,6);
  cam.lookAt(0,.5,-3);
  s.add(block,drowned,trees,sea);
  const read=t=>{
    const buf=new Uint8Array(t.width*t.height*4);
    if(pixels) r.readRenderTargetPixels(t,0,0,t.width,t.height,buf);
    return buf;
  };
  try {
    W.dispose();
    r.setRenderTarget(target);
    r.render(s,cam);
    const before=read(target);
    r.setRenderTarget(null);
    const rendered=W.update(), stats={...W.stats};
    if(!rendered || !U.uPlanarImage.value)throw Error("Mirror missed solids "+JSON.stringify(stats));
    const image=U.uPlanarImage.value.renderTarget, buf=read(image);
    r.setRenderTarget(target);
    r.render(s,cam);
    const after=read(target);
    let red=0, green=0, blue=0, clear=0, under=0, changed=0;
    const vp=U.uPlanarVP.value;
    const line=(new T.Vector3(0,0,-5).applyMatrix4(vp).y*.5+.5)*image.height;
    for(let i=0;i<buf.length;i+=4) {
      if(buf[i]>120) red++;
      if(buf[i+1]>120) green++;
      if(buf[i+2]>120) blue++;
      if(!buf[i+3]) clear++;
      if(buf[i]>120 && i/(4*image.width) < line-1) under++;
    }
    for(let i=0;i<before.length;i+=4) if(Math.abs(before[i]-after[i])>5) changed++;
    const result={rendered, ...stats, red, green, blue, clear, under, changed};
    if(pixels && (red<10 || blue<10 || green || !clear || under || !changed))
      throw Error("Reflection pixel check "+JSON.stringify(result));
    return result;
  } finally {
    r.setRenderTarget(oldTarget);
    W.dispose();
    for(const m of s.children) { m.geometry.dispose(); m.material.dispose(); m.dispose?.(); }
    target.dispose();
    Object.assign(C,prev);
    if(!prev.renderer) r.dispose();
  }
};
