// Simulate losing a whole tab between a high-cost event and the upload.
// No live project, private credentials or actual network calls.
import vm from "node:vm";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { generateKeyPairSync } from "node:crypto";
import { unpack } from "./phone-logs.mjs";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pub = publicKey.export({ type: "spki", format: "der" }).toString("base64");
const source = readFileSync(new URL("../src/core/playlog.js", import.meta.url), "utf8").replace(
  /"MIIBIj[A-Za-z0-9+/=]+"/,
  JSON.stringify(pub),
);
let now = Date.now(),
  online = false;
const delivered = [],
  local = {},
  session = {};
function store(data) {
  return new Proxy(
    {
      getItem: (k) => data[k] ?? null,
      setItem: (k, v) => {
        data[k] = v;
      },
      removeItem: (k) => {
        delete data[k];
      },
    },
    {
      ownKeys: () => Object.keys(data),
      getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
    },
  );
}
function page(game, reloaded = false, firstSession = session) {
  const events = {},
    title = { hidden: true, classList: { contains: () => false }, style: {} };

  let tick = null;
  const env = {
    window: null,
    CBZ: {
      memory: { known: false, mb: 0, arrays: 0, card: 0 },
      cardShelf: { counters: { returnedMB: 10 }, stats: () => ({}) },
      held: {
        card: () => ({ mb: 61.3 }),
        stats: { preparedBytes: 0, geometryBytes: 100 * 1048576, bufferBytes: 88 * 1048576, bufferPeak: 67 * 1048576,
          sentBytes: 70 * 1048576, stageBytes: 4 * 1048576, reusedBytes: 8 * 1048576 },
      },
      renderer: { info: { render: { calls: 747, triangles: 1128968 } } },
      drawPack: { counters: { crowdFaces: 500000, backFaces: 64000, offscreenFaces: 12500, bytes: 2048, tableMiss: 9 } },
      isSittingPresident: (x,z) => x === 50 && z === 89,
      player: { driving: true, _vehicle: {vx:-3, vz:4}, pos: { x: 50, z: 89, y: 20 } },
      game: { state: "playing", cityOrigin: "president" },
    },
    location: { origin: "https://efoltyn.github.io", pathname: "/gta6/" + game + ".html" },
    Uint8Array,
    TextEncoder,
    Blob,
    Response,
    CompressionStream,
    crypto,
    atob,
    btoa,
    AbortController,
    localStorage: store(local),
    sessionStorage: store(firstSession),
    Date: { now: () => now },
    performance: { now: () => now, getEntriesByType: () => [{ type: reloaded ? "reload" : "navigate" }] },
    addEventListener: (k, fn) => {
      events[k] = fn;
    },
    document: {
      getElementById: (key) => (key === "title" ? title : null),
      addEventListener: (k, fn) => {
        events[k] = fn;
      },
    },
    setInterval: (fn) => {
      tick = fn;
    },
    clearTimeout,
    setTimeout,
    fetch: async (url, options) => {
      if (!online) throw Error("offline");
      assert.equal(options.credentials, "omit");
      assert.equal(options.referrerPolicy, "no-referrer");
      const { packet } = JSON.parse(options.body);
      assert(packet.length <= 4064);
      const rows = unpack(packet, privateKey);
      assert(!JSON.stringify(rows).includes("NEVER_SEND"));
      delivered.push(...rows);
      return new Response(null, { status: 204 });
    },
  };
  env.window = env;
  vm.runInNewContext(source, env);
  return { log: env.CBZ.playLog, tick, events, title, C: env.CBZ };
}
const settle = () => new Promise((r) => setTimeout(r, 70));
for (const game of ["frontier", "gang-city"]) {
  online = false;
  let p = page(game);
  assert(p.log.enabled());
  p.log.log("impact", 13, 5);
  p.log.log("glass", 3, 5);
  p.log.log("fire");
  p.log.verb("grab", "hold", true);
  p.log.interaction("NEVER_SEND", "NEVER_SEND", false);
  p.log.log("throw", 1, 100);
  p.log.log("contact", 1025, 1, 140, 100);
  p.log.body(true, 4.6);
  p.log.packet(33);
  p.log.packet();
  p.log.timing(25, 3, 2, 5, 6);
  p.C.held.stats.preparedBytes = 1024;
  p.C.held.stats.bufferCount = 1117;
  p.C.held.stats.bufferBytes += 4096;
  p.C.cardShelf.counters.returnedMB += 5;
  p.log.timing(1, 1, 1, 1, 1);
  p.log.timing(1, 1, 1, 1, 1);
  p.C.held.stats.bufferBytes -= 4096;
  p.log.cost(1, 7, 10.5, 8.7);
  p.log.frame(40);
  p.C.memory.tight=2;
  p.log.frame(490);
  assert.equal(p.log.tracing,true);
  p.log.boundary(1);
  assert.equal(p.log.beginSave(),true);
  now+=2;
  p.log.saveStage(7);
  now+=3;
  p.log.saveStage(8,321);
  p.log.saveStage(9);
  now+=1;
  p.log.endSave(true);
  const key="cbz.playlog.1.stage."+(game==="frontier"?2:1);
  assert.equal(JSON.parse(session[key])[3],1);
  p.log.damage(1,1,6.6,193.4);
  p.log.damage(1,1,0.1,193.3);
  p.log.boundary(3, "car NEVER_SEND", 23, 2);
  assert(!session[key].includes("NEVER_SEND"));
  assert.deepEqual(JSON.parse(session[key]).slice(7,10),[30,23,2]);
  for (const [label, kind] of [["how he holds it",31],["somebody's clothes",32],
    ["the cloud deck",33],["course pictures NEVER_SEND",34],["unit NEVER_SEND",35],
    ["bird NEVER_SEND",36],["fleet NEVER_SEND",37],["the army's NEVER_SEND",38],["NEVER_SEND",-1]]) {
    p.log.boundary(3, label, 8, 1);
    assert(!session[key].includes("NEVER_SEND"));
    assert.deepEqual(JSON.parse(session[key]).slice(7,10),[kind,8,1]);
  }
  p.log.boundary(3, "a walker's clothes", 7, 1);
  p.log.error("render", {
    name: "TypeError",
    message: "NEVER_SEND undefined",
    stack: "https://efoltyn.github.io/gta6/bundles/gang-city-05.js?v=456:7:12",
  });
  now += 3000;
  p.tick();
  await settle();
  assert.equal(p.log.status(), "Retrying");
  // Drop the entire execution environment. No pagehide/unload on OS termination.
  p = page(game, true, game === "frontier" ? session : {});
  online = true;
  now += 4000;
  p.tick();
  await settle();
  now += 4000;
  p.tick();
  await settle();
  assert.equal(p.log.status(), "Connected");
  const logs = delivered.filter((r) => r.game === (game === "frontier" ? 2 : 1));
  const boots = logs.filter((r) => r.event === "boot").sort((a, b) => a.t - b.t);
  assert.equal(boots.length, 2);
  assert.equal(boots[1].previous, boots[0].id);
  assert.equal(boots[1].navigation, 1);
  assert.equal(boots[1].b, +(game === "frontier"));
  assert.equal(boots[1].a, 0);
  assert.equal(boots[1].d, 1);
  assert.equal(boots[1].fault, 4);
  const edge=logs.find(r=>r.event==="boundary");
  if(game==="frontier") {
    assert.equal(edge.previous,boots[0].id);
    assert.deepEqual([edge.a,edge.c,edge.d],[3,2,2]);
    assert.deepEqual([edge.index,edge.jobs,edge.order],[2,7,1]);
  } else assert.equal(edge,undefined, "another tab must not inherit a trace");
  const damage=logs.filter(r=>r.event==="damage");
  assert.deepEqual(damage.map(r=>[r.a,r.b,r.c,r.d]),[[1,1,660,19340]]);
  const save=logs.find(r=>r.event==="save");
  assert.deepEqual([save.a,save.b,save.c,save.d],[60,30,321,1]);
  assert.equal(logs.filter(r=>r.event==="pressure").length,1);
  assert.equal(boots[1].discarded, -1);
  assert(boots[1].e >= 10);
  const snap = logs.find((r) => r.event === "sample" && r.id === boots[0].id);
  assert.deepEqual([snap.speed, snap.protectedHere], [5, 1]);
  assert.deepEqual([snap.bufLive, snap.mb, snap.arrays, snap.card], [61, -1, -1, -1]);
  const frame = logs.find((r) => r.event === "frame" && r.id === boots[0].id);
  assert.deepEqual([frame.slowWork, frame.slowSim, frame.slowAlways, frame.slowPieces, frame.slowDraw], [35,25,3,2,5]);
  assert.deepEqual([frame.slowNewKB,frame.slowAheadKB,frame.slowReturnKB], [0,0,0]);
  assert.deepEqual([frame.maxNewBuffers,frame.maxNewKB,frame.maxReturnKB], [1117,4,5120]);
  assert.deepEqual([frame.maxTris, frame.maxCalls, frame.atPeakFaces, frame.atPeakBack, frame.atPeakOutside, frame.maxUploadKB, frame.maxMiss],
    [1128968,747,500000,64000,12500,2,9]);
  assert.deepEqual([frame.geoMade, frame.bufMade, frame.bufPeak, frame.sentMB, frame.stageMB, frame.sharedMB],
    [100, 88, 67, 70, 4, 8]);
  assert.deepEqual(
    [frame.sim, frame.peak, frame.order, frame.shots, frame.fallen, frame.head, frame.rtt],
    [25, 87, 10500, 1, 1, 460, 33],
  );
  for (const type of [
    "verb",
    "interaction",
    "throw",
    "contact",
    "sample",
    "render",
    "glass",
    "impact",
    "fire",
    "gap",
  ])
    assert(logs.some((r) => r.id === boots[0].id && r.event === type));
  assert.equal(logs.find((r) => r.event === "render").col, 12);
  p.events.click({ target: { closest: () => ({ id: "pauseMenuBtn" }) }, isTrusted: true });
  p.C.game.state = "title";
  p.log.log("state", "title", "paused");
  p.title.hidden = false;
  p.log.title();
  now += 4000;
  p.tick();
  await settle();
  const current = delivered.filter((r) => r.id === boots[1].id);
  assert(current.some((r) => r.event === "intent" && r.a === 3 && r.b === 1));
  assert(current.some((r) => r.event === "state" && r.a === 0 && r.b === 2));
  assert(current.some((r) => r.event === "title" && r.a === 1));
  p.events.pagehide({ persisted: false });
  p.events.visibilitychange.call(null);
  await settle();
  p.log.timing(1, 1, 1, 1, 1);
  const start = delivered.length;
  p.log.toggle(false);
  p.log.log("graphics", "lost");
  p.log.boundary(2);
  p.log.damage(3,2,20,100);
  assert.equal(p.log.beginSave(),false);
  if(game==="frontier")assert.equal(session[key],undefined);
  now += 40000;
  p.tick();
  assert(!page(game).log.enabled());
  await settle();
  assert.equal(delivered.length, start);
  assert.equal(Object.keys(local).filter((k) => k.startsWith("cbz.playlog")).length, 0);
  // The first timing sample after opting back in must ignore work done
  // while diagnostics were disabled, even on the same page.
  p.C.held.stats.preparedBytes += 25600;
  p.C.held.stats.bufferCount = 700;
  p.C.held.stats.bufferBytes += 65536;
  p.C.cardShelf.counters.returnedMB += 8;
  p.C.game.state = "playing";
  p.log.toggle(true);
  p.log.timing(1, 1, 1, 1, 1);
  p.C.held.stats.bufferCount += 3;
  p.C.held.stats.bufferBytes += 2048;
  p.C.cardShelf.counters.returnedMB += 1;
  p.C.held.stats.preparedBytes += 1024;
  p.log.timing(2, 1, 1, 5, 100);
  p.log.frame(40);
  now += 4000;
  p.tick();
  await settle();
  now += 4000;
  p.tick();
  await settle();
  const after = delivered.slice(start).find(r => r.event === "frame");
  assert.deepEqual([after.slowWork,after.slowNewKB,after.slowAheadKB,after.slowReturnKB], [9,2,1,1024]);
  assert.deepEqual([after.maxNewBuffers, after.maxNewKB, after.maxReturnKB], [3, 2, 1024]);
  p.log.toggle(false);
  delete local["cbz.helpDeveloper"];
  console.log(
    game,
    "offline abrupt restart, old trail, error location, privacy and persistent opt-out passed",
  );
}
