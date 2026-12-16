// Gera a versão web (navegador / GitHub Pages) na pasta app/.
// Usa as mesmas telas e o mesmo núcleo do desktop; troca só o que depende do
// computador: banco (sql.js no lugar de node:sqlite) e senhas (src/web/passwords.ts).
import { build } from "esbuild";
import { copyFile, mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";

const out = "app";
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const webPasswords = {
  name: "senhas-web",
  setup(b) {
    b.onResolve({ filter: /^\.\/passwords$/ }, (args) =>
      args.importer.includes(`${"src"}/core`) ||
      args.importer.includes("src\\core")
        ? { path: resolve("src/web/passwords.ts") }
        : undefined,
    );
  },
};
await build({
  entryPoints: { main: "src/web/main.ts" },
  bundle: true,
  platform: "browser",
  format: "iife",
  outdir: out,
  minify: true,
  target: ["chrome110", "edge110", "firefox115", "safari16"],
  // O sql.js só usa estes módulos quando roda no Node; no navegador não são carregados.
  external: ["fs", "path", "crypto", "node:fs", "node:crypto", "node:path"],
  plugins: [webPasswords],
  logLevel: "warning",
});
// O esbuild escolhe a variante "browser" do sql.js, que procura este arquivo.
await copyFile(
  "node_modules/sql.js/dist/sql-wasm-browser.wasm",
  `${out}/sql-wasm-browser.wasm`,
);
await copyFile("src/web/index.html", `${out}/index.html`);
await copyFile("build/icon.png", `${out}/icon.png`);
console.log("Versão web gerada em app/");
