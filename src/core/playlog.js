/* Crash diagnostics for the two city pages. Never serialize console text, URLs,
   user input, saves, network packets or arbitrary objects. Only numeric fields
   and fixed event names leave this tab. Keep unsent rows through abrupt exits. */
(function () {
  "use strict";
  const C = (window.CBZ = window.CBZ || {});
  const match = location.pathname.match(/\/(frontier|gang-city)\.html$/);
  if (C.playLog) return;
  // Only follow a returning game tab to All games, never a fresh portal visitor.
  const portal = !match;
  let game = match?.[1] === "frontier" ? 2 : 1;
  if (portal) {
    if (!/\/gta6\/(index\.html)?$/.test(location.pathname)) return;
    try {
      game = Number(sessionStorage.getItem("cbz.playlog.1.tab"));
    } catch (_) {
      return;
    }
    if (game !== 1 && game !== 2) return;
  }
  const target = {
    url: "https://efoltyn-game-diagnostics-default-rtdb.firebaseio.com/reports",
    pub: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtH164ePh1zGuPmJsppsdTW37hhq6Qw49yurEi3Q5fULgZXYJs3PapNHjNHO2cOAWoBgvAwxETJkdYEJC1qEnVBmDdYKrjOmxt8NFM0KuuotYrkHJmbU2REahAcxeVVJuNSIMi1Dh4P7b7o0Gp+nvwieFd1SflSnbjxcXNPiokamretz4YEImV56nsxbB/lHNkGHB0IrSjIIReWFJcFrTf9qIMh9Y3ydXw5w3/j2ZIYQRXSGvCJ8DiPFx1BKmmnqJ7r0OI003JAiuSoymOvg0lh7HeDdVT/9BdXBNtpLHkmsw3iWgZjj8aqlnSBdrS96Co1JlWC6FopGaGcDb8xccvQIDAQAB",
  };
  const enabledKey = "cbz.helpDeveloper",
    prefix = "cbz.playlog.1.",
    mark = prefix + "last." + game,
    trail = prefix + "stage." + game;
  const local = (k, v) => {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch (_) {
      storageFailed = 1;
    }
  };
  const read = (k, session) => {
    try {
      return JSON.parse(session ? sessionStorage.getItem(k) : local(k));
    } catch (_) {}
  };
  const keys = () => {
    try {
      return Object.keys(localStorage).filter((k) => k.startsWith(prefix + "q."));
    } catch (_) {
      return [];
    }
  };
  let lastActivity = 0,
    activityAt = 0,
    fault = 0,
    faultAt = 0;
  const activities = [
    "intent",
    "interaction",
    "verb",
    "vehicle",
    "fire",
    "glass",
    "impact",
    "crash",
    "throw",
    "contact",
    "health",
    "wanted",
    "state",
    "title",
    "graphics",
    "back",
  ];
  const faults = ["error", "reject", "resource", "render", "first", "update", "piece", "always", "loadFail"];
  let storageFailed = 0,
    dropped = 0,
    lastStatus = 0,
    lastAck = 0,
    lastWrite = 0,
    lastTitle = -1,
    lastState = -2;
  let until = 0,
    lastSample = -Infinity,
    lastDetail = -Infinity,
    lastHealth,
    lastWanted,
    lastPacket = 0;
  let sim = 0,
    always = 0,
    pieces = 0,
    draw = 0,
    jobs = 0,
    peak = 0,
    group = 0,
    index = 0,
    order = 0;
  let maxTris = 0, maxCalls = 0, maxUploadKB = 0, maxMiss = 0;
  let maxNewBuffers = 0, maxNewKB = 0, maxReturnKB = 0;
  let lastBufferCount, lastBufferBytes, lastPrepared, lastReturned;
  let slowWork = 0, slowSim = 0, slowAlways = 0, slowPieces = 0, slowDraw = 0;
  let slowNewKB = 0, slowAheadKB = 0, slowReturnKB = 0;
  let atPeakFaces = 0, atPeakBack = 0, atPeakOutside = 0;
  let over33 = 0,
    over66 = 0,
    packetGap = 0,
    packets = 0,
    rtt = -1,
    shots = 0,
    impacts = 0,
    fallen = 0,
    head = 0,
    tasks = 0,
    taskMs = 0;
  const tab = "cbz.playlog.1.tab";
  let enabled = local(enabledKey) !== "0",
    id,
    n,
    queue,
    rows,
    previous,
    sent = 0,
    failures = 0;
  let lastFrame = 0,
    frames = 0,
    worst = 0,
    since = 0,
    lastFlush = 0,
    lastMode = -1,
    dirty = false;
  let firstFire = 0,
    active = null,
    keyPromise = null,
    action = 0,
    next = 0;
  const cooldown = Object.create(null);
  const num = (v) => (Number.isFinite(v) ? Math.max(-1e9, Math.min(1e9, Math.round(v))) : -1);
  const state = (s) => ["title", "playing", "paused", "lost", "won", "dead"].indexOf(s);
  const loads = [
    "page",
    "rest",
    "boot:reset",
    "world",
    "boot:frames",
    "boot:look",
    "files",
    "boot:wait",
    "done",
    "boot:frame",
    "city:batch",
    "city:beach",
    "city:buildings",
    "city:core",
    "city:expansion",
    "city:finish",
    "city:pop",
    "city:props",
    "city:run",
    "city:slice",
    "city:traffic",
    "lm",
    "open",
  ];
  const reasons = ["retry", "newLife", "buildChange", "newLook", "restart", "exit", "contextRetry"];
  const allowed = new Set([
    "throw",
    "contact",
    "verb",
    "interaction",
    "intent",
    "network",
    "health",
    "wanted",
    "title",
    "dom",
    "ready",
    "portal",
    "focus",
    "blur",
    "load",
    "loadFail",
    "state",
    "vehicle",
    "graphics",
    "fire",
    "impact",
    "crash",
    "glass",
    "back",
    "recovery",
    ...reasons,
  ]);
  function retain() {
    if (!enabled || !dirty) return;
    local(queue, rows.length ? JSON.stringify(rows) : null);
    dirty = false;
  }
  // A single small record in the tab survives loss of its WebContent
  // process on iOS. No event queue write per stage. A new document only
  // accepts the previous document's own record, never another tab's.
  let cycle = 0, lastStage = 0, pressure = 0, lastTrace = 0, traceFailed = false;
  let saveAt = null, priorStage = 0, jsonAt = 0, storeAt = 0, chars = 0;
  // Stable numeric identifiers only. Job names can include model names or
  // other dynamic text and must never be written to device diagnostics.
  const workKinds = [
    "", "a face", "a walker's clothes", "a passer-by's clothes", "a body ahead",
    "bodies put away", "a holster", "a gun he may draw", "a car's cabin", "far car",
    "the next officer", "a crew at its door", "a street's pictures", "large pictures near by",
    "a shop's goods", "shop", "rooms", "a medic", "the inside of a wound", "a walk",
    "hats ahead", "hair", "somebody for a post", "somebody of the host's", "a patrol's way",
    "a stable", "a shopkeeper", "a garage", "an engine's sound", "a motel room",
    // Append only. Every value ending in a space is a prefix for a dynamic label.
    "car ", "how he holds it", "somebody's clothes", "the cloud deck", "course pictures ",
    "unit ", "bird ", "fleet ", "the army's ", "a soldier's kit", "a town's dog",
    "a beast's far shell", "a dog", "a dog's far shell", "a horse", "a ship's rooms",
    "a tag on a wall", "borders", "chain", "crash tenders", "guns from afar",
    "his house", "shelves", "storage site", "the station's ground", "a bunker",
    "what lies under it", "what stands in a bunker"
  ];
  const workPrefixes = workKinds.filter(k => k.endsWith(" "));
  function workKind(name) {
    if (!name) return 0;
    if (typeof name !== "string") return -1;
    const id = workKinds.indexOf(name);
    if (id >= 0) return id;
    for (const prefix of workPrefixes) if (name.startsWith(prefix)) return workKinds.indexOf(prefix);
    return -1;
  }
  function boundary(stage, name, depth, rank) {
    if (traceFailed || !enabled || portal || document.hidden) return;
    lastStage = stage;
    try {
      const info = C.renderer?.info, stats = C.held?.stats;
      const data = [id, Date.now(), cycle, stage, pressure,
        num(info?.memory?.geometries), num(stats?.bufferBytes / 1024)];
      if (stage === 3) data.push(workKind(name), num(depth), num(rank),
        num(C.memory?.mb), num(C.memory?.arrays), num(C.memory?.card),
        num(info?.memory?.textures), num(info?.programs?.length),
        num(stats?.geometryBytes / 1048576));
      sessionStorage.setItem(trail, JSON.stringify(data));
    } catch (_) { traceFailed = true; storageFailed = 1; }
  }
  /* DID SAFARI LET GO OF ANYTHING? iOS says nothing to a page. What a page can see (WebKit, MemoryRelease.cpp):
     either warning drops the pictures nobody uses, so one asked for again is no longer complete at once; only the hard one
     throws the compiled code away, so a long function that has long run must be read from its text again (milliseconds, where
     mere ageing costs a tenth of one). The main thread's code is spared when a collection is under way, the packing worker's
     hardly ever: that one tells a hard warning that came and did nothing here from none at all.
     Written as pressure with a = 100 + (1 picture gone, 2 code gone here, 4 code gone in the worker), 100 alone when the
     watch begins; e = MB let go of for it (core/heldpack.js relief); b, c = milliseconds here (the shorter of two) and in the worker, d = seconds the picture had been held. */
  let makerAt = 0, lastMade = 0;
  let watchAt = 0, tell = null, picture = "", pictureAt = 0, workerMs = 0, text = "";
  // (long to read and nothing to keep: the engine reads the inner function's text through whenever it reads the outer one, and
  // writes no code for it, as nobody calls it. As plain statements the two were 3.8 MB of a page's code, and a third in the worker)
  function longText(seed) {
    return "if(x)return 1;return function(a,b){" + "a=()=>b;".repeat(17500) + "return " + seed + "}";
  }
  function timed(f) { const t = performance.now(); f(1); return performance.now() - t; }
  // true: it was there at once. The picture is let go again straight away, or no warning could drop it.
  function held() {
    const im = new Image(); im.src = picture;
    const there = im.complete && im.naturalWidth > 0;
    if (there) im.removeAttribute("src");
    else im.onload = im.onerror = () => { pictureAt = performance.now(); im.onload = im.onerror = null; im.removeAttribute("src"); };
    return there;
  }
  function watch(t) {
    watchAt = t;
    try {
      const say = (a, b, c, d, e) => put("pressure", { a, b: num(b), c: num(c), d: num(d), e: num(e), mb: num(C.memory?.mb),
        arrays: num(C.memory?.arrays), card: num(C.memory?.card), elapsed: num(t) }, true);
      if (!tell) {
        text = longText(1);
        tell = [new Function("x", "b", "d", text), new Function("x", "b", "d", longText(2))];
        for (const f of tell) f(1);
        picture = document.querySelector("link[rel=icon]")?.href || "";
        if (picture) { picture += "&held=1"; held(); }
        say(100, 0, 0, 0);
        return;
      }
      const ms = Math.min(timed(tell[0]), timed(tell[1])), inWorker = workerMs;
      workerMs = 0;
      C.held?.probe?.(text, (n) => { workerMs = n; });
      // (served for ten minutes; after nine a miss says nothing)
      const age = pictureAt ? performance.now() - pictureAt : -1;
      let bits = (ms >= 2 ? 2 : 0) | (inWorker >= 2 ? 4 : 0);
      if (age >= 0) {
        if (age > 540000) { pictureAt = 0; picture = picture.replace(/held=(\d+)/, (_, n) => "held=" + (+n + 1)); held(); }
        else if (!held()) { pictureAt = 0; bits |= 1; }
      }
      if (bits) say(100 + bits, ms, inWorker, age / 1000, bits & 1 ? C.held?.relief?.() : 0);
    } catch (_) { watchAt = Infinity; }
  }
  function marker() {
    const v = JSON.stringify({
      id,
      t: Date.now(),
      action,
      state: state(C.game?.state),
      n,
      lastAck,
      lastTitle,
      lastStatus,
      dropped,
      lastActivity,
      activityAt,
      fault,
      faultAt,
    });
    local(mark, v);
    try {
      sessionStorage.setItem(mark, v);
      sessionStorage.setItem(tab, String(game));
    } catch (_) {}
  }
  function put(event, data, urgent = false) {
    const r = { t: Date.now(), id, n: ++n, game, event, ...data };
    const code = activities.indexOf(event),
      issue = faults.indexOf(event);
    if (code >= 0) {
      lastActivity = code + 1;
      activityAt = r.t;
    }
    if (issue >= 0) {
      fault = issue + 1;
      faultAt = r.t;
    }
    rows.push(r);
    if (rows.length > 192) {
      // Preserve the original boot record during prolonged offline play.
      rows.splice(rows[0].event === "boot" ? 1 : 0, 1);
      dropped++;
    }
    dirty = true;
    if (urgent) {
      retain();
      marker();
    }
  }
  function start() {
    // Same-tab evidence is stronger than a local fallback after process death.
    // Neither a navigation type nor a missing hide event proves a Safari crash.
    const same = read(mark, true);
    previous = same || read(mark);
    const stopped = same && !portal && read(trail, true);
    cycle = lastStage = pressure = lastTrace = 0;
    saveAt = null;
    traceFailed = false;
    const random = new Uint32Array(2);
    if (window.crypto?.getRandomValues) crypto.getRandomValues(random);
    id = random[0] * 0x100000 + (random[1] >>> 12) || Date.now();
    n = lastAck = dropped = lastStatus = lastWrite = until = 0;
    lastTitle = -1;
    lastState = -2;
    lastHealth = lastWanted = undefined;
    lastSample = lastDetail = -Infinity;
    lastActivity = activityAt = fault = faultAt = lastPacket = 0;
    // Never attribute work during an opt-out to the next sample.
    lastBufferCount = lastBufferBytes = lastPrepared = lastReturned = undefined;
    resetStats();
    for (const k of Object.keys(cooldown)) delete cooldown[k];
    rows = [];
    queue = prefix + "q." + id;
    action = 0;
    lastMode = -1;
    lastFrame = worst = frames = 0;
    since = performance.now();
    const nav = performance.getEntriesByType?.("navigation")?.[0]?.type;
    put(
      "boot",
      {
        build: C.DIAGNOSTIC_BUILD || 123003,
        navigation: ["navigate", "reload", "back_forward", "prerender"].indexOf(nav),
        discarded: typeof document.wasDiscarded === "boolean" ? +document.wasDiscarded : -1,
        e: num(previous?.n),
        f: num(previous?.lastAck),
        g: num(previous?.lastTitle),
        h: num(previous?.lastStatus),
        activity: num(previous?.lastActivity),
        activityAge: previous?.activityAt ? num(Date.now() - previous.activityAt) : -1,
        fault: num(previous?.fault),
        faultAge: previous?.faultAt ? num(Date.now() - previous.faultAt) : -1,
        dropped: num(previous?.dropped),
        storage: storageFailed,
        portal: +portal,
        online: +(window.navigator?.onLine !== false),
        phase: num(document.readyState === "loading" ? 0 : 1),
        elapsed: num(performance.now()),
        previous: Number.isSafeInteger(previous?.id) ? previous.id : 0,
        a: num(previous?.action),
        b: +!!same,
        c: previous ? num(Date.now() - previous.t) : -1,
        d: num(previous?.state),
      },
      true,
    );
    // Last boundary reached, not a crash verdict. Age includes the
    // delay while the browser creates a replacement document.
    if (same?.action === 0 && same?.state === 1 && Array.isArray(stopped) &&
        (stopped.length === 7 || (stopped.length === 16 && stopped[3] === 3)) && stopped.every(Number.isSafeInteger) && stopped[0] === previous.id) {
      const age = Date.now() - stopped[1];
      if (age >= 0 && age <= 1800000) {
        put("boundary", {previous: previous.id, a: stopped[3], b: age, c: stopped[2],
          d: stopped[4], geos: stopped[5], e: stopped[6],
          ...(stopped.length === 16 ? {
            index: stopped[7], jobs: stopped[8], order: stopped[9],
            mb: stopped[10], arrays: stopped[11], card: stopped[12],
            textures: stopped[13], programs: stopped[14], geoMade: stopped[15]
          } : {})}, true);
      }
    }
    // Bound the offline backlog even if iOS keeps opening fresh tabs.
    const pending = keys()
      .filter((k) => k !== queue)
      .map((k) => [k, read(k)?.at?.(-1)?.t || 0])
      .sort((a, b) => b[1] - a[1]);
    pending.forEach(([k, t], i) => {
      if (i >= 5 || t < Date.now() - 86400000) local(k, null);
    });
    next = 0;
    if (portal) log("portal");
    // Start uploading before any other script, even if boot never completes.
    send();
  }
  async function encode(batch) {
    const data = new TextEncoder().encode(JSON.stringify(batch));
    if (typeof CompressionStream !== "function") return data;
    const stream = new Blob([data]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function seal(data) {
    const wc = crypto.subtle;
    if (!keyPromise)
      keyPromise = wc.importKey(
        "spki",
        Uint8Array.from(atob(target.pub), (c) => c.charCodeAt(0)),
        { name: "RSA-OAEP", hash: "SHA-256" },
        false,
        ["wrapKey"],
      );
    const key = await wc.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const [head, body] = await Promise.all([
      wc.wrapKey("raw", key, await keyPromise, "RSA-OAEP"),
      wc.encrypt({ name: "AES-GCM", iv }, key, data),
    ]);
    const envelope = new Uint8Array(268 + body.byteLength);
    envelope.set(new Uint8Array(head));
    envelope.set(iv, 256);
    envelope.set(new Uint8Array(body), 268);
    return btoa(String.fromCharCode(...envelope));
  }
  async function send() {
    if (
      !enabled ||
      active ||
      !target ||
      !window.crypto?.subtle ||
      location.origin !== "https://efoltyn.github.io"
    )
      return;
    const run = new AbortController();
    active = run;
    let timeout;
    try {
      // First prove this document started. On subsequent writes prefer the
      // interrupted tab, interleaving its backlog with fresh play.
      const prior = previous && prefix + "q." + previous.id;
      const old =
        sent &&
        (lastWrite !== 1 || !rows.length) &&
        [prior, ...keys()].find((k) => k && k !== queue && read(k)?.at?.(-1)?.t < Date.now() - 1500);
      const k = old || queue;
      const pending = old ? read(k) : rows;
      if (!Array.isArray(pending) || !pending.length) {
        if (old) local(k, null);
        return;
      }
      let batch = pending.slice(0, 64);
      let data = await encode(batch);
      // Bound the ciphertext and split unusually busy periods into smaller writes.
      while ((data.length > 2700 || JSON.stringify(batch).length > 60000) && batch.length > 1) {
        batch = batch.slice(0, Math.ceil(batch.length / 2));
        data = await encode(batch);
      }
      if (data.length > 2700) throw Error();
      const body = await seal(data);
      if (run.signal.aborted || !enabled) return;
      timeout = setTimeout(() => run.abort(), 10000);
      const at = Date.now(),
        slot = "s" + (Math.floor(at / 1000) % 86400);
      const res = await fetch(target.url + "/" + slot + ".json?print=silent", {
        method: "PUT",
        mode: "cors",
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ at, packet: body }),
        keepalive: true,
        signal: run.signal,
      });
      if (active !== run || !enabled) return;
      lastStatus = res.status;
      if (res.status !== 204) throw Error();
      if (!enabled || active !== run) return;
      // An interrupted request can be acknowledged twice. Only remove the
      // exact prefix that was acknowledged. Another tab may still be writing.
      const pendingNow = old ? read(k) : rows;
      if (
        pendingNow?.[0]?.id === batch[0].id &&
        pendingNow[0].n === batch[0].n &&
        pendingNow[batch.length - 1]?.n === batch.at(-1).n
      ) {
        pendingNow.splice(0, batch.length);
        if (old) local(k, pendingNow.length ? JSON.stringify(pendingNow) : null);
        else {
          dirty = true;
          retain();
        }
      }
      sent = Date.now();
      lastWrite = old ? 1 : 2;
      if (!old) {
        lastAck = batch.at(-1).n;
        marker();
      }
      failures = 0;
      next =
        sent + (old || rows.length >= 24 || sent < until || keys().some((k) => k !== queue) ? 1050 : 3000);
    } catch (_) {
      if (!enabled || active !== run) return;
      if (lastStatus === 204) lastStatus = 0;
      failures = Math.min(failures + 1, 6);
      next = Date.now() + Math.min(60000, 1500 * 2 ** failures);
    } finally {
      clearTimeout(timeout);
      if (active === run) active = null;
    }
  }
  const hot = new Set([
    "throw",
    "contact",
    "verb",
    "interaction",
    "graphics",
    "fire",
    "glass",
    "impact",
    "crash",
    "health",
    "wanted",
    "vehicle",
    "intent",
    "state",
    "title",
    "loadFail",
  ]);
  function log(event, a, b, c, d) {
    if (!enabled) return;
    if (!allowed.has(event)) return;
    const now = Date.now();
    if (event === "fire") shots++;
    if (event === "impact" || event === "crash" || event === "glass") impacts++;
    if (hot.has(event)) {
      until = now + 3000;
      if (!failures) next = Math.min(next, Math.max(sent + 1050, now + 50));
    }
    const wait =
      event === "fire" ? 300 : event === "glass" || event === "impact" || event === "crash" ? 450 : 0;
    if (wait && now - (cooldown[event] || 0) < wait) return;
    cooldown[event] = now;
    if (event === "state") {
      a = lastState = state(a);
      b = state(b);
      if (a === 0) {
        // Store only numeric bundle locations for the caller of setState.
        const stack = [
          ...String(new Error().stack || "").matchAll(
            /bundles\/gang-city-(\d+)\.js(?:\?[^\s:)]*)?:(\d+):(\d+)/g,
          ),
        ];
        const at = stack[1] || stack[0];
        if (at) put("caller", { bundle: num(+at[1]), line: num(+at[2]), col: num(+at[3]) });
      }
    }
    if (event === "load") {
      if (typeof a === "string" && a.startsWith("lm:")) {
        b = C._landmassBuilders?.findIndex?.((v) => v.bootKey === a);
        a = "lm";
      }
      a = loads.indexOf(a);
    }
    if (event === "graphics") a = ["lost", "rebuilding", "drawing", "waiting"].indexOf(a);
    const reason = reasons.indexOf(event);
    if (reason >= 0) action = 10 + reason;
    const checkpoint =
      event === "fire"
        ? now - firstFire >= 1000
        : event === "load"
          ? now - (cooldown.loadSave || 0) > 300
          : true;
    if (event === "load" && checkpoint) cooldown.loadSave = now;
    if (event === "fire" && checkpoint) firstFire = now;
    put(
      event,
      {
        a: num(a),
        b: num(b),
        ...(c !== undefined ? { c: num(c) } : {}),
        ...(d !== undefined ? { d: num(d) } : {}),
      },
      checkpoint,
    );
    if ((event === "graphics" && a === 0) || event === "loadFail" || reason >= 0) {
      if (now - sent > 1000) send();
    }
    if (event === "impact" || event === "glass" || event === "crash") next = Math.min(next, now + 500);
  }
  function error(event, err, file, line, col) {
    if (
      !enabled ||
      !["error", "reject", "resource", "render", "first", "update", "piece", "always"].includes(event)
    )
      return;
    try {
      const stack = String(err?.stack || file || "").slice(0, 1800);
      const loc = stack.match(
        /\/(?:bundles\/gang-city-(\d+)|src\/vendor\/three\.r187)\.js(?:\?[^\s:)]*)?(?::(\d+):(\d+))?/,
      );
      const msg = String(err?.message || "").slice(0, 256);
      const code = [
        /out of memory|allocation failed/i,
        /context lost/i,
        /undefined/i,
        /null/i,
        /maximum call stack/i,
        /shader/i,
        /quota/i,
        /fetch|network/i,
        /not a function/i,
      ].findIndex((re) => re.test(msg));
      const tag = event + "-" + (loc?.[1] || 0) + "-" + (loc?.[3] || col || 0);
      if (Date.now() - (cooldown[tag] || 0) < 3000 || Date.now() - (cooldown.err || 0) < 200) return;
      cooldown[tag] = cooldown.err = Date.now();
      put(
        event,
        {
          error: [
            "Error",
            "RangeError",
            "ReferenceError",
            "TypeError",
            "SyntaxError",
            "DOMException",
          ].indexOf(err?.name),
          bundle: loc ? +(loc[1] || 0) : -1,
          line: num(+(loc?.[2] || line)),
          col: num(+(loc?.[3] || col)),
          code,
        },
        true,
      );
      next = Math.min(next, Date.now() + 500);
    } catch (_) {}
  }
  function resetStats() {
    maxTris = maxCalls = maxUploadKB = maxMiss = 0;
    maxNewBuffers = maxNewKB = maxReturnKB = 0;
    slowWork = slowSim = slowAlways = slowPieces = slowDraw = 0;
    slowNewKB = slowAheadKB = slowReturnKB = 0;
    atPeakFaces = atPeakBack = atPeakOutside = 0;
    sim = always = pieces = draw = jobs = peak = group = index = order = 0;
    over33 = over66 = packetGap = packets = shots = impacts = fallen = head = tasks = taskMs = 0;
    rtt = -1;
  }
  function title() {
    if (!enabled || portal) return;
    const el = document.getElementById?.("title");
    if (!el) return;
    const shown = +(!el.hidden && !el.classList.contains("hidden") && el.style.display !== "none");
    const status = shown && C.loadScreen?.up?.() ? 2 : shown;
    if (lastTitle !== status) {
      lastTitle = status;
      log("title", status, state(C.game?.state), +!!C.bootComplete, +!!C.cardUp);
    }
  }
  // Road vehicles expose planar velocity and a signed forward speed.
  // Reserve -1 for an unavailable reading, including when on foot.
  function roadSpeed(v) {
    if (Number.isFinite(v?.vx) && Number.isFinite(v.vz)) return Math.hypot(v.vx, v.vz);
    return Math.abs(v?.v ?? v?.speed);
  }
  function protectedHere(p) {
    if (!p?.pos || !C.isSittingPresident) return -1;
    try { return +!!C.isSittingPresident(p.pos.x,p.pos.z); } catch (_) { return -1; }
  }
  // Only fixed codes for charges related to impacts. Nothing entered by a player.
  const charges = ["Leaving an Accident", "Vehicular Assault", "Vehicular Manslaughter"];
  function sample() {
    if (!enabled || document.hidden) return;
    const now = performance.now(),
      p = C.player,
      g = C.game,
      info = C.renderer?.info;
    if (portal) {
      if (Date.now() >= next && (rows.length || keys().length)) send();
      return;
    }
    title();
    if (g && state(g.state) !== lastState) {
      put("observed", { a: state(g.state), b: lastState }, true);
      lastState = state(g.state);
    }
    if (Number.isFinite(p?.hp) && p.hp !== lastHealth) {
      if (lastHealth !== undefined) log("health", p.hp, lastHealth);
      lastHealth = p.hp;
    }
    if (Number.isFinite(g?.wanted) && g.wanted !== lastWanted) {
      if (lastWanted !== undefined) log("wanted", g.wanted, lastWanted, charges.indexOf(g.cityCrimeLabel), protectedHere(p));
      lastWanted = g.wanted;
    }
    const mode = p?._aircraft ? 3 : p?._boat ? 2 : p?.driving ? 1 : p?.dead ? 4 : 0;
    if (mode !== lastMode && p) {
      lastMode = mode;
      log("vehicle", mode);
    }
    const hotNow = Date.now() < until;
    if (
      now - lastSample >= (hotNow ? 220 : 950) &&
      (g?.state === "playing" ||
        !C.bootComplete ||
        C.graphicsSuspended ||
        hotNow ||
        Date.now() - lastFlush >= 10000)
    ) {
      lastSample = now;
      const m = C.memory,
        st = C.streamStats,
        rag = C.ragdollAudit?.(),
        pool = C.held?.card?.();
      const detail = now - lastDetail >= 950;
      if (detail) lastDetail = now;
      const geometry = C.held?.stats;
      // Who made the arrays: a = 50, b = the job that made the most since the last look (workKinds), c its MB, d all that
      // was made, e = MB of faces held here, f = faces drawn, g = MB of moving shapes' pages on the card. When there was
      // a burst, and every ten seconds.
      if (detail) {
        const maker = C.piecesMade?.(), all = (geometry?.geometryBytes || 0) / 1048576, burst = all - lastMade;
        lastMade = all;
        if (burst > 12 || now - makerAt > 10000) {
          makerAt = now;
          const faces = C.facesHeld?.(), morphs = C.held?.morphs?.();
          put("pressure", { a: 50, b: workKind(maker?.who), c: num(maker?.bytes / 1048576), d: num(burst), e: num(faces?.mb), f: num(faces?.drawn), g: num(morphs?.bytes / 1048576) });
        }
      }
      const clothing = detail && C.clothingPages?.(), shelf = detail && C.cardShelf?.stats?.();
      put("frame", {
        maxTris: num(maxTris),
        maxCalls: num(maxCalls),
        maxUploadKB: num(maxUploadKB),
        maxNewBuffers: num(maxNewBuffers),
        maxNewKB: num(maxNewKB),
        maxReturnKB: num(maxReturnKB),
        slowWork: num(slowWork),
        slowSim: num(slowSim),
        slowAlways: num(slowAlways),
        slowPieces: num(slowPieces),
        slowDraw: num(slowDraw),
        slowNewKB: num(slowNewKB),
        slowAheadKB: num(slowAheadKB),
        slowReturnKB: num(slowReturnKB),
        maxMiss: num(maxMiss),
        atPeakFaces: num(atPeakFaces),
        atPeakBack: num(atPeakBack),
        atPeakOutside: num(atPeakOutside),
        sim: num(sim),
        always: num(always),
        pieces: num(pieces),
        draw: num(draw),
        jobs: num(jobs),
        peak: num(peak * 10),
        group,
        index,
        order: num(order * 1000),
        over33,
        over66,
        shots,
        impacts,
        fallen,
        head: num(head * 100),
        tasks,
        taskMs: num(taskMs),
        packets,
        packetGap: num(packetGap),
        rtt: num(rtt),
        peers: num(C.net?.players?.size),
        solving: num(rag?.solving),
        frozen: num(rag?.frozen),
        pinned: num(rag?.pinned),
        queue: num(st?.queued),
        built: num(st?.built),
        parked: num(st?.parked),
        jobMs: num(st?.lastJobMs),
        yaw: num(C.cam?.yaw * 57.296),
        pitch: num(C.cam?.pitch * 57.296),
        elapsed: num(now - since),
        ...(detail
          ? {
              tight: num(m?.tight),
              things: num(m?.things),
              pictures: num(m?.pictures),
              // First-pass scene estimates may take seconds. Counters from
              // the allocation and upload paths work from the first frame.
              geoMade: num(geometry?.geometryBytes / 1048576),
              bufMade: num(geometry?.bufferBytes / 1048576),
              bufPeak: num(geometry?.bufferPeak / 1048576),
              sentMB: num(geometry?.sentBytes / 1048576),
              stageMB: num(geometry?.stageBytes / 1048576),
              sharedMB: num(geometry?.reusedBytes / 1048576),
              borrowMB: num(geometry?.borrowBytes / 1048576),
              retired: num(geometry?.left || 0),
              buffers: num(pool?.buffers),
              decoded: num(pool?.decoded),
              opening: num(pool?.opening),
              sheets: num(clothing?.live),
              sheetTotal: num(clothing?.allocated),
              resizes: num(clothing?.grows),
              texMB: num(shelf?.mb),
              idleMB: num(shelf?.idleMB),
              texOut: num(shelf?.outMB),
              waiting: num(pool?.waits),
              flying: num(pool?.flying),
              packing: num(pool?.queued),
              coming: num(pool?.coming),
              packed: num(m?.packed),
              packedTo: num(m?.packedTo),
              cops: num(C.cityCops?.length),
              storage: storageFailed,
              ack: lastAck,
              pending: rows.length,
              dropped,
              failures,
              status: lastStatus,
              online: +(window.navigator?.onLine !== false),
            }
          : {}),
      });
      put("sample", {
        state: state(g?.state),
        role: +(g?.cityOrigin === "president"),
        mode,
        visible: 1,
        x: num(p?.pos?.x / 10),
        z: num(p?.pos?.z / 10),
        y: num(p?.pos?.y),
        speed: num(mode === 1 ? roadSpeed(p?._vehicle) : p?._vehicle?.speed),
        protectedHere: protectedHere(p),
        hp: num(p?.hp),
        wanted: num(g?.wanted),
        people: num(C.cityPeds?.length),
        crowd: num(C.mob?.bodies?.()),
        net: +!!C.net?.active,
        w: num(C.renderer?.domElement?.width),
        h: num(C.renderer?.domElement?.height),
        fps: num((1000 * frames) / Math.max(1, now - since)),
        stall: num(worst),
        work: num(C.frameWorkMs),
        calls: num(info?.render?.calls),
        tris: num(info?.render?.triangles),
        textures: num(info?.memory?.textures),
        geos: num(info?.memory?.geometries),
        programs: num(info?.programs?.length),
        heap: num(performance.memory?.usedJSHeapSize / 1048576),
        // Estimates from game-owned resources, not measured process memory.
        mb: m?.known ? num(m.mb) : -1,
        arrays: m?.known ? num(m.arrays) : -1,
        card: m?.known ? num(m.card) : -1,
        bufLive: num(pool?.mb),
        tier: num(C.getQualityLevel?.()),
        lost: +!!C.graphicsSuspended,
      });
      lastFlush = Date.now();
      marker();
      resetStats();
      worst = frames = 0;
      since = now;
    }
    retain();
    if (
      Date.now() >= next &&
      (g?.state === "playing" ||
        !sent ||
        rows.some((r) => r.event !== "sample") ||
        keys().some((k) => k !== queue))
    )
      send();
  }
  function toggle(on) {
    if (enabled === on) return;
    enabled = on;
    local(enabledKey, on ? "1" : "0");
    if (!enabled) {
      C.playLog.profile = C.playLog.tracing = false;
      active?.abort();
      active = null;
      rows = [];
      sent = failures = 0;
      for (const k of keys()) local(k, null);
      for (const k of [prefix + "last.1", prefix + "last.2", prefix + "stage.1", prefix + "stage.2", tab]) {
        local(k, null);
        try {
          sessionStorage.removeItem(k);
        } catch (_) {}
      }
    } else start();
  }
  const verbs = [
    "grab",
    "throw",
    "carry",
    "punch",
    "drag",
    "cuff",
    "stow",
    "pullout",
    "choke",
    "tackle",
    "release",
    "shove",
    "strike",
    "take",
    "lift",
    "drop",
    "kiss",
    "kick",
    "execute",
    "slam",
  ];
  const phases = ["approach", "align", "contact", "hold", "drive", "release", "outcome", "recover", "done"];
  const interactions = [
    "rs-cuff-gp",
    "rs-cuff",
    "rs-hand-grab",
    "rs-dead-carry",
    "rs-dead-drag",
    "src-hands",
    "rs-hand-drop",
    "rs-hand-cuff",
    "rs-hand-stow",
    "rs-hand-rob",
    "grab",
    "throw",
    "rob",
    "drive",
    "steal",
    "pullout",
    "talk",
    "invite",
    "open",
    "close",
    "buy",
    "enter",
    "exit",
    "threaten",
    "security",
    "detain",
    "kill",
    "pickpocket",
    "rs-hand-throw",
    "rs-hand-strike",
    "rs-hand-put",
  ];
  const kinds = [
    "ped",
    "person",
    "cop",
    "car",
    "vehicle",
    "door",
    "shop",
    "item",
    "player",
    "boat",
    "aircraft",
    "building",
  ];
  C.playLog = {
    title,
    profile: false,
    tracing: false,
    boundary,
    // 6 = building the snapshot, 7 = encoding, 8 = storage dispatch,
    // 9 = local mirror. Never store the snapshot itself in diagnostics.
    beginSave() {
      if (!enabled || portal || document.hidden || C.game?.state !== "playing" || saveAt !== null) return false;
      saveAt = performance.now();
      jsonAt = storeAt = chars = 0;
      priorStage = this.tracing ? lastStage : 0;
      boundary(6);
      return true;
    },
    saveStage(stage, length) {
      if (saveAt === null) return;
      if (stage === 7) jsonAt = performance.now();
      if (stage === 8) { storeAt = performance.now(); chars = length; }
      boundary(stage);
    },
    endSave(saved) {
      if (saveAt === null) return;
      const elapsed = performance.now() - saveAt;
      saveAt = null;
      if (!enabled) return;
      boundary(priorStage);
      if (elapsed >= 25 || Date.now() - (cooldown.save || 0) >= 500) {
        cooldown.save = Date.now();
        put("save", {a: num(elapsed*10), b: num(jsonAt && storeAt ? (storeAt-jsonAt)*10 : -1),
          c: num(chars), d: +!!saved}, elapsed >= 25);
      }
    },
    damage(kind, source, loss, hp) {
      if (!enabled || portal || !(loss > 0)) return;
      const now = Date.now();
      until = now + 3000;
      // Continuous effects can apply damage every tick. Keep individual
      // blows, rate-limit identical sources and persist the first hit.
      if (cooldown.damageKind === kind && cooldown.damageSource === source &&
          now - cooldown.damage < 100 && hp > 0) return;
      const persist = !cooldown.damage || now - cooldown.damage >= 250 || hp <= 0;
      cooldown.damage = now; cooldown.damageKind = kind; cooldown.damageSource = source;
      put("damage", {a: num(kind), b: num(source), c: num(loss*100), d: num(hp*100)}, persist);
    },
    interaction(id, kind, more) {
      if (enabled) log("interaction", interactions.indexOf(id), kinds.indexOf(kind), +more);
    },
    verb(v, p, actor) {
      if (enabled) log("verb", verbs.indexOf(v), phases.indexOf(p), +!!actor);
    },
    body(landed, spin) {
      if (enabled) {
        if (landed) fallen++;
        head = Math.max(head, spin);
      }
    },
    packet(ms) {
      if (!enabled) return;
      if (ms !== undefined) {
        rtt = Math.max(rtt, ms);
        return;
      }
      const at = performance.now();
      if (lastPacket) packetGap = Math.max(packetGap, at - lastPacket);
      lastPacket = at;
      packets++;
    },
    cost(g, i, o, ms) {
      if (ms > peak) {
        peak = ms;
        group = g;
        index = i;
        order = o;
      }
    },
    timing(a, b, c, d, e) {
      if (!enabled) return;
      // Runs immediately after draw(), including frames between samples.
      // Read live counters directly. No stats object or extra log write per frame.
      const r = C.renderer?.info?.render, pack = C.drawPack?.counters;
      if (r) {
        maxCalls = Math.max(maxCalls, r.calls || 0);
        if (r.triangles > maxTris) {
          maxTris = r.triangles;
          atPeakFaces = pack?.crowdFaces || 0;
          atPeakBack = pack?.backFaces || 0;
          atPeakOutside = pack?.offscreenFaces || 0;
        }
      }
      if (pack) {
        maxUploadKB = Math.max(maxUploadKB, (pack.bytes || 0)/1024);
        maxMiss = Math.max(maxMiss, pack.tableMiss || 0);
      }
      // Packed drawing reports its own updates. Track all new GPU buffers
      // separately, plus maps requested again after shelf eviction. Use
      // cumulative counters so the logger never wraps WebGL or visits pixels.
      const alloc = C.held?.stats, shelf = C.cardShelf?.counters;
      let made = 0, prepared = 0, restored = 0;
      if (alloc) {
        const count = alloc.bufferCount || 0, bytes = alloc.bufferBytes || 0;
        maxNewBuffers = Math.max(maxNewBuffers, count - (lastBufferCount ?? count));
        const ahead = alloc.preparedBytes || 0;
        made = Math.max(0, (bytes - (lastBufferBytes ?? bytes)) / 1024);
        prepared = Math.max(0, (ahead - (lastPrepared ?? ahead)) / 1024);
        lastPrepared = ahead;
        maxNewKB = Math.max(maxNewKB, made);
        lastBufferCount = count; lastBufferBytes = bytes;
      }
      if (shelf) {
        const returned = shelf.returnedMB || 0;
        restored = Math.max(0, (returned - (lastReturned ?? returned)) * 1024);
        maxReturnKB = Math.max(maxReturnKB, restored);
        lastReturned = returned;
      }
      // Preserve ONE complete frame. Independent maxima can come from
      // different frames. These are main thread timings, not GPU timings.
      const work = a + b + c + d;
      if (work > slowWork) {
        slowWork = work; slowSim = a; slowAlways = b; slowPieces = c; slowDraw = d;
        slowNewKB = made; slowAheadKB = prepared; slowReturnKB = restored;
      }
      sim = Math.max(sim, a);
      always = Math.max(always, b);
      pieces = Math.max(pieces, c);
      draw = Math.max(draw, d);
      jobs = Math.max(jobs, e);
    },
    log,
    error,
    enabled: () => enabled,
    toggle,
    status: () => (!enabled ? "Off" : failures ? "Retrying" : sent ? "Connected" : "Connecting"),
    frame(t) {
      if (!enabled || document.hidden) { this.tracing = false; return; }
      if (match && t - watchAt >= 1000) watch(t);
      this.profile = frames % 8 === 0;
      cycle++;
      const level = C.memory?.tight | 0, raised = level >= 2 && pressure < 2;
      if (raised && C.game?.state === "playing") {
        until = Date.now() + 3000;
        lastSample = lastDetail = -Infinity;
        put("pressure", {a: level, b: pressure, c: num(C.memory?.mb), d: num(C.memory?.card)}, true);
      }
      pressure = level;
      // Sample normal play at 4 Hz. Trace every frame during a burst,
      // after a long gap or in the game's highest pressure tier.
      this.tracing = !traceFailed && !portal && C.game?.state === "playing" &&
        (level >= 2 || Date.now() < until || t - lastTrace >= 250 || (lastFrame && t - lastFrame >= 100));
      if (this.tracing) lastTrace = t;
      if (lastFrame) {
        const gap = t - lastFrame;
        worst = Math.max(worst, gap);
        if (gap > 33.5) over33++;
        if (gap > 66.7) over66++;
        if (gap > 100) this.profile = true;
        if (gap > 250 && t - (cooldown.gap || -1501) > 1500) {
          cooldown.gap = t;
          put("gap", { a: num(gap), b: num(C.frameWorkMs) }, true);
        }
      }
      frames++;
      lastFrame = t;
    },
  };
  if (enabled) start();
  addEventListener("storage", (e) => {
    if (e.key === enabledKey) toggle(e.newValue !== "0");
  });
  addEventListener(
    "error",
    (e) => {
      if (e.target === window) error("error", e.error, e.filename, e.lineno, e.colno);
      else if (e.target?.tagName === "SCRIPT") error("resource", null, e.target.src);
    },
    true,
  );
  addEventListener("unhandledrejection", (e) => error("reject", e.reason));
  function lifecycle(name, flag) {
    if (!enabled) return;
    if (name === "visible" || name === "show" || name === "resume") action = 0;
    else if (action < 10) action = Math.max(action, name === "hide" ? 2 : 1);
    lastFrame = lastPacket = 0;
    since = performance.now();
    frames = worst = 0;
    put(name, { a: +!!flag, b: state(C.game?.state), c: lastTitle }, true);
    if (name === "hidden" || name === "hide" || name === "freeze") send();
  }
  document.addEventListener("visibilitychange", () => lifecycle(document.hidden ? "hidden" : "visible"));
  document.addEventListener("freeze", () => lifecycle("freeze"));
  document.addEventListener("resume", () => lifecycle("resume"));
  addEventListener("pagehide", (e) => lifecycle("hide", e.persisted));
  addEventListener("pageshow", (e) => {
    if (e.persisted) lifecycle("show", true);
  });
  const buttons = [
    "playBtn",
    "newLifeBtn",
    "resumeBtn",
    "pauseMenuBtn",
    "survAgainBtn",
    "survMenuBtn",
    "loseAgainBtn",
    "loseMenuBtn",
    "portalHome",
    "escEndMenu",
  ];
  document.addEventListener(
    "click",
    (e) => {
      if (!enabled) return;
      const k = buttons.indexOf(e.target?.closest?.("button,a")?.id);
      if (k >= 0) log("intent", k, +!!e.isTrusted, state(C.game?.state));
    },
    true,
  );
  document.addEventListener("DOMContentLoaded", () => {
    if (enabled) log("dom", performance.now());
    const el = document.getElementById?.("title");
    if (el && window.MutationObserver)
      new MutationObserver(title).observe(el, {
        attributes: true,
        attributeFilter: ["style", "hidden", "class"],
      });
    title();
  });
  addEventListener("load", () => log("ready", performance.now()));
  addEventListener("online", () => {
    if (enabled) {
      log("network", 1);
      next = 0;
      send();
    }
  });
  addEventListener("offline", () => log("network", 0));
  addEventListener("focus", () => log("focus"));
  addEventListener("blur", () => log("blur"));
  try {
    if (window.PerformanceObserver?.supportedEntryTypes?.includes("longtask"))
      new PerformanceObserver((list) => {
        if (!enabled) return;
        for (const t of list.getEntries()) {
          tasks++;
          taskMs = Math.max(taskMs, t.duration);
        }
      }).observe({ type: "longtask" });
  } catch (_) {}
  setInterval(() => {
    try {
      sample();
    } catch (_) {}
  }, 250);
})();
