/* ============================================================
   frontier/racing.js   Where Frontier's horse course and dog track lie
   (city/course_horse.js, city/course_dog.js). The ground of each is kept
   from the first (F.reserved: level, no trees, no town grows over it) and
   each has a road of its own to the highway (F.routes). F.coursesStand
   raises them; F.courseSights puts them among the places one can go.
============================================================ */
(function (C) {
  "use strict";
  const F = C && C.frontier, K = C && C.courseKit;
  if (!F || !F.reserved || !F.routes || !K || !K.HORSE || !K.DOG) return;
  const L = [K.HORSE, K.DOG].map(spec => {
    const r = K.rectOf(spec), hx = (r.maxX - r.minX) / 2 + 4, hz = (r.maxZ - r.minZ) / 2 + 4, x = (r.minX + r.maxX) / 2, z = (r.minZ + r.maxZ) / 2;
    F.reserved.push({ id: "course-" + spec.id, kind: "course", name: spec.name, x, z, r: Math.hypot(hx, hz), hx, hz, flat: 1 });
    const way = K.SITES.frontier[spec.id].way; if (way) F.routes.push(way);
    return { spec, x, z };
  });
  F.coursesStand = C.steps(K.standSteps);
  F.courseSights = () => L.map(q => { const d = new K.Site(q.spec.id, null).w(...q.spec.door); return { x: d[0], z: d[1], label: q.spec.name, icon: q.spec.kind, note: q.spec.subtitle.toLowerCase(), kind: "place" }; });
})(window.CBZ);
