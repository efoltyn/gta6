/* THE GAME WITHOUT A BROWSER: enough of a page for a release package to load, build its world and play in jsc, Safari's
   engine on the command line. Nothing is drawn. tools/idle-code-list.mjs runs it.

   jsc tools/jsc-page.js -- PACKAGE PAGE FRAMES SCENE OUT
   plays SCENE (gate, walk, drive, fight; shots: tools/ready-code-list.mjs) for so many frames and writes to OUT how often each function and branch of a
   counting package ran: {frames, wins: windows of 40 frames, o: {key: [runs before play, runs in play, most frames of one
   window it ran in, most calls in one window, windows it would have been put away in, all its calls (runs: with the
   turns of its loops)]}}.

   Time and chance only count here: a look at the clock is 0.02 ms, a frame 33. So a run says the same on any Mac, busy
   or not. */
{let s=12345;Math.random=()=>{s=Math.imul(s,1664525)+1013904223|0;return(s>>>0)/4294967296};const D=Date,t0=1.79e12;let k=0;globalThis.Date=class extends D{constructor(...a){a.length?super(...a):super(t0+(k+=1))}static now(){return t0+(k+=1)}}}
globalThis.WeakRef=class{constructor(x){this.x=x}deref(){return this.x}};globalThis.FinalizationRegistry=class{register(){}unregister(){}};
{const W=WebAssembly,mk=(b)=>b instanceof W.Module?b:new W.Module(b);W.compile=async(b)=>mk(b);W.instantiate=async(b,i)=>{const m=mk(b),x=new W.Instance(m,i);return b instanceof W.Module?x:{module:m,instance:x}};W.instantiateStreaming=W.compileStreaming=undefined}
const PKG=arguments[0].replace(/\/?$/,"/"),PAGE=arguments[1],FRAMES=+arguments[2]||600;
const G=globalThis,realTimeout=globalThis.setTimeout,T0=preciseTime();let skip=0;const noop=()=>{};
const say=(...a)=>print(...a);
const errs=new Map();const fail=(w,e)=>{const s=w+": "+(e&&e.message)+" @ "+String(e&&e.stack).split("\n").slice(0,3).join(" < ").slice(0,300);errs.set(s,(errs.get(s)||0)+1)};
G.window=G;G.self=G;G.top=G;G.parent=G;
let tick=0;G.performance={now:()=>(tick+=.02)+skip,mark:noop,measure:noop,getEntriesByType:()=>[],getEntriesByName:()=>[],timeOrigin:1.7e12};
let tid=0,timers=[],raf=[];
G.setTimeout=(f,ms=0,...a)=>{timers.push({id:++tid,at:performance.now()+(+ms||0),f:()=>typeof f==="function"?f(...a):0});return tid};
G.clearTimeout=G.clearInterval=(id)=>{timers=timers.filter(t=>t.id!==id)};
G.setInterval=(f,ms=0,...a)=>{const id=++tid;const go=()=>{timers.push({id,at:performance.now()+Math.max(4,ms),f:go});f(...a)};timers.push({id,at:performance.now()+Math.max(4,ms),f:go});return id};
G.requestAnimationFrame=(f)=>{raf.push({id:++tid,f});return tid};G.cancelAnimationFrame=(id)=>{raf=raf.filter(t=>t.id!==id)};
G.requestIdleCallback=(f)=>setTimeout(()=>f({didTimeout:false,timeRemaining:()=>8}),1);G.cancelIdleCallback=clearTimeout;
const ls={};G.localStorage=G.sessionStorage={getItem:k=>k in ls?ls[k]:null,setItem:(k,v)=>{ls[k]=String(v)},removeItem:k=>{delete ls[k]},key:()=>null,length:0,clear:noop};
G.navigator={userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",platform:"iPhone",maxTouchPoints:5,hardwareConcurrency:4,language:"en",languages:["en"],onLine:true,vibrate:noop,sendBeacon:()=>true,getGamepads:()=>[]};
const listeners={};const on=(o)=>{o.addEventListener=(k,f)=>{(o.__l??={},o.__l[k]??=[]).push(f)};o.removeEventListener=(k,f)=>{const l=o.__l?.[k];if(l){const i=l.indexOf(f);if(i>=0)l.splice(i,1)}};o.dispatchEvent=(e)=>{for(const f of (o.__l?.[e.type]||[]).slice())try{(f.handleEvent?f.handleEvent.bind(f):f).call(o,e)}catch(x){fail("event "+e.type,x)}return true};return o};
on(G);
class Ev{constructor(t,o){this.type=t;Object.assign(this,o);this.defaultPrevented=false}preventDefault(){}stopPropagation(){}stopImmediatePropagation(){}}
for(const k of ["Event","CustomEvent","MouseEvent","PointerEvent","KeyboardEvent","TouchEvent"])G[k]=Ev;
G.EventTarget=class{constructor(){on(this)}};
class Cls{constructor(){this.s=new Set}add(...a){for(const x of a)this.s.add(x)}remove(...a){for(const x of a)this.s.delete(x)}toggle(k,f){const v=f===undefined?!this.s.has(k):!!f;v?this.s.add(k):this.s.delete(k);return v}contains(k){return this.s.has(k)}replace(a,b){this.s.delete(a);this.s.add(b)}get length(){return this.s.size}[Symbol.iterator](){return this.s[Symbol.iterator]()}}
const grad={addColorStop:noop};
class Ctx2D{constructor(c){this.canvas=c;this.font="10px x"}
 measureText(s){return{width:String(s).length*6,actualBoundingBoxAscent:7,actualBoundingBoxDescent:2,actualBoundingBoxLeft:0,actualBoundingBoxRight:String(s).length*6}}
 createLinearGradient(){return grad}createRadialGradient(){return grad}createConicGradient(){return grad}createPattern(){return{setTransform:noop}}
 createImageData(w,h){if(typeof w==="object"){h=w.height;w=w.width}return new ImageData(w,h)}getImageData(x,y,w,h){return new ImageData(w,h)}
 getTransform(){return{a:1,b:0,c:0,d:1,e:0,f:0}}isPointInPath(){return false}getLineDash(){return[]}}
for(const k of "save restore scale rotate translate transform setTransform resetTransform clearRect fillRect strokeRect beginPath closePath moveTo lineTo bezierCurveTo quadraticCurveTo arc arcTo ellipse rect roundRect fill stroke clip fillText strokeText drawImage putImageData setLineDash".split(" "))Ctx2D.prototype[k]=noop;
G.ImageData=class{constructor(a,b,c){if(typeof a==="number"){this.width=a|0;this.height=b|0;this.data=new Uint8ClampedArray(4*this.width*this.height)}else{this.data=a;this.width=b;this.height=c??a.length/4/b}}};
G.Path2D=class{addPath(){}moveTo(){}lineTo(){}closePath(){}arc(){}arcTo(){}rect(){}roundRect(){}ellipse(){}bezierCurveTo(){}quadraticCurveTo(){}};const GLN={};let gln=1000;const PAR={MAX_TEXTURE_IMAGE_UNITS:16,MAX_VERTEX_TEXTURE_IMAGE_UNITS:16,MAX_TEXTURE_SIZE:8192,MAX_CUBE_MAP_TEXTURE_SIZE:8192,MAX_VERTEX_ATTRIBS:16,MAX_VERTEX_UNIFORM_VECTORS:1024,MAX_VARYING_VECTORS:15,MAX_FRAGMENT_UNIFORM_VECTORS:1024,MAX_COMBINED_TEXTURE_IMAGE_UNITS:32,MAX_SAMPLES:4,VERSION:"WebGL 2.0 (OpenGL ES 3.0 Chromium)",SHADING_LANGUAGE_VERSION:"WebGL GLSL ES 3.00",VENDOR:"WebKit",RENDERER:"WebKit WebGL",MAX_UNIFORM_BUFFER_BINDINGS:24,MAX_3D_TEXTURE_SIZE:2048,MAX_ARRAY_TEXTURE_LAYERS:2048};
const num=(k)=>GLN[k]??(GLN[k]=gln++);
function makeGL(c){const gl={canvas:c,drawingBufferWidth:1688,drawingBufferHeight:780,drawingBufferColorSpace:"srgb"};
 const made={getParameter:p=>{for(const k in PAR)if(GLN[k]===p)return PAR[k];if(GLN.SCISSOR_BOX===p||GLN.VIEWPORT===p)return new Int32Array([0,0,1688,780]);return 0},getExtension:()=>null,getSupportedExtensions:()=>[],getContextAttributes:()=>({alpha:false,antialias:true,depth:true,stencil:false}),getShaderPrecisionFormat:()=>({precision:23,rangeMin:127,rangeMax:127}),
 getProgramParameter:(p,k)=>k===GLN.LINK_STATUS||k===num("LINK_STATUS")?true:0,getShaderParameter:()=>true,getProgramInfoLog:()=>"",getShaderInfoLog:()=>"",getShaderSource:()=>"",getError:()=>0,isContextLost:()=>false,getAttribLocation:()=>-1,getUniformLocation:()=>null,checkFramebufferStatus:()=>num("FRAMEBUFFER_COMPLETE"),getUniformBlockIndex:()=>0,clientWaitSync:()=>num("ALREADY_SIGNALED"),getSyncParameter:()=>num("SIGNALED"),fenceSync:()=>({})};
 return new Proxy(gl,{get(t,k){if(k in t)return t[k];if(typeof k!=="string")return undefined;if(made[k])return t[k]=made[k];if(/^[A-Z0-9_]+$/.test(k))return t[k]=num(k);if(/^create/.test(k))return t[k]=()=>({});if(/^is/.test(k))return t[k]=()=>true;return t[k]=noop}})}
const ids={};const mk=(tag)=>new El(tag);
class El{constructor(tag="div"){this.tagName=String(tag).toUpperCase();this.nodeName=this.tagName;this.nodeType=1;this.style={setProperty(k,v){this[k]=v},removeProperty(k){delete this[k]},getPropertyValue(k){return this[k]||""}};this.classList=new Cls;this.dataset={};this.childNodes=[];this.attrs={};this.parentNode=null;this.textContent="";this.value="";this._h="";if(/canvas/i.test(tag)){this.width=300;this.height=150}else if(/img/i.test(tag)){this.width=this.height=0;this.complete=false}this.q={};on(this)}
 get children(){return this.childNodes}get firstChild(){return this.childNodes[0]||null}get lastChild(){return this.childNodes[this.childNodes.length-1]||mk("i")}get firstElementChild(){return this.childNodes[0]||mk("i")}get lastElementChild(){return this.lastChild}get parentElement(){return this.parentNode}get nextSibling(){return null}get previousSibling(){return null}get nextElementSibling(){return null}get isConnected(){return true}get ownerDocument(){return document}
 get innerHTML(){return this._h}set innerHTML(v){this._h=v;this.childNodes=[];this.q={}}get innerText(){return this.textContent}set innerText(v){this.textContent=v}get className(){return[...this.classList].join(" ")}set className(v){this.classList.s=new Set(String(v).split(/\s+/).filter(Boolean))}
 get clientWidth(){return 844}get clientHeight(){return 390}get offsetWidth(){return 844}get offsetHeight(){return 390}get scrollHeight(){return 390}get scrollWidth(){return 844}get offsetParent(){return null}
 appendChild(c){if(c){c.parentNode=this;this.childNodes.push(c);if(c.tagName==="SCRIPT"&&c.src&&c.type!=="text/x-bundled")later(c)}return c}append(...a){for(const c of a)if(typeof c==="object")this.appendChild(c)}prepend(...a){this.append(...a)}insertBefore(c){return this.appendChild(c)}after(){}before(){}removeChild(c){const i=this.childNodes.indexOf(c);if(i>=0)this.childNodes.splice(i,1);return c}replaceChild(a,b){this.removeChild(b);return this.appendChild(a)}replaceChildren(...a){this.childNodes=[];this.append(...a)}remove(){this.parentNode?.removeChild(this)}replaceWith(){}
 setAttribute(k,v){this.attrs[k]=String(v);if(k==="src")this.src=v;if(k==="id")this.id=v}getAttribute(k){return this.attrs[k]??null}removeAttribute(k){delete this.attrs[k]}hasAttribute(k){return k in this.attrs}toggleAttribute(){}
 querySelector(s){return this.q[s]??(this.q[s]=mk("div"))}querySelectorAll(){return[]}closest(){return null}matches(){return false}contains(){return false}getElementsByTagName(){return[]}getElementsByClassName(){return[]}insertAdjacentHTML(){}insertAdjacentElement(p,e){return e}cloneNode(){return mk(this.tagName)}
 getClientRects(){return[this.getBoundingClientRect()]}getBoundingClientRect(){return{left:0,top:0,right:844,bottom:390,width:844,height:390,x:0,y:0}}focus(){}blur(){}click(){this.onclick?.(new Ev("click",{target:this}));this.dispatchEvent(new Ev("click",{target:this}))}animate(){return{cancel:noop,finish:noop,finished:Promise.resolve()}}scrollTo(){}scrollIntoView(){}setPointerCapture(){}releasePointerCapture(){}requestPointerLock(){}requestFullscreen(){return Promise.resolve()}getAnimations(){return[]}
 getContext(k){if(/webgl/.test(k))return this._gl??(this._gl=makeGL(this));return this._2d??(this._2d=new Ctx2D(this))}toDataURL(){return"data:image/png;base64,"}toBlob(f){setTimeout(()=>f(null),1)}transferControlToOffscreen(){return this}play(){return Promise.resolve()}pause(){}load(){}canPlayType(){return""}
 set src(v){this._src=String(v);if(this.tagName==="IMG")setTimeout(()=>{this.onerror?.(new Ev("error"));this.dispatchEvent(new Ev("error"))},1)}get src(){return this._src||""}decode(){return Promise.reject(new Error("no pictures"))}get content(){return this.attrs.content||mk("div")}}
G.HTMLElement=G.Element=G.Node=G.HTMLCanvasElement=G.HTMLImageElement=G.HTMLVideoElement=El;G.Image=class extends El{constructor(){super("img")}};G.Audio=class extends El{constructor(){super("audio")}};
G.OffscreenCanvas=class extends El{constructor(w,h){super("canvas");this.width=w;this.height=h}convertToBlob(){return Promise.resolve({})}transferToImageBitmap(){return{width:this.width,height:this.height,close:noop}}};
G.createImageBitmap=()=>Promise.reject(new Error("no pictures"));
const loadedScripts=[];
G.document=on({createElement:mk,createElementNS:(n,t)=>mk(t),createTextNode:(t)=>{const e=mk("t");e.textContent=t;return e},createDocumentFragment:()=>mk("f"),body:mk("body"),head:mk("head"),documentElement:mk("html"),getElementById:i=>ids[i]??(ids[i]=Object.assign(mk(/canvas/i.test(i)?"canvas":"div"),{id:i})),querySelector:s=>/^#[\w-]+$/.test(s)?document.getElementById(s.slice(1)):/^meta/.test(s)?null:document.body.querySelector(s),querySelectorAll:()=>[],getElementsByTagName:t=>t==="script"?loadedScripts:[],getElementsByClassName:()=>[],hidden:false,visibilityState:"visible",readyState:"loading",currentScript:null,hasFocus:()=>true,fonts:{ready:Promise.resolve(),load:()=>Promise.resolve([]),add:noop,check:()=>true},write:h=>written.push(h),exitPointerLock:noop,cookie:"",title:"",activeElement:null,elementFromPoint:()=>null,createEvent:()=>new Ev("x"),styleSheets:[]});
Object.defineProperty(document,"scripts",{get:()=>loadedScripts});
document.head.appendChild=function(c){El.prototype.appendChild.call(this,c);if(c.type==="text/x-bundled")loadedScripts.push(c);return c};
const canvasIds=/id="([\w-]+)"/;
G.location={href:"http://x/"+PAGE+"?device=phone&seed=42817",search:"?device=phone&seed=42817",pathname:"/"+PAGE,hash:"",origin:"http://x",protocol:"http:",host:"x",hostname:"x",reload(){say("RELOAD")},replace:noop,assign:noop};G.history={replaceState:noop,pushState:noop,state:null};
G.innerWidth=844;G.innerHeight=390;G.outerWidth=844;G.outerHeight=390;G.devicePixelRatio=2;G.screen={width:390,height:844,availWidth:390,availHeight:844,orientation:{type:"landscape-primary",angle:90,lock:()=>Promise.reject(new Error("x")),addEventListener:noop}};
G.matchMedia=q=>on({matches:/coarse|landscape/.test(q),media:q,addListener:noop,removeListener:noop});G.getComputedStyle=e=>e.style;G.getSelection=()=>null;G.scrollTo=noop;G.alert=G.focus=G.blur=noop;G.open=()=>null;G.visualViewport=on({width:844,height:390,scale:1,offsetLeft:0,offsetTop:0});
G.addEventListener;G.crypto={getRandomValues:a=>{for(let i=0;i<a.length;i++)a[i]=(i*7919+13)&255;return a},randomUUID:()=>"0-0",subtle:{}};
for(const k of ["ResizeObserver","MutationObserver","IntersectionObserver","PerformanceObserver"])G[k]=class{observe(){}disconnect(){}unobserve(){}takeRecords(){return[]}};G.PerformanceObserver.supportedEntryTypes=[];
class URLSP{constructor(s=""){this.m=String(s).replace(/^\?/,"").split("&").filter(Boolean).map(p=>p.split("=").map(decodeURIComponent))}get(k){const e=this.m.find(e=>e[0]===k);return e?e[1]??"":null}has(k){return this.m.some(e=>e[0]===k)}set(k,v){this.delete(k);this.m.push([k,String(v)])}delete(k){this.m=this.m.filter(e=>e[0]!==k)}append(k,v){this.m.push([k,String(v)])}getAll(k){return this.m.filter(e=>e[0]===k).map(e=>e[1])}toString(){return this.m.map(e=>e.join("=")).join("&")}forEach(f){for(const e of this.m)f(e[1],e[0])}[Symbol.iterator](){return this.m[Symbol.iterator]()}};G.URLSearchParams??=URLSP;
G.URL=class{constructor(u,b){u=String(u);if(!/^[a-z]+:/.test(u))u="http://x/"+u.replace(/^\.?\//,"");this.href=u;const m=/^([a-z]+:)\/\/([^/]*)([^?#]*)(\?[^#]*)?(#.*)?/.exec(u)||[];this.protocol=m[1];this.host=this.hostname=m[2];this.pathname=m[3]||"/";this.search=m[4]||"";this.hash=m[5]||"";this.origin="http://x";this.searchParams=new URLSearchParams(this.search)}toString(){return this.href}static createObjectURL(){return"blob:x"}static revokeObjectURL(){}};
G.Blob=class{constructor(p){this.size=0;this.p=p}text(){return Promise.resolve("")}arrayBuffer(){return Promise.resolve(new ArrayBuffer(0))}};G.File=G.Blob;G.FileReader=class{readAsDataURL(){}};G.Worker=class{constructor(){on(this)}postMessage(){}terminate(){}};G.SharedWorker=undefined;G.WebSocket=class{constructor(){on(this);this.readyState=0}send(){}close(){}};G.RTCPeerConnection=undefined;G.BroadcastChannel=class{constructor(){on(this)}postMessage(){}close(){}};
G.MessageChannel=class{constructor(){const a=on({}),b=on({});const p=(x,y)=>{x.postMessage=d=>setTimeout(()=>{const e=new Ev("message",{data:d});y.onmessage?.(e);y.dispatchEvent(e)},0);x.start=x.close=noop};p(a,b);p(b,a);this.port1=a;this.port2=b}};
G.AbortController=class{constructor(){this.signal=on({aborted:false})}abort(){this.signal.aborted=true}};G.AbortSignal={timeout:()=>({})};G.structuredClone=o=>o&&JSON.parse(JSON.stringify(o));G.queueMicrotask??=f=>Promise.resolve().then(f);G.atob??=s=>{const A="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";const o=[];let b=0,n=0;for(const c of s){const v=A.indexOf(c);if(v<0)continue;b=b<<6|v;n+=6;if(n>=8){n-=8;o.push(String.fromCharCode(b>>n&255))}}return o.join("")};G.btoa??=()=>"";
G.TextDecoder??=class{decode(b){b=new Uint8Array(b.buffer||b);let s="";for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode.apply(null,b.subarray(i,i+8192));return s}};G.TextEncoder??=class{encode(s){const b=new Uint8Array(s.length);for(let i=0;i<s.length;i++)b[i]=s.charCodeAt(i);return b}};
G.DecompressionStream=undefined;G.indexedDB=undefined;G.caches=undefined;G.CSS={supports:()=>false,escape:s=>s};G.DOMParser=class{parseFromString(){return document}};G.speechSynthesis=undefined;
const fetched={};
G.fetch=(u)=>{u=String(u&&u.url||u).replace(/^http:\/\/x\//,"").replace(/[?#].*$/,"").replace(/^\.?\//,"");fetched[u]=(fetched[u]||0)+1;let b;try{b=read(PKG+u,"binary")}catch(e){return Promise.resolve({ok:false,status:404,headers:{get:()=>null},text:()=>Promise.resolve(""),json:()=>Promise.reject(new Error("404")),arrayBuffer:()=>Promise.reject(new Error("404"))})}return Promise.resolve({ok:true,status:200,url:u,headers:{get:()=>null},body:null,clone(){return this},text:()=>Promise.resolve(new TextDecoder().decode(b)),json:()=>Promise.resolve(JSON.parse(new TextDecoder().decode(b))),arrayBuffer:()=>Promise.resolve(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)),blob:()=>Promise.resolve(new Blob([b]))})};
G.XMLHttpRequest=class{constructor(){on(this)}open(m,u){this.u=u}setRequestHeader(){}overrideMimeType(){}getResponseHeader(){return null}getAllResponseHeaders(){return""}send(){fetch(this.u).then(async r=>{this.readyState=4;this.status=r.status;if(r.ok)this.response=this.responseType==="arraybuffer"?await r.arrayBuffer():await r.text();this.responseText=this.response;this.onload?.(new Ev("load"));this.onreadystatechange?.();this.dispatchEvent(new Ev("load"))})}abort(){}};
if(G.WebAssembly&&/iPhone/.test(navigator.userAgent)){}
G.console={log:noop,info:noop,debug:noop,warn:noop,error:(...a)=>{const s="console.error "+a.map(x=>x&&x.stack?x.message+" "+x.stack.split("\n").slice(0,3).join("<"):String(x)).join(" ").slice(0,260);errs.set(s,(errs.get(s)||0)+1)},time:noop,timeEnd:noop,group:noop,groupEnd:noop,groupCollapsed:noop,table:noop,trace:noop,assert:noop,count:noop};
/* ---- scripts ---- */
let written=[];
const scriptEl=(src)=>{const s=mk("script");s._src="http://x/"+src;s.attrs.src=src;return s};
function later(c){setTimeout(()=>{const p=c.src.replace(/^http:\/\/x\//,"").replace(/[?#].*$/,"");try{document.currentScript=c;loadAny(p);c.onload?.(new Ev("load"));c.dispatchEvent(new Ev("load"))}catch(e){fail("script "+p,e);c.onerror?.(new Ev("error"))}document.currentScript=null},1)}
function loadAny(p){load(PKG+p.replace(/^(\.\.?\/)+/,""))}
function html(h){const re=/<script\b([^>]*)>([^]*?)<\/script>/g;let m;while((m=re.exec(h))){const s=/\bsrc="([^"]+)"/.exec(m[1]),t=/\btype="([^"]+)"/.exec(m[1]);if(t&&!/javascript/.test(t[1]))continue;
 const el=scriptEl(s?s[1]:"");Object.defineProperty(document,"currentScript",{configurable:true,writable:true,value:el});if(s)loadedScripts.push(el);
 try{if(s)loadAny(s[1].replace(/[?#].*$/,""));else if(/^__cbzGot/.test(m[2])){}else loadString(m[2].replace(/^document\.write.*$/,""))}catch(e){fail("script "+(s?s[1]:"inline"),e)}
 if(written.length){const w=written.join("");written=[];html(w)}}}
const H=read(PKG+PAGE).replace(/<!--[^]*?-->/g,"");
for(const m of H.matchAll(/<canvas[^>]*\bid="([\w-]+)"/g))ids[m[1]]=Object.assign(mk("canvas"),{id:m[1]});
const mem=()=>{const m=MemoryFootprint();return (m.current/1048576).toFixed(0)+" MB (peak "+(m.peak/1048576).toFixed(0)+")"};
html(H);say("scripts read",((preciseTime()-T0)).toFixed(1)+"s",mem());
Object.defineProperty(document,"currentScript",{configurable:true,writable:true,value:null});document.readyState="complete";
document.dispatchEvent(new Ev("DOMContentLoaded"));G.dispatchEvent(new Ev("load"));G.onload?.();
let frames=0,worst=0;
function turn(){ // one frame's worth
 drainMicrotasks();const now=performance.now();const due=timers.filter(t=>t.at<=now).sort((a,b)=>a.at-b.at);if(due.length){const s=new Set(due);timers=timers.filter(t=>!s.has(t));for(const t of due){try{t.f()}catch(e){fail("timer",e)}drainMicrotasks()}}
 const r=raf;raf=[];const t=performance.now();for(const q of r){try{q.f(t)}catch(e){fail("frame",e)}drainMicrotasks()}
 frames++;skip+=33}
G.turn=turn;G.runFor=(n,until)=>{const f=frames;while(frames-f<n&&!(until&&until()))turn();return frames-f};
G.say=say;G.mem=mem;G.showErrs=(n=12)=>{for(const[k,v]of[...errs].sort((a,b)=>b[1]-a[1]).slice(0,n))say("  ",v,k)};G.fetched=fetched;
G.tally=()=>{for(let i=0;i<2;i++)fullGC();const s=generateHeapSnapshot(),r={};for(let i=0;i<s.nodes.length;i+=4){const k=s.nodeClassNames[s.nodes[i+2]];(r[k]??=[0,0])[0]++;r[k][1]+=s.nodes[i+1]}return r};
/* ---- the scene ---- */
const SCENE=arguments[3]||"gate";
/* counter i: its calls, i + 1: the turns of its loops. Put away in a window (idle-code.mjs): not called in this one nor the
   three before it, or so seldom that it never gets machine code. */
const N=__cbzRuns.length,HALF=N/2,last=new Uint32Array(N),from=new Uint32Array(N),act=new Uint16Array(N),most=new Uint8Array(N),high=new Uint32Array(N),away=new Uint16Array(HALF),ranAt=new Int16Array(HALF).fill(-99),was=[new Uint32Array(N),new Uint32Array(N)];let fr=0,wins=0,built;
const look=(on)=>{for(let i=0;i<N;i++){const v=__cbzRuns[i];if(v!==last[i]){last[i]=v;if(on)act[i]++}}if(on)fr++};
const close=()=>{if(fr>20){const[a,b]=was;for(let i=0;i<N;i++){if(act[i]>most[i])most[i]=act[i];const n=last[i]-from[i];if(n>high[i])high[i]=n}
 for(let j=0;j<HALF;j++){const i=2*j,c=last[i]-from[i],l=last[i+1]-from[i+1];if(c||l)ranAt[j]=wins;if(wins-ranAt[j]>3||!l&&!a[i+1]&&!b[i+1]&&c+a[i]+b[i]<24)away[j]++;b[i]=a[i];b[i+1]=a[i+1];a[i]=c;a[i+1]=l}wins++}
 act.fill(0);fr=0;from.set(last)};
const key=(code,down)=>{const e=new KeyboardEvent(down?"keydown":"keyup",{code,key:code.replace("Key","").toLowerCase(),target:document.body});document.dispatchEvent(e);G.dispatchEvent(e)};
const mouse=(down)=>{const e=new MouseEvent(down?"mousedown":"mouseup",{button:0,clientX:422,clientY:195,target:document.getElementById("game")||document.body});document.dispatchEvent(e);G.dispatchEvent(e)};
const run=(n)=>{while(n-->0){turn();look(true);if(fr>=40)close()}};
const settle=(n)=>{runFor(n);look(false);from.set(last)};
runFor(4000,()=>CBZ.bootComplete);runFor(60);const C=CBZ;
if(SCENE==="gate"||SCENE==="fight")try{C.setCityOrigin("president")}catch(e){}
document.getElementById("playBtn").click();runFor(9000,()=>C.game.state==="playing"&&!C.loadScreen.up());
built=__cbzRuns.slice();say(PAGE,SCENE,C.game.state,"up",C.loadScreen.up(),"frames",frames,((preciseTime()-T0)).toFixed(1)+"s",mem());look(false);from.set(last);
const P=C.player,at=(x,z)=>P.pos.set(x,(C.floorAt(x,z)||0)+.1,z),T=FRAMES;
// (Gang City begins high up in a tower: down to the nearest man in the street)
if(P.pos.y>60){let q=null,d=1e9;for(const p of C.cityPeds)if(p.pos&&p.pos.y<12){const e=Math.hypot(p.pos.x-P.pos.x,p.pos.z-P.pos.z);if(e<d){d=e;q=p}}if(q){P.pos.copy(q.pos);P.pos.x+=1.5}}
if(SCENE==="gate"){settle(40);run(T/3);at(800,-706);settle(150);run(T*2/3)}
else if(SCENE==="fight"){at(800,-706);settle(150);try{C.cityEquip&&C.cityEquip("Pistol")}catch(e){fail("equip",e)}for(let i=0;i<T/20;i++){mouse(1);run(10);mouse(0);if(i%4===0){key("KeyR",1);key("KeyR",0)}if(i%3===0)try{C.cityAirstrikeExplosion(P.pos.x+14+i,P.pos.z+10,{})}catch(e){fail("blast",e)}run(10)}}
else if(SCENE==="walk"){settle(40);key("KeyW",1);run(T/3);key("ShiftLeft",1);run(T/3);key("Space",1);run(10);key("Space",0);run(T/3);key("KeyW",0)}
else if(SCENE==="drive"){const x=P.pos.x,z=P.pos.z,c=C.citySpawnOwnedCar(x+5,z,"Bison Stampede");C.cityEnterVehicle(c,{instant:true});settle(60);key("KeyW",1);run(T/2);key("KeyA",1);run(T/2);key("KeyA",0);key("KeyW",0)}
/* shots: what runs in the very step of a shot (the trigger, the round, the blood), and what only in the three frames after one.
   People of every kind hit in every place, cars, glass, walls, the ground, with four guns. */
else if(SCENE==="shots"){
 const snap=new Uint32Array(N),inStep=new Uint16Array(HALF),after=new Uint16Array(HALF),calm=new Uint8Array(HALF),mark=new Uint8Array(HALF);let open=0,shots=0;
 const ran=(f)=>{for(let i=0;i<N;i+=2)if(__cbzRuns[i]!==snap[i]||__cbzRuns[i+1]!==snap[i+1])f(i/2)};
 const step=(f)=>{if(!open)return f();snap.set(__cbzRuns);try{return f()}finally{ran(j=>{mark[j]|=1})}};
 for(const e of C.always)if(e.order===52||e.order===54||e.order===8){const f=e.fn;e.fn=function(a,b){return step(()=>f.call(this,a,b))}}
 const S={x:800,z:-706,yaw:0};C.game.invuln=1e9;C.onAlways(1,()=>{P.pos.set(S.x,(C.floorAt(S.x,S.z)||0)+.03,S.z);P.vy=0;P.grounded=true;if(C.cam){C.cam.yaw=S.yaw}});
 const aim=(x,y,z)=>{const e=C.camera.matrixWorld.elements,dx=x-e[12],dz=z-e[14];S.yaw=Math.atan2(-dx,-dz);C.fpsPitch(Math.atan2(y-e[13],Math.hypot(dx,dz)))};
 const near=(L,r)=>(L||[]).filter(q=>q&&q.pos&&!q.dead&&Math.hypot(q.pos.x-S.x,q.pos.z-S.z)<r).sort((a,b)=>Math.hypot(a.pos.x-S.x,a.pos.z-S.z)-Math.hypot(b.pos.x-S.x,b.pos.z-S.z));
 const fire=(at)=>{if(at)aim(...at());turn();if(at)aim(...at());turn();mark.fill(0);open=1;const b=__cbzRuns.slice();step(()=>C.fpsFire(true));for(let i=0;i<4;i++){if(i===2)C.fpsFire(false);turn()}open=0;
  for(let j=0;j<HALF;j++){if(mark[j])inStep[j]++;else if(__cbzRuns[2*j]!==b[2*j]||__cbzRuns[2*j+1]!==b[2*j+1])after[j]++}shots++;runFor(6)};
 const spots=()=>{S.x=P.pos.x;S.z=P.pos.z};
 if(P.pos.y<60&&PAGE!=="gang-city.html"){S.x=775;S.z=-775}else spots();
 runFor(200);for(let k=0;k<3;k++){snap.set(__cbzRuns);runFor(60);ran(j=>{calm[j]=1})}
 const body=(t,y)=>()=>[t.pos.x,(t.pos.y||0)+y,t.pos.z];
 for(const gun of ["Rifle","Pistol","Shotgun","SMG"]){
  try{C.cityGiveWeapon(gun)}catch(e){fail("gun",e)}C.game.cityHolstered=false;C.playerHolster(false);C.fpsSetActive(true);C.fpsAddAmmo(600);runFor(40);
  const cops=near(C.cityCops,60),men=near(C.cityPeds,50),cars=near(C.cityCars,60),hs=[1.25,1.62,.5,1,.25,1.62,1.25];
  for(let k=0;k<7;k++){const t=k%3===0&&cops.length?cops[k%cops.length]:men[k%Math.max(1,men.length)];if(!t)continue;fire(body(t,hs[k]));C.fpsAddAmmo(60);if(t.dead)fire(body(t,.15))}
  for(let k=0;k<3&&cars[k];k++)fire(body(cars[k],[.7,1.25,.3][k]));
  for(let k=0;k<5;k++){S.yaw+=1.25;C.fpsPitch([.03,-.05,-.7,.25,.02][k]);runFor(12);fire(null)}
 }
 say("shots",shots);writeFile(arguments[4],JSON.stringify({shots,inStep:[...inStep.entries()].filter(e=>e[1]),after:[...after.entries()].filter(e=>e[1]&&!calm[e[0]])}));showErrs(8);quit();
}
close();say(SCENE,"at",P.pos.x|0,P.pos.y|0,P.pos.z|0,"peds",C.cityPeds.length,"hp",P.hp|0,C.game.state,"driving",!!P.driving);showErrs(8);
const o={};let n=0;for(let i=0;i<N;i+=2){const v=__cbzRuns[i]+__cbzRuns[i+1],b=built[i]+built[i+1];if(v){o[i/2]=[b,v-b,Math.max(most[i],most[i+1]),high[i],away[i/2],__cbzRuns[i]];n++}}
writeFile(arguments[4],JSON.stringify({frames:T,wins,o}));say("ran",n,((preciseTime()-T0)).toFixed(0)+"s");quit();
