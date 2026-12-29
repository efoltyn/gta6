/* ============================================================
   net/netvoice.js — TALKING. Whoever is near you in the world hears
   you, from where you stand, quieter with distance, gone past 52 m.

   ONE WAY FOR EVERY KIND OF PLAY. The voice goes over the line the game
   itself is played on (net.send: a server's socket, a room's data
   channel, two iPhones without internet), as small frames beside the
   places and the shots. It used to be a second net of its own, WebRTC
   from everybody to everybody, which had to find its own way through
   both routers and stayed silent where it did not; if you see each
   other you hear each other now, and nothing has to be laid when
   somebody joins, leaves or comes back.

   A frame is 40 ms of speech at 16 kHz in 4 bits a sample (IMA ADPCM):
   324 bytes, 12 KB a second in text, sent only while there is speech in
   it. {t:"voice", k: number, b: base64}. The relay hands it to those
   within earshot (server/server.js, rooms.js) and drops it on a line
   that is behind: an old word is worth nothing.

   The microphone is asked for by the first press on Talk (Y), or on Call
   and Answer, never at the join. Off is off: the track is stopped and the
   browser's own red dot goes out.

   ON THE TELEPHONE (net/netphone.js) the same frames go to him alone as well,
   from anywhere, and sound as a telephone does; who stands beside you hears
   your half of it.
     CBZ.netVoice.toggle()     .on     .loud(id) 0..1, what is heard of him now
       .open() under the finger that calls   .phone(id | null)   .hear(id, k, b, true)
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ || !window.CBZ.net) return;
  const CBZ = window.CBZ, net = CBZ.net, g = CBZ.game;
  const HEAR = 52, NEAR = 3.5;

  /* both ends run on the sound thread: a long picture neither cuts the word that is
     being said nor the one that is being heard */
  const WORKLET = `
const ST=[7,8,9,10,11,12,13,14,16,17,19,21,23,25,28,31,34,37,41,45,50,55,60,66,73,80,88,97,107,118,130,143,157,173,190,209,230,253,279,307,337,371,408,449,494,544,598,658,724,796,876,963,1060,1166,1282,1411,1552,1707,1878,2066,2272,2499,2749,3024,3327,3660,4026,4428,4871,5358,5894,6484,7132,7845,8630,9493,10442,11487,12635,13899,15289,16818,18500,20350,22385,24623,27086,29794,32767],IX=[-1,-1,-1,-1,2,4,6,8],N=640;
function step(q,n){let s=ST[q.i],d=s>>3;if(n&4)d+=s;if(n&2)d+=s>>1;if(n&1)d+=s>>2;q.p+=n&8?-d:d;q.p=q.p>32767?32767:q.p<-32768?-32768:q.p;q.i+=IX[n&7];q.i=q.i<0?0:q.i>88?88:q.i;return q.p;}
class Mouth extends AudioWorkletProcessor{
constructor(){super();this.a=new Float32Array(N);this.n=0;this.acc=0;this.c=0;this.ph=0;this.q={p:0,i:0};this.floor=0.004;this.hang=0;this.lp=0;}
process(I){const x=I[0]&&I[0][0];if(!x)return true;const r=16000/sampleRate;
for(let j=0;j<x.length;j++){this.acc+=x[j];this.c++;this.ph+=r;if(this.ph<1)continue;this.ph-=1;this.a[this.n++]=this.acc/this.c;this.acc=this.c=0;if(this.n===N){this.n=0;this.frame();}}
return true;}
frame(){const a=this.a;let e=0;for(let j=0;j<N;j++)e+=a[j]*a[j];const l=Math.sqrt(e/N);
this.floor=l<this.floor?l*0.5+this.floor*0.5:Math.min(0.02,this.floor*1.01+1e-6);
if(l>Math.max(0.006,this.floor*2.5))this.hang=9;else if(this.hang>0)this.hang--;else{this.port.postMessage(null);return;}
const q=this.q,o=new Uint8Array(4+N/2),p=Math.round(q.p);o[0]=p&255;o[1]=(p>>8)&255;o[2]=q.i;
for(let j=0;j<N;j++){const s=Math.max(-1,Math.min(1,a[j]))*32767;let d=s-q.p,n=0,t=ST[q.i];if(d<0){n=8;d=-d;}if(d>=t){n|=4;d-=t;}t>>=1;if(d>=t){n|=2;d-=t;}t>>=1;if(d>=t)n|=1;step(q,n);o[4+(j>>1)]|=j&1?n<<4:n;}
this.port.postMessage(o,[o.buffer]);}}
class Ear extends AudioWorkletProcessor{
constructor(){super();this.r=new Float32Array(32000);this.w=0;this.d=0;this.want=1600;this.on=false;this.k=-9;this.dry=0;this.e=0;this.m=0;this.said=0;this.port.onmessage=(m)=>this.put(m.data.k,m.data.b);}
put(k,o){const q={p:(o[0]|o[1]<<8)<<16>>16,i:o[2]>88?88:o[2]},r=this.r;
if(k===this.k+1&&this.dry>0&&this.dry<4800)this.want=Math.min(6400,this.want*1.5);else if(k!==this.k+1)this.want=Math.max(1600,this.want*0.9);this.k=k;this.dry=0;
for(let j=0;j<N;j++){const b=o[4+(j>>1)];r[this.w++%32000]=step(q,j&1?b>>4:b&15)/32768;}
if(this.w-this.d>this.want+4800)this.d=this.w-this.want;}
process(I,O){const x=O[0][0],r=this.r,f=16000/sampleRate;
if(!this.on&&this.w-this.d>=this.want)this.on=true;
for(let j=0;j<x.length;j++){let v=0;if(this.on){if(this.w-this.d<2){this.on=false;}else{const i=Math.floor(this.d),t=this.d-i;v=r[i%32000]*(1-t)+r[(i+1)%32000]*t;this.d+=f;}}x[j]=v;this.e+=v*v;}
if(!this.on){this.dry+=x.length*f;if(this.dry>1600&&this.w-this.d>=2)this.on=true;}
this.m+=x.length;if(this.m>sampleRate/20){const l=Math.sqrt(this.e/this.m);this.e=this.m=0;const s=l<0.002?0:Math.max(0.05,Math.min(1,(20*Math.log10(l)+52)/40));if(s||this.said)this.port.postMessage(s);this.said=s;}
return true;}}
registerProcessor("cbz-mouth",Mouth);registerProcessor("cbz-ear",Ear);`;

  const voice = CBZ.netVoice = { on: false, asking: false, call: null, sent: 0, heard: 0, loud: function (id) { const e = ears.get(id); return e && e.near ? e.loud : 0; } };
  const ears = new Map();              // id -> { node, pan, gain, loud, near }
  let ctx = null, ready = null, mic = null, src = null, mouth = null, k = 0;

  // its own sound desk (the game's may not be there yet), opened by whoever talks or is heard first
  function desk() {
    if (ready) return ready;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return (ready = Promise.reject(new Error("no sound")));
    ctx = new AC({ latencyHint: "interactive" });
    if (!ctx.audioWorklet) return (ready = Promise.reject(new Error("no worklet")));
    const url = URL.createObjectURL(new Blob([WORKLET], { type: "text/javascript" }));
    ready = ctx.audioWorklet.addModule(url).then(function () { URL.revokeObjectURL(url); });
    ready.catch(function (e) { console.error("[voice]", e); });
    return ready;
  }
  // (a browser opens sound only under a finger, and an iPhone shuts it again after a call: every touch looks)
  function wake() { if (ctx && ctx.state !== "running" && ctx.state !== "closed") ctx.resume().catch(function () {}); }
  for (const e of ["pointerup", "touchend", "keydown"]) addEventListener(e, wake, { capture: true, passive: true });
  // an iPhone is told what the sound is for: play and record together, and back
  function session(t) { try { if (navigator.audioSession) navigator.audioSession.type = t; } catch (e) {} }

  // ---- talking ---------------------------------------------------------------
  function off() {
    const was = voice.on || voice.asking;
    voice.on = voice.asking = false;
    if (mic) for (const t of mic.getTracks()) { t.onended = null; t.stop(); }
    if (src) try { src.disconnect(); } catch (e) {}
    if (mouth) { mouth.port.onmessage = null; try { mouth.disconnect(); } catch (e) {} }
    mic = src = mouth = null;
    if (was) { session("auto"); if (voice.onchange) voice.onchange(); }
  }
  async function talk() {
    if (voice.on || voice.asking || !net.active) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say("No microphone here"); return; }
    voice.asking = true; if (voice.onchange) voice.onchange();
    session("play-and-record");
    const laid = desk(); wake();                    // (both before anything waits: they need the finger)
    let m = null;
    try {
      m = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      await laid;
      if (!voice.asking) { for (const t of m.getTracks()) t.stop(); return; }         // (pressed again meanwhile, or gone)
      mic = m; src = ctx.createMediaStreamSource(mic);
      mouth = new AudioWorkletNode(ctx, "cbz-mouth", { numberOfInputs: 1, numberOfOutputs: 0 });
      mouth.port.onmessage = function (e) {
        if (!e.data) { k++; return; }                // (he is silent: a gap in the count, so it is no lost word)
        voice.sent++;
        const b = btoa(String.fromCharCode.apply(null, e.data));
        if (voice.call != null) { const m = { e: "vox", k: k, b: b }; if (!net.sendTo(voice.call, Object.assign({ t: "ev" }, m))) { m.to = voice.call; net.sendEv(m); } }
        net.send({ t: "voice", k: k++, b: b });
        if (voice.onframe) voice.onframe(b);
      };
      src.connect(mouth);
      for (const t of mic.getTracks()) t.onended = off;
      voice.asking = false; voice.on = true;
      if (voice.onchange) voice.onchange();
    } catch (e) {
      if (m) for (const t of m.getTracks()) t.stop();
      off();
      say(e && e.name === "NotAllowedError" ? "The microphone is not allowed. You still hear the others" : "No microphone here. You still hear the others");
    }
  }
  let had = false;
  voice.open = function () { desk().catch(function () {}); wake(); };
  voice.phone = function (id) {
    if (id != null) { hush(id); voice.call = id; had = voice.on || voice.asking; if (!had) talk(); return; }
    if (voice.call == null) return; hush(voice.call); voice.call = null; if (!had) off();
  };
  voice.track = function () { return mic ? mic.getAudioTracks()[0] : undefined; };
  voice.toggle = function () { if (voice.on || voice.asking) off(); else talk(); };
  addEventListener("keydown", function (e) {
    if (e.repeat || e.metaKey || e.ctrlKey || e.key.toLowerCase() !== "y" || !net.active || g.state !== "playing") return;
    if (document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    voice.toggle();
  });
  net.on("_offline", function () { off(); for (const id of Array.from(ears.keys())) hush(id); });
  addEventListener("pagehide", off);
  function say(t) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, 2.6); }

  // ---- hearing ---------------------------------------------------------------
  function hush(id) { const e = ears.get(id); if (!e) return; ears.delete(id); if (e.node) { e.node.port.onmessage = null; for (const n of [e.node, e.gain, e.pan]) try { n.disconnect(); } catch (x) {} } }
  net.on("leave", function (m) { hush(m.id); });
  net.on("voice", function (m) { if (voice.call !== m.id) hear(m, false); });
  voice.hear = function (id, n, b, line) { hear({ id: id, k: n, b: b }, line); };
  function hear(m, line) {
    if (!net.players.has(m.id)) return;
    let e = ears.get(m.id);
    if (!e) {
      ears.set(m.id, e = { node: null, pan: null, gain: null, loud: 0, near: false, line: !!line });
      desk().then(function () {
        if (ears.get(m.id) !== e) return;
        e.node = new AudioWorkletNode(ctx, "cbz-ear", { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1] });
        e.node.port.onmessage = function (q) { e.loud = q.data; };
        e.gain = ctx.createGain(); e.gain.gain.value = 0;
        if (e.line) {                                // (300 to 3400: what a telephone lets through)
          const lo = ctx.createBiquadFilter(), hi = ctx.createBiquadFilter(); hi.type = "highpass"; hi.frequency.value = 300; lo.type = "lowpass"; lo.frequency.value = 3400;
          e.pan = lo; e.node.connect(hi).connect(e.gain).connect(lo).connect(ctx.destination); wake(); return;
        }
        e.pan = ctx.createPanner(); e.pan.panningModel = "equalpower"; e.pan.distanceModel = "linear"; e.pan.refDistance = NEAR; e.pan.maxDistance = HEAR; e.pan.rolloffFactor = 1;
        e.node.connect(e.gain).connect(e.pan).connect(ctx.destination);
        wake();
      }, function () {});
    }
    if (!e.node) return;
    let b; try { b = Uint8Array.from(atob(m.b), function (c) { return c.charCodeAt(0); }); } catch (x) { return; }
    if (b.length !== 324) return;
    voice.heard++;
    e.node.port.postMessage({ k: m.k | 0, b: b });
  }

  // ---- where they stand, and which way I look --------------------------------
  const set = function (p, v) { if (p) p.value = v; };
  if (CBZ.onAlways) CBZ.onAlways(46.4, function () {
    if (!ears.size || !ctx || !net.active || g.mode !== "city") return;
    const P = CBZ.player.pos, yaw = CBZ.cam ? CBZ.cam.yaw : 0, L = ctx.listener;
    if (L.positionX) {
      set(L.positionX, P.x); set(L.positionY, P.y + 1.6); set(L.positionZ, P.z);
      set(L.forwardX, -Math.sin(yaw)); set(L.forwardY, 0); set(L.forwardZ, -Math.cos(yaw));
    } else { L.setPosition(P.x, P.y + 1.6, P.z); L.setOrientation(-Math.sin(yaw), 0, -Math.cos(yaw), 0, 1, 0); }
    for (const [id, e] of ears) {
      if (e.line) { e.near = true; if (e.gain) e.gain.gain.value = !CBZ.soundOn || CBZ.soundOn() ? 1.15 : 0; continue; }
      const R = CBZ.netRemoteActor(id), at = R && R.at;
      if (!at || !e.pan) { e.near = false; if (e.gain) e.gain.gain.value = 0; continue; }
      const d = Math.hypot(at.x - P.x, at.y - P.y, at.z - P.z);
      e.near = d < HEAR;
      e.gain.gain.value = e.near && (!CBZ.soundOn || CBZ.soundOn()) ? (R.driving && !CBZ.player.driving ? 0.7 : 1) : 0;          // (through a car's glass)
      if (e.pan.positionX) { set(e.pan.positionX, at.x); set(e.pan.positionY, at.y + 1.6); set(e.pan.positionZ, at.z); } else e.pan.setPosition(at.x, at.y + 1.6, at.z);
    }
  });
})();
