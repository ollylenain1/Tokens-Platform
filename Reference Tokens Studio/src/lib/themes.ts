import type { ProjectData } from "./types";

export function modeProject(data: ProjectData, modeId: string): ProjectData {
  const mode = data.modes?.find((m) => m.id === modeId);
  if (!mode) return data;
  return {
    ...data,
    mappings: Object.fromEntries(
      data.brands.map((b) => [b.id, { ...data.mappings[b.id], ...mode.mappings[b.id] }]),
    ),
  };
}
export function setModeMapping(
  data: ProjectData,
  modeId: string,
  brandId: string,
  tokenId: string,
  value: string,
): ProjectData {
  if (!modeId)
    return {
      ...data,
      mappings: { ...data.mappings, [brandId]: { ...data.mappings[brandId], [tokenId]: value } },
    };
  return {
    ...data,
    modes: data.modes?.map((m) =>
      m.id === modeId
        ? {
            ...m,
            mappings: { ...m.mappings, [brandId]: { ...m.mappings[brandId], [tokenId]: value } },
          }
        : m,
    ),
  };
}
export function clearModeMapping(
  data: ProjectData,
  modeId: string,
  brandId: string,
  tokenId: string,
): ProjectData {
  return {
    ...data,
    modes: data.modes?.map((m) => {
      if (m.id !== modeId) return m;
      const mappings = structuredClone(m.mappings);
      delete mappings[brandId]?.[tokenId];
      return { ...m, mappings };
    }),
  };
}
/** Resolve every independent brand × appearance choice for exports. */
export function expandedThemes(data: ProjectData): ProjectData {
  const choices = [{ id: "base", name: "Base" }, ...(data.modes ?? [])];
  if (choices.length === 1) return data;
  const id = (brand: string, mode: string) => (mode === "base" ? brand : `${brand}--${mode}`);
  const brands = data.brands.flatMap((b) =>
    choices.map((m) => ({
      ...b,
      sourceBrandId: b.id,
      id: id(b.id, m.id),
      name: `${b.name} / ${m.name}`,
    })),
  );
  if (new Set(brands.map((b) => b.id)).size !== brands.length)
    throw new Error(
      "A brand identity collides with an appearance identity. Rename the conflicting identity in the workspace.",
    );
  const mappings = Object.fromEntries(
    data.brands.flatMap((b) =>
      choices.map((m) => [
        id(b.id, m.id),
        modeProject(data, m.id === "base" ? "" : m.id).mappings[b.id] ?? {},
      ]),
    ),
  );
  return { ...data, brands, mappings, modes: [] };
}
