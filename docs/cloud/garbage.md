# Garbage per second (cloud/garbage)

## Changed
- `tools/three/screen.js`, `entry.js:235`: in Safari the 4x samples and depth live in our own buffer; the canvas is colour only.
- `tools/three/build.mjs`: draw lists keep their storage, sorted in place (`THREE.sortInPlace(list, cmp, n)`); update ranges reused.
- `src/city/fitout.js` `Row`, `src/core/citystream.js` `planTick`: storage passes on, lists counted.
- `eyewear.js`, `headwear.js`, `wornkit.js`, `faces.js`, `uh60_black_hawk.js`, `drawpack.js`, `gait.js`, `pedinstance.js`, `trades.js`, `stickup.js`, `elevators.js`, `hunger.js`, `residents.js`, `farcull.js`: scratch instead of objects per call.
- `peds.js:3511` `shoeParts`, `character.js:958`: a sleeping person's body could never be put away. Shoe soles were numbered by build order, and a hidden arm read old records. Every try built a second body and threw it away.

## Measured
- WebKitGTK 2.52.6, 200 frames, charged to the collector: 3540.8 -> 461.9 MB. **This is the large gain.**
- Bodies put away, Chromium: Frontier 0 -> 23 (refused 14 -> 0), Gang City 11, refused 0. All woken again, 0 mismatches.
- Ordinary garbage in Playwright WebKit is NOT clearly lower: 0.5 to 1.5 MB a step settled, old 1.1 to 1.6, 2 to 7 while people and cars are being built. Old and new differ less than two runs do.
- Same as the old code by hash: 1260 clothing/hair geometries, 431 on 16 floors, 224 glasses, build order at 6 places.
- Own buffer in the running game, WebKit, street in front of the White House: same picture by eye as the old code, fully opaque.

## Left
- Making people and cars. `heldpack.js` (not mine) shows up every step, about 50 KB. The rest is about 1 KB each over hundreds of updaters.
- `rigRelease` compares at the near tier, several MB a person. The far tier would be cheaper but risks a coarse body on waking.
- Canvas: 4 bytes a pixel per shown frame is the floor. Playwright's WebKit charges the whole GPU memory (237 MB) per shown frame; whether shipped Safari does is unknown.

## Look at this
Playwright WebKit's page died twice today in its compiler thread (`JITWorker`, same instruction, 15 GB free). The first came before my first commit; cause and trigger unknown. It could look like a lost tab.

## Unchecked
Guests; scopes, CCTV, news and phone photos with the own buffer; helicopter by eye; package build; a real iPhone; a shootout. `tools/phone-pixels-check.mjs` failed before my changes too.
