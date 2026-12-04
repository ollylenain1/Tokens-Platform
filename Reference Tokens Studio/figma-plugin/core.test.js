import { describe, it, expect } from "vitest";
import { validatePayload, planImport, applyImport } from "./core.mjs";

function payload() {
  return {
    format: "tokens-platform-figma",
    schemaVersion: 1,
    source: "repository-one",
    collections: [
      {
        id: "primitive",
        name: "Base",
        modes: ["default"],
        variables: [
          {
            tokenId: "colour",
            name: "colour/blue",
            figmaType: "COLOR",
            modes: { default: { value: { r: 0, g: 0.2, b: 1, a: 1 }, isAlias: false } },
          },
        ],
      },
      {
        id: "semantic",
        name: "Semantic",
        modes: ["light", "dark"],
        variables: [
          {
            tokenId: "primary",
            name: "colour/primary",
            figmaType: "COLOR",
            modes: {
              light: {
                isAlias: true,
                aliasTargetCollection: "primitive",
                aliasTarget: "colour/blue",
              },
              dark: { isAlias: false, value: { r: 0.1, g: 0.2, b: 0.9, a: 1 } },
            },
          },
        ],
      },
    ],
    excluded: [],
  };
}
function fakeFigma() {
  let next = 0;
  const collections = [],
    variables = [];
  const metadata = () => {
    const values = new Map();
    return { getPluginData: (k) => values.get(k) || "", setPluginData: (k, v) => values.set(k, v) };
  };
  return {
    collections,
    variables,
    api: {
      variables: {
        getLocalVariableCollectionsAsync: async () => collections,
        getLocalVariablesAsync: async () => variables,
        createVariableCollection: (name) => {
          const c = {
            ...metadata(),
            id: `c${++next}`,
            name,
            defaultModeId: "default",
            modes: [{ modeId: "default", name: "Mode 1" }],
            addMode(name) {
              const modeId = `m${++next}`;
              this.modes.push({ modeId, name });
              return modeId;
            },
            renameMode(id, name) {
              this.modes.find((m) => m.modeId === id).name = name;
            },
          };
          collections.push(c);
          return c;
        },
        createVariable: (name, collection, resolvedType) => {
          const v = {
            ...metadata(),
            id: `v${++next}`,
            name,
            variableCollectionId: collection.id,
            resolvedType,
            valuesByMode: {},
            setValueForMode(id, value) {
              this.valuesByMode[id] = value;
            },
          };
          variables.push(v);
          return v;
        },
        createVariableAlias: (variable) => ({ type: "VARIABLE_ALIAS", id: variable.id }),
      },
    },
  };
}
describe("Figma variable delivery", () => {
  it("rejects alias cycles before creating objects", async () => {
    const p = payload(),
      v = p.collections[0].variables[0];
    v.modes.default = { isAlias: true, aliasTargetCollection: "primitive", aliasTarget: v.name };
    const f = fakeFigma();
    await expect(applyImport(f.api, p)).rejects.toThrow("cycle");
    expect(f.collections).toHaveLength(0);
  });
  it("previews without mutating the file", async () => {
    const fake = fakeFigma(),
      plan = await planImport(fake.api, payload());
    expect(plan.summary.create).toBe(2);
    expect(fake.collections).toHaveLength(0);
    expect(fake.variables).toHaveLength(0);
  });
  it("creates forward aliases after every identity exists", async () => {
    const p = payload();
    p.collections.reverse();
    const f = fakeFigma();
    await applyImport(f.api, p);
    const semantic = f.variables.find((v) => v.name === "colour/primary"),
      primitive = f.variables.find((v) => v.name === "colour/blue");
    expect(semantic.valuesByMode.default).toEqual({ type: "VARIABLE_ALIAS", id: primitive.id });
  });
  it("preserves IDs and bindings on rename and retry", async () => {
    const p = payload(),
      f = fakeFigma();
    await applyImport(f.api, p);
    const id = f.variables[0].id;
    p.collections[0].variables[0].name = "colour/brand";
    p.collections[1].variables[0].modes.light.aliasTarget = "colour/brand";
    const plan = await planImport(f.api, p);
    expect(plan.summary.rename).toBe(1);
    await applyImport(f.api, p);
    await applyImport(f.api, p);
    expect(f.variables).toHaveLength(2);
    expect(f.variables[0].id).toBe(id);
    expect(f.variables[0].name).toBe("colour/brand");
    expect(f.collections[1].modes).toHaveLength(2);
  });
  it("retains removed variables and leaves other workspaces untouched", async () => {
    const p = payload(),
      f = fakeFigma();
    await applyImport(f.api, p);
    const other = structuredClone(p);
    other.source = "repository-two";
    await applyImport(f.api, other);
    p.collections = [p.collections[0]];
    expect((await planImport(f.api, p)).summary.retain).toBe(1);
    await applyImport(f.api, p);
    expect(f.variables).toHaveLength(4);
  });
  it("rejects missing aliases, invalid values and type changes before writing", async () => {
    const p = payload();
    p.collections[1].variables[0].modes.light.aliasTarget = "missing";
    expect(() => validatePayload(p)).toThrow("alias");
    const f = fakeFigma(),
      q = payload();
    await applyImport(f.api, q);
    q.collections[1].variables[0].figmaType = "STRING";
    q.collections[1].variables[0].modes = { light: { value: "x" }, dark: { value: "y" } };
    await expect(applyImport(f.api, q)).rejects.toThrow("changed type");
    expect(f.variables).toHaveLength(2);
  });
});
