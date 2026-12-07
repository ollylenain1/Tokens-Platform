import { colorDocument, colorFromDocument, validColor } from "./colors";

/** Authoring labels are distinct from their portable DTCG storage types. */
export const TOKEN_CATALOG = {
  asset: { label: "Asset", kind: "asset", example: "/assets/logo.svg" },
  boolean: { label: "Boolean", kind: "boolean", example: "true" },
  border: { label: "Border", kind: "border", example: "" },
  borderRadius: { label: "Border Radius", kind: "dimension", example: "8px" },
  borderWidth: { label: "Border Width", kind: "dimension", example: "1px" },
  color: { label: "Color", kind: "color", example: "#000000" },
  cubicBezier: { label: "Cubic Bezier", kind: "cubicBezier", example: "[0.4, 0, 0.2, 1]" },
  dimension: { label: "Dimension", kind: "dimension", example: "8px" },
  duration: { label: "Duration", kind: "duration", example: "150ms" },
  fontFamily: { label: "Font Family", kind: "fontFamily", example: "Inter, sans-serif" },
  fontSize: { label: "Font Size", kind: "dimension", example: "16px" },
  fontWeight: { label: "Font Weight", kind: "fontWeight", example: "400" },
  gradient: { label: "Gradient", kind: "gradient", example: "" },
  letterSpacing: { label: "Letter Spacing", kind: "dimension", example: "0px" },
  lineHeight: { label: "Line Height", kind: "number", example: "1.5" },
  number: { label: "Number", kind: "number", example: "1" },
  opacity: { label: "Opacity", kind: "number", example: "0.5" },
  paragraphSpacing: { label: "Paragraph Spacing", kind: "dimension", example: "16px" },
  shadow: { label: "Shadow", kind: "shadow", example: "" },
  size: { label: "Size", kind: "dimension", example: "24px" },
  space: { label: "Space", kind: "dimension", example: "8px" },
  strokeStyle: { label: "Stroke Style", kind: "strokeStyle", example: "solid" },
  text: { label: "Text", kind: "text", example: "Your text" },
  textCase: { label: "Text Case", kind: "textCase", example: "uppercase" },
  textDecoration: { label: "Text Decoration", kind: "textDecoration", example: "none" },
  transition: { label: "Transition", kind: "transition", example: "" },
  typography: { label: "Typography", kind: "typography", example: "" },
} as const;
export type TokenType = keyof typeof TOKEN_CATALOG;
export type TokenValue = string | number | boolean | Record<string, unknown> | unknown[];
export const TOKEN_TYPES = Object.keys(TOKEN_CATALOG) as TokenType[];
export const TYPE_LABELS = Object.fromEntries(
  TOKEN_TYPES.map((type) => [type, TOKEN_CATALOG[type].label]),
) as Record<TokenType, string>;
export const isTokenType = (type: string): type is TokenType =>
  Object.prototype.hasOwnProperty.call(TOKEN_CATALOG, type);
export const valueObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
export const isAlias = (value: unknown): value is `{${string}}` =>
  typeof value === "string" && /^\{[^{}\s]+\}$/.test(value.trim());
export const storageType = (type: TokenType) => TOKEN_CATALOG[type].kind;
export const compatibleTypes = (a: string, b: string) =>
  a === b || (isTokenType(a) && isTokenType(b) && storageType(a) === storageType(b));
export const LEGACY_TYPES: Record<string, TokenType> = {
  fontFamilies: "fontFamily",
  fontWeights: "fontWeight",
  fontSizes: "fontSize",
  lineHeights: "lineHeight",
  boxShadow: "shadow",
  sizing: "size",
  spacing: "space",
};
export function authoringType(type: string, extensions?: unknown): TokenType | null {
  const meta =
    valueObject(extensions) && valueObject(extensions.tokensPlatform)
      ? extensions.tokensPlatform.authoringType
      : undefined;
  if (typeof meta === "string" && isTokenType(meta) && storageType(meta) === type) return meta;
  return isTokenType(type) ? type : (LEGACY_TYPES[type] ?? null);
}
export function typeExtensions(type: TokenType, extensions?: Record<string, unknown>) {
  const current = valueObject(extensions?.tokensPlatform) ? { ...extensions.tokensPlatform } : {};
  delete current.authoringType;
  if (storageType(type) !== type) current.authoringType = type;
  const next = { ...extensions };
  if (Object.keys(current).length) next.tokensPlatform = current;
  else delete next.tokensPlatform;
  return Object.keys(next).length ? next : undefined;
}

export const COMPOSITE_FIELDS: Partial<Record<TokenType, Record<string, TokenType>>> = {
  border: { color: "color", width: "dimension", style: "strokeStyle" },
  shadow: {
    color: "color",
    offsetX: "dimension",
    offsetY: "dimension",
    blur: "dimension",
    spread: "dimension",
  },
  transition: { duration: "duration", delay: "duration", timingFunction: "cubicBezier" },
  typography: {
    fontFamily: "fontFamily",
    fontSize: "dimension",
    fontWeight: "fontWeight",
    letterSpacing: "letterSpacing",
    lineHeight: "lineHeight",
  },
};
export const STROKE_STYLES = [
  "solid",
  "dashed",
  "dotted",
  "double",
  "groove",
  "ridge",
  "outset",
  "inset",
];
export const TEXT_CASES = ["none", "uppercase", "lowercase", "capitalize"];
export const TEXT_DECORATIONS = ["none", "underline", "overline", "line-through"];
export const WEIGHTS: Record<string, number> = {
  thin: 100,
  hairline: 100,
  "extra-light": 200,
  extralight: 200,
  light: 300,
  normal: 400,
  regular: 400,
  book: 400,
  medium: 500,
  "semi-bold": 600,
  semibold: 600,
  bold: 700,
  "extra-bold": 800,
  extrabold: 800,
  black: 900,
  heavy: 900,
};

export function defaultTokenValue(type: TokenType): TokenValue {
  switch (type) {
    case "boolean":
      return true;
    case "cubicBezier":
      return [0.4, 0, 0.2, 1];
    case "border":
      return { color: "#000000", width: "1px", style: "solid" };
    case "shadow":
      return { color: "#00000033", offsetX: "0px", offsetY: "4px", blur: "12px", spread: "0px" };
    case "transition":
      return { duration: "150ms", delay: "0ms", timingFunction: [0.4, 0, 0.2, 1] };
    case "typography":
      return {
        fontFamily: "Inter",
        fontSize: "16px",
        fontWeight: "400",
        letterSpacing: "0px",
        lineHeight: "1.5",
      };
    case "gradient":
      return [
        { color: "#000000", position: 0 },
        { color: "#ffffff", position: 1 },
      ];
    default:
      return TOKEN_CATALOG[type].example;
  }
}

function quantity(value: unknown, units: string[]): boolean {
  if (valueObject(value))
    return (
      typeof value.value === "number" &&
      Number.isFinite(value.value) &&
      units.includes(String(value.unit))
    );
  return (
    typeof value === "string" &&
    new RegExp(`^-?(?:\\d+|\\d*\\.\\d+)(?:${units.join("|")})$`).test(value.trim())
  );
}
function numeric(value: unknown) {
  return (
    (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) &&
    Number.isFinite(Number(value))
  );
}
function nonnegative(value: unknown) {
  return Number.parseFloat(valueObject(value) ? String(value.value) : String(value)) >= 0;
}

/** Validation accepts aliases at typed properties; resolution validates their final values again. */
export function tokenValueProblem(type: TokenType, value: unknown): string | null {
  if (isAlias(value)) return null;
  const label = TYPE_LABELS[type];
  const invalid = (detail: string) => `${label}: ${detail}`;
  const kind = storageType(type);
  if (kind === "dimension") {
    if (!quantity(value, type === "letterSpacing" ? ["px", "rem", "em", "%"] : ["px", "rem"]))
      return invalid("use a value with px or rem units.");
    if (["borderWidth", "borderRadius", "fontSize", "size"].includes(type) && !nonnegative(value))
      return invalid("must not be negative.");
    return null;
  }
  if (kind === "number") {
    if (!numeric(value)) return invalid("enter a finite number.");
    if (type === "opacity" && (Number(value) < 0 || Number(value) > 1))
      return invalid("use a number from 0 to 1.");
    if (type === "lineHeight" && Number(value) < 0) return invalid("must not be negative.");
    return null;
  }
  if (kind === "color") {
    try {
      return validColor(typeof value === "string" ? value : colorFromDocument(value))
        ? null
        : invalid("enter a valid CSS color.");
    } catch {
      return invalid("enter a valid color.");
    }
  }
  if (kind === "duration")
    return quantity(value, ["ms", "s"]) && nonnegative(value)
      ? null
      : invalid("use a non-negative duration in ms or s.");
  if (kind === "boolean")
    return typeof value === "boolean" ? null : invalid("choose true or false.");
  if (kind === "fontFamily")
    return (typeof value === "string" && !!value.trim()) ||
      (Array.isArray(value) &&
        value.length > 0 &&
        value.every((v) => typeof v === "string" && !!v.trim()))
      ? null
      : invalid("enter at least one font family.");
  if (kind === "fontWeight")
    return (numeric(value) && Number(value) >= 1 && Number(value) <= 1000) ||
      (typeof value === "string" &&
        Object.prototype.hasOwnProperty.call(WEIGHTS, value.toLowerCase()))
      ? null
      : invalid("use a weight from 1 to 1000 or a keyword such as bold.");
  if (kind === "cubicBezier")
    return Array.isArray(value) &&
      value.length === 4 &&
      value.every((v) => typeof v === "number" && Number.isFinite(v)) &&
      value[0] >= 0 &&
      value[0] <= 1 &&
      value[2] >= 0 &&
      value[2] <= 1
      ? null
      : invalid("enter four numbers; the first and third must be between 0 and 1.");
  if (kind === "strokeStyle") {
    if (typeof value === "string" && STROKE_STYLES.includes(value)) return null;
    if (
      valueObject(value) &&
      Array.isArray(value.dashArray) &&
      value.dashArray.length > 0 &&
      value.dashArray.every(
        (v) => !tokenValueProblem("dimension", v) && (isAlias(v) || nonnegative(v)),
      ) &&
      ["round", "butt", "square"].includes(String(value.lineCap))
    )
      return null;
    return invalid("choose a line style or provide dashArray and lineCap.");
  }
  if (kind === "textCase")
    return TEXT_CASES.includes(String(value))
      ? null
      : invalid("choose none, uppercase, lowercase or capitalize.");
  if (kind === "textDecoration")
    return TEXT_DECORATIONS.includes(String(value))
      ? null
      : invalid("choose a supported text decoration.");
  if (kind === "text") return typeof value === "string" ? null : invalid("enter text.");
  if (kind === "asset")
    return typeof value === "string" && !!value.trim()
      ? null
      : invalid("enter an asset URL or path.");
  if (kind === "gradient") {
    if (!Array.isArray(value) || value.length < 2) return invalid("add at least two color stops.");
    for (const stop of value) {
      if (isAlias(stop)) continue;
      if (!valueObject(stop)) return invalid("each stop needs a color and position.");
      const error = tokenValueProblem("color", stop.color);
      if (error) return error;
      if (
        !isAlias(stop.position) &&
        (!numeric(stop.position) || Number(stop.position) < 0 || Number(stop.position) > 1)
      )
        return invalid("stop positions must be between 0 and 1.");
    }
    return null;
  }
  const fields = COMPOSITE_FIELDS[type];
  if (fields) {
    const layers = type === "shadow" && Array.isArray(value) ? value : [value];
    if (!layers.length) return invalid("add at least one layer.");
    for (const layer of layers) {
      if (isAlias(layer)) continue;
      if (!valueObject(layer)) return invalid("enter a composite value.");
      for (const [key, fieldType] of Object.entries(fields)) {
        if (type === "shadow" && key === "spread" && layer[key] === undefined) continue;
        const error = tokenValueProblem(fieldType, layer[key]);
        if (error) return `${key} — ${error}`;
      }
      if (type === "shadow" && layer.inset !== undefined && typeof layer.inset !== "boolean")
        return invalid("inset must be true or false.");
      if (type === "shadow" && !isAlias(layer.blur) && !nonnegative(layer.blur))
        return invalid("blur must not be negative.");
    }
    return null;
  }
  return invalid("unsupported value.");
}

/** Traverse typed members without losing extra authored metadata. */
export function mapTokenParts(
  type: TokenType,
  value: unknown,
  map: (type: TokenType, value: unknown) => unknown,
): unknown {
  if (isAlias(value)) return map(type, value);
  if (type === "shadow" && Array.isArray(value))
    return value.map((layer) => mapTokenParts(type, layer, map));
  if (type === "gradient" && Array.isArray(value))
    return value.map((stop) =>
      valueObject(stop)
        ? { ...stop, color: map("color", stop.color), position: map("number", stop.position) }
        : map("gradient", stop),
    );
  if (type === "strokeStyle" && valueObject(value) && Array.isArray(value.dashArray))
    return { ...value, dashArray: value.dashArray.map((v) => map("dimension", v)) };
  const fields = COMPOSITE_FIELDS[type];
  if (fields && valueObject(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, part]) => [
        key,
        fields[key] ? map(fields[key], part) : part,
      ]),
    );
  return map(type, value);
}

export function fromTokenDocument(type: TokenType, value: unknown): TokenValue {
  const scalar = (kind: TokenType, part: unknown): unknown => {
    if (isAlias(part)) return part;
    if (kind === "color" && valueObject(part)) return colorFromDocument(part);
    if (
      (storageType(kind) === "dimension" || kind === "duration") &&
      valueObject(part) &&
      typeof part.value === "number" &&
      typeof part.unit === "string"
    )
      return `${part.value}${part.unit}`;
    if (storageType(kind) === "number" || kind === "fontWeight")
      return typeof part === "number" ? String(part) : part;
    return part;
  };
  return mapTokenParts(type, value, (kind, part) =>
    COMPOSITE_FIELDS[kind] && kind !== type ? fromTokenDocument(kind, part) : scalar(kind, part),
  ) as TokenValue;
}

export function toTokenDocument(type: TokenType, value: unknown): unknown {
  return mapTokenParts(type, value, (kind, part) => {
    if (isAlias(part)) return part;
    if (COMPOSITE_FIELDS[kind] && kind !== type) return toTokenDocument(kind, part);
    if (kind === "color" && typeof part === "string" && validColor(part))
      return colorDocument(part);
    if ((storageType(kind) === "dimension" || kind === "duration") && typeof part === "string") {
      const match = /^(-?(?:\d+|\d*\.\d+))(px|rem|em|%|ms|s)$/.exec(part.trim());
      return match ? { value: Number(match[1]), unit: match[2] } : part;
    }
    if ((storageType(kind) === "number" || kind === "fontWeight") && numeric(part))
      return Number(part);
    if (kind === "fontFamily" && typeof part === "string" && part.includes(","))
      return part.split(",").map((v) => v.trim().replace(/^["']|["']$/g, ""));
    return part;
  });
}

export function referencedPaths(value: unknown): string[] {
  if (isAlias(value)) return [value.trim().slice(1, -1)];
  if (Array.isArray(value)) return value.flatMap(referencedPaths);
  if (valueObject(value)) return Object.values(value).flatMap(referencedPaths);
  return [];
}

function cssString(value: string): string {
  return (
    '"' +
    value.replace(/["\\\x00-\x1f\x7f<]/g, (character) =>
      character === '"' || character === "\\"
        ? "\\" + character
        : "\\" + character.charCodeAt(0).toString(16) + " ",
    ) +
    '"'
  );
}

export function tokenCssValue(type: TokenType, value: unknown): string {
  const raw = fromTokenDocument(type, value);
  const kind = storageType(type);
  let result: string;
  if (type === "shadow") {
    const layers = Array.isArray(raw) ? raw : [raw];
    result = layers
      .map((layer) => {
        if (!valueObject(layer)) throw new Error("Invalid shadow layer.");
        return [
          layer.inset === true ? "inset" : "",
          layer.offsetX,
          layer.offsetY,
          layer.blur,
          layer.spread ?? "0px",
          layer.color,
        ]
          .filter((v) => v !== "")
          .join(" ");
      })
      .join(", ");
  } else if (type === "gradient" && Array.isArray(raw)) {
    result = `linear-gradient(180deg, ${raw
      .map((stop) => {
        if (!valueObject(stop)) throw new Error("Unresolved gradient stop.");
        return `${stop.color} ${Number(stop.position) * 100}%`;
      })
      .join(", ")})`;
  } else if (type === "border" && valueObject(raw))
    result = `${raw.width} ${tokenCssValue("strokeStyle", raw.style)} ${raw.color}`;
  else if (type === "transition" && valueObject(raw))
    result = `${raw.duration} ${tokenCssValue("cubicBezier", raw.timingFunction)} ${raw.delay}`;
  else if (type === "cubicBezier" && Array.isArray(raw)) result = `cubic-bezier(${raw.join(", ")})`;
  else if (type === "strokeStyle" && valueObject(raw)) result = "dashed";
  else if (type === "fontFamily")
    result = (Array.isArray(raw) ? raw : String(raw).split(","))
      .map((v) =>
        JSON.stringify(
          String(v)
            .trim()
            .replace(/^["']|["']$/g, ""),
        ),
      )
      .join(", ");
  else if (kind === "text" || kind === "asset")
    return kind === "asset" ? `url(${cssString(String(raw))})` : cssString(String(raw));
  else if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean")
    result = String(raw);
  else throw new Error(`No single CSS value for ${type}.`);
  if (/[;{}\n\r]|\/\*/.test(result)) throw new Error("A token contains unsafe CSS syntax.");
  return result;
}
