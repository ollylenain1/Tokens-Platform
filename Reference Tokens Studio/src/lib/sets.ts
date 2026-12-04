import type { Brand, PrimitiveSet, ProjectData } from "./types";

/** Legacy workspaces have one set. Later sets override earlier paths. */
export const brandSetIds = (brand: Brand): string[] =>
  brand.primitiveSetIds ?? [brand.primitiveSetId];

export function composedSet(data: ProjectData, brand: Brand): PrimitiveSet | undefined {
  const ids = brandSetIds(brand);
  const sets = ids.map((id) => data.primitiveSets.find((s) => s.id === id));
  if (!sets.length || sets.some((s) => !s)) return undefined;
  const tokens = new Map<string, PrimitiveSet["tokens"][number]>();
  for (const set of sets)
    for (const token of set!.tokens)
      tokens.set(token.path, { ...token, id: `${set!.id}:${token.id}` });
  // A dedicated collection keeps each brand's composed alias context independent.
  return {
    id: `brand:${brand.sourceBrandId ?? brand.id}`,
    name: sets.map((s) => s!.name).join(" → "),
    tokens: [...tokens.values()],
  };
}
