import type { PrimitiveSet, PrimitiveToken, TokenType, TokenValue, ProjectData } from "./types";
import { TOKEN_TYPES, uid, validatePath } from "./tokens";
import { parseJson, decodeWorkspace } from "./sync/document";
import { colorFromDocument } from "./colors";
export interface ImportResult {
  workspace?: ProjectData;
  sets: PrimitiveSet[];
  warnings: string[];
}
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
function authored(type: TokenType, value: unknown): TokenValue {
  if (typeof value === "string") return value;
  if (type === "color") return colorFromDocument(value);
  if (type === "fontFamily" && Array.isArray(value) && value.every((v) => typeof v === "string"))
    return value.join(", ");
  if ((type === "number" || type === "fontWeight") && typeof value === "number")
    return String(value);
  if (
    (type === "dimension" || type === "duration") &&
    object(value) &&
    typeof value.value === "number" &&
    typeof value.unit === "string"
  )
    return `${value.value}${value.unit}`;
  if (type === "shadow" && object(value))
    return {
      color: authored("color", value.color) as string,
      offsetX: authored("dimension", value.offsetX ?? value.x) as string,
      offsetY: authored("dimension", value.offsetY ?? value.y) as string,
      blur: authored("dimension", value.blur) as string,
      spread: authored("dimension", value.spread) as string,
    };
  throw new Error(
    `Unsupported ${type} value. Import supports single shadows, colours, dimensions, numbers, font families, font weights and durations.`,
  );
}
export function importDocument(content: string, name: string): ImportResult {
  const root = parseJson(content);
  if (!object(root)) throw new Error("Expected a JSON object.");
  if (root.kind === "tokens-workspace")
    return { workspace: decodeWorkspace(content), sets: [], warnings: [] };
  const tokens: PrimitiveToken[] = [],
    warnings: string[] = [];
  function walk(group: Record<string, unknown>, path: string[], inherited?: TokenType) {
    if ("$extends" in group || "$ref" in group)
      throw new Error(
        "Group inheritance and JSON Pointer references must be resolved before importing this document.",
      );
    const type = (group.$type ?? group.type ?? inherited) as TokenType | undefined;
    if ("$value" in group || ("value" in group && typeof group.type === "string")) {
      const key = path.join("."),
        problem = validatePath(key);
      if (problem) throw new Error(`${key}: ${problem}`);
      if (!type || !TOKEN_TYPES.includes(type))
        throw new Error(`${key}: unsupported token type ${String(type)}.`);
      if (
        group.$deprecated !== undefined &&
        typeof group.$deprecated !== "boolean" &&
        typeof group.$deprecated !== "string"
      )
        throw new Error(`${key}: $deprecated must be a boolean or string.`);
      if (group.$extensions !== undefined && !object(group.$extensions))
        throw new Error(`${key}: $extensions must be an object.`);
      tokens.push({
        id: uid("token"),
        path: key,
        type,
        value: authored(type, group.$value ?? group.value),
        description: String(group.$description ?? group.description ?? ""),
        ...(group.$deprecated !== undefined
          ? { deprecated: group.$deprecated as boolean | string }
          : {}),
        ...(object(group.$extensions) ? { extensions: group.$extensions } : {}),
      });
      return;
    }
    for (const [key, value] of Object.entries(group)) {
      if (key === "$root")
        throw new Error("Group root tokens must be renamed to explicit token paths before import.");
      if (key.startsWith("$")) {
        if (!["$type", "$description", "$schema"].includes(key))
          warnings.push(`Group metadata ${[...path, key].join(".")} is not imported.`);
        continue;
      }
      if (object(value)) walk(value, [...path, key], type);
      else throw new Error(`Unexpected value at ${[...path, key].join(".")}.`);
    }
  }
  walk(root, []);
  if (!tokens.length) throw new Error("This file contains no tokens.");
  if (new Set(tokens.map((t) => t.path)).size !== tokens.length)
    throw new Error("Duplicate token paths in the import.");
  return {
    sets: [{ id: uid("set"), name: name.replace(/\.(tokens\.)?json$/i, ""), tokens }],
    warnings,
  };
}
