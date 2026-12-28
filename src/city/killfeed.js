/* ============================================================
   city/killfeed.js — central DEATH event bus + a Fortnite-style kill feed.

   Every death in the city (the player, a named ped, an ambient-crowd body)
   funnels through here with an ACCURATE cause ("airstrike", "car crash",
   "murder", "gunfire", "fall", "explosion", "police", ...) and the victim's
   real name, so the HUD can show "Dave Smith — airstrike". It works by
   WRAPPING the existing kill functions (cityKillPed) + the
   player-death path rather than editing every kill site — the originals are
   saved and called through, so all current behaviour is preserved; we only
   read the outcome and push one feed entry on a confirmed kill.

   This file owns the DATA (CBZ.cityRecentDeaths: {name, cause, t, you?,
   gang?, by?}, newest at the END, capped ~12) AND the on-screen renderer
   (#cityKillFeed, bottom of file). The old turf.js/hud.js #cKillFeed
   renderers were gutted to stubs in the living-world overhaul (69e83cd) —
   from then until the fourth-wall pass (4d1c46d) deaths only reached the
   phone news app, which is exactly the era of "the feed never shows".
   ============================================================ */
(function () {
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  // OWNER DIRECTION: the ONLY thing that pops on the HUD is the Fortnite-style
  // kill line — WHO killed WHO, and how (airstrike / plane crash / car / …).
  // Everything else that used to toast is already routed to the phone/logic.
  // Flip CITY_KILLFEED_HUD=false to silence the on-screen feed (data + phone
  // news still flow).
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.CITY_KILLFEED_HUD == null) CBZ.CONFIG.CITY_KILLFEED_HUD = true;

  CBZ.cityRecentDeaths = CBZ.cityRecentDeaths || []; // [{name, cause, t, you?, gang?, by?, n?, mass?}]
  const CAP = 12;                                    // keep only the freshest dozen
  // Area weapons kill crowds, not people one at a time: their dead are one
  // ROLL (below), never a corner line or a phone buzz per body.
  const AREA_CAUSE = /nuclear|airstrike|explosion|terrorist|bomb|blast|plane crash|collapse|crushed|buried|radiation|\bfire\b/;
  // what still earns a corner line in the city: one person, by your hand
  const PERSONAL_CAUSE = /murder|gunfire|beaten|car crash|execut|sanction|\bshot\b|hunted|stab|police|maul|eaten|bled out|venom|run down/;

  // generic names for the ambient instanced crowd (they carry no ped.name)
  const FIRST = ["Dave", "Sam", "Nina", "Cole", "Rosa", "Marco", "Lena", "Theo",
    "Priya", "Otis", "Gabe", "Suki", "Hank", "Mara", "Dion", "Bex", "Carl",
    "Yuki", "Rico", "Faye", "Glen", "Tova", "Ned", "Pia"];
  const LAST = ["Sutter", "Cruz", "Vega", "Okoro", "Banks", "Doyle", "Tran",
    "Reyes", "Stone", "Marsh", "Webb", "Costa", "Boyd", "Quinn", "Diaz",
    "Sava", "Hollis", "Vance", "Petrov", "Abara"];
  function crowdName() { const f = FIRST[(Math.random() * FIRST.length) | 0], i = (Math.random() * LAST.length) | 0; return CBZ.cityNamePair ? CBZ.cityNamePair(f, LAST, i) : f + " " + LAST[i]; }

  // is a 5★ AIR ATTACK live? (aircraft.js fields jets + missiles at wanted>=5).
  // The module keeps its gunship/missile state private, so feature-detect off
  // the only public signal that drives it: the star level.
  function airstrikeLive() { return ((g && g.wanted) | 0) >= 5; }

  const RAN = /run[\s-]?over|ran over|run down/i;
  // NORMALISE any raw cause string/opts into one clean human kill-feed label.
  function normCause(raw, opts) {
    opts = opts || {};
    if (opts.byCar) return "car crash";
    const s = String(raw == null ? "" : raw).toLowerCase();

    // ORDER MATTERS: more-specific causes win. "gunfire" contains "fire" and
    // "car bomb" contains "car", so bombs/explosions are tested BEFORE both the
    // vehicle and the bare-fire checks, and gunfire is word-bounded.
    // nuclear (city/strategic.js) — outranks even terrorism: the owner wants
    // the feed to read "X killed Y in a nuclear blast", not a generic label
    if (/nuclear|nuke|atomic/.test(s)) return "nuclear blast";
    // terrorism (bombs) — most specific
    if (/terror|suicide bomb|car bomb|\bbomb\b|\bc4\b|detonat/.test(s)) return "terrorist attack";
    // an aircraft going DOWN (distinct from a called-in airstrike ON you) — the
    // owner wants "X killed Y in a plane crash" as its own line. Tested before the
    // airstrike/car branches so "aircraft crash" never reads as either.
    if (/plane crash|aircraft crash|air crash|heli(copter)? crash|crash[\s-]?land|went down/.test(s)) return "plane crash";
    // airstrikes / missiles
    if (/airstrike|air strike|missile|gunship|jet\b|rocket|drone|raked/.test(s)) return "airstrike";
    // generic explosions / blasts / being set on fire
    if (/explos|blast|grenade|incinerat|\bfire\b|on fire|burn/.test(s)) return airstrikeLive() ? "airstrike" : "explosion";
    // gunfire / shootings (before vehicle, so "gunned down"/"shot" never reads as a crash)
    if (/headshot|drive[\s-]?by|\bgun|shot|shoot|sniped|capped|gunned/.test(s)) return "gunfire";
    // police (after gunfire so a gun cause stays "gunfire"; here it's a cop-attributed death)
    if (/police|\bcop\b|swat|officer|chopper/.test(s)) return "police";
    // run-over / vehicle
    if (/run[\s-]?over|run down|vehicular|crash|hit by|ran over|\bcar\b|traffic|\bbike\b|truck/.test(s)) return "car crash";
    // melee / blades / animals / environmental
    if (/execut/.test(s)) return "murder";
    if (/maul|bitten|\bbit\b|eaten|shark|megalodon|gored|savag/.test(s)) return "mauled";
    if (/venom|poison/.test(s)) return "venom";
    if (/drown/.test(s)) return "drowned";
    if (/bled out/.test(s)) return "bled out";
    if (/radiat/.test(s)) return "radiation";
    if (/starv|exhaust/.test(s)) return "exhaustion";
    if (/beat|melee|stomp|punch|knock|\bko\b|brawl|fist|stab|knif|slash|bludgeon/.test(s)) return "beaten";
    // falls
    if (/fall|fell|plummet|\bheight\b/.test(s) && !/falling|fallout/.test(s)) return "fall";
    if (s) return s.replace(/^(you were|killed by|killed in the|killed)\s*/, "").trim() || "killed";
    return "killed";
  }

  // push one entry; newest goes on the END (HUD reads slice(-5)). Capped front.
  function log(name, cause, opts) {
    opts = opts || {};
    const e = { name: name || "Someone", cause: cause || "killed", t: (CBZ.now || 0) };
    if (opts.you) e.you = true;
    if (opts.gang) e.gang = opts.gang;
    if (opts.ran) e.ran = true;                  // (under somebody's wheels: only then did he "run over" anybody)
    // Keep the scene and office at impact, before a ragdoll travels, a
    // president loses office, or another actor with the same name arrives.
    if (Number.isFinite(opts.x) && Number.isFinite(opts.z)) { e.x = opts.x; e.z = opts.z; }
    if (opts.crowd) e.crowd = opts.crowd;
    if (opts.place) e.place = opts.place;
    if (opts.ordered) e.ordered = opts.ordered;
    if (opts.cop) e.cop = true;
    if (opts.by === "You" && !opts.mass && g.mode === "city") e.president = opts.direct !== false && (opts.inOffice ?? !!CBZ.presidency?.seat?.());
    if (opts.by) e.by = opts.by;                 // the KILLER, for "X killed Y"
    // A MASS CASUALTY (entities/crowdstore.js): ONE entry carrying the count
    // (`n` new dead since the last word on it) and the event record `mass`
    // (dead, hurt, place, crowd, who did it) that newsroom.js phrases.
    if (opts.mass) { e.mass = opts.mass; e.n = opts.n | 0; }
    if (opts.roll) e.roll = opts.roll;
    const a = CBZ.cityRecentDeaths;
    a.push(e);
    if (e.president || e.ordered || e.mass?.president || e.mass?.ordered) {
      try { CBZ.news?.recordDeath?.(e); } catch (err) { /* retried by the ordinary newsroom poll */ }
    }
    if (a.length > CAP) a.splice(0, a.length - CAP);
    // Deaths stay available as diegetic city news. The population counter still
    // pulses immediately, while the old red/white kill prose never paints over
    // the world. Your own death is already communicated by the WASTED card.
    // City deaths only: a survival match is 99 eliminations in ten minutes and
    // routing those to the phone's news app would bury every real notification
    // the player has under a casualty list they are already watching happen.
    if (!e.you && !e.mass && !e.president && !e.ordered && g && g.mode === "city" && typeof CBZ.cityPhoneNotify === "function") {
      CBZ.cityPhoneNotify({
        app: "news",
        from: "City Desk",
        text: e.name + " was reported dead. Cause: " + e.cause + ".",
        tv: false,          // the TV counts the dead (newsroom.js), it does not read the roll
      });
    }
    return e;
  }

  /* ---- THE ROLL. A bomb kills many at once, and they are read out together: by name while they are few
     ("Ana Kim, Rex Delgado and Pia Sava"), else two of them and how many more ("Ana Kim, Rex Delgado and
     214 others"). First whoever he knows: his own men, whom he has met, a mayor, a shopkeeper.
     What dies as a body comes from the wrap below, the crowd's rows as one count (entities/crowdstore.js), who
     was at home and is nobody's body from city/residents.js. One event, one entry, for the corner, the phone,
     the television and the radio; it is said again when the number has grown.
       CBZ.cityRoll({ cause, x, z, n, names: [{name, rank}], byPlayer, by, place, mass })     */
  const ROLLS = []; let rollSeq = 0;
  const ALL_UP_TO = 4;
  const secs = function () { return (CBZ.now || 0) / 1000; };
  const famOf = function (c) { return /nuclear|radiat/.test(c) ? "nuke" : /plane crash/.test(c) ? "crash" : /collapse|crushed|buried/.test(c) ? "down" : "blast"; };
  function rollFor(o) {
    const t = secs(), f = o.mass && !AREA_CAUSE.test(o.cause) ? "mass:" + o.mass.id : famOf(o.cause);
    for (let i = ROLLS.length - 1; i >= 0; i--) {
      const r = ROLLS[i]; if (t - r.t1 > 40) continue;
      if (o.mass && r.crowds[o.mass.id]) return r;
      // (what a bomb brings down belongs to the bomb, whichever is told first)
      const late = r.f === "down" && /nuke|blast|crash/.test(f);
      if (r.f !== f && !late && !(f === "down" && /nuke|blast|crash/.test(r.f)) && !(r.f === "nuke" && f === "blast")) continue;
      if (/^mass:/.test(f)) continue;
      if (r.f !== "nuke" && o.x != null && r.x != null && Math.hypot(o.x - r.x, o.z - r.z) > 350) continue;
      if (late) { r.f = f; r.cause = o.cause; }
      return r;
    }
    const r = { id: "roll" + (++rollSeq), f: f, cause: o.cause, x: null, z: null, t0: t, t1: t, n: 0, street: 0, said: 0, words: 0, names: [], crowds: Object.create(null), place: null, byPlayer: false, by: null };
    ROLLS.push(r); if (ROLLS.length > 12) ROLLS.shift();
    return r;
  }
  CBZ.cityRoll = function (o) {
    o.cause = normCause(o.cause, null); const r = rollFor(o);
    r.t1 = secs(); if (r.x == null && o.x != null) { r.x = o.x; r.z = o.z; }
    if (o.byPlayer) r.byPlayer = true; if (o.by && o.by !== "You") r.by = o.by; if (o.place && !r.place) r.place = o.place;
    if (o.mass) { r.crowds[o.mass.id] = o.mass; o.names = o.mass.names; } else if (o.street) r.street++; else r.n += o.n == null ? 1 : o.n;
    for (const q of o.names || []) if (q && q.name && !(o.mass && r.names.some(function (w) { return w.name === q.name; }))) { r.names.push({ name: q.name, rank: q.rank | 0 }); if (r.names.length > 60) { r.names.sort(function (a, b) { return b.rank - a.rank; }); r.names.length = 40; } }
    return r;
  };
  // (a walker with a body is one of those the crowd store found out in the street: he counts once)
  function counted(r) { let dead = r.n, hurt = 0, spare = 0, top = null; for (const k in r.crowds) { const M = r.crowds[k]; dead += M.dead | 0; hurt += M.hurt | 0; spare += M.spare | 0; if (!top || (M.dead | 0) > (top.dead | 0)) top = M; } return { dead: dead + Math.max(0, r.street - spare), hurt: hurt, top: top }; }
  const commas = function (n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ","); };      // (toLocaleString loads a language the first time: a spike in the very frame)
  function listing(names, total) {
    const L = names.slice().sort(function (a, b) { return b.rank - a.rank; }).map(function (q) { return q.name; });
    if (!L.length) return total === 1 ? "1 person" : commas(total) + " people";
    if (total <= ALL_UP_TO && L.length >= total) { L.length = total; return total === 1 ? L[0] : L.slice(0, -1).join(", ") + " and " + L[total - 1]; }
    const k = Math.min(2, L.length, total - 1), m = total - k; return L.slice(0, k).join(", ") + " and " + commas(m) + (m === 1 ? " other" : " others");
  }
  function speak(r, last) {
    const c = counted(r), fresh = c.dead - r.said, who = listing(r.names, c.dead); if (!c.dead && !c.hurt) return;
    r.said = c.dead; r.hurtSaid = c.hurt; r.words++;
    const by = r.byPlayer ? "You" : r.by || null;
    if (c.dead === 1 && !c.top && r.names.length) { log(who, r.cause, { by: by }); r.one = true; return; }
    const N = CBZ.news, M = Object.assign({ family: r.f === "nuke" ? "nuke" : r.f, cause: r.cause, crowd: null, by: null }, c.top || {}, { id: r.id, dead: c.dead, hurt: c.hurt, byPlayer: r.byPlayer, names: r.names.length ? who : "" });
    if (!M.place) M.place = r.place || (N && N.where && r.x != null ? N.where(r.x, r.z) : null); if (M.x == null) { M.x = r.x; M.z = r.z; }
    const a = CBZ.cityRecentDeaths; for (let i = a.length - 1; i >= 0; i--) if (a[i].roll === r.id) a.splice(i, 1);
    log(who, r.cause, { by: by, n: Math.max(0, fresh), mass: M, roll: r.id });
    // the phone: the first word, and the last if there were more of them in the end
    if (c.dead && !(M.president && /^(shooting|car)$/.test(M.family)) && !M.ordered && (r.words === 1 || last) && typeof CBZ.cityPhoneNotify === "function") CBZ.cityPhoneNotify({ app: "news", from: "City Desk", tv: false, text: (N && N.massHeadline ? N.massHeadline(M) + ". " : "Killed: ") + who + "." });
  }
  CBZ.onAlways(46.9, function () {
    if (!ROLLS.length) return; if (!g || g.mode !== "city") { ROLLS.length = 0; return; }
    const t = secs();
    for (let i = ROLLS.length - 1; i >= 0; i--) {
      const r = ROLLS[i], idle = t - r.t1, c = counted(r);
      const incident = c.top && (c.top.ordered || c.top.president && /^(shooting|car)$/.test(c.top.family));
      const more = !r.words || c.dead >= r.said * 1.25 + 1 || c.hurt >= (r.hurtSaid | 0) * 1.5 + 5 ||
        incident && (c.dead !== r.said || c.hurt !== r.hurtSaid);
      if (more && (idle > 1.5 || t - Math.max(r.t0, r.at || 0) > 6)) { r.at = t; speak(r, false); }
      if (idle > 12 && !r.end) { r.end = true; if (r.words && c.dead !== r.said) speak(r, true); }
      if (idle > 45) ROLLS.splice(i, 1); else if (idle <= 12) r.end = false;
    }
  });
  // how well he knows him
  function rankOf(p) {
    if (p.companion || p.recruited || p.kind === "crew") return 5;
    if (p.nameKnown) return 4;
    if (Number.isInteger(p.frontierMayor) || /\b(mayor|governor|president|senator|sheriff)\b/i.test(p.job || "")) return 3;
    return p.vendor ? 2 : p._home || p.staffPost ? 1 : 0;
  }

  // EXPLICIT logger for any caller that already knows the victim + clean cause.
  // cause is normalised so callers can pass a raw reason string and still read clean.
  CBZ.cityLogDeath = function (name, cause, opts) {
    opts = opts || {}; if (RAN.test(cause || "")) opts.ran = true;
    const c = normCause(cause, opts), city = g && g.mode === "city";
    if (city && opts.mass) return CBZ.cityRoll({ cause: c, mass: opts.mass, x: opts.mass.x, z: opts.mass.z, byPlayer: opts.by === "You", by: opts.by, place: opts.mass.place });
    if (city && !opts.you && AREA_CAUSE.test(c)) return CBZ.cityRoll({ cause: c, x: opts.x, z: opts.z, names: [{ name: name, rank: 0 }], byPlayer: opts.by === "You", by: opts.by });
    return log(name, c, opts);
  };

  CBZ.killFeedReset = function () { CBZ.cityRecentDeaths.length = 0; ROLLS.length = 0; };

  // DIRECT "X killed Y" one-liner for modules that already know all three
  // parts. wildlife.js's hunting path has called this exact name since before
  // the bus existed — nothing ever defined it, so its guarded call was a
  // silent no-op and hunts never reached the feed. Defining it here plugs
  // that hole and gives future systems a one-call feed line.
  CBZ.cityKillFeed = function (by, name, cause, opts) {
    opts = opts || {};
    if (by) opts.by = by;
    // a null/absent name means an ANONYMOUS civilian victim (e.g. the occupants
    // of a downed ambient aircraft — airtraffic.js) — give them a generated
    // citizen name exactly like the instanced crowd gets, so the feed reads
    // "You killed Dave Smith (plane crash)", never a nameless "Someone".
    return CBZ.cityLogDeath(name || crowdName(), cause, opts);
  };

  // ---------- WRAP: named-ped kills (peds.js cityKillPed(ped, imp, cause)) ----------
  function hookPedKills() {
    if (typeof CBZ.cityKillPed !== "function") return false;
    if (CBZ.cityKillPed._kfWrapped) return true;
    const orig = CBZ.cityKillPed;
    CBZ.cityKillPed = function (ped, imp, cause) {
      // A witnessed homicide can remove the President inside the wrapped
      // call. Attribute this death to the office held at the instant of impact.
      const inOffice = g.mode === "city" && !!CBZ.presidency?.seat?.();
      const attacker = imp && imp.attacker, cmd = attacker && (attacker._cmdOrder || attacker._order);
      const targeted = cmd && cmd.target === ped && (cmd.kind === "attack" || cmd.kind === "kill");
      const ordered = ped && (ped._lineOrder || (targeted && inOffice ? "security" : null));
      const x = ped?.pos?.x, z = ped?.pos?.z;
      const wasDead = !ped || ped.dead;          // already dead → orig no-ops, don't double-log
      const r = orig.apply(this, arguments);
      if (!wasDead && ped && ped.dead) {
        imp = imp || {};
        // a deliberate PLAYER kill with a gun reads as "murder"; other gunfire stays "gunfire"
        // (peds.js & modshop.js pass attacker: playerActor alongside byPlayer: true — recognize that as You!)
        const attIsPlayer = !!(imp.attacker && (imp.attacker === CBZ.player || imp.attacker === CBZ.city?.playerActor || imp.attacker.isPlayer && imp.attacker.netKind !== "player"));
        const byPlayer = (imp.byPlayer !== false && (!imp.attacker || attIsPlayer)) || (imp.byPlayer === true && attIsPlayer);
        let label = normCause(cause, imp);
        if (label === "gunfire" && byPlayer) label = "murder";
        const by = byPlayer ? "You"
          : (imp.attacker && CBZ.cityActorLabel ? CBZ.cityActorLabel(imp.attacker, "feed") : null)
          || (imp.attacker && (imp.attacker.name || (imp.attacker.kind === "cop" && "Police")))
          || (label === "police" ? "Police" : null);
        const vicName = (CBZ.cityActorLabel && ped && (!ped.name || ped.kind === "cop" || ped.organization === "military"))
          ? CBZ.cityActorLabel(ped, "feed")
          : (ped.name || crowdName());
        if (CBZ.residents) { if (ped._res) CBZ.residents.gone(ped._res); else if (ped._leased || ped._home && ped._home.id) CBZ.residents.died(ped._leased || ped._home.id, ped.name); }
        if (g && g.mode === "city" && AREA_CAUSE.test(label)) CBZ.cityRoll({ cause: label, street: !!ped._crowd && !ped._res, x: ped.pos && ped.pos.x, z: ped.pos && ped.pos.z, names: [{ name: ped.name && / /.test(ped.name) ? ped.name : vicName === "Soldier" || vicName === "Police" ? "" : vicName, rank: rankOf(ped) }], byPlayer: byPlayer, by: by });
        else {
          const group = ped._mob && CBZ.mob?.group?.(ped._mob);
          const direct = !!(attIsPlayer || imp.byPlayer || (imp.car?.player && !CBZ.cityPaxAboard?.(imp.car)));
          log(vicName, label, { gang: ped.gang || null, by, x, z, ordered, direct, inOffice,
            crowd: group && ped.kind !== "cop" ? group.kind : null, place: group && group.place,
            ran: !!imp.ran || RAN.test(cause || "") });
        }
        if (ped._mob) ped._mobLogged = true;
      }
      return r;
    };
    CBZ.cityKillPed._kfWrapped = true;
    return true;
  }


  // ---------- WRAP: an officer a blast kills is on the roll with the others (shot, the incident tells of him)
  function hookCopKills() {
    if (typeof CBZ.cityHurtCop !== "function") return false;
    if (CBZ.cityHurtCop._kfWrapped) return true;
    const orig = CBZ.cityHurtCop;
    CBZ.cityHurtCop = function (cop, dmg, imp) {
      const inOffice = g.mode === "city" && !!imp?.byPlayer && !!CBZ.presidency?.seat?.();
      const was = !cop || cop.dead, r = orig.apply(this, arguments);
      if (!was && cop.dead && imp && g && g.mode === "city") {
        const c = imp.kind === "nuke" ? "nuclear blast" : imp.cause ? normCause(imp.cause, imp) : imp.shot || imp.wkey || imp.cal > 0 ? "gunfire" : "killed";
        if (AREA_CAUSE.test(c)) CBZ.cityRoll({ cause: c, x: cop.pos && cop.pos.x, z: cop.pos && cop.pos.z, names: [{ name: cop.name && / /.test(cop.name) ? cop.name : "", rank: cop.nameKnown ? 4 : 1 }], byPlayer: !!imp.byPlayer });
        else if (imp.byPlayer || imp.attacker) log(cop.name || "Officer", c, {
          by: imp.byPlayer ? "You" : imp.attacker?.name, inOffice, cop: true, ran: RAN.test(imp.cause || ""), x: cop.pos?.x, z: cop.pos?.z
        });
        if (cop._mob && (AREA_CAUSE.test(c) || imp.byPlayer || imp.attacker)) cop._mobLogged = true;
      }
      return r;
    };
    CBZ.cityHurtCop._kfWrapped = true;
    return true;
  }

  // ---------- HOOK: the PLAYER death (death.js cityKillPlayer(reason, imp)) ----------
  // We don't edit death.js — we wrap its public entry and read the cause/killer it
  // records (reason string + g._cityKiller, set ~6s before death in cityHurtPlayer).
  function hookPlayerDeath() {
    if (typeof CBZ.cityKillPlayer !== "function") return false;
    if (CBZ.cityKillPlayer._kfWrapped) return true;
    const orig = CBZ.cityKillPlayer;
    CBZ.cityKillPlayer = function (reason, imp) {
      const wasDead = CBZ.player && CBZ.player.dead;
      // capture the killer BEFORE orig runs (cityKillPlayer clears g._cityKiller),
      // honoring both explicit imp.attacker and the 6-second freshness window.
      const fresh = g && ((CBZ.now || 0) - (g._cityKillerT || 0)) < 6000;
      const killerActor = (imp && imp.attacker && typeof imp.attacker === "object") ? imp.attacker
        : (fresh && g && g._cityKillerActor) ? g._cityKillerActor : null;
      const killerStr = (imp && typeof imp.attacker === "string") ? imp.attacker
        : (fresh && g && typeof g._cityKiller === "string") ? g._cityKiller : null;
      const r = orig.apply(this, arguments);
      if (!wasDead && CBZ.player && CBZ.player.dead) {
        const label = normCause(reason || "", imp);
        let by = null;
        if (killerActor) {
          by = CBZ.cityActorLabel ? CBZ.cityActorLabel(killerActor, "feed") : (killerActor.name || (killerActor.kind === "cop" ? "Police" : null));
        } else if (killerStr && !/^(you were|killed|yourself)/i.test(killerStr)) {
          by = CBZ.cityActorLabel ? CBZ.cityActorLabel(killerStr, "feed") : killerStr;
        } else if (label === "police") {
          by = "Police";
        }
        if (by === "You") by = null;
        log("You", label, { you: true, by: by });
      }
      return r;
    };
    CBZ.cityKillPlayer._kfWrapped = true;
    return true;
  }
  // peds.js/death.js load before us in boot order (index.html), so
  // every hook lands on the first try today — but hook defensively and RE-TRY
  // any that miss, so a future script reshuffle degrades to a 250ms-late wrap
  // instead of a silently dead feed (the owner's exact bug class).
  function hookAllKillPaths() {
    const a = hookPedKills(), b = hookCopKills(), c = hookPlayerDeath();   // (crowd rows die through entities/crowdstore.js, which writes its own ledger entry)
    return a && b && c;
  }
  if (!hookAllKillPaths()) {
    let tries = 0;
    const iv = setInterval(function () { if (hookAllKillPaths() || ++tries > 40) clearInterval(iv); }, 250);
  }

  // ---------- light prune (cheap, no per-frame allocs): drop stale entries ----------
  const MAX_AGE = 22000;         // ms an entry can linger before it's pruned (CBZ.now is in ms)
  let pruneT = 0;
  CBZ.onAlways(47, function (dt) {
    if (!g || g.mode !== "city") return;
    pruneT -= dt; if (pruneT > 0) return;
    pruneT = 1.0;
    const a = CBZ.cityRecentDeaths, now = (CBZ.now || 0);
    if (!a.length) return;
    // entries are time-ordered (push appends newest) → drop from the front only
    let cut = 0;
    while (cut < a.length && (now - (a[cut].t || 0)) > MAX_AGE) cut++;
    if (cut > 0) a.splice(0, cut);
  });

  // ============================================================
  //  ON-SCREEN KILL FEED — the ONE popup the owner keeps: a Fortnite-style
  //  stack of "KILLER  killed  VICTIM  (method)" lines, newest on top, fading
  //  out. Top-right, tucked under the wanted/cash chrome so it never overlaps.
  // ============================================================
  const SHOW_MS = 5600;   // a line is visible this long after the kill
  const MAX_LINES = 4;    // never wallpaper the screen
  let feedEl = null, feedFP = "";
  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c];
    });
  }
  function ensureFeed() {
    if (feedEl) return feedEl;
    if (typeof document === "undefined" || !document.body) return null;
    const style = document.createElement("style");
    style.textContent =
      // Keep the stack quiet. Let the names and method carry the line.
      "#cityKillFeed{position:fixed;right:14px;top:150px;z-index:70;pointer-events:none;display:flex;" +
      "flex-direction:column;align-items:flex-end;gap:3px;font:700 11px/1.3 Inter,system-ui,Arial,sans-serif}" +
      "#cityKillFeed .kf{background:rgba(10,13,16,.71);border-radius:4px;" +
      "padding:3px 8px;color:#edf0f2;text-align:right;letter-spacing:.01em;text-shadow:0 1px 2px rgba(0,0,0,.55);" +
      "animation:kfLife " + SHOW_MS + "ms linear both}" +
      "#cityKillFeed .kf.roll{max-width:min(420px,76vw)}" +
      "#cityKillFeed .kf-by{color:#fff;font-weight:800}#cityKillFeed .kf-v{color:#9fb0bf;margin:0 4px}" +
      "#cityKillFeed .kf-t{color:#edf0f2;font-weight:700}" +
      "#cityKillFeed .kf-m{color:#c1cad1;margin-left:5px;font-size:.95em;font-weight:500}" +
      // one lifetime animation per row: pop in fast, hold, fade over the last
      // fifth of SHOW_MS. The renderer stamps each row's REAL age as a negative
      // animation-delay, so a row rebuilt mid-life (the list repaints whenever
      // the visible set changes) resumes at the right point instead of
      // restarting — the fade needs zero per-frame JS.
      "@keyframes kfLife{0%{opacity:0;transform:translateX(10px)}3%{opacity:1;transform:none}" +
      "80%{opacity:1}100%{opacity:0}}" +
      "@media(max-width:720px){#cityKillFeed{top:124px;font-size:10px}}" +
      // touch zone map (css/mobile.css): top-right is the money+wanted column —
      // the feed stacks BELOW it, clear of the tap targets.
      "body.touch #cityKillFeed{top:calc(170px + env(safe-area-inset-top,0px));right:calc(14px + env(safe-area-inset-right,0px))}" +
      "@media(max-width:560px) and (max-height:600px){body.touch #cityKillFeed{top:76px}}" +
      // (on its side the phone's right edge is FIRE, jump and the way out from 100 px down: beside the cash, then)
      "@media(max-height:480px){body.touch #cityKillFeed{top:calc(52px + env(safe-area-inset-top,0px));right:calc(152px + env(safe-area-inset-right,0px))}}" +
      // SURVIVAL HANGS IT UNDER THE PILLS. Every offset above is measured off
      // the CITY's top-right stack (cash, then the wanted bar, then room for a
      // situational pill) — but the disaster mode hides all of that and leaves
      // exactly one row up there: the alive count and the clock, top:18 and
      // ~46px tall. Against that, 170px is most of the way down a landscape
      // phone, which put the death lines across the middle of the water and
      // straight through the RISE button. These two rules re-hang the feed
      // ~10px under the pill row, in the gap the pills leave behind, and they
      // are last in the sheet so they beat body.touch at equal specificity.
      // The clamp is the other half of it: four lines is ~80px, and on the
      // shortest landscape phone the DIVE/RISE column (bottom:18 + two 72px
      // .tv-big pills + a 10px gap = 182px of the bottom edge) leaves barely
      // that. overflow:hidden against a height measured off THAT column means a
      // burst of deaths drops the OLDEST line — newest is first in the DOM, so
      // what gets clipped is the bottom of the stack — instead of the feed
      // growing down over a button the thumb needs. svh is the toolbars-SHOWN
      // height, which is the one really on the glass; vh is the fallback for
      // engines without it.
      // The max(46px, …) floor is insurance, not a layout: a viewport short
      // enough to drive the subtraction to zero would otherwise hide the feed
      // ENTIRELY, and a silent feed is a worse failure than two lines grazing a
      // button. No shipping phone is that short in landscape (an SE is 320),
      // so on real glass the calc always wins.
      "body.mode-survival #cityKillFeed{top:74px;overflow:hidden;" +
      "max-height:max(46px,calc(100vh - 268px));max-height:max(46px,calc(100svh - 268px))}" +
      "@media(max-width:820px){body.mode-survival #cityKillFeed{top:64px;" +
      "max-height:max(46px,calc(100vh - 258px));max-height:max(46px,calc(100svh - 258px))}}";
    document.head.appendChild(style);
    feedEl = document.createElement("div");
    feedEl.id = "cityKillFeed";
    feedEl.setAttribute("aria-live", "polite");
    document.body.appendChild(feedEl);
    return feedEl;
  }
  // "You killed Dave Smith" / "You ran over Sam Cruz" / "Police killed You · airstrike"
  function lineHTML(e) {
    const vic = esc(e.you ? "You" : e.name);
    const cause = e.cause || "killed";
    if (e.roll) return '<span class="kf-t">' + vic + '</span><span class="kf-m">' + esc(cause) + '</span>';      // (who died; "You killed" makes a score of it)
    if (e.by && e.by !== e.name) {
      const verb = cause === "car crash" && e.ran ? "ran over"
        : cause === "beaten" ? "beat down"
        : cause === "mauled" ? "mauled"
        : (cause === "explosion" || cause === "terrorist attack") ? "blew up"
        : "killed";
      let chip = "";
      if (verb === "killed" && /airstrike|crash|police|nuclear/.test(cause)) chip = ' <span class="kf-m">' + esc(cause) + '</span>';
      return '<span class="kf-by">' + esc(e.by) + '</span><span class="kf-v">' + verb + '</span><span class="kf-t">' + vic + '</span>' + chip;
    }
    // no attributed killer → environmental / unknown cause
    return '<span class="kf-t">' + vic + '</span><span class="kf-m">' + esc(cause) + '</span>';
  }
  // SURVIVAL RENDERS HERE TOO. modes/survival.js used to run a fifth parallel
  // kill channel (CBZ.pushKill into the prison objective panel) purely because
  // this renderer was gated to the city. It logs through CBZ.cityLogDeath now,
  // so the mode that is ENTIRELY about people dying gets the one sanctioned
  // popup instead of its own.
  CBZ.onAlways(47.5, function () {
    if (!g || (g.mode !== "city" && !CBZ.islandModeOn(g.mode)) || CBZ.CONFIG.CITY_KILLFEED_HUD === false) {
      if (feedEl && feedEl.childElementCount) { feedEl.innerHTML = ""; feedFP = ""; }
      return;
    }
    const a = CBZ.cityRecentDeaths, now = (CBZ.now || 0);
    // newest first, only the fresh ones, capped
    const show = [];
    // CITY (HUD purge 2026-09-27): only deaths YOU are part of. A stranger
    // dying three blocks away is the news app's business, not the screen's.
    const mine = g.mode === "city";
    for (let i = a.length - 1; i >= 0 && show.length < MAX_LINES; i--) {
      if (mine && !(a[i].you || a[i].by === "You")) continue;
      // NO SCOREBOARD FOR A MASSACRE (owner 2026-10-09: "it shows that you
      // killed. It's very dumb."). A nuke, an airstrike or a bomb is not a
      // duel: "You killed 18,000 people" in the corner turns the worst thing
      // in the game into a high score, and it lands at 0.5 s, before the
      // shock has even reached anyone. So the corner says who DIED (the roll:
      // names, and how many others), never "You killed"; the rest of it is
      // the personal: the man you shot, the car you hit, your own death.
      // Whitelist, not blacklist: a tower that falls on a man or the fire
      // that follows the flash logs as "crushed"/"fire"/"killed", and those
      // are the nuke's dead too.
      if (mine && !a[i].you && !a[i].roll && (a[i].mass || !PERSONAL_CAUSE.test(a[i].cause || ""))) continue;
      if (now - (a[i].t || 0) <= SHOW_MS) show.push(a[i]);
    }
    const fp = show.map(function (e) { return (e.by || "") + ">" + e.name + ":" + e.cause + "@" + e.t; }).join("|");
    if (fp === feedFP) return;                    // no change → no DOM churn
    feedFP = fp;
    const el = ensureFeed(); if (!el) return;
    el.innerHTML = show.map(function (e) {
      const age = Math.max(0, now - (e.t || 0)) | 0;   // resume kfLife mid-fade
      return '<div class="kf' + (e.you ? " you" : "") + (e.roll ? " roll" : "") + (e.by === "You" ? " dead" : "") +
        '" style="animation-delay:-' + age + 'ms">' + lineHTML(e) + "</div>";
    }).join("");
  });
})();
