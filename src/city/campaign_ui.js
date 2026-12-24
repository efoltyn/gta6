/* ============================================================
   city/campaign_ui.js — the diegetic campaign phone + dialogue surface.

   This file deliberately owns no story logic. A campaign/director feeds it
   structured state through CBZ.campaignUI:

     setMission(def)
     notify(type, from, body, meta?)          — legacy; delegates to phoneNotify
     phoneNotify({from, app, text, ...})      — canonical (also CBZ.phoneNotify)
     say(speaker, text, choices?) -> Promise<choice|null>
     choice({ id, prompt, options, onChoose }) -> Promise<choice|null>
     choose(idOrIndex)
     clearDialogue()
     open(app?) / close()

   PHONE_NOTIS_V2 (CBZ.CONFIG flag): notifications are real-phone pushes from
   in-world senders (contacts / Bank / News / Bounty / missed calls). With the
   phone raised, a banner drops in from the top of the glass; stowed, the
   ONLY signal is the handset buzz (glyph shake + LED) — notification copy
   never renders beside the stowed phone (owner rule). Flag off restores the
   pre-V2 behavior (plain lists, no in-glass banners).

   CAMPAIGN_PHONE_IN_HOTBAR (CBZ.CONFIG flag, default ON): the stowed phone is
   a SLOT on the unified city hotbar, not a floating button in the screen
   corner. OWNER (2026-08-04): "in hitman mode there's a phone in the right
   corner of the screen, click to press. Instead that should just be like a
   gun — it should just be in the inventory." So the corner `.campaign-phone-
   peek` button is not built at all; systems/inventory.js (the one bar)
   draws a { kind:"phone" } cell read from CBZ.campaignPhoneChip() below,
   beside the guns. The stowed-phone signal is unchanged in KIND (a shake
   and an LED, owner rule); it just rides the cell now.
   Flag off rebuilds the corner button and drops the slot: a one-line revert.
============================================================ */
(function () {
  "use strict";

  const CBZ = window.CBZ;
  if (!CBZ || typeof document === "undefined") return;

  const g = CBZ.game || {};
  const APPS = ["missions", "messages", "news"];
  const MAX_ITEMS = 80;

  const state = {
    open: false,
    app: "missions",
    mission: null,
    missionHistory: [],
    messages: [],
    news: [],
    unread: { missions: false, messages: 0, news: 0 },
    dialogue: null,
  };

  let root = null;
  let peek = null;
  let led = null;
  let screen = null;
  let appTitle = null;
  let clockEl = null;
  let choiceResolve = null;
  let ownsMenuLock = false;
  let pulseTimer = 0;
  let serial = 0;
  let titleCanonicalized = false;
  const compatRecent = new Map();
  const COMPAT_DEDUPE_MS = 4000;

  // ---- PHONE_NOTIS_V2: diegetic push notifications ---------------------------
  // Every notice is a real-phone push FROM someone/something in-world. Payload:
  //   CBZ.phoneNotify({ app, from, text, icon?, priority?, ttl?, onTap?, meta? })
  // apps: messages | bank | news | bounty | phone (missed call) | missions |
  // system | contracts (the BLKLST job board — economy systems push to it).
  // Non-tab apps log into the Messages tab but keep their own badge.
  const APPS_V2 = ["messages", "bank", "news", "bounty", "phone", "missions", "system", "contracts"];
  const APP_GLYPH = { messages: "◇", bank: "▤", news: "◫", bounty: "◈", phone: "◐", missions: "◎", system: "▢", contracts: "◆" };
  const APP_LABEL = { messages: "Messages", bank: "Bank", news: "News", bounty: "Bounty", phone: "Phone", missions: "Ghostline", system: "Phone", contracts: "Contracts" };
  const BANNER_OUT_MS = 200, BANNER_GAP_MS = 220;
  const BANNER_HOLD = [3600, 4200, 5200];   // hold ms by priority 0/1/2
  const MAX_QUEUE = 4, COALESCE_MS = 1500;
  let bannerQueue = [];
  let bannerCurrent = null;
  let bannerState = "idle";                 // idle | hold | out
  let bannerTimer = 0;
  let bannerEl = null;                      // in-phone banner (drops from screen top)

  function notisV2() { return !!(CBZ.CONFIG && CBZ.CONFIG.PHONE_NOTIS_V2); }
  // ---- the phone lives in the bag, like a gun (see the header note) --------
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.CAMPAIGN_PHONE_IN_HOTBAR == null) CBZ.CONFIG.CAMPAIGN_PHONE_IN_HOTBAR = true;
  function phoneSlotOn() { return CBZ.CONFIG.CAMPAIGN_PHONE_IN_HOTBAR !== false; }
  const BUZZ_MS = 900;                      // matches campaignPhonePulse's .82s
  let buzzUntil = 0;                        // the stowed-phone shake, as data
  function appTab(app) { return app === "news" ? "news" : (app === "missions" ? "missions" : "messages"); }
  function resolveSender(app, from) {
    if (from != null && from !== "") return String(from);
    if (app === "news") return "City Desk";
    if (app === "bank") return "Liberty Bank";
    if (app === "bounty") return "Bounty Board";
    if (app === "phone") return "Unknown Caller";
    if (app === "missions") return "GHOSTLINE";
    if (app === "system") return "Phone";
    if (app === "contracts") return "BLKLST";
    return "Unknown";
  }
  // Keybinding/control-legend prose ("[E] Pay …", "W/S throttle · LMB fire")
  // is interface mechanics — a real phone never pushes it. Every app, including
  // Missions, drops control/meta prose at the door.
  const KEYBIND_RE = /\[[A-Za-z0-9/\- ]{1,7}\]|\bLMB\b|\bRMB\b|Shift\+|\bWASD\b|\b(?:press|click|tap|hold)\s+(?:(?:the|a)\s+)?(?:[A-Z0-9]|key|button|screen|mouse|trigger)\b/i;
  const PHONE_META_RE = /\b(?:NPC|HUD|UI|reticle|crosshair|respawn(?:ing)?|game over|tutorial|keybind|hotbar|controller|keyboard|mouse|frame ?rate|FPS|first[- ]person|third[- ]person)\b/i;
  // Legacy single-string calls get auto-classified into an in-world app +
  // sender so an unmigrated caller still reads like a real push, never like
  // game-system prose. Mirrors mode.js's noteCategory() heuristics.
  function classifyLegacyString(s) {
    s = String(s == null ? "" : s);
    if (/missed call|voicemail|calling you|tried to call/i.test(s)) return { app: "phone", text: s };
    if (/[+\-]?\$\s?[\d,]|deposit|payout|wired|transfer|received|refund|paid (you|out)/i.test(s)) return { app: "bank", text: s };
    if (/bounty|dead or alive|reward on/i.test(s)) return { app: "bounty", text: s, priority: 1 };
    if (/waypoint|route|destination|fast travel/i.test(s)) return { app: "system", from: "Maps", text: s.replace(/^Waypoint set/i, "Route set") };
    if (/wanted|police|swat|cops|manhunt|curfew|lockdown|airstrike/i.test(s)) return { app: "news", from: "Scanner", text: s };
    if (/breaking|report|district|gang war|earthquake|storm|city (hall|desk)/i.test(s)) return { app: "news", text: s };
    return { app: "system", text: s };
  }

  function campaignEnabled() {
    // Canonical owner: campaign.js (CBZ.CONFIG.CITY_HITMAN_CAMPAIGN with a
    // one-time migration of the legacy flag locations). The OR-chain below is
    // only the fallback for the beat before campaign.js — which loads directly
    // after this file — has evaluated.
    if (typeof CBZ.cityCampaignEnabled === "function") return !!CBZ.cityCampaignEnabled();
    return !!(
      (CBZ.CONFIG && CBZ.CONFIG.CITY_HITMAN_CAMPAIGN) ||
      CBZ.CITY_HITMAN_CAMPAIGN ||
      window.CITY_HITMAN_CAMPAIGN ||
      g.CITY_HITMAN_CAMPAIGN ||
      g.cityHitmanCampaign
    );
  }

  // games/president.html is a third world that talks through this card (its
  // cabinet's questions are the cinematic three-answer prompt)
  function playableMode() {
    return g.mode === "city" || g.mode === "escape" || g.mode === "president";
  }

  function livePlay() {
    return campaignEnabled() && playableMode() && g.state === "playing";
  }

  function canonicalizeTitle() {
    // EMBED-ONLY. This rewrite turns the whole title screen into "THE
    // CONTRACT" and force-selects city mode — correct when the campaign IS the
    // product (a dedicated embed), wrong on main where the campaign is one
    // story card among eleven. CAMPAIGN_CANONICAL_TITLE restores the takeover
    // in one line for embeds; it is deliberately opt-in, never a default.
    const CFG = CBZ.CONFIG || {};
    if (CFG.CAMPAIGN_CANONICAL_TITLE !== true) return;
    if (titleCanonicalized || !document.body) return;
    titleCanonicalized = true;
    // The embed has no picker — the campaign is the game, so select its
    // character directly (campaign.js's run-scope reads g.cityOrigin).
    g.cityOrigin = "contract";
    if (CBZ.setCityOrigin) { try { CBZ.setCityOrigin("contract"); } catch (e) {} }
    document.body.classList.add("campaign-canonical-title");

    // The campaign is the game, not another tile in a mode picker. state.js is
    // already loaded at the recommended integration point, so use its canonical
    // mode setter when available and degrade to the same body/game flags if not.
    if (g.mode !== "city") {
      if (typeof CBZ.setMode === "function") {
        try { CBZ.setMode("city"); } catch (e) {}
      } else {
        g.mode = "city";
        document.body.classList.add("mode-city");
        document.body.classList.remove("mode-survival");
      }
    }

    const logo = document.querySelector("#title .mode-city-only .logo");
    const sub = document.querySelector("#title .mode-city-only .sub");
    const play = document.getElementById("playBtn");
    if (logo) {
      logo.classList.add("campaign-title");
      logo.innerHTML = "THE <span class='z'>CONTRACT</span>";
    }
    if (sub) {
      sub.classList.add("campaign-title");
      sub.textContent = "A HITMAN STORY";
    }
    if (play) play.textContent = "BEGIN";
  }

  // the handset reads the game's one clock (core/daynight.js), never the device's
  function nowLabel() { return CBZ.clock ? CBZ.clock.text() : ""; }

  function make(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function textOf(v, fallback) {
    if (v == null || v === "") return fallback || "";
    return String(v);
  }

  function speakerName(speaker) {
    if (typeof speaker === "string") return speaker;
    if (!speaker) return "Unknown";
    return speaker.name || (speaker.data && speaker.data.name) || speaker.label || "Unknown";
  }

  function trimList(list) {
    if (list.length > MAX_ITEMS) list.splice(0, list.length - MAX_ITEMS);
  }

  function normalizeObjectives(raw) {
    const list = Array.isArray(raw) ? raw : (raw == null ? [] : [raw]);
    return list.map(function (item, i) {
      if (typeof item === "string") return { id: "objective-" + i, text: item, done: false };
      item = item || {};
      return {
        id: textOf(item.id, "objective-" + i),
        text: textOf(item.text || item.label || item.objective, "Objective"),
        done: !!(item.done || item.complete || item.completed),
        failed: !!item.failed,
      };
    });
  }

  // A CARD CAN CARRY A PICTURE AND A FACT SHEET. `photo` is a data: URL from
  // city/mugshot.js (the mark, in the outfit he is actually wearing); `facts`
  // are short labelled rows that replaced the briefing paragraph. Both are
  // optional — a mission without them renders exactly as it always did.
  function normalizeFacts(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (let i = 0; i < list.length && out.length < 6; i++) {
      const f = list[i];
      if (!f) continue;
      const k = textOf(f.k || f.label || f.key, "");
      const v = textOf(f.v || f.value, "");
      if (k && v) out.push({ k: k, v: v });
    }
    return out;
  }
  // only a data: image is ever accepted here — the phone renders whatever a
  // caller hands it, and this is the one field that becomes a live URL.
  function safePhoto(url) {
    const s = typeof url === "string" ? url.trim() : "";
    return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : "";
  }

  function normalizeMission(def) {
    def = def || {};
    const reward = def.reward != null ? def.reward : def.pay;
    let rewardText = "";
    if (typeof reward === "number") rewardText = "$" + Math.round(reward).toLocaleString();
    else if (reward != null) rewardText = String(reward);
    return {
      id: textOf(def.id, "mission-" + (++serial)),
      title: textOf(def.title || def.name, "Current Mission"),
      briefing: textOf(def.briefing || def.body || def.description || def.desc || def.objective, ""),
      photo: safePhoto(def.photo),
      facts: normalizeFacts(def.facts),
      target: textOf(def.targetName || (def.target && def.target.name) || def.target, ""),
      location: textOf(def.locationName || def.location, ""),
      prestige: textOf(def.prestige, ""),
      reward: rewardText,
      status: textOf(def.status, "active"),
      progress: typeof def.progress === "number" ? Math.max(0, Math.min(1, def.progress)) : null,
      objectives: normalizeObjectives(def.objectives || def.steps),
      updatedAt: Date.now(),
      meta: def,
    };
  }

  function cloneMissionForHistory(mission) {
    if (!mission) return null;
    return {
      id: mission.id,
      title: mission.title,
      briefing: mission.briefing,
      target: mission.target,
      location: mission.location,
      reward: mission.reward,
      status: mission.status,
      objectives: mission.objectives.map(function (x) {
        return { id: x.id, text: x.text, done: x.done, failed: x.failed };
      }),
      updatedAt: mission.updatedAt,
    };
  }

  function hasUnread() {
    return !!(state.unread.missions || state.unread.messages || state.unread.news);
  }

  // THE BUZZ, ONCE. `buzzUntil` is the whole signal: the hotbar slot polls it
  // through campaignPhoneChip() and shakes its own chip. The legacy corner
  // button keeps its DOM class path for the flag-off revert — it simply does
  // not exist while the phone is a bag slot.
  function pulsePeek() {
    buzzUntil = Date.now() + BUZZ_MS;
    if (phoneSlotOn()) return;
    ensureDom();
    if (!peek) return;
    peek.classList.remove("campaign-phone-pulse");
    void peek.offsetWidth;
    peek.classList.add("campaign-phone-pulse");
    if (pulseTimer) clearTimeout(pulseTimer);
    pulseTimer = setTimeout(function () {
      if (peek) peek.classList.remove("campaign-phone-pulse");
      pulseTimer = 0;
    }, BUZZ_MS);
  }

  function syncUnread() {
    ensureDom();
    const any = hasUnread();
    if (led) led.classList.toggle("on", any);
    if (peek) peek.classList.toggle("has-unread", any);
    if (!root) return;
    APPS.forEach(function (app) {
      const dot = root.querySelector("[data-unread='" + app + "']");
      if (!dot) return;
      const n = state.unread[app];
      dot.classList.toggle("on", !!n);
      // Dots stay dots. No count is rendered outside or inside the handset nav.
      dot.textContent = "";
    });
  }

  function markRead(app) {
    if (app === "missions") state.unread.missions = false;
    else if (app === "messages" || app === "news") state.unread[app] = 0;
    // reading a tab retires its queued banners — no stale banner replays
    if (bannerQueue.length) {
      bannerQueue = bannerQueue.filter(function (q) { return appTab(q.app) !== app; });
    }
    syncUnread();
  }

  function appName(app) {
    if (app === "messages") return "Messages";
    if (app === "news") return "News";
    return "Missions";
  }

  function emptyState(icon, title, copy) {
    const wrap = make("div", "campaign-empty");
    wrap.appendChild(make("div", "campaign-empty-icon", icon));
    wrap.appendChild(make("div", "campaign-title campaign-empty-title", title));
    wrap.appendChild(make("div", "campaign-empty-copy", copy));
    return wrap;
  }

  function infoChip(label, value) {
    const chip = make("div", "campaign-info-chip");
    chip.appendChild(make("span", "campaign-info-label", label));
    chip.appendChild(make("b", "campaign-info-value", value));
    return chip;
  }

  function renderMissions() {
    const frag = document.createDocumentFragment();
    const mission = state.mission;
    if (!mission) {
      frag.appendChild(emptyState("◎", "Line is quiet", "Your next assignment will arrive here."));
    } else {
      const card = make("article", "campaign-mission-card");
      const eyebrow = make("div", "campaign-eyebrow", mission.status === "active" ? "ACTIVE CONTRACT" : mission.status.toUpperCase());
      card.appendChild(eyebrow);
      card.appendChild(make("h2", "campaign-title campaign-mission-title", mission.title));

      // THE PHOTOGRAPH. When the job knows what its mark looks like, the card
      // leads with him: the picture on the left, his name and the handful of
      // facts worth reading on the right. Showing the outfit is the point —
      // that is what you scan a street for — so the TARGET chip below is
      // dropped when the plate already names him.
      const hasPlate = !!(mission.photo || mission.facts.length);
      if (hasPlate) {
        const plate = make("div", "campaign-mission-plate");
        if (mission.photo) {
          const frame = make("div", "campaign-mission-mug");
          const img = document.createElement("img");
          img.src = mission.photo;
          img.alt = mission.target ? ("Photograph of " + mission.target) : "Photograph of the mark";
          img.decoding = "async";
          frame.appendChild(img);
          plate.appendChild(frame);
        }
        const side = make("div", "campaign-mission-plate-side");
        // don't print the name twice. A contract's headline is already
        // "CONTRACT: <name>", so the plate names him only when the headline
        // doesn't — otherwise the space goes to facts, which is the point.
        const titled = !!(mission.target && mission.title.toLowerCase().indexOf(mission.target.toLowerCase()) >= 0);
        if (mission.target && !titled) {
          side.appendChild(make("div", "campaign-plate-label", "TARGET"));
          side.appendChild(make("b", "campaign-plate-name", mission.target));
        }
        mission.facts.forEach(function (f) {
          const row = make("div", "campaign-plate-fact");
          row.appendChild(make("span", "", f.k));
          row.appendChild(make("b", "", f.v));
          side.appendChild(row);
        });
        plate.appendChild(side);
        card.appendChild(plate);
      }

      if (mission.briefing) card.appendChild(make("p", "campaign-mission-brief", mission.briefing));

      const chips = make("div", "campaign-info-grid");
      if (mission.target && !hasPlate) chips.appendChild(infoChip("TARGET", mission.target));
      if (mission.location) chips.appendChild(infoChip("LOCATION", mission.location));
      if (mission.reward) chips.appendChild(infoChip("PAY", mission.reward));
      if (mission.prestige) chips.appendChild(infoChip("STANDING", mission.prestige));
      if (chips.childNodes.length) card.appendChild(chips);

      if (mission.progress != null) {
        const progress = make("div", "campaign-mission-progress");
        const fill = make("i", "campaign-mission-progress-fill");
        fill.style.width = Math.round(mission.progress * 100) + "%";
        progress.appendChild(fill);
        card.appendChild(progress);
      }

      if (mission.objectives.length) {
        const list = make("div", "campaign-objectives");
        mission.objectives.forEach(function (objective) {
          const row = make("div", "campaign-objective" + (objective.done ? " done" : "") + (objective.failed ? " failed" : ""));
          row.appendChild(make("span", "campaign-objective-mark", objective.failed ? "×" : (objective.done ? "✓" : "○")));
          row.appendChild(make("span", "campaign-objective-copy", objective.text));
          list.appendChild(row);
        });
        card.appendChild(list);
      }
      if (mission.updates && mission.updates.length) {
        const updates = make("div", "campaign-mission-updates");
        mission.updates.slice(-4).reverse().forEach(function (item) {
          const row = make("div", "campaign-mission-update");
          row.appendChild(make("time", "", item.time));
          row.appendChild(make("span", "", item.body));
          updates.appendChild(row);
        });
        card.appendChild(updates);
      }
      frag.appendChild(card);
    }

    if (state.missionHistory.length) {
      const section = make("section", "campaign-history");
      section.appendChild(make("h3", "campaign-title campaign-section-title", "Previous"));
      state.missionHistory.slice(-5).reverse().forEach(function (mission) {
        const row = make("div", "campaign-history-row");
        row.appendChild(make("span", "campaign-history-state", mission.status === "failed" ? "×" : "✓"));
        const copy = make("span", "campaign-history-copy");
        copy.appendChild(make("b", "", mission.title));
        copy.appendChild(make("small", "", mission.status));
        row.appendChild(copy);
        section.appendChild(row);
      });
      frag.appendChild(section);
    }
    return frag;
  }

  function renderItems(items, kind) {
    const frag = document.createDocumentFragment();
    if (!items.length) {
      frag.appendChild(emptyState(kind === "news" ? "◫" : "◇", kind === "news" ? "No bulletins" : "No messages", kind === "news" ? "The city has not broken the silence yet." : "Contacts will reach you here."));
      return frag;
    }
    items.slice().reverse().forEach(function (item) {
      const article = make("article", "campaign-feed-card " + (kind === "news" ? "news" : "message"));
      const top = make("div", "campaign-feed-top");
      // per-app badge (V2): bank/bounty/missed-call pushes stay visually
      // distinct inside the Messages list — the list IS the notification center.
      const app = item.app || (kind === "news" ? "news" : "messages");
      const badge = make("i", "campaign-noti-badge app-" + app, item.icon || APP_GLYPH[app] || "◇");
      badge.setAttribute("aria-hidden", "true");
      top.appendChild(badge);
      top.appendChild(make("b", "campaign-feed-from", item.from));
      top.appendChild(make("time", "campaign-feed-time", item.time));
      article.appendChild(top);
      article.appendChild(make("p", "campaign-feed-body", item.body));
      frag.appendChild(article);
    });
    return frag;
  }

  function render() {
    ensureDom();
    if (!screen) return;
    screen.textContent = "";
    if (appTitle) appTitle.textContent = appName(state.app);
    if (clockEl) clockEl.textContent = nowLabel();

    if (state.app === "messages") screen.appendChild(renderItems(state.messages, "messages"));
    else if (state.app === "news") screen.appendChild(renderItems(state.news, "news"));
    else screen.appendChild(renderMissions());

    if (state.open) markRead(state.app);
    syncUnread();
  }

  function selectApp(app) {
    app = String(app || "").toLowerCase();
    if (APPS.indexOf(app) < 0) app = "missions";
    state.app = app;
    if (root) {
      root.querySelectorAll("[data-app]").forEach(function (button) {
        button.classList.toggle("active", button.getAttribute("data-app") === app);
      });
    }
    render();
  }

  function ensureDom() {
    if (root || !document.body) return root;

    // The corner button is BUILT ONLY on the flag-off revert path. With the
    // phone in the bag there is exactly one place it can be reached from —
    // its hotbar slot — so a second floating affordance would be the "two
    // renderers for one thing" the Block Law exists to delete.
    if (!phoneSlotOn()) {
      peek = make("button", "campaign-phone-peek");
      peek.id = "campaignPhonePeek";
      peek.type = "button";
      peek.setAttribute("aria-label", "Open phone");
      peek.innerHTML = "<span class='campaign-phone-peek-icon' aria-hidden='true'>▯</span><i class='campaign-phone-led' aria-hidden='true'></i>";
      led = peek.querySelector(".campaign-phone-led");
      peek.addEventListener("click", function () { open(); });
      document.body.appendChild(peek);
    }

    root = make("div", "campaign-phone-layer");
    root.id = "campaignPhone";
    root.setAttribute("aria-hidden", "true");
    root.innerHTML =
      "<button class='campaign-phone-scrim' type='button' aria-label='Put phone away'></button>" +
      "<section class='campaign-phone-device' role='dialog' aria-modal='true' aria-label='Campaign phone'>" +
      "  <i class='campaign-phone-side campaign-phone-side-a'></i><i class='campaign-phone-side campaign-phone-side-b'></i>" +
      "  <div class='campaign-phone-glass'>" +
      "    <div class='campaign-phone-island'><i></i><span></span></div>" +
      "    <header class='campaign-phone-status'><time class='campaign-phone-clock'>--:--</time><span class='campaign-phone-signal' aria-hidden='true'>▮▮▮</span><span class='campaign-phone-battery' aria-hidden='true'>▰</span></header>" +
      "    <div class='campaign-noti-banner' role='button' tabindex='0' aria-live='polite'><i class='campaign-noti-badge' aria-hidden='true'>▢</i><div class='campaign-noti-copy'><div class='campaign-noti-toprow'><b class='campaign-noti-from'></b><small class='campaign-noti-app'></small></div><span class='campaign-noti-text'></span></div></div>" +
      "    <div class='campaign-phone-head'><div><small>GHOSTLINE</small><h1 class='campaign-title campaign-phone-app-title'>Missions</h1></div><button class='campaign-phone-close' type='button' aria-label='Put phone away'>×</button></div>" +
      "    <main class='campaign-phone-screen'></main>" +
      "    <nav class='campaign-phone-nav' aria-label='Phone apps'>" +
      "      <button type='button' data-app='missions' class='active'><span aria-hidden='true'>◎</span><b>Missions</b><i data-unread='missions'></i></button>" +
      "      <button type='button' data-app='messages'><span aria-hidden='true'>◇</span><b>Messages</b><i data-unread='messages'></i></button>" +
      "      <button type='button' data-app='news'><span aria-hidden='true'>◫</span><b>News</b><i data-unread='news'></i></button>" +
      "    </nav>" +
      "    <button class='campaign-phone-home' type='button' aria-label='Put phone away'><i></i></button>" +
      "  </div>" +
      "</section>";

    document.body.appendChild(root);
    screen = root.querySelector(".campaign-phone-screen");
    appTitle = root.querySelector(".campaign-phone-app-title");
    clockEl = root.querySelector(".campaign-phone-clock");
    bannerEl = root.querySelector(".campaign-noti-banner");
    if (bannerEl) bannerEl.addEventListener("click", notiTap);

    root.querySelector(".campaign-phone-scrim").addEventListener("click", close);
    root.querySelector(".campaign-phone-close").addEventListener("click", close);
    root.querySelector(".campaign-phone-home").addEventListener("click", close);
    root.querySelector(".campaign-phone-nav").addEventListener("click", function (event) {
      const button = event.target.closest && event.target.closest("[data-app]");
      if (button) selectApp(button.getAttribute("data-app"));
    });

    render();
    syncMode();
    return root;
  }

  function clearMovementKeys() {
    if (!CBZ.keys) return;
    Object.keys(CBZ.keys).forEach(function (key) { CBZ.keys[key] = false; });
  }

  function open(app) {
    if (!livePlay()) return false;
    ensureDom();
    if (!root) return false;

    // The campaign phone supersedes the old city status modal when both scripts
    // are present. Its private open flag stays false because our capture listener
    // owns [P]; this extra hide protects programmatic legacy opens.
    const legacy = document.getElementById("cityPhone");
    if (legacy) legacy.style.display = "none";

    // MUTUAL EXCLUSION with the full map: raising the phone puts the map away
    // (and vice versa — fullmap.open() closes the phone). Never both at once.
    if (CBZ.fullMap && CBZ.fullMap.active && CBZ.fullMap.close) {
      try { CBZ.fullMap.close(false); } catch (e) {}
    }

    if (g.mode === "city" && CBZ.cityMenuOpen && !state.open) return false;
    state.open = true;
    ownsMenuLock = true;
    CBZ.cityMenuOpen = true;
    CBZ.campaignPhoneOpen = true;
    clearMovementKeys();
    if (document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (e) {}
    }
    root.classList.add("open");
    root.setAttribute("aria-hidden", "false");
    document.body.classList.add("campaign-phone-open");
    selectApp(app || state.app);
    return true;
  }

  function close() {
    if (!state.open) return false;
    state.open = false;
    CBZ.campaignPhoneOpen = false;
    if (ownsMenuLock) CBZ.cityMenuOpen = false;
    ownsMenuLock = false;
    if (root) {
      root.classList.remove("open");
      root.setAttribute("aria-hidden", "true");
    }
    document.body.classList.remove("campaign-phone-open");
    dropBanners();   // banners live only inside the glass — stowing ends them
    syncUnread();
    if (CBZ.requestLock && g.state === "playing" && !CBZ.touchMode &&
        !(CBZ.fullMap && CBZ.fullMap.active)) {
      try { CBZ.requestLock(); } catch (e) {}
    }
    return true;
  }

  /* ---- THE PHONE'S HOTBAR SLOT -------------------------------------------
     Two read-only seams, and nothing else crosses the line: the bar owner
     (systems/fpsmode.js) asks WHAT to draw, the renderers ask the bar, and a
     tap/number key comes back through the toggle. campaign_ui.js keeps every
     bit of handset state; the hotbar keeps every bit of bar layout.

       CBZ.campaignPhoneChip()   -> { on, available, open, unread, buzz }
       CBZ.campaignPhoneToggle() -> raise/stow, true when it acted

     `available` is livePlay() — the exact gate the corner button used for its
     `.available` class, so the slot appears and disappears on the same beats
     the button did. -------------------------------------------------------- */
  CBZ.campaignPhoneChip = function () {
    const live = livePlay();
    return {
      on: phoneSlotOn(),
      available: phoneSlotOn() && live,
      open: !!state.open,
      unread: hasUnread(),
      buzz: Date.now() < buzzUntil,
    };
  };
  CBZ.campaignPhoneToggle = function () {
    if (state.open) return close();
    return open();
  };

  /* RATCHET — CBZ.campaignPhoneAudit(). The owner's complaint as numbers: in
     live campaign play with the flag on, `peekEl` and `peekAvailable` are
     both FALSE (no corner button exists at all) while `inHotbar` is TRUE and
     `key` names the digit that raises it. Those three may never regress. */
  CBZ.campaignPhoneAudit = function () {
    let bar = [];
    try { bar = (CBZ.inventory && CBZ.inventory.entries()) || []; } catch (e) { bar = []; }
    let idx = -1;
    for (let i = 0; i < bar.length; i++) if (bar[i] && bar[i].kind === "phone") { idx = i; break; }
    return {
      on: phoneSlotOn(),
      live: livePlay(),
      peekEl: !!peek,
      peekAvailable: !!(peek && peek.classList.contains("available")),
      inHotbar: idx >= 0,
      barIndex: idx,
      key: idx >= 0 && idx < 9 ? idx + 1 : 0,
      barLen: bar.length,
      open: !!state.open,
      unread: hasUnread(),
    };
  };

  function setMission(def) {
    if (!def) {
      if (state.mission) {
        const old = cloneMissionForHistory(state.mission);
        old.status = old.status === "active" ? "closed" : old.status;
        state.missionHistory.push(old);
        trimList(state.missionHistory);
      }
      state.mission = null;
      state.unread.missions = true;
      render();
      pulsePeek();
      return null;
    }

    const next = normalizeMission(def);
    if (state.mission && state.mission.id !== next.id) {
      const old = cloneMissionForHistory(state.mission);
      if (old.status === "active") old.status = "closed";
      state.missionHistory.push(old);
      trimList(state.missionHistory);
    }
    state.mission = next;
    state.unread.missions = !(state.open && state.app === "missions");
    render();
    if (state.unread.missions) pulsePeek();
    return next;
  }

  // the photograph of the man on the card has come (city/hitman.js): the same card, no second buzz
  function setMissionPhoto(id, url) {
    if (!state.mission || state.mission.id !== textOf(id, "") || !safePhoto(url)) return;
    state.mission.photo = safePhoto(url); render();
  }

  // ---- V2 banner machine ------------------------------------------------------
  // One banner on screen at a time (real-phone feel), and ONLY inside the
  // raised phone's glass (owner rule: nothing renders beside the stowed
  // handset — stowed pushes are buzz + LED alone, via pulsePeek).
  function bannerSuppressed() {
    if (!notisV2()) return true;
    if (CBZ.fullMap && CBZ.fullMap.active) return true;   // never banner over the map
    if (takeoverOpen()) return true;
    return !livePlay();
  }
  function fillNotiEl(el, item) {
    if (!el) return;
    const badge = el.querySelector(".campaign-noti-badge");
    if (badge) {
      badge.className = "campaign-noti-badge app-" + item.app;
      badge.textContent = item.icon || APP_GLYPH[item.app] || "▢";
    }
    const from = el.querySelector(".campaign-noti-from");
    if (from) from.textContent = item.from || "";
    const app = el.querySelector(".campaign-noti-app");
    if (app) app.textContent = (APP_LABEL[item.app] || "Phone") + " · " + (item.time || "");
    const text = el.querySelector(".campaign-noti-text");
    if (text) text.textContent = item.text || item.body || "";
  }
  function coalesceView(item) {
    if (!item || !item._n || item._n < 2) return item;
    return Object.assign({}, item, { from: item.from + " · " + item._n + " new" });
  }
  function enqueueBanner(item) {
    const tail = bannerQueue.length ? bannerQueue[bannerQueue.length - 1]
      : (bannerState === "hold" ? bannerCurrent : null);
    if (tail && tail.app === item.app && tail.from === item.from && item.born - tail.born < COALESCE_MS) {
      // repeated pushes from the same sender collapse: "Lena · 3 new"
      tail.text = item.text; tail.body = item.body;
      tail._n = (tail._n || 1) + 1;
      if (tail === bannerCurrent) fillNotiEl(bannerEl, coalesceView(tail));
      return;
    }
    if ((item.priority | 0) >= 2 && bannerState === "hold") {
      bannerQueue.unshift(item);   // urgent preempts the held banner
      hideBanner(true);
      return;
    }
    bannerQueue.push(item);
    while (bannerQueue.length > MAX_QUEUE) {
      const i = bannerQueue.findIndex(function (q) { return (q.priority | 0) < 1; });
      bannerQueue.splice(i >= 0 ? i : 0, 1);   // overflow drops the oldest normal item
    }
    pumpBanner();
  }
  function pumpBanner() {
    if (bannerState !== "idle" || !bannerQueue.length || bannerSuppressed()) return;
    if (!state.open) return;   // stowed phone: no on-screen banner, ever
    ensureDom();
    const el = bannerEl;
    if (!el) return;
    bannerCurrent = bannerQueue.shift();
    fillNotiEl(el, coalesceView(bannerCurrent));
    el.style.transition = "";   // restore the slide for environments that animate
    void el.offsetWidth;        // settle the base state so the slide restarts clean
    el.classList.add("in");
    void el.offsetWidth;        // flush so the transition actually starts
    // WATCHDOG: correctness must not depend on the animation clock. Some
    // environments (headless new-mode BeginFrame scheduling) leave freshly
    // created CSS transitions pending forever, which would visually hold the
    // banner at opacity 0. If the slide hasn't progressed shortly after the
    // class landed, snap to the final state by disabling the transition.
    setTimeout(function () {
      try {
        if (bannerState === "hold" && el.classList.contains("in") &&
            parseFloat(getComputedStyle(el).opacity) < 0.5) {
          el.style.transition = "none";
        }
      } catch (e) {}
    }, 300);
    bannerState = "hold";
    const hold = bannerCurrent.ttl > 0 ? bannerCurrent.ttl : BANNER_HOLD[Math.max(0, Math.min(2, bannerCurrent.priority | 0))];
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { hideBanner(false); }, hold);
  }
  function hideBanner(fast) {
    if (bannerTimer) { clearTimeout(bannerTimer); bannerTimer = 0; }
    if (bannerState === "idle") return;
    bannerState = "out";
    if (bannerEl) {
      bannerEl.classList.remove("in");
      void bannerEl.offsetWidth;   // start the exit transition immediately (see pumpBanner)
    }
    setTimeout(function () {
      bannerCurrent = null;
      bannerState = "idle";
      setTimeout(pumpBanner, fast ? 30 : BANNER_GAP_MS);
    }, fast ? 40 : BANNER_OUT_MS);
  }
  // stowing the phone (or a takeover/map claiming the screen) ends the banner
  // flow: clear the queue and hide the current one. Items already live in the
  // app lists + unread dots, so nothing is lost — and nothing renders beside
  // the stowed handset.
  function dropBanners() {
    bannerQueue.length = 0;
    hideBanner(true);
  }
  function notiTap() {
    const item = bannerCurrent;
    hideBanner(true);
    if (!item) return;
    if (typeof item.onTap === "function") {
      try { item.onTap(item); return; } catch (e) {}
    }
    open(appTab(item.app));
  }

  // store an item into the app lists (the phone's own history/notification center)
  function logItem(item) {
    const tab = appTab(item.app);
    if (tab === "missions") {
      if (state.mission) {
        if (!state.mission.updates) state.mission.updates = [];
        state.mission.updates.push(item);
      } else {
        // A mission notification without a formal setMission still stays on the
        // Missions app; it never leaks into a floating toast.
        state.mission = normalizeMission({ title: item.from, briefing: item.body, id: item.id });
      }
      state.unread.missions = !(state.open && state.app === "missions");
    } else {
      const list = tab === "news" ? state.news : state.messages;
      list.push(item);
      trimList(list);
      state.unread[tab] = (state.open && state.app === tab) ? 0 : (state.unread[tab] + 1);
    }
  }

  // ---- CBZ.phoneNotify — the canonical diegetic notification entry -----------
  // Accepts { app, from, text, icon?, priority?, ttl?, onTap?, meta? } or a bare
  // legacy string (auto-classified). Logs into the matching app, then banners.
  function phoneNotify(payload) {
    if (typeof payload === "string") payload = classifyLegacyString(payload);
    payload = payload || {};
    let app = String(payload.app || "messages").toLowerCase();
    if (APPS_V2.indexOf(app) < 0) app = "messages";
    const text = textOf(payload.text != null ? payload.text : (payload.body != null ? payload.body : payload.message), "");
    if (!text) return null;
    // No app is allowed to break the fourth wall. Mission updates are still
    // authored in-world dispatches; a control legend belongs to the interaction
    // surface, never inside the handset.
    if (notisV2() && (KEYBIND_RE.test(text) || PHONE_META_RE.test(text))) return null;
    if (typeof CBZ.cityPhoneWorthy === "function" && !CBZ.cityPhoneWorthy(text, payload, app === "news")) return null;
    const item = {
      id: "notice-" + Date.now() + "-" + (++serial),
      type: payload.type || app,
      app: app,
      from: resolveSender(app, payload.from),
      text: text,
      body: text,          // renderItems()/mission updates read .body
      icon: payload.icon || APP_GLYPH[app],
      priority: Math.max(0, Math.min(2, payload.priority | 0)),
      ttl: (typeof payload.ttl === "number" && payload.ttl > 0) ? payload.ttl : 0,
      onTap: typeof payload.onTap === "function" ? payload.onTap : null,
      time: nowLabel(),
      born: Date.now(),
      meta: payload.meta || null,
      tv: payload.tv,
    };
    // the City Desk's news is also the TV's (city/newsroom.js); tv:false opts out
    if (app === "news" && payload.tv !== false && CBZ.news && CBZ.news.wire) { try { CBZ.news.wire(text, item.from); } catch (e) {} }
    // Outside the campaign, hand the notice to the legacy city phone. It must
    // never fall back to floating street text (and doing so can recurse once
    // cityFeed itself is phone-backed).
    if (!campaignEnabled() || !playableMode()) {
      if (typeof CBZ.cityPhoneNotify === "function") {
        try { CBZ.cityPhoneNotify(item); } catch (e) {}
      }
      return item;
    }
    logItem(item);
    render();
    const seen = state.open && state.app === appTab(app);
    if (!seen) {
      // raised phone on another app → in-glass banner; stowed phone → buzz +
      // LED only (owner rule: nothing renders beside the handset).
      if (notisV2() && state.open) enqueueBanner(item);
      else pulsePeek();
    }
    return item;
  }

  function notify(type, from, body, meta) {
    // Object form is convenient for event buses while keeping the requested
    // positional API fully supported.
    if (type && typeof type === "object") {
      const event = type;
      if (event.app) return phoneNotify(event);   // V2 payloads pass through whole
      type = event.type || event.channel || "message";
      from = event.from || event.sender || event.title || from;
      body = event.body || event.text || event.message || body;
      meta = event.meta || meta;
    }
    type = String(type || "message").toLowerCase();
    // "auto": classify a legacy free-string into an in-world app + sender.
    if (type === "auto") {
      const c = classifyLegacyString(body);
      if (from) c.from = from;
      c.meta = meta || null;
      if (meta && meta.urgent) c.priority = 2;
      return phoneNotify(c);
    }
    const isNews = type === "news" || type === "bulletin" || type === "headline";
    const isMission = type === "mission" || type === "contract" || type === "objective";
    return phoneNotify({
      app: isMission ? "missions" : (isNews ? "news" : "messages"),
      type: type,
      from: from,
      text: body,
      meta: meta,
      priority: (meta && meta.urgent) ? 2 : 0,
    });
  }

  function compatActive() {
    return campaignEnabled() && playableMode() && !!(document.body && document.body.classList.contains("campaign-active"));
  }

  function compatNotify(channel, from, body, meta) {
    body = textOf(body, "");
    if (!body) return null;
    const key = channel + "\u0000" + from + "\u0000" + body;
    const now = Date.now();
    const last = compatRecent.get(key) || 0;
    if (now - last < COMPAT_DEDUPE_MS) return null;
    compatRecent.set(key, now);
    // Keep the exact-message throttle bounded even if a simulation emits an
    // endless stream of unique world-state prose.
    if (compatRecent.size > 160) {
      compatRecent.forEach(function (born, k) {
        if (now - born > COMPAT_DEDUPE_MS * 3) compatRecent.delete(k);
      });
      while (compatRecent.size > 160) compatRecent.delete(compatRecent.keys().next().value);
    }
    return notify(channel, from, body, Object.assign({ compatibility: true }, meta || {}));
  }

  function installCompatibilityWrappers() {
    // V2: free-string sinks (flashHint/flashToast) auto-classify into an
    // in-world app + sender instead of the old meta "Status"/"Alert" labels;
    // objectives come from the handler, not an "Objective" system voice.
    const specs = [
      { name: "flashHint", channel: "message", from: "Status", v2: "auto" },
      { name: "flashToast", channel: "news", from: "Alert", v2: "auto" },
      { name: "cityFeed", channel: "news", from: "City Desk" },
      { name: "setObjective", channel: "mission", from: "Objective", v2From: null },
    ];
    specs.forEach(function (spec) {
      const current = CBZ[spec.name];
      if (typeof current !== "function" || current._campaignCompatibility) return;
      const wrapped = function () {
        if (compatActive()) {
          const body = arguments[0];
          if (notisV2()) {
            if (spec.v2) return compatNotify(spec.v2, null, body, { source: spec.name });
            if ("v2From" in spec) return compatNotify(spec.channel, spec.v2From, body, { source: spec.name });
          }
          return compatNotify(spec.channel, spec.from, body, { source: spec.name });
        }
        return current.apply(this, arguments);
      };
      wrapped._campaignCompatibility = true;
      wrapped._campaignOriginal = current;
      CBZ[spec.name] = wrapped;
    });
  }

  function normalizeChoices(choices) {
    if (!Array.isArray(choices)) return [];
    return choices.map(function (choice, i) {
      if (typeof choice === "string") {
        return { id: String(i), label: choice, value: choice, onSelect: null };
      }
      choice = choice || {};
      return {
        id: textOf(choice.id, String(i)),
        label: textOf(choice.label || choice.text, "Choice " + (i + 1)),
        value: choice.value !== undefined ? choice.value : (choice.id !== undefined ? choice.id : i),
        onSelect: typeof choice.onSelect === "function" ? choice.onSelect : (typeof choice.callback === "function" ? choice.callback : null),
        dir: choice.dir === "up" || choice.dir === "left" || choice.dir === "right" ? choice.dir : null,
        // the answer he shoots you for (CBZ.cinematicShoot, city/cinematics.js)
        fatal: !!choice.fatal,
      };
    });
  }

  function finishDialogue(result, runCallback) {
    const pending = state.dialogue;
    const resolve = choiceResolve;
    state.dialogue = null;
    choiceResolve = null;
    unpinReplies();
    closeCine();
    hideSubtitle();
    if (SAID.h) { SAID.h.stop(); SAID.h = null; }      // (answered, or called off, before he had finished)
    if (lineTimer) { clearTimeout(lineTimer); lineTimer = 0; }
    document.body.classList.remove("campaign-dialogue-active");
    // A FATAL ANSWER: the man who asked goes for his gun the instant you say
    // it (city/cinematics.js CBZ.cinematicShoot: a real draw and real rounds,
    // and a split second to beat him if your own gun was already up)
    if (runCallback && pending && result && result.fatal && CBZ.cinematicShoot) {
      const m = pending.meta || {};
      const asker = m.actor || pending.actor;
      if (asker && !asker.dead) {
        const drawn = typeof m.drawn === "boolean" ? m.drawn : !!(CBZ.cityHasGun && CBZ.cityHasGun());
        try { CBZ.cinematicShoot(asker, null, { drawn: drawn, followers: m.followers || null }); } catch (e) {}
      }
    }
    if (runCallback && pending && result && result.onSelect) {
      try { result.onSelect(result.value, result); } catch (e) { setTimeout(function () { throw e; }, 0); }
    }
    if (resolve) resolve(result ? result.value : null);
  }

  /* WHO IS SAYING IT, IN THE WORLD. A line is spoken by a body: the actor the
     caller handed us ({ actor }), a phone call ({ phone: true }: the voice by
     the player's hand), or a named person standing near the player. A line
     with none of those has no one to say it and is not shown. */
  let lineTimer = 0;
  function findSpeaker(name) {
    const peds = CBZ.cityPeds, P = CBZ.player;
    if (!name || !peds || !P || !P.pos) return null;
    const want = String(name).toLowerCase().replace(/\s*\(.*\)\s*$/, "").trim();
    if (!want) return null;
    let best = null, bd = 30 * 30;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || !p.pos || !p.name) continue;
      const n = String(p.name).toLowerCase();
      if (n !== want && n.indexOf(want) !== 0 && want.indexOf(n) !== 0) continue;
      const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  const SAID = { h: null, wait: 0 };               // a line that takes more than one breath: its handle, and the seconds before its last one
  function speakLine(meta, speaker, text, asking) {
    if (!CBZ.speech || !text) return false;
    const secs = Math.min(4, 1.4 + String(text).length * 0.05);
    /* HE SAYS ALL OF IT, AND THEN YOU ANSWER. One breath is 56 characters (systems/speech.js), and say() keeps what fits and
       drops the rest without a word. At the border it left "You're safe. They won't follow you here." over Stay and Go back,
       and dropped "Stay, and it's over for you over there": a tap that ended a presidency. A longer line is said in breaths
       by the same mouth, and its last one stands over the answers, which wait for it. */
    const bits = CBZ.speech.pieces && CBZ.speech.lines ? CBZ.speech.pieces(text) : [text];
    if (bits.length > 1 && !(meta && meta._last)) {
      const dlg = state.dialogue, last = bits.pop(), who = meta && meta.phone ? "phone" : ((meta && meta.actor) || (speaker && typeof speaker === "object" && (speaker.group || speaker.pos) ? speaker : null) || findSpeaker(speakerName(speaker)) || (asking ? "phone" : null));
      if (!who) return false;
      SAID.wait = bits.reduce(function (a, t) { return a + Math.min(4, 1.6 + t.length * 0.045); }, 0);      // (speech.js secsOf: how long each of them stands)
      SAID.h = CBZ.speech.lines(bits.map(function (t) { return { by: who, line: t }; }), function () { SAID.h = null; if (state.dialogue === dlg && dlg) speakLine(Object.assign({}, meta || {}, { _last: true }), speaker, last, asking); });
      return true;
    }
    if (meta && meta.phone) return CBZ.speech.phone(text, { secs: secs, asking: !!asking });
    const actor = (meta && meta.actor) || (speaker && typeof speaker === "object" && (speaker.group || speaker.pos) ? speaker : null) || findSpeaker(speakerName(speaker));
    // A question with reply buttons under it must be heard, or the buttons
    // answer nothing. With nobody in the world to ask it, it comes down the
    // line (the phone voice by the hand); a bare remark with no body is dropped.
    if (!actor) return asking ? CBZ.speech.phone(text, { secs: secs, asking: true }) : false;
    return CBZ.speech.say(actor, text, { secs: secs, force: true, important: true, asking: !!asking });
  }

  /* THE ANSWERS RIDE ON WHOEVER ASKED (owner 2026-10-08: "All buttons and
     interactions should come from players talking to you").
     A question asked by a body (meta.actor: the General at the table, the
     aide at the desk, the agent at the car door) or at a thing (meta.at: the
     desk phone in your hand, the lectern you stand at) puts its answers into
     the ONE verb registry (city/interactions.js), on him or on that spot:
       E        the first answer
       hold E   the second
       tap      the same card (city/interactions.js cardOf)
     so a reply is the same act as every other verb: look at the man who
     asked, answer him. Nothing is drawn along the bottom of the screen.
     A question that changes things, or one with no place in the world at all
     (a handler on the phone), is the cinematic prompt below. */
  const REPLY = { actor: null, at: null, opts: [], zone: null };
  function replyOptions(list) {
    const VW = CBZ.cityVerbWord;
    return list.map(function (c, i) {
      // an answer prints as authored (city/verbword.js keep), never chopped
      // to its first word
      const label = VW && VW.keep ? VW.keep(c.label) : c.label;
      return {
        id: "reply-" + i, _reply: true, prio: 900 - i, campaignSafe: true, forceYes: true,
        slot: i === 0 ? "e" : undefined, hold: i === 1,
        label: label,
        onSelect: function () { choose(c.id); },
      };
    });
  }
  function replyZone() {
    const I = CBZ.interactions;
    if (REPLY.zone || !I || !I.registerZone) return REPLY.zone;
    REPLY.zone = {
      id: "reply-spot", kind: "reply", radius: 3.6, prio: 40, faceWins: true, options: [],
      find: function (px, pz) {
        const a = REPLY.at;
        if (!a || REPLY.actor || !REPLY.zone.options.length) return null;
        return Math.hypot(a.x - px, a.z - pz) < 3.6 ? { x: a.x, y: a.y, z: a.z, kind: "reply" } : null;
      },
    };
    I.registerZone(REPLY.zone);
    if (I.describe) { try { I.describe("reply", function () { return { label: "", note: "" }; }); } catch (e) {} }
    return REPLY.zone;
  }
  function pinReplies(meta, list) {
    const I = CBZ.interactions;
    if (!I || !list.length || !meta) return false;
    const a = meta.actor && (meta.actor.group || meta.actor.pos) && !meta.actor.dead ? meta.actor : null;
    const at = !a && meta.at && isFinite(meta.at.x) && isFinite(meta.at.z) ? meta.at : null;
    if (!a && !at) return false;
    unpinReplies();
    REPLY.opts = replyOptions(list);
    if (a) {
      REPLY.actor = a;
      const mine = a._iopts || (a._iopts = []);
      for (let i = 0; i < REPLY.opts.length; i++) mine.push(REPLY.opts[i]);
    } else {
      const z = replyZone();
      if (!z) return false;
      REPLY.at = { x: at.x, y: at.y != null ? at.y : null, z: at.z };
      z.options.length = 0;
      for (let i = 0; i < REPLY.opts.length; i++) z.options.push(REPLY.opts[i]);
    }
    if (I.refresh) I.refresh();
    return true;
  }
  function unpinReplies() {
    const a = REPLY.actor;
    if (a && a._iopts) a._iopts = a._iopts.filter(function (o) { return !o._reply; });
    if (REPLY.zone) REPLY.zone.options.length = 0;
    const had = !!(a || REPLY.at);
    REPLY.actor = null; REPLY.at = null; REPLY.opts = [];
    if (had && CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
  }

  /* ============================================================
     THE CINEMATIC PROMPT (owner 2026-10-22, the Call of Duty frame: a general
     over a map table, her line as a subtitle, three answers round a d-pad
     and a thin bar running out under them).

     A conversation that CHANGES THINGS (the President told something by his
     General, a coup put to you at gunpoint, a handler's order you can refuse)
     is asked this way:

       say(speaker, line, choices, { cinematic: true, actor, timeout, silent })

     and so is any question asked while city/cinematics.js holds the camera
     (the lens is framed on the speaker). Ordinary talk stays on the person
     (pinReplies: E / hold E / the wheel).

       layout     three answers UP / LEFT / RIGHT round a d-pad glyph; two sit
                  LEFT / RIGHT. A choice may name its own { dir }.
       the line   framed by the scene camera: a subtitle, low and centred.
                  Otherwise it is said over the speaker's head (speech.js) and
                  the subtitle stays empty: one place for one line.
       answers    fade in after the line has landed; the bar starts then.
       timer      meta.timeout seconds (default 8; false = none). Running out
                  is an answer: the promise resolves "silence". meta.silent
                  says what silence means: a line the asker says to it, a
                  function, or { line, as: "<choice id>" } to count it as one
                  of the answers.
       fatal      a choice { fatal: true } is the answer the asker shoots you
                  for: the moment it is picked he draws and fires
                  (CBZ.cinematicShoot). meta.drawn says whether your gun was
                  up when you answered (default: is it up now); meta.followers
                  are the men who join him.
       input      pad d-pad up/left/right (systems/gamepad.js asks
                  CBZ.padPrompt; the pad drives nothing else while it is up),
                  arrows, W/A/D, 1/2/3 left to right, a tap or click. Movement
                  keys are held while it is up. UNDER POINTER LOCK (the mouse
                  is the camera, there is no cursor) the prompt keeps the lock
                  and the game running and lends the mouse a cursor of its
                  own: it starts on the screen-centre reticle, the mouse moves
                  it (and not the camera), the answer under it lights, and a
                  left click picks that answer (never fires the gun).
     It is also where a question with nobody and nothing to pin its answers
     on lands (a voice on the phone): the old bottom reply strip is gone. */
  const DIRS = ["up", "left", "right"];
  const CP = { el: null, sub: null, who: null, line: null, bar: null, pad: null, btn: {}, open: false, ready: false,
    t: 0, delay: 0, dur: 0, slots: {}, meta: null, speaker: null, picked: null, down: null };
  function cineFramed() { return !!(CBZ.cineActive && CBZ.cineActive()); }
  function ensureCine() {
    if (CP.el || !document.body) return CP.el;
    const el = make("section", "cine-prompt");
    el.id = "cinePrompt";
    el.setAttribute("aria-live", "polite");
    el.innerHTML =
      "<div class='cine-deck'>" +
      "<button type='button' class='cine-ans' data-slot='up'></button>" +
      "<button type='button' class='cine-ans' data-slot='left'></button>" +
      "<svg class='cine-pad' viewBox='0 0 48 48' aria-hidden='true'>" +
      "<path class='arm arm-up' d='M18 3h12v13l-6 6-6-6z'/>" +
      "<path class='arm arm-left' d='M3 18h13l6 6-6 6H3z'/>" +
      "<path class='arm arm-right' d='M45 18H32l-6 6 6 6h13z'/>" +
      "<path class='arm arm-down' d='M18 45h12V32l-6-6-6 6z'/>" +
      "</svg>" +
      "<button type='button' class='cine-ans' data-slot='right'></button>" +
      "</div>" +
      "<div class='cine-timer'><i></i></div>" +
      "<p class='cine-sub'><b class='cine-who'></b><span class='cine-line'></span></p>";
    document.body.appendChild(el);
    CP.el = el;
    CP.sub = el.querySelector(".cine-sub");
    CP.who = el.querySelector(".cine-who");
    CP.line = el.querySelector(".cine-line");
    CP.bar = el.querySelector(".cine-timer i");
    CP.pad = el.querySelector(".cine-pad");
    DIRS.forEach(function (d) { CP.btn[d] = el.querySelector(".cine-ans[data-slot='" + d + "']"); });
    /* A FINGER ANSWERS ONLY WITH A TOUCH THAT BEGAN ON THE ANSWER, a quarter of
       a second after it stood there. The question comes up beside the thumb
       that was hitting somebody: that blow is not a yes. */
    const press = function (event) {
      const b = event.target.closest && event.target.closest("[data-slot]");
      CP.down = b && CP.ready && CP.t - CP.delay >= 0.25 ? b.getAttribute("data-slot") : null;
    };
    el.addEventListener("pointerdown", press);
    el.addEventListener("touchstart", press, { passive: true });
    el.addEventListener("click", function (event) {
      const b = event.target.closest && event.target.closest("[data-slot]");
      if (!b) return;
      event.preventDefault();
      const d = b.getAttribute("data-slot"), began = CP.down; CP.down = null;
      if (inputMode() === "touch" && event.isTrusted && began !== d) return;
      cinePick(d);
    });
    return el;
  }
  function slotsFor(list) {
    const out = {};
    const order = list.length >= 3 ? ["up", "left", "right"] : list.length === 2 ? ["left", "right"] : ["up"];
    const top = list.slice(0, 3);
    top.forEach(function (c) { if (c.dir && !out[c.dir]) out[c.dir] = c; });
    top.forEach(function (c) {
      if (c.dir && out[c.dir] === c) return;
      let d = null;
      for (let j = 0; j < order.length && !d; j++) if (!out[order[j]]) d = order[j];
      for (let j = 0; j < DIRS.length && !d; j++) if (!out[DIRS[j]]) d = DIRS[j];
      if (d) out[d] = c;
    });
    return out;
  }
  /* THE PROMPT SPEAKS THE HAND THAT IS ON THE GAME (owner: "It's showing a
     controller prompt for keyboard as if I'm holding a controller. If I have
     a controller connected, great.").
       pad     a controller is connected AND was the last thing touched
               (systems/gamepad.js CBZ.padActive): the answers round the d-pad
               glyph, d-pad up / left / right answers
       keys    keyboard and mouse: one row, left to right, each answer with
               the number key that picks it (1 2 3); a click picks it too
       touch   a row of answers you tap; no key, no glyph
     Re-read every frame, so picking the pad up mid-question changes it. */
  function inputMode() {
    if (CBZ.padActive && CBZ.padActive()) return "pad";
    if (CBZ.touchMode || (document.body && document.body.classList.contains("touch"))) return "touch";
    return "keys";
  }
  function applyInputMode() {
    if (!CP.el) return;
    const m = inputMode();
    if (CP.el.getAttribute("data-input") === m) return;
    CP.el.setAttribute("data-input", m);
    // the number each answer answers to, in the order the row reads
    const row = ["left", "up", "right"].filter(function (d) { return !!CP.slots[d]; });
    DIRS.forEach(function (d) { const i = row.indexOf(d); CP.btn[d].setAttribute("data-key", i >= 0 ? String(i + 1) : ""); });
  }
  function openCine(meta, speaker, text, list, framed) {
    if (!ensureCine()) return false;
    CP.slots = slotsFor(list);
    CP.meta = meta || {};
    CP.speaker = speaker;
    CP.picked = null;
    DIRS.forEach(function (d) {
      const b = CP.btn[d], c = CP.slots[d];
      b.textContent = c ? c.label : "";
      b.classList.toggle("empty", !c);
      b.classList.remove("picked");
      if (CP.pad) CP.pad.classList.toggle("has-" + d, !!c);
    });
    CP.el.removeAttribute("data-input");
    applyInputMode();
    const line = framed ? textOf(text, "") : "";
    CP.who.textContent = line ? speakerName(speaker) : "";
    CP.line.textContent = line;
    CP.sub.classList.toggle("empty", !line);
    const chars = textOf(text, "").length;
    CP.delay = (chars ? Math.max(0.6, Math.min(2.4, 0.5 + Math.min(56, chars) * 0.03)) : 0.25) + (framed ? 0 : SAID.wait);
    const to = CP.meta.timeout;
    CP.dur = to === false || to === 0 ? 0 : (isFinite(to) && to > 0 ? +to : 8);
    CP.t = 0; CP.ready = false; CP.open = true;
    CP.el.classList.remove("ready", "line-only");
    CP.subOnly = false; CP.down = null;
    // where they stand is settled now, for as long as they stand (systems/touch.js byThumb); a framed scene has its line under them
    if (CBZ.byThumb && inputMode() === "touch") CBZ.byThumb.come(CP.el);
    ["up", "left", "right"].filter(function (d) { return !!CP.slots[d]; }).forEach(function (d, i) { CP.btn[d].setAttribute("data-row", String(i)); });      // (counted from the thumb upward: the first answer lies nearest)
    CP.el.classList.toggle("timed", CP.dur > 0);
    if (CP.bar) CP.bar.style.transform = "scaleX(1)";
    CP.el.classList.add("show");
    document.body.classList.add("campaign-dialogue-active", "cine-prompt-open");
    clearMovementKeys();
    hoverSet(null);
    // a trigger held when the question came is let go: the click that
    // answers it must not be a shot either
    if (CBZ.fpsFire) { try { CBZ.fpsFire(false); } catch (e) {} }
    if (locked()) cursorShow();
    return true;
  }
  const ARECT = { r: null, t: 0 };
  function closeCine() {
    if (!CP.open) return;
    CP.open = false; CP.ready = false; CP.slots = {}; CP.meta = null; CP.speaker = null;
    if (CP.el) CP.el.classList.remove("show", "ready");
    if (document.body) document.body.classList.remove("cine-prompt-open");
    cursorHide();
  }
  /* THE PROMPT'S OWN CURSOR, under pointer lock (see "input" above). Window
     capture listeners, so the camera (camera.js / fpsmode.js listen on the
     document) never sees the mouse while a question stands, and a click is
     an answer, not a shot. */
  const CUR = { el: null, x: 0, y: 0, on: false, hover: null };
  function locked() { return !!(document.pointerLockElement && !CBZ.touchMode); }
  function cursorShow() {
    if (!document.body) return;
    if (!CUR.el) {
      CUR.el = make("div", "cine-cursor");
      CUR.el.setAttribute("aria-hidden", "true");
      CUR.el.style.cssText = "position:fixed;left:0;top:0;width:14px;height:14px;margin:-7px 0 0 -7px;border:2px solid #ffd27a;" +
        "border-radius:50%;box-shadow:0 0 0 1px rgba(0,0,0,.55);pointer-events:none;z-index:2147483000;display:none";
      document.body.appendChild(CUR.el);
    }
    if (!CUR.on) { CUR.x = innerWidth / 2; CUR.y = innerHeight / 2; CUR.on = true; }
    CUR.el.style.transform = "translate(" + CUR.x.toFixed(1) + "px," + CUR.y.toFixed(1) + "px)";
    CUR.el.style.display = "block";
  }
  function cursorHide() {
    CUR.on = false;
    if (CUR.el) CUR.el.style.display = "none";
    hoverSet(null);
  }
  function slotAt(x, y) {
    const el = document.elementFromPoint ? document.elementFromPoint(x, y) : null;
    const b = el && el.closest ? el.closest(".cine-ans[data-slot]") : null;
    return b && CP.el && CP.el.contains(b) && !b.classList.contains("empty") ? b.getAttribute("data-slot") : null;
  }
  function hoverSet(dir) {
    if (CUR.hover === dir) return;
    if (CUR.hover && CP.btn[CUR.hover]) CP.btn[CUR.hover].classList.remove("hover");
    CUR.hover = dir;
    if (dir && CP.btn[dir]) CP.btn[dir].classList.add("hover");
  }
  function cursorLive() { return CP.open && !state.open && locked(); }
  addEventListener("mousemove", function (e) {
    if (!cursorLive()) { if (CUR.on) cursorHide(); return; }
    e.stopPropagation();
    cursorShow();
    CUR.x = Math.max(0, Math.min(innerWidth, CUR.x + (e.movementX || 0)));
    CUR.y = Math.max(0, Math.min(innerHeight, CUR.y + (e.movementY || 0)));
    CUR.el.style.transform = "translate(" + CUR.x.toFixed(1) + "px," + CUR.y.toFixed(1) + "px)";
    hoverSet(CP.ready ? slotAt(CUR.x, CUR.y) : null);
  }, true);
  addEventListener("mousedown", function (e) {
    if (!cursorLive()) return;
    e.preventDefault(); e.stopPropagation();
    if (e.button !== 0) return;
    if (!CUR.on) cursorShow();
    const dir = CP.ready ? slotAt(CUR.x, CUR.y) : null;
    if (dir) cinePick(dir);
  }, true);

  function cinePick(dir) {
    if (!CP.open || !CP.ready || CP.picked) return false;
    const c = CP.slots[dir];
    if (!c) return false;
    CP.picked = dir;
    if (CP.btn[dir]) CP.btn[dir].classList.add("picked");
    return choose(c.id) !== false;
  }
  // the answers in the order a row of number keys reads them: left to right
  function cineByNumber(n) {
    const row = ["left", "up", "right"].filter(function (d) { return !!CP.slots[d]; });
    return row[n - 1] ? cinePick(row[n - 1]) : false;
  }
  function cineSilence() {
    const meta = CP.meta || {}, s = meta.silent, who = CP.speaker;
    const dlg = state.dialogue;
    const line = typeof s === "string" ? s : (s && typeof s === "object" ? s.line : "");
    const as = s && typeof s === "object" && s.as != null && dlg ? dlg.choices.find(function (c) { return c.id === String(s.as); }) : null;
    if (as) finishDialogue(as, true);
    else finishDialogue({ id: "silence", value: "silence", onSelect: typeof s === "function" ? s : null }, true);
    // he says it AFTER the prompt is down, so it is his line, not ours
    if (line && !state.dialogue) speakLine(meta, who, line, false);
  }
  function tickCine(dt) {
    if (!CP.open) return;
    applyInputMode();
    if (g.state !== "playing" || state.open) return;     // a pause or the phone holds the clock
    CP.t += Math.min(0.1, dt || 0.016);
    if (!CP.ready && CP.t >= CP.delay) { CP.ready = true; CP.el.classList.add("ready"); }
    if (!CP.ready || !CP.dur || CP.picked) return;
    const left = 1 - (CP.t - CP.delay) / CP.dur;
    if (CP.bar) CP.bar.style.transform = "scaleX(" + Math.max(0, left).toFixed(4) + ")";
    if (left <= 0) cineSilence();
  }
  // the pad's door in (systems/gamepad.js): while this says active, the pad
  // moves nobody and the d-pad answers
  CBZ.padPrompt = {
    active: function () { return CP.open; },
    pick: function (dir) { return cinePick(dir); },
  };

  // say(speaker, text, choices?|meta?, meta?) -> Promise<choice|null>
  function say(speaker, text, choices, meta4) {
    ensureDom();
    if (choiceResolve) finishDialogue(null, false);
    const metadata = (!Array.isArray(choices) && choices && typeof choices === "object") ? choices : (meta4 || null);
    const normalized = normalizeChoices(Array.isArray(choices) ? choices : []);
    state.dialogue = {
      speaker: speakerName(speaker),
      text: textOf(text, ""),
      choices: normalized,
      actor: metadata && metadata.actor ? metadata.actor : null,
      meta: metadata,
    };
    if (SAID.h) { SAID.h.stop(); SAID.h = null; } SAID.wait = 0;
    const framed = cineFramed();
    const cinematic = normalized.length > 0 && (framed || !!(metadata && metadata.cinematic));
    // framed by the scene camera, the line is the subtitle; otherwise it is
    // said by the body that says it
    const spoke = framed && state.dialogue.text ? true : speakLine(metadata, speaker, state.dialogue.text, normalized.length > 0);
    /* ON A PHONE THE ANSWERS ARE BUTTONS. Pinned replies live in the verb
       registry: a keyboard sees "[E] Sign", but a finger saw NOTHING until it
       thought to tap the man (or the handset, which on a phone held upright
       is off the screen) to open his wheel. Owner, on his phone: "I literally
       can't interact with anything." So on touch every question puts its
       answers on screen as the row of buttons (no timer unless the asker set
       one: a pinned question never ran out either). */
    const touchAsk = inputMode() === "touch";
    if (normalized.length && !cinematic && !touchAsk && pinReplies(metadata, normalized)) {
      state.dialogue.pinned = true;
      return new Promise(function (resolve) { choiceResolve = resolve; });
    }
    if (normalized.length) {
      // a question that changes things, or one with nowhere to pin its answers
      const m2 = touchAsk && !cinematic ? Object.assign({ timeout: false }, metadata || {}) : metadata;
      openCine(m2, speaker, state.dialogue.text, normalized, framed);
      state.dialogue.cinematic = true;
    } else if (framed && state.dialogue.text) {
      // a line said inside a framed scene is the subtitle too
      showSubtitle(speaker, state.dialogue.text);
      const hold = Math.min(4.5, 1.6 + state.dialogue.text.length * 0.05) * 1000;
      lineTimer = setTimeout(function () { lineTimer = 0; finishDialogue(null, false); }, hold);
    } else {
      // a plain line is done when it has been said (or, unspoken, at once)
      const hold = spoke ? (SAID.wait + Math.min(4, 1.4 + state.dialogue.text.length * 0.05)) * 1000 : 0;
      lineTimer = setTimeout(function () { lineTimer = 0; finishDialogue(null, false); }, hold);
    }
    return new Promise(function (resolve) { choiceResolve = resolve; });
  }
  // the subtitle alone (no answers): a framed scene's line
  function showSubtitle(speaker, text) {
    if (!ensureCine()) return;
    if (CBZ.byThumb) CBZ.byThumb.go(CP.el);
    CP.slots = {};
    DIRS.forEach(function (d) { CP.btn[d].textContent = ""; CP.btn[d].classList.add("empty"); if (CP.pad) CP.pad.classList.remove("has-" + d); });
    CP.who.textContent = speakerName(speaker);
    CP.line.textContent = textOf(text, "");
    CP.sub.classList.remove("empty");
    CP.el.classList.remove("ready", "timed");
    CP.el.classList.add("show", "line-only");
    CP.subOnly = true;
  }
  function hideSubtitle() {
    if (!CP.subOnly) return;
    CP.subOnly = false;
    if (CP.el) CP.el.classList.remove("show", "line-only");
  }

  function choice(def) {
    def = def || {};
    const prior = state.dialogue;
    const prompt = textOf(def.prompt, prior ? prior.text : "Choose.");
    const speaker = textOf(def.speaker || def.from, prior ? prior.speaker : "Decision");
    const onChoose = typeof def.onChoose === "function" ? def.onChoose : null;
    const choiceId = def.id;
    const options = (Array.isArray(def.options) ? def.options : []).map(function (option, i) {
      if (typeof option === "string") option = { id: option, label: option };
      option = option || {};
      const value = option.id !== undefined ? option.id : i;
      return {
        id: textOf(option.id, String(i)),
        label: textOf(option.label || option.text, "Choice " + (i + 1)),
        value: value,
        onSelect: function () {
          if (onChoose) onChoose(value, choiceId, option);
        },
      };
    });
    return say(speaker, prompt, options);
  }

  function choose(idOrIndex) {
    const dialogue = state.dialogue;
    if (!dialogue || !dialogue.choices.length) return false;
    const raw = String(idOrIndex);
    let choice = dialogue.choices.find(function (item) { return item.id === raw; });
    if (!choice && /^\d+$/.test(raw)) choice = dialogue.choices[parseInt(raw, 10)];
    if (!choice) return false;
    finishDialogue(choice, true);
    return choice.value;
  }

  function clearDialogue() {
    finishDialogue(null, false);
  }

  // ---- full-screen campaign moment (the CITY BOSS takeover card) ------------
  // The one deliberate exception to "prose lives on the phone": an earned,
  // story-scale ending gets a real full-screen beat. Any click/keypress or the
  // timer puts it away; it owns no game state beyond its own visibility.
  let takeoverEl = null, takeoverTimer = 0;
  function takeoverOpen() {
    return !!(takeoverEl && takeoverEl.classList.contains("show"));
  }
  function hideTakeover() {
    if (takeoverTimer) { clearTimeout(takeoverTimer); takeoverTimer = 0; }
    if (takeoverEl) takeoverEl.classList.remove("show");
    if (document.body) document.body.classList.remove("campaign-takeover-open");
  }
  function takeover(def) {
    def = def || {};
    ensureDom();
    if (!document.body) return false;
    if (!takeoverEl) {
      takeoverEl = make("div", "campaign-takeover");
      takeoverEl.id = "campaignTakeover";
      takeoverEl.setAttribute("aria-live", "assertive");
      takeoverEl.innerHTML =
        "<div class='campaign-takeover-inner'>" +
        "  <div class='campaign-eyebrow campaign-takeover-eyebrow'></div>" +
        "  <h1 class='campaign-title campaign-takeover-title'></h1>" +
        "  <div class='campaign-title campaign-takeover-sub'></div>" +
        "  <p class='campaign-takeover-body'></p>" +
        "</div>";
      takeoverEl.addEventListener("click", hideTakeover);
      document.body.appendChild(takeoverEl);
    }
    takeoverEl.querySelector(".campaign-takeover-eyebrow").textContent = textOf(def.eyebrow, "THE CONTRACT");
    takeoverEl.querySelector(".campaign-takeover-title").textContent = textOf(def.title, "CITY BOSS");
    takeoverEl.querySelector(".campaign-takeover-sub").textContent = textOf(def.sub, "");
    takeoverEl.querySelector(".campaign-takeover-body").textContent = textOf(def.body, "");
    takeoverEl.classList.add("show");
    document.body.classList.add("campaign-takeover-open");
    if (takeoverTimer) clearTimeout(takeoverTimer);
    takeoverTimer = setTimeout(hideTakeover, 10000);
    return true;
  }

  function hideWorldNameTags() {
    if (!playableMode() || !document.body.classList.contains("campaign-active")) return;
    const pools = [CBZ.cityPeds, CBZ.cityCops, CBZ.npcs, CBZ.guards];
    pools.forEach(function (pool) {
      if (!pool) return;
      for (let i = 0; i < pool.length; i++) {
        const actor = pool[i];
        if (actor && actor.tag) actor.tag.visible = false;
        if (actor && actor._tag) actor._tag.visible = false;
      }
    });
  }

  function syncMode() {
    if (!document.body) return;
    canonicalizeTitle();
    const active = campaignEnabled() && playableMode();
    document.body.classList.toggle("campaign-active", active);
    // V2 body stamp: campaign.css gates the map/minimap restore + banner styles
    // on this class so CBZ.CONFIG.PHONE_NOTIS_V2 stays a one-line revert.
    document.body.classList.toggle("notis-v2", notisV2());
    // CAMPAIGN_PHONE_IN_HOTBAR body stamp: campaign.css gates the weapon-bar
    // restore on this class, so the flag stays a one-line revert of BOTH the
    // corner button's removal and the bar the phone's slot lives on.
    document.body.classList.toggle("campaign-phone-slot", phoneSlotOn());
    // banner upkeep: flush queued notices once suppression (takeover, pause)
    // clears; drop the flow if suppression starts mid-hold.
    if (bannerState === "hold" && bannerSuppressed()) dropBanners();
    else if (bannerState === "idle" && bannerQueue.length) pumpBanner();
    // ENDLESS free time re-opens the ambient gang-game surfaces (turf meta,
    // kill feed, orders, interact card) that scripted beats keep dark —
    // campaign.css scopes its hides with :not(.campaign-endless).
    const endlessFree = active && typeof CBZ.cityCampaignInEndless === "function" && CBZ.cityCampaignInEndless();
    document.body.classList.toggle("campaign-endless", !!endlessFree);
    installCompatibilityWrappers();
    if (!livePlay() && state.open) close();
    if (peek) peek.classList.toggle("available", livePlay() && !state.open);
    // Speech outlives the campaign: any origin (the President's office, the
    // Bureau) talks through this card, so only LEAVING play clears it.
    if (!playableMode() && !(CBZ.economyMode && CBZ.economyMode()) && state.dialogue) clearDialogue();
    hideWorldNameTags();
    if (clockEl && state.open) clockEl.textContent = nowLabel();
  }

  function keydown(event) {
    const key = String(event.key || "").toLowerCase();

    // A raised full-screen moment: any key puts it away (one press is eaten).
    if (takeoverOpen()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      hideTakeover();
      return;
    }

    // A visible choice line owns ALL of 1-9 while it is up: a digit past the
    // last choice is eaten too, so it can never fall through to the hotbar
    // (systems/inventory.js) and draw a gun mid-conversation. The physical
    // key (CBZ.digitKey, systems/input.js), so Shift+1 on a Mac still picks 1.
    const digit = CBZ.digitKey ? CBZ.digitKey(event) : 0;
    // THE CINEMATIC PROMPT owns the arrows, W/A/D, 1-3 and every movement
    // key while it is up: you answer, you do not walk off.
    if (!state.open && CP.open && key !== "escape") {
      const code = event.code || "";
      const dir = (key === "arrowup" || code === "KeyW") ? "up"
        : (key === "arrowleft" || code === "KeyA") ? "left"
        : (key === "arrowright" || code === "KeyD") ? "right" : null;
      const held = dir || digit || CINE_EATS[key] || /^Key[WASDEQF]$|^Space$|^Arrow/.test(code);
      if (!held) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (dir) cinePick(dir);
      else if (digit) cineByNumber(digit);
      return;
    }
    if (!state.open && state.dialogue && state.dialogue.choices.length && digit) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (digit - 1 < state.dialogue.choices.length) choose(digit - 1);
      return;
    }

    if (key === "p" && livePlay()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) state.open ? close() : open();
      return;
    }

    if (!state.open) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (key === "escape") close();
    else if (key === "m" || event.code === "KeyM") {
      // [M] works from inside the raised phone too: hand the screen to the
      // map. fullMap.open() stows the phone itself (mutual exclusion), with
      // close() as the fallback when the map module isn't loaded.
      if (!(CBZ.fullMap && CBZ.fullMap.open && CBZ.fullMap.open())) close();
    }
    else if (digit >= 1 && digit <= 3) selectApp(APPS[digit - 1]);
  }

  const CINE_EATS = { w: 1, a: 1, s: 1, d: 1, e: 1, q: 1, f: 1, " ": 1, shift: 1, arrowup: 1, arrowdown: 1, arrowleft: 1, arrowright: 1 };
  function keyup(event) {
    if (CP.open && !state.open) {
      const k = String(event.key || "").toLowerCase();
      if (CINE_EATS[k] && CBZ.keys) CBZ.keys[k] = false;
      return;
    }
    if (!state.open) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (CBZ.keys) CBZ.keys[String(event.key || "").toLowerCase()] = false;
  }

  // Capture phase is intentional: it supersedes the legacy city phone's [P]
  // bubble listener and prevents movement/combat keys leaking through the raised
  // handset in both city and prison modes.
  window.addEventListener("keydown", keydown, true);
  window.addEventListener("keyup", keyup, true);

  const api = {
    setMission: setMission,
    setMissionPhoto: setMissionPhoto,
    notify: notify,
    phoneNotify: phoneNotify,
    say: say,
    choice: choice,
    choose: choose,
    clearDialogue: clearDialogue,
    // the cinematic prompt: what stands on it now, and answer it by direction
    cinematic: function () {
      if (!CP.open) return null;
      const slots = {};
      for (const d in CP.slots) slots[d] = CP.slots[d].label;
      return { ready: CP.ready, slots: slots, left: CP.dur ? Math.max(0, CP.dur - Math.max(0, CP.t - CP.delay)) : null };
    },
    pick: cinePick,
    // the box the answers fill on the screen, null when no question is up
    // (systems/speech.js keeps the words out of it). Measured a few times a
    // second: a layout read every frame is not free on a phone.
    answersRect: function () {
      if (!CP.open || !CP.ready || !CP.el) { ARECT.r = null; ARECT.t = 0; return null; }
      const t = Date.now();
      if (!ARECT.r || t - ARECT.t > 250) {
        let L = 1e9, T = 1e9, R = -1e9, B = -1e9;
        DIRS.forEach(function (d) { const b = CP.btn[d]; if (!CP.slots[d] || !b) return; const q = b.getBoundingClientRect(); if (q.width < 2) return; L = Math.min(L, q.left); T = Math.min(T, q.top); R = Math.max(R, q.right); B = Math.max(B, q.bottom); });
        ARECT.r = R > L ? { left: L, top: T, right: R, bottom: B } : null; ARECT.t = t;
      }
      return ARECT.r;
    },
    takeover: takeover,
    open: open,
    close: close,
    isOpen: function () { return state.open; },
    activeApp: function () { return state.app; },
    state: function () { return state; },
    // the question standing right now, and who (or where) its answers ride on
    replies: function () {
      return REPLY.opts.length ? { actor: REPLY.actor, at: REPLY.at, labels: REPLY.opts.map(function (o) { return o.label; }) } : null;
    },
  };
  CBZ.campaignUI = api;
  // The clean cross-module notification API: any system (bounties, inventory,
  // banking, news) sends a diegetic push with
  //   CBZ.phoneNotify({ from, app, text, icon?, priority?, ttl?, onTap? })
  // Legacy CBZ.campaignUI.notify(type, from, body) delegates into it.
  CBZ.phoneNotify = phoneNotify;

  // Programmatic callers of the old status phone land on the campaign phone.
  // Keep the legacy reference for debugging without leaving two visible phones.
  if (CBZ.cityOpenPhone && CBZ.cityOpenPhone !== open) CBZ.legacyCityOpenPhone = CBZ.cityOpenPhone;
  CBZ.cityOpenPhone = function (app) {
    // Outside the campaign, notices are stored by cityPhoneNotify(), so the
    // same handset must own programmatic opens as well. This keeps the news
    // history reachable without reviving a street banner or split phone UI.
    if ((!campaignEnabled() || !playableMode()) && typeof CBZ.legacyCityOpenPhone === "function") {
      return CBZ.legacyCityOpenPhone(app);           // (on the app asked for: it always came up on the home screen)
    }
    return open(app);
  };

  installCompatibilityWrappers();

  if (document.body) ensureDom();
  else document.addEventListener("DOMContentLoaded", ensureDom, { once: true });

  if (typeof CBZ.onAlways === "function") {
    CBZ.onAlways(999.75, syncMode);
    CBZ.onAlways(999.74, tickCine);
  } else {
    setInterval(syncMode, 250);
    setInterval(function () { tickCine(0.05); }, 50);
  }
})();
