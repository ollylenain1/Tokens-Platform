import type { PrimitiveToken, ProjectData, SemanticToken } from "./types";
import {
  brandContext,
  resolveSemantic,
  resolveValue,
  setContext,
  type Resolution,
} from "./resolve";
import { removePrimitive, removeSemantic, updateSet } from "./mutations";

export interface TokenSelection {
  token: PrimitiveToken | SemanticToken;
  setId: string | null;
}
export const selectionKey = ({ token, setId }: TokenSelection) => JSON.stringify([setId, token.id]);
export interface BrowserToken extends TokenSelection {
  setName: string;
  raw: PrimitiveToken["value"];
  resolution: Resolution | null;
}

export function browserTokens(data: ProjectData, brandId: string): BrowserToken[] {
  const brand = data.brands.find((item) => item.id === brandId) ?? data.brands[0];
  const rows: BrowserToken[] = data.primitiveSets.flatMap((set) => {
    const context = setContext(set);
    return set.tokens.map((token) => ({
      token,
      setId: set.id,
      setName: set.name,
      raw: token.value,
      resolution: resolveValue(context, token.value, token.type, [token.path]),
    }));
  });
  return rows.concat(
    data.semantic.map((token) => ({
      token,
      setId: null,
      setName: "semantic",
      raw: brand ? (data.mappings[brand.id]?.[token.id] ?? "") : "",
      resolution: brand ? resolveSemantic(data, brandContext(data, brand), brand, token) : null,
    })),
  );
}

export function applyTokenSelection(
  data: ProjectData,
  selected: TokenSelection[],
  action: string,
  reason: string,
): ProjectData {
  return selected.reduce((current, { token, setId }) => {
    if (action === "delete")
      return setId === null
        ? removeSemantic(current, token.id)
        : removePrimitive(current, setId, token.id);
    const deprecated = action === "deprecate" ? reason.trim() || true : false;
    if (setId !== null)
      return updateSet(current, setId, (set) => ({
        ...set,
        tokens: set.tokens.map((item) => (item.id === token.id ? { ...item, deprecated } : item)),
      }));
    return {
      ...current,
      semantic: current.semantic.map((item) =>
        item.id === token.id ? { ...item, deprecated } : item,
      ),
    };
  }, data);
}
