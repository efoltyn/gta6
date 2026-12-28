(function(C,T){"use strict";if(!C||!T||C.waterPlanar)return;const texture={value:null},projection={value:new T.Matrix4},sea=new T.Vector2,pool=new T.Vector2,optics=`
#define CBZ_PLANAR
uniform sampler2D uPlanarImage;
uniform mat4 uPlanarVP;
uniform vec2 uPlanarLevel;
uniform vec3 uPlanarEye;
vec3 cbzPlanar(vec3 sky, vec3 P, vec3 V, vec3 R, float rough) {
  if (uPlanarLevel.y < .001) return sky;
  // CCTV and other distant cameras keep the analytic reflection.
  vec3 offset = cameraPosition - uPlanarEye;
  if (dot(offset,offset) > 100.) return sky;
#ifdef CBZ_OWN_FLOOR
  if (abs(P.y - uPlanarLevel.x) > .13) return sky;
#endif
  // Reproject against the plane as captured, even when the viewpoint has
  // advanced since. The difference between a flat reflection and the live
  // wave normal bends the ray, including wakes, wind and impact ripples.
  vec4 q = uPlanarVP * vec4(P.x, uPlanarLevel.x, P.z, 1.0);
  if (q.w < .05 || q.w > 240.) return sky;
  vec3 bend = R - vec3(-V.x, V.y, -V.z);
  vec2 uv = .5 + .5 * (q.xy / q.w + (uPlanarVP * vec4(bend, 0.)).xy * .12);
  vec2 edge = min(uv, 1. - uv);
  float k = smoothstep(.0, .05, min(edge.x, edge.y));
  k *= 1. - smoothstep(100., 240., q.w);
  k *= 1. - smoothstep(.08, .38, rough);
  // Linear filtering over the clear target already weights RGB by coverage.
  // Uncovered texels keep the original sky, clouds and far-bank shading.
  vec4 c = textureLod(uPlanarImage, uv, 0.);
  return sky + (c.rgb - sky * c.a) * (k * uPlanarLevel.y);
}
`;function bind(u,basin2){return C.CONFIG?.WATER_PLANAR===!1||C.renderer?.isWebGPURenderer?"":(u.uPlanarImage=texture,u.uPlanarVP=projection,u.uPlanarLevel={value:basin2?pool:sea},u.uPlanarEye={value:origin},optics)}function makePaint(){const L=C.waterLightUniforms();return new T.ShaderMaterial({name:"Water reflection",vertexColors:!0,toneMapped:!1,uniforms:{uKeyDir:L.uKeyDir,uKeyRad:L.uKeyRad,uSkyAmb:L.uSkyAmb,tint:{value:new T.Color},glow:{value:new T.Color},paint:{value:null},uvXf:{value:new T.Matrix3},flags:{value:new T.Vector4},level:{value:0}},vertexShader:`
        #include <skinning_pars_vertex>
        uniform mat3 uvXf;
        uniform vec4 flags;
        varying vec3 point, ink;
        varying vec2 coord;
        void main(){
          vec3 transformed = position;
          #include <skinbase_vertex>
          #include <skinning_vertex>
          vec4 p = vec4(transformed, 1.);
          ink = mix(vec3(1.), color.rgb, flags.x);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          #ifdef USE_INSTANCING_COLOR
            ink *= instanceColor.rgb;
          #endif
          coord = (uvXf * vec3(uv, 1.)).xy;
          p = modelMatrix * p;
          point = p.xyz;
          gl_Position = projectionMatrix * viewMatrix * p;
        }`,fragmentShader:`
        uniform vec3 uKeyDir, uKeyRad, uSkyAmb, tint, glow;
        uniform vec4 flags;
        uniform float level;
        uniform sampler2D paint;
        varying vec3 point, ink;
        varying vec2 coord;
        void main(){
          vec3 n = normalize(cross(dFdx(point),dFdy(point)));
          vec4 pigment = flags.y > .5 ? texture2D(paint, coord) : vec4(1.);
          if (point.y < level || pigment.a < flags.z) discard;
          vec3 sun = uSkyAmb * (.52 + .32 * n.y) + uKeyRad * max(0., dot(n, uKeyDir));
          gl_FragColor = vec4(glow + ink * pigment.rgb * tint * mix(sun, vec3(1.), flags.w), 1.);
        }`})}function usePaint(){const m=this.source,u=paint.uniforms,map=m.map&&!m.map.isRenderTargetTexture&&!m.map.isVideoTexture&&this.geometry.attributes.uv&&m.map;u.tint.value.copy(m.color),m.emissive?u.glow.value.copy(m.emissive).multiplyScalar(m.emissiveIntensity??1):u.glow.value.setRGB(0,0,0),map&&u.uvXf.value.copy(map.matrix),u.paint.value=map||null,u.flags.value.set(+!!m.vertexColors,+!!map,m.alphaTest||0,+!!m.isMeshBasicMaterial),paint.uniformsNeedUpdate=!0}const lens=new T.PerspectiveCamera,frustum=new T.Frustum,vp=new T.Matrix4,bounds=new T.Sphere,clear=new T.Color,origin=new T.Vector3,image=new T.Scene,plain=[],instanced=[],skin=[],empty=new T.BufferGeometry;image.matrixWorldAutoUpdate=!1,lens.matrixAutoUpdate=!1;const hidden=new T.MeshBasicMaterial({visible:!1});let warming=!1,checkLinks=!1,headroom=0,target,paint,previous,next=0,last=-1/0,busy=!1,failed=!1;const stats={passes:0,draws:0,triangles:0,width:0,height:0,ms:0};function aim(camera,y){const e=lens.matrix.elements,p=lens.projectionMatrix.elements;lens.matrix.copy(camera.matrixWorld),e[1]=-e[1],e[9]=-e[9],e[13]=2*y-e[13],e[4]=-e[4],e[6]=-e[6],lens.updateMatrixWorld(!0),lens.projectionMatrix.copy(camera.projectionMatrix),p[0]*=.88,p[5]*=.88,p[8]*=.88,p[9]*=-.88,lens.projectionMatrixInverse.copy(lens.projectionMatrix).invert(),vp.multiplyMatrices(lens.projectionMatrix,lens.matrixWorldInverse),frustum.setFromProjectionMatrix(vp)}function part(group,i,item){const o=item.object,m=item.material;let b=group[i];if(b||(b=group[i]=o.isInstancedMesh?new T.InstancedMesh(empty,paint,0):o.isSkinnedMesh?new T.SkinnedMesh(empty,paint):new T.Mesh(empty,paint),b.onBeforeRender=usePaint,b.frustumCulled=b.matrixAutoUpdate=!1,image.add(b)),b.matrixWorld.copy(o.matrixWorld),b.geometry=o.geometry,b.source=m,item.group){const a=b.groups||(b.groups=[]);a.length=o.material.length,a.fill(hidden),a[item.group.materialIndex]=paint,b.material=a}else b.material=paint;o.isSkinnedMesh&&(b.skeleton=o.skeleton,b.bindMode="detached",b.bindMatrix.copy(o.bindMatrix),b.bindMatrixInverse.copy(o.bindMatrixInverse)),o.isInstancedMesh&&(b.instanceMatrix=o.instanceMatrix,b.instanceColor=o.instanceColor,b.count=o.count),b.visible=!0}function release(){for(const b of image.children)b.visible=!1,b.source=null,b.geometry=empty,b.isSkinnedMesh&&(b.skeleton=null),b.isInstancedMesh&&(b.instanceMatrix=b.instanceColor=null);paint&&(paint.uniforms.paint.value=null),solids.length=details.length=0}function dispose(){headroom=0,!(!paint&&!target)&&(warming=checkLinks=!1,release(),target&&target.dispose(),paint&&paint.dispose(),image.clear(),plain.length=instanced.length=skin.length=0,previous=target=paint=texture.value=null,sea.y=pool.y=next=stats.draws=stats.triangles=0,last=-1/0)}const solids=[],details=[];function triangles(item){const g=item.geometry,o=item.object,count=Math.min(item.group?.count??1/0,g.drawRange.count,g.index?.count??g.attributes.position.count);return Math.ceil(count/3)*(o.isInstancedMesh?o.count:1)}function gather(draws,eye,y,limit,budget){let n=0,k=0,sk=0,used=0;for(const item of draws){const o=item.object,m=item.material,g=o.geometry;if(!o.isMesh||!o.visible||!o.parent||!g?.attributes.position||g!==item.geometry||o.isSkinnedMesh&&(!o.skeleton?.boneTexture||!g.attributes.skinIndex||!g.attributes.skinWeight)||o.isBatchedMesh||g.isInstancedBufferGeometry||Array.isArray(o.material)&&!item.group||!m?.color||!m.visible||!m.depthTest||!m.depthWrite||!m.colorWrite||m.wireframe||m.isShaderMaterial||o.userData?.waterSurface||o.userData?.terrainBackdropTile)continue;const tris=triangles(item);if(!(tris>0&&tris<=budget))continue;const sphere=o.isInstancedMesh||o.isSkinnedMesh?o.boundingSphere:g.boundingSphere;if(!sphere)continue;sphere.radius>1e4&&g.boundingBox&&!o.isInstancedMesh?g.boundingBox.getBoundingSphere(bounds):bounds.copy(sphere),bounds.applyMatrix4(o.matrixWorld);const r=bounds.radius,d=bounds.center.distanceTo(eye);if(r>900||r<.18||d-r>285||bounds.center.y+r<y||r<d*.008||!frustum.intersectsSphere(bounds))continue;(o.userData?.packPage||r>d*.065&&!o.isSkinnedMesh?solids:details).push(item)}for(const list of[solids,details])for(const item of list){if(n+k+sk>=limit)break;const tris=triangles(item);used+tris>budget||(item.object.isInstancedMesh?part(instanced,k++,item):item.object.isSkinnedMesh?part(skin,sk++,item):part(plain,n++,item),used+=tris)}return stats.draws=n+k+sk,stats.triangles=used,used}function basin(draws,p){let nearest=1296,level=NaN;for(const item of draws){const o=item.object;if(!o.pool||!o.visible||!o.parent)continue;const e=o.matrixWorld.elements,d=(e[12]-p.x)**2+(e[14]-p.z)**2;d<nearest&&p.y>e[13]+.06&&p.y-e[13]<20&&(nearest=d,level=e[13])}return level}function resize(w,h,samples){!target||target.samples!==samples?(target?.dispose(),target=new T.WebGLRenderTarget(w,h,{generateMipmaps:!1,stencilBuffer:!1,samples}),target.texture.name="City waterfront",texture.value=target.texture):target.setSize(w,h),stats.width=w,stats.height=h}function warm(r){const owner=paint,shapes=new T.Scene,shade=new T.InstancedMesh(empty,owner,1);shade.setColorAt(0,new T.Color);const rgba=new T.BufferGeometry;rgba.setAttribute("color",new T.BufferAttribute(new Uint8Array(4),4,!0)),shapes.add(new T.Mesh(empty,owner),new T.Mesh(rgba,owner),new T.InstancedMesh(empty,owner,1),new T.SkinnedMesh(empty,owner),shade),r.setRenderTarget(target);try{warming=!0,r.compileAsync(shapes,lens).then(()=>{paint===owner&&(warming=!1,checkLinks=!0)}).catch(()=>{paint===owner&&(failed=!0,dispose())})}finally{r.setRenderTarget(null)}}function capture(r,y){const alpha=r.getClearAlpha(),auto=r.autoClear;r.getClearColor(clear);try{paint.uniforms.level.value=y,r.setRenderTarget(target),r.setClearColor(0,0),r.autoClear=!0,r.render(image,lens),projection.value.copy(vp)}finally{r.setRenderTarget(null),r.setClearColor(clear,alpha),r.autoClear=auto}}function update(){const r=C.renderer,sc=C.scene,cam=C.camera,q=C.qualityLevel??2;if(busy||failed||!r?.isWebGLRenderer||!r.renderLists?.get||r.getRenderTarget()||!cam?.isPerspectiveCamera||!sc||r.xr?.isPresenting)return!1;const lean=!q&&C.isMobileDevice&&C.qualityAuto&&!C.qualityLocked;if(C.game?.mode!=="city"||!q&&!lean||C.CONFIG?.WATER_PLANAR===!1)return dispose(),!1;if(C.game.state!=="playing"||warming)return!1;previous&&previous!==sc&&dispose();const now=performance.now();(cam.position.y<=sea.x+.04||now-last>650||origin.distanceToSquared(cam.position)>100)&&(sea.y=0),(cam.position.y<=pool.x+.04||now-last>650||origin.distanceToSquared(cam.position)>100)&&(pool.y=0);const small=C.isMobileDevice||C.lowPowerGPU||q<2,best=!small&&q>=3,size=lean?160:small?224:best?512:352,aspect=Math.max(.35,Math.min(3,cam.aspect)),w=Math.round(size*Math.min(1,aspect)),h=Math.round(size*Math.min(1,1/aspect));busy=!0;try{if(C.cardUp)return!paint&&C.citySea?.parent&&r.compileAsync&&(paint=makePaint(),resize(w,h,best?2:0),warm(r)),!1;if(lean&&(headroom=C.wallDt>0&&C.wallDt<.037&&C.frameWorkMs<22?Math.min(24,headroom+1):0,headroom<24)||now<next||(next=now+240,C.wallDt>.065||C.frameWorkMs>50))return!1;if(checkLinks){const variants=r.properties?.get(paint)?.programs;if(variants){for(const program of variants.values())if(program.isReady?.()===!1)return!1}checkLinks=!1}const draws=r.renderLists.get(sc,0)?.opaque;if(!draws?.length)return!1;cam.updateMatrixWorld();const p=cam.position,basinY=basin(draws,p),local=Number.isFinite(basinY),y=local?basinY:C.citySeaUniforms?.uSeaY?.value??C.SEA_Y??-.48,height=p.y-y;if(height<=.06||height>68||!local&&(!C.citySea?.parent||!C.citySea.visible||C.seaShown===!1||Math.abs(C.waterField?.coastAt?.(p.x,p.z)||0)>130))return!1;const limit=lean?12:small?24:best?72:42,budget=lean?1e4:small?22e3:best?9e4:43e3;aim(cam,y);const cold=!target;return paint||(paint=makePaint()),gather(draws,p,y,limit,budget)?(resize(w,h,best?2:0),cold&&r.cbzDeferUnlinked&&r.compileAsync?(warm(r),!1):(capture(r,y),previous=sc,last=now,origin.copy(p),sea.set(y,local?0:1),pool.set(y,local?1:0),stats.passes++,stats.ms=performance.now()-now,next=now+(lean?320:small?210:best?85:135)+Math.min(300,Math.max(0,stats.ms-1)*35),!0)):(sea.y=pool.y=0,!1)}catch(err){return failed=!0,dispose(),console.warn("[water reflection] sky fallback",err),!1}finally{(solids.length||details.length)&&release(),busy=!1}}C.waterPlanar={bind,update,dispose,stats}})(window.CBZ,window.THREE);
