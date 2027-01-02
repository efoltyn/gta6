(function(){"use strict";const CBZ=window.CBZ;if(!CBZ||!window.THREE||!CBZ.scene||!CBZ.camera)return;const CFG=CBZ.CONFIG=CBZ.CONFIG||{},AUTO=CFG.DYNAMIC_WEATHER===!0;CFG.WEATHER_DRIVE==null&&(CFG.WEATHER_DRIVE=!0);const THREE=window.THREE,scene=CBZ.scene,cam=CBZ.camera,PHONE=CBZ.deviceClass==="phone",TABLET=CBZ.deviceClass==="tablet",DROPS=PHONE?1800:TABLET?3600:8e3;function maxDrops(){return Math.round(DROPS*(CBZ.qScale?CBZ.qScale(.35,1):.6))}const rng=CBZ.seedStream?CBZ.seedStream("weather"):Math.random;let intensity=0,autoI=0,autoW=0,target=0,phaseT=6+rng()*8,wind=0,windTarget=0,windX=1,windZ=0,windTX=1,windTZ=0,nth=0;function rollWeather(){const rng2=CBZ.seedStream?CBZ.seedStream("weather:"+nth):Math.random;nth++;const r=rng2();r<.45?target=0+rng2()*.08:r<.78?target=.25+rng2()*.3:target=.7+rng2()*.3,phaseT=70+rng2()*110,windTarget=rng2()*(4+target*7);const a=rng2()*Math.PI*2;windTX=Math.cos(a),windTZ=Math.sin(a)}const RELEASE=3.5,drv={rain:0,snow:0,ashfall:0,wind:0,wx:1,wz:0,fog:0,fogColor:-1,lightning:0,pool:0,cover:-1,clear:0,deck:0};let drvHold=0;const ash={x:0,z:0,wx:1,wz:0,amount:0,reach:60,lobe:3,spread:.06};let ashHold=0,snowMix=0,ashMix=0;CBZ.weatherDrive=function(spec,holdSecs){if(CFG.WEATHER_DRIVE===!1||!spec)return!1;if(Number.isFinite(spec.rain)&&(drv.rain=Math.max(0,Math.min(1,+spec.rain))),Number.isFinite(spec.snow)&&(drv.snow=Math.max(0,Math.min(1,+spec.snow))),Number.isFinite(spec.ashfall)&&(drv.ashfall=Math.max(0,Math.min(1,+spec.ashfall))),Number.isFinite(spec.pool)&&(drv.pool=Math.max(0,+spec.pool)),Number.isFinite(spec.cover)&&(drv.cover=Math.max(0,Math.min(1,+spec.cover)),drv.coverRate=spec.coverRate>0?+spec.coverRate:0),Number.isFinite(spec.wind)&&(drv.wind=Math.max(0,+spec.wind)),spec.windDir){const m=Math.hypot(+spec.windDir.x||0,+spec.windDir.z||0);m>1e-4&&(drv.wx=+spec.windDir.x/m,drv.wz=+spec.windDir.z/m)}if(Number.isFinite(spec.fog)&&(drv.fog=Math.max(0,Math.min(1,+spec.fog))),spec.fogColor!=null&&(drv.fogColor=+spec.fogColor),Number.isFinite(spec.lightning)&&(drv.lightning=Math.max(0,Math.min(1,+spec.lightning))),drv.bolts=!!spec.bolts,drv.deck=Number.isFinite(spec.deck)?Math.max(0,Math.min(1,+spec.deck)):0,drv.clear=Number.isFinite(spec.clear)?Math.max(0,Math.min(1,+spec.clear)):0,spec.ash){const A=spec.ash;Number.isFinite(A.srcX)&&(ash.x=+A.srcX),Number.isFinite(A.srcZ)&&(ash.z=+A.srcZ);const am=Math.hypot(+A.windX||0,+A.windZ||0);am>1e-4&&(ash.wx=+A.windX/am,ash.wz=+A.windZ/am),Number.isFinite(A.amount)&&(ash.amount=Math.max(0,Math.min(6,+A.amount))),A.reach>0&&(ash.reach=+A.reach),A.lobe>0&&(ash.lobe=+A.lobe),Number.isFinite(A.spread)&&(ash.spread=Math.max(0,Math.min(1,+A.spread))),ashHold=Math.max(ashHold,holdSecs>0?+holdSecs:.5)}return(Number.isFinite(spec.rain)||Number.isFinite(spec.snow)||Number.isFinite(spec.ashfall)||Number.isFinite(spec.pool)||Number.isFinite(spec.cover)||Number.isFinite(spec.wind)||spec.windDir!=null||Number.isFinite(spec.fog)||spec.fogColor!=null||Number.isFinite(spec.lightning)||!spec.ash)&&(drvHold=Math.max(drvHold,holdSecs>0?+holdSecs:.5)),!0},CBZ.weatherRelease=function(){drvHold=0,ashHold=0};let settleT=0,settleCover=0,settlePool=0;CBZ.weatherSettle=function(secs){drvHold=0,secs=Math.max(.05,+secs||8),settleT=secs,settleCover=cover/secs,settlePool=Math.max(pool,poolAmb)/secs},CBZ.weatherSettling=function(){return settleT>0},CBZ.weatherDay={now:function(){return[nth,phaseT,autoI,autoW,poolAmb,cover,windX,windZ,overcast]},set:function(a,all){nth!==a[0]&&(nth=Math.max(0,a[0]-1),a[0]>0&&rollWeather()),phaseT=a[1],(all||Math.abs(autoI-a[2])>.2)&&(autoI=a[2],autoW=a[3]),all&&(poolAmb=a[4],cover=a[5],windX=a[6],windZ=a[7],overcast=a[8])},strike:function(a){flash=a[0],flashT=a[1],pendingThunder=a[2],strikeCD=6},said:null};const _windOut={x:1,z:0,speed:0};CBZ.weatherWind=function(){return _windOut.x=windX,_windOut.z=windZ,_windOut.speed=wind,_windOut};const BOX=new THREE.Vector3(30,18,30),fallU={uCam:{value:new THREE.Vector3},uBox:{value:BOX},uOff:{value:new THREE.Vector3},uVel:{value:new THREE.Vector3(0,-25,0)},uMix:{value:new THREE.Vector3(0,0,0)},uOp:{value:0},uT:{value:0},uCol:{value:new THREE.Color(1,1,1)},uLo:{value:new THREE.Vector4(0,0,0,0)},uLd:{value:new THREE.Vector4(0,0,1,.9)}},fallGeo=new THREE.InstancedBufferGeometry;(function(){fallGeo.setAttribute("position",new THREE.BufferAttribute(new Float32Array([-1,0,0,1,0,0,1,1,0,-1,1,0]),3)),fallGeo.setIndex([0,1,2,0,2,3]);const sd=new Float32Array(DROPS*4);for(let i=0;i<sd.length;i++)sd[i]=rng();fallGeo.setAttribute("aS",new THREE.InstancedBufferAttribute(sd,4)),fallGeo.instanceCount=0})();const fallMat=new THREE.ShaderMaterial({uniforms:Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog),fallU),vertexShader:`
      attribute vec4 aS; uniform vec3 uCam, uBox, uOff, uVel, uMix; uniform float uT; uniform vec4 uLo, uLd;
      varying vec2 vQ; varying float vA; varying float vLit;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        float w = 0.78 + 0.44 * aS.w, sn = uMix.y, ash = uMix.z;
        vec3 mn = uCam - uBox * 0.5;
        vec3 p = aS.xyz * uBox + uOff * w;
        float wob = sn * 0.55 + ash * 0.3;
        p.xz += wob * vec2( sin( uT * 1.7 * w + aS.x * 40.0 ), cos( uT * 1.3 * w + aS.z * 40.0 ) );
        p = mod( p - mn, uBox ) + mn;
        vec3 v = uVel * w;
        float T = mix( mix( 0.026, 0.011, sn ), 0.006, ash );
        vec3 q = p - v * T;
        vec4 a = viewMatrix * vec4( p, 1.0 ), b = viewMatrix * vec4( q, 1.0 );
        float dist = length( a.xyz );
        vec2 d = b.xy - a.xy; float dl = length( d );
        vec2 dir = dl > 1e-4 ? d / dl : vec2( 0.0, 1.0 );
        // never thinner than about a pixel: a finer one is dimmer, not gone
        float wd = mix( mix( 0.0045, 0.020 + 0.022 * aS.w, sn ), 0.012, ash ), px = dist * 0.0011;
        float wide = max( wd, px );
        vec4 mvPosition = mix( a, b, position.y );
        mvPosition.xy += vec2( -dir.y, dir.x ) * position.x * wide;
        mvPosition.xy += dir * ( position.y * 2.0 - 1.0 ) * wide * max( sn, ash );
        vQ = vec2( position.x, position.y * 2.0 - 1.0 );
        vec3 e = abs( p - uCam ) / ( uBox * 0.5 );
        float edge = 1.0 - smoothstep( 0.72, 1.0, max( e.x, max( e.y, e.z ) ) );
        vA = edge * smoothstep( 0.5, 1.7, dist ) * min( 1.0, wd / px * mix( 1.5, 0.8, max( sn, ash ) ) );
        vLit = 0.0;
        if ( uLo.w > 0.0 ) {
          vec3 l = p - uLo.xyz; float ld = length( l );
          vLit = uLo.w * smoothstep( uLd.w, mix( uLd.w, 1.0, 0.75 ), dot( l, uLd.xyz ) / max( ld, 0.05 ) ) / ( 1.0 + ld * ld * 0.035 ) * smoothstep( 0.2, 1.2, ld );
        }
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,fragmentShader:`
      uniform vec3 uMix, uCol; uniform float uOp; varying vec2 vQ; varying float vA; varying float vLit;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        float across = 1.0 - abs( vQ.x );
        float rain = across * ( 1.0 - smoothstep( 0.1, 1.0, abs( vQ.y ) ) );
        float r2 = dot( vQ, vQ );
        float dot_ = max( 0.0, 1.0 - r2 ); dot_ *= dot_;
        float a = mix( rain, dot_, max( uMix.y, uMix.z ) ) * vA * uOp;
        if ( a < 0.004 ) discard;
        gl_FragColor = vec4( uCol + vec3( 1.0, 0.95, 0.84 ) * vLit, a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,transparent:!0,depthWrite:!1,fog:!0,side:THREE.DoubleSide}),fall=new THREE.Mesh(fallGeo,fallMat);fall.frustumCulled=!1,fall.renderOrder=8,fall.visible=!1,fall.name="weather-fall",fall.matrixAutoUpdate=!1,fall.raycast=CBZ.noRay,scene.add(fall);const SPL=PHONE?60:TABLET?110:240,splGeo=new THREE.InstancedBufferGeometry;splGeo.setAttribute("position",new THREE.BufferAttribute(new Float32Array([-1,0,0,1,0,0,1,1,0,-1,1,0]),3)),splGeo.setIndex([0,1,2,0,2,3]);const splAt=new THREE.InstancedBufferAttribute(new Float32Array(SPL*4).fill(-9),4);splAt.setUsage(THREE.DynamicDrawUsage),splGeo.setAttribute("aP",splAt),splGeo.instanceCount=SPL;const splU={uT:fallU.uT,uCol:fallU.uCol,uOp:{value:0}},splash=new THREE.Mesh(splGeo,new THREE.ShaderMaterial({uniforms:Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog),splU),vertexShader:`
      attribute vec4 aP; uniform float uT; varying vec2 vQ; varying float vU;
      #include <common>
      #include <fog_pars_vertex>
      void main() {
        vU = ( uT - aP.w ) / 0.22;
        if ( vU < 0.0 || vU > 1.0 ) { gl_Position = vec4( 0.0, 0.0, 9.0, 1.0 ); return; }
        vec4 mvPosition = viewMatrix * vec4( aP.xyz, 1.0 );
        float s = 0.02 + 0.055 * sqrt( vU );
        mvPosition.xy += vec2( position.x * s, position.y * s * 1.1 );
        vQ = position.xy;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,fragmentShader:`
      uniform vec3 uCol; uniform float uOp; varying vec2 vQ; varying float vU;
      #include <common>
      #include <fog_pars_fragment>
      void main() {
        // a low crown: a bright foot and a few thrown beads
        float r = length( vec2( vQ.x, vQ.y * 0.9 ) );
        float foot = smoothstep( 0.9, 0.0, abs( vQ.x ) ) * smoothstep( 0.35, 0.0, vQ.y ) * ( 1.0 - vU );
        float beads = smoothstep( 0.16, 0.0, abs( r - mix( 0.3, 0.9, vU ) ) ) * smoothstep( 0.55, 1.0, sin( atan( vQ.y, vQ.x ) * 7.0 ) );
        float a = ( foot * 0.9 + beads * 0.5 ) * ( 1.0 - vU ) * uOp;
        if ( a < 0.01 ) discard;
        gl_FragColor = vec4( uCol, a );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,transparent:!0,depthWrite:!1,fog:!0}));splash.frustumCulled=!1,splash.renderOrder=8,splash.visible=!1,splash.name="weather-splash",splash.matrixAutoUpdate=!1,splash.raycast=CBZ.noRay,scene.add(splash);let splHead=0,sheetT=0;const _look=new THREE.Vector3;function drawFall(dt,precipI,live){const on=live>0&&!indoors;fall.visible=on,fallU.uT.value=(fallU.uT.value+dt)%3600;const hem=CBZ.hemi,rainy=intensity*(1-snowMix)*(1-ashMix);if(on){cam.getWorldDirection(_look);const c=fallU.uCam.value.copy(cam.position);c.x+=_look.x*BOX.x*.34,c.z+=_look.z*BOX.z*.34;const fallV=(1-snowMix)*(1-ashMix)*22+snowMix*1.9+ashMix*1.6*(1-snowMix),v=fallU.uVel.value.set(windX*wind*.85,-fallV,windZ*wind*.85),o=fallU.uOff.value.addScaledVector(v,dt);(Math.abs(o.x)>6e3||Math.abs(o.y)>6e3||Math.abs(o.z)>6e3)&&o.set(0,0,0),fallU.uMix.value.set(1,snowMix,ashMix),fallGeo.instanceCount=live,fallU.uOp.value=snowMix*.95+(1-snowMix)*(.3+.34*intensity)+ashMix*.3;const S=CBZ.sun,k=hem?hem.intensity:.7,sk=S?S.intensity*.25:.2,r=hem?hem.color.r:.85,g=hem?hem.color.g:.9,b=hem?hem.color.b:1,L=(k+sk)*(.62+.38*snowMix);fallU.uCol.value.setRGB(r*L,g*L,b*L);const B=CBZ.playerFlashlight&&CBZ.playerFlashlight.beam,dark=CBZ.nightAmount||0;if(B&&B.on&&dark>.2){const bx=B.x-B.ox,by=B.y-B.oy,bz=B.z-B.oz,bl=Math.max(.05,Math.sqrt(bx*bx+by*by+bz*bz));fallU.uLo.value.set(B.ox,B.oy,B.oz,dark*(B.kind==="phone"?.9:3.2)),fallU.uLd.value.set(bx/bl,by/bl,bz/bl,B.cos)}else fallU.uLo.value.w=0;ashMix>.001&&fallU.uCol.value.lerp(_ashGrain.clone().multiplyScalar(Math.max(.15,k)),ashMix)}const wet=on&&rainy>.08;if(splash.visible=wet,wet){splU.uOp.value=Math.min(.85,.25+rainy*.7);const n=Math.min(SPL,Math.ceil(SPL*rainy*dt/.22)),A=splAt.array,cx=cam.position.x+_look.x*5,cz=cam.position.z+_look.z*5;for(let i=0;i<n;i++){const a=rng()*6.2832,r=Math.sqrt(rng())*9,x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r;let y=0;try{y=CBZ.floorAt?CBZ.floorAt(x,z):0}catch{}const k=splHead*4;splHead=(splHead+1)%SPL,A[k]=x,A[k+1]=y+.01,A[k+2]=z,A[k+3]=fallU.uT.value+rng()*dt}splAt.needsUpdate=!0}const GP=CBZ.gpuParticles,blow=Math.max(0,Math.min(1,(wind-11)/26))*precipI;if(on&&GP&&blow>.03&&!cityFlying()&&(sheetT-=dt,sheetT<=0)){sheetT=(PHONE?.22:.075)/(.35+blow);const side=(rng()*2-1)*26,back=20+rng()*14,x=cam.position.x+_look.x*9-windX*back-windZ*side,z=cam.position.z+_look.z*9-windZ*back+windX*side;let y=0;try{y=CBZ.floorAt?CBZ.floorAt(x,z):0}catch{}const low=snowMix>.5;GP.emit("dust",{x,y:y+(low?.4+rng()*2.2:1+rng()*6),z,n:PHONE?1:2,r:2.5,rUp:.3,vx:windX*wind,vz:windZ*wind,vy:.3,vr:2,life:2.6,size:1.6,grow:low?5.5:7.5,up:low?.55:.8,color:low?15923196:11187904,op:(low?.42:.17)*(.4+.6*blow),drag:.25,buoy:0,turb:.8,ground:y})}}function cityFlying(){return cam.position.y>90}let indoors=!1,indoorCD=0;const _upRay=new THREE.Raycaster,_upOrigin=new THREE.Vector3,_upDir=new THREE.Vector3(0,1,0);function testIndoors(){const g=CBZ.game;if(!g)return!1;if(g.mode==="escape")return!0;if(g.mode!=="city"&&g.mode!=="survival")return!1;const P=CBZ.player;if(P&&P.driving)return!1;const px=cam.position.x,py=cam.position.y,pz=cam.position.z,plats=CBZ.platforms;if(plats){const headY=py+.3;for(let i=0;i<plats.length;i++){const p=plats[i];if(p.top!=null&&p.top>headY&&p.top<py+28&&px>=p.minX&&px<=p.maxX&&pz>=p.minZ&&pz<=p.maxZ)return!0}}const blk=CBZ.losBlockers;return!!(blk&&blk.length&&(_upOrigin.set(px,py+.2,pz),_upRay.set(_upOrigin,_upDir),_upRay.far=26,(CBZ.losRaycast?CBZ.losRaycast(_upRay,blk):_upRay.intersectObjects(blk,!1)).length))}const _fogTmp=new THREE.Color,_ashGrain=new THREE.Color(.3,.285,.27),FOG_DARK=2765632,hemi=CBZ.hemi||null,sunL=CBZ.sun||null;let baseHemi=hemi?hemi.intensity:.4,baseSun=sunL?sunL.intensity:1,flash=0,flashT=0,strikeCD=5,pendingThunder=0,strobeS=0,strobeT=0,flashBump=0,overcast=0;const OC_EASE=.55,OC_EASE_DOWN=.06;CBZ.weatherStrobe=function(strength,secs){strength>0&&(strobeS=Math.max(strobeS,Math.min(3,strength)),strobeT=Math.max(strobeT,Math.min(1,secs>0?secs:.1)))};function tryLightning(dt){if(!hemi&&!sunL)return;flashT<=0&&(hemi&&(baseHemi=hemi.intensity),sunL&&(baseSun=sunL.intensity)),strikeCD-=dt;const night=(Number.isFinite(CBZ.sunHeight)?CBZ.sunHeight<0:!!(CBZ.sun&&CBZ.sun.position.y<0))||drv.lightning>.2,STORM=drv.lightning>.2?.25:.6;if(night&&!drv.bolts&&intensity>STORM&&strikeCD<=0&&!(CBZ.net&&CBZ.net.noSim&&CBZ.net.noSim())){const p=(intensity-STORM)*.7*dt;rng()<p&&(flash=.9+rng()*1.3,flashT=.1+rng()*.1,strikeCD=6+rng()*12,pendingThunder=.25+rng()*1.6,rng()<.5&&(flashT+=.06),CBZ.weatherDay.said&&CBZ.weatherDay.said([flash,flashT,pendingThunder]))}if(strobeS>0&&(flash=Math.max(flash,strobeS),flashT=Math.max(flashT,strobeT),strobeS=0,strobeT=0),flashT>0){flashT-=dt;const flick=.6+.4*Math.abs(Math.sin(CBZ.now*.05)),bump=flash*flick*Math.max(0,flashT)*6;flashBump=bump,hemi&&(hemi.intensity=baseHemi+bump),sunL&&(sunL.intensity=baseSun+bump*.7)}pendingThunder>0&&(pendingThunder-=dt,pendingThunder<=0&&CBZ.sfx&&CBZ.sfx("thunder"))}CFG.WEATHER_GROUND_WATER==null&&(CFG.WEATHER_GROUND_WATER=!0),CFG.CITY_RAIN_POOLS==null&&(CFG.CITY_RAIN_POOLS=!0),CFG.WEATHER_SNOW_COVER==null&&(CFG.WEATHER_SNOW_COVER=!0),CFG.WEATHER_SURFACE_COAT==null&&(CFG.WEATHER_SURFACE_COAT=!0),CFG.WEATHER_FLOOD_HAZARD==null&&(CFG.WEATHER_FLOOD_HAZARD=!0);const RAIN_FILL=42e-5,POOL_DRAIN=75e-5,POOL_CAP_AMB=.55,POOL_RISE=1.6,POOL_FALL=.35,SNOW_FILL=.006,SNOW_MELT=.0022,SNOW_DRIVE=.055;let pool=0,poolAmb=0,poolPeak=0,cover=0,coverPeak=0,ashPeakSeen=0,wetLook=0;function clamp01(v){return v<0?0:v>1?1:v}function groundTick(dt){const mode=CBZ.game?CBZ.game.mode:null,ambOk=CFG.WEATHER_GROUND_WATER!==!1&&(mode==="survival"||CFG.CITY_RAIN_POOLS!==!1),rainNow=intensity*(1-snowMix);ambOk?(poolAmb+=(rainNow>.05?RAIN_FILL*rainNow:-POOL_DRAIN)*dt,poolAmb<0&&(poolAmb=0),poolAmb>POOL_CAP_AMB&&(poolAmb=POOL_CAP_AMB)):poolAmb=0;const want=Math.max(ambOk?poolAmb:0,CFG.WEATHER_GROUND_WATER===!1?0:drv.pool),step=(want>pool?POOL_RISE:POOL_FALL)*dt;if(pool+=Math.max(-step,Math.min(step,want-pool)),pool<.002&&(pool=0),pool>poolPeak&&(poolPeak=pool),CBZ.groundWaterSet&&CBZ.groundWaterSet(pool),pool>0&&mode==="survival"&&wrapSurvivalWater(),CFG.WEATHER_SNOW_COVER===!1)cover=0;else if(drv.cover>=0){const d=drv.cover-cover,s=(drv.coverRate||SNOW_DRIVE)*dt;cover=clamp01(cover+Math.max(-s,Math.min(s,d)))}else{const snowNow=intensity*snowMix;cover=clamp01(cover+(snowNow>.05?SNOW_FILL*snowNow:-SNOW_MELT)*dt)}settleT>0&&(settleT-=dt,cover=settleT<=0?0:Math.max(0,cover-settleCover*dt),poolAmb=settleT<=0?0:Math.max(0,poolAmb-settlePool*dt),drv.cover>=0&&(drv.cover=-1)),cover>coverPeak&&(coverPeak=cover);const wetWant=Math.max(rainNow,Math.min(1,pool*3.2),settleT>0&&cover>.01?.75:0);wetLook+=(wetWant-wetLook)*Math.min(1,dt*.5),wetLook<.002&&(wetLook=0)}let survWrapped=!1;function wrapSurvivalWater(){if(survWrapped||!CBZ.survFloodDepthAt)return;survWrapped=!0;const baseD=CBZ.survFloodDepthAt;CBZ.survFloodDepthAt=function(x,z){const d=+baseD(x,z),g=CBZ.groundWaterAt?CBZ.groundWaterAt(x,z):0;return g>0?Math.max(g,Number.isFinite(d)?d:0):d};const baseM=CBZ.survFloodDepthMeanAt;baseM&&(CBZ.survFloodDepthMeanAt=function(x,z){const d=+baseM(x,z),g=CBZ.groundWaterAt?CBZ.groundWaterAt(x,z):0;return g>0?Math.max(g,Number.isFinite(d)?d:0):d});const baseY=CBZ.survSeaHeightAt;baseY&&(CBZ.survSeaHeightAt=function(x,z){const y=+baseY(x,z),g=CBZ.groundWaterSurfaceY?CBZ.groundWaterSurfaceY(x,z):-1/0;return g>y?g:y})}CBZ.weatherGroundReset=function(){pool=poolAmb=0,cover=0,wetLook=0,settleT=0,ashHold=0,ash.amount=0,uAshK.value.set(0,60,3,.06),CBZ.groundWaterSet&&CBZ.groundWaterSet(0)};const uSnow={value:0},uWet=CBZ.groundRelief?CBZ.groundRelief.wet:{value:0},uPool={value:new THREE.Vector4(0,0,0,0)},uSky={value:new THREE.Vector4(.55,.63,.72,0)},SKYM=CBZ.skyMirror||(CBZ.skyMirror={low:new THREE.Vector4(.3,.34,.38,0),top:new THREE.Vector4(.12,.14,.17,0),live:!1}),uDom={uCbzDomL:{value:SKYM.low},uCbzDomT:{value:SKYM.top},uCbzFar:{value:new THREE.Vector4(.28,.32,.36,0)},uCbzHor:{value:new THREE.Vector4}},WATER=CBZ.groundRelief?CBZ.groundRelief.water:{level:.67,dry:.14,band:.08,far:.278,tile:80,field:{value:null},at:{value:1.3}},num=v=>v.toFixed(4),N=512;let fieldRow=0,fieldD=null;function fieldTick(){fieldD||(fieldD=new Uint8Array(N*N));const grid=(n,salt)=>{const v=new Float32Array((n+1)*(n+1));for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){const h=Math.sin(i%n*127.1+j%n*311.7+salt)*43758.5453;v[j*(n+1)+i]=h-Math.floor(h)}return[n,v]},L=fieldTick.L||(fieldTick.L=[[.55,grid(17,2.11)],[.3,grid(50,7.1)],[.15,grid(168,13.7)]]);for(const end=Math.min(N,fieldRow+24);fieldRow<end;fieldRow++)for(let x=0;x<N;x++){let s=0;for(let k=0;k<3;k++){const n=L[k][1][0],v=L[k][1][1],u=(x+.5)/N*n,w=(fieldRow+.5)/N*n,i=u|0,j=(w|0)*(n+1)+i,a=u-i,b=w-(w|0),f=a*a*(3-2*a),g=b*b*(3-2*b);s+=L[k][0]*(v[j]+(v[j+1]-v[j])*f+(v[j+n+1]-v[j]+(v[j]-v[j+1]-v[j+n+1]+v[j+n+2])*f)*g)}fieldD[fieldRow*N+x]=Math.round(s*255)}if(fieldRow<N)return;const t=new THREE.DataTexture(fieldD,N,N,THREE.RedFormat,THREE.UnsignedByteType);t.wrapS=t.wrapT=THREE.RepeatWrapping,t.magFilter=THREE.LinearFilter,t.minFilter=THREE.LinearMipmapLinearFilter,t.generateMipmaps=!0,t.unpackAlignment=1,t.name="where water stands",t.onUpdate=function(){CBZ.packImage?.(t)},t.needsUpdate=!0,t._shared=!0,WATER.field.value=t,fieldD=fieldTick.L=null}const WATER_GLSL=function(hash){return`uniform vec4 uCbzDomL;
uniform vec4 uCbzDomT;
uniform vec4 uCbzFar;
uniform vec4 uCbzHor;
vec3 cbzWater(vec3 c, vec3 v, float d, vec2 p, float pud, float w) {
  float y = clamp(v.y, 0.0, 1.0), q = 1.0 - y, f = q * q; f = min(0.02 + 0.98 * f * f * q, 0.66);
  float k = f * (0.06 + 0.94 * pud) * w;
  if (k < 0.002) return c;
  float h = uCbzHor.x - uCbzHor.y * v.x - uCbzHor.z * v.z + uCbzHor.w * (v.x * v.x - v.z * v.z) + uCbzFar.w * v.x * v.z;
  if (pud < 0.02 || d > 60.0) return mix(c, uCbzFar.rgb * (1.0 - 0.65 * smoothstep(0.0, 0.12, h)), k);
  vec2 e = abs(v.xz); float a = (v.z > 0.0 ? 30.0 : 10.0) + (v.z > 0.0 ? -10.0 : 10.0) * v.x / max(e.x + e.y, 1e-4); e = vec2(floor(a), 17.0);
  h *= mix(0.70 + 0.5 * `+hash+"(e), 0.70 + 0.5 * "+hash+`(vec2(mod(e.x + 1.0, 40.0), e.y)), smoothstep(0.3, 0.7, a - e.x));
  c = mix(c, mix(uCbzDomL.rgb, uCbzDomT.rgb, smoothstep(0.0, 0.50, y + 0.10)) * (1.0 - 0.65 * smoothstep(0.0, 0.12, h) * (1.0 - smoothstep(h - 0.10, h + 0.10, y))), k);
  float r = pud * w * uCbzDomL.w;
  if (d < 8.0 && r > 0.01) {
    vec2 q = p * 2.6, g = floor(q); float t = uCbzSky.w * 1.25 + `+hash+`(g), n = floor(t); t -= n; n = mod(n, 61.0);
    vec2 o = vec2(`+hash+"(g + n * vec2(7.0, 3.0)), "+hash+`(g + n * vec2(2.0, 11.0) + 31.0));
    c += uCbzDomL.rgb * (0.035 * r * (1.0 - smoothstep(3.5, 8.0, d)) * step(fract(o.x * 7.0 + o.y * 3.0), 0.45) * smoothstep(0.05, 0.0, abs(length(q - g - 0.5 - (o - 0.5) * 0.4) - t * 0.28)) * (1.0 - t));
  }
  return c;
}
`},uAshP={value:new THREE.Vector4(0,0,1,0)},uPlas={value:new THREE.Vector3(1,0,0)},uAshK={value:new THREE.Vector4(0,60,3,.06)},MIR=CBZ.isMobileDevice?5:10,uMirN={value:0},uMirP={value:[]},uMirC={value:[]};for(let i=0;i<MIR;i++)uMirP.value.push(new THREE.Vector4(0,1,0,1)),uMirC.value.push(new THREE.Vector4(0,0,0,1));uMirP.value[0].cbzOnce=uMirC.value[0].cbzOnce=!0,CBZ.weatherMirror={max:MIR,n:uMirN,pos:uMirP.value,col:uMirC.value};const COAT_FS=`if (uCbzOn > uCbzDry) {
float cbzUp = vCbzUp * vCbzUp;
if (uCbzWetK > 0.001) {
  float cbzPud = -1.0, cbzWd = 0.0; vec3 cbzWv = vec3(0.0);
#ifdef CBZ_GR
  cbzPud = grPud; cbzWv = grV; cbzWd = grDist;
#endif
  bool cbzOwn = cbzPud >= 0.0;
  vec2 cbzPq = vCbzWP.xz, cbzPx = dFdx(cbzPq), cbzPy = dFdy(cbzPq);
  if (!cbzOwn && vCbzUp > 0.02) gl_FragColor.rgb *= 1.0 - 0.46 * uCbzWetK * cbzUp * smoothstep(0.0, 0.16, dot(gl_FragColor.rgb, vec3(0.333)));
  if (vCbzUp > 0.86) {
    if (cbzWd <= 0.0) { cbzWv = cameraPosition - vCbzWP; cbzWd = max(length(cbzWv), 1e-3); cbzWv /= cbzWd; }
    if (!cbzOwn) {
      float cbzPl = sqrt(sqrt(dot(cbzPx, cbzPx) * dot(cbzPy, cbzPy))), cbzPf = `+num(WATER.far)+` * smoothstep(0.27, 1.20, cbzPl);
      cbzPud = clamp((textureLod(uCbzField, cbzPq * `+num(1/WATER.tile)+", log2(max(cbzPl * "+num(512/WATER.tile)+", 1.0))).r - uCbzLevel + cbzPf) / ("+num(WATER.band)+` + 2.0 * cbzPf), 0.0, 1.0);
      if (cbzPud > 0.0) { cbzPud *= cbzPud * (3.0 - 2.0 * cbzPud) * smoothstep(0.930, 0.985, vCbzUp); gl_FragColor.rgb *= 1.0 - 0.3 * cbzPud * uCbzWetK; }
    }
    gl_FragColor.rgb = cbzWater(gl_FragColor.rgb, cbzWv, cbzWd, cbzPq, cbzPud, uCbzWetK);
    if (uCbzMirN > 0.5 && cbzWd < 90.0) {
      float cbzMl = max(length(cbzWv.xz), 0.02), cbzWf = 1.0 - clamp(cbzWv.y, 0.0, 1.0); cbzWf *= cbzWf; cbzWf *= cbzWf;
      vec2 cbzMf = -cbzWv.xz / cbzMl; float cbzMt = cbzWv.y / cbzMl;
      float cbzMs = mix(0.30, 0.06, cbzPud);
      vec3 cbzMg = vec3(0.0);
      for (int i = 0; i < `+MIR+`; i++) {
        vec3 cbzMd = uCbzMirP[i].xyz - vCbzWP; float cbzMa = dot(cbzMd.xz, cbzMf);
        float cbzMx = dot(cbzMd.xz, vec2(-cbzMf.y, cbzMf.x)), cbzMy = cbzMa * cbzMt - cbzMd.y, cbzMr = cbzMs * max(cbzMa, 0.0);
        float cbzMw = uCbzMirP[i].w * uCbzMirP[i].w + cbzMr * cbzMr * (0.004 + cbzMt * cbzMt), cbzMh = uCbzMirC[i].w * uCbzMirC[i].w + cbzMr * cbzMr;
        cbzMg += uCbzMirC[i].rgb * step(0.05, cbzMa) * exp(-min(cbzMx * cbzMx / cbzMw + cbzMy * cbzMy / cbzMh, 30.0)) * uCbzMirP[i].w * uCbzMirC[i].w / sqrt(cbzMw * cbzMh);
      }
      float cbzMk = 1.0 - 0.85 * smoothstep(0.36, 0.42, gl_FragColor.g / max(dot(gl_FragColor.rgb, vec3(1.0)), 1e-4));
      gl_FragColor.rgb += cbzMg * (0.05 + 0.95 * cbzWf) * (0.50 + 0.50 * cbzPud) * (0.82 + 0.36 * cbzCn(cbzPq * 5.7)) * cbzMk * uCbzWetK * (1.0 - smoothstep(55.0, 90.0, cbzWd));
    }
  }
}
if (uCbzPool.w > 0.0) {
  float cbzFade = 1.0 - smoothstep(uCbzPool.w * 0.72, uCbzPool.w, length(vCbzWP.xz - uCbzPool.yz));
  float cbzD = uCbzPool.x - vCbzWP.y;
  if (cbzD > 0.0) {
    float cbzW = smoothstep(0.0, 0.05, cbzD) * cbzUp * cbzFade;
    vec3 cbzV = normalize(cameraPosition - vCbzWP);
    float cbzFres = pow(1.0 - clamp(cbzV.y, 0.0, 1.0), 3.0);
    float cbzRip = 0.5 + 0.5 * sin(vCbzWP.x * 2.3 + uCbzSky.w * 2.6) * sin(vCbzWP.z * 1.7 - uCbzSky.w * 2.1);
    vec3 cbzDeep = mix(gl_FragColor.rgb * 0.55, vec3(0.200, 0.160, 0.112) * (0.25 + 1.6 * dot(uCbzSky.rgb, vec3(0.333))), min(1.0, cbzD * 2.0));
    vec3 cbzWater = mix(cbzDeep, uCbzSky.rgb, clamp(cbzFres * (0.26 + 0.34 * cbzRip), 0.0, 0.58));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, cbzWater, cbzW);
  }
}
if (uCbzSnowK > 0.001) {
  vec2 cbzSp = vCbzWP.xz;
  float cbzSn = cbzCn(cbzSp * 0.33) * 0.5 + cbzCn(vec2(cbzSp.x * 1.9 + cbzSp.y * 0.5, cbzSp.y * 0.55 - cbzSp.x * 0.2)) * 0.3 + cbzCn(cbzSp * 4.3) * 0.2;
  float cbzSk = clamp(uCbzSnowK * cbzUp * 1.7 - (1.0 - uCbzSnowK) * (1.0 - cbzSn) * 1.3, 0.0, 1.0);
  float cbzSl = clamp(dot(uCbzSky.rgb, vec3(0.333)) * 1.35, 0.04, 0.95);
  vec3 cbzSc = mix(vec3(0.80, 0.86, 0.96), vec3(1.0, 1.0, 1.0), smoothstep(0.25, 0.7, cbzSn)) * cbzSl * (0.86 + 0.22 * cbzSn);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, cbzSc, cbzSk);
  if (uCbzPlas.z > 0.001 && vCbzUp < 0.75) {
    vec3 cbzFn = cross(dFdx(vCbzWP), dFdy(vCbzWP)); cbzFn /= max(length(cbzFn), 1e-9);
    float cbzFw = smoothstep(0.30, 0.95, dot(cbzFn.xz, -uCbzPlas.xy));
    float cbzFa = dot(vCbzWP.xz, vec2(-uCbzPlas.y, uCbzPlas.x));
    float cbzFp = cbzCn(vec2(cbzFa * 0.55, vCbzWP.y * 0.42)) * 0.5 + cbzCn(vec2(cbzFa * 1.9, vCbzWP.y * 1.5) + 5.0) * 0.32 + cbzCn(vec2(cbzFa * 6.3, vCbzWP.y * 5.1)) * 0.18;
    float cbzFt = 0.86 - 0.52 * uCbzPlas.z * cbzFw;
    float cbzFk = smoothstep(cbzFt, cbzFt + 0.10, cbzFp) * step(0.01, cbzFw);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.88, 0.92, 0.99) * cbzSl * (0.78 + 0.22 * cbzFp), cbzFk * 0.94);
  }
}
if (uCbzAshK.x > 0.001) {
  vec2 cbzAv = vCbzWP.xz - uCbzAshP.xy;
  float cbzAd = max(length(cbzAv), 0.001);
  float cbzAlb = pow(max(dot(cbzAv / cbzAd, uCbzAshP.zw), 0.0), uCbzAshK.z);
  float cbzAr = cbzAd / max(1.0, uCbzAshK.y);
  float cbzAk = (uCbzAshK.w + (1.0 - uCbzAshK.w) * cbzAlb) / (1.0 + cbzAr * cbzAr);
  float cbzAg = clamp(uCbzAshK.x * cbzAk, 0.0, 1.0) * cbzUp;
  if (cbzAg > 0.002) {
    float cbzAn = cbzCn(vCbzWP.xz * 0.085) * 0.45 + cbzCn(vCbzWP.xz * 0.47 + 5.0) * 0.33 + cbzCn(vCbzWP.xz * 2.9 + 9.0) * 0.22;
    cbzAg = clamp(cbzAg * 1.25 - (1.0 - cbzAg) * (0.75 - cbzAn) * 1.1, 0.0, 1.0);
    float cbzAm = 0.62 + 0.78 * cbzAn;
    float cbzAlm = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
    vec3 cbzAdust = mix(gl_FragColor.rgb, vec3(cbzAlm) * vec3(0.97, 0.955, 0.93),
                        clamp(cbzAg * 2.4, 0.0, 1.0));
    vec3 cbzAcol = pow(max(cbzAlm, 1e-4), 0.55) * 0.30 * cbzAm * vec3(1.04, 1.0, 0.95);
    gl_FragColor.rgb = max(mix(cbzAdust, cbzAcol, min(0.94, cbzAg * cbzAg * (3.0 - 2.0 * cbzAg))), vec3(0.0));
  }
}
}
`,COAT_MIN_R=34,uDry={value:2},WORN=new WeakMap,OFF={value:0},KINDS=new Set,BARE=new Map,BAREAS=new WeakMap;let worn=0;const LATE=[];let lateAt=0;const kindOf=(m,o)=>CBZ.programKind?CBZ.programKind(m,o):"";function newKind(k){if(!k||KINDS.has(k))return;KINDS.add(k);const L=BARE.get(k);if(L){BARE.delete(k);for(const r of L){const m=r.deref();m&&(BAREAS.delete(m),m.needsUpdate=!0,LATE.push(r))}lateAt=performance.now()+1e4}}function lateGo(){lateAt=0;const R=CBZ.renderer,P=R&&R.properties;if(P){for(const r of LATE.splice(0)){const m=r.deref(),q=m&&P.has(m)?P.get(m):null;if(!q||!q.programs||q.cbzWaits)continue;let dry=q.__version!==m.version;if(q.programs.forEach(p=>{p.cbzCoat&&(dry=!1)}),dry){m.dispose();continue}R.cbzLetGo&&q.programs.forEach((p,k)=>{p.cbzCoat||p===q.currentProgram||!KINDS.has(k)||(q.programs.delete(k),q.programVariants.clear(),q.cbzKinds&&q.cbzKinds.get(p.cbzKind)===p&&q.cbzKinds.delete(p.cbzKind),R.cbzLetGo(p))})}CBZ.letPrograms&&CBZ.letPrograms(p=>p.cbzCoat!==!0&&KINDS.has(p.cacheKey))&&(lateAt=performance.now()+1e4)}}function bare(m,k){let was=BAREAS.get(m);if(!was)BAREAS.set(m,was=new Set);else if(was.has(k))return;was.add(k);let L=BARE.get(k);L||BARE.set(k,L=[]),L.push(new WeakRef(m))}const canWear=m=>!!m&&!!(m.isMeshLambertMaterial||m.isMeshStandardMaterial||m.isMeshPhongMaterial||m.isMeshBasicMaterial||m.isMeshToonMaterial),_wide=new THREE.Vector3;function isGround(o){if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||!o.material||o===CBZ.citySea)return!1;const ud=CBZ.dataOf(o),g=o.geometry,a=g&&g.attributes;if(ud&&(ud.waterSurface||ud.noCoat)||o.material._cbzCarSheet||g.isInstancedBufferGeometry||!a||!a.normal||!a.position)return!1;if(ud&&ud.coat)return!0;if(!g.boundingSphere){const p=a.position;if(p._cbzHeld||p._cbzGO||!p.array)return!1;try{g.computeBoundingSphere()}catch{return!1}}const k=CBZ.sizeOf(o,_wide);return!!g.boundingSphere&&g.boundingSphere.radius*Math.max(Math.abs(k.x),Math.abs(k.z))>=COAT_MIN_R}function wear(m){if(!canWear(m)||m.transparent||WORN.has(m))return;WORN.set(m,{value:1}),worn++;const R=CBZ.renderer,q=R&&R.properties&&R.properties.has(m)?R.properties.get(m):null;if(!(!q||!q.programs||!q.programs.size)){q.uniforms&&q.uniforms.uCbzOn&&(q.uniforms.uCbzOn=WORN.get(m),q.uniformsList=q._cbzULV=null);for(const p of q.programs.values())if(!p.cbzCoat){m.needsUpdate=!0;return}}}const weatherSees=CBZ.weatherSees=function(o){if(CFG.WEATHER_SURFACE_COAT===!1||!isGround(o))return;const ms=o.material;if(Array.isArray(ms))for(const m of ms)wear(m),WORN.has(m)&&newKind(kindOf(m,o));else wear(ms),WORN.has(ms)&&newKind(kindOf(ms,o))};CBZ.weatherKind=k=>KINDS.has(k),window.__cbzWeather={wears:function(m,o,key){if(!canWear(m)||CFG.WEATHER_SURFACE_COAT===!1)return!1;if(WORN.has(m)||weatherSees(o),KINDS.has(key))return!0;const was=BAREAS.get(m);if(was&&was.has(key)&&!WORN.has(m))return!1;const k=kindOf(m,o);return WORN.has(m)||KINDS.has(k)?(newKind(k),newKind(key),!0):(typeof WeakRef=="function"&&(k&&bare(m,k),bare(m,key)),!1)},weave:function(m,sh){const U=sh.uniforms,vs=sh.vertexShader,fs=sh.fragmentShader,at=["#include <tonemapping_fragment>","#include <fog_fragment>"].find(t=>fs.indexOf(t)>=0);vs.indexOf("#include <fog_vertex>")<0||!at||(U.uCbzOn=WORN.get(m)||OFF,U.uCbzDry=uDry,U.uCbzSnowK=uSnow,U.uCbzWetK=uWet,U.uCbzPool=uPool,U.uCbzSky=uSky,U.uCbzAshP=uAshP,U.uCbzAshK=uAshK,U.uCbzPlas=uPlas,U.uCbzMirN=uMirN,U.uCbzMirP=uMirP,U.uCbzMirC=uMirC,U.uCbzField=WATER.field,U.uCbzLevel=WATER.at,Object.assign(U,uDom),sh.vertexShader=`varying vec3 vCbzWP;
varying float vCbzUp;
`+vs.replace("#include <fog_vertex>",`{ vec4 cbzQ = vec4(transformed, 1.0); vec3 cbzN = normal;
#ifdef USE_INSTANCING
  cbzQ = instanceMatrix * cbzQ; cbzN = mat3(instanceMatrix) * cbzN;
#endif
  vCbzWP = (modelMatrix * cbzQ).xyz; cbzN = mat3(modelMatrix) * cbzN;
  vCbzUp = clamp(cbzN.y / max(length(cbzN), 1e-5), 0.0, 1.0); }
#include <fog_vertex>`),sh.fragmentShader=`uniform float uCbzOn;
uniform float uCbzDry;
uniform float uCbzSnowK;
uniform float uCbzWetK;
uniform vec4 uCbzPool;
uniform vec4 uCbzSky;
uniform vec4 uCbzAshP;
uniform vec4 uCbzAshK;
uniform vec3 uCbzPlas;
uniform float uCbzMirN;
uniform vec4 uCbzMirP[`+MIR+`];
uniform vec4 uCbzMirC[`+MIR+`];
`+(fs.indexOf("uniform sampler2D uCbzField;")<0?`uniform sampler2D uCbzField;
uniform float uCbzLevel;
`:"")+`varying vec3 vCbzWP;
varying float vCbzUp;
float cbzCh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cbzCn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cbzCh(i), cbzCh(i + vec2(1.0, 0.0)), f.x), mix(cbzCh(i + vec2(0.0, 1.0)), cbzCh(i + vec2(1.0, 1.0)), f.x), f.y); }
`+WATER_GLSL("cbzCh")+fs.replace(at,()=>COAT_FS+at))}},CBZ.weatherCoat=function(mat){return CFG.WEATHER_SURFACE_COAT===!1||!canWear(mat)?!1:(wear(mat),!0)},CBZ.weatherCoatU={sky:uSky,snow:uSnow,water:uDom,waterGLSL:WATER_GLSL},CBZ.weatherPlaster=function(wx,wz,k){uPlas.value.set(wx,wz,clamp01(k))},CBZ.weatherLeafCoat=function(mat){if(CFG.WEATHER_SURFACE_COAT===!1||!mat||mat.userData&&mat.userData._cbzLeaf)return!1;const prev=mat.onBeforeCompile,prevKey=mat.customProgramCacheKey?mat.customProgramCacheKey():"";return mat.onBeforeCompile=function(sh){prev&&prev.call(this,sh),!(sh.vertexShader.indexOf("#include <fog_vertex>")<0||sh.fragmentShader.indexOf("#include <tonemapping_fragment>")<0)&&(sh.uniforms.uCbzSnowK=uSnow,sh.uniforms.uCbzWetK=uWet,sh.uniforms.uCbzSky=uSky,sh.uniforms.uCbzPlas=uPlas,sh.uniforms.uCbzAshP=uAshP,sh.uniforms.uCbzAshK=uAshK,sh.vertexShader=`varying vec3 vCbzWP;
varying vec3 vCbzLn;
`+sh.vertexShader.replace("#include <fog_vertex>",`{ vec4 cbzQ = vec4(transformed, 1.0); vec3 cbzM = normal;
#ifdef USE_INSTANCING
  cbzQ = instanceMatrix * cbzQ; cbzM = mat3(instanceMatrix) * cbzM;
#endif
  vCbzWP = (modelMatrix * cbzQ).xyz; cbzM = mat3(modelMatrix) * cbzM; vCbzLn = cbzM / max(length(cbzM), 1e-5); }
#include <fog_vertex>`),sh.fragmentShader=`uniform float uCbzSnowK;
uniform float uCbzWetK;
uniform vec4 uCbzSky;
uniform vec3 uCbzPlas;
uniform vec4 uCbzAshP;
uniform vec4 uCbzAshK;
varying vec3 vCbzWP;
varying vec3 vCbzLn;
float cbzLh(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float cbzLs(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cbzLh(i), cbzLh(i + vec3(1.0, 0.0, 0.0)), f.x), mix(cbzLh(i + vec3(0.0, 1.0, 0.0)), cbzLh(i + vec3(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(cbzLh(i + vec3(0.0, 0.0, 1.0)), cbzLh(i + vec3(1.0, 0.0, 1.0)), f.x), mix(cbzLh(i + vec3(0.0, 1.0, 1.0)), cbzLh(i + vec3(1.0)), f.x), f.y), f.z); }
`+sh.fragmentShader.replace("#include <tonemapping_fragment>",`gl_FragColor.rgb *= 1.0 - 0.26 * uCbzWetK;
if (uCbzSnowK > 0.001) {
  float cbzN = cbzLs(vCbzWP * 1.6) * 0.55 + cbzLs(vCbzWP * 5.3) * 0.45;
  float cbzU = (gl_FrontFacing ? 1.0 : -1.0) * vCbzLn.y;
  float cbzW = max(0.0, dot(vCbzLn.xz, -uCbzPlas.xy)) * uCbzPlas.z;
  float cbzK = smoothstep(0.22, 0.55, cbzU * 0.9 + cbzW * 0.75 + (cbzN - 0.5) * 0.95 - 0.5 * (1.0 - uCbzSnowK)) * smoothstep(0.03, 0.4, uCbzSnowK);
  float cbzL = clamp(dot(uCbzSky.rgb, vec3(0.333)) * 1.35, 0.04, 0.95);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(vec3(0.70, 0.78, 0.90), vec3(0.98, 0.99, 1.0), clamp(cbzU * 0.7 + cbzN * 0.5, 0.0, 1.0)) * cbzL, cbzK * 0.96);
}
if (uCbzAshK.x > 0.001) {
  vec2 cbzV = vCbzWP.xz - uCbzAshP.xy; float cbzD = max(length(cbzV), 0.001), cbzR = cbzD / max(1.0, uCbzAshK.y);
  float cbzA = clamp(uCbzAshK.x * (uCbzAshK.w + (1.0 - uCbzAshK.w) * pow(max(dot(cbzV / cbzD, uCbzAshP.zw), 0.0), uCbzAshK.z)) / (1.0 + cbzR * cbzR), 0.0, 1.0);
  float cbzG = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
  float cbzJ = cbzA * smoothstep(-0.2, 0.7, vCbzLn.y + (cbzLs(vCbzWP * 2.1) - 0.5) * 0.8);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, pow(max(cbzG, 1e-4), 0.55) * vec3(0.32, 0.31, 0.295), clamp(cbzJ * 1.6, 0.0, 0.92));
}
#include <tonemapping_fragment>`))},mat.customProgramCacheKey=function(){return"cbzLeaf|"+prevKey},mat.userData=Object.assign({},mat.userData,{_cbzLeaf:1}),mat.needsUpdate=!0,!0};let coatScanned=!1;function coatScan(){coatScanned||CFG.WEATHER_SURFACE_COAT===!1||(coatScanned=!0,scene&&scene.traverse&&scene.traverse(weatherSees))}function coatTick(dt){if(CFG.WEATHER_SURFACE_COAT===!1)return;const on=wetLook>.001||cover>.001||pool>.001||ash.amount>.001;uDry.value=on?.5:2,on&&coatScan(),wetLook>.001&&!WATER.field.value&&fieldTick(),WATER.at.value=WATER.level+WATER.dry*(1-wetLook)+.5*(1-sstep(0,.2,wetLook)),uWet.value=wetLook,uSnow.value=cover,ash.amount>ashPeakSeen&&(ashPeakSeen=ash.amount),uAshP.value.set(ash.x,ash.z,ash.wx,ash.wz),uAshK.value.set(ash.amount,Math.max(1,ash.reach),Math.max(.2,ash.lobe),ash.spread);const cp=CBZ.weatherPoolAnchor||cam.position;if(pool>.01&&CBZ.groundWaterLevelY){const y=+CBZ.groundWaterLevelY(cp.x,cp.z);Number.isFinite(y)?uPool.value.set(y,cp.x,cp.z,380):uPool.value.set(0,0,0,0)}else uPool.value.set(0,0,0,0);let fc=scene.fog&&scene.fog.color;CBZ.worldLook>0&&CBZ.islandFog&&(fc=CBZ.islandFog),uSky.value.set(fc?fc.r*1.05:.55,fc?fc.g*1.05:.63,fc?fc.b*1.08:.72,(CBZ.now||0)*.001),SKYM.low.w=clamp01(intensity*(1-snowMix)),!SKYM.live&&fc&&(SKYM.low.set(fc.r*.85,fc.g*.85,fc.b*.85,SKYM.low.w),SKYM.top.set(fc.r*.4,fc.g*.4,fc.b*.42,0));const lo=SKYM.low,hi=SKYM.top,F=uDom.uCbzFar.value;F.x=lo.x+(hi.x-lo.x)*.14,F.y=lo.y+(hi.y-lo.y)*.14,F.z=lo.z+(hi.z-lo.z)*.14,wetLook>.05&&skylineTick(dt)}const LINE_UP=[.07,.21,.45,.71],LINE_IS=[0,.13,.33,.58,.85],lineAt=new Float32Array(8),lineWas=new Float32Array(8);let lineI=0,lineN=0;const sstep=(a,b,x)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t)};function skylineTick(dt){const c=cam&&cam.position;if(!c||!CBZ.camClearDist)return;const s=LINE_UP[lineN],a=lineI*Math.PI/4,h=Math.sqrt(1-s*s),far=Math.min(90,34/s),x=Math.cos(a)*h,z=Math.sin(a)*h,hit=CBZ.camClearDist(c.x,c.y,c.z,c.x+x*far,c.y+s*far,c.z+z*far,.02)<far-.1;hit&&lineN<3?lineN++:(lineWas[lineI]=LINE_IS[hit?4:lineN],lineI=lineI+1&7,lineN=0);const k=Math.min(1,dt*2.5),H=uDom.uCbzHor.value;for(let i=0;i<8;i++)lineAt[i]+=(Math.max(lineWas[i],.5*Math.max(lineWas[i+1&7],lineWas[i+7&7]))-lineAt[i])*k;let m=0,c1=0,s1=0,c2=0,s2=0;for(let i=0;i<8;i++){const a2=i*Math.PI/4,v=lineAt[i];m+=v/8,c1+=v*Math.cos(a2)/4,s1+=v*Math.sin(a2)/4,c2+=v*Math.cos(2*a2)/4,s2+=v*Math.sin(2*a2)/4}H.set(m,c1,s1,c2),uDom.uCbzFar.value.w=2*s2}const KNOCK_D=.15,KNOCK_V=2,FLOAT_D=.6,COLD_SECS=26;let shinKnockdowns=0,carsFloated=0,electrocutions=0,coldDeaths=0;const _fl={x:0,z:0,speed:0};function survOn(){return CBZ.game&&CBZ.game.mode==="survival"&&CBZ.surv}function hurt(a,dmg,cause,kind){if(!(!a||a.dead)){if(kind==="player"){survOn()&&CBZ.surv.hurt?CBZ.surv.hurt(CBZ.surv.playerActor||a,dmg,{cause}):CBZ.cityHurtPlayer&&CBZ.cityHurtPlayer(dmg,a.pos.x,a.pos.z,cause,!1,null,!1);return}if(kind==="bot"){CBZ.surv&&CBZ.surv.hurt&&CBZ.surv.hurt(a,dmg,{cause});return}if(kind==="cop"&&CBZ.cityHurtCop){CBZ.cityHurtCop(a,dmg,{fromX:a.pos.x,fromZ:a.pos.z,cause});return}a.child||(a.hp=(a.hp==null?100:a.hp)-dmg,a.hp<=0&&CBZ.cityKillPed&&CBZ.cityKillPed(a,{fromX:a.pos.x,fromZ:a.pos.z,force:3,byPlayer:!1},cause))}}function eachActor(fn){if(survOn()){const b=CBZ.bots||[];for(let i=0;i<b.length;i++)b[i].dead||fn(b[i],"bot");const pa=CBZ.surv.playerActor;pa&&!pa.dead&&fn(pa,"player");return}const p=CBZ.cityPeds||[];for(let i=0;i<p.length;i++)!p[i].dead&&!p[i].inCar&&fn(p[i],"ped");const c=CBZ.cityCops||[];for(let i=0;i<c.length;i++)c[i].dead||fn(c[i],"cop");const me=CBZ.city&&CBZ.city.playerActor;me&&!me.dead&&fn(me,"player")}let hazT=0,arcT=0,arc=null,lampList=null,lampT=0;function hazardTick(dt){if(CFG.WEATHER_FLOOD_HAZARD===!1||pool<=.02){arc&&(arc=null);return}const depthAt=CBZ.groundWaterAt,flowAt=CBZ.groundWaterFlowAt;if(!depthAt||!flowAt)return;hazT-=dt;const crowd=hazT<=0;crowd&&(hazT=.2);const P=CBZ.player;if(eachActor(function(a,kind){const me=kind==="player";if(!a.pos||!me&&!crowd||!me&&CBZ.body&&CBZ.body.busy(a))return;const step=me?dt:.2,d=depthAt(a.pos.x,a.pos.z);if(d<=.02){a._fwT=0;return}const f=flowAt(a.pos.x,a.pos.z,_fl);if(d>=KNOCK_D&&f.speed>=KNOCK_V&&CBZ.body){const p=Math.min(.9,(f.speed-KNOCK_V)*.22+(d-KNOCK_D)*.5)*step;Math.random()<p&&(CBZ.body.hit(a,{dir:{x:f.x/(f.speed||1),z:f.z/(f.speed||1)},force:4.5+f.speed*.5,knockdown:1+Math.random()*.6}),shinKnockdowns++)}if(d>=.25&&f.speed>.6){const drag=Math.min(1,(d-.2)*1.6)*f.speed*.55;if(me){const ph=P&&(P._phys||(P._phys={kx:0,kz:0}))||null;ph&&(ph.kx=(ph.kx||0)+f.x*drag*step,ph.kz=(ph.kz||0)+f.z*drag*step)}else a.pos.x+=f.x*drag*step*.5,a.pos.z+=f.z*drag*step*.5,CBZ.collide&&CBZ.collide(a.pos,.5)}if(d>=.5&&f.speed>=4.5&&Math.random()<.1*step&&hurt(a,7+Math.random()*9,"swept away by the flash flood",kind),a._fwT=(a._fwT||0)+(d>=FLOAT_D?step:-step*.5),a._fwT<0&&(a._fwT=0),a._fwT>COLD_SECS){const before=me?null:a.hp;hurt(a,(2.2+(a._fwT-COLD_SECS)*.12)*step,"died of hypothermia in the floodwater",kind),before!=null&&a.hp!=null&&a.hp<=0&&before>0&&coldDeaths++}}),P&&P.pos){const dCar=depthAt(P.pos.x,P.pos.z);P.driving&&dCar>=FLOAT_D?(P._floodTrap=Math.min(6,(P._floodTrap||0)+dt),P.breath!=null&&(P.breath=Math.max(0,P.breath-dt*6))):P._floodTrap&&(P._floodTrap-=dt*.5,P._floodTrap<=0&&(P._floodTrap=0),dCar>1.1&&P.breath!=null&&P.breath<=.2&&hurt(CBZ.city&&CBZ.city.playerActor||CBZ.surv&&CBZ.surv.playerActor||P,9*dt,"drowned trapped in a car","player"))}if(!survOn()){if(lampT-=dt,!lampList||lampT<=0){lampT=4,lampList=[];const A=CBZ.city&&CBZ.city.arena,sp=A&&A.streetProps||[],cp=cam.position;for(let i=0;i<sp.length&&lampList.length<40;i++){const s=sp[i];!s||s.type!=="lamp"||Math.abs(s.x-cp.x)>90||Math.abs(s.z-cp.z)>90||lampList.push(s)}}if(arcT-=dt,arc)if(arc.t-=dt,arc.t<=0)arc=null;else{if(CBZ.bulletImpact&&Math.random()<dt*26){_v3a.set(arc.x+(Math.random()-.5)*.5,arc.y,arc.z+(Math.random()-.5)*.5),_v3b.set(0,1,0);try{CBZ.bulletImpact(_v3a,_v3b,{kind:"spark",power:1.4})}catch{}}eachActor(function(a,kind){!a.pos||a._zapped||Math.hypot(a.pos.x-arc.x,a.pos.z-arc.z)>3.6||depthAt(a.pos.x,a.pos.z)<.2||(a._zapped=1,electrocutions++,hurt(a,260,"electrocuted in the floodwater",kind))})}else if(arcT<=0&&lampList&&lampList.length){arcT=9+Math.random()*14;const s=lampList[Math.random()*lampList.length|0];if(s&&depthAt(s.x,s.z)>=.28){const gy=CBZ.floorAt?CBZ.floorAt(s.x,s.z):0;arc={x:s.x,z:s.z,y:gy+depthAt(s.x,s.z),t:1.6},CBZ.sfxAt&&CBZ.sfxAt("shoot_pistol",s.x,s.z,{volume:.25}),eachActor(function(a){a._zapped=0})}}}const cars=CBZ.cityCars;if(cars&&crowd)for(let i=0;i<cars.length;i++){const c=cars[i];!c||!c.pos||c._gwFloated||depthAt(c.pos.x,c.pos.z)>=FLOAT_D&&(c._flooded||c.dead)&&(c._gwFloated=1,carsFloated++)}}const _v3a=new THREE.Vector3,_v3b=new THREE.Vector3;CBZ.onAlways(90,function(dt){if(!dt||dt<=0)return;lateAt&&performance.now()>lateAt&&lateGo();const groundLive=pool>5e-4||cover>5e-4||wetLook>5e-4||settleT>0||drv.pool>5e-4||drv.cover>=0||ashHold>0||ash.amount>5e-4;if(!AUTO&&drvHold<=0&&intensity===0&&drv.fog<=0&&drv.lightning<=0&&flashT<=0&&strobeS<=0&&pendingThunder<=0&&overcast<=5e-4&&!groundLive)return;let ambient=0,ambWind=0;if(AUTO&&(phaseT-=dt,phaseT<=0&&rollWeather(),ambient=autoI+=(target-autoI)*Math.min(1,dt*.12),ambWind=autoW+=(windTarget-autoW)*Math.min(1,dt*.25)),drvHold>0)drvHold-=dt;else{const k=Math.min(1,dt/RELEASE);drv.rain-=drv.rain*k,drv.snow-=drv.snow*k,drv.ashfall-=drv.ashfall*k,drv.ashfall<.004&&(drv.ashfall=0),drv.wind-=drv.wind*k,drv.fog-=drv.fog*k,drv.lightning-=drv.lightning*k,drv.clear=0,drv.deck=0,drv.bolts=!1,drv.pool-=drv.pool*k,drv.pool<.004&&(drv.pool=0),drv.cover>=0&&(drv.cover=-1),drv.rain<.004&&drv.snow<.004&&(drv.rain=drv.snow=0,drv.fogColor=-1)}ashHold>0?ashHold-=dt:ash.amount>0&&(ash.amount-=ash.amount*Math.min(1,dt/RELEASE),ash.amount<.004&&(ash.amount=0));const drvI=Math.max(drv.rain,drv.snow);intensity=Math.max(ambient,drvI);const tgtWind=drvI>0||drv.wind>0?drv.wind:ambWind,bx=drvI>0||drv.wind>0?drv.wx:windTX,bz=drvI>0||drv.wind>0?drv.wz:windTZ;wind+=(tgtWind-wind)*Math.min(1,dt*.9),windX+=(bx-windX)*Math.min(1,dt*1.2),windZ+=(bz-windZ)*Math.min(1,dt*1.2);const wm=Math.hypot(windX,windZ)||1;windX/=wm,windZ/=wm,intensity<.002&&(intensity=0);const snowT=drvI>0?drv.snow/Math.max(1e-4,drvI):0;snowMix+=(snowT-snowMix)*Math.min(1,dt*2.2);const precipI=Math.max(intensity,drv.ashfall),ashT=precipI>.002?drv.ashfall>=intensity?1:drv.ashfall/Math.max(1e-4,precipI):0;ashMix+=(ashT-ashMix)*Math.min(1,dt*1.6);const live=Math.min(DROPS,Math.round(Math.pow(precipI,.8)*maxDrops()));live>0&&(!cam||cam.position.y<70)?(indoorCD-=dt,indoorCD<=0&&(indoors=testIndoors(),indoorCD=.25)):indoors=!1,drawFall(dt,precipI,live);let ocTarget=Math.min(1,Math.max(intensity*1.25-.05,drv.lightning*.95,drv.fog*.9,drv.deck));drv.clear>0&&(ocTarget=Math.min(ocTarget,1-drv.clear));const ocEase=drv.clear>0?OC_EASE*1.6:ocTarget<overcast&&CFG.WEATHER_SLOW_CLEAR!==!1&&settleT<=0?OC_EASE_DOWN:OC_EASE;overcast+=(ocTarget-overcast)*Math.min(1,dt*ocEase),overcast<4e-4&&(overcast=0);const fogK=Math.max(intensity*.6,drv.fog);scene.fog&&scene.fog.color&&fogK>.001&&(_fogTmp.setHex(drv.fogColor>=0?drv.fogColor:FOG_DARK),CBZ.lightRig&&CBZ.lightRig.cityHaze&&CBZ.game&&CBZ.game.mode==="city"&&CBZ.lightRig.cityHaze(_fogTmp),scene.fog.color.lerp(_fogTmp,Math.min(.85,fogK))),tryLightning(dt),groundTick(dt),coatTick(dt),hazardTick(dt)});let lastMode=null;CBZ.onAlways(28.06,function(){const m=CBZ.game?CBZ.game.mode:null;m!==lastMode&&(lastMode=m,CBZ.weatherGroundReset&&CBZ.weatherGroundReset(),CBZ.groundWaterForget&&CBZ.groundWaterForget(),coatScanned=!1)});let lastElapsed=0;CBZ.onAlways(91,function(){const g=CBZ.game;g&&(g.elapsed<lastElapsed-.5&&(flashT=0,flash=0,flashBump=0,pendingThunder=0,strikeCD=4+rng()*4),lastElapsed=g.elapsed)}),CBZ.weather={get intensity(){return intensity},get raining(){return intensity>.1},get wind(){return wind},get windX(){return windX},get windZ(){return windZ},get snow(){return snowMix},get ashfall(){return drv.ashfall},get driven(){return drvHold>0},get overcast(){return overcast},get flash(){return flashBump},get groundWater(){return pool},get snowCover(){return cover},get wetness(){return wetLook},get ashVeil(){return ash.amount}},CBZ.weatherAudit=function(){return{auto:AUTO,driveOn:CFG.WEATHER_DRIVE!==!1,driven:drvHold>0,intensity:+intensity.toFixed(3),wind:+wind.toFixed(2),windDir:[+windX.toFixed(3),+windZ.toFixed(3)],snowMix:+snowMix.toFixed(3),indoors,groundWater:+pool.toFixed(3),groundWaterPeak:+poolPeak.toFixed(3),snowCover:+cover.toFixed(3),snowCoverPeak:+coverPeak.toFixed(3),ashVeil:+ash.amount.toFixed(3),ashVeilPeak:+ashPeakSeen.toFixed(3),ashReach:Math.round(ash.reach),wetness:+wetLook.toFixed(3),coatedMaterials:worn,shinKnockdowns,carsFloated,electrocutions,hypothermiaDeaths:coldDeaths,privateWaterPlanes:CBZ.groundWaterAudit?CBZ.groundWaterAudit().privateWaterPlanes:0,flags:{groundWater:CFG.WEATHER_GROUND_WATER!==!1,cityPools:CFG.CITY_RAIN_POOLS!==!1,snowCover:CFG.WEATHER_SNOW_COVER!==!1,coat:CFG.WEATHER_SURFACE_COAT!==!1,hazard:CFG.WEATHER_FLOOD_HAZARD!==!1}}}})();
