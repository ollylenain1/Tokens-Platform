import { describe, expect, it, vi } from "vitest";
import { createNativeProvider } from "./nativeProvider";
import { savedGitLabConfig, TEAM_REPOSITORY } from "./teamRepository";
import { validateConfig, type SyncConfig } from "./types";

describe("GitLab connection settings", () => {
  it("keeps old provider settings intact and does not send credentials to them", () => {
    const previous = {
      ...TEAM_REPOSITORY,
      provider: "github",
      apiUrl: "https://api.github.com",
      repository: "ollylenain1/tokens",
    };
    const original = JSON.stringify(previous);
    const transport = vi.fn();
    expect(() => createNativeProvider(previous as SyncConfig, "secret", transport)).toThrow(
      "Only GitLab",
    );
    expect(transport).not.toHaveBeenCalled();
    expect(savedGitLabConfig(previous)).toEqual(TEAM_REPOSITORY);
    expect(savedGitLabConfig(previous).repository).toBe("");
    expect(JSON.stringify(previous)).toBe(original);
  });

  it("restores GitLab subgroup projects and self-hosted API roots", () => {
    const saved = {
      ...TEAM_REPOSITORY,
      repository: " team/design/tokens.git ",
      apiUrl: "https://git.example.com/gitlab/api/v4/",
      branch: "feature/tokens",
    };
    expect(savedGitLabConfig(saved)).toEqual({
      ...saved,
      repository: "team/design/tokens",
      apiUrl: "https://git.example.com/gitlab/api/v4",
    });
  });

  it("requires an explicit project and a credential-free HTTPS GitLab API URL", () => {
    expect(() => validateConfig(TEAM_REPOSITORY)).toThrow("GitLab project");
    for (const apiUrl of [
      "https://api.github.com",
      "https://gitlab.com",
      "http://gitlab.com/api/v4",
      "https://secret@gitlab.com/api/v4",
    ]) {
      expect(() =>
        validateConfig({ ...TEAM_REPOSITORY, repository: "team/tokens", apiUrl }),
      ).toThrow();
    }
    expect(savedGitLabConfig(null)).toEqual(TEAM_REPOSITORY);
  });
});
