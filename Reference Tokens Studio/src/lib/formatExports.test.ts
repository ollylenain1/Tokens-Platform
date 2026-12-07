import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { compileString } from "sass";
import ts from "typescript";
import { scssExport } from "./scssExport";
import { typescriptExport } from "./typescriptExport";
import { dtcgJsonExport, figmaJsonExport, rawJsonExport } from "./jsonExports";
import {
  DEFAULT_SCSS_OPTIONS,
  DEFAULT_TS_OPTIONS,
  readScssOptions,
  readTypeScriptOptions,
} from "./formatOptions";
import { parseExportConfigurations } from "./exportConfigurations";
import type { ExportOutput } from "./exportModel";
import type { ProjectData } from "./types";

function fixture(): ProjectData {
  return {
    primitiveSets: [
      {
        id: "core",
        name: "core/colors",
        tokens: [
          {
            id: "blue",
            path: "color.blue.500",
            type: "color",
            value: "#0066ff80",
            description: "Brand blue",
          },
          { id: "black", path: "color.black", type: "color", value: "#000000", description: "" },
          { id: "space", path: "space.small", type: "dimension", value: "4px", description: "" },
          {
            id: "label",
            path: "text.label",
            type: "text",
            value: 'A "quote" and #{1 + 1}',
            description: "",
          },
          {
            id: "shadow",
            path: "shadow.card",
            type: "shadow",
            value: {
              color: "{color.blue.500}",
              offsetX: "0px",
              offsetY: "{space.small}",
              blur: "8px",
              spread: "0px",
            },
            description: "",
          },
        ],
      },
    ],
    brands: [{ id: "brand", name: "Northstar", color: "#0066ff", primitiveSetId: "core" }],
    semantic: [
      {
        id: "surface",
        path: "surface.background",
        type: "color",
        description: "Surface",
        deprecated: "Use canvas",
        extensions: { "example.test": { keep: true } },
      },
    ],
    mappings: { brand: { surface: "{color.blue.500}" } },
    modes: [{ id: "dark", name: "Dark", mappings: { brand: { surface: "{color.black}" } } }],
  };
}
const directories: string[] = [];
function writeOutput(output: ExportOutput) {
  expect(output.problems).toEqual([]);
  const dir = mkdtempSync(join(tmpdir(), "token-export-test-"));
  directories.push(dir);
  for (const file of output.files) {
    const path = join(dir, file.path);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, file.content);
  }
  return dir;
}
afterEach(() => {
  for (const dir of directories.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const find = (output: ExportOutput, path: string) =>
  output.files.find((file) => file.path === path)!.content;

describe("SCSS modules", () => {
  it("compiles forwarded partials, nested map lookups and resolved composites", () => {
    const data = fixture(),
      before = structuredClone(data);
    const output = scssExport(data, "", DEFAULT_SCSS_OPTIONS),
      dir = writeOutput(output);
    const result = compileString(
      '@use "index" as ds; .example { padding: ds.$northstar-base-space-small; color: ds.token(ds.$northstar-dark-tokens, "surface", "background"); box-shadow: ds.$northstar-base-shadow-card; content: ds.$northstar-base-text-label; }',
      { loadPaths: [dir] },
    );
    expect(result.css).toContain("padding: 4px");
    expect(result.css).toContain("color: #000000");
    expect(result.css).toContain("box-shadow: 0px 4px 8px 0px");
    expect(result.css).toContain("#{1 + 1}");
    expect(output.tokenCount).toBe(12);
    expect(data).toEqual(before);
  });
  it("supports !default overrides, map-only output and a combined module", () => {
    const output = scssExport(fixture(), "brand", {
      ...DEFAULT_SCSS_OPTIONS,
      prefix: "ds_",
      casing: "snake",
    });
    const dir = writeOutput(output);
    expect(
      compileString(
        '@use "northstar/base" as ds with ($ds_space_small: 12px); @use "sass:map"; .x { padding: map.get(ds.$tokens, "space", "small"); }',
        { loadPaths: [dir] },
      ).css,
    ).toContain("12px");
    const single = scssExport(fixture(), "brand--dark", {
      ...DEFAULT_SCSS_OPTIONS,
      emitVariables: false,
      default: false,
      outputStrategy: "single-file",
      baseFileName: "design",
    });
    const singleDir = writeOutput(single);
    expect(single.files).toHaveLength(1);
    expect(single.files[0].content).not.toContain("!default");
    expect(
      compileString(
        '@use "design" as ds; .x { padding: ds.token(ds.$design, "northstar-dark", "space", "small"); }',
        { loadPaths: [singleDir] },
      ).css,
    ).toContain("4px");
  });
  it("filters appearances, converts alpha colors and rejects naming collisions", () => {
    const output = scssExport(fixture(), "", {
      ...DEFAULT_SCSS_OPTIONS,
      colorSpace: "oklch",
      themeGroups: [{ group: "mode", options: ["dark"] }],
    });
    expect(output.files.map((file) => file.path)).toEqual([
      "_functions.scss",
      "index.scss",
      "northstar/_dark.scss",
    ]);
    expect(find(output, "northstar/_dark.scss")).toMatch(/oklch\(.*\/ 0\.50196\)/);
    const data = fixture();
    data.primitiveSets[0].tokens.push({
      id: "collision",
      path: "space-small",
      type: "dimension",
      value: "8px",
      description: "",
    });
    expect(scssExport(data, "", DEFAULT_SCSS_OPTIONS).problems.join()).toContain(
      "SCSS name collision",
    );
    expect(
      scssExport(fixture(), "", {
        ...DEFAULT_SCSS_OPTIONS,
        themeGroups: [{ group: "brand", options: [] }],
      }).files,
    ).toEqual([]);
  });
});

describe("TypeScript packages", () => {
  it.each(["dual", "esm", "commonjs"] as const)(
    "typechecks declarations and runs the %s package",
    (moduleFormat) => {
      const output = typescriptExport(fixture(), "", { ...DEFAULT_TS_OPTIONS, moduleFormat });
      const dir = writeOutput(output);
      const program = ts.createProgram(
        output.files
          .filter((file) => /\.(?:ts|cts)$/.test(file.path))
          .map((file) => join(dir, file.path)),
        {
          strict: true,
          noEmit: true,
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.NodeNext,
          moduleResolution: ts.ModuleResolutionKind.NodeNext,
          types: [],
        },
      );
      expect(
        ts
          .getPreEmitDiagnostics(program)
          .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")),
      ).toEqual([]);
      const scripts = [];
      if (moduleFormat !== "commonjs") scripts.push('const ds = await import("./index.js");');
      if (moduleFormat !== "esm")
        scripts.push(
          'const { createRequire } = await import("node:module"); const ds = createRequire(import.meta.url)("@internal/design-tokens");',
        );
      for (const script of scripts) {
        const result = execFileSync(
          process.execPath,
          [
            "--input-type=module",
            "-e",
            script +
              'console.log(JSON.stringify([ds.colors.northstarBase.color.blue[500], ds.colors.northstarDark.surface.background, ds.dimensions.northstarBase.space.small, ds.tokenTypes["brand:space.small"]]));',
          ],
          { cwd: dir, encoding: "utf8" },
        );
        expect(JSON.parse(result)).toEqual(["#0066ff80", "#000000", "4px", "dimension"]);
      }
    },
  );
  it("exports native values, both shapes, selected themes and configurable metadata", () => {
    const output = typescriptExport(fixture(), "", {
      ...DEFAULT_TS_OPTIONS,
      values: "native",
      shapes: ["nested", "flat"],
      outputStrategy: "single-file",
      includeDescriptions: false,
      includeTokenTypes: false,
      emitDeclarations: false,
      emitPackageJson: false,
      themeGroups: [{ group: "mode", options: ["dark"] }],
    });
    const dir = writeOutput(output);
    const result = JSON.parse(
      execFileSync(
        process.execPath,
        [
          "-e",
          'const ds = require("./index.cjs"); console.log(JSON.stringify([ds.tokens.northstarDark.space.small, ds.tokensFlat.northstarDark["space.small"]]));',
        ],
        { cwd: dir, encoding: "utf8" },
      ),
    );
    expect(result).toEqual([
      { value: 4, unit: "px" },
      { value: 4, unit: "px" },
    ]);
    expect(
      output.files.some((file) => /descriptions|tokenTypes|\.d\.|package\.json/.test(file.path)),
    ).toBe(false);
    expect(output.tokenCount).toBe(6);
  });
  it("handles digit keys and rejects transformed key collisions", () => {
    const data = fixture();
    data.primitiveSets[0].tokens.push({
      id: "digit",
      path: "space.2xl",
      type: "dimension",
      value: "24px",
      description: "",
    });
    const output = typescriptExport(data, "brand", {
      ...DEFAULT_TS_OPTIONS,
      leadingDigits: "prefix",
      numericKeys: false,
    });
    expect(find(output, "dimensions.ts")).toContain('_2xl: "24px"');
    expect(find(output, "colors.ts")).toContain('_500: "#0066ff80"');
    data.primitiveSets[0].tokens.push({
      id: "collision",
      path: "color.Blue.500",
      type: "color",
      value: "#ffffff",
      description: "",
    });
    expect(typescriptExport(data, "brand", DEFAULT_TS_OPTIONS).problems.join()).toContain(
      "collision",
    );
  });
});

describe("JSON file viewers", () => {
  it("preserves authored values and emits token-set configuration plus a lossless backup", () => {
    const data = fixture(),
      before = structuredClone(data),
      output = rawJsonExport(data);
    expect(output.problems).toEqual([]);
    expect(JSON.parse(find(output, "core/colors.json")).color.blue[500].$value).toBe("#0066ff80");
    const semantic = JSON.parse(find(output, "theme/northstar/base.json")).surface.background;
    expect(semantic.$value).toBe("{color.blue.500}");
    expect(semantic.$extensions).toEqual({ "example.test": { keep: true } });
    expect(JSON.parse(find(output, "$themes.json"))[1].selectedTokenSets).toEqual({
      "core/colors": "source",
      "theme/northstar/base": "enabled",
      "theme/northstar/dark": "enabled",
    });
    expect(JSON.parse(find(output, "$metadata.json")).tokenSetOrder).toHaveLength(3);
    expect(find(output, "workspace.json")).toContain("schemaVersion");
    expect(data).toEqual(before);
  });
  it("emits complete DTCG contexts with structured colors and retained aliases", () => {
    const output = dtcgJsonExport(fixture(), "brand--dark");
    expect(output.problems).toEqual([]);
    expect(output.files).toHaveLength(1);
    const doc = JSON.parse(output.files[0].content);
    expect(doc.color.blue[500].$value).toMatchObject({ colorSpace: "srgb", alpha: 128 / 255 });
    expect(doc.space.small.$value).toEqual({ value: 4, unit: "px" });
    expect(doc.surface.background.$value).toBe("{color.black}");
  });
  it("keeps the internal Figma import envelope and reports unsupported variables", () => {
    const output = figmaJsonExport(fixture(), "", "local-workspace", "local");
    expect(output.problems).toEqual([]);
    const doc = JSON.parse(find(output, "figma-variables.json"));
    const dir = writeOutput(output);
    const plugin = new URL("../../figma-plugin/core.mjs", import.meta.url).href;
    expect(() =>
      execFileSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `import { validatePayload } from ${JSON.stringify(plugin)}; import { readFileSync } from "node:fs"; validatePayload(JSON.parse(readFileSync("figma-variables.json", "utf8")));`,
        ],
        { cwd: dir },
      ),
    ).not.toThrow();
    expect(doc).toMatchObject({
      format: "tokens-platform-figma",
      schemaVersion: 1,
      source: "local-workspace",
    });
    expect(Array.isArray(doc.collections)).toBe(true);
    expect(output.summary?.collections).toBe(doc.collections.length);
    expect(output.summary?.variables).toBe(output.summary?.creationOrder.length);
    expect(output.summary?.permutations).toBe(2);
    expect(output.warnings.join()).toContain("shadow.card");
    expect(output.files.filter((file) => file.path.startsWith("collections/"))).toHaveLength(
      doc.collections.length,
    );
    expect(output.files.every((file) => !/[<>:"\\|?*]/.test(file.path))).toBe(true);
  });
  it("reports invalid themes but still allows a raw backup and valid context previews", () => {
    const data = fixture();
    data.modes![0].mappings.brand.surface = "{missing.color}";
    expect(rawJsonExport(data).problems).toEqual([]);
    const output = dtcgJsonExport(data, "");
    expect(output.problems.join()).toContain("missing.color");
    expect(output.files).toHaveLength(1);
    expect(figmaJsonExport(data, "", "local", "local").problems.join()).toContain("missing.color");
    expect(dtcgJsonExport(data, "removed").files).toEqual([]);
  });
  it("does not drop token sets with colliding output file names", () => {
    const data = fixture();
    data.primitiveSets.push({
      ...structuredClone(data.primitiveSets[0]),
      id: "other",
      name: "core/Colors",
    });
    const output = rawJsonExport(data);
    expect(output.problems.join()).toContain("collision");
    expect(output.files.map((file) => file.path)).toEqual(["workspace.json"]);
  });
});

describe("saved format settings", () => {
  it("round-trips both editors, migrates legacy configurations and rejects corrupt options", () => {
    const records = [
      {
        id: "sass",
        name: "Sass",
        format: "scss",
        themeId: "",
        scss: { ...DEFAULT_SCSS_OPTIONS, emitVariables: false },
      },
      {
        id: "ts",
        name: "Typed",
        format: "typescript",
        themeId: "brand",
        typescript: { ...DEFAULT_TS_OPTIONS, shapes: ["flat"] },
      },
    ];
    expect(parseExportConfigurations(JSON.stringify(records))).toEqual(records);
    expect(readScssOptions()).toEqual(DEFAULT_SCSS_OPTIONS);
    expect(readTypeScriptOptions()).toEqual(DEFAULT_TS_OPTIONS);
    expect(() => readScssOptions({ default: "true" })).toThrow();
    expect(() => readTypeScriptOptions({ moduleFormat: "amd" })).toThrow();
    expect(() =>
      readTypeScriptOptions({ themeGroups: [{ group: "removed", options: [] }] }),
    ).toThrow();
  });
});
