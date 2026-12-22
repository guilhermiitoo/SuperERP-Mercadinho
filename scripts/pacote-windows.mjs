// Monta a pasta "JN Comercial" que vai no .zip para o Windows.
// Uso: npm run build && npm run pacote   (gera release/JN-Comercial.zip)
// Precisa do compilador mingw (no Ubuntu: gcc-mingw-w64-x86-64; no Windows: gcc).
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const windows = process.platform === "win32";
const run = (cmd, args, options = {}) =>
  execFileSync(cmd, args, { stdio: "inherit", ...options });
const out = join("release", "JN Comercial");
const system = join(out, "Sistema");
rmSync("release", { recursive: true, force: true });

run(process.execPath, [
  join("node_modules", "electron-builder", "cli.js"),
  "--win",
  "dir",
  "--x64",
  "-c.win.signAndEditExecutable=false",
]);
for (const dir of ["Backup", "Logins", "Manual"])
  mkdirSync(join(out, dir), { recursive: true });
renameSync(join("release", "win-unpacked"), system);
const hash = createHash("sha256")
  .update(readFileSync(join(system, "resources", "app.asar")))
  .digest("hex");
writeFileSync(join(system, "versao.txt"), `${version} ${hash.slice(0, 16)}`);

const prefix =
  spawnSync("x86_64-w64-mingw32-gcc", ["--version"]).status === 0
    ? "x86_64-w64-mingw32-"
    : "";
mkdirSync("release/tmp");
run(prefix + "windres", [
  "-I",
  "windows",
  "windows/abrir.rc",
  "-O",
  "coff",
  "-o",
  "release/tmp/abrir.res",
]);
run(prefix + "gcc", [
  "-O2",
  "-Wall",
  "-municode",
  "-mwindows",
  "-static",
  "-s",
  "windows/abrir.c",
  "release/tmp/abrir.res",
  "-o",
  join(out, "JN Comercial - Caixa.exe"),
]);
rmSync("release/tmp", { recursive: true });

// Texto com BOM e quebras do Windows, para abrir certo em qualquer Bloco de Notas.
const text = (from, to) =>
  writeFileSync(
    join(out, to),
    "\ufeff" + readFileSync(from, "utf8").replace(/\r?\n/g, "\r\n"),
  );
text("windows/LEIA-ME.txt", "LEIA-ME.txt");
text("windows/LOGINS.txt", join("Logins", "LEIA-ME.txt"));
writeFileSync(
  join(out, "Backup", "LEIA-ME.txt"),
  "\ufeffAs cópias automáticas aparecem aqui depois do primeiro uso do sistema.\r\n\r\nEstoque e Vendas: planilhas do Excel, uma por dia.\r\nBanco de dados: cópia completa, usada em Configurações > Restaurar.\r\n",
);
cpSync("docs/GUIA-JN-COMERCIAL.md", join(out, "Manual", "Guia de uso.md"));
if (!windows)
  run("zip", ["-qr", "-6", "JN-Comercial.zip", "JN Comercial"], {
    cwd: "release",
  });
console.log("Pacote pronto em release/JN Comercial");
