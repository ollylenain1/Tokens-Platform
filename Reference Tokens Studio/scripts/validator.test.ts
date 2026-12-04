import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { seedProject } from "../src/data/seed";
import { encodeWorkspace, syncFiles } from "../src/lib/sync/document";

const temporary: string[] = [];
afterEach(() => {
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});
function fixture() {
  const directory = mkdtempSync(join(tmpdir(), "tokens-validator-test-"));
  temporary.push(directory);
  const data = seedProject();
  for (const [path, content] of Object.entries(syncFiles(data, "tokens"))) {
    const target = join(directory, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return { directory, data, file: join(directory, "tokens/workspace.json") };
}
function run(file: string, ...args: string[]) {
  return spawnSync(
    process.execPath,
    [resolve("dist-tools/validate-workspace.mjs"), file, ...args],
    { encoding: "utf8" },
  );
}
describe("packaged CI validator", () => {
  it("validates one native token file without reading neighbouring documents", () => {
    const { directory } = fixture();
    const file = join(directory, "tokens.json");
    writeFileSync(join(directory, "unrelated.json"), "invalid JSON");
    writeFileSync(
      file,
      JSON.stringify({
        color: { $type: "color", $value: { colorSpace: "srgb", components: [0.1, 0.2, 0.3] } },
      }),
    );
    const result = run(file);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("1 source tokens in 1 files");
    writeFileSync(file, JSON.stringify({ color: { $type: "color", $value: "{missing}" } }));
    expect(run(file).status).toBe(1);
    expect(run(file).stderr).toContain("Missing reference");
  });
  it("validates native palettes and modes and fails when one mode has a broken alias", () => {
    const directory = mkdtempSync(join(tmpdir(), "native-validator-test-"));
    temporary.push(directory);
    const files: Record<string, unknown> = {
      "tailwind/default.json": {
        color: { blue: { $type: "color", $value: { colorSpace: "srgb", components: [0, 0, 1] } } },
      },
      "neutral/neutral.json": { neutral: { $type: "color", $value: "{color.blue}" } },
      "mode/light.json": { surface: { $type: "color", $value: "{neutral}" } },
      "mode/dark.json": { surface: { $type: "color", $value: "{neutral}" } },
    };
    for (const [path, value] of Object.entries(files)) {
      mkdirSync(dirname(join(directory, path)), { recursive: true });
      writeFileSync(join(directory, path), JSON.stringify(value));
    }
    const valid = run(directory);
    expect(valid.status, valid.stderr).toBe(0);
    expect(valid.stdout).toContain("2 theme combinations");
    writeFileSync(
      join(directory, "mode/dark.json"),
      JSON.stringify({ surface: { $type: "color", $value: "{missing}" } }),
    );
    const invalid = run(directory);
    expect(invalid.status).toBe(1);
    expect(invalid.stderr).toContain("mode/dark.json");
    expect(invalid.stderr).toContain("Missing reference");
  });
  it("validates a complete generated repository outside the app checkout", () => {
    const { file } = fixture(),
      result = run(file, "--check-generated");
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("Valid workspace");
  });
  it("fails CI when a derived artifact differs from the canonical workspace", () => {
    const { directory, file } = fixture();
    writeFileSync(join(directory, "tokens/generated/northstar.css"), "/* stale */");
    const result = run(file, "--check-generated");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("Missing or outdated generated files");
    expect(result.stderr).toContain("northstar.css");
  });
  it("rejects broken aliases and malformed canonical documents", () => {
    const { file, data } = fixture();
    data.mappings.northstar[data.semantic[0].id] = "{missing.token}";
    writeFileSync(file, encodeWorkspace(data));
    expect(run(file).status).toBe(1);
    expect(run(file).stderr).toContain("missing.token");
    writeFileSync(file, "{}");
    expect(run(file).status).toBe(1);
    expect(run(file).stderr).toContain("Unsupported workspace format");
  });
});
