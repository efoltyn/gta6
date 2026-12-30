/* ============================================================
   systems/taserfx.js — one visual language for every taser hit.

   A conducted-energy weapon launches TWO probes on thin wires; it does not
   eject brass or paint a bullet tracer. This small pooled renderer owns those
   wires, their contact darts, the blue-white electrical arc around the struck
   body, and the short NPC/player taser-pose signal. Player FPS fire and prison
   guard capture both call the same API.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.scene) return;

  const SHOTS = 4;
  const WIRE_POINTS = 9;
  const ARC_POINTS = 7;
  const ARC_COUNT = 3;
  const DEFAULT_LIFE = 0.72;
  const UP = new THREE.Vector3(0, 1, 0);
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpD = new THREE.Vector3();
  const side = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const dartQ = new THREE.Quaternion();
  let cursor = 0;

  function glowTexture() {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const x = c.getContext("2d");
    const g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.18, "rgba(170,235,255,.98)");
    g.addColorStop(0.52, "rgba(55,170,255,.48)");
    g.addColorStop(1, "rgba(20,90,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);   // (r128: no colorSpace; the glow is authored for the linear read)
  }

  const glowTex = glowTexture();
  /* THE PROBE, at its real size: an X26/X2 cartridge fires a 9 mm barbed
     steel dart on a ~24 mm moulded body (the wire leaves its tail). Turned
     about +Y with the barb's point at +Y, the way update() aims it down its
     own flight line; the mesh sits on the wire's end, so the barb stands in
     whatever it struck and the body trails on the wire. (It was a 12 cm cone,
     4-5x life.) */
  const turned = (pts, n) => {
    const gg = new THREE.LatheGeometry(pts.map((q) => new THREE.Vector2(q[0], q[1])), n);
    gg.computeVertexNormals();
    return gg;
  };
  const dartBodyGeo = turned([[0, -0.024], [0.0034, -0.024], [0.0038, -0.021], [0.0038, -0.005], [0.0030, -0.002], [0.0012, 0], [0, 0]], 10);
  const dartBarbGeo = turned([[0, -0.001], [0.0009, -0.001], [0.0009, 0.006], [0.0017, 0.0072], [0.0009, 0.0084], [0, 0.0115]], 8);
  const dartMat = new THREE.MeshLambertMaterial({ color: 0x2a2f33, emissive: 0x071018, emissiveIntensity: 0.35 });
  const barbMat = new THREE.MeshPhongMaterial({ color: 0xaab2b8, shininess: 70, specular: 0x9aa4ac });
  function makeDart() {
    const d = new THREE.Group();
    d.add(new THREE.Mesh(dartBodyGeo, dartMat));
    d.add(new THREE.Mesh(dartBarbGeo, barbMat));
    return d;
  }

  function line(points, color, opacity, additive) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(points * 3), 3));
    const material = new THREE.LineBasicMaterial({
      color, transparent: true, opacity, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      // Electrical arcs wrap a visible body and must not disappear into its
      // own bright uniform; physical wires retain normal depth occlusion.
      depthTest: !additive,
    });
    const out = new THREE.Line(geo, material);
    out.frustumCulled = false;
    out.visible = false;
    CBZ.scene.add(out);
    return out;
  }

  function makeRecord() {
    const wires = [line(WIRE_POINTS, 0xdce7eb, 0.86, false), line(WIRE_POINTS, 0xc9d8de, 0.82, false)];
    const darts = [makeDart(), makeDart()];
    for (const dart of darts) { dart.visible = false; dart.frustumCulled = false; CBZ.scene.add(dart); }
    const arcs = [];
    for (let i = 0; i < ARC_COUNT; i++) arcs.push(line(ARC_POINTS, i % 2 ? 0x73d7ff : 0xe4f8ff, 0.95, true));
    const glows = [0, 1].map(() => {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0x8ddfff, transparent: true, opacity: 0,
        depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      glow.visible = false; glow.frustumCulled = false; CBZ.scene.add(glow);
      return glow;
    });
    const light = new THREE.PointLight(0x77d9ff, 0, 5.5, 2);
    light.visible = false; CBZ.scene.add(light);
    return {
      wires, darts, arcs, glows, light,
      source: new THREE.Vector3(), worldA: new THREE.Vector3(), worldB: new THREE.Vector3(),
      localA: new THREE.Vector3(), localB: new THREE.Vector3(), targetGroup: null, body: null, actor: null,
      life: 0, max: DEFAULT_LIFE, age: 0, phase: 0,
    };
  }

  const pool = Array.from({ length: SHOTS }, makeRecord);

  function targetGroup(target) {
    if (!target) return null;
    if (target.isObject3D) return target;
    if (target.group && target.group.isObject3D) return target.group;
    if (target.char && target.char.group && target.char.group.isObject3D) return target.char.group;
    return null;
  }

  function targetChar(target) {
    if (!target) return null;
    if (target.parts && target.group) return target;
    if (target.char && target.char.parts) return target.char;
    if (target.isPlayer || target === CBZ.player) return CBZ.playerChar || null;
    return null;
  }

  function hit(target, duration) {
    const ch = targetChar(target);
    if (ch) {
      ch.taserT = Math.max(ch.taserT || 0, duration || DEFAULT_LIFE);
      ch.taserDur = Math.max(ch.taserDur || 0, duration || DEFAULT_LIFE);
    }
    if (target && !target.isObject3D) target.taserT = Math.max(target.taserT || 0, duration || DEFAULT_LIFE);
  }

  // (the darts are in his chest, not in the air where his chest was: they go down with him)
  function pointOnTarget(rec, local, out) {
    if (!rec.targetGroup) return out.copy(local);
    const on = rec.body || rec.targetGroup;
    on.updateWorldMatrix(true, false);
    return on.localToWorld(out.copy(local));
  }

  function writeWire(rec, wireIndex, end) {
    const attr = rec.wires[wireIndex].geometry.attributes.position;
    dir.copy(end).sub(rec.source);
    const distance = Math.max(0.001, dir.length());
    dir.multiplyScalar(1 / distance);
    side.crossVectors(dir, UP);
    if (side.lengthSq() < 0.0001) side.set(1, 0, 0); else side.normalize();
    const separation = wireIndex ? 0.020 : -0.020;
    const sag = Math.min(0.52, 0.07 + distance * 0.027);
    for (let i = 0; i < WIRE_POINTS; i++) {
      const t = i / (WIRE_POINTS - 1);
      tmpC.copy(rec.source).lerp(end, t)
        .addScaledVector(side, separation * Math.sin(Math.PI * t));
      tmpC.y -= Math.sin(Math.PI * t) * sag;
      attr.setXYZ(i, tmpC.x, tmpC.y, tmpC.z);
    }
    attr.needsUpdate = true;
  }

  /* THE SPARK. What there is to see is small: it jumps between the two darts,
     and off each of them a hand's breadth over his shirt. (It was five bolts as
     tall as he is, standing in the air where he had been.) */
  function writeArc(rec, arc, index) {
    const seed = Math.floor(rec.age * 34) * 7.13 + index * 13.7 + rec.phase, r = (k) => Math.sin(seed * k);
    tmpC.copy(index === 1 ? rec.worldB : rec.worldA);
    if (index === 0) tmpD.copy(rec.worldB);
    else tmpD.copy(tmpC).add(tmpB.set(r(1.7) * 0.10, r(2.9) * 0.13, r(4.1) * 0.10));
    const attr = arc.geometry.attributes.position, amp = tmpC.distanceTo(tmpD) * 0.16;
    for (let i = 0; i < ARC_POINTS; i++) {
      const t = i / (ARC_POINTS - 1), e = Math.sin(Math.PI * t) * amp;
      tmpA.copy(tmpC).lerp(tmpD, t);
      attr.setXYZ(i, tmpA.x + Math.sin(seed * 3.1 + i * 7.1) * e, tmpA.y + Math.sin(seed * 1.73 + i * 5.3) * e, tmpA.z + Math.cos(seed * 2.3 + i * 6.7) * e);
    }
    attr.needsUpdate = true;
    return r(5.9) > (index ? 0.1 : -0.35);
  }

  function updateRecord(rec, dt) {
    if (rec.life <= 0) return;
    rec.age += dt;
    rec.life = Math.max(0, rec.life - dt);
    const fade = Math.min(1, rec.life / Math.min(0.20, rec.max));
    // the wires come out of the thing in his hand, wherever he holds it now
    const gun = rec.actor && rec.actor._weaponProp;
    if (gun && gun.visible && gun.userData.weaponId === "taser" && gun.userData.muzzle) { gun.updateWorldMatrix(true, false); gun.localToWorld(rec.source.copy(gun.userData.muzzle)); }
    pointOnTarget(rec, rec.localA, rec.worldA);
    pointOnTarget(rec, rec.localB, rec.worldB);
    // THE PROBES FLY: the darts travel out along the wire before they land;
    // only on landing does the target lock up (a miss never locks anything)
    const flyK = rec.fly > 0 ? Math.min(1, rec.age / rec.fly) : 1;
    if (flyK < 1) {
      rec.worldA.lerpVectors(rec.source, rec.worldA, flyK);
      rec.worldB.lerpVectors(rec.source, rec.worldB, flyK);
    } else if (rec.pending) {
      hit(rec.pending, Math.max(0.18, rec.life));
      rec.pending = null;
    }
    const landed = flyK >= 1;
    writeWire(rec, 0, rec.worldA);
    writeWire(rec, 1, rec.worldB);

    for (let i = 0; i < 2; i++) {
      const wire = rec.wires[i];
      wire.visible = rec.life > 0;
      wire.material.opacity = fade * (i ? 0.74 : 0.86);
      const end = i ? rec.worldB : rec.worldA;
      const dart = rec.darts[i];
      dart.visible = rec.life > 0;
      dart.position.copy(end);
      dir.copy(end).sub(rec.source).normalize();
      dart.quaternion.copy(dartQ.setFromUnitVectors(UP, dir));
    }

    const pulse = 0.76 + 0.24 * Math.sin(rec.age * 88 + rec.phase);
    tmpA.copy(rec.worldA).add(rec.worldB).multiplyScalar(0.5);
    for (let i = 0; i < rec.glows.length; i++) {
      const glow = rec.glows[i];
      glow.visible = rec.life > 0 && landed && !!rec.targetGroup;
      glow.position.copy(i ? rec.worldB : rec.worldA);
      const spark = Math.sin(Math.floor(rec.age * 34) * (i ? 9.1 : 7.7) + rec.phase) > -0.2 ? 1 : 0.25;
      glow.scale.setScalar(0.07 + pulse * 0.05);
      glow.material.opacity = fade * spark * (0.42 + pulse * 0.34);
    }
    rec.light.visible = rec.life > 0 && landed && !!rec.targetGroup;
    rec.light.position.copy(tmpA);
    rec.light.intensity = fade * (0.10 + pulse * 0.32);

    for (let i = 0; i < rec.arcs.length; i++) {
      const arc = rec.arcs[i];
      arc.visible = !!rec.targetGroup && rec.life > 0 && landed && writeArc(rec, arc, i);
      if (!arc.visible) continue;
      arc.material.opacity = fade * (0.58 + 0.42 * Math.abs(Math.sin(rec.age * 76 + rec.phase + i * 1.9)));
    }

    if (rec.life <= 0) {
      for (const o of [...rec.wires, ...rec.darts, ...rec.arcs]) o.visible = false;
      for (const glow of rec.glows) glow.visible = false;
      rec.light.visible = false; rec.targetGroup = rec.body = rec.actor = null; rec.pending = null;
    }
  }

  function fire(from, to, opts) {
    opts = opts || {};
    if (!from || !to) return null;
    const rec = pool[cursor++ % pool.length];
    rec.source.copy(from);
    rec.max = Math.max(0.18, opts.duration || DEFAULT_LIFE);
    rec.life = rec.max;
    rec.age = 0;
    rec.phase = (cursor * 2.399963229728653) % (Math.PI * 2);
    rec.fly = opts.fly > 0 ? Math.min(0.4, opts.fly) : 0;
    rec.pending = null;
    if (rec.fly > 0) rec.life = rec.max = rec.max + rec.fly;
    rec.targetGroup = targetGroup(opts.target);
    rec.actor = opts.actor || null;
    if (rec.targetGroup) {
      const ch = targetChar(opts.target), on = rec.body = ch && ch.body || null;
      const G = on || rec.targetGroup;
      G.updateWorldMatrix(true, false);
      // the top one goes where he aimed, the other falls off eight degrees: a hand lower down
      dir.copy(to).sub(from).normalize(); side.crossVectors(dir, UP); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); else side.normalize();
      rec.localA.copy(to).addScaledVector(side, -0.045); rec.localA.y += 0.09;
      rec.localB.copy(to).addScaledVector(side, 0.06); rec.localB.y -= 0.12;
      G.worldToLocal(rec.localA); G.worldToLocal(rec.localB);
      if (ch && ch.torsoShape && CBZ.charArmTo && CBZ.charArmTo.bodyVolume) {      // (on his shirt, whichever side of him it came from)
        const V = CBZ.charArmTo.bodyVolume(ch); if (V) for (const q of [rec.localA, rec.localB]) q.z = q.z < 0 ? Math.min(q.z, V.zb * 0.92) : Math.max(q.z, V.zf * 0.86);
      }
    } else {
      dir.copy(to).sub(from).normalize();
      side.crossVectors(dir, UP);
      if (side.lengthSq() < 0.0001) side.set(1, 0, 0); else side.normalize();
      rec.localA.copy(to).addScaledVector(side, -0.055);
      rec.localB.copy(to).addScaledVector(side, 0.055);
    }
    if (opts.target) { if (rec.fly > 0) rec.pending = opts.target; else hit(opts.target, rec.max); }
    updateRecord(rec, 0);
    return rec;
  }

  // Guards in Prison Escape use a contact capture escalation rather than the
  // FPS gun path. Draw the SAME taser in the real actor hand for that beat,
  // launch the same probes, then restore the guard's prior loadout.
  const drawn = [];
  function restoreField(actor, key, value) {
    if (value === undefined) delete actor[key]; else actor[key] = value;
  }
  /* AIM, THEN POSE — and the POSE is the half that has to work for a screw.
     CBZ.actorAimAt reads `actor.pos`, which is the shape a city ped carries;
     a prison guard is `{ group, char, … }` with no `.pos` at all, so that call
     has been throwing into the swallow below since the day it was written and
     setReadyPose never ran on a guard. The taser still APPEARED in his fist
     (syncActorWeapon only needs a socket) and it still looked presented — but
     only because entities/guards.js was holding that same arm out in front of
     him for the flashlight. Take the torch away and the truth showed up in the
     storyboard: a guard tasing a man at arm's length with the weapon hanging
     at his hip. CBZ.actorReadyPose is the same setReadyPose with no `.pos`
     read in it, and the guard's yaw is already owned by his own hunt turn. */
  function presentTaser(actor, dt, aimPos) {
    try { if (CBZ.actorAimAt) CBZ.actorAimAt(actor, { pos: aimPos || actor._taseAim || CBZ.player.pos }, dt); } catch (_) {}
    try { if (CBZ.actorReadyPose) CBZ.actorReadyPose(actor); } catch (_) {}
    const d = drawn.find((q) => q.actor === actor); if (d && actor._gd) d.asks = actor._gd.asks;
  }
  /* THE TASER COMES OFF ITS OWN HOLSTER AND GOES BACK INTO IT (actorweapons.js
     gunDraw), and only then is a pistol anybody's business. It used to be in his
     fist one frame and a pistol the next. Returns the seconds until it is up. */
  function drawOn(actor, secs) {
    secs = Math.max(0.95, secs || 0);
    const GD = CBZ.gunDiscipline, D = CBZ.gunDraw;
    let draw = drawn.find((d) => d.actor === actor), wait = 0;
    if (!draw) {
      draw = {
        actor, t: secs, at: 0, back: null, shot: null, need: null,
        prev: {
          weapon: actor.weapon, armed: actor.armed, holstered: actor._holstered,
          lowered: actor._gunLowered, hidden: actor._gunHidden, out: !!(GD && GD.drawn(actor)),
        },
      };
      drawn.push(draw);
      actor.weapon = "Taser"; actor.armed = true; actor._holstered = false; actor._gunLowered = false; actor._gunHidden = false; actor._taserHand = true;
      if (GD && CBZ.game && CBZ.game.mode === "city") GD.trigger(actor, "fired", 3);
      const prop = CBZ.syncActorWeapon ? CBZ.syncActorWeapon(actor) : null;
      if (prop && D && D.keepHang && !draw.prev.out) D.keepHang(actor, prop);
      if (prop && D && D.has(actor, prop)) wait = D.S.reach + D.S.up;
      if (wait) prop.visible = false; else draw.at = 9;
    } else { draw.t = Math.max(draw.t, secs); draw.back = null; wait = Math.max(0, draw.at < 9 && D ? D.S.reach + D.S.up - draw.at : 0); }
    draw.t = Math.max(draw.t, secs + wait);
    return wait;
  }
  /* opts.hit (default true): the probes land in the body and it locks.
     false: they fly past him (wide of the shoulder, into the floor behind)
     and nothing on him moves. opts.fly: seconds the darts are in the air. */
  function shoot(actor, ch, tpos, opts) {
    opts = opts || {};
    const hitIt = opts.hit !== false, ride = hitIt ? opts.ride || 0.82 : 0.82;
    const wait = opts.now ? 0 : drawOn(actor, ride + (opts.fly || 0));
    actor._taseAim = tpos;
    if (wait > 0) { const d = drawn.find((q) => q.actor === actor); d.shot = () => shoot(actor, ch, tpos, Object.assign({}, opts, { now: true })); return wait; }
    presentTaser(actor, 1, tpos);
    const from = CBZ.actorMuzzle ? CBZ.actorMuzzle(actor, tmpA) : tmpA.set(actor.group.position.x, actor.group.position.y + 1.35, actor.group.position.z);
    ch.group.updateWorldMatrix(true, false);
    // the side of him the shot comes from: his chest, or his back
    const to = ch.group.localToWorld(tmpB.set(0, 1.18, 0));
    dir.copy(from).sub(to).setY(0).normalize(); to.addScaledVector(dir, 0.12);
    if (!hitIt) {
      // past him: over the shoulder on a random side, and on into the floor
      dir.copy(to).sub(from); const dl = dir.length() || 1; dir.multiplyScalar(1 / dl);
      side.crossVectors(dir, UP); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); else side.normalize();
      to.addScaledVector(side, (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.3)).addScaledVector(dir, 1.2);
      to.y = Math.max((ch.group.position.y || 0) + 0.05, to.y - 0.9);
    }
    fire(from, to, { target: hitIt ? ch : null, duration: ride, fly: opts.fly || 0, actor: actor });
    if (opts.fired) opts.fired();
    return 0;
  }
  function actorTasePlayer(actor, opts) {
    if (!actor || !CBZ.player || !CBZ.playerChar || !CBZ.playerChar.group) return false;
    return shoot(actor, CBZ.playerChar, CBZ.player.pos, opts);
  }
  // a screw on an inmate (systems/brain_prison.js): the same probes, his body
  function actorTaseActor(actor, target, opts) {
    const ch = target && (target.char || target.ch);
    if (!actor || !actor.group || !ch || !ch.group) return false;
    return shoot(actor, ch, target.group ? target.group.position : ch.group.position, opts);
  }

  function updateDrawn(dt) {
    const D = CBZ.gunDraw;
    for (let i = drawn.length - 1; i >= 0; i--) {
      const d = drawn[i], a = d.actor; d.t -= dt; d.at += dt;
      // (his hands are needed: he is kneeling down to cuff him, or off his feet himself)
      const oc = a && a.char, can = a && !a.dead && !(a.ko > 0) && !(oc && oc.fall && oc.fall.on), prop = a && a._weaponProp;
      const aim = () => { if (CBZ.actorReadyPose) CBZ.actorReadyPose(a); };
      // A GUN IS CALLED FOR while the taser is out (the man has pulled one, somebody fires): it goes back at once, and
      // the pistol comes off the other hip. One hand, one gun: he does not grow a pistol where the taser was
      // (what the taser itself has asked of the gun hand is not one: presentTaser)
      const r = a && a._gd;
      if (r && !d.need && d.asks != null && r.asks > d.asks) { d.need = { why: r.trigWhy, lv: Math.max(2, r.trigLv) }; d.t = Math.min(d.t, d.shot ? 0.5 : 0); }
      if (can && prop && prop.userData.weaponId === "taser") {
        if (d.back == null && d.t > 0 && !a._arresting) {
          if (d.at < 9 && D) {
            presentTaser(a, dt);
            if (D.fromHip(a, prop, d.at, aim)) continue;
            d.at = 9;
          }
          prop.visible = true; presentTaser(a, dt);
          if (d.shot) { const f = d.shot; d.shot = null; f(); }
          continue;
        }
        // back where it came from
        if (D && !d.shot) { d.back = (d.back || 0) + dt; if (D.toHip(a, prop, d.back, aim)) continue; }
      }
      const p = d.prev;
      if (a) {
        restoreField(a, "weapon", p.weapon);
        restoreField(a, "armed", p.armed);
        restoreField(a, "_holstered", p.holstered);
        restoreField(a, "_gunLowered", p.lowered);
        restoreField(a, "_gunHidden", p.hidden);
        a._taserHand = false; if (D && D.giveHang) D.giveHang(a, true);
        // empty hands: a pistol comes out for a reason of its own, off the other hip (it was simply there)
        const GD = CBZ.gunDiscipline;
        if (GD && CBZ.game && CBZ.game.mode === "city") { GD.stand(a); if (prop) prop.visible = false; if (d.need && can) { a.armed = true; a._holstered = false; GD.trigger(a, d.need.why, d.need.lv); } else if (p.out && p.armed) GD.trigger(a, "order", 2); }
        else try { if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(a); } catch (_) {}
        a._taseAim = null;
      }
      drawn.splice(i, 1);
    }
  }

  if (CBZ.onAlways) CBZ.onAlways(53, function (dt) {
    for (const rec of pool) updateRecord(rec, dt);
    updateDrawn(dt);
  });

  CBZ.taserFx = { fire, hit, actorTasePlayer, actorTaseActor };
  CBZ.taserFxAudit = function () {
    let active = 0, wires = 0, arcs = 0, darts = 0;
    for (const rec of pool) {
      if (rec.life <= 0) continue;
      active++;
      wires += rec.wires.filter((o) => o.visible).length;
      arcs += rec.arcs.filter((o) => o.visible).length;
      darts += rec.darts.filter((o) => o.visible).length;
    }
    return { active, wires, arcs, darts, drawnActors: drawn.length };
  };
})();
