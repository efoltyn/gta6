# Long play in Frontier: what grew, what was fixed

The long runs were cancelled part way; later proofs are short loops.

## Fixed
- **Everyone ever near you was kept** `src/systems/reactions.js:182,1241`: body and clothes stayed until the next run. 12 people made and removed: 12 alive before; 3 after, waiting for a shoe file the Node harness never delivers. `src/city/hipguns.js:43`, `wade.js:37`: same fault, found by reading.
- **three** `tools/three/build.mjs`, `src/vendor/three.r187.js`: vertex states held dropped shapes. `tools/three/orphan-check.mjs`: 600 of 600 alive before, 0 after.
- **Build queue** `src/core/loop.js`, `src/city/peds.js`, `occupy.js`, `src/systems/actorweapons.js`: work for people who had left stayed in line. Before, the line went 46 -> 595 jobs in one run. Meshes it held at the first lap's end: 3,278 before, 171 after.
- **Car paint** `src/world/carfx.js:366`, `src/city/crashdeform.js`, `crashfx.js`, `src/systems/strike.js` and seven smaller maps: 300 cars painted and burnt, 300 materials alive before, 0 after (Node, desktop and phone).
- **Far cars** `src/city/carinstances.js:962`: an unwanted merged body leaves the line after 10 s of steps.
- **Airfields** `src/city/airport_kit.js`: finished callbacks leave the frame list.
- **Brain cells** `src/systems/brain.js:482`: start over past 1,024; `near()` equals brute force in 1,000 of 1,000 questions.
- **Long steps**: guard shift 810 ms (`protection.js`) and gang men up to 795 ms (`gangmansion.js`) now come in pieces; dust 245 ms (`crashfx.js`) no longer builds a car to wipe it. New times not measured.

## Seen
No game exception in any browser run. Release package builds (215 MB, a0e1d9c).

## Not proven
- Total memory over a long run with all fixes, and on a real iPhone. Before them, the same activity on lap 1 and lap 3 (Chromium): 861 -> 1366 MB.
- One WebKit page crashed entering prison at 1135 MB, 26 s after a heap snapshot. Cause unknown, not reproduced. A later run was still alive in prison when stopped.
- That guards and gang men still arrive on time; sleep, ski, arrest and storm after the last fixes; multiplayer guests; Gang City beyond a boot and one people loop.

## Left
- An arrest builds the whole prison: about 280 MB while inside, single steps up to 1.8 s behind the black cut.
- Waking a sleeping body, 166-182 ms. Once each: entering a car 192 ms, a gun template 221 ms, a gun store 309 ms.
- `units/species/bison.js`, `horse.js`: their `LIVE` lists never shrink, used by battle and warlord.
