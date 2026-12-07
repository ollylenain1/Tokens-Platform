import type { ProjectData, TokenType } from "../types";
import { TOKEN_TYPES } from "../tokens";
import { repositoryFiles } from "../exporters";
import { codeExport } from "../codeExport";
import { validateProject } from "../resolve";

export const WORKSPACE_FILE = "workspace.json";
const forbidden = new Set(["__proto__", "constructor", "prototype"]);
export function parseJson(text: string): unknown {
  return JSON.parse(text, (key, value) => {
    if (forbidden.has(key)) throw new Error(`Unsupported property: ${key}`);
    return value;
  });
}
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function text(value: unknown): value is string {
  return typeof value === "string";
}
function token(value: unknown, primitive: boolean): boolean {
  if (
    !record(value) ||
    !text(value.id) ||
    !value.id ||
    forbidden.has(value.id) ||
    !text(value.path) ||
    !text(value.description) ||
    !TOKEN_TYPES.includes(value.type as TokenType)
  )
    return false;
  if (
    value.deprecated !== undefined &&
    typeof value.deprecated !== "boolean" &&
    !text(value.deprecated)
  )
    return false;
  if (value.extensions !== undefined && !record(value.extensions)) return false;
  if (!primitive) return true;
  return (
    typeof value.value === "string" ||
    typeof value.value === "boolean" ||
    (typeof value.value === "number" && Number.isFinite(value.value)) ||
    record(value.value) ||
    Array.isArray(value.value)
  );
}
function uniqueIds(items: unknown[]): boolean {
  const ids = items.map((x) => (x as { id: string }).id);
  return new Set(ids).size === ids.length;
}
export function assertProject(value: unknown): asserts value is ProjectData {
  if (
    !record(value) ||
    !Array.isArray(value.primitiveSets) ||
    !Array.isArray(value.semantic) ||
    !Array.isArray(value.brands) ||
    !record(value.mappings)
  )
    throw new Error("Invalid workspace: expected token sets, semantics, brands and mappings.");
  for (const set of value.primitiveSets) {
    if (
      !record(set) ||
      !text(set.id) ||
      forbidden.has(set.id) ||
      !/^[\w-]+$/.test(set.id) ||
      !text(set.name) ||
      !Array.isArray(set.tokens) ||
      !set.tokens.every((t) => token(t, true)) ||
      !uniqueIds(set.tokens)
    )
      throw new Error("Invalid primitive set or duplicate token identity.");
  }
  if (
    !value.semantic.every((t) => token(t, false)) ||
    !uniqueIds(value.semantic) ||
    !uniqueIds(value.primitiveSets)
  )
    throw new Error("Invalid semantic tokens or duplicate identities.");
  for (const brand of value.brands) {
    if (
      !record(brand) ||
      !text(brand.id) ||
      forbidden.has(brand.id) ||
      !/^[\w-]+$/.test(brand.id) ||
      !text(brand.name) ||
      !text(brand.color) ||
      !text(brand.primitiveSetId) ||
      brand.sourceBrandId !== undefined ||
      (brand.primitiveSetIds !== undefined &&
        (!Array.isArray(brand.primitiveSetIds) ||
          !brand.primitiveSetIds.length ||
          !brand.primitiveSetIds.every(text) ||
          new Set(brand.primitiveSetIds).size !== brand.primitiveSetIds.length ||
          brand.primitiveSetIds[0] !== brand.primitiveSetId))
    )
      throw new Error("Invalid brand definition.");
  }
  if (!uniqueIds(value.brands)) throw new Error("Duplicate brand identity.");
  for (const mapping of Object.values(value.mappings)) {
    if (!record(mapping) || !Object.values(mapping).every(text))
      throw new Error("Invalid semantic mapping.");
  }
  if (value.modes !== undefined) {
    if (!Array.isArray(value.modes) || !uniqueIds(value.modes))
      throw new Error("Invalid appearance modes.");
    for (const mode of value.modes) {
      if (
        !record(mode) ||
        !text(mode.id) ||
        forbidden.has(mode.id) ||
        !/^\w[\w-]*$/.test(mode.id) ||
        mode.id === "base" ||
        !text(mode.name) ||
        !record(mode.mappings)
      )
        throw new Error("Invalid appearance mode.");
      for (const mappings of Object.values(mode.mappings))
        if (!record(mappings) || !Object.values(mappings).every(text))
          throw new Error("Invalid appearance mappings.");
    }
  }
}
export function decodeWorkspace(content: string): ProjectData {
  const doc = parseJson(content);
  if (!record(doc) || doc.schemaVersion !== 1 || doc.kind !== "tokens-workspace")
    throw new Error("Unsupported workspace format. Expected tokens-workspace version 1.");
  assertProject(doc.data);
  return doc.data;
}
export function encodeWorkspace(data: ProjectData): string {
  assertProject(data);
  return JSON.stringify({ kind: "tokens-workspace", schemaVersion: 1, data }, null, 2) + "\n";
}
export function syncFiles(data: ProjectData, folder: string): Record<string, string> {
  const files = Object.fromEntries(repositoryFiles(data, folder).map((f) => [f.path, f.content]));
  files[`${folder}/${WORKSPACE_FILE}`] = encodeWorkspace(data);
  if (!validateProject(data).length) {
    try {
      for (const file of codeExport(data)) files[`${folder}/generated/${file.path}`] = file.content;
    } catch (e) {
      files[`${folder}/generated/diagnostics.json`] =
        JSON.stringify(
          { ready: false, errors: [e instanceof Error ? e.message : "Code generation failed."] },
          null,
          2,
        ) + "\n";
    }
  }
  return files;
}

/** Match the review diff and commit contents to the configured storage layout. */
export function configuredSyncFiles(
  data: ProjectData,
  config: import("./types").SyncConfig,
): Record<string, string> {
  return config.storageMode === "file"
    ? { [config.tokenPath]: encodeWorkspace(data) }
    : syncFiles(data, config.tokenPath);
}
