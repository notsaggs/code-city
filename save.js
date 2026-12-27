// node save.js WordPress   saves the city of a person or organization in src/, to have it in the page as an example
const fs = require("fs"), path = require("path"), GitHub = require("./src/github.js");
const what = GitHub.parse(process.argv[2] || "");
if (!what) { console.error("Usage: node save.js <name>"); process.exit(1); }
GitHub.city(what, () => {}, undefined, 90000).then(p => {
  if (p.partial) throw new Error(p.note || "Something could not be read. Try again in a few minutes.");
  const file = path.join(__dirname, "src", `${p.name.toLowerCase()}.json`);
  fs.writeFileSync(file, JSON.stringify(p) + "\n");
  console.log(`${file}  ${p.files.length} files of ${p.repos} repositories`);
}).catch(e => { console.error(e.message); process.exit(1); });
