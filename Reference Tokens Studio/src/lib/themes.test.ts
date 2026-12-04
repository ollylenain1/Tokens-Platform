import { describe, it, expect } from "vitest";
import { seedProject } from "../data/seed";
import { modeProject, setModeMapping, clearModeMapping, expandedThemes } from "./themes";
import {
  renamePrimitiveReferences,
  renameSemanticReferences,
  countPrimitiveReferences,
  removeSemantic,
  removeBrand,
} from "./mutations";
import { validateProject } from "./resolve";
import { codeExport } from "./codeExport";
import { figmaExport, primitiveDocument } from "./exporters";
import { importDocument } from "./importer";
import { colorDocument, colorFromDocument, rgba } from "./colors";

function fixture() {
  const data = seedProject();
  data.brands = data.brands.slice(0, 1);
  data.primitiveSets = data.primitiveSets.slice(0, 1);
  data.modes = [{ id: "dark", name: "Dark", mappings: {} }];
  return data;
}
describe("appearance authoring and delivery", () => {
  it("inherits defaults, applies overrides, and restores inheritance", () => {
    const data = fixture(),
      brand = data.brands[0].id,
      token = data.semantic[0].id,
      base = data.mappings[brand][token];
    expect(modeProject(data, "dark").mappings[brand][token]).toBe(base);
    const changed = setModeMapping(data, "dark", brand, token, "{color.gray.900}");
    expect(changed.mappings[brand][token]).toBe(base);
    expect(modeProject(changed, "dark").mappings[brand][token]).toBe("{color.gray.900}");
    expect(
      modeProject(clearModeMapping(changed, "dark", brand, token), "dark").mappings[brand][token],
    ).toBe(base);
  });
  it("rewrites references in all appearances and removes orphan overrides", () => {
    const data = fixture(),
      brand = data.brands[0].id,
      token = data.semantic[0].id;
    data.modes![0].mappings[brand] = { [token]: "{color.white}" };
    expect(countPrimitiveReferences(data, brand, "color.white")).toBeGreaterThan(1);
    const renamed = renamePrimitiveReferences(data, brand, "color.white", "color.paper");
    expect(renamed.modes![0].mappings[brand][token]).toBe("{color.paper}");
    const sem = renameSemanticReferences(
      setModeMapping(data, "dark", brand, token, "{color.text.default}"),
      "color.text.default",
      "color.text.body",
    );
    expect(sem.modes![0].mappings[brand][token]).toBe("{color.text.body}");
    expect(removeSemantic(data, token).modes![0].mappings[brand][token]).toBeUndefined();
    expect(removeBrand(data, brand).modes![0].mappings[brand]).toBeUndefined();
  });
  it("exports the same appearance combinations to CSS, TypeScript and Figma", () => {
    const data = fixture(),
      brand = data.brands[0].id,
      token = data.semantic[0].id;
    const changed = setModeMapping(data, "dark", brand, token, "{color.gray.900}");
    expect(validateProject(changed)).toEqual([]);
    const expanded = expandedThemes(changed),
      files = codeExport(changed);
    expect(expanded.brands).toHaveLength(2);
    expect(files).toHaveLength(4);
    expect(files.find((f) => f.path === "northstar--dark.css")!.content).toContain(
      "--color-background-default: #0f172a;",
    );
    const figma = figmaExport(expanded, validateProject(expanded), "modes");
    expect(figma.collections.find((c) => c.id === "semantic")!.modes).toEqual([
      "northstar",
      "northstar--dark",
    ]);
    expect(codeExport(changed)).toEqual(files);
  });
  it("blocks invalid appearance references from code delivery", () => {
    const data = fixture();
    data.modes![0].mappings.northstar = { [data.semantic[0].id]: "{missing}" };
    expect(validateProject(data).some((i) => i.message.includes("Dark"))).toBe(true);
    expect(() => codeExport(data)).toThrow("validation");
  });
});
describe("interchange colours and metadata", () => {
  it("preserves OKLCH components through DTCG import/export", () => {
    const document = { colorSpace: "oklch", components: [0.7, 0.15, 250], alpha: 0.8 };
    const imported = importDocument(
      JSON.stringify({
        accent: {
          $type: "color",
          $value: document,
          $deprecated: "Use primary",
          $extensions: { team: { owner: "Design" } },
        },
      }),
      "palette.tokens.json",
    );
    const leaf = (primitiveDocument(imported.sets[0]) as any).accent;
    expect(leaf.$value).toEqual(document);
    expect(leaf.$deprecated).toBe("Use primary");
    expect(leaf.$extensions.team.owner).toBe("Design");
    expect(
      Object.values(rgba(imported.sets[0].tokens[0].value as string)).every(
        (v) => Number.isFinite(v) && v >= 0 && v <= 1,
      ),
    ).toBe(true);
  });
  it("does not silently accept unsupported composite types or group inheritance", () => {
    expect(() =>
      importDocument('{"title":{"$type":"typography","$value":{}}}', "test.json"),
    ).toThrow("unsupported");
    expect(() => importDocument('{"$extends":"{other}"}', "test.json")).toThrow("inheritance");
  });
  it("supports inherited token types and legacy token JSON", () => {
    const result = importDocument(
      '{"space":{"$type":"dimension","sm":{"$value":{"value":4,"unit":"px"}}},"legacy":{"type":"color","value":"#fff"}}',
      "base.json",
    );
    expect(result.sets[0].tokens.map((t) => [t.path, t.value])).toEqual([
      ["space.sm", "4px"],
      ["legacy", "#fff"],
    ]);
  });
  it("rejects CSS variable-name collisions", () => {
    const data = fixture();
    data.primitiveSets[0].tokens.push(
      { id: "collision-a", path: "custom.a", type: "number", value: "1", description: "" },
      { id: "collision-b", path: "custom-a", type: "number", value: "2", description: "" },
    );
    expect(() => codeExport(data)).toThrow("collision");
  });
});
