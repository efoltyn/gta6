/* A presidential order names one person. The marker is their last address,
   never an area of effect. sentmen.js owns the answer, pursuit, witnesses
   and outcome, including orders already given by phone or in the office. */
(function (C) {
  "use strict";
  if (!C || C.presidentAttempt) return;

  const seat = () => !C.player?.dead && C.presidency?.seat?.()?.id;
  const director = role => C.sentMen?.heads()[role] && C.presidentStaff?.person(role);
  const same = (a, b) => !!(a && b && a.name === b.name && (a.sid || null) === (b.sid || null));
  const failed = why => ({ ok: false, why });

  function status(role) {
    return C.sentMen?.out(role).find(o => o.role && o.verb === "kill" && o.state !== "back" && !o.result) || null;
  }
  function cancel(role) {
    const order = seat() && status(role);
    if (!order || !C.sentMen.callOff(order.role, order.id)) return failed("Too late to call them back.");
    return { ok: true, line: "I'm calling them back." };
  }
  function available(role = "bureau") {
    // Menus poll this while moving. Build the roster only on opening the map.
    return !!(seat() && C.fullMap?.pick && C.presidentMeet && director(role) && !status(role));
  }
  function reply(role, from, line) {
    const actor = C.presidentStaff?.bodyOf?.(role), p = C.player?.pos;
    if (p && actor?.pos && !actor.dead && Math.hypot(actor.pos.x - p.x, (actor.pos.y || 0) - (p.y || 0), actor.pos.z - p.z) < 6 && C.citySay) {
      C.citySay(actor, line, null, 3.2);
    } else {
      C.speech?.phone?.(line, { secs: 3 });
      C.cityPhoneNotify?.({ app: "messages", from, text: line, tv: false });
    }
  }

  function pick(role = "bureau", selectedId) {
    const country = seat(), head = director(role), S = C.sentMen;
    if (!country || !head || !available(role)) return failed("No team available.");
    const people = new Map(), targets = [];
    const choices = selectedId == null ? S.targets(role) : [S.target(selectedId, role)].filter(Boolean);
    for (const { person, at } of choices) {
      const { id, name, sid, title } = person;
      people.set(id, { id, name, sid });
      targets.push({ id, label: name, detail: title || "", x: at.x, z: at.z });
    }
    if (!targets.length) return failed("No one we can locate.");
    let closed = false;
    function validateAt(x, z, item) {
      if (closed || country !== seat() || !same(head, director(role))) return "Command changed.";
      if (status(role)) return "A team is already out.";
      const then = people.get(item?.id);
      if (!then) return "Select a person.";
      const now = S.target(then.id, role);
      if (!now || !same(then, now.person)) return "That person is no longer available.";
      return "";
    }
    const open = C.fullMap.pick({
      title: "ASSASSINATION", tone: "person", targets,
      at: selectedId == null ? null : { x: targets[0].x, z: targets[0].z },
      ask: "Select a person", confirm: "Give order",
      validateAt,
      reviewAt(x, z, item) {
        const person = people.get(item?.id);
        return person ? "Order an attempt on " + person.name + "?" : "";
      },
      onPick(x, z, label, item) {
        const reason = validateAt(x, z, item);
        if (reason) return failed(reason);
        closed = true;
        const result = S.ask(role, item.id, "kill", people.get(item.id));
        reply(role, head.name, result.line);
        return result;
      },
      onCancel() { closed = true; },
    });
    if (!open) closed = true;
    return open ? { ok: true, picking: true } : failed("Map unavailable.");
  }

  C.presidentAttempt = { pick, available, status, cancel };
})(window.CBZ);
