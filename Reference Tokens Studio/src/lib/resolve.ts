import { compatibleTypes, mapTokenParts, isAlias } from "./tokenCatalog";
import { composedSet, brandSetIds } from "./sets";
import { modeProject } from "./themes";
import type {
  Brand,
  PrimitiveSet,
  PrimitiveToken,
  ProjectData,
  SemanticToken,
  TokenType,
  TokenValue,
} from "./types";
import { TYPE_LABELS, isReference, refPath, validateLiteral, validatePath } from "./tokens";

export type IssueKind =
  | "missing"
  | "cycle"
  | "type"
  | "empty"
  | "invalid"
  | "set"
  | "conflict"
  | "duplicate";

export interface Resolution {
  value: TokenValue | null;
  type: TokenType | null;
  /** Token paths visited, starting with the token being resolved. */
  chain: string[];
  error: { kind: IssueKind; message: string } | null;
}

interface Entry {
  type: TokenType;
  raw: TokenValue;
  source: "primitive" | "semantic";
}

export interface ResolveContext {
  label: string;
  entries: Map<string, Entry>;
}

export interface Issue {
  key: string;
  scope: "mapping" | "primitive" | "semantic" | "brand";
  kind: IssueKind;
  message: string;
  path: string;
  brandId?: string;
  setId?: string;
  tokenId?: string;
}

export const ISSUE_LABELS: Record<IssueKind, string> = {
  missing: "Missing reference",
  cycle: "Reference cycle",
  type: "Type mismatch",
  empty: "Not mapped",
  invalid: "Invalid value",
  set: "Missing primitive set",
  conflict: "Name conflict",
  duplicate: "Duplicate name",
};

export function setContext(set: PrimitiveSet): ResolveContext {
  const entries = new Map<string, Entry>();
  for (const token of set.tokens) {
    if (!entries.has(token.path))
      entries.set(token.path, { type: token.type, raw: token.value, source: "primitive" });
  }
  return { label: set.name, entries };
}

/** A brand context exposes its own primitive set plus the shared semantic layer resolved through its mappings. */
export function brandContext(data: ProjectData, brand: Brand): ResolveContext {
  const set = composedSet(data, brand);
  const context: ResolveContext = set
    ? setContext(set)
    : { label: "a missing primitive set", entries: new Map() };
  const mapping = data.mappings[brand.id] ?? {};
  for (const token of data.semantic) {
    if (!context.entries.has(token.path)) {
      context.entries.set(token.path, {
        type: token.type,
        raw: mapping[token.id] ?? "",
        source: "semantic",
      });
    }
  }
  return context;
}

const fail = (chain: string[], kind: IssueKind, message: string): Resolution => ({
  value: null,
  type: null,
  chain,
  error: { kind, message },
});

export function resolveValue(
  context: ResolveContext,
  raw: TokenValue,
  expected: TokenType,
  trail: string[],
): Resolution {
  if (isAlias(raw)) {
    const target = refPath(raw);
    if (trail.includes(target))
      return fail(
        [...trail, target],
        "cycle",
        `Reference cycle: ${[...trail, target].join(" → ")}`,
      );
    const entry = context.entries.get(target);
    if (!entry)
      return fail([...trail, target], "missing", `${raw} doesn’t exist in ${context.label}.`);
    if (!compatibleTypes(entry.type, expected))
      return fail(
        [...trail, target],
        "type",
        `${raw} is a ${TYPE_LABELS[entry.type].toLowerCase()} token; expected ${TYPE_LABELS[expected].toLowerCase()}.`,
      );
    const resolved = resolveValue(context, entry.raw, entry.type, [...trail, target]);
    if (resolved.error) return resolved;
    const error = validateLiteral(expected, resolved.value);
    return error ? fail(resolved.chain, "invalid", error) : { ...resolved, type: expected };
  }
  if (raw === "" && expected !== "text") return fail(trail, "empty", "No reference mapped yet.");
  let nestedError: Resolution | null = null;
  const resolvePart = (type: TokenType, part: unknown): unknown => {
    if (isAlias(part)) {
      const result = resolveValue(context, part, type, trail);
      if (result.error) nestedError = result;
      return result.value;
    }
    return mapTokenParts(type, part, (kind, child) =>
      child === part ? child : resolvePart(kind, child),
    );
  };
  const value = mapTokenParts(expected, raw, resolvePart) as TokenValue;
  if (nestedError) return nestedError;
  const error = validateLiteral(expected, value);
  return error
    ? fail(trail, "invalid", error)
    : { value, type: expected, chain: trail, error: null };
}

export function resolvePrimitive(context: ResolveContext, token: PrimitiveToken): Resolution {
  return resolveValue(context, token.value, token.type, [token.path]);
}

export function resolveSemantic(
  data: ProjectData,
  context: ResolveContext,
  brand: Brand,
  token: SemanticToken,
): Resolution {
  return resolveValue(context, data.mappings[brand.id]?.[token.id] ?? "", token.type, [token.path]);
}

function groupConflicts(paths: string[]): Map<string, string> {
  const known = new Set(paths);
  const conflicts = new Map<string, string>();
  for (const path of paths) {
    const segments = path.split(".");
    for (let i = 1; i < segments.length; i++) {
      const prefix = segments.slice(0, i).join(".");
      if (known.has(prefix)) {
        conflicts.set(path, prefix);
        conflicts.set(prefix, path);
      }
    }
  }
  return conflicts;
}

function crossLayerConflict(path: string, primitivePaths: Set<string>): string | null {
  if (primitivePaths.has(path)) return path;
  const segments = path.split(".");
  for (let i = 1; i < segments.length; i++) {
    const prefix = segments.slice(0, i).join(".");
    if (primitivePaths.has(prefix)) return prefix;
  }
  for (const candidate of primitivePaths) {
    if (candidate.startsWith(`${path}.`)) return candidate;
  }
  return null;
}

/** Validates every primitive set, the shared contract, and every brand context. */
export function validateProject(data: ProjectData): Issue[] {
  const issues: Issue[] = [];
  const themeIds = new Set<string>();
  for (const brand of data.brands)
    for (const mode of ["", ...(data.modes ?? []).map((m) => m.id)]) {
      const id = mode ? `${brand.id}--${mode}` : brand.id;
      if (themeIds.has(id))
        issues.push({
          key: `identity:${id}`,
          scope: "brand",
          kind: "duplicate",
          brandId: brand.id,
          path: brand.name,
          message:
            "Brand and appearance identities collide. Rename the conflicting identity in the workspace.",
        });
      themeIds.add(id);
    }

  for (const set of data.primitiveSets) {
    const context = setContext(set);
    const seen = new Set<string>();
    const conflicts = groupConflicts(set.tokens.map((t) => t.path));
    for (const token of set.tokens) {
      const base = {
        scope: "primitive" as const,
        setId: set.id,
        tokenId: token.id,
        path: token.path,
      };
      const pathError = validatePath(token.path);
      if (pathError) {
        issues.push({ ...base, key: `p:${token.id}:path`, kind: "invalid", message: pathError });
        continue;
      }
      if (seen.has(token.path)) {
        issues.push({
          ...base,
          key: `p:${token.id}:duplicate`,
          kind: "duplicate",
          message: `Another token in ${set.name} already uses this name.`,
        });
        continue;
      }
      seen.add(token.path);
      const conflict = conflicts.get(token.path);
      if (conflict) {
        issues.push({
          ...base,
          key: `p:${token.id}:conflict`,
          kind: "conflict",
          message: `${token.path} can’t be both a token and a group (${conflict}).`,
        });
      }
      const resolution = resolvePrimitive(context, token);
      if (resolution.error) {
        issues.push({
          ...base,
          key: `p:${token.id}:value`,
          kind: resolution.error.kind,
          message: resolution.error.message,
        });
      }
    }
  }

  const semanticSeen = new Set<string>();
  const semanticConflicts = groupConflicts(data.semantic.map((t) => t.path));
  for (const token of data.semantic) {
    const base = { scope: "semantic" as const, tokenId: token.id, path: token.path };
    const pathError = validatePath(token.path);
    if (pathError) {
      issues.push({ ...base, key: `s:${token.id}:path`, kind: "invalid", message: pathError });
      continue;
    }
    if (semanticSeen.has(token.path)) {
      issues.push({
        ...base,
        key: `s:${token.id}:duplicate`,
        kind: "duplicate",
        message: "Another semantic token already uses this name.",
      });
      continue;
    }
    semanticSeen.add(token.path);
    const conflict = semanticConflicts.get(token.path);
    if (conflict) {
      issues.push({
        ...base,
        key: `s:${token.id}:conflict`,
        kind: "conflict",
        message: `${token.path} can’t be both a token and a group (${conflict}).`,
      });
    }
  }

  for (const brand of data.brands) {
    const set = composedSet(data, brand);
    if (!set) {
      issues.push({
        key: `b:${brand.id}:set`,
        scope: "brand",
        kind: "set",
        brandId: brand.id,
        path: brand.name,
        message: `${brand.name} isn’t connected to a primitive set.`,
      });
      continue;
    }
    const context = brandContext(data, brand);
    const primitivePaths = new Set(set.tokens.map((t) => t.path));
    if (brandSetIds(brand).length > 1) {
      const conflicts = groupConflicts([...primitivePaths]);
      for (const token of set.tokens) {
        const result = resolvePrimitive(context, token);
        const conflict = conflicts.get(token.path);
        if (result.error || conflict)
          issues.push({
            key: `b:${brand.id}:${token.id}`,
            scope: "brand",
            brandId: brand.id,
            tokenId: token.id,
            path: token.path,
            kind: conflict ? "conflict" : result.error!.kind,
            message: conflict
              ? `${token.path} conflicts with ${conflict} in the composed sets.`
              : result.error!.message,
          });
      }
    }
    for (const token of data.semantic) {
      const base = {
        scope: "mapping" as const,
        brandId: brand.id,
        tokenId: token.id,
        path: token.path,
      };
      const conflict = crossLayerConflict(token.path, primitivePaths);
      if (conflict) {
        issues.push({
          ...base,
          key: `m:${brand.id}:${token.id}:conflict`,
          kind: "conflict",
          message: `${token.path} collides with ${conflict} in ${set.name}.`,
        });
        continue;
      }
      const resolution = resolveSemantic(data, context, brand, token);
      if (resolution.error) {
        issues.push({
          ...base,
          key: `m:${brand.id}:${token.id}`,
          kind: resolution.error.kind,
          message: resolution.error.message,
        });
      }
    }
  }

  for (const mode of data.modes ?? []) {
    const extra = validateProject({ ...modeProject(data, mode.id), modes: [] }).filter(
      (i) => i.scope === "mapping" || i.scope === "brand",
    );
    issues.push(
      ...extra.map((i) => ({
        ...i,
        key: `mode:${mode.id}:${i.key}`,
        message: `${mode.name}: ${i.message}`,
      })),
    );
  }
  return issues;
}

/** Issues that block publishing or exporting a brand context. */
export function brandIssues(issues: Issue[], brand: Brand): Issue[] {
  return issues.filter(
    (issue) =>
      issue.brandId === brand.id ||
      issue.scope === "semantic" ||
      (issue.scope === "primitive" && brandSetIds(brand).includes(issue.setId ?? "")),
  );
}
