import type { ProjectData } from "../types";
import { decodeWorkspace, configuredSyncFiles, WORKSPACE_FILE } from "./document";
import {
  SyncError,
  validateBranch,
  validateConfig,
  type SyncConfig,
  type SyncProvider,
  type RemoteSnapshot,
  type RemoteFile,
  type RemoteCommit,
  type Review,
  type Release,
} from "./types";

const enc = encodeURIComponent;
export function decodeFileContent(value: string) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      Uint8Array.from(atob(value.replace(/\s/g, "")), (c) => c.charCodeAt(0)),
    );
  } catch {
    throw new SyncError("The provider returned a file that is not valid UTF-8.");
  }
}
const safeUrl = (value: unknown): string =>
  typeof value === "string" && /^https:\/\//.test(value) ? value : "";

/** Direct HTTPS provider client. The credential is captured in memory, never persisted. */
export function createProvider(
  input: SyncConfig,
  credential: string,
  transport: typeof fetch = fetch,
): SyncProvider {
  if (!credential.trim()) throw new Error("Enter an access token for the selected provider.");
  return createProviderConnection(input, credential, transport).provider;
}

export function createProviderConnection(
  input: SyncConfig,
  token: string,
  transport: typeof fetch,
) {
  const config = validateConfig(input);
  const credential = token.trim();
  const root = `/projects/${enc(config.repository)}`;
  const filePath =
    config.storageMode === "file" ? config.tokenPath : `${config.tokenPath}/${WORKSPACE_FILE}`;
  async function request<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
    if (!credential && method !== "GET")
      throw new SyncError(
        "Connect with a write-enabled access token to change this repository.",
        403,
      );
    let response: Response;
    try {
      response = await transport(`${config.apiUrl}${path}`, {
        method,
        redirect: "error",
        credentials: "omit",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          ...(credential && { "PRIVATE-TOKEN": credential }),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw new SyncError(
        "Could not reach the provider. Check your network, API URL and the host’s browser/CORS policy. Your draft is safe.",
      );
    }
    if (!response.ok) {
      if (
        response.status === 429 ||
        (response.status === 403 && response.headers.get("ratelimit-remaining") === "0")
      ) {
        const reset = Number(response.headers.get("ratelimit-reset"));
        const when = reset > 0 ? " after " + new Date(reset * 1000).toLocaleTimeString() : " later";
        throw new SyncError(
          "The provider API rate limit was reached. Retry" +
            when +
            (credential ? "." : " or connect with an access token.") +
            " Your draft is safe.",
          response.status,
        );
      }
      const messages: Record<number, string> = {
        400: "The provider rejected this change. Pull again and check the branch, token folder and request details.",
        401: "The access token was rejected or has expired. Reconnect with a valid token.",
        403: "The provider denied this operation. Check token permissions, branch protection and rate limits.",
        404: "The repository, branch or file was not found, or this token cannot access it.",
        409: "The repository changed or is empty. Pull again, or initialise it with a README on the provider.",
        422: "The provider rejected the update. Pull again and check branch protection or an existing branch/review/tag.",
        429: "The provider rate limit was reached. Wait before retrying.",
      };
      throw new SyncError(
        messages[response.status] ??
          `Provider request failed (${response.status}). Your draft is safe.`,
        response.status,
      );
    }
    return response.status === 204 ? (undefined as T) : response.json();
  }
  async function pages(path: string): Promise<any[]> {
    const result: any[] = [];
    for (let page = 1; page <= 100; page++) {
      const rows = await request<any[]>(
        `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      );
      result.push(...rows);
      if (rows.length < 100) return result;
    }
    throw new SyncError("The provider returned too many results. Narrow the repository scope.");
  }
  async function head(branch: string): Promise<string> {
    return (await request(`${root}/repository/branches/${enc(branch)}`)).commit.id;
  }
  async function file(path: string, ref: string): Promise<RemoteFile | null> {
    try {
      const value = await request(`${root}/repository/files/${enc(path)}?ref=${enc(ref)}`);
      if (value.encoding !== "base64" || typeof value.content !== "string")
        throw new SyncError("Token document is too large or is not a regular UTF-8 file.");
      return {
        content: decodeFileContent(value.content),
        revision: value.last_commit_id,
      };
    } catch (e) {
      if (e instanceof SyncError && e.status === 404) return null;
      throw e;
    }
  }
  async function history(branch: string, path = filePath, page = 1): Promise<RemoteCommit[]> {
    if (!Number.isInteger(page) || page < 1) throw new SyncError("Use a valid history page.");
    const rows = await request<any[]>(
      `${root}/repository/commits?ref_name=${enc(branch)}&path=${enc(path)}&per_page=30&page=${page}`,
    );
    return rows.map((c) => ({
      id: c.id,
      message: c.message,
      author: c.author_name,
      date: Date.parse(c.created_at),
      url: safeUrl(c.web_url),
    }));
  }
  function review(row: any): Review {
    return { title: row.title, url: safeUrl(row.web_url), state: row.state };
  }
  function releaseRow(row: any): Release {
    return {
      tag: row.tag_name,
      name: row.name,
      description: row.description ?? "",
      url: safeUrl(row._links?.self),
    };
  }
  async function readAt(sha: string): Promise<RemoteSnapshot> {
    const doc = await file(filePath, sha);
    const data = doc ? decodeWorkspace(doc.content) : null;
    const files: Record<string, RemoteFile> = {};
    if (doc) files[filePath] = doc;
    if (data) {
      const paths = Object.keys(configuredSyncFiles(data, config)).filter((p) => p !== filePath);
      for (let i = 0; i < paths.length; i += 6) {
        await Promise.all(
          paths.slice(i, i + 6).map(async (p) => {
            const f = await file(p, sha);
            if (f) files[p] = f;
          }),
        );
      }
    }
    return { head: sha, data, files, commits: await history(sha) };
  }
  async function tagCommit(tag: string): Promise<string | null> {
    let value;
    try {
      value = await request(`${root}/repository/tags/${enc(tag)}`);
    } catch (error) {
      if (error instanceof SyncError && error.status === 404) return null;
      throw error;
    }
    return value.commit.id;
  }
  async function pinReleaseTag(tag: string, sha: string) {
    const existing = await tagCommit(tag);
    if (existing && existing !== sha)
      throw new SyncError(
        `Tag ${tag} already points to a different commit. Choose a new version; existing tags are never moved.`,
      );
    if (!existing) {
      await request(`${root}/repository/tags`, "POST", { tag_name: tag, ref: sha });
      // Tag creation is conditional at the provider: a concurrent tag cannot be replaced.
      if ((await tagCommit(tag)) !== sha)
        throw new SyncError(
          "The version tag changed while preparing the release. Check the repository before retrying.",
        );
    }
  }
  async function commitFiles(
    branch: string,
    snapshot: Pick<RemoteSnapshot, "head" | "files">,
    next: Record<string, string>,
    message: string,
  ): Promise<string> {
    validateBranch(branch);
    if (!credential)
      throw new SyncError("Connect with a write-enabled access token to commit changes.", 403);
    if (!message.trim()) throw new Error("Enter a commit message.");
    if ((await head(branch)) !== snapshot.head)
      throw new SyncError(
        "This branch has changed since your last pull. Pull and review the merged changes before pushing.",
        409,
      );
    const writes = Object.entries(next).filter(
      ([p, content]) => snapshot.files[p]?.content !== content,
    );
    const removed = Object.keys(snapshot.files).filter((p) => !(p in next));
    if (!writes.length && !removed.length) return snapshot.head;
    // Refuse to overwrite unmanaged files during initialisation or when adding a set.
    for (const [path] of writes) {
      if (!snapshot.files[path] && (await file(path, snapshot.head)))
        throw new SyncError(
          `The file ${path} already exists outside this workspace. Import it or choose an empty token folder.`,
        );
    }
    // File revision guards protect each update/delete if HEAD advances after preflight.
    const actions = [
      ...writes.map(([path, content]) => ({
        action: snapshot.files[path] ? "update" : "create",
        file_path: path,
        content,
        ...(snapshot.files[path] ? { last_commit_id: snapshot.files[path].revision } : {}),
      })),
      ...removed.map((path) => ({
        action: "delete",
        file_path: path,
        last_commit_id: snapshot.files[path].revision,
      })),
    ];
    const commit = await request(`${root}/repository/commits`, "POST", {
      branch,
      commit_message: message,
      actions,
      force: false,
    });
    return commit.id;
  }
  const provider: SyncProvider = {
    config,
    async identify() {
      const user = credential
        ? await request("/user")
        : { name: "Public reader", username: "guest" };
      const repo = await request(root);
      const level = Math.max(
        repo.permissions?.project_access?.access_level ?? 0,
        repo.permissions?.group_access?.access_level ?? 0,
      );
      return {
        name: user.name || user.username,
        username: user.username,
        canWrite: !!credential && level >= 30,
        defaultBranch: repo.default_branch,
        webUrl: safeUrl(repo.web_url),
      };
    },
    async branches() {
      return (await pages(`${root}/repository/branches`)).map((b) => b.name);
    },
    async read(branch) {
      return readAt(await head(branch));
    },
    async readRevision(revision) {
      const commit = await request(`${root}/repository/commits/${enc(revision)}`);
      return readAt(commit.id);
    },
    async commit(branch, snapshot, data, message) {
      return commitFiles(branch, snapshot, configuredSyncFiles(data, config), message);
    },
    async createBranch(name, sha) {
      validateBranch(name);
      await request(`${root}/repository/branches`, "POST", { branch: name, ref: sha });
    },
    async reviews(branch) {
      const path = `${root}/merge_requests?state=opened&source_branch=${enc(branch)}`;
      return (await pages(path)).map(review);
    },
    async createReview(branch, target, title, description) {
      if (branch === target) throw new Error("Create a feature branch before requesting review.");
      return review(
        await request(`${root}/merge_requests`, "POST", {
          source_branch: branch,
          target_branch: target,
          title,
          description,
        }),
      );
    },
    async releases() {
      return (await pages(`${root}/releases`)).map(releaseRow);
    },
    async release(tag, sha, description) {
      if (!/^v?\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(tag))
        throw new Error("Use a version such as v1.0.0.");
      await pinReleaseTag(tag, sha);
      try {
        return releaseRow(
          await request(`${root}/releases`, "POST", {
            tag_name: tag,
            ref: sha,
            name: tag,
            description,
          }),
        );
      } catch (error) {
        throw new SyncError(
          `Tag ${tag} is pinned, but release creation did not complete. Check the provider for an existing release before retrying the same version. ${error instanceof Error ? error.message : "Provider request failed."}`,
        );
      }
    },
  };
  return { provider, root, request, pages, head, file, history, commitFiles };
}
