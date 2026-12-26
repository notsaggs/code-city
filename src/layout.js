// From a list of files to a map: folders are districts, files are plots. No drawing here, so it can be tested with Node.
if (typeof require !== "undefined" && typeof languageOf === "undefined") globalThis.languageOf = require("./files.js").languageOf;

const Layout = (() => {
  // Same name, same city: every random choice comes from the project's name
  function random(seed) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
    return () => { h = Math.imul(h ^ h >>> 15, 2246822507) ^ Math.imul(h ^ h >>> 13, 3266489909); return (h >>> 0) / 4294967296; };
  }

  const heightOf = bytes => Math.min(46, .9 + Math.pow(bytes / 1024, .56) * 1.75);

  function toTree(files, name) {
    const root = { name, path: "", kids: new Map() };
    files.forEach((f, i) => {
      const parts = f.path.split("/");
      let node = root;
      parts.slice(0, -1).forEach((p, d) => {
        if (!node.kids.has(p + "/")) node.kids.set(p + "/", { name: p, path: parts.slice(0, d + 1).join("/"), kids: new Map() });
        node = node.kids.get(p + "/");
      });
      node.kids.set(parts[parts.length - 1], { name: parts[parts.length - 1], path: f.path, file: i, area: 2.4 + Math.pow(f.size, .36) });
    });
    const measure = n => {
      if (n.file !== undefined) return n.area;
      n.list = [...n.kids.values()];
      const sum = n.list.reduce((a, k) => a + measure(k), 0);
      return n.area = sum * (n.list.length > 1 ? 1.1 : 1);
    };
    measure(root);
    return root;
  }

  // Squarified treemap (Bruls, Huizing, van Wijk): keeps every cell close to a square
  function squarify(nodes, r) {
    const out = [], items = nodes.slice().sort((a, b) => b.area - a.area);
    let { x, z, w, d } = r, i = 0;
    const k = w * d / items.reduce((s, n) => s + n.area, 0);
    while (i < items.length) {
      const side = Math.min(w, d), row = [];
      let sum = 0, best = Infinity;
      while (i < items.length) {
        const a = items[i].area * k, s = sum + a, all = [...row.map(q => q.a), a];
        const worst = Math.max(side * side * Math.max(...all) / (s * s), s * s / (side * side * Math.min(...all)));
        if (worst > best) break;
        best = worst; sum = s; row.push({ node: items[i++], a });
      }
      const thick = sum / side;
      let o = 0;
      for (const { node, a } of row) {
        const len = a / thick;
        out.push(w >= d ? { node, x, z: z + o, w: thick, d: len } : { node, x: x + o, z, w: len, d: thick });
        o += len;
      }
      if (w >= d) { x += thick; w -= thick; } else { z += thick; d -= thick; }
    }
    return out;
  }

  /** files: [{ path, size }]. Returns { side, blocks, lots, plots } in world units, centered on 0. */
  function plan(files, name) {
    let root = toTree(files, name);
    const side = Math.min(170, Math.max(46, Math.sqrt(root.area) * 1.02)), blocks = [], lots = [], plots = [];
    const place = (node, r, depth, parent) => {
      while (node.list.length === 1 && node.list[0].list) node = node.list[0];
      for (const c of squarify(node.list, r)) {
        if (c.node.list) {
          const gap = Math.min([1.7, 1.35, .85][depth] || .4, Math.min(c.w, c.d) * .085);
          const lot = { x: c.x + gap, z: c.z + gap, w: c.w - 2 * gap, d: c.d - 2 * gap, depth, gap, parent, path: c.node.path };
          if (depth < 3) blocks.push({ x: c.x, z: c.z, w: c.w, d: c.d, depth, gap });
          lots.push(lot);
          const m = Math.min(.5, Math.min(lot.w, lot.d) * .05);
          place(c.node, { x: lot.x + m, z: lot.z + m, w: lot.w - 2 * m, d: lot.d - 2 * m }, depth + 1, lots.length - 1);
        } else {
          const gap = Math.min(.45, Math.min(c.w, c.d) * .13), language = languageOf(c.node.name), park = language[0] === "Docs";
          let w = c.w - 2 * gap, d = c.d - 2 * gap;
          const yard = { w, d }; // what the plot has around the building
          if (!park) { w = Math.min(w, d * 1.9); d = Math.min(d, w * 1.9); }
          plots.push({ file: c.node.file, lot: parent, yard, x: c.x + c.w / 2, z: c.z + c.d / 2, w, d, y: depth * .06, language, park, h: park ? .14 : heightOf(files[c.node.file].size) });
        }
      }
    };
    if (root.list.length) place(root, { x: -side / 2, z: -side / 2, w: side, d: side }, 0, -1);
    return { side, blocks, lots, plots };
  }

  /* The look of a building: 0 brick, 1 strips of glass, 2 tall piers, 3 plaster homes, 4 all glass, 5 concrete grid */
  const GROUND = .66, FLOOR = .62;
  /**
   * The pieces of one building. x, z, w, d are shares of the plot; the bottom and the height are a share of the
   * building (from, tall) plus fixed units (up, high). Things on a front have the way they look (turn) and `along`,
   * their distance to the middle of it. Things that need a floor to hang from have `needs`, the height it takes.
   */
  function pieces(plot, rnd) {
    const { h, w, d, language } = plot, small = Math.min(w, d), out = [], r = rnd(), seed = rnd() * .98, chance = p => rnd() < p, pick = list => list[Math.floor(rnd() * list.length)];
    const add = (shape, more) => { out.push({ shape, x: 0, z: 0, w: 1, d: 1, from: 0, tall: 0, up: 0, high: 0, turn: 0, size: 1, ...more }); };
    const factory = language[0] === "Config" && h > 1.4, house = !factory && h < 2.6;
    const style = factory ? pick([0, 0, 5]) : house ? pick([3, 3, 0]) : h < 7 ? pick([0, 0, 3, 3, 5, 2]) : h < 15 ? pick([0, 1, 2, 3, 4, 5]) : pick([4, 4, 1, 2, 5]);
    const top = [["cornice"], ["parapet"], ["step", "parapet"], ["cornice", "parapet"], ["slab"], ["parapet"]][style], crown = pick(top);
    const mass = (w, d, from, tall, more) => { const o = { w, d, from, tall, style: style + seed, ...more }; add("wall", o); add(from + tall > .985 ? crown : "step", { ...o, from: from + tall, tall: 0 }); };
    const roof = (w_, d_, from, more = {}, most = 7) => { // machines and gardens up there
      const nx = Math.max(1, Math.floor(w * w_ * .84 / .72)), nz = Math.max(1, Math.floor(d * d_ * .84 / .72));
      if (Math.min(w * w_, d * d_) < .55) return;
      let n = 0;
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (n < most && chance(nx * nz < 4 ? .8 : .42)) {
        n++;
        const kind = pick(h > 4 ? ["cooler", "cooler", "tank", "hut", "vents", "skylight", "solar", "garden"] : ["cooler", "vents", "vents", "skylight", "solar"]);
        add(kind, { x: (more.x || 0) + ((i + .5) / nx - .5) * .84 * w_, z: (more.z || 0) + ((j + .5) / nz - .5) * .84 * d_, from, turn: Math.floor(rnd() * 4), size: Math.min(1, .55 + small * .3) });
      }
    };
    const face = turn => turn % 2 ? d : w, first = Math.floor(rnd() * 4);
    const street = tall => { // what you meet when you walk past
      add("plinth"); add("fascia", { needs: 1 });
      add("entrance", { turn: first, along: 0, needs: .7 });
      for (let t = 0; t < 4; t++) {
        const long = face(t), bays = Math.max(1, Math.round(long / 1.5)), bay = long / bays;
        for (let i = 0; i < bays; i++) { const along = (i + .5) * bay - long / 2; if (chance(.4) && (t !== first || Math.abs(along) > .45)) add("awning", { turn: t, along, up: .33, needs: .7, size: Math.min(1.35, bay / .5) }); }
        const floors = Math.min(11, Math.floor((h * tall - GROUND - .3) / FLOOR));
        if (style === 3 && t % 2 === first % 2) { const n = Math.max(1, Math.round(long / .56)); for (let c = 0; c < n; c++) if (c % 2 === (n > 2 ? 0 : 1 % n)) for (let f = 0; f < floors; f++) add("balcony", { turn: t, along: (c + .5) * long / n - long / 2, up: GROUND + f * FLOOR + .015, needs: GROUND + (f + 1) * FLOOR }); }
        if (style === 0 && t === (first + 1) % 4 && long > .9 && floors > 1) for (let f = 0; f < floors - 1; f++) add("escape", { turn: t, along: 0, up: GROUND + f * FLOOR, needs: GROUND + (f + 1.5) * FLOOR });
      }
    };
    if (language[0] === "Data") { // silos
      const k = small / w, q = small / d;
      add("round", { w: k, d: q, tall: 1, style: seed }); add("lid", { w: k * 1.02, d: q * 1.02, from: 1, high: small * .2 });
      if (h > 8) add("mast", { w: .05 / w, d: .05 / d, from: 1, up: small * .2, high: 1.4 });
      return out;
    }
    if (factory) {
      mass(1, 1, 0, 1); street(1); roof(.6, .6, 1, { x: -.14, z: -.14 }, 3);
      add("stack", { x: .27, z: .27, from: 1, high: .9 + h * .25, size: small * .1 });
      return out;
    }
    if (house) {
      add("wall", { tall: 1, style: style + seed, home: true }); add("plinth");
      add("entrance", { turn: first, along: 0, size: .86 });
      if (small > .5 && r < .8) {
        add(w >= d ? "roofX" : "roofZ", { w: 1 + .16 / w, d: 1 + .16 / d, from: 1, high: small * .42 });
        add("chimney", { x: w >= d ? .28 : .16, z: w >= d ? .16 : .28, from: 1, up: small * .2, size: .8 });
        if (Math.max(w, d) > 1.3) add("dormer", { turn: w >= d ? pick([0, 2]) : pick([1, 3]), along: 0, from: 1, up: small * .06, back: small * .22, size: .85 });
      } else { add(crown, { from: 1 }); roof(1, 1, 1, {}, 2); }
      return out;
    }
    if (h > 7 && small > 1.1 && r > .86) { // round tower on a base
      const k = small / w, q = small / d;
      mass(1, 1, 0, .16); street(.16);
      add("tower", { w: k * .9, d: q * .9, from: .16, tall: .84, style: 4 + seed }); add("disc", { w: k * .98, d: q * .98, from: 1, high: .1 }); add("tower", { w: k * .5, d: q * .5, from: 1, tall: .05, high: .3, style: 4 + seed });
      if (small > 1.8) add("helipad", { from: 1.05, up: .3, size: Math.min(1, small * .5 / .9) });
      return out;
    }
    if (h < 9 || small < 1) { mass(1, 1, 0, 1); street(1); roof(1, 1, 1); }
    else if (r < .3) { mass(1, 1, 0, .62); mass(.78, .78, .62, .26); mass(.52, .52, .88, .12); street(.62); }
    else if (r < .5) { mass(1, 1, 0, 1); street(1); if (small > 1.7 && chance(.4)) add("helipad", { from: 1, up: .05 }); else roof(1, 1, 1, {}, 9); }
    else if (r < .7) { mass(1, 1, 0, .22); mass(.52, .92, .22, .78, { x: -.2 }); mass(.36, .8, .22, .5, { x: .27 }); street(.22); roof(.36, .8, .72, { x: .27 }, 3); }
    else { [1, .88, .76, .62].forEach((s, i) => mass(s, s, [0, .4, .68, .87][i], [.4, .28, .19, .13][i])); street(.4); roof(.62, .62, 1, {}, 3); }
    if (h > 15) { const x = r >= .5 && r < .7 ? -.2 : 0; add("mast", { w: .1 / w, d: .1 / d, from: 1, tall: .1, x, high: 1 }); add("beacon", { w: .3 / w, d: .3 / d, from: 1.1, x, up: 1, high: .3 }); }
    return out;
  }

  /** Size of a file at a point of the timeline, as a share of today's size. steps: [slice, percent, ...] */
  function growth(steps, t) {
    if (t < steps[0]) return 0;
    let i = 0;
    while (i + 2 < steps.length && steps[i + 2] <= t) i += 2;
    const a = steps[i + 1] / 100, grow = Math.min(1, (t - steps[0]) / 1.6), pop = 1 - (1 - grow) ** 3;
    if (i + 2 >= steps.length) return a * pop;
    return (a + (steps[i + 3] / 100 - a) * (t - steps[i]) / (steps[i + 2] - steps[i])) * pop;
  }

  return { plan, pieces, growth, heightOf, random };
})();

if (typeof module !== "undefined") module.exports = Layout;
