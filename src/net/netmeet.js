// Talks between two players who are Presidents (president.html): one asks,
// the other accepts, or would rather be the host himself, and then both sign
// the same agenda on the world's clock.
// Two friends in one world need none of this: they ring each other and send
// where they stand (net/netphone.js).
(function (C) {
  "use strict";
  let net = C?.net, office = null;
  if (!net || C.netMeet) return;
  const book = new Map(), numbers = new Map();
  const clock = () => performance.now();
  const TTL = 45000;
  let serial = 0, sequence = 0, call = null;
  const online = () => !!office && C.game.mode === "city" && net.open && !!office.country(net.id);
  const ready = () => online() && C.game.state === "playing" && !C.game.busted && C.player && !C.player.dead;
  const note = text => C.city?.note?.(text, 2.5);
  const fail = why => ({ok:false, why});
  const expired = () => fail("This invitation has expired.");

  // Neither names nor a room's numeric IDs are stable identities. A row in
  // the phone log belongs to exactly one membership, even after reconnect.
  function member(id) {
    if (!online() || !Number.isSafeInteger(id) || id <= 0 || id === net.id) return null;
    const row = net.list.find(p => p.id === id);
    if (!row?.name || row.bot || row.npc) return null;
    let p = book.get(id);
    if (!p || p.row !== row || p.sourceName !== row.name) {
      if (p) numbers.delete(p.number);
      p = {id, row, sourceName:row.name, name:C.net.cleanName(row.name), number:"peer:" + ++serial, last:0, cooldown:0};
      book.set(id, p);
      numbers.set(p.number, p);
    }
    return p;
  }
  function available(p) {
    return !!p && member(p.id) === p && !!office.country(p.id);
  }
  const has = id => available(numbers.get(id));
  function contacts() {
    const out = [];
    if (online()) for (const id of net.list.map(p => p.id)) {
      const p = member(id);
      if (available(p)) out.push({id:p.number, kind:"player", name:p.name});
    }
    return out;
  }
  function send(q, op, data) {
    if (member(q.p.id) !== q.p) return false;
    return net.sendTo(q.p.id, {t:"ev", e:"meet", to:q.p.id, n:q.n, op, ...data});
  }
  function valid(q) {
    return !!q && call === q && q.until > clock() && ready() && available(q.p);
  }
  function finish(q, op) {
    if (!q || call !== q) return;
    call = null;
    if (op) send(q, op);
  }
  function dropLine(p) {
    const phone = C.phoneApps, line = phone?.conv();
    if (line?.state === "talk" && line.id === p?.number) phone.hangup();
  }
  function tick() {
    if (!call || valid(call)) return;
    const q = call;
    finish(q, "cancel");
    dropLine(q.p);
    if (q.stage !== "in" && ready()) note("No answer from " + q.p.name + ".");
  }
  // The two estates share a political world, not a street map. Each
  // president signs the same agenda independently on the world clock.
  function agreed(q) {
    finish(q);
    const by = (q.stage === "out") !== q.counter ? net.id : q.p.id;
    office.start(q.p.id, q.host, q.n, by);
  }
  function offer(p, host, previous) {
    tick();
    if (!ready() || !available(p)) return fail("Unavailable.");
    if (previous ? !valid(previous) : !!call) return previous ? expired() : fail("Another call is in progress.");
    const q = call = {p, host, n:previous?.n ?? ++sequence, stage:"out", counter:!!previous, until:clock()+TTL};
    if (!send(q, previous ? "counter" : "offer", {here:host})) {
      finish(q);
      return fail("Call failed.");
    }
    return {ok:true, line:previous ? "Counteroffer sent." : "Invitation sent."};
  }
  function script(id) {
    tick();
    const p = numbers.get(id);
    if (!ready() || !available(p)) return {line:"Unavailable.", choices:[]};
    if (call) {
      const q = call;
      if (q.p !== p || q.stage !== "out") return {line:"Line busy.", choices:[]};
      return {line:"Waiting for a reply.", choices:[{id:"cancel", label:"Cancel invite", run() {
        if (!valid(q)) return expired();
        finish(q, "cancel");
        return {ok:true,line:"Invitation cancelled."};
      }}]};
    }
    const guard = () => ready() && available(p);
    return office.agenda(p.id,guard) || {line:"Talks with " + office.country(p.id).name, choices:[
      {id:"invite", label:"Host talks", run:() => offer(p,true)},
      {id:"visit", label:"Ask them to host", run:() => offer(p,false)},
    ]};
  }
  function incoming(p, n, host, counter) {
    const phone = C.phoneApps;
    const q = call = {p, n, host, counter, stage:"in", until:clock()+TTL, key:"meet:" + p.number + ":" + n + ":" + Number(counter)};
    if (!ready() || !phone?.ring || phone.ringing() || phone.conv()?.state === "talk") {
      finish(q,"busy");
      return;
    }
    const choices = [{id:"accept", label:"Accept", run() {
      if (!valid(q) || q.stage !== "in") return expired();
      q.stage = "waiting";
      if (!send(q, "yes", {})) { finish(q); return expired(); }
      return {ok:true,line:"Accepted."};
    }}];
    if (!counter) choices.push({id:"counter", label:host ? "You host" : "I'll host",
      run:() => q.stage === "in" ? offer(p,!host,q) : expired()});
    function decline() {
      if (!valid(q) || q.stage !== "in") return expired();
      finish(q,"no");
      return {ok:true,line:"Declined."};
    }
    choices.push({id:"decline",label:"Decline",run:decline});
    const line = host ? "Will you host our talks?" : "Can " + office.country(p.id).name + " host our talks?";
    if (!phone.ring({id:p.number, key:q.key, name:p.name, line, choices, onMissed:decline, voicemail:line})) finish(q,"busy");
  }
  function receive(m) {
    if (m.to !== net.id || !Number.isSafeInteger(m.n) || m.n <= 0) return;
    const p = member(m.id);
    if (!p) return;
    tick();
    const q = call;
    if (m.op === "offer") {
      if (typeof m.here !== "boolean" || m.n <= p.last) return;
      p.last = m.n;
      if (q || !available(p) || clock() < p.cooldown) return void send({p,n:m.n},"busy");
      p.cooldown = clock()+5000;
      return incoming(p,m.n,!m.here,false);
    }
    if (!q || q.p !== p || q.n !== m.n) return;
    if (m.op === "cancel" || m.op === "no" || m.op === "busy") {
      finish(q);
      dropLine(p);
      note(m.op === "cancel" ? "Invitation cancelled." : p.name + (m.op === "no" ? " declined." : " is busy."));
    } else if (m.op === "counter" && q.stage === "out" && !q.counter && m.here === q.host) {
      incoming(p,q.n,!q.host,true);
    } else if ((m.op === "yes" && q.stage === "out") || (m.op === "confirm" && q.stage === "waiting")) {
      if (m.op === "yes" && !send(q,"confirm",{})) return;
      agreed(q);
    }
  }
  function forget(id) {
    if (call && (id == null || call.p.id === id)) finish(call);
    if (id == null) {
      for (const row of book.values()) dropLine(row);
      numbers.clear();
      book.clear();
    } else {
      const row = book.get(id);
      if (row) { dropLine(row); numbers.delete(row.number); }
      book.delete(id);
    }
  }
  function presidents(session, api) {
    forget();
    office = api;
    net = session;
    net.on("meet", m => { if (net === session) receive(m); });
    net.on("leave", id => { if (net === session) forget(id); });
    net.on("close", () => { if (net === session) forget(); });
  }
  C.onAlways(61.13, tick);
  C.netMeet = {contacts, script, has, presidents, live:key => !!key && key === call?.key && valid(call)};
})(window.CBZ);
