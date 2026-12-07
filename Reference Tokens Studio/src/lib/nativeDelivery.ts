import {
  authoringType,
  isTokenType,
  tokenCssValue,
  fromTokenDocument,
  storageType,
} from "./tokenCatalog";
import { colorFromDocument, rgba, validColor } from "./colors";
import {
  listNativeTokens,
  resolveNativeTheme,
  type NativeFiles,
  type NativeToken,
} from "./nativeDtcg";

export function nativeThemeOptions(files: NativeFiles) {
  const paths = Object.keys(files).sort();
  const palettes = paths.filter((path) => /(?:^|\/)neutral\/[^/]+\.json$/i.test(path));
  const modes = paths.filter((path) => /(?:^|\/)mode\/[^/]+\.json$/i.test(path));
  const options = new Set([...palettes, ...modes]);
  return { base: paths.filter((path) => !options.has(path)), palettes, modes };
}

export function nativeThemeFiles(files: NativeFiles, palette: string, mode: string) {
  return [...nativeThemeOptions(files).base, palette, mode].filter(Boolean);
}

export function nativeThemeIssues(files: NativeFiles): string[] {
  const { palettes, modes } = nativeThemeOptions(files);
  const issues = new Set<string>();
  for (const palette of palettes.length ? palettes : [""]) {
    for (const mode of modes.length ? modes : [""]) {
      const result = resolveNativeTheme(files, nativeThemeFiles(files, palette, mode));
      for (const issue of result.issues) {
        issues.add(
          `${[palette, mode].filter(Boolean).join(" + ")} · ${issue.file} · ${issue.path}: ${issue.message}`,
        );
      }
    }
  }
  return [...issues];
}

function resolved(files: NativeFiles, layers: string[]) {
  if (!layers.length) throw new Error("Choose a token file for this theme.");
  const { tokens, issues } = resolveNativeTheme(files, layers);
  if (issues.length) throw new Error(issues.map((i) => `${i.path}: ${i.message}`).join("\n"));
  return tokens;
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected a token value object.");
  return value as Record<string, unknown>;
}

function numeric(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value))
    throw new Error("Expected a finite number.");
  return value;
}

function quantity(value: unknown, units: string[]) {
  const q = record(value);
  if (typeof q.unit !== "string" || !units.includes(q.unit)) throw new Error("Unsupported unit.");
  return `${numeric(q.value)}${q.unit}`;
}

function color(value: unknown) {
  if (typeof value !== "string") return colorFromDocument(value);
  if (!validColor(value) || /[;{}\r\n]/.test(value)) throw new Error("Invalid colour.");
  return value;
}

const lengthUnits = ["px", "rem", "em", "%"];
const genericFonts = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "emoji",
  "math",
  "fangsong",
]);

function family(value: unknown) {
  if (typeof value === "string") {
    if (!value.trim() || /[;{}()\\\r\n\u0000-\u001f]|\/\*/.test(value))
      throw new Error("Invalid font family.");
    return value;
  }
  if (!Array.isArray(value) || !value.length) throw new Error("Expected font families.");
  return value
    .map((name) => {
      if (typeof name !== "string" || !name || /[\r\n\u0000-\u001f]/.test(name))
        throw new Error("Invalid font family.");
      return genericFonts.has(name) ? name : JSON.stringify(name);
    })
    .join(", ");
}

function shadow(value: unknown) {
  const layers = Array.isArray(value) ? value : [value];
  if (!layers.length) throw new Error("Expected a shadow layer.");
  return layers
    .map((layer) => {
      const s = record(layer);
      return [
        s.inset === true ? "inset" : "",
        quantity(s.offsetX, lengthUnits),
        quantity(s.offsetY, lengthUnits),
        quantity(s.blur, lengthUnits),
        ...(s.spread === undefined ? [] : [quantity(s.spread, lengthUnits)]),
        color(s.color),
      ]
        .filter(Boolean)
        .join(" ");
    })
    .join(", ");
}

function scalarCss(type: string, value: unknown): string {
  switch (type) {
    case "color":
      return color(value);
    case "lineHeight":
      return typeof value === "number" ? String(numeric(value)) : quantity(value, lengthUnits);
    case "number":
      return String(numeric(value));
    case "fontWeight":
      if (typeof value === "string" && /^(normal|bold|[1-9]00)$/.test(value)) return value;
      return String(numeric(value));
    case "letterSpacing":
    case "dimension":
      return quantity(value, lengthUnits);
    case "duration":
      return quantity(value, ["s", "ms"]);
    case "fontFamily":
      return family(value);
    case "shadow":
      return shadow(value);
    case "cubicBezier":
      if (!Array.isArray(value) || value.length !== 4)
        throw new Error("Expected four control points.");
      if ([value[0], value[2]].some((x) => numeric(x) < 0 || x > 1))
        throw new Error("Bezier x coordinates must be between 0 and 1.");
      return `cubic-bezier(${value.map(numeric).join(", ")})`;
    default:
      if (isTokenType(type)) return tokenCssValue(type, value);
      throw new Error(`No CSS conversion for ${type}.`);
  }
}

const typographyTypes: Record<string, string> = {
  fontFamily: "fontFamily",
  fontSize: "dimension",
  fontWeight: "fontWeight",
  lineHeight: "lineHeight",
  letterSpacing: "letterSpacing",
};

function cssDeclarations(tokens: NativeToken[]) {
  const css = new Map<string, string>();
  function declare(path: string, type: string, value: unknown) {
    const name = path.replace(/[^a-zA-Z0-9_-]/g, "-");
    if (css.has(name)) throw new Error(`CSS name collision at ${name}.`);
    css.set(name, scalarCss(type, value));
  }
  for (const token of tokens) {
    try {
      if (token.type === "typography") {
        for (const [key, part] of Object.entries(record(token.value))) {
          const name = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
          declare(`${token.path}-${name}`, typographyTypes[key] ?? key, part);
        }
      } else declare(token.path, token.type, token.value);
    } catch (e) {
      throw new Error(`${token.path}: ${e instanceof Error ? e.message : e}`);
    }
  }
  return css;
}

export function nativeCssProperties(files: NativeFiles, orderedFiles: string[]) {
  return Object.fromEntries(
    Array.from(cssDeclarations(resolved(files, orderedFiles)), ([name, value]) => [
      "--" + name,
      value,
    ]),
  );
}

export function nativeCodeExport(files: NativeFiles, orderedFiles: string[]) {
  const tokens = resolved(files, orderedFiles);
  const css = cssDeclarations(tokens);
  const entries = tokens.map((t) => `  [${JSON.stringify(t.path)}]: ${JSON.stringify(t.value)},`);
  return [
    {
      path: "tokens.css",
      content: `:root {\n${Array.from(css, ([name, v]) => `  --${name}: ${v};`).join("\n")}\n}\n`,
    },
    {
      path: "tokens.ts",
      content: `export const tokens = {\n${entries.join("\n")}\n} as const;\nexport type TokenName = keyof typeof tokens;\n`,
    },
  ];
}

function figmaValue(
  token: NativeToken,
): { type: "COLOR" | "FLOAT" | "STRING" | "BOOLEAN"; value: unknown } | null {
  const type = authoringType(token.type, token.extensions);
  if (type === "boolean") return { type: "BOOLEAN", value: token.value };
  if (type && ["text", "textCase", "textDecoration", "asset"].includes(type))
    return { type: "STRING", value: token.value };
  if (type && storageType(type) === "dimension" && token.type !== "dimension")
    return figmaValue({ ...token, type: "dimension" });
  if (type === "opacity") return { type: "FLOAT", value: numeric(token.value) };
  switch (token.type) {
    case "color":
      return { type: "COLOR", value: rgba(color(token.value)) };
    case "number":
    case "lineHeight":
    case "fontWeight":
      if (typeof token.value !== "number") return null;
      return { type: "FLOAT", value: numeric(token.value) };
    case "dimension":
    case "duration": {
      const { value, unit } = record(token.value);
      const scales: Record<string, number> =
        token.type === "dimension" ? { px: 1, rem: 16 } : { ms: 1, s: 1000 };
      if (typeof unit !== "string" || !Object.prototype.hasOwnProperty.call(scales, unit))
        return null;
      return { type: "FLOAT", value: numeric(value) * scales[unit] };
    }
    case "fontFamily":
      return { type: "STRING", value: family(token.value) };
    default:
      return null;
  }
}

export function nativeFigmaExport(
  files: NativeFiles,
  orderedFiles: string[],
  source: string,
  revision = "draft",
) {
  const tokens = resolved(files, orderedFiles);
  const definitions = new Map<string, NativeToken>();
  for (const file of orderedFiles) {
    for (const t of listNativeTokens(files, file)) definitions.set(t.path, t);
  }
  const mode = JSON.stringify(orderedFiles);
  const modeLabel = orderedFiles
    .map((path) =>
      path
        .split("/")
        .pop()!
        .replace(/\.json$/i, ""),
    )
    .join(" / ");
  const collection = "repository-tokens";
  const skipped: string[] = [];
  const ids = new Set<string>();
  const variables = tokens.flatMap((t) => {
    const output = figmaValue(t);
    if (!output) {
      skipped.push(`${t.path} (${t.type})`);
      return [];
    }
    const raw = definitions.get(t.path)!;
    const id = raw.originalPath ?? t.path;
    if (ids.has(id)) throw new Error(`Duplicate Figma identity for ${t.path}.`);
    ids.add(id);
    const alias = typeof raw.value === "string" && /^\{([^{}]+)\}$/.exec(raw.value);
    const entry = alias
      ? {
          isAlias: true,
          value: output.value,
          aliasTarget: alias[1].split(".").join("/"),
          aliasTargetCollection: collection,
        }
      : { isAlias: false, value: output.value };
    return [
      {
        tokenId: id,
        name: t.path.split(".").join("/"),
        description: t.description,
        figmaType: output.type,
        modes: { [mode]: entry },
      },
    ];
  });
  return {
    skipped,
    document: {
      format: "tokens-platform-figma",
      schemaVersion: 1,
      source,
      revision,
      modeLabels: { [mode]: modeLabel },
      collections: [{ id: collection, name: "Repository tokens", modes: [mode], variables }],
      excluded: skipped,
    },
  };
}
