# Multiplayer latency

Branch `cloud/net-latency`; base `81eb6c7`.

## Changed
- `src/net/net.js:603` Own place is sent after own movement (order 11.9), not after the crowd (52.1). Later pushes, throws and aircraft still go at the end.
- `net.js:401` Joining while the page loads left others drawn up to 0.65 s late for 20 s. The clock now corrects at once.
- `net.js:422` On foot, up to 80 ms of travel time is made up for (was 50).
- `net.js:451` A health word no longer zeroes a runner's pace.
- `src/systems/fpsmode.js:5315`, `netactors.js:704` Rounds land between pictures on moving players too, where the next picture would draw them.
- `src/net/rooms.js:554` Falls, volleys, rockets, round ends: second copy on the unordered line 18 ms later.
- `rooms.js:1569` Slow frames were taken for a full line, which switched spare copies off (6 false reports in 10 s on a perfect line).
- `src/net/netseen.js:580` Passers-by's shots go out with their step (was a 45 ms wait).
- `src/net/networld.js:1259` World age allows for its later sending.

## Numbers
Two real desktop pages, Gang City, local broker, UDP relay 50 ms + 0-20 jitter, 2 % loss with bursts; 25 s each, one run a side. p50/p90/p99, before > after:

| | host seen by guest | guest seen by host |
|---|---|---|
| place heard, foot, ms | 87/108/159 > 66/82/159 | 81/107/362 > 75/103/213 |
| off, foot, cm | 15/49/83 > 6/30/74 | 17/43/97 > 5/24/93 |
| drawn late, foot p50 | 40 > 20 ms | 40 > 30 ms |
| drawn late, car p50 | 30 > 10 ms | 30 > 30 ms |

Bytes: foot about 93 > 87 kbit/s each way (noise).

Plain Node, fake clock:
- `bench.mjs`, 75 ms line: opponent 44 > 16 ms late, mean error 21.9 > 13.4 cm. Three phones: 148 > 108 ms; unevenness 0.83 > 0.91.
- 12,000 falls, 2 % loss: p95 160 > 75, p98 251 > 85 ms, p99 unchanged; 69 > 108 bytes each.

Tools: `tools/net/live.mjs --line`, `tools/net/lag.mjs`.

## Unchecked
- Live: Frontier, phone, 25 ms line, three players. The 80 ms line ran after only. Runs were stopped on the new rule.
- Gain of early landing and of the 45 ms wait: too few samples.
- Final keys-only commit and a release build were not run in a browser.

## Checks
The `test-net-*` files run passed, except one case in `test-net-return` (host page killed), which fails on the base too. Not run: `test-net-browser`, `test-net-shot-driver`. Expectations changed on purpose: `duel-cover`, `state-group`, `seen` (stricter), `motion` (added).

## Left
Seat keeping, comeBack, ownTown untouched. A long frame still delays what arrives during it. Car requests stay ordered.
