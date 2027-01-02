#!/usr/bin/env node
/* tools/three/build.mjs — builds src/vendor/three.r187.js, the game's three.js.

     node tools/three/build.mjs            # build (fetches three@0.187.0 if needed)
     node tools/three/build.mjs --check    # build to a temp file, diff against the committed one

   ONE classic IIFE that sets window.THREE to the full r187 API (WebGL + WebGPU
   + TSL + the addons the game uses); tools/three/entry.js says what is in it
   and why. The game never imports anything: it reads the global.

   WHERE THE SOURCE COMES FROM. three@0.187.0's published build/ files
   (three.core.js / three.module.js / three.webgpu.js / three.tsl.js share
   three.core.js, so the bundle holds each class once) and examples/jsm.
   node_modules/three is used when it IS 0.187.0; otherwise the npm tarball
   is fetched once into ~/.cache/cbz-three/ (nothing to install).

   THE PATCHES. A handful of source edits the game depends on, each one an
   exact-text replace that must match the expected number of times or the
   build stops (so a version bump cannot silently drop one). They are the
   r187 ports of what src/vendor/three.r128.min.js carried, plus the JS half
   of the r128 light model. Each says why. */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "0.187.0";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(ROOT, "src/vendor/three.r187.js");
const ENTRY = path.join(ROOT, "tools/three/entry.js");

function threePackage() {
  const local = path.join(ROOT, "node_modules/three");
  try { if (JSON.parse(readFileSync(path.join(local, "package.json"), "utf8")).version === VERSION) return local; } catch (_) {}
  const cache = path.join(os.homedir(), ".cache/cbz-three", VERSION);
  const pkg = path.join(cache, "package");
  if (existsSync(path.join(pkg, "package.json"))) return pkg;
  mkdirSync(cache, { recursive: true });
  console.log(`fetching three@${VERSION} into ${cache}`);
  const tgz = execFileSync("npm", ["pack", `three@${VERSION}`, "--silent"], { cwd: cache, encoding: "utf8" }).trim().split("\n").pop();
  execFileSync("tar", ["xzf", tgz], { cwd: cache });
  return pkg;
}

/* [file (relative to the package), find, replace, expected count, why] */
const PATCHES = [
  // ---- A POOL'S OWN END + FAST DIRECT MATRIX UPLOADS (core/sight.js CBZ.softEdge) ----
  // Bypass 4 p_uniforms.map[name] hash lookups per draw and upload per-draw
  // modelViewMatrix / normalMatrix directly without megamorphic arraysEqual /
  // copyArray (Xi) cache thrash (which misses ~99% of consecutive draws).
  ["build/three.module.js",
    "\t\t\tp_uniforms.setValue( _gl, 'modelViewMatrix', object.modelViewMatrix );\n\t\t\tp_uniforms.setValue( _gl, 'normalMatrix', object.normalMatrix );\n\t\t\tp_uniforms.setValue( _gl, 'modelMatrix', object.matrixWorld );\n",
    "\t\t\tif ( p_uniforms._mv !== undefined ) _cbzUploadM4( _gl, p_uniforms._mv.addr, object.modelViewMatrix.elements );\n\t\t\tif ( p_uniforms._nm !== undefined ) _cbzUploadM3( _gl, p_uniforms._nm.addr, object.normalMatrix.elements );\n\t\t\tif ( p_uniforms._mm !== undefined ) p_uniforms._mm.setValue( _gl, object.matrixWorld );\n\t\t\tif ( p_uniforms._cs !== undefined ) p_uniforms._cs.setValue( _gl, globalThis.__cbzSoft( object ) ); // CBZ: direct refs + fast matrix upload\n", 1, "a pool's own end + fast matrix uniforms"],
  ["build/three.module.js",
    "\t\t// Sort uniforms to prioritize shadow samplers first (for optimal texture unit allocation)\n",
    "\t\tthis._mv = this.map.modelViewMatrix; this._nm = this.map.normalMatrix; this._mm = this.map.modelMatrix; this._cs = this.map.cbzSoft; this._pm = this.map.projectionMatrix; this._vm = this.map.viewMatrix; this._io = this.map.isOrthographic; this._rs = this.map.receiveShadow; this._tme = this.map.toneMappingExposure; this._ssm = this.map.sunShadowMap; this._dsm = this.map.directionalShadowMap; this._spm = this.map.spotShadowMap; this._psm = this.map.pointShadowMap; this._cp = this.map.cameraPosition; // CBZ: direct per-draw uniform refs\n\n\t\t// Sort uniforms to prioritize shadow samplers first (for optimal texture unit allocation)\n", 1, "WebGLUniforms: direct per-draw refs"],
  // ---- ROUND 2 CPU RENDER LOOP + EARLY-Z / SMOKE PROGRAM FLAGS ----
  // 1) Guard normalMatrix.getNormalMatrix on unlit materials & fast-path rigid/uniform-scale 3x3
  ["build/three.module.js",
    "\t\t\tobject.modelViewMatrix.multiplyMatrices( camera.matrixWorldInverse, object.matrixWorld );\n\t\t\tobject.normalMatrix.getNormalMatrix( object.modelViewMatrix );\n",
    "\t\t\tobject.modelViewMatrix.multiplyMatrices( camera.matrixWorldInverse, object.matrixWorld );\n\t\t\tif ( ! material.isMeshBasicMaterial && ! material.isLineBasicMaterial && ! material.isPointsMaterial && ! material.isSpriteMaterial ) object.normalMatrix.getNormalMatrix( object.modelViewMatrix ); // CBZ: skip 3x3 cofactor inverse on unlit draws\n", 1, "renderObject: skip getNormalMatrix on unlit"],
  ["build/three.core.js",
    "\tgetNormalMatrix( matrix4 ) {\n\n\t\treturn this.setFromMatrix4( matrix4 ).invert().transpose();\n\n\t}",
    "\tgetNormalMatrix( matrix4 ) { // CBZ: orthonormal/uniform-scale fast path avoids 3x3 cofactor inverse on ~100% of rigid draws\n\t\tconst me = matrix4.elements;\n\t\tconst a = me[ 0 ], b = me[ 1 ], c = me[ 2 ], d = me[ 4 ], e = me[ 5 ], f = me[ 6 ], g = me[ 8 ], h = me[ 9 ], i = me[ 10 ];\n\t\tconst s0 = a * a + b * b + c * c, s1 = d * d + e * e + f * f, s2 = g * g + h * h + i * i;\n\t\tif ( s0 > 1e-8 && Math.abs( s1 - s0 ) < s0 * 1e-4 && Math.abs( s2 - s0 ) < s0 * 1e-4 &&\n\t\t\tMath.abs( a * d + b * e + c * f ) < s0 * 1e-4 &&\n\t\t\tMath.abs( a * g + b * h + c * i ) < s0 * 1e-4 &&\n\t\t\tMath.abs( d * g + e * h + f * i ) < s0 * 1e-4 ) {\n\t\t\tconst te = this.elements;\n\t\t\tif ( Math.abs( s0 - 1 ) < 1e-4 ) {\n\t\t\t\tte[ 0 ] = a; te[ 1 ] = b; te[ 2 ] = c;\n\t\t\t\tte[ 3 ] = d; te[ 4 ] = e; te[ 5 ] = f;\n\t\t\t\tte[ 6 ] = g; te[ 7 ] = h; te[ 8 ] = i;\n\t\t\t} else {\n\t\t\t\tconst inv = 1 / s0;\n\t\t\t\tte[ 0 ] = a * inv; te[ 1 ] = b * inv; te[ 2 ] = c * inv;\n\t\t\t\tte[ 3 ] = d * inv; te[ 4 ] = e * inv; te[ 5 ] = f * inv;\n\t\t\t\tte[ 6 ] = g * inv; te[ 7 ] = h * inv; te[ 8 ] = i * inv;\n\t\t\t}\n\t\t\treturn this;\n\t\t}\n\t\treturn this.setFromMatrix4( matrix4 ).invert().transpose();\n\t}", 1, "Matrix3.getNormalMatrix: rigid fast path"],
  // 2) Bypass WeakMap.get in WebGLProperties & WebGLObjects (prototype-twin safe via _cbzPK === object)
  ["build/three.module.js",
    "function WebGLProperties() {\n\n\tlet properties = new WeakMap();\n\n\tfunction has( object ) {\n\n\t\treturn properties.has( object );\n\n\t}\n\n\tfunction get( object ) {\n\n\t\tlet map = properties.get( object );\n\n\t\tif ( map === undefined ) {\n\n\t\t\tmap = {};\n\t\t\tproperties.set( object, map );\n\n\t\t}\n\n\t\treturn map;\n\n\t}\n\n\tfunction remove( object ) {\n\n\t\tproperties.delete( object );\n\n\t}\n\n\tfunction update( object, key, value ) {\n\n\t\tproperties.get( object )[ key ] = value;\n\n\t}\n\n\tfunction dispose() {\n\n\t\tproperties = new WeakMap();\n\n\t}",
    "function WebGLProperties() { // CBZ: direct own-slot fast path (prototype-twin & multi-renderer safe)\n\n\tlet properties = new WeakMap();\n\tlet owner = {};\n\n\tfunction has( object ) {\n\n\t\tif ( object._cbzPO === owner && object._cbzPK === object ) return true;\n\t\treturn properties.has( object );\n\n\t}\n\n\tfunction get( object ) {\n\n\t\tif ( object._cbzPO === owner && object._cbzPK === object ) return object._cbzPM;\n\n\t\tlet map = properties.get( object );\n\n\t\tif ( map === undefined ) {\n\n\t\t\tmap = {};\n\t\t\tproperties.set( object, map );\n\n\t\t}\n\n\t\tif ( object._cbzPK !== object ) { object._cbzPO = owner; object._cbzPK = object; object._cbzPM = map; }\n\t\treturn map;\n\n\t}\n\n\tfunction remove( object ) {\n\n\t\tif ( object._cbzPO === owner && object._cbzPK === object ) { object._cbzPO = undefined; object._cbzPK = undefined; object._cbzPM = undefined; }\n\t\tproperties.delete( object );\n\n\t}\n\n\tfunction update( object, key, value ) {\n\n\t\tget( object )[ key ] = value;\n\n\t}\n\n\tfunction dispose() {\n\n\t\tproperties = new WeakMap();\n\t\towner = {};\n\n\t}", 1, "WebGLProperties: direct fast-path slot"],
  ["build/three.module.js",
    "function WebGLObjects( gl, geometries, attributes, bindingStates, info ) {\n\n\tlet updateMap = new WeakMap();\n\n\tfunction update( object ) {\n\n\t\tconst frame = info.render.frame;\n\n\t\tconst geometry = object.geometry;\n\t\tconst buffergeometry = geometries.get( object, geometry );\n\n\t\t// Update once per frame\n\n\t\tif ( updateMap.get( buffergeometry ) !== frame ) {\n\n\t\t\tgeometries.update( buffergeometry );\n\n\t\t\tupdateMap.set( buffergeometry, frame );\n\n\t\t}\n\n\t\tif ( object.isInstancedMesh ) {\n\n\t\t\tif ( object.hasEventListener( 'dispose', onInstancedMeshDispose ) === false ) {\n\n\t\t\t\tobject.addEventListener( 'dispose', onInstancedMeshDispose );\n\n\t\t\t}\n\n\t\t\tif ( updateMap.get( object ) !== frame ) {\n\n\t\t\t\tattributes.update( object.instanceMatrix, gl.ARRAY_BUFFER );\n\n\t\t\t\tif ( object.instanceColor !== null ) {\n\n\t\t\t\t\tattributes.update( object.instanceColor, gl.ARRAY_BUFFER );\n\n\t\t\t\t}\n\n\t\t\t\tupdateMap.set( object, frame );\n\n\t\t\t}\n\n\t\t}\n\n\t\tif ( object.isSkinnedMesh ) {\n\n\t\t\tconst skeleton = object.skeleton;\n\n\t\t\tif ( updateMap.get( skeleton ) !== frame ) {\n\n\t\t\t\tskeleton.update();\n\n\t\t\t\tupdateMap.set( skeleton, frame );\n\n\t\t\t}\n\n\t\t}\n\n\t\treturn buffergeometry;\n\n\t}\n\n\tfunction dispose() {\n\n\t\tupdateMap = new WeakMap();\n\n\t}\n\n\tfunction onInstancedMeshDispose( event ) {\n\n\t\tconst instancedMesh = event.target;\n\n\t\tinstancedMesh.removeEventListener( 'dispose', onInstancedMeshDispose );",
    "function WebGLObjects( gl, geometries, attributes, bindingStates, info ) { // CBZ: direct frame stamp skips geometries.get hash, WeakMap.get & hasEventListener per draw\n\n\tlet updateMap = new WeakMap();\n\tlet _objOwner = {};\n\tconst instances = new FinalizationRegistry( ( id ) => bindingStates.releaseStatesOfObject( { isInstancedMesh: true, id } ) );\n\n\tfunction update( object ) {\n\n\t\tconst frame = info.render.frame;\n\n\t\tconst geometry = object.geometry;\n\t\tlet buffergeometry = geometry;\n\n\t\tif ( geometry._cbzUpdO === _objOwner ) {\n\n\t\t\tif ( geometry._cbzUpdF !== frame ) {\n\n\t\t\t\t_cbzCard.g = geometry; _cbzCard.o = null; _cbzCard.w = object;\n\t\t\t\tgeometries.update( geometry );\n\t\t\t\tgeometry._cbzUpdF = frame;\n\n\t\t\t} else if ( ! object.isInstancedMesh && ! object.isSkinnedMesh ) {\n\n\t\t\t\treturn geometry;\n\n\t\t\t}\n\n\t\t} else {\n\n\t\t\tbuffergeometry = geometries.get( object, geometry );\n\n\t\t\tif ( updateMap.get( buffergeometry ) !== frame ) {\n\n\t\t\t\t_cbzCard.g = buffergeometry; _cbzCard.o = null; _cbzCard.w = object;\n\t\t\t\tgeometries.update( buffergeometry );\n\n\t\t\t\tif ( buffergeometry._cbzUpdO === undefined ) { buffergeometry._cbzUpdO = _objOwner; buffergeometry._cbzUpdF = frame; }\n\t\t\t\telse updateMap.set( buffergeometry, frame );\n\n\t\t\t}\n\n\t\t}\n\n\t\tif ( object.isInstancedMesh ) {\n\n\t\t\tif ( object._cbzDispO !== _objOwner ) {\n\n\t\t\t\tif ( object.hasEventListener( 'dispose', onInstancedMeshDispose ) === false ) {\n\n\t\t\t\t\tobject.addEventListener( 'dispose', onInstancedMeshDispose );\n\n\t\t\t\t}\n\t\t\t\tinstances.register( object, object.id, object );\n\t\t\t\tobject._cbzDispO = _objOwner;\n\n\t\t\t}\n\n\t\t\tif ( object._cbzUpdO === _objOwner ? object._cbzUpdF !== frame : updateMap.get( object ) !== frame ) {\n\n\t\t\t\tattributes.update( object.instanceMatrix, gl.ARRAY_BUFFER );\n\n\t\t\t\tif ( object.instanceColor !== null ) {\n\n\t\t\t\t\tattributes.update( object.instanceColor, gl.ARRAY_BUFFER );\n\n\t\t\t\t}\n\n\t\t\t\tif ( object._cbzUpdO === undefined || object._cbzUpdO === _objOwner ) { object._cbzUpdO = _objOwner; object._cbzUpdF = frame; }\n\t\t\t\telse updateMap.set( object, frame );\n\n\t\t\t}\n\n\t\t}\n\n\t\tif ( object.isSkinnedMesh ) {\n\n\t\t\tconst skeleton = object.skeleton;\n\n\t\t\tif ( skeleton._cbzUpdO === _objOwner ? skeleton._cbzUpdF !== frame : updateMap.get( skeleton ) !== frame ) {\n\n\t\t\t\tskeleton.update();\n\n\t\t\t\tif ( skeleton._cbzUpdO === undefined || skeleton._cbzUpdO === _objOwner ) { skeleton._cbzUpdO = _objOwner; skeleton._cbzUpdF = frame; }\n\t\t\t\telse updateMap.set( skeleton, frame );\n\n\t\t\t}\n\n\t\t}\n\n\t\treturn buffergeometry;\n\n\t}\n\n\tfunction dispose() {\n\n\t\tupdateMap = new WeakMap();\n\t\t_objOwner = {};\n\n\t}\n\n\tfunction onInstancedMeshDispose( event ) {\n\n\t\tconst instancedMesh = event.target;\n\n\t\tinstancedMesh.removeEventListener( 'dispose', onInstancedMeshDispose );\n\t\tinstances.unregister( instancedMesh );\n\t\tif ( instancedMesh._cbzDispO === _objOwner ) instancedMesh._cbzDispO = undefined;\n\t\tif ( instancedMesh._cbzUpdO === _objOwner ) instancedMesh._cbzUpdO = undefined;", 1, "WebGLObjects.update: direct frame stamp"],
  ["build/three.module.js",
    "\t\tgeometry.removeEventListener( 'dispose', onGeometryDispose );\n\n\t\tdelete geometries[ geometry.id ];",
    "\t\tgeometry.removeEventListener( 'dispose', onGeometryDispose );\n\t\tgeometry._cbzUpdO = undefined;\n\t\tgeometry._cbzUpdF = undefined;\n\n\t\tif ( geometries[ geometry.id ] !== undefined ) info.memory.geometries --;\n\t\tdelete geometries[ geometry.id ];", 1, "WebGLGeometries.destroyGeometry: clear _cbzUpdO"],
  // A shape or an instanced mesh that is let go of without dispose() takes its vertex arrays along.
  // (Their states name it by its id, saveCache below: holding it, they kept it, its arrays and its buffers for good.)
  ["build/three.module.js",
    "\tconst registry = new FinalizationRegistry( ( id ) => delete geometries[ id ] );",
    "\tconst registry = new FinalizationRegistry( ( id ) => {\n\n\t\tif ( geometries[ id ] !== undefined ) info.memory.geometries --;\n\t\tdelete geometries[ id ];\n\t\tbindingStates.releaseStatesOfGeometry( { id } );\n\n\t} );", 1, "WebGLGeometries: a collected shape's states"],
  ["build/three.module.js",
    "\t\t//\n\n\t\tinfo.memory.geometries --;\n\n\t}\n\n\tfunction get( object, geometry ) {",
    "\t}\n\n\tfunction get( object, geometry ) {", 1, "WebGLGeometries: only what was counted is counted off"],
  // 3) Inline Frustum.intersectsObject + unit-scale fast path (skips Sphere.copy & Math.sqrt on unit matrices)
  ["build/three.core.js",
    "\tintersectsObject( object ) {\n\n\t\tif ( object.boundingSphere !== undefined ) {\n\n\t\t\tif ( object.boundingSphere === null ) object.computeBoundingSphere();\n\n\t\t\t_sphere$3.copy( object.boundingSphere ).applyMatrix4( object.matrixWorld );\n\n\t\t} else {\n\n\t\t\tconst geometry = object.geometry;\n\n\t\t\tif ( geometry.boundingSphere === null ) geometry.computeBoundingSphere();\n\n\t\t\t_sphere$3.copy( geometry.boundingSphere ).applyMatrix4( object.matrixWorld );\n\n\t\t}\n\n\t\treturn this.intersectsSphere( _sphere$3 );\n\n\t}",
    "\tintersectsObject( object ) { // CBZ: inline sphere transform, unit-scale fast path & unrolled 6 planes (skips sqrt/copy/loop)\n\t\tlet bs = object.boundingSphere;\n\t\tif ( bs !== undefined ) {\n\t\t\tif ( bs === null ) { object.computeBoundingSphere(); bs = object.boundingSphere; }\n\t\t} else {\n\t\t\tconst g = object.geometry;\n\t\t\tif ( g.boundingSphere === null ) g.computeBoundingSphere();\n\t\t\tbs = g.boundingSphere;\n\t\t}\n\t\tconst e = object.matrixWorld.elements, c = bs.center;\n\t\tconst cx = c.x, cy = c.y, cz = c.z;\n\t\tconst wx = e[ 0 ] * cx + e[ 4 ] * cy + e[ 8 ] * cz + e[ 12 ];\n\t\tconst wy = e[ 1 ] * cx + e[ 5 ] * cy + e[ 9 ] * cz + e[ 13 ];\n\t\tconst wz = e[ 2 ] * cx + e[ 6 ] * cy + e[ 10 ] * cz + e[ 14 ];\n\t\tconst sx = e[ 0 ] * e[ 0 ] + e[ 1 ] * e[ 1 ] + e[ 2 ] * e[ 2 ];\n\t\tconst sy = e[ 4 ] * e[ 4 ] + e[ 5 ] * e[ 5 ] + e[ 6 ] * e[ 6 ];\n\t\tconst sz = e[ 8 ] * e[ 8 ] + e[ 9 ] * e[ 9 ] + e[ 10 ] * e[ 10 ];\n\t\tconst m = sx > sy ? ( sx > sz ? sx : sz ) : ( sy > sz ? sy : sz );\n\t\tconst negR = - bs.radius * ( Math.abs( m - 1 ) < 1e-4 ? 1 : Math.sqrt( m ) );\n\t\tconst pl = this.planes;\n\t\tlet p = pl[ 0 ], n = p.normal;\n\t\tif ( n.x * wx + n.y * wy + n.z * wz + p.constant < negR ) return false;\n\t\tp = pl[ 1 ]; n = p.normal;\n\t\tif ( n.x * wx + n.y * wy + n.z * wz + p.constant < negR ) return false;\n\t\tp = pl[ 2 ]; n = p.normal;\n\t\tif ( n.x * wx + n.y * wy + n.z * wz + p.constant < negR ) return false;\n\t\tp = pl[ 3 ]; n = p.normal;\n\t\tif ( n.x * wx + n.y * wy + n.z * wz + p.constant < negR ) return false;\n\t\tp = pl[ 4 ]; n = p.normal;\n\t\tif ( n.x * wx + n.y * wy + n.z * wz + p.constant < negR ) return false;\n\t\tp = pl[ 5 ]; n = p.normal;\n\t\treturn ! ( n.x * wx + n.y * wy + n.z * wz + p.constant < negR );\n\t}", 1, "Frustum.intersectsObject: inlined unit-scale fast path + unrolled planes"],
  // 4) Direct uniform refs in setProgram + cached _cbzFlipCW on static meshes in renderBufferDirect
  ["build/three.module.js",
    "\t\t\tconst frontFaceCW = ( object.isMesh && object.matrixWorld.determinantAffine() < 0 );\n",
    "\t\t\tlet frontFaceCW = false;\n\t\t\tif ( object.isMesh ) { // CBZ: cache determinantAffine sign on frozen static meshes\n\t\t\t\tif ( object.matrixAutoUpdate === false && object.matrixWorldNeedsUpdate === false ) {\n\t\t\t\t\tif ( object._cbzFlipCW === undefined ) object._cbzFlipCW = object.matrixWorld.determinantAffine() < 0;\n\t\t\t\t\tfrontFaceCW = object._cbzFlipCW;\n\t\t\t\t} else {\n\t\t\t\t\tfrontFaceCW = object.matrixWorld.determinantAffine() < 0;\n\t\t\t\t\tif ( object._cbzFlipCW !== undefined ) object._cbzFlipCW = undefined;\n\t\t\t\t}\n\t\t\t}\n", 1, "renderBufferDirect: cache determinantAffine on static meshes"],
  ["build/three.module.js",
    "\t\t\t\tp_uniforms.setValue( _gl, 'projectionMatrix', camera.projectionMatrix );\n\n\t\t\t\tp_uniforms.setValue( _gl, 'viewMatrix', camera.matrixWorldInverse );\n",
    "\t\t\t\tif ( p_uniforms._pm !== undefined ) p_uniforms._pm.setValue( _gl, camera.projectionMatrix );\n\t\t\t\tif ( p_uniforms._vm !== undefined ) p_uniforms._vm.setValue( _gl, camera.matrixWorldInverse ); // CBZ: direct refs\n", 1, "setProgram: direct projectionMatrix/viewMatrix"],
  ["build/three.module.js",
    "\t\t\t\tconst uCamPos = p_uniforms.map.cameraPosition;\n",
    "\t\t\t\tconst uCamPos = p_uniforms._cp; // CBZ: direct cameraPosition ref\n", 1, "setProgram: direct cameraPosition ref"],
  ["build/three.module.js",
    "\t\t\t\t\tp_uniforms.setValue( _gl, 'isOrthographic', camera.isOrthographicCamera === true );\n",
    "\t\t\t\t\tif ( p_uniforms._io !== undefined ) p_uniforms._io.setValue( _gl, camera.isOrthographicCamera === true );\n", 1, "setProgram: direct isOrthographic"],
  ["build/three.module.js",
    "\t\t\t\t\tp_uniforms.setValue( _gl, 'sunShadowMap', lights.state.sunShadowMap, textures );\n\n\t\t\t\t}\n\n\t\t\t\tif ( lights.state.directionalShadowMap.length > 0 ) {\n\n\t\t\t\t\tp_uniforms.setValue( _gl, 'directionalShadowMap', lights.state.directionalShadowMap, textures );\n\n\t\t\t\t}\n\n\t\t\t\tif ( lights.state.spotShadowMap.length > 0 ) {\n\n\t\t\t\t\tp_uniforms.setValue( _gl, 'spotShadowMap', lights.state.spotShadowMap, textures );\n\n\t\t\t\t}\n\n\t\t\t\tif ( lights.state.pointShadowMap.length > 0 ) {\n\n\t\t\t\t\tp_uniforms.setValue( _gl, 'pointShadowMap', lights.state.pointShadowMap, textures );",
    "\t\t\t\t\tif ( p_uniforms._ssm !== undefined ) p_uniforms._ssm.setValue( _gl, lights.state.sunShadowMap, textures );\n\n\t\t\t\t}\n\n\t\t\t\tif ( lights.state.directionalShadowMap.length > 0 ) {\n\n\t\t\t\t\tif ( p_uniforms._dsm !== undefined ) p_uniforms._dsm.setValue( _gl, lights.state.directionalShadowMap, textures );\n\n\t\t\t\t}\n\n\t\t\t\tif ( lights.state.spotShadowMap.length > 0 ) {\n\n\t\t\t\t\tif ( p_uniforms._spm !== undefined ) p_uniforms._spm.setValue( _gl, lights.state.spotShadowMap, textures );\n\n\t\t\t\t}\n\n\t\t\t\tif ( lights.state.pointShadowMap.length > 0 ) {\n\n\t\t\t\t\tif ( p_uniforms._psm !== undefined ) p_uniforms._psm.setValue( _gl, lights.state.pointShadowMap, textures );", 1, "setProgram: direct shadowMap refs"],
  ["build/three.module.js",
    "\t\t\t\tmaterialProperties.receiveShadow = object.receiveShadow;\n\t\t\t\tp_uniforms.setValue( _gl, 'receiveShadow', object.receiveShadow );\n",
    "\t\t\t\tmaterialProperties.receiveShadow = object.receiveShadow;\n\t\t\t\tif ( p_uniforms._rs !== undefined ) p_uniforms._rs.setValue( _gl, object.receiveShadow );\n", 1, "setProgram: direct receiveShadow"],
  ["build/three.module.js",
    "\t\t\t\tp_uniforms.setValue( _gl, 'toneMappingExposure', _this.toneMappingExposure );\n",
    "\t\t\t\tif ( p_uniforms._tme !== undefined && ( refreshProgram || program.cbzTME !== _this.toneMappingExposure ) ) { p_uniforms._tme.setValue( _gl, _this.toneMappingExposure ); program.cbzTME = _this.toneMappingExposure; }\n", 1, "setProgram: direct toneMappingExposure (cached per program)"],
  // 5) Fast WebGLShadowMap.getDepthMaterial for plain opaque casters (skip 14 redundant property writes)
  ["build/three.module.js",
    "\t\tresult.visible = material.visible;\n\t\tresult.wireframe = material.wireframe;\n\n\t\tif ( type === VSMShadowMap ) {\n\n\t\t\tresult.side = ( material.shadowSide !== null ) ? material.shadowSide : material.side;\n\n\t\t} else {\n\n\t\t\tresult.side = ( material.shadowSide !== null ) ? material.shadowSide : shadowSide[ material.side ];\n\n\t\t}\n\n\t\tresult.alphaMap = material.alphaMap;\n\t\tresult.alphaTest = ( material.alphaToCoverage === true ) ? 0.5 : material.alphaTest; // approximate alphaToCoverage by using a fixed alphaTest value\n\t\tresult.map = material.map;\n\n\t\tresult.clipShadows = material.clipShadows;\n\t\tresult.clippingPlanes = material.clippingPlanes;\n\t\tresult.clipIntersection = material.clipIntersection;\n\n\t\tresult.displacementMap = material.displacementMap;\n\t\tresult.displacementScale = material.displacementScale;\n\t\tresult.displacementBias = material.displacementBias;\n\n\t\tresult.wireframeLinewidth = material.wireframeLinewidth;\n\t\tresult.linewidth = material.linewidth;",
    "\t\tconst wantSide = ( material.shadowSide !== null ) ? material.shadowSide : ( type === VSMShadowMap ? material.side : shadowSide[ material.side ] );\n\t\tif ( result === _depthMaterial && ! material.wireframe && material.alphaTest === 0 && material.alphaToCoverage !== true && ! material.clipShadows && ! material.displacementMap ) { // CBZ: fast plain opaque depth caster\n\t\t\tif ( result.visible !== true ) result.visible = true;\n\t\t\tif ( result.wireframe !== false ) result.wireframe = false;\n\t\t\tif ( result.side !== wantSide ) result.side = wantSide;\n\t\t\tif ( result.alphaMap !== null ) result.alphaMap = null;\n\t\t\tif ( result.alphaTest !== 0 ) result.alphaTest = 0;\n\t\t\tif ( result.map !== null ) result.map = null;\n\t\t\tif ( result.clipShadows !== false ) { result.clipShadows = false; result.clippingPlanes = null; result.clipIntersection = false; }\n\t\t\tif ( result.displacementMap !== null ) { result.displacementMap = null; result.displacementScale = 1; result.displacementBias = 0; }\n\t\t} else {\n\t\t\tresult.visible = material.visible;\n\t\t\tresult.wireframe = material.wireframe;\n\t\t\tresult.side = wantSide;\n\t\t\tresult.alphaMap = material.alphaMap;\n\t\t\tresult.alphaTest = ( material.alphaToCoverage === true ) ? 0.5 : material.alphaTest;\n\t\t\tresult.map = material.map;\n\t\t\tresult.clipShadows = material.clipShadows;\n\t\t\tresult.clippingPlanes = material.clippingPlanes;\n\t\t\tresult.clipIntersection = material.clipIntersection;\n\t\t\tresult.displacementMap = material.displacementMap;\n\t\t\tresult.displacementScale = material.displacementScale;\n\t\t\tresult.displacementBias = material.displacementBias;\n\t\t\tresult.wireframeLinewidth = material.wireframeLinewidth;\n\t\t\tresult.linewidth = material.linewidth;\n\t\t}", 1, "WebGLShadowMap.getDepthMaterial: fast plain opaque caster"],
  // 6) Fragment shader Early-Z / HSR (USE_INSTANCING/SKINNING/BATCHING + global CBZ_MASK_ACTIVE)
  ["build/three.module.js",
    "\t\t\tparameters.useFog && parameters.fog ? '#define USE_FOG' : '',\n\t\t\tparameters.useFog && parameters.fogExp2 ? '#define FOG_EXP2' : '',\n\n\t\t\tparameters.alphaToCoverage ? '#define ALPHA_TO_COVERAGE' : '',\n",
    "\t\t\tparameters.instancing ? '#define USE_INSTANCING' : '',\n\t\t\tparameters.skinning ? '#define USE_SKINNING' : '',\n\t\t\tparameters.batching ? '#define USE_BATCHING' : '',\n\t\t\t( parameters.cbzFragFlags & 1 ) ? '#define CBZ_MASK_ACTIVE 1' : '',\n\t\t\tparameters.useFog && parameters.fog ? '#define USE_FOG' : '',\n\t\t\tparameters.useFog && parameters.fogExp2 ? '#define FOG_EXP2' : '',\n\n\t\t\tparameters.alphaToCoverage ? '#define ALPHA_TO_COVERAGE' : '',\n", 1, "WebGLProgram prefixFragment: instancing/skinning/batching + cbzFragFlags"],
  ["build/three.module.js",
    "\t\t\tcustomProgramCacheKey: material.customProgramCacheKey()\n\n\t\t};",
    "\t\t\tcbzFragFlags: _cbzMaskBit( material, scene, object ), // CBZ: Early-Z mask gate\n\t\t\tcustomProgramCacheKey: material.customProgramCacheKey()\n\n\t\t};", 1, "WebGLPrograms.getParameters: cbzFragFlags"],
  ["build/three.module.js",
    "\tfunction getProgramCacheKeyParameters( array, parameters ) {\n\n\t\tarray.push( parameters.precision );",
    "\tfunction getProgramCacheKeyParameters( array, parameters ) {\n\n\t\tarray.push( parameters.precision );\n\t\tarray.push( parameters.cbzFragFlags ); // CBZ", 1, "WebGLPrograms.getProgramCacheKey: cbzFragFlags"],
  ["build/three.module.js",
    "\t\t\t\t} else if ( materialProperties.envMap !== envMap ) {\n\n\t\t\t\t\tneedsProgramChange = true;\n",
    "\t\t\t\t} else if ( materialProperties.envMap !== envMap ) {\n\n\t\t\t\t\tneedsProgramChange = true;\n\n\t\t\t\t} else if ( materialProperties._cbzFF !== _cbzMaskBit( material, scene, object ) ) {\n\n\t\t\t\t\tneedsProgramChange = true;\n", 1, "setProgram: detect cbzFragFlags change"],
  ["build/three.module.js",
    "\tfunction refreshTransformUniform( map, uniform ) {\n\n\t\tif ( map.matrixAutoUpdate === true ) {\n\n\t\t\tmap.updateMatrix();\n\n\t\t}\n\n\t\tuniform.value.copy( map.matrix );\n\n\t}",
    "\tfunction refreshTransformUniform( map, uniform ) { // CBZ: skip updateMatrix() & Matrix3.copy() when uv transform unchanged\n\n\t\tif ( map.matrixAutoUpdate === true ) {\n\n\t\t\tconst ox = map.offset.x, oy = map.offset.y, rx = map.repeat.x, ry = map.repeat.y, cx = map.center.x, cy = map.center.y, rot = map.rotation;\n\t\t\tif ( map._cbzOx !== ox || map._cbzOy !== oy || map._cbzRx !== rx || map._cbzRy !== ry || map._cbzCx !== cx || map._cbzCy !== cy || map._cbzRot !== rot ) {\n\n\t\t\t\tmap.updateMatrix();\n\t\t\t\tmap._cbzOx = ox; map._cbzOy = oy; map._cbzRx = rx; map._cbzRy = ry; map._cbzCx = cx; map._cbzCy = cy; map._cbzRot = rot;\n\t\t\t\tmap._cbzMatV = ( map._cbzMatV | 0 ) + 1;\n\n\t\t\t}\n\n\t\t\tif ( uniform._cbzMatSrc !== map || uniform._cbzMatV !== map._cbzMatV ) {\n\n\t\t\t\tuniform.value.copy( map.matrix );\n\t\t\t\tuniform._cbzMatSrc = map;\n\t\t\t\tuniform._cbzMatV = map._cbzMatV;\n\n\t\t\t}\n\n\t\t} else {\n\n\t\t\tuniform.value.copy( map.matrix );\n\t\t\tuniform._cbzMatSrc = null;\n\n\t\t}\n\n\t}", 1, "WebGLMaterials.refreshTransformUniform: skip unchanged uv transforms"],
  ["build/three.module.js",
    "class StructuredUniform {\n\n\tconstructor( id ) {\n\n\t\tthis.id = id;\n\n\t\tthis.seq = [];\n\t\tthis.map = {};\n\n\t}\n\n\tsetValue( gl, value, textures ) {\n\n\t\tconst seq = this.seq;\n\n\t\tfor ( let i = 0, n = seq.length; i !== n; ++ i ) {\n\n\t\t\tconst u = seq[ i ];\n\t\t\tu.setValue( gl, value[ u.id ], textures );\n\n\t\t}\n\n\t}\n\n}\n",
    "class StructuredUniform {\n\n\tconstructor( id ) {\n\n\t\tthis.id = id;\n\n\t\tthis.seq = [];\n\t\tthis.map = {};\n\t\tthis._cbzFlat = undefined;\n\t\tthis._cbzFlatLen = - 1;\n\n\t}\n\n\tsetValue( gl, value, textures ) { // CBZ: flatten 2-level arrays of structs (lights) to skip recursive .setValue calls\n\n\t\tconst seq = this.seq;\n\t\tconst n = seq.length;\n\t\tlet flat = this._cbzFlat;\n\n\t\tif ( this._cbzFlatLen !== n ) {\n\n\t\t\tflat = null;\n\t\t\tif ( n > 0 && seq[ 0 ].seq !== undefined ) {\n\n\t\t\t\tconst arr = [];\n\t\t\t\tlet ok = true;\n\t\t\t\tfor ( let i = 0; i < n && ok; i ++ ) {\n\n\t\t\t\t\tconst c = seq[ i ];\n\t\t\t\t\tconst cseq = c.seq;\n\t\t\t\t\tif ( cseq === undefined ) { ok = false; break; }\n\t\t\t\t\tconst cid = c.id;\n\t\t\t\t\tfor ( let j = 0, m = cseq.length; j < m; j ++ ) {\n\n\t\t\t\t\t\tconst leaf = cseq[ j ];\n\t\t\t\t\t\tif ( leaf.seq !== undefined ) { ok = false; break; }\n\t\t\t\t\t\tarr.push( cid, leaf.id, leaf );\n\n\t\t\t\t\t}\n\n\t\t\t\t}\n\t\t\t\tif ( ok && arr.length > 0 ) flat = arr;\n\n\t\t\t}\n\t\t\tthis._cbzFlat = flat;\n\t\t\tthis._cbzFlatLen = n;\n\n\t\t}\n\n\t\tif ( flat !== null ) {\n\n\t\t\tlet curIdx = flat[ 0 ];\n\t\t\tlet curObj = value[ curIdx ];\n\t\t\tfor ( let i = 0, fl = flat.length; i < fl; i += 3 ) {\n\n\t\t\t\tconst idx = flat[ i ];\n\t\t\t\tif ( idx !== curIdx ) {\n\n\t\t\t\t\tcurIdx = idx;\n\t\t\t\t\tcurObj = value[ idx ];\n\n\t\t\t\t}\n\t\t\t\tflat[ i + 2 ].setValue( gl, curObj[ flat[ i + 1 ] ], textures );\n\n\t\t\t}\n\t\t\treturn;\n\n\t\t}\n\n\t\tfor ( let i = 0; i !== n; ++ i ) {\n\n\t\t\tconst u = seq[ i ];\n\t\t\tu.setValue( gl, value[ u.id ], textures );\n\n\t\t}\n\n\t}\n\n}\n", 1, "StructuredUniform.setValue: flatten 2-level arrays of structs"],
  ["build/three.core.js",
    "\t\tthis.matrix = new Matrix3();\n",
    "\t\tthis.matrix = new Matrix3();\n\t\tthis._cbzOx = this._cbzOy = this._cbzRx = this._cbzRy = this._cbzCx = this._cbzCy = this._cbzRot = NaN;\n\t\tthis._cbzMatV = 0;\n", 1, "Texture: one shape (uv transform cache)"],
  // 7) Fast projectObject (inlined layers.mask, Group _cbzView frustum cull, inline _cbzOnStand fast-stamp, Mesh-first dispatch, inlined frustum + sortZ reuse, skip hidden/empty child loops)
  ["build/three.module.js",
    "\tfunction projectObject( object, camera, groupOrder, sortObjects ) {\n\n\t\t\tif ( object.visible === false ) return;\n\n\t\t\tconst visible = object.layers.test( camera.layers );\n\n\t\t\tif ( visible ) {\n\n\t\t\t\tif ( object.isGroup ) {\n\n\t\t\t\t\tgroupOrder = object.renderOrder;\n\n\t\t\t\t} else if ( object.isLOD ) {\n\n\t\t\t\t\tif ( object.autoUpdate === true ) object.update( camera );\n\n\t\t\t\t} else if ( object.isLight ) {\n\n\t\t\t\t\tcurrentRenderState.pushLight( object );\n\n\t\t\t\t\tif ( object.castShadow ) {\n\n\t\t\t\t\t\tcurrentRenderState.pushShadow( object );\n\n\t\t\t\t\t}\n\n\t\t\t\t} else if ( object.isSprite ) {\n\n\t\t\t\t\tconst frustum = camera.isArrayCamera ? _frustumArray : _frustum;\n\n\t\t\t\t\tif ( ! object.frustumCulled || object.intersectsFrustum( frustum ) ) {\n\n\t\t\t\t\t\tif ( sortObjects ) {\n\n\t\t\t\t\t\t\t_vector4.setFromMatrixPosition( object.matrixWorld )\n\t\t\t\t\t\t\t\t.applyMatrix4( _projScreenMatrix );\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t\tconst geometry = objects.update( object );\n\t\t\t\t\t\tconst material = object.material;\n\n\t\t\t\t\t\tif ( material.visible ) {\n\n\t\t\t\t\t\t\tcurrentRenderList.push( object, geometry, material, groupOrder, _vector4.z, null, camera );\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t}\n\n\t\t\t\t} else if ( object.isMesh || object.isLine || object.isPoints ) {\n\n\t\t\t\t\tconst frustum = camera.isArrayCamera ? _frustumArray : _frustum;\n\n\t\t\t\t\tif ( ! object.frustumCulled || object.intersectsFrustum( frustum ) ) {\n\n\t\t\t\t\t\tconst geometry = objects.update( object );\n\t\t\t\t\t\tconst material = object.material;\n\n\t\t\t\t\t\tif ( sortObjects ) {\n\n\t\t\t\t\t\t\tif ( object.boundingSphere !== undefined ) {\n\n\t\t\t\t\t\t\t\tif ( object.boundingSphere === null ) object.computeBoundingSphere();\n\t\t\t\t\t\t\t\t_vector4.copy( object.boundingSphere.center );\n\n\t\t\t\t\t\t\t} else {\n\n\t\t\t\t\t\t\t\tif ( geometry.boundingSphere === null ) geometry.computeBoundingSphere();\n\t\t\t\t\t\t\t\t_vector4.copy( geometry.boundingSphere.center );\n\n\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t\t_vector4\n\t\t\t\t\t\t\t\t.applyMatrix4( object.matrixWorld )\n\t\t\t\t\t\t\t\t.applyMatrix4( _projScreenMatrix );\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t\tif ( Array.isArray( material ) ) {\n\n\t\t\t\t\t\t\tconst groups = geometry.groups;\n\n\t\t\t\t\t\t\tfor ( let i = 0, l = groups.length; i < l; i ++ ) {\n\n\t\t\t\t\t\t\t\tconst group = groups[ i ];\n\t\t\t\t\t\t\t\tconst groupMaterial = material[ group.materialIndex ];\n\n\t\t\t\t\t\t\t\tif ( groupMaterial && groupMaterial.visible ) {\n\n\t\t\t\t\t\t\t\t\tcurrentRenderList.push( object, geometry, groupMaterial, groupOrder, _vector4.z, group, camera );\n\n\t\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t} else if ( material.visible ) {\n\n\t\t\t\t\t\t\tcurrentRenderList.push( object, geometry, material, groupOrder, _vector4.z, null, camera );\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t}\n\n\t\t\t\t}\n\n\t\t\t}\n\n\t\t\tconst children = object.children;\n\n\t\t\tfor ( let i = 0, l = children.length; i < l; i ++ ) {\n\n\t\t\t\tprojectObject( children[ i ], camera, groupOrder, sortObjects );\n\n\t\t\t}\n\n\t\t}",
    "\tfunction projectObject( object, camera, groupOrder, sortObjects ) { // CBZ: inlined layers, _cbzInstancedAll skip, Group _cbzView cull, _cbzOnStand fast-stamp, Mesh-first, frustum+sortZ reuse, skip hidden/empty children\n\n\t\t\tif ( object.visible === false ) return;\n\t\t\tif ( object._cbzInstancedAll === true ) return;\n\n\t\t\tconst _bv = object._cbzView;\n\t\t\tif ( _bv !== undefined && _bv !== null && ! object.isMesh && ! object.isLine && ! object.isPoints && ! object.isSprite && ! object.isLight && ! object.isCamera && ! camera.isArrayCamera ) {\n\n\t\t\t\tif ( _bv.dyn === false && _bv.kids === object.children.length && _bv.loose === false && _bv.lit === false && _bv.r > 0 && _bv.r < 1e6 && object.position.x === _bv.px && object.position.y === _bv.py && object.position.z === _bv.pz ) {\n\n\t\t\t\t\tconst _bx = _bv.x, _by = _bv.y, _bz = _bv.z, _bNegR = - ( _bv.r + 12 );\n\t\t\t\t\tconst _bpl = _frustum.planes;\n\t\t\t\t\tlet _bp = _bpl[ 0 ], _bn = _bp.normal;\n\t\t\t\t\tif ( _bn.x * _bx + _bn.y * _by + _bn.z * _bz + _bp.constant < _bNegR ) return;\n\t\t\t\t\t_bp = _bpl[ 1 ]; _bn = _bp.normal; if ( _bn.x * _bx + _bn.y * _by + _bn.z * _bz + _bp.constant < _bNegR ) return;\n\t\t\t\t\t_bp = _bpl[ 2 ]; _bn = _bp.normal; if ( _bn.x * _bx + _bn.y * _by + _bn.z * _bz + _bp.constant < _bNegR ) return;\n\t\t\t\t\t_bp = _bpl[ 3 ]; _bn = _bp.normal; if ( _bn.x * _bx + _bn.y * _by + _bn.z * _bz + _bp.constant < _bNegR ) return;\n\t\t\t\t\t_bp = _bpl[ 4 ]; _bn = _bp.normal; if ( _bn.x * _bx + _bn.y * _by + _bn.z * _bz + _bp.constant < _bNegR ) return;\n\t\t\t\t\t_bp = _bpl[ 5 ]; _bn = _bp.normal; if ( _bn.x * _bx + _bn.y * _by + _bn.z * _bz + _bp.constant < _bNegR ) return;\n\n\t\t\t\t}\n\n\t\t\t}\n\n\t\t\tif ( ( ( object.layV === undefined ? 1 : object.layV.mask ) & camera.layers.mask ) !== 0 ) {\n\n\t\t\t\tif ( object.isMesh || object.isLine || object.isPoints ) {\n\n\t\t\t\t\tconst _cbzG = object.geometry;\n\n\t\t\t\t\tif ( ! ( _cbzG && _cbzG._cbzNoDraw ) ) {\n\n\t\t\t\t\t\tlet _inFrustum = true, _hasW = false, _wx = 0, _wy = 0, _wz = 0, _bs = undefined;\n\n\t\t\t\t\t\tif ( object.frustumCulled ) {\n\n\t\t\t\t\t\t\tif ( camera.isArrayCamera || object.isInstancedMesh === true || object.isSkinnedMesh === true ) { // CBZ: a pool and a body are asked themselves (core/instcull.js): their own sphere is measured once and never again\n\n\t\t\t\t\t\t\t\t_inFrustum = object.intersectsFrustum( camera.isArrayCamera ? _frustumArray : _frustum );\n\n\t\t\t\t\t\t\t} else {\n\n\t\t\t\t\t\t\t\t_bs = object.boundingSphere;\n\t\t\t\t\t\t\t\tif ( _bs !== undefined ) {\n\t\t\t\t\t\t\t\t\tif ( _bs === null ) { object.computeBoundingSphere(); _bs = object.boundingSphere; }\n\t\t\t\t\t\t\t\t} else {\n\t\t\t\t\t\t\t\t\tif ( _cbzG.boundingSphere === null ) _cbzG.computeBoundingSphere();\n\t\t\t\t\t\t\t\t\t_bs = _cbzG.boundingSphere;\n\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t\tconst _e = object.matrixWorld.elements, _c = _bs.center;\n\t\t\t\t\t\t\t\tconst _cx = _c.x, _cy = _c.y, _cz = _c.z;\n\t\t\t\t\t\t\t\t_wx = _e[ 0 ] * _cx + _e[ 4 ] * _cy + _e[ 8 ] * _cz + _e[ 12 ];\n\t\t\t\t\t\t\t\t_wy = _e[ 1 ] * _cx + _e[ 5 ] * _cy + _e[ 9 ] * _cz + _e[ 13 ];\n\t\t\t\t\t\t\t\t_wz = _e[ 2 ] * _cx + _e[ 6 ] * _cy + _e[ 10 ] * _cz + _e[ 14 ];\n\t\t\t\t\t\t\t\t_hasW = true;\n\t\t\t\t\t\t\t\tconst _sx = _e[ 0 ] * _e[ 0 ] + _e[ 1 ] * _e[ 1 ] + _e[ 2 ] * _e[ 2 ];\n\t\t\t\t\t\t\t\tconst _sy = _e[ 4 ] * _e[ 4 ] + _e[ 5 ] * _e[ 5 ] + _e[ 6 ] * _e[ 6 ];\n\t\t\t\t\t\t\t\tconst _sz = _e[ 8 ] * _e[ 8 ] + _e[ 9 ] * _e[ 9 ] + _e[ 10 ] * _e[ 10 ];\n\t\t\t\t\t\t\t\tconst _m = _sx > _sy ? ( _sx > _sz ? _sx : _sz ) : ( _sy > _sz ? _sy : _sz );\n\t\t\t\t\t\t\t\tconst _negR = - _bs.radius * ( Math.abs( _m - 1 ) < 1e-4 ? 1 : Math.sqrt( _m ) );\n\t\t\t\t\t\t\t\tconst _pl = _frustum.planes;\n\t\t\t\t\t\t\t\tlet _p = _pl[ 0 ], _n = _p.normal;\n\t\t\t\t\t\t\t\tif ( _n.x * _wx + _n.y * _wy + _n.z * _wz + _p.constant < _negR ) _inFrustum = false;\n\t\t\t\t\t\t\t\telse if ( ( _p = _pl[ 1 ], _n = _p.normal, _n.x * _wx + _n.y * _wy + _n.z * _wz + _p.constant < _negR ) ) _inFrustum = false;\n\t\t\t\t\t\t\t\telse if ( ( _p = _pl[ 2 ], _n = _p.normal, _n.x * _wx + _n.y * _wy + _n.z * _wz + _p.constant < _negR ) ) _inFrustum = false;\n\t\t\t\t\t\t\t\telse if ( ( _p = _pl[ 3 ], _n = _p.normal, _n.x * _wx + _n.y * _wy + _n.z * _wz + _p.constant < _negR ) ) _inFrustum = false;\n\t\t\t\t\t\t\t\telse if ( ( _p = _pl[ 4 ], _n = _p.normal, _n.x * _wx + _n.y * _wy + _n.z * _wz + _p.constant < _negR ) ) _inFrustum = false;\n\t\t\t\t\t\t\t\telse if ( ( _p = _pl[ 5 ], _n = _p.normal, _n.x * _wx + _n.y * _wy + _n.z * _wz + _p.constant < _negR ) ) _inFrustum = false;\n\n\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t\tlet _cbzSkip = ! _inFrustum;\n\t\t\t\t\t\tif ( ! _cbzSkip && _cbzG ) {\n\n\t\t\t\t\t\t\tif ( _cbzG._cbzFar && globalThis.__cbzFar && globalThis.__cbzFar( object, camera ) ) {\n\n\t\t\t\t\t\t\t\t_cbzSkip = true;\n\n\t\t\t\t\t\t\t} else if ( globalThis.__cbzPackActive ) {\n\n\t\t\t\t\t\t\t\tconst _st = object._cbzOnStand;\n\t\t\t\t\t\t\t\tlet _sf = 0;\n\t\t\t\t\t\t\t\tif ( _st !== undefined && _st !== null && ( _sf = globalThis.__cbzStandF ) > 0 && _st.ok === true && _st.p !== null && _st.p.no !== _sf && _st.p.mesh._cbzLinked === true && object.isMesh === true && object.matrixAutoUpdate === false && object.matrixWorldNeedsUpdate === false && object.receiveShadow === _st.recv && _st.m === object.material && _st.mv === _st.m.version && _st.g === _cbzG && _cbzG.index === _st.X0 && _cbzG.attributes.position === _st.P && _st.pv === _st.P.version && _st.m.color.r === _st.r && _st.m.color.g === _st.gr && _st.m.color.b === _st.bl && ( _st.m.emissiveIntensity || 0 ) === _st.ei && ! _st.m.transparent && _st.m.opacity === 1 && ( _st.own || ! _st.ei || ( _st.m.emissive.r * _st.ei === _st.er && _st.m.emissive.g * _st.ei === _st.eg && _st.m.emissive.b * _st.ei === _st.eb ) ) ) {\n\n\t\t\t\t\t\t\t\t\t_st.seen = _st.p.want = _sf;\n\t\t\t\t\t\t\t\t\t_cbzSkip = true;\n\n\t\t\t\t\t\t\t\t} else if ( globalThis.__cbzPack && globalThis.__cbzPack( object, camera ) ) {\n\n\t\t\t\t\t\t\t\t\t_cbzSkip = true;\n\n\t\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t\tif ( ! _cbzSkip ) {\n\n\t\t\t\t\t\t\tconst geometry = objects.update( object );\n\t\t\t\t\t\t\tconst material = object.material;\n\t\t\t\t\t\t\tlet _sortZ = _vector4.z;\n\n\t\t\t\t\t\t\tif ( sortObjects ) {\n\n\t\t\t\t\t\t\t\tif ( ! _hasW ) {\n\n\t\t\t\t\t\t\t\t\tif ( object.boundingSphere !== undefined ) {\n\n\t\t\t\t\t\t\t\t\t\tif ( object.boundingSphere === null ) object.computeBoundingSphere();\n\t\t\t\t\t\t\t\t\t\t_bs = object.boundingSphere;\n\n\t\t\t\t\t\t\t\t\t} else {\n\n\t\t\t\t\t\t\t\t\t\tif ( geometry.boundingSphere === null ) geometry.computeBoundingSphere();\n\t\t\t\t\t\t\t\t\t\t_bs = geometry.boundingSphere;\n\n\t\t\t\t\t\t\t\t\t}\n\t\t\t\t\t\t\t\t\tconst _e = object.matrixWorld.elements, _c = _bs.center;\n\t\t\t\t\t\t\t\t\tconst _cx = _c.x, _cy = _c.y, _cz = _c.z;\n\t\t\t\t\t\t\t\t\t_wx = _e[ 0 ] * _cx + _e[ 4 ] * _cy + _e[ 8 ] * _cz + _e[ 12 ];\n\t\t\t\t\t\t\t\t\t_wy = _e[ 1 ] * _cx + _e[ 5 ] * _cy + _e[ 9 ] * _cz + _e[ 13 ];\n\t\t\t\t\t\t\t\t\t_wz = _e[ 2 ] * _cx + _e[ 6 ] * _cy + _e[ 10 ] * _cz + _e[ 14 ];\n\n\t\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t\t\tconst _pe = _projScreenMatrix.elements;\n\t\t\t\t\t\t\t\t_sortZ = _pe[ 2 ] * _wx + _pe[ 6 ] * _wy + _pe[ 10 ] * _wz + _pe[ 14 ];\n\n\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t\tif ( Array.isArray( material ) ) {\n\n\t\t\t\t\t\t\t\tconst groups = geometry.groups;\n\n\t\t\t\t\t\t\t\tfor ( let i = 0, l = groups.length; i < l; i ++ ) {\n\n\t\t\t\t\t\t\t\t\tconst group = groups[ i ];\n\t\t\t\t\t\t\t\t\tconst groupMaterial = material[ group.materialIndex ];\n\n\t\t\t\t\t\t\t\t\tif ( groupMaterial && groupMaterial.visible ) {\n\n\t\t\t\t\t\t\t\t\t\tcurrentRenderList.push( object, geometry, groupMaterial, groupOrder, _sortZ, group, camera );\n\n\t\t\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t\t} else if ( material.visible ) {\n\n\t\t\t\t\t\t\t\tcurrentRenderList.push( object, geometry, material, groupOrder, _sortZ, null, camera );\n\n\t\t\t\t\t\t\t}\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t}\n\n\t\t\t\t} else if ( object.isGroup ) {\n\n\t\t\t\t\tgroupOrder = object.renderOrder;\n\n\t\t\t\t} else if ( object.isLOD ) {\n\n\t\t\t\t\tif ( object.autoUpdate === true ) object.update( camera );\n\n\t\t\t\t} else if ( object.isLight ) {\n\n\t\t\t\t\tcurrentRenderState.pushLight( object );\n\n\t\t\t\t\tif ( object.castShadow ) {\n\n\t\t\t\t\t\tcurrentRenderState.pushShadow( object );\n\n\t\t\t\t\t}\n\n\t\t\t\t} else if ( object.isSprite ) {\n\n\t\t\t\t\tconst frustum = camera.isArrayCamera ? _frustumArray : _frustum;\n\n\t\t\t\t\tif ( ! object.frustumCulled || object.intersectsFrustum( frustum ) ) {\n\n\t\t\t\t\t\tif ( sortObjects ) {\n\n\t\t\t\t\t\t\t_vector4.setFromMatrixPosition( object.matrixWorld )\n\t\t\t\t\t\t\t\t.applyMatrix4( _projScreenMatrix );\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t\tconst geometry = objects.update( object );\n\t\t\t\t\t\tconst material = object.material;\n\n\t\t\t\t\t\tif ( material.visible ) {\n\n\t\t\t\t\t\t\tcurrentRenderList.push( object, geometry, material, groupOrder, _vector4.z, null, camera );\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t}\n\n\t\t\t\t}\n\n\t\t\t}\n\n\t\t\tconst children = object.children;\n\t\t\tconst l = children.length;\n\n\t\t\tif ( l !== 0 ) {\n\n\t\t\t\tfor ( let i = 0; i < l; i ++ ) {\n\n\t\t\t\t\tconst _c = children[ i ];\n\t\t\t\t\tif ( _c.visible !== false ) projectObject( _c, camera, groupOrder, sortObjects );\n\n\t\t\t\t}\n\n\t\t\t}\n\n\t\t}", 1, "projectObject: inlined layers, Mesh-first, frustum+sortZ reuse, skip hidden/empty children"],
  ["build/three.module.js",
    "\t\tconst children = object.children;\n\n\t\tfor ( let i = 0, l = children.length; i < l; i ++ ) {\n\n\t\t\trenderObject( children[ i ], camera, shadowCamera, light, layers, type );\n\n\t\t}",
    "\t\tconst children = object.children;\n\n\t\tfor ( let i = 0, l = children.length; i < l; i ++ ) {\n\n\t\t\tconst _c = children[ i ];\n\t\t\tif ( _c.visible !== false ) renderObject( _c, camera, shadowCamera, light, layers, type ); // CBZ: skip hidden child calls\n\n\t\t}", 1, "WebGLShadowMap.renderObject: skip hidden child calls"],
  ["build/three.core.js",
    "\t\tconst children = this.children;\n\n\t\tfor ( let i = 0, l = children.length; i < l; i ++ ) {\n\n\t\t\tconst child = children[ i ];\n\n\t\t\tchild.updateMatrixWorld( force );\n\n\t\t}",
    "\t\tconst children = this.children;\n\n\t\tfor ( let i = 0, l = children.length; i < l; i ++ ) {\n\n\t\t\tconst child = children[ i ];\n\t\t\tif ( ! force && child.matrixAutoUpdate === false && child.matrixWorldNeedsUpdate === false && child._cbzStaleWorld !== true && ( child._cbzSubtreeFrozen === true || ( child.isMesh === true && child.children.length === 0 ) ) ) continue; // CBZ: skip frozen subtree/leaf mesh calls\n\t\t\tif ( child.visible === false && child._cbzMatrixAlways !== true ) { if ( force ) { child._cbzStaleWorld = true; if ( this._cbzSubtreeFrozen === true ) { let _p = this; do { _p._cbzSubtreeFrozen = false; _p = _p.parent; } while ( _p !== null && _p._cbzSubtreeFrozen === true ); } } continue; }\n\t\t\tchild.updateMatrixWorld( force );\n\n\t\t}", 1, "Object3D.updateMatrixWorld: skip hidden & frozen subtree/leaf calls"],
  ["build/three.core.js",
    "\t\t\tte[ 14 ] += pz - te[ 2 ] * px - te[ 6 ] * py - te[ 10 ] * pz;\n\n\t\t}\n\n\t\tthis.matrixWorldNeedsUpdate = true;\n",
    "\t\t\tte[ 14 ] += pz - te[ 2 ] * px - te[ 6 ] * py - te[ 10 ] * pz;\n\n\t\t}\n\n\t\tthis.matrixWorldNeedsUpdate = true;\n\t\tthis._cbzPut = undefined;\n\t\tif ( this._cbzSubtreeFrozen === true ) this._cbzSubtreeFrozen = false;\n\t\tif ( this.parent !== null && this.parent._cbzSubtreeFrozen === true ) { let _p = this.parent; do { _p._cbzSubtreeFrozen = false; _p = _p.parent; } while ( _p !== null && _p._cbzSubtreeFrozen === true ); }\n", 1, "Object3D.updateMatrix: invalidate _cbzSubtreeFrozen ancestors, and what the walk remembers of it (core/matrixskip.js, _cbzPut)"],
  ["build/three.module.js",
    "\t\t\tmaterialProperties.fog = scene.fog;\n",
    "\t\t\tmaterialProperties.fog = scene.fog;\n\t\t\tmaterialProperties._cbzFF = _cbzMaskBit( material, scene, object ); // CBZ\n", 1, "getProgram: save _cbzFF"],
  ["build/three.module.js",
    "function setValueV4f( gl, v ) {\n\n\tconst cache = this.cache;\n\n\tif ( v.x !== undefined ) {\n\n\t\tif ( cache[ 0 ] !== v.x || cache[ 1 ] !== v.y || cache[ 2 ] !== v.z || cache[ 3 ] !== v.w ) {\n\n\t\t\tgl.uniform4f( this.addr, v.x, v.y, v.z, v.w );\n\n\t\t\tcache[ 0 ] = v.x;\n\t\t\tcache[ 1 ] = v.y;\n\t\t\tcache[ 2 ] = v.z;\n\t\t\tcache[ 3 ] = v.w;\n\n\t\t}\n\n\t} else {\n\n\t\tif ( arraysEqual( cache, v ) ) return;\n\n\t\tgl.uniform4fv( this.addr, v );\n\n\t\tcopyArray( cache, v );\n\n\t}\n\n}",
    "function setValueV4f( gl, v ) {\n\n\tconst cache = this.cache;\n\n\tif ( v.x !== undefined ) {\n\n\t\tif ( cache[ 0 ] !== v.x || cache[ 1 ] !== v.y || cache[ 2 ] !== v.z || cache[ 3 ] !== v.w ) {\n\n\t\t\tgl.uniform4f( this.addr, v.x, v.y, v.z, v.w );\n\n\t\t\tcache[ 0 ] = v.x;\n\t\t\tcache[ 1 ] = v.y;\n\t\t\tcache[ 2 ] = v.z;\n\t\t\tcache[ 3 ] = v.w;\n\n\t\t}\n\n\t} else if ( v.length === 4 ) { // CBZ: avoid megamorphic arraysEqual/copyArray on vec4 arrays (cbzSoft)\n\n\t\tconst v0 = v[ 0 ], v1 = v[ 1 ], v2 = v[ 2 ], v3 = v[ 3 ];\n\t\tif ( cache[ 0 ] === v0 && cache[ 1 ] === v1 && cache[ 2 ] === v2 && cache[ 3 ] === v3 ) return;\n\t\t_cbzF4[ 0 ] = v0; _cbzF4[ 1 ] = v1; _cbzF4[ 2 ] = v2; _cbzF4[ 3 ] = v3;\n\t\tgl.uniform4fv( this.addr, _cbzF4 );\n\t\tcache[ 0 ] = v0; cache[ 1 ] = v1; cache[ 2 ] = v2; cache[ 3 ] = v3;\n\n\t} else {\n\n\t\tif ( arraysEqual( cache, v ) ) return;\n\n\t\tgl.uniform4fv( this.addr, v );\n\n\t\tcopyArray( cache, v );\n\n\t}\n\n}", 1, "setValueV4f: fast 4-float path"],
  ["build/three.module.js",
    "function setValueM3( gl, v ) {\n\n\tconst cache = this.cache;\n\tconst elements = v.elements;\n\n\tif ( elements === undefined ) {\n\n\t\tif ( arraysEqual( cache, v ) ) return;\n\n\t\tgl.uniformMatrix3fv( this.addr, false, v );\n\n\t\tcopyArray( cache, v );\n\n\t} else {\n\n\t\tif ( arraysEqual( cache, elements ) ) return;\n\n\t\tmat3array.set( elements );\n\n\t\tgl.uniformMatrix3fv( this.addr, false, mat3array );\n\n\t\tcopyArray( cache, elements );\n\n\t}\n\n}\n\nfunction setValueM4( gl, v ) {\n\n\tconst cache = this.cache;\n\tconst elements = v.elements;\n\n\tif ( elements === undefined ) {\n\n\t\tif ( arraysEqual( cache, v ) ) return;\n\n\t\tgl.uniformMatrix4fv( this.addr, false, v );\n\n\t\tcopyArray( cache, v );\n\n\t} else {\n\n\t\tif ( arraysEqual( cache, elements ) ) return;\n\n\t\tmat4array.set( elements );\n\n\t\tgl.uniformMatrix4fv( this.addr, false, mat4array );\n\n\t\tcopyArray( cache, elements );\n\n\t}\n\n}",
    "function _cbzUploadM3( gl, addr, e ) {\n\tmat3array[ 0 ] = e[ 0 ]; mat3array[ 1 ] = e[ 1 ]; mat3array[ 2 ] = e[ 2 ];\n\tmat3array[ 3 ] = e[ 3 ]; mat3array[ 4 ] = e[ 4 ]; mat3array[ 5 ] = e[ 5 ];\n\tmat3array[ 6 ] = e[ 6 ]; mat3array[ 7 ] = e[ 7 ]; mat3array[ 8 ] = e[ 8 ];\n\tgl.uniformMatrix3fv( addr, false, mat3array );\n}\nfunction _cbzUploadM4( gl, addr, e ) {\n\tmat4array[ 0 ] = e[ 0 ]; mat4array[ 1 ] = e[ 1 ]; mat4array[ 2 ] = e[ 2 ]; mat4array[ 3 ] = e[ 3 ];\n\tmat4array[ 4 ] = e[ 4 ]; mat4array[ 5 ] = e[ 5 ]; mat4array[ 6 ] = e[ 6 ]; mat4array[ 7 ] = e[ 7 ];\n\tmat4array[ 8 ] = e[ 8 ]; mat4array[ 9 ] = e[ 9 ]; mat4array[ 10 ] = e[ 10 ]; mat4array[ 11 ] = e[ 11 ];\n\tmat4array[ 12 ] = e[ 12 ]; mat4array[ 13 ] = e[ 13 ]; mat4array[ 14 ] = e[ 14 ]; mat4array[ 15 ] = e[ 15 ];\n\tgl.uniformMatrix4fv( addr, false, mat4array );\n}\nfunction setValueM3( gl, v ) { // CBZ: unrolled compare+copy avoids megamorphic arraysEqual/copyArray (Xi)\n\tconst cache = this.cache, e = v.elements;\n\tif ( e === undefined ) {\n\t\tif ( arraysEqual( cache, v ) ) return;\n\t\tgl.uniformMatrix3fv( this.addr, false, v );\n\t\tcopyArray( cache, v );\n\t\treturn;\n\t}\n\tif ( cache[ 0 ] === e[ 0 ] && cache[ 1 ] === e[ 1 ] && cache[ 2 ] === e[ 2 ] &&\n\t\tcache[ 3 ] === e[ 3 ] && cache[ 4 ] === e[ 4 ] && cache[ 5 ] === e[ 5 ] &&\n\t\tcache[ 6 ] === e[ 6 ] && cache[ 7 ] === e[ 7 ] && cache[ 8 ] === e[ 8 ] ) return;\n\tcache[ 0 ] = mat3array[ 0 ] = e[ 0 ]; cache[ 1 ] = mat3array[ 1 ] = e[ 1 ]; cache[ 2 ] = mat3array[ 2 ] = e[ 2 ];\n\tcache[ 3 ] = mat3array[ 3 ] = e[ 3 ]; cache[ 4 ] = mat3array[ 4 ] = e[ 4 ]; cache[ 5 ] = mat3array[ 5 ] = e[ 5 ];\n\tcache[ 6 ] = mat3array[ 6 ] = e[ 6 ]; cache[ 7 ] = mat3array[ 7 ] = e[ 7 ]; cache[ 8 ] = mat3array[ 8 ] = e[ 8 ];\n\tgl.uniformMatrix3fv( this.addr, false, mat3array );\n}\nfunction setValueM4( gl, v ) { // CBZ: unrolled compare+copy avoids megamorphic arraysEqual/copyArray (Xi)\n\tconst cache = this.cache, e = v.elements;\n\tif ( e === undefined ) {\n\t\tif ( arraysEqual( cache, v ) ) return;\n\t\tgl.uniformMatrix4fv( this.addr, false, v );\n\t\tcopyArray( cache, v );\n\t\treturn;\n\t}\n\tif ( cache[ 12 ] === e[ 12 ] && cache[ 13 ] === e[ 13 ] && cache[ 14 ] === e[ 14 ] &&\n\t\tcache[ 0 ] === e[ 0 ] && cache[ 5 ] === e[ 5 ] && cache[ 10 ] === e[ 10 ] &&\n\t\tcache[ 1 ] === e[ 1 ] && cache[ 2 ] === e[ 2 ] && cache[ 3 ] === e[ 3 ] &&\n\t\tcache[ 4 ] === e[ 4 ] && cache[ 6 ] === e[ 6 ] && cache[ 7 ] === e[ 7 ] &&\n\t\tcache[ 8 ] === e[ 8 ] && cache[ 9 ] === e[ 9 ] && cache[ 11 ] === e[ 11 ] && cache[ 15 ] === e[ 15 ] ) return;\n\tcache[ 0 ] = mat4array[ 0 ] = e[ 0 ]; cache[ 1 ] = mat4array[ 1 ] = e[ 1 ]; cache[ 2 ] = mat4array[ 2 ] = e[ 2 ]; cache[ 3 ] = mat4array[ 3 ] = e[ 3 ];\n\tcache[ 4 ] = mat4array[ 4 ] = e[ 4 ]; cache[ 5 ] = mat4array[ 5 ] = e[ 5 ]; cache[ 6 ] = mat4array[ 6 ] = e[ 6 ]; cache[ 7 ] = mat4array[ 7 ] = e[ 7 ];\n\tcache[ 8 ] = mat4array[ 8 ] = e[ 8 ]; cache[ 9 ] = mat4array[ 9 ] = e[ 9 ]; cache[ 10 ] = mat4array[ 10 ] = e[ 10 ]; cache[ 11 ] = mat4array[ 11 ] = e[ 11 ];\n\tcache[ 12 ] = mat4array[ 12 ] = e[ 12 ]; cache[ 13 ] = mat4array[ 13 ] = e[ 13 ]; cache[ 14 ] = mat4array[ 14 ] = e[ 14 ]; cache[ 15 ] = mat4array[ 15 ] = e[ 15 ];\n\tgl.uniformMatrix4fv( this.addr, false, mat4array );\n}", 1, "setValueM3/M4: unrolled fast matrix upload"],
  ["build/three.module.js",
    "function setValueM4Array( gl, v ) {\n\n\tconst data = flatten( v, this.size, 16 );\n\n\tgl.uniformMatrix4fv( this.addr, false, data );\n\n}",
    "function setValueM4Array( gl, v ) { // CBZ: cache unchanged shadow/matrix arrays (skips ~90% of Y9 uniformMatrix4fv IPC)\n\tconst data = flatten( v, this.size, 16 );\n\tlet c = this._cbzM4;\n\tif ( c !== undefined && c.length === data.length ) {\n\t\tlet same = true;\n\t\tfor ( let i = 0, l = data.length; i < l; i ++ ) { if ( c[ i ] !== data[ i ] ) { same = false; break; } }\n\t\tif ( same ) return;\n\t} else {\n\t\tc = this._cbzM4 = new Float32Array( data.length );\n\t}\n\tc.set( data );\n\tgl.uniformMatrix4fv( this.addr, false, data );\n}", 1, "setValueM4Array: cache unchanged matrix arrays"],
  // ---- ONE SHAPE FOR EVERY THING OF A KIND, AND NO WIDER THAN IT NEEDS TO BE --------
  // What the game hangs on a node, a geometry or an attribute later on stands here from
  // the start, empty. An engine keeps one map per set of fields and the order they came in;
  // the 31,000 meshes of a street were of 109 such shapes, their geometries of 290, the
  // attributes of 98 (looks/r107/shapes, 2026-12-23), and to read a field of things of many
  // shapes takes ten to two hundred times what it takes with one (city/peds.js Ped).
  // But a place costs eight bytes in every one of them, used or not. Counted in both worlds on
  // 1 Jan 2027 (47,000 nodes, 72,000 attributes, 19,000 geometries in Gang City): half of the
  // places were used by fewer than one thing in a hundred. So: what one in twenty or more has is
  // laid out here; what only pools have, in the pool's own maker (InstancedMesh, below); what is rare
  // is written when it is needed. Safari gives a thing room in steps: 18, 26, 30, 38, 52 or 64 fields
  // (160, 224, 256, 320, 432, 608 bytes), and the lists below fill such a step to the end: count before
  // you add one (name, parent, place and so on count too). What is the same for nearly all of
  // them stands once, on the class.
  ["build/three.core.js",
    "\t\tthis.pivot = null;\n",
    // (38 of 38, with a mesh's geometry and material)
    "\t\t" + ["mvM", "nmM", "_rb", "_cbzPut", "_cbzStaleWorld", "_cbzInList", "_pinst", "_cbzSt", "_losN", "_losB", "_losJ", "_cbzFlipCW", "_cbzOut", "_cbzSubtreeFrozen", "_cbzFarcullHid", "_cbzScopeHidden", "_cbzFog"].map((k) => "this." + k + " = ").join("") + "undefined;\n", 1, "Object3D: one shape"],
  ["build/three.core.js",
    "\t\tthis._normalizationScale = array !== undefined ? getNormalizationScale( array ) : undefined;\n",
    // (18 of 18)
    "\t\tthis._normalizationScale = array !== undefined ? getNormalizationScale( array ) : undefined;\n\t\t" + ["_cbzSeen", "_cbzUploaded", "_cbzOn", "_cbzTurn", "_cbzBytes", "_cbzHv", "_cbzHeld", "_cbzZ", "_cbzWas", "_cbzN", "_cbzDir", "_cbzBorn"].map((k) => "this." + k + " = ").join("") + "undefined;\n" +
      // (core/heldpack.js: every array of corners is known to it from its birth, wherever it hangs)
      "\t\tif ( BufferAttribute.cbzBorn !== undefined && array !== undefined && array.byteLength > 2047 ) BufferAttribute.cbzBorn( this );\n", 1, "BufferAttribute: one shape, and a register of the large ones"],
  ["build/three.core.js",
    { of: "class InterleavedBuffer {", text: "\t\tthis.uuid = generateUUID();\n" },
    "\t\tthis.uuid = generateUUID();\n\t\tthis._cbzBO = this._cbzAK = this._cbzBD = undefined;\n", 1, "InterleavedBuffer: one shape (WebGLAttributes slot)"],
  ["build/three.core.js",
    "\t\tthis._transformed = false;\n",
    // (25 of 26: a box writes its type besides)
    "\t\t" + ["parameters", "_listeners", "_shared", "_cbzAttrVer", "_cbzMet", "_cbzMetV", "_cbzMetO", "_cbzWornAt", "_cbzProto", "_cbzFrom", "_cbzUnit", "_cbzQuantized", "_cbzStands", "_cbzNoDraw", "_kinAsked"].map((k) => "this." + k + " = ").join("") + "undefined;\n", 1, "BufferGeometry: one shape"],
  ["build/three.core.js",
    "\tsetAttribute( name, attribute ) {\n\n\t\tthis.attributes[ name ] = attribute;\n",
    "\tsetAttribute( name, attribute ) {\n\n\t\tthis.attributes[ name ] = attribute;\n\t\tthis._cbzAttrVer = ( this._cbzAttrVer | 0 ) + 1; // CBZ: VAO fast-path version\n\t\tif ( BufferAttribute.cbzDirs === true && attribute ) { // CBZ: a normal, and nothing but a normal\n\n\t\t\tif ( name === 'normal' ) { if ( attribute._cbzDir === undefined && attribute.isBufferAttribute === true && attribute.isInstancedBufferAttribute !== true && attribute.itemSize === 3 ) attribute._cbzDir = 1; }\n\t\t\telse if ( name === 'position' && attribute.isBufferAttribute === true ) attribute._cbzDir = 0;\n\n\t\t}\n", 1, "BufferGeometry.setAttribute: bump _cbzAttrVer, know a normal"],
  ["build/three.core.js",
    "\tdeleteAttribute( name ) {\n\n\t\tdelete this.attributes[ name ];\n",
    "\tdeleteAttribute( name ) {\n\n\t\tdelete this.attributes[ name ];\n\t\tthis._cbzAttrVer = ( this._cbzAttrVer | 0 ) + 1; // CBZ: VAO fast-path version\n", 1, "BufferGeometry.deleteAttribute: bump _cbzAttrVer"],
  // ---- WHAT A THING WEIGHS IN SAFARI ---------------------------------------
  // Weighed in Safari's own engine (jsc, 24 Dec 2026): a mesh 1,520 bytes, an attribute 720, and a
  // city has 40,000 and 26,000 of them. Two causes. A class with a parent that has no fields is given
  // the parent's room to start with, outgrows it, and lives in a store of 64 places from then on: so
  // the three big classes make themselves, and the parent's methods are still in their line
  // (instanceof too). And ten fields that nearly every mesh has at the same value stand once, on the
  // class; whoever sets one has his own. The list of changed ranges is made with the first range.
  ...[["Object3D", "isObject3D: { value: true, writable: true }, matrixWorldAutoUpdate: { value: true, writable: true }, customDepthMaterial: { value: undefined, writable: true }, customDistanceMaterial: { value: undefined, writable: true }, static: { value: false, writable: true }, pivot: { value: null, writable: true }, type: { value: 'Object3D', writable: true }"],
    ["BufferAttribute", "isBufferAttribute: { value: true, writable: true }, name: { value: '', writable: true }, usage: { value: StaticDrawUsage, writable: true }, gpuType: { value: FloatType, writable: true }, id: { configurable: true, get() { const v = this.idN; return v !== undefined ? v : ( this.idN = _id$2 ++ ); } }, updateRanges: { value: Object.freeze( [] ), writable: true }, _cbzMake: { value: undefined, writable: true }, array: { configurable: true, enumerable: true, get() { return this._cbzMake === undefined ? this._cbzArr : ( this.array = this._cbzMake() ); }, set( v ) { if ( this._cbzMake !== undefined ) this._cbzMake = this._cbzDelta = undefined; this._cbzArr = v; } }"],
    ["BufferGeometry", "isBufferGeometry: { value: true, writable: true }, type: { value: 'BufferGeometry', writable: true }, indirect: { value: null, writable: true }, indirectOffset: { value: 0, writable: true }, morphTargetsRelative: { value: false, writable: true }, _transformed: { value: false, writable: true }"]].map(([c, own]) => ["build/three.core.js",
    `class ${c} extends EventDispatcher {\n`,
    `class ${c} { // CBZ: its own maker, EventDispatcher's line\n\n\tstatic {\n\n\t\tObject.setPrototypeOf( this.prototype, EventDispatcher.prototype );\n\t\tObject.defineProperties( this.prototype, { ${own} } );\n\n\t}\n`, 1, c + ": makes itself"]),
  ["build/three.core.js", { of: "class Object3D {", text: "\t\tsuper();\n" }, "", 1, "Object3D: no parent to call"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tsuper();\n" }, "", 1, "BufferGeometry: no parent to call"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tsuper();\n" }, "", 1, "BufferAttribute: no parent to call"],
  // `array` is one accessor, on the class, over the field _cbzArr. core/batch.js puts its own door there
  // (packed, or on the card alone). _cbzMake: the array is made at its first read. An accessor on every
  // attribute was a cell of its own for each of them.
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.array = array;\n" }, "\t\tthis._cbzArr = array;\n", 1, "BufferAttribute: array is on the class"],
  // (its number is for the WebGPU renderer, which asks; its kind of numbers, its use and its name are nearly always the same)
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tObject.defineProperty( this, 'id', { value: _id$2 ++ } );\n" }, "", 1, "BufferAttribute: a number when it is asked for"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.name = '';\n" }, "", 1, "BufferAttribute: once, on the class"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.usage = StaticDrawUsage;\n" }, "", 1, "BufferAttribute: once, on the class"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.gpuType = FloatType;\n" }, "", 1, "BufferAttribute: once, on the class"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.name = source.name;\n" }, "\t\tif ( this.name !== source.name ) this.name = source.name;\n", 1, "BufferAttribute: a copy keeps the class's"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.usage = source.usage;\n\t\tthis.gpuType = source.gpuType;\n" }, "\t\tif ( this.usage !== source.usage ) this.usage = source.usage;\n\t\tif ( this.gpuType !== source.gpuType ) this.gpuType = source.gpuType;\n", 1, "BufferAttribute: a copy keeps the class's"],
  ["build/three.core.js", { of: "class InstancedBufferAttribute extends", text: "\t\tthis.isInstancedBufferAttribute = true;\n" }, "", 1, "InstancedBufferAttribute: once, on the class"],
  ["build/three.core.js", { of: "class InstancedBufferAttribute extends", text: "\t\tthis.meshPerAttribute = meshPerAttribute;\n" }, "\t\tif ( meshPerAttribute !== 1 ) this.meshPerAttribute = meshPerAttribute;\n", 1, "InstancedBufferAttribute: once, on the class"],
  ["build/three.core.js", { of: "class InstancedBufferAttribute extends", text: "\t\tthis.meshPerAttribute = source.meshPerAttribute;\n" }, "\t\tif ( this.meshPerAttribute !== source.meshPerAttribute ) this.meshPerAttribute = source.meshPerAttribute;\n", 1, "InstancedBufferAttribute: a copy keeps the class's"],
  ["build/three.core.js", "class InstancedBufferAttribute extends BufferAttribute {\n", "class InstancedBufferAttribute extends BufferAttribute {\n\n\tstatic {\n\n\t\tObject.defineProperties( this.prototype, { isInstancedBufferAttribute: { value: true, writable: true }, meshPerAttribute: { value: 1, writable: true } } );\n\n\t}\n", 1, "InstancedBufferAttribute: once, on the class"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tthis.isBufferGeometry = true;\n" }, "", 1, "BufferGeometry: once, on the class"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tthis.type = 'BufferGeometry';\n" }, "", 1, "BufferGeometry: once, on the class"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tthis.indirect = null;\n" }, "", 1, "BufferGeometry: once, on the class"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tthis.indirectOffset = 0;\n" }, "", 1, "BufferGeometry: once, on the class"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tthis.morphTargetsRelative = false;\n" }, "", 1, "BufferGeometry: once, on the class"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tthis._transformed = source._transformed;\n" }, "\t\tif ( this._transformed !== source._transformed ) this._transformed = source._transformed;\n", 1, "BufferGeometry: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Object3D {", text: "\t\tthis.type = 'Object3D';\n" }, "", 1, "Object3D: once, on the class"],
  ["build/three.core.js", { of: "class Mesh extends", text: "\t\tthis.type = 'Mesh';\n" }, "", 1, "Mesh: once, on the class"],
  ["build/three.core.js", { of: "class Group extends", text: "\t\tthis.isGroup = true;\n" }, "", 1, "Group: once, on the class"],
  ["build/three.core.js", { of: "class Group extends", text: "\t\tthis.type = 'Group';\n" }, "", 1, "Group: once, on the class"],
  ["build/three.core.js", "class Group extends Object3D {\n", "class Group extends Object3D {\n\n\tstatic {\n\n\t\tObject.defineProperties( this.prototype, { isGroup: { value: true, writable: true }, type: { value: 'Group', writable: true } } );\n\n\t}\n", 1, "Group: once, on the class"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.updateRanges = [];\n" }, "", 1, "BufferAttribute: the list of ranges is made with the first"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.updateRanges.push( { start, count } );\n" }, "\t\tif ( Object.isFrozen( this.updateRanges ) ) this.updateRanges = [];\n\t\tconst list = this.updateRanges, one = list.length === 0 ? this._cbzRange : undefined;\n\t\tif ( one !== undefined ) { one.start = start; one.count = count; list.push( one ); }\n\t\telse list.push( { start, count } );\n", 1, "BufferAttribute: the list of ranges is made with the first, and its first range is used again"],
  ["build/three.core.js", { of: "class BufferAttribute {", text: "\t\tthis.updateRanges.length = 0;\n" }, "\t\tif ( this.updateRanges.length > 0 ) { this._cbzRange = this.updateRanges[ 0 ]; this.updateRanges.length = 0; }\n", 1, "BufferAttribute: the list of ranges is made with the first, and its first range is used again"],
  ["build/three.module.js", "\t\t\tupdateRanges.sort( ( a, b ) => a.start - b.start );\n", "\t\t\tif ( updateRanges.length > 1 ) updateRanges.sort( _cbzByStart );\n", 2, "one range needs no sorting"],
  ["build/three.module.js", "function WebGLProperties() {", "const _cbzByStart = ( a, b ) => a.start - b.start;\n\nfunction WebGLProperties() {", 1, "one range needs no sorting"],
  ["build/three.core.js", { of: "class Mesh extends", text: "\t\tthis.isMesh = true;\n" }, "", 1, "Mesh: once, on the class"],
  ["build/three.core.js", { of: "class Mesh extends", text: "\n\t\tthis.morphTargetDictionary = undefined;\n" }, "\n", 1, "Mesh: once, on the class"],
  ["build/three.core.js", { of: "class Mesh extends", text: "\t\t\tthis.morphTargetDictionary = undefined;\n" }, "\t\t\tif ( this.morphTargetDictionary !== undefined ) this.morphTargetDictionary = undefined;\n", 1, "Mesh: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Mesh extends", text: "\n\t\tthis.morphTargetInfluences = undefined;\n" }, "\n", 1, "Mesh: once, on the class"],
  ["build/three.core.js", { of: "class Mesh extends", text: "\t\t\tthis.morphTargetInfluences = undefined;\n" }, "\t\t\tif ( this.morphTargetInfluences !== undefined ) this.morphTargetInfluences = undefined;\n", 1, "Mesh: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Mesh extends", text: "\t\tthis.count = 1;\n" }, "", 1, "Mesh: once, on the class"],
  ["build/three.core.js", "class Mesh extends Object3D {\n", "class Mesh extends Object3D {\n\n\tstatic {\n\n\t\tObject.defineProperties( this.prototype, { isMesh: { value: true, writable: true }, type: { value: 'Mesh', writable: true }, morphTargetDictionary: { value: undefined, writable: true }, morphTargetInfluences: { value: undefined, writable: true }, count: { value: 1, writable: true } } );\n\n\t}\n", 1, "Mesh: once, on the class"],
  ["build/three.core.js", "\t\tthis.isObject3D = true;\n", "", 1, "Object3D: once, on the class"],
  ["build/three.core.js", "\t\tthis.matrixWorldAutoUpdate = Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE; // checked by the renderer\n", "", 1, "Object3D: once, on the class"],
  ["build/three.core.js", "\t\tthis.customDepthMaterial = undefined;\n", "", 1, "Object3D: once, on the class"],
  ["build/three.core.js", "\t\tthis.customDistanceMaterial = undefined;\n", "", 1, "Object3D: once, on the class"],
  ["build/three.core.js", "\t\tthis.static = false;\n", "", 1, "Object3D: once, on the class"],
  ["build/three.core.js", "\t\tthis.pivot = ( source.pivot !== null ) ? source.pivot.clone() : null;\n", "\t\tif ( source.pivot !== null || this.pivot !== null ) this.pivot = ( source.pivot !== null ) ? source.pivot.clone() : null;\n", 1, "Object3D: a copy keeps the class's"],
  ["build/three.core.js", "\t\tthis.matrixWorldAutoUpdate = source.matrixWorldAutoUpdate;\n", "\t\tif ( this.matrixWorldAutoUpdate !== source.matrixWorldAutoUpdate ) this.matrixWorldAutoUpdate = source.matrixWorldAutoUpdate;\n", 1, "Object3D: a copy keeps the class's"],
  ["build/three.core.js", "\t\tthis.static = source.static;\n", "\t\tif ( this.static !== source.static ) this.static = source.static;\n", 1, "Object3D: a copy keeps the class's"],
  ["build/three.core.js", "\t\tthis.isBufferAttribute = true;\n", "", 1, "BufferAttribute: once, on the class"],
  // (a copy read the lazy `up` and `animations` of what it copied and so made both, on both)
  ["build/three.core.js",
    "\t\tthis.up.copy( source.up );\n",
    "\t\tif ( source.upV !== undefined ) this.up.copy( source.up );\n", 1, "Object3D: a copy keeps up lazy"],
  ["build/three.core.js",
    "\t\tthis.animations = source.animations.slice();\n",
    "\t\tif ( source.anL !== undefined && source.animations.length > 0 ) this.animations = source.animations.slice();\n", 1, "Object3D: a copy keeps animations lazy"],
  // ---- the lean Object3D (r128 vendor patch 26b79386, ported) -------------
  // Phones: the city builds ~10^5 Object3Ds. modelViewMatrix, normalMatrix,
  // up, animations and uuid are made on first use instead of per object, and
  // the rotation<->quaternion link is two shared callbacks instead of two
  // closures per object. Behaviour is identical: every getter materialises
  // the same value the constructor used to make.
  ["build/three.core.js",
    "\t\tthis.uuid = generateUUID();\n\n\t\t/**\n\t\t * The name of the 3D object.",
    "\t\t/**\n\t\t * The name of the 3D object.", 1, "Object3D: lazy uuid"],
  ["build/three.core.js",
    "\t\tthis.up = Object3D.DEFAULT_UP.clone();\n",
    "", 1, "Object3D: lazy up"],
  ["build/three.core.js",
    "\t\tfunction onRotationChange() {\n\n\t\t\tquaternion.setFromEuler( rotation, false );\n\n\t\t}\n\n\t\tfunction onQuaternionChange() {\n\n\t\t\trotation.setFromQuaternion( quaternion, undefined, false );\n\n\t\t}\n\n\t\trotation._onChange( onRotationChange );\n\t\tquaternion._onChange( onQuaternionChange );",
    "\t\trotation._q = quaternion; quaternion._e = rotation;", 1, "Object3D: shared rotation callbacks"],
  // (Safari keeps a list written out in numbers once for everybody and copies it at the first change, into twice the room
  // it needs: sixteen numbers lay in 320 bytes, and a city has 120,000 such lists. A list made of two asked-for numbers is
  // its own from the start, in 160.)
  ["build/three.core.js", { of: "class Matrix4 {", text: "\t\tthis.elements = [\n\n\t\t\t1, 0, 0, 0,\n\t\t\t0, 1, 0, 0,\n\t\t\t0, 0, 1, 0,\n\t\t\t0, 0, 0, 1\n\n\t\t];\n" }, "\t\tthis.elements = _cbzI4.slice();\n", 1, "Matrix4: a list of its own"],
  ["build/three.core.js", { of: "class Matrix3 {", text: "\t\tthis.elements = [\n\n\t\t\t1, 0, 0,\n\t\t\t0, 1, 0,\n\t\t\t0, 0, 1\n\n\t\t];\n" }, "\t\tthis.elements = _cbzI3.slice();\n", 1, "Matrix3: a list of its own"],
  ["build/three.core.js", "class Matrix3 {\n", "function _cbzNine( o, z ) { return [ o, z, z, z, o, z, z, z, o ]; }\nfunction _cbzSixteen( o, z ) { return [ o, z, z, z, z, o, z, z, z, z, o, z, z, z, z, o ]; }\n// (a written list is given the room of the longest its maker ever handed out, 224 bytes for sixteen numbers; a copy by\n// slice() has the room of what is in it. The 0.5 makes the templates lists of doubles, as a matrix in use is)\nconst _cbzI3 = _cbzNine( 1, 0.5 ), _cbzI4 = _cbzSixteen( 1, 0.5 );\nfor ( let i = 0; i < 9; i ++ ) _cbzI3[ i ] = i % 4 ? 0 : 1;\nfor ( let i = 0; i < 16; i ++ ) _cbzI4[ i ] = i % 5 ? 0 : 1;\n\nclass Matrix3 {\n", 1, "Matrix4: a list of its own"],
  // (a turn that belongs to a thing knows its other half by that one field; two fields more were a store of their own for each)
  ["build/three.core.js", { of: "class Euler {", text: "\t\tthis._order = order;\n\n\t}\n" }, "\t\tthis._order = order;\n\t\tthis._q = undefined;\n\n\t}\n", 1, "Euler: one shape"],
  ["build/three.core.js", { of: "class Euler {", text: "\t\tthis.isEuler = true;\n" }, "", 1, "Euler: once, on the class"],
  ["build/three.core.js", { of: "class Euler {", text: "\t_onChangeCallback() {}\n" }, "\t_onChangeCallback() { if ( this._q !== undefined ) this._q.setFromEuler( this, false ); }\n", 1, "Euler: turns its other half"],
  ["build/three.core.js", { of: "class Quaternion {", text: "\t\tthis._w = w;\n\n\t}\n" }, "\t\tthis._w = w;\n\t\tthis._e = undefined;\n\n\t}\n", 1, "Quaternion: one shape"],
  ["build/three.core.js", { of: "class Quaternion {", text: "\t\tthis.isQuaternion = true;\n" }, "", 1, "Quaternion: once, on the class"],
  ["build/three.core.js", { of: "class Quaternion {", text: "\t_onChangeCallback() {}\n" }, "\t_onChangeCallback() { if ( this._e !== undefined ) this._e.setFromQuaternion( this, undefined, false ); }\n", 1, "Quaternion: turns its other half"],
  ["build/three.core.js", "class Euler {\n", "class Euler {\n\n\tstatic {\n\n\t\tObject.defineProperty( this.prototype, 'isEuler', { value: true, writable: true } );\n\n\t}\n", 1, "Euler: once, on the class"],
  ["build/three.core.js", "class Quaternion {\n", "class Quaternion {\n\n\tstatic {\n\n\t\tObject.defineProperty( this.prototype, 'isQuaternion', { value: true, writable: true } );\n\n\t}\n", 1, "Quaternion: once, on the class"],
  ["build/three.core.js",
    /\t\t\t\tvalue: scale\n\t\t\t\},\n[\s\S]*?\t\t\t\tvalue: new Matrix3\(\)\n\t\t\t\}\n/,
    "\t\t\t\tvalue: scale\n\t\t\t}\n", 1, "Object3D: lazy modelViewMatrix/normalMatrix"],
  ["build/three.core.js",
    "\t\tthis.animations = [];\n\n\t\t/**\n\t\t * Custom depth material",
    "\t\t/**\n\t\t * Custom depth material", 1, "Object3D: lazy animations"],
  ["build/three.core.js",
    "Object3D.DEFAULT_UP = /*@__PURE__*/ new Vector3( 0, 1, 0 );",
    `Object3D.DEFAULT_UP = /*@__PURE__*/ new Vector3( 0, 1, 0 );
/* CBZ: the lean Object3D's lazy members (tools/three/build.mjs) */
// (each is kept in a field the maker has laid out. Defined on the one thing that asked, as it was until 1 Jan 2027, the field
// gave that thing a map of its own: past sixty-four fields Safari gives up sharing them, and every mesh that was ever drawn
// weighed 1.9 KB more and was, to whoever reads its fields, of a kind by itself.)
( function ( P ) {
	const own = function ( k, get, set ) { Object.defineProperty( P, k, { configurable: true, get: get, set: set } ); };
	own( 'modelViewMatrix', function () { const v = this.mvM; return v !== undefined ? v : ( this.mvM = new Matrix4() ); }, function ( v ) { this.mvM = v; } );
	own( 'normalMatrix', function () { const v = this.nmM; return v !== undefined ? v : ( this.nmM = new Matrix3() ); }, function ( v ) { this.nmM = v; } );
	own( 'up', function () { const v = this.upV; return v !== undefined ? v : ( this.upV = Object3D.DEFAULT_UP.clone() ); }, function ( v ) { this.upV = v; } );
	own( 'animations', function () { const v = this.anL; return v !== undefined ? v : ( this.anL = [] ); }, function ( v ) { this.anL = v; } );
	own( 'userData', function () { const v = this.udV; return v !== undefined ? v : ( this.udV = {} ); }, function ( v ) { this.udV = v; } );
	own( 'layers', function () { const v = this.layV; return v !== undefined ? v : ( this.layV = new Layers() ); }, function ( v ) { this.layV = v; } );
	own( 'uuid', function () { const v = this.uuS; return v !== undefined ? v : ( this.uuS = generateUUID() ); }, function ( v ) { this.uuS = v; } );
} )( Object3D.prototype );`, 1, "Object3D: lazy member accessors"],
  ["build/three.core.js",
    "\t\tObject.defineProperty( this, 'id', { value: _id$1 ++ } );\n\n\t\t/**\n\t\t * The UUID of the geometry.\n\t\t *\n\t\t * @type {string}\n\t\t * @readonly\n\t\t */\n\t\tthis.uuid = generateUUID();\n",
    "\t\tObject.defineProperty( this, 'id', { value: _id$1 ++ } );\n", 1, "BufferGeometry: lazy uuid (the getter is in tools/three/entry.js)"],

  // ---- an empty userData and a Layers, made when somebody asks ---------
  // (1 Jan 2027: a city held 60,000 empty {} and 40,000 to 60,000 Layers of mask 1, one each)
  ["build/three.core.js", { of: "class Object3D {", text: "\t\tthis.userData = {};\n" }, "\t\tthis.udV = this.layV = undefined;\n", 1, "Object3D: lazy userData"],
  ["build/three.core.js", { of: "class Object3D {", text: "\t\tthis.layers = new Layers();\n" }, "", 1, "Object3D: lazy layers"],
  ["build/three.core.js", { of: "class Object3D {", text: "\t\tthis.layers.mask = source.layers.mask;\n" }, "\t\tif ( source.layV !== undefined ) this.layers.mask = source.layV.mask;\n\t\telse if ( this.layV !== undefined ) this.layV.mask = 1;\n", 1, "Object3D: a copy keeps layers lazy"],
  ["build/three.core.js", { of: "class Object3D {", text: "\t\tthis.userData = JSON.parse( JSON.stringify( source.userData ) );\n" }, "\t\tif ( source.udV !== undefined || this.udV !== undefined ) this.userData = JSON.parse( JSON.stringify( source.udV || {} ) );\n", 1, "Object3D: a copy keeps userData lazy"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.userData = {};\n" }, "\t\tthis.udV = undefined;\n", 1, "Material: lazy userData"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.userData = JSON.parse( JSON.stringify( source.userData ) );\n" }, "\t\tif ( source.udV !== undefined || this.udV !== undefined ) this.userData = JSON.parse( JSON.stringify( source.udV || {} ) );\n", 1, "Material: a copy keeps userData lazy"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tthis.userData = {};\n" }, "\t\tthis.udV = undefined;\n", 1, "BufferGeometry: lazy userData"],
  ["build/three.core.js",
    "class Material extends EventDispatcher {\n",
    "class Material extends EventDispatcher {\n\n\tstatic {\n\n\t\tObject.defineProperty( this.prototype, 'userData', { configurable: true, get() { const v = this.udV; return v !== undefined ? v : ( this.udV = {} ); }, set( v ) { this.udV = v; } } );\n\n\t}\n", 1, "Material: userData on the class"],
  ["build/three.core.js",
    "class BufferGeometry {",
    "class BufferGeometry {\n\n\tstatic {\n\n\t\tObject.defineProperty( this.prototype, 'userData', { configurable: true, get() { const v = this.udV; return v !== undefined ? v : ( this.udV = {} ); }, set( v ) { this.udV = v; } } );\n\n\t}\n", 1, "BufferGeometry: userData on the class"],
  ["build/three.core.js", "\tif ( object.layers.test( raycaster.layers ) ) {\n", "\tif ( ( ( object.layV === undefined ? 1 : object.layV.mask ) & raycaster.layers.mask ) !== 0 ) {\n", 1, "raycast: no Layers made"],
  ["build/three.module.js", "const visible = object.layers.test( layers );", "const visible = ( ( object.layV === undefined ? 1 : object.layV.mask ) & layers.mask ) !== 0;", 1, "shadow walk: no Layers made"],

  // ---- raycasts skip attributes whose CPU copy was released ---------------
  // core/batch.js keeps merged render geometry GPU-only once uploaded (the
  // arrays are dropped); a ray that lands on one must not read them.
  // An attribute that keeps its array on the card alone (core/batch.js
  // gpuOnlyAttrs, _cbzGO) hands it over to whoever asks for .array: it reads the
  // whole buffer back and waits for the card to get there. A ray asked with
  // `uv.array` and `normal.array`, for a corner's texture place and normal that
  // nobody looks at, at the first triangle it hit of every wall and car on a phone:
  // _cbzArr is what is here already, or nothing.
  // (_cbzHeld: core/heldpack.js, packed when nobody reads it: a ray is no reason to open it)
  ["build/three.core.js",
    "\t\tif ( uv ) {\n\n\t\t\tintersection.uv = Triangle.getInterpolatedAttribute(",
    "\t\tif ( uv && ( uv._cbzGO === true || uv._cbzHeld === true ? uv._cbzArr : uv.array ) ) {\n\n\t\t\tintersection.uv = Triangle.getInterpolatedAttribute(", 1, "raycast: released uv"],
  ["build/three.core.js",
    "\t\tif ( uv1 ) {\n\n\t\t\tintersection.uv1 = Triangle.getInterpolatedAttribute(",
    "\t\tif ( uv1 && ( uv1._cbzGO === true || uv1._cbzHeld === true ? uv1._cbzArr : uv1.array ) ) {\n\n\t\t\tintersection.uv1 = Triangle.getInterpolatedAttribute(", 1, "raycast: released uv1"],
  ["build/three.core.js",
    "\t\tif ( normal ) {\n\n\t\t\tintersection.normal = Triangle.getInterpolatedAttribute(",
    "\t\tif ( normal && ( normal._cbzGO === true || normal._cbzHeld === true ? normal._cbzArr : normal.array ) ) {\n\n\t\t\tintersection.normal = Triangle.getInterpolatedAttribute(", 1, "raycast: released normal"],

  ["build/three.core.js", { of: "class Object3D {", text: "\t\tthis.children = [];\n" }, "\t\tthis.children = new Array( 0 );\n", 1, "a list is born small: [] takes the room of the longest its line ever made (240 bytes), new Array(0) 64"],
  ["build/three.core.js", { of: "class BufferGeometry {", text: "\t\tthis.groups = [];\n" }, "\t\tthis.groups = new Array( 0 );\n", 3, "a list is born small: [] takes the room of the longest its line ever made (240 bytes), new Array(0) 64"],
  // ---- a node's turn in radians, when somebody asks (1 Jan 2027) ---------
  // The quaternion says the same. Made at the first read of .rotation, from the quaternion as it then stands, which is what
  // it would hold had it been turned along all the way.
  ["build/three.core.js", { of: "class Object3D {", text: "\t\tconst rotation = new Euler();\n" }, "", 1, "Object3D: lazy rotation"],
  ["build/three.core.js", { of: "class Object3D {", text: "\t\trotation._q = quaternion; quaternion._e = rotation;" }, "\t\tthis.rotE = undefined;", 1, "Object3D: lazy rotation"],
  ["build/three.core.js", { of: "class Object3D {", text: "\t\t\trotation: {\n\t\t\t\tconfigurable: true,\n\t\t\t\tenumerable: true,\n\t\t\t\tvalue: rotation\n\t\t\t},\n" }, "", 1, "Object3D: lazy rotation"],
  ["build/three.core.js", { of: "class Object3D {", text: "\t\tthis.rotation.order = source.rotation.order;\n" }, "\t\tif ( source.rotE !== undefined || source.isPiece === true || this.rotE !== undefined ) this.rotation.order = source.rotation.order;\n", 1, "Object3D: a copy keeps rotation unmade"],
  ["build/three.core.js",
    "} )( Object3D.prototype );",
    "} )( Object3D.prototype );\nObject.defineProperty( Object3D.prototype, 'rotation', { configurable: true, enumerable: true, get() {\n\tlet e = this.rotE;\n\tif ( e === undefined ) {\n\t\te = this.rotE = new Euler();\n\t\tconst q = this.quaternion;\n\t\te._q = q;\n\t\tif ( q._x !== 0 || q._y !== 0 || q._z !== 0 || q._w !== 1 ) e.setFromQuaternion( q, undefined, false );\n\t\tq._e = e;\n\t}\n\treturn e;\n} } );", 1, "Object3D: lazy rotation, on the class"],

  // ---- the picture that goes to the card may be a smaller copy -------------
  // core/texfree.js: a phone keeps a sign at 256 x 256 pixels' worth, and the
  // canvas belongs to its painter, who counts in the size he made it.
  ["build/three.module.js",
    "let image = resizeImage( texture.image, false, capabilities.maxTextureSize );",
    "let image = resizeImage( self.__cbzTexImage ? self.__cbzTexImage( texture ) : texture.image, false, capabilities.maxTextureSize );\n\t\t\tif ( image ) { textureProperties.__cbzW = image.width; textureProperties.__cbzH = image.height; }", 1, "uploadTexture: the size for the card"],
  // ---- what lies on the card, since when nobody drew it, and a picture that was put away ----
  // core/texfree.js THE CARD'S SHELF: each picture is known when it is made, stamped when it is drawn (the frame's
  // number, in three's own record of it), and one that was taken off the card comes back from its packed copy.
  ["build/three.module.js",
    "\t\t\ttexture.addEventListener( 'dispose', onTextureDispose );\n\t\t\ttrack( texture );\n",
    "\t\t\ttexture.addEventListener( 'dispose', onTextureDispose );\n\t\t\ttrack( texture );\n\t\t\tif ( self.__cbzTexIn ) self.__cbzTexIn( texture ); // CBZ: the card's shelf\n", 1, "initTexture: known to the shelf"],
  ["build/three.module.js",
    "\t\tif ( texture.isVideoTexture ) updateVideoTexture( texture );\n\n\t\tif ( texture.isRenderTargetTexture === false && texture.isExternalTexture !== true && texture.version > 0 && textureProperties.__version !== texture.version ) {\n\n\t\t\tconst image = texture.image;\n",
    "\t\ttextureProperties.__cbzUsed = info.render.frame; // CBZ: drawn now\n\t\tif ( texture.isVideoTexture ) updateVideoTexture( texture );\n\n\t\tif ( texture.isRenderTargetTexture === false && texture.isExternalTexture !== true && texture.version > 0 && textureProperties.__version !== texture.version ) {\n\n\t\t\tconst image = self.__cbzTexAsk ? self.__cbzTexAsk( texture ) : texture.image;\n", 1, "setTexture2D: stamped"],
  ["build/three.module.js",
    "const isImageBitmap = ( typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap );",
    "const isImageBitmap = ( typeof ImageBitmap !== 'undefined' && ( self.__cbzTexAsk ? self.__cbzTexAsk( texture ) : texture.image ) instanceof ImageBitmap );", 1, "uploadTexture: asked of the shelf"],

  // ---- InstancedMesh is not frustum culled by default (r128) --------------
  // r187 culls a pool by a sphere over its instances computed ONCE and never
  // again, so a pool whose instances move (crowds, traffic, debris) culls on
  // stale bounds. r128 built every pool with frustumCulled = false and
  // core/instcull.js culls the ones it can bound exactly.
  ["build/three.core.js",
    "\t\tthis.isInstancedMesh = true;\n",
    "\t\tthis.frustumCulled = false; // CBZ: r128 default (core/instcull.js owns pool culling)\n", 1, "InstancedMesh: frustumCulled false"],
  // (what the game hangs on pools and on nothing else: see "one shape for every thing of a kind". 16 of 16, out of line)
  // (not _cbzFrustumCulled: core/instcull.js keeps the owner's frustumCulled in it, so it is there already, with its answer, when this runs)
  ["build/three.core.js", { of: "class InstancedMesh extends", text: "\n\t\tfor ( let i = 0; i < count; i ++ ) {\n\n\t\t\tthis.setMatrixAt( i, _identity );\n" },
    "\n\t\t" + ["_cbzMet", "_cbzMetV", "_cbzPk", "_cbzOnStand", "_cbzView", "_cbzUpdO", "_cbzUpdF", "_cbzDispO", "_cbzInstancedAll"].map((k) => "this." + k + " = ").join("") + "undefined;\n\n\t\tfor ( let i = 0; i < count; i ++ ) {\n\n\t\t\tthis.setMatrixAt( i, _identity );\n", 1, "InstancedMesh: one shape"],
  ["build/three.core.js", "class InstancedMesh extends Mesh {\n", "class InstancedMesh extends Mesh {\n\n\tstatic {\n\n\t\tObject.defineProperties( this.prototype, { isInstancedMesh: { value: true, writable: true } } );\n\n\t}\n", 1, "InstancedMesh: once, on the class"],

  // ---- Box3.setFromObject / expandByObject measure GEOMETRY (r128) --------
  // r187 boxes an InstancedMesh by the union of every instance and a
  // SkinnedMesh by every vertex through its current pose (computed on the
  // CPU, once, then cached). The game calls setFromObject ~115 places on rigs,
  // pools and kits that were tuned on r128's answer: the geometry's box placed
  // by matrixWorld. (precise = true still walks the vertices, as in r187.)
  ["build/three.core.js",
    "\t\t\t\tif ( object.boundingBox !== undefined ) {",
    "\t\t\t\tif ( false && object.boundingBox !== undefined ) { // CBZ: r128 semantics (tools/three/build.mjs)", 1, "Box3.expandByObject: geometry box"],

  // ---- one draw per transparent double-sided material (r128) --------------
  // r154+ draws a transparent DoubleSide material twice (back faces, then
  // front) unless forceSinglePass. Measured on the survival island: the same
  // ~1000 visible objects cost 1143 draws on r128 and 2222 on r187. Every
  // such material in the game was tuned single-pass; one that wants the
  // sorted two-pass look can set forceSinglePass = false itself.
  ["build/three.core.js",
    "\t\tthis.forceSinglePass = false;",
    "\t\tthis.forceSinglePass = true; // CBZ: r128's single pass (tools/three/build.mjs)", 1, "Material.forceSinglePass default true"],

  // ---- transmission is r128's alpha law, not a second render of the world --
  // r128's MeshPhysicalMaterial.transmission faded the pane's alpha (1 -
  // transmission + the luminance it reflects). r187 refracts: ANY visible
  // transmissive material makes the renderer draw every opaque object a
  // second time into a transmission target. The game's car glass and lamp
  // lenses are transmissive, so on r187 a street with one car in it drew
  // ~1000 objects twice (survival island: 1143 draws on r128, 2220 on r187).
  // The lists treat transmission as the transparency it was; the shader half
  // (THREE r128 alpha law) is the transmission_fragment swap in entry.js.
  ["build/three.module.js",
    "\t\tif ( material.transmission > 0.0 ) {",
    "\t\tif ( false && material.transmission > 0.0 ) { // CBZ: r128 transmission (no transmission pass)", 2, "render lists: no transmissive pass"],
  ["build/three.module.js",
    "\t\t\tuniforms.transmissionSamplerMap.value = transmissionRenderTarget.texture;\n\t\t\tuniforms.transmissionSamplerSize.value.set( transmissionRenderTarget.width, transmissionRenderTarget.height );",
    "\t\t\tif ( transmissionRenderTarget ) { // CBZ: there is no transmission pass (r128 transmission)\n\t\t\tuniforms.transmissionSamplerMap.value = transmissionRenderTarget.texture;\n\t\t\tuniforms.transmissionSamplerSize.value.set( transmissionRenderTarget.width, transmissionRenderTarget.height );\n\t\t\t}", 1, "materials: transmission target optional"],

  // ---- scene.environment lights PBR materials only, at their own intensity (r128)
  // r187 also lights MeshLambert/MeshPhong with scene.environment, and gives
  // every material without its own envMap scene.environmentIntensity instead
  // of its envMapIntensity. The game is Lambert-heavy and sets
  // envMapIntensity per material (core/gfx.js tiers it): measured on
  // tools/three/look-probe.html, a Lambert sphere under sky IBL + sun read
  // (177,163,145) on r128 and (211,200,186) on r187 (whites blow out).
  ["build/three.module.js",
    "( material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial ) ? scene.environment : null",
    "( material.isMeshStandardMaterial ) ? scene.environment : null /* CBZ: r128 */", 3, "environment: PBR only"],
  ["build/three.module.js",
    "\t\t\tif ( ( material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial ) && material.envMap === null && scene.environment !== null ) {\n\n\t\t\t\tm_uniforms.envMapIntensity.value = scene.environmentIntensity;",
    "\t\t\tif ( false && material.envMap === null && scene.environment !== null ) { // CBZ: r128 keeps the material's envMapIntensity\n\n\t\t\t\tm_uniforms.envMapIntensity.value = scene.environmentIntensity;", 1, "environment: material envMapIntensity"],

  // ---- "screen" render targets (THREE.screenTarget, tools/three/entry.js) --
  // r128 rendered into a target through the screen's own output transform
  // (tone map + the target texture's encoding), so the CCTV feed and the
  // scope picture shared every program with the main view. r187 renders a
  // target with no tone mapping in linear space: each material the feed sees
  // compiled a second program (city: ~100 extra programs at load, measured)
  // and the feed lost its tone curve. A target marked cbzScreen gets the
  // screen's toneMapping + outputColorSpace again (it stores the encoded
  // bytes raw, RGBA8, as r128 did).
  ["build/three.module.js",
    "\t\t\tif ( currentRenderTarget === null || currentRenderTarget.isXRRenderTarget === true ) {\n\n\t\t\t\ttoneMapping = renderer.toneMapping;",
    "\t\t\tif ( currentRenderTarget === null || currentRenderTarget.isXRRenderTarget === true || currentRenderTarget.cbzScreen === true ) {\n\n\t\t\t\ttoneMapping = renderer.toneMapping;", 1, "programs: screen target tone mapping"],
  ["build/three.module.js",
    "\t\t\t\tif ( _currentRenderTarget === null || _currentRenderTarget.isXRRenderTarget === true ) {\n\n\t\t\t\t\ttoneMapping = _this.toneMapping;",
    "\t\t\t\tif ( _currentRenderTarget === null || _currentRenderTarget.isXRRenderTarget === true || _currentRenderTarget.cbzScreen === true ) {\n\n\t\t\t\t\ttoneMapping = _this.toneMapping;", 1, "renderer: screen target tone mapping"],
  ["build/three.module.js",
    "outputColorSpace: ( currentRenderTarget === null ) ? renderer.outputColorSpace :",
    "outputColorSpace: ( currentRenderTarget === null || currentRenderTarget.cbzScreen === true ) ? renderer.outputColorSpace :", 1, "programs: screen target colour space"],
  ["build/three.module.js",
    "const colorSpace = ( _currentRenderTarget === null ) ? _this.outputColorSpace :",
    "const colorSpace = ( _currentRenderTarget === null || _currentRenderTarget.cbzScreen === true ) ? _this.outputColorSpace :", 1, "renderer: screen target colour space"],

  // ---- THE PLAYER'S VIEW, DRAWN ASIDE, LIES IN THE SCREEN'S OWN SAMPLES (tools/three/screen.js cbzShare) ----
  ["build/three.module.js",
    "\t\t\tif ( ( renderTarget.samples > 0 ) && useMultisampledRTT( renderTarget ) === false ) {\n\n\t\t\t\trenderTargetProperties.__webglMultisampledFramebuffer = _gl.createFramebuffer();",
    "\t\t\tconst shared = renderTarget.samples > 0 && _gl.cbzShare !== undefined ? _gl.cbzShare( renderTarget ) : null; // CBZ: the screen's\n\n\t\t\tif ( shared !== null ) {\n\n\t\t\t\trenderTargetProperties.__webglMultisampledFramebuffer = shared;\n\t\t\t\trenderTargetProperties.__cbzShared = true;\n\n\t\t\t} else if ( ( renderTarget.samples > 0 ) && useMultisampledRTT( renderTarget ) === false ) {\n\n\t\t\t\trenderTargetProperties.__webglMultisampledFramebuffer = _gl.createFramebuffer();", 1, "screen's samples: lent to a target"],
  ["build/three.module.js",
    "\t\t\tif ( renderTargetProperties.__webglMultisampledFramebuffer ) _gl.deleteFramebuffer(",
    "\t\t\tif ( renderTargetProperties.__webglMultisampledFramebuffer && renderTargetProperties.__cbzShared !== true ) _gl.deleteFramebuffer(", 1, "screen's samples: not the target's to delete"],
  // ---- A SHADOW MAP IS ITS DEPTH -----------------------------------------------
  // Nobody reads the colour beside it, but a framebuffer of three's has one: a byte a texel is the least there is
  // (four: as much again as the depth itself, 3 MB more on a phone and 12 at 2048).
  ["build/three.module.js",
    "shadow.map = new WebGLRenderTarget( _shadowMapSize.x, _shadowMapSize.y );",
    "shadow.map = new WebGLRenderTarget( _shadowMapSize.x, _shadowMapSize.y, { format: RedFormat } );", 1, "shadow map: the colour nobody reads"],

  // ---- WHAT A PROGRAM HAS IT IS NOT TOLD AGAIN ------------------------------
  // Pictures are drawn a material after the other, and programs take turns: at each turn all lamps, sixteen
  // holes in the ground and the wet street's lights were flattened and sent to a program that had them from
  // the turn before in the same picture (1.2 ms of every frame on foot in Gang City, looks/tour/gc, 24 Dec
  // 2026). A program keeps its uniforms. So the lamps go to each program once a picture (a picture: one
  // render call, one camera, one light state), and so does a list whose first element says cbzOnce: its owner
  // changes it between pictures only.
  ["build/three.module.js",
    "function setValueV4fArray( gl, v ) {\n\n",
    "let _cbzStamp = 0; // CBZ: which picture this is\n\nfunction setValueV4fArray( gl, v ) {\n\n\tconst first = v[ 0 ];\n\tif ( first !== undefined && first.cbzOnce === true ) {\n\n\t\tif ( this.cbzAt === _cbzStamp && this.cbzFrom === first ) return;\n\t\tthis.cbzAt = _cbzStamp; this.cbzFrom = first;\n\n\t} else if ( this.cbzFrom !== undefined ) this.cbzFrom = undefined;\n\n", 1, "vec4 lists: once a picture"],
  ["build/three.module.js",
    "\t\t\tcurrentRenderState = renderStates.get( scene, renderStateStack.length );\n",
    "\t\t\t_cbzStamp ++; // CBZ\n\t\t\tcurrentRenderState = renderStates.get( scene, renderStateStack.length );\n", 1, "a picture begins"],
  ["build/three.module.js",
    "\t\t\t\tcurrentRenderState = renderStateStack[ renderStateStack.length - 1 ];\n\n\t\t\t\ttextures.setTextureUnits(",
    "\t\t\t\t_cbzStamp ++; // CBZ: back in the outer one\n\t\t\t\tcurrentRenderState = renderStateStack[ renderStateStack.length - 1 ];\n\n\t\t\t\ttextures.setTextureUnits(", 1, "a picture goes on"],
  ["build/three.module.js",
    "\t\t\t\t\trefreshMaterial = true;\t\t// set to true on material change\n",
    "\t\t\t\t\t_cbzStamp ++; // CBZ: another lens\n\t\t\t\t\trefreshMaterial = true;\t\t// set to true on material change\n", 1, "another lens"],
  ["build/three.module.js",
    "\t\t\t\t\tmarkUniformsLightsNeedsUpdate( m_uniforms, refreshLights );\n",
    "\t\t\t\t\tif ( refreshLights === true && program.cbzLit === _cbzStamp ) refreshLights = false; // CBZ: it has them\n\t\t\t\t\telse if ( refreshLights === true ) program.cbzLit = _cbzStamp;\n\t\t\t\t\tmarkUniformsLightsNeedsUpdate( m_uniforms, refreshLights );\n", 1, "lamps: once a picture"],
  // ---- A NUMBER ON ITS WAY TO THE CARD IS NOT PUT IN A BOX --------------------
  // Chrome's engine keeps a fraction in an object of its own whenever it is handed to somebody or laid in a
  // list of mixed things: three fractions to uniform3f and three to the setter's memory were six objects, a
  // tenth of all the garbage of a walk (looks/tour/wg.heapprofile, 24 Dec 2026). The memory of a uniform of
  // fractions is a table of doubles now (the numbers in it are the same ones, and NaN, which is what it
  // begins with, is equal to nothing), and they go over in a table of single ones, which is what they become
  // there anyway.
  ["build/three.module.js",
    "\t\tthis.id = id;\n\t\tthis.addr = addr;\n\t\tthis.cache = [];\n\t\tthis.type = activeInfo.type;\n\t\tthis.setValue = getSingularSetter( activeInfo.type );\n",
    "\t\tthis.id = id;\n\t\tthis.addr = addr;\n\t\tconst _n = _cbzDoubles[ activeInfo.type ]; this.cache = _n === undefined ? [] : new Float64Array( _n ).fill( NaN ); // CBZ: no boxes\n\t\tthis.type = activeInfo.type;\n\t\tthis.setValue = getSingularSetter( activeInfo.type );\n", 1, "uniform: a table of doubles"],
  ["build/three.module.js", "function setValueV1f( gl, v ) {\n", "const _cbzDoubles = { 0x1406: 1, 0x8b50: 2, 0x8b51: 3, 0x8b52: 4, 0x8b5a: 4, 0x8b5b: 9, 0x8b5c: 16 }, _cbzF1 = new Float32Array( 1 ), _cbzF2 = new Float32Array( 2 ), _cbzF3 = new Float32Array( 3 ), _cbzF4 = new Float32Array( 4 ); // CBZ\n\nfunction setValueV1f( gl, v ) {\n", 1, "uniform: tables"],
  ["build/three.module.js", "\tgl.uniform1f( this.addr, v );\n\n\tcache[ 0 ] = v;\n", "\t_cbzF1[ 0 ] = v; gl.uniform1fv( this.addr, _cbzF1 );\n\n\tcache[ 0 ] = v;\n", 1, "uniform1f"],
  ["build/three.module.js", "\t\t\tgl.uniform2f( this.addr, v.x, v.y );\n", "\t\t\t_cbzF2[ 0 ] = v.x; _cbzF2[ 1 ] = v.y; gl.uniform2fv( this.addr, _cbzF2 );\n", 1, "uniform2f"],
  ["build/three.module.js", "\t\t\tgl.uniform3f( this.addr, v.x, v.y, v.z );\n", "\t\t\t_cbzF3[ 0 ] = v.x; _cbzF3[ 1 ] = v.y; _cbzF3[ 2 ] = v.z; gl.uniform3fv( this.addr, _cbzF3 );\n", 1, "uniform3f"],
  ["build/three.module.js", "\t\t\tgl.uniform3f( this.addr, v.r, v.g, v.b );\n", "\t\t\t_cbzF3[ 0 ] = v.r; _cbzF3[ 1 ] = v.g; _cbzF3[ 2 ] = v.b; gl.uniform3fv( this.addr, _cbzF3 );\n", 1, "uniform3f, colours"],
  ["build/three.module.js", "\t\t\tgl.uniform4f( this.addr, v.x, v.y, v.z, v.w );\n", "\t\t\t_cbzF4[ 0 ] = v.x; _cbzF4[ 1 ] = v.y; _cbzF4[ 2 ] = v.z; _cbzF4[ 3 ] = v.w; gl.uniform4fv( this.addr, _cbzF4 );\n", 1, "uniform4f"],
  // ---- onUploadCallback fires on the FIRST upload only (r128) -------------
  // r147 made it fire on every transfer. The game hangs "drop the CPU copy"
  // on it (core/citystream.js, core/batch.js, city/metro_fabric.js): on r187
  // a later partial update dropped arrays the batcher still had to merge
  // ("[park batch pruned] ... bakeMergeV2" in every candidate speed run).
  ["build/three.module.js",
    "\t\t\tattribute.clearUpdateRanges();\n\n\t\t}\n\n\t\tattribute.onUploadCallback();\n\n\t}",
    "\t\t\tattribute.clearUpdateRanges();\n\n\t\t}\n\n\t\t// CBZ: no onUploadCallback on an update (r128: first upload only)\n\n\t}", 1, "attributes: upload callback once"],

  // ---- raycasts against pools and skinned bodies (r128) -------------------
  // Same stale-bounds story as culling: r187 early-outs a ray on a sphere it
  // computed once over every instance / every posed vertex. r128 tested each
  // instance of a pool, and a skinned body by its geometry's bounds.
  ["build/three.core.js",
    "\t\t// test with bounding sphere first\n\n\t\tif ( this.boundingSphere === null ) this.computeBoundingSphere();\n\n\t\t_sphere$4.copy( this.boundingSphere );\n\t\t_sphere$4.applyMatrix4( matrixWorld );\n\n\t\tif ( raycaster.ray.intersectsSphere( _sphere$4 ) === false ) return;\n",
    "\t\t// CBZ: no instance-union early-out (r128; the union is computed once and goes stale)\n", 1, "InstancedMesh.raycast: r128"],
  ["build/three.core.js",
    "\t\tif ( this.boundingSphere === null ) this.computeBoundingSphere();\n\n\t\t_sphere$5.copy( this.boundingSphere );",
    "\t\tconst _cbzG = this.geometry; // CBZ: the geometry's bounds (r128), not a posed sphere computed once\n\t\tif ( _cbzG.boundingSphere === null ) _cbzG.computeBoundingSphere();\n\n\t\t_sphere$5.copy( _cbzG.boundingSphere );", 1, "SkinnedMesh.raycast: geometry sphere"],
  ["build/three.core.js",
    "\t\tif ( this.boundingBox !== null ) {\n\n\t\t\tif ( _ray$2.intersectsBox( this.boundingBox ) === false ) return;",
    "\t\tif ( this.geometry.boundingBox !== null ) {\n\n\t\t\tif ( _ray$2.intersectsBox( this.geometry.boundingBox ) === false ) return;", 1, "SkinnedMesh.raycast: geometry box"],

  // ---- the r128 light model, JS half (THREE.LEGACY_LIGHTS) ----------------
  ["build/three.core.js",
    "\tconstructor( color, intensity, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2 ) {",
    "\tconstructor( color, intensity, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 1 ) { // CBZ: r128 default decay", 1, "SpotLight: decay 1"],
  ["build/three.core.js",
    "\tconstructor( color, intensity, distance = 0, decay = 2 ) {",
    "\tconstructor( color, intensity, distance = 0, decay = 1 ) { // CBZ: r128 default decay", 1, "PointLight: decay 1"],
  ["build/three.module.js",
    "\t\t\tconst intensity = light.intensity;\n\t\t\tconst distance = light.distance;",
    "\t\t\t// CBZ: the r128 (legacy) light model scales punctual/ambient/hemi light by PI\n\t\t\tconst intensity = light.intensity * ( ( light.isRectAreaLight || light.isLightProbe ) ? 1 : Math.PI );\n\t\t\tconst distance = light.distance;", 1, "WebGLLights: legacy PI scale"],
  ["build/three.module.js",
    "\t\t\t\tuniforms.color.copy( light.color ).multiplyScalar( light.intensity );",
    "\t\t\t\tuniforms.color.copy( light.color ).multiplyScalar( intensity );", 3, "WebGLLights: sun/directional/point use the scaled intensity"],

  // ---- the renderer's WebGLAttributes, for core/batch.js ------------------
  // batch.js reads merged geometry back from its GL buffer (WebGL2) to evict
  // and restore it; it needs the renderer's own attribute->buffer map.
  ["build/three.module.js",
    "\t\t\tattributes = new WebGLAttributes( _gl );\n",
    "\t\t\tattributes = new WebGLAttributes( _gl );\n\t\t\t( globalThis.__cbzGLAttr || ( globalThis.__cbzGLAttr = new WeakMap() ) ).set( _gl, attributes ); // CBZ\n", 1, "renderer: expose WebGLAttributes"],

  // ---- what is on the card, and since when nobody drew it -----------------
  // three never takes a buffer off the card by itself: not the shape's owner's
  // dispose() means for as long as the page lives (its vertex arrays keep the
  // attributes, and with them the buffers, even when the shape is long gone).
  // core/heldpack.js keeps the list: every buffer is put down when it is made
  // (put) and struck out when it is deleted (take), with the shape or the pool
  // it was made for; `at` is the frame it was last drawn in. `forget` is what
  // dispose does inside three, without telling the game's own listeners.
  ["build/three.module.js",
    "function WebGLAttributes( gl ) {\n",
    "const _cbzCard = globalThis.__cbzCard || ( globalThis.__cbzCard = { t: 0, g: null, o: null, put: null, take: null, w: null, bare: 0, lost: null, keep: null, force: false, small: null } );\nlet _cbzBufEpoch = 1; // CBZ: bumped on WebGLAttributes remove/deleteBuffer for O(1) VAO cache hit\nfunction _cbzIsCutSurface( object, material ) { const u = object.udV; if ( u && ( u.terrain === true || u.worldSurface === true || u.unifiedSurface === true || u.roadPaint === true || u.underlay === true || u.waterSurface === true || u.islandSurface === true || u.realGround === true || u.hwy === true || u.dirtDeck === true || u.coat === true || u.beachSand === true || u.seaFloor === true || typeof u.shore === 'string' || ( typeof u.ground === 'string' && u.ground.length > 0 ) ) ) return true; const mu = material.udV; if ( mu && ( mu.cityGround === true || mu.cityPaving === true || mu.land === true || mu.groundSkin === true ) ) return true; const n = object.name; if ( n === 'survival-land' || n === 'survival-roads' || n === 'survival-junctions' || n === 'survival-sidewalks' || n === 'survival-beach-shore' || n === 'survival-seabed' || n === 'survival-islets' || n === 'survival-volcano' || n === 'island-airstrip' || n === 'avenue-medians' ) return true; const mn = material.name; return mn === 'survival-grass' || mn === 'survival-asphalt' || mn === 'survival-asphalt-junction' || mn === 'survival-sidewalk' || mn === 'survival-beach-shore' || mn === 'survival-seabed' || mn === 'survival-islets' || mn === 'survival-volcano' || mn === 'city-ground'; }\nglobalThis.__cbzIsCutSurface = _cbzIsCutSurface;\nfunction _cbzMaskBit( material, scene, object ) { return ( ( globalThis.__cbzFragFlags & 1 ) !== 0 && material.isMeshDepthMaterial !== true && material.isMeshDistanceMaterial !== true && material.fog === true && ! ! scene.fog && ( ! material.defines || material.defines.CBZ_NOMASK === undefined || material.defines.CBZ_NOMASK === false ) && object.isInstancedMesh !== true && object.isSkinnedMesh !== true && object.isBatchedMesh !== true && _cbzIsCutSurface( object, material ) ) ? 1 : 0; }\nfunction WebGLAttributes( gl ) {\n\n\tconst _cbzK = {};\n", 1, "card: the list"],
  // A cold compressed attribute can upload from scratch. Resolve the source
  // once, before the missing-array check. No scratch ever goes on the mesh.
  ["build/three.module.js",
    "function createBuffer( attribute, bufferType ) {\n\n\t\tconst array = attribute.array;",
    "function createBuffer( attribute, bufferType, array ) {", 1, "card: supply the first upload array"],
  ["build/three.module.js",
    "\t\t\tbuffers.set( attribute, createBuffer( attribute, bufferType ) );\n\n\t\t} else if ( data.version < attribute.version ) {",
    "\t\t\tconst array = ( attribute._cbzZ ? _cbzCard.upload?.( attribute ) : null ) ?? attribute.array;\n\t\t\tif ( array === null || array === undefined ) { // CBZ: neither here nor on the card (a shape that lost its corners, below)\n\n\t\t\t\t_cbzCard.bare ++;\n\t\t\t\treturn;\n\n\t\t\t}\n\n\t\t\tconst made = createBuffer( attribute, bufferType, array );\n\t\t\tbuffers.set( attribute, made );\n\t\t\tif ( attribute._cbzBO === undefined || attribute._cbzBO === _cbzK ) { attribute._cbzBO = _cbzK; attribute._cbzAK = attribute; attribute._cbzBD = made; }\n\t\t\tmade.at = _cbzCard.t; made.k = _cbzK;\n\t\t\t_cbzCard.put?.( made, attribute );\n\n\t\t} else if ( ( data.at = _cbzCard.t, data.version < attribute.version ) ) {", 1, "card: put, and drawn now"],
  // ---- A SHAPE THAT LOST ITS CORNERS IS NOT DRAWN, AND THE FRAME IS ----------
  // The game lets go of arrays the card has (core/batch.js, core/citystream.js,
  // core/heldpack.js). One whose card copy went too, or that was told to upload
  // again, had nothing to send: createBuffer read `byteLength` off null and threw,
  // out of render(), in every frame for as long as the thing stood in the scene.
  // One gun on the ground and the game was a still picture (2026-12-22, a column
  // in the street; and in Frontier that noon). Now: no index, no corners or no
  // places means that thing is left out; a lost normal, colour or uv means it is
  // drawn without (lit from above, white). What it was is kept by name in
  // globalThis.__cbzCard.lost (CBZ.lostArrays) and said once on the console. When
  // its array is there again it is whole again.
  ["build/three.core.js",
    "\t\tconst morphAttributesPosition = this.morphAttributes.position;\n\n\t\tif ( position && position.isGLBufferAttribute ) {\n\n\t\t\terror( 'BufferGeometry.computeBoundingSphere()",
    "\t\tconst morphAttributesPosition = this.morphAttributes.position;\n\n\t\tif ( position && ( position.array === null || position.array === undefined ) && ! position.isInterleavedBufferAttribute && ! position.isGLBufferAttribute ) { // CBZ: it lost its corners: nobody can say how big it is\n\n\t\t\tthis.boundingSphere.set( new Vector3(), Infinity );\n\t\t\treturn;\n\n\t\t}\n\n\t\tif ( position && position.isGLBufferAttribute ) {\n\n\t\t\terror( 'BufferGeometry.computeBoundingSphere()", 1, "lost arrays: measuring a shape"],
  ["build/three.core.js",
    "\t\tconst geometry = this.geometry;\n\t\tconst count = this.count;\n\n\t\tif ( this.boundingSphere === null ) {\n\n\t\t\tthis.boundingSphere = new Sphere();\n\n\t\t}\n",
    "\t\tconst geometry = this.geometry;\n\t\tconst count = this.count;\n\n\t\tif ( this.boundingSphere === null ) {\n\n\t\t\tthis.boundingSphere = new Sphere();\n\n\t\t}\n\n\t\tif ( this.instanceMatrix && ( this.instanceMatrix.array === null || this.instanceMatrix.array === undefined ) ) { // CBZ: a pool that lost its places\n\n\t\t\tthis.boundingSphere.set( new Vector3(), Infinity );\n\t\t\treturn;\n\n\t\t}\n", 1, "lost arrays: measuring a pool"],
  ["build/three.module.js",
    "\t\t\tif ( data.size !== attribute.array.byteLength ) {",
    "\t\t\tif ( attribute.array === null || attribute.array === undefined ) { // CBZ: told to upload again with nothing to send: the card keeps what it has\n\n\t\t\t\t_cbzCard.bare ++;\n\t\t\t\tdata.version = attribute.version;\n\t\t\t\tif ( _cbzCard.lost !== null ) _cbzCard.lost( _cbzCard.w, _cbzCard.g, attribute, 'again' );\n\t\t\t\treturn;\n\n\t\t\t}\n\n\t\t\tif ( data.size !== attribute.array.byteLength ) {", 1, "lost arrays: an update with nothing to send"],
  ["build/three.module.js",
    "\tfunction setup( object, material, program, geometry, index ) {\n\n\t\tlet updateBuffers = false;\n",
    "\tfunction cbzBare( attribute ) { return attribute !== undefined && attribute !== null && attributes.get( attribute ) === undefined; }\n\n\tfunction setup( object, material, program, geometry, index ) {\n\n\t\tlet updateBuffers = false;\n\n\t\t// CBZ: a shape that lost its corners (tools/three/build.mjs)\n\t\tif ( index !== null && cbzBare( index ) && ! ( index._cbzHeld && index._cbzZ && ! index._cbzPkIndex ) && ( index.array === null || index.array === undefined ) ) {\n\n\t\t\t_cbzCard.lost?.( object, geometry, index, 'index' );\n\t\t\treturn false;\n\n\t\t}\n\n\t\tif ( _cbzCard.bare > 0 && ( cbzBare( geometry.attributes.position ) || ( object.isInstancedMesh && cbzBare( object.instanceMatrix ) ) ) ) {\n\n\t\t\t_cbzCard.lost?.( object, geometry, cbzBare( geometry.attributes.position ) ? geometry.attributes.position : object.instanceMatrix, cbzBare( geometry.attributes.position ) ? 'position' : 'places' );\n\t\t\treturn false;\n\n\t\t}\n", 1, "lost arrays: draw nothing"],
  // Indices upload at draw time, after scene traversal has visited other meshes.
  // They belong to the geometry, even when an InstancedMesh draws it.
  ["build/three.module.js",
    "attributes.update( index, gl.ELEMENT_ARRAY_BUFFER );",
    "_cbzCard.g = geometry; _cbzCard.o = null; _cbzCard.w = object;\n\t\t\tattributes.update( index, gl.ELEMENT_ARRAY_BUFFER );", 1, "card: index owner at draw time"],
  // SHAPES THAT SHARE THEIR CORNERS (a street's cells of one kind: city/street_hardware.js). When one of them is let go its
  // buffers go, and the others were asked only whether the ATTRIBUTE is still the same: the one whose binding was current at that
  // moment had lost the buffer and was never bound to the new one. Now the buffer itself (core/heldpack.js _cbzOn) is compared.
  // (Of several numbers in one buffer, `data` is what goes to the card and has the mark: smoke that had rested was drawn from the old one.)
  ["build/three.module.js",
    "\t\t\t\tif ( geometryAttribute && cachedAttribute.data !== geometryAttribute.data ) return true;",
    "\t\t\t\tif ( geometryAttribute && ( cachedAttribute.data !== geometryAttribute.data || cachedAttribute.on !== ( geometryAttribute.data || geometryAttribute )._cbzOn ) ) return true;", 1, "shared corners: is it still that buffer"],
  ["build/three.module.js",
    "\t\t\t\tif ( attribute && attribute.data ) {\n\n\t\t\t\t\tdata.data = attribute.data;\n\n\t\t\t\t}",
    "\t\t\t\tdata.on = attribute ? ( attribute.data || attribute )._cbzOn : undefined;\n\n\t\t\t\tif ( attribute && attribute.data ) {\n\n\t\t\t\t\tdata.data = attribute.data;\n\n\t\t\t\t}", 1, "shared corners: which buffer"],
  ["build/three.module.js",
    "\t\t\tbindingStates.setup( object, material, program, geometry, index );\n\n\t\t\tlet attribute;",
    "\t\t\tif ( bindingStates.setup( object, material, program, geometry, index ) === false ) { if ( material.isMeshDepthMaterial !== true ) object._cbzOut = _cbzCard.t; return; } // CBZ: it lost its corners\n\n\t\t\tlet attribute;", 1, "lost arrays: the draw"],
  ["build/three.module.js",
    "\t\t\t\t\tif ( attribute === undefined ) continue;",
    "\t\t\t\t\tif ( attribute === undefined ) { // CBZ: drawn without; asked again in the next frame\n\n\t\t\t\t\t\t_cbzCard.lost?.( object, geometry, geometryAttribute, name );\n\t\t\t\t\t\tif ( programAttribute.locationSize === 1 ) {\n\n\t\t\t\t\t\t\tif ( name === 'color' || name === 'instanceColor' ) gl.vertexAttrib4f( programAttribute.location, 1, 1, 1, 1 );\n\t\t\t\t\t\t\telse if ( name === 'normal' ) gl.vertexAttrib4f( programAttribute.location, 0, 1, 0, 1 );\n\n\t\t\t\t\t\t}\n\n\t\t\t\t\t\tcurrentState.attributesNum = - 1;\n\t\t\t\t\t\tcontinue;\n\n\t\t\t\t\t}", 1, "lost arrays: drawn without a normal, a colour, a uv"],
  ["build/three.module.js",
    "\t\t\tgl.deleteBuffer( data.buffer );\n\n\t\t\tbuffers.delete( attribute );",
    "\t\t\tif ( _cbzCard.keep !== null && _cbzCard.keep( data, attribute, gl ) === true ) return; // CBZ: the only copy (core/heldpack.js)\n\n\t\t\tgl.deleteBuffer( data.buffer );\n\n\t\t\t_cbzBufEpoch ++;\n\t\t\tbuffers.delete( attribute );\n\t\t\tif ( attribute._cbzBO === _cbzK && attribute._cbzAK === attribute ) { attribute._cbzBO = undefined; attribute._cbzAK = undefined; attribute._cbzBD = undefined; }\n\t\t\tif ( _cbzCard.take !== null ) _cbzCard.take( data, attribute );", 1, "card: take"],
  ["build/three.module.js",
    "\tfunction needsUpdate( object, geometry, program, index ) {\n\n\t\tconst cachedAttributes = currentState.attributes;",
    "\tfunction needsUpdate( object, geometry, program, index ) {\n\n\t\t// CBZ: O(1) VAO hit skips for..in over programAttributes (including interleaved drawpack sheets)\n\t\tif ( currentState._cbzEp === _cbzBufEpoch && currentState._cbzG === geometry.id && currentState._cbzAV === ( geometry._cbzAttrVer | 0 ) && currentState._cbzO === ( object.isInstancedMesh ? object.id : 0 ) && currentState._cbzIM === object.instanceMatrix && currentState._cbzIC === object.instanceColor && currentState._cbzP === program && currentState.index === index && currentState.attributesNum >= 0 ) {\n\n\t\t\tconst _il = currentState._cbzIL;\n\t\t\tif ( _il === null ) return false;\n\t\t\tlet _ok = true;\n\t\t\tfor ( let _i = 0, _l = _il.length; _i < _l; _i += 3 ) {\n\n\t\t\t\tconst _a = _il[ _i ];\n\t\t\t\tif ( _a.data !== _il[ _i + 1 ] || _a.data._cbzOn !== _il[ _i + 2 ] ) { _ok = false; break; }\n\n\t\t\t}\n\t\t\tif ( _ok ) return false;\n\n\t\t}\n\n\t\tconst cachedAttributes = currentState.attributes;", 1, "WebGLBindingStates.needsUpdate: O(1) fast path"],
  ["build/three.module.js",
    "\t\tcurrentState.attributes = cache;\n\t\tcurrentState.attributesNum = attributesNum;\n\n\t\tcurrentState.index = index;\n\n\t}",
    "\t\tcurrentState.attributes = cache;\n\t\tcurrentState.attributesNum = attributesNum;\n\t\tcurrentState.index = index;\n\t\tlet _il = null;\n\t\tfor ( const _k in cache ) { const _c = cache[ _k ]; if ( _c.data !== undefined ) { if ( _il === null ) _il = []; _il.push( _c.attribute, _c.data, _c.data._cbzOn ); } }\n\t\tcurrentState._cbzIL = _il;\n\t\tcurrentState._cbzEp = _cbzBufEpoch;\n\t\tcurrentState._cbzG = geometry.id;\n\t\tcurrentState._cbzAV = geometry._cbzAttrVer | 0;\n\t\tcurrentState._cbzO = object.isInstancedMesh ? object.id : 0;\n\t\tcurrentState._cbzIM = object.instanceMatrix;\n\t\tcurrentState._cbzIC = object.instanceColor;\n\t\tcurrentState._cbzP = program;\n\n\t}", 1, "WebGLBindingStates.saveCache: record epoch & versions"],
  ["build/three.module.js",
    "\t\t\tif ( buffergeometry._cbzUpdO === undefined || buffergeometry._cbzUpdO === _objOwner ) { buffergeometry._cbzUpdO = _objOwner; buffergeometry._cbzUpdF = frame; }\n\t\t\telse updateMap.set( buffergeometry, frame );",
    "\t\t\tif ( buffergeometry._cbzUpdO === undefined || buffergeometry._cbzUpdO === _objOwner ) { buffergeometry._cbzUpdO = _objOwner; buffergeometry._cbzUpdF = frame; }\n\t\t\telse updateMap.set( buffergeometry, frame );", 0, "noop"],
  // ---- packed / far-cut geometry is never drawn (handled inside projectObject patch above) ---
  ["build/three.module.js",
    "\t\t\t\tattributes.update( object.instanceMatrix, gl.ARRAY_BUFFER );",
    "\t\t\t\t_cbzCard.o = object;\n\t\t\t\tattributes.update( object.instanceMatrix, gl.ARRAY_BUFFER );", 1, "card: whose buffers (a pool)"],
  ["build/three.module.js",
    "\treturn {\n\n\t\tget: get,\n\t\tremove: remove,\n\t\tupdate: update\n\n\t};",
    "\treturn {\n\n\t\tget: get,\n\t\tremove: remove,\n\t\tupdate: update,\n\t\tcbz: _cbzK\n\n\t};", 1, "card: the hands' place"],
  ["build/three.module.js",
    "\t\tgetWireframeAttribute: getWireframeAttribute,\n\n\t\tdispose: dispose",
    "\t\tgetWireframeAttribute: getWireframeAttribute,\n\n\t\tforget: destroyGeometry,\n\n\t\tdispose: dispose", 1, "card: forget a shape"],
  ["build/three.module.js",
    "\t\t\tobjects = new WebGLObjects( _gl, geometries, attributes, bindingStates, info );",
    "\t\t\tobjects = new WebGLObjects( _gl, geometries, attributes, bindingStates, info );\n\t\t\tattributes.cbz.forget = ( geometry ) => { geometries.forget( geometry ); morphtargets.forget( geometry ); }; attributes.cbz.morphs = () => morphtargets.pool; attributes.cbz.small = textures.small; attributes.cbz.isSmall = textures.isSmall; attributes.cbz.rest = ( shape, picture ) => { for ( const g of geometries.all() ) if ( shape( g ) ) attributes.cbz.forget( g ); textures.rest( picture ); }; attributes.cbz.loose = bindingStates.releaseStatesOfObject; attributes.cbz.remove = attributes.remove;", 1, "card: the hands"],
  // (_cbzNoDraw / _cbzFar / __cbzPack applied inside projectObject patch above)
  // ...and in the SHADOW pass, which walks the scene itself and never goes
  // through projectObject. A packed geometry (its arrays put away by the
  // streamer) that casts a shadow reached WebGLAttributes there and three
  // read `array.byteLength` off null: the "null byteLength" render crash
  // (the Coyle Valley farm's shared scarecrow, a car part shared with the
  // instance pool). It is skipped there exactly as the colour pass skips it.
  ["build/three.module.js",
    "\t\t\tif ( ( object.castShadow || ( object.receiveShadow && type === VSMShadowMap ) ) && ( ! object.frustumCulled || object.intersectsFrustum( _frustum ) ) ) {",
    "\t\t\tif ( ( object.castShadow || ( object.receiveShadow && type === VSMShadowMap ) ) && ( ! object.frustumCulled || object.intersectsFrustum( _frustum ) ) && ! ( object.geometry && object.geometry._cbzNoDraw ) ) {",
    1, "shadow pass: _cbzNoDraw"],

  // ---- A COPY IS NOT BUILT BEFORE IT IS COPIED INTO ----
  // clone() was `new this.constructor().copy( this )`: the copy of a tube, a ball or a lathed leg was
  // first the tube, ball or lathe three makes when it is told nothing (a curve of 64 pieces swept, 512
  // corners computed), and then all of that was thrown away for the numbers copied in. An airliner's
  // cabin, 12 rows of seats copied, was half of a frame of 190 ms (looks/r111/v61, city, 21.4 s). And
  // a thing copied (a prop, a car's part) was born with a geometry and a material of its own that
  // nobody ever saw. The copy has the same class, type and parameters as before.
  ["build/three.core.js",
    "\t * Returns a new geometry with copied values from this instance.\n\t *\n\t * @return {BufferGeometry} A clone of this instance.\n\t */\n\tclone() {\n\n\t\treturn new this.constructor().copy( this );\n",
    "\t * Returns a new geometry with copied values from this instance.\n\t *\n\t * @return {BufferGeometry} A clone of this instance.\n\t */\n\tclone() {\n\n\t\tif ( this.parameters === undefined || this.isInstancedBufferGeometry === true ) return new this.constructor().copy( this ); // CBZ: (see tools/three/build.mjs)\n\n\t\tconst g = Reflect.construct( BufferGeometry, [], this.constructor );\n\t\tg.type = this.type;\n\t\treturn g.copy( this );\n", 1, "BufferGeometry.clone: not built first"],
  ["build/three.core.js",
    "\tclone( recursive ) {\n\n\t\treturn new this.constructor().copy( this, recursive );\n",
    "\tclone( recursive ) {\n\n\t\tconst C = this.constructor;\n\t\tif ( C === Mesh || C === Points || C === Line || C === LineSegments || C === SkinnedMesh ) return new C( this.geometry, this.material ).copy( this, recursive ); // CBZ: (see tools/three/build.mjs)\n\n\t\treturn new C().copy( this, recursive );\n", 1, "Object3D.clone: not built first"],
  // ---- A PROGRAM ASKED FOR IN THE MIDDLE OF A PICTURE LEAVES THE PICTURE ITS LAMPS ----
  // compile() takes its own light state for the length of the question and then left IT behind
  // as the current one: renderStateStack.pop() gives back what compile itself had put there. Asked
  // outside a picture that is nothing. But core/drawpack.js asks for a new sheet's program (CBZ.
  // programTicket) while three walks the scene for a picture, and every lamp the walk found after
  // that was hung on the stand-in's list, on top of the lamps that were there already: the picture
  // was lit by one to three point lights more or fewer than the pin allows (core/lightpin.js), and
  // since their number is in the key of every lit program, all of them were built again for that one
  // picture: 63 with 4 lamps in place of 3 at the 40th second of play, 60 with 1 behind the loading
  // card (looks/r109/minute/city.programs.json), and the frames after waited 1.1 s for them.
  ["build/three.module.js",
    "\t\t\tcurrentRenderState = renderStateStack.pop();\n\t\t\tif ( _nodesHandler !== null ) _nodesHandler.renderEnd();\n\n\t\t\treturn materials;",
    "\t\t\tcurrentRenderState = renderStateStack.pop();\n\t\t\tif ( renderStateStack.length > 0 ) { // CBZ: inside a picture: that picture's own again\n\n\t\t\t\tcurrentRenderState = renderStateStack[ renderStateStack.length - 1 ];\n\t\t\t\tif ( _clippingEnabled === true ) clipping.setGlobalState( _this.clippingPlanes, currentRenderState.state.camera );\n\n\t\t\t}\n\n\t\t\tif ( _nodesHandler !== null ) _nodesHandler.renderEnd();\n\n\t\t\treturn materials;", 1, "compile: the picture keeps its lights"],
  // ---- WHAT NO LAMP LIGHTS DOES NOT KNOW HOW MANY THERE ARE ----
  // The number of lamps and of shadows was in the key of every program, also of those that have no
  // light in them: glass that glows, a sign, a line, and the shadow map's own (MeshDepthMaterial).
  // So with the sun's switch each of them was another program of the same text, and the shadow map's
  // were asked for twice: it is drawn before a picture's lights are counted, so its first one was
  // keyed with the picture before (13 and 7 of them at the 40th second, same record).
  ["build/three.module.js",
    "\t\t\tconst parameters = programCache.getParameters( material, lights.state, shadowsArray, scene, object, currentRenderState.state.lightProbeGridArray );",
    "\t\t\tconst _cbzLit = materialNeedsLights( material ) === true; // CBZ: (an unlit one's key has no lamps in it)\n\t\t\tconst parameters = programCache.getParameters( material, _cbzLit ? lights.state : _cbzNoLights, _cbzLit ? shadowsArray : _cbzNoLights.point, scene, object, _cbzLit ? currentRenderState.state.lightProbeGridArray : _cbzNoLights.point );", 1, "getProgram: unlit keys"],
  ["build/three.module.js",
    "\t\tfunction materialNeedsLights( material ) {\n",
    "\t\tconst _cbzNoLights = { sun: [], directional: [], point: [], spot: [], rectArea: [], hemi: [], spotLightMap: [], sunShadowMap: [], directionalShadowMap: [], pointShadowMap: [], spotShadowMap: [], sunShadowCascade: [], sunShadowMatrix: [], numSpotLightShadowsWithMaps: 0, numLightProbes: 0 };\n\n\t\tfunction materialNeedsLights( material ) {\n", 1, "getProgram: no lights"],

  // ---- THE OLD PROGRAM STANDS IN FOR THE NEW ONE, AND NEW ONES COME TWO A FRAME ----
  // Whether the sun casts is in every lit program's key. When it was switched on (a phone's
  // quality tier, forty seconds into play) every lit thing whose new program was not linked
  // yet was left out of the picture, and the sixty to eighty of them that came ready together
  // were all put to use in the same few frames: the browser gave no picture for 1.3 to 3.6 s
  // with the thread idle, in both worlds (looks/r108/minute, 2026-12-23). Their first use is
  // what costs there. Now a thing is drawn with the program it had, for as long as that one
  // differs only in the shadow it does not know of, and two new ones are taken into use a
  // frame (renderer.cbzFreshMax). renderer.cbzFreshAll: that measure for all new ones, also
  // where nothing can stand in (behind the loading card, core/fxwarm.js: the page answers).
  // renderer.cbzFreshProgram(p): called once, just before p is drawn with for the first time.
  ["build/three.module.js",
    "\t\t\t\tprogram = programCache.acquireProgram( parameters, programCacheKey );\n\t\t\t\tprograms.set( programCacheKey, program );\n",
    "\t\t\t\tprogram = programCache.acquireProgram( parameters, programCacheKey );\n\t\t\t\tprograms.set( programCacheKey, program );\n\n\t\t\t\tif ( program.cbzKind === undefined ) { // CBZ: its key without the shadows or cbzFragFlags (stand-in safe)\n\n\t\t\t\t\tconst _k = [ parameters.numSunLightShadows, parameters.numDirLightShadows, parameters.numPointLightShadows, parameters.numSpotLightShadows, parameters.numSpotLightShadowsWithMaps, parameters.shadowMapEnabled ];\n\t\t\t\t\tconst _ff = parameters.cbzFragFlags;\n\t\t\t\t\tprogram.cbzShadows = _k[ 0 ] + _k[ 1 ] + _k[ 2 ] + _k[ 3 ];\n\t\t\t\t\tprogram.cbzFragFlags = _ff | 0;\n\t\t\t\t\tparameters.numSunLightShadows = parameters.numDirLightShadows = parameters.numPointLightShadows = parameters.numSpotLightShadows = parameters.numSpotLightShadowsWithMaps = 0; parameters.shadowMapEnabled = false;\n\t\t\t\t\tparameters.cbzFragFlags = 0;\n\t\t\t\t\tprogram.cbzKind = programCache.getProgramCacheKey( parameters );\n\t\t\t\t\tparameters.numSunLightShadows = _k[ 0 ]; parameters.numDirLightShadows = _k[ 1 ]; parameters.numPointLightShadows = _k[ 2 ]; parameters.numSpotLightShadows = _k[ 3 ]; parameters.numSpotLightShadowsWithMaps = _k[ 4 ]; parameters.shadowMapEnabled = _k[ 5 ];\n\t\t\t\t\tparameters.cbzFragFlags = _ff;\n\n\t\t\t\t}\n", 1, "getProgram: the kind of a program"],
  ["build/three.module.js",
    "\t\tfunction setProgram( camera, scene, geometry, material, object ) {\n",
    "\t\tlet _cbzFreshF = - 1, _cbzFreshN = 0; // CBZ: new programs taken into use in this frame\n\n\t\tfunction setProgram( camera, scene, geometry, material, object ) {\n", 1, "setProgram: how many new ones"],
  ["build/three.module.js",
    "\t\t\tlet program = materialProperties.currentProgram;\n\n\t\t\tif ( needsProgramChange === true || needsProgramVariant === true ) {\n",
    "\t\t\tif ( materialProperties.cbzWaits !== undefined ) { // CBZ: another stood in for it the last time\n\n\t\t\t\tif ( needsProgramChange === false && needsProgramVariant === false ) {\n\n\t\t\t\t\tmaterialProperties.currentProgram = materialProperties.cbzWaits;\n\t\t\t\t\tmaterialProperties.uniformsList = null;\n\n\t\t\t\t}\n\n\t\t\t\tmaterialProperties.cbzWaits = undefined;\n\n\t\t\t}\n\n\t\t\tlet program = materialProperties.currentProgram;\n\n\t\t\tif ( needsProgramChange === true || needsProgramVariant === true ) {\n", 1, "setProgram: the one it waits for"],
  // ---- THE WEATHER'S COAT IS IN A PROGRAM FROM THE START (systems/weather.js) ----
  // Put on when it began to rain, it was another program for each of some sixty materials, beside the dry
  // ones, a hundred megabytes in the minute of the first drop. Asked here, where a key is made and the thing
  // itself is at hand, a large outdoor surface is linked with it once; the hooks of the materials stay as
  // they are (core/drawpack.js and others read them). One that was linked without it and takes it later is
  // drawn with the old program until the new one is there (cbzKind is the same), and then lets the old one go.
  ["build/three.module.js",
    "\t\t\tconst programCacheKey = programCache.getProgramCacheKey( parameters );\n\n\t\t\tlet programs = materialProperties.programs;\n",
    "\t\t\tconst _cbzBare = programCache.getProgramCacheKey( parameters ), _cbzSky = globalThis.__cbzWeather, _cbzCoat = _cbzSky !== undefined && _cbzSky.wears( material, object, _cbzBare ) === true; // CBZ\n\t\t\tconst programCacheKey = _cbzCoat === true ? _cbzBare + ',coat' : _cbzBare;\n\n\t\t\tlet programs = materialProperties.programs;\n", 1, "getProgram: does it wear the weather"],
  ["build/three.module.js",
    "\t\t\t\tmaterial.onBeforeCompile( parameters, _this );\n\n\t\t\t\tprogram = programCache.acquireProgram( parameters, programCacheKey );\n\t\t\t\tprograms.set( programCacheKey, program );\n",
    "\t\t\t\tmaterial.onBeforeCompile( parameters, _this );\n\t\t\t\tif ( _cbzCoat === true ) _cbzSky.weave( material, parameters ); // CBZ\n\t\t\t\tif ( material.isShaderMaterial !== true ) parameters.uniforms = _cbzShaped( parameters.uniforms ); // CBZ: after the last name is in\n\n\t\t\t\tprogram = programCache.acquireProgram( parameters, programCacheKey );\n\t\t\t\tprograms.set( programCacheKey, program );\n\t\t\t\tprogram.cbzCoat = _cbzCoat;\n", 1, "getProgram: the coat is woven in last"],
  // ---- a program still linking is not waited for (renderer.cbzDeferUnlinked) --
  // r187 links a program on the driver's own threads when the context has
  // KHR_parallel_shader_compile, but the first DRAW that uses it then asks for
  // its uniforms, and that question waits for the link: the whole frame stalls
  // for as long as the driver needs (measured in the phone profile on an M1:
  // 0.3 to 0.8 s on the frame a tank, a blast or a streamed block first shows;
  // an iPhone's driver is slower). With renderer.cbzDeferUnlinked === true, an
  // object drawn to the SCREEN whose program is not linked yet is left out of
  // that pass and drawn on the first frame the driver says it is ready: it
  // appears a few frames late instead of freezing the game. One readiness
  // question per program per frame (the answer is a round trip to the GPU
  // process; hundreds of objects can share one program). Render targets are
  // normally wait so a one-off bake is complete. The player camera still
  // renders to the screen via cityOpticsMain. It keeps deferral, as does the
  // SHADOW MAP (what is drawn with a MeshDepthMaterial). It is drawn again a few
  // times a second, so a shadow that waits for its program is there a moment later;
  // waited for, the first one after the sun's switch stood behind every program
  // the driver had in hand: 10.4 s in one frame, twelve seconds into play
  // (2026-12-22, looks/r49/progF). Without the
  // extension isReady() is true at once and nothing changes. core/fxwarm.js
  // owns the switch (CBZ.CONFIG.SHADER_DEFER) and counts cbzDeferred.
  ["build/three.module.js",
    "\t\t\tlet refreshProgram = false;\n\t\t\tlet refreshMaterial = false;\n\t\t\tlet refreshLights = false;\n\n\t\t\tconst p_uniforms = program.getUniforms(),",
    "\t\t\tconst _cbzCutNow = ( _this.cbzDeferUnlinked === true && ( program.cbzFragFlags & 1 ) !== 0 && ( program.cbzDrawn !== true || program.cbzLinked !== true ) ) ? _cbzIsCutSurface( object, material ) : false;\n\n\t\t\tif ( program.cbzDrawn !== true && _this.cbzDeferUnlinked === true && _cbzCutNow === false && ( _currentRenderTarget === null || _currentRenderTarget.cityOpticsMain === true || material.isMeshDepthMaterial === true ) ) { // CBZ: the old one stands in (tools/three/build.mjs)\n\n\t\t\t\tconst _cbzF = info.render.frame, _cbzOld = materialProperties.cbzKinds !== undefined ? materialProperties.cbzKinds.get( program.cbzKind ) : undefined;\n\t\t\t\tconst _cbzStand = _cbzOld !== undefined && _cbzOld !== program && _cbzOld.program !== undefined && _cbzOld.cbzShadows <= program.cbzShadows;\n\n\t\t\t\tif ( _cbzFreshF !== _cbzF ) { _cbzFreshF = _cbzF; _cbzFreshN = 0; }\n\n\t\t\t\tif ( _cbzStand === true || _this.cbzFreshAll === true ) {\n\n\t\t\t\t\tlet _cbzGo = false;\n\n\t\t\t\t\tif ( _cbzFreshN < ( _this.cbzFreshMax || 2 ) && program.cbzPollFrame !== _cbzF ) {\n\n\t\t\t\t\t\tprogram.cbzPollFrame = _cbzF;\n\t\t\t\t\t\t_cbzGo = program.cbzLinked === true || program.isReady() === true && ( _this.cbzFreshMay === undefined || _this.cbzFreshMay( program ) === true );\n\n\t\t\t\t\t}\n\n\t\t\t\t\tif ( _cbzGo === true ) {\n\n\t\t\t\t\t\t_cbzFreshN ++;\n\t\t\t\t\t\tprogram.cbzLinked = true;\n\n\t\t\t\t\t} else if ( _cbzStand === true ) {\n\n\t\t\t\t\t\tmaterialProperties.cbzWaits = program;\n\t\t\t\t\t\tmaterialProperties.currentProgram = _cbzOld;\n\t\t\t\t\t\tmaterialProperties.uniformsList = null;\n\t\t\t\t\t\tprogram = _cbzOld;\n\n\t\t\t\t\t} else {\n\n\t\t\t\t\t\t_this.cbzDeferred = ( _this.cbzDeferred | 0 ) + 1;\n\t\t\t\t\t\treturn null;\n\n\t\t\t\t\t}\n\n\t\t\t\t}\n\n\t\t\t}\n\n\t\t\tif ( _this.cbzDeferUnlinked === true && program.cbzLinked !== true && _cbzCutNow === false && ( _currentRenderTarget === null || _currentRenderTarget.cityOpticsMain === true || material.isMeshDepthMaterial === true ) ) { // CBZ: never wait for a link (except active groundmask cut on cut surfaces, tools/three/build.mjs)\n\n\t\t\t\tconst _cbzF = info.render.frame;\n\n\t\t\t\tif ( program.cbzPollFrame === _cbzF || program.isReady() !== true || ( _this.cbzFreshMay !== undefined && _this.cbzFreshMay( program ) !== true ) ) {\n\n\t\t\t\t\tprogram.cbzPollFrame = _cbzF;\n\t\t\t\t\t_this.cbzDeferred = ( _this.cbzDeferred | 0 ) + 1;\n\t\t\t\t\treturn null;\n\n\t\t\t\t}\n\n\t\t\t\tprogram.cbzLinked = true;\n\n\t\t\t}\n\n\t\t\tif ( program.cbzDrawn !== true ) {\n\n\t\t\t\tprogram.cbzDrawn = true;\n\t\t\t\tif ( _this.cbzFreshProgram ) _this.cbzFreshProgram( program );\n\n\t\t\t}\n\n\t\t\tif ( materialProperties.cbzLast !== program ) {\n\n\t\t\t\tmaterialProperties.cbzLast = program;\n\t\t\t\tif ( program.cbzKind !== undefined ) ( materialProperties.cbzKinds || ( materialProperties.cbzKinds = new Map() ) ).set( program.cbzKind, program );\n\n\t\t\t}\n\n\t\t\tlet refreshProgram = false;\n\t\t\tlet refreshMaterial = false;\n\t\t\tlet refreshLights = false;\n\n\t\t\tconst p_uniforms = program.getUniforms(),", 1, "setProgram: defer an unlinked program"],
  // (the weather's coat, above; core/fxwarm.js holds every program for as long as the page lives, and lets go of the dry ones)
  ["build/three.module.js",
    "\t\t\tprogramCache = new WebGLPrograms( _this, environments, extensions, capabilities, bindingStates, clipping );\n",
    "\t\t\tprogramCache = new WebGLPrograms( _this, environments, extensions, capabilities, bindingStates, clipping );\n\t\t\t_this.cbzLetGo = programCache.releaseProgram; // CBZ\n", 1, "renderer.cbzLetGo"],
  ["build/three.module.js",
    "\t\t\t\tif ( program.cbzKind !== undefined ) ( materialProperties.cbzKinds || ( materialProperties.cbzKinds = new Map() ) ).set( program.cbzKind, program );\n",
    "\t\t\t\tif ( program.cbzKind !== undefined ) ( materialProperties.cbzKinds || ( materialProperties.cbzKinds = new Map() ) ).set( program.cbzKind, program );\n\t\t\t\tif ( program.cbzCoat === true ) materialProperties.programs.forEach( function ( p, k ) { if ( p.cbzCoat !== true && p.cbzKind === program.cbzKind ) { materialProperties.programs.delete( k ); materialProperties.programVariants.clear(); programCache.releaseProgram( p ); } } ); // CBZ: the dry one goes with its last wearer\n", 1, "setProgram: the one without the coat goes"],
  ["build/three.module.js",
    "\t\t\tconst program = setProgram( camera, scene, geometry, material, object );\n\n\t\t\tstate.setMaterial( material, frontFaceCW );",
    "\t\t\tconst program = setProgram( camera, scene, geometry, material, object );\n\n\t\t\tif ( program === null ) { if ( material.isMeshDepthMaterial !== true ) object._cbzOut = _cbzCard.t; return; } // CBZ: still linking; drawn when the driver is done (cbzDeferUnlinked). Whoever stands for others is asked by this whether he was drawn: core/drawpack.js linked\n\n\t\t\tstate.setMaterial( material, frontFaceCW );", 1, "renderBufferDirect: skip a deferred program"],

  // ---- SEEN FROM ONE SIDE OR FROM BOTH: ONE PROGRAM ----
  // DOUBLE_SIDED turns the normal of a back round to the eye. A material that shows only its fronts has
  // no backs in the picture (the card leaves them out), so with the turning in it, it draws what it drew;
  // without, it was another program of the same picture: 17 of 260 in Frontier, 18 in Gang City.
  ["build/three.module.js", "\t\t\tdoubleSided: material.side === DoubleSide,\n", "\t\t\tdoubleSided: material.side !== BackSide, // CBZ: (tools/three/build.mjs)\n", 1, "one or both sides: one program"],
  // ---- A PROGRAM LINKED BEFORE ANYBODY ASKED FOR IT (core/programbook.js) ----
  // renderer.cbzBook.take( vertex, fragment, first ) hands over a program that was linked ahead from the
  // very same text, or one that is in use already: two materials whose keys differ and whose text does not
  // (the key holds the words of a hook, the text what it did) share one program of the card, and with it the
  // record of what its uniforms hold. .born( .. ) is told of every one that had to be linked here.
  ["build/three.module.js", "\tconst program = gl.createProgram();\n", "\tlet program = null; // CBZ: (the book may have it)\n", 1, "WebGLProgram: program later"],
  ["build/three.module.js",
    "\tconst glVertexShader = WebGLShader( gl, gl.VERTEX_SHADER, vertexGlsl );\n\tconst glFragmentShader = WebGLShader( gl, gl.FRAGMENT_SHADER, fragmentGlsl );\n\n\tgl.attachShader( program, glVertexShader );\n\tgl.attachShader( program, glFragmentShader );\n",
    "\tconst _cbzFirst = parameters.index0AttributeName !== undefined ? parameters.index0AttributeName : parameters.morphTargets === true ? 'position' : '';\n\tlet _cbzRec = renderer.cbzBook !== undefined ? renderer.cbzBook.take( vertexGlsl, fragmentGlsl, _cbzFirst ) : null; // CBZ: core/programbook.js\n\tconst _cbzHad = _cbzRec !== null;\n\n\tprogram = _cbzHad ? _cbzRec.program : gl.createProgram();\n\n\tlet glVertexShader = _cbzHad ? _cbzRec.vs : WebGLShader( gl, gl.VERTEX_SHADER, vertexGlsl );\n\tlet glFragmentShader = _cbzHad ? _cbzRec.fs : WebGLShader( gl, gl.FRAGMENT_SHADER, fragmentGlsl );\n\n\tif ( ! _cbzHad ) {\n\n\tgl.attachShader( program, glVertexShader );\n\tgl.attachShader( program, glFragmentShader );\n", 1, "WebGLProgram: from the book"],
  ["build/three.module.js",
    "\tgl.linkProgram( program );\n\n\tfunction onFirstUse( self ) {\n",
    "\tgl.linkProgram( program );\n\n\t}\n\n\tif ( ! _cbzHad && renderer.cbzBook !== undefined ) _cbzRec = renderer.cbzBook.born( vertexGlsl, fragmentGlsl, _cbzFirst, program, glVertexShader, glFragmentShader );\n\n\tfunction onFirstUse( self ) {\n\n\t\tif ( _cbzRec !== null && _cbzRec.uniforms !== undefined ) { // CBZ: another wears it: one record of what it holds\n\n\t\t\tcachedUniforms = _cbzRec.uniforms;\n\t\t\tcachedAttributes = _cbzRec.attributes;\n\t\t\tglVertexShader = glFragmentShader = null;\n\t\t\treturn;\n\n\t\t}\n", 1, "WebGLProgram: linked here, told"],
  ["build/three.module.js",
    "\t\tcachedAttributes = fetchAttributeLocations( gl, program );\n",
    "\t\tcachedAttributes = fetchAttributeLocations( gl, program );\n\n\t\tif ( _cbzRec !== null ) { _cbzRec.uniforms = cachedUniforms; _cbzRec.attributes = cachedAttributes; }\n", 1, "WebGLProgram: what it holds"],
  ["build/three.module.js",
    "\t\tbindingStates.releaseStatesOfProgram( this );\n\n\t\tgl.deleteProgram( program );\n",
    "\t\tbindingStates.releaseStatesOfProgram( this );\n\n\t\tif ( _cbzRec === null || renderer.cbzBook.drop( _cbzRec ) ) gl.deleteProgram( program );\n", 1, "WebGLProgram: let go"],

  // ---- NO NUMBERED GETTERS ON A PROTOTYPE (Safari: every array of the page pays for them) ----
  // TSL lets you write node[ 0 ]: thirty-two getters named 0 to 31 on Node.prototype. JavaScriptCore cannot
  // tell a prototype with a numbered getter from one that arrays inherit from, so from that line on it holds
  // EVERY array of the page in its slowest form ("having a bad time": SlowPutArrayStorage), old ones and
  // new ones, until the page is closed. Making two million small arrays took 24 ms before the line and 83
  // after it, [ x, y, z ] took twice the room, and nothing of it could be optimised. It is Safari alone,
  // so every measurement in Chrome looked well, and every iPhone ran the whole game like that for the sake
  // of a renderer it does not use. The getters are put on when a WebGPURenderer is made (tools/three/entry.js).
  ["build/three.tsl.js",
    "for ( let i = 0; i < 32; i ++ ) {\n\n\tproto[ i ] = {\n",
    "const _cbzNumbered = {};\n\nfor ( let i = 0; i < 32; i ++ ) {\n\n\t_cbzNumbered[ i ] = {\n", 1, "TSL: numbered getters apart"],
  ["build/three.tsl.js",
    "Object.defineProperties( Node.prototype, proto );\n",
    "Object.defineProperties( Node.prototype, proto );\n\nexport function cbzNodeNumbers() {\n\n\tif ( ! ( 0 in Node.prototype ) ) Object.defineProperties( Node.prototype, _cbzNumbered );\n\n}\n", 1, "TSL: put on when a WebGPURenderer is made"],

  // ---- WHAT A LINKED PROGRAM NEED NOT KEEP ----
  // Upstream leaves both shaders on the program for its whole life (a crash of iOS 9 and 10, #18402). A
  // shader is its text, here 106 KB of it, once in the page and again, translated, in the browser's
  // graphics process: with 270 programs a phone held them all, and never read one again. Linked and asked
  // for its errors, a program lets its shaders go (.cbzLet: whoever shares it finds them gone already).
  ["build/three.module.js",
    "\t\t// gl.detachShader( program, glVertexShader );\n\t\t// gl.detachShader( program, glFragmentShader );\n\n\t\tgl.deleteShader( glVertexShader );\n\t\tgl.deleteShader( glFragmentShader );\n",
    "\t\tif ( program.cbzLet !== true ) { program.cbzLet = true; gl.detachShader( program, glVertexShader ); gl.detachShader( program, glFragmentShader ); gl.deleteShader( glVertexShader ); gl.deleteShader( glFragmentShader ); if ( _cbzRec !== null ) _cbzRec.vs = _cbzRec.fs = null; }\n\t\tglVertexShader = glFragmentShader = null; // (the handle alone keeps the text in Safari)\n", 1, "WebGLProgram: shaders let go when linked"],
  ["build/three.module.js",
    "\tthis.vertexShader = glVertexShader;\n\tthis.fragmentShader = glFragmentShader;\n",
    "", 1, "WebGLProgram: no handle on the shaders"],

  // ---- MORPH TARGETS: ONE UPLOAD BUFFER, HALF FLOATS (tools/three/morph-texture.js) ----
  ["build/three.module.js", "function WebGLMorphtargets( gl, capabilities, textures ) {\n", readFileSync(path.join(ROOT, "tools/three/morph-texture.js"), "utf8") + "\nfunction WebGLMorphtargets( gl, capabilities, textures ) {\n\n\tconst _cbzMorphPool = { buffer: null, bytes: 0, n: 0 }, _cbzMorphKin = new WeakMap();\n", 1, "morph targets: the texture maker"],
  ["build/three.module.js",
    "\t\t\tconst buffer = new Float32Array( width * height * 4 * morphTargetsCount );\n\n\t\t\tconst texture = new DataArrayTexture( buffer, width, height, morphTargetsCount );\n",
    "\t\t\tconst _cbzKin = _cbzMorphKin.get( morphAttribute );\n\t\t\tlet texture = _cbzKin !== undefined && _cbzKin.normals === geometry.morphAttributes.normal && _cbzKin.image.width === width && _cbzKin.image.height === height ? _cbzKin : cbzMorphTexture( _cbzMorphPool, geometry, width, height, morphTargetsCount );\n\n\t\t\tif ( ! texture ) {\n\n\t\t\tconst buffer = new Float32Array( width * height * 4 * morphTargetsCount );\n\n\t\t\ttexture = new DataArrayTexture( buffer, width, height, morphTargetsCount );\n", 1, "morph targets: made by it"],
  ["build/three.module.js",
    "\t\t\tentry = {\n\t\t\t\tcount: morphTargetsCount,\n",
    "\t\t\t}\n\n\t\t\tif ( texture !== _cbzKin ) { texture.normals = geometry.morphAttributes.normal; texture.users = 0; texture.bytes = width * height * 4 * morphTargetsCount * ( texture.type === HalfFloatType ? 2 : 4 ); _cbzMorphKin.set( morphAttribute, texture ); _cbzMorphPool.bytes += texture.bytes; _cbzMorphPool.n ++; }\n\t\t\ttexture.users ++;\n\n\t\t\tentry = {\n\t\t\t\tcount: morphTargetsCount,\n", 1, "morph targets: (its end)"],
  // ONE PICTURE FOR EVERY SHAPE WITH THE SAME TARGETS. A face in the shade of a hat, the middle tier of long hair and a beard
  // under a strap are shapes of their own round the very same list of targets, and each had a picture of it: a face of nearly
  // a megabyte lay there twice. The list is what it is made from, so the list is what it is known by; the last to leave takes it along.
  ["build/three.module.js",
    "\t\t\tif ( entry !== undefined ) entry.texture.dispose();\n",
    "\t\t\tif ( entry !== undefined ) entry.gone();\n", 1, "morph targets: other ones"],
  ["build/three.module.js",
    "\t\t\t\ttexture.dispose();\n\n\t\t\t\tmorphTextures.delete( geometry );\n",
    "\t\t\t\tif ( -- texture.users === 0 ) { texture.dispose(); if ( _cbzMorphKin.get( morphAttribute ) === texture ) _cbzMorphKin.delete( morphAttribute ); _cbzMorphPool.bytes -= texture.bytes; _cbzMorphPool.n --; }\n\n\t\t\t\tmorphTextures.delete( geometry );\n", 1, "morph targets: the last one"],

  // ---- ROUND 5: DRAW-SUBMISSION, UNIFORM, VAO & SHADOW PASS PATCHES ----
  // 1a) Skip environments.get() when both material.envMap and scene environment are null
  ["build/three.module.js",
    "\t\t\tconst envMap = environments.get( material.envMap || environment, usePMREM );\n",
    "\t\t\tconst _cbzRawEnv = material.envMap || environment;\n\t\t\tconst envMap = _cbzRawEnv === null ? null : environments.get( _cbzRawEnv, usePMREM ); // CBZ: skip WeakMap lookup when unlit/non-env\n", 1, "setProgram: skip environments.get when null"],
  // 1b) Guard dfgLUT assignment inside if ( refreshMaterial )
  ["build/three.module.js",
    "\t\t\t// Set DFG LUT for physically-based materials\n\t\t\tif ( m_uniforms.dfgLUT !== undefined ) {\n\n\t\t\t\tm_uniforms.dfgLUT.value = getDFGLUT();\n\n\t\t\t}\n\n\t\t\tif ( refreshMaterial ) {\n",
    "\t\t\tif ( refreshMaterial ) {\n\n\t\t\t\t// CBZ: Set DFG LUT only when refreshing material uniforms\n\t\t\t\tif ( m_uniforms.dfgLUT !== undefined ) {\n\n\t\t\t\t\tm_uniforms.dfgLUT.value = getDFGLUT();\n\n\t\t\t\t}\n", 1, "setProgram: guard dfgLUT inside refreshMaterial"],
  // 1c) Guard shadow map sampler uploads on refreshProgram || refreshMaterial || skinned || batched || morph || ShaderMaterial.uniformsNeedUpdate
  ["build/three.module.js",
    "\t\t\t// Pre-allocate texture units for shadow samplers before setting data textures\n\t\t\tif ( materialProperties.needsLights ) {\n",
    "\t\t\t// Pre-allocate texture units for shadow samplers before setting data textures\n\t\t\tif ( materialProperties.needsLights && ( refreshProgram || refreshMaterial || object.isSkinnedMesh || object.isBatchedMesh || morphTargets || morphNormals || morphColors || ( material.isShaderMaterial && material.uniformsNeedUpdate === true ) ) ) { // CBZ: skip redundant shadow sampler rebinds\n", 1, "setProgram: guard shadow map sampler uploads"],
  // 1d) R5's 17-variable (material, program, geometry) cache removed in R8 (bloated setProgram +34%, blew V8 inlining)
  // 2a) markUniformsLightsNeedsUpdate: also mark shadow/cascade/LTC uniforms
  ["build/three.module.js",
    "\t\t\tuniforms.hemisphereLights.needsUpdate = value;\n\n\t\t}\n",
    "\t\t\tuniforms.hemisphereLights.needsUpdate = value;\n\n\t\t\tif ( uniforms.sunShadowMatrix ) uniforms.sunShadowMatrix.needsUpdate = value;\n\t\t\tif ( uniforms.sunShadowCascade ) uniforms.sunShadowCascade.needsUpdate = value;\n\t\t\tif ( uniforms.directionalShadowMatrix ) uniforms.directionalShadowMatrix.needsUpdate = value;\n\t\t\tif ( uniforms.spotLightMatrix ) uniforms.spotLightMatrix.needsUpdate = value;\n\t\t\tif ( uniforms.pointShadowMatrix ) uniforms.pointShadowMatrix.needsUpdate = value;\n\t\t\tif ( uniforms.spotLightMap && uniforms.spotLightMap.value.length === 0 ) uniforms.spotLightMap.needsUpdate = value;\n\t\t\tif ( uniforms.ltc_1 && uniforms.ltc_1.value === null ) uniforms.ltc_1.needsUpdate = value;\n\t\t\tif ( uniforms.ltc_2 && uniforms.ltc_2.value === null ) uniforms.ltc_2.needsUpdate = value;\n\n\t\t}\n", 1, "markUniformsLightsNeedsUpdate: shadow/cascade/LTC flags"],
  // 2b) Once-per-picture fog per program
  ["build/three.module.js",
    "\t\t\t\tif ( fog && material.fog === true ) {\n\n\t\t\t\t\tmaterials.refreshFogUniforms( m_uniforms, fog );\n\n\t\t\t\t}\n",
    "\t\t\t\tif ( fog && material.fog === true ) {\n\n\t\t\t\t\tif ( program.cbzFogAt !== _cbzStamp || program.cbzFog !== fog ) {\n\n\t\t\t\t\t\tprogram.cbzFogAt = _cbzStamp;\n\t\t\t\t\t\tprogram.cbzFog = fog;\n\t\t\t\t\t\tmaterials.refreshFogUniforms( m_uniforms, fog );\n\t\t\t\t\t\tif ( m_uniforms.fogColor ) m_uniforms.fogColor.needsUpdate = true;\n\t\t\t\t\t\tif ( m_uniforms.fogNear ) m_uniforms.fogNear.needsUpdate = true;\n\t\t\t\t\t\tif ( m_uniforms.fogFar ) m_uniforms.fogFar.needsUpdate = true;\n\t\t\t\t\t\tif ( m_uniforms.fogDensity ) m_uniforms.fogDensity.needsUpdate = true;\n\n\t\t\t\t\t} else {\n\n\t\t\t\t\t\tif ( m_uniforms.fogColor ) m_uniforms.fogColor.needsUpdate = false;\n\t\t\t\t\t\tif ( m_uniforms.fogNear ) m_uniforms.fogNear.needsUpdate = false;\n\t\t\t\t\t\tif ( m_uniforms.fogFar ) m_uniforms.fogFar.needsUpdate = false;\n\t\t\t\t\t\tif ( m_uniforms.fogDensity ) m_uniforms.fogDensity.needsUpdate = false;\n\n\t\t\t\t\t}\n\n\t\t\t\t}\n", 1, "setProgram: once-per-picture fog"],
  // 2d) Pre-resolved [u0, v0, u1, v1, ...] pair list for non-ShaderMaterial uploads
  ["build/three.module.js",
    "\t\t\tmaterialProperties.uniformsList = null;\n",
    "\t\t\tmaterialProperties.uniformsList = null;\n\t\t\tmaterialProperties._cbzULV = null;\n", 4, "getProgram/getProgramVariant/cbzWaits: clear _cbzULV"],
  ["build/three.module.js",
    "\t\tfunction getUniformList( materialProperties ) {\n\n\t\t\tif ( materialProperties.uniformsList === null ) {\n\n\t\t\t\tconst progUniforms = materialProperties.currentProgram.getUniforms();\n\t\t\t\tmaterialProperties.uniformsList = WebGLUniforms.seqWithValue( progUniforms.seq, materialProperties.uniforms );\n\n\t\t\t}\n\n\t\t\treturn materialProperties.uniformsList;\n\n\t\t}\n",
    "\t\tfunction getUniformList( materialProperties ) {\n\n\t\t\tif ( materialProperties.uniformsList === null ) {\n\n\t\t\t\tconst progUniforms = materialProperties.currentProgram.getUniforms();\n\t\t\t\tmaterialProperties.uniformsList = WebGLUniforms.seqWithValue( progUniforms.seq, materialProperties.uniforms );\n\t\t\t\tmaterialProperties._cbzULV = null;\n\n\t\t\t}\n\n\t\t\treturn materialProperties.uniformsList;\n\n\t\t}\n\n\t\tfunction getUniformListPairs( materialProperties ) {\n\n\t\t\tif ( materialProperties.uniformsList === null ) materialProperties._cbzULV = null;\n\t\t\tlet pairs = materialProperties._cbzULV;\n\n\t\t\tif ( pairs === null || pairs === undefined ) {\n\n\t\t\t\tconst seq = getUniformList( materialProperties );\n\t\t\t\tconst values = materialProperties.uniforms;\n\t\t\t\tpairs = new Array( seq.length * 2 );\n\n\t\t\t\tfor ( let i = 0, n = seq.length; i < n; i ++ ) {\n\n\t\t\t\t\tconst u = seq[ i ];\n\t\t\t\t\tpairs[ i * 2 ] = u;\n\t\t\t\t\tpairs[ i * 2 + 1 ] = values[ u.id ];\n\n\t\t\t\t}\n\n\t\t\t\tmaterialProperties._cbzULV = pairs;\n\n\t\t\t}\n\n\t\t\treturn pairs;\n\n\t\t}\n", 1, "getUniformListPairs: flat [u,v,...] list"],
  ["build/three.module.js",
    "\t\t\t\tWebGLUniforms.upload( _gl, getUniformList( materialProperties ), m_uniforms, textures );\n\n\t\t\t}\n",
    "\t\t\t\tif ( material.isShaderMaterial !== true ) {\n\n\t\t\t\t\tconst _cbzPairs = getUniformListPairs( materialProperties );\n\t\t\t\t\tfor ( let _i = 0, _n = _cbzPairs.length; _i < _n; _i += 2 ) {\n\n\t\t\t\t\t\tconst _v = _cbzPairs[ _i + 1 ];\n\t\t\t\t\t\tif ( _v.needsUpdate !== false ) _cbzPairs[ _i ].setValue( _gl, _v.value, textures );\n\n\t\t\t\t\t}\n\n\t\t\t\t} else {\n\n\t\t\t\t\tWebGLUniforms.upload( _gl, getUniformList( materialProperties ), m_uniforms, textures );\n\n\t\t\t\t}\n\n\t\t\t}\n", 1, "setProgram: pair-list upload for built-in materials"],
  // 3) WebGLAttributes own-slot fast path (prototype-twin & multi-renderer safe via _cbzK)
  ["build/three.module.js",
    "\tfunction get( attribute ) {\n\n\t\tif ( attribute.isInterleavedBufferAttribute ) attribute = attribute.data;\n\n\t\treturn buffers.get( attribute );\n\n\t}\n\n\tfunction remove( attribute ) {\n\n\t\tif ( attribute.isInterleavedBufferAttribute ) attribute = attribute.data;\n\n\t\tconst data = buffers.get( attribute );\n",
    "\tfunction get( attribute ) {\n\n\t\tif ( attribute.isInterleavedBufferAttribute ) attribute = attribute.data;\n\n\t\tif ( attribute._cbzBO === _cbzK && attribute._cbzAK === attribute ) return attribute._cbzBD;\n\n\t\tconst data = buffers.get( attribute );\n\t\tif ( data !== undefined && attribute._cbzAK !== attribute ) { attribute._cbzBO = _cbzK; attribute._cbzAK = attribute; attribute._cbzBD = data; }\n\t\treturn data;\n\n\t}\n\n\tfunction remove( attribute ) {\n\n\t\tif ( attribute.isInterleavedBufferAttribute ) attribute = attribute.data;\n\n\t\tconst data = ( attribute._cbzBO === _cbzK && attribute._cbzAK === attribute ) ? attribute._cbzBD : buffers.get( attribute );\n", 1, "WebGLAttributes.get/remove: own-slot fast path"],
  ["build/three.module.js",
    "\t\tif ( attribute.isGLBufferAttribute ) {\n\n\t\t\tconst cached = buffers.get( attribute );\n\n\t\t\tif ( ! cached || cached.version < attribute.version ) {\n\n\t\t\t\tbuffers.set( attribute, {\n\t\t\t\t\tbuffer: attribute.buffer,\n\t\t\t\t\ttype: attribute.type,\n\t\t\t\t\tbytesPerElement: attribute.elementSize,\n\t\t\t\t\tversion: attribute.version\n\t\t\t\t} );\n\n\t\t\t}\n\n\t\t\treturn;\n\n\t\t}\n\n\t\tconst data = buffers.get( attribute );\n",
    "\t\tif ( attribute.isGLBufferAttribute ) {\n\n\t\t\tconst cached = ( attribute._cbzBO === _cbzK && attribute._cbzAK === attribute ) ? attribute._cbzBD : buffers.get( attribute );\n\n\t\t\tif ( ! cached || cached.version < attribute.version ) {\n\n\t\t\t\tconst _glData = {\n\t\t\t\t\tbuffer: attribute.buffer,\n\t\t\t\t\ttype: attribute.type,\n\t\t\t\t\tbytesPerElement: attribute.elementSize,\n\t\t\t\t\tversion: attribute.version\n\t\t\t\t};\n\t\t\t\tbuffers.set( attribute, _glData );\n\t\t\t\tif ( attribute._cbzBO === undefined || attribute._cbzBO === _cbzK ) { attribute._cbzBO = _cbzK; attribute._cbzAK = attribute; attribute._cbzBD = _glData; }\n\n\t\t\t}\n\n\t\t\treturn;\n\n\t\t}\n\n\t\tconst data = ( attribute._cbzBO === _cbzK && attribute._cbzAK === attribute ) ? attribute._cbzBD : buffers.get( attribute );\n", 1, "WebGLAttributes.update: own-slot fast path"],
  // 5) WebGLState.setMaterial mutation-proof scalar snapshot early-out
  ["build/three.module.js",
    "function WebGLState( gl, extensions ) {\n\n\tfunction ColorBuffer() {\n",
    "function WebGLState( gl, extensions ) {\n\n\tlet _cbzMatSnap = false, _cbzSSide = -1, _cbzSCW = false, _cbzSBlend = -1, _cbzSTrans = false, _cbzSPMA = false, _cbzSDFunc = -1, _cbzSDTest = false, _cbzSDWrite = false, _cbzSCWrite = false, _cbzSA2C = false; // CBZ: setMaterial snapshot\n\n\tfunction ColorBuffer() {\n", 1, "WebGLState: snapshot vars"],
  ["build/three.module.js",
    "\t\t\t\tif ( currentColorMask !== colorMask && ! locked ) {\n\n\t\t\t\t\tgl.colorMask( colorMask, colorMask, colorMask, colorMask );\n\t\t\t\t\tcurrentColorMask = colorMask;\n\n\t\t\t\t}\n",
    "\t\t\t\tif ( currentColorMask !== colorMask && ! locked ) {\n\n\t\t\t\t\tgl.colorMask( colorMask, colorMask, colorMask, colorMask );\n\t\t\t\t\tcurrentColorMask = colorMask;\n\t\t\t\t\t_cbzMatSnap = false;\n\n\t\t\t\t}\n", 1, "WebGLState.colorBuffer.setMask: invalidate snapshot"],
  ["build/three.module.js",
    "\t\t\t\t\tcurrentReversed = reversed;\n",
    "\t\t\t\t\tcurrentReversed = reversed;\n\t\t\t\t\t_cbzMatSnap = false;\n", 1, "WebGLState.depthBuffer.setReversed: invalidate snapshot"],
  ["build/three.module.js",
    "\t\t\t\tif ( currentDepthMask !== depthMask && ! locked ) {\n\n\t\t\t\t\tgl.depthMask( depthMask );\n\t\t\t\t\tcurrentDepthMask = depthMask;\n\n\t\t\t\t}\n",
    "\t\t\t\tif ( currentDepthMask !== depthMask && ! locked ) {\n\n\t\t\t\t\tgl.depthMask( depthMask );\n\t\t\t\t\tcurrentDepthMask = depthMask;\n\t\t\t\t\t_cbzMatSnap = false;\n\n\t\t\t\t}\n", 1, "WebGLState.depthBuffer.setMask: invalidate snapshot"],
  ["build/three.module.js",
    "\t\t\t\t\tcurrentDepthFunc = depthFunc;\n",
    "\t\t\t\t\tcurrentDepthFunc = depthFunc;\n\t\t\t\t\t_cbzMatSnap = false;\n", 1, "WebGLState.depthBuffer.setFunc: invalidate snapshot"],
  ["build/three.module.js",
    "\t\t\tsetTest: function ( depthTest ) {\n\n\t\t\t\tif ( depthTest ) {\n",
    "\t\t\tsetTest: function ( depthTest ) {\n\n\t\t\t\t_cbzMatSnap = false;\n\t\t\t\tif ( depthTest ) {\n", 1, "WebGLState.depthBuffer.setTest: invalidate snapshot"],
  ["build/three.module.js",
    "\t\t\tsetTest: function ( stencilTest ) {\n\n\t\t\t\tif ( ! locked ) {\n",
    "\t\t\tsetTest: function ( stencilTest ) {\n\n\t\t\t\t_cbzMatSnap = false;\n\t\t\t\tif ( ! locked ) {\n", 1, "WebGLState.stencilBuffer.setTest: invalidate snapshot"],
  ["build/three.module.js",
    "\tfunction enable( id ) {\n\n\t\tif ( enabledCapabilities[ id ] !== true ) {\n\n\t\t\tgl.enable( id );\n\t\t\tenabledCapabilities[ id ] = true;\n\n\t\t}\n\n\t}\n\n\tfunction disable( id ) {\n\n\t\tif ( enabledCapabilities[ id ] !== false ) {\n\n\t\t\tgl.disable( id );\n\t\t\tenabledCapabilities[ id ] = false;\n\n\t\t}\n\n\t}\n",
    "\tfunction enable( id ) {\n\n\t\tif ( enabledCapabilities[ id ] !== true ) {\n\n\t\t\tgl.enable( id );\n\t\t\tenabledCapabilities[ id ] = true;\n\t\t\t_cbzMatSnap = false;\n\n\t\t}\n\n\t}\n\n\tfunction disable( id ) {\n\n\t\tif ( enabledCapabilities[ id ] !== false ) {\n\n\t\t\tgl.disable( id );\n\t\t\tenabledCapabilities[ id ] = false;\n\t\t\t_cbzMatSnap = false;\n\n\t\t}\n\n\t}\n", 1, "WebGLState.enable/disable: invalidate snapshot"],
  ["build/three.module.js",
    "\tfunction setBlending( blending, blendEquation, blendSrc, blendDst, blendEquationAlpha, blendSrcAlpha, blendDstAlpha, blendColor, blendAlpha, premultipliedAlpha ) {\n",
    "\tfunction setBlending( blending, blendEquation, blendSrc, blendDst, blendEquationAlpha, blendSrcAlpha, blendDstAlpha, blendColor, blendAlpha, premultipliedAlpha ) {\n\n\t\t_cbzMatSnap = false;\n", 1, "WebGLState.setBlending: invalidate snapshot"],
  ["build/three.module.js",
    "\tfunction setMaterial( material, frontFaceCW ) {\n\n\t\tmaterial.side === DoubleSide\n",
    "\tfunction setMaterial( material, frontFaceCW ) {\n\n\t\tconst _sBlend = material.blending, _sStencil = material.stencilWrite, _sPoly = material.polygonOffset;\n\t\tif ( _cbzMatSnap && _sBlend !== CustomBlending && ! _sStencil && ! _sPoly &&\n\t\t\tmaterial.side === _cbzSSide && frontFaceCW === _cbzSCW && _sBlend === _cbzSBlend &&\n\t\t\tmaterial.transparent === _cbzSTrans && material.premultipliedAlpha === _cbzSPMA &&\n\t\t\tmaterial.depthFunc === _cbzSDFunc && material.depthTest === _cbzSDTest &&\n\t\t\tmaterial.depthWrite === _cbzSDWrite && material.colorWrite === _cbzSCWrite &&\n\t\t\t( material.alphaToCoverage === true ) === _cbzSA2C ) {\n\n\t\t\treturn;\n\n\t\t}\n\n\t\tmaterial.side === DoubleSide\n", 1, "WebGLState.setMaterial: scalar snapshot early-out"],
  ["build/three.module.js",
    "\t\tmaterial.alphaToCoverage === true\n\t\t\t? enable( gl.SAMPLE_ALPHA_TO_COVERAGE )\n\t\t\t: disable( gl.SAMPLE_ALPHA_TO_COVERAGE );\n\n\t}\n",
    "\t\tmaterial.alphaToCoverage === true\n\t\t\t? enable( gl.SAMPLE_ALPHA_TO_COVERAGE )\n\t\t\t: disable( gl.SAMPLE_ALPHA_TO_COVERAGE );\n\n\t\tif ( _sBlend !== CustomBlending && ! _sStencil && ! _sPoly ) {\n\n\t\t\t_cbzMatSnap = true;\n\t\t\t_cbzSSide = material.side; _cbzSCW = frontFaceCW; _cbzSBlend = _sBlend;\n\t\t\t_cbzSTrans = material.transparent; _cbzSPMA = material.premultipliedAlpha;\n\t\t\t_cbzSDFunc = material.depthFunc; _cbzSDTest = material.depthTest;\n\t\t\t_cbzSDWrite = material.depthWrite; _cbzSCWrite = material.colorWrite;\n\t\t\t_cbzSA2C = material.alphaToCoverage === true;\n\n\t\t} else {\n\n\t\t\t_cbzMatSnap = false;\n\n\t\t}\n\n\t}\n", 1, "WebGLState.setMaterial: save scalar snapshot"],
  ["build/three.module.js",
    "\tfunction setFlipSided( flipSided ) {\n\n\t\tif ( currentFlipSided !== flipSided ) {\n",
    "\tfunction setFlipSided( flipSided ) {\n\n\t\tif ( currentFlipSided !== flipSided ) {\n\n\t\t\t_cbzMatSnap = false;\n", 1, "WebGLState.setFlipSided: invalidate snapshot"],
  ["build/three.module.js",
    "\tfunction setCullFace( cullFace ) {\n",
    "\tfunction setCullFace( cullFace ) {\n\n\t\t_cbzMatSnap = false;\n", 1, "WebGLState.setCullFace: invalidate snapshot"],
  ["build/three.module.js",
    "\tfunction setPolygonOffset( polygonOffset, factor, units ) {\n",
    "\tfunction setPolygonOffset( polygonOffset, factor, units ) {\n\n\t\t_cbzMatSnap = false;\n", 1, "WebGLState.setPolygonOffset: invalidate snapshot"],
  ["build/three.module.js",
    "\t\tcurrentFlipSided = null;\n\t\tcurrentCullFace = null;\n",
    "\t\tcurrentFlipSided = null;\n\t\tcurrentCullFace = null;\n\t\t_cbzMatSnap = false;\n", 1, "WebGLState.reset: invalidate snapshot"],
  // 6) WebGLBindingStates.getBindingState direct slot on geometry + closure tuple cache
  ["build/three.module.js",
    "\tlet currentState = defaultState;\n\tlet forceUpdate = false;\n",
    "\tlet currentState = defaultState;\n\tlet forceUpdate = false;\n\tlet _cbzVaoGen = {};\n\tlet _lg = null, _lo = -1, _lp = null, _lw = false, _ls = null; // CBZ: direct VAO lookup cache\n", 1, "WebGLBindingStates: direct VAO cache vars"],
  ["build/three.module.js",
    "\tfunction getBindingState( object, geometry, program, material ) {\n\n\t\tconst wireframe = ( material.wireframe === true );\n\n\t\tlet objectMap = bindingStates[ geometry.id ];\n\n\t\tif ( objectMap === undefined ) {\n\n\t\t\tobjectMap = {};\n\t\t\tbindingStates[ geometry.id ] = objectMap;\n\n\t\t}\n\n\t\t// Each InstancedMesh requires unique binding states because it contains instanced attributes.\n\t\tconst objectId = ( object.isInstancedMesh === true ) ? object.id : 0;\n\n\t\tlet programMap = objectMap[ objectId ];\n\n\t\tif ( programMap === undefined ) {\n\n\t\t\tprogramMap = {};\n\t\t\tobjectMap[ objectId ] = programMap;\n\n\t\t}\n\n\t\tlet stateMap = programMap[ program.id ];\n\n\t\tif ( stateMap === undefined ) {\n\n\t\t\tstateMap = {};\n\t\t\tprogramMap[ program.id ] = stateMap;\n\n\t\t}\n\n\t\tlet state = stateMap[ wireframe ];\n\n\t\tif ( state === undefined ) {\n\n\t\t\tstate = createBindingState( createVertexArrayObject() );\n\t\t\tstateMap[ wireframe ] = state;\n\n\t\t}\n\n\t\treturn state;\n\n\t}\n",
    "\tfunction getBindingState( object, geometry, program, material ) {\n\n\t\tconst wireframe = ( material.wireframe === true );\n\t\tconst objectId = ( object.isInstancedMesh === true ) ? object.id : 0;\n\n\t\tif ( geometry === _lg && objectId === _lo && program === _lp && wireframe === _lw ) return _ls;\n\n\t\tif ( objectId === 0 && wireframe === false && geometry._cbzVaoGen === _cbzVaoGen && geometry._cbzVaoP === program ) {\n\n\t\t\t_lg = geometry; _lo = 0; _lp = program; _lw = false; _ls = geometry._cbzVaoS;\n\t\t\treturn _ls;\n\n\t\t}\n\n\t\tlet objectMap = bindingStates[ geometry.id ];\n\n\t\tif ( objectMap === undefined ) {\n\n\t\t\tobjectMap = {};\n\t\t\tbindingStates[ geometry.id ] = objectMap;\n\n\t\t}\n\n\t\t// Each InstancedMesh requires unique binding states because it contains instanced attributes.\n\t\tlet programMap = objectMap[ objectId ];\n\n\t\tif ( programMap === undefined ) {\n\n\t\t\tprogramMap = {};\n\t\t\tobjectMap[ objectId ] = programMap;\n\n\t\t}\n\n\t\tlet stateMap = programMap[ program.id ];\n\n\t\tif ( stateMap === undefined ) {\n\n\t\t\tstateMap = {};\n\t\t\tprogramMap[ program.id ] = stateMap;\n\n\t\t}\n\n\t\tlet state = stateMap[ wireframe ];\n\n\t\tif ( state === undefined ) {\n\n\t\t\tstate = createBindingState( createVertexArrayObject() );\n\t\t\tstateMap[ wireframe ] = state;\n\n\t\t}\n\n\t\tif ( objectId === 0 && wireframe === false && ( geometry._cbzVaoGen === undefined || geometry._cbzVaoGen !== _cbzVaoGen || geometry._cbzVaoP !== program ) ) {\n\n\t\t\tgeometry._cbzVaoP = program;\n\t\t\tgeometry._cbzVaoS = state;\n\t\t\tgeometry._cbzVaoGen = _cbzVaoGen;\n\n\t\t}\n\n\t\t_lg = geometry; _lo = objectId; _lp = program; _lw = wireframe; _ls = state;\n\t\treturn state;\n\n\t}\n", 1, "WebGLBindingStates.getBindingState: direct geometry slot + tuple cache"],
  ["build/three.module.js",
    "\tfunction releaseStatesOfGeometry( geometry ) {\n\n\t\tif ( bindingStates[ geometry.id ] === undefined ) return;\n",
    "\tfunction releaseStatesOfGeometry( geometry ) {\n\n\t\tgeometry._cbzVaoP = undefined; geometry._cbzVaoS = undefined; geometry._cbzVaoGen = undefined;\n\t\tif ( _lg === geometry ) _lg = null;\n\n\t\tif ( bindingStates[ geometry.id ] === undefined ) return;\n\t\tif ( _cbzDrawnWith.size > 0 ) for ( const _k in bindingStates[ geometry.id ] ) { const _on = _cbzDrawnWith.get( + _k ); if ( _on !== undefined ) _on.delete( geometry.id ); }\n", 1, "WebGLBindingStates.releaseStatesOfGeometry: clear geometry VAO slot"],
  ["build/three.module.js",
    "\tfunction releaseStatesOfProgram( program ) {\n",
    "\tfunction releaseStatesOfProgram( program ) {\n\n\t\t_cbzVaoGen = {}; _lg = null;\n", 1, "WebGLBindingStates.releaseStatesOfProgram: bump _cbzVaoGen"],
  ["build/three.module.js",
    "\tfunction releaseStatesOfObject( object ) {\n",
    "\tfunction releaseStatesOfObject( object ) {\n\n\t\tconst _roId = ( object.isInstancedMesh === true ) ? object.id : 0;\n\t\tif ( _roId === 0 ) _cbzVaoGen = {};\n\t\tif ( _lo === _roId ) _lg = null;\n", 1, "WebGLBindingStates.releaseStatesOfObject: invalidate VAO cache"],
  /* AN INSTANCED MESH KNOWS WHICH SHAPES IT WAS DRAWN WITH. Letting one go looked through every shape on the card for states of
     its own (r187 upstream): up to 160 ms in one picture for a handful of people's pools, in the middle of a crash. */
  ["build/three.module.js",
    "\t\tif ( programMap === undefined ) {\n\n\t\t\tprogramMap = {};\n\t\t\tobjectMap[ objectId ] = programMap;\n\n\t\t}\n",
    "\t\tif ( programMap === undefined ) {\n\n\t\t\tprogramMap = {};\n\t\t\tobjectMap[ objectId ] = programMap;\n\t\t\tif ( objectId !== 0 ) { let _on = _cbzDrawnWith.get( objectId ); if ( _on === undefined ) _cbzDrawnWith.set( objectId, _on = new Set() ); _on.add( geometry.id ); }\n\n\t\t}\n", 1, "WebGLBindingStates.getBindingState: note an instanced mesh's shapes"],
  ["build/three.module.js",
    "\tlet _lg = null, _lo = -1, _lp = null, _lw = false, _ls = null; // CBZ: direct VAO lookup cache\n",
    "\tlet _lg = null, _lo = -1, _lp = null, _lw = false, _ls = null; // CBZ: direct VAO lookup cache\n\tconst _cbzDrawnWith = new Map(); // CBZ: instanced mesh id -> ids of the shapes it has states with\n", 1, "WebGLBindingStates: instanced mesh -> shapes"],
  ["build/three.module.js",
    "\t\tif ( _lo === _roId ) _lg = null;\n\n\t\tfor ( const geometryId in bindingStates ) {\n\n\t\t\tconst objectMap = bindingStates[ geometryId ];\n",
    "\t\tif ( _lo === _roId ) _lg = null;\n\t\tconst _on = _roId === 0 ? Object.keys( bindingStates ) : _cbzDrawnWith.get( _roId );\n\t\tif ( _on === undefined ) return;\n\t\t_cbzDrawnWith.delete( _roId );\n\n\t\tfor ( const geometryId of _on ) {\n\n\t\t\tconst objectMap = bindingStates[ geometryId ];\n\t\t\tif ( objectMap === undefined ) continue;\n", 1, "WebGLBindingStates.releaseStatesOfObject: only its own shapes"],
  ["build/three.module.js",
    "\tfunction reset() {\n\n\t\tresetDefaultState();\n\t\tforceUpdate = true;\n",
    "\tfunction reset() {\n\n\t\t_cbzVaoGen = {}; _lg = null;\n\t\tresetDefaultState();\n\t\tforceUpdate = true;\n", 1, "WebGLBindingStates.reset: bump _cbzVaoGen"],
  ["build/three.module.js",
    "\tfunction dispose() {\n\n\t\treset();\n",
    "\tfunction dispose() {\n\n\t\t_cbzVaoGen = {}; _lg = null;\n\t\treset();\n", 1, "WebGLBindingStates.dispose: bump _cbzVaoGen"],
  // 7) WebGLRenderList programId-first + flat materialId in painterSortStable
  ["build/three.module.js",
    "\t} else if ( a.material.id !== b.material.id ) {\n\n\t\treturn a.material.id - b.material.id;\n",
    "\t} else if ( a.programId !== b.programId ) {\n\n\t\treturn a.programId - b.programId;\n\n\t} else if ( a.materialId !== b.materialId ) {\n\n\t\treturn a.materialId - b.materialId;\n", 1, "painterSortStable: programId-first + flat materialId"],
  ["build/three.module.js",
    "\t\tlet renderItem = renderItems[ renderItemsIndex ];\n\n\t\tif ( renderItem === undefined ) {\n",
    "\t\tlet renderItem = renderItems[ renderItemsIndex ];\n\t\tconst _pId = ( material._cbzPK === material && material._cbzPM !== undefined && material._cbzPM.currentProgram !== undefined && material._cbzPM.currentProgram !== null ) ? material._cbzPM.currentProgram.id : 0;\n\n\t\tif ( renderItem === undefined ) {\n", 1, "getNextRenderItem: compute programId"],
  ["build/three.module.js",
    "\t\t\t\tmaterial: material,\n\t\t\t\tmaterialVariant: materialVariant( object ),\n",
    "\t\t\t\tmaterial: material,\n\t\t\t\tprogramId: _pId,\n\t\t\t\tmaterialId: material.id,\n\t\t\t\tmaterialVariant: materialVariant( object ),\n", 1, "getNextRenderItem: store programId + materialId"],
  ["build/three.module.js",
    "\t\t\trenderItem.material = material;\n\t\t\trenderItem.materialVariant = materialVariant( object );\n",
    "\t\t\trenderItem.material = material;\n\t\t\trenderItem.programId = _pId;\n\t\t\trenderItem.materialId = material.id;\n\t\t\trenderItem.materialVariant = materialVariant( object );\n", 1, "getNextRenderItem(reuse): store programId + materialId"],
  ["build/three.module.js", "\t\trenderItemsIndex = 0;\n\n\t\topaque.length = 0;\n\t\ttransmissive.length = 0;\n\t\ttransparent.length = 0;\n",
    "\t\trenderItemsIndex = 0;\n\t\topaques = transmissives = transparents = 0;\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\tconst renderItems = [];\n\tlet renderItemsIndex = 0;\n\n\tconst opaque = [];",
    "\tconst renderItems = [];\n\tlet renderItemsIndex = 0, opaques = 0, transmissives = 0, transparents = 0;\n\n\tconst opaque = [];", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\t\topaque.push( renderItem );\n",
    "\t\t\topaque[ opaques ++ ] = renderItem;\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\t\topaque.unshift( renderItem );\n",
    "\t\t\tfor ( let i = opaques ++; i > 0; i -- ) opaque[ i ] = opaque[ i - 1 ];\n\t\t\topaque[ 0 ] = renderItem;\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\tif ( opaque.length > 1 ) opaque.sort( customOpaqueSort || painterSortStable );\n",
    "\t\t_cbzSort( opaque, customOpaqueSort || painterSortStable );\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\t\ttransmissive.push( renderItem );\n",
    "\t\t\ttransmissive[ transmissives ++ ] = renderItem;\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\t\ttransmissive.unshift( renderItem );\n",
    "\t\t\tfor ( let i = transmissives ++; i > 0; i -- ) transmissive[ i ] = transmissive[ i - 1 ];\n\t\t\ttransmissive[ 0 ] = renderItem;\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\tif ( transmissive.length > 1 ) transmissive.sort( customTransparentSort || reversePainterSortStable );\n",
    "\t\t_cbzSort( transmissive, customTransparentSort || reversePainterSortStable );\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\t\ttransparent.push( renderItem );\n",
    "\t\t\ttransparent[ transparents ++ ] = renderItem;\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\t\ttransparent.unshift( renderItem );\n",
    "\t\t\tfor ( let i = transparents ++; i > 0; i -- ) transparent[ i ] = transparent[ i - 1 ];\n\t\t\ttransparent[ 0 ] = renderItem;\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\tif ( transparent.length > 1 ) transparent.sort( customTransparentSort || reversePainterSortStable );\n",
    "\t\t_cbzSort( transparent, customTransparentSort || reversePainterSortStable );\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "\t\t// Clear references from inactive renderItems in the list\n",
    "\t\topaque.length = opaques; transmissive.length = transmissives; transparent.length = transparents;\n\n\t\t// Clear references from inactive renderItems in the list\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "function WebGLRenderList() {\n",
    "// Array.sort's order (equal ones stay as they stood), with no new array:\n// Safari's own makes two or three copies of the list each time.\nlet _cbzHalf = [];\nfunction _cbzSort( list, before, n = list.length ) {\n\n\tfor ( let from = 0; from < n; from += 8 ) {\n\n\t\tconst to = Math.min( from + 8, n );\n\t\tfor ( let i = from + 1; i < to; i ++ ) {\n\n\t\t\tconst one = list[ i ];\n\t\t\tlet k = i - 1;\n\t\t\tfor ( ; k >= from && before( list[ k ], one ) > 0; k -- ) list[ k + 1 ] = list[ k ];\n\t\t\tlist[ k + 1 ] = one;\n\n\t\t}\n\n\t}\n\n\tfor ( let run = 8; run < n; run *= 2 ) {\n\n\t\tfor ( let from = 0; from + run < n; from += run * 2 ) {\n\n\t\t\tconst mid = from + run, to = Math.min( mid + run, n );\n\t\t\tif ( before( list[ mid - 1 ], list[ mid ] ) <= 0 ) continue;\n\t\t\tfor ( let i = 0; i < run; i ++ ) _cbzHalf[ i ] = list[ from + i ];\n\t\t\tlet a = 0, b = mid, k = from;\n\t\t\twhile ( a < run && b < to ) list[ k ++ ] = before( _cbzHalf[ a ], list[ b ] ) <= 0 ? _cbzHalf[ a ++ ] : list[ b ++ ];\n\t\t\twhile ( a < run ) list[ k ++ ] = _cbzHalf[ a ++ ];\n\n\t\t}\n\n\t}\n\n\treturn list;\n\n}\n\nfunction WebGLRenderList() {\n", 1, "the draw lists keep their room and are sorted without a copy"],
  ["build/three.module.js", "export { ACESFilmicToneMapping,",
    "export { _cbzSort as sortInPlace, ACESFilmicToneMapping,", 1, "sortInPlace for the game's own lists"],
  // ---- ROUND 11: DUMMY LIGHT CONSTANT VIEW POS ----
  ["build/three.module.js",
    "\t\t\t} else if ( light.isSpotLight ) {\n\n\t\t\t\tconst uniforms = state.spot[ spotLength ];\n\n\t\t\t\tuniforms.position.setFromMatrixPosition( light.matrixWorld );\n\t\t\t\tuniforms.position.applyMatrix4( viewMatrix );\n\n\t\t\t\tuniforms.direction.setFromMatrixPosition( light.matrixWorld );\n\t\t\t\tvector3.setFromMatrixPosition( light.target.matrixWorld );\n\t\t\t\tuniforms.direction.sub( vector3 );\n\t\t\t\tuniforms.direction.transformDirection( viewMatrix );\n\n\t\t\t\tspotLength ++;\n",
    "\t\t\t} else if ( light.isSpotLight ) {\n\n\t\t\t\tconst uniforms = state.spot[ spotLength ];\n\n\t\t\t\tif ( uniforms.color.r === 0 && uniforms.color.g === 0 && uniforms.color.b === 0 ) { // CBZ: constant dummy spot light skips uniform3fv IPC\n\n\t\t\t\t\tuniforms.position.set( 0, - 4000, 0 );\n\t\t\t\t\tuniforms.direction.set( 0, 1, 0 );\n\n\t\t\t\t} else {\n\n\t\t\t\t\tuniforms.position.setFromMatrixPosition( light.matrixWorld );\n\t\t\t\t\tuniforms.position.applyMatrix4( viewMatrix );\n\n\t\t\t\t\tuniforms.direction.setFromMatrixPosition( light.matrixWorld );\n\t\t\t\t\tvector3.setFromMatrixPosition( light.target.matrixWorld );\n\t\t\t\t\tuniforms.direction.sub( vector3 );\n\t\t\t\t\tuniforms.direction.transformDirection( viewMatrix );\n\n\t\t\t\t}\n\n\t\t\t\tspotLength ++;\n", 1, "WebGLLights.setupView: constant black dummy SpotLight"],
  ["build/three.module.js",
    "\t\t\t} else if ( light.isPointLight ) {\n\n\t\t\t\tconst uniforms = state.point[ pointLength ];\n\n\t\t\t\tuniforms.position.setFromMatrixPosition( light.matrixWorld );\n\t\t\t\tuniforms.position.applyMatrix4( viewMatrix );\n\n\t\t\t\tpointLength ++;\n",
    "\t\t\t} else if ( light.isPointLight ) {\n\n\t\t\t\tconst uniforms = state.point[ pointLength ];\n\n\t\t\t\tif ( uniforms.color.r === 0 && uniforms.color.g === 0 && uniforms.color.b === 0 ) { // CBZ: constant dummy point light skips uniform3fv IPC\n\n\t\t\t\t\tuniforms.position.set( 0, - 4000, 0 );\n\n\t\t\t\t} else {\n\n\t\t\t\t\tuniforms.position.setFromMatrixPosition( light.matrixWorld );\n\t\t\t\t\tuniforms.position.applyMatrix4( viewMatrix );\n\n\t\t\t\t}\n\n\t\t\t\tpointLength ++;\n", 1, "WebGLLights.setupView: constant black dummy PointLight"],
  // 8a) renderObjects inlined layer mask
  ["build/three.module.js",
    "\t\t\t\tif ( object.layers.test( camera.layers ) ) {\n",
    "\t\t\t\tif ( ( ( object.layV === undefined ? 1 : object.layV.mask ) & camera.layers.mask ) !== 0 ) { // CBZ: inlined layer mask test\n", 1, "renderObjects: inline layer mask test"],
  // 8b) setValueV3f unrolled 3-float array fallback (keeping _cbzF3 uniform3fv intact)
  ["build/three.module.js",
    "\t\t\tcache[ 2 ] = v.b;\n\n\t\t}\n\n\t} else {\n\n\t\tif ( arraysEqual( cache, v ) ) return;\n\n\t\tgl.uniform3fv( this.addr, v );\n\n\t\tcopyArray( cache, v );\n\n\t}\n",
    "\t\t\tcache[ 2 ] = v.b;\n\n\t\t}\n\n\t} else if ( v.length === 3 ) { // CBZ: avoid megamorphic arraysEqual/copyArray on vec3 arrays\n\n\t\tconst v0 = v[ 0 ], v1 = v[ 1 ], v2 = v[ 2 ];\n\t\tif ( cache[ 0 ] === v0 && cache[ 1 ] === v1 && cache[ 2 ] === v2 ) return;\n\t\t_cbzF3[ 0 ] = v0; _cbzF3[ 1 ] = v1; _cbzF3[ 2 ] = v2;\n\t\tgl.uniform3fv( this.addr, _cbzF3 );\n\t\tcache[ 0 ] = v0; cache[ 1 ] = v1; cache[ 2 ] = v2;\n\n\t} else {\n\n\t\tif ( arraysEqual( cache, v ) ) return;\n\n\t\tgl.uniform3fv( this.addr, v );\n\n\t\tcopyArray( cache, v );\n\n\t}\n", 1, "setValueV3f: unrolled 3-float array fast path"],

  // ---- DRACOLoader's default decoder URLs, made at module load ------------
  // `new URL(.., import.meta.url)` at top level throws in the node vm checks
  // (no URL there) and means nothing in a classic script; the game always
  // calls setDecoderPath (city/playercars.js -> src/vendor/draco/gltf/).
  ["examples/jsm/loaders/DRACOLoader.js",
    "new URL( ",
    "_cbzURL( ", 5, "DRACOLoader: lazy default URLs"],
  ["examples/jsm/loaders/DRACOLoader.js",
    "const _taskCache = new WeakMap();",
    "const _taskCache = new WeakMap();\nfunction _cbzURL( a, b ) { return { toString() { try { return new URL( a, b ).toString(); } catch ( e ) { return a; } } }; }", 1, "DRACOLoader: URL helper"],
  // A restored renderer shares the same JS canvas, but none of its previous
  // GPU handles. Detach old managers from their long-lived dispose listeners
  // without holding a list of every texture, mesh and geometry in the world.
  ["build/three.module.js", "function WebGLGeometries( gl, attributes, info, bindingStates ) {",
    `const _cbzDisposers = new WeakMap();
function _cbzScopedDispose( gl, dispose ) {
  let list = _cbzDisposers.get( gl );
  if ( ! list ) _cbzDisposers.set( gl, list = [] );
  function scoped( event ) {
    if ( dispose ) dispose( event );
    else event.target.removeEventListener( 'dispose', scoped );
  }
  list.push( () => { dispose = null; } );
  return scoped;
}
function WebGLGeometries( gl, attributes, info, bindingStates ) {`, 1, "scope GL cleanup to one context generation"],
  ["build/three.module.js", "function onContextRestore( /* event */ ) {",
    `function onContextRestore( /* event */ ) {
      const stale = _cbzDisposers.get( _gl );
      if ( stale ) { for ( const detach of stale ) detach(); _cbzDisposers.delete( _gl ); }`, 1, "release invalid GL cleanup callbacks"],
  // ---- WHAT A LOOK AT A PROGRAM LEAVES BEHIND ----
  // A material worn by things of two kinds (skinned and not, instanced and not) asks for its
  // program at every change of kind: 130 fields, a list of 80 and a key, for a program it has.
  // The fields and the list are written over, until a program is compiled from them: then
  // onBeforeCompile may keep them.
  ["build/three.module.js", /\t\tconst parameters = \{\n([\s\S]*?)\n\t\t\};/,
    (m, fields) => "\t\tconst parameters = _cbzParameters;\n" + fields.replace(/^\t\t\t(\w+): ([\s\S]*?),?( \/\/.*)?(?=\n\s*(?:\n\t\t\t\w+: |\/\/)|\n\t\t\t\w+: |$(?![\s\S]))/gm, "\t\t\tparameters.$1 = $2;$3"), 1, "getParameters: one object, written over"],
  ["build/three.module.js", "\tconst _activeChannels = new Set();\n",
    "\tconst _activeChannels = new Set(), _cbzKey = [];\n\tlet _cbzParameters = {};\n", 1, "getParameters: the object"],
  ["build/three.module.js", "\tfunction getUniforms( material ) {\n",
    "\tfunction getUniforms( material ) {\n\n\t\t_cbzParameters = {}; // CBZ: a program is being made of the last ones\n", 1, "getParameters: a new object after a compile"],
  ["build/three.module.js", "\tfunction getProgramCacheKey( parameters ) {\n\n\t\tconst array = [];\n",
    "\tfunction getProgramCacheKey( parameters ) {\n\n\t\tconst array = _cbzKey;\n\t\tarray.length = 0;\n", 1, "getProgramCacheKey: one list, written over"],
  // Fourteen passes over a shader of 100 KB, each making the whole text again: one pass.
  ["build/three.module.js", /\treturn string\n\t\t\.replace\( \/NUM_SUN_LIGHTS\/g[\s\S]*?numLightProbeGrids \);\n/,
    `\treturn string.replace( /NUM_(SUN_LIGHTS|DIR_LIGHTS|SPOT_LIGHTS|SPOT_LIGHT_MAPS|SPOT_LIGHT_COORDS|RECT_AREA_LIGHTS|POINT_LIGHTS|HEMI_LIGHTS|SUN_LIGHT_SHADOWS|DIR_LIGHT_SHADOWS|SPOT_LIGHT_SHADOWS_WITH_MAPS|SPOT_LIGHT_SHADOWS|POINT_LIGHT_SHADOWS|LIGHT_PROBE_GRIDS)/g, ( match, name ) => {

		switch ( name ) {

			case 'SUN_LIGHTS': return parameters.numSunLights;
			case 'DIR_LIGHTS': return parameters.numDirLights;
			case 'SPOT_LIGHTS': return parameters.numSpotLights;
			case 'SPOT_LIGHT_MAPS': return parameters.numSpotLightMaps;
			case 'SPOT_LIGHT_COORDS': return numSpotLightCoords;
			case 'RECT_AREA_LIGHTS': return parameters.numRectAreaLights;
			case 'POINT_LIGHTS': return parameters.numPointLights;
			case 'HEMI_LIGHTS': return parameters.numHemiLights;
			case 'SUN_LIGHT_SHADOWS': return parameters.numSunLightShadows;
			case 'DIR_LIGHT_SHADOWS': return parameters.numDirLightShadows;
			case 'SPOT_LIGHT_SHADOWS_WITH_MAPS': return parameters.numSpotLightShadowsWithMaps;
			case 'SPOT_LIGHT_SHADOWS': return parameters.numSpotLightShadows;
			case 'POINT_LIGHT_SHADOWS': return parameters.numPointLightShadows;
			default: return parameters.numLightProbeGrids;

		}

	} );
`, 1, "replaceLightNums: one pass"],
  ...["Geometry", "InstancedMesh", "Texture", "RenderTarget", "UniformsGroups"].map(kind => {
    const name = "on" + kind + "Dispose", gl = /Texture|RenderTarget/.test(kind) ? "_gl" : "gl";
    return ["build/three.module.js", "function " + name + "( event ) {",
      "const " + name + " = _cbzScopedDispose( " + gl + ", _" + name + " );\n\tfunction _" + name + "( event ) {", 1, "scope " + name];
  }),
  // ---- THREE SMALL NUMBERS TAKE THE ROOM OF FOUR ON THE CARD ------------------
  // A normal or a colour of three bytes (or three half words) lies at a step Metal does not take: its steps are
  // whole words. ANGLE, which is WebGL on every Apple device, then keeps ANOTHER buffer beside the one it was sent,
  // four numbers a corner, and fills it on the card again whenever the first is written (VertexArrayMtl.mm,
  // kVertexAttribBufferStrideAlignment). So these buffers lay there twice, 7 MB of a street too much. They are sent
  // four a corner now, the fourth a nought nobody reads (the pointer still says three), and there is one of each.
  // Positions of three half words are left as they are: core/batch.js cuts pieces out of them where they lie.
  // `wide` in three's own record of a buffer says so to whoever reads one back (core/batch.js tight).
  // A NORMAL THAT IS KEPT IN FLOATS goes the same way: on a phone (BufferAttribute.cbzDirs, core/heldpack.js) a geometry's
  // "normal" of three floats, every one of length one, lies on the card as three bytes of four, 4 bytes a corner and not 12,
  // at most 0.4 degrees off. `array` stays the floats it was, for everybody who reads or writes it. `dir` in the record says so.
  ["build/three.module.js",
    "function WebGLAttributes( gl ) {\n",
    "const _cbzWideRoom = new ArrayBuffer( 131072 );\nfunction _cbzIsWide( attribute, array ) { return attribute.itemSize === 3 && ! attribute._cbzRoom && array.length % 3 === 0 && ( array instanceof Int8Array || array instanceof Int16Array || array instanceof Uint8Array || array instanceof Uint8ClampedArray || array instanceof Uint16Array ); }\nfunction _cbzSendWide( gl, target, array, from, count ) { // corners\n\n\tconst B = array.BYTES_PER_ELEMENT, S = new array.constructor( _cbzWideRoom ), room = S.length >> 2;\n\tfor ( let a = from, end = from + count; a < end; a += room ) {\n\n\t\tconst n = Math.min( room, end - a );\n\t\tfor ( let i = 0, s = a * 3, d = 0; i < n; i ++, s += 3, d += 4 ) { S[ d ] = array[ s ]; S[ d + 1 ] = array[ s + 1 ]; S[ d + 2 ] = array[ s + 2 ]; S[ d + 3 ] = 0; }\n\t\tgl.bufferSubData( target, a * 4 * B, S, 0, n * 4 );\n\n\t}\n\n}\n" +
    // (_cbzDir: 1 a normal nobody has looked at, 2 its corners are directions, 0 they are not. Looked at once, at its first upload)
    "function _cbzIsDir( attribute, array ) {\n\n\tif ( ! ( attribute._cbzDir > 0 ) || ! ( array instanceof Float32Array ) || attribute._cbzRoom || array.length % 3 !== 0 ) return false;\n\tif ( attribute._cbzDir === 2 ) return true;\n\tfor ( let i = 0; i < array.length; i += 3 ) { const l = array[ i ] * array[ i ] + array[ i + 1 ] * array[ i + 1 ] + array[ i + 2 ] * array[ i + 2 ]; if ( l !== 0 && ! ( l > 0.98 && l < 1.02 ) ) { attribute._cbzDir = 0; return false; } }\n\tattribute._cbzDir = 2;\n\treturn true;\n\n}\n" +
    "function _cbzSendDir( gl, target, array, from, count ) { // corners: floats, one long, as bytes\n\n\tconst S = new Int8Array( _cbzWideRoom ), room = S.length >> 2;\n\tfor ( let a = from, end = from + count; a < end; a += room ) {\n\n\t\tconst n = Math.min( room, end - a );\n\t\tfor ( let i = 0, s = a * 3, d = 0; i < n; i ++, s += 3, d += 4 ) {\n\n\t\t\tconst x = array[ s ], y = array[ s + 1 ], z = array[ s + 2 ], l = x * x + y * y + z * z, m = l > 0 && ! ( l > 0.98 && l < 1.02 ) ? 127 / Math.sqrt( l ) : 127;\n\t\t\tS[ d ] = Math.max( - 127, Math.min( 127, Math.round( x * m ) ) ); S[ d + 1 ] = Math.max( - 127, Math.min( 127, Math.round( y * m ) ) ); S[ d + 2 ] = Math.max( - 127, Math.min( 127, Math.round( z * m ) ) ); S[ d + 3 ] = 0;\n\n\t\t}\n\t\tgl.bufferSubData( target, a * 4, S, 0, n * 4 );\n\n\t}\n\n}\nfunction WebGLAttributes( gl ) {\n", 1, "three small numbers: sent as four"],
  ["build/three.module.js",
    "\t\tgl.bufferData( bufferType, array, usage );\n",
    "\t\tconst small = _cbzCard.small === attribute, dir = small || _cbzIsDir( attribute, array ), wide = dir || _cbzIsWide( attribute, array ) ? 4 : 0;\n\t\t_cbzCard.small = null;\n\t\tif ( dir && ! small ) { gl.bufferData( bufferType, array.length / 3 * 4, usage ); _cbzSendDir( gl, bufferType, array, 0, array.length / 3 ); }\n\t\telse if ( wide !== 0 ) { gl.bufferData( bufferType, size / 3 * 4, usage ); _cbzSendWide( gl, bufferType, array, 0, array.length / 3 ); } else gl.bufferData( bufferType, array, usage );\n", 1, "three small numbers: a new buffer"],
  ["build/three.module.js",
    "\t\t\ttype: type,\n\t\t\tbytesPerElement: array.BYTES_PER_ELEMENT,\n\t\t\tversion: attribute.version,\n\t\t\tsize: size\n",
    "\t\t\ttype: dir ? gl.BYTE : type,\n\t\t\tbytesPerElement: dir ? 1 : array.BYTES_PER_ELEMENT,\n\t\t\tversion: attribute.version,\n\t\t\twide: wide,\n\t\t\tdir: dir,\n\t\t\tsize: dir ? array.length * 4 : size\n", 1, "three small numbers: said in the record"],
  ["build/three.module.js", "\tfunction updateBuffer( buffer, attribute, bufferType ) {\n", "\tfunction updateBuffer( buffer, attribute, bufferType, dir ) {\n", 1, "a normal: written again"],
  ["build/three.module.js", "\t\t\tupdateBuffer( data.buffer, attribute, bufferType );\n", "\t\t\tupdateBuffer( data.buffer, attribute, bufferType, data.dir );\n", 1, "a normal: written again"],
  ["build/three.module.js", "\t\t\t\t\tconst bytesPerElement = attribute.bytesPerElement;\n", "\t\t\t\t\tconst bytesPerElement = attribute.bytesPerElement;\n\t\t\t\t\tif ( attribute.dir === true ) normalized = true;\n", 1, "a normal: read as a direction"],
  ["build/three.module.js", "\t\t\t\t\tconst normalized = geometryAttribute.normalized;\n", "\t\t\t\t\tlet normalized = geometryAttribute.normalized;\n", 1, "a normal: read as a direction"],
  ["build/three.module.js",
    "\t\t\t// Not using update ranges\n\t\t\tgl.bufferSubData( bufferType, 0, array );\n",
    "\t\t\t// Not using update ranges\n\t\t\tif ( dir ) _cbzSendDir( gl, bufferType, array, 0, array.length / 3 ); else if ( _cbzIsWide( attribute, array ) ) _cbzSendWide( gl, bufferType, array, 0, array.length / 3 ); else gl.bufferSubData( bufferType, 0, array );\n", 1, "three small numbers: written again"],
  ["build/three.module.js",
    "\t\t\t\tgl.bufferSubData( bufferType, range.start * array.BYTES_PER_ELEMENT,\n\t\t\t\t\tarray, range.start, range.count );\n",
    "\t\t\t\tif ( dir || _cbzIsWide( attribute, array ) ) { const c = Math.floor( range.start / 3 ); ( dir ? _cbzSendDir : _cbzSendWide )( gl, bufferType, array, c, Math.min( array.length / 3, Math.ceil( ( range.start + range.count ) / 3 ) ) - c ); } else gl.bufferSubData( bufferType, range.start * array.BYTES_PER_ELEMENT,\n\t\t\t\t\tarray, range.start, range.count );\n", 1, "three small numbers: a piece written again"],
  ["build/three.module.js",
    "\t\t\t\t\t\t\t\tsize * bytesPerElement,\n",
    "\t\t\t\t\t\t\t\t( attribute.wide || size ) * bytesPerElement,\n", 1, "three small numbers: the step"],
  // ---- A SHAPE THAT IS FORGOTTEN TAKES ITS FACES WITH IT -----------------------
  // K.forget( geometry ) takes the buffers of a shape nobody sees off this card (core/heldpack.js retire). The picture of
  // its morph targets, eight faces of a head and larger than the head itself, stayed until the shape was disposed of.
  // K.rest( shape, picture ) takes everything the two say yes to off THIS renderer's card, and no other's, with its
  // programs left as they are: a photographer who has nobody before him (CBZ.boothRests, core/heldpack.js).
  ["build/three.module.js",
    "\t\t\tgeometry.addEventListener( 'dispose', disposeTexture );\n",
    "\t\t\tgeometry.addEventListener( 'dispose', disposeTexture );\n\t\t\tentry.gone = disposeTexture;\n", 1, "morph targets: how it goes"],
  ["build/three.module.js",
    "\t\tprogram.getUniforms().setValue( gl, 'morphTargetsTextureSize', entry.size );\n\n\t}\n\n\treturn {\n\n",
    "\t\tprogram.getUniforms().setValue( gl, 'morphTargetsTextureSize', entry.size );\n\n\t}\n\n\treturn {\n\n\t\tpool: _cbzMorphPool,\n\t\tforget: function ( geometry ) { const entry = morphTextures.get( geometry ); if ( entry !== undefined ) entry.gone(); },\n", 1, "morph targets: forgotten"],
  ["build/three.module.js",
    "\tthis.setupDepthRenderbuffer = setupDepthRenderbuffer;\n",
    "\tthis.setupDepthRenderbuffer = setupDepthRenderbuffer;\n\tthis.rest = function ( may ) { for ( const ref of Array.from( _tracked ) ) { const t = ref.deref(); if ( t !== undefined && t.isTexture === true && t.isRenderTargetTexture !== true && may( t ) ) destroyTexture( t ); } }; // CBZ: off this card alone\n", 1, "textures: forgotten"],
  ["build/three.module.js",
    "\t\tgetWireframeAttribute: getWireframeAttribute,\n\n\t\tforget: destroyGeometry,\n",
    "\t\tgetWireframeAttribute: getWireframeAttribute,\n\n\t\tforget: destroyGeometry,\n\t\tall: () => Object.values( geometries ).map( ( ref ) => ref.deref() ).filter( ( g ) => g !== undefined ),\n", 1, "shapes: who is on this card"],
  // ---- A PICTURE THAT LIES SMALLER ON THE CARD (core/texfree.js, src/workers/astc.js) -----------------------
  // textures.small( texture, format, levels ) puts the same picture in the place of the one that lies there, for everybody who shows
  // it, its settings with it. What is painted on it later goes up as it always did: into a new place of the usual kind.
  ["build/three.module.js",
    "\tthis.setupDepthRenderbuffer = setupDepthRenderbuffer;\n",
    "\tconst _cbzSmall = new WeakSet();\n\tfunction _cbzSwap( texture, fresh ) {\n\n\t\tconst old = properties.get( texture ).__webglTexture, all = _sources.get( texture.source );\n\t\tfor ( const key in all ) if ( all[ key ].texture === old ) all[ key ].texture = fresh;\n\t\tfor ( const ref of _tracked ) { const t = ref.deref(); if ( t !== undefined && t.isTexture === true ) { const p = properties.get( t ); if ( p.__webglTexture === old ) p.__webglTexture = fresh; } }\n\t\tstate.unbindTexture();\n\t\t_gl.deleteTexture( old );\n\n\t}\n\tthis.isSmall = ( texture ) => _cbzSmall.has( properties.get( texture ).__webglTexture );\n\tthis.small = function ( texture, format, levels ) {\n\n\t\tconst fresh = _gl.createTexture();\n\t\tstate.activeTexture( _gl.TEXTURE0 );\n\t\tstate.bindTexture( _gl.TEXTURE_2D, fresh );\n\t\t_gl.texStorage2D( _gl.TEXTURE_2D, levels.length, format, levels[ 0 ].w, levels[ 0 ].h );\n\t\tfor ( let i = 0; i < levels.length; i ++ ) _gl.compressedTexSubImage2D( _gl.TEXTURE_2D, i, 0, 0, levels[ i ].w, levels[ i ].h, format, levels[ i ].data );\n\t\tsetTextureParameters( _gl.TEXTURE_2D, texture );\n\t\t_cbzSwap( texture, fresh );\n\t\t_cbzSmall.add( fresh );\n\n\t};\n\tthis.setupDepthRenderbuffer = setupDepthRenderbuffer;\n", 1, "textures: a smaller one in its place"],
  ["build/three.module.js",
    "\t\tconst source = texture.source;\n\n\t\tstate.bindTexture( textureType, textureProperties.__webglTexture, _gl.TEXTURE0 + slot );\n\n\t\tconst sourceProperties = properties.get( source );\n",
    "\t\tconst source = texture.source;\n\t\tconst sourceProperties = properties.get( source );\n\t\tif ( _cbzSmall.has( textureProperties.__webglTexture ) && source.version !== sourceProperties.__version ) { _cbzSwap( texture, _gl.createTexture() ); sourceProperties.__version = undefined; }\n\n\t\tstate.bindTexture( textureType, textureProperties.__webglTexture, _gl.TEXTURE0 + slot );\n\n", 1, "uploadTexture: painted anew, it is of the usual kind again"],
  // ---- WHAT EVERY MATERIAL AND SHAPE KEPT A COPY OF (75,000 small objects on a phone) ----
  ["build/three.module.js",
    "\t\t\t\tuniforms.ambientLightColor.value = lights.state.ambient;\n\t\t\t\tuniforms.lightProbe.value = lights.state.probe;\n\t\t\t\tuniforms.sunLights.value = lights.state.sun;\n\t\t\t\tuniforms.sunLightShadows.value = lights.state.sunShadow;\n\t\t\t\tuniforms.directionalLights.value = lights.state.directional;\n\t\t\t\tuniforms.directionalLightShadows.value = lights.state.directionalShadow;\n\t\t\t\tuniforms.spotLights.value = lights.state.spot;\n\t\t\t\tuniforms.spotLightShadows.value = lights.state.spotShadow;\n\t\t\t\tuniforms.rectAreaLights.value = lights.state.rectArea;\n\t\t\t\tuniforms.ltc_1.value = lights.state.rectAreaLTC1;\n\t\t\t\tuniforms.ltc_2.value = lights.state.rectAreaLTC2;\n\t\t\t\tuniforms.pointLights.value = lights.state.point;\n\t\t\t\tuniforms.pointLightShadows.value = lights.state.pointShadow;\n\t\t\t\tuniforms.hemisphereLights.value = lights.state.hemi;\n\n\t\t\t\tuniforms.sunShadowMatrix.value = lights.state.sunShadowMatrix;\n\t\t\t\tuniforms.sunShadowCascade.value = lights.state.sunShadowCascade;\n\t\t\t\tuniforms.directionalShadowMatrix.value = lights.state.directionalShadowMatrix;\n\t\t\t\tuniforms.spotLightMatrix.value = lights.state.spotLightMatrix;\n\t\t\t\tuniforms.spotLightMap.value = lights.state.spotLightMap;\n\t\t\t\tuniforms.pointShadowMatrix.value = lights.state.pointShadowMatrix;\n",
    "\t\t\t\t// CBZ: one table of lamps for a scene, not a copy in every material (tools/three/build.mjs)\n\t\t\t\tconst _cbzL = lights.state, _cbzOwn = material.isShaderMaterial === true;\n\t\t\t\tconst _cbzLU = _cbzL._cbzLU || ( _cbzL._cbzLU = {} );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'ambientLightColor', _cbzL.ambient );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'lightProbe', _cbzL.probe );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'sunLights', _cbzL.sun );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'sunLightShadows', _cbzL.sunShadow );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'directionalLights', _cbzL.directional );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'directionalLightShadows', _cbzL.directionalShadow );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'spotLights', _cbzL.spot );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'spotLightShadows', _cbzL.spotShadow );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'rectAreaLights', _cbzL.rectArea );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'ltc_1', _cbzL.rectAreaLTC1 );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'ltc_2', _cbzL.rectAreaLTC2 );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'pointLights', _cbzL.point );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'pointLightShadows', _cbzL.pointShadow );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'hemisphereLights', _cbzL.hemi );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'sunShadowMatrix', _cbzL.sunShadowMatrix );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'sunShadowCascade', _cbzL.sunShadowCascade );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'directionalShadowMatrix', _cbzL.directionalShadowMatrix );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'spotLightMatrix', _cbzL.spotLightMatrix );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'spotLightMap', _cbzL.spotLightMap );\n\t\t\t\t_cbzLamp( uniforms, _cbzLU, _cbzOwn, 'pointShadowMatrix', _cbzL.pointShadowMatrix );\n\n", 1, "getProgram: the lamps' uniforms once a scene"],
  ["build/three.module.js",
    "\t\tfunction getProgram( material, scene, object ) {\n",
    "\t\tfunction _cbzLamp( uniforms, shared, own, name, value ) {\n\n\t\t\tif ( own === true ) { uniforms[ name ].value = value; return; }\n\n\t\t\tconst u = shared[ name ] || ( shared[ name ] = { value: value, needsUpdate: true } );\n\t\t\tu.value = value;\n\t\t\tuniforms[ name ] = u;\n\n\t\t}\n\n\t\t/* CBZ: a material keeps the uniforms its programs read. Of three's own (never the game's) the rest are one spare to a kind of\n\t\t   material, which nobody uploads; a later program that does read one gets its own again, before anything is written to it. */\n\t\tfunction _cbzKeep( materialProperties, material, program, p_uniforms ) {\n\n\t\t\tconst U = materialProperties.uniforms;\n\t\t\tlet seen = materialProperties._cbzKept;\n\t\t\tif ( seen !== undefined && seen[ 0 ] === U && seen.includes( program, 1 ) ) return;\n\n\t\t\tconst stock = programCache.cbzStock( material );\n\t\t\tif ( stock === undefined ) return;\n\n\t\t\tlet spare = _cbzSpare.get( material.type );\n\t\t\tif ( spare === undefined ) _cbzSpare.set( material.type, spare = {} );\n\n\t\t\tconst first = seen === undefined || seen[ 0 ] !== U, map = p_uniforms.map;\n\t\t\tif ( first ) seen = materialProperties._cbzKept = [ U ];\n\t\t\tseen.push( program );\n\t\t\tlet fresh = null;\n\n\t\t\tfor ( const k in stock ) {\n\n\t\t\t\tif ( k === 'clippingPlanes' || _cbzLampNames[ k ] === true ) continue;\n\n\t\t\t\tif ( map[ k ] !== undefined ) {\n\n\t\t\t\t\tif ( U[ k ] === spare[ k ] && spare[ k ] !== undefined ) {\n\n\t\t\t\t\t\tif ( fresh === null ) fresh = programCache.getUniforms( material );\n\t\t\t\t\t\tU[ k ] = fresh[ k ];\n\t\t\t\t\t\tmaterialProperties.uniformsList = null;\n\t\t\t\t\t\tmaterialProperties._cbzULV = null;\n\n\t\t\t\t\t}\n\n\t\t\t\t} else if ( first && U[ k ] !== undefined ) {\n\n\t\t\t\t\tU[ k ] = spare[ k ] || ( spare[ k ] = U[ k ] );\n\n\t\t\t\t}\n\n\t\t\t}\n\n\t\t}\n\n\t\tfunction getProgram( material, scene, object ) {\n", 1, "_cbzLamp / _cbzKeep: uniforms nobody reads are not kept"],
  ["build/three.module.js",
    "\t\t\tif ( refreshMaterial ) {\n\n\t\t\t\t// CBZ: Set DFG LUT only",
    "\t\t\tif ( refreshMaterial ) {\n\n\t\t\t\tif ( material.isShaderMaterial !== true && ( materialProperties.uniformsList === null || materialProperties._cbzKept === undefined ) ) _cbzKeep( materialProperties, material, program, p_uniforms ); // CBZ\n\n\t\t\t\t// CBZ: Set DFG LUT only", 1, "setProgram: keep what this program reads"],
  ["build/three.module.js",
    "\t\t\tuniforms = UniformsUtils.clone( shader.uniforms );\n",
    "\t\t\tuniforms = UniformsUtils.clone( _cbzNoLamps( shader.uniforms ) ); // CBZ: the lamps' come from the scene's table (getProgram)\n\t\t\tif ( shader.uniforms.ambientLightColor !== undefined ) for ( const k in _cbzLampNames ) if ( shader.uniforms[ k ] !== undefined ) uniforms[ k ] = shader.uniforms[ k ];\n", 1, "getUniforms: lamps are not copied"],
  ["build/three.module.js",
    "\t\tgetUniforms: getUniforms,\n",
    "\t\tgetUniforms: getUniforms,\n\t\tcbzStock: ( material ) => shaderIDs[ material.type ] !== undefined ? ShaderLib[ shaderIDs[ material.type ] ].uniforms : undefined, // CBZ\n", 1, "programCache.cbzStock"],
  ["build/three.module.js",
    "function WebGLPrograms( ",
    "const _cbzLampNames = { ambientLightColor: true, lightProbe: true, sunLights: true, sunLightShadows: true, directionalLights: true, directionalLightShadows: true, spotLights: true, spotLightShadows: true, rectAreaLights: true, ltc_1: true, ltc_2: true, pointLights: true, pointLightShadows: true, hemisphereLights: true, sunShadowMatrix: true, sunShadowCascade: true, directionalShadowMatrix: true, spotLightMatrix: true, spotLightMap: true, pointShadowMatrix: true }; // CBZ: what getProgram wires to a scene's lights\nconst _cbzSpare = new Map(), _cbzBare = new Map();\nfunction _cbzNoLamps( stock ) {\n\n\tlet o = _cbzBare.get( stock );\n\tif ( o === undefined ) {\n\n\t\to = {};\n\t\tfor ( const k in stock ) if ( _cbzLampNames[ k ] !== true ) o[ k ] = stock[ k ];\n\t\t_cbzBare.set( stock, o );\n\n\t}\n\n\treturn o;\n\n}\n\n/* CBZ: A SET OF UNIFORMS WITH ITS KIND'S SHAPE. Its names are added one at a time (the clone, then Object.assign and set[ k ] = in the\n   game's onBeforeCompile), and past sixty-four Safari then gives every set a map of its own: a table of 1.5 KB, and a record of 80 bytes\n   for each name that is later written again. One literal with all the names in it gives every set of a kind one map; the same objects go\n   into it. */\nconst _cbzMakers = new Map();\nfunction _cbzShaped( set ) {\n\n\tconst names = Object.keys( set );\n\tif ( names.length <= 64 ) return set;\n\tconst all = names.join();\n\tlet make = _cbzMakers.get( all );\n\tif ( make === undefined ) _cbzMakers.set( all, make = new Function( 'return { ' + names.map( ( k ) => JSON.stringify( k ) + ': null' ).join( ', ' ) + ' };' ) );\n\tconst shaped = make();\n\tfor ( let i = 0; i < names.length; i ++ ) shaped[ names[ i ] ] = set[ names[ i ] ];\n\treturn shaped;\n\n}\n\nfunction WebGLPrograms( ", 1, "the lamps' names"],
  // ---- a material under seventy fields (1 Jan 2027) ----------------------
  // Safari keeps an object's fields past the sixth in a store that doubles: up to 70 fields it is 608 bytes, from 71 on
  // 1,232. A Lambert material had 81 of its own before the game hung a thing on it, and a city has 6,000. What nearly no
  // material ever changes stands once, on the class (whoever sets one has his own, and a copy sets only what differs); and
  // the five things that were made with every material and seldom asked for (blendColor, uuid, normalScale, envMapRotation,
  // and with them a node's turn in radians) are made when somebody asks.
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.isMaterial = true;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.type = 'Material';\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.alphaHash = false;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.alphaHash = source.alphaHash;\n" }, "\t\tif ( this.alphaHash !== source.alphaHash ) this.alphaHash = source.alphaHash;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendSrc = SrcAlphaFactor;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendSrc = source.blendSrc;\n" }, "\t\tif ( this.blendSrc !== source.blendSrc ) this.blendSrc = source.blendSrc;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendDst = OneMinusSrcAlphaFactor;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendDst = source.blendDst;\n" }, "\t\tif ( this.blendDst !== source.blendDst ) this.blendDst = source.blendDst;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendEquation = AddEquation;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendEquation = source.blendEquation;\n" }, "\t\tif ( this.blendEquation !== source.blendEquation ) this.blendEquation = source.blendEquation;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendSrcAlpha = null;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendSrcAlpha = source.blendSrcAlpha;\n" }, "\t\tif ( this.blendSrcAlpha !== source.blendSrcAlpha ) this.blendSrcAlpha = source.blendSrcAlpha;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendDstAlpha = null;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendDstAlpha = source.blendDstAlpha;\n" }, "\t\tif ( this.blendDstAlpha !== source.blendDstAlpha ) this.blendDstAlpha = source.blendDstAlpha;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendEquationAlpha = null;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendEquationAlpha = source.blendEquationAlpha;\n" }, "\t\tif ( this.blendEquationAlpha !== source.blendEquationAlpha ) this.blendEquationAlpha = source.blendEquationAlpha;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendAlpha = 0;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendAlpha = source.blendAlpha;\n" }, "\t\tif ( this.blendAlpha !== source.blendAlpha ) this.blendAlpha = source.blendAlpha;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.depthFunc = LessEqualDepth;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.depthFunc = source.depthFunc;\n" }, "\t\tif ( this.depthFunc !== source.depthFunc ) this.depthFunc = source.depthFunc;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilWriteMask = 0xff;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilWriteMask = source.stencilWriteMask;\n" }, "\t\tif ( this.stencilWriteMask !== source.stencilWriteMask ) this.stencilWriteMask = source.stencilWriteMask;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilFunc = AlwaysStencilFunc;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilFunc = source.stencilFunc;\n" }, "\t\tif ( this.stencilFunc !== source.stencilFunc ) this.stencilFunc = source.stencilFunc;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilRef = 0;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilRef = source.stencilRef;\n" }, "\t\tif ( this.stencilRef !== source.stencilRef ) this.stencilRef = source.stencilRef;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilFuncMask = 0xff;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilFuncMask = source.stencilFuncMask;\n" }, "\t\tif ( this.stencilFuncMask !== source.stencilFuncMask ) this.stencilFuncMask = source.stencilFuncMask;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilFail = KeepStencilOp;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilFail = source.stencilFail;\n" }, "\t\tif ( this.stencilFail !== source.stencilFail ) this.stencilFail = source.stencilFail;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilZFail = KeepStencilOp;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilZFail = source.stencilZFail;\n" }, "\t\tif ( this.stencilZFail !== source.stencilZFail ) this.stencilZFail = source.stencilZFail;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilZPass = KeepStencilOp;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilZPass = source.stencilZPass;\n" }, "\t\tif ( this.stencilZPass !== source.stencilZPass ) this.stencilZPass = source.stencilZPass;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilWrite = false;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.stencilWrite = source.stencilWrite;\n" }, "\t\tif ( this.stencilWrite !== source.stencilWrite ) this.stencilWrite = source.stencilWrite;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.clippingPlanes = null;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.clipIntersection = false;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.clipIntersection = source.clipIntersection;\n" }, "\t\tif ( this.clipIntersection !== source.clipIntersection ) this.clipIntersection = source.clipIntersection;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.clipShadows = false;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.clipShadows = source.clipShadows;\n" }, "\t\tif ( this.clipShadows !== source.clipShadows ) this.clipShadows = source.clipShadows;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.precision = null;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.precision = source.precision;\n" }, "\t\tif ( this.precision !== source.precision ) this.precision = source.precision;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.dithering = false;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.dithering = source.dithering;\n" }, "\t\tif ( this.dithering !== source.dithering ) this.dithering = source.dithering;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.premultipliedAlpha = false;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.premultipliedAlpha = source.premultipliedAlpha;\n" }, "\t\tif ( this.premultipliedAlpha !== source.premultipliedAlpha ) this.premultipliedAlpha = source.premultipliedAlpha;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.forceSinglePass = true; // CBZ: r128's single pass (tools/three/build.mjs)\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.forceSinglePass = source.forceSinglePass;\n" }, "\t\tif ( this.forceSinglePass !== source.forceSinglePass ) this.forceSinglePass = source.forceSinglePass;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.allowOverride = true;\n" }, "", 1, "Material: once, on the class"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.allowOverride = source.allowOverride;\n" }, "\t\tif ( this.allowOverride !== source.allowOverride ) this.allowOverride = source.allowOverride;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.clippingPlanes = dstPlanes;\n" }, "\t\tif ( this.clippingPlanes !== dstPlanes ) this.clippingPlanes = dstPlanes;\n", 1, "Material: a copy keeps the class's"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendColor = new Color( 0, 0, 0 );\n" }, "", 1, "Material: blendColor when asked for"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.blendColor.copy( source.blendColor );\n" }, "\t\tif ( source._bcV !== undefined || this._bcV !== undefined ) this.blendColor.copy( source.blendColor );\n", 1, "Material: a copy keeps blendColor unmade"],
  ["build/three.core.js", { of: "class Material extends", text: "\t\tthis.uuid = generateUUID();\n" }, "", 1, "Material: a uuid when asked for"],
  ["build/three.core.js",
    "class Material extends EventDispatcher {\n",
    "class Material extends EventDispatcher {\n\n\tstatic {\n\n\t\tObject.defineProperties( this.prototype, { isMaterial: { value: true, writable: true, enumerable: true }, type: { value: 'Material', writable: true, enumerable: true }, alphaHash: { value: false, writable: true, enumerable: true }, blendSrc: { value: SrcAlphaFactor, writable: true, enumerable: true }, blendDst: { value: OneMinusSrcAlphaFactor, writable: true, enumerable: true }, blendEquation: { value: AddEquation, writable: true, enumerable: true }, blendSrcAlpha: { value: null, writable: true, enumerable: true }, blendDstAlpha: { value: null, writable: true, enumerable: true }, blendEquationAlpha: { value: null, writable: true, enumerable: true }, blendAlpha: { value: 0, writable: true, enumerable: true }, depthFunc: { value: LessEqualDepth, writable: true, enumerable: true }, stencilWriteMask: { value: 0xff, writable: true, enumerable: true }, stencilFunc: { value: AlwaysStencilFunc, writable: true, enumerable: true }, stencilRef: { value: 0, writable: true, enumerable: true }, stencilFuncMask: { value: 0xff, writable: true, enumerable: true }, stencilFail: { value: KeepStencilOp, writable: true, enumerable: true }, stencilZFail: { value: KeepStencilOp, writable: true, enumerable: true }, stencilZPass: { value: KeepStencilOp, writable: true, enumerable: true }, stencilWrite: { value: false, writable: true, enumerable: true }, clippingPlanes: { value: null, writable: true, enumerable: true }, clipIntersection: { value: false, writable: true, enumerable: true }, clipShadows: { value: false, writable: true, enumerable: true }, precision: { value: null, writable: true, enumerable: true }, dithering: { value: false, writable: true, enumerable: true }, premultipliedAlpha: { value: false, writable: true, enumerable: true }, forceSinglePass: { value: true, writable: true, enumerable: true }, allowOverride: { value: true, writable: true, enumerable: true }, _bcV: { value: undefined, writable: true }, uuS: { value: undefined, writable: true }, blendColor: { configurable: true, enumerable: true, get() { const v = this._bcV; return v !== undefined ? v : ( this._bcV = new Color( 0, 0, 0 ) ); }, set( v ) { this._bcV = v; } }, uuid: { configurable: true, enumerable: true, get() { const v = this.uuS; return v !== undefined ? v : ( this.uuS = generateUUID() ); }, set( v ) { this.uuS = v; } } } );\n\n\t}\n", 1, "Material: the class's own"],
  ["build/three.core.js", { of: "class MeshLambertMaterial extends", text: "\t\tthis.isMeshLambertMaterial = true;\n" }, "", 1, "MeshLambertMaterial: once, on the class"],
  ["build/three.core.js", { of: "class MeshLambertMaterial extends", text: "\t\tthis.type = 'MeshLambertMaterial';\n" }, "", 1, "MeshLambertMaterial: once, on the class"],
  ["build/three.core.js", { of: "class MeshLambertMaterial extends", text: "\t\tthis.normalScale = new Vector2( 1, 1 );\n" }, "", 1, "MeshLambertMaterial: normalScale when asked for"],
  ["build/three.core.js", { of: "class MeshLambertMaterial extends", text: "\t\tthis.envMapRotation = new Euler();\n" }, "", 1, "MeshLambertMaterial: envMapRotation when asked for"],
  ["build/three.core.js", { of: "class MeshLambertMaterial extends", text: "\t\tthis.normalScale.copy( source.normalScale );\n" }, "\t\tif ( source.isMeshLambertMaterial !== true || source._nsV !== undefined || this._nsV !== undefined ) this.normalScale.copy( source.normalScale );\n", 1, "MeshLambertMaterial: a copy keeps normalScale unmade"],
  ["build/three.core.js", { of: "class MeshLambertMaterial extends", text: "\t\tthis.envMapRotation.copy( source.envMapRotation );\n" }, "\t\tif ( source.isMeshLambertMaterial !== true || source._erV !== undefined || this._erV !== undefined ) this.envMapRotation.copy( source.envMapRotation );\n", 1, "MeshLambertMaterial: a copy keeps envMapRotation unmade"],
  ["build/three.core.js",
    "class MeshLambertMaterial extends Material {\n",
    "class MeshLambertMaterial extends Material {\n\n\tstatic {\n\n\t\tObject.defineProperties( this.prototype, { isMeshLambertMaterial: { value: true, writable: true, enumerable: true }, type: { value: 'MeshLambertMaterial', writable: true, enumerable: true }, _nsV: { value: undefined, writable: true }, _erV: { value: undefined, writable: true }, normalScale: { configurable: true, enumerable: true, get() { const v = this._nsV; return v !== undefined ? v : ( this._nsV = new Vector2( 1, 1 ) ); }, set( v ) { this._nsV = v; } }, envMapRotation: { configurable: true, enumerable: true, get() { const v = this._erV; return v !== undefined ? v : ( this._erV = new Euler() ); }, set( v ) { this._erV = v; } } } );\n\n\t}\n", 1, "MeshLambertMaterial: the class's own"],
  ["build/three.module.js",
    "? scene.environmentRotation : material.envMapRotation;",
    "? scene.environmentRotation : ( material.envMap === null ? null : material.envMapRotation );", 1, "no envMap, no rotation of it to ask for"],
];

function applyPatches(file, text) {
  for (const [f, find, repl, want, why] of PATCHES) {
    if (f !== file) continue;
    if (want === 0) continue;
    if (find.of) {                       // (only inside that class)
      const i = text.indexOf("\n" + find.of), j = text.indexOf("\nclass ", i + 1), own = i < 0 ? "" : text.slice(i, j < 0 ? undefined : j), n = own.split(find.text).length - 1;
      if (n !== want) throw new Error(`patch "${why}" expected ${want} match(es) in ${find.of}, found ${n}`);
      text = text.slice(0, i) + own.split(find.text).join(repl) + (j < 0 ? "" : text.slice(j));
      continue;
    }
    if (find instanceof RegExp) {
      const g = new RegExp(find.source, "g");
      const n = (text.match(g) || []).length;
      if (n !== want) throw new Error(`patch "${why}" expected ${want} match(es) in ${f}, found ${n}`);
      text = text.replace(g, typeof repl === "function" ? repl : () => repl);
      continue;
    }
    const n = text.split(find).length - 1;
    if (n !== want) throw new Error(`patch "${why}" expected ${want} match(es) in ${f}, found ${n}`);
    text = text.split(find).join(repl);
  }
  return text;
}

async function main() {
  const check = process.argv.includes("--check");
  const pkg = threePackage();
  const esbuild = await import("esbuild");   // node resolves it up the tree (the repo devDependency)
  const patched = new Set(PATCHES.map((p) => p[0]));
  // two files: the WebGL game's, and the whole one that it writes in for ?gpu=webgpu (entry.js)
  const plugin = (node) => ({
    name: "cbz-three",
    setup(b) {
      // every 'three', 'three/webgpu', 'three/tsl', 'three/addons/*' resolves into the r187 package
      b.onResolve({ filter: /^cbz:node$/ }, () => ({ path: path.join(ROOT, "tools/three", node) }));
      b.onResolve({ filter: /^three(\/.*)?$/ }, (a) => {
        const sub = a.path.slice(5);
        if (sub === "") return { path: path.join(pkg, "build/three.module.js") };
        if (sub === "/webgpu") return { path: path.join(pkg, "build/three.webgpu.js") };
        if (sub === "/tsl") return { path: path.join(pkg, "build/three.tsl.js") };
        if (sub.startsWith("/addons/")) return { path: path.join(pkg, "examples/jsm", sub.slice(8)) };
        if (sub.startsWith("/examples/jsm/")) return { path: path.join(pkg, sub.slice(1)) };
        throw new Error("unmapped three import " + a.path);
      });
      b.onLoad({ filter: /\.js$/ }, (a) => {
        const rel = path.relative(pkg, a.path).split(path.sep).join("/");
        if (!patched.has(rel)) return undefined;
        return { contents: applyPatches(rel, readFileSync(a.path, "utf8")), loader: "js" };
      });
    },
  });
  let same = true;
  for (const [file, node] of [[OUT, "node-none.js"], [OUT.replace(/\.js$/, ".webgpu.js"), "node-half.js"]]) {
  const out = check ? path.join(os.tmpdir(), path.basename(file, ".js") + ".check.js") : file;
  const res = await esbuild.build({
    entryPoints: [ENTRY], bundle: true, format: "iife", minify: true, target: "es2020",
    legalComments: "none", outfile: out, plugins: [plugin(node)], logLevel: "warning",
    banner: { js: `var __cbzScriptUrl=(typeof document!=="undefined"&&document.currentScript&&document.currentScript.src)||"http://localhost/";\n/* three.js r187 (three@${VERSION}, MIT, Copyright 2010-2026 Three.js Authors) as ONE classic script: window.THREE = 'three' + 'three/webgpu' (+ THREE.TSL, the game's addons). Built by tools/three/build.mjs from tools/three/entry.js; patched (see PATCHES there). Do not edit by hand. */` },
    footer: { js: `if(typeof module==="object"&&module&&module.exports)module.exports=globalThis.THREE;` },
    metafile: true,
    // DRACOLoader's default decoder URLs read import.meta.url; the game always
    // sets its own decoder path (src/vendor/draco/), so the script's URL will do
    define: { "import.meta.url": "__cbzScriptUrl" },
  });
  const size = statSync(out).size;
  console.log(`${path.relative(ROOT, out)}  ${(size / 1024).toFixed(0)} KB`);
  if (check) {
    same = same && existsSync(file) && readFileSync(file, "utf8") === readFileSync(out, "utf8");
    continue;
  }
  // the DRACO decoder the r187 DRACOLoader was released with
  for (const f of ["draco_decoder.js", "draco_decoder.wasm", "draco_wasm_wrapper.js"]) {
    copyFileSync(path.join(pkg, "examples/jsm/libs/draco/gltf", f), path.join(ROOT, "src/vendor/draco/gltf", f));
  }
  const inputs = Object.entries(res.metafile.outputs)[0][1].inputs;
  const top = Object.entries(inputs).sort((a, b) => b[1].bytesInOutput - a[1].bytesInOutput).slice(0, 8);
  for (const [f, v] of top) console.log(`  ${(v.bytesInOutput / 1024).toFixed(0).padStart(5)} KB  ${f.replace(pkg + "/", "").replace(/^.*\/package\//, "")}`);
  }
  if (check) {
    console.log(same ? "check: committed bundles are up to date" : "check: committed bundles DIFFER from a fresh build");
    process.exit(same ? 0 : 1);
  }
}
main().catch((e) => { console.error(e.message || e); process.exit(1); });
