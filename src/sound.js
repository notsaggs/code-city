// The sound of the city from inside: the plane, the car, the wind, the sea and the birds. All of it is made with oscillators and noise, so there are no audio files.
const Sound = (() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), silence = 1e-4;

  function hiss(ctx) { // two seconds of noise that repeat without a click
    const n = ctx.sampleRate * 2, join = Math.round(ctx.sampleRate * .05), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), raw = new Float32Array(n + join);
    let seed = 7;
    for (let i = 0; i < raw.length; i++) { seed = seed * 16807 % 2147483647; raw[i] = seed / 1073741823.5 - 1; }
    for (let i = 0; i < n; i++) d[i] = i < join ? raw[i] * Math.sqrt(i / join) + raw[n + i] * Math.sqrt(1 - i / join) : raw[i];
    return b;
  }
  // The pieces that every sound is made of. They connect themselves to what comes after them.
  function parts(ctx) {
    const noise = hiss(ctx), all = [], on = n => { all.push(n); n.start(); return n; };
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const filter = (type, f, q, to) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; };
    const loop = (to, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.connect(to); return on(s); };
    const wave = (type, f, to) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); return on(o); };
    /** Cylinders: a strong pulse at every explosion and slower ones below, because no two of them are the same */
    const cylinders = (list, to) => list.map(([more, level]) => {
      const o = ctx.createOscillator(), re = new Float32Array(24), im = new Float32Array(24);
      for (let k = 1; k < 24; k++) { re[k] = Math.cos(k * k * 1.7) / Math.pow(k, .8); im[k] = Math.sin(k * k * 1.7) / Math.pow(k, .8); }
      o.setPeriodicWave(ctx.createPeriodicWave(re, im)); o.connect(gain(level, to)); wave("sine", .37, gain(9, o.detune));
      return { o: on(o), more };
    });
    const bite = to => { const n = ctx.createWaveShaper(); n.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 2.4)); n.connect(to); return n; };
    const stop = (master, t = ctx.currentTime) => { master.gain.setTargetAtTime(silence, t, .12); all.forEach(n => n.stop(t + .9)); setTimeout(() => master.disconnect(), 1200); };
    return { gain, filter, loop, wave, cylinders, bite, stop };
  }
  /** A small plane, heard from far enough to be pleasant: a low purr, the air that the propeller moves, and the wind. Works in any audio context, also in one that is not in real time. */
  function plane(ctx, out) {
    const { gain, filter, loop, wave, stop } = parts(ctx), master = gain(0, out), purr = gain(0, master), dull = filter("lowpass", 240, .3, purr);
    // round waves, a little out of tune with each other, that slowly come and go
    const tones = [[1, "triangle", .5, -4], [1, "triangle", .4, 5], [.5, "sine", .55, 0], [2, "sine", .1, 3]].map(([more, type, v, cents]) => { const o = wave(type, 62 * more, gain(v, dull)); o.detune.value = cents; return { o, more }; });
    wave("sine", .21, gain(.12, purr.gain));
    const air = gain(.5, purr), beat = wave("sine", 15.5, gain(.16, air.gain)); loop(filter("lowpass", 300, .4, air), .7);
    const wind = gain(0, master), rush = filter("lowpass", 500, .3, wind); loop(rush, .9);
    return {
      /** speed in units a second (11 is cruising), climb and roll in radians, trick true while it does one, level from 0 to 1 */
      set({ speed = 11, climb = 0, roll = 0, trick = false, level = 1 }, t = ctx.currentTime, soft = .25) {
        const push = clamp((speed - 11) / 10, 0, 1), work = clamp(push * .7 + Math.max(0, climb) * .7, 0, 1), f = 62 * (1 + push * .2 - climb * .08), to = (p, v, k = 1) => p.setTargetAtTime(v, t, soft * k);
        tones.forEach(c => to(c.o.frequency, f * c.more, 2)); to(beat.frequency, f / 4, 2);
        to(dull.frequency, 240 + work * 190, 2); to(purr.gain, .3 + work * .13, 2); // it only speaks up when it has to work
        const fast = .1 + push * .16 + Math.abs(roll) * .1 + Math.max(0, -climb) * .22 + (trick ? .2 : 0);
        to(wind.gain, fast, 2); to(rush.frequency, 420 + fast * 1100, 2);
        to(master.gain, Math.max(silence, level), .5);
      },
      stop: t => stop(master, t)
    };
  }
  function car(ctx, out) {
    const { gain, filter, loop, cylinders, bite, stop } = parts(ctx), master = gain(0, out), muffler = filter("lowpass", 420, .9, gain(.42, master)), four = cylinders([[1, .55], [.5, .6]], bite(muffler)), tyres = gain(0, master);
    loop(filter("bandpass", 480, .5, tyres));
    return {
      set({ speed = 0 }, t = ctx.currentTime, soft = .1) {
        const v = Math.abs(speed), gear = v < 3 ? v / 3 : v < 6.5 ? .35 + (v - 3) / 3.5 * .65 : .45 + (v - 6.5) / 5 * .5, to = (p, x) => p.setTargetAtTime(x, t, soft);
        four.forEach(c => to(c.o.frequency, (34 + gear * 58) * c.more)); to(muffler.frequency, 260 + gear * 620); to(tyres.gain, Math.min(.3, v * .035)); to(master.gain, .2 + gear * .2);
      },
      stop: t => stop(master, t)
    };
  }
  /** What is always there: gusts of wind, waves on the beach and the hum of the streets. Each one from 0 to 1. */
  function air(ctx, out) {
    const { gain, filter, loop, wave, stop } = parts(ctx), master = gain(1, out);
    const wind = gain(0, master), gust = gain(.6, wind), low = filter("bandpass", 420, .8, gust); loop(low, .8);
    [[.11, .26, 150], [.29, .2, 110]].forEach(([f, v, sweep]) => { wave("sine", f, gain(v, gust.gain)); wave("sine", f * 1.07, gain(sweep, low.frequency)); });
    const howl = gain(.06, wind); loop(filter("bandpass", 1150, 9, howl), 1.3); wave("sine", .17, gain(.05, howl.gain));
    const sea = gain(0, master), swell = gain(.5, sea), foam = gain(.12, sea); loop(filter("lowpass", 520, .4, swell), .6); loop(filter("highpass", 2600, .4, foam), 1.1);
    [[.13, .34], [.083, .14]].forEach(([f, v]) => { wave("sine", f, gain(v, swell.gain)); wave("sine", f, gain(v * .28, foam.gain)); });
    const street = gain(0, master); loop(filter("lowpass", 170, .5, street), .5);
    return {
      set(to, t = ctx.currentTime, soft = .5) { wind.gain.setTargetAtTime((to.wind || 0) * .9, t, soft); sea.gain.setTargetAtTime((to.sea || 0) * .7, t, soft); street.gain.setTargetAtTime((to.street || 0) * .9, t, soft); },
      stop: t => stop(master, t)
    };
  }
  const spot = (ctx, out, pan) => { const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(out); return p; };
  /** A gull that calls some times, each one shorter and lower */
  function gull(ctx, out, t = ctx.currentTime, { pan = 0, level = 1, calls = 4, high = 1 } = {}) {
    const to = spot(ctx, out, pan), throat = ctx.createBiquadFilter(), echo = ctx.createDelay(1), back = ctx.createGain();
    throat.type = "bandpass"; throat.frequency.value = 2100 * high; throat.Q.value = 1.1; throat.connect(to); throat.connect(echo); echo.delayTime.value = .19; echo.connect(back); back.gain.value = .22; back.connect(to);
    for (let i = 0; i < calls; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), rasp = ctx.createOscillator(), deep = ctx.createGain(), len = (i ? .3 : .46) * (1 - i * .05), f = 1050 * high * (1 - i * .035), v = level * .3 * (1 - i * .13);
      o.type = "sawtooth"; o.frequency.setValueAtTime(f * .78, t); o.frequency.exponentialRampToValueAtTime(f * 1.42, t + len * .28); o.frequency.exponentialRampToValueAtTime(f * .84, t + len);
      rasp.frequency.value = 62; deep.gain.value = 45; rasp.connect(deep).connect(o.frequency);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .035); g.gain.setValueAtTime(v, t + len * .5); g.gain.linearRampToValueAtTime(0, t + len);
      o.connect(g).connect(throat); o.start(t); o.stop(t + len + .02); rasp.start(t); rasp.stop(t + len + .02);
      t += len + (i ? .07 : .15);
    }
  }
  /** A small bird in a tree, or a cricket at night */
  function chirp(ctx, out, t = ctx.currentTime, { pan = 0, level = 1, night = false, tune = 0 } = {}) {
    const to = spot(ctx, out, pan), n = night ? 9 : 3 + tune % 4;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), len = night ? .035 : .07 + (tune * 7 + i * 3) % 5 * .012, f = night ? 4300 : 3000 + (tune * 5 + i * (tune % 3 + 1)) % 7 * 260;
      o.frequency.setValueAtTime(f, t); if (!night) o.frequency.exponentialRampToValueAtTime(f * (i % 2 ? .74 : 1.3), t + len);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level * (night ? .03 : .09), t + .012); g.gain.linearRampToValueAtTime(0, t + len);
      o.connect(g).connect(to); o.start(t); o.stop(t + len + .01); t += len + (night ? .022 : .05);
    }
  }
  function bang(ctx, out) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
    s.buffer = hiss(ctx); f.type = "lowpass"; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(90, t + .9);
    g.gain.setValueAtTime(1.1, t); g.gain.exponentialRampToValueAtTime(silence, t + 1.2);
    s.connect(f).connect(g).connect(out); s.start(t); s.stop(t + 1.3);
  }

  /* ---------- on the page ---------- */
  let ctx = null, out = null, engine = null, sky = null, moves = "", wanted = true, crashed = false, call = 0, song = 0, count = 0;
  try { wanted = localStorage.getItem("city-sound") !== "off"; } catch { /* no storage here */ }
  // Called from a click or a key, because browsers don't play anything before
  function wake() {
    const Kind = window.AudioContext || window.webkitAudioContext;
    if (!wanted || !Kind) return;
    if (!ctx) { ctx = new Kind(); const soft = ctx.createDynamicsCompressor(); out = ctx.createGain(); out.gain.value = .3; out.connect(soft).connect(ctx.destination); }
    ctx.resume?.()?.catch?.(() => {});
  }
  function quiet() { engine?.stop(); sky?.stop(); engine = sky = null; moves = ""; }
  /** Once per frame, with whoever moves */
  function follow({ mode, me, trick, broken }) {
    if (!ctx || !wanted || !mode) { if (sky) quiet(); return; }
    if (mode !== moves) { engine?.stop(); engine = mode === "plane" ? plane(ctx, out) : mode === "car" ? car(ctx, out) : null; moves = mode; }
    sky ||= air(ctx, out);
    if (broken && !crashed) bang(ctx, out);
    crashed = broken;
    if (mode === "plane") engine.set({ speed: me.speed, climb: me.pitch, roll: me.roll, trick: !!trick.kind, level: broken ? 0 : .8 }); else engine?.set({ speed: me.speed });
    const edge = clamp(1 - (City.side / 2 - Math.max(Math.abs(me.x), Math.abs(me.z))) / 14, 0, 1), up = clamp(me.y / Math.max(12, City.tallest), 0, 1), t = ctx.currentTime, night = City.light > .4;
    sky.set({ wind: .16 + up * .5, sea: edge * (1 - up * .6), street: (1 - edge) * (1 - up) * .8 });
    if (t > call) { if (call && !night) gull(ctx, out, t, { pan: Math.random() * 1.6 - .8, level: (.1 + .25 * Math.max(edge, up)) * (.6 + Math.random() * .4), calls: 1 + Math.floor(Math.random() * 3), high: .9 + Math.random() * .25 }); call = t + 12 + Math.random() * 22; }
    if (t > song) { if (me.y < 3) chirp(ctx, out, t, { pan: Math.random() * 1.8 - .9, level: .5 + Math.random() * .5, night, tune: ++count }); song = t + (night ? .5 : .9) + Math.random() * 2.2; }
  }
  document.addEventListener("visibilitychange", () => { if (ctx) document.hidden ? ctx.suspend() : ctx.resume(); });
  return {
    plane, car, air, gull, chirp, wake, follow, quiet, get on() { return wanted; }, get playing() { return !!sky && ctx.state === "running"; },
    toggle() { wanted = !wanted; try { localStorage.setItem("city-sound", wanted ? "on" : "off"); } catch { /* no storage here */ } if (wanted) wake(); else quiet(); return wanted; }
  };
})();
