// A saved build is two bounded measurements. Derive both local and remote
// body proportions from those measurements, never from peer-supplied stats.
(function(C) {
  "use strict";
  const key = C.FRONTIER ? "cbz.frontier.size.v1" : "cbz.city.size.v1";
  const valid = a => Array.isArray(a) && a.length === 2 &&
    a.every(i => Number.isInteger(i) && i >= 0 && i <= 20);
  function calculate(a) {
    const [i,j] = valid(a) ? a : [10,10];
    const h = (i-10)/10, w = (j-10)/10;
    const height = 1 + .12*h, weight = 1 + (w < 0 ? .3 : .5)*w;
    const power = .22*h + .78*w, load = .28*h + .72*w;
    const strength = 1 + power*(power < 0 ? .28 : .35);
    const speed = 1 - load*(load < 0 ? .15 : .2);
    const mass = weight / (height * height);
    const physique = mass < .84 ? "slim" : mass < .94 ? "athletic" :
      mass < 1.09 ? "average" : mass < 1.24 ? "muscular" : mass < 1.42 ? "big" : mass < 1.66 ? "stocky" : "heavy";
    return Object.freeze({height,weight,speed,strength,physique});
  }
  let saved = [10,10], draft;
  if (!C.game?.mode || C.game.mode === "city") {
    try {
      const data = JSON.parse(localStorage.getItem(key));
      if (valid(data)) saved = data;
    } catch (_) {}
  }
  const base = calculate(saved);
  // In play, stats() and the rig stay on the same immutable profile until
  // the editor's reload. Sliding a control only changes the preview.
  C.careerBuild = {
    indices: () => saved.slice(),
    stats: a => a == null ? base : calculate(a),
    preview() {
      const {height,physique} = calculate(draft || saved);
      return {stature:height,physique};
    },
    mount() {
      const div = document.getElementById("careerBuild");
      if (!div) return;
      draft = saved.slice();
      div.innerHTML = '<label>Height<output></output><input type="range" min="0" max="20" step="1" aria-label="Height"></label>'+
        '<label>Weight<output></output><input type="range" min="0" max="20" step="1" aria-label="Weight"></label>'+
        '<div>Speed <b></b><meter min="0" max="1.15"></meter></div><div>Strength <b></b><meter min="0" max="1.35"></meter></div>'+
        '<small>Taller players reach farther. More weight adds power and costs speed.</small>';
      const sliders = div.querySelectorAll("input"), values = div.querySelectorAll("output");
      const numbers = div.querySelectorAll("b"), meters = div.querySelectorAll("meter");
      function update() {
        const t = calculate(draft), cm = Math.round(t.height*182), kg = Math.round(t.weight*80);
        const inch = Math.round(cm/2.54);
        values[0].textContent = Math.floor(inch/12)+"′ "+inch%12+"″ · "+cm+" cm";
        values[1].textContent = Math.round(kg*2.20462)+" lb · "+kg+" kg";
        sliders.forEach((s,i)=>s.setAttribute("aria-valuetext",values[i].textContent));
        [t.speed,t.strength].forEach((v,i)=>{
          meters[i].value = v;
          numbers[i].textContent = Math.round(100*v)+"%";
        });
      }
      sliders.forEach((s,i)=>{
        s.value = draft[i];
        s.addEventListener("input",()=>{draft[i] = Number(s.value); update();});
      });
      update();
    },
    save() {
      if (!valid(draft)) return false;
      try { localStorage.setItem(key,JSON.stringify(draft)); return true; }
      catch (_) { return false; }
    }
  };
})(window.CBZ);
