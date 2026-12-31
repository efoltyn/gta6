/* MEET. You pick the spot on the map, as a target is picked on it, and whoever you asked really goes there: he says yes or no by what he
   thinks of you and what he is doing just now, he walks up to the spot, he writes when he stands there, and he goes home when you do
   not come. A friend who plays gets the spot in his messages; your people drive there and wait for you (city/crewjobs.js).

     CBZ.phoneMeet.pick(id, name, { via: "call"|"text", say })   the map
     CBZ.phoneMeet.ask(id, name, spot, say?)     he is asked     -> { ok, line | why, choices }
     CBZ.phoneMeet.there(id, name, spot, hours)  it is agreed, in so many hours
     CBZ.phoneMeet.visit(id, name, come)         to where you stand, or you to where he is
     CBZ.phoneMeet.named(text)                   "at the Blue Anchor", "in Salt Flats" -> a spot
     CBZ.phoneMeet.name(x, z)                    what a spot is called

   A pedestrian gets there on the normal mover. The map keeps the agreed spot, it is no tracker. State visits and invitations to the
   office have their own schedules and security (statevisit.js, president_meet.js). In a room the host's machine moves everybody, so a
   guest's friend is sent for there ("meetat"). */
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
    if (p?.staffPost && m.mine) p.staffPost = null;
    if (!E || C.net?.guest?.() || fixed(p) || p._dormant) return;
    m.kept = !!p._recKeep;
    C.cityPersonWake?.(p,true);
    E.go(p,m.spot.x,m.spot.z,false);
    m.order=p._errandTo;
  }
  function release(m) {
    meetings.delete(m.key || m.id);
    const p = m.ped;
    if (p && m.order) {
      if (p._errandTo===m.order && !p.moveOrder) C.cityErrand.free(p);
      if (!m.kept) p._recKeep=false;
    }
    if (m.marker && C.fullMap?.waypoint?.("city") === m.marker) C.fullMap.clearWaypoint?.("city");
    if (m.exit) { if (m.met && p) STAY.push({p, exit:m.exit, left:m.there ? 200 : 110, by:m.by}); else m.exit(p); }
  }
  // Whoever came for you stays while you are there, and then goes home.
  const STAY = [];
  function stay(dt) {
    for (let i = STAY.length-1; i >= 0; i--) {
      const s = STAY[i], p = s.p, me = (you(s) || C.player).pos, gone = !p || p.dead || p._gone || !C.cityPeds?.includes(p);
      if (!gone && !blocked(p) && (s.left-=dt) > 0 && distance(p.pos,me) < 14) {
        p.pause = 2; p.state = "idle";
        C.cityPedFaceTo?.(p,me.x,me.z,dt);
        continue;
      }
      STAY.splice(i,1);
      if (!gone && !blocked(p)) s.exit(p);
    }
  }
  // the hours of the world, running on over midnight
  const worldHour = () => (C.dayCount?.() || 0)*24 + (C.citySunHour?.() ?? 12);
  function pin(m) {
    const map = C.fullMap;
    if (map?.launcherContext?.() || map?.picking?.()) return false;
    if (map?.setWaypoint) m.marker = map.setWaypoint(m.spot.x, m.spot.z, m.name, {exact:true});
    else if (C.citySetWaypoint) C.citySetWaypoint(m.spot.x,m.spot.z,m.name);
    else return false;
    return true;
  }

  // SOMEBODY OF THE TOWN (city/folks.js). Whoever has no body just now gets
  // his own round a corner you cannot see, in his own clothes, and walks.
  function resident(id) {
    const K = C.folks, a = K?.of(id);
    if (!a || !K.alive(id)) return null;
    if (K.feels(id) < -0.3) return {refusal:"I don't want to see you."};
    if (!K.awake(id)) return {refusal:"It's the middle of the night. How about tomorrow?"};
    const ped = K.ped(id);
    if (ped) return {ped, host:false, name:a.name};
    const n = K.now(id), at = n.what==="work" ? a.work : a.home;
    return {address:at && {x:at.x,z:at.z}, host:n.what==="work", name:a.name, body:player => embody(a,player), key:a.key};
  }
  function embody(a, player, least, from) {     // (from: whoever looks, when it is not the spot)
    const kit = C.gangMansion?.kit, R = C.residents, q = a.key && R?.parse(a.key);
    if (!kit?.kerb || !C.cityPostNpc || a.key && (!q || R.body(a.key))) return null;
    for (let k = 0; k < 28; k++) {
      const t = k*2.4 + (a.s % 7), r = (least || 42) + 14 + (k%5)*14, o = {x:player.x+Math.sin(t)*r, z:player.z+Math.cos(t)*r};
      const p = k < 16 ? kit.kerb(o) : kit.clear(o.x,o.z,0.8) ? o : null;             // (no road there: across the open ground)
      if (!p || distance(p,player)<(least || 42) || distance(p,player)>170 || from && distance(p,from)<30 || !kit.unseen(p.x,p.z)) continue;
      const m = C.cityPostNpc(p.x,p.z,{src:"visit",kind:"civilian",name:a.name,gender:a.gender,job:a.job||undefined,allowVisibleSpawn:true});
      if (!m) return null;
      if (a.key) { R.body(a.key,m); C.homeward?.dress(m,a.key); }
      return m;
    }
    return null;
  }
  const home = key => p => {
    if (!p || p.dead || !C.cityPeds?.includes(p)) return;
    p.staffPost = null;
    C.cityWalkAway?.(p,p.pos.x+1,p.pos.z);
  };

  function person(id, name) {
    const T = C.presidentMeet, F = C.frontier;
    if (/^[rp]:/.test(id)) return resident(id);
    if (id.startsWith("met:")) {
      const D = C.cityDialogue, record = D?.contacts?.().find(c => c.id === id.slice(4));
      if (!record) return null;
      const ped = D.contactPed?.(record);
      if (record.declines && !record.friend) return {refusal:"I'd rather not meet up with you."};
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
      if (!staff && F.realm?.yours?.(i)) return {refusal:"I'm not meeting you with all those guards around."};
      const face = !staff && F.rising?.leader?.(i);
      // This contact exists in the political simulation, but may have no
      // physical actor until you reach town. Use a real post at the gate.
      return {address:spot, host:true, post:{name:face?.[0] || name,gender:face?.[1],job:staff?"Chief of staff":"Opposition",src:"appointment"}};
    }
    const who = T?.who?.(id);
    if (!who) return null;
    if (T.expected?.(id)) return {refusal:"We're already meeting at your office."};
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
    if (meetings.size >= 4) return no("You've got other meetings to finish first.");
    if (C.fullMap?.launcherContext?.() || C.fullMap?.picking?.()) return no("Call back when you're free.");
    const a = person(id,name);
    try { return book(id,name,come,player,a); }
    finally { if (a?.exit && !meetings.has(id)) a.exit(a.ped); }
  }
  // ---------------------------------------------------------------- A SPOT ON THE MAP
  // whom he has come to see: you, or a guest of your room
  const you = m => m.by == null ? C.player : C.netRemoteActor?.(m.by);
  const lots = () => { const A = C.city?.arena; return A ? (A.lots || []).concat(A.annex?.lots || []) : []; };
  const title = l => { const b = l.building; return b && !l.demolished ? b.motelOf ? b.motelOf.name : b.shop?.name || (b.shop || b.door) && b.name || "" : ""; };
  const town = (x,z) => C.folks?.place?.(x,z) || C.frontier?.air?.name?.(x,z) || "";
  function name(x,z) {
    let best = "", bd = 30;
    for (const l of lots()) {
      if (!l || Math.abs(l.cx-x) > 60 || Math.abs(l.cz-z) > 60) continue;
      const w = (l.building?.w || l.w || 12)/2, d = (l.building?.d || l.d || 12)/2, q = Math.hypot(Math.max(0,Math.abs(l.cx-x)-w), Math.max(0,Math.abs(l.cz-z)-d));
      if (q < bd && q < 16) { const n = title(l); if (n) { best = n; bd = q; } }
    }
    const t = town(x,z);
    return best && t && best.indexOf(t) < 0 ? best + ", " + t : best || t || wild(x,z);
  }
  // out of town: "900 m north of Juniper"
  const lonely = (x,z) => !town(x,z);
  function wild(x,z) {
    let b = null, bd = 9000; for (const t of C.frontier?.towns || []) { const d = Math.hypot(t.x-x,t.z-z); if (d < bd) { bd = d; b = t; } } if (!b) return "";
    const a = Math.round(Math.atan2(x-b.x,-(z-b.z))/(Math.PI/4)); return (bd < 950 ? Math.max(1,Math.round(bd/100))*100 + " m " : (bd/1000).toFixed(bd < 9500 ? 1 : 0).replace(/\.0$/,"") + " km ") + ["north","northeast","east","southeast","south","southwest","west","northwest"][(a+8)%8] + " of " + b.name;
  }
  // in the open: at the door of what stands there, not inside its walls
  function open(x,z) {
    for (const l of lots()) {
      const b = l?.building; if (!b || l.demolished || Math.abs(l.cx-x) > (b.w || l.w || 12)/2+0.6 || Math.abs(l.cz-z) > (b.d || l.d || 12)/2+0.6) continue;
      let w = null; try { w = C.cityErrand?.wayIn?.(l); } catch (e) {}
      if (w?.out) return {x:w.out.x, z:w.out.z}; if (b.door?.x != null) return {x:b.door.x, z:b.door.z};
    }
    return {x,z};
  }
  const bare = s => String(s || "").toLowerCase().replace(/[^a-z0-9 ]/g,"").replace(/^the /,"").trim();
  // "at the Blue Anchor", "in Salt Flats", "at my house"
  function named(text) {
    const q = /\b(?:at|in|by|near|outside|behind|to)\s+(?:the\s+|my\s+)?([a-z][a-z0-9'& .-]{2,40})/i.exec(String(text)), t = bare(q?.[1]), P = C.player?.pos; if (!t || !valid(P)) return null;
    let best = null, bd = 1e9; const hit = n => { n = bare(n); return n.length > 3 && (t === n || t.startsWith(n + " ") || n.startsWith(t) && t.length > 4); };
    for (const l of lots()) { if (!l || !hit(title(l))) continue; const d = distance(P,{x:l.cx,z:l.cz}); if (d < bd) { bd = d; best = {...open(l.cx,l.cz), name:title(l)}; } }
    if (best) return best; const F = C.frontier; if (F?.places) F.places.forEach((p,i) => { const o = F.towns?.[i], c = o?.centre || o?.center || o, x = c?.x ?? c?.cx ?? p[1], z = c?.z ?? c?.cz ?? p[2]; if (!best && (hit(p[0]) || hit(o?.name)) && Number.isFinite(x) && Number.isFinite(z)) best = {x,z,name:o?.name || p[0]}; });
    return best;
  }
  // THE MAP, as the nuclear order puts it up: tap the spot, "Meet here". It begins where you stand
  function board(who,done,cancel) {
    const P = C.player?.pos, map = C.fullMap; if (!map?.pick || !valid(P) || C.player.dead) return no("Not now.");
    const ok = map.pick({title:"Meet " + who, confirm:"Meet here", ask:"Choose the spot", tone:"person", rings:[{r:14,kind:"core"}], at:{x:P.x,z:P.z},
      labelAt:(x,z) => { const n = name(x,z); return distance(P,{x,z}) < 12 ? "Here" + (n ? ", " + n : "") : n; },
      validateAt:(x,z) => C.player.dead ? "Not now." : C.cityWaterAt?.(x,z) ? "That's in the water." : "",
      onPick:(x,z) => done({...open(x,z), name:name(x,z)}), onCancel:cancel});
    return ok ? yes("") : no("Not now.");
  }
  /* WHO IS ASKED: a friend who plays and everybody in the room get it written; your own people are told; anybody else answers */
  function pick(id,who,o={}) {
    const M = C.messages, G = C.gangChat, man = G?.man?.(id), up = C.phoneIsOpen?.();
    // the phone was in your hand: it is again
    const back = () => { if (up && !C.player.dead) C.phoneOpen(...(id === "gang" ? ["chat"] : o.via === "text" ? ["thread",id] : [])); };
    return board(who, spot => {
      const at = {x:spot.x,z:spot.z,n:spot.name};
      if (id === "gang") { G?.meet(spot); mark(spot); }
      else if (/^(?:u:|all$)/.test(id)) { M?.send(id,"Meet me here.",{at}); mark(spot); }
      else if (o.via === "text") M?.send(id,"Meet me here.",{at});
      else {
        let r; if (man) { const l = G.meet(spot,man); if (l) mark(spot); r = l ? {ok:true,line:l} : {ok:false,why:"Not now, boss."}; } else r = ask(id,who,spot);
        if (o.say) o.say(r); else C.phoneApps?.meetSaid?.(id,who,r);
      }
      back();
    }, back);
  }
  function mark(spot) { if (distance(C.player.pos,spot) > 20 && !C.fullMap?.picking?.()) C.fullMap?.setWaypoint?.(spot.x,spot.z,spot.name || "Meeting",{exact:true}); }
  const say = (a,L,d) => (a && C.talk?.by?.(a,L,d || {})) || L[0].replace(/\{(\w+)\}/g,(q,k) => d?.[k] ?? "");
  // DOES HE COME? What he thinks of you, what he is doing, how far it is
  function ask(id,who,spot) {
    const K = C.folks, town = /^[rp]:/.test(id), a = town ? K?.of(id) : null, old = meetings.get(id), from = C.player.pos;
    if (old?.there && distance(old.spot,spot) < 12) return yes("Yeah, I'm on my way.");
    if (meetings.size >= 4 && !old) return no("You've got other meetings to finish first.");
    const n = spot.name || "There"; let hours = 0, line = "";
    if (a) {
      if (!K.alive(id)) return no(""); if (a.kid) return no("I'm not allowed.");
      const v = K.feels(id), w = K.now(id), far = distance(from,spot) > 60;
      if (v < -0.15) return no(say(a,["No.","Why would I do that?","With you? No."]));
      if (w.what === "jail") return no("I'm kind of stuck here for a while."); if (w.what === "bed" || !K.awake(id)) return no("It's way too late. How about tomorrow?");
      // (a stranger comes to a town, in the light. Not to an empty field at night)
      const h = C.citySunHour?.() ?? 12, alone = lonely(spot.x,spot.z) || h < 5.5 || h > 21.5;
      if (v < 0.12 && (alone || C.folks.mix && K.mix(a.s | 0, 45 + (C.dayCount?.() | 0)) > 0.62)) return no(say(a,alone && far ? ["All the way out there? I barely know you.","I barely know you. Let's meet somewhere with people around."] : ["I don't really know you well enough for that.","Not today.","Another day."]));
      if (w.what === "work" && w.till != null) { hours = (w.till - h + 24) % 24 + 0.2; line = say(a,["I'm at work till {t}. I can meet you at {n} after that.","I get off at {t}. Meet you at {n}?"],{t:clock(w.till),n}); }
    } else {
      const q = person(id,who); if (!q) return no("I can't meet right now."); if (q.refusal) return no(q.refusal); q.exit?.(q.ped);
      if (q.host || q.ped && fixed(q.ped)) return {ok:false,pending:true,why:"I can't leave. Can you come to me?",choices:[{id:"visit",label:"I'll come to you",run:()=>visit(id,who,false)},{id:"later",label:"Another time",run:()=>yes("All right.")}]};
      if (!q.ped || blocked(q.ped)) return no("I can't right now.");
    }
    const r = there(id,who,spot,hours); if (!r.ok) return r; if (!hours) mark(spot);
    const p = town ? K.ped(id) : meetings.get(id)?.ped, d = p ? distance(here(p),spot) : 600;
    return yes(line || say(a, d > 1500 ? ["{n}? That's pretty far, but okay. I'm leaving now.","It'll take me a while to get to {n}. Wait for me."] : ["Okay, {n}. I'm on my way.","{n}? Sure. Give me a few minutes.","Okay, I'm on my way."],{n}));
  }
  const clock = h => C.clock?.textAt ? C.clock.textAt(((h % 24) + 24) % 24) : Math.floor(h) + ":" + ("0" + Math.floor(h % 1 * 60)).slice(-2);
  // IT IS AGREED. He sets out when he can, and is there after the time the way takes; then he waits
  function there(id,who,spot,hours,by) {
    const net = C.net, old = meetings.get(key(id,by)); if (old) release(old);
    if (by == null && meetings.size >= 4) return no("Not today.");
    const T = /^[rp]:/.test(id), K = C.folks, body = T ? K?.ped(id) : net?.guest?.() ? null : person(id,who)?.ped, a = T ? K?.of(id) : null;
    const w = body ? here(body) : a && (K.now(id).what === "work" ? a.work : a.home), way = valid(w) ? distance(w,spot) : 500, me = you({by})?.pos;
    const m = {key:key(id,by), id, name:who, by, world:g.cityWorld, arena:C.city?.arena, ped:null, body:T ? null : body, spot:{x:spot.x,z:spot.z}, where:spot.name || "", come:false, there:true,
      from:worldHour()+Math.max(0,hours || 0), eta:way < 60 ? way/1.4 : 20+way/13, stay:300+(me ? distance(me,spot)/6 : 0), left:1e9, wait:0};
    if (net?.guest?.()) { m.far = true; net.sendEv({e:"meetat",to:net.hostId,k:"go",who:id,n:who,x:Math.round(spot.x*10)/10,z:Math.round(spot.z*10)/10,w:m.where,h:Math.max(0,hours || 0)}); }
    meetings.set(m.key,m); return yes("");
  }
  const key = (id,by) => by == null ? id : by + "|" + id;
  // back to whoever asked
  function write(m,text,at,end) {      // (end: 1 he has met you, 2 he waited for nothing)
    if (m.by != null) { C.net?.sendEv?.({e:"meetat",to:m.by,k:"say",who:m.id,x:text,at:at || null,end}); return; }
    C.messages?.in({id:m.id,name:m.name,text,at});
  }
  function cancel(id) { const m = meetings.get(id); if (!m) return; if (m.far) C.net?.sendEv?.({e:"meetat",to:C.net.hostId,k:"off",who:id}); release(m); }
  const LATE = ["I waited for you and you never showed up.","I'm going home. You could've at least texted me.","I stood there for ages like an idiot. Where were you?"];
  function wait(m,dt) {
    const K = C.folks, T = /^[rp]:/.test(m.id), a = T ? K?.of(m.id) : null, me = you(m);
    if (T && (!a || !K.alive(m.id)) || m.by != null && !C.net?.players?.has(m.by)) { release(m); return; }
    if (m.far || !me?.pos || worldHour() < m.from) return;                                                     // (the host's to do; or he is not free yet)
    const d = distance(me.pos,m.spot);
    // he sets out on his own feet where one can see him, and gets there by the road when nobody does
    if ((m.eta -= dt) > 0) { const p = T ? K.ped(m.id) : m.body; if (p && !m.ped && !blocked(p) && !fixed(p) && distance(p.pos,m.spot) < 260 && distance(p.pos,me.pos) < 90) { m.ped = p; m.mine = false; } return; }
    if ((m.stay -= dt) < 0) { if (!m.ped || distance(me.pos,m.ped.pos) > 30) { if (T && m.by == null) K.shift(m.id,-0.14); write(m,C.talk?.line ? C.talk.line(LATE,{},m.id) : LATE[0],null,2); } release(m); return; }
    if (!m.told && (m.ped ? distance(m.ped.pos,m.spot) < 4 : d > 150)) { m.told = true; if (d > 25) write(m,m.where ? C.talk.line(["I am at "+m.where+".","I'm here. "+m.where+"."],{},m.id) : "I'm here.",{x:Math.round(m.spot.x),z:Math.round(m.spot.z),n:m.where}); }
    if (m.ped || d > 150 || (m.wait-=dt) > 0) return;
    m.wait = 1.5; const p = T ? K.ped(m.id) : m.body, kit = C.gangMansion?.kit;
    if (p && p.pos && !p.dead) {
      if (blocked(p)) return;
      if (distance(p.pos,m.spot) > 120 && kit?.hidden?.(p)) { const q = round(m.spot,me.pos,kit); if (!q) return; kit.put(p,q.x,q.z,0); }
      else if (distance(p.pos,m.spot) > 260) return;
      m.ped = p; if (!fixed(p) || p.staffPost) m.mine = !!p.staffPost;
    } else if (T) { m.ped = embody(a,m.spot,14,me.pos); if (m.ped) { m.mine = true; m.exit = home(a.key); } }
  }
  function round(spot,from,kit) {
    for (let k = 0; k < 28; k++) { const t = k*2.4, r = 28+(k%5)*14, o = {x:spot.x+Math.sin(t)*r, z:spot.z+Math.cos(t)*r}, p = k < 16 ? kit.kerb(o) : kit.clear(o.x,o.z,0.8) ? o : null; if (p && distance(p,spot) > 12 && distance(p,spot) < 170 && distance(p,from) > 30 && kit.unseen(p.x,p.z)) return p; }
    return null;
  }
  // a guest's friend is sent for on the host's machine, and what he says goes back to the guest
  C.net?.onEv?.("meetat", e => {
    const net = C.net; if (e.to != null && e.to !== net.id || e.id === net.id) return; const id = String(e.who || "");
    if (e.k === "say") { const m = meetings.get(id); if (!m || !m.far) return; if (e.x && typeof e.x === "string") C.messages?.in({id:m.id,name:m.name,text:e.x.slice(0,160),at:valid(e.at) ? e.at : undefined}); if (e.end) { C.folks?.shift(m.id,e.end === 1 ? 0.22 : -0.14); release(m); } return; }
    if (net.guest?.() || !/^[rp]:|^met:/.test(id)) return; if (e.k === "off") { const m = meetings.get(key(id,e.id)); if (m) release(m); return; }
    if (e.k === "go" && Number.isFinite(e.x) && Number.isFinite(e.z) && [...meetings.values()].filter(m => m.by === e.id).length < 4) there(id,String(e.n || "").slice(0,48),{x:e.x,z:e.z,name:String(e.w || "").slice(0,60)},Math.min(24,+e.h || 0),e.id);
  });
  function book(id,name,come,player,a) {
    if (come && a?.body && !a.host && !C.player.driving && !C.net?.guest?.() && !C.cityWaterAt?.(player.x,player.z)) {
      a.ped = a.body(player);
      if (a.ped) a.exit = home(a.key);
    }
    const p = a?.ped;
    if (a?.refusal) return no(a.refusal);
    if (!a || (p ? blocked(p) || !valid(here(p)) : !valid(a.address))) return no("I can't meet right now.");
    if (p && Array.from(meetings.values()).some(m=>m.ped===p)) return no("We already have plans.");
    const host = p ? here(p) : a.address;
    const d = distance(player, host);
    if (p && d<2.8 && Math.abs(player.y-p.pos.y)<2) return yes("I'm right here.");
    if (come && (a.host || !p || d>240 || fixed(p) && !a.body || !C.cityErrand ||
        C.player.driving || Math.abs(player.y-p.pos.y)>3 || C.cityWaterAt?.(player.x,player.z) || C.net?.guest?.())) {
      return {ok:false,pending:true,why:"I can't leave. Can you come to me?",choices:[
        {id:"visit",label:"I'll come to you",run:()=>visit(id,name,false)},
        {id:"later",label:"Another time",run:()=>yes("All right.")}
      ]};
    }
    const dest = come ? player : host, spot = {x:dest.x,z:dest.z};
    const m = {id, name:a.name || name, world:g.cityWorld, arena:C.city?.arena, ped:p, spot, come,
      left:come ? 45+d*1.6 : 300+Math.min(600,d/5), post:a.post, exit:a.exit, mine:!!a.body && !!p};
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
    if (g.state==="paused") return;
    if (STAY.length) stay(dt);
    if (!meetings.size) return;
    for (const m of meetings.values()) {
      if (g.state!=="playing" || g.mode!=="city" || m.world!==g.cityWorld || m.arena!==C.city?.arena ||
          C.player.dead && !m.there || (m.left-=dt)<=0) { release(m); continue; }
      if (m.there) { wait(m,dt); if (!meetings.has(m.key) || m.far) continue; }
      const me = you(m)?.pos; if (!me) continue; const d = distance(me,m.spot);
      if (m.there && !m.ped) continue;
      if (!m.ped && m.id==="gun:fitch") m.ped=C.frontier?.gunrun?.state?.fitch;
      if (!m.ped && d < 90 && /^[rp]:/.test(m.id)) m.ped=C.folks?.ped(m.id);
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
        C.citySay?.(p, m.come?"Hey, I'm here.":"You made it.", "#fff", 2);
        m.met = true;
        if (m.there && m.by==null) C.folks?.shift(m.id,0.22); if (m.by!=null) write(m,"",null,1);
        release(m);
        if (!fixed(p)) { p.pause = 8; p.state = "idle"; }
        if (/^[rp]:/.test(m.id)) p.nameKnown = true;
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
  C.phoneMeet = {visit, pick, board, ask, there, named, name, cancel, active:id=>meetings.has(id), all:()=>[...meetings.values()]};
})(window.CBZ);
