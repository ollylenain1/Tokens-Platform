import { describe, it, expect } from "vitest";
import { seedProject } from "../../data/seed";
import { mergeProjects } from "./merge";
import { encodeWorkspace, decodeWorkspace } from "./document";

describe("repository document and merging", () => {
  it("round-trips stable IDs and every authored value", () => {
    const data = seedProject();
    expect(decodeWorkspace(encodeWorkspace(data))).toEqual(data);
  });
  it("rejects malformed and hostile repository documents", () => {
    expect(() => decodeWorkspace('{"kind":"tokens-workspace","schemaVersion":99}')).toThrow();
    expect(() => decodeWorkspace('{"__proto__":{"polluted":true}}')).toThrow();
    const data = seedProject();
    data.primitiveSets[0].id = "../outside";
    expect(() => encodeWorkspace(data)).toThrow();
  });
  it("merges independent metadata, token and mapping edits", () => {
    const base = seedProject(),
      local = structuredClone(base),
      remote = structuredClone(base);
    local.primitiveSets[0].tokens[0].description = "Local description";
    remote.primitiveSets[0].tokens[0].value = "#123456";
    const result = mergeProjects(base, local, remote);
    expect(result.conflicts).toEqual([]);
    expect(result.data.primitiveSets[0].tokens[0]).toMatchObject({
      description: "Local description",
      value: "#123456",
    });
  });
  it("surfaces edit/delete conflicts and preserves chosen deletion", () => {
    const base = seedProject(),
      local = structuredClone(base),
      remote = structuredClone(base);
    const id = base.primitiveSets[0].tokens[0].id;
    local.primitiveSets[0].tokens.shift();
    remote.primitiveSets[0].tokens[0].description = "Remote edit";
    const first = mergeProjects(base, local, remote);
    expect(first.conflicts).toHaveLength(1);
    const resolved = mergeProjects(base, local, remote, { [first.conflicts[0].path]: "local" });
    expect(resolved.conflicts).toHaveLength(0);
    expect(resolved.data.primitiveSets[0].tokens.some((t) => t.id === id)).toBe(false);
  });
  it("merges independent additions and detects conflicting semantic mappings", () => {
    const base = seedProject(),
      local = structuredClone(base),
      remote = structuredClone(base);
    local.semantic.push({ id: "local", path: "local", type: "color", description: "" });
    remote.semantic.push({ id: "remote", path: "remote", type: "color", description: "" });
    const brand = base.brands[0].id,
      token = base.semantic[0].id;
    local.mappings[brand][token] = "{a}";
    remote.mappings[brand][token] = "{b}";
    const result = mergeProjects(base, local, remote);
    expect(result.data.semantic.map((t) => t.id)).toContain("local");
    expect(result.data.semantic.map((t) => t.id)).toContain("remote");
    expect(result.conflicts).toHaveLength(1);
  });
});
