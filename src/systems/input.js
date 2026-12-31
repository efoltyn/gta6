/* ============================================================
   systems/input.js — keyboard state map, and THE ONE ANSWER to
   "is there a physical keyboard?"

   HAS A KEYBOARD: <html class="has-kbd">. CSS keys every keyboard-only hint off
   that class (the hotbar's slot digits, css/inventory.css), JS reads
   CBZ.hasKeyboard(). (Not "kbd": css/screens.css's .kbd is the title's key
   cap chip, and on <html> it turned the whole page into one.) It is on when:
     · the primary pointer is a mouse/trackpad that hovers
       (hover:hover and pointer:fine) — a desktop, a laptop;
     · or the first REAL key arrives: a trusted keydown that did not come
       from typing into a field (an iPad's on-screen keyboard only opens
       over a field; Android's soft keys report "Unidentified"/229).
       That is how an iPad with a keyboard case gets its hints.
   A phone or tablet with only a finger never sees it.

   DIGITS: CBZ.digitKey(e) -> 1..9 for the top row or the numpad, else 0.
   It reads e.code (Digit1..Digit9 / Numpad1..Numpad9), the physical key, so
   Shift+1 ("!") on a Mac, AZERTY ("&") and every other layout still mean 1.
   Cmd/Ctrl+digit belongs to the browser (tab switching) and reads as 0.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const keys = {};

  /* ---------------- physical keyboard ---------------- */
  const root = document.documentElement;
  let hasKbd = false, keySeen = false;
  function setKbd(on) {
    if (on === hasKbd) return;
    hasKbd = on;
    if (root && root.classList) root.classList.toggle("has-kbd", on);
  }
  let mq = null;
  try { mq = window.matchMedia ? window.matchMedia("(hover: hover) and (pointer: fine)") : null; } catch (e) { mq = null; }
  if (mq && mq.matches) setKbd(true);
  if (mq) {
    const onChange = function () { setKbd(keySeen || mq.matches); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
  function editable(t) {
    return !!(t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable));
  }
  function realKey(e) {
    if (!e.isTrusted || editable(e.target)) return false;
    if (e.keyCode === 229 || e.key === "Unidentified" || e.key === "Process") return false;
    return true;
  }
  CBZ.hasKeyboard = function () { return hasKbd; };

  /* ---------------- a letter typed into a field is that field's ----------------
     Every hotkey in the game listens on the window, and most never asked who the key was for: P opened
     the phone in the middle of a name, N and T were eaten, chat walked you about. So a listener for keys
     on the window or the document does not hear a printing key that is going into a text field. Enter,
     Escape, Tab and the arrows still reach everybody, and so does every key coming up. */
  const TEXT = /^(?:text|search|password|email|url|tel|number|)$/i;
  const writes = (t) => !!(t && (t.isContentEditable || t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && TEXT.test(t.getAttribute("type") || ""))));
  CBZ.typing = (e) => !!(e && e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && writes(e.target));
  if (typeof document !== "undefined" && typeof window !== "undefined") for (const W of [window, document]) {
    const add = W.addEventListener, cut = W.removeEventListener, deaf = new WeakMap(); if (!add || !cut) continue;
    const keyed = (type, fn) => (type === "keydown" || type === "keypress") && fn;
    W.addEventListener = function (type, fn, o) {
      if (!keyed(type, fn)) return add.call(W, type, fn, o);
      let f = deaf.get(fn); if (!f) deaf.set(fn, f = function (e) { if (CBZ.typing(e)) return; return typeof fn === "function" ? fn.call(this, e) : fn.handleEvent(e); });
      return add.call(W, type, f, o);
    };
    W.removeEventListener = function (type, fn, o) { return cut.call(W, type, (keyed(type, fn) && deaf.get(fn)) || fn, o); };
  }

  /* ---------------- behind the pause card ----------------
     The world may go on behind it (systems/state.js), so nothing that is not meant for the
     card or the settings reaches the game. Escape does (it takes the card away), and
     so does whatever is let go. */
  const CARDS = "#pause, #settingsPanel, dialog, input, textarea";
  for (const type of ["keydown", "keypress", "mousedown", "pointerdown", "touchstart", "wheel"]) addEventListener(type, function (e) {
    if (!CBZ.pauseUp || e.key === "Escape") return;
    if (e.target && e.target.closest && e.target.closest(CARDS)) { if (/^key/.test(type)) e.stopPropagation(); return; }
    e.stopImmediatePropagation();
  }, true);

  /* ---------------- digits ---------------- */
  const DIGIT_RE = /^(?:Digit|Numpad)([1-9])$/;
  CBZ.digitKey = function (e) {
    if (!e || e.metaKey || e.ctrlKey) return 0;
    const m = DIGIT_RE.exec(e.code || "");
    if (m) return +m[1];
    // no code (synthetic events, very old engines): fall back to the character
    const k = e.key;
    return typeof k === "string" && k.length === 1 && k >= "1" && k <= "9" ? +k : 0;
  };

  /* ---------------- key state map ---------------- */
  addEventListener("keydown", (e) => {
    if (!keySeen && realKey(e)) { keySeen = true; setKbd(true); }
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k === " ") e.preventDefault();
  });
  addEventListener("keyup", (e) => { keys[e.key.toLowerCase()] = false; });
  // (let go somewhere else, it never comes up here)
  addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

  CBZ.keys = keys;
})();
