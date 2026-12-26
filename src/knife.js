// The karambit that is seen while bunnyhopping, floating by itself.
// It lives in a scene of its own that is drawn over the city, so it never goes through a wall. One unit is 10 cm.
const Knife = (() => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 1, .1, 40), root = new THREE.Group();
  const V = (x, y, z) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), TAU = Math.PI * 2;
  scene.add(root);

  /* ---------- the model ---------- */
  // By Diamonddogkz, CC BY 4.0 (the details are in karambit.json). The ring is at 0, 0, the handle goes to +x,
  // the claw curls up to +y, and its two faces look to +z and -z.
  const data = JSON.parse(document.getElementById("karambit").textContent), knife = new THREE.Group(), MIDDLE = V(1.12, 0, 0);
  const numbers = (text, Type) => new Type(Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer);
  const floats = (list, n, scale) => new THREE.BufferAttribute(Float32Array.from(list, v => v * scale), n); // small in the page, and as the graphics card likes them here
  const picture = (text, color) => { // a picture that is inside the page
    const image = new Image(), t = new THREE.Texture(image);
    t.flipY = false; t.anisotropy = 4; if (color) t.encoding = THREE.sRGBEncoding;
    image.onload = () => { t.needsUpdate = true; City.renderer.initTexture(t); }; image.src = "data:image/webp;base64," + text;
    return t;
  };
  const fade = new THREE.DataTexture(new Uint8Array(256 * 4), 256, 1), shades255 = [0, 0, 0];
  fade.encoding = THREE.sRGBEncoding; fade.magFilter = fade.minFilter = THREE.LinearFilter;
  {
    const g = new THREE.BufferGeometry(), surface = picture(data.metal);
    g.setAttribute("position", floats(numbers(data.position, Int16Array), 3, data.scale / 32767));
    g.setAttribute("normal", floats(numbers(data.normal, Int8Array), 3, 1 / 127));
    g.setAttribute("uv", floats(numbers(data.uv, Uint16Array), 2, 1 / 65535));
    g.setIndex(new THREE.BufferAttribute(numbers(data.index, Uint16Array), 1));
    const m = new THREE.MeshStandardMaterial({ map: picture(data.color, true), roughnessMap: surface, metalnessMap: surface, metalness: 1, normalMap: picture(data.bumps), normalScale: new THREE.Vector2(1, -1), envMapIntensity: 1.5 });
    // The claw is what is metal beyond the guard. It gets the colours of the project, except along the edge, which is bare steel
    m.onBeforeCompile = shader => {
      shader.uniforms.fade = { value: fade };
      shader.vertexShader = "varying vec3 along;\n" + shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nalong=position;");
      shader.fragmentShader = "varying vec3 along;uniform sampler2D fade;\n" + shader.fragmentShader.replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
        float claw=smoothstep(.45,.6,texelMetalness.b)*step(1.27,along.x),bare=smoothstep(.12,.3,diffuseColor.g);
        diffuseColor.rgb=mix(diffuseColor.rgb*.85,mix(texture2D(fade,vec2((along.x-1.27+along.y*.55+.12)/1.62,.5)).rgb,vec3(.86,.89,.92),bare),claw);
        roughnessFactor=mix(roughnessFactor,.24-.1*bare,claw);`);
    };
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
    knife.add(mesh); root.add(knife);
  }

  /* ---------- how it moves ---------- */
  // A pose says where the knife is, where its blade points and where its claw looks, as they are seen: x to the right,
  // y up and z towards you. Then come its turns in its own plane and over its handle, and what stays in that place
  // while it turns: 0 the ring, .5 where a hand would hold it, 1 the middle of the knife.
  // In every strike the claw looks to where the knife is going and the ring stays behind, so that it cuts with the edge.
  const held = (at, blade, claw, { spin = 0, flip = 0, hold = .5 } = {}) => [...at, ...V(...blade).normalize().toArray(), ...V(...claw).normalize().toArray(), spin, flip, hold];
  const SIZE = 12, SPIN = 9, FLIP = 10, HOLD = 11;
  const AT = [1.98, -1.3, -4.2], BLADE = [-.56, .6, -.57], CLAW = [-.72, -.66, .02];
  const rest = (more, at = AT) => held(at, BLADE, CLAW, more), REST = rest();
  const MOVES = {
    draw: [[0, rest({ spin: -2, hold: 0 }, [2.6, -4.2, -4.2])], [.32, rest({ spin: -1.1, hold: 0 }, [2.35, -1.75, -4.1])], [.66, rest({ spin: -.08, hold: 0 }, [2.3, -1.8, -4.05])], [.82, rest({ spin: .04 }, [2.08, -1.34, -4.4])], [1.05, rest()]],
    inspect: [[0, rest()], [.16, rest({ spin: -.06, hold: .2 }, [2.2, -1.6, -4.2])], [.4, held([1.45, .25, -4.9], [-.7, .55, -.35], [-.6, -.65, .3], { spin: .85, hold: 0 })], [.78, held([1.25, 0, -4.8], [-.88, .4, -.1], [-.4, -.9, .1], { spin: 1.9, hold: 0 })],
      [1.05, held([.45, -.3, -4.1], [-.93, .28, .24], [-.28, -.95, .1], { spin: 2, hold: 1 })], [1.9, held([.35, -.26, -4], [-.93, .3, -.3], [-.3, -.95, -.05], { spin: 2, hold: 1 })],
      [2.25, held([.4, -.2, -4], [-.95, .3, 0], [-.3, -.95, 0], { spin: 2, flip: .5, hold: 1 })], [3, held([.48, -.26, -4.1], [-.93, .28, .26], [-.28, -.95, .08], { spin: 2, flip: .5, hold: 1 })],
      [3.3, held([1.2, -.7, -4.2], [-.8, .5, -.2], [-.5, -.8, .2], { spin: 2.2, flip: .7, hold: .3 })], [3.72, rest({ spin: 3.5, flip: 1, hold: 0 }, [1.3, -.3, -4.9])], [4.05, rest({ spin: 4.05, flip: 1, hold: .3 }, [2.16, -1.5, -4.25])], [4.3, rest({ spin: 4, flip: 1 })]],
    // from right to left, with the claw to the left
    slash: [[0, rest()], [.07, held([2.1, -.75, -3.8], [.5, .74, -.45], [-.8, .55, -.1])], [.16, held([.6, -.72, -3.9], [-.12, .6, -.79], [-.97, -.2, 0])], [.25, held([-1.0, -1.15, -3.8], [-.85, .1, -.52], [-.4, -.75, .5])], [.34, held([-1.1, -1.45, -3.8], [-.9, -.05, -.42], [-.3, -.8, .5])], [.68, rest()]],
    // and back, turned over its handle so that the claw looks to the right
    slash2: [[0, rest()], [.1, held([-.75, -.85, -3.8], [-.72, .6, -.35], [-.6, -.8, 0], { flip: .5 })], [.19, held([.6, -.75, -3.9], [.08, .58, -.81], [-.98, .15, 0], { flip: .5 })], [.28, held([1.9, -1.1, -3.8], [.78, .15, -.6], [-.4, .75, -.5], { flip: .5 })], [.36, held([2.05, -1.35, -3.8], [.85, 0, -.5], [-.4, .75, -.5], { flip: .5 })], [.72, rest()]],
    // up and back, then the point comes down on what is in front, and tears it on its way out
    stab: [[0, rest()], [.16, held([1.7, -.25, -3.5], [.2, .95, .1], [-.55, 0, -.8])], [.21, held([1.68, -.2, -3.5], [.2, .95, .14], [-.55, 0, -.8])], [.31, held([1.02, -.38, -3.7], [-.62, .3, -.7], [-.35, -.93, -.08])], [.4, held([.98, -.5, -3.7], [-.64, .2, -.72], [-.33, -.94, 0])], [.55, held([1.0, -1.2, -3.5], [-.74, .02, -.62], [-.25, -.96, .1])], [.95, rest()]]
  };
  // The slope at every key, as in PCHIP: smooth through them and never past them
  for (const m of Object.values(MOVES)) m.forEach((key, i) => {
    key[2] = key[1].map((v, n) => {
      if (i === 0 || i === m.length - 1) return 0;
      const h0 = key[0] - m[i - 1][0], h1 = m[i + 1][0] - key[0], d0 = (v - m[i - 1][1][n]) / h0, d1 = (m[i + 1][1][n] - v) / h1;
      return d0 * d1 <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1);
    });
  });
  function read(name, t, out) {
    const m = MOVES[name];
    if (!m) { for (let n = 0; n < SIZE; n++) out[n] = REST[n]; return out; }
    let i = 0;
    while (i < m.length - 2 && m[i + 1][0] <= t) i++;
    const [t0, a, sa] = m[i], [t1, b, sb] = m[i + 1], h = t1 - t0, k = clamp((t - t0) / h, 0, 1), q = k * k, c = q * k;
    for (let n = 0; n < SIZE; n++) out[n] = (2 * c - 3 * q + 1) * a[n] + (c - 2 * q + k) * h * sa[n] + (3 * q - 2 * c) * b[n] + (c - q) * h * sb[n];
    return out;
  }
  const now = [...REST], speed = Array(SIZE).fill(0), off = Array(SIZE).fill(0), rate = Array(SIZE).fill(0), next = Array(SIZE).fill(0);
  let latest = "draw", move = "", time = 0, last = 0, alive = 0, asked = "", holding = "", since = 9;
  // How long a move goes on before another can take its place. Strikes come as often as in Counter-Strike
  const LOCK = { draw: .7, slash: .5, slash2: .5, stab: 1, inspect: 0 };
  /** hold: it is a mouse button, and goes on striking until release(). A strike asked for too soon waits for its turn. */
  function play(name, hold) {
    if (hold) holding = name;
    if (name === "inspect" && move === "inspect" && time < 1) return; // the first spin always gets to its end
    if (name !== "draw" && since < LOCK[latest] - .001) { if (name !== "inspect" || !asked) asked = name; return; }
    asked = "";
    if (name === "slash") { name = latest === "slash" && since < 1.2 ? "slash2" : "slash"; } // one way and back, and the first one always the same way
    latest = name; since = 0;
    // What it was doing doesn't stop at once: the difference with the new move dies away, with the speed it had
    move = name; time = 0; read(name, 0, next);
    for (let n = 0; n < SIZE; n++) { off[n] = name === "draw" ? 0 : now[n] - next[n]; if (n === SPIN || n === FLIP) off[n] -= Math.round(off[n]); rate[n] = name === "draw" ? 0 : speed[n]; }
  }
  const turned_ = new THREE.Quaternion(), flipped = new THREE.Quaternion(), X = V(1, 0, 0), Z = V(0, 0, 1), euler = new THREE.Euler(), inner = V(0, 0, 0), along = V(0, 0, 0), hook = V(0, 0, 0), face = V(0, 0, 0), axes = new THREE.Matrix4();
  function place(p, at, to) {
    along.set(p[3], p[4], p[5]).normalize(); hook.set(p[6], p[7], p[8]).addScaledVector(along, -(p[6] * along.x + p[7] * along.y + p[8] * along.z)).normalize();
    to.setFromRotationMatrix(axes.makeBasis(along, hook, face.crossVectors(along, hook))).multiply(turned_.setFromAxisAngle(Z, p[SPIN] * TAU)).multiply(flipped.setFromAxisAngle(X, p[FLIP] * TAU));
    at.set(p[0], p[1], p[2]).sub(inner.copy(MIDDLE).multiplyScalar(p[HOLD]).applyQuaternion(to));
  }

  // The air it cuts: where the claw was in the last hundredths of a second
  const TRAIL = 16, STEP = .0055, air = new THREE.BufferGeometry(), points = new Float32Array(TRAIL * 6), shades = new Float32Array(TRAIL * 8).fill(1);
  air.setAttribute("position", new THREE.BufferAttribute(points, 3)); air.setAttribute("color", new THREE.BufferAttribute(shades, 4));
  air.setIndex(Array.from({ length: TRAIL - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3]).flat());
  const wake = new THREE.Mesh(air, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  wake.frustumCulled = false; root.add(wake);
  const tint = new THREE.Color(), TIP = V(2.35, .77, 0), HEEL = V(1.85, .1, 0), spot = V(0, 0, 0), whither = new THREE.Quaternion(), end = V(0, 0, 0), start0 = V(0, 0, 0), then = Array(SIZE).fill(0);
  function cut() {
    let far = 0;
    for (let i = 0; i < TRAIL; i++) {
      read(move, Math.max(0, time - i * STEP), then); for (let n = 0; n < SIZE; n++) then[n] += off[n];
      place(then, spot, whither);
      end.copy(TIP).applyQuaternion(whither).add(spot).toArray(points, i * 6);
      if (i === 0) start0.copy(end); else if (i === 3) far = end.distanceTo(start0) / (3 * STEP);
      end.copy(HEEL).applyQuaternion(whither).add(spot).toArray(points, i * 6 + 3);
    }
    const strong = clamp((far - 9) / 28, 0, 1) * .75;
    wake.visible = strong > .01 && !!move;
    if (!wake.visible) return;
    for (let i = 0; i < TRAIL; i++) for (let e = 0; e < 2; e++) { const o = (i * 2 + e) * 4, k = 1 - i / (TRAIL - 1); shades[o] = tint.r; shades[o + 1] = tint.g; shades[o + 2] = tint.b; shades[o + 3] = strong * k * k * (e ? 0 : .8); }
    air.attributes.position.needsUpdate = air.attributes.color.needsUpdate = true;
  }

  function pose(dt) {
    since += dt;
    if ((asked || holding) && since >= LOCK[latest]) play(asked || holding);
    if (move) { time += dt; const m = MOVES[move]; if (time >= m[m.length - 1][0]) { const [, end] = m[m.length - 1]; now[SPIN] -= Math.round(end[SPIN]); now[FLIP] -= Math.round(end[FLIP]); move = ""; } }
    read(move, time, next);
    const w = 17, fall = Math.exp(-w * dt);
    for (let n = 0; n < SIZE; n++) {
      const j = rate[n] + w * off[n]; // a spring without a bounce
      off[n] = (off[n] + j * dt) * fall; rate[n] = (rate[n] - w * j * dt) * fall;
      const v = next[n] + off[n]; if (dt > 0) speed[n] = clamp((v - now[n]) / dt, -40, 40); now[n] = v;
    }
    place(now, knife.position, knife.quaternion);
    cut();
  }

  /* ---------- light: the sun and the sky of the city ---------- */
  const sky = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight(), lamp = new THREE.PointLight("#ffe3b0", 0, 0, 0);
  scene.add(sky, sun, sun.target, lamp);
  let theirs = null, reflected = null;
  let reflectedAt = -1;
  function reflect() { // what the blade mirrors: the sky of this hour, dark ground and two bright windows
    theirs = theirs || { sky: City.scene.children.find(o => o.isHemisphereLight), sun: City.scene.children.find(o => o.isDirectionalLight) };
    if (reflectedAt === City.hour) return;
    reflectedAt = City.hour;
    const room = new THREE.Scene(), up = theirs.sky.color, low = City.scene.fog.color, side = (color, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide });
    room.add(new THREE.Mesh(new THREE.SphereGeometry(20, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { up: { value: up }, low: { value: low } }, vertexShader: "varying vec3 v;void main(){v=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying vec3 v;uniform vec3 up,low;void main(){vec3 c=mix(low,up,smoothstep(0.,.8,v.y));gl_FragColor=vec4(mix(vec3(.05,.055,.06),c,smoothstep(-.12,.02,v.y))+.03,1.);}" })));
    for (const [x, z, w] of [[-9, -6, 3], [8, 7, 2], [3, -11, 1.4]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 9), side("#fff3dc", 3.2)); m.position.set(x, 5, z); m.lookAt(0, 2, 0); room.add(m); }
    const maker = new THREE.PMREMGenerator(City.renderer);
    reflected?.dispose(); reflected = maker.fromScene(room, .02); maker.dispose();
    room.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
    scene.environment = reflected.texture;
  }

  /** Paints the blade with the colours of the project. colors: one to three, from the handle to the tip. */
  function start(colors) {
    const list = (colors.length > 1 ? colors : [colors[0], "#ffffff"]).map(c => new THREE.Color(c).convertLinearToSRGB()), c = new THREE.Color();
    for (let i = 0; i < 256; i++) { // as numbers and not on a canvas: copying one of those to the scene stops the picture
      const at = clamp((i / 255 - .08) / .84, 0, 1) * (list.length - 1), k = Math.min(list.length - 2, Math.floor(at));
      c.lerpColors(list[k], list[k + 1], at - k).toArray(shades255); fade.image.data.set([shades255[0] * 255, shades255[1] * 255, shades255[2] * 255, 255], i * 4);
    }
    fade.needsUpdate = true; tint.copy(list[list.length - 1]).convertSRGBToLinear().lerp(new THREE.Color("#ffffff"), .6);
    reflect();
    Object.assign(sway, { x: 0, y: 0, bob: 0, dip: 0 }); last = 0;
    asked = holding = ""; play("draw"); pose(0);
    City.post.held = { scene, camera };
  }
  /** Gets the graphics card ready for it (see City.prepare), so that the picture doesn't stop when it comes out */
  const prepare = () => { reflect(); return City.prepare(scene, camera); };
  function stop() { City.post.held = null; move = asked = holding = ""; }
  const sway = { x: 0, y: 0, bob: 0, dip: 0 }, lean = new THREE.Quaternion();
  /** Once a frame. pace: 0 to 1 on the ground, fall: speed up or down, landed: true when the feet touch the ground */
  function update(dt, { turned, tilted, pace, fall, landed }) {
    pose(dt);
    const soft = (v, to, rate) => v + (to - v) * (1 - Math.exp(-rate * dt)), per = dt > 0 ? 1 / dt : 0;
    sway.x = soft(sway.x, clamp(turned * per * .035, -.3, .3), 9); sway.y = soft(sway.y, clamp(tilted * per * .035, -.22, .22) - clamp(fall / 300, -1, 1) * .1, 9);
    sway.bob += dt * pace * 9.5; if (landed) sway.dip = 1; alive += dt;
    sway.dip = soft(sway.dip, 0, 9); last = soft(last, pace, 8);
    // in a narrow window the knife moves back until it fits
    const wide = City.camera.aspect, tan = Math.max(Math.tan(27 * Math.PI / 180), .6 / wide);
    camera.fov = Math.atan(tan) * 360 / Math.PI; camera.aspect = wide; camera.updateProjectionMatrix();
    root.position.set(sway.x + Math.sin(sway.bob) * .06 * last, sway.y - Math.abs(Math.cos(sway.bob)) * .05 * last - sway.dip * .12 + Math.sin(alive * 1.7) * .025 + (wide < 1 ? .55 : 0), 0);
    // it turns with the eyes, a little late, and the light stays where it is in the city
    camera.quaternion.copy(City.camera.quaternion);
    root.position.applyQuaternion(camera.quaternion);
    root.quaternion.copy(camera.quaternion).multiply(lean.setFromEuler(euler.set(sway.y * .25, sway.x * .3, -sway.x * .35, "XYZ")));
    sky.color.copy(theirs.sky.color); sky.groundColor.copy(theirs.sky.groundColor); sky.intensity = Math.max(.38, theirs.sky.intensity * 1.1);
    sun.color.copy(theirs.sun.color); sun.intensity = theirs.sun.intensity * .85; sun.position.copy(theirs.sun.position).sub(theirs.sun.target.position).normalize().multiplyScalar(10);
    lamp.intensity = City.light * .35; lamp.position.set(-2, 3, 1).applyQuaternion(camera.quaternion);
  }
  return { start, stop, update, play, release: name => { if (!name || holding === name) holding = ""; }, prepare, camera, scene, MOVES, REST, get move() { return move; }, get time() { return time; } };
})();
