# Graphics memory, second round

Base: main `d4f8d9f`. Tool: `tools/gpu-ledger.mjs` (new scene `town`).

**Changed**
- `core/texfree.js:725`, `workers/astc.js`, `tools/three/build.mjs:1025`: phones only. An opaque picture unchanged for 4 s is packed to ASTC 4x4, same resolution, a quarter of the bytes. Refused above an error limit (full size: rms 2.5 of 255; smaller mips looser, to 5.5). Repainted: normal again.
- `build.mjs:991`, `core/batch.js:144`: three-part shorts go four wide.
- `frontier/dress.js`: `weld` joins every equal corner, not only quads.
- `core/drawpack.js:1563`, `city/carinstances.js:357`: tables grow by a quarter, not double; the packer's shrink again.
- `core/heldpack.js:902`: an emptied shape in the queue threw errors in Gang's drive; skipped now.

**Textures + buffers, MB, before → after** (Chromium/SwiftShader, phone, one paired run each; the drawing buffer, 2.5–16.6, is left out because its size varies by run)

| | live | calculated Metal copies |
|---|---|---|
| Frontier office | 158.7→136.4 | 1.1→0.6 |
| rally, 25 s | 186.1→160.7 | 1.3→0.7 |
| town, 40 s | 249.2→216.7 | 5.0→1.1 |
| drive | 201.3→173.4 | 1.0→0.7 |
| Gang office | 109.5→95.0 | 0.7→0.7 |
| rally | 192.8→166.5 | 5.9→0.9 |
| drive | 209.0→183.2 | 9.1→0.9 |

A few MB is noise. Nearly all of it is textures; buffers barely moved.

**Proven here**: no page or GL errors in these runs; the card decodes ASTC to the error the encoder claims; a repainted picture returns pixel for pixel; the release build ships the worker.

**Not identical**: ASTC is lossy. Shoes and watches drawn flat differ by rms 1.1–3.3, single pixels by up to 51. I saw no difference by eye. People move, so game frames were only compared by eye.

**Unproven**: any iPhone or Safari (ASTC, Metal copies, the collector's cost); a hitch from reading a picture back; memory while packing; multiplayer, never run. One old-version Gang drive showed a slab the others lacked; at equal spots old and new match.

**Left**: ad boards (over the limit), watches in some runs, transparent pictures, packed shapes, PMREM, float road joins, idle situation-room boards.

**Top 25, town after, MB**: stream jobs 31.8; standing sheets 25.3; drawing buffer 16.6; packed shapes 12.0; morph textures 7.4; characters 7.2; ped pages 6.7; RGBA8 data 5.4; ad boards 5.3; watches 5.3; unnamed meshes 4.8; Frostback 4.4; RGBA32F data 4.1; PMREM 4.0; Frontier roads 3.8; sRGB canvases 3.8; RGBA32UI data 3.8; RGBA8 canvases 3.1; ASTC canvases 3.1; ped instances 3.0; sRGB data 2.9; metro 2.9; road joins 2.8; airframes 2.7; country 2.6.
