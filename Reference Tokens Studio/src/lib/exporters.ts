import { toTokenDocument, storageType, typeExtensions, tokenCssValue } from "./tokenCatalog";
import { composedSet, brandSetIds } from "./sets";
import { validColor, colorDocument } from "./colors";
import type {
  Brand,
  FigmaStrategy,
  PrimitiveSet,
  ProjectData,
  PublishedVariable,
  SemanticToken,
  TokenType,
  TokenValue,
} from "./types";
import {
  brandContext,
  brandIssues,
  resolveSemantic,
  resolveValue,
  setContext,
  type Issue,
} from "./resolve";
import {
  dimensionToPx,
  fontWeightNumber,
  isHexColor,
  isReference,
  normalizeHex,
  parseHex,
  refPath,
} from "./tokens";

export interface ExportFile {
  path: string;
  content: string;
}

type Json = Record<string, unknown>;

export const DTCG_VERSION = "2025.10";

const round = (n: number, digits = 4) => Number(n.toFixed(digits));
const toJson = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const slash = (path: string) => path.split(".").join("/");

export function dtcgColor(value: string): Json {
  return colorDocument(value);
}

function dtcgDimension(value: string): unknown {
  const match = /^(-?(?:\d+|\d*\.\d+))(px|rem)$/.exec(value.trim());
  return match ? { value: Number(match[1]), unit: match[2] } : value;
}

/** Converts authoring values to DTCG 2025.10 value objects. Aliases stay as `{path}` strings. */
export const toDtcgValue = toTokenDocument;

function insertToken(root: Json, path: string, leaf: Json): boolean {
  const segments = path.split(".");
  let node = root;
  for (const segment of segments.slice(0, -1)) {
    const next = node[segment];
    if (next === undefined) {
      const group: Json = {};
      node[segment] = group;
      node = group;
    } else if (typeof next === "object" && next !== null && !("$value" in next)) {
      node = next as Json;
    } else {
      return false;
    }
  }
  const last = segments[segments.length - 1];
  if (node[last] !== undefined) return false;
  node[last] = leaf;
  return true;
}

function tokenLeaf(
  type: TokenType,
  value: TokenValue,
  description: string,
  meta?: { deprecated?: boolean | string; extensions?: Record<string, unknown> },
): Json {
  const leaf: Json = { $type: storageType(type), $value: toDtcgValue(type, value) };
  if (description) leaf.$description = description;
  if (meta?.deprecated !== undefined) leaf.$deprecated = meta.deprecated;
  const extensions = typeExtensions(type, meta?.extensions);
  if (extensions) leaf.$extensions = extensions;
  return leaf;
}

export function primitiveDocument(set: PrimitiveSet): Json {
  const document: Json = {};
  for (const token of set.tokens)
    insertToken(document, token.path, tokenLeaf(token.type, token.value, token.description, token));
  return document;
}

/** Tool metadata (versioned separately from DTCG token documents). */
export function contractDocument(data: ProjectData): Json {
  const tokens: Json = {};
  for (const token of data.semantic)
    tokens[token.path] = {
      type: token.type,
      description: token.description,
      ...(token.deprecated !== undefined ? { deprecated: token.deprecated } : {}),
      ...(token.extensions ? { extensions: token.extensions } : {}),
    };
  return { kind: "semantic-contract", schemaVersion: 1, tokens };
}

export function mappingDocument(data: ProjectData, brand: Brand): Json {
  const set = composedSet(data, brand);
  const mapping = data.mappings[brand.id] ?? {};
  const references: Json = {};
  for (const token of data.semantic) references[token.path] = mapping[token.id] || null;
  return {
    kind: "brand-mapping",
    schemaVersion: 1,
    brand: { id: brand.id, name: brand.name, color: brand.color },
    primitiveSet: set?.name ?? null,
    primitiveSetIds: brandSetIds(brand),
    references,
  };
}

export function normalizeDir(path: string): string {
  const trimmed = path.trim().replace(/^\/+/, "").replace(/\/+$/, "");
  return trimmed ? `${trimmed}/` : "";
}

/** Files stored in GitLab: DTCG primitive sets plus versioned tool metadata. */
export function repositoryFiles(data: ProjectData, tokenPath: string): ExportFile[] {
  const dir = normalizeDir(tokenPath);
  return [
    ...data.primitiveSets.map((set) => ({
      path: `${dir}primitives/${set.id}.tokens.json`,
      content: toJson(primitiveDocument(set)),
    })),
    { path: `${dir}semantic/contract.json`, content: toJson(contractDocument(data)) },
    ...data.brands.map((brand) => ({
      path: `${dir}brands/${brand.id}.mapping.json`,
      content: toJson(mappingDocument(data, brand)),
    })),
  ];
}

export interface ExcludedToken {
  path: string;
  collection: string;
  reason: string;
  kind: "unsupported" | "invalid";
}

export interface ContextExport {
  brand: Brand;
  setName: string | null;
  tokenCount: number;
  excluded: ExcludedToken[];
  document: Json;
}

export function contextExport(data: ProjectData, brand: Brand, issues: Issue[]): ContextExport {
  const set = composedSet(data, brand) ?? null;
  const document: Json = {
    $description: `${brand.name} context composed from ${set?.name ?? "no primitive set"} and the shared semantic contract.`,
  };
  const excluded: ExcludedToken[] = [];
  let tokenCount = 0;
  const primitiveProblems = new Map(
    issues
      .filter((i) => i.scope === "primitive" && brandSetIds(brand).includes(i.setId ?? ""))
      .map((i) => [i.tokenId, i.message]),
  );
  for (const token of set?.tokens ?? []) {
    const problem = primitiveProblems.get(token.id);
    if (problem) {
      excluded.push({
        path: token.path,
        collection: set?.name ?? "",
        reason: problem,
        kind: "invalid",
      });
      continue;
    }
    if (
      insertToken(
        document,
        token.path,
        tokenLeaf(token.type, token.value, token.description, token),
      )
    )
      tokenCount++;
  }
  const mapping = data.mappings[brand.id] ?? {};
  const semanticProblems = new Map(
    issues
      .filter((i) => i.scope === "semantic" || (i.scope === "mapping" && i.brandId === brand.id))
      .map((i) => [i.tokenId, i.message]),
  );
  for (const token of data.semantic) {
    const problem = semanticProblems.get(token.id);
    if (problem) {
      excluded.push({ path: token.path, collection: "semantic", reason: problem, kind: "invalid" });
      continue;
    }
    if (
      insertToken(
        document,
        token.path,
        tokenLeaf(token.type, mapping[token.id] ?? "", token.description, token),
      )
    ) {
      tokenCount++;
    }
  }
  return { brand, setName: set?.name ?? null, tokenCount, excluded, document };
}

export interface DtcgExport {
  contexts: ContextExport[];
  files: ExportFile[];
}

export function dtcgExport(data: ProjectData, issues: Issue[]): DtcgExport {
  const contexts = data.brands.map((brand) => contextExport(data, brand, issues));
  return {
    contexts,
    files: [
      ...contexts.map((c) => ({
        path: `contexts/${c.brand.id}.tokens.json`,
        content: toJson(c.document),
      })),
      { path: "metadata/semantic-contract.json", content: toJson(contractDocument(data)) },
      ...data.brands.map((brand) => ({
        path: `metadata/${brand.id}.mapping.json`,
        content: toJson(mappingDocument(data, brand)),
      })),
    ],
  };
}

// ---------------------------------------------------------------------------
// Figma variables

type FigmaType = "COLOR" | "FLOAT" | "STRING" | "BOOLEAN";

const FIGMA_TYPES: Partial<Record<TokenType, FigmaType>> = {
  boolean: "BOOLEAN",
  asset: "STRING",
  text: "STRING",
  textCase: "STRING",
  textDecoration: "STRING",
  borderRadius: "FLOAT",
  borderWidth: "FLOAT",
  fontSize: "FLOAT",
  letterSpacing: "FLOAT",
  paragraphSpacing: "FLOAT",
  size: "FLOAT",
  space: "FLOAT",
  opacity: "FLOAT",
  lineHeight: "FLOAT",
  color: "COLOR",
  dimension: "FLOAT",
  number: "FLOAT",
  fontWeight: "FLOAT",
  duration: "FLOAT",
  fontFamily: "STRING",
};

export interface FigmaModeValue {
  value: unknown;
  isAlias: boolean;
  aliasTarget?: string;
  aliasTargetCollection?: string;
}

export interface FigmaVariable {
  tokenId: string;
  name: string;
  type: TokenType;
  figmaType: FigmaType;
  description: string;
  modes: Record<string, FigmaModeValue>;
  skippedModes?: Record<string, string>;
}

export interface FigmaCollection {
  id: string;
  name: string;
  kind: "primitives" | "semantic" | "extension";
  modes: string[];
  extends?: string;
  blocked?: string;
  variables: FigmaVariable[];
}

export interface BlockedContext {
  brand: Brand;
  issues: Issue[];
}

export interface FigmaExport {
  strategy: FigmaStrategy;
  collections: FigmaCollection[];
  excluded: ExcludedToken[];
  blocked: BlockedContext[];
  creationOrder: { collection: string; name: string }[];
  variableCount: number;
  overrideCount: number;
  files: ExportFile[];
  published: PublishedVariable[];
  /** collection id -> modes whose values are skipped because the brand context is blocked */
  blockedModes: Record<string, string[]>;
}

function unsupportedReason(type: TokenType): string {
  return type === "shadow"
    ? "Shadow composites have no Figma variable type. Publish as an effect style instead."
    : "This token type has no Figma variable equivalent.";
}

function figmaValue(type: TokenType, value: TokenValue): unknown {
  if (type === "boolean") return value;
  if (type === "fontFamily" && Array.isArray(value)) return value.join(", ");
  if (typeof value === "number") return value;
  if (typeof value !== "string") return null;
  if (storageType(type) === "dimension") {
    const px = dimensionToPx(value);
    return Number.isFinite(px) ? px : null;
  }
  if (storageType(type) === "number") return Number(value);
  switch (type) {
    case "color": {
      const { r, g, b, a } = parseHex(value);
      return {
        r: round(r, 10),
        g: round(g, 10),
        b: round(b, 10),
        a: round(a, 4),
        hex: normalizeHex(value),
      };
    }
    case "dimension":
      return dimensionToPx(value);
    case "duration":
      return value.endsWith("ms") ? Number(value.slice(0, -2)) : Number(value.slice(0, -1)) * 1000;
    case "fontWeight":
      return fontWeightNumber(value);
    case "number":
      return Number(value);
    default:
      return value;
  }
}

const primitiveCollectionId = (set: PrimitiveSet) => `primitives-${set.id}`;

export function figmaExport(
  data: ProjectData,
  issues: Issue[],
  strategy: FigmaStrategy,
): FigmaExport {
  const excluded: ExcludedToken[] = [];
  const blocked = data.brands
    .map((brand) => ({ brand, issues: brandIssues(issues, brand) }))
    .filter((entry) => entry.issues.length > 0);
  const blockedIds = new Set(blocked.map((entry) => entry.brand.id));
  const collections: FigmaCollection[] = [];
  const blockedModes: Record<string, string[]> = {};

  const composed = new Map(
    data.brands.map((b) => {
      const set = composedSet(data, b);
      return [set?.id, set] as const;
    }),
  );
  for (const set of [...composed.values()].filter((s): s is PrimitiveSet => !!s)) {
    const context = setContext(set);
    const id = primitiveCollectionId(set);
    const variables: FigmaVariable[] = [];
    for (const token of set.tokens) {
      const figmaType = FIGMA_TYPES[token.type];
      if (!figmaType) {
        excluded.push({
          path: token.path,
          collection: set.name,
          kind: "unsupported",
          reason: unsupportedReason(token.type),
        });
        continue;
      }
      const resolution = resolveValue(context, token.value, token.type, [token.path]);
      if (resolution.error || resolution.value == null) {
        excluded.push({
          path: token.path,
          collection: set.name,
          kind: "invalid",
          reason: resolution.error?.message ?? "Unresolved value.",
        });
        continue;
      }
      const exportedValue = figmaValue(token.type, resolution.value);
      if (exportedValue === null) {
        excluded.push({
          path: token.path,
          collection: set.name,
          kind: "unsupported",
          reason:
            "This value uses units or a shape that cannot be represented by a Figma variable.",
        });
        continue;
      }
      const alias = typeof token.value === "string" && isReference(token.value);
      variables.push({
        tokenId: token.id,
        name: slash(token.path),
        type: token.type,
        figmaType,
        description: token.description,
        modes: {
          default: {
            value: exportedValue,
            isAlias: alias,
            ...(alias
              ? { aliasTarget: slash(refPath(token.value as string)), aliasTargetCollection: id }
              : {}),
          },
        },
      });
    }
    collections.push({ id, name: set.name, kind: "primitives", modes: ["default"], variables });
  }

  const contexts = new Map(data.brands.map((brand) => [brand.id, brandContext(data, brand)]));
  const semantic = data.semantic.filter((token) => {
    if (FIGMA_TYPES[token.type]) return true;
    excluded.push({
      path: token.path,
      collection: "semantic",
      kind: "unsupported",
      reason: unsupportedReason(token.type),
    });
    return false;
  });

  const modeValue = (brand: Brand, token: SemanticToken): FigmaModeValue | null => {
    const context = contexts.get(brand.id);
    if (!context) return null;
    const resolution = resolveSemantic(data, context, brand, token);
    if (resolution.error || resolution.value == null) return null;
    const exportedValue = figmaValue(token.type, resolution.value);
    if (exportedValue === null) return null;
    const target = resolution.chain[1];
    const set = composedSet(data, brand);
    const targetsPrimitive = !!set?.tokens.some((t) => t.path === target);
    return {
      value: exportedValue,
      isAlias: !!target,
      ...(target
        ? {
            aliasTarget: slash(target),
            aliasTargetCollection:
              targetsPrimitive && set ? primitiveCollectionId(set) : "semantic",
          }
        : {}),
    };
  };

  const baseVariable = (token: SemanticToken): FigmaVariable => ({
    tokenId: token.id,
    name: slash(token.path),
    type: token.type,
    figmaType: FIGMA_TYPES[token.type] ?? "STRING",
    description: token.description,
    modes: {},
  });

  if (strategy === "modes") {
    const variables = semantic.map((token) => {
      const variable = baseVariable(token);
      for (const brand of data.brands) {
        const value = blockedIds.has(brand.id) ? null : modeValue(brand, token);
        if (value) variable.modes[brand.id] = value;
        else {
          variable.skippedModes = {
            ...variable.skippedModes,
            [brand.id]: blockedIds.has(brand.id)
              ? `${brand.name} has unresolved issues`
              : "Unresolved mapping",
          };
        }
      }
      return variable;
    });
    collections.push({
      id: "semantic",
      name: "semantic",
      kind: "semantic",
      modes: data.brands.map((b) => b.id),
      variables,
    });
    blockedModes.semantic = [...blockedIds];
  } else {
    const defaultBrand = data.brands.find((b) => !blockedIds.has(b.id));
    const base = semantic.map((token) => {
      const variable = baseVariable(token);
      const value = defaultBrand ? modeValue(defaultBrand, token) : null;
      if (value) variable.modes.default = value;
      else variable.skippedModes = { default: "No valid brand context" };
      return variable;
    });
    collections.push({
      id: "semantic",
      name: "semantic",
      kind: "semantic",
      modes: ["default"],
      variables: base,
    });
    for (const brand of data.brands) {
      const id = `semantic-${brand.id}`;
      const name = `semantic · ${brand.name}`;
      if (blockedIds.has(brand.id)) {
        collections.push({
          id,
          name,
          kind: "extension",
          modes: ["default"],
          extends: "semantic",
          blocked: `${brand.name} has unresolved issues`,
          variables: [],
        });
        blockedModes[id] = ["default"];
        continue;
      }
      const overrides: FigmaVariable[] = [];
      semantic.forEach((token, index) => {
        const value = modeValue(brand, token);
        if (!value || JSON.stringify(value) === JSON.stringify(base[index].modes.default)) return;
        overrides.push({ ...base[index], modes: { default: value }, skippedModes: undefined });
      });
      collections.push({
        id,
        name,
        kind: "extension",
        modes: ["default"],
        extends: "semantic",
        variables: overrides,
      });
    }
  }

  const creationOrder = collections
    .filter((c) => c.kind !== "extension")
    .flatMap((c) => c.variables.map((v) => ({ collection: c.name, name: v.name })));
  const overrideCount = collections
    .filter((c) => c.kind === "extension")
    .reduce((n, c) => n + c.variables.length, 0);

  const collectionJson = (collection: FigmaCollection): Json => {
    if (collection.kind === "extension") {
      return {
        id: collection.id,
        name: collection.name,
        extends: collection.extends,
        modes: collection.modes,
        ...(collection.blocked ? { blocked: collection.blocked } : {}),
        overrides: Object.fromEntries(
          collection.variables.map((v) => [v.name, { modes: v.modes }]),
        ),
      };
    }
    const variables: Json = {};
    for (const variable of collection.variables) {
      variables[variable.name] = {
        type: variable.type,
        figmaType: variable.figmaType,
        description: variable.description,
        modes: variable.modes,
        ...(variable.skippedModes ? { skippedModes: variable.skippedModes } : {}),
      };
    }
    return { id: collection.id, name: collection.name, modes: collection.modes, variables };
  };

  const files: ExportFile[] = [
    {
      path: "figma-variables.json",
      content: toJson({
        format: "figma-variables",
        schemaVersion: 1,
        strategy,
        collections: collections.map(collectionJson),
        excluded: excluded.map(({ path, collection, reason, kind }) => ({
          path,
          collection,
          kind,
          reason,
        })),
        blockedContexts: blocked.map((entry) => ({
          brand: entry.brand.id,
          issues: entry.issues.map((issue) => `${issue.path}: ${issue.message}`),
        })),
      }),
    },
    ...collections.map((collection) => ({
      path: `collections/${collection.id}.json`,
      content: toJson(collectionJson(collection)),
    })),
  ];

  const published: PublishedVariable[] = collections.flatMap((collection) =>
    collection.variables.map((variable) => ({
      key: `${collection.id}:${variable.tokenId}`,
      tokenId: variable.tokenId,
      collection: collection.id,
      name: variable.name,
      values: Object.fromEntries(
        Object.entries(variable.modes).map(([mode, value]) => [mode, JSON.stringify(value)]),
      ),
    })),
  );

  return {
    strategy,
    collections,
    excluded,
    blocked,
    creationOrder,
    variableCount: creationOrder.length,
    overrideCount,
    files,
    published,
    blockedModes,
  };
}

export interface PublishPlan {
  create: PublishedVariable[];
  update: PublishedVariable[];
  rename: { from: string; to: PublishedVariable }[];
  unchanged: number;
  missing: PublishedVariable[];
  nextSnapshot: PublishedVariable[];
}

/** Compares the export with the last publish. Blocked contexts keep their previously published values. */
export function planPublish(
  previous: PublishedVariable[],
  current: FigmaExport,
  options: { preserveIdentity: boolean; deleteMissing: boolean },
): PublishPlan {
  const byKey = new Map(previous.map((v) => [v.key, v]));
  const byName = new Map(previous.map((v) => [`${v.collection}:${v.name}`, v]));
  const blockedCollections = new Set(
    current.collections.filter((c) => c.kind === "extension" && c.blocked).map((c) => c.id),
  );
  const matched = new Set<string>();
  const plan: PublishPlan = {
    create: [],
    update: [],
    rename: [],
    unchanged: 0,
    missing: [],
    nextSnapshot: [],
  };

  for (const variable of current.published) {
    const prior = options.preserveIdentity
      ? byKey.get(variable.key)
      : byName.get(`${variable.collection}:${variable.name}`);
    if (!prior) {
      plan.create.push(variable);
      plan.nextSnapshot.push(variable);
      continue;
    }
    matched.add(prior.key);
    const values = { ...variable.values };
    for (const mode of current.blockedModes[variable.collection] ?? []) {
      if (prior.values[mode] !== undefined) values[mode] = prior.values[mode];
    }
    const next = { ...variable, values };
    plan.nextSnapshot.push(next);
    const changed = Object.keys(variable.values).some(
      (mode) => variable.values[mode] !== prior.values[mode],
    );
    if (prior.name !== variable.name) plan.rename.push({ from: prior.name, to: next });
    else if (changed) plan.update.push(next);
    else plan.unchanged++;
  }

  for (const prior of previous) {
    if (matched.has(prior.key)) continue;
    if (blockedCollections.has(prior.collection)) {
      plan.nextSnapshot.push(prior);
      continue;
    }
    plan.missing.push(prior);
    if (!options.deleteMissing) plan.nextSnapshot.push(prior);
  }
  return plan;
}
