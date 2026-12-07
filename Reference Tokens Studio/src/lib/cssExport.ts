import { converter, formatCss, formatHex8, clampGamut } from "culori";
import { exportProject } from "./exportConfigurations";
import { brandContext, resolveValue, validateProject } from "./resolve";
import { composedSet, brandSetIds } from "./sets";
import {
  COMPOSITE_FIELDS,
  fromTokenDocument,
  isAlias,
  tokenCssValue,
  valueObject,
} from "./tokenCatalog";
import { readCssOptions, type CssExportOptions } from "./cssOptions";
import type { ExportFile } from "./exporters";
import type { ProjectData, TokenType, TokenValue } from "./types";

export interface CssExportFile extends ExportFile {
  tokenCount: number;
  theme: string;
}
export interface CssExportResult {
  files: CssExportFile[];
  problems: string[];
}

const slug = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
const comment = (text: string) => `/* ${text.replace(/\*\//g, "* /").replace(/[\r\n]+/g, " ")} */`;

export function cssVariableName(path: string, options: CssExportOptions): string {
  const words = path
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean);
  const segments = words.map((word, i) => {
    const lower = word.toLowerCase();
    return options.casing === "pascal" || (options.casing === "camel" && i > 0)
      ? lower[0].toUpperCase() + lower.slice(1)
      : lower;
  });
  const separator =
    options.separator ?? (options.casing === "kebab" ? "-" : options.casing === "snake" ? "_" : "");
  const name = (options.prefix ?? "") + segments.join(separator);
  if (!name || !/^[a-zA-Z0-9_-]+$/.test(name))
    throw new Error("Variable names must contain letters, numbers, dashes or underscores.");
  return name;
}

function validateOptions(options: CssExportOptions) {
  if (!/^(?:[a-zA-Z0-9_-]|\\[^a-zA-Z0-9\s])*?$/.test(options.classSeparator))
    throw new Error(
      "Use a class separator such as -, _ or \\: (escape punctuation with a backslash).",
    );
  if (!options.rootSelector.trim() || /[{};\n\r]|\/\*/.test(options.rootSelector))
    throw new Error("Enter a root selector without CSS declarations.");
  if (options.prefix !== null && !/^[a-zA-Z0-9_-]*$/.test(options.prefix))
    throw new Error("Prefix can contain letters, numbers, dashes and underscores.");
  if (options.separator !== null && !/^[-_]*$/.test(options.separator))
    throw new Error("Naming separator can contain dashes or underscores, or be empty.");
}

export function exportColor(
  value: string,
  options: Pick<CssExportOptions, "colorSpace" | "gamut">,
): string {
  if (options.colorSpace === "as-authored") return value;
  const mode = { hex: "rgb", rgb: "rgb", hsl: "hsl", oklch: "oklch", "display-p3": "p3" }[
    options.colorSpace
  ];
  const gamut =
    options.gamut === "auto"
      ? mode === "p3"
        ? "p3"
        : mode === "oklch"
          ? null
          : "rgb"
      : options.gamut === "srgb"
        ? "rgb"
        : "p3";
  const converted = converter(mode)(gamut ? clampGamut(gamut)(value)! : value);
  if (!converted) throw new Error(`Could not convert color: ${value}`);
  for (const key of Object.keys(converted))
    if (typeof converted[key] === "number")
      converted[key] = Math.round(Number(converted[key]) * 100000) / 100000;
  const result = options.colorSpace === "hex" ? formatHex8(converted) : formatCss(converted);
  if (!result) throw new Error(`Could not format color: ${value}`);
  return options.colorSpace === "hex" && result.endsWith("ff") ? result.slice(0, -2) : result;
}

/** Preserve typed aliases, including aliases nested inside composite tokens. */
function cssValue(type: TokenType, raw: unknown, options: CssExportOptions): string {
  if (isAlias(raw)) return `var(--${cssVariableName(raw.trim().slice(1, -1), options)})`;
  const value = fromTokenDocument(type, raw);
  const part = (kind: TokenType, entry: unknown) => cssValue(kind, entry, options);
  if (type === "color") return exportColor(tokenCssValue(type, value), options);
  if (type === "asset" && typeof value === "string") {
    const absolute = /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i.test(value);
    const joined =
      absolute || !options.assetBaseUrl
        ? value
        : `${options.assetBaseUrl.replace(/\/?$/, "/")}${value.replace(/^\.\//, "")}`;
    return tokenCssValue(type, joined);
  }
  if (type === "border" && valueObject(value))
    return `${part("dimension", value.width)} ${part("strokeStyle", value.style)} ${part("color", value.color)}`;
  if (type === "transition" && valueObject(value))
    return `${part("duration", value.duration)} ${part("cubicBezier", value.timingFunction)} ${part("duration", value.delay)}`;
  if (type === "shadow")
    return (Array.isArray(value) ? value : [value])
      .map((layer) => {
        if (isAlias(layer)) return part(type, layer);
        if (!valueObject(layer)) throw new Error("Invalid shadow layer.");
        return [
          layer.inset === true ? "inset" : "",
          part("dimension", layer.offsetX),
          part("dimension", layer.offsetY),
          part("dimension", layer.blur),
          part("dimension", layer.spread ?? "0px"),
          part("color", layer.color),
        ]
          .filter(Boolean)
          .join(" ");
      })
      .join(", ");
  if (type === "gradient" && Array.isArray(value))
    return `linear-gradient(180deg, ${value
      .map((stop) => {
        if (!valueObject(stop))
          throw new Error("Gradient stops must contain a color and position.");
        const position = isAlias(stop.position)
          ? `calc(${part("number", stop.position)} * 100%)`
          : `${Number(stop.position) * 100}%`;
        return `${part("color", stop.color)} ${position}`;
      })
      .join(", ")})`;
  return tokenCssValue(type, value);
}

/** Each file is a complete brand × mode, so references never depend on omitted files. */
export function cssExport(
  source: ProjectData,
  themeId: string,
  input: CssExportOptions,
): CssExportResult {
  const files: CssExportFile[] = [],
    problems: string[] = [];
  try {
    const options = readCssOptions(input);
    validateOptions(options);
    const data = exportProject(source, themeId);
    const issues = validateProject(data);
    const paths = new Set<string>();
    for (const brand of data.brands) {
      const original = source.brands.find((b) => b.id === (brand.sourceBrandId ?? brand.id))!;
      const mode = source.modes?.find((m) => `${original.id}--${m.id}` === brand.id);
      const brandSlug = slug(original.name) || slug(original.id);
      const modeSlug = mode ? slug(mode.name) || slug(mode.id) : "base";
      const path = `${brandSlug}/${modeSlug}.css`;
      if (paths.has(path))
        throw new Error(`File name collision: ${path}. Rename the conflicting brand or mode.`);
      paths.add(path);
      const themeIssues = issues.filter((issue) =>
        issue.brandId
          ? issue.brandId === brand.id
          : !issue.setId || brandSetIds(brand).includes(issue.setId),
      );
      if (themeIssues.length) {
        problems.push(
          ...themeIssues.map((issue) => `${brand.name} · ${issue.path}: ${issue.message}`),
        );
        continue;
      }
      try {
        const context = brandContext(data, brand);
        const tokens = [
          ...(composedSet(data, brand)?.tokens ?? []),
          ...data.semantic.map((token) => ({
            ...token,
            value: data.mappings[brand.id]?.[token.id] ?? "",
          })),
        ].sort((a, b) => a.path.localeCompare(b.path));
        const names = new Set<string>(),
          declarations: string[] = [];
        const push = (path: string, value: string) => {
          const name = cssVariableName(path, options);
          if (names.has(name)) throw new Error(`CSS name collision: --${name}`);
          names.add(name);
          declarations.push(`--${name}:${options.minify ? "" : " "}${value};`);
        };
        for (const token of tokens) {
          const resolved = resolveValue(context, token.value as TokenValue, token.type, [
            token.path,
          ]);
          if (resolved.error) throw new Error(`${token.path}: ${resolved.error.message}`);
          if (options.sourceComments)
            declarations.push(comment(`Source: ${brand.name} / ${token.path}`));
          if (options.descriptionComments && token.description)
            declarations.push(comment(token.description));
          if (options.deprecationComments && token.deprecated)
            declarations.push(
              comment(
                `@deprecated${typeof token.deprecated === "string" ? ` ${token.deprecated}` : ""}`,
              ),
            );
          if (token.type === "typography" && valueObject(resolved.value)) {
            const authored = fromTokenDocument(token.type, token.value);
            for (const [key, value] of Object.entries(resolved.value)) {
              const type = COMPOSITE_FIELDS.typography?.[key];
              if (!type) continue;
              const output = isAlias(authored)
                ? `var(--${cssVariableName(`${authored.trim().slice(1, -1)}.${key}`, options)})`
                : cssValue(type, valueObject(authored) ? authored[key] : value, options);
              push(`${token.path}.${key}`, output);
            }
          } else push(token.path, cssValue(token.type, token.value, options));
        }
        const sep = options.classSeparator;
        const selector =
          options.strategy === "root"
            ? options.rootSelector.trim()
            : options.strategy === "data-attribute"
              ? `[data-brand="${brandSlug}"]${mode ? `[data-mode="${modeSlug}"]` : ""}`
              : `.brand${sep}${brandSlug}${mode ? `.mode${sep}${modeSlug}` : ""}`;
        const css = options.minify
          ? `${selector}{${declarations.join("")}}`
          : `${selector} {\n${declarations.map((line) => `  ${line}`).join("\n")}\n}`;
        const content = options.layers
          ? options.minify
            ? `@layer tokens{${css}}`
            : `@layer tokens {\n${css
                .split("\n")
                .map((line) => `  ${line}`)
                .join("\n")}\n}\n`
          : css + (options.minify ? "" : "\n");
        files.push({ path, content, tokenCount: tokens.length, theme: brand.name });
      } catch (error) {
        problems.push(
          `${brand.name}: ${error instanceof Error ? error.message : "Could not generate CSS."}`,
        );
      }
    }
    if (!data.brands.length) problems.push("Add a brand in Themes to generate CSS files.");
  } catch (error) {
    return {
      files: [],
      problems: [error instanceof Error ? error.message : "Could not generate CSS."],
    };
  }
  return { files, problems: [...new Set(problems)] };
}
