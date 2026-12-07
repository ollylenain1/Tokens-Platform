export interface CssExportOptions {
  colorSpace: "as-authored" | "hex" | "rgb" | "hsl" | "oklch" | "display-p3";
  strategy: "class" | "data-attribute" | "root";
  classSeparator: string;
  prefix: string | null;
  casing: "kebab" | "snake" | "camel" | "pascal";
  separator: string | null;
  layers: boolean;
  rootSelector: string;
  sourceComments: boolean;
  gamut: "auto" | "srgb" | "display-p3";
  assetBaseUrl: string;
  descriptionComments: boolean;
  deprecationComments: boolean;
  minify: boolean;
}

export const DEFAULT_CSS_OPTIONS: CssExportOptions = {
  colorSpace: "as-authored",
  strategy: "class",
  classSeparator: "\\:",
  prefix: null,
  casing: "kebab",
  separator: null,
  layers: false,
  rootSelector: ":root",
  sourceComments: false,
  gamut: "auto",
  assetBaseUrl: "./",
  descriptionComments: false,
  deprecationComments: false,
  minify: false,
};

/** Only absent options (older configurations) are migrated to defaults. */
export function readCssOptions(value: unknown): CssExportOptions {
  if (value === undefined) return { ...DEFAULT_CSS_OPTIONS };
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid CSS export settings.");
  const options = { ...DEFAULT_CSS_OPTIONS, ...value };
  const enums = {
    colorSpace: ["as-authored", "hex", "rgb", "hsl", "oklch", "display-p3"],
    strategy: ["class", "data-attribute", "root"],
    casing: ["kebab", "snake", "camel", "pascal"],
    gamut: ["auto", "srgb", "display-p3"],
  };
  for (const [key, allowed] of Object.entries(enums))
    if (!allowed.includes(String(options[key as keyof CssExportOptions])))
      throw new Error(`Invalid CSS ${key}.`);
  for (const key of ["classSeparator", "rootSelector", "assetBaseUrl"] as const)
    if (typeof options[key] !== "string") throw new Error(`Invalid CSS ${key}.`);
  for (const key of ["prefix", "separator"] as const)
    if (options[key] !== null && typeof options[key] !== "string")
      throw new Error(`Invalid CSS ${key}.`);
  for (const key of [
    "layers",
    "sourceComments",
    "descriptionComments",
    "deprecationComments",
    "minify",
  ] as const)
    if (typeof options[key] !== "boolean") throw new Error(`Invalid CSS ${key}.`);
  return options;
}
