"use strict";
/* src/battle/voices.js — NPC War: THE MACHINES ARE HEARD BEFORE THEY ARE SEEN.

   Nothing with an engine made a sound on this field. The loudest six within
   earshot have a voice each, off noise and a few loops worked out once:

     diesel    strokes, deeper the bigger; louder and quicker when it is pulling
     turbine   the Abrams: a whine over a roar
     tracks    the shoes going down one after another, by how fast it moves
     rotor     the blades slapping, the air's own beat; higher as it comes at you
     jet       the roar, mostly behind it, and long after it

   Each comes from its own side, duller by the distance, and shifts as it closes
   and goes. shell() is the round that is on its way down to where you stand. */
CBZ.npcwar.onBoot(function () {
  const M = CBZ.npcwar.machines,
    N = 6,
    V = [];
  let C = null,
    B = null,
    bus = null,
    pickT = 0;
  // rate: revolutions of the loop, vol at arm's length, ref: metres at which it has halved
  const KIND = {
    diesel: { vol: 0.5, ref: 22 },
    truck: { vol: 0.34, ref: 16 },
    turbine: { vol: 0.5, ref: 24 },
    rotor: { vol: 0.95, ref: 60 },
    jet: { vol: 1.1, ref: 130 },
    prop: { vol: 0.5, ref: 70 },
  };
  function ctx() {
    const c = CBZ.getAudioCtx && CBZ.getAudioCtx();
    return c && c.state === "running" ? c : null;
  }
  function ready() {
    const c = ctx();
    if (!c) return false;
    if (C === c) return true;
    C = c;
    V.length = 0;
    const rate = 22050;
    const make = function (sec, fn) {
      const b = c.createBuffer(1, (sec * rate) | 0, rate),
        d = b.getChannelData(0);
      fn(d, d.length);
      let m = 1e-6;
      for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
      for (let i = 0; i < d.length; i++) d[i] *= 0.8 / m;
      return b;
    };
    let s = 40503;
    const rnd = function () {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
      return (s / 0x7fffffff) * 2 - 1;
    };
    const beat = function (hz, n, f0, body, hiss) {
      return make(n / hz, function (d, len) {
        for (let k = 0; k < n; k++) {
          const at = Math.round((k * len) / n),
            a = 0.8 + 0.2 * rnd(),
            L = Math.round((rate / hz) * 1.5);
          let lp = 0;
          for (let i = 0; i < L; i++) {
            const t = i / rate,
              j = (at + i) % len;
            lp += (rnd() - lp) * 0.3;
            d[j] +=
              a * (Math.sin(6.283 * (f0 * t + (f0 * 0.5 * Math.exp(-t * 60)) / 60)) * Math.exp(-t * body) + hiss * lp * Math.exp(-t * body * 0.7));
          }
        }
      });
    };
    B = {
      noise: make(1.7, function (d) {
        for (let i = 0; i < d.length; i++) d[i] = rnd();
      }),
      diesel: beat(26, 12, 52, 34, 0.5),
      truck: beat(32, 12, 78, 46, 0.4),
      prop: beat(58, 12, 96, 40, 0.2),
      rotor: beat(17.5, 8, 44, 16, 1.1),
      // a shoe: a dull knock and a ring of steel on steel, no two alike
      track: make(1, function (d, len) {
        for (let k = 0; k < 13; k++) {
          const at = Math.round(((k + 0.18 * rnd()) / 13) * len + len) % len,
            a = 0.5 + 0.5 * Math.abs(rnd()),
            f1 = 900 + 500 * Math.abs(rnd()),
            f2 = 2300 + 900 * Math.abs(rnd());
          for (let i = 0; i < 2600; i++) {
            const t = i / rate;
            d[(at + i) % len] +=
              a *
              (0.5 * Math.sin(6.283 * 120 * t) * Math.exp(-t * 60) +
                0.22 * Math.sin(6.283 * f1 * t) * Math.exp(-t * 55) +
                0.13 * Math.sin(6.283 * f2 * t) * Math.exp(-t * 80) +
                0.3 * rnd() * Math.exp(-t * 130));
          }
        }
      }),
    };
    bus = c.createGain();
    bus.gain.value = 0.9;
    bus.connect((CBZ.audioLoopBus && CBZ.audioLoopBus()) || (CBZ.audioSfxBus && CBZ.audioSfxBus()) || c.destination);
    return true;
  }
  const kindOf = function (u) {
    if (u._voice) return u._voice;
    const d = u.def,
      id = u.unitId;
    let k =
      d.drive === "rotor"
        ? "rotor"
        : u.air
          ? /mq9|shahed/.test(id)
            ? "prop"
            : "jet"
          : id === "m1_abrams"
            ? "turbine"
            : d.drive === "tracked" || (u._mass || 0) > 9000
              ? "diesel"
              : "truck";
    return (u._voice = k);
  };
  function loop(b, rate, to) {
    const s = C.createBufferSource();
    s.buffer = b;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(to);
    s.start(0, Math.random() * b.duration);
    return s;
  }
  function filt(type, f, q, to) {
    const n = C.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    n.connect(to);
    return n;
  }
  function gain(g, to) {
    const n = C.createGain();
    n.gain.value = g;
    n.connect(to);
    return n;
  }
  function build(u) {
    const k = kindOf(u),
      out = C.createGain(),
      pan = C.createStereoPanner ? C.createStereoPanner() : null,
      lp = C.createBiquadFilter(),
      src = [],
      v = { u: u, k: k, out: out, pan: pan, lp: lp, src: src, m: [], d0: null, dop: 1, off: 0 };
    out.gain.value = 0.0001;
    lp.type = "lowpass";
    lp.Q.value = 0.4;
    lp.connect(out);
    if (pan) {
      out.connect(pan);
      pan.connect(bus);
    } else out.connect(bus);
    if (k === "jet") {
      src.push(loop(B.noise, 0.55, filt("lowpass", 900, 0.4, gain(1.3, lp))));
      src.push(loop(B.noise, 1.1, filt("bandpass", 1900, 0.8, gain(0.35, lp))));
    } else {
      const e = loop(k === "turbine" ? B.noise : B[k], 1, k === "turbine" ? filt("bandpass", 420, 0.7, gain(0.9, lp)) : lp);
      src.push(e);
      v.m.push(e);
      if (k === "turbine") {
        const o = C.createOscillator();
        o.type = "sawtooth";
        o.frequency.value = 1100;
        o.connect(filt("bandpass", 1500, 3, (v.wg = gain(0.05, lp))));
        o.start();
        src.push(o);
        v.osc = o;
        const lo = loop(B.diesel, 1.5, gain(0.22, lp));
        src.push(lo);
        v.m.push(lo);
      }
      if (k === "rotor") {
        const o = C.createOscillator();
        o.type = "triangle";
        o.frequency.value = 640;
        o.connect(gain(0.045, lp));
        o.start();
        src.push(o);
        v.osc = o;
        src.push(loop(B.noise, 0.8, filt("bandpass", 700, 0.6, gain(0.16, lp))));
      }
      if (k === "diesel" || k === "truck") src.push(loop(B.noise, 0.6, filt("bandpass", 760, 0.6, gain(0.1, lp))));
      if (u.def.drive === "tracked") {
        v.tg = gain(0, lp);
        v.ts = loop(B.track, 1, v.tg);
        src.push(v.ts);
      }
    }
    return v;
  }
  function drop(v) {
    try {
      v.src.forEach(function (s) {
        s.stop();
      });
      v.out.disconnect();
      v.pan && v.pan.disconnect();
    } catch (e) {}
  }
  const loud = function (u, d) {
    const K = KIND[kindOf(u)];
    return (K.vol / (1 + (d / K.ref) * (d / K.ref))) * (u.dead ? (u.gliding ? 0.7 : 0) : 1);
  };
  function each(dt, on) {
    if (!ready()) return;
    const now = C.currentTime,
      cp = CBZ.camera.position;
    pickT -= dt;
    if (pickT <= 0) {
      pickT = 0.3;
      const L = [];
      if (on)
        for (let i = 0; i < men.length; i++) {
          const u = men[i];
          if (!u.vehicle || u.drone || u.fled || (u.dead && !u.gliding) || (u._abandoned && !u.gliding)) continue;
          const d = Math.sqrt(camDist2(u.pos)),
            g = loud(u, d);
          if (g > 0.006) L.push({ u: u, g: g });
        }
      L.sort(function (a, b) {
        return b.g - a.g;
      });
      L.length = Math.min(N, L.length);
      for (let i = V.length - 1; i >= 0; i--) {
        const v = V[i];
        let keep = false;
        for (let j = 0; j < L.length; j++)
          if (L[j].u === v.u) {
            L[j].u = null;
            keep = true;
            break;
          }
        if (!keep) {
          v.off += 0.3;
          if (v.off > 1.2) {
            drop(v);
            V.splice(i, 1);
          }
        } else v.off = 0;
      }
      for (let j = 0; j < L.length; j++) if (L[j].u && V.length < N + 3) V.push(build(L[j].u));
    }
    const m = CBZ.camera.matrixWorld.elements;
    for (let i = 0; i < V.length; i++) {
      const v = V[i],
        u = v.u,
        dx = u.pos.x - cp.x,
        dy = u.pos.y - cp.y,
        dz = u.pos.z - cp.z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1,
        live = on && !v.off,
        sp = Math.abs(u.ds ? u.ds.v || 0 : 0),
        S = u.def.stats || {};
      if (v.d0 != null && dt > 0) {
        const q = Math.max(-200, Math.min(200, (v.d0 - d) / dt));
        if (Math.abs(q) < 199) v.dop += (343 / (343 - q * 0.9) - v.dop) * Math.min(1, dt * 5);
      }
      v.d0 = d;
      const acc = sp - (v.sp || 0);
      v.sp = sp;
      v.load =
        (v.load || 0) +
        ((live
          ? Math.min(1, sp / Math.max(8, S.speed || 15) + (Math.max(0, acc) / Math.max(0.004, dt)) * 0.25 + Math.abs((u.ds && u.ds.w) || 0) * 0.6)
          : 0) -
          (v.load || 0)) *
          Math.min(1, dt * 2.2);
      let g = live ? loud(u, d) * (u.air ? 1 : 0.6 + 0.65 * v.load) : 0;
      if (v.k === "jet") g *= 0.5 + 0.7 * Math.max(0, (dx * Math.sin(u.h) + dz * Math.cos(u.h)) / d); // (it has gone past: now you hear it)
      v.out.gain.setTargetAtTime(Math.max(0.0001, g), now, 0.09);
      v.lp.frequency.setTargetAtTime(Math.max(240, 9000 / (1 + d / (u.air ? 130 : 45))), now, 0.1);
      if (v.pan) v.pan.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, (0.9 * (dx * m[0] + dy * m[1] + dz * m[2])) / Math.max(4, d))), now, 0.06);
      const rev = (v.k === "rotor" ? 1 + 0.05 * Math.min(1, Math.abs(u.ds.w || 0)) : v.k === "prop" ? 1 : 0.62 + 0.75 * v.load) * v.dop;
      for (let j = 0; j < v.m.length; j++) v.m[j].playbackRate.setTargetAtTime(rev * (v.k === "turbine" && !j ? 0.9 : 1), now, 0.12);
      if (v.osc) v.osc.frequency.setTargetAtTime((v.k === "turbine" ? 820 + 900 * v.load : 640) * v.dop, now, 0.2);
      if (v.wg) v.wg.gain.setTargetAtTime(0.03 + 0.05 * v.load, now, 0.2);
      if (v.tg) {
        v.tg.gain.setTargetAtTime(live ? Math.min(0.9, (sp + Math.abs(u.ds.w || 0) * 2) * 0.14) : 0, now, 0.1);
        v.ts.playbackRate.setTargetAtTime(Math.max(0.3, Math.min(2.2, (sp + Math.abs(u.ds.w || 0) * 2) / 6.5)), now, 0.1);
      }
    }
  }
  M.voices = function () {
    return V.map(function (v) {
      return v.k + ":" + v.u.unitId;
    });
  };
  // a shell on its way down: `left` seconds before it lands, heard by whoever is under it
  M.shellIn = function (p, left) {
    if (!C && !ready()) return;
    if (!ctx()) return;
    const cp = CBZ.camera.position,
      d = Math.hypot(p.x - cp.x, p.z - cp.z, p.y - cp.y);
    if (d > 260 || !(left > 0.15)) return;
    const t = C.currentTime,
      g = C.createGain(),
      f = C.createBiquadFilter(),
      n = C.createBufferSource(),
      k = 0.42 / (1 + (d / 55) * (d / 55)),
      m = CBZ.camera.matrixWorld.elements,
      pan = C.createStereoPanner ? C.createStereoPanner() : null;
    n.buffer = B.noise;
    n.loop = true;
    f.type = "bandpass";
    f.Q.value = 9;
    f.frequency.setValueAtTime(1900, t);
    f.frequency.exponentialRampToValueAtTime(520, t + left);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(k, t + left * 0.92);
    g.gain.linearRampToValueAtTime(0.0001, t + left);
    n.connect(f);
    f.connect(g);
    if (pan) {
      pan.pan.value = Math.max(-0.9, Math.min(0.9, (0.9 * ((p.x - cp.x) * m[0] + (p.z - cp.z) * m[2])) / Math.max(6, d)));
      g.connect(pan);
      pan.connect(bus);
    } else g.connect(bus);
    n.start(t);
    n.stop(t + left + 0.05);
  };
  if (CBZ.micro.onFrame)
    CBZ.micro.onFrame(
      function (dt) {
        if (CBZ.camera && CBZ.camera.matrixWorld) each(Math.min(0.1, dt || 0.016), typeof started !== "undefined" ? started && speed > 0 : speed > 0);
      },
      { order: 60 }
    );
});
