import { describe, expect, it, vi } from "vitest";
import { createNativeProvider, type NativeSnapshot } from "./nativeProvider";
import type { SyncConfig } from "./types";

const gitlab: SyncConfig = {
  provider: "gitlab",
  apiUrl: "https://gitlab.com/api/v4",
  repository: "team/design/tokens",
  branch: "main",
  tokenPath: "dtcg-tokens",
};
const filename = "dtcg-tokens/Semantics (Light)/colours.json";
const text = '\ufeff{\r\n  "$description": "Café ☀"\r\n}\r\n';
const base: NativeSnapshot = {
  head: "commit-A",
  files: { [filename]: text },
  revisions: { [filename]: "last-change" },
};
const response = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status });
const blob = (path: string, sha: string, mode = "100644") => ({ type: "blob", mode, path, sha });
const directory = (path: string, sha: string) => ({ type: "tree", mode: "040000", path, sha });
const encoded = (s: string) => Buffer.from(s, "utf8").toString("base64");

describe("native token repository access", () => {
  it("loads paginated token-folder history at an immutable GitLab revision", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      expect(url.searchParams.get("path")).toBe("dtcg-tokens");
      expect(url.searchParams.get("ref_name")).toBe("commit-A");
      expect(url.searchParams.get("page")).toBe("2");
      return response([
        {
          id: "commit-A",
          message: "Update accent",
          author_name: "Designer",
          created_at: "2026-12-03T10:00:00Z",
          web_url: "https://gitlab.com/team/design/tokens/-/commit/commit-A",
        },
      ]);
    });
    expect(await createNativeProvider(gitlab, "", fetcher).history("commit-A", 2)).toMatchObject([
      {
        id: "commit-A",
        message: "Update accent",
        author: "Designer",
        date: Date.parse("2026-12-03T10:00:00Z"),
      },
    ]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("reuses source bytes only after confirming the cached commit is still the branch head", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL) =>
      response({ commit: { id: base.head } }),
    );
    const provider = createNativeProvider(gitlab, "", fetcher);
    expect(await provider.read("main", base)).toBe(base);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(String(fetcher.mock.calls[0][0])).toContain("/repository/branches/main");
  });

  it("reports anonymous rate limits with an authentication recovery option", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response("{}", {
          status: 403,
          headers: { "ratelimit-remaining": "0", "ratelimit-reset": "1800000000" },
        }),
    );
    await expect(createNativeProvider(gitlab, "", fetcher).read()).rejects.toThrow(
      "connect with an access token",
    );
  });
  it("reads public GitLab files at one commit and forbids anonymous writes", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      expect(init?.method).toBe("GET");
      expect(new Headers(init?.headers).has("PRIVATE-TOKEN")).toBe(false);
      const path = url.pathname.replace("/api/v4/projects/team%2Fdesign%2Ftokens", "");
      if (!path)
        return response({
          default_branch: "main",
          permissions: { project_access: { access_level: 40 } },
        });
      if (path === "/repository/branches/main") return response({ commit: { id: base.head } });
      expect(url.searchParams.get("ref")).toBe(base.head);
      if (path === "/repository/tree")
        return response([
          blob(filename, "blob"),
          blob("dtcg-tokens/alias.json", "link", "120000"),
          blob("dtcg-tokens/notes.txt", "notes"),
          blob("dtcg-tokens/workspace.json", "workspace"),
        ]);
      if (path === "/repository/files/" + encodeURIComponent(filename))
        return response({
          content: encoded(text),
          encoding: "base64",
          last_commit_id: "last-change",
        });
      throw new Error("Unexpected request");
    });
    const provider = createNativeProvider(gitlab, "", fetcher);
    expect(await provider.identify()).toMatchObject({
      name: "Public reader",
      username: "guest",
      canWrite: false,
      defaultBranch: "main",
    });
    const snapshot = await provider.read();
    expect(snapshot.files).toEqual({ [filename]: text });
    expect(snapshot.revisions).toEqual({ [filename]: "last-change" });
    expect(snapshot.occupiedPaths).toContain("dtcg-tokens/alias.json");
    await expect(
      provider.commit("main", snapshot, { [filename]: "{}" }, "Guest edit"),
    ).rejects.toThrow("write-enabled");
    await expect(provider.createBranch("feature", base.head)).rejects.toThrow("write-enabled");
    await expect(provider.createReview("feature", "main", "Review", "")).rejects.toThrow(
      "write-enabled",
    );
    expect(fetcher).toHaveBeenCalledTimes(4);
  });
  it("rejects an incomplete source snapshot when a pinned file cannot be read", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.includes("/branches/")) return response({ commit: { id: base.head } });
      if (url.pathname.endsWith("/tree")) return response([blob(filename, "blob")]);
      return response({}, 404);
    });
    await expect(createNativeProvider(gitlab, "", fetcher).read()).rejects.toThrow(
      "could not be read",
    );
  });
  it("paginates GitLab trees, reads file revisions at the pinned SHA and guards changed files", async () => {
    const calls: { url: URL; init?: RequestInit }[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push({ url, init });
      expect(new Headers(init?.headers).get("PRIVATE-TOKEN")).toBe("credential");
      expect(url.pathname).toContain("team%2Fdesign%2Ftokens");
      if (url.pathname.includes("/branches/")) return response({ commit: { id: "commit-A" } });
      if (url.pathname.endsWith("/tree")) {
        expect(url.searchParams.get("ref")).toBe("commit-A");
        expect(url.searchParams.get("path")).toBe("dtcg-tokens");
        expect(url.searchParams.get("recursive")).toBe("true");
        if (url.searchParams.get("page") === "1")
          return response(
            Array.from({ length: 100 }, (_, i) => directory("dtcg-tokens/dir" + i, "d" + i)),
          );
        return response([blob(filename, "file"), blob("dtcg-tokens/keep.json", "other")]);
      }
      if (url.pathname.includes("/files/")) {
        expect(url.searchParams.get("ref")).toBe("commit-A");
        return response({
          content: encoded(text),
          encoding: "base64",
          last_commit_id: "change-id",
        });
      }
      return response({ id: "commit-B" });
    });
    const provider = createNativeProvider(gitlab, "credential", fetcher);
    const snapshot = await provider.read();
    expect(snapshot.files).toEqual({ [filename]: text, "dtcg-tokens/keep.json": text });
    expect(
      await provider.commit(
        "feature",
        snapshot,
        { ...snapshot.files, [filename]: "{}" },
        "Change one file",
      ),
    ).toBe("commit-B");
    const writes = calls.filter(({ init }) => init?.method !== "GET");
    expect(writes).toHaveLength(1);
    expect(JSON.parse(String(writes[0].init?.body))).toEqual({
      branch: "feature",
      commit_message: "Change one file",
      force: false,
      actions: [
        { action: "update", file_path: filename, content: "{}", last_commit_id: "change-id" },
      ],
    });
  });

  it("commits only changed source files in one guarded GitLab request", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.includes("/branches/")) return response({ commit: { id: base.head } });
      if (url.pathname.includes("/files/")) return response({}, 404);
      expect(url.pathname.endsWith("/repository/commits")).toBe(true);
      expect(JSON.parse(String(init?.body))).toEqual({
        branch: "colour",
        commit_message: "Edit",
        force: false,
        actions: [
          {
            action: "update",
            file_path: filename,
            content: "new content",
            last_commit_id: "last-change",
          },
          { action: "create", file_path: "dtcg-tokens/new.json", content: "{}" },
          {
            action: "delete",
            file_path: "dtcg-tokens/removed.json",
            last_commit_id: "remove-revision",
          },
        ],
      });
      return response({ id: "commit-B" });
    });
    const provider = createNativeProvider(gitlab, "credential", fetcher);
    expect(await provider.commit("colour", base, base.files, "Unchanged")).toBe(base.head);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(
      await provider.commit(
        "colour",
        {
          ...base,
          executablePaths: [filename],
          files: { ...base.files, "dtcg-tokens/removed.json": "{}" },
          revisions: { ...base.revisions, "dtcg-tokens/removed.json": "remove-revision" },
        },
        { [filename]: "new content", "dtcg-tokens/new.json": "{}" },
        "Edit",
      ),
    ).toBe("commit-B");
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("refuses stale branch heads before writing", async () => {
    const fetcher = vi.fn(async () => response({ commit: { id: "commit-B" } }));
    const provider = createNativeProvider(gitlab, "credential", fetcher);
    await expect(
      provider.commit("feature", base, { ...base.files, [filename]: "{}" }, "Edit"),
    ).rejects.toThrow("changed since");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects traversal, protected files and file/directory collisions before writing", async () => {
    const fetcher = vi.fn();
    const provider = createNativeProvider(gitlab, "credential", fetcher);
    for (const path of [
      "README.json",
      "dtcg-tokens/../README.json",
      "dtcg-tokens/workspace.json",
      "dtcg-tokens/.git/config.json",
      "dtcg-tokens/link/child.json",
      filename + "/child.json",
    ]) {
      await expect(
        provider.commit(
          "feature",
          { ...base, occupiedPaths: ["dtcg-tokens/link"] },
          { ...base.files, [path]: "{}" },
          "New set",
        ),
      ).rejects.toThrow();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});
