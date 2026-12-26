// The models of the city: cars, people, trees and street furniture. All of them are built from numbers,
// so nothing has to be downloaded. A model is one geometry with its colours in the vertices, and `slot`
// says which colour of each copy paints a vertex: 0 none, 1 the main one, 2 skin, 3 hair, 4 trousers.
const Kit = (() => {
  THREE.ColorManagement.legacyMode = false;
  const V = (x, y, z) => new THREE.Vector3(x, y, z), C = new THREE.Color(), M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion();
  const METRE = .19; // one metre in city units

  /* ---------- making geometry ---------- */
  /** Joins rings of points into a closed skin. Every ring has the same number of points. */
  function loft(rings, caps = true) {
    const n = rings[0].length, p = rings.flat().flat(), ix = [];
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; ix.push(a, b, b + n, a, b + n, a + n); }
    if (caps) [0, rings.length - 1].forEach((i, end) => {
      const m = p.length / 3, mid = [0, 1, 2].map(k => rings[i].reduce((s, v) => s + v[k], 0) / n);
      p.push(...mid);
      for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; end ? ix.push(m, a, b) : ix.push(m, b, a); }
    });
    let volume = 0;
    for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [0, 1, 2].map(k => V(...p.slice(ix[i + k] * 3, ix[i + k] * 3 + 3))); volume += a.dot(b.cross(c)); }
    if (volume < 0) for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    return g;
  }
  const oval = (y, rx, rz, x = 0, z = 0, n = 10, square = 1) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), f = v => Math.sign(v) * Math.abs(v) ** square; return [x + f(c) * rx, y, z + f(s) * rz]; });
  const tube = (points, n = 7) => loft(points.map(([x, y, z, r]) => oval(y, r, r, x, z, n)));
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), ball = (r, a = 10, b = 7) => new THREE.SphereGeometry(r, a, b), rod = (r, h, n = 8, r2 = r) => new THREE.CylinderGeometry(r2, r, h, n);
  /** A straight bar between two points */
  function bar(a, b, w, d = w) {
    const from = V(...a), to = V(...b), g = box(w, from.distanceTo(to), d);
    Q.setFromUnitVectors(V(0, 1, 0), to.clone().sub(from).normalize());
    return g.applyQuaternion(Q).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  }
  /** Runs a profile of [out, y] points around a square. The offsets stay the same size on every building. */
  function around(profile) {
    const p = [], fix = [], corner = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]];
    for (let i = 0; i < 4; i++) for (let j = 0; j < profile.length - 1; j++) {
      const A = corner[i], B = corner[(i + 1) % 4], [o0, y0] = profile[j], [o1, y1] = profile[j + 1];
      const v = (c, o, y) => { p.push(c[0], 0, c[1]); fix.push(Math.sign(c[0]) * o, y, Math.sign(c[1]) * o); };
      v(A, o0, y0); v(B, o1, y1); v(B, o0, y0); v(A, o0, y0); v(A, o1, y1); v(B, o1, y1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setAttribute("aFix", new THREE.Float32BufferAttribute(fix, 3));
    return g;
  }

  // Soft where faces almost agree, sharp at real edges
  function normals(p, angle) {
    const n = p.length / 9, face = [], near = new Map(), out = new Float32Array(p.length), limit = Math.cos(angle * Math.PI / 180), key = i => `${Math.round(p[i] * 2e3)},${Math.round(p[i + 1] * 2e3)},${Math.round(p[i + 2] * 2e3)}`;
    for (let i = 0; i < n; i++) {
      const o = i * 9, a = V(p[o], p[o + 1], p[o + 2]), f = V(p[o + 3], p[o + 4], p[o + 5]).sub(a).cross(V(p[o + 6], p[o + 7], p[o + 8]).sub(a)), unit = f.clone().normalize();
      face.push([f, unit]);
      for (let k = 0; k < 3; k++) { const s = key(o + k * 3); near.has(s) ? near.get(s).push(i) : near.set(s, [i]); }
    }
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      const s = V(0, 0, 0), o = i * 9 + k * 3;
      for (const j of near.get(key(o))) if (face[j][1].dot(face[i][1]) >= limit) s.add(face[j][0]);
      s.normalize().toArray(out, o);
    }
    return out;
  }
  /**
   * Joins parts into one geometry. A part is { g, c: colour, at, turn, size, slot, glow, gloss, shade, limb }.
   * glow lights up at night, shade(x, y, z) darkens a vertex, limb = [pivot, side, kind] makes it walk.
   */
  function model(parts, unit = 1, angle = 40) {
    const pos = [], nor = [], col = [], kit = [], limbs = [], fixed = [];
    for (const { g: source, c = "#fff", at = [0, 0, 0], turn = [0, 0, 0], size = [1, 1, 1], slot = 0, glow = 0, gloss = 0, shade = null, limb = null, soft = angle } of parts) {
      const g = source.index ? source.toNonIndexed() : source.clone();
      g.applyMatrix4(M.compose(V(...at), Q.setFromEuler(E.set(...turn)), V(...size)));
      const p = g.attributes.position.array, fix = g.attributes.aFix?.array;
      const n = normals(fix ? p.map((v, i) => v * 3 + fix[i]) : p, soft);
      C.set(c);
      for (let i = 0; i < p.length; i += 3) {
        const k = shade ? shade(p[i], p[i + 1], p[i + 2]) : 1;
        pos.push(p[i] * unit, p[i + 1] * unit, p[i + 2] * unit); nor.push(n[i], n[i + 1], n[i + 2]); col.push(C.r * k, C.g * k, C.b * k); kit.push(slot, glow, gloss);
        limbs.push(...(limb ? [limb[0] * unit, limb[1], limb[2]] : [0, 0, 0]));
        if (fix) fixed.push(fix[i], fix[i + 1], fix[i + 2]); else fixed.push(0, 0, 0);
      }
    }
    const g = new THREE.BufferGeometry(), put = (name, a, size) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
    put("position", pos, 3); put("normal", nor, 3); put("color", col, 3); put("aKit", kit, 3);
    if (parts.some(p => p.limb)) put("aLimb", limbs, 3);
    if (parts.some(p => p.g.attributes.aFix)) put("aFix", fixed, 3);
    g.computeBoundingSphere();
    return g;
  }

  /* ---------- the material they share ---------- */
  const uTime = { value: 0 }, uLight = { value: 0 }, uSun = { value: V(0, 1, 0) }, uSunCol = { value: new THREE.Color() };
  const SKIN = ["#f3cfb3", "#e0a981", "#c08457", "#8d5b3b", "#5d3a26", "#f0c09c"], HAIR = ["#1c1613", "#3b2618", "#6b4425", "#a5733a", "#d2ab6a", "#8f8d8a", "#7a2f1c", "#14141a"], LEGS = ["#28334a", "#1f2126", "#5a5548", "#8a7b62", "#3f4a3b", "#6d7480", "#43302a", "#c9bfa8"];
  const palette = list => list.map(c => `vec3(${new THREE.Color(c).toArray().map(v => v.toFixed(4)).join(",")})`).join(",");
  // aPose: where the step is, how long it is (0 stands, below 0 talks), and three colours packed in one number
  const VERTEX = {
    head: `attribute vec3 aKit;varying vec3 vKit;uniform float uTime;
      #ifdef FIXED
        attribute vec3 aFix;
      #endif
      #ifdef PEOPLE
        attribute vec3 aLimb;attribute vec3 aPose;
        void bend(inout vec3 p,inout vec3 n,float y,float a){float c=cos(a),s=sin(a);p.y-=y;p=vec3(p.x,p.y*c+p.z*s,p.z*c-p.y*s);p.y+=y;n=vec3(n.x,n.y*c+n.z*s,n.z*c-n.y*s);}
        void pose(inout vec3 p,inout vec3 n){
          float side=aLimb.y,ph=aPose.x+(side>0.?0.:3.14159),go=max(aPose.y,0.),talk=step(aPose.y,-.01);
          if(aLimb.z>.5&&aLimb.z<1.5)bend(p,n,aLimb.x,sin(ph)*.62*go);
          else if(aLimb.z>1.5)bend(p,n,aLimb.x,-sin(ph)*.55*go+talk*step(0.,side)*(1.3+.5*sin(uTime*2.3+aPose.x)));
          p.y+=abs(cos(aPose.x))*.008*go;
        }
      #endif\n`,
    begin: `#include <begin_vertex>
      #ifdef FIXED
        transformed+=aFix/vec3(length(instanceMatrix[0].xyz),1.,length(instanceMatrix[2].xyz));
      #endif`,
    normal: `#include <beginnormal_vertex>
      vKit=aKit;
      #ifdef PEOPLE
        vec3 posed=position;pose(posed,objectNormal);
      #endif`,
    color: `vColor=color;
      #ifdef USE_INSTANCING_COLOR
        if(aKit.x>.5&&aKit.x<1.5)vColor*=instanceColor;
      #endif
      #ifdef PEOPLE
        if(aKit.x>1.5){vec3 skin[${SKIN.length}],hair[${HAIR.length}],legs[${LEGS.length}];
          ${[["skin", SKIN], ["hair", HAIR], ["legs", LEGS]].map(([n, l]) => l.map((c, i) => `${n}[${i}]=${palette([c])};`).join("")).join("\n")}
          int k=int(aPose.z+.5);vColor*=aKit.x<2.5?skin[k%8]:aKit.x<3.5?hair[(k/8)%8]:legs[(k/64)%8];}
      #endif`
  };
  function material({ people = false, fixed = false, range = null } = {}) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, alphaToCoverage: !!range });
    m.defines = { ...m.defines, ...(people ? { PEOPLE: 1 } : {}), ...(fixed ? { FIXED: 1 } : {}) };
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uTime, uLight });
      s.vertexShader = VERTEX.head + s.vertexShader.replace("#include <beginnormal_vertex>", VERTEX.normal).replace("#include <begin_vertex>", VERTEX.begin + (people ? "\ntransformed=posed;" : "")).replace("#include <color_vertex>", VERTEX.color);
      s.fragmentShader = "varying vec3 vKit;uniform float uLight;\n" + s.fragmentShader
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.12,vKit.z);")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vColor*vKit.y*(.12+uLight*2.6);");
      if (range) fading(s, range);
    };
    m.customProgramCacheKey = () => `kit${people}${fixed}${!!range}`;
    return m;
  }
  // The same movement for the shadow
  function shadowMaterial({ people = false, fixed = false }) {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    m.defines = { ...m.defines, ...(people ? { PEOPLE: 1 } : {}), ...(fixed ? { FIXED: 1 } : {}) };
    m.onBeforeCompile = s => {
      s.uniforms.uTime = uTime;
      s.vertexShader = VERTEX.head + s.vertexShader.replace("#include <begin_vertex>", VERTEX.begin + (people ? "\n{vec3 n=vec3(0.,1.,0.);pose(transformed,n);}" : "") + "\nvKit=aKit;");
    };
    m.customProgramCacheKey = () => `kitshadow${people}${fixed}`;
    return m;
  }

  /* ---------- cars, in metres, looking at +z ---------- */
  const TYRE = "#15171a", GLASS = "#1b2830", CHROME = "#c8ccd0", TRIM = "#23272b";
  // station: [z, half width, bottom, shoulder, top]
  const hullOf = list => loft(list.map(([z, w, b, s, t]) => [[-w * .9, b, z], [-w, b + .14, z], [-w, s - .1, z], [-w + .07, s, z], [-w * .5, t, z], [w * .5, t, z], [w - .07, s, z], [w, s - .1, z], [w, b + .14, z], [w * .9, b, z]]));
  function wheel(r = .33, w = .22) {
    const out = [{ g: rod(r, w, 16).rotateZ(Math.PI / 2), c: TYRE }, { g: rod(r * .66, w + .012, 12).rotateZ(Math.PI / 2), c: "#9ba1a6", gloss: .5 }, { g: rod(r * .16, w + .03, 6).rotateZ(Math.PI / 2), c: "#5e656b" }];
    for (let i = 0; i < 5; i++) out.push({ g: box(w + .02, r * 1.16, .045), c: CHROME, gloss: .5, turn: [i * Math.PI / 5, 0, 0] });
    return out;
  }
  function car({ hull, cabin, wheels, r = .33, paint, extras = [], loose = false, lights = [.62, .66], tail = [.66, .74], plate = .5 }) {
    const body = { slot: paint ? 0 : 1, c: paint || "#fff", gloss: .72 }, out = [{ g: hullOf(hull), ...body, soft: 32 }], front = hull[hull.length - 1], back = hull[0], track = hull[3][1] - .086;
    const { y0, y1, wb, wt, b0, b1, t0, t1, posts = [] } = cabin, side = (x, k) => x * (wb + (wt - wb) * k), z = (b, t, k) => b + (t - b) * k;
    out.push({ g: loft([[[-wb, y0, b0], [wb, y0, b0], [wb, y0, b1], [-wb, y0, b1]], [[-wt, y1, t0], [wt, y1, t0], [wt, y1, t1], [-wt, y1, t1]]]), c: GLASS, gloss: 1, soft: 5 });
    out.push({ g: loft([[y1 - .03, 1.015, .03], [y1 + .03, .99, .0], [y1 + .06, .86, -.12]].map(([y, w, o]) => [[-wt * w, y, t0 - o], [wt * w, y, t0 - o], [wt * w, y, t1 + o], [-wt * w, y, t1 + o]])), ...body, soft: 50 });
    for (const s of [-1, 1]) {
      out.push({ g: bar([s * wb, y0 - .02, b1], [s * wt, y1, t1], .055, .07), ...body }, { g: bar([s * wb, y0 - .02, b0], [s * wt, y1, t0], .055, .1), ...body });
      for (const k of posts) out.push({ g: bar([side(s, 0) * 1.005, y0, z(b0, b1, k)], [side(s, 1) * 1.005, y1, z(t0, t1, k)], .02, .08), c: TRIM });
      out.push({ g: box(.06, .13, .16), ...body, at: [s * (wb + .15), y0 + .07, b1 - .32] });
      out.push({ g: box(.3, .13, .08), c: "#fff3d6", glow: 1, gloss: .8, at: [s * lights[0], lights[1], front[0] - .06] }, { g: box(.28, .13, .07), c: "#e0241c", glow: .7, gloss: .5, at: [s * tail[0], tail[1], back[0] + .05] });
      for (const k of posts) out.push({ g: box(.012, .035, .15), c: CHROME, at: [s * (hull[3][1] + .004), y0 - .15, z(b0, b1, k) - .16] }, { g: box(.008, y0 - .42, .012), c: "#0c0e10", at: [s * (hull[3][1] + .002), y0 * .5 + .2, z(b0, b1, k)] });
      out.push({ g: box(.03, .07, wheels[1] - wheels[0] - r * 2.4), c: TRIM, at: [s * (hull[3][1] - .02), hull[3][2] + .05, (wheels[0] + wheels[1]) / 2] });
      for (const w of wheels) {
        out.push({ g: rod(r * 1.19, .05, 18).rotateZ(Math.PI / 2), c: "#0d0f11", at: [s * (hull[3][1] - .021), r + .02, w] });
        if (!loose) wheel(r).forEach(p => out.push({ ...p, at: [s * track, r, w] }));
      }
    }
    out.push({ g: box(front[1] * 1.15, .14, .07), c: TRIM, at: [0, front[2] + .1, front[0] - .02] }, { g: box(back[1] * 1.5, .1, .07), c: TRIM, at: [0, back[2] + .02, back[0] + .02] });
    out.push({ g: box(.46, .12, .02), c: "#f1f0ea", at: [0, plate, back[0] - .012] }, { g: box(.46, .12, .02), c: "#f1f0ea", at: [0, front[2] + .1, front[0] + .02] });
    return [...out, ...extras];
  }
  const SEDAN = { hull: [[-2.3, .7, .42, .74, .76], [-2.2, .84, .3, .92, .94], [-1.5, .9, .24, .97, .99], [-.8, .91, .22, .95, .97], [.7, .91, .22, .92, .96], [1.45, .89, .24, .86, .93], [2.1, .81, .28, .74, .8], [2.28, .68, .36, .64, .67]], cabin: { y0: .93, y1: 1.42, wb: .79, wt: .6, b0: -1.72, b1: .98, t0: -1.05, t1: .16, posts: [.34, .66] }, wheels: [-1.38, 1.4] };
  const HATCH = { hull: [[-1.95, .74, .4, .86, .88], [-1.88, .84, .28, .96, .98], [-1.4, .87, .24, .98, 1], [-.7, .88, .22, .96, .98], [.6, .88, .22, .94, .98], [1.25, .86, .24, .88, .95], [1.8, .78, .28, .76, .82], [1.96, .66, .36, .66, .69]], cabin: { y0: .95, y1: 1.48, wb: .77, wt: .6, b0: -1.86, b1: .95, t0: -1.52, t1: .2, posts: [.36, .68] }, wheels: [-1.22, 1.22], lights: [.6, .7], tail: [.7, .86] };
  const SUV = { hull: [[-2.25, .8, .5, .98, 1], [-2.18, .92, .38, 1.1, 1.12], [-1.5, .95, .34, 1.13, 1.15], [-.8, .96, .32, 1.12, 1.14], [.75, .96, .32, 1.08, 1.13], [1.45, .94, .34, 1.03, 1.1], [2.05, .88, .38, .92, .98], [2.24, .76, .46, .8, .83]], cabin: { y0: 1.09, y1: 1.66, wb: .85, wt: .7, b0: -2.1, b1: .95, t0: -1.86, t1: .3, posts: [.32, .64] }, wheels: [-1.38, 1.4], r: .38, lights: [.68, .82], tail: [.78, .98], plate: .66 };
  const COUPE = { hull: [[-2.15, .72, .44, .74, .77], [-2.05, .87, .3, .88, .9], [-1.4, .93, .22, .92, .95], [-.7, .92, .19, .86, .88], [.6, .92, .19, .83, .88], [1.35, .92, .2, .8, .86], [2.05, .84, .24, .64, .7], [2.24, .7, .3, .54, .57]], cabin: { y0: .85, y1: 1.24, wb: .76, wt: .55, b0: -1.7, b1: .82, t0: -.8, t1: .06, posts: [.5] }, wheels: [-1.32, 1.36], r: .35, lights: [.64, .6], tail: [.66, .74] };
  const sign = { g: box(.62, .17, .2), c: "#ffd84a", glow: .5, at: [0, 1.6, -.45] };
  const checks = Array.from({ length: 28 }, (_, i) => ({ g: box(.008, .07, .07), c: i % 2 ? "#14161a" : "#f6f3ea", at: [(i < 14 ? -1 : 1) * .914, .74 + (i % 14 >> 1 & 1 ? 0 : 0), -.95 + (i % 14) * .14] }));
  const slice = (w, h, l, r, z = 0, y = 0) => loft([[-l / 2, .94], [-l / 2 + .08, 1], [l / 2 - .1, 1], [l / 2, .9]].map(([o, k]) => { const a = w / 2 * k; return [[-a + r, y, z + o], [-a, y + r, z + o], [-a, y + h * k - r, z + o], [-a + r, y + h * k, z + o], [a - r, y + h * k, z + o], [a, y + h * k - r, z + o], [a, y + r, z + o], [a - r, y, z + o]]; }));
  const lights = (x, y, front, back) => [-1, 1].flatMap(s => [{ g: box(.24, .16, .06), c: "#fff3d6", glow: 1, at: [s * x, y, front] }, { g: box(.12, .3, .05), c: "#e0241c", glow: .7, at: [s * (x + .1), y + .12, back] }]);
  const rolling = (zs, x, r) => zs.flatMap(z => [-1, 1].flatMap(s => [{ g: rod(r * 1.17, .04, 16).rotateZ(Math.PI / 2), c: "#0d0f11", at: [s * (x + .1), r + .02, z] }, ...wheel(r).map(p => ({ ...p, at: [s * x, r, z] }))]));
  const panes = (from, to, n, x, y, h) => Array.from({ length: n }, (_, i) => [-1, 1].map(s => ({ g: box(.02, h, (to - from) / n - .09), c: GLASS, gloss: 1, at: [s * x, y, from + (i + .5) * (to - from) / n] }))).flat();
  const van = [
    { g: slice(1.94, 1.95, 3.6, .1, -.75, .32), c: "#fff", slot: 1, gloss: .5 }, { g: hullOf([[.9, .96, .34, 1.2, 2.18], [1.45, .95, .34, 1.16, 1.72], [1.95, .93, .36, 1.06, 1.24], [2.45, .86, .4, .86, .98], [2.55, .76, .46, .74, .8]]), c: "#fff", slot: 1, gloss: .5 },
    { g: loft([[[-.82, 1.2, 1.98], [.82, 1.2, 1.98], [.74, 2.02, 1.18], [-.74, 2.02, 1.18]], [[-.82, 1.24, 2.0], [.82, 1.24, 2.0], [.74, 2.06, 1.2], [-.74, 2.06, 1.2]]]), c: GLASS, gloss: 1 }, ...panes(.72, 1.42, 1, .955, 1.52, .5),
    { g: box(1.98, .34, 2.9), c: "#e9a72c", at: [0, 1.32, -.9] }, { g: box(1.7, .16, .08), c: TRIM, at: [0, .56, 2.52] }, { g: box(1.8, .12, .08), c: TRIM, at: [0, .42, -2.56] }, ...lights(.7, .78, 2.5, -2.56), ...rolling([-1.6, 1.55], .84, .35)
  ];
  const truck = [
    { g: slice(2.1, 1.75, 1.75, .14, 2.1, .5), c: "#fff", slot: 1, gloss: .5 }, { g: box(1.8, .72, .06), c: GLASS, gloss: 1, at: [0, 1.72, 2.94] }, ...panes(1.55, 2.6, 1, 1.05, 1.72, .56), { g: slice(2.3, 2.35, 4.3, .04, -1.1, .72), c: "#eceae3" },
    { g: box(2.33, .5, 3.2), c: "#fff", slot: 1, at: [0, 1.95, -1.1] }, { g: box(1.2, .22, 6), c: TRIM, at: [0, .58, -.2] }, { g: box(1.9, .3, .1), c: TRIM, at: [0, .62, 2.98] }, ...lights(.8, .86, 3, -3.28), ...rolling([-2.2, 1.95], .92, .42)
  ];
  const bus = [
    { g: slice(2.44, 2.75, 10.2, .14, 0, .34), c: "#fff", slot: 1, gloss: .5 }, { g: box(2.47, .42, 9.6), c: "#f4f1e8", at: [0, .92, 0] }, ...panes(-4.7, 3.6, 7, 1.235, 1.86, .92), { g: box(2.1, 1.35, .05), c: GLASS, gloss: 1, at: [0, 1.75, 5.09] }, { g: box(1.9, .8, .05), c: GLASS, gloss: 1, at: [0, 2, -5.09] },
    { g: box(1.5, .26, .06), c: "#ffb52e", glow: 1, at: [0, 2.66, 5.07] }, ...[-1, 1].flatMap(s => [3.95, -.4].map(z => ({ g: box(.03, 1.9, .95), c: "#141c22", gloss: .8, at: [s * 1.235, 1.45, z] }))), { g: box(1.4, .28, 2.2), c: "#dcd9d0", at: [0, 3.2, -1.6] }, { g: box(2.2, .22, .08), c: TRIM, at: [0, .5, 5.08] },
    ...lights(.92, .74, 5.1, -5.1), ...rolling([-2.9, 3.05], 1.08, .46)
  ];
  const pickup = car({ ...SUV, hull: SUV.hull.map(([z, w, b, s, t]) => [z < -1 ? z - .35 : z, w, b, s - .05, t - .05]), cabin: { ...SUV.cabin, y0: 1.04, y1: 1.62, b0: -.75, t0: -.5, posts: [.5] }, wheels: [-1.55, 1.4], extras: [{ g: box(1.5, .04, 1.45), c: "#17191c", at: [0, 1.07, -1.65] }, ...[-1, 1].map(s => ({ g: box(.1, .16, 1.6), c: "#fff", slot: 1, at: [s * .84, 1.12, -1.65] })), { g: box(1.7, .16, .1), c: "#fff", slot: 1, at: [0, 1.12, -2.48] }] });
  // Far away a car is a body, dark windows and a shadow under it
  const farCar = (l, h, w, cab) => model([{ g: slice(w, h * .56, l, .1, 0, .22), slot: 1, gloss: .5 }, { g: loft([[[-w * .44, h * .74, cab[0]], [w * .44, h * .74, cab[0]], [w * .44, h * .74, cab[1]], [-w * .44, h * .74, cab[1]]], [[-w * .35, h, cab[2]], [w * .35, h, cab[2]], [w * .35, h, cab[3]], [-w * .35, h, cab[3]]]]), c: GLASS, gloss: .8 }, { g: box(w * .7, .04, (cab[3] - cab[2]) * .96), slot: 1, at: [0, h + .01, (cab[2] + cab[3]) / 2] }, { g: box(w * 1.01, .3, l * .82), c: "#101214", at: [0, .16, 0] }], METRE);
  const farBox = (l, h, w, c) => model([{ g: box(w, h - .3, l), slot: 1, at: [0, h / 2 + .15, 0] }, { g: box(w * 1.01, h * .3, l * .86), c, at: [0, h * .68, 0] }, { g: box(w, .3, l * .84), c: "#101214", at: [0, .16, 0] }], METRE);
  const plainCar = farCar(4.5, 1.44, 1.82, [-1.7, 1, -1, .2]);
  /** share: how often it is seen. long: metres. */
  const CARS = [
    { name: "sedan", share: .3, long: 4.6, near: car(SEDAN), far: plainCar }, { name: "hatchback", share: .25, long: 4, near: car(HATCH), far: farCar(3.9, 1.5, 1.76, [-1.8, .95, -1.5, .2]) },
    { name: "suv", share: .17, long: 4.5, near: car(SUV), far: farCar(4.5, 1.7, 1.92, [-2, 1, -1.8, .3]) }, { name: "taxi", share: .1, long: 4.6, colour: "#f5b916", near: car({ ...SEDAN, extras: [sign, ...checks] }), far: plainCar },
    { name: "pickup", share: .06, long: 5, near: pickup, far: farCar(4.9, 1.66, 1.9, [-.7, 1, -.5, .3]) }, { name: "van", share: .06, long: 5.1, near: van, far: farBox(5, 2.25, 1.94, "#e9a72c") },
    { name: "truck", share: .03, long: 6.3, near: truck, far: farBox(6.2, 3, 2.3, "#eceae3") }, { name: "bus", share: .03, long: 10.4, near: bus, far: farBox(10.2, 3.1, 2.44, GLASS) }
  ].map(c => { c.far.computeBoundingBox(); return { ...c, near: model(c.near, METRE), top: c.far.boundingBox.max.y, wide: c.far.boundingBox.max.x }; });

  /* ---------- the plane: a small high-wing one with a closed cabin, in metres, looking at +z ---------- */
  const PLANE = (() => {
    const RED = "#c4190f", CREAM = "#f3ead6", DARK = "#17191c", GLASS_ = "#1f3a49", STEEL_ = "#8b9094", out = [], both = f => [-1, 1].forEach(f);
    const ring = (z, rx, ry, y = 0, p = 2.5, n = 20) => Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * Math.abs(c) ** (2 / p) * rx, y + Math.sign(s) * Math.abs(s) ** (2 / p) * ry, z]; });
    const add = (g, c, more) => out.push({ g, c, gloss: .55, ...more }), skin = (list, c, soft = 60) => add(loft(list.map(a => ring(...a))), c, { soft });
    // a slice of wing at x: chord long, thick, with its front edge at z
    const slice_ = ([x, y, z, chord, thick]) => [[0, 0], [.06, .55], [.28, 1], [.6, .72], [1, .06], [1, -.04], [.55, -.22], [.12, -.3]].map(([a, b]) => [x, y + b * thick, z - a * chord]), wing = (list, c) => add(loft(list.map(slice_)), c, { soft: 35 });
    const line = (a, b, w = .014, c = DARK) => add(bar(a, b, w), c, { gloss: 0 });
    // body: cream behind, red in front, with a red stripe along the side
    skin([[-3.2, .05, .1, .3], [-2.3, .19, .25, .2], [-1.3, .37, .42, .08], [-.6, .49, .52, .02], [.45, .52, .55, 0]], CREAM);
    skin([[.45, .52, .55, 0], [1.05, .51, .53, -.01], [1.42, .46, .46, -.03], [1.6, .36, .36, -.05], [1.63, .28, .28, -.05]], RED);
    skin([[.42, .528, .558, 0], [.48, .53, .56, 0]], DARK);
    skin([[-3.21, .055, .025, .3], [-2.3, .2, .05, .2], [-1.3, .382, .075, .1], [-.6, .502, .085, .06], [.44, .532, .09, .04]], RED, 40);
    // engine: air intakes, exhaust and the lines of the lid
    both(s => { add(ball(.13, 10, 6), DARK, { at: [s * .27, .06, 1.55], size: [1, .75, .6], gloss: 0 }); add(rod(.05, .36, 8), STEEL_, { at: [s * .26, -.52, 1.0], turn: [.9, 0, 0], gloss: .7 }); line([s * .515, .12, .55], [s * .47, .1, 1.4]); });
    add(box(.34, .14, .5), DARK, { at: [0, -.5, 1.1], gloss: 0 });
    // the closed cabin, all glass, with its frame
    const room = [[-1.15, .4, .44, .44], [-.75, .45, .4, .97], [.4, .46, .4, .97], [.88, .47, .42, .5]];
    add(loft(room.map(([z, a, b, top]) => [[-a, .3, z], [a, .3, z], [b, top, z], [-b, top, z]])), GLASS_, { gloss: 1 });
    both(s => {
      line([s * .45, .47, .84], [s * .41, .97, .4], .035, CREAM); line([s * .465, .36, -.1], [s * .41, .97, -.1], .032, CREAM); line([s * .455, .36, -.75], [s * .405, .97, -.75], .035, CREAM); line([s * .4, .42, -1.12], [s * .4, .95, -.76], .03, CREAM);
      line([s * .47, .43, .86], [s * .46, .43, -1.12], .035, CREAM);
      line([s * .525, .3, .36], [s * .525, -.34, .3]); line([s * .5, .3, -.2], [s * .5, -.34, -.16]); line([s * .5, -.34, -.16], [s * .525, -.34, .3]); // the door
      add(box(.02, .025, .1), STEEL_, { at: [s * .525, .16, -.08], gloss: .8 });
    });
    line([0, .5, .87], [0, .97, .41], .025, CREAM);
    // the wing in one piece over the cabin: red with cream tips
    wing([[-2.5, 1.04, .62, 1.32, .17], [0, 1.0, .62, 1.32, .18], [2.5, 1.04, .62, 1.32, .17]], RED);
    both(s => {
      wing([[s * 2.5, 1.04, .62, 1.32, .17], [s * 3.6, 1.06, .62, 1.26, .15], [s * 3.95, 1.07, .54, 1.06, .11], [s * 4.12, 1.08, .34, .64, .05]], CREAM);
      for (const [a, b] of [[.6, 1.95], [2.15, 3.55]]) line([s * a, 1.135, -.36], [s * b, 1.155, -.36], .012); // flaps and ailerons
      for (const z of [.3, -.35]) add(bar([s * .5, -.3, z * .5 + .05], [s * 2.25, 1.0, z], .035, .1), CREAM);
      add(ball(.05, 8, 6), s > 0 ? "#ff4030" : "#35e06c", { at: [s * 4.12, 1.09, .2], glow: 1 });
      // wheels in their red covers
      add(bar([s * .36, -.4, .5], [s * .82, -.98, .62], .045, .16), CREAM);
      wheel(.27, .15).forEach(p => out.push({ ...p, at: [s * .86, -1.12, .62] }));
      add(ball(.3, 14, 8), RED, { at: [s * .86, -1.02, .5], size: [.42, .72, 1.6], soft: 60 });
      // tail
      wing([[s * .03, .34, -2.42, .82, .09], [s * 1.05, .35, -2.5, .7, .07], [s * 1.32, .35, -2.62, .5, .04], [s * 1.4, .35, -2.75, .26, .02]], RED);
      line([s * .12, .375, -2.92], [s * 1.2, .375, -2.92], .01); line([s * .04, .95, -2.95], [s * .95, .37, -2.8], .01);
    });
    const blade = list => loft(list.map(([y, z, l, t]) => [[0, y, z], [t, y, z - l * .3], [.01, y, z - l], [-.01, y, z - l], [-t, y, z - l * .3]]));
    add(blade([[.3, -2.05, 1.2, .03], [.5, -2.42, .86, .04], [.95, -2.62, .7, .035], [1.22, -2.76, .54, .025], [1.36, -2.92, .3, .012]]), RED, { soft: 25 });
    line([0, .42, -2.98], [0, 1.26, -2.98], .02);
    add(ball(.045, 8, 6), "#ff4030", { at: [0, 1.38, -3.06], glow: 1 });
    add(bar([0, .2, -2.75], [0, -.06, -3.0], .03), STEEL_); add(rod(.1, .06, 12).rotateZ(Math.PI / 2), DARK, { at: [0, -.12, -3.02], gloss: 0 });
    add(bar([0, 1.18, -.3], [0, 1.5, -.42], .012), DARK);
    const propeller = [{ g: loft([[0, .19, .19], [.14, .165, .165], [.28, .1, .1], [.36, .02, .02]].map(([z, x, y]) => ring(z, x, y, 0, 2, 14))), c: CREAM, gloss: .7, soft: 50 }];
    const sail = (s, list) => loft(list.map(([y, w, t, a]) => [[-w, -t], [w, -t], [w, t], [-w, t]].map(([x, z]) => [s * (x * Math.cos(a) - z * Math.sin(a)), s * y, .1 + x * Math.sin(a) + z * Math.cos(a)])));
    both(s => propeller.push({ g: sail(s, [[.08, .05, .05, 1], [.3, .1, .035, .85], [.7, .115, .025, .6], [1.12, .09, .018, .42]]), c: DARK, gloss: .4, soft: 30 }, { g: sail(s, [[1.12, .09, .018, .42], [1.26, .07, .014, .36], [1.33, .03, .008, .34]]), c: "#f2b705", gloss: .4, soft: 30 }));
    return { body: out, propeller, nose: 1.62, low: -.05 };
  })();

  /* ---------- people: a few blocks, in city units ---------- */
  // sit: legs bent for a bench. far: seen from a distance, without arms or hair
  function person({ sit = false, far = false, bag = false } = {}) {
    const hip = sit ? .09 : .17, block = (size, at, slot, limb) => ({ g: box(...size), at, slot, limb: sit ? null : limb }), out = [];
    out.push(block([.105, .125, .06], [0, hip + .0625, 0], 1), { g: new THREE.IcosahedronGeometry(.5, far ? 0 : 1), size: [.08, .09, .08], at: [0, hip + .175, 0], slot: 2, soft: 1 });
    for (const s of [-1, 1]) {
      const leg = [.17, s, 1], arm = [hip + .115, s, 2];
      if (sit) out.push(block([.042, .045, .15], [s * .027, .08, .06], 4), block([.042, .09, .045], [s * .027, .045, .115], 4)); else out.push(block([.042, .17, .045], [s * .027, .085, 0], 4, leg));
      if (!far) out.push(block([.028, .115, .035], [s * .068, hip + .0575, 0], 1, arm));
    }
    if (!far) out.push({ g: new THREE.IcosahedronGeometry(.5, 1), size: [.088, .07, .088], at: [0, hip + .2, -.008], slot: 3, soft: 1 });
    if (bag) out.push({ g: box(.075, .1, .035), at: [0, hip + .07, -.046], c: "#2f5b8a" });
    return model(out, 1, 5);
  }

  /* ---------- trees, one unit is one metre and a half ---------- */
  const seeded = s => () => { s = Math.imul(s ^ s >>> 15, 2246822507) ^ Math.imul(s ^ s >>> 13, 3266489909); return (s >>> 0) / 4294967296; };
  // A branch with a few leaves and a bough of a fir, side by side in one picture that every tree uses
  let leafMap = null;
  function leafTexture() {
    if (leafMap) return leafMap;
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true }), rnd = seeded(71), size = c.height = 256, wide = c.width = 512;
    g.fillStyle = "#b9bcae"; g.beginPath(); g.arc(128, 128, 12, 0, 6.3); g.fill(); // the trunks of the shadows use this point, which has to be solid
    for (let i = 0; i < 74; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 96, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, l = 16 + rnd() * 13, tone = 182 + i * .74 + rnd() * 18, warm = .95 + rnd() * .1;
      g.save(); g.translate(x, y); g.rotate(a + (rnd() - .5) * 1.9);
      g.fillStyle = `rgb(${Math.min(255, tone * warm) | 0},${tone | 0},${tone * (1.93 - warm) | 0})`; g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(-l * .1, -l * .66, l, 0); g.quadraticCurveTo(-l * .1, l * .66, -l, 0); g.fill();
      g.strokeStyle = "rgba(90,100,78,.32)"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l * .8, 0); g.stroke(); g.restore();
    }
    g.lineCap = "round";
    const twig = (x, y, turn, long, thick) => { // needles on both sides of a small branch
      for (let k = 0; k < long; k += 2.6) for (const side of [-1, 1]) {
        const px = x + Math.cos(turn) * k, py = y + Math.sin(turn) * k, t = turn + side * (.62 + rnd() * .3), l = thick * (1 - k / long * .6) * (.8 + rnd() * .4), tone = 168 + rnd() * 80 | 0;
        g.strokeStyle = `rgb(${tone},${tone},${tone})`; g.lineWidth = 2.5; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(t) * l, py + Math.sin(t) * l); g.stroke();
      }
    };
    for (let i = 0; i < 15; i++) { const k = i / 15, x = 262 + k * 200; for (const side of [-1, 1]) twig(x, 128, side * (.95 - k * .35), (1 - k) ** .7 * 104 * Math.min(1, .55 + k * 3) + 14, 15); }
    twig(262, 128, 0, 232, 17);
    leafMap = steady(g.getImageData(0, 0, wide, size).data, wide, size);
    return leafMap;
  }
  /* Small copies of a picture with holes lose their thin parts, and far trees would go bald. Here every copy keeps
   * the share of solid pixels of the first one, and the colour under the holes is that of the leaves. */
  function steady(pixels, w, h) {
    const halves = [0, 1].map(k => { let r = 0, g = 0, b = 0, n = 0, solid = 0; for (let y = 0; y < h; y++) for (let x = k * w / 2; x < (k + 1) * w / 2; x++) { const i = (y * w + x) * 4, a = pixels[i + 3]; r += pixels[i] * a; g += pixels[i + 1] * a; b += pixels[i + 2] * a; n += a; solid += a > 127; } return { mean: [r / n, g / n, b / n], share: solid / (w * h / 2) }; });
    let level = new Float32Array(w * h * 4);
    for (let i = 0; i < w * h; i++) { const a = pixels[i * 4 + 3] / 255, { mean } = halves[i % w < w / 2 ? 0 : 1]; for (let k = 0; k < 3; k++) level[i * 4 + k] = a > .02 ? pixels[i * 4 + k] : mean[k]; level[i * 4 + 3] = a; }
    const mipmaps = [];
    for (;;) {
      const data = new Uint8Array(w * h * 4), grow = halves.map(({ share }, k) => {
        if (w < 4) return 1;
        const list = []; for (let y = 0; y < h; y++) for (let x = k * w / 2; x < (k + 1) * w / 2; x++) list.push(level[(y * w + x) * 4 + 3]);
        list.sort((a, b) => b - a);
        return .5 / Math.max(.1, list[Math.min(list.length - 1, Math.round(share * list.length))]);
      });
      for (let i = 0; i < w * h; i++) { for (let k = 0; k < 3; k++) data[i * 4 + k] = level[i * 4 + k]; data[i * 4 + 3] = Math.min(255, level[i * 4 + 3] * (mipmaps.length ? grow[w > 1 && i % w >= w / 2 ? 1 : 0] : 1) * 255); }
      mipmaps.push({ data, width: w, height: h });
      if (w === 1 && h === 1) break;
      const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), next = new Float32Array(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let sum = 0; const o = (y * W + x) * 4;
        for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (Math.min(h - 1, y * 2 + dy) * w + Math.min(w - 1, x * 2 + dx)) * 4, a = level[i + 3] + .01; for (let k = 0; k < 3; k++) next[o + k] += level[i + k] * a; next[o + 3] += level[i + 3] / 4; sum += a; }
        for (let k = 0; k < 3; k++) next[o + k] /= sum;
      }
      level = next; w = W; h = H;
    }
    const t = new THREE.DataTexture(mipmaps[0].data, mipmaps[0].width, mipmaps[0].height);
    Object.assign(t, { mipmaps, generateMipmaps: false, encoding: THREE.sRGBEncoding, anisotropy: 4, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, needsUpdate: true });
    return t;
  }

  /* ---------- from near to far without a jump ----------
   * Things with a detailed and a simple model are not swapped at once. Over a stretch of the way both are drawn, and
   * the new one is complete before the old one starts to go, so nothing behind shows through. `range`: where a model comes in (from, to) and goes out (from, to).
   * What is right in front of the camera, or between it and the car, lets you see through it. */
  const uClear = { value: new THREE.Vector2() }, uSee = { value: new THREE.Vector4() }, uSoft = { value: 1 };
  function fading(s, range) {
    Object.assign(s.uniforms, { uRange: range, uClear, uSee, uSoft });
    s.vertexShader = "uniform vec4 uRange;varying vec2 vTurn;varying vec3 vFrom;\n" + s.vertexShader.replace("#include <fog_vertex>", `#include <fog_vertex>
      {vFrom=(instanceMatrix*vec4(transformed,1.)).xyz-cameraPosition;
      vec2 turn=clamp((vec2(length(instanceMatrix[3].xyz-cameraPosition))-uRange.xz)/max(uRange.yw-uRange.xz,vec2(1e-3)),0.,1.);
      vTurn=clamp(turn*2.-vec2(0.,1.),0.,1.)*1.2-.1;if(turn.x<=0.||turn.y>=1.)gl_Position=vec4(2.,2.,2.,1.);}`);
    s.fragmentShader = `uniform vec2 uClear;uniform vec4 uSee;uniform float uSoft;varying vec2 vTurn;varying vec3 vFrom;
      float partOf(){
        float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),k=clamp((length(vFrom)-uClear.x)/max(uClear.y-uClear.x,1e-4),0.,1.);
        if(uSee.w>0.){float t=dot(vFrom,uSee.xyz)/dot(uSee.xyz,uSee.xyz);if(t>0.&&t<.94)k=min(k,mix(.16,1.,smoothstep(.55,1.,length(vFrom-uSee.xyz*t)/uSee.w)));}
        return clamp(min(min((vTurn.x-n)*5.+.5,(n-vTurn.y)*5.+.5),(k*1.2-.1-n)*5.+.5),0.,1.);
      }\n` + s.fragmentShader
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nfloat cover=partOf();if(cover<=.01)discard;")
      .replace("#include <dithering_fragment>", "#include <dithering_fragment>\nif(cover<mix(.5,.02,uSoft))discard;gl_FragColor.a=cover;");
  }
  function leafMaterial(range) { // the edge of a leaf is as wide as a pixel at any distance, and the samples of that pixel make it smooth
    const m = new THREE.MeshStandardMaterial({ map: leafTexture(), alphaToCoverage: true, side: THREE.DoubleSide, roughness: .9, vertexColors: true });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uTime, uSun, uSunCol });
      s.vertexShader = "uniform float uTime;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vec3 root=instanceMatrix[3].xyz;float sway=uTime*1.3+root.x*.7+root.z*.5;
        transformed+=vec3(sin(sway)+.5*sin(sway*2.7+position.y*5.),.35*sin(sway*2.1+position.x*7.),cos(sway*.9)+.5*sin(sway*3.1+position.z*6.))*.011*position.y;`);
      s.fragmentShader = "uniform vec3 uSun,uSunCol;\n" + s.fragmentShader
        .replace("#include <map_fragment>", `#include <map_fragment>
          {float a=texture2D(map,vUv).a;vec3 side=normalize(cross(dFdx(vFrom),dFdy(vFrom)));
          cover*=clamp((a-.5)/max(fwidth(a),1e-3)+.5,0.,1.)*smoothstep(.04,.24,abs(dot(side,normalize(vFrom))));if(cover<.02)discard;}`) // a leaf seen from its edge is no line
        .replace("#include <normal_fragment_begin>", "float faceDirection=1.;vec3 normal=normalize(vNormal);vec3 geometryNormal=normal;")
        .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*uSunCol*pow(max(dot(normalize(vFrom),uSun),0.),3.)*.5;");
      fading(s, range);
    };
    m.customProgramCacheKey = () => "leaves";
    return m;
  }
  // For the shadow only: the same leaves, with holes for the sun
  const leafShade = () => new THREE.MeshBasicMaterial({ map: leafTexture(), alphaTest: .5, side: THREE.DoubleSide });
  const leafDepth = () => new THREE.MeshDepthMaterial({ map: leafTexture(), alphaTest: .5, side: THREE.DoubleSide, depthPacking: THREE.RGBADepthPacking });

  /* Leaves are pictures of branches on flat cards, lit as if the whole crown were one volume */
  function deck() {
    const p = [], n = [], uv = [], col = [];
    return {
      corner(at, light, u, v, shade, warm = 0) { p.push(at.x, at.y, at.z); n.push(light.x, light.y, light.z); uv.push(u, v); col.push(shade * (1 + warm), shade, shade * (1 - warm)); },
      done() {
        const g = new THREE.BufferGeometry(), put = (name, a, size) => g.setAttribute(name, new THREE.Float32BufferAttribute(a, size));
        put("position", p, 3); put("normal", n, 3); put("uv", uv, 2); put("color", col, 3);
        return g;
      }
    };
  }
  const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
  function card(to, at, face, spin, s, light, shade, warm, bow = 0, out = face) {
    const u = V(-face.z, 0, face.x); if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
    u.normalize().applyAxisAngle(face, spin); const v = face.clone().cross(u);
    for (const [a, b] of CORNERS) to.corner(at.clone().addScaledVector(u, a * s).addScaledVector(v, b * s).addScaledVector(out, -bow * s * (a * a + b * b)), light, (a * .485 + .5) * .5, b * .485 + .5, shade, warm);
  }
  function crown(clumps, cards, rnd, big = .62) { // branches spread over round clumps
    const to = deck(), mid = V(0, clumps.reduce((s, c) => s + c[1], 0) / clumps.length, 0), total = clumps.reduce((s, c) => s + c[3] ** 2, 0);
    for (const [cx, cy, cz, r, flat = .82] of clumps) for (let i = 0, m = Math.round(cards * r * r / total); i < m; i++) {
      const y = 1 - 2 * (i + .5) / m, a = i * 2.39996 + rnd(), h = Math.sqrt(1 - y * y), out = V(Math.cos(a) * h, y, Math.sin(a) * h), at = V(cx + out.x * r * .86, cy + out.y * r * flat * .86, cz + out.z * r * .86);
      const face = out.clone().add(V(rnd() - .5, rnd() - .35, rnd() - .5).multiplyScalar(1.1)).normalize(), spin = rnd() * 6.28, s = big * r ** .5 * (.42 + rnd() * .2);
      const light = out.clone().multiplyScalar(.55).add(at.clone().sub(mid).normalize()).normalize(), shade = .46 + .54 * Math.min(1, Math.max(0, (at.y - cy + r * .8) / (r * 1.5))) + (rnd() - .5) * .16;
      card(to, at, face, spin, s, light, shade, (rnd() - .5) * .14, .12, out);
    }
    return to.done();
  }
  // Wood and leaves in one piece, for the shadow
  function together(leaves, wood) {
    const g = new THREE.BufferGeometry(), a = leaves.attributes, b = wood.attributes.position;
    g.setAttribute("position", new THREE.Float32BufferAttribute([...a.position.array, ...b.array], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([...a.uv.array, ...Array.from({ length: b.count }, () => [.25, .5]).flat()], 2));
    return g;
  }
  function blob(r, detail, rnd, flat = .85) {
    const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, seen = new Map();
    for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(v => v.toFixed(3)).join(); if (!seen.has(k)) seen.set(k, .84 + rnd() * .3); const s = seen.get(k); p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * flat, p.getZ(i) * s); }
    return g;
  }
  const lit = (low, high) => (x, y) => .52 + .52 * Math.min(1, Math.max(0, (y - low) / (high - low)));
  function broadleaf(seed, clumps, { bark = "#5d4835", trunk = .085, fork = .5, big, cards = 104 } = {}) {
    const rnd = seeded(seed), low = Math.min(...clumps.map(c => c[1] - c[3])), high = Math.max(...clumps.map(c => c[1] + c[3] * .8));
    const wood = [{ g: tube([[0, -.03, 0, trunk * 1.5], [.01, .06, 0, trunk * 1.05], [.015, fork * .6, .01, trunk * .86], [0, fork + .12, 0, trunk * .66]], 8), c: bark }];
    for (const [x, y, z, r] of clumps) wood.push({ g: tube([[0, fork - .06, 0, trunk * .56], [x * .5, fork + (y - fork) * .55, z * .5, trunk * .38], [x * .9, y, z * .9, trunk * .16]], 5), c: bark });
    const mid = { g: blob(1, 1, rnd), c: "#dcdcd6", slot: 1, shade: lit(low, high), soft: 70, at: [0, (low + high) / 2, 0] }, wide = Math.max(...clumps.map(c => Math.hypot(c[0], c[2]) + c[3]));
    const stem = model([{ g: tube([[0, -.03, 0, trunk * 1.4], [0, fork * .5, 0, trunk * .9], [0, clumps[0][1], 0, trunk * .4]], 5), c: bark }]), few = crown(clumps, Math.round(cards * .42), rnd, (big || .62) * 1.46);
    return {
      near: [model(wood), crown(clumps, cards, rnd, big)], mid: [stem, few], shadow: together(few, stem),
      far: model([{ ...mid, size: [wide * .98, (high - low) * .56, wide * .98] }, { g: rod(trunk, low + .15, 4), c: bark, at: [0, (low + .15) / 2, 0] }])
    };
  }
  // Boughs in tiers around the trunk, that hang a little and rise at the tip
  function boughs(rnd, tiers, most, wide, bends) {
    const to = deck();
    const bough = (from, way, long, half, drop, tone, tilt) => {
      const side = V(-way.z, tilt, way.x).normalize(), at = k => from.clone().addScaledVector(way, k * long).add(V(0, -drop * long * Math.sin(k * 2.2), 0)), light = way.clone().multiplyScalar(.75).add(V(0, .7, 0)).normalize(), warm = (rnd() - .5) * .12;
      for (let j = 0; j < bends; j++) for (const [a, b] of CORNERS) { const k = (j + (a + 1) / 2) / bends; to.corner(at(k).addScaledVector(side, b * half), light, .505 + k * .49, b * .49 + .5, tone * (.6 + .55 * k), warm); }
    };
    for (let i = 0; i < tiers; i++) {
      const k = i / (tiers - 1), n = Math.round(most * (1 - k * .45)), long = .7 * (1 - k) ** .85 + .15;
      for (let j = 0; j < n; j++) { const a = (j + rnd() * .3) / n * 6.283 + i * 2.4, l = long * (.88 + rnd() * .24); bough(V(0, .42 + k * 1.52 + rnd() * .05, 0), V(Math.cos(a), .02 + k * .25, Math.sin(a)).normalize(), l, (l * .42 + .07) * wide, .34 - k * .12, .84 + k * .26, (j % 2 ? 1 : -1) * (.55 + rnd() * .5)); }
    }
    for (let i = 0; i < 3; i++) { // the tip
      const a = i * 2.1, side = V(Math.cos(a), 0, Math.sin(a)).multiplyScalar(.13);
      for (const [x, y] of CORNERS) to.corner(V(0, 1.98 + y * .3, 0).addScaledVector(side, x), V(side.x * 4, .8, side.z * 4).normalize(), .505 + (y + 1) / 2 * .49, x * .49 + .5, .95);
    }
    return to.done();
  }
  function pine(seed) {
    const rnd = seeded(seed), stem = model([{ g: tube([[0, -.03, 0, .085], [0, .5, 0, .06], [0, 2, 0, .015]], 6), c: "#4d3a2b" }]), few = boughs(rnd, 8, 7, 1.35, 1);
    return {
      near: [stem, boughs(rnd, 12, 10, 1, 2)], mid: [stem, few], shadow: together(few, stem),
      far: model([...[[.28, .6, 1.05], [.85, .46, .95], [1.4, .3, .85]].map(([y, r, h]) => ({ g: new THREE.ConeGeometry(r, h, 7), at: [0, y + h / 2, 0], c: "#d4d4ce", slot: 1, shade: (x, y2) => .6 + (y2 - y) * .3 })), { g: rod(.07, .5, 4), c: "#4d3a2b", at: [0, .22, 0] }])
    };
  }
  function palm(seed) {
    const rnd = seeded(seed), trunk = Array.from({ length: 9 }, (_, i) => { const k = i / 8; return [k * k * .34, k * 2.25, 0, .085 - k * .04 + (i % 2) * .008]; }), out = [{ g: tube(trunk, 8), c: "#8f7657", soft: 20 }], top = V(.34, 2.24, 0), far = [];
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, up = i < 5 ? .75 : i < 10 ? .3 : -.12, dir = V(Math.cos(a), 0, Math.sin(a)), side = V(-dir.z, 0, dir.x), at = k => top.clone().addScaledVector(dir, k * .95).add(V(0, up * k - k * k * .85, 0)), p = [];
      for (let j = 0; j < 11; j++) { const k = .1 + j / 11 * .88, a0 = at(k), a1 = at(k + .075), l = .3 * Math.sin(Math.min(1, k * 1.25 + .1) * Math.PI) ** .7 + .02; for (const s of [-1, 1]) { const tip = at(k + .16).addScaledVector(side, s * l).add(V(0, -l * .42, 0)); for (const t of [[a0, a1, tip], [a1, a0, tip]]) t.forEach(v => p.push(v.x, v.y, v.z)); } }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      out.push({ g, slot: 1, soft: 1, shade: (x, y, z) => .62 + .5 * Math.hypot(x - .34, z) });
      const b = at(1), m = at(.5), w = side.clone().multiplyScalar(.17), t = [top, m.clone().add(w), b, top, b, m.clone().sub(w)].flatMap(v => [v.x, v.y, v.z]), f = new THREE.BufferGeometry(); f.setAttribute("position", new THREE.Float32BufferAttribute([...t, ...[top, b, m.clone().add(w), top, m.clone().sub(w), b].flatMap(v => [v.x, v.y, v.z])], 3)); far.push({ g: f, slot: 1 });
    }
    for (let i = 0; i < 4; i++) out.push({ g: ball(.05, 6, 5), c: "#6b4a2a", at: [.34 + Math.cos(i * 1.6) * .07, 2.17, Math.sin(i * 1.6) * .07] });
    const light = model([...far, { g: tube([trunk[0], trunk[4], trunk[8]], 5), c: "#8f7657" }]);
    return { near: [model(out)], far: light };
  }
  /** Every species: { near: [wood, leaves], mid: [wood, leaves], far, shadow, tone(hue) }. */
  const TREES = {
    oak: { ...broadleaf(11, [[0, 1.2, 0, .46], [.38, 1.02, .1, .36], [-.33, 1.05, .2, .37], [-.08, 1, -.38, .36], [.12, 1.47, -.05, .33]]), tone: h => `hsl(${88 + h * 24},${38 + h * 10}%,${36 + (h * 57 % 1) * 10}%)` },
    elm: { ...broadleaf(23, [[0, 1.05, 0, .36], [.17, 1.36, .08, .36], [-.18, 1.32, -.08, .34], [.02, 1.7, 0, .32], [0, 1.98, .02, .2]], { fork: .6 }), tone: h => `hsl(${76 + h * 26},${42 + h * 10}%,${38 + (h * 57 % 1) * 10}%)` },
    birch: { ...broadleaf(37, [[.04, 1.1, .05, .28], [-.12, 1.42, .02, .3], [.13, 1.62, -.06, .27], [0, 1.92, 0, .22]], { bark: "#d9d5ca", trunk: .055, fork: .7, big: .54, cards: 84 }), tone: h => `hsl(${70 + h * 18},${46 + h * 8}%,${46 + (h * 57 % 1) * 8}%)` },
    cherry: { ...broadleaf(41, [[0, 1.1, 0, .4], [.4, .98, .06, .33], [-.36, 1, .14, .34], [.02, .98, -.38, .32], [-.05, 1.34, .02, .3]], { bark: "#4a3430" }), tone: h => `hsl(${338 + h * 14},${58 + h * 18}%,${78 + (h * 57 % 1) * 8}%)` },
    maple: { ...broadleaf(53, [[0, 1.18, 0, .42], [.32, 1.05, .14, .34], [-.3, 1.1, -.12, .35], [.04, 1.5, 0, .32]]), tone: h => `hsl(${16 + h * 24},${62 + h * 12}%,${46 + (h * 57 % 1) * 8}%)` },
    pine: { ...pine(61), tone: h => `hsl(${122 + h * 26},${30 + h * 10}%,${33 + h * 8}%)` },
    palm: { ...palm(73), tone: h => `hsl(${92 + h * 18},${44 + h * 8}%,${34 + h * 8}%)` }
  };
  const bush = { near: crown([[0, .2, 0, .3, .8], [.2, .16, .08, .22, .8], [-.18, .17, -.05, .23, .8]], 46, seeded(5), .5), far: model([{ g: blob(.32, 1, seeded(6), .7), c: "#dcdcd6", at: [0, .17, 0], slot: 1, shade: lit(0, .4), soft: 70 }]) };
  // One piece of a trimmed hedge. A long one is made of several, because a stretched leaf is a thorn
  const hedge = (() => {
    const L = 1.6, H = .64, D = .42, rnd = seeded(83), to = deck(), dark = (x, y) => .3 + y / METRE * .3;
    const faces = [[V(0, 1, 0), 15, () => V((rnd() - .5) * L, H, (rnd() - .5) * D)], ...[-1, 1].map(s => [V(0, 0, s), 15, () => V((rnd() - .5) * L, .08 + rnd() * (H - .06), s * D / 2)]), ...[-1, 1].map(s => [V(s, 0, 0), 4, () => V(s * L * .485, .1 + rnd() * (H - .08), (rnd() - .5) * D * .8)])];
    for (const [face, n, spot] of faces) for (let i = 0; i < n; i++) {
      const at = spot(), look = face.clone().add(V(rnd() - .5, rnd() - .3, rnd() - .5).multiplyScalar(.7)).normalize();
      card(to, at.clone().multiplyScalar(METRE), look, rnd() * 6.28, (.15 + rnd() * .05) * METRE, face.clone().add(V(0, .5, 0)).normalize(), .5 + .5 * at.y / H + (rnd() - .5) * .14, (rnd() - .5) * .12);
    }
    const core = (w, h, d, shade, c = "#fff") => model([{ g: box(w, h, d), c, at: [0, h / 2, 0], slot: 1, shade: (x, y) => shade(x, y * METRE) }], METRE);
    return { long: L * METRE, near: [core(L * .99, H * .92, D * .8, dark), to.done()], far: core(L * 1.02, H * 1.06, D * 1.1, (x, y) => .55 + y / METRE * .62, "#dcdcd6") };
  })();

  /* ---------- street and roof furniture, in metres ---------- */
  const WOOD = "#8a5f3c", IRON = "#2e3438", STONE = "#cfc9bb";
  const slats = (n, w, y, z, step, tilt = 0) => Array.from({ length: n }, (_, i) => ({ g: box(w, .035, .09), c: WOOD, at: [0, y + (tilt ? i * step : 0), z + (tilt ? -i * .02 : i * step)], turn: [tilt, 0, 0] }));
  const ringOf = (n, r, f) => Array.from({ length: n }, (_, i) => f(Math.cos(i / n * 6.283) * r, Math.sin(i / n * 6.283) * r, i));
  const PROPS = {
    bench: [...slats(4, 1.7, .45, -.16, .11), ...slats(3, 1.7, .6, -.25, .13, 1.45), ...[-.7, .7].flatMap(x => [{ g: box(.05, .45, .05), c: IRON, at: [x, .22, .16] }, { g: box(.05, .9, .05), c: IRON, at: [x, .45, -.25] }, { g: box(.05, .04, .46), c: IRON, at: [x, .42, -.04] }])],
    hydrant: [{ g: tube([[0, 0, 0, .15], [0, .06, 0, .15], [0, .07, 0, .11], [0, .55, 0, .11], [0, .58, 0, .15], [0, .63, 0, .14], [0, .74, 0, .05]], 10), c: "#c52a1d", gloss: .4 }, { g: rod(.06, .38, 8).rotateZ(Math.PI / 2), c: "#c52a1d", at: [0, .42, 0] }, { g: rod(.07, .3, 8).rotateX(Math.PI / 2), c: "#d9d5ca", at: [0, .4, .02] }],
    bin: [{ g: tube([[0, .05, 0, .22], [0, .82, 0, .26], [0, .84, 0, .28], [0, .9, 0, .27]], 12), c: "#2d5344" }, { g: rod(.2, .02, 12), c: "#0e1512", at: [0, .905, 0] }, { g: rod(.28, .06, 12), c: "#223f34", at: [0, .03, 0] }],
    lamp: [{ g: tube([[0, 0, 0, .16], [0, .3, 0, .13], [0, .34, 0, .07], [0, 4.4, 0, .045]], 8), c: IRON }, { g: bar([0, 4.38, 0], [0, 4.62, .5], .06), c: IRON }, { g: bar([0, 4.62, .48], [0, 4.6, .95], .06), c: IRON }, { g: loft([[4.62, .1, .2], [4.52, .16, .3]].map(([y, a, b]) => oval(y, a, b, 0, .98, 8))), c: IRON }, { g: loft([[4.52, .13, .26], [4.48, .1, .2]].map(([y, a, b]) => oval(y, a, b, 0, .98, 8))), c: "#ffdca0", glow: 2.2 }],
    // simple versions for the distance and for shadows
    shade: [{ g: loft([[[-1.15, .62, 0], [1.15, .62, 0], [1.15, .3, .72], [-1.15, .3, .72]], [[-1.15, .59, 0], [1.15, .59, 0], [1.15, .27, .7], [-1.15, .27, .7]]]), slot: 1 }],
    stairs: [{ g: box(3.4, .06, .85), c: "#3a3230", at: [0, 0, .45] }, { g: bar([-1.2, 0, .5], [1.2, 3.2, .5], .3, .1), c: "#3a3230" }],
    pole: [{ g: rod(.06, 4.6, 4), c: IRON, at: [0, 2.3, 0] }, { g: bar([0, 4.5, 0], [0, 4.6, 1.1], .1), c: IRON }], // a lamp seen from afar
    pit: [{ g: box(1.36, .12, 1.36), c: "#8d877a", at: [0, -.02, 0] }, { g: box(1.14, .06, 1.14), c: "#4a3a2a", at: [0, .03, 0] }, ...ringOf(9, .4, (x, z, i) => ({ g: ball(.13, 6, 4), c: ["#5d8a3c", "#6f9a45", "#4d7a36"][i % 3], at: [x, .08, z], size: [1, .7, 1] }))],
    planter: [{ g: box(1.5, .5, .55), c: STONE, at: [0, .25, 0] }, { g: box(1.36, .04, .42), c: "#4a3a2a", at: [0, .5, 0] }, ...Array.from({ length: 11 }, (_, i) => ({ g: ball(.12, 6, 4), c: i % 3 ? "#5b8a3a" : ["#e3574b", "#f3c63f", "#e884b0"][i % 9 / 3 | 0], at: [-.6 + i * .12, .57 + i % 2 * .04, (i % 3 - 1) * .11] }))],
    table: [{ g: rod(.34, .03, 14), c: "#efe9dc", at: [0, .74, 0] }, { g: rod(.03, 2.1, 6), c: "#d9d3c4", at: [0, 1.05, 0] }, { g: new THREE.ConeGeometry(1, .36, 8), slot: 1, at: [0, 2.18, 0], soft: 1 }, ...[-1, 1].flatMap(s => [{ g: box(.36, .04, .36), c: "#33424a", at: [s * .62, .45, 0] }, { g: box(.04, .42, .36), c: "#33424a", at: [s * .8, .66, 0] }, { g: box(.3, .43, .3), c: "#222c31", at: [s * .62, .22, 0], size: [.9, 1, .9] }])],
    stop: [...[-1.5, 1.5].flatMap(x => [-.55, .5].map(z => ({ g: box(.06, 2.4, .06), c: IRON, at: [x, 1.2, z] }))), { g: box(3.3, .08, 1.35), c: "#2f6f8f", at: [0, 2.44, 0] }, { g: box(2.96, 1.7, .03), c: "#9fc3cf", gloss: 1, at: [0, 1.25, -.55] }, { g: box(2.2, .06, .36), c: WOOD, at: [0, .48, -.3] }, { g: box(.06, 1.5, .9), c: "#f3e7c4", glow: .5, at: [1.52, 1.25, 0] }],
    signal: [{ g: tube([[0, 0, 0, .09], [0, 3.6, 0, .06]], 6), c: IRON }, { g: bar([0, 3.45, 0], [0, 3.7, 2], .07), c: IRON }, { g: box(.32, .9, .26), c: "#1a1c1e", at: [0, 3.35, 2] }, ...["#ff3b2a", "#ffb52a", "#35e06c"].map((c, i) => ({ g: ball(.1, 8, 6), c, glow: i === 2 ? 1.6 : .15, at: [0, 3.63 - i * .28, 2.12] })), { g: box(.28, .55, .2), c: "#1a1c1e", at: [0, 2.3, .12] }],
    flowers: Array.from({ length: 26 }, (_, i) => { const a = i * 2.4, r = Math.sqrt(i / 26) * .8; return { g: ball(.09 + i % 3 * .015, 6, 4), c: i % 2 ? "#5b8a3a" : "#fff", slot: i % 2 ? 0 : 1, at: [Math.cos(a) * r, .1 + i % 4 * .03, Math.sin(a) * r] }; }),
    fountain: [{ g: tube([[0, 0, 0, 1.7], [0, .42, 0, 1.7], [0, .44, 0, 1.78], [0, .52, 0, 1.76]], 20), c: STONE }, { g: rod(1.5, .02, 20), c: "#4aa3b8", gloss: 1, at: [0, .53, 0] }, { g: tube([[0, .5, 0, .3], [0, 1.1, 0, .16], [0, 1.2, 0, .7], [0, 1.3, 0, .74]], 14), c: STONE }, { g: rod(.6, .02, 14), c: "#7cc4d2", gloss: 1, at: [0, 1.31, 0] }, { g: tube([[0, 1.3, 0, .12], [0, 1.9, 0, .05], [0, 2.1, 0, .2]], 8), c: "#dff3f6", gloss: 1 }],
    // roofs
    tank: [...[[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, z]) => [{ g: bar([x * .75, 0, z * .75], [x * .62, 1.5, z * .62], .09), c: "#4c4f50" }]), { g: rod(1.05, .1, 12), c: "#4c4f50", at: [0, 1.5, 0] }, { g: tube([[0, 1.55, 0, .98], [0, 3.2, 0, .92]], 14), c: "#94704c", soft: 10 }, ...[1.85, 2.4, 2.95].map(y => ({ g: rod(1, .05, 14), c: "#3f3a34", at: [0, y, 0] })), { g: new THREE.ConeGeometry(1.1, .75, 14), c: "#5b5a57", at: [0, 3.56, 0], soft: 10 }],
    cooler: [{ g: box(1.6, .95, 1.2), c: "#c6c8c6", at: [0, .55, 0] }, { g: rod(.42, .06, 14), c: "#2a2e30", at: [-.35, 1.05, 0] }, { g: rod(.42, .05, 14), c: "#2a2e30", at: [.42, 1.05, 0], size: [.6, 1, .6] }, ...Array.from({ length: 6 }, (_, i) => ({ g: box(1.4, .03, .02), c: "#8b8f90", at: [0, .28 + i * .11, .61] })), { g: box(.18, .18, 1.6), c: "#aeb1b0", at: [.95, .2, .3] }],
    hut: [{ g: box(1.7, 1.9, 1.9), c: "#d4cdbd", at: [0, .95, 0] }, { g: box(1.86, .1, 2.06), c: "#8f897c", at: [0, 1.94, 0] }, { g: box(.72, 1.5, .05), c: "#5b3d2c", at: [.2, .75, .96] }, { g: box(.4, .3, .4), c: "#a6a9a8", at: [-.4, 2.1, -.3] }],
    solar: Array.from({ length: 3 }, (_, i) => [{ g: box(2.3, .05, .78), c: "#142a52", gloss: 1, at: [0, .38, -.95 + i * .95], turn: [.5, 0, 0] }, { g: box(2.36, .035, .84), c: "#b9bdc0", at: [0, .365, -.95 + i * .95], turn: [.5, 0, 0] }, { g: box(.05, .5, .05), c: "#777b7e", at: [-.9, .25, -1.2 + i * .95] }, { g: box(.05, .5, .05), c: "#777b7e", at: [.9, .25, -1.2 + i * .95] }]).flat(),
    skylight: [{ g: loft([[0, .8, 1.2], [.3, .8, 1.2], [.75, .04, 1.05]].map(([y, a, b]) => [[-a, y, -b], [a, y, -b], [a, y, b], [-a, y, b]])), c: "#7fb0c2", gloss: 1, glow: .35 }, ...[-.8, -.27, .27, .8].map(z => ({ g: box(1.66, .34, .05), c: "#e8e6df", at: [0, .16, z] }))],
    vents: [[-.5, 0, .7], [.1, .3, .95], [.5, -.2, .55]].flatMap(([x, z, h]) => [{ g: rod(.12, h, 8), c: "#b9bcbb", at: [x, h / 2, z] }, { g: new THREE.ConeGeometry(.2, .16, 8), c: "#8e9291", at: [x, h + .1, z] }]),
    garden: [{ g: box(2.6, .3, 1.5), c: "#8b6a48", at: [0, .15, 0] }, { g: box(2.44, .06, 1.34), c: "#5f8f3d", at: [0, .3, 0] }, ...Array.from({ length: 9 }, (_, i) => ({ g: blob(.24 + i % 3 * .07, 1, seeded(i + 9)), c: ["#4f7f36", "#6d9a43", "#3f6f3a"][i % 3], at: [-1.05 + i * .26, .46, (i % 3 - 1) * .4], soft: 70 }))],
    helipad: [{ g: rod(2.3, .16, 28), c: "#565c60", at: [0, .16, 0] }, { g: new THREE.TorusGeometry(1.85, .07, 4, 32).rotateX(Math.PI / 2), c: "#f2d14a", at: [0, .24, 0] }, { g: box(.3, .03, 1.7), c: "#fff", at: [-.52, .25, 0] }, { g: box(.3, .03, 1.7), c: "#fff", at: [.52, .25, 0] }, { g: box(1, .03, .3), c: "#fff", at: [0, .25, 0] }, ...ringOf(8, 2.2, (x, z) => ({ g: ball(.08, 6, 4), c: "#ff4a3a", glow: 1.4, at: [x, .3, z] }))],
    // fronts
    balcony: [{ g: box(2.1, .12, .95), c: "#d9d4c8", at: [0, 0, .47] }, { g: box(2.1, .06, .05), c: IRON, at: [0, 1, .92] }, ...[-1.02, 1.02].map(x => ({ g: box(.05, .06, .92), c: IRON, at: [x, 1, .46] })), ...Array.from({ length: 11 }, (_, i) => ({ g: box(.03, .95, .03), c: IRON, at: [-1.02 + i * .204, .52, .92] })), ...[-1.02, 1.02].flatMap(x => [.2, .45, .7].map(z => ({ g: box(.03, .95, .03), c: IRON, at: [x, .52, z] }))), { g: box(.8, .25, .22), c: "#a5532f", at: [-.45, .2, .76] }, ...[0, 1, 2].map(i => ({ g: blob(.17, 0, seeded(i + 30)), c: i % 2 ? "#5b8a3a" : "#e3574b", at: [-.7 + i * .25, .42, .76] }))],
    ledge: [{ g: box(2.1, .12, .95), c: "#d9d4c8", at: [0, 0, .47] }, { g: box(2.1, 1, .04), c: "#4a5055", at: [0, .5, .92] }], // a balcony seen from afar
    escape: [{ g: box(3.4, .06, .85), c: "#3a3230", at: [0, 0, .45] }, { g: box(3.4, .05, .04), c: "#3a3230", at: [0, .95, .87] }, { g: box(3.4, .04, .03), c: "#3a3230", at: [0, .5, .87] }, ...Array.from({ length: 8 }, (_, i) => ({ g: box(.035, .95, .035), c: "#3a3230", at: [-1.68 + i * .48, .48, .87] })), ...[.25, .7].map(z => ({ g: bar([-1.35, 0, z], [1.1, 3.25, z], .06, .05), c: "#3a3230" })), ...Array.from({ length: 11 }, (_, i) => ({ g: box(.22, .03, .46), c: "#4a403c", at: [-1.25 + i * .22, .18 + i * .292, .475] }))],
    awning: [...Array.from({ length: 10 }, (_, i) => ({ g: loft([[[-.115, .62, 0], [.115, .62, 0], [.115, .3, .72], [-.115, .3, .72]], [[-.115, .59, 0], [.115, .59, 0], [.115, .27, .7], [-.115, .27, .7]]]), c: i % 2 ? "#f6f1e4" : "#fff", slot: i % 2 ? 0 : 1, at: [-1.035 + i * .23, 0, 0] })), ...Array.from({ length: 10 }, (_, i) => ({ g: box(.23, .13, .02), c: i % 2 ? "#f6f1e4" : "#fff", slot: i % 2 ? 0 : 1, at: [-1.035 + i * .23, .235, .71] })), ...[-1.1, 1.1].map(x => ({ g: bar([x, 0, 0], [x, .3, .68], .03), c: IRON }))],
    entrance: [{ g: box(1.9, .12, .7), c: "#b8b2a4", at: [0, .06, .35] }, { g: box(1.6, .12, .4), c: "#c8c2b4", at: [0, .18, .2] }, { g: box(1.5, 2.3, .12), c: "#e7e1d3", at: [0, 1.4, .02] }, ...[-.29, .29].flatMap(x => [{ g: box(.54, 1.95, .05), c: "#3b2a20", at: [x, 1.24, .09] }, { g: box(.34, 1.2, .03), c: "#bfd4da", gloss: 1, glow: .35, at: [x, 1.42, .115] }]), { g: box(2.1, .14, 1), slot: 1, at: [0, 2.68, .5] }, { g: box(2.14, .05, 1.04), c: "#f2eee3", at: [0, 2.77, .5] }],
    dormer: [{ g: box(.9, .8, .9), c: "#efe8d9", at: [0, .4, 0] }, { g: box(.55, .5, .04), c: "#2a3a44", gloss: 1, glow: .5, at: [0, .42, .46] }, { g: loft([[[-.58, .78, -.5], [.58, .78, -.5], [0, 1.2, -.5]], [[-.58, .78, .56], [.58, .78, .56], [0, 1.2, .56]]]), slot: 1 }],
    chimney: [{ g: box(.5, 1.1, .5), c: "#9a4e38", at: [0, .35, 0] }, { g: box(.6, .1, .6), c: "#cfc9bb", at: [0, .92, 0] }, { g: rod(.13, .28, 8), c: "#b5653f", at: [0, 1.1, 0] }],
    stack: [{ g: tube([[0, 0, 0, 1], [0, .9, 0, .82], [0, 1, 0, .8]], 16), c: "#a5533c" }, ...[.72, .84].map(y => ({ g: rod(.87, .05, 16), c: "#f0ebdf", at: [0, y, 0] }))]
  };
  const props = Object.fromEntries(Object.entries(PROPS).map(([k, v]) => [k, model(v, k === "stack" ? 1 : METRE)]));

  /* ---------- edges that go around a building ---------- */
  const CREAM = "#e2dccd";
  const EDGES = {
    parapet: model([{ g: around([[0, -.02], [0, .13], [.018, .13], [.018, .16], [-.075, .16], [-.075, .13], [-.06, .13], [-.06, 0]]), slot: 1, soft: 5 }]),
    cornice: model([{ g: around([[0, -.17], [.03, -.17], [.03, -.12], [.055, -.1], [.055, -.05], [.12, -.01], [.12, .04], [.02, .045], [.02, .15], [-.055, .15], [-.055, 0]]), c: CREAM, soft: 5 }]),
    slab: model([{ g: around([[0, -.05], [.09, -.05], [.09, .03], [-.05, .03], [-.05, 0]]), c: "#f1eee6", soft: 5 }]),
    step: model([{ g: around([[0, -.03], [.025, -.03], [.025, .03], [-.05, .03], [-.05, 0]]), c: CREAM, soft: 5 }]),
    plinth: model([{ g: around([[.03, 0], [.03, .09], [0, .1]]), c: "#a39d90", soft: 5 }]),
    fascia: model([{ g: around([[0, .48], [.035, .48], [.035, .6], [.05, .6], [.05, .625], [0, .63]]), slot: 1, soft: 5 }])
  };

  return { METRE, uTime, uLight, uSun, uSunCol, SKIN, HAIR, LEGS, model, loft, oval, tube, box, ball, rod, bar, around, material, shadowMaterial, leafMaterial, leafShade, leafDepth, uClear, uSee, uSoft, CARS, car, COUPE, wheel, PLANE, person, TREES, bush, hedge, props, EDGES, seeded };
})();
