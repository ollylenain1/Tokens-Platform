import { afterEach, describe, expect, it, vi } from "vitest";
import { seedProject } from "../../data/seed";
import { editNativeToken } from "../nativeDtcg";
import { configuredSyncFiles, encodeWorkspace } from "./document";
import { createNativeProvider } from "./nativeProvider";
import { createProvider } from "./provider";
import { TEAM_REPOSITORY } from "./teamRepository";
import { draftKey, readEdits } from "../../views/nativeDraft";
import { readSnapshot, snapshotKey } from "../../views/nativeSnapshot";
import type { SyncConfig } from "./types";

const config: SyncConfig = {
  ...TEAM_REPOSITORY,
  name: "Tokens",
  repository: "team/tokens",
  tokenPath: "tokens.json",
  storageMode: "file",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const source =
  JSON.stringify({
    color: {
      brand: { $type: "color", $value: { colorSpace: "srgb", components: [0.1, 0.2, 0.3] } },
    },
  }) + "\n";
const remoteFile = (content: string) => ({
  encoding: "base64",
  content: Buffer.from(content).toString("base64"),
  last_commit_id: "file-revision",
});

describe("single-file GitLab sync", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reads and edits just the selected DTCG file with a revision guard", async () => {
    const writes: any[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/repository/branches/main"))
        return json({ commit: { id: "head" } });
      if (url.pathname.endsWith("/repository/files/tokens.json")) {
        expect(url.searchParams.get("ref")).toBe("head");
        return json(remoteFile(source));
      }
      if (url.pathname.endsWith("/repository/commits") && init?.method === "POST") {
        writes.push(JSON.parse(String(init.body)));
        return json({ id: "new-head" });
      }
      throw new Error("Unexpected request: " + url.pathname);
    });
    const provider = createNativeProvider(config, "secret", fetcher);
    const snapshot = await provider.read();
    expect(snapshot.files).toEqual({ "tokens.json": source });
    const files = editNativeToken(snapshot.files, "tokens.json", "color.brand", {
      value: { colorSpace: "srgb", components: [0.4, 0.5, 0.6] },
    });
    expect(await provider.commit("main", snapshot, files, "Update brand")).toBe("new-head");
    expect(writes).toEqual([
      {
        branch: "main",
        commit_message: "Update brand",
        force: false,
        actions: [
          {
            action: "update",
            file_path: "tokens.json",
            content: files["tokens.json"],
            last_commit_id: "file-revision",
          },
        ],
      },
    ]);
    const count = fetcher.mock.calls.length;
    await expect(
      provider.commit("main", snapshot, { ...files, "other.json": "{}" }, "Wrong file"),
    ).rejects.toThrow("storage location");
    expect(fetcher).toHaveBeenCalledTimes(count);
  });

  it("allows an absent single token file to be created without touching other files", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.includes("/branches/")) return json({ commit: { id: "head" } });
      if (url.pathname.includes("/files/")) return json({}, 404);
      expect(JSON.parse(String(init?.body)).actions).toEqual([
        { action: "create", file_path: "tokens.json", content: source },
      ]);
      return json({ id: "created" });
    });
    const provider = createNativeProvider(config, "secret", fetcher);
    const snapshot = await provider.read();
    expect(snapshot.files).toEqual({});
    expect(
      await provider.commit("main", snapshot, { "tokens.json": source }, "Create tokens"),
    ).toBe("created");
  });

  it("stores a versioned workspace in exactly one configured file", async () => {
    const data = seedProject();
    const content = encodeWorkspace(data);
    expect(configuredSyncFiles(data, config)).toEqual({ "tokens.json": content });
    let posted: any;
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/repository/commits/v1.0.0")) return json({ id: "head" });
      if (url.pathname.includes("/branches/")) return json({ commit: { id: "head" } });
      if (url.pathname.endsWith("/repository/files/tokens.json")) {
        expect(url.searchParams.get("ref")).toBe("head");
        return json(remoteFile(content));
      }
      if (url.pathname.endsWith("/repository/commits") && init?.method === "GET") {
        expect(url.searchParams.get("path")).toBe("tokens.json");
        expect(url.searchParams.get("ref_name")).toBe("head");
        return json([]);
      }
      if (init?.method === "POST") {
        posted = JSON.parse(String(init.body));
        return json({ id: "next" });
      }
      throw new Error("Unexpected request");
    });
    const provider = createProvider(config, "secret", fetcher);
    const snapshot = await provider.readRevision("v1.0.0");
    expect(snapshot.data).toEqual(data);
    const changed = structuredClone(data);
    changed.semantic[0].description = "New description";
    await provider.commit("main", snapshot, changed, "Update description");
    expect(posted.actions).toEqual([
      {
        action: "update",
        file_path: "tokens.json",
        content: encodeWorkspace(changed),
        last_commit_id: "file-revision",
      },
    ]);
  });

  it("recovers single-file drafts and snapshots without accepting sibling paths", () => {
    const snapshot = {
      head: "head",
      files: { "tokens.json": source },
      revisions: { "tokens.json": "file-revision" },
    };
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key) => (key === snapshotKey(config) ? JSON.stringify(snapshot) : null)),
    });
    expect(readSnapshot(config)).toEqual(snapshot);
    const edits = { "tokens.json": { from: source, to: "{}" } };
    expect(readEdits(JSON.stringify(edits), config)).toEqual(edits);
    expect(() =>
      readEdits(JSON.stringify({ "tokens.json/child.json": { from: null, to: "{}" } }), config),
    ).toThrow();
    expect(draftKey({ ...config, name: "Renamed" })).toBe(draftKey(config));
  });
});
