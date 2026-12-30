/* Crash diagnostics for the two city pages. Never serialize console text, URLs,
   user input, saves, network packets or arbitrary objects. Only numeric fields
   and fixed event names leave this tab. Keep unsent rows through abrupt exits. */
(function () {
  "use strict";
  const C = (window.CBZ = window.CBZ || {});
  const match = location.pathname.match(/\/(frontier|gang-city)\.html$/);
  if (!match || C.playLog) return;
  const game = match[1] === "frontier" ? 2 : 1;
  const target = {
    url: "https://efoltyn-game-diagnostics-default-rtdb.firebaseio.com/reports",
    pub: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAtH164ePh1zGuPmJsppsdTW37hhq6Qw49yurEi3Q5fULgZXYJs3PapNHjNHO2cOAWoBgvAwxETJkdYEJC1qEnVBmDdYKrjOmxt8NFM0KuuotYrkHJmbU2REahAcxeVVJuNSIMi1Dh4P7b7o0Gp+nvwieFd1SflSnbjxcXNPiokamretz4YEImV56nsxbB/lHNkGHB0IrSjIIReWFJcFrTf9qIMh9Y3ydXw5w3/j2ZIYQRXSGvCJ8DiPFx1BKmmnqJ7r0OI003JAiuSoymOvg0lh7HeDdVT/9BdXBNtpLHkmsw3iWgZjj8aqlnSBdrS96Co1JlWC6FopGaGcDb8xccvQIDAQAB",
  };
  const enabledKey = "cbz.helpDeveloper",
    prefix = "cbz.playlog.1.",
    mark = prefix + "last." + game;
  const local = (k, v) => {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k);
      else localStorage.setItem(k, v);
    } catch (_) {}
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
  ];
  const reasons = ["retry", "newLife", "buildChange", "newLook", "restart", "exit"];
  const allowed = new Set([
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
    ...reasons,
  ]);
  function retain() {
    if (!enabled || !dirty) return;
    local(queue, rows.length ? JSON.stringify(rows) : null);
    dirty = false;
  }
  function marker() {
    const v = JSON.stringify({ id, t: Date.now(), action, state: state(C.game?.state) });
    local(mark, v);
    try {
      sessionStorage.setItem(mark, v);
    } catch (_) {}
  }
  function put(event, data, urgent = false) {
    const r = { t: Date.now(), id, n: ++n, game, event, ...data };
    rows.push(r);
    if (rows.length > 96) rows.shift();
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
    const random = new Uint32Array(2);
    if (window.crypto?.getRandomValues) crypto.getRandomValues(random);
    id = random[0] * 0x100000 + (random[1] >>> 12) || Date.now();
    n = 0;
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
        build: C.DIAGNOSTIC_BUILD || 123001,
        navigation: ["navigate", "reload", "back_forward", "prerender"].indexOf(nav),
        discarded: +!!document.wasDiscarded,
        previous: Number.isSafeInteger(previous?.id) ? previous.id : 0,
        a: num(previous?.action),
        b: +!!same,
        c: previous ? num(Date.now() - previous.t) : -1,
        d: num(previous?.state),
      },
      true,
    );
    // Bound the offline backlog even if iOS keeps opening fresh tabs.
    const pending = keys()
      .filter((k) => k !== queue)
      .map((k) => [k, read(k)?.at?.(-1)?.t || 0])
      .sort((a, b) => b[1] - a[1]);
    pending.forEach(([k, t], i) => {
      if (i >= 5 || t < Date.now() - 86400000) local(k, null);
    });
    next = Date.now() + 1200;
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
      const old = keys().find((k) => k !== queue && read(k)?.at?.(-1)?.t < Date.now() - 1500);
      const k = old || queue;
      const pending = old ? read(k) : rows;
      if (!Array.isArray(pending) || !pending.length) {
        if (old) local(k, null);
        return;
      }
      let batch = pending.slice(0, 96);
      let data = await encode(batch);
      // Bound the ciphertext and split unusually busy periods into smaller writes.
      while (data.length > 2700 && batch.length > 1) {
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
      if (res.status !== 204) throw Error();
      if (!enabled || active !== run) return;
      // An interrupted request can be acknowledged twice. Only remove the
      // exact prefix that was acknowledged. Another tab may still be writing.
      const pendingNow = old ? read(k) : rows;
      if (pendingNow?.[0]?.id === batch[0].id && pendingNow[0].n === batch[0].n) {
        pendingNow.splice(0, batch.length);
        if (old) local(k, pendingNow.length ? JSON.stringify(pendingNow) : null);
        else {
          dirty = true;
          retain();
        }
      }
      sent = Date.now();
      failures = 0;
      next = sent + (old || rows.length >= 64 || keys().some((k) => k !== queue) ? 2000 : 12000);
    } catch (_) {
      if (!enabled || active !== run) return;
      failures = Math.min(failures + 1, 6);
      next = Date.now() + Math.min(60000, 1500 * 2 ** failures);
    } finally {
      clearTimeout(timeout);
      if (active === run) active = null;
    }
  }
  function log(event, a, b) {
    if (!enabled) return;
    if (!allowed.has(event)) return;
    const now = Date.now();
    const wait =
      event === "fire" ? 300 : event === "glass" || event === "impact" || event === "crash" ? 450 : 0;
    if (wait && now - (cooldown[event] || 0) < wait) return;
    cooldown[event] = now;
    if (event === "state") a = state(a);
    if (event === "load") a = loads.indexOf(a);
    if (event === "graphics") a = ["lost", "rebuilding", "drawing"].indexOf(a);
    const reason = reasons.indexOf(event);
    if (reason >= 0) action = 10 + reason;
    const checkpoint = event === "fire" ? now - firstFire >= 1000 : event !== "load";
    if (event === "fire" && checkpoint) firstFire = now;
    put(event, { a: num(a), b: num(b) }, checkpoint);
    if ((event === "graphics" && a === 0) || event === "loadFail" || reason >= 0) send();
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
  function sample() {
    if (!enabled || document.hidden) return;
    const now = performance.now(),
      p = C.player,
      g = C.game,
      info = C.renderer?.info;
    const mode = p?._aircraft ? 3 : p?._boat ? 2 : p?.driving ? 1 : p?.dead ? 4 : 0;
    if (mode !== lastMode && p) {
      lastMode = mode;
      log("vehicle", mode);
    }
    if (g?.state === "playing" || !C.bootComplete || C.graphicsSuspended || Date.now() - lastFlush >= 10000) {
      put("sample", {
        state: state(g?.state),
        role: +(g?.cityOrigin === "president"),
        mode,
        visible: 1,
        x: num(p?.pos?.x / 10),
        z: num(p?.pos?.z / 10),
        y: num(p?.pos?.y),
        speed: num(p?._vehicle?.speed),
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
        // Safari says nothing about memory, and it is what a phone ends the page for.
        mb: num(C.memory?.mb),
        arrays: num(C.memory?.arrays),
        card: num(C.memory?.card),
        tier: num(C.getQualityLevel?.()),
        lost: +!!C.graphicsSuspended,
      });
      lastFlush = Date.now();
      marker();
    }
    worst = frames = 0;
    since = now;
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
      active?.abort();
      active = null;
      rows = [];
      sent = failures = 0;
      for (const k of keys()) local(k, null);
      for (const k of [prefix + "last.1", prefix + "last.2"]) {
        local(k, null);
        try {
          sessionStorage.removeItem(k);
        } catch (_) {}
      }
    } else start();
  }
  C.playLog = {
    log,
    error,
    enabled: () => enabled,
    toggle,
    status: () => (!enabled ? "Off" : failures ? "Retrying" : sent ? "Connected" : "Connecting"),
    frame(t) {
      if (!enabled || document.hidden) return;
      if (lastFrame) {
        const gap = t - lastFrame;
        worst = Math.max(worst, gap);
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
    else if (action < 10) action = name === "hide" ? 2 : 1;
    lastFrame = 0;
    put(name, { a: +!!flag }, true);
    if (name === "hidden" || name === "hide" || name === "freeze") send();
  }
  document.addEventListener("visibilitychange", () => lifecycle(document.hidden ? "hidden" : "visible"));
  document.addEventListener("freeze", () => lifecycle("freeze"));
  document.addEventListener("resume", () => lifecycle("resume"));
  addEventListener("pagehide", (e) => lifecycle("hide", e.persisted));
  addEventListener("pageshow", (e) => {
    if (e.persisted) lifecycle("show", true);
  });
  setInterval(() => {
    try {
      sample();
    } catch (_) {}
  }, 1000);
})();
