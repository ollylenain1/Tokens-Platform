import { readFileSync, existsSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { decodeWorkspace, syncFiles } from "../src/lib/sync/document";
import { validateProject } from "../src/lib/resolve";
import { codeExport } from "../src/lib/codeExport";
import { validateNativeDirectory, validateNativeFile } from "./validate-native";

const path = process.argv[2];
if (!path) {
  console.error(
    "Usage: node dist-tools/validate-workspace.mjs <native-token-directory> [layer.json ...] or <tokens.json> or <workspace.json> [--check-generated]",
  );
  process.exitCode = 1;
} else
  try {
    const absolute = resolve(path);
    if (statSync(absolute).isDirectory()) {
      console.log(validateNativeDirectory(absolute, process.argv.slice(3)));
    } else if (
      JSON.parse(readFileSync(absolute, "utf8").replace(/^\uFEFF/, ""))?.kind !== "tokens-workspace"
    ) {
      if (process.argv.length > 3)
        throw new Error(
          "A single native token file does not accept layer paths or --check-generated.",
        );
      console.log(validateNativeFile(absolute));
    } else {
      const data = decodeWorkspace(readFileSync(absolute, "utf8")),
        issues = validateProject(data);
      if (issues.length) throw new Error(issues.map((i) => `${i.path}: ${i.message}`).join("\n"));
      codeExport(data);
      if (process.argv.includes("--check-generated")) {
        const directory = dirname(absolute),
          files = syncFiles(data, "tokens");
        const bad = Object.entries(files)
          .filter(([file, content]) => {
            if (file === "tokens/workspace.json") return false;
            const target = resolve(directory, file.slice("tokens/".length));
            return !existsSync(target) || readFileSync(target, "utf8") !== content;
          })
          .map(([file]) => file);
        if (bad.length)
          throw new Error(
            `Missing or outdated generated files:\n${bad.join("\n")}\nRegenerate by saving this workspace through Tokens Platform.`,
          );
      }
      console.log(
        `Valid workspace: ${data.primitiveSets.length} token sets, ${data.semantic.length} semantic tokens, ${data.brands.length} brands, ${data.modes?.length ?? 0} additional appearances.`,
      );
    }
  } catch (e) {
    console.error(e instanceof Error ? e.message : String(e));
    process.exitCode = 1;
  }
