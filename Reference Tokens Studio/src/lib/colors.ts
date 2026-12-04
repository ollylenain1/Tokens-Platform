import { parse, converter, formatHex8 } from "culori";
export function validColor(value: string) {
  return !!parse(value);
}
export function rgba(value: string) {
  const c = converter("rgb")(value);
  if (!c) throw new Error(`Invalid colour: ${value}`);
  const clamp = (v: unknown) => Math.min(1, Math.max(0, Number(v ?? 0)));
  return { r: clamp(c.r), g: clamp(c.g), b: clamp(c.b), a: clamp(c.alpha ?? 1) };
}
export function colorHex(value: string) {
  const hex = formatHex8(value);
  if (!hex) throw new Error(`Invalid colour: ${value}`);
  return hex;
}
const spaces: Record<string, [string, string[]]> = {
  rgb: ["srgb", ["r", "g", "b"]],
  lrgb: ["srgb-linear", ["r", "g", "b"]],
  p3: ["display-p3", ["r", "g", "b"]],
  a98: ["a98-rgb", ["r", "g", "b"]],
  prophoto: ["prophoto-rgb", ["r", "g", "b"]],
  rec2020: ["rec2020", ["r", "g", "b"]],
  hsl: ["hsl", ["h", "s", "l"]],
  hwb: ["hwb", ["h", "w", "b"]],
  lab: ["lab", ["l", "a", "b"]],
  lch: ["lch", ["l", "c", "h"]],
  oklab: ["oklab", ["l", "a", "b"]],
  oklch: ["oklch", ["l", "c", "h"]],
  xyz50: ["xyz-d50", ["x", "y", "z"]],
  xyz65: ["xyz-d65", ["x", "y", "z"]],
};
export function colorDocument(value: string) {
  const c = parse(value);
  if (!c) throw new Error("Invalid colour.");
  const [colorSpace, channels] = spaces[c.mode] ?? spaces.rgb;
  return { colorSpace, components: channels.map((k) => c[k] ?? "none"), alpha: c.alpha ?? 1 };
}
export function colorFromDocument(value: unknown): string {
  if (!value || typeof value !== "object") throw new Error("Expected a DTCG colour object.");
  const v = value as { colorSpace: string; components: (number | "none")[]; alpha?: number };
  const entry = Object.entries(spaces).find(([, x]) => x[0] === v.colorSpace);
  if (
    !entry ||
    !Array.isArray(v.components) ||
    v.components.length !== 3 ||
    v.components.some((c) => c !== "none" && (typeof c !== "number" || !Number.isFinite(c))) ||
    (v.alpha !== undefined && (typeof v.alpha !== "number" || v.alpha < 0 || v.alpha > 1))
  )
    throw new Error("Invalid or unsupported DTCG colour.");
  const components = v.components;
  const cssSpace = ["lab", "lch", "oklab", "oklch", "hsl", "hwb"].includes(v.colorSpace);
  if (v.colorSpace === "hsl" || v.colorSpace === "hwb")
    return `${v.colorSpace}(${components[0]} ${components[1] === "none" ? "none" : Number(components[1]) * 100 + "%"} ${components[2] === "none" ? "none" : Number(components[2]) * 100 + "%"} / ${v.alpha ?? 1})`;
  return cssSpace
    ? `${v.colorSpace}(${components.join(" ")} / ${v.alpha ?? 1})`
    : `color(${v.colorSpace} ${components.join(" ")} / ${v.alpha ?? 1})`;
}
