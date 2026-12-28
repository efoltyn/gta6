// node tools/test-wing-turns.mjs [--frontier] [--phone] [--measure]
// Drive the real player update over an empty test range. Each new input run
// resets the same assembled plane to level flight, with the throttle at trim.
import assert from 'node:assert/strict';
import {loadGame} from './lib/city-node.mjs';
const flag = key => process.argv.includes('--' + key);
const G = loadGame({device: flag('phone') ? 'phone' : 'desktop', frontier: flag('frontier')});
const {CBZ: C, THREE: T} = G;
const tick = C.updaters.find(u => u.order === 12 && String(u.fn).includes('integrateV2')).fn;
const root = new T.Group();
C.scene.add(root);
C.city.arena = {root, roads: [], lots: [], groundHeightAt: () => 0};
let thumb;
Object.assign(C, {
  vehicleRoot: () => root, cityWaterAt: () => false, floorAt: () => 0, surfaceTopAt: () => 0,
  airports: [{x: 0, z: 0, yaw: 0, runway: {len: 3000}}], touchStickAxis: () => thumb,
  airspace: null, airBreak: null, cityInDogfight: () => false, cityStorageHangarHit: () => false,
  cityStorage: null, loopHold: true
});
Object.assign(C.game, {mode: 'city', state: 'playing'});
C.player ||= {pos: new T.Vector3()};
C.studio ||= {};
C.studio.root = 'src/';
const military = ['b2_spirit','b52','a400m','f35','f16','f15','rafale','harrier'];
const pending = C.milModels.load(military);
for (let i = 0; i < 100 && !military.every(id => C.milModels.has(id)); i++) await G.play(1);
await pending;
const speeds = {b2_spirit:232, b52:220, a400m:160, widebody:230, narrowbody:220, bizjet:216,
  turboprop:125, single:85, f35:220, f16:230, f15:250, rafale:200, harrier:190};
const check = (ok, text) => { if (!flag('measure')) assert.ok(ok, text); };
const deg = 180 / Math.PI;
const round = x => Math.round(x * 100) / 100;
const results = {};
for (const [type, speed] of Object.entries(speeds)) {
  const mil = military.includes(type);
  C.player._aircraft = null;
  C.player.dead = false;
  C.cityMilitaryVehicles.length = 0;
  C.colliders.length = 0;
  C.markCollidersDirty();
  const rec = C.citySpawnMilitaryUnit(mil ? type : null, 0, 0, 0, mil ? {y:0} : {civilAirframe:type, name:type, y:0});
  const c = C.cityAirborneStart(rec, {alt:1000, heading:0, speed, here:true});
  assert(c, type + ' air start');
  function trim() {
    Object.assign(c, {speed, airspeed:speed, thr:null, heading:0, pitch:0, roll:0, yawRate:0,
      vx:0, vy:0, vz:speed, sag:0, onGround:false, stalled:false});
    c.pos.set(0, 1000, 0);
    c.group.position.copy(c.pos);
  }
  function run(hz, seconds, x, touch = false) {
    C.keys = {a:x < -0.28, d:x > 0.28};
    thumb = touch ? {x, y:0} : null;
    const n = Math.round(hz * seconds);
    for (let i = 0; i < n; i++) {
      C.now += 1000 / hz;
      tick(1 / hz);
    }
    assert(!c.destroyed && C.player._aircraft === c && !c.stalled && Math.abs(c.pos.y - 1000) < 0.01, type + ' level');
    return -c.heading * deg;
  }
  trim();
  const first = run(60, 0.5, 1);
  const one = run(60, 0.5, 1);
  const bank = c.roll * deg;
  const release = run(60, 2, 0) - one;
  const residue = c.roll * deg;
  trim();
  const left = run(30, 1, -1, true);
  const flipped = run(30, 0.5, 1, true);
  const reverseBank = c.roll * deg;
  trim();
  const fine = run(30, 1, 0.2, true);
  trim();
  const half = run(30, 1, 0.5, true);
  trim();
  const dead = run(30, 1, 0.1, true);
  trim();
  const full = run(24, 1, 1, true);
  trim();
  const high = run(120, 1, 1);
  trim();
  let frames = 0;
  while (-c.heading < Math.PI/2 && frames < 30*30) {
    run(30, 1/30, 1);
    frames++;
  }
  const rightAngle = frames/30;
  const reach = Math.hypot(c.pos.x, c.pos.z);
  results[type] = {speed, first:round(first), one:round(one), half:round(half), fine:round(fine),
    bank:round(bank), release:round(release), residue:round(residue), reverseBank:round(reverseBank),
    rightAngle:round(rightAngle), reach:round(reach)};
  check(Math.abs(left + one) < 0.01 && Math.abs(full - one) < 0.01 && Math.abs(high - one) < 0.01,
        type + ' 24/30 Hz touch and 60/120 Hz keyboard agree for either direction');
  check(dead === 0 && fine > 0 && fine < 0.2 * one && half > 0.44 * one && half < 0.83 * one,
        type + ' dead zone, precise corrections, usable half throw');
  check(reverseBank > 0 && Number.isFinite(flipped), type + ' changing direction crosses wings level in 0.5s');
  check(first > 2.5 && one > 8 && rightAngle < 8.5 && c.pos.x < 0, type + ' responsive bank and turn');
  check(release < 12 && residue < 1, type + ' release arrests the turn');
  if (type === 'f35') {
    // A lead marker right under the reticle used to consume 70% of the
    // stick even when the pilot deliberately broke away from a target.
    const threats = C.cityAirThreats;
    const jet = {x:0, y:1000, z:550, vx:0, vy:0, vz:speed, dist:550, mode:'attack', id:77};
    C.cityAirThreats = () => ({jets:[jet], helis:[], missiles:[]});
    C.now += 100;
    trim();
    const evade = run(30, 1, -1, true);
    results[type].evade = round(evade);
    check(Math.abs(evade - left) < 0.1, 'full throw overrides touch tracking');
    C.now += 100;
    jet.x = 55;
    trim();
    const tracking = run(30, 0.5, 0, true);
    check(Math.abs(tracking) < 0.001, 'an idle stick cannot turn toward another aircraft');
    check(C.airFightView(1/30, false, false) == null, 'no automatic target camera');
    trim();
    check(Math.abs(run(30, 1, 0.2, true) - fine) < 0.001, 'small stick corrections stay manual');
    // Hold the gun sight just outside the F-35 hit volume. Inspect the
    // launch direction before physical dispersion and aircraft velocity.
    const fire = C.airFight.fire;
    const rounds = [];
    C.airFight.fire = shot => rounds.push([shot.dx, shot.dy, shot.dz]);
    jet.x = 7;
    C.now += 100;
    trim();
    c.trig = true;
    run(30, 0.25, 0, flag('phone'));
    c.trig = false;
    C.airFight.fire = fire;
    check(rounds.length > 0 && rounds.every(([x,y,z]) => Math.abs(x)+Math.abs(y)+Math.abs(z-1)<1e-6),
      'the cannon fires straight along the nose, even on a close miss');
    check(C.airFightView(1/30,false,true)?.k > 0, 'the held look control still shows the fighter');
    results[type].idle = tracking;
    results[type].rounds = rounds.length;
    C.cityAirThreats = threats;
    C.now += 100;
  }
  rec.hold?.dispose();
  rec.group.removeFromParent();
}
G.print(JSON.stringify(results, null, 2));
check(results.b2_spirit.rightAngle < 5.7 && results.b2_spirit.half > 6, 'B-2 cruise correction');
check(results.f35.rightAngle < results.bizjet.rightAngle &&
      results.bizjet.rightAngle < results.b2_spirit.rightAngle &&
      results.b2_spirit.rightAngle < results.b52.rightAngle, 'fighter, business jet and bomber classes');
