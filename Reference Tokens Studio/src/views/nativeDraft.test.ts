import { TEAM_REPOSITORY as defaultRepository } from "../lib/sync/teamRepository";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readSnapshot } from "./nativeSnapshot";
import { applyEdits, draftKey, fileEdits, readEdits } from "./nativeDraft";
const a = "dtcg-tokens/a.json",
  b = "dtcg-tokens/b.json";
describe("repository draft recovery", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("restores only a well-formed cached snapshot for the selected token folder", () => {
    const snapshot = { head: "commit-a", files: { [a]: "{}" }, revisions: { [a]: "blob-a" } };
    const getItem = vi.fn(() => JSON.stringify(snapshot));
    vi.stubGlobal("localStorage", { getItem });
    expect(readSnapshot(defaultRepository)).toMatchObject(snapshot);
    getItem.mockReturnValue(JSON.stringify({ ...snapshot, files: { "other/a.json": "{}" } }));
    expect(readSnapshot(defaultRepository)).toBeUndefined();
    getItem.mockReturnValue('{"head":"commit-a","files":{}');
    expect(readSnapshot(defaultRepository)).toBeUndefined();
  });
  it("recovers edits and remote changes on different files", () => {
    const base = { [a]: "1", [b]: "2" };
    const edits = fileEdits(base, { ...base, [a]: "3" });
    expect(readEdits(JSON.stringify(edits), defaultRepository)).toEqual(edits);
    expect(applyEdits({ ...base, [b]: "4" }, edits)).toEqual({
      files: { [a]: "3", [b]: "4" },
      conflicts: [],
    });
  });
  it("requires a decision before replacing another author's file, including deletion", () => {
    const edits = fileEdits({ [a]: "1" }, {});
    expect(applyEdits({ [a]: "2" }, edits)).toEqual({ files: {}, conflicts: [a] });
    expect(applyEdits({}, edits)).toEqual({ files: {}, conflicts: [] });
  });
  it("scopes saved changes by repository, folder and branch", () => {
    expect(draftKey(defaultRepository)).not.toEqual(
      draftKey({ ...defaultRepository, branch: "feature" }),
    );
    expect(() =>
      readEdits(
        JSON.stringify({ "elsewhere/data.json": { from: null, to: "{}" } }),
        defaultRepository,
      ),
    ).toThrow();
  });
});
