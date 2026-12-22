/* tools/lib/city-walk.mjs — the real city of tools/lib/city-node.mjs, stepped by hand.

   A check that walks a player about wants a world that moves exactly when it says
   so: after PLAY the page's own loop is held (CBZ.loopHold) and every frame is one
   CBZ.stepSim(dt). Timers (a fade, a delayed line) run in settle() and tick().

     const W = await walkCity({ search: "mode=city&slice=gangcity-downtown", device: "phone" });
     W.CBZ, W.frame(dt), await W.settle(seconds), await W.tick(), W.errors (strings), W.say(line) */
import { loadGame, startRun } from "./city-node.mjs";
export async function walkCity(o) {
  const t0 = Date.now(), q = String(o.search || "").replace(/^\?/, "");
  const G = loadGame({ frontier: /frontier=1/.test(q), search: q.replace(/&?frontier=1/, ""), device: o.device || "desktop" });
  if (G.CBZ && G.CBZ.CONFIG) G.CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
  await startRun(G);
  const C = G.CBZ, hz = o.hz || 20; C.loopHold = true;
  const W = { CBZ: C, THREE: G.THREE, G, say: G.print, get errors() { return G.errors.concat(G.loadErrors.map(String)); }, wall: () => Date.now() - t0,
    frame: (dt) => C.stepSim(dt), tick: () => G.play(1),
    async settle(sec) { for (let i = 0; i < Math.round(sec * hz); i++) { C.stepSim(1 / hz); if (i % 4 === 0) await G.play(1); } } };
  return W;
}
