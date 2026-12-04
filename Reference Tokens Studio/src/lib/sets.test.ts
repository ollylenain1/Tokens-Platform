import { describe, it, expect } from "vitest";
import type { ProjectData } from "./types";
import { expandedThemes } from "./themes";
import { composedSet } from "./sets";
import { validateProject } from "./resolve";
import { codeExport } from "./codeExport";
import { contextExport, figmaExport } from "./exporters";
import { computeChanges } from "./changes";
import { renamePrimitiveReferences, upsertPrimitive } from "./mutations";
import { mergeProjects } from "./sync/merge";
import { decodeWorkspace, encodeWorkspace } from "./sync/document";

const token = (id: string, path: string, value: string) => ({
  id,
  path,
  value,
  type: "color" as const,
  description: "",
});
function fixture(): ProjectData {
  return {
    primitiveSets: [
      {
        id: "base",
        name: "Base",
        tokens: [
          token("a", "color.primary", "#ff0000"),
          token("alias", "color.link", "{color.primary}"),
        ],
      },
      { id: "override", name: "Override", tokens: [token("a", "color.primary", "#0000ff")] },
    ],
    semantic: [{ id: "text", path: "text.brand", type: "color", description: "" }],
    brands: [
      {
        id: "brand",
        name: "Brand",
        color: "#fff",
        primitiveSetId: "base",
        primitiveSetIds: ["base", "override"],
      },
    ],
    mappings: { brand: { text: "{color.link}" } },
  };
}
describe("ordered reusable token sets", () => {
  it("applies the same last-set-wins precedence to aliases, CSS, DTCG and Figma", () => {
    const data = fixture();
    expect(validateProject(data)).toEqual([]);
    expect(composedSet(data, data.brands[0])!.tokens).toHaveLength(2);
    expect(codeExport(data)[0].content).toContain("--text-brand: #0000ff;");
    const dtcg = contextExport(data, data.brands[0], []);
    expect((dtcg.document.color as any).primary.$value.components).toEqual([0, 0, 1]);
    const figma = figmaExport(data, [], "modes");
    const primitive = figma.collections.find((c) => c.kind === "primitives")!;
    expect(new Set(primitive.variables.map((v) => v.tokenId)).size).toBe(2);
    const link = primitive.variables.find((v) => v.name === "color/link")!;
    expect(link.modes.default.aliasTargetCollection).toBe(primitive.id);
    expect(link.modes.default.value).toMatchObject({ r: 0, g: 0, b: 1 });
    data.brands[0].primitiveSetId = "override";
    data.brands[0].primitiveSetIds = ["override", "base"];
    expect(codeExport(data)[0].content).toContain("--text-brand: #ff0000;");
    expect(
      figmaExport(data, [], "modes").collections.find((c) => c.kind === "primitives")!.id,
    ).toBe(primitive.id);
    data.modes = [{ id: "dark", name: "Dark", mappings: {} }];
    const appearances = figmaExport(expandedThemes(data), [], "modes");
    expect(appearances.collections.filter((c) => c.kind === "primitives")).toHaveLength(1);
    expect(appearances.collections.find((c) => c.kind === "primitives")!.id).toBe(primitive.id);
  });
  it("rejects cross-layer cycles and path/group collisions even when each set is valid", () => {
    const data = fixture();
    data.primitiveSets[1].tokens = [
      token("one", "color.primary", "{color.link}"),
      token("two", "color.link", "#fff"),
    ];
    expect(validateProject(data)).toEqual([]);
    data.primitiveSets[1].tokens.pop();
    expect(validateProject(data).some((i) => i.scope === "brand" && i.kind === "cycle")).toBe(true);
    data.primitiveSets[1].tokens = [token("group", "color", "#fff")];
    expect(validateProject(data).some((i) => i.scope === "brand" && i.kind === "conflict")).toBe(
      true,
    );
  });
  it("preserves order through storage and surfaces competing order changes", () => {
    const data = fixture();
    expect(decodeWorkspace(encodeWorkspace(data))).toEqual(data);
    const local = structuredClone(data),
      remote = structuredClone(data);
    local.brands[0].primitiveSetIds = ["override", "base"];
    local.brands[0].primitiveSetId = "override";
    remote.brands[0].primitiveSetIds = ["base"];
    expect(
      mergeProjects(data, local, remote).conflicts.some((c) => c.path.endsWith("/primitiveSetIds")),
    ).toBe(true);
    expect(
      computeChanges(data, local).some(
        (c) => c.before === "Base → Override" && c.after === "Override → Base",
      ),
    ).toBe(true);
  });
  it("does not rewrite an ambiguous override path in a brand mapping", () => {
    const data = fixture();
    data.mappings.brand.text = "{color.primary}";
    const old = data.primitiveSets[0].tokens[0];
    const changed = renamePrimitiveReferences(
      upsertPrimitive(data, "base", { ...old, path: "color.renamed" }),
      "base",
      old.path,
      "color.renamed",
    );
    expect(changed.mappings.brand.text).toBe("{color.primary}");
    expect(changed.primitiveSets[0].tokens[1].value).toBe("{color.renamed}");
  });
  it("reports deprecation-only changes and rejects malformed metadata", () => {
    const data = fixture(),
      changed = structuredClone(data);
    changed.semantic[0].deprecated = "Use text.body";
    changed.primitiveSets[0].tokens[0].extensions = { team: "Design" };
    expect(computeChanges(data, changed).map((c) => c.subject)).toEqual(
      expect.arrayContaining(["Semantic contract · deprecated", "Primitive · Base · extensions"]),
    );
    (changed.semantic[0] as any).deprecated = [];
    expect(() => encodeWorkspace(changed)).toThrow("semantic");
  });
});
