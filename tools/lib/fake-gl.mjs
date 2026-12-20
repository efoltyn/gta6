/* tools/lib/fake-gl.mjs — a WebGL2 context that draws nothing and COUNTS
   everything, so the real THREE.WebGLRenderer runs in plain node.

   three's renderer is a state machine in front of a driver. What a check
   wants to know about it is all on the JS side of that line: which programs
   it built and when, which draw calls it issued, which buffers and textures
   it sent, and whether it ever asked the driver a question that blocks. This
   context answers every question three asks with a plausible value and
   records the calls, so a check can assert on COUNTS (programs linked, draws,
   bytes of bufferData, blocking queries) with no browser and no GPU.

     import { fakeGL, fakeCanvas } from "./lib/fake-gl.mjs";
     const gl = fakeGL({ parallel: true });
     const renderer = new THREE.WebGLRenderer({ canvas: fakeCanvas(gl), context: gl });

   THE LINK IS A SWITCH YOU HOLD. With { parallel: true } the context offers
   KHR_parallel_shader_compile and a program is NOT linked until the check
   says so: gl.fake.linkAll() (or .link(program)). Until then
   COMPLETION_STATUS_KHR answers false, and any other question about the
   program (LINK_STATUS, ACTIVE_UNIFORMS, a uniform's location, useProgram)
   is what a real driver stalls on: it is counted in gl.fake.blocked and the
   program is linked on the spot, as the driver would. A renderer that never
   waits for a link therefore shows blocked === 0.

   gl.fake: { calls: {name: n}, programs: [..], draws, bufferBytes, texUploads,
              blocked, blockedOn: [..], link(p), linkAll(), reset() }

   Uniforms: a program's active uniforms are read off its GLSL source (every
   `uniform <type> <name>` in either shader), which is enough for three to
   build its setter lists and send values. */
const ENUM_BASE = 0x10000;
const KNOWN = {
  // the values three compares against literals or that must be exact
  VERSION: 0x1F02, SHADING_LANGUAGE_VERSION: 0x8B8C, VENDOR: 0x1F00, RENDERER: 0x1F01,
  MAX_TEXTURE_IMAGE_UNITS: 0x8872, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8B4C, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8B4D,
  MAX_TEXTURE_SIZE: 0x0D33, MAX_CUBE_MAP_TEXTURE_SIZE: 0x851C, MAX_VERTEX_ATTRIBS: 0x8869,
  MAX_VERTEX_UNIFORM_VECTORS: 0x8DFB, MAX_VARYING_VECTORS: 0x8DFC, MAX_FRAGMENT_UNIFORM_VECTORS: 0x8DFD,
  MAX_SAMPLES: 0x8D57, MAX_3D_TEXTURE_SIZE: 0x8073, MAX_ARRAY_TEXTURE_LAYERS: 0x88FF, MAX_DRAW_BUFFERS: 0x8824,
  SCISSOR_BOX: 0x0C10, VIEWPORT: 0x0BA2, SAMPLES: 0x80A9,
  LINK_STATUS: 0x8B82, COMPILE_STATUS: 0x8B81, ACTIVE_UNIFORMS: 0x8B86, ACTIVE_ATTRIBUTES: 0x8B89,
  ACTIVE_UNIFORM_BLOCKS: 0x8A36, VALIDATE_STATUS: 0x8B83,
  FRAMEBUFFER_COMPLETE: 0x8CD5,
  FLOAT: 0x1406, FLOAT_VEC2: 0x8B50, FLOAT_VEC3: 0x8B51, FLOAT_VEC4: 0x8B52,
  INT: 0x1404, INT_VEC2: 0x8B53, INT_VEC3: 0x8B54, INT_VEC4: 0x8B55, UNSIGNED_INT: 0x1405,
  BOOL: 0x8B56, BOOL_VEC2: 0x8B57, BOOL_VEC3: 0x8B58, BOOL_VEC4: 0x8B59,
  FLOAT_MAT2: 0x8B5A, FLOAT_MAT3: 0x8B5B, FLOAT_MAT4: 0x8B5C,
  SAMPLER_2D: 0x8B5E, SAMPLER_3D: 0x8B5F, SAMPLER_CUBE: 0x8B60, SAMPLER_2D_SHADOW: 0x8B62,
  SAMPLER_2D_ARRAY: 0x8DC1, SAMPLER_2D_ARRAY_SHADOW: 0x8DC4, SAMPLER_CUBE_SHADOW: 0x8DC5,
  INT_SAMPLER_2D: 0x8DCA, UNSIGNED_INT_SAMPLER_2D: 0x8DD2,
  VERTEX_SHADER: 0x8B31, FRAGMENT_SHADER: 0x8B30,
  HIGH_FLOAT: 0x8DF2, MEDIUM_FLOAT: 0x8DF1, LOW_FLOAT: 0x8DF0,
  NO_ERROR: 0, ARRAY_BUFFER: 0x8892, ELEMENT_ARRAY_BUFFER: 0x8893,
};
const COMPLETION_STATUS_KHR = 0x91B1;
const GLSL_TYPE = {
  float: "FLOAT", vec2: "FLOAT_VEC2", vec3: "FLOAT_VEC3", vec4: "FLOAT_VEC4",
  int: "INT", ivec2: "INT_VEC2", ivec3: "INT_VEC3", ivec4: "INT_VEC4", uint: "UNSIGNED_INT",
  bool: "BOOL", bvec2: "BOOL_VEC2", bvec3: "BOOL_VEC3", bvec4: "BOOL_VEC4",
  mat2: "FLOAT_MAT2", mat3: "FLOAT_MAT3", mat4: "FLOAT_MAT4",
  sampler2D: "SAMPLER_2D", sampler3D: "SAMPLER_3D", samplerCube: "SAMPLER_CUBE", sampler2DShadow: "SAMPLER_2D_SHADOW",
  sampler2DArray: "SAMPLER_2D_ARRAY", sampler2DArrayShadow: "SAMPLER_2D_ARRAY_SHADOW", samplerCubeShadow: "SAMPLER_CUBE_SHADOW",
  isampler2D: "INT_SAMPLER_2D", usampler2D: "UNSIGNED_INT_SAMPLER_2D",
};

export function fakeGL(opts) {
  opts = opts || {};
  const parallel = opts.parallel !== false;
  const enums = new Map(Object.entries(KNOWN));
  let nextEnum = ENUM_BASE, nextId = 1;
  const fake = {
    calls: Object.create(null), programs: [], draws: 0, bufferBytes: 0, texUploads: 0,
    blocked: 0, blockedOn: [],
    link(p) { if (p && p._fake) p._fake.linked = true; },
    linkAll() { for (const p of fake.programs) p._fake.linked = true; },
    reset() { fake.calls = Object.create(null); fake.draws = 0; fake.bufferBytes = 0; fake.texUploads = 0; fake.blocked = 0; fake.blockedOn = []; },
  };
  const count = (n) => { fake.calls[n] = (fake.calls[n] || 0) + 1; };
  // a question only a LINKED program can answer: a real driver waits here
  function block(p, why) {
    if (!p || !p._fake || p._fake.linked) return;
    fake.blocked++; fake.blockedOn.push(why);
    p._fake.linked = true;
  }
  function uniformsOf(p) {
    if (p._fake.uniforms) return p._fake.uniforms;
    const out = [], seen = new Set();
    const src = (p._fake.shaders || []).map((s) => s._fake.source || "").join("\n")
      .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    const re = /\buniform\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([^;]+);/g;
    let m;
    while ((m = re.exec(src))) {
      const type = GLSL_TYPE[m[1]];
      if (!type) continue;                              // a struct array: three reads its members by name; none are needed here
      for (const decl of m[2].split(",")) {
        const a = decl.trim().match(/^(\w+)(?:\s*\[\s*(\w+)\s*\])?$/);
        if (!a || seen.has(a[1])) continue;
        seen.add(a[1]);
        // an array sized by a macro (NUM_DIR_LIGHT_SHADOWS...) is left out: its
        // length is the preprocessor's to know, and none is needed to count draws
        const size = a[2] ? parseInt(a[2], 10) : 1;
        if (!(size > 0)) continue;
        out.push({ name: a[2] ? a[1] + "[0]" : a[1], type: enums.get(type), size });
      }
    }
    return (p._fake.uniforms = out);
  }
  const impl = {
    getContextAttributes: () => ({ alpha: true, antialias: false, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: "default", failIfMajorPerformanceCaveat: false }),
    isContextLost: () => false,
    getSupportedExtensions: () => (parallel ? ["KHR_parallel_shader_compile"] : []).concat(["EXT_color_buffer_float", "OES_texture_float_linear"]),
    getExtension(name) {
      if (name === "KHR_parallel_shader_compile") return parallel ? { COMPLETION_STATUS_KHR } : null;
      if (name === "EXT_color_buffer_float" || name === "OES_texture_float_linear" || name === "EXT_color_buffer_half_float") return {};
      return null;
    },
    getParameter(e) {
      switch (e) {
        case KNOWN.VERSION: return "WebGL 2.0 (fake)";
        case KNOWN.SHADING_LANGUAGE_VERSION: return "WebGL GLSL ES 3.00 (fake)";
        case KNOWN.VENDOR: case KNOWN.RENDERER: return "fake-gl";
        case KNOWN.SCISSOR_BOX: case KNOWN.VIEWPORT: return new Int32Array([0, 0, 390, 844]);
        case KNOWN.MAX_TEXTURE_SIZE: case KNOWN.MAX_CUBE_MAP_TEXTURE_SIZE: return 4096;
        case KNOWN.MAX_3D_TEXTURE_SIZE: case KNOWN.MAX_ARRAY_TEXTURE_LAYERS: return 2048;
        // (generous on purpose: the uniform list is read off the source with
        // no preprocessor, so a sampler inside an #ifdef that is off still
        // counts and three gives each a unit; 16 made it warn on every draw)
        case KNOWN.MAX_TEXTURE_IMAGE_UNITS: case KNOWN.MAX_VERTEX_TEXTURE_IMAGE_UNITS: return 128;
        case KNOWN.MAX_COMBINED_TEXTURE_IMAGE_UNITS: return 256;
        case KNOWN.MAX_VERTEX_ATTRIBS: return 16;
        case KNOWN.MAX_VERTEX_UNIFORM_VECTORS: case KNOWN.MAX_FRAGMENT_UNIFORM_VECTORS: return 1024;
        case KNOWN.MAX_VARYING_VECTORS: return 30;
        case KNOWN.MAX_SAMPLES: return 4;
        case KNOWN.MAX_DRAW_BUFFERS: return 4;
        case KNOWN.SAMPLES: return 0;
      }
      return 0;
    },
    getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    getError: () => 0,
    checkFramebufferStatus: () => KNOWN.FRAMEBUFFER_COMPLETE,
    createShader: (type) => ({ _fake: { id: nextId++, type, source: "" } }),
    shaderSource(s, src) { s._fake.source = src; },
    getShaderParameter: () => true,
    getShaderInfoLog: () => "",
    createProgram() { const p = { _fake: { id: nextId++, linked: false, shaders: [], locs: new Map() } }; fake.programs.push(p); return p; },
    attachShader(p, s) { p._fake.shaders.push(s); },
    linkProgram(p) { count("link"); if (!parallel) p._fake.linked = true; },
    deleteProgram(p) { const i = fake.programs.indexOf(p); if (i >= 0) fake.programs.splice(i, 1); },
    getProgramInfoLog: () => "",
    getProgramParameter(p, e) {
      if (e === COMPLETION_STATUS_KHR) { count("completionStatus"); return !!p._fake.linked; }
      block(p, "getProgramParameter");
      if (e === KNOWN.ACTIVE_UNIFORMS) return uniformsOf(p).length;
      if (e === KNOWN.ACTIVE_ATTRIBUTES || e === KNOWN.ACTIVE_UNIFORM_BLOCKS) return 0;
      return true;
    },
    getActiveUniform(p, i) { block(p, "getActiveUniform"); return uniformsOf(p)[i]; },
    getActiveAttrib: () => null,
    getUniformLocation(p, name) {
      block(p, "getUniformLocation");
      let l = p._fake.locs.get(name);
      if (!l) { l = { _fake: { p: p._fake.id, name } }; p._fake.locs.set(name, l); }
      return l;
    },
    getAttribLocation: () => -1,
    useProgram(p) { count("useProgram"); block(p, "useProgram"); },
    drawArrays() { count("draw"); fake.draws++; },
    drawElements() { count("draw"); fake.draws++; },
    drawArraysInstanced() { count("draw"); fake.draws++; },
    drawElementsInstanced() { count("draw"); fake.draws++; },
    bufferData(target, data) { count("bufferData"); fake.bufferBytes += typeof data === "number" ? data : (data && data.byteLength) || 0; },
    bufferSubData(target, off, data) { count("bufferSubData"); fake.bufferBytes += (data && data.byteLength) || 0; },
    texImage2D() { count("texImage2D"); fake.texUploads++; },
    texSubImage2D() { count("texSubImage2D"); fake.texUploads++; },
    texImage3D() { count("texImage3D"); fake.texUploads++; },
    texSubImage3D() { count("texSubImage3D"); fake.texUploads++; },
    texStorage2D() { count("texStorage2D"); },
    texStorage3D() { count("texStorage3D"); },
    readPixels() { count("readPixels"); },
  };
  for (const mk of ["createBuffer", "createTexture", "createFramebuffer", "createRenderbuffer", "createVertexArray", "createQuery", "createSampler", "createTransformFeedback"]) {
    impl[mk] = () => ({ _fake: { id: nextId++, kind: mk.slice(6) } });
  }
  const gl = new Proxy(impl, {
    get(t, k) {
      if (k === "fake") return fake;
      if (k === "canvas") return t.canvas;
      if (typeof k !== "string") return undefined;
      if (k in t) return t[k];
      if (/^[A-Z][A-Z0-9_]*$/.test(k)) {
        if (!enums.has(k)) enums.set(k, nextEnum++);
        return enums.get(k);
      }
      // every other call is state the driver would keep: counted, no answer
      return (t[k] = function () { count(k); });
    },
    set(t, k, v) { t[k] = v; return true; },
    has() { return true; },
  });
  return gl;
}

export function fakeCanvas(gl, w, h) {
  const c = {
    width: w || 390, height: h || 844, style: {},
    clientWidth: w || 390, clientHeight: h || 844,
    addEventListener() {}, removeEventListener() {},
    getContext() { return gl; },
    getRootNode() { return c; },
  };
  if (gl) gl.canvas = c;
  return c;
}
