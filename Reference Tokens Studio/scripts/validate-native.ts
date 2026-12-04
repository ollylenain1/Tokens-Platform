import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { nativeCodeExport, nativeThemeFiles, nativeThemeOptions } from "../src/lib/nativeDelivery";
import { listNativeTokens, type NativeFiles } from "../src/lib/nativeDtcg";

export function validateNativeDirectory(directory: string, layers: string[]) {
  const files: NativeFiles = Object.create(null);
  function scan(relative: string) {
    for (const entry of readdirSync(join(directory, relative), { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const path = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) scan(path);
      else if (entry.isFile() && /\.json$/i.test(entry.name))
        files[path] = readFileSync(join(directory, path), "utf8");
    }
  }
  scan("");
  const count = listNativeTokens(files).length;
  if (!count) throw new Error("The token directory has no DTCG tokens.");
  let total = 0;
  function check(composition: string[]) {
    try {
      nativeCodeExport(files, composition);
      total++;
    } catch (error) {
      throw new Error(
        `${composition.join(" + ")}\n${error instanceof Error ? error.message : error}`,
      );
    }
  }
  if (layers.length) check(layers);
  else {
    const { palettes, modes } = nativeThemeOptions(files);
    for (const palette of palettes.length ? palettes : [""]) {
      for (const mode of modes.length ? modes : [""]) check(nativeThemeFiles(files, palette, mode));
    }
  }
  return `Validated ${count} source tokens in ${Object.keys(files).length} files across ${total} theme combinations.`;
}
