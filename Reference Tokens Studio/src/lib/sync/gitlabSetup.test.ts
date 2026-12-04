import { describe, it, expect } from "vitest";
import { gitLabApiUrl, gitLabSetupConfig, gitLabSetupFromConfig } from "./gitlabSetup";
import { repositoryKey } from "./types";
import { TEAM_REPOSITORY } from "./teamRepository";

const setup = {
  name: "Design tokens",
  repository: "team/design/tokens",
  branch: "main",
  tokenPath: "tokens",
  baseUrl: "",
};

describe("Tokens Studio-style GitLab setup", () => {
  it("accepts an optional base host, HTTPS base URL or existing API root", () => {
    expect(gitLabApiUrl("")).toBe("https://gitlab.com/api/v4");
    expect(gitLabApiUrl("gitlab.company.com")).toBe("https://gitlab.company.com/api/v4");
    expect(gitLabApiUrl("https://company.com/gitlab/")).toBe("https://company.com/gitlab/api/v4");
    expect(gitLabApiUrl("https://company.com/gitlab/api/v4/")).toBe(
      "https://company.com/gitlab/api/v4",
    );
    for (const value of [
      "http://gitlab.company.com",
      "https://secret@gitlab.com",
      "gitlab.com?token=secret",
      "gitlab.com/#fragment",
    ]) {
      expect(() => gitLabApiUrl(value)).toThrow();
    }
  });

  it("maps file and folder paths while keeping the credential out of saved config", () => {
    const folder = gitLabSetupConfig(setup);
    expect(folder).toMatchObject({
      name: "Design tokens",
      storageMode: "folder",
      tokenPath: "tokens",
      apiUrl: "https://gitlab.com/api/v4",
    });
    expect(gitLabSetupConfig({ ...setup, tokenPath: "brand/tokens.json" })).toMatchObject({
      storageMode: "file",
      tokenPath: "brand/tokens.json",
    });
    expect(Object.keys(folder).sort()).toEqual([
      "apiUrl",
      "branch",
      "name",
      "provider",
      "repository",
      "storageMode",
      "tokenPath",
    ]);
    expect(() => gitLabSetupConfig({ ...setup, name: " " })).toThrow("name");
    expect(() => gitLabSetupConfig({ ...setup, tokenPath: "../tokens.json" })).toThrow("path");
    expect(() =>
      gitLabSetupConfig({ ...setup, repository: "https://gitlab.com/team/tokens" }),
    ).toThrow("project path");
  });

  it("preserves existing folder draft keys and ignores connection nicknames in identity", () => {
    const old = { ...TEAM_REPOSITORY, repository: setup.repository, tokenPath: "tokens" };
    const current = gitLabSetupConfig(setup);
    expect(repositoryKey(old)).toBe(repositoryKey(current));
    expect(repositoryKey({ ...current, name: "Renamed" })).toBe(repositoryKey(current));
    expect(repositoryKey({ ...current, storageMode: "file" })).not.toBe(repositoryKey(current));
    expect(gitLabSetupFromConfig(old)).toEqual({ ...setup, name: setup.repository });
    const selfHosted = gitLabSetupConfig({ ...setup, baseUrl: "https://company.com/gitlab" });
    expect(gitLabSetupConfig(gitLabSetupFromConfig(selfHosted))).toEqual(selfHosted);
  });
});
