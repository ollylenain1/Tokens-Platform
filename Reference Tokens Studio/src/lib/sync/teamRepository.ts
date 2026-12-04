import { validateConfig, type SyncConfig } from "./types";

export const TEAM_REPOSITORY: SyncConfig = {
  provider: "gitlab",
  apiUrl: "https://gitlab.com/api/v4",
  repository: "",
  branch: "main",
  tokenPath: "dtcg-tokens",
};

/** Restore supported settings without reinterpreting another host's repository or removing drafts. */
export function savedGitLabConfig(value: unknown, fallback = TEAM_REPOSITORY): SyncConfig {
  try {
    return validateConfig(value as SyncConfig);
  } catch {
    return { ...fallback };
  }
}
