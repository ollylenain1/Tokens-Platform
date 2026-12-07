import { tokenCssValue, COMPOSITE_FIELDS, valueObject } from "./tokenCatalog";
import { composedSet, brandSetIds } from "./sets";
import type { ProjectData, TokenType, TokenValue } from "./types";
import { expandedThemes } from "./themes";
import { brandContext, resolveValue, validateProject } from "./resolve";
import { shadowToCss } from "./tokens";
import type { ExportFile } from "./exporters";

export function codeExport(
  source: ProjectData,
  format: "all" | "css" | "typescript" | "scss" = "all",
): ExportFile[] {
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
      // Sass treats underscores and hyphens as the same variable identifier.
      const identity = format === "scss" ? name.replace(/_/g, "-") : name;
      if (names.has(identity))
        throw new Error(`${format === "scss" ? "SCSS" : "CSS"} name collision: ${name}`);
      names.add(identity);
      const result = resolveValue(context, token.value, token.type, [token.path]);
      if (result.error || result.value === null)
        throw new Error(`${token.path}: ${result.error?.message}`);
      values[token.path] = token.type === "number" ? Number(result.value) : result.value;
      if (token.type === "typography" && valueObject(result.value)) {
        for (const [key, value] of Object.entries(result.value)) {
          const partType = COMPOSITE_FIELDS.typography?.[key];
          if (!partType) continue;
          const partName = `${name}-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
          const partIdentity = format === "scss" ? partName.replace(/_/g, "-") : partName;
          if (names.has(partIdentity))
            throw new Error(`${format === "scss" ? "SCSS" : "CSS"} name collision: ${partName}`);
          names.add(partIdentity);
          css.push(`  --${partName}: ${tokenCssValue(partType, value)};`);
        }
      } else css.push(`  --${name}: ${tokenCssValue(token.type, result.value)};`);
    }
    if (format === "all" || format === "css")
      files.push({
        path: `${brand.id}.css`,
        content: `/* Generated design tokens. Do not edit. */\n:root:not([data-theme]), [data-theme="${brand.id}"] {\n${css.join("\n")}\n}\n`,
      });
    if (format === "scss")
      files.push({
        path: `${brand.id}.scss`,
        content: `// Generated design tokens. Do not edit.\n${css.map((line) => line.replace(/^  --/, "$")).join("\n")}\n`,
      });
    if (format === "all" || format === "typescript")
      files.push({
        path: `${brand.id}.ts`,
        content: `// Generated design tokens. Do not edit.\nexport const tokens = ${JSON.stringify(values, null, 2)} as const;\nexport type TokenName = keyof typeof tokens;\n`,
      });
  }
  return files;
}
