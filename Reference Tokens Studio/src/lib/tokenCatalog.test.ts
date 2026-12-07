import { describe, expect, it } from "vitest";
import {
  TOKEN_TYPES,
  defaultTokenValue,
  tokenValueProblem,
  toTokenDocument,
  fromTokenDocument,
  storageType,
  typeExtensions,
  tokenCssValue,
  authoringType,
} from "./tokenCatalog";
import { importDocument } from "./importer";
import { primitiveDocument, figmaExport } from "./exporters";
import { decodeWorkspace, encodeWorkspace } from "./sync/document";
import { resolvePrimitive, setContext, validateProject } from "./resolve";
import { renamePrimitiveReferences, countPrimitiveReferences } from "./mutations";
import { codeExport } from "./codeExport";
import { nativeCodeExport, nativeFigmaExport } from "./nativeDelivery";
import { listNativeTokens, editNativeToken, resolveNativeTheme } from "./nativeDtcg";
import type { ProjectData, PrimitiveSet } from "./types";

function fixture(): ProjectData {
  return {
    primitiveSets: [
      {
        id: "base",
        name: "Base",
        tokens: TOKEN_TYPES.map((type) => ({
          id: type,
          path: `sample.${type}`,
          type,
          value: defaultTokenValue(type),
          description: "",
        })),
      },
    ],
    semantic: [],
    brands: [{ id: "brand", name: "Brand", color: "#000", primitiveSetId: "base" }],
    mappings: { brand: {} },
  };
}
describe("complete authoring type catalog", () => {
  it.each(TOKEN_TYPES)("validates, serializes, imports and resolves %s", (type) => {
    const value = defaultTokenValue(type);
    expect(tokenValueProblem(type, value)).toBeNull();
    const document = {
      token: {
        $type: storageType(type),
        $value: toTokenDocument(type, value),
        $extensions: typeExtensions(type),
      },
    };
    const imported = importDocument(JSON.stringify(document), "test.json").sets[0];
    expect(imported.tokens[0].type).toBe(type);
    expect(tokenValueProblem(type, imported.tokens[0].value)).toBeNull();
    expect(resolvePrimitive(setContext(imported), imported.tokens[0]).error).toBeNull();
  });
  it("round-trips structured values, false booleans and category metadata through workspace storage", () => {
    const data = fixture();
    data.primitiveSets[0].tokens.find((t) => t.type === "boolean")!.value = false;
    data.primitiveSets[0].tokens[0].extensions = {
      vendor: { secret: false },
      tokensPlatform: { category: "branding" },
    };
    expect(decodeWorkspace(encodeWorkspace(data))).toEqual(data);
    expect(validateProject(data)).toEqual([]);
    const imported = importDocument(
      JSON.stringify(primitiveDocument(data.primitiveSets[0])),
      "tokens.json",
    );
    expect(imported.sets[0].tokens.find((t) => t.type === "boolean")!.value).toBe(false);
    expect(imported.sets[0].tokens[0].extensions).toEqual(
      data.primitiveSets[0].tokens[0].extensions,
    );
  });
  it("resolves nested typed aliases, renames them and detects cycles and wrong types", () => {
    const data = fixture(),
      set = data.primitiveSets[0];
    const border = set.tokens.find((t) => t.type === "border")!;
    border.value = { color: "{sample.color}", width: "{sample.borderWidth}", style: "solid" };
    expect(resolvePrimitive(setContext(set), border).error).toBeNull();
    expect(countPrimitiveReferences(data, set.id, "sample.color")).toBe(1);
    const next = renamePrimitiveReferences(data, set.id, "sample.color", "renamed.color");
    expect(next.primitiveSets[0].tokens.find((t) => t.id === border.id)?.value).toEqual({
      ...(border.value as object),
      color: "{renamed.color}",
    });
    border.value = { color: "{sample.number}", width: "1px", style: "solid" };
    expect(resolvePrimitive(setContext(set), border).error?.kind).toBe("type");
    border.value = "{sample.border}";
    expect(resolvePrimitive(setContext(set), border).error?.kind).toBe("cycle");
  });
  it("rejects malformed values and constrained aliases", () => {
    for (const [type, value] of [
      ["boolean", "false"],
      ["opacity", 2],
      ["gradient", []],
      ["typography", {}],
      ["border", { color: "red", width: "bad", style: "solid" }],
      ["cubicBezier", [2, 0, 0, 1]],
      ["shadow", { color: "red", offsetX: "0px", offsetY: "0px", blur: "-1px", spread: "0px" }],
    ] as const)
      expect(tokenValueProblem(type, value)).not.toBeNull();
    const set: PrimitiveSet = {
      id: "s",
      name: "s",
      tokens: [
        { id: "a", path: "a", type: "number", value: "2", description: "" },
        { id: "b", path: "b", type: "opacity", value: "{a}", description: "" },
      ],
    };
    expect(resolvePrimitive(setContext(set), set.tokens[1]).error?.kind).toBe("invalid");
  });
  it("delivers every catalog type to code and reports Figma composites honestly", () => {
    const data = fixture();
    const files = codeExport(data);
    expect(files[0].content).toContain("linear-gradient(");
    expect(files[0].content).toContain("--sample-typography-font-size: 16px");
    expect(files[0].content).toContain("--sample-boolean: true");
    const figma = figmaExport(data, [], "modes");
    expect(
      figma.collections.flatMap((c) => c.variables).find((v) => v.type === "boolean")?.figmaType,
    ).toBe("BOOLEAN");
    expect(figma.excluded.some((t) => t.path === "sample.typography")).toBe(true);
  });
  it("keeps native metadata and source bytes while supporting the additional types", () => {
    const data = fixture();
    const content = JSON.stringify(primitiveDocument(data.primitiveSets[0]), null, 2) + "\n";
    const files = { "tokens.json": content, "untouched.json": "{ }\n" };
    expect(resolveNativeTheme(files, ["tokens.json"]).issues).toEqual([]);
    expect(nativeCodeExport(files, ["tokens.json"])[0].content).toContain("linear-gradient(");
    expect(
      nativeFigmaExport(files, ["tokens.json"], "test").document.collections[0].variables.find(
        (t) => t.name === "sample/boolean",
      )?.figmaType,
    ).toBe("BOOLEAN");
    const entry = listNativeTokens(files, "tokens.json").find(
      (t) => t.path === "sample.borderRadius",
    )!;
    expect(editNativeToken(files, entry.file, entry.path, { extensions: entry.extensions })).toBe(
      files,
    );
    const edited = editNativeToken(files, entry.file, entry.path, {
      extensions: { ...entry.extensions, vendor: { category: "test" } },
    });
    expect(edited["untouched.json"]).toBe(files["untouched.json"]);
    expect(listNativeTokens(edited, entry.file).find((t) => t.path === entry.path)?.value).toEqual(
      entry.value,
    );
  });
  it("keeps authoring labels and constraints when a native token uses a shared storage type", () => {
    const files = {
      "tokens.json": JSON.stringify({
        radius: {
          $type: "dimension",
          $value: { value: 8, unit: "px" },
          $extensions: typeExtensions("borderRadius"),
        },
        amount: { $type: "number", $value: 2 },
        fade: { $type: "number", $value: "{amount}", $extensions: typeExtensions("opacity") },
      }),
    };
    const radius = listNativeTokens(files, "tokens.json").find((t) => t.path === "radius")!;
    expect(authoringType(radius.type, radius.extensions)).toBe("borderRadius");
    expect(
      resolveNativeTheme(files, ["tokens.json"])
        .issues.map((i) => i.message)
        .join(" "),
    ).toContain("from 0 to 1");
  });
  it("reports relative letter spacing that cannot be represented as a Figma number", () => {
    const data = fixture();
    data.primitiveSets[0].tokens.find((t) => t.type === "letterSpacing")!.value = "0.1em";
    const figma = figmaExport(data, [], "modes");
    expect(figma.excluded.some((t) => t.path === "sample.letterSpacing")).toBe(true);
    expect(
      figma.collections.flatMap((c) => c.variables).some((v) => v.name === "sample/letterSpacing"),
    ).toBe(false);
  });
  it("encodes text and asset strings with CSS escapes without changing line breaks", () => {
    expect(tokenCssValue("text", 'a\nb"c\\d')).toBe('"a\\a b\\"c\\\\d"');
    expect(tokenCssValue("asset", '/logo".svg')).toBe('url("/logo\\".svg")');
    expect(tokenCssValue("text", "</style>")).toBe('"\\3c /style>"');
  });
});
