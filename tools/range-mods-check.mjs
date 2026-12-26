#!/usr/bin/env node
// Pure Node test with the shipped gun models, reticle shaders, scope camera,
// and real fitting API. No WebGL, game boot, network, or DOM.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";

const close = (actual, expected, tag, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) < tolerance,
  tag + " got " + actual + " expected " + expected);
const read = f => readFileSync(new URL("../src/" + f + ".js", import.meta.url), "utf8");
const mods = ["reddot", "reflex", "holo", "prism", "acog", "marksman", "sniper", "thermal", "match"];
const powers = [1, 1, 1, 2, 4, 5, 8, 6, 12];
const patterns = { prism: 1, acog: 2, marksman: 3, sniper: 0, thermal: 0, match: 4 };
const modes = [["city", 1920, 1080], ["archipelago", 390, 844]];

function run([mode, width, height]) {
  const phone = height > width;
  const hooks = {};
  const ctx = vm.createContext({ console, Math, navigator: { maxTouchPoints: +phone } });
  ctx.window = ctx; ctx.self = ctx;
  let cash = 1e6, ads = true;
  ctx.CBZ = { CONFIG: {}, weaponAppearance: {}, game: { state: "playing", mode }, player: {},
    city: { note() {}, spend(price) { if (cash < price) return false; cash -= price; return true; } },
    isADS: () => ads, fpsAimHeld: () => ads, fpsActive: () => true, onUpdate() {},
    onAlways: (priority, fn) => { hooks[priority] = fn; } };
  const apps = ["sidearm", "shotgun", "carbine", "smg", "revolver", "deagle", "ak47", "uzi", "sniper", "lmg", "range"];
  for (const f of ["vendor/three.r187", "systems/fphands", "weapons/weapon-data", "weapons/optics",
    ...apps.map(id => "weapons/appearances/" + id), "systems/sights", "city/gunmods"]) {
    vm.runInContext(read(f), ctx, { filename: f + ".js" });
  }
  const { THREE: T, CBZ: C } = ctx, S = C.sights;
  const mat = {};
  for (const key of ["dark", "black", "bore", "steel", "worn", "tan", "polymer", "brass", "redShell", "skin"]) mat[key] = new T.MeshLambertMaterial();
  const part = (p, g, m, x, y, z, rx, ry, rz) => {
    const o = new T.Mesh(g, m); o.position.set(x || 0, y || 0, z || 0); o.rotation.set(rx || 0, ry || 0, rz || 0); p.add(o); return o;
  };
  const api = { THREE: T, mat, box: (p, x, y, z, ...a) => part(p, new T.BoxGeometry(x, y, z), ...a),
    cyl: (p, r, h, ...a) => part(p, new T.CylinderGeometry(r, r, h, 12), ...a) };
  // Exercise the live off-hand grasp solver and drawing flags without
  // booting unrelated game systems. Fail if its entry points move.
  const fpsSource = read("systems/fpsmode");
  function block(start, end) {
    const i = fpsSource.indexOf(start), j = fpsSource.indexOf(end, i + 1);
    assert.ok(i >= 0 && j > i, start);
    return fpsSource.slice(i, j);
  }
  const refit = vm.runInContext("(function(mat, weaponModels, WEAPONS){" +
    block("  const WRIST_LIM =", "  const weaponModels = new Array(") +
    block("  const FPH = CBZ.fpHands || null;", "  /* EVERY GUN IS BUILT WHEN IT IS FIRST NEEDED") +
    block("  function vmDrawFlags(viewModel)", "  let curSlot =") + "})", ctx);
  const scene = C.scene = new T.Scene();
  const eye = C.camera = new T.PerspectiveCamera(53, width / height, 0.1, 1500);
  eye.position.set(25, 12, -70); eye.rotation.set(0.15, -0.7, 0.04, "YXZ");
  scene.add(eye);
  let rt, shot, draws = 0;
  C.renderer = { domElement: { height }, shadowMap: { autoUpdate: true }, getRenderTarget: () => rt,
    setRenderTarget: target => rt = target,
    render(world, camera) { shot = { world, camera, rt, shadow: this.shadowMap.autoUpdate }; draws++; } };
  C.fpsWeaponCount = () => 1; C.fpsWeaponIndex = () => 0;
  C.fpsWeaponIdOf = () => C.currentWeaponId; C.currentGun = () => C.weaponById(C.currentWeaponId);
  const catalog = C.gunModsCatalog();
  for (const m of catalog) {
    const part = C.gunModsPartModel(m.id);
    assert.ok(part && !new T.Box3().setFromObject(part).isEmpty(), m.id + " needs a physical part");
    for (const bad of ["shank", "fists", "taser", "bazooka", "glauncher", "constructor", "__proto__"]) {
      assert.equal(C.gunModsFits(m.id, bad), false, bad + " must reject " + m.id);
    }
  }
  // City holds the world plane as far as 45 cm away. Three sorts the
  // innermost group before the mesh. Exercise the real sentinel callbacks
  // and make sure the lens is still on-screen when it is drawn.
  const modeSource = read("city/mode");
  const held = vm.runInContext("(function(){" + modeSource.slice(modeSource.indexOf("  const HELD_NEAR ="),
    modeSource.indexOf("  (CBZ.drawBehindCard", modeSource.indexOf("  const HELD_NEAR ="))) +
    "heldLens(); return [heldA, heldZ];})()", ctx);
  const groupOrder = o => {
    for (let p = o.parent; p; p = p.parent) if (p.isGroup) return p.renderOrder;
    return 0;
  };
  let planes = 0;
  function heldLensCheck(fx, tag) {
    const glass = fx.userData.lens || fx.getObjectByName("_dotGlass");
    const queue = [...held, glass].sort((a,b) => groupOrder(a) - groupOrder(b) || a.renderOrder - b.renderOrder);
    for (const near of [0.2, 0.3, 0.45]) {
      eye.near = near; eye.updateProjectionMatrix();
      const original = eye.projectionMatrix.clone();
      for (const item of queue) {
        if (item === glass) {
          const q = glass.getWorldPosition(new T.Vector3()).project(eye);
          assert.ok(q.z > -1 && q.z < 1, tag + " clipped at " + near);
          planes++;
        } else item.onBeforeRender({ clearDepth() {} }, scene, eye);
      }
      assert.ok(eye.projectionMatrix.equals(original), "restore world lens");
    }
    eye.near = 0.1; eye.updateProjectionMatrix();
  }
  let guns = 0, fits = 0, glasses = 0, maxOff = 0, maxZoomError = 0, minRadius = Infinity, maxRadius = 0;
  for (const w of C.FPS_WEAPONS) {
    const id = C.currentWeaponId = w.id;
    if (!C.gunModsFits("reddot", id)) continue;
    guns++;
    const vmG = new T.Group(), gun = new T.Group();
    eye.add(vmG); vmG.add(gun);
    const model = C.weaponAppearance[w.appearanceFactory || w.key](api);
    model.scale.setScalar(1.28); gun.add(model);
    C.fpsWeaponModels = [model]; C.fpsCarriedModels = [];
    refit(mat, C.fpsWeaponModels, [w]);
    C.fpsRefitHands(model);
    const { anchors: A, grips, muzzle } = model.userData;
    const mz = muzzle.clone(), support = A.support?.pos.clone(), grip = grips?.support?.clone();
    const base = model.getObjectByName("_baseOptic");
    const originalHold = grips?.hold;
    const mag = model.getObjectByName("part_mag"), magGeo = mag?.geometry;
    const factory = C.weaponOptic(id);
    close(C.gunModsStats(id).zoom, factory.mag, id + " stock");
    for (const m of catalog) {
      const tag = id + "/" + m.id;
      const ok = C.gunModsFits(m.id, id);
      assert.equal(C.gunModsSet(id, m.slot, m.id), ok, tag + " fit");
      if (!ok) continue;
      fits++;
      const code = C.gunModsCode(id);
      assert.ok(code > 0 && code <= 0xffff, tag);
      assert.deepEqual(C.gunModsFromCode(id, code), C.gunModsEquipped(id), tag + " wire");
      const stats = C.gunModsStats(id);
      close(C.gunModsRecoilMul(id), stats.recoilMul, tag);
      close(C.gunModsSpreadMul(id), stats.spreadMul, tag);
      ads = false; close(C.gunModsSpreadMul(id), stats.hipSpreadMul, tag); ads = true;
      if (m.id === "choke") {
        assert.equal(id, "shotgun");
        close(C.gunModsSpreadMul(id), 0.74, "choke spread");
      }
      if (m.id === "laser") assert.ok(stats.hipSpreadMul < stats.spreadMul);
      if (m.id === "angled") assert.ok(stats.adsSec < factory.ads);
      if (m.id === "drummag") assert.ok(stats.adsSec > factory.ads);
      if (m.slot === "mag") {
        assert.ok(mag && mag.geometry !== magGeo, tag + " physical swap");
        assert.equal(C.gunModsMag(id, w.mag), Math.round(stats.magMul * w.mag), tag);
      } else {
        const mesh = model.getObjectByName("fitted-" + m.id);
        assert.ok(mesh, tag + " fitted mesh");
        if (m.id === "grip" || m.id === "angled") {
          const hold = m.id === "grip" ? "vgrip" : "guard";
          assert.equal(grips.hold.kind, hold, tag + " support shape");
          const hand = model.userData.fpSupport;
          assert.ok(hand?.parent && hand.userData.graspSpec?.kind === hold, tag + " real hand");
          close(hand.userData.graspSpec.at.z, A.support.pos.z, tag + " off-hand Z");
        }
        if (m.slot === "muzzle") {
          const tip = new T.Box3().setFromObject(mesh).min.z;
          close(muzzle.z, tip, tag + " device tip", 0.003 * A.k);
          close(muzzle.z, A.muzzle.pos.z, tag + " muzzle anchor");
          assert.equal(C.gunModsSuppressed(id), m.id === "suppressor");
        }
      }
      const r = S.resolve(model, w);
      close(r.adsSec, stats.adsSec, tag + " raise time");
      if (m.slot === "scope") {
        glasses++;
        const power = powers[mods.indexOf(m.id)];
        assert.ok(r.lens && r.from === "anchors", tag + " missing optic anchors");
        if (base) assert.equal(base.visible, false, tag + " stock optic hidden");
        close(r.mag, power, tag + " zoom");
        close(C.gunAnchors.activeSight(model).optic.mag, power, tag + " 3D zoom");
        close(stats.zoom, power, tag + " shop zoom");
        const fx = S.fpReady(model, w);
        for (const hit of [false, true]) {
          const t = +hit;
          assert.equal(S.fpApply(vmG, model, w, { aim: true, dt: 1, recoil: 0.16*t, recoilSide: -0.05*t,
            bobX: 0.012*t, bobY: 0.018*t, punch: 0.01*t }), 1);
          scene.updateMatrixWorld(true);
          hooks[51.5](1/60);
          const axis = fx.getWorldDirection(new T.Vector3()).negate();
          const view = eye.getWorldDirection(new T.Vector3());
          const delta = axis.distanceTo(view);
          close(delta, 0, tag + " sight vs shot", 1e-6);
          maxOff = Math.max(maxOff, delta);
          if (!hit) {
            const ray = new T.Raycaster(eye.position, view);
            // The magnified lens replaces the world behind it, whereas
            // a reflex sight must be clear all the way past the muzzle.
            if (power > 1) ray.far = (r.relief - 0.0016) * model.scale.x;
            const obstacle = ray.intersectObject(model, true).find(({object}) => {
              for (let p = object; p; p = p.parent) if (!p.visible) return false;
              return object.material.opacity >= 0.99 && !object.material.isShaderMaterial;
            });
            assert.ok(!obstacle, tag + " optical axis obstructed by " + obstacle?.object.geometry.type);
            heldLensCheck(fx, tag);
            assert.equal(fx.renderOrder, 0);
            for (const child of fx.children) assert.ok(!child.frustumCulled && child.renderOrder > 1000);
            model.getObjectByName("_gmods").traverse(o => {
              if (o.isGroup) assert.equal(o.renderOrder, 0, tag + " held lens group");
              if (o.material) assert.ok(!o.frustumCulled && o.material.transparent && o.renderOrder === 1000, tag + " queue");
            });
            const center = model.localToWorld(r.lens.pos.clone()).project(eye);
            close(Math.hypot(center.x, center.y), 0, tag + " center");
            assert.ok(center.z > -1 && center.z < 1, tag + " ocular clipped");
          }
          for (const child of fx.children) child.onBeforeRender(C.renderer, scene, eye);
          shot = null; hooks[58]();
          if (power === 1) {
            assert.equal(shot, null, tag + " should not render another camera");
            continue;
          }
          const { camera, rt: target, shadow } = shot;
          const u = fx.userData.lens.material.uniforms;
          const mag = u.uTan.value / Math.tan(camera.fov * Math.PI / 360);
          maxZoomError = Math.max(maxZoomError, Math.abs(mag - power));
          close(mag, power, tag + " actual projection");
          close(camera.position.distanceTo(eye.position), 0, tag + " origin");
          close(camera.getWorldDirection(new T.Vector3()).distanceTo(view), 0, tag + " target axis");
          close(u.uPattern.value, patterns[m.id], tag + " reticle");
          const radius = u.uR.value / (u.uCam.value.z * u.uPix.value);
          minRadius = Math.min(minRadius, radius); maxRadius = Math.max(maxRadius, radius);
          assert.equal(shadow, false); assert.equal(target.width, phone ? 320 : 512);
          assert.ok(vmG.visible && C.renderer.shadowMap.autoUpdate && !rt, "restore render state");
          close(C.fpsScopeMilPlan().milPx, 0.001 * power / u.uPix.value, tag + " mil calibration");
        }
      }
      assert.ok(C.gunModsSet(id, m.slot, null));
      assert.equal(C.gunModsCode(id), 0);
      assert.equal(model.getObjectByName("_gmods"), undefined);
      assert.equal(mag?.geometry, magGeo);
      if (base) assert.ok(base.visible);
      close(mz.distanceTo(muzzle), 0, tag + " restore muzzle");
      if (support) close(support.distanceTo(A.support.pos), 0, tag + " restore support");
      if (grip) close(grip.distanceTo(grips.support), 0, tag + " restore hand");
      assert.equal(grips?.hold, originalHold);
      close(S.resolve(model, w).mag, factory.mag, tag + " restore power");
    }
    eye.remove(vmG);
  }
  C.fpsWeaponModels = []; C.currentWeaponId = "ranger";
  assert.equal(C.gunModsSet("ranger", "scope", "brake"), false);
  for (const mid of ["marksman", "suppressor", "extmag", "angled", "match"]) assert.ok(C.gunModsBuy(mid));
  assert.deepEqual([...C.gunModsBench.parts()], ["marksman"]);
  const code = C.gunModsCode("ranger");
  assert.deepEqual(C.gunModsFromCode("ranger", code), C.gunModsEquipped("ranger"));
  assert.equal(C.gunModsFromCode("kestrel", code).scope, null);
  for (const bad of [-1, 0xffff, null, 0x10000, "123", Infinity, 1.5]) {
    assert.ok(Object.values(C.gunModsFromCode("ranger", bad)).every(v => !v));
  }
  const replica = C.weaponAppearance.ranger(api);
  const old = replica.userData.muzzle.clone();
  for (let i = 0; i < 4; i++) C.gunModsDressWith(replica, "ranger", C.gunModsFromCode("ranger", code));
  close(old.z - replica.userData.muzzle.z, replica.userData.anchors.k * 0.13, "no muzzle accumulation");
  C.gunModsDressWith(replica, "ranger", {});
  close(old.distanceTo(replica.userData.muzzle), 0, "remote restore");
  assert.ok(replica.getObjectByName("_baseOptic").visible);
  assert.ok(C.gunModsBench.on("scope")); assert.equal(C.gunModsScopeOf("ranger").id, "marksman");
  cash = 0; assert.equal(C.gunModsBuy("thermal"), false);
  assert.equal(C.gunModsScopeOf("ranger").id, "marksman");
  assert.equal(guns, 13);
  if (process.env.OPTICS_OUT && !phone) {
    const meshes = S.fpKinds();
    for (const [i, name] of ["scope", "shade", "dot"].entries()) {
      writeFileSync(process.env.OPTICS_OUT + "/" + name + ".frag", "#version 100\nprecision highp float;\n" + meshes[i].material.fragmentShader);
    }
  }
  return { mode, width, height, guns, fits, glasses, planes, draws, maxOff, maxZoomError, minRadius, maxRadius };
}
console.log(JSON.stringify(modes.map(run), null, 2));
