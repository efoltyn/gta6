/* PRESIDENT MODE REWORK IN GANG CITY
   Before/after preset comparing HEAD vs the full President Mode rework:
     1. Opening spawn in Oval Office (standing start, no [E] Address / Stand up clutter, centered Chief crisis brief)
     2. National Address from Oval Office (real tripod TV cameras, studio softboxes, camera operator, spicy crisis options)
     3. Mansion Balcony Speech (invited close South-Lawn audience + press pool 12 m below instead of empty 146 m lawn)
     4. Front-Gate Mob & Controversial Flashpoint (real polarizing signs, PA mic, Riot Captain, roadblock stopping traffic)
     5. Riot Captain Orders (12-officer shield wall + arcing tear gas canisters & smoke scattering the front line)
     6. Loyalist Counter-Mob Clash (summoning supporters spawns an opposing crowd across the avenue instead of stacking)

   Run:
     cd /Users/elifoltyn/Downloads/gta6
     ba president-rework --before-ref HEAD
*/

const subjects = [
  {
    id: "opening-oval",
    shot: "opening-oval",
    label: "1. Opening spawn in Oval Office",
    focus: "BEFORE: stuck in chair with [E] Address + [F] Stand up clutter and off-axis Chief. AFTER: standing freely, clean HUD, Chief centered delivering the live gate crisis.",
  },
  {
    id: "oval-broadcast",
    shot: "oval-broadcast",
    label: "2. National Address — live broadcast crew",
    focus: "BEFORE: talking to an empty Oval Office (0 cameras, 0 crew). AFTER: twin tripod TV cameras with red ON-AIR LEDs, studio softboxes, camera crew, and controversial options.",
  },
  {
    id: "balcony-speech",
    shot: "balcony-speech",
    label: "3. Mansion Balcony Speech — real audience",
    focus: "BEFORE: empty motor court (audience pushed 146 m outside the gate). AFTER: credentialed supporters & press pool 12 m below with flags, ropes, and cameras.",
  },
  {
    id: "gate-mob-signs",
    shot: "gate-mob-signs",
    label: "4. Front-Gate Mob — controversial signs & command post",
    focus: "BEFORE: generic 'PRESIDENT OUT' / 'ENOUGH' signs, no command post, ambient traffic plowing into crowd. AFTER: sharp polarizing signs, PA mic, Riot Captain, roadblock cruisers.",
  },
  {
    id: "gate-riot-action",
    shot: "gate-riot-action",
    label: "5. Riot Captain — shield wall & tear gas",
    focus: "BEFORE: no Riot Captain orders at the gate. AFTER: 12-officer riot shield wall + live arcing tear-gas canisters bursting into smoke and scattering the front line.",
  },
  {
    id: "gate-counter-mob",
    shot: "gate-counter-mob",
    label: "6. Confrontation — rival counter-mob clash",
    focus: "BEFORE: loyalists spawn stacked inside protesters with bland signs. AFTER: two rival crowds face off across the avenue outside the Mansion gate with opposing signs.",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, err: "missing CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };

  let S = window.__presRework;
  if (!S) {
    const booted = await until(() => CBZ.bootComplete && CBZ.game && document.getElementById("playBtn"), 180000, 300);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    if (CBZ.setCityOrigin) CBZ.setCityOrigin("president", true);
    const playBtn = document.getElementById("playBtn");
    if (playBtn) playBtn.click();

    const playing = await until(() => {
      const bl = document.getElementById("bootload");
      const blGone = !bl || getComputedStyle(bl).display === "none" || parseFloat(getComputedStyle(bl).opacity || "1") < 0.05;
      return (
        blGone &&
        CBZ.game.mode === "city" &&
        CBZ.game.state === "playing" &&
        CBZ.city && CBZ.city.arena &&
        CBZ.presidentOffice && CBZ.presidentOffice.audit && CBZ.presidentOffice.audit().built
      );
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };

    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.28); } catch (_) {}
    // Pin a crisp, vivid controversy on AFTER so both runs are deterministic & dramatic
    try { if (CBZ.presidentPublic && CBZ.presidentPublic._setCrisis) CBZ.presidentPublic._setCrisis("files"); } catch (_) {}

    // Let Chief of Staff walk onto the rug and speak + front-gate protest initialize
    await wait(5500);

    const badge = document.createElement("div");
    badge.id = "__presBadge";
    badge.style.cssText = "position:fixed;top:14px;left:14px;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f5f8fb;text-shadow:0 2px 8px rgba(0,0,0,.85)";
    document.body.appendChild(badge);
    S = window.__presRework = { badge, realRender: CBZ.renderer.render, holdCam: null };
  }

  // Restore live renderer while stepping/staging the next shot
  CBZ.renderer.render = S.realRender;
  const before = input.side === "before";
  const shot = input.subject.shot;
  const canvas = CBZ.renderer.domElement;
  const W = canvas.width || 1180, H = canvas.height || 700;
  let customCam = null;
  let note = "";
  let metrics = {};

  function look(ex, ey, ez, tx, ty, tz, fov) {
    const c = new THREE.PerspectiveCamera(fov || 56, W / H, 0.12, 900);
    c.position.set(ex, ey, ez);
    c.lookAt(tx, ty, tz);
    c.updateMatrixWorld(true);
    return c;
  }
  function rooms() { try { return CBZ.presidentInteriorRooms ? CBZ.presidentInteriorRooms() : []; } catch (_) { return []; } }
  function mansion() {
    const L = CBZ.govComplexes || [];
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === "execmansion") return L[i];
    return null;
  }
  function visiblePrompts() {
    const out = [];
    const sels = "#presDock button, #interact .iopt, .cine-ans, #touch button, #sitHint";
    document.querySelectorAll(sels).forEach((el) => {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity || "1") > 0.05 && r.width > 4 && r.height > 4) {
        const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
        if (txt) out.push(txt);
      }
    });
    return out;
  }

  if (shot === "opening-oval") {
    // Keep genuine live camera & real HUD! Just record opening metrics.
    const P = CBZ.player || {};
    const oa = CBZ.presidentOffice && CBZ.presidentOffice.audit ? CBZ.presidentOffice.audit() : {};
    const seated = !!P._propSeat;
    const prompts = visiblePrompts();
    const hasAddrZone = !!(CBZ.interactions && CBZ.interactions.list && String(JSON.stringify(CBZ.interactions.list())).includes("address-desk"));
    metrics = {
      seatedAtStart: seated ? 1 : 0,
      openingPrompts: prompts.length,
    };
    note = (seated ? "STUCK SEATED" : "STANDING FREE") + " | prompts(" + prompts.length + "): " + (prompts.join(", ") || "none") + " | aide: " + (oa.aide || "none") + (hasAddrZone ? " | desk-address!" : "");
  } else if (shot === "oval-broadcast") {
    // Trigger National Address from the Oval Office desk
    if (CBZ.address && CBZ.address.begin) {
      if (CBZ.address.live && CBZ.address.live()) CBZ.address.end();
      CBZ.address.begin({ set: "desk", force: true });
    }
    await wait(5000); // let "My fellow citizens." finish and options appear
    const oval = rooms().find((r) => r && r.key === "ovaloffice" && r.approach && r.landmarks && r.landmarks.presidentialDesk);
    const crewGrp = CBZ.scene && CBZ.scene.getObjectByName("address-broadcast-crew");
    const crewPeds = (CBZ.cityPeds || []).filter((p) => p && !p.dead && p._addrCrew).length;
    const opts = (CBZ.address && CBZ.address.options && CBZ.address.options()) || [];
    if (oval) {
      const d = oval.landmarks.presidentialDesk, Ap = oval.approach, y = oval.floorY;
      // Wide dramatic angle behind-right of the Resolute desk looking across the room at the cameras/crew
      const ex = d.x + Ap.nx * 1.45 - Ap.tx * 2.15;
      const ez = d.z + Ap.nz * 1.45 - Ap.tz * 2.15;
      const tx = d.x - Ap.nx * 2.35 + Ap.tx * 0.15;
      const tz = d.z - Ap.nz * 2.35 + Ap.tz * 0.15;
      customCam = look(ex, y + 1.85, ez, tx, y + 1.25, tz, 60);
    }
    metrics = {
      broadcastCrew: (crewGrp ? crewGrp.children.length : 0) + crewPeds,
    };
    note = "crew props: " + (crewGrp ? crewGrp.children.length : 0) + " | crew peds: " + crewPeds + " | options: " + opts.map((o) => o.label).slice(0, 3).join(", ");
  } else if (shot === "balcony-speech") {
    if (CBZ.address && CBZ.address.live && CBZ.address.live()) CBZ.address.end();
    if (CBZ.presidentPublic && CBZ.presidentPublic._startNow) {
      CBZ.presidentPublic._startNow("speech");
    }
    await wait(3000);
    const bal = CBZ.presidentPublic && CBZ.presidentPublic.balcony ? CBZ.presidentPublic.balcony() : null;
    const st = CBZ.presidentPublic && CBZ.presidentPublic._state ? CBZ.presidentPublic._state() : null;
    const mems = (st && st.crowd && st.crowd.members) || [];
    let avgDist = 0;
    if (bal && mems.length) {
      for (let i = 0; i < mems.length; i++) avgDist += Math.hypot(mems[i].ped.pos.x - bal.x, mems[i].ped.pos.z - bal.z);
      avgDist /= mems.length;
    }
    if (bal) {
      // Stand beside the President on the balcony looking out & slightly down over the court
      customCam = look(bal.x + 2.6, bal.y + 1.9, bal.z - 0.5, bal.x, 1.3, bal.z + 17.5, 58);
    }
    metrics = {
      balconyCrowdCount: mems.length,
      balconyCrowdDistM: Math.round(avgDist || (st && st.crowd && st.crowd.stage ? st.crowd.stage.d0 : 146)),
    };
    note = "audience bodies: " + mems.length + " | avg dist from balcony: " + metrics.balconyCrowdDistM + " m";
  } else if (shot === "gate-mob-signs") {
    const PP = CBZ.presidentPublic;
    let prots = PP && PP.protests ? PP.protests() : [];
    if (!prots.length && PP && PP._protestNow) {
      PP._protestNow(18);
      await wait(1500);
      prots = PP.protests();
    }
    const m = mansion();
    const pen = CBZ.perimeter && CBZ.perimeter.pen ? CBZ.perimeter.pen("execmansion") : null;
    const gp = (m && m.gate) || (pen && pen.gate);
    const o = (pen && pen.out) || { x: 0, z: 1 };
    const t = (pen && pen.along) || { x: 1, z: 0 };
    if (gp && CBZ.player && CBZ.player.pos) {
      // Walk President out behind the gate bollards facing the mob so crowd rigs promote front rows!
      const px = gp.x + o.x * 3.2, pz = gp.z + o.z * 3.2;
      const py = (CBZ.floorAt ? CBZ.floorAt(px, pz) : 0) + 0.02;
      CBZ.player.pos.set(px, py, pz);
      if (CBZ.playerChar && CBZ.playerChar.group) {
        CBZ.playerChar.group.position.set(px, py, pz);
        CBZ.playerChar.group.rotation.y = Math.atan2(o.x, o.z);
      }
      if (CBZ.cam) { CBZ.cam.yaw = Math.atan2(-o.x, -o.z); CBZ.cam.pitch = 0.06; }
    }
    // Wait 5s so front-row rigs promote with full readable signs AND ambient traffic is tested
    await wait(5000);
    prots = PP && PP.protests ? PP.protests() : [];
    const mobInfo = prots[0] && prots[0].mob && CBZ.mob ? CBZ.mob.get(prots[0].mob) : null;
    const pst = PP && PP._state ? PP._state().prot : {};
    const signs = (mobInfo && mobInfo.slogans) || (pst && pst.slogans) || [];
    if (gp) {
      // Crisp close-up from behind the paved center gate apron framing the PA mic, Riot Captain & controversial signs
      const ex = gp.x + o.x * 1.4 - t.x * 3.8, ez = gp.z + o.z * 1.4 - t.z * 3.8;
      const tx = gp.x + o.x * 12.2 + t.x * 1.2, tz = gp.z + o.z * 12.2 + t.z * 1.2;
      customCam = look(ex, 2.35, ez, tx, 1.55, tz, 54);
    }
    metrics = {
      trafficDeaths: mobInfo ? (mobInfo.dead | 0) : 0,
      hasCommandPost: (pst && pst.captain && pst.micAt) ? 1 : 0,
    };
    note = "signs: " + signs.slice(0, 3).join(" / ") + " | dead: " + metrics.trafficDeaths + " | captain: " + (pst && pst.captain ? "YES" : "NO");
  } else if (shot === "gate-riot-action") {
    const PP = CBZ.presidentPublic;
    if (PP && typeof PP.gateOrder === "function") {
      PP.gateOrder("shield");
      await wait(450);
      PP.gateOrder("gas");
    }
    // Let tear gas canisters arc into the mob and burst into smoke clouds!
    await wait(2400);
    const prots = PP && PP.protests ? PP.protests() : [];
    const mobInfo = prots[0] && prots[0].mob && CBZ.mob ? CBZ.mob.get(prots[0].mob) : null;
    const ma = CBZ.mob && CBZ.mob.audit ? CBZ.mob.audit() : {};
    const m = mansion();
    const pen = CBZ.perimeter && CBZ.perimeter.pen ? CBZ.perimeter.pen("execmansion") : null;
    const gp = (m && m.gate) || (pen && pen.gate);
    const o = (pen && pen.out) || { x: 0, z: 1 };
    const t = (pen && pen.along) || { x: 1, z: 0 };
    if (gp) {
      const ex = gp.x + o.x * 2.5 + t.x * 13.5, ez = gp.z + o.z * 2.5 + t.z * 13.5;
      const tx = gp.x + o.x * 12.5 - t.x * 2.5, tz = gp.z + o.z * 12.5 - t.z * 2.5;
      customCam = look(ex, 4.6, ez, tx, 1.5, tz, 56);
    }
    metrics = {
      riotOfficers: mobInfo ? (mobInfo.police | 0) : 0,
      gasFired: ma.gasFired | 0,
    };
    note = "shield wall officers: " + metrics.riotOfficers + " | tear gas clouds: " + (ma.gas | 0) + " (fired: " + metrics.gasFired + ")";
  } else if (shot === "gate-counter-mob") {
    if (CBZ.address && CBZ.address.rally) {
      CBZ.address.rally("mansion", {});
    }
    await wait(2600);
    const list = (CBZ.mob && CBZ.mob.list && CBZ.mob.list()) || [];
    const sup = list.find((x) => x.side === "supporters");
    const opp = list.find((x) => x.side === "opposition");
    const sep = (sup && opp) ? Math.hypot(sup.centroid.x - opp.centroid.x, sup.centroid.z - opp.centroid.z) : 0;
    const m = mansion();
    const pen = CBZ.perimeter && CBZ.perimeter.pen ? CBZ.perimeter.pen("execmansion") : null;
    const gp = (m && m.gate) || (pen && pen.gate);
    const o = (pen && pen.out) || { x: 0, z: 1 };
    const t = (pen && pen.along) || { x: 1, z: 0 };
    if (gp) {
      // Elevated overview framing both rival crowds facing off across the avenue
      const ex = gp.x - o.x * 4.0 + t.x * 9.0, ez = gp.z - o.z * 4.0 + t.z * 9.0;
      const tx = gp.x + o.x * 16.0 + t.x * 9.0, tz = gp.z + o.z * 16.0 + t.z * 9.0;
      customCam = look(ex, 13.5, ez, tx, 1.4, tz, 64);
    }
    metrics = {
      counterMobSepM: Math.round(sep),
    };
    note = "mobs: " + list.length + " | clash separation: " + Math.round(sep) + " m | sup signs: " + ((sup && sup.slogans) || []).slice(0, 2).join(" / ");
  }

  // Render our custom camera cleanly and hold the canvas for the screenshot
  if (customCam) {
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, customCam);
    CBZ.renderer.render = function () {};
  }

  S.badge.innerHTML =
    `<div style="display:inline-block;padding:5px 10px;border-radius:6px;background:${before ? "#c94c4c" : "#1f8a5b"};font-size:12px;font-weight:900;letter-spacing:.12em">${before ? "BEFORE" : "AFTER"}</div>` +
    `<div style="margin-top:6px;font-size:18px;font-weight:800;max-width:660px">${input.subject.label}</div>` +
    `<div style="margin-top:3px;font-size:12px;color:#d6e3ec;max-width:640px;background:rgba(0,0,0,.48);padding:4px 8px;border-radius:5px">${note}</div>`;

  return { ok: true, metrics };
}

export default {
  id: "president-rework",
  title: "Gang City President Mode: Clean Start, Live Cameras, Controversial Gate Confrontation & Riot Orders",
  description: "Removes opening button clutter & chair trap, adds real TV broadcast crews & close balcony audiences, replaces bland signs with sharp political controversies, adds Front-Gate PA confrontation & Riot Captain orders, and stops ambient traffic from plowing into the mob.",
  beforeLabel: "BEFORE (HEAD)",
  afterLabel: "AFTER (Rework)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 300000,
  metrics: {
    seatedAtStart: { label: "Stuck seated at start (0 = free)", better: "lower" },
    openingPrompts: { label: "Opening HUD button clutter", better: "lower" },
    broadcastCrew: { label: "Oval TV camera crew objects & peds", better: "higher" },
    balconyCrowdCount: { label: "Balcony audience count", better: "higher" },
    balconyCrowdDistM: { label: "Balcony audience distance (m)", better: "lower" },
    trafficDeaths: { label: "Ambient traffic mob deaths", better: "lower" },
    hasCommandPost: { label: "Front-gate PA mic + Riot Captain", better: "higher" },
    riotOfficers: { label: "Riot shield-wall officers", better: "higher" },
    gasFired: { label: "Tear-gas canisters fired", better: "higher" },
    counterMobSepM: { label: "Rival counter-mob spacing (m)", better: "higher" },
  },
  subjects,
  stage: stageAll,
};
