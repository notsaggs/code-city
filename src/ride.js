// Go into the city: fly a small plane, drive a car or walk. Uses the same clock and scene as the view from above.
const Ride = (() => {
  const { scene, camera, plain, box, round, ball } = City;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), toward = (a, b, k) => a + (b - a) * k, soft = (rate, dt) => 1 - Math.exp(-rate * dt);
  const KINDS = {
    plane: { radius: .3, back: 3.6, up: 1, fov: 62, sight: 70, aimUp: .25, keys: matchMedia("(pointer:coarse)").matches ? "Stick to steer. Trick rolls to the side of the stick, and loops if you climb" : "Arrows or WASD to steer, Shift to go faster. Q and E to roll, or to loop while you climb", action: "Faster" },
    car: { radius: .17, long: .24, back: 1.95, up: .74, fov: 60, sight: 42, aimUp: .3, keys: "Arrows or WASD to drive, Space to brake, Shift to go faster", action: "Faster" },
    walk: { radius: .08, eyes: .335, fov: 70, sight: 34, keys: matchMedia("(pointer:coarse)").matches ? "Stick to walk, drag to look around" : "WASD to walk, Shift to run, Space to jump. Click to look with the mouse, Esc to let it go", action: "Jump" },
    bhop: { radius: 16 * Bhop.UNIT, eyes: Bhop.CS.eyes * Bhop.UNIT, fov: 73.7, sight: 40, keys: "Hold Space to hop. In the air let go of W, then hold A or D and move the mouse to that side. F to inspect. Click to aim, Esc to let go", action: "Jump" }
  };
  let mode = null, kind = null, last = 0, entering = 0, crash = 0, frames = 0, hits = 0, onHit = () => {};
  const me = { x: 0, y: 0, z: 0, turn: 0, pitch: 0, roll: 0, speed: 0, aside: 0, fall: 0, step: 0 };
  const trick = { kind: "", way: 1, t: 0, asked: 0, spin: 0, loop: 0, ahead: 0, up: 0 }; // what the plane is doing, and how far that takes it from its way
  const look = { turn: 0, tilt: 0, held: false }, view = { turn: 0, from: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 34 };
  const keys = new Set(), stick = { x: 0, y: 0, action: false };

  /* ---------- the plane, the car and the person ---------- */
  const actors = new THREE.Group();
  scene.add(actors);
  const paint = {};
  const part = (parent, geometry, color, size, at, more) => {
    const key = color + JSON.stringify(more || ""), m = new THREE.Mesh(geometry, paint[key] = paint[key] || plain(color, { roughness: .45, ...more }));
    m.scale.set(...size); m.position.set(...at); m.castShadow = true;
    parent.add(m);
    return m;
  };
  const joint = (parent, at) => { const g = new THREE.Group(); g.position.set(...at); parent.add(g); return g; };
  const make = f => { const g = new THREE.Group(); g.visible = false; g.rotation.order = "YXZ"; actors.add(g); return Object.assign(f(g) || {}, { group: g }); };
  const METRE = Kit.METRE, RED = "#c4190f";
  const solid = (parent, parts) => { const m = new THREE.Mesh(Kit.model(parts, METRE), City.kit.userData.bare); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

  const plane = make(g => {
    const { PLANE } = Kit, spin = joint(g, [0, PLANE.low * METRE, PLANE.nose * METRE]), disc = new THREE.Mesh(new THREE.RingGeometry(.03, 1.33 * METRE, 32), new THREE.MeshBasicMaterial({ color: "#e9e2d2", transparent: true, opacity: .08, side: THREE.DoubleSide, depthWrite: false }));
    solid(g, PLANE.body); solid(spin, PLANE.propeller);
    disc.position.z = .1 * METRE; spin.add(disc);
    return { spin };
  });
  // Two ribbons of smoke from the tips of the wings while it does a trick
  const SMOKE = 62, smoke = [-1, 1].map(() => {
    const g = new THREE.BufferGeometry(), at = new THREE.BufferAttribute(new Float32Array(SMOKE * 6), 3), tone = new THREE.BufferAttribute(new Float32Array(SMOKE * 8), 4), index = [];
    for (let i = 0; i < SMOKE - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute("position", at); g.setAttribute("color", tone); g.setIndex(index);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.frustumCulled = false; m.visible = false; scene.add(m);
    return { m, at, tone, trail: [] };
  });
  const TIP = new THREE.Vector3(), EYE = new THREE.Vector3();
  function puffOut(dt, on) {
    smoke.forEach((r, n) => {
      r.trail.forEach(p => { p.age += dt; });
      while (r.trail.length && r.trail[r.trail.length - 1].age > .9) r.trail.pop();
      if (on) { TIP.set((n ? 1 : -1) * 4.05 * METRE, 1.07 * METRE, .1 * METRE).applyEuler(plane.group.rotation).add(plane.group.position); if (r.trail.length > 1 && r.trail[1].age - r.trail[0].age < .015) r.trail.shift(); // equally long on a fast screen
        r.trail.unshift({ x: TIP.x, y: TIP.y, z: TIP.z, age: 0 }); r.trail.length = Math.min(r.trail.length, SMOKE); }
      r.m.visible = r.trail.length > 1;
      if (!r.m.visible) return;
      const last = r.trail[r.trail.length - 1];
      for (let i = 0; i < SMOKE; i++) { // wide across the view, from wherever it is seen
        const p = r.trail[i] || last, q = r.trail[i + 1] || last, o = r.trail[i - 1] || p, w = .018 + p.age * .07, a = r.trail[i] ? .75 * (1 - p.age / .9) : 0;
        TIP.set(o.x - q.x, o.y - q.y, o.z - q.z).cross(EYE.set(p.x, p.y, p.z).sub(camera.position)).normalize().multiplyScalar(w);
        for (const k of [-1, 1]) { r.at.setXYZ(i * 2 + (k + 1) / 2, p.x + TIP.x * k, p.y + TIP.y * k, p.z + TIP.z * k); r.tone.setXYZW(i * 2 + (k + 1) / 2, 1, .98, .94, a); }
      }
      r.at.needsUpdate = r.tone.needsUpdate = true;
    });
  }
  const clearSmoke = () => smoke.forEach(r => { r.trail.length = 0; r.m.visible = false; });
  const car = make(g => {
    const { COUPE } = Kit, r = COUPE.r || .33, x = COUPE.hull[3][1] - .086;
    solid(g, Kit.car({ ...COUPE, paint: RED, loose: true }));
    return { r: r * METRE, wheels: [[-x, COUPE.wheels[1]], [x, COUPE.wheels[1]], [-x, COUPE.wheels[0]], [x, COUPE.wheels[0]]].map(([a, b]) => { const j = joint(g, [a * METRE, r * METRE, b * METRE]); j.rotation.order = "YXZ"; solid(j, Kit.wheel(r)); return j; }) };
  });
  // Whoever walks sees through their own eyes: of this body only the shadow is drawn
  const person = make(g => {
    const body = joint(g, [0, .17, 0]);
    part(body, box, "#f2b705", [.105, .125, .06], [0, 0, 0]);
    part(body, ball, "#e0a77d", [.08, .09, .08], [0, .175, 0]);
    const limb = (x, y, color, size) => { const j = joint(body, [x, y, 0]); part(j, box, color, size, [0, -size[1], 0]); return j; };
    const out = { body, legs: [limb(-.027, 0, "#2b3038", [.042, .17, .045]), limb(.027, 0, "#2b3038", [.042, .17, .045])], arms: [limb(-.068, .115, "#f2b705", [.028, .115, .035]), limb(.068, .115, "#f2b705", [.028, .115, .035])] };
    const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    g.traverse(o => { if (o.isMesh) o.material = unseen; });
    return out;
  });
  const actorOf = { plane, car, walk: person, bhop: person }, onFoot = () => mode === "walk" || mode === "bhop";
  const headlight = new THREE.SpotLight("#ffe3b0", 0, 16, .5, .7, 1.2);
  scene.add(headlight, headlight.target);
  const puffs = Array.from({ length: 22 }, () => { const m = new THREE.Mesh(ball, new THREE.MeshStandardMaterial({ color: "#f4efe6", flatShading: true, roughness: 1 })); m.visible = false; actors.add(m); return m; });

  /* ---------- a sign over the door of every building nearby ---------- */
  const doors = new Map(), doorGroup = new THREE.Group();
  scene.add(doorGroup);
  function doorSign(b) {
    const { texture, ratio } = City.lettering(b.path.split("/").pop(), "#fff", "#0b6b43"), p = [], uv = [], index = [];
    const board = (cx, cz, along, wide, sx, sz) => { // a plate facing (sx, sz)
      const h = Math.min(.2, wide / ratio), w = h * ratio / 2, y = b.park ? b.y + .32 : b.y + .56, n = p.length / 3, dx = along ? w * sz : 0, dz = along ? 0 : -w * sx;
      p.push(cx - dx, y, cz - dz, cx + dx, y, cz + dz, cx + dx, y + h, cz + dz, cx - dx, y + h, cz - dz);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1); index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    const o = .06;
    if (b.park) { board(b.x, b.z + .01, true, 1.6, 0, 1); board(b.x, b.z - .01, true, 1.6, 0, -1); }
    else {
      board(b.x, b.z + b.d / 2 + o, true, b.w * .9, 0, 1); board(b.x, b.z - b.d / 2 - o, true, b.w * .9, 0, -1);
      board(b.x + b.w / 2 + o, b.z, false, b.d * .9, 1, 0); board(b.x - b.w / 2 - o, b.z, false, b.d * .9, -1, 0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture }));
    m.material.color.setScalar(.75 + City.light * .35);
    doorGroup.add(m);
    return m;
  }
  function dropDoor(i) { const m = doors.get(i); doorGroup.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); doors.delete(i); }
  function openDoors() {
    const far = i => { const b = City.buildings[i]; return Math.hypot(Math.max(0, Math.abs(b.x - me.x) - b.w / 2), Math.max(0, Math.abs(b.z - me.z) - b.d / 2)); };
    const near = [...City.around(me.x, me.z)].filter(i => City.buildings[i].k > .1).map(i => [far(i), i]).filter(n => n[0] < 8).sort((a, b) => a[0] - b[0]).slice(0, 34);
    const keep = new Set(near.map(n => n[1]));
    [...doors.keys()].forEach(i => { if (!keep.has(i)) dropDoor(i); });
    let made = 0;
    for (const [, i] of near) if (!doors.has(i) && made++ < 6) doors.set(i, doorSign(City.buildings[i]));
    return near[0]?.[0] < 2.5 ? near[0][1] : -1;
  }

  /* ---------- moving around ---------- */
  const down = (...names) => names.some(n => keys.has(n));
  function input() {
    const x = clamp((down("ArrowRight", ...(onFoot() ? [] : ["KeyD"])) ? 1 : 0) - (down("ArrowLeft", ...(onFoot() ? [] : ["KeyA"])) ? 1 : 0) + stick.x, -1, 1);
    const y = clamp((down("ArrowUp", "KeyW") ? 1 : 0) - (down("ArrowDown", "KeyS") ? 1 : 0) + stick.y, -1, 1);
    return { x, y, side: (down("KeyD") ? 1 : 0) - (down("KeyA") ? 1 : 0), fast: down("ShiftLeft", "ShiftRight") || (!onFoot() && stick.action) || (mode === "walk" && Math.hypot(stick.x, stick.y) > .92), space: down("Space") || (onFoot() && stick.action) };
  }
  const STEP = Bhop.CS.step * Bhop.UNIT;
  // Keeps whoever is on the ground out of the walls and on the island. Returns how hard the hit was.
  function collide(r, f = 0, onPush = null) { // f: a point ahead of the middle. onPush(nx, nz, building) hears of every wall
    let bump = 0;
    const X = Math.sin(me.turn) * f, Z = Math.cos(me.turn) * f, push = (nx, nz, depth, i = -1) => { me.x += nx * depth; me.z += nz * depth; onPush?.(nx, nz, i); bump = Math.max(bump, -(Math.sin(me.turn) * nx + Math.cos(me.turn) * nz) * Math.sign(me.speed)); };
    for (const i of City.around(me.x + X, me.z + Z)) {
      const b = City.buildings[i];
      if (b.park || b.k <= .02 || me.y > b.y + b.now) continue;
      const dx = me.x + X - b.x, dz = me.z + Z - b.z, ox = Math.abs(dx) - b.w / 2, oz = Math.abs(dz) - b.d / 2;
      if (ox > r || oz > r) continue;
      if (ox > 0 && oz > 0) { const d = Math.hypot(ox, oz); if (d < r && d > 0) push(Math.sign(dx) * ox / d, Math.sign(dz) * oz / d, r - d, i); }
      else if (ox > oz) push(Math.sign(dx) || 1, 0, r - ox, i);
      else push(0, Math.sign(dz) || 1, r - oz, i);
    }
    const circle = (o, r2) => { const dx = me.x + X - o.x, dz = me.z + Z - o.z, d = Math.hypot(dx, dz); if (d < r + r2 && d > .001) push(dx / d, dz / d, r + r2 - d); };
    const over = top => mode === "bhop" && me.y > top - STEP; // high enough to be on the roof of a car
    if (me.y < City.ground(me.x, me.z) + .3 || mode === "bhop") {
      for (const p of City.posts(me.x + X, me.z + Z)) if (p.top ? !over(p.top) : me.y < City.ground(me.x, me.z) + .3) circle(p, p.r);
      for (const c of City.cars) if (c.here && !over(c.y + Kit.CARS[c.kind].top) && Math.abs(c.x - me.x) < 2 && Math.abs(c.z - me.z) < 2) for (const k of c.kind > 5 ? [-.6, -.2, .2, .6] : [-.22, .22]) circle({ x: c.x + Math.sin(c.turn) * k, z: c.z + Math.cos(c.turn) * k }, .19);
    }
    const half = City.side / 2 + 5.1, qx = Math.abs(me.x) - half + 9, qz = Math.abs(me.z) - half + 9, d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 9;
    if (d > 0) { const l = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) || 1; push(-Math.sign(me.x) * Math.max(qx, 0) / l, -Math.sign(me.z) * Math.max(qz, 0) / l, d); }
    return bump;
  }
  const blocked = off => { for (let d = 1; d < 22; d += 1) if (City.solid(me.x + Math.sin(me.turn + off) * d, me.y, me.z + Math.cos(me.turn + off) * d, 1.1) >= 0) return d; return 99; }; // how far the first wall is
  // How much to lean to go towards `want` (an angle from here) without hitting anything: the closest free way
  function dodge(want) {
    let best = 0, score = -1e9;
    for (let off = -1.6; off <= 1.61; off += .2) { const s = Math.min(22, blocked(off)) - Math.abs(off - clamp(want, -1.6, 1.6)) * 2.2 - Math.abs(off + me.roll * .4) * .8; if (s > score) { score = s; best = off; } }
    return clamp(-best * 1.7, -1.1, 1.1);
  }
  // Q and E: a roll to that side, or a loop when the nose is up. The plane keeps its way and turns around it.
  const ROLL = .95, LOOP = 1.9, RADIUS = 2.5;
  function perform(dt, up) {
    const way = down("KeyE") ? 1 : down("KeyQ") ? -1 : trick.asked;
    if (!trick.kind && way) { Object.assign(trick, { kind: up ? "loop" : "roll", way, t: 0, asked: 0 }); me.steered = true; }
    if (!trick.kind) return;
    if (trick.t < .5) trick.asked = 0; // asked for near the end, the next one follows
    trick.t += dt / (trick.kind === "roll" ? ROLL : LOOP);
    const t = Math.min(1, trick.t), e = t * t * (3 - 2 * t);
    if (trick.kind === "roll") {
      trick.spin = trick.way * e * Math.PI * 2; trick.up = Math.sin(t * Math.PI) * .35;
      const side = trick.way * 1.5 * Math.sin(t * Math.PI) ** 2 * dt / ROLL * 2; // gets out of the way of a tower
      me.x -= Math.cos(me.turn) * side; me.z += Math.sin(me.turn) * side;
    } else { trick.loop = e * Math.PI * 2; trick.up = RADIUS * (1 - Math.cos(trick.loop)); trick.ahead = RADIUS * Math.sin(trick.loop); }
    if (t >= 1) endTrick();
  }
  function endTrick() { Object.assign(trick, { kind: "", t: 0, spin: 0, loop: 0, ahead: 0, up: 0 }); }
  const step = {
    plane(i, dt) {
      if (crash > 0) return;
      perform(dt, i.y > .3);
      me.speed = toward(me.speed, i.fast ? 21 : 11, soft(1.4, dt));
      if (i.x || i.y || i.fast) me.steered = true;
      if (me.steered) { me.pitch = toward(me.pitch, trick.kind === "loop" ? 0 : i.y * .62, soft(2.6, dt)); me.roll = toward(me.roll, i.x * .95, soft(3.2, dt)); }
      let turnBy = me.roll * 1.35;
      const out = Math.hypot(me.x, me.z) - (me.steered ? City.side * .75 + 16 : City.side * .4 + 2), home = Math.atan2(-me.x, -me.z), diff = Math.atan2(Math.sin(home - me.turn), Math.cos(home - me.turn));
      if (!me.steered) { me.roll = toward(me.roll, dodge(out > 0 ? diff : 0), soft(5, dt)); turnBy = me.roll * 1.6; } // until somebody steers it stays over the city, between the towers
      else if (out > 0) { me.turn += diff * soft(.9, dt); me.roll = toward(me.roll, clamp(-diff, -.9, .9), soft(3, dt)); turnBy = 0; } // turns back by itself before getting lost at sea
      me.turn -= turnBy * dt;
      if (!me.steered) me.pitch = toward(me.pitch, blocked(0) < 9 ? .62 : clamp((me.low - me.y) * .1, -.12, .12), soft(4, dt));
      const c = Math.cos(me.pitch);
      me.x += Math.sin(me.turn) * c * me.speed * dt; me.z += Math.cos(me.turn) * c * me.speed * dt; me.y += Math.sin(me.pitch) * me.speed * dt;
      const on = Math.max(Math.abs(me.x), Math.abs(me.z)) < City.side / 2 + 5 ? City.ground(me.x, me.z) : -2.2;
      if (me.y < on + .34) { me.y = on + .34; me.pitch = Math.max(0, me.pitch); }
      const top = Math.max(30, City.tallest + 16);
      if (me.y > top) { me.y = top; me.pitch = Math.min(0, me.pitch); }
      const sx = Math.sin(me.turn), sz = Math.cos(me.turn), lean = me.roll + trick.spin;
      for (const [f0, s] of [[.35, 0], [0, .6], [0, -.6]]) {
        const f = f0 * Math.cos(trick.loop) + trick.ahead, hit = City.solid(me.x + sx * f - sz * s * Math.cos(lean), me.y + trick.up - s * Math.sin(lean), me.z + sz * f + sx * s * Math.cos(lean), .03);
        if (hit >= 0) { boom(hit); return; }
      }
      plane.spin.rotation.z += dt * 34;
    },
    car(i, dt) {
      const top = i.fast ? 11.5 : 7;
      if (i.space) me.speed = toward(me.speed, 0, soft(4.5, dt));
      else if (i.y) me.speed += clamp(i.y * (i.y < 0 && me.speed <= 0 ? 3 : top) - me.speed, -14 * dt, 7 * dt);
      else me.speed = toward(me.speed, 0, soft(.9, dt));
      const grip = clamp(Math.abs(me.speed) / 2.2, 0, 1) * Math.sign(me.speed);
      me.step = toward(me.step, i.x, soft(7, dt));
      me.turn -= me.step * grip * (2.5 - Math.abs(me.speed) * .085) * dt;
      me.x += Math.sin(me.turn) * me.speed * dt; me.z += Math.cos(me.turn) * me.speed * dt;
      const { radius, long } = KINDS.car, bump = Math.max(collide(radius, long), collide(radius, -long), collide(radius));
      if (bump > .2) me.speed *= bump > .75 ? -.25 : 1 - bump * .5;
      me.y = toward(me.y, City.ground(me.x, me.z), soft(16, dt));
      me.roll = toward(me.roll, -me.step * grip * Math.min(.09, Math.abs(me.speed) * .012), soft(8, dt));
      const f = .3, front = City.ground(me.x + Math.sin(me.turn) * f, me.z + Math.cos(me.turn) * f), back = City.ground(me.x - Math.sin(me.turn) * f, me.z - Math.cos(me.turn) * f);
      me.pitch = toward(me.pitch, (front - back) * .8, soft(12, dt));
      car.wheels.forEach((w, n) => { w.rotation.x += me.speed * dt / car.r; if (n < 2) w.rotation.y = -me.step * .5; });
    },
    walk(i, dt) {
      const want = i.y * (i.fast ? 3.1 : 1.35) * (i.y < 0 ? .6 : 1);
      me.speed = toward(me.speed, want, soft(10, dt));
      me.aside = toward(me.aside, i.side * (i.fast ? 2.2 : 1.1), soft(10, dt));
      me.turn -= i.x * 2.1 * dt;
      const s = Math.sin(me.turn), c = Math.cos(me.turn);
      me.x += (s * me.speed - c * me.aside) * dt; me.z += (c * me.speed + s * me.aside) * dt;
      collide(KINDS.walk.radius);
      const on = City.ground(me.x, me.z);
      if (i.space && me.y <= on + .01) me.fall = 1.75;
      me.fall -= 6.2 * dt; me.y += me.fall * dt;
      if (me.y <= on) { me.y = me.y < on - .02 ? toward(me.y, on, soft(18, dt)) : on; me.fall = 0; }
      const pace = Math.hypot(me.speed, me.aside);
      me.step += pace * dt * 9.5;
      const swing = Math.sin(me.step) * clamp(pace * .62, 0, 1.05);
      person.legs[0].rotation.x = swing; person.legs[1].rotation.x = -swing;
      person.arms[0].rotation.x = -swing * .8; person.arms[1].rotation.x = swing * .8;
      person.body.position.y = .17 + Math.abs(Math.cos(me.step)) * .008; person.body.rotation.x = me.speed * .045;
    }
  };
  let seenTurn = 0, seenTilt = 0;
  /* ---------- bunnyhopping: the rules are in bhop.js ---------- */
  const hop = { now: null, was: null, turn: 0, tilt: 0, left: 0, tap: 0, lift: 0, best: 0, top: 0, bumped: -9, landed: false, clock: 0 };
  const world = {
    move(s, dx, dz) {
      const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .05));
      Object.assign(me, { x: s.x, y: s.y, z: s.z });
      for (let k = 0; k < n; k++) {
        me.x += dx / n; me.z += dz / n;
        collide(kind.radius, 0, (nx, nz, i) => { // what goes against a wall is lost and the rest slides along it
          const into = -(s.vx * nx + s.vz * nz);
          if (into <= 0) return;
          s.vx += nx * into; s.vz += nz * into;
          const lost = -(dx * nx + dz * nz); if (lost > 0) { dx += nx * lost; dz += nz * lost; }
          if (into > 380 && i >= 0 && hop.clock - hop.bumped > 4) { hop.bumped = hop.clock; onBump(City.buildings[i], Math.round(into)); }
        });
      }
      s.x = me.x; s.z = me.z;
    },
    /** The highest thing to stand on that is not above `below`: the street, or the roof of a car */
    floor(x, z, below) {
      let on = City.ground(x, z);
      const roof = top => { if (top > on && top <= below) on = top; };
      for (const p of City.posts(x, z)) if (p.top && Math.hypot(p.x - x, p.z - z) < p.r + .06) roof(p.top);
      for (const c of City.cars) if (c.here && Math.abs(c.x - x) < 1.3 && Math.abs(c.z - z) < 1.3) {
        const k = Kit.CARS[c.kind], sx = Math.sin(c.turn), sz = Math.cos(c.turn), dx = x - c.x, dz = z - c.z;
        if (Math.abs(dx * sx + dz * sz) < k.long * METRE / 2 + .04 && Math.abs(dx * sz - dz * sx) < k.wide + .04) roof(c.y + k.top);
      }
      return on;
    }
  };
  function beginHop() {
    hop.now = Bhop.fresh(me.x, me.y, me.z); hop.was = { ...hop.now };
    Object.assign(hop, { turn: me.turn, tilt: 0, left: 0, tap: 0, lift: 0, best: 0, top: 0, bumped: -9, clock: 0 });
    seenTurn = me.turn; seenTilt = look.tilt;
    const sizes = {}; City.buildings.forEach(b => { const [name, color] = b.language; (sizes[name] = sizes[name] || { name, color, size: 0 }).size += b.size; });
    const all = Object.values(sizes).sort((a, b) => b.size - a.size), most = all.filter(l => l.name !== "Other").slice(0, 3);
    if (!most.length) most.push(all[0] || { name: "Vanilla", color: "#cfd4d8" });
    Knife.start(most.map(l => l.color));
  }
  step.bhop = (i, dt) => {
    const s = hop.now, { tick } = Bhop.CS, touch = Math.abs(stick.x) > .3;
    me.turn -= i.x * (touch && !s.ground ? 1.5 : 2.1) * dt;
    hop.clock += dt; hop.left += dt; hop.landed = false;
    // On a phone the stick turns and goes to that side at once, which is what the mouse and the keys do together
    const want = { ahead: touch && !s.ground ? 0 : i.y, side: clamp(i.side + (touch ? Math.sign(stick.x) * (s.ground ? .3 : 1) : 0), -1, 1), slow: down("ShiftLeft", "ShiftRight"), turn: 0, jump: false }, steps = Math.floor(hop.left / tick);
    for (let n = 1; n <= steps; n++) {
      hop.was = { ...s };
      want.turn = hop.turn + (me.turn - hop.turn) * n / steps; want.jump = i.space || hop.tap > 0;
      if (hop.tap > 0) hop.tap--;
      const air = !s.ground, hops = s.hops, before = s.y;
      Bhop.tick(s, want, world);
      if (s.hops !== hops) { hop.tap = 0; if (s.hops) hop.top = s.took; }
      if (air && s.ground) hop.landed = true;
      if (s.ground && !air) hop.lift -= s.y - before; // the eyes take a moment to go up a curb
      hop.best = Math.max(hop.best, Bhop.speed(s));
    }
    if (steps) { hop.left -= steps * tick; hop.turn = me.turn; }
    hop.lift = toward(hop.lift, 0, soft(14, dt));
    const k = hop.left / tick, a = hop.was, pace = Bhop.speed(s) * Bhop.UNIT;
    Object.assign(me, { x: a.x + (s.x - a.x) * k, y: a.y + (s.y - a.y) * k, z: a.z + (s.z - a.z) * k, speed: pace, aside: 0 });
    me.step += s.ground ? pace * dt * 9.5 : 0;
    const swing = s.ground ? Math.sin(me.step) * clamp(pace * .62, 0, 1.05) : .5;
    person.legs[0].rotation.x = swing; person.legs[1].rotation.x = -swing; person.arms[0].rotation.x = -swing * .8; person.arms[1].rotation.x = swing * .8; person.body.position.y = .17; person.body.rotation.x = 0;
  };
  let onBump = () => {};
  function boom(i) {
    const b = City.buildings[i];
    crash = 1.5; hits++;
    const fx = me.x + Math.sin(me.turn) * trick.ahead, fy = me.y + trick.up, fz = me.z + Math.cos(me.turn) * trick.ahead;
    endTrick(); clearSmoke(); Object.assign(me, { x: fx, y: fy, z: fz });
    plane.group.visible = false;
    puffs.forEach((p, n) => { const a = n * 2.4; p.visible = true; p.position.set(fx, fy, fz); p.userData.v = [Math.cos(a) * (1 + n % 3), 1.4 + n % 5 * .5, Math.sin(a) * (1 + n % 3)]; p.userData.s = .3 + n % 4 * .14; });
    onHit(b, hits);
  }
  function afterCrash(dt) {
    crash -= dt;
    puffs.forEach(p => { const v = p.userData.v, k = clamp(crash / 1.5, 0, 1); p.position.x += v[0] * dt * k; p.position.y += v[1] * dt * k; p.position.z += v[2] * dt * k; p.scale.setScalar(p.userData.s * (1.9 - k) * Math.min(1, k * 2.2)); });
    if (crash > 0) return;
    puffs.forEach(p => { p.visible = false; });
    me.x -= Math.sin(me.turn) * 5; me.z -= Math.cos(me.turn) * 5; me.y = City.tallest + 5; me.pitch = me.roll = 0; me.speed = 11;
    plane.group.visible = true;
  }

  /* ---------- camera ---------- */
  const P = new THREE.Vector3(), T = new THREE.Vector3(), L = new THREE.Matrix4(), G = new THREE.Quaternion(), E = new THREE.Euler();
  function show(P, G, fov, dt) {
    if (camera.aspect < 1) fov += 12;
    if (entering > 0) {
      entering = Math.max(0, entering - dt / 1.25);
      const e = 1 - entering, s = e * e * (3 - 2 * e);
      camera.position.lerpVectors(view.from, P, s); camera.quaternion.slerpQuaternions(view.quat, G, s); camera.fov = toward(view.fov, fov, s);
    } else { camera.position.copy(P); camera.quaternion.copy(G); camera.fov = toward(camera.fov, fov, soft(5, dt)); }
  }
  function eyes(dt) {
    if (mode === "bhop") { // in this game the view doesn't move with the steps
      P.set(me.x, me.y + kind.eyes + hop.lift, me.z); G.setFromEuler(E.set(look.tilt, me.turn + Math.PI, 0, "YXZ"));
      person.group.visible = entering <= 0;
      return show(P, G, kind.fov, dt);
    }
    const pace = Math.hypot(me.speed, me.aside), bob = clamp(pace, 0, 1.6);
    P.set(me.x, me.y + kind.eyes + (Math.abs(Math.cos(me.step)) - .6) * .011 * bob, me.z);
    P.x -= Math.cos(me.turn) * Math.sin(me.step) * .006 * bob; P.z += Math.sin(me.turn) * Math.sin(me.step) * .006 * bob;
    G.setFromEuler(E.set(look.tilt, me.turn + Math.PI, 0, "YXZ"));
    actorOf.walk.group.visible = entering <= 0;
    show(P, G, kind.fov + clamp(pace - 1.4, 0, 1.7) * 3, dt);
  }
  /** The person drags or moves the mouse by some pixels */
  function turnView(dx, dy, k = 1) {
    if (onFoot()) { me.turn -= dx * .0042 * k; look.tilt = clamp(look.tilt - dy * .0036 * k, -1.35, 1.35); }
    else { look.turn -= dx * .006; look.tilt = clamp(look.tilt + dy * .005, -.3, 1.1); }
  }
  /** The mouse on foot, in counts times sensitivity: .022 degrees each, as in Counter-Strike */
  const aim = (x, y) => { const k = .022 * Math.PI / 180; me.turn -= x * k; look.tilt = clamp(look.tilt - y * k, -1.55, 1.55); };
  function follow(dt, first) {
    if (onFoot()) return eyes(dt);
    const k = kind, moving = Math.abs(me.speed) > .25;
    if (!look.held && moving) { look.turn = toward(look.turn, 0, soft(2.4, dt)); look.tilt = toward(look.tilt, 0, soft(2.4, dt)); }
    const lag = Math.atan2(Math.sin(me.turn - view.turn), Math.cos(me.turn - view.turn));
    view.turn = first ? me.turn : view.turn + lag * soft(4.2, dt);
    const a = view.turn + look.turn, tilt = clamp(look.tilt + (mode === "plane" ? -me.pitch * .55 + clamp((me.y - City.tallest * .6) * .012, 0, .42) : 0), -.35, 1.25), reach = k.back * (1 + Math.max(0, me.speed) * (mode === "car" ? .035 : 0)) + (trick.loop ? Math.sin(trick.t * Math.PI) * 3.4 : 0);
    const behind = Math.min(0, trick.ahead); // in the second half of a loop only the plane is known to be in the open
    T.set(me.x + Math.sin(me.turn) * behind, me.y + k.aimUp + trick.up * .62, me.z + Math.cos(me.turn) * behind);
    const up = Math.atan2(k.up, k.back) + tilt, len = Math.hypot(reach, k.up), dx = -Math.sin(a) * Math.cos(up), dy = Math.sin(up), dz = -Math.cos(a) * Math.cos(up);
    let free = len;
    for (let s = .12; s <= len; s += len / 16) if (City.solid(T.x + dx * s, T.y + dy * s, T.z + dz * s, .06) >= 0) { free = Math.max(.14, s - len / 16); break; }
    view.free = first || free < view.free ? free : toward(view.free, free, soft(3, dt)); // comes close at once, goes back slowly
    P.set(T.x + dx * view.free, Math.max(T.y + dy * view.free, City.ground(me.x, me.z) - (mode === "plane" ? 2 : 0) + .1), T.z + dz * view.free);
    actorOf[mode].group.visible = crash <= 0;
    if (crash > 0) { const s = crash * .1; P.x += Math.sin(crash * 60) * s; P.y += Math.cos(crash * 47) * s; }
    T.x += Math.sin(a) * 1.2; T.z += Math.cos(a) * 1.2; T.y += .1;
    camera.up.set(Math.cos(a) * me.roll * -.3 * (mode === "plane"), 1, Math.sin(a) * me.roll * .3 * (mode === "plane")).normalize();
    L.lookAt(P, T, camera.up); G.setFromRotationMatrix(L); camera.up.set(0, 1, 0);
    let fov = k.fov + (mode === "plane" ? (me.speed - 11) * 1.1 : mode === "car" ? Math.abs(me.speed) * 1.1 : 0);
    show(P, G, fov, dt);
  }

  // Leaves right in front of the camera, or between it and the car or the plane, let you see through them
  function seeThrough() {
    const k = onFoot() ? .3 : entering > 0 ? 0 : 1, wide = onFoot() || crash > 0 ? 0 : mode === "car" ? .34 : .6;
    Kit.uClear.value.set(.25 * k, .75 * k);
    Kit.uSee.value.set(me.x - camera.position.x, me.y + trick.up + .15 - camera.position.y, me.z - camera.position.z, wide * k);
  }

  /* ---------- in and out ---------- */
  // The closest point of a main street, looking along it
  function street(x, z, out, pickedOne) {
    let best = null;
    const rim = City.side * .4;
    for (const l of City.lots) if (l.depth < 3 && l.gap > .4 && Math.min(l.w, l.d) > 3 && l.born <= City.time) {
      const around = 2 * (l.w + l.d);
      for (let s = 0; s < around; s += .8) {
        const p = City.walk(l, s / around, out(l)), d = Math.hypot(p.x - x, p.z - z) + (Math.max(Math.abs(p.x), Math.abs(p.z)) > rim ? 30 : 0) + (l.depth > 1 || l.gap < .6 ? pickedOne ? 6 : 80 : 0); // better a real avenue
        if (!best || d < best.d) { const q = City.walk(l, (s + .4) / around, out(l)); best = { ...p, d, turn: Math.atan2(q.x - p.x, q.z - p.z) }; }
      }
    }
    return best || { x: 0, z: City.side / 2 + 2.5, turn: Math.PI / 2 };
  }
  let closest = -1;
  function start(which, near) {
    Knife.stop(); closest = -1; // the one from before can be of another city
    const inside = !!mode, b = City.buildings[near] || City.buildings.filter(b => !b.park && b.k > .2).sort((a, c) => c.now - a.now)[0] || { x: 0, z: 0, h: 4 };
    const from = inside ? { x: me.x, z: me.z } : b;
    mode = which; kind = KINDS[which];
    Object.values(actorOf).forEach(a => { a.group.visible = a === actorOf[which]; });
    Object.assign(me, { pitch: 0, roll: 0, fall: 0, step: 0, aside: 0 }); Object.assign(look, { turn: 0, tilt: 0, held: false }); crash = 0; endTrick(); clearSmoke(); trick.asked = 0;
    puffs.forEach(p => { p.visible = false; });
    if (which === "plane") {
      if (!inside) { const a = Math.atan2(camera.position.x - b.x, camera.position.z - b.z), far = City.side * .42 + 10; me.x = b.x + Math.sin(a) * far; me.z = b.z + Math.cos(a) * far; me.turn = a + Math.PI + .12; }
      me.y = me.low = Math.max(City.tallest * .55 + 3, 6); me.speed = 11; me.steered = false;
    } else {
      const s = street(from.x, from.z, which === "bhop" ? l => l.gap > 1.4 ? 1.6 : l.gap * .5 : which === "car" ? l => l.gap > 1.4 ? .75 : l.gap * .5 : l => l.depth < 2 && l.gap > .6 ? -.42 : -.2, inside || near >= 0);
      Object.assign(me, { x: s.x, z: s.z, turn: s.turn, speed: 0 });
      me.y = City.ground(me.x, me.z);
      if (which === "bhop") beginHop();
    }
    view.from.copy(camera.position); view.quat.copy(camera.quaternion); view.fov = camera.fov; entering = 1; view.free = 9; last = 0;
    City.walker = which === "plane" ? null : me; City.lead = which === "plane" ? me : null;
    City.aim(Math.round(me.x), Math.round(me.z), kind.sight);
    City.post.lens = 0;
    follow(.016, true);
  }
  function stop() {
    if (!mode) return;
    endTrick(); clearSmoke(); Knife.stop();
    mode = null; City.walker = City.lead = null; headlight.intensity = 0; keys.clear(); Object.assign(stick, { x: 0, y: 0, action: false });
    Object.values(actorOf).forEach(a => { a.group.visible = false; });
    puffs.forEach(p => { p.visible = false; });
    [...doors.keys()].forEach(dropDoor);
    camera.fov = 34;
    Kit.uClear.value.set(0, 0); Kit.uSee.value.w = 0;
    City.aim(0, 0, 0);
  }
  /** Call once per frame. Returns the index of the closest building, or -1. */
  function update(sec) {
    const dt = last ? Math.min(.05, sec - last) : .016;
    last = sec;
    if (entering < .6) { if (crash > 0) afterCrash(dt); step[mode](input(), dt); }
    return settle(dt);
  }
  // Everything that follows whoever moves: the model, the camera, the lights, the shadows and the signs
  function settle(dt) {
    const g = actorOf[mode].group;
    g.position.set(me.x + Math.sin(me.turn) * trick.ahead, me.y + trick.up, me.z + Math.cos(me.turn) * trick.ahead);
    g.rotation.set(-me.pitch - trick.loop, me.turn, me.roll + trick.spin);
    if (mode === "plane") puffOut(dt, !!trick.kind && crash <= 0);
    follow(dt);
    if (mode === "bhop") {
      const s = hop.now, by = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
      if (entering > .6) Knife.play("draw"); // comes out when the ground is near
      Knife.update(dt, { turned: by(me.turn, seenTurn), tilted: look.tilt - seenTilt, pace: s.ground ? clamp(Bhop.speed(s) / 250, 0, 1) : 0, fall: s.vy, landed: hop.landed });
      City.post.held.scene.visible = entering <= .6;
      seenTurn = me.turn; seenTilt = look.tilt;
    }
    seeThrough();
    const sx = Math.sin(me.turn), sz = Math.cos(me.turn);
    headlight.intensity = onFoot() ? 0 : City.light * 2.6;
    headlight.position.set(me.x + sx * .3, me.y + .16, me.z + sz * .3);
    headlight.target.position.set(me.x + sx * 5, me.y - .25, me.z + sz * 5);
    if (frames++ % 2 === 0) City.aim(Math.round(me.x), Math.round(me.z), kind.sight);
    if (frames % 9 === 0) closest = openDoors();
    return closest;
  }

  /* ---------- for the video: nobody at the controls ---------- */
  /** Puts the plane or the walker somewhere. `at` has x, y, z, turn, pitch, roll, speed, step, and where to look (look, tilt). */
  function pose(which, at, dt, first) {
    if (first) {
      stop(); endTrick(); clearSmoke();
      mode = which; kind = KINDS[which]; crash = entering = 0; view.free = 9; view.turn = at.turn;
      Object.values(actorOf).forEach(a => { a.group.visible = a === actorOf[which]; });
      City.walker = which === "plane" ? null : me; City.lead = which === "plane" ? me : null; City.post.lens = 0;
      camera.up.set(0, 1, 0); camera.fov = kind.fov + (camera.aspect < 1 ? 12 : 0);
    }
    Object.assign(me, { aside: 0, fall: 0, pitch: 0, roll: 0, step: 0 }, at);
    Object.assign(look, { turn: at.look || 0, tilt: at.tilt || 0, held: true });
    if (first) { frames = 0; for (let i = 0; i < 6; i++) openDoors(); }
    if (which === "plane") plane.spin.rotation.z += dt * 34;
    settle(dt);
  }
  /** A flight of some seconds between the towers that touches nothing. Returns where the plane is at second t, or null. */
  function flight(seconds) {
    const { side, tallest } = City, speed = clamp(side * .13, 5, 10.5), towers = City.buildings.filter(b => !b.park && b.k > .5).sort((a, b) => b.now - a.now).slice(0, 5);
    let best = null;
    for (const b of towers) for (let n = 0; n < 20; n++) for (const bend of [-.17, 0, .17]) for (const beside of [1.5, 2.6]) for (const share of [.45, .6, .75, .95]) {
      const a = n / 20 * Math.PI * 2, out = Math.max(b.w, b.d) * .7 + beside, y0 = Math.max(4.2, tallest * share), mid = seconds * .5;
      // backwards and forwards from the tower, so that the closest pass is in the middle
      const at = t => { const d = t - mid, h = a + bend * d, x = bend ? (Math.cos(a) - Math.cos(h)) / bend : Math.sin(a) * d, z = bend ? (Math.sin(h) - Math.sin(a)) / bend : Math.cos(a) * d; return { x: b.x + Math.cos(a) * out + x * speed, z: b.z - Math.sin(a) * out + z * speed, y: y0 + d * .28, turn: h, roll: -bend * 2.6 + Math.sin(t * 1.7) * .05, pitch: .02 + Math.sin(t * 1.1) * .02, speed }; };
      let score = -share * 9, ok = true;
      for (let t = -.5; t <= seconds + .3 && ok; t += .09) {
        const p = at(t), c = Math.cos(p.turn), s = Math.sin(p.turn);
        for (const w of [-1.1, 0, 1.1]) if (City.solid(p.x + c * w, p.y - .3, p.z - s * w, .35) >= 0) { ok = false; break; }
        for (const w of [-2.6, 2.6]) if (City.solid(p.x + c * w, p.y, p.z - s * w, .8) >= 0) score += .55;
        if (Math.max(Math.abs(p.x), Math.abs(p.z)) > side * .5) score -= .35;
        for (const d of [.18, .4]) if (Math.max(Math.abs(p.x + s * side * d), Math.abs(p.z + c * side * d)) > side * .5) score -= .3; // the camera looks ahead: better the city than the sea
      }
      if (ok && (!best || score > best.score)) best = { score, at };
    }
    return best && best.at;
  }
  /** A straight piece of sidewalk, with doors on one side and something tall at the end. Returns { at, path } or null. */
  function stroll(seconds, pace) {
    const long = seconds * pace, tall = City.buildings.filter(b => !b.park && b.now > City.tallest * .3), clear = (x, z) => City.solid(x, City.ground(x, z) + .3, z, .1) < 0 && !City.posts(x, z).some(p => Math.hypot(p.x - x, p.z - z) < p.r + .16);
    let best = null;
    for (const l of City.lots) {
      if (l.depth > 3 || l.gap < .4) continue;
      const out = l.depth < 2 && l.gap > .6 ? .42 : .2, x0 = l.x + out, z0 = l.z + out, w = l.w - 2 * out, d = l.d - 2 * out;
      for (const [x, z, dx, dz, room] of [[x0, z0, 1, 0, w], [x0 + w, z0, 0, 1, d], [x0 + w, z0 + d, -1, 0, w], [x0, z0 + d, 0, -1, d]]) for (const way of [1, -1]) for (let s = .7; s + long < room - .7; s += .9) {
        const fx = dx * way, fz = dz * way, sx = x + dx * (way > 0 ? s : room - s), sz = z + dz * (way > 0 ? s : room - s), nx = -dz, nz = dx, doors = new Set(); // n points into the block
        let score = 0;
        for (let m = -.2; m < long + 1.4 && score > -6; m += .3) {
          const px = sx + fx * m, pz = sz + fz * m, y = City.ground(px, pz) + .4, i = City.solid(px + nx * .75, y, pz + nz * .75, .25);
          if (!clear(px, pz)) score -= 7;
          if (i >= 0) { doors.add(i); score += .5; } else score -= .3;
        }
        for (const b of tall) { const ahead = (b.x - sx) * fx + (b.z - sz) * fz - long, off = Math.abs((b.x - sx) * nx + (b.z - sz) * nz); if (ahead > 1 && ahead < 30 && off < 2 + ahead * .3) score += b.now / City.tallest * 1.6; }
        score += Math.min(5, doors.size) * .7 + (l.depth < 2 ? 1 : 0);
        if (score > 0 && (!best || score > best.score)) best = { score, l, sx, sz, fx, fz, nx, nz };
      }
    }
    if (!best) return null;
    const { sx, sz, fx, fz, nx, nz, l } = best, along = Math.atan2(fx, fz), side = Math.sign(Math.sin(Math.atan2(nx, nz) - along));
    return { path: l.path, at(t) {
      const m = pace * t, k = clamp(t / seconds, 0, 1), x = sx + fx * m, z = sz + fz * m, glance = Math.sin(Math.PI * clamp((k - .18) / .62, 0, 1)) ** 2; // looks at the shops on the way
      return { x, z, y: City.ground(x, z), turn: along + side * (.16 + glance * .72), tilt: .1 - glance * .08, speed: pace * .75, step: m * 7 };
    } };
  }

  addEventListener("keydown", e => {
    if (!mode || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (mode === "plane" && !e.repeat && /^Key[QE]$/.test(e.code)) { keys.add(e.code); trick.asked = e.code === "KeyE" ? 1 : -1; }
    if (mode === "bhop" && !e.repeat && e.code === "KeyF") Knife.play("inspect");
    if (/^(Arrow|Key[WASD]$|Space$|Shift)/.test(e.code)) { keys.add(e.code); if (e.code !== "Space" || e.target.tagName !== "BUTTON") e.preventDefault(); }
  });
  addEventListener("keyup", e => keys.delete(e.code));
  addEventListener("blur", () => keys.clear());

  return { KINDS, me, look, stick, trick, hop, perform: () => { if (mode === "bhop") Knife.play("inspect"); else if (mode === "plane" && !trick.kind) trick.asked = stick.x < -.25 ? -1 : 1; },
    /** The wheel jumps, as many players have it */
    aim, tap: () => { if (mode === "bhop") hop.tap = 2; }, attack: hard => { if (mode === "bhop") Knife.play(hard ? "stab" : "slash", true); }, rest: hard => Knife.release(hard === undefined ? "" : hard ? "stab" : "slash"), set onBump(f) { onBump = f; },
    keys, turnView, start, stop, update, pose, flight, stroll, get mode() { return mode; }, get broken() { return crash > 0; }, get hits() { return hits; }, set onHit(f) { onHit = f; } };
})();
