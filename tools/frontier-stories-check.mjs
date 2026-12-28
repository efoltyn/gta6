#!/usr/bin/env node
// Plain Node. Pass an optional portal build directory to check the shipped pages.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";

const read = f => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const html = read("index.html"), state = read("src/systems/state.js"), registry = read("src/city/origins.js");
const picker = state.slice(state.indexOf("  function refreshContinue("),state.indexOf("  function setState(")) +
  state.slice(state.indexOf("  const originButtons ="), state.indexOf("  function bindButton("));
const expected = ["exec", "pilot", "president", "hustler", "debtor", "wick"];
const city = ["contract", "exec", "pilot", "racer", "captain", "president", "hustler", "debtor", "wick", "barfly", "tenant", "random"];
const cards = source => [...source.matchAll(/data-origin="(\w+)"><b>([^<]+)<\/b>/g)].map(m => ({ id: m[1], name: m[2] }));
function checkMarkup(body, frontier) {
  assert.doesNotMatch(body, /class="(?:story-place|hub-kicker|sub)"|class="controls-note"/);
  assert.deepEqual(cards(body).map(c => c.id), frontier ? expected : city);
  assert.equal((body.match(/id="originSelect"/g) || []).length, 1);
  if (frontier) {
    assert.doesNotMatch(body, /The Executive|GANG <span|Roll The Dice/);
  }
}
function title(frontier) {
  const templates = {};
  for (const [, id, content] of html.matchAll(/<template id="(frontierIntro|cityIntro)">([^]*?)<\/template>/g)) {
    templates[id] = { content, remove() { delete templates[id]; } };
  }
  let body;
  const document = { getElementById: id => templates[id], currentScript: { before(x) { body = x; } },
    body: { classList: { contains: cls => frontier && cls === "frontier-boot" } } };
  vm.runInNewContext(html.match(/<script id="chooseIntro">([^]*?)<\/script>/)[1], { document });
  assert.deepEqual(templates, {});
  checkMarkup(body, frontier);
  return cards(body);
}
const frontierCards = title(true), cityCards = title(false);
if (process.argv[2]) {
  for (const slug of ["frontier", "gang-city"]) {
    const body = readFileSync(join(process.argv[2], slug + ".html"), "utf8");
    const top=body.indexOf('<div id="title"'), end=body.indexOf('<div id="pause"');
    assert(top>=0 && end>top);
    const title=body.slice(top,end);
    checkMarkup(title, slug === "frontier");
    assert.match(title, /class="title-actions"[^]*?id="portalHome"/);
    assert.equal((body.match(/id="portalHome"/g)||[]).length,1);
    assert.doesNotMatch(body, /id="chooseIntro"|id="frontierIntro"|id="cityIntro"/);
  }
}
function test(frontier, save, early) {
  const children = {}, handlers = [], rows = frontier ? frontierCards : cityCards;
  const element = () => ({
    style: {}, children: [], classList: { toggle() {} }, getAttribute() { return null; },
    appendChild(e) { this.children.push(e); return e; }, addEventListener(type, fn) { this[type] = fn; },
  });
  const buttons = rows.map(({ id }) => ({ ...element(), dataset: { origin: id }, querySelector(sel) {
    assert.equal(sel, "span");
    return this.children[0];
  } }));
  const document = {
    querySelectorAll: () => buttons, createElement: element, body: { appendChild(e) { children[e.id] = e; } },
    getElementById: id => children[id] ||= element(), addEventListener(type, fn) { if (type === "keydown") handlers.push(fn); },
  };
  const play = document.getElementById("playBtn"); play.textContent = "Play";
  const ledger = { version: 2, originPlayed: true, origin: save, cash: 341 };
  const localStorage = { getItem: key => key === (frontier ? "CBZ_FRONTIER_WORLD_V2" : "CBZ_CITY_WORLD_V2") ? JSON.stringify(ledger) : null };
  const g = { mode: "city", state: "playing", cityWorld: ledger };
  const CBZ = { FRONTIER: frontier, game: g, CONFIG: {}, CITY: {}, onUpdate() {}, player: {}, cityWorldEnsure: () => ledger };
  const win = { g, CBZ, document, localStorage, console }; win.window = win;
  vm.createContext(win);
  vm.runInContext(picker, win, { filename: "state.js:picker" });
  if (early) buttons.find(b => b.dataset.origin === early).click();
  vm.runInContext(registry, win, { filename: "origins.js" });
  const want = early || (rows.some(c => c.id === save) ? save : "exec");
  win.refreshContinue(true);
  assert.equal(g.cityOrigin, want);
  assert.equal(play.textContent, early ? "Play" : "Continue");
  CBZ.cityOriginMarks(); CBZ.cityOriginMarks();
  if (want === save) {
    const active = buttons.find(b => b.dataset.origin === want);
    assert.equal(active.children.length, 1); assert.equal(active.children[0].textContent, "$341");
  }
  for (const h of handlers) h({ key: "u", preventDefault() {} });
  const wheel = children.originWheel.innerHTML;
  assert.doesNotMatch(wheel, /their story begins|Everyone keeps their own|<br>/);
  const live = [...wheel.matchAll(/data-char='(\w+)'/g)].map(m => m[1]).sort();
  assert.deepEqual(live, rows.map(c => c.id).sort());
  if (frontier) {
    for (const row of rows) assert.ok(wheel.includes("<b>" + row.name + "</b>"), row.name);
    assert.doesNotMatch(wheel, /The Executive|The Racer|Roll The Dice/);
    for (const id of city.filter(x => !expected.includes(x))) {
      assert.equal(CBZ.cityOriginNormalize(id), "exec");
      assert.equal(CBZ.citySwitchLedger(id), false);
    }
  }
  for (const b of buttons) {
    b.click();
    assert.equal(g.cityOrigin, b.dataset.origin);
    assert.equal(children.originPlaneWrap.style.display === "", g.cityOrigin === "pilot");
  }
  assert.ok(children.originPlaneSelect.children.length >= 8);
}
for (const id of expected) test(true, id);
test(true, "captain");
test(true, "pilot", "wick");
for (const id of city.filter(id => id !== "random")) test(false,id);
test(false, "president", "captain");
console.log("PASS Frontier and Gang City rosters, picker clicks, aircraft, six saved starts, early pick and in-game switcher" + (process.argv[2] ? ", packaged HTML" : ""));
