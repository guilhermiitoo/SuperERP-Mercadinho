import { build } from "esbuild";
import { mkdir, copyFile } from "node:fs/promises";
await mkdir("dist/renderer", { recursive: true });
await build({
  entryPoints: ["src/electron/main.ts", "src/electron/preload.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outdir: "dist/electron",
  outExtension: { ".js": ".cjs" },
  external: ["electron"],
  target: "node24",
});
await build({
  entryPoints: ["src/renderer/main.tsx"],
  bundle: true,
  platform: "browser",
  format: "iife",
  outdir: "dist/renderer",
  minify: true,
  target: "chrome140",
});
await copyFile("src/renderer/index.html", "dist/renderer/index.html");

await copyFile("build/icon.png", "dist/icon.png");
