import { composedSet, brandSetIds } from "./sets";
import type { ProjectData, TokenType, TokenValue } from "./types";
import { expandedThemes } from "./themes";
import { brandContext, resolveValue, validateProject } from "./resolve";
import { shadowToCss } from "./tokens";
import type { ExportFile } from "./exporters";

function cssValue(type: TokenType, value: TokenValue): string {
  if (typeof value !== "string") return shadowToCss(value);
  if (type === "fontFamily")
    return value
      .split(",")
      .map((v) => JSON.stringify(v.trim().replace(/^["']|["']$/g, "")))
      .join(", ");
  if (/[;{}\n\r]|\/\*/.test(value)) throw new Error("A token contains unsafe CSS syntax.");
  return value;
}
export function codeExport(source: ProjectData): ExportFile[] {
  const data = expandedThemes(source),
    issues = validateProject(data);
  if (issues.length)
    throw new Error(`Fix ${issues.length} validation issues before generating code.`);
  const files: ExportFile[] = [];
  for (const brand of data.brands) {
    const set = composedSet(data, brand),
      context = brandContext(data, brand);
    const tokens = [
      ...(set?.tokens ?? []),
      ...data.semantic.map((t) => ({ ...t, value: data.mappings[brand.id]?.[t.id] ?? "" })),
    ];
    const values: Record<string, unknown> = {},
      css: string[] = [],
      names = new Set<string>();
    for (const token of [...tokens].sort((a, b) => a.path.localeCompare(b.path))) {
      const name = token.path.replace(/[^a-zA-Z0-9_-]/g, "-");
      if (names.has(name)) throw new Error(`CSS name collision: ${name}`);
      names.add(name);
      const result = resolveValue(context, token.value, token.type, [token.path]);
      if (result.error || result.value === null)
        throw new Error(`${token.path}: ${result.error?.message}`);
      values[token.path] = token.type === "number" ? Number(result.value) : result.value;
      css.push(`  --${name}: ${cssValue(token.type, result.value)};`);
    }
    files.push({
      path: `${brand.id}.css`,
      content: `/* Generated design tokens. Do not edit. */\n:root:not([data-theme]), [data-theme="${brand.id}"] {\n${css.join("\n")}\n}\n`,
    });
    files.push({
      path: `${brand.id}.ts`,
      content: `// Generated design tokens. Do not edit.\nexport const tokens = ${JSON.stringify(values, null, 2)} as const;\nexport type TokenName = keyof typeof tokens;\n`,
    });
  }
  return files;
}
