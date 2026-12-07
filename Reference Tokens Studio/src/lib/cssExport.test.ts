import { describe, expect, it } from "vitest";
import { cssExport } from "./cssExport";
import { DEFAULT_CSS_OPTIONS, readCssOptions, type CssExportOptions } from "./cssOptions";
import { parseExportConfigurations } from "./exportConfigurations";
import type { ProjectData } from "./types";

function fixture(): ProjectData {
  return {
    primitiveSets: [
      {
        id: "core",
        name: "Core",
        tokens: [
          {
            id: "blue",
            path: "color.brandBlue",
            type: "color",
            value: "#0066ff80",
            description: "Brand blue",
          },
          { id: "black", path: "color.black", type: "color", value: "#000000", description: "" },
          { id: "space", path: "space.small", type: "dimension", value: "4px", description: "" },
          {
            id: "shadow",
            path: "shadow.raised",
            type: "shadow",
            value: {
              color: "{color.brandBlue}",
              offsetX: "0px",
              offsetY: "{space.small}",
              blur: "8px",
              spread: "0px",
            },
            description: "",
          },
        ],
      },
    ],
    semantic: [
      {
        id: "surface",
        path: "surface.background",
        type: "color",
        description: "Surface color",
        deprecated: "Use surface.canvas */ instead",
      },
    ],
    brands: [{ id: "brand", name: "Northstar", color: "#0066ff", primitiveSetId: "core" }],
    mappings: { brand: { surface: "{color.brandBlue}" } },
    modes: [{ id: "dark", name: "Dark", mappings: { brand: { surface: "{color.black}" } } }],
  };
}
function generate(options: Partial<CssExportOptions> = {}, source = fixture(), theme = "") {
  return cssExport(source, theme, { ...DEFAULT_CSS_OPTIONS, ...options });
}

describe("custom CSS exports", () => {
  it("generates complete brand/mode files with escaped class selectors and live aliases", () => {
    const source = fixture(),
      before = structuredClone(source);
    const result = generate({}, source);
    expect(result.problems).toEqual([]);
    expect(result.files.map((file) => file.path)).toEqual([
      "northstar/base.css",
      "northstar/dark.css",
    ]);
    expect(result.files[0].content).toContain(".brand\\:northstar {");
    expect(result.files[1].content).toContain(".brand\\:northstar.mode\\:dark {");
    expect(result.files[0].content).toContain("--surface-background: var(--color-brand-blue);");
    expect(result.files[1].content).toContain("--surface-background: var(--color-black);");
    expect(result.files[1].content).toContain("--color-black: #000000;");
    expect(result.files[0].tokenCount).toBe(5);
    expect(source).toEqual(before);
  });
  it("renames declarations and nested references consistently", () => {
    const result = generate({ prefix: "ds_", casing: "snake", classSeparator: "-" });
    expect(result.problems).toEqual([]);
    expect(result.files[0].content).toContain(
      "--ds_surface_background: var(--ds_color_brand_blue)",
    );
    expect(result.files[0].content).toContain(
      "--ds_shadow_raised: 0px var(--ds_space_small) 8px 0px var(--ds_color_brand_blue)",
    );
    expect(result.files[0].content).toContain(".brand-northstar");
    expect(generate({ casing: "camel" }).files[0].content).toContain(
      "--surfaceBackground: var(--colorBrandBlue)",
    );
    expect(generate({ casing: "pascal", separator: "_" }).files[0].content).toContain(
      "--Surface_Background: var(--Color_Brand_Blue)",
    );
  });
  it("supports scoped selectors, custom roots, layers, and a selected appearance", () => {
    const scoped = generate({ strategy: "data-attribute", layers: true }, fixture(), "brand--dark");
    expect(scoped.files).toHaveLength(1);
    expect(scoped.files[0].content).toContain(
      '@layer tokens {\n  [data-brand="northstar"][data-mode="dark"] {',
    );
    expect(generate({ strategy: "root", rootSelector: ":root, .app" }).files[0].content).toMatch(
      /^:root, \.app \{/,
    );
    expect(generate({}, fixture(), "missing").problems[0]).toContain("no longer available");
  });
  it("converts color spaces without losing alpha or rewriting aliases", () => {
    const converted = generate({ colorSpace: "oklch", gamut: "srgb" });
    expect(converted.problems).toEqual([]);
    expect(converted.files[0].content).toContain("--color-brand-blue: oklch(");
    expect(converted.files[0].content).toMatch(/\/ 0\.50196\)/);
    expect(converted.files[0].content).toContain("--surface-background: var(--color-brand-blue)");
    expect(generate({ colorSpace: "display-p3" }).files[0].content).toContain("color(display-p3 ");
    expect(generate({ colorSpace: "hex" }).files[0].content).toContain(
      "--color-brand-blue: #0066ff80",
    );
  });
  it("rejects variable and file-name collisions rather than dropping a value", () => {
    const source = fixture();
    source.primitiveSets[0].tokens.push({
      id: "collision",
      path: "color.brand-blue",
      type: "color",
      value: "#fff",
      description: "",
    });
    expect(generate({}, source).problems[0]).toContain("CSS name collision");
    expect(generate({}, source).files).toHaveLength(0);
    const duplicateMode = fixture();
    duplicateMode.modes!.push({ id: "another", name: "Dark", mappings: {} });
    const duplicate = generate({}, duplicateMode);
    expect(duplicate.problems[0]).toContain("File name collision");
    expect(duplicate.files).toHaveLength(0);
  });
  it("reports invalid references while keeping valid theme previews available", () => {
    const source = fixture();
    source.modes![0].mappings.brand.surface = "{missing.color}";
    const result = generate({}, source);
    expect(result.files.map((file) => file.path)).toEqual(["northstar/base.css"]);
    expect(result.problems.join(" ")).toContain("missing.color");
  });
  it("expands typography aliases into matching property references", () => {
    const source = fixture();
    source.primitiveSets[0].tokens.push(
      {
        id: "type",
        path: "type.body",
        type: "typography",
        value: {
          fontFamily: "Inter",
          fontSize: "16px",
          fontWeight: "400",
          letterSpacing: "0px",
          lineHeight: "1.5",
        },
        description: "",
      },
      {
        id: "alias",
        path: "type.label",
        type: "typography",
        value: "{type.body}",
        description: "",
      },
    );
    const result = generate({}, source);
    expect(result.problems).toEqual([]);
    expect(result.files[0].content).toContain('--type-body-font-family: "Inter";');
    expect(result.files[0].content).toContain(
      "--type-label-font-size: var(--type-body-font-size);",
    );
  });
  it("adds assets and comments safely, and minifies layout without changing text", () => {
    const source = fixture();
    source.primitiveSets[0].tokens.push(
      { id: "asset", path: "asset.logo", type: "asset", value: "./logo.svg", description: "" },
      {
        id: "text",
        path: "text.label",
        type: "text",
        value: "Hello;  world { }",
        description: "Keep   spaces",
      },
    );
    const result = generate(
      {
        assetBaseUrl: "https://example.com/assets/",
        sourceComments: true,
        descriptionComments: true,
        deprecationComments: true,
        minify: true,
      },
      source,
    );
    expect(result.problems).toEqual([]);
    expect(result.files[0].content).toContain('url("https://example.com/assets/logo.svg")');
    expect(result.files[0].content).toContain('"Hello;  world { }"');
    expect(result.files[0].content).toContain("/* @deprecated Use surface.canvas * / instead */");
    expect(result.files[0].content).toContain("/* Source: Northstar / Base / color.brandBlue */");
    expect(result.files[0].content).not.toContain("\n");
  });
  it("rejects malformed settings without emitting unsafe CSS", () => {
    expect(generate({ prefix: "bad;}" }).files).toEqual([]);
    expect(generate({ classSeparator: ":" }).problems[0]).toContain("class separator");
    expect(generate({ strategy: "root", rootSelector: ":root { color: red; }" }).files).toEqual([]);
    expect(() => readCssOptions({ minify: "true" })).toThrow();
    expect(() =>
      parseExportConfigurations(
        JSON.stringify([
          { id: "test", name: "css", themeId: "", format: "css", css: { colorSpace: "unknown" } },
        ]),
      ),
    ).toThrow();
    expect(readCssOptions(undefined)).toEqual(DEFAULT_CSS_OPTIONS);
  });
});
