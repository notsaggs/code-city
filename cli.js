#!/usr/bin/env node
// Turns a git repository into a city that grows from its first commit.
//   node cli.js path/to/repo              writes city.html
//   node cli.js path/to/repo -o my.html
// Nothing leaves your computer: file names, sizes and dates go into the page, never the code itself.
const fs = require("fs");
const path = require("path");
const { readRepository } = require("./history.js");

async function main() {
  const args = process.argv.slice(2), o = args.indexOf("-o");
  const out = path.resolve(o >= 0 ? args.splice(o, 2)[1] || "city.html" : "city.html");
  if (args.includes("-h") || args.includes("--help")) return console.log("Usage: code-city [repository] [-o city.html]");
  const repo = path.resolve(args[0] || ".");
  const name = path.basename(repo).replace(/\.git$/, "");
  console.log(`Reading the history of ${name}…`);
  const project = await readRepository(repo, name);
  if (!project.files.length) throw new Error("No code files found in this repository.");
  const page = fs.readFileSync(path.join(__dirname, "index.html"), "utf8");
  const data = JSON.stringify([project]).replace(/</g, "\\u003c");
  fs.writeFileSync(out, page.replace(/(<script id="projects"[^>]*>)[\s\S]*?(<\/script>)/, (_, a, b) => a + data + b)
    .replace(/(<script id="(?:linux|wordpress)"[^>]*>)[\s\S]*?(<\/script>)/g, "$1null$2")); // without the examples
  console.log(`${project.files.length} files, ${project.commits} commits, ${project.people} people.\nOpen ${out}`);
}

main().catch(e => {
  console.error(/not a git repository/i.test(e.message) ? "That folder is not a git repository." : /cannot change to/i.test(e.message) ? "That folder does not exist." : e.code === "ENOENT" ? "Git was not found. Install it and try again." : e.message.split("\n")[0]);
  process.exit(1);
});
