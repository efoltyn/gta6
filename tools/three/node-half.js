// what only ?gpu=webgpu reads: 'three/webgpu', TSL and the addons built on them.
// In the WebGL game it was 880 KB of text, and its node functions made at load.
import * as WEBGPU from 'three/webgpu';
import * as TSL from 'three/tsl';
import * as MeshletGeometryUtils from 'three/addons/utils/MeshletGeometryUtils.js';
import * as MeshletPipeline from 'three/addons/pipelines/MeshletDrawingPipeline.js';
// the fire / smoke / light engines (src/systems/gpufx.js, src/core/clusterlights.js):
// Forward+ clustered lights, curl noise, soft particles, box raymarching
import { ClusteredLighting } from 'three/addons/lighting/ClusteredLighting.js';
import { curlNoise, snoise, snoiseVec3 } from 'three/addons/tsl/math/curlNoise.js';
import { softParticles } from 'three/addons/tsl/utils/SoftParticles.js';
import { RaymarchingBox } from 'three/addons/tsl/utils/Raymarching.js';

const meshlets = Object.assign( {}, MeshletGeometryUtils );
export const NODE = {
	WEBGPU, TSL,
	flat: { MeshletGeometryUtils: meshlets, MeshletDrawingPipeline: MeshletPipeline.MeshletDrawingPipeline, MeshletBatch: MeshletPipeline.MeshletBatch, ClusteredLighting },
	// (TSL helpers are node functions: use them inside node materials / compute only)
	addons: { MeshletGeometryUtils: meshlets, MeshletDrawingPipeline: MeshletPipeline, ClusteredLighting, curlNoise, snoise, snoiseVec3, softParticles, RaymarchingBox },
};
