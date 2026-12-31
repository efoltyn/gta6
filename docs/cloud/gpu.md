# Graphics memory

`tools/gpu-ledger.mjs` wraps WebGL2 and names every live byte's owner.

**Changed**
- `tools/three/build.mjs:954`: three-part byte/short attributes are sent four wide (Metal otherwise keeps a second copy).
- `build.mjs:970`: a retired shape frees its morph texture.
- `core/drawpack.js:670,1096`: identical picks aren't resent; sheets grow by a quarter.
- `world/treelod.js:262`: impostor depth is freed after baking.
- `core/heldpack.js:693`: face and icon booths empty their card copies after 4 s idle.
- `city/blobshadows.js:237`: only changed shadows are sent.
- `systems/wounds.js:691`: phone pools start at 48.

**MB, before → after** (Chromium/SwiftShader, phone, one run each, pairs run together; live bytes plus *calculated* Metal copies)

| | live | + Metal copies | sent again unchanged |
|---|---|---|---|
| Frontier office | 184.0→172.0 | 194.0→173.1 | 26.8→1.9 |
| rally, 6 s | 221.6→213.3 | 232.6→214.6 | 5.3→0.4 |
| drive | 222.0→216.7 | 232.8→217.8 | 11.0→1.7 |
| fly | 192.9→180.0 | 198.9→181.2 | 18.4→0.8 |
| Gang office | 137.2→133.3 | 143.5→134.0 | 15.8→3.2 |
| rally, 6 s | 183.7→177.8 | 193.5→180.7 | 3.4→0.1 |

Crowds differ between runs: a few MB is noise. The 40 s rally: 216.6→197.4 live, runs not paired.

**Proven**: padded attributes, and a rested then redrawn renderer, give byte-identical pixels in small scenes. No GL errors. Tests touching these files match the base (7 fail on both, as do 13 `drawpack-check` cases). Game pictures were compared by eye only; people move.

**Unverified**: iPhone, Safari and real Metal (the copies come from reading ANGLE's source); multiplayer, never run; the booth's saving in play (it held 26 MB in one flight before).

**Left**: Gang far-fabric positions (2–5 MB of copies; hides write into them raw), PMREM (banding), idle situation-room boards (~10 MB), road-paint indices, half-empty car pools.

**Top 25, drive after, MB**: road/stream jobs 15.3; RGBA8 canvases 14.2; drawing buffer 12.6; packed shapes 12.0; morph/array textures 9.9; sRGB canvases 9.1; standing sheets 8.4; unnamed meshes 6.8; ped pages 6.7; shoes 6.7; character buffers 6.6; ped instances 5.6; ad boards 5.3; watches 5.3; RGBA8 data 5.3; Frostback 4.4; RGBA32F data 4.0; RGBA32UI data 4.0; PMREM 4.0; Frontier roads 3.8; sRGB data 2.8; road joins 2.8; country 2.6; situation-room 2.4; election board 2.3.
