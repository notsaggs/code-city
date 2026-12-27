// node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Layout = require("../src/layout.js");
const Bhop = require("../src/bhop.js");
const Mouse = require("../src/mouse.js");
const { SKIP, languageOf } = require("../src/files.js");
const { readRepository } = require("../history.js");

const files = Array.from({ length: 300 }, (_, i) => ({ path: `${["src", "src/ui", "docs", "test/unit"][i % 4]}/f${i}.${["ts", "json", "md", "js"][i % 4]}`, size: 200 + (i * 7919) % 90000 }));

test("every file gets one plot, inside the city, and none overlap", () => {
  const { plots, side } = Layout.plan(files, "demo"), e = 1e-6;
  assert.equal(plots.length, files.length);
  assert.equal(new Set(plots.map(p => p.file)).size, files.length);
  for (const [i, a] of plots.entries()) {
    assert.ok(Math.abs(a.x) + a.w / 2 <= side / 2 + e && Math.abs(a.z) + a.d / 2 <= side / 2 + e);
    for (const b of plots.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= (a.w + b.w) / 2 - e || Math.abs(a.z - b.z) >= (a.d + b.d) / 2 - e, "overlap");
  }
});

test("bigger files make taller buildings, up to a limit", () => {
  assert.ok(Layout.heightOf(50000) > Layout.heightOf(5000));
  assert.equal(Layout.heightOf(1e9), 46);
});

test("the same project always gives the same city", () => {
  const draw = () => { const r = Layout.random("demo"); return JSON.stringify(Layout.plan(files, "demo").plots.map(p => Layout.pieces(p, r))); };
  assert.equal(draw(), draw());
});

test("folder and file names that match object internals are safe", () => {
  assert.equal(Layout.plan([{ path: "constructor/__proto__.js", size: 10 }, { path: "constructor.js", size: 10 }], "x").plots.length, 2);
});

test("growth goes from nothing to today's size", () => {
  const s = [10, 50, 40, 200, 100, 100];
  assert.equal(Layout.growth(s, 9), 0);
  assert.equal(Layout.growth(s, 40), 2);
  assert.equal(Layout.growth(s, 70), 1.5);
  assert.equal(Layout.growth(s, 160), 1);
});

test("kinds of files", () => {
  assert.equal(languageOf("a/b.tsx")[0], "React");
  assert.equal(languageOf("Makefile")[0], "Other");
  assert.ok(SKIP.test("node_modules/x/index.js") && SKIP.test("logo.png") && SKIP.test("app.profdata") && SKIP.test("tests/wp-cli.phar") && SKIP.test("wp-7.0.tar.zst") && SKIP.test("book.epub") && !SKIP.test("src/pharmacy.js") && SKIP.test("lib/third_party/x.c") && !SKIP.test("src/index.js") && !SKIP.test("src/database.go"));
});

test("history: births, growth, renames and deleted files", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "city-"));
  const git = (args, day) => execFileSync("git", ["-C", dir, "-c", "user.name=A", "-c", "user.email=a@example.com", "-c", "core.autocrlf=false", ...args], { env: { ...process.env, GIT_AUTHOR_DATE: `2020-01-${day}T12:00:00Z`, GIT_COMMITTER_DATE: `2020-01-${day}T12:00:00Z` }, stdio: "pipe" });
  const lines = n => Array.from({ length: n }, (_, i) => `line ${i}\n`).join("");
  const commit = (day, write) => { write(); git(["add", "-A"], day); git(["commit", "-m", "x"], day); };
  git(["init", "-q"], "01");
  commit("01", () => { fs.writeFileSync(path.join(dir, "a b.js"), lines(10)); fs.writeFileSync(path.join(dir, "gone.js"), lines(5)); });
  commit("11", () => { fs.mkdirSync(path.join(dir, "src")); fs.renameSync(path.join(dir, "a b.js"), path.join(dir, "src/añ.js")); fs.unlinkSync(path.join(dir, "gone.js")); });
  commit("21", () => { fs.writeFileSync(path.join(dir, "src/añ.js"), lines(40)); fs.writeFileSync(path.join(dir, "new.md"), "hi\n"); });
  const p = await readRepository(dir, "demo");
  assert.equal(p.commits, 3);
  assert.equal(p.people, 1);
  const by = Object.fromEntries(p.files.map(f => [f[0], f]));
  assert.deepEqual(Object.keys(by).sort(), ["new.md", "src/añ.js"]);
  assert.deepEqual(by["src/añ.js"].slice(2, 5), [0, 20, 3]);   // born on day 0, last changed on day 20, three changes
  assert.deepEqual(by["src/añ.js"][5], [0, 25, 160, 100]);
  assert.equal(by["new.md"][2], 20);
});

/* ---------- reading from GitHub, with a pretend network ---------- */
const GitHub = require("../src/github.js");
const answer = (body, status = 200, headers = {}) => ({ ok: status < 400, status, headers: { get: k => ({ "x-ratelimit-remaining": "50", "x-ratelimit-resource": "core", ...headers })[k.toLowerCase()] ?? null }, json: async () => body });
async function online(routes, run) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async url => { calls.push(url); for (const [k, f] of routes) { const m = url.match(k); if (m) return f(m, url); } return answer({}, 404); };
  try { return { result: await run().catch(e => e), calls }; } finally { globalThis.fetch = real; }
}
const tree = list => ({ truncated: false, tree: list.map(([path, size]) => ({ path, type: "blob", size, sha: path + size })) });

test("what people type: names, repositories and links", () => {
  for (const t of ["octocat", "@octocat", " github.com/octocat ", "https://github.com/octocat/", "https://www.github.com/octocat?tab=repositories", "https://github.com/orgs/octocat"]) assert.deepEqual(GitHub.parse(t), { owner: "octocat", repo: "" }, t);
  for (const t of ["octocat/Hello-World", "https://github.com/octocat/Hello-World/tree/main/src#top", "git@github.com:octocat/Hello-World.git", "github.com/octocat/Hello-World.git"]) assert.deepEqual(GitHub.parse(t), { owner: "octocat", repo: "Hello-World" }, t);
  for (const t of ["", "two words", "https://example.com/a/b", "-x", "a/b c", "<b>", "a/..%2f"]) assert.equal(GitHub.parse(t), null, t);
});

test("history from a few moments: births, growth and moved files", () => {
  const f = (path, size, hash) => ({ path, size, hash });
  const out = GitHub.trace([{ step: 0, files: [f("a.js", 10, "a1"), f("old/b.js", 40, "b1")] }, { step: 80, files: [f("a.js", 50, "a2"), f("new/b.js", 40, "b1"), f("c.js", 9, "c1")] }], [f("a.js", 100, "x"), f("new/b.js", 40, "y"), f("c.js", 9, "z"), f("d.js", 5, "w")]);
  const [a, b, c, d] = out;
  assert.equal(a.born, 0); assert.deepEqual(a.steps.filter((_, i) => i % 2), [10, 50, 100]);
  assert.equal(b.born, 0, "a moved file keeps its age"); assert.deepEqual(b.steps, [0, 100]);
  assert.ok(c.born > 0 && c.born <= 80); assert.ok(d.born > 80 && d.born <= 160);
  for (const x of out) for (let i = 2; i < x.steps.length; i += 2) assert.ok(x.steps[i] >= x.steps[i - 2], "steps go forward");
});

test("a repository gets its real dates", async () => {
  const old = "2015-01-01T00:00:00Z", now = "2025-01-01T00:00:00Z";
  const { result: p, calls } = await online([
    [/trees\/HEAD/, () => answer(tree([["src/a.js", 100], ["b.md", 30], ["logo.png", 999]]))],
    [/commits\?per_page=1(?:&page=(\d+))?$/, m => answer([{ sha: "c" + (m[1] || 1), html_url: "https://github.com/Owner/Repo/commit/1", commit: { committer: { date: +(m[1] || 1) === 11 ? old : now } } }], 200, { link: '<https://x?per_page=1&page=2>; rel="next", <https://x?per_page=1&page=11>; rel="last"' })],
    [/jsdelivr.*@c11/, () => answer({ files: [{ name: "/src/a.js", size: 50, hash: "h" }] })], [/jsdelivr/, () => answer({ files: [{ name: "/src/a.js", size: 100, hash: "i" }, { name: "/b.md", size: 30, hash: "j" }] })]
  ], () => GitHub.city({ owner: "owner", repo: "repo" }));
  assert.equal(p.name, "Repo"); assert.equal(p.repo, "Owner/Repo"); assert.equal(p.commits, 11); assert.equal(p.files.length, 2);
  assert.equal(p.start, Date.parse(old) / 1000); assert.equal(p.end, Date.parse(now) / 1000);
  assert.deepEqual(p.files.find(f => f[0] === "src/a.js")[5].slice(0, 2), [0, 50]);
  assert.ok(calls.filter(u => u.includes("api.github.com")).length <= 11);
});

test("without its history a repository is still a city", async () => {
  const { result: p } = await online([[/trees\/HEAD/, () => answer(tree([["a.js", 1]]))]], () => GitHub.city({ owner: "o", repo: "r" }));
  assert.equal(p.files.length, 1); assert.equal(p.end, undefined);
});

test("a person’s city has one district per repository, and a huge one leaves room", async () => {
  const repo = (name, size, day) => ({ name, size, stargazers_count: 1, created_at: `2020-01-0${day}T00:00:00Z`, pushed_at: `2024-01-0${day}T00:00:00Z`, owner: { login: "Ana" } });
  const { result: p } = await online([
    [/search\/repositories/, () => answer({ total_count: 7, items: [repo("big", 90, 1), repo("small", 5, 2), repo("nothing", 0, 3)] })],
    [/ana\/big\/git/i, () => answer(tree(Array.from({ length: 6000 }, (_, i) => [`f${i}.js`, i + 1])))], [/ana\/small\/git/i, () => answer(tree([["x.py", 10], ["y.py", 20]]))]
  ], () => GitHub.city({ owner: "ana", repo: "" }));
  assert.equal(p.person, "Ana"); assert.equal(p.repos, 2); assert.equal(p.of, 7);
  assert.equal(p.files.filter(f => f[0].startsWith("small/")).length, 2); assert.ok(p.files.length <= 4000 && p.files.length > 3000);
  assert.deepEqual(Object.keys(p.dates).sort(), ["big", "small"]);
  assert.ok(p.files.every(f => f[5][0] >= 0 && f[5][0] < 160));
});

test("when the copy at jsDelivr is down, the repositories that were left come from GitHub", async () => {
  const items = Array.from({ length: 14 }, (_, i) => ({ name: "r" + i, size: 5, stargazers_count: 1, created_at: "2020-01-01T00:00:00Z", pushed_at: "2024-01-01T00:00:00Z", owner: { login: "Ana" } }));
  const { result: p } = await online([
    [/search\/repositories/, () => answer({ total_count: 14, items })], [/ana\/r\d+\/git/i, () => answer(tree([["x.py", 10]]))], [/jsdelivr/, () => answer({}, 503)]
  ], () => GitHub.city({ owner: "ana", repo: "" }));
  assert.equal(p.repos, 14); assert.equal(p.partial, false); assert.equal(p.note, "");
});

test("a repository that hangs does not hold the city back", async () => {
  const items = Array.from({ length: 30 }, (_, i) => ({ name: "r" + i, size: 5, stargazers_count: 1, created_at: "2020-01-01T00:00:00Z", pushed_at: "2024-01-01T00:00:00Z", owner: { login: "Ana" } }));
  const real = globalThis.fetch, hang = signal => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
  globalThis.fetch = async (url, { signal }) => /search/.test(url) ? answer({ total_count: 30, items }) : /r(3|12|25)[/@]/.test(url) ? hang(signal) : /jsdelivr/.test(url) ? answer({ files: [{ name: "/a.js", size: 3, hash: "h" }] }) : answer(tree([["a.js", 3]]));
  const t = Date.now();
  try {
    const p = await GitHub.city({ owner: "ana", repo: "" }, () => {}, undefined, 400);
    assert.ok(Date.now() - t < 900, "it took " + (Date.now() - t)); assert.equal(p.repos, 27); assert.equal(p.partial, true); assert.match(p.note, /^3 repositories could not be read/);
  } finally { globalThis.fetch = real; }
});

test("when the copy of the first commit does not answer, it comes from GitHub", async () => {
  const day = n => new Date(Date.UTC(2016, 0, 1) + n * 864e5).toISOString(), names = Array.from({ length: 12 }, (_, i) => `f${i}.js`);
  const { result: p, calls } = await online([
    [/trees\/c101/, () => answer(tree([["f0.js", 40]]))], [/trees\/HEAD/, () => answer(tree(names.map(n => [n, 100])))],
    [/commits\?per_page=1(?:&page=(\d+))?$/, m => { const page = +(m[1] || 1); return answer([{ sha: "c" + page, commit: { committer: { date: day(3650 - (page - 1) * 36.5) } } }], 200, { link: '<https://x?per_page=1&page=101>; rel="last"' }); }],
    [/jsdelivr.*@c101\?/, () => { throw new TypeError("aborted"); }], [/jsdelivr/, () => answer({ files: names.map(n => ({ name: "/" + n, size: 100, hash: n })) })]
  ], () => GitHub.city({ owner: "o", repo: "r" }));
  assert.equal(p.commits, 101); assert.equal(p.partial, false); assert.equal(calls.filter(u => /trees/.test(u)).length, 2);
  assert.equal(p.files.find(f => f[0] === "f0.js")[5][0], 0); assert.ok(p.files.find(f => f[0] === "f1.js")[5][0] > 0);
});

test("errors say what to do and never show GitHub’s own message", async () => {
  const limit = () => answer({ message: "API rate limit exceeded for 1.2.3.4" }, 403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Date.now() / 1000 + 600) });
  const ask = (routes, what) => online(routes, () => GitHub.city(what)).then(r => r.result);
  const e = await ask([[/api\.github/, limit]], { owner: "o", repo: "r" });
  assert.ok(e instanceof GitHub.Trouble); assert.match(e.message, /Try again in \d+ minutes/); assert.doesNotMatch(e.message, /1\.2\.3/);
  assert.match((await ask([], { owner: "o", repo: "r" })).message, /no public user or repository called “o\/r”/);
  assert.match((await ask([[/search/, () => answer({}, 422)]], { owner: "o", repo: "" })).message, /no public user/);
  assert.match((await ask([[/trees/, () => answer({}, 409)]], { owner: "o", repo: "r" })).message, /no files yet/);
  assert.match((await ask([[/./, () => { throw new TypeError("Failed to fetch"); }]], { owner: "o", repo: "r" })).message, /Can’t reach GitHub/);
  const p = await ask([[/api\.github/, limit], [/jsdelivr/, () => answer({ files: [{ name: "/a.js", size: 3, hash: "h" }] })]], { owner: "o", repo: "r" });
  assert.equal(p.files.length, 1, "over the limit, the copy at jsDelivr is used");
});

test("files moved after the last moment that was read keep their age", async () => {
  const day = n => new Date(Date.UTC(2016, 0, 1) + n * 864e5).toISOString(), names = Array.from({ length: 40 }, (_, i) => `f${i}.js`);
  const list = (dir, edited) => ({ files: names.map((n, i) => ({ name: `/${dir}/${n}`, size: 100 + i + (edited && i === 7 ? 20 : 0), hash: edited && i === 7 ? "new" : "h" + i })) });
  const { result: p } = await online([
    [/trees\/HEAD/, () => answer(tree(names.map((n, i) => [`src/${n}`, 100 + i + (i === 7 ? 20 : 0)])))],
    [/commits\?per_page=1(?:&page=(\d+))?$/, m => { const page = +(m[1] || 1); return answer([{ sha: "c" + page, commit: { committer: { date: day(3650 - (page - 1) * 36.5) } } }], 200, { link: '<https://x?per_page=1&page=101>; rel="last"' }); }],
    [/jsdelivr.*@c1\?/, () => answer(list("src", true))], [/jsdelivr/, () => answer(list("lib"))]
  ], () => GitHub.city({ owner: "o", repo: "r" }));
  assert.equal(p.commits, 101); assert.ok(p.files.every(f => f[5][0] === 0), "all of them are there from the first commit, also the one that was edited on the way");
});

test("a new account has no future", async () => {
  const today = "2025-06-10T12:00:00Z";
  const { result: p } = await online([[/search/, () => answer({ total_count: 1, items: [{ name: "a", size: 3, stargazers_count: 0, created_at: today, pushed_at: today, owner: { login: "Ana" } }] })], [/git\/trees/, () => answer(tree([["x.js", 5]]))]], () => GitHub.city({ owner: "ana", repo: "" }));
  assert.equal(p.end, Date.parse(today) / 1000); assert.ok(p.start < p.end);
});

test("what is missing is said, and only what is worth asking again is marked", async () => {
  const item = (name, year) => ({ name, size: 9, stargazers_count: 1, created_at: `${year}-01-01T00:00:00Z`, pushed_at: "2024-01-01T00:00:00Z", owner: { login: "Ana" } });
  const three = [/search/, () => answer({ total_count: 3, items: [item("a", 2015), item("b", 2016), item("c", 2009)] })];
  const ana = routes => online([three, ...routes], () => GitHub.city({ owner: "ana", repo: "" })).then(r => r.result);
  const lost = await ana([[/ana\/a\/git/i, () => answer(tree([["x.js", 5]]))], [/ana\/c\/git/i, () => answer({}, 409)], [/ana\/b/i, () => answer({}, 503)]]);
  assert.equal(lost.partial, true); assert.match(lost.note, /^One repository could not be read/); assert.equal(new Date(lost.founded * 1000).getUTCFullYear(), 2009, "founded with the first repository, even one without files");
  const none = await ana([[/ana\/a\/git/i, () => answer(tree([["x.js", 5]]))], [/ana/i, () => answer({}, 404)]]);
  assert.equal(none.partial, false); assert.equal(none.note, "");
  assert.match((await ana([[/./, () => answer({}, 503)]])).message, /can’t be read right now/);
  const big = await online([[/trees/, () => answer(tree(Array.from({ length: 5000 }, (_, i) => [`f${i}.js`, i + 1])))]], () => GitHub.city({ owner: "o", repo: "r" })).then(r => r.result);
  assert.equal(big.total, 5000); assert.equal(big.files.length, 4000);
});

test("reading can be cancelled", async () => {
  const stop = new AbortController(), real = globalThis.fetch;
  globalThis.fetch = (url, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
  try { const wait = GitHub.city({ owner: "o", repo: "r" }, () => {}, stop.signal); stop.abort(); await assert.rejects(wait, GitHub.Trouble); } finally { globalThis.fetch = real; }
});

/* ---------- bunnyhopping ---------- */
const open_ = { move(s, dx, dz) { s.x += dx; s.z += dz; }, floor: () => 0 }, still = { ahead: 0, side: 0, turn: 0, jump: false, slow: false };
const ticks = (s, n, want) => { for (let i = 0; i < n; i++) Bhop.tick(s, typeof want === "function" ? want(i, s) : { ...still, ...want }, open_); return s; };

test("a jump goes up 57 units and lasts three quarters of a second, as in the game", () => {
  const s = Bhop.fresh(0, 0, 0); let top = 0, n = 0;
  Bhop.tick(s, { ...still, jump: true }, open_);
  while (!s.ground && n++ < 200) { top = Math.max(top, s.y / Bhop.UNIT); Bhop.tick(s, still, open_); }
  assert.ok(Math.abs(top - 57) < .2, "top " + top);
  assert.ok(Math.abs(n / 64 - .75) < .03, "seconds " + n / 64);
});

test("running gets to 250 and no further, and letting go stops", () => {
  const s = ticks(Bhop.fresh(0, 0, 0), 128, { ahead: 1 });
  assert.ok(Math.abs(Bhop.speed(s) - 250) < 1, "" + Bhop.speed(s));
  assert.ok(Math.abs(Bhop.speed(ticks(Bhop.fresh(0, 0, 0), 128, { ahead: 1, side: 1 })) - 250) < 1);
  assert.ok(Math.abs(Bhop.speed(ticks(Bhop.fresh(0, 0, 0), 128, { ahead: 1, slow: true })) - 130) < 1);
  assert.equal(Bhop.speed(ticks(s, 64, {})), 0);
});

test("hopping keeps the speed, and only turning with the keys makes it grow", () => {
  const run = () => ticks(Bhop.fresh(0, 0, 0), 128, { ahead: 1 });
  assert.ok(Math.abs(Bhop.speed(ticks(run(), 640, { jump: true })) - 250) < 1); // nothing is lost on a perfect landing
  assert.ok(Math.abs(Bhop.speed(ticks(run(), 640, { jump: true, ahead: 1 })) - 250) < 1); // W alone adds nothing
  // to the right with D, to the left with A, the view always a bit behind the way it goes
  const strafe = (i, s) => { const side = Math.floor(i / 48) % 2 ? 1 : -1, way = Math.atan2(s.vx, s.vz); return { ...still, jump: true, side, turn: way - side * .02 }; };
  const fast = Bhop.speed(ticks(run(), 640, strafe));
  assert.ok(fast > 500 && fast < 1200, "after ten seconds: " + fast);
});

test("in the air a key adds 30 at the most to its own side", () => {
  const s = Bhop.fresh(0, 0, 0); ticks(s, 1, { jump: true }); s.vx = s.vz = 0;
  ticks(s, 40, { side: 1 });
  assert.ok(Math.abs(Bhop.speed(s) - 30) < .01);
});

/* ---------- the mouse ---------- */
const through = list => { const f = Mouse.steady(); return list.reduce((s, [x, y], i) => { const m = f(x, y, i); return [s[0] + m[0], s[1] + m[1]]; }, [0, 0]); };
test("a jump that the hand did not make is left out", () => {
  const calm = Array.from({ length: 20 }, () => [3, 1]);
  assert.deepEqual(through([...calm, [900, -400], ...calm]), [120, 40]);
  assert.deepEqual(through([...calm, [1215, 618], [-1217, -618], ...calm]), [120, 40]);
  assert.deepEqual(through([...calm, [-640, 0], ...calm]), [120, 40]);
});
test("a fast flick of the hand is not lost", () => {
  const flick = [2, 8, 30, 90, 160, 220, 180, 90, 30, 6].map(x => [x, 0]);
  assert.deepEqual(through(flick), [816, 0]);
  assert.deepEqual(through([[4, 0], [300, 10], [340, 5], [120, 0], [10, 0]]), [774, 15]); // seen only once per picture
});
