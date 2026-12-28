// A call makes an appointment with a person. A pedestrian still has to get
// there through the normal mover. The map stores the agreed spot, not a
// permanent tracker. State visits and invitations to the office have their
// own schedules and security checks (statevisit.js and president_meet.js).
(function (C) {
  "use strict";
  if (!C || C.phoneMeet) return;
  const g = C.game;
  const no = why => ({ok:false,why});
  const yes = line => ({ok:true,line});
  const valid = p => Number.isFinite(p?.x) && Number.isFinite(p.z);
  const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
  const here = p => C.cityPersonXZ?.(p) || p.pos;
  const blocked = p => !p || p.dead || p._gone || p.restraint || p._held || p._cbzSeat || p.inCar || p.ko > 0 ||
    p.koT > 0 || p.unconscious || /^(flee|fight|attack|ko|dead|down)$/.test(p.state) || C.custody?.holds?.(p);
  const meetings = new Map();
  const fixed = p => p.staffPost || p._propSeat || p.state==="sit" || p.controlled || (p.moveOrder && !p.moveOrder._street);
  // Keep the ordinary pedestrian navigator in charge of crossings and
  // corners. Only release our own errand if combat or another job takes over.
  function walk(m) {
    const p = m.ped, E = C.cityErrand;
    if (!E || C.net?.guest?.() || fixed(p) || p._dormant) return;
    m.kept = !!p._recKeep;
    C.cityPersonWake?.(p,true);
    E.go(p,m.spot.x,m.spot.z,false);
    m.order=p._errandTo;
  }
  function release(m) {
    meetings.delete(m.id);
    const p = m.ped;
    if (p && m.order) {
      if (p._errandTo===m.order && !p.moveOrder) C.cityErrand.free(p);
      if (!m.kept) p._recKeep=false;
    }
    if (m.marker && C.fullMap?.waypoint?.("city") === m.marker) C.fullMap.clearWaypoint?.("city");
    if (m.exit) m.exit(p);
  }
  function pin(m) {
    const map = C.fullMap;
    if (map?.launcherContext?.() || map?.picking?.()) return false;
    if (map?.setWaypoint) m.marker = map.setWaypoint(m.spot.x, m.spot.z, m.name, {exact:true});
    else if (C.citySetWaypoint) C.citySetWaypoint(m.spot.x,m.spot.z,m.name);
    else return false;
    return true;
  }

  function person(id, name) {
    const T = C.presidentMeet, F = C.frontier;
    if (id.startsWith("met:")) {
      const D = C.cityDialogue, record = D?.contacts?.().find(c => c.id === id.slice(4));
      if (!record) return null;
      const ped = D.contactPed?.(record);
      if (record.declines && !record.friend) return {refusal:"I'd rather keep my distance."};
      return {ped, host:!record.friend, name:record.name};
    }
    if (id.startsWith("gang:")) {
      const gang = C.cityGangs?.find(x => x.id === id.slice(5));
      if (!gang || gang.absorbed || gang.bossJailed != null) return null;
      const respect = C.cityGangStanding?.(gang.id) || 0;
      if (respect < -20) return {refusal:"Stay off my block."};
      return {ped:gang.boss, host:respect<35, name:gang.bossName};
    }
    if (id === "gun:fitch" && F?.gunrun) return {ped:F.gunrun.state.fitch, address:F.gunrun.YARD, host:true};
    if (id === "assistant") return C.cityAssistant?.meet?.();
    if (/^(staff|opp):\d+$/.test(id)) {
      const i = +id.split(":")[1], seat = F?.seats?.[i];
      if (!seat) return null;
      const staff = id.startsWith("staff:");
      const spot = {x:seat.x+seat.nx*3, z:seat.z+seat.nz*3};
      if (staff && F.moves?.mine?.() !== i) return null;
      if (!staff && F.realm?.yours?.(i)) return {refusal:"Not with your guards watching."};
      const face = !staff && F.rising?.leader?.(i);
      // This contact exists in the political simulation, but may have no
      // physical actor until you reach town. Use a real post at the gate.
      return {address:spot, host:true, post:{name:face?.[0] || name,gender:face?.[1],job:staff?"Chief of staff":"Opposition",src:"appointment"}};
    }
    const who = T?.who?.(id);
    if (!who) return null;
    if (T.expected?.(id)) return {refusal:"We already made plans at your office."};
    const answer = T.answerFor?.(id);
    if (answer && /^(gone|no)$/.test(answer.verdict)) return {refusal:answer.line || "Not today."};
    return {ped:T.bodyOf?.(who), host:true, name:who.name};
  }
  function visit(id,name,come) {
    const player = C.player?.pos;
    if (!valid(player) || C.player.dead || g.mode!=="city" || g.state!=="playing") return no("Another time.");
    const prev = meetings.get(id);
    if (prev && prev.world===g.cityWorld && prev.arena===C.city?.arena && (!prev.ped || !blocked(prev.ped))) {
      if (!prev.come && !pin(prev)) return no("Call back when you're free.");
      return yes(prev.come?"I'm already on my way.":"Same place. I'll wait here.");
    }
    if (prev) release(prev);
    if (meetings.size >= 4) return no("Finish your other meetings first.");
    if (C.fullMap?.launcherContext?.() || C.fullMap?.picking?.()) return no("Call back when you're free.");
    const a = person(id,name);
    try { return book(id,name,come,player,a); }
    finally { if (a?.exit && !meetings.has(id)) a.exit(a.ped); }
  }
  function book(id,name,come,player,a) {
    const p = a?.ped;
    if (a?.refusal) return no(a.refusal);
    if (!a || (p ? blocked(p) || !valid(here(p)) : !valid(a.address))) return no("I can't meet right now.");
    if (p && Array.from(meetings.values()).some(m=>m.ped===p)) return no("We already have plans.");
    const host = p ? here(p) : a.address;
    const d = distance(player, host);
    if (p && d<2.8 && Math.abs(player.y-p.pos.y)<2) return yes("I'm right here.");
    if (come && (a.host || !p || d>240 || fixed(p) || !C.cityErrand ||
        C.player.driving || Math.abs(player.y-p.pos.y)>3 || C.cityWaterAt?.(player.x,player.z) || C.net?.guest?.())) {
      return {ok:false,pending:true,why:"I can't leave. Can you come to me?",choices:[
        {id:"visit",label:"I'll come to you",run:()=>visit(id,name,false)},
        {id:"later",label:"Another time",run:()=>yes("All right.")}
      ]};
    }
    const dest = come ? player : host, spot = {x:dest.x,z:dest.z};
    const m = {id, name:a.name || name, world:g.cityWorld, arena:C.city?.arena, ped:p, spot, come,
      left:come ? 45+d*1.6 : 300+Math.min(600,d/5), post:a.post, exit:a.exit};
    if (!come && !pin(m)) return no("Call back when you're free.");
    if (p && (come || d < 120)) {
      if (p._dormant) C.cityPersonWake?.(p);
      walk(m);
      if (come && !m.order) return no("I can't leave right now.");
    }
    meetings.set(id,m);
    return yes(come?"On my way. Stay there.":"Come to me. I sent my location.");
  }
  function tick(dt) {
    if (!meetings.size || g.state==="paused") return;
    for (const m of meetings.values()) {
      if (g.state!=="playing" || g.mode!=="city" || m.world!==g.cityWorld || m.arena!==C.city?.arena ||
          C.player.dead || (m.left-=dt)<=0) { release(m); continue; }
      const me = C.player.pos, d = distance(me,m.spot);
      if (!m.ped && m.id==="gun:fitch") m.ped=C.frontier?.gunrun?.state?.fitch;
      if (!m.ped && m.post && d < 180 && C.npcMintSafe?.(m.spot.x,m.spot.z,8)) {
        m.ped = C.cityPostNpc?.(m.spot.x,m.spot.z,{...m.post,pin:true});
        m.exit = p => { if (p && !p.dead && C.cityPeds?.includes(p)) { p.staffPost=null; C.cityWalkAway?.(p,m.spot.x,m.spot.z); } };
      }
      const p = m.ped;
      if (!p) continue;  // e.g. a streamed contact at his permanent workplace
      if (blocked(p) || (m.order && (p._errandTo!==m.order || p.moveOrder || !p.controlled)) || (p._dormant && m.come)) {
        release(m); continue;
      }
      if (!m.come && d < 120 && p._dormant) C.cityPersonWake?.(p);
      if (p._dormant) continue;
      const at = distance(p.pos,m.spot);
      if (at<3 && distance(me,p.pos)<3.6 && Math.abs(me.y-p.pos.y)<2) {
        C.citySay?.(p, m.come?"Here I am.":"You made it.", "#fff", 2);
        release(m);
        if (!fixed(p)) { p.pause = 8; p.state = "idle"; }
        continue;
      }
      if (!m.order && d<120) walk(m);
      if (m.order) {
        if (at<1.5) { if (p.state!=="idle") C.cityErrand.stand(p); }
        else if (p.state!=="walk") C.cityErrand.go(p,m.spot.x,m.spot.z,false);
      }
    }
  }
  C.onAlways?.(0.48,tick);
  C.phoneMeet = {visit, active:id=>meetings.has(id)};
})(window.CBZ);
