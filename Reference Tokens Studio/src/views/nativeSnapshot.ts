import type { NativeSnapshot } from "../lib/sync/nativeProvider";
import { repositoryKey, type SyncConfig } from "../lib/sync/types";

export const snapshotKey = (config: SyncConfig) =>
  "tokens-platform.native-snapshot.v1:" + repositoryKey(config) + ":" + config.branch;

export function readSnapshot(config: SyncConfig): NativeSnapshot | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(snapshotKey(config)) ?? "null");
    if (!value || typeof value.head !== "string" || !value.head) return;
    const dictionary = (candidate: unknown): candidate is Record<string, string> =>
      !!candidate &&
      typeof candidate === "object" &&
      !Array.isArray(candidate) &&
      Object.values(candidate).every((item) => typeof item === "string");
    const paths = (candidate: unknown) =>
      candidate === undefined ||
      (Array.isArray(candidate) &&
        candidate.every(
          (path) => typeof path === "string" && path.startsWith(config.tokenPath + "/"),
        ));
    if (
      !dictionary(value.files) ||
      !dictionary(value.revisions) ||
      !Object.keys(value.files).every(
        (path) =>
          path.startsWith(config.tokenPath + "/") &&
          /\.json$/i.test(path) &&
          !!value.revisions[path],
      ) ||
      !paths(value.occupiedPaths) ||
      !paths(value.executablePaths)
    )
      return;
    return {
      head: value.head,
      files: value.files,
      revisions: value.revisions,
      occupiedPaths: value.occupiedPaths,
      executablePaths: value.executablePaths,
    };
  } catch {
    return;
  }
}
