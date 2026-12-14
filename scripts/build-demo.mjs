// Genera docs/demo.html: la demo pública en UN solo archivo (JS, CSS y arte
// adentro), que se abre con doble clic, sin servidor y sin internet.
// Uso: npm run build:demo
import { build } from "vite";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = mkdtempSync(join(tmpdir(), "agent-office-demo-"));

await build({
  root,
  configFile: join(root, "vite.config.ts"),
  base: "./",
  logLevel: "warn",
  build: {
    outDir: out,
    emptyOutDir: true,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: join(root, "demo.html"),
      output: { inlineDynamicImports: true }, // un solo JS, sin import() a otros archivos
    },
  },
});

const read = (rel) => readFileSync(join(out, rel.replace(/^\.?\//, "")), "utf8");
let html = read("demo.html");

// Metemos el CSS y el JS adentro del HTML.
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => `<style>\n${read(href)}\n</style>`);
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) => {
  const code = read(src).replace(/<\/script/gi, "<\\/script");
  return `<script type="module">\n${code}\n</script>`;
});

// La demo no necesita red: lo dejamos explícito y bloqueado.
const csp =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; " +
  "media-src data: blob:; connect-src 'none'; form-action 'none'";
html = html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`);

const leftovers = readdirSync(join(out, "assets")).length;
if (/src="\.?\/assets\//.test(html) || /href="\.?\/assets\//.test(html)) {
  throw new Error("Quedó una referencia a assets/ sin incrustar.");
}

mkdirSync(join(root, "docs"), { recursive: true });
const dest = join(root, "docs", "demo.html");
writeFileSync(dest, html);
rmSync(out, { recursive: true, force: true });
console.log(`✓ ${dest} (${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB, ${leftovers} archivos incrustados)`);
