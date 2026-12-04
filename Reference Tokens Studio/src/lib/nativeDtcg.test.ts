import { describe, expect, it } from "vitest";
import {
  addNativeToken,
  deleteNativeToken,
  editNativeToken,
  listNativeTokens,
  renameNativeToken,
  resolveNativeTheme,
} from "./nativeDtcg";
import { nativeCodeExport, nativeFigmaExport, nativeThemeIssues } from "./nativeDelivery";
import { bulkNativeTokens } from "./nativeLifecycle";
import { changeNativeFile } from "./nativeFiles";

const color = { colorSpace: "srgb", components: [0.2, 0.4, 0.8], alpha: 1 };
const base = "dtcg-tokens/tailwind/default.json";
const light = "dtcg-tokens/mode/light.json";
const dark = "dtcg-tokens/mode/dark.json";
const leaf = (type: string, value: unknown) => ({ $type: type, $value: value });
function fixture(): Record<string, string> {
  return {
    [base]:
      JSON.stringify(
        {
          color: { blue: leaf("color", color) },
          size: leaf("dimension", { value: 1, unit: "rem" }),
          curve: leaf("cubicBezier", [0.4, 0, 0.2, 1]),
          font: leaf("fontFamily", ["Arial", "sans-serif"]),
          shadow: leaf("shadow", [
            {
              offsetX: { value: 0, unit: "px" },
              offsetY: { value: 1, unit: "px" },
              blur: { value: 3, unit: "px" },
              color: "{color.blue}",
            },
            {
              offsetX: { value: 0, unit: "px" },
              offsetY: { value: 2, unit: "px" },
              blur: { value: 8, unit: "px" },
              color: "{color.blue}",
              inset: true,
            },
          ]),
          typography: leaf("typography", {
            fontFamily: "{font}",
            fontSize: "{size}",
            fontWeight: 400,
            lineHeight: 1.5,
            letterSpacing: { value: 0, unit: "em" },
          }),
        },
        null,
        2,
      ) + "\n",
    [light]: JSON.stringify({ color: { primary: leaf("color", "{color.blue}") } }, null, 2) + "\n",
    [dark]: JSON.stringify({ color: { primary: leaf("color", "{color.blue}") } }, null, 2) + "\n",
  };
}
describe("native repository editing and delivery", () => {
  it("copies and renames complete source files without rewriting their contents", () => {
    const files = fixture();
    const copy = changeNativeFile(files, "dtcg-tokens", light, "copy", "mode/contrast.json");
    expect(copy["dtcg-tokens/mode/contrast.json"]).toBe(files[light]);
    const renamed = changeNativeFile(
      copy,
      "dtcg-tokens",
      "dtcg-tokens/mode/contrast.json",
      "rename",
      "mode/high contrast.json",
    );
    expect(renamed["dtcg-tokens/mode/high contrast.json"]).toBe(files[light]);
    expect(renamed).not.toHaveProperty("dtcg-tokens/mode/contrast.json");
    expect(
      changeNativeFile(renamed, "dtcg-tokens", "dtcg-tokens/mode/high contrast.json", "delete"),
    ).toEqual(files);
    expect(nativeThemeIssues(renamed)).toEqual([]);
  });
  it("blocks file deletion that breaks themes and refuses reserved paths and collisions", () => {
    const files = fixture();
    expect(() => changeNativeFile(files, "dtcg-tokens", base, "delete")).toThrow("used by a theme");
    for (const path of [
      "../outside.json",
      "workspace.json",
      "mode/light.json",
      "tailwind/default.json/child.json",
    ]) {
      expect(() => changeNativeFile(files, "dtcg-tokens", light, "copy", path)).toThrow();
    }
    expect(files).toEqual(fixture());
  });
  it("applies bulk lifecycle changes while preserving token values and unrelated source bytes", () => {
    const files = fixture();
    const selected = listNativeTokens(files, light);
    const next = bulkNativeTokens(files, selected, "deprecate", "Use color.foreground instead");
    expect(listNativeTokens(next, light)[0]).toMatchObject({
      deprecated: "Use color.foreground instead",
      value: selected[0].value,
    });
    expect(next[base]).toBe(files[base]);
    expect(next[dark]).toBe(files[dark]);
    expect(bulkNativeTokens(next, selected, "deprecate", "Use color.foreground instead")).toBe(
      next,
    );
    const active = bulkNativeTokens(next, selected, "reactivate");
    expect(listNativeTokens(active, light)[0].deprecated).toBe(false);
    expect(bulkNativeTokens(files, selected, "reactivate")).toBe(files);
  });
  it("builds bulk deletions atomically and reports aliases needing repair", () => {
    const files = fixture();
    const original = JSON.stringify(files);
    const tokens = listNativeTokens(files, base).filter(
      (t) => t.path === "color.blue" || t.path === "size",
    );
    expect(() =>
      bulkNativeTokens(files, [...tokens, { file: base, path: "missing" }], "delete"),
    ).toThrow("Missing");
    expect(JSON.stringify(files)).toBe(original);
    const next = bulkNativeTokens(files, tokens, "delete");
    expect(listNativeTokens(next, base).some((t) => t.path === "color.blue")).toBe(false);
    expect(nativeThemeIssues(next).join("\n")).toContain("Missing reference");
  });
  it("retains exact bytes for no-op edits and changes only the intended authored member", () => {
    const content =
      '\ufeff{\r\n "$extensions":{"vendor":{"number":1e2}},\r\n "color":{"$type":"color","blue":{"$value":{"colorSpace":"srgb","components":[.2,.4,.8],"alpha":1}}}\r\n}\r\n'.replace(
        "[.2,.4,.8]",
        "[0.2,0.4,0.8]",
      );
    const files = { [base]: content, [light]: '{"$description":"untouched metadata"}\n' };
    expect(editNativeToken(files, base, "color.blue", { value: color })).toBe(files);
    const next = editNativeToken(files, base, "color.blue", { value: "{color.other}" });
    expect(next[base]).toBe(content.replace(JSON.stringify(color), '"{color.other}"'));
    expect(next[light]).toBe(files[light]);
  });
  it("preserves metadata, inherited types and references through rename", () => {
    const files = fixture();
    const next = renameNativeToken(files, base, "color.blue", "palette.action");
    expect(resolveNativeTheme(next, [base, light]).issues).toEqual([]);
    expect(listNativeTokens(next, light)[0].value).toBe("{palette.action}");
    const renamed = listNativeTokens(next, base).find((t) => t.path === "palette.action");
    expect(renamed?.originalPath).toBe("color.blue");
    const again = renameNativeToken(next, base, "palette.action", "palette.brand");
    expect(
      listNativeTokens(again, base).find((t) => t.path === "palette.brand")?.originalPath,
    ).toBe("color.blue");
    const payload = nativeFigmaExport(again, [base, light], "repository").document;
    expect(payload.collections[0].variables.find((v) => v.name === "palette/brand")?.tokenId).toBe(
      "color.blue",
    );
  });
  it("keeps ambiguous layered aliases for review and handles create/delete without changing neighbours", () => {
    const files: Record<string, string> = {
      ...fixture(),
      ["dtcg-tokens/alternate.json"]: JSON.stringify({ color: { blue: leaf("color", color) } }),
    };
    const renamed = renameNativeToken(files, base, "color.blue", "color.brand");
    expect(renamed[light]).toBe(files[light]);
    let edited = addNativeToken(files, light, "space.button", {
      type: "dimension",
      value: { value: 4, unit: "px" },
    });
    edited = deleteNativeToken(edited, light, "space.button");
    expect(listNativeTokens(edited, light)).toEqual(listNativeTokens(files, light));
    expect(edited[base]).toBe(files[base]);
  });
  it("resolves composite references and generates CSS values with every shadow layer", () => {
    const files = fixture();
    expect(nativeThemeIssues(files)).toEqual([]);
    const { tokens, issues } = resolveNativeTheme(files, [base, light]);
    expect(issues).toEqual([]);
    expect(tokens.find((t) => t.path === "typography")?.value).toMatchObject({
      fontFamily: ["Arial", "sans-serif"],
      fontSize: { value: 1, unit: "rem" },
    });
    const [css, ts] = nativeCodeExport(files, [base, light]);
    expect(css.content).toContain("--curve: cubic-bezier(0.4, 0, 0.2, 1)");
    expect(css.content).toContain(", inset 0px 2px 8px");
    expect(css.content).toContain("--typography-letter-spacing: 0em");
    expect(ts.content).toContain('["color.primary"]');
    const figma = nativeFigmaExport(files, [base, light], "repository");
    expect(figma.skipped).toEqual([
      "curve (cubicBezier)",
      "shadow (shadow)",
      "typography (typography)",
    ]);
    expect(
      figma.document.collections[0].variables.find((v) => v.name === "color/primary")?.modes,
    ).toMatchObject({
      [JSON.stringify([base, light])]: { isAlias: true, aliasTarget: "color/blue" },
    });
  });
  it("reports cycles, missing references and type errors across all modes", () => {
    let files = fixture();
    files = editNativeToken(files, dark, "color.primary", { value: "{missing}" });
    expect(nativeThemeIssues(files).join("\n")).toContain("Missing reference");
    expect(() => nativeCodeExport(files, [base, dark])).toThrow("Missing reference");
    files = editNativeToken(files, base, "color.blue", { value: "{color.primary}" });
    expect(
      resolveNativeTheme(files, [base, light]).issues.some((i) => i.message.includes("cycle")),
    ).toBe(true);
    files = editNativeToken(fixture(), light, "color.primary", { value: "{size}" });
    expect(resolveNativeTheme(files, [base, light]).issues[0].message).toContain("expected color");
  });
  it("rejects duplicate JSON members and unsafe CSS, while retaining unknown token metadata", () => {
    expect(() =>
      listNativeTokens({ [base]: '{"a":{"$value":1,"$value":2,"$type":"number"}}' }),
    ).toThrow("Duplicate");
    const files = addNativeToken(fixture(), base, "invalidFont", {
      type: "fontFamily",
      value: "Arial; color:red",
    });
    expect(() => nativeCodeExport(files, [base, light])).toThrow("Invalid font family");
    expect(() =>
      addNativeToken(files, base, "color.blue.child", { type: "number", value: 1 }),
    ).toThrow();
  });
});
