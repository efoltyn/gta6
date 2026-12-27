/* lab kit "carry": a person holding each thing, and the things by themselves.

   things  a comma list of the ids below, m_<model> for a thing on its own on the ground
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
  CBZ.lab.kit("carry", {
    about: "a person holding each thing anybody in the game can hold, and the things themselves",
    files: ["src/entities/character.js", "src/entities/gait.js", "src/entities/heritage.js", "src/systems/fphands.js", "src/entities/poses.js", "src/entities/footwear.js", "src/entities/headwear.js", "src/entities/eyewear.js",
      "src/entities/dutykit.js", "src/entities/wornkit.js", "src/city/clothes.js", "src/city/outfits.js", "src/city/itemicons.js", "src/city/itemassets.js", "src/city/carryitems.js"],
    symbols: ["human", "animChar", "cityOutfitCatalog", "cityApplyClothes", "charPoses", "charArmTo", "itemAssetBaked", "wornKit", "fpHands"],
    params: { things: "m_briefcase", act: "stand", gap: 3 },
    duration: 1.2,
    setup: function (W, P) {
      W.rigs = [];
      String(P.things).split(",").forEach(function (id, i) {
        const x = i * (+P.gap || 3);
        if (id.slice(0, 2) === "m_") {
          const M = MODELS[id.slice(2)] || [id.slice(2)]; let o = null, err = null; try { o = CBZ.itemAssetBaked(null, null, null, Object.assign({ kind: M[0] }, M[1])); } catch (e) { err = String(e && e.stack || e); }
          if (!o) { W.rigs.push({ id, obj: new THREE.Group(), err: err || "no model" }); return; } o.position.set(x, 0, 0); if (o.geometry.boundingBox) o.position.y = -o.geometry.boundingBox.min.y; W.scene.add(o); W.rigs.push({ id, obj: o, err });
        }
      });
    },
    probe: function (W) {
      const bad = W.rigs.filter((r) => r.err), tris = W.rigs.map((r) => r.obj && r.obj.geometry ? r.id.slice(2) + " " + r.obj.geometry.attributes.position.count / 3 : "").filter(Boolean);
      return { ok: !bad.length, summary: W.rigs.length + " things; triangles " + tris.join(", ") + bad.map((r) => " | " + r.id + ": " + r.err.slice(0, 300)).join("") };
    },
  });
})();
