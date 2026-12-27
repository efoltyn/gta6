/* lab kit "carry": a person holding each thing, and the things by themselves.

   things  a comma list of the ids below (a person holding it), worn_<kind> (on him), m_<model> for a thing on its own
   act     stand | walk | run | turn (the bodies really move)
   gap     metres between them; phys, outfit: whose hands
   probe   for each: the handle's middle to the middle of the closed fist (cm), how plumb it hangs (deg), the nearest it
           comes to the body (cm), its triangles */
(function () {
  const MODELS = {
    briefcase: ["briefcase"], hardcase: ["stashcase"], hardopen: ["stashcase", { open: true }], attache: ["stashcase", { metal: 1, W: 0.33, L: 0.45, HB: 0.085, HL: 0.045 }], suitcase: ["suitcase"], suitup: ["suitcase", { up: 1, h: 0.72, hex: 0x8a2f2f }],
    duffel: ["duffel"], duffelup: ["duffel", { up: 1, fill: 1, hex: 0x3a4030 }], duffelflat: ["duffel", { fill: 0.1 }], medbag: ["medbag"], toolbag: ["toolbag"], backpack: ["backpack"], backpackflat: ["backpack", { fill: 0.15, hex: 0x7a2f2f }], backbare: ["backpack", { bare: 1, hex: 0x26292d }],
    cardbox: ["cardbox"], cardopen: ["cardbox", { open: 1, seed: 3 }], cardsmall: ["cardbox", { w: 0.28, d: 0.20, h: 0.16, seed: 4 }], crate: ["crate"], cratebottles: ["crate", { fill: "bottles", seed: 2 }], parcel: ["parcel"], parceloop: ["parcel", { loop: 1, w: 0.26, d: 0.12, h: 0.19 }],
    paperbag: ["paperbag"], boutique: ["paperbag", { brand: 1 }], grocer: ["paperbag", { grocer: 1 }], plasticbag: ["plasticbag"], handbag: ["handbag"], handbagdown: ["handbag", { up: false, hex: 0x23242a }], clipboard: ["clipboard"], notebook: ["notebook"], photo: ["photo"], portrait: ["portrait"],
    beer: ["beer"], wine: ["wine"], whisky: ["whisky"], mug: ["mug"], tray: ["tray"], meal: ["tray", { fill: "meal" }], phone: ["phone"], phoneback: ["phone", { hand: 1 }], bullhorn: ["bullhorn"], fishrod: ["fishrod"], pen: ["pen"],
    gascan: ["gascan"], toolbox: ["toolbox"], coffeecup: ["coffeecup"], waterbottle: ["waterbottle"], moneybag: ["moneybag"], firstaid: ["firstaid"], medkit: ["medkit"],
  };
  /* who holds what: his outfit, the thing's kind and options, how (else as the thing itself says) */
  const C = (o, kind, opts, how, x) => Object.assign({ o, kind, opts, how }, x);
  const HELD = {
    case: C("exec_suit", "stashcase", { metal: 1, W: 0.33, L: 0.45, HB: 0.085, HL: 0.045 }), briefcase: C("exec_navy", "briefcase", null, null, { side: "l" }), jobbag: C("hoodie", "toolbag"), parcel: C("street", "parcel"), parceloop: C("street", "parcel", { loop: 1, w: 0.26, d: 0.12, h: 0.2 }),
    handbag: C("sundress", "handbag", null, null, { s: "f" }), notebook: C("police", "notebook"), photo: C("blouse", "photo", null, null, { s: "f", side: "r" }), portrait: C("blouse", "portrait", null, null, { s: "f" }),
    duffel: C("hoodie", "moneybag"), dufhang: C("hoodie", "duffel", { up: 1 }), dufsling: C("hoodie", "duffel", { bare: 1 }, "sling"), sack: C("puffer", "banksack"), crate: C("farmer", "crate"), carton: C("coveralls", "cardbox"), cardsmall: C("street", "cardbox", { w: 0.28, d: 0.20, h: 0.16, seed: 4 }), cratesh: C("farmer", "crate", { fill: "none", w: 0.4, d: 0.28, h: 0.24, kg: 6 }, "shoulder", { side: "r" }),
    tray: C("waiter", "tray", null, null, { side: "r" }), meal: C("street", "tray", { fill: "meal" }), beer: C("denim_jacket", "beer", null, null, { side: "r" }), wine: C("blouse", "wine", null, null, { s: "f" }), mug: C("coveralls", "mug", null, null, { side: "r" }), coffee: C("exec_navy", "coffeecup", null, null, { side: "r" }), can: C("street", "sodacan", null, null, { side: "r" }),
    suitcase: C("street", "suitcase", null, null, { side: "r" }), suitpull: C("blouse", "suitcase", { h: 0.72, up: 1, hex: 0x8a2f2f }, "pull", { s: "f", side: "r" }), shopping: C("sundress", "paperbag", { brand: 1 }, null, { s: "f", side: "r" }), plastic: C("street", "plasticbag"), grocer: C("street", "paperbag", { grocer: 1 }, null, { s: "f" }), gascan: C("coveralls", "gascan"), toolbox: C("coveralls", "toolbox"),
    backpack: C("street", "backpack"), clipboard: C("exec_navy", "clipboard"), bullhorn: C("denim_jacket", "bullhorn", null, null, { side: "r" }), rod: C("fisherman", "fishrod", null, null, { side: "r" }), card: C("street", "keycard", null, null, { side: "r" }), torch: C("police", "flashlight", null, null, { side: "r" }), medkit: C("ems", "medkit"),
  };
  const SK = [0xd4a07a, 0xe8b996, 0x9a6648, 0xf3d2bd, 0x7a4c34];
  const _v = new THREE.Vector3(), _g = new THREE.Vector3();
  CBZ.lab.kit("carry", {
    about: "a person holding each thing anybody in the game can hold, and the things themselves",
    files: ["src/entities/character.js", "src/entities/gait.js", "src/entities/heritage.js", "src/systems/fphands.js", "src/entities/poses.js", "src/entities/carry.js", "src/entities/footwear.js", "src/entities/headwear.js", "src/entities/eyewear.js",
      "src/entities/dutykit.js", "src/entities/wornkit.js", "src/city/clothes.js", "src/city/outfits.js", "src/city/itemicons.js", "src/city/itemassets.js", "src/city/carryitems.js"],
    symbols: ["human", "animChar", "carry", "cityOutfitCatalog", "cityApplyClothes", "charPoses", "charArmTo", "itemAssetBaked", "wornKit", "fpHands"],
    params: { things: "m_briefcase", act: "stand", gap: 3 },
    duration: 1.2,
    setup: function (W, P) {
      W.rigs = [];
      String(P.things).split(",").forEach(function (id, i) {
        const x = i * (+P.gap || 3);
        if (id.slice(0, 2) === "m_") {
          const M = MODELS[id.slice(2)] || [id.slice(2)]; let o = null, err = null; try { o = CBZ.itemAssetBaked(null, null, null, Object.assign({ kind: M[0] }, M[1])); } catch (e) { err = String(e && e.stack || e); }
          if (!o) { W.rigs.push({ id, obj: new THREE.Group(), err: err || "no model" }); return; } o.position.set(x, 0, 0); if (o.geometry.boundingBox) o.position.y = -o.geometry.boundingBox.min.y; W.scene.add(o); W.rigs.push({ id, obj: o, err });
          return;
        }
        const t = HELD[id] || (id.slice(0, 5) === "worn_" ? { o: { medbag: "ems", satchel: "mailman", handbag: "blouse", airtank: "firefighter" }[id.slice(5)] || "street", s: id === "worn_handbag" ? "f" : "m", worn: id.slice(5) } : null); if (!t) return; const sex = t.s || "m";
        const ch = CBZ.human.build({ build: sex, physique: P.phys || "average", skin: SK[i % SK.length], hair: [0x1a1410, 0x3a2418, 0x0e0c0a, 0x6a4a2a][i % 4], longHair: sex === "f", hairStyle: sex === "f" ? "bob" : "short", age: 32 });
        ch.group.position.set(x, 0, 0); W.scene.add(ch.group); CBZ.human.dress(ch, P.outfit || t.o); CBZ.animChar(ch, 0, 1 / 60);
        let obj = null, err = null, H = null;
        try {
          if (t.worn) CBZ.wornKit.wear(ch, t.worn, t.worn === "handbag" ? 0x5a2f2a : 0x38424e);
          else { obj = CBZ.itemAssetBaked(null, null, null, Object.assign({ kind: t.kind }, t.opts)); const t0 = performance.now(); H = CBZ.carry(ch, obj, { how: P.how || t.how || undefined, side: P.side || t.side || undefined, now: P.now !== 0 }); W.ms = (W.ms || 0) + performance.now() - t0; if (!H) err = "not held"; }
        } catch (e) { err = String(e && e.stack || e); }
        W.rigs.push({ id, ch, obj, H, err });
      });
      const v = P.act === "walk" ? 1.35 : P.act === "run" ? 4.4 : 0; W.speed = v;
      W.every((dt) => { for (const r of W.rigs) if (r.ch) { const s = v * CBZ.carry.slow(r.ch); r.ch.group.position.z += s * dt; CBZ.animChar(r.ch, s, dt); } });
    },
    probe: function (W) {
      const bad = W.rigs.filter((r) => r.err), far = [];
      // how far the handle is from the middle of the closed fist; how far a wrist is bent
      for (const r of W.rigs) if (r.H) { const c = r.ch, a = []; for (const k of ["la", "ra"]) { const A = r.H.on[k]; if (!A) continue; const cap = c.parts[k].userData.cap; if (A.hang) { CBZ.fpHands.contactOf(A.pose, _g); cap.updateWorldMatrix(true, false); _g.x *= cap.userData.side < 0 ? -1 : 1; _g.applyMatrix4(cap.matrixWorld); r.obj.updateWorldMatrix(true, false); _v.fromArray(r.H.live.G).applyMatrix4(r.obj.matrixWorld); a.push("grip " + (_v.distanceTo(_g) * 100).toFixed(1) + "cm"); } else if (A.bend != null) a.push(k + " " + Math.round(A.bend * 57.3)); } far.push(r.id + " " + a.join(" ")); }
      const tris = W.rigs.map((r) => r.obj && r.obj.geometry ? r.id.slice(2) + " " + r.obj.geometry.attributes.position.count / 3 : "").filter(Boolean);
      return { ok: !bad.length, summary: W.rigs.length + " things; " + (far.length ? "solved in " + (W.ms || 0).toFixed(1) + " ms; " + far.join(", ") : "") + (tris.length ? "; triangles " + tris.join(", ") : "") + bad.map((r) => " | " + r.id + ": " + r.err.slice(0, 300)).join("") };
    },
  });
})();
