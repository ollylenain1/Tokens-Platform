import type { ProjectData } from "../types";

export interface SyncConfig {
  provider: "gitlab";
  /** Display name only; renaming a connection does not move its drafts. */
  name?: string;
  /** HTTPS API root: gitlab.com/api/v4, or a self-hosted equivalent. */
  apiUrl: string;
  repository: string;
  branch: string;
  tokenPath: string;
  /** Omitted on saved connections created before single-file sync. */
  storageMode?: "file" | "folder";
}
export interface RemoteIdentity {
  name: string;
  username: string;
  canWrite: boolean;
  defaultBranch: string;
  webUrl: string;
}
export interface RemoteCommit {
  id: string;
  message: string;
  author: string;
  date: number;
  url: string;
}
export interface RemoteFile {
  content: string;
  revision: string;
}
export interface RemoteSnapshot {
  head: string;
  data: ProjectData | null;
  files: Record<string, RemoteFile>;
  commits: RemoteCommit[];
}
export interface Review {
  title: string;
  url: string;
  state: string;
}
export interface Release {
  tag: string;
  name: string;
  description: string;
  url: string;
}
export interface SyncProvider {
  config: SyncConfig;
  identify(): Promise<RemoteIdentity>;
  branches(): Promise<string[]>;
  read(branch: string): Promise<RemoteSnapshot>;
  readRevision(revision: string): Promise<RemoteSnapshot>;
  commit(
    branch: string,
    snapshot: RemoteSnapshot,
    data: ProjectData,
    message: string,
  ): Promise<string>;
  createBranch(name: string, sha: string): Promise<void>;
  reviews(branch: string): Promise<Review[]>;
  createReview(branch: string, target: string, title: string, description: string): Promise<Review>;
  releases(): Promise<Release[]>;
  release(tag: string, sha: string, description: string): Promise<Release>;
}

export class SyncError extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
    this.name = "SyncError";
  }
}

export function validateConfig(config: SyncConfig): SyncConfig {
  if (!config || config.provider !== "gitlab")
    throw new Error("Only GitLab sync is supported. Configure a GitLab project to connect.");
  if (config.name !== undefined && typeof config.name !== "string")
    throw new Error("The connection name must be text.");
  const url = new URL(config.apiUrl);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("Use an HTTPS API URL without credentials, a query or fragment.");
  if (!/\/api\/v4\/?$/.test(url.pathname))
    throw new Error("Use a GitLab API URL ending in /api/v4.");
  const repository = config.repository.trim().replace(/\.git$/, "");
  if (
    !/^[\w.-]+(?:\/[\w.-]+)+$/.test(repository) ||
    repository.split("/").some((p) => p === "." || p === "..")
  )
    throw new Error("Enter a GitLab project path such as group/subgroup/design-tokens.");
  const tokenPath = config.tokenPath.trim().replace(/\/+$/, "");
  if (
    !tokenPath ||
    !/^[\w./-]+$/.test(tokenPath) ||
    tokenPath.startsWith("/") ||
    tokenPath.split("/").some((p) => !p || p === "." || p === ".." || p.startsWith("."))
  )
    throw new Error(
      "Use a repository-relative file or folder path without hidden or relative path segments.",
    );
  if (config.storageMode !== undefined && !["file", "folder"].includes(config.storageMode))
    throw new Error("Choose a file or folder storage location.");
  if (config.storageMode === "file" && !/\.json$/i.test(tokenPath))
    throw new Error("A token file path must end in .json.");
  validateBranch(config.branch);
  return { ...config, apiUrl: url.toString().replace(/\/$/, ""), repository, tokenPath };
}
export function validateBranch(branch: string) {
  if (["__proto__", "prototype", "constructor"].includes(branch))
    throw new Error("Use a different branch name.");
  if (
    !branch ||
    !/^[\w./-]+$/.test(branch) ||
    branch.startsWith("-") ||
    branch
      .split("/")
      .some((p) => !p || p.startsWith(".") || p.endsWith(".") || p.endsWith(".lock")) ||
    branch.includes("..")
  )
    throw new Error("Use a valid Git branch name, for example feature/new-colours.");
}
export function repositoryKey(config: SyncConfig): string {
  const parts = [config.provider, config.apiUrl, config.repository, config.tokenPath];
  if (config.storageMode === "file") parts.push("file");
  return JSON.stringify(parts);
}

export function isStoragePath(config: SyncConfig, path: string): boolean {
  return config.storageMode === "file"
    ? path === config.tokenPath
    : path.startsWith(config.tokenPath + "/");
}

export function storageFolder(config: SyncConfig): string {
  return config.storageMode === "file"
    ? config.tokenPath.split("/").slice(0, -1).join("/")
    : config.tokenPath;
}
