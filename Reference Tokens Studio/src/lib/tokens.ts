import { validColor, rgba, colorHex } from "./colors";
import type { ShadowValue, TokenType, TokenValue } from "./types";

export { TOKEN_TYPES, TYPE_LABELS } from "./tokenCatalog";
import { tokenValueProblem, defaultTokenValue, valueObject, tokenCssValue } from "./tokenCatalog";

const REF_RE = /^\{([^{}\s]+)\}$/;
const HEX_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const DIMENSION_RE = /^-?(?:\d+|\d*\.\d+)(?:px|rem)$/;
const DURATION_RE = /^(?:\d+|\d*\.\d+)(?:ms|s)$/;

const FONT_WEIGHT_KEYWORDS: Record<string, number> = {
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

/** Narrows to a brace-wrapped alias without narrowing plain strings to `never` in the false branch. */
export type Reference = `{${string}}`;

export function isReference(value: unknown): value is Reference {
  return typeof value === "string" && REF_RE.test(value.trim());
}

export function refPath(value: string): string {
  return value.trim().slice(1, -1);
}

export function toRef(path: string): string {
  return `{${path}}`;
}

export function isHexColor(value: string): boolean {
  return HEX_RE.test(value.trim());
}

export function validatePath(path: string): string | null {
  const trimmed = path.trim();
  if (!trimmed) return "Enter a token name.";
  if (/\s/.test(trimmed)) return "Token names can’t contain spaces.";
  const segments = trimmed.split(".");
  if (segments.some((segment) => ["__proto__", "prototype", "constructor"].includes(segment)))
    return "This token name contains a reserved segment.";
  if (segments.some((segment) => !segment))
    return "Use dot-separated groups without empty segments.";
  if (segments.some((segment) => segment.startsWith("$") || /[{}]/.test(segment))) {
    return "Name segments can’t start with $ or contain braces.";
  }
  return null;
}

export const validateLiteral = tokenValueProblem;

export function fontWeightNumber(value: string): number {
  const v = value.trim();
  return /^\d+$/.test(v) ? Number(v) : (FONT_WEIGHT_KEYWORDS[v.toLowerCase()] ?? 400);
}

export function parseHex(value: string): { r: number; g: number; b: number; a: number } {
  return rgba(value);
}
export function normalizeHex(value: string): string {
  const hex = colorHex(value);
  return hex.endsWith("ff") ? hex.slice(0, 7) : hex;
}

export function dimensionToPx(value: string): number {
  const match = /^(-?(?:\d+|\d*\.\d+))(px|rem)$/.exec(value.trim());
  if (!match) return Number.NaN;
  return match[2] === "rem" ? Number(match[1]) * 16 : Number(match[1]);
}

export function shadowToCss(shadow: ShadowValue): string {
  return `${shadow.offsetX} ${shadow.offsetY} ${shadow.blur} ${shadow.spread} ${shadow.color}`;
}

export function isShadowValue(value: unknown): value is ShadowValue {
  return (
    valueObject(value) &&
    ["color", "offsetX", "offsetY", "blur", "spread"].every((key) => typeof value[key] === "string")
  );
}
export function formatValue(value: TokenValue | null | undefined): string {
  if (value == null || value === "") return "—";
  if (isShadowValue(value)) return shadowToCss(value);
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
export const defaultValueFor = defaultTokenValue;

export function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function uid(prefix = "id"): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 10)
      : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${random}`;
}

export function randomSha(): string {
  let sha = "";
  for (let i = 0; i < 40; i++) sha += Math.floor(Math.random() * 16).toString(16);
  return sha;
}

export function relativeTime(date: number, now = Date.now()): string {
  const minutes = Math.round(Math.max(0, now - date) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function pluralize(count: number, word: string, plural = `${word}s`): string {
  return `${count} ${count === 1 ? word : plural}`;
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}
