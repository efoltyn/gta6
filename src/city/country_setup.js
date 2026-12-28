// One title-session draft. Commit after origins has selected its ledger.
// A guest's draft must never rename the host's world.
(function(C) {
  "use strict";
  const F = C.flags, g = C.game;
  if (!F) return;
  const key = C.FRONTIER ? "cbz.frontier.charter" : "cbz.city.charter";
  const copy = x => JSON.parse(JSON.stringify(x));
  const clean = x => typeof x === "string" ? Array.from(x.normalize("NFC")
    .replace(/[^\p{L}\p{M}\p{N} .’'(),-]/gu,"").replace(/ +/g," ").trim()).slice(0,44).join("") : "";
  let remote = null;
  const name = id => remote ? remote[id] || "" : g.cityWorld?.countryNames?.[id] || "";
  const home = "republic";
  const title = id => name(id) || F.NATIONS[id]?.name || C.polity?.get(id)?.name || id;
  function ids() {
    if (C.FRONTIER) return (C.frontier?.places || [null]).map((_,i)=>i ? "frontier"+i : home).concat("kesh");
    return F.ids().filter(id=>!id.startsWith("frontier") && /^\w+$/.test(id));
  }
  const original = new Map();
  function syncNames() {
    for (const id of ids()) {
      const rec = C.FRONTIER && id.startsWith("frontier") ? null : C.polity?.get(id), def = F.NATIONS[id];
      const data = C.COUNTRIES?.find(country=>country.id === id);
      const label = name(id);
      if (!original.has(id)) original.set(id,def?.name || rec?.name || id);
      const fallback = C.FRONTIER && id!=="kesh" && C.frontier?.realm ? C.frontier.realm.name(id===home?0:+id.slice(8)) : original.get(id);
      for (const item of [rec,data,def]) if (item) item.name = label || fallback;
    }
  }
  // Validate remote designs against the local painter. Never send texture
  // data or let a peer set unbounded counts in the stripe and emblem loops.
  const color = s=>typeof s==="string" && /^#[0-9a-f]{6}$/i.test(s);
  const unit = x=>Number.isFinite(x) && x>=0 && x<=1;
  function design(id,d) {
    if (!d || typeof d!=="object" || !Array.isArray(d.colors) || d.colors.length<2 ||
        d.colors.length>4 || !d.colors.every(color)) return null;
    const def=F.NATIONS[id], kind=d.emblem?.kind || "none";
    if (!F.LAYOUTS.includes(d.layout) && (!def || def.layout!==d.layout)) return null;
    if (!F.EMBLEMS.includes(kind) && def?.emblem?.kind!==kind) return null;
    const emblem={kind}, out={layout:d.layout,colors:d.colors.slice(),emblem};
    for (const k of ["color","color2","color3"]) if (color(d.emblem?.[k])) emblem[k]=d.emblem[k];
    if (Number.isInteger(d.emblem?.n) && d.emblem.n>0 && d.emblem.n<=48) emblem.n=d.emblem.n;
    if (Array.isArray(d.emblem?.at) && d.emblem.at.length===3 && d.emblem.at.every(unit)) emblem.at=d.emblem.at.slice();
    for (const k of ["stripes","cantonStripes","points"]) if (Number.isInteger(d[k]) && d[k]>0 && d[k]<=48) out[k]=d[k];
    if (unit(d.cantonW)) out.cantonW=d.cantonW;
    if (Array.isArray(d.bands) && d.bands.length===3 && d.bands.every(v=>unit(v) && v>0)) out.bands=d.bands.slice();
    return out;
  }
  function snapshot() {
    const names={}, flags={};
    for(const id of ids()){
      const n=name(id), flag=F.custom(id);
      if(n) names[id]=n;
      if(flag) flags[id]=flag;
    }
    return {names,flags};
  }
  function receive(data) {
    if (data && !C.net?.guest?.()) return;
    const names={},flags={};
    if(data) for(const id of ids()){
      const n=clean(data.names?.[id]), flag=design(id,data.flags?.[id]);
      if(n) names[id]=n;
      if(flag) flags[id]=flag;
    }
    remote = data ? names : null;
    F.guestDesigns(data ? flags : null);
    syncNames();
  }
  let memory;
  function pending() {
    if (memory) return memory;
    try {
      const data=JSON.parse(sessionStorage.getItem(key));
      if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch (_) {}
    return {};
  }
  function stage(changes) {
    memory = copy(changes);
    try { sessionStorage.setItem(key,JSON.stringify(memory)); } catch (_) {}
  }
  function start(origin) {
    if (!g.cityWorld || C.net?.guest?.()) return;
    F.hydrate();
    const draft = pending();
    if (origin === "president") {
      for (const id of ids()) {
        const row = draft[id];
        if (!row) continue;
        if (row.reset && g.cityWorld.countryNames) delete g.cityWorld.countryNames[id];
        const n = clean(row.name);
        if (n) (g.cityWorld.countryNames ||= {})[id] = n;
        if (row.reset && !row.flag) F.setCustom(id,null,true);
        const flag=design(id,row.flag);
        if (flag) F.setCustom(id,flag,true);
      }
    }
    memory = null;
    try { sessionStorage.removeItem(key); } catch (_) {}
    syncNames();
    C.net?.syncCountries?.();
  }
  function rename(id) {
    if (C.net?.guest?.() || !g.cityWorld || id !== F.home() || !C.presidency?.status?.()?.seat) return;
    const n = clean(window.prompt("Country name",title(id)));
    if (!n) return;
    (g.cityWorld.countryNames ||= {})[id] = n;
    syncNames();
    C.cityWorldCommit?.();
    C.net?.syncCountries?.();
    C.city?.note?.(n,3);
  }
  function open() {
    if (g.mode !== "city" || g.state !== "title" || g.cityOrigin !== "president" || document.getElementById("nationEditor")) return;
    const changes = copy(pending()), dlg = document.createElement("dialog");
    dlg.id="nationEditor";
    dlg.setAttribute("aria-labelledby","nationTitle");
    dlg.innerHTML='<header><h2 id="nationTitle">Presidential setup</h2><button data-close>Cancel</button></header>'+
      '<main><label>Country<select data-which></select></label><figure><canvas width="600" aria-label="National flag"></canvas></figure>'+
      '<label>Country name<input type="text" maxlength="44" autocomplete="off" spellcheck="false"></label>'+
      '<section><label>Pattern<select data-layout></select></label><label>Emblem<select data-emblem></select></label></section>'+
      '<div data-colors></div></main><footer><button data-reset>Restore original</button><button data-save>Save countries</button></footer>';
    const el = selector=>dlg.querySelector(selector), which = el("[data-which]"), input = el("input"),
      layout = el("[data-layout]"), emblem = el("[data-emblem]"), box = el("[data-colors]"), canvas = el("canvas");
    const labels = {"tricolour-v":"Vertical bands","tricolour-h":"Horizontal bands","stripes-canton":"Stars and stripes",
      "nordic":"Nordic cross","hoist-triangle":"Triangle","serrated-hoist":"Serrated edge",
      "triband-fimbriated":"Edged bands","centred-disc":"Center disc"};
    const label = s=>labels[s] || (s.charAt(0).toUpperCase()+s.slice(1)).replace(/-/g," ");
    function options(sel,choices,active) {
      sel.replaceChildren();
      for (const id of new Set([...choices,active])) sel.add(new Option(label(id),id));
      sel.value=active;
    }
    const base = id=> C.flags.NATIONS[id] || F.designFor(id);
    const ledger = C.cityWorldEnsure?.() || g.cityWorld;
    const display = id=>changes[id]?.name || (changes[id]?.reset ? original.get(id) : ledger?.countryNames?.[id]) || title(id);
    for (const id of ids()) {
      if (!original.has(id)) original.set(id,base(id).name || title(id));
      which.add(new Option((id===home?"Home · ":"")+display(id),id));
    }
    let id, flag;
    const edit = ()=>(changes[id] ||= {});
    function draw() {
      canvas.height = Math.round(600 * F.ratioOf(id)[0]/F.ratioOf(id)[1]);
      F.paint(canvas.getContext("2d"),flag,canvas.width,canvas.height);
    }
    function swatches() {
      box.replaceChildren();
      const colors=flag.colors;
      function swatch(text,src,prop) {
        const item=document.createElement("label"), pick=document.createElement("input");
        pick.type="color"; pick.value=src[prop] || "#f4f1e8";
        item.textContent=text;
        pick.oninput=()=>{src[prop]=pick.value;edit().flag=flag;draw();};
        item.appendChild(pick); box.appendChild(item);
      }
      colors.forEach((_,i)=>swatch("Band "+(i+1),colors,i));
      if (flag.emblem.kind!=="none") swatch("Emblem",flag.emblem,"color");
    }
    function load() {
      id=which.value;
      const row=changes[id];
      input.value=display(id);
      flag=copy(row?.flag || (row?.reset ? base(id) : ledger?.flags?.custom?.[id] || F.designFor(id)));
      flag.emblem ||= {kind:"none"};
      options(layout,F.LAYOUTS,flag.layout); options(emblem,F.EMBLEMS,flag.emblem.kind);
      swatches();draw();
    }
    input.oninput=()=>{edit().name=clean(input.value);which.selectedOptions[0].text=(id===home?"Home · ":"")+display(id);};
    which.onchange=load;
    layout.onchange=()=>{
      flag={layout:layout.value,emblem:flag.emblem,colors:flag.colors.slice(0,3)};
      while(flag.colors.length<3) flag.colors.push(F.PALETTES[0][flag.colors.length]);
      if (flag.layout==="triband-fimbriated") flag.colors.push("#f4f1e8");
      edit().flag=flag;swatches();draw();
    };
    emblem.onchange=()=>{flag.emblem={kind:emblem.value,color:flag.emblem.color || "#e2b22f"};edit().flag=flag;swatches();draw();};
    el("[data-reset]").onclick=()=>{
      changes[id]={reset:true};load();
      which.selectedOptions[0].text=(id===home?"Home · ":"")+display(id);
    };
    el("[data-save]").onclick=()=>{
      stage(changes);
      const btn=document.querySelector("#customizeCountry span");
      if (btn) btn.textContent="Country · "+display(home);
      dlg.close();
    };
    el("[data-close]").onclick=()=>dlg.close();
    dlg.addEventListener("close",()=>dlg.remove(),{once:true});
    for (const event of ["keydown","touchstart","touchmove","touchend","touchcancel"])
      dlg.addEventListener(event,e=>e.stopPropagation(),{passive:true});
    document.body.appendChild(dlg);
    load(); dlg.showModal();
  }
  C.countrySetup={open,rename,name,start,stage,ids,snapshot,receive,hasDraft:()=>Object.keys(pending()).length>0};
})(window.CBZ);
