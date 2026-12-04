import { readFileSync, writeFileSync } from "node:fs";
const root = new URL("../figma-plugin/", import.meta.url);
const core = readFileSync(new URL("core.mjs", root), "utf8").replace(/^export /gm, "");
writeFileSync(
  new URL("code.js", root),
  core + "\n" + readFileSync(new URL("entry.js", root), "utf8"),
);
const id = process.argv[2];
if (id) {
  if (!/^\d+$/.test(id)) throw new Error("Pass the numeric plugin ID assigned by Figma.");
  const manifest = JSON.parse(readFileSync(new URL("manifest.template.json", root), "utf8"));
  manifest.id = id;
  writeFileSync(new URL("manifest.json", root), JSON.stringify(manifest, null, 2) + "\n");
}
console.log(
  "Built Figma plugin" +
    (id
      ? " and configured its manifest."
      : ". Pass your Figma plugin ID to configure the manifest."),
);
