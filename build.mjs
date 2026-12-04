// Build: bundle src/main.tsx with esbuild, inline it and the styles into one HTML page.
//   node build.mjs          production (minified)  -> dist/index.html
//   node build.mjs --dev    readable output, for debugging tests
import { build } from "esbuild";
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from "node:fs";

const dev = process.argv.includes("--dev");
const out = await build({
  entryPoints: ["src/main.tsx"],
  bundle: true,
  write: false,
  format: "iife",
  target: "es2020",
  jsx: "automatic",
  minify: !dev,
  legalComments: "none",
  define: { "process.env.NODE_ENV": dev ? '"development"' : '"production"' },
  logLevel: "warning",
});
let js = out.outputFiles[0].text;
// A literal "</script" inside the inline bundle would end the page's script tag.
js = js.replace(/<\/script/gi, "<\\/script");

// Styles: concatenated in name order (00-tokens.css, 10-base.css, ...).
const cssDir = "src/styles";
const css = readdirSync(cssDir).filter((f) => f.endsWith(".css")).sort().map((f) => readFileSync(`${cssDir}/${f}`, "utf8")).join("\n");
const min = dev ? css : css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\n\s*/g, "\n").replace(/\n+/g, "\n");

const html = readFileSync("src/index.html", "utf8").replace("/*__CSS__*/", () => min).replace("/*__JS__*/", () => js);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/index.html", html);
console.log(`dist/index.html  ${(html.length / 1024).toFixed(0)} KB  (js ${(js.length / 1024).toFixed(0)} KB, css ${(min.length / 1024).toFixed(0)} KB)`);
