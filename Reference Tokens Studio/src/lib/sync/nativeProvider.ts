import { WORKSPACE_FILE } from "./document";
import { createProviderConnection } from "./provider";
import {
  SyncError,
  validateBranch,
  isStoragePath,
  type RemoteFile,
  type RemoteCommit,
  type SyncConfig,
  type SyncProvider,
} from "./types";

export interface NativeSnapshot {
  head: string;
  /** Original UTF-8 text, keyed by repository-relative paths. */
  files: Record<string, string>;
  /** GitLab last_commit_id. */
  revisions: Record<string, string>;
  executablePaths?: string[];
  /** Symlinks, submodules and other files that may not be replaced by a new directory. */
  occupiedPaths?: string[];
}

export interface NativeProvider extends Pick<
  SyncProvider,
  | "config"
  | "identify"
  | "branches"
  | "createBranch"
  | "reviews"
  | "createReview"
  | "releases"
  | "release"
> {
  read(branch?: string, cached?: NativeSnapshot): Promise<NativeSnapshot>;
  readRevision(revision: string): Promise<NativeSnapshot>;
  history(revision: string, page?: number): Promise<RemoteCommit[]>;
  commit(
    branch: string,
    base: NativeSnapshot,
    files: Record<string, string>,
    message: string,
  ): Promise<string>;
}

interface Entry {
  path: string;
  type: string;
  mode: string;
  id?: string;
}

export function createNativeProvider(
  input: SyncConfig,
  credential = "",
  transport: typeof fetch = fetch,
): NativeProvider {
  const { provider, root, request, pages, head, file, history, commitFiles } =
    createProviderConnection(input, credential, transport);
  const { config, identify, branches, createBranch, reviews, createReview, releases, release } =
    provider;
  const folder = config.tokenPath;
  const enc = encodeURIComponent;

  function inScope(path: string) {
    return (
      isStoragePath(config, path) &&
      !/[\\\x00-\x1f\x7f]/.test(path) &&
      path
        .split("/")
        .every((part) => part && part !== "." && part !== ".." && part.toLowerCase() !== ".git")
    );
  }

  function tokenPath(path: string) {
    return (
      inScope(path) &&
      /\.json$/i.test(path) &&
      (config.storageMode === "file" || path !== folder + "/" + WORKSPACE_FILE)
    );
  }

  async function read(branch = config.branch, cached?: NativeSnapshot): Promise<NativeSnapshot> {
    validateBranch(branch);
    const sha = await head(branch);
    if (cached?.head === sha) return cached;
    return readAt(sha);
  }

  async function readRevision(revision: string): Promise<NativeSnapshot> {
    const commit = await request(root + "/repository/commits/" + enc(revision));
    return readAt(commit.id);
  }

  async function readAt(sha: string): Promise<NativeSnapshot> {
    if (config.storageMode === "file") {
      const source = await file(config.tokenPath, sha);
      if (source && !source.revision)
        throw new SyncError("The token file has no revision. Pull again before editing.");
      return {
        head: sha,
        files: source ? { [config.tokenPath]: source.content } : {},
        revisions: source ? { [config.tokenPath]: source.revision } : {},
      };
    }
    const entries: Entry[] = await pages(
      root + "/repository/tree?path=" + enc(folder) + "&ref=" + enc(sha) + "&recursive=true",
    );
    const files: Record<string, string> = {};
    const revisions: Record<string, string> = {};
    const occupiedPaths: string[] = [];
    const executablePaths: string[] = [];
    const documents: Entry[] = [];
    for (const entry of entries) {
      if (!inScope(entry.path))
        throw new SyncError("The provider returned a path outside the selected token folder.");
      if (entry.type === "tree") continue;
      if (
        entry.type === "blob" &&
        ["100644", "100755"].includes(entry.mode) &&
        tokenPath(entry.path)
      ) {
        documents.push(entry);
        if (entry.mode === "100755") executablePaths.push(entry.path);
      } else {
        occupiedPaths.push(entry.path);
      }
    }
    documents.sort((a, b) => a.path.localeCompare(b.path));
    for (let i = 0; i < documents.length; i += 6) {
      const batch = documents.slice(i, i + 6);
      const contents = await Promise.all(
        batch.map(async (entry): Promise<RemoteFile> => {
          const result = await file(entry.path, sha);
          if (!result?.revision)
            throw new SyncError("The token file could not be read at the selected commit.");
          return result;
        }),
      );
      batch.forEach(({ path }, index) => {
        files[path] = contents[index].content;
        revisions[path] = contents[index].revision;
      });
    }
    return { head: sha, files, revisions, executablePaths, occupiedPaths };
  }

  async function commit(
    branch: string,
    base: NativeSnapshot,
    next: Record<string, string>,
    message: string,
  ) {
    const paths = [...Object.keys(base.files), ...Object.keys(next)];
    const occupied = new Set(base.occupiedPaths);
    for (const path of paths) {
      if (!tokenPath(path))
        throw new SyncError("Token files must be JSON files within the selected storage location.");
      const parts = path.split("/");
      for (let count = 1; count <= parts.length; count++) {
        const ancestor = parts.slice(0, count).join("/");
        if (
          occupied.has(ancestor) ||
          (ancestor !== path && (ancestor in next || ancestor in base.files))
        )
          throw new SyncError("A file already occupies this path in the repository: " + ancestor);
      }
    }
    const files: Record<string, RemoteFile> = {};
    for (const [path, content] of Object.entries(base.files)) {
      const revision = base.revisions[path];
      if (!revision)
        throw new SyncError("Pull the repository again to recover the missing file revision.");
      files[path] = { content, revision };
    }
    return commitFiles(branch, { head: base.head, files }, next, message);
  }

  return {
    config,
    identify,
    branches,
    createBranch,
    reviews,
    createReview,
    releases,
    release,
    read,
    readRevision,
    history: (revision, page) => history(revision, folder, page),
    commit,
  };
}
