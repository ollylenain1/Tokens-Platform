import { describe, expect, it } from "vitest";
import { applyTokenSelection, browserTokens, selectionKey } from "./tokenBrowser";
import type { ProjectData } from "./types";

const data: ProjectData = {
  primitiveSets: [
    {
      id: "a",
      name: "primitives/a",
      tokens: [
        { id: "shared-id", path: "base", type: "number", value: "2", description: "First set" },
      ],
    },
    {
      id: "b",
      name: "primitives/b",
      tokens: [
        { id: "shared-id", path: "base", type: "number", value: "4", description: "Second set" },
      ],
    },
  ],
  semantic: [{ id: "semantic-id", path: "size", type: "number", description: "Semantic contract" }],
  brands: [
    { id: "one", name: "One", color: "#000", primitiveSetId: "a" },
    { id: "two", name: "Two", color: "#fff", primitiveSetId: "b" },
  ],
  mappings: { one: { "semantic-id": "{base}" }, two: { "semantic-id": "{base}" } },
};

describe("all-token browser", () => {
  it("keeps identical names and IDs in different sets distinct and resolves the selected brand", () => {
    const rows = browserTokens(data, "one");
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map(selectionKey)).size).toBe(3);
    expect(rows.find((row) => row.setId === null)?.raw).toBe("{base}");
    expect(rows.find((row) => row.setId === null)?.resolution?.value).toBe("2");
    expect(browserTokens(data, "two").find((row) => row.setId === null)?.resolution?.value).toBe(
      "4",
    );
    expect(data.mappings.one["semantic-id"]).toBe("{base}");
  });

  it("applies mixed-set lifecycle edits only to the selected entries", () => {
    const chosen = browserTokens(data, "one").filter((row) => row.setId !== "b");
    const updated = applyTokenSelection(data, chosen, "deprecate", "Use the new scale");
    expect(updated.primitiveSets[0].tokens[0].deprecated).toBe("Use the new scale");
    expect(updated.primitiveSets[1].tokens[0].deprecated).toBeUndefined();
    expect(updated.semantic[0].deprecated).toBe("Use the new scale");
    expect(data.semantic[0].deprecated).toBeUndefined();
  });

  it("deletes only selected scopes and removes semantic mappings", () => {
    const selected = browserTokens(data, "one").filter((row) => row.setId !== "b");
    const updated = applyTokenSelection(data, selected, "delete", "");
    expect(updated.primitiveSets[0].tokens).toEqual([]);
    expect(updated.primitiveSets[1].tokens).toHaveLength(1);
    expect(updated.semantic).toEqual([]);
    expect(updated.mappings.one["semantic-id"]).toBeUndefined();
    expect(updated.mappings.two["semantic-id"]).toBeUndefined();
  });
});
