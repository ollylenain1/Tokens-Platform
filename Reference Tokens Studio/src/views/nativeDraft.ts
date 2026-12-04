import { repositoryKey, isStoragePath, type SyncConfig } from "../lib/sync/types";

type Files = Record<string, string>;
export type FileEdits = Record<string, { from: string | null; to: string | null }>;
export const configStorage = "tokens-platform.native-repository.v1";
export const draftKey = (config: SyncConfig) =>
  `tokens-platform.native-draft.v1:${repositoryKey(config)}:${config.branch}`;

export function fileEdits(base: Files, next: Files): FileEdits {
  const changes: FileEdits = {};
  for (const path of new Set([...Object.keys(base), ...Object.keys(next)])) {
    if (base[path] !== next[path])
      changes[path] = { from: base[path] ?? null, to: next[path] ?? null };
  }
  return changes;
}

export function readEdits(raw: string | null, config: SyncConfig): FileEdits {
  if (!raw) return {};
  const edits: unknown = JSON.parse(raw);
  const textOrNull = (value: unknown) => typeof value === "string" || value === null;
  if (
    typeof edits !== "object" ||
    !edits ||
    Array.isArray(edits) ||
    !Object.entries(edits).every(
      ([path, edit]) =>
        isStoragePath(config, path) &&
        path.endsWith(".json") &&
        typeof edit === "object" &&
        edit &&
        textOrNull(edit.from) &&
        textOrNull(edit.to),
    )
  )
    throw new Error(
      "The saved draft could not be read. Its original content is still in browser storage.",
    );
  return edits as FileEdits;
}

/** Replay only local edits. A change to the same file by both authors needs a decision. */
export function applyEdits(remote: Files, edits: FileEdits) {
  const files = { ...remote };
  const conflicts: string[] = [];
  for (const [path, edit] of Object.entries(edits)) {
    const current = remote[path] ?? null;
    if (current === edit.to) continue;
    if (current !== edit.from) conflicts.push(path);
    if (edit.to === null) delete files[path];
    else files[path] = edit.to;
  }
  return { files, conflicts };
}

/** Compare the stored version before replacing it so an older tab cannot silently overwrite another. */
export function saveEdits(key: string, previous: string | null, edits: FileEdits) {
  if (localStorage.getItem(key) !== previous)
    throw new Error("Another tab updated this draft. Pull latest to load it before saving.");
  const raw = Object.keys(edits).length ? JSON.stringify(edits) : null;
  if (raw === previous) return previous;
  if (raw === null) localStorage.removeItem(key);
  else localStorage.setItem(key, raw);
  return raw;
}
