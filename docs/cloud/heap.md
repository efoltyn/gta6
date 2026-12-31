# Live heap (branch cloud/heap)

## Job 2: what Frontier holds
Chromium heap snapshot, phone profile, rally spot, aged past the 600-frame packing rest. A walker counts each ArrayBuffer once and plain arrays' storage, by owner. Base d4f8d9f.

15 largest, MB: packed positions 25.3; draw-sheet list 23.8; packed normals 15.7; open positions 10.1; open normals 8.6; people's rigs 6.7; land and dune grids 6.7; hats and cloth 6.4; **interior builder's spare rows 5.7**; **crowd poses 5.6**; packed textures 5.6; packed colours 5.2; range heights 4.6; ambient cars 4.4; packed uv 4.3. Plain arrays: 40 in all, no owner over 3.4.

Shrunk (MB):
- fitout.js ~2246: spare rows held weakly, 5.7 -> 0. facade_openings.js ~1516: same, 1.4 -> 0.
- citystream.js ~932, heldpack.js ~348: parked normals packed, 3.65 -> 0.6.
- crowdgpu.js ~818: pose table packed, 3.2 -> about 2.
- materials.js ~500: hair map painted when asked, 1.5 -> 0.
- shop_signs.js ~88, ~125: letters 2.0 -> 0.23.
- texfree.js ~873, volfx.js ~252, wounds.js ~1632: noise and wound textures packed.

About **15 MB** is traceable to these. All buffers read 244 -> 197 MB, but another base run read 228: runs load different streets, so do not quote 47.

Proven identical, base against branch: everything standing, Frontier (3,451 lines) and Gang (2,155), phone; hair bytes sent to the card; wound textures; parked normals (60 packed or left, 25 expanded, 0 wrong); a new sign alters only its own patch.

Unproven: iPhone, WebKit after these changes, frame cost of reopening a packed texture (signs: 2 MB), the signs' ten-second timer, multiplayer, looks on screen, desktop.

Left: range and dune grids (the ground is asked of them in play; 16 bits would move it); car sheet 2-4 MB; path grids 5 MB (rebuilt as he walks). Source text is 147 MB unbundled, but the release is already one byte a letter.

## Job 1 (live)
One `array` accessor on the class; trees, accounts, homes, car parks, airspace as numbers; build leftovers dropped. WebKit, one pair a world: Gang cells 2.86M -> 2.31M, 425 -> 392 MB without code and WebGL; Frontier 2.08M -> 1.98M, no fall in MB shown.
