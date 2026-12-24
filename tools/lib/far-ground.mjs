/* THE GROUND OF A SEAT OF GOVERNMENT, FROM AFAR. Its lawns and yards wear the world's ground skin, whose own colour is white or pale (the
   picture on it is what is green), so written down as the material says they stood there as pale felt, and turned green at two hundred
   metres. Flat ground takes the colour it has in the light (city/govcomplex.js: a mown lawn 0.09/0.14/0.05). a: ten numbers a triangle. */
const w = (r, g, b) => r << 10 | g << 5 | b, AS = new Map([[w(18, 20, 16), w(9, 12, 7)], [w(19, 21, 17), w(10, 13, 8)], [w(14, 14, 15), w(7, 7, 8)]]);
export function farGround(a) {
  let n = 0;
  for (let i = 0; i < a.length; i += 10) if (Math.max(a[i + 1], a[i + 4], a[i + 7]) <= 12) { const c = AS.get(a[i + 9]); if (c !== undefined) { a[i + 9] = c; n++; } }
  return n;
}
