import { DEFAULT_CSS_OPTIONS, readCssOptions, type CssExportOptions } from "./cssOptions";

export interface ThemeGroupSelection {
  group: "brand" | "mode";
  options: string[];
}
export interface ScssExportOptions {
  colorSpace: CssExportOptions["colorSpace"];
  prefix: string | null;
  casing: CssExportOptions["casing"];
  separator: string | null;
  gamut: CssExportOptions["gamut"];
  emitVariables: boolean;
  default: boolean;
  themeGroups: ThemeGroupSelection[];
  outputStrategy: "partials" | "single-file";
  baseFileName: string;
}
export interface TypeScriptExportOptions {
  colorSpace: CssExportOptions["colorSpace"];
  leadingDigits: "quote" | "prefix";
  keyCasing: "camelCase" | "pascalCase" | "kebab-case" | "snake_case" | "as-authored";
  shapes: ("nested" | "flat")[];
  gamut: CssExportOptions["gamut"];
  values: "css-strings" | "native";
  includeDescriptions: boolean;
  numericKeys: boolean;
  includeTokenTypes: boolean;
  moduleFormat: "dual" | "esm" | "commonjs";
  emitDeclarations: boolean;
  emitPackageJson: boolean;
  themeGroups: ThemeGroupSelection[];
  outputStrategy: "by-type" | "by-theme" | "single-file";
  baseFileName: string;
}
export const DEFAULT_SCSS_OPTIONS: ScssExportOptions = {
  colorSpace: "as-authored",
  prefix: null,
  casing: "kebab",
  separator: null,
  gamut: "auto",
  emitVariables: true,
  default: true,
  themeGroups: [],
  outputStrategy: "partials",
  baseFileName: "tokens",
};
export const DEFAULT_TS_OPTIONS: TypeScriptExportOptions = {
  colorSpace: "hex",
  leadingDigits: "quote",
  keyCasing: "camelCase",
  shapes: ["nested"],
  gamut: "auto",
  values: "css-strings",
  includeDescriptions: true,
  numericKeys: true,
  includeTokenTypes: true,
  moduleFormat: "dual",
  emitDeclarations: true,
  emitPackageJson: true,
  themeGroups: [],
  outputStrategy: "by-type",
  baseFileName: "tokens",
};
function merge<T extends object>(defaults: T, input: unknown): T {
  if (input === undefined) return structuredClone(defaults);
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid export settings.");
  return { ...structuredClone(defaults), ...input };
}
function selection(value: unknown): asserts value is ThemeGroupSelection[] {
  if (
    !Array.isArray(value) ||
    value.some(
      (item) =>
        !item ||
        !["brand", "mode"].includes(item.group) ||
        !Array.isArray(item.options) ||
        item.options.some((id: unknown) => typeof id !== "string"),
    ) ||
    new Set(value.map((item) => item.group)).size !== value.length
  )
    throw new Error("Invalid theme group selection.");
}
function enumValue(value: string, allowed: string[]) {
  if (!allowed.includes(value)) throw new Error(`Unsupported export setting: ${value}`);
}
function booleans(value: object, keys: string[]) {
  for (const key of keys)
    if (typeof (value as Record<string, unknown>)[key] !== "boolean")
      throw new Error(`Invalid export setting: ${key}`);
}
export function readScssOptions(input?: unknown): ScssExportOptions {
  const value = merge(DEFAULT_SCSS_OPTIONS, input);
  readCssOptions({
    ...DEFAULT_CSS_OPTIONS,
    colorSpace: value.colorSpace,
    prefix: value.prefix,
    casing: value.casing,
    separator: value.separator,
    gamut: value.gamut,
  });
  enumValue(value.outputStrategy, ["partials", "single-file"]);
  booleans(value, ["emitVariables", "default"]);
  selection(value.themeGroups);
  if (typeof value.baseFileName !== "string") throw new Error("Invalid base file name.");
  return value;
}
export function readTypeScriptOptions(input?: unknown): TypeScriptExportOptions {
  const value = merge(DEFAULT_TS_OPTIONS, input);
  readCssOptions({ colorSpace: value.colorSpace, gamut: value.gamut });
  enumValue(value.leadingDigits, ["quote", "prefix"]);
  enumValue(value.keyCasing, [
    "camelCase",
    "pascalCase",
    "kebab-case",
    "snake_case",
    "as-authored",
  ]);
  enumValue(value.values, ["css-strings", "native"]);
  enumValue(value.moduleFormat, ["dual", "esm", "commonjs"]);
  enumValue(value.outputStrategy, ["by-type", "by-theme", "single-file"]);
  booleans(value, [
    "includeDescriptions",
    "numericKeys",
    "includeTokenTypes",
    "emitDeclarations",
    "emitPackageJson",
  ]);
  selection(value.themeGroups);
  if (
    !Array.isArray(value.shapes) ||
    value.shapes.some((shape) => !["nested", "flat"].includes(shape)) ||
    new Set(value.shapes).size !== value.shapes.length
  )
    throw new Error("Invalid output shapes.");
  if (typeof value.baseFileName !== "string") throw new Error("Invalid base file name.");
  return value;
}
