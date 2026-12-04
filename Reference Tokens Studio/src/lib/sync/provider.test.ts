import { describe, it, expect, vi } from "vitest";
import { createProvider } from "./provider";
import { syncFiles } from "./document";
import { seedProject } from "../../data/seed";
import type { SyncConfig, RemoteSnapshot } from "./types";
const config: SyncConfig = {
  provider: "gitlab",
  apiUrl: "https://gitlab.com/api/v4",
  repository: "team/subgroup/tokens",
  branch: "main",
  tokenPath: "tokens",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
function snapshot(): RemoteSnapshot {
  const data = seedProject();
  return {
    head: "old-head",
    data,
    commits: [],
    files: Object.fromEntries(
      Object.entries(syncFiles(data, "tokens")).map(([p, content]) => [
        p,
        { content, revision: "file-revision" },
      ]),
    ),
  };
}
describe("provider guarded writes", () => {
  {
    const target = config;
    const tagResponse = (sha: string) => ({ commit: { id: sha } });
    it(`GitLab: creates a pinned tag before publishing and allows retry after partial failure`, async () => {
      let pinned: string | null = null,
        failed = false;
      const posts: { url: string; body: any }[] = [];
      const fetcher = vi.fn(async (url: any, init: any) => {
        if (init.method === "GET") return pinned ? json(tagResponse(pinned)) : json({}, 404);
        const body = JSON.parse(init.body);
        posts.push({ url, body });
        if (!url.endsWith("/releases")) {
          pinned = body.sha ?? body.ref;
          return json({});
        }
        if (!failed) {
          failed = true;
          return json({}, 503);
        }
        return json({
          tag_name: body.tag_name,
          name: body.name,
          html_url: "https://example.com/release",
          _links: { self: "https://example.com/release" },
        });
      });
      const provider = createProvider(target, "secret", fetcher);
      await expect(provider.release("v1.2.3", "approved-sha", "Notes")).rejects.toThrow(
        "is pinned",
      );
      expect(pinned).toBe("approved-sha");
      expect(posts[0].body).toEqual({ tag_name: "v1.2.3", ref: "approved-sha" });
      expect((await provider.release("v1.2.3", "approved-sha", "Notes")).tag).toBe("v1.2.3");
      expect(posts.filter((p) => !p.url.endsWith("/releases"))).toHaveLength(1);
    });
    it(`GitLab: refuses to release an existing tag from another commit`, async () => {
      const fetcher = vi.fn().mockResolvedValue(json(tagResponse("other-sha")));
      await expect(
        createProvider(target, "secret", fetcher).release("v1.2.3", "approved-sha", "Notes"),
      ).rejects.toThrow("different commit");
      expect(fetcher.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
    });
    it(`GitLab: sends the intended source and target branches for review`, async () => {
      const fetcher = vi.fn().mockResolvedValue(
        json({
          title: "Token update",
          state: "open",
          html_url: "https://example.com/review",
          web_url: "https://example.com/review",
        }),
      );
      const provider = createProvider(target, "secret", fetcher);
      await provider.createReview("feature/colours", "main", "Token update", "Review colours");
      expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({
        source_branch: "feature/colours",
        target_branch: "main",
        title: "Token update",
        description: "Review colours",
      });
      await expect(provider.createReview("main", "main", "Update", "")).rejects.toThrow(
        "feature branch",
      );
      expect(fetcher).toHaveBeenCalledTimes(1);
    });
  }
  it("resolves a release tag once and reads files at the pinned commit", async () => {
    const calls: string[] = [],
      data = seedProject(),
      content = syncFiles(data, "tokens")["tokens/workspace.json"];
    const fetcher = vi.fn(async (url: any) => {
      calls.push(url);
      if (url.endsWith("/commits/v1.0.0")) return json({ id: "release-sha" });
      if (url.includes("/files/tokens%2Fworkspace.json"))
        return json({
          encoding: "base64",
          content: Buffer.from(content).toString("base64"),
          last_commit_id: "file-revision",
        });
      if (url.includes("/files/")) return json({}, 404);
      if (url.includes("/commits?")) return json([]);
      throw new Error("Unexpected request");
    });
    const result = await createProvider(config, "secret", fetcher).readRevision("v1.0.0");
    expect(result.head).toBe("release-sha");
    expect(result.data).toEqual(data);
    expect(
      calls.filter((u) => u.includes("/files/")).every((u) => u.endsWith("?ref=release-sha")),
    ).toBe(true);
  });
  it("does not write if the branch advanced", async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ commit: { id: "new-head" } }));
    const p = createProvider(config, "secret", fetcher);
    await expect(p.commit("main", snapshot(), seedProject(), "Edit")).rejects.toThrow("changed");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("preserves the draft when GitLab rejects a concurrent file update", async () => {
    const fetcher = vi.fn(async (url: any, init: any) => {
      if (init.method === "POST") return json({}, 400);
      if (url.includes("/branches/")) return json({ commit: { id: "old-head" } });
      throw new Error("Unexpected request");
    });
    const s = snapshot(),
      data = structuredClone(s.data!);
    data.semantic[0].description = "Changed";
    const original = JSON.stringify(data);
    await expect(
      createProvider(config, "secret", fetcher).commit("main", s, data, "Edit"),
    ).rejects.toThrow("rejected");
    expect(JSON.stringify(data)).toBe(original);
  });
  it("sends GitLab atomic file revision guards and encodes subgroup paths", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetcher = vi.fn(async (url: any, init: any) => {
      calls.push({ url, init });
      return url.includes("/branches/")
        ? json({ commit: { id: "old-head" } })
        : json({ id: "new-commit" });
    });
    const c = {
        ...config,
        provider: "gitlab" as const,
        apiUrl: "https://gitlab.com/api/v4",
        repository: "team/subgroup/tokens",
      },
      s = snapshot(),
      data = structuredClone(s.data!);
    data.semantic[0].description = "Changed";
    await createProvider(c, "secret", fetcher).commit("main", s, data, "Edit");
    const post = calls.find((c) => c.init.method === "POST")!,
      body = JSON.parse(post.init.body as string);
    expect(post.url).toContain("team%2Fsubgroup%2Ftokens");
    expect(body.force).toBe(false);
    expect(
      body.actions.find((a: any) => a.file_path === "tokens/workspace.json").last_commit_id,
    ).toBe("file-revision");
  });
  it("does not replace unmanaged files on initialisation", async () => {
    const fetcher = vi.fn(async (url: any) =>
      url.includes("/branches/")
        ? json({ commit: { id: "old-head" } })
        : json({ content: btoa("existing"), encoding: "base64", last_commit_id: "existing" }),
    );
    const p = createProvider(config, "secret", fetcher);
    await expect(
      p.commit(
        "main",
        { head: "old-head", data: null, files: {}, commits: [] },
        seedProject(),
        "Initialise",
      ),
    ).rejects.toThrow("already exists");
    expect(fetcher.mock.calls).toHaveLength(2);
  });
  it("does not echo provider errors or credentials", async () => {
    const fetcher = vi.fn().mockResolvedValue(json({ message: "secret" }, 401));
    await expect(createProvider(config, "secret", fetcher).identify()).rejects.toThrow("expired");
    expect(() => createProvider({ ...config, apiUrl: "http://insecure.test" }, "secret")).toThrow(
      "HTTPS",
    );
  });
});
