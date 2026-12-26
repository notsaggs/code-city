// Bunnyhopping as in Counter-Strike 2: the same steps in the same order, 64 times a second, with the numbers the game uses.
// Speeds are in units a second, as players read them. Places are in city units.
const Bhop = (() => {
  const CS = {
    tick: 1 / 64, gravity: 800, jump: 301.993, // a jump of 57 units
    run: 250, slow: .52, // with a knife in the hand, and with Shift
    accelerate: 5.5, friction: 5.2, stop: 80, air: 12, airCap: 30, most: 3500, step: 18, eyes: 64
  };
  const UNIT = .335 / CS.eyes; // one unit of the game in the city, so that the eyes are as high as for walking
  const fresh = (x, y, z) => ({ x, y, z, vx: 0, vy: 0, vz: 0, ground: true, grip: 1, hops: 0, rest: 0, took: 0 });
  const speed = s => Math.hypot(s.vx, s.vz);

  /** One step. want: { ahead, side, turn, jump, slow }. world: { move(s, dx, dz), floor(x, z, below) } */
  function tick(s, want, world) {
    const dt = CS.tick, half = CS.gravity * dt / 2;
    s.vy -= half;
    if (want.jump && s.ground) { s.ground = false; s.vy = CS.jump - half; s.hops++; s.took = speed(s); } // before the friction, so a perfect hop loses nothing
    if (s.ground) {
      const v = speed(s);
      s.vy = 0; s.rest += dt;
      if (s.rest > .2) s.hops = 0;
      if (v > .1) { const k = Math.max(0, v - Math.max(v, CS.stop) * CS.friction * dt) / v; s.vx *= k; s.vz *= k; } else s.vx = s.vz = 0;
    } else s.rest = 0;

    const sin = Math.sin(want.turn), cos = Math.cos(want.turn), l = Math.hypot(want.ahead, want.side);
    if (l > .01) {
      const wx = (sin * want.ahead - cos * want.side) / l, wz = (cos * want.ahead + sin * want.side) / l, wish = CS.run * Math.min(1, l) * (want.slow ? CS.slow : 1);
      // In the air only the part of the speed that already goes to that side has a limit. That is the whole secret of bunnyhopping.
      const add = (s.ground ? wish : Math.min(wish, CS.airCap)) - (s.vx * wx + s.vz * wz);
      if (add > 0) { const a = Math.min(add, (s.ground ? CS.accelerate : CS.air) * wish * dt * s.grip); s.vx += wx * a; s.vz += wz * a; }
    }
    s.vx = Math.max(-CS.most, Math.min(CS.most, s.vx)); s.vz = Math.max(-CS.most, Math.min(CS.most, s.vz));

    world.move(s, s.vx * UNIT * dt, s.vz * UNIT * dt);
    s.y += s.vy * UNIT * dt;
    const on = world.floor(s.x, s.z, s.y + CS.step * UNIT);
    if (s.ground) { if (s.y - on > CS.step * UNIT) s.ground = false; else s.y = on; }
    else if (s.vy <= 0 && s.y - on <= 2 * UNIT) { s.ground = true; s.y = on; }
    else if (s.y < on) s.y = on; // a curb on the way up
    s.grip = !s.ground && s.vy > 0 && s.vy <= 140 ? .25 : 1; // the game takes the slowest part of the rise for slippery ground
    if (s.ground) s.vy = 0; else s.vy -= half;
  }
  return { CS, UNIT, fresh, speed, tick };
})();
if (typeof module !== "undefined") module.exports = Bhop;
