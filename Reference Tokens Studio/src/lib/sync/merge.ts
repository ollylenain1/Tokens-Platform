import type { ProjectData } from "../types";

export interface MergeConflict {
  path: string;
  base: unknown;
  local: unknown;
  remote: unknown;
}
export type ConflictChoices = Record<string, "local" | "remote">;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const object = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const idArray = (v: unknown): v is { id: string }[] =>
  Array.isArray(v) && v.every((x) => object(x) && typeof x.id === "string");

/** Merge independent changes; never silently resolve an edit/delete or competing value. */
export function mergeProjects(
  base: ProjectData,
  local: ProjectData,
  remote: ProjectData,
  choices: ConflictChoices = {},
) {
  const conflicts: MergeConflict[] = [];
  function merge(b: unknown, l: unknown, r: unknown, path: string): unknown {
    if (same(l, r)) return l;
    if (same(b, l)) return r;
    if (same(b, r)) return l;
    if (object(b) && object(l) && object(r)) {
      const result: Record<string, unknown> = {};
      for (const key of new Set([...Object.keys(b), ...Object.keys(l), ...Object.keys(r)])) {
        const value = merge(b[key], l[key], r[key], `${path}/${encodeURIComponent(key)}`);
        if (value !== undefined) result[key] = value;
      }
      return result;
    }
    if (idArray(b) && idArray(l) && idArray(r)) {
      const bm = new Map(b.map((x) => [x.id, x])),
        lm = new Map(l.map((x) => [x.id, x])),
        rm = new Map(r.map((x) => [x.id, x]));
      return [...new Set([...r.map((x) => x.id), ...l.map((x) => x.id)])].flatMap((id) => {
        const value = merge(
          bm.get(id),
          lm.get(id),
          rm.get(id),
          `${path}/@${encodeURIComponent(id)}`,
        );
        return value === undefined ? [] : [value];
      });
    }
    if (choices[path]) return choices[path] === "local" ? l : r;
    conflicts.push({ path, base: b, local: l, remote: r });
    return l;
  }
  return { data: merge(base, local, remote, "") as ProjectData, conflicts };
}
