// Fire one finite segment through the live game controller. Only visual/audio
// effects are silenced during probes. Keep the actual panes and damage state.
export function windowShot(C, from, to, {pane, weapon = "carbine", dt, effects = false} = {}) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  const distance = Math.hypot(dx, dy, dz);
  if (!(distance > 0 && Number.isFinite(distance))) throw new Error("Invalid shot lane");
  const w = C.weaponById(weapon);
  if (!w || !C.fpsBallisticProbe(weapon,1)?.ballistic) throw new Error("A ballistic weapon is required");
  const intact = pane && !pane.shattered;
  const muted = effects ? [] : ["debris","roundStreak","bulletImpact","bulletHole","sfx"];
  const saved = muted.map(key => C[key]);
  let hit;
  try {
    for (const key of muted) C[key] = null;
    hit = C.fpsTraceShot(weapon,from.x,from.y,from.z,dx,dy,dz,{reach:distance,dt});
  } finally {
    muted.forEach((key,i) => {C[key] = saved[i];});
  }
  const reason = hit.kind || (hit.dist < distance - 1e-5 ? "range" : null);
  return {clear: !reason, broke: !!(intact && pane.shattered), distance, blockedAt: reason ? hit.dist : null,
    reason, actor: hit.actor};
}
