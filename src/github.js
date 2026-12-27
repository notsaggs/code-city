// Reads public code from GitHub, with no key and no server of ours. Today's files come from GitHub, older versions from
// jsDelivr, which has the list of files of any commit. Returns the same kind of project as history.js. Can be tested with Node.
if (typeof require !== "undefined" && typeof SKIP === "undefined") Object.assign(globalThis, require("./files.js"));

const GitHub = (() => {
  const API = "https://api.github.com", CDN = "https://data.jsdelivr.com/v1/packages/gh", STEPS = 160, DAY = 86400;
  const MOST = 4000, REPOS = 40, DIRECT = 10, MOMENTS = 9, AT_ONCE = 16, WAIT = 25000; // buildings, repositories of a person, how many of them come straight from GitHub, moments of a history, repositories read at the same time, milliseconds until the city opens with what has arrived
  class Trouble extends Error {} // its message is for whoever is looking at the page
  let left = 60; // requests GitHub still allows to this visitor in this hour

  /** "name", "@name", "owner/repo" or any link to GitHub. Returns { owner, repo } or null. */
  function parse(text) {
    const parts = text.trim().replace(/^git@github\.com:/i, "").replace(/^(https?:\/\/)?(www\.)?github\.com(\/|$)/i, "").replace(/[?#].*$/, "").replace(/^@/, "").split("/").filter(Boolean);
    if (parts[0] === "orgs") parts.shift();
    const [owner, repo] = [parts[0] || "", (parts[1] || "").replace(/\.git$/i, "")];
    return /^[a-z\d][a-z\d-]{0,38}$/i.test(owner) && /^[\w.-]{0,100}$/.test(repo) ? { owner, repo } : null;
  }

  /** The time that is left, in milliseconds. Never more than `most`. */
  const clock = wait => { const until = Date.now() + wait; return (most = Infinity) => Math.max(0, Math.min(most, until - Date.now())); };
  // fetch with a limit of time that includes reading the answer
  async function get(url, signal, patience = WAIT) {
    const stop = new AbortController(), off = () => stop.abort(), timer = setTimeout(off, patience);
    if (signal?.aborted) off();
    signal?.addEventListener("abort", off);
    try { const r = await fetch(url, { signal: stop.signal }); return { ok: r.ok, status: r.status, headers: r.headers, body: await r.json().catch(e => { if (stop.signal.aborted) throw e; return null; }) }; }
    finally { clearTimeout(timer); signal?.removeEventListener("abort", off); }
  }
  async function ask(url, signal, patience) {
    let r;
    try { r = await get(url, signal, patience); } catch { throw new Trouble("Can’t reach GitHub. Check your connection and try again."); }
    const rest = r.headers.get("x-ratelimit-remaining");
    if (rest !== null && r.headers.get("x-ratelimit-resource") !== "search") left = +rest;
    if ((r.status === 403 || r.status === 429) && (rest === "0" || r.headers.get("retry-after"))) {
      const wait = Math.max(1, Math.ceil((+r.headers.get("x-ratelimit-reset") - Date.now() / 1000) / 60)) || 1, e = new Trouble(`GitHub allows a few cities an hour from each connection, and yours are used up. Try again in ${inWords(wait)}.`);
      e.limit = inWords(wait);
      throw e;
    }
    return r;
  }
  const inWords = minutes => minutes === 1 ? "a minute" : minutes + " minutes";
  const isCode = f => f.size > 0 && !SKIP.test(f.path);
  async function fromGitHub(owner, repo, ref, signal, patience) {
    const r = await ask(`${API}/repos/${owner}/${repo}/git/trees/${ref}?recursive=1`, signal, patience);
    if (!r.ok) return { status: r.status };
    const t = r.body;
    return { cut: t.truncated, all: t.tree.length, files: t.tree.filter(f => f.type === "blob").map(f => ({ path: f.path, size: f.size, hash: f.sha })) };
  }
  // Does not count against GitHub's limit. Exact for a commit; for HEAD it can be some days old. Up to 50 MB.
  async function fromCdn(owner, repo, ref, signal, patience) {
    try {
      const r = await get(`${CDN}/${owner}/${repo}@${ref}?structure=flat`, signal, patience);
      return r.ok ? { files: r.body.files.map(f => ({ path: f.name.slice(1), size: f.size, hash: f.hash })) } : { status: r.status };
    } catch { return { status: 0 }; }
  }
  const missing = what => new Trouble(`GitHub has no public user or repository called “${what}”. Check the spelling.`);
  const seconds = date => Date.parse(date) / 1000;
  // Always the same number between 0 and 1 for a path
  const chance = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h = Math.imul(h ^ h >>> 15, 2246822507); return ((h ^ h >>> 13) >>> 0) / 4294967296; };

  /** Follows every file through some moments of the past, the oldest first: [{ step, files }]. A file that moved keeps its age:
      it is known by its content, or by its name when only one with that name left and only one arrived. */
  function trace(moments, today) {
    let before = new Map(), from = 0;
    const all = [...moments.map(m => ({ ...m, files: m.files.filter(isCode) })), { step: STEPS, files: today }], base = path => path.split("/").pop();
    const only = paths => { const one = new Map(); for (const p of paths) one.set(base(p), one.has(base(p)) ? null : p); return one; };
    for (const { step, files } of all) {
      const now = new Map(), here = new Set(files.map(f => f.path)), moved = new Map();
      for (const [path, t] of before) if (!here.has(path)) moved.set(t.hash, t);
      const gone = only([...before.keys()].filter(p => !here.has(p))), come = only([...here].filter(p => !before.has(p)));
      for (const f of files) {
        let t = before.get(f.path);
        if (!t && moved.has(f.hash)) { t = moved.get(f.hash); moved.delete(f.hash); }
        else if (!t && come.get(base(f.path)) && gone.get(base(f.path))) {
          const old = before.get(gone.get(base(f.path))), size = old.sizes[old.sizes.length - 1][1];
          if (moved.get(old.hash) === old && Math.min(size, f.size) > Math.max(size, f.size) * .6) { t = old; moved.delete(old.hash); }
        }
        // it happened at some point between two moments, so the buildings of an interval don't all rise at once
        const at = Math.round((from + (step - from) * chance(f.path)) * 10) / 10;
        if (!t) t = { sizes: [[at, f.size]] };
        else if (t.sizes[t.sizes.length - 1][1] !== f.size) t.sizes.push([Math.max(at, t.sizes[t.sizes.length - 1][0]), f.size]);
        t.hash = f.hash;
        now.set(f.path, t);
      }
      before = now; from = step;
    }
    return today.map(f => { const { sizes } = before.get(f.path); return { ...f, born: sizes[0][0], steps: sizes.flatMap(([s, size]) => [s, Math.max(1, Math.round(size / f.size * 100))]) }; });
  }
  const biggest = (files, n) => files.length > n ? files.slice().sort((a, b) => b.size - a.size).slice(0, n) : files;

  async function repository(owner, repo, say, signal, wait) {
    const what = `${owner}/${repo}`, rest = clock(wait);
    say(`Reading ${what}…`);
    let now, late = null;
    try { now = await fromGitHub(owner, repo, "HEAD", signal, rest()); } catch (e) { if (!e.limit) throw e; late = e; now = await fromCdn(owner, repo, "HEAD", signal, rest()); if (!now.files) throw late; }
    if (now.status === 404) throw missing(what);
    if (now.status === 409) throw new Trouble(`${what} has no files yet. Try another one.`);
    if (!now.files) throw new Trouble(`GitHub answered with error ${now.status}. Try again in a moment.`);
    const code = now.files.filter(isCode), files = biggest(code, MOST);
    if (!files.length) throw new Trouble(`${what} has no code files to build with. Try another one.`);
    const project = { name: repo, repo: what, files: files.map(f => [f.path, f.size]) };
    if (code.length > MOST) project.total = code.length;
    if (now.cut) project.note = "GitHub sent only a part of this very large repository, so this is a part of its city.";
    else if (late) project.note = `This city has no history yet: GitHub’s limit for your connection is used up. Try again in ${late.limit}.`;
    project.partial = !!late;
    if (!late && now.all < 20000) try { await past(project, owner, repo, files, now.all, say, signal, rest); } catch { project.partial = true; } // a city without a history is still a city
    return project;
  }
  // The commits have dates but no files, so a few of them are picked along the history and their lists of files compared
  async function past(project, owner, repo, files, all, say, outer, rest) {
    const stop = new AbortController(), off = () => stop.abort(), timer = setTimeout(off, rest()), { signal } = stop, commits = `${API}/repos/${owner}/${repo}/commits?per_page=1`;
    outer?.addEventListener("abort", off);
    try {
      const r = await ask(commits, signal);
      if (!r.ok) { project.partial = true; return; }
      const [newest] = r.body, total = +(r.headers.get("link") || "").match(/[?&]page=(\d+)>; rel="last"/)?.[1] || 1, n = Math.min(MOMENTS, total - 1, left - 2);
      if (n < 1) { project.partial = total > 1; return; }
      say("Reading its history…");
      const pages = [...new Set(Array.from({ length: n }, (_, i) => Math.round(1 + (i + 1) * (total - 1) / n)))];
      const picked = (await Promise.all(pages.map(async p => { const a = await ask(`${commits}&page=${p}`, signal).catch(() => null); return a?.ok ? a.body[0] : null; }))).filter(Boolean);
      const date = c => seconds(c.commit.committer.date), first = Math.min(...picked.map(date)), end = date(newest);
      if (!(end - first > DAY)) return;
      let done = 0, tooBig = false;
      const list = async (c, read) => { const got = await read(owner, repo, c.sha, signal, rest(9000)).catch(() => ({})); if (got.status === 403) tooBig = true; if (got.files) say(`Reading its history, ${++done} of ${picked.length}…`); return got.files && { step: (date(c) - first) / (end - first) * STEPS, files: got.files }; };
      const [latest, ...lists] = await Promise.all([fromCdn(owner, repo, newest.sha, signal, rest(9000)), ...picked.map(c => list(c, fromCdn))]); // today's list with the same kind of hash as the others, to recognize what moved
      let moments = lists.filter(Boolean);
      if (!moments.length && tooBig && all < 6000 && left > picked.length + 5) moments = (await Promise.all(picked.map(c => list(c, fromGitHub)))).filter(Boolean);
      const oldest = picked.find(c => date(c) === first);
      if (moments.length && !moments.some(m => m.step < 1) && left > 2) moments.push(...[await list(oldest, fromGitHub)].filter(Boolean)); // the one that can't be missing
      if (!moments.some(m => m.step < 1)) { project.partial = !tooBig; return; } // without the first commit everything would look younger than it is
      moments.sort((a, b) => a.step - b.step);
      const hash = new Map((latest.files || []).map(f => [f.path, f.hash])), today = latest.files ? files.map(f => ({ ...f, hash: hash.get(f.path) })) : files;
      const day = step => Math.round(step / STEPS * (end - first) / DAY);
      Object.assign(project, { start: Math.round(first), end: Math.round(end), steps: STEPS, commits: total, near: "moments", files: trace(moments, today).map(f => [f.path, f.size, day(f.born), day(f.steps[f.steps.length - 2]), 0, f.steps]) });
      const m = newest.html_url?.match(/^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/commit\//); // as its owner writes it
      if (m) Object.assign(project, { name: m[2], repo: `${m[1]}/${m[2]}` });
    } finally { clearTimeout(timer); outer?.removeEventListener("abort", off); }
  }

  async function person(owner, say, signal, wait) {
    const rest = clock(wait);
    say(`Looking for ${owner}…`);
    let r = null, total = 0, repos = [];
    try { r = await ask(`${API}/search/repositories?q=user:${owner}&sort=stars&per_page=100`, signal, rest()); } catch (e) { if (!e.limit) throw e; }
    if (r?.ok) { const found = r.body; repos = found.items; total = found.total_count; }
    if (!repos.length) { // not in the search yet, or it does not exist
      r = await ask(`${API}/users/${owner}/repos?per_page=100&sort=pushed`, signal, rest());
      if (r.status === 404) throw missing(owner);
      if (!r.ok) throw new Trouble(`GitHub answered with error ${r.status}. Try again in a moment.`);
      repos = r.body.filter(x => !x.fork); total = repos.length;
    }
    const founded = total > repos.length ? 0 : Math.min(...repos.map(x => seconds(x.created_at))); // with more than a hundred, the oldest one may not be in the list
    repos = repos.filter(x => x.size > 0).sort((a, b) => b.stargazers_count - a.stargazers_count || seconds(b.pushed_at) - seconds(a.pushed_at)).slice(0, REPOS);
    if (!repos.length) throw new Trouble(`${owner} has no public code yet. For private code, open a folder of your computer.`);
    const login = repos[0].owner.login;
    let done = 0;
    const spare = () => left > 2, late = got => !got.files && (!got.status || got.status >= 429); // 403 and 404 are too big or empty: there is no use in trying again
    const read = async (x, i) => {
      let got = {};
      if (spare() && (i < DIRECT || x.size > 50000)) got = await fromGitHub(login, x.name, "HEAD", signal, rest(12000)).catch(() => ({}));
      if (!got.files && rest()) got = await fromCdn(login, x.name, "HEAD", signal, rest(spare() ? 4000 : 10000));
      if (late(got) && spare() && rest()) got = await fromGitHub(login, x.name, "HEAD", signal, rest()).catch(() => ({})); // when the copy of the code does not answer, GitHub does, while it allows it
      say(`Building ${login}’s city, ${++done} of ${repos.length} repositories…`);
      return { x, files: (got.files || []).filter(isCode), failed: late(got) };
    };
    // a queue, so that one that hangs does not stop the others
    const lots = [];
    let next = 0;
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { while (next < repos.length) { const i = next++; lots[i] = await read(repos[i], i); } }));
    const full = lots.filter(l => l.files.length), lost = lots.filter(l => l.failed).length;
    if (!full.length) throw new Trouble(lost ? `The repositories of ${login} can’t be read right now. Try again in a few minutes.` : `${login} has no code files to build with. For private code, open a folder of your computer.`);
    // one huge repository should not leave the others without room
    let cap = MOST;
    while (cap > 20 && full.reduce((n, l) => n + Math.min(l.files.length, cap), 0) > MOST) cap = Math.floor(cap * .9);
    const end = Math.max(...full.map(l => seconds(l.x.pushed_at))), start = Math.min(end - DAY, ...full.map(l => seconds(l.x.created_at))), at = date => Math.min(1, Math.max(0, (seconds(date) - start) / (end - start))), all = full.reduce((n, l) => n + l.files.length, 0);
    const files = full.flatMap(({ x, files }) => biggest(files, cap).map(f => {
      const born = Math.round(Math.min(STEPS - 1, at(x.created_at) * (STEPS - 8) + chance(f.path) * 5) * 10) / 10;
      return [`${x.name}/${f.path}`, f.size, Math.round(born / STEPS * (end - start) / DAY), Math.round(at(x.pushed_at) * (end - start) / DAY), 0, [born, 100]];
    }));
    return {
      name: login, person: login, repos: full.length, of: total, founded, ...(all > files.length ? { total: all } : {}), partial: lost > 0,
      note: lost ? `${lost === 1 ? "One repository" : lost + " repositories"} could not be read. Try again in a few minutes.` : "", start: Math.round(start), end: Math.round(end), steps: STEPS, near: "repositories", files, dates: Object.fromEntries(full.map(({ x }) => [x.name, [Math.round(seconds(x.created_at)), Math.round(seconds(x.pushed_at))]]))
    };
  }

  /** The project of { owner, repo }, or of all the repositories of a person or organization. say(text) tells how it goes.
      `partial` means that something is missing that may be there later. */
  const city = ({ owner, repo }, say = () => {}, signal, wait = WAIT) => repo ? repository(owner, repo, say, signal, wait) : person(owner, say, signal, wait);
  return { parse, city, trace, Trouble };
})();
if (typeof module !== "undefined") module.exports = GitHub;
