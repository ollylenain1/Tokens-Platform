import { expandedThemes } from "./themes";
import { brandSetIds } from "./sets";
import type { ProjectData } from "./types";
import { readCssOptions, type CssExportOptions } from "./cssOptions";
import {
  readScssOptions,
  readTypeScriptOptions,
  type ScssExportOptions,
  type TypeScriptExportOptions,
} from "./formatOptions";

export type CodeFormat = "css" | "scss" | "typescript";
export type ExportFormat = CodeFormat | "raw" | "dtcg" | "figma";
export interface ExportConfiguration {
  id: string;
  name: string;
  format: CodeFormat;
  /** Empty means all combinations, including combinations added later. */
  themeId: string;
  css?: CssExportOptions;
  scss?: ScssExportOptions;
  typescript?: TypeScriptExportOptions;
}

export function exportProject(data: ProjectData, themeId: string): ProjectData {
  const expanded = expandedThemes(data);
  if (!themeId) return expanded;
  const brand = expanded.brands.find((item) => item.id === themeId);
  if (!brand) throw new Error("This theme is no longer available. Choose another theme.");
  return {
    ...expanded,
    brands: [brand],
    primitiveSets: expanded.primitiveSets.filter((set) => brandSetIds(brand).includes(set.id)),
    mappings: { [brand.id]: expanded.mappings[brand.id] ?? {} },
  };
}

export function parseExportConfigurations(text: string | null): ExportConfiguration[] {
  if (!text) return [];
  const parsed: unknown = JSON.parse(text);
  if (
    !Array.isArray(parsed) ||
    parsed.some(
      (item) =>
        !item ||
        typeof item.id !== "string" ||
        typeof item.name !== "string" ||
        !item.name.trim() ||
        typeof item.themeId !== "string" ||
        !["css", "scss", "typescript"].includes(item.format),
    ) ||
    new Set(parsed.map((item) => item.id)).size !== parsed.length
  ) {
    throw new Error("Saved export configurations could not be read.");
  }
  for (const item of parsed) {
    if (item.css !== undefined) readCssOptions(item.css);
    if (item.scss !== undefined) readScssOptions(item.scss);
    if (item.typescript !== undefined) readTypeScriptOptions(item.typescript);
  }
  return parsed;
}
