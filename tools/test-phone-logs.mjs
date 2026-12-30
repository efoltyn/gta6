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
  const events = {};
  let tick = null;
  const env = {
    window: null,
    CBZ: {
      player: { driving: true, pos: { x: 50, z: 89, y: 20 } },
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
  return { log: env.CBZ.playLog, tick, events };
}
const settle = () => new Promise((r) => setTimeout(r, 70));
for (const game of ["frontier", "gang-city"]) {
  online = false;
  let p = page(game);
  assert(p.log.enabled());
  p.log.log("impact", 13, 5);
  p.log.log("glass", 3, 5);
  p.log.log("fire");
  p.log.frame(40);
  p.log.frame(490);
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
  const boots = logs.filter((r) => r.event === "boot").sort((a,b)=>a.t-b.t);
  assert.equal(boots.length, 2);
  assert.equal(boots[1].previous, boots[0].id);
  assert.equal(boots[1].navigation, 1);
  assert.equal(boots[1].b, +(game === "frontier"));
  assert.equal(boots[1].a, 0);
  for (const type of ["sample", "render", "glass", "impact", "fire", "gap"])
    assert(logs.some((r) => r.id === boots[0].id && r.event === type));
  assert.equal(logs.find((r) => r.event === "render").col, 12);
  const start = delivered.length;
  p.log.toggle(false);
  p.log.log("graphics", "lost");
  now += 40000;
  p.tick();
  assert(!page(game).log.enabled());
  await settle();
  assert.equal(delivered.length, start);
  assert.equal(Object.keys(local).filter((k) => k.startsWith("cbz.playlog")).length, 0);
  delete local["cbz.helpDeveloper"];
  console.log(
    game,
    "offline abrupt restart, old trail, error location, privacy and persistent opt-out passed",
  );
}
