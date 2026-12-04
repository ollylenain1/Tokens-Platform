import { validateConfig, type SyncConfig } from "./types";

export interface GitLabSetup {
  name: string;
  repository: string;
  branch: string;
  tokenPath: string;
  baseUrl: string;
}

/** The public form accepts a host; only the client deals with the API suffix. */
export function gitLabApiUrl(baseUrl: string): string {
  const raw = baseUrl.trim() || "https://gitlab.com";
  const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : "https://" + raw);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("Use an HTTPS GitLab base URL without credentials, a query or fragment.");
  url.pathname = url.pathname.replace(/\/+$/, "").replace(/\/api\/v4$/, "") + "/api/v4";
  return url.toString().replace(/\/$/, "");
}

export function gitLabSetupFromConfig(config: SyncConfig): GitLabSetup {
  const baseUrl = config.apiUrl.replace(/\/api\/v4\/?$/, "");
  return {
    name: config.name ?? config.repository,
    repository: config.repository,
    branch: config.branch,
    tokenPath: config.tokenPath,
    baseUrl: baseUrl === "https://gitlab.com" ? "" : baseUrl,
  };
}

export function gitLabSetupConfig(setup: GitLabSetup): SyncConfig {
  if (!setup.name.trim()) throw new Error("Enter a name for this connection.");
  return validateConfig({
    provider: "gitlab",
    name: setup.name.trim(),
    apiUrl: gitLabApiUrl(setup.baseUrl),
    repository: setup.repository,
    branch: setup.branch.trim(),
    tokenPath: setup.tokenPath,
    storageMode: /\.json$/i.test(setup.tokenPath.trim()) ? "file" : "folder",
  });
}
