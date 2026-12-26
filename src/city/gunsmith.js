/* The gun counter and workbench, shared by Gang City and Frontier.
   A preview dresses a disposable copy. Only the explicitly confirmed
   transaction can move a physical part or change a live weapon. */
(function () {
  "use strict";
  const C = window.CBZ, T = window.THREE;
  if (!C || !C.onUpdate) return;
  const g = C.game;
  const money = n => "$" + Math.round(n).toLocaleString("en-US");
  const title = id => C.weaponById(id).label;
  const slotNames = { scope: "Optic", mag: "Magazine", muzzle: "Muzzle", under: "Rail" };
  let ui = null;

  function here(S) {
    const p = C.player;
    return !!(S && !S.dead && !S.taking && S.till && !S.till.held.length &&
      g.state === "playing" && C.economyMode(g.mode) && p && !p.dead && !p.driving &&
      !C.cuffedPlayer?.on() && S.inStore(p.pos.x, p.pos.z) &&
      (S.FY == null || Math.abs(p.pos.y - S.FY) < 2.6));
  }
  function owned() {
    return C.weaponInventory.filter(id => {
      const w = C.weaponById(id);
      return w && !w.melee && C.hasWeapon(id) && C.gunModsFits("reddot", id);
    });
  }
  // Exactly one physical copy changes hands. If another of your guns is
  // wearing it, offer to move it, naming that gun before confirmation.
  function quote(S, id, slot, part) {
    if (!here(S) || !owned().includes(id) || !slotNames[slot]) return null;
    const prev = C.gunModsEquipped(id)[slot] || null;
    const q = { id, slot, part, prev, price: 0 };
    if (part && (C.gunModsSpec(part)?.slot !== slot || !C.gunModsFits(part, id))) return null;
    if (part === prev) return { ...q, action: "Fitted", blocked: true };
    if (!part) return { ...q, action: "Remove" };
    if (g.cityGunParts?.includes(part)) return { ...q, action: "Fit from box" };
    const from = owned().find(other => C.gunModsEquipped(other)[slot] === part);
    if (from) return { ...q, action: "Move from " + title(from), from };
    const shelf = S.slots.find(s => s.acc && s.modId === part && !s.held && !s.sold && !s._taking);
    if (!shelf) return { ...q, blocked: true, action: "Sold out" };
    const price = S.till.quote(shelf.price);
    if (!S.till.open()) return { ...q, price, blocked: true, action: "Counter closed" };
    if (price > g.cash) return { ...q, price, blocked: true, action: "Need " + money(price - g.cash) + " more" };
    return { ...q, action: "Buy & fit", price, shelf };
  }

  function apply() {
    const u = ui;
    if (!u || u.quote?.blocked) return;
    const q = quote(u.store, u.id, u.slot, u.part);
    const before = u.quote;
    if (!q) { close(); return; }
    if (q.blocked || q.action !== before.action || q.price !== before.price ||
        q.prev !== before.prev || q.from !== before.from || q.shelf !== before.shelf) {
      paint("Availability changed. Check the new offer."); return;
    }
    if (q.shelf && !C.cityBuyGunPart(u.store, q.shelf, q.price)) {
      paint("Purchase declined."); return;
    }
    if (q.from) C.gunModsSet(q.from, q.slot, null);
    else if (q.part && !q.shelf) g.cityGunParts.splice(g.cityGunParts.indexOf(q.part), 1);
    if (q.prev) (g.cityGunParts ||= []).push(q.prev);
    C.gunModsSet(q.id, q.slot, q.part);
    if (g.mode === "archipelago") C.islesSave?.save("gun part");
    else C.cityWorldCommit?.();
    if (!q.shelf) C.sfx?.("reload");
    choose(q.slot, q.part);
    u.note.textContent = q.prev ? C.gunModsSpec(q.prev).name + " returned to your parts box." : "Fitted to " + title(q.id) + ".";
  }

  // One still per change of fit or viewing angle. Share the game renderer
  // and read asynchronously, with no extra context or idle render loop.
  function position(model, yaw, aspect) {
    model.position.set(0, 0, 0);
    model.rotation.set(0.16, yaw, 0, "XYZ");
    model.updateMatrixWorld(true);
    const bounds = new T.Box3(), b = new T.Box3();
    model.traverseVisible(o => {
      if (!o.geometry) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      bounds.union(b.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
    });
    if (bounds.isEmpty()) return null;
    bounds.getCenter(model.position).negate();
    const size = bounds.getSize(new T.Vector3());
    const h = Math.max(size.x / aspect, size.y) * 0.56;
    const cam = new T.OrthographicCamera(-h * aspect, h * aspect, h, -h, 0.01, size.z + 4);
    cam.position.z = size.z / 2 + 2;
    return cam;
  }
  // The game authors colors as hex sRGB with legacy color management.
  // A WebGL sRGB target expects linear inputs. Convert only the preview's
  // private copies, leaving the shared live weapon materials untouched.
  function previewFinishes(model) {
    if (T.ColorManagement?.enabled !== false) return;
    const copies = new Map();
    function linear(m) {
      if (!copies.has(m)) {
        const own = m.clone();
        own.color?.convertSRGBToLinear();
        own.specular?.convertSRGBToLinear();
        own.emissive?.convertSRGBToLinear();
        copies.set(m, own);
      }
      return copies.get(m);
    }
    model.traverseVisible(o => {
      if (o.material) o.material = Array.isArray(o.material) ? o.material.map(linear) : linear(o.material);
    });
  }
  async function preview(u) {
    if (ui !== u || u.busy || !u.preview) return;
    const spec = u.preview, r = C.renderer;
    u.preview = null;
    u.busy = true;
    let rt, model;
    try {
      if (!r?.readRenderTargetPixelsAsync) throw Error("No GPU readback");
      const c = u.canvas, width = c.clientWidth || c.parentElement.clientWidth;
      const height = c.clientHeight || c.parentElement.clientHeight;
      const scale = Math.min(Math.max(1.5, window.devicePixelRatio || 1), 2, (C.isMobileDevice ? 760 : 1152) / width, 680 / height);
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      model = C.buildActorWeapon(spec.id);
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);
      model.scale.setScalar(1);
      C.gunModsDressWith(model, spec.id, spec.rec);
      const beam = model.getObjectByName("laserBeam");
      if (beam) beam.visible = false;
      previewFinishes(model);
      const cam = position(model, spec.yaw, w / h);
      if (!cam) throw Error("Empty gun");
      const scene = new T.Scene();
      const sun = new T.DirectionalLight(0xfff1df, 1.55), rim = new T.DirectionalLight(0xb4deff, 1.5);
      sun.position.set(2, 5, 4); rim.position.set(-3, 2, -2);
      scene.add(model, new T.HemisphereLight(0xe2efff, 0xa0a49d, 0.72), sun, rim);
      rt = new T.WebGLRenderTarget(w, h, { colorSpace: T.SRGBColorSpace });
      const old = r.getRenderTarget(), color = r.getClearColor(new T.Color()), alpha = r.getClearAlpha();
      try {
        r.setRenderTarget(rt);
        r.setClearColor(0, 0);
        r.clear();
        r.render(scene, cam);
      } finally {
        r.setRenderTarget(old);
        r.setClearColor(color, alpha);
      }
      const data = new Uint8Array(w * h * 4);
      await r.readRenderTargetPixelsAsync(rt, 0, 0, w, h, data);
      if (ui === u && !u.preview) {
        c.width = w; c.height = h;
        c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data.buffer), w, h), 0, 0);
        u.message.hidden = true; c.hidden = false; u.turn.hidden = false;
      }
    } catch (e) {
      if (ui === u) {
        u.canvas.hidden = true; u.turn.hidden = true;
        u.message.hidden = false;
        u.message.textContent = "Preview unavailable";
      }
    } finally {
      rt?.dispose();
      if (model) C.shopFloor.disposeTree(model);
      u.busy = false;
      if (u.preview && ui === u) requestAnimationFrame(() => preview(u));
    }
  }
  function schedule(u, rec) {
    const key = [u.id, u.angle, rec.scope, rec.mag, rec.muzzle, rec.under].join("/");
    if (u.lastView === key) return;
    u.lastView = key;
    u.preview = { id: u.id, rec, yaw: -Math.PI / 2 + [0.12, 0.85, Math.PI + 0.12, -0.85][u.angle] };
    if (!u.busy) requestAnimationFrame(() => preview(u));
  }

  function add(parent, tag, cls, label) {
    const el = document.createElement(tag);
    if (cls) el.className = "gm-" + cls;
    if (label) el.textContent = label;
    parent.appendChild(el);
    return el;
  }
  function button(parent, cls, label, fn) {
    const b = add(parent, "button", cls, label);
    b.type = "button"; b.onclick = fn;
    return b;
  }
  function detail(id, rec) {
    const s = C.gunModsStats(id, rec), w = C.weaponById(id);
    return [s.zoom + "×", Math.round(s.magMul * w.magSize) + " rd",
      Math.round(s.adsSec * 1000) + " ms",
      Math.round(s.recoilMul * 100) + "%", Math.round(s.hipSpreadMul * 100) + "%"];
  }
  function paint(message) {
    const u = ui;
    if (!u) return;
    const q = u.quote = quote(u.store, u.id, u.slot, u.part);
    if (!q) { close(); return; }
    u.cash.textContent = money(g.cash);
    const live = C.gunModsEquipped(u.id), rec = { ...live, [u.slot]: u.part };
    const part = C.gunModsSpec(u.part);
    const status = q.part === q.prev ? "Fitted" : "Preview";
    u.caption.textContent = status + "  /  " + (part?.name || "Factory");
    const a = detail(u.id, live), b = detail(u.id, rec);
    u.stats.replaceChildren();
    ["Zoom", "Capacity", "Raise", "Recoil", "Hip spread"].forEach((name, i) => {
      const cell = add(u.stats, "div");
      add(cell, "small", "", name);
      add(cell, "strong", a[i] !== b[i] ? "changed" : "", b[i]);
      add(cell, "span", "", a[i] !== b[i] ? "was " + a[i] : "");
    });
    for (const b of u.tabs.children) {
      b.setAttribute("aria-pressed", b.dataset.slot === u.slot);
    }
    for (const b of u.parts.children) {
      const id = b.dataset.part || null;
      const q2 = quote(u.store, u.id, u.slot, id);
      b.setAttribute("aria-pressed", u.part === id);
      b.children[1].textContent = q2.price ? money(q2.price) :
        q2.from ? "Move" : q2.part && !q2.blocked ? "Owned" : q2.action;
    }
    u.note.textContent = message || part?.blurb || (q.prev
      ? "Return to the factory setup. Keep the removed part in your box."
      : "Choose a part to preview it on your gun.");
    u.action.disabled = !!q.blocked;
    u.action.textContent = q.action + (q.shelf ? "   " + money(q.price) : "");
    schedule(u, rec);
  }
  function arrangeRows(u) {
    // The selected row and its neighbors stay fully readable even on a
    // short landscape screen. A swipe settles on the next whole row.
    const height = u.parts.clientHeight;
    if (!height) return;
    const rows = Math.max(1, Math.floor(height / 44));
    const size = height / rows;
    u.parts.style.setProperty("--row", size + "px");
    const index = Array.from(u.parts.children).findIndex(b => b.dataset.part === (u.part || ""));
    u.parts.scrollTop = Math.max(0, index - Math.floor(rows / 2)) * size;
  }
  function choose(slot, part) {
    const u = ui, id = u.id;
    const fits = u.catalog.filter(m => C.gunModsFits(m.id, id));
    u.slot = fits.some(m => m.slot === slot) ? slot : fits[0].slot;
    const list = fits.filter(m => m.slot === u.slot);
    u.part = list.find(m => m.id === part)?.id || C.gunModsEquipped(id)[u.slot] || null;
    for (const b of u.tabs.children) b.disabled = !fits.some(m => m.slot === b.dataset.slot);
    u.parts.replaceChildren();
    // The factory row is a way to remove the fitted part, never a purchase.
    const stock = u.slot === "scope" && C.weaponOptic(id).label;
    list.unshift({ id: null, name: stock ? "Factory · " + stock : "Factory " + slotNames[u.slot].toLowerCase() });
    for (const m of list) {
      const b = button(u.parts, "part", "", () => { u.part = m.id; paint(); });
      b.dataset.part = m.id || "";
      add(b, "span", "", m.name);
      add(b, "strong");
    }
    paint();
    arrangeRows(u);
  }
  function key(e) {
    e.stopImmediatePropagation();
    if (e.key === "Escape") { e.preventDefault(); close(); }
  }
  function close(relock) {
    const u = ui;
    if (!u) return;
    ui = null;
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("resize", u.resize);
    u.root.close?.();
    u.root.remove();
    C.cityMenuOpen = false;
    if (relock !== false && !C.touchMode && g.state === "playing" && !C.player.dead) C.requestLock?.();
  }
  function open(store, id, part) {
    if (ui || C.cityMenuOpen || C.invOpen || !here(store)) return false;
    const guns = owned();
    if (!guns.length) { C.city.note("Buy a gun at the counter before fitting parts.", 2.5); return false; }
    const root = add(document.body, "dialog");
    root.id = "city-gunsmith";
    root.setAttribute("aria-label", "Customize your gun");
    const u = ui = { root, store, catalog: C.gunModsCatalog(), angle: 0 };
    C.cityMenuOpen = true;
    for (const k in C.keys) C.keys[k] = false;
    if (document.pointerLockElement) document.exitPointerLock?.();
    for (const event of ["pointerdown", "pointermove", "pointerup", "mousedown", "mouseup", "touchstart", "touchmove", "touchend", "wheel", "click"]) {
      root.addEventListener(event, e => e.stopPropagation());
    }
    window.addEventListener("keydown", key, true);
    root.oncancel = e => { e.preventDefault(); close(); };
    const head = add(root, "header", "head");
    add(head, "h2", "", "Gunsmith");
    u.cash = add(head, "strong");
    const exit = button(head, "close", "×", () => close());
    exit.setAttribute("aria-label", "Close");
    const left = add(root, "section", "left");
    const gunsEl = add(left, "select", "guns");
    gunsEl.dataset.gun = "";
    gunsEl.setAttribute("aria-label", "Your guns");
    for (const gun of guns) add(gunsEl, "option", "", title(gun)).value = gun;
    const requested = [id, C.currentWeaponId, ...guns].filter(x => guns.includes(x));
    u.id = gunsEl.value = requested.find(x => part && C.gunModsFits(part, x)) || requested[0];
    gunsEl.onchange = () => { u.id = gunsEl.value; choose(u.slot, u.part); };
    const stage = add(left, "div", "stage");
    u.canvas = add(stage, "canvas");
    u.message = add(stage, "div", "message", "Preparing preview…");
    const info = add(left, "div", "info");
    u.caption = add(info, "strong", "caption");
    u.turn = button(info, "turn", "Rotate ↻", () => { u.angle = (u.angle + 1) % 4; schedule(u, { ...C.gunModsEquipped(u.id), [u.slot]: u.part }); });
    u.stats = add(left, "div", "stats");
    const right = add(root, "section", "right");
    u.tabs = add(right, "div", "tabs");
    for (const slot of C.gunModsBench.slots) {
      const b = button(u.tabs, "tab", slotNames[slot], () => choose(slot));
      b.dataset.slot = slot;
    }
    u.parts = add(right, "div", "parts");
    u.note = add(right, "p", "note");
    u.note.setAttribute("aria-live", "polite");
    u.action = button(right, "fit", "", apply);
    u.action.dataset.action = "fit";
    if (root.showModal) root.showModal(); else root.setAttribute("open", "");
    choose(C.gunModsSpec(part)?.slot || "scope", part);
    if (part && C.gunModsSpec(part) && !C.gunModsFits(part, u.id)) {
      u.note.textContent = C.gunModsSpec(part).name + " doesn't fit any of your guns.";
    }
    u.resize = () => {
      u.lastView = null;
      arrangeRows(u);
      schedule(u, { ...C.gunModsEquipped(u.id), [u.slot]: u.part });
    };
    window.addEventListener("resize", u.resize);
    return true;
  }
  // The world keeps running, including the shopkeeper's shift and the
  // restock timer. A blocked offer may become available while browsing.
  C.onAlways(38.5, dt => {
    if (!ui) return;
    if (!here(ui.store) || !C.hasWeapon(ui.id)) { close(false); return; }
    ui.check = (ui.check || 0) + dt;
    if (ui.check < .4 || !ui.quote?.blocked || ui.quote.prev === ui.part) return;
    ui.check = 0;
    const q = quote(ui.store, ui.id, ui.slot, ui.part);
    if (!q || q.action !== ui.quote.action || q.price !== ui.quote.price) paint();
  });
  C.cityGunsmith = { open, close };
})();
