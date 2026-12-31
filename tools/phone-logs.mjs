// Generate the public receiver configuration once outside the checkout.
// The private key never goes into the site, relay or repository.
// node tools/phone-logs.mjs init|read|collect <private directory> [row count]
import { generateKeyPairSync, privateDecrypt, createDecipheriv, createPrivateKey } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { writeFileSync, readFileSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
const day = 86400000;
const url = "https://efoltyn-game-diagnostics-default-rtdb.firebaseio.com/reports";
const fields = new Set(
  "t id n build game state role mode x z y speed hp wanted people crowd w h net fps stall work calls tris textures geos programs heap tier lost phase visible count a b c d line col bundle error code previous navigation discarded e f g portal online storage dropped elapsed sim always pieces draw jobs peak group index order over33 over66 shots impacts fallen head tasks taskMs packets packetGap rtt peers solving frozen pinned queue built parked jobMs yaw pitch mb tight arrays card things pictures packed packedTo cops ack pending failures status buffers waiting flying packing coming activity activityAge fault faultAge geoMade bufMade bufPeak bufLive sentMB stageMB sharedMB decoded opening sheets sheetTotal resizes texMB idleMB texOut maxTris maxCalls maxUploadKB maxNewBuffers maxNewKB maxReturnKB slowWork slowSim slowAlways slowPieces slowDraw slowNewKB slowAheadKB slowReturnKB maxMiss atPeakFaces atPeakBack atPeakOutside borrowMB retired protectedHere maker makerMB faces facesDrawn facesMB morphs morphMB".split(
    " ",
  ),
);
// boundary.a = idle, simulation, always, queued work, draw, draw returned,
// capturing save, encoding, storage dispatch, local mirror. b = age in ms,
// c = prior frame ordinal, d = game pressure level, e = cumulative buffer KiB.
// save = synchronous duration and encoding duration in tenths of ms, characters,
// dispatched. The async backend can finish later. Damage fields c/d = HP x 100.
// damage.a = other, fist, blade, bullet, bite, vehicle, blast, fall, fire,
// drown, thrown. damage.b = unknown, crowd, police, military, NPC, player,
// animal, vehicle, environment. All codes are zero based.
const events = new Set(
  "boot boundary save pressure damage recovery contextRetry frame throw contact verb interaction intent network health wanted title dom ready portal focus blur observed caller sample state load loadFail graphics gap error reject resource render update first always piece visible hidden hide show freeze resume impact crash glass back fire vehicle retry newLife buildChange newLook restart exit".split(
    " ",
  ),
);
function valid(r) {
  return (
    r &&
    typeof r === "object" &&
    events.has(r.event) &&
    Number.isSafeInteger(r.id) &&
    Number.isSafeInteger(r.t) &&
    Number.isSafeInteger(r.n) &&
    r.n > 0 &&
    Math.abs(Date.now() - r.t) < 3 * day &&
    Object.entries(r).every(([k, v]) => k === "event" || (fields.has(k) && Number.isSafeInteger(v)))
  );
}
export function unpack(bytes, key) {
  if (typeof bytes !== "string" || bytes.length > 4096) throw Error("size");
  const data = Buffer.from(bytes, "base64");
  const secret = privateDecrypt({ key, oaepHash: "sha256" }, data.subarray(0, 256));
  const decipher = createDecipheriv("aes-256-gcm", secret, data.subarray(256, 268));
  decipher.setAuthTag(data.subarray(-16));
  const plain = Buffer.concat([decipher.update(data.subarray(268, -16)), decipher.final()]);
  const rows = JSON.parse(plain[0] === 31 ? gunzipSync(plain, { maxOutputLength: 65536 }) : plain);
  if (!Array.isArray(rows) || !rows.length || rows.length > 96 || !rows.every(valid))
    throw Error("invalid trace");
  return rows;
}
function saved(dir) {
  const file = join(dir, "recent.json");
  return existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8")).filter((r) => r.t > Date.now() - 2 * day)
    : [];
}
async function collect(dir) {
  const config = JSON.parse(readFileSync(join(dir, "public.json")));
  const key = createPrivateKey(readFileSync(join(dir, "private.pem")));
  const rows = saved(dir),
    seen = new Set(rows.map((r) => r.id + "-" + r.n));
  try {
    if (config.url !== url) throw Error("Wrong diagnostics project");
    const token = execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8" }).trim();
    const headers = { Authorization: "Bearer " + token };
    const response = await fetch(url + ".json?orderBy=%22at%22&limitToFirst=1000", {
      headers,
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    if (!response.ok) throw Error("Inbox HTTP " + response.status);
    const items = (await response.json()) || {};
    const remove = {};
    for (const [slot, item] of Object.entries(items)) {
      if (!/^s[0-9]{1,5}$/.test(slot)) continue;
      if (item.at < Date.now() - day) {
        remove[slot] = null;
        continue;
      }
      try {
        for (const r of unpack(item.packet, key)) {
          const tag = r.id + "-" + r.n;
          if (!seen.has(tag)) {
            seen.add(tag);
            rows.push(r);
          }
        }
        remove[slot] = null;
      } catch {} // Public submissions are untrusted even when encrypted.
    }
    if (Object.keys(remove).length) {
      // Acknowledge only after the local ring is safe. Never wipe the inbox
      // on a failed read or when a new batch arrives between read and cleanup.
      save(dir, rows);
      const clean = await fetch(url + ".json", {
        method: "PATCH",
        headers,
        body: JSON.stringify(remove),
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      });
      if (!clean.ok) throw Error("Cleanup HTTP " + clean.status);
    }
  } finally {
    save(dir, rows);
  }
}
function save(dir, rows) {
  const file = join(dir, "recent.json"),
    tmp = file + "." + process.pid;
  writeFileSync(tmp, JSON.stringify(rows.sort((a, b) => a.t - b.t || a.n - b.n).slice(-60000)), {
    mode: 0o600,
  });
  renameSync(tmp, file);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , cmd, folder, count] = process.argv;
  if (!folder || !["read", "collect", "init"].includes(cmd))
    throw Error("Use init, read or collect plus a private directory");
  const dir = resolve(folder);
  if (
    existsSync(new URL("../.git", import.meta.url)) &&
    dir.startsWith(resolve(fileURLToPath(new URL("../", import.meta.url))) + "/")
  )
    throw Error("Use an external directory");
  process.umask(0o077);
  mkdirSync(dir, { mode: 0o700, recursive: true });
  if (cmd === "init") {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pub = publicKey.export({ type: "spki", format: "der" }).toString("base64");
    writeFileSync(join(dir, "private.pem"), privateKey.export({ type: "pkcs8", format: "pem" }), {
      flag: "wx",
      mode: 0o600,
    });
    writeFileSync(join(dir, "public.json"), JSON.stringify({ url, pub }), { flag: "wx" });
  } else {
    const run = async () => {
      try {
        await collect(dir);
      } catch (e) {
        console.error("Could not refresh diagnostics:", e.message);
      }
    };
    await run();
    if (cmd === "collect") setInterval(run, 10 * 60 * 1000);
    else
      for (const r of saved(dir).slice(-(+count || 50))) {
        const { t, id, n, game, event, ...rest } = r;
        console.log(
          new Date(t).toISOString(),
          game === 2 ? "Frontier" : "Gang City",
          id,
          n,
          event,
          JSON.stringify(rest),
        );
      }
  }
}
