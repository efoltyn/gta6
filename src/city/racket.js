/* ============================================================
   city/racket.js — THE STORE RACKET: rob it or run it.

   OWNER'S ASK (2026-08-16, condensed): "Interaction with stores when you
   got a gun pulled should be rob or extort. Rob steals their money in the
   register … robbing means whatever gang is protecting the store comes
   after you. If you extort a store your gang has revenue, and it's a
   conquerable color thing for the map in each city … gang fights won't be
   random and dumb but will be real … if I robbed a store yesterday and I
   walk into it, the owner pulls a gun instead of saying hi … if the gang
   doesn't pursue after a robbery, the owner becomes more likely to accept
   another extortion … you either rob and bring the stolen money to gang
   HQ, or you go around extorting places, or you go fight a gang who robbed
   a store you protect … store owners tell you what they want and it's all
   based on real things that happened in the world."

   WHAT THIS FILE OWNS — the one racket ledger and everything that reads it:
     · per-store PROTECTION state (who runs it, fear, trust, tribute owed)
     · the two gunpoint verbs at every counter: ROB, and EXTORT — which is
       OFFERING PROTECTION at the muzzle's end (owner's exact framing)
     · store-owner MEMORY: a keeper you robbed remembers it BY DAY and
       greets your return with a drawn pistol (brave) or raised hands (meek)
     · protector RETALIATION: rob a protected store and the crew that runs
       it sends hunters — the pursuit is what keeps the owner loyal, and a
       crew that DOESN'T pursue loses the owner's trust (grip slips)
     · the NPC RACKET DIRECTOR: rival crews sign stores of their own,
       collect tribute into their treasuries, rob stores an ENEMY protects
       (a walking, killable robber carrying the cash — recover it), and
       march a collector back to RECLAIM a store you flipped
     · owner REQUESTS at the counter, generated from the ledger's real
       events (contracts.js doctrine: the verb is authored, the world
       supplies the specifics — nothing here invents a target)
     · map truth: CBZ.cityRacketOwnerFill (radar wash), cityRacketStores
       (fullmap layer), cityRacketZoneTally (turf.js district control)
     · persistence under led.racket (worldstate _xWrap idiom, lot indices)

   THE ROUND, SINCE 2026-12-21 (owner: "really think about what makes Gang City
   great, which is the ability to extort businesses ... go chase down people
   who stole from a business that you're extorting"):
     · OFFER PROTECTION is something you can say to a man without a gun on him
       (a row at his counter). What he answers depends on who you are to him:
       what he has heard, who he pays now, whether you robbed him, whether you
       ever brought anybody's money back.
     · THE ENVELOPE. Every day a shop that pays you puts your money by, out of
       what it really took (its drawer, then its safe). What is in the envelope
       is there to be picked up; what he could not find he tells you he is short.
     · SOMEBODY ROBS HIM (city/chase.js): your envelope goes with the drawer.
       You are called. Run the man down and the money is in your hand: give it
       back over the counter and the owner is yours, keep it and he hears.
       Let two of them go and he stops paying.
     · THE BOOK (cityRacketBook): who pays you, what is waiting, who is in
       trouble. The map and the phone read it.

   WHAT IT DELIBERATELY DOES NOT OWN:
     · money creation. Every dollar moves through CBZ.cityTill.take() out
       of a real balance (shops.js's ledger; its minted-counter stays 0).
     · the ped brain. Hostility/pursuit is the canonical field grammar
       (rage/state/target/raidT/hunting) that gangs.js's sendReprisal uses;
       bodies claimed by other directors (_wRole/_op/_occupyGarrison/
       companion/controlled/restraint) are never touched.
     · turf lots. Store protection is a PARALLEL claim to gangs.js's
       abandoned-block turf — it feeds zone control through its own tally
       hook rather than pushing shop lots into gang.turf.

   Flag: RACKET_V1 (one-line revert — find() gates, ticks bail, verbs hide).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const CFG = CBZ.CONFIG = CBZ.CONFIG || {};
  if (CFG.RACKET_V1 == null) CFG.RACKET_V1 = true;
  function on() { return CFG.RACKET_V1 !== false; }

  // deterministic stream, own name (gangs.js doctrine: never draw on another
  // module's stream — order is load-bearing there). LCG fallback off-seed.
  let _s = 0x9ac4e;
  let _sStream = null;
  function rng() {
    if (!_sStream && CBZ.seedStream) { try { _sStream = CBZ.seedStream("racket"); } catch (e) {} }
    if (_sStream) return _sStream();
    _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff;
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function money(n) { n = Math.round(n || 0); return n >= 1e6 ? "$" + (n / 1e6).toFixed(1) + "M" : n >= 1000 ? "$" + Math.round(n / 1000) + "k" : "$" + n; }

  // the day clock: worldDay (polity) when up, else daynight's paceDay — both
  // count PACE days (150 real s), so stamps from either compare fine.
  function dayNow() {
    if (typeof CBZ.worldDay === "function") { try { return CBZ.worldDay() | 0; } catch (e) {} }
    if (typeof CBZ.paceDay === "function") { try { return CBZ.paceDay() | 0; } catch (e) {} }
    return 0;
  }

  function arena() { return (CBZ.city && CBZ.city.arena) || null; }
  function shopLots() { const A = arena(); return (A && A.shopLots) || []; }
  function playerActor() { return CBZ.city && CBZ.city.playerActor; }

  // WHICH SIDE THE PLAYER RIDES WITH — the canonical read (playergang.js):
  // membership crew → founded crew → null. Store claims by the player are
  // filed under this id, so a member's extortions build THEIR crew's map.
  function playerSideId() {
    if (CBZ.cityPlayerGangId) { try { return CBZ.cityPlayerGangId() || null; } catch (e) {} }
    if (g.playerGang && g.playerGang.founded) return "player";   // degrade-safe: the founded crew is you
    const m = g.cityMembership;
    return m ? m.gangId : null;
  }
  // is `gid` a side the PLAYER personally collects for / defends?
  function isPlayerSide(gid) {
    if (!gid) return false;
    if (gid === "player") return true;
    const m = g.cityMembership;
    return !!(m && m.gangId === gid);
  }
  function gangRec(id) { return (id && id !== "player" && CBZ.cityGangById) ? CBZ.cityGangById(id) : null; }
  // the crew's voice on the phone is its BOSS, by name (gangs.js mints one)
  function bossNameOf(gid) {
    const r = gangRec(gid);
    return (r && (r.bossName || (r.boss && r.boss.name))) || sideName(gid);
  }
  // how far a crew has to walk: from its nearest block (a crew can hold a house
  // in each of two towns, and the middle of them is a field)
  function crewDist(gang, x, z) {
    let d = gang.center ? Math.hypot(x - gang.center.x, z - gang.center.z) : Infinity;
    for (const l of gang.turf || []) d = Math.min(d, Math.hypot(x - l.cx, z - l.cz));
    return d;
  }
  function sideName(gid) {
    if (gid === "player") return (g.playerGang && g.playerGang.name) || "your crew";
    const r = gangRec(gid); return r ? r.name : "a crew";
  }
  function sideColor(gid) {
    if (gid === "player") return 0xffd451;      // the map-wide "yours" gold
    const r = gangRec(gid); return r ? r.color : 0x8a93a3;
  }
  function note(msg, secs, opts) { if (CBZ.city && CBZ.city.note) CBZ.city.note(msg, secs || 2, opts); }
  function news(text) {
    const n = { app: "news", from: "Street Desk", text: text };
    if (typeof CBZ.cityPhoneNotify === "function") CBZ.cityPhoneNotify(n);
    else if (typeof CBZ.phoneNotify === "function") CBZ.phoneNotify(n);
  }

  // ============================================================
  //  THE LEDGER — one record per racketable store, keyed by the LOT object
  //  (vendor peds are recycled at 80m; the lot is the thing that persists).
  // ============================================================
  const state = new Map();      // lot -> rec
  let stateArena = null;        // the arena these lots belong to

  // A store is racketable when real money flows through it — cityTill.flow
  // answers $/trading-hour for every TRADE kind (broader than "has a till":
  // a gun counter or a car lot can be leaned on even without a stick-up
  // drawer). No cityTill in the build → the whole system idles.
  function racketable(lot) {
    if (!lot || lot.demolished || !lot.building || !lot.building.shop || lot.kind === "hospital" || lot.kind === "transit") return false;
    if (!CBZ.cityTill || !CBZ.cityTill.flow) return false;
    if (lot._rkFlow == null) { try { lot._rkFlow = CBZ.cityTill.flow(lot) || 0; } catch (e) { lot._rkFlow = 0; } }
    return lot._rkFlow > 0;
  }

  // a stable 0..1 per-store hash (owner personality: brave vs meek) off the
  // lot's coordinates — survives vendor recycling AND reloads, no state.
  function ownerNerve(lot) {
    if (CBZ.hash01) { try { return CBZ.hash01(Math.round(lot.cx * 10), Math.round(lot.cz * 10), 77); } catch (e) {} }
    let h = (Math.round(lot.cx * 10) * 73856093) ^ (Math.round(lot.cz * 10) * 19349663);
    h = (h ^ (h >> 13)) >>> 0; return (h % 1000) / 1000;
  }
  // gun/security counters keep iron under the counter (peds.js packsHeat) —
  // they are BRAVE by trade, whatever the hash says.
  function packsHeat(lot) { return lot.kind === "guns" || lot.kind === "security"; }
  function ownerBrave(lot) { return packsHeat(lot) || ownerNerve(lot) > 0.62; }

  function recFor(lot) {
    let r = state.get(lot);
    if (!r) {
      r = {
        gang: null,        // protector side id ("player" | gangId | null)
        by: null,          // who SIGNED it ("player" when the player did the leaning, even for an NPC crew they ride with)
        fear: 0.12,        // 0..1 how cowed this owner is (raises acceptance)
        trust: 0,          // 0..1 owner's faith in the CURRENT protector
        owed: 0,           // player-side tribute waiting to be collected ($)
        paidDay: -1,       // last day tribute moved
        sinceDay: -1,      // day protection started
        robs: [],          // [{b: who, d: day, c: cash, a: 0|1 avenged/pursued}] capped
        reclaim: 0,        // NPC reclaim attempts remaining after a hostile flip
        short: 0,          // what he could not put in the last envelope ($)
        lost: 0,           // robberies in a row that you let go
        favor: 0,          // you brought him his money back once (0..1)
        glad: 0,           // how glad he still is of it (0..1): it is in the envelope, and wears off in a few days
        gone: 0,           // your envelope, when a thief had it with the rest ($), until that is settled between you
        goneDay: -1,
        no: -1,            // the day he last told you no
      };
      state.set(lot, r);
    }
    return r;
  }
  function lastRobBy(rec, who) {
    for (let i = rec.robs.length - 1; i >= 0; i--) if (rec.robs[i].b === who) return rec.robs[i];
    return null;
  }
  // robbed today or yesterday (a pace day is two and a half minutes): there is nothing in it, and everybody is looking
  // (one of yours may be tried again the next day: with three shops it was twice in an hour that anybody came)
  CBZ.cityRacketFresh = function (lot) { const r = state.get(lot), rb = r && r.robs[r.robs.length - 1]; return !!(rb && dayNow() - rb.d <= (isPlayerSide(r.gang) ? 0 : 1)); };
  function unavengedCount(rec) {
    let n = 0;
    for (const rb of rec.robs) if (!rb.a) n++;
    return n;
  }

  // the daily tribute a store can actually bear: rather under half of the cash
  // it takes in a day of play (a pace day is an hour and a quarter of its
  // trade), floored and capped so a corner shop and the casino both read
  // sensibly. NEVER a constant: a fat store pays fat, and is worth taking. (It
  // was 1.3 hours a day, more than the shop took: since a drawer is a real
  // balance now, every shop on a round went broke paying it.)
  function tributeOf(lot) {
    const flow = lot._rkFlow || (racketable(lot) ? lot._rkFlow : 0) || 0;
    return clamp(Math.round(flow * 0.55), 15, 600);
  }

  function storeName(lot) { return (lot.building && lot.building.name) || "the store"; }
  function lotDoor(lot) { return (lot.building && (lot.building.door || lot.building.vendorSpot)) || { x: lot.cx, z: lot.cz }; }
  function vendorOf(lot) { const v = lot.building && lot.building.vendor; return (v && !v.dead) ? v : null; }

  // ---- THE OWNER IS A PERSON, NOT A JOB TITLE -----------------------------
  // peds.js names a posted keeper "Cook" / "Teller" — a role, recycled with
  // the body at 80 m. The racket is about RELATIONSHIPS with these people, so
  // every racketable store gets one stable proprietor: a real name, hashed
  // off the lot's coordinates (survives vendor recycling AND reloads with no
  // saved state), stamped onto whatever body is behind the counter. The same
  // person greets you, remembers you, pays you, or draws on you — forever.
  const OWNER_FIRST = ["Rosa", "Marcus", "Dinh", "Yusuf", "Elena", "Sal", "Priya", "Omar", "Gus", "Marisol",
    "Ezra", "Nadia", "Kofi", "Irene", "Beto", "Hana", "Viktor", "Cleo", "Amir", "Dot",
    "Ravi", "Lucia", "Moses", "Anka", "Teo", "Fay", "Dragan", "Nell"];
  const OWNER_LAST = ["Delgado", "Okafor", "Tran", "Marchetti", "Osei", "Petrova", "Vance", "Herrera", "Kessler", "Boone",
    "Rahal", "Costa", "Lindqvist", "Abara", "Reyes", "Sato", "Doyle", "Mensah", "Quinn", "Batista",
    "Novak", "Webb", "Salas", "Grimaldi"];
  function ownerName(lot) {
    if (lot._rkOwner) return lot._rkOwner;
    let h = (Math.round(lot.cx * 10) * 73856093) ^ (Math.round(lot.cz * 10) * 19349663) ^ ((CBZ.WORLD_SEED >>> 0) | 0);
    h = (h ^ (h >> 13)) >>> 0;
    const f = OWNER_FIRST[h % OWNER_FIRST.length], i = (h / 31 | 0) % OWNER_LAST.length; lot._rkOwner = CBZ.cityNamePair ? CBZ.cityNamePair(f, OWNER_LAST, i) : f + " " + OWNER_LAST[i];
    return lot._rkOwner;
  }
  function ownerFirst(lot) { return ownerName(lot).split(" ")[0]; }
  // stamp the proprietor's name on the posted body, once per body
  function nameKeepers() {
    const P = CBZ.player; if (!P) return;
    for (const lot of shopLots()) {
      const v = lot.building && lot.building.vendor;
      if (!v || v._rkNamed || v.dead) continue;
      const dx = lot.cx - P.pos.x, dz = lot.cz - P.pos.z;
      if (dx * dx + dz * dz > 70 * 70) continue;
      if (!racketable(lot)) continue;
      v._rkNamed = true;
      v.name = ownerName(lot);
      v.nameKnown = true;                          // the sign over the door says who runs it
    }
  }

  // ============================================================
  //  PUBLIC READS — the map, the zones bar and other modules consume these.
  // ============================================================
  function ownerOf(lot) { const r = state.get(lot); return r ? r.gang : null; }

  // fill a Map<lot, colorInt> (hud.js radar builds one from gang.turf; this
  // merges the protected storefronts so the wash shows the racket map too).
  CBZ.cityRacketOwnerFill = function (map) {
    if (!on() || !map) return;
    for (const [lot, r] of state) {
      if (!r.gang || lot.demolished) continue;
      map.set(lot, isPlayerSide(r.gang) ? 0xffd451 : sideColor(r.gang));
    }
  };

  // the fullmap layer's feed: every protected store, cheap plain records —
  // named specifically (the store, its owner, the day rate) so the map hover
  // reads like intelligence, not a legend entry.
  CBZ.cityRacketStores = function () {
    if (!on()) return [];
    const out = [];
    for (const [lot, r] of state) {
      if (!r.gang || lot.demolished) continue;
      out.push({ lot: lot, gang: r.gang, mine: isPlayerSide(r.gang), color: sideColor(r.gang),
                 name: storeName(lot), owner: ownerName(lot), trib: tributeOf(lot), owed: r.owed | 0, trust: r.trust });
    }
    return out;
  };

  /* THE BOOK, for the phone and anything else that wants your round at a glance:
     { stores, owed, trib, trouble, rows: [{ lot, name, owner, x, z, trib, owed,
     short, trust, state, line }] }, the one to see to first on top.
       robbed    somebody has his money right now
       owed      you are holding money that is his
       wavering  he is close to stopping
       short     he could not fill the envelope
       ready     there is an envelope to pick up
       quiet     nothing to do                                                */
  CBZ.cityRacketBook = function () {
    const rows = [], runs = CBZ.cityThief ? CBZ.cityThief.live() : [];
    let owed = 0, trib = 0, trouble = 0;
    if (on()) for (const [lot, r] of state) {
      if (!isPlayerSide(r.gang) || lot.demolished) continue;
      const run = runs.filter(function (q) { return q.lot === lot && q.loot > 0; })[0], back = CBZ.cityThief ? CBZ.cityThief.owes(lot) : 0, door = lotDoor(lot), t = tributeOf(lot);
      const st = run ? "robbed" : back > 0 ? "owed" : r.gone > 0 ? "short" : r.trust < 0.16 || r.lost ? "wavering" : r.short > t * 0.4 ? "short" : r.owed > 0 ? "ready" : "quiet";
      const line = run ? money(run.loot) + " taken. He's getting away." : back > 0 ? "You have " + money(back) + " of his." :
        st === "wavering" ? "Thinking of stopping." : st === "short" ? (r.gone > 0 ? "Robbed. Your " + money(r.gone) + " went with it." : "Short " + money(r.short) + ".") : r.owed > 0 ? money(r.owed) + " waiting." : "Paid up.";
      rows.push({ lot: lot, name: storeName(lot), owner: ownerName(lot), town: lot.town || "", x: door.x, z: door.z, trib: t, owed: r.owed | 0, short: r.short | 0, trust: r.trust, state: st, line: line });
      owed += r.owed | 0; trib += t; if (st === "robbed" || st === "owed" || st === "wavering") trouble++;
    }
    const rank = { robbed: 0, owed: 1, wavering: 2, short: 3, ready: 4, quiet: 5 };
    rows.sort(function (a, b) { return rank[a.state] - rank[b.state] || b.owed - a.owed; });
    return { stores: rows.length, owed: owed, trib: trib, trouble: trouble, rows: rows };
  };

  // the line on a keeper's card
  CBZ.cityRacketNote = function (lot) {
    const r = on() ? state.get(lot) : null;
    if (!r || !r.gang) return "";
    return isPlayerSide(r.gang) ? (r.owed > 0 ? "pays you, " + money(r.owed) + " waiting" : "pays you") : "pays the " + sideName(r.gang);
  };

  // turf.js's zone recompute calls this (feature-detected there): protected
  // stores inside the zone count toward district control like turf lots do —
  // extorting a block's stores IS taking the block, which is the owner's
  // "conquerable color thing for the map" stated literally.
  CBZ.cityRacketZoneTally = function (zone) {
    if (!on() || !zone || !zone.lots) return null;
    let out = null;
    for (const lot of zone.lots) {
      const r = state.get(lot);
      if (!r || !r.gang || lot.demolished) continue;
      const id = r.gang === "player" ? "player" : r.gang;
      out = out || {};
      out[id] = (out[id] || 0) + 1;
    }
    return out;
  };

  function countFor(gid) {
    let n = 0;
    for (const [lot, r] of state) if (r.gang === gid && !lot.demolished) n++;
    return n;
  }

  // ============================================================
  //  HUNTERS — the retaliation squad. The reprisal grammar from gangs.js's
  //  sendReprisal, re-aimed: save the post, rage at the mark, raidT walks
  //  them home. Claimed bodies are never touched (the four-flags rule).
  // ============================================================
  function freeBody(m) {
    if (!m || m.dead || m.ko > 0 || m.inCar || m.companion || m.restraint || m.controlled) return false;
    if (m._occupyGarrison || m._wRole || m._op || m._sqRole) return false;
    if (m.rage || m.hunting || (m.raidT || 0) > 0) return false;
    return true;
  }
  // send up to `count` of `gang`'s members after `mark` (an actor), staging
  // through (sx,sz) — the store — so the pursuit visibly starts at the scene.
  function sendHunters(gang, mark, sx, sz, count) {
    if (!gang || !mark || mark.dead) return 0;
    let sent = 0;
    for (const m of gang.members || []) {
      if (sent >= count) break;
      if (!freeBody(m)) continue;
      const d = Math.hypot(m.pos.x - sx, m.pos.z - sz);
      if (d > 320) continue;                      // nobody teleports across the city
      m.homeGuard = m.homeGuard || m.guard;
      m.rage = mark; m.state = "fight";
      if (m.target && m.target.set) m.target.set(sx + (rng() - 0.5) * 4, 0, sz + (rng() - 0.5) * 4);
      m.pause = 0; m.path = null;
      m.raidT = 20 + rng() * 12; m.raidGang = null;
      m.hunting = true;
      sent++;
    }
    return sent;
  }

  // the nearest of yours who can go after a man at once: within a run of the door, with nothing else on
  function posse(list, door, count) {
    const L = [];
    for (const m of list) {
      if (!m || L.some((q) => q.m === m) || m.dead || m.ko > 0 || m.inCar || m.restraint || m.controlled || m.rage || m._occupyGarrison || m._wRole || m._op || m._sqRole || m._nightJob) continue;
      const d = Math.hypot(m.pos.x - door.x, m.pos.z - door.z); if (d < (m.companion ? 70 : 150)) L.push({ m: m, d: d });
    }
    return L.sort((a, b) => a.d - b.d).slice(0, count).map((q) => q.m);
  }

  // ============================================================
  //  MEMORY BOOKKEEPING — a robbery is a fact with a day on it.
  // ============================================================
  const GRUDGE_DAYS = 3;        // "robbed yesterday" stays hot this long
  const MEM_CAP = 6;

  function recordRob(lot, by, cash, name) {
    const r = recFor(lot);
    r.robs.push({ b: by, d: dayNow(), c: Math.max(0, cash | 0), a: 0, n: name || "" });
    while (r.robs.length > MEM_CAP) r.robs.shift();
    r.fear = clamp(r.fear + 0.15, 0, 1);
    // the protector FAILED to prevent it — grip slips now, pursuit can win
    // part of it back (that pursuit-or-lose-the-store rule is the owner's).
    if (r.gang && by !== r.gang) r.trust = clamp(r.trust - 0.22, 0, 1);
    return r.robs[r.robs.length - 1];
  }

  function grudgeVsPlayer(lot) {
    const r = state.get(lot);
    if (!r) return null;
    const rb = lastRobBy(r, "player");
    if (!rb) return null;
    return (dayNow() - rb.d) <= GRUDGE_DAYS ? rb : null;
  }

  // ============================================================
  //  RESPONSE — what the world does when a store on the ledger gets hit.
  //  `robber` is an actor for street pursuit ("player" → playerActor), or a
  //  gang id string for abstract attribution.
  // ============================================================
  function respondToRob(lot, rec, robEntry, byId, robberPed, called) {
    const prot = rec.gang;
    const door = lotDoor(lot);
    if (!prot || prot === byId) return;

    // ---- the PLAYER's protected store got hit ------------------------------
    if (isPlayerSide(prot)) {
      if (byId === "player") return;              // you robbed your own racket; the trust hit already landed
      const who = robberPed ? (robberPed.name || "somebody") : ("the " + sideName(byId));
      if (!called) note(who + " just emptied my register, " + money(robEntry.c) + ". You SAID we were covered.", 4, { from: ownerName(lot) + " · " + storeName(lot), app: "biz", urgent: true });
      if (!called && robberPed && CBZ.cityMarkTarget) CBZ.cityMarkTarget(robberPed);
      // your soldiers give chase: the founded crew's, AND — when the store is
      // on a crew you're patched into — that crew's own members. You get the
      // call either way; the avenge job (crew career below) is the follow-up.
      // (city/chase.js send: they run him down, take it off him and walk it back to the counter)
      const pg = (CBZ.cityGangs || []).find((x) => x && x.isPlayer), crew = prot !== "player" ? gangRec(prot) : null;
      const have = [].concat(pg && pg.members || [], CBZ.cityPlayerGangMembers ? CBZ.cityPlayerGangMembers() : [], crew && crew.members || []);
      if (robberPed && CBZ.cityThief && CBZ.cityThief.send && CBZ.cityThief.live().some((r) => r.ped === robberPed)) {
        const go = posse(have, door, 2), n = CBZ.cityThief.send(robberPed, go);
        if (n) { robEntry.a = 1; if (called) note(n > 1 ? "Two of yours are after him." : (go[0].name || "One of yours") + " is after him.", 3, { from: sideName(prot), app: "biz" }); }
        else if (called && have.some((m) => m && !m.dead)) note("None of yours is near enough. It's you.", 3, { from: sideName(prot), app: "biz" });
        return;
      }
      if (pg && robberPed && sendHunters(pg, robberPed, door.x, door.z, 2)) robEntry.a = 1;
      if (crew && robberPed && sendHunters(crew, robberPed, door.x, door.z, 2)) robEntry.a = 1;
      return;
    }

    // ---- an NPC crew's protected store got hit -----------------------------
    const gang = gangRec(prot);
    if (!gang || gang.absorbed) return;

    if (byId === "player") {
      // your own crew lets family slide with a standing hit; anyone else HUNTS.
      if (gang.playerFriendly) {
        if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gang.id, -14);
        note(storeName(lot) + " kicks up to US, genius. I squared it with " + ownerFirst(lot) + ", don't make me do that twice.", 3.4, { from: bossNameOf(gang.id) });
        robEntry.a = 1;                            // the family "handled it" internally
        return;
      }
      if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(gang.id, 0.6);
      if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gang.id, -10);
      const pa = playerActor();
      const n = pa ? sendHunters(gang, pa, door.x, door.z, 2 + ((rng() * 2) | 0)) : 0;
      if (n) {
        robEntry.a = 1;                            // they PURSUED — the owner stays convinced
        rec.trust = clamp(rec.trust + 0.12, 0, 1);
        const v0 = vendorOf(lot); if (v0 && !v0.dead && CBZ.citySay) CBZ.citySay(v0, "You know whose place this is? They're on their way.", "#ffb09b", 3);
      } else {
        // nobody free, nobody near: the crew visibly let it slide. The owner's
        // faith drops hard — this is the opening a rival extortion walks into.
        rec.trust = clamp(rec.trust - 0.2, 0, 1);
        gang.hostility = Math.min(5, (gang.hostility || 0) + 1);   // they still want you later
        news(storeName(lot) + " robbed in daylight — and the " + gang.name + ", who collect there every week, sent nobody.");
      }
      return;
    }

    // NPC robbed an NPC-protected store: the beef is REAL now — the protector
    // hunts the robber to take the cash back, and the crews' relation sours.
    const rGang = gangRec(byId);
    if (robberPed) {
      const n = sendHunters(gang, robberPed, door.x, door.z, 2);
      if (n) robEntry.a = 1;
    }
    if (rGang && CBZ.cityDeclareWar) CBZ.cityDeclareWar(gang.id, rGang.id);
    if (rGang && CBZ.cityStartGangWar && rng() < 0.5 && rGang.turf && rGang.turf.length) {
      // a raid on the robbers' block answers the insult where it lives
      CBZ.cityStartGangWar(gang, rGang, { lot: rGang.turf[(rng() * rGang.turf.length) | 0] });
    }
  }

  // ============================================================
  //  ROB — the counter verb. Every dollar out of cityTill; the consequences
  //  are the law's (cityCrime), the ledger's memory and the protector's
  //  response. What the robbery leaves you holding (the take is hot until
  //  you are clear, the men with you are owed their cut) is city/stickup.js,
  //  which hears of the take from the till itself.
  // ============================================================
  const ARMED_KINDS = { jewelry: 1, casino: 1, security: 1, drugs: 1, guns: 1 };

  function playerDrip() { return CBZ.cityPlayerDrip ? (CBZ.cityPlayerDrip() || 0) : 0; }

  // AN ARMED ROBBERY IS TWO STARS (wanted.js CRIME): the keeper you point it at rings, and he saw your face. Reports are
  // weighed in heat, severity x 1.6, and the second star starts at 650. This said 170: 272 heat, no star at all.
  const ROBBERY = 410;
  function robCounter(lot, opts) {
    if (!on() || !lot || g.mode !== "city") return false;
    opts = opts || {};
    const armed = opts.armed !== false;           // gunpoint by default
    const v = vendorOf(lot);
    const door = lotDoor(lot);
    const pa = playerActor();

    // BANKS: the drawer is caged and the money is a vault problem — the card
    // says so instead of pretending a register exists (bank.js owns the teller
    // drawers and the strongroom; both already have their own verbs).
    if (lot.kind === "bank") {
      const dr = CBZ.cityBankDrawerAt && CBZ.cityBankDrawerAt(CBZ.player.pos.x, CBZ.player.pos.z, 6, CBZ.player.pos.y || 0);
      if (dr && CBZ.cityBankDrawerTake && CBZ.cityBankDrawerTake(dr)) {               // its own heat/alarm/payout
        recordRob(lot, "player", 0);
        const r = recFor(lot);
        respondToRob(lot, r, r.robs[r.robs.length - 1], "player", null);
      } else {
        const v0 = vendorOf(lot); if (v0 && CBZ.citySay) CBZ.citySay(v0, "It's behind the cage. I don't have the key.", "#ffb09b", 2.6);
      }
      return true;
    }
    if (lot._regSite && lot._regSite.job) return true;      // (he is at it: asking again does not make a second robbery of it)

    // A GUN-COUNTER KEEPER GOES FOR HIS IRON. The armed trades resist: how
    // often is your intimidation: your respect, your drip, the drawn gun,
    // and every man of yours who has his own gun on the room
    // (city/stickup.js: the crew covering). One gun he may try; three he
    // will not.
    const guns = (CBZ.cityStickup && CBZ.cityStickup.covering) ? CBZ.cityStickup.covering(lot) : 0;
    // (and how scared he already is: threatened, or a round fired near him,
    // city/keepers.js "Threaten")
    const scared = v && CBZ.cityKeeper && CBZ.cityKeeper.fearOf ? CBZ.cityKeeper.fearOf(v) : 0;
    const intimidation = Math.min(0.97, 0.45 + (g.respect || 0) / 600 + playerDrip() / 150 + (armed ? 0.2 : 0) + guns * 0.14 + scared * 0.22);
    const resisted = ARMED_KINDS[lot.kind] && Math.random() > intimidation;
    if (resisted && v && v.armed) {
      // the counterman draws instead of paying — now it's a gunfight.
      v.rage = pa || null; v.state = "fight"; v.fear = 0; v.surrender = false; v.poseHandsUp = false;
      if (CBZ.cityAlarm) CBZ.cityAlarm(door.x, door.z, 22, 1.4, pa);
      if (CBZ.cityCrime) CBZ.cityCrime(ROBBERY, { instant: true, x: door.x, z: door.z, type: "store robbery" });
      recordRob(lot, "player", 0);
      const rr = recFor(lot);
      respondToRob(lot, rr, rr.robs[rr.robs.length - 1], "player", null);
      return true;
    }

    // THE LEDGER: the fact, the day, the money, once the drawer is as empty as it gets; then the world answers it.
    const settled = function (take) {
      const rec = recFor(lot), entry = recordRob(lot, "player", take);
      if (v) v._rkDrewOn = true;                     // (what he remembers of today he says when you come BACK: he went for his gun in the second he handed you the drawer)
      respondToRob(lot, rec, entry, "player", null);
      // BRING IT TO THE HQ: riding with a crew (a member, not a boss — your own
      // treasury is your own bank), a cut of every score is owed up the chain.
      // The BOSS texts you about it by name; settling happens when you walk it
      // into the HQ on foot (tickKickup below).
      const mm = g.cityMembership;
      if (take > 0 && mm && !isPlayerSide(rec.gang)) {
        const cut = Math.round(take * 0.2);
        hotCash += cut;
        note("Heard about " + storeName(lot) + ". Nice work. The family's end is $" + cut + ", walk it in.", 3, { from: bossNameOf(mm.gangId) });
      }
    };
    // he empties it for you himself, onto his counter (city/keepers.js handOver); a drawer nobody stands at is a grab
    const RG = CBZ.cityRegisters, site = RG && RG.forLot ? RG.forLot(lot) : null, held = CBZ.cityTill.holds(lot, { point: "register" }).amount | 0;
    if (v && CBZ.citySay) CBZ.citySay(v, held > 0 ? "Okay! Okay. I'm opening it." : "There's nothing IN it, man!", "#ffb09b", 2.2);
    const byHand = !!(v && armed && held > 0 && site && CBZ.cityKeeper && CBZ.cityKeeper.handOver &&
      CBZ.cityKeeper.handOver(v, site, { max: resisted ? Math.ceil(held * (0.3 + Math.random() * 0.3)) : 0, done: settled }));
    if (!byHand) {
      const r = CBZ.cityTill.take(lot, { point: "register", frac: resisted ? (0.3 + Math.random() * 0.3) : 1, by: "player", rob: true }), take = (r && r.taken) | 0;
      if (RG && RG.popForLot) { try { RG.popForLot(lot); } catch (e) {} }
      if (take > 0) { if (CBZ.cityTakeToHands) CBZ.cityTakeToHands(lot, take); else CBZ.city.addCash(take); if (CBZ.sfx) CBZ.sfx("coin"); }
      // the clerk's hands go up (citySurrender writes vendor fields directly —
      // markGunpoint refuses vendors, which is why this call, not that one)
      if (v && armed && CBZ.citySurrender) CBZ.citySurrender(v, { hold: 6, pause: 1.2, alarmed: 6, fear: 9, toward: pa, panic: false });
      settled(take);
    }
    if (v && CBZ.cityRelShift) CBZ.cityRelShift(v, "robbed");

    // heat + panic
    if (CBZ.cityCrime) CBZ.cityCrime(resisted || armed ? ROBBERY : 90, { instant: armed, x: door.x, z: door.z, type: armed ? "store robbery" : "till grab" });
    if (CBZ.cityAlarm) CBZ.cityAlarm(door.x, door.z, 22, resisted ? 1.4 : 1, pa);
    if (CBZ.cityPanic && armed) CBZ.cityPanic(door.x, door.z, 1.2, pa);
    if (CBZ.cityTagWitnesses) CBZ.cityTagWitnesses(door.x, door.z, armed ? 60 : 35, "robbery");
    CBZ.city.addRespect(resisted ? 4 : 2);
    // (Frontier's sheriff comes from his office, src/frontier/law.js: nobody appears in an empty street)
    if (CBZ.citySpawnCop && armed && !(CBZ.frontier && CBZ.frontier.lawStation) && (resisted || Math.random() < 0.5)) {
      // an officer who was round the corner: on a pavement, where you cannot see him come from (he was put down thirty
      // metres off at any angle, in front of your eyes or inside the house across the street). Nowhere like it, and he is
      // not there: the call goes out all the same (cityCrime above) and they come from the precinct.
      const A = arena(); let best = null;
      for (let i = 0; i < 14 && A && A.randomSidewalkPoint; i++) {
        const q = A.randomSidewalkPoint(), d = Math.hypot(q.x - door.x, q.z - door.z);
        if (d < 24 || d > 110 || best && d > best.d || CBZ.npcTransitionSafe && !CBZ.npcTransitionSafe(q.x, q.z, { minDistance: 24, occlusion: true })) continue;
        best = { x: q.x, z: q.z, d: d };
      }
      if (best) CBZ.citySpawnCop(best.x, best.z, false);
    }
    return true;
  }

  // ============================================================
  //  EXTORT — the conquest verb. Acceptance is the owner's arithmetic:
  //  fear of you vs faith in whoever already runs the block.
  // ============================================================
  function acceptChance(lot, rec) {
    let c = 0.3;
    c += rec.fear * 0.4;                                   // a terrified owner signs
    c += Math.min(0.45, unavengedCount(rec) * 0.15);       // robberies nobody answered — the grip already slipped
    c += Math.min(0.2, (g.respect || 0) / 400);            // your name carries
    const rb = grudgeVsPlayer(lot);
    if (rb) c += 0.15;                                     // "yesterday YOU proved nobody stops you"
    c += (rec.favor || 0) * 0.45;                          // you brought him his money back
    c += Math.min(0.12, answered() * 0.03);                // word gets round about who turns up
    if (rec.gang) c -= rec.trust * 0.55;                   // faith in the current crew resists you
    if (ownerBrave(lot)) c -= 0.22;                        // brave owners hold out
    if (lot.kind === "bank" || lot.kind === "casino") c -= 0.15;  // real security to lean on
    return clamp(c, 0.05, 0.95);
  }

  // how many robberies on your book you have answered: the street's opinion of you
  function answered() { let n = 0; for (const [, r] of state) if (isPlayerSide(r.gang)) for (const rb of r.robs) if (rb.a) n++; return n; }

  // WHOSE book a store you lean on lands on (see extortCounter)
  function bookFor() {
    const courting = (!playerSideId() && CBZ.cityProspectGangId) ? CBZ.cityProspectGangId() : null;
    return { side: playerSideId() || courting || "player", courting: courting };
  }

  /* OFFER PROTECTION: the same arrangement, asked for with your hands empty.
     Nobody is scared of a stranger, so it is a harder sell than the gun; but
     it is no crime, nobody draws on you, and a man who said no today can be
     asked tomorrow. What he says tells you why. */
  function offerProtection(lot) {
    if (!on() || !lot || g.mode !== "city") return false;
    const rec = recFor(lot), v = vendorOf(lot), B = bookFor();
    if (rec.gang && (isPlayerSide(rec.gang) || rec.gang === B.side)) return false;
    const say2 = function (t, c) { if (v && CBZ.citySay) CBZ.citySay(v, t, c || "#cfe6ff", 3.2); };
    if (rec.no === dayNow()) { say2("I said no. Ask me tomorrow."); return true; }
    if (rng() < clamp(acceptChance(lot, rec) - 0.1, 0.03, 0.95)) { sign(lot, rec, B); return true; }
    rec.no = dayNow();
    if (grudgeVsPlayer(lot)) say2("You robbed me. Now you want to protect me?", "#ffb09b");
    else if (rec.gang) { say2("I already pay the " + sideName(rec.gang) + ". Take it up with them."); const gp = gangRec(rec.gang); if (gp && !gp.playerFriendly && CBZ.cityGangProvoke) CBZ.cityGangProvoke(gp.id, 0.15); }
    else if (ownerBrave(lot)) say2("I keep my own under the counter. Thanks.");
    else if ((g.respect || 0) < 40 && !answered()) say2("From who? I've never heard of you.");
    else say2("Not today. Things are quiet.");
    return true;
  }

  function extortCounter(lot) {
    if (!on() || !lot || g.mode !== "city") return false;
    // WHOSE book does this store land on? A member's or boss's extortions sign
    // to their crew; a solo hustler's to his own name (founding is where that
    // leads). A PROSPECT is the special case that wires joining to the racket:
    // while you're courting a crew, the store you lean on is a GIFT — it signs
    // to THEM, and bringing the crew a paying business is worth more standing
    // than any errand. Put-in-work, the racket way.
    const courting = (!playerSideId() && CBZ.cityProspectGangId) ? CBZ.cityProspectGangId() : null;
    const mySide = playerSideId() || courting || "player";
    const rec = recFor(lot);
    const v = vendorOf(lot);
    const door = lotDoor(lot);
    const pa = playerActor();
    const prevGang = rec.gang;

    if (isPlayerSide(rec.gang)) { if (v && CBZ.citySay) CBZ.citySay(v, rec.gang === "player" ? "I already pay you." : "I already pay your people.", "#cfe6ff", 2.4); return true; }
    if (rec.gang && rec.gang === mySide) { if (v && CBZ.citySay) CBZ.citySay(v, "I pay the " + sideName(mySide).replace(/^the /i, "") + " already. Ask them.", "#cfe6ff", 2.6); return true; }

    // the crime is the DEMAND, not the outcome — heat files either way
    if (CBZ.cityCrime) CBZ.cityCrime(50, { x: door.x, z: door.z, type: "extortion" });
    if (v && CBZ.cityRelShift) CBZ.cityRelShift(v, "extorted");
    rec.fear = clamp(rec.fear + 0.08, 0, 1);

    const chance = acceptChance(lot, rec);
    if (rng() >= chance) {
      // REFUSED. A brave keeper squares up; a loyal one names his crew; word
      // reaches the protector either way — leaning on their store is a slight.
      if (v && ownerBrave(lot) && v.armed) {
        v.rage = pa || null; v.state = "fight"; v.fear = 0;
      } else if (rec.gang) {
        const nm = sideName(rec.gang);
        if (v && CBZ.citySay) CBZ.citySay(v, "The " + nm + " keep us safe. Walk away.", "#cfe6ff", 2.6);
        const gp = gangRec(rec.gang);
        if (gp && !gp.playerFriendly && CBZ.cityGangProvoke) CBZ.cityGangProvoke(gp.id, 0.3);
        rec.trust = clamp(rec.trust + 0.05, 0, 1);         // saying no and surviving PROVES the crew
      } else {
        if (v && CBZ.citySay) CBZ.citySay(v, "We don't pay. Get out.", "#cfe6ff", 2.2);
      }
      return true;
    }

    sign(lot, rec, { side: mySide, courting: courting });
    return true;
  }

  // ACCEPTED — the store signs. If a crew already ran it, this is a TAKING.
  function sign(lot, rec, B) {
    const mySide = B.side, courting = B.courting, prevGang = rec.gang, v = vendorOf(lot), door = lotDoor(lot), pa = playerActor();
    if (prevGang && !isPlayerSide(prevGang)) rec._prevGang = prevGang;   // the reclaim director knows who was wronged
    rec.gang = mySide; rec.by = "player";
    rec.trust = clamp(0.3 + rec.fear * 0.3 + (rec.favor || 0) * 0.3, 0, 1);         // fear-bought loyalty starts thin
    rec.sinceDay = dayNow(); rec.paidDay = dayNow();
    rec.owed = 0; rec.reclaim = 0; rec.short = 0; rec.lost = 0;
    const trib = tributeOf(lot);
    // ONE line from the owner carries the whole arrangement — the price, the
    // drawer, the plea. No narrator explains a mechanic the man just agreed to.
    if (v && CBZ.citySay) CBZ.citySay(v, "Okay. Okay. " + money(trib) + " a day.", "#ffd9a8", 3.2);
    // (nobody prints it: "PROTECTION SIGNED" came from the newspaper, and what he collected from his bank)
    CBZ.city.addRespect(prevGang ? 8 : 4);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud();  // zones re-derive with the new store

    // THE CAREER READS THE DEED. A courting prospect just brought the crew a
    // paying business — the loudest possible "let me in". A patched member
    // grew the crew's book — contribution + an order filled, which is exactly
    // what the rank ladder promotes on (cityMemberPutInWork runs the check).
    // Either way the CREW speaks, by name, on the phone — never a narrator.
    if (courting && mySide === courting) {
      if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(courting, 12);
      if (CBZ.cityProspectShop) CBZ.cityProspectShop(courting);
      note(storeName(lot) + "? That was you? That's earner work, kid. The boss heard your name today.", 3.6, { from: bossNameOf(courting) });
    } else if (mySide !== "player" && g.cityMembership && g.cityMembership.gangId === mySide) {
      if (CBZ.cityMemberPutInWork) { CBZ.cityMemberPutInWork("order", 1); CBZ.cityMemberPutInWork("cash", trib * 2); }
      if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(mySide, 6);
      note(storeName(lot) + " is on your book now. " + money(trib) + " a day. Don't let the drawer sit.", 3.4, { from: bossNameOf(mySide) });
    }

    // the crew you took it FROM answers — that's the war the owner asked for
    if (prevGang && !isPlayerSide(prevGang)) {
      const gp = gangRec(prevGang);
      if (gp && !gp.absorbed && !gp.playerFriendly) {
        if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(gp.id, 0.8);
        if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gp.id, -15);
        if (CBZ.citySetRelation) CBZ.citySetRelation(mySide === "player" ? "player" : mySide, gp.id, "war");
        gp.hostility = Math.min(5, (gp.hostility || 0) + 1.5);
        rec.reclaim = 2;                                    // they WILL come back for it
        if (pa) sendHunters(gp, pa, door.x, door.z, 2);
        news("The " + gp.name + " just lost " + storeName(lot) + " — " + (mySide === "player" ? "somebody new is" : "the " + sideName(mySide) + " are") + " collecting on that block.");
      }
    }
  }

  // ============================================================
  //  COLLECT — walk your rounds. The envelope was filled out of the shop's real
  //  takings when the day turned (runDailyBooks), so what you were told is
  //  there is there. A keeper who came up short says so.
  //  RANK_CUT: the ladder is the pay grade — gangs.js's rank keys, a rising
  //  share of every round you run for an NPC crew you're patched into.
  // ============================================================
  const RANK_CUT = { prospect: 0.15, lookout: 0.2, runner: 0.25, soldier: 0.3, enforcer: 0.35, lt: 0.4 };
  function collectCounter(lot) {
    if (!on() || !lot) return false;
    const rec = state.get(lot);
    if (!rec || !isPlayerSide(rec.gang) || rec.owed <= 0) return false;
    const paid = rec.owed | 0;
    const v = vendorOf(lot);
    rec.owed = 0;
    rec.paidDay = dayNow();
    rec.trust = clamp(rec.trust + 0.04, 0, 1);             // a protector who SHOWS UP is believed
    const m = g.cityMembership;
    if (m && rec.gang === m.gangId) {
      // riding with a crew: the collector keeps a RANK-SCALED cut and the rest
      // kicks up — the ladder is the pay grade (a prospect runs rounds for
      // scraps, a lieutenant keeps 40 on the hundred), and the books remember
      // who brought it in, which is what the promotion check reads.
      const cut = Math.round(paid * (RANK_CUT[m.rank] != null ? RANK_CUT[m.rank] : 0.3));
      CBZ.city.addCash(cut);
      const gp = gangRec(m.gangId);
      if (gp) gp.treasury = Math.min(8000, (gp.treasury || 0) + (paid - cut));
      if (CBZ.cityMemberPutInWork) CBZ.cityMemberPutInWork("cash", paid - cut);
    } else {
      CBZ.city.addCash(paid);
    }
    if (CBZ.sfx) CBZ.sfx("coin");
    if (v && CBZ.citySay) CBZ.citySay(v, rec.short > 0 ? "That's what there is. I'm " + money(rec.short) + " short." : "We're square. Keep the wolves off, yeah?", "#cfe6ff", 2.2);
    return true;
  }

  /* ============================================================
     THE CHASE (city/chase.js runs it; this is what it means to the book).
     ============================================================ */
  CBZ.cityRacketMine = function (lot) { const r = state.get(lot); return !!(r && isPlayerSide(r.gang) && r.by === "player"); };
  CBZ.cityRacketOwnerName = ownerName;
  // the thief has the envelope too: it was in the drawer with the rest
  CBZ.cityRacketEnvelopeTaken = function (lot) { const r = state.get(lot); if (!r || !CBZ.cityRacketMine(lot)) return 0; const n = r.owed | 0; r.owed = 0; if (n > 0) { r.gone = n; r.goneDay = dayNow(); } return n; };
  CBZ.cityRacketRobbed = function (lot, by, loot, ped, gang) {
    if (!on()) return null;
    const rec = recFor(lot), e = recordRob(lot, by, loot, ped && ped.name);
    e._ped = ped; e._chase = true;
    respondToRob(lot, rec, e, by, ped, true);
    return e;
  };
  // how: "caught" (you have the money), "down" (he is dead with it), "law" (the
  // police have him, the shop has its money), "gone" / "home" (he got away)
  CBZ.cityRacketChaseOver = function (lot, how, loot, ped, e) {
    const rec = state.get(lot);
    if (!rec || !on()) return;
    if (how === "men") { if (e) e.a = 1; rec.lost = 0; return; }                                   // (his thanks come with the money: cityRacketBrought)
    if (how === "caught" || how === "down") {
      if (e) e.a = 1;
      rec.lost = 0;
      rec.trust = clamp(rec.trust + 0.12, 0, 1);
      if (rec.gang && !isPlayerSide(rec.gang)) return;
      if (how === "down" && isPlayerSide(rec.gang)) note("They tell me he won't be back. Good.", 3, { from: ownerName(lot) + " · " + storeName(lot), app: "biz" });
      return;
    }
    if (how === "law" || how === "guard") {                 // nobody's fault, and nobody's credit
      if (e) e.a = 1;
      const env = isPlayerSide(rec.gang) ? Math.min(rec.gone || 0, loot) : 0; if (env > 0) { rec.gone = 0; const r = CBZ.cityTill.take(lot, { point: "safe", max: env, by: "racket" }); rec.owed += (r && r.taken) | 0; }      // (your envelope with it)
      if (e && e._helped && isPlayerSide(rec.gang) && rec.by === "player") { rec.lost = 0; rec.trust = clamp(rec.trust + 0.14, 0, 1); rec.glad = Math.max(rec.glad || 0, 0.4); note("The police say you had him standing there when they came. That's what I pay for.", 3.6, { from: ownerName(lot) + " · " + storeName(lot), app: "biz" }); }
      else if (isPlayerSide(rec.gang) && rec.by === "player") note(how === "guard" ? "My man at the door got him. I have my money back." : "The police got him. I have my money back, no thanks to anybody.", 3.4, { from: ownerName(lot) + " · " + storeName(lot), app: "biz" });
      return;
    }
    if (!isPlayerSide(rec.gang) || rec.by !== "player") return;
    rec.lost++;
    rec.trust = clamp(rec.trust - 0.18, 0, 1);              // (on top of the robbery itself)
    const from = { from: ownerName(lot) + " · " + storeName(lot), app: "biz" };
    if (rec.lost >= 2 || rec.trust <= 0.02) dropYou(lot, rec, "That's twice. I'm not paying for nothing. We're done.", from);
    else note("He got clean away with " + money(loot) + ". What am I paying you for?", 4, from);
  };
  // a night at a motel that pays you (city/motelwatch.js): somebody saw to it, or nobody did
  CBZ.cityRacketNight = function (lot, good, line) {
    const rec = state.get(lot); if (!rec || !on() || !CBZ.cityRacketMine(lot)) return false;
    const from = { from: ownerName(lot) + " · " + storeName(lot), app: "biz" };
    if (good) { rec.lost = 0; rec.trust = clamp(rec.trust + 0.12, 0, 1); if (CBZ.city.addRespect) CBZ.city.addRespect(2); note(line, 3.4, from); return true; }
    rec.lost++; rec.trust = clamp(rec.trust - 0.18, 0, 1);
    if (rec.lost >= 2 || rec.trust <= 0.02) dropYou(lot, rec, line + " That's twice. We're done.", from); else note(line + " What am I paying you for?", 4.2, from);
    return true;
  };
  function dropYou(lot, rec, line, from) {
    rec.gang = null; rec.by = null; rec.owed = 0; rec.short = 0; rec.trust = 0; rec.lost = 0; rec.favor = 0; rec.glad = 0; rec.gone = 0; rec.fear = clamp(rec.fear - 0.1, 0, 1);
    note(line, 4.5, from);
    if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud();
  }
  function giveBack(lot) {
    const n = CBZ.cityThief ? CBZ.cityThief.giveBack(lot) : 0;
    if (!(n > 0)) { const v0 = vendorOf(lot); if (v0 && CBZ.citySay) CBZ.citySay(v0, "Then where is it?", "#cfe6ff", 2.2); return false; }
    const rec = recFor(lot), v = vendorOf(lot);
    // (your own envelope was in it: he puts that back where it was, for you. It went into his till with the rest)
    const env = isPlayerSide(rec.gang) ? Math.min(rec.gone || 0, n) : 0; rec.owed += env; rec.gone = 0;
    if (CBZ.cityTill.deposit && n - env > 0) CBZ.cityTill.deposit(lot, n - env);
    rec.favor = rec.glad = 1; rec.lost = 0; rec.fear = clamp(rec.fear - 0.1, 0, 1);
    rec.trust = clamp(rec.trust + 0.35, 0, 1);
    CBZ.city.addRespect(4);
    if (v && CBZ.citySay) CBZ.citySay(v, isPlayerSide(rec.gang) ? (env > 0 ? "All of it? Then this is yours, like always." : "All of it? Never thought I'd see that again.") : "You brought it BACK? Nobody does that.", "#cfe6ff", 3.4);
    if (CBZ.sfx) CBZ.sfx("coin");
    return true;
  }
  // one of yours walked in with it (city/chase.js): the shop has its own, and your envelope is an envelope again
  CBZ.cityRacketBrought = function (lot, n, env, man, e, whole) {
    const rec = recFor(lot), v = vendorOf(lot); env = Math.min(env | 0, n);
    if (CBZ.cityTill.deposit && n - env > 0) CBZ.cityTill.deposit(lot, n - env);
    rec.owed += env; rec.gone = Math.max(0, (rec.gone || 0) - env); if (e) e.a = 1;
    rec.favor = 1; rec.glad = Math.max(rec.glad || 0, 0.8); rec.lost = 0; rec.trust = clamp(rec.trust + 0.25, 0, 1); rec.fear = clamp(rec.fear - 0.05, 0, 1);
    if (v && CBZ.citySay) CBZ.citySay(v, whole ? "All of it? Tell him I won't forget this." : "That's most of it. Tell him thanks.", "#cfe6ff", 3.4);
    note((man && man.name || "Your man") + " just put " + money(n) + " on my counter. " + (rec.owed > 0 ? "Your envelope is here, and it won't be a thin one." : "I won't forget it."), 4, { from: ownerName(lot) + " · " + storeName(lot), app: "biz" });
    if (CBZ.sfx) CBZ.sfx("coin");
  };
  /* HE CANNOT PAY YOU THIS WEEK. What you make of that is between you and him, at his counter: let it go, and he will
     not forget it; or have it out of the back all the same, and he will not forget that either. (Run the thief down and
     bring it, and there is nothing to settle.) */
  function settle(lot, easy) {
    const rec = recFor(lot), v = vendorOf(lot), n = rec.gone | 0; if (!(n > 0)) return false;
    const say2 = function (t, c) { if (v && CBZ.citySay) CBZ.citySay(v, t, c || "#cfe6ff", 3.2); };
    rec.gone = 0; rec.short = 0;
    if (easy) { rec.glad = Math.max(rec.glad || 0, 0.6); rec.trust = clamp(rec.trust + 0.12, 0, 1); rec.fear = clamp(rec.fear - 0.05, 0, 1); say2("You mean it? Next week, then. All of it."); return true; }
    const r = CBZ.cityTill.take(lot, { point: "safe", max: n, by: "racket" }), got = (r && r.taken) | 0;
    rec.fear = clamp(rec.fear + 0.14, 0, 1); rec.trust = clamp(rec.trust - 0.16, 0, 1); rec.favor = rec.glad = 0;
    if (got > 0) { CBZ.city.addCash(got); if (CBZ.sfx) CBZ.sfx("coin"); }
    say2(got >= n ? "That was the rent. Here. Take it." : got > 0 ? "That's all there is. He had the rest." : "There IS nothing. Look for yourself.", "#ffb09b");
    if (rec.trust <= 0.02) dropYou(lot, rec, "First him, then you. I'm better off with nobody.", { from: ownerName(lot) + " · " + storeName(lot), app: "biz" });
    return true;
  }
  // money you took off a thief and said nothing about: a day later he knows
  function heardYouKeptIt(day) {
    if (!CBZ.cityThief) return;
    for (const w of CBZ.cityThief.recovered()) {
      if (day - w.day < 1) continue;
      CBZ.cityThief.forget(w.lot);
      const rec = state.get(w.lot);
      if (!rec || !isPlayerSide(rec.gang)) continue;
      rec.trust = clamp(rec.trust - 0.3, 0, 1); rec.favor = rec.glad = 0;
      const from = { from: ownerName(w.lot) + " · " + storeName(w.lot), app: "biz" };
      if (rec.trust <= 0.02) dropYou(w.lot, rec, "You caught him and you kept my " + money(w.amt) + ". Find somebody else.", from);
      else note("I heard you caught him. Funny, nobody brought me my " + money(w.amt) + ".", 4, from);
    }
  }

  // ============================================================
  //  KICK-UP — "rob and bring the stolen money to gang HQ." A member's hot
  //  cut walks in on foot: stand at your crew's HQ and the books settle.
  // ============================================================
  let hotCash = 0;              // the cut you owe the crew from freelance scores
  function hqPoint() {
    const gid = playerSideId();
    if (!gid) return null;
    if (CBZ.cityGangHQ) { try { const h = CBZ.cityGangHQ(gid === "player" ? "player" : gid); if (h) return h; } catch (e) {} }
    const rec2 = gangRec(gid); return rec2 && rec2.center ? rec2.center : null;
  }
  function tickKickup() {
    if (hotCash <= 0) return;
    const gid = memberCrewId();                   // a debt to a crew you RIDE WITH — a boss owes nobody
    if (!gid) { hotCash = 0; return; }            // left the life — nobody to owe
    const hq = hqPoint();
    if (!hq) return;
    const P = CBZ.player;
    if (!P || Math.hypot(P.pos.x - hq.x, P.pos.z - hq.z) > 16) return;
    const pay = Math.min(hotCash, g.cash | 0);
    if (pay <= 0) return;
    g.cash -= pay; hotCash = 0;
    const gp = gangRec(gid);
    if (gp && !gp.isPlayer) gp.treasury = Math.min(8000, (gp.treasury || 0) + pay);
    if (CBZ.cityMemberPutInWork) CBZ.cityMemberPutInWork("cash", pay);
    if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gid, 6);
    // the boss takes the envelope in person when he's standing right there
    const boss = gp && gp.boss && !gp.boss.dead ? gp.boss : null;
    if (boss && CBZ.citySay && Math.hypot(boss.pos.x - P.pos.x, boss.pos.z - P.pos.z) < 14) {
      CBZ.citySay(boss, "$" + pay + ". All there.", "#ffd9a8", 2.8);
    } else {
      note("$" + pay + ", counted twice. The books remember who walks it in themselves.", 2.8, { from: bossNameOf(gid) });
    }
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  // ============================================================
  //  THE CREW CAREER — joining, rising and running a gang all route through
  //  the racket now. A PROSPECT brings the crew a store (extortCounter's
  //  courting path). A MEMBER gets WORK — one live job at a time, generated
  //  from the crew's actual ledger, never invented (contracts.js doctrine):
  //    avenge — a crew store was robbed and nobody answered; the robber still
  //             walks, carrying the take. Drop him. (fights the exact failure
  //             that loses stores — the member IS the pursuit)
  //    sign   — a ripe business near crew turf; lean on it for the crew
  //    rounds — your book's drawers are heavy; walk the collections
  //  Every completion credits cityMemberPutInWork, which runs the PROMOTION
  //  check itself — the rank ladder climbs on racket deeds. A FOUNDED boss
  //  gets no jobs; he gets soldiers who defend the book (op defense below)
  //  and runners who walk the rounds (runDailyBooks' delegation).
  // ============================================================
  let crewJob = null;           // {kind, gangId, lot, ped, made} — one at a time

  function memberCrewId() { const m = g.cityMembership; return m ? m.gangId : null; }
  function pedAlive(p) { return !!(p && !p.dead && (CBZ.cityPeds || []).indexOf(p) >= 0); }

  function jobWaypoint(x, z, label) {
    if (CBZ.fullMap && CBZ.fullMap.setWaypoint) { try { CBZ.fullMap.setWaypoint(x, z, label); } catch (e) {} }
  }
  function makeCrewJob() {
    const gid = memberCrewId();
    if (!gid || crewJob) return;
    // 1) AVENGE — the standing insult: an unavenged rob with the robber alive
    for (const [lot, rec] of state) {
      if (rec.gang !== gid || lot.demolished) continue;
      for (let i = rec.robs.length - 1; i >= 0; i--) {
        const rb = rec.robs[i];
        if (rb.a || !pedAlive(rb._ped)) continue;
        crewJob = { kind: "avenge", gangId: gid, lot: lot, ped: rb._ped, entry: rb, made: dayNow() };
        note((rb._ped.name || "Some clown") + " hit " + storeName(lot) + " for " + money(rb.c) + " and he's still breathing. That's OUR block. Handle it.", 4, { from: bossNameOf(gid), urgent: true });
        if (CBZ.cityMarkTarget) CBZ.cityMarkTarget(rb._ped);
        return;
      }
    }
    // 2) SIGN — grow the book: the fattest unprotected business near the crew
    const gp = gangRec(gid);
    if (gp && gp.center) {
      let best = null, bs = -1;
      for (const lot of shopLots()) {
        if (!racketable(lot)) continue;
        const rec = state.get(lot);
        if (rec && rec.gang) continue;
        const d = crewDist(gp, lot.cx, lot.cz);
        if (d > 300) continue;
        const s = (lot._rkFlow || 0) - d * 0.15;
        if (s > bs) { bs = s; best = lot; }
      }
      if (best) {
        crewJob = { kind: "sign", gangId: gid, lot: best, made: dayNow() };
        note(ownerName(best) + " over at " + storeName(best) + " pays nobody. Fix that.", 3.6, { from: bossNameOf(gid) });
        jobWaypoint(best.cx, best.cz, storeName(best));
        return;
      }
    }
    // 3) ROUNDS — the drawers are heavy on your own book
    let owed = 0;
    for (const [lot, rec] of state) if (rec.gang === gid && rec.by === "player" && !lot.demolished) owed += rec.owed;
    if (owed >= 150) {
      crewJob = { kind: "rounds", gangId: gid, made: dayNow() };
      note(money(owed) + " sitting in drawers on YOUR book. Money on the street is money losing weight, walk your rounds.", 3.2, { from: bossNameOf(gid) });
    }
  }
  function tickCrewJob() {
    if (!crewJob) { makeCrewJob(); return; }
    const gid = memberCrewId();
    if (!gid || gid !== crewJob.gangId) { crewJob = null; return; }    // left the crew — the work went with it
    if (dayNow() - crewJob.made > 3) { crewJob = null; return; }       // stale — the street moved on
    if (crewJob.kind === "avenge") {
      const p = crewJob.ped;
      if (!p || (!p.dead && (CBZ.cityPeds || []).indexOf(p) < 0)) { crewJob = null; return; }   // despawned — gone for good
      if (p.dead) {
        const near = CBZ.player && Math.hypot(CBZ.player.pos.x - p.pos.x, CBZ.player.pos.z - p.pos.z) < 90;
        crewJob.entry.a = 1;
        const rec = state.get(crewJob.lot);
        if (rec) rec.trust = clamp(rec.trust + (near ? 0.25 : 0.1), 0, 1);
        if (near) {
          if (CBZ.cityMemberPutInWork) { CBZ.cityMemberPutInWork("body", 1); CBZ.cityMemberPutInWork("standing", 0.15); }
          if (CBZ.cityGangAddStanding) CBZ.cityGangAddStanding(gid, 8);
          note("Heard. " + ownerFirst(crewJob.lot) + " saw us answer, and the boss knows whose work it was.", 3.6, { from: bossNameOf(gid) });
        } else {
          note(((crewJob.ped && crewJob.ped.name) || "The robber") + "'s done. The block heard.", 2.6, { from: bossNameOf(gid) });
        }
        crewJob = null;
      }
    } else if (crewJob.kind === "sign") {
      const rec = state.get(crewJob.lot);
      if (crewJob.lot.demolished) { crewJob = null; return; }
      if (rec && rec.gang === gid) {
        if (CBZ.cityMemberPutInWork) CBZ.cityMemberPutInWork("order", 1);
        note(storeName(crewJob.lot) + "'s paying. Good.", 2.6, { from: bossNameOf(gid) });
        crewJob = null;
      } else if (rec && rec.gang) { crewJob = null; }                  // somebody else got there
    } else if (crewJob.kind === "rounds") {
      let owed = 0;
      for (const [lot, rec] of state) if (rec.gang === gid && rec.by === "player" && !lot.demolished) owed += rec.owed;
      if (owed < 60) {
        if (CBZ.cityMemberPutInWork) CBZ.cityMemberPutInWork("order", 1);
        note("Books are square. That's how it's done.", 2.4, { from: bossNameOf(gid) });
        crewJob = null;
      }
    }
  }

  // OWNERSHIP FOLLOWS THE CROWN. A crew that gets ABSORBED (you killed its
  // boss and claimed it, or succeeded him from inside) stops existing — its
  // protection book has to go somewhere. If you run a crew now, it's YOURS
  // (the whole point of a takeover: the income comes with the turf); with no
  // player crew standing, the stores shake loose and the map opens up.
  function sweepAbsorbed() {
    let inherited = 0, freed = 0;
    const youRun = !!(CBZ.cityPlayerGangExists && CBZ.cityPlayerGangExists());
    for (const [lot, rec] of state) {
      if (!rec.gang || rec.gang === "player" || isPlayerSide(rec.gang)) continue;
      const gp = gangRec(rec.gang);
      if (gp && !gp.absorbed) continue;
      if (youRun) { rec.gang = "player"; rec.by = "player"; rec.trust = Math.min(rec.trust, 0.4); inherited++; }
      else { rec.gang = null; rec.owed = 0; freed++; }
    }
    if (inherited) {
      news(inherited + " protected store" + (inherited > 1 ? "s" : "") + " changed hands with the crew — they kick up to YOU now.");
      if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud();
    } else if (freed) {
      news(freed + " store" + (freed > 1 ? "s" : "") + " shook loose — their crew is gone and nobody collects there.");
      if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud();
    }
  }

  // ============================================================
  //  OWNER MEMORY, WORN ON THE BODY — every posted vendor gets the ledger
  //  applied: a keeper you robbed inside GRUDGE_DAYS meets your return with
  //  a drawn pistol (brave) or raised, shaking hands (meek). The ped is
  //  recycled at 80m; the LOT record is what remembers, so this tick
  //  re-applies to whatever body is currently behind the counter.
  // ============================================================
  function applyOwnerMemory() {
    const P = CBZ.player;
    if (!P || P.dead) return;
    const px = P.pos.x, pz = P.pos.z;
    for (const [lot, rec] of state) {
      if (lot.demolished) continue;
      const v = lot.building && lot.building.vendor;
      if (!v || v.dead) continue;
      const rb = grudgeVsPlayer(lot);
      const d = Math.hypot(v.pos.x - px, v.pos.z - pz);
      if (!rb) { greet(lot, rec, v, d); continue; }
      if (d > 26) { if (v._rkDrewOn) v._rkDrewOn = false; continue; }
      // seed the shared relationship axes so every OTHER system (avoidance,
      // pricing, snitching) reads the grudge too — not just this beat.
      if (!v._rkGrudged) {
        v._rkGrudged = true;
        const rel = CBZ.cityRel && CBZ.cityRel(v);
        if (rel) { rel.grudge = Math.max(rel.grudge || 0, 62); rel.fear = Math.max(rel.fear || 0, ownerBrave(lot) ? 10 : 55); rel.seen = true; }
      }
      if (d > 11 || v._rkDrewOn) continue;
      v._rkDrewOn = true;                          // once per approach
      const days = dayNow() - rb.d;
      const when = days <= 0 ? "today" : days === 1 ? "yesterday" : days + " days ago";
      if (ownerBrave(lot)) {
        // THE OWNER PULLS A GUN INSTEAD OF SAYING HI — armed off the ledger,
        // not the spawn table: the pistol came out of the back room after
        // you cleaned the drawer out.
        if (!v.armed) { v.armed = true; v.weapon = v.weapon || "Pistol"; v.ammo = Math.max(v.ammo | 0, 12); if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(v); } catch (e) {} } }
        v.nerve = Math.max(v.nerve || 0, 0.85);
        v.surrender = false; v.poseHandsUp = false; v.fear = 0;
        v.rage = playerActor() || null; v.state = "fight"; v.mem = playerActor() || null;
        if (CBZ.citySay) CBZ.citySay(v, "YOU. You robbed us " + when + ".", "#ff9b8b", 3);
      } else {
        if (CBZ.citySurrender) CBZ.citySurrender(v, { hold: 4, pause: 1, fear: 10, toward: playerActor(), panic: false });
        if (CBZ.citySay) CBZ.citySay(v, "P-please. Take what you want.", "#ffd9a8", 3);
        rec.fear = clamp(rec.fear + 0.05, 0, 1);   // terror compounds — extortion gets easier
      }
    }
  }

  // once a visit, and only when there is something between you
  function greet(lot, rec, v, d) {
    if (d > 20) { v._rkMet = false; return; }
    if (d > 6.5 || v._rkMet || v.surrender || v.rage || !CBZ.citySay) return;
    v._rkMet = true;
    const back = CBZ.cityThief ? CBZ.cityThief.owes(lot) : 0;
    let line = "";
    if (isPlayerSide(rec.gang)) line = back > 0 ? "Did you get him? Did you get my money?" : rec.gone > 0 ? "He had your envelope too. I've got nothing for you this week." : rec.lost ? "Where were you?" : rec.owed > 0 ? "I've got your envelope here." : rec.trust > 0.7 ? "Good to see you." : "";
    else if (back > 0) line = "You were after him. Did you catch him?";
    else if (rec.fear > 0.6) line = "Whatever you need. Just, please.";
    else if (rec.favor) line = "There he is. I haven't forgotten.";
    if (line) CBZ.citySay(v, line, "#ffd9a8", 2.8);
  }

  // service refusal rides the same ledger: shops.js asks cityVendorRefuses
  // before opening the panel — a keeper you robbed this window won't trade.
  let _refuseWrapDone = false;
  function ensureRefuseWrap() {
    if (_refuseWrapDone) return;
    const prev = CBZ.cityVendorRefuses;
    if (typeof prev !== "function") return;        // social.js not up yet — retry next tick
    _refuseWrapDone = true;
    if (prev._racketWrap) return;
    const w = function (ped) {
      if (prev(ped)) return true;
      if (!on() || !ped || !ped.vendor) return false;
      return !!grudgeVsPlayer(ped.vendor);
    };
    w._racketWrap = true;
    CBZ.cityVendorRefuses = w;
  }

  // ============================================================
  //  THE NPC RACKET DIRECTOR — rival crews play the same game: sign stores
  //  near their turf, collect daily, rob stores an ENEMY protects (a real
  //  walking robber carrying real cash), and reclaim what was taken.
  //  Time-sliced like turf.js's director; nothing here spawns a body.
  // ============================================================
  const ops = [];               // live walking ops: {kind:"rob"|"reclaim", ped, lot, gang, targetGangId, t, phase}

  function liveGangs() {
    return (CBZ.cityGangs || []).filter((x) => x && !x.isPlayer && !x.absorbed && !x.kind && x.turf && x.turf.length);
  }
  function nearPlayer(x, z, r) {
    const P = CBZ.player; if (!P || !P.pos) return false;
    const dx = P.pos.x - x, dz = P.pos.z - z; return dx * dx + dz * dz < r * r;
  }

  // a store worth SIGNING for `gang`: unprotected (or barely-held), near its
  // turf, real flow. Extortion-minded crews (cosa's extortsBiz) reach further.
  function pickSignTarget(gang) {
    const reach = gang.extortsBiz ? 340 : 240;
    let best = null, bs = -1;
    for (const lot of shopLots()) {
      if (!racketable(lot)) continue;
      const rec = state.get(lot);
      if (rec && rec.gang) continue;               // signed already — taking is a different op
      const d = crewDist(gang, lot.cx, lot.cz);
      if (d > reach) continue;
      const s = (lot._rkFlow || 0) - d * 0.2 + rng() * 30;
      if (s > bs) { bs = s; best = lot; }
    }
    return best;
  }
  function npcSign(gang, lot) {
    const rec = recFor(lot);
    // the owner's arithmetic again — a crew's fear factor is its local muscle
    const chance = clamp(0.35 + rec.fear * 0.3 + Math.min(0.3, (gang.hostility || 0) * 0.06) + (gang.extortsBiz ? 0.15 : 0), 0.1, 0.9);
    if (rng() >= chance) { rec.fear = clamp(rec.fear + 0.04, 0, 1); return false; }
    rec.gang = gang.id; rec.by = gang.id;
    rec.trust = 0.35 + rng() * 0.2;
    rec.sinceDay = dayNow(); rec.paidDay = dayNow(); rec.owed = 0;
    if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud();
    return true;
  }

  /* A TOWN YOU HAVE NEVER BEEN TO ALREADY PAYS SOMEBODY. The director signs one
     store every half minute, city-wide, so a town with a crew house in it stood
     there with nobody on its book. The first time the board is read in a world
     whose towns have crews (Frontier: CITY.crewBenchM), most of a town's shops
     are already the crew's, by the shop's own hash: the brave ones hold out. */
  let seeded = false;
  function seedTowns() {
    if (seeded || !(CBZ.CITY && CBZ.CITY.crewBenchM) || !liveGangs().length) return;
    seeded = true;
    if (_blob) return;                                    // a saved board is the board
    for (const lot of shopLots()) {
      if (!racketable(lot) || state.get(lot)) continue;
      let gp = null, bd = 260;
      for (const c of liveGangs()) { const d = crewDist(c, lot.cx, lot.cz); if (d < bd) { bd = d; gp = c; } }
      if (!gp || !gp.turf.some(function (l) { return l.town && Math.hypot(l.cx - lot.cx, l.cz - lot.cz) < 260; })) continue;
      const h = CBZ.hash01 ? CBZ.hash01(lot.cx, lot.cz, 7411) : rng();
      if (h > (ownerBrave(lot) ? 0.35 : 0.75)) continue;
      const rec = recFor(lot);
      rec.gang = gp.id; rec.by = gp.id; rec.trust = 0.25 + h * 0.5; rec.fear = 0.2 + h * 0.3; rec.sinceDay = dayNow(); rec.paidDay = dayNow();
    }
    if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud();
  }

  /* SOMEBODY OFF THE STREET. Not every robber is sent. While you are about, now
     and then a man hard up enough walks into a shop: one of yours if you have
     one here, else any. A shop whose protector answers is a worse idea. */
  function strayThief() {
    if (!CBZ.cityThief || CBZ.cityThief.live().length) return false;
    const L = [];
    for (const lot of shopLots()) {
      if (!racketable(lot) || !nearPlayer(lot.cx, lot.cz, 190) || nearPlayer(lot.cx, lot.cz, 16) || lot.kind === "bank" || !vendorOf(lot) || CBZ.cityRacketFresh(lot) || CBZ.cityShopGuardOf && CBZ.cityShopGuardOf(lot)) continue;      // (nor where an armed man stands at the door: he works alone)
      const rec = state.get(lot), mine = !!(rec && isPlayerSide(rec.gang));
      const s = (mine ? 1.2 : 0) + rng() - (rec && rec.gang ? rec.trust * 0.5 : 0) + CBZ.cityTill.holds(lot, { point: "register" }).amount / 900;
      L.push([s, lot]);
    }
    // (nobody about who would do the first one: the next)
    L.sort(function (a, b) { return b[0] - a[0]; });
    return L.slice(0, 5).some(function (q) { return !!CBZ.cityThief.start(q[1]); });
  }

  CBZ.cityStrayThief = strayThief;

  // a store worth ROBBING for `gang`: protected by an ENEMY — a crew it's at
  // war with, or the player's side once that crew has real heat on you. This
  // is where "gang fights won't be random" is enforced: the robbery has a
  // motive (an enemy's income), and the response has one too (keep the owner).
  function pickRobTarget(gang) {
    let best = null, bs = -1;
    for (const [lot, rec] of state) {
      if (!rec.gang || rec.gang === gang.id || lot.demolished) continue;
      if (isPlayerSide(rec.gang) && gang.playerFriendly) continue;   // family doesn't eat family
      if (CBZ.cityRacketFresh(lot)) continue;
      if (rec.reclaim > 0 && rec._prevGang === gang.id) continue;    // a store you mean to TAKE BACK isn't one you stick up — the owner has to want you again
      const protId = rec.gang === "player" ? "player" : rec.gang;
      let enemy = !!(CBZ.cityAtWar && CBZ.cityAtWar(gang.id, protId));
      if (isPlayerSide(rec.gang) && !gang.playerFriendly && (gang.hostility || 0) >= 1) enemy = true;
      if (!enemy && rng() > 0.15) continue;         // mostly wars drive it; a little opportunism
      const d = crewDist(gang, lot.cx, lot.cz);
      if (d > 320) continue;
      if (!nearPlayer(lot.cx, lot.cz, 220)) continue;   // beats are staged where they can be SEEN
      const s = (lot._rkFlow || 0) - d * 0.15 + (isPlayerSide(rec.gang) ? 40 : 0) + rng() * 20;
      if (s > bs) { bs = s; best = lot; }
    }
    return best;
  }

  // an op runner is OURS start to finish: when the errand ends (done, expired,
  // or aborted with the body still breathing and unclaimed) we hand the ped
  // back to the pool ourselves — raidT cleared, post restored — rather than
  // leaving gangs.js's raid-decay to find him. A dead or raging runner is
  // left alone: the brain (or the morgue) owns that body now.
  function releaseRunner(m) {
    if (!m || m.dead || m.rage) return;
    m.raidT = 0; m.raidLot = null;
    if (m.homeGuard) {
      m.guard = m.homeGuard;
      if (m.target && m.target.set) m.target.set(m.homeGuard.x, 0, m.homeGuard.z);
    }
    m.path = null; m.pause = 0;
  }

  function startOpWalk(gang, lot, kind, targetGangId) {
    let runner = null, bd = Infinity;
    for (const m of gang.members || []) {
      if (!freeBody(m) || m.rank === "boss") continue;
      const d = Math.hypot(m.pos.x - lot.cx, m.pos.z - lot.cz);
      if (d < bd) { bd = d; runner = m; }
    }
    if (!runner || bd > 300) return false;
    if (kind === "rob" && CBZ.cityThief) return !!CBZ.cityThief.start(lot, { ped: runner, gang: gang, home: runner.homeGuard || runner.guard || gang.center });
    const door = lotDoor(lot);
    runner.homeGuard = runner.homeGuard || runner.guard;
    runner.guard = { x: door.x, z: door.z };
    if (runner.target && runner.target.set) runner.target.set(door.x, 0, door.z);
    runner.pause = 0; runner.path = null;
    runner.raidT = 40; runner.raidLot = lot; runner.raidGang = null;
    ops.push({ kind: kind, ped: runner, lot: lot, gang: gang, targetGangId: targetGangId || null, t: 40, phase: "walk" });
    return true;
  }

  function tickOps(dt) {
    for (let i = ops.length - 1; i >= 0; i--) {
      const op = ops[i];
      const m = op.ped, lot = op.lot;
      op.t -= dt;
      const gone = !m || m.dead || m.ko > 0 || lot.demolished || op.t <= 0 || m._wRole || m.rage;
      if (gone) {
        // a robber DIED carrying the take: the cash is on the body (ped.cash
        // rides the walk-over loot) — recovery is literal, go pick it up.
        if (op.kind === "rob" && m && m.dead && m._rkLoot > 0) {
          const rec = state.get(lot);
          if (rec) {
            const rb = lastRobBy(rec, op.gang.id);
            if (rb) { rb.a = 1; }
            rec.trust = clamp(rec.trust + 0.15, 0, 1);
            // (whose shop pays him is told where the money lies)
            if (isPlayerSide(rec.gang) && nearPlayer(m.pos.x, m.pos.z, 120)) note("He's down, somebody says. Then my " + money(m._rkLoot) + " is still in his jacket.", 3, { from: ownerName(lot) + " · " + storeName(lot), app: "biz" });
          }
        }
        if (op.kind === "reclaim" && m && m.dead) {
          const rec = state.get(lot);
          if (rec && isPlayerSide(rec.gang)) {
            rec.trust = clamp(rec.trust + 0.15, 0, 1);
            note("You saw that? They came to take us back and you SENT them running. We're with you.", 3.2, { from: ownerName(lot) + " · " + storeName(lot) });
            if (CBZ.cityGangProvoke && !op.gang.playerFriendly) CBZ.cityGangProvoke(op.gang.id, 0.4);
          }
        }
        releaseRunner(m);
        ops.splice(i, 1);
        continue;
      }
      const door = lotDoor(lot);
      // THE BOOK DEFENDS ITSELF: an op moving on a player-side store wakes
      // your soldiers — the founded crew's members near the store, and (when
      // the store rides a crew you're patched into) that crew's own bodies.
      // Once per op; the brain owns the fight from there.
      if (!op._defCalled) {
        const recD = state.get(lot);
        if (recD && isPlayerSide(recD.gang)) {
          op._defCalled = true;
          const mine = CBZ.cityPlayerGangMembers ? CBZ.cityPlayerGangMembers() : [];
          let woke = 0;
          for (const s of mine) {
            if (!s || s.dead || s.restraint || s._occupyGarrison || s.rage) continue;
            if (Math.hypot(s.pos.x - door.x, s.pos.z - door.z) > 80) continue;
            s.rage = m; s.state = "fight"; s.pause = 0; s.path = null; woke++;
            if (woke >= 3) break;
          }
          if (recD.gang !== "player") {
            const crew = gangRec(recD.gang);
            if (crew) woke += sendHunters(crew, m, door.x, door.z, 2);
          }
          if (woke && nearPlayer(door.x, door.z, 200)) note(op.gang.name + " muscle at " + storeName(lot) + ", we see him. On it.", 2.8, { from: sideName(playerSideId() || "player") });
        } else op._defCalled = true;
      }
      const d = Math.hypot(m.pos.x - door.x, m.pos.z - door.z);
      if (op.phase === "walk" && d < 3.2) {
        op.phase = "at"; op.hold = op.kind === "reclaim" ? 4 : 1.6;
      } else if (op.phase === "at") {
        op.hold -= dt;
        const v = vendorOf(lot);
        if (v && !v.surrender && op.kind === "rob" && CBZ.citySurrender) CBZ.citySurrender(v, { hold: 3, fear: 9, toward: m, panic: false });
        if (op.hold > 0) continue;
        if (op.kind === "rob") {
          const r = CBZ.cityTill.take(lot, { point: "register", frac: 0.5 + rng() * 0.4, by: op.gang.name, rob: true });
          const take = (r && r.taken) | 0;
          m.cash = (m.cash | 0) + take;            // ON THE BODY — killable, lootable, recoverable
          m._rkLoot = take;
          const rec = recFor(lot);
          const entry = recordRob(lot, op.gang.id, take, m.name);
          entry._ped = m;
          if (CBZ.cityAlarm) CBZ.cityAlarm(door.x, door.z, 18, 0.9, m);
          respondToRob(lot, rec, entry, op.gang.id, m);
          // walk it home: treasury banks only when the body makes it back
          op.phase = "home"; op.t = Math.min(op.t, 30);
          m.guard = m.homeGuard || (op.gang.center ? { x: op.gang.center.x, z: op.gang.center.z } : m.guard);
          if (m.target && m.target.set && m.guard) m.target.set(m.guard.x, 0, m.guard.z);
          m.path = null; m.pause = 0;
        } else {
          // RECLAIM: the collector stood at the counter unopposed — the owner
          // folds back to the crew that showed up. Stopping this beat (kill
          // or scare the collector) is how a protector KEEPS a taken store.
          const rec = state.get(lot);
          if (rec && !isPlayerSide(op.gang.id) && rec.gang && isPlayerSide(rec.gang)) {
            rec.gang = op.gang.id; rec.by = op.gang.id;
            rec.trust = 0.3; rec.owed = 0; rec.sinceDay = dayNow();
            news("The " + op.gang.name + " took " + storeName(lot) + " back — their collector walked in and nobody stopped him.");
            if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud();
          }
          releaseRunner(m);
          ops.splice(i, 1);
        }
      } else if (op.phase === "home") {
        const home = m.guard || m.homeGuard;
        if (home && Math.hypot(m.pos.x - home.x, m.pos.z - home.z) < 6) {
          op.gang.treasury = Math.min(8000, (op.gang.treasury || 0) + (m._rkLoot | 0));
          m._rkLoot = 0;
          releaseRunner(m);
          ops.splice(i, 1);
        }
      }
    }
  }

  // schedule a reclaim attempt on player-held stores taken from NPC crews
  function tickReclaims() {
    for (const [lot, rec] of state) {
      if (!rec.reclaim || !isPlayerSide(rec.gang) || lot.demolished) continue;
      if (!nearPlayer(lot.cx, lot.cz, 260)) continue;      // staged where the defense can happen
      if (ops.some((o) => o.lot === lot)) continue;
      const wronged = rec._prevGang && gangRec(rec._prevGang);
      // whoever we flipped it FROM (tracked at flip time via provoke wiring);
      // fall back to the most provoked hostile crew near the store.
      let gp = wronged;
      if (!gp) {
        let bs = 0;
        for (const cand of liveGangs()) {
          const h = (cand.hostility || 0) + (cand.provoke || 0);
          const d = crewDist(cand, lot.cx, lot.cz);
          if (d < 320 && h > bs) { bs = h; gp = cand; }
        }
      }
      if (!gp || gp.absorbed || gp.playerFriendly) continue;   // a dead crew marches nobody
      if (rng() > 0.25) continue;                           // not every tick — a looming threat, not a metronome
      if (startOpWalk(gp, lot, "reclaim", null)) {
        rec.reclaim--;
        note("They're outside. The " + gp.name + ". You said you'd keep us safe.", 3.6, { from: ownerName(lot) + " · " + storeName(lot), app: "biz", urgent: true });
      }
    }
  }

  // ============================================================
  //  THE DAILY BOOKS — tribute accrues by calendar day (onNewDay when
  //  polity's clock is up, else a dayCount watcher). NPC crews run their
  //  rounds off-screen: the till pays what it can bear, the treasury banks
  //  it. Player-side stores accrue OWED for the in-person collect.
  // ============================================================
  let _lastBookDay = -1;
  function runDailyBooks(day) {
    if (!on() || g.mode !== "city") return;
    // BOSS DELEGATION: a founded boss with soldiers doesn't walk every round
    // himself — the crew runs them. Auto-collects HALF of what's owed on your
    // stores into the BANK (the runner keeps the difference in shoe leather);
    // walking the counter yourself still collects in full. This is what
    // "running a gang" buys over freelancing, and it kills the chore at scale.
    const founded = !!(g.playerGang && g.playerGang.founded);
    const runners = founded && CBZ.cityPlayerGangMembers ? CBZ.cityPlayerGangMembers().length : 0;
    let ran = 0;
    for (const [lot, rec] of state) {
      if (!rec.gang || lot.demolished) { continue; }
      const trib = tributeOf(lot);
      // YOUR book = stores you signed on a side you personally collect for
      // (your own name, or the crew you're patched into). Crew-signed stores
      // of that same crew stay THEIR collectors' problem — you didn't sign
      // them, you don't hold their paper.
      if (isPlayerSide(rec.gang) && rec.by === "player") {
        // HE PUTS IT BY, out of what he really took: the drawer first, then the
        // safe. Uncollected envelopes pile up to four days and no further.
        /* THE WEEK HE WAS ROBBED he has nothing for you: the envelope went with the drawer, and he says so. That lasts
           until it is settled at his counter (settle below), two days at the most. And whoever had his money brought
           back to him pays a quarter more, less each day: he was glad, and it wears off. */
        if (rec.gone > 0 && day - rec.goneDay > 2) rec.gone = 0;
        const best = Math.round(trib * (1 + 0.25 * (rec.glad || 0)));
        rec.glad = Math.max(0, (rec.glad || 0) - 0.25);
        const want = rec.gone > 0 ? 0 : Math.max(0, Math.min(best, trib * 4 - rec.owed));
        let got = want > 0 ? CBZ.cityTill.take(lot, { point: "register", max: want, by: "racket" }).taken | 0 : 0;
        if (got < want) got += CBZ.cityTill.take(lot, { point: "safe", max: want - got, by: "racket" }).taken | 0;
        rec.owed += got; rec.short = rec.gone > 0 ? trib : want - got;
        if (founded && runners >= 2 && rec.owed > trib) {
          const r = Math.round(rec.owed * 0.5);
          rec.owed -= r; g.cityBank = (g.cityBank || 0) + r; ran += r;
        }
      } else {
        const gp = gangRec(rec.gang);
        if (!gp || gp.absorbed) { continue; }               // ownership sweep below decides who inherits
        const r = CBZ.cityTill.take(lot, { point: "register", max: trib, by: gp.name });
        const paid = (r && r.taken) | 0;
        gp.treasury = Math.min(8000, (gp.treasury || 0) + paid);
        // a store that can't pay drifts loose; one that pays full stays held
        if (paid >= trib * 0.7) rec.trust = clamp(rec.trust + 0.02, 0, 1);
        else rec.fear = clamp(rec.fear - 0.03, 0, 1);
      }
      // old wounds close: robbery memory ages out of the acceptance math
      while (rec.robs.length && (day - rec.robs[0].d) > 7) rec.robs.shift();
    }
    heardYouKeptIt(day);
    if (ran > 0) note("Rounds done. $" + ran + " to the bank, every drawer signed for.", 3, { from: (g.playerGang && g.playerGang.name) || "Your crew" });
  }
  let _newDayHooked = false;
  function ensureDayHook() {
    if (_newDayHooked) return;
    if (typeof CBZ.onNewDay === "function") {
      _newDayHooked = true;
      CBZ.onNewDay(function (day) { try { runDailyBooks(day | 0); } catch (e) {} });
    }
  }

  // ============================================================
  //  PERSISTENCE — led.racket, the worldstate _xWrap idiom exactly (module-
  //  local one-shot boolean; stamp before delegating; wrap BOTH commit and
  //  collect; hydrate on ledger REFERENCE change; seed-guard the apply).
  //  Lots are stored as INDICES into arena.lots (seed-deterministic worlds).
  // ============================================================
  let _wrapsDone = false, _hydrated = null, _blob = null, _needApply = false;

  function serialize() {
    const A = arena();
    if (!A || !A.lots) return null;
    const lots = A.lots;
    const stores = [];
    for (const [lot, r] of state) {
      if (!r.gang && !r.robs.length && r.fear <= 0.13) continue;   // empty records don't ride
      const idx = lots.indexOf(lot);
      if (idx < 0) continue;
      stores.push([idx, r.gang || "", Math.round(r.fear * 100), Math.round(r.trust * 100),
        r.owed | 0, r.paidDay | 0, r.sinceDay | 0, r.reclaim | 0,
        r.robs.map((rb) => [rb.b || "", rb.d | 0, rb.c | 0, rb.a ? 1 : 0, rb.n || ""]),
        r.by === "player" ? 1 : 0, r.lost | 0, r.favor ? 1 : 0, Math.round(lot.cx), Math.round(lot.cz), r.gone | 0]);
    }
    return { v: 1, seed: CBZ.WORLD_SEED >>> 0, hot: hotCash | 0, stores: stores };
  }
  function stamp() {
    if (!on()) return;
    const led = g.cityWorld;
    if (!led || typeof led !== "object") return;
    if (_needApply) return;                        // never clobber a not-yet-applied save
    if (g.mode !== "city") return;
    const b = serialize();
    if (b) { led.racket = b; _blob = b; }
  }
  function ensureSaveWraps() {
    if (_wrapsDone) return;
    const commit = CBZ.cityWorldCommit;
    if (typeof commit !== "function") return;      // worldstate.js not up yet — retry next tick
    _wrapsDone = true;
    if (!commit._racketWrap) {
      const w = function () { stamp(); return commit.apply(this, arguments); };
      w._racketWrap = true; CBZ.cityWorldCommit = w;
    }
    if (CBZ.cityWorldCollect && !CBZ.cityWorldCollect._racketWrap) {
      const col = CBZ.cityWorldCollect;
      const wc = function () { stamp(); return col.apply(this, arguments); };
      wc._racketWrap = true; CBZ.cityWorldCollect = wc;
    }
  }
  function hydrateLedger() {
    const led = g.cityWorld;
    if (!led || led === _hydrated) return;
    _hydrated = led;
    const b = led.racket;
    if (b && b.v === 1) { _blob = b; _needApply = true; }
    else _blob = null;
  }
  function maybeApply() {
    if (!_needApply) return;
    const A = arena();
    if (!A || !A.lots || !A.lots.length) return;   // wait for the world
    _needApply = false;
    const b = _blob;
    if (!b || b.v !== 1 || (b.seed >>> 0) !== (CBZ.WORLD_SEED >>> 0)) return;
    state.clear(); stateArena = A;
    hotCash = b.hot | 0;
    for (const row of b.stores || []) {
      // by where it stands: an index moves when a map gains a building
      let lot = A.lots[row[0]];
      if (row.length > 13 && !(lot && Math.round(lot.cx) === row[12] && Math.round(lot.cz) === row[13])) lot = A.lots.find(function (l) { return Math.round(l.cx) === row[12] && Math.round(l.cz) === row[13]; });
      if (!lot || !lot.building || !lot.building.shop) continue;
      const r = recFor(lot);
      r.gang = row[1] || null;
      // a saved protector that no longer exists (absorbed between sessions)
      // releases the store rather than haunting it — sweepAbsorbed then hands
      // it to your crew if the absorbing crown was yours
      const gpA = r.gang && r.gang !== "player" ? gangRec(r.gang) : null;
      if (r.gang && r.gang !== "player" && (!gpA || gpA.absorbed) && !isPlayerSide(r.gang)) r.gang = null;
      r.fear = clamp((row[2] | 0) / 100, 0, 1);
      r.trust = clamp((row[3] | 0) / 100, 0, 1);
      r.owed = row[4] | 0; r.paidDay = row[5] | 0; r.sinceDay = row[6] | 0; r.reclaim = row[7] | 0;
      if (row.length > 9) { r.by = row[9] ? "player" : r.gang; r.lost = row[10] | 0; r.favor = row[11] ? 1 : 0; r.gone = row[14] | 0; r.goneDay = dayNow(); }
      r.robs = (row[8] || []).map((p) => ({ b: p[0] || "npc", d: p[1] | 0, c: p[2] | 0, a: !!p[3], n: p[4] || "" }));
    }
    if (CBZ.cityRefreshTurfHud) CBZ.cityRefreshTurfHud();
  }

  // ============================================================
  //  RESET — a rebuilt arena orphans every lot key; drop and re-derive.
  // ============================================================
  CBZ.cityRacketReset = function () {
    state.clear(); ops.length = 0; hotCash = 0;
    seeded = false; strayT = 100;
    if (CBZ.cityThief) CBZ.cityThief.reset();
    stateArena = null; _needApply = !!_blob;       // a fresh spawn re-applies the save
  };

  // ============================================================
  //  INTERACTIONS — the verbs. Gunpoint card: hold a drawn gun on a keeper
  //  and the counter's menu IS the demand (rob / extort / the safe). The
  //  registry's gunpoint grammar shows ONLY these rows there — buying and
  //  small talk come back the moment the gun is holstered.
  // ============================================================
  const I = CBZ.interactions;
  if (I && I.registerSource) {
    const REACH = I.REACH || 5.2;
    I.registerSource({
      id: "src-vendor-gunpoint", kind: "vendor:gunpoint", layers: ["ped:vendor:gp"], prio: 30, gunpoint: true, driving: false,
      find: function (px, pz, ctx, push) {
        if (!on() || !ctx.gunDrawn) return;
        let best = null, bd = REACH + 0.8;
        for (const p of CBZ.cityPeds || []) {
          if (!p.vendor || p.dead) continue;
          const d = Math.hypot(p.pos.x - px, p.pos.z - pz);
          if (d < bd) { bd = d; best = p; }
        }
        if (!best || !racketable(best.vendor)) return;
        // an unarmed keeper's hands go up under the muzzle (citySurrender is
        // the vendor-safe writer; armed gun-counter keepers keep their cool)
        if (!best.armed && CBZ.citySurrender && (best._rkGpT || 0) <= (CBZ.now || 0)) {
          best._rkGpT = (CBZ.now || 0) + 900;
          CBZ.citySurrender(best, { hold: 1.2, pause: 0.4, fear: 8, toward: ctx.actor, panic: false });
        }
        push(best, bd);
      },
    });
    I.describe("vendor:gunpoint", function (v) {
      const lot = v.vendor;
      const reg = (CBZ.cityTill && CBZ.cityTill.holds) ? CBZ.cityTill.holds(lot, { point: "register" }).amount | 0 : 0;
      const rec = state.get(lot);
      const prot = rec && rec.gang ? (isPlayerSide(rec.gang) ? "pays you" : "pays the " + sideName(rec.gang)) : "pays nobody";
      return { label: storeName(lot), note: ownerFirst(lot) + " " + prot + " · " + (lot.kind === "bank" ? "the float is caged" : "~" + money(reg) + " in the drawer") };
    });
    // TWO ROWS, THE OWNER'S EXACT GRAMMAR: rob, or extort. Bare verbs — the
    // card title already names the store, the note already says the stakes.
    I.register("ped:vendor:gp", {
      id: "rk-gp-rob", slot: "e", needsGunDrawn: true, bad: true,
      label: "Rob",
      sub: function (v) { return v.vendor && v.vendor.kind === "bank" ? "the teller's cage" : "empty the register"; },
      onSelect: function (v) { if (v.vendor) robCounter(v.vendor, { armed: true }); },
    });
    I.register("ped:vendor:gp", {
      id: "rk-gp-extort", slot: "i", needsGunDrawn: true, bad: true,
      label: "Extort",
      sub: function (v) {
        const rec = v.vendor && state.get(v.vendor);
        if (rec && rec.gang && !isPlayerSide(rec.gang)) return "offer protection — take the block from the " + sideName(rec.gang);
        if (rec && isPlayerSide(rec.gang)) return "they already pay your side";
        return "offer protection — they pay daily";
      },
      onSelect: function (v) { if (v.vendor) extortCounter(v.vendor); },
    });

    // L — COLLECT, on your own stores with money waiting.
    I.register("ped:vendor", {
      id: "rk-collect", slot: "l", prio: 20,
      canShow: function (v) {
        if (!on() || !v.vendor) return false;
        const rec = state.get(v.vendor);
        return !!(rec && isPlayerSide(rec.gang) && rec.owed > 0);
      },
      label: function (v) { const rec = state.get(v.vendor); return "Collect " + money(rec ? rec.owed : 0); },
      onSelect: function (v) { collectCounter(v.vendor); },
    });
    // money you ran a thief down for, handed over the counter
    I.register("ped:vendor", {
      id: "rk-give-back", slot: "e", prio: 90,
      canShow: function (v) { return !!(on() && v.vendor && CBZ.cityThief && CBZ.cityThief.owes(v.vendor) > 0 && (g.cash | 0) + (g.cityBank | 0) > 0); },
      label: function (v) { return "Give back " + money(CBZ.cityThief.owes(v.vendor)); },
      onSelect: function (v) { giveBack(v.vendor); },
    });
  }

  // with nothing in your hands: a row at his counter (city/shops.js asks every file)
  let askWired = false;
  function wireAsk() {
    if (askWired || !CBZ.cityCounterAsk) return;
    askWired = true;
    CBZ.cityCounterAsk(function (v, lot, kind, add) {
      if (!on() || !racketable(lot) || kind === "bank") return;
      const rec = state.get(lot), B = bookFor();
      if (rec && rec.gone > 0 && isPlayerSide(rec.gang) && rec.by === "player") {
        add("rk-easy", "Forgive", function (vv) { settle(vv.vendor || lot, true); }, "the thief had your " + money(rec.gone));
        add("rk-hard", "Demand " + money(rec.gone), function (vv) { settle(vv.vendor || lot, false); }, money(rec.gone) + " out of his safe");
      }
      if (rec && rec.gang && (isPlayerSide(rec.gang) || rec.gang === B.side)) return;
      add("rk-offer", "Protection", function (vv) { offerProtection(vv.vendor || lot); }, rec && rec.gang ? "pays the " + sideName(rec.gang) : "pays nobody");
    });
  }

  // ============================================================
  //  THE TICK — one ordered loop drives everything, time-sliced so no
  //  frame pays for the whole racket. 34.75: after gangs (34.5/34.6) and
  //  gangops (34.7/34.72), so wars and reprisals are settled state.
  // ============================================================
  let signT = 6, robT = 14, memT = 0, reclaimT = 8, dayT = 2, jobT = 4, slice = 0, strayT = 100;

  CBZ.onUpdate(34.75, function (dt) {
    if (g.mode !== "city" || !on()) return;

    ensureSaveWraps();
    hydrateLedger();
    ensureRefuseWrap();
    ensureDayHook();
    wireAsk();

    // arena flip (rebuild/regen) — old lot keys are garbage; reset + reapply
    const A = arena();
    if (A && stateArena && A !== stateArena) CBZ.cityRacketReset();
    if (A && !stateArena) stateArena = A;
    maybeApply();
    seedTowns();

    // walking ops + the kick-up watcher run every tick (cheap, few bodies)
    tickOps(dt);
    tickKickup();

    // fallback day watcher when polity's onNewDay isn't in the build
    if (!_newDayHooked) {
      dayT -= dt;
      if (dayT <= 0) {
        dayT = 5;
        const d = dayNow();
        if (_lastBookDay < 0) _lastBookDay = d;
        else if (d !== _lastBookDay) { _lastBookDay = d; runDailyBooks(d); }
      }
    }

    // owner identity + memory: the proprietor's name goes on whatever body
    // is behind the counter, then the ledger's grudges go on with it
    memT -= dt;
    if (memT <= 0) { memT = 0.8; nameKeepers(); applyOwnerMemory(); }

    // the crew career: job generation/completion for a patched member
    jobT -= dt;
    if (jobT <= 0) { jobT = 2.2; tickCrewJob(); }

    // a robbery every few minutes where you are, sooner once you have shops to lose
    strayT -= dt;
    if (strayT <= 0) { const mine = CBZ.cityRacketBook().stores; strayT = strayThief() ? (mine ? 150 : 260) + rng() * 140 : 20; }

    // the directors, round-robined — one heavy job per tick at most
    signT -= dt; robT -= dt; reclaimT -= dt;
    slice = (slice + 1) % 3;
    if (slice === 0 && signT <= 0) {
      signT = 18 + rng() * 14;
      const gangs = liveGangs();
      if (gangs.length) {
        // the crew hungriest for paper moves first (cosa's whole archetype)
        const gp = gangs[(rng() * gangs.length) | 0];
        const lot = pickSignTarget(gp);
        if (lot) npcSign(gp, lot);
      }
    } else if (slice === 1 && robT <= 0) {
      robT = 30 + rng() * 24;
      const gangs = liveGangs();
      if (gangs.length) {
        const gp = gangs[(rng() * gangs.length) | 0];
        const lot = pickRobTarget(gp);
        if (lot) startOpWalk(gp, lot, "rob", state.get(lot) && state.get(lot).gang);
      }
    } else if (slice === 2 && reclaimT <= 0) {
      reclaimT = 16 + rng() * 10;
      tickReclaims();
      sweepAbsorbed();                                     // a claimed crew's book follows the crown
      // demolished stores fall off the ledger (and out of every crew's books)
      for (const [lot, rec] of state) {
        if (lot.demolished && rec.gang) {
          if (nearPlayer(lot.cx, lot.cz, 200)) news(storeName(lot) + " is rubble — the " + sideName(rec.gang) + " protection racket there died with it.");
          rec.gang = null; rec.owed = 0;
        }
      }
    }
  });

  // ============================================================
  //  PUBLIC SURFACE
  // ============================================================
  CBZ.cityRacket = {
    of: function (lot) { return state.get(lot) || null; },
    ownerOf: ownerOf,
    rob: function (lot, opts) { return robCounter(lot, opts); },
    extort: function (lot) { return extortCounter(lot); },
    offer: function (lot) { return offerProtection(lot); },
    giveBack: function (lot) { return giveBack(lot); },
    settle: function (lot, easy) { return settle(lot, easy); },
    collect: collectCounter,
    stores: function () { return CBZ.cityRacketStores(); },
    count: countFor,
    tribute: tributeOf,
    job: function () { return crewJob; },
    hot: function () { return hotCash; },
    serialize: serialize,
    reset: CBZ.cityRacketReset,
    // the audit: counts a check harness can pin (mirrors cityTillAudit's shape)
    audit: function () {
      let prot = 0, mine = 0, robsOpen = 0;
      for (const [lot, r] of state) {
        if (r.gang) prot++;
        if (isPlayerSide(r.gang)) mine++;
        robsOpen += unavengedCount(r);
      }
      return { tracked: state.size, protected: prot, mine: mine, unavenged: robsOpen, ops: ops.length, hot: hotCash };
    },
  };
})();
