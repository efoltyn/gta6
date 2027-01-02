/* ============================================================
   city/president_staff.js — THE PRESIDENT'S PEOPLE.

   OWNER (2026-10-01): "interaction is dumb. This whole hire and fire thing."

   What it was: a line of job-seekers queued in the Oval Office, each said a
   slogan, E hired him, "Send away" brought the same job back 45 s later with
   a new name. Firing was an order to the Chief of Staff about whoever you
   pointed at. Hiring cost nothing, firing changed nothing, and the Treasury
   Secretary (no body) could not be fired at all. All of that is deleted.

   HOW A PRESIDENCY WORKS NOW:
     • THE OFFICE COMES STAFFED. Day one: the full Secret Service detail
       (protection.js PRES_BASE; the service replaces a fallen agent on its
       own), a driver at the state car, the press secretary at her desk, and
       the cabinet presidency.js minted.
     • DISMISS IS ON THE PERSON. Q on the General / Director / Commissioner
       at the Situation Room table, on the press secretary, on the Chief of
       Staff: Order, "Fire". Two lines over heads ("You're done, Brandt." /
       "You're making a big mistake, sir.") and he walks. Anyone not in the room
       (the Treasury Secretary has no body): the phone's Calls contact, from
       the pocket or from the desk phone's Dial, "I need your resignation".
     • IT COSTS SOMETHING, BY WHO IT IS:
         every post  a NEWS ONE story ("<title> <name> resigns" / "fired"),
                     an approval and scandal hit, and the person stays in the
                     world: a critic on Holler, a leak, or an enemy.
         General     readiness drops for days. Low loyalty or a dictatorship
                     and he plots: dissent.js's army climbs and HE is the
                     junta's man if the coup lands (civilwar.coup plotter).
                     A loyal man leaving calms the army (dissent.relieved).
         Director    the Bureau's running investigation stops.
         Press Sec   a story, and a leak if she knew too much.
     • A CHAIR IS FILLED BY A CHOICE, NOT A QUEUE. The Chief of Staff (or the
       phone, when you are out) has two names: "Two names for General.
       Okafor is loyal. Reyes is good." E takes the first, Q the second.
         loyal       loyalty 85 that never sinks under 50: fewer refusals
                     (statecraft's band leans his way), no coup risk, but
                     weaker results.
         good        better results (readiness, revenue, raids, the street),
                     but loyalty 55 and a grudge that grows every day.
       In a republic the Senate confirms cabinet picks (city/politics.js
       confirm(): the parties' loyalty and the pick's ideology decide it);
       a crony or an extremist can be voted down and it is on the news. The
       two names differ by ideology where it matters ("Okafor is loyal, a
       nationalist."), and an appointment moves every group by who he is.
     • EVERY CONSEQUENCE IS AN ACT (city/politics.js): a dismissal is
       act("fire"), a pick is act("appoint"); loyalty is written only
       through politics.personLoyalty. This file keeps no approval math.
     • AN EMPTY CHAIR HURTS until it is filled: no General = readiness bleeds
       and martial law has nobody to give it to; no Director = no raids; no
       Commissioner = the street sours; no Treasury = the books leak; no
       Chief = nobody screens, folders do not get made; no press secretary =
       scandals go unanswered.
     • THE CHIEF'S STYLE decides what reaches your desk (president_office.js
       offer()): a loyal Chief screens (two folders at most, no calls from a
       sour officer); a good one lets everything through and tells you who
       is unhappy.
     • REFUSALS ARE REMEMBERED. Every "no" to an officer (Situation Room,
       desk phone, a folder sent back) is a "decision" on the presidency bus;
       his loyalty drops, and the General's loyalty feeds the army ladder.
     • THE PRESS SECRETARY IS NOT A BUTTON. When the scandal climbs she goes
       to the cameras by herself, once a day. Each briefing spends her
       credibility; after repeated scandals they barely move it.

     • THE VICE PRESIDENT IS A PERSON (owner, 2026-12-21: "I want to see vice
       president"). His record is presidency.js's, beside the General's; his
       body, his day and his ambition are here (§THE VICE PRESIDENT). He was
       elected with you: he can refuse to resign.

   PUBLIC: CBZ.presidentStaff = { vacant, person, dismiss, nominee, pick,
     appoint, obedience, edge, armyLean, plotter, chiefStyle, chiefWarning,
     wire, bodyOf, lend, wentOut, nudge, truth, vpTask, vpOpinion, vpPlan,
     mint, audit } + _daily / _tick / _state (tests).
   Bus (CBZ.presidency.emit): "dismissal" {role, name, office, how, headline,
     sub, breaking}, "appointment" {role, name, headline}, "former" {kind,
     name, office, text, headline?}.
   Saved: CBZ.presidency.staff() (inside the presidency's own save).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.presidentStaff) return;
  const g = CBZ.game || (CBZ.game = {});

  const NEAR_R = 30;            // m from the desk: the office's people are posted while you are this close
  const BRIEF_AT = 25;          // scandal at which the press secretary goes to the cameras
  const RING_AGAIN = 120;       // s before a missed nomination call rings again

  // THE POSTS are the presidency's own (presidency.js CABINET_ROLES), read
  // live, plus the press secretary this file keeps
  const ORDER = ["chief", "vp", "general", "bureau", "police", "treasury", "cia", "ss", "interior"];
  // (an empty Vice President's chair is still a chair: cabinet() names nobody
  // in it, the record says it exists)
  function cabinetRoles() { const c = cab(); return ORDER.filter(function (k) { return !!c[k] || (k === "vp" && !!rec("vp")); }); }
  function posts() { return cabinetRoles().concat(["press"]); }
  const TITLE = { chief: "Chief of Staff", general: "General", bureau: "Bureau Director", police: "Police Commissioner", treasury: "Treasury Secretary", cia: "CIA Director", ss: "Secret Service Director", interior: "Interior Minister", press: "Press Secretary", vp: "Vice President" };
  const FOR = { vp: "Vice President", chief: "Chief of Staff", general: "General", bureau: "the Bureau", police: "Commissioner", treasury: "Treasury", cia: "the Agency", ss: "the Service", interior: "Interior", press: "Press Secretary" };
  const JOB = {
    chief: { job: "chief of staff", archetype: "professional" },
    press: { job: "press secretary", archetype: "professional" },
    vp: { job: "vice president", archetype: "professional" },
  };
  const NEEDS_SENATE = { vp: 1, general: 1, bureau: 1, police: 1, treasury: 1, cia: 1, ss: 1, interior: 1 };
  function Pol() { return CBZ.politics || null; }

  let CLOCK = 0;
  const OUT = [];               // the dismissed, finishing their line: { ped, t } (t < 0: still talking)
  const W = { chief: null, press: null, vp: null, ringAt: -1e9, greeted: null };

  // ---- seams --------------------------------------------------------------
  function Pz() { return CBZ.presidency || null; }
  function seat() { const p = Pz(); if (!p || typeof p.seat !== "function") return null; try { return p.seat(); } catch (e) { return null; } }
  function S() { const p = Pz(); return p && p.staff ? p.staff() : (g._presStaffStub || (g._presStaffStub = {})); }
  function day() { try { return CBZ.worldDay ? (CBZ.worldDay() | 0) : 0; } catch (e) { return 0; } }
  function playing() { return g.mode === "city" && g.state === "playing"; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function surname(n) { const a = String(n || "").trim().split(/\s+/); return a[a.length - 1] || String(n || ""); }
  function hash(s) { s = String(s); let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function h01(s) { return (hash(s) % 10007) / 10007; }
  function emit(evt, payload) { const p = Pz(); if (p && p.emit) { try { p.emit(evt, payload); } catch (e) {} } }
  function politics() { const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null; return (w && w.politics) || g.cityPolitics || null; }
  function shock(n) { const Po = Pol(); if (Po && Po.event) { try { Po.event("staff", { all: n }); } catch (e) {} } }
  function act(kind, o) { const Po = Pol(); if (Po && Po.act) { try { return Po.act(kind, o); } catch (e) {} } return null; }
  function scandal(n) { const pol = politics(); if (pol) pol.scandal = clamp((+pol.scandal || 0) + n, 0, 100); }
  // THE ONE POLITICAL MODEL (city/politics.js) hears every act you answer and
  // prices it; true when it took it. Without it, the presidency's numbers.
  function polAct(kind, t) {
    const PM = CBZ.politics;
    if (!PM || typeof PM.act !== "function") return false;
    try { PM.act(kind, { target: t || null, by: "president", ideology: (t && t.ideology) || null, institution: null }); return true; } catch (e) { return false; }
  }
  function military() { const h = seat(), Wp = CBZ.polwar; try { return h && Wp && Wp.militaryOf ? Wp.militaryOf(h.id) : null; } catch (e) { return null; } }
  // a nudge never lifts a weak army up to the floor, it only stops a fall there
  function readiness(d, floor) {
    const m = military();
    if (!d || !m || !isFinite(m.readiness)) return;
    const f = floor == null ? 0.05 : floor;
    m.readiness = d < 0 ? Math.max(Math.min(m.readiness, f), m.readiness + d) : Math.min(1, m.readiness + d);
  }
  function authoritarian() { const h = seat(); return !!(h && h.rec && /dictator|fascis|junta|monarch|communis/.test(String(h.rec.govType || ""))); }
  function say(p, line, secs) { if (CBZ.citySay && p && p.group && !p.dead) { try { CBZ.citySay(p, line, "#e8e2cf", secs || 2.6); } catch (e) {} } }
  function cab() { const p = Pz(); try { return p && p.cabinet ? p.cabinet() || {} : {}; } catch (e) { return {}; } }
  // the live cabinet record (loyalty, trait, refused live there; presidency.js saves it)
  function rec(role) {
    if (role === "press") return S().press || null;
    const p = Pz();
    if (p && p.cabinetRecord) { try { return p.cabinetRecord(role); } catch (e) { return null; } }
    return null;
  }

  // ---- who sits where ---------------------------------------------------------
  function vacant(role) {
    if (role === "press") return !S().press;
    const c = cab()[role];
    return !c || !!c.dead;
  }
  function person(role) {
    if (role === "press") { const p = S().press; return p ? { name: p.name, gender: p.gender || "f", display: p.name, sid: p.sid || null } : null; }
    const c = cab()[role];
    return c && !c.dead ? { name: c.name, gender: c.gender, display: c.display || c.name, sid: c.sid } : null;
  }
  function loyaltyOf(role) { const r = rec(role); return r && isFinite(r.loyalty) ? +r.loyalty : 60; }
  function traitOf(role) { const r = rec(role); return r ? r.trait || null : null; }

  // ---- names: real ledger people ----------------------------------------------
  const FALLBACK_F = ["Ruth", "Elena", "Irene", "Nadia", "Clara", "Vera", "Miriam", "Helen"];
  const FALLBACK_M = ["Marcus", "Victor", "Daniel", "Tomas", "Adrian", "Simon", "Leon", "Oscar"];
  const FALLBACK_L = ["Okafor", "Reyes", "Lindqvist", "Moreau", "Castell", "Whitlock", "Serrano", "Adair", "Kovac", "Ashford", "Maddox", "Novak"];
  function mint(key, gender, job) {
    let rng = null;
    if (CBZ.seedStream) { try { rng = CBZ.seedStream("presstaff:" + key); } catch (e) { rng = null; } }
    if (!rng) { let x = hash(key) || 7; rng = function () { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }
    if (!gender) gender = rng() < 0.62 ? "m" : "f";
    let name = null;
    if (CBZ.cityMintName) { try { name = CBZ.cityMintName(rng, gender); } catch (e) { name = null; } }
    if (!name) name = (gender === "f" ? FALLBACK_F : FALLBACK_M)[(rng() * 8) | 0] + " " + FALLBACK_L[(rng() * FALLBACK_L.length) | 0];
    const obj = { _parked: true, nameKnown: true, kind: "civilian", archetype: "professional", name: name, gender: gender, job: job || "civil servant", wealth: 0.7, aggr: 0.2, cash: 300, armed: false };
    if (CBZ.cityPedStash) { try { CBZ.cityPedStash(obj); } catch (e) {} }
    return { name: name, gender: gender, sid: obj._sid || null };
  }

  // ---- DAY ONE: the office is staffed ------------------------------------------
  function ensureStaffed() {
    const s = S();
    if (s.staffed) return;
    s.staffed = true;
    if (!s.press) { const m = mint("press:" + (seat() ? seat().id : "x"), "f", "press secretary"); s.press = { name: m.name, gender: "f", sid: m.sid, day: day(), loyalty: 70, cred: 1, briefs: 0 }; }
    if (!s.driver) { const m = mint("driver:" + (seat() ? seat().id : "x"), "m", "chauffeur"); s.driver = { name: m.name, gender: "m", sid: m.sid }; }
    s.former = s.former || [];
    // the old job-line save fields mean nothing now
    delete s.agents; delete s.nextFor;
  }

  // ================================================================
  //  DISMISS
  // ================================================================
  const PLAYER_LINES = ["You're done, ", "Clear your desk, "];
  function replyLine(role, loyalty, how) {
    if (loyalty < 35) return role === "general" ? "You're making a big mistake, sir." : "You're making a big mistake.";
    if (loyalty < 55) return "Fine. I'll pack my things.";
    return how === "phone" ? "Yes, sir. You'll have my letter today." : "It was an honor, sir.";
  }
  function dismiss(role, opts) {
    opts = opts || {};
    const h = seat();
    if (!h) return { ok: false, why: "You're not in charge of the country." };
    if (posts().indexOf(role) < 0) return { ok: false, why: "" };
    ensureStaffed();
    const who = person(role);
    if (!who) return { ok: false, why: "Nobody has that job right now." };
    const s = S(), r = rec(role) || {};
    const loyalty = isFinite(r.loyalty) ? +r.loyalty : 60;
    // THE VICE PRESIDENT WAS ELECTED. He goes for a President he still
    // believes in, or one he is afraid of; anybody else hears no.
    if (role === "vp" && !authoritarian()) {
      const M = CBZ.presidentMeet, afraid = M && M._fear ? (+M._fear("vp") || 0) >= 34 : false;
      if (loyalty < 62 && !afraid) {
        const PoV = Pol();
        if (PoV && PoV.personLoyalty) PoV.personLoyalty(r, -14);
        if (s.vpNo !== day()) { s.vpNo = day(); scandal(2); emit("act", { verb: "defy", headline: "Vice President " + who.name + " refuses to resign", sub: "The President asked for the letter", news: true, breaking: true, reactions: [] }); }
        return { ok: false, why: loyalty < 35 ? "No. I was elected, and you can't fire me." : "I'm sorry, sir, but no. People elected me too." };
      }
    }
    const trait = r.trait || null;
    const via = opts.via || "phone";
    // RESIGNS or FIRED: a man who still likes you goes quietly
    const how = loyalty >= 55 ? "resigns" : "fired";
    const line = replyLine(role, loyalty, via);
    const out = { ok: true, line: line, role: role, name: who.name, how: how };

    // the chair empties
    let body = null;
    if (role === "press") { s.press = null; body = W.press; W.press = null; }
    else {
      const p = Pz();
      if (p && p.vacateCabinet) { try { body = p.vacateCabinet(role, { keep: !!opts.ped }); } catch (e) { body = null; } }
      if (role === "chief") { body = W.chief; W.chief = null; }
      if (role === "vp") { body = W.vp; W.vp = null; vpReset(); }
    }
    // (opts.walkOut false: he is in the middle of a visit; the office walks
    // him out when his last line is said, a private man from this moment)
    if (body && typeof body === "object" && body.pos) {
      if (opts.walkOut === false) { body._presStaff = null; body._presOfficer = null; body._iopts = null; if (CBZ.brain && CBZ.brain.dismiss) { try { CBZ.brain.dismiss(body, {}); } catch (e) {} } }
      else letGo(body, role, via, who);
    }

    // THE PERSON STAYS IN THE WORLD
    const grudge = clamp(100 - loyalty + (trait === "able" ? 15 : 0) + (how === "fired" ? 10 : 0), 0, 100);
    const F = { role: role, office: TITLE[role], name: who.name, sid: who.sid || null, gender: who.gender || "m", day: day(), loyalty: loyalty,
      grudge: grudge, acts: 0, next: day() + 1, plotting: false, leak: false };
    s.former = s.former || [];
    s.former.push(F);
    if (s.former.length > 12) s.former.shift();

    // THE COST
    const sub = { general: "Army left without a commander", bureau: "Bureau investigation shut down", police: "Police left without a chief",
      treasury: "Treasury left without a Secretary", press: "White House left without a Press Secretary", chief: "White House left without a Chief of Staff",
      vp: "The country has no Vice President", cia: "CIA left without a Director", ss: "Secret Service left without a Director", interior: "The department has no one in charge" }[role];
    // THE PRICE IS THE ACT (city/politics.js): who he was decides who minds
    act("fire", { target: role === "press" ? { kind: "person", _desc: 1, name: who.name, title: TITLE.press, ideology: r.ideology || "dem", notable: 0.6 } : role,
      by: "self", how: how, sub: sub, name: who.name, title: TITLE[role] });
    if (role === "general") {
      readiness(-0.12);
      s.shake = s.shake || {};
      s.shake.general = day() + 3;                     // readiness keeps bleeding for three days
      const D = CBZ.dissent;
      if (loyalty < 35 || authoritarian()) {
        // HE TAKES OFFICERS WITH HIM
        F.plotting = true; F.grudge = Math.max(F.grudge, 70);
        if (D && D.plot) { try { D.plot({ name: who.name, sid: who.sid || null }); } catch (e) {} }
      } else if (D && D.relieved) { try { D.relieved(); } catch (e) {} }
    } else if (role === "bureau") {
      const p = Pz();
      if (p && p.bureauStop) { try { p.bureauStop(); } catch (e) {} }
    } else if (role === "press") {
      // she knew what was said in this building
      const pr = r;
      if ((pr.cred != null && pr.cred < 0.7) || (pr.briefs | 0) >= 3 || loyalty < 45) { F.leak = true; F.next = day() + 1; }
    }
    if (s.nominee && s.nominee.role === role) s.nominee = null;
    s.retry = s.retry || {};
    s.retry[role] = day();                             // the Chief has names by tomorrow at the latest
    W.ringAt = CLOCK + 18;                             // ...and usually within the minute

    emit("dismissal", { role: role, name: who.name, office: TITLE[role], how: how, loyalty: loyalty, sub: sub, breaking: role === "general", via: via });
    return out;
  }
  // HE WALKS OUT A PRIVATE MAN. CBZ.cityDismiss (city/brain_city.js) is the
  // one let-go for every city body: his post ends (the title over his head is
  // his name again), the office's pin and flags go, and the shared brain walks
  // him out of the room (the Oval's staff door by the aisle, the Situation
  // Room's door) instead of the old controlled walk with his rank still on.
  // Through the door and out of sight, he is taken out of the scene.
  function letGo(body, role, via, who) {
    const Zp = Pz(), O = Ofc();
    // out of the office by its door (president_office.js's route: round the
    // sofas, through the leaf, on into the outer office), else the room's own
    let to = null, path = null;
    const route = O && O.walkOut && O.exitRoute && inOfficeRoom(body) ? O.exitRoute(body.pos) : null;
    if (route && route.length) { to = route[route.length - 1]; path = route.slice(0, -1); }
    if (!to && Zp && Zp.roomDoor) { try { to = Zp.roomDoor(); } catch (e) { to = null; } }
    if (CBZ.cityDismiss) {
      // face to face the two lines are sayLines' (dismissFace): he stands for them
      CBZ.cityDismiss(body, { from: (CBZ.city && CBZ.city.playerActor) || CBZ.player, familiar: ["state", "detail"], to: to || null, path: path, line: null,
        nod: via === "face" ? 3.4 : 0.4, name: who && who.name, job: null, arrive: 0.9 });
      OUT.push({ ped: body, t: 0, to: to, max: to ? 30 : 20, walked: true });
    } else {
      // no street brain on this page: he says his line where he stands, then
      // the leave layer walks him out
      body._iopts = null; body._presStaff = null; body._presOfficer = null;
      if (CBZ.brain && CBZ.brain.dismiss) CBZ.brain.dismiss(body, {});
      OUT.push({ ped: body, t: via === "face" ? -3.6 : 0, to: null, max: 0, walked: false });
    }
  }
  function inOfficeRoom(p) {
    const r = office();
    if (!r || !p || !p.pos || Math.abs((p.pos.y || 0) - r.floorY) > 2.2) return false;
    const l = toLocal(r, p.pos.x, p.pos.z), A = r.approach;
    return l.z > -0.5 && l.z < A.depth + 0.5 && Math.abs(l.x) < A.span / 2 + 0.5;
  }
  // face to face: two lines over heads, then he walks
  function dismissFace(role, ped) {
    const who = person(role);
    if (!who) return null;
    const r = dismiss(role, { via: "face", ped: ped });
    if (!r.ok) {                       // the Vice President, who was elected too
      if (r.why && ped) { if (CBZ.sayLines) { try { CBZ.sayLines([{ by: CBZ.player, line: "I need your resignation.", aloud: true }, { by: ped, line: r.why }], null); } catch (e) {} } else say(ped, r.why, 3); }
      return r;
    }
    const mine = PLAYER_LINES[hash(role + who.name) % 2] + surname(who.name) + ".";
    if (CBZ.sayLines) { try { CBZ.sayLines([{ by: CBZ.player, line: mine, aloud: true }, { by: ped, line: r.line }], null); } catch (e) {} }
    else say(ped, r.line, 3);
    return r;
  }
  function wire(p, role) {
    if (!p || !CBZ.interactions || !CBZ.interactions.registerFor) return;
    CBZ.interactions.registerFor(p, { id: "pres-dismiss-" + role, prio: 6, wheel: true, campaignSafe: true, forceYes: true,
      label: role === "vp" ? "Ask to resign" : "Fire", harm: true, canShow: function () { return !!seat() && !p.dead && !vacant(role); },
      onSelect: function () { dismissFace(role, p); } });
  }

  // ================================================================
  //  TWO NAMES
  // ================================================================
  function speakerFor(role) {
    if (role !== "chief" && !vacant("chief")) { const c = person("chief"); return { name: c.name, role: "Chief of Staff", body: W.chief && !W.chief.dead ? W.chief : null }; }
    const vp = cab().vp;
    if (vp && vp.name && !vp.dead && role !== "vp") return { name: vp.display || vp.name, role: "Vice President", body: W.vp && !W.vp.dead ? W.vp : null };
    const pr = person("press");
    if (pr) return { name: pr.name, role: "Press Secretary", body: W.press && !W.press.dead ? W.press : null };
    return null;
  }
  function nominate(role) {
    const s = S();
    const n = (s.nominations = (s.nominations | 0) + 1);
    const gender = role === "press" ? "f" : null;
    const a = mint("nom:" + role + ":" + day() + ":" + n + ":a", gender, (JOB[role] && JOB[role].job) || TITLE[role].toLowerCase());
    let b = mint("nom:" + role + ":" + day() + ":" + n + ":b", gender, (JOB[role] && JOB[role].job) || TITLE[role].toLowerCase());
    if (surname(b.name) === surname(a.name)) b = mint("nom:" + role + ":" + day() + ":" + n + ":c", gender, TITLE[role].toLowerCase());
    // the loyal man is the President's flank, the good one the mainstream
    const Po = Pol();
    const ideo = Po && Po.nomineeIdeologies ? Po.nomineeIdeologies(role) : ["dem", "rep"];
    s.nominee = { role: role, day: day(), names: [Object.assign({ trait: "loyal", ideology: ideo[0] }, a), Object.assign({ trait: "able", ideology: ideo[1] }, b)] };
    W.greeted = null;
    return s.nominee;
  }
  // the ideology is said only where it matters (not for the mainstream)
  // (the Chief's own chair and the podium are not policy posts: no label)
  const IDEO_WORD = { com: "communist", soc: "socialist", lib: "libertarian", ana: "anarchist", nazi: "neo-Nazi", nat: "nationalist", fas: "fascist", mon: "monarchist" };
  function nomineeLine(nm) {
    const matters = nm.role !== "chief" && nm.role !== "press";
    const said = function (c, word) {
      const w = matters && IDEO_WORD[c.ideology];
      return w ? " is a " + word + " " + w + "." : " is " + word + ".";
    };
    return "Two names for " + FOR[nm.role] + ". " + surname(nm.names[0].name) + said(nm.names[0], "loyal") + " " + surname(nm.names[1].name) + said(nm.names[1], "good");
  }
  // THE SENATE IS CONGRESS (city/politics.js confirm): the parties' loyalty
  // and the pick's ideology. No Congress loaded, nobody votes.
  function senateSays(role, cand) {
    if (!NEEDS_SENATE[role] || authoritarian()) return true;
    const Po = Pol();
    return Po && Po.confirm ? !!Po.confirm(role, cand) : true;
  }
  function pick(i) {
    const s = S(), nm = s.nominee;
    if (!nm || !seat()) return { ok: false, why: "That's settled, sir." };
    s.nominee = null;
    return appoint(nm.role, nm.names[i ? 1 : 0]);
  }
  // somebody is put into an empty chair: one of the Chief's two names, or a
  // person you offered it to across the desk (city/president_meet.js)
  function appoint(role, c) {
    const s = S();
    if (!seat() || !c || !c.name) return { ok: false, why: "" };
    if (!vacant(role)) return { ok: false, why: "Somebody already has that job, sir." };
    if (s.nominee && s.nominee.role === role) s.nominee = null;
    if (!senateSays(role, c)) {
      s.retry = s.retry || {};
      s.retry[role] = day() + 1;
      scandal(2);
      emit("appointment", { role: role, name: c.name, ok: false, headline: "Senate rejects " + c.name + " for " + TITLE[role] });
      return { ok: true, line: "The Senate voted " + surname(c.name) + " down. I'll find somebody else, sir.", rejected: true };
    }
    const loyal = c.trait === "loyal";
    const who = { name: c.name, gender: c.gender, sid: c.sid, trait: c.trait, loyalty: loyal ? 85 : 55, ideology: c.ideology || null };
    if (role === "vp") vpReset();
    if (role === "press") s.press = { name: c.name, gender: "f", sid: c.sid, day: day(), trait: c.trait, loyalty: who.loyalty, cred: loyal ? 0.8 : 1.1, briefs: 0, ideology: c.ideology || null };
    else { const p = Pz(); if (p && p.fillCabinet) p.fillCabinet(role, who); }
    if (s.retry) delete s.retry[role];
    emit("appointment", { role: role, name: c.name, ok: true, trait: c.trait, ideology: c.ideology || null });
    // THE ACT: the country reads who he is ("President appoints fascist X as General")
    act("appoint", { target: role === "press" ? { kind: "person", _desc: 1, name: c.name, title: TITLE.press, ideology: c.ideology || "dem", notable: 0.6 } : role,
      by: "self", ideology: c.ideology || undefined, name: c.name, title: TITLE[role],
      sub: NEEDS_SENATE[role] && !authoritarian() ? "Confirmed by the Senate" : "" });
    return { ok: true, line: loyal ? "I'll tell " + surname(c.name) + "." : surname(c.name) + " it is.", role: role, name: c.name };
  }
  // the next empty chair gets names (one at a time)
  function needNames() {
    const s = S();
    if (s.nominee || !seat()) return;
    const retry = s.retry || {};
    // the Chief's own chair first: nobody else brings names reliably without him
    const order = posts();
    for (let i = 0; i < order.length; i++) {
      const role = order[i];
      if (!vacant(role)) continue;
      if (retry[role] != null && retry[role] > day()) continue;
      nominate(role);
      return;
    }
  }
  // out of the office the names come by phone (phone_apps.js's own ring)
  function ringNames() {
    const s = S(), nm = s.nominee, A = CBZ.phoneApps;
    if (!nm || !A || !A.ring || CLOCK < W.ringAt) return;
    const sp = speakerFor(nm.role);
    if (!sp) return;
    W.ringAt = CLOCK + RING_AGAIN;
    const tag = nm.role + ":" + nm.day + ":" + nm.names[0].name;
    A.ring({ key: "names:" + tag, id: "names:" + nm.role, name: sp.name, role: sp.role, line: nomineeLine(nm),
      choices: [
        { id: "a", label: surname(nm.names[0].name), run: function () { return S().nominee === nm ? pick(0) : { ok: false, why: "That's settled, sir." }; } },
        { id: "b", label: surname(nm.names[1].name), run: function () { return S().nominee === nm ? pick(1) : { ok: false, why: "That's settled, sir." }; } },
      ] });
  }

  // ================================================================
  //  WHAT LOYALTY AND TALENT DO
  // ================================================================
  // statecraft's legitimacy band leans toward an officer who wants to obey,
  // and toward a service that still believes in the President (politics.js)
  const ROLE_INST = { general: "army", police: "police", bureau: "fbi", cia: "cia", ss: "ss" };
  function obedience(role) {
    if (vacant(role)) return 0;
    const Po = Pol();
    const inst = Po && ROLE_INST[role] ? (Po.instLoyalty(ROLE_INST[role]) - 70) / 200 : 0;
    if (traitOf(role) === "loyal") return 0.12 + inst;
    return (loyaltyOf(role) < 35 ? -0.1 : 0) + inst;
  }
  // how much better (or worse) the post's results are
  function edge(role) { if (vacant(role)) return 0; const t = traitOf(role); return t === "able" ? 0.12 : t === "loyal" ? -0.08 : 0; }
  // the General's loyalty on dissent.js's army ladder (per day)
  function armyLean() {
    if (vacant("general")) return { add: 0, cap: null };
    if (traitOf("general") === "loyal") return { add: -3, cap: 79 };
    const l = loyaltyOf("general");
    return { add: l < 40 ? (40 - l) * 0.3 : 0, cap: null };
  }
  function plotter() {
    const f = S().former || [];
    for (let i = f.length - 1; i >= 0; i--) if (f[i].plotting) return { name: f[i].name, sid: f[i].sid };
    return null;
  }
  function chiefStyle() {
    if (vacant("chief")) return "none";
    const t = traitOf("chief");
    return t === "loyal" ? "screen" : t === "able" ? "open" : "normal";
  }
  // an open-door Chief tells you who is unhappy
  // what the Chief tells you: a good one leads with who on the staff is
  // unhappy; any Chief tells you how the country and its services stand
  // (city/politics.js chiefLine: "The Army's restless, sir.")
  function chiefWarning() {
    const st0 = chiefStyle();
    if (st0 === "none") return "";
    if (st0 === "open") {
      const c = cab();
      for (const role of cabinetRoles()) {
        if (role === "chief" || vacant(role)) continue;
        if (loyaltyOf(role) < 35) return (c[role].display || c[role].name) + " isn't happy, sir.";
      }
    }
    const Po = Pol();
    return Po && Po.chiefLine ? (Po.chiefLine() || "") : "";
  }

  // REFUSALS: every "no" to an officer (bus "decision") costs his loyalty
  function roleByName(name) {
    if (!name) return null;
    const c = cab();
    const L = cabinetRoles();
    for (let i = 0; i < L.length; i++) { const r = c[L[i]]; if (r && !r.dead && (r.name === name || r.display === name)) return L[i]; }
    const p = S().press;
    return p && p.name === name ? "press" : null;
  }
  function refused(role) {
    const r = rec(role);
    if (!r) return;
    r.refused = (r.refused | 0) + 1;
    const cost = r.trait === "able" ? 9 : r.trait === "loyal" ? 3 : 6;
    const floor = r.trait === "loyal" ? 50 : 0;
    const Po = Pol();
    if (Po && Po.personLoyalty) Po.personLoyalty(r, -cost, floor);
  }
  function onBus(evt, d) {
    if (evt !== "decision" || !d || d.choice !== "no") return;
    const role = roleByName(d.who);
    if (role) refused(role);
  }
  let hooked = false;
  function hook() {
    if (hooked) return;
    const p = Pz();
    if (!p || typeof p.on !== "function") return;
    hooked = true;
    try { p.on("*", function (payload, evt) { try { onBus(String(evt || ""), payload); } catch (e) {} }); } catch (e) {}
  }

  // ================================================================
  //  THE PRESS SECRETARY: consequences, not a button
  // ================================================================
  // `withYou`: the President stands at the podium beside her (he said
  // "Let's go" when she came to get him): it cuts deeper and moves approval
  function brief(withYou) {
    const s = S(), pol = politics(), pr = s.press;
    if (!pr || !pol || s.pressDay === day()) return false;
    const before = +pol.scandal || 0;
    if (before < (withYou ? 1 : BRIEF_AT)) return false;
    s.pressDay = day();
    const cred = clamp(pr.cred == null ? 1 : +pr.cred, 0.2, 1.2);
    const cut = Math.round((withYou ? 10 : 6) * cred * 10) / 10;
    if (withYou && !polAct("press-conference", W.press)) shock(cred < 0.5 ? -0.5 : 1);
    pol.scandal = Math.max(0, before - cut);
    pr.briefs = (pr.briefs | 0) + 1;
    pr.cred = clamp(cred * (before >= 40 ? 0.78 : 0.88), 0.2, 1.2);   // every bad week spends her
    if (W.press && !withYou) say(W.press, cred < 0.5 ? "They're not listening to me anymore." : "Don't worry, I'll handle them.", 2.4);
    emit("briefing", { name: pr.name, cut: cut, withPresident: !!withYou,
      headline: withYou ? "The President faces the press" : cred < 0.5 ? "Briefing goes badly for " + pr.name : "White House briefing: " + pr.name + " takes questions",
      sub: cred < 0.5 ? "Reporters aren't buying it" : "\"The President is focused on the country.\"" });
    return true;
  }

  // SHE COMES TO GET YOU. While you are in the office and the scandal is
  // high, she does not go to the cameras alone: she walks up and asks. Your
  // answer rides on her (campaign_ui.js: E the first, hold E the second).
  function pressAsk() {
    const s = S(), pol = politics(), p = W.press, UI = CBZ.campaignUI;
    if (!p || p.dead || !pol || !UI || !UI.say || s.pressDay === day() || s.pressAsked === day()) return false;
    if ((+pol.scandal || 0) < BRIEF_AT) return false;
    s.pressAsked = day();
    let pr = null;
    try {
      pr = UI.say(p.name, "The press is ready for you, sir.", [{ id: "go", label: "Brief" }, { id: "no", label: "Skip" }], { actor: p });
    } catch (e) { pr = null; }
    if (!pr || !pr.then) { brief(false); return true; }
    W.pressAsking = true;
    pr.then(function (c) {
      W.pressAsking = false;
      if (c === "go") { brief(true); say(p, "Keep it short, sir.", 2.4); }
      else if (c === "no") { if (!polAct("dodge-press", p)) scandal(1); say(p, "They're going to run the story either way, sir.", 2.4); }
      else brief(false);
    });
    return true;
  }

  // ================================================================
  //  THE PRESS CORPS (interior_programs.js posts them in the briefing room)
  //  A reporter shouts one question at you when you come near, read off the
  //  real state; "Answer" or "No comment" ride on him. E on a reporter asks
  //  for the question yourself.
  // ================================================================
  const PRESS = { lastAsk: -1e9, asked: {}, newsDay: -1, open: null };      // open: { rp, dialogue }, the question that stands on the screen now
  // nobody asks a man about the economy whom a crowd has by the arms
  function noPress() {
    const ST = CBZ.presStorm, V = CBZ.verbs;
    try { return !!((ST && ST.crowdOn && ST.crowdOn()) || (V && V.playerHeld && V.playerHeld())); } catch (e) { return false; }
  }
  /* A QUESTION IS TAKEN BACK when the crowd comes in or somebody has hold of
     him, when he is not the President any more, when the one who asked is dead
     or he has walked away from him. (On a phone the two answers are buttons and
     stay until one is pressed: they stood over his own doorstep while he was
     being put out of office; page, storm4.) Neither answer counts, and it was
     not asked: the reporter may try again when things are quiet. Only his own
     question: by now it may be somebody else's that stands there. */
  function tickQuestion() {
    const Q = PRESS.open, UI = CBZ.campaignUI, P = CBZ.player;
    if (!Q) return;
    const D = UI && UI.state ? UI.state().dialogue : null;
    if (!D || D !== Q.dialogue) { PRESS.open = null; return; }
    const rp = Q.rp, away = !rp.pos || !P || !P.pos || Math.hypot(rp.pos.x - P.pos.x, rp.pos.z - P.pos.z) > 9;
    if (!rp.dead && seat() && !away && !noPress()) return;
    PRESS.open = null; delete PRESS.asked[rp._sid || rp.name || "r"];
    if (UI.clearDialogue) { try { UI.clearDialogue(); } catch (e) {} }
  }
  function question() {
    const pol = politics(), h = seat(), WR = CBZ.warroom, D = CBZ.dissent;
    const PP = CBZ.presidentPublic;
    const C = PP && typeof PP.crisis === "function" ? (function () { try { return PP.crisis(); } catch (e) { return null; } })() : null;
    const ap = h && h.rec && h.rec.approval != null ? Math.round(+h.rec.approval) : 50;
    const sc = pol ? +pol.scandal || 0 : 0;
    let foe = null; try { foe = WR && WR.enemy ? WR.enemy() : null; } catch (e) { foe = null; }
    let st = 0; try { st = D && D.stage ? D.stage() : 0; } catch (e) { st = 0; }
    if (PP && PP.recentGateForce && PP.recentGateForce() === "fire") {
      return { topic: "the gate shooting", line: "Mr. President! Police opened fire on citizens outside your own gate. Do you have blood on your hands?" };
    }
    if (PP && PP.recentGateForce && PP.recentGateForce() === "gas") {
      return { topic: "the tear gas", line: "Mr. President! Why did you tear-gas unarmed protesters in front of the White House?" };
    }
    if (foe) return { topic: "the war", line: "Mr. President! How many more body bags before you end this war?" };
    if (C && C.pressQ) return { topic: C.title, line: C.pressQ };
    if (sc >= 30) return { topic: "the cover-up", line: "Sir! What did you know, and who are you protecting?" };
    if (ap < 35) return { topic: "his numbers", line: "You're at " + ap + " percent. Will you resign?" };
    if (st >= 1) return { topic: "the protests", line: "Mr. President! Ten thousand people are outside your gate. Are you scared to face them?" };
    if (h && h.rec && (h.rec.treasury || 0) < 20000) return { topic: "the money", line: "Sir! Where did the money go?" };
    return { topic: "the economy", line: "Mr. President! Families can't pay rent, what's your answer?" };
  }
  function askQuestion(rp) {
    const UI = CBZ.campaignUI;
    if (!rp || rp.dead || !UI || !UI.say || !seat() || noPress()) return false;
    const q = question();
    PRESS.lastAsk = CLOCK;
    PRESS.asked[rp._sid || rp.name || "r"] = day();
    let pr = null;
    try { pr = UI.say(rp.name || "Reporter", q.line, [{ id: "answer", label: "Answer" }, { id: "nc", label: "No comment" }], { actor: rp }); } catch (e) { pr = null; }
    if (!pr || !pr.then) return false;
    PRESS.open = { rp: rp, dialogue: UI.state ? UI.state().dialogue : null };
    pr.then(function (c) {
      if (c !== "answer" && c !== "nc") return;
      const h = seat(), pol = politics();
      const ap = h && h.rec && h.rec.approval != null ? +h.rec.approval : 50;
      const strong = ap >= 45 || (pol && (+pol.scandal || 0) < 20);
      const took = polAct(c === "answer" ? "answer-press" : "no-comment", rp);
      if (c === "answer") {
        if (!took) { scandal(strong ? -3 : -1); shock(strong ? 0.6 : -0.4); }
        say(rp, strong ? "Thank you, Mr. President." : "That's not an answer, sir.", 2.4);
      } else {
        if (!took) { scandal(2); shock(-0.3); }
        say(rp, "So that's a yes?", 2.2);
      }
      if (PRESS.newsDay !== day()) {
        PRESS.newsDay = day();
        emit("presser", { topic: q.topic, answer: c,
          headline: c === "answer" ? "The President takes questions on " + q.topic : "President dodges questions on " + q.topic });
      }
    });
    return true;
  }
  function wireReporter(rp) {
    if (rp._pvWired || !CBZ.interactions || !CBZ.interactions.registerFor) return;
    rp._pvWired = true;
    rp._iOnly = true;             // at work: the President takes a question, he does not mug the press
    CBZ.interactions.registerFor(rp, { id: "pv-reporter-ask", offer: true, slot: "e", prio: 30, campaignSafe: true, forceYes: true,
      label: "Take question",
      canShow: function () { return !!seat() && !rp.dead && !noPress() && !(CBZ.presPresser && CBZ.presPresser.on()) && PRESS.asked[rp._sid || rp.name || "r"] !== day(); },
      onSelect: function () { askQuestion(rp); } });
  }
  function tickPress() {
    const P = CBZ.player, L = CBZ.cityPeds;
    if (!P || !P.pos || !L || !seat() || noPress()) return;
    if (CBZ.presPresser && CBZ.presPresser.on()) return;              // (a briefing is on: hands, one at a time; city/president_presser.js)
    let near = null, nd = 6;
    for (let i = 0; i < L.length; i++) {
      const q = L[i];
      if (!q || q.dead || q.job !== "press correspondent" || !q.pos) continue;
      wireReporter(q);
      if (Math.abs((q.pos.y || 0) - (P.pos.y || 0)) > 2.5) continue;
      const d = Math.hypot(q.pos.x - P.pos.x, q.pos.z - P.pos.z);
      if (d < nd && PRESS.asked[q._sid || q.name || "r"] !== day()) { nd = d; near = q; }
    }
    const UI = CBZ.campaignUI;
    const busy = UI && UI.replies && UI.replies();
    if (near && !busy && CLOCK - PRESS.lastAsk > 40) askQuestion(near);
  }

  // ================================================================
  //  THE DAY
  // ================================================================
  const CRITIC = {
    general: ["He has never worn a uniform and it shows.", "I told the President the truth, and I got fired for it."],
    bureau: ["We were close to finding something. Ask the President why we were shut down.", "This is going to come out one way or another."],
    police: ["Crime's going to go up, and that's on the President.", "The President cares more about headlines than public safety."],
    treasury: ["Somebody should ask where all that money's going.", "The numbers coming out of the White House aren't true."],
    press: ["I got up there every day and said things I knew weren't true.", "You wouldn't believe the things they say behind closed doors."],
    chief: ["If you disagree with the President, you're out.", "That White House is a mess. I couldn't fix it."],
  };
  function formerActs(d) {
    const s = S(), f = s.former || [];
    for (let i = 0; i < f.length; i++) {
      const F = f[i];
      // a man with no grudge goes quiet; a leak she was holding goes out anyway
      if ((F.grudge < 40 && !F.leak) || d < F.next) continue;
      F.next = d + 2 + (hash(F.name + d) % 3);
      F.acts++;
      const r = h01(F.name + ":" + d + ":" + F.acts);
      const who = F.office + " " + surname(F.name);
      if (F.plotting && F.acts <= 3) {
        if (CBZ.dissent && CBZ.dissent.plot) { try { CBZ.dissent.plot({ name: F.name, sid: F.sid, push: 8 }); } catch (e) {} }
        emit("former", { kind: "enemy", name: F.name, office: F.office, headline: "Former " + who + " seen with officers", text: "The army deserves better than this." });
        F.grudge = Math.max(40, F.grudge - 4);
        continue;
      }
      if (F.leak || (F.grudge >= 70 && r < 0.4)) {
        F.leak = false;
        scandal(5); shock(-1);
        emit("former", { kind: "leak", name: F.name, office: F.office, headline: "Former " + who + " leaks to the press", text: "I gave the reporters everything." });
      } else if (F.grudge >= 60 && r < 0.6 && CBZ.dissent && CBZ.dissent.stage && CBZ.dissent.stage() >= 1) {
        // the opposition gains a face: his own people take it worst
        const Po = Pol();
        if (Po && Po.event) { try { Po.event("defection", { all: -1.5 }); } catch (e) {} }
        emit("former", { kind: "opposition", name: F.name, office: F.office, headline: F.name + " joins the opposition", text: "I'm joining the protests." });
      } else {
        const L = CRITIC[F.role] || CRITIC.chief;
        shock(-0.5);
        emit("former", { kind: "critic", name: F.name, office: F.office, text: L[(hash(F.name) + F.acts) % L.length] });
      }
      F.grudge -= 8;
    }
  }
  function daily(d) {
    if (!seat()) return;
    ensureStaffed();
    const s = S();
    const h = seat();
    // (the officers' loyalty drift by temperament is city/politics.js
    // personDrift: one writer of a person's loyalty)
    // what each post does for you, filled or empty
    if (vacant("general")) readiness(-0.03);
    else readiness(edge("general") > 0 ? 0.02 : edge("general") < 0 ? -0.01 : 0, 0.35);
    if (s.shake && s.shake.general != null) { if (d <= s.shake.general) readiness(-0.03); else delete s.shake.general; }
    if (h && h.rec) {
      if (vacant("treasury")) h.rec.treasury = Math.max(0, (h.rec.treasury || 0) - 2000);
      else if (edge("treasury") > 0) h.rec.treasury = (h.rec.treasury || 0) + 2500;
    }
    if (vacant("police")) shock(-0.5); else if (edge("police") > 0) shock(0.4);
    if (!vacant("bureau") && edge("bureau") > 0) {
      const p = Pz();
      if (p && p.bureauIntel && h01("intel:" + d) < 0.35) { try { p.bureauIntel(true); } catch (e) {} }
    }
    const pol = politics();
    if (vacant("press")) { if (pol && (+pol.scandal || 0) > 0) scandal(1.5); }
    else if (pol && (+pol.scandal || 0) < 15 && s.press) s.press.cred = clamp((s.press.cred == null ? 1 : s.press.cred) + 0.05, 0.2, 1.2);
    formerActs(d);
    vpDaily(d);
    needNames();
  }
  if (CBZ.onNewDay) CBZ.onNewDay(function (d) { hook(); try { daily(d); } catch (e) {} });

  // ================================================================
  //  BODIES IN THE OFFICE (president_office.js's frame)
  // ================================================================
  let _rec = null, _recAt = -9;
  function office() {
    if (_rec && CLOCK - _recAt < 1) return _rec;
    _recAt = CLOCK; _rec = null;
    if (!CBZ.presidentInteriorRooms) return null;
    let list = [];
    try { list = CBZ.presidentInteriorRooms() || []; } catch (e) { list = []; }
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (r && r.key === "ovaloffice" && r.approach && r.landmarks && r.landmarks.presidentialDesk) { _rec = r; break; }
    }
    return _rec;
  }
  function toWorld(r, lx, lz) { const A = r.approach, L = -lx; return { x: A.x + A.nx * lz + A.tx * L, z: A.z + A.nz * lz + A.tz * L }; }
  function toLocal(r, wx, wz) { const A = r.approach, dx = wx - A.x, dz = wz - A.z; return { x: -(dx * A.tx + dz * A.tz), z: dx * A.nx + dz * A.nz }; }
  function spots(r) {
    const A = r.approach, half = A.span / 2, L = r.landmarks;
    const lp = L.arrivalPortal ? toLocal(r, L.arrivalPortal.x, L.arrivalPortal.z) : { x: 0, z: 6 };
    const side = half - 1.1, desk = L.presidentialDesk;
    return {
      chief: L.chiefSpot ? { x: L.chiefSpot.x, z: L.chiefSpot.z } : toWorld(r, side, lp.z + 0.9),
      press: L.pressSpot ? { x: L.pressSpot.x, z: L.pressSpot.z } : toWorld(r, Math.min(3.4, half - 1.4), Math.max(1.4, lp.z - 2.0)),
      faceIn: function (p) {
        if (desk) return Math.atan2(desk.x - p.x, desk.z - p.z);
        const c = toWorld(r, 0, toLocal(r, p.x, p.z).z); return Math.atan2(c.x - p.x, c.z - p.z);
      },
    };
  }
  // `R` given: the posting question (any floor), not "are you in the office"
  function nearOffice(r, R) {
    const P = CBZ.player;
    if (!r || !P || !P.pos || P.dead) return false;
    if (R == null && Math.abs((P.pos.y || 0) - r.floorY) > 3) return false;
    const d = r.landmarks.presidentialDesk;
    return Math.hypot(P.pos.x - d.x, P.pos.z - d.z) < (R == null ? NEAR_R : R);
  }
  // the office's people are at their places from past the drawn band (city/
  // peds.js CBZ.pedDrawBand): posted when you came within 30 m of the desk,
  // they appeared in the room, or behind its windows stayed unseen
  function postR() { const B = CBZ.pedDrawBand ? CBZ.pedDrawBand() : null; return B ? Math.max(NEAR_R, B.post) : NEAR_R; }
  function post(r, at, R, opts) {
    if (!CBZ.cityPostNpc) return null;
    // armed: false — a staffer is never the street's 21% "packing" roll
    // (city/peds.js makePed arms anyone who does not say otherwise); a Chief
    // of Staff with a gun was governed by the street's gun rules and levelled
    // it at the President (see presidency.js postOfficer)
    const o = { job: R.job, archetype: R.archetype, aggr: 0.05, wealth: 0.7, floorY: r.floorY, src: "presstaff", armed: false };
    if (opts) for (const k in opts) if (opts[k] != null) o[k] = opts[k];
    let p = null;
    try { p = CBZ.cityPostBeat("presstaff:" + R.job, at.x, at.z, o); } catch (e) { p = null; }
    // a staffer is his job: only his own verbs, no street Talk / Mug / Hire
    if (p) { p.organization = "state"; p.nameKnown = true; p._iOnly = true; p._stateStaff = true; whole(p); }
    return p;
  }
  // the few who work beside you stay whole people when you go out: asleep as a
  // far record (city/peds.js) a man is off the roster and out of the scene,
  // this file took him for lost and posted him a second time
  function whole(p) { if (p && CBZ.cityPersonWake) { try { CBZ.cityPersonWake(p, true); } catch (e) {} } return p; }
  function unpost(p) {
    if (!p || p.dead) return;
    if (CBZ.cityUnpostNpc) { try { CBZ.cityUnpostNpc(p); return; } catch (e) {} }
    try { if (p.group && p.group.parent) p.group.parent.remove(p.group); const a = CBZ.cityPeds; if (a) { const i = a.indexOf(p); if (i >= 0) a.splice(i, 1); } } catch (e) {}
  }
  /* IN AND OUT BY THE DOOR. Nobody on the staff appears at his spot or
     vanishes from it while the President can see it (OWNER 2026-10-14:
     "people disappear ... they need to walk out of the room"). The office
     owns the door and the walk through it (president_office.js doorway /
     entryRoute / walkOut); systems/leave.js takes a body out of the world
     only when nobody can see it. A staffer posted while his spot is in view
     is posted in the outer office instead and walks in. */
  const BACK = { chief: -1e9, press: -1e9 };      // CLOCK before which a role does not come back in
  const IN = [];                                  // { ped, route, i, stuck, lastD, face }
  function Ofc() { return CBZ.presidentOffice || null; }
  // drive false: somebody else (the shared brain's LEAVE) is walking him;
  // the leave layer only takes him off the world when he is out of sight
  function sendOut(p, tag, drive) {
    if (!p || p.dead) return;
    for (let i = IN.length - 1; i >= 0; i--) if (IN[i].ped === p) IN.splice(i, 1);
    const O = Ofc();
    if (drive !== false && O && O.walkOut) { O.walkOut(p, tag); return; }
    if (CBZ.leave) { CBZ.leave.go(p, { tag: tag, remove: unpost, drive: drive !== false }); return; }
    unpost(p);
  }
  function seenAt(r, at) { return !!(CBZ.leave && at && !CBZ.leave.unseen({ x: at.x, y: r.floorY, z: at.z })); }
  // where a staffer is posted: at his spot when nobody is looking at it,
  // else in the outer office with the walk in; null = not now
  function entryFor(r, spot) {
    if (!seenAt(r, spot)) return { at: spot, route: null };
    const O = Ofc(), D = O && O.doorway ? O.doorway() : null;
    if (!D || seenAt(r, D.out2)) return null;
    return { at: D.out2, route: O.entryRoute(spot) };
  }
  function walkLeg(p, x, z) {
    p.controlled = true; p.staffPost = null;
    p.path = [{ x: x, z: z }]; p.finalGoal = { x: x, z: z };
    if (p.target && p.target.set) p.target.set(x, 0, z);
    p.state = "walk"; p.pause = 0;
  }
  function comeIn(p, route, face) {
    IN.push({ ped: p, route: route, i: 0, stuck: 0, lastD: Infinity, face: face });
    walkLeg(p, route[0].x, route[0].z);
  }
  function tickIn(dt) {
    for (let k = IN.length - 1; k >= 0; k--) {
      const o = IN[k], p = o.ped;
      if (!p || p.dead || !p.group || !p.group.parent || (p !== W.chief && p !== W.press && p !== W.vp)) { IN.splice(k, 1); continue; }
      const w = o.route[o.i];
      const d = w ? Math.hypot(p.pos.x - w.x, p.pos.z - w.z) : 0;
      o.stuck += dt;
      if (o.lastD - d > 0.5) { o.lastD = d; o.stuck = 0; }
      if (!w || d < 0.7 || o.stuck > 5) {
        o.i++; o.stuck = 0; o.lastD = Infinity;
        const n = o.route[o.i];
        if (n) { walkLeg(p, n.x, n.z); continue; }
        // at his post: pinned there, as if he had been posted on it
        p.controlled = false; p.path = null; p.finalGoal = null; p.state = "idle"; p.speed = 0;
        p.staffPost = { x: p.pos.x, z: p.pos.z, face: o.face };
        if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z);
        if (p.group) p.group.rotation.y = o.face;
        IN.splice(k, 1);
      } else if (p.state !== "walk") walkLeg(p, w.x, w.z);
    }
  }
  // THE CHIEF'S OWN VISIT (president_office.js sendAide): the Chief standing
  // in the room is the one who walks over with the day. His body is handed to
  // the office, which walks him out when he is done (wentOut).
  function lend(role) {
    if (role === "vp") return vpLend();
    const k = role === "chief" ? "chief" : role === "press" ? "press" : null;
    const p = k && W[k];
    if (!p || p.dead || !p.group || !p.group.parent) return null;
    for (let i = IN.length - 1; i >= 0; i--) if (IN[i].ped === p) IN.splice(i, 1);
    W[k] = null;
    BACK[k] = CLOCK + 600;          // the office's until he walks out
    return p;
  }
  // HE IS NOT YOUR DEPUTY ANY MORE (city/oath.js): the body goes with the office,
  // and this file, which would send him home, forgets him
  function give(role, sid) {
    const p = role === "vp" ? W.vp : null;
    if (!p || p.dead || !p.group || !p.group.parent || (sid && p._sid !== sid)) return null;
    vpHalt(); vpReset(); W.vp = null; p._presStaff = null; p._iopts = null;
    return p;
  }
  function wentOut(role) { if (BACK[role] != null) BACK[role] = CLOCK + 45; }
  // the live body of any post: the office's own, or the officer at the table
  function bodyOf(role) {
    const own = role === "vp" ? W.vp : W[role];
    if (own && !own.dead && own.group && own.group.parent) return own;
    const p = Pz();
    let o = null;
    try { o = p && p.officers ? p.officers()[role] : null; } catch (e) { o = null; }
    return o && !o.dead && o.group && o.group.parent ? o : null;
  }
  // a word from you moves him (city/politics.js personLoyalty is the one writer)
  function nudge(role, d) {
    const r = rec(role), Po = Pol();
    return r && d && Po && Po.personLoyalty ? Po.personLoyalty(r, d) : null;
  }
  // "Tell me the truth": who is really with you, from a man who would know
  function truth(role) {
    const Po = Pol(), c = cab();
    if (loyaltyOf(role) < 40) return "Everything's fine, sir.";                       // he will not tell you
    let low = null, lv = 45;
    for (const k of cabinetRoles()) { if (k === role || vacant(k)) continue; const l = loyaltyOf(k); if (l < lv) { lv = l; low = k; } }
    if (low) return (c[low] && (c[low].display || c[low].name)) + (lv < 25 ? " would turn on you in a second, sir." : " isn't really on your side anymore, sir.");
    const L = Po && Po.chiefLine ? Po.chiefLine() : "";
    if (L) return L;
    const h = seat(), ap = h && h.rec ? Math.round(+h.rec.approval || 0) : 50;
    return ap < 40 ? "The cabinet's behind you, sir. The voters aren't." : "Everybody's behind you, sir.";
  }

  // THE CHIEF: E is the day in one sentence; with names in hand, E is the
  // first name and the wheel the second; the wheel always has Dismiss.
  function postChief(r) {
    const c = person("chief");
    if (!c) return;
    if (CLOCK < BACK.chief) return;
    const sp = spots(r), face = sp.faceIn(sp.chief);
    const e = entryFor(r, sp.chief);
    if (!e) return;
    const p = post(r, e.at, JOB.chief, { pin: !e.route, face: e.route ? null : face, gender: c.gender });
    if (!p) return;
    p.name = c.name; p._presStaff = "chief";
    if (CBZ.brain && CBZ.brain.employ) CBZ.brain.employ(p, { by: "president", title: "Chief of Staff", side: "state" });
    W.chief = p;
    if (e.route) comeIn(p, e.route, face);
    if (!CBZ.interactions || !CBZ.interactions.registerFor) return;
    const nm = function () { const n = S().nominee; return n && speakerFor(n.role) && speakerFor(n.role).body === p ? n : null; };
    // what he has for you, said as you come up (no Talk verb)
    CBZ.interactions.registerFor(p, { id: "pres-chief-talk", speak: true, prio: 30, campaignSafe: true, forceYes: true,
      label: "Listen", canShow: function () { return W.chief === p && !!seat() && !nm(); },
      onSelect: function () {
        const O = CBZ.presidentOffice;
        let line = chiefWarning() || "Nothing urgent, sir.";
        if (!chiefWarning() && O && O.dayLine) { try { line = O.dayLine() || line; } catch (e) {} }
        say(p, line, Math.min(5, 2 + line.length * 0.04));
      } });
    CBZ.interactions.registerFor(p, { id: "pres-chief-name-a", slot: "e", prio: 50, campaignSafe: true, forceYes: true,
      label: function () { const n = nm(); return n ? surname(n.names[0].name) : ""; },
      canShow: function () { return !!seat() && !!nm(); },
      onSelect: function () { const r0 = pick(0); if (r0 && r0.line) say(p, r0.line, 2.6); } });
    CBZ.interactions.registerFor(p, { id: "pres-chief-name-b", prio: 45, campaignSafe: true, forceYes: true,
      label: function () { const n = nm(); return n ? surname(n.names[1].name) : ""; },
      canShow: function () { return !!seat() && !!nm(); },
      onSelect: function () { const r0 = pick(1); if (r0 && r0.line) say(p, r0.line, 2.6); } });
    wire(p, "chief");
  }
  function postPress(r) {
    const pr = S().press;
    if (!pr) return;
    if (CLOCK < BACK.press) return;
    const sp = spots(r).press, face = spots(r).faceIn(sp);
    const e = entryFor(r, sp);
    if (!e) return;
    const p = post(r, e.at, JOB.press, { pin: !e.route, face: e.route ? null : face, gender: pr.gender || "f" });
    if (!p) return;
    p.name = pr.name; p._presStaff = "press";
    if (CBZ.brain && CBZ.brain.employ) CBZ.brain.employ(p, { by: "president", title: "Press Secretary", side: "state" });
    W.press = p;
    if (e.route) comeIn(p, e.route, face);
    // no "Brief" button on her: she comes to YOU when the press is waiting
    // (pressAsk), and your answer rides on her
    wire(p, "press");
  }
  function aideVisiting() {
    const O = CBZ.presidentOffice;
    if (!O || !O._M) return false;
    try { return !!(O.audit && O.audit().aide); } catch (e) { return false; }
  }
  function aideRole() {
    const O = CBZ.presidentOffice;
    if (!O || !O._M || !O.audit) return null;
    try { const a = O.audit(); return a.aide ? a.aideRole || null : null; } catch (e) { return null; }
  }
  // THE DRIVER IS NOT POSTED HERE. His record (name, sid) is the office's;
  // his body is the agent at the state car's door (city/motorcade.js reads
  // driverRecord()), the one man who asks where to and drives you there.

  // the President has gone (out of the office, out of office): the staff
  // go too, each one the moment nobody can see him; until then he stays put
  function releaseOffice() {
    for (const k of ["chief", "press", "vp"]) {
      const p = W[k];
      if (!p) continue;
      // (he is out with you at a rally, not up here)
      if (k === "vp" && seat() && VP.at === "stage" && (vpPlan() || {}).key === "stage") continue;
      if (p.dead || !p.pos || !CBZ.leave || CBZ.leave.unseen(p.pos)) {
        for (let i = IN.length - 1; i >= 0; i--) if (IN[i].ped === p) IN.splice(i, 1);
        unpost(p); W[k] = null;
        if (k === "vp") VP.job = null;
      }
    }
  }

  // ================================================================
  //  THE VICE PRESIDENT
  //  He was a name in a table: president_staff.js answered `body: null` for
  //  him and nobody had ever minted one. Now he keeps an office next to the
  //  outer office (interior_programs.js "vpoffice"), at his desk through the
  //  working day; he comes down to the Situation Room table when you are in
  //  it, stands a step behind your shoulder when you speak, and goes home at
  //  night. He walks between all of them (president_office.js walkHouse).
  //  Walk up to him and he tells you what he thinks; E sits you down to it
  //  (the same talk as any visitor: president_meet.js), with work to give
  //  him: speak for you, work Congress, go out to the street. Work done for a
  //  President he believes in helps you; done by one who has turned, it
  //  helps him.
  // ================================================================
  const VP = { at: null, job: null, lent: false, face: 0, talking: false, spokeAt: -1e9, line: null, tryAt: 0 };
  function vpReset() { VP.at = null; VP.job = null; VP.lent = false; VP.talking = false; const s = S(); if (s.vpTask) s.vpTask = null; }
  function vpRoom() {
    if (!CBZ.presidentInteriorRooms) return null;
    let L = [];
    try { L = CBZ.presidentInteriorRooms() || []; } catch (e) { L = []; }
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].key === "vpoffice" && L[i].landmarks && L[i].landmarks.stand) return L[i];
    return null;
  }
  let _vpr = null, _vprAt = -9;
  function vpOffice() { if (CLOCK - _vprAt > 2 || !_vpr) { _vpr = vpRoom(); _vprAt = CLOCK; } return _vpr; }
  function sunHour() { try { return CBZ.citySunHour ? +CBZ.citySunHour() : 12; } catch (e) { return 12; } }
  function skyT() { try { return CBZ.dayTime ? +CBZ.dayTime() : 0; } catch (e) { return 0; } }
  // where he should be right now: { key, x, y, z, face } or null (out of the house)
  function vpPlan(h) {
    if (vacant("vp")) return null;
    const s = S(), P = CBZ.player, Zp = Pz();
    if (s.vpTask) {                                                   // out, doing what you asked: at the gate, if that is where the people are
      const PG = CBZ.presidentPublic, q = s.vpTask.k === "street" && !s.vpTask.did && PG && PG.vpSpot ? PG.vpSpot() : null;
      return q ? { key: "gate", x: q.x, y: q.y || 0, z: q.z, face: q.face } : null;
    }
    h = h == null ? sunHour() : h;
    // at your side: a speech or an appearance of yours that is on now
    const PP = CBZ.presidentPublic;
    let A = null;
    try { A = PP && PP.now ? PP.now() : null; } catch (e) { A = null; }
    const st = A && A.who === "player" && A.place && A.place.stage && isFinite(A.place.x) ? A.place : null;
    // (he is there before you can see the stage)
    if (st && P && P.pos && Math.hypot(P.pos.x - st.x, P.pos.z - st.z) < postR() + 20) {
      const f = st.face != null ? st.face : 0, rx = Math.cos(f), rz = -Math.sin(f), fx = Math.sin(f), fz = Math.cos(f);
      const O = Ofc(), y = Math.hypot(P.pos.x - st.x, P.pos.z - st.z) < 6 ? P.pos.y : (st.y || 0);
      // a step behind his shoulder, on whichever side of him there is floor
      for (const q of [[1.5, -0.7], [-1.5, -0.7], [1.1, -1.2], [-1.1, -1.2], [0, -1.5]]) {
        const x = st.x + rx * q[0] + fx * q[1], z = st.z + rz * q[0] + fz * q[1];
        let g0 = y; try { g0 = CBZ.groundAt ? CBZ.groundAt(x, z, y + 0.4) : y; } catch (e) {}
        if (Math.abs(g0 - y) < 0.35 && (!O || !O.standableAt || O.standableAt(x, z, y, 0.35))) return { key: "stage", x: x, z: z, y: y, face: f };
      }
    }
    // at the table: you are in the Situation Room, he takes the end of it
    let R = null;
    // (only asked with you on that floor of the house: asking builds the room)
    const E = Zp && Zp.site ? (function () { try { return (Zp.site() || {}).rect; } catch (e) { return null; } })() : null;
    if (E && P && P.pos && (P.pos.y || 0) < 2.5 && P.pos.x > E.minX && P.pos.x < E.maxX && P.pos.z > E.minZ && P.pos.z < E.maxZ) { try { R = Zp.sitRoom ? Zp.sitRoom() : null; } catch (e) { R = null; } }
    if (R && R.rect && R.inRoom && P && P.pos && Math.abs((P.pos.y || 0) - R.floorY) < 2 && R.inRoom(P.pos.x, P.pos.z)) {
      const at = vpTableSpot(R);
      if (at) return at;
    }
    if (h < 7.5 || h >= 19.5) return null;                            // gone home
    const o = vpOffice();
    if (!o) return null;
    const L = o.landmarks;
    return { key: "office", x: L.stand.x, z: L.stand.z, y: o.floorY, face: Math.atan2(L.doorIn.x - L.stand.x, L.doorIn.z - L.stand.z), room: o };
  }
  // a free end of the Situation Room table, clear of the officers' places
  function vpTableSpot(R) {
    // (looked for once a room: this is asked twice a second while you are in it)
    if (VP.table && VP.table.rect === R.rect && VP.table.y === R.floorY) return VP.table.at;
    const O = Ofc(), T = R.table, near = O && O.colsNear ? O.colsNear(R.rect.minX - 1, R.rect.maxX + 1, R.rect.minZ - 1, R.rect.maxZ + 1) : null;
    const cx = T && isFinite(T.x) ? T.x : (R.rect.minX + R.rect.maxX) / 2, cz = T && isFinite(T.z) ? T.z : (R.rect.minZ + R.rect.maxZ) / 2;
    const st = R.stations || [];
    let best = null, bd = 1e9;
    for (let x = R.rect.minX + 0.8; x <= R.rect.maxX - 0.8; x += 0.4) for (let z = R.rect.minZ + 0.8; z <= R.rect.maxZ - 0.8; z += 0.4) {
      if (st.some(function (q) { return Math.hypot(q.x - x, q.z - z) < 1.5; })) continue;
      if (R.doorPt && Math.hypot(R.doorPt.x - x, R.doorPt.z - z) < 2.2) continue;
      const d = Math.abs(Math.hypot(x - cx, z - cz) - 1.2) + (x + z) * 1e-5;
      if (d >= bd || (O && O.standableAt && !O.standableAt(x, z, R.floorY, 0.45, near))) continue;
      bd = d; best = { x: x, z: z };
    }
    const at = best ? { key: "table", x: best.x, z: best.z, y: R.floorY, face: Math.atan2(cx - best.x, cz - best.z) } : null;
    VP.table = { rect: R.rect, y: R.floorY, at: at };
    return at;
  }
  function vpBody(at, plan) {
    const c = person("vp");
    if (!c || !CBZ.cityPostNpc) return null;
    const o = { job: JOB.vp.job, archetype: JOB.vp.archetype, aggr: 0.05, wealth: 0.9, armed: false, gender: c.gender, floorY: at.y > 0.3 ? at.y : undefined, face: plan.face, src: "presstaff:vp" };
    let p = null;
    try { p = CBZ.cityPostBeat("presstaff:vp", at.x, at.z, o); } catch (e) { p = null; }
    if (!p) return null;
    p.name = c.name; p.nameKnown = true; p.organization = "state"; p._iOnly = true; p._stateStaff = true;
    p._presStaff = "vp";
    // he IS the ledger's deputy: kill him and the country has lost its deputy
    // (officials.js), whoever did it
    if (c.sid) p._sid = c.sid;
    whole(p);
    if (CBZ.brain && CBZ.brain.employ) CBZ.brain.employ(p, { by: "president", title: "Vice President", side: "state" });
    wireVp(p);
    return p;
  }
  function wireVp(p) {
    if (!CBZ.interactions || !CBZ.interactions.registerFor) return;
    const free = function () { return W.vp === p && !p.dead && !!seat() && !VP.talking && !VP.lent; };
    CBZ.interactions.registerFor(p, { id: "pres-vp-say", speak: true, speakCD: 30, prio: 28, campaignSafe: true, forceYes: true,
      label: "Listen", canShow: free, onSelect: function () { const l = vpOpinion(); if (l) say(p, l, Math.min(5, 2 + l.length * 0.04)); } });
    CBZ.interactions.registerFor(p, { id: "pres-vp-talk", slot: "e", prio: 32, campaignSafe: true, forceYes: true,
      label: "Talk", canShow: free, onSelect: function () { vpTalk(p); } });
    // he rings anybody you name (city/president_rings.js)
    CBZ.interactions.registerFor(p, { id: "pres-vp-ring", slot: "i", prio: 31, campaignSafe: true, forceYes: true,
      label: "Summon someone", canShow: function () { return free() && !!CBZ.presidentRings; }, onSelect: function () { VP.talking = true; p._faceT = 4; CBZ.presidentRings.scene(p, function () { VP.talking = false; VP.tryAt = CLOCK + 2.5; }); } });
    wire(p, "vp");
  }
  // walked up to in his own office (or at the table): the same conversation a
  // visitor has at your desk, without the walk
  function vpTalk(p) {
    const M = CBZ.presidentMeet;
    if (!M || !M.talk || VP.talking) { say(p, vpOpinion() || "Sir.", 3); return; }
    VP.talking = true;
    VP.v = { id: "vp", state: "in", here: true };
    p._faceT = 4;
    M.talk(VP.v, p, function (how) {
      VP.talking = false; VP.v = null; VP.tryAt = CLOCK + 2.5;
      // he gave you the letter: a private man, he walks out of the building
      if (how === "resigned" && W.vp !== p && !p.dead) { const O = Ofc(); if (O && O.leaveHouse) O.leaveHouse(p, "presstaff:resigned"); else sendOut(p, "presstaff:resigned"); }
    });
  }
  function vpLend() {
    const p = W.vp;
    if (!p || p.dead || !p.group || !p.group.parent) return null;
    vpHalt();
    VP.lent = true; VP.at = null;
    return p;
  }
  // his visit is over: he walks back to where his day has him
  function takeBack(role, p) {
    // (the Chief, back from the cabinet's table: he is the office's again, where he stands)
    if (role === "chief" && p && !p.dead && !W.chief) { W.chief = p; BACK.chief = 0; return true; }
    if (role === "press" && p && !p.dead && !W.press) { W.press = p; BACK.press = 0; return true; }
    if (role !== "vp" || !p || p !== W.vp || p.dead) return false;
    VP.lent = false; VP.at = null; VP.tryAt = CLOCK + 0.4;
    return true;
  }
  function vpHalt() { const O = Ofc(); if (VP.job && O && O.walkCancel && W.vp) O.walkCancel(W.vp); VP.job = null; }
  function vpSettle(p, plan) {
    p.controlled = false; p.path = null; p.finalGoal = null; p.state = "idle"; p.speed = 0; p.moveOrder = null;
    p.staffPost = { x: p.pos.x, z: p.pos.z, face: plan.face };
    if (p.target && p.target.set) p.target.set(p.pos.x, 0, p.pos.z);
    if (p.group) p.group.rotation.y = plan.face;
    VP.at = plan.key; VP.spot = { x: plan.x, z: plan.z, y: plan.y };
  }
  function vpNear(R) { const P = CBZ.player, o = vpOffice(); return !!(P && P.pos && o && Math.hypot(P.pos.x - o.x, P.pos.z - o.z) < R); }
  /* THE BALCONY HAS NO WAY THROUGH ITS WALL (president_public.js takes the
     President out and back in under a short fade). So the Vice President
     waits inside by its door, goes out in the same cut you do, and comes in
     in the same cut; or, any other time, only when nobody can see it. */
  function balcony() { const PP = CBZ.presidentPublic; try { return PP && PP.balcony ? PP.balcony() : null; } catch (e) { return null; } }
  function onBalcony(p) { const Z0 = Pz(), e = p && p.pos && (p.pos.y || 0) > 2 && Z0 && Z0.site ? Z0.site() : null, b = e && Math.abs(p.pos.x - e.cx) < 8 ? balcony() : null; return b && Math.hypot(p.pos.x - b.x, p.pos.z - b.z) < 4 && Math.abs(p.pos.y - b.y) < 0.8 ? b : null; }
  function vpPut(p, q, face) {
    vpHalt();
    p.moveOrder = null; p.path = null;
    p.pos.set(q.x, q.y || 0, q.z);
    if (CBZ.cityFloorPed) CBZ.cityFloorPed(p, q.y > 0.3 ? q.y : 0);
    if (face != null && p.group) p.group.rotation.y = face;
  }
  function tickVp(cut) {
    let p = W.vp;
    // the task is done: he is back in the building, and he tells you
    const s = S();
    if (s.vpTask && skyT() >= s.vpTask.until) vpReport();
    // (dead, gone, or in handcuffs: he is not ours to walk about any more)
    if (p && (p.dead || p.restraint || !p.group || !p.group.parent)) { W.vp = null; if (p.dead || p.restraint) vpReset(); VP.at = null; VP.job = null; VP.lent = false; p = null; }
    if (VP.lent || VP.talking || CLOCK < VP.tryAt) {
      // walked off in the middle of it
      if (VP.talking && p && CBZ.player && CBZ.player.pos && Math.hypot(CBZ.player.pos.x - p.pos.x, CBZ.player.pos.z - p.pos.z) > 7) { if (VP.v && VP.v.stop) VP.v.stop(); VP.talking = false; VP.v = null; nudge("vp", -1); }
      return;
    }
    let plan = vpPlan();
    const O = Ofc();
    if (VP.job === "gateback") { if (p && O && O.walkBusy && O.walkBusy(p)) return; VP.job = null; }
    /* HE GOES DOWN TO THEM. It was a line on the telephone and a Vice President who walked out of the house and off the world:
       now he is on the drive, through the arch, at the microphone (president_public.js vpSpeaks), and back. */
    if (p && plan && plan.key === "gate") {
      if (VP.job === "gate" && O && O.walkBusy && O.walkBusy(p) || VP.at === "gate") return;
      const over = function (said, mine) { const t = S().vpTask; if (t) { t.did = true; t.gate = said ? (mine ? 1 : 2) : 0; t.until = skyT(); } VP.at = null; VP.job = null; if (W.vp === p && !p.dead && O && O.fromGate) { VP.job = "gateback"; if (!O.fromGate(p, { tag: "vp:gateback", done: function () { VP.job = null; } })) VP.job = null; } };
      vpHalt(); VP.job = "gate"; VP.at = null;
      if (!O || !O.toGate || !O.toGate(p, plan, { tag: "vp:gate", speed: 2.1, done: function (ok) { VP.job = null; if (W.vp !== p || p.dead) return; if (!ok) { over(false); return; } vpSettle(p, plan); CBZ.presidentPublic.vpSpeaks(p, loyaltyOf("vp") >= 42, over); } })) over(false);
      return;
    }
    if (p && VP.at !== "stage" && onBalcony(p)) VP.at = "stage";
    const out = p ? onBalcony(p) : null;
    if (out && !(plan && plan.key === "stage")) {                     // it is over: in again
      if (!cut && (seenAt2(p.pos) || seenAt2(out.inside))) return;
      vpPut(p, out.inside, null); VP.at = null;
    } else if (plan && plan.key === "stage" && plan.y > 2 && !out) {
      const b = balcony();
      if (b && (cut || (!seenAt2(plan) && (!p || !seenAt2(p.pos))))) {
        if (!p) p = W.vp = vpBody(plan, plan); else vpPut(p, plan, plan.face);
        if (p) vpSettle(p, plan);
        return;
      }
      if (b) plan = { key: "balcony door", x: b.inside.x + 1.2, y: b.inside.y, z: b.inside.z - 0.6, face: plan.face };
    }
    if (!p) {
      if (!plan) return;
      // he is posted where his day has him if nobody is looking there, else
      // behind his own door, and walks from it
      const Pp = CBZ.player;
      const far = plan.key === "stage" ? !(Pp && Pp.pos && Math.hypot(Pp.pos.x - plan.x, Pp.pos.z - plan.z) < postR() + 25) : plan.key === "office" ? !vpNear(postR()) : !vpNear(postR() + 60);
      if (far) return;
      let at = plan;
      if (plan.key === "gate" || seenAt2(at)) {        // (nobody comes to be at a microphone: he walks there)
        const o = vpOffice(), L = o && Math.hypot(o.x - plan.x, o.z - plan.z) < 200 ? o.landmarks : null;
        at = L ? [{ x: L.chair.x, z: L.chair.z, y: o.floorY }, { x: L.doorIn.x, z: L.doorIn.z, y: o.floorY }].filter(function (q) { return !seenAt2(q); })[0] : null;
        if (!at) return;
      }
      p = W.vp = vpBody(at, plan);
      if (!p) return;
      if (at === plan) { vpSettle(p, plan); return; }
      VP.at = null; if (plan.key === "gate") return;
    }
    if (VP.job) {
      if (plan && plan.key === VP.job && O && O.walkBusy && O.walkBusy(p)) return;
      if (!plan && VP.job === "out") return;
      vpHalt();
    }
    if (!plan) {                                                      // home, or out on your errand
      if (VP.at === "out") return;
      VP.job = "out"; VP.at = "out";
      const q = p;
      W.vp = null; VP.job = null; VP.at = null;
      if (O && O.leaveHouse) O.leaveHouse(q, "presstaff:vp"); else sendOut(q, "presstaff:vp");
      return;
    }
    if (VP.at === plan.key && VP.spot && Math.hypot(p.pos.x - VP.spot.x, p.pos.z - VP.spot.z) < 1.6) return;
    if (!O || !O.walkHouse) { if (!seenAt2(p.pos) && !seenAt2(plan)) { p.pos.set(plan.x, plan.y, plan.z); vpSettle(p, plan); } return; }
    // a rally on the other side of the city: he rode there ahead of you
    if (Math.hypot(p.pos.x - plan.x, p.pos.z - plan.z) > 200) {
      if (seenAt2(p.pos) || seenAt2(plan)) return;
      p.pos.set(plan.x, plan.y || 0, plan.z);
      if (CBZ.cityFloorPed) CBZ.cityFloorPed(p, plan.y > 0.3 ? plan.y : 0);
      vpSettle(p, plan);
      return;
    }
    VP.job = plan.key; VP.at = null;
    const key = plan.key;
    O.walkHouse(p, { x: plan.x, y: plan.y, z: plan.z }, { tag: "vp:" + key, done: function (ok) {
      VP.job = null;
      if (W.vp !== p || p.dead) return;
      const now = vpPlan();
      if (ok && (key === "balcony door" || (now && now.key === key))) vpSettle(p, key === "balcony door" ? plan : now);
      else if (!ok) VP.tryAt = CLOCK + 12;
    } });
  }
  function seenAt2(q) { return !!(CBZ.leave && q && !CBZ.leave.unseen({ x: q.x, y: q.y || 0, z: q.z })); }

  // WHAT HE THINKS, read off the country as it is: his politics and how much
  // of him is still yours
  const LEFT = { com: 1, soc: 1, dem: 1, ana: 1 };
  function vpOpinion() {
    const r = rec("vp"), h = seat();
    if (!r || r.dead || !h) return "";
    const l = loyaltyOf("vp"), left = !!LEFT[r.ideology || "dem"], sir = ackVars().sir;
    const pol = politics(), sc = pol ? +pol.scandal || 0 : 0, ap = h.rec && h.rec.approval != null ? Math.round(+h.rec.approval) : 50;
    const st = (function () { try { return Pz().status() || {}; } catch (e) { return {}; } })();
    const foe = (function () { try { return CBZ.warroom && CBZ.warroom.enemy ? CBZ.warroom.enemy() : null; } catch (e) { return null; } })();
    const stage = (function () { try { return CBZ.dissent ? CBZ.dissent.stage() | 0 : 0; } catch (e) { return 0; } })();
    const bill = (function () { try { return Pol().bills().filter(function (b) { return b.state === "desk"; })[0] || null; } catch (e) { return null; } })();
    if (l < 30) return st.impeachDay != null ? "They asked me if I'd be ready to take over. I said yes." : ap < 40 ? "A lot of people are asking me what I'd do if I were President." : "Do you actually want my opinion, or do you just want me to agree with you?";
    if (st.impeachDay != null) return l >= 60 ? "I've been calling senators all night. We don't have the votes yet, but we're close." : "I've counted the votes in Congress. It doesn't look good for you.";
    if (foe) return left ? "End it, " + sir + ". We're losing people every day in this war, and voters blame us." : "Don't stop now. We've come too far to pull out.";
    if (stage >= 2) return left ? "Talk to them, " + sir + ". Please don't send in soldiers." : "You need to clear those protesters out before this gets out of hand.";
    if (sc >= 40) return "Just come clean about it. It'll hurt less than letting this drag on.";
    if (bill) return (bill.sponsor === "D") === left ? "Sign the " + bill.name.replace(/ Act$/, "") + " bill. It's a good one." : "That " + bill.name.replace(/ Act$/, "") + " bill is terrible. You should veto it.";
    if (h.rec && (h.rec.treasury || 0) < 20000) return left ? "We're broke. I'd raise taxes on the rich." : "We're broke. We need to cut spending.";
    if (ap < 40) return l < 50 ? "You're at " + ap + " in the polls. That's a real problem." : "You're at " + ap + " in the polls. Let me go out there and talk to people, I think I can help.";
    if ((S().vpUsed == null ? 99 : day() - S().vpUsed) > 4) return "Give me something to do, " + sir + ". I'm going crazy just sitting here.";
    return left ? "It's been a quiet week. We should use it to do something for the people who voted for us." : "It's been a quiet week. I'll take it.";
  }
  // WORK FOR HIM: he goes out and does it, and comes back with what happened
  const VPJOB = {
    speak: { line: "Sure, I'll do some interviews this afternoon.", ok: "The interviews went really well, sir.", bad: "That didn't go well. They asked me some tough questions and I didn't have good answers." },
    hill: { line: "Sure. I've still got friends in Congress.", ok: "I got some of them to come around, but not all of them.", bad: "It didn't work. They mostly wanted to complain about you." },
    street: { line: "Okay, I'll go out there and talk to them.", ok: "They yelled at me for an hour, but I think it helped. Most of them went home.", bad: "They actually cheered for me. They want me to run against you." },
  };
  function vpTask(k) {
    const s = S();
    if (!VPJOB[k] || vacant("vp")) return { ok: false, line: "" };
    if (s.vpTask) return { ok: false, line: "I'm already on it." };
    s.vpTask = { k: k, day: day(), until: skyT() + 2.5 / 24 };      // two and a half hours of the day
    s.vpUsed = day();
    nudge("vp", 4);                                                  // trusted with something real
    return { ok: true, line: VPJOB[k].line };
  }
  function vpReport() {
    const s = S(), t = s.vpTask, Po = Pol(), who = person("vp");
    s.vpTask = null;
    if (!t || !who) return;
    const mine = loyaltyOf("vp") >= 42;
    const ev = function (o) { if (Po && Po.event) { try { Po.event("vp", o); } catch (e) {} } };
    const hl = function (h, sub) { emit("act", { verb: "vp", headline: h, sub: sub || "", news: true, breaking: false, reactions: [] }); };
    const C = (function () { try { return Pz().politicsStore().congress; } catch (e) { return null; } })();
    if (t.k === "speak") {
      ev(mine ? { all: 1.3, scandal: -3 } : { all: -1, scandal: 2 });
      hl(mine ? "Vice President " + who.name + " defends the President" : "Vice President " + who.name + ": \"I told him it was a mistake\"", mine ? "\"He is doing the job\"" : "The White House declined to comment");
    } else if (t.k === "hill") {
      if (Po && Po.act && mine) ["R", "D"].forEach(function (p) { try { Po.act("praise", { target: p, by: "self", quiet: true, scale: 0.9 }); } catch (e) {} });
      if (C) C.impeach = clamp((C.impeach || 0) + (mine ? -16 : 12), 0, 100);
      if (!mine) hl("Vice President " + who.name + " meets Congress leaders alone", "Nobody would say what was discussed");
    } else {
      ev(mine ? { all: 1.6 } : { all: -0.8 });
      hl(mine ? "Vice President " + who.name + " walks out to the protesters" : "Vice President " + who.name + " marches with the protesters", "");
    }
    const line = t.gate === 1 ? "They heard me out, but you need to say something yourself or it won't last." : mine ? VPJOB[t.k].ok : VPJOB[t.k].bad;
    if (CBZ.cityPhoneNotify) { try { CBZ.cityPhoneNotify({ app: "messages", from: who.name, text: line }); } catch (e) {} }
  }
  // HIS LOYALTY TURNS. A President who is winning keeps him; one who is
  // sinking, or who leaves him in his chair, does not. Turned, he works for
  // the next President: himself.
  function vpDaily(d) {
    const r = rec("vp"), s = S(), h = seat(), Po = Pol(), who = person("vp");
    if (!r || r.dead || !h || !who || !Po || !Po.personLoyalty) return;
    if (!r.ideology) {                                               // your running mate: your own party's
      const con = (function () { try { return Po.congress(); } catch (e) { return null; } })();
      r.ideology = con && con.presParty === "R" ? (h01("vp:" + r.sid) < 0.7 ? "rep" : "nat") : (h01("vp:" + r.sid) < 0.7 ? "dem" : "soc");
    }
    const ap = h.rec && h.rec.approval != null ? +h.rec.approval : 50, st = (function () { try { return Pz().status() || {}; } catch (e) { return {}; } })();
    let dl = ap >= 55 ? 0.8 : ap >= 42 ? 0 : ap >= 30 ? -1.2 : -2.2;
    if (st.impeachDay != null) dl -= 2;
    if (s.vpUsed == null) s.vpUsed = d;
    if (d - s.vpUsed > 5) dl -= 1;
    if (dl) Po.personLoyalty(r, dl, r.trait === "loyal" ? 40 : 0);
    const l = loyaltyOf("vp");
    if (l >= 30 || (ap >= 45 && st.impeachDay == null) || d - (s.vpActed == null ? -9 : s.vpActed) < 2) return;
    s.vpActed = d;
    const n = s.vpActs = (s.vpActs | 0) + 1;
    const C = (function () { try { return Pz().politicsStore().congress; } catch (e) { return null; } })();
    if (l < 18 && CBZ.dissent && CBZ.dissent.stage && CBZ.dissent.stage() >= 3 && CBZ.dissent.plot) {
      try { CBZ.dissent.plot({ name: who.name, sid: who.sid, push: 6 }); } catch (e) {}
      emit("act", { verb: "leak", headline: "Vice President " + who.name + " seen with senior officers", sub: "The meeting was not on his schedule", news: true, breaking: true, reactions: [] });
    } else if (n % 2) {
      if (C) C.impeach = clamp((C.impeach || 0) + 10, 0, 100);
      emit("act", { verb: "defy", headline: "Vice President " + who.name + " is counting votes", sub: "Members of Congress say he called them himself", news: true, breaking: true, reactions: [] });
    } else {
      scandal(4); shock(-0.8);
      emit("act", { verb: "leak", headline: "White House leak traced to the Vice President's office", sub: "Staff were told to say nothing", news: true, breaking: false, reactions: [] });
    }
  }

  /* ---- THE HOUSE KNOWS HIM ------------------------------------------------------
     Owner: "it's like you're not actually president though you start in the
     pres chair." Everybody who works for him (presidency.js serves(): the
     office, the household, the Mansion's posts, the agents on a door, the
     motorcade's men) walked past him like a stranger on a pavement. Now the
     one nearest him, when he comes within a few metres, stops, turns to him
     and says one short thing over his head ("Mr. President." / "Sir."), the
     line picked by read.js (the same man always says the same thing). One at
     a time, a few seconds apart, each person once every few minutes; nobody
     while the detail is on alert, nobody to a man in a car. A walker who
     stops is the street's own turn-to-look (_faceT), so he stands aside for
     the President rather than walking through him.
     ------------------------------------------------------------------------------ */
  const ACK_R = 5.5, ACK_GAP = 3.5, ACK_AGAIN = 150;
  let ackAcc = 0, ackLast = -1e9;
  function ackVars() {
    const P = CBZ.player;
    const f = ((P && P.gender) || g.playerGender) === "f";
    return { title: f ? "Madam President" : "Mr. President", sir: f ? "ma'am" : "sir", Sir: f ? "Ma'am" : "Sir" };
  }
  function tickAck(dt) {
    ackAcc += dt;
    if (ackAcc < 0.25) return;
    ackAcc = 0;
    if (CLOCK - ackLast < ACK_GAP) return;
    const P = CBZ.player, Zp = Pz();
    if (!P || !P.pos || P.dead || P.driving || P._vehicle || P._aircraft || !Zp || typeof Zp.serves !== "function") return;
    const Pr = CBZ.protection;
    if (Pr && Pr.posture) { try { if (Pr.posture("president") !== "normal") return; } catch (e) {} }
    const L = CBZ.cityPeds; if (!L) return;
    const h = seat(), detailId = h ? "off_" + h.id : null;
    const px = P.pos.x, pz = P.pos.z, py = P.pos.y || 0;
    let best = null, bd = ACK_R;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      if (!p || p.dead || !p.pos || !p.group) continue;
      const dx = p.pos.x - px, dz = p.pos.z - pz;
      if (dx > bd || dx < -bd || dz > bd || dz < -bd) continue;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d >= bd || d < 0.6 || Math.abs((p.pos.y || 0) - py) > 1.6) continue;
      if (p._presAckAt != null && CLOCK - p._presAckAt < ACK_AGAIN) continue;
      if (p.rage || p.surrender || p.state === "fight" || p.state === "flee" || p.state === "surrender" || p._order || p.inCar) continue;
      // the ones who already talk to him: the Chief and the press secretary
      // in the office, and the agents walking at his shoulder
      if (p === W.chief || p === W.press || p === W.vp || p._presGuest) continue;
      if (detailId && p._protUnit === detailId && !p._protIndoor) continue;
      if (p._protRole === "gate") continue;        // the gate says it at the arch (protection.js)
      let who = null;
      try { who = Zp.serves(p); } catch (e) { who = null; }
      if (!who) continue;
      best = p; bd = d;
    }
    if (!best) return;
    ackLast = CLOCK;
    best._presAckAt = CLOCK;
    if (!best.controlled) best._faceT = Math.max(best._faceT || 0, 1.8);   // stops and turns to him
    else if (CBZ.cityPedFaceTo) { try { CBZ.cityPedFaceTo(best, px, pz, 1.6); } catch (e) {} }
    let said = false;
    if (CBZ.citySayTopic) { try { said = CBZ.citySayTopic(best, "serve", { vars: ackVars(), secs: 2.0, color: "#e8e2cf" }); } catch (e) { said = false; } }
    if (!said) say(best, ackVars().title + ".", 2.0);
  }

  // ---- TICK -----------------------------------------------------------------------
  let acc = 0;
  function tick(dt) {
    dt = dt || 0.016;
    CLOCK += dt;
    if (!playing()) return;
    hook();
    tickQuestion();                              // (also when he has just been put out of office)
    if (!seat()) { if (W.chief || W.press || W.vp) releaseOffice(); return; }
    // you were taken somewhere under a fade (the balcony, a door): he goes with you
    { const P0 = CBZ.player, q = P0 && P0.pos; if (q) { const jumped = VP.px != null && Math.hypot(q.x - VP.px, q.z - VP.pz) > 5 && !P0.driving && !P0._vehicle && !P0._aircraft; VP.px = q.x; VP.pz = q.z; if (jumped) tickVp(true); } }
    ensureStaffed();
    tickAck(dt);
    // the dismissed finish their line, then walk out (systems/leave.js)
    for (let i = OUT.length - 1; i >= 0; i--) {
      const o = OUT[i]; o.t += dt;
      // the shared brain walks him (CBZ.cityDismiss) out through the door;
      // past it (or if he never gets there) he is the leave layer's: off the
      // world the moment nobody can see him, never before
      if (!o.ped || o.ped.dead) { OUT.splice(i, 1); continue; }
      if (o.t < 0) continue;
      const done = o.to ? (o.t > 1 && Math.hypot(o.ped.pos.x - o.to.x, o.ped.pos.z - o.to.z) < 1.4) : o.t > 1.2;
      if (done || o.t > o.max) { sendOut(o.ped, "presstaff:dismissed", !o.walked); OUT.splice(i, 1); }
    }
    tickIn(dt);
    // A DEAD STAFFER STAYS DEAD: her desk, his chair, is empty from now on
    if (W.press && W.press.dead) { W.press = null; S().press = null; }
    if (W.chief && W.chief.dead) { W.chief = null; const c = rec("chief"); if (c) c.dead = true; }
    const r = office();
    // the Chief tells you the names when you come up to him
    const nm = S().nominee, P = CBZ.player;
    if (nm && W.chief && !W.chief.dead && W.greeted !== nm && P && P.pos && Math.hypot(P.pos.x - W.chief.pos.x, P.pos.z - W.chief.pos.z) < 4.5 && speakerFor(nm.role) && speakerFor(nm.role).body === W.chief) {
      W.greeted = nm;
      if (CBZ.sayLines) { try { CBZ.sayLines([{ by: W.chief, line: nomineeLine(nm) }], null); } catch (e) {} } else say(W.chief, nomineeLine(nm), 4);
    }
    acc += dt;
    if (acc < 0.5) return;
    acc = 0;
    tickPress();
    // in the office she comes to get you; anywhere else she goes alone
    // (never over somebody else's conversation: one question stands at a time,
    // and hers took the visitor's answers away from him)
    const Of = Ofc(), taken = VP.talking || !!(Of && Of.busy && Of.busy());
    if (!taken && !W.pressAsking && !(W.press && r && nearOffice(r) && pressAsk())) brief();
    needNames();
    const inOffice = r && nearOffice(r);
    const staffed = r && nearOffice(r, postR()), keep = r && nearOffice(r, postR() + 40);
    if (!keep && (W.chief || W.press || (W.vp && !VP.lent && !VP.job))) releaseOffice();
    tickVp();
    if (!inOffice) ringNames();
    // in the office, a Chief with names says them to your face; without him the phone rings
    else if (nm && !(speakerFor(nm.role) && speakerFor(nm.role).body)) ringNames();
    if (!staffed) return;
    // the one who walks in IS the Chief (or the press secretary): never two of her
    // (the office borrows the Chief for his own visit, lend(); a second Chief
    // is only here if that failed: he walks out, he does not blink out)
    if (aideVisiting()) {
      const ar = aideRole();
      if (ar === "chief" && W.chief) { sendOut(W.chief, "presstaff:chief"); W.chief = null; wentOut("chief"); }
      if (ar === "press" && W.press) { sendOut(W.press, "presstaff:press"); W.press = null; wentOut("press"); }
    }
    else if ((!W.chief || W.chief.dead) && !vacant("chief")) { W.chief = null; postChief(r); }
    if (!W.press && !vacant("press") && aideRole() !== "press") postPress(r);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(36.25, tick);

  CBZ.presidentStaff = {
    vacant: vacant,
    // the driver's record: his body is motorcade.js's door agent
    driverRecord: function () { const s = S(); return s.driver ? { name: s.driver.name, sid: s.driver.sid } : null; },
    person: person,
    has: function (role) { return !vacant(role); },
    // president_office.js: the Chief in the room walks over for his own visit, and out
    lend: lend, give: give, wentOut: wentOut, takeBack: takeBack, bodyOf: bodyOf,
    // the Vice President, and one word to anybody on the staff
    vpPlan: vpPlan, vpTask: vpTask, vpOpinion: vpOpinion, nudge: nudge, truth: truth, appoint: appoint, mint: mint,
    vpHere: function () { return W.vp; },
    dismiss: dismiss,
    dismissFace: dismissFace,
    nominee: function () { const n = S().nominee; return n ? { role: n.role, line: nomineeLine(n), names: n.names.map(function (c) { return { name: c.name, trait: c.trait, ideology: c.ideology || null }; }) } : null; },
    pick: pick,
    obedience: obedience, edge: edge, armyLean: armyLean, plotter: plotter,
    chiefStyle: chiefStyle, chiefWarning: chiefWarning,
    loyalty: loyaltyOf,
    wire: wire,
    former: function () { return (S().former || []).slice(); },
    audit: function () {
      const s = S(), out = { chief: !!W.chief, pressBody: !!W.press, vp: !!W.vp, vpAt: VP.at, vpJob: VP.job, vpTask: s.vpTask ? s.vpTask.k : null, press: s.press ? s.press.name : null, driver: s.driver ? s.driver.name : null,
        vacant: posts().filter(vacant), nominee: s.nominee ? s.nominee.role : null, former: (s.former || []).length, briefedToday: s.pressDay === day() };
      return out;
    },
    // tests
    _vpDaily: vpDaily, _vpReport: vpReport, _daily: daily, _tick: tick, _state: S, _hook: hook, _staff: ensureStaffed, _nominate: nominate, _ring: function () { W.ringAt = -1e9; ringNames(); },
  };
})();
