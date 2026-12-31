// Compare actual Three r187 morph uniforms and every staging byte without a GL context.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runInThisContext } from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const file = 'src/vendor/three.r187.js';
// The default reference forces the unmodified Three fallback in A9. The
// optional --git-baseline check also guards the fallback against edits.
const current = readFileSync(root + file, 'utf8');
const fromGit = process.argv.includes('--git-baseline');
const original = fromGit
  ? execFileSync('git', ['show', 'e61dd245c:' + file], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    })
  : current;
globalThis.window = globalThis.self = globalThis;
runInThisContext(current, { filename: file });
const T = globalThis.THREE;
assert.equal(T.REVISION, '187');

// The upload code is found by what it says: the bundle's short names are others after every build.
function extract(source, helper) {
  const said = source.indexOf('"morphTargetsTexture"');
  const start = source.lastIndexOf('={base:null,shift:null,view:null,bits:null};', said);
  const tail = /return\{(?:pool:\w+,)?(?:forget:function\([^)]*\)\{[^}]*\},)?update:\w+\}\}/g;
  tail.lastIndex = said;
  const last = tail.exec(source);
  assert.ok(said > 0 && start > 0 && last, 'expected Three morph upload code');
  const code = 'var tables' + source.slice(start, last.index + last[0].length);
  const table = source.slice(0, start).match(/(\w+)$/)[1];
  const one = (re) => {
    const m = code.match(re);
    assert.ok(m, 'expected ' + re);
    return m[1];
  };
  const maker = one(/function (\w+)\(\w+,\w+,\w+,\w+,\w+\)\{let \w+=\w+\.morphAttributes/),
    pass = one(/function (\w+)\(\w+,\w+,\w+\)\{let \w+=\{[^}]*\},(?:\w+=new WeakMap,)?\w+=new WeakMap/),
    names = [
      one(/new (\w+)\(null,\w+,\w+,\w+\)/),
      one(/size:new (\w+)\(/),
      one(/=new WeakMap,\w+=new (\w+);/),
      one(/new Float32Array[^;]*;\w+=new \w+\([^)]*\),\w+\.type=(\w+),/),
      one(/\.type=(\w+),\w+\.needsUpdate=!0,\w+\}function/),
    ];
  return new Function(
    ...names,
    code.replace(/^var tables/, 'var ' + table) + (helper ? '' : `\n${maker}=function(){return null};`) + `\nreturn ${pass};`,
  )(T.DataArrayTexture, T.Vector2, T.Vector4, T.FloatType, T.HalfFloatType);
}
const baseline = extract(original, false),
  optimized = extract(current, true);
const bytes = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
let checks = 0,
  checkedBytes = 0;
const POISON = 0x7e01;
// what is uploaded as half floats is the number nearest to the one it was made of
function equalPixels(a, b, label) {
  if (a instanceof Uint16Array && b instanceof Float32Array) {
    assert.equal(a.length, b.length, label);
    for (let i = 0; i < a.length; i++) {
      const v = T.DataUtils.fromHalfFloat(a[i]);
      assert.ok(Math.abs(v - b[i]) <= Math.max(Math.abs(b[i]) * 2 ** -11, 2 ** -24), label + ' at ' + i + ': ' + v + ' for ' + b[i]);
    }
    checks++;
    checkedBytes += a.byteLength;
    return;
  }
  assert.ok(a instanceof Float32Array && b instanceof Float32Array);
  assert.ok(bytes(a).equals(bytes(b)), label);
  checks++;
  checkedBytes += a.byteLength;
}

function make({ count, layers, normal, color, normalized, interleaved, relative, seed = 1 }) {
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 3), 3));
  geom.morphTargetsRelative = !!relative;
  function field(size, offset) {
    return Array.from({ length: layers }, (_, layer) => {
      const stride = interleaved ? size + 2 : size;
      const arr = normalized ? new Int16Array(count * stride) : new Float32Array(count * stride);
      for (let j = 0; j < arr.length; j++) {
        const x = ((seed + offset * 19 + layer * 29 + j * 17) % 113) - 56;
        arr[j] = normalized ? x * 553 : j === 0 ? -0 : x / 41;
      }
      return interleaved
        ? new T.InterleavedBufferAttribute(new T.InterleavedBuffer(arr, stride), size, 1)
        : new T.BufferAttribute(arr, size, !!normalized);
    });
  }
  geom.morphAttributes.position = field(3, 0);
  if (normal) geom.morphAttributes.normal = field(3, 1);
  if (color) geom.morphAttributes.color = field(color, 2);
  return geom;
}

function capture(pass, geom, instanced = false) {
  const values = {},
    uniforms = {
      setValue(gl, k, v) {
        values[k] = v;
      },
    };
  const weights = geom.morphAttributes.position.map((_, i) => (i + 1) * 0.0625);
  pass.update(
    { morphTargetInfluences: weights, isInstancedMesh: instanced, morphTexture: instanced ? 7 : null },
    geom,
    { getUniforms: () => uniforms },
  );
  const { morphTargetsTexture: tex, morphTargetsTextureSize: size, ...rest } = values;
  assert.ok(tex instanceof T.DataArrayTexture);
  assert.ok(tex.type === T.HalfFloatType || tex.type === T.FloatType);
  assert.equal(tex.image.width, size.x);
  assert.equal(tex.image.height, size.y);
  assert.equal(tex.image.depth, weights.length);
  return { tex, uniforms: [size.x, size.y, tex.image.depth, rest] };
}

const cases = [
  { count: 1, layers: 1, limit: 64 },
  { count: 13, layers: 3, limit: 64, normal: true, relative: true },
  { count: 7, layers: 1, limit: 7, instanced: true },
  { count: 19, layers: 4, limit: 7 },
  { count: 17, layers: 5, limit: 9, normal: true },
  // Frontier near head layout. Two rows on a 4096-wide device.
  { count: 3030, layers: 18, limit: 4096, normal: true, relative: true },
  { count: 31, layers: 2, limit: 11, normalized: true, normal: true },
  { count: 11, layers: 3, limit: 13, color: 3 },
  { count: 9, layers: 2, limit: 7, color: 4, normal: true },
  { count: 23, layers: 1, limit: 13, normal: true, interleaved: true },
];
for (const opts of cases) {
  const label = JSON.stringify(opts),
    limits = { maxTextureSize: opts.limit };
  const refPass = baseline({}, limits, {}),
    pass = optimized({}, limits, {});
  const source = make(opts),
    geom = make(opts);
  const ref = capture(refPass, source, opts.instanced);
  const actual = capture(pass, geom, opts.instanced);
  const tex = actual.tex,
    data = tex.image.data;
  assert.equal(tex.type, data instanceof Uint16Array ? T.HalfFloatType : T.FloatType);
  assert.deepEqual(actual.uniforms, ref.uniforms);
  assert.equal(capture(pass, geom, opts.instanced).tex, tex);
  assert.equal(tex.image.data, data);
  equalPixels(data, ref.tex.image.data, label);
  if (opts.color || opts.normalized || opts.interleaved) {
    assert.equal(Object.getOwnPropertyDescriptor(tex.image, 'data').get, undefined);
    assert.equal(tex.onUpdate, null);
  } else {
    assert.equal(typeof tex.onUpdate, 'function');
    tex.onUpdate(tex);
    data.fill(POISON); // poison the returned buffer, including last-row padding
    const regenerated = tex.image.data;
    assert.equal(regenerated.buffer, data.buffer);
    equalPixels(regenerated, ref.tex.image.data, label + ' regeneration');
    tex.onUpdate(tex);
  }
  let disposals = 0;
  tex.addEventListener('dispose', () => {
    disposals++;
  });
  geom.dispose();
  geom.dispose();
  assert.equal(disposals, 1);
  const fresh = capture(pass, geom, opts.instanced).tex;
  assert.notEqual(fresh, tex);
  equalPixels(fresh.image.data, ref.tex.image.data, label + ' after disposal');
  geom.dispose();
  source.dispose();
}

// Hold two simultaneous uploads, then consume only the first. A smaller
// third texture may borrow that backing store, but cannot touch the second.
const limits = { maxTextureSize: 11 };
const before = baseline({}, limits, {}),
  after = optimized({}, limits, {});
const samples = [35, 29, 13].map((count, i) => {
  const options = { count, layers: 3, normal: true, seed: 11 * i };
  const geom = make(options),
    refGeom = make(options);
  return { geom, refGeom, tex: capture(after, geom).tex, ref: capture(before, refGeom).tex };
});
const [a, b, c] = samples;
const first = a.tex.image.data,
  second = b.tex.image.data;
assert.notEqual(first.buffer, second.buffer);
a.tex.onUpdate(a.tex);
a.tex.onUpdate(a.tex);
first.fill(POISON);
const third = c.tex.image.data;
assert.equal(third.buffer, first.buffer);
assert.ok(third.byteLength < first.byteLength);
const restored = a.tex.image.data;
assert.notEqual(restored.buffer, third.buffer);
for (const s of samples) {
  equalPixels(s.tex.image.data, s.ref.image.data, 'parallel staging');
  s.tex.onUpdate(s.tex);
  s.geom.dispose();
  s.refGeom.dispose();
}

// Use the actual face builder twice, in the same JS realm as Three. Each
// builder closes over its own CBZ settings and keeps an independent cache.
function faces(deviceClass) {
  globalThis.CBZ = { deviceClass };
  for (const filename of ['src/entities/facedata.js', 'src/entities/faces.js']) {
    runInThisContext(readFileSync(root + filename, 'utf8'), { filename });
  }
  return globalThis.CBZ.faces;
}
const desktop = faces('desktop'),
  mobile = faces('phone');
const identities = [
  { form: 'm', heritage: 'mixed', seed: 12, weight: 2, years: 2 },
  { form: 'f', heritage: 'eastasian', seed: 44, weight: -1, paint: 1 },
  { form: 't', heritage: 'black', seed: 32 },
  { form: 'c', heritage: 'latino', seed: 1 },
];
const phonePass = optimized({}, { maxTextureSize: 4096 }, {});
const referenceHead = (g) => capture(baseline({}, { maxTextureSize: 4096 }, {}), g).tex;
let sparseBytes = 0,
  denseBytes = 0,
  sparseCount = 0;
for (const identity of identities) {
  const id = desktop.idOf(identity),
    shade = id % 4;
  const dense = desktop.head(id, 0, shade, 0),
    head = mobile.head(id, 0, shade, 0);
  const attrs = [];
  for (const key of ['position', 'normal']) {
    const from = dense.morphAttributes[key],
      to = head.morphAttributes[key];
    equalPixels(head.attributes[key].array, dense.attributes[key].array, 'base ' + key);
    assert.equal(to.length, from.length);
    for (let i = 0; i < from.length; i++) {
      const attr = to[i],
        delta = attr._cbzDelta,
        expected = from[i].array;
      assert.ok(!from[i]._cbzDelta);
      assert.ok(delta && delta.idx instanceof Uint16Array && delta.half instanceof Uint16Array, key + ' ' + i);
      assert.equal(delta.half.length, delta.idx.length * 3);
      const expanded = new Uint16Array(expected.length);
      for (let j = 0; j < delta.idx.length; j++) {
        const at = 3 * delta.idx[j];
        expanded.set(delta.half.subarray(j * 3, j * 3 + 3), at);
      }
      equalPixels(expanded, expected, 'delta ' + key + ' ' + i);
      sparseBytes += delta.idx.byteLength + delta.half.byteLength;
      denseBytes += expected.byteLength;
      sparseCount++;
      attrs.push({ attr, delta, expected, key, i });
    }
  }
  const stillSparse = () => {
    for (const { attr, delta } of attrs) assert.equal(attr._cbzDelta, delta);
  };
  stillSparse();
  const expected = referenceHead(dense),
    actual = capture(phonePass, head).tex;
  assert.equal(typeof actual.onUpdate, 'function');
  for (let i = 0; i < 2; i++) {
    const upload = actual.image.data;
    equalPixels(upload, expected.image.data, 'sparse head upload ' + id);
    actual.onUpdate(actual);
    stillSparse();
    upload.fill(POISON);
  }
  // A CPU consumer may edit just one target. Regenerating the upload must
  // combine its mutated array with the other, still compressed, targets.
  function materialize({ attr, expected, key, i }) {
    const arr = attr.array;
    assert.ok(!attr._cbzDelta);
    assert.equal(attr.array, arr);
    for (let k = 0; k < arr.length; k++) assert.ok(Math.abs(arr[k] - expected[k]) <= Math.max(Math.abs(expected[k]) * 2 ** -11, 2 ** -24), 'CPU ' + key + ' ' + i);
    expected.set(arr);
    arr[0] = expected[0] = 0.125 + i;
    assert.equal(attr.getX(0), expected[0]);
  }
  materialize(attrs.shift());
  const mixed = referenceHead(dense);
  equalPixels(actual.image.data, mixed.image.data, 'edited and sparse');
  actual.onUpdate(actual);
  stillSparse();
  for (const a of attrs) materialize(a);
  const edited = referenceHead(dense);
  equalPixels(actual.image.data, edited.image.data, 'edited dense');
  actual.onUpdate(actual);
  head.dispose();
  dense.dispose();
}
assert.ok(sparseBytes < denseBytes);
console.log(
  JSON.stringify({
    fromGit,
    layouts: cases.length,
    checks,
    checkedBytes,
    parallelUploads: samples.length,
    heads: identities.length,
    sparseCount,
    denseBytes,
    sparseBytes,
  }),
);
