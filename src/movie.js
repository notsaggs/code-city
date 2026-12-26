// Turns the city into things to share: a video of its history, a postcard and a poster for printing.
const Studio = (() => {
  const GREEN = "#0b6b43", W = "Overpass, Arial, sans-serif";
  const SHAPES = { wide: [1920, 1080], square: [1080, 1080], tall: [1080, 1920] };
  const FPS = 30, OPEN = 1.2, INTRO = .3, GROW = 9.2, REST = .8, FLY = 4.4, STROLL = 4.5, END = 3.6;
  const ease = k => k * k * (3 - 2 * k), clamp = v => Math.min(1, Math.max(0, v));
  const text = (g, s, x, y, size, weight = 800, max) => { g.font = `${weight} ${size}px ${W}`; g.fillText(s, x, y, max); };
  const wide = (g, s, size, weight = 800) => { g.font = `${weight} ${size}px ${W}`; return g.measureText(s).width; };

  // The green road sign with the name of the project
  function sign(g, x, y, s, name, line, max) {
    const inner = Math.min(max - 72 * s, Math.max(wide(g, name, 58 * s), line ? wide(g, line, 25 * s, 600) : 0)), w = inner + 72 * s, h = (line ? 142 : 104) * s;
    g.fillStyle = GREEN; g.beginPath(); g.roundRect(x, y, w, h, 16 * s); g.fill();
    g.strokeStyle = "#fff"; g.lineWidth = 3.5 * s; g.beginPath(); g.roundRect(x + 8 * s, y + 8 * s, w - 16 * s, h - 16 * s, 10 * s); g.stroke();
    g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "alphabetic";
    text(g, name, x + 36 * s, y + 71 * s, 58 * s, 800, inner);
    if (line) text(g, line, x + 36 * s, y + 110 * s, 25 * s, 600, inner);
  }
  // Puts the screen back the way it was after using the scene for a picture
  function borrow() {
    const { camera } = City, was = { p: camera.position.clone(), q: camera.quaternion.clone(), fov: camera.fov, time: City.time, hour: City.hour, picked: City.picked, lens: City.post.lens, clock: City.clock };
    camera.clearViewOffset(); // the page may have the city moved to one side, to leave room for its sign
    return () => { City.apart = .26; camera.clearViewOffset(); camera.position.copy(was.p); camera.quaternion.copy(was.q); camera.fov = was.fov; City.post.lens = was.lens; City.setTime(was.time); City.setHour(was.hour); City.select(was.picked); };
  }
  const place = f => { City.camera.position.copy(f.position); City.camera.lookAt(f.target); };
  const toBlob = (c, type) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("empty")), type));

  /* The video: a look at the finished city, because networks show the first frame before anybody presses play. Then it grows, the plane crosses it, somebody walks past the shops, and the whole city at dusk.
     A city too small for a flight or a walk goes without them. */
  function film(project) {
    City.setTime(project.files.steps);
    const fly = Ride.flight(FLY), walk = Ride.stroll(STROLL, 1.25), parts = [[OPEN, opening], [INTRO + GROW + REST, growing], ...(fly ? [[FLY, flying]] : []), ...(walk ? [[STROLL, walking]] : []), [END, ending]];
    return { project, fly, walk, parts, length: parts.reduce((n, p) => n + p[0], 0), now: null, last: 0 };
  }
  function opening(f, t, first, dt, w, h) {
    if (first) { Ride.stop(); City.post.lens = 1; City.camera.fov = 34; City.setHour(16.6); }
    place(City.frame(w / h, .72 - .05 * t, w < h ? .56 : .3, w > h ? .78 : .92));
    return { title: Studio.title, line: `Every ${f.project.thing} is a building` };
  }
  function growing(f, t, first, dt, w, h) {
    const { project } = f, k = clamp((t - INTRO) / GROW), all = t / (INTRO + GROW + REST), { steps } = project.files, time = -1 + ease(k) * .35 * (steps + 1) + k * .65 * (steps + 1);
    City.setTime(Math.min(steps, time));
    City.setHour(6.6 + 9.6 * ease(clamp(all * 1.04)));
    place(City.frame(w / h, .95 - ease(all) * 1.7, .5 - .2 * ease(clamp(all * 1.25)) + (w < h ? .4 : 0), 1.12 - .24 * ease(all)));
    const built = City.buildings.filter(b => b.k > 0).length, total = City.buildings.length;
    const n = built.toLocaleString("en-US"), files = project.thing + (total === 1 ? "" : "s");
    if (!project.has) return { title: `${n} ${files}`, line: "Every file is a building" }; // no dates: only how it is being built
    return { title: project.dateAt(Math.min(steps, Math.max(0, time))), line: built === total ? `${n} ${files}` : `${n} of today’s ${total.toLocaleString("en-US")} files` };
  }
  function flying(f, t, first, dt) {
    if (first) { City.setTime(f.project.files.steps); City.setHour(16.9); }
    Ride.pose("plane", { ...f.fly(t), look: .85 - 1.15 * ease(clamp(t / FLY)), tilt: .02 }, dt, first);
    return { title: "Fly over it", line: `Every ${f.project.thing} is a building. The bigger the ${f.project.thing}, the taller.` };
  }
  function walking(f, t, first, dt) {
    City.setHour(19.55 + .25 * t / STROLL);
    Ride.pose("walk", f.walk.at(t), dt, first);
    City.apart = .5; // nobody covers the shot
    return { title: "Walk its streets", line: f.project.person ? `Every repository is a district. This is ${f.walk.path.split("/")[0]}.` : `Every folder is a district. This is ${f.walk.path.split("/").pop()}.` };
  }
  function ending(f, t, first, dt, w, h) {
    if (first) { Ride.stop(); City.post.lens = 1; City.camera.fov = 34; }
    const k = t / END;
    City.setHour(19.7 + .3 * k);
    place(City.frame(w / h, -.95 - .22 * k, .24 + (w < h ? .4 : 0), (w > h ? .7 : .86) + .17 * ease(k)));
    return { sign: f.project.line, title: Studio.title, line: Studio.home };
  }

  /** One frame of the film at second t, drawn on the 2D context g. Frames go in order. */
  function shot(g, w, h, t, f) {
    let n = 0, s0 = 0;
    while (n < f.parts.length - 1 && t >= s0 + f.parts[n][0] - 1e-6) s0 += f.parts[n++][0];
    const said = f.parts[n][1](f, t - s0, f.now !== n, f.now === null ? 1 / FPS : Math.min(.1, Math.max(0, t - f.last)), w, h);
    f.now = n; f.last = t;
    City.render(t);
    g.drawImage(City.canvas, 0, 0, w, h);
    const s = Math.min(w, h) / 1080, m = 54 * s, y = h - m - (w < h ? 120 * s : 0), end = n === f.parts.length - 1;
    sign(g, m, m + (w < h ? 70 * s : 0), s * 1.12, f.project.name, end ? said.sign : "", w - 2 * m);
    const dark = g.createLinearGradient(0, y - 330 * s, 0, y + 20 * s); // so the words can be read over pale roofs
    dark.addColorStop(0, "rgba(3,16,28,0)"); dark.addColorStop(1, "rgba(3,16,28,.62)");
    g.fillStyle = dark; g.fillRect(0, y - 330 * s, w, h - y + 330 * s);
    g.shadowColor = "rgba(0,10,20,.55)"; g.shadowBlur = 18 * s; g.fillStyle = "#fff"; g.textAlign = "left";
    if (end) { const k = ease(clamp((t - s0 - 1) / .7)); g.globalAlpha = k; text(g, said.title, m, y - (said.line ? 62 : 14) * s, 72 * s, 800, w - 2 * m); text(g, said.line, m, y - 8 * s, 38 * s, 600, w - 2 * m); g.globalAlpha = 1; g.shadowBlur = 0; g.shadowColor = "transparent"; return; }
    text(g, said.title, m, y - 62 * s, 84 * s, 800, w - 2 * m);
    text(g, said.line, m, y - 8 * s, 38 * s, 600, w - 2 * m);
    g.shadowBlur = 0; g.shadowColor = "transparent";
  }

  const script = src => new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
  async function encoder(w, h) {
    if (!window.VideoEncoder) return null;
    for (const [codec, box] of [["avc1.640028", "avc"], ["avc1.4d0028", "avc"], ["avc1.42002a", "avc"], ["vp09.00.40.08", "vp9"], ["av01.0.08M.08", "av1"]]) {
      const config = { codec, width: w, height: h, bitrate: 9e6, framerate: FPS };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, box }; } catch { /* next one */ }
    }
    return null;
  }
  /** Returns a Blob, or null when it was cancelled. */
  async function video(shape, project, { canvas, progress, cancelled }) {
    const [w, h] = SHAPES[shape], g = canvas.getContext("2d", { alpha: false }), back = borrow();
    canvas.width = w; canvas.height = h;
    City.select(-1);
    City.post.lens = 1;
    City.camera.fov = 34;
    City.size(w, h);
    const tape = film(project);
    try {
      const found = await encoder(w, h);
      if (!found) return await record(g, canvas, w, h, tape, progress, cancelled);
      if (!window.Mp4Muxer) try { await script("https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.min.js"); } catch { return await record(g, canvas, w, h, tape, progress, cancelled); } // no network: the browser's own recorder
      const target = new Mp4Muxer.ArrayBufferTarget(), muxer = new Mp4Muxer.Muxer({ target, video: { codec: found.box, width: w, height: h, frameRate: FPS }, fastStart: "in-memory" });
      let broken = null;
      const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: e => { broken = e; } });
      enc.configure(found.config);
      const total = Math.round(tape.length * FPS);
      for (let i = 0; i < total; i++) {
        if (broken) throw broken;
        if (cancelled()) { enc.close(); return null; }
        shot(g, w, h, i / FPS, tape);
        const frame = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(frame, { keyFrame: i % 60 === 0 });
        frame.close();
        progress(i / total);
        do await new Promise(r => setTimeout(r)); while (enc.encodeQueueSize > 6);
      }
      await enc.flush();
      muxer.finalize();
      return new Blob([target.buffer], { type: "video/mp4" });
    } finally { Ride.stop(); back(); }
  }
  // Browsers without WebCodecs: records the screen in real time
  async function record(g, canvas, w, h, tape, progress, cancelled) {
    if (!window.MediaRecorder || !canvas.captureStream) throw new Error("no video");
    const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find(t => MediaRecorder.isTypeSupported(t)), rec = new MediaRecorder(canvas.captureStream(FPS), { mimeType: type, videoBitsPerSecond: 9e6 }), parts = [];
    rec.ondataavailable = e => parts.push(e.data);
    const done = new Promise(r => { rec.onstop = r; });
    rec.start();
    const t0 = performance.now();
    let stopped = false;
    for (let t = 0; t < tape.length; t = (performance.now() - t0) / 1000) { if (cancelled()) { stopped = true; break; } shot(g, w, h, t, tape); progress(t / tape.length); await new Promise(requestAnimationFrame); }
    rec.stop();
    await done;
    return stopped ? null : new Blob(parts, { type: type.split(";")[0] });
  }

  /** What is on the screen now, with its sign. */
  async function postcard(project) {
    const w = 1920, h = 1200, c = document.createElement("canvas"), g = c.getContext("2d"), back = borrow(), sec = City.clock;
    c.width = w; c.height = h;
    City.size(w, h);
    City.setTime(project.files.steps); // the sign on it counts today's files
    City.render(sec);
    g.drawImage(City.canvas, 0, 0);
    back();
    sign(g, 56, h - 56 - 142 * 1.25, 1.25, project.name, project.line, w - 112);
    g.shadowColor = "rgba(0,10,20,.6)"; g.shadowBlur = 14; g.fillStyle = "#fff"; g.textAlign = "right";
    text(g, Studio.home || Studio.title, w - 56, h - 64, 30, 600, w * .4);
    return toBlob(c, "image/png");
  }

  /** A3 at 300 dots per inch. Rendered in tiles, so it also works on modest graphics cards. */
  async function poster(project, legend, { canvas: c, progress, cancelled }) {
    await document.fonts?.ready;
    const w = 3508, h = 4961, top = 3900, g = c.getContext("2d", { alpha: false }), back = borrow(), tile = 1169, pad = 90;
    c.width = w; c.height = h;
    try {
      City.select(-1);
      City.setTime(project.files.steps);
      City.camera.fov = 34;
      place(City.frame(w / top, .72, .62, .86));
      City.size(1000, Math.round(1000 * top / w));
      City.holdMirror(false, 2048);
      City.render(40);
      City.holdMirror(true);
      let n = 0;
      const cols = Math.ceil(w / tile), rows = Math.ceil(top / tile);
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const s = tile + 2 * pad, px = x * tile - pad, py = y * tile - pad;
        City.size(s, s);
        City.camera.aspect = w / top;
        City.camera.setViewOffset(w, top, px, py, s, s);
        City.render(40, [px / w, 1 - (py + s) / top, s / w, s / top]);
        g.drawImage(City.canvas, pad, pad, tile, tile, x * tile, y * tile, tile, tile);
        progress(++n / (cols * rows));
        await new Promise(r => setTimeout(r));
        if (cancelled()) return null;
      }
    } finally { City.holdMirror(false, 1024); back(); }
    // the plate below the picture
    const m = 210;
    g.fillStyle = GREEN; g.fillRect(0, top, w, h - top);
    g.strokeStyle = "#fff"; g.lineWidth = 11; g.beginPath(); g.roundRect(64, top + 64, w - 128, h - top - 128, 44); g.stroke();
    g.fillStyle = "#fff"; g.textAlign = "left"; g.textBaseline = "alphabetic";
    let size = 330; while (size > 90 && wide(g, project.name, size) > w - 2 * m) size -= 6;
    text(g, project.name, m, top + 225 + size * .52, size);
    text(g, project.line, m, top + 575, 82, 600, w - 2 * m);
    const sum = legend.reduce((a, l) => a + l.count, 0), full = w - 2 * m;
    let x = m;
    legend.forEach(l => { const p = l.count / sum * full; g.fillStyle = l.color; g.fillRect(x, top + 670, p + 1, 74); x += p; });
    x = m;
    for (const l of legend) {
      const label = `${l.name} ${Math.round(l.count / sum * 100) || "<1"}%`, tw = wide(g, label, 58, 600);
      if (x + tw + 60 > w - m) break;
      g.fillStyle = l.color; g.fillRect(x, top + 812, 42, 42);
      g.fillStyle = "#fff"; text(g, label, x + 60, top + 853, 58, 600);
      x += tw + 130;
    }
    g.fillStyle = "#fff"; g.textAlign = "right"; text(g, Studio.home || Studio.title, w - m, h - 120, 44, 600);
    return toBlob(c, "image/png");
  }
  return { video, postcard, poster, film, shot, SHAPES, home: "", title: "" };
})();
