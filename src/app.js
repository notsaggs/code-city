{
const $ = id => document.getElementById(id);
const el = (tag, text) => { const e = document.createElement(tag); if (text != null) e.textContent = text; return e; };
const still = matchMedia("(prefers-reduced-motion:reduce)").matches, { camera, canvas } = City;
const count = n => n.toLocaleString("en-US"), some = (n, word) => `${count(n)} ${word}${n === 1 ? "" : "s"}`;
const weight = b => b < 1024 ? b + " bytes" : b < 1048576 ? (b / 1024).toLocaleString("en-US", { maximumFractionDigits: 1 }) + " KB" : (b / 1048576).toLocaleString("en-US", { maximumFractionDigits: 1 }) + " MB";
const baseName = p => p.split("/").pop();

/* ---------- projects ---------- */
const projects = ["linux", "projects", "wordpress"].flatMap(id => JSON.parse($(id).textContent) || []); // cli.js leaves only the second one
const keyOf = p => p.person || p.repo || ""; // what it is called on GitHub
let project = null, current = null, playing = false, time = 160, trip = null, dayGoes = false;

// Projects without a history grow from the center outwards
function invent(files) {
  const order = files.map((f, i) => [f.path.split("/").length + (i * 7919 % 100) / 60, i]).sort((a, b) => a[0] - b[0]);
  order.forEach(([, i], n) => { files[i].steps = [Math.round(n / files.length * 150), 100]; });
  files.steps = 160;
  return files;
}
function open(p, intro) {
  const has = !!p.end, exact = has && !p.near, day = 86400, days = has ? Math.max(1, (p.end - p.start) / day) : 1;
  // Linux has too many files for one city: there every building is a folder, and its parts have the colors that languages have in the others
  const thing = p.areas ? "folder" : "file", areaOf = path => p.areas.find(a => a[2].split(" ").some(d => path === d || path.startsWith(d + "/"))) || ["Other", "#c9c2b4"];
  let files = p.files.map(([path, size, born, last, changes, steps]) => ({ path, size: p.scale ? Math.max(200, Math.round(size / p.scale)) : size, real: size, born, last, changes, steps, ...(p.areas ? { language: areaOf(path).slice(0, 2) } : {}) }));
  if (has) files.steps = p.steps; else files = invent(files);
  const year = has ? new Date(p.start * 1000).getUTCFullYear() : 0, all = p.inside ? `${some(p.inside, "file")} in ${some(files.length, "folder")}` : p.total ? `${count(files.length)} of ${some(p.total, "file")}` : some(files.length, "file"); // the largest ones, when they don't all fit
  project = {
    ...p, files, has, exact, days, year, all, thing,
    dateAt: t => has ? new Date((p.start + (p.end - p.start) * Math.max(0, t) / p.steps) * 1000).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) : "",
    line: p.person ? `${all} in ${p.repos === 1 ? "one repository" : p.repos + " repositories"} since ${year}`
      : has ? `${p.inside ? some(p.inside, "file") : all} and ${some(p.commits, "commit")} ${p.people ? `by ${some(p.people, "contributor")} ` : ""}since ${year}`
      : `${all}, ${weight(files.reduce((a, f) => a + f.size, 0))}`,
    key: keyOf(p)
  };
  endRide(); closePanel(); current = p;
  City.load(files, p.name, days);
  City.select(-1); $("card").hidden = true;
  // very large files share the greatest height: then the one people have worked on the most
  const top = Math.max(...City.buildings.map(b => b.park ? 0 : b.h)), tops = City.buildings.filter(b => !b.park && b.h === top), tower = City.buildings.indexOf(tops.sort((a, b) => (b.changes || 0) - (a.changes || 0) || b.size - a.size)[0]);
  $("landmark").hidden = tower < 0;
  if (tower >= 0) { $("landmark").textContent = `${tops.length > 1 ? "One of the tallest" : "Tallest building"}: ${baseName(City.buildings[tower].path)}`; $("landmark").onclick = () => { if (City.buildings[tower].k < 1) { setPlaying(false); seek(files.steps); } goTo(tower); }; }
  nameTown();
  $("history").hidden = !has; $("bar").classList.toggle("short", !has); // without dates there is no history to show
  $("yours").textContent = p.mine ? "Another city" : "Build yours";
  $("time").max = files.steps;
  $("mode").querySelectorAll("option").forEach(o => { o.hidden = o.disabled = !{ language: true, born: has, edits: exact, changed: exact || has && !!p.person }[o.value]; });
  $("mode").querySelector("[value=changed]").textContent = p.person ? "Last update of each repository" : "Last change";
  $("mode").querySelector("[value=born]").textContent = p.person ? "Year of each repository" : exact ? "Year they were built" : "Year they were built, more or less";
  $("mode").value = "language";
  $("mode").hidden = document.querySelector("label[for=mode]").hidden = !has;
  recolor(); makeSigns(); measure(); goHome(true);
  if (intro && !still) { seek(0); setPlaying(true); } else seek(files.steps);
}

function nameTown() {
  Studio.title = document.title = project.key ? "Your GitHub as a city" : "Your code as a city";
  $("title").textContent = project.name;
  const people = `Population: ${project.all}${project.has ? "" : ", " + weight(project.files.reduce((a, f) => a + f.size, 0))}.`, { repos, of } = project;
  $("summary").textContent = (!project.has || project.founded === 0 ? "" : `Founded in ${project.founded ? new Date(project.founded * 1000).getUTCFullYear() : project.year}. `) + people + (project.person ? ` ${repos < of ? `${repos} of its ${count(of)} repositories` : repos === 1 ? "Its only repository" : `Its ${repos} repositories`}, one per district.` : project.commits ? ` ${some(project.commits, "commit")}${project.people ? ` by ${project.people === 1 ? "one person" : count(project.people) + " people"}` : ""}.` : "");
}

/* ---------- history ---------- */
function seek(t) {
  time = Math.min(project.files.steps, Math.max(0, t));
  City.setTime(time);
  $("time").value = time;
  const built = City.buildings.filter(b => b.k > 0).length;
  $("date").value = project.dateAt(time) || some(built, project.thing);
  $("time").setAttribute("aria-valuetext", [project.dateAt(time), some(built, project.thing)].filter(Boolean).join(", "));
}
function setPlaying(on) { playing = on; $("play").textContent = on ? "Pause" : "Play"; }
$("play").onclick = () => { if (!playing && time >= project.files.steps) seek(0); setPlaying(!playing); };
$("time").oninput = e => { setPlaying(false); seek(+e.target.value); };

/* ---------- colours ---------- */
const HEAT = ["#ffd23e", "#f0713c", "#ab4a80", "#46559c"];
const MODES = {
  language: () => b => b.language,
  changed: () => b => { const d = project.days - b.last, i = d < 92 ? 0 : d < 366 ? 1 : d < 1096 ? 2 : 3; return [["Last 3 months", "Last year", "1 to 3 years ago", "Over 3 years ago"][i], HEAT[i]]; },
  born: () => {
    const y0 = new Date(project.start * 1000).getUTCFullYear(), y1 = new Date(project.end * 1000).getUTCFullYear(), span = Math.max(1, Math.ceil((y1 - y0 + 1) / 4));
    return b => { const y = new Date((project.start + Math.max(0, b.born) / project.files.steps * (project.end - project.start)) * 1000).getUTCFullYear(), i = Math.min(3, Math.floor((y - y0) / span)), a = y0 + i * span, z = i === 3 ? y1 : Math.min(y1, a + span - 1); return [a === z ? `${a}` : `${a} to ${z}`, HEAT[3 - i]]; };
  },
  edits: () => b => { const i = b.changes > 50 ? 0 : b.changes > 10 ? 1 : b.changes > 2 ? 2 : 3; return [["Over 50 changes", "11 to 50", "3 to 10", "1 or 2"][i], HEAT[i]]; }
};
let legend = [];
function recolor() {
  const mode = $("mode").value, by = MODES[mode](), groups = new Map();
  City.buildings.forEach(b => { const [name, color] = by(b), g = groups.get(name) || { name, color, count: 0 }; g.count++; groups.set(name, g); });
  legend = [...groups.values()].sort((a, b) => mode === "language" ? b.count - a.count : HEAT.indexOf(a.color) - HEAT.indexOf(b.color));
  City.colorBy(by);
  // the bar explains the colors when they are not the usual ones
  $("key").hidden = mode === "language"; $("keyName").textContent = $("mode").selectedOptions[0].textContent;
  $("keyColors").replaceChildren(...legend.map(l => { const s = el("span"), i = el("i"); i.style.background = l.color; s.append(i, l.name); return s; }));
  let only = null;
  $("legend").replaceChildren(...legend.map(l => {
    const b = el("button"), i = el("i");
    b.type = "button"; b.setAttribute("aria-pressed", "false"); i.style.background = l.color;
    b.append(i, `${l.name === "Docs" ? "Parks (docs)" : l.name} ${count(l.count)}`);
    b.onclick = () => { only = only === l.name ? null : l.name; [...$("legend").children].forEach(x => x.setAttribute("aria-pressed", x === b && only === l.name)); City.colorBy(by, only); };
    return b;
  }));
}
$("mode").onchange = recolor;
$("keyOff").onclick = () => { $("mode").value = "language"; recolor(); $("map").focus({ preventScroll: true }); };
function setHour(h) {
  City.setHour(h);
  const m = Math.round(h * 60) % 1440;
  $("clock").value = `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "AM" : "PM"}`;
  $("hour").setAttribute("aria-valuetext", $("clock").value);
}
$("hour").oninput = e => setHour(+e.target.value);

/* ---------- the view from above ---------- */
const orbit = new THREE.OrbitControls(camera, canvas);
Object.assign(orbit, { enableDamping: true, dampingFactor: .07, maxPolarAngle: 1.5, minDistance: 9, autoRotate: !still, autoRotateSpeed: .4 });
const atGate = () => document.body.classList.contains("gate"), beside = () => innerWidth > 900; // on a wide screen the city goes beside the sign
function home() {
  const slim = innerWidth < 760, room = atGate() && beside() ? innerWidth - $("gate").offsetLeft - $("gate").offsetWidth : innerWidth;
  const f = City.frame(room / innerHeight, .72, slim ? .66 : .34, slim ? .9 : atGate() ? .92 : .84);
  orbit.maxDistance = f.position.length() * 1.7;
  return f;
}
function travel(position, target, ms = 1400) { trip = { t0: performance.now(), p0: camera.position.clone(), p1: position, q0: orbit.target.clone(), q1: target, ms: still ? 1 : ms }; }
function goHome(now) {
  const f = home();
  orbit.autoRotate = !still;
  if (now) { trip = null; camera.position.copy(f.position); orbit.target.copy(f.target); orbit.update(); } else travel(f.position, f.target, 1800);
}
function goTo(i) {
  const b = City.buildings[i], t = new THREE.Vector3(b.x, b.y + b.now * .6, b.z), far = (17 + b.now * 1.6) * (innerWidth < 760 ? 1.7 : 1), d = camera.position.clone().sub(t).setY(0).normalize();
  endRide(); choose(i); orbit.autoRotate = false;
  travel(t.clone().addScaledVector(d, far).add(new THREE.Vector3(0, far * .55, 0)), t);
}
function putAway() { choose(-1); (opener || canvas).focus({ preventScroll: true }); opener = null; }
function choose(i) { if (atGate()) return; City.select(i); if (i < 0) $("card").hidden = true; else showCard(City.buildings[i], true); }
canvas.addEventListener("keydown", e => {
  if (Ride.mode || atGate() || e.ctrlKey || e.metaKey || e.altKey) return;
  const turn = { ArrowLeft: -1, ArrowRight: 1 }[e.key], tip = { ArrowUp: -1, ArrowDown: 1 }[e.key], near = { "+": .88, "=": .88, "-": 1.14 }[e.key];
  if (!turn && !tip && !near) return;
  e.preventDefault(); orbit.autoRotate = false; trip = null;
  const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(orbit.target));
  s.theta += (turn || 0) * .12; s.phi = Math.min(orbit.maxPolarAngle, Math.max(.1, s.phi + (tip || 0) * .08)); s.radius = Math.min(orbit.maxDistance, Math.max(orbit.minDistance, s.radius * (near || 1)));
  camera.position.setFromSpherical(s).add(orbit.target);
});
function ago(b) {
  const d = Math.round(project.days - b.last), far = d > 730 ? `${Math.round(d / 365)} years` : d > 60 ? `${Math.round(d / 30)} months` : d > 1 ? `${d} days` : "";
  return far ? `Last changed ${far} before the latest commit` : "Changed in the latest commits";
}
let shownCard = null;
function showCard(b, chosen) {
  if (shownCard === b && !$("card").hidden && !chosen) return;
  shownCard = b;
  const out = [el("b", baseName(b.path)), el("small", b.path.includes("/") ? "in " + b.path.slice(0, b.path.lastIndexOf("/")) : "in the root folder")];
  const towers = City.buildings.filter(x => !x.park), rank = towers.filter(x => x.h > b.h).length + 1, same = towers.filter(x => x.h === b.h).length, folder = b.path.split("/")[0], what = b.language[0];
  out.push(el("small", `${weight(b.real)}${what === "Other" ? "" : project.areas ? ", " + what.toLowerCase() : " of " + ({ Docs: "documentation", Data: "data", Styles: "styles", Config: "settings" }[what] || what)}. ${b.park ? "Documents are parks." : towers.length < 2 ? "" : rank === 1 ? `${same > 1 ? `One of the ${same} tallest` : "The tallest"} of ${count(towers.length)} buildings.` : `Number ${count(rank)} of ${count(towers.length)} by height.`}`));
  if (project.person) { const [made, touched] = project.dates[folder].map(t => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" })); out.push(el("small", `${folder} was created in ${made} and last updated in ${touched}.`)); }
  else if (project.has) {
    out.push(el("small", project.exact ? `Built in ${project.dateAt(b.born)}, changed ${b.changes === 1 ? "once" : count(b.changes) + " times"}. ${ago(b)}.` : `Built around ${project.dateAt(b.born)}. Its size over time:`));
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), line = document.createElementNS(svg.namespaceURI, "path"), n = project.files.steps, max = Math.max(...b.steps.filter((_, i) => i % 2));
    let d = `M0 43H${Math.max(0, b.steps[0]) / n * 300}`;
    for (let i = 0; i < b.steps.length; i += 2) d += `L${(b.steps[i] / n * 300).toFixed(1)} ${(43 - b.steps[i + 1] / max * 40).toFixed(1)}`;
    line.setAttribute("d", d + `H300V44H0Z`); line.setAttribute("fill", b.language[1]);
    svg.setAttribute("viewBox", "0 0 300 44"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `Size of the ${project.thing} over time`);
    svg.append(line); out.push(svg);
  }
  if (project.key && !Ride.mode) { const a = el("a", "Read it on GitHub"), rest = b.path.split("/"); a.href = `https://github.com/${project.person ? `${project.person}/${rest.shift()}` : project.repo}/${project.areas ? "tree" : "blob"}/HEAD/${(rest.length > 1 && project.areas && rest.at(-1) === rest.at(-2) ? rest.slice(0, -1) : rest).map(encodeURIComponent).join("/")}`; a.target = "_blank"; a.rel = "noopener noreferrer"; out.push(a); }
  if (chosen) { const x = el("button", "Close"); x.type = "button"; x.onclick = putAway; out.push(x); }
  $("card").replaceChildren(...out);
  $("card").hidden = false; $("card").setAttribute("aria-label", baseName(b.path));
  const now = document.activeElement;
  if (chosen && now !== canvas && !$("card").contains(now)) { opener = now?.closest("#p-more") ? $("toMore") : now === $("landmark") ? now : canvas; $("card").focus({ preventScroll: true }); }
}
let opener = null;
let pressed = null, held = null, hover = null, freed = -1e4;
let trust = Mouse.steady(), lockedAt = 0;
document.addEventListener("pointerlockchange", () => { document.body.classList.toggle("aiming", !!document.pointerLockElement); if (document.pointerLockElement) { trust = Mouse.steady(); lockedAt = performance.now(); } else { freed = performance.now(); Ride.rest(); } });
// The movement as it comes from the mouse, where the browser can give it. The usual one goes through the cursor, and that is where false jumps come from.
function holdMouse() {
  if (!canvas.requestPointerLock) return;
  const plainly = () => { try { canvas.requestPointerLock()?.catch?.(() => {}); } catch {} };
  try { canvas.requestPointerLock({ unadjustedMovement: true })?.catch?.(e => { if (e.name === "NotSupportedError") plainly(); }); } catch { plainly(); }
}
// How far the view turns, in the scale of Counter-Strike: .022 degrees for each count of the mouse, times this
let sensitivity = 3;
try { sensitivity = Math.min(12, Math.max(.2, +localStorage.getItem("city-sensitivity") || 3)); } catch {}
addEventListener("keydown", e => {
  if (!onFoot() || !/^Bracket(Left|Right)$/.test(e.code)) return;
  sensitivity = Math.min(12, Math.max(.2, Math.round((sensitivity + (e.code === "BracketRight" ? .2 : -.2)) * 10) / 10));
  try { localStorage.setItem("city-sensitivity", sensitivity); } catch {}
  notice(`Mouse sensitivity ${sensitivity.toFixed(1)}`);
});
// Who plays shooters crouches with Ctrl, and Ctrl with W closes the page: the browser asks first
addEventListener("beforeunload", e => { if (Ride.mode === "bhop" && document.pointerLockElement) { e.preventDefault(); e.returnValue = ""; } });
const onFoot = () => Ride.mode === "walk" || Ride.mode === "bhop";
canvas.addEventListener("mousedown", e => { if (Ride.mode === "bhop" && document.pointerLockElement === canvas) Ride.attack(e.button === 2); });
addEventListener("mouseup", e => Ride.rest(e.button === 2));
addEventListener("blur", () => Ride.rest());
canvas.addEventListener("contextmenu", e => { if (Ride.mode) e.preventDefault(); });
canvas.addEventListener("wheel", () => Ride.tap(), { passive: true });
canvas.addEventListener("pointerdown", e => { pressed = [e.clientX, e.clientY]; if (Ride.mode) { Ride.look.held = true; held = pressed; if (!document.pointerLockElement) canvas.setPointerCapture(e.pointerId); return; } orbit.autoRotate = false; trip = null; closePanel(); });
canvas.addEventListener("pointerup", e => {
  Ride.look.held = false;
  // A click while walking gives the mouse to the view, where the browser allows it. Dragging always works.
  if (onFoot() && !document.pointerLockElement && e.pointerType === "mouse" && pressed && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) <= 4) holdMouse();
  if (!Ride.mode && pressed && Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) <= 6) choose(City.pick(e.clientX / innerWidth, e.clientY / innerHeight));
  pressed = null;
});
canvas.addEventListener("pointercancel", () => { Ride.look.held = false; pressed = null; });
canvas.addEventListener("pointermove", e => {
  if (Ride.mode) {
    if (document.pointerLockElement === canvas) {
      if (performance.now() - lockedAt < 40) return; // the first one can carry the way of the cursor to the middle
      for (const m of Mouse.parts(e)) { const [x, y] = trust(m.movementX, m.movementY, m.timeStamp); Ride.aim(x * sensitivity, y * sensitivity); }
    }
    else if (Ride.look.held) { Ride.turnView(e.clientX - held[0], e.clientY - held[1]); held = [e.clientX, e.clientY]; }
  }
  else if (e.pointerType === "mouse" && !e.buttons) hover = e;
});
canvas.addEventListener("wheel", () => { orbit.autoRotate = false; trip = null; }, { passive: true });

/* ---------- going in ---------- */
const mini = $("mini").getContext("2d"), map = el("canvas");
function drawMap() {
  map.width = map.height = 300;
  const g = map.getContext("2d"), s = 300 / (City.side + 22), box = r => g.fillRect((r.x + City.side / 2 + 11) * s, (r.z + City.side / 2 + 11) * s, r.w * s, r.d * s);
  g.fillStyle = "#5d9aa3"; g.fillRect(0, 0, 300, 300);
  g.fillStyle = "#8fae62"; g.beginPath(); g.roundRect(5 * s, 5 * s, 300 - 10 * s, 300 - 10 * s, 9 * s); g.fill();
  g.fillStyle = "#565b61"; City.lots.filter(l => !l.depth).forEach(l => box({ x: l.x - 1.6, z: l.z - 1.6, w: l.w + 3.2, d: l.d + 3.2 }));
  g.fillStyle = "#c2beb2"; City.lots.forEach(box);
  City.buildings.forEach(b => { if (b.k > 0) { g.fillStyle = b.language[1]; box({ x: b.x - b.w / 2, z: b.z - b.d / 2, w: b.w, d: b.d }); } });
}
function ride(which) {
  if (which !== "walk" && which !== "bhop" && document.pointerLockElement) document.exitPointerLock();
  const from = City.picked;
  if (playing) seek(project.files.steps); // nobody wants to wait in a city that is half built
  const by = document.activeElement;
  closePanel(); setPlaying(false); trip = null; orbit.enabled = false;
  City.select(-1); $("card").hidden = true;
  Ride.start(which, from);
  if (by?.closest("#go")) went = by;
  document.body.classList.add("riding");
  camera.clearViewOffset();
  $("ride").hidden = false;
  document.querySelectorAll("#rideBar [data-ride]").forEach(b => b.setAttribute("aria-pressed", b.dataset.ride === which));
  $("keys").textContent = Ride.KINDS[which].keys;
  if (which === "plane" && coarse && !told) { told = true; notice(Ride.KINDS.plane.keys); }
  $("action").textContent = Ride.KINDS[which].action;
  const hopping = which === "bhop";
  $("trick").hidden = which !== "plane" && !hopping; $("trick").textContent = hopping ? "Inspect" : "Trick";
  Sound.wake();
  $("cross").hidden = $("speed").hidden = !hopping;
  document.body.classList.toggle("hopping", hopping);
  if (hopping) {
    said = 0;
    if (coarse && !toldHop) { toldHop = true; notice("Hold Jump and swing the stick from side to side to gain speed"); }
  }
  drawMap();
  canvas.focus({ preventScroll: true });
}
let toldHop = false, said = 0;
let told = false; // on a phone the controls of the plane are explained once
let went = null; // the button that started the ride gets the focus back
function endRide() {
  if (!Ride.mode) return;
  if (document.pointerLockElement) document.exitPointerLock();
  const { x, y, z } = Ride.me;
  Ride.stop(); Sound.quiet();
  document.body.classList.remove("riding", "hopping");
  $("ride").hidden = true; $("card").hidden = true;
  nameTown();
  orbit.enabled = true; orbit.target.set(x, y, z);
  measure();
  goHome();
  (went || canvas).focus({ preventScroll: true }); went = null;
}
document.querySelectorAll("[data-ride]").forEach(b => { b.onclick = () => ride(b.dataset.ride); });
$("leave").onclick = endRide;
$("sound").setAttribute("aria-pressed", Sound.on);
$("sound").onclick = () => { $("sound").setAttribute("aria-pressed", Sound.toggle()); canvas.focus({ preventScroll: true }); };
addEventListener("keydown", e => { if (e.code === "KeyM" && Ride.mode && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) $("sound").click(); });
Ride.onHit = b => notice(`You flew into ${baseName(b.path)}. At ${weight(b.real)}, it was hard to miss.`);
Ride.onBump = (b, v) => notice(`You hopped into ${baseName(b.path)} at ${v.toLocaleString("en")} units a second.`);
let hud = 0;
function drawSpeed() {
  const { hop } = Ride, v = Math.round(Bhop.speed(hop.now)), [now, more] = $("speed").children, text = hop.now.hops ? `Jump ${hop.now.hops}, best ${Math.round(hop.best)}` : hop.best > 260 ? `Best ${Math.round(hop.best)}` : "";
  if (now.textContent !== "" + v) now.textContent = v;
  if (more.textContent !== text) more.textContent = text;
  now.className = hop.now.hops > 1 ? v > hop.top + 2 ? "up" : v < hop.top - 2 ? "down" : "" : "";
  if (v >= 1000 && said < 2) { said = 2; notice("1,000 units a second. The traffic can't keep up."); } else if (v >= 500 && said < 1) { said = 1; notice("500 units a second, twice as fast as running."); }
}
function drawHud(near) {
  if (Ride.mode === "bhop") drawSpeed();
  if (hud++ % 8 === 0) {
    const { x, z } = Ride.me, path = City.districtAt(x, z), parts = path.split("/");
    $("title").textContent = path ? parts[parts.length - 1] : Math.max(Math.abs(x), Math.abs(z)) > City.side / 2 + 9 ? "The bay" : project.name;
    $("summary").textContent = Ride.mode === "plane" && near >= 0 ? `Passing ${baseName(City.buildings[near].path)}` : path ? (parts.length > 1 ? path : `A district of ${project.name}`) : "Outside of any folder";
    if (near >= 0 && Ride.mode !== "plane") showCard(City.buildings[near]); else $("card").hidden = true; // from the air there are too many
  }
  const s = 300 / (City.side + 22), x = (Ride.me.x + City.side / 2 + 11) * s, y = (Ride.me.z + City.side / 2 + 11) * s;
  mini.drawImage(map, 0, 0);
  mini.save(); mini.translate(Math.min(290, Math.max(10, x)), Math.min(290, Math.max(10, y))); mini.rotate(-Ride.me.turn + Math.PI);
  mini.beginPath(); mini.moveTo(0, -17); mini.lineTo(12, 13); mini.lineTo(0, 6); mini.lineTo(-12, 13); mini.closePath();
  mini.fillStyle = "#e0202b"; mini.fill(); mini.lineWidth = 4; mini.strokeStyle = "#fff"; mini.stroke(); mini.restore();
}
{ // touch controls
  const pad = $("stick"), knob = pad.firstElementChild, move = e => {
    const r = pad.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y));
    Object.assign(Ride.stick, { x: x / l, y: -y / l }); knob.style.transform = `translate(${x / l * 40}px,${y / l * 40}px)`;
  }, end = () => { Object.assign(Ride.stick, { x: 0, y: 0 }); knob.style.transform = ""; };
  pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); move(e); };
  pad.onpointermove = e => { if (pad.hasPointerCapture(e.pointerId)) move(e); };
  pad.onpointerup = pad.onpointercancel = end;
  $("action").onpointerdown = e => { $("action").setPointerCapture(e.pointerId); Ride.stick.action = true; };
  $("action").onpointerup = $("action").onpointercancel = () => { Ride.stick.action = false; };
  $("action").oncontextmenu = $("trick").oncontextmenu = e => e.preventDefault();
  $("trick").onpointerdown = () => Ride.perform(); // there is no click while another finger holds the stick
  $("trick").onclick = e => { if (e.detail === 0) Ride.perform(); };
}

/* ---------- panels ---------- */
const tabs = [...document.querySelectorAll("[data-panel]")].filter(b => b.tagName === "BUTTON");
function closePanel() { tabs.forEach(b => { b.setAttribute("aria-expanded", "false"); $("p-" + b.dataset.panel).hidden = true; }); delete document.body.dataset.panel; }
tabs.forEach(b => { b.onclick = () => {
  const show = $("p-" + b.dataset.panel).hidden;
  closePanel();
  if (!show) return;
  choose(-1);
  b.setAttribute("aria-expanded", "true"); $("p-" + b.dataset.panel).hidden = false; document.body.dataset.panel = b.dataset.panel;
  if (b.dataset.panel === "share") offer();
}; });
addEventListener("keydown", e => {
  if (e.key !== "Escape" || performance.now() - freed < 400) return; // the first Esc only gives the mouse back
  if (e.target === $("search") && e.target.value) { e.target.value = ""; e.target.oninput(e); return; }
  if (document.body.dataset.panel) { const b = tabs.find(t => t.dataset.panel === document.body.dataset.panel); closePanel(); b.focus(); } else if (atGate()) { if (!$("back").hidden) $("back").click(); }
  else if (Ride.mode) endRide(); else if (City.picked >= 0) putAway();
});
$("search").oninput = e => {
  const q = e.target.value.trim().toLowerCase(), hits = q ? City.buildings.map((b, i) => [b, i]).filter(([b]) => b.path.toLowerCase().includes(q)).sort((a, b) => baseName(b[0].path).toLowerCase().includes(q) - baseName(a[0].path).toLowerCase().includes(q) || b[0].size - a[0].size).slice(0, 6) : [];
  $("found").replaceChildren(...hits.map(([b, i]) => { const x = el("button", b.path); x.type = "button"; x.onclick = () => { closePanel(); if (b.k <= 0) seek(project.files.steps); goTo(i); }; return x; }), ...(q && !hits.length ? [el("p", "No file with that name.")] : []));
};
$("search").onkeydown = e => { if (e.key === "Enter") $("found").querySelector("button")?.click(); };
function notice(text) { $("notice").textContent = text; $("notice").hidden = !text; clearTimeout(notice.t); if (text) notice.t = setTimeout(() => { $("notice").hidden = true; }, 5000); }

/* ---------- opening projects ---------- */
const samples = projects.slice(), site = /^https?:$/.test(location.protocol) && !window.claude ? location.origin + location.pathname.replace(/index\.html$/, "") : "";
const LATELY = 6 * 36e5; // a city that was read from GitHub is kept for some hours
function kept(key, p) {
  try {
    const all = JSON.parse(localStorage.getItem("cities") || "{}"), now = Date.now();
    for (const k in all) if (now - all[k].at > LATELY) delete all[k];
    if (!p) return all[key]?.p;
    all[key] = { at: now, p };
    const names = Object.keys(all).sort((a, b) => all[a].at - all[b].at);
    while (names.length > 4) delete all[names.shift()];
    localStorage.setItem("cities", JSON.stringify(all));
  } catch { /* no storage here: it is read again next time */ }
}
let visit = 0; // goes up every time a city is asked for, so that a late answer does not replace a newer one
function say(text, wrong) { $("say").textContent = text; $("say").classList.toggle("wrong", !!wrong); if (wrong) $("who").setAttribute("aria-invalid", "true"); else $("who").removeAttribute("aria-invalid"); }
const HINT = window.claude ? "This preview can’t connect to GitHub, so there is no box to type a name. Visit an example or open a folder." : "Public code only. There is nothing to install or sign in to.";
/** The sign at the entrance, or the city */
function gate(on) {
  document.body.classList.toggle("gate", on);
  canvas.tabIndex = on ? -1 : 0; canvas.setAttribute("aria-hidden", on); // behind the sign the city is only a view
  $("gate").inert = !on; $("town").inert = $("bar").inert = on;
  measure();
  if (on) { closePanel(); City.select(-1); $("card").hidden = true; say(HINT); $("back").hidden = !project || !entered; goHome(); if (!coarse && !window.claude) $("who").focus({ preventScroll: true }); }
  else { entered = true; visit++; reading?.abort(); waiting(false); }
}
let entered = false;
const coarse = matchMedia("(pointer:coarse)").matches;
function waiting(on) { $("build").setAttribute("aria-disabled", on); $("build").textContent = on ? "Reading…" : "Build my city"; }
function enter(p, address = "") {
  gate(false); open(p, true); $("title").focus({ preventScroll: true });
  if (p.note) notice(p.note);
  if (!window.claude) try { history.replaceState(null, "", address ? "?" + address : location.pathname); } catch { /* opened as a file: there is no link to share */ }
  if (still) return;
  const f = home(); trip = null; // comes in from a little higher
  camera.position.copy(f.position).multiplyScalar(1.18); travel(f.position, f.target, 2600);
}
samples.forEach(p => { const b = el("button", p.name); b.type = "button"; b.onclick = () => enter(p, keyOf(p)); $("samples").append(b); });
$("yours").onclick = () => gate(true);
$("back").onclick = () => { gate(false); goHome(); canvas.focus({ preventScroll: true }); };
$("folder").onchange = e => {
  const list = [...e.target.files].map(f => ({ path: f.webkitRelativePath.split("/").slice(1).join("/"), size: f.size, name: f.webkitRelativePath.split("/")[0] }));
  e.target.value = "";
  if (!list.length) return;
  let files = list.filter(f => f.size > 0 && !SKIP.test(f.path)), note = "";
  if (!files.length) return say("There are no code files in that folder. Try the main folder of a project.", true);
  const total = files.length > 4000 ? files.length : 0;
  if (total) { note = "Here are the 4,000 largest files."; files = files.sort((a, b) => b.size - a.size).slice(0, 4000); }
  enter({ name: list[0].name, mine: true, note, ...(total ? { total } : {}), files: files.map(f => [f.path, f.size]) });
};
let reading = null; // the request in progress, to cancel it when somebody asks for another city
async function fromGitHub(text) {
  const what = GitHub.parse(text);
  if (!what) { say("Type a GitHub name like your-name, or a repository like owner/repo.", true); $("who").focus(); return false; }
  const key = (what.repo ? `${what.owner}/${what.repo}` : what.owner).toLowerCase(), known = samples.find(p => keyOf(p).toLowerCase() === key), mine = ++visit;
  $("who").value = what.repo ? `${what.owner}/${what.repo}` : what.owner; // a pasted link becomes the short name
  if (known) { enter(known, keyOf(known)); return true; }
  reading?.abort(); reading = new AbortController();
  waiting(true);
  let p = kept(key);
  try {
    if (!p) { p = { ...await GitHub.city(what, t => { if (mine === visit) say(t); }, reading.signal), mine: true }; if (!p.partial) kept(key, p); }
    if (mine !== visit) return true;
  } catch (e) {
    if (mine !== visit) return true;
    if (!(e instanceof GitHub.Trouble)) console.warn(e);
    say(e instanceof GitHub.Trouble ? e.message : "Something went wrong while building this city. Try another one.", true);
    waiting(false);
    if (!coarse) $("who").focus({ preventScroll: true });
    return false;
  }
  const before = current;
  try { say(HINT); enter(p, keyOf(p)); return true; } catch (e) { // back to the city that was here
    console.warn(e);
    open(before || samples[0], false); gate(true);
    say("Something went wrong while building this city. Try another one.", true);
    return false;
  }
}
$("ask").onsubmit = e => { e.preventDefault(); fromGitHub($("who").value); };
$("who").oninput = () => { if ($("say").classList.contains("wrong")) say(HINT); };
if (window.claude) $("box").hidden = true;

/* ---------- sharing ---------- */
let saver = null;
if (window.claude?.use) {
  const lock = on => { ["video", "postcard", "poster"].forEach(id => { $(id).disabled = on; }); };
  lock(true);
  claude.use("downloads").then(d => { if (d) { saver = d; lock(false); } else $("noSave").hidden = false; }).catch(() => { $("noSave").hidden = false; });
}
async function save(blob, name, thanks) {
  try {
    if (saver) await saver.save({ filename: name, data: blob });
    else { const a = el("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
    notice(thanks);
  } catch { notice("The file was not saved."); }
}
const address = () => site && project.key ? site + "?" + project.key : "";
// The links to share exist only where the page has an address and the city comes from GitHub
function offer() {
  const url = address(), text = project.person && project.mine ? `My GitHub is a city: ${project.line}. What does yours look like?` : `${project.name} is a city: ${project.line}. What does your code look like?`;
  $("link").hidden = !url;
  $("toX").href = `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`;
  $("toLinkedIn").href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
}
$("copy").onclick = async () => { try { await navigator.clipboard.writeText(address()); notice("Link copied."); } catch { notice(address()); } };
Studio.home = site.replace(/^https?:\/\//, "").replace(/\/$/, "");
const slug = () => project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "city";
let busy = false, stopVideo = false;
$("cancel").onclick = () => { stopVideo = true; };
$("studio").oncancel = e => { e.preventDefault(); stopVideo = true; };
// Shows the work in progress over the page, so that nothing changes the city meanwhile
async function work(what, make) {
  if (busy) return null;
  closePanel(); setPlaying(false); busy = true; stopVideo = false;
  $("studio").showModal(); $("progress").textContent = $("told").textContent = "Getting ready…"; $("cancel").focus();
  let blob = null, failed = false;
  try { blob = await make({ canvas: $("screen"), cancelled: () => stopVideo, progress: k => { $("progress").textContent = `${what}, ${Math.round(k * 100)}%`; const q = `${Math.floor(k * 4) * 25}%`; if (k >= .25 && $("told").textContent !== q) $("told").textContent = q; } }); }
  catch (e) { failed = true; console.warn(e); }
  $("studio").close(); busy = false; $("toShare").focus();
  $("screen").width = $("screen").height = 1; // gives the memory back
  measure(); seek(time); setHour(+$("hour").value);
  return { blob, failed };
}
$("video").onclick = async () => {
  const { blob, failed } = await work("Making the video", tools => Studio.video(document.querySelector("[name=shape]:checked").value, project, tools)) || {};
  if (failed) notice("The video could not be made. Try a recent Chrome, Edge or Safari.");
  else if (blob) await save(blob, `${slug()}-city.${blob.type.includes("webm") ? "webm" : "mp4"}`, address() ? "Video saved. Attach it to your post." : "Video saved.");
};
$("postcard").onclick = async () => {
  if (busy) return;
  closePanel(); busy = true;
  const blob = await Studio.postcard(project).catch(e => console.warn(e));
  busy = false; measure(); seek(time); setHour(+$("hour").value);
  if (blob) await save(blob, `${slug()}-postcard.png`, "Postcard saved."); else notice("The postcard could not be made on this device.");
};
$("poster").onclick = async () => {
  const { blob, failed } = await work("Drawing the poster", tools => Studio.poster(project, legend, tools)) || {};
  if (failed) notice("The poster could not be made on this device."); else if (blob) await save(blob, `${slug()}-poster-a3.png`, "Poster saved. It prints at A3, 300 dpi.");
};

/* ---------- frame by frame ---------- */
let labels = [];
function makeSigns() {
  $("districts").replaceChildren();
  labels = City.signs.filter(s => !project.person || !s.path.includes("/")).slice(0, innerWidth < 760 ? 4 : 8).map(s => { const e = el("span", s.path.split("/").pop()); $("districts").append(e); return { ...s, e }; });
  labels.forEach(l => { l.w = l.e.offsetWidth; l.h = l.e.offsetHeight; });
}
const V = new THREE.Vector3();
function placeSigns() {
  const h = document.querySelector("header").getBoundingClientRect(), taken = [[h.left, h.top, h.right, h.bottom]];
  for (const l of labels) {
    V.copy(l.at).project(camera);
    const x = (V.x + 1) / 2 * innerWidth - l.w / 2, y = (1 - V.y) / 2 * innerHeight - l.h, r = [x - 4, y - 4, x + l.w + 4, y + l.h + 4];
    const ok = l.born <= time && V.z < 1 && x > 2 && x + l.w < innerWidth - 2 && !taken.some(p => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1]);
    l.e.style.visibility = ok ? "" : "hidden";
    if (ok) { taken.push(r); l.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
  }
}
let ratio = Math.min(devicePixelRatio, City.small ? 1.5 : 2);
const shift = { x: 0, y: 0 }, shown = { x: 0, y: 0 };
function aside() { if (Ride.mode) camera.clearViewOffset(); else camera.setViewOffset(innerWidth, innerHeight, shown.x, shown.y, innerWidth, innerHeight); }
function measure(now) {
  const bar = $("bar").offsetHeight;
  if (bar) document.documentElement.style.setProperty("--bar", bar + "px");
  City.size(innerWidth, innerHeight, ratio);
  // the middle of the city goes to the middle of what the sign or the bar leave free
  const g = $("gate");
  shift.x = atGate() && beside() ? -(g.offsetLeft + g.offsetWidth) * .5 : 0;
  shift.y = atGate() ? beside() ? 0 : -Math.min(g.offsetTop + g.offsetHeight, innerHeight * .8) * .44 : bar * .42;
  if (now || Ride.mode) { shown.x = shift.x; shown.y = shift.y; }
  aside();
}
let shape = innerWidth / innerHeight;
addEventListener("resize", () => {
  if (busy) return;
  measure();
  if (!project || Ride.mode || Math.abs(innerWidth / innerHeight / shape - 1) < .1) return;
  shape = innerWidth / innerHeight; // a phone was turned: the whole city has to fit again
  makeSigns();
  const was = orbit.maxDistance, f = home();
  if (atGate() || orbit.autoRotate) goHome(true); else { trip = null; camera.position.sub(orbit.target).multiplyScalar(f.position.length() * 1.7 / was).add(orbit.target); }
});
new ResizeObserver(() => { if (!busy) measure(); }).observe($("bar"));

let awake = false; // true when the first picture can be drawn
let last = 0, slow = 0, seen = 0, lowered = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const raw = t - last, dt = Math.min(.05, raw / 1000);
  last = t;
  if (busy || !project || !awake) return;
  // a slow graphics card gets a simpler picture, in two steps
  if (raw < 400 && ++seen > 40) { slow += raw > 30 ? 1 : -.6; slow = Math.max(0, slow); if (slow > 40 && lowered < 2) { slow = 0; lowered++; ratio = lowered === 1 ? Math.min(1, ratio) : .75; City.post.samples = lowered === 1 ? 2 : 0; measure(); } }
  if (playing) { const n = project.files.steps; seek(time + dt * n / 12); if (time >= n) setPlaying(false); }
  const sec = still && !Ride.mode ? 0 : t / 1000;
  if (Ride.mode) { drawHud(Ride.update(sec)); Sound.follow(Ride); }
  else {
    if (trip) { const k = Math.min(1, (t - trip.t0) / trip.ms), s = k * k * (3 - 2 * k); camera.position.lerpVectors(trip.p0, trip.p1, s); orbit.target.lerpVectors(trip.q0, trip.q1, s); if (k >= 1) trip = null; }
    City.post.lens = 1;
    orbit.update();
  }
  if (!Ride.mode && Math.hypot(shift.x - shown.x, shift.y - shown.y) > .3) { const k = still ? 1 : 1 - Math.exp(-5 * dt); shown.x += (shift.x - shown.x) * k; shown.y += (shift.y - shown.y) * k; aside(); }
  if (atGate()) hover = null;
  if (hover && !Ride.mode) { const i = City.pick(hover.clientX / innerWidth, hover.clientY / innerHeight); hover = null; canvas.style.cursor = i < 0 ? "" : "pointer"; if (City.picked < 0) { if (i < 0) $("card").hidden = true; else showCard(City.buildings[i]); } }
  City.render(still ? 0 : sec); // with less motion, only you move
  if (!Ride.mode) placeSigns();
}
setHour(+$("hour").value);
{ // An address like ?name or ?owner/repo opens that city. A page made by cli.js has only one, and goes straight to it.
  let q = location.search.slice(1).split("&")[0].replace(/=$/, "");
  try { q = decodeURIComponent(q); } catch { /* a stray %: it stays as it is */ }
  q = window.claude ? "" : new URLSearchParams(location.search).get("repo") || q;
  const asked = q && !q.includes("=") && GitHub.parse(q);
  if (samples.length === 1 && !asked) { gate(false); open(samples[0], true); }
  else if (asked) { gate(true); $("who").value = q; fromGitHub(q).then(ok => { if (!ok && !project) { const text = $("say").textContent; open(samples[0], true); say(text, true); } }); }
  else { gate(true); open(samples[0], true); if (q && !q.includes("=")) { $("who").value = q; say("That address has no GitHub name in it. Type one here.", true); } }
  measure(true); if (project) goHome(true);
}
requestAnimationFrame(frame);
{ // Get every material ready on the side: first the city, that is drawn when they are there, and then the streets, the vehicles and the knife
  let jobs = [], at = 0, asked = false, first = true;
  const some = (f, ms) => { for (const t = performance.now(); at < jobs.length && performance.now() - t < ms;) f(jobs[at++]); return at < jobs.length; }, soon = ms => setTimeout(next, ms), since = performance.now();
  const show = () => { if (first) { first = false; awake = true; document.body.classList.add("awake"); } };
  function next() {
    if (performance.now() - since > 7000) show(); // whatever happens, not longer than this
    if (busy || !project || !first && document.hidden) return soon(400);
    if (!jobs.length) { jobs = first ? City.prepare() : Knife.prepare(); at = 0; asked = false; }
    if (!asked) { if (some(j => j.begin(), first ? 30 : 4)) return soon(first ? 0 : 20); asked = true; at = 0; }
    if (!jobs.every(j => j.done())) return soon(first ? 15 : 60);
    if (some(j => j.finish(), first ? 20 : 4)) return soon(first ? 0 : 20);
    if (first) { show(); jobs = []; soon(400); }
  }
  soon(0);
}
document.fonts?.ready.then(() => { labels.forEach(l => { l.w = l.e.offsetWidth; l.h = l.e.offsetHeight; }); });
window.codeCity = { City, Ride, Studio, open: i => { gate(false); open(projects[i], false); measure(true); goHome(true); }, enter, gate, goTo, setHour, seek, ride, endRide, get project() { return project; }, set busy(v) { busy = v; } };
}
