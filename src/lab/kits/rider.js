/* lab kit "rider": our horses with our people on them, for looking at tack and riders.
   tools/sculpt/riders.mjs opens it and draws through a studio of its own.
   CBZ.__rider(spec) -> a person: { build, skin, hair, outfit | silks } */
CBZ.lab.kit("rider", {
  about: "a sculpted horse in its tack with one of our people up (western, jockey), for pictures of saddles, bridles and riding",
  files: ["src/units/kit/loft.js", "src/units/kit/gait.js", "src/entities/character.js", "src/entities/gait.js", "src/entities/heritage.js", "src/systems/fphands.js", "src/entities/footwear.js", "src/entities/headwear.js", "src/entities/eyewear.js", "src/city/clothes.js", "src/city/outfits.js", "src/entities/people.js",
    "src/city/wildlife/beast_kit.js", "src/city/wildlife/beast_move.js", "src/city/wildlife/animal_mesh.js", "src/city/tack.js", "src/city/wildlife/beast_bodies.js", "src/city/horses.js"],
  symbols: ["human", "animChar", "cityOutfitCatalog", "cityApplyClothes", "people", "horses", "tack"],
  duration: 0.1,
  setup: function (W) {
    CBZ.CONFIG.PEOPLE_SKINNED = true;
    CBZ.__rider = async function (o) {
      o = Object.assign({ build: "m", physique: "average", skin: 0xd4a07a, hair: 0x2b2018 }, o); const ch = CBZ.human.build(o); if (o.silks) CBZ.tack.dressJockey(ch, o.silks); else CBZ.human.dress(ch, o.outfit || "street"); if (o.hat) CBZ.headwear.wear(ch, o.hat, { owner: "outfit" });
      if (CBZ.people) { await CBZ.people.ready(); CBZ.people.attach(ch, o); } ch.riding = { own: true }; return ch;
    };
    W.scene.visible = true;
  },
  probe: function () { return { ok: !!(CBZ.horses && CBZ.tack && CBZ.people), summary: "horses, tack, people loaded" }; },
});
