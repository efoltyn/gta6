// CBZ.steps / CBZ.stepped as config.js has them, for a check that runs a source file without it: work done in pieces, run to its end
export const steps = (gen) => {
  const run = function (...a) { const it = gen.apply(this, a); let r; do r = it.next(); while (!r.done); return r.value; };
  run.steps = function (...a) { return gen.apply(this, a); };
  return run;
};
export const stepped = function* (fn, self, args) { return fn.steps ? yield* fn.steps.apply(self, args || []) : fn.apply(self, args || []); };
