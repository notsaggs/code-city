// Reads a git repository and returns what the city needs: the files of today and how each one grew.
const { execFileSync, spawn } = require("child_process");
const { SKIP } = require("./src/files.js");

const DAY = 86400;
const STEPS = 160;        // the timeline is cut in this many slices
const NOISE = 0.04;       // changes smaller than 4% of the file are not stored

const git = (repo, args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });

/** Calls onCommit({ time, author, changes: [{ added, deleted, from, to }] }) from the oldest commit to the newest. */
function readLog(repo, onCommit) {
  return new Promise((resolve, reject) => {
    const p = spawn("git", ["-C", repo, "log", "--reverse", "--no-merges", "--topo-order", "-M", "--numstat", "-z", "--format=%x01%ct%x02%aE"]);
    let rest = "", errors = "";
    p.stdout.setEncoding("utf8");
    // one commit starts at each \x01, so everything before the last one is complete
    const flush = text => { for (const c of text.split("\x01")) if (c) onCommit(readCommit(c)); };
    p.stdout.on("data", d => {
      rest += d;
      const cut = rest.lastIndexOf("\x01");
      if (cut > 0) { flush(rest.slice(0, cut)); rest = rest.slice(cut); }
    });
    p.stderr.on("data", d => { errors += d; });
    p.on("error", reject);
    p.on("close", code => { if (code) return reject(new Error(errors.trim() || "git log failed")); flush(rest); resolve(); });
  });
}

function readCommit(text) {
  const parts = text.split("\0"), [time, author] = parts[0].split("\x02"), changes = [];
  for (let i = 1; i < parts.length; i++) {
    const m = /^\s*(\d+|-)\t(\d+|-)\t(.*)$/s.exec(parts[i]);
    if (!m) continue;
    const change = { added: +m[1] || 0, deleted: +m[2] || 0, from: m[3], to: m[3] };
    if (!m[3]) { change.from = parts[++i]; change.to = parts[++i]; } // a rename lists both names after it
    changes.push(change);
  }
  return { time: +time, author: author.trim(), changes };
}

async function readRepository(repoPath, name) {
  const today = git(repoPath, ["ls-tree", "-r", "-l", "-z", "HEAD"]).split("\0").filter(Boolean).map(l => {
    const [meta, path] = l.split("\t"), [, type, , size] = meta.split(/\s+/);
    return { path, type, size: +size || 0 };
  }).filter(f => f.type === "blob" && f.size > 0 && !SKIP.test(f.path));

  const files = new Map(), people = new Set();
  let commits = 0, start = 0, now = 0;
  await readLog(repoPath, ({ time, author, changes }) => {
    commits++;
    people.add(author);
    start ||= time;
    now = Math.max(now, time); // clocks of contributors can run backwards
    for (const c of changes) {
      let f = files.get(c.from);
      if (f && c.from !== c.to) { files.delete(c.from); files.set(c.to, f); }
      if (!f) files.set(c.to, f = { lines: 0, born: now, last: now, changes: 0, steps: [] });
      f.lines = Math.max(0, f.lines + c.added - c.deleted);
      f.last = now;
      f.changes++;
      const s = f.steps[f.steps.length - 1];
      if (s && s[0] === now) s[1] = f.lines; else f.steps.push([now, f.lines]);
    }
  });

  const span = Math.max(DAY, now - start), step = t => Math.round((t - start) / span * STEPS);
  let lines = 0;
  const out = today.map(({ path, size }) => {
    const f = files.get(path) || { lines: 1, born: now, last: now, changes: 0, steps: [] };
    const final = Math.max(1, f.lines), growth = [];
    lines += f.lines;
    let stored = 0, at = -1;
    f.steps.forEach(([t, n], i) => {
      const share = Math.min(3, n / final), k = step(t);
      if (i && i < f.steps.length - 1 && Math.abs(share - stored) < NOISE) return;
      if (k === at) growth[growth.length - 1] = Math.round(share * 100);
      else growth.push(k, Math.round(share * 100));
      at = k; stored = share;
    });
    if (!growth.length) growth.push(STEPS, 100);
    growth[growth.length - 1] = 100;
    // [path, bytes, day it appeared, day it last changed, times it changed, [slice, percent of today's size, ...]]
    return [path, size, Math.round((f.born - start) / DAY), Math.round((f.last - start) / DAY), f.changes, growth];
  });
  let repo;
  try { repo = /github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\s*$/.exec(git(repoPath, ["remote", "get-url", "origin"]))?.[1]; } catch { /* no remote */ }
  return { name, repo, commits, people: people.size, lines, start, end: now, steps: STEPS, files: out };
}

module.exports = { readRepository, readCommit };
