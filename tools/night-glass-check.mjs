#!/usr/bin/env node
/* tools/night-glass-check.mjs: A SHOP WINDOW DOES NOT SHINE BY ITSELF AT NIGHT.
   Two real shells and the game's own night value, no city: seconds.
     1. at noon every pane's self-light is what it always was
     2. it goes down with the light, to about an eighth, on panes made by day
        and on panes made after dark
     3. it comes back in the morning; a cockpit's glass never changes
     nice -n 10 node tools/night-glass-check.mjs                             */
import { loadGame } from "./lib/city-node.mjs";
const G = loadGame({ device: "desktop" }), C = G.CBZ, T = G.THREE;
let bad = 0; const ok = (c, m) => { if (!c) bad++; G.print((c ? "ok    " : "FAIL  ") + m); };
C.game.mode = "city"; C.game.state = "playing";
const root = new T.Group(); C.scene.add(root); C.city.arena = { root, lots: [], roads: [], groundHeightAt: () => 0 };
const cockpit = C.glass(), cp0 = cockpit.emissiveIntensity;
const tick = C.updaters.filter((u) => u.order === 0.01).map((u) => u.fn), at = (n) => { C.nightAmount = n; for (let i = 0; i < 8; i++) for (const f of tick) f(1 / 60); };
const mats = () => { const s = new Set(); root.traverse((o) => { if (o.isInstancedMesh && o.userData.glassPool && o.name !== "facade-trim") s.add(o.material); }); return [...s].filter((m) => m.transparent && m.emissive.getHex() !== 0xffb648 && m.emissiveIntensity < 0.99); };
const say = (L) => L.map((m) => m.emissiveIntensity.toFixed(3)).join(" ");
C.nightAmount = 0;
for (let i = 0; i < 20; i++) C.cityMakeBuilding(root, i * 60, 0, 24, 22, 4 + (i % 5) * 3, 0x8a8a80, 0, i % 2 ? { retail: true } : { office: true, facade: i % 4 ? "glass" : undefined });
C.cityFlushPools(); at(0);
const noon = mats(), was = noon.map((m) => m.emissiveIntensity);
ok(noon.length >= 3 && was.every((e) => e > 0.49), "noon: " + noon.length + " kinds of pane, self-light " + say(noon));
at(0.5); ok(noon.every((m, i) => m.emissiveIntensity < was[i] * 0.7 && m.emissiveIntensity > was[i] * 0.4), "half dark: " + say(noon));
at(1); ok(noon.every((m, i) => m.emissiveIntensity < was[i] * 0.13), "midnight: " + say(noon));
for (let i = 20; i < 28; i++) C.cityMakeBuilding(root, i * 60, 0, 24, 22, 4, 0x8a8a80, 0, i % 2 ? { retail: true } : { office: true });
C.cityFlushPools(); at(1); ok(mats().every((m) => m.emissiveIntensity < 0.1), "a building that arrives after dark: " + say(mats()));
at(0); ok(noon.every((m, i) => Math.abs(m.emissiveIntensity - was[i]) < 1e-9), "morning: " + say(noon));
at(1); ok(cockpit.emissiveIntensity === cp0, "a cockpit's glass is not the city's (" + cp0 + ")");
C.game.mode = "escape"; at(1); ok(noon.every((m, i) => Math.abs(m.emissiveIntensity - was[i]) < 1e-9), "out of the city it is put back");
process.exit(bad ? 1 : 0);
