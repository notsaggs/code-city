// node samples.js <folder with clones>   rebuilds src/projects.json, the cities shown on the page
const fs = require("fs");
const path = require("path");
const { readRepository } = require("./history.js");

(async () => {
  const from = process.argv[2], out = [];
  for (const [folder, name] of [["excalidraw.git", "Excalidraw"], ["flask.git", "Flask"], ["express.git", "Express"]]) {
    const p = await readRepository(path.join(from, folder), name);
    console.log(name, p.files.length, "files,", p.commits, "commits,", p.people, "people,", p.lines, "lines,", new Date(p.start * 1000).getFullYear(), "to", new Date(p.end * 1000).getFullYear());
    out.push(p);
  }
  fs.writeFileSync(path.join(__dirname, "src/projects.json"), JSON.stringify(out));
})();
