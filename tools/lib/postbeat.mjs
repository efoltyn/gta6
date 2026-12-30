// The stand-in for city/occupy.js cityPostBeat and cityCarAhead in a check whose own cityPostNpc makes a man at once: nobody has to wait.
export function postBeat(C) {
  const at = (key, x, z, o) => C.cityPostNpc(x, z, o);
  C.cityPostBeat = Object.assign(at, { making: () => false, ahead: () => true, now: at });
  C.cityCarAhead = () => true;
}
