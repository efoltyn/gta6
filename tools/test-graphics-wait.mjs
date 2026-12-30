// Fake only the DOM, browser timer and WebGL context notifications.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const handlers = {},
  timers = [],
  buttons = [],
  events = [];
let restarts = 0;
const C = {
  renderer: { domElement: { addEventListener: (k, f) => (handlers[k] = f) } },
  game: { mode: "city", state: "playing" },
  playLog: { log: (...args) => events.push(args) },
  sameSpot: {
    leave() {
      restarts++;
    },
  },
};
const document = {
  querySelector() {},
  addEventListener() {},
  body: { appendChild() {} },
  createElement(t) {
    const node = { style: {}, appendChild() {} };
    if (t === "button") buttons.push(node);
    return node;
  },
};
vm.runInNewContext(readFileSync(new URL("../src/systems/glcontext.js", import.meta.url), "utf8"), {
  window: { CBZ: C },
  document,
  performance,
  setTimeout: (f) => f(),
  setInterval: (f) => timers.push(f),
  clearInterval(id) { timers[id - 1] = () => {}; },
  queueMicrotask: (f) => f(),
});
function wait() {
  handlers.webglcontextlost({ preventDefault() {} });
  for (let i = 0; i < 90; i++) timers.at(-1)();
  assert.equal(C.graphicsSuspended, true);
  assert.equal(restarts, 0);
}
wait();
assert.equal(events.at(-1)[1], "waiting");
handlers.webglcontextrestored();
C.graphicsFirstFrame();
buttons[0].onclick();
assert.equal(restarts, 0);
assert.equal(C.graphicsSuspended, false);
wait();
buttons[1].onclick();
buttons[1].onclick();
assert.equal(restarts, 1);
assert.equal(events.at(-1)[0], "contextRetry");
console.log("Prolonged context interruption, late restoration and explicit retry passed");
