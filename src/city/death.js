/* ============================================================
   city/death.js — cinematic WASTED deaths + hospital respawn, and the
   BUSTED → jail fade.

   The city is third-person already, so a death plays out in full view:
   a spinning ragdoll fling (physics.js integrates player._death in any
   non-escape mode), a hard shake, slow-mo, a blood burst, and a big
   WASTED title. Then the replay (city/kill_replay.js): who it was, with what,
   and the way it came. The card with his name stays until you are done with
   it: again, watch him, or respawn at the nearest hospital (lighter wallet,
   lower heat) — the run continues, GTA-style.

   The fling MATCHES the killing force (why: the body's flight should sell
   what hit it): cityHurtPlayer forwards the final damage of the killing
   blow, so a close shotgun blast hurls + spins you away from the shooter
   while bleeding out is a weak slump; headshots/run-overs carry their
   flags into CBZ.gore for the head-pop / road-smear treatments.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const g = CBZ.game;

  let overlay = null, titleEl = null, subEl = null;
  let respawnT = 0, dying = false, wastedT = 0, pendingWasted = null;
  let criticalShot = null, graveAt = -1e9;
  let finalDeath = false, finalDeathLine = "";   // permadeath: this death ends the run
  // the orbit cam is HELD a beat while the first-person gun-drop tumble plays
  // (fpsmode.js) so the weapon visibly falls from YOUR eye before the WASTED
  // replay pulls out to third person.
  let pendingDeathCam = null, deathCamHoldT = 0;
  // ---- THE CARD (deathCard below): who, with what, and nothing goes away by itself ----
  let card = null, cardUp = false, cardT = 0, titleT = 0, leaveT = 0, watching = false, killer = null, killerMax = 100, facts = null;

  // ---- UNIFIED ACTOR DISPLAY LABEL (WASTED screen, kill-cam HUD, killfeed) ----
  // Resolves EVERY actor shape in the game — battle/armyrealm soldiers, tanks,
  // aircraft, drones, beasts, city military/security/Secret Service/Bureau
  // agents, cops/SWAT/snipers/ranks, gang display names (never raw ID slugs),
  // wildlife, ocean sharks/megalodon, K9/guard/stray/pet dogs, vendors, VIPs,
  // remote players, and self — so nothing ever falls through to "a stranger"
  // or "[object Object]".
  const ROLE_NOUN_RE = /^(soldier|agent|aide|guard|security guard|bodyguard|gunsmith|pawnbroker|clerk|recruiter|bartender|banker|jeweler|shopkeeper|mechanic|dealer|doctor|medic|nurse|pilot|driver|officer|cop|sniper|counter-sniper|hitman|assassin|thug|bouncer|mercenary|militia|inmate)$/i;
  const BATTLE_ROLE = {
    rifleman: "soldier",
    mg: "heavy gunner",
    gunner: "gunner",
    sniper: "military sniper",
    marksman: "marksman",
    rpg: "rocket trooper",
    medic: "combat medic",
    officer: "military officer",
    militia: "militia fighter",
    pilot: "military pilot",
  };
  function capWord(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ""; }
  function titleCase(s) {
    return String(s || "").replace(/\b([a-z])/g, function (_, c) { return c.toUpperCase(); });
  }
  function indefArticle(phrase) {
    const s = String(phrase || "").trim();
    if (!s) return "";
    if (/^(a|an|the)\s/i.test(s)) return s;
    const useAn = /^([aeiou]|fbi\b|m1|m2|m3|m4|m11|m27|f-|ah-|fpv\b|rpg\b|at\b|apc\b|ifv\b|mrap\b|ss\b)/i.test(s)
      && !/^(uni|use|eu)/i.test(s);
    return (useAn ? "an " : "a ") + s;
  }
  function gangDisplayName(gangId) {
    if (!gangId || typeof gangId !== "string") return "";
    if (CBZ.cityGangs && CBZ.cityGangs.length) {
      for (let i = 0; i < CBZ.cityGangs.length; i++) {
        const gg = CBZ.cityGangs[i];
        if (gg && gg.id === gangId && gg.name) return gg.name;
      }
    }
    if (gangId === "player") {
      const pn = (g && g.playerGang && g.playerGang.name) || "";
      return pn || "";
    }
    if (/^militia/i.test(gangId)) return "the militia";
    // Skip raw internal slugs (e.g. "off_12", "saints") if the gang registry isn't loaded
    if (/_/.test(gangId) || gangId === gangId.toLowerCase()) return "";
    return gangId;
  }
  function battleUnitName(a) {
    if (a.def && a.def.name) return a.def.name;
    if (a.unitId && CBZ.unitKit && CBZ.unitKit.meta) {
      try { const mt = CBZ.unitKit.meta(a.unitId); if (mt && mt.name) return mt.name; } catch (e) {}
    }
    if (a.name) return a.name;
    if (a.drone) return "military drone";
    if (a.air) return "military aircraft";
    return "armored vehicle";
  }
  function securityJobLabel(raw, isBy) {
    const jb = String(raw || "").trim().toLowerCase().replace(/^(a|an|the)\s+/, "");
    if (!jb) return null;
    if (/^(close protection|protective detail|hired security|private security|security guard|security)$/.test(jb)) {
      return isBy ? "security" : "Security";
    }
    if (jb === "secret service") {
      return isBy ? "a Secret Service agent" : "Secret Service";
    }
    return null;
  }
  function actorLabel(a, style) {
    if (!a) return null;
    const isBy = !style || style === "by";
    const isFeed = style === "feed";
    if (typeof a === "string") {
      const s = a.trim();
      if (!s) return null;
      const secStr = securityJobLabel(s, isBy);
      if (secStr) return secStr;
      if (/^soldier$/i.test(s)) return isBy ? "a soldier" : "Soldier";
      if (/^the police$/i.test(s)) return isBy ? "the police" : "Police";
      if (isBy) return ROLE_NOUN_RE.test(s) ? indefArticle(s.toLowerCase()) : s;
      const clean = s.replace(/^(a|an|the)\s+/i, "");
      return capWord(clean);
    }
    if (typeof a !== "object") return null;
    // 1. Players (remote multiplayer vs local self)
    if (a.isPlayer) {
      if (a.netKind === "player" && a.name) return a.name;
      return isBy ? "yourself" : "You";
    }
    // 2. Battle / military vehicles, aircraft & drones
    if (a.vehicle || a.drone || (a.unitId && !a.name)) {
      const u = battleUnitName(a);
      return isBy ? indefArticle(u) : titleCase(u);
    }
    // 3. Dogs (pet / police K9 / gang guard / stray)
    if (a.kind === "dog") {
      if (a.name) return a.name;
      if (a.role === "k9") return isBy ? "a police K9" : "Police K9";
      if (a.role === "guard") {
        const gn = gangDisplayName(a.gang);
        if (gn) return isBy ? indefArticle(gn + " guard dog") : (gn + " Guard Dog");
        return isBy ? "a guard dog" : "Guard Dog";
      }
      const br = a.breed && !/^mutt$/i.test(a.breed) ? String(a.breed) : "";
      if (br) return isBy ? indefArticle(br.toLowerCase()) : titleCase(br);
      return isBy ? "a stray dog" : "Stray Dog";
    }
    // 4. Wildlife, ocean sharks/megalodon & battle beasts
    if (a.animal || a.beast || a.kind === "animal" || a.kind === "shark" || a.kind === "meg" || (a.species && !a.name)) {
      if (a.petName) return a.petName;
      const rawSp = (a.species && (a.species.name || a.species.id))
        || (a.meg ? "Megalodon" : a.kind === "shark" ? "Shark" : "wild animal");
      const sp = String(rawSp).replace(/_/g, " ").trim();
      const leg = a.legendary ? "legendary " : "";
      return isBy ? indefArticle(leg + sp.toLowerCase()) : titleCase(leg + sp);
    }
    // 5. Police / SWAT / SWAT Snipers
    if (a.swat || a.kind === "cop") {
      { const nm = CBZ.cityBadgeName ? CBZ.cityBadgeName(a) : ""; if (nm) return nm; }      // "Officer Walsh", "Police Chief Ruiz"
      if (a.copRank && a.copRank !== "patrol") {
        if (a.copRank === "chief") return isBy ? "the Police Chief" : "Police Chief";
        const rk = "Police " + capWord(a.copRank);
        return isBy ? indefArticle(rk) : rk;
      }
      return isBy ? "a police officer" : (isFeed ? "Police" : "Police Officer");
    }
    // 6. Battle / ArmyRealm infantry & mass-battle ghosts
    if (a.armyUnit || a.ghost || (a.force && !a.name) || (a.team && !a.name && (a.role || a.tier))) {
      const fObj = a.force;
      const fKey = String(typeof fObj === "string" ? fObj
        : (fObj && (fObj.name || fObj.id || fObj.roster)) || "").toLowerCase();
      const rKey = String(a.role || "").toLowerCase();
      const roleLbl = BATTLE_ROLE[rKey] || "";
      let lbl = "";
      // (a man of the country's own forces has a name on his chest; a rebel or an invader is what he fights as)
      const badge = /fbi|bureau|cia|agency/.test(fKey) ? "Agent" : /swat/.test(fKey) ? "SWAT Officer" : !/junta|rebel|militia|invad/.test(fKey) && !a.vehicle ? "Private" : "";
      if (badge && CBZ.cityBadgeName) { if (!a._rankWord) a._rankWord = badge; return CBZ.cityBadgeName(a); }
      if (/fbi|bureau/.test(fKey)) lbl = "FBI agent";
      else if (/cia|agency/.test(fKey)) lbl = "CIA operative";
      else if (/swat/.test(fKey)) lbl = "SWAT officer";
      else if (/junta|rebel|militia/.test(fKey)) lbl = roleLbl && roleLbl !== "soldier" ? ("rebel " + roleLbl) : "rebel soldier";
      else if (/invad/.test(fKey)) lbl = roleLbl && roleLbl !== "soldier" ? ("enemy " + roleLbl) : "enemy soldier";
      else lbl = roleLbl || (a.tier === "specops" ? "special forces operator" : a.tier === "elite" ? "elite soldier" : "soldier");
      return isBy ? indefArticle(lbl) : titleCase(lbl);
    }
    // 7. City ped-based soldiers & military garrison
    if (a.organization === "military" || a.job === "soldier" || a.milRank) {
      const tag = CBZ.cityBadgeName ? CBZ.cityBadgeName(a) : ""; if (tag) return tag;
      const nm = a.name && !ROLE_NOUN_RE.test(a.name) ? a.name : "";
      const rk = a.milRank ? capWord(a.milRank) : "";
      if (nm) return (rk ? rk + " " : "Soldier ") + nm;
      return isBy ? (rk ? indefArticle("military " + rk.toLowerCase()) : "a soldier") : (rk || "Soldier");
    }
    // 8. Counter-snipers, security & covert agents with hidden personal names
    if (CBZ.cityBadgeName && !(CBZ.cityPlainclothes && CBZ.cityPlainclothes(a))) { const nm = CBZ.cityBadgeName(a); if (nm) return nm; }
    if (!a.nameKnown && (a.nameKnown === false || a.kind === "security" || a.archetype === "security" || securityJobLabel(a.job, isBy))) {
      const secLbl = securityJobLabel(a.job, isBy);
      if (secLbl) return secLbl;
      if (a.organization === "agency" || /federal agent|bureau agent|cia officer|bodyguard/i.test(a.job || "")) {
        const jb = String(a.job || "federal agent").toLowerCase();
        return isBy ? indefArticle(jb.replace(/\b(cia|fbi)\b/g, function (x) { return x.toUpperCase(); })) : titleCase(jb).replace(/\b(Cia|Fbi)\b/g, function (x) { return x.toUpperCase(); });
      }
      if (a.kind === "security" || a.archetype === "security") {
        const jb = String(a.job || "").trim().toLowerCase();
        if (jb && /^(vault guard|sheriff's deputy|park ranger|ranger)$/.test(jb)) {
          return isBy ? indefArticle(jb) : titleCase(jb);
        }
        return isBy ? "security" : "Security";
      }
    }
    // 9. Named peds, gang members, vendors & VIPs
    if (a.name) {
      const nm = String(a.name).trim();
      if (ROLE_NOUN_RE.test(nm)) {
        return isBy ? indefArticle(nm.toLowerCase()) : titleCase(nm);
      }
      if (a.gang) {
        const gn = gangDisplayName(a.gang);
        if (gn && !isFeed) return nm + " of " + gn;
      }
      if (a.vipTitle && nm.toLowerCase().indexOf(String(a.vipTitle).toLowerCase()) !== 0) {
        return a.vipTitle + " " + nm;
      }
      return nm;
    }
    // 10. Structured role fallbacks (never "a stranger")
    if (a.job) {
      const secLbl = securityJobLabel(a.job, isBy);
      if (secLbl) return secLbl;
      return isBy ? indefArticle(String(a.job).toLowerCase()) : titleCase(a.job);
    }
    if (a.kind === "security") return isBy ? "security" : "Security";
    if (a.kind === "gang") return isBy ? "a gang member" : "Gang Member";
    if (a.kind === "inmate") return isBy ? "an inmate" : "Inmate";
    if (a.archetype && a.archetype !== "resident") return isBy ? indefArticle(String(a.archetype).toLowerCase()) : titleCase(a.archetype);
    return isBy ? (a.armed ? "a gunman" : "an attacker") : (a.armed ? "Gunman" : "Attacker");
  }
  CBZ.cityActorLabel = actorLabel;

  /* WHO IT WAS, BY NAME. On the street a man in a suit is "security" until you know him, and that is what stood over your own
     grave too: "Killed by security", "by an cia officer", "by a rebel soldier". Whoever kills you has a name: the one on his
     badge, his own, or the one he is given now and keeps. { name, what }: "Agent Hale", "Secret Service". */
  const SERVICE = [[/secret service|close protection|protective detail|counter-?sniper/, "Secret Service", "Agent"], [/\bfbi\b|bureau|federal agent/, "FBI", "Agent"], [/\bcia\b|intelligence|agency/, "CIA", "Agent"], [/undercover/, "Undercover police", "Officer"]];
  function whoIs(a) {
    if (!a) return null;
    if (typeof a === "string") { const s = actorLabel(a, "title"); return s ? { name: s, what: "" } : null; }
    if (a._whoName) return { name: a._whoName, what: a._whoWhat || "", him: a };      // (somebody of the host's, as he is called there: net/net.js)
    if (a === CBZ.player || a.isPlayer) return a.netKind === "player" && a.name ? { name: a.name, what: "Player", him: a } : { name: "You", what: "", self: true };
    if (a.vehicle || a.drone || a.animal || a.beast || a.species || /^(dog|animal|shark|meg)$/.test(a.kind || "")) return { name: actorLabel(a, "title") || "Animal", what: a.vehicle && a.nation ? titleCase(a.nation) : "", him: a };
    const job = String(a.job || "").trim().toLowerCase(), force = String(a.force && (a.force.name || a.force.id || a.force.roster) || a.force || "").toLowerCase();
    const own = String(a.name || a.data && a.data.name || "").replace(/\(.*\)/, "").trim(), real = own && !ROLE_NOUN_RE.test(own) && !/^(you|stranger)$/i.test(own) ? own : "";
    const org = [job, force, String(a.organization || "").toLowerCase()].join(" "), S = SERVICE.find(function (s) { return s[0].test(org); });
    const rebel = (a.armyUnit || a.ghost || a.force) && /junta|rebel|militia|invad/.test(force);
    let name = "", what = S ? S[1] : "";
    if (!rebel) {
      if ((a.armyUnit || a.ghost || a.team && (a.role || a.tier)) && !a._rankWord) a._rankWord = S ? S[2] : /swat/.test(force) ? "SWAT Officer" : "Private";
      name = CBZ.cityBadgeName ? CBZ.cityBadgeName(a) || "" : "";
      if (!name && S && CBZ.cityBadgeName) name = S[2] + " " + CBZ.cityBadgeName({ _rankWord: "x", name: a._ownName || real, _tagName: a._tagName }).slice(2);
    }
    if (!name) name = real || (a._ownName || (a._ownName = CBZ.townName ? CBZ.townName(Math.random(), Math.random(), a.gender === "f") : ""));
    if (S && !a._tagName) a._tagName = name.split(" ").pop();      // (the same man the next time)
    if (!what) {
      const gang = !rebel && gangDisplayName(a.gang);
      if (gang) what = gang;
      else if (a.swat || /^SWAT/.test(name)) what = "SWAT";
      else if (a.kind === "cop") what = "Police";
      else if (rebel) what = titleCase(String(actorLabel(a, "title") || "Rebel"));
      else if (a.armyUnit || a.ghost || a.organization === "military") what = "Army";
      else if (job && !/^(resident|civilian|unemployed|none)$/.test(job)) what = capWord(job);
      else if (a.vipTitle) what = a.vipTitle;
      else if (a.kind === "security") what = "Security";
    }
    if (what && name.toLowerCase().indexOf(what.toLowerCase()) >= 0) what = "";
    return { name: name || "Somebody", what: what, him: a };
  }
  function killerName(a) { const w = whoIs(a); return !w ? null : w.self ? "yourself" : w.him && !w.him.vehicle && !w.him.species && !w.him.animal && !w.him.beast && w.him.kind !== "dog" ? w.name + (gangDisplayName(w.him.gang) ? " of " + gangDisplayName(w.him.gang) : "") : actorLabel(a, "by"); }
  CBZ.cityWho = whoIs;

  // WITH WHAT, and from where: "M4 Carbine · headshot · 34 m", "ran you over · Sedan · 58 km/h"
  const CAL = /\b(\d+mm|ar|ak|smg|lmg|hmg|rpg|m\d+\w*|mp\d+|ump|scar|fn|sks|dmr|uzi|awp|pdw|m134|atgm|he|ap|at)\b/gi;
  function gunLabel(w) {
    if (!w) return "";
    const D = CBZ.weaponById && CBZ.weaponById(w), s = String(D && D.label || w).replace(/_/g, " ").toLowerCase();
    return titleCase(s).replace(CAL, function (x) { return /^\d+mm$/i.test(x) ? x.toLowerCase() : x.toUpperCase(); });
  }
  function carLabel(c) {
    const m = c.model && (c.model.name || c.model.label), k = String(c.kind || "").replace(/_/g, " ");
    return m || (/truck|ambulance|bus|taxi|van|police|heli|trolley|coach/i.test(k) ? titleCase(k) : "");
  }
  function howIt(w, imp, reason) {
    const L = [], r = String(reason || "").toLowerCase(), shot = imp && imp.shot, car = imp && imp.car, dist = shot && shot.total ? shot.total : imp && imp.dist;
    if (w && w.what) L.push(w.what);
    if (car && !shot) {
      L.push("ran you over"); if (!w || !w.car) { const m = carLabel(car); if (m) L.push(m); }
      if (imp.speed > 0) { const s = CBZ.speedRead ? CBZ.speedRead(imp.speed) : { n: Math.round(imp.speed * 2.237), unit: "mph" }; L.push(s.n + " " + String(s.unit).toLowerCase()); }
    } else if (shot && shot.shot && shot.kind !== "Bullet") { L.push(shot.kind); L.push(Math.max(1, Math.round(dist)) + " m"); }
    else if (isExplosionCause(r)) L.push("explosion");
    else if (shot && shot.shot || hitKind(null, r, null, null, null) === "bullet" || imp && imp.cal > 0) {
      const him = w && w.him, g = gunLabel(shot && shot.weapon || imp && imp.wkey || him && (him.weapon || him.wid)); if (g) L.push(g);
      if (imp && imp.headshot || shot && shot.headshot) L.push("headshot"); if (dist > 0) L.push(Math.max(1, Math.round(dist)) + " m");
    } else if (/stab|knife|blade|slash/.test(r) || imp && imp.kind === "blade") L.push("knife");
    else if (w && !w.self) {
      // (what the animal did, without saying again which it was)
      const v = r.replace(/^you were /, "").replace(/\s+by .*$/, "").replace(/^killed( in the street)?$|^bled out.*/, "").trim();
      if (v) L.push(/^beaten/.test(v) ? "beat you to death" : /^\w+ed$/.test(v) ? v + " you" : v);
    }
    if (/^bled out/.test(r)) L.push("you bled out");
    return L.join("  ·  ");
  }

  function buildOverlay() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.id = "cityWasted";
    overlay.style.cssText = "position:fixed;inset:0;z-index:55;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;pointer-events:none;font-family:Fredoka,system-ui,sans-serif;text-align:center;background:radial-gradient(ellipse at 50% 50%,rgba(40,0,0,0) 30%,rgba(20,0,0,.75) 100%)";
    titleEl = document.createElement("div");
    titleEl.style.cssText = "font-size:clamp(54px,12vw,140px);font-weight:700;letter-spacing:4px;color:#c9202a;text-shadow:0 6px 0 #5e070b,0 10px 26px rgba(0,0,0,.6);opacity:0;transition:opacity 1s ease,transform 1s ease;transform:scale(1.25)";
    subEl = document.createElement("div");
    subEl.style.cssText = "font-size:clamp(22px,3.4vw,34px);font-weight:600;letter-spacing:1px;text-shadow:0 3px 0 rgba(0,0,0,.45),0 4px 14px rgba(0,0,0,.55);opacity:0;transition:opacity 1.1s ease .4s";
    overlay.appendChild(titleEl); overlay.appendChild(subEl);
    document.body.appendChild(overlay);
  }
  function showOverlay(big, sub, color) {
    buildOverlay();
    titleEl.textContent = big; titleEl.style.color = color || "#c9202a";
    subEl.textContent = sub || ""; subEl.style.color = color || "#c9202a";
    // (over the card it stands at the top: what killed you is in the middle of the picture)
    overlay.style.justifyContent = cardUp ? "flex-start" : "center"; overlay.style.paddingTop = cardUp ? "calc(env(safe-area-inset-top, 0px) + 3vh)" : "";
    overlay.style.display = "flex";
    void overlay.offsetWidth;
    titleEl.style.opacity = "1"; titleEl.style.transform = "scale(1)";
    subEl.style.opacity = "1";
  }
  function hideOverlay() {
    if (!overlay) return;
    overlay.style.display = "none";
    titleEl.style.opacity = "0"; titleEl.style.transform = "scale(1.25)"; subEl.style.opacity = "0";
  }

  CBZ.cityDeathReset = function () { dying = false; respawnT = 0; wastedT = 0; pendingWasted = null; pendingDeathCam = null; deathCamHoldT = 0; hideCard(); killer = null; g._citySpecTarget = null; finalDeath = false; finalDeathLine = ""; g._cityGameOver = false; if (goCard) goCard.style.display = "none"; if (CBZ.killReplay) CBZ.killReplay.stop(); leaveT = 0; bare(false); hideOverlay(); if (CBZ.cityCam) CBZ.cityCam.death = null; if (CBZ.fpsDeathDropReset) CBZ.fpsDeathDropReset(); if (CBZ.eyes && CBZ.eyes.reset) CBZ.eyes.reset(); };

  // A hit is a FLINCH (systems/eyes.js CBZ.hitFlash), never a red screen.

  // ---- central player damage: armoured, survivable, with out-of-combat
  //      regen so a gunfight is a back-and-forth, not an instant death.
  //      The CITY player is tougher than an NPC: incoming damage is scaled
  //      down, and a headshot is brutal but SURVIVABLE from full health
  //      (it one-shots NPCs, not you), so a firefight is winnable. ----
  const CITY_DR = 0.6;           // fraction of incoming damage the player actually takes
  const HEADSHOT_FRAC = 0.6;     // a headshot deals up to 60% of max HP (not an instakill)

  // corpse-hit scratch (zero per-call allocation) for the wake-on-hit route below
  const _crpP = { x: 0, y: 0, z: 0 }, _crpD = { x: 0, y: 0, z: 0 };
  CBZ.cityHurtPlayer = function (dmg, fromX, fromZ, reason, headshot, attacker, nonlethal, hit) {
    const P = CBZ.player;
    // YOU DON'T LOSE PHYSICS WHEN YOU DIE: while dead (the WASTED / spectate
    // window) a round from an NPC no longer just vanishes — your corpse stays a
    // reactive ragdoll. Route the hit to the wake-on-hit hook so the body JERKS,
    // takes the impulse and accumulates a wound where it lands, then re-sleeps.
    // (No HP/regen/wound-model side effects — you're already down.)
    if (P.dead) {
      if (CBZ.cityCorpseHit && g.mode === "city" && CBZ.city && CBZ.city.playerActor) {
        let dx = 0, dz = 0;
        if (fromX != null && P.pos) { dx = P.pos.x - fromX; dz = P.pos.z - fromZ; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
        _crpP.x = P.pos ? P.pos.x : 0; _crpP.y = (P.pos ? P.pos.y : 0) + (headshot ? 1.95 : 1.1); _crpP.z = P.pos ? P.pos.z : 0;
        _crpD.x = dx; _crpD.y = 0; _crpD.z = dz;
        // scale the jolt to the round: a pistol nudges, a shotgun/blast tosses it.
        const f = nonlethal ? 3 : Math.min(20, 4 + (dmg || 6) * 0.16);
        try { CBZ.cityCorpseHit(CBZ.city.playerActor, _crpP, _crpD, f); } catch (e) {}
      }
      return;
    }
    if ((g.invuln || 0) > 0) return;
    // IN A HULL (a stolen tank, an armoured truck) the hull takes it: plate first, then her structure, and what gets
    // through reaches you (city/militaryvehicles.js cityVehicleArmorHit: null when you sit in none)
    const incoming = hit;
    const thru = CBZ.cityVehicleArmorHit ? CBZ.cityVehicleArmorHit(dmg, fromX, fromZ, reason, hit) : null;
    if (thru != null) { if (!(thru > 0) || P.dead) return; dmg = thru; headshot = false; hit = { kind: "blast" }; }
    // WHAT HE HOLDS UP: a riot shield, his fists, the wall between them (city/combat.js)
    else if (dmg > 0 && CBZ.cityGuardHurt) {
      const left = CBZ.cityGuardHurt(dmg, fromX, fromZ, reason, headshot, attacker, hit);
      if (!(left > 0)) { if (fromX != null && CBZ.eyes && CBZ.eyes.hitFrom) CBZ.eyes.hitFrom(fromX, fromZ, 0.2); return; }
      if (left < dmg) { dmg = left; headshot = false; }
    }
    // WHERE IT CAME FROM: a wedge on the rim pointing at the shooter (eyes.js),
    // on foot, at the wheel or at the stick alike. Nothing takes your camera.
    if (fromX != null && fromZ != null && dmg > 0 && CBZ.eyes && CBZ.eyes.hitFrom) {
      try { CBZ.eyes.hitFrom(fromX, fromZ, Math.min(1, dmg / 40)); } catch (e) {}
    }
    if (attacker) {
      // an ACTOR (has .pos, live rig, not a ghost, not local self) can be
      // SPECTATED after WASTED; any other object or string still resolves
      // cleanly through killerName() so g._cityKiller is ALWAYS a readable
      // display string (never "[object Object]" or "a stranger").
      const isObj = typeof attacker === "object";
      const canSpec = !!(isObj && attacker.pos && !attacker._netRig && !attacker.ghost && !(attacker.isPlayer && attacker.netKind !== "player"));
      g._cityKillerActor = canSpec ? attacker : null;
      g._cityKiller = killerName(attacker);
      g._cityKillerT = CBZ.now || 0;
    }
    // whoever is at you is kept from now on, should it come to a replay (city/kill_replay.js)
    if (CBZ.killReplay && dmg > 0 && attacker && attacker.group && !attacker.ghost) {
      CBZ.killReplay.watch(attacker.group, !!attacker.vehicle, 8);
      const c = incoming && incoming.car || attacker.inCar || attacker._occCar; if (c && c.group) CBZ.killReplay.watch(c.group, true, 8);
    }
    if (headshot) dmg = Math.max(dmg, (P.maxHp || 200) * HEADSHOT_FRAC);
    dmg *= CITY_DR;
    // Bumps and medium-speed traffic impacts can hurt badly, but should not
    // turn a scrape into a WASTED screen. Truly catastrophic hits opt out.
    if (nonlethal) dmg = Math.min(dmg, Math.max(0, P.hp - 1));
    // Protect the part that was hit. The legacy scalar still belongs to
    // modes which grant points without equipping an actual kit.
    if (P._armor > 0) {
      if (CBZ.cityArmorHit && (P._armorKit?.chest || P._armorKit?.head)) {
        dmg -= CBZ.cityArmorHit(dmg, headshot);
      } else {
        const a = Math.min(P._armor, dmg * (headshot ? 0.45 : 0.7));
        P._armor -= a; dmg -= a;
        if (P._armor <= 0 && CBZ.cityArmorBroke) CBZ.cityArmorBroke();
      }
    }
    const hpBefore = P.hp;
    P.hp -= dmg;
    P._hurtT = 3.5;                     // pause regen briefly, then it ramps back
    if (CBZ.hitFlash) CBZ.hitFlash(Math.min(1, dmg / 60));
    if (CBZ.shake) CBZ.shake(Math.min(0.4, 0.12 + dmg * 0.01));
    // THE BODY (systems/vitals.js): a fist dazes and can knock you out, a
    // round or a blade opens a bleed where it went in. A hit that runs the
    // number out puts you on the floor bleeding instead of killing you, unless
    // you were already down there. bodyHit true = vitals owns the outcome.
    // Only a lethal or grave wound needs a copy of the two poses. If vitals
    // keeps you alive, it is kept for that man's wounds only, while you bleed:
    // the round that kills you may have been the one of ten seconds ago.
    const kind = hitKind(hit, reason, fromX, fromZ, attacker);
    let shot = null;
    const grave = P.hp <= 0 || P.hp < (P.maxHp || 200) * 0.35 && (CBZ.now || 0) - graveAt > 600;
    if (grave && (attacker?.group || attacker?._netRig) && CBZ.killReplay && (incoming?.replay || kind === "bullet" || incoming?.shot)) {
      try {
        let info = incoming;
        if (!info?.origin && !info?.replay && !attacker.hostActor && !attacker.armyUnit && CBZ.actorMuzzle)
          info = {...info, origin:CBZ.actorMuzzle(attacker)};
        shot = CBZ.killReplay.capture(attacker, info, headshot); graveAt = CBZ.now || 0;
      } catch (e) { console.warn("[shot capture]", e); }
    }
    const handled = dmg > 0 && CBZ.vitals && bodyHit(kind, dmg, hit, headshot, fromX, fromZ, attacker);
    // Vitals may hold a downed player at one HP. Count only the loss that stuck.
    const hp = Math.max(0, P.hp);
    if (g.mode === "city" && CBZ.playLog?.damage && Number.isFinite(hpBefore) && hpBefore > hp) {
      try {
        // Hull penetration converts the wound into a blast. Preserve the incoming hit type.
        const cause = thru != null ? hitKind(incoming, reason, fromX, fromZ, attacker) : kind;
        logDamage(cause, reason, incoming, attacker, hpBefore - hp, hp);
      } catch (_) {}
    }
    if (handled) {
      if (!P.dead && (shot || P.hp <= 1)) { criticalShot = shot; if (shot) shot.headshot = !!headshot; }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return;
    }
    // the FINAL damage of the killing blow rides the impact: cityKillPlayer
    // scales the ragdoll fling from it (a close shotgun blast hurls you, a
    // pistol tap just drops you) and the headshot flag drives the head-pop gore.
    if (P.hp <= 0) {
      // ENVIRONMENTAL killing blow (explosion, fall, drowning, plane crash,
      // radiation, tornado, venom, car crash, etc.) with NO attacker: never
      // inherit a stale shooter from seconds earlier.
      if (!attacker) { g._cityKiller = null; g._cityKillerActor = null; }
      CBZ.cityKillPlayer(reason || "killed", { shot, fromX, fromZ, dmg, headshot, attacker: attacker || null,
        zone: hit && hit.zone, cal: hit && hit.cal, wkey: hit && hit.wkey, dist: hit && hit.dist, point: hit && hit.point,
        kind, car: incoming && incoming.car, speed: incoming && incoming.speed, boom: incoming && incoming.boom });
    }
  };

  // ============================================================
  //  THE PLAYER'S BODY — systems/vitals.js, the same one every man in the
  //  street has. The old private model here (a random-roll leg/arm wound, a
  //  "bleed" that was just hp ticking down, a limp scale written for physics)
  //  is gone: the round goes in WHERE it went in, bleeds at the rate that
  //  place bleeds, and you wrap it with a real roll of gauze or a medkit, or
  //  you bleed out. Speed (a shot leg, blood loss, groggy) and the grey
  //  closing sight are vitals' own; nothing here writes them.
  // ============================================================
  // Numeric codes shared with tools/phone-logs.mjs. Keep names, IDs and free text local.
  function logDamage(kind, reason, hit, a, loss, hp) {
    const r = typeof reason === "string" ? reason : "";
    const k = kind === "fist" ? 1 : kind === "blade" ? 2 : kind === "bullet" ? 3 : kind === "bite" ? 4 :
      hit?.kind === "blast" || isExplosionCause(r) ? 6 :
      /burn|on fire/i.test(r) ? 8 : /drown/i.test(r) ? 9 :
      hit?.car || /\brun (over|down)\b|\bcar\b|traffic|crash|came down hard|crushed by a tank/i.test(r) ? 5 :
      isImpactCause(r) ? 7 : r === "hit by a bottle" ? 10 : 0;
    const source = a?.isPlayer || a === CBZ.player || a?.netKind === "player" ? 5 :
      a?.kind === "cop" || a?.swat || r === "shot from a police chopper" ? 2 :
      a?.armyUnit || a?.organization === "military" || r === "raked by a gunship" ? 3 :
      a?._mob || a?._stormer || a?._pubRole || k === 10 ? 1 :
      a?.animal || a?.species || a?.beast || /^(dog|animal|shark|meg)$/.test(a?.kind) ? 6 :
      a?.vehicle ? 7 : a && typeof a === "object" ? 4 :
      k === 5 ? 7 : k === 7 || k === 8 || k === 9 ? 8 : 0;
    CBZ.playLog?.damage?.(k, source, loss, hp);
  }
  // what hit you: the caller says (peds.js, net), else the words and the reach
  function hitKind(hit, reason, fromX, fromZ, attacker) {
    if (hit && hit.kind) {
      const k = hit.kind;
      return k === "fist" || k === "blunt" || k === "kick" ? "fist" : k === "blade" || k === "stab" || k === "slash" ? "blade" : k === "bite" ? "bite" : k === "bullet" ? "bullet" : "other";
    }
    if (isExplosionCause(reason) || isImpactCause(reason)) return "other";
    const r = ("" + (reason || "")).toLowerCase();
    if (/car|boat|ship|traffic|crash|run over|run down|drown|starv|burn|fire|electr|shock|lava|tsunami|quake|tornado|debris|crush|radiat|venom|hypotherm|plane|aircraft|harpoon|sinkhole|crater|buried|rubble|broken roof|down the shaft|rammed|trampled/.test(r)) return "other";
    if (/stab|knife|blade|slash|shiv|machete/.test(r)) return "blade";
    if (/maul|bitten|\bbit\b|dog|shark|animal|gored|savag|eaten|megalodon|claw|orca|bear|wolf|lion/.test(r)) return "bite";
    if (/beat|punch|cage|brawl|fist|jumped in the dark|from behind|stomp|kick/.test(r)) return "fist";
    if (/shot|gun|drive-by|sniper|chopper|bullet|headshot|killed in the street|sprayed|ambush/.test(r)) return "bullet";
    if (attacker && typeof attacker === "object" && attacker.pos && fromX != null) {
      const P = CBZ.player;
      if (Math.hypot(fromX - P.pos.x, fromZ - P.pos.z) < 2.3) return "fist";
    }
    return "other";
  }
  const _bh = { zone: "", power: 0.6, weapon: "fist", heavy: false, by: null, dirX: 0, dirZ: 0, fromX: 0, fromZ: 0, point: null, kind: "", head: false, cal: 1, critical: false, noKill: true };
  function bodyHit(kind, dmg, hit, headshot, fromX, fromZ, attacker) {
    if (kind === "other") return false;
    const P = CBZ.player, V = CBZ.vitals;
    const wasDown = V.cuffable(P);
    const by = attacker && typeof attacker === "object" ? attacker : null;
    let dx = 0, dz = 0;
    if (fromX != null) { dx = P.pos.x - fromX; dz = P.pos.z - fromZ; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; }
    _bh.by = by; _bh.dirX = dx; _bh.dirZ = dz; _bh.fromX = fromX; _bh.fromZ = fromZ;
    _bh.point = hit && hit.point ? hit.point : null;
    if (kind === "fist") {
      // a fist never runs the number out: it knocks you out, and only a long
      // beating of you lying there kills (vitals counts those blows)
      if (P.hp < 1) P.hp = 1;
      _bh.zone = (hit && hit.zone) || (Math.random() < 0.55 ? "head" : "body");
      _bh.power = hit && hit.power != null ? hit.power : Math.min(1, 0.3 + dmg / 45);
      _bh.weapon = hit && hit.kind === "kick" ? "kick" : "fist";
      _bh.heavy = !!(hit && hit.heavy);
      const r = V.blunt(P, _bh);
      if (r === "knockdown" && !P.dead && !(P._kdGrace > 0) && CBZ.body && CBZ.body.knockdown && CBZ.city && CBZ.city.playerActor && !CBZ.body.busy(CBZ.city.playerActor)) {
        CBZ.body.knockdown(CBZ.city.playerActor, { dir: { x: dx, z: dz }, force: 6, t: 1.0 });
      } else if (r === "stagger") P.stun = Math.max(P.stun || 0, 0.16);
      return true;
    }
    // a round, a blade, teeth: a hole where it went in
    const runOut = P.hp <= 0;
    if (runOut && (wasDown || (V.recentCritical && V.recentCritical(P)))) return false; // already downed/critical: this one kills (the caller's WASTED)
    _bh.kind = kind === "blade" ? "stab" : kind;
    _bh.head = !!headshot;
    _bh.zone = (hit && hit.zone) || (headshot ? "head" : (() => { const u = Math.random(); return u < 0.3 ? "legs" : u < 0.5 ? "arms" : ""; })());
    // ONE PLACE for all of it, as anybody else gets (peds.js applyHit): the hole,
    // the bleed, the spray. Vitals used to roll a zone of its own, the hole was
    // put by another roll, the spray came out of the middle of you.
    if (!(_bh.point && _bh.point.x != null)) { _bh.zone = V.hitPoint(P, _bh.zone, dx, dz, _phP); _bh.point = _phP; }
    _bh.cal = hit && hit.cal ? hit.cal : 1;
    _bh.critical = runOut;
    V.wound(P, _bh);
    playerHole(kind, _bh, headshot, fromX, fromZ, dx, dz);
    if (P.dead) return true;
    if (runOut) P.hp = 1;                              // down, awake, bleeding: vitals holds you on the floor
    else if (!headshot && !V.cuffable(P)) P.stun = Math.max(P.stun || 0, 0.08 + Math.min(0.12, dmg / 400));   // the round rocks you a beat
    const sev = Math.min(1, dmg / ((P.maxHp || 200) * 0.5));
    if (P.pos) {
      _phD.x = dx; _phD.y = 0; _phD.z = dz;
      const hdir = dx || dz ? _phD : null, amt = 0.45 + sev * 0.55;
      if (kind === "bullet" && CBZ.gore && CBZ.gore.spray) CBZ.gore.spray(_bh.point, amt, hdir);
      else if (CBZ.goreImpact) CBZ.goreImpact(_bh.point.x, _bh.point.y, _bh.point.z, { dir: hdir, amount: amt, player: true, actor: P, blade: kind === "blade", mist: false });
    }
    return true;
  }
  // THE HOLE ON YOUR BODY, on the frame of the hit (systems/wounds.js): the
  // same entry hole, cloth hole and small blood ring every man in the street
  // gets, on your third-person rig, and mirrored onto your first-person arms
  // when it lands there.
  const _phP = { x: 0, y: 0, z: 0 }, _phD = { x: 0, y: 0, z: 0 }, _phO = { exact: true, head: false, cal: 1, melee: undefined, fromX: undefined, fromZ: undefined, dir: null };
  function playerHole(kind, bh, headshot, fromX, fromZ, dx, dz) {
    const P = CBZ.player;
    if (!CBZ.bodyWound || !CBZ.playerWoundActor || !P || !P.pos) return;
    _phO.head = !!headshot || bh.zone === "head";
    _phO.cal = bh.cal || 1;
    _phO.melee = kind === "blade" ? "blade" : kind === "bite" ? "bite" : undefined;
    _phO.fromX = fromX != null ? fromX : undefined; _phO.fromZ = fromZ != null ? fromZ : undefined;
    if (dx || dz) { _phD.x = dx; _phD.y = 0; _phD.z = dz; _phO.dir = _phD; } else _phO.dir = null;
    try { CBZ.bodyWound(CBZ.playerWoundActor, bh.point, _phO); } catch (e) { /* wounds off */ }
  }
  // a full dressing (a medkit, a medic, a night's sleep): every open hole
  // wrapped, some blood made back, and up off the floor if the bleeding was
  // what held you there
  CBZ.cityHealWounds = function () {
    const V = CBZ.vitals, P = CBZ.player;
    criticalShot = null;
    if (V && P) V.dress(P, { blood: 0.25 });
  };
  function clearPlayerFall() {
    const P = CBZ.player, ch = CBZ.playerChar;
    if (CBZ.bodyFall && CBZ.city && CBZ.city.playerActor) CBZ.bodyFall.clear(CBZ.city.playerActor);
    if (P) { P._offFeetT = 0; P._kdGrace = 0; }
    if (ch) {
      if (ch.fall) { ch.fall.on = false; ch.fall.phase = ""; ch.fall.hold = false; ch.fall.dead = false; }
      ch.koPose = false; ch.koT = 0;
      ch._mMy = ch._mMz = ch._mMx = ch._mMr = 0;
    }
  }
  const _injReset = CBZ.cityDeathReset;
  CBZ.cityDeathReset = function () {
    CBZ.killReplay?.stop(); criticalShot = null;
    if (_injReset) _injReset();
    clearPlayerFall();
    vDown = false;
    if (CBZ.vitals) CBZ.vitals.reset(CBZ.player);
    hospitalT = 0; deathStars = 0;
    if (CBZ.cityPoliceGrace) CBZ.cityPoliceGrace(20);   // a fresh life is not greeted by a gun-stop
    // mode swap / hard reset: never carry a missing head/limb into the next life
    if (CBZ.goreRestoreBody && CBZ.city && CBZ.city.playerActor) CBZ.goreRestoreBody(CBZ.city.playerActor);
    // a fresh life is a fresh body: the last one's holes stay with the last one
    if (CBZ.woundsForget && CBZ.playerWoundActor) CBZ.woundsForget(CBZ.playerWoundActor);
  };

  /* ---- THE CITY PLUGS ITS PLAYER INTO VITALS. Going down (knocked out,
     bled to collapse, or run out and bleeding) is the same knockdown the
     street already uses on you (physics.js lies you on your back while
     P._phys.down runs); the tick below holds you there for as long as vitals
     says you are down, and lets you up the moment it says you are not. */
  let vDown = false;
  if (CBZ.vitals && CBZ.vitals.on) {
    CBZ.vitals.on("city", {
      playerDown: function (on, o) {
        const P = CBZ.player;
        vDown = !!on;
        if (!on) {
          if (P._phys && P._phys.down > 0.25) P._phys.down = 0.25;
          P._kdGrace = Math.max(P._kdGrace || 0, 1.8);
          const ch = CBZ.playerChar;
          if (ch && ch.fall && ch.fall.on && !ch.fall.dead && CBZ.meleePoses && CBZ.meleePoses.getUp) CBZ.meleePoses.getUp(ch);
          return;
        }
        if (P.dead) return;
        const pa = CBZ.city && CBZ.city.playerActor;
        if (pa && CBZ.body && CBZ.body.knockdown) {
          let dir = null;
          const by = o && o.by;
          if (by && by.pos) { const dx = P.pos.x - by.pos.x, dz = P.pos.z - by.pos.z, l = Math.hypot(dx, dz) || 1; dir = { x: dx / l, z: dz / l }; }
          const t = Math.min((o && o.secs) || 2.0, 3.5);
          CBZ.body.knockdown(pa, { dir, force: 2, t, forceDown: true });
        }
        if (CBZ.shake) CBZ.shake(0.35);
      },
      playerKill: function (cause, o) {
        o = o || {};
        CBZ.cityKillPlayer(cause || "bled out", { shot: cause === "bled out" && criticalShot?.by === o.by ? criticalShot : null, fromX: o.fromX, fromZ: o.fromZ, dmg: 8, attacker: o.by || null, zone: o.zone, cal: o.cal, point: o.point });   // a weak slump, not a launch
      },
    });
  }
  CBZ.onUpdate(10.6, function () {
    if (g.mode !== "city" || !vDown) return;
    const P = CBZ.player; if (!P || P.dead) { vDown = false; return; }
    const V = CBZ.vitals;
    if (V && V.state(P) === "ok") {
      vDown = false;
      if (P._phys && P._phys.down > 0.25) P._phys.down = 0.25;
      return;
    }
    if (P._phys) P._phys.down = Math.max(P._phys.down || 0, 0.35);   // held on the floor until vitals releases
    P.sprint = false;
  });

  // ---- did an EXPLOSION kill us? (car blast / airstrike / missile) ----
  // All player blast damage in crashfx.js routes through ONE path with the
  // reason "caught in an explosion"; airstrikes/missiles share it. Match that
  // plus any obvious blast wording so the cinematic fires on every boom.
  function isExplosionCause(reason) {
    if (!reason) return false;
    const r = ("" + reason).toLowerCase();
    return r.indexOf("explos") >= 0 || r.indexOf("blast") >= 0 ||
           r.indexOf("airstrike") >= 0 || r.indexOf("missile") >= 0 ||
           r.indexOf("blown up") >= 0;
  }

  // ---- did a HARD IMPACT kill us? (a lethal fall, or a worded splat/crash) ----
  // physics.js routes fatal fall damage through cityHurtPlayer with reason "fell".
  // We also catch any obvious splat/impact wording so the gory crumple fires on
  // every ground-impact death, not just falls.
  function isImpactCause(reason) {
    if (!reason) return false;
    const r = ("" + reason).toLowerCase();
    // "falling debris", "falling building", "falling glass/masonry", "nuclear fallout",
    // and "the fall into the sinkhole" (the crater, the shaft: world/groundshaft.js
    // deathIn) have their own specific death lines and must
    // NOT be overwritten to "You hit the pavement".
    if (/falling|fallout|sinkhole|crater|broken roof|down the shaft/.test(r)) return false;
    return /\bfell\b|\bfall\b|\bsplat\b|\bimpact\b|\bpavement\b/.test(r);
  }

  /* WHO IS THROWN, AND WHO GOES DOWN. The street's own rule (peds.js
     cityKillPed): a blast, a car, a shotgun across a table and a fall throw a
     body, and the limp one takes it (ragdoll.js). Whoever is shot, stabbed,
     beaten, or bleeds or chokes to death goes down in the one collapse
     (bodyfall.js, through physics.js). Every death of YOURS used to go to the
     limp one: shot from behind you arched back toward the gun and folded up
     on your knees. A body that is off its feet already (in the air, in the
     water, prone, thrown by the car that is killing it) stays the limp one's. */
  function goesDown(reason, imp) {
    const P = CBZ.player, r = ("" + (reason || "")).toLowerCase();
    if (P._ragOn || P.prone || P._swim || P.grounded === false || isExplosionCause(reason) || isImpactCause(reason)) return false;
    if (CBZ.waterSubmergence && CBZ.waterSubmergence(P.pos.x, P.pos.y + 0.9, P.pos.z) > 0) return false;
    if (imp && imp.wkey === "shotgun" && (imp.dist != null ? imp.dist : 99) < 7) return false;
    return hitKind(null, r, imp && imp.fromX, imp && imp.fromZ, imp && imp.attacker) !== "other" ||
      /bled|venom|poison|starv|thirst|radiat|hypotherm|froze|heat|burn|fire|electr|shock|overdose|execut/.test(r);
  }

  // ============================================================
  //  PERMADEATH — dying and getting hurt are now DIFFERENT events.
  //  Getting shot down / beaten / run over is "critically hurt": you wake up
  //  at the hospital (the classic flow below). But an unambiguously FATAL end
  //  — a bullet through the skull, an explosion, hitting the pavement from a
  //  rooftop, or a scripted execution (imp.fatal, used by campaign scenes) —
  //  is the end of the story: the saved run is erased and the only way
  //  forward is a fresh start.
  //
  //  OPT-IN ONLY NOW (CBZ.CONFIG.CITY_PERMADEATH = true). As a default it was
  //  the harshest rule in the game hung on the most random causes: any
  //  headshot, any explosion (your OWN rocket into a wall), any fall off a
  //  kerb-high roof ERASED THE SAVE. A beginner's first mistake ended the
  //  whole run. Every death is the hospital by default: a bill, the gun in
  //  your hand, a dent in respect, and you are back on the street.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_PERMADEATH == null) CBZ.CONFIG.CITY_PERMADEATH = false;
  function isFinalCause(reason, imp) {
    if (!CBZ.CONFIG || CBZ.CONFIG.CITY_PERMADEATH !== true) return false;
    if (imp && imp.fatal) return true;                    // scripted executions opt in
    if (imp && imp.headshot) return true;                 // through the skull
    if (isExplosionCause(reason)) return true;
    if (isImpactCause(reason)) return true;               // the pavement always wins
    return ("" + (reason || "")).toLowerCase().indexOf("executed") >= 0;
  }

  // erase the run. g._cityGameOver gates worldstate's autosave so the wiped
  // slot can't be re-written by a 5s tick between here and the reload.
  function wipeSavedRun() {
    g._cityGameOver = true;
    try { localStorage.removeItem((CBZ.FRONTIER ? "CBZ_FRONTIER_WORLD_V2" : "CBZ_CITY_WORLD_V2")); } catch (e) {}
    try {
      if (CBZ.sqlitedb && CBZ.sqlitedb.saveWorld) CBZ.sqlitedb.saveWorld(null, "null");
    } catch (e) {}
    g.cityWorld = null; g.cityCampaign = null; g.cityCampaignPending = null;
  }

  let goCard = null;
  function showGameOverCard(line) {
    if (!goCard) {
      goCard = document.createElement("div");
      goCard.id = "cityGameOver";
      goCard.style.cssText = "position:fixed;inset:0;z-index:80;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;font-family:Fredoka,system-ui,sans-serif;text-align:center;background:rgba(6,2,2,.92)";
      goCard.innerHTML =
        "<div style='font-size:clamp(50px,10vw,120px);font-weight:700;letter-spacing:6px;color:#c9202a;text-shadow:0 6px 0 #5e070b,0 10px 26px rgba(0,0,0,.7)'>GAME OVER</div>" +
        "<div id='cityGameOverSub' style='font-size:clamp(18px,2.6vw,26px);color:#c9b9b9;max-width:640px;line-height:1.5'></div>" +
        "<button id='cityGameOverBtn' class='btn' style='margin-top:10px'>START A NEW LIFE</button>";
      document.body.appendChild(goCard);
      goCard.querySelector("#cityGameOverBtn").addEventListener("click", function () {
        wipeSavedRun();   // idempotent — belt and braces before the reload
        try { CBZ.playLog?.log("restart"); location.reload(); } catch (e) {}
      });
    }
    const sub = goCard.querySelector("#cityGameOverSub");
    if (sub) sub.textContent = line || "Your story ends here.";
    goCard.style.display = "flex";
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
  }

  // ---- are we under a ROOF (inside a building)? ----
  // Building floor/roof slabs are registered as CBZ.platforms (with `top`) AND
  // as CBZ.losBlockers meshes. Cheap test first: any platform whose footprint
  // covers us and whose top sits above head height = a ceiling overhead. Then a
  // single short up-ray against the LOS meshes as a backstop (covers roofs that
  // only exist as meshes). No per-frame cost — only runs once, on death.
  const _upRay = new THREE.Raycaster();
  const _upOrigin = new THREE.Vector3(), _upDir = new THREE.Vector3(0, 1, 0);
  function isIndoors(px, py, pz) {
    // overhead platform (floor/roof slab above the player)
    const plats = CBZ.platforms;
    if (plats) {
      const headY = py + 1.6;
      for (let i = 0; i < plats.length; i++) {
        const p = plats[i];
        if (p.top == null) continue;
        if (p.top > headY && p.top < py + 28 &&
            px >= p.minX && px <= p.maxX && pz >= p.minZ && pz <= p.maxZ) return true;
      }
    }
    // backstop: short up-ray hits a roof/ceiling LOS mesh
    const blk = CBZ.losBlockers;
    if (blk && blk.length) {
      _upOrigin.set(px, py + 1.5, pz);
      _upRay.set(_upOrigin, _upDir); _upRay.far = 26;
      const hit = CBZ.losRaycast ? CBZ.losRaycast(_upRay, blk) : _upRay.intersectObjects(blk, false);
      if (hit.length) return true;
    }
    return false;
  }

  // ---- WASTED ----
  const _ragP = { x: 0, y: 0, z: 0 }, _ragD = { x: 0, y: 0, z: 0 };   // ragdoll scratch
  let deathStars = 0;                 // the heat you died carrying (the bill reads it)
  CBZ.cityKillPlayer = function (reason, imp) {
    const P = CBZ.player;
    if (P.dead) return;
    criticalShot = null;
    /* WHO, AND THE REPLAY OF IT: taken now, before his gear falls, he is thrown out of his car or loses an arm. Named by the caller
       (vitals' bleed-out, a predator, a script), or else whoever hurt him in the last six seconds. */
    if (imp && imp.attacker) {
      const att = imp.attacker;
      g._cityKillerActor = typeof att === "object" && att.pos && !att.ghost && !att._netRig && !(att.isPlayer && att.netKind !== "player") ? att : null;
      g._cityKiller = killerName(att);
      g._cityKillerT = CBZ.now || 0;
    }
    const fresh = (CBZ.now || 0) - (g._cityKillerT || 0) < 6000;      // (CBZ.now is in milliseconds)
    const by = imp && imp.attacker || (fresh ? g._cityKillerActor || g._cityKiller : null);
    let film = imp && imp.shot || null;
    if (!film && CBZ.killReplay) {
      const boom = imp && (imp.boom || isExplosionCause(reason) && imp.fromX != null && { x: imp.fromX, y: P.pos.y + 0.7, z: imp.fromZ });
      try { film = CBZ.killReplay.capture(typeof by === "object" ? by : null, { car: imp && imp.car, boom: boom && Math.hypot(boom.x - P.pos.x, boom.z - P.pos.z) < 45 ? boom : null }, false); } catch (e) { console.warn("[replay capture]", e); }
    }
    P.dead = true; P.hp = 0; dying = true;
    // THE COST OF DYING, bounded. The manhunt closes and street respect takes
    // a dent (wanted.js); kills, crew, gang colors and the rest of your
    // progress survive. The gun in your hand is lost: under Inventory V2 it
    // already hit the pavement as a real pickup with the rest of your carried
    // gear (inventory.js's death wrap ran before us); without V2 it is simply
    // gone. The bill is charged at the hospital (respawn).
    deathStars = g.wanted | 0;
    if (CBZ.cityDeathPenalty) { try { CBZ.cityDeathPenalty(); } catch (e) {} }
    if (CBZ.currentWeaponId && CBZ.lockWeapon && !(CBZ.CONFIG && CBZ.CONFIG.INVENTORY_V2 !== false && CBZ.cityDropItem)) {
      try { CBZ.lockWeapon(CBZ.currentWeaponId); } catch (e) {}
    }
    // cinematic third-person replay: orbit the body (camera.js reads cityCam)
    if (CBZ.cityCam) CBZ.cityCam.death = { t: 0, ang0: Math.random() * 6.28 };

    // CINEMATIC EXTERIOR DEATH CAM: killed by an explosion while INSIDE a
    // building (and there is no replay of it) → first cut to a street-level shot looking back at the building +
    // the blast, hold a beat, THEN the normal orbit + fade-to-WASTED. Outdoor or
    // non-explosion deaths skip this and keep the stock behaviour.
    let extBeat = 0;
    if (!film && isExplosionCause(reason) && imp && imp.fromX != null &&
        CBZ.cityCam && CBZ.cityCam.death && CBZ.cityCam.beginExteriorDeathCam &&
        isIndoors(P.pos.x, P.pos.y, P.pos.z)) {
      extBeat = 1.5;
      CBZ.cityCam.beginExteriorDeathCam({
        bx: imp.fromX, bz: imp.fromZ, by: P.pos.y + 0.6,
        px: P.pos.x, pz: P.pos.z, dur: extBeat,
      });
    }
    if (CBZ.playerChar) CBZ.playerChar.group.visible = true;
    // WHO DIES AT THE WHEEL STAYS AT IT (vehicles.js), unless the car blows up
    // under him or goes under water with him
    let inSeat = false;
    if (P.driving && CBZ.cityDieAtWheel && !isExplosionCause(reason) && !/drown/i.test(String(reason || ""))) {
      const l = imp && imp.fromX != null ? Math.hypot(P.pos.x - imp.fromX, P.pos.z - imp.fromZ) : 0;
      inSeat = CBZ.cityDieAtWheel(l > 0.8 ? { x: (P.pos.x - imp.fromX) / l, z: (P.pos.z - imp.fromZ) / l } : null, imp && imp.headshot);
    }
    if (P.driving && CBZ.cityExitVehicle) { CBZ.cityExitVehicle(); }
    // THE GUN LEAVES YOUR HANDS (fpsmode.js): the first-person viewmodel
    // tumbles out of frame and a cosmetic world mesh of the weapon clatters
    // down beside the body (inventory untouched — it's back on respawn, and
    // it's not a cityDrop so nobody can walk off with it). When the FP tumble
    // plays, hold the orbit cam ~half a beat so the drop reads from YOUR eye
    // before the replay pulls out; the exterior blast cinematic keeps priority.
    const physicalDrop = !!(CBZ.CONFIG && CBZ.CONFIG.INVENTORY_V2 !== false && CBZ.cityDropItem);
    let fpDrop = false;
    if (CBZ.fpsDeathDrop) {
      fpDrop = CBZ.fpsDeathDrop();
      // Inventory V2 already placed the authoritative, lootable weapon model.
      // Retire fpsmode's second cosmetic copy immediately while preserving the
      // carried-gun release it performs on the corpse.
      if (physicalDrop && CBZ.fpsDeathDropReset) { CBZ.fpsDeathDropReset(); fpDrop = false; }
    }
    if (fpDrop && extBeat <= 0 && CBZ.cityCam && CBZ.cityCam.death) {
      pendingDeathCam = CBZ.cityCam.death;
      CBZ.cityCam.death = null;
      deathCamHoldT = 0.45;
    }
    // A LETHAL FALL / hard impact reads as a brutal SPLAT, not a high arcing
    // fling: you've already hit the ground at speed, so the body crumples at the
    // spot in a spreading blood pool instead of launching back into the air.
    const splatDeath = isImpactCause(reason);
    // THE FLING MATCHES THE KILLING FORCE: cityHurtPlayer forwards the final
    // damage of the killing blow on the impact (a close shotgun blast lands
    // ~3x a pistol tap; a car at speed more still), so a big hit HURLS the
    // body and spins it harder while bleeding out is just a weak slump.
    const fK = imp && imp.dmg != null ? Math.max(0.55, Math.min(2.2, imp.dmg / 55)) : 1;
    // and it flings AWAY from the shooter (jittered), not in a random direction —
    // the body's flight line tells you where the shot came from.
    const a = Math.random() * 6.28;
    let fx = Math.cos(a), fz = Math.sin(a);
    // a fall goes down along the line it was travelling, not a random one
    const fv = splatDeath && String(reason || "").indexOf("fell") >= 0 ? P._fellVel : null;
    P._fellVel = null;
    if (fv) { const hl = Math.hypot(fv.x, fv.z); if (hl > 0.2) { fx = fv.x / hl; fz = fv.z / hl; } }
    if (!splatDeath && imp && imp.fromX != null) {
      const ddx = P.pos.x - imp.fromX, ddz = P.pos.z - imp.fromZ, dl = Math.hypot(ddx, ddz);
      if (dl > 0.01) { fx = ddx / dl + (Math.random() - 0.5) * 0.5; fz = ddz / dl + (Math.random() - 0.5) * 0.5; }
    }
    // VERLET RAGDOLL (city/ragdoll.js): YOUR body flops for real too — the rig
    // takes the killing impulse point-blank, limbs drape down stairs/off ledges,
    // and the death cam orbits the PELVIS as it goes (ragdoll.js feeds player.pos
    // from the pelvis point each frame; camera.js already orbits player.pos).
    // When it engages, P._death collapses to a landed sentinel so physics.js's
    // spin-fling never fights the points. Falls back to the legacy fling cleanly.
    let ragged = false;
    const folds = !inSeat && !!CBZ.bodyFall && goesDown(reason, imp);
    if (!folds && !inSeat && CBZ.cityRagdoll && CBZ.playerChar && CBZ.city && CBZ.city.playerActor) {
      let mag = splatDeath ? 3.5 : Math.min(18, 5 + (imp && imp.dmg != null ? imp.dmg : 25) * 0.14);
      if (isExplosionCause(reason)) mag = 24;             // a blast LIFTS you
      _ragD.x = fx; _ragD.y = 0; _ragD.z = fz;
      _ragP.x = P.pos.x - fx * 0.25;
      _ragP.y = P.pos.y + (imp && imp.headshot ? 2.05 : 1.25);
      _ragP.z = P.pos.z - fz * 0.25;
      // a fall carries no blow: the body's own velocity is the whole story
      if (fv) { mag = 1; _ragD.x = fx * 0.1; _ragD.z = fz * 0.1; }
      ragged = CBZ.cityRagdoll(CBZ.city.playerActor, _ragP, _ragD, mag);
      if (ragged && fv && CBZ.ragdollVelocity) {
        /* The feet are already on the ground (physics.js stopped the root
           there); the rest of him is still doing the speed he fell at. The
           clamp at the feet folds him from the bottom up. Capped where the
           13-point solver still holds its stick lengths in one substep. */
        const vy = Math.max(-24, fv.y);
        CBZ.ragdollVelocity(CBZ.city.playerActor, fv.x, vy, fv.z);
      }
    }
    // spinning ragdoll fling (physics.js handles player._death in non-escape modes)
    const moving = Math.abs(performance.now() - (P._velAt || 0)) < 250;      // the stride you were in
    P._death = folds ? {
      vx: 0, vy: 0, vz: 0, landed: false, dir: { x: fx, z: fz }, force: imp && imp.fromX != null ? 6 : 1, cause: ("" + (reason || "")).toLowerCase(),
      run: moving ? { x: P._velX || 0, z: P._velZ || 0 } : null, fall: CBZ.bodyFall.roundOf(CBZ.city && CBZ.city.playerActor, imp, reason),
    } : inSeat ? { vx: 0, vy: 0, vz: 0, landed: true, begun: true } : ragged ? {
      // verlet owns the body — physics.js just idles in its landed branch
      vx: 0, vz: 0, vy: 0, spin: 0, spin2: 0, t: 0, landed: true, seed: Math.random() * 6.28,
    } : splatDeath ? {
      // no ragdoll slot: the body goes flat where it hit, along its own
      // travel. No hop off the pavement and no spin: nothing threw it.
      vx: fv ? fv.x * 0.3 : 0, vz: fv ? fv.z * 0.3 : 0,
      vy: 0, spin: 0, spin2: 0,
      t: 0, landed: false, seed: Math.random() * 6.28,
    } : {
      vx: fx * (3 + Math.random() * 3) * fK, vz: fz * (3 + Math.random() * 3) * fK,
      vy: Math.min(11.5, (6 + Math.random() * 3) * (0.7 + 0.4 * fK)),
      spin: (Math.random() * 2 - 1) * 7 * (0.7 + 0.5 * fK),
      spin2: (Math.random() * 2 - 1) * 5 * (0.7 + 0.5 * fK),
      t: 0, landed: false, seed: Math.random() * 6.28,
    };
    if (P._phys) { P._phys.air = false; P._phys.down = 0; P._phys.kx = P._phys.kz = 0; P._phys._downEl = 0; }
    if (!folds && !inSeat) clearPlayerFall();              // (down on the floor already, he dies lying there)
    if (CBZ.shake) CBZ.shake(splatDeath ? 1.9 : Math.min(1.8, 0.85 + 0.35 * fK));
    if (CBZ.sfx) CBZ.sfx("ko");
    // a blast death plays at full speed: the body is thrown by the blow, fast.
    // Slow motion there read as a slow, dumb tip-over (owner, 2026-10-13).
    if (CBZ.doSlowmo && !isExplosionCause(reason)) CBZ.doSlowmo(splatDeath ? 0.55 : 0.5);
    if (CBZ.doHitstop && splatDeath) CBZ.doHitstop(0.2);
    let gdir = imp && imp.dir ? { x: imp.dir.x || 0, z: imp.dir.z || 0 }
      : (imp && imp.fromX != null ? { x: P.pos.x - imp.fromX, z: P.pos.z - imp.fromZ } : null);
    if (splatDeath && CBZ.cityImpactSplat) {
      // the gory landing splat (blood pool + crimson sheet + gibs + bone-crunch),
      // seated right where the body hits. cityImpactSplat itself calls CBZ.gore.
      CBZ.cityImpactSplat(P.pos.x, P.pos.y + 0.6, P.pos.z, { player: true, speed: P._fellSpeed || 24, dir: gdir, vel: fv });
    } else if (CBZ.gore) {
      // what the round or the blast does to your body it does there, as to
      // anybody's (respawn hands the rig back whole: goreRestoreBody). The
      // burst scales with the killing force; a run-over drags a smear.
      const ranOver = ("" + (reason || "")).toLowerCase().indexOf("run over") >= 0;
      const isBoom = isExplosionCause(reason);
      CBZ.gore(P.pos.x, P.pos.y + 1.0, P.pos.z, {
        dir: gdir, amount: Math.min(2, 1.05 + fK * 0.35), player: true,
        actor: (CBZ.city && CBZ.city.playerActor) || (CBZ.playerActor ? CBZ.playerActor() : null),
        imp: imp || null, cause: reason || "",
        head: !isBoom && !!(imp && imp.headshot), explosion: isBoom,
        smear: ranOver, smearLen: ranOver ? 3 + fK * 2.5 : 0,
      });
    }
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
    // the one who did it, while he stands on the map: he can be watched afterwards
    const killerLine = g._cityKiller && fresh ? g._cityKiller : null;
    killer = g._cityKillerActor && fresh && specValid(g._cityKillerActor) ? g._cityKillerActor : null;
    // YOU are a body on their ledger too
    if (killer && !killer.isPlayer) killer.bodies = (killer.bodies | 0) + 1;
    // tell crowd.js to NOT park this killer off-map while you are dead (its
    // park-on-death sweep would otherwise banish a crowd-pool killer to (-4000),
    // leaving the camera orbiting empty space). Lives until respawn.
    g._citySpecTarget = killer;
    function formatReasonLine(r) {
      if (!r) return "You died";
      const s = String(r).trim();
      const lo = s.toLowerCase();
      if (/^you\s/.test(lo)) return capWord(s);
      if (lo === "plane crash") return "You died in a plane crash";
      if (lo === "car crash") return "You died in a car crash";
      if (lo === "underwater blast") return "You were caught in an underwater blast";
      if (lo === "explosion") return "You were caught in an explosion";
      if (lo === "radiation sickness") return "You died of radiation sickness";
      if (lo === "electrified fence") return "You were electrocuted by an electrified fence";
      if (/venom$/.test(lo)) {
        const sp = s.replace(/\s*venom$/i, "").trim();
        return sp && !/^venom$/i.test(sp) ? ("You died from " + sp.toLowerCase() + " venom") : "You died from venom";
      }
      if (/^(bled out|starved|collapsed|drowned|jumped from|crashed|died of|fell\b)/.test(lo)) return "You " + s;
      return "You were " + s;
    }
    const line = killerLine ? (killerLine === "yourself" ? "You killed yourself" : ("Killed by " + killerLine))
      : splatDeath ? "You hit the pavement"
      : formatReasonLine(reason);
    let who = whoIs(by);
    if (!who && imp && imp.car) { const n = carLabel(imp.car); if (n) who = { name: n, what: "", car: true }; }      // (nobody at the wheel)
    if (who && who.him && who.him.nameKnown === false) who.him.nameKnown = true;      // (you know him now)
    facts = { name: !who || who.self ? line : who.name, how: who ? howIt(who, Object.assign({}, imp, { shot: film && film.shot ? film : null }), reason) : "" };
    // PERMADEATH split: a truly fatal end skips the hospital line (and the card:
    // there is nothing after this) and routes the
    // post-title beat to the GAME OVER card instead of respawn().
    finalDeath = isFinalCause(reason, imp);
    if (finalDeath) { finalDeathLine = line; killer = null; g._citySpecTarget = null; }
    pendingWasted = finalDeath ? line : null;
    // without a replay the card waits ~1.8 s so the fall plays out first; behind
    // the exterior cinematic it waits until the street shot has done its job.
    wastedT = extBeat > 0 ? (extBeat + 0.6) : 1.8;
    respawnT = 4.6 + wastedT;                 // (a final death only: any other waits for you)
    g._cityKiller = null; g._cityKillerActor = null;
    cardUp = watching = false; leaveT = 0; titleT = 2.6; jumpWas = true; bare(true);
    if (film && CBZ.killReplay.begin(film, facts)) {
      pendingDeathCam = null;
      if (CBZ.cityCam) CBZ.cityCam.death = { t: 0, ang0: Math.random() * 6.28 };
      wastedT = 0.15; respawnT = 2.4;
    }
  };

  /* ============================================================
     THE CARD. Who it was and with what, and three things to do: see it again, watch him as he is now, get up. It stood for two
     seconds, a tap anywhere took it away, and then came the hospital: nobody could read who had shot him. Nothing here goes
     away by itself any more. The last picture of the replay (or the man himself) stays behind it.
     ============================================================ */
  // a killer is watchable while it still exists on the map: not culled, not parked
  // off-map in the crowd pool, and its rig still parented.
  function specValid(k) { return !!(k && k.pos && !k.culled && !k._parked && !k.ghost && k.group && k.group.parent); }
  function canWatch() { const P = CBZ.player; return specValid(killer) && Math.hypot(killer.pos.x - P.pos.x, killer.pos.z - P.pos.z) < 260; }
  // the glass is his who is alive: no stick, no radar, no gun bar over it (css/city.css)
  function bare(on) { if (document.body) document.body.classList.toggle("city-dead", on); }
  function buildCard() {
    if (card) return;
    const el = function (tag, cls, on) { const e = document.createElement(tag); if (cls) e.className = cls; on.appendChild(e); return e; };
    const box = el("div", "", document.body); box.id = "deathCard";
    const text = el("div", "dc-who", box), name = el("b", "", text), how = el("span", "", text), bar = el("i", "dc-hp", text), hp = el("u", "", bar), row = el("div", "dc-do", box);
    const button = function (word, key, fn, cls) { const b = el("button", cls || "", row); b.type = "button"; b.textContent = CBZ.touchMode ? word : word + " [" + key + "]"; b.addEventListener("click", function () { b.blur(); fn(); }); return b; };
    card = { box: box, name: name, how: how, bar: bar, hp: hp, again: button("Replay", "R", replayAgain), watch: button("Watch", "F", watchKiller), go: button("Respawn", "Space", leave, "dc-go") };
  }
  function showCard() {
    buildCard(); cardUp = true; cardT = 0;
    if (titleT > 0) showOverlay("WASTED", "", "#c9202a");
    card.name.textContent = facts ? facts.name : ""; card.how.textContent = facts ? facts.how : ""; card.how.style.display = facts && facts.how ? "" : "none";
    card.box.style.display = "flex"; cardLook();
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} }
  }
  function hideCard() { cardUp = watching = false; if (card) card.box.style.display = "none"; if (CBZ.cityCam && CBZ.cityCam.death) CBZ.cityCam.death.spectate = null; }
  function cardLook() {
    const R = CBZ.killReplay;
    card.again.style.display = R && R.active() ? "" : "none";
    card.watch.style.display = !watching && canWatch() ? "" : "none";
    card.bar.style.display = watching ? "" : "none";
    if (watching) { const u = Math.max(0, Math.min(1, (killer.hp || 0) / (killerMax || 1))); card.hp.style.width = (u * 100).toFixed(0) + "%"; card.hp.style.background = u > 0.5 ? "#6fd36a" : u > 0.22 ? "#ffc545" : "#ff5a4a"; }
  }
  function replayAgain() {
    const R = CBZ.killReplay; if (!cardUp || leaveT > 0 || !R || !R.active()) return;
    hideCard(); hideOverlay(); titleT = 0; R.again();
  }
  function watchKiller() {
    if (!cardUp || watching || leaveT > 0 || !canWatch()) return;
    watching = true; titleT = 0; hideOverlay();
    // cops & remote players carry only .hp (no .maxHp) — use their real full HP
    killerMax = killer.maxHp || (killer.kind === "cop" ? (killer.swat ? 120 : 90) : (killer.netKind === "player" ? 200 : (killer.hp || 100)));
    if (CBZ.killReplay) CBZ.killReplay.show(false);
    if (CBZ.cityCam) { CBZ.cityCam.death = CBZ.cityCam.death || { t: 0, ang0: Math.random() * 6.28 }; CBZ.cityCam.death.spectate = killer; }
    cardLook();
  }
  function leave() {
    if (!cardUp || leaveT > 0) return;
    hideCard(); hideOverlay(); leaveT = 0.45;
    if (CBZ.eyes && CBZ.eyes.close) CBZ.eyes.close(0.4);       // THE FINAL FADE: the only place the eyes close (systems/eyes.js)
  }
  CBZ.cityRespawnNow = leave;
  let jumpWas = false, lookT = 0;
  // (a pad has no Space to press: its jump, once a press)
  function padJump() { const j = !!(CBZ.keys && CBZ.keys[" "]), now = j && !jumpWas; jumpWas = j; return now; }
  function cardTick(dt) {
    cardT += dt;
    if (titleT > 0 && (titleT -= dt) <= 0) hideOverlay();
    if ((lookT -= dt) <= 0) {
      lookT = 0.25;
      if (watching && !canWatch()) { watching = false; CBZ.cityCam.death.spectate = null; if (CBZ.killReplay) CBZ.killReplay.show(true); }      // (he is gone: back to the last picture)
      cardLook();
    }
    if (padJump() && cardT > 0.6) leave();
  }
  addEventListener("keydown", function (e) {
    if (!cardUp || g.mode !== "city" || g.state !== "playing" || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = String(e.key || "").toLowerCase(), c = k === "r" ? "KeyR" : k === "f" ? "KeyF" : e.code || "", go = c === "Space" || c === "Enter" || k === "enter";
    if (!go && c !== "KeyR" && c !== "KeyF") return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.repeat || cardT < 0.6) return;                 // (whoever was still jumping when he died has not read it yet)
    if (go) leave(); else if (c === "KeyR") replayAgain(); else watchKiller();
  }, true);

  // ---- where you wake up, and which way you face ----
  // The NEAREST hospital to where you fell (the old code took the first one in
  // the lot list, wherever it was), a couple of metres OUT of its door rather
  // than inside the door frame, facing the street. One that fell, or stands
  // where a warhead came down, takes nobody in: the next one that can does
  // (he woke up in the middle of what killed the town, and it went on killing him).
  const hot = function (x, z) { return !!(CBZ.radiationAt && CBZ.radiationAt(x, z)); };
  function nearestHospital(x, z) {
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.lots) return null;
    let best = null, bd = Infinity, any = null, ad = Infinity;
    for (let i = 0; i < A.lots.length; i++) {
      const l = A.lots[i];
      if (!l || l.kind !== "hospital" || !l.building || !l.building.door) continue;
      const d = l.building.door, dd = (d.x - x) * (d.x - x) + (d.z - z) * (d.z - z);
      if (dd < ad) { ad = dd; any = l; }
      if (dd < bd && !l.demolished && !hot(d.x, d.z)) { bd = dd; best = l; }
    }
    return best || any;
  }
  // unit vector from the lot's centre out through its door (door normals in
  // this codebase point both ways depending on the builder, so derive it)
  function doorOut(lot) {
    const d = lot.building.door;
    let ox = d.x - (lot.cx != null ? lot.cx : d.x), oz = d.z - (lot.cz != null ? lot.cz : d.z);
    let l = Math.hypot(ox, oz);
    if (l < 0.01 && d.nx != null) { ox = d.nx; oz = d.nz; l = Math.hypot(ox, oz); }
    if (l < 0.01) return { x: 0, z: 1 };
    return { x: ox / l, z: oz / l };
  }
  /* on the step outside the FACADE, not 2.6 m past a door point that some
     builders (town clinics) already put 1.6 m past the lot line: that stood you
     in the road */
  function hospitalStep(lot) {
    const out = doorOut(lot), B = lot.building, d = B.door, s = { x: d.x + out.x * 2.6, z: d.z + out.z * 2.6, out: out };
    const bcx = B.ox != null ? B.ox : lot.cx, bcz = B.oz != null ? B.oz : lot.cz;
    if (B.w > 0 && B.d > 0 && bcx != null && bcz != null) {
      const half = Math.abs(out.x) * B.w / 2 + Math.abs(out.z) * B.d / 2;
      s.x = bcx + out.x * (half + 1.3) + (d.x - bcx) * Math.abs(out.z);
      s.z = bcz + out.z * (half + 1.3) + (d.z - bcz) * Math.abs(out.x);
    }
    return s;
  }
  /* THE BILL: 250 + 150 for each star you carried, from your pocket first and
     then the bank. Never debt: if you have nothing, the ER eats it. */
  function hospitalBill(stars) {
    const want = 250 + (stars | 0) * 150, cash = Math.min(Math.max(0, g.cash || 0), want);
    g.cash = (g.cash || 0) - cash;
    const bank = Math.min(Math.max(0, g.cityBank || 0), want - cash);
    if (bank > 0) g.cityBank -= bank;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return g._lastBill = cash + bank;
  }
  /* WHOLE AGAIN: no bleeds, full blood, no wraps, no holes; what the doctors
     send out of the door, whether you died on the way there or were carried in
     alive (city/rescue.js). */
  function mended() {
    const P = CBZ.player, pa = CBZ.city && CBZ.city.playerActor;
    // any head/limb comes back now, same frame (the audit in gore.js is the backstop, this is the guarantee)
    if (CBZ.goreRestoreBody && pa) CBZ.goreRestoreBody(pa);
    P.maxHp = P.maxHp || 200; P.hp = P.maxHp; P.ko = 0; P.stun = 0; P._hurtT = 0;
    if (CBZ.vitals) CBZ.vitals.reset(P);
    if (CBZ.woundsForget && CBZ.playerWoundActor) CBZ.woundsForget(CBZ.playerWoundActor);
    criticalShot = null; vDown = false;
    g.hunger = Math.max(40, g.hunger || 0);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // { lot, d: metres to its door, step: the spot outside it, door } | null, for whoever brings you there
  CBZ.cityHospitalFor = function (x, z) {
    const lot = nearestHospital(x, z); if (!lot) return null;
    const door = lot.building.door, step = hospitalStep(lot);
    return { lot: lot, door: door, step: step, d: Math.hypot(door.x - x, door.z - z) };
  };
  CBZ.cityLotStep = hospitalStep;              // (the same spot outside any other building's door)
  CBZ.cityHospitalBill = hospitalBill;
  CBZ.cityPlayerMended = mended;
  // facing along/toward the nearest road centre-line (the fallback when
  // CBZ.cityFaceOpen is not there to pick an open view)
  function roadYaw(x, z) {
    const A = CBZ.city && CBZ.city.arena, roads = A && A.roads;
    if (!roads || !roads.length) return null;
    let best = null, bd = Infinity, bx = 0, bz = 0;
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i], h = (r.len || 0) / 2;
      const px = r.vertical ? r.x : Math.max(r.x - h, Math.min(r.x + h, x));
      const pz = r.vertical ? Math.max(r.z - h, Math.min(r.z + h, z)) : r.z;
      const dd = (px - x) * (px - x) + (pz - z) * (pz - z);
      if (dd < bd) { bd = dd; best = r; bx = px; bz = pz; }
    }
    if (!best) return null;
    if (bd > 9) return Math.atan2(bx - x, bz - z);           // look at the street
    return best.vertical ? (z < best.z ? 0 : Math.PI) : (x < best.x ? Math.PI / 2 : -Math.PI / 2);   // standing on it: look down it
  }

  let hospitalT = 0;                  // the brief "HOSPITAL" card after waking
  function respawn() {
    const P = CBZ.player;
    dying = false; hideOverlay();
    pendingDeathCam = null; deathCamHoldT = 0;
    if (CBZ.fpsDeathDropReset) CBZ.fpsDeathDropReset();   // dropped prop gone, viewmodel whole
    if (CBZ.killReplay) CBZ.killReplay.stop();
    hideCard(); killer = null; g._citySpecTarget = null; leaveT = 0; bare(false);
    if (CBZ.cityCam) CBZ.cityCam.death = null;          // end the cinematic
    // own a home? respawn there for free. Otherwise the nearest ER patches you
    // up for a bill.
    const A = CBZ.city.arena;
    let spot = A.spawn, atHome = false, out = null;
    const fx = P.pos.x, fz = P.pos.z;
    if (g.citySpawnPoint && !hot(g.citySpawnPoint.x, g.citySpawnPoint.z)) { spot = g.citySpawnPoint; atHome = true; }
    else {
      const h = nearestHospital(fx, fz);
      if (h) {
        spot = hospitalStep(h); out = spot.out;
      }
    }
    const bill = atHome ? 0 : hospitalBill(deathStars);
    g._lastBill = bill; deathStars = 0;
    if (CBZ.cityWantedReset) CBZ.cityWantedReset();
    if (CBZ.clearCityCops) CBZ.clearCityCops();
    P.pos.set(spot.x, 0, spot.z);
    P.vy = 0; P.grounded = true; P.dead = false;
    mended();
    if (CBZ.eyes && CBZ.eyes.open) CBZ.eyes.open(0.8);   // wake: the lids of the final fade come up
    // ARMOR drops with the body: respawn bare. cityArmorResetPlayer clears the
    // pool + kit + unmounts the vest/helmet prop (armor.js). Fallback zeroes the
    // pool if armor.js is absent so the legacy absorb path stays sane.
    P._death = null; P._fellSpeed = 0; P._fellVel = null; P._fallPeak = 0;
    if (CBZ.cityArmorResetPlayer) CBZ.cityArmorResetPlayer();
    else { P._armor = 0; P._armorMax = 0; }
    if (P._phys) { P._phys.air = false; P._phys.down = 0; P._phys.kx = P._phys.kz = 0; P._phys._downEl = 0; }
    clearPlayerFall();
    // Level lens, facing the street. First or third person is the hands' call as everywhere (CBZ.viewForHands): set here by
    // CBZ.setFPS it HELD, and he stood in third person with a gun out until he put it away.
    let yaw = out ? Math.atan2(out.x, out.z) : null;
    const ry = roadYaw(spot.x, spot.z);
    if (ry != null) yaw = ry;
    if (yaw == null) yaw = CBZ.playerChar.group.rotation.y || 0;
    CBZ.playerChar.group.visible = true;
    CBZ.playerChar.group.rotation.set(0, yaw, 0);
    CBZ.playerChar.group.scale.y = 1;
    CBZ.playerChar.group.position.copy(P.pos);
    if (typeof CBZ.cityFaceOpen === "function") {
      try { const fy = CBZ.cityFaceOpen(P); if (typeof fy === "number" && isFinite(fy)) CBZ.playerChar.group.rotation.y = fy; } catch (e) {}
    }
    if (CBZ.cam) {
      CBZ.cam.yaw = CBZ.playerChar.group.rotation.y + Math.PI;     // mode.js's spawn convention
      CBZ.cam.pitch = CBZ.CITY_TP ? CBZ.CITY_TP.PITCH : 0.06;
    }
    if (CBZ.resetZoom) CBZ.resetZoom();
    g.invuln = 2.5;       // brief grace after the ER
    if (CBZ.cityPoliceGrace) CBZ.cityPoliceGrace(25);   // no gun-stop on the hospital step
    if (CBZ.requestLock) CBZ.requestLock();
    // a short, readable wake-up beat on the existing WASTED overlay
    showOverlay(atHome ? "HOME" : "HOSPITAL", atHome ? "Patched up at home." : (bill > 0 ? "Patched up. Bill paid: $" + bill : "Patched up. You couldn't pay, so the ER ate it."), "#8fd3ff");
    hospitalT = 2.2;
    if (CBZ.city) CBZ.city.note(atHome ? "You wake up at home, patched up." : ("City Hospital. Bill: $" + bill), 2.4);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  CBZ.onUpdate(13, function (dt) {
    if (g.mode !== "city") return;
    if (g.invuln > 0) g.invuln = Math.max(0, g.invuln - dt);
    if (hospitalT > 0 && !dying) { hospitalT -= dt; if (hospitalT <= 0) hideOverlay(); }
    if (dying) {
      const R = CBZ.killReplay;
      if (R && R.running()) { if (padJump()) R.skip(); return; }
      // gun-drop beat over → hand the camera to the stock WASTED orbit
      if (pendingDeathCam) {
        deathCamHoldT -= dt;
        if (deathCamHoldT <= 0) {
          if (CBZ.cityCam && !CBZ.cityCam.death) CBZ.cityCam.death = pendingDeathCam;
          pendingDeathCam = null;
        }
      }
      if (leaveT > 0) { leaveT -= dt; if (leaveT <= 0) respawn(); return; }
      if (!finalDeath) {
        if (cardUp) cardTick(dt);
        else if ((wastedT -= dt) <= 0 || R && R.held()) showCard();
        return;
      }
      // PERMADEATH: a final death never reaches respawn() — the run is wiped
      // and the GAME OVER card is the only exit (its button reloads fresh).
      if (pendingWasted && (wastedT -= dt) <= 0) { showOverlay("DEAD", pendingWasted, "#c9202a"); pendingWasted = null; }
      respawnT -= dt;
      if (respawnT < 0.9 && CBZ.eyes && CBZ.eyes.close) CBZ.eyes.close(0.9);
      if (respawnT <= 0 && !g._cityGameOver) { wipeSavedRun(); showGameOverCard(finalDeathLine); }
      return;
    }
    // out-of-combat health regen (GTA-style) so a flesh wound isn't a death
    const P = CBZ.player;
    if (!P.dead) {
      if (criticalShot && !CBZ.vitals?.bleeding(P)) criticalShot = null;
      if (P._hurtT > 0) P._hurtT -= dt;
      // X2: systems/hunger.js sets _hungryNoRegen while hunger<30 — a hungry
      // body doesn't patch itself up for free.
      // an open bleed is what hurts now (systems/vitals.js): nothing knits
      // while it runs, or while you are lying on the floor
      else if (!P._hungryNoRegen && P.hp < (P.maxHp || 200) &&
               !(CBZ.vitals && (CBZ.vitals.bleeding(P) || CBZ.vitals.state(P) !== "ok"))) { P.hp = Math.min(P.maxHp || 200, P.hp + 16 * dt); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
    }
  });

  // ---- BUSTED fade (called by city/wanted.js before the jail handoff) ----
  // opts.note (city/origins.js EXEC fraud arrest): an optional custom sub-line
  // replacing the generic "Cuffed and processed..." text; omitted -> unchanged.
  // opts.title (games/jail.js, the prison transport): the arrest is no longer a
  // single moment — being CUFFED and being SHIPPED TO THE PEN are two different
  // beats and the card must not say "BUSTED" for both. Defaults to the original
  // word, so every existing caller is unchanged.
  CBZ.cityBustOverlay = function (lost, done, opts) {
    opts = opts || {};
    showOverlay(opts.title || "BUSTED", opts.note || ("Cuffed and processed." + (lost > 0 ? " Lost $" + lost + "." : "") + " Off to the cells."), "#5b8bff");
    let t = 0;
    const tick = function () {
      t += 0.05;
      if (t >= 2.6) { hideOverlay(); if (done) done(); return; }
      setTimeout(tick, 50);
    };
    setTimeout(tick, 50);
  };

  // The exterior death shot (explosion indoors) lives in city/camera.js only.
  // This file used to install a second, "fallback" copy that, loading first,
  // was the one that actually ran while camera.js's sat dormant.
})();
