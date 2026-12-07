import { referencedPaths, valueObject } from "./tokenCatalog";
import { brandSetIds } from "./sets";
import type {
  Brand,
  PrimitiveSet,
  PrimitiveToken,
  ProjectData,
  SemanticToken,
  TokenValue,
} from "./types";
import { isReference, refPath, toRef } from "./tokens";

export function updateSet(
  data: ProjectData,
  setId: string,
  fn: (set: PrimitiveSet) => PrimitiveSet,
): ProjectData {
  return {
    ...data,
    primitiveSets: data.primitiveSets.map((set) => (set.id === setId ? fn(set) : set)),
  };
}

export function upsertPrimitive(
  data: ProjectData,
  setId: string,
  token: PrimitiveToken,
): ProjectData {
  return updateSet(data, setId, (set) =>
    set.tokens.some((t) => t.id === token.id)
      ? { ...set, tokens: set.tokens.map((t) => (t.id === token.id ? token : t)) }
      : { ...set, tokens: [...set.tokens, token] },
  );
}

export function removePrimitive(data: ProjectData, setId: string, tokenId: string): ProjectData {
  return updateSet(data, setId, (set) => ({
    ...set,
    tokens: set.tokens.filter((t) => t.id !== tokenId),
  }));
}

export function upsertSemantic(data: ProjectData, token: SemanticToken): ProjectData {
  const exists = data.semantic.some((t) => t.id === token.id);
  if (exists)
    return { ...data, semantic: data.semantic.map((t) => (t.id === token.id ? token : t)) };
  const mappings = { ...data.mappings };
  for (const brand of data.brands)
    mappings[brand.id] = { ...(mappings[brand.id] ?? {}), [token.id]: "" };
  return { ...data, semantic: [...data.semantic, token], mappings };
}

export function removeSemantic(data: ProjectData, tokenId: string): ProjectData {
  const mappings: ProjectData["mappings"] = {};
  for (const [brandId, mapping] of Object.entries(data.mappings)) {
    const { [tokenId]: _removed, ...rest } = mapping;
    mappings[brandId] = rest;
  }
  return {
    ...data,
    semantic: data.semantic.filter((t) => t.id !== tokenId),
    mappings,
    modes: data.modes?.map((mode) => ({
      ...mode,
      mappings: Object.fromEntries(
        Object.entries(mode.mappings).map(([brand, values]) => [
          brand,
          Object.fromEntries(Object.entries(values).filter(([id]) => id !== tokenId)),
        ]),
      ),
    })),
  };
}

export function setMapping(
  data: ProjectData,
  brandId: string,
  tokenId: string,
  reference: string,
): ProjectData {
  return {
    ...data,
    mappings: {
      ...data.mappings,
      [brandId]: { ...(data.mappings[brandId] ?? {}), [tokenId]: reference },
    },
  };
}

export function addBrand(
  data: ProjectData,
  brand: Brand,
  newSet: PrimitiveSet | null,
  mapping: Record<string, string>,
): ProjectData {
  const complete: Record<string, string> = {};
  for (const token of data.semantic) complete[token.id] = mapping[token.id] ?? "";
  return {
    ...data,
    primitiveSets: newSet ? [...data.primitiveSets, newSet] : data.primitiveSets,
    brands: [...data.brands, brand],
    mappings: { ...data.mappings, [brand.id]: complete },
  };
}

export function updateBrand(data: ProjectData, brand: Brand): ProjectData {
  return { ...data, brands: data.brands.map((b) => (b.id === brand.id ? brand : b)) };
}

export function removeBrand(data: ProjectData, brandId: string): ProjectData {
  const { [brandId]: _removed, ...mappings } = data.mappings;
  return {
    ...data,
    brands: data.brands.filter((b) => b.id !== brandId),
    mappings,
    modes: data.modes?.map((mode) => ({
      ...mode,
      mappings: Object.fromEntries(Object.entries(mode.mappings).filter(([id]) => id !== brandId)),
    })),
  };
}

export function addSet(data: ProjectData, set: PrimitiveSet): ProjectData {
  return { ...data, primitiveSets: [...data.primitiveSets, set] };
}

export function renameSet(data: ProjectData, setId: string, name: string): ProjectData {
  return updateSet(data, setId, (set) => ({ ...set, name }));
}

export function removeSet(data: ProjectData, setId: string): ProjectData {
  return { ...data, primitiveSets: data.primitiveSets.filter((s) => s.id !== setId) };
}

function pointsTo(value: string, path: string): boolean {
  return isReference(value) && refPath(value) === path;
}

export function replaceReference(value: TokenValue, oldPath: string, newPath: string): TokenValue {
  if (typeof value === "string") return pointsTo(value, oldPath) ? toRef(newPath) : value;
  if (Array.isArray(value))
    return value.map((v) => replaceReference(v as TokenValue, oldPath, newPath));
  if (valueObject(value))
    return Object.fromEntries(
      Object.entries(value).map(([key, v]) => [
        key,
        replaceReference(v as TokenValue, oldPath, newPath),
      ]),
    );
  return value;
}

function brandsUsingSet(data: ProjectData, setId: string, path: string): Set<string> {
  return new Set(
    data.brands
      .filter(
        (b) =>
          brandSetIds(b).includes(setId) &&
          !data.primitiveSets.some(
            (s) =>
              s.id !== setId &&
              brandSetIds(b).includes(s.id) &&
              s.tokens.some((t) => t.path === path),
          ),
      )
      .map((b) => b.id),
  );
}

export function countPrimitiveReferences(data: ProjectData, setId: string, path: string): number {
  const set = data.primitiveSets.find((s) => s.id === setId);
  let count = 0;
  for (const token of set?.tokens ?? []) {
    const value = token.value;
    if (referencedPaths(value).includes(path)) count++;
  }
  const brands = brandsUsingSet(data, setId, path);
  for (const [brandId, mapping] of [
    data.mappings,
    ...(data.modes ?? []).map((m) => m.mappings),
  ].flatMap((m) => Object.entries(m))) {
    if (!brands.has(brandId)) continue;
    for (const reference of Object.values(mapping)) if (pointsTo(reference, path)) count++;
  }
  return count;
}

/** Rewrites aliases inside the set and the mappings of every brand that uses it. */
export function renamePrimitiveReferences(
  data: ProjectData,
  setId: string,
  oldPath: string,
  newPath: string,
): ProjectData {
  const brands = brandsUsingSet(data, setId, oldPath);
  const mappings: ProjectData["mappings"] = {};
  for (const [brandId, mapping] of Object.entries(data.mappings)) {
    mappings[brandId] = brands.has(brandId)
      ? Object.fromEntries(
          Object.entries(mapping).map(([id, ref]) => [
            id,
            pointsTo(ref, oldPath) ? toRef(newPath) : ref,
          ]),
        )
      : mapping;
  }
  const next = updateSet(data, setId, (set) => ({
    ...set,
    tokens: set.tokens.map((t) => ({ ...t, value: replaceReference(t.value, oldPath, newPath) })),
  }));
  return {
    ...next,
    mappings,
    modes: data.modes?.map((mode) => ({
      ...mode,
      mappings: rewriteMappings(mode.mappings, oldPath, newPath, brands),
    })),
  };
}

export function countSemanticReferences(data: ProjectData, path: string): number {
  let count = 0;
  for (const mapping of [data.mappings, ...(data.modes ?? []).map((m) => m.mappings)].flatMap((m) =>
    Object.values(m),
  )) {
    for (const reference of Object.values(mapping)) if (pointsTo(reference, path)) count++;
  }
  return count;
}

export function renameSemanticReferences(
  data: ProjectData,
  oldPath: string,
  newPath: string,
): ProjectData {
  const mappings: ProjectData["mappings"] = {};
  for (const [brandId, mapping] of Object.entries(data.mappings)) {
    mappings[brandId] = Object.fromEntries(
      Object.entries(mapping).map(([id, ref]) => [
        id,
        pointsTo(ref, oldPath) ? toRef(newPath) : ref,
      ]),
    );
  }
  return {
    ...data,
    mappings,
    modes: data.modes?.map((mode) => ({
      ...mode,
      mappings: rewriteMappings(mode.mappings, oldPath, newPath),
    })),
  };
}

function rewriteMappings(
  mappings: ProjectData["mappings"],
  oldPath: string,
  newPath: string,
  brands?: Set<string>,
): ProjectData["mappings"] {
  return Object.fromEntries(
    Object.entries(mappings).map(([brand, values]) => [
      brand,
      brands && !brands.has(brand)
        ? values
        : Object.fromEntries(
            Object.entries(values).map(([id, value]) => [
              id,
              pointsTo(value, oldPath) ? toRef(newPath) : value,
            ]),
          ),
    ]),
  );
}
