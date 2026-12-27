/* ============================================================
   city/hunger.js — street survival: HUNGER (slow) + TIREDNESS (hours awake).
   Hunger drains slowly and food fixes it. Tiredness is how long you have
   been up: a day of it and your legs go. Sleep fixes it and nothing else
   does, and where you sleep is the question (city/nightstreet.js): your
   own bed or a room you paid for is safe, a car is a risk, a bench gets
   you robbed.

   EATING IS A VERB YOU CAN DO (FOOD_EAT_V2, 2026-07-28). OWNER: "there's
   no way to eat... we made logic for food, for skinning an animal. We
   didn't make any artistic shit. We didn't make anything for eating."
   The logic was all here — cityEat was a ONE-FRAME transaction: take the
   item, add the number, print a line. Nothing about it read as EATING.

   It is a 1.1-2.0 s beat now, and the beat authors NO new HUD, because
   the honest readout already exists: hunger climbs PROGRESSIVELY across
   the chew, so city/hud.js's Minecraft shank row visibly fills while you
   eat. That plus three soft bites of audio is the whole feedback loop —
   the killfeed remains the only popup in this game. The duration is
   derived from the meal, so a rabbit haunch is a snack and a moose steak
   is a sit-down.

   THIS IS STILL THE ONE HUNGER WRITER for the city. Everything that
   feeds you — the pockets card (interact.js self-eat), the line cook's
   plate (roleverbs.js), a diner counter, and the automatic meal below —
   routes HERE. Never write g.hunger from a new place; call CBZ.cityEat.

   FOOD AND MEDS USE THEMSELVES (2026-09-28). OWNER: "only guns are cool...
   all other inventory is dumb af." A burger was a chip on the weapon bar
   you had to remember to press. Now a man with food in his pocket eats it
   when he gets hungry (the cheapest thing that fixes it), and a man with a
   medkit patches himself up when he is hurt badly. No chip, no line of
   text: the chew's bites and your eyes clearing ARE the feedback.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const g = CBZ.game;

  // AUTO-USE thresholds: eat below HUNGRY, aiming to land at least at FED;
  // patch up below HURT (a fraction of max hp). The cooldowns keep one item
  // per beat so a stack is never wolfed in a single frame.
  const AUTO = { hungry: 35, fed: 70, hurt: 0.35, eatCD: 2.5, medCD: 4 };
  let autoEatT = 0, autoMedT = 0;

  let downT = false;           // he died since the last tick: what comes next has slept

  // ============================================================
  //  THE CHEW — one live meal at a time. `given` is what has already been
  //  paid into g.hunger, so the arc can be abandoned mid-bite (death, a
  //  mode switch) without ever double-feeding or leaving a debt.
  // ============================================================
  let meal = null;    // { name, heal, hp, boost, t, dur, given, bites }

  // A bigger meal takes longer to get through. Floor 1.1 s so a snack still
  // reads as an action; ceiling 2.0 s so eating never feels like a cutscene.
  function chewTime(heal) { return Math.max(1.1, Math.min(2.0, 0.92 + (heal || 0) * 0.022)); }
  function sfx(n, v) { if (CBZ.sfx) { try { CBZ.sfx(n, { volume: v, force: true }); } catch (e) {} } }

  function feed(amount) {
    if (!(amount > 0)) return;
    g.hunger = Math.min(100, (g.hunger == null ? 100 : g.hunger) + amount);
  }

  function finishMeal() {
    if (!meal) return;
    const m = meal;
    meal = null;
    feed(Math.max(0, m.heal - m.given));       // the remainder of the fill
    // a real meal puts a little back on your feet as well as in your belly —
    // the same relationship the diner counter has always used (shops.js buys
    // food at heal + ~0.4x heal in hp); a carried meal pays a quarter of it.
    const P = CBZ.player;
    if (P && m.hp > 0 && P.maxHp) P.hp = Math.min(P.maxHp, (P.hp || 0) + m.hp);
    if (m.booze && CBZ.cityDrink) CBZ.cityDrink(m.booze);      // (city/drinking.js)
    if (m.boost) CBZ.player._boost = 12;       // energy drink = temporary stamina/regen
    sfx("pickup", 0.45);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  function tickMeal(dt) {
    if (!meal) return;
    const P = CBZ.player;
    if (!P || P.dead || g.mode !== "city" || g.state !== "playing") { meal = null; return; }
    meal.t += dt;
    // pay the fill out as you chew: the HUD's existing hunger row IS the
    // progress bar, so this beat needs no widget of its own.
    const want = Math.min(1, meal.t / meal.dur) * meal.heal;
    const step = want - meal.given;
    if (step > 0) { feed(step); meal.given = want; }
    // three soft bites across the arc — muffled, low, never a jingle
    const bite = Math.min(3, Math.floor(meal.t / (meal.dur / 3.2)));
    while (meal.bites < bite) { meal.bites++; sfx("hit", 0.13 + meal.bites * 0.015); }
    if (meal.t >= meal.dur) finishMeal();
  }

  /* "You need sleep." went to his telephone, whose filter threw it away (nobody
     had sent it): after half an hour his legs gave out and nothing said why. It
     shows, and whoever stands near him says so: once at each step. */
  const SHOWS = [[70, ["You look like you haven't slept.", "Long day? You look it."]], [85, ["Go to bed, man. You're swaying.", "When did you last sleep?"]], [98, ["Sit down before you fall down.", "Somebody get him to a bed."]]];
  let shown = 0, lookT = 0;
  function noticed(P, dt) {
    if (g.tired < 60) { shown = 0; return; }
    if (shown >= SHOWS.length || g.tired < SHOWS[shown][0] || P.driving || (P._fighting || 0) > 0 || (lookT -= dt) > 0) return; lookT = 1.5;
    while (shown < SHOWS.length - 1 && g.tired >= SHOWS[shown + 1][0]) shown++;
    let who = null, bd = 6.5 * 6.5;
    for (const p of CBZ.cityPeds || []) {
      if (!p || p.dead || !p.pos || p.child || p.rage || p.ko > 0 || p.inCar || p.culled || p.state === "flee" || p.state === "fight" || Math.abs((p.pos.y || 0) - (P.pos.y || 0)) > 1.6) continue;
      const d = (p.pos.x - P.pos.x) * (p.pos.x - P.pos.x) + (p.pos.z - P.pos.z) * (p.pos.z - P.pos.z); if (d < bd) { bd = d; who = p; }
    }
    if (!who || !CBZ.speech || !CBZ.speech.say) return;
    const L = SHOWS[shown][1]; let ok = false; try { ok = CBZ.speech.say(who, L[Math.floor(Math.abs(who.pos.x * 7.3)) % L.length], { secs: 2.8 }); } catch (e) { ok = false; }
    if (ok) shown++;
  }

  CBZ.onUpdate(32, function (dt) {
    if (g.mode !== "city") { meal = null; return; }
    const P = CBZ.player;
    if (P.dead) { meal = null; downT = true; return; }
    tickMeal(dt);
    const C = CBZ.CITY;
    // sprinting burns through food faster
    const drain = C.hungerDrain * (P.sprint ? 1.8 : 1) * (P._boost ? 0.6 : 1);
    g.hunger = Math.max(0, (g.hunger == null ? 100 : g.hunger) - drain * dt);
    if (P._boost) P._boost = Math.max(0, P._boost - dt);

    if (g.hunger <= 0 && g.invuln <= 0) {
      // X2 mercy floor: hunger alone can no longer finish you off in the
      // city (combat/falls/etc. can still take you the rest of the way) —
      // per MASTER-PLAN V.1b, starvation stays fully lethal outside the
      // city (see systems/hunger.js's survival/escape branch).
      P.hp = Math.max(5, P.hp - C.starveDmg * dt);
    }

    // ---- TIREDNESS: hours awake, by the city's own clock, whatever the hour
    //      and whatever you do. 0 = slept, 70 = up since yesterday morning
    //      (about seventeen hours, half an hour and a bit of play), 100 = a
    //      full day and night. Only sleep takes it off (city/propuse.js: a bed;
    //      city/nightstreet.js: a car, a bench, and what that costs).
    //      It used to climb only after dark, go away by standing still for a
    //      few seconds, and kill you at 100: a meter to babysit that made a bed
    //      worth nothing.
    if (downT) { downT = false; g.tired = Math.min(g.tired || 0, 15); }     // out of a hospital bed
    const was = g.tired == null ? 0 : g.tired, hour = CBZ.hourSeconds ? CBZ.hourSeconds() : 120;
    g.tired = Math.max(0, Math.min(100, was + (100 / (C.awakeHours || 24)) * dt / hour));
    // the one effect: tired legs. The tank shrinks (60% at 70 tired, 35% at
    // 100), never to a stub, and it never costs you health.
    if (g.tired > 70) {
      const capK = 0.6 - 0.25 * Math.min(1, (g.tired - 70) / 30);
      const cap = (P.maxStamina || (CBZ.CITY && CBZ.CITY.staminaMax) || 100) * capK;
      if ((P.stamina || 0) > cap) P.stamina = cap;
      noticed(P, dt);
    }

    autoUse(P, dt);

    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  });

  // ============================================================
  //  AUTO-USE — the pocket looks after itself
  // ============================================================
  // PURE: which carried food to eat at hunger `h`. The cheapest item that
  // lifts you to AUTO.fed; if nothing that big is carried, the most filling
  // one. Dog treats are for dogs. Returns a name or null.
  function pickFood(inv, ITEMS, h) {
    const need = AUTO.fed - h;
    let fix = null, fixV = Infinity, big = null, bigH = -1;
    for (const name in inv) {
      if (!((inv[name] | 0) > 0)) continue;
      const it = ITEMS[name];
      if (!it || it.tag !== "food" || !(it.heal > 0) || it.dogfeed) continue;
      const v = it.value || 0;
      if (it.heal >= need) { if (v < fixV || (v === fixV && fix && it.heal < ITEMS[fix].heal)) { fix = name; fixV = v; } }
      else if (it.heal > bigH) { big = name; bigH = it.heal; }
    }
    return fix || big;
  }
  // PURE: which carried medicine to use (any row with a `medkit` heal): the
  // smallest that covers the wound, else the biggest. A roll of gauze is
  // never picked (no `medkit`): wrapping a wound is yours to do, by hand.
  function pickMed(inv, ITEMS, missing) {
    let fix = null, fixH = Infinity, big = null, bigH = -1;
    for (const name in inv) {
      if (!((inv[name] | 0) > 0)) continue;
      const it = ITEMS[name];
      if (!it || !(it.medkit > 0)) continue;
      if (it.medkit >= missing) { if (it.medkit < fixH) { fix = name; fixH = it.medkit; } }
      else if (it.medkit > bigH) { big = name; bigH = it.medkit; }
    }
    return fix || big;
  }
  CBZ.cityAutoPick = { food: pickFood, med: pickMed, AUTO: AUTO };
  function autoUse(P, dt) {
    autoEatT = Math.max(0, autoEatT - dt);
    autoMedT = Math.max(0, autoMedT - dt);
    if (g.state !== "playing" || CBZ.cityMenuOpen || P.dead) return;
    const econ = CBZ.cityEcon;
    if (!econ || !econ.ITEMS) return;
    const inv = g.cityInv || {};
    if (!meal && autoEatT <= 0 && (g.hunger == null ? 100 : g.hunger) < AUTO.hungry) {
      const food = pickFood(inv, econ.ITEMS, g.hunger || 0);
      autoEatT = AUTO.eatCD;
      if (food) CBZ.cityEat(food);
    }
    const maxHp = P.maxHp || 100;
    if (autoMedT <= 0 && (P.hp || 0) > 0 && (P.hp || 0) < maxHp * AUTO.hurt) {
      const med = pickMed(inv, econ.ITEMS, maxHp - (P.hp || 0));
      autoMedT = AUTO.medCD;
      if (med && CBZ.cityUseItem) CBZ.cityUseItem(med);
    }
  }

  // ---- the ONE eat. Returns true if the food left your bag. ---------------
  // The item is CONSUMED at the first bite (you cannot eat the same steak
  // twice by walking away), the fill is paid out across the chew, and a
  // second [1] press while your mouth is full is refused rather than queued.
  CBZ.cityEat = function (name) {
    const econ = CBZ.cityEcon; if (!econ) return false;
    const it = econ.ITEMS[name];
    if (!it || !it.heal || !econ.has(name)) return false;
    if ((g.hunger || 0) >= 100 && !it.boost && !it.booze) return false;   // full: the food stays in your pocket
    if (!econ.take(name, 1)) return false;

    const heal = it.heal;
    const hp = Math.max(0, Math.round(heal * 0.25));
    const drink = !!(it.boost || it.drink || /soda|drink|water|juice|beer|coffee|hooch/i.test(name));

    if (meal) { finishMeal(); }                 // never drop a paid-for meal
    meal = { name, heal, hp, boost: !!it.boost, booze: it.booze || 0, drink, t: 0, dur: chewTime(heal), given: 0, bites: 0 };
    sfx(drink ? "water" : "pickup", drink ? 0.3 : 0.5);   // unwrap / uncap — the first beat
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  };

  // live chew state, for anything that wants to know your hands are busy
  CBZ.cityEating = function () { return meal ? { name: meal.name, t: meal.t, dur: meal.dur } : null; };
  CBZ.cityEatCancel = function () { meal = null; };
  // Ratchet/exports: `fill` proves the derived meal ladder is real and
  // `edible` proves the catalog actually carries food (it read 6 before the
  // hunt paid in meals; every species meat and fish now counts).
  CBZ.foodAudit = function () {
    const IT = (CBZ.cityEcon && CBZ.cityEcon.ITEMS) || {};
    let items = 0, edible = 0, wild = 0, minFill = 1e9, maxFill = 0;
    for (const n in IT) {
      items++;
      const it = IT[n]; if (!it || !it.heal) continue;
      edible++; if (it.wild) wild++;
      if (it.heal < minFill) minFill = it.heal;
      if (it.heal > maxFill) maxFill = it.heal;
    }
    return {
      items, edible, wild,
      minFill: edible ? minFill : 0, maxFill,
      chewing: !!meal, chewSec: meal ? +meal.dur.toFixed(2) : 0,
    };
  };
})();
