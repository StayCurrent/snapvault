import esbuild from "esbuild";
import { readFileSync } from "node:fs";
import process from "node:process";

const prod = process.argv[2] === "production";
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
  format: "cjs",
  target: "es2022",
  platform: "node",
  logLevel: "info",
  sourcemap: prod ? false : "inline",
  treeShaking: true,
  minify: prod,
  banner: {
    js: `/* SnapVault ${pkg.version} — MIT licensed. Built from source. */`,
  },
  outfile: "main.js",
});

if (prod) {
  await context.rebuild();
  await context.dispose();
} else {
  await context.watch();
}
