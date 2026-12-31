// The morph targets of a WebGL geometry as one array texture (tools/three/build.mjs puts this into
// three.module.js, before WebGLMorphtargets). Names are three's own.
//
// Turning into a crowd can reveal a hundred animated faces in one draw, so the upload buffer is
// used again once WebGL has read it, and the texture can make its pixels again from the attributes
// for a later upload. Converted and custom layouts keep three's own path (null).
//
// HALF FLOATS. A face's eight targets are how far a corner moves, a few centimetres at most: eleven
// bits of that are a hundredth of a millimetre. At four bytes a number one head took 2 MB of the
// phone's memory and every new passer-by sent it across; at two it is the same face for half.
const cbzHalf = { base: null, shift: null, view: null, bits: null };
function cbzHalfTables() {
  const base = new Uint16Array( 512 ), shift = new Uint8Array( 512 );
  for ( let i = 0; i < 256; ++ i ) {
    const e = i - 127;
    let b, s;
    if ( e < - 27 ) { b = 0; s = 24; } else if ( e < - 14 ) { b = 0x0400 >> ( - e - 14 ); s = - e - 1; } else if ( e <= 15 ) { b = ( e + 15 ) << 10; s = 13; } else if ( e < 128 ) { b = 0x7c00; s = 24; } else { b = 0x7c00; s = 13; }
    base[ i ] = b; base[ i | 256 ] = b | 0x8000; shift[ i ] = shift[ i | 256 ] = s;
  }
  cbzHalf.base = base; cbzHalf.shift = shift; cbzHalf.view = new Float32Array( 1 ); cbzHalf.bits = new Uint32Array( cbzHalf.view.buffer );
}
// n numbers as half floats, to the nearest (the bit under the last one kept is added). An expression kept
// for later is kept as these (src/entities/faces.js headDelta): what the card is sent is then a copy.
export function cbzHalves( from, out, n ) {
  if ( cbzHalf.base === null ) cbzHalfTables();
  const base = cbzHalf.base, shift = cbzHalf.shift, view = cbzHalf.view, bits = cbzHalf.bits;
  for ( let i = 0; i < n; ++ i ) {
    view[ 0 ] = from[ i ];
    const f = bits[ 0 ], e = f >>> 23;
    out[ i ] = base[ e ] + ( ( ( f & 0x007fffff ) + ( shift[ e ] < 24 ? 1 << ( shift[ e ] - 1 ) : 0 ) ) >> shift[ e ] );
  }
  return out;
}
function cbzMorphTexture( pool, geometry, width, height, layers ) {
  const a = geometry.morphAttributes, pos = a.position, norm = a.normal;
  if ( ! layers || ! pos || a.color || ( norm && norm.length !== layers ) ) return null;
  const count = geometry.attributes.position.count;
  function plain( b ) {
    return b && ! b.isInterleavedBufferAttribute && ! b.normalized && b.itemSize === 3 &&
      b.count === count && ( b._cbzDelta || ( b.array instanceof Float32Array && b.array.length === count * 3 ) );
  }
  for ( let i = 0; i < layers; ++ i )
    if ( ! plain( pos[ i ] ) || ( norm && ! plain( norm[ i ] ) ) ) return null;
  if ( cbzHalf.base === null ) cbzHalfTables();
  const stride = norm ? 8 : 4, plane = width * height * 4, size = plane * layers;
  const base = cbzHalf.base, shift = cbzHalf.shift, view = cbzHalf.view, bits = cbzHalf.bits;
  function scatter( b, out, start ) {
    if ( b._cbzDelta ) {
      const { idx, half } = b._cbzDelta;
      for ( let k = 0, v = 0; v < idx.length; k += 3, v ++ ) {
        const j = start + idx[ v ] * stride;
        out[ j ] = half[ k ]; out[ j + 1 ] = half[ k + 1 ]; out[ j + 2 ] = half[ k + 2 ];
      }
      return;
    }
    const xyz = b.array;
    for ( let k = 0, v = 0; k < xyz.length; k += 3, v ++ ) {
      const j = start + v * stride;
      for ( let c = 0; c < 3; c ++ ) {
        const x = xyz[ k + c ];
        if ( x === 0 ) continue;
        view[ 0 ] = x;
        const f = bits[ 0 ], e = f >>> 23;
        out[ j + c ] = base[ e ] + ( ( ( f & 0x007fffff ) + ( shift[ e ] < 24 ? 1 << ( shift[ e ] - 1 ) : 0 ) ) >> shift[ e ] );
      }
    }
  }
  const tex = new DataArrayTexture( null, width, height, layers );
  let data = null;
  Object.defineProperty( tex.image, 'data', {
    enumerable: true, configurable: true,
    get() {
      if ( data ) return data;
      const spare = pool.buffer;
      let out;
      if ( spare && spare.length >= size ) {
        pool.buffer = null;
        out = spare.length === size ? spare : spare.subarray( 0, size );
        out.fill( 0 );
      } else out = new Uint16Array( size );
      for ( let i = 0; i < layers; ++ i ) {
        scatter( pos[ i ], out, plane * i );
        if ( norm ) scatter( norm[ i ], out, plane * i + 4 );
      }
      return data = out;
    }
  } );
  tex.onUpdate = function () {
    if ( ! data ) return;
    const buf = data.buffer;
    if ( buf.byteLength <= 4194304 && ( ! pool.buffer || pool.buffer.byteLength < buf.byteLength ) )
      pool.buffer = data.byteLength === buf.byteLength ? data : new Uint16Array( buf );
    data = null;
  };
  tex.type = HalfFloatType;
  tex.needsUpdate = true;
  return tex;
}
