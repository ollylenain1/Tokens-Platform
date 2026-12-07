import { describe, expect, it } from "vitest";
import { seedProject } from "../data/seed";
import { codeExport } from "./codeExport";
import { exportProject, parseExportConfigurations } from "./exportConfigurations";
import { setModeMapping } from "./themes";

function fixture() {
  const data = seedProject();
  data.brands = data.brands.slice(0, 1);
  data.primitiveSets = data.primitiveSets.slice(0, 1);
  data.modes = [{ id: "dark", name: "Dark", mappings: {} }];
  return setModeMapping(data, "dark", "northstar", data.semantic[0].id, "{color.gray.900}");
}

describe("export configuration output", () => {
  it("selects one theme without exporting another appearance or mutating the workspace", () => {
    const source = fixture(),
      before = structuredClone(source);
    const scoped = exportProject(source, "northstar--dark");
    const files = codeExport(scoped, "css");
    expect(files.map((file) => file.path)).toEqual(["northstar--dark.css"]);
    expect(files[0].content).toContain("--color-background-default: #0f172a;");
    expect(source).toEqual(before);
  });
  it("keeps all appearances when All themes is selected", () => {
    const files = codeExport(exportProject(fixture(), ""), "typescript");
    expect(files.map((file) => file.path)).toEqual(["northstar.ts", "northstar--dark.ts"]);
    expect(files[1].content).toContain('"color.background.default": "#0f172a"');
    expect(files[1].content).toContain("export type TokenName");
  });
  it("does not silently export all themes when a saved theme is removed", () => {
    expect(() => exportProject(fixture(), "removed")).toThrow("no longer available");
  });
  it("produces resolved Sass variables including composite shadows", () => {
    const [file] = codeExport(exportProject(fixture(), "northstar--dark"), "scss");
    expect(file.path).toBe("northstar--dark.scss");
    expect(file.content).toContain("$color-background-default: #0f172a;");
    expect(file.content).toContain("$shadow-raised: 0px 8px 24px -4px #0f172a29;");
    expect(file.content).not.toContain(":root");
    expect(file.content).not.toContain("{color.gray.900}");
  });
  it("blocks variable collisions specific to Sass", () => {
    const data = fixture();
    data.primitiveSets[0].tokens.push(
      { id: "underscore", path: "space_small", type: "number", value: "1", description: "" },
      { id: "hyphen", path: "space-small", type: "number", value: "2", description: "" },
    );
    expect(() => codeExport(data, "scss")).toThrow("SCSS name collision");
    expect(() => codeExport(data, "css")).not.toThrow();
  });
});

describe("saved configurations", () => {
  it("round-trips configuration choices without token data", () => {
    const records = [{ id: "web", name: "Web tokens", format: "css", themeId: "northstar--dark" }];
    expect(parseExportConfigurations(JSON.stringify(records))).toEqual(records);
    expect(parseExportConfigurations(null)).toEqual([]);
  });
  it("rejects damaged records rather than overwriting them with defaults", () => {
    expect(() => parseExportConfigurations("not json")).toThrow();
    expect(() =>
      parseExportConfigurations('[{"id":"web","name":"Web","format":"unknown","themeId":""}]'),
    ).toThrow();
    const item = { id: "web", name: "Web", format: "css", themeId: "" };
    expect(() => parseExportConfigurations(JSON.stringify([item, item]))).toThrow();
  });
});
