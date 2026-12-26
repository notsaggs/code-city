// node build.js   puts the files of src/ into a single index.html that opens with a double click
const fs = require("fs");
const path = require("path");

const src = f => fs.readFileSync(path.join(__dirname, "src", f), "utf8").trimEnd();
const site = require("./package.json").homepage?.replace(/\/$/, "");
// networks only accept a picture with its full address: "homepage" in package.json
const card = site ? `<link rel="canonical" href="${site}/">\n<meta property="og:url" content="${site}/">\n<meta property="og:image" content="${site}/social.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:image" content="${site}/social.png">\n` : "";
const html = src("index.html").replace(/<!--build:([\w./-]+)-->/g, (_, file) => {
  if (file.endsWith(".css")) return `<style>\n${src(file)}\n</style>`;
  if (file.endsWith(".js")) return `<script>\n${src(file)}\n</script>`;
  return src(file).replace(/</g, "\\u003c");
}).replace("<!--site-->\n", card);
fs.writeFileSync(path.join(__dirname, "index.html"), html + "\n");
console.log(`index.html  ${(html.length / 1024).toFixed(0)} KB`);
