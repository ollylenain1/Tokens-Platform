import { exportProject } from "./exportConfigurations";
import { brandContext, resolveValue, validateProject } from "./resolve";
import { brandSetIds, composedSet } from "./sets";
import { exportColor } from "./cssExport";
import {
  fromTokenDocument,
  mapTokenParts,
  tokenCssValue,
  valueObject,
  COMPOSITE_FIELDS,
} from "./tokenCatalog";
import type { CssExportOptions } from "./cssOptions";
import type { ThemeGroupSelection } from "./formatOptions";
import type { PrimitiveToken, ProjectData, TokenType, TokenValue } from "./types";
import type { ExportFile } from "./exporters";

export interface PreviewFile extends ExportFile {
  tokenCount?: number;
  group?: string;
}
export interface ExportOutput {
  files: PreviewFile[];
  problems: string[];
  warnings: string[];
  tokenCount: number;
}
export interface ExportTheme {
  id: string;
  name: string;
  folder: string;
  mode: string;
  tokens: PrimitiveToken[];
}
export const emptyOutput = (): ExportOutput => ({
  files: [],
  problems: [],
  warnings: [],
  tokenCount: 0,
});
export const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
export const own = (value: object, key: string) => Object.prototype.hasOwnProperty.call(value, key);
export const slug = (value: string) =>
  value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
export function baseName(value: string) {
  if (
    !/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(value) ||
    ["index", "functions", "package", "tokenTypes", "descriptions", "__meta__"].includes(value)
  )
    throw new Error(
      "Choose a base file name starting with a letter, using letters, numbers, dashes or underscores. Reserved names such as index cannot be used.",
    );
  return value;
}
export function collectThemes(
  source: ProjectData,
  themeId: string,
  groups: ThemeGroupSelection[] = [],
) {
  const expanded = exportProject(source, themeId),
    issues = validateProject(expanded);
  const themes: ExportTheme[] = [],
    problems: string[] = [],
    paths = new Set<string>();
  for (const selection of groups) {
    const available =
      selection.group === "brand"
        ? source.brands.map((b) => b.id)
        : ["base", ...(source.modes ?? []).map((m) => m.id)];
    if (!selection.options.length)
      throw new Error(`Select at least one ${selection.group} option.`);
    if (selection.options.some((id) => !available.includes(id)))
      throw new Error(`A selected ${selection.group} option is no longer available.`);
  }
  for (const brand of expanded.brands) {
    const original = source.brands.find((b) => b.id === (brand.sourceBrandId ?? brand.id))!;
    const mode = source.modes?.find((m) => `${original.id}--${m.id}` === brand.id);
    if (
      groups.some(
        (g) => !g.options.includes(g.group === "brand" ? original.id : (mode?.id ?? "base")),
      )
    )
      continue;
    const folder = slug(original.name) || slug(original.id),
      modeName = mode ? slug(mode.name) || slug(mode.id) : "base";
    const path = `${folder}/${modeName}`;
    if (paths.has(path))
      throw new Error(`File name collision: ${path}. Rename the conflicting brand or mode.`);
    paths.add(path);
    const errors = issues.filter((i) =>
      i.brandId ? i.brandId === brand.id : !i.setId || brandSetIds(brand).includes(i.setId),
    );
    if (errors.length) {
      problems.push(...errors.map((i) => `${brand.name} · ${i.path}: ${i.message}`));
      continue;
    }
    const context = brandContext(expanded, brand);
    const tokens = [
      ...(composedSet(expanded, brand)?.tokens ?? []),
      ...expanded.semantic.map((t) => ({ ...t, value: expanded.mappings[brand.id]?.[t.id] ?? "" })),
    ]
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((token) => {
        const result = resolveValue(context, token.value, token.type, [token.path]);
        if (result.error || result.value === null)
          throw new Error(`${token.path}: ${result.error?.message ?? "Unresolved value"}`);
        return { ...token, value: result.value };
      });
    themes.push({ id: brand.id, name: brand.name, folder, mode: modeName, tokens });
  }
  if (!themes.length && !problems.length) problems.push("No themes match this selection.");
  return { themes, problems: [...new Set(problems)] };
}
export function convertedValue(
  type: TokenType,
  raw: unknown,
  options: Pick<CssExportOptions, "colorSpace" | "gamut">,
): TokenValue {
  const value = fromTokenDocument(type, raw);
  return mapTokenParts(type, value, (kind, child) => {
    if (kind === "color") return exportColor(String(child), options);
    return child === value ? child : convertedValue(kind, child, options);
  }) as TokenValue;
}
export function cssObjectValue(type: TokenType, value: TokenValue): unknown {
  if (type === "typography" && valueObject(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, part]) => [
        key,
        COMPOSITE_FIELDS.typography?.[key]
          ? tokenCssValue(COMPOSITE_FIELDS.typography[key], part)
          : part,
      ]),
    );
  return tokenCssValue(type, value);
}
/** A null-prototype tree prevents special token names from changing prototypes. */
const treeBranches = new WeakSet<object>();
export function insertTree(root: Record<string, unknown>, keys: string[], value: unknown) {
  treeBranches.add(root);
  let node = root;
  for (const key of keys.slice(0, -1)) {
    if (!own(node, key)) {
      node[key] = Object.create(null);
      treeBranches.add(node[key] as object);
    }
    const next = node[key];
    if (!valueObject(next) || !treeBranches.has(next))
      throw new Error(`Token key collision: ${keys.join(".")}`);
    node = next;
  }
  const last = keys.at(-1)!;
  if (own(node, last)) throw new Error(`Token key collision: ${keys.join(".")}`);
  node[last] = value;
}
