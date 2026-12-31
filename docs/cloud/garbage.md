# Garbage per second (cloud/garbage)

## Changed
- `tools/three/screen.js`, `entry.js:235`: on Apple browsers the 4x samples and depth live in our own buffer; the canvas is colour only.
- `tools/three/build.mjs`: draw lists keep their storage, sorted in place (`THREE.sortInPlace(list, cmp, n)`); update ranges reused.
- `src/city/fitout.js` `Row`: a floor's corner storage passes to the next floor.
- `src/core/citystream.js` `planTick`: lists made once and counted.
- `eyewear.js` `fitFront`, `headwear.js` `skyKeptSteps`, `wornkit.js` `clothOf`, `faces.js`, `uh60_black_hawk.js`: scratch instead of arrays per point.
- `drawpack.js` `letSet`, `gait.js`, `pedinstance.js` `walk`, `trades.js`, `stickup.js`, `elevators.js`, `hunger.js`, `residents.js`, `farcull.js`: no string, list or closure per call.

## Measured
- WebKitGTK 2.52.6, 1156x558, 200 frames: charged to the collector 3540.8 -> 461.9 MB.
- Playwright WebKit, Frontier phone, 100 frames, one run each, ordinary objects: office 608 -> 595 MB, rally 361 -> 298 MB. Small so far.
- Same results as the old code, by hash: 1260 clothing and hair geometries, 431 geometries on 16 fitted floors, 224 glasses, city build order at 6 places. Own screen buffer against native antialiasing: 0 differing bytes in 6 small cases.

## The canvas
4 bytes a pixel per shown frame is the floor (WebKit source): every shown frame calls `updateMemoryCost()`. ImageBitmap and drawImage call it too. `captureStream` into a video seems to avoid it (source only, not tried) but costs latency and colour.
Playwright's WebKit (2359) charges the context's WHOLE GPU memory per shown frame, 237 MB here; a 50,000,000 byte buffer moved it by exactly that. Whether a shipped Safari does this is unknown. If so, less GPU memory is the lever.

## Unchecked
Gang City; guests; own buffer inside the running game (scopes, CCTV, news and phone photos); helicopter by eye; package build; a real iPhone. `tools/phone-pixels-check.mjs` failed before my changes too.
