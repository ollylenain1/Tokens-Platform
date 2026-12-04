import type {
  ActivityEntry,
  AppState,
  Brand,
  Commit,
  PrimitiveSet,
  PrimitiveToken,
  ProjectData,
  SemanticToken,
  TokenType,
  TokenValue,
} from "../lib/types";
import { figmaExport } from "../lib/exporters";
import { removeSemantic, setMapping, updateSet } from "../lib/mutations";
import { validateProject } from "../lib/resolve";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const CURRENT_USER = { name: "Maya Kim", role: "Product designer", initials: "MK" };

function primitive(
  setId: string,
  path: string,
  type: TokenType,
  value: TokenValue,
  description = "",
): PrimitiveToken {
  return { id: `${setId}:${path}`, path, type, value, description };
}

function palette(setId: string, group: string, steps: Record<string, string>): PrimitiveToken[] {
  return Object.entries(steps).map(([step, hex]) =>
    primitive(setId, `${group}.${step}`, "color", hex),
  );
}

const northstar: PrimitiveSet = {
  id: "northstar",
  name: "primitives/northstar",
  tokens: [
    primitive("northstar", "color.white", "color", "#ffffff"),
    ...palette("northstar", "color.gray", {
      50: "#f8fafc",
      100: "#f1f5f9",
      200: "#e2e8f0",
      300: "#cbd5e1",
      400: "#94a3b8",
      500: "#64748b",
      600: "#475569",
      700: "#334155",
      800: "#1e293b",
      900: "#0f172a",
    }),
    ...palette("northstar", "color.blue", {
      50: "#eff6ff",
      100: "#dbeafe",
      200: "#bfdbfe",
      300: "#93c5fd",
      400: "#60a5fa",
      500: "#3b82f6",
      600: "#2563eb",
      700: "#1d4ed8",
      800: "#1e40af",
      900: "#1e3a8a",
    }),
    primitive(
      "northstar",
      "color.brand.primary",
      "color",
      "{color.blue.500}",
      "Northstar brand anchor.",
    ),
    ...palette("northstar", "color.red", { 500: "#ef4444", 600: "#dc2626" }),
    ...palette("northstar", "color.green", { 500: "#22c55e", 600: "#16a34a" }),
    primitive("northstar", "radius.sm", "dimension", "4px"),
    primitive("northstar", "radius.md", "dimension", "8px"),
    primitive("northstar", "radius.lg", "dimension", "12px"),
    primitive("northstar", "font.family.sans", "fontFamily", "Inter"),
    primitive("northstar", "font.weight.regular", "fontWeight", "400"),
    primitive("northstar", "font.weight.semibold", "fontWeight", "600"),
    primitive("northstar", "duration.fast", "duration", "120ms"),
    primitive("northstar", "shadow.raised", "shadow", {
      color: "#0f172a29",
      offsetX: "0px",
      offsetY: "8px",
      blur: "24px",
      spread: "-4px",
    }),
  ],
};

const orbit: PrimitiveSet = {
  id: "orbit",
  name: "primitives/orbit",
  tokens: [
    primitive("orbit", "color.base.white", "color", "#ffffff"),
    ...palette("orbit", "color.sand", {
      50: "#faf8f5",
      100: "#f3efe9",
      200: "#e6dfd4",
      300: "#d3c8b8",
      400: "#ab9e8b",
      500: "#857866",
      600: "#665b4c",
      700: "#4d4439",
      800: "#332d26",
      900: "#1f1b16",
    }),
    ...palette("orbit", "color.purple", {
      50: "#f5f3ff",
      100: "#ede9fe",
      200: "#ddd6fe",
      300: "#c4b5fd",
      400: "#a78bfa",
      500: "#8b5cf6",
      600: "#7c3aed",
      700: "#6d28d9",
      800: "#5b21b6",
      900: "#4c1d95",
    }),
    ...palette("orbit", "color.coral", { 500: "#f2545b", 600: "#d63c45" }),
    ...palette("orbit", "color.jade", { 500: "#10b981", 600: "#059669" }),
    primitive("orbit", "shape.corner.small", "dimension", "2px"),
    primitive("orbit", "shape.corner.medium", "dimension", "6px"),
    primitive("orbit", "shape.corner.large", "dimension", "16px"),
    primitive("orbit", "type.family.brand", "fontFamily", "DM Sans"),
    primitive("orbit", "type.weight.book", "fontWeight", "400"),
    primitive("orbit", "type.weight.bold", "fontWeight", "700"),
    primitive("orbit", "elevation.overlay", "shadow", {
      color: "#1f1b1633",
      offsetX: "0px",
      offsetY: "12px",
      blur: "32px",
      spread: "-8px",
    }),
  ],
};

const SEMANTIC: [string, TokenType, string][] = [
  ["color.background.default", "color", "Default page and app background."],
  ["color.background.subtle", "color", "Subtle background for grouped or secondary content."],
  ["color.text.default", "color", "Primary text and icons."],
  ["color.text.muted", "color", "Secondary, supporting, and placeholder text."],
  ["color.text.on-primary", "color", "Text and icons on primary interactive surfaces."],
  ["color.border.default", "color", "Default borders and dividers."],
  ["color.interactive.primary.default", "color", "Primary actions, links, and selected states."],
  ["color.interactive.primary.hover", "color", "Hover state for primary interactive elements."],
  ["color.interactive.primary.pressed", "color", "Pressed state for primary interactive elements."],
  ["color.focus.ring", "color", "Keyboard focus indicator."],
  ["color.feedback.danger", "color", "Errors and destructive actions."],
  ["color.feedback.success", "color", "Success states and confirmations."],
  ["radius.control", "dimension", "Corner radius for buttons, inputs, and chips."],
  ["radius.container", "dimension", "Corner radius for cards, menus, and dialogs."],
  ["font.family.body", "fontFamily", "Body text font family."],
  ["font.weight.emphasis", "fontWeight", "Weight for emphasized text and labels."],
  ["shadow.overlay", "shadow", "Elevation for menus, popovers, and dialogs."],
];

const semantic: SemanticToken[] = SEMANTIC.map(([path, type, description]) => ({
  id: `sem:${path}`,
  path,
  type,
  description,
}));

const NORTHSTAR_MAPPING: Record<string, string> = {
  "color.background.default": "{color.white}",
  "color.background.subtle": "{color.gray.50}",
  "color.text.default": "{color.gray.900}",
  "color.text.muted": "{color.gray.500}",
  "color.text.on-primary": "{color.white}",
  "color.border.default": "{color.gray.200}",
  "color.interactive.primary.default": "{color.blue.400}",
  "color.interactive.primary.hover": "{color.brand.primary}",
  "color.interactive.primary.pressed": "{color.blue.600}",
  "color.focus.ring": "{color.blue.300}",
  "color.feedback.danger": "{color.red.600}",
  "color.feedback.success": "{color.green.600}",
  "radius.control": "{radius.md}",
  "radius.container": "{radius.lg}",
  "font.family.body": "{font.family.sans}",
  "font.weight.emphasis": "{font.weight.semibold}",
  "shadow.overlay": "{shadow.raised}",
};

const ORBIT_MAPPING: Record<string, string> = {
  "color.background.default": "{color.base.white}",
  "color.background.subtle": "{color.sand.50}",
  "color.text.default": "{color.sand.900}",
  "color.text.muted": "{color.sand.600}",
  "color.text.on-primary": "{color.base.white}",
  "color.border.default": "{color.sand.200}",
  "color.interactive.primary.default": "{color.purple.500}",
  "color.interactive.primary.hover": "{color.purple.600}",
  "color.interactive.primary.pressed": "{color.purple.700}",
  "color.focus.ring": "{color.purple.300}",
  "color.feedback.danger": "{color.coral.600}",
  "color.feedback.success": "{color.jade.600}",
  "radius.control": "{shape.corner.small}",
  "radius.container": "{shape.corner.large}",
  "font.family.body": "{type.family.brand}",
  "font.weight.emphasis": "{type.weight.bold}",
  "shadow.overlay": "{elevation.overlay}",
};

const brands: Brand[] = [
  { id: "northstar", name: "Northstar", color: "#4f8ff7", primitiveSetId: "northstar" },
  { id: "orbit", name: "Orbit", color: "#a37bf7", primitiveSetId: "orbit" },
];

function byId(mapping: Record<string, string>): Record<string, string> {
  return Object.fromEntries(semantic.map((token) => [token.id, mapping[token.path] ?? ""]));
}

export function seedProject(): ProjectData {
  return {
    primitiveSets: [northstar, orbit],
    semantic,
    brands,
    mappings: { northstar: byId(NORTHSTAR_MAPPING), orbit: byId(ORBIT_MAPPING) },
  };
}
