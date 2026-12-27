// Which files become buildings, and what each one is. Used by the page and by the command line tool.
const SKIP = /(^|\/)(node_modules|dist|build|out|target|vendor|third_party|__pycache__|\.git|\.yarn|\.venv|venv)\/|\.(png|jpe?g|gif|svg|ico|woff2?|ttf|otf|webp|avif|mp4|webm|mp3|wav|ogg|pdf|zip|gz|br|exe|dll|jar|wasm|snap|lock|map|min\.js|bin|dat|db|sqlite3?|profdata|rgba|ivf|icns|bmp|tga|tiff?|psd|blend|glb|fbx|eot|m4a|flac|mov|mkv|avi|7z|rar|tar|xz|phar|zst|bz2|tgz|tbz2|txz|lz4|lzma|cab|iso|deb|rpm|whl|egg|gem|crate|nupkg|vsix|crx|xpi|war|ear|aab|ipa|epub|mobi|azw3|docx?|xlsx?|pptx?|od[tsp]|so|dylib|lib|a|o|obj|class|pyc|pdb|node|onnx|apk|dmg|msi)$|(^|\/)(package-lock\.json|pnpm-lock\.yaml|uv\.lock|\.DS_Store)$/i;

const LANGUAGES = {
  TypeScript: ["#2f74c0", "ts mts cts"], React: ["#2fa8a3", "tsx jsx"], JavaScript: ["#f0bd3a", "js mjs cjs"], Python: ["#3f7fb5", "py pyi"],
  Data: ["#d8d0bf", "json csv xml sql"], Styles: ["#d8528a", "css scss sass less"], HTML: ["#e2633a", "html htm ejs hbs tmpl jinja j2"],
  Vue: ["#46b57f", "vue"], Svelte: ["#f0512c", "svelte"], Docs: ["#5aa05a", "md mdx rst txt adoc"], Config: ["#9a86bd", "yml yaml toml ini cfg env"],
  Rust: ["#c9764a", "rs"], Go: ["#4fc0d8", "go"], Java: ["#c8643c", "java"], Kotlin: ["#a06be0", "kt kts"], Swift: ["#f0694a", "swift"], "C and C++": ["#7489c9", "c h cc cpp hpp"],
  "C#": ["#6aa84f", "cs"], Lua: ["#4356b8", "lua luau"], PHP: ["#8a90c8", "php"], Ruby: ["#c4373f", "rb"], Dart: ["#2c9fd0", "dart"], Shell: ["#7d9b52", "sh bash ps1"], GDScript: ["#5b93c4", "gd"]
};
const OTHER = ["Other", "#a9aaa4"];
const BY_EXTENSION = Object.create(null); // no inherited names: a file may be called “constructor”
for (const [name, [color, list]] of Object.entries(LANGUAGES)) for (const e of list.split(" ")) BY_EXTENSION[e] = [name, color];
const languageOf = path => BY_EXTENSION[(path.split(".").pop() || "").toLowerCase()] || OTHER;

if (typeof module !== "undefined") module.exports = { SKIP, languageOf };
